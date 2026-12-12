// Mahjong solitaire rules: the tile set, the layouts, a deal that can always be cleared, free tiles, pairs,
// the holding tray, hints and shuffles. No DOM here.
import { createRng, shuffle } from '../../../shared/kit.js';

/* ---------- tiles ---------- */

/**
 * The 42 faces, by index: dots 1–9 (0–8), bamboo 1–9 (9–17), characters 1–9 (18–26), winds (27–30),
 * dragons (31–33), flowers (34–37), seasons (38–41). The name is the picture's file name in assets/.
 */
export const FACES = [
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => 'dots-' + n),
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => 'bamboo-' + n),
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => 'characters-' + n),
  'wind-east', 'wind-south', 'wind-west', 'wind-north',
  'dragon-red', 'dragon-green', 'dragon-white',
  'flower-plum', 'flower-orchid', 'flower-chrysanthemum', 'flower-bamboo',
  'season-spring', 'season-summer', 'season-autumn', 'season-winter'
];
export const FLOWER = 34;
export const SEASON = 38;

/** Tiles that pair: the same face, or any two flowers, or any two seasons. */
export const matchKey = (face) => (face < FLOWER ? face : face < SEASON ? FLOWER : SEASON);
export const canPair = (a, b) => a >= 0 && b >= 0 && matchKey(a) === matchKey(b);

/** A short label for a face (corner marks, text fallback, messages). */
export function faceLabel(face) {
  const name = FACES[face];
  if (!name) return '';
  if (face < 27) return String((face % 9) + 1);
  if (face < 31) return 'ESWN'[face - 27];
  if (face < 34) return 'RGW'[face - 31];
  return face < SEASON ? 'F' : 'S';
}

/** A readable name: "3 of dots", "east wind", "red dragon", "plum flower", "spring". */
export function faceName(face) {
  const name = FACES[face];
  if (!name) return 'tile';
  const [group, part] = name.split('-');
  if (face < 27) return part + ' of ' + group;
  if (group === 'wind') return part + ' wind';
  if (group === 'dragon') return part + ' dragon';
  return group === 'flower' ? part + ' flower' : part;
}

/** Every tile of a full set as pairs that clear each other: 34 kinds × 2 pairs, 2 flower pairs, 2 season pairs. */
function allPairs(rng) {
  const pairs = [];
  for (let face = 0; face < FLOWER; face += 1) pairs.push([face, face], [face, face]);
  for (const base of [FLOWER, SEASON]) {
    const four = shuffle([base, base + 1, base + 2, base + 3], rng);
    pairs.push([four[0], four[1]], [four[2], four[3]]);
  }
  return pairs;
}

/* ---------- layouts ---------- */

// A layout is a list of [x, y, z] positions in half-tile steps: a tile covers x..x+1, y..y+1 on its layer, so
// [2, 0, 0] is the tile right of [0, 0, 0] and [1, 1, 1] sits on top of four tiles at once. They are written as
// layers of rows ('#' is a tile) with an offset in tiles, which can be a half; `layouts.test` checks the counts.
const layer = (z, rows, ox = 0, oy = 0) => rows.flatMap((row, y) =>
  [...row].flatMap((ch, x) => (ch === '#' ? [[(x + ox) * 2, (y + oy) * 2, z]] : [])));

/** The campaign, from a flat block to the turtle. */
export const LAYOUTS = [
  {
    id: 'first-steps', name: 'First steps',
    tiles: layer(0, ['######', '######', '######', '######'])
  },
  {
    id: 'two-floors', name: 'Two floors',
    tiles: [...layer(0, ['######', '######', '######', '######']), ...layer(1, ['####', '####'], 1, 1)]
  },
  {
    id: 'pyramid', name: 'Pyramid',
    tiles: [
      ...layer(0, ['######', '######', '######', '######', '######', '######']),
      ...layer(1, ['####', '####', '####', '####'], 1, 1),
      ...layer(2, ['##', '##'], 2, 2)
    ]
  },
  {
    id: 'twin-towers', name: 'Twin towers',
    tiles: [
      ...layer(0, ['###..###', '###..###', '########', '###..###', '###..###']),
      ...layer(1, ['##', '##', '##', '##'], 0.5, 0.5), ...layer(1, ['##', '##', '##', '##'], 5.5, 0.5),
      ...layer(2, ['#', '#'], 1, 1.5), ...layer(2, ['#', '#'], 6, 1.5)
    ]
  },
  {
    id: 'fortress', name: 'Fortress',
    tiles: [
      ...layer(0, ['##.##.##', '########', '##....##', '##....##', '########', '##.##.##']),
      ...layer(1, ['##....##', '##....##', '........', '........', '##....##', '##....##']),
      ...layer(2, ['#'], 0.5, 0.5), ...layer(2, ['#'], 6.5, 0.5),
      ...layer(2, ['#'], 0.5, 4.5), ...layer(2, ['#'], 6.5, 4.5)
    ]
  },
  {
    id: 'cross', name: 'Cross',
    tiles: [
      ...layer(0, ['..####..', '..####..', '########', '########', '########', '########', '..####..', '..####..']),
      ...layer(1, ['####', '####', '####', '####'], 2, 2),
      ...layer(2, ['##', '##'], 3, 3)
    ]
  },
  {
    id: 'diamond', name: 'Diamond',
    tiles: [
      ...layer(0, ['....##....', '...####...', '..######..', '.########.', '##########', '.########.', '..######..', '...####...', '....##....']),
      ...layer(1, ['..##..', '.####.', '######', '.####.', '..##..'], 2, 2),
      ...layer(2, ['##', '##'], 4, 3.5)
    ]
  },
  {
    id: 'pagoda', name: 'Pagoda',
    tiles: [
      ...layer(0, ['..##..', '.####.', '######', '.####.', '######', '.####.', '######', '######', '.####.', '######']),
      ...layer(1, ['.##.', '####', '.##.', '####', '.##.', '####', '####', '.##.'], 1, 1),
      ...layer(2, ['##', '##', '##', '##', '##', '##'], 2, 2),
      ...layer(3, ['#', '#', '#', '#'], 2.5, 3.5)
    ]
  },
  {
    id: 'gate', name: 'Gate',
    tiles: [
      ...layer(0, ['##########', '##########', '##########', '##########', '##########', '##########']),
      ...layer(1, ['##', '##', '##', '##', '##'], 0.5, 0.5), ...layer(1, ['##', '##', '##', '##', '##'], 7.5, 0.5),
      ...layer(2, ['#', '#', '#', '#'], 1, 1), ...layer(2, ['#', '#', '#', '#'], 8, 1)
    ]
  },
  {
    id: 'turtle', name: 'Turtle',
    tiles: [
      ...layer(0, [
        '.############.',
        '...########...',
        '..##########..',
        '.############.',
        '.############.',
        '..##########..',
        '...########...',
        '.############.'
      ]),
      [0, 7, 0], [26, 7, 0], [28, 7, 0],
      ...layer(1, ['######', '######', '######', '######', '######', '######'], 4, 1),
      ...layer(2, ['####', '####', '####', '####'], 5, 2),
      ...layer(3, ['##', '##'], 6, 3),
      [13, 7, 4]
    ]
  }
];

/* ---------- random layouts ---------- */

/** Made-up boards for a quick game: size and layers by difficulty. Counts are tiles; w, h in tiles. */
export const DIFFICULTIES = {
  easy: { label: 'Easy', w: [5, 7], h: [4, 6], depth: [1, 2], tiles: [24, 48] },
  medium: { label: 'Medium', w: [7, 9], h: [5, 7], depth: [2, 3], tiles: [50, 88] },
  hard: { label: 'Hard', w: [9, 12], h: [6, 8], depth: [3, 4], tiles: [90, 144] }
};
const NAME_A = ['Jade', 'Misty', 'Golden', 'Silent', 'Crimson', 'Hidden', 'Moonlit', 'Windy', 'Amber', 'Ivory', 'Lotus', 'Cloud', 'Copper', 'Willow'];
const NAME_B = ['Garden', 'Bridge', 'Temple', 'Terrace', 'Harbor', 'Pavilion', 'Valley', 'Gate', 'Courtyard', 'Lantern', 'Mountain', 'River', 'Tower', 'Market'];

export const randomLayoutId = (difficulty, seed) => 'random-' + difficulty + '-' + (seed >>> 0);

/** How far row y of the base is cut in from each side, for a few base shapes. */
function baseProfile(shape, rows, half, rng) {
  const mid = (rows - 1) / 2;
  if (shape === 'diamond') return Array.from({ length: rows }, (_, y) => Math.round((Math.abs(y - mid) / Math.max(1, mid)) * Math.max(0, half - 2)));
  if (shape === 'hourglass') return Array.from({ length: rows }, (_, y) => Math.round((1 - Math.abs(y - mid) / Math.max(1, mid)) * Math.max(0, half - 3)));
  if (shape === 'steps') {
    let cut = Math.floor(rng() * 2);
    return Array.from({ length: rows }, () => {
      cut = Math.max(0, Math.min(half - 2, cut + Math.floor(rng() * 3) - 1));
      return cut;
    });
  }
  // A block with a notch here and there.
  return Array.from({ length: rows }, () => (rng() < 0.25 ? 1 : 0));
}

/** The next layer up: tiles (at half-tile steps) fully over the one below, kept `mx`, `my` half-tiles from its edges. */
function upperLayer(below, mx, my, px, py) {
  const covered = new Set();
  for (const [x, y] of below) for (const dx of [0, 1]) for (const dy of [0, 1]) covered.add((x + dx) + ',' + (y + dy));
  const xs = below.map((t) => t[0]);
  const ys = below.map((t) => t[1]);
  const out = [];
  for (let y = Math.min(...ys) - 2; y <= Math.max(...ys) + 2; y += 1) {
    if (((y % 2) + 2) % 2 !== py) continue;
    for (let x = Math.min(...xs) - 2; x <= Math.max(...xs) + 2; x += 1) {
      if (((x % 2) + 2) % 2 !== px) continue;
      let ok = true;
      for (let cx = x - mx; ok && cx <= x + 1 + mx; cx += 1) for (let cy = y - my; ok && cy <= y + 1 + my; cy += 1) ok = covered.has(cx + ',' + cy);
      if (ok) out.push([x, y]);
    }
  }
  return out;
}

/**
 * A made-up layout, mirrored left to right: a base of some shape, then layers that shrink towards the middle, some
 * set half a tile over, with a few holes, and on hard boards sometimes a lone tile on each side. Seeded; the tile
 * count is even and within the difficulty's range.
 */
export function randomLayout(difficulty, seed) {
  const p = DIFFICULTIES[difficulty];
  if (!p) return null;
  const rng = createRng(seed >>> 0);
  const pick = ([a, b]) => a + Math.floor(rng() * (b - a + 1));
  const name = NAME_A[Math.floor(rng() * NAME_A.length)] + ' ' + NAME_B[Math.floor(rng() * NAME_B.length)];
  for (let attempt = 0; attempt < 80; attempt += 1) {
    const w = pick(p.w);
    const h = pick(p.h);
    const want = pick(p.depth);
    const half = Math.ceil(w / 2);
    const shape = ['block', 'diamond', 'hourglass', 'steps'][Math.floor(rng() * 4)];
    const cuts = baseProfile(shape, h, half, rng);
    let layer0 = [];
    cuts.forEach((cut, y) => {
      for (let x = cut; x < w - cut; x += 1) layer0.push([x * 2, y * 2]);
    });
    // Mirrored holes in the base (not on its outer rows) for the larger boards.
    if (difficulty !== 'easy') {
      const holes = new Set();
      for (let k = Math.floor(rng() * 3); k > 0; k -= 1) {
        const y = 1 + Math.floor(rng() * Math.max(1, h - 2));
        const x = cuts[y] + 1 + Math.floor(rng() * Math.max(1, half - cuts[y] - 1));
        holes.add(x * 2 + ',' + y * 2).add((w - 1 - x) * 2 + ',' + y * 2);
      }
      layer0 = layer0.filter(([x, y]) => !holes.has(x + ',' + y));
    }
    const tiles = layer0.map(([x, y]) => [x, y, 0]);
    let below = layer0;
    let px = 0;
    let py = 0;
    for (let z = 1; z < want && below.length; z += 1) {
      const mx = 1 + Math.floor(rng() * 2);
      const my = 2 + Math.floor(rng() * 2) - (rng() < 0.3 ? 1 : 0);
      px = (px + mx) % 2;
      py = (py + my) % 2;
      let next = upperLayer(below, mx, my, px, py);
      // A few mirrored holes in the upper layers too.
      if (next.length > 6 && rng() < 0.5) {
        const [hx, hy] = next[Math.floor(rng() * next.length)];
        const maxX = Math.max(...next.map((t) => t[0]));
        const minX = Math.min(...next.map((t) => t[0]));
        next = next.filter(([x, y]) => !(y === hy && (x === hx || x === minX + maxX - hx)));
      }
      if (!next.length) break;
      for (const [x, y] of next) tiles.push([x, y, z]);
      below = next;
    }
    if (difficulty === 'hard' && rng() < 0.5) {
      const midY = 2 * Math.floor(h / 2) - 1;
      tiles.push([-2, midY, 0], [w * 2, midY, 0]);
    }
    if (tiles.length % 2) {
      // Lift off the topmost tile nearest the middle: nothing rests on it.
      const top = Math.max(...tiles.map((t) => t[2]));
      let best = -1;
      tiles.forEach((t, i) => {
        if (t[2] === top && (best < 0 || Math.abs(t[0] + 1 - w) < Math.abs(tiles[best][0] + 1 - w))) best = i;
      });
      tiles.splice(best, 1);
    }
    const depth = Math.max(...tiles.map((t) => t[2])) + 1;
    if (tiles.length >= p.tiles[0] && tiles.length <= p.tiles[1] && depth >= p.depth[0]) {
      return { id: randomLayoutId(difficulty, seed), name, difficulty, tiles };
    }
  }
  return null;
}

const randomLayouts = new Map();
/** A campaign layout, or a random one from its id ("random-<difficulty>-<seed>"). */
export function layoutById(id) {
  const fixed = LAYOUTS.find((layout) => layout.id === id);
  if (fixed) return fixed;
  const match = /^random-(easy|medium|hard)-(\d+)$/.exec(String(id));
  if (!match) return null;
  if (!randomLayouts.has(id)) {
    if (randomLayouts.size > 40) randomLayouts.clear();
    randomLayouts.set(id, randomLayout(match[1], Number(match[2])));
  }
  return randomLayouts.get(id);
}

const geometries = new Map();
/**
 * Neighbours of every position: `above` (higher tiles that overlap it), `left` and `right` (same layer, touching
 * that side). Cached per layout.
 */
export function geometry(id) {
  if (geometries.has(id)) return geometries.get(id);
  const layout = layoutById(id);
  if (!layout) return null;
  const tiles = layout.tiles;
  const minX = Math.min(...tiles.map((t) => t[0]));
  const minY = Math.min(...tiles.map((t) => t[1]));
  const pos = tiles.map(([x, y, z]) => [x - minX, y - minY, z]);
  const above = pos.map(() => []);
  const left = pos.map(() => []);
  const right = pos.map(() => []);
  pos.forEach(([x, y, z], i) => {
    pos.forEach(([x2, y2, z2], j) => {
      if (i === j || Math.abs(y2 - y) >= 2) return;
      if (z2 > z && Math.abs(x2 - x) < 2) above[i].push(j);
      if (z2 === z && x2 - x === -2) left[i].push(j);
      if (z2 === z && x2 - x === 2) right[i].push(j);
    });
  });
  const result = {
    pos, above, left, right,
    width: Math.max(...pos.map((p) => p[0])) + 2,
    height: Math.max(...pos.map((p) => p[1])) + 2,
    depth: Math.max(...pos.map((p) => p[2])) + 1
  };
  geometries.set(id, result);
  return result;
}

/** A position is free when nothing lies on it and one side (left or right) is open; `here(i)` says what is there. */
function freeIn(geo, here, i) {
  if (geo.above[i].some(here)) return false;
  return !geo.left[i].some(here) || !geo.right[i].some(here);
}

/* ---------- dealing ---------- */

/**
 * Faces for `positions` that can always be cleared: on the board as if full, take two free positions, give them a
 * pair, lift them, and repeat — the order taken is a way to clear it. Returns faces by position (−1 elsewhere), or
 * null if every try got stuck (a lone free tile).
 */
export function arrange(geo, positions, pairs, rng, tries = 60) {
  for (let attempt = 0; attempt < tries; attempt += 1) {
    const faces = new Array(geo.pos.length).fill(-1);
    const present = new Set(positions);
    const here = (j) => present.has(j);
    const queue = shuffle(pairs.slice(), rng);
    let stuck = false;
    while (present.size) {
      const free = [...present].filter((i) => freeIn(geo, here, i));
      if (free.length < 2) {
        stuck = true;
        break;
      }
      // Prefer high tiles a little, so piles are not left as one tall stack at the end.
      free.sort((a, b) => geo.pos[b][2] - geo.pos[a][2] || a - b);
      const top = free.slice(0, Math.max(2, Math.ceil(free.length * 0.75)));
      const a = top.splice(Math.floor(rng() * top.length), 1)[0];
      const rest = free.filter((i) => i !== a);
      const b = rest[Math.floor(rng() * rest.length)];
      const [fa, fb] = queue.pop();
      faces[a] = fa;
      faces[b] = fb;
      present.delete(a);
      present.delete(b);
    }
    if (!stuck) return faces;
  }
  return null;
}

/** A new game on a layout: the faces, an empty tray, no score yet. Always clearable. */
export function deal(layoutId, seed) {
  const geo = geometry(layoutId);
  const rng = createRng(seed >>> 0);
  const pairs = shuffle(allPairs(rng), rng).slice(0, geo.pos.length / 2);
  const faces = arrange(geo, geo.pos.map((_, i) => i), pairs, rng);
  if (!faces) return null;
  return { layout: layoutId, faces, tray: [null, null, null, null], score: 0, combo: 0, lastAt: -1, moves: 0, shuffles: 0 };
}

/** A random board of a difficulty: a made-up layout and a deal that can be cleared (another layout if one cannot). */
export function dealRandom(difficulty, seed) {
  for (let k = 0; k < 30; k += 1) {
    const layoutSeed = (seed + Math.imul(k, 0x9e3779b1)) >>> 0;
    if (!layoutById(randomLayoutId(difficulty, layoutSeed))) continue;
    const state = deal(randomLayoutId(difficulty, layoutSeed), layoutSeed);
    if (state) return state;
  }
  return null;
}

/* ---------- playing ---------- */

export const TRAY_SIZE = 4;
export const COMBO_MS = 4000;
export const POINTS = { pair: 10, shuffle: -30 };

export const tilesLeft = (state) => state.faces.filter((f) => f >= 0).length + state.tray.filter(Boolean).length;
export const isCleared = (state) => tilesLeft(state) === 0;

/** Is the board tile at position i free to take? */
export function isFree(state, i) {
  const geo = geometry(state.layout);
  if (!geo || state.faces[i] === undefined || state.faces[i] < 0) return false;
  return freeIn(geo, (j) => state.faces[j] >= 0, i);
}

/** Every tile that can be taken: `{ pos }` on the board, `{ slot }` in the tray. */
export function takeable(state) {
  const refs = [];
  state.faces.forEach((f, i) => {
    if (f >= 0 && isFree(state, i)) refs.push({ pos: i });
  });
  state.tray.forEach((t, slot) => {
    if (t) refs.push({ slot });
  });
  return refs;
}

/** The face of a tile reference, or −1. */
export function faceAt(state, ref) {
  if (!ref) return -1;
  if (ref.slot !== undefined) return state.tray[ref.slot]?.face ?? -1;
  return state.faces[ref.pos] ?? -1;
}
const sameRef = (a, b) => (a.slot !== undefined ? a.slot === b.slot : a.pos === b.pos && b.slot === undefined);
const canTake = (state, ref) => (ref.slot !== undefined ? Boolean(state.tray[ref.slot]) : isFree(state, ref.pos));

/** Take a pair (two free tiles that match), at game time `now` (ms) for the combo. Null if not allowed. */
export function takePair(state, a, b, now) {
  if (!a || !b || sameRef(a, b) || !canTake(state, a) || !canTake(state, b) || !canPair(faceAt(state, a), faceAt(state, b))) return null;
  const faces = state.faces.slice();
  const tray = state.tray.slice();
  for (const ref of [a, b]) {
    if (ref.slot !== undefined) tray[ref.slot] = null;
    else faces[ref.pos] = -1;
  }
  const combo = state.lastAt >= 0 && now - state.lastAt <= COMBO_MS ? state.combo + 1 : 1;
  return { ...state, faces, tray, combo, lastAt: now, score: state.score + POINTS.pair * combo, moves: state.moves + 1 };
}

/** Move a free board tile to the first empty tray slot (or `slot`). Null if not allowed. */
export function toTray(state, pos, slot = state.tray.indexOf(null)) {
  if (!isFree(state, pos) || slot < 0 || slot >= TRAY_SIZE || state.tray[slot]) return null;
  const faces = state.faces.slice();
  const tray = state.tray.slice();
  tray[slot] = { face: faces[pos], pos };
  faces[pos] = -1;
  return { ...state, faces, tray, moves: state.moves + 1 };
}

/** All pairs that can be taken now, tray pairs first (they free a slot). */
export function pairsNow(state) {
  const refs = takeable(state);
  const pairs = [];
  for (let i = 0; i < refs.length; i += 1) {
    for (let j = i + 1; j < refs.length; j += 1) {
      if (canPair(faceAt(state, refs[i]), faceAt(state, refs[j]))) pairs.push([refs[i], refs[j]]);
    }
  }
  const inTray = (pair) => pair.filter((r) => r.slot !== undefined).length;
  return pairs.sort((p, q) => inTray(q) - inTray(p));
}

/**
 * The hint: `{ pair: [a, b] }`; else, with a tray slot open, `{ tray: pos }` — a free tile whose twin is on the
 * board, picked to uncover the most; else `{ shuffle: true }`; or null when the board is clear.
 */
export function findHint(state) {
  if (isCleared(state)) return null;
  const pairs = pairsNow(state);
  if (pairs.length) return { pair: pairs[0] };
  const geo = geometry(state.layout);
  if (state.tray.includes(null)) {
    const free = takeable(state).filter((r) => r.pos !== undefined);
    const covers = (i) => geo.pos.reduce((n, _, j) => n + (state.faces[j] >= 0 && (geo.above[j].includes(i) || geo.left[j].includes(i) || geo.right[j].includes(i)) ? 1 : 0), 0);
    const ranked = free.map((r) => r.pos).sort((a, b) => covers(b) - covers(a) || a - b);
    if (ranked.length) return { tray: ranked[0] };
  }
  return { shuffle: true };
}

/** No pair to take and no room (or no free tile) to use the tray: only Shuffle or Undo help. */
export function isStuck(state) {
  if (isCleared(state) || pairsNow(state).length) return false;
  return !state.tray.includes(null) || !takeable(state).some((r) => r.pos !== undefined);
}

/**
 * Shuffle: tray tiles go back to their places, then every tile left gets a new face on the same positions, dealt
 * so the rest can be cleared when that is possible. Costs points.
 */
export function shuffleTiles(state, seed) {
  const geo = geometry(state.layout);
  const rng = createRng(seed >>> 0);
  const faces = state.faces.slice();
  for (const t of state.tray) if (t) faces[t.pos] = t.face;
  const positions = [];
  const byKey = new Map();
  faces.forEach((f, i) => {
    if (f < 0) return;
    positions.push(i);
    const list = byKey.get(matchKey(f)) ?? [];
    list.push(f);
    byKey.set(matchKey(f), list);
  });
  const pairs = [];
  for (const list of byKey.values()) for (let k = 0; k + 1 < list.length; k += 2) pairs.push([list[k], list[k + 1]]);
  let next = arrange(geo, positions, pairs, rng, 80);
  if (!next) {
    // Some shapes cannot be cleared whatever the faces (two tiles left in one stack): mix them anyway.
    next = new Array(faces.length).fill(-1);
    const mixed = shuffle(positions.map((i) => faces[i]), rng);
    positions.forEach((p, k) => {
      next[p] = mixed[k];
    });
  }
  return {
    ...state, faces: next, tray: [null, null, null, null], combo: 0, lastAt: -1,
    score: Math.max(0, state.score + POINTS.shuffle), moves: state.moves + 1, shuffles: state.shuffles + 1
  };
}

/* ---------- daily challenge ---------- */

/** The date as YYYY-MM-DD in local time. */
export function dayKey(date = new Date()) {
  return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
}

/** The seed of a day: a hash of "YYYY-MM-DD", the same on every device. */
export function daySeed(day) {
  let h = 2166136261;
  for (const ch of 'mahjong:' + day) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

/** The layout of a day: one of the larger campaign layouts, in turn. */
export const DAILY_LAYOUTS = ['pyramid', 'twin-towers', 'fortress', 'cross', 'diamond', 'pagoda', 'gate', 'turtle'];
export function dayLayout(day) {
  return DAILY_LAYOUTS[daySeed(day) % DAILY_LAYOUTS.length];
}

/* ---------- saves ---------- */

/** Is this a game state the app can resume? */
export function validState(state) {
  if (!state || typeof state !== 'object') return false;
  const geo = geometry(state.layout);
  if (!geo || !Array.isArray(state.faces) || state.faces.length !== geo.pos.length) return false;
  if (!state.faces.every((f) => Number.isInteger(f) && f >= -1 && f < FACES.length)) return false;
  if (!Array.isArray(state.tray) || state.tray.length !== TRAY_SIZE) return false;
  for (const t of state.tray) {
    if (t === null) continue;
    if (!t || !Number.isInteger(t.face) || t.face < 0 || t.face >= FACES.length) return false;
    if (!Number.isInteger(t.pos) || t.pos < 0 || t.pos >= geo.pos.length || state.faces[t.pos] >= 0) return false;
  }
  for (const key of ['score', 'combo', 'moves', 'shuffles']) if (!Number.isInteger(state[key]) || state[key] < 0) return false;
  if (typeof state.lastAt !== 'number') return false;
  // Every kind must still come in pairs.
  const counts = new Map();
  for (const f of [...state.faces.filter((x) => x >= 0), ...state.tray.filter(Boolean).map((t) => t.face)]) {
    counts.set(matchKey(f), (counts.get(matchKey(f)) ?? 0) + 1);
  }
  return [...counts.values()].every((n) => n % 2 === 0);
}
