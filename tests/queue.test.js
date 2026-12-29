/* Album grouping, shelf order, and what next and previous do. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { describe, buildAlbums, next, prev } = require('../js/queue.js');

const tags = (over) => Object.assign({ title: '', artist: '', albumArtist: '', album: '', year: '', track: 0, disc: 0, seconds: 0 }, over);

test('tags win; the folder and file name fill what is missing', () => {
  const full = describe('Fennel/Greenhouse/02 Glass.m4a', tags({ title: 'Glass', artist: 'Fennel', albumArtist: 'Fennel', album: 'Greenhouse', year: '2021', track: 2, disc: 1, seconds: 200 }));
  assert.equal(full.title, 'Glass');
  assert.equal(full.track, 2);

  const bare = describe('Some Band/Some Record/2-07 A Song.m4a', tags({}));
  assert.deepEqual(
    { title: bare.title, artist: bare.artist, albumArtist: bare.albumArtist, album: bare.album, disc: bare.disc, track: bare.track },
    { title: 'A Song', artist: 'Some Band', albumArtist: 'Some Band', album: 'Some Record', disc: 2, track: 7 });
});

test('albums are grouped by album artist and album, tracks in disc then track order', () => {
  const t = (p, over) => describe(p, tags(over));
  const albums = buildAlbums([
    t('B/One/03 c.m4a', { albumArtist: 'B', artist: 'B', album: 'One', track: 3, disc: 1, year: '2020' }),
    t('B/One/01 a.m4a', { albumArtist: 'B', artist: 'B feat. X', album: 'One', track: 1, disc: 1, year: '2020' }),
    t('B/One/2-01 d.m4a', { albumArtist: 'B', artist: 'B', album: 'One', track: 1, disc: 2, year: '2020' }),
    t('B/One/02 b.m4a', { albumArtist: 'B', artist: 'B', album: 'One', track: 2, disc: 1, year: '2020' })
  ]);
  assert.equal(albums.length, 1);
  assert.equal(albums[0].artist, 'B');
  assert.deepEqual(albums[0].tracks.map((x) => x.path), ['B/One/01 a.m4a', 'B/One/02 b.m4a', 'B/One/03 c.m4a', 'B/One/2-01 d.m4a']);
});

test('an album takes the year most of its tracks carry, not an early single\'s', () => {
  const t = (n, year) => describe('A/Rec/0' + n + ' x.m4a', tags({ albumArtist: 'A', artist: 'A', album: 'Rec', track: n, year }));
  assert.equal(buildAlbums([t(1, '2021'), t(2, '2022'), t(3, '2022'), t(4, '2022')])[0].year, '2022');
  assert.equal(buildAlbums([t(1, '2021'), t(2, '2022')])[0].year, '2021');
  assert.equal(buildAlbums([t(1, ''), t(2, '')])[0].year, '');
});

test('the shelf runs by artist ignoring "The", then year, then album name', () => {
  const t = (artist, album, year) => describe(artist + '/' + album + '/01 x.m4a', tags({ albumArtist: artist, artist, album, year, track: 1 }));
  const order = buildAlbums([
    t('The Zebras', 'Stripes', '2016'),
    t('alder finch', 'B side', '2022'),
    t('The Zebras', 'Herd', '2020'),
    t('Moss Lane', 'Slate', '2016'),
    t('Alder Finch', 'A side', '2022'),
    t('The Zebras', 'Crossing', '2016'),
    t('Tin Kettle', 'Whistle', '2018')
  ]).map((a) => a.album);
  assert.deepEqual(order, ['A side', 'B side', 'Slate', 'Whistle', 'Crossing', 'Stripes', 'Herd']);
});

test('next moves on, stops at the end of the record, and ignores a press on the last track', () => {
  assert.deepEqual(next(5, 0, false), { index: 1, changed: true, stop: false });
  assert.deepEqual(next(5, 3, true), { index: 4, changed: true, stop: false });
  assert.deepEqual(next(5, 4, true), { index: 0, changed: true, stop: true });
  assert.deepEqual(next(5, 4, false), { index: 4, changed: false, stop: false });
  assert.deepEqual(next(1, 0, true), { index: 0, changed: true, stop: true });
});

test('previous restarts a track more than 3 seconds in, or the first track, and otherwise goes back', () => {
  assert.deepEqual(prev(2, 1.5), { index: 1, changed: true });
  assert.deepEqual(prev(2, 3), { index: 1, changed: true });
  assert.deepEqual(prev(2, 3.1), { index: 2, changed: false });
  assert.deepEqual(prev(0, 0.5), { index: 0, changed: false });
});
