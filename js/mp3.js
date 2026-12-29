/* Reads the tags of an MP3 file: the same fields tags.js finds in an MP4,
   from the ID3v2 tag at the front (2.2, 2.3 or 2.4), or the old ID3v1 tag in
   the last 128 bytes. The length is worked out from the first sound frame.
   It only ever reads: the caller passes a function that returns bytes. */
(function (root) {
  'use strict';

  var latin = new TextDecoder('windows-1252');
  var TEXT = [latin, new TextDecoder('utf-16le'), new TextDecoder('utf-16be'), new TextDecoder('utf-8')];
  /* ID3v2.2 has three-letter names for the same frames */
  var SHORT = { TT2: 'TIT2', TP1: 'TPE1', TP2: 'TPE2', TAL: 'TALB', TYE: 'TYER', TRK: 'TRCK', TPA: 'TPOS', TCP: 'TCMP', PIC: 'APIC' };
  var RATES = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };
  var KBPS = {
    v1l1: [0, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448],
    v1l2: [0, 32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384],
    v1l3: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
    v2l1: [0, 32, 48, 56, 64, 80, 96, 112, 128, 144, 160, 176, 192, 224, 256],
    v2l23: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]
  };

  function ascii(b, at, n) { return String.fromCharCode.apply(null, b.subarray(at, at + n)); }
  function u32(b, at) { return ((b[at] << 24) | (b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3]) >>> 0; }
  function u24(b, at) { return (b[at] << 16) | (b[at + 1] << 8) | b[at + 2]; }
  /* ID3 writes its sizes with seven bits to a byte */
  function safe32(b, at) { return (b[at] << 21) | (b[at + 1] << 14) | (b[at + 2] << 7) | b[at + 3]; }

  /* 'Unsynchronisation' puts a zero after every 0xFF so that no player takes a
     tag for sound. This takes the zeros out again. */
  function sync(b) {
    var out = new Uint8Array(b.length), n = 0;
    for (var i = 0; i < b.length; i++) {
      out[n++] = b[i];
      if (b[i] === 0xff && b[i + 1] === 0) i++;
    }
    return out.subarray(0, n);
  }
  /* Where byte `n` of sync(b) sits in b. */
  function rawAt(b, n) {
    var i = 0;
    while (n-- > 0) i += b[i] === 0xff && b[i + 1] === 0 ? 2 : 1;
    return i;
  }

  function text(b) {
    var from = 1, kind = b[0], how = TEXT[kind];
    if (!how) { how = latin; from = 0; }
    if (kind === 1 && b[1] === 0xfe && b[2] === 0xff) how = TEXT[2];
    /* 2.4 keeps several names in one frame, with a zero between them */
    return how.decode(b.subarray(from)).replace(/\ufeff/g, '').split('\0').map(function (s) { return s.trim(); }).filter(Boolean).join(', ');
  }

  /* The picture inside an APIC or PIC frame: its type, and where its bytes start. */
  function picture(b, old) {
    var at = 1, type;
    if (old) { type = ascii(b, 1, 3) === 'PNG' ? 'image/png' : 'image/jpeg'; at = 4; }
    else {
      while (at < b.length && b[at]) at++;
      type = ascii(b, 1, at - 1).toLowerCase();
      if (type === '-->') return null; /* a link, not a picture */
      if (type.indexOf('/') < 0) type = type === 'png' ? 'image/png' : 'image/jpeg';
      at++;
    }
    var front = b[at++] === 3, wide = b[0] === 1 || b[0] === 2;
    while (at < b.length && (b[at] || (wide && b[at + 1]))) at += wide ? 2 : 1;
    at += wide ? 2 : 1;
    return at < b.length ? { type: type, start: at, front: front } : null;
  }

  function blank() {
    return { title: '', artist: '', albumArtist: '', album: '', year: '', track: 0, trackCount: 0, disc: 0, seconds: 0, cover: null };
  }

  /* Tags from the bytes of a whole ID3v2 tag, its ten-byte header included. */
  function parseId3(b) {
    var out = blank(), version = b[3], old = version === 2, head = old ? 6 : 10;
    var whole = version < 4 && (b[5] & 0x80) !== 0; /* before 2.4 the zeros run through the entire tag */
    var raw = b.subarray(10), body = whole ? sync(raw) : raw, at = 0, f = {}, best = null;
    function sizeAt(p) { return old ? u24(body, p + 3) : version === 4 ? safe32(body, p + 4) : u32(body, p + 4); }
    /* how much a place looks like the end of a frame: another frame or the end of the tag, then empty space */
    function ends(p) { return p === body.length || /^[A-Z][A-Z0-9]{3}$/.test(ascii(body, p, 4)) ? 2 : u32(body, p) === 0 ? 1 : 0; }

    if (!old && (b[5] & 0x40)) at = version === 4 ? safe32(body, 0) : u32(body, 0) + 4;
    while (at + head < body.length && body[at]) {
      var name = ascii(body, at, old ? 3 : 4), size = sizeAt(at), from = at + head;
      /* iTunes once wrote 2.4 tags with plain sizes: believe whichever ends in the better place */
      if (version === 4 && ends(from + u32(body, at + 4)) > ends(from + size)) size = u32(body, at + 4);
      if (from + size > body.length) break;
      var flags = old ? 0 : body[at + 9], zeros = false, end = from + size;
      at = end;
      if (version === 4) {
        if (flags & 0x0c) continue; /* compressed or encrypted */
        zeros = ((flags & 0x02) | (b[5] & 0x80)) !== 0;
        if (flags & 0x40) from += 1;
        if (flags & 0x01) from += 4;
      } else if (flags & 0xc0) continue;
      else if (flags & 0x20) from += 1;

      name = SHORT[name] || name;
      var held = body.subarray(from, end), data = zeros ? sync(held) : held;
      if (name === 'APIC') {
        var p = picture(data, old);
        if (!p || (best && (best.front || !p.front))) continue;
        best = p;
        /* start and length are where the picture sits in the file, zeros and all */
        var start = zeros ? from + rawAt(held, p.start) : from + p.start, stop = end;
        if (whole) { start = rawAt(raw, start); stop = rawAt(raw, end); }
        out.cover = { bytes: data.subarray(p.start), type: p.type, start: 10 + start, length: stop - start, zeros: zeros || whole };
      } else if (name[0] === 'T' && !f[name]) f[name] = text(data);
    }

    out.title = f.TIT2 || '';
    out.artist = f.TPE1 || '';
    out.albumArtist = f.TPE2 || (f.TCMP === '1' ? 'Various artists' : '');
    out.album = f.TALB || '';
    out.year = ((f.TDRC || f.TYER || '').match(/\d{4}/) || [''])[0];
    var trk = (f.TRCK || '').split('/');
    out.track = parseInt(trk[0], 10) || 0;
    out.trackCount = parseInt(trk[1], 10) || 0;
    out.disc = parseInt(f.TPOS, 10) || 0;
    return out;
  }

  /* The 128 bytes of an ID3v1 tag, which has no album artist and no picture. */
  function parseOld(b) {
    var out = blank();
    function field(at, n) { return latin.decode(b.subarray(at, at + n)).split('\0')[0].trim(); }
    out.title = field(3, 30);
    out.artist = field(33, 30);
    out.album = field(63, 30);
    out.year = (field(93, 4).match(/\d{4}/) || [''])[0];
    if (!b[125]) out.track = b[126];
    return out;
  }

  /* One sound frame's header, or null when these four bytes are not one. */
  function frame(b, at) {
    if (at + 4 > b.length || b[at] !== 0xff || (b[at + 1] & 0xe0) !== 0xe0) return null;
    var version = (b[at + 1] >> 3) & 3, layer = 4 - ((b[at + 1] >> 1) & 3), one = version === 3;
    var bits = b[at + 2] >> 4, rate = RATES[version] && RATES[version][(b[at + 2] >> 2) & 3];
    if (layer === 4 || !rate || !bits || bits === 15) return null;
    var kbps = KBPS[one ? 'v1l' + layer : layer === 1 ? 'v2l1' : 'v2l23'][bits];
    var samples = layer === 1 ? 384 : layer === 3 && !one ? 576 : 1152, pad = (b[at + 2] >> 1) & 1;
    return {
      kbps: kbps, rate: rate, samples: samples,
      size: layer === 1 ? (Math.floor(12000 * kbps / rate) + pad) * 4 : Math.floor(samples / 8 * 1000 * kbps / rate) + pad,
      side: one ? ((b[at + 3] >> 6) === 3 ? 17 : 32) : ((b[at + 3] >> 6) === 3 ? 9 : 17)
    };
  }

  /* The length in seconds, from the first stretch of sound and the number of
     bytes of sound. A file of varying bit rate says how many frames it has. */
  function seconds(b, bytes) {
    for (var at = 0; at + 4 <= b.length; at++) {
      var f = frame(b, at);
      if (!f || (at + f.size + 4 <= b.length && !frame(b, at + f.size))) continue;
      var x = at + 4 + f.side, mark = ascii(b, x, 4);
      if ((mark === 'Xing' || mark === 'Info') && (b[x + 7] & 1)) return u32(b, x + 8) * f.samples / f.rate;
      if (ascii(b, at + 36, 4) === 'VBRI') return u32(b, at + 50) * f.samples / f.rate;
      return (bytes - at) / (f.kbps * 125);
    }
    return 0;
  }

  /* read(offset, length) resolves to a Uint8Array; size is the file's length. */
  async function readTags(read, size) {
    var head = await read(0, Math.min(10, size)), from = 0, out = null;
    if (ascii(head, 0, 3) === 'ID3') {
      from = 10 + safe32(head, 6);
      out = parseId3(await read(0, Math.min(from, size)));
      if (head[5] & 0x10) from += 10; /* a 2.4 tag can end with a footer */
    }
    var tail = size >= 128 ? await read(size - 128, 128) : new Uint8Array(0), old = ascii(tail, 0, 3) === 'TAG';
    out = out || blank();
    if (old) {
      var short = parseOld(tail);
      Object.keys(short).forEach(function (k) { if (!out[k]) out[k] = short[k]; });
    }
    if (from < size) out.seconds = seconds(await read(from, Math.min(16384, size - from)), size - from - (old ? 128 : 0));
    return out;
  }

  var api = { readTags: readTags, sync: sync };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.WalnutMp3 = api;
})(typeof self !== 'undefined' ? self : this);
