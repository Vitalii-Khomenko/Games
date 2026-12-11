// Screenshots for the READMEs: games/<game>/docs/screenshot-{dark,light,mobile}.png and docs/hub-*.png.
//   npm run screenshots              every page
//   npm run screenshots -- chess     one or more pages ("index" is the hub)
// Needs Chromium (CHROME_BIN or chromium on PATH). Scenes use fixed seeds and synthetic games only.
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  LIGHT as CHECKERS_LIGHT, applyMove as checkersApply, chooseMove as checkersMove, createGame as checkersGame, isKing as checkersKing, status as checkersStatus
} from '../games/checkers/src/core.js';
import { generatePuzzle as crossnumberPuzzle } from '../games/crossnumber/src/core.js';
import { RED as DOTS_RED, chooseMove as dotsMove, createGame as dotsGame, play as dotsPlay, score as dotsScore } from '../games/dots/src/core.js';
import { createBoard, fire, randomFleet, shipCells } from '../games/sea-battle/src/core.js';
import { generatePuzzle as sudokuPuzzle } from '../games/sudoku/src/core.js';
import { createRng } from '../shared/kit.js';
import { CHROME, appUrl, launchChromium, sleep, tap } from '../shared/test-kit.mjs';
import { listGames, root } from './build.mjs';

const square = (name) => '[data-square="' + ((8 - Number(name[1])) * 8 + name.charCodeAt(0) - 97) + '"]';

function sudokuSave() {
  const puzzle = sudokuPuzzle('medium', 2024);
  const values = [...puzzle.givens];
  const open = values.map((value, index) => (value ? -1 : index)).filter((index) => index >= 0);
  for (const index of open.slice(0, 14)) values[index] = puzzle.solution[index];
  const notes = new Array(81).fill(0);
  for (const index of open.slice(14, 20)) notes[index] = (1 << puzzle.solution[index]) | (1 << ((puzzle.solution[index] % 9) + 1));
  return { active: true, level: 'medium', seed: 2024, values, notes, mistakes: 0, hints: [], elapsed: 187000, solved: false };
}

function crossnumberSave() {
  const puzzle = crossnumberPuzzle('hard', 77);
  const entries = puzzle.solution.map((value, index) => (puzzle.given[index] ? value : 0));
  const open = entries.map((value, index) => (puzzle.given[index] ? -1 : index)).filter((index) => index >= 0);
  for (const index of open.slice(0, 7)) entries[index] = puzzle.solution[index];
  return { active: true, level: 'hard', seed: 77, entries, hints: [], elapsed: 96000, solved: false };
}

function seaBattleSave() {
  const player = createBoard(randomFleet(createRng(11)));
  const enemy = createBoard(randomFleet(createRng(12)));
  const targets = enemy.ships.flatMap(shipCells);
  // The player: one cruiser and two boats sunk, a wounded battleship, some misses.
  for (const ship of enemy.ships.filter((item) => item.size === 3).slice(0, 1)) for (const cell of shipCells(ship)) fire(enemy, cell);
  for (const ship of enemy.ships.filter((item) => item.size === 1).slice(0, 2)) for (const cell of shipCells(ship)) fire(enemy, cell);
  fire(enemy, shipCells(enemy.ships[0])[1]);
  for (const cell of [5, 23, 47, 52, 66, 71, 88, 94, 39, 14]) if (!targets.includes(cell)) fire(enemy, cell);
  // The computer: a sunk destroyer, a hit and a few misses.
  const destroyer = player.ships.find((item) => item.size === 2);
  for (const cell of shipCells(destroyer)) fire(player, cell);
  fire(player, shipCells(player.ships[1])[0]);
  const mine = player.ships.flatMap(shipCells);
  for (const cell of [8, 30, 44, 61, 77, 96]) if (!mine.includes(cell)) fire(player, cell);
  return {
    version: 1, active: true, phase: 'battle', level: 'normal', seed: 4242, turn: 'player', aiShots: 12,
    lastPlayer: shipCells(enemy.ships[0])[1], lastEnemy: 77, fleet: player.ships, player, enemy
  };
}

/** A synthetic game: the computer against itself, stopped on Red's turn once both sides have captured. */
function dotsSave() {
  const game = dotsGame(30, 24);
  for (let turn = 0; turn < 400; turn += 1) {
    const points = dotsScore(game);
    if (turn >= 90 && game.turn === DOTS_RED && points[1] > 0 && points[2] > 0) break;
    dotsPlay(game, dotsMove(game, game.turn === DOTS_RED ? 'hard' : 'easy', createRng(2024 + turn * 7919)));
  }
  return { version: 1, active: true, size: 'medium', mode: 'cpu', level: 'normal', seed: 2024, moves: game.moves, end: null };
}

/** A Russian game, normal against easy, stopped on Light's move once a king is on the board. */
function checkersSave() {
  const game = checkersGame('russian');
  for (let ply = 0; ply < 120 && !checkersStatus(game).over; ply += 1) {
    if (ply >= 24 && game.turn === CHECKERS_LIGHT && game.board.some(checkersKing)) break;
    checkersApply(game, checkersMove(game, game.turn === CHECKERS_LIGHT ? 'normal' : 'easy', createRng(77 + ply * 7919)));
  }
  return {
    version: 1, active: true, variant: 'russian', mode: 'cpu', level: 'normal', human: 'light', seed: 77, flipped: false,
    moves: game.moves.map((move) => move.path), end: null
  };
}

/** name → { save: [key, value] to load before the shot, run: expression after load, wait: ms } */
const SCENES = {
  index: {},
  chess: {
    save: ['games.chess.save', {
      active: true, mode: 'engine', human: 'w', level: 3, flipped: false,
      startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6', 'd2d3', 'f8c5', 'c2c3', 'd7d6', 'b1d2', 'a7a6']
    }],
    run: tap(square('f3')),
    wait: 900
  },
  'chess-timer': {
    run: '(() => { document.querySelector("#presets [data-value=\\"5+3\\"]").click(); return true; })()',
    mobileRun: '(() => { document.querySelector("#presets [data-value=\\"5+3\\"]").click(); document.getElementById("startBtn").click(); ' +
      'const o = { bubbles: true, pointerId: 1, isPrimary: true }; const tapSide = (id) => document.getElementById(id).dispatchEvent(new PointerEvent("pointerdown", o)); ' +
      'tapSide("side1"); setTimeout(() => tapSide("side1"), 700); setTimeout(() => tapSide("side0"), 1500); setTimeout(() => document.getElementById("pauseBtn").click(), 2600); return true; })()',
    wait: 3000
  },
  sudoku: { save: ['games.sudoku.save', sudokuSave()], run: '(() => { document.querySelector(\'#board [data-index="40"]\').click(); return true; })()' },
  dots: { save: ['games.dots.save', dotsSave()] },
  checkers: { save: ['games.checkers.save', checkersSave()], run: '(() => { document.querySelector("#board .sq.movable").click(); return true; })()' },
  'sea-battle': { save: ['games.sea-battle.save', seaBattleSave()] },
  crossnumber: { save: ['games.crossnumber.save', crossnumberSave()], run: '(() => { document.querySelector("#board .cell.open").click(); return true; })()' }
};

const SHOTS = [['dark', 1280, 900, 'dark'], ['light', 1280, 900, 'light'], ['mobile', 390, 844, 'dark']];

async function shoot(name) {
  const scene = SCENES[name] ?? {};
  const outDir = name === 'index' ? join(root, 'docs') : join(root, 'games', name, 'docs');
  await mkdir(outDir, { recursive: true });
  for (const [label, width, height, theme] of SHOTS) {
    const work = await mkdtemp(join(tmpdir(), 'games-shot-'));
    await Promise.all([mkdir(join(work, 'profile')), mkdir(join(work, 'downloads'))]);
    const browser = await launchChromium(join(work, 'profile'), join(work, 'downloads'));
    try {
      await browser.setColorScheme(theme);
      await browser.setViewport(width, height, width < 600 ? 2 : 1);
      // Storage is set on a loaded page, then the page is opened again to read it.
      await browser.open(appUrl(name));
      const storage = [['games.theme', theme], ...(scene.save ? [scene.save] : [])];
      await browser.eval('(() => { localStorage.clear(); ' + storage.map(([key, value]) =>
        'localStorage.setItem(' + JSON.stringify(key) + ', ' + JSON.stringify(JSON.stringify(value)) + ');').join(' ') +
        // Freeze storage, so the page cannot save its own state over the scene while it unloads.
        ' Storage.prototype.setItem = () => {}; return true; })()');
      await browser.open(appUrl(name));
      const run = label === 'mobile' && scene.mobileRun ? scene.mobileRun : scene.run;
      if (run) await browser.eval(run);
      await sleep(scene.wait ?? 700);
      if (browser.errors.length) throw new Error(name + ' (' + label + '): ' + browser.errors.join('; '));
      const file = join(outDir, (name === 'index' ? 'hub-' : 'screenshot-') + label + '.png');
      await writeFile(file, await browser.screenshot(width, height));
      console.log('wrote ' + file.slice(root.length + 1));
    } finally {
      await browser.close();
      await rm(work, { recursive: true, force: true }).catch(() => {});
    }
  }
}

if (!CHROME) {
  console.error('Chromium not found: set CHROME_BIN.');
  process.exit(1);
}
const names = process.argv.slice(2);
for (const name of names.length ? names : ['index', ...(await listGames())]) await shoot(name);
