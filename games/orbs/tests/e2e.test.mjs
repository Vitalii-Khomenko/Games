import assert from 'node:assert/strict';
import {
  appUrl, assertNoHorizontalScroll, assertStylesApplied, assertThemeToggles, click, runE2e, text, waitFor
} from '../../../shared/test-kit.mjs';
import { SIZE, adjacent, createGame, serialize, swapMakesLine, validMoves } from '../src/core.js';

const saved = 'JSON.parse(localStorage.getItem("games.orbs.save"))';
const orb = (cell) => '#board .orb[data-cell="' + cell + '"]';
const settled = 'document.querySelectorAll("#board .orb").length === 64 && !document.querySelector("#board .orb.pop")';

// A known game: its first allowed swap, and a pair of neighbours that may not be swapped.
const game = createGame(2024, 6);
game.moves = 1; // a game in progress, so the page restores it
const [goodA, goodB] = validMoves(game.board)[0];
let bad = null;
for (let cell = 0; cell < SIZE * SIZE - 1 && !bad; cell += 1) {
  if (adjacent(cell, cell + 1) && game.board[cell] !== game.board[cell + 1] && !swapMakesLine(game.board, cell, cell + 1)) bad = [cell, cell + 1];
}

runE2e('orbs: swaps, refused swaps, drag, hint, restore', async (t, browser) => {
  await browser.open(appUrl('orbs'));
  await assertStylesApplied(browser);

  await t.test('a full board of 64 orbs with moves to make', async () => {
    assert.equal(await browser.eval('document.querySelectorAll("#board .orb").length'), 64);
    assert.ok(Number(await browser.eval(text('hudPossible'))) > 0);
  });

  await t.test('a known game loads', async () => {
    const save = JSON.stringify({ version: 1, active: true, hints: 0, game: serialize(game) });
    await browser.eval('(() => { localStorage.setItem("games.orbs.save", ' + JSON.stringify(save) + '); Storage.prototype.setItem = () => {}; return true; })()');
    await browser.open(appUrl('orbs'));
    await waitFor(browser, 'document.documentElement.dataset.ready === "true"', 'reloaded');
    assert.equal(await browser.eval(text('hudMoves')), '1');
  });

  await t.test('a swap that makes no line is refused', async () => {
    await browser.eval(click(orb(bad[0])));
    assert.equal(await browser.eval('document.querySelector(' + JSON.stringify(orb(bad[0])) + ').classList.contains("selected")'), true);
    await browser.eval(click(orb(bad[1])));
    assert.equal(await browser.eval('document.getElementById("status").dataset.status'), 'warning');
    assert.equal(await browser.eval(text('hudMoves')), '1');
  });

  await t.test('a swap that makes a line clears it and scores', async () => {
    await browser.eval(click(orb(goodA)));
    await browser.eval(click(orb(goodB)));
    await waitFor(browser, saved + '.game.moves === 2 && ' + settled, 'the board settles');
    assert.ok(Number(await browser.eval(saved + '.game.score')) >= 15);
    assert.equal(await browser.eval(text('hudMoves')), '2');
  });

  await t.test('hint marks two neighbours; dragging one onto the other swaps them', async () => {
    await browser.eval(click('#hintBtn'));
    const cells = await browser.eval('[...document.querySelectorAll("#board .orb.hint")].map((b) => Number(b.dataset.cell)).sort((a, b) => a - b).join()');
    const [a, b] = cells.split(',').map(Number);
    assert.ok(Math.abs(a - b) === 1 || Math.abs(a - b) === SIZE, 'neighbours: ' + cells);
    await browser.eval('(() => { const e = document.querySelector(' + JSON.stringify(orb(a)) + '); const r = e.getBoundingClientRect(); ' +
      'const dx = ' + (b - a === 1 ? 1 : 0) + ' * r.width, dy = ' + (b - a === SIZE ? 1 : 0) + ' * r.height; ' +
      'const o = (x, y) => ({ bubbles: true, pointerId: 3, isPrimary: true, clientX: x, clientY: y }); ' +
      'e.dispatchEvent(new PointerEvent("pointerdown", o(r.x + r.width / 2, r.y + r.height / 2))); ' +
      'e.dispatchEvent(new PointerEvent("pointermove", o(r.x + r.width / 2 + dx, r.y + r.height / 2 + dy))); ' +
      'e.dispatchEvent(new PointerEvent("pointerup", o(r.x + r.width / 2 + dx, r.y + r.height / 2 + dy))); return true; })()');
    await waitFor(browser, saved + '.game.moves === 3 && ' + settled, 'the drag swapped');
    assert.equal(await browser.eval(saved + '.hints'), 1);
  });

  await t.test('the game survives a reload', async () => {
    const score = await browser.eval(saved + '.game.score');
    await browser.open(appUrl('orbs'));
    await waitFor(browser, 'document.documentElement.dataset.ready === "true"', 'reloaded');
    assert.equal(await browser.eval(text('hudMoves')), '3');
    assert.equal(await browser.eval(text('hudScore')), score.toLocaleString('en-US'));
  });

  await t.test('theme, and no sideways scrolling on a phone', async () => {
    await assertThemeToggles(browser);
    await assertNoHorizontalScroll(browser, 375);
  });
});
