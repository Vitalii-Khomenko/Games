import assert from 'node:assert/strict';
import {
  appUrl, assertNoHorizontalScroll, assertStylesApplied, assertThemeToggles, click, runE2e, text, waitFor
} from '../../../shared/test-kit.mjs';

const saved = 'JSON.parse(localStorage.getItem("games.solitaire.save"))';
const dialogShown = 'Boolean(document.querySelector("dialog[open]"))';
const cardEl = (card) => '#table .card[data-card="' + card + '"]';
const up = (card) => '(() => { const el = document.querySelector(' + JSON.stringify(cardEl(card)) + '); const r = el.getBoundingClientRect(); ' +
  'for (const type of ["pointerdown", "pointerup"]) el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 7, clientX: r.left + 8, clientY: r.top + 8 })); return true; })()';
const c = (rank, suit) => suit * 13 + rank - 1;

/** A state with everything placed by hand; the rest of the deck goes in the stock. */
function table(parts) {
  const state = { draw: 1, stock: [], waste: [], foundations: [[], [], [], []], tableau: [[], [], [], [], [], [], []], hidden: [0, 0, 0, 0, 0, 0, 0], score: 0, moves: 3, passes: 0, ...parts };
  const used = new Set([...state.stock, ...state.waste, ...state.foundations.flat(), ...state.tableau.flat()]);
  for (let card = 0; card < 52; card += 1) if (!used.has(card)) state.stock.push(card);
  return state;
}
async function load(browser, state) {
  const save = JSON.stringify({ version: 1, active: true, seed: 1, state, hints: 0, elapsed: 60000, won: false });
  await browser.eval('(() => { localStorage.setItem("games.solitaire.save", ' + JSON.stringify(save) + '); Storage.prototype.setItem = () => {}; return true; })()');
  await browser.open(appUrl('solitaire'));
  await waitFor(browser, 'document.documentElement.dataset.ready === "true"', 'reloaded');
}

runE2e('solitaire: deal, draw, tap, drag, undo, hint, finish', async (t, browser) => {
  await browser.open(appUrl('solitaire'));
  await assertStylesApplied(browser);

  await t.test('a deal: 52 cards, 28 on the table, 7 face up', async () => {
    assert.equal(await browser.eval('document.querySelectorAll("#table .card").length'), 52);
    assert.equal(await browser.eval('document.querySelectorAll("#table .card:not(.down)").length'), 7);
    assert.equal(await browser.eval('document.querySelectorAll("#table .card svg").length') > 52, true, 'suits are drawn');
  });

  await t.test('a click on the stock turns a card to the waste, and undo takes it back', async () => {
    // A real press: pointer down and up on the stock's top card (it lies over the stock's spot).
    const top = await browser.eval(saved + '.state.stock.at(-1)');
    await browser.eval(up(top));
    assert.equal(await browser.eval(saved + '.state.waste.length'), 1);
    assert.equal(await browser.eval(saved + '.state.waste[0]'), top);
    await browser.eval(click('#undoBtn'));
    assert.equal(await browser.eval(saved + '.state.waste.length'), 0);
    // Keyboard: Enter on the stock (a click with no pointer) and D.
    await browser.eval(click(cardEl(top)));
    await browser.eval('(() => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "d", bubbles: true })); return true; })()');
    assert.equal(await browser.eval(saved + '.state.waste.length'), 2);
  });

  await t.test('with the stock used up, a click on its empty spot turns the waste over', async () => {
    const waste = Array.from({ length: 52 }, (_, card) => card).filter((card) => card !== c(10, 0));
    await load(browser, { draw: 1, stock: [], waste, foundations: [[], [], [], []], tableau: [[c(10, 0)], [], [], [], [], [], []], hidden: [0, 0, 0, 0, 0, 0, 0], score: 0, moves: 60, passes: 0 });
    const press = '(() => { const el = document.querySelector("#table .slot.stock"); const r = el.getBoundingClientRect(); ' +
      'for (const type of ["pointerdown", "pointerup"]) el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 5, clientX: r.left + 5, clientY: r.top + 5 })); return true; })()';
    await browser.eval(press);
    assert.equal(await browser.eval(saved + '.state.waste.length'), 0);
    assert.equal(await browser.eval(saved + '.state.stock.length'), 51);
  });

  await t.test('a tap sends a card where it fits; a card that fits nowhere shakes', async () => {
    await load(browser, table({ tableau: [[c(10, 0)], [c(9, 1)], [c(5, 3)], [], [], [], []] }));
    await browser.eval(up(c(9, 1)));
    assert.deepEqual(await browser.eval(saved + '.state.tableau[0]'), [c(10, 0), c(9, 1)]);
    await browser.eval(up(c(5, 3)));
    assert.equal(await browser.eval('document.getElementById("status").dataset.status'), 'warning');
    await browser.eval(click('#undoBtn'));
    assert.deepEqual(await browser.eval(saved + '.state.tableau[1]'), [c(9, 1)]);
  });

  await t.test('dragging a card onto a column', async () => {
    const drag = '(() => { const el = document.querySelector(' + JSON.stringify(cardEl(c(9, 1))) + '); const target = document.querySelector(' + JSON.stringify(cardEl(c(10, 0))) + ');' +
      ' const a = el.getBoundingClientRect(); const b = target.getBoundingClientRect();' +
      ' const fire = (type, x, y) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 9, clientX: x, clientY: y }));' +
      ' fire("pointerdown", a.left + 10, a.top + 10); fire("pointermove", a.left + 30, a.top + 30); fire("pointermove", b.left + 10, b.top + 40); fire("pointerup", b.left + 10, b.top + 40); return true; })()';
    await new Promise((resolve) => setTimeout(resolve, 600)); // the cards glide into place after a load
    await browser.eval(drag);
    assert.deepEqual(await browser.eval(saved + '.state.tableau[0]'), [c(10, 0), c(9, 1)]);
  });

  await t.test('a hint points at the ace', async () => {
    await load(browser, table({ tableau: [[c(7, 0)], [c(1, 2)], [], [], [], [], []] }));
    // Auto-play would send the ace home by itself: switch it off first.
    await browser.eval(click('#optAuto'));
    await browser.eval(click('#hintBtn'));
    assert.equal(await browser.eval('document.querySelector(' + JSON.stringify(cardEl(c(1, 2))) + ').classList.contains("hint")'), true);
    assert.match(await browser.eval(text('status')), /A of diamonds home/);
  });

  await t.test('help off: a tap picks a card up, a second tap puts it down, nothing moves by itself', async () => {
    await load(browser, table({ tableau: [[c(10, 0)], [c(9, 1)], [c(1, 2)], [], [], [], []] }));
    await browser.eval(click('#optAssist'));
    assert.equal(await browser.eval('document.getElementById("hintBtn").hidden && document.getElementById("finishBtn").hidden'), true, 'no Hint, no Finish');
    assert.equal(await browser.eval('document.getElementById("optAuto").disabled'), true);
    const picked = (card) => browser.eval('document.querySelector(' + JSON.stringify(cardEl(card)) + ').classList.contains("picked")');

    await browser.eval(up(c(9, 1)));
    assert.equal(await picked(c(9, 1)), true, 'the 9 is picked up');
    assert.deepEqual(await browser.eval(saved + '.state.tableau[1]'), [c(9, 1)], 'a tap alone moves nothing');
    await browser.eval(up(c(10, 0)));
    assert.deepEqual(await browser.eval(saved + '.state.tableau[0]'), [c(10, 0), c(9, 1)], 'the second tap puts it on the 10');
    assert.equal(await picked(c(9, 1)), false);
    assert.deepEqual(await browser.eval(saved + '.state.foundations[2]'), [], 'the ace does not go home by itself');

    // The ace to its empty foundation: pick it, then press the foundation's spot.
    await browser.eval(up(c(1, 2)));
    await browser.eval('(() => { const el = document.querySelector("#table .slot.pile[data-pile=foundation][data-index=\'2\']"); const r = el.getBoundingClientRect(); ' +
      'for (const type of ["pointerdown", "pointerup"]) el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 4, clientX: r.left + 5, clientY: r.top + 5 })); return true; })()');
    assert.deepEqual(await browser.eval(saved + '.state.foundations[2]'), [c(1, 2)]);

    // A wrong pile puts the card back with a warning; Esc puts a picked card back.
    await browser.eval(up(c(9, 1)));
    await browser.eval(up(c(9, 1)));
    assert.equal(await picked(c(9, 1)), false, 'a second tap on the same card puts it back');
    await browser.eval(up(c(9, 1)));
    await browser.eval('(() => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); return true; })()');
    assert.equal(await picked(c(9, 1)), false);
    assert.deepEqual(await browser.eval(saved + '.state.tableau[0]'), [c(10, 0), c(9, 1)]);

    await browser.eval(click('#optAssist'));
    assert.equal(await browser.eval('document.getElementById("hintBtn").hidden'), false, 'help is back');
  });

  await t.test('Finish plays the last cards home and wins', async () => {
    const tableau = [0, 1, 2, 3].map((s) => Array.from({ length: 13 }, (_, i) => c(13 - i, s)));
    await load(browser, { draw: 1, stock: [], waste: [], foundations: [[], [], [], []], tableau: [...tableau, [], [], []], hidden: [0, 0, 0, 0, 0, 0, 0], score: 40, moves: 90, passes: 0 });
    assert.equal(await browser.eval('document.getElementById("finishBtn").disabled'), false);
    await browser.eval(click('#finishBtn'));
    await waitFor(browser, dialogShown, 'the win dialog', 15000);
    assert.equal(await browser.eval(text('hudHome')), '52/52');
    await browser.eval(click('dialog[open] .dialog-actions .button.primary'));
    assert.equal(await browser.eval('document.querySelectorAll("#table .card:not(.down)").length'), 7, 'a new deal');
  });

  await t.test('Draw 3, theme, and no sideways scrolling on a phone', async () => {
    await browser.eval(click('#draws [data-value="3"]'));
    assert.equal(await browser.eval(saved + '.state.draw'), 3);
    await assertThemeToggles(browser);
    await assertNoHorizontalScroll(browser, 375);
  });
});
