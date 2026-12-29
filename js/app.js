/* Walnut: the player. The wall, the record view and their movement come from
   the Part 1 mockup engine (design/src/engine.js); here a real audio element
   stands where its pretend clock was, and the opening reads the real folder.
   Moving parts change only transform and opacity. */
(function () {
  'use strict';
  var Library = self.WalnutLibrary, Queue = self.WalnutQueue, Lines = self.WalnutLines;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var esc = function (s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  var app = $('[data-app]');
  var wall = $('[data-wall]');
  var scroller = $('[data-scroll]');
  var grid = $('[data-grid]');
  var deck = $('[data-deck]');
  var sleeve = $('[data-sleeve]');
  var record = $('[data-record]');
  var arm = $('[data-arm]');
  var tip = $('[data-tip]');
  var opening = $('[data-opening]');
  var reduce = matchMedia('(prefers-reduced-motion: reduce)');
  var REV_MS = 1800; /* one turn at 33 1/3 rpm */
  var OUTER = 0.955, INNER = 0.43; /* groove band, as a share of the record radius */
  var ARM_REST = 5, SLEEVE_REST = 'rotate(-2.5deg)', BAND = 'rgba(255,226,180,.1)';
  var FLY_MS = 520, SLIDE_MS = 780, WAIT_MS = 380;
  var BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

  var albums = [], posters = [];
  var state = { view: 'wall', album: -1, track: 0, playing: false, needle: false, volume: 0.7, crackle: false };
  var timing = { wall: 0, tracks: 0, read: 0, next: 0 };
  var stage = 'dark'; /* dark, asking, landing, wall */

  function album() { return albums[state.album]; }
  function track() { return album().tracks[state.track]; }
  function fmt(s) { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); }

  /* Layout box in viewport coordinates, ignoring transforms. */
  function box(el) {
    var x = 0, y = 0, e = el;
    while (e && e !== deck && e !== document.body) { x += e.offsetLeft; y += e.offsetTop; e = e.offsetParent; }
    return { x: x, y: y, w: el.offsetWidth, h: el.offsetHeight, cx: x + el.offsetWidth / 2, cy: y + el.offsetHeight / 2 };
  }

  /* ---------- sound: two players, so the next track is loaded before it is needed ---------- */
  var players = [new Audio(), new Audio()], live = 0, urls = ['', ''];
  var standby = null, token = 0, standbyToken = 0, clock = 0, pendingPlay = 0, endedAt = 0;
  function audio() { return players[live]; }
  Object.defineProperty(state, 'pos', { enumerable: true, get: function () { return audio().currentTime || 0; } });
  function length() {
    var d = audio().duration;
    return isFinite(d) && d > 0 ? d : track().seconds;
  }
  function point(which, file) {
    var url = URL.createObjectURL(file);
    players[which].src = url;
    if (urls[which]) URL.revokeObjectURL(urls[which]);
    urls[which] = url;
  }
  function play() {
    var p = audio().play();
    if (p) p.catch(function () {}); /* refused while a track is still loading; startTrack plays it once it is in */
  }
  function cueNext() {
    var a = album(), n = Queue.next(a.tracks.length, state.track, true), mine = ++standbyToken;
    standby = null;
    if (n.stop) return;
    var t = a.tracks[n.index], other = 1 - live;
    Library.file(t).then(function (file) {
      if (mine !== standbyToken) return;
      point(other, file);
      standby = t;
    }).catch(function () {});
  }
  /* Makes one track of the record that is on the live one, from its start. */
  function startTrack(index) {
    var t = album().tracks[index], mine = ++token;
    state.track = index;
    audio().pause();
    function started() {
      if (state.needle) play();
      cueNext();
      announce();
    }
    if (standby === t) {
      live = 1 - live;
      standby = null;
      if (audio().currentTime) audio().currentTime = 0;
      started();
    } else {
      standbyToken++;
      standby = null;
      Library.file(t).then(function (file) {
        if (mine !== token) return;
        point(live, file);
        started();
      }).catch(function () { if (mine === token && state.playing) advance(true); });
    }
    render(true);
  }
  players.forEach(function (p) {
    p.preload = 'auto';
    p.volume = state.volume;
    p.addEventListener('ended', function () { if (p === audio()) { endedAt = performance.now(); advance(true); } });
    p.addEventListener('playing', function () { if (p === audio() && endedAt) { timing.next = performance.now() - endedAt; endedAt = 0; } });
    p.addEventListener('loadedmetadata', function () { if (p === audio()) { render(); position(); } });
    p.addEventListener('error', function () { if (p === audio() && state.playing) advance(true); });
  });

  /* ---------- crackle: surface noise made in the page, only while a record turns ---------- */
  var ctx = null, crackleGain = null;
  function buildCrackle() {
    ctx = new AudioContext();
    var rate = ctx.sampleRate, n = rate * 7, buffer = ctx.createBuffer(1, n, rate), d = buffer.getChannelData(0), i, k, low = 0;
    for (i = 0; i < n; i++) { low = (low + 0.03 * (Math.random() * 2 - 1)) / 1.03; d[i] = low * 0.5 + (Math.random() * 2 - 1) * 0.004; }
    for (k = 0; k < 70; k++) {
      var at = Math.floor(Math.random() * n), loud = Math.random() < 0.12;
      var amp = loud ? 0.45 + Math.random() * 0.4 : 0.06 + Math.random() * 0.18, len = 16 + Math.floor(Math.random() * (loud ? 90 : 40));
      for (i = 0; i < len && at + i < n; i++) d[at + i] += amp * (Math.random() * 2 - 1) * Math.exp(-i / (len / 4));
    }
    var source = ctx.createBufferSource(), high = ctx.createBiquadFilter();
    source.buffer = buffer; source.loop = true;
    high.type = 'highpass'; high.frequency.value = 180;
    crackleGain = ctx.createGain(); crackleGain.gain.value = 0;
    source.connect(high); high.connect(crackleGain); crackleGain.connect(ctx.destination);
    source.start();
  }
  function crackleSync() {
    var on = state.crackle && state.needle;
    if (!ctx) { if (!on) return; buildCrackle(); }
    if (on) ctx.resume();
    crackleGain.gain.setTargetAtTime(on ? 0.55 * state.volume : 0, ctx.currentTime, 0.12);
    if (!on) setTimeout(function () { if (!(state.crackle && state.needle)) ctx.suspend(); }, 900);
  }

  /* ---------- media keys and Now Playing ---------- */
  var session = navigator.mediaSession;
  function announce() {
    if (!session || state.album < 0) return;
    var a = album(), t = track();
    session.metadata = new MediaMetadata({
      title: t.title, artist: t.artist, album: a.album,
      artwork: a.url ? [{ src: a.url, sizes: '512x512' }] : []
    });
  }
  function position() {
    if (!session || state.album < 0 || !isFinite(audio().duration)) return;
    session.setPositionState({ duration: audio().duration, position: Math.min(state.pos, audio().duration), playbackRate: 1 });
  }
  if (session) {
    session.setActionHandler('play', function () { setPlaying(true); });
    session.setActionHandler('pause', function () { setPlaying(false); });
    session.setActionHandler('previoustrack', back);
    session.setActionHandler('nexttrack', function () { advance(false); });
    session.setActionHandler('seekto', function (d) { seekTo(d.seekTime); });
  }

  /* ---------- the wall ---------- */
  function columns() {
    var cells = grid.children;
    if (!cells.length) return 1;
    var top = cells[0].offsetTop, n = 0;
    while (n < cells.length && cells[n].offsetTop === top) n++;
    return n || 1;
  }
  function moveFocus(dx, dy) {
    if (!posters.length) return;
    var i = posters.indexOf(document.activeElement);
    i = i < 0 ? Math.max(0, state.album) : clamp(i + dx + dy * columns(), 0, posters.length - 1);
    posters[i].focus({ preventScroll: true });
    posters[i].scrollIntoView({ block: 'nearest', behavior: reduce.matches ? 'auto' : 'smooth' });
  }
  /* Empty shelves for the opening, enough rows to fill the window. */
  function buildGhosts() {
    var cols = matchMedia('(max-aspect-ratio:1/1)').matches ? 3 : 5, html = '';
    for (var i = 0; i < cols * 5; i++) html += '<div class="poster ghost" style="--i:' + i + '"><span class="frame"><span class="blank"></span></span><span class="ledge"></span></div>';
    grid.innerHTML = html;
  }
  function buildWall(list) {
    albums.forEach(function (a) { if (a.url) URL.revokeObjectURL(a.url); });
    albums = list;
    grid.textContent = '';
    posters = albums.map(function (a, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'poster';
      b.dataset.i = i;
      b.style.setProperty('--i', i);
      b.setAttribute('aria-label', a.album + ' by ' + a.artist);
      b.innerHTML = '<span class="frame"><span class="peek"></span><img class="cover" alt="" src="' + BLANK + '"><span class="glaze"></span></span>' +
        '<span class="ledge"><span class="lamp"></span><span class="name">' + esc(a.album) + '<span class="by">' + esc(a.artist) + '</span></span></span>';
      b.addEventListener('click', function () { openAlbum(i, b); });
      grid.appendChild(b);
      return b;
    });
    scroller.scrollTop = 0;
  }
  /* Puts the shrunk cover on a poster. Covers in view are decoded first, so they land whole. */
  function setCover(i) {
    var a = albums[i], p = posters[i], img = $('.cover', p);
    if (!a.url) return Promise.resolve();
    $('.peek', p).style.setProperty('--c', 'url(' + a.url + ')');
    img.src = a.url;
    return p.offsetTop < scroller.clientHeight ? img.decode().catch(function () {}) : Promise.resolve();
  }

  /* ---------- spin: the compositor turns the record, script only ramps the speed ---------- */
  var spinners = $$('[data-disc],[data-wear]').map(function (el) {
    var a = el.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }], { duration: REV_MS, iterations: Infinity });
    a.playbackRate = 0;
    return a;
  });
  var rate = 0, rampId = 0;
  function setRate(r) {
    rate = r;
    spinners.forEach(function (a) { a.playbackRate = r; });
  }
  function rampTo(target, ms) {
    cancelAnimationFrame(rampId);
    if (reduce.matches) { setRate(0); return; }
    var from = rate, t0 = performance.now();
    (function step(now) {
      var k = clamp((now - t0) / ms, 0, 1);
      setRate(from + (target - from) * (1 - Math.pow(1 - k, 3)));
      if (k < 1) rampId = requestAnimationFrame(step);
    })(t0);
  }

  /* ---------- the arm ----------
     Playing means the record is turning and the arm is on its way to the groove
     or in it. The sound runs only while the needle is down (state.needle), so it
     starts when the needle lands and stops the moment it lifts. Script turns the
     arm as a damped swing after a point that itself eases towards the goal, so it
     sets off gently and can be sent somewhere else in mid-air without a jerk; the
     lift and the lowering are the transitions on .arm-body. */
  var geo = null, grip = $('[data-grip]');
  var armAt = ARM_REST, armVel = 0, armAim = ARM_REST, armGoal = ARM_REST, armFrame = 0, armThen = 0, armHold = 0, lowering = 0, held = false, grab = 0;
  var SWING = 8, EASE = 14, LIFT_MS = 220, LOWER_MS = 450;
  function measure() {
    var p = box(arm), r = box(record);
    var tx = tip.offsetLeft, ty = tip.offsetTop;
    geo = { px: p.x, py: p.y, cx: r.cx, cy: r.cy, R: r.w / 2, L: Math.hypot(tx, ty), tipAngle: Math.atan2(-tx, ty) };
  }
  function armAngle(radius) {
    var dx = geo.cx - geo.px, dy = geo.cy - geo.py, d = Math.hypot(dx, dy);
    var cos = clamp((geo.L * geo.L + d * d - radius * radius) / (2 * geo.L * d), -1, 1);
    return (Math.atan2(-dx, dy) - Math.acos(cos) - geo.tipAngle) * 180 / Math.PI;
  }
  /* How far out the needle is at an arm angle, as a share of the record's radius. */
  function tipRadius(deg) {
    var a = deg * Math.PI / 180 + geo.tipAngle;
    return Math.hypot(geo.px - geo.L * Math.sin(a) - geo.cx, geo.py + geo.L * Math.cos(a) - geo.cy) / geo.R;
  }
  function albumFraction() {
    var a = album(), before = 0;
    for (var i = 0; i < state.track; i++) before += a.tracks[i].seconds;
    return a.seconds ? clamp((before + state.pos) / a.seconds, 0, 1) : 0;
  }
  function turnArm() { arm.style.transform = 'rotate(' + armAt.toFixed(3) + 'deg)'; }
  /* Nobody can see the arm travel, so nothing waits for it. A hidden page also gets no frames to move it with. */
  function unseen() { return reduce.matches || document.hidden || state.view !== 'deck'; }
  function liftNeedle() {
    if (state.needle || lowering) armHold = performance.now() + LIFT_MS;
    clearTimeout(lowering);
    lowering = 0;
    app.dataset.needle = 'up';
    if (!state.needle) return;
    state.needle = false;
    audio().pause();
    clearInterval(clock);
    crackleSync();
    position();
  }
  function dropNeedle() {
    lowering = 0;
    state.needle = true;
    play();
    clock = setInterval(tick, 250);
    crackleSync();
    position();
  }
  /* The arm has stopped over its goal. If that is the groove, the needle goes down. */
  function settled() {
    if (!state.playing || state.needle || lowering) return;
    app.dataset.needle = 'down';
    if (unseen()) dropNeedle(); else lowering = setTimeout(dropNeedle, LOWER_MS);
  }
  function swing(now) {
    armFrame = 0;
    var dt = clamp((now - armThen) / 1000, 0, 0.1);
    armThen = now;
    if (!state.playing && now < armHold) dt = 0; /* the needle clears the groove before the arm leaves */
    armAim += (armGoal - armAim) * (1 - Math.exp(-EASE * dt));
    var x = armAt - armAim, k = (armVel + SWING * x) * dt, fade = Math.exp(-SWING * dt);
    armVel = (armVel - SWING * k) * fade;
    armAt = armAim + (x + k) * fade;
    var left = Math.abs(armAt - armGoal), there = left < 0.01 && Math.abs(armVel) < 0.1;
    if (there) { armAt = armAim = armGoal; armVel = 0; }
    turnArm();
    if (left < 0.15 && Math.abs(armVel) < 1.5) settled(); /* near enough to start down while the last of the swing dies away */
    if (!there) armFrame = requestAnimationFrame(swing);
  }
  function placeArm() {
    if (!geo) measure();
    if (held) return;
    armGoal = state.playing ? armAngle(geo.R * groove(albumFraction())) : ARM_REST;
    /* sent somewhere else while on its way down: up again, and down once it is there */
    if (lowering && Math.abs(armGoal - armAt) > 0.15) { clearTimeout(lowering); lowering = 0; app.dataset.needle = 'up'; }
    /* following the groove is a creep too small to see, so it needs no frames */
    var creep = state.needle && !armFrame && Math.abs(armGoal - armAt) < 0.05;
    if (creep || unseen()) { armAt = armAim = armGoal; armVel = 0; turnArm(); settled(); }
    else if (!armFrame) { armThen = performance.now(); armFrame = requestAnimationFrame(swing); }
  }
  document.addEventListener('visibilitychange', placeArm);
  /* The arm can be picked up by its tube or its head. Put down on the record it
     plays on from where the music was; put down anywhere else, it stops. */
  function pointerAngle(e) { return Math.atan2(geo.px - e.clientX, e.clientY - geo.py) * 180 / Math.PI; }
  grip.addEventListener('pointerdown', function (e) {
    if (!geo) measure();
    grip.setPointerCapture(e.pointerId);
    cancelAnimationFrame(armFrame);
    armFrame = 0;
    armVel = 0;
    armAim = armAt;
    held = true;
    arm.classList.add('is-held');
    liftNeedle();
    grab = pointerAngle(e) - armAt;
  });
  grip.addEventListener('pointermove', function (e) {
    if (!held) return;
    armAt = armAim = clamp(pointerAngle(e) - grab, ARM_REST, armAngle(geo.R * INNER));
    turnArm();
  });
  function letGo() {
    if (!held) return;
    held = false;
    arm.classList.remove('is-held');
    var on = tipRadius(armAt) < 1;
    if (on === state.playing) placeArm(); else setPlaying(on);
  }
  grip.addEventListener('pointerup', letGo);
  grip.addEventListener('pointercancel', letGo);
  /* Where a share of the album's length sits, as a share of the record's radius. */
  function groove(share) { return OUTER - share * (OUTER - INNER); }
  /* Track gaps drawn on the record, so the bands match the real track lengths. */
  function bands() {
    var a = album(), at = 0, stops = [];
    for (var i = 1; i < a.tracks.length; i++) {
      at += a.tracks[i - 1].seconds;
      var r = groove(at / a.seconds) * 100;
      stops.unshift('transparent ' + (r - 0.22).toFixed(2) + '%', BAND + ' ' + (r - 0.22).toFixed(2) + '%',
        BAND + ' ' + (r + 0.22).toFixed(2) + '%', 'transparent ' + (r + 0.22).toFixed(2) + '%');
    }
    return stops.length && a.seconds ? 'radial-gradient(closest-side, ' + stops.join(', ') + ')' : 'none';
  }

  /* Each track takes the light a little differently, as passages cut louder and quieter do. */
  function shades() {
    var a = album(), at = 0, stops = [];
    for (var i = 0; i < a.tracks.length; i++) {
      var from = groove(at / a.seconds) * 100;
      at += a.tracks[i].seconds;
      var to = groove(at / a.seconds) * 100;
      var dim = 'rgba(0,0,0,' + (0.03 + 0.2 * ((a.tracks[i].seconds * 7.13 + i * 0.37) % 1)).toFixed(3) + ')';
      stops.unshift(dim + ' ' + to.toFixed(2) + '%', dim + ' ' + from.toFixed(2) + '%');
    }
    return a.seconds ? 'radial-gradient(closest-side, transparent ' + INNER * 100 + '%, ' + stops.join(', ') + ', transparent ' + OUTER * 100 + '%)' : 'none';
  }

  /* ---------- state to screen ---------- */
  function setText(key, value, fade) {
    $$('[data-t="' + key + '"]').forEach(function (el) {
      if (el.textContent === String(value)) return;
      el.textContent = value;
      if (fade && !reduce.matches) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: 'ease-out' });
    });
  }
  /* What moves while a track plays: the times, the seek bar and the arm. */
  function tick() {
    var total = length(), pos = Math.min(state.pos, total);
    setText('elapsed', fmt(pos));
    setText('remain', '-' + fmt(total - pos));
    app.style.setProperty('--seek', (total ? pos / total : 0).toFixed(4));
    $$('[data-slider="seek"]').forEach(function (s) { s.setAttribute('aria-valuenow', Math.round(pos)); s.setAttribute('aria-valuemax', Math.round(total)); s.setAttribute('aria-valuetext', fmt(pos) + ' of ' + fmt(total)); });
    placeArm();
  }
  function render(trackChanged) {
    app.dataset.view = state.view;
    app.dataset.playing = state.playing;
    app.dataset.crackle = state.crackle;
    app.dataset.loaded = state.album >= 0;
    setText('crackle', state.crackle ? 'on' : 'off');
    app.style.setProperty('--vol', state.volume.toFixed(3));
    $$('[data-act="play"]').forEach(function (b) { b.setAttribute('aria-label', state.playing ? 'Pause' : 'Play'); });
    $$('[data-act="crackle"]').forEach(function (b) { b.setAttribute('aria-checked', state.crackle); });
    $$('[data-slider="volume"]').forEach(function (s) { s.setAttribute('aria-valuenow', Math.round(state.volume * 100)); });
    posters.forEach(function (p, i) {
      p.classList.toggle('is-current', i === state.album);
      p.classList.toggle('is-playing', i === state.album && state.playing);
    });
    if (state.album < 0) { document.title = 'Walnut'; return; }
    var a = album(), t = track();
    setText('album', a.album, trackChanged === true);
    setText('artist', a.artist, trackChanged === true);
    setText('year', a.year);
    setText('track', t.title, trackChanged === true);
    setText('trackn', state.track + 1);
    setText('trackcount', a.tracks.length);
    document.title = (state.playing ? t.title + ', ' : '') + a.album + ' - Walnut';
    tick();
  }

  /* Puts a record on the player: its covers, its bands and its first track. */
  var sleeveUrl = '';
  function load(i) {
    state.album = i;
    var a = album();
    $$('[data-cover]').forEach(function (img) { img.src = a.url || BLANK; });
    $$('[data-disc]').forEach(function (d) { d.style.setProperty('--bands', bands()); });
    $('[data-wear]').style.setProperty('--tracks', shades());
    /* the sleeve by the record is big, so it gets the cover at full size once that is decoded */
    Library.fullCover(a).then(function (blob) {
      if (!blob || album() !== a) return;
      var url = URL.createObjectURL(blob), probe = new Image();
      probe.src = url;
      return probe.decode().then(function () {
        if (album() !== a) { URL.revokeObjectURL(url); return; }
        $('img', sleeve).src = url;
        if (sleeveUrl) URL.revokeObjectURL(sleeveUrl);
        sleeveUrl = url;
      });
    }).catch(function () {});
    startTrack(0);
  }

  /* ---------- transport ---------- */
  function setPlaying(p) {
    clearTimeout(pendingPlay);
    if (state.album < 0 || state.playing === p) return;
    state.playing = p;
    if (!p) liftNeedle();
    if (session) session.playbackState = p ? 'playing' : 'paused';
    rampTo(p ? 1 : 0, p ? 1500 : 2600);
    render();
  }
  function advance(auto) {
    if (state.album < 0) return;
    var n = Queue.next(album().tracks.length, state.track, auto);
    if (!n.changed) return;
    if (n.stop) setPlaying(false);
    startTrack(n.index);
  }
  function back() {
    if (state.album < 0) return;
    var p = Queue.prev(state.track, state.pos);
    if (p.changed) startTrack(p.index);
    else { audio().currentTime = 0; position(); render(true); }
  }
  function seekTo(sec) {
    if (state.album < 0) return;
    audio().currentTime = clamp(sec, 0, Math.max(0, length() - 0.25));
    position();
    render();
  }
  function seekBy(sec) { seekTo(state.pos + sec); }
  function setVolume(v) {
    state.volume = clamp(v, 0, 1);
    players.forEach(function (p) { p.volume = state.volume; });
    crackleSync();
    render();
  }
  function toggleCrackle() { state.crackle = !state.crackle; crackleSync(); render(); }

  /* ---------- wall to record and back ---------- */
  function setView(v) {
    state.view = v;
    wall.inert = v !== 'wall';
    deck.inert = v !== 'deck';
    render();
  }
  /* A cover picked on the wall puts its record on and plays it, unless that
     record is already playing. R and the now-playing bar (toggled) only
     change the view: the sleeve flies from the bar and nothing restarts. */
  function openAlbum(i, poster, toggled) {
    var same = i === state.album;
    var putOn = !toggled && !(same && state.playing);
    var img = poster && ($('[data-fly]', poster) || $('.cover', poster));
    var from = img && img.getBoundingClientRect();
    clearTimeout(pendingPlay);
    if (!same) { setPlaying(false); load(i); }
    setView('deck');
    measure();
    if (from && !reduce.matches) {
      var s = box(sleeve), r = box(record);
      sleeve.animate([
        { transform: 'translate(' + (from.left + from.width / 2 - s.cx) + 'px,' + (from.top + from.height / 2 - s.cy) + 'px) scale(' + (from.width / s.w) + ') rotate(0deg)' },
        { transform: 'translate(0px,0px) scale(1) ' + SLEEVE_REST }
      ], { duration: FLY_MS, easing: 'cubic-bezier(.2,.75,.25,1)' });
      if (putOn) {
        var inside = 'translate(' + (s.cx - r.cx) + 'px,' + (s.cy - r.cy) + 'px) scale(' + (s.w * 0.94 / r.w) + ')';
        record.animate([
          { transform: inside, opacity: 0, offset: 0 },
          { transform: inside, opacity: 1, offset: 0.02 },
          { transform: 'translate(0px,0px) scale(1)', opacity: 1, offset: 1 }
        ], { duration: SLIDE_MS, delay: WAIT_MS, fill: 'backwards', easing: 'cubic-bezier(.45,.05,.2,1)' });
      }
    }
    if (putOn) pendingPlay = setTimeout(function () { setPlaying(true); }, reduce.matches ? 0 : WAIT_MS + SLIDE_MS + 120);
    $('[data-act="play"]', deck).focus({ preventScroll: true });
  }
  function backToWall() {
    var poster = posters[state.album], img = $('.cover', poster);
    var s = box(sleeve);
    setView('wall');
    poster.scrollIntoView({ block: 'nearest' });
    poster.focus({ preventScroll: true });
    if (!reduce.matches) {
      var r = img.getBoundingClientRect();
      poster.style.zIndex = 5;
      img.animate([
        { transform: 'translate(' + (s.cx - r.left - r.width / 2) + 'px,' + (s.cy - r.top - r.height / 2) + 'px) scale(' + (s.w / r.width) + ')' },
        { transform: 'translate(0px,0px) scale(1)' }
      ], { duration: 460, easing: 'cubic-bezier(.2,.75,.25,1)' }).onfinish = function () { poster.style.zIndex = ''; };
    }
  }
  /* From the wall to the record that is on, without touching playback. */
  function showRecord() {
    if (state.view === 'wall' && state.album >= 0) openAlbum(state.album, $('[data-now]'), true);
  }

  /* ---------- the opening: the wall in the dark, one line, then the lights ---------- */
  var folder = null, skip = null, skipped = false;
  function showLine(text) {
    var el = $('[data-line]');
    if (!el.textContent) { el.textContent = text; return; }
    opening.classList.remove('is-up');
    setTimeout(function () { el.textContent = text; opening.classList.add('is-up'); }, reduce.matches ? 0 : 450);
  }
  function dip(text) {
    stage = 'dark';
    app.dataset.lights = 'off';
    opening.classList.remove('is-leaving');
    showLine(text);
  }
  /* U or a click in the dark. This must run inside the key press or click:
     the folder dialog and Helium's permission prompt both insist on it. */
  function begin() {
    stage = 'asking';
    app.dataset.lights = 'glow';
    var asked = folder
      ? Library.allow(folder).then(function (ok) { return ok ? folder : 'refused'; })
      : Library.choose();
    asked.then(function (h) {
      if (h === 'refused') { folder = null; dip(Lines.AFTER.refused); }
      else if (!h) dip(Lines.AFTER.cancelled);
      else lightsOn(h);
    }).catch(function () { dip(Lines.AFTER.cancelled); });
  }
  /* Reads the folder and lands the covers row by row as they are read. */
  async function lightsOn(h) {
    var t0 = performance.now(), result;
    stage = 'landing';
    app.dataset.lights = 'on';
    try {
      result = await Library.scan(h);
    } catch (e) {
      folder = null;
      return dip(Lines.AFTER.moved);
    }
    if (!result.albums.length) { folder = null; return dip(Lines.AFTER.empty); }
    opening.classList.add('is-leaving');
    await land(h, result.albums);
    timing.wall = performance.now() - t0;
    timing.tracks = result.tracks;
    timing.read = result.read;
    setTimeout(function () { opening.remove(); $('[data-dark]').remove(); }, skipped || reduce.matches ? 0 : 900);
  }
  /* Puts a folder's albums on the wall. A cover can be picked as soon as it has landed. */
  async function land(h, list) {
    folder = h;
    stage = 'landing';
    skipped = false;
    buildWall(list);
    var cols = columns(), rows = Math.ceil(posters.length / cols);
    var done = albums.map(function () { var open; var p = new Promise(function (r) { open = r; }); p.open = open; return p; });
    Library.pool(albums, 4, function (a, i) {
      return Library.wallCover(a).catch(function () { return Library.plainCover(a); }).then(function (blob) {
        a.url = URL.createObjectURL(blob);
        return setCover(i);
      }).then(done[i].open, done[i].open);
    });
    for (var r = 0; r < rows; r++) {
      var from = r * cols, row = posters.slice(from, from + cols);
      await Promise.all(done.slice(from, from + cols));
      var seen = !skipped && !reduce.matches && row[0].offsetTop < scroller.scrollTop + scroller.clientHeight;
      row.forEach(function (p, c) {
        if (seen) p.style.setProperty('--d', c * 45 + 'ms'); else p.classList.add('still');
        p.classList.add('landed');
      });
      if (seen) await Promise.race([wait(120), new Promise(function (res) { skip = res; })]);
    }
    skip = null;
    stage = 'wall';
  }
  function skipLanding() {
    skipped = true;
    posters.forEach(function (p) { p.classList.add('still'); });
    if (skip) skip();
  }
  /* U once the wall is up: choose a different folder. An empty one is ignored. */
  async function changeFolder() {
    var old = folder, h = await Library.choose().catch(function () { return null; });
    if (!h) return;
    var result = await Library.scan(h).catch(function () { return null; });
    if (!result || !result.albums.length) { if (Library.remembers()) Library.set('folder', old.queryPermission ? old : undefined); return; }
    setPlaying(false);
    audio().pause();
    token++; standbyToken++; standby = null;
    state.album = -1;
    if (state.view === 'deck') setView('wall');
    render();
    await land(h, result.albums);
  }
  function offer() {
    var b = $('[data-borrow]');
    if (!$('[data-sample]')) return;
    b.textContent = Lines.BORROW;
    b.hidden = false;
    b.addEventListener('click', function (e) {
      e.stopPropagation(); /* a click anywhere else on the opening asks for a folder */
      if (stage === 'dark') lightsOn(Library.samples());
    });
  }
  async function boot() {
    buildGhosts();
    setView('wall');
    var visits = 0, last;
    try {
      var kept = await Promise.all([Library.get('visits'), Library.get('line'), Library.remembered()]);
      visits = kept[0] || 0;
      last = kept[1];
      folder = kept[2];
    } catch (e) { /* storage cleared or refused: behave as a first visit */ }
    var line = Lines.pick(visits, last, !!folder, new Date().getHours(), Math.random());
    Library.set('visits', visits + 1).catch(function () {});
    Library.set('line', line).catch(function () {});
    showLine(line);
    if (!folder) {
      $('[data-note]').textContent = Lines.NOTE + (Library.remembers() ? '' : ' ' + Lines.EACH);
      /* the samples are the last thing in the file, so the offer waits until all of it is here */
      if (document.readyState === 'complete') offer(); else addEventListener('load', offer);
    }
    requestAnimationFrame(function () { opening.classList.add('is-up'); });
    /* a reload in the same sitting still holds the permission, so the lights can come up unasked */
    if (folder && await folder.queryPermission({ mode: 'read' }).catch(function () { return ''; }) === 'granted') lightsOn(folder);
  }

  /* ---------- sliders: click, drag, and the arrow keys through the shortcuts ---------- */
  $$('[data-slider]').forEach(function (el) {
    var kind = el.dataset.slider, knob = el.dataset.kind === 'knob';
    var rail = $('[data-track]', el) || el;
    el.setAttribute('role', 'slider');
    el.setAttribute('aria-valuemin', 0);
    if (kind === 'volume') el.setAttribute('aria-valuemax', 100);
    el.tabIndex = 0;
    function value(e) {
      var r = rail.getBoundingClientRect();
      if (knob) {
        var deg = Math.atan2(e.clientX - (r.left + r.width / 2), -(e.clientY - (r.top + r.height / 2))) * 180 / Math.PI;
        return clamp((deg + 135) / 270, 0, 1);
      }
      return clamp((e.clientX - r.left) / r.width, 0, 1);
    }
    function apply(e) {
      if (kind === 'seek') { if (state.album >= 0) seekTo(value(e) * length()); } else setVolume(value(e));
    }
    el.addEventListener('pointerdown', function (e) {
      el.setPointerCapture(e.pointerId);
      el.classList.add('is-dragging');
      apply(e);
    });
    el.addEventListener('pointermove', function (e) { if (el.classList.contains('is-dragging')) apply(e); });
    var end = function () { el.classList.remove('is-dragging'); };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  });

  /* ---------- buttons and shortcuts ---------- */
  var actions = {
    play: function () { setPlaying(!state.playing); },
    prev: back,
    next: function () { advance(false); },
    wall: function () { if (state.view === 'deck') backToWall(); },
    deck: showRecord,
    crackle: toggleCrackle
  };
  opening.addEventListener('click', function () {
    if (stage === 'dark') begin();
  });
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]');
    if (b && actions[b.dataset.act]) actions[b.dataset.act]();
  });
  document.addEventListener('keydown', function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    var k = e.key, onDeck = state.view === 'deck', hit = true;
    if (stage !== 'wall') {
      if (stage === 'dark' && (k === 'u' || k === 'U')) { begin(); e.preventDefault(); }
      if (stage !== 'landing' || !posters.length || k === 'Shift' || k === 'u' || k === 'U') return;
      skipLanding(); /* and the key then does its own job */
    }
    if (k === ' ') actions.play();
    else if (k === '[') back();
    else if (k === ']') advance(false);
    else if (k === 'Escape') { if (onDeck) backToWall(); else hit = false; }
    else if (k === 'r' || k === 'R') { if (onDeck) backToWall(); else showRecord(); }
    else if (k === 'c' || k === 'C') toggleCrackle();
    else if (k === 'u' || k === 'U') changeFolder();
    else if (k === 'ArrowLeft') { if (onDeck) seekBy(-5); else moveFocus(-1, 0); }
    else if (k === 'ArrowRight') { if (onDeck) seekBy(5); else moveFocus(1, 0); }
    else if (k === 'ArrowUp') { if (onDeck) setVolume(state.volume + 0.05); else moveFocus(0, -1); }
    else if (k === 'ArrowDown') { if (onDeck) setVolume(state.volume - 0.05); else moveFocus(0, 1); }
    else hit = false;
    if (hit) e.preventDefault();
  });
  /* Space is play and pause everywhere, so it must not also press the focused button. */
  document.addEventListener('keyup', function (e) { if (e.key === ' ') e.preventDefault(); });

  var resizeId = 0;
  addEventListener('resize', function () {
    clearTimeout(resizeId);
    resizeId = setTimeout(function () { geo = null; placeArm(); }, 120);
  });

  /* open() takes any folder handle, so the checks in tests/check.js can run without the system dialog */
  self.WALNUT = { state: state, rate: function () { return rate; }, timing: timing, stage: function () { return stage; }, albums: function () { return albums; }, crackle: function () { return ctx ? ctx.state : 'none'; }, open: lightsOn };
  boot();
})();
