import assert from 'node:assert/strict';
import {
  appUrl, assertNoHorizontalScroll, assertStylesApplied, assertThemeToggles, click, runE2e, text, waitFor
} from '../../../shared/test-kit.mjs';
import { HEIGHT, HIDDEN, WIDTH, createGame, serialize } from '../src/core.js';

const saved = 'JSON.parse(localStorage.getItem("games.blockfall.save"))';
const key = (name, type = 'keydown') =>
  '(() => { document.body.dispatchEvent(new KeyboardEvent("' + type + '", { key: ' + JSON.stringify(name) + ', bubbles: true, cancelable: true })); return true; })()';
const press = async (browser, name) => {
  await browser.eval(key(name));
  await browser.eval(key(name, 'keyup'));
};
const live = '[...document.querySelectorAll("#well .cell")].flatMap((c, i) => (c.classList.contains("live") ? [i] : [])).join(",")';
const overlayShown = '!document.getElementById("overlay").hidden';
const overlayTitle = 'document.getElementById("overlayTitle").textContent';

/** Loads a game built in Node into the page, then reloads. */
async function loadGame(browser, game) {
  const save = JSON.stringify({ version: 1, active: true, game: serialize(game) });
  await browser.eval('(() => { localStorage.setItem("games.blockfall.save", ' + JSON.stringify(save) + '); Storage.prototype.setItem = () => {}; return true; })()');
  await browser.open(appUrl('blockfall'));
  await waitFor(browser, 'document.documentElement.dataset.ready === "true"', 'reloaded');
}

runE2e('blockfall: start, keys, pad, hold, pause, reload, level clear, game over', async (t, browser) => {
  await browser.open(appUrl('blockfall'));
  await assertStylesApplied(browser);

  await t.test('a level card first: level 1, 40 pieces', async () => {
    assert.equal(await browser.eval(overlayShown), true);
    assert.equal(await browser.eval(overlayTitle), '40 pieces');
    assert.equal(await browser.eval(text('hudLevel')), '1/5');
    assert.equal(await browser.eval(text('hudLeft')), '40');
    assert.equal(await browser.eval('document.querySelectorAll("#well .cell").length'), 200);
    assert.equal(await browser.eval('document.querySelectorAll("#levels [role=radio]:disabled").length'), 4, 'levels 2–5 locked');
  });

  await t.test('Enter starts; arrows move; the pad turns; Space drops', async () => {
    await browser.eval(key('Enter'));
    assert.equal(await browser.eval(overlayShown), false);
    const before = await browser.eval(live);
    assert.equal(before.split(',').length, 4);
    await press(browser, 'ArrowLeft');
    const after = await browser.eval(live);
    // Columns only: gravity may have moved the piece down a row in between.
    const columns = (list) => list.split(',').map((i) => Number(i) % 10).sort().join();
    assert.equal(columns(after), columns(before.split(',').map((i) => Number(i) - 1).join(',')));
    await browser.eval(click('#pad [data-act="cw"]'));
    const turned = await browser.eval(live);
    if ((await browser.eval(saved + '.game.piece.type')) !== 1) assert.notEqual(turned, after, 'turned'); // the O does not turn
    await press(browser, ' ');
    assert.equal(await browser.eval(text('hudLeft')), '39');
    assert.ok(Number((await browser.eval(text('hudScore'))).replace(/,/g, '')) > 0, 'drop points');
    assert.equal(await browser.eval(saved + '.game.placed'), 1);
  });

  await t.test('pieces fall on their own', async () => {
    const start = await browser.eval(live);
    await waitFor(browser, live + ' !== ' + JSON.stringify(start), 'the piece falls', 3000);
  });

  await t.test('hold keeps a piece aside', async () => {
    await press(browser, 'c');
    assert.equal(await browser.eval('document.querySelectorAll("#holdBox .mini-piece").length'), 1);
    assert.equal(await browser.eval('document.querySelectorAll("#nextBox .mini-piece").length'), 3);
  });

  await t.test('P pauses; the paused game survives a reload', async () => {
    await press(browser, 'p');
    assert.equal(await browser.eval(overlayTitle), 'Paused');
    assert.equal(await browser.eval(saved + '.active'), true);
    await browser.open(appUrl('blockfall'));
    await waitFor(browser, 'document.documentElement.dataset.ready === "true"', 'reloaded');
    assert.equal(await browser.eval(overlayTitle), 'Paused');
    assert.equal(await browser.eval(text('hudLeft')), '39');
    assert.equal(await browser.eval('document.querySelectorAll("#holdBox .mini-piece").length'), 1);
  });

  await t.test('the last piece of a level clears it and unlocks the next', async () => {
    const game = createGame(99, 0);
    game.placed = 39;
    game.drawn = 39;
    await loadGame(browser, game);
    assert.equal(await browser.eval(text('hudLeft')), '1');
    await browser.eval(click('#overlayBtn'));
    await press(browser, ' ');
    await waitFor(browser, overlayShown, 'level card');
    assert.equal(await browser.eval(overlayTitle), '+1,000 bonus');
    assert.equal(await browser.eval('JSON.parse(localStorage.getItem("games.blockfall.best")).reached'), 1);
    assert.equal(await browser.eval('document.querySelector(\'#levels [data-value="1"]\').disabled'), false);
    await browser.eval(click('#overlayBtn'));
    assert.equal(await browser.eval(text('hudLevel')), '2/5');
    assert.equal(await browser.eval(text('hudLeft')), '50');
  });

  await t.test('a full well ends the game', async () => {
    const game = createGame(5, 0);
    for (let row = HIDDEN + 2; row < HEIGHT; row += 1) for (let x = 1; x < WIDTH; x += 1) game.board[row * WIDTH + x] = 8;
    await loadGame(browser, game);
    await browser.eval(click('#overlayBtn'));
    for (let i = 0; i < 4 && !(await browser.eval(overlayShown)); i += 1) await press(browser, ' ');
    await waitFor(browser, overlayShown, 'game over card');
    assert.equal(await browser.eval(overlayTitle), 'The well is full');
    assert.equal(await browser.eval('document.getElementById("status").dataset.status'), 'error');
  });

  await t.test('theme, and no sideways scrolling on a phone', async () => {
    await assertThemeToggles(browser);
    await assertNoHorizontalScroll(browser, 375);
  });
});
