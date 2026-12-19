import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const decision2 = 'gemini-decision-2', decision = 'gemini-decision-1', hydrogen = 'gemini-4-hydrogen', flash = 'gemini-3.8-flash';
const embeddingModels = ['gemini-embedding-2', 'gemini-embedding-001'];

test('Gemini HTTP routes enforce per-app access, track decision usage and downgrade Hydrogen on overload', { timeout: 45_000 }, async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'gemrouter-models-http-'));
  const fixtureKey = randomBytes(24).toString('hex'), admin = randomBytes(24).toString('hex'), restricted = randomBytes(24).toString('hex');
  const calls: string[] = [];
  let embeddingBusy = false;
  let busy = false;
  const upstream = createServer(async (req, res) => {
    const url = new URL(req.url!, 'http://localhost');
    const payload = (status: number, body: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    if (req.headers['x-goog-api-key'] !== fixtureKey && url.searchParams.get('key') !== fixtureKey) return payload(401, {});
    if (url.pathname === '/v1beta/models') {
      return payload(200, { models: [decision2, decision, hydrogen, flash, ...embeddingModels].map((id) => ({ name: 'models/' + id,
        supportedGenerationMethods: [embeddingModels.includes(id) ? 'embedContent' : [decision2, decision].includes(id) ? 'createDecision' : 'generateContent'] })) });
    }
    calls.push(url.pathname);
    const embeddingModel = embeddingModels.find((id) => url.pathname === '/v1beta/models/' + id + ':embedContent');
    if (embeddingModel) {
      if (embeddingBusy && embeddingModel === embeddingModels[0]) return payload(503, { error: { status: 'UNAVAILABLE', message: 'Model is overloaded.' } });
      let raw = '';
      for await (const chunk of req) raw += chunk;
      const body = JSON.parse(raw);
      assert.equal(body.outputDimensionality, 3072);
      return payload(200, { embedding: { values: Array(3072).fill(0.1) } });
    }
    if (url.pathname === '/v1beta/models/' + flash + ':streamGenerateContent') {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.end('data: {"candidates":[{"content":{"parts":[{"text":"ok"}]}}]}\n\ndata: {"usageMetadata":{"promptTokenCount":8,"totalTokenCount":9}}\n\n');
      return;
    }
    if (url.pathname === '/v1beta/decisions') {
      let raw = '';
      for await (const chunk of req) raw += chunk;
      if (JSON.parse(raw).model === decision2) return payload(503, { error: { status: 'UNAVAILABLE', message: 'High demand' } });
      return payload(200, {
      answers: { red: { type: 'noul', noul: 0.99, confidence: 0.99 } }, usage: { total_input_tokens: 73, total_output_tokens: 0, total_tokens: 73 },
      });
    }
    if (url.pathname === '/v1beta/models/' + hydrogen + ':generateContent' && busy) {
      return payload(503, { error: { status: 'UNAVAILABLE', message: 'Model is overloaded.' } });
    }
    const model = [flash, hydrogen].find((id) => url.pathname === '/v1beta/models/' + id + ':generateContent');
    if (model) return payload(200, { modelVersion: model, candidates: [{ content: { parts: [{ text: 'OK' }] }, finishReason: 'STOP' }],
      usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 1, totalTokenCount: 13 } });
    return payload(404, {});
  });
  upstream.listen(0, '127.0.0.1');
  await once(upstream, 'listening');
  const root = fileURLToPath(new URL('..', import.meta.url));
  const server = spawn(process.execPath, ['--import', 'tsx', 'src/index.ts'], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'],
    env: { PATH: process.env.PATH, DOTENV_CONFIG_PATH: path.join(dir, 'no-env'), HOST: '127.0.0.1', PORT: '0',
      GEMROUTER_ROOT_DIR: dir, GEMROUTER_CODEX_ENABLED: 'false', GEMROUTER_CODEX_PRIVATE_DIR: path.join(dir, 'private'),
      GEMROUTER_GEMINI_API_LIMITS_JSON: JSON.stringify({ [flash]: { rpm: 6, tpm: 250000, rpd: 20 } }),
      GEMROUTER_GEMINI_API_BASE_URL: 'http://127.0.0.1:' + (upstream.address() as AddressInfo).port,
      GEMROUTER_GEMINI_API_ACCOUNT_MODELS_REFRESH_MS: '0', GEMROUTER_GEMINI_API_KEYS_JSON: JSON.stringify([{ id: 'fixture', key: fixtureKey, models: [decision2, decision, hydrogen, flash, ...embeddingModels] }]),
      GEMROUTER_ADMIN_TOKEN: admin, GEMROUTER_BOOTSTRAP_API_KEY: restricted, GEMROUTER_BOOTSTRAP_MODEL_ACCESS: 'custom',
      GEMROUTER_BOOTSTRAP_ALLOWED_MODELS: flash, GEMROUTER_FREE_TIER_TEXT_MODELS: [hydrogen, flash].join(','),
      GEMROUTER_TEXT_FALLBACK_MODELS: [hydrogen, flash].join(',') },
  });
  t.after(async () => {
    if (server.exitCode === null && server.signalCode === null) {
      const exited = once(server, 'exit');
      server.kill(); await exited;
    }
    await new Promise<void>((resolve) => upstream.close(() => resolve()));
    await rm(dir, { recursive: true, force: true });
  });
  let error = '';
  server.stderr.on('data', (chunk) => { error = (error + chunk).slice(-1000); });
  const origin = await new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('Router startup timed out')), 20_000);
    let log = '';
    server.stdout.on('data', (chunk) => {
      log = (log + chunk).slice(-4096);
      const address = log.match(/listening on (http:\/\/127\.0\.0\.1:\d+)/)?.[1];
      if (address) { clearTimeout(timer); resolve(address); }
    });
    server.once('exit', () => { clearTimeout(timer); reject(Error(error)); });
  });
  const call = (route: string, key?: string, body?: unknown) => fetch(origin + route, {
    method: body === undefined ? 'GET' : 'POST', headers: { 'content-type': 'application/json', ...(key && { authorization: 'Bearer ' + key }) },
    body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(10_000),
  });
  const create = async (name: string, models?: string[]) => {
    const result = await call('/admin/apps', admin, { name, modelAccess: models ? 'custom' : 'all', allowedModels: models, decisionModels: [decision] });
    assert.equal(result.status, 201, await result.clone().text());
    return (await result.json()).apiKey as string;
  };
  const all = await create('all-models'), explicit = await create('decision-only', []);
  const request = { model: decision, input: 'A red hat.', questions: { red: { type: 'noul', instructions: 'Is it red?' } } };
  const chat = { messages: [{ role: 'user', content: 'Reply OK.' }] };
  assert.equal((await call('/v1beta/decisions', undefined, request)).status, 401);
  assert.equal((await call('/v1beta/decisions', restricted, request)).status, 403);
  assert.equal((await call('/v1beta/decisions', all, { ...request, questions: {} })).status, 400);
  assert.equal((await call('/v1/chat/completions', all, { model: decision, ...chat })).status, 400);
  assert.deepEqual(calls, []);
  for (const key of [all, explicit]) {
    const result = await call('/v1beta/decisions', key, request);
    assert.equal(result.status, 200, await result.clone().text());
    assert.equal(result.headers.get('x-gemrouter-backend-model'), decision);
    const body = await result.json();
    assert.equal(body.answers.red.noul, 0.99); assert.equal(body.usage.total_output_tokens, 0);
  }
  const permitted = await (await call('/v1/models', explicit)).json();
  assert.equal(permitted.data.find((m: { id: string }) => m.id === decision)?.endpoint, '/v1beta/decisions');
  const restrictedModels = await (await call('/v1/models', restricted)).json();
  assert.equal(restrictedModels.data.some((m: { id: string }) => [decision, hydrogen].includes(m.id)), false);
  const summary = await (await call('/dashboard/summary')).json();
  assert.equal(summary.stats.promptTokens, 146);
  assert.equal(summary.stats.completionTokens, 0);
  assert.equal(summary.stats.knownTotalTokens, 146);
  const answer = async (key: string) => {
    const result = await call('/v1/chat/completions', key, chat);
    assert.equal(result.status, 200, await result.clone().text());
    return result.headers.get('x-gemrouter-backend-model');
  };
  assert.equal(await answer(all), hydrogen);
  // An admin reorder changes the first omitted-model attempt immediately; explicit grants survive.
  assert.equal((await call('/admin/provider/models-config', admin, { textModels: [flash, hydrogen] })).status, 200);
  assert.equal(await answer(all), flash);
  const pinned = await call('/v1/chat/completions', all, { ...chat, model: hydrogen });
  assert.equal(pinned.headers.get('x-gemrouter-backend-model'), hydrogen);
  assert.equal((await call('/admin/provider/models-config', admin, { textModels: [hydrogen, flash] })).status, 200);
  busy = true;
  assert.equal(await answer(all), flash);
  assert.equal(await answer(restricted), flash);
  const generate = (id: string) => '/v1beta/models/' + id + ':generateContent';
  assert.deepEqual(calls, ['/v1beta/decisions', '/v1beta/decisions', generate(hydrogen), generate(flash), generate(hydrogen), generate(hydrogen), generate(flash), generate(flash)]);

  const before = calls.length;
  for (const model of embeddingModels) {
    assert.equal((await call('/v1/embeddings', restricted, { model, input: 'hello', dimensions: 3072 })).status, 403);
  }
  assert.equal(calls.length, before, 'denied embeddings must not contact Google');
  const adminSummary = await (await call('/admin/summary', admin)).json();
  for (const model of embeddingModels) {
    const entry = adminSummary.modelCatalog.find((entry: { id: string }) => entry.id === model);
    assert.equal(entry?.capabilities.embeddings, true);
    assert.equal(entry?.capabilities.chat, false);
  }
  const apps = await (await call('/admin/apps', admin)).json();
  const originalApp = apps.data.find((entry: { name: string }) => entry.name === 'local-client');
  assert.ok(originalApp);
  const granted = await fetch(origin + '/admin/apps/' + originalApp.id, { method: 'PUT',
    headers: { authorization: 'Bearer ' + admin, 'content-type': 'application/json' },
    body: JSON.stringify({ modelAccess: 'custom', allowedModels: [flash, ...embeddingModels] }),
  });
  assert.equal(granted.status, 200);
  assert.deepEqual((await granted.json()).app.allowedModels, [flash, ...embeddingModels]);
  for (const route of ['/models', '/v1/models']) {
    const visible = (await (await call(route, restricted)).json()).data.map((entry: { id: string }) => entry.id);
    for (const model of embeddingModels) assert.ok(visible.includes(model));
  }
  for (const [i, model] of embeddingModels.entries()) {
    const result = await call(i === 0 ? '/v1/embeddings' : '/embeddings', restricted, { model, input: 'hello', dimensions: 3072 });
    assert.equal(result.status, 200, await result.clone().text());
    const body = await result.json();
    assert.equal(body.model, model);
    assert.equal(body.data[0].embedding.length, 3072);
    assert.equal(result.headers.get('x-gemrouter-backend-model'), model);
  }
  assert.equal((await call('/v1/embeddings', restricted, { model: 'bge-m3', input: 'hello' })).status, 404);
  embeddingBusy = true;
  const beforeFailure = calls.length;
  assert.equal((await call('/v1/embeddings', restricted, { model: embeddingModels[0], input: 'hello' })).status, 503);
  assert.ok(calls.slice(beforeFailure).every((route) => route.includes(embeddingModels[0])), 'embedding failures must never silently change vector spaces');

  const mediaResponse = await call('/admin/apps', admin, { name: 'media', modelAccess: 'custom',
    visionModels: [hydrogen, flash], decisionModels: [decision2, decision] });
  const { apiKey: media, app: mediaApp } = await mediaResponse.json();
  assert.ok(media);
  const inline = { contents: [{ parts: [{ text: 'do not persist this prompt' }, { inline_data: { mime_type: 'image/png', data: 'AAAA' } }] }] };
  const nativeCall = (action: string, value: unknown) => fetch(origin + '/v1beta/models/' + action, {
    method: 'POST', headers: { 'x-goog-api-key': media, 'content-type': 'application/json' }, body: JSON.stringify(value),
  });
  const ungranted = (await (await call('/admin/apps', admin, { name: 'standard', modelAccess: 'all' })).json()).apiKey;
  assert.equal((await call('/v1beta/decisions', ungranted, request)).status, 403);
  assert.equal((await call(generate(flash), ungranted, inline)).status, 403);
  assert.equal((await call('/v1/chat/completions', media, chat)).status, 403);
  assert.equal((await nativeCall(flash + ':generateContent', { ...inline, cachedContent: 'files/unrelated' })).status, 400);
  const publicMedia = (await (await call('/v1beta/models', media)).json()).models;
  assert.equal(publicMedia.length, 4);
  const native = await nativeCall(hydrogen + ':generateContent', inline);
  assert.equal(native.status, 200);
  assert.equal(native.headers.get('x-gemrouter-backend-model'), flash);
  const sse = await nativeCall(flash + ':streamGenerateContent?alt=sse', inline);
  assert.equal(sse.status, 200);
  assert.match(await sse.text(), /data: .*ok.*\n\ndata: .*usageMetadata/);
  const compatible = await call('/vision', media, { model: flash, ...chat });
  assert.equal(compatible.status, 200, await compatible.clone().text());
  assert.equal((await compatible.json()).choices[0].message.content, 'OK');
  const decisionFallback = await call('/v1beta/decisions', media, { ...request, model: decision2 });
  assert.equal(decisionFallback.status, 200);
  assert.equal(decisionFallback.headers.get('x-gemrouter-backend-model'), decision);
  for (const [family, count] of [['vision', 4], ['decision', 1]]) {
    const report = await (await call('/admin/interactions?family=' + family + '&appId=' + mediaApp.id, admin)).json();
    assert.equal(report.totals.requests, count);
    assert.equal(report.byApp.length, 1);
    assert.equal(report.recent.length, count);
    assert.ok(!JSON.stringify(report).includes('do not persist'));
  }
});
