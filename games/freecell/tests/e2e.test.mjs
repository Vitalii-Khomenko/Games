import assert from 'node:assert/strict';
import {
  appUrl, assertNoHorizontalScroll, assertStylesApplied, assertThemeToggles, click, runE2e, text, waitFor
} from '../../../shared/test-kit.mjs';

const saved = 'JSON.parse(localStorage.getItem("games.freecell.save"))';
const dialogShown = 'Boolean(document.querySelector("dialog[open]"))';
const cardEl = (card) => '#table .card[data-card="' + card + '"]';
const press = (selector) => '(() => { const el = document.querySelector(' + JSON.stringify(selector) + '); const r = el.getBoundingClientRect(); ' +
  'for (const type of ["pointerdown", "pointerup"]) el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 7, clientX: r.left + 8, clientY: r.top + 8 })); return true; })()';
const up = (card) => press(cardEl(card));
const c = (rank, suit) => suit * 13 + rank - 1;

/** A table set by hand; every other card goes under column 8. */
function table({ cells = [null, null, null, null], tableau = [] }) {
  const cols = [...tableau, ...Array(8 - tableau.length).fill([])].map((t) => t.slice());
  const used = new Set([...cells.filter((x) => x !== null), ...tableau.flat()]);
  for (let face = 51; face >= 0; face -= 1) if (!used.has(face)) cols[7].unshift(face);
  return { deal: 5, cells, foundations: [[], [], [], []], tableau: cols, moves: 3 };
}
async function load(browser, state) {
  const save = JSON.stringify({ version: 1, active: true, state, hints: 0, elapsed: 60000, won: false });
  await browser.eval('(() => { localStorage.setItem("games.freecell.save", ' + JSON.stringify(save) + '); Storage.prototype.setItem = () => {}; return true; })()');
  await browser.open(appUrl('freecell'));
  await waitFor(browser, 'document.documentElement.dataset.ready === "true"', 'reloaded');
}

runE2e('freecell: deals, taps, cells, drag, undo, hint, help off, a win', async (t, browser) => {
  await browser.open(appUrl('freecell'));
  await assertStylesApplied(browser);

  await t.test('a deal: 52 cards face up in eight columns', async () => {
    assert.equal(await browser.eval('document.querySelectorAll("#table .card").length'), 52);
    assert.equal(await browser.eval('document.querySelectorAll("#table .card.down").length'), 0);
    assert.equal(await browser.eval(saved + '.state.tableau.length'), 8);
    assert.match(await browser.eval(text('hudDeal')), /^#\d+$/);
  });

  await t.test('a deal by number: #1 is the classic deal', async () => {
    await browser.eval('(() => { const input = document.getElementById("dealInput"); input.value = "1"; document.getElementById("dealForm").requestSubmit(); return true; })()');
    assert.equal(await browser.eval(text('hudDeal')), '#1');
    // J♦ 2♦ 9♥ J♣ 5♦ 7♥ 7♣ 5♥ head the eight columns.
    assert.deepEqual(await browser.eval(saved + '.state.tableau.map((t) => t[0])'), [c(11, 2), c(2, 2), c(9, 1), c(11, 3), c(5, 2), c(7, 1), c(7, 3), c(5, 1)]);
    // The browser itself refuses 0 (min="1"); the game checks too, for a submit that skips the browser's check.
    await browser.eval('(() => { document.getElementById("dealInput").value = "0"; document.getElementById("dealForm").dispatchEvent(new Event("submit", { cancelable: true })); return true; })()');
    assert.equal(await browser.eval('document.getElementById("dealInput").getAttribute("aria-invalid")'), 'true');
    assert.equal(await browser.eval(text('hudDeal')), '#1', 'a bad number changes nothing');
  });

  await t.test('a hint marks a move that keeps the deal winnable', async () => {
    await browser.eval(click('#hintBtn'));
    await waitFor(browser, 'document.querySelectorAll("#table .card.hint").length > 0', 'a hinted card', 10000);
    assert.match(await browser.eval(text('status')), /^Hint: .*can still be won/);
  });

  await t.test('a tap sends a card onto a column, else to a free cell; undo takes it back', async () => {
    await load(browser, table({ tableau: [[c(10, 0)], [c(9, 1)], [c(13, 2), c(5, 3)], [c(6, 3)], [c(8, 3)], [c(12, 3)], [c(13, 3)]] }));
    await browser.eval(up(c(9, 1)));
    assert.deepEqual(await browser.eval(saved + '.state.tableau[0]'), [c(10, 0), c(9, 1)]);
    assert.deepEqual(await browser.eval(saved + '.state.tableau[1]'), [], 'column 2 is empty now');
    await browser.eval(up(c(5, 3)));
    assert.deepEqual(await browser.eval(saved + '.state.tableau[1]'), [c(5, 3)], 'into the empty column first');
    await browser.eval(up(c(6, 3)));
    assert.equal(await browser.eval(saved + '.state.cells[0]'), c(6, 3), 'no column takes it: a free cell');
    await browser.eval(click('#undoBtn'));
    assert.equal(await browser.eval(saved + '.state.cells[0]'), null);
  });

  await t.test('dragging a card to a free cell', async () => {
    await new Promise((resolve) => setTimeout(resolve, 500)); // the cards glide into place
    const drag = '(() => { const el = document.querySelector(' + JSON.stringify(cardEl(c(8, 3))) + '); const target = document.querySelector("#table .slot.cell[data-index=\'2\']");' +
      ' const a = el.getBoundingClientRect(); const b = target.getBoundingClientRect();' +
      ' const fire = (type, x, y) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 9, clientX: x, clientY: y }));' +
      ' fire("pointerdown", a.left + 10, a.top + 10); fire("pointermove", a.left + 30, a.top + 30); fire("pointermove", b.left + 10, b.top + 20); fire("pointerup", b.left + 10, b.top + 20); return true; })()';
    await browser.eval(drag);
    assert.equal(await browser.eval(saved + '.state.cells[2]'), c(8, 3));
  });

  await t.test('help off: a tap picks a card up, a second tap puts it down', async () => {
    await load(browser, table({ tableau: [[c(10, 0)], [c(9, 1)], [c(1, 2)], [c(5, 3)], [c(6, 3)], [c(8, 3)], [c(12, 3)]] }));
    await browser.eval(click('#optAssist'));
    assert.equal(await browser.eval('document.getElementById("hintBtn").hidden'), true);
    const picked = (card) => browser.eval('document.querySelector(' + JSON.stringify(cardEl(card)) + ').classList.contains("picked")');
    await browser.eval(up(c(9, 1)));
    assert.equal(await picked(c(9, 1)), true);
    await browser.eval(up(c(10, 0)));
    assert.deepEqual(await browser.eval(saved + '.state.tableau[0]'), [c(10, 0), c(9, 1)]);
    assert.deepEqual(await browser.eval(saved + '.state.foundations[2]'), [], 'the ace stays: nothing moves by itself');
    await browser.eval(up(c(5, 3)));
    await browser.eval(press('#table .slot.cell[data-index="3"]'));
    assert.equal(await browser.eval(saved + '.state.cells[3]'), c(5, 3), 'into the cell pressed');
    await browser.eval(up(c(1, 2)));
    await browser.eval(press('#table .slot.pile[data-pile="foundation"][data-index="0"]'));
    assert.deepEqual(await browser.eval(saved + '.state.foundations[2]'), [c(1, 2)], 'a drop on the foundations goes to its own suit');
    await browser.eval(click('#optAssist'));
  });

  await t.test('the last cards go home by themselves and the deal is won', async () => {
    const tableau = [0, 1, 2, 3].map((s) => Array.from({ length: 13 }, (_, i) => c(13 - i, s)));
    await load(browser, { deal: 77, cells: [null, null, null, null], foundations: [[], [], [], []], tableau: [...tableau, [], [], [], []], moves: 80 });
    await browser.eval(up(c(1, 0)));
    await waitFor(browser, dialogShown, 'the win dialog', 20000);
    assert.equal(await browser.eval(text('hudHome')), '52/52');
    await browser.eval(click('dialog[open] .dialog-actions .button.primary'));
    assert.equal(await browser.eval(text('hudHome')), '0/52', 'a new deal');
  });

  await t.test('theme, and no sideways scrolling on a phone', async () => {
    await assertThemeToggles(browser);
    await assertNoHorizontalScroll(browser, 375);
  });
});
