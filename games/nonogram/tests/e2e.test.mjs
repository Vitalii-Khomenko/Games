import assert from 'node:assert/strict';
import {
  appUrl, assertNoHorizontalScroll, assertStylesApplied, assertThemeToggles, click, runE2e, text, waitFor
} from '../../../shared/test-kit.mjs';
import { generatePuzzle } from '../src/core.js';

const saved = 'JSON.parse(localStorage.getItem("games.nonogram.save"))';
const dialogShown = 'Boolean(document.querySelector("dialog[open]"))';
/** Pointer events at the centre of a cell; moves are sent to the board, as a captured pointer's are. */
const pointer = (type, index, button = 0) =>
  '(() => { const cell = document.querySelector(\'#board [data-index="' + index + '"]\'); cell.scrollIntoView({ block: "center" }); ' +
  'const r = cell.getBoundingClientRect(); const target = "' + type + '" === "pointerdown" ? cell : document.getElementById("board"); ' +
  'target.dispatchEvent(new PointerEvent("' + type + '", { bubbles: true, cancelable: true, pointerId: 3, pointerType: "mouse", button: ' + button + ', isPrimary: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 })); return true; })()';
const tapCell = async (browser, index, button = 0) => {
  await browser.eval(pointer('pointerdown', index, button));
  await browser.eval(pointer('pointerup', index, button));
};
const markOf = (index) => 'document.querySelector(\'#board [data-index="' + index + '"]\').dataset.mark';

runE2e('nonogram: drag a line, cross, undo, reload, solve', async (t, browser) => {
  await browser.open(appUrl('nonogram'));
  await assertStylesApplied(browser);

  await t.test('a 10×10 grid with clues; 5×5 on request', async () => {
    assert.equal(await browser.eval('document.querySelectorAll("#board .ng-cell").length'), 100);
    assert.equal(await browser.eval('document.querySelectorAll("#board .ng-clue").length'), 20);
    await browser.eval(click('#levels [data-value="easy"]'));
    assert.equal(await browser.eval('document.querySelectorAll("#board .ng-cell").length'), 25);
    assert.equal(await browser.eval(text('hudSize')), '5×5');
  });

  await t.test('a drag fills a row; undo takes the whole stroke back', async () => {
    await browser.eval('(() => { document.getElementById("optAutoCross").click(); return true; })()'); // plain marks for this test
    await browser.eval(pointer('pointerdown', 5));
    await browser.eval(pointer('pointermove', 7));
    await browser.eval(pointer('pointermove', 9));
    await browser.eval(pointer('pointerup', 9));
    for (const index of [5, 6, 7, 8, 9]) assert.equal(await browser.eval(markOf(index)), '1', 'cell ' + index);
    assert.equal(await browser.eval(markOf(10)), '0');
    await browser.eval(click('#undoBtn'));
    for (const index of [5, 6, 7, 8, 9]) assert.equal(await browser.eval(markOf(index)), '0');
  });

  await t.test('the right button crosses; the Cross tool too', async () => {
    await tapCell(browser, 0, 2);
    assert.equal(await browser.eval(markOf(0)), '2');
    await browser.eval(click('#tools [data-value="cross"]'));
    await tapCell(browser, 1);
    assert.equal(await browser.eval(markOf(1)), '2');
    await tapCell(browser, 1);
    assert.equal(await browser.eval(markOf(1)), '0', 'a second tap clears');
    await browser.eval(click('#tools [data-value="fill"]'));
    await browser.eval('(() => { document.getElementById("optAutoCross").click(); return true; })()');
  });

  await t.test('marks survive a reload', async () => {
    await tapCell(browser, 12);
    const marks = await browser.eval(saved + '.marks');
    await browser.open(appUrl('nonogram'));
    await waitFor(browser, 'document.documentElement.dataset.ready === "true"', 'reloaded');
    assert.equal(await browser.eval(saved + '.marks'), marks);
    assert.equal(await browser.eval(markOf(0)), '2');
  });

  await t.test('filling the picture solves it', async () => {
    const { level, seed } = await browser.eval(saved);
    const puzzle = generatePuzzle(level, seed);
    for (let index = 0; index < 25; index += 1) {
      const mark = await browser.eval(markOf(index));
      if ((puzzle.solution[index] === 1) !== (mark === '1')) await tapCell(browser, index, puzzle.solution[index] === 1 ? 0 : 2);
      if (await browser.eval('document.getElementById("board").classList.contains("solved")')) break;
    }
    await waitFor(browser, dialogShown, 'the solved dialog');
    assert.equal(await browser.eval(saved + '.active'), false);
    assert.ok(await browser.eval('JSON.parse(localStorage.getItem("games.nonogram.best")).easy') > 0);
    await browser.eval(click('dialog[open] .dialog-actions .button.primary'));
    assert.equal(await browser.eval('document.getElementById("board").classList.contains("solved")'), false);
  });

  await t.test('a hint marks a cell and counts', async () => {
    await browser.eval(click('#hintBtn'));
    assert.equal(await browser.eval(saved + '.hints'), 1);
    assert.equal(await browser.eval('document.querySelectorAll("#board .ng-cell.hinted").length'), 1);
  });

  await t.test('theme, and no sideways scrolling on a phone', async () => {
    await assertThemeToggles(browser);
    await assertNoHorizontalScroll(browser, 375);
  });
});
