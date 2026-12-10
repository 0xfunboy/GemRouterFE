import type { SemanticProfile } from '../lib/semantics.js';

export interface LLMMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
  /** Base64-encoded image data (no data: prefix) for vision-capable models. */
  images?: string[];
}

export type LLMBackendId = 'gemini-api' | 'ollama' | 'nvidia' | 'codex';
export type LLMBackendPreference = 'auto' | LLMBackendId;

/** 'small' = classificazione/routing rapido | 'medium' = drafting | 'large' = reasoning complesso */
export type ModelTier = 'small' | 'medium' | 'large';

export interface LLMFallbackAttempt {
  model: string;
  backend?: LLMBackendId;
  provider?: string;
  keyId?: string | null;
  quotaGroup?: string | null;
  reason: string;
  statusCode?: number | null;
  availableAfter?: string | null;
  availableAfterSource?: 'retry-after' | 'upstream-rate-limit' | 'pacific-reset' | 'high-demand' | '429-backoff' | 'daily-depleted' | null;
}

export interface LLMOptions {
  /** Scope an economy request to these exact NVIDIA catalog IDs. */
  nvidiaCandidateIds?: string[];
  /** Trusted app policy; never copied wholesale from request JSON. */
  codex?: {
    enabled: boolean;
    reasoningEffort?: string;
    fallbackEnabled?: boolean;
    /** App-pinned account; absent preserves the globally selected account. */
    accountId?: 'account-1' | 'account-2' | 'account-3';
    /** Account-to-account quota fallback, independent of Gemini fallback. */
    accountFallbackEnabled?: boolean;
  };
  model?: string;
  allowedModelIds?: string[];
  tier?: ModelTier;
  maxTokens?: number;
  temperature?: number;
  sessionKey?: string;
  sessionLabel?: string;
  resetSession?: boolean;
  semanticProfile?: SemanticProfile;
  backendPreference?: LLMBackendPreference;
  thinking?: {
    includeThoughts?: boolean;
    thinkingBudget?: number;
    thinkingLevel?: 'minimal' | 'low' | 'medium' | 'high' | 'xhigh';
  };
  imageConfig?: {
    aspectRatio?: string;
    imageSize?: string;
    responseModalities?: Array<'TEXT' | 'IMAGE'>;
  };
  /** Aborts in-flight work when the global request deadline is hit. */
  signal?: AbortSignal;
  /** Absolute epoch-ms deadline for the whole request; backends clamp their timeouts to it. */
  deadline?: number;
}

export interface LLMResponse {
  content: string;
  /** OpenAI-compatible completion reason, normalized from the upstream provider. */
  finishReason?: 'stop' | 'length' | 'content_filter';
  images?: Array<{
    mimeType: string;
    data: string;
  }>;
  provider: string;
  model: string;
  tokensUsed?: number;
  backend?: LLMBackendId;
  backendModel?: string;
  apiKeyId?: string;
  quotaGroup?: string;
  quotaSource?: 'static-config' | 'local-ledger' | 'aistudio-scrape' | 'upstream-error';
  usage?: {
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
    cachedInputTokens?: number;
    reasoningTokens?: number;
  };
  usageSource?: 'upstream' | 'unavailable';
  reasoningEffort?: string;
  streamingMode?: 'buffered';
  ignoredParameters?: string[];
  fallbackFrom?: LLMBackendId;
  codexAccountId?: string;
  codexAccountFallbackFrom?: string;
  fallbackReason?: string;
  fallbackAttempts?: LLMFallbackAttempt[];
  latencyMs?: number;
}

export interface LLMStreamChunk {
  content: string;
  model?: string;
}

export interface LLMClient {
  chat(messages: LLMMessage[], opts?: LLMOptions): Promise<LLMResponse>;
  streamChat?(
    messages: LLMMessage[],
    opts?: LLMOptions,
  ): AsyncGenerator<LLMStreamChunk, LLMResponse, void>;
  prewarmSessions?(sessions: LLMOptions[]): Promise<void>;
  getDiagnostics?(): Record<string, unknown>;
  readonly provider: string;
  readonly model: string;
}
