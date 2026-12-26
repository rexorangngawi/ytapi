import { Router } from 'express';
import { routes } from './routes-registry.js';
import { config, authEnabled } from './config.js';
import { resolveLang } from './i18n.js';
import { ogMeta, resolveBaseUrl } from './og.js';

const authOn = authEnabled();
const windowSeconds = Math.max(1, Math.round(config.rateLimitWindowMs / 1000));
const cacheMinutes = Math.max(1, Math.round(config.cacheTtlMs / 60000));

const COPY = {
  en: {
    overview: 'Overview',
    routesLabel: 'Routes',
    routeIndex: 'Route index',
    filterPlaceholder: 'Filter routes',
    kicker: 'Reference manual',
    h1: 'API documentation',
    authRequired: 'required',
    authOpen: 'open',
    lede: 'Every route is a plain <code>GET</code> that returns JSON — the stream proxy returns media instead. Click a route to try it live.',
    metaRoutes: (n) => `<b id="meta-route-count">${n}</b> routes`,
    metaRate: `<b>${config.rateLimitMax}</b> req / ${windowSeconds}s per IP`,
    metaCache: `cache <b>${cacheMinutes}</b> min`,
    metaBase: 'base',
    authTitle: 'API key',
    authHint: authOn
      ? 'Required. Send it as an X-API-Key header; it stays in this tab only.'
      : 'Not required right now. Paste one here if the server ever locks down; it stays in this tab only.',
    authPlaceholder: authOn ? 'X-API-Key' : 'No key needed',
    show: 'Show', hide: 'Hide',
    footer: 'simple-ytapi v1 — <strong>Powered by Rex</strong>. Not affiliated with Google LLC.',
    back: 'Back to overview',
  },
  id: {
    overview: 'Ringkasan',
    routesLabel: 'Rute',
    routeIndex: 'Indeks rute',
    filterPlaceholder: 'Saring rute',
    kicker: 'Buku referensi',
    h1: 'Dokumentasi API',
    authRequired: 'wajib',
    authOpen: 'terbuka',
    lede: 'Semua rute berupa <code>GET</code> biasa yang mengembalikan JSON — kecuali proxy stream yang mengembalikan media. Klik rute mana pun untuk mencobanya langsung.',
    metaRoutes: (n) => `<b id="meta-route-count">${n}</b> rute`,
    metaRate: `<b>${config.rateLimitMax}</b> req / ${windowSeconds}dtk per IP`,
    metaCache: `cache <b>${cacheMinutes}</b> mnt`,
    metaBase: 'base',
    authTitle: 'Kunci API',
    authHint: authOn
      ? 'Wajib. Kirim sebagai header X-API-Key; hanya disimpan di tab ini.'
      : 'Saat ini terbuka. Tempel kunci di sini kalau server nanti dikunci; hanya disimpan di tab ini.',
    authPlaceholder: authOn ? 'X-API-Key' : 'Tidak perlu kunci',
    show: 'Tampilkan', hide: 'Sembunyikan',
    footer: 'simple-ytapi v1 — <strong>Powered by Rex</strong>. Tidak terafiliasi dengan Google LLC.',
    back: 'Kembali ke ringkasan',
  },
};

function buildPage(lang, baseUrl = '') {
  const c = COPY[lang];
  const alt = lang === 'id' ? 'en' : 'id';
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${lang === 'id' ? 'Dokumentasi — simple-ytapi' : 'Docs — simple-ytapi'}</title>
<meta name="description" content="${lang === 'id' ? 'Dokumentasi interaktif dan pengetes endpoint langsung untuk simple-ytapi.' : 'Interactive REST API documentation and live endpoint tester for simple-ytapi.'}">
${ogMeta('docs', lang, baseUrl)}
<meta name="robots" content="noindex, nofollow">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#0c0c0d">
<link rel="icon" href="/assets/logo.svg" type="image/svg+xml">
<link rel="stylesheet" href="/assets/base.css">
<link rel="stylesheet" href="/assets/docs.css">
</head>
<body>
<a class="skip" href="#content">${lang === 'id' ? 'Lewati ke konten' : 'Skip to content'}</a>
<div class="scroll-progress" aria-hidden="true"></div>
<div class="boot" aria-hidden="true"><div class="boot-inner"><div class="boot-word">simple-ytapi</div><div class="boot-sub">${lang === 'id' ? 'SINYAL // MEMUAT' : 'SIGNAL // LOADING'}</div><div class="boot-bar"><i></i></div></div></div>

<header class="site-header">
  <div class="wrap header-inner">
    <div class="header-left">
      <a class="brand" href="/?lang=${lang}">
        <img class="brand-logo" src="/assets/logo.svg" width="30" height="30" alt="">
        <span class="brand-name">simple-ytapi</span>
        <span class="brand-ver">v1</span>
      </a>
      <span class="crumb">/ ${lang === 'id' ? 'dokumentasi' : 'docs'}</span>
    </div>
    <div class="header-right">
      <span class="lang-switch" role="group" aria-label="Language">
        <a href="/docs?lang=${lang}" class="lang is-on" data-set-lang="${lang}" aria-current="true">${lang.toUpperCase()}</a><span class="lang-sep" aria-hidden="true">/</span><a href="/docs?lang=${alt}" class="lang" data-set-lang="${alt}">${alt.toUpperCase()}</a>
      </span>
      <a class="header-home" href="/?lang=${lang}">&larr; ${c.overview}</a>
      <button type="button" class="nav-toggle" id="menu-toggle" aria-expanded="false" aria-controls="sidebar">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="square"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
        ${c.routesLabel}
      </button>
    </div>
  </div>
</header>

<div class="wrap layout">
  <aside class="sidebar" id="sidebar" aria-label="${lang === 'id' ? 'Navigasi endpoint' : 'Endpoint navigation'}">
    <div class="side-top">
      <div class="side-title">${c.routeIndex} <b id="route-count">${routes.length}</b></div>
      <div class="side-search">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="square"><circle cx="11" cy="11" r="7"/><line x1="20" y1="20" x2="16.5" y2="16.5"/></svg>
        <input id="nav-filter" type="search" placeholder="${c.filterPlaceholder}" aria-label="${c.filterPlaceholder}" autocomplete="off" spellcheck="false">
      </div>
    </div>
    <nav class="nav" id="nav" aria-label="Endpoints"></nav>
  </aside>

  <main id="content">
    <header class="doc-head">
      <p class="kicker"><span class="kicker-sq" aria-hidden="true"></span> ${c.kicker} <span class="kicker-sep">/</span> simple-ytapi <span class="kicker-sep">/</span> v1</p>
      <div class="doc-title-row">
        <h1>${c.h1}</h1>
        <span class="badge" id="authbadge"><span class="dot${authOn ? ' req' : ''}" aria-hidden="true"></span>auth <b>${authOn ? c.authRequired : c.authOpen}</b></span>
      </div>
      <p class="lede">${c.lede}</p>
      <div class="doc-meta">
        <span>${c.metaRoutes(routes.length)}</span>
        <span>${c.metaRate}</span>
        <span>${c.metaCache}</span>
        <span>${c.metaBase} <code id="base-url">/</code></span>
      </div>
      <div class="auth-bar">
        <div class="auth-text">
          <strong>${c.authTitle}</strong>
          <span id="auth-hint">${c.authHint}</span>
        </div>
        <div class="auth-controls">
          <input type="password" id="apikey-in" placeholder="${c.authPlaceholder}" autocomplete="off" spellcheck="false" aria-label="API key">
          <button type="button" class="btn btn-line btn-sm" id="toggle-key">${c.show}</button>
        </div>
      </div>
    </header>

    <section id="sections" aria-label="Endpoints"></section>

    <footer class="doc-footer">
      <span>${c.footer}</span>
      <a href="/?lang=${lang}">&larr; ${c.back}</a>
    </footer>
  </main>
</div>


<div class="bgms" aria-label="Background music">
  <button type="button" id="bg-toggle" aria-pressed="false" title="Play music">&#9654;</button>
  <span class="bgms-label" id="bg-label">&#9834;</span>
</div>
<audio id="bg-audio" preload="none"></audio>
<script src="/assets/bgmusic.js" defer></script>
<script src="/assets/i18n.js" defer></script>
<script src="/assets/docs.js" defer></script>
</body>
</html>`;
}

export function buildDocsRouter() {
  const router = Router();
  router.get('/routes.json', (req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json({ success: true, count: routes.length, routes });
  });
  router.get('/', (req, res) => {
    const lang = resolveLang(req);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.setHeader('Vary', 'Cookie, Accept-Language');
    res.type('html').send(buildPage(lang, resolveBaseUrl(req)));
  });
  return router;
}
