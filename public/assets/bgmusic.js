(function () {
  var $ = function (id) { return document.getElementById(id); };
  var btn = $('bg-toggle');
  var label = $('bg-label');
  var audio = $('bg-audio');
  if (!btn || !audio) return;

  var LS_KEY = 'yt_bg_music';
  var state = { on: false, trackId: null, labelText: '', pos: 0 };

  function save() {
    try {
      sessionStorage.setItem(LS_KEY, JSON.stringify({
        on: state.on,
        trackId: state.trackId,
        labelText: state.labelText,
        pos: audio.currentTime || state.pos || 0
      }));
    } catch (e) {}
  }
  function load() {
    try {
      var raw = sessionStorage.getItem(LS_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function setUi() {
    btn.setAttribute('aria-pressed', String(state.on));
    btn.classList.toggle('is-playing', state.on);
    if (label) label.textContent = state.on ? (state.labelText || '♪') : '♪';
    btn.title = state.on ? 'Pause music' : 'Play music';
  }

  function playTrack(id, pos, labelText) {
    state.trackId = id;
    state.labelText = labelText || '';
    var fileMap = {
      '5HwEy5ue9nY': '/assets/media/bg-monody.mp3',
      'cMg8KaMdDYo': '/assets/media/bg-fly-away.mp3',
      'ALZHF5UqnU4': '/assets/media/bg-alone-marshmello.mp3',
      'HhjHYkPQ8F0': '/assets/media/bg-alone-pt2.mp3',
      '1-xGerv5FOk': '/assets/media/bg-alone-alan-walker.mp3'
    };
    audio.src = fileMap[id] || ('/api/download/stream?id=' + encodeURIComponent(id) + '&type=audio&format=mp3&inline=1');
    audio.load();
    function seekAndPlay() {
      try { if (pos > 0) audio.currentTime = pos; } catch (e) {}
      var p = audio.play();
      if (p && p.catch) p.catch(function () { /* autoplay policy: wait for tap */ });
    }
    if (audio.readyState >= 1) seekAndPlay();
    else audio.addEventListener('loadedmetadata', seekAndPlay, { once: true });
  }

  function startRandom(saved) {
    fetch('/api/music/bgplaylist')
      .then(function (r) { return r.json(); })
      .then(function (data) {
        var tracks = (data && data.tracks) || [];
        if (!tracks.length) return;
        var pick = null;
        if (saved && saved.trackId) {
          for (var i = 0; i < tracks.length; i++) if (tracks[i].id === saved.trackId) { pick = tracks[i]; break; }
        }
        if (!pick) pick = tracks[Math.floor(Math.random() * tracks.length)];
        state.on = true;
        playTrack(pick.id, saved ? (saved.pos || 0) : 0, pick.label);
        setUi();
        save();
      })
      .catch(function () { /* silent */ });
  }

  audio.addEventListener('ended', function () { startRandom(null); });
  audio.addEventListener('timeupdate', function () { state.pos = audio.currentTime || 0; });
  window.addEventListener('beforeunload', save);

  btn.addEventListener('click', function () {
    if (state.on) {
      state.on = false;
      audio.pause();
      save();
      setUi();
    } else {
      var saved = load();
      startRandom(saved);
    }
  });

  var saved = load();
  if (saved && saved.on) {
    state.on = true;
    startRandom(saved);
  }
  setUi();
})();
