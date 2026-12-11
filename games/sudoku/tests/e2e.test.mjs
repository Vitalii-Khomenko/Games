import assert from 'node:assert/strict';
import { generatePuzzle } from '../src/core.js';
import {
  appUrl, assertNoHorizontalScroll, assertStylesApplied, assertThemeToggles, click, runE2e, text, waitFor
} from '../../../shared/test-kit.mjs';

const saved = 'JSON.parse(localStorage.getItem("games.sudoku.save"))';

runE2e('sudoku: play, mistakes, undo, solve, restore', async (t, browser) => {
  await browser.open(appUrl('sudoku'));
  await assertStylesApplied(browser);
  await waitFor(browser, 'document.querySelectorAll("#board .cell").length === 81', 'board built');

  const { level, seed } = await browser.eval(saved);
  const puzzle = generatePuzzle(level, seed);
  const empty = puzzle.givens.map((value, index) => (value ? -1 : index)).filter((index) => index >= 0);
  assert.equal(await browser.eval('document.querySelectorAll("#board .cell.given").length'), 81 - empty.length, 'givens shown');

  await t.test('a wrong digit counts as a mistake; undo removes it', async () => {
    const index = empty[0];
    const wrong = (puzzle.solution[index] % 9) + 1;
    await browser.eval(click('[data-index="' + index + '"]'));
    await browser.eval(click('#keypad [data-key="' + wrong + '"]'));
    assert.equal(await browser.eval(text('hudMistakes')), '1');
    await browser.eval(click('#undoBtn'));
    assert.equal(await browser.eval('document.querySelector(\'[data-index="' + index + '"] .v\').textContent'), '');
  });

  await t.test('notes mode writes notes, not values', async () => {
    const index = empty[1];
    await browser.eval(click('#notesBtn'));
    await browser.eval(click('[data-index="' + index + '"]'));
    await browser.eval(click('#keypad [data-key="4"]'));
    assert.equal(await browser.eval(saved + '.values[' + index + ']'), 0);
    assert.notEqual(await browser.eval(saved + '.notes[' + index + ']'), 0);
    await browser.eval(click('#notesBtn'));
  });

  await t.test('progress survives a reload', async () => {
    const index = empty[2];
    await browser.eval(click('[data-index="' + index + '"]'));
    await browser.eval(click('#keypad [data-key="' + puzzle.solution[index] + '"]'));
    await browser.open(appUrl('sudoku'));
    await waitFor(browser, 'document.documentElement.dataset.ready === "true"', 'reloaded');
    assert.equal(await browser.eval('document.querySelector(\'[data-index="' + index + '"] .v\').textContent'), String(puzzle.solution[index]));
  });

  await t.test('filling every cell solves the puzzle', async () => {
    for (const index of empty) {
      await browser.eval(click('[data-index="' + index + '"]'));
      await browser.eval(click('#keypad [data-key="' + puzzle.solution[index] + '"]'));
    }
    await waitFor(browser, 'Boolean(document.querySelector("dialog[open]"))', 'win dialog');
    assert.equal(await browser.eval(saved + '.solved'), true);
    assert.equal(await browser.eval(saved + '.active'), false);
    await browser.eval(click('dialog[open] .dialog-actions .button.ghost'));
  });

  await t.test('the Sounds switch is on by default and is saved', async () => {
    assert.equal(await browser.eval('document.getElementById("optSound").checked'), true);
    await browser.eval(click('#optSound'));
    assert.equal(await browser.eval('JSON.parse(localStorage.getItem("games.sudoku.settings")).sound'), false);
    await browser.eval(click('#optSound'));
  });

  await t.test('theme, and no sideways scrolling on a phone', async () => {
    await assertThemeToggles(browser);
    await assertNoHorizontalScroll(browser, 375);
  });
});
