import { spawn, spawnSync } from 'node:child_process';
import { createWriteStream, mkdirSync, writeFileSync } from 'node:fs';
import { access, chmod, mkdir, rename, rm } from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { log } from './ui.js';
import { note, setLink, whenReady } from './startup.js';
import { CF_DIR, CONFIG_PATH, cfDomain, credentialsFile, readCredentials, tunnelEnabled, tunnelMode } from './cf-mode.js';
import { ensureDomainTunnel, loginRequired } from './cf-setup.js';

const ROOT_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const BIN_DIR = path.join(ROOT_DIR, 'bin');
const BIN_PATH = path.join(BIN_DIR, 'cloudflared');
const RELEASE_BASE = 'https://github.com/cloudflare/cloudflared/releases/latest/download';
const ARCH_ASSET = { x64: 'amd64', arm64: 'arm64', arm: 'arm', ia32: '386' };
const QUICK_URL_RE = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/i;
const MIN_BACKOFF_MS = 2000;
const MAX_BACKOFF_MS = 60000;
const HEALTHY_UPTIME_MS = 30000;

let child = null;
let stopping = false;
let restartTimer = null;

async function isExecutable(file) {
  try {
    await access(file, fsConstants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function findOnPath() {
  const probe = spawnSync('cloudflared', ['--version'], { stdio: 'ignore' });
  return probe.error ? null : 'cloudflared';
}

async function download(url, dest) {
  const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(120000) });
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status} from ${url}`);
  const tmp = `${dest}.part`;
  try {
    await pipeline(Readable.fromWeb(res.body), createWriteStream(tmp, { mode: 0o755 }));
    await chmod(tmp, 0o755);
    await rename(tmp, dest);
  } catch (err) {
    await rm(tmp, { force: true });
    throw err;
  }
}

export async function resolveBinary() {
  if (process.env.CLOUDFLARED_PATH) return process.env.CLOUDFLARED_PATH;
  if (await isExecutable(BIN_PATH)) return BIN_PATH;
  const systemBin = findOnPath();
  if (systemBin) return systemBin;

  const asset = ARCH_ASSET[process.arch];
  if (process.platform !== 'linux' || !asset) {
    throw new Error(`no cloudflared build for ${process.platform}/${process.arch}, set CLOUDFLARED_PATH`);
  }
  await mkdir(BIN_DIR, { recursive: true });
  const url = `${RELEASE_BASE}/cloudflared-linux-${asset}`;
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      log.info('tunnel', `downloading cloudflared (${asset}) ${attempt}/3`);
      await download(url, BIN_PATH);
      log.ok('tunnel', 'cloudflared downloaded');
      return BIN_PATH;
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
  }
  throw new Error(`cloudflared download failed: ${lastErr.message}`);
}

function handleLine(line, announced) {
  const quick = QUICK_URL_RE.exec(line);
  if (quick && !announced.quick) {
    announced.quick = true;
    setLink('Public', quick[0]);
    return;
  }
  if (/Registered tunnel connection/i.test(line)) {
    if (!announced.connected) {
      announced.connected = true;
      const mode = tunnelMode();
      const host = mode === 'quick' ? '' : cfDomain();
      if (host) setLink('Public', `https://${host}`);
      note('tunnel', 'ok', mode === 'quick' ? 'quick tunnel connected' : mode === 'token' ? 'token tunnel connected' : 'domain tunnel connected');
    }
    return;
  }
  if (/\b(ERR|FTL)\b/.test(line)) log.warn('tunnel', line.replace(/^\S+\s+/, '').slice(0, 200));
}

function buildLaunchArgs(port, env) {
  const mode = tunnelMode();
  const args = ['tunnel', '--no-autoupdate'];
  if (mode === 'token') {
    env.TUNNEL_TOKEN = process.env.CF_TUNNEL_TOKEN.trim();
    args.push('run');
  } else if (mode === 'domain') {
    const file = credentialsFile();
    const creds = readCredentials(file);
    mkdirSync(CF_DIR, { recursive: true });
    writeFileSync(CONFIG_PATH, [
      `tunnel: ${creds.TunnelID}`,
      `credentials-file: ${JSON.stringify(file)}`,
      'ingress:',
      `  - service: http://127.0.0.1:${port}`,
      ''
    ].join('\n'));
    args.push('--config', CONFIG_PATH, 'run');
  } else {
    args.push('--url', `http://127.0.0.1:${port}`);
  }
  return args;
}

function launch(binary, port) {
  const env = { ...process.env };
  let args;
  try {
    args = buildLaunchArgs(port, env);
  } catch (err) {
    note('tunnel', 'err', err.message);
    return;
  }
  const startedAt = Date.now();
  const announced = { quick: false, connected: false };
  child = spawn(binary, args, { env, stdio: ['ignore', 'pipe', 'pipe'] });

  let buffer = '';
  const onData = (chunk) => {
    buffer += chunk.toString();
    let idx;
    while ((idx = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 1);
      if (line) handleLine(line, announced);
    }
    if (buffer.length > 8192) buffer = '';
  };
  child.stdout.on('data', onData);
  child.stderr.on('data', onData);

  child.on('error', (err) => log.err('tunnel', `spawn error: ${err.message}`));
  child.on('exit', (code, signal) => {
    child = null;
    if (stopping) return;
    const uptime = Date.now() - startedAt;
    launch.backoff = uptime >= HEALTHY_UPTIME_MS ? MIN_BACKOFF_MS : Math.min((launch.backoff || MIN_BACKOFF_MS) * 2, MAX_BACKOFF_MS);
    log.warn('tunnel', `cloudflared exited (code=${code}), restart in ${launch.backoff / 1000}s`);
    restartTimer = setTimeout(() => launch(binary, port), launch.backoff);
  });
}

export async function startTunnel(port, { authOn } = {}) {
  if (!tunnelEnabled()) {
    note('tunnel', 'off', 'disabled');
    return;
  }
  if (!authOn) log.warn('tunnel', 'API_KEYS is empty, tunnel exposes the API without auth');
  stopping = false;
  try {
    const mode = tunnelMode();
    const domain = cfDomain();
    if ((mode === 'domain' || mode === 'token') && !domain) {
      note('tunnel', 'err', 'set CF_DOMAIN in .env');
      return;
    }
    const binary = await resolveBinary();
    if (mode === 'domain' && loginRequired(domain)) {
      note('tunnel', 'warn', 'need login, see link');
      await Promise.race([whenReady(), new Promise((r) => setTimeout(r, 35000))]);
    }
    if (mode === 'domain') await ensureDomainTunnel({ binary, domain });
    launch(binary, port);
  } catch (err) {
    note('tunnel', 'err', err.message);
  }
}

export function stopTunnel() {
  stopping = true;
  if (restartTimer) clearTimeout(restartTimer);
  if (child && child.exitCode === null) child.kill('SIGTERM');
}
