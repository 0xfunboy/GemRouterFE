import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';

import { AppStore } from '../src/store/appStore.js';
import { SPEECH_MODELS } from '../src/lib/speech.js';

test('speech uses its own authorized quota ladder and queue; scoped Gemma stays economical', { timeout: 45_000 }, async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'gemrouter-speech-http-'));
  const [liteSpeech, flashSpeech, legacySpeech] = SPEECH_MODELS;
  const gemma = 'gemma-4-31b-it';
  const lite = 'gemini-3.5-flash-lite';
  const premium = 'gemini-4-hydrogen';
  const nemotron = 'nvidia/nemotron-fixture';
  const otherNvidia = 'another/nvidia-fixture';
  const calls: string[] = [];
  let releaseFirst!: () => void;
  let enteredFirst!: () => void;
  const entered = new Promise<void>((resolve) => { enteredFirst = resolve; });
  const held = new Promise<void>((resolve) => { releaseFirst = resolve; });
  const upstream = createServer(async (req, res) => {
    const json = (status: number, body: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    if (req.url?.startsWith('/v1beta/models') && req.method === 'GET') {
      return json(200, { models: [gemma, lite, premium, ...SPEECH_MODELS].map((model) => ({
        name: 'models/' + model, supportedGenerationMethods: ['generateContent'],
      })) });
    }
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw || '{}');
    if (req.url?.endsWith('/chat/completions')) {
      calls.push(body.model);
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      return res.end('data: {"choices":[{"delta":{"content":"economy"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n');
    }
    const model = req.url?.match(/\/models\/([^:]+):generateContent/)?.[1];
    if (!model) return json(404, {});
    calls.push(model);
    if (model === gemma || model === lite) return json(503, { error: { status: 'UNAVAILABLE', message: 'Model is overloaded.' } });
    if (model === premium) return json(200, { candidates: [{ content: { parts: [{ text: 'premium' }] }, finishReason: 'STOP' }] });
    const text = body.contents[0].parts[0].text;
    assert.deepEqual(body.generationConfig.responseModalities, ['AUDIO']);
    if (text === 'hold the first job') {
      assert.equal(body.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, 'Charon');
      enteredFirst();
      await held;
    }
    if (model === liteSpeech && text === 'quota fallback') return json(429, { error: { status: 'RESOURCE_EXHAUSTED', message: 'Requests per minute limit exceeded.' } });
    return json(200, { candidates: [{ content: { parts: [{ inlineData: {
      mimeType: 'audio/l16; rate=24000; channels=1', data: Buffer.alloc(2400).toString('base64'),
    } }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 6, candidatesTokenCount: 2, totalTokenCount: 8 } });
  });
  upstream.listen(0, '127.0.0.1');
  await once(upstream, 'listening');
  const upstreamUrl = 'http://127.0.0.1:' + (upstream.address() as AddressInfo).port;
  const store = new AppStore(path.join(dir, 'data', 'apps.json'));
  const operator = 'fixture-admin-secret';
  const scoped = store.create({ name: 'Mining app', rawKey: 'fixture-mining-client',
    allowedOrigins: [], modelAccess: 'custom', allowedModels: [gemma, lite, premium, nemotron, otherNvidia, 'nvidia-auto', liteSpeech, flashSpeech],
    rateLimitPerMinute: 60, maxConcurrency: 8, sessionNamespace: 'fixture-mining' });
  const child = spawn(process.execPath, ['--import', 'tsx', 'src/index.ts'], {
    env: { PATH: process.env.PATH, DOTENV_CONFIG_PATH: path.join(dir, 'no-dotenv'), HOST: '127.0.0.1', PORT: '0',
      GEMROUTER_ROOT_DIR: dir, GEMROUTER_CODEX_ENABLED: 'false', GEMROUTER_ADMIN_TOKEN: operator,
      GEMROUTER_BOOTSTRAP_API_KEY: 'fixture-restricted-client', GEMROUTER_BOOTSTRAP_ALLOWED_MODELS: premium,
      GEMROUTER_GEMINI_API_BASE_URL: upstreamUrl, GEMROUTER_GEMINI_API_KEYS: 'fixture-google',
      GEMROUTER_NVIDIA_API_KEY: 'fixture-nvidia', GEMROUTER_NVIDIA_BASE_URL: upstreamUrl,
      GEMROUTER_NVIDIA_MODELS_JSON: JSON.stringify([otherNvidia, nemotron].map((id) => ({ id, tier: 'medium', enabled: true, probe: false }))),
      GEMROUTER_NVIDIA_PROBE_ENABLED: 'false', GEMROUTER_NVIDIA_RACE_HEDGE_DELAY_MS: '200', GEMROUTER_BACKEND_ORDER: 'gemini-api,nvidia',
      GEMROUTER_TTS_MAX_CONCURRENT: '1', GEMROUTER_TTS_MAX_QUEUED: '1', GEMROUTER_ECONOMY_GEMMA_APP_IDS: scoped.record.id,
      GEMROUTER_FREE_TIER_TEXT_MODELS: [premium, lite, gemma].join(','), GEMROUTER_TEXT_FALLBACK_MODELS: [premium, lite, gemma].join(','),
    },
  });
  t.after(async () => {
    releaseFirst();
    if (child.exitCode === null && child.signalCode === null) {
      const exited = once(child, 'exit');
      child.kill();
      await exited;
    }
    upstream.closeAllConnections();
    await new Promise<void>((resolve) => upstream.close(() => resolve()));
    await rm(dir, { force: true, recursive: true });
  });
  const address = await new Promise<string>((resolve, reject) => {
    let output = '';
    const timeout = setTimeout(() => reject(new Error('Fixture router startup timed out')), 15_000);
    child.stdout.on('data', (chunk) => {
      output = (output + chunk).slice(-4096);
      const url = output.match(/listening on (http:\/\/127\.0\.0\.1:\d+)/)?.[1];
      if (url) { clearTimeout(timeout); resolve(url); }
    });
    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr = (stderr + chunk).slice(-1024); });
    child.once('exit', () => { clearTimeout(timeout); reject(new Error(stderr)); });
  });
  function call(route: string, key?: string, body?: unknown) {
    return fetch(address + route, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'content-type': 'application/json', ...(key ? { authorization: 'Bearer ' + key } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
  }
  const key = scoped.rawKey;
  const models = (await (await call('/v1/models', key)).json()).data;
  for (const id of [liteSpeech, flashSpeech]) {
    assert.equal(models.find((row: { id: string }) => row.id === id)?.endpoint, '/v1/audio/speech');
  }
  assert.equal(models.some((row: { id: string }) => row.id === legacySpeech), false);
  assert.equal((await call('/tts', 'fixture-restricted-client', { input: 'denied' })).status, 403);
  assert.equal((await call('/tts', key, { model: legacySpeech, input: 'denied' })).status, 403);
  assert.equal((await call('/v1/chat/completions', key, { model: liteSpeech, messages: [{ role: 'user', content: 'hello' }] })).status, 400);
  const female = (await (await call('/tts/voices?gender=female', key)).json()).voices;
  assert.ok(female.length && female.every((entry: { gender: string }) => entry.gender === 'female'));
  assert.equal(calls.length, 0);

  const first = call('/v1/audio/speech', key, { model: 'tts-1', input: 'hold the first job', voice: 'im_nicola', response_format: 'wav' });
  await entered;
  const second = call('/tts', key, { input: 'second job', gender: 'male' });
  for (let attempt = 0; attempt < 30; attempt++) {
    const summary = await (await call('/admin/summary', operator)).json();
    if (summary.speech.queue.queued === 1) break;
    await sleep(20);
  }
  assert.equal((await call('/tts', key, { input: 'queue full' })).status, 429);
  releaseFirst();
  for (const promise of [first, second]) {
    const response = await promise;
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('x-gemrouter-backend-model'), liteSpeech);
    const audio = Buffer.from(await response.arrayBuffer());
    assert.equal(audio.toString('ascii', 0, 4), 'RIFF');
    assert.equal(audio.readUInt32LE(24), 24_000);
  }

  const fallback = await call('/tts', key, { model: liteSpeech, input: 'quota fallback' });
  assert.equal(fallback.status, 200);
  assert.equal(fallback.headers.get('x-gemrouter-backend-model'), flashSpeech);
  assert.equal(fallback.headers.get('x-gemrouter-fallback-reason'), 'gemini_api_rate_limited');
  assert.deepEqual(calls.splice(0), [liteSpeech, liteSpeech, liteSpeech, flashSpeech]);

  const cheap = await call('/chat/completions', key, { model: gemma, messages: [{ role: 'user', content: 'categorize this' }] });
  assert.equal(cheap.status, 200, await cheap.clone().text());
  assert.equal(cheap.headers.get('x-gemrouter-backend-model'), nemotron);
  assert.deepEqual(calls.splice(0), [gemma, lite, nemotron]);
  const normal = await call('/chat/completions', key, { model: premium, messages: [{ role: 'user', content: 'say hello' }] });
  assert.equal(normal.headers.get('x-gemrouter-backend-model'), premium);
  assert.deepEqual(calls, [premium]);
});
