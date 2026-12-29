/* The MP3 reader. The files in fixtures/ are tones and a plain picture made with
   ffmpeg; the odder tags are built here, byte by byte. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { readTags } = require('../js/mp3.js');

const fixture = (name) => fs.readFileSync(path.join(__dirname, 'fixtures', name));
const COVER = fixture('cover.jpg');
const SOUND = fixture('bare.mp3');
const tagsOf = (file) => readTags(async (offset, length) => new Uint8Array(file.subarray(offset, offset + length)), file.length);

const u32 = (n) => [n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255];
const safe = (n) => [(n >> 21) & 127, (n >> 14) & 127, (n >> 7) & 127, n & 127];
const stuff = (bytes) => Buffer.from([...bytes].flatMap((x) => (x === 0xff ? [0xff, 0] : [x])));
const words = (s) => Buffer.concat([Buffer.from([0]), Buffer.from(s, 'latin1')]);
const image = (kind) => Buffer.concat([Buffer.from('\0image/jpeg\0', 'latin1'), Buffer.from([kind, 0]), COVER]);
const frame = (id, body, size, flags = 0) => Buffer.concat([Buffer.from(id), Buffer.from(size(body.length)), Buffer.from([0, flags]), body]);
const tag = (version, flags, body) => Buffer.concat([Buffer.from('ID3'), Buffer.from([version, 0, flags, ...safe(body.length)]), body]);

/* The picture as the library cuts it out of the file: by start and length, and without the zeros. */
function cut(file, cover) {
  const { sync } = require('../js/mp3.js');
  const held = new Uint8Array(file.subarray(cover.start, cover.start + cover.length));
  return Buffer.from(cover.zeros ? sync(held) : held);
}

test('an MP3 with 2.3 or 2.4 tags gives its names, numbers, length and cover', async () => {
  for (const name of ['v23.mp3', 'v24.mp3']) {
    const file = fixture(name), got = await tagsOf(file);
    const want = { title: 'Café', artist: 'Fixture', albumArtist: 'Fixtures', album: 'Tones', year: '2019', track: 3, trackCount: 9, disc: 2 };
    for (const key of Object.keys(want)) assert.equal(got[key], want[key], name + ' ' + key);
    assert.ok(Math.abs(got.seconds - 2) < 0.1, name + ' ' + got.seconds + ' s');
    assert.equal(got.cover.type, 'image/jpeg');
    assert.ok(cut(file, got.cover).equals(COVER), name + ' cover');
  }
});

test('an MP3 with no tags gives empty tags and its length', async () => {
  const got = await tagsOf(SOUND);
  assert.deepEqual([got.title, got.artist, got.album, got.cover], ['', '', '', null]);
  assert.ok(Math.abs(got.seconds - 2.04) < 0.05, got.seconds + ' s');
  assert.equal((await tagsOf(Buffer.alloc(0))).seconds, 0);
  assert.equal((await tagsOf(Buffer.from('not a sound file at all'))).title, '');
});

test('the old tag at the end of the file fills what the front one leaves out', async () => {
  const old = Buffer.alloc(128);
  old.write('TAG'); old.write('Old title', 3); old.write('Old artist', 33); old.write('Old album', 63); old.write('1998', 93); old[126] = 7;
  const alone = await tagsOf(Buffer.concat([SOUND, old]));
  assert.deepEqual([alone.title, alone.artist, alone.album, alone.year, alone.track], ['Old title', 'Old artist', 'Old album', '1998', 7]);
  const both = await tagsOf(Buffer.concat([tag(3, 0, frame('TIT2', words('New title'), u32)), SOUND, old]));
  assert.deepEqual([both.title, both.artist], ['New title', 'Old artist']);
});

test('a cover is found through every way ID3 has of storing it', async () => {
  const title = (size) => frame('TIT2', words('T'), size);
  const plain = Buffer.concat([title(u32), frame('APIC', image(3), u32)]);
  const old = (id, body) => Buffer.concat([Buffer.from(id), Buffer.from(u32(body.length).slice(1)), body]);
  const kinds = {
    'back cover first': tag(3, 0, Buffer.concat([title(u32), frame('APIC', Buffer.concat([image(4), Buffer.from([1])]), u32), frame('APIC', image(3), u32)])),
    '2.2': tag(2, 0, Buffer.concat([old('TT2', words('T')), old('PIC', Buffer.concat([Buffer.from('\0JPG\x03\0', 'latin1'), COVER]))])),
    '2.3 with zeros throughout': tag(3, 0x80, stuff(plain)),
    '2.4 with zeros in the frame': tag(4, 0, Buffer.concat([title(safe), frame('APIC', stuff(image(3)), safe, 2)])),
    '2.4 with plain sizes, as iTunes wrote': tag(4, 0, Buffer.concat([frame('APIC', image(3), u32), title(u32)]))
  };
  for (const [name, front] of Object.entries(kinds)) {
    const file = Buffer.concat([front, Buffer.alloc(300), SOUND]), got = await tagsOf(file);
    assert.equal(got.title, 'T', name);
    assert.ok(got.cover && cut(file, got.cover).equals(COVER), name);
  }
});
