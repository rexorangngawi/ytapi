import crypto from 'node:crypto';
import { config, authEnabled } from './config.js';

const buckets = new Map();
let lastSweep = Date.now();

export function rateLimit(req, res, next) {
  const now = Date.now();
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const windowMs = config.rateLimitWindowMs;
  const max = config.rateLimitMax;

  if (now - lastSweep > windowMs) {
    for (const [key, bucket] of buckets) {
      if (bucket.reset < now) buckets.delete(key);
    }
    lastSweep = now;
  }

  let bucket = buckets.get(ip);
  if (!bucket || bucket.reset < now) {
    bucket = { count: 0, reset: now + windowMs };
    buckets.set(ip, bucket);
  }
  bucket.count++;

  res.setHeader('X-RateLimit-Limit', String(max));
  res.setHeader('X-RateLimit-Remaining', String(Math.max(0, max - bucket.count)));
  res.setHeader('X-RateLimit-Reset', String(Math.ceil(bucket.reset / 1000)));

  if (bucket.count > max) {
    const retryAfter = Math.ceil((bucket.reset - now) / 1000);
    res.setHeader('Retry-After', String(retryAfter));
    return res.status(429).json({
      success: false,
      error: 'rate limit exceeded',
      retryAfterSeconds: retryAfter
    });
  }
  next();
}

function timingSafeEqual(a, b) {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length) {
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export function apiKeyAuth(req, res, next) {
  if (!authEnabled()) return next();
  if (req.path === '/health' || req.path === '/') return next();

  const queryKey = typeof req.query.api_key === 'string' ? req.query.api_key : null;
  const provided = req.get('x-api-key')
    || (req.get('authorization')?.startsWith('Bearer ') ? req.get('authorization').slice(7) : null)
    || queryKey
    || null;

  if (!provided) {
    return res.status(401).json({
      success: false,
      error: 'api key required',
      hint: 'send via X-API-Key header, Authorization: Bearer, or api_key query param'
    });
  }

  const match = config.apiKeys.some((key) => timingSafeEqual(provided, key));
  if (!match) {
    return res.status(401).json({
      success: false,
      error: 'invalid api key'
    });
  }
  next();
}

const LONG_PARAMS = new Set(['continuation', 'token']);
const MAX_URL_LENGTH = 12000;
const MAX_QUERY_PARAMS = 24;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

export function validateInput(req, res, next) {
  if (String(req.originalUrl || '').length > MAX_URL_LENGTH) {
    return res.status(414).json({
      success: false,
      error: 'request URL too long',
      status: 414
    });
  }
  const entries = Object.entries(req.query || {});
  if (entries.length > MAX_QUERY_PARAMS) {
    return res.status(400).json({
      success: false,
      error: `too many query parameters (max ${MAX_QUERY_PARAMS})`
    });
  }
  const suspicious = /(\b(SELECT|INSERT|UPDATE|DELETE|DROP|UNION)\b.*\b(FROM|INTO|TABLE)\b)|(<script)|javascript:|on\w+\s*=/i;
  for (const [key, value] of entries) {
    if (typeof value !== 'string') {
      return res.status(400).json({
        success: false,
        error: `parameter '${key}' must be a single string value`
      });
    }
    if (CONTROL_CHARS.test(key) || CONTROL_CHARS.test(value)) {
      return res.status(400).json({
        success: false,
        error: `invalid control characters in parameter '${key}'`
      });
    }
    if (key === 'api_key') continue;
    if (suspicious.test(value) && key !== 'q' && key !== 'query') {
      return res.status(400).json({
        success: false,
        error: `invalid input in parameter '${key}'`
      });
    }
    const maxLength = LONG_PARAMS.has(key) ? 8192 : 500;
    if (value.length > maxLength) {
      return res.status(400).json({
        success: false,
        error: `parameter '${key}' too long (max ${maxLength} chars)`
      });
    }
  }
  next();
}

export function notFound(req, res) {
  res.status(404).json({
    success: false,
    error: 'endpoint not found',
    path: req.path,
    docs: '/api/ or /docs'
  });
}

export function errorHandler(err, req, res, next) {
  const status = err.status || err.statusCode || 500;
  const isClientError = status >= 400 && status < 500;
  const log = status >= 500 ? console.error : console.warn;
  log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl} -> ${status}: ${err.message}`);

  if (res.headersSent) return next(err);

  const body = {
    success: false,
    error: err.message || 'internal server error',
    status
  };
  if (err.details && typeof err.details === 'object') {
    body.details = err.details;
  }
  if (!isClientError && config.nodeEnv === 'production') {
    body.error = isScrapeError(err) ? err.message : 'internal server error';
  }
  res.status(status).json(body);
}

function isScrapeError(err) {
  return err.name === 'UpstreamError' || err.name === 'HttpError';
}

export function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}
