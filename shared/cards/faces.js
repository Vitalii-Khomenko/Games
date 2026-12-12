// Cards kit, drawing part: a card as a <button> with corners, a suit pip or a court picture, and a back.
// Court pictures come from shared/cards/art (embedded by the build in GAME_ASSETS); without them J, Q, K show
// a framed letter. Styles are in shared/cards/cards.css.
import { RANKS, SUITS, cardName, isRed, rankOf, suitOf } from './cards.js';
import { createNode, createSvg } from '../game.js';

const SUIT_SHAPES = [
  [['path', { d: 'M50 6 C64 28 92 40 92 61 C92 75 82 83 70 83 C62 83 56 79 53 73 C54 83 58 90 66 96 H34 C42 90 46 83 47 73 C44 79 38 83 30 83 C18 83 8 75 8 61 C8 40 36 28 50 6 Z' }]],
  [['path', { d: 'M50 90 C22 66 6 50 6 31 C6 17 17 7 30 7 C40 7 47 13 50 21 C53 13 60 7 70 7 C83 7 94 17 94 31 C94 50 78 66 50 90 Z' }]],
  [['path', { d: 'M50 4 L86 50 L50 96 L14 50 Z' }]],
  [
    ['circle', { cx: 50, cy: 29, r: 19 }], ['circle', { cx: 28, cy: 60, r: 19 }], ['circle', { cx: 72, cy: 60, r: 19 }],
    ['path', { d: 'M45 50 H55 C55 74 59 86 67 95 H33 C41 86 45 74 45 50 Z' }]
  ]
];

/** A suit shape as an SVG (fill: currentColor). */
export function suitIcon(suit) {
  const svg = createSvg('svg', { viewBox: '0 0 100 100', 'aria-hidden': 'true', focusable: 'false' });
  for (const [tag, attrs] of SUIT_SHAPES[suit]) svg.append(createSvg(tag, attrs));
  return svg;
}

const CARD_ART = typeof GAME_ASSETS === 'object' ? GAME_ASSETS : {};
const COURT_NAMES = { 11: 'jack', 12: 'queen', 13: 'king' };

/**
 * A card button for a face (0–51). `id` goes to data-card (defaults to the face; games with two decks pass their
 * own id). Toggle the class "down" to show its back.
 */
export function makeCardElement(face, id = face) {
  const el = createNode('button', 'card' + (isRed(face) ? ' red' : ''));
  el.type = 'button';
  el.dataset.card = String(id);
  el.dataset.face = String(face);
  el.setAttribute('aria-label', cardName(face));
  const rank = RANKS[rankOf(face) - 1];
  for (const cls of ['corner', 'corner end']) {
    const corner = createNode('span', cls);
    corner.append(createNode('span', '', rank), suitIcon(suitOf(face)));
    el.append(corner);
  }
  const picture = CARD_ART[COURT_NAMES[rankOf(face)] + '-' + SUITS[suitOf(face)]];
  if (picture) {
    const img = createNode('img', 'art');
    img.src = picture;
    img.alt = '';
    img.draggable = false;
    el.classList.add('pictured');
    el.prepend(img);
  } else if (rankOf(face) > 10) {
    const court = createNode('span', 'face', rank);
    court.append(suitIcon(suitOf(face)));
    el.append(court);
  } else {
    const pip = createNode('span', 'pip');
    pip.append(suitIcon(suitOf(face)));
    el.append(pip);
  }
  return el;
}
