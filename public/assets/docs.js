(function () {
  var LANG = ((document.documentElement.lang || 'en') + '').toLowerCase().indexOf('id') === 0 ? 'id' : 'en';
  var L = {
    en: { noMatch: 'No routes match that filter.', param: 'Parameter', type: 'Type', desc: 'Description', optional: 'optional', exampleReq: 'Example request', exampleRes: 'Example response', send: 'Send request', sending: 'Sending...', sendingShort: 'Sending', copied: 'Copied', copyJson: 'Copy JSON', show: 'Show', hide: 'Hide', loadErr: 'Could not load routes.json', networkErr: 'Network error', empty: '(empty response)' },
    id: { noMatch: 'Tidak ada rute yang cocok.', param: 'Parameter', type: 'Tipe', desc: 'Deskripsi', optional: 'opsional', exampleReq: 'Contoh request', exampleRes: 'Contoh respons', send: 'Kirim request', sending: 'Mengirim...', sendingShort: 'Mengirim', copied: 'Tersalin', copyJson: 'Salin JSON', show: 'Tampilkan', hide: 'Sembunyikan', loadErr: 'Gagal memuat routes.json', networkErr: 'Jaringan bermasalah', empty: '(respons kosong)' }
  }[LANG];
  var ROUTES = [];
  var GROUP_ORDER = ['General', 'Search', 'YouTube data', 'YouTube Music', 'Downloads'];
  var API_KEY = '';
  try { API_KEY = sessionStorage.getItem('yt_api_key') || ''; } catch (e) {}

  function $(id) { return document.getElementById(id); }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function epId(path) {
    return 'ep-' + String(path).replace(/[^a-z0-9]/gi, '_');
  }

  function routeById(id) {
    for (var i = 0; i < ROUTES.length; i++) {
      if (epId(ROUTES[i].path) === id) return ROUTES[i];
    }
    return null;
  }

  function groupName(path) {
    if (path === '/api/' || path === '/api/health') return 'General';
    if (path.indexOf('/api/search') === 0) return 'Search';
    if (/^\/api\/(video|channel|playlist|trending)/.test(path)) return 'YouTube data';
    if (path.indexOf('/api/music') === 0) return 'YouTube Music';
    if (path.indexOf('/api/download') === 0) return 'Downloads';
    return 'General';
  }

  function animateCount(el, target) {
    if (!el) return;
    var start = null;
    var dur = 700;
    function step(ts) {
      if (!start) start = ts;
      var t = Math.min(1, (ts - start) / dur);
      el.textContent = String(Math.round(target * (1 - Math.pow(1 - t, 3))));
      if (t < 1) requestAnimationFrame(step);
      else { el.textContent = String(target); el.classList.add('pop'); }
    }
    requestAnimationFrame(step);
  }

  function renderNav(filter) {
    var nav = $('nav');
    if (!nav) return;
    var q = String(filter || '').trim().toLowerCase();
    var buckets = {};
    GROUP_ORDER.forEach(function (g) { buckets[g] = []; });
    ROUTES.forEach(function (r) {
      if (q && r.path.toLowerCase().indexOf(q) === -1 && String(r.description || '').toLowerCase().indexOf(q) === -1) return;
      buckets[groupName(r.path)].push(r);
    });
    var html = '';
    GROUP_ORDER.forEach(function (g) {
      var items = buckets[g];
      if (!items.length) return;
      html += '<div class="nav-group" data-count="' + String(items.length).padStart(2, '0') + '">' + esc(g) + '</div>';
      items.forEach(function (r) {
        var id = epId(r.path);
        html += '<a href="#' + id + '" data-nav-target="' + id + '" title="' + esc(r.path) + '">' + esc(r.path) + '</a>';
      });
    });
    nav.innerHTML = html || '<div class="nav-empty">' + L.noMatch + '</div>';
  }

  function paramTable(r) {
    if (!r.params || !r.params.length) return '';
    var html = '<div class="table-wrap"><table class="params"><thead><tr><th>' + L.param + '</th><th>' + L.type + '</th><th>' + L.desc + '</th></tr></thead><tbody>';
    r.params.forEach(function (p) {
      html += '<tr>'
        + '<td class="pname">' + esc(p.name) + (p.required ? '<span class="req">req</span>' : '<span class="opt">opt</span>') + '</td>'
        + '<td class="pty">' + esc(p.type) + '</td>'
        + '<td>' + esc(p.description) + '</td>'
        + '</tr>';
    });
    return html + '</tbody></table></div>';
  }

  function exampleQuery(r) {
    var req = r.example && r.example.request ? String(r.example.request) : '';
    var qi = req.indexOf('?');
    if (qi === -1) return null;
    try { return new URLSearchParams(req.slice(qi + 1)); } catch (e) { return null; }
  }

  function paramInputs(r, id) {
    if (!r.params || !r.params.length) return '';
    var sp = exampleQuery(r);
    var html = '<div class="param-grid">';
    r.params.forEach(function (p) {
      var inputId = 'p-' + id + '-' + p.name;
      var preset = sp ? (sp.get(p.name) || '') : '';
      if (preset === '...') preset = '';
      html += '<div class="field">'
        + '<label for="' + esc(inputId) + '">' + esc(p.name) + (p.required ? '' : ' <span class="field-opt">' + L.optional + '</span>') + '</label>'
        + '<input id="' + esc(inputId) + '" data-param="' + esc(p.name) + '" value="' + esc(preset) + '" placeholder="' + esc(p.description || '') + '" autocomplete="off" spellcheck="false">'
        + '</div>';
    });
    return html + '</div>';
  }

  function renderSections() {
    var html = '';
    ROUTES.forEach(function (r) {
      var id = epId(r.path);
      html += '<section class="endpoint" id="' + id + '">'
        + '<button type="button" class="ep-head" data-toggle="' + id + '" aria-expanded="false" aria-controls="body-' + id + '">'
        + '<span class="verb">GET</span>'
        + '<code class="ep-path">' + esc(r.path) + '</code>'
        + '<span class="ep-desc">' + esc(r.description) + '</span>'
        + '<span class="caret" aria-hidden="true"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg></span>'
        + '</button>'
        + '<div class="ep-body" id="body-' + id + '" data-rendered="0" hidden></div>'
        + '</section>';
    });
    var sections = $('sections');
    if (sections) sections.innerHTML = html;
  }

  function hydrateEndpoint(id) {
    var section = $(id);
    if (!section) return null;
    var body = section.querySelector('.ep-body');
    if (!body) return null;
    if (body.dataset.rendered === '1') return body;
    var r = routeById(id);
    if (!r) return null;
    var ex = r.example || {};
    body.innerHTML = '<p class="ep-desc-mobile">' + esc(r.description) + '</p>'
      + paramTable(r)
      + paramInputs(r, id)
      + '<div class="ex-grid">'
      + '<div><div class="ex-label">' + L.exampleReq + '</div><pre>' + esc(ex.request || ('GET ' + r.path)) + '</pre></div>'
      + '<div><div class="ex-label">' + L.exampleRes + '</div><pre>' + esc(ex.response || '') + '</pre></div>'
      + '</div>'
      + '<div class="run-row">'
      + '<button type="button" class="btn btn-solid btn-sm" data-run-ep="' + id + '">' + L.send + '</button>'
      + '<span class="status" id="st-' + id + '"></span>'
      + '<span class="elapsed" id="el-' + id + '" hidden></span>'
      + '<button type="button" class="btn btn-line btn-sm" data-copy-out="out-' + id + '" hidden>' + L.copyJson + '</button>'
      + '</div>'
      + '<pre class="live-out" id="out-' + id + '" hidden></pre>';
    body.dataset.rendered = '1';
    return body;
  }

  function markActive(id) {
    var links = document.querySelectorAll('.nav a[data-nav-target]');
    for (var i = 0; i < links.length; i++) {
      links[i].classList.toggle('active', links[i].dataset.navTarget === id);
    }
  }

  function openEndpoint(id, shouldScroll) {
    var section = $(id);
    if (!section) return false;
    hydrateEndpoint(id);
    section.classList.add('open');
    var head = section.querySelector('.ep-head');
    var body = section.querySelector('.ep-body');
    if (head) head.setAttribute('aria-expanded', 'true');
    if (body) body.hidden = false;
    markActive(id);
    if (shouldScroll) {
      var top = section.getBoundingClientRect().top + window.pageYOffset - 76;
      window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    }
    return true;
  }

  function toggleEndpoint(id) {
    var section = $(id);
    if (!section) return;
    if (section.classList.contains('open')) {
      section.classList.remove('open');
      var head = section.querySelector('.ep-head');
      var body = section.querySelector('.ep-body');
      if (head) head.setAttribute('aria-expanded', 'false');
      if (body) body.hidden = true;
    } else {
      openEndpoint(id, false);
    }
  }

  function buildUrl(id) {
    var r = routeById(id);
    if (!r) return '/api/';
    var section = $(id);
    var qs = new URLSearchParams();
    if (section) {
      var inputs = section.querySelectorAll('input[data-param]');
      for (var i = 0; i < inputs.length; i++) {
        var v = inputs[i].value.trim();
        if (v) qs.set(inputs[i].dataset.param, v);
      }
    }
    var query = qs.toString();
    return r.path + (query ? '?' + query : '');
  }

  function setStatus(id, cls, text, ms) {
    var st = $('st-' + id);
    var el = $('el-' + id);
    if (!st) return;
    st.className = 'status ' + (cls || '');
    st.textContent = text || '';
    if (el) {
      if (ms == null) {
        el.hidden = true;
        el.textContent = '';
      } else {
        el.hidden = false;
        el.textContent = ms + ' ms';
      }
    }
  }

  async function runTest(id) {
    var btn = document.querySelector('button[data-run-ep="' + id + '"]');
    var out = $('out-' + id);
    var copyBtn = document.querySelector('button[data-copy-out="out-' + id + '"]');
    var path = buildUrl(id);
    if (btn) { btn.disabled = true; btn.textContent = L.sending; }
    if (out) out.hidden = true;
    if (copyBtn) copyBtn.hidden = true;
    setStatus(id, 'status-pending', L.sendingShort, null);
    var t0 = performance.now();
    try {
      var headers = {};
      if (API_KEY) headers['X-API-Key'] = API_KEY;
      var isStream = /^\/api\/download\/stream(\?|$)/.test(path);
      var res = await fetch(path, { headers: headers, method: isStream ? 'HEAD' : 'GET' });
      var raw;
      if (isStream) {
        var picked = {};
        ['content-type', 'content-length', 'content-range', 'accept-ranges', 'content-disposition', 'x-download-engine', 'x-download-itag', 'x-download-quality', 'x-download-muxed', 'x-download-format', 'x-download-bitrate'].forEach(function (name) {
          var val = res.headers.get(name);
          if (val) picked[name] = val;
        });
        raw = JSON.stringify({ method: 'HEAD', status: res.status, statusText: res.statusText, headers: picked }, null, 2);
      } else {
        raw = await res.text();
      }
      var text = raw;
      var parsed = true;
      try { text = JSON.stringify(JSON.parse(raw), null, 2); } catch (e) { parsed = false; }
      var ms = Math.round(performance.now() - t0);
      setStatus(id, res.ok ? 'status-ok' : 'status-err', res.status + (res.statusText ? ' ' + res.statusText : ''), ms);
      if (out) {
        out.textContent = parsed ? text : (raw || L.empty);
        out.hidden = false;
      }
      if (copyBtn) copyBtn.hidden = false;
    } catch (err) {
      setStatus(id, 'status-err', L.networkErr, Math.round(performance.now() - t0));
      if (out) {
        out.textContent = String(err && err.message ? err.message : err);
        out.hidden = false;
      }
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = L.send; }
    }
  }

  function copyText(text, onDone) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(onDone, function () {});
      return;
    }
    var area = document.createElement('textarea');
    area.className = 'clip-area';
    area.value = text;
    document.body.appendChild(area);
    area.select();
    try { document.execCommand('copy'); onDone(); } catch (e) {}
    document.body.removeChild(area);
  }

  var menuToggle = $('menu-toggle');
  var sidebar = $('sidebar');

  function closeSidebar() {
    if (!sidebar || !menuToggle) return;
    sidebar.classList.remove('open');
    menuToggle.setAttribute('aria-expanded', 'false');
  }

  if (menuToggle && sidebar) {
    menuToggle.addEventListener('click', function () {
      var isOpen = sidebar.classList.toggle('open');
      menuToggle.setAttribute('aria-expanded', String(isOpen));
    });
  }

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeSidebar();
  });

  document.addEventListener('click', function (e) {
    var head = e.target.closest('[data-toggle]');
    if (head) {
      toggleEndpoint(head.dataset.toggle);
      return;
    }

    var navLink = e.target.closest('[data-nav-target]');
    if (navLink) {
      e.preventDefault();
      var nid = navLink.dataset.navTarget;
      openEndpoint(nid, true);
      if (history.replaceState) history.replaceState(null, '', '#' + nid);
      closeSidebar();
      return;
    }

    var runBtn = e.target.closest('[data-run-ep]');
    if (runBtn) {
      runTest(runBtn.dataset.runEp);
      return;
    }

    var copyOut = e.target.closest('[data-copy-out]');
    if (copyOut) {
      var target = $(copyOut.dataset.copyOut);
      if (!target) return;
      copyText(target.textContent, function () {
        copyOut.textContent = L.copied;
        setTimeout(function () { copyOut.textContent = L.copyJson; }, 1400);
      });
    }
  });

  var filter = $('nav-filter');
  if (filter) {
    filter.addEventListener('input', function (e) {
      renderNav(e.target.value);
    });
  }

  var kin = $('apikey-in');
  var toggleKeyBtn = $('toggle-key');
  if (kin) kin.value = API_KEY;
  if (kin) {
    kin.addEventListener('input', function () {
      API_KEY = kin.value.trim();
      try { sessionStorage.setItem('yt_api_key', API_KEY); } catch (e) {}
    });
  }
  if (toggleKeyBtn && kin) {
    toggleKeyBtn.addEventListener('click', function () {
      var hidden = kin.type === 'password';
      kin.type = hidden ? 'text' : 'password';
      toggleKeyBtn.textContent = hidden ? L.hide : L.show;
    });
  }

  function openFromHash() {
    var raw = location.hash ? location.hash.slice(1) : '';
    var id = raw;
    try { id = decodeURIComponent(raw); } catch (e) {}
    if (id && openEndpoint(id, true)) return true;
    return false;
  }

  window.addEventListener('hashchange', function () {
    var raw = location.hash ? location.hash.slice(1) : '';
    var id = raw;
    try { id = decodeURIComponent(raw); } catch (e) {}
    if (id && $(id)) openEndpoint(id, true);
  });

  var baseEl = $('base-url');
  if (baseEl) baseEl.textContent = location.origin;

  fetch('/docs/routes.json')
    .then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    })
    .then(function (data) {
      ROUTES = Array.isArray(data.routes) ? data.routes : [];
      animateCount($('route-count'), ROUTES.length);
      animateCount($('meta-route-count'), ROUTES.length);
      renderNav('');
      renderSections();
      openFromHash();
    })
    .catch(function (err) {
      var sections = $('sections');
      if (sections) {
        sections.innerHTML = '<div class="load-error">' + L.loadErr + ': ' + esc(err && err.message ? err.message : err) + '</div>';
      }
    });
})();
