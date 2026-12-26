# simple-ytapi

Fast scraping-based REST API for YouTube by Rex: search, video metadata, channels, playlists, trending, YouTube Music, and three download engines. Node.js 24 (ESM) + Express.js, four runtime dependencies, built for free container hosts (Northflank Developer Sandbox, Railway, Render).

## Features

- YouTube search: all, video, channel, playlist, shorts
- Video details with description, likes, related videos, chapters, comments (paginated)
- Channel details and channel videos / shorts / streams tabs
- Playlist details with video list
- Trending feed per region
- YouTube Music: search (10 filters), song with lyrics and stream URLs, artist, album, playlist, home, explore, charts, moods, suggestions
- Downloaders: V1 `@distube/ytdl-core`, V2 YouTube InnerTube player (iOS / Android VR clients), V3 SnapYT (format listing), plus `/download/all` fallback chain
- Shareable media proxy `GET /api/download/stream`: Range support, muxed MP4 preference, in-memory resolution cache, per-IP and global concurrency caps, SSRF host allowlist, and real MP3 transcoding (`format=mp3`, 64-320 kbps) via ffmpeg
- API key auth (multi-key, timing-safe compare), rate limiting, strict Helmet CSP (no inline scripts/styles), CORS, method guard, input validation, JSON escaping, noindex/robots, centralized error handling, process-level crash guards
- Editorial landing page and interactive docs with live tester, logo/favicon, dark mode, and a lightweight animated groove background (pure CSS transforms)

## Quick start

    cp .env.example .env
    npm install
    npm start

Server runs on `PORT` (default 3000). Landing page: `http://localhost:3000/`. Interactive documentation and API tester: `http://localhost:3000/docs`.

## Pterodactyl (Node.js egg) + Cloudflare Tunnel

One start command runs everything: API, Cloudflare Tunnel and ffmpeg. No extra processes or Docker needed.

1. Upload the project, set the Node.js image to 24 or newer.
2. Panel variables: `JS_FILE=src/server.js`, `FORCE_INSTALL=1` for the first start only.
3. Create `.env` (see `.env.example`), at minimum `API_KEYS=your-key`.
4. Start the server.

### Tunnel modes (`CF_TUNNEL` in `.env`)

| Value | Result |
|---|---|
| `false` | Free quick tunnel. Random `*.trycloudflare.com` URL that changes on every restart. |
| `true` | Your own domain from `CF_DOMAIN` (e.g. `yt.apime.cyou`), stable across restarts. |
| `off` | No tunnel. |
| empty | Auto: own domain if already set up, quick tunnel inside Pterodactyl, otherwise off. |

### First start with `CF_TUNNEL=true`

The domain must already be on Cloudflare DNS. Then:

1. `.env`: `CF_TUNNEL=true` and `CF_DOMAIN=yt.apime.cyou`.
2. Start the server. After the status box the console prints a `➜ Login` link. The console wraps long links, so the same link is saved in `cf.txt` (Files tab, copy it from there). The file is deleted after login.
3. Open it, log in to Cloudflare, pick the domain, Authorize.
4. The server creates the tunnel, saves `.cloudflared/credentials.json`, adds the DNS CNAME and connects. Console shows `✔ Tunnel domain tunnel connected`.

Next starts skip all of that. Change `CF_DOMAIN` later and the DNS record is updated on the next start. If the DNS record already exists, delete it in Cloudflare DNS or set `CF_OVERWRITE_DNS=true`. Back up `.cloudflared/credentials.json`, it is the tunnel key. `npm run cf:setup` runs the same setup manually.

`BASE_URL` is optional: link previews use `CF_DOMAIN` (true) or the tunnel URL (false).

Other notes:

- Port comes from `PORT`, otherwise Pterodactyl's `SERVER_PORT`.
- `cloudflared` is auto-downloaded to `./bin` on first run and supervised with auto-restart.
- ffmpeg: `FFMPEG_PATH`, then `ffmpeg-static`, then system `ffmpeg`.

## Configuration (.env)

| Variable | Default | Description |
|---|---|---|
| `PORT` | 3000 | Server port (falls back to `SERVER_PORT`) |
| `BASE_URL` | (auto) | Public URL used in link previews and the sample curl. Empty = taken from the request host |
| `API_KEYS` | (empty = auth off) | Comma-separated API keys. Leave empty to disable auth |
| `RATE_LIMIT_WINDOW_MS` | 60000 | Rate limit window |
| `RATE_LIMIT_MAX` | 60 | Max requests per IP per window |
| `CACHE_TTL_MS` | 300000 | Cache TTL for scrape results |
| `CACHE_MAX_ENTRIES` | 500 | LRU cache size |
| `DEFAULT_REGION` | ID | Default gl/region for search and trending |
| `CORS_ORIGIN` | * | Comma-separated allowed origins, or * |
| `LOG_LEVEL` | info | info or warn |

## Authentication

Send the key in any of:

    X-API-Key: <key>
    Authorization: Bearer <key>
    ?api_key=<key>

All API endpoints live under the `/api` prefix. Health check `/api/health` and docs `/docs` do not require a key.

## Endpoints

General:

    GET /api/                      API info and endpoint list
    GET /api/health                Health check with cache stats

Search:

    GET /api/search?q=             All result types
    GET /api/search/video?q=       Videos only
    GET /api/search/channel?q=     Channels only
    GET /api/search/playlist?q=    Playlists only
    GET /api/search/shorts?q=      Shorts only

YouTube data:

    GET /api/video?id=             Video details (id = video ID or URL)
    GET /api/video/comments?id=    Comments (use continuation for next page)
    GET /api/channel?id=           Channel details (id = UC..., @handle, or URL)
    GET /api/channel/videos?id=    Channel tab videos (tab=videos|shorts|streams)
    GET /api/playlist?id=          Playlist details
    GET /api/trending?region=      Trending feed (region default ID)

YouTube Music:

    GET /api/music/search?q=&filter=   filter: songs videos albums artists playlists
                                   community_playlists featured_playlists podcasts
                                   episodes profiles
    GET /api/music/suggestions?q=      Search suggestions
    GET /api/music/song?id=            Song detail with lyrics, queue, related, stream
    GET /api/music/artist?id=          Artist page (UC...)
    GET /api/music/album?id=           Album tracks (MPREb...)
    GET /api/music/playlist?id=        Music playlist tracks (PL...)
    GET /api/music/home                Home feed
    GET /api/music/explore             Explore feed
    GET /api/music/charts              Charts
    GET /api/music/moods               Moods and genres
    GET /api/music/mood?browseId=&params=   Playlists for one mood
    GET /api/music/stream?id=          Direct audio/video stream URLs (IOS player)
    GET /api/music/audio?id=           Best audio stream only

Downloaders:

    GET /api/download/v1?url=&type=&quality=   @distube/ytdl-core
    GET /api/download/v2?url=&type=&quality=   InnerTube Player (IOS / Android VR)
    GET /api/download/v3?url=&type=&quality=   SnapYT
    GET /api/download/stream?id=&type=&quality=&engine=&format=&bitrate=&inline=
                                               proxy / stream / transcode media through this server
    GET /api/download/all?url=&type=           first engine that succeeds

`type` = `video` or `audio` (or `mp3`). `quality` examples: `720` for video height, `128` for audio bitrate, `720p` accepted on V3. On `/download/stream`, `format=mp3` transcodes audio to MP3 using `bitrate` 64/96/128/160/192/256/320 (default 320); this needs `ffmpeg` with `libmp3lame` on `PATH` (installed in the bundled Dockerfile, present on this host).

Stream URL notes:

- V1/V2 direct URLs expire after ~6 hours and googlevideo URLs are tied to the requesting server IP, so they may not open from a user's browser. Every download response includes `download.proxyUrl` (and `download.mp3ProxyUrl` for audio, plus `audio.proxyUrl` / `audio.mp3ProxyUrl` companions) pointing at `/api/download/stream` on the same host.
- `/api/download/stream` supports Range requests (206/416), prefers muxed video+audio MP4 (typically 360p on V2), falls back across engines, blocks non-allowlisted hosts (SSRF), caps concurrent streams, and returns `X-Download-Engine`, `X-Download-Itag`, `X-Download-Quality`, `X-Download-Muxed`, `X-Download-Format`, `X-Download-Bitrate` headers.
- V3 audio from SnapYT can be served as webm; ask for `format=mp3` when a real MP3 container is required.
- Security headers are strict: assets are served from `/assets` with `script-src 'self'` / `style-src 'self'`, no inline CSS or JS, `/api` responses carry `X-Robots-Tag: noindex, nofollow`, `robots.txt` disallows crawling, and non-GET/HEAD/OPTIONS requests get 405.

## Example

    curl -H "X-API-Key: YOUR_KEY" "http://localhost:3000/api/search/video?q=lofi"

    curl -H "X-API-Key: YOUR_KEY" "http://localhost:3000/api/download/v2?url=https://youtu.be/dQw4w9WgXcQ&type=audio&quality=320"

    curl -r 0-2047 -o clip.mp4 "http://localhost:3000/api/download/stream?id=dQw4w9WgXcQ&type=video"

    curl -o track.mp3 "http://localhost:3000/api/download/stream?id=dQw4w9WgXcQ&format=mp3&bitrate=192"

## Deploy to Northflank (recommended, free and always-on)

1. Push this folder to a GitHub repo
2. Northflank: create a project, then run the bundled template `northflank.template.json` (Templates, paste or via CLI):

       nf template run --file northflank.template.json \
         --argument GIT_ACCOUNT=<github-user> \
         --argument GIT_REPO=https://github.com/<github-user>/<repo> \
         --argument API_KEYS=<your-key>

   The template creates one Combined service (build + deploy) named simple-ytapi: Dockerfile build (node:24-alpine), deploy plan nf-compute-10, public port 3000, health check `/api/health`, runtime variables from the API_KEYS/DEFAULT_REGION arguments.
3. Manual alternative: create a Combined service, select the repo, build type Dockerfile, add a public port on 3000, and add the runtime variables (`API_KEYS` required, see Configuration above).

## Deploy to Railway (alternative)

1. Push this folder to a GitHub repo
2. railway.app: New Project, Deploy from repo (NIXPACKS builder is preconfigured in `railway.json`)
3. Variables: set `API_KEYS` (required in production), optional `DEFAULT_REGION`, `RATE_LIMIT_MAX`
4. Health check path `/health` is preconfigured

Memory footprint: ~90 MB RSS baseline, no native builds, no headless browser.

## Project structure

    public/assets/
      base.css             Shared tokens, reset, brand, depth background, buttons
      index.css            Landing page styles
      docs.css             Docs page styles
      index.js             Landing page behavior (health ledger, copy sample)
      docs.js              Docs route hydration + live tester (fetches /docs/routes.json)
      logo.svg             Logo and favicon
    src/
      server.js            Express app, security middleware, static assets, lifecycle
      config.js            Env parsing
      middleware.js        Rate limit, API key auth, input validation, error handler
      routes.js            Route handlers + cache layer + stream proxy / MP3 transcode
      routes-registry.js   Endpoint metadata (feeds / and /docs)
      docs.js              Docs page + /docs/routes.json
      index-page.js        Landing page
      lib/http.js          Fetch wrapper, retry, probes, parsers
      lib/cache.js         TTL + LRU cache
      scrapers/
        search.js          YouTube search (ytInitialData)
        youtube.js         Video, comments, channel, playlist, trending
        music.js           YouTube Music InnerTube (WEB_REMIX + IOS player)
        downloader-v1.js   ytdl-core engine
        downloader-v2.js   InnerTube player engine (IOS + Android VR, muxed detection)
        downloader-v3.js   SnapYT engine
        downloader-stream.js  Stream resolver: engine fallback, media host allowlist

Branding: simple-ytapi v1, Powered by Rex.

## Stability notes

- Downstream errors from YouTube are mapped to 400 (bad input), 403/404 (unplayable/private), 502 (upstream failure), 429 (rate limit), never a crash
- Unhandled rejections and uncaught exceptions are caught and logged without dropping the process
- Scraper requests carry timeouts and one retry with backoff
- Cache dedupes concurrent identical requests indirectly through short TTLs
- Downloader V2 uses YouTube's InnerTube player API directly (no third-party site dependency)

## Link previews (WhatsApp, Telegram, Discord, X, ...)

Every page has its own Open Graph / Twitter card, per language, with a 1200x630 PNG (SVG is not rendered by chat apps):

| Page | English | Indonesian |
|---|---|---|
| Landing `/` | `/assets/og/index-en.png` | `/assets/og/index-id.png` (share `/?lang=id`) |
| Docs `/docs` | `/assets/og/docs-en.png` | `/assets/og/docs-id.png` (share `/docs?lang=id`) |

- Preview bots send no cookie or `Accept-Language`, so the language is decided by the `?lang=` in the shared link. No param = English.
- `og:image` URLs are absolute and built from `BASE_URL`, with a `?v=` revision that changes when the PNG changes.
- Change the card text or design in `scripts/gen-og.py`, then run `npm run og` (needs Python 3 with Pillow and the Inter + DejaVu Sans Mono fonts) and commit the PNGs.
- WhatsApp and Telegram cache previews per URL. After changing a card, share the link with a throwaway query such as `?v=2`, or refresh it in the Facebook Sharing Debugger.
- `robots.txt` still blocks crawlers in general but allows the known link-preview bots.

## Console output

On start the console prints one compact status box (server, auth, proxy, tunnel, ffmpeg, URLs), sized for a phone screen. Set `NO_COLOR=1` or `LOG_COLOR=0` to turn colors off.
