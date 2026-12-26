import { ProxyAgent, fetch as undiciFetch } from 'undici';
import { note } from './startup.js';

const TEST_URL = 'https://www.youtube.com/';
const REFRESH_MS = 12 * 60 * 60 * 1000;

const cfg = {
  enabled: process.env.PROXY_ENABLED !== '0',
  apiKey: process.env.PROXYSCRAPE_API_KEY || '',
  subAccountId: process.env.PROXYSCRAPE_SUBACCOUNT_ID || '',
  proxyUser: process.env.PROXYSCRAPE_USERNAME || '',
  proxyPass: process.env.PROXYSCRAPE_PASSWORD || '',
  country: process.env.PROXYSCRAPE_COUNTRY || 'be',
  minPool: parseInt(process.env.PROXY_POOL_MIN || '20', 10),
  testTimeoutMs: parseInt(process.env.PROXY_TEST_TIMEOUT_MS || '5000', 10),
  runtimeTimeoutMs: parseInt(process.env.PROXY_RUNTIME_TIMEOUT_MS || '4000', 10),
  maxRotate: parseInt(process.env.PROXY_MAX_ROTATE || '3', 10),
};

function agentFromLine(line) {
  const at = line.lastIndexOf('@');
  if (at < 0) return null;
  const auth = line.slice(0, at);
  const hp = line.slice(at + 1).trim();
  const ci = auth.indexOf(':');
  if (ci < 0 || !hp) return null;
  const user = auth.slice(0, ci);
  const pass = auth.slice(ci + 1);
  const url = `http://${encodeURIComponent(user)}:${encodeURIComponent(pass)}@${hp}`;
  return { hp, url, agent: new ProxyAgent(url) };
}

async function fetchProxyList() {
  if (!cfg.apiKey || !cfg.subAccountId) return [];
  const qs = new URLSearchParams({ protocol: 'http', format: 'credentials', type: 'displayproxies' });
  if (cfg.country && cfg.country !== 'all') qs.append('country[]', cfg.country);
  const url = `https://api.proxyscrape.com/v4/account/${encodeURIComponent(cfg.subAccountId)}/datacenter_shared/proxy-list?${qs}`;
  const res = await undiciFetch(url, { headers: { 'api-token': cfg.apiKey } });
  if (!res.ok) throw new Error(`proxyscrape list HTTP ${res.status}`);
  const text = await res.text();
  return text.split('\n').map((s) => s.trim()).filter(Boolean);
}

async function testCandidate(line) {
  const entry = agentFromLine(line);
  if (!entry) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), cfg.testTimeoutMs);
  const t0 = Date.now();
  try {
    const res = await undiciFetch(TEST_URL, {
      dispatcher: entry.agent, signal: controller.signal,
      headers: { 'User-Agent': 'Mozilla/5.0' },
    });
    await res.body?.cancel();
    const latency = Date.now() - t0;
    if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
    if (latency > cfg.testTimeoutMs) throw new Error(`slow ${latency}ms`);
    return { ...entry, latency };
  } catch {
    try { await entry.agent.close(); } catch { }
    return null;
  } finally {
    clearTimeout(timer);
  }
}

let pool = [];
let refreshing = false;
let lastRefreshAt = 0;

function maybeRefresh() {
  if (!cfg.enabled || !cfg.apiKey || refreshing) return;
  if (pool.length >= cfg.minPool) return;
  if (Date.now() - lastRefreshAt < 30000) return;
  lastRefreshAt = Date.now();
  refreshPool().catch(() => {});
}

export async function refreshPool() {
  if (!cfg.enabled || refreshing) return pool;
  refreshing = true;
  lastRefreshAt = Date.now();
  try {
    const lines = await fetchProxyList();
    if (!lines.length) { note('proxy', 'warn', 'empty list from ProxyScrape'); return pool; }
    const results = await Promise.all(lines.map(testCandidate));
    let healthy = results.filter(Boolean);
    healthy.sort((a, b) => a.latency - b.latency);
    const fresh = healthy.slice(0, Math.max(cfg.minPool, Math.min(healthy.length, cfg.minPool * 5)));
    for (const old of pool) {
      if (!fresh.includes(old)) { try { old.agent.close(); } catch { } }
    }
    pool = fresh;
    const avg = pool.length ? Math.round(pool.reduce((sum, p) => sum + p.latency, 0) / pool.length) : 0;
    note('proxy', pool.length >= cfg.minPool ? 'ok' : 'warn', `${pool.length}/${lines.length} healthy · ${avg}ms`);
  } catch (e) {
    note('proxy', 'warn', `refresh failed: ${e.message}`);
  } finally {
    refreshing = false;
  }
  return pool;
}

function pick() {
  if (!pool.length) return null;
  return pool[Math.floor(Math.random() * pool.length)];
}

export function proxyDispatcher(_targetUrl) {
  if (!cfg.enabled || !cfg.apiKey) return null;
  maybeRefresh();
  const entry = pick();
  return entry ? entry.agent : null;
}

export function evictBad(agent) {
  const idx = pool.findIndex((p) => p.agent === agent);
  if (idx >= 0) {
    const [dead] = pool.splice(idx, 1);
    try { dead.agent.close(); } catch { }
  }
}

export function proxyPoolConfig() {
  return { runtimeTimeoutMs: cfg.runtimeTimeoutMs, maxRotate: cfg.maxRotate };
}

export function proxyStats() {
  maybeRefresh();
  return {
    enabled: cfg.enabled && !!cfg.apiKey,
    provider: 'proxyscrape',
    poolSize: pool.length,
    minRequired: cfg.minPool,
    healthy: pool.length >= cfg.minPool,
    avgLatencyMs: pool.length ? Math.round(pool.reduce((s, p) => s + p.latency, 0) / pool.length) : null,
    country: cfg.country,
    runtimeTimeoutMs: cfg.runtimeTimeoutMs,
    maxRotate: cfg.maxRotate,
  };
}

export function startProxyPool() {
  if (!cfg.enabled || !cfg.apiKey) { note('proxy', 'off', 'disabled'); return; }
  refreshPool().catch(() => {});
  setInterval(() => { refreshPool().catch(() => {}); }, REFRESH_MS).unref?.();
}
