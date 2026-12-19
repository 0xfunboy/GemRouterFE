import assert from 'node:assert/strict';
import { on, once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';

import Fastify from 'fastify';
import { WebSocket, WebSocketServer } from 'ws';

import { loadConfig } from '../src/config.js';
import { LIVE_PATH, LIVE_MODELS, registerGeminiLive, type LiveEvent } from '../src/llm/geminiLive.js';
import { GeminiApiKeyPool } from '../src/llm/providers/gemini-api/keyPool.js';
import { GeminiApiQuotaLedger } from '../src/llm/providers/gemini-api/quotaLedger.js';

const [primary, fallback] = LIVE_MODELS;
const setup = {
  model: 'models/' + primary,
  generationConfig: { responseModalities: ['AUDIO'] },
  inputAudioTranscription: {},
  outputAudioTranscription: {},
  tools: [{ functionDeclarations: [{ name: 'local', parameters: { type: 'object' } }] }],
  contextWindowCompression: { slidingWindow: {} },
  sessionResumption: {},
};
const send = (socket: WebSocket, frame: unknown) => socket.send(JSON.stringify(frame));

async function fixture(t: TestContext, receive: (ws: WebSocket, frame: any, key: string) => void) {
  const dir = mkdtempSync(path.join(tmpdir(), 'gemrouter-live-'));
  const keys = ['first', 'second'].map((id, i) => ({ id, key: 'test-' + id, quotaGroup: id,
    priority: 10 - i, models: [primary, fallback] }));
  const config = loadConfig({ GEMROUTER_ROOT_DIR: dir, GEMROUTER_ADMIN_TOKEN: 'fixture-admin',
    GEMROUTER_BOOTSTRAP_API_KEY: 'fixture-client', GEMROUTER_GEMINI_API_KEYS_JSON: JSON.stringify(keys) }).geminiApi;
  const ledger = new GeminiApiQuotaLedger(config);
  const keyPool = new GeminiApiKeyPool(config, ledger);
  const events: LiveEvent[] = [];
  const connections: string[] = [];
  let releases = 0;
  const upstream = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  upstream.on('connection', (ws, req) => ws.on('message', data =>
    receive(ws, JSON.parse(data.toString()), String(req.headers['x-goog-api-key']))));
  await once(upstream, 'listening');
  const app = Fastify();
  registerGeminiLive(app, {
    resources: () => ({ config, ledger, keyPool }),
    authorize: appId => !['one', 'two', 'restricted'].includes(appId) ? 401 :
      { appId, models: appId === 'restricted' ? [primary] : LIVE_MODELS, release: () => { releases++; } },
    record: event => events.push(event),
    connect: key => {
      connections.push(key);
      const addr = upstream.address();
      assert.ok(addr && typeof addr !== 'string');
      return new WebSocket('ws://127.0.0.1:' + addr.port, { headers: { 'x-goog-api-key': key } });
    },
  });
  const url = (await app.listen({ host: '127.0.0.1', port: 0 })).replace(/^http/, 'ws');
  t.after(async () => {
    await app.close();
    for (const ws of upstream.clients) ws.terminate();
    upstream.close();
    rmSync(dir, { recursive: true, force: true });
  });
  async function open(appId = 'one', route = LIVE_PATH, bearer = false) {
    const ws = new WebSocket(url + route, { headers: bearer ? { authorization: 'Bearer ' + appId } : { 'x-goog-api-key': appId } });
    await once(ws, 'open');
    const messages = on(ws, 'message', { close: ['close'] });
    const read = async () => JSON.parse((await messages.next()).value[0].toString());
    const closed = once(ws, 'close');
    return { ws, closed, read };
  }
  return { open, ledger, events, connections, releases: () => releases };
}

test('Live authenticates before upgrade and enforces model and inline-only setup grants', { timeout: 5000 }, async t => {
  const f = await fixture(t, () => assert.fail('Unexpected upstream frame'));
  await assert.rejects(f.open('wrong'), /401/);
  await assert.rejects(f.open('one', LIVE_PATH + '?key=fake'), /404/);
  for (const [request, status] of [
    [{ ...setup, model: fallback }, 403], [{ ...setup, model: 'gemini-4-helium' }, 403],
    [{ ...setup, tools: [{ codeExecution: {} }] }, 400],
    [{ ...setup, sessionResumption: { handle: 'raw-handle' } }, 403],
    [{ ...setup, systemInstruction: { parts: [{ fileData: { fileUri: 'files/remote' } }] } }, 400],
  ] as const) {
    const client = await f.open('restricted');
    send(client.ws, { setup: request });
    assert.equal((await client.read()).error.code, status);
    await client.closed;
  }
  assert.equal(f.connections.length, 0);
});

test('Live rotates on 429 before setup, routes Freefall audio/vision, charges each turn and scopes resume handles', { timeout: 5000 }, async t => {
  const media = { realtimeInput: { video: { mimeType: 'image/jpeg', data: 'AA==' } } };
  const seen: any[] = [];
  const f = await fixture(t, (ws, frame, key) => {
    if (key === 'test-first') return send(ws, { error: { code: 429, message: 'test-first' } });
    seen.push(frame);
    if (frame.setup) return send(ws, { setupComplete: {} });
    send(ws, { usageMetadata: { promptTokenCount: 123, responseTokenCount: 7 } });
    send(ws, { sessionResumptionUpdate: { resumable: true, newHandle: 'provider-only' } });
  });
  const c = await f.open('one', '/live', true);
  send(c.ws, { setup });
  assert.deepEqual(await c.read(), { setupComplete: {} });
  assert.deepEqual(f.connections, ['test-first', 'test-second']);
  assert.equal(f.ledger.getAvailability('first', primary, 1).reason, 'cooldown');
  let handle = '';
  for (let turn = 0; turn < 2; turn++) {
    send(c.ws, media);
    assert.equal((await c.read()).usageMetadata.responseTokenCount, 7);
    handle = (await c.read()).sessionResumptionUpdate.newHandle;
    assert.ok(handle && handle !== 'provider-only');
  }
  assert.deepEqual(seen, [{ setup }, media, media]);
  c.ws.close();
  await c.closed;
  assert.equal(f.ledger.getAvailability('second', primary, 1).tpmRemaining, 65_000 - 246);
  const resume = { setup: { ...setup, sessionResumption: { handle } } };
  const other = await f.open('two');
  send(other.ws, resume);
  assert.equal((await other.read()).error.code, 403);
  await other.closed;
  const matching = await f.open();
  send(matching.ws, resume);
  assert.deepEqual(await matching.read(), { setupComplete: {} });
  assert.equal(seen.at(-1).setup.sessionResumption.handle, 'provider-only');
  send(matching.ws, { clientContent: { turns: [{ parts: [{ fileData: { fileUri: 'files/other' } }] }] } });
  assert.equal((await matching.read()).error.code, 400);
  await matching.closed;
  assert.equal(f.events[0].promptTokens, 246);
  assert.equal(f.events[0].completionTokens, 14);
  assert.equal(f.events[0].route, LIVE_PATH);
  assert.equal(f.events[0].keyId, 'second');
  assert.equal(f.events[0].statusCode, 200);
  assert.doesNotMatch(JSON.stringify(f.events), /provider-only|test-first|test-second/);
  assert.equal(f.releases(), 3);
});

test('Live downshifts only to granted models, never replays input after setup or forwards upstream errors', { timeout: 5000 }, async t => {
  const models: string[] = [];
  const f = await fixture(t, (ws, frame) => {
    if (!frame.setup) return send(ws, { error: { code: 503, message: 'test-first' } });
    models.push(frame.setup.model);
    if (frame.setup.model === 'models/' + primary) return send(ws, { error: { code: 503 } });
    send(ws, { setupComplete: {} });
  });
  const restricted = await f.open('restricted');
  send(restricted.ws, { setup });
  assert.equal((await restricted.read()).error.code, 503);
  await restricted.closed;
  const c = await f.open();
  send(c.ws, { setup });
  assert.deepEqual(await c.read(), { setupComplete: {} });
  send(c.ws, { realtimeInput: { text: 'one turn' } });
  const result = await c.read();
  assert.equal(result.error.code, 503);
  assert.doesNotMatch(JSON.stringify(result), /test-first/);
  await c.closed;
  assert.deepEqual(models, [primary, primary, fallback].map(m => 'models/' + m));
  assert.equal(f.events[1].model, fallback);
  assert.equal(f.events[1].requestedModel, primary);
});
