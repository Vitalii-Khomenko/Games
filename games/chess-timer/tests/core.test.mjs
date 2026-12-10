import assert from 'node:assert/strict';
import test from 'node:test';
import { ChessClock, LOW_TIME_MS, PRESETS, parseSetup, presetFor } from '../src/core.js';

test('the first tap starts the tapping player', () => {
  const clock = new ChessClock({ minutes: 1, increment: 0 });
  assert.equal(clock.tap(1, 1000), 'start');
  assert.equal(clock.active, 1);
  assert.equal(clock.remaining(1, 4000), 57000);
  assert.equal(clock.remaining(0, 4000), 60000);
});

test('tapping your own side ends the move and adds the increment', () => {
  const clock = new ChessClock({ minutes: 3, increment: 2 });
  clock.tap(0, 0);
  assert.equal(clock.tap(0, 5000), 'switch');
  assert.equal(clock.times[0], 180000 - 5000 + 2000);
  assert.equal(clock.moves[0], 1);
  assert.equal(clock.active, 1);
  assert.equal(clock.tap(0, 6000), 'ignored', 'the waiting side cannot switch');
  assert.equal(clock.remaining(1, 7000), 178000);
});

test('pause stops time; resume continues from the same value', () => {
  const clock = new ChessClock({ minutes: 1 });
  clock.tap(0, 0);
  assert.ok(clock.pause(10000));
  assert.equal(clock.remaining(0, 99000), 50000);
  assert.ok(clock.resume(100000));
  assert.equal(clock.remaining(0, 101000), 49000);
  assert.equal(clock.resume(101000), false, 'already running');
});

test('a flag ends the game and blocks taps', () => {
  const clock = new ChessClock({ minutes: 1, increment: 5 });
  clock.tap(1, 0);
  assert.equal(clock.tick(61000), 1);
  assert.equal(clock.times[1], 0);
  assert.ok(clock.over);
  assert.equal(clock.tap(1, 62000), 'ignored');
  assert.equal(clock.times[1], 0, 'no increment after the flag');
});

test('low time is the last 10 seconds', () => {
  const clock = new ChessClock({ minutes: 1 });
  clock.tap(0, 0);
  clock.tick(60000 - LOW_TIME_MS - 1);
  assert.equal(clock.isLow(0), false);
  clock.tick(60000 - LOW_TIME_MS + 1);
  assert.equal(clock.isLow(0), true);
});

test('snapshot and restore keep the state, paused', () => {
  const clock = new ChessClock({ minutes: 5, increment: 3 });
  clock.tap(0, 0);
  clock.tap(0, 4000);
  const restored = ChessClock.restore(JSON.parse(JSON.stringify(clock.snapshot(6000))));
  assert.deepEqual(restored.times, [299000, 298000]);
  assert.deepEqual(restored.moves, [1, 0]);
  assert.equal(restored.active, 1);
  assert.equal(restored.running, false);
  assert.equal(restored.incrementMs, 3000);
  assert.equal(ChessClock.restore({ times: ['x'] }), null);
  assert.equal(ChessClock.restore(null), null);
});

test('setup parsing and presets', () => {
  assert.deepEqual(parseSetup('10', ' 5 '), { ok: true, minutes: 10, increment: 5 });
  assert.equal(parseSetup('0', '0').field, 'minutes');
  assert.equal(parseSetup('2.5', '0').field, 'minutes');
  assert.equal(parseSetup('5', '61').field, 'increment');
  assert.equal(parseSetup('5', '').ok, true, 'empty increment is 0');
  assert.equal(presetFor(5, 3), '5+3');
  assert.equal(presetFor(7, 3), 'custom');
  assert.equal(new Set(PRESETS.map((p) => p.id)).size, PRESETS.length);
});
