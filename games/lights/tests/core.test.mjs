import assert from 'node:assert/strict';
import test from 'node:test';
import { createRng } from '../../../shared/kit.js';
import { PATTERNS, SIZES, generate, isDark, litCount, par, press, reach, solve, stars, validLights } from '../src/core.js';

const apply = (size, pattern, lights, plan) => plan.reduce((board, v, i) => (v ? press(size, pattern, board, i) : board), lights);

test('a press flips the cell and its plus or cross neighbours, clipped at the edges', () => {
  assert.deepEqual(reach(5, 'plus', 12).sort((a, b) => a - b), [7, 11, 12, 13, 17]);
  assert.deepEqual(reach(5, 'cross', 12).sort((a, b) => a - b), [6, 8, 12, 16, 18]);
  assert.deepEqual(reach(5, 'plus', 0).sort((a, b) => a - b), [0, 1, 5]);
  assert.deepEqual(reach(5, 'cross', 0).sort((a, b) => a - b), [0, 6]);
  const once = press(4, 'plus', new Array(16).fill(0), 5);
  assert.equal(litCount(once), 5);
  assert.ok(isDark(press(4, 'plus', once, 5)), 'twice undoes it');
});

test('the solver finds a solution that really switches everything off', () => {
  const rng = createRng(4);
  for (const pattern of Object.keys(PATTERNS)) {
    for (const { size } of Object.values(SIZES)) {
      for (let round = 0; round < 10; round += 1) {
        let lights = new Array(size * size).fill(0);
        for (let k = 0; k < size * 2; k += 1) lights = press(size, pattern, lights, Math.floor(rng() * size * size));
        const plan = solve(size, pattern, lights);
        assert.ok(plan, 'pressed boards are solvable');
        assert.ok(isDark(apply(size, pattern, lights, plan)), size + ' ' + pattern);
      }
    }
  }
});

test('the solver is shortest: brute force agrees on 3×3 and 4×4', () => {
  for (const pattern of Object.keys(PATTERNS)) {
    for (const size of [3, 4]) {
      const n = size * size;
      const rng = createRng(size * 10 + pattern.length);
      for (let round = 0; round < 6; round += 1) {
        let lights = new Array(n).fill(0);
        for (let k = 0; k < 5; k += 1) lights = press(size, pattern, lights, Math.floor(rng() * n));
        let fewest = Infinity;
        for (let mask = 0; mask < 1 << n; mask += 1) {
          const plan = Array.from({ length: n }, (_, i) => (mask >> i) & 1);
          if (isDark(apply(size, pattern, lights, plan))) fewest = Math.min(fewest, plan.reduce((a, b) => a + b, 0));
        }
        assert.equal(par(size, pattern, lights), fewest, size + ' ' + pattern);
      }
    }
  }
});

test('some boards cannot be solved, and the solver says so', () => {
  const one = new Array(25).fill(0);
  one[0] = 1;
  assert.equal(solve(5, 'plus', one), null, 'a single corner light on 5×5');
});

test('generated boards: seeded, lit, solvable, a fair par', () => {
  for (const pattern of Object.keys(PATTERNS)) {
    for (const [level, { size }] of Object.entries(SIZES)) {
      for (let seed = 1; seed <= 10; seed += 1) {
        const lights = generate(level, pattern, seed);
        assert.ok(validLights(lights, size));
        assert.equal(isDark(lights), false);
        assert.ok(par(size, pattern, lights) >= 2);
      }
      assert.deepEqual(generate(level, pattern, 9), generate(level, pattern, 9));
    }
  }
});

test('stars: three at par, two a little over, one beyond', () => {
  assert.equal(stars(8, 8), 3);
  assert.equal(stars(11, 8), 2);
  assert.equal(stars(12, 8), 1);
  assert.equal(stars(20, 16), 2);
});
