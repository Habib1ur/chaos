import type { Request, Response, NextFunction } from 'express';
import { env } from '../config/env';
import { SlidingWindowLimiter } from './moderation';

export function createRateLimitMiddleware(options: {
  maxRequests: number;
  windowMs: number;
  keyFn?: (req: Request) => string;
  message?: string;
}) {
  const limiter = new SlidingWindowLimiter(options.maxRequests, options.windowMs);
  const message = options.message ?? 'Too many requests. Please try again shortly.';

  return (req: Request, res: Response, next: NextFunction): void => {
    if (env.NODE_ENV === 'test') {
      next();
      return;
    }
    const key = options.keyFn
      ? options.keyFn(req)
      : req.ip || req.socket.remoteAddress || 'unknown';
    if (!limiter.allow(key)) {
      res.status(429).json({ ok: false, error: message });
      return;
    }
    next();
  };
}
