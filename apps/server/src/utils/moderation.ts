const BLOCKED_PATTERNS = [
  /\b(kill yourself|kys|self[- ]harm|suicide)\b/i,
  /\b(credit card|ssn|social security|home address|doxx)\b/i,
  /\b(slur|hate speech)\b/i,
];

export function sanitizeText(input: string): string {
  return input
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isContentSafe(input: string): { safe: boolean; reason?: string } {
  const cleaned = sanitizeText(input);
  if (cleaned.length < 2) {
    return { safe: false, reason: 'Content is too short.' };
  }
  for (const pattern of BLOCKED_PATTERNS) {
    if (pattern.test(cleaned)) {
      return {
        safe: false,
        reason: 'This content violates CHAOS safety guidelines and cannot be submitted.',
      };
    }
  }
  return { safe: true };
}

export class SlidingWindowLimiter {
  private hits = new Map<string, number[]>();
  private lastPrunedAt = 0;

  constructor(
    private readonly maxRequests: number,
    private readonly windowMs: number
  ) {}

  private prune(now: number): void {
    this.lastPrunedAt = now;
    const cutoff = now - this.windowMs;
    for (const [k, list] of this.hits.entries()) {
      const kept = list.filter((t) => t > cutoff);
      if (kept.length === 0) {
        this.hits.delete(k);
      } else {
        this.hits.set(k, kept);
      }
    }
  }

  allow(key: string): boolean {
    const now = Date.now();
    if (this.hits.size > 500 && now - this.lastPrunedAt >= this.windowMs) {
      this.prune(now);
    }
    const cutoff = now - this.windowMs;
    const timestamps = (this.hits.get(key) ?? []).filter((t) => t > cutoff);
    if (timestamps.length >= this.maxRequests) {
      this.hits.set(key, timestamps);
      return false;
    }
    timestamps.push(now);
    this.hits.set(key, timestamps);
    return true;
  }
}
