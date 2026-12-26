import { Router } from 'express';
import { config, authEnabled } from './config.js';
import { routes } from './routes-registry.js';
import { resolveLang } from './i18n.js';
import { ogMeta, resolveBaseUrl } from './og.js';

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function endpointId(path) {
  return 'ep-' + String(path).replace(/[^a-z0-9]/gi, '_');
}

const GROUPS = ['General', 'Search', 'YouTube data', 'YouTube Music', 'Downloads'];

function groupOf(path) {
  if (path === '/api/' || path === '/api/health') return 'General';
  if (path.startsWith('/api/search')) return 'Search';
  if (/^\/api\/(video|channel|playlist|trending)/.test(path)) return 'YouTube data';
  if (path.startsWith('/api/music')) return 'YouTube Music';
  if (path.startsWith('/api/download')) return 'Downloads';
  return 'General';
}

const grouped = new Map(GROUPS.map((name) => [name, []]));
for (const r of routes) grouped.get(groupOf(r.path)).push(r);

function buildIndexHtml(lang) {
  const word = lang === 'id' ? 'rute' : 'routes';
  return GROUPS.map((name) => {
    const items = grouped.get(name);
    if (!items.length) return '';
    const rows = items.map((r) => (
      '<li><a class="ep-row" href="/docs?lang=' + lang + '#' + endpointId(r.path) + '">'
      + '<span class="verb">GET</span>'
      + '<code class="ep-path">' + escapeHtml(r.path) + '</code>'
      + '<span class="ep-desc">' + escapeHtml(r.description) + '</span>'
      + '<span class="ep-arrow" aria-hidden="true">&#8599;</span>'
      + '</a></li>'
    )).join('\n');
    return '<div class="index-group">'
      + '<h3 class="group-title"><span class="group-name">' + escapeHtml(name) + '</span>'
      + '<span class="group-count">' + String(items.length).padStart(2, '0') + ' ' + word + '</span></h3>'
      + '<ul class="ep-list">' + rows + '</ul>'
      + '</div>';
  }).join('\n');
}

const COPY = {
  en: {
    skip: 'Skip to content',
    navEndpoints: 'Endpoints', navEngines: 'Engines', navNotes: 'Notes', navDocs: 'Docs',
    kicker: 'YouTube data over HTTP',
    title1: 'YouTube', title2: 'without', title3: 'the browser',
    lede: 'Search, metadata, music, and downloads. One base URL, plain JSON.',
    openDocs: 'Open docs', browse: (n) => `${n} endpoints`,
    copy: 'Copy', signalLocked: 'Signal locked',
    deckNote: 'Works for anyone, anywhere. Media goes through our proxy, so links never expire on your side.',
    readoutSignal: 'Signal', readoutUptime: 'Uptime', readoutRoutes: 'Routes', readoutCache: 'Cache',
    operational: 'Operational',
    enginesTitle: 'Three downloaders',
    enginesNote: 'Pick one, or let auto mode try them all.',
    engineV1: 'The reliable one. Muxed and adaptive formats, with size info.',
    engineV2: 'YouTube\'s official player API. Fast, direct, no middleman.',
    engineV3: 'Lists every format, including all the audio options.',
    engineFoot: 'Auto mode tries v2, then v3, then v1. Need a link anyone can open? Use',
    streamRef: 'Stream reference',
    indexTitle: 'Endpoint index',
    indexNote: (n) => `${n} routes. Click to try one live.`,
    notesTitle: 'Field notes',
    notesNote: 'Three things worth knowing.',
    authT: 'Authentication',
    cacheT: 'Cache & limits',
    shareT: 'Shareable links',
    footerCredit: 'simple-ytapi v1 — <strong>Powered by Rex</strong>. Not affiliated with Google LLC.',
    ticker: [
      'YouTube data over HTTP', '<b>%N% routes live</b>', 'Range + MP3 streaming',
      'Lyrics included', 'V1 <i>///</i> Powered by Rex', 'No browser required',
      'Search / metadata / comments / music / lyrics',
    ],
    langLabel: 'EN', langAlt: 'ID',
  },
  id: {
    skip: 'Lewati ke konten',
    navEndpoints: 'Endpoint', navEngines: 'Pengunduh', navNotes: 'Catatan', navDocs: 'Dokumentasi',
    kicker: 'Data YouTube lewat HTTP',
    title1: 'YouTube', title2: 'tanpa', title3: 'browser.', // dipotong: title3 dipakai dengan titik terpisah
    lede: 'Cari video, lihat metadata, putar musik, unduh file. Satu base URL, JSON biasa.',
    openDocs: 'Buka dokumentasi', browse: (n) => `${n} endpoint`,
    copy: 'Salin', signalLocked: 'Sinyal terkunci',
    deckNote: 'Bisa dibuka siapa saja, dari mana saja. Media lewat proxy kami, jadi tautan tidak kedaluwarsa di sisi kamu.',
    readoutSignal: 'Sinyal', readoutUptime: 'Uptime', readoutRoutes: 'Rute', readoutCache: 'Cache',
    operational: 'Aktif',
    enginesTitle: 'Tiga pengunduh',
    enginesNote: 'Pilih satu, atau mode auto yang mencobakan semuanya.',
    engineV1: 'Yang paling bisa diandalkan. Format muxed dan adaptif, lengkap dengan ukuran.',
    engineV2: 'API player resmi YouTube. Cepat dan langsung, tanpa perantara.',
    engineV3: 'Menampilkan semua format, termasuk semua pilihan audionya.',
    engineFoot: 'Mode auto mencoba v2, lalu v3, lalu v1. Butuh tautan yang bisa dibuka siapa saja? Pakai',
    streamRef: 'Referensi stream',
    indexTitle: 'Indeks endpoint',
    indexNote: (n) => `${n} rute. Klik untuk coba langsung.`,
    notesTitle: 'Catatan lapangan',
    notesNote: 'Tiga hal yang perlu kamu tahu.',
    authT: 'Autentikasi',
    cacheT: 'Cache & batas',
    shareT: 'Tautan yang bisa dibagikan',
    footerCredit: 'simple-ytapi v1 — <strong>Powered by Rex</strong>. Tidak terafiliasi dengan Google LLC.',
    ticker: [
      'Data YouTube lewat HTTP', '<b>%N% rute aktif</b>', 'Streaming Range + MP3',
      'Lirik juga ada', 'V1 <i>///</i> Powered by Rex', 'Tanpa browser',
      'Cari / metadata / komentar / musik / lirik',
    ],
    langLabel: 'ID', langAlt: 'EN',
  },
};

function langUrl(path, lang) {
  return `${path}?lang=${lang}`;
}

function langSwitch(current, basePath) {
  const alt = current === 'id' ? 'en' : 'id';
  return `<span class="lang-switch" role="group" aria-label="Language">
    <a href="${basePath}?lang=${current}" class="lang is-on" data-set-lang="${current}" aria-current="true">${current.toUpperCase()}</a><span class="lang-sep" aria-hidden="true">/</span><a href="${basePath}?lang=${alt}" class="lang" data-set-lang="${alt}">${alt.toUpperCase()}</a>
  </span>`;
}

function buildPage(lang, baseUrl = '') {
  const c = COPY[lang];
  const indexHtml = buildIndexHtml(lang);
  const authOn = authEnabled();
  const tickerItems = c.ticker.map((s) => s.replace('%N%', String(routes.length)));
  const tickerList = () => '<span class="ticker-list">' + tickerItems.join(' <i>///</i> ') + ' <i>///</i></span>';
  const stripWords = lang === 'id' ? ['Cari', 'Musik', 'Lirik', 'Unduh', 'Stream'] : ['Search', 'Music', 'Lyrics', 'Download', 'Stream'];
  const stripChunk = '<span class="bigstrip-chunk">' + stripWords.map((w, i) => (i % 2 ? '<span class="strip-ghost">' + w + '</span>' : w)).join('<em>///</em>') + '<em>///</em></span>';
  const title3 = lang === 'id' ? 'browser<span class="dot-end">.</span>' : 'the browser<span class="dot-end">.</span>';
  const title2 = lang === 'id' ? 'tanpa' : c.title2;

  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>simple-ytapi — ${lang === 'id' ? 'Data YouTube lewat HTTP' : 'YouTube data over HTTP'}</title>
<meta name="description" content="${lang === 'id' ? 'API untuk cari, metadata, musik, lirik, dan unduhan YouTube.' : 'REST API for YouTube search, metadata, Music, lyrics, and downloads.'}">
${ogMeta('index', lang, baseUrl)}
<meta name="robots" content="noindex, nofollow">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#0c0c0d">
<link rel="icon" href="/assets/logo.svg" type="image/svg+xml">
<link rel="stylesheet" href="/assets/base.css">
<link rel="stylesheet" href="/assets/index.css">
</head>
<body>
<a class="skip" href="#main">${c.skip}</a>
<div class="scroll-progress" aria-hidden="true"></div>
<div class="boot" aria-hidden="true"><div class="boot-inner"><div class="boot-word">simple-ytapi</div><div class="boot-sub">${c.signalLocked} // 200 OK</div><div class="boot-bar"><i></i></div></div></div>

<div class="ticker" aria-hidden="true">
  <div class="ticker-track">${tickerList()}${tickerList()}</div>
</div>

<header class="site-header">
  <div class="wrap header-inner">
    <a class="brand" href="/">
      <img class="brand-logo" src="/assets/logo.svg" width="30" height="30" alt="">
      <span class="brand-name">simple-ytapi</span>
      <span class="brand-ver">v1</span>
    </a>
    <nav class="site-nav" aria-label="Primary">
      <a href="#index"><span>01</span> ${c.navEndpoints}</a>
      <a href="#engines"><span>02</span> ${c.navEngines}</a>
      <a href="#notes"><span>03</span> ${c.navNotes}</a>
      <a href="/docs?lang=${lang}"><span>04</span> ${c.navDocs}</a>
      ${langSwitch(lang, '/')}
      <a class="nav-out" href="/api/">API &#8599;</a>
    </nav>
  </div>
</header>

<main id="main">
  <section class="wrap hero">
    <div class="hero-grid">
      <div class="hero-main">
        <p class="kicker"><span class="kicker-sq" aria-hidden="true"></span> ${c.kicker} <span class="kicker-sep">/</span> v1</p>
        <h1 class="hero-title">
          <span class="line">YouTube</span>
          <span class="line line-ghost">${title2}</span>
          <span class="line">${title3}</span>
        </h1>
        <div class="hero-foot">
          <p class="lede">${c.lede}</p>
          <div class="hero-actions">
            <a class="btn btn-solid" href="/docs?lang=${lang}">${c.openDocs} <span aria-hidden="true">&rarr;</span></a>
            <a class="btn btn-line" href="#index">${c.browse(routes.length)}</a>
          </div>
        </div>
      </div>

      <aside class="hero-deck" aria-label="Example request and response">
        <div class="hero-media">
        <div class="deck">
          <div class="deck-head">
            <span class="deck-ch">CH 01</span>
            <span class="deck-label">GET /api/download/stream</span>
            <button class="copy-btn" type="button" id="copy-sample">${c.copy}</button>
          </div>
          <pre class="deck-pre" id="sample-curl"><span class="c-dim">$</span> curl -sL -o clip.mp4 <span class="c-url">${escapeHtml(baseUrl)}/api/download/stream?id=dQw4w9WgXcQ&amp;type=video</span></pre>
          <div class="deck-signal" aria-hidden="true">
            <span class="eq"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span>
            <span class="deck-signal-text">${c.signalLocked} <b>206</b></span>
          </div>
          <pre class="deck-pre deck-out"><span class="c-dim">HTTP/1.1 206 Partial Content</span>
<span class="c-key">Content-Type:</span> <span class="c-str">video/mp4</span>
<span class="c-key">Content-Disposition:</span> <span class="c-str">attachment; filename="… .mp4"</span>
<span class="c-key">X-Download-Engine:</span> <span class="c-str">v2</span>
<span class="c-key">X-Download-Itag:</span> <span class="c-num">18</span>
<span class="c-key">X-Download-Muxed:</span> <span class="c-num">1</span></pre>
          <div class="deck-bars" aria-hidden="true"></div>
        </div>
        <p class="deck-note">${c.deckNote}</p>
        </div>
      </aside>
    </div>
  </section>

  <section class="wrap readout-wrap reveal" aria-label="${lang === 'id' ? 'Status layanan' : 'Live service status'}">
    <div class="readout">
      <div class="readout-cell readout-status">
        <span class="readout-label">01 / ${c.readoutSignal}</span>
        <span class="readout-value" id="st-status"><span class="dot" id="st-dot" aria-hidden="true"></span><span id="st-status-text">${c.operational}</span></span>
      </div>
      <div class="readout-cell">
        <span class="readout-label">02 / ${c.readoutUptime}</span>
        <span class="readout-value" id="st-uptime">&mdash;</span>
      </div>
      <div class="readout-cell">
        <span class="readout-label">03 / ${c.readoutRoutes}</span>
        <span class="readout-value" id="st-endpoints">${routes.length}</span>
      </div>
      <div class="readout-cell">
        <span class="readout-label">04 / ${c.readoutCache}</span>
        <span class="readout-value" id="st-cache">0</span>
      </div>
    </div>
  </section>

  <div class="bigstrip" aria-hidden="true"><div class="bigstrip-track">${stripChunk}${stripChunk}</div></div>

  <section class="wrap section reveal" id="engines">
    <div class="sec-head">
      <div class="sec-title"><span class="sec-idx">02</span><h2>${c.enginesTitle}</h2></div>
      <p class="sec-note">${c.enginesNote}</p>
    </div>
    <div class="engine-list">
      <a class="engine-row" href="/docs?lang=${lang}#ep-_api_download_v1">
        <span class="engine-num">01</span>
        <span class="engine-tag">v1</span>
        <span class="engine-name">@distube/ytdl-core</span>
        <span class="engine-note">${c.engineV1}</span>
        <span class="engine-meta">/api/download/v1 <b>&#8599;</b></span>
      </a>
      <a class="engine-row" href="/docs?lang=${lang}#ep-_api_download_v2">
        <span class="engine-num">02</span>
        <span class="engine-tag">v2</span>
        <span class="engine-name">InnerTube Player</span>
        <span class="engine-note">${c.engineV2}</span>
        <span class="engine-meta">/api/download/v2 <b>&#8599;</b></span>
      </a>
      <a class="engine-row" href="/docs?lang=${lang}#ep-_api_download_v3">
        <span class="engine-num">03</span>
        <span class="engine-tag">v3</span>
        <span class="engine-name">SnapYT</span>
        <span class="engine-note">${c.engineV3}</span>
        <span class="engine-meta">/api/download/v3 <b>&#8599;</b></span>
      </a>
    </div>
    <p class="engine-foot">${c.engineFoot} <code>GET /api/download/stream</code>. <a class="link-arrow" href="/docs?lang=${lang}#ep-_api_download_stream">${c.streamRef} &rarr;</a></p>
  </section>

  <section class="wrap section reveal" id="index">
    <div class="sec-head">
      <div class="sec-title"><span class="sec-idx">03</span><h2>${c.indexTitle}</h2></div>
      <p class="sec-note">${c.indexNote(routes.length)}</p>
    </div>
    <div class="index-grid">
${indexHtml}
    </div>
  </section>

  <section class="wrap section reveal" id="notes">
    <div class="sec-head">
      <div class="sec-title"><span class="sec-idx">04</span><h2>${c.notesTitle}</h2></div>
      <p class="sec-note">${c.notesNote}</p>
    </div>
    <div class="note-grid">
      <div class="note">
        <span class="note-num">01</span>
        <h3>${c.authT}</h3>
        <p>${lang === 'id'
          ? `Saat ini <strong>${authOn ? 'wajib kunci' : 'terbuka'}</strong>. Kalau mau dikunci, isi <code>API_KEYS</code> di <code>.env</code> lalu kirim lewat <code>X-API-Key</code> atau <code>?api_key=</code>.`
          : `Right now it's <strong>${authOn ? 'locked' : 'open'}</strong>. To lock it, set <code>API_KEYS</code> in <code>.env</code> and send the key via <code>X-API-Key</code> or <code>?api_key=</code>.`}</p>
      </div>
      <div class="note">
        <span class="note-num">02</span>
        <h3>${c.cacheT}</h3>
        <p>${lang === 'id'
          ? `Hasil disimpan di memori selama lima menit. Tiap IP dapat ${config.rateLimitMax} request per ${Math.round(config.rateLimitWindowMs / 1000)} detik.`
          : `Results are cached in memory for five minutes. Each IP gets ${config.rateLimitMax} requests per ${Math.round(config.rateLimitWindowMs / 1000)} seconds.`}</p>
      </div>
      <div class="note">
        <span class="note-num">03</span>
        <h3>${c.shareT}</h3>
        <p>${lang === 'id'
          ? `Tautan <code>googlevideo</code> langsung terikat IP server dan cepat kedaluwarsa. Lewat <code>/api/download/stream</code> aman dibagikan, plus bisa jadi MP3.`
          : `Direct <code>googlevideo</code> links are tied to this server's IP and expire fast. Route them through <code>/api/download/stream</code> — shareable, with MP3 included.`}</p>
      </div>
    </div>
  </section>
</main>

<footer class="site-footer">
  <div class="bars" aria-hidden="true"></div>
  <div class="footer-top">
    <div class="wrap footer-inner">
      <span class="footer-credit">${c.footerCredit}</span>
      <span class="footer-links">
        <a href="/docs?lang=${lang}">${c.navDocs}</a>
        <a href="/api/">API index</a>
        <a href="/api/health">Health</a>
      </span>
    </div>
  </div>
  <div class="wrap footer-word" aria-hidden="true">simple-ytapi</div>
</footer>


<div class="bgms" aria-label="Background music">
  <button type="button" id="bg-toggle" aria-pressed="false" title="Play music">&#9654;</button>
  <span class="bgms-label" id="bg-label">&#9834;</span>
</div>
<audio id="bg-audio" preload="none"></audio>
<script src="/assets/bgmusic.js" defer></script>
<script src="/assets/i18n.js" defer></script>
<script src="/assets/index.js" defer></script>
</body>
</html>`;
}

export function buildIndexRouter() {
  const router = Router();
  router.get('/', (req, res) => {
    const lang = resolveLang(req);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.setHeader('Vary', 'Cookie, Accept-Language');
    res.type('html').send(buildPage(lang, resolveBaseUrl(req)));
  });
  return router;
}

export function indexPage(lang = 'en', baseUrl = '') {
  return buildPage(lang, baseUrl);
}
