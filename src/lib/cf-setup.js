import { spawn } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CF_DIR, DEFAULT_CRED_PATH, ROOT_DIR, STATE_PATH, hasCredentials, readCredentials } from './cf-mode.js';
import { log, paint } from './ui.js';

const LOGIN_TIMEOUT_MS = 10 * 60 * 1000;
const COMMAND_TIMEOUT_MS = 120 * 1000;
const HOME_DIR = process.env.HOME || os.homedir();
const USER_CF_DIR = path.join(HOME_DIR, '.cloudflared');
const CERT_PATH = path.join(USER_CF_DIR, 'cert.pem');
const URL_RE = /https:\/\/\S+/;
const LINK_FILE = path.join(ROOT_DIR, 'cf.txt');

const tunnelName = () => (process.env.CF_TUNNEL_NAME || 'ytapi').trim();
const overwriteDns = () => ['1', 'true', 'on', 'yes'].includes((process.env.CF_OVERWRITE_DNS || '').trim().toLowerCase());

function readState() {
  try {
    return JSON.parse(readFileSync(STATE_PATH, 'utf8'));
  } catch {
    return null;
  }
}

function writeState(state) {
  mkdirSync(CF_DIR, { recursive: true });
  writeFileSync(STATE_PATH, JSON.stringify(state, null, 2));
}

export function setupPlan(domain) {
  if (!hasCredentials()) return 'create';
  const state = readState();
  return state && state.hostname !== domain ? 'route' : 'none';
}

export function loginRequired(domain) {
  return setupPlan(domain) !== 'none' && !existsSync(CERT_PATH);
}

function runCf(binary, args, { timeoutMs = COMMAND_TIMEOUT_MS, onLine } = {}) {
  return new Promise((resolve) => {
    const child = spawn(binary, args, { env: { ...process.env, HOME: HOME_DIR }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let pending = '';
    const onData = (chunk) => {
      const text = chunk.toString();
      out += text;
      pending += text;
      let idx;
      while ((idx = pending.indexOf('\n')) !== -1) {
        const line = pending.slice(0, idx).trim();
        pending = pending.slice(idx + 1);
        if (line && onLine) onLine(line);
      }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    const timer = setTimeout(() => child.kill('SIGTERM'), timeoutMs);
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ code: -1, out: `${out}${err.message}` });
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      resolve({ code, out });
    });
  });
}

function newestCredentialsJson() {
  if (!existsSync(USER_CF_DIR)) return null;
  const files = readdirSync(USER_CF_DIR)
    .filter((f) => /^[0-9a-f-]{36}\.json$/i.test(f))
    .map((f) => path.join(USER_CF_DIR, f))
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
  return files[0] || null;
}

async function ensureLogin(binary, domain) {
  if (existsSync(CERT_PATH)) return;
  log.info('tunnel', 'Cloudflare login needed, open the link below');
  try {
    const result = await runCf(binary, ['tunnel', 'login'], {
      timeoutMs: LOGIN_TIMEOUT_MS,
      onLine: (line) => {
        const link = URL_RE.exec(line);
        if (!link) return;
        try {
          writeFileSync(LINK_FILE, `${link[0]}\n`);
        } catch {}
        console.log(`\n ${paint.orange('➜')} ${paint.bold('Login  ')}${paint.cyan(link[0])}`);
        console.log(`   ${paint.gray('link too long? open')} ${paint.bold('cf.txt')} ${paint.gray('in the Files tab and copy it')}`);
        console.log(`   ${paint.gray(`log in, pick the domain of ${domain}, then Authorize`)}\n`);
      }
    });
    if (result.code !== 0 || !existsSync(CERT_PATH)) {
      throw new Error('login failed or timed out, restart the server to try again');
    }
    log.ok('tunnel', 'logged in to Cloudflare');
  } finally {
    rmSync(LINK_FILE, { force: true });
  }
}

async function createTunnel(binary, name) {
  log.info('tunnel', `creating tunnel "${name}"`);
  const created = await runCf(binary, ['tunnel', 'create', name]);
  let source = null;
  if (created.code === 0) {
    const written = /written to\s+(\S+\.json)/i.exec(created.out);
    const id = /with id\s+([0-9a-f-]{36})/i.exec(created.out);
    source = written ? written[1] : id ? path.join(USER_CF_DIR, `${id[1]}.json`) : newestCredentialsJson();
  } else if (/already exists/i.test(created.out)) {
    source = newestCredentialsJson();
    if (source) log.warn('tunnel', `name "${name}" is taken, reusing ${path.basename(source)}`);
  }
  if (!source || !existsSync(source)) {
    throw new Error(`could not create the tunnel. If the name is taken, set CF_TUNNEL_NAME=<other-name>`);
  }
  readCredentials(source);
  mkdirSync(CF_DIR, { recursive: true });
  copyFileSync(source, DEFAULT_CRED_PATH);
  chmodSync(DEFAULT_CRED_PATH, 0o600);
  log.ok('tunnel', 'credentials saved to .cloudflared/credentials.json');
}

async function routeDns(binary, name, domain) {
  const args = ['tunnel', 'route', 'dns'];
  if (overwriteDns()) args.push('--overwrite-dns');
  args.push(name, domain);
  const route = await runCf(binary, args);
  if (route.code === 0) {
    log.ok('tunnel', `DNS ready: ${domain}`);
    return true;
  }
  if (/already exists|1003/i.test(route.out)) {
    log.warn('tunnel', `DNS record for ${domain} already exists. Delete it in Cloudflare DNS, or set CF_OVERWRITE_DNS=true and restart`);
  } else {
    log.warn('tunnel', `DNS route failed: ${route.out.trim().split('\n').pop().slice(0, 160)}`);
  }
  return false;
}

export async function ensureDomainTunnel({ binary, domain }) {
  const plan = setupPlan(domain);
  if (plan === 'none') return;
  await ensureLogin(binary, domain);
  const state = readState();
  const name = plan === 'route' && state?.tunnelName ? state.tunnelName : tunnelName();
  if (plan === 'create') await createTunnel(binary, name);
  if (await routeDns(binary, name, domain)) writeState({ tunnelName: name, hostname: domain });
}
