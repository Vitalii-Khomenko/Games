import assert from 'node:assert/strict';
import {
  appUrl, assertNoHorizontalScroll, assertStylesApplied, assertThemeToggles, click, runE2e, text, waitFor
} from '../../../shared/test-kit.mjs';
import { deserialize, move } from '../src/core.js';

const saved = 'JSON.parse(localStorage.getItem("games.merge.save"))';
const dialogShown = 'Boolean(document.querySelector("dialog[open]"))';
const key = (name) =>
  '(() => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key: ' + JSON.stringify(name) + ', bubbles: true, cancelable: true })); return true; })()';
const swipe = (dx, dy) =>
  '(() => { const b = document.getElementById("board"); const r = b.getBoundingClientRect(); const x = r.x + r.width / 2; const y = r.y + r.height / 2; ' +
  'const o = { bubbles: true, pointerId: 5, pointerType: "touch", isPrimary: true }; ' +
  'b.dispatchEvent(new PointerEvent("pointerdown", { ...o, clientX: x, clientY: y })); ' +
  'b.dispatchEvent(new PointerEvent("pointermove", { ...o, clientX: x + ' + dx + ', clientY: y + ' + dy + ' })); ' +
  'b.dispatchEvent(new PointerEvent("pointerup", { ...o, clientX: x + ' + dx + ', clientY: y + ' + dy + ' })); return true; })()';
/** Loads a crafted game: storage is frozen on the old page so it cannot save over it while it unloads. */
async function load(browser, game) {
  const save = JSON.stringify({ version: 1, active: true, game, history: [] });
  await browser.eval('(() => { localStorage.setItem("games.merge.save", ' + JSON.stringify(save) + '); Storage.prototype.setItem = () => {}; return true; })()');
  await browser.open(appUrl('merge'));
  await waitFor(browser, 'document.documentElement.dataset.ready === "true"', 'reloaded');
}

runE2e('merge: keys and swipes, undo, reload, goal, game over', async (t, browser) => {
  await browser.open(appUrl('merge'));
  await assertStylesApplied(browser);

  await t.test('a 4×4 board with two tiles', async () => {
    assert.equal(await browser.eval('document.querySelectorAll("#cells span").length'), 16);
    assert.equal(await browser.eval('document.querySelectorAll("#tiles .mg-tile").length'), 2);
  });

  await t.test('arrow keys and swipes move; a new tile appears', async () => {
    for (const name of ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown']) {
      await browser.eval(key(name));
      if (await browser.eval(saved + '.game.moves') > 0) break;
    }
    assert.equal(await browser.eval(saved + '.game.moves'), 1);
    const moves = await browser.eval(saved + '.game.moves');
    for (const [dx, dy] of [[60, 0], [-60, 0], [0, 60], [0, -60]]) {
      await browser.eval(swipe(dx, dy));
      if (await browser.eval(saved + '.game.moves') > moves) break;
    }
    assert.equal(await browser.eval(saved + '.game.moves'), 2);
    await waitFor(browser, 'document.querySelectorAll("#tiles .mg-tile:not(.gone)").length === ' + (await browser.eval(saved + '.game.tiles.length')), 'tiles drawn');
  });

  await t.test('undo goes back one move and counts down', async () => {
    await browser.eval(click('#undoBtn'));
    assert.equal(await browser.eval(saved + '.game.moves'), 1);
    assert.equal(await browser.eval(text('undoBtn')), 'Undo (1)');
  });

  await t.test('the game survives a reload', async () => {
    const game = await browser.eval(saved + '.game');
    await browser.open(appUrl('merge'));
    await waitFor(browser, 'document.documentElement.dataset.ready === "true"', 'reloaded');
    assert.deepEqual(await browser.eval(saved + '.game'), game);
  });

  await t.test('merging two 64s on 3×3 reaches the goal', async () => {
    await load(browser, { board: 'small', seed: 3, tiles: [[64, 0, 0], [64, 0, 1], [2, 2, 2]], score: 900, moves: 80, spawns: 90, undos: 2, reached: false });
    assert.equal(await browser.eval('document.querySelectorAll("#cells span").length'), 9);
    await browser.eval(key('ArrowLeft'));
    await waitFor(browser, dialogShown, 'the goal dialog');
    assert.match(await browser.eval('document.querySelector("dialog[open] .dialog-title").textContent'), /128/);
    await browser.eval(click('dialog[open] .dialog-actions .button.primary'));
    assert.equal(await browser.eval(text('hudTile')), '128');
  });

  await t.test('a full board with no match ends the game', async () => {
    // A board one move from the end: find a seed whose next tile leaves no move.
    const tiles = [[2, 0, 0], [4, 0, 1], [8, 0, 2], [16, 1, 0], [32, 1, 1], [16, 1, 2], [64, 2, 0], [4, 2, 1]];
    let seed = 1;
    for (; seed < 500; seed += 1) {
      const state = deserialize({ board: 'small', seed, tiles, score: 500, moves: 60, spawns: 70, undos: 2, reached: false });
      if (move(state, 'left').moved || !move(state, 'right').state.over) continue;
      break;
    }
    await load(browser, { board: 'small', seed, tiles, score: 500, moves: 60, spawns: 70, undos: 2, reached: false });
    await browser.eval(key('ArrowRight'));
    await waitFor(browser, dialogShown, 'the game-over dialog');
    assert.equal(await browser.eval('document.getElementById("status").dataset.status'), 'error');
    assert.ok(await browser.eval('JSON.parse(localStorage.getItem("games.merge.best")).small.score') >= 500);
    await browser.eval(click('dialog[open] .dialog-actions .button.primary'));
    assert.equal(await browser.eval(saved + '.game.moves'), 0);
  });

  await t.test('theme, and no sideways scrolling on a phone', async () => {
    await assertThemeToggles(browser);
    await assertNoHorizontalScroll(browser, 375);
  });
});
