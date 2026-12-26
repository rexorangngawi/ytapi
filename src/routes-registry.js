export const routes = [];

const API_PREFIX = '/api';

export function route(method, path, description, params, example) {
  routes.push({ method, path: API_PREFIX + path, description, params, example });
  return path;
}

route('GET', '/', 'API information and endpoint list', [], {
  request: 'GET /api/',
  response: '{ success, name, version, endpoints: [...] }'
});

route('GET', '/health', 'Health check with cache stats', [], {
  request: 'GET /api/health',
  response: '{ success, uptime, cache: { entries, hits, misses } }'
});

route('GET', '/search', 'YouTube search (all types combined)', [
  { name: 'q', required: true, type: 'string', description: 'Search query' },
  { name: 'gl', required: false, type: 'string', description: 'Geo region code, default ID' },
  { name: 'hl', required: false, type: 'string', description: 'Language code, default en' }
], {
  request: 'GET /api/search?q=lofi hip hop',
  response: '{ success, query, type: "all", total, results: [ { type: video|playlist|channel|short, ... } ] }'
});

route('GET', '/search/video', 'YouTube search videos only', [
  { name: 'q', required: true, type: 'string', description: 'Search query' },
  { name: 'gl', required: false, type: 'string', description: 'Geo region code' },
  { name: 'hl', required: false, type: 'string', description: 'Language code' }
], {
  request: 'GET /api/search/video?q=lofi hip hop',
  response: '{ success, query, type: "video", total, results: [ { videoId, title, author, views, duration, thumbnail, ... } ] }'
});

route('GET', '/search/channel', 'YouTube search channels only', [
  { name: 'q', required: true, type: 'string', description: 'Search query' }
], {
  request: 'GET /api/search/channel?q=lofi girl',
  response: '{ success, query, type: "channel", total, results: [ { channelId, name, handle, subscribers, thumbnail, ... } ] }'
});

route('GET', '/search/playlist', 'YouTube search playlists only', [
  { name: 'q', required: true, type: 'string', description: 'Search query' }
], {
  request: 'GET /api/search/playlist?q=lofi 2024',
  response: '{ success, query, type: "playlist", total, results: [ { playlistId, title, videoCount, thumbnail, ... } ] }'
});

route('GET', '/search/shorts', 'YouTube search shorts only', [
  { name: 'q', required: true, type: 'string', description: 'Search query' }
], {
  request: 'GET /api/search/shorts?q=funny cats',
  response: '{ success, query, type: "shorts", total, results: [ { videoId, title, views, thumbnail } ] }'
});

route('GET', '/video', 'Video details (title, description, likes, channel, related, chapters)', [
  { name: 'id', required: true, type: 'string', description: 'Video ID or URL' }
], {
  request: 'GET /api/video?id=dQw4w9WgXcQ',
  response: '{ success, video: { videoId, title, description, views, likes, channel, related, chapters, ... } }'
});

route('GET', '/video/comments', 'Video comments (paginated)', [
  { name: 'id', required: true, type: 'string', description: 'Video ID or URL' },
  { name: 'continuation', required: false, type: 'string', description: 'Continuation token from previous response' }
], {
  request: 'GET /api/video/comments?id=dQw4w9WgXcQ',
  response: '{ success, videoId, total, comments: [ { author, text, likes, replies } ], continuation }'
});

route('GET', '/channel', 'Channel details (about, links, subscribers)', [
  { name: 'id', required: true, type: 'string', description: 'Channel ID, @handle, or URL' }
], {
  request: 'GET /api/channel?id=@MrBeast',
  response: '{ success, channel: { channelId, name, description, subscribers, links, ... } }'
});

route('GET', '/channel/videos', 'Channel videos tab', [
  { name: 'id', required: true, type: 'string', description: 'Channel ID, @handle, or URL' },
  { name: 'tab', required: false, type: 'string', description: 'videos | shorts | streams, default videos' }
], {
  request: 'GET /api/channel/videos?id=@MrBeast',
  response: '{ success, channelId, tab, total, videos: [ { videoId, title, views, duration, ... } ], continuation }'
});

route('GET', '/playlist', 'Playlist details with videos', [
  { name: 'id', required: true, type: 'string', description: 'Playlist ID or URL' }
], {
  request: 'GET /api/playlist?id=PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI',
  response: '{ success, playlist: { playlistId, title, owner, videoCount, videos: [...], continuation } }'
});

route('GET', '/trending', 'YouTube trending feed', [
  { name: 'region', required: false, type: 'string', description: 'Region code (ID, US, GB, JP), default ID' }
], {
  request: 'GET /api/trending?region=ID',
  response: '{ success, region, total, videos: [ { videoId, title, author, views, ... } ] }'
});

route('GET', '/music/search', 'YouTube Music search with filters', [
  { name: 'q', required: true, type: 'string', description: 'Search query' },
  { name: 'filter', required: false, type: 'string', description: 'all | songs | videos | albums | artists | playlists | community_playlists | featured_playlists | podcasts | episodes | profiles' },
  { name: 'continuation', required: false, type: 'string', description: 'Continuation token for next page' }
], {
  request: 'GET /api/music/search?q=coldplay&filter=songs',
  response: '{ success, query, filter, topResult, results: [ { type: song|video|album|artist|playlist, id, title, artists, ... } ], continuation }'
});

route('GET', '/music/suggestions', 'YouTube Music search suggestions', [
  { name: 'q', required: true, type: 'string', description: 'Partial query' }
], {
  request: 'GET /api/music/suggestions?q=cold',
  response: '{ success, query, total, suggestions: [ { query } ] }'
});

route('GET', '/music/song', 'Song detail with lyrics, related, queue and stream data', [
  { name: 'id', required: true, type: 'string', description: 'Video ID' },
  { name: 'lyrics', required: false, type: 'string', description: 'false to skip lyrics fetch' }
], {
  request: 'GET /api/music/song?id=9qnqYL0eNNI',
  response: '{ success, song: { id, title, artists, album, lyrics, related, upNext, stream } }'
});

route('GET', '/music/artist', 'Artist page (songs, albums, singles, related)', [
  { name: 'id', required: true, type: 'string', description: 'Artist browse ID (UC...)' }
], {
  request: 'GET /api/music/artist?id=UCIaFw5VBEK8qaW6nRpx_qnw',
  response: '{ success, artist: { id, name, description, subscribers, sections } }'
});

route('GET', '/music/album', 'Album detail with tracks', [
  { name: 'id', required: true, type: 'string', description: 'Album browse ID (MPREb...)' },
  { name: 'continuation', required: false, type: 'string', description: 'Continuation token' }
], {
  request: 'GET /api/music/album?id=MPREb_oBucXyijinj',
  response: '{ success, album: { type, id, title, year, trackCount, tracks, ... } }'
});

route('GET', '/music/playlist', 'Music playlist detail with tracks', [
  { name: 'id', required: true, type: 'string', description: 'Playlist ID (PL...)' },
  { name: 'continuation', required: false, type: 'string', description: 'Continuation token' }
], {
  request: 'GET /api/music/playlist?id=PLfOOT_t91UDhq6JJO_U4PqqcBISJvJP1W',
  response: '{ success, playlist: { id, title, trackCount, tracks, ... } }'
});

route('GET', '/music/home', 'YouTube Music home feed', [], {
  request: 'GET /api/music/home',
  response: '{ success, sections: [ { title, items } ] }'
});

route('GET', '/music/explore', 'YouTube Music explore feed', [], {
  request: 'GET /api/music/explore',
  response: '{ success, sections: [ { title, items } ] }'
});

route('GET', '/music/charts', 'YouTube Music charts', [], {
  request: 'GET /api/music/charts',
  response: '{ success, sections: [ { title, items } ] }'
});

route('GET', '/music/moods', 'Moods and genres with browse params', [], {
  request: 'GET /api/music/moods',
  response: '{ success, total, moods: [ { name, browseId, params } ] }'
});

route('GET', '/music/mood', 'Playlists for a mood or genre', [
  { name: 'browseId', required: true, type: 'string', description: 'Mood browse ID from /music/moods' },
  { name: 'params', required: true, type: 'string', description: 'Mood params from /music/moods' }
], {
  request: 'GET /api/music/mood?browseId=FEmusic_moods_and_genres_category&params=...',
  response: '{ success, sections: [ { title, items } ] }'
});

route('GET', '/music/stream', 'Direct audio and video stream URLs for a track (IOS player)', [
  { name: 'id', required: true, type: 'string', description: 'Video ID' }
], {
  request: 'GET /api/music/stream?id=9qnqYL0eNNI',
  response: '{ success, track: { id, title, bestAudio, audio: [...], video: [...], expiresAt } }'
});

route('GET', '/music/audio', 'Best audio stream only', [
  { name: 'id', required: true, type: 'string', description: 'Video ID' }
], {
  request: 'GET /api/music/audio?id=9qnqYL0eNNI',
  response: '{ success, track: { id, title, best, audio: [...] } }'
});

route('GET', '/music/lyrics', 'Song lyrics (plain + synced) via LRCLIB, fallback lyrics.ovh', [
  { name: 'artist', required: true, type: 'string', description: 'Artist name' },
  { name: 'title', required: true, type: 'string', description: 'Track title' },
  { name: 'album', required: false, type: 'string', description: 'Album name (optional, helps LRCLIB matching)' }
], {
  request: 'GET /api/music/lyrics?artist=Coldplay&title=Viva%20la%20Vida',
  response: '{ success, lyrics: { title, artist, album, duration, plainLyrics, syncedLyrics, source } }'
});

route('GET', '/music/bgplaylist', 'Background music playlist ids for the website player (random order, client picks)', [], {
  request: 'GET /api/music/bgplaylist',
  response: '{ success, total, tracks: [ { id, label } ] }'
});

route('GET', '/download/v1', 'Downloader V1 via @distube/ytdl-core', [
  { name: 'url', required: true, type: 'string', description: 'YouTube video URL or ID' },
  { name: 'type', required: false, type: 'string', description: 'video | audio, default video' },
  { name: 'quality', required: false, type: 'string', description: 'e.g. 720 for video, 128 for audio bitrate' }
], {
  request: 'GET /api/download/v1?url=https://youtu.be/dQw4w9WgXcQ&type=video&quality=720',
  response: '{ success, engine: "v1", videoId, title, format: {...}, download: { url, proxyUrl, sizeMb, expiresInSeconds } }'
});

route('GET', '/download/v2', 'Downloader V2 via YouTube InnerTube player (iOS / Android VR clients)', [
  { name: 'url', required: true, type: 'string', description: 'YouTube video URL or ID' },
  { name: 'type', required: false, type: 'string', description: 'video | audio, default video' },
  { name: 'quality', required: false, type: 'string', description: 'height like 720 or 720p for video, kbps like 128 for audio' }
], {
  request: 'GET /api/download/v2?url=https://youtu.be/dQw4w9WgXcQ&type=audio&quality=320',
  response: '{ success, engine: "v2", videoId, resolved: { client, itag, quality, muxed, fallback }, download: { url, proxyUrl, filename, sizeMb }, audio: { url, proxyUrl } | null }'
});

route('GET', '/download/v3', 'Downloader V3 via SnapYT (formats listing)', [
  { name: 'url', required: true, type: 'string', description: 'YouTube video URL or ID' },
  { name: 'type', required: false, type: 'string', description: 'video | audio, default video' },
  { name: 'quality', required: false, type: 'string', description: 'e.g. 720p or 320 (kbps)' }
], {
  request: 'GET /api/download/v3?url=https://youtu.be/dQw4w9WgXcQ&type=video',
  response: '{ success, engine: "v3", videoId, title, resolved, download: { url, proxyUrl, filename }, availableFormats }'
});

route('GET', '/download/stream', 'Stream or download media through the server (Range supported, user-accessible for IP-bound googlevideo URLs)', [
  { name: 'id', required: true, type: 'string', description: 'YouTube video URL or ID (alias: url, v)' },
  { name: 'type', required: false, type: 'string', description: 'video | audio, default video' },
  { name: 'quality', required: false, type: 'string', description: 'e.g. 360, 720p for video; kbps 64-320 for mp3' },
  { name: 'engine', required: false, type: 'string', description: 'auto | v1 | v2 | v3, default auto (prefers muxed video+audio and falls back across engines)' },
  { name: 'format', required: false, type: 'string', description: 'mp3 to transcode audio to MP3 (alias: type=mp3)' },
  { name: 'bitrate', required: false, type: 'string', description: 'MP3 bitrate in kbps: 64, 96, 128, 160, 192, 256, 320 (default 320)' },
  { name: 'inline', required: false, type: 'string', description: '1 to serve inline instead of attachment' }
], {
  request: 'GET /api/download/stream?id=dQw4w9WgXcQ&format=mp3&bitrate=192',
  response: 'binary media stream; headers: Content-Type, Content-Length, Content-Range, Accept-Ranges, Content-Disposition, X-Download-Engine, X-Download-Itag, X-Download-Quality, X-Download-Muxed; MP3 mode adds X-Download-Format, X-Download-Bitrate'
});

route('GET', '/download/all', 'Try all three downloaders, first success wins', [
  { name: 'url', required: true, type: 'string', description: 'YouTube video URL or ID' },
  { name: 'type', required: false, type: 'string', description: 'video | audio, default video' }
], {
  request: 'GET /api/download/all?url=https://youtu.be/dQw4w9WgXcQ&type=audio',
  response: '{ success, winner: "v1", result: {...}, failures: [...] }'
});
