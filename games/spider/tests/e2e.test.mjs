import assert from 'node:assert/strict';
import {
  appUrl, assertNoHorizontalScroll, assertStylesApplied, assertThemeToggles, click, runE2e, text, waitFor
} from '../../../shared/test-kit.mjs';

const saved = 'JSON.parse(localStorage.getItem("games.spider.save"))';
const dialogShown = 'Boolean(document.querySelector("dialog[open]"))';
const cardEl = (id) => '#table .card[data-card="' + id + '"]';
const press = (selector) => '(() => { const el = document.querySelector(' + JSON.stringify(selector) + '); const r = el.getBoundingClientRect(); ' +
  'for (const type of ["pointerdown", "pointerup"]) el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 7, clientX: r.left + 6, clientY: r.top + 6 })); return true; })()';
const up = (id) => press(cardEl(id));
const id = (rank, copy = 0) => copy * 13 + rank - 1; // one suit: every copy is spades

/** A table set by hand (one suit): the columns given, whole deals of the rest in the stock, the remainder under column 1. */
function table(tableau, { hidden = [], done = [] } = {}) {
  const cols = [...tableau, ...Array(10 - tableau.length).fill([])].map((t) => t.slice());
  const hide = Array.from({ length: 10 }, (_, i) => hidden[i] ?? 0);
  const used = new Set([...cols.flat(), ...done.flat()]);
  const rest = Array.from({ length: 104 }, (_, i) => i).filter((i) => !used.has(i));
  const deals = Math.floor(rest.length / 10);
  const left = rest.slice(deals * 10);
  cols[0].unshift(...left);
  hide[0] += left.length;
  return { suits: 1, stock: rest.slice(0, deals * 10), tableau: cols, hidden: hide, done, score: 500, moves: 3 };
}
async function load(browser, state) {
  const save = JSON.stringify({ version: 1, active: true, seed: 1, state, hints: 0, elapsed: 60000, won: false });
  await browser.eval('(() => { localStorage.setItem("games.spider.save", ' + JSON.stringify(save) + '); Storage.prototype.setItem = () => {}; return true; })()');
  await browser.open(appUrl('spider'));
  await waitFor(browser, 'document.documentElement.dataset.ready === "true"', 'reloaded');
}

runE2e('spider: deal, tap, drag, runs, undo, hint, help off, a win', async (t, browser) => {
  await browser.open(appUrl('spider'));
  await assertStylesApplied(browser);

  await t.test('a game: 104 cards, ten face up, five deals in the stock', async () => {
    assert.equal(await browser.eval('document.querySelectorAll("#table .card").length'), 104);
    assert.equal(await browser.eval('document.querySelectorAll("#table .card:not(.down)").length'), 10);
    assert.equal(await browser.eval(text('dealBtn')), 'Deal (5)');
  });

  await t.test('a click on the stock deals a row, and undo takes it back', async () => {
    const top = await browser.eval(saved + '.state.stock.at(-1)');
    await browser.eval(up(top));
    assert.equal(await browser.eval(saved + '.state.stock.length'), 40);
    assert.equal(await browser.eval('document.querySelectorAll("#table .card:not(.down)").length'), 20);
    await browser.eval(click('#undoBtn'));
    assert.equal(await browser.eval(saved + '.state.stock.length'), 50);
    await browser.eval('(() => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "d", bubbles: true })); return true; })()');
    assert.equal(await browser.eval(saved + '.state.stock.length'), 40, 'D deals too');
  });

  await t.test('suits: two suits deal spades and hearts', async () => {
    await browser.eval(click('#suits [data-value="2"]'));
    await waitFor(browser, dialogShown, 'the new-game question');
    await browser.eval(click('dialog[open] .dialog-actions .button.primary'));
    assert.equal(await browser.eval(saved + '.state.suits'), 2);
    assert.equal(await browser.eval('document.querySelectorAll("#table .card.red").length'), 52, 'hearts are red');
  });

  await t.test('a tap moves a run; an empty column blocks the deal; a card turns over', async () => {
    await load(browser, table([[id(13, 5), id(9, 0)], [id(10, 0)], [id(7, 1), id(6, 1)], [id(8, 2)], [id(4, 3)], [id(12, 1)], [id(11, 4)], [id(3, 5)], [id(13, 4)], [id(2, 6)]], { hidden: [1] }));
    const hiddenBefore = await browser.eval(saved + '.state.hidden[0]');
    await browser.eval(up(id(9, 0)));
    assert.deepEqual(await browser.eval(saved + '.state.tableau[1]'), [id(10, 0), id(9, 0)]);
    assert.equal(await browser.eval(saved + '.state.hidden[0]'), hiddenBefore - 1, 'the card under it turned over');
    await browser.eval(up(id(7, 1)));
    assert.deepEqual(await browser.eval(saved + '.state.tableau[3]'), [id(8, 2), id(7, 1), id(6, 1)], 'the whole run moved onto the 8');
    // Column 3 is empty now: dealing is refused.
    await browser.eval(click('#dealBtn'));
    assert.equal(await browser.eval('document.getElementById("status").dataset.status'), 'warning');
    assert.match(await browser.eval(text('status')), /Every column needs a card/);
  });

  await t.test('dragging a run onto a column', async () => {
    await new Promise((resolve) => setTimeout(resolve, 500)); // the cards glide into place
    const drag = '(() => { const el = document.querySelector(' + JSON.stringify(cardEl(id(11, 4))) + '); const target = document.querySelector(' + JSON.stringify(cardEl(id(12, 1))) + ');' +
      ' const a = el.getBoundingClientRect(); const b = target.getBoundingClientRect();' +
      ' const fire = (type, x, y) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 9, clientX: x, clientY: y }));' +
      ' fire("pointerdown", a.left + 6, a.top + 6); fire("pointermove", a.left + 26, a.top + 26); fire("pointermove", b.left + 6, b.top + 30); fire("pointerup", b.left + 6, b.top + 30); return true; })()';
    await browser.eval(drag);
    assert.deepEqual(await browser.eval(saved + '.state.tableau[5]'), [id(12, 1), id(11, 4)]);
  });

  await t.test('a hint marks a move', async () => {
    await browser.eval(click('#hintBtn'));
    assert.ok(await browser.eval('document.querySelectorAll("#table .card.hint").length') > 0);
    assert.match(await browser.eval(text('status')), /^Hint: move the |deal a new row/);
  });

  await t.test('help off: a tap picks a run up, a second tap puts it down', async () => {
    await load(browser, table([[id(13, 5), id(9, 0)], [id(10, 0)], [id(7, 1)], [id(8, 2)], [id(4, 3)], [id(12, 1)], [id(11, 4)], [id(3, 5)], [id(13, 4)], [id(2, 6)]]));
    await browser.eval(click('#optAssist'));
    assert.equal(await browser.eval('document.getElementById("hintBtn").hidden'), true);
    await browser.eval(up(id(7, 1)));
    assert.equal(await browser.eval('document.querySelector(' + JSON.stringify(cardEl(id(7, 1))) + ').classList.contains("picked")'), true);
    assert.deepEqual(await browser.eval(saved + '.state.tableau[2]'), [id(7, 1)], 'a tap alone moves nothing');
    await browser.eval(up(id(8, 2)));
    assert.deepEqual(await browser.eval(saved + '.state.tableau[3]'), [id(8, 2), id(7, 1)]);
    // Into the empty column by its slot.
    await browser.eval(up(id(4, 3)));
    await browser.eval(press('#table .slot.pile[data-index="2"]'));
    assert.deepEqual(await browser.eval(saved + '.state.tableau[2]'), [id(4, 3)]);
    await browser.eval(click('#optAssist'));
  });

  await t.test('the eighth run leaves the table and the game is won', async () => {
    const runOf = (copy) => Array.from({ length: 13 }, (_, i) => id(13 - i, copy));
    const done = [0, 1, 2, 3, 4, 5, 6].map(runOf);
    const last = runOf(7);
    const state = { suits: 1, stock: [], tableau: [last.slice(0, 12), [last[12]], [], [], [], [], [], [], [], []], hidden: Array(10).fill(0), done, score: 1100, moves: 300 };
    await load(browser, state);
    await browser.eval(up(last[12]));
    await waitFor(browser, dialogShown, 'the win dialog');
    assert.equal(await browser.eval(text('hudRuns')), '8/8');
    await browser.eval(click('dialog[open] .dialog-actions .button.primary'));
    assert.equal(await browser.eval(text('hudRuns')), '0/8', 'a new game');
  });

  await t.test('theme, and no sideways scrolling on a phone', async () => {
    await assertThemeToggles(browser);
    await assertNoHorizontalScroll(browser, 375);
  });
});
