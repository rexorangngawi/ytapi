(function () {
  function currentLang() {
    var l = (document.documentElement.lang || 'en').toLowerCase();
    return l.indexOf('id') === 0 ? 'id' : 'en';
  }
  window.__lang = currentLang();
  document.addEventListener('click', function (e) {
    var a = e.target.closest ? e.target.closest('[data-set-lang]') : null;
    if (!a) return;
    var lang = a.getAttribute('data-set-lang');
    if (lang === 'id' || lang === 'en') {
      try { document.cookie = 'lang=' + lang + '; path=/; max-age=' + (60 * 60 * 24 * 365) + '; SameSite=Lax'; } catch (err) {}
    }
  });
})();
