// Cards kit, pure part (no DOM): what a card is. Games that list "cards" in game.json "kits" get this file,
// shared/cards/faces.js (drawing) and shared/cards/cards.css; their core.js imports these helpers from here.
//
// A card face is a number 0–51: suit = floor(face / 13) (0 spades, 1 hearts, 2 diamonds, 3 clubs),
// rank = face % 13 + 1 (1 ace … 11 jack, 12 queen, 13 king).
export const SUITS = ['spades', 'hearts', 'diamonds', 'clubs'];
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
export const RANK_NAMES = ['ace', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'jack', 'queen', 'king'];
export const suitOf = (face) => Math.floor(face / 13);
export const rankOf = (face) => (face % 13) + 1;
export const faceOf = (suit, rank) => suit * 13 + rank - 1;
export const isRed = (face) => suitOf(face) === 1 || suitOf(face) === 2;
export const cardName = (face) => RANKS[rankOf(face) - 1] + ' of ' + SUITS[suitOf(face)];

/** Fisher–Yates with a seeded generator (rng() in [0, 1)); returns the same array. */
export function shuffleDeck(deck, rng) {
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}
