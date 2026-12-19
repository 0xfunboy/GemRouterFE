import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { coerceCompatibilityState, type ApiSurface } from './lib/compatibility.js';
import { SPEECH_MODELS } from './lib/speech.js';
import {
  buildFreeTierModelIds,
  buildPublicModelIds,
  DEFAULT_DIRECT_MODEL_IDS,
  DEFAULT_FREE_TIER_AUDIO_MODEL_IDS,
  DEFAULT_FREE_TIER_EMBEDDING_MODEL_IDS,
  DEFAULT_FREE_TIER_TEXT_MODEL_IDS,
  DEFAULT_TEXT_FALLBACK_MODEL_IDS,
  filterRetiredGeminiModelIds,
  isGeminiLiveModelId,
  isGeminiNativeAudioModelId,
  isRetiredGeminiModelId,
} from './lib/models.js';
import type { LLMBackendId, ModelTier } from './llm/types.js';
import { GEMINI_API_TIER1_LIMITS } from './llm/providers/gemini-api/rateLimits.js';
import { GEMINI_DECISION_MODELS } from './llm/providers/gemini-api/decisions.js';
import type { GeminiApiKeyConfig, GeminiApiProviderConfig, GeminiApiRateLimit } from './llm/providers/gemini-api/types.js';
import type { NvidiaModelConfig, NvidiaProviderConfig } from './llm/providers/nvidia/types.js';
import type { OllamaRouterConfig } from './llm/providers/ollama/client.js';
import type { OllamaLocalConfig } from './llm/providers/ollama-local/client.js';
import type { AgnesConfig } from './llm/providers/agnes/client.js';
import { readCodexConfig, type CodexConfig } from './codex/config.js';

export interface BootstrapAppConfig {
  name: string;
  apiKey: string;
  modelAccess: 'all' | 'custom';
  allowedOrigins: string[];
  allowedModels: string[];
  sessionNamespace: string;
  rateLimitPerMinute: number;
  maxConcurrency: number;
  concurrencyWaitMs: number;
}

export interface DashboardAdminUser {
  username: string;
  password: string;
}

export interface RuntimeConfig {
  codex: CodexConfig;
  host: string;
  port: number;
  rootDir: string;
  dataDir: string;
  dashboardEnabled: boolean;
  adminToken: string;
  adminSessionTtlMs: number;
  dashboardAdminUsers: DashboardAdminUser[];
  bootstrapApp: BootstrapAppConfig;
  compatibility: {
    settingsStorePath: string;
    defaultSurface: ApiSurface;
    enabledSurfaces: ApiSurface[];
  };
  geminiApi: GeminiApiProviderConfig;
  nvidia: NvidiaProviderConfig;
  ollama: OllamaRouterConfig;
  ollamaLocal: OllamaLocalConfig;
  agnes: AgnesConfig;
  economyGemmaAppIds: string[];
  speech: { modelIds: string[]; maxConcurrent: number; maxQueued: number; timeoutMs: number; encoder: string };
  llmRouting: {
    backendOrder: LLMBackendId[];
    /** Hard ceiling for the whole request across all backends/fallbacks. */
    requestDeadlineMs: number;
    /** Gemini model substituted when a NVIDIA-only request falls back to gemini-api. */
    nvidiaFallbackModel?: string;
  };
  modelIds: string[];
  freeTierPolicy: {
    enabled: boolean;
    pricingUrl: string;
    refreshMs: number;
    parseModel: string;
    storePath: string;
    textModelIds: string[];
    audioModelIds: string[];
    embeddingModelIds: string[];
    fallbackModelIds: string[];
    allModelIds: string[];
  };
  generation: {
    includeThoughts: boolean;
    stripReasoning: boolean;
    thinkingBudget?: number;
    thinkingLevel?: 'minimal' | 'low' | 'medium' | 'high' | 'xhigh';
  };
  outboundProxy: {
    enabled: boolean;
    strategy: 'round-robin' | 'random';
    urls: string[];
    bypassHosts: string[];
    storePath: string;
  };
  auditLogPath: string;
  appsStorePath: string;
  interactionsStorePath: string;
  publicBaseUrl?: string;
}

function pick(env: Record<string, string | undefined>, ...keys: string[]): string | undefined {
  for (const key of keys) {
    const value = env[key];
    if (value && value.trim()) return value.trim();
  }
  return undefined;
}

function readBoolean(env: Record<string, string | undefined>, fallback: boolean, ...keys: string[]): boolean {
  const value = pick(env, ...keys);
  if (value === undefined) return fallback;
  return ['1', 'true', 'yes', 'on'].includes(value.toLowerCase());
}

function readNumber(env: Record<string, string | undefined>, fallback: number, ...keys: string[]): number {
  const value = Number(pick(env, ...keys));
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

function readList(env: Record<string, string | undefined>, fallback: string[], ...keys: string[]): string[] {
  const value = pick(env, ...keys);
  if (!value) return fallback;
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function intersectOrFallback(values: string[], allowed: string[], fallback: string[]): string[] {
  const allowedSet = new Set(allowed.map((value) => value.trim().toLowerCase()).filter(Boolean));
  const filtered = values.map((value) => value.trim().toLowerCase()).filter((value) => allowedSet.has(value));
  return filtered.length > 0 ? [...new Set(filtered)] : fallback;
}

function readJsonValue<T>(env: Record<string, string | undefined>, fallback: T, ...keys: string[]): T {
  const value = pick(env, ...keys);
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function readDashboardUsers(
  env: Record<string, string | undefined>,
  fallback: DashboardAdminUser[],
  ...keys: string[]
): DashboardAdminUser[] {
  const value = pick(env, ...keys);
  if (!value) return fallback;

  return value
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .flatMap((entry) => {
      const separator = entry.indexOf(':');
      if (separator <= 0) return [];
      const username = entry.slice(0, separator).trim();
      const password = entry.slice(separator + 1).trim();
      if (!username || !password) return [];
      return [{ username, password }];
    });
}

function normalizeBackendId(value: string): LLMBackendId | null {
  const normalized = value.trim().toLowerCase();
  if (normalized === 'ollama') return 'ollama';
  if (normalized === 'gemini-api' || normalized === 'gemini' || normalized === 'ai-studio') return 'gemini-api';
  if (normalized === 'nvidia' || normalized === 'nvidia-api' || normalized === 'nim') return 'nvidia';
  if (normalized === 'codex') return 'codex';
  return null;
}

const DEFAULT_NVIDIA_MODELS: NvidiaModelConfig[] = [
  { id: 'nvidia/nemotron-3-ultra-550b-a55b', tier: 'large', enabled: true, probe: true },
  { id: 'minimaxai/minimax-m3.1-flash', tier: 'large', enabled: true, probe: true, aliases: ['minimax-m3.1-flash'] },
  { id: 'mistralai/mistral-large-4-1t-a52b', tier: 'large', enabled: true, probe: true, aliases: ['mistral-large-4'] },
  { id: 'nvidia/nemotron-3.5-super-vl-120b-a12b', tier: 'medium', enabled: true, probe: true },
  { id: 'nvidia/nemotron-3.5-lightning-30b-a3b', tier: 'medium', enabled: true, probe: true },
  { id: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning', tier: 'medium', enabled: true, probe: true },
  { id: 'stepfun-ai/step-5-preview', tier: 'medium', enabled: true, probe: true },
  { id: 'nvidia/nemotron-3.5-bolt-e4b', tier: 'small', enabled: true, probe: true },
  { id: 'poolside/laguna-xs-2.1', tier: 'small', enabled: true, probe: true },
];

function readNvidiaModels(env: Record<string, string | undefined>, modelsPath: string): NvidiaModelConfig[] {
  let parsed: unknown = null;
  if (existsSync(modelsPath)) {
    try {
      parsed = JSON.parse(readFileSync(modelsPath, 'utf8'));
    } catch {
      parsed = null;
    }
  }
  const envModels = readJsonValue<unknown>(env, null, 'GEMROUTER_NVIDIA_MODELS_JSON');
  const source = Array.isArray(envModels) && envModels.length > 0 ? envModels : parsed;
  if (!Array.isArray(source) || source.length === 0) return DEFAULT_NVIDIA_MODELS;
  return source.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') return [];
    const record = entry as Record<string, unknown>;
    const id = String(record.id ?? '').trim().toLowerCase();
    if (!id) return [];
    const tierValue = String(record.tier ?? 'medium').trim().toLowerCase();
    const tier: ModelTier = tierValue === 'small' || tierValue === 'large' ? tierValue : 'medium';
    return [{
      id,
      tier,
      enabled: record.enabled !== false,
      probe: record.probe !== false,
      aliases: Array.isArray(record.aliases)
        ? record.aliases.map((alias) => String(alias).trim().toLowerCase()).filter(Boolean)
        : undefined,
    }];
  });
}

function readOllamaInventoryModelIds(inventoryPath: string, excludeCloudModels: boolean): string[] {
  if (!existsSync(inventoryPath)) return [];
  try {
    const parsed = JSON.parse(readFileSync(inventoryPath, 'utf8')) as unknown;
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.flatMap((endpoint) => {
      if (!endpoint || typeof endpoint !== 'object') return [];
      const models = (endpoint as Record<string, unknown>).models;
      if (!Array.isArray(models)) return [];
      return models.flatMap((model) => {
        if (!model || typeof model !== 'object') return [];
        const name = String((model as Record<string, unknown>).name ?? '').trim();
        if (!name) return [];
        if (excludeCloudModels && /(:cloud|-cloud)(?:$|[^a-z0-9])/i.test(name)) return [];
        return [name.toLowerCase()];
      });
    }))];
  } catch {
    return [];
  }
}

function readGeminiApiLimits(
  env: Record<string, string | undefined>,
): Record<string, GeminiApiRateLimit> {
  const pathValue = pick(env, 'GEMROUTER_GEMINI_API_LIMITS_PATH');
  let fileLimits: Record<string, GeminiApiRateLimit> = {};
  if (pathValue && existsSync(pathValue)) {
    try {
      fileLimits = JSON.parse(readFileSync(pathValue, 'utf8')) as Record<string, GeminiApiRateLimit>;
    } catch {
      fileLimits = {};
    }
  }
  const envLimits = readJsonValue<Record<string, GeminiApiRateLimit>>(env, {}, 'GEMROUTER_GEMINI_API_LIMITS_JSON');
  return Object.fromEntries(Object.entries({
    ...GEMINI_API_TIER1_LIMITS,
    ...fileLimits,
    ...envLimits,
  }).filter(([modelId]) => !isRetiredGeminiModelId(modelId)));
}

function readGeminiApiGroupLimits(
  env: Record<string, string | undefined>,
  accounts: Array<Partial<Omit<GeminiApiKeyConfig, 'key'>> & { keyEnv?: string; limits?: Record<string, GeminiApiRateLimit> }>,
): Record<string, Record<string, GeminiApiRateLimit>> {
  const result: Record<string, Record<string, GeminiApiRateLimit>> = {};
  // Per-group overrides from accounts file (quotaGroup → model → rateLimit)
  for (const account of accounts) {
    const group = account.quotaGroup ?? account.id;
    if (group && account.limits && typeof account.limits === 'object') {
      result[String(group)] = Object.fromEntries(
        Object.entries(account.limits).filter(([modelId]) => !isRetiredGeminiModelId(modelId)),
      );
    }
  }
  // Env override: GEMROUTER_GEMINI_API_GROUP_LIMITS_JSON = { "quotaGroup": { "model": { rpm, tpm, rpd } } }
  const envGroupLimits = readJsonValue<Record<string, Record<string, GeminiApiRateLimit>>>(env, {}, 'GEMROUTER_GEMINI_API_GROUP_LIMITS_JSON');
  for (const [group, limits] of Object.entries(envGroupLimits)) {
    result[group] = Object.fromEntries(Object.entries({ ...(result[group] ?? {}), ...limits })
      .filter(([modelId]) => !isRetiredGeminiModelId(modelId)));
  }
  return result;
}

function readGeminiAccountMetadata(
  env: Record<string, string | undefined>,
): Array<Partial<GeminiApiKeyConfig> & { keyEnv?: string }> {
  const pathValue = pick(env, 'GEMROUTER_GEMINI_API_ACCOUNTS_PATH');
  let fileAccounts: Array<Partial<GeminiApiKeyConfig> & { keyEnv?: string }> = [];
  if (pathValue && existsSync(pathValue)) {
    try {
      const parsed = JSON.parse(readFileSync(pathValue, 'utf8')) as unknown;
      fileAccounts = Array.isArray(parsed) ? parsed as typeof fileAccounts : [];
    } catch {
      fileAccounts = [];
    }
  }
  const envAccounts = readJsonValue<typeof fileAccounts>(env, [], 'GEMROUTER_GEMINI_API_ACCOUNTS_JSON');
  return envAccounts.length > 0 ? envAccounts : fileAccounts;
}

function readGeminiApiKeys(
  env: Record<string, string | undefined>,
  defaultTier: string,
  defaultQuotaGroupMode: 'per-key' | 'shared',
): GeminiApiKeyConfig[] {
  const advanced = readJsonValue<Array<Partial<GeminiApiKeyConfig>> | null>(env, null, 'GEMROUTER_GEMINI_API_KEYS_JSON');
  if (Array.isArray(advanced) && advanced.length > 0) {
    return advanced.flatMap((entry, index) => {
      const key = typeof entry.key === 'string' ? entry.key.trim() : '';
      if (!key) return [];
      const id = String(entry.id ?? `key-${index + 1}`).trim();
      return [{
        id,
        key,
        owner: entry.owner,
        projectId: entry.projectId,
        note: entry.note,
        quotaGroup: String(entry.quotaGroup ?? (defaultQuotaGroupMode === 'shared' ? 'default' : id)).trim(),
        tier: String(entry.tier ?? defaultTier).trim(),
        priority: typeof entry.priority === 'number' ? entry.priority : 100,
        enabled: entry.enabled !== false,
        models: Array.isArray(entry.models) ? filterRetiredGeminiModelIds(entry.models.map(String)) : undefined,
      }];
    });
  }

  const accounts = readGeminiAccountMetadata(env);

  // If accounts.json carries its own secrets (written by the admin model-manager) it
  // becomes the authoritative key source, decoupled from .env ordering.
  const accountsWithKeys = accounts.filter((account) => typeof account.key === 'string' && account.key.trim());
  if (accountsWithKeys.length > 0) {
    return accountsWithKeys.map((account, index) => {
      const id = String(account.id ?? `account${index + 1}`).trim();
      return {
        id,
        key: String(account.key).trim(),
        owner: account.owner,
        projectId: account.projectId,
        note: account.note,
        quotaGroup: String(account.quotaGroup ?? (defaultQuotaGroupMode === 'shared' ? 'default' : id)).trim(),
        tier: String(account.tier ?? defaultTier).trim(),
        priority: typeof account.priority === 'number' ? account.priority : 100,
        enabled: account.enabled !== false,
        models: Array.isArray(account.models) ? filterRetiredGeminiModelIds(account.models.map(String)) : undefined,
      };
    });
  }

  const rawKeys = readList(env, [], 'GEMROUTER_GEMINI_API_KEYS');
  return rawKeys.map((key, index) => {
    const account = accounts[index] ?? {};
    const id = String(account.id ?? `account${index + 1}`).trim();
    return {
      id,
      key,
      owner: account.owner,
      projectId: account.projectId,
      note: account.note,
      quotaGroup: String(account.quotaGroup ?? (defaultQuotaGroupMode === 'shared' ? 'default' : id)).trim(),
      tier: String(account.tier ?? defaultTier).trim(),
      priority: typeof account.priority === 'number' ? account.priority : 100,
      enabled: account.enabled !== false,
      models: Array.isArray(account.models) ? filterRetiredGeminiModelIds(account.models.map(String)) : undefined,
    };
  });
}

function readBackendOrder(
  env: Record<string, string | undefined>,
  fallback: LLMBackendId[],
  ...keys: string[]
): LLMBackendId[] {
  const parsed = readList(env, fallback, ...keys)
    .map((value) => normalizeBackendId(value))
    .filter((value): value is LLMBackendId => value !== null);
  if (parsed.length === 0) return fallback;
  return [...new Set(parsed)];
}

function requireEnv(env: Record<string, string | undefined>, ...keys: string[]): string {
  const value = pick(env, ...keys);
  if (!value) throw new Error(`Missing required environment variable: ${keys.join(' | ')}`);
  return value;
}

export function loadConfig(
  env: Record<string, string | undefined> = (
    (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {}
  ),
): RuntimeConfig {
  const rootDir = path.resolve(pick(env, 'GEMROUTER_ROOT_DIR', 'BAIRBI_ROOT_DIR', 'BARIBI_ROOT_DIR') ?? process.cwd());
  const codex = readCodexConfig(env);
  const dataDir = path.resolve(rootDir, pick(env, 'GEMROUTER_DATA_DIR', 'BAIRBI_DATA_DIR', 'BARIBI_DATA_DIR') ?? 'data');
  mkdirSync(dataDir, { recursive: true });
  const ollamaInventoryPath = path.resolve(
    rootDir,
    pick(env, 'GEMROUTER_OLLAMA_INVENTORY_PATH') ?? 'ollama-model-inventory.json',
  );
  const ollamaExcludeCloudModels = readBoolean(env, true, 'GEMROUTER_OLLAMA_EXCLUDE_CLOUD_MODELS');
  const ollamaModelIds = readOllamaInventoryModelIds(ollamaInventoryPath, ollamaExcludeCloudModels);

  // Keep the text route independent of Live sockets and Decisions RPCs, even
  // if an operator copies the entire account catalog into an environment list.
  const textCandidate = (model: string) => !isGeminiLiveModelId(model)
    && !isGeminiNativeAudioModelId(model) && !GEMINI_DECISION_MODELS.includes(model);
  const freeTierTextModelIds = filterRetiredGeminiModelIds(readList(
    env,
    [...DEFAULT_FREE_TIER_TEXT_MODEL_IDS],
    'GEMROUTER_FREE_TIER_TEXT_MODELS',
  )).filter(textCandidate);
  const freeTierAudioModelIds = filterRetiredGeminiModelIds(readList(
    env,
    [...DEFAULT_FREE_TIER_AUDIO_MODEL_IDS],
    'GEMROUTER_FREE_TIER_AUDIO_MODELS',
  ));
  const freeTierEmbeddingModelIds = filterRetiredGeminiModelIds(readList(
    env,
    [...DEFAULT_FREE_TIER_EMBEDDING_MODEL_IDS],
    'GEMROUTER_FREE_TIER_EMBEDDING_MODELS',
  ));
  const freeTierFallbackModelIds = filterRetiredGeminiModelIds(readList(
    env,
    [...DEFAULT_TEXT_FALLBACK_MODEL_IDS],
    'GEMROUTER_TEXT_FALLBACK_MODELS',
  )).filter(textCandidate);
  const freeTierModelIds = buildFreeTierModelIds({
    textModelIds: freeTierTextModelIds,
    audioModelIds: freeTierAudioModelIds,
    embeddingModelIds: freeTierEmbeddingModelIds,
  });

  const configuredDirectModels = readList(
    env,
    freeTierTextModelIds.length > 0 ? freeTierTextModelIds : [...DEFAULT_DIRECT_MODEL_IDS],
    'GEMINI_DIRECT_MODELS',
    'GEMROUTER_DIRECT_MODELS',
  )
    .map((model) => model.toLowerCase())
    .filter((model) => freeTierTextModelIds.includes(model));
  const configuredDirectDefaultModel =
    (() => {
      const requested = pick(env, 'GEMINI_DIRECT_MODEL', 'GEMROUTER_DEFAULT_MODEL')?.trim().toLowerCase();
      return requested && freeTierTextModelIds.includes(requested) ? requested : undefined;
    })() ||
    configuredDirectModels[0] ||
    freeTierTextModelIds[0] ||
    DEFAULT_DIRECT_MODEL_IDS[0];
  const configuredOllamaModels = readList(env, ollamaModelIds, 'GEMROUTER_OLLAMA_MODELS')
    .map((model) => model.toLowerCase());

  const nvidiaApiKey = pick(env, 'GEMROUTER_NVIDIA_API_KEY', 'NVIDIA_API_KEY') ?? '';
  // Without a key the backend can never serve traffic, so an explicit ENABLED=true
  // must not advertise NVIDIA models that would all fail with nvidia_missing_key.
  const nvidiaEnabled = readBoolean(env, nvidiaApiKey.length > 0, 'GEMROUTER_NVIDIA_ENABLED') && nvidiaApiKey.length > 0;
  const nvidiaModelsPath = path.resolve(rootDir, pick(env, 'GEMROUTER_NVIDIA_MODELS_PATH') ?? 'data/nvidia-models.json');
  const nvidiaModels = readNvidiaModels(env, nvidiaModelsPath);
  const enabledNvidiaModels = nvidiaModels.filter((model) => model.enabled);
  // Advertise tier aliases only for tiers that actually have models; nvidia-auto always
  // works because the client falls back to the nearest populated tier.
  const nvidiaTiers = new Set(enabledNvidiaModels.map((model) => model.tier));
  const nvidiaModelIds = nvidiaEnabled && enabledNvidiaModels.length > 0
    ? [
      ...enabledNvidiaModels.map((model) => model.id),
      'nvidia-auto',
      ...[...nvidiaTiers].map((tier) => `nvidia-${tier}`),
    ]
    : [];

  const agnesApiKey = pick(env, 'GEMROUTER_AGNES_API_KEY', 'AGNES_API_KEY') ?? '';
  const agnesEnabled = readBoolean(env, agnesApiKey.length > 0, 'GEMROUTER_AGNES_ENABLED') && agnesApiKey.length > 0;
  const agnesImageModels = readList(env, ['agnes-image-2.1-flash', 'agnes-image-2.0-flash'], 'GEMROUTER_AGNES_IMAGE_MODELS').map((m) => m.toLowerCase());
  const agnesVideoModels = readList(env, ['agnes-video-v2.0'], 'GEMROUTER_AGNES_VIDEO_MODELS').map((m) => m.toLowerCase());
  const agnesModelIds = agnesEnabled ? [...agnesImageModels, ...agnesVideoModels] : [];

  const directModels = [...new Set([configuredDirectDefaultModel, ...configuredDirectModels, ...configuredOllamaModels, ...nvidiaModelIds, ...agnesModelIds])];
  const compatibilityState = coerceCompatibilityState({
    defaultSurface: pick(
      env,
      'GEMROUTER_COMPAT_DEFAULT_SURFACE',
      'BAIRBI_COMPAT_DEFAULT_SURFACE',
      'BARIBI_COMPAT_DEFAULT_SURFACE',
    ) ?? 'gemrouter',
    enabledSurfaces: readList(
      env,
      ['gemrouter', 'openai', 'deepseek', 'ollama'],
      'GEMROUTER_COMPAT_ENABLED_SURFACES',
      'BAIRBI_COMPAT_ENABLED_SURFACES',
      'BARIBI_COMPAT_ENABLED_SURFACES',
    ),
  });
  const backendOrder = readBackendOrder(env, ['gemini-api'], 'GEMROUTER_BACKEND_ORDER');
  const backendOrderWithOllama = ollamaModelIds.length > 0 && !backendOrder.includes('ollama')
    ? [...backendOrder, 'ollama' as const]
    : backendOrder;
  const effectiveBackendOrder = nvidiaEnabled && !backendOrderWithOllama.includes('nvidia')
    ? [...backendOrderWithOllama, 'nvidia' as const]
    : backendOrderWithOllama;
  const geminiApiDefaultTier = pick(env, 'GEMROUTER_GEMINI_API_DEFAULT_TIER') ?? 'tier1';
  const geminiApiQuotaGroupMode = pick(env, 'GEMROUTER_GEMINI_API_DEFAULT_QUOTA_GROUP_MODE') === 'shared'
    ? 'shared'
    : 'per-key';
  const geminiApiKeys = readGeminiApiKeys(env, geminiApiDefaultTier, geminiApiQuotaGroupMode);
  const geminiApiEnabled = readBoolean(env, geminiApiKeys.length > 0, 'GEMROUTER_GEMINI_API_ENABLED');
  const decisionModels = geminiApiEnabled ? [...GEMINI_DECISION_MODELS] : [];
  const embeddingModels = geminiApiEnabled ? freeTierEmbeddingModelIds : [];
  const speechModels = geminiApiEnabled ? [...new Set(readList(env, [...SPEECH_MODELS], 'GEMROUTER_TTS_MODELS')
    .map((id) => id.toLowerCase()).filter((id) => SPEECH_MODELS.some((model) => model === id)))] : [];
  const modelIds = buildPublicModelIds([...directModels, ...embeddingModels, ...speechModels, ...decisionModels, ...(codex.enabled ? codex.models : [])]);

  return {
    codex,
    host: pick(env, 'HOST', 'GEMROUTER_HOST', 'BAIRBI_HOST', 'BARIBI_HOST') ?? '0.0.0.0',
    port: readNumber(env, 4024, 'PORT', 'GEMROUTER_PORT', 'BAIRBI_PORT', 'BARIBI_PORT'),
    rootDir,
    dataDir,
    dashboardEnabled: readBoolean(
      env,
      true,
      'GEMROUTER_DASHBOARD_ENABLED',
      'BAIRBI_DASHBOARD_ENABLED',
      'BARIBI_DASHBOARD_ENABLED',
    ),
    adminToken: requireEnv(env, 'GEMROUTER_ADMIN_TOKEN', 'BAIRBI_ADMIN_TOKEN', 'BARIBI_ADMIN_TOKEN'),
    adminSessionTtlMs: readNumber(
      env,
      24 * 60 * 60_000,
      'GEMROUTER_ADMIN_SESSION_TTL_MS',
      'BAIRBI_ADMIN_SESSION_TTL_MS',
      'BARIBI_ADMIN_SESSION_TTL_MS',
    ),
    dashboardAdminUsers: readDashboardUsers(
      env,
      [
        {
          username: 'admin',
          password: requireEnv(env, 'GEMROUTER_ADMIN_TOKEN', 'BAIRBI_ADMIN_TOKEN', 'BARIBI_ADMIN_TOKEN'),
        },
      ],
      'GEMROUTER_DASHBOARD_ADMIN_USERS',
      'BAIRBI_DASHBOARD_ADMIN_USERS',
      'BARIBI_DASHBOARD_ADMIN_USERS',
    ),
    bootstrapApp: {
      name: pick(env, 'GEMROUTER_BOOTSTRAP_APP_NAME', 'BAIRBI_BOOTSTRAP_APP_NAME', 'BARIBI_BOOTSTRAP_APP_NAME') ?? 'local-client',
      apiKey: requireEnv(env, 'GEMROUTER_BOOTSTRAP_API_KEY', 'BAIRBI_BOOTSTRAP_API_KEY', 'BARIBI_BOOTSTRAP_API_KEY'),
      modelAccess: pick(
        env,
        'GEMROUTER_BOOTSTRAP_MODEL_ACCESS',
        'BAIRBI_BOOTSTRAP_MODEL_ACCESS',
        'BARIBI_BOOTSTRAP_MODEL_ACCESS',
      )?.toLowerCase() === 'all' ? 'all' : 'custom',
      allowedOrigins: readList(
        env,
        ['http://localhost:*', 'http://127.0.0.1:*', 'http://[::1]:*'],
        'GEMROUTER_BOOTSTRAP_ALLOWED_ORIGINS',
        'BAIRBI_BOOTSTRAP_ALLOWED_ORIGINS',
        'BARIBI_BOOTSTRAP_ALLOWED_ORIGINS',
      ),
      allowedModels: intersectOrFallback(
        readList(
          env,
          modelIds,
          'GEMROUTER_BOOTSTRAP_ALLOWED_MODELS',
          'BAIRBI_BOOTSTRAP_ALLOWED_MODELS',
          'BARIBI_BOOTSTRAP_ALLOWED_MODELS',
        ),
        [...freeTierTextModelIds, ...embeddingModels, ...speechModels, ...nvidiaModelIds, ...decisionModels],
        modelIds,
      ),
      sessionNamespace: pick(
        env,
        'GEMROUTER_BOOTSTRAP_SESSION_NAMESPACE',
        'BAIRBI_BOOTSTRAP_SESSION_NAMESPACE',
        'BARIBI_BOOTSTRAP_SESSION_NAMESPACE',
      ) ?? 'local-client',
      rateLimitPerMinute: readNumber(
        env,
        30,
        'GEMROUTER_BOOTSTRAP_RATE_LIMIT_PER_MINUTE',
        'BAIRBI_BOOTSTRAP_RATE_LIMIT_PER_MINUTE',
        'BARIBI_BOOTSTRAP_RATE_LIMIT_PER_MINUTE',
      ),
      maxConcurrency: readNumber(
        env,
        2,
        'GEMROUTER_BOOTSTRAP_MAX_CONCURRENCY',
        'BAIRBI_BOOTSTRAP_MAX_CONCURRENCY',
        'BARIBI_BOOTSTRAP_MAX_CONCURRENCY',
      ),
      concurrencyWaitMs: readNumber(
        env,
        90_000,
        'GEMROUTER_BOOTSTRAP_CONCURRENCY_WAIT_MS',
        'BAIRBI_BOOTSTRAP_CONCURRENCY_WAIT_MS',
        'BARIBI_BOOTSTRAP_CONCURRENCY_WAIT_MS',
      ),
    },
    compatibility: {
      settingsStorePath: path.join(dataDir, 'compatibility.json'),
      defaultSurface: compatibilityState.defaultSurface,
      enabledSurfaces: compatibilityState.enabledSurfaces,
    },
    geminiApi: {
      enabled: geminiApiEnabled,
      keys: geminiApiKeys,
      accountsPath: path.resolve(
        rootDir,
        pick(env, 'GEMROUTER_GEMINI_API_ACCOUNTS_PATH') ?? 'data/gemini-api-accounts.json',
      ),
      baseUrl: pick(env, 'GEMROUTER_GEMINI_API_BASE_URL') ?? 'https://generativelanguage.googleapis.com',
      version: pick(env, 'GEMROUTER_GEMINI_API_VERSION') ?? 'v1beta',
      defaultTier: geminiApiDefaultTier,
      defaultQuotaGroupMode: geminiApiQuotaGroupMode,
      limits: readGeminiApiLimits(env),
      groupLimits: readGeminiApiGroupLimits(env, readGeminiAccountMetadata(env)),
      ledgerPath: path.resolve(
        rootDir,
        pick(env, 'GEMROUTER_GEMINI_API_LEDGER_PATH') ?? 'data/gemini-api-quota-ledger.json',
      ),
      discoveryCachePath: path.resolve(
        rootDir,
        pick(env, 'GEMROUTER_GEMINI_API_DISCOVERY_CACHE_PATH') ?? 'data/gemini-api-models-cache.json',
      ),
      discoveryRefreshMs: readNumber(env, 21_600_000, 'GEMROUTER_GEMINI_API_DISCOVERY_REFRESH_MS'),
      accountModelsCachePath: path.resolve(
        rootDir,
        pick(env, 'GEMROUTER_GEMINI_API_ACCOUNT_MODELS_PATH') ?? 'data/gemini-api-account-models.json',
      ),
      accountModelsRefreshMs: readNumber(env, 21_600_000, 'GEMROUTER_GEMINI_API_ACCOUNT_MODELS_REFRESH_MS'),
      quotaCooldownMs: readNumber(env, 600_000, 'GEMROUTER_GEMINI_API_QUOTA_COOLDOWN_MS'),
      rpdWindowMs: readNumber(env, 86_400_000, 'GEMROUTER_GEMINI_API_RPD_WINDOW_MS'),
      rpmWindowMs: readNumber(env, 60_000, 'GEMROUTER_GEMINI_API_RPM_WINDOW_MS'),
      tpmWindowMs: readNumber(env, 60_000, 'GEMROUTER_GEMINI_API_TPM_WINDOW_MS'),
      countTokensPreflight: readBoolean(env, false, 'GEMROUTER_GEMINI_API_COUNT_TOKENS_PREFLIGHT'),
      countFailed429AsUsage: readBoolean(env, false, 'GEMROUTER_GEMINI_API_COUNT_FAILED_429_AS_USAGE'),
      timeoutMs: readNumber(env, 120_000, 'GEMROUTER_GEMINI_API_TIMEOUT_MS'),
      streamTimeoutMs: readNumber(env, 180_000, 'GEMROUTER_GEMINI_API_STREAM_TIMEOUT_MS'),
      fallbackModelIds: freeTierFallbackModelIds.filter((model) => freeTierTextModelIds.includes(model)),
      strictModelIds: readList(env, [], 'GEMROUTER_GEMINI_API_STRICT_MODELS')
        .map((model) => model.replace(/^models\//, '').toLowerCase())
        .filter((model) => !isRetiredGeminiModelId(model)),
    },
    nvidia: {
      enabled: nvidiaEnabled,
      apiKey: nvidiaApiKey,
      baseUrl: pick(env, 'GEMROUTER_NVIDIA_BASE_URL') ?? 'https://integrate.api.nvidia.com',
      modelsPath: nvidiaModelsPath,
      models: nvidiaModels,
      defaultTier: (() => {
        const value = pick(env, 'GEMROUTER_NVIDIA_DEFAULT_TIER')?.toLowerCase();
        return value === 'small' || value === 'medium' || value === 'large' ? value : 'large';
      })(),
      rpmLimit: readNumber(env, 36, 'GEMROUTER_NVIDIA_RPM_LIMIT'),
      maxConcurrency: readNumber(env, 8, 'GEMROUTER_NVIDIA_MAX_CONCURRENCY'),
      timeoutMs: readNumber(env, 120_000, 'GEMROUTER_NVIDIA_TIMEOUT_MS'),
      firstTokenTimeoutMs: readNumber(env, 25_000, 'GEMROUTER_NVIDIA_FIRST_TOKEN_TIMEOUT_MS'),
      rateLimitCooldownMs: readNumber(env, 60_000, 'GEMROUTER_NVIDIA_RATE_LIMIT_COOLDOWN_MS'),
      scoreboardPath: path.resolve(rootDir, pick(env, 'GEMROUTER_NVIDIA_SCOREBOARD_PATH') ?? 'data/nvidia-scoreboard.json'),
      probeEnabled: readBoolean(env, true, 'GEMROUTER_NVIDIA_PROBE_ENABLED'),
      probeIntervalMs: readNumber(env, 3_600_000, 'GEMROUTER_NVIDIA_PROBE_INTERVAL_MS'),
      probeMaxTokens: readNumber(env, 16, 'GEMROUTER_NVIDIA_PROBE_MAX_TOKENS'),
      raceEnabled: readBoolean(env, true, 'GEMROUTER_NVIDIA_RACE_ENABLED'),
      raceHedgeDelayMs: readNumber(env, 8_000, 'GEMROUTER_NVIDIA_RACE_HEDGE_DELAY_MS'),
      raceMaxCandidates: readNumber(env, 3, 'GEMROUTER_NVIDIA_RACE_MAX_CANDIDATES'),
    },
    ollama: {
      enabled: readBoolean(env, ollamaModelIds.length > 0, 'GEMROUTER_OLLAMA_ENABLED'),
      inventoryPath: ollamaInventoryPath,
      excludeCloudModels: ollamaExcludeCloudModels,
      minParameterScore: readNumber(env, 0, 'GEMROUTER_OLLAMA_MIN_PARAMETER_SCORE'),
      timeoutMs: readNumber(env, 120_000, 'GEMROUTER_OLLAMA_TIMEOUT_MS'),
      streamTimeoutMs: readNumber(env, 180_000, 'GEMROUTER_OLLAMA_STREAM_TIMEOUT_MS'),
      defaultModel: configuredOllamaModels[0] ?? ollamaModelIds[0],
    },
    outboundProxy: {
      enabled: readBoolean(env, false, 'GEMROUTER_OUTBOUND_PROXY_ENABLED'),
      strategy: pick(env, 'GEMROUTER_OUTBOUND_PROXY_STRATEGY') === 'random' ? 'random' : 'round-robin',
      urls: readList(env, [], 'GEMROUTER_OUTBOUND_PROXY_URLS'),
      bypassHosts: readList(
        env,
        ['localhost', '127.0.0.1', '::1', 'generativelanguage.googleapis.com', '*.googleapis.com'],
        'GEMROUTER_OUTBOUND_PROXY_BYPASS_HOSTS',
      ),
      storePath: path.resolve(rootDir, pick(env, 'GEMROUTER_OUTBOUND_PROXY_PATH') ?? 'data/proxy-config.json'),
    },
    ollamaLocal: {
      enabled: readBoolean(env, false, 'GEMROUTER_OLLAMA_LOCAL_ENABLED'),
      baseUrl: pick(env, 'GEMROUTER_OLLAMA_LOCAL_BASE_URL') ?? 'http://127.0.0.1:11434',
      embeddingModel: pick(env, 'GEMROUTER_OLLAMA_LOCAL_EMBEDDING_MODEL')?.trim().toLowerCase() || null,
      embeddingRpd: readNumber(env, 0, 'GEMROUTER_OLLAMA_LOCAL_EMBEDDING_RPD') || null,
      visionModel: pick(env, 'GEMROUTER_OLLAMA_LOCAL_VISION_MODEL')?.trim().toLowerCase() || null,
      visionRpd: readNumber(env, 0, 'GEMROUTER_OLLAMA_LOCAL_VISION_RPD') || null,
      timeoutMs: readNumber(env, 120_000, 'GEMROUTER_OLLAMA_LOCAL_TIMEOUT_MS'),
      usageStorePath: path.resolve(rootDir, pick(env, 'GEMROUTER_OLLAMA_LOCAL_USAGE_PATH') ?? 'data/ollama-local-usage.json'),
    },
    agnes: {
      enabled: agnesEnabled,
      apiKey: agnesApiKey,
      baseUrl: pick(env, 'GEMROUTER_AGNES_BASE_URL') ?? 'https://apihub.agnes-ai.com/v1',
      imageModels: agnesImageModels,
      videoModels: agnesVideoModels,
      imageTimeoutMs: readNumber(env, 90_000, 'GEMROUTER_AGNES_IMAGE_TIMEOUT_MS'),
      videoTimeoutMs: readNumber(env, 300_000, 'GEMROUTER_AGNES_VIDEO_TIMEOUT_MS'),
      videoPollMs: readNumber(env, 12_000, 'GEMROUTER_AGNES_VIDEO_POLL_MS'),
      usageStorePath: path.resolve(rootDir, pick(env, 'GEMROUTER_AGNES_USAGE_PATH') ?? 'data/agnes-usage.json'),
    },
    economyGemmaAppIds: readList(env, [], 'GEMROUTER_ECONOMY_GEMMA_APP_IDS'),
    speech: {
      modelIds: speechModels,
      maxConcurrent: Math.max(1, Math.min(8, Math.floor(readNumber(env, 2, 'GEMROUTER_TTS_MAX_CONCURRENT')))),
      maxQueued: Math.max(0, Math.min(128, Math.floor(readNumber(env, 24, 'GEMROUTER_TTS_MAX_QUEUED')))),
      timeoutMs: Math.max(1000, Math.min(90_000, Math.floor(readNumber(env, 60_000, 'GEMROUTER_TTS_TIMEOUT_MS')))),
      encoder: pick(env, 'GEMROUTER_TTS_FFMPEG') ?? 'ffmpeg',
    },
    llmRouting: {
      backendOrder: [...effectiveBackendOrder.filter((id) => id !== 'codex'), ...(codex.enabled ? ['codex' as const] : [])],
      requestDeadlineMs: readNumber(env, 75_000, 'GEMROUTER_REQUEST_DEADLINE_MS'),
      // Empty value disables the downgrade (NVIDIA-only requests hard-fail again).
      nvidiaFallbackModel: (pick(env, 'GEMROUTER_NVIDIA_FALLBACK_MODEL') ?? 'gemini-3.5-flash').trim().toLowerCase() || undefined,
    },
    modelIds,
    freeTierPolicy: {
      enabled: readBoolean(env, true, 'GEMROUTER_FREE_TIER_POLICY_ENABLED'),
      pricingUrl: pick(env, 'GEMROUTER_FREE_TIER_PRICING_URL') ?? 'https://ai.google.dev/gemini-api/docs/pricing',
      refreshMs: readNumber(env, 86_400_000, 'GEMROUTER_FREE_TIER_REFRESH_MS'),
      parseModel: filterRetiredGeminiModelIds([pick(env, 'GEMROUTER_FREE_TIER_PARSE_MODEL') ?? ''])[0]
        ?? freeTierFallbackModelIds[0]
        ?? modelIds[0],
      storePath: path.resolve(
        rootDir,
        pick(env, 'GEMROUTER_FREE_TIER_POLICY_PATH') ?? 'data/free-tier-policy.json',
      ),
      textModelIds: freeTierTextModelIds,
      audioModelIds: freeTierAudioModelIds,
      embeddingModelIds: freeTierEmbeddingModelIds,
      fallbackModelIds: freeTierFallbackModelIds.filter((model) => freeTierTextModelIds.includes(model)),
      allModelIds: freeTierModelIds,
    },
    generation: {
      includeThoughts: readBoolean(env, false, 'GEMROUTER_INCLUDE_THOUGHTS'),
      stripReasoning: readBoolean(env, true, 'GEMROUTER_STRIP_REASONING'),
      thinkingBudget: readNumber(env, 0, 'GEMROUTER_THINKING_BUDGET'),
      thinkingLevel: (() => {
        const value = pick(env, 'GEMROUTER_THINKING_LEVEL')?.toLowerCase();
        return value === 'minimal' || value === 'low' || value === 'medium' || value === 'high' || value === 'xhigh' ? value : 'minimal';
      })(),
    },
    auditLogPath: path.join(dataDir, 'audit.log'),
    appsStorePath: path.join(dataDir, 'apps.json'),
    interactionsStorePath: path.join(dataDir, 'interactions.json'),
    publicBaseUrl: pick(env, 'GEMROUTER_PUBLIC_BASE_URL', 'BAIRBI_PUBLIC_BASE_URL', 'BARIBI_PUBLIC_BASE_URL'),
  };
}
