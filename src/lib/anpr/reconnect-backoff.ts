export interface BackoffConfig {
  initialDelayMs: number;
  multiplier: number;
  maxDelayMs: number;
  jitterRatio: number;
  maxAttempts: number;
}

export const DEFAULT_BACKOFF_CONFIG: BackoffConfig = {
  initialDelayMs: 1000,
  multiplier: 2,
  maxDelayMs: 30000,
  jitterRatio: 0.15,
  maxAttempts: 8,
};

/**
 * Computes exponential backoff delay with symmetric bounded jitter.
 * attempt is 1-based (1 = first retry).
 */
export function computeBackoffDelay(
  attempt: number,
  config: Partial<BackoffConfig> = {},
  randomFn: () => number = Math.random,
): number {
  const merged: BackoffConfig = { ...DEFAULT_BACKOFF_CONFIG, ...config };
  const safeAttempt = Math.max(1, Math.floor(attempt));
  const rawDelay = Math.min(
    merged.maxDelayMs,
    merged.initialDelayMs * Math.pow(merged.multiplier, safeAttempt - 1),
  );

  if (merged.jitterRatio <= 0) {
    return Math.round(rawDelay);
  }

  const jitterWindow = rawDelay * merged.jitterRatio;
  const offset = (randomFn() * 2 - 1) * jitterWindow;
  return Math.max(250, Math.min(merged.maxDelayMs, Math.round(rawDelay + offset)));
}

export interface ReconnectScheduleResult {
  scheduled: boolean;
  attempt: number;
  delayMs: number | null;
  exhausted: boolean;
}

export class ExponentialBackoffController {
  private readonly config: BackoffConfig;
  private readonly randomFn: () => number;
  private attempt = 0;
  private timerId: ReturnType<typeof globalThis.setTimeout> | null = null;
  private nextRetryAt: number | null = null;

  constructor(config: Partial<BackoffConfig> = {}, randomFn: () => number = Math.random) {
    this.config = { ...DEFAULT_BACKOFF_CONFIG, ...config };
    this.randomFn = randomFn;
  }

  getAttempt(): number {
    return this.attempt;
  }

  getMaxAttempts(): number {
    return this.config.maxAttempts;
  }

  getRemainingMs(now: number = Date.now()): number | null {
    if (this.nextRetryAt === null) return null;
    return Math.max(0, this.nextRetryAt - now);
  }

  schedule(onRetry: (attempt: number) => void): ReconnectScheduleResult {
    this.cancelTimer();

    if (this.attempt >= this.config.maxAttempts) {
      this.nextRetryAt = null;
      return {
        scheduled: false,
        attempt: this.attempt,
        delayMs: null,
        exhausted: true,
      };
    }

    this.attempt += 1;
    const currentAttempt = this.attempt;
    const delayMs = computeBackoffDelay(currentAttempt, this.config, this.randomFn);
    this.nextRetryAt = Date.now() + delayMs;

    this.timerId = globalThis.setTimeout(() => {
      this.timerId = null;
      this.nextRetryAt = null;
      onRetry(currentAttempt);
    }, delayMs);

    return {
      scheduled: true,
      attempt: currentAttempt,
      delayMs,
      exhausted: false,
    };
  }

  reset(): void {
    this.cancelTimer();
    this.attempt = 0;
    this.nextRetryAt = null;
  }

  cancelTimer(): void {
    if (this.timerId !== null) {
      globalThis.clearTimeout(this.timerId);
      this.timerId = null;
    }
    this.nextRetryAt = null;
  }
}
