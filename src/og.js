import { Router } from 'express';
import { statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { publicBase } from './lib/cf-mode.js';

const OG_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'assets', 'og');
const HOST_RE = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:\d{1,5})?$/i;

function escapeXml(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const META = {
  index: {
    en: {
      title: 'simple-ytapi — YouTube data over HTTP',
      desc: 'Search, metadata, music, lyrics, and shareable downloads. One base URL, plain JSON.',
      alt: 'simple-ytapi overview: YouTube data over HTTP'
    },
    id: {
      title: 'simple-ytapi — Data YouTube lewat HTTP',
      desc: 'Cari, metadata, musik, lirik, dan unduhan yang bisa dibagikan. Satu base URL, JSON biasa.',
      alt: 'Ringkasan simple-ytapi: data YouTube lewat HTTP'
    }
  },
  docs: {
    en: {
      title: 'API Docs — simple-ytapi',
      desc: 'Interactive API documentation with a live endpoint tester. Try every route in the browser.',
      alt: 'simple-ytapi documentation with a live endpoint tester'
    },
    id: {
      title: 'Dokumentasi API — simple-ytapi',
      desc: 'Dokumentasi API interaktif dengan pengetes endpoint langsung. Coba semua rute di browser.',
      alt: 'Dokumentasi simple-ytapi dengan pengetes endpoint langsung'
    }
  }
};

const PATHS = { index: '/', docs: '/docs' };

export function resolveBaseUrl(req) {
  if (config.baseUrl) return config.baseUrl;
  const tunnelBase = publicBase();
  if (tunnelBase) return tunnelBase;
  const host = req && typeof req.get === 'function' ? String(req.get('host') || '') : '';
  if (HOST_RE.test(host)) {
    const proto = req.protocol === 'https' ? 'https' : 'http';
    return `${proto}://${host}`;
  }
  return `http://localhost:${config.port}`;
}

function imageRev(file) {
  try {
    return Math.floor(statSync(path.join(OG_DIR, file)).mtimeMs / 1000).toString(36);
  } catch {
    return null;
  }
}

function pageUrl(baseUrl, page, lang) {
  return `${baseUrl}${PATHS[page]}${lang === 'id' ? '?lang=id' : ''}`;
}

export function ogMeta(page, lang, baseUrl) {
  const p = META[page] ? page : 'index';
  const l = lang === 'id' ? 'id' : 'en';
  const m = META[p][l];
  const url = pageUrl(baseUrl, p, l);
  const file = `${p}-${l}.png`;
  const rev = imageRev(file);
  const img = rev ? `${baseUrl}/assets/og/${file}?v=${rev}` : '';
  const other = l === 'id' ? 'en' : 'id';
  const tags = [
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="simple-ytapi">`,
    `<meta property="og:title" content="${escapeXml(m.title)}">`,
    `<meta property="og:description" content="${escapeXml(m.desc)}">`,
    `<meta property="og:url" content="${escapeXml(url)}">`,
    `<meta property="og:locale" content="${l === 'id' ? 'id_ID' : 'en_US'}">`,
    `<meta property="og:locale:alternate" content="${other === 'id' ? 'id_ID' : 'en_US'}">`
  ];
  if (img) {
    tags.push(
      `<meta property="og:image" content="${escapeXml(img)}">`,
      `<meta property="og:image:secure_url" content="${escapeXml(img)}">`,
      `<meta property="og:image:type" content="image/png">`,
      `<meta property="og:image:width" content="1200">`,
      `<meta property="og:image:height" content="630">`,
      `<meta property="og:image:alt" content="${escapeXml(m.alt)}">`,
      `<meta name="twitter:image" content="${escapeXml(img)}">`,
      `<meta name="twitter:image:alt" content="${escapeXml(m.alt)}">`
    );
  }
  tags.push(
    `<meta name="twitter:card" content="${img ? 'summary_large_image' : 'summary'}">`,
    `<meta name="twitter:title" content="${escapeXml(m.title)}">`,
    `<meta name="twitter:description" content="${escapeXml(m.desc)}">`,
    `<link rel="canonical" href="${escapeXml(url)}">`,
    `<link rel="alternate" hreflang="en" href="${escapeXml(pageUrl(baseUrl, p, 'en'))}">`,
    `<link rel="alternate" hreflang="id" href="${escapeXml(pageUrl(baseUrl, p, 'id'))}">`,
    `<link rel="alternate" hreflang="x-default" href="${escapeXml(pageUrl(baseUrl, p, 'en'))}">`
  );
  return tags.join('\n');
}

export function buildOgRouter() {
  const router = Router();
  router.get('/og-image.svg', (req, res) => {
    const page = META[String(req.query.page || '').toLowerCase()] ? String(req.query.page).toLowerCase() : 'index';
    const lang = String(req.query.lang || '').toLowerCase() === 'id' ? 'id' : 'en';
    res.redirect(301, `/assets/og/${page}-${lang}.png`);
  });
  return router;
}
