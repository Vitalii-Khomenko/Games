import assert from 'node:assert/strict';
import {
  appUrl, assertNoHorizontalScroll, assertStylesApplied, assertThemeToggles, click, runE2e, text, waitFor
} from '../../../shared/test-kit.mjs';

const saved = 'JSON.parse(localStorage.getItem("games.dots.save"))';
/** A mouse click on grid point (x, y), from the board's real size on screen. */
const point = (x, y) =>
  '(() => { const b = document.getElementById("board"); const r = b.getBoundingClientRect(); const v = b.viewBox.baseVal; ' +
  'const cx = r.left + ((8 + ' + x + ' * 10) / v.width) * r.width; const cy = r.top + ((8 + ' + y + ' * 10) / v.height) * r.height; ' +
  'b.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: cx, clientY: cy })); return true; })()';
const moves = saved + '.moves.length';

runE2e('dots: capture, house rules, undo, grounding, computer, restore', async (t, browser) => {
  await browser.open(appUrl('dots'));
  await assertStylesApplied(browser);

  await t.test('two players on the small board', async () => {
    await browser.eval(click('#sizes [data-value="small"]'));
    await browser.eval(click('#modes [data-value="duo"]'));
    await waitFor(browser, saved + '.size === "small" && ' + saved + '.mode === "duo"', 'new two-player game');
    assert.equal(await browser.eval('document.getElementById("board").viewBox.baseVal.width'), 19 * 10 + 16);
  });

  await t.test('a closed red ring captures a blue dot and fills the area', async () => {
    for (const [x, y] of [[5, 4], [5, 5], [4, 5], [10, 10], [6, 5], [11, 10]]) await browser.eval(point(x, y));
    assert.equal(await browser.eval(moves), 6);
    assert.equal(await browser.eval(text('hudRed')), '0');
    await browser.eval(point(5, 6));
    assert.equal(await browser.eval(text('hudRed')), '1');
    assert.ok((await browser.eval('document.querySelector(".area.red").getAttribute("d")')).length > 10, 'area drawn');
    assert.equal(await browser.eval('document.querySelectorAll("#board .stone.dead").length'), 1);
  });

  await t.test('no dot may go into a captured area', async () => {
    await browser.eval(point(5, 5));
    assert.equal(await browser.eval(moves), 7);
    assert.equal(await browser.eval('document.getElementById("status").dataset.status'), 'warning');
  });

  await t.test('undo takes the capture back', async () => {
    await browser.eval(click('#undoBtn'));
    assert.equal(await browser.eval(moves), 6);
    assert.equal(await browser.eval(text('hudRed')), '0');
    await browser.eval(point(5, 6));
    assert.equal(await browser.eval(text('hudRed')), '1');
  });

  await t.test('grounding ends the game and hands over unlinked dots', async () => {
    // Blue to move; its two free dots are not linked to the edge, so they go to Red: 3 : 0.
    await browser.eval(click('#groundBtn'));
    await waitFor(browser, 'Boolean(document.querySelector("dialog[open]"))', 'grounding dialog');
    await browser.eval(click('dialog[open] .dialog-actions .button.primary'));
    await waitFor(browser, saved + '.end && ' + saved + '.end.reason === "ground"', 'game over');
    assert.equal(await browser.eval(text('hudRed')), '3');
    assert.equal(await browser.eval(saved + '.active'), false);
    await waitFor(browser, 'Boolean(document.querySelector("dialog[open]"))', 'result dialog');
    await browser.eval(click('dialog[open] .dialog-actions .button.ghost'));
  });

  await t.test('against the computer: it answers, undo takes back both moves', async () => {
    await browser.eval(click('#modes [data-value="cpu"]'));
    await browser.eval(click('#newBtn'));
    await waitFor(browser, saved + '.mode === "cpu" && ' + moves + ' === 0', 'new game against the computer');
    await browser.eval(point(9, 8));
    await waitFor(browser, moves + ' === 2', 'computer reply');
    assert.equal(await browser.eval(text('hudTurn')), 'You');
    await browser.eval(click('#undoBtn'));
    assert.equal(await browser.eval(moves), 0);
  });

  await t.test('the game survives a reload', async () => {
    await browser.eval(point(9, 8));
    await waitFor(browser, moves + ' === 2', 'computer reply');
    await browser.open(appUrl('dots'));
    await waitFor(browser, 'document.documentElement.dataset.ready === "true"', 'reloaded');
    assert.equal(await browser.eval('document.querySelectorAll("#board .stone").length'), 2);
    assert.equal(await browser.eval(saved + '.active'), true);
  });

  await t.test('theme, and no sideways scrolling on a phone', async () => {
    await assertThemeToggles(browser);
    await assertNoHorizontalScroll(browser, 375);
  });
});
