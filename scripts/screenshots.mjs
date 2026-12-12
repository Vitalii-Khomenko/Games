// Screenshots for the READMEs: games/<game>/docs/screenshot-{dark,light,mobile}.png and docs/hub-*.png.
//   npm run screenshots              every page
//   npm run screenshots -- chess     one or more pages ("index" is the hub)
// Needs Chromium (CHROME_BIN or chromium on PATH). Scenes use fixed seeds and synthetic games only.
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  LIGHT as CHECKERS_LIGHT, applyMove as checkersApply, chooseMove as checkersMove, createGame as checkersGame, status as checkersStatus
} from '../games/checkers/src/core.js';
import {
  HEIGHT as BF_HEIGHT, WIDTH as BF_WIDTH, cellsOf as bfCells, createGame as bfGame, dropDistance as bfDrop, fits as bfFits, holdPiece as bfHold,
  lock as bfLock, serialize as bfSerialize
} from '../games/blockfall/src/core.js';
import {
  createWorld as bricksWorld, launch as bricksLaunch, movePaddle as bricksPaddle, serialize as bricksSerialize, step as bricksStep
} from '../games/bricks/src/core.js';
import { createGame as orbsGame, serialize as orbsSerialize, swap as orbsSwap, validMoves as orbsMoves } from '../games/orbs/src/core.js';
import { generatePuzzle as crossnumberPuzzle } from '../games/crossnumber/src/core.js';
import { RED as DOTS_RED, chooseMove as dotsMove, createGame as dotsGame, play as dotsPlay, score as dotsScore } from '../games/dots/src/core.js';
import { createBoard, fire, randomFleet, shipCells } from '../games/sea-battle/src/core.js';
import { generatePuzzle as sudokuPuzzle } from '../games/sudoku/src/core.js';
import {
  createGame as minesGame, hint as minesHint, reveal as minesReveal, serialize as minesSerialize, toggleFlag as minesFlag
} from '../games/mines/src/core.js';
import { generatePuzzle as nonogramPuzzle } from '../games/nonogram/src/core.js';
import { generate as lightsBoard, press as lightsPress, solve as lightsSolve } from '../games/lights/src/core.js';
import { generatePuzzle as kakuroPuzzle } from '../games/kakuro/src/core.js';
import { deal as solitaireDeal, drawCards as solitaireDraw, findHint as solitaireHint, move as solitaireMove } from '../games/solitaire/src/core.js';
import { deal as freecellDeal, move as freecellMove, solve as freecellSolve } from '../games/freecell/src/core.js';
import { deal as spiderDeal, dealRow as spiderDealRow, findHint as spiderHint, move as spiderMove } from '../games/spider/src/core.js';
import { autoTurn as coloniesAuto, endTurn as coloniesEnd, newGame as coloniesGame } from '../games/colonies/src/core.js';
import { actorOf as durakActor, chooseAction as durakChoose, newGame as durakGame, play as durakPlay } from '../games/durak/src/core.js';
import {
  deal as mahjongDeal, findHint as mahjongHint, layoutById as mahjongLayout, takePair as mahjongPair, toTray as mahjongTray, LAYOUTS as MAHJONG_LAYOUTS
} from '../games/mahjong/src/core.js';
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

/** A Russian game, easy (Light) against normal, stopped just after Dark took two pieces in one move. */
function checkersSave() {
  const game = checkersGame('russian');
  for (let ply = 0; ply < 120 && !checkersStatus(game).over; ply += 1) {
    const last = game.moves[game.moves.length - 1];
    if (ply >= 16 && game.turn === CHECKERS_LIGHT && last && last.captured.length >= 2) break;
    checkersApply(game, checkersMove(game, game.turn === CHECKERS_LIGHT ? 'easy' : 'normal', createRng(4 + ply * 7919)));
  }
  return {
    version: 1, active: true, variant: 'russian', mode: 'cpu', level: 'normal', human: 'light', seed: 4, flipped: false,
    moves: game.moves.map((move) => move.path), end: null
  };
}

/** Level 2 of Blockfall part-way through, placed by a simple bot (fewest holes, low and even stack, some noise). */
function blockfallSave() {
  const game = bfGame(2718, 1);
  const noise = createRng(31);
  const rate = (board) => {
    let lines = 0;
    const rows = [];
    for (let y = 0; y < BF_HEIGHT; y += 1) {
      const row = board.slice(y * BF_WIDTH, y * BF_WIDTH + BF_WIDTH);
      if (row.every(Boolean)) lines += 1;
      else rows.push(row);
    }
    while (rows.length < BF_HEIGHT) rows.unshift(new Int8Array(BF_WIDTH));
    const heights = [];
    let holes = 0;
    for (let x = 0; x < BF_WIDTH; x += 1) {
      let top = BF_HEIGHT;
      for (let y = 0; y < BF_HEIGHT; y += 1) {
        if (rows[y][x]) top = Math.min(top, y);
        else if (top < y) holes += 1;
      }
      heights.push(BF_HEIGHT - top);
    }
    let bumps = 0;
    for (let x = 1; x < BF_WIDTH; x += 1) bumps += Math.abs(heights[x] - heights[x - 1]);
    return -0.51 * heights.reduce((a, b) => a + b, 0) + 0.76 * lines - 0.36 * holes - 0.18 * bumps;
  };
  for (let n = 0; n < 26; n += 1) {
    let best = null;
    for (let rot = 0; rot < 4; rot += 1) {
      for (let x = -2; x < BF_WIDTH; x += 1) {
        const piece = { ...game.piece, rot, x };
        if (!bfFits(game.board, piece)) continue;
        const landed = { ...piece, y: piece.y + bfDrop({ ...game, piece }) };
        const board = Int8Array.from(game.board);
        for (const [cx, cy] of bfCells(landed)) board[cy * BF_WIDTH + cx] = 1;
        const value = rate(board) + (noise() - 0.5) * 2.5; // a human-looking stack, not a perfect one
        if (!best || value > best.value) best = { value, piece: landed };
      }
    }
    game.score += 2 * (best.piece.y - game.piece.y);
    game.piece = best.piece;
    bfLock(game);
  }
  bfHold(game);
  game.holdUsed = false;
  return { version: 1, active: true, game: bfSerialize(game) };
}

/** Orbs, Classic, after 40 moves of play that prefers long lines. */
function orbsSave() {
  const game = orbsGame(808, 6);
  for (let turn = 0; turn < 40 && !game.over; turn += 1) {
    const moves = orbsMoves(game.board);
    orbsSwap(game, ...moves[(turn * 7) % moves.length]);
  }
  return { version: 1, active: true, hints: 0, game: orbsSerialize(game) };
}

/** Bricks, level 2 part-way through: play by a paddle that never misses. */
function bricksSave() {
  const world = bricksWorld({ seed: 4242, level: 1 });
  bricksPaddle(world, 200);
  bricksLaunch(world);
  for (let t = 0; t < 30000 && world.state === 'play'; t += 16) {
    const low = world.balls.reduce((a, b) => (b.y > a.y ? b : a));
    bricksPaddle(world, low.x + ((Math.floor(t / 4000) % 3) - 1) * 22);
    bricksStep(world, 16);
  }
  world.state = 'serve';
  world.lives = 2;
  return { version: 1, active: true, world: bricksSerialize(world) };
}

function minesSave() {
  const game = minesGame({ level: 'medium', seed: 2026 });
  minesReveal(game, 72);
  for (let step = 0; step < 34 && game.state === 'play'; step += 1) {
    const found = minesHint(game);
    if (!found) break;
    if (found.type === 'safe') minesReveal(game, found.index);
    else minesFlag(game, found.index);
  }
  // A few flags on mines next to open cells, as a player would have put them.
  let flags = 0;
  for (let index = 0; index < game.mines.length && flags < 7; index += 1) {
    if (game.mines[index] && !game.flags[index] && [index - 1, index + 1, index - 10, index + 10].some((n) => game.open[n])) {
      minesFlag(game, index);
      flags += 1;
    }
  }
  return { version: 1, active: true, game: minesSerialize(game), elapsed: 74000, hints: 0, assisted: false, undo: null };
}

function nonogramSave() {
  const puzzle = nonogramPuzzle('hard', 3141);
  // The top six rows done (fills and crosses), a few fills below.
  const marks = puzzle.solution.map((cell, index) => (index < 60 ? (cell ? 1 : 2) : cell && index % 3 === 0 ? 1 : 0));
  return { version: 1, active: true, level: 'hard', seed: 3141, marks: marks.join(''), elapsed: 151000, hints: 0, solved: false };
}

function lightsSave() {
  const start = lightsBoard('medium', 'plus', 5050);
  // Two presses of a shortest solution already made.
  const history = lightsSolve(5, 'plus', start).map((v, i) => (v ? i : -1)).filter((i) => i >= 0).slice(0, 2);
  const lights = history.reduce((board, index) => lightsPress(5, 'plus', board, index), start);
  return { version: 1, active: true, level: 'medium', pattern: 'plus', seed: 5050, start, lights, history, hints: 0, elapsed: 41000, solved: false };
}

function kakuroSave() {
  const puzzle = kakuroPuzzle('medium', 8080);
  // About half filled, run by run, with pencil notes in one empty cell.
  const entries = puzzle.solution.map((d, i) => (puzzle.given[i] ? d : 0));
  const notes = new Array(entries.length).fill(0);
  puzzle.runs.filter((run) => run.dir === 'across').slice(0, Math.ceil(puzzle.runs.length / 4)).forEach((run) => {
    for (const cell of run.cells) entries[cell] = puzzle.solution[cell];
  });
  const empty = entries.findIndex((d, i) => puzzle.open[i] && !d);
  if (empty >= 0) notes[empty] = (1 << puzzle.solution[empty]) | (1 << (puzzle.solution[empty] === 9 ? 8 : puzzle.solution[empty] + 1));
  return { version: 1, active: true, level: 'medium', seed: 8080, entries, notes, hints: 0, hinted: [], elapsed: 312000, solved: false };
}

function solitaireSave() {
  // A natural mid-game: follow the game's own hints for a while from a fixed deal.
  let state = solitaireDeal(2026, 1);
  for (let k = 0; k < 46; k += 1) {
    const hint = solitaireHint(state);
    if (!hint) break;
    state = hint.draw ? solitaireDraw(state) : solitaireMove(state, hint.from, hint.to);
  }
  return { version: 1, active: true, seed: 2026, state, hints: 0, elapsed: 247000, won: false };
}

function freecellSave() {
  // Deal #1, part played along the solver's line: a few cards home, a card in a cell, runs built.
  let state = freecellDeal(1);
  for (const step of freecellSolve(state).slice(0, 22)) state = freecellMove(state, step.from, step.to);
  return { version: 1, active: true, state, hints: 0, elapsed: 198000, won: false };
}

function spiderSave() {
  // Two suits, played along the game's own hints until a run or two has left the table.
  let state = spiderDeal(2026, 2);
  const recent = [];
  for (let k = 0; k < 96; k += 1) {
    const hint = spiderHint(state, recent.slice(-8));
    if (!hint) break;
    recent.push(state);
    state = hint.deal ? spiderDealRow(state) : spiderMove(state, hint.from, hint.to);
  }
  return { version: 1, active: true, seed: 2026, state, hints: 0, elapsed: 534000, won: false };
}

/** A Durak game of three, played by the computer for all seats until you defend against a few cards. */
function durakSave() {
  const rng = createRng(5);
  for (let seed = 1; seed < 200; seed += 1) {
    let state = durakGame({ players: 3, seed, transfer: false });
    for (let k = 0; k < 120 && !state.over; k += 1) {
      const actor = durakActor(state);
      if (actor.player === 0 && actor.role === 'defend' && state.table.length >= 2 && state.table.some((p) => p.d !== null) && state.deck.length < 16) {
        return { version: 1, active: true, level: 'normal', counted: true, state };
      }
      state = durakPlay(state, durakChoose(state, 'normal', rng));
    }
  }
  throw new Error('no Durak scene found');
}

/** A Colonies game some turns in, played by the computer for you: a few colonies, a rival in sight. */
function coloniesSave() {
  for (let seed = 3; seed < 60; seed += 1) {
    let state = coloniesGame({ size: 'small', seed });
    for (let turn = 0; turn < 38 && !state.over; turn += 1) state = coloniesEnd(coloniesAuto(state, 0));
    const mine = state.colonies.filter((c) => c.owner === 0).length;
    const theirs = state.colonies.filter((c) => c.owner === 1).length;
    if (!state.over && mine >= 3 && theirs >= 2 && state.units.some((u) => u.owner === 0 && u.type === 'tank')) {
      return { version: 1, active: true, counted: true, state };
    }
  }
  throw new Error('no Colonies scene found');
}

/** A mahjong board part-cleared by following hints, with one tile parked in the tray. */
function mahjongSave(layout, pairs) {
  let state = mahjongDeal(layout, 2026);
  for (let k = 0; k < pairs; k += 1) {
    const hint = mahjongHint(state);
    if (!hint?.pair) break;
    state = mahjongPair(state, hint.pair[0], hint.pair[1], k * 2500);
  }
  const park = mahjongHint(state);
  const free = state.faces.findIndex((f, i) => f >= 0 && mahjongTray(state, i) && i !== park?.pair?.[0]?.pos && i !== park?.pair?.[1]?.pos);
  state = mahjongTray(state, free) ?? state;
  const level = MAHJONG_LAYOUTS.indexOf(mahjongLayout(layout));
  return { version: 1, active: true, mode: 'campaign', level, day: '', seed: 2026, state, hints: 0, elapsed: 312000, won: false };
}

/** name → { save: [key, value] to load before the shot, mobileStorage: more [key, value]s for the phone shot, run: expression after load, wait: ms } */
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
  checkers: { save: ['games.checkers.save', checkersSave()] },
  bricks: {
    save: ['games.bricks.save', bricksSave()],
    run: '(() => { document.getElementById("overlayBtn").click(); document.body.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true })); return true; })()',
    mobileStorage: [['games.bricks.settings', { pad: true }]], // the phone shot shows the touch strip under the field
    wait: 650
  },
  orbs: { save: ['games.orbs.save', orbsSave()], run: '(() => { document.querySelector(\'#board .orb[data-cell="27"]\').click(); return true; })()' },
  blockfall: { save: ['games.blockfall.save', blockfallSave()], run: '(() => { document.getElementById("overlayBtn").click(); return true; })()', wait: 250 },
  'sea-battle': { save: ['games.sea-battle.save', seaBattleSave()] },
  mines: { save: ['games.mines.save', minesSave()] },
  nonogram: { save: ['games.nonogram.save', nonogramSave()] },
  lights: { save: ['games.lights.save', lightsSave()] },
  kakuro: { save: ['games.kakuro.save', kakuroSave()] },
  solitaire: { save: ['games.solitaire.save', solitaireSave()], wait: 900 },
  freecell: { save: ['games.freecell.save', freecellSave()], wait: 900 },
  spider: { save: ['games.spider.save', spiderSave()], wait: 900 },
  durak: { save: ['games.durak.save', durakSave()], wait: 900 },
  colonies: { save: ['games.colonies.save', coloniesSave()], wait: 900 },
  mahjong: {
    save: ['games.mahjong.save', mahjongSave('turtle', 14)],
    mobileStorage: [['games.mahjong.save', mahjongSave('pyramid', 5)]], // a phone shows a smaller layout at its best
    run: tap('#board .tile.free'),
    wait: 700
  },
  snake: {
    // Rooms, a long snake heading right through a door, an apple and a golden apple; resumed for a moment.
    save: ['games.snake.save', {
      version: 1, active: true, phase: 'paused',
      game: {
        mode: 'levels', level: 4, speed: 'slow', seed: 77, dir: 'right', queue: [], grow: 0, bonus: { cell: 15 * 20 + 4, ticks: 34 },
        snake: [[5, 4], [4, 4], [3, 4], [2, 4], [2, 5], [2, 6], [2, 7], [3, 7], [4, 7], [5, 7], [6, 7], [7, 7], [7, 8], [6, 8], [5, 8]].map(([x, y]) => y * 20 + x),
        food: 7 * 20 + 15, score: 230, eaten: 11, total: 46, lives: 2, ticks: 900, placed: 50, over: false, cleared: false
      }
    }],
    run: '(() => { document.getElementById("overlayBtn").click(); return true; })()',
    mobileStorage: [['games.snake.settings', { pad: true }]],
    wait: 420
  },
  fifteen: {
    save: ['games.fifteen.save', {
      version: 1, active: true, size: 'classic', seed: 1515, moves: 64, elapsed: 83000, solved: false,
      tiles: [1, 2, 3, 4, 5, 6, 7, 8, 9, 13, 15, 11, 14, 10, 0, 12]
    }]
  },
  merge: {
    save: ['games.merge.save', {
      version: 1, active: true, history: [],
      game: {
        board: 'classic', seed: 909, score: 6248, moves: 412, spawns: 420, undos: 2, reached: false,
        tiles: [[2, 0, 0], [8, 0, 1], [4, 1, 3], [16, 1, 0], [32, 1, 1], [8, 1, 2],
          [64, 2, 0], [128, 2, 1], [16, 2, 2], [2, 2, 3], [1024, 3, 0], [512, 3, 1], [256, 3, 2], [8, 3, 3]]
      }
    }]
  },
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
      const storage = [['games.theme', theme], ...(scene.save ? [scene.save] : []), ...(label === 'mobile' ? scene.mobileStorage ?? [] : [])];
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
