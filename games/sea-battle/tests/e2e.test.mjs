import assert from 'node:assert/strict';
import { CELLS, shipCells } from '../src/core.js';
import {
  appUrl, assertNoHorizontalScroll, assertStylesApplied, assertThemeToggles, click, runE2e, text, waitFor
} from '../../../shared/test-kit.mjs';

const saved = 'JSON.parse(localStorage.getItem("games.sea-battle.save"))';
const own = (index) => '#ownBoard [data-index="' + index + '"]';
const enemy = (index) => '#enemyBoard [data-index="' + index + '"]';

runE2e('sea-battle: place the fleet, fire, enemy turn, restore, win', async (t, browser) => {
  await browser.open(appUrl('sea-battle'));
  await assertStylesApplied(browser);
  await waitFor(browser, 'document.querySelectorAll("#ownBoard .cell").length === 100', 'own grid built');

  await t.test('placing: a ship goes down, touching is refused, a tap picks it up again', async () => {
    assert.equal(await browser.eval('document.getElementById("enemySea").hidden'), true, 'enemy grid hidden while placing');
    assert.equal(await browser.eval('document.getElementById("battleBtn").disabled'), true);
    await browser.eval(click(own(0))); // the 4-cell ship along A1–D1
    assert.equal(await browser.eval(saved + '.fleet.length'), 1);
    assert.equal(await browser.eval('document.querySelectorAll("#ownBoard .cell.ship").length'), 4);
    await browser.eval(click(own(14))); // E2 touches D1 at a corner
    assert.equal(await browser.eval(saved + '.fleet.length'), 1, 'touching ship refused');
    assert.equal(await browser.eval('document.getElementById("status").dataset.status'), 'warning');
    await browser.eval(click(own(2)));
    assert.equal(await browser.eval(saved + '.fleet.length'), 0, 'picked up');
  });

  await t.test('Random places all ten ships and Battle starts the game', async () => {
    await browser.eval(click('#randomBtn'));
    assert.equal(await browser.eval(saved + '.fleet.length'), 10);
    assert.equal(await browser.eval('document.querySelectorAll("#ownBoard .cell.ship").length'), 20);
    await browser.eval(click('#battleBtn'));
    await waitFor(browser, '!document.getElementById("enemySea").hidden', 'enemy grid shown');
    assert.equal(await browser.eval(saved + '.phase'), 'battle');
    assert.equal(await browser.eval(saved + '.active'), true);
    assert.equal(await browser.eval(text('hudTurn')), 'You');
  });

  const enemyShips = await browser.eval(saved + '.enemy.ships');
  const shipCellList = enemyShips.flatMap(shipCells);

  await t.test('a miss passes the turn; the computer fires and hands it back', async () => {
    const water = [...Array(CELLS).keys()].find((index) => !shipCellList.includes(index));
    await browser.eval(click(enemy(water)));
    assert.equal(await browser.eval(saved + '.enemy.shots[' + water + ']'), 1, 'miss recorded');
    await waitFor(browser, saved + '.aiShots >= 1 && document.getElementById("hudTurn").textContent === "You"', 'enemy turn over', 30000);
    assert.ok(await browser.eval('document.querySelectorAll("#ownBoard .mk.on").length') >= 1, 'enemy shot shown on your grid');
  });

  await t.test('firing at the same cell again is refused', async () => {
    const before = await browser.eval(saved + '.aiShots');
    const water = [...Array(CELLS).keys()].find((index) => !shipCellList.includes(index));
    await browser.eval(click(enemy(water)));
    assert.equal(await browser.eval('document.getElementById("status").dataset.status'), 'warning');
    assert.equal(await browser.eval(text('hudTurn')), 'You');
    assert.equal(await browser.eval(saved + '.aiShots'), before);
  });

  await t.test('the battle survives a reload', async () => {
    await browser.open(appUrl('sea-battle'));
    await waitFor(browser, 'document.documentElement.dataset.ready === "true"', 'reloaded');
    assert.equal(await browser.eval(saved + '.phase'), 'battle');
    assert.equal(await browser.eval('document.getElementById("enemySea").hidden'), false);
    await waitFor(browser, 'document.getElementById("hudTurn").textContent === "You"', 'player turn after reload', 30000);
  });

  await t.test('sinking every enemy ship wins', async () => {
    for (const index of shipCellList) await browser.eval(click(enemy(index)));
    await waitFor(browser, 'Boolean(document.querySelector("dialog[open]"))', 'victory dialog');
    assert.equal(await browser.eval(saved + '.phase'), 'over');
    assert.equal(await browser.eval(saved + '.active'), false);
    assert.equal(await browser.eval('JSON.parse(localStorage.getItem("games.sea-battle.best")).wins'), 1);
    assert.equal(await browser.eval(text('hudTurn')), 'Won');
    assert.equal(await browser.eval('document.querySelectorAll("#enemyBoard .cell.sunk").length'), 20);
    await browser.eval(click('dialog[open] .dialog-actions .button.primary'));
    await waitFor(browser, saved + '.phase === "setup"', 'back to placing');
    assert.equal(await browser.eval(saved + '.fleet.length'), 10, 'the last layout is kept');
  });

  await t.test('theme, and no sideways scrolling on a phone', async () => {
    await assertThemeToggles(browser);
    await browser.eval(click('#battleBtn'));
    await assertNoHorizontalScroll(browser, 375);
  });
});
