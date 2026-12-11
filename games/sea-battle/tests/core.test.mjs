import assert from 'node:assert/strict';
import test from 'node:test';
import { createRng } from '../../../shared/kit.js';
import {
  CELLS, FLEET, HIT, MARK, MISS, SIZE, allSunk, canPlace, cellName, chooseShot, createBoard, fire, fleetComplete, knowledge,
  missingSizes, neighbours, randomFleet, restoreBoard, shipCells, shipsLeft, shotStats, validFleet
} from '../src/core.js';

const at = (name) => (Number(name.slice(1)) - 1) * SIZE + 'ABCDEFGHIJ'.indexOf(name[0]);

/** A fixed legal fleet, used by several tests. */
const FIXED = [
  { row: 0, col: 0, size: 4, vertical: false }, // A1–D1
  { row: 2, col: 0, size: 3, vertical: true }, // A3–A5
  { row: 2, col: 2, size: 3, vertical: false }, // C3–E3
  { row: 9, col: 0, size: 2, vertical: false }, // A10–B10
  { row: 6, col: 9, size: 2, vertical: true }, // J7–J8
  { row: 5, col: 4, size: 2, vertical: false }, // E6–F6
  { row: 0, col: 9, size: 1, vertical: false }, // J1
  { row: 9, col: 9, size: 1, vertical: false }, // J10
  { row: 8, col: 5, size: 1, vertical: false }, // F9
  { row: 3, col: 7, size: 1, vertical: false } // H4
];

test('coordinates: letters for columns, numbers for rows', () => {
  assert.equal(cellName(0), 'A1');
  assert.equal(cellName(9), 'J1');
  assert.equal(cellName(90), 'A10');
  assert.equal(cellName(99), 'J10');
  assert.equal(at('B5'), 41);
  assert.deepEqual(shipCells({ row: 1, col: 2, size: 3, vertical: true }), [12, 22, 32]);
  assert.equal(neighbours(0).length, 3);
  assert.equal(neighbours(55).length, 8);
});

test('ships stay on the grid and never touch, not even at a corner', () => {
  const ships = [{ row: 4, col: 4, size: 2, vertical: false }]; // E5–F5
  assert.equal(canPlace(ships, { row: 0, col: 7, size: 4, vertical: false }), false, 'runs off the right edge');
  assert.equal(canPlace(ships, { row: 7, col: 0, size: 4, vertical: true }), false, 'runs off the bottom');
  assert.equal(canPlace(ships, { row: 4, col: 4, size: 1, vertical: false }), false, 'overlap');
  assert.equal(canPlace(ships, { row: 4, col: 6, size: 1, vertical: false }), false, 'side by side');
  assert.equal(canPlace(ships, { row: 3, col: 6, size: 1, vertical: false }), false, 'corner to corner');
  assert.equal(canPlace(ships, { row: 4, col: 7, size: 3, vertical: false }), true, 'one cell of water between');
  assert.equal(canPlace(ships, { row: 6, col: 4, size: 3, vertical: true }), true);
});

test('the fixed fleet is legal and complete', () => {
  assert.deepEqual(validFleet(FIXED, { complete: true }), FIXED);
  assert.ok(fleetComplete(FIXED));
  assert.deepEqual(missingSizes(FIXED.slice(0, 3)), [2, 2, 2, 1, 1, 1, 1]);
});

test('random fleets: always the classic ten ships, legal and seeded', () => {
  assert.deepEqual(randomFleet(createRng(5)), randomFleet(createRng(5)));
  for (let seed = 1; seed <= 300; seed += 1) {
    const ships = randomFleet(createRng(seed));
    assert.deepEqual(ships.map((ship) => ship.size), FLEET);
    assert.ok(validFleet(ships, { complete: true }), 'seed ' + seed);
  }
});

test('validFleet rejects bad data from storage', () => {
  assert.equal(validFleet('x'), null);
  assert.equal(validFleet([{ row: 0, col: 0, size: 5, vertical: false }]), null, 'no 5-cell ships');
  assert.equal(validFleet([...FIXED, { row: 5, col: 0, size: 1, vertical: false }]), null, 'eleven ships');
  assert.equal(validFleet([{ row: 0, col: 0, size: 1 }, { row: 1, col: 1, size: 1 }]), null, 'touching');
  assert.equal(validFleet([{ row: 0.5, col: 0, size: 1 }]), null, 'not an integer');
  assert.equal(validFleet(FIXED.slice(0, 9), { complete: true }), null, 'incomplete');
  assert.deepEqual(validFleet([]), []);
});

test('fire: miss, hit with corner marks, sunk with the ring of water, repeat and known water', () => {
  const board = createBoard(FIXED);
  assert.equal(fire(board, at('F1')).result, 'miss');
  assert.equal(board.shots[at('F1')], MISS);
  assert.equal(fire(board, at('F1')).result, 'repeat');

  const hit = fire(board, at('B1'));
  assert.equal(hit.result, 'hit');
  assert.equal(board.shots[at('B1')], HIT);
  assert.deepEqual(hit.marked.sort((a, b) => a - b), [at('A2'), at('C2')], 'diagonals of a hit are water');
  assert.equal(fire(board, at('C2')).result, 'known');
  assert.equal(board.shots[at('C2')], MARK, 'refused: the marked cell stays marked');

  fire(board, at('A1'));
  fire(board, at('C1'));
  const sunk = fire(board, at('D1'));
  assert.equal(sunk.result, 'sunk');
  assert.equal(sunk.ship.size, 4);
  assert.equal(board.shots[at('E1')], MARK, 'the end of a sunk ship is marked');
  assert.equal(board.shots[at('E2')], MARK);
  assert.equal(shipsLeft(board), 9);

  const boat = fire(board, at('J1'));
  assert.equal(boat.result, 'sunk', 'a 1-cell ship sinks at once');
  assert.deepEqual(shotStats(board), { shots: 6, hits: 5 });
});

test('sinking every ship ends the game', () => {
  const board = createBoard(FIXED);
  for (const ship of FIXED) for (const cell of shipCells(ship)) fire(board, cell);
  assert.ok(allSunk(board));
  assert.equal(shipsLeft(board), 0);
  assert.deepEqual(shotStats(board), { shots: 20, hits: 20 });
});

test('restoreBoard accepts a saved board and refuses one that disagrees with its ships', () => {
  const board = createBoard(FIXED);
  fire(board, at('B1'));
  fire(board, at('G7'));
  const copy = restoreBoard(JSON.parse(JSON.stringify(board)));
  assert.deepEqual(copy, board);
  const forged = JSON.parse(JSON.stringify(board));
  forged.shots[at('G8')] = HIT; // a hit on water
  assert.equal(restoreBoard(forged), null);
  assert.equal(restoreBoard({ ships: FIXED, shots: [] }), null);
  assert.equal(restoreBoard(null), null);
});

test('knowledge shows hits, water and sunk ships but never a hidden ship', () => {
  const board = createBoard(FIXED);
  fire(board, at('B1'));
  fire(board, at('J1'));
  const view = knowledge(board);
  assert.equal(view.grid[at('B1')], 2, 'hit, ship afloat');
  assert.equal(view.grid[at('J1')], 3, 'sunk');
  assert.equal(view.grid[at('A2')], 4, 'marked water');
  fire(board, at('F5'));
  assert.equal(knowledge(board).grid[at('F5')], 1, 'a miss');
  assert.equal(view.grid[at('A1')], 0, 'an unhit ship cell looks unknown');
  assert.equal(view.remaining.length, 9);
});

/** Plays the computer against a fleet until every ship is sunk; returns the number of shots. */
function playOut(level, fleetSeed, aiSeed) {
  const board = createBoard(randomFleet(createRng(fleetSeed)));
  let shots = 0;
  while (!allSunk(board)) {
    const view = knowledge(board);
    const index = chooseShot(view, level, createRng(aiSeed + shots * 7919));
    const allowed = level === 'easy' ? [0, 4] : [0];
    assert.ok(index >= 0 && index < CELLS && allowed.includes(view.grid[index]), level + ' never repeats a shot');
    const { result } = fire(board, index, level === 'easy');
    assert.ok(['miss', 'hit', 'sunk'].includes(result));
    shots += 1;
    assert.ok(shots <= CELLS, 'never more shots than cells');
  }
  return shots;
}

test('the computer finishes every game and the levels get stronger', () => {
  const average = {};
  for (const level of ['easy', 'normal', 'hard']) {
    let total = 0;
    for (let game = 1; game <= 30; game += 1) total += playOut(level, game * 31, game * 17);
    average[level] = total / 30;
  }
  assert.ok(average.normal < average.easy, 'normal beats easy: ' + JSON.stringify(average));
  assert.ok(average.hard < average.normal, 'hard beats normal: ' + JSON.stringify(average));
  assert.ok(average.hard < 60, 'hard is a real opponent: ' + average.hard);
  assert.ok(average.easy > 64, 'easy gives a beginner a chance: ' + average.easy);
});

test('after a hit, normal and hard shoot next to it', () => {
  const board = createBoard(FIXED);
  fire(board, at('D3')); // the middle of the C3–E3 cruiser
  for (const level of ['normal', 'hard']) {
    for (let seed = 1; seed <= 20; seed += 1) {
      const shot = chooseShot(knowledge(board), level, createRng(seed));
      assert.ok([at('C3'), at('E3'), at('D2'), at('D4')].includes(shot), level + ' targets a side of the hit');
    }
  }
  fire(board, at('E3'));
  for (let seed = 1; seed <= 20; seed += 1) {
    const shot = chooseShot(knowledge(board), 'normal', createRng(seed));
    assert.ok([at('C3'), at('F3')].includes(shot), 'two hits in a row: shoot at the line ends');
  }
});
