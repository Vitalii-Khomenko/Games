import assert from 'node:assert/strict';
import {
  appUrl, assertNoHorizontalScroll, assertStylesApplied, assertThemeToggles, click, runE2e, text, waitFor
} from '../../../shared/test-kit.mjs';

const saved = 'JSON.parse(localStorage.getItem("games.fifteen.save"))';
const dialogShown = 'Boolean(document.querySelector("dialog[open]"))';
const key = (name) =>
  '(() => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key: ' + JSON.stringify(name) + ', bubbles: true, cancelable: true })); return true; })()';
const tile = (n) => '#board [data-tile="' + n + '"]';

runE2e('fifteen: slide, reload, peek, solve', async (t, browser) => {
  await browser.open(appUrl('fifteen'));
  await assertStylesApplied(browser);

  await t.test('15 tiles on 4×4, shuffled', async () => {
    assert.equal(await browser.eval('document.querySelectorAll("#board .ff-tile").length'), 15);
    assert.equal(await browser.eval(saved + '.tiles.length'), 16);
  });

  await t.test('a tile in line with the gap slides; one out of line does not', async () => {
    const tiles = await browser.eval(saved + '.tiles');
    const gap = tiles.indexOf(0);
    const inLine = tiles.findIndex((n, i) => n && (i % 4 === gap % 4 || Math.floor(i / 4) === Math.floor(gap / 4)));
    const distance = Math.abs(inLine - gap) % 4 === 0 ? Math.abs(inLine - gap) / 4 : Math.abs(inLine - gap);
    await browser.eval(click(tile(tiles[inLine])));
    assert.equal(await browser.eval(saved + '.moves'), distance);
    assert.equal(await browser.eval(saved + '.tiles.indexOf(0)'), inLine);
    const after = await browser.eval(saved + '.tiles');
    const out = after.findIndex((n, i) => n && i % 4 !== inLine % 4 && Math.floor(i / 4) !== Math.floor(inLine / 4));
    await browser.eval(click(tile(after[out])));
    assert.equal(await browser.eval('document.getElementById("status").dataset.status'), 'warning');
    assert.equal(await browser.eval(saved + '.moves'), distance);
  });

  await t.test('the puzzle survives a reload; Show goal shows the order', async () => {
    const tiles = await browser.eval(saved + '.tiles');
    await browser.open(appUrl('fifteen'));
    await waitFor(browser, 'document.documentElement.dataset.ready === "true"', 'reloaded');
    assert.deepEqual(await browser.eval(saved + '.tiles'), tiles);
    await browser.eval(click('#peekBtn'));
    assert.equal(await browser.eval('document.querySelector(".ff-goal").hidden'), false);
    await browser.eval(key('g'));
    assert.equal(await browser.eval('document.querySelector(".ff-goal").hidden'), true);
  });

  await t.test('one move from solved: the last slide solves it', async () => {
    const save = JSON.stringify({ version: 1, active: true, size: 'small', seed: 1, tiles: [1, 2, 3, 4, 5, 6, 7, 0, 8], moves: 20, elapsed: 30000, solved: false });
    await browser.eval('(() => { localStorage.setItem("games.fifteen.save", ' + JSON.stringify(save) + '); Storage.prototype.setItem = () => {}; return true; })()');
    await browser.open(appUrl('fifteen'));
    await waitFor(browser, 'document.documentElement.dataset.ready === "true"', 'reloaded');
    assert.equal(await browser.eval('document.querySelectorAll("#board .ff-tile").length'), 8);
    await browser.eval(key('ArrowLeft'));
    await waitFor(browser, dialogShown, 'the solved dialog');
    assert.equal(await browser.eval(text('hudMoves')), '21');
    assert.equal(await browser.eval('JSON.parse(localStorage.getItem("games.fifteen.best")).small.moves'), 21);
    await browser.eval(click('dialog[open] .dialog-actions .button.primary'));
    assert.equal(await browser.eval(saved + '.moves'), 0);
  });

  await t.test('theme, and no sideways scrolling on a phone', async () => {
    await assertThemeToggles(browser);
    await assertNoHorizontalScroll(browser, 375);
  });
});
