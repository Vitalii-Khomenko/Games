import assert from 'node:assert/strict';
import {
  appUrl, assertNoHorizontalScroll, assertStylesApplied, assertThemeToggles, click, runE2e, text, waitFor
} from '../../../shared/test-kit.mjs';

const saved = 'JSON.parse(localStorage.getItem("games.checkers.save"))';
const moves = saved + '.moves.length';
/** Square index (row * 8 + col, row 0 at the top) from a name such as "c3". */
const index = (name) => (8 - Number(name[1])) * 8 + 'abcdefgh'.indexOf(name[0]);
/** Taps a square; the board is not flipped in these tests, so the display index is the square index. */
const tap = (name) => click('#board [data-display="' + index(name) + '"]');
const status = 'document.getElementById("status").dataset.status';

runE2e('checkers: moves, compulsory capture, undo, computer, restore, resign', async (t, browser) => {
  await browser.open(appUrl('checkers'));
  await assertStylesApplied(browser);

  await t.test('the board has 64 squares and 24 drawn pieces', async () => {
    assert.equal(await browser.eval('document.querySelectorAll("#board .sq").length'), 64);
    assert.equal(await browser.eval('document.querySelectorAll("#board .piece").length'), 24);
    assert.equal(await browser.eval('document.querySelectorAll("#board use[href=\'#ck-man\']").length'), 24);
  });

  await t.test('against the computer: it answers, undo takes back both moves', async () => {
    await browser.eval(tap('c3'));
    assert.ok(await browser.eval('document.querySelectorAll("#board .sq.target").length') >= 1, 'targets shown');
    await browser.eval(tap('d4'));
    await waitFor(browser, moves + ' === 2', 'computer reply');
    assert.equal(await browser.eval(text('hudTurn')), 'You');
    await browser.eval(click('#undoBtn'));
    assert.equal(await browser.eval(moves), 0);
  });

  await t.test('two players: a capture is compulsory', async () => {
    await browser.eval(click('#modes [data-value="duo"]'));
    await waitFor(browser, saved + '.mode === "duo"', 'two-player game');
    await browser.eval(tap('c3'));
    await browser.eval(tap('d4'));
    await browser.eval(tap('f6'));
    await browser.eval(tap('e5'));
    assert.equal(await browser.eval(moves), 2);
    // Light must take e5; another piece is refused.
    await browser.eval(tap('g3'));
    assert.equal(await browser.eval(status), 'warning');
    await browser.eval(tap('d4'));
    await browser.eval(tap('f6'));
    assert.equal(await browser.eval(moves), 3);
    assert.equal(await browser.eval(text('hudDark')), '11');
  });

  await t.test('a capture leaves a trail until the next move', async () => {
    const goneOn = (name) => 'document.querySelector("#board [data-display=\'' + index(name) + '\']").classList.contains("gone")';
    const points = 'document.querySelector("#board .trail-line").getAttribute("points")';
    assert.equal(await browser.eval('document.querySelectorAll("#board .sq.gone").length'), 1);
    assert.equal(await browser.eval(goneOn('e5')), true);
    assert.equal(await browser.eval('document.querySelector("#board [data-display=\'' + index('e5') + '\'] .piece.removed") !== null'), true);
    assert.equal(await browser.eval(points), '3.5,4.5 5.5,2.5');
    // Dark must take back (g7:e5); the trail moves to that capture.
    await browser.eval(tap('g7'));
    await browser.eval(tap('e5'));
    assert.equal(await browser.eval(moves), 4);
    assert.equal(await browser.eval(goneOn('f6')), true);
    assert.equal(await browser.eval(goneOn('e5')), false);
    assert.equal(await browser.eval(points), '6.5,1.5 4.5,3.5');
    await browser.eval(click('#undoBtn'));
    assert.equal(await browser.eval(goneOn('e5')), true, 'the earlier trail is back after undo');
  });

  await t.test('the game survives a reload', async () => {
    await browser.open(appUrl('checkers'));
    await waitFor(browser, 'document.documentElement.dataset.ready === "true"', 'reloaded');
    assert.equal(await browser.eval(text('hudDark')), '11');
    assert.equal(await browser.eval(text('hudTurn')), 'Dark');
    assert.equal(await browser.eval(saved + '.active'), true);
  });

  await t.test('resigning ends the game', async () => {
    await browser.eval(click('#resignBtn'));
    await waitFor(browser, 'Boolean(document.querySelector("dialog[open]"))', 'resign dialog');
    await browser.eval(click('dialog[open] .dialog-actions .button.danger'));
    await waitFor(browser, saved + '.end && ' + saved + '.end.winner === 1', 'Light wins');
    assert.equal(await browser.eval(saved + '.active'), false);
    assert.equal(await browser.eval(text('hudTurn')), 'Light wins');
    await waitFor(browser, 'Boolean(document.querySelector("dialog[open]"))', 'result dialog');
    await browser.eval(click('dialog[open] .dialog-actions .button.ghost'));
  });

  await t.test('theme, and no sideways scrolling on a phone', async () => {
    await assertThemeToggles(browser);
    await assertNoHorizontalScroll(browser, 375);
  });
});
