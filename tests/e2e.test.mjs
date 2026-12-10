import assert from 'node:assert/strict';
import { listGames } from '../scripts/build.mjs';
import {
  appUrl, assertNoHorizontalScroll, assertStylesApplied, assertThemeToggles, runE2e, waitFor
} from '../shared/test-kit.mjs';

const games = await listGames();

runE2e('hub: cards, saved-game chip, theme shared with the games', async (t, browser) => {
  await browser.open(appUrl('index'));
  await assertStylesApplied(browser);

  await t.test('one card per game', async () => {
    assert.equal(await browser.eval('document.querySelectorAll(".card[data-game]").length'), games.length);
  });

  await t.test('a game in progress shows "Saved game"', async () => {
    await browser.eval('(localStorage.setItem("games.sudoku.save", JSON.stringify({ active: true })), true)');
    await browser.open(appUrl('index'));
    await waitFor(browser, 'document.documentElement.dataset.ready === "true"', 'reloaded');
    assert.equal(await browser.eval('document.querySelectorAll(".chip.resume").length'), 1);
    assert.match(await browser.eval('document.querySelector(\'[data-game="sudoku"] .card-play\').textContent'), /Resume/);
  });

  await t.test('the theme chosen on the hub carries into a game', async () => {
    await assertThemeToggles(browser);
    await browser.eval('(document.getElementById("themeToggle").click(), true)');
    const theme = await browser.eval('document.documentElement.dataset.theme');
    await browser.open(appUrl(games[0]));
    await waitFor(browser, 'document.documentElement.dataset.ready === "true"', 'game loaded');
    assert.equal(await browser.eval('document.documentElement.dataset.theme'), theme);
  });

  await t.test('no sideways scrolling on a phone', async () => {
    await browser.open(appUrl('index'));
    await assertNoHorizontalScroll(browser, 375);
  });
});
