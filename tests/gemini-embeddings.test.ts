import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, afterEach, describe, it } from 'node:test';

import { loadConfig } from '../src/config.js';
import { GeminiAccountModelCatalog } from '../src/llm/providers/gemini-api/accountCatalog.js';
import { createGeminiApiClient } from '../src/llm/providers/gemini-api/client.js';
import { GEMINI_API_TIER1_LIMITS } from '../src/llm/providers/gemini-api/rateLimits.js';

const originalFetch = globalThis.fetch;
const directories: string[] = [];

afterEach(() => {
  globalThis.fetch = originalFetch;
});

after(() => {
  for (const dir of directories) rmSync(dir, { recursive: true, force: true });
});

function fixtureConfig() {
  const dir = mkdtempSync(path.join(tmpdir(), 'gemrouter-embed-test-'));
  directories.push(dir);
  return loadConfig({
    GEMROUTER_ROOT_DIR: dir,
    GEMROUTER_ADMIN_TOKEN: 'fixture-admin',
    GEMROUTER_BOOTSTRAP_API_KEY: 'fixture-client',
    GEMROUTER_GEMINI_API_KEYS_JSON: JSON.stringify([
      { id: 'acc1', key: 'fixture-key-1', quotaGroup: 'acc1', priority: 100 },
      { id: 'acc2', key: 'fixture-key-2', quotaGroup: 'acc2', priority: 50 },
    ]),
  });
}

describe('Google free-tier embeddings & new catalog models', () => {
  it('registers curated limits for embeddings and robotics-er-2-preview', () => {
    assert.deepEqual(GEMINI_API_TIER1_LIMITS['gemini-embedding-2'], { rpm: 100, tpm: 30_000, rpd: 1_000 });
    assert.deepEqual(GEMINI_API_TIER1_LIMITS['gemini-embedding-001'], { rpm: 100, tpm: 30_000, rpd: 1_000 });
    assert.deepEqual(GEMINI_API_TIER1_LIMITS['gemini-robotics-er-2-preview'], { rpm: 5, tpm: 250_000, rpd: 20 });

    const cfg = fixtureConfig();
    assert.equal(cfg.freeTierPolicy.textModelIds.includes('gemini-robotics-er-2-preview'), true);
    assert.equal(cfg.freeTierPolicy.embeddingModelIds.includes('gemini-embedding-2'), true);
    assert.equal(cfg.freeTierPolicy.embeddingModelIds.includes('gemini-embedding-001'), true);
    assert.equal(cfg.modelIds.includes('gemini-embedding-2'), true);
    assert.equal(cfg.modelIds.includes('gemini-embedding-001'), true);
  });

  it('retains embedContent models in GeminiAccountModelCatalog', async () => {
    const cfg = fixtureConfig();
    globalThis.fetch = async () => Response.json({
      models: [
        { name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/gemini-embedding-2', supportedGenerationMethods: ['embedContent', 'asyncBatchEmbedContent'] },
        { name: 'models/gemini-embedding-001', supportedGenerationMethods: ['embedContent'] },
      ],
    });
    const catalog = new GeminiAccountModelCatalog(cfg.geminiApi);
    await catalog.refresh();
    assert.equal(catalog.allows('acc1', 'gemini-embedding-2'), true);
    assert.equal(catalog.allows('acc1', 'gemini-embedding-001'), true);
    assert.equal(catalog.allows('acc1', 'gemini-3.8-flash'), true);
  });

  it('embeds single and batch inputs, handles key failover, and meters RPD', async () => {
    const cfg = fixtureConfig();
    const client = createGeminiApiClient(cfg.geminiApi);
    let calls = 0;
    globalThis.fetch = async (url, init) => {
      calls += 1;
      const target = String(url);
      if (target.includes('fixture-key-1')) {
        return Response.json({
          error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'rate limit exceeded per minute' },
        }, { status: 429 });
      }
      const body = JSON.parse(String(init?.body));
      if (target.includes(':batchEmbedContents')) {
        assert.equal(body.requests.length, 2);
        return Response.json({ embeddings: [{ values: [0.1, 0.2] }, { values: [0.3, 0.4] }] });
      }
      assert.equal(body.outputDimensionality, 768);
      return Response.json({ embedding: { values: [0.5, 0.6] } });
    };

    const single = await client.embed('gemini-embedding-2', ['hello'], { dimensions: 768 });
    assert.deepEqual(single.embeddings, [[0.5, 0.6]]);
    assert.equal(single.keyId, 'acc2');
    assert.equal(calls, 2);

    const batch = await client.embed('gemini-embedding-001', ['first', 'second']);
    assert.deepEqual(batch.embeddings, [[0.1, 0.2], [0.3, 0.4]]);
    assert.equal(batch.keyId, 'acc2');
  });
});
