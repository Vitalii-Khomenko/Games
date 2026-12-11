import assert from 'node:assert/strict';
import {
  appUrl, assertNoHorizontalScroll, assertStylesApplied, assertThemeToggles, click, runE2e, text, waitFor
} from '../../../shared/test-kit.mjs';
import { createWorld, serialize } from '../src/core.js';

const key = (name, type = 'keydown') =>
  '(() => { document.body.dispatchEvent(new KeyboardEvent("' + type + '", { key: ' + JSON.stringify(name) + ', bubbles: true, cancelable: true })); return true; })()';
const overlayShown = '!document.getElementById("overlay").hidden';
const overlayTitle = 'document.getElementById("overlayTitle").textContent';
const paddle = 'Number(document.getElementById("field").dataset.paddle)';
/** A mouse event on the field at a fraction of its width (and near the bottom). */
const mouse = (type, fraction) =>
  '(() => { const c = document.getElementById("field"); const r = c.getBoundingClientRect(); ' +
  'c.dispatchEvent(new PointerEvent("' + type + '", { bubbles: true, pointerId: 1, pointerType: "mouse", isPrimary: true, clientX: r.x + r.width * ' + fraction + ', clientY: r.y + r.height * 0.9 })); return true; })()';

runE2e('bricks: start, steer, launch, lose a ball, pause, reload, clear a level', async (t, browser) => {
  await browser.open(appUrl('bricks'));
  await assertStylesApplied(browser);

  await t.test('a level card first: level 1, three balls, 60 bricks', async () => {
    assert.equal(await browser.eval(overlayShown), true);
    assert.equal(await browser.eval(overlayTitle), 'Warm-up');
    assert.equal(await browser.eval(text('hudLevel')), '1/8');
    assert.equal(await browser.eval(text('hudLives')), '3');
    assert.equal(await browser.eval(text('hudBricks')), '60');
  });

  await t.test('Enter starts; the keys move the paddle', async () => {
    await browser.eval(key('Enter'));
    assert.equal(await browser.eval(overlayShown), false);
    assert.equal(await browser.eval(paddle), 240);
    await browser.eval(key('ArrowRight'));
    await waitFor(browser, paddle + ' > 280', 'the paddle moves right');
    await browser.eval(key('ArrowRight', 'keyup'));
    assert.equal(await browser.eval('document.getElementById("launchBtn").disabled'), false);
  });

  await t.test('the mouse steers and launches; a missed ball costs a life', async () => {
    // The page updates on its next animation frame, so these wait.
    await browser.eval(mouse('pointermove', 0.5));
    await waitFor(browser, paddle + ' === 240', 'the paddle follows the mouse');
    await browser.eval(mouse('pointerdown', 0.5));
    await waitFor(browser, 'document.getElementById("launchBtn").disabled', 'launched');
    await browser.eval(mouse('pointermove', 0));
    await waitFor(browser, 'document.getElementById("hudLives").textContent === "2"', 'the ball is missed', 30000);
    assert.ok(Number((await browser.eval(text('hudBricks')))) < 60, 'bricks were broken');
    assert.equal(await browser.eval('document.getElementById("status").dataset.status'), 'warning');
  });

  await t.test('P pauses; the game comes back paused after a reload', async () => {
    const bricks = await browser.eval(text('hudBricks'));
    await browser.eval(key('p'));
    assert.equal(await browser.eval(overlayTitle), 'Paused');
    await browser.open(appUrl('bricks'));
    await waitFor(browser, 'document.documentElement.dataset.ready === "true"', 'reloaded');
    assert.equal(await browser.eval(overlayTitle), 'Paused');
    assert.equal(await browser.eval(text('hudLives')), '2');
    assert.equal(await browser.eval(text('hudBricks')), bricks);
  });

  await t.test('breaking the last brick clears the level and unlocks the next', async () => {
    // Only brick 68 is left: the one a launch from the middle hits first.
    const world = createWorld({ seed: 5, powerups: false });
    world.bricks = world.bricks.map((hp, i) => (i === 68 ? hp : 0));
    const save = JSON.stringify({ version: 1, active: true, world: serialize(world) });
    await browser.eval('(() => { localStorage.setItem("games.bricks.save", ' + JSON.stringify(save) + '); Storage.prototype.setItem = () => {}; return true; })()');
    await browser.open(appUrl('bricks'));
    await waitFor(browser, 'document.documentElement.dataset.ready === "true"', 'reloaded');
    assert.equal(await browser.eval(text('hudBricks')), '1');
    await browser.eval(click('#overlayBtn'));
    await browser.eval(key(' '));
    await waitFor(browser, overlayShown, 'the level card', 10000);
    assert.equal(await browser.eval(overlayTitle), '+500 bonus');
    assert.equal(await browser.eval('JSON.parse(localStorage.getItem("games.bricks.best")).reached'), 1);
    assert.equal(await browser.eval('document.querySelector(\'#levels [data-value="1"]\').disabled'), false);
    await browser.eval(click('#overlayBtn'));
    assert.equal(await browser.eval(text('hudLevel')), '2/8');
  });

  await t.test('theme, and no sideways scrolling on a phone', async () => {
    await assertThemeToggles(browser);
    await assertNoHorizontalScroll(browser, 375);
  });
});
