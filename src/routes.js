import { Router } from 'express';
import { spawn } from 'node:child_process';
import { FFMPEG_BIN } from './lib/ffmpeg.js';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { config } from './config.js';
import { TtlCache } from './lib/cache.js';
import { asyncHandler } from './middleware.js';
import { routes } from './routes-registry.js';
import * as searchScraper from './scrapers/search.js';
import * as ytScraper from './scrapers/youtube.js';
import * as musicScraper from './scrapers/music.js';
import * as lyricsScraper from './scrapers/lyrics.js';
import { downloadV1 } from './scrapers/downloader-v1.js';
import { downloadV2 } from './scrapers/downloader-v2.js';
import { downloadV3 } from './scrapers/downloader-v3.js';
import { resolveStream, sanitizeFilename, STREAM_ENGINES } from './scrapers/downloader-stream.js';
import { HttpError, UpstreamError, extractVideoId, httpFetch } from './lib/http.js';
import { proxyDispatcher, proxyStats } from './lib/proxy-pool.js';

const cache = new TtlCache(config.cacheMaxEntries);
const TTL = config.cacheTtlMs;

function cachedFn(keyFn, resolver, ttl = TTL) {
  return async (...args) => {
    const key = keyFn(...args);
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    const value = await resolver(...args);
    cache.set(key, value, ttl);
    return value;
  };
}

const cachedSearch = cachedFn((q, gl, hl) => `search|all|${q}|${gl}|${hl}`, (q, gl, hl) => searchScraper.searchAll(q, { gl, hl }));
const cachedSearchType = cachedFn((t, q, gl, hl) => `search|${t}|${q}|${gl}|${hl}`, (t, q, gl, hl) => searchScraper.searchAll(q, { type: t, gl, hl }));
const cachedShorts = cachedFn((q, gl, hl) => `search|shorts|${q}|${gl}|${hl}`, (q, gl, hl) => searchScraper.searchShorts(q, { gl, hl }));
const cachedVideo = cachedFn((id) => `video|${id}`, (id) => ytScraper.getVideoMeta(id));
const cachedComments = cachedFn((id, cont) => `comments|${id}|${cont || ''}`, (id, cont) => ytScraper.getComments(id, cont), 120000);
const cachedChannel = cachedFn((id) => `channel|${id}`, (id) => ytScraper.getChannelMeta(id));
const cachedChannelVideos = cachedFn((id, tab) => `channelvideos|${id}|${tab}`, (id, tab) => ytScraper.getChannelVideos(id, tab));
const cachedTrending = cachedFn((region) => `trending|${region}`, (region) => ytScraper.getTrending(region));
const cachedPlaylist = cachedFn((id) => `playlist|${id}`, (id) => ytScraper.getPlaylistMeta(id));

const cachedMusicSearch = cachedFn((q, f, token) => `msearch|${q}|${f}|${token || ''}`, (q, f, token) => musicScraper.musicSearch(q, f, 1, token), 180000);
const cachedMusicSuggestions = cachedFn((q) => `msugg|${q}`, (q) => musicScraper.musicSuggestions(q), 300000);
const cachedMusicArtist = cachedFn((id) => `martist|${id}`, (id) => musicScraper.musicArtist(id));
const cachedMusicAlbum = cachedFn((id, token) => `malbum|${id}|${token || ''}`, (id, token) => musicScraper.musicAlbum(id, 1, token));
const cachedMusicPlaylist = cachedFn((id, token) => `mplaylist|${id}|${token || ''}`, (id, token) => musicScraper.musicPlaylist(id, 1, token));
const cachedMusicHome = cachedFn(() => 'mhome', () => musicScraper.musicHome());
const cachedMusicExplore = cachedFn(() => 'mexplore', () => musicScraper.musicExplore());
const cachedMusicCharts = cachedFn(() => 'mcharts', () => musicScraper.musicCharts());
const cachedMusicMoods = cachedFn(() => 'mmoods', () => musicScraper.musicMoods());
const cachedMusicMood = cachedFn((b, p) => `mmood|${b}|${p}`, (b, p) => musicScraper.musicMoodPlaylists(b, p));
const cachedMusicSong = cachedFn((id, ly) => `msong|${id}|${ly}`, (id, ly) => musicScraper.musicSong(id, ly));
const cachedMusicStream = cachedFn((id) => `mstream|${id}`, (id) => musicScraper.musicStream(id), 60 * 60 * 1000);
const cachedLyrics = cachedFn(
  (a, t, al) => `lyrics|${a.toLowerCase()}|${t.toLowerCase()}|${(al || '').toLowerCase()}`,
  (a, t, al) => lyricsScraper.fetchLyrics(a, t, al),
  6 * 60 * 60 * 1000
);

function requireQuery(value, name) {
  if (!value || !String(value).trim()) {
    throw new HttpError(`missing required query parameter '${name}'`, 400);
  }
  return String(value).trim();
}

function parseBool(value, fallback = true) {
  if (value === undefined || value === null) return fallback;
  return !['false', '0', 'no'].includes(String(value).toLowerCase());
}

const router = Router();

router.get('/', (req, res) => {
  res.json({
    success: true,
    name: 'simple-ytapi',
    version: '1.0.0',
    poweredBy: 'Rex',
    description: 'Scraping-based YouTube data API: search, video, channel, playlist, trending, music, downloaders',
    auth: config.apiKeys.length ? 'API key required (X-API-Key header, Bearer token, or api_key param)' : 'disabled',
    cache: cache.stats(),
    endpoints: routes.map((r) => ({ method: r.method, path: r.path, description: r.description }))
  });
});

router.get('/health', (req, res) => {
  res.json({
    success: true,
    uptime: Math.floor(process.uptime()),
    memoryMb: Number((process.memoryUsage().heapUsed / 1048576).toFixed(1)),
    node: process.version,
    cache: cache.stats(),
    proxy: proxyStats()
  });
});

router.get('/search', asyncHandler(async (req, res) => {
  const q = requireQuery(req.query.q || req.query.query, 'q');
  const gl = req.query.gl ? String(req.query.gl).slice(0, 2) : config.defaultRegion;
  const hl = req.query.hl ? String(req.query.hl).slice(0, 5) : 'en';
  const data = await cachedSearch(q, gl, hl);
  res.json({ success: true, ...data });
}));

for (const type of ['video', 'channel', 'playlist']) {
  router.get(`/search/${type}`, asyncHandler(async (req, res) => {
    const q = requireQuery(req.query.q || req.query.query, 'q');
    const gl = req.query.gl ? String(req.query.gl).slice(0, 2) : config.defaultRegion;
    const hl = req.query.hl ? String(req.query.hl).slice(0, 5) : 'en';
    const data = await cachedSearchType(type, q, gl, hl);
    res.json({ success: true, ...data });
  }));
}

router.get('/search/shorts', asyncHandler(async (req, res) => {
  const q = requireQuery(req.query.q || req.query.query, 'q');
  const gl = req.query.gl ? String(req.query.gl).slice(0, 2) : config.defaultRegion;
  const hl = req.query.hl ? String(req.query.hl).slice(0, 5) : 'en';
  const data = await cachedShorts(q, gl, hl);
  res.json({ success: true, ...data });
}));

router.get('/video', asyncHandler(async (req, res) => {
  const id = extractVideoId(requireQuery(req.query.id || req.query.v, 'id'));
  if (!id) throw new HttpError('invalid video id or url', 400);
  const video = await cachedVideo(id);
  res.json({ success: true, video });
}));

router.get('/video/comments', asyncHandler(async (req, res) => {
  const id = extractVideoId(requireQuery(req.query.id || req.query.v, 'id'));
  if (!id) throw new HttpError('invalid video id or url', 400);
  const continuation = req.query.continuation ? String(req.query.continuation) : null;
  const data = await cachedComments(id, continuation);
  res.json({ success: true, ...data });
}));

router.get('/channel', asyncHandler(async (req, res) => {
  const id = requireQuery(req.query.id, 'id');
  const channel = await cachedChannel(id);
  res.json({ success: true, channel });
}));

router.get('/channel/videos', asyncHandler(async (req, res) => {
  const id = requireQuery(req.query.id, 'id');
  const tab = ['videos', 'shorts', 'streams'].includes(req.query.tab) ? req.query.tab : 'videos';
  const data = await cachedChannelVideos(id, tab);
  res.json({ success: true, ...data });
}));

router.get('/trending', asyncHandler(async (req, res) => {
  const region = req.query.region ? String(req.query.region).slice(0, 2).toUpperCase() : config.defaultRegion;
  const data = await cachedTrending(region);
  res.json({ success: true, ...data });
}));

router.get('/playlist', asyncHandler(async (req, res) => {
  const raw = requireQuery(req.query.id || req.query.list, 'id');
  const id = raw.match(/(PL|OL|UU|FL|LL|RD)[\w-]{10,}/)?.[0] || raw;
  const playlist = await cachedPlaylist(id);
  res.json({ success: true, playlist });
}));

const MUSIC_FILTERS = ['all', 'songs', 'videos', 'albums', 'artists', 'playlists', 'community_playlists', 'featured_playlists', 'podcasts', 'episodes', 'profiles'];

router.get('/music/search', asyncHandler(async (req, res) => {
  const q = requireQuery(req.query.q || req.query.query, 'q');
  const filter = MUSIC_FILTERS.includes(req.query.filter) ? req.query.filter : 'all';
  const token = req.query.continuation ? String(req.query.continuation) : '';
  const data = token
    ? await musicScraper.musicSearch(q, filter, 1, token)
    : await cachedMusicSearch(q, filter, token);
  res.json({ success: true, ...data });
}));

router.get('/music/suggestions', asyncHandler(async (req, res) => {
  const q = requireQuery(req.query.q || req.query.query, 'q');
  const data = await cachedMusicSuggestions(q);
  res.json({ success: true, ...data });
}));

router.get('/music/song', asyncHandler(async (req, res) => {
  const id = extractVideoId(requireQuery(req.query.id || req.query.v, 'id'));
  if (!id) throw new HttpError('invalid video id or url', 400);
  const withLyrics = parseBool(req.query.lyrics, true);
  const song = await cachedMusicSong(id, withLyrics);
  res.json({ success: true, song });
}));

router.get('/music/artist', asyncHandler(async (req, res) => {
  const id = requireQuery(req.query.id, 'id');
  const artist = await cachedMusicArtist(id);
  res.json({ success: true, artist });
}));

router.get('/music/album', asyncHandler(async (req, res) => {
  const id = requireQuery(req.query.id, 'id');
  const token = req.query.continuation ? String(req.query.continuation) : '';
  const album = token
    ? await musicScraper.musicAlbum(id, 1, token)
    : await cachedMusicAlbum(id, token);
  res.json({ success: true, album });
}));

router.get('/music/playlist', asyncHandler(async (req, res) => {
  const id = requireQuery(req.query.id, 'id');
  const token = req.query.continuation ? String(req.query.continuation) : '';
  const playlist = token
    ? await musicScraper.musicPlaylist(id, 1, token)
    : await cachedMusicPlaylist(id, token);
  res.json({ success: true, playlist });
}));

router.get('/music/home', asyncHandler(async (req, res) => {
  const data = await cachedMusicHome();
  res.json({ success: true, ...data });
}));

router.get('/music/explore', asyncHandler(async (req, res) => {
  const data = await cachedMusicExplore();
  res.json({ success: true, ...data });
}));

router.get('/music/charts', asyncHandler(async (req, res) => {
  const data = await cachedMusicCharts();
  res.json({ success: true, ...data });
}));

router.get('/music/moods', asyncHandler(async (req, res) => {
  const data = await cachedMusicMoods();
  res.json({ success: true, ...data });
}));

router.get('/music/mood', asyncHandler(async (req, res) => {
  const browseId = requireQuery(req.query.browseId, 'browseId');
  const params = requireQuery(req.query.params, 'params');
  const data = await cachedMusicMood(browseId, params);
  res.json({ success: true, ...data });
}));

router.get('/music/stream', asyncHandler(async (req, res) => {
  const id = extractVideoId(requireQuery(req.query.id || req.query.v, 'id'));
  if (!id) throw new HttpError('invalid video id or url', 400);
  const track = await cachedMusicStream(id);
  res.json({ success: true, track });
}));

router.get('/music/audio', asyncHandler(async (req, res) => {
  const id = extractVideoId(requireQuery(req.query.id || req.query.v, 'id'));
  if (!id) throw new HttpError('invalid video id or url', 400);
  const track = await cachedMusicStream(id);
  res.json({
    success: true,
    track: {
      id: track.id,
      title: track.title,
      author: track.author,
      duration: track.duration,
      durationSeconds: track.durationSeconds,
      expiresInSeconds: track.expiresInSeconds,
      expiresAt: track.expiresAt,
      best: track.bestAudio,
      audio: track.audio,
      serverAbrStreamingUrl: track.serverAbrStreamingUrl
    }
  });
}));

router.get('/music/lyrics', asyncHandler(async (req, res) => {
  const artist = requireQuery(req.query.artist, 'artist');
  const title = requireQuery(req.query.title, 'title');
  const album = req.query.album ? String(req.query.album).trim() : '';
  const lyrics = await cachedLyrics(artist, title, album);
  if (!lyrics) throw new HttpError('lyrics not found', 404);
  res.json({ success: true, lyrics });
}));

const BG_TRACKS = [
  { id: '5HwEy5ue9nY', label: 'Monody — TheFatRat ft. Laura Brehm' },
  { id: 'cMg8KaMdDYo', label: 'Fly Away — TheFatRat ft. Anjulie' },
  { id: 'ALZHF5UqnU4', label: 'Alone — Marshmello' },
  { id: 'HhjHYkPQ8F0', label: 'Alone, Pt. II — Alan Walker & Ava Max' },
  { id: '1-xGerv5FOk', label: 'Alone — Alan Walker' },
];

router.get('/music/bgplaylist', (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=1800');
  res.json({ success: true, total: BG_TRACKS.length, tracks: BG_TRACKS });
});

const DOWNLOAD_TYPES = ['video', 'audio'];
const MP3_BITRATES = [64, 96, 128, 160, 192, 256, 320];
const DEFAULT_MP3_BITRATE = 320;
const STREAM_CACHE_TTL = 4 * 60 * 1000;
const MAX_STREAMS_PER_IP = 3;
const MAX_STREAMS_TOTAL = 24;
const STREAM_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const MEDIA_TYPE_RE = /^(video|audio)\//i;

const streamCache = new TtlCache(200);
const activeStreams = { total: 0, byIp: new Map() };

function publicBase(req) {
  const proto = req.protocol || 'http';
  const host = req.get('host') || `localhost:${config.port}`;
  return `${proto}://${host}`;
}

function streamProxyUrl(req, videoId, { type, quality, engine, format }) {
  const params = new URLSearchParams({ id: videoId, type: type === 'audio' ? 'audio' : 'video' });
  if (quality) params.set('quality', String(quality));
  if (format) params.set('format', format);
  params.set('engine', engine);
  return `${publicBase(req)}/api/download/stream?${params.toString()}`;
}

function attachProxyUrls(result, req, { engine, type, quality }) {
  if (!result || !result.download) return result;
  const videoId = result.videoId;
  if (!videoId) return result;
  const mainType = type === 'audio' ? 'audio' : 'video';
  result.download.proxyUrl = streamProxyUrl(req, videoId, { type: mainType, quality, engine });
  if (mainType === 'audio') {
    result.download.mp3ProxyUrl = streamProxyUrl(req, videoId, { type: 'audio', quality: null, engine, format: 'mp3' });
  }
  if (result.audio && result.audio.url) {
    result.audio.proxyUrl = streamProxyUrl(req, videoId, { type: 'audio', quality: null, engine });
    result.audio.mp3ProxyUrl = streamProxyUrl(req, videoId, { type: 'audio', quality: null, engine, format: 'mp3' });
  }
  return result;
}

async function runDownloader(engine, fn, req, res) {
  const url = requireQuery(req.query.url || req.query.id || req.query.v, 'url');
  const videoId = extractVideoId(url);
  if (!videoId) throw new HttpError('invalid youtube url or video id', 400);
  const type = DOWNLOAD_TYPES.includes(req.query.type) ? req.query.type : 'video';
  const quality = req.query.quality ? String(req.query.quality) : null;
  const result = await fn(url, { type, quality });
  attachProxyUrls(result, req, { engine, type, quality });
  res.json({ success: true, ...result });
}

router.get('/download/v1', asyncHandler(async (req, res) => {
  await runDownloader('v1', downloadV1, req, res);
}));

router.get('/download/v2', asyncHandler(async (req, res) => {
  await runDownloader('v2', downloadV2, req, res);
}));

router.get('/download/v3', asyncHandler(async (req, res) => {
  await runDownloader('v3', downloadV3, req, res);
}));

function contentDisposition(filename, inline) {
  const name = sanitizeFilename(filename, 'media');
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\;]/g, '_') || 'media';
  const encoded = encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `${inline ? 'inline' : 'attachment'}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

const MIME_BY_EXT = {
  mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime',
  m4a: 'audio/mp4', mp3: 'audio/mpeg', opus: 'audio/ogg', ogg: 'audio/ogg', aac: 'audio/aac'
};

function mediaContentType(info, type) {
  const declared = String(info.contentType || '').split(';')[0].trim().toLowerCase();
  if (MEDIA_TYPE_RE.test(declared)) return declared;
  const ext = String(info.filename || '').split('.').pop().toLowerCase();
  if (ext === 'webm') return type === 'audio' ? 'audio/webm' : 'video/webm';
  return MIME_BY_EXT[ext] || (type === 'audio' ? 'audio/mp4' : 'video/mp4');
}

function mp3FilenameOf(info, videoId) {
  return `${sanitizeFilename(info.filename, videoId).replace(/\.(m4a|webm|mp3|mp4|opus|ogg|aac)$/i, '')}.mp3`;
}

function parseClientRange(value) {
  const match = /^bytes=(\d{0,12})-(\d{0,12})$/.exec(String(value || '').trim());
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1] === '' ? null : Number(match[1]);
  const end = match[2] === '' ? null : Number(match[2]);
  if (start != null && end != null && end < start) return null;
  if (start == null && (!end || end <= 0)) return null;
  return { start, end, suffix: start == null };
}

async function fetchMediaUpstream(url, rangeHeader, externalSignal) {
  try {
    // httpFetch: rotate proxy (4s runtime timeout) lalu direct sebagai last resort.
    return await httpFetch(url, {
      method: 'GET',
      headers: { Accept: '*/*', 'User-Agent': STREAM_UA, Range: rangeHeader },
      redirect: 'follow',
      timeout: 25000,
      tag: 'media'
    });
  } catch (err) {
    if (externalSignal?.aborted) throw err;
    throw new UpstreamError(err instanceof UpstreamError ? err.message : `stream: gagal mengambil media (${err.message})`);
  }
}

function setStreamHeaders(res, info, options) {
  const { inline, filename, contentType, variant = 'media', mp3Bitrate, contentLength, contentRange, acceptRanges } = options;
  res.setHeader('Content-Type', contentType);
  if (contentLength) res.setHeader('Content-Length', String(contentLength));
  if (contentRange) res.setHeader('Content-Range', contentRange);
  if (acceptRanges) res.setHeader('Accept-Ranges', acceptRanges);
  res.setHeader('Content-Disposition', contentDisposition(filename, inline));
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('X-Download-Engine', info.engine);
  if (info.itag != null) res.setHeader('X-Download-Itag', String(info.itag));
  if (info.quality) res.setHeader('X-Download-Quality', String(info.quality));
  res.setHeader('X-Download-Muxed', variant === 'mp3' ? '0' : (info.muxed ? '1' : '0'));
  if (variant === 'mp3') {
    res.setHeader('X-Download-Format', 'mp3');
    res.setHeader('X-Download-Bitrate', String(mp3Bitrate));
  }
  res.setHeader('X-Download-Title', encodeURIComponent(String(info.title || '').slice(0, 100)));
  res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition, Content-Length, Content-Range, Accept-Ranges, X-Download-Engine, X-Download-Itag, X-Download-Quality, X-Download-Muxed, X-Download-Format, X-Download-Bitrate, X-Download-Title');
}

async function proxyStream(req, res) {
  const raw = requireQuery(req.query.url || req.query.id || req.query.v, 'url');
  const videoId = extractVideoId(raw);
  if (!videoId) throw new HttpError('invalid youtube url or video id', 400);
  const rawType = String(req.query.type || '').toLowerCase();
  const rawFormat = String(req.query.format || '').toLowerCase();
  const wantMp3 = rawType === 'mp3' || rawFormat === 'mp3' || rawFormat === 'mpeg';
  const type = wantMp3 ? 'audio' : (DOWNLOAD_TYPES.includes(rawType) ? rawType : 'video');
  const quality = req.query.quality && !wantMp3 ? String(req.query.quality) : null;
  const mp3Bitrate = (() => {
    const wanted = parseInt(String(req.query.bitrate || req.query.quality || ''), 10);
    return MP3_BITRATES.includes(wanted) ? wanted : DEFAULT_MP3_BITRATE;
  })();
  const engine = req.query.engine ? String(req.query.engine).toLowerCase() : 'auto';
  if (!STREAM_ENGINES.includes(engine)) {
    throw new HttpError('unknown engine (use auto, v1, v2, or v3)', 400);
  }
  const inline = ['1', 'true', 'yes'].includes(String(req.query.inline || '').toLowerCase());
  const isHead = req.method === 'HEAD';
  const ip = req.ip || req.socket.remoteAddress || 'unknown';

  const forIp = activeStreams.byIp.get(ip) || 0;
  if (activeStreams.total >= MAX_STREAMS_TOTAL || forIp >= MAX_STREAMS_PER_IP) {
    res.setHeader('Retry-After', '10');
    throw new HttpError('too many active downloads, try again shortly', 429);
  }
  activeStreams.total++;
  activeStreams.byIp.set(ip, forIp + 1);
  res.once('close', () => {
    activeStreams.total = Math.max(0, activeStreams.total - 1);
    const left = (activeStreams.byIp.get(ip) || 1) - 1;
    if (left <= 0) activeStreams.byIp.delete(ip);
    else activeStreams.byIp.set(ip, left);
  });

  const cacheKey = `stream|${engine}|${videoId}|${type}|${quality || ''}`;
  const triedEngines = new Set();
  const resolveFresh = async () => {
    const fresh = await resolveStream(videoId, {
      type,
      quality,
      engine,
      preferMuxed: !wantMp3,
      exclude: engine === 'auto' ? [...triedEngines] : []
    });
    if (engine === 'auto') triedEngines.add(fresh.engine);
    streamCache.set(cacheKey, fresh, STREAM_CACHE_TTL);
    return fresh;
  };
  let info = streamCache.get(cacheKey) || await resolveFresh();
  if (engine === 'auto') triedEngines.add(info.engine);

  if (isHead) {
    res.status(200);
    if (wantMp3) {
      setStreamHeaders(res, info, {
        inline,
        filename: mp3FilenameOf(info, videoId),
        contentType: 'audio/mpeg',
        variant: 'mp3',
        mp3Bitrate,
        acceptRanges: 'none'
      });
    } else {
      setStreamHeaders(res, info, {
        inline,
        filename: sanitizeFilename(info.filename, videoId),
        contentType: mediaContentType(info, type),
        contentLength: info.sizeBytes || null,
        acceptRanges: 'bytes'
      });
    }
    res.end();
    return;
  }

  const rangeHeader = typeof req.headers.range === 'string' ? req.headers.range.trim() : '';
  let range = !wantMp3 ? parseClientRange(rangeHeader) : null;
  if (range && range.suffix && Number.isFinite(info.sizeBytes) && info.sizeBytes > 0) {
    range = { start: Math.max(0, info.sizeBytes - range.end), end: info.sizeBytes - 1, suffix: false };
  }
  const BIG_RANGE_BYTES = 4 * 1024 * 1024;
  const bigRange = !range || range.suffix || range.end == null || (range.end - (range.start || 0) + 1) > BIG_RANGE_BYTES;

  const controller = new AbortController();
  let clientGone = false;
  res.once('close', () => {
    clientGone = true;
    controller.abort();
  });

  const chunkRequest = async (rangeStr, allowRefresh = engine !== 'auto') => {
    for (let attempt = 0; attempt < 2; attempt++) {
      let resp;
      try {
        resp = await fetchMediaUpstream(info.url, rangeStr, controller.signal);
      } catch (err) {
        if (clientGone) throw err;
        if (attempt === 0 && allowRefresh) {
          info = await resolveFresh();
          continue;
        }
        throw new UpstreamError(`stream: gagal mengambil media (${err.message})`);
      }
      if ((resp.status === 403 || resp.status === 404 || resp.status === 410) && attempt === 0 && !clientGone && allowRefresh) {
        try { await resp.body?.cancel(); } catch { /* ignore */ }
        info = await resolveFresh();
        continue;
      }
      return resp;
    }
    throw new UpstreamError('stream: upstream tidak merespons');
  };

  const openChunkedFallback = async () => {
    let chunkSize = 0;
    let first = null;
    let firstCr = null;
    for (const size of [4 * 1024 * 1024, 1024 * 1024]) {
      const resp = await chunkRequest(`bytes=0-${size - 1}`);
      const match = /^bytes 0-(\d+)\/(\d+)$/.exec(resp.headers.get('content-range') || '');
      if (resp.status === 206 && match) {
        first = resp;
        firstCr = match;
        chunkSize = size;
        break;
      }
      try { await resp.body?.cancel(); } catch { /* ignore */ }
    }
    if (!first) throw new UpstreamError('stream: upstream menolak Range chunk');
    const probeType = (first.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (probeType && !MEDIA_TYPE_RE.test(probeType) && probeType !== 'application/octet-stream') {
      try { await first.body?.cancel(); } catch { /* ignore */ }
      throw new UpstreamError(`stream: upstream bukan media (${probeType})`);
    }
    const total = Number(firstCr[2]);
    const firstEnd = Number(firstCr[1]);
    const contentType = mediaContentType({ ...info, contentType: MEDIA_TYPE_RE.test(probeType) ? probeType : info.contentType }, type);
    let start;
    let end;
    if (!range) {
      start = 0;
      end = total - 1;
    } else if (range.suffix) {
      start = Math.max(0, total - range.end);
      end = total - 1;
    } else {
      start = range.start || 0;
      end = range.end == null ? total - 1 : Math.min(range.end, total - 1);
    }
    if (start >= total || end < start) {
      try { await first.body?.cancel(); } catch { /* ignore */ }
      return { invalidRange: true, total };
    }

    const pending = [];
    if (start === 0) {
      if (end > firstEnd) {
        const checkStart = Math.max(chunkSize, end - 1023);
        const checkEnd = Math.min(checkStart + 1023, end);
        const check = await chunkRequest(`bytes=${checkStart}-${checkEnd}`);
        if (check.status !== 206 || !(check.headers.get('content-range') || '').startsWith(`bytes ${checkStart}-`)) {
          try { await check.body?.cancel(); } catch { /* ignore */ }
          try { await first.body?.cancel(); } catch { /* ignore */ }
          throw new UpstreamError(`stream: upstream menolak range lanjutan (HTTP ${check.status})`);
        }
        try { await check.body?.cancel(); } catch { /* ignore */ }
      }
      pending.push({ offset: 0, last: firstEnd, resp: first });
    } else {
      try { await first.body?.cancel(); } catch { /* ignore */ }
      const requestedEnd = Math.min(start + chunkSize - 1, end);
      const resp = await chunkRequest(`bytes=${start}-${requestedEnd}`);
      const cr = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(resp.headers.get('content-range') || '');
      if (resp.status !== 206 || !cr || Number(cr[1]) !== start) {
        try { await resp.body?.cancel(); } catch { /* ignore */ }
        throw new UpstreamError(`stream: upstream menolak range lanjutan (HTTP ${resp.status})`);
      }
      pending.push({ offset: start, last: Math.min(Number(cr[2]), end), resp });
    }

    const outStatus = range ? 206 : 200;
    const contentRange = range ? `bytes ${start}-${end}/${total}` : null;
    const length = end - start + 1;
    const stream = Readable.from((async function* () {
      let offset = start;
      while (offset <= end) {
        if (clientGone) return;
        let resp;
        let last;
        if (pending.length) {
          const item = pending.shift();
          resp = item.resp;
          offset = item.offset;
          last = item.last;
        } else {
          last = Math.min(offset + chunkSize - 1, end);
          resp = await chunkRequest(`bytes=${offset}-${last}`, true);
          const cr = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(resp.headers.get('content-range') || '');
          if (resp.status !== 206 || !cr || Number(cr[1]) !== offset) {
            try { await resp.body?.cancel(); } catch { /* ignore */ }
            throw new UpstreamError(`stream: upstream chunk HTTP ${resp.status}`);
          }
          last = Math.min(Number(cr[2]), end);
        }
        const limit = Math.min(last, end) - offset + 1;
        let produced = 0;
        const reader = Readable.fromWeb(resp.body);
        for await (const piece of reader) {
          if (clientGone) return;
          if (produced >= limit) break;
          const slice = piece.length <= limit - produced ? piece : piece.subarray(0, limit - produced);
          produced += slice.length;
          yield slice;
        }
        offset = Math.min(last, end) + 1;
      }
    })());
    return { sourceStream: stream, contentType, outStatus, contentRange, length };
  };

  const openSource = async () => {
    const effectiveRange = range ? `bytes=${range.start ?? ''}-${range.end ?? ''}` : 'bytes=0-';
    let upstream = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        upstream = await fetchMediaUpstream(info.url, effectiveRange, controller.signal);
      } catch (err) {
        if (clientGone) throw err;
        upstream = null;
        if (attempt === 0) {
          info = await resolveFresh();
          continue;
        }
        throw new UpstreamError(`stream: gagal mengambil media (${err.message})`);
      }
      const retriable = upstream.status === 403 || upstream.status === 404 || upstream.status === 410;
      if (retriable && upstream.status === 403 && bigRange && upstream.redirected) {
        try { await upstream.body?.cancel(); } catch { /* ignore */ }
        upstream = null;
        break;
      }
      if (retriable && attempt === 0 && !clientGone) {
        try { await upstream.body?.cancel(); } catch { /* ignore */ }
        streamCache.delete(cacheKey);
        info = await resolveFresh();
        continue;
      }
      break;
    }

    if (bigRange && (!upstream || upstream.status === 403 || upstream.status === 404 || upstream.status === 410)) {
      if (upstream) {
        try { await upstream.body?.cancel(); } catch { /* ignore */ }
        upstream = null;
      }
      return openChunkedFallback();
    }
    if (!upstream) throw new UpstreamError('stream: upstream tidak merespons');

    const status = upstream.status;
    if (status === 416) {
      const upstreamRange = upstream.headers.get('content-range');
      try { await upstream.body?.cancel(); } catch { /* ignore */ }
      if (range && range.suffix && bigRange) return openChunkedFallback();
      return { rangeNotSatisfiable: true, contentRange: upstreamRange };
    }
    if (status !== 200 && status !== 206) {
      try { await upstream.body?.cancel(); } catch { /* ignore */ }
      throw new UpstreamError(`stream: upstream HTTP ${status}`);
    }
    const upstreamType = (upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (upstreamType && !MEDIA_TYPE_RE.test(upstreamType) && upstreamType !== 'application/octet-stream') {
      try { await upstream.body?.cancel(); } catch { /* ignore */ }
      throw new UpstreamError(`stream: upstream bukan media (${upstreamType})`);
    }
    const fallbackType = type === 'audio' ? 'audio/mp4' : 'video/mp4';
    const contentType = MEDIA_TYPE_RE.test(upstreamType) ? upstreamType : (info.contentType || fallbackType);
    const sourceStream = upstream.body ? Readable.fromWeb(upstream.body) : null;
    let outStatus = status;
    let contentRange = upstream.headers.get('content-range');
    const length = upstream.headers.get('content-length');
    if (!range && status === 206 && contentRange) {
      const match = contentRange.match(/^bytes 0-(\d+)\/(\d+)$/);
      if (match && length && Number(match[1]) + 1 === Number(length) && Number(match[1]) + 1 === Number(match[2])) {
        outStatus = 200;
        contentRange = null;
      }
    }
    return { sourceStream, contentType, outStatus, contentRange, length };
  };

  let opened = null;
  let lastError = null;
  for (let round = 0; round < 3 && !opened; round++) {
    try {
      const result = await openSource();
      if (result.rangeNotSatisfiable) {
        res.setHeader('Cache-Control', 'no-store');
        if (result.contentRange) res.setHeader('Content-Range', result.contentRange);
        res.status(416).end();
        return;
      }
      if (result.invalidRange) {
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Content-Range', `bytes */${result.total}`);
        res.status(416).end();
        return;
      }
      opened = result;
    } catch (err) {
      lastError = err;
      if (clientGone) return;
      if (engine !== 'auto') throw err;
      triedEngines.add(info.engine);
      if (triedEngines.size >= 3) throw err;
      streamCache.delete(cacheKey);
      info = await resolveFresh();
    }
  }
  if (!opened) throw lastError || new UpstreamError('stream: upstream tidak merespons');
  let { sourceStream, contentType, outStatus, contentRange, length } = opened;

  if (wantMp3) {
    res.status(200);
    setStreamHeaders(res, info, {
      inline,
      filename: mp3FilenameOf(info, videoId),
      contentType: 'audio/mpeg',
      variant: 'mp3',
      mp3Bitrate,
      acceptRanges: 'none'
    });

    if (!sourceStream) {
      res.end();
      return;
    }

    const ffmpeg = spawn(FFMPEG_BIN || 'ffmpeg', [
      '-hide_banner', '-loglevel', 'error',
      '-i', 'pipe:0',
      '-vn', '-c:a', 'libmp3lame', '-b:a', `${mp3Bitrate}k`,
      '-f', 'mp3', 'pipe:1'
    ], { stdio: ['pipe', 'pipe', 'pipe'] });
    let ffmpegErr = '';
    ffmpeg.on('error', (err) => { ffmpegErr = err.message; });
    ffmpeg.stderr.on('data', (chunk) => {
      if (ffmpegErr.length < 2000) ffmpegErr += chunk.toString();
    });
    const killFfmpeg = () => {
      if (ffmpeg.exitCode === null && !ffmpeg.killed) ffmpeg.kill('SIGKILL');
    };
    res.once('close', killFfmpeg);
    const pumpOut = new Promise((resolve, reject) => {
      let settled = false;
      const cleanup = () => {
        res.removeListener('finish', onFinish);
        res.removeListener('close', onClose);
        ffmpeg.stdout.removeListener('error', onError);
      };
      const settle = (err) => {
        if (settled) return;
        settled = true;
        cleanup();
        if (err) reject(err);
        else resolve();
      };
      const onFinish = () => settle();
      const onClose = () => settle(res.writableFinished ? null : new Error('client closed connection'));
      const onError = (err) => settle(err);
      res.once('finish', onFinish);
      res.once('close', onClose);
      ffmpeg.stdout.once('error', onError);
      ffmpeg.stdout.pipe(res);
    });
    try {
      await Promise.all([
        pipeline(sourceStream, ffmpeg.stdin),
        pumpOut
      ]);
    } catch (err) {
      if (!clientGone) {
        const detail = ffmpegErr ? ` | ${ffmpegErr.trim().slice(0, 300)}` : '';
        console.warn(`[stream] mp3 ${videoId} (${info.engine}) terputus: ${err.message}${detail}`);
        res.destroy();
      }
    } finally {
      res.removeListener('close', killFfmpeg);
      killFfmpeg();
    }
    return;
  }

  res.status(outStatus);
  setStreamHeaders(res, info, {
    inline,
    filename: sanitizeFilename(info.filename, videoId),
    contentType,
    contentLength: length || null,
    contentRange,
    acceptRanges: 'bytes'
  });

  if (!sourceStream) {
    res.end();
    return;
  }

  try {
    await pipeline(sourceStream, res);
  } catch (err) {
    if (!clientGone) {
      console.warn(`[stream] ${videoId} (${info.engine}) terputus: ${err.message}`);
      res.destroy();
    }
  }
}

router.get('/download/stream', asyncHandler(proxyStream));

router.get('/download/all', asyncHandler(async (req, res) => {
  const url = requireQuery(req.query.url || req.query.id || req.query.v, 'url');
  const videoId = extractVideoId(url);
  if (!videoId) throw new HttpError('invalid youtube url or video id', 400);
  const type = DOWNLOAD_TYPES.includes(req.query.type) ? req.query.type : 'video';
  const quality = req.query.quality ? String(req.query.quality) : null;

  const failures = [];
  for (const [engine, fn] of [['v1', downloadV1], ['v2', downloadV2], ['v3', downloadV3]]) {
    try {
      const result = await fn(url, { type, quality });
      attachProxyUrls(result, req, { engine, type, quality });
      return res.json({ success: true, winner: engine, result, failures });
    } catch (err) {
      failures.push({ engine, error: err.message });
    }
  }
  throw new UpstreamError('all download engines failed', failures);
}));

export default router;
