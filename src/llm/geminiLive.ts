import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';

import type { FastifyInstance } from 'fastify';
import { WebSocket, WebSocketServer, type RawData } from 'ws';

import { GEMINI_LIVE_MODELS } from '../lib/models.js';
import { GeminiApiProviderError } from './providers/gemini-api/errors.js';
import type { GeminiApiKeyPool, GeminiApiKeyReservation } from './providers/gemini-api/keyPool.js';
import type { GeminiApiQuotaLedger } from './providers/gemini-api/quotaLedger.js';
import type { GeminiApiProviderConfig } from './providers/gemini-api/types.js';

export const LIVE_PATH = '/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';
export const LIVE_MODELS: readonly string[] = GEMINI_LIVE_MODELS;
const MAX_PAYLOAD = 4 * 1024 * 1024;
const MAX_HANDLES = 512;

interface Grant {
  appId: string;
  models: readonly string[];
  release: () => void;
}

export interface LiveEvent {
  appId: string;
  route: string;
  requestedModel: string;
  model: string;
  keyId?: string;
  quotaGroup?: string;
  promptTokens: number;
  completionTokens: number;
  latencyMs: number;
  statusCode: number;
  errorCode?: string;
}

export interface GeminiLiveOptions {
  resources: () => { keyPool: GeminiApiKeyPool; ledger: GeminiApiQuotaLedger; config: GeminiApiProviderConfig };
  authorize: (key: string, request: IncomingMessage) => Grant | 401 | 403 | 429 | 503;
  record: (event: LiveEvent) => void;
  /** Inject a loopback provider in integration tests. */
  connect?: (key: string) => WebSocket;
}

interface Resume {
  appId: string;
  requestedModel: string;
  model: string;
  keyId: string;
  handle: string;
  expires: number;
}

type Frame = Record<string, unknown>;
function object(value: unknown): value is Frame {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function fields(data: unknown, allowed: string[]): data is Frame {
  return object(data) && Object.keys(data).every(key => allowed.includes(key));
}

function parse(data: RawData): Frame | undefined {
  try {
    const value: unknown = JSON.parse(data.toString());
    // Bound nesting before re-encoding untrusted JSON on the event loop.
    if (object(value) && bounded(value, 0)) return value;
  } catch { /* Invalid protocol message. Never log the payload. */ }
}

function bounded(value: unknown, depth: number): boolean {
  if (depth > 32) return false;
  return !value || typeof value !== 'object' || Object.values(value).every(item => bounded(item, depth + 1));
}

function validSetup(setup: unknown): setup is Frame {
  if (!fields(setup, ['model', 'generationConfig', 'systemInstruction', 'tools', 'realtimeInputConfig',
    'contextWindowCompression', 'inputAudioTranscription', 'outputAudioTranscription', 'sessionResumption', 'proactivity'])
    || typeof setup.model !== 'string') return false;
  if (setup.sessionResumption !== undefined && (!fields(setup.sessionResumption, ['handle'])
    || ('handle' in setup.sessionResumption && typeof setup.sessionResumption.handle !== 'string'))) return false;
  if (setup.systemInstruction !== undefined && (!fields(setup.systemInstruction, ['parts', 'role'])
    || !Array.isArray(setup.systemInstruction.parts)
    || !setup.systemInstruction.parts.every(part => fields(part, ['text']) && typeof part.text === 'string'))) return false;
  // Only declarations for tools executed by the client. Never invoke Google-hosted tools.
  return setup.tools === undefined || (Array.isArray(setup.tools) && setup.tools.every(tool =>
    fields(tool, ['functionDeclarations']) && Array.isArray(tool.functionDeclarations)));
}

function validData(frame: Frame): boolean {
  if (Object.keys(frame).length !== 1) return false;
  if (fields(frame.realtimeInput, ['text', 'audio', 'video', 'audioStreamEnd', 'activityStart', 'activityEnd'])) {
    return [frame.realtimeInput.audio, frame.realtimeInput.video].every(blob =>
      blob === undefined || (fields(blob, ['mimeType', 'data']) && typeof blob.data === 'string'));
  }
  if (fields(frame.clientContent, ['turns', 'turnComplete'])) {
    return Array.isArray(frame.clientContent.turns) && frame.clientContent.turns.every(turn =>
      fields(turn, ['parts', 'role']) && Array.isArray(turn.parts) && turn.parts.every(part =>
        fields(part, ['text']) || (fields(part, ['inlineData']) && fields(part.inlineData, ['mimeType', 'data']))));
  }
  return fields(frame.toolResponse, ['functionResponses']) && Array.isArray(frame.toolResponse.functionResponses)
    && frame.toolResponse.functionResponses.every(r => fields(r, ['name', 'id', 'response', 'scheduling', 'willContinue']));
}

function dial(key: string): WebSocket {
  return new WebSocket('wss://generativelanguage.googleapis.com' + LIVE_PATH, {
    headers: { 'x-goog-api-key': key }, followRedirects: false, perMessageDeflate: false,
    maxPayload: MAX_PAYLOAD, handshakeTimeout: 7_000,
  });
}

function count(n: unknown): number {
  return typeof n === 'number' && Number.isSafeInteger(n) && n > 0 ? n : 0;
}

function session(client: WebSocket, grant: Grant, options: GeminiLiveOptions, handles: Map<string, Resume>): void {
  const started = Date.now();
  const { config, keyPool, ledger } = options.resources();
  let provider: WebSocket | undefined;
  let reservation: GeminiApiKeyReservation | undefined;
  let requestedModel = '';
  let ready = false;
  let ended = false;
  let promptTokens = 0;
  let completionTokens = 0;
  let abortAdmission: (() => void) | undefined;
  let attemptTimer: NodeJS.Timeout | undefined;
  let previousHandle: string | undefined;
  const idle = setTimeout(() => finish(408, 'live_idle_timeout'), 90_000);
  const deadline = setTimeout(() => finish(408, 'live_setup_timeout'), 10_000);
  const lifetime = setTimeout(() => finish(408, 'live_session_limit'), 65 * 60_000);

  function finish(statusCode: number, errorCode?: string): void {
    if (ended) return;
    ended = true;
    clearTimeout(deadline);
    clearTimeout(idle);
    clearTimeout(lifetime);
    clearTimeout(attemptTimer);
    provider?.terminate();
    grant.release();
    abortAdmission?.();
    if (client.readyState === WebSocket.OPEN) {
      if (errorCode) client.send(JSON.stringify({ error: { code: statusCode, message: errorCode } }));
      client.close(!errorCode ? 1000 : statusCode >= 500 ? 1011 : 1008, errorCode);
    }
    const key = reservation?.key;
    options.record({ appId: grant.appId, route: LIVE_PATH, requestedModel, model: reservation?.model ?? requestedModel,
      keyId: key?.id, quotaGroup: key?.quotaGroup, promptTokens, completionTokens,
      latencyMs: Date.now() - started, statusCode, errorCode });
  }

  function forward(target: WebSocket, frame: Frame): void {
    if (target.readyState !== WebSocket.OPEN || target.bufferedAmount > MAX_PAYLOAD * 2) {
      return finish(503, 'live_backpressure');
    }
    const encoded = JSON.stringify(frame);
    if (target === client && reservation && encoded.includes(reservation.key.key)) {
      return finish(502, 'live_invalid_response');
    }
    target.send(encoded);
  }

  function start(setup: Frame): void {
    clearTimeout(deadline);
    const model = String(setup.model).replace(/^models\//, '');
    if (!LIVE_MODELS.includes(model) || !grant.models.includes(model)) return finish(403, 'model_not_allowed');
    requestedModel = model;
    const token = object(setup.sessionResumption) && setup.sessionResumption.handle;
    let resume: Resume | undefined;
    if (typeof token === 'string') {
      resume = handles.get(token);
      if (!resume || resume.appId !== grant.appId || resume.requestedModel !== model
        || !grant.models.includes(resume.model) || resume.expires <= Date.now()) return finish(403, 'live_invalid_resume');
      setup.sessionResumption = { handle: resume.handle };
      previousHandle = token;
    }

    // Only the initial setup can be retried. Never replay audio, screen data or actions.
    const models = resume ? [resume.model] : LIVE_MODELS.slice(LIVE_MODELS.indexOf(model)).filter(m => grant.models.includes(m));
    let lastStatus = 503;
    const estimate = Math.max(1, Math.ceil(JSON.stringify(setup).length / 4));
    let excluded = resume ? config.keys.filter(k => k.id !== resume.keyId).map(k => k.id) : [];
    function attempt(): void {
      if (ended) return;
      while (models.length && Date.now() - started < 45_000) {
        try {
          reservation = keyPool.reserve(models[0], estimate, { excludeKeyIds: excluded });
        } catch (e) {
          if (!(e instanceof GeminiApiProviderError)) return finish(503, 'live_admission_error');
          if (e.options.statusCode === 429) lastStatus = 429;
          models.shift();
          excluded = [];
          continue;
        }
        const { key, model, requestId } = reservation;
        const id = { keyId: key.id, quotaGroup: key.quotaGroup, model, requestId };
        excluded.push(key.id);
        if (excluded.length >= 2 || resume) {
          models.shift();
          excluded = [];
        }
        let dispatched = false;
        let settled = false;
        let ws: WebSocket;
        abortAdmission = () => {
          if (dispatched) ledger.markAbortedAfterDispatch(id);
          else ledger.cancelReservation(id);
        };
        function failed(status: number): void {
          if (settled || ended) return;
          settled = true;
          abortAdmission = undefined;
          clearTimeout(attemptTimer);
          ws?.terminate();
          lastStatus = status;
          const code = status === 429 ? 'gemini_api_rate_limited' : 'live_upstream_error';
          if (!dispatched && status === 502) ledger.cancelReservation(id);
          else ledger.markFailure({ ...id, status, code, highDemand: status === 503, rateLimited: status === 429 });
          if (ready || status === 400 || resume) return finish(status, code);
          attempt();
        }

        try { ws = (options.connect ?? dial)(key.key); }
        catch { failed(502); return; }
        provider = ws;
        attemptTimer = setTimeout(() => failed(504), 8_000);
        ws.on('error', () => failed(502));
        ws.on('unexpected-response', (_, response) => {
          response.destroy();
          failed(response.statusCode === 429 ? 429 : response.statusCode === 503 ? 503 : 502);
        });
        ws.on('close', (code, reason) => {
          if (settled || ended) return;
          if (ready && code === 1000) return finish(200);
          failed(code === 1013 || /quota|resource_exhausted|rate limit/i.test(reason.toString()) ? 429
            : code === 1007 ? 400 : code === 1008 ? 503 : 502);
        });
        ws.on('open', () => {
          if (settled || ended) return;
          ledger.markDispatched(id);
          dispatched = true;
          forward(ws, { setup: { ...setup, model: 'models/' + model } });
        });
        ws.on('message', raw => {
          if (settled || ended) return;
          idle.refresh();
          const msg = parse(raw);
          if (!msg || msg.error) {
            const status = object(msg?.error) ? count(msg.error.code) : 0;
            return failed([400, 429, 503].includes(status) ? status : 502);
          }
          if (!ready) {
            if (!object(msg.setupComplete ?? msg.setup_complete)) return failed(502);
            clearTimeout(attemptTimer);
            abortAdmission = undefined;
            ready = true;
            ledger.markSuccess({ ...id, promptTokens: 0 });
          }
          const usage = msg.usageMetadata ?? msg.usage_metadata;
          if (object(usage)) {
            const input = count(usage.promptTokenCount ?? usage.prompt_token_count);
            const output = count(usage.responseTokenCount ?? usage.response_token_count)
              + count(usage.thoughtsTokenCount ?? usage.thoughts_token_count);
            promptTokens += input;
            completionTokens += output || Math.max(0, count(usage.totalTokenCount ?? usage.total_token_count) - input);
            ledger.addLiveTokens({ ...id, tokens: input });
          }
          // Hide the native handle. Resume only on the originating app, model and account.
          const update = msg.sessionResumptionUpdate ?? msg.session_resumption_update;
          delete msg.session_resumption_update;
          delete msg.sessionResumptionUpdate;
          if (object(update)) {
            if (previousHandle) handles.delete(previousHandle);
            const handle = update.newHandle ?? update.new_handle;
            msg.sessionResumptionUpdate = { resumable: false };
            if (update.resumable === true && typeof handle === 'string' && handle.length <= 8192) {
              if (handles.size >= MAX_HANDLES) handles.delete(handles.keys().next().value!);
              previousHandle = randomUUID();
              handles.set(previousHandle, { appId: grant.appId, requestedModel, model, keyId: key.id, handle,
                expires: Date.now() + 2 * 60 * 60_000 });
              msg.sessionResumptionUpdate = { resumable: true, newHandle: previousHandle };
            }
          }
          forward(client, msg);
        });
        return;
      }
      finish(lastStatus, 'live_unavailable');
    }
    attempt();
  }

  client.on('close', () => finish(ready ? 200 : 499, ready ? undefined : 'live_client_closed'));
  client.on('error', () => finish(400, 'live_client_error'));
  client.on('message', raw => {
    if (ended) return;
    idle.refresh();
    const frame = parse(raw);
    if (!frame) return finish(400, 'live_invalid_message');
    if (!requestedModel && Object.keys(frame).length === 1 && validSetup(frame.setup)) return start(frame.setup);
    if (!ready || !provider || !reservation || !validData(frame)) return finish(400, 'live_invalid_message');
    const { model, key } = reservation;
    if (ledger.getAvailability(key.quotaGroup, model, 1).reason === 'tpm') return finish(429, 'live_tpm_limit');
    forward(provider, frame);
  });
}

export function registerGeminiLive(app: FastifyInstance, options: GeminiLiveOptions): void {
  const server = new WebSocketServer({ noServer: true, perMessageDeflate: false, maxPayload: MAX_PAYLOAD });
  const handles = new Map<string, Resume>();
  function upgrade(request: IncomingMessage, socket: Duplex, head: Buffer): void {
    function reject(status: number): void {
      socket.end('HTTP/1.1 ' + status + ' Request rejected\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
    }
    if (request.url !== LIVE_PATH && request.url !== '/live') return reject(404);
    if (request.method !== 'GET') return reject(403);
    const google = request.headers['x-goog-api-key'];
    const bearer = /^Bearer\s+(\S+)$/i.exec(request.headers.authorization ?? '')?.[1];
    const key = google ?? bearer;
    if (!key || typeof key !== 'string' || (google && bearer)) return reject(401);
    const grant = options.authorize(key, request);
    if (typeof grant === 'number') return reject(grant);
    let active = true;
    const release = () => {
      if (!active) return;
      active = false;
      grant.release();
    };
    socket.once('close', release);
    server.handleUpgrade(request, socket, head, client => session(client, { ...grant, release }, options, handles));
  }
  app.server.on('upgrade', upgrade);
  app.addHook('preClose', async () => {
    app.server.off('upgrade', upgrade);
    for (const client of server.clients) client.terminate();
    handles.clear();
    server.close();
  });
}
