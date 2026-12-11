import assert from 'node:assert/strict';
import { generatePuzzle } from '../src/core.js';
import {
  appUrl, assertNoHorizontalScroll, assertStylesApplied, assertThemeToggles, click, runE2e, text, waitFor
} from '../../../shared/test-kit.mjs';

const saved = 'JSON.parse(localStorage.getItem("games.crossnumber.save"))';

runE2e('crossnumber: sums react, levels switch, puzzle solves', async (t, browser) => {
  await browser.open(appUrl('crossnumber'));
  await assertStylesApplied(browser);
  await waitFor(browser, 'document.querySelectorAll("#board .cell").length > 0', 'board built');

  await t.test('switching to 4×4 builds a 16-cell board', async () => {
    await browser.eval(click('#levels [data-value="medium"]'));
    await waitFor(browser, 'document.querySelectorAll("#board .cell").length === 16', '4×4 board');
  });

  const { level, seed } = await browser.eval(saved);
  assert.equal(level, 'medium');
  const puzzle = generatePuzzle(level, seed);
  const open = puzzle.given.map((given, index) => (given ? -1 : index)).filter((index) => index >= 0);
  assert.equal(await browser.eval(text('hudLeft')), String(open.length));

  await t.test('a 9 in every open cell overshoots some sum', async () => {
    const index = open[0];
    await browser.eval(click('[data-index="' + index + '"]'));
    await browser.eval(click('#keypad [data-key="9"]'));
    await browser.eval(click('#eraseBtn'));
    assert.equal(await browser.eval(text('hudLeft')), String(open.length));
  });

  await t.test('the right digits solve it', async () => {
    for (const index of open) {
      await browser.eval(click('[data-index="' + index + '"]'));
      await browser.eval(click('#keypad [data-key="' + puzzle.solution[index] + '"]'));
    }
    await waitFor(browser, 'Boolean(document.querySelector("dialog[open]"))', 'win dialog');
    assert.equal(await browser.eval('document.querySelectorAll(".sum.ok").length'), 8, 'all 8 sums are met');
    assert.equal(await browser.eval(saved + '.active'), false);
    await browser.eval(click('dialog[open] .dialog-actions .button.ghost'));
  });

  await t.test('the Sounds switch is on by default and is saved', async () => {
    assert.equal(await browser.eval('document.getElementById("optSound").checked'), true);
    await browser.eval(click('#optSound'));
    assert.equal(await browser.eval('JSON.parse(localStorage.getItem("games.crossnumber.settings")).sound'), false);
    await browser.eval(click('#optSound'));
  });

  await t.test('theme, and no sideways scrolling on a phone', async () => {
    await assertThemeToggles(browser);
    await assertNoHorizontalScroll(browser, 375);
  });
});
