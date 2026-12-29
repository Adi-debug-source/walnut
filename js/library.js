/* The music folder: choosing it, remembering it, reading it fresh on every
   open, and a cache so only new or changed files are read again. The folder
   is opened read only; everything kept between visits lives in IndexedDB.
   Firefox and Safari have no folder handles, so there the folder comes from a
   file input, for this visit only: the page cannot open it again by itself. */
(function (root) {
  'use strict';

  var Tags = root.WalnutTags, Mp3 = root.WalnutMp3, Queue = root.WalnutQueue;
  var AUDIO = /\.(mp3|m4a|m4b|mp4)$/i;
  var COVER_PX = 512; /* a wall cover is about 220 CSS pixels wide at 5 across, twice that on a Retina screen */
  var handles = new Map(); /* path to file handle, for this visit */
  var dbPromise = null;

  /* ---------- IndexedDB ---------- */
  function db() {
    if (!dbPromise) {
      dbPromise = new Promise(function (resolve, reject) {
        /* every file:// page shares one origin, so the name must be the player's own. It was called Sleeve
           until 26 December 2026; the old name stays, because folders and covers are kept under it */
        var open = indexedDB.open('sleeve-player', 1);
        open.onupgradeneeded = function () {
          open.result.createObjectStore('kv');
          open.result.createObjectStore('tracks', { keyPath: 'path' });
          open.result.createObjectStore('covers', { keyPath: 'path' });
        };
        open.onsuccess = function () { resolve(open.result); };
        open.onerror = function () { reject(open.error); };
      });
    }
    return dbPromise;
  }
  function request(store, mode, work) {
    return db().then(function (d) {
      return new Promise(function (resolve, reject) {
        var tx = d.transaction(store, mode), result;
        var r = work(tx.objectStore(store));
        if (r) r.onsuccess = function () { result = r.result; };
        tx.oncomplete = function () { resolve(result); };
        tx.onerror = tx.onabort = function () { reject(tx.error); };
      });
    });
  }
  function get(key) { return request('kv', 'readonly', function (s) { return s.get(key); }); }
  function set(key, value) { return request('kv', 'readwrite', function (s) { s.put(value, key); }); }

  /* ---------- the folder ---------- */
  function remembered() { return get('folder').catch(function () { return null; }); }

  /* False where the browser cannot keep a folder from one visit to the next. */
  function remembers() { return 'showDirectoryPicker' in root; }

  /* Loose files, dressed as the folder they came from. Each has its path in that folder. */
  function given(files) {
    return {
      kind: 'directory',
      values: async function* () {
        for (var f of files) {
          if (!/(^|\/)\./.test(f.path)) yield { kind: 'file', name: f.path, getFile: Promise.resolve.bind(Promise, f.file) };
        }
      }
    };
  }
  /* The invented records build.js packs into the one-file page, for somebody with no music files. Null where there are none. */
  function samples() {
    var packed = Array.from(document.querySelectorAll('[data-sample]'));
    return packed.length ? given(packed.map(function (el) {
      var bytes = Uint8Array.from(atob(el.textContent), function (c) { return c.charCodeAt(0); });
      return { path: el.dataset.sample, file: new File([bytes], 'sample.mp3', { type: 'audio/mpeg', lastModified: 0 }) };
    })) : null;
  }
  function chooseFiles() {
    return new Promise(function (resolve) {
      var input = document.createElement('input');
      input.type = 'file';
      input.webkitdirectory = true;
      input.hidden = true;
      input.onchange = function () { input.remove(); resolve(given(Array.from(input.files, function (f) { return { path: f.webkitRelativePath.split('/').slice(1).join('/'), file: f }; }))); };
      input.oncancel = function () { input.remove(); resolve(null); };
      document.body.appendChild(input); /* Safari throws a loose one away while its dialog is up, and the answer with it */
      input.click();
    });
  }

  /* Opens the system dialog. Must be called from a key press or a click.
     Resolves to null when the dialog is cancelled. */
  async function choose() {
    var handle;
    if (!remembers()) return chooseFiles();
    try {
      handle = await root.showDirectoryPicker({ id: 'sleeve-music', mode: 'read', startIn: 'music' });
    } catch (e) {
      if (e.name === 'AbortError') return null;
      throw e;
    }
    await set('folder', handle);
    return handle;
  }

  /* Asks Helium to let the page read a remembered folder again. Must be
     called from a key press or a click. False when refused or the folder has gone. */
  async function allow(handle) {
    try {
      if (await handle.queryPermission({ mode: 'read' }) === 'granted') return true;
      return await handle.requestPermission({ mode: 'read' }) === 'granted';
    } catch (e) {
      return false;
    }
  }

  /* ---------- the scan ---------- */
  async function walk(dir, prefix, out) {
    var below = [];
    for await (var entry of dir.values()) {
      if (entry.name[0] === '.') continue;
      if (entry.kind === 'directory') below.push(walk(entry, prefix + entry.name + '/', out));
      else if (AUDIO.test(entry.name)) out.push({ path: prefix + entry.name, handle: entry });
    }
    await Promise.all(below);
  }

  function pool(items, width, work) {
    var next = 0, out = new Array(items.length);
    function run() {
      if (next >= items.length) return Promise.resolve();
      var i = next++;
      return work(items[i], i).then(function (v) { out[i] = v; return run(); });
    }
    var lanes = [];
    for (var n = 0; n < Math.min(width, items.length); n++) lanes.push(run());
    return Promise.all(lanes).then(function () { return out; });
  }

  function slicer(file) {
    return function (offset, length) {
      return file.slice(offset, offset + length).arrayBuffer().then(function (b) { return new Uint8Array(b); });
    };
  }

  /* Reads the folder and returns its albums in shelf order. A file whose
     path, size and modified time match the cache is not opened again. */
  async function scan(folder) {
    var found = [], cached = new Map();
    var known = request('tracks', 'readonly', function (s) { return s.getAll(); }).catch(function () { return []; });
    await Promise.all([known, walk(folder, '', found)]);
    (await known).forEach(function (t) { cached.set(t.path, t); });

    var fresh = [];
    handles.clear();
    var tracks = await pool(found, 8, async function (f) {
      try {
        var file = await f.handle.getFile();
        handles.set(f.path, f.handle);
        var hit = cached.get(f.path);
        if (hit && hit.size === file.size && hit.modified === file.lastModified) return hit;
        var tags = await (/\.mp3$/i.test(f.path) ? Mp3 : Tags).readTags(slicer(file), file.size);
        var t = Queue.describe(f.path, tags);
        t.size = file.size;
        t.modified = file.lastModified;
        t.cover = tags.cover ? { start: tags.cover.start, length: tags.cover.length, type: tags.cover.type, zeros: tags.cover.zeros } : null;
        fresh.push(t);
        return t;
      } catch (e) {
        return null; /* a file that cannot be read is left off the wall */
      }
    });
    tracks = tracks.filter(Boolean);

    var gone = [];
    cached.forEach(function (t, path) { if (!handles.has(path)) gone.push(path); });
    if (fresh.length || gone.length) {
      /* a browser that keeps nothing (storage refused) still gets its wall */
      await request('tracks', 'readwrite', function (s) {
        fresh.forEach(function (t) { s.put(t); });
        gone.forEach(function (path) { s.delete(path); });
      }).catch(function () {});
      await request('covers', 'readwrite', function (s) { gone.forEach(function (path) { s.delete(path); }); }).catch(function () {});
    }

    var albums = Queue.buildAlbums(tracks);
    albums.forEach(function (a) {
      a.art = a.tracks.find(function (t) { return t.cover; }) || null;
      a.seconds = a.tracks.reduce(function (sum, t) { return sum + t.seconds; }, 0);
    });
    return { albums: albums, tracks: tracks.length, read: fresh.length };
  }

  /* ---------- files and covers ---------- */
  function file(track) { return handles.get(track.path).getFile(); }

  /* The cover as it is in the file, full size, for the sleeve by the record. */
  async function fullCover(album) {
    if (!album.art) return null;
    var f = await file(album.art), c = album.art.cover;
    var held = f.slice(c.start, c.start + c.length, c.type);
    return c.zeros ? new Blob([Mp3.sync(new Uint8Array(await held.arrayBuffer()))], { type: c.type }) : held;
  }

  /* A sleeve for a record that has no picture: plain card with its name on it. */
  function plainCover(album) {
    var canvas = new OffscreenCanvas(1024, 1024), c = canvas.getContext('2d'), sum = 0, y = 190;
    for (var i = 0; i < album.key.length; i++) sum = (sum * 31 + album.key.charCodeAt(i)) % 9973;
    c.fillStyle = ['#6b3a2a', '#3f4a3c', '#33434f', '#7a5a2e', '#4d3346', '#5a4a3a'][sum % 6];
    c.fillRect(0, 0, 1024, 1024);
    c.strokeStyle = 'rgba(243,226,196,.35)';
    c.lineWidth = 4;
    c.strokeRect(56, 56, 912, 912);
    function write(text, size, colour, lines) {
      c.font = size + "px 'Iowan Old Style','Palatino Linotype',Palatino,Georgia,serif";
      c.fillStyle = colour;
      var line = '';
      function put(s) { if (lines-- > 0) { c.fillText(s, 110, y, 804); y += size * 1.15; } }
      text.split(/\s+/).forEach(function (word) {
        var longer = line ? line + ' ' + word : word;
        if (line && c.measureText(longer).width > 804) { put(line); line = word; } else line = longer;
      });
      put(line);
    }
    write(album.album, 100, '#f3e2c4', 5);
    y += 10;
    write(album.artist, 54, 'rgba(243,226,196,.75)', 2);
    return canvas.convertToBlob({ type: 'image/webp', quality: 0.88 });
  }

  /* The cover shrunk for the wall. Made once, then kept in IndexedDB. */
  async function wallCover(album) {
    var t = album.art;
    if (!t) return plainCover(album);
    var kept = await request('covers', 'readonly', function (s) { return s.get(t.path); }).catch(function () { return null; });
    if (kept && kept.size === t.size && kept.modified === t.modified) return kept.blob;
    var bitmap = await createImageBitmap(await fullCover(album), { resizeWidth: COVER_PX, resizeQuality: 'high' });
    var canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    canvas.getContext('2d').drawImage(bitmap, 0, 0);
    bitmap.close();
    var blob = await canvas.convertToBlob({ type: 'image/webp', quality: 0.88 });
    await request('covers', 'readwrite', function (s) { s.put({ path: t.path, size: t.size, modified: t.modified, blob: blob }); }).catch(function () {});
    return blob;
  }

  root.WalnutLibrary = {
    get: get, set: set, remembered: remembered, remembers: remembers, samples: samples, choose: choose, allow: allow,
    scan: scan, file: file, fullCover: fullCover, wallCover: wallCover, plainCover: plainCover, pool: pool
  };
})(self);
