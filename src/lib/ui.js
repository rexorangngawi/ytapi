const useColor = !process.env.NO_COLOR && process.env.LOG_COLOR !== '0';
const wrap = (open, close = 0) => (s) => (useColor ? `\x1b[${open}m${s}\x1b[${close === 0 ? 0 : close}m` : String(s));

export const paint = {
  bold: wrap(1, 22),
  dim: wrap(2, 22),
  red: wrap('38;5;203', 39),
  green: wrap('38;5;114', 39),
  yellow: wrap('38;5;221', 39),
  cyan: wrap('38;5;80', 39),
  orange: wrap('38;5;202', 39),
  lime: wrap('38;5;191', 39),
  gray: wrap('38;5;245', 39)
};

const ANSI_RE = /\x1b\[[0-9;]*m/g;
export const visibleLength = (s) => String(s).replace(ANSI_RE, '').length;

export function truncate(text, max) {
  const s = String(text);
  return s.length <= max ? s : `${s.slice(0, Math.max(0, max - 1))}…`;
}

export function padEnd(text, width) {
  return text + ' '.repeat(Math.max(0, width - visibleLength(text)));
}

const SYMBOL = {
  ok: () => paint.green('✔'),
  warn: () => paint.yellow('!'),
  err: () => paint.red('✖'),
  info: () => paint.cyan('•'),
  off: () => paint.gray('○'),
  pending: () => paint.gray('…')
};

export function symbol(kind) {
  return (SYMBOL[kind] || SYMBOL.info)();
}

function clock() {
  return new Date().toTimeString().slice(0, 8);
}

function emit(kind, tag, message, stream) {
  stream(`${paint.gray(clock())} ${symbol(kind)} ${paint.bold(padEnd(tag, 7))} ${message}`);
}

export const log = {
  info: (tag, msg) => emit('info', tag, msg, console.log),
  ok: (tag, msg) => emit('ok', tag, msg, console.log),
  warn: (tag, msg) => emit('warn', tag, msg, console.warn),
  err: (tag, msg) => emit('err', tag, msg, console.error)
};
