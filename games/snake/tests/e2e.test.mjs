import assert from 'node:assert/strict';
import {
  appUrl, assertNoHorizontalScroll, assertStylesApplied, assertThemeToggles, click, runE2e, text, waitFor
} from '../../../shared/test-kit.mjs';

const saved = 'JSON.parse(localStorage.getItem("games.snake.save"))';
const key = (name) =>
  '(() => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key: ' + JSON.stringify(name) + ', bubbles: true, cancelable: true })); return true; })()';
const overlayShown = '!document.getElementById("overlay").hidden';

runE2e('snake: start, steer, pause, reload, crash, levels', async (t, browser) => {
  await browser.open(appUrl('snake'));
  await assertStylesApplied(browser);

  await t.test('ready on level 1 with eight maze buttons, only the first open', async () => {
    assert.equal(await browser.eval(overlayShown), true);
    assert.equal(await browser.eval('document.querySelectorAll("#levels button").length'), 8);
    assert.equal(await browser.eval('document.querySelectorAll("#levels button:disabled").length'), 7);
    assert.equal(await browser.eval(text('hudApples')), '0/10');
  });

  await t.test('an arrow starts the game and the snake moves', async () => {
    const head = await browser.eval(saved + '.game.snake[0]');
    await browser.eval(key('ArrowUp'));
    assert.equal(await browser.eval(overlayShown), false);
    await new Promise((resolve) => setTimeout(resolve, 900));
    await browser.eval(key(' '));
    assert.equal(await browser.eval(overlayShown), true, 'Space paused it');
    assert.notEqual(await browser.eval(saved + '.game.snake[0]'), head, 'the snake moved');
    assert.equal(await browser.eval(saved + '.game.dir'), 'up');
    assert.equal(await browser.eval(saved + '.phase'), 'paused');
  });

  await t.test('a paused game comes back after a reload', async () => {
    const snake = await browser.eval(saved + '.game.snake');
    await browser.open(appUrl('snake'));
    await waitFor(browser, 'document.documentElement.dataset.ready === "true"', 'reloaded');
    assert.deepEqual(await browser.eval(saved + '.game.snake'), snake);
    assert.match(await browser.eval('document.getElementById("overlayTitle").textContent'), /Welcome back/);
  });

  await t.test('driving into the wall on Box costs points and length, not a life', async () => {
    const game = { mode: 'levels', level: 1, speed: 'fast', seed: 3, snake: [378, 377, 376, 375, 374, 373], dir: 'right', queue: [], grow: 0, food: 45, bonus: null, score: 100, eaten: 2, total: 2, lives: 3, ticks: 0, placed: 1, over: false, cleared: false };
    const save = JSON.stringify({ version: 1, active: true, phase: 'paused', game });
    await browser.eval('(() => { localStorage.setItem("games.snake.save", ' + JSON.stringify(save) + '); localStorage.setItem("games.snake.best", JSON.stringify({ reached: 1 })); Storage.prototype.setItem = () => {}; return true; })()');
    await browser.open(appUrl('snake'));
    await waitFor(browser, 'document.documentElement.dataset.ready === "true"', 'reloaded');
    assert.equal(await browser.eval(text('hudLevel')), '2');
    assert.equal(await browser.eval('document.querySelectorAll("#levels button:disabled").length'), 6, 'two mazes reached');
    await browser.eval(click('#overlayBtn'));
    await waitFor(browser, '/^Bump!/.test(document.getElementById("status").textContent)', 'the bump');
    assert.equal(await browser.eval(text('hudScore')), '40', '100 − 20 × 3');
    assert.equal(await browser.eval(text('hudLives')), '3');
    assert.equal(await browser.eval(overlayShown), false, 'the game goes on');
    await browser.eval(key(' '));
    assert.equal(await browser.eval(saved + '.game.snake.length'), 4);
  });

  await t.test('the arrow pad, theme, and no sideways scrolling on a phone', async () => {
    await browser.eval(click('#optPad'));
    assert.equal(await browser.eval('document.getElementById("dpad").hidden'), false);
    await assertThemeToggles(browser);
    await assertNoHorizontalScroll(browser, 375);
  });
});
