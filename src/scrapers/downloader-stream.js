import { extractVideoId, HttpError, UpstreamError } from '../lib/http.js';
import { downloadV1 } from './downloader-v1.js';
import { downloadV2 } from './downloader-v2.js';
import { downloadV3 } from './downloader-v3.js';

const ENGINE_FNS = { v1: downloadV1, v2: downloadV2, v3: downloadV3 };
const AUTO_ORDER = ['v2', 'v3', 'v1'];
export const STREAM_ENGINES = ['auto', 'v1', 'v2', 'v3'];

function isAllowedHost(hostname) {
  const host = String(hostname || '').toLowerCase();
  return host === 'googlevideo.com' || host.endsWith('.googlevideo.com')
    || host === 'snapyt.app' || host.endsWith('.snapyt.app');
}

export function assertMediaUrl(raw) {
  let parsed;
  try {
    parsed = new URL(String(raw || ''));
  } catch {
    throw new UpstreamError('stream: media url tidak valid');
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || !isAllowedHost(parsed.hostname)) {
    throw new UpstreamError('stream: host media tidak diizinkan');
  }
  return parsed.toString();
}

export function sanitizeFilename(name, fallback = 'media') {
  const clean = String(name || '')
    .replace(/[\u0000-\u001f\u007f"\\/]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  return clean || fallback;
}

function normalize(engine, result, type) {
  const isVideo = type !== 'audio';
  const download = result.download || {};
  const resolved = result.resolved || {};
  const format = result.format || {};
  const url = assertMediaUrl(download.url);
  const extension = format.container || (isVideo ? 'mp4' : 'm4a');
  const muxed = engine === 'v3'
    ? resolved.kind === 'video+audio'
    : engine === 'v1'
      ? Boolean(format.hasVideo && format.hasAudio)
      : Boolean(resolved.muxed);
  const sizeBytes = Number(download.sizeBytes);
  return {
    engine,
    engineName: result.engineName || engine,
    videoId: result.videoId || null,
    title: result.title || null,
    url,
    filename: sanitizeFilename(download.filename, `${result.videoId || 'media'}.${extension}`),
    contentType: download.contentType || null,
    sizeBytes: Number.isFinite(sizeBytes) && sizeBytes > 0 ? sizeBytes : null,
    itag: resolved.itag ?? format.itag ?? null,
    quality: resolved.quality ?? format.quality ?? resolved.resolution ?? null,
    muxed: isVideo ? muxed : false,
    videoOnly: isVideo && !muxed,
    expiresAt: download.expiresAt || null
  };
}

export async function resolveStream(urlOrId, options = {}) {
  const { type = 'video', quality = null, engine = 'auto', preferMuxed = true, exclude = [] } = options;
  const isVideo = type !== 'audio';
  const videoId = extractVideoId(urlOrId);
  if (!videoId) throw new HttpError('invalid youtube url or video id', 400);

  const rawEngine = engine == null || engine === '' ? 'auto' : String(engine).toLowerCase();
  if (!STREAM_ENGINES.includes(rawEngine)) {
    throw new HttpError('unknown engine (use auto, v1, v2, or v3)', 400);
  }

  const excluded = new Set(Array.isArray(exclude) ? exclude : []);
  const order = (rawEngine === 'auto' ? AUTO_ORDER : [rawEngine]).filter((name) => !excluded.has(name));
  if (order.length === 0) throw new UpstreamError('stream: tidak ada engine tersisa', []);
  const ytUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const requestedQuality = quality == null || quality === '' ? null : String(quality);
  const failures = [];
  let fallback = null;

  for (const name of order) {
    try {
      const result = await ENGINE_FNS[name](ytUrl, {
        type: isVideo ? 'video' : 'audio',
        quality: requestedQuality,
        preferMuxed: isVideo && preferMuxed
      });
      const info = normalize(name, result, type);
      info.videoId = videoId;
      if (isVideo && preferMuxed && info.videoOnly && order.length > 1) {
        if (!fallback) fallback = info;
        failures.push({ engine: name, error: 'hanya tersedia video tanpa audio' });
        continue;
      }
      return info;
    } catch (err) {
      failures.push({ engine: name, error: err.message });
      if (rawEngine !== 'auto' && err instanceof HttpError && err.status >= 400 && err.status < 500) {
        throw err;
      }
    }
  }

  if (fallback) return fallback;
  throw new UpstreamError('stream: semua engine gagal me-resolve media', failures);
}
