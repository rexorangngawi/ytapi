import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../config.js';

export const ROOT_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const CF_DIR = path.join(ROOT_DIR, '.cloudflared');
export const DEFAULT_CRED_PATH = path.join(CF_DIR, 'credentials.json');
export const STATE_PATH = path.join(CF_DIR, 'state.json');
export const CONFIG_PATH = path.join(CF_DIR, 'config.yml');

const TRUE_VALUES = new Set(['1', 'true', 'on', 'yes']);
const FALSE_VALUES = new Set(['0', 'false', 'no']);
const OFF_VALUES = new Set(['off', 'none', 'disabled']);
const HOSTNAME_RE = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;

export function readCredentials(file) {
  const data = JSON.parse(readFileSync(file, 'utf8'));
  if (!data.TunnelID || !data.TunnelSecret || !data.AccountTag) {
    throw new Error('credentials JSON is missing TunnelID/TunnelSecret/AccountTag');
  }
  return data;
}

export function hasCredentials() {
  if ((process.env.CF_TUNNEL_CREDENTIALS || '').trim()) return true;
  const custom = (process.env.CF_TUNNEL_CREDENTIALS_FILE || '').trim();
  return custom ? existsSync(path.resolve(ROOT_DIR, custom)) : existsSync(DEFAULT_CRED_PATH);
}

export function credentialsFile() {
  const inline = (process.env.CF_TUNNEL_CREDENTIALS || '').trim();
  if (inline) {
    mkdirSync(CF_DIR, { recursive: true });
    writeFileSync(DEFAULT_CRED_PATH, inline, { mode: 0o600 });
    chmodSync(DEFAULT_CRED_PATH, 0o600);
    return DEFAULT_CRED_PATH;
  }
  const custom = (process.env.CF_TUNNEL_CREDENTIALS_FILE || '').trim();
  if (custom) return path.resolve(ROOT_DIR, custom);
  return existsSync(DEFAULT_CRED_PATH) ? DEFAULT_CRED_PATH : null;
}

export function tunnelMode() {
  const flag = (process.env.CF_TUNNEL || '').trim().toLowerCase();
  if (OFF_VALUES.has(flag)) return 'off';
  if (FALSE_VALUES.has(flag)) return 'quick';
  if ((process.env.CF_TUNNEL_TOKEN || '').trim()) return 'token';
  if (TRUE_VALUES.has(flag)) return 'domain';
  if (hasCredentials()) return 'domain';
  return process.env.P_SERVER_UUID ? 'quick' : 'off';
}

export function tunnelEnabled() {
  return tunnelMode() !== 'off';
}

export function cfDomain() {
  const candidates = [process.env.CF_DOMAIN, process.env.CF_TUNNEL_HOSTNAME, config.baseUrl];
  for (const raw of candidates) {
    const value = String(raw || '').trim();
    if (!value) continue;
    try {
      const host = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`).hostname.toLowerCase();
      if (HOSTNAME_RE.test(host)) return host;
    } catch {}
  }
  return '';
}

export function publicBase() {
  const mode = tunnelMode();
  const domain = cfDomain();
  return (mode === 'domain' || mode === 'token') && domain ? `https://${domain}` : '';
}
