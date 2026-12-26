(function () {
  var $ = function (id) { return document.getElementById(id); };
  var lang = (document.documentElement.lang || 'en').toLowerCase();
  var isId = lang.indexOf('id') === 0;
  var copiedLabel = isId ? 'Tersalin' : 'Copied';
  var copyDefault = isId ? 'Salin' : 'Copy';
  var unreachableLabel = isId ? 'Tidak terjangkau' : 'Unreachable';

  function formatUptime(seconds) {
    var s = Number(seconds) || 0;
    var d = Math.floor(s / 86400);
    var h = Math.floor((s % 86400) / 3600);
    var m = Math.floor((s % 3600) / 60);
    if (d > 0) return d + 'd ' + h + 'h';
    if (h > 0) return h + 'h ' + m + 'm ' + (s % 60) + 's';
    if (m > 0) return m + 'm ' + (s % 60) + 's';
    return s + 's';
  }

  function setOffline() {
    var dot = $('st-dot');
    if (dot) dot.className = 'dot bad';
    var text = $('st-status-text');
    if (text) text.textContent = unreachableLabel;
  }

  if ('IntersectionObserver' in window) {
    var revealEls = document.querySelectorAll('.reveal');
    if (revealEls.length) {
      var observer = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add('in');
            observer.unobserve(entry.target);
          }
        });
      }, { threshold: 0.08, rootMargin: '0px 0px -40px 0px' });
      revealEls.forEach(function (el) {
        el.classList.add('armed');
        observer.observe(el);
      });
    }
  }

  var uptimeBase = null;
  var uptimeAt = 0;
  function tickUptime() {
    var up = $('st-uptime');
    if (!up || uptimeBase == null) return;
    var secs = uptimeBase + Math.floor((Date.now() - uptimeAt) / 1000);
    up.textContent = formatUptime(secs);
  }
  setInterval(tickUptime, 1000);

  fetch('/api/health')
    .then(function (r) { if (!r.ok) throw new Error('bad status'); return r.json(); })
    .then(function (h) {
      uptimeBase = Number(h.uptime) || 0;
      uptimeAt = Date.now();
      tickUptime();
      if (h.cache && typeof h.cache.entries === 'number') {
        var cacheEl = $('st-cache');
        if (cacheEl) cacheEl.textContent = h.cache.entries.toLocaleString();
      }
    })
    .catch(setOffline);

  var copyBtn = $('copy-sample');
  if (copyBtn) {
    copyBtn.addEventListener('click', function () {
      var el = $('sample-curl');
      var text = el ? el.textContent.replace(/^\$\s*/, '').trim() : '';
      var done = function () {
        copyBtn.textContent = copiedLabel;
        setTimeout(function () { copyBtn.textContent = copyDefault; }, 1400);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, function () {});
      } else {
        var area = document.createElement('textarea');
        area.className = 'clip-area';
        area.value = text;
        document.body.appendChild(area);
        area.select();
        try { document.execCommand('copy'); done(); } catch (e) {}
        document.body.removeChild(area);
      }
    });
  }
})();
