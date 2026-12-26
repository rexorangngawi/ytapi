import express from 'express';
import helmet from 'helmet';
import compression from 'compression';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { rateLimit, apiKeyAuth, validateInput, notFound, errorHandler } from './middleware.js';
import apiRouter from './routes.js';
import { buildDocsRouter } from './docs.js';
import { buildIndexRouter } from './index-page.js';
import { buildOgRouter, ogMeta } from './og.js';
import { startProxyPool } from './lib/proxy-pool.js';
import { startTunnel, stopTunnel } from './lib/tunnel.js';
import { init as initStartup, expect as expectStartup, report, setLink } from './lib/startup.js';
import { FFMPEG_SOURCE } from './lib/ffmpeg.js';
import { log } from './lib/ui.js';
import { routes as registeredRoutes } from './routes-registry.js';
import { readFileSync } from 'node:fs';

process.on('unhandledRejection', (reason) => {
  log.err('crash', `unhandledRejection ${reason instanceof Error ? reason.stack : reason}`);
});

process.on('uncaughtException', (err) => {
  log.err('crash', `uncaughtException ${err.stack || err}`);
});

const assetsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'assets');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.set('query parser', 'simple');
app.set('json escape', true);

app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: true,
    directives: {
      'default-src': ["'self'"],
      'script-src': ["'self'"],
      'script-src-attr': ["'none'"],
      'style-src': ["'self'"],
      'style-src-attr': ["'none'"],
      'img-src': ["'self'", 'data:'],
      'font-src': ["'self'"],
      'connect-src': ["'self'"],
      'media-src': ["'self'"],
      'object-src': ["'none'"],
      'base-uri': ["'self'"],
      'form-action': ["'self'"],
      'frame-ancestors': ["'none'"],
      'upgrade-insecure-requests': null
    }
  },
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  frameguard: { action: 'deny' }
}));

app.use(compression());

app.use((req, res, next) => {
  const origin = req.get('origin');
  if (config.corsOrigin === '*') {
    res.setHeader('Access-Control-Allow-Origin', '*');
  } else if (origin && config.corsOrigin.split(',').map((o) => o.trim()).includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'X-API-Key, Authorization');
  res.setHeader('Access-Control-Max-Age', '86400');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

app.use((req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD') return next();
  res.setHeader('Allow', 'GET, HEAD, OPTIONS');
  res.status(405).json({ success: false, error: 'method not allowed', status: 405 });
});

app.use('/assets', express.static(assetsDir, {
  index: false,
  dotfiles: 'deny',
  etag: true,
  fallthrough: true,
  maxAge: config.nodeEnv === 'production' ? '1h' : 0,
  setHeaders: (res) => {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  }
}));

app.get('/favicon.ico', (req, res) => res.redirect(301, '/assets/logo.svg'));

app.get('/robots.txt', (req, res) => {
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.send([
    'User-agent: *',
    'Disallow: /',
    '',
    '# link preview bots (WhatsApp, Telegram, Discord, Facebook, X, LinkedIn, Slack)',
    ...['facebookexternalhit', 'Facebot', 'WhatsApp', 'TelegramBot', 'Discordbot', 'Twitterbot', 'LinkedInBot', 'Slackbot'].flatMap((ua) => [`User-agent: ${ua}`, 'Allow: /', '']),
  ].join('\n'));
});

const noIndex = (req, res, next) => {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  next();
};

app.use('/docs', buildDocsRouter());
app.use('/api', noIndex, rateLimit, apiKeyAuth, validateInput, apiRouter);
app.use('/', buildOgRouter());
app.use('/', buildIndexRouter());
app.use('/', noIndex, rateLimit, apiKeyAuth, validateInput, apiRouter);

app.use(notFound);
app.use(errorHandler);

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

const server = app.listen(config.port, () => {
  initStartup({ name: 'simple-ytapi', version: pkg.version, routes: registeredRoutes.length });
  expectStartup('server', 'auth', 'proxy', 'tunnel', 'ffmpeg');
  setLink('Local', `http://localhost:${config.port}`);
  if (config.baseUrl) setLink('Base', config.baseUrl);
  const keyCount = config.apiKeys.length;
  report('server', 'ok', `:${config.port} · ${config.nodeEnv}`);
  report('auth', keyCount ? 'ok' : 'warn', keyCount ? `${keyCount} API key${keyCount > 1 ? 's' : ''}` : 'OFF · API is open');
  report('ffmpeg', FFMPEG_SOURCE ? 'ok' : 'warn', FFMPEG_SOURCE ? FFMPEG_SOURCE : 'missing · mp3 off');
  startProxyPool();
  startTunnel(config.port, { authOn: keyCount > 0 });
});

server.on('error', (err) => {
  log.err('server', err.code === 'EADDRINUSE' ? `port ${config.port} is already in use` : err.message);
  process.exit(1);
});

function shutdown(signal) {
  log.info('server', `${signal} received, shutting down`);
  stopTunnel();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 8000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

export default app;
