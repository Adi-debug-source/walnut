/* Reads the tags of an MP4 audio file (.m4a): title, artist, album, year,
   track and disc number, length and the embedded cover. It only ever reads:
   the caller passes a function that returns bytes from the file. */
(function (root) {
  'use strict';

  var HEADER = 16;
  var utf8 = new TextDecoder('utf-8');
  var C = String.fromCharCode(169); /* the copyright sign that starts Apple's tag names */

  function type(b, at) { return String.fromCharCode(b[at], b[at + 1], b[at + 2], b[at + 3]); }
  function u32(b, at) { return ((b[at] << 24) | (b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3]) >>> 0; }
  function u16(b, at) { return (b[at] << 8) | b[at + 1]; }
  function u64(b, at) { return u32(b, at) * 4294967296 + u32(b, at + 4); }

  /* One atom header at `at` inside `b`, or null when it does not fit. */
  function header(b, at, end) {
    if (at + 8 > end) return null;
    var size = u32(b, at), head = 8;
    if (size === 1) {
      if (at + 16 > end) return null;
      size = u64(b, at + 8); head = 16;
    } else if (size === 0) size = end - at;
    if (size < head) return null;
    return { type: type(b, at + 4), start: at, body: at + head, end: at + size };
  }

  /* The children of a container, as a map from type to the first atom of that type. */
  function children(b, from, to) {
    var out = {}, at = from, a;
    while ((a = header(b, at, to)) && a.end <= to) {
      if (!out[a.type]) out[a.type] = a;
      at = a.end;
    }
    return out;
  }

  /* The payload of an ilst item: its 'data' atom, after the type and locale words. */
  function data(b, item) {
    var d = children(b, item.body, item.end).data;
    if (!d || d.body + 8 > d.end) return null;
    return { kind: u32(b, d.body) & 0xffffff, from: d.body + 8, to: d.end };
  }
  function text(b, item) {
    var d = item && data(b, item);
    return d ? utf8.decode(b.subarray(d.from, d.to)).replace(/\0+$/, '').trim() : '';
  }
  function pair(b, item) {
    var d = item && data(b, item);
    if (!d || d.to - d.from < 6) return [0, 0];
    return [u16(b, d.from + 2), u16(b, d.from + 4)];
  }

  /* Tags from the bytes of a whole 'moov' atom (header included). */
  function parseMoov(b) {
    var out = { title: '', artist: '', albumArtist: '', album: '', year: '', track: 0, trackCount: 0, disc: 0, seconds: 0, cover: null };
    var top = header(b, 0, b.length);
    if (!top || top.type !== 'moov') return out;
    var moov = children(b, top.body, Math.min(top.end, b.length));

    if (moov.mvhd) {
      var m = moov.mvhd.body, v1 = b[m] === 1;
      var scale = u32(b, m + (v1 ? 20 : 12));
      var length = v1 ? u64(b, m + 24) : u32(b, m + 16);
      if (scale) out.seconds = length / scale;
    }

    var udta = moov.udta && children(b, moov.udta.body, moov.udta.end);
    var meta = udta && udta.meta;
    if (!meta) return out;
    /* 'meta' normally starts with four bytes of version and flags; QuickTime files leave them out. */
    var skip = type(b, meta.body + 4) === 'hdlr' ? 0 : 4;
    var ilst = children(b, meta.body + skip, meta.end).ilst;
    if (!ilst) return out;
    var t = children(b, ilst.body, ilst.end);

    out.title = text(b, t[C + 'nam']);
    out.artist = text(b, t[C + 'ART']);
    out.albumArtist = text(b, t.aART);
    out.album = text(b, t[C + 'alb']);
    out.year = (text(b, t[C + 'day']).match(/\d{4}/) || [''])[0];
    var trk = pair(b, t.trkn), dsk = pair(b, t.disk);
    out.track = trk[0]; out.trackCount = trk[1]; out.disc = dsk[0];

    var c = t.covr && data(b, t.covr);
    if (c && c.to > c.from) {
      out.cover = { bytes: b.subarray(c.from, c.to), type: c.kind === 14 ? 'image/png' : 'image/jpeg', start: c.from, length: c.to - c.from };
    }
    return out;
  }

  /* Finds 'moov' by walking the top-level atoms, then reads and parses it.
     read(offset, length) resolves to a Uint8Array; size is the file's length. */
  async function readTags(read, size) {
    var at = 0;
    while (at + 8 <= size) {
      var head = await read(at, Math.min(HEADER, size - at));
      var a = header(head, 0, head.length);
      if (!a) break;
      var length = u32(head, 0) === 0 ? size - at : a.end;
      if (a.type === 'moov') {
        var tags = parseMoov(await read(at, length));
        /* where the picture sits in the file, so it can be read again without the rest */
        if (tags.cover) tags.cover.start += at;
        return tags;
      }
      at += length;
    }
    return parseMoov(new Uint8Array(0));
  }

  var api = { readTags: readTags, parseMoov: parseMoov };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.WalnutTags = api;
})(typeof self !== 'undefined' ? self : this);
