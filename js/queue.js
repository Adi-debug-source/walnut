/* Turns a flat list of tracks into albums in shelf order, and decides what
   next and previous mean. No reading and no playing happens here. */
(function (root) {
  'use strict';

  function parts(path) { return path.split('/'); }

  /* Fills what the tags left empty from the file's place on disk: Artist/Album/01 Title.m4a */
  function describe(path, tags) {
    var p = parts(path), file = p[p.length - 1].replace(/\.[^.]+$/, '');
    var numbered = file.match(/^(?:(\d+)-)?(\d+)[ .\-_]+(.+)$/);
    var artist = tags.artist || tags.albumArtist || p[p.length - 3] || 'Unknown artist';
    return {
      path: path,
      title: tags.title || (numbered ? numbered[3] : file),
      artist: artist,
      albumArtist: tags.albumArtist || artist,
      album: tags.album || p[p.length - 2] || 'Unknown album',
      year: tags.year || '',
      disc: tags.disc || (numbered && numbered[1] ? +numbered[1] : 1),
      track: tags.track || (numbered ? +numbered[2] : 0),
      seconds: tags.seconds || 0
    };
  }

  function sortName(s) { return s.toLowerCase().replace(/^the\s+/, ''); }
  function compare(a, b) { return a < b ? -1 : a > b ? 1 : 0; }

  /* The year most of the tracks carry: singles released ahead of an album are
     dated earlier than the album itself. A tie goes to the earlier year. */
  function commonYear(tracks) {
    var counts = {}, best = '';
    tracks.forEach(function (t) { if (t.year) counts[t.year] = (counts[t.year] || 0) + 1; });
    Object.keys(counts).sort().forEach(function (y) { if (!best || counts[y] > counts[best]) best = y; });
    return best;
  }

  /* Albums by artist, then year, then name. Tracks by disc, then number, then file name. */
  function buildAlbums(tracks) {
    var byKey = new Map();
    tracks.forEach(function (t) {
      var key = (t.albumArtist + '\n' + t.album).toLowerCase();
      var a = byKey.get(key);
      if (!a) byKey.set(key, a = { key: key, album: t.album, artist: t.albumArtist, year: t.year, tracks: [] });
      a.tracks.push(t);
    });
    var albums = Array.from(byKey.values());
    albums.forEach(function (a) {
      a.year = commonYear(a.tracks);
      a.tracks.sort(function (x, y) { return x.disc - y.disc || x.track - y.track || compare(x.path, y.path); });
    });
    albums.sort(function (x, y) {
      return compare(sortName(x.artist), sortName(y.artist)) || compare(x.year, y.year) || compare(sortName(x.album), sortName(y.album));
    });
    return albums;
  }

  /* What the next track is. A record that plays through its last track stops
     and goes back to the start; pressing next on the last track does nothing. */
  function next(count, index, auto) {
    if (index < count - 1) return { index: index + 1, changed: true, stop: false };
    if (auto) return { index: 0, changed: true, stop: true };
    return { index: index, changed: false, stop: false };
  }

  /* Previous goes back a track, unless this one is more than 3 seconds in
     (or is the first), when it starts this one again. */
  function prev(index, seconds) {
    if (seconds > 3 || index === 0) return { index: index, changed: false };
    return { index: index - 1, changed: true };
  }

  var api = { describe: describe, buildAlbums: buildAlbums, next: next, prev: prev };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.WalnutQueue = api;
})(typeof self !== 'undefined' ? self : this);
