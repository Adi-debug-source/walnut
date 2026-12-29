/* The one line on the opening screen, and the note under it for somebody who
   has not picked a folder yet. "En-music me?" is spelt that way on purpose. */
(function (root) {
  'use strict';

  var FIRST = 'You know where the music is. I know where the shelves are.';
  var ANY = [
    'I keep the shelves warm. You bring the records.',
    'I\'ve dusted. The records are your department.',
    'Point me at a folder and watch the lights come up.',
    'A wall of empty shelves, waiting to prove you have taste.',
    'Lovely and quiet in here. En-music me?'
  ];
  var RETURNING = [
    'Same shelves, same light, still waiting on you.',
    'Still here, still dark, ready whenever you are.'
  ];
  var LATE = 'It\'s late. The records won\'t mind if you don\'t.';
  var AFTER = {
    cancelled: 'Cold feet? The key still works.',
    refused: 'The door stayed shut. The key still works.',
    empty: 'Not a record in there. Try another folder.',
    moved: 'The folder has moved. Show me where it went.'
  };

  var NOTE = 'A record player for the music on this computer. Press U, or click anywhere, to pick the folder it lives in. Nothing is uploaded.';
  /* for a browser that cannot keep the folder; Firefox and Safari call picking one an upload */
  var EACH = 'This browser cannot remember the folder, so you pick it each visit. If it says \'upload\', ignore the word: nothing leaves your computer.';

  var BORROW = 'No music files? Borrow a few made-up records.';

  /* visits: how many times the page has been opened before. last: the line
     shown on the previous visit. known: a folder is remembered. hour: 0 to 23.
     random: a number from 0 up to, not including, 1. */
  function pick(visits, last, known, hour, random) {
    if (!visits) return FIRST;
    var pool = ANY.slice();
    if (known) {
      pool = pool.concat(RETURNING);
      if (hour >= 23 || hour < 5) pool.push(LATE);
    }
    pool = pool.filter(function (line) { return line !== last; });
    return pool[Math.floor(random * pool.length)];
  }

  var api = { pick: pick, FIRST: FIRST, ANY: ANY, RETURNING: RETURNING, LATE: LATE, AFTER: AFTER, NOTE: NOTE, EACH: EACH, BORROW: BORROW };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.WalnutLines = api;
})(typeof self !== 'undefined' ? self : this);
