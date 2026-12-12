import assert from 'node:assert/strict';
import {
  appUrl, assertNoHorizontalScroll, assertStylesApplied, assertThemeToggles, click, runE2e, text, waitFor
} from '../../../shared/test-kit.mjs';
import { layMines } from '../src/core.js';

const saved = 'JSON.parse(localStorage.getItem("games.mines.save"))';
const cell = (index) => '#board [data-index="' + index + '"]';
const rightClick = (index) =>
  '(() => { document.querySelector(\'' + cell(index) + '\').dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })); return true; })()';
const dialogShown = 'Boolean(document.querySelector("dialog[open]"))';
const closeDialog = '(() => { document.querySelector("dialog[open] .dialog-actions .button.ghost").click(); return true; })()';

/** The mines of the game in progress, from its save. */
async function minesOf(browser) {
  const { game } = await browser.eval(saved);
  return Array.from(layMines(game.level, game.seed, game.first, game.noGuess));
}

runE2e('mines: first tap, flags, reload, clear the field, hit a mine, take back', async (t, browser) => {
  await browser.open(appUrl('mines'));
  await assertStylesApplied(browser);

  await t.test('an easy field of 81 cells; the first tap is safe and floods', async () => {
    assert.equal(await browser.eval('document.querySelectorAll("#board .mn-cell").length'), 81);
    assert.equal(await browser.eval(text('hudMines')), '10');
    await browser.eval(click(cell(40)));
    assert.ok(await browser.eval('document.querySelectorAll("#board .mn-cell.open").length') >= 9);
    assert.equal(await browser.eval(saved + '.game.state'), 'play');
  });

  await t.test('a right-click and Flag mode put flags; a flag blocks opening', async () => {
    const mines = await minesOf(browser);
    const closed = await browser.eval('[...document.querySelectorAll("#board .mn-cell:not(.open)")].map((c) => Number(c.dataset.index))');
    const [a, b] = closed.filter((index) => mines[index]);
    await browser.eval(rightClick(a));
    assert.equal(await browser.eval(text('hudMines')), '9');
    await browser.eval(click('#modeBtn'));
    assert.equal(await browser.eval('document.getElementById("modeBtn").getAttribute("aria-pressed")'), 'true');
    await browser.eval(click(cell(b)));
    assert.equal(await browser.eval(text('hudMines')), '8');
    await browser.eval(click('#modeBtn'));
    await browser.eval(click(cell(a)));
    assert.equal(await browser.eval('document.querySelector(\'' + cell(a) + '\').classList.contains("open")'), false);
    assert.equal(await browser.eval('document.getElementById("status").dataset.status'), 'warning');
  });

  await t.test('the field survives a reload', async () => {
    const before = await browser.eval(saved + '.game.open');
    await browser.open(appUrl('mines'));
    await waitFor(browser, 'document.documentElement.dataset.ready === "true"', 'reloaded');
    assert.equal(await browser.eval(saved + '.game.open'), before);
    assert.equal(await browser.eval(text('hudMines')), '8');
  });

  await t.test('opening every safe cell clears the field', async () => {
    const mines = await minesOf(browser);
    for (let index = 0; index < 81; index += 1) {
      if (mines[index]) continue;
      const open = await browser.eval('document.querySelector(\'' + cell(index) + '\').classList.contains("open")');
      if (!open) await browser.eval(click(cell(index)));
    }
    await waitFor(browser, dialogShown, 'the win dialog');
    assert.equal(await browser.eval(saved + '.game.state'), 'won');
    assert.equal(await browser.eval(text('hudMines')), '0');
    assert.ok(await browser.eval('JSON.parse(localStorage.getItem("games.mines.best")).easy') > 0, 'a best time');
    await browser.eval(click('dialog[open] .dialog-actions .button.primary'));
    assert.equal(await browser.eval(saved + '.game.state'), 'ready');
  });

  await t.test('a hint shows a safe cell; a mine ends the game; Take back goes on', async () => {
    await browser.eval(click(cell(0)));
    await browser.eval(click('#hintBtn'));
    const hinted = await browser.eval('Number(document.querySelector("#board .mn-cell.hinted").dataset.index)');
    const mines = await minesOf(browser);
    assert.equal(mines[hinted], 0, 'the hinted cell is safe');
    const mine = mines.findIndex((value) => value);
    await browser.eval(click(cell(mine)));
    assert.equal(await browser.eval('document.getElementById("status").dataset.status'), 'error');
    assert.equal(await browser.eval('document.querySelectorAll("#board .mn-cell.boom").length'), 1);
    await waitFor(browser, dialogShown, 'the boom dialog');
    await browser.eval(closeDialog);
    await browser.eval(click('#undoBtn'));
    assert.equal(await browser.eval(saved + '.game.state'), 'play');
    assert.equal(await browser.eval(saved + '.assisted'), true);
    assert.equal(await browser.eval('document.querySelectorAll("#board .mn-cell.boom").length'), 0);
  });

  await t.test('levels: 10×14 and 12×18', async () => {
    await browser.eval(click('#levels [data-value="hard"]'));
    await waitFor(browser, dialogShown, 'asks first: a game is in progress');
    await browser.eval(click('dialog[open] .dialog-actions .button.primary'));
    assert.equal(await browser.eval('document.querySelectorAll("#board .mn-cell").length'), 216);
    assert.equal(await browser.eval(text('hudMines')), '45');
    await browser.eval(click('#levels [data-value="medium"]'));
    assert.equal(await browser.eval('document.querySelectorAll("#board .mn-cell").length'), 140);
    assert.equal(await browser.eval('JSON.parse(localStorage.getItem("games.mines.settings")).level'), 'medium');
  });

  await t.test('theme, and no sideways scrolling on a phone', async () => {
    await assertThemeToggles(browser);
    await assertNoHorizontalScroll(browser, 375);
  });
});
