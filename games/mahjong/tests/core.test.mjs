import assert from 'node:assert/strict';
import test from 'node:test';
import {
  COMBO_MS, DAILY_LAYOUTS, DIFFICULTIES, FACES, dealRandom, randomLayout, randomLayoutId, FLOWER, LAYOUTS, POINTS, SEASON, canPair, dayKey, dayLayout, daySeed, deal, faceLabel, faceName, findHint,
  geometry, isCleared, isFree, isStuck, layoutById, matchKey, pairsNow, shuffleTiles, takePair, takeable, tilesLeft, toTray, validState
} from '../src/core.js';

/** A game on a layout with faces set by hand (−1 = no tile). */
function setUp(layout, faces) {
  return { layout, faces, tray: [null, null, null, null], score: 0, combo: 0, lastAt: -1, moves: 0, shuffles: 0 };
}
/** Clears the board by pairs only (no tray), depth first; true if it can be done. */
function clearable(state) {
  const seen = new Set();
  const go = (s) => {
    if (isCleared(s)) return true;
    const key = s.faces.join(',');
    if (seen.has(key)) return false;
    seen.add(key);
    return pairsNow(s).some(([a, b]) => go(takePair(s, a, b, 0)));
  };
  return go(state);
}
const countBy = (list) => list.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map());

test('the tile set: 42 faces; flowers pair with flowers, seasons with seasons', () => {
  assert.equal(FACES.length, 42);
  assert.equal(new Set(FACES).size, 42);
  assert.equal(faceName(2), '3 of dots');
  assert.equal(faceName(27), 'east wind');
  assert.equal(faceName(31), 'red dragon');
  assert.equal(faceName(FLOWER), 'plum flower');
  assert.equal(faceName(SEASON + 3), 'winter');
  assert.deepEqual([faceLabel(8), faceLabel(9), faceLabel(29), faceLabel(33)], ['9', '1', 'W', 'W']);
  assert.ok(canPair(5, 5));
  assert.ok(!canPair(5, 14), '6 of dots and 6 of bamboo differ');
  assert.ok(canPair(FLOWER, FLOWER + 2));
  assert.ok(canPair(SEASON + 1, SEASON + 3));
  assert.ok(!canPair(FLOWER, SEASON));
  assert.equal(matchKey(FLOWER + 3), FLOWER);
});

test('layouts: an even number of tiles, no two in one place, at least three with layers, the turtle has 144', () => {
  for (const layout of LAYOUTS) {
    const keys = new Set(layout.tiles.map((t) => t.join(',')));
    assert.equal(keys.size, layout.tiles.length, layout.id + ' has a duplicate');
    assert.equal(layout.tiles.length % 2, 0, layout.id + ' is odd');
    for (const [x, y, z] of layout.tiles) assert.ok([x, y, z].every(Number.isInteger) && z >= 0, layout.id);
  }
  assert.ok(LAYOUTS.filter((l) => geometry(l.id).depth >= 3).length >= 3);
  assert.equal(layoutById('turtle').tiles.length, 144);
  assert.equal(geometry('turtle').depth, 5);
  for (const id of DAILY_LAYOUTS) assert.ok(layoutById(id), id);
  // The campaign grows.
  for (let i = 1; i < LAYOUTS.length; i += 1) assert.ok(LAYOUTS[i].tiles.length >= LAYOUTS[i - 1].tiles.length - 16, LAYOUTS[i].id);
});

test('free tiles: nothing on top and an open side', () => {
  // First steps: a 6 × 4 block, one layer. Row 0 is positions 0–5.
  const full = setUp('first-steps', new Array(24).fill(0));
  assert.equal(isFree(full, 0), true, 'the left end');
  assert.equal(isFree(full, 5), true, 'the right end');
  assert.equal(isFree(full, 2), false, 'the middle: both sides shut');
  const opened = { ...full, faces: full.faces.map((f, i) => (i === 1 ? -1 : f)) };
  assert.equal(isFree(opened, 2), true, 'its left neighbour gone');
  // Two floors: the second layer covers the tiles under it.
  const geo = geometry('two-floors');
  const under = geo.pos.findIndex(([x, y, z]) => z === 0 && x === 2 && y === 2);
  const upper = geo.pos.findIndex(([x, y, z]) => z === 1 && x === 2 && y === 2);
  assert.ok(geo.above[under].includes(upper));
  const faces = new Array(geo.pos.length).fill(-1);
  faces[under] = 0;
  faces[upper] = 1;
  const stack = setUp('two-floors', faces);
  assert.equal(isFree(stack, under), false, 'covered');
  assert.equal(isFree(stack, upper), true);
  assert.equal(isFree(stack, 99), false);
});

test('a deal is seeded, uses whole pairs and the full set on the turtle', () => {
  assert.deepEqual(deal('pyramid', 7), deal('pyramid', 7));
  assert.notDeepEqual(deal('pyramid', 7).faces, deal('pyramid', 8).faces);
  const turtle = deal('turtle', 2026);
  const counts = countBy(turtle.faces);
  for (let face = 0; face < FLOWER; face += 1) assert.equal(counts.get(face), 4, FACES[face]);
  for (let face = FLOWER; face < FACES.length; face += 1) assert.equal(counts.get(face), 1, FACES[face]);
  for (const layout of LAYOUTS) {
    for (let seed = 1; seed <= 20; seed += 1) {
      const state = deal(layout.id, seed);
      assert.ok(validState(state), layout.id + ' #' + seed);
      assert.equal(tilesLeft(state), layout.tiles.length);
    }
  }
});

test('every deal can be cleared (checked by search on the smaller layouts)', () => {
  for (const id of ['first-steps', 'two-floors', 'pyramid', 'twin-towers', 'fortress']) {
    for (let seed = 1; seed <= 12; seed += 1) assert.ok(clearable(deal(id, seed)), id + ' #' + seed);
  }
});

test('taking pairs: free and matching only; quick pairs build a combo', () => {
  const faces = new Array(24).fill(-1);
  // Row 0: [3][3][9][9] and two flowers at the ends of row 1.
  [3, 3, 9, 9].forEach((f, i) => {
    faces[i] = f;
  });
  faces[6] = FLOWER;
  faces[11] = FLOWER + 2;
  let state = setUp('first-steps', faces);
  assert.equal(takePair(state, { pos: 0 }, { pos: 1 }, 0), null, 'the second 3 is shut in');
  assert.equal(takePair(state, { pos: 0 }, { pos: 3 }, 0), null, 'not a pair');
  assert.equal(takePair(state, { pos: 0 }, { pos: 0 }, 0), null, 'one tile twice');
  state = takePair(state, { pos: 6 }, { pos: 11 }, 1000);
  assert.ok(state, 'two flowers');
  assert.equal(state.combo, 1);
  assert.equal(state.score, POINTS.pair);
  state = takePair(state, { pos: 3 }, { pos: 2 }, 1000 + COMBO_MS - 1);
  assert.equal(state, null, '9 at 2 is shut in by the 3 at 1… and 3 at 1 by 0');
});

test('combo: pairs within the combo time multiply the points', () => {
  const faces = new Array(24).fill(-1);
  faces[0] = 1;
  faces[5] = 1;
  faces[18] = 2;
  faces[23] = 2;
  faces[6] = 4;
  faces[11] = 4;
  let state = setUp('first-steps', faces);
  state = takePair(state, { pos: 0 }, { pos: 5 }, 500);
  state = takePair(state, { pos: 18 }, { pos: 23 }, 500 + COMBO_MS);
  assert.equal(state.combo, 2);
  assert.equal(state.score, POINTS.pair * 3);
  state = takePair(state, { pos: 6 }, { pos: 11 }, 500 + COMBO_MS * 3);
  assert.equal(state.combo, 1, 'too slow');
  assert.ok(isCleared(state));
  assert.equal(state.moves, 3);
});

test('the tray: four slots, always free, pairs with the board and with itself, then frees its slot', () => {
  const geo = geometry('two-floors');
  const faces = new Array(geo.pos.length).fill(-1);
  const under = geo.pos.findIndex(([x, y, z]) => z === 0 && x === 2 && y === 2);
  const upper = geo.pos.findIndex(([x, y, z]) => z === 1 && x === 2 && y === 2);
  faces[under] = 7;
  faces[upper] = 7;
  let state = setUp('two-floors', faces);
  assert.deepEqual(pairsNow(state), [], 'one 7 lies on the other');
  assert.equal(toTray(state, under), null, 'a covered tile cannot go');
  state = toTray(state, upper);
  assert.deepEqual(state.tray[0], { face: 7, pos: upper });
  assert.equal(isFree(state, under), true, 'uncovered');
  assert.deepEqual(takeable(state), [{ pos: under }, { slot: 0 }]);
  assert.deepEqual(findHint(state), { pair: [{ pos: under }, { slot: 0 }] });
  state = takePair(state, { slot: 0 }, { pos: under }, 0);
  assert.ok(isCleared(state));
  assert.deepEqual(state.tray, [null, null, null, null]);

  const full = setUp('first-steps', [12, 13, 14, 15, 16, 12, ...new Array(18).fill(-1)]);
  let s = full;
  for (const pos of [0, 1, 2, 3]) s = toTray(s, pos);
  assert.equal(toTray(s, 4), null, 'the tray is full');
  assert.equal(isStuck(s), false, 'the 12 in the tray pairs with the one at 5');
  s = takePair(s, { slot: 0 }, { pos: 5 }, 0);
  assert.equal(s.tray[0], null);
  assert.ok(toTray(s, 4), 'a slot is open again');
});

test('hints: a pair, else a tile for the tray, else shuffle; stuck only without either', () => {
  const state = deal('pyramid', 11);
  const hint = findHint(state);
  assert.ok(hint.pair, 'a fresh deal always has a pair');
  assert.ok(canPair(...hint.pair.map((r) => state.faces[r.pos])));
  // A row of four different tiles: no pair; the tray can take one.
  const lone = setUp('first-steps', [20, 21, 22, 23, ...new Array(20).fill(-1)]);
  assert.deepEqual(pairsNow(lone), []);
  assert.ok(findHint(lone).tray !== undefined);
  assert.equal(isStuck(lone), false);
  const blocked = { ...lone, tray: [{ face: 30, pos: 4 }, { face: 31, pos: 5 }, { face: 32, pos: 6 }, { face: 33, pos: 7 }] };
  assert.deepEqual(findHint(blocked), { shuffle: true });
  assert.equal(isStuck(blocked), true);
});

test('shuffle: same places, same tiles, tray back on the board, clearable again, costs points', () => {
  let state = deal('pyramid', 5);
  const [a, b] = pairsNow(state)[0];
  state = takePair(state, a, b, 0);
  const free = takeable(state).find((r) => r.pos !== undefined);
  state = toTray(state, free.pos);
  const before = [...state.faces.filter((f) => f >= 0), state.tray[0].face].map(matchKey).sort((x, y) => x - y);
  const places = state.faces.map((f, i) => (f >= 0 || i === free.pos ? i : -1)).filter((i) => i >= 0);
  const mixed = shuffleTiles({ ...state, score: 100 }, 99);
  assert.deepEqual(mixed.tray, [null, null, null, null]);
  assert.deepEqual(mixed.faces.map((f, i) => (f >= 0 ? i : -1)).filter((i) => i >= 0), places);
  assert.deepEqual(mixed.faces.filter((f) => f >= 0).map(matchKey).sort((x, y) => x - y), before);
  assert.equal(mixed.score, 100 + POINTS.shuffle);
  assert.equal(mixed.shuffles, 1);
  assert.ok(clearable(mixed));
  assert.ok(validState(mixed));
});

test('daily challenge: one layout and one deal per date', () => {
  assert.equal(dayKey(new Date(2026, 11, 3)), '2026-12-03');
  assert.equal(daySeed('2026-12-12'), daySeed('2026-12-12'));
  assert.notEqual(daySeed('2026-12-12'), daySeed('2026-12-13'));
  assert.ok(DAILY_LAYOUTS.includes(dayLayout('2026-12-12')));
  const day = '2026-12-12';
  assert.deepEqual(deal(dayLayout(day), daySeed(day)), deal(dayLayout(day), daySeed(day)));
  const seen = new Set(Array.from({ length: 31 }, (_, d) => dayLayout('2027-01-' + String(d + 1).padStart(2, '0'))));
  assert.ok(seen.size >= 4, 'the layouts change through the month');
});

test('saves: a deal is valid; broken ones are not', () => {
  const state = deal('cross', 3);
  assert.ok(validState(state));
  assert.ok(validState(toTray(state, takeable(state)[0].pos)));
  assert.equal(validState(null), false);
  assert.equal(validState({ ...state, layout: 'nope' }), false);
  assert.equal(validState({ ...state, faces: state.faces.slice(1) }), false);
  assert.equal(validState({ ...state, faces: state.faces.map((f, i) => (i === 0 ? 99 : f)) }), false);
  assert.equal(validState({ ...state, faces: state.faces.map((f, i) => (i === 0 ? -1 : f)) }), false, 'an odd tile');
  assert.equal(validState({ ...state, tray: [null, null, null] }), false);
  assert.equal(validState({ ...state, tray: [{ face: 1, pos: 0 }, null, null, null] }), false, 'its place is taken');
  assert.equal(validState({ ...state, score: -1 }), false);
});

test('random boards: seeded, made-up names, even counts in each difficulty\'s range, harder is bigger', () => {
  assert.deepEqual(randomLayout('medium', 42), randomLayout('medium', 42));
  assert.notDeepEqual(randomLayout('medium', 42).tiles, randomLayout('medium', 43).tiles);
  assert.match(randomLayout('hard', 9).name, /^[A-Z][a-z]+ [A-Z][a-z]+$/);
  assert.equal(layoutById(randomLayoutId('easy', 5)).id, 'random-easy-5');
  assert.equal(layoutById('random-insane-5'), null);
  assert.equal(layoutById('random-easy-x'), null);
  const average = {};
  for (const [difficulty, p] of Object.entries(DIFFICULTIES)) {
    let total = 0;
    for (let seed = 1; seed <= 60; seed += 1) {
      const state = dealRandom(difficulty, seed * 1009);
      assert.ok(state && validState(state), difficulty + ' #' + seed);
      const geo = geometry(state.layout);
      const n = geo.pos.length;
      assert.ok(n % 2 === 0 && n >= p.tiles[0] && n <= p.tiles[1], difficulty + ' has ' + n + ' tiles');
      assert.ok(geo.depth >= p.depth[0] && geo.depth <= p.depth[1], difficulty + ' depth ' + geo.depth);
      assert.equal(new Set(geo.pos.map((q) => q.join())).size, n, 'no two tiles in one place');
      total += n;
    }
    average[difficulty] = total / 60;
  }
  assert.ok(average.easy < average.medium && average.medium < average.hard);
});

test('random boards can be cleared (search on easy and medium)', () => {
  for (const difficulty of ['easy', 'medium']) {
    for (let seed = 1; seed <= 8; seed += 1) assert.ok(clearable(dealRandom(difficulty, seed * 31)), difficulty + ' #' + seed);
  }
});
