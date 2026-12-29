/* Which line the opening shows. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { pick, FIRST, ANY, RETURNING, LATE } = require('../js/lines.js');

const every = (visits, last, known, hour) => {
  const seen = new Set();
  for (let r = 0; r < 1; r += 0.01) seen.add(pick(visits, last, known, hour, r));
  return seen;
};

const shown = (...at) => [...every(...at)].sort();

test('the first visit shows the first line, and no later one does', () => {
  assert.deepEqual(shown(0, undefined, true, 2), [FIRST]);
  assert.deepEqual(shown(3, FIRST, false, 1), [...ANY].sort());
});

test('a remembered folder adds the returning lines, and the late one from 23:00 to 05:00', () => {
  for (const hour of [5, 22]) assert.deepEqual(shown(3, FIRST, true, hour), [...ANY, ...RETURNING].sort());
  for (const hour of [23, 4]) assert.deepEqual(shown(3, FIRST, true, hour), [...ANY, ...RETURNING, LATE].sort());
});

test('the previous visit\'s line is not shown again', () => {
  for (const last of [...ANY, ...RETURNING, LATE]) assert.ok(!every(5, last, true, 0).has(last), last);
});
