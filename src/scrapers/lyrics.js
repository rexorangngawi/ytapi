import { httpFetch, HttpError } from '../lib/http.js';

const UA = 'simple-ytapi/1.0 (https://github.com/rexorangngawi/simpel-ytapi)';

async function fetchLrclib(artist, title, album) {
  const params = new URLSearchParams({
    artist_name: artist,
    track_name: title,
    ...(album ? { album_name: album } : {}),
  });

  const res = await httpFetch(`https://lrclib.net/api/get?${params.toString()}`, {
    headers: {
      'User-Agent': UA,
      'Accept': 'application/json',
    },
    timeout: 15000,
    retries: 0,
    tag: 'lyrics:lrclib',
  });

  if (res.status === 404) return null;
  if (!res.ok) throw new HttpError(`lrclib: HTTP ${res.status}`, 502);

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('text/html')) return null;

  const data = await res.json().catch(() => null);
  if (!data) return null;

  const plainLyrics = typeof data.plainLyrics === 'string' ? data.plainLyrics.trim() || null : null;
  const syncedLyrics = typeof data.syncedLyrics === 'string' ? data.syncedLyrics.trim() || null : null;

  if (!plainLyrics && !syncedLyrics) return null;

  return {
    title: data.trackName ?? title,
    artist: data.artistName ?? artist,
    album: data.albumName ?? null,
    duration: Number.isFinite(data.duration) ? data.duration : null,
    plainLyrics,
    syncedLyrics,
    source: 'lrclib',
  };
}

async function fetchLyricsOvh(artist, title) {
  const url = `https://api.lyrics.ovh/v1/${encodeURIComponent(artist)}/${encodeURIComponent(title)}`;
  const res = await httpFetch(url, {
    headers: { 'User-Agent': UA },
    timeout: 15000,
    retries: 0,
    tag: 'lyrics:lyricsovh',
  });

  if (!res.ok) return null;

  const data = await res.json().catch(() => null);
  if (!data || !data.lyrics || data.error) return null;

  const plainLyrics = String(data.lyrics).trim() || null;
  if (!plainLyrics) return null;

  return {
    title,
    artist,
    album: null,
    duration: null,
    plainLyrics,
    syncedLyrics: null,
    source: 'lyricsovh',
  };
}

export async function fetchLyrics(artist, title, album = '') {
  try {
    const result = await fetchLrclib(artist, title, album);
    if (result) return result;
  } catch { /* fallback next */ }

  try {
    const result = await fetchLyricsOvh(artist, title);
    if (result) return result;
  } catch { /* fallback exhausted */ }

  return null;
}
