import assert from 'node:assert/strict';
import {
  appUrl, assertNoHorizontalScroll, assertStylesApplied, assertThemeToggles, click, runE2e, text, waitFor
} from '../../../shared/test-kit.mjs';
import { generatePuzzle } from '../src/core.js';

const saved = 'JSON.parse(localStorage.getItem("games.kakuro.save"))';
const dialogShown = 'Boolean(document.querySelector("dialog[open]"))';
const cell = (index) => '#board [data-index="' + index + '"]';
const key = (name) =>
  '(() => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key: ' + JSON.stringify(name) + ', bubbles: true, cancelable: true })); return true; })()';

runE2e('kakuro: enter, clash, notes, undo, reload, solve', async (t, browser) => {
  await browser.open(appUrl('kakuro'));
  await assertStylesApplied(browser);
  let puzzle;

  await t.test('an easy puzzle with clues', async () => {
    const { level, seed } = await browser.eval(saved);
    puzzle = generatePuzzle(level, seed);
    assert.equal(await browser.eval('document.querySelectorAll("#board .kk-cell").length'), puzzle.open.filter(Boolean).length);
    assert.ok(await browser.eval('document.querySelectorAll("#board .kk-sum").length') === puzzle.runs.length);
  });

  const free = () => puzzle.runs.find((run) => run.cells.every((c) => !puzzle.given[c]));

  await t.test('digits go in; the same digit twice in a run clashes', async () => {
    const [a, b] = free().cells;
    await browser.eval(click(cell(a)));
    await browser.eval(click('#keypad [data-key="4"]'));
    assert.equal(await browser.eval(saved + '.entries[' + a + ']'), 4);
    await browser.eval(click(cell(b)));
    await browser.eval(key('4'));
    assert.equal(await browser.eval('document.querySelector(' + JSON.stringify(cell(b)) + ').classList.contains("clash")'), true);
    assert.equal(await browser.eval('document.getElementById("status").dataset.status'), 'warning');
    await browser.eval(click('#undoBtn'));
    assert.equal(await browser.eval(saved + '.entries[' + b + ']'), 0);
  });

  await t.test('notes, the combinations line, and a reload', async () => {
    const [, b] = free().cells;
    await browser.eval(click('#notesBtn'));
    await browser.eval(key('7'));
    await browser.eval(key('2'));
    assert.equal(await browser.eval(saved + '.notes[' + b + ']'), (1 << 7) | (1 << 2));
    assert.match(await browser.eval(text('combos')), /\d+ in \d+ across/);
    await browser.open(appUrl('kakuro'));
    await waitFor(browser, 'document.documentElement.dataset.ready === "true"', 'reloaded');
    assert.equal(await browser.eval(saved + '.entries[' + free().cells[0] + ']'), 4);
    assert.equal(await browser.eval('document.querySelectorAll(' + JSON.stringify(cell(b) + ' .kk-n') + ').length'), 9);
  });

  await t.test('a hint fills a right digit', async () => {
    await browser.eval(click(cell(free().cells[1])));
    await browser.eval(click('#hintBtn'));
    const b = free().cells[1];
    assert.equal(await browser.eval(saved + '.entries[' + b + ']'), puzzle.solution[b]);
    assert.equal(await browser.eval(text('hudHints')), '1');
  });

  await t.test('filling the solution solves it', async () => {
    for (let index = 0; index < puzzle.open.length; index += 1) {
      if (!puzzle.open[index] || puzzle.given[index]) continue;
      if ((await browser.eval(saved + '.entries[' + index + ']')) === puzzle.solution[index]) continue;
      await browser.eval(click(cell(index)));
      await browser.eval(key(String(puzzle.solution[index])));
    }
    await waitFor(browser, dialogShown, 'the solved dialog');
    assert.equal(await browser.eval('document.getElementById("board").classList.contains("solved")'), true);
    await browser.eval(click('dialog[open] .dialog-actions .button.primary'));
    assert.equal(await browser.eval(saved + '.active'), true, 'a new puzzle');
  });

  await t.test('Hard is a larger grid', async () => {
    await browser.eval(click('#levels [data-value="hard"]'));
    assert.equal(await browser.eval(saved + '.level'), 'hard');
    assert.equal(await browser.eval('getComputedStyle(document.getElementById("board")).getPropertyValue("--size").trim()'), '10');
  });

  await t.test('theme, and no sideways scrolling on a phone', async () => {
    await assertThemeToggles(browser);
    await assertNoHorizontalScroll(browser, 375);
  });
});
