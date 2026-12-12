import assert from 'node:assert/strict';
import {
  appUrl, assertNoHorizontalScroll, assertStylesApplied, assertThemeToggles, click, runE2e, text, waitFor
} from '../../../shared/test-kit.mjs';

const saved = 'JSON.parse(localStorage.getItem("games.durak.save"))';
const dialogShown = 'Boolean(document.querySelector("dialog[open]"))';
const cardEl = (face) => '#table .card[data-card="' + face + '"]';
const S = 0; const H = 1; const D = 2; const C = 3;
const c = (rank, suit) => suit * 13 + (rank === 14 ? 1 : rank) - 1;
const DECK = Array.from({ length: 52 }, (_, f) => f).filter((f) => f % 13 === 0 || f % 13 >= 5);

/** A position set by hand (two players unless more hands are given); the other cards are in the deck, a spade last. */
function position({ hands, table = [], attacker = 0, defender = 1, deck = null, transfer = false, ...rest }) {
  const used = new Set([...hands.flat(), ...table.flatMap((p) => (p.d === null ? [p.a] : [p.a, p.d]))]);
  const others = DECK.filter((f) => !used.has(f));
  const trumpCard = others.find((f) => Math.floor(f / 13) === S);
  const pile = deck ?? others.filter((f) => f !== trumpCard).concat(trumpCard);
  const discard = others.filter((f) => !pile.includes(f));
  return {
    players: hands.length, transfer, hands, deck: pile, trumpCard: pile.length ? pile[pile.length - 1] : trumpCard, trump: S, table, attacker, defender,
    taking: false, passed: Array(hands.length).fill(false), limit: Math.min(6, hands[defender].length + table.filter((p) => p.d === null).length),
    out: [], discard, known: hands.map(() => []), over: false, loser: null, bouts: 2, ...rest
  };
}
async function load(browser, state, settings = {}) {
  const save = JSON.stringify({ version: 1, active: true, level: 'normal', counted: true, state });
  const prefs = JSON.stringify({ fast: true, assist: true, sound: false, ...settings });
  await browser.eval('(() => { localStorage.setItem("games.durak.save", ' + JSON.stringify(save) + '); localStorage.setItem("games.durak.settings", ' +
    JSON.stringify(prefs) + '); Storage.prototype.setItem = () => {}; return true; })()');
  await browser.open(appUrl('durak'));
  await waitFor(browser, 'document.documentElement.dataset.ready === "true"', 'reloaded');
}
const onTable = (face) => browser => browser.eval(saved + '.state.table.some((p) => p.a === ' + face + ' || p.d === ' + face + ')');

runE2e('durak: attack, defend, take, transfer, help off, the end', async (t, browser) => {
  await browser.open(appUrl('durak'));
  await assertStylesApplied(browser);

  await t.test('a deal: 36 cards, your six face up, the trump card shown', async () => {
    assert.equal(await browser.eval('document.querySelectorAll("#table .card").length'), 36);
    assert.equal(await browser.eval(saved + '.state.hands[0].length'), 6);
    assert.equal(await browser.eval('document.querySelector("#table .card.trump-card:not(.down)") !== null'), true);
    assert.match(await browser.eval(text('hudTrump')), /^[♠♥♦♣]$/);
  });

  await t.test('your attack: a tap plays the card, the computer answers', async () => {
    await load(browser, position({ hands: [[c(7, H), c(12, D), c(13, C), c(8, D), c(9, C), c(10, H)], [c(9, H), c(6, C), c(11, D), c(6, D), c(7, D), c(8, C)]] }));
    assert.equal(await browser.eval(text('hudTurn')), 'Attack');
    await browser.eval(click(cardEl(c(7, H))));
    assert.equal(await onTable(c(7, H))(browser), true);
    // The computer beats the 7♥ with the 9♥ (its only answer) or takes; either way it is your move or a new round.
    await waitFor(browser, saved + '.state.table.every((p) => p.d !== null) || ' + saved + '.state.taking || ' + saved + '.state.table.length === 0', 'the answer', 5000);
  });

  await t.test('defending with help: a tap beats the only card it can', async () => {
    await load(browser, position({ hands: [[c(9, H), c(6, C), c(11, D), c(6, D), c(7, D), c(8, C)], [c(12, D), c(13, C), c(8, D), c(9, C), c(10, H)]], table: [{ a: c(7, H), d: null }], attacker: 1, defender: 0 }));
    assert.equal(await browser.eval(text('hudTurn')), 'Defend');
    assert.equal(await browser.eval('document.querySelector(' + JSON.stringify(cardEl(c(9, H))) + ').classList.contains("playable")'), true, 'the 9♥ is marked');
    assert.equal(await browser.eval('document.querySelector(' + JSON.stringify(cardEl(c(6, C))) + ').classList.contains("playable")'), false);
    await browser.eval(click(cardEl(c(6, C))));
    assert.equal(await browser.eval('document.getElementById("status").dataset.status'), 'warning', 'the 6♣ beats nothing');
    await browser.eval(click(cardEl(c(9, H))));
    assert.equal(await browser.eval(saved + '.state.table[0].d'), c(9, H));
  });

  await t.test('take: the cards come to your hand', async () => {
    await load(browser, position({ hands: [[c(6, C), c(11, D), c(6, D), c(7, D), c(8, C), c(10, C)], [c(12, D), c(13, C), c(8, D), c(9, C), c(10, H)]], table: [{ a: c(14, H), d: null }], attacker: 1, defender: 0 }));
    await browser.eval(click('#takeBtn'));
    await waitFor(browser, saved + '.state.table.length === 0', 'the round ends', 5000);
    assert.equal(await browser.eval(saved + '.state.hands[0].includes(' + c(14, H) + ')'), true);
    assert.equal(await browser.eval(saved + '.state.attacker'), 1, 'you lose your turn to attack');
  });

  await t.test('help off: pick a card, then tap the card it beats', async () => {
    await load(browser, position({ hands: [[c(10, H), c(6, C), c(11, D), c(6, D), c(7, D), c(8, C)], [c(12, D), c(13, C), c(8, D), c(9, C), c(10, C)]], table: [{ a: c(7, H), d: null }], attacker: 1, defender: 0 }), { assist: false });
    assert.equal(await browser.eval('document.querySelectorAll("#table .card.playable").length'), 0, 'nothing is marked');
    await browser.eval(click(cardEl(c(10, H))));
    assert.equal(await browser.eval(saved + '.state.table[0].d'), null, 'a tap only picks it up');
    assert.equal(await browser.eval('document.querySelector(' + JSON.stringify(cardEl(c(7, H))) + ').classList.contains("beatable")'), true);
    await browser.eval(click(cardEl(c(7, H))));
    assert.equal(await browser.eval(saved + '.state.table[0].d'), c(10, H));
  });

  await t.test('transfer game: a card of the same rank passes the attack on', async () => {
    const hands = [[c(7, C), c(6, C), c(11, D), c(6, D), c(9, D), c(8, C)], [c(12, D), c(13, C), c(8, D), c(9, C), c(10, C)], [c(12, H), c(13, H), c(8, H), c(9, H), c(10, D), c(14, C)]];
    await load(browser, position({ hands, table: [{ a: c(7, H), d: null }], attacker: 2, defender: 0, transfer: true }));
    assert.equal(await browser.eval('document.getElementById("transferBtn").hidden'), false);
    await browser.eval(click(cardEl(c(7, C))));
    assert.equal(await browser.eval(saved + '.state.defender'), 1, 'Ivan defends now');
    assert.equal(await browser.eval(saved + '.state.attacker'), 0);
  });

  await t.test('the end: out of cards with the deck gone, you are safe', async () => {
    await load(browser, position({ hands: [[c(10, H)], [c(6, H), c(7, C)]], deck: [] }));
    await browser.eval(click(cardEl(c(10, H))));
    await waitFor(browser, dialogShown, 'the end dialog', 6000);
    assert.equal(await browser.eval('document.querySelector("dialog[open] h2")?.textContent ?? ""'), 'You won');
    assert.equal(await browser.eval('document.querySelector("#table .seat.fool")?.textContent.includes("Ivan")'), true);
    await browser.eval(click('dialog[open] .dialog-actions .button.primary'));
    assert.equal(await browser.eval(saved + '.state.hands[0].length'), 6, 'a new deal');
  });

  await t.test('theme, and no sideways scrolling on a phone', async () => {
    await assertThemeToggles(browser);
    await assertNoHorizontalScroll(browser, 375);
  });
});
