// Screenshots for the READMEs: games/<game>/docs/screenshot-{dark,light,mobile}.png and docs/hub-*.png.
//   npm run screenshots              every page
//   npm run screenshots -- chess     one or more pages ("index" is the hub)
// Needs Chromium (CHROME_BIN or chromium on PATH). Scenes use fixed seeds and synthetic games only.
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generatePuzzle as crossnumberPuzzle } from '../games/crossnumber/src/core.js';
import { generatePuzzle as sudokuPuzzle } from '../games/sudoku/src/core.js';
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
        'localStorage.setItem(' + JSON.stringify(key) + ', ' + JSON.stringify(JSON.stringify(value)) + ');').join(' ') + ' return true; })()');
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
