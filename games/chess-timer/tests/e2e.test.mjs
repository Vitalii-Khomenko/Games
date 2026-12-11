import assert from 'node:assert/strict';
import {
  appUrl, assertNoHorizontalScroll, assertStylesApplied, assertThemeToggles, click, runE2e, sleep, tap, waitFor
} from '../../../shared/test-kit.mjs';

const visible = (id) => '!document.getElementById("' + id + '").hidden';

runE2e('chess-timer: set up, run, switch, pause, resume', async (t, browser) => {
  await browser.open(appUrl('chess-timer'));
  await assertStylesApplied(browser);

  await t.test('theme toggles on the setup screen', () => assertThemeToggles(browser));

  await t.test('sounds are on by default, also for settings saved before 2.1', async () => {
    assert.equal(await browser.eval('document.getElementById("optSound").checked'), true);
    await browser.eval('(localStorage.setItem("games.chess-timer.settings", JSON.stringify({ minutes: 5, increment: 0, sound: false })), true)');
    await browser.open(appUrl('chess-timer'));
    await waitFor(browser, 'document.documentElement.dataset.ready === "true"', 'reloaded');
    assert.equal(await browser.eval('document.getElementById("optSound").checked'), true, 'old default switched on once');
    await browser.eval(click('#optSound'));
    await browser.open(appUrl('chess-timer'));
    await waitFor(browser, 'document.documentElement.dataset.ready === "true"', 'reloaded again');
    assert.equal(await browser.eval('document.getElementById("optSound").checked'), false, 'a choice made after 2.1 is kept');
    await browser.eval(click('#optSound'));
  });

  await t.test('a preset fills the fields', async () => {
    await browser.eval(click('#presets [data-value="3+2"]'));
    assert.equal(await browser.eval('document.getElementById("minutes").value'), '3');
    assert.equal(await browser.eval('document.getElementById("increment").value'), '2');
  });

  await t.test('start, tap, switch and pause', async () => {
    await browser.eval(click('#startBtn'));
    await waitFor(browser, visible('clockScreen'), 'clock screen');
    await browser.eval(tap('#side0'));
    await sleep(1300);
    const first = await browser.eval('document.getElementById("time0").textContent');
    assert.notEqual(first, '3:00', 'bottom clock runs after its tap');
    await browser.eval(tap('#side0'));
    assert.equal(await browser.eval('document.getElementById("moves0").textContent'), 'Moves 1');
    await sleep(400);
    await browser.eval(click('#pauseBtn'));
    const frozen = await browser.eval('document.getElementById("time1").textContent');
    await sleep(400);
    assert.equal(await browser.eval('document.getElementById("time1").textContent'), frozen, 'paused');
    assert.equal(await browser.eval('JSON.parse(localStorage.getItem("games.chess-timer.save")).active'), true);
  });

  await t.test('a reload offers to resume the paused game', async () => {
    await browser.open(appUrl('chess-timer'));
    await waitFor(browser, visible('resumeBtn'), 'resume button');
    await browser.eval(click('#resumeBtn'));
    await waitFor(browser, visible('clockScreen'), 'clock screen again');
    await browser.eval(click('#setupBtn'));
  });

  await t.test('no sideways scrolling on a phone', () => assertNoHorizontalScroll(browser, 375));
});
