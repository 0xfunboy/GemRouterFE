import 'dotenv/config';

import { randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import Fastify, { LogController, type FastifyReply, type FastifyRequest } from 'fastify';

import { loadConfig } from './config.js';
import { CodexAccounts } from './codex/accounts.js';
import { registerCodexAccountRoutes } from './codex/routes.js';
import { isCodexReasoningEffort, isCodexRequest } from './codex/models.js';
import { ManagedCodexRuntime } from './codex/managed-runtime.js';
import { TelegramAlerts, readTelegramConfig } from './alerts/telegram.js';
import { codexRequestPolicy } from './codex/request.js';
import { applyBackup, buildBackup, summarizeBackupContents } from './lib/backup.js';
import { registerPrivateBackupDownload } from './lib/privateBackupDownload.js';
import { buildCompatibilityRoutes, type ApiSurface } from './lib/compatibility.js';
import {
  buildDiscoveredModelCatalog,
  describePublicModel,
  filterRetiredGeminiModelIds,
  inferModelCapabilities,
  isGeminiEmbeddingModelId,
  isGeminiImageGenerationModelId,
  isGeminiLiveModelId,
  isGeminiNativeAudioModelId,
  isGeminiTtsModelId,
  isGemRouterCompatibleModelCapabilities,
} from './lib/models.js';
import {
  buildChatCompletionResponse,
  buildImageGenerationResponse,
  buildOpenAIError,
  buildResponsesApiResponse,
  createRequestFingerprint,
  estimateUsage,
  responseUsage,
  type ImageGenerationsRequest,
  parseImageGenerationsRequest,
  normalizeModelId,
  parseChatCompletionsRequest,
  parseResponsesRequest,
  sanitizeSessionHint,
  type ChatCompletionsRequest,
  type ResponsesRequest,
  type UsageSummary,
} from './lib/openai.js';
import {
  buildOllamaChatChunk,
  buildOllamaChatDone,
  buildOllamaChatResponse,
  buildOllamaError,
  buildOllamaGenerateChunk,
  buildOllamaGenerateDone,
  buildOllamaGenerateResponse,
  buildOllamaShowResponse,
  buildOllamaTagsResponse,
  parseOllamaChatRequest,
  parseOllamaGenerateRequest,
  type OllamaChatRequest,
  type OllamaGenerateRequest,
} from './lib/ollama.js';
import { createGeminiApiClient } from './llm/providers/gemini-api/client.js';
import { registerGeminiLive, LIVE_MODELS } from './llm/geminiLive.js';
import { ALL_VISION_MODELS, VISION_MODELS, visionPlan, openAiVision, type VisionResponse } from './llm/providers/gemini-api/vision.js';
import { GEMINI_DECISION_MODELS } from './llm/providers/gemini-api/decisions.js';
import { nextPacificDayStartMs } from './llm/providers/gemini-api/quotaLedger.js';
import { createNvidiaClient } from './llm/providers/nvidia/client.js';
import { buildNvidiaServableModelIds } from './llm/providers/nvidia/naming.js';
import { createOllamaRouterClient } from './llm/providers/ollama/client.js';
import { createOllamaLocalClient } from './llm/providers/ollama-local/client.js';
import { createAgnesClient } from './llm/providers/agnes/client.js';
import { LLMProviderError } from './llm/errors.js';
import { createLlmRouter } from './llm/router.js';
import type { LLMBackendId, LLMBackendPreference, LLMMessage, LLMOptions, LLMResponse } from './llm/types.js';
import type {
  SemanticActionPolicy,
  SemanticChannel,
  SemanticJsonPresentation,
  SemanticOutputMode,
  SemanticProfile,
} from './lib/semantics.js';
import { AuditLogger } from './store/audit.js';
import { AdminSessionStore } from './store/adminSessions.js';
import { AppStore, type ApiAppRecord } from './store/appStore.js';
import { CompatibilityStore } from './store/compatibilityStore.js';
import { InteractionStore, interactionFamily } from './store/interactions.js';
import { loadUiAsset, renderAppShell } from './ui.js';
import { encodeSpeech, parseSpeechRequest, SpeechQueue, SPEECH_FORMATS, SPEECH_VOICES } from './lib/speech.js';

const PROJECT_NAME = 'GemRouter';
const SERVICE_NAME = 'gem-router';
const ADMIN_COOKIE_NAME = 'gemrouter_admin_session';
const config = loadConfig();
const speechQueue = new SpeechQueue(config.speech.maxConcurrent, config.speech.maxQueued);
const MODEL_CONFIG_PATH = path.join(config.dataDir, 'model-config.json');
const PRIVATE_BACKUP_EXCLUSIONS = [config.codex.privateDirectory, path.join(config.dataDir, 'chatgpt-gateway'),
  path.join(config.rootDir, '.runtime'),
  path.resolve(config.rootDir, process.env.GEMROUTER_CHATGPT_DATA_DIR || path.join(config.dataDir, 'chatgpt-gateway'))];

/** The selectable universe of routed Gemini text/gemma models (from the curated limit table). */
function knownGeminiTextModels(): string[] {
  return Object.keys(config.geminiApi.limits)
    .map((id) => id.toLowerCase())
    .filter((id) => /^(gemini|gemma)-/.test(id) && !isGeminiEmbeddingModelId(id) && !isGeminiTtsModelId(id)
      && !isGeminiLiveModelId(id) && !isGeminiNativeAudioModelId(id) && !GEMINI_DECISION_MODELS.includes(id));
}

function applyModelConfig(orderedModels: string[]): void {
  const known = new Set(knownGeminiTextModels());
  const ordered = orderedModels.map((model) => model.toLowerCase()).filter((model) => known.has(model));
  if (ordered.length === 0) return;
  config.freeTierPolicy.textModelIds = ordered;
  config.freeTierPolicy.fallbackModelIds = ordered;
  config.geminiApi.fallbackModelIds = ordered;
  const audio = config.freeTierPolicy.audioModelIds;
  const embedding = config.freeTierPolicy.embeddingModelIds;
  config.freeTierPolicy.allModelIds = [...new Set([...ordered, ...audio, ...embedding])];
  // Public model list leads with the ordered text models and keeps non-text/provider
  // entries after it.
  const nonText = config.modelIds.filter((model) => !known.has(model.toLowerCase()));
  config.modelIds = [...new Set([...ordered, ...nonText])];
}

function loadModelConfig(): void {
  if (!existsSync(MODEL_CONFIG_PATH)) return;
  try {
    const parsed = JSON.parse(readFileSync(MODEL_CONFIG_PATH, 'utf8')) as { textModels?: unknown };
    if (Array.isArray(parsed.textModels)) applyModelConfig(parsed.textModels.map(String));
  } catch {
    // Ignore a malformed override and retain the environment configuration.
  }
}

// The persisted model override must be applied before clients and app policies are
// initialized. Otherwise startup prunes app allowlists against the stale .env set.
loadModelConfig();

const geminiApiLlm = createGeminiApiClient(config.geminiApi);
const nvidiaLlm = createNvidiaClient(config.nvidia);
const ollamaLlm = createOllamaRouterClient(config.ollama);
const ollamaLocalLlm = createOllamaLocalClient(config.ollamaLocal);
const agnesLlm = createAgnesClient(config.agnes);
const codexLlm = new CodexAccounts(config.codex, config.dataDir, [config.rootDir, config.dataDir]);
const llm = createLlmRouter({
  ...config.llmRouting,
  strictModelIds: config.geminiApi.strictModelIds,
  nvidiaServableModelIds: buildNvidiaServableModelIds(config.nvidia.models),
  nvidiaHedgeDelayMs: config.nvidia.raceHedgeDelayMs,
  codexFallbackModels: () => config.freeTierPolicy.fallbackModelIds,
}, {
  geminiApi: geminiApiLlm,
  ollama: ollamaLlm,
  nvidia: nvidiaLlm,
  codex: codexLlm,
});
const appStore = new AppStore(config.appsStorePath);
const audit = new AuditLogger(config.auditLogPath);
const adminSessions = new AdminSessionStore(config.adminSessionTtlMs);
const compatibility = new CompatibilityStore(config.compatibility.settingsStorePath, {
  defaultSurface: config.compatibility.defaultSurface,
  enabledSurfaces: config.compatibility.enabledSurfaces,
});
const interactions = new InteractionStore(config.interactionsStorePath);
const codexRuntime = new ManagedCodexRuntime(config.rootDir, config.codex.enabled && config.codex.managedRuntime);
const telegramAlerts = new TelegramAlerts(readTelegramConfig(), path.join(config.codex.privateDirectory, 'telegram-alert-state.json'));
const codexCatalogPath = path.join(config.dataDir, 'codex-catalog.json');
let knownCodexModels = new Set(config.codex.models);
try {
  const cached = JSON.parse(readFileSync(codexCatalogPath, 'utf8'));
  if (Array.isArray(cached.models)) for (const model of cached.models) if (typeof model === 'string' && /^gpt-[a-z0-9.-]{1,96}$/.test(model)) knownCodexModels.add(model);
} catch { /* No cached catalog yet. Defaults remain known, not automatically re-granted. */ }
config.codex.models = [...knownCodexModels];
config.modelIds = [...new Set([...config.modelIds, ...knownCodexModels])];
codexLlm.onOutcome = (id, code) => { telegramAlerts.recordOutcome(id, code); telegramAlerts.observe(codexLlm); };
function syncCodexCatalog() {
  const models = codexLlm.models().map((m) => m.model);
  const additions = models.filter((m) => !knownCodexModels.has(m));
  config.codex.models = [...new Set([...config.codex.models, ...models])];
  config.modelIds = [...new Set([...config.modelIds, ...models])];
  const result = { updatedApps: appStore.addDiscoveredCodexModels(models, additions) };
  if (additions.length || !existsSync(codexCatalogPath)) {
    models.forEach((m) => knownCodexModels.add(m));
    const temp = `${codexCatalogPath}.tmp`;
    writeFileSync(temp, JSON.stringify({ models: [...knownCodexModels] }), { mode: 0o600 }); renameSync(temp, codexCatalogPath);
  }
  return result;
}

const bootstrapApp = appStore.ensureBootstrapApp({
  name: config.bootstrapApp.name,
  rawKey: config.bootstrapApp.apiKey,
  modelAccess: config.bootstrapApp.modelAccess,
  allowedOrigins: config.bootstrapApp.allowedOrigins,
  allowedModels: config.bootstrapApp.allowedModels,
  sessionNamespace: config.bootstrapApp.sessionNamespace,
  rateLimitPerMinute: config.bootstrapApp.rateLimitPerMinute,
  maxConcurrency: config.bootstrapApp.maxConcurrency,
});
appStore.restrictAllowedModels(config.modelIds);

const app = Fastify({
  logger: false,
  // Account initialization can include several bounded Codex RPCs (15s each).
  pluginTimeout: 120_000,
  requestIdHeader: 'x-request-id',
  logController: new LogController({ disableRequestLogging: true }),
});

registerPrivateBackupDownload(app, {
  directory: path.join(config.rootDir, 'backups', 'private'),
  ensureAdmin,
  audit: (event) => audit.write(event),
});

registerCodexAccountRoutes(app, codexLlm, {
  ensureAdmin, ensureAdminMutation,
  adminCsrf: (request) => getAdminSession(request)?.csrfToken ?? null,
  audit: (event) => audit.write(event),
}, codexRuntime, telegramAlerts, syncCodexCatalog);
let codexRefreshTimer: ReturnType<typeof setInterval> | undefined;
let codexUpdateTimer: ReturnType<typeof setInterval> | undefined;
app.addHook('onReady', async () => {
  if (!config.codex.enabled) return;
  await codexLlm.initialize();
  const managed = await codexRuntime.prepare();
  if (managed) await codexLlm.replaceRuntime(managed.command, managed.version);
  await codexLlm.refresh();
  syncCodexCatalog(); telegramAlerts.observe(codexLlm);
  codexRefreshTimer = setInterval(() => { void codexLlm.refresh().then(() => { syncCodexCatalog(); telegramAlerts.observe(codexLlm); }).catch(() => {}); }, config.codex.quotaRefreshMs);
  codexRefreshTimer.unref();
  void codexRuntime.check();
  codexUpdateTimer = setInterval(() => { void codexRuntime.check(); }, 6 * 60 * 60_000); codexUpdateTimer.unref();
});
app.addHook('onClose', async () => { clearInterval(codexRefreshTimer); clearInterval(codexUpdateTimer); await codexRuntime.close(); await codexLlm.close(); await telegramAlerts.close(); });
app.addHook('onRequest', async (request, reply) => {
  const pathname = request.url.split('?')[0];
  if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)
    && ((pathname.startsWith('/admin/') && pathname !== '/admin/login') || pathname.startsWith('/v1/admin/') || pathname === '/auth/logout')
    && !ensureAdminMutation(request, reply)) return reply;
});

function stableCompare(left: string, right: string): boolean {
  const a = Buffer.from(left, 'utf8');
  const b = Buffer.from(right, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

type AuthenticatedClientApp = NonNullable<ReturnType<AppStore['verify']>>;
type AuthenticatedClientAccess = {
  release: () => void;
  app: AuthenticatedClientApp;
};

function concurrencyPriority(request: FastifyRequest, app: AuthenticatedClientApp): number {
  // Only the bootstrap credential can receive queue priority. Other API clients cannot
  // self-upgrade their queue position by supplying this header.
  if (app.id !== bootstrapApp.id) return 0;
  const plan = String(request.headers['x-gemrouter-group-plan'] ?? '').trim().toLowerCase();
  if (plan === 'pro') return 2;
  if (plan === 'plus') return 1;
  return 0;
}

function getStartedAt(request: FastifyRequest): number {
  const raw = (request as FastifyRequest & { startedAt?: number }).startedAt;
  return typeof raw === 'number' ? raw : Date.now();
}

function setStartedAt(request: FastifyRequest): void {
  (request as FastifyRequest & { startedAt?: number }).startedAt = Date.now();
}

function getBearerToken(request: FastifyRequest): string | null {
  const auth = String(request.headers.authorization ?? '').trim();
  const bearerMatch = auth.match(/^bearer\s+(.+)$/i);
  if (bearerMatch?.[1]?.trim()) return bearerMatch[1].trim();
  const basicMatch = auth.match(/^basic\s+(.+)$/i);
  if (basicMatch?.[1]) {
    try {
      const decoded = Buffer.from(basicMatch[1], 'base64').toString('utf8');
      const separator = decoded.indexOf(':');
      if (separator >= 0) {
        const username = decoded.slice(0, separator).trim();
        const password = decoded.slice(separator + 1).trim();
        return password || username || null;
      }
      return decoded.trim() || null;
    } catch {
      return null;
    }
  }
  const apiKey = String(request.headers['x-api-key'] ?? '').trim();
  return apiKey || null;
}

function parseCookies(request: FastifyRequest): Record<string, string> {
  const raw = String(request.headers.cookie ?? '');
  const entries = raw
    .split(';')
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map((chunk) => {
      const separator = chunk.indexOf('=');
      if (separator < 0) return [chunk, ''];
      return [chunk.slice(0, separator), decodeURIComponent(chunk.slice(separator + 1))];
    });
  return Object.fromEntries(entries);
}

function getAdminSessionId(request: FastifyRequest): string | undefined {
  return parseCookies(request)[ADMIN_COOKIE_NAME];
}

function getAdminSession(request: FastifyRequest) {
  return adminSessions.read(getAdminSessionId(request));
}

function setAdminCookie(reply: FastifyReply, sessionId: string): void {
  reply.header(
    'set-cookie',
    `${ADMIN_COOKIE_NAME}=${encodeURIComponent(sessionId)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(
      config.adminSessionTtlMs / 1000,
    )}`,
  );
}

function clearAdminCookie(reply: FastifyReply): void {
  reply.header(
    'set-cookie',
    `${ADMIN_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT`,
  );
}

function findDashboardAdminUser(username: string, password: string): { username: string } | null {
  const normalizedUsername = username.trim();
  const normalizedPassword = password.trim();
  if (!normalizedUsername || !normalizedPassword) return null;

  const match = config.dashboardAdminUsers.find((entry) => (
    stableCompare(entry.username, normalizedUsername) &&
    stableCompare(entry.password, normalizedPassword)
  ));
  return match ? { username: match.username } : null;
}

function sendError(
  reply: FastifyReply,
  statusCode: number,
  input: { message: string; type: string; code: string; param?: string | null },
): FastifyReply {
  return reply.code(statusCode).send(buildOpenAIError(input));
}

function readHeaderValue(request: FastifyRequest, ...keys: string[]): string | undefined {
  for (const key of keys) {
    const value = request.headers[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return undefined;
}

function getRequestOrigin(request: FastifyRequest): string | undefined {
  return readHeaderValue(request, 'origin');
}

function inferPublicBaseUrl(request: FastifyRequest): string {
  if (config.publicBaseUrl?.trim()) return config.publicBaseUrl.trim();
  const proto = readHeaderValue(request, 'x-forwarded-proto') ?? 'http';
  const host = readHeaderValue(request, 'x-forwarded-host') ?? String(request.headers.host ?? `127.0.0.1:${config.port}`);
  return `${proto}://${host}`;
}

function getCompatibilitySnapshot(request: FastifyRequest): {
  defaultSurface: ApiSurface;
  enabledSurfaces: ApiSurface[];
  updatedAt: string;
  endpoints: Record<ApiSurface, { enabled: boolean; routes: ReturnType<typeof buildCompatibilityRoutes>[ApiSurface] }>;
} {
  const state = compatibility.get();
  const routes = buildCompatibilityRoutes(inferPublicBaseUrl(request));
  return {
    defaultSurface: state.defaultSurface,
    enabledSurfaces: state.enabledSurfaces,
    updatedAt: state.updatedAt,
    endpoints: {
      gemrouter: {
        enabled: state.enabledSurfaces.includes('gemrouter'),
        routes: routes.gemrouter,
      },
      openai: {
        enabled: state.enabledSurfaces.includes('openai'),
        routes: routes.openai,
      },
      deepseek: {
        enabled: state.enabledSurfaces.includes('deepseek'),
        routes: routes.deepseek,
      },
      ollama: {
        enabled: state.enabledSurfaces.includes('ollama'),
        routes: routes.ollama,
      },
    },
  };
}

function isSurfaceEnabled(surface: ApiSurface): boolean {
  return compatibility.get().enabledSurfaces.includes(surface);
}

function ensureOpenAiSurfaceEnabled(surface: ApiSurface, reply: FastifyReply): boolean {
  if (isSurfaceEnabled(surface)) return true;
  sendError(reply, 404, {
    message: `${surface} compatibility surface is disabled`,
    type: 'invalid_request_error',
    code: 'surface_disabled',
  });
  return false;
}

function isAnySurfaceEnabled(surfaces: ApiSurface[]): boolean {
  return surfaces.some((surface) => isSurfaceEnabled(surface));
}

function ensureAnySurfaceEnabled(
  surfaces: ApiSurface[],
  reply: FastifyReply,
  label: string,
): boolean {
  if (isAnySurfaceEnabled(surfaces)) return true;
  sendError(reply, 404, {
    message: `${label} compatibility surface is disabled`,
    type: 'invalid_request_error',
    code: 'surface_disabled',
  });
  return false;
}

function sendOllamaError(reply: FastifyReply, statusCode: number, message: string): FastifyReply {
  return reply.code(statusCode).send(buildOllamaError(message));
}

function ensureOllamaSurfaceEnabled(reply: FastifyReply): boolean {
  if (isSurfaceEnabled('ollama')) return true;
  sendOllamaError(reply, 404, 'ollama compatibility surface is disabled');
  return false;
}

function wantsHtml(request: FastifyRequest): boolean {
  const accept = String(request.headers.accept ?? '').toLowerCase();
  return accept.includes('text/html');
}

function isSocialPreviewBot(request: FastifyRequest): boolean {
  const userAgent = String(request.headers['user-agent'] ?? '').toLowerCase();
  return /(discordbot|facebookexternalhit|linkedinbot|slackbot|telegrambot|twitterbot|whatsapp|skypeuripreview|embedly|crawler|spider|preview)/i.test(userAgent);
}

function wantsHtmlShell(request: FastifyRequest): boolean {
  return wantsHtml(request) || isSocialPreviewBot(request);
}

function sanitizeAdminApp(appRecord: ApiAppRecord): Omit<ApiAppRecord, 'apiKeyHash'> {
  const { apiKeyHash: _apiKeyHash, ...rest } = appRecord;
  return rest;
}

function setCorsHeaders(request: FastifyRequest, reply: FastifyReply): void {
  const origin = getRequestOrigin(request) ?? null;
  const administrative = /^\/(?:admin(?:\/|$)|auth(?:\/|$)|v1\/admin(?:\/|$)|oauth\/)/u.test(request.url.split('?')[0]);
  if (administrative) reply.header('cache-control', 'no-store');
  const allowed = administrative ? origin === adminBrowserOrigin(request) : Boolean(origin && appStore.isOriginAllowedGlobally(origin));
  if (origin && allowed) {
    reply.header('access-control-allow-origin', origin);
    reply.header('vary', 'Origin');
    reply.header('access-control-allow-credentials', 'true');
  }
  reply.header(
    'access-control-allow-headers',
    [
      'Authorization',
      'Content-Type',
      'x-api-key',
      'x-goog-api-key',
      'x-gemrouter-session',
      'x-gemrouter-user',
      'x-gemrouter-stateful',
      'x-gemrouter-reset-session',
      'x-gemrouter-backend',
      'x-gemrouter-csrf',
      'x-baribi-session',
      'x-baribi-user',
      'x-baribi-stateful',
      'x-baribi-reset-session',
      'x-baribi-backend',
      'OpenAI-Organization',
      'OpenAI-Project',
    ].join(', '),
  );
  reply.header('access-control-allow-methods', 'GET,POST,PUT,DELETE,OPTIONS');
}

function adminBrowserOrigin(request: FastifyRequest): string {
  // Do not let an app's wildcard origins or untrusted forwarded host grant
  // credentialed browser access to the administration plane.
  const scheme = request.protocol === 'https' || request.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http';
  return `${scheme}://${request.headers.host ?? ''}`;
}

function hasAdminAccess(request: FastifyRequest): boolean {
  const token = getBearerToken(request);
  if (token && stableCompare(token, config.adminToken)) return true;
  return getAdminSession(request) !== null;
}

function ensureAdmin(request: FastifyRequest, reply: FastifyReply): boolean {
  if (!hasAdminAccess(request)) {
    sendError(reply, 401, {
      message: 'Invalid admin token or session',
      type: 'authentication_error',
      code: 'invalid_admin_token',
    });
    return false;
  }
  const origin = getRequestOrigin(request);
  if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method) && origin !== undefined && origin !== null
    && origin !== adminBrowserOrigin(request) && !stableCompare(getBearerToken(request) ?? '', config.adminToken)) {
    sendError(reply, 403, { message: 'Cross-origin dashboard mutations are not allowed', type: 'permission_error', code: 'origin_not_allowed' });
    return false;
  }
  return true;
}

function ensureAdminMutation(request: FastifyRequest, reply: FastifyReply, formCsrf?: string): boolean {
  if (!ensureAdmin(request, reply)) return false;
  if (stableCompare(getBearerToken(request) ?? '', config.adminToken)) return true;
  const session = getAdminSession(request);
  const supplied = formCsrf ?? readHeaderValue(request, 'x-gemrouter-csrf');
  if (!session || !supplied || !stableCompare(session.csrfToken, supplied)) {
    sendError(reply, 403, {
      message: 'A valid dashboard CSRF token is required',
      type: 'permission_error',
      code: 'invalid_csrf_token',
    });
    return false;
  }
  return true;
}

async function ensureClientAccess(
  request: FastifyRequest,
  reply: FastifyReply,
  allowGoogleHeader = false,
): Promise<AuthenticatedClientAccess | null> {
  const reject = (statusCode: number, code: string, appId?: string): void => {
    // Count admission failures separately from inference. Never log supplied
    // credentials, origins, query strings, or request bodies.
    audit.write({ type: 'client.admission.rejected', requestId: request.id, appId,
      route: request.routeOptions.url ?? request.url.split('?')[0], statusCode,
      details: { code } });
  };
  const google = allowGoogleHeader ? request.headers['x-goog-api-key'] : undefined;
  const bearer = getBearerToken(request);
  const token = google === undefined ? bearer : !bearer && typeof google === 'string' ? google.trim() : null;
  if (!token) {
    reject(401, 'missing_api_key');
    sendError(reply, 401, {
      message: 'Missing API key',
      type: 'authentication_error',
      code: 'missing_api_key',
    });
    return null;
  }

  const clientApp = appStore.verify(token);
  if (!clientApp) {
    reject(401, 'invalid_api_key');
    sendError(reply, 401, {
      message: 'Invalid API key',
      type: 'authentication_error',
      code: 'invalid_api_key',
    });
    return null;
  }

  const origin = getRequestOrigin(request) ?? null;
  if (!appStore.isOriginAllowedForApp(clientApp, origin)) {
    reject(403, 'origin_not_allowed', clientApp.id);
    sendError(reply, 403, {
      message: `Origin not allowed for app ${clientApp.name}`,
      type: 'permission_error',
      code: 'origin_not_allowed',
    });
    return null;
  }

  if (!appStore.consumeRateLimit(clientApp)) {
    reject(429, 'rate_limit_exceeded', clientApp.id);
    sendError(reply, 429, {
      message: 'Rate limit exceeded',
      type: 'rate_limit_error',
      code: 'rate_limit_exceeded',
    });
    return null;
  }

  const release = await appStore.acquireConcurrency(
    clientApp,
    concurrencyPriority(request, clientApp),
    config.bootstrapApp.concurrencyWaitMs,
  );

  if (!release) {
    reject(429, 'concurrency_limit_exceeded', clientApp.id);
    sendError(reply, 429, {
      message: 'Concurrency limit exceeded',
      type: 'rate_limit_error',
      code: 'concurrency_limit_exceeded',
    });
    return null;
  }

  return { app: clientApp, release };
}

function ensureModelAllowed(
  reply: FastifyReply,
  clientApp: AuthenticatedClientApp | ApiAppRecord,
  modelId: string,
): boolean {
  if (!appStore.isModelAllowed(clientApp, modelId)) {
    sendError(reply, 403, {
      message: `Model ${modelId} is not enabled for app ${clientApp.name}`,
      type: 'permission_error',
      code: 'model_not_allowed',
      param: 'model',
    });
    return false;
  }
  return true;
}

function isConfiguredTextModel(modelId: string): boolean {
  const normalized = normalizeModelId(modelId);
  if (GEMINI_DECISION_MODELS.includes(normalized) || isGeminiTtsModelId(normalized)) return false;
  if (config.freeTierPolicy.textModelIds.includes(normalized)) return true;
  return config.modelIds.map((model) => model.toLowerCase()).includes(normalized) &&
    !config.freeTierPolicy.audioModelIds.includes(normalized) &&
    !config.freeTierPolicy.embeddingModelIds.includes(normalized);
}

function textModelsAllowedForApp(clientApp: AuthenticatedClientApp | ApiAppRecord): string[] {
  return config.modelIds
    .map((model) => normalizeModelId(model))
    .filter((modelId) => appStore.isModelAllowed(clientApp, modelId) && isConfiguredTextModel(modelId));
}

function resolveTextModelForApp(
  clientApp: AuthenticatedClientApp | ApiAppRecord,
  requestedModel: string,
): { model: string; requestedModel: string; policyFallbackReason?: string; allowedModelIds: string[]; nvidiaCandidateIds?: string[] } | null {
  const requested = normalizeModelId(requestedModel);
  if (GEMINI_DECISION_MODELS.includes(requested)) {
    throw new LLMProviderError('gemini_api_invalid_request', 'gemini-api', 'Use POST /v1beta/decisions for Gemini Decision models.', { statusCode: 400 });
  }
  if (isGeminiLiveModelId(requested) || isGeminiNativeAudioModelId(requested)) {
    throw new LLMProviderError('gemini_api_invalid_request', 'gemini-api', 'Use the Gemini Live WebSocket for Live models.', { statusCode: 400 });
  }
  if (isGeminiTtsModelId(requested)) {
    throw new LLMProviderError('gemini_api_invalid_request', 'gemini-api', 'Use POST /v1/audio/speech for speech models.', { statusCode: 400 });
  }
  const allowedModelIds = textModelsAllowedForApp(clientApp);
  if (config.economyGemmaAppIds.includes(clientApp.id) && /^gemma-4-/.test(requested)) {
    const economyGemini = allowedModelIds.filter((model) =>
      /^gemma-4-/.test(model) || /^gemini-[\d.]+-flash-lite(?:-preview)?$/.test(model));
    const nvidiaCandidateIds = allowedModelIds.filter((model) => /^nvidia\/nemotron-/.test(model));
    const model = economyGemini.includes(requested) ? requested
      : config.freeTierPolicy.fallbackModelIds.find((candidate) => economyGemini.includes(candidate));
    if (model) return { model, requestedModel: requested, allowedModelIds: economyGemini, nvidiaCandidateIds,
      ...(model !== requested ? { policyFallbackReason: 'app_model_not_allowed' } : {}) };
    // Keep an explicitly granted exact NVIDIA fallback when none of the Gemini models is enabled.
    if (nvidiaCandidateIds.length && allowedModelIds.includes('nvidia-auto')) {
      return { model: 'nvidia-auto', requestedModel: requested, allowedModelIds: economyGemini, nvidiaCandidateIds,
        policyFallbackReason: 'app_model_not_allowed' };
    }
    return null;
  }
  if (isCodexRequest(requested)) {
    if (!config.codex.enabled) throw new LLMProviderError('backend_disabled', 'codex', 'Codex provider is disabled.', { statusCode: 503 });
    if (!config.codex.models.includes(requested)) throw new LLMProviderError('codex_model_unavailable', 'codex', 'Unknown Codex model.', { statusCode: 404 });
    if (!appStore.isModelAllowed(clientApp, requested)) throw new LLMProviderError('codex_model_not_allowed', 'codex', 'Codex/model is not enabled for this app.', { statusCode: 403 });
    return { model: requested, requestedModel: requested, allowedModelIds };
  }
  if (allowedModelIds.length === 0) return null;
  if (appStore.isModelAllowed(clientApp, requested) && isConfiguredTextModel(requested)) {
    return { model: requested, requestedModel: requested, allowedModelIds };
  }
  const fallback = config.freeTierPolicy.fallbackModelIds.find((modelId) => allowedModelIds.includes(modelId)) ?? allowedModelIds[0];
  return {
    model: fallback,
    requestedModel: requested,
    allowedModelIds,
    policyFallbackReason: isConfiguredTextModel(requested) ? 'app_model_not_allowed' : 'non_free_or_unsupported_model',
  };
}

function buildSessionOptions(input: {
  model: string;
  allowedModelIds?: string[];
  nvidiaCandidateIds?: string[];
  maxTokens?: number;
  temperature?: number;
  sessionNamespace: string;
  sessionHint?: string;
  user?: string;
  stateful?: boolean;
  fingerprintFallback: string;
  semanticSurface?: ApiSurface;
  backendPreference?: LLMBackendPreference;
}): LLMOptions {
  const rawSessionHint = input.sessionHint || input.user;
  const sessionHint = sanitizeSessionHint(rawSessionHint, input.fingerprintFallback);
  const semanticSurface = input.semanticSurface ?? 'openai';
  const sessionKey = `${input.sessionNamespace}:${semanticSurface}:${sessionHint}`;
  return {
    model: input.model,
    allowedModelIds: input.allowedModelIds,
    nvidiaCandidateIds: input.nvidiaCandidateIds,
    maxTokens: input.maxTokens,
    temperature: input.temperature,
    sessionKey,
    sessionLabel: sessionKey,
    resetSession: input.stateful !== true,
    backendPreference: input.backendPreference,
    thinking: {
      includeThoughts: config.generation.includeThoughts,
      thinkingBudget: config.generation.thinkingBudget,
      thinkingLevel: config.generation.thinkingLevel,
    },
  };
}

function parseBackendPreference(request: FastifyRequest): LLMBackendPreference {
  const raw = readHeaderValue(request, 'x-gemrouter-backend', 'x-baribi-backend');
  if (!raw) return 'auto';
  const value = raw.trim().toLowerCase();
  if (value === 'auto') return 'auto';
  if (value === 'gemini-api' || value === 'gemini' || value === 'ai-studio') return 'gemini-api';
  if (value === 'nvidia' || value === 'nvidia-api' || value === 'nim') return 'nvidia';
  if (value === 'codex') return 'codex';
  throw new Error(`Unsupported backend override: ${raw}`);
}

function buildRequestLlmOptions(input: {
  request: FastifyRequest;
  reply: FastifyReply;
  appRecord: ApiAppRecord;
  user?: string;
  sessionNamespace: string;
  model: string;
  allowedModelIds?: string[];
  nvidiaCandidateIds?: string[];
  maxTokens?: number;
  temperature?: number;
  fingerprintFallback: string;
  semanticSurface?: ApiSurface;
}): LLMOptions {
  const rawSessionHint =
    readHeaderValue(input.request, 'x-gemrouter-session', 'x-baribi-session') ||
    readHeaderValue(input.request, 'x-gemrouter-user', 'x-baribi-user') ||
    input.user;
  const statefulHeader = String(
    readHeaderValue(input.request, 'x-gemrouter-stateful', 'x-baribi-stateful') ?? '',
  )
    .trim()
    .toLowerCase();
  const stateful = ['1', 'true', 'yes', 'on'].includes(statefulHeader);
  const options = buildSessionOptions({
    backendPreference: parseBackendPreference(input.request),
    model: input.model,
    allowedModelIds: input.allowedModelIds,
    nvidiaCandidateIds: input.nvidiaCandidateIds,
    maxTokens: input.maxTokens,
    temperature: input.temperature,
    sessionNamespace: input.sessionNamespace,
    sessionHint: rawSessionHint,
    user: input.user,
    stateful,
    fingerprintFallback: input.fingerprintFallback,
    semanticSurface: input.semanticSurface,
  });
  if (isCodexRequest(input.model)) {
    options.codex = codexRequestPolicy(input.request.body, input.request.headers['x-gemrouter-reasoning-effort'], input.appRecord, options.backendPreference);
    const controller = new AbortController();
    const cancel = () => { if (!input.reply.raw.writableFinished) controller.abort(); };
    const cleanup = () => { input.request.raw.removeListener('aborted', cancel); input.reply.raw.removeListener('close', cancel); };
    input.request.raw.once('aborted', cancel);
    input.reply.raw.once('close', () => { cancel(); cleanup(); });
    input.reply.raw.once('finish', cleanup);
    options.signal = controller.signal;
    options.deadline = getStartedAt(input.request) + config.codex.timeoutMs;
  }
  return options;
}

function buildSemanticProfile(input: {
  surface: ApiSurface;
  channel: SemanticChannel;
  outputMode: SemanticOutputMode;
  jsonSchema?: unknown;
  jsonPresentation?: SemanticJsonPresentation;
  actionPolicy?: SemanticActionPolicy;
}): SemanticProfile {
  return {
    surface: input.surface,
    channel: input.channel,
    outputMode: input.outputMode,
    jsonSchema: input.jsonSchema,
    jsonPresentation: input.jsonPresentation,
    actionPolicy: input.actionPolicy,
  };
}

function flattenPrompt(messages: LLMMessage[]): string {
  return messages.map((message) => `${message.role}: ${message.content}`).join('\n');
}

interface FreeTierPolicyState {
  checkedAt: string | null;
  pricingUrl: string;
  textModelIds: string[];
  audioModelIds: string[];
  embeddingModelIds: string[];
  addedModelIds: string[];
  removedConfiguredModelIds: string[];
  unavailableConfiguredModelIds: string[];
  alerts: Array<{ level: 'warning' | 'critical'; message: string; modelIds: string[] }>;
  lastError?: string;
}

let freeTierPolicyState: FreeTierPolicyState = loadFreeTierPolicyState();
let freeTierPolicyRefresh: Promise<FreeTierPolicyState> | null = null;

function emptyFreeTierPolicyState(): FreeTierPolicyState {
  return {
    checkedAt: null,
    pricingUrl: config.freeTierPolicy.pricingUrl,
    textModelIds: config.freeTierPolicy.textModelIds,
    audioModelIds: config.freeTierPolicy.audioModelIds,
    embeddingModelIds: config.freeTierPolicy.embeddingModelIds,
    addedModelIds: [],
    removedConfiguredModelIds: [],
    unavailableConfiguredModelIds: [],
    alerts: [],
  };
}

function loadFreeTierPolicyState(): FreeTierPolicyState {
  if (!existsSync(config.freeTierPolicy.storePath)) return emptyFreeTierPolicyState();
  try {
    const parsed = JSON.parse(readFileSync(config.freeTierPolicy.storePath, 'utf8')) as Partial<FreeTierPolicyState>;
    const loaded = { ...emptyFreeTierPolicyState(), ...parsed };
    const sanitized: FreeTierPolicyState = {
      ...loaded,
      textModelIds: readStringList(loaded.textModelIds),
      audioModelIds: readStringList(loaded.audioModelIds),
      embeddingModelIds: readStringList(loaded.embeddingModelIds),
      addedModelIds: readStringList(loaded.addedModelIds),
      removedConfiguredModelIds: readStringList(loaded.removedConfiguredModelIds),
      unavailableConfiguredModelIds: readStringList(loaded.unavailableConfiguredModelIds),
      alerts: (Array.isArray(loaded.alerts) ? loaded.alerts : []).map((alert) => ({
        ...alert,
        modelIds: readStringList(alert.modelIds),
      })).filter((alert) => alert.modelIds.length > 0),
    };
    if (JSON.stringify(sanitized) !== JSON.stringify(loaded)) saveFreeTierPolicyState(sanitized);
    return sanitized;
  } catch {
    return emptyFreeTierPolicyState();
  }
}

function saveFreeTierPolicyState(state: FreeTierPolicyState): void {
  mkdirSync(path.dirname(config.freeTierPolicy.storePath), { recursive: true });
  writeFileSync(config.freeTierPolicy.storePath, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
}

function extractJsonObject(value: string): Record<string, unknown> | null {
  const start = value.indexOf('{');
  const end = value.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(value.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function readStringList(value: unknown): string[] {
  return Array.isArray(value)
    ? [...new Set(filterRetiredGeminiModelIds(value.map((item) => normalizeModelId(String(item)))))]
    : [];
}

function isParsedFreeTierRouterCandidate(modelId: string): boolean {
  if (isGeminiImageGenerationModelId(modelId)) return false;
  if (/robotics|computer-use|deep-research|veo|imagen|lyria|banana/i.test(modelId)) return false;
  return /^(gemini|gemma)-/i.test(modelId);
}

async function refreshFreeTierPolicyIfStale(force = false): Promise<FreeTierPolicyState> {
  if (!config.freeTierPolicy.enabled) return freeTierPolicyState;
  const checkedAt = Date.parse(String(freeTierPolicyState.checkedAt ?? ''));
  if (!force && Number.isFinite(checkedAt) && Date.now() - checkedAt < config.freeTierPolicy.refreshMs) {
    return freeTierPolicyState;
  }
  if (freeTierPolicyRefresh) return freeTierPolicyRefresh;
  freeTierPolicyRefresh = (async () => {
    try {
      const page = await fetch(config.freeTierPolicy.pricingUrl, {
        signal: AbortSignal.timeout(30_000),
      }).then(async (response) => {
        if (!response.ok) throw new Error(`pricing fetch failed: HTTP ${response.status}`);
        return response.text();
      });
      const text = page
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .slice(0, 120_000);
      const response = await llm.chat([
        {
          role: 'system',
          content: 'Extract Gemini API Free Tier model ids from the pricing page. Return only JSON.',
        },
        {
          role: 'user',
          content: [
            'Return JSON with keys textModelIds, audioModelIds, embeddingModelIds.',
            'Include only models whose standard free tier input and output are free or available free of charge.',
            'Exclude image-generation/video/paid-only models.',
            text,
          ].join('\n'),
        },
      ], {
        model: config.freeTierPolicy.parseModel,
        allowedModelIds: config.freeTierPolicy.fallbackModelIds,
      });
      const parsed = extractJsonObject(response.content) ?? {};
      const textModelIds = readStringList(parsed.textModelIds).filter((id) => !GEMINI_DECISION_MODELS.includes(id));
      const audioModelIds = readStringList(parsed.audioModelIds);
      const embeddingModelIds = readStringList(parsed.embeddingModelIds);
      const rawDiagnostics = ((geminiApiLlm.getDiagnostics?.() ?? {}) as Record<string, unknown>);
      const rawApiModelIds = new Set(
        (Array.isArray(rawDiagnostics.models) ? rawDiagnostics.models : [])
          .map((model) => String((model as Record<string, unknown>).id ?? '').trim())
          .filter(Boolean),
      );
      const discoveredFree = new Set([...textModelIds, ...audioModelIds, ...embeddingModelIds]);
      const configuredFree = new Set(config.freeTierPolicy.allModelIds);
      // A model is only "new" if we have never catalogued it. Models already present in the
      // curated rate-limit table are known on purpose (some we route, some we deliberately
      // skip because they have no usable free quota), so they must not raise a false alarm.
      const knownModelIds = new Set(Object.keys(config.geminiApi.limits).map((modelId) => modelId.toLowerCase()));
      const addedModelIds = [...discoveredFree]
        .filter((modelId) => !configuredFree.has(modelId))
        .filter((modelId) => !knownModelIds.has(modelId))
        .filter((modelId) => rawApiModelIds.has(modelId))
        .filter((modelId) => isParsedFreeTierRouterCandidate(modelId))
        .filter((modelId) => !audioModelIds.includes(modelId) && !embeddingModelIds.includes(modelId));
      const removedConfiguredModelIds = [...configuredFree].filter((modelId) =>
        !discoveredFree.has(modelId) && !rawApiModelIds.has(modelId)
      );
      const unavailableConfiguredModelIds = config.freeTierPolicy.textModelIds.filter((modelId) => !rawApiModelIds.has(modelId));
      const alerts: FreeTierPolicyState['alerts'] = [];
      if (addedModelIds.length > 0) {
        alerts.push({ level: 'warning', message: 'attenzione nuovi modelli disponibili', modelIds: addedModelIds });
      }
      if (removedConfiguredModelIds.length > 0 || unavailableConfiguredModelIds.length > 0) {
        alerts.push({
          level: 'critical',
          message: 'attenzione un modello configurato non è più disponibile',
          modelIds: [...new Set([...removedConfiguredModelIds, ...unavailableConfiguredModelIds])],
        });
      }
      freeTierPolicyState = {
        checkedAt: new Date().toISOString(),
        pricingUrl: config.freeTierPolicy.pricingUrl,
        textModelIds: textModelIds.length > 0 ? textModelIds : config.freeTierPolicy.textModelIds,
        audioModelIds: audioModelIds.length > 0 ? audioModelIds : config.freeTierPolicy.audioModelIds,
        embeddingModelIds: embeddingModelIds.length > 0 ? embeddingModelIds : config.freeTierPolicy.embeddingModelIds,
        addedModelIds,
        removedConfiguredModelIds,
        unavailableConfiguredModelIds,
        alerts,
      };
      saveFreeTierPolicyState(freeTierPolicyState);
    } catch (error) {
      freeTierPolicyState = {
        ...freeTierPolicyState,
        checkedAt: new Date().toISOString(),
        lastError: error instanceof Error ? error.message : String(error),
      };
      saveFreeTierPolicyState(freeTierPolicyState);
    } finally {
      freeTierPolicyRefresh = null;
    }
    return freeTierPolicyState;
  })();
  return freeTierPolicyRefresh;
}

function recordInteraction(input: {
  request: FastifyRequest;
  route: string;
  appRecord: ApiAppRecord;
  model: string;
  requestedModel?: string;
  policyFallbackReason?: string;
  messages: LLMMessage[];
  responseText?: string;
  usage?: UsageSummary;
  status: 'succeeded' | 'failed';
  statusCode: number;
  provider?: string;
  response?: Partial<LLMResponse>;
  llmError?: unknown;
  error?: string;
}): void {
  const response = input.response ?? buildInteractionResponseFromError(input.llmError);
  const usage = input.usage ?? (response?.backend === 'codex' ? responseUsage(input.messages, '', response) : undefined);
  interactions.record({
    requestId: input.request.id,
    appId: input.appRecord.id,
    appName: input.appRecord.name,
    route: input.route,
    model: input.model,
    requestedModel: input.requestedModel ?? input.model,
    backendModel: response?.backendModel,
    codexAccountId: response?.codexAccountId,
    codexAccountFallbackFrom: response?.codexAccountFallbackFrom,
    reasoningEffort: response?.reasoningEffort,
    apiKeyId: response?.apiKeyId,
    quotaGroup: response?.quotaGroup,
    prompt: flattenPrompt(input.messages),
    response: input.responseText,
    usage,
    usageSource: response?.usageSource === 'unavailable' || (response?.backend === 'codex' && !usage) ? 'unavailable' : undefined,
    status: input.status,
    statusCode: input.statusCode,
    latencyMs: Date.now() - getStartedAt(input.request),
    origin: getRequestOrigin(input.request),
    provider: input.provider ?? response?.provider,
    fallbackReason: response?.fallbackReason,
    finishReason: response?.finishReason,
    policyFallbackReason: input.policyFallbackReason,
    fallbackAttempts: response?.fallbackAttempts,
    error: input.error,
  });
}

function buildInteractionResponseFromError(error: unknown): Partial<LLMResponse> | undefined {
  if (!(error instanceof LLMProviderError)) return undefined;
  return {
    provider: error.backend,
    backend: error.backend,
    backendModel: error.options.upstreamModel ?? undefined,
    apiKeyId: error.options.upstreamApiKeyId ?? undefined,
    quotaGroup: error.options.upstreamQuotaGroup ?? undefined,
    fallbackFrom: error.options.fallbackFrom,
    fallbackReason: error.options.fallbackReason ?? error.code,
    fallbackAttempts: error.options.fallbackAttempts,
    usage: error.options.usage,
    usageSource: error.backend === 'codex' && !error.options.usage ? 'unavailable' : undefined,
  };
}

function sanitizeLlmDiagnostics(
  input: Record<string, unknown> | null,
  options?: { includeSensitive?: boolean },
): Record<string, unknown> | null {
  if (!input) return null;
  const rawGeminiApi = input.geminiApi && typeof input.geminiApi === 'object'
    ? input.geminiApi as Record<string, unknown>
    : null;
  const rawOllama = input.ollama && typeof input.ollama === 'object'
    ? input.ollama as Record<string, unknown>
    : null;
  const rawNvidia = input.nvidia && typeof input.nvidia === 'object'
    ? input.nvidia as Record<string, unknown>
    : null;
  return {
    provider: input.provider ?? null,
    model: input.model ?? null,
    backendOrder: input.backendOrder ?? [],
    configuredDefaultBackend: input.configuredDefaultBackend ?? null,
    lastBackendUsed: input.lastBackendUsed ?? null,
    lastFallbackFrom: input.lastFallbackFrom ?? null,
    lastFallbackReason: input.lastFallbackReason ?? null,
    lastResolutionAt: input.lastResolutionAt ?? null,
    lastError: input.lastError ?? null,
    geminiApi:
      rawGeminiApi
        ? {
          provider: rawGeminiApi.provider ?? 'gemini-api',
          enabled: rawGeminiApi.enabled ?? null,
          available: rawGeminiApi.available ?? null,
          configuredKeyCount: rawGeminiApi.configuredKeyCount ?? 0,
          usableKeyCount: rawGeminiApi.usableKeyCount ?? 0,
          defaultTier: rawGeminiApi.defaultTier ?? null,
          baseUrl: rawGeminiApi.baseUrl ?? null,
          version: rawGeminiApi.version ?? null,
          keys: options?.includeSensitive ? rawGeminiApi.keys ?? [] : undefined,
          quotaGroups: options?.includeSensitive ? rawGeminiApi.quotaGroups ?? [] : undefined,
          quotaUpdatedAt: rawGeminiApi.quotaUpdatedAt ?? null,
          modelDiscovery: rawGeminiApi.modelDiscovery ?? null,
          accountModels: rawGeminiApi.accountModels ?? null,
          models: rawGeminiApi.models ?? [],
          lastSelectedKeyId: rawGeminiApi.lastSelectedKeyId ?? null,
          lastSelectedQuotaGroup: rawGeminiApi.lastSelectedQuotaGroup ?? null,
          lastResolvedModel: rawGeminiApi.lastResolvedModel ?? null,
          lastError: rawGeminiApi.lastError ?? null,
          lastFailureAt: rawGeminiApi.lastFailureAt ?? null,
          lastSuccessAt: rawGeminiApi.lastSuccessAt ?? null,
          lastLatencyMs: rawGeminiApi.lastLatencyMs ?? null,
          lastUpstreamError: rawGeminiApi.lastUpstreamError ?? null,
        }
        : null,
    ollama: rawOllama
      ? {
        provider: rawOllama.provider ?? 'ollama',
        enabled: rawOllama.enabled ?? null,
        available: rawOllama.available ?? null,
        configuredEndpointCount: rawOllama.configuredEndpointCount ?? 0,
        configuredModelCount: rawOllama.configuredModelCount ?? 0,
        excludeCloudModels: rawOllama.excludeCloudModels ?? null,
        defaultModel: rawOllama.defaultModel ?? null,
        models: rawOllama.models ?? [],
        benchmarks: options?.includeSensitive ? rawOllama.benchmarks ?? [] : undefined,
        lastModel: rawOllama.lastModel ?? null,
        lastSuccessAt: rawOllama.lastSuccessAt ?? null,
        lastFailureAt: rawOllama.lastFailureAt ?? null,
        lastError: rawOllama.lastError ?? null,
      }
      : null,
    nvidia: rawNvidia
      ? {
        provider: rawNvidia.provider ?? 'nvidia',
        enabled: rawNvidia.enabled ?? null,
        available: rawNvidia.available ?? null,
        baseUrl: rawNvidia.baseUrl ?? null,
        keyPreview: options?.includeSensitive ? rawNvidia.keyPreview ?? null : undefined,
        rpm: rawNvidia.rpm ?? null,
        inflight: rawNvidia.inflight ?? null,
        race: rawNvidia.race ?? null,
        probe: rawNvidia.probe ?? null,
        models: rawNvidia.models ?? [],
        lastResolvedModel: rawNvidia.lastResolvedModel ?? null,
        lastError: rawNvidia.lastError ?? null,
        lastUpstreamError: rawNvidia.lastUpstreamError ?? null,
        lastSuccessAt: rawNvidia.lastSuccessAt ?? null,
        lastFailureAt: rawNvidia.lastFailureAt ?? null,
        lastLatencyMs: rawNvidia.lastLatencyMs ?? null,
        scoreboardUpdatedAt: rawNvidia.scoreboardUpdatedAt ?? null,
      }
      : null,
  };
}

function resolveProviderLabel(response: LLMResponse): string {
  return response.provider || response.backend || 'unknown';
}

function applyBackendHeaders(reply: FastifyReply, response: LLMResponse): void {
  if (response.codexAccountId) reply.header('x-gemrouter-codex-account', response.codexAccountId);
  if (response.codexAccountFallbackFrom) reply.header('x-gemrouter-codex-account-fallback-from', response.codexAccountFallbackFrom);
  if (response.reasoningEffort) reply.header('x-gemrouter-reasoning-effort', response.reasoningEffort);
  if (response.usageSource) reply.header('x-gemrouter-usage-source', response.usageSource);
  if (response.streamingMode) reply.header('x-gemrouter-stream-mode', response.streamingMode);
  if (response.ignoredParameters?.length) reply.header('x-gemrouter-ignored-parameters', response.ignoredParameters.join(','));
  if (response.backend) reply.header('x-gemrouter-backend', response.backend);
  reply.header('x-gemrouter-provider', resolveProviderLabel(response));
  if (response.fallbackFrom) reply.header('x-gemrouter-fallback-from', response.fallbackFrom);
  if (response.fallbackReason) reply.header('x-gemrouter-fallback-reason', response.fallbackReason);
  if (response.backendModel) reply.header('x-gemrouter-backend-model', response.backendModel);
  if (response.apiKeyId) reply.header('x-gemrouter-api-key-id', response.apiKeyId);
  if (response.quotaGroup) reply.header('x-gemrouter-quota-group', response.quotaGroup);
  if (response.quotaSource) reply.header('x-gemrouter-quota-source', response.quotaSource);
}

function withFallbackReason(response: LLMResponse, fallbackReason?: string): LLMResponse {
  if (!fallbackReason || response.fallbackReason) return response;
  return { ...response, fallbackReason };
}

function applyErrorHeaders(reply: FastifyReply, error: unknown): void {
  if (!(error instanceof LLMProviderError)) return;
  reply.header('x-gemrouter-backend', error.backend);
  reply.header('x-gemrouter-provider', error.backend);
  if (error.options.fallbackFrom) reply.header('x-gemrouter-fallback-from', error.options.fallbackFrom);
  if (error.options.fallbackReason) reply.header('x-gemrouter-fallback-reason', error.options.fallbackReason);
}

function buildAuditDetailsFromResponse(response: LLMResponse): Record<string, unknown> {
  return {
    provider: resolveProviderLabel(response),
    backend: response.backend ?? null,
    backendModel: response.backendModel ?? null,
    fallbackFrom: response.fallbackFrom ?? null,
    fallbackReason: response.fallbackReason ?? null,
  };
}

async function* bufferedStream(response: LLMResponse) {
  yield { content: response.content, model: response.model };
  return response;
}

function buildStreamResponseHeaders(request: FastifyRequest, response?: LLMResponse): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
    'x-request-id': request.id,
  };
  if (response?.backend) headers['x-gemrouter-backend'] = response.backend;
  if (response?.provider) headers['x-gemrouter-provider'] = response.provider;
  if (response?.fallbackFrom) headers['x-gemrouter-fallback-from'] = response.fallbackFrom;
  if (response?.fallbackReason) headers['x-gemrouter-fallback-reason'] = response.fallbackReason;
  if (response?.backendModel) headers['x-gemrouter-backend-model'] = response.backendModel;
  if (response?.apiKeyId) headers['x-gemrouter-api-key-id'] = response.apiKeyId;
  if (response?.quotaGroup) headers['x-gemrouter-quota-group'] = response.quotaGroup;
  if (response?.quotaSource) headers['x-gemrouter-quota-source'] = response.quotaSource;
  if (response?.usageSource) headers['x-gemrouter-usage-source'] = response.usageSource;
  if (response?.reasoningEffort) headers['x-gemrouter-reasoning-effort'] = response.reasoningEffort;
  if (response?.codexAccountId) headers['x-gemrouter-codex-account'] = response.codexAccountId;
  if (response?.codexAccountFallbackFrom) headers['x-gemrouter-codex-account-fallback-from'] = response.codexAccountFallbackFrom;
  if (response?.streamingMode || response?.fallbackFrom === 'codex') headers['x-gemrouter-stream-mode'] = 'buffered';
  if (response?.ignoredParameters?.length) headers['x-gemrouter-ignored-parameters'] = response.ignoredParameters.join(',');
  return headers;
}

function buildNdjsonResponseHeaders(request: FastifyRequest, response?: LLMResponse): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/x-ndjson; charset=utf-8',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
    'x-request-id': request.id,
  };
  if (response?.backend) headers['x-gemrouter-backend'] = response.backend;
  if (response?.provider) headers['x-gemrouter-provider'] = response.provider;
  if (response?.fallbackFrom) headers['x-gemrouter-fallback-from'] = response.fallbackFrom;
  if (response?.fallbackReason) headers['x-gemrouter-fallback-reason'] = response.fallbackReason;
  if (response?.backendModel) headers['x-gemrouter-backend-model'] = response.backendModel;
  if (response?.apiKeyId) headers['x-gemrouter-api-key-id'] = response.apiKeyId;
  if (response?.quotaGroup) headers['x-gemrouter-quota-group'] = response.quotaGroup;
  if (response?.quotaSource) headers['x-gemrouter-quota-source'] = response.quotaSource;
  if (response?.usageSource) headers['x-gemrouter-usage-source'] = response.usageSource;
  if (response?.reasoningEffort) headers['x-gemrouter-reasoning-effort'] = response.reasoningEffort;
  if (response?.codexAccountId) headers['x-gemrouter-codex-account'] = response.codexAccountId;
  if (response?.codexAccountFallbackFrom) headers['x-gemrouter-codex-account-fallback-from'] = response.codexAccountFallbackFrom;
  if (response?.streamingMode || response?.fallbackFrom === 'codex') headers['x-gemrouter-stream-mode'] = 'buffered';
  if (response?.ignoredParameters?.length) headers['x-gemrouter-ignored-parameters'] = response.ignoredParameters.join(',');
  return headers;
}

function mapLlmErrorToHttp(error: unknown): {
  statusCode: number;
  type: string;
  code: string;
  message: string;
} {
  if (error instanceof LLMProviderError) {
    const statusCode = error.options.statusCode ?? 502;
    if (error.backend === 'codex') return {
      statusCode, code: error.code, message: error.message,
      type: statusCode === 429 ? 'rate_limit_error' : statusCode === 403 ? 'permission_error'
        : statusCode === 400 || statusCode === 404 ? 'invalid_request_error' : 'server_error',
    };
    const type =
      error.code === 'gemini_api_rate_limited' ||
      error.code === 'gemini_api_quota_unavailable'
        ? 'rate_limit_error'
        : error.code === 'gemini_api_invalid_request' ||
            error.code === 'gemini_api_model_not_found'
          ? 'invalid_request_error'
          : 'server_error';
    return {
      statusCode,
      type,
      code: error.code,
      message: error.message,
    };
  }

  const message = error instanceof Error ? error.message : String(error);
  if (/unsupported backend override/i.test(message)) {
    return {
      statusCode: 400,
      type: 'invalid_request_error',
      code: 'invalid_backend_override',
      message,
    };
  }
  return {
    statusCode: 500,
    type: 'server_error',
    code: 'llm_request_failed',
    message,
  };
}

function classifyInteractionRoute(route: string): string {
  const family = interactionFamily(route);
  if (family !== 'standard') return family;
  if (route.includes('/audio/speech') || /\/(?:admin\/)?tts(?:\?|$)/.test(route)) return 'tts';
  if (route.includes('/images/generations')) return 'images';
  if (route.includes('/embeddings') || route.includes('/api/embed')) return 'embeddings';
  if (route.includes('/chat/completions')) return 'chat';
  if (route.includes('/responses')) return 'responses';
  if (route.includes('/api/chat')) return 'ollama_chat';
  if (route.includes('/api/generate')) return 'ollama_generate';
  if (route.includes('/models') || route.includes('/api/tags') || route.includes('/api/show')) return 'models';
  return 'other';
}

function formatHourLabel(timestamp: number): string {
  return new Date(timestamp).toISOString().slice(11, 16);
}

function buildProviderModelState(
  geminiApi: Record<string, unknown>,
): Array<Record<string, unknown>> {
  const apiModels = Array.isArray(geminiApi.models) ? geminiApi.models as Record<string, unknown>[] : [];
  const apiModelIds = new Set(apiModels.map((model) => String(model.id ?? '').trim()).filter(Boolean));
  const apiAvailable = geminiApi.available === true;

  return buildCompatibleSurfaceModelCatalog(geminiApi, 'chat-or-image').map((model) => {
    const modelId = String(model.id ?? '').trim();
    const descriptor = describePublicModel(modelId);
    return {
      ...descriptor,
      displayName: model.displayName ?? descriptor.label,
      label: model.label ?? descriptor.label,
      capabilities: model.capabilities ?? inferModelCapabilities(modelId, ['generateContent']),
      available: apiAvailable && (apiModelIds.size === 0 || apiModelIds.has(modelId)),
      backends: {
        geminiApi: apiAvailable && (apiModelIds.size === 0 || apiModelIds.has(modelId)),
      },
    };
  });
}

// NVIDIA catalog entries for the app model picker: the tier aliases (nvidia-auto / …)
// plus each enabled vendor-prefixed model. All are chat-capable so the admin can grant
// them to an app exactly like Gemini models.
function buildNvidiaCatalogEntries(): Array<Record<string, unknown>> {
  if (!config.nvidia.enabled) return [];
  const enabled = config.nvidia.models.filter((model) => model.enabled);
  const tiers = [...new Set(enabled.map((model) => model.tier))];
  const chatCaps = { chat: true, imageGeneration: false, live: false, nativeAudio: false, tts: false, embeddings: false };
  const aliasEntries = ['nvidia-auto', ...tiers.map((tier) => `nvidia-${tier}`)].map((id) => ({
    id,
    displayName: id,
    label: id,
    provider: 'nvidia',
    supportedGenerationMethods: ['generateContent'],
    capabilities: chatCaps,
  }));
  const modelEntries = enabled.map((model) => ({
    id: model.id,
    displayName: model.id,
    label: `${model.id} [${model.tier}]`,
    provider: 'nvidia',
    supportedGenerationMethods: ['generateContent'],
    capabilities: chatCaps,
  }));
  return [...aliasEntries, ...modelEntries];
}

function buildAdminModelCatalog(
  geminiApi: Record<string, unknown>,
): Array<Record<string, unknown>> {
  const discovered = Array.isArray(geminiApi.models) ? geminiApi.models as Array<Record<string, unknown>> : [];
  const freeTextModelIds = new Set(config.freeTierPolicy.textModelIds);
  if (discovered.length > 0) {
    const discoveredCatalog = buildDiscoveredModelCatalog(
      discovered.map((model) => ({
        id: String(model.id ?? '').trim(),
        displayName: typeof model.displayName === 'string' ? model.displayName : null,
        supportedGenerationMethods: Array.isArray(model.supportedGenerationMethods)
          ? model.supportedGenerationMethods.map((method) => String(method))
          : [],
      })).filter((model) => freeTextModelIds.has(model.id)),
    );
    const byId = new Map(
      discoveredCatalog.map((model) => [model.id, model] as const),
    );
    return config.freeTierPolicy.textModelIds
      .map((modelId) => byId.get(modelId))
      .filter(Boolean) as unknown as Array<Record<string, unknown>>;
  }

  return config.freeTierPolicy.textModelIds.map((modelId) => ({
    id: modelId,
    displayName: modelId,
    label: modelId,
    supportedGenerationMethods: ['generateContent'],
    capabilities: inferModelCapabilities(modelId, ['generateContent']),
  }));
}

// The app model picker is an authorization surface, so it must represent every ID
// accepted by config.modelIds. Provider-specific entries carry richer metadata;
// configured entries absent from discovery still receive a safe capability fallback.
function buildAppPickerModelCatalog(geminiApi: Record<string, unknown>): Array<Record<string, unknown>> {
  const embeddingEntries = (config.geminiApi.enabled ? config.freeTierPolicy.embeddingModelIds : []).map((id) => ({
    id,
    displayName: id,
    label: `${id} [embeddings]`,
    provider: 'gemini-api',
    supportedGenerationMethods: ['embedContent'],
    capabilities: { chat: false, imageGeneration: false, live: false, nativeAudio: false, tts: false, embeddings: true, longRunning: false },
  }));
  const speechEntries = config.speech.modelIds.map((id) => ({
    id, displayName: id, label: `${id} [tts]`, provider: 'gemini-api',
    supportedGenerationMethods: ['generateContent'], capabilities: inferModelCapabilities(id, ['generateContent']),
  }));
  const providerEntries = [...buildAdminModelCatalog(geminiApi), ...embeddingEntries, ...speechEntries, ...buildNvidiaCatalogEntries(),
    ...codexLlm.models().map((model) => ({ id: model.model, provider: 'codex', displayName: model.displayName,
      supportedReasoningEfforts: model.supportedReasoningEfforts, available: true, capabilities: { chat: true } }))];
  const byId = new Map(
    providerEntries.map((entry) => [String(entry.id ?? '').trim().toLowerCase(), entry] as const),
  );
  const agnesImageModels = new Set(config.agnes.imageModels);
  const agnesVideoModels = new Set(config.agnes.videoModels);

  return config.modelIds.filter((id) => !GEMINI_DECISION_MODELS.includes(id)).map((modelId) => {
    const normalized = modelId.trim().toLowerCase();
    const providerEntry = byId.get(normalized);
    if (providerEntry) return providerEntry;

    const isAgnesImage = agnesImageModels.has(normalized);
    const isAgnesVideo = agnesVideoModels.has(normalized);
    const provider = isAgnesImage || isAgnesVideo
      ? 'agnes'
      : /^(gemini|gemma)-/.test(normalized)
        ? 'gemini-api'
        : isCodexRequest(normalized) ? 'codex' : 'ollama';
    const capabilities = {
      chat: !isAgnesImage && !isAgnesVideo,
      imageGeneration: isAgnesImage,
      live: false,
      nativeAudio: false,
      tts: false,
      embeddings: false,
      longRunning: isAgnesVideo,
    };
    return {
      id: normalized,
      displayName: normalized,
      label: isAgnesVideo ? `${normalized} [video]` : normalized,
      provider,
      supportedGenerationMethods: isAgnesImage || !isAgnesVideo ? ['generateContent'] : [],
      capabilities,
    };
  });
}

function modelSupportsSurface(
  model: Record<string, unknown>,
  mode: 'chat' | 'chat-or-image',
): boolean {
  const capabilities = (model.capabilities as Record<string, unknown> | null) ?? null;
  const chat = capabilities?.chat === true;
  const imageGeneration = capabilities?.imageGeneration === true;
  if (mode === 'chat') return chat;
  return chat || imageGeneration;
}

function buildCompatibleSurfaceModelCatalog(
  geminiApi: Record<string, unknown>,
  mode: 'chat' | 'chat-or-image',
): Array<Record<string, unknown>> {
  return buildAdminModelCatalog(geminiApi).filter((model) => {
    const capabilities = model.capabilities as ReturnType<typeof inferModelCapabilities> | undefined;
    if (capabilities) {
      return mode === 'chat'
        ? capabilities.chat
        : isGemRouterCompatibleModelCapabilities(capabilities);
    }
    return modelSupportsSurface(model, mode);
  });
}

function buildCompatibleSurfaceModelIds(
  geminiApi: Record<string, unknown>,
  mode: 'chat' | 'chat-or-image',
): string[] {
  return buildCompatibleSurfaceModelCatalog(geminiApi, mode)
    .map((model) => String(model.id ?? '').trim())
    .filter(Boolean);
}

function buildProviderSnapshot(
  geminiApi: Record<string, unknown>,
  ollama: Record<string, unknown>,
): Record<string, unknown> {
  const routedModelIds = buildCompatibleSurfaceModelIds(geminiApi, 'chat');
  const ollamaModels = Array.isArray(ollama.models) ? ollama.models as Array<Record<string, unknown>> : [];
  return {
    backend: config.llmRouting.backendOrder[0] ?? 'gemini-api',
    configuredModel: routedModelIds[0] ?? config.modelIds[0] ?? null,
    geminiApi: {
      enabled: geminiApi.enabled ?? null,
      available: geminiApi.available ?? null,
      configuredKeyCount: geminiApi.configuredKeyCount ?? 0,
      usableKeyCount: geminiApi.usableKeyCount ?? 0,
      defaultTier: geminiApi.defaultTier ?? null,
      modelDiscovery: geminiApi.modelDiscovery ?? null,
      lastSelectedKeyId: geminiApi.lastSelectedKeyId ?? null,
      lastSelectedQuotaGroup: geminiApi.lastSelectedQuotaGroup ?? null,
      lastResolvedModel: geminiApi.lastResolvedModel ?? null,
      lastError: geminiApi.lastError ?? null,
      lastFailureAt: geminiApi.lastFailureAt ?? null,
      lastSuccessAt: geminiApi.lastSuccessAt ?? null,
    },
    quota: {
      apiKeys: geminiApi.keys ?? [],
      quotaGroups: geminiApi.quotaGroups ?? [],
      models: geminiApi.models ?? [],
    },
    ollama: {
      enabled: ollama.enabled ?? false,
      available: ollama.available ?? false,
      configuredEndpointCount: ollama.configuredEndpointCount ?? 0,
      configuredModelCount: ollama.configuredModelCount ?? 0,
      defaultModel: ollama.defaultModel ?? null,
      lastModel: ollama.lastModel ?? null,
      lastError: ollama.lastError ?? null,
      lastFailureAt: ollama.lastFailureAt ?? null,
      lastSuccessAt: ollama.lastSuccessAt ?? null,
    },
    models: [
      ...codexLlm.models().map((model) => ({ id: model.model, displayName: model.displayName,
        provider: 'codex', backends: { codex: true }, capabilities: { chat: true }, supportedReasoningEfforts: model.supportedReasoningEfforts })),
      ...buildProviderModelState(geminiApi),
      ...ollamaModels.map((model) => ({
        ...model,
        provider: 'ollama',
        backends: { ollama: ollama.available === true },
      })),
    ],
  };
}

function resolveActiveDefaultBackend(
  backendOrder: LLMBackendId[],
  geminiApiAvailable: boolean,
  nvidiaAvailable = false,
): LLMBackendId {
  for (const backend of backendOrder) {
    if (backend === 'gemini-api' && geminiApiAvailable) return backend;
    if (backend === 'nvidia' && nvidiaAvailable) return backend;
  }
  return backendOrder[0] ?? 'gemini-api';
}

function buildGuestSummary() {
  // Read the complete diagnostics only on the server, then explicitly project the
  // small quota view that is safe to expose on the unauthenticated dashboard.
  const runtime = getRuntimeSnapshot(undefined, { includeSensitiveLlm: true });
  const routing = (runtime.routing as Record<string, unknown> | undefined) ?? {};
  const llm = (runtime.llm as Record<string, unknown> | undefined) ?? {};
  const geminiApi = (llm.geminiApi as Record<string, unknown> | undefined) ?? {};
  const provider = (runtime.provider as Record<string, unknown> | undefined) ?? {};
  const providerQuota = geminiApi;
  const publicApiKeys = Array.isArray(providerQuota.keys)
    ? (providerQuota.keys as Record<string, unknown>[]).map((key) => ({
      id: key.id ?? 'account',
      quotaGroup: key.quotaGroup ?? null,
      enabled: key.enabled !== false,
      priority: key.priority ?? 0,
      lastUsedAt: key.lastUsedAt ?? null,
      lastSuccessAt: key.lastSuccessAt ?? null,
    }))
    : [];
  const publicQuotaGroups = Array.isArray(providerQuota.quotaGroups)
    ? (providerQuota.quotaGroups as Record<string, unknown>[]).map((group) => ({
      id: group.id ?? 'account',
      models: Array.isArray(group.models)
        ? (group.models as Record<string, unknown>[]).map((model) => ({
          model: model.model ?? 'unknown',
          accountIds: model.accountIds ?? [],
          rpm: model.rpm ?? null,
          tpm: model.tpm ?? null,
          rpd: model.rpd ?? null,
          cooldownUntil: model.cooldownUntil ?? null,
          source: model.source ?? 'local-ledger',
        }))
        : [],
    }))
    : [];
  const providerModels = Array.isArray(provider.models) ? provider.models as Record<string, unknown>[] : [];

  // Cumulative RPD per model: sum remaining and limit across all quota groups
  const rpdByModel: Record<string, { remaining: number | null; limit: number | null }> = {};
  for (const group of publicQuotaGroups) {
    for (const m of group.models) {
      const rpd = m.rpd as { remaining?: number | null; limit?: number | null } | null;
      if (!rpd) continue;
      const id = String(m.model);
      if (!rpdByModel[id]) rpdByModel[id] = { remaining: null, limit: null };
      const entry = rpdByModel[id];
      if (typeof rpd.remaining === 'number') entry.remaining = (entry.remaining ?? 0) + rpd.remaining;
      if (typeof rpd.limit === 'number') entry.limit = (entry.limit ?? 0) + rpd.limit;
    }
  }

  const usageWindow = interactions.hourlyWindow(24);
  const stats = usageWindow.totals;
  const recent = interactions.list(240);
  const hourBuckets = usageWindow.buckets.map((bucket) => ({
    label: formatHourLabel(bucket.hourStartMs),
    requests: bucket.requests,
    failed: bucket.failed,
  }));
  const routeCounts = new Map<string, number>();

  for (const record of recent) {
    const routeKey = classifyInteractionRoute(record.route);
    routeCounts.set(routeKey, (routeCounts.get(routeKey) ?? 0) + 1);
  }

  const totalRequests = stats.requests || 0;
  const totalSucceeded = stats.succeeded || 0;
  const totalFailed = stats.failed || 0;
  const successRatePct = totalRequests > 0 ? Math.round((totalSucceeded / totalRequests) * 1000) / 10 : 0;

  return {
    ok: true,
    project: PROJECT_NAME,
    service: SERVICE_NAME,
    ts: new Date().toISOString(),
    runtime: {
      backendOnly: true,
      activeDefaultBackend: routing.activeDefaultBackend ?? null,
      lastBackendUsed: routing.lastBackendUsed ?? null,
      geminiApiAvailable: geminiApi.available ?? null,
    },
    compatibility: {
      defaultSurface: compatibility.get().defaultSurface,
      enabledSurfaces: compatibility.get().enabledSurfaces,
    },
    provider: {
      configuredModel: provider.configuredModel ?? null,
      directModelCount: providerModels.length,
      quota: {
        apiKeys: publicApiKeys,
        quotaGroups: publicQuotaGroups,
        rpdByModel,
        rpdResetAt: new Date(nextPacificDayStartMs()).toISOString(),
        rpdWindow: 'America/Los_Angeles',
      },
    },
    ...mediaCatalog(),
    speech: { models: config.speech.modelIds, queue: speechQueue.snapshot() },
    ollamaLocal: config.ollamaLocal.enabled
      ? { enabled: true, models: ollamaLocalLlm.usage(), rpdResetAt: new Date(nextPacificDayStartMs()).toISOString() }
      : { enabled: false, models: [] },
    agnes: config.agnes.enabled
      ? { enabled: true, models: agnesLlm.usage(), rpdResetAt: new Date(nextPacificDayStartMs()).toISOString() }
      : { enabled: false, models: [] },
    nvidia: (() => {
      const diagnostics = nvidiaLlm.getDiagnostics?.() ?? {};
      if (diagnostics.enabled !== true) return { enabled: false, models: [] };
      return {
        enabled: true,
        available: diagnostics.available === true,
        rpm: diagnostics.rpm ?? null,
        race: diagnostics.race ?? null,
        probe: diagnostics.probe ?? null,
        lastResolvedModel: diagnostics.lastResolvedModel ?? null,
        lastSuccessAt: diagnostics.lastSuccessAt ?? null,
        models: Array.isArray(diagnostics.models) ? diagnostics.models : [],
      };
    })(),
    stats: {
      requests: totalRequests,
      succeeded: totalSucceeded,
      failed: totalFailed,
      successRatePct,
      avgLatencyMs: stats.avgLatencyMs,
      totalTokens: stats.totalTokens,
      knownTotalTokens: stats.knownTotalTokens,
      usageUnavailableRequests: stats.usageUnavailableRequests,
      promptTokens: stats.promptTokens,
      completionTokens: stats.completionTokens,
      windowStartedAt: new Date(usageWindow.startedAtMs).toISOString(),
      windowComplete: usageWindow.complete,
    },
    charts: {
      hourly: hourBuckets,
      routes: [...routeCounts.entries()]
        .sort((left, right) => right[1] - left[1])
        .slice(0, 6)
        .map(([label, requests]) => ({ label, requests })),
    },
  };
}

function getRuntimeSnapshot(
  request?: FastifyRequest,
  options?: { includeSensitiveLlm?: boolean },
): Record<string, unknown> {
  const rawLlmDiagnostics = typeof llm.getDiagnostics === 'function' ? llm.getDiagnostics() : null;
  const sanitizedLlmDiagnostics = sanitizeLlmDiagnostics(rawLlmDiagnostics, { includeSensitive: options?.includeSensitiveLlm });
  const geminiApiDiagnostics = ((sanitizedLlmDiagnostics?.geminiApi as Record<string, unknown> | undefined) ?? {});
  const ollamaDiagnostics = ((sanitizedLlmDiagnostics?.ollama as Record<string, unknown> | undefined) ?? {});
  const nvidiaDiagnostics = ((sanitizedLlmDiagnostics?.nvidia as Record<string, unknown> | undefined) ?? {});
  const backendOrder = (sanitizedLlmDiagnostics?.backendOrder as LLMBackendId[] | undefined) ?? config.llmRouting.backendOrder;
  const configuredDefaultBackend = ((sanitizedLlmDiagnostics?.configuredDefaultBackend as LLMBackendId | undefined) ?? backendOrder[0] ?? 'gemini-api');
  const geminiApiAvailable = Boolean(geminiApiDiagnostics.enabled) && Boolean(geminiApiDiagnostics.available);
  const nvidiaAvailable = Boolean(nvidiaDiagnostics.enabled) && Boolean(nvidiaDiagnostics.available);
  const activeDefaultBackend = resolveActiveDefaultBackend(backendOrder, geminiApiAvailable, nvidiaAvailable);
  const provider = buildProviderSnapshot(geminiApiDiagnostics, ollamaDiagnostics);

  return {
    ok: true,
    project: PROJECT_NAME,
    service: SERVICE_NAME,
    ts: new Date().toISOString(),
    backendOrder,
    fallbackEnabled: backendOrder.length > 1,
    routing: {
      configuredDefaultBackend,
      activeDefaultBackend,
      lastBackendUsed: sanitizedLlmDiagnostics?.lastBackendUsed ?? null,
      lastFallbackFrom: sanitizedLlmDiagnostics?.lastFallbackFrom ?? null,
      lastFallbackReason: sanitizedLlmDiagnostics?.lastFallbackReason ?? null,
      lastResolutionAt: sanitizedLlmDiagnostics?.lastResolutionAt ?? null,
    },
    runtime: {
      backendOnly: true,
    },
    provider,
    models: [
      ...codexLlm.models().map((model) => model.model),
      ...buildCompatibleSurfaceModelIds(geminiApiDiagnostics, 'chat-or-image'),
      ...(geminiApiAvailable ? config.freeTierPolicy.embeddingModelIds : []),
      ...geminiApiLlm.speechModels(config.speech.modelIds),
      ...mediaCatalog().decision.models,
      ...(Array.isArray(ollamaDiagnostics.models)
        ? (ollamaDiagnostics.models as Record<string, unknown>[]).map((model) => String(model.id ?? '').trim()).filter(Boolean)
        : []),
      ...(nvidiaDiagnostics.available === true && Array.isArray(nvidiaDiagnostics.models)
        ? (() => {
          const enabledModels = (nvidiaDiagnostics.models as Record<string, unknown>[])
            .filter((model) => model.enabled !== false);
          // Advertise the same tier aliases the config allowlist derives: only populated tiers.
          const tiers = [...new Set(enabledModels.map((model) => String(model.tier ?? '')).filter(Boolean))];
          return [
            ...enabledModels.map((model) => String(model.id ?? '').trim()).filter(Boolean),
            'nvidia-auto',
            ...tiers.map((tier) => `nvidia-${tier}`),
          ];
        })()
        : []),
    ],
    backends: {
      geminiApi: geminiApiDiagnostics,
      ollama: ollamaDiagnostics,
      nvidia: nvidiaDiagnostics,
      ...(options?.includeSensitiveLlm ? { codex: codexLlm.getDiagnostics() } : {}),
    },
    compatibility: request ? getCompatibilitySnapshot(request) : compatibility.get(),
    llm: sanitizedLlmDiagnostics,
  };
}

function normalizeAllowedModels(
  values: unknown,
  emptyFallback: string[] = config.bootstrapApp.allowedModels,
): string[] {
  const knownModels = new Set(config.modelIds.map((modelId) => modelId.toLowerCase()));
  const fallback = emptyFallback
    .map((modelId) => String(modelId).trim().toLowerCase().replace(/^models\//, ''))
    .filter((modelId) => knownModels.has(modelId));
  if (!Array.isArray(values) || values.length === 0) return [...new Set(fallback)];
  const models = values
    .map((value) => String(value ?? '').trim().toLowerCase().replace(/^models\//, ''))
    .filter((modelId) => modelId && knownModels.has(modelId));
  return models.length > 0 ? [...new Set(models)] : [...new Set(fallback)];
}

function unknownAllowedModels(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  const knownModels = new Set(config.modelIds.map((modelId) => modelId.toLowerCase()));
  return [...new Set(
    values
      .map((value) => String(value ?? '').trim().toLowerCase().replace(/^models\//, ''))
      .filter((modelId) => modelId && !knownModels.has(modelId)),
  )];
}

function validateAppPolicy(body: Record<string, unknown>): void {
  for (const [key, catalog] of [['visionModels', ALL_VISION_MODELS], ['decisionModels', GEMINI_DECISION_MODELS]] as const) {
    const models = body[key];
    if (models !== undefined && (!Array.isArray(models) || models.some((id) => !catalog.includes(id)))) {
      throw Object.assign(new Error('Invalid model list: ' + key), { statusCode: 400 });
    }
  }
  if (Array.isArray(body.allowedModels) && body.allowedModels.some((id) => GEMINI_DECISION_MODELS.includes(id))) {
    throw Object.assign(new Error('Use decisionModels for Decision grants.'), { statusCode: 400 });
  }
  if (['codexEnabled', 'codexFallbackEnabled'].some((key) => body[key] !== undefined && typeof body[key] !== 'boolean')
    || (body.codexAccountId !== undefined && body.codexAccountId !== null && body.codexAccountId !== 'account-1' && body.codexAccountId !== 'account-2' && body.codexAccountId !== 'account-3')
    || (body.codexAccountFallbackEnabled !== undefined && body.codexAccountFallbackEnabled !== null && typeof body.codexAccountFallbackEnabled !== 'boolean')
    || (body.codexReasoningEffort !== undefined && !isCodexReasoningEffort(body.codexReasoningEffort))) {
    throw Object.assign(new Error('Invalid Codex app policy: use boolean flags, a supported reasoning effort and account-1/account-2/account-3 (or null to inherit).'), { statusCode: 400 });
  }
}

function listPublicEndpoints(): string[] {
  const endpoints = ['/', '/health', '/admin', '/auth/me', '/dashboard/summary'];
  if (config.geminiApi.enabled) endpoints.push('/v1beta/decisions');
  if (config.speech.modelIds.length) endpoints.push('/tts', '/tts/voices', '/v1/audio/speech');
  if (isSurfaceEnabled('openai')) {
    endpoints.push('/v1/models', '/v1/provider/runtime', '/v1/provider/models', '/v1/provider/quota', '/v1/chat/completions', '/v1/responses', '/v1/images/generations', '/v1/embeddings');
  }
  if (isAnySurfaceEnabled(['gemrouter', 'deepseek'])) {
    endpoints.push('/models', '/chat/completions', '/images/generations', '/embeddings');
  }
  if (isSurfaceEnabled('ollama')) {
    endpoints.push('/api/version', '/api/tags', '/api/chat', '/api/generate', '/api/embed', '/api/embeddings', '/api/show');
  }
  return endpoints;
}

async function handleModelsRequest(
  request: FastifyRequest,
  reply: FastifyReply,
  surface: 'openai' | 'gemrouter',
): Promise<FastifyReply | Record<string, unknown>> {
  if (surface === 'openai') {
    if (!ensureOpenAiSurfaceEnabled('openai', reply)) return reply;
  } else if (!ensureAnySurfaceEnabled(['gemrouter', 'deepseek'], reply, 'gemrouter/deepseek')) {
    return reply;
  }
  const access = await ensureClientAccess(request, reply);
  if (!access) return reply;
  try {
    const runtime = getRuntimeSnapshot();
    const models = Array.isArray(runtime.models)
      ? runtime.models.map((model) => String(model).trim()).filter(Boolean)
      : config.modelIds;
    return {
      object: 'list',
      data: models
        .filter((modelId) => appStore.isModelAllowed(access.app, modelId))
        .map((modelId) => ({
          id: modelId,
          object: 'model',
          created: 0,
          owned_by: PROJECT_NAME,
          ...(GEMINI_DECISION_MODELS.includes(modelId) ? { endpoint: '/v1beta/decisions' } : {}),
          ...(isGeminiTtsModelId(modelId) ? { endpoint: '/v1/audio/speech' } : {}),
        })),
    };
  } finally {
    access.release();
  }
}

function buildProviderRuntimeResponse(request: FastifyRequest, clientApp?: AuthenticatedClientApp | ApiAppRecord): Record<string, unknown> {
  const runtime = getRuntimeSnapshot(request, { includeSensitiveLlm: true });
  const provider = (runtime.provider as Record<string, unknown> | null) ?? {};
  const providerModels = Array.isArray(provider.models) ? provider.models as Record<string, unknown>[] : [];
  const filteredModels = clientApp
    ? providerModels.filter((model) => appStore.isModelAllowed(clientApp, String(model.id ?? '')))
    : providerModels;
  const clientBackends = { ...(runtime.backends as Record<string, unknown>) };
  delete clientBackends.codex; // Account-wide quota and request counters are admin-only.
  return {
    ok: true,
    project: PROJECT_NAME,
    service: SERVICE_NAME,
    ts: runtime.ts,
    backendOrder: runtime.backendOrder,
    fallbackEnabled: runtime.fallbackEnabled,
    routing: runtime.routing,
    provider: {
      ...provider,
      models: filteredModels,
    },
    backends: clientBackends,
    compatibility: getCompatibilitySnapshot(request),
  };
}

// Direct local-Ollama vision route. Returns a response object when the requested model is
// the configured vision model (served by the local server, no Gemini fallback), else null.
// Dedicated vision endpoint. Authenticated like any client call, but deliberately kept
// OUTSIDE the chat rate-limit / concurrency / priority queue so vision is its own flow.
// Always serves the configured local vision model; never touches Gemini.
async function dispatchVision(request: FastifyRequest<{ Body: ChatCompletionsRequest }>, reply: FastifyReply) {
  const model = String(request.body?.model ?? '').trim();
  if (VISION_MODELS.includes(model) || !config.ollamaLocal.enabled || (model && model !== config.ollamaLocal.visionModel)) {
    return handleGeminiMedia(request, reply, VISION_MODELS.includes(model) ? model : '', 'openai');
  }
  return handleVisionRequest(request, reply);
}

async function handleVisionRequest(
  request: FastifyRequest<{ Body: ChatCompletionsRequest }>,
  reply: FastifyReply,
): Promise<FastifyReply | Record<string, unknown>> {
  const token = getBearerToken(request);
  if (!token) {
    return sendError(reply, 401, { message: 'Missing API key', type: 'authentication_error', code: 'missing_api_key' });
  }
  const clientApp = appStore.verify(token);
  if (!clientApp) {
    return sendError(reply, 401, { message: 'Invalid API key', type: 'authentication_error', code: 'invalid_api_key' });
  }
  const origin = getRequestOrigin(request) ?? null;
  if (!appStore.isOriginAllowedForApp(clientApp, origin)) {
    return sendError(reply, 403, { message: `Origin not allowed for app ${clientApp.name}`, type: 'permission_error', code: 'origin_not_allowed' });
  }
  if (!config.ollamaLocal.enabled || !config.ollamaLocal.visionModel) {
    return sendError(reply, 404, { message: 'Vision model is not configured', type: 'invalid_request_error', code: 'vision_model_not_available' });
  }
  let parsed: ReturnType<typeof parseChatCompletionsRequest>;
  try {
    parsed = parseChatCompletionsRequest(request.body ?? {});
  } catch (error) {
    return sendError(reply, 400, { message: error instanceof Error ? error.message : String(error), type: 'invalid_request_error', code: 'invalid_request' });
  }
  const model = config.ollamaLocal.visionModel;
  try {
    const visionResponse = await ollamaLocalLlm.visionChat(model, parsed.messages);
    const usage = estimateUsage(parsed.messages, visionResponse.content);
    recordInteraction({
      request,
      route: request.url,
      appRecord: clientApp,
      model,
      messages: parsed.messages,
      responseText: visionResponse.content,
      usage,
      status: 'succeeded',
      statusCode: 200,
      provider: 'ollama-local',
    });
    return buildChatCompletionResponse({ model, text: visionResponse.content, usage });
  } catch (error) {
    recordInteraction({
      request,
      route: request.url,
      appRecord: clientApp,
      model,
      messages: parsed.messages,
      status: 'failed',
      statusCode: 502,
      provider: 'ollama-local',
      error: error instanceof Error ? error.message : String(error),
    });
    return sendError(reply, 502, {
      message: error instanceof Error ? error.message : 'Local vision model failed',
      type: 'server_error',
      code: 'ollama_local_vision_failed',
    });
  }
}

async function handleChatCompletionsRequest(
  request: FastifyRequest<{ Body: ChatCompletionsRequest }>,
  reply: FastifyReply,
  surface: 'openai' | 'gemrouter',
): Promise<FastifyReply | Record<string, unknown>> {
  if (surface === 'openai') {
    if (!ensureOpenAiSurfaceEnabled('openai', reply)) return reply;
  } else if (!ensureAnySurfaceEnabled(['gemrouter', 'deepseek'], reply, 'gemrouter/deepseek')) {
    return reply;
  }
  const access = await ensureClientAccess(request, reply);
  if (!access) return reply;

  let parsed: ReturnType<typeof parseChatCompletionsRequest>;
  try {
    parsed = parseChatCompletionsRequest(request.body ?? {}, config.freeTierPolicy.fallbackModelIds[0]);
  } catch (error) {
    // Validation precedes the inference try/finally: release before any early return.
    access.release();
    const message = error instanceof Error ? error.message : String(error);
    audit.write({
      type: 'chat.completion.error',
      requestId: request.id,
      appId: access.app.id,
      route: request.url,
      statusCode: 400,
      latencyMs: Date.now() - getStartedAt(request),
      details: { error: message },
    });
    return sendError(reply, 400, {
      message,
      type: 'invalid_request_error',
      code: 'invalid_request',
    });
  }

  try {
    const resolvedModel = resolveTextModelForApp(access.app, parsed.model);
    if (!resolvedModel) {
      return sendError(reply, 403, {
        message: `No free-tier text model is enabled for app ${access.app.name}`,
        type: 'permission_error',
        code: 'no_free_text_model_allowed',
        param: 'model',
      });
    }
    const sessionOptions = buildRequestLlmOptions({
      request,
      reply, appRecord: access.app,
      user: parsed.user,
      sessionNamespace: access.app.sessionNamespace,
      model: resolvedModel.model,
      allowedModelIds: resolvedModel.allowedModelIds,
      nvidiaCandidateIds: resolvedModel.nvidiaCandidateIds,
      maxTokens: parsed.maxTokens,
      temperature: parsed.temperature,
      fingerprintFallback: createRequestFingerprint(parsed.messages),
      semanticSurface: surface,
    });
    sessionOptions.semanticProfile = buildSemanticProfile({
      surface,
      channel: 'chat',
      outputMode: parsed.outputMode,
      jsonSchema: parsed.jsonSchema,
      jsonPresentation: parsed.jsonPresentation,
      actionPolicy: parsed.actionPolicy,
    });

    if (!parsed.stream) {
      const response = await llm.chat(parsed.messages, sessionOptions);
      applyBackendHeaders(reply, withFallbackReason(response, resolvedModel.policyFallbackReason));
      const usage = responseUsage(parsed.messages, response.content, response);
      recordInteraction({
        request,
        route: request.url,
        appRecord: access.app,
        model: resolvedModel.model,
        requestedModel: resolvedModel.requestedModel,
        policyFallbackReason: resolvedModel.policyFallbackReason,
        messages: parsed.messages,
        responseText: response.content,
        usage,
        status: 'succeeded',
        statusCode: 200,
        provider: response.provider,
        response: {
          ...response,
          fallbackReason: response.fallbackReason ?? resolvedModel.policyFallbackReason,
        },
      });
      audit.write({
        type: 'chat.completion',
        requestId: request.id,
        appId: access.app.id,
        route: request.url,
        model: parsed.model,
        statusCode: 200,
        latencyMs: Date.now() - getStartedAt(request),
        details: buildAuditDetailsFromResponse(response),
      });
      return buildChatCompletionResponse({
        model: response.model ?? parsed.model,
        text: response.content,
        usage,
        finishReason: response.finishReason,
      });
    }

    const bufferedResponse = isCodexRequest(resolvedModel.model) ? await llm.chat(parsed.messages, sessionOptions) : undefined;
    const wireModel = bufferedResponse?.model ?? parsed.model;
    reply.raw.writeHead(200, buildStreamResponseHeaders(request, bufferedResponse));

    const completionId = `chatcmpl_${request.id.replace(/[^a-zA-Z0-9]/g, '')}`;
    const created = Math.floor(Date.now() / 1000);
    const sendChunk = (payload: unknown): void => {
      if (!reply.raw.writableEnded) {
        reply.raw.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    sendChunk({
      id: completionId,
      object: 'chat.completion.chunk',
      created,
      model: wireModel,
      choices: [{ index: 0, delta: { role: 'assistant' }, finish_reason: null }],
      usage: null,
    });

    let emitted = '';
    let finalText = '';
    let finalProvider: string | undefined;
    let finalResponse: LLMResponse | undefined;
    try {
      const stream = bufferedResponse ? bufferedStream(bufferedResponse) : llm.streamChat ? llm.streamChat(parsed.messages, sessionOptions) : null;
      if (!stream) throw new Error('Streaming is not available');
      while (true) {
        const next = await stream.next();
        if (next.done) {
          finalResponse = next.value;
          finalText = next.value.content;
          finalProvider = next.value.provider;
          break;
        }
        const latest = next.value.content;
        const delta = latest.startsWith(emitted) ? latest.slice(emitted.length) : latest;
        emitted = latest;
        if (!delta) continue;
        sendChunk({
          id: completionId,
          object: 'chat.completion.chunk',
          created,
          model: wireModel,
          choices: [{ index: 0, delta: { content: delta }, finish_reason: null }],
          usage: null,
        });
      }

      const usage = responseUsage(parsed.messages, finalText, finalResponse);
      recordInteraction({
        request,
        route: request.url,
        appRecord: access.app,
        model: resolvedModel.model,
        requestedModel: resolvedModel.requestedModel,
        policyFallbackReason: resolvedModel.policyFallbackReason,
        messages: parsed.messages,
        responseText: finalText,
        usage,
        status: 'succeeded',
        statusCode: 200,
        provider: finalProvider,
        response: finalResponse,
      });
      sendChunk({
        id: completionId,
        object: 'chat.completion.chunk',
        created,
        model: wireModel,
        choices: [{ index: 0, delta: {}, finish_reason: finalResponse?.finishReason ?? 'stop' }],
        usage: null,
      });
      if (parsed.includeUsageChunk) {
        sendChunk({
          id: completionId,
          object: 'chat.completion.chunk',
          created,
          model: wireModel,
          choices: [],
          usage,
        });
      }
      reply.raw.write('data: [DONE]\n\n');
      audit.write({
        type: 'chat.stream',
        requestId: request.id,
        appId: access.app.id,
        route: request.url,
        model: parsed.model,
        statusCode: 200,
        latencyMs: Date.now() - getStartedAt(request),
        details: {
          provider: finalProvider ?? null,
        },
      });
      reply.raw.end();
      return reply;
    } catch (error) {
      const http = mapLlmErrorToHttp(error);
      recordInteraction({
        request,
        route: request.url,
        appRecord: access.app,
        model: resolvedModel.model,
        requestedModel: resolvedModel.requestedModel,
        policyFallbackReason: resolvedModel.policyFallbackReason,
        messages: parsed.messages,
        responseText: finalText || emitted,
        status: 'failed',
        statusCode: http.statusCode,
        llmError: error,
        error: http.message,
      });
      sendChunk(
        buildOpenAIError({
          message: http.message,
          type: http.type,
          code: http.code,
        }),
      );
      reply.raw.end();
      audit.write({
        type: 'chat.stream.error',
        requestId: request.id,
        appId: access.app.id,
        route: request.url,
        model: parsed.model,
        statusCode: http.statusCode,
        latencyMs: Date.now() - getStartedAt(request),
        details: { error: http.message, code: http.code },
      });
      return reply;
    }
  } catch (error) {
    const http = mapLlmErrorToHttp(error);
    applyErrorHeaders(reply, error);
    audit.write({
      type: 'chat.completion.error',
      requestId: request.id,
      appId: access.app.id,
      route: request.url,
      model: parsed.model,
      statusCode: http.statusCode,
      latencyMs: Date.now() - getStartedAt(request),
      details: { error: http.message, code: http.code },
    });
    recordInteraction({
      request,
      route: request.url,
      appRecord: access.app,
      model: parsed.model,
      messages: parsed.messages,
      status: 'failed',
      statusCode: http.statusCode,
      llmError: error,
      error: http.message,
    });
    return sendError(reply, http.statusCode, {
      message: http.message,
      type: http.type,
      code: http.code,
    });
  } finally {
    access.release();
  }
}

async function handleResponsesRequest(
  request: FastifyRequest<{ Body: ResponsesRequest }>,
  reply: FastifyReply,
): Promise<FastifyReply | Record<string, unknown>> {
  if (!ensureOpenAiSurfaceEnabled('openai', reply)) return reply;
  const access = await ensureClientAccess(request, reply);
  if (!access) return reply;

  let parsed: ReturnType<typeof parseResponsesRequest>;
  try {
    parsed = parseResponsesRequest(request.body ?? {}, config.freeTierPolicy.fallbackModelIds[0]);
  } catch (error) {
    access.release(); // Validation has not entered the inference try/finally yet.
    const message = error instanceof Error ? error.message : String(error);
    audit.write({
      type: 'responses.create.error',
      requestId: request.id,
      appId: access.app.id,
      route: request.url,
      statusCode: 400,
      latencyMs: Date.now() - getStartedAt(request),
      details: { error: message },
    });
    return sendError(reply, 400, {
      message,
      type: 'invalid_request_error',
      code: 'invalid_request',
    });
  }

  try {
    const resolvedModel = resolveTextModelForApp(access.app, parsed.model);
    if (!resolvedModel) {
      return sendError(reply, 403, {
        message: `No free-tier text model is enabled for app ${access.app.name}`,
        type: 'permission_error',
        code: 'no_free_text_model_allowed',
        param: 'model',
      });
    }
    const sessionOptions = buildRequestLlmOptions({
      request,
      reply, appRecord: access.app,
      user: parsed.user,
      sessionNamespace: access.app.sessionNamespace,
      model: resolvedModel.model,
      allowedModelIds: resolvedModel.allowedModelIds,
      nvidiaCandidateIds: resolvedModel.nvidiaCandidateIds,
      maxTokens: parsed.maxTokens,
      temperature: parsed.temperature,
      fingerprintFallback: createRequestFingerprint(parsed.messages),
      semanticSurface: 'openai',
    });
    sessionOptions.semanticProfile = buildSemanticProfile({
      surface: 'openai',
      channel: 'responses',
      outputMode: parsed.outputMode,
      jsonSchema: parsed.jsonSchema,
      jsonPresentation: parsed.jsonPresentation,
      actionPolicy: parsed.actionPolicy,
    });

    if (!parsed.stream) {
      const response = await llm.chat(parsed.messages, sessionOptions);
      applyBackendHeaders(reply, withFallbackReason(response, resolvedModel.policyFallbackReason));
      const usage = responseUsage(parsed.messages, response.content, response);
      recordInteraction({
        request,
        route: request.url,
        appRecord: access.app,
        model: resolvedModel.model,
        requestedModel: resolvedModel.requestedModel,
        policyFallbackReason: resolvedModel.policyFallbackReason,
        messages: parsed.messages,
        responseText: response.content,
        usage,
        status: 'succeeded',
        statusCode: 200,
        provider: response.provider,
        response: {
          ...response,
          fallbackReason: response.fallbackReason ?? resolvedModel.policyFallbackReason,
        },
      });
      audit.write({
        type: 'responses.create',
        requestId: request.id,
        appId: access.app.id,
        route: request.url,
        model: parsed.model,
        statusCode: 200,
        latencyMs: Date.now() - getStartedAt(request),
        details: buildAuditDetailsFromResponse(response),
      });
      return buildResponsesApiResponse({ model: response.model ?? parsed.model, text: response.content, usage });
    }

    const bufferedResponse = isCodexRequest(resolvedModel.model) ? await llm.chat(parsed.messages, sessionOptions) : undefined;
    const wireModel = bufferedResponse?.model ?? parsed.model;
    reply.raw.writeHead(200, buildStreamResponseHeaders(request, bufferedResponse));

    const responseId = `resp_${request.id.replace(/[^a-zA-Z0-9]/g, '')}`;
    const messageId = `msg_${request.id.replace(/[^a-zA-Z0-9]/g, '')}`;
    const createdAt = Math.floor(Date.now() / 1000);
    const sendEvent = (payload: unknown): void => {
      if (!reply.raw.writableEnded) {
        reply.raw.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    sendEvent({
      type: 'response.created',
      response: {
        id: responseId,
        object: 'response',
        created_at: createdAt,
        model: wireModel,
        status: 'in_progress',
      },
    });
    sendEvent({
      type: 'response.output_item.added',
      output_index: 0,
      item: {
        id: messageId,
        type: 'message',
        status: 'in_progress',
        role: 'assistant',
      },
    });
    sendEvent({
      type: 'response.content_part.added',
      output_index: 0,
      item_id: messageId,
      content_index: 0,
      part: {
        type: 'output_text',
        text: '',
        annotations: [],
      },
    });

    let emitted = '';
    let finalText = '';
    let finalProvider: string | undefined;
    let finalResponse: LLMResponse | undefined;
    try {
      const stream = bufferedResponse ? bufferedStream(bufferedResponse) : llm.streamChat ? llm.streamChat(parsed.messages, sessionOptions) : null;
      if (!stream) throw new Error('Streaming is not available');
      while (true) {
        const next = await stream.next();
        if (next.done) {
          finalResponse = next.value;
          finalText = next.value.content;
          finalProvider = next.value.provider;
          break;
        }
        const latest = next.value.content;
        const delta = latest.startsWith(emitted) ? latest.slice(emitted.length) : latest;
        emitted = latest;
        if (!delta) continue;
        sendEvent({
          type: 'response.output_text.delta',
          output_index: 0,
          item_id: messageId,
          content_index: 0,
          delta,
        });
      }

      const usage = responseUsage(parsed.messages, finalText, finalResponse);
      recordInteraction({
        request,
        route: request.url,
        appRecord: access.app,
        model: resolvedModel.model,
        requestedModel: resolvedModel.requestedModel,
        policyFallbackReason: resolvedModel.policyFallbackReason,
        messages: parsed.messages,
        responseText: finalText,
        usage,
        status: 'succeeded',
        statusCode: 200,
        provider: finalProvider,
        response: finalResponse,
      });
      sendEvent({
        type: 'response.output_text.done',
        output_index: 0,
        item_id: messageId,
        content_index: 0,
        text: finalText,
      });
      sendEvent({
        type: 'response.content_part.done',
        output_index: 0,
        item_id: messageId,
        content_index: 0,
        part: {
          type: 'output_text',
          text: finalText,
          annotations: [],
        },
      });
      sendEvent({
        type: 'response.output_item.done',
        output_index: 0,
        item: {
          id: messageId,
          type: 'message',
          status: 'completed',
          role: 'assistant',
          content: [
            {
              type: 'output_text',
              text: finalText,
              annotations: [],
            },
          ],
        },
      });
      sendEvent({
        type: 'response.completed',
        response: buildResponsesApiResponse({
          id: responseId,
          model: finalResponse?.model ?? parsed.model,
          text: finalText,
          usage,
          createdAt,
        }),
      });
      audit.write({
        type: 'responses.stream',
        requestId: request.id,
        appId: access.app.id,
        route: request.url,
        model: parsed.model,
        statusCode: 200,
        latencyMs: Date.now() - getStartedAt(request),
        details: {
          provider: finalProvider ?? null,
        },
      });
      reply.raw.end();
      return reply;
    } catch (error) {
      const http = mapLlmErrorToHttp(error);
      recordInteraction({
        request,
        route: request.url,
        appRecord: access.app,
        model: resolvedModel.model,
        requestedModel: resolvedModel.requestedModel,
        policyFallbackReason: resolvedModel.policyFallbackReason,
        messages: parsed.messages,
        responseText: finalText || emitted,
        status: 'failed',
        statusCode: http.statusCode,
        llmError: error,
        error: http.message,
      });
      sendEvent({
        type: 'error',
        error: buildOpenAIError({
          message: http.message,
          type: http.type,
          code: http.code,
        }).error,
      });
      reply.raw.end();
      audit.write({
        type: 'responses.stream.error',
        requestId: request.id,
        appId: access.app.id,
        route: request.url,
        model: parsed.model,
        statusCode: http.statusCode,
        latencyMs: Date.now() - getStartedAt(request),
        details: { error: http.message, code: http.code },
      });
      return reply;
    }
  } catch (error) {
    const http = mapLlmErrorToHttp(error);
    applyErrorHeaders(reply, error);
    audit.write({
      type: 'responses.create.error',
      requestId: request.id,
      appId: access.app.id,
      route: request.url,
      model: parsed.model,
      statusCode: http.statusCode,
      latencyMs: Date.now() - getStartedAt(request),
      details: { error: http.message, code: http.code },
    });
    recordInteraction({
      request,
      route: request.url,
      appRecord: access.app,
      model: parsed.model,
      messages: parsed.messages,
      status: 'failed',
      statusCode: http.statusCode,
      llmError: error,
      error: http.message,
    });
    return sendError(reply, http.statusCode, {
      message: http.message,
      type: http.type,
      code: http.code,
    });
  } finally {
    access.release();
  }
}

async function handleImageGenerationsRequest(
  request: FastifyRequest<{ Body: ImageGenerationsRequest }>,
  reply: FastifyReply,
  surface: 'openai' | 'gemrouter',
): Promise<FastifyReply | Record<string, unknown>> {
  if (surface === 'openai') {
    if (!ensureOpenAiSurfaceEnabled('openai', reply)) return reply;
  } else if (!ensureAnySurfaceEnabled(['gemrouter', 'deepseek'], reply, 'gemrouter/deepseek')) {
    return reply;
  }
  const access = await ensureClientAccess(request, reply);
  if (!access) return reply;

  let parsed: ReturnType<typeof parseImageGenerationsRequest>;
  try {
    parsed = parseImageGenerationsRequest(request.body ?? {});
  } catch (error) {
    access.release(); // Validation has not entered the inference try/finally yet.
    const message = error instanceof Error ? error.message : String(error);
    audit.write({
      type: 'images.generate.error',
      requestId: request.id,
      appId: access.app.id,
      route: request.url,
      statusCode: 400,
      latencyMs: Date.now() - getStartedAt(request),
      details: { error: message },
    });
    return sendError(reply, 400, {
      message,
      type: 'invalid_request_error',
      code: 'invalid_request',
    });
  }

  try {
    if (!ensureModelAllowed(reply, access.app, parsed.model)) return reply;

    // Agnes AI image models are served by the external Agnes gateway, not the Gemini pool.
    if (config.agnes.enabled && agnesLlm.isImageModel(parsed.model)) {
      try {
        const images = await agnesLlm.generateImage(parsed.model, parsed.prompt, { size: parsed.size.raw });
        recordInteraction({
          request,
          route: request.url,
          appRecord: access.app,
          model: parsed.model,
          messages: [{ role: 'user', content: parsed.prompt }],
          responseText: images[0]?.url ?? '[generated image]',
          usage: estimateUsage([{ role: 'user', content: parsed.prompt }], parsed.prompt),
          status: 'succeeded',
          statusCode: 200,
          provider: 'agnes',
        });
        return {
          created: Math.floor(Date.now() / 1000),
          data: images.map((image) => ({ url: image.url, revised_prompt: image.revisedPrompt })),
        };
      } catch (error) {
        return sendError(reply, 502, {
          message: error instanceof Error ? error.message : 'Agnes image generation failed',
          type: 'server_error',
          code: 'agnes_image_failed',
        });
      }
    }

    if (!isGeminiImageGenerationModelId(parsed.model)) {
      return sendError(reply, 400, {
        message: `Model ${parsed.model} is not configured as an image generation model`,
        type: 'invalid_request_error',
        code: 'image_model_required',
        param: 'model',
      });
    }

    const messages: LLMMessage[] = [{ role: 'user', content: parsed.prompt }];
    const options = buildSessionOptions({
      model: parsed.model,
      allowedModelIds: access.app.allowedModels,
      sessionNamespace: access.app.sessionNamespace,
      sessionHint: parsed.user,
      fingerprintFallback: createRequestFingerprint(messages),
    });
    options.imageConfig = {
      responseModalities: parsed.responseFormat === 'url' ? ['IMAGE'] : ['IMAGE'],
    };

    const response = await llm.chat(messages, options);
    applyBackendHeaders(reply, response);
    const image = response.images?.[0];
    if (!image) {
      return sendError(reply, 502, {
        message: `Model ${parsed.model} did not return an image`,
        type: 'server_error',
        code: 'image_not_returned',
      });
    }

    const responseText = response.content || '[generated image]';
    recordInteraction({
      request,
      route: request.url,
      appRecord: access.app,
      model: parsed.model,
      messages,
      responseText,
      usage: estimateUsage(messages, responseText),
      status: 'succeeded',
      statusCode: 200,
      provider: response.provider,
    });
    audit.write({
      type: 'images.generate',
      requestId: request.id,
      appId: access.app.id,
      route: request.url,
      model: parsed.model,
      statusCode: 200,
      latencyMs: Date.now() - getStartedAt(request),
      details: buildAuditDetailsFromResponse(response),
    });
    return buildImageGenerationResponse({
      mimeType: image.mimeType,
      data: image.data,
      responseFormat: parsed.responseFormat,
      revisedPrompt: response.content || undefined,
    });
  } catch (error) {
    const http = mapLlmErrorToHttp(error);
    applyErrorHeaders(reply, error);
    recordInteraction({
      request,
      route: request.url,
      appRecord: access.app,
      model: parsed.model,
      messages: [{ role: 'user', content: parsed.prompt }],
      status: 'failed',
      statusCode: http.statusCode,
      llmError: error,
      error: http.message,
    });
    audit.write({
      type: 'images.generate.error',
      requestId: request.id,
      appId: access.app.id,
      route: request.url,
      model: parsed.model,
      statusCode: http.statusCode,
      latencyMs: Date.now() - getStartedAt(request),
      details: { error: http.message, code: http.code },
    });
    return sendError(reply, http.statusCode, {
      message: http.message,
      type: http.type,
      code: http.code,
    });
  } finally {
    access.release();
  }
}

async function handleOllamaChatRequest(
  request: FastifyRequest<{ Body: OllamaChatRequest }>,
  reply: FastifyReply,
): Promise<FastifyReply | Record<string, unknown>> {
  if (!ensureOllamaSurfaceEnabled(reply)) return reply;
  const access = await ensureClientAccess(request, reply);
  if (!access) return reply;

  let parsed: ReturnType<typeof parseOllamaChatRequest>;
  try {
    parsed = parseOllamaChatRequest(request.body ?? {}, config.freeTierPolicy.fallbackModelIds[0]);
  } catch (error) {
    access.release(); // Validation has not entered the inference try/finally yet.
    const message = error instanceof Error ? error.message : String(error);
    audit.write({
      type: 'ollama.chat.error',
      requestId: request.id,
      appId: access.app.id,
      route: request.url,
      statusCode: 400,
      latencyMs: Date.now() - getStartedAt(request),
      details: { error: message },
    });
    return sendError(reply, 400, {
      message,
      type: 'invalid_request_error',
      code: 'invalid_request',
    });
  }

  try {
    const resolvedModel = resolveTextModelForApp(access.app, parsed.model);
    if (!resolvedModel) {
      return sendError(reply, 403, {
        message: `No free-tier text model is enabled for app ${access.app.name}`,
        type: 'permission_error',
        code: 'no_free_text_model_allowed',
        param: 'model',
      });
    }
    const sessionOptions = buildRequestLlmOptions({
      request,
      reply, appRecord: access.app,
      sessionNamespace: access.app.sessionNamespace,
      model: resolvedModel.model,
      allowedModelIds: resolvedModel.allowedModelIds,
      nvidiaCandidateIds: resolvedModel.nvidiaCandidateIds,
      maxTokens: parsed.maxTokens,
      temperature: parsed.temperature,
      fingerprintFallback: createRequestFingerprint(parsed.messages),
      semanticSurface: 'ollama',
    });
    sessionOptions.semanticProfile = buildSemanticProfile({
      surface: 'ollama',
      channel: 'chat',
      outputMode: parsed.outputMode,
      jsonSchema: parsed.jsonSchema,
    });
    if (parsed.stateful) sessionOptions.resetSession = false;

    if (!parsed.stream) {
      const response = await llm.chat(parsed.messages, sessionOptions);
      applyBackendHeaders(reply, withFallbackReason(response, resolvedModel.policyFallbackReason));
      const usage = responseUsage(parsed.messages, response.content, response);
      recordInteraction({
        request,
        route: request.url,
        appRecord: access.app,
        model: resolvedModel.model,
        requestedModel: resolvedModel.requestedModel,
        policyFallbackReason: resolvedModel.policyFallbackReason,
        messages: parsed.messages,
        responseText: response.content,
        usage,
        status: 'succeeded',
        statusCode: 200,
        provider: response.provider,
        response: {
          ...response,
          fallbackReason: response.fallbackReason ?? resolvedModel.policyFallbackReason,
        },
      });
      audit.write({
        type: 'ollama.chat',
        requestId: request.id,
        appId: access.app.id,
        route: request.url,
        model: parsed.model,
        statusCode: 200,
        latencyMs: Date.now() - getStartedAt(request),
        details: buildAuditDetailsFromResponse(response),
      });
      return buildOllamaChatResponse({ model: response.model ?? parsed.model, text: response.content, usage });
    }

    const bufferedResponse = isCodexRequest(resolvedModel.model) ? await llm.chat(parsed.messages, sessionOptions) : undefined;
    const wireModel = bufferedResponse?.model ?? parsed.model;
    reply.raw.writeHead(200, buildNdjsonResponseHeaders(request, bufferedResponse));

    const sendChunk = (payload: unknown): void => {
      if (!reply.raw.writableEnded) {
        reply.raw.write(`${JSON.stringify(payload)}\n`);
      }
    };

    let emitted = '';
    let finalText = '';
    let finalProvider: string | undefined;
    let finalResponse: LLMResponse | undefined;
    try {
      const stream = bufferedResponse ? bufferedStream(bufferedResponse) : llm.streamChat ? llm.streamChat(parsed.messages, sessionOptions) : null;
      if (!stream) throw new Error('Streaming is not available');
      while (true) {
        const next = await stream.next();
        if (next.done) {
          finalResponse = next.value;
          finalText = next.value.content;
          finalProvider = next.value.provider;
          break;
        }
        const latest = next.value.content;
        const delta = latest.startsWith(emitted) ? latest.slice(emitted.length) : latest;
        emitted = latest;
        if (!delta) continue;
        sendChunk(buildOllamaChatChunk({ model: wireModel, text: delta }));
      }

      const usage = responseUsage(parsed.messages, finalText, finalResponse);
      recordInteraction({
        request,
        route: request.url,
        appRecord: access.app,
        model: parsed.model,
        messages: parsed.messages,
        responseText: finalText,
        usage,
        status: 'succeeded',
        statusCode: 200,
        provider: finalProvider,
        response: finalResponse,
      });
      sendChunk(buildOllamaChatDone({ model: wireModel, usage }));
      audit.write({
        type: 'ollama.chat.stream',
        requestId: request.id,
        appId: access.app.id,
        route: request.url,
        model: parsed.model,
        statusCode: 200,
        latencyMs: Date.now() - getStartedAt(request),
        details: {
          provider: finalProvider ?? null,
        },
      });
      reply.raw.end();
      return reply;
    } catch (error) {
      const http = mapLlmErrorToHttp(error);
      recordInteraction({
        request,
        route: request.url,
        appRecord: access.app,
        model: parsed.model,
        messages: parsed.messages,
        responseText: finalText || emitted,
        status: 'failed',
        statusCode: http.statusCode,
        llmError: error,
        error: http.message,
      });
      sendChunk(buildOllamaError(http.message));
      reply.raw.end();
      audit.write({
        type: 'ollama.chat.stream.error',
        requestId: request.id,
        appId: access.app.id,
        route: request.url,
        model: parsed.model,
        statusCode: http.statusCode,
        latencyMs: Date.now() - getStartedAt(request),
        details: { error: http.message, code: http.code },
      });
      return reply;
    }
  } catch (error) {
    const http = mapLlmErrorToHttp(error);
    applyErrorHeaders(reply, error);
    audit.write({
      type: 'ollama.chat.error',
      requestId: request.id,
      appId: access.app.id,
      route: request.url,
      model: parsed.model,
      statusCode: http.statusCode,
      latencyMs: Date.now() - getStartedAt(request),
      details: { error: http.message, code: http.code },
    });
    recordInteraction({
      request,
      route: request.url,
      appRecord: access.app,
      model: parsed.model,
      messages: parsed.messages,
      status: 'failed',
      statusCode: http.statusCode,
      llmError: error,
      error: http.message,
    });
    return sendError(reply, http.statusCode, {
      message: http.message,
      type: http.type,
      code: http.code,
    });
  } finally {
    access.release();
  }
}

async function handleOllamaGenerateRequest(
  request: FastifyRequest<{ Body: OllamaGenerateRequest }>,
  reply: FastifyReply,
): Promise<FastifyReply | Record<string, unknown>> {
  if (!ensureOllamaSurfaceEnabled(reply)) return reply;
  const access = await ensureClientAccess(request, reply);
  if (!access) return reply;

  let parsed: ReturnType<typeof parseOllamaGenerateRequest>;
  try {
    parsed = parseOllamaGenerateRequest(request.body ?? {}, config.freeTierPolicy.fallbackModelIds[0]);
  } catch (error) {
    access.release(); // Validation has not entered the inference try/finally yet.
    const message = error instanceof Error ? error.message : String(error);
    audit.write({
      type: 'ollama.generate.error',
      requestId: request.id,
      appId: access.app.id,
      route: request.url,
      statusCode: 400,
      latencyMs: Date.now() - getStartedAt(request),
      details: { error: message },
    });
    return sendError(reply, 400, {
      message,
      type: 'invalid_request_error',
      code: 'invalid_request',
    });
  }

  try {
    const resolvedModel = resolveTextModelForApp(access.app, parsed.model);
    if (!resolvedModel) {
      return sendError(reply, 403, {
        message: `No free-tier text model is enabled for app ${access.app.name}`,
        type: 'permission_error',
        code: 'no_free_text_model_allowed',
        param: 'model',
      });
    }
    const sessionOptions = buildRequestLlmOptions({
      request,
      reply, appRecord: access.app,
      sessionNamespace: access.app.sessionNamespace,
      model: resolvedModel.model,
      allowedModelIds: resolvedModel.allowedModelIds,
      nvidiaCandidateIds: resolvedModel.nvidiaCandidateIds,
      maxTokens: parsed.maxTokens,
      temperature: parsed.temperature,
      fingerprintFallback: createRequestFingerprint(parsed.messages),
      semanticSurface: 'ollama',
    });
    sessionOptions.semanticProfile = buildSemanticProfile({
      surface: 'ollama',
      channel: 'generate',
      outputMode: parsed.outputMode,
      jsonSchema: parsed.jsonSchema,
    });
    if (parsed.stateful) sessionOptions.resetSession = false;

    if (!parsed.stream) {
      const response = await llm.chat(parsed.messages, sessionOptions);
      applyBackendHeaders(reply, withFallbackReason(response, resolvedModel.policyFallbackReason));
      const usage = responseUsage(parsed.messages, response.content, response);
      recordInteraction({
        request,
        route: request.url,
        appRecord: access.app,
        model: resolvedModel.model,
        requestedModel: resolvedModel.requestedModel,
        policyFallbackReason: resolvedModel.policyFallbackReason,
        messages: parsed.messages,
        responseText: response.content,
        usage,
        status: 'succeeded',
        statusCode: 200,
        provider: response.provider,
        response: {
          ...response,
          fallbackReason: response.fallbackReason ?? resolvedModel.policyFallbackReason,
        },
      });
      audit.write({
        type: 'ollama.generate',
        requestId: request.id,
        appId: access.app.id,
        route: request.url,
        model: parsed.model,
        statusCode: 200,
        latencyMs: Date.now() - getStartedAt(request),
        details: buildAuditDetailsFromResponse(response),
      });
      return buildOllamaGenerateResponse({ model: response.model ?? parsed.model, text: response.content, usage });
    }

    const bufferedResponse = isCodexRequest(resolvedModel.model) ? await llm.chat(parsed.messages, sessionOptions) : undefined;
    const wireModel = bufferedResponse?.model ?? parsed.model;
    reply.raw.writeHead(200, buildNdjsonResponseHeaders(request, bufferedResponse));

    const sendChunk = (payload: unknown): void => {
      if (!reply.raw.writableEnded) {
        reply.raw.write(`${JSON.stringify(payload)}\n`);
      }
    };

    let emitted = '';
    let finalText = '';
    let finalProvider: string | undefined;
    let finalResponse: LLMResponse | undefined;
    try {
      const stream = bufferedResponse ? bufferedStream(bufferedResponse) : llm.streamChat ? llm.streamChat(parsed.messages, sessionOptions) : null;
      if (!stream) throw new Error('Streaming is not available');
      while (true) {
        const next = await stream.next();
        if (next.done) {
          finalResponse = next.value;
          finalText = next.value.content;
          finalProvider = next.value.provider;
          break;
        }
        const latest = next.value.content;
        const delta = latest.startsWith(emitted) ? latest.slice(emitted.length) : latest;
        emitted = latest;
        if (!delta) continue;
        sendChunk(buildOllamaGenerateChunk({ model: wireModel, text: delta }));
      }

      const usage = responseUsage(parsed.messages, finalText, finalResponse);
      recordInteraction({
        request,
        route: request.url,
        appRecord: access.app,
        model: parsed.model,
        messages: parsed.messages,
        responseText: finalText,
        usage,
        status: 'succeeded',
        statusCode: 200,
        provider: finalProvider,
        response: finalResponse,
      });
      sendChunk(buildOllamaGenerateDone({ model: wireModel, usage }));
      audit.write({
        type: 'ollama.generate.stream',
        requestId: request.id,
        appId: access.app.id,
        route: request.url,
        model: parsed.model,
        statusCode: 200,
        latencyMs: Date.now() - getStartedAt(request),
        details: {
          provider: finalProvider ?? null,
        },
      });
      reply.raw.end();
      return reply;
    } catch (error) {
      const http = mapLlmErrorToHttp(error);
      recordInteraction({
        request,
        route: request.url,
        appRecord: access.app,
        model: parsed.model,
        messages: parsed.messages,
        responseText: finalText || emitted,
        status: 'failed',
        statusCode: http.statusCode,
        llmError: error,
        error: http.message,
      });
      sendChunk(buildOllamaError(http.message));
      reply.raw.end();
      audit.write({
        type: 'ollama.generate.stream.error',
        requestId: request.id,
        appId: access.app.id,
        route: request.url,
        model: parsed.model,
        statusCode: http.statusCode,
        latencyMs: Date.now() - getStartedAt(request),
        details: { error: http.message, code: http.code },
      });
      return reply;
    }
  } catch (error) {
    const http = mapLlmErrorToHttp(error);
    applyErrorHeaders(reply, error);
    audit.write({
      type: 'ollama.generate.error',
      requestId: request.id,
      appId: access.app.id,
      route: request.url,
      model: parsed.model,
      statusCode: http.statusCode,
      latencyMs: Date.now() - getStartedAt(request),
      details: { error: http.message, code: http.code },
    });
    recordInteraction({
      request,
      route: request.url,
      appRecord: access.app,
      model: parsed.model,
      messages: parsed.messages,
      status: 'failed',
      statusCode: http.statusCode,
      llmError: error,
      error: http.message,
    });
    return sendError(reply, http.statusCode, {
      message: http.message,
      type: http.type,
      code: http.code,
    });
  } finally {
    access.release();
  }
}

app.addHook('onRequest', async (request, reply) => {
  setStartedAt(request);
  setCorsHeaders(request, reply);
  reply.header('x-request-id', request.id);
  if (request.method === 'OPTIONS') {
    return reply.code(204).send();
  }
});

app.addHook('onSend', async (request, reply, payload) => {
  const elapsed = String(Date.now() - getStartedAt(request));
  reply.header('openai-version', '2020-10-01');
  reply.header('openai-processing-ms', elapsed);
  return payload;
});

const ASSET_ROUTES: Record<string, { file: string; type: string }> = {
  '/assets/social-preview.png': { file: 'GemRouter_Social_Preview.png', type: 'image/png' },
  '/assets/logo-icon.png': { file: 'GemRouter_Icon_logo256.png', type: 'image/png' },
  '/assets/jetbrains-mono-latin.woff2': { file: 'jetbrains-mono-latin.woff2', type: 'font/woff2' },
};

for (const [route, meta] of Object.entries(ASSET_ROUTES)) {
  app.get(route, async (_request, reply) => {
    const asset = loadUiAsset(meta.file);
    if (!asset) return reply.code(404).send({ error: 'asset_not_found' });
    return reply
      .header('cache-control', 'public, max-age=86400')
      .type(meta.type)
      .send(asset);
  });
}

app.get('/', async (request, reply) => {
  if (config.dashboardEnabled && wantsHtmlShell(request)) {
    const baseUrl = inferPublicBaseUrl(request).replace(/\/+$/, '');
    return reply
      .type('text/html; charset=utf-8')
      .send(
        renderAppShell({
          projectName: PROJECT_NAME,
          modelIds: config.modelIds,
          publicBaseUrl: inferPublicBaseUrl(request),
          socialPreviewUrl: `${baseUrl}/assets/social-preview.png`,
        }),
      );
  }
  return {
    ok: true,
    project: PROJECT_NAME,
    service: SERVICE_NAME,
    dashboardEnabled: config.dashboardEnabled,
    endpoints: listPublicEndpoints(),
  };
});

app.get('/admin', async (request, reply) => {
  const baseUrl = inferPublicBaseUrl(request).replace(/\/+$/, '');
  return reply
    .type('text/html; charset=utf-8')
    .send(
      renderAppShell({
        projectName: PROJECT_NAME,
        modelIds: config.modelIds,
        publicBaseUrl: inferPublicBaseUrl(request),
        socialPreviewUrl: `${baseUrl}/assets/social-preview.png`,
      }),
    );
});

app.get('/health', async (request) => getRuntimeSnapshot(request));

async function handleDashboardLogin(request: FastifyRequest<{ Body: { token?: string; username?: string; password?: string } }>, reply: FastifyReply) {
  const token = String(request.body?.token ?? '').trim();
  const username = String(request.body?.username ?? '').trim();
  const password = String(request.body?.password ?? '').trim();

  const adminUser = token === config.adminToken
    ? { username: 'token-admin' }
    : findDashboardAdminUser(username, password);

  if (!adminUser) {
    return sendError(reply, 401, {
      message: 'Invalid dashboard credentials',
      type: 'authentication_error',
      code: 'invalid_dashboard_credentials',
    });
  }

  const sessionId = adminSessions.create({ username: adminUser.username });
  setAdminCookie(reply, sessionId);
  audit.write({
    type: 'admin.login',
    requestId: request.id,
    route: request.url,
    statusCode: 200,
    latencyMs: Date.now() - getStartedAt(request),
  });
  return {
    ok: true,
    project: PROJECT_NAME,
    role: 'admin',
    username: adminUser.username,
  };
}

async function handleDashboardLogout(request: FastifyRequest, reply: FastifyReply) {
  adminSessions.revoke(getAdminSessionId(request));
  clearAdminCookie(reply);
  return {
    ok: true,
  };
}

app.get('/dashboard/summary', async () => buildGuestSummary());

app.post<{ Body: { token?: string; username?: string; password?: string } }>('/auth/login', async (request, reply) =>
  handleDashboardLogin(request, reply),
);
app.post('/auth/logout', async (request, reply) => handleDashboardLogout(request, reply));
app.get('/auth/me', async (request) => {
  const session = getAdminSession(request);
  if (!session) {
    return {
      ok: true,
      authenticated: false,
      role: 'guest',
    };
  }
  return {
    ok: true,
    authenticated: true,
    csrfToken: session.csrfToken,
    role: 'admin',
    username: session.username ?? 'admin',
    project: PROJECT_NAME,
    service: SERVICE_NAME,
  };
});

app.post<{ Body: { token?: string; username?: string; password?: string } }>('/admin/login', async (request, reply) =>
  handleDashboardLogin(request, reply),
);
app.post('/admin/logout', async (request, reply) => handleDashboardLogout(request, reply));

app.get('/admin/me', async (request, reply) => {
  const session = getAdminSession(request);
  if (!hasAdminAccess(request)) {
    return sendError(reply, 401, {
      message: 'Admin session required',
      type: 'authentication_error',
      code: 'admin_session_required',
    });
  }
  return {
    ok: true,
    role: 'admin',
    username: session?.username ?? 'admin',
    project: PROJECT_NAME,
    service: SERVICE_NAME,
  };
});

app.get('/admin/summary', async (request, reply) => {
  if (!ensureAdmin(request, reply)) return reply;
  void refreshFreeTierPolicyIfStale();
  let runtime = getRuntimeSnapshot(request, { includeSensitiveLlm: true });
  const initialBackends = (runtime.backends as Record<string, unknown> | null) ?? null;
  const initialGeminiApi = (initialBackends?.geminiApi as Record<string, unknown> | null) ?? null;
  const lastRefreshAt = typeof initialGeminiApi?.modelDiscovery === 'object'
    ? Date.parse(String((initialGeminiApi.modelDiscovery as Record<string, unknown>).lastRefreshAt ?? ''))
    : Number.NaN;
  const shouldRefreshModels = !Number.isFinite(lastRefreshAt) || (Date.now() - lastRefreshAt) >= config.geminiApi.discoveryRefreshMs;
  if (shouldRefreshModels) {
    const client = geminiApiLlm as typeof geminiApiLlm & {
      listModels?: () => Promise<Record<string, unknown>>;
    };
    if (typeof client.listModels === 'function') {
      await client.listModels();
      runtime = getRuntimeSnapshot(request, { includeSensitiveLlm: true });
    }
  }
  const llmSnapshot = (runtime.llm as Record<string, unknown> | null) ?? null;
  const routingSnapshot = (runtime.routing as Record<string, unknown> | null) ?? null;
  const backendSnapshot = (runtime.backends as Record<string, unknown> | null) ?? null;
  const providerSnapshot = (runtime.provider as Record<string, unknown> | null) ?? null;
  const geminiApiSnapshot = (backendSnapshot?.geminiApi as Record<string, unknown> | null) ?? {};
  return {
    ok: true,
    project: PROJECT_NAME,
    service: SERVICE_NAME,
    compatibility: getCompatibilitySnapshot(request),
    runtime: {
      backendOnly: true,
      apps: appStore.list().length,
    },
    routing: routingSnapshot,
    provider: providerSnapshot,
    backends: backendSnapshot,
    llm: llmSnapshot,
    models: buildCompatibleSurfaceModelIds(geminiApiSnapshot, 'chat-or-image'),
    modelCatalog: buildAppPickerModelCatalog(geminiApiSnapshot),
    ...mediaCatalog(),
    speech: { models: config.speech.modelIds, voices: SPEECH_VOICES, formats: SPEECH_FORMATS, queue: speechQueue.snapshot() },
    freeTierPolicy: {
      ...freeTierPolicyState,
      configured: config.freeTierPolicy,
    },
    apps: appStore.list().map(sanitizeAdminApp),
    stats: interactions.summary(60),
  };
});

app.post('/admin/provider/gemini-api/discover-models', async (request, reply) => {
  if (!ensureAdmin(request, reply)) return reply;
  const client = geminiApiLlm as typeof geminiApiLlm & {
    discoverModels?: () => Promise<Record<string, unknown>>;
  };
  if (typeof client.discoverModels !== 'function') {
    return sendError(reply, 503, {
      message: 'Gemini API model discovery is not available',
      type: 'server_error',
      code: 'gemini_api_discovery_unavailable',
    });
  }
  return client.discoverModels();
});

app.post('/admin/provider/gemini-api/refresh-quota', async (request, reply) => {
  if (!ensureAdmin(request, reply)) return reply;
  const runtime = getRuntimeSnapshot(request, { includeSensitiveLlm: true });
  const geminiApi = ((runtime.backends as Record<string, unknown>)?.geminiApi as Record<string, unknown> | null) ?? {};
  return {
    ok: true,
    source: 'local-ledger',
    updatedAt: new Date().toISOString(),
    geminiApi,
  };
});

app.post('/admin/provider/gemini-api/clear-cooldown', async (request, reply) => {
  if (!ensureAdmin(request, reply)) return reply;
  const client = geminiApiLlm as typeof geminiApiLlm & {
    clearCooldown?: () => Record<string, unknown>;
  };
  if (typeof client.clearCooldown !== 'function') {
    return sendError(reply, 503, {
      message: 'Gemini API cooldown controls are not available',
      type: 'server_error',
      code: 'gemini_api_cooldown_unavailable',
    });
  }
  return client.clearCooldown();
});

// ---- Gemini account manager (admin model-manager) -------------------------------
type GeminiAccountClient = typeof geminiApiLlm & {
  reloadAccounts?: (keys: typeof config.geminiApi.keys) => Record<string, unknown>;
  listAccountModels?: (accountId: string) => Promise<Record<string, unknown>>;
  probeAccountModel?: (accountId: string, model: string) => Promise<Record<string, unknown>>;
};

function persistGeminiAccounts(): void {
  const serialized = config.geminiApi.keys.map((key) => ({
    id: key.id,
    owner: key.owner ?? null,
    projectId: key.projectId ?? null,
    note: key.note ?? null,
    quotaGroup: key.quotaGroup,
    tier: key.tier,
    priority: key.priority,
    enabled: key.enabled,
    models: key.models ?? null,
    key: key.key,
  }));
  mkdirSync(path.dirname(config.geminiApi.accountsPath), { recursive: true });
  writeFileSync(config.geminiApi.accountsPath, `${JSON.stringify(serialized, null, 2)}\n`, 'utf8');
}

function applyGeminiAccounts(): Record<string, unknown> {
  persistGeminiAccounts();
  const client = geminiApiLlm as GeminiAccountClient;
  return typeof client.reloadAccounts === 'function'
    ? client.reloadAccounts(config.geminiApi.keys)
    : { ok: true };
}

function maskAccount(key: typeof config.geminiApi.keys[number]): Record<string, unknown> {
  const raw = String(key.key ?? '');
  return {
    id: key.id,
    owner: key.owner ?? null,
    projectId: key.projectId ?? null,
    note: key.note ?? null,
    quotaGroup: key.quotaGroup,
    tier: key.tier,
    priority: key.priority,
    enabled: key.enabled,
    models: key.models ?? [],
    keyPreview: raw.length > 8 ? `${raw.slice(0, 4)}…${raw.slice(-4)}` : '••••',
  };
}

app.get('/admin/provider/gemini-api/accounts', async (request, reply) => {
  if (!ensureAdmin(request, reply)) return reply;
  return { ok: true, accounts: config.geminiApi.keys.map(maskAccount) };
});

app.post<{ Body: { accountId?: string } }>('/admin/provider/gemini-api/accounts/list-models', async (request, reply) => {
  if (!ensureAdmin(request, reply)) return reply;
  const accountId = String(request.body?.accountId ?? '').trim();
  if (!accountId) {
    return sendError(reply, 400, { message: 'accountId is required', type: 'invalid_request_error', code: 'missing_account_id' });
  }
  const client = geminiApiLlm as GeminiAccountClient;
  if (typeof client.listAccountModels !== 'function') {
    return sendError(reply, 503, { message: 'Model listing is not available', type: 'server_error', code: 'list_models_unavailable' });
  }
  return client.listAccountModels(accountId);
});

app.post<{ Body: { model?: string } }>('/admin/provider/nvidia/probe-model', async (request, reply) => {
  if (!ensureAdmin(request, reply)) return reply;
  const body = request.body;
  if (!body || Object.keys(body).some((key) => key !== 'model')
    || typeof body.model !== 'string' || body.model.length > 200
    || !/^[a-z0-9.-]+\/[a-z0-9._-]+$/.test(body.model)) {
    return sendError(reply, 400, { message: 'An exact configured NVIDIA model is required.', type: 'invalid_request_error', code: 'invalid_probe_model' });
  }
  const result = await nvidiaLlm.probeModel(body.model);
  audit.write({ type: 'admin.nvidia.model_probe', requestId: request.id,
    route: '/admin/provider/nvidia/probe-model', model: body.model,
    details: { ok: result.ok, status: result.status ?? null, access: result.access ?? null } });
  return result;
});

app.post<{ Body: { accountId?: string; model?: string } }>('/admin/provider/gemini-api/accounts/probe-model', async (request, reply) => {
  if (!ensureAdmin(request, reply)) return reply;
  const body = request.body;
  if (!body || Object.keys(body).some((key) => !['accountId', 'model'].includes(key))
    || typeof body.accountId !== 'string' || typeof body.model !== 'string'
    || body.accountId.length > 100 || !/^(?:gemini|gemma)-[a-z0-9.-]+$/.test(body.model)) {
    return sendError(reply, 400, { message: 'accountId and an exact text model are required.', type: 'invalid_request_error', code: 'invalid_account_model' });
  }
  const client = geminiApiLlm as GeminiAccountClient;
  return client.probeAccountModel?.(body.accountId, body.model) ?? { ok: false, error: 'probe_unavailable' };
});

app.post<{
  Body: { id?: string; key?: string; owner?: string; quotaGroup?: string; projectId?: string; note?: string; priority?: number; models?: string[] };
}>('/admin/provider/gemini-api/accounts/add', async (request, reply) => {
  if (!ensureAdmin(request, reply)) return reply;
  const key = String(request.body?.key ?? '').trim();
  if (!key) {
    return sendError(reply, 400, { message: 'key is required', type: 'invalid_request_error', code: 'missing_key' });
  }
  if (config.geminiApi.keys.some((entry) => entry.key === key)) {
    return sendError(reply, 409, { message: 'This key is already configured', type: 'invalid_request_error', code: 'duplicate_key' });
  }
  const existingIds = new Set(config.geminiApi.keys.map((entry) => entry.id));
  let n = config.geminiApi.keys.length + 1;
  const requestedId = String(request.body?.id ?? '').trim();
  if (requestedId && existingIds.has(requestedId)) {
    return sendError(reply, 409, { message: `Account ${requestedId} already exists`, type: 'invalid_request_error', code: 'duplicate_account_id' });
  }
  let id = requestedId || String(request.body?.owner ?? '').trim() || `account${n}`;
  while (existingIds.has(id)) { n += 1; id = `account${n}`; }
  const quotaGroup = String(request.body?.quotaGroup ?? '').trim() || (config.geminiApi.defaultQuotaGroupMode === 'shared' ? 'default' : id);
  const models = Array.isArray(request.body?.models)
    ? request.body.models.map((model) => String(model).trim().toLowerCase()).filter(Boolean)
    : undefined;
  config.geminiApi.keys.push({
    id,
    key,
    owner: request.body?.owner?.trim() || undefined,
    projectId: request.body?.projectId?.trim() || undefined,
    note: request.body?.note?.trim() || undefined,
    quotaGroup,
    tier: config.geminiApi.defaultTier,
    priority: typeof request.body?.priority === 'number' ? request.body.priority : 100,
    enabled: true,
    models,
  });
  const result = applyGeminiAccounts();
  audit.write({ type: 'admin.account.add', requestId: request.id, route: request.url, statusCode: 200, latencyMs: Date.now() - getStartedAt(request) });
  return { ok: true, added: id, reload: result, accounts: config.geminiApi.keys.map(maskAccount) };
});

app.post<{
  Body: { id?: string; key?: string; owner?: string; projectId?: string | null; note?: string | null; priority?: number; enabled?: boolean; models?: string[] | null; quotaGroup?: string };
}>('/admin/provider/gemini-api/accounts/update', async (request, reply) => {
  if (!ensureAdmin(request, reply)) return reply;
  const id = String(request.body?.id ?? '').trim();
  const account = config.geminiApi.keys.find((entry) => entry.id === id);
  if (!account) {
    return sendError(reply, 404, { message: `Account ${id} not found`, type: 'invalid_request_error', code: 'account_not_found' });
  }
  if (typeof request.body?.key === 'string') {
    const replacementKey = request.body.key.trim();
    if (!replacementKey) {
      return sendError(reply, 400, { message: 'key cannot be empty', type: 'invalid_request_error', code: 'missing_key' });
    }
    if (config.geminiApi.keys.some((entry) => entry.id !== id && entry.key === replacementKey)) {
      return sendError(reply, 409, { message: 'This key is already configured', type: 'invalid_request_error', code: 'duplicate_key' });
    }
    account.key = replacementKey;
  }
  if (typeof request.body?.owner === 'string') account.owner = request.body.owner.trim() || undefined;
  if (request.body?.projectId === null) account.projectId = undefined;
  else if (typeof request.body?.projectId === 'string') account.projectId = request.body.projectId.trim() || undefined;
  if (request.body?.note === null) account.note = undefined;
  else if (typeof request.body?.note === 'string') account.note = request.body.note.trim() || undefined;
  if (typeof request.body?.priority === 'number') account.priority = request.body.priority;
  if (typeof request.body?.enabled === 'boolean') account.enabled = request.body.enabled;
  if (typeof request.body?.quotaGroup === 'string' && request.body.quotaGroup.trim()) account.quotaGroup = request.body.quotaGroup.trim();
  if (request.body?.models === null) {
    account.models = undefined;
  } else if (Array.isArray(request.body?.models)) {
    account.models = request.body.models.map((model) => String(model).trim().toLowerCase()).filter(Boolean);
  }
  const result = applyGeminiAccounts();
  return { ok: true, updated: id, reload: result, accounts: config.geminiApi.keys.map(maskAccount) };
});

app.post<{ Body: { id?: string } }>('/admin/provider/gemini-api/accounts/remove', async (request, reply) => {
  if (!ensureAdmin(request, reply)) return reply;
  const id = String(request.body?.id ?? '').trim();
  const index = config.geminiApi.keys.findIndex((entry) => entry.id === id);
  if (index < 0) {
    return sendError(reply, 404, { message: `Account ${id} not found`, type: 'invalid_request_error', code: 'account_not_found' });
  }
  config.geminiApi.keys.splice(index, 1);
  const result = applyGeminiAccounts();
  audit.write({ type: 'admin.account.remove', requestId: request.id, route: request.url, statusCode: 200, latencyMs: Date.now() - getStartedAt(request) });
  return { ok: true, removed: id, reload: result, accounts: config.geminiApi.keys.map(maskAccount) };
});

// ---- Outbound proxy management (off by default; not yet applied to upstreams) ----
interface OutboundProxyState {
  enabled: boolean;
  strategy: 'round-robin' | 'random';
  urls: string[];
  bypassHosts: string[];
}
function loadOutboundProxyState(): OutboundProxyState {
  const base: OutboundProxyState = {
    enabled: config.outboundProxy.enabled,
    strategy: config.outboundProxy.strategy,
    urls: config.outboundProxy.urls,
    bypassHosts: config.outboundProxy.bypassHosts,
  };
  if (!existsSync(config.outboundProxy.storePath)) return base;
  try {
    const parsed = JSON.parse(readFileSync(config.outboundProxy.storePath, 'utf8')) as Partial<OutboundProxyState>;
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : base.enabled,
      strategy: parsed.strategy === 'random' ? 'random' : 'round-robin',
      urls: Array.isArray(parsed.urls) ? parsed.urls.map(String) : base.urls,
      bypassHosts: Array.isArray(parsed.bypassHosts) ? parsed.bypassHosts.map(String) : base.bypassHosts,
    };
  } catch {
    return base;
  }
}
let outboundProxyState = loadOutboundProxyState();
let outboundProxyCursor = 0;
function persistOutboundProxyState(): void {
  mkdirSync(path.dirname(config.outboundProxy.storePath), { recursive: true });
  writeFileSync(config.outboundProxy.storePath, `${JSON.stringify(outboundProxyState, null, 2)}\n`, 'utf8');
}
function maskProxyUrl(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.password) parsed.password = '***';
    return parsed.toString();
  } catch {
    return url;
  }
}
/**
 * Picks the next proxy URL per the configured strategy, honouring the bypass list.
 * Exposed for when outbound proxying is wired into the upstream fetches; today the only
 * upstreams (Gemini direct, local Ollama) are on the bypass list, so this stays inert.
 */
function selectOutboundProxy(targetHost: string): string | null {
  if (!outboundProxyState.enabled || outboundProxyState.urls.length === 0) return null;
  const host = targetHost.toLowerCase();
  const bypassed = outboundProxyState.bypassHosts.some((pattern) => {
    const p = pattern.toLowerCase();
    return p.startsWith('*.') ? host.endsWith(p.slice(1)) : host === p;
  });
  if (bypassed) return null;
  if (outboundProxyState.strategy === 'random') {
    return outboundProxyState.urls[Math.floor(Math.random() * outboundProxyState.urls.length)];
  }
  const url = outboundProxyState.urls[outboundProxyCursor % outboundProxyState.urls.length];
  outboundProxyCursor += 1;
  return url;
}
void selectOutboundProxy;

app.get('/admin/provider/proxy', async (request, reply) => {
  if (!ensureAdmin(request, reply)) return reply;
  return {
    ok: true,
    enabled: outboundProxyState.enabled,
    strategy: outboundProxyState.strategy,
    urls: outboundProxyState.urls.map(maskProxyUrl),
    bypassHosts: outboundProxyState.bypassHosts,
    applied: false,
    note: 'Proxy is managed here but not yet applied to upstream calls (Gemini runs direct).',
  };
});

app.post<{ Body: { enabled?: boolean; strategy?: string; urls?: string[]; bypassHosts?: string[] } }>('/admin/provider/proxy', async (request, reply) => {
  if (!ensureAdmin(request, reply)) return reply;
  const body = request.body ?? {};
  if (typeof body.enabled === 'boolean') outboundProxyState.enabled = body.enabled;
  if (body.strategy === 'random' || body.strategy === 'round-robin') outboundProxyState.strategy = body.strategy;
  if (Array.isArray(body.urls)) outboundProxyState.urls = body.urls.map((value) => String(value).trim()).filter(Boolean);
  if (Array.isArray(body.bypassHosts)) outboundProxyState.bypassHosts = body.bypassHosts.map((value) => String(value).trim()).filter(Boolean);
  outboundProxyCursor = 0;
  persistOutboundProxyState();
  return {
    ok: true,
    enabled: outboundProxyState.enabled,
    strategy: outboundProxyState.strategy,
    urls: outboundProxyState.urls.map(maskProxyUrl),
    bypassHosts: outboundProxyState.bypassHosts,
  };
});

// ---- Global model list editor (enabled set + order, applied live) ----

app.get('/admin/provider/models-config', async (request, reply) => {
  if (!ensureAdmin(request, reply)) return reply;
  const enabled = config.freeTierPolicy.textModelIds;
  const enabledSet = new Set(enabled);
  const available = knownGeminiTextModels().filter((m) => !enabledSet.has(m));
  return {
    ok: true,
    enabled,
    available,
    limits: config.geminiApi.limits,
  };
});

app.post<{ Body: { textModels?: string[] } }>('/admin/provider/models-config', async (request, reply) => {
  if (!ensureAdmin(request, reply)) return reply;
  const list = Array.isArray(request.body?.textModels) ? request.body.textModels.map(String) : [];
  if (list.length === 0) {
    return sendError(reply, 400, { message: 'textModels must be a non-empty ordered list', type: 'invalid_request_error', code: 'empty_model_list' });
  }
  applyModelConfig(list);
  mkdirSync(path.dirname(MODEL_CONFIG_PATH), { recursive: true });
  writeFileSync(MODEL_CONFIG_PATH, `${JSON.stringify({ textModels: config.freeTierPolicy.textModelIds }, null, 2)}\n`, 'utf8');
  appStore.restrictAllowedModels(config.modelIds);
  audit.write({ type: 'admin.models.config', requestId: request.id, route: request.url, statusCode: 200, latencyMs: Date.now() - getStartedAt(request) });
  return { ok: true, enabled: config.freeTierPolicy.textModelIds };
});

app.post('/admin/reset-telemetry', async (request, reply) => {
  if (!ensureAdmin(request, reply)) return reply;
  const client = geminiApiLlm as typeof geminiApiLlm & {
    resetTelemetry?: () => Record<string, unknown>;
  };
  if (typeof client.resetTelemetry !== 'function') {
    return sendError(reply, 503, {
      message: 'Gemini API telemetry reset is not available',
      type: 'server_error',
      code: 'gemini_api_reset_unavailable',
    });
  }
  interactions.clear();
  audit.reset();
  const geminiApi = client.resetTelemetry();
  return {
    ok: true,
    interactions: 0,
    auditLogReset: true,
    geminiApi,
  };
});

app.post<{
  Body: {
    defaultSurface?: ApiSurface;
    enabledSurfaces?: ApiSurface[];
  };
}>('/admin/compatibility', async (request, reply) => {
  if (!ensureAdmin(request, reply)) return reply;
  const updated = compatibility.update({
    defaultSurface: request.body?.defaultSurface,
    enabledSurfaces: request.body?.enabledSurfaces,
  });
  audit.write({
    type: 'admin.compatibility.updated',
    requestId: request.id,
    route: request.url,
    statusCode: 200,
    latencyMs: Date.now() - getStartedAt(request),
    details: { ...updated },
  });
  return {
    ok: true,
    compatibility: getCompatibilitySnapshot(request),
  };
});

app.get<{ Querystring: { family?: string; appId?: string } }>('/admin/interactions', async (request, reply) => {
  if (!ensureAdmin(request, reply)) return reply;
  return {
    ok: true,
    ...interactions.summary(100, request.query),
  };
});

app.post<{ Params: { id: string }; Body: { feedback?: string; notes?: string } }>(
  '/admin/interactions/:id/feedback',
  async (request, reply) => {
    if (!ensureAdmin(request, reply)) return reply;
    const feedback = String(request.body?.feedback ?? '').trim().toLowerCase();
    if (feedback !== 'good' && feedback !== 'bad') {
      return sendError(reply, 400, {
        message: 'feedback must be "good" or "bad"',
        type: 'invalid_request_error',
        code: 'invalid_feedback',
      });
    }
    const updated = interactions.setFeedback(request.params.id, feedback, request.body?.notes);
    if (!updated) {
      return sendError(reply, 404, {
        message: 'Interaction not found',
        type: 'invalid_request_error',
        code: 'interaction_not_found',
      });
    }
    return {
      ok: true,
      interaction: updated,
    };
  },
);

app.delete<{ Params: { id: string } }>('/admin/interactions/:id/feedback', async (request, reply) => {
  if (!ensureAdmin(request, reply)) return reply;
  const updated = interactions.clearFeedback(request.params.id);
  if (!updated) {
    return sendError(reply, 404, {
      message: 'Interaction not found',
      type: 'invalid_request_error',
      code: 'interaction_not_found',
    });
  }
  return {
    ok: true,
    interaction: updated,
  };
});

app.post<{
  Body: {
    appId?: string;
    prompt?: string;
    systemPrompt?: string;
    model?: string;
    sessionHint?: string;
    stateful?: boolean;
    maxTokens?: number;
    temperature?: number;
    reasoning_effort?: string;
  };
}>('/admin/test-chat', async (request, reply) => {
  if (!ensureAdmin(request, reply)) return reply;
  const body = request.body ?? {};
  const selectedApp = (body.appId && appStore.findById(String(body.appId))) || bootstrapApp;
  if (!selectedApp || selectedApp.revokedAt) {
    return sendError(reply, 404, {
      message: 'App not found',
      type: 'invalid_request_error',
      code: 'app_not_found',
    });
  }

  const prompt = String(body.prompt ?? '').trim();
  if (!prompt) {
    return sendError(reply, 400, {
      message: 'prompt is required',
      type: 'invalid_request_error',
      code: 'missing_prompt',
    });
  }

  const model = normalizeModelId(body.model ?? config.freeTierPolicy.fallbackModelIds[0]);
  let resolvedModel: ReturnType<typeof resolveTextModelForApp>;
  try { resolvedModel = resolveTextModelForApp(selectedApp, model); }
  catch (error) { const http = mapLlmErrorToHttp(error); return sendError(reply, http.statusCode, { message: http.message, type: http.type, code: http.code }); }
  if (!resolvedModel) {
    return sendError(reply, 403, {
      message: `No free-tier text model is enabled for app ${selectedApp.name}`,
      type: 'permission_error',
      code: 'no_free_text_model_allowed',
      param: 'model',
    });
  }

  const messages: LLMMessage[] = [];
  const systemPrompt = String(body.systemPrompt ?? '').trim();
  if (systemPrompt) messages.push({ role: 'system', content: systemPrompt });
  messages.push({ role: 'user', content: prompt });

  try {
    const options = buildSessionOptions({
      model: resolvedModel.model,
      allowedModelIds: resolvedModel.allowedModelIds,
      nvidiaCandidateIds: resolvedModel.nvidiaCandidateIds,
      maxTokens: typeof body.maxTokens === 'number' ? body.maxTokens : undefined,
      temperature: typeof body.temperature === 'number' ? body.temperature : undefined,
      sessionNamespace: selectedApp.sessionNamespace,
      sessionHint: typeof body.sessionHint === 'string' ? body.sessionHint : undefined,
      stateful: body.stateful === true,
      fingerprintFallback: createRequestFingerprint(messages),
    });
    if (isCodexRequest(resolvedModel.model)) { options.codex = codexRequestPolicy(body, undefined, selectedApp); options.deadline = Date.now() + config.codex.timeoutMs; }
    const response = await llm.chat(messages, options);
    applyBackendHeaders(reply, withFallbackReason(response, resolvedModel.policyFallbackReason));
    const usage = responseUsage(messages, response.content, response);
    recordInteraction({
      request,
      route: request.url,
      appRecord: selectedApp,
      model: resolvedModel.model,
      requestedModel: resolvedModel.requestedModel,
      policyFallbackReason: resolvedModel.policyFallbackReason,
      messages,
      responseText: response.content,
      usage,
      status: 'succeeded',
      statusCode: 200,
      provider: response.provider,
      response: {
        ...response,
        fallbackReason: response.fallbackReason ?? resolvedModel.policyFallbackReason,
      },
    });
    return {
      ok: true,
      app: sanitizeAdminApp(selectedApp),
      model: resolvedModel.model,
      requestedModel: resolvedModel.requestedModel,
      text: response.content,
      images: response.images ?? [],
      usage,
      provider: response.provider,
      backend: response.backend ?? null,
      fallbackReason: response.fallbackReason ?? resolvedModel.policyFallbackReason ?? null,
      fallbackAttempts: response.fallbackAttempts ?? [],
      latencyMs: Date.now() - getStartedAt(request),
    };
  } catch (error) {
    const http = mapLlmErrorToHttp(error);
    applyErrorHeaders(reply, error);
    recordInteraction({
      request,
      route: request.url,
      appRecord: selectedApp,
      model: resolvedModel.model,
      requestedModel: resolvedModel.requestedModel,
      policyFallbackReason: resolvedModel.policyFallbackReason,
      messages,
      status: 'failed',
      statusCode: http.statusCode,
      llmError: error,
      error: http.message,
    });
    audit.write({
      type: 'admin.test-chat.error',
      requestId: request.id,
      appId: selectedApp.id,
      route: request.url,
      model,
      statusCode: http.statusCode,
      latencyMs: Date.now() - getStartedAt(request),
      details: { error: http.message, code: http.code },
    });
    return sendError(reply, http.statusCode, {
      message: http.message,
      type: http.type,
      code: http.code === 'llm_request_failed' ? 'test_chat_failed' : http.code,
    });
  }
});

app.get('/v1/models', async (request, reply) => handleModelsRequest(request, reply, 'openai'));
app.get('/models', async (request, reply) => handleModelsRequest(request, reply, 'gemrouter'));
app.get('/v1/provider/runtime', async (request, reply) => {
  const access = await ensureClientAccess(request, reply);
  if (!access) return reply;
  try {
    return buildProviderRuntimeResponse(request, access.app);
  } finally {
    access.release();
  }
});
app.get('/v1/provider/models', async (request, reply) => {
  const access = await ensureClientAccess(request, reply);
  if (!access) return reply;
  try {
    const runtime = buildProviderRuntimeResponse(request, access.app);
    return {
      object: 'list',
      data: ((runtime.provider as Record<string, unknown>).models as unknown[]) ?? [],
    };
  } finally {
    access.release();
  }
});
// Counts-only inventory of what a snapshot contains: safe to render in the
// dashboard, no secrets or file contents.
app.get('/v1/admin/backup/summary', async (request, reply) => {
  if (!ensureAdmin(request, reply)) return reply;
  const contents = summarizeBackupContents({ rootDir: config.rootDir, dataDir: config.dataDir, excludedPaths: PRIVATE_BACKUP_EXCLUSIONS });
  const accounts = config.geminiApi.keys;
  return {
    ok: true,
    geminiAccounts: accounts.length,
    geminiAccountsEnabled: accounts.filter((key) => key.enabled).length,
    quotaGroups: new Set(accounts.map((key) => key.quotaGroup)).size,
    apps: appStore.list().filter((appRecord) => !appRecord.revokedAt).length,
    surfaces: compatibility.get().enabledSurfaces,
    geminiTextModels: config.freeTierPolicy.textModelIds.length,
    nvidiaModels: config.nvidia.enabled ? config.nvidia.models.filter((model) => model.enabled).length : 0,
    envVars: contents.envVars,
    envPresent: contents.envPresent,
    dataFiles: contents.dataFiles,
    totalBytes: contents.totalBytes,
  };
});

// Portable router configuration: .env and eligible data files. Private Codex
// profiles/runtime and archived gateway databases require the separate private
// archive. Both downloads contain secrets and require an administrator session.
app.get('/v1/admin/backup/export', async (request, reply) => {
  if (!ensureAdmin(request, reply)) return reply;
  const backup = buildBackup({ rootDir: config.rootDir, dataDir: config.dataDir, excludedPaths: PRIVATE_BACKUP_EXCLUSIONS });
  audit.write({ type: 'backup_export', route: '/v1/admin/backup/export', details: { files: Object.keys(backup.files).length } });
  return reply
    .type('application/json; charset=utf-8')
    .header('content-disposition', 'attachment; filename="gemrouter.cfg"')
    .send(`${JSON.stringify(backup, null, 2)}\n`);
});

// Restore a snapshot: writes .env and data/, keeps a safety copy of the current
// state under backups/, then exits so systemd restarts the process with the
// imported configuration fully applied.
app.post('/v1/admin/backup/import', { bodyLimit: 64 * 1024 * 1024 }, async (request, reply) => {
  if (!ensureAdmin(request, reply)) return reply;
  const result = applyBackup({ rootDir: config.rootDir, dataDir: config.dataDir, excludedPaths: PRIVATE_BACKUP_EXCLUSIONS, payload: request.body });
  if (!result.ok) {
    return reply.code(400).send({ ok: false, error: result.error });
  }
  audit.write({ type: 'backup_import', route: '/v1/admin/backup/import', details: { files: result.restoredFiles, env: result.envRestored } });
  // Give the response time to flush, then let systemd bring us back up on the
  // imported .env and data. Restart=always makes this a clean reconfiguration.
  setTimeout(() => process.exit(0), 800).unref();
  return {
    ok: true,
    restoredFiles: result.restoredFiles,
    envRestored: result.envRestored,
    safetyCopyDir: result.safetyCopyDir,
    skippedPaths: result.skippedPaths,
    restarting: true,
  };
});

app.post('/v1/admin/gemini/account-models/refresh', async (request, reply) => {
  if (!ensureAdmin(request, reply)) return reply;
  const client = geminiApiLlm as typeof geminiApiLlm & {
    refreshAccountModels?: () => Promise<Record<string, unknown>>;
  };
  return await client.refreshAccountModels?.() ?? { ok: false, error: 'refresh_unavailable' };
});
app.get('/v1/provider/nvidia/scoreboard', async (request, reply) => {
  const access = await ensureClientAccess(request, reply);
  if (!access) return reply;
  try {
    const client = nvidiaLlm as typeof nvidiaLlm & { scoreboardReport?: () => Record<string, unknown> };
    return client.scoreboardReport?.() ?? { ok: false, error: 'scoreboard_unavailable' };
  } finally {
    access.release();
  }
});
app.get('/v1/provider/quota', async (request, reply) => {
  const access = await ensureClientAccess(request, reply);
  if (!access) return reply;
  try {
    const runtime = buildProviderRuntimeResponse(request, access.app);
    const provider = (runtime.provider as Record<string, unknown> | null) ?? {};
    const backends = (runtime.backends as Record<string, unknown> | null) ?? {};
    const geminiApi = (backends.geminiApi as Record<string, unknown> | null) ?? {};
    const providerQuota = (provider.quota as Record<string, unknown> | null) ?? {};
    return {
      ok: true,
      geminiApi: {
        enabled: geminiApi.enabled ?? false,
        source: providerQuota.source ?? 'local-ledger',
        authoritative: providerQuota.authoritative ?? false,
        apiKeys: geminiApi.keys ?? [],
        quotaGroups: geminiApi.quotaGroups ?? [],
        models: geminiApi.models ?? [],
        updatedAt: geminiApi.quotaUpdatedAt ?? null,
        lastError: providerQuota.lastError ?? null,
        modelDiscovery: geminiApi.modelDiscovery ?? null,
      },
      model: provider.configuredModel ?? null,
      lastResolvedModel: provider.lastResolvedModel ?? null,
      availableCredits: provider.availableCredits ?? [],
      quotaBuckets: provider.quotaBuckets ?? [],
      quotaAuthoritative: provider.quotaAuthoritative ?? false,
      quotaUpdatedAt: provider.quotaUpdatedAt ?? null,
      quotaLastError: provider.quotaLastError ?? null,
      lastMappedErrorCode: provider.lastMappedErrorCode ?? null,
      lastUpstreamError: provider.lastUpstreamError ?? null,
    };
  } finally {
    access.release();
  }
});

app.post<{ Body: ChatCompletionsRequest }>('/v1/chat/completions', async (request, reply) =>
  handleChatCompletionsRequest(request, reply, 'openai'),
);
app.post<{ Body: ChatCompletionsRequest }>('/chat/completions', async (request, reply) =>
  handleChatCompletionsRequest(request, reply, 'gemrouter'),
);

function speechModelsForApp(client: ApiAppRecord): string[] {
  return config.speech.modelIds.filter((model) => appStore.isModelAllowed(client, model));
}

app.get<{ Querystring: { gender?: string } }>('/tts/voices', async (request, reply) => {
  const access = await ensureClientAccess(request, reply);
  if (!access) return reply;
  try {
    const models = geminiApiLlm.speechModels(speechModelsForApp(access.app));
    const gender = request.query.gender;
    if (gender && gender !== 'female' && gender !== 'male') {
      return sendError(reply, 400, { message: 'gender must be female or male.', code: 'invalid_speech_request', type: 'invalid_request_error' });
    }
    return { models, formats: SPEECH_FORMATS, voices: models.length ? SPEECH_VOICES.filter((voice) => !gender || voice.gender === gender) : [] };
  } finally { access.release(); }
});

async function serveSpeech(request: FastifyRequest, reply: FastifyReply, client: ApiAppRecord): Promise<FastifyReply> {
  let speech: ReturnType<typeof parseSpeechRequest>;
  try {
    speech = parseSpeechRequest(request.body, request.url.includes('/audio/speech') ? 'mp3' : 'wav');
  } catch (error) {
    return sendError(reply, 400, { message: (error as Error).message, code: 'invalid_speech_request', type: 'invalid_request_error' });
  }
  const granted = speechModelsForApp(client);
  const requested = speech.model;
  const preferred = requested === 'tts-1-hd' ? 'gemini-3.8-flash-tts'
    : requested && requested !== 'tts-1' ? requested : undefined;
  if (!config.speech.modelIds.length) {
    return sendError(reply, 503, { message: 'Speech synthesis is disabled.', code: 'speech_unavailable', type: 'server_error' });
  }
  if (preferred && !config.speech.modelIds.includes(preferred)) {
    return sendError(reply, 404, { message: 'Unknown speech model.', code: 'speech_model_not_available', type: 'invalid_request_error' });
  }
  if (preferred && !ensureModelAllowed(reply, client, preferred)) return reply;
  if (!granted.length) {
    return sendError(reply, 403, { message: 'No speech model is enabled for this app.', code: 'model_not_allowed', type: 'permission_error' });
  }

  const models = preferred ? [preferred, ...granted.filter((model) => model !== preferred)] : granted;
  const model = models[0];
  const abort = new AbortController();
  const cancel = () => { if (!reply.raw.writableFinished) abort.abort(); };
  const timeout = AbortSignal.timeout(Math.max(1, config.speech.timeoutMs - (Date.now() - getStartedAt(request))));
  const signal = AbortSignal.any([abort.signal, timeout]);
  // Keep the text and binary audio out of the interaction store.
  const messages: LLMMessage[] = [{ role: 'user', content: `Speech synthesis · ${speech.input.length} characters` }];
  const interaction = { request, route: request.url, appRecord: client, model, requestedModel: requested || model, messages };
  request.raw.once('aborted', cancel);
  reply.raw.once('close', cancel);
  try {
    const { result, audio } = await speechQueue.run(signal, async () => {
      const result = await geminiApiLlm.speak(speech.input, speech.voice, models, signal);
      try {
        const audio = await encodeSpeech(result.wav, speech.format, speech.speed, config.speech.encoder, signal);
        return { result, audio };
      } catch {
        signal.throwIfAborted();
        throw new LLMProviderError('speech_encoding_failed', 'gemini-api', 'Could not encode the requested audio format.', { statusCode: 503 });
      }
    });
    const response: Partial<LLMResponse> = {
      provider: 'gemini-api', backend: 'gemini-api', backendModel: result.model, apiKeyId: result.keyId, quotaGroup: result.quotaGroup,
      fallbackReason: result.model !== model ? result.attempts.at(-1)?.reason : undefined,
      fallbackAttempts: result.attempts,
    };
    recordInteraction({ ...interaction, status: 'succeeded', statusCode: 200, response,
      responseText: `${speech.voice} · ${speech.format} · ${audio.bytes.length} bytes`,
      usage: { prompt_tokens: result.promptTokens, completion_tokens: result.completionTokens,
        total_tokens: result.totalTokens ?? result.promptTokens + result.completionTokens } });
    audit.write({ type: 'tts.completed', requestId: request.id, appId: client.id, route: request.url, model: result.model,
      statusCode: 200, latencyMs: Date.now() - getStartedAt(request), details: { voice: speech.voice, format: speech.format, bytes: audio.bytes.length } });
    reply.header('x-gemrouter-backend', 'gemini-api').header('x-gemrouter-backend-model', result.model)
      .header('x-gemrouter-voice', speech.voice).header('x-gemrouter-quota-group', result.quotaGroup)
      .header('cache-control', 'no-store');
    if (response.fallbackReason) reply.header('x-gemrouter-fallback-reason', response.fallbackReason);
    return reply.type(audio.mime).send(audio.bytes);
  } catch (error) {
    const http = timeout.aborted ? { statusCode: 504, type: 'server_error', code: 'speech_timeout', message: 'Speech request timed out.' }
      : abort.signal.aborted ? { statusCode: 499, type: 'server_error', code: 'speech_cancelled', message: 'Speech request cancelled.' }
      : mapLlmErrorToHttp(error);
    recordInteraction({ ...interaction, status: 'failed', statusCode: http.statusCode, llmError: error, error: http.code });
    audit.write({ type: 'tts.error', requestId: request.id, appId: client.id, route: request.url, model,
      statusCode: http.statusCode, latencyMs: Date.now() - getStartedAt(request), details: { code: http.code } });
    if (abort.signal.aborted) return reply;
    if (http.code === 'speech_queue_full') reply.header('retry-after', '5');
    return sendError(reply, http.statusCode, { message: http.message, code: http.code, type: http.statusCode === 429 ? 'rate_limit_error' : http.type });
  } finally {
    request.raw.removeListener('aborted', cancel);
    reply.raw.removeListener('close', cancel);
  }
}

const speechRoute = { bodyLimit: 32 * 1024 };
for (const route of ['/tts', '/v1/audio/speech', '/audio/speech']) {
  app.post(route, speechRoute, async (request, reply) => {
    const access = await ensureClientAccess(request, reply);
    if (!access) return reply;
    try { return await serveSpeech(request, reply, access.app); }
    finally { access.release(); }
  });
}
app.post<{ Body: { appId?: string } }>('/admin/tts', speechRoute, async (request, reply) => {
  if (!ensureAdminMutation(request, reply)) return reply;
  const client = typeof request.body?.appId === 'string' ? appStore.findById(request.body.appId) : undefined;
  if (!client || client.revokedAt) return sendError(reply, 404, { message: 'App not found.', code: 'app_not_found', type: 'invalid_request_error' });
  return serveSpeech(request, reply, client);
});

// Embeddings: served by configured Google free-tier embedding models (with quota pooling)
// and/or local Ollama embedding model when enabled.
async function executeEmbeddingsForApp(input: {
  request: FastifyRequest;
  reply: FastifyReply;
  access: AuthenticatedClientAccess;
  rawModel: unknown;
  rawInput: unknown;
  dimensions?: unknown;
}): Promise<{ model: string; vectors: number[][]; promptTokens: number } | null> {
  const { request, reply, access } = input;
  const model = normalizeModelId(String(input.rawModel ?? config.freeTierPolicy.embeddingModelIds[0] ?? ''));
  const inputs = Array.isArray(input.rawInput)
    ? input.rawInput.map((value) => String(value ?? ''))
    : input.rawInput === undefined || input.rawInput === null
      ? []
      : [String(input.rawInput)];
  if (inputs.length === 0) {
    sendError(reply, 400, {
      message: 'input is required',
      type: 'invalid_request_error',
      code: 'invalid_embedding_input',
      param: 'input',
    });
    return null;
  }
  const promptTokens = inputs.reduce((total, text) => total + Math.max(1, Math.ceil(text.length / 4)), 0);

  if (config.ollamaLocal.enabled && ollamaLocalLlm.isEmbeddingModel(model)) {
    try {
      const vectors = await ollamaLocalLlm.embed(config.ollamaLocal.embeddingModel as string, inputs);
      return { model, vectors, promptTokens };
    } catch (error) {
      sendError(reply, 502, {
        message: error instanceof Error ? error.message : 'Local embedding model failed',
        type: 'server_error',
        code: 'ollama_local_embedding_failed',
      });
      return null;
    }
  }

  const isAllowedGeminiEmbed =
    config.geminiApi.enabled &&
    isGeminiEmbeddingModelId(model) &&
    config.freeTierPolicy.embeddingModelIds.includes(model);
  if (!isAllowedGeminiEmbed) {
    const available = [
      ...(config.ollamaLocal.enabled && config.ollamaLocal.embeddingModel ? [config.ollamaLocal.embeddingModel] : []),
      ...(config.geminiApi.enabled ? config.freeTierPolicy.embeddingModelIds : []),
    ];
    sendError(reply, 404, {
      message: `Embedding model ${model} is unavailable.${available.length ? ` Available: ${available.join(', ')}` : ''}`,
      type: 'invalid_request_error',
      code: 'embedding_model_not_available',
      param: 'model',
    });
    return null;
  }

  if (!ensureModelAllowed(reply, access.app, model)) return null;
  const dimsValue = typeof input.dimensions === 'number' && Number.isInteger(input.dimensions) && input.dimensions > 0
    ? input.dimensions
    : undefined;
  const route = request.url;
  const previewInput = inputs.length === 1 ? inputs[0] : `${inputs.length} inputs · ${inputs[0]}`;
  const messages: LLMMessage[] = [{ role: 'user', content: previewInput }];
  try {
    const result = await geminiApiLlm.embed(model, inputs, { dimensions: dimsValue, signal: request.signal });
    const usage = { prompt_tokens: promptTokens, completion_tokens: 0, total_tokens: promptTokens };
    reply
      .header('x-gemrouter-backend', 'gemini-api')
      .header('x-gemrouter-provider', 'gemini-api')
      .header('x-gemrouter-backend-model', result.model)
      .header('x-gemrouter-api-key-id', result.keyId)
      .header('x-gemrouter-quota-group', result.quotaGroup);
    recordInteraction({
      request,
      route,
      appRecord: access.app,
      model,
      requestedModel: model,
      messages,
      responseText: `embedding[${result.embeddings.length}x${result.embeddings[0]?.length ?? 0}]`,
      usage,
      status: 'succeeded',
      statusCode: 200,
      provider: 'gemini-api',
      response: { backend: 'gemini-api', backendModel: result.model, apiKeyId: result.keyId, quotaGroup: result.quotaGroup },
    });
    audit.write({
      type: 'embeddings.completed',
      requestId: request.id,
      appId: access.app.id,
      route,
      model,
      statusCode: 200,
      latencyMs: Date.now() - getStartedAt(request),
      details: { backend: 'gemini-api', count: result.embeddings.length, dims: result.embeddings[0]?.length ?? 0 },
    });
    return { model, vectors: result.embeddings, promptTokens };
  } catch (error) {
    const http = mapLlmErrorToHttp(error);
    applyErrorHeaders(reply, error);
    recordInteraction({
      request,
      route,
      appRecord: access.app,
      model,
      requestedModel: model,
      messages,
      status: 'failed',
      statusCode: http.statusCode,
      llmError: error,
      error: http.message,
    });
    audit.write({
      type: 'embeddings.error',
      requestId: request.id,
      appId: access.app.id,
      route,
      model,
      statusCode: http.statusCode,
      latencyMs: Date.now() - getStartedAt(request),
      details: { error: http.message, code: http.code },
    });
    sendError(reply, http.statusCode, { message: http.message, type: http.type, code: http.code });
    return null;
  }
}

async function handleEmbeddingsRequest(
  request: FastifyRequest<{ Body: { model?: string; input?: unknown; dimensions?: number } }>,
  reply: FastifyReply,
): Promise<FastifyReply | Record<string, unknown>> {
  const access = await ensureClientAccess(request, reply);
  if (!access) return reply;
  try {
    const result = await executeEmbeddingsForApp({
      request,
      reply,
      access,
      rawModel: request.body?.model,
      rawInput: request.body?.input,
      dimensions: request.body?.dimensions,
    });
    if (!result) return reply;
    return {
      object: 'list',
      data: result.vectors.map((embedding, index) => ({ object: 'embedding', index, embedding })),
      model: result.model,
      usage: { prompt_tokens: result.promptTokens, total_tokens: result.promptTokens },
    };
  } finally {
    access.release();
  }
}
app.post<{ Body: { model?: string; input?: unknown; dimensions?: number } }>('/v1/embeddings', async (request, reply) => handleEmbeddingsRequest(request, reply));
app.post<{ Body: { model?: string; input?: unknown; dimensions?: number } }>('/api/embed', async (request, reply) => {
  if (!ensureOllamaSurfaceEnabled(reply)) return reply;
  const access = await ensureClientAccess(request, reply);
  if (!access) return reply;
  try {
    const result = await executeEmbeddingsForApp({
      request,
      reply,
      access,
      rawModel: request.body?.model,
      rawInput: request.body?.input,
      dimensions: request.body?.dimensions,
    });
    if (!result) return reply;
    return { model: result.model, embeddings: result.vectors };
  } finally {
    access.release();
  }
});
app.post<{ Body: { model?: string; prompt?: unknown } }>('/api/embeddings', async (request, reply) => {
  if (!ensureOllamaSurfaceEnabled(reply)) return reply;
  const access = await ensureClientAccess(request, reply);
  if (!access) return reply;
  try {
    const result = await executeEmbeddingsForApp({
      request,
      reply,
      access,
      rawModel: request.body?.model,
      rawInput: request.body?.prompt,
    });
    if (!result) return reply;
    return { embedding: result.vectors[0] ?? [] };
  } finally {
    access.release();
  }
});
const mediaOptions = { bodyLimit: 16 * 1024 * 1024 };

function mediaCatalog() {
  const available = (models: string[]) => config.geminiApi.enabled ? geminiApiLlm.availableModels(models) : [];
  return { vision: { models: available(ALL_VISION_MODELS) }, decision: { models: available(GEMINI_DECISION_MODELS) } };
}

app.get('/v1beta/models', async (request, reply) => {
  const access = await ensureClientAccess(request, reply, true);
  if (!access) return reply;
  try {
    const { vision, decision } = mediaCatalog();
    return { models: [
      ...vision.models.filter((id) => access.app.visionModels?.includes(id)),
      ...decision.models.filter((id) => access.app.decisionModels?.includes(id)),
    ].map((id) => ({ name: 'models/' + id, displayName: id,
      supportedGenerationMethods: LIVE_MODELS.includes(id) ? ['bidiGenerateContent']
        : GEMINI_DECISION_MODELS.includes(id) ? ['createDecision'] : ['generateContent', 'streamGenerateContent'] })) };
  } finally { access.release(); }
});

async function handleGeminiMedia(request: FastifyRequest, reply: FastifyReply, requestedModel: string,
  mode: 'decision' | 'openai' | 'native' | 'sse') {
  const access = await ensureClientAccess(request, reply, true);
  if (!access) return reply;
  const decision = mode === 'decision';
  const route = mode === 'native' || mode === 'sse'
    ? '/v1beta/models/' + requestedModel + (mode === 'sse' ? ':streamGenerateContent' : ':generateContent')
    : request.routeOptions.url!;
  const interaction = { request, route, requestedModel, appRecord: access.app, messages: [], provider: 'gemini-api' };
  let model = requestedModel;
  let fallbackReason: string | undefined;
  let started = false;
  const denied = (code: string, status: number, message: string) => {
    recordInteraction({ ...interaction, model, status: 'failed', statusCode: status, error: code });
    return sendError(reply, status, { message, code, type: status === 403 ? 'permission_error' : 'invalid_request_error' });
  };
  try {
    if (!config.geminiApi.enabled) return denied('backend_disabled', 503, 'Gemini API is disabled.');
    const ids = decision ? GEMINI_DECISION_MODELS : VISION_MODELS;
    if (!ids.includes(model)) return denied('unknown_model', 400, 'Unsupported model for this endpoint.');
    const grants = (decision ? access.app.decisionModels : access.app.visionModels) ?? [];
    if (!grants.includes(model)) return denied('model_not_allowed', 403, 'Model not enabled for this app and endpoint.');
    const input = mode === 'openai' ? openAiVision(request.body) : request.body;
    const plan = decision ? ids.slice(ids.indexOf(model)).filter((id) => grants.includes(id)) : visionPlan(model, grants, input);
    if (!plan.length) return denied('unsupported_tool', 400, 'This model does not support Computer Use.');
    // Freefall times out after 30s for Decisions/STT and 60s for streaming.
    const budget = mode === 'sse' ? 54_000 : 28_000;
    const until = Date.now() + budget;
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(budget)]);
    const emit = mode === 'sse' ? (frame: VisionResponse) => {
      if (!started) {
        reply.hijack();
        for (const [name, value] of Object.entries(reply.getHeaders())) if (value !== undefined) reply.raw.setHeader(name, value);
        reply.raw.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-store, no-transform', 'x-accel-buffering': 'no',
          'x-gemrouter-backend': 'gemini-api', 'x-gemrouter-backend-model': model });
        started = true;
      }
      reply.raw.write('data: ' + JSON.stringify(frame) + '\n\n');
    } : undefined;
    for (const [index, id] of plan.entries()) {
      model = id;
      try {
        const remaining = Math.max(1, until - Date.now());
        const share = Math.floor(remaining / Math.min(3, plan.length - index));
        const attempt = AbortSignal.any([signal, AbortSignal.timeout(Math.max(1, share))]);
        const result = decision
          ? await geminiApiLlm.decide({ ...(input as object), model }, attempt)
          : await geminiApiLlm.generateVision(model, input, attempt, emit);
        const { body, keyId, quotaGroup } = result;
        const u = 'answers' in body ? body.usage : undefined;
        const v = 'answers' in body ? undefined : body.usageMetadata;
        const prompt = u?.total_input_tokens ?? v?.promptTokenCount;
        const total = u?.total_tokens ?? v?.totalTokenCount;
        const completion = total !== undefined && prompt !== undefined ? Math.max(0, total - prompt)
          : u?.total_output_tokens ?? v?.candidatesTokenCount ?? 0;
        const usage = prompt === undefined ? undefined : { prompt_tokens: prompt, completion_tokens: completion,
          total_tokens: total ?? prompt + completion };
        recordInteraction({ ...interaction, status: 'succeeded', model, statusCode: 200, usage,
          response: { backend: 'gemini-api', backendModel: model, apiKeyId: keyId, quotaGroup, fallbackReason } });
        if (started) { reply.raw.end(); return reply; }
        reply.header('x-gemrouter-backend', 'gemini-api').header('x-gemrouter-backend-model', model);
        if (mode !== 'openai' || 'answers' in body) return body;
        const candidate = body.candidates?.[0];
        const text = candidate?.content?.parts?.filter((part) => !part.thought).map((part) => part.text ?? '').join('') ?? '';
        return buildChatCompletionResponse({ model, text, usage, finishReason: candidate?.finishReason === 'MAX_TOKENS'
          ? 'length' : body.promptFeedback?.blockReason || candidate?.finishReason === 'SAFETY' ? 'content_filter' : 'stop' });
      } catch (error) {
        if (started || signal.aborted || index + 1 >= plan.length || !(error instanceof LLMProviderError)
          || !error.options.fallbackEligible || error.code === 'gemini_api_invalid_request') throw error;
        fallbackReason = error.code;
      }
    }
    return denied('model_not_allowed', 403, 'No permitted candidate.');
  } catch (error) {
    const http = mapLlmErrorToHttp(error);
    recordInteraction({ ...interaction, model, status: 'failed', statusCode: http.statusCode, llmError: error, error: http.code });
    if (started) {
      // The client must discard an interrupted turn. Do not retry a partially emitted action.
      if (!reply.raw.destroyed) reply.raw.end('data: ' + JSON.stringify({ error: {
        code: http.statusCode, status: 'UNAVAILABLE', message: 'Interrupted Gemini response.' } }) + '\n\n');
      return reply;
    }
    return sendError(reply, http.statusCode, { message: http.statusCode === 400 ? http.message : 'Gemini request failed.',
      type: http.type, code: http.code });
  } finally { access.release(); }
}

app.post<{ Params: { action: string } }>('/v1beta/models/:action', mediaOptions, async (request, reply) => {
  const match = /^([a-z0-9.-]{1,64}):(streamGenerateContent|generateContent)$/.exec(request.params.action);
  if (!match) return sendError(reply, 404, { message: 'Unknown method.', type: 'invalid_request_error', code: 'unknown_method' });
  return handleGeminiMedia(request, reply, match[1], match[2] === 'streamGenerateContent' ? 'sse' : 'native');
});

app.post<{ Body: { model?: string } }>('/v1beta/decisions', mediaOptions, async (request, reply) =>
  handleGeminiMedia(request, reply, GEMINI_DECISION_MODELS.find((id) => id === request.body?.model) ?? '', 'decision'));

registerGeminiLive(app, {
  resources: geminiApiLlm.mediaResources,
  authorize(key, request) {
    if (!config.geminiApi.enabled) return 503;
    const client = appStore.verify(key);
    if (!client) return 401;
    const models = LIVE_MODELS.filter((model) => client.visionModels?.includes(model));
    if (!models.length || !appStore.isOriginAllowedForApp(client, request.headers.origin)) return 403;
    if (!appStore.consumeRateLimit(client)) return 429;
    const release = appStore.tryAcquireConcurrency(client);
    return release ? { appId: client.id, models, release } : 429;
  },
  record(event) {
    const { appId, route, requestedModel, model, keyId, quotaGroup, latencyMs, statusCode, errorCode } = event;
    interactions.record({ appId, appName: appStore.findById(appId)?.name ?? appId, route, requestedModel,
      model, backendModel: model, apiKeyId: keyId, quotaGroup, latencyMs, statusCode, error: errorCode,
      prompt: '', provider: 'gemini-api', status: errorCode || statusCode >= 400 ? 'failed' : 'succeeded',
      usage: { prompt_tokens: event.promptTokens, completion_tokens: event.completionTokens,
        total_tokens: event.promptTokens + event.completionTokens } });
  },
});
app.post<{ Body: { model?: string; input?: unknown; dimensions?: number } }>('/embeddings', async (request, reply) => handleEmbeddingsRequest(request, reply));
app.post<{ Body: ChatCompletionsRequest }>('/v1/vision', mediaOptions, dispatchVision);
app.post<{ Body: ChatCompletionsRequest }>('/vision', mediaOptions, dispatchVision);

// Agnes AI video generation. Authenticated; submits the task and polls to completion, then
// returns the finished video URL (synchronous from the caller's point of view).
async function handleVideoRequest(
  request: FastifyRequest<{ Body: { model?: string; prompt?: string; size?: string } }>,
  reply: FastifyReply,
): Promise<FastifyReply | Record<string, unknown>> {
  const token = getBearerToken(request);
  if (!token) return sendError(reply, 401, { message: 'Missing API key', type: 'authentication_error', code: 'missing_api_key' });
  const clientApp = appStore.verify(token);
  if (!clientApp) return sendError(reply, 401, { message: 'Invalid API key', type: 'authentication_error', code: 'invalid_api_key' });
  const origin = getRequestOrigin(request) ?? null;
  if (!appStore.isOriginAllowedForApp(clientApp, origin)) {
    return sendError(reply, 403, { message: `Origin not allowed for app ${clientApp.name}`, type: 'permission_error', code: 'origin_not_allowed' });
  }
  const model = normalizeModelId(String(request.body?.model ?? ''));
  const prompt = String(request.body?.prompt ?? '').trim();
  if (!config.agnes.enabled || !agnesLlm.isVideoModel(model)) {
    return sendError(reply, 404, { message: `Video model ${model || '(none)'} is not available`, type: 'invalid_request_error', code: 'video_model_not_available', param: 'model' });
  }
  if (!appStore.isModelAllowed(clientApp, model)) {
    return sendError(reply, 403, { message: `Model ${model} is not enabled for app ${clientApp.name}`, type: 'permission_error', code: 'model_not_allowed', param: 'model' });
  }
  if (!prompt) {
    return sendError(reply, 400, { message: 'prompt is required', type: 'invalid_request_error', code: 'missing_prompt', param: 'prompt' });
  }
  try {
    const video = await agnesLlm.generateVideo(model, prompt, request.body?.size ? { size: String(request.body.size) } : undefined);
    recordInteraction({
      request,
      route: request.url,
      appRecord: clientApp,
      model,
      messages: [{ role: 'user', content: prompt }],
      responseText: video.url,
      usage: estimateUsage([{ role: 'user', content: prompt }], prompt),
      status: 'succeeded',
      statusCode: 200,
      provider: 'agnes',
    });
    return { created: Math.floor(Date.now() / 1000), model, data: [{ url: video.url, size: video.size, seconds: video.seconds }] };
  } catch (error) {
    return sendError(reply, 502, {
      message: error instanceof Error ? error.message : 'Agnes video generation failed',
      type: 'server_error',
      code: 'agnes_video_failed',
    });
  }
}
app.post<{ Body: { model?: string; prompt?: string; size?: string } }>('/v1/videos', async (request, reply) => handleVideoRequest(request, reply));
app.post<{ Body: { model?: string; prompt?: string; size?: string } }>('/videos', async (request, reply) => handleVideoRequest(request, reply));
app.post<{ Body: ResponsesRequest }>('/v1/responses', async (request, reply) => handleResponsesRequest(request, reply));
app.post<{ Body: ImageGenerationsRequest }>('/v1/images/generations', async (request, reply) =>
  handleImageGenerationsRequest(request, reply, 'openai'),
);
app.post<{ Body: ImageGenerationsRequest }>('/images/generations', async (request, reply) =>
  handleImageGenerationsRequest(request, reply, 'gemrouter'),
);

app.get('/api/version', async (request, reply) => {
  if (!ensureOllamaSurfaceEnabled(reply)) return reply;
  const access = await ensureClientAccess(request, reply);
  if (!access) return reply;
  try {
    return {
      version: '0.1.0-gemrouter',
    };
  } finally {
    access.release();
  }
});

app.get('/api/tags', async (request, reply) => {
  if (!ensureOllamaSurfaceEnabled(reply)) return reply;
  const access = await ensureClientAccess(request, reply);
  if (!access) return reply;
  try {
    const runtime = getRuntimeSnapshot();
    const runtimeModels = Array.isArray(runtime.models)
      ? runtime.models.map((model) => String(model).trim()).filter(Boolean)
      : config.modelIds;
    const allowedModels = runtimeModels.filter((modelId) =>
      !GEMINI_DECISION_MODELS.includes(modelId) && appStore.isModelAllowed(access.app, modelId),
    );
    return buildOllamaTagsResponse(allowedModels);
  } finally {
    access.release();
  }
});

app.post<{ Body: { name?: string; model?: string } }>('/api/show', async (request, reply) => {
  if (!ensureOllamaSurfaceEnabled(reply)) return reply;
  const access = await ensureClientAccess(request, reply);
  if (!access) return reply;
  try {
    const requestedModel = normalizeModelId(String(request.body?.name ?? request.body?.model ?? '').trim() || undefined);
    if (GEMINI_DECISION_MODELS.includes(requestedModel)) return sendError(reply, 404, {
      message: 'This model is served by /v1beta/decisions.', type: 'invalid_request_error', code: 'model_not_found',
    });
    if (!ensureModelAllowed(reply, access.app, requestedModel)) return reply;
    return buildOllamaShowResponse(requestedModel);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return sendError(reply, 400, {
      message,
      type: 'invalid_request_error',
      code: 'invalid_request',
    });
  } finally {
    access.release();
  }
});

app.post<{ Body: OllamaChatRequest }>('/api/chat', async (request, reply) => handleOllamaChatRequest(request, reply));
app.post<{ Body: OllamaGenerateRequest }>('/api/generate', async (request, reply) =>
  handleOllamaGenerateRequest(request, reply),
);

app.get('/admin/apps', async (request, reply) => {
  if (!ensureAdmin(request, reply)) return reply;
  return {
    object: 'list',
    data: appStore.list().map(sanitizeAdminApp),
  };
});

app.post<{
  Body: {
    name?: string;
    allowedOrigins?: string[];
    modelAccess?: string;
    codexEnabled?: boolean;
    codexReasoningEffort?: string;
    codexFallbackEnabled?: boolean;
    codexAccountId?: 'account-1' | 'account-2' | 'account-3' | null;
    codexAccountFallbackEnabled?: boolean | null;
    allowedModels?: string[];
    visionModels?: string[];
    decisionModels?: string[];
    sessionNamespace?: string;
    rateLimitPerMinute?: number;
    maxConcurrency?: number;
    apiKey?: string;
  };
}>('/admin/apps', async (request, reply) => {
  if (!ensureAdminMutation(request, reply)) return reply;
  const body = request.body ?? {};
  validateAppPolicy(body);
  // Custom API key field, two modes:
  //  - a full key (e.g. "myapp_ab12…")  → stored verbatim
  //  - a bare prefix ending in "_" (e.g. "esempio_") → a fresh random suffix is appended,
  //    so the operator brands the key without having to invent the random part.
  const requestedKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
  let rawKey = requestedKey;
  if (requestedKey.endsWith('_')) {
    rawKey = `${requestedKey}${randomBytes(24).toString('base64url')}`;
  }
  if (rawKey && appStore.verify(rawKey)) {
    return sendError(reply, 409, { message: 'API key already in use', type: 'invalid_request_error', code: 'duplicate_api_key' });
  }
  if (body.modelAccess !== undefined && body.modelAccess !== 'all' && body.modelAccess !== 'custom') {
    return sendError(reply, 400, {
      message: 'modelAccess must be "all" or "custom"',
      type: 'invalid_request_error',
      code: 'invalid_model_access',
      param: 'modelAccess',
    });
  }
  const modelAccess = body.modelAccess === 'all' ? 'all' : 'custom';
  const unknownModels = modelAccess === 'custom' ? unknownAllowedModels(body.allowedModels) : [];
  if (unknownModels.length > 0) {
    return sendError(reply, 400, {
      message: `Unknown or disabled model ids: ${unknownModels.join(', ')}`,
      type: 'invalid_request_error',
      code: 'unknown_allowed_models',
      param: 'allowedModels',
    });
  }
  const created = appStore.create({
    visionModels: body.visionModels, decisionModels: body.decisionModels,
    codexEnabled: body.codexEnabled, codexReasoningEffort: body.codexReasoningEffort, codexFallbackEnabled: body.codexFallbackEnabled,
    codexAccountId: body.codexAccountId, codexAccountFallbackEnabled: body.codexAccountFallbackEnabled,
    name: String(body.name ?? '').trim() || 'local-app',
    allowedOrigins: Array.isArray(body.allowedOrigins) ? body.allowedOrigins : config.bootstrapApp.allowedOrigins,
    modelAccess,
    allowedModels: modelAccess === 'all'
      ? config.modelIds
      : normalizeAllowedModels(body.allowedModels, body.modelAccess === 'custom' || body.visionModels || body.decisionModels ? [] : config.bootstrapApp.allowedModels),
    sessionNamespace: String(body.sessionNamespace ?? body.name ?? 'local-app'),
    rateLimitPerMinute:
      typeof body.rateLimitPerMinute === 'number' ? body.rateLimitPerMinute : config.bootstrapApp.rateLimitPerMinute,
    maxConcurrency: typeof body.maxConcurrency === 'number' ? body.maxConcurrency : config.bootstrapApp.maxConcurrency,
    ...(rawKey ? { rawKey } : {}),
  });
  audit.write({
    type: 'admin.app.created',
    requestId: request.id,
    appId: created.record.id,
    route: request.url,
    statusCode: 201,
    latencyMs: Date.now() - getStartedAt(request),
    details: {
      modelAccess: created.record.modelAccess,
      allowedModelCount: created.record.allowedModels.length,
    },
  });
  return reply.code(201).send({
    ok: true,
    app: sanitizeAdminApp(created.record),
    apiKey: created.rawKey,
  });
});

app.put<{
  Params: { id: string };
  Body: {
    name?: string;
    allowedOrigins?: string[];
    modelAccess?: string;
    codexEnabled?: boolean;
    codexReasoningEffort?: string;
    codexFallbackEnabled?: boolean;
    codexAccountId?: 'account-1' | 'account-2' | 'account-3' | null;
    codexAccountFallbackEnabled?: boolean | null;
    allowedModels?: string[];
    visionModels?: string[];
    decisionModels?: string[];
    sessionNamespace?: string;
    rateLimitPerMinute?: number;
    maxConcurrency?: number;
  };
}>('/admin/apps/:id', async (request, reply) => {
  if (!ensureAdminMutation(request, reply)) return reply;
  const body = request.body ?? {};
  validateAppPolicy(body);
  if (body.modelAccess !== undefined && body.modelAccess !== 'all' && body.modelAccess !== 'custom') {
    return sendError(reply, 400, {
      message: 'modelAccess must be "all" or "custom"',
      type: 'invalid_request_error',
      code: 'invalid_model_access',
      param: 'modelAccess',
    });
  }
  // Existing API clients that send only allowedModels retain the historical
  // explicit-allowlist behavior. The dashboard always sends modelAccess.
  const modelAccess = body.modelAccess === 'all' || body.modelAccess === 'custom'
    ? body.modelAccess
    : Array.isArray(body.allowedModels)
      ? 'custom'
      : undefined;
  const unknownModels = modelAccess !== 'all' ? unknownAllowedModels(body.allowedModels) : [];
  if (unknownModels.length > 0) {
    return sendError(reply, 400, {
      message: `Unknown or disabled model ids: ${unknownModels.join(', ')}`,
      type: 'invalid_request_error',
      code: 'unknown_allowed_models',
      param: 'allowedModels',
    });
  }
  const updated = appStore.update(request.params.id, {
    visionModels: body.visionModels, decisionModels: body.decisionModels,
    codexEnabled: body.codexEnabled, codexReasoningEffort: body.codexReasoningEffort, codexFallbackEnabled: body.codexFallbackEnabled,
    codexAccountId: body.codexAccountId, codexAccountFallbackEnabled: body.codexAccountFallbackEnabled,
    name: typeof body.name === 'string' ? body.name : undefined,
    allowedOrigins: Array.isArray(body.allowedOrigins) ? body.allowedOrigins : undefined,
    modelAccess,
    allowedModels: modelAccess === 'all'
      ? config.modelIds
      : Array.isArray(body.allowedModels)
        ? normalizeAllowedModels(body.allowedModels, body.modelAccess === 'custom' || body.visionModels || body.decisionModels ? [] : config.bootstrapApp.allowedModels)
        : undefined,
    sessionNamespace: typeof body.sessionNamespace === 'string' ? body.sessionNamespace : undefined,
    rateLimitPerMinute: typeof body.rateLimitPerMinute === 'number' ? body.rateLimitPerMinute : undefined,
    maxConcurrency: typeof body.maxConcurrency === 'number' ? body.maxConcurrency : undefined,
  });
  if (!updated) {
    return sendError(reply, 404, {
      message: 'App not found',
      type: 'invalid_request_error',
      code: 'app_not_found',
    });
  }
  audit.write({
    type: 'admin.app.updated',
    requestId: request.id,
    appId: updated.id,
    route: request.url,
    statusCode: 200,
    latencyMs: Date.now() - getStartedAt(request),
    details: {
      modelAccess: updated.modelAccess,
      allowedModelCount: updated.allowedModels.length,
    },
  });
  return {
    ok: true,
    app: sanitizeAdminApp(updated),
  };
});

app.post<{ Params: { id: string } }>('/admin/apps/:id/rotate', async (request, reply) => {
  if (!ensureAdminMutation(request, reply)) return reply;
  const rotated = appStore.rotate(request.params.id);
  if (!rotated) {
    return sendError(reply, 404, {
      message: 'App not found',
      type: 'invalid_request_error',
      code: 'app_not_found',
    });
  }
  audit.write({
    type: 'admin.app.rotated',
    requestId: request.id,
    appId: rotated.record.id,
    route: request.url,
    statusCode: 200,
    latencyMs: Date.now() - getStartedAt(request),
  });
  return {
    ok: true,
    app: sanitizeAdminApp(rotated.record),
    apiKey: rotated.rawKey,
  };
});

app.post<{ Params: { id: string } }>('/admin/apps/:id/revoke', async (request, reply) => {
  if (!ensureAdminMutation(request, reply)) return reply;
  const current = appStore.findById(request.params.id);
  if (!current || current.revokedAt) {
    return sendError(reply, 404, {
      message: 'Active app not found',
      type: 'invalid_request_error',
      code: 'app_not_found',
    });
  }
  const revoked = appStore.revoke(request.params.id);
  if (!revoked) {
    return sendError(reply, 404, {
      message: 'App not found',
      type: 'invalid_request_error',
      code: 'app_not_found',
    });
  }
  audit.write({
    type: 'admin.app.revoked',
    requestId: request.id,
    appId: revoked.id,
    route: request.url,
    statusCode: 200,
    latencyMs: Date.now() - getStartedAt(request),
  });
  return {
    ok: true,
    app: sanitizeAdminApp(revoked),
  };
});

app.post<{ Params: { id: string } }>('/admin/apps/:id/activate', async (request, reply) => {
  if (!ensureAdminMutation(request, reply)) return reply;
  const current = appStore.findById(request.params.id);
  if (!current) {
    return sendError(reply, 404, { message: 'App not found', type: 'invalid_request_error', code: 'app_not_found' });
  }
  if (!current.revokedAt) {
    return sendError(reply, 409, { message: 'Only a revoked app can be activated', type: 'invalid_request_error', code: 'app_not_revoked' });
  }
  const activated = appStore.reactivate(current.id);
  if (!activated) {
    return sendError(reply, 409, { message: 'App activation conflicted with another change', type: 'invalid_request_error', code: 'app_activation_conflict' });
  }
  audit.write({
    type: 'admin.app.activated',
    requestId: request.id,
    appId: activated.record.id,
    route: request.url,
    statusCode: 200,
    latencyMs: Date.now() - getStartedAt(request),
    details: { generatedNewKey: true },
  });
  return {
    ok: true,
    app: sanitizeAdminApp(activated.record),
    apiKey: activated.rawKey,
  };
});

app.delete<{ Params: { id: string } }>('/admin/apps/:id', async (request, reply) => {
  if (!ensureAdminMutation(request, reply)) return reply;
  const current = appStore.findById(request.params.id);
  if (!current) {
    return sendError(reply, 404, { message: 'App not found', type: 'invalid_request_error', code: 'app_not_found' });
  }
  if (!current.revokedAt) {
    return sendError(reply, 409, { message: 'Revoke the app before removing it', type: 'invalid_request_error', code: 'app_must_be_revoked' });
  }
  const removed = appStore.removeRevoked(current.id);
  if (!removed) {
    return sendError(reply, 409, { message: 'App removal conflicted with another change', type: 'invalid_request_error', code: 'app_removal_conflict' });
  }
  audit.write({
    type: 'admin.app.removed',
    requestId: request.id,
    appId: removed.id,
    route: request.url,
    statusCode: 200,
    latencyMs: Date.now() - getStartedAt(request),
  });
  return { ok: true, app: sanitizeAdminApp(removed) };
});

app.get('/admin/runtime', async (request, reply) => {
  if (!ensureAdmin(request, reply)) return reply;
  const runtime = getRuntimeSnapshot(request);
  return {
    ok: true,
    project: PROJECT_NAME,
    service: SERVICE_NAME,
    backendOrder: runtime.backendOrder,
    backendOnly: true,
    apps: appStore.list().length,
    auditLogPath: config.auditLogPath,
    publicBaseUrl: inferPublicBaseUrl(request),
    compatibility: getCompatibilitySnapshot(request),
  };
});

const shutdown = async (): Promise<void> => {
  await app.close().catch(() => undefined);
};

process.on('SIGINT', () => {
  void shutdown().finally(() => process.exit(0));
});
process.on('SIGTERM', () => {
  void shutdown().finally(() => process.exit(0));
});

app
  .listen({ host: config.host, port: config.port })
  .then((address) => {
    console.log(`${PROJECT_NAME} listening on ${address}`);
    console.log(`bootstrap app: ${bootstrapApp.id} (${bootstrapApp.name})`);
  })
  .catch((error) => {
    console.error(`failed to start ${PROJECT_NAME}:`, error);
    process.exit(1);
  });
