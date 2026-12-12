import assert from 'node:assert/strict';
import {
  appUrl, assertNoHorizontalScroll, assertStylesApplied, assertThemeToggles, click, runE2e, text, waitFor
} from '../../../shared/test-kit.mjs';

const saved = 'JSON.parse(localStorage.getItem("games.mahjong.save"))';
const dialogShown = 'Boolean(document.querySelector("dialog[open]"))';
const tile = (pos) => '#board .tile[data-pos="' + pos + '"]';
const slot = (i) => '#tray .tray-slot[data-slot="' + i + '"]';
const has = (selector, cls) => 'document.querySelector(' + JSON.stringify(selector) + ').classList.contains(' + JSON.stringify(cls) + ')';
/** Two free tiles on the board that pair, found from the page itself: [pos, pos]. */
const freePair = '(() => { const free = [...document.querySelectorAll("#board .tile.free")].map((el) => [Number(el.dataset.pos), Number(el.firstChild.dataset.face)]);' +
  ' const key = (f) => (f < 34 ? f : f < 38 ? 34 : 38);' +
  ' for (const [i, a] of free.entries()) for (const b of free.slice(i + 1)) if (key(a[1]) === key(b[1])) return [a[0], b[0]]; return null; })()';

async function load(browser, state, extra = {}) {
  const save = JSON.stringify({ version: 1, active: true, mode: 'campaign', level: 0, day: '', seed: 1, state, hints: 0, elapsed: 60000, won: false, ...extra });
  await browser.eval('(() => { localStorage.setItem("games.mahjong.save", ' + JSON.stringify(save) + '); Storage.prototype.setItem = () => {}; return true; })()');
  await browser.open(appUrl('mahjong'));
  await waitFor(browser, 'document.documentElement.dataset.ready === "true"', 'reloaded');
}
/** First steps (6 × 4, one layer) with faces set by hand: −1 is no tile. */
const firstSteps = (faces) => ({ layout: 'first-steps', faces, tray: [null, null, null, null], score: 0, combo: 0, lastAt: -1, moves: 2, shuffles: 0 });

runE2e('mahjong: pairs, tray, undo, hint, shuffle, pause, levels, daily, random', async (t, browser) => {
  await browser.open(appUrl('mahjong'));
  await assertStylesApplied(browser);

  await t.test('level 1: 24 tiles, the ends of each row free, the middle blocked', async () => {
    assert.equal(await browser.eval('document.querySelectorAll("#board .tile").length'), 24);
    assert.equal(await browser.eval(text('hudTiles')), '24');
    assert.equal(await browser.eval(text('hudLevel')), '1/10');
    assert.equal(await browser.eval('document.querySelectorAll("#board .tile.free").length'), 8, 'two ends of four rows');
    assert.equal(await browser.eval(has(tile(2), 'blocked')), true);
    await browser.eval(click(tile(2)));
    assert.equal(await browser.eval('document.getElementById("status").dataset.status'), 'warning');
    assert.match(await browser.eval(text('status')), /blocked/);
  });

  await t.test('a pair: tap two matching free tiles; undo puts them back', async () => {
    // A fresh deal always has a pair among its free tiles.
    const [a, b] = await browser.eval(freePair);
    await browser.eval(click(tile(a)));
    assert.equal(await browser.eval(has(tile(a), 'selected')), true);
    await browser.eval(click(tile(b)));
    assert.equal(await browser.eval(text('hudTiles')), '22');
    assert.equal(await browser.eval(text('hudScore')), '10');
    assert.equal(await browser.eval(has(tile(a), 'gone')), true);
    assert.equal(await browser.eval(saved + '.state.faces[' + a + ']'), -1);
    await browser.eval(click('#undoBtn'));
    assert.equal(await browser.eval(text('hudTiles')), '24');
    assert.equal(await browser.eval(has(tile(a), 'gone')), false);
  });

  await t.test('the tray: a picked tile goes to a slot, frees its neighbour, pairs from there', async () => {
    // Row 0: [5][7][7][5]; only the ends are free. The 5 at 0 goes to the tray: the 7 at 1 opens.
    const faces = new Array(24).fill(-1);
    [5, 7, 7, 5].forEach((f, i) => {
      faces[i] = f;
    });
    await load(browser, firstSteps(faces));
    assert.equal(await browser.eval(has(tile(1), 'blocked')), true);
    await browser.eval(click(slot(0)));
    assert.match(await browser.eval(text('status')), /Pick a free tile/);
    await browser.eval(click(tile(0)));
    await browser.eval(click(slot(2)));
    assert.equal(await browser.eval(has(slot(2), 'filled')), true);
    assert.deepEqual(await browser.eval(saved + '.state.tray[2]'), { face: 5, pos: 0 });
    assert.equal(await browser.eval(has(tile(1), 'free')), true, 'its neighbour is free now');
    // The tray 5 pairs with the 5 at the other end.
    await browser.eval(click(slot(2)));
    await browser.eval(click(tile(3)));
    assert.equal(await browser.eval(saved + '.state.tray[2]'), null);
    assert.equal(await browser.eval(text('hudTiles')), '2');
    // Undo twice: the 5 is back on the board at its place.
    await browser.eval(click('#undoBtn'));
    await browser.eval(click('#undoBtn'));
    assert.equal(await browser.eval(saved + '.state.faces[0]'), 5);
    assert.equal(await browser.eval(has(slot(2), 'filled')), false);
    // Keyboard: Enter on a tile picks it, T sends it to the tray.
    await browser.eval(click(tile(3)));
    await browser.eval('(() => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "t", bubbles: true })); return true; })()');
    assert.deepEqual(await browser.eval(saved + '.state.tray[0]'), { face: 5, pos: 3 });
  });

  await t.test('hint, shuffle and pause', async () => {
    const faces = new Array(24).fill(-1);
    [5, 7, 7, 5].forEach((f, i) => {
      faces[i] = f;
    });
    await load(browser, firstSteps(faces));
    await browser.eval(click('#hintBtn'));
    assert.equal(await browser.eval(has(tile(0), 'hint') + ' && ' + has(tile(3), 'hint')), true, 'the two 5s');
    await browser.eval(click('#shuffleBtn'));
    assert.equal(await browser.eval(text('hudTiles')), '4');
    assert.equal(await browser.eval(saved + '.state.shuffles'), 1);
    assert.deepEqual(await browser.eval(saved + '.state.faces.slice(0, 4).sort()'), [5, 5, 7, 7]);
    await browser.eval(click('#pauseBtn'));
    assert.equal(await browser.eval('document.getElementById("cover").hidden'), false);
    assert.equal(await browser.eval('document.getElementById("hintBtn").disabled'), true);
    await browser.eval(click('#resumeBtn'));
    assert.equal(await browser.eval('document.getElementById("cover").hidden'), true);
  });

  await t.test('clearing level 1 opens level 2', async () => {
    const faces = new Array(24).fill(-1);
    faces[0] = 12;
    faces[5] = 12;
    await load(browser, firstSteps(faces));
    await browser.eval(click(tile(0)));
    await browser.eval(click(tile(5)));
    await waitFor(browser, dialogShown, 'the win dialog');
    assert.match(await browser.eval('document.querySelector("dialog[open]").textContent'), /Level 1 cleared/);
    await browser.eval(click('dialog[open] .dialog-actions .button.primary'));
    assert.equal(await browser.eval(text('hudLevel')), '2/10');
    assert.equal(await browser.eval('document.querySelectorAll("#board .tile").length'), 32);
    assert.equal(await browser.eval('JSON.parse(localStorage.getItem("games.mahjong.best")).reached'), 1);
    assert.equal(await browser.eval('document.querySelector("#levels [data-value=\\"1\\"]").disabled'), false);
    assert.equal(await browser.eval('document.querySelector("#levels [data-value=\\"2\\"]").disabled'), true);
  });

  await t.test('daily challenge: today’s layout, the same deal on every load', async () => {
    await browser.eval(click('#modes [data-value="daily"]'));
    assert.equal(await browser.eval(text('hudLevelLabel')), 'Daily');
    const first = await browser.eval(saved + '.state.faces.join()');
    await browser.eval(click('#newBtn'));
    assert.equal(await browser.eval(saved + '.state.faces.join()'), first);
    assert.equal(await browser.eval('document.getElementById("levels").hidden'), true);
    assert.match(await browser.eval(text('playHelper')), /the same deal for everyone/);
  });

  await t.test('random boards: easy, medium, hard; a new one every game', async () => {
    await browser.eval(click('#modes [data-value="random"]'));
    assert.equal(await browser.eval(text('hudLevelLabel')), 'Random');
    assert.equal(await browser.eval('document.getElementById("difficulty").hidden'), false);
    await browser.eval(click('#difficulty [data-value="easy"]'));
    assert.equal(await browser.eval(text('hudLevel')), 'Easy');
    const tiles = () => browser.eval('document.querySelectorAll("#board .tile").length');
    const easy = await tiles();
    assert.ok(easy >= 24 && easy <= 48, easy + ' tiles');
    const first = await browser.eval(saved + '.state.layout');
    assert.match(first, /^random-easy-\d+$/);
    await browser.eval(click('#newBtn'));
    assert.notEqual(await browser.eval(saved + '.state.layout'), first, 'another board');
    await browser.eval(click('#difficulty [data-value="hard"]'));
    assert.ok(await tiles() >= 90, 'hard is big');
    assert.match(await browser.eval(text('playHelper')), /^Hard: a made-up board/);
    // A pair, then a reload: the random board comes back.
    const [a, b] = await browser.eval(freePair);
    await browser.eval(click(tile(a)));
    await browser.eval(click(tile(b)));
    const layout = await browser.eval(saved + '.state.layout');
    await browser.open(appUrl('mahjong'));
    await waitFor(browser, 'document.documentElement.dataset.ready === "true"', 'reloaded');
    assert.equal(await browser.eval(saved + '.state.layout'), layout);
    assert.equal(await browser.eval(text('hudLevel')), 'Hard');
    await browser.eval(click('#modes [data-value="campaign"]'));
    await waitFor(browser, dialogShown, 'the confirm dialog');
    await browser.eval(click('dialog[open] .dialog-actions .button.primary'));
  });

  await t.test('theme, and no sideways scrolling on a phone', async () => {
    await assertThemeToggles(browser);
    await assertNoHorizontalScroll(browser, 375);
  });
});
