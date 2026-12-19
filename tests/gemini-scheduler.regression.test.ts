import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';

import {
  buildGeminiModelAttemptPlan,
  buildGeminiGenerationBody,
  buildGeminiThinkingConfig,
  computeGeminiAttemptTimeoutMs,
  createGeminiApiClient,
  estimateGeminiAdmissionTokens,
  GEMINI_MAX_UPSTREAM_ATTEMPTS_PER_REQUEST,
  isGeminiModelHardTpmIneligible,
} from '../src/llm/providers/gemini-api/client.js';
import { GeminiApiProviderError } from '../src/llm/providers/gemini-api/errors.js';
import { LLMHedgeCancelled } from '../src/llm/errors.js';
import { DEFAULT_DIRECT_MODEL_IDS, DEFAULT_FREE_TIER_TEXT_MODEL_IDS, DEFAULT_TEXT_FALLBACK_MODEL_IDS } from '../src/lib/models.js';
import { GEMINI_API_TIER1_LIMITS } from '../src/llm/providers/gemini-api/rateLimits.js';
import type { GeminiApiProviderConfig } from '../src/llm/providers/gemini-api/types.js';

const workDirs: string[] = [];
after(() => {
  for (const dir of workDirs) rmSync(dir, { recursive: true, force: true });
});

function makeConfig(input?: {
  keyCount?: number;
  limits?: GeminiApiProviderConfig['limits'];
  fallbackModelIds?: string[];
}): GeminiApiProviderConfig {
  const dir = mkdtempSync(path.join(tmpdir(), 'gemrouter-scheduler-'));
  workDirs.push(dir);
  const models = Object.keys(input?.limits ?? {
    'gemma-4-31b-it': { rpm: 30, tpm: 16_000, rpd: 14_400 },
    'gemma-4-26b-a4b-it': { rpm: 30, tpm: 16_000, rpd: 14_400 },
    'gemini-3.1-flash-lite': { rpm: 15, tpm: 250_000, rpd: 500 },
  });
  const discoveryCachePath = path.join(dir, 'discovery.json');
  writeFileSync(discoveryCachePath, `${JSON.stringify({
    version: 1,
    updatedAt: new Date().toISOString(),
    lastError: null,
    models: models.map((id) => ({
      id,
      name: `models/${id}`,
      displayName: id,
      description: null,
      inputTokenLimit: null,
      outputTokenLimit: null,
      supportedGenerationMethods: ['generateContent'],
      source: 'local-ledger',
      discoveredAt: new Date().toISOString(),
    })),
  })}\n`);
  return {
    enabled: true,
    keys: Array.from({ length: input?.keyCount ?? 3 }, (_, index) => ({
      id: `account${index + 1}`,
      key: `key${index + 1}`,
      quotaGroup: `group${index + 1}`,
      tier: 'free',
      enabled: true,
      priority: 100,
      models,
    })),
    accountsPath: path.join(dir, 'accounts.json'),
    baseUrl: 'https://gemini.test.invalid',
    version: 'v1beta',
    defaultTier: 'free',
    defaultQuotaGroupMode: 'per-key',
    limits: input?.limits ?? {
      'gemma-4-31b-it': { rpm: 30, tpm: 16_000, rpd: 14_400 },
      'gemma-4-26b-a4b-it': { rpm: 30, tpm: 16_000, rpd: 14_400 },
      'gemini-3.1-flash-lite': { rpm: 15, tpm: 250_000, rpd: 500 },
    },
    groupLimits: {},
    ledgerPath: path.join(dir, 'ledger.json'),
    discoveryCachePath,
    discoveryRefreshMs: 60_000,
    accountModelsCachePath: path.join(dir, 'account-models.json'),
    accountModelsRefreshMs: 0,
    quotaCooldownMs: 60_000,
    rpdWindowMs: 86_400_000,
    rpmWindowMs: 60_000,
    tpmWindowMs: 60_000,
    countTokensPreflight: false,
    countFailed429AsUsage: false,
    timeoutMs: 75_000,
    streamTimeoutMs: 75_000,
    fallbackModelIds: input?.fallbackModelIds ?? models,
    strictModelIds: [],
  };
}

function modelFromUrl(value: URL | RequestInfo): string {
  return decodeURIComponent(String(value).match(/\/models\/([^:]+):generateContent/)?.[1] ?? '');
}

function okResponse(model: string, promptTokens = 100): Response {
  return Response.json({
    candidates: [{ content: { parts: [{ text: `ok:${model}` }] }, finishReason: 'STOP' }],
    usageMetadata: { promptTokenCount: promptTokens, candidatesTokenCount: 2, totalTokenCount: promptTokens + 2 },
  });
}

describe('Gemini request scheduler', () => {
  const trackPrimary = 'gemini-3.8-flash';
  const trackSession = 'eliza-polar:gemrouter:polar-track:' + 'b'.repeat(64);
  const trackModels = [trackPrimary, 'gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-3.5-flash',
    'gemini-3-flash-preview', 'gemini-3.1-flash-lite', 'gemma-4-31b-it'];
  const trackLimits = Object.fromEntries(trackModels.map((model) => [model, { rpm: 20, tpm: 25_000, rpd: 100 }]));
  const trackPrompt = [{ role: 'user' as const, content: 'signal' }];
  const limitResponse = (message: string) => Response.json({
    error: { code: 429, status: 'RESOURCE_EXHAUSTED', message },
  }, { status: 429 });

  it('keeps configured POLTrack fallback order after a lower-priority success and tries each model once', async (t) => {
    const client = createGeminiApiClient(makeConfig({ limits: trackLimits }));
    const winner = 'gemini-3-flash-preview';
    const calls: string[] = [];
    t.mock.method(globalThis, 'fetch', async (url: URL) => {
      const model = modelFromUrl(url);
      calls.push(model);
      return model === winner ? okResponse(model) : limitResponse('requests per minute exceeded');
    });
    await client.chat(trackPrompt, { model: winner, allowedModelIds: [winner] });
    calls.length = 0;
    const result = await client.chat(trackPrompt, { model: trackPrimary, sessionKey: trackSession, allowedModelIds: trackModels });
    assert.deepEqual(calls, trackModels.slice(0, trackModels.indexOf(winner) + 1));
    assert.equal(result.backendModel, winner);
    assert.equal(result.fallbackAttempts?.[0].statusCode, 429);
  });

  it('keeps Hydrogen first and Robotics last among authorized POLTrack fallbacks, even after a Robotics success', async (t) => {
    const hydrogen = 'gemini-4-hydrogen', robotics = 'gemini-robotics-er-2-preview', general = 'gemini-3.1-flash-lite';
    const models = [robotics, trackPrimary, general, hydrogen];
    const client = createGeminiApiClient(makeConfig({ keyCount: 1, fallbackModelIds: [hydrogen, trackPrimary, general, robotics], limits: Object.fromEntries(
      models.map((model) => [model, { rpm: 20, tpm: 25_000, rpd: 100 }])) }));
    const calls: string[] = [];
    t.mock.method(globalThis, 'fetch', async (url: URL) => {
      const model = modelFromUrl(url);
      calls.push(model);
      return model === robotics ? okResponse(model) : Response.json({ error: { status: 'UNAVAILABLE' } }, { status: 503 });
    });
    const direct = await client.chat(trackPrompt, { model: robotics, allowedModelIds: models });
    assert.equal(direct.backendModel, robotics);
    assert.deepEqual(calls, [robotics]);
    calls.length = 0;
    const fallback = await client.chat(trackPrompt, { model: trackPrimary, sessionKey: trackSession, allowedModelIds: models });
    assert.equal(fallback.backendModel, robotics);
    assert.deepEqual(calls, [trackPrimary, hydrogen, general, robotics]);
  });

  it('keeps the previous primary-key rotation for other sessions and a single authorized model', async (t) => {
    const sessions = [
      { sessionKey: trackSession.replace(':gemrouter:', ':openai:'), allowedModelIds: trackModels },
      { sessionKey: trackSession.replace('eliza-polar:', 'another-app:'), allowedModelIds: trackModels },
      { sessionKey: trackSession.replace('polar-track:', 'polar-trading:'), allowedModelIds: trackModels },
      { sessionKey: trackSession, allowedModelIds: [trackPrimary] },
    ];
    let count = 0;
    t.mock.method(globalThis, 'fetch', async (url: URL) => {
      assert.equal(modelFromUrl(url), trackPrimary);
      return ++count === 3 ? okResponse(trackPrimary) : limitResponse('requests per minute exceeded');
    });
    for (const options of sessions) {
      count = 0;
      const client = createGeminiApiClient(makeConfig({ limits: trackLimits }));
      const result = await client.chat(trackPrompt, { model: trackPrimary, ...options });
      assert.equal(result.backendModel, trackPrimary);
      assert.equal(count, 3);
    }
  });

  it('does not promote or contact a recently serving model when its actual daily quota is unavailable', async (t) => {
    const winner = 'gemini-3-flash-preview';
    const fallback = 'gemini-3.7-flash';
    const config = makeConfig({ keyCount: 1, limits: { ...trackLimits, [winner]: { rpm: 5, tpm: 25_000, rpd: 1 } } });
    const client = createGeminiApiClient(config);
    const calls: string[] = [];
    t.mock.method(globalThis, 'fetch', async (url: URL) => {
      const model = modelFromUrl(url);
      calls.push(model);
      return model === trackPrimary ? limitResponse('requests per minute exceeded') : okResponse(model);
    });
    await client.chat(trackPrompt, { model: winner, allowedModelIds: [winner] });
    calls.length = 0;
    const result = await client.chat(trackPrompt, { model: trackPrimary, sessionKey: trackSession, allowedModelIds: [trackPrimary, winner, fallback] });
    assert.deepEqual(calls, [trackPrimary, fallback]);
    assert.equal(result.backendModel, fallback);
  });

  it('preserves the upstream 429 and each cooldown source at the six-call POLTrack cap', async (t) => {
    const client = createGeminiApiClient(makeConfig({ keyCount: 1, limits: trackLimits }));
    const calls: string[] = [];
    t.mock.method(globalThis, 'fetch', async (url: URL) => {
      const model = modelFromUrl(url);
      calls.push(model);
      return limitResponse(model === trackPrimary ? 'requests per minute exceeded' : 'requests per day exceeded');
    });
    await assert.rejects(client.chat(trackPrompt, { model: trackPrimary, sessionKey: trackSession, allowedModelIds: trackModels }), (error: unknown) => {
      assert.ok(error instanceof GeminiApiProviderError);
      assert.equal(error.code, 'gemini_api_rate_limited');
      assert.equal(error.options.statusCode, 429);
      const attempts = error.options.fallbackAttempts!;
      assert.equal(attempts.at(-1)?.reason, 'local_request_attempt_budget_exhausted');
      assert.notEqual(attempts[0].availableAfterSource, attempts[1].availableAfterSource);
      return true;
    });
    assert.equal(calls.length, GEMINI_MAX_UPSTREAM_ATTEMPTS_PER_REQUEST);
    assert.equal(new Set(calls).size, calls.length);
  });

  it('continues to a working POLTrack fallback after timeout and overload and records both causes', async (t) => {
    const client = createGeminiApiClient(makeConfig({ keyCount: 1, limits: trackLimits }));
    const fallback = 'gemini-3.6-flash';
    const calls: string[] = [];
    t.mock.method(globalThis, 'fetch', async (url: URL) => {
      const model = modelFromUrl(url);
      calls.push(model);
      if (model === trackPrimary) throw new DOMException('deadline', 'TimeoutError');
      if (model === 'gemini-3.7-flash') return Response.json({
        error: { status: 'UNAVAILABLE', message: 'high demand' },
      }, { status: 503 });
      return okResponse(model);
    });
    const result = await client.chat(trackPrompt, { model: trackPrimary, sessionKey: trackSession, allowedModelIds: trackModels });
    assert.equal(result.backendModel, fallback);
    assert.deepEqual(calls, [trackPrimary, 'gemini-3.7-flash', fallback]);
    assert.deepEqual(result.fallbackAttempts?.map((a) => a.reason), ['gemini_api_timeout', 'gemini_api_high_demand']);
  });

  it('defaults to Helium and falls through Hydrogen to Flash in order on busy models', async (t) => {
    const order = ['gemini-4-helium', 'gemini-4-hydrogen', 'gemini-3.8-flash'] as const;
    const client = createGeminiApiClient(makeConfig({ keyCount: 1, fallbackModelIds: [...order],
      limits: Object.fromEntries(order.map(id => [id, GEMINI_API_TIER1_LIMITS[id]])),
    }));
    const calls: string[] = [];
    t.mock.method(globalThis, 'fetch', async (url: URL, init: RequestInit) => {
      const model = modelFromUrl(url);
      const config = JSON.parse(String(init.body)).generationConfig;
      assert.deepEqual(config.thinkingConfig, { includeThoughts: false, thinkingLevel: 'low' });
      assert.equal(config.temperature, undefined);
      calls.push(model);
      return model === order[2] ? okResponse(model)
        : Response.json({ error: { code: 503, status: 'UNAVAILABLE', message: 'high demand' } }, { status: 503 });
    });
    assert.equal(client.model, order[0]);
    const result = await client.chat([{ role: 'user', content: 'hello' }], {
      allowedModelIds: order.toReversed(), temperature: 0.3,
    });
    assert.equal(result.backendModel, order[2]);
    assert.deepEqual(calls, order);
    assert.deepEqual(result.fallbackAttempts?.map(a => a.model), order.slice(0, 2));
  });

  it('defaults Hydrogen to low thinking and uses provider sampling', () => {
    const body = buildGeminiGenerationBody([{ role: 'user', content: 'hello' }], {
      model: 'models/gemini-4-hydrogen', temperature: 0.2, maxTokens: 128,
    });
    assert.deepEqual(body.generationConfig, {
      maxOutputTokens: 128, thinkingConfig: { includeThoughts: false, thinkingLevel: 'low' },
    });
  });

  it('returns only visible Hydrogen text in chat and streaming responses', async () => {
    const model = 'gemini-4-hydrogen';
    const client = createGeminiApiClient(makeConfig({ limits: { [model]: GEMINI_API_TIER1_LIMITS[model] } }));
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => Response.json({
      candidates: [{ content: { parts: [
        { thought: true, text: 'private thought' },
        { text: '<thinking>hidden</thinking>OK', thoughtSignature: 'opaque' },
      ] }, finishReason: 'STOP' }],
    });
    try {
      const messages = [{ role: 'user' as const, content: 'hello' }];
      assert.equal((await client.chat(messages, { model })).content, 'OK');
      const chunks = [];
      for await (const chunk of client.streamChat!(messages, { model })) chunks.push(chunk);
      assert.deepEqual(chunks, [{ content: 'OK' }]);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('downgrades a busy Hydrogen request to Flash 3.8 with compatible thinking', async () => {
    const primary = 'gemini-4-hydrogen';
    const fallback = 'gemini-3.8-flash';
    for (const order of [DEFAULT_DIRECT_MODEL_IDS, DEFAULT_FREE_TIER_TEXT_MODEL_IDS, DEFAULT_TEXT_FALLBACK_MODEL_IDS]) {
      assert.deepEqual(order.slice(0, 3), ['gemini-4-helium', primary, fallback]);
    }
    const client = createGeminiApiClient(makeConfig({ keyCount: 1, fallbackModelIds: [primary, fallback], limits: {
      [primary]: GEMINI_API_TIER1_LIMITS[primary],
      [fallback]: GEMINI_API_TIER1_LIMITS[fallback],
    } }));
    const calls: Array<{ model: string; level: string }> = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      const model = modelFromUrl(url);
      const { thinkingConfig } = JSON.parse(String(init?.body)).generationConfig;
      calls.push({ model, level: thinkingConfig.thinkingLevel });
      return model === primary
        ? Response.json({ error: { code: 503, status: 'UNAVAILABLE', message: 'high demand' } }, { status: 503 })
        : okResponse(model);
    };
    try {
      assert.equal(client.model, primary);
      const response = await client.chat([{ role: 'user', content: 'hello' }], {
        allowedModelIds: [fallback, primary], thinking: { thinkingLevel: 'xhigh' },
      });
      assert.equal(response.backendModel, fallback);
      assert.deepEqual(calls, [{ model: primary, level: 'xhigh' }, { model: fallback, level: 'high' }]);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('promotes unsupported minimal thinking to low for Gemini 3.7/3.8 Flash', () => {
    assert.deepEqual(
      buildGeminiThinkingConfig('gemini-3.8-flash', { thinking: { thinkingLevel: 'minimal' } }),
      { includeThoughts: false, thinkingLevel: 'low' },
    );
    assert.deepEqual(
      buildGeminiThinkingConfig('gemini-3.7-flash', { thinking: { thinkingLevel: 'minimal' } }),
      { includeThoughts: false, thinkingLevel: 'low' },
    );
    assert.deepEqual(
      buildGeminiThinkingConfig('gemini-3.7-flash', { thinking: { thinkingLevel: 'high' } }),
      { includeThoughts: false, thinkingLevel: 'high' },
    );
    assert.deepEqual(
      buildGeminiThinkingConfig('gemini-3.6-flash', { thinking: { thinkingLevel: 'minimal' } }),
      { includeThoughts: false, thinkingLevel: 'minimal' },
    );
    assert.deepEqual(
      buildGeminiThinkingConfig('gemini-3.5-flash', { thinking: { thinkingLevel: 'high', thinkingBudget: 0 } }),
      { includeThoughts: false, thinkingLevel: 'high' },
    );
  });

  it('omits the sampling temperature rejected by Gemini 3.8 Flash', () => {
    const body = buildGeminiGenerationBody(
      [{ role: 'user', content: 'hello' }],
      {
        model: 'gemini-3.8-flash',
        temperature: 0.4,
        maxTokens: 64,
        thinking: { thinkingLevel: 'minimal' },
      },
    );
    assert.deepEqual(body.generationConfig, {
      maxOutputTokens: 64,
      thinkingConfig: { includeThoughts: false, thinkingLevel: 'low' },
    });
  });

  it('omits temperature for the redirected 3.7 alias and preserves supported 3.6 sampling', () => {
    const messages = [{ role: 'user' as const, content: 'hello' }];
    const alias = buildGeminiGenerationBody(messages, { model: 'gemini-3.7-flash', temperature: 0.4 });
    assert.equal((alias.generationConfig as Record<string, unknown>).temperature, undefined);
    const older = buildGeminiGenerationBody(messages, { model: 'gemini-3.6-flash', temperature: 0.4 });
    assert.equal((older.generationConfig as Record<string, unknown>).temperature, 0.4);
  });

  it('uses the entire configured order for every allowed subset, independent of grant order or model family', () => {
    const order = ['gemini-4-helium', 'gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash',
      'gemini-3.5-flash', 'gemini-3-flash-preview', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite',
      'gemma-4-31b-it', 'gemma-4-26b-a4b-it', 'gemini-robotics-er-2-preview'];
    for (const defaults of [DEFAULT_DIRECT_MODEL_IDS, DEFAULT_FREE_TIER_TEXT_MODEL_IDS, DEFAULT_TEXT_FALLBACK_MODEL_IDS])
      assert.deepEqual(defaults, order);
    const allowed = ['nvidia-auto', 'gemini-embedding-2', 'gemini-decision-1', 'gemini-2.5-flash', ...order.toReversed()];
    for (const requestedModelId of order)
      assert.deepEqual(buildGeminiModelAttemptPlan({ requestedModelId, allowedModelIds: allowed }),
        [requestedModelId, ...order.filter(id => id !== requestedModelId)]);
    const [, hydrogen, flash] = order, lite = order[7], gemma = order[9], robotics = order[11];
    assert.deepEqual(buildGeminiModelAttemptPlan({ requestedModelId: flash, allowedModelIds: [lite, flash, gemma],
      preferredFallbackModelIds: [hydrogen, flash, gemma, lite, robotics] }), [flash, gemma, lite]);
    assert.deepEqual(buildGeminiModelAttemptPlan({ requestedModelId: flash, allowedModelIds: allowed,
      preferredFallbackModelIds: [lite, 'nvidia-auto', 'gemini-embedding-2', 'gemini-decision-1', lite, 'gemini-2.5-flash', flash] }), [flash, lite]);
  });

  it('keeps Live, native audio and Decision models out of chat even with broad grants', () => {
    for (const requestedModelId of ['gemini-4-live', 'gemini-3.8-live', 'gemini-2.5-flash-native-audio-latest', 'gemini-decision-2']) {
      const allowedModelIds = [requestedModelId, 'gemini-4-helium'];
      const input = { requestedModelId, allowedModelIds };
      assert.deepEqual(buildGeminiModelAttemptPlan(input), []);
      assert.deepEqual(buildGeminiModelAttemptPlan({ ...input, strictModelIds: [requestedModelId] }), []);
      assert.deepEqual(buildGeminiModelAttemptPlan({ ...input, pureImageRequest: true }), []);
    }
  });

  it('respects both strict models and the per-request allowlist', () => {
    assert.deepEqual(
      buildGeminiModelAttemptPlan({
        requestedModelId: 'gemini-3.6-flash',
        allowedModelIds: ['gemini-3.6-flash', 'gemini-3.5-flash'],
        strictModelIds: ['gemini-3.6-flash'],
      }),
      ['gemini-3.6-flash'],
    );
    assert.deepEqual(
      buildGeminiModelAttemptPlan({
        requestedModelId: 'gemini-3.6-flash',
        allowedModelIds: ['gemini-3.1-flash-lite'],
        strictModelIds: ['gemini-3.6-flash'],
      }),
      [],
    );
  });

  it('time-slices early attempts so fallbacks retain deadline budget', () => {
    assert.equal(computeGeminiAttemptTimeoutMs({
      providerTimeoutMs: 120_000,
      deadline: 75_000,
      remainingModels: 4,
      now: 0,
    }), 15_000);
    assert.equal(computeGeminiAttemptTimeoutMs({
      providerTimeoutMs: 120_000,
      deadline: 50_000,
      remainingModels: 1,
      now: 0,
    }), 15_000);
    assert.equal(computeGeminiAttemptTimeoutMs({
      providerTimeoutMs: 120_000,
      deadline: 40_000,
      remainingModels: 0,
      now: 0,
    }), 40_000);
  });

  it('gives primary Helium and Hydrogen more time and reserves at least half the deadline for downgrades', () => {
    const input = { attemptModel: 'gemini-4-hydrogen', providerTimeoutMs: 120_000, remainingModels: 4, now: 0 };
    assert.equal(computeGeminiAttemptTimeoutMs({ ...input, deadline: 75_000 }), 37_500);
    assert.equal(computeGeminiAttemptTimeoutMs({ ...input, deadline: 75_000, attemptModel: 'gemini-4-helium' }), 37_500);
    assert.equal(computeGeminiAttemptTimeoutMs({ ...input, deadline: 120_000 }), 45_000);
    assert.equal(computeGeminiAttemptTimeoutMs({ ...input, deadline: 30_000 }), 15_000);
    assert.equal(computeGeminiAttemptTimeoutMs({ ...input, deadline: 75_000, providerTimeoutMs: 12_000 }), 12_000);
    assert.equal(computeGeminiAttemptTimeoutMs({ ...input, deadline: 75_000, attemptModel: 'gemini-3.8-flash' }), 15_000);
  });

  it('treats a request larger than every account TPM as locally ineligible', () => {
    const config = makeConfig();
    assert.equal(isGeminiModelHardTpmIneligible(config, 'gemma-4-31b-it', 16_001), true);
    assert.equal(isGeminiModelHardTpmIneligible(config, 'gemma-4-31b-it', 16_000), false);
    assert.ok(estimateGeminiAdmissionTokens([{ role: 'user', content: 'x'.repeat(60_000) }]) > 16_000);
  });

  it('does not sweep accounts after a 5xx; it moves to the next configured fallback', async () => {
    const config = makeConfig();
    const client = createGeminiApiClient(config);
    const calls: string[] = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (url) => {
      const model = modelFromUrl(url);
      calls.push(model);
      if (model === 'gemma-4-31b-it') {
        return Response.json({ error: { code: 500, status: 'INTERNAL', message: 'internal failure' } }, { status: 500 });
      }
      return okResponse(model);
    };
    try {
      const response = await client.chat([{ role: 'user', content: 'short' }], {
        model: 'gemma-4-31b-it',
        allowedModelIds: ['gemma-4-31b-it', 'gemma-4-26b-a4b-it'],
      });
      assert.equal(response.backendModel, 'gemma-4-26b-a4b-it');
      assert.deepEqual(calls, ['gemma-4-31b-it', 'gemma-4-26b-a4b-it']);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('reports locally unavailable accounts as skips, never as synthetic upstream 429s', async () => {
    const config = makeConfig({
      keyCount: 2,
      limits: {
        'gemma-4-31b-it': { rpm: 0, tpm: 16_000, rpd: 14_400 },
        'gemini-3.1-flash-lite': { rpm: 15, tpm: 250_000, rpd: 500 },
      },
    });
    const client = createGeminiApiClient(config);
    const calls: string[] = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (url) => {
      const model = modelFromUrl(url);
      calls.push(model);
      return okResponse(model);
    };
    try {
      const response = await client.chat([{ role: 'user', content: 'short' }], {
        model: 'gemma-4-31b-it',
        allowedModelIds: ['gemma-4-31b-it', 'gemini-3.1-flash-lite'],
      });
      assert.deepEqual(calls, ['gemini-3.1-flash-lite']);
      const localSkips = response.fallbackAttempts?.filter((attempt) => attempt.reason === 'local_rpm_limit_zero') ?? [];
      assert.equal(localSkips.length, 1);
      assert.equal(localSkips[0]?.keyId, null);
      assert.equal(localSkips.every((attempt) => attempt.statusCode === null), true);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('waits for a near local RPM slot before downgrading the requested model', async () => {
    const config = makeConfig({
      keyCount: 1,
      limits: {
        'gemma-4-31b-it': { rpm: 1, tpm: 16_000, rpd: 14_400 },
        'gemini-3.1-flash-lite': { rpm: 15, tpm: 250_000, rpd: 500 },
      },
    });
    config.rpmWindowMs = 500;
    const client = createGeminiApiClient(config);
    const calls: string[] = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (url) => {
      const model = modelFromUrl(url);
      calls.push(model);
      return okResponse(model);
    };
    try {
      const options = {
        model: 'gemma-4-31b-it',
        allowedModelIds: ['gemma-4-31b-it', 'gemini-3.1-flash-lite'],
      };
      await client.chat([{ role: 'user', content: 'first' }], options);
      const started = Date.now();
      const response = await client.chat([{ role: 'user', content: 'second' }], options);
      assert.equal(response.backendModel, 'gemma-4-31b-it');
      assert.deepEqual(calls, ['gemma-4-31b-it', 'gemma-4-31b-it']);
      assert.ok(Date.now() - started >= 650, 'the scheduler should absorb short local pressure');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('rotates the exact model, then preserves breadth across fallback models', async () => {
    const models = {
      'gemini-3.6-flash': { rpm: 100, tpm: 250_000, rpd: 1_000 },
      'gemini-3.5-flash': { rpm: 100, tpm: 250_000, rpd: 1_000 },
      'gemini-3-flash-preview': { rpm: 100, tpm: 250_000, rpd: 1_000 },
      'gemini-3.5-flash-lite': { rpm: 100, tpm: 250_000, rpd: 1_000 },
    };
    const config = makeConfig({ keyCount: 10, limits: models });
    const client = createGeminiApiClient(config);
    const calls: string[] = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (url) => {
      calls.push(modelFromUrl(url));
      return Response.json({
        error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'quota exhausted' },
      }, { status: 429 });
    };
    try {
      await assert.rejects(
        client.chat([{ role: 'user', content: 'short' }], {
          model: 'gemini-3.6-flash',
          allowedModelIds: Object.keys(models),
        }),
        (error: unknown) => {
          assert.ok(error instanceof GeminiApiProviderError);
          assert.equal(calls.length, GEMINI_MAX_UPSTREAM_ATTEMPTS_PER_REQUEST);
          assert.equal(calls.filter((model) => model === 'gemini-3.6-flash').length, 3);
          assert.equal(calls.filter((model) => model === 'gemini-3.5-flash').length, 1);
          assert.equal(calls.filter((model) => model === 'gemini-3-flash-preview').length, 1);
          assert.equal(calls.filter((model) => model === 'gemini-3.5-flash-lite').length, 1);
          return true;
        },
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('skips oversized Gemma locally without poisoning a later short request', async () => {
    const config = makeConfig();
    const client = createGeminiApiClient(config);
    const calls: string[] = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (url) => {
      const model = modelFromUrl(url);
      calls.push(model);
      return okResponse(model);
    };
    try {
      const longResponse = await client.chat([{ role: 'user', content: 'x'.repeat(60_000) }], {
        model: 'gemma-4-31b-it',
        allowedModelIds: ['gemma-4-31b-it', 'gemini-3.1-flash-lite'],
      });
      assert.equal(longResponse.backendModel, 'gemini-3.1-flash-lite');
      assert.deepEqual(calls, ['gemini-3.1-flash-lite']);
      assert.equal(
        longResponse.fallbackAttempts?.every((attempt) => (
          attempt.reason !== 'local_tpm_request_exceeds_model_limit' || attempt.statusCode === null
        )),
        true,
      );

      const shortResponse = await client.chat([{ role: 'user', content: 'short' }], {
        model: 'gemma-4-31b-it',
        allowedModelIds: ['gemma-4-31b-it', 'gemini-3.1-flash-lite'],
      });
      assert.equal(shortResponse.backendModel, 'gemma-4-31b-it');
      assert.deepEqual(calls, ['gemini-3.1-flash-lite', 'gemma-4-31b-it']);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('keeps a dispatched hedge loser in quota without recording an upstream failure', async () => {
    const config = makeConfig({ keyCount: 1 });
    const client = createGeminiApiClient(config);
    const controller = new AbortController();
    let notifyStarted!: () => void;
    const started = new Promise<void>((resolve) => { notifyStarted = resolve; });
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (_url, init) => {
      const signal = init?.signal;
      notifyStarted();
      return await new Promise<Response>((_resolve, reject) => {
        if (signal?.aborted) {
          reject(signal.reason);
          return;
        }
        signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
      });
    };
    try {
      const pending = client.chat([{ role: 'user', content: 'short' }], {
        model: 'gemma-4-31b-it',
        allowedModelIds: ['gemma-4-31b-it'],
        signal: controller.signal,
      });
      await started;
      controller.abort(new LLMHedgeCancelled());
      await assert.rejects(pending, (error: unknown) => error instanceof LLMHedgeCancelled);

      const diagnostics = client.getDiagnostics?.() ?? {};
      assert.equal(diagnostics.lastFailureAt, null);
      const quotaGroups = diagnostics.quotaGroups as Array<{
        models: Array<{ model: string; rpm: { used: number }; lastFailureAt: string | null }>;
      }>;
      const modelState = quotaGroups[0]?.models.find((entry) => entry.model === 'gemma-4-31b-it');
      assert.equal(modelState?.rpm.used, 1);
      assert.equal(modelState?.lastFailureAt, null);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
