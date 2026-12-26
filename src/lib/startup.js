import { paint, symbol, padEnd, truncate, visibleLength, log } from './ui.js';

const INNER = 38;
const LABEL_W = 8;
const ORDER = ['server', 'auth', 'proxy', 'tunnel', 'ffmpeg'];
const LABELS = { server: 'Server', auth: 'Auth', proxy: 'Proxy', tunnel: 'Tunnel', ffmpeg: 'ffmpeg' };
const READY_TIMEOUT_MS = 30000;

const items = new Map();
const links = new Map();
let meta = { name: 'simple-ytapi', version: '', routes: 0 };
let printed = false;
let initialized = false;
let timer = null;
let resolveReady;
const readyPromise = new Promise((resolve) => { resolveReady = resolve; });

export function whenReady() {
  return readyPromise;
}

export function init(info) {
  meta = { ...meta, ...info };
  initialized = true;
  items.clear();
  links.clear();
  printed = false;
  clearTimeout(timer);
  timer = setTimeout(() => print(true), READY_TIMEOUT_MS);
  timer.unref?.();
}

export function expect(...keys) {
  for (const key of keys) items.set(key, { state: 'pending', text: 'starting' });
}

export function report(key, state, text) {
  items.set(key, { state, text });
  if (initialized && !printed) maybePrint();
}

export function isReady() {
  return printed;
}

export function note(key, state, text) {
  const late = printed;
  report(key, state, text);
  if (!late) return;
  const level = state === 'ok' ? 'ok' : state === 'err' ? 'err' : state === 'warn' ? 'warn' : 'info';
  log[level](key, text);
}

export function setLink(label, url) {
  links.set(label, url);
}

function maybePrint() {
  for (const entry of items.values()) if (entry.state === 'pending') return;
  print(false);
}

function row(content) {
  return `${paint.gray('│')} ${padEnd(content, INNER - 2)} ${paint.gray('│')}`;
}

function statusRow(key) {
  const entry = items.get(key);
  const label = padEnd(paint.bold(LABELS[key] || key), LABEL_W);
  const text = truncate(entry.text, INNER - 2 - 2 - LABEL_W);
  const shown = entry.state === 'off' || entry.state === 'pending' ? paint.gray(text) : text;
  return row(`${symbol(entry.state)} ${label}${shown}`);
}

function print(timedOut) {
  if (printed) return;
  printed = true;
  clearTimeout(timer);
  resolveReady();

  const states = [...items.values()].map((e) => e.state);
  const hasWarn = states.some((s) => s === 'warn' || s === 'err' || s === 'pending');
  const headline = hasWarn ? paint.yellow('READY · with warnings') : paint.green('READY');
  const bar = '─'.repeat(INNER);
  const title = `${paint.orange('▶')} ${paint.bold(meta.name)}`;
  const version = meta.version ? paint.gray(`v${meta.version}`) : '';
  const gap = Math.max(1, INNER - 2 - visibleLength(title) - visibleLength(version));
  const keys = ORDER.filter((k) => items.has(k)).concat([...items.keys()].filter((k) => !ORDER.includes(k)));

  const lines = [
    '',
    paint.gray(`╭${bar}╮`),
    row(`${title}${' '.repeat(gap)}${version}`),
    row(`${paint.gray('YouTube REST API')} ${paint.gray('·')} ${paint.lime(meta.routes)} ${paint.gray('routes')}`),
    paint.gray(`├${bar}┤`),
    ...keys.map(statusRow),
    paint.gray(`├${bar}┤`),
    row(`${headline}${timedOut ? paint.gray('  (some checks timed out)') : ''}`),
    paint.gray(`╰${bar}╯`),
    ''
  ];
  const root = links.get('Public') || links.get('Base') || links.get('Local');
  const shown = [];
  if (links.get('Base')) shown.push(['Base', links.get('Base')]);
  if (links.get('Public') && links.get('Public') !== links.get('Base')) shown.push(['Public', links.get('Public')]);
  if (root) shown.push(['Docs', `${root}/docs`]);
  if (links.get('Local')) shown.push(['Local', links.get('Local')]);
  for (const [label, url] of shown) {
    lines.push(` ${paint.orange('➜')} ${paint.bold(padEnd(label, 8))}${paint.cyan(url)}`);
  }
  lines.push('');
  console.log(lines.join('\n'));
}

export { log };
