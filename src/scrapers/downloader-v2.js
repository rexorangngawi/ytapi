import { extractVideoId, httpJson, HttpError, UpstreamError } from '../lib/http.js';

const PLAYER_URL = 'https://www.youtube.com/youtubei/v1/player?prettyPrint=false';

const CLIENTS = {
  vr: {
    name: 'ANDROID_VR',
    id: '28',
    version: '1.61.48',
    userAgent: 'com.google.android.apps.youtube.vr.oculus/1.61.48 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip',
    extra: {
      deviceMake: 'Oculus',
      deviceModel: 'Quest 3',
      androidSdkVersion: 32,
      osName: 'Android',
      osVersion: '12L'
    }
  },
  ios: {
    name: 'IOS',
    id: '5',
    version: '21.03.38',
    userAgent: 'com.google.ios.youtube/21.03.38 (iPhone16,2; U; CPU iOS 18_1_0 like Mac OS X;)',
    extra: {
      deviceModel: 'iPhone16,2',
      osName: 'iPhone',
      osVersion: '18.1.0.22B83'
    }
  }
};

function containerOf(mimeType, isAudio) {
  if (mimeType.startsWith('audio/webm') || mimeType.startsWith('video/webm')) return 'webm';
  if (mimeType.startsWith('audio/mp4') || mimeType.startsWith('video/mp4')) return isAudio ? 'm4a' : 'mp4';
  if (mimeType.startsWith('audio/')) return mimeType.split('/')[1].split(';')[0];
  if (mimeType.startsWith('video/')) return mimeType.split('/')[1].split(';')[0];
  return null;
}

const VIDEO_CODEC_RE = /^(avc|vp0?8|vp0?9|av01|hev1|hvc1|dvh1|dvhe|mp4v)/i;
const AUDIO_CODEC_RE = /^(mp4a|opus|vorbis|ac-3|ec-3|flac|mp3|pcm)/i;

function codecList(codecs) {
  return String(codecs || '').split(',').map((c) => c.trim()).filter(Boolean);
}

function mapFormat(raw) {
  const mimeType = raw.mimeType || '';
  const codecs = mimeType.match(/codecs="([^"]+)"/)?.[1] ?? null;
  const codecParts = codecList(codecs);
  const isAudio = mimeType.startsWith('audio/');
  const isVideo = mimeType.startsWith('video/');
  const hasAudioTrack = isAudio
    || Boolean(raw.audioQuality)
    || Boolean(raw.audioChannels)
    || codecParts.some((c) => AUDIO_CODEC_RE.test(c));
  const hasVideoTrack = isVideo
    || Boolean(raw.hasVideo)
    || codecParts.some((c) => VIDEO_CODEC_RE.test(c));
  const bytes = raw.contentLength ? Number(raw.contentLength) : null;
  return {
    itag: raw.itag ?? null,
    mimeType: mimeType || null,
    container: containerOf(mimeType, isAudio),
    codecs,
    quality: raw.qualityLabel || raw.audioQuality || raw.quality || null,
    height: raw.height ? Number(raw.height) : null,
    width: raw.width ? Number(raw.width) : null,
    fps: raw.fps ? Number(raw.fps) : null,
    bitrate: raw.bitrate ? Number(raw.bitrate) : null,
    bitrateKbps: raw.bitrate ? Math.round(Number(raw.bitrate) / 1000) : null,
    audioBitrate: raw.audioBitrate ? Number(raw.audioBitrate) : null,
    audioQuality: raw.audioQuality || null,
    audioSampleRate: raw.audioSampleRate ? Number(raw.audioSampleRate) : null,
    audioChannels: raw.audioChannels ?? null,
    contentLength: bytes,
    sizeMb: bytes ? Number((bytes / 1048576).toFixed(2)) : null,
    approxDurationMs: raw.approxDurationMs ? Number(raw.approxDurationMs) : null,
    hasVideo: hasVideoTrack,
    hasAudio: hasAudioTrack,
    muxed: hasVideoTrack && hasAudioTrack,
    url: raw.url || null
  };
}

async function fetchPlayer(client, videoId) {
  const data = await httpJson(PLAYER_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-YouTube-Client-Name': client.id,
      'X-YouTube-Client-Version': client.version,
      'User-Agent': client.userAgent,
      Origin: 'https://www.youtube.com',
      Referer: 'https://www.youtube.com/'
    },
    body: JSON.stringify({
      context: {
        client: {
          clientName: client.name,
          clientVersion: client.version,
          hl: 'en',
          gl: 'US',
          userAgent: client.userAgent,
          ...client.extra
        },
        user: { lockedSafetyMode: false },
        request: { useSsl: true }
      },
      videoId,
      contentCheckOk: true,
      racyCheckOk: true,
      playbackContext: { contentPlaybackContext: { html5Preference: 'HTML5_PREF_WANTS' } }
    }),
    timeout: 20000,
    retries: 1,
    tag: `innertube-${client.name.toLowerCase()}`
  });
  const playability = data?.playabilityStatus || {};
  if (playability.status && playability.status !== 'OK') {
    const codes = { UNPLAYABLE: 403, LOGIN_REQUIRED: 403, ERROR: 404, LIVE_STREAM_OFFLINE: 404 };
    throw new HttpError(playability.reason || `Playability status ${playability.status}`, codes[playability.status] ?? 502);
  }
  if (!data?.streamingData) {
    throw new UpstreamError(`innertube-${client.name.toLowerCase()}: streaming data kosong`);
  }
  const rawFormats = [
    ...(data.streamingData.formats || []),
    ...(data.streamingData.adaptiveFormats || [])
  ];
  return {
    client,
    details: data.videoDetails || {},
    streamingData: data.streamingData,
    formats: rawFormats.map(mapFormat).filter((format) => format.url)
  };
}

function wantedHeight(quality) {
  if (quality == null) return null;
  const match = String(quality).match(/(\d{2,4})/);
  return match ? parseInt(match[1], 10) : null;
}

function wantedKbps(quality) {
  if (quality == null) return null;
  const match = String(quality).match(/(\d{2,4})/);
  return match ? parseInt(match[1], 10) : null;
}

function pickVideo(formats, quality, preferMuxed = false) {
  let videos = formats.filter((format) => format.hasVideo);
  if (!videos.length) return null;
  if (preferMuxed) {
    const muxed = videos.filter((format) => format.hasAudio);
    if (muxed.length) videos = muxed;
  }
  const height = wantedHeight(quality);
  const byBest = (a, b) => (b.height || 0) - (a.height || 0)
    || Number(b.hasAudio) - Number(a.hasAudio)
    || (b.bitrate || 0) - (a.bitrate || 0);
  if (height == null) return [...videos].sort(byBest)[0];

  const exact = videos.filter((format) => format.height === height);
  if (exact.length) return exact.sort(byBest)[0];

  const lower = videos.filter((format) => format.height && format.height < height);
  if (lower.length) return lower.sort(byBest)[0];

  const above = videos.filter((format) => format.height && format.height > height);
  return above.sort((a, b) => (a.height || 0) - (b.height || 0) || byBest(a, b))[0];
}

function pickAudio(formats, quality) {
  const audioOnly = formats.filter((format) => format.hasAudio && !format.hasVideo);
  const audio = audioOnly.length ? audioOnly : formats.filter((format) => format.hasAudio);
  if (!audio.length) return null;
  const kbps = wantedKbps(quality);
  const rate = (format) => format.bitrateKbps || Math.round((format.audioBitrate || 0) / 1000);
  if (kbps == null) return [...audio].sort((a, b) => rate(b) - rate(a))[0];
  return [...audio].sort((a, b) => Math.abs(rate(a) - kbps) - Math.abs(rate(b) - kbps) || rate(b) - rate(a))[0];
}

function baseName(title, videoId) {
  const clean = String(title || videoId).replace(/[^\w\s.-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80);
  return clean || videoId;
}

function expiresAt(seconds) {
  return seconds ? new Date(Date.now() + seconds * 1000).toISOString() : null;
}

export async function downloadV2(urlOrId, options = {}) {
  const { type = 'video', quality = null, preferMuxed = false } = options;
  const videoId = extractVideoId(urlOrId);
  if (!videoId) throw new UpstreamError('invalid youtube url or video id');
  const isVideo = type !== 'audio';

  const order = isVideo ? [CLIENTS.vr, CLIENTS.ios] : [CLIENTS.ios, CLIENTS.vr];
  const failures = [];
  let player = null;
  let error = null;
  for (const client of order) {
    try {
      player = await fetchPlayer(client, videoId);
      if (player.formats.length) break;
      failures.push({ client: client.name, error: 'no formats' });
      player = null;
    } catch (err) {
      error = err;
      failures.push({ client: client.name, error: err.message });
      player = null;
    }
  }
  if (!player) {
    if (error instanceof HttpError && error.status < 500) throw error;
    throw new UpstreamError('innertube: semua client gagal memuat player', { attempts: failures });
  }

  const expiresInSeconds = player.streamingData.expiresInSeconds
    ? Number(player.streamingData.expiresInSeconds)
    : null;
  const details = player.details;
  const title = details.title || null;
  const name = baseName(title, videoId);

  const chosen = isVideo ? pickVideo(player.formats, quality, preferMuxed) : pickAudio(player.formats, quality);
  if (!chosen) {
    throw new UpstreamError(`innertube: tidak ada format ${isVideo ? 'video' : 'audio'} yang tersedia`);
  }

  const companionAudio = isVideo && !chosen.hasAudio
    ? pickAudio(player.formats, null)
    : null;
  const requestedQuality = quality == null ? null : String(quality);
  const resolvedQuality = isVideo
    ? (chosen.height ? `${chosen.height}p` : chosen.quality)
    : `${chosen.bitrateKbps || '?'}kbps`;

  const download = {
    url: chosen.url,
    filename: `${name}.${chosen.container || (isVideo ? 'mp4' : 'm4a')}`,
    contentType: chosen.mimeType ? chosen.mimeType.split(';')[0].trim() : null,
    sizeBytes: chosen.contentLength,
    sizeMb: chosen.sizeMb,
    expiresInSeconds,
    expiresAt: expiresAt(expiresInSeconds),
    muxed: Boolean(chosen.hasVideo && chosen.hasAudio),
    videoOnly: Boolean(chosen.hasVideo && !chosen.hasAudio)
  };

  const result = {
    engine: 'v2',
    engineName: 'InnerTube Player',
    videoId,
    title,
    author: details.author || null,
    durationSeconds: details.lengthSeconds ? Number(details.lengthSeconds) : null,
    thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    requested: { type: isVideo ? 'video' : 'audio', quality: requestedQuality },
    resolved: {
      client: player.client.name,
      itag: chosen.itag,
      container: chosen.container,
      codecs: chosen.codecs,
      quality: resolvedQuality,
      height: chosen.height,
      width: chosen.width,
      fps: chosen.fps,
      bitrateKbps: chosen.bitrateKbps,
      audioQuality: chosen.audioQuality,
      audioSampleRate: chosen.audioSampleRate,
      muxed: Boolean(chosen.hasVideo && chosen.hasAudio),
      fallback: isVideo
        ? (wantedHeight(requestedQuality) != null && chosen.height !== wantedHeight(requestedQuality))
        : (wantedKbps(requestedQuality) != null && chosen.bitrateKbps !== wantedKbps(requestedQuality))
    },
    format: {
      itag: chosen.itag,
      mimeType: chosen.mimeType,
      container: chosen.container,
      codecs: chosen.codecs,
      quality: chosen.quality,
      height: chosen.height,
      fps: chosen.fps,
      bitrateKbps: chosen.bitrateKbps,
      audioBitrate: chosen.audioBitrate,
      contentLength: chosen.contentLength,
      hasVideo: chosen.hasVideo,
      hasAudio: chosen.hasAudio
    },
    download
  };

  if (companionAudio) {
    result.audio = {
      itag: companionAudio.itag,
      container: companionAudio.container,
      codecs: companionAudio.codecs,
      bitrateKbps: companionAudio.bitrateKbps,
      audioQuality: companionAudio.audioQuality,
      contentType: companionAudio.mimeType ? companionAudio.mimeType.split(';')[0].trim() : null,
      sizeBytes: companionAudio.contentLength,
      sizeMb: companionAudio.sizeMb,
      filename: `${name}.${companionAudio.container || 'm4a'}`,
      url: companionAudio.url
    };
  }

  return result;
}

export { extractVideoId };
