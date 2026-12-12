import assert from 'node:assert/strict';
import {
  appUrl, assertNoHorizontalScroll, assertStylesApplied, assertThemeToggles, click, runE2e, text, waitFor
} from '../../../shared/test-kit.mjs';
import { solve } from '../src/core.js';

const saved = 'JSON.parse(localStorage.getItem("games.lights.save"))';
const dialogShown = 'Boolean(document.querySelector("dialog[open]"))';
const cell = (index) => '#board [data-index="' + index + '"]';

runE2e('lights: press, undo, reload, hint, solve at par', async (t, browser) => {
  await browser.open(appUrl('lights'));
  await assertStylesApplied(browser);

  await t.test('a 5×5 board with lights on and a par', async () => {
    assert.equal(await browser.eval('document.querySelectorAll("#board .lt-cell").length'), 25);
    assert.ok(Number(await browser.eval(text('hudLit'))) > 0);
    assert.ok(Number(await browser.eval(text('hudPar'))) > 0);
  });

  await t.test('a press flips five lights; undo flips them back', async () => {
    const before = await browser.eval(saved + '.lights');
    await browser.eval(click(cell(12)));
    const after = await browser.eval(saved + '.lights');
    assert.equal(after.filter((on, i) => on !== before[i]).length, 5);
    await browser.eval(click('#undoBtn'));
    assert.deepEqual(await browser.eval(saved + '.lights'), before);
  });

  await t.test('the board survives a reload', async () => {
    await browser.eval(click(cell(0)));
    const lights = await browser.eval(saved + '.lights');
    await browser.open(appUrl('lights'));
    await waitFor(browser, 'document.documentElement.dataset.ready === "true"', 'reloaded');
    assert.deepEqual(await browser.eval(saved + '.lights'), lights);
    assert.equal(await browser.eval(text('hudMoves')), '1');
  });

  await t.test('a hint marks a light from a shortest solution', async () => {
    await browser.eval(click('#hintBtn'));
    const hinted = await browser.eval('Number(document.querySelector("#board .lt-cell.hinted").dataset.index)');
    const { lights } = await browser.eval(saved);
    assert.equal(solve(5, 'plus', lights)[hinted], 1);
  });

  await t.test('pressing a shortest solution from the start solves at par', async () => {
    await browser.eval(click('#restartBtn'));
    const { start, pattern } = await browser.eval(saved);
    const plan = solve(5, pattern, start);
    for (let index = 0; index < 25; index += 1) if (plan[index]) await browser.eval(click(cell(index)));
    await waitFor(browser, dialogShown, 'the solved dialog');
    assert.match(await browser.eval('document.querySelector("dialog[open] .dialog-title").textContent'), /par/);
    await browser.eval(click('dialog[open] .dialog-actions .button.ghost'));
    assert.equal(await browser.eval('document.getElementById("board").classList.contains("solved")'), true);
  });

  await t.test('the Cross pattern and a 7×7 board', async () => {
    await browser.eval(click('#patterns [data-value="cross"]'));
    await browser.eval(click('#sizes [data-value="expert"]'));
    assert.equal(await browser.eval('document.querySelectorAll("#board .lt-cell").length'), 49);
    assert.equal(await browser.eval(saved + '.pattern'), 'cross');
  });

  await t.test('theme, and no sideways scrolling on a phone', async () => {
    await assertThemeToggles(browser);
    await assertNoHorizontalScroll(browser, 375);
  });
});
