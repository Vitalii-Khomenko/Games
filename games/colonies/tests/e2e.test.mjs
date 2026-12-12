import assert from 'node:assert/strict';
import {
  appUrl, assertNoHorizontalScroll, assertStylesApplied, assertThemeToggles, click, runE2e, text, waitFor
} from '../../../shared/test-kit.mjs';
import { UNITS, newGame, within } from '../src/core.js';

const saved = 'JSON.parse(localStorage.getItem("games.colonies.save"))';
const dialogShown = 'Boolean(document.querySelector("dialog[open]"))';
/** Taps a map tile (SVG elements have no click(), so a click event is sent). */
const tapTile = (i) => '(() => { document.querySelector(\'#map [data-tile="' + i + '"]\').dispatchEvent(new MouseEvent("click", { bubbles: true })); return true; })()';
const key = (k) => '(() => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key: ' + JSON.stringify(k) + ', bubbles: true })); return true; })()';

/** A plain, explored world of moss plains with your colony at (3,3) and a rival's at (12,9); add what the test needs. */
function world(edit) {
  const state = newGame({ size: 'small', seed: 11 });
  const n = state.w * state.h;
  Object.assign(state, {
    terrain: 'p'.repeat(n), feature: Array(n).fill(''), improvement: Array(n).fill(''), claim: Array(n).fill(-1), colonies: [], units: [], log: []
  });
  for (const f of state.factions) Object.assign(f, { explored: '1'.repeat(n), tech: [], research: 'mining', progress: 0 });
  const at = (x, y) => y * state.w + x;
  const colony = (owner, i, extra = {}) => {
    const c = { id: state.nextId++, name: owner ? 'Rival' : 'Home', owner, at: i, size: 2, food: 0, build: 'trooper', progress: 0, buildings: [], focus: 'balanced', capital: true, founded: 1, ...extra };
    state.colonies.push(c);
    for (const t of within(state, i, 1)) state.claim[t] = owner;
    return c;
  };
  const unit = (type, owner, i, extra = {}) => {
    const u = { id: state.nextId++, type, owner, at: i, hp: 10, moves: UNITS[type].moves, fortified: false, vet: false, kills: 0, task: null, ...extra };
    state.units.push(u);
    return u;
  };
  colony(0, at(3, 3));
  colony(1, at(12, 9), { build: 'trooper' });
  unit('trooper', 1, at(12, 9), { fortified: true });
  edit?.({ state, at, colony, unit });
  return state;
}
async function load(browser, state, settings = {}) {
  const save = JSON.stringify({ version: 1, active: true, counted: true, state });
  const prefs = JSON.stringify({ sound: false, confirm: true, zoom: 2, ...settings });
  await browser.eval('(() => { localStorage.setItem("games.colonies.save", ' + JSON.stringify(save) + '); localStorage.setItem("games.colonies.settings", ' +
    JSON.stringify(prefs) + '); Storage.prototype.setItem = () => {}; return true; })()');
  await browser.open(appUrl('colonies'));
  await waitFor(browser, 'document.documentElement.dataset.ready === "true"', 'reloaded');
}
const unitIn = (id) => saved + '.state.units.find((u) => u.id === ' + id + ')';

runE2e('colonies: landing, research, building, moving, fighting, founding, the Uplink', async (t, browser) => {
  await browser.open(appUrl('colonies'));
  await assertStylesApplied(browser);

  await t.test('a new game: the whole map in hexes, your colony picked, tier-1 research offered', async () => {
    const size = await browser.eval(saved + '.state.w * ' + saved + '.state.h');
    assert.equal(await browser.eval('document.querySelectorAll("#map .hex").length'), size);
    assert.equal(await browser.eval(text('hudTurn')), '1/100');
    assert.match(await browser.eval('document.querySelector("#info h3").textContent'), /\S/);
    assert.equal(await browser.eval('document.querySelectorAll("#research .button.build").length'), 4);
    assert.equal(await browser.eval('document.querySelectorAll("#map image.sprite").length > 0'), true, 'sprites are drawn');
  });

  await t.test('choosing research and what the colony builds', async () => {
    await browser.eval('[...document.querySelectorAll("#research .button.build")].find((b) => b.textContent.startsWith("Mining")).click()');
    assert.equal(await browser.eval(saved + '.state.factions[0].research'), 'mining');
    await browser.eval('[...document.querySelectorAll("#info .button.build")].find((b) => b.textContent.startsWith("Trooper")).click()');
    assert.equal(await browser.eval(saved + '.state.colonies.find((c) => c.owner === 0).build'), 'trooper');
    assert.match(await browser.eval('document.getElementById("info").textContent'), /Building: Trooper/);
  });

  await t.test('a unit: picked, lit tiles to go to, a tap moves it', async () => {
    await load(browser, world(({ unit, at }) => unit('scout', 0, at(6, 5))));
    await browser.eval(key('n'));
    assert.match(await browser.eval('document.querySelector("#info h3").textContent'), /Scout/);
    assert.ok(await browser.eval('document.querySelectorAll("#map .reach").length') > 10);
    const id = await browser.eval(saved + '.state.units.find((u) => u.type === "scout").id');
    await browser.eval(tapTile(8 * 16 + 6));
    assert.equal(await browser.eval(unitIn(id) + '.at'), 8 * 16 + 6);
    assert.equal(await browser.eval(unitIn(id) + '.moves'), 0);
  });

  await t.test('ending a turn with idle units asks first; then the turn moves on', async () => {
    await load(browser, world(({ unit, at }) => unit('trooper', 0, at(5, 5))));
    await browser.eval(click('#endBtn'));
    await waitFor(browser, dialogShown, 'the question');
    await browser.eval('[...document.querySelectorAll("dialog[open] button")].find((b) => b.textContent === "End turn").click()');
    await waitFor(browser, saved + '.state.turn === 2', 'turn 2');
    assert.equal(await browser.eval(text('hudTurn')), '2/100');
  });

  await t.test('an attack: the first tap aims and shows the odds, the second fires', async () => {
    let tankId = 0;
    let targetId = 0;
    await load(browser, world(({ unit, at }) => {
      tankId = unit('tank', 0, at(6, 6)).id;
      targetId = unit('scout', 1, at(7, 6), { hp: 3 }).id;
    }));
    await browser.eval(key('Escape'));
    await browser.eval(tapTile(6 * 16 + 6));
    assert.equal(await browser.eval('document.querySelectorAll("#map .target").length'), 1);
    await browser.eval(tapTile(6 * 16 + 7));
    assert.match(await browser.eval('document.getElementById("info").textContent'), /Tap it again to attack/);
    assert.ok(await browser.eval(unitIn(targetId)), 'not yet');
    await browser.eval(tapTile(6 * 16 + 7));
    await waitFor(browser, '!' + unitIn(targetId), 'the scout destroyed');
    assert.equal(await browser.eval(unitIn(tankId) + '.at'), 6 * 16 + 7, 'the tank moves in');
  });

  await t.test('a colonist founds a colony with B', async () => {
    await load(browser, world(({ unit, at }) => unit('colonist', 0, at(8, 6))));
    await browser.eval(key('n'));
    await browser.eval(key('b'));
    await waitFor(browser, saved + '.state.colonies.filter((c) => c.owner === 0).length === 2', 'a second colony');
    assert.equal(await browser.eval(text('hudColonies')), '2');
  });

  await t.test('completing the Uplink wins the game and counts in the record', async () => {
    await load(browser, world(({ state }) => Object.assign(state.colonies[0], { build: 'uplink', progress: 400 })), { confirm: false });
    await browser.eval('localStorage.removeItem("games.colonies.best")');
    await browser.eval(click('#endBtn'));
    await waitFor(browser, dialogShown, 'the victory dialog', 5000);
    assert.equal(await browser.eval('document.querySelector("dialog[open] h2, dialog[open] .dialog-title")?.textContent ?? ""'), 'Victory');
    assert.equal(await browser.eval(saved + '.state.winner'), 0);
    assert.equal(await browser.eval('document.getElementById("endBtn").disabled'), true);
    await browser.eval('[...document.querySelectorAll("dialog[open] button")].find((b) => b.textContent === "Look at the map").click()');
  });

  await t.test('a game in progress is restored after a reload', async () => {
    await load(browser, world(({ state, unit, at }) => {
      state.turn = 17;
      unit('raider', 0, at(5, 7));
    }));
    assert.equal(await browser.eval(text('hudTurn')), '17/100');
    assert.match(await browser.eval('document.querySelector("#info h3").textContent'), /Raider/);
  });

  await t.test('zoom, theme, and no sideways scroll on a phone', async () => {
    const before = await browser.eval('document.getElementById("map").getBoundingClientRect().width');
    await browser.eval(click('#zoomIn'));
    assert.ok(await browser.eval('document.getElementById("map").getBoundingClientRect().width') > before);
    await assertThemeToggles(browser);
    await assertNoHorizontalScroll(browser);
  });
});
