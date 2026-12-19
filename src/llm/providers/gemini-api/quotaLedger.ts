import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { getGeminiApiLimit } from './rateLimits.js';
import type { GeminiApiProviderConfig, GeminiApiQuotaSource, GeminiApiRateLimit } from './types.js';

export interface WindowCounterEvent {
  ts: number;
  count: number;
  tokens?: number;
  requestId?: string;
  /**
   * Reservation lifecycle for requests created by current versions of the router.
   * Legacy events have no state and are treated as already consumed.
   */
  reservationState?: 'reserved' | 'dispatched' | 'completed';
}

export interface WindowCounter {
  limit: number | null;
  events: WindowCounterEvent[];
}

export interface GeminiApiModelQuotaLedger {
  model: string;
  rpm: WindowCounter;
  tpm: WindowCounter;
  rpd: WindowCounter;
  cooldownUntil?: string;
  cooldownSource?: 'retry-after' | 'upstream-rate-limit' | 'pacific-reset' | 'high-demand' | '429-backoff' | 'daily-depleted';
  last429At?: string;
  /** Consecutive generic-429 strikes within the current Pacific day (backoff ladder). */
  rateLimitStrikes?: number;
  rateLimitStrikesDay?: number;
  /** True once this model+account is parked until the next daily reset. */
  dailyDepleted?: boolean;
  lastSuccessAt?: string;
  lastFailureAt?: string;
  lastFailureCode?: string;
  lastFailureReason?: string;
  lastFailureStatus?: number;
  // Authoritative limits/remaining from upstream response headers
  upstreamRpmLimit?: number;
  upstreamRpmRemaining?: number;
  upstreamTpmLimit?: number;
  upstreamTpmRemaining?: number;
  upstreamRpdLimit?: number;
  upstreamRpdRemaining?: number;
  upstreamHeadersRaw?: Record<string, string>;
  upstreamHeadersAt?: string;
}

export interface GeminiApiQuotaGroupLedger {
  quotaGroup: string;
  models: Record<string, GeminiApiModelQuotaLedger>;
}

export interface GeminiApiKeyLedger {
  keyId: string;
  lastUsedAt?: string;
  lastSuccessAt?: string;
  lastFailureAt?: string;
  lastFailureCode?: string;
  lastFailureStatus?: number;
}

export interface GeminiApiQuotaLedgerFile {
  version: 1;
  updatedAt: string;
  groups: Record<string, GeminiApiQuotaGroupLedger>;
  keys: Record<string, GeminiApiKeyLedger>;
}

export interface GeminiApiQuotaMetricSnapshot {
  used: number;
  limit: number | null;
  remaining: number | null;
}

export interface GeminiApiQuotaModelSnapshot {
  model: string;
  rpm: GeminiApiQuotaMetricSnapshot;
  tpm: GeminiApiQuotaMetricSnapshot;
  rpd: GeminiApiQuotaMetricSnapshot;
  cooldownUntil: string | null;
  cooldownSource: 'retry-after' | 'upstream-rate-limit' | 'pacific-reset' | 'high-demand' | '429-backoff' | 'daily-depleted' | null;
  dailyDepleted: boolean;
  last429At: string | null;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  lastFailureCode: string | null;
  lastFailureReason: string | null;
  lastFailureStatus: number | null;
  source: GeminiApiQuotaSource;
  authoritative: boolean;
  upstreamRpmLimit: number | null;
  upstreamRpmRemaining: number | null;
  upstreamRpdLimit: number | null;
  upstreamRpdRemaining: number | null;
  upstreamHeadersRaw: Record<string, string> | null;
  upstreamHeadersAt: string | null;
}

export interface GeminiApiQuotaGroupSnapshot {
  id: string;
  models: GeminiApiQuotaModelSnapshot[];
}

function nowIso(): string {
  return new Date().toISOString();
}

const PACIFIC_TIME_ZONE = 'America/Los_Angeles';
/** Short skip window applied when Google returns 503 overloaded/unavailable for a model. */
const HIGH_DEMAND_COOLDOWN_MS = 30_000;
/**
 * Escalating cooldown for generic 429s (no Retry-After, no day scope), per model+account.
 * Unknown-scope 429s are treated as minute/RPM pressure, never as daily depletion; only
 * explicit day-scope upstream errors park a model until the Pacific reset.
 */
const RATE_LIMIT_STRIKE_LADDER = [60_000, 300_000, 600_000, 900_000];
/**
 * Strikes decay: a 429 this long after the previous one starts the ladder over.
 *
 * Strikes used to clear only on a success or at the Pacific rollover, which starved any
 * model that never gets to report a success — a hedged model (gemma-4-31b-it) is cancelled
 * whenever a faster sibling wins the race, so its strikes only ever grew. One transient
 * burst then escalated it to the 15 min rung and kept it there all day, even though the
 * model itself was healthy and its RPD untouched. Decay makes the ladder measure *current*
 * pressure instead of accumulating unrelated incidents.
 */
const RATE_LIMIT_STRIKE_DECAY_MS = 10 * 60_000;
/**
 * A day-scope 429 is only trusted as a real daily exhaustion when our own RPD counter
 * confirms we are near the limit. Below this fraction the day-429 is treated as suspect
 * (shared/lower real quota, or a Google transient) and parked for a bounded window so the
 * account+model recovers instead of being lost for the whole Pacific day.
 */
const DAY_SCOPE_TRUST_FRACTION = 0.5;
const DAY_SCOPE_SOFT_COOLDOWN_MS = 30 * 60_000;

function pacificDateParts(epochMs: number): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: PACIFIC_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(epochMs));
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  return { year: value('year'), month: value('month'), day: value('day') };
}

function pacificOffsetMs(epochMs: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: PACIFIC_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(epochMs));
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  return Date.UTC(
    value('year'),
    value('month') - 1,
    value('day'),
    value('hour'),
    value('minute'),
    value('second'),
  ) - epochMs;
}

function pacificMidnightMs(year: number, month: number, day: number): number {
  const nominalUtcMidnight = Date.UTC(year, month - 1, day);
  return nominalUtcMidnight - pacificOffsetMs(nominalUtcMidnight);
}

/** Gemini RPD resets at midnight in America/Los_Angeles, including PST/PDT changes. */
export function pacificDayStartMs(now = Date.now()): number {
  const { year, month, day } = pacificDateParts(now);
  return pacificMidnightMs(year, month, day);
}

export function nextPacificDayStartMs(now = Date.now()): number {
  const { year, month, day } = pacificDateParts(now);
  // Increment the Pacific civil date rather than adding elapsed hours to `now`.
  // Adding 30h skipped a day when called late in the Pacific evening, and adding 24h
  // would be incorrect across the 23h/25h DST transition days.
  const nextCivilDate = new Date(Date.UTC(year, month - 1, day + 1));
  return pacificMidnightMs(
    nextCivilDate.getUTCFullYear(),
    nextCivilDate.getUTCMonth() + 1,
    nextCivilDate.getUTCDate(),
  );
}

function parseHeaderInt(headers: Record<string, string>, ...names: string[]): number | undefined {
  for (const name of names) {
    const v = headers[name] ?? headers[name.toLowerCase()];
    if (v !== undefined) {
      const n = parseInt(v, 10);
      if (Number.isFinite(n)) return n;
    }
  }
  return undefined;
}

function emptyLedger(): GeminiApiQuotaLedgerFile {
  return {
    version: 1,
    updatedAt: nowIso(),
    groups: {},
    keys: {},
  };
}

function sumEvents(events: WindowCounterEvent[]): number {
  return events.reduce((total, event) => total + (event.tokens ?? event.count), 0);
}

function metric(counter: WindowCounter): GeminiApiQuotaMetricSnapshot {
  const used = sumEvents(counter.events);
  return {
    used,
    limit: counter.limit,
    remaining: counter.limit === null ? null : Math.max(0, counter.limit - used),
  };
}

export class GeminiApiQuotaLedger {
  private data: GeminiApiQuotaLedgerFile;

  constructor(private readonly config: GeminiApiProviderConfig) {
    this.data = this.load();
    this.pruneAll(Date.now());
    this.persist();
  }

  private load(): GeminiApiQuotaLedgerFile {
    if (!existsSync(this.config.ledgerPath)) return emptyLedger();
    try {
      const parsed = JSON.parse(readFileSync(this.config.ledgerPath, 'utf8')) as GeminiApiQuotaLedgerFile;
      if (parsed.version === 1 && parsed.groups && parsed.keys) return parsed;
    } catch {
      // fall through
    }
    return emptyLedger();
  }

  private persist(): void {
    mkdirSync(path.dirname(this.config.ledgerPath), { recursive: true });
    this.data.updatedAt = nowIso();
    writeFileSync(this.config.ledgerPath, `${JSON.stringify(this.data, null, 2)}\n`);
  }

  private getLimitForGroup(quotaGroup: string, model: string): import('./types.js').GeminiApiRateLimit {
    const groupOverride = this.config.groupLimits?.[quotaGroup];
    const bare = model.replace(/^models\//, '');
    if (groupOverride && (groupOverride[model] || groupOverride[bare])) {
      return groupOverride[model] ?? groupOverride[bare]!;
    }
    return getGeminiApiLimit(model, this.config.limits);
  }

  private getModelLedger(quotaGroup: string, model: string): GeminiApiModelQuotaLedger {
    const group = this.data.groups[quotaGroup] ?? {
      quotaGroup,
      models: {},
    };
    this.data.groups[quotaGroup] = group;
    const limit = this.getLimitForGroup(quotaGroup, model);
    const modelLedger = group.models[model] ?? {
      model,
      rpm: { limit: limit.rpm, events: [] },
      tpm: { limit: limit.tpm, events: [] },
      rpd: { limit: limit.rpd, events: [] },
    };
    modelLedger.rpm.limit = limit.rpm;
    modelLedger.tpm.limit = limit.tpm;
    modelLedger.rpd.limit = limit.rpd;
    group.models[model] = modelLedger;
    return modelLedger;
  }

  private getKeyLedger(keyId: string): GeminiApiKeyLedger {
    const key = this.data.keys[keyId] ?? { keyId };
    this.data.keys[keyId] = key;
    return key;
  }

  getKeyState(keyId: string): GeminiApiKeyLedger {
    const key = this.getKeyLedger(keyId);
    return { ...key };
  }

  private pruneCounter(counter: WindowCounter, windowMs: number, now: number): void {
    const cutoff = now - windowMs;
    counter.events = counter.events.filter((event) => event.ts >= cutoff);
  }

  private nextCounterSlotMs(counter: WindowCounter, windowMs: number, now: number, needed = 1): number | null {
    if (counter.limit === null) return null;
    const used = sumEvents(counter.events);
    if (counter.limit - used >= needed) return 0;
    let projectedUsed = used;
    const events = [...counter.events].sort((left, right) => left.ts - right.ts);
    for (const event of events) {
      projectedUsed -= event.tokens ?? event.count;
      if (counter.limit - projectedUsed >= needed) {
        return Math.max(0, event.ts + windowMs - now + 250);
      }
    }
    return windowMs;
  }

  // Google Gemini RPD resets at midnight Pacific time, not UTC.
  private pruneRpdCounter(counter: WindowCounter, now: number): void {
    counter.events = counter.events.filter((event) => event.ts >= pacificDayStartMs(now));
  }

  private pruneModel(model: GeminiApiModelQuotaLedger, now: number): void {
    this.pruneCounter(model.rpm, this.config.rpmWindowMs, now);
    this.pruneCounter(model.tpm, this.config.tpmWindowMs, now);
    this.pruneRpdCounter(model.rpd, now);
    this.reconcileDailyDepletion(model, now);
  }

  private reconcileDailyDepletion(model: GeminiApiModelQuotaLedger, now: number): void {
    // Any expired cooldown (short 429-backoff, high-demand, soft daily, or the full
    // Pacific-reset park) clears here — so a model is never parked past its window.
    if (model.cooldownUntil && Date.parse(model.cooldownUntil) <= now) {
      delete model.cooldownUntil;
      delete model.cooldownSource;
      model.dailyDepleted = false;
      return;
    }
    // Migration/self-heal: a model parked to the Pacific reset as daily-depleted while
    // its own RPD counter shows plenty remaining is a stale false positive (older bug
    // where the recovery check never matched the 'pacific-reset' source). Release it.
    if (model.cooldownSource === 'pacific-reset') {
      const rpd = metric(model.rpd);
      const rpdLimit = model.rpd.limit;
      const contradictoryLegacyState = model.dailyDepleted !== true;
      if (
        contradictoryLegacyState ||
        (rpd.remaining !== null && rpdLimit !== null && rpd.remaining > rpdLimit * (1 - DAY_SCOPE_TRUST_FRACTION))
      ) {
        delete model.cooldownUntil;
        delete model.cooldownSource;
        model.dailyDepleted = false;
      }
    }
  }

  pruneAll(now = Date.now()): void {
    for (const group of Object.values(this.data.groups)) {
      for (const model of Object.values(group.models)) {
        this.pruneModel(model, now);
      }
    }
  }

  getAvailability(quotaGroup: string, model: string, estimatedTokens: number): {
    available: boolean;
    reason: string | null;
    rpmRemaining: number | null;
    tpmRemaining: number | null;
    rpdRemaining: number | null;
    cooldownUntil: string | null;
    cooldownSource: 'retry-after' | 'upstream-rate-limit' | 'pacific-reset' | 'high-demand' | '429-backoff' | 'daily-depleted' | null;
    waitMs: number | null;
    last429At: string | null;
    rateLimitStrikes: number;
    limit: GeminiApiRateLimit;
  } {
    const now = Date.now();
    const ledger = this.getModelLedger(quotaGroup, model);
    this.pruneModel(ledger, now);
    const cooldownUntil = ledger.cooldownUntil ?? null;
    const groupLimit = this.getLimitForGroup(quotaGroup, model);
    if (cooldownUntil && Date.parse(cooldownUntil) > now) {
      return {
        available: false,
        reason: 'cooldown',
        rpmRemaining: metric(ledger.rpm).remaining,
        tpmRemaining: metric(ledger.tpm).remaining,
        rpdRemaining: metric(ledger.rpd).remaining,
        cooldownUntil,
        cooldownSource: ledger.cooldownSource ?? null,
        waitMs: Math.max(0, Date.parse(cooldownUntil) - now),
        last429At: ledger.last429At ?? null,
        rateLimitStrikes: ledger.rateLimitStrikes ?? 0,
        limit: groupLimit,
      };
    }
    const rpm = metric(ledger.rpm);
    const tpm = metric(ledger.tpm);
    const rpd = metric(ledger.rpd);
    const cooldownSource = ledger.cooldownSource ?? null;
    if (rpm.remaining !== null && rpm.remaining <= 0) {
      return { available: false, reason: 'rpm', rpmRemaining: rpm.remaining, tpmRemaining: tpm.remaining, rpdRemaining: rpd.remaining, cooldownUntil, cooldownSource, waitMs: this.nextCounterSlotMs(ledger.rpm, this.config.rpmWindowMs, now, 1), last429At: ledger.last429At ?? null, rateLimitStrikes: ledger.rateLimitStrikes ?? 0, limit: groupLimit };
    }
    if (tpm.remaining !== null && tpm.remaining < estimatedTokens) {
      return { available: false, reason: 'tpm', rpmRemaining: rpm.remaining, tpmRemaining: tpm.remaining, rpdRemaining: rpd.remaining, cooldownUntil, cooldownSource, waitMs: this.nextCounterSlotMs(ledger.tpm, this.config.tpmWindowMs, now, estimatedTokens), last429At: ledger.last429At ?? null, rateLimitStrikes: ledger.rateLimitStrikes ?? 0, limit: groupLimit };
    }
    if (rpd.remaining !== null && rpd.remaining <= 0) return { available: false, reason: 'rpd', rpmRemaining: rpm.remaining, tpmRemaining: tpm.remaining, rpdRemaining: rpd.remaining, cooldownUntil, cooldownSource, waitMs: null, last429At: ledger.last429At ?? null, rateLimitStrikes: ledger.rateLimitStrikes ?? 0, limit: groupLimit };
    return { available: true, reason: null, rpmRemaining: rpm.remaining, tpmRemaining: tpm.remaining, rpdRemaining: rpd.remaining, cooldownUntil, cooldownSource, waitMs: null, last429At: ledger.last429At ?? null, rateLimitStrikes: ledger.rateLimitStrikes ?? 0, limit: groupLimit };
  }

  reserve(input: { quotaGroup: string; keyId: string; model: string; estimatedTokens: number; requestId: string }): void {
    const now = Date.now();
    const ledger = this.getModelLedger(input.quotaGroup, input.model);
    this.pruneModel(ledger, now);
    const event = { ts: now, count: 1, requestId: input.requestId, reservationState: 'reserved' as const };
    ledger.rpm.events.push({ ...event });
    if (ledger.rpd.limit !== null) ledger.rpd.events.push({ ...event });
    ledger.tpm.events.push({ ...event, tokens: input.estimatedTokens });
    this.getKeyLedger(input.keyId).lastUsedAt = nowIso();
    this.persist();
  }

  /** Live uses one admission per socket, then reports input usage per turn.
   * Keep each turn in its own TPM window, even if the socket later hits a 429. */
  addLiveTokens(input: { quotaGroup: string; keyId: string; model: string; requestId: string; tokens: number }): void {
    if (!Number.isFinite(input.tokens) || input.tokens <= 0) return;
    const now = Date.now();
    const ledger = this.getModelLedger(input.quotaGroup, input.model);
    this.pruneModel(ledger, now);
    ledger.tpm.events.push({ ts: now, count: 0, tokens: Math.ceil(input.tokens), reservationState: 'completed' });
    this.persist();
  }

  /**
   * Marks the point immediately before the upstream fetch is dispatched.
   *
   * This intentionally does not persist on its own: the next success/failure/reservation
   * persists the transition, while avoiding another synchronous full-ledger write in the
   * hot path. A process crash remains conservative because the already persisted event is
   * still counted and no future caller can cancel its unique request id.
   */
  markDispatched(input: { quotaGroup: string; keyId: string; model: string; requestId: string }): void {
    const ledger = this.getModelLedger(input.quotaGroup, input.model);
    for (const counter of [ledger.rpm, ledger.tpm, ledger.rpd]) {
      for (const event of counter.events) {
        if (event.requestId === input.requestId && event.reservationState === 'reserved') {
          event.reservationState = 'dispatched';
        }
      }
    }
  }

  /**
   * Cancels only a reservation which never reached the provider.
   *
   * Once `markDispatched` has run, an abort/hedge loss must retain RPM/RPD and the
   * estimated TPM reservation because Google may already have accepted the request.
   * The boolean lets callers/tests distinguish a real pre-dispatch cancellation.
   */
  cancelReservation(input: { quotaGroup: string; keyId: string; model: string; requestId: string }): boolean {
    const ledger = this.getModelLedger(input.quotaGroup, input.model);
    let cancelled = false;
    for (const counter of [ledger.rpm, ledger.tpm, ledger.rpd]) {
      counter.events = counter.events.filter((event) => {
        if (event.requestId !== input.requestId) return true;
        // Missing lifecycle state means a legacy, already-consumed event.
        if (event.reservationState !== 'reserved') return true;
        cancelled = true;
        return false;
      });
    }
    if (cancelled) this.persist();
    return cancelled;
  }

  /**
   * Completes a dispatched reservation cancelled only because another backend won.
   * The upstream request may have consumed quota, so its counters stay intact, but
   * cancellation is control flow rather than a provider failure and must not poison
   * model/key diagnostics.
   */
  markAbortedAfterDispatch(input: { quotaGroup: string; keyId: string; model: string; requestId: string }): void {
    const ledger = this.getModelLedger(input.quotaGroup, input.model);
    for (const counter of [ledger.rpm, ledger.tpm, ledger.rpd]) {
      for (const event of counter.events) {
        if (event.requestId === input.requestId) event.reservationState = 'completed';
      }
    }
    this.persist();
  }

  markSuccess(input: {
    quotaGroup: string;
    keyId: string;
    model: string;
    requestId: string;
    promptTokens?: number;
    upstreamHeaders?: Record<string, string>;
  }): void {
    const ledger = this.getModelLedger(input.quotaGroup, input.model);
    const now = nowIso();
    let reservedAt: number | undefined;
    for (const counter of [ledger.rpm, ledger.rpd]) {
      for (const event of counter.events) {
        if (event.requestId !== input.requestId) continue;
        reservedAt = event.ts;
        event.reservationState = 'completed';
      }
    }
    for (const event of ledger.tpm.events) {
      if (event.requestId !== input.requestId) continue;
      event.reservationState = 'completed';
      reservedAt = event.ts;
      // Gemini TPM is based on input tokens. Replace the admission estimate with the
      // authoritative prompt-token count, never total input+output usage.
      if (typeof input.promptTokens === 'number' && Number.isFinite(input.promptTokens) && input.promptTokens >= 0) {
        event.tokens = Math.ceil(input.promptTokens);
      }
    }
    ledger.lastSuccessAt = now;
    // An older request may complete after a newer request hits a 429. Its success
    // proves nothing about admission after the rate limit was signalled.
    const holdActive = ledger.cooldownUntil && Date.parse(ledger.cooldownUntil) > Date.parse(now);
    const overlaps429 = holdActive && ledger.cooldownSource !== 'high-demand' && ledger.last429At
      && (reservedAt === undefined || reservedAt <= Date.parse(ledger.last429At));
    if (!overlaps429) {
      ledger.rateLimitStrikes = 0;
      ledger.dailyDepleted = false;
      delete ledger.cooldownUntil;
      delete ledger.cooldownSource;
    }
    if (input.upstreamHeaders && Object.keys(input.upstreamHeaders).length > 0) {
      ledger.upstreamHeadersRaw = input.upstreamHeaders;
      ledger.upstreamHeadersAt = now;
      ledger.upstreamRpmLimit = parseHeaderInt(input.upstreamHeaders, 'x-ratelimit-limit-requests');
      ledger.upstreamRpmRemaining = parseHeaderInt(input.upstreamHeaders, 'x-ratelimit-remaining-requests');
      ledger.upstreamTpmLimit = parseHeaderInt(input.upstreamHeaders, 'x-ratelimit-limit-tokens');
      ledger.upstreamTpmRemaining = parseHeaderInt(input.upstreamHeaders, 'x-ratelimit-remaining-tokens');
      ledger.upstreamRpdLimit = parseHeaderInt(input.upstreamHeaders, 'x-ratelimit-limit-requests-day', 'x-ratelimit-limit-requests-per-day');
      ledger.upstreamRpdRemaining = parseHeaderInt(input.upstreamHeaders, 'x-ratelimit-remaining-requests-day', 'x-ratelimit-remaining-requests-per-day');
    }
    const key = this.getKeyLedger(input.keyId);
    key.lastSuccessAt = now;
    this.persist();
  }

  markFailure(input: {
    quotaGroup: string;
    keyId: string;
    model: string;
    requestId: string;
    code: string;
    reason?: string;
    status?: number;
    rateLimited?: boolean;
    retryAfterMs?: number;
    rateLimitScope?: 'minute' | 'day' | 'unknown';
    highDemand?: boolean;
  }): void {
    const ledger = this.getModelLedger(input.quotaGroup, input.model);
    const now = Date.now();
    const nowString = new Date(now).toISOString();
    for (const counter of [ledger.rpm, ledger.tpm, ledger.rpd]) {
      for (const event of counter.events) {
        if (event.requestId === input.requestId) event.reservationState = 'completed';
      }
    }
    ledger.lastFailureAt = nowString;
    ledger.lastFailureCode = input.code;
    ledger.lastFailureReason = input.reason;
    ledger.lastFailureStatus = input.status;
    // Google returned 503 "overloaded/unavailable" for this model. It is not a quota
    // problem and never executed, so apply a short cooldown to stop hammering the same
    // model on every request and let the fallback chain move on quickly.
    const priorHold = { until: ledger.cooldownUntil, source: ledger.cooldownSource, daily: ledger.dailyDepleted };
    if (input.highDemand && !input.rateLimited) {
      ledger.cooldownUntil = new Date(now + HIGH_DEMAND_COOLDOWN_MS).toISOString();
      ledger.cooldownSource = 'high-demand';
      for (const counter of [ledger.rpm, ledger.tpm, ledger.rpd]) {
        counter.events = counter.events.filter((event) => event.requestId !== input.requestId);
      }
    }
    if (input.rateLimited) {
      // Captured before the overwrite below: the generic-429 branch needs the age of the
      // *previous* strike to decide whether the ladder has gone stale.
      const previous429Ms = ledger.last429At ? Date.parse(ledger.last429At) : Number.NaN;
      ledger.last429At = nowString;
      if (!this.config.countFailed429AsUsage) {
        for (const counter of [ledger.rpm, ledger.tpm, ledger.rpd]) {
          counter.events = counter.events.filter((event) => event.requestId !== input.requestId);
        }
      }
      if (typeof input.retryAfterMs === 'number' && input.retryAfterMs > 0 && input.rateLimitScope !== 'day') {
        // Any 429 parks this model+account for at least one RPM window, even if
        // Google returns a shorter Retry-After. This prevents immediate re-hits.
        ledger.cooldownUntil = new Date(now + Math.max(input.retryAfterMs, 60_000)).toISOString();
        ledger.cooldownSource = 'retry-after';
      } else if (input.rateLimitScope === 'day') {
        // Explicit per-day quota exhaustion — but only trust it as a full-day park when
        // our local RPD counter agrees we are near the limit. Google sometimes reports
        // day-scope for preview models that share/lower a quota, or under transient load;
        // parking those until the Pacific reset silently removes a healthy account for
        // the whole day (the flash-lite "everything depleted at rpd=0" failure).
        const rpdUsed = sumEvents(ledger.rpd.events);
        const rpdLimit = ledger.rpd.limit;
        const nearLimit = rpdLimit !== null && rpdUsed >= rpdLimit * DAY_SCOPE_TRUST_FRACTION;
        if (nearLimit || rpdLimit === null) {
          ledger.cooldownUntil = new Date(nextPacificDayStartMs(now)).toISOString();
          ledger.cooldownSource = 'pacific-reset';
        } else {
          // Suspect day-429 with low local usage: bounded backoff, recovers on expiry.
          ledger.cooldownUntil = new Date(now + DAY_SCOPE_SOFT_COOLDOWN_MS).toISOString();
          ledger.cooldownSource = 'daily-depleted';
        }
        ledger.dailyDepleted = true;
      } else {
        // Generic 429 with no scope hint: treat as RPM/short-window pressure. Do not
        // infer daily depletion unless Google explicitly says day/RPD.
        const today = pacificDayStartMs(now);
        if (ledger.rateLimitStrikesDay !== today) {
          ledger.rateLimitStrikes = 0;
          ledger.rateLimitStrikesDay = today;
        }
        // Quiet period since the last 429 means the earlier pressure is gone: restart the
        // ladder instead of compounding an old incident onto a currently healthy model.
        if (Number.isFinite(previous429Ms) && now - previous429Ms >= RATE_LIMIT_STRIKE_DECAY_MS) {
          ledger.rateLimitStrikes = 0;
        }
        const strikes = (ledger.rateLimitStrikes ?? 0) + 1;
        ledger.rateLimitStrikes = strikes;
        const cooldown = RATE_LIMIT_STRIKE_LADDER[Math.min(strikes - 1, RATE_LIMIT_STRIKE_LADDER.length - 1)];
        ledger.cooldownUntil = new Date(now + cooldown).toISOString();
        ledger.cooldownSource = '429-backoff';
        ledger.dailyDepleted = false;
      }
    }
    // Concurrent responses can impose different cooldowns; never shorten an existing
    // provider hold because another request reports a shorter retry or overload.
    if (priorHold.until && ledger.cooldownUntil && Date.parse(priorHold.until) > Date.parse(ledger.cooldownUntil)) {
      ledger.cooldownUntil = priorHold.until;
      ledger.cooldownSource = priorHold.source;
      ledger.dailyDepleted = priorHold.daily;
    }
    const key = this.getKeyLedger(input.keyId);
    key.lastFailureAt = nowString;
    key.lastFailureCode = input.code;
    key.lastFailureStatus = input.status;
    this.persist();
  }

  clearCooldown(quotaGroup?: string, model?: string): void {
    for (const [groupId, group] of Object.entries(this.data.groups)) {
      if (quotaGroup && quotaGroup !== groupId) continue;
      for (const [modelId, modelLedger] of Object.entries(group.models)) {
        if (model && model !== modelId) continue;
        delete modelLedger.cooldownUntil;
        delete modelLedger.cooldownSource;
        modelLedger.dailyDepleted = false;
      }
    }
    this.persist();
  }

  reset(): void {
    this.data = emptyLedger();
    this.persist();
  }

  snapshot(): { apiKeys: GeminiApiKeyLedger[]; quotaGroups: GeminiApiQuotaGroupSnapshot[]; updatedAt: string } {
    this.pruneAll(Date.now());
    return {
      apiKeys: Object.values(this.data.keys),
      quotaGroups: Object.values(this.data.groups).map((group) => ({
        id: group.quotaGroup,
        models: Object.values(group.models).map((model) => {
          // Always reflect current configured limits (file may have stale values)
          const configuredLimit = this.getLimitForGroup(group.quotaGroup, model.model);
          model.rpm.limit = configuredLimit.rpm;
          model.tpm.limit = configuredLimit.tpm;
          model.rpd.limit = configuredLimit.rpd;
          return ({
          model: model.model,
          rpm: metric(model.rpm),
          tpm: metric(model.tpm),
          rpd: metric(model.rpd),
          cooldownUntil: model.cooldownUntil ?? null,
          cooldownSource: model.cooldownSource ?? null,
          dailyDepleted: model.dailyDepleted === true,
          last429At: model.last429At ?? null,
          lastSuccessAt: model.lastSuccessAt ?? null,
          lastFailureAt: model.lastFailureAt ?? null,
          lastFailureCode: model.lastFailureCode ?? null,
          lastFailureReason: model.lastFailureReason ?? null,
          lastFailureStatus: model.lastFailureStatus ?? null,
          source: 'local-ledger',
          authoritative: false,
          upstreamRpmLimit: model.upstreamRpmLimit ?? null,
          upstreamRpmRemaining: model.upstreamRpmRemaining ?? null,
          upstreamRpdLimit: model.upstreamRpdLimit ?? null,
          upstreamRpdRemaining: model.upstreamRpdRemaining ?? null,
          upstreamHeadersRaw: model.upstreamHeadersRaw ?? null,
          upstreamHeadersAt: model.upstreamHeadersAt ?? null,
        });
        }),
      })),
      updatedAt: this.data.updatedAt,
    };
  }
}
