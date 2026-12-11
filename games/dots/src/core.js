// Dots: pure rules, captures, grounding and the computer's moves. No DOM; unit-tested in tests/core.test.mjs.
//
// The board is a grid of points (index = y * w + x). Each point has a dot (0 none, RED, BLUE) and an area
// (0, or the player whose captured territory covers it). A dot is "alive" unless it lies in the opponent's
// area; only alive dots form walls. Chains link points one step apart in any of the 8 directions, so an
// enclosed region is a 4-connected set of points that cannot reach the edge of the board without crossing a
// wall. Captured: a region holding at least one alive enemy dot. A region without one is a "house".
import { randomInt } from '../../../shared/kit.js';

export const RED = 1;
export const BLUE = 2;
export const PLAYER_NAMES = { [RED]: 'Red', [BLUE]: 'Blue' };
export const other = (player) => 3 - player;

export const SIZES = {
  small: { label: '20×16', w: 20, h: 16 },
  medium: { label: '30×24', w: 30, h: 24 },
  large: { label: '39×32', w: 39, h: 32 }
};
export const LEVELS = {
  easy: { label: 'Easy' },
  normal: { label: 'Normal' },
  hard: { label: 'Hard' }
};

export function createGame(w, h) {
  const n = w * h;
  return {
    w,
    h,
    dot: new Int8Array(n),
    area: new Int8Array(n),
    turn: RED,
    moves: [],
    seen: new Int32Array(n), // scratch marks for flood fills (compared with `stamp`)
    stamp: 0,
    mark: new Int32Array(n), // scratch marks for candidate lists and region de-duplication
    markStamp: 0
  };
}

/** An independent copy (for look-ahead). */
export function cloneGame(game) {
  return {
    ...game,
    dot: game.dot.slice(),
    area: game.area.slice(),
    moves: [...game.moves],
    seen: new Int32Array(game.seen.length),
    stamp: 0,
    mark: new Int32Array(game.mark.length),
    markStamp: 0
  };
}

export const pointName = (game, index) => '(' + ((index % game.w) + 1) + ', ' + (Math.floor(index / game.w) + 1) + ')';
export const onEdge = (game, index) => {
  const x = index % game.w;
  return x === 0 || x === game.w - 1 || index < game.w || index >= game.w * (game.h - 1);
};

/** A dot of `player` that is not inside the opponent's captured area: part of a wall. */
export const alive = (game, index, player) => game.dot[index] === player && game.area[index] !== other(player);

export const canPlace = (game, index) =>
  Number.isInteger(index) && index >= 0 && index < game.dot.length && game.dot[index] === 0 && game.area[index] === 0;

/** The up to four points sharing a grid line with a point. */
export function sideNeighbours(game, index) {
  const x = index % game.w;
  const list = [];
  if (x > 0) list.push(index - 1);
  if (x < game.w - 1) list.push(index + 1);
  if (index >= game.w) list.push(index - game.w);
  if (index < game.w * (game.h - 1)) list.push(index + game.w);
  return list;
}

/** The up to eight points one step away. */
export function neighbours(game, index) {
  const x = index % game.w;
  const y = (index - x) / game.w;
  const list = [];
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      if ((dx || dy) && x + dx >= 0 && x + dx < game.w && y + dy >= 0 && y + dy < game.h) list.push(index + dy * game.w + dx);
    }
  }
  return list;
}

const wallsAround = (game, index, player) => neighbours(game, index).filter((j) => alive(game, j, player)).length;

/** Fast test: a straight line from the point reaches the edge without meeting a wall of `player`. */
function rayEscapes(game, start, player) {
  const { w } = game;
  const x = start % w;
  const y = (start - x) / w;
  const clear = (from, step, count) => {
    for (let k = 0, i = from; k < count; k += 1, i += step) if (alive(game, i, player)) return false;
    return true;
  };
  return clear(start, -1, x + 1) || clear(start, 1, w - x) || clear(start, -w, y + 1) || clear(start, w, game.h - y);
}

/** The region of points around `start` closed off from the edge by `player`'s walls, or null if it is open. */
export function enclosedRegion(game, start, player) {
  if (alive(game, start, player) || rayEscapes(game, start, player)) return null;
  const stamp = ++game.stamp;
  const { w } = game;
  const last = w * (game.h - 1);
  const region = [start];
  game.seen[start] = stamp;
  for (let k = 0; k < region.length; k += 1) {
    const i = region[k];
    const x = i % w;
    if (x === 0 || x === w - 1 || i < w || i >= last) return null;
    for (const j of [i - 1, i + 1, i - w, i + w]) {
      if (game.seen[j] !== stamp && !alive(game, j, player)) {
        game.seen[j] = stamp;
        region.push(j);
      }
    }
  }
  return region;
}

/** Alive dots of `player`'s opponent inside a region. */
const enemiesIn = (game, region, player) => {
  let count = 0;
  for (const i of region) if (alive(game, i, other(player))) count += 1;
  return count;
};

function capture(game, region, player) {
  const taken = enemiesIn(game, region, player);
  let freed = 0;
  for (const i of region) {
    if (game.dot[i] === player && game.area[i] === other(player)) freed += 1;
    game.area[i] = player;
  }
  return { by: player, dots: taken, freed, size: region.length };
}

/**
 * Places the dot of the player to move. Returns null for an illegal point, else { index, player, captures }:
 * captures = [{ by, dots, freed, size }]. The mover's own surroundings come first; if the new dot is still
 * free afterwards and stands inside an opponent's house, the opponent captures it.
 */
export function play(game, index) {
  if (!canPlace(game, index)) return null;
  const player = game.turn;
  const opponent = other(player);
  game.dot[index] = player;
  game.moves.push(index);
  const captures = [];
  // A new loop needs the new dot to link at least two of the player's dots.
  if (wallsAround(game, index, player) >= 2) {
    for (const start of sideNeighbours(game, index)) {
      if (alive(game, start, player)) continue;
      const region = enclosedRegion(game, start, player);
      if (region && enemiesIn(game, region, player) > 0) captures.push(capture(game, region, player));
    }
  }
  if (game.area[index] === 0) {
    const region = enclosedRegion(game, index, opponent);
    if (region) captures.push(capture(game, region, opponent));
  }
  game.turn = opponent;
  return { index, player, captures };
}

/** Rebuilds a game from its moves; null if a move is illegal. */
export function replay(w, h, moves) {
  const game = createGame(w, h);
  for (const move of moves) if (!play(game, move)) return null;
  return game;
}

/** Captured enemy dots per player. */
export function score(game) {
  const result = { [RED]: 0, [BLUE]: 0 };
  for (let i = 0; i < game.dot.length; i += 1) {
    const owner = game.area[i];
    if (owner && game.dot[i] === other(owner)) result[owner] += 1;
  }
  return result;
}

export function freePoints(game) {
  let count = 0;
  for (let i = 0; i < game.dot.length; i += 1) if (canPlace(game, i)) count += 1;
  return count;
}

/**
 * Grounding: the dots of `player` that a chain of their own dots does not link to the edge of the board.
 * When a player grounds, these go to the opponent and the game ends. Dots inside the player's own captured
 * area are safe and do not count.
 */
export function ungrounded(game, player) {
  const stamp = ++game.stamp;
  const queue = [];
  for (let i = 0; i < game.dot.length; i += 1) {
    if (onEdge(game, i) && alive(game, i, player)) {
      game.seen[i] = stamp;
      queue.push(i);
    }
  }
  for (let k = 0; k < queue.length; k += 1) {
    for (const j of neighbours(game, queue[k])) {
      if (game.seen[j] !== stamp && alive(game, j, player)) {
        game.seen[j] = stamp;
        queue.push(j);
      }
    }
  }
  let count = 0;
  for (let i = 0; i < game.dot.length; i += 1) if (game.dot[i] === player && game.area[i] === 0 && game.seen[i] !== stamp) count += 1;
  return count;
}

/**
 * The final score. end = { reason: 'full' | 'agreed' | 'ground', by }. Grounding hands the grounding player's
 * unlinked dots to the opponent. winner = RED, BLUE or 0 for a draw.
 */
export function result(game, end = null) {
  const points = score(game);
  let bonus = 0;
  if (end?.reason === 'ground') {
    bonus = ungrounded(game, end.by);
    points[other(end.by)] += bonus;
  }
  const winner = points[RED] === points[BLUE] ? 0 : points[RED] > points[BLUE] ? RED : BLUE;
  return { points, winner, bonus };
}

/* ---------- the computer ---------- */

/**
 * What placing `player`'s dot at `index` would do, without changing the game: the number of enemy dots it
 * captures, or a negative number when the dot would be caught in an enemy house (a suicide), else 0.
 */
export function moveValue(game, index, player) {
  if (!canPlace(game, index)) return null;
  game.dot[index] = player;
  let gain = 0;
  if (wallsAround(game, index, player) >= 2) {
    const marked = ++game.markStamp;
    for (const start of sideNeighbours(game, index)) {
      if (alive(game, start, player) || game.mark[start] === marked) continue;
      const region = enclosedRegion(game, start, player);
      if (!region) continue;
      for (const i of region) game.mark[i] = marked;
      gain += enemiesIn(game, region, player);
    }
  }
  if (gain === 0) {
    const region = enclosedRegion(game, index, other(player));
    if (region) gain = -enemiesIn(game, region, other(player));
  }
  game.dot[index] = 0;
  return gain;
}

/** Free points within `radius` steps of any dot on the board. */
export function candidates(game, radius = 2) {
  const list = [];
  const marked = ++game.markStamp;
  const { w, h } = game;
  for (const move of game.moves) {
    const x = move % w;
    const y = (move - x) / w;
    for (let dy = -radius; dy <= radius; dy += 1) {
      for (let dx = -radius; dx <= radius; dx += 1) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const i = ny * w + nx;
        if (game.mark[i] !== marked && canPlace(game, i)) {
          game.mark[i] = marked;
          list.push(i);
        }
      }
    }
  }
  return list;
}

/** Shape: contact with enemy dots, a few links to own dots, away from the edge, near the middle. */
function shape(game, index, player) {
  let own = 0;
  let enemy = 0;
  for (const j of neighbours(game, index)) {
    if (alive(game, j, player)) own += 1;
    else if (alive(game, j, other(player))) enemy += 1;
  }
  const x = index % game.w;
  const y = (index - x) / game.w;
  const fromMiddle = Math.abs(x - (game.w - 1) / 2) / game.w + Math.abs(y - (game.h - 1) / 2) / game.h;
  return enemy * 1.2 + Math.min(own, 3) * 0.8 - Math.max(0, own - 3) - fromMiddle * 1.5 - (onEdge(game, index) ? 1 : 0);
}

const bestOf = (list, valueOf) => {
  let best = list[0];
  let top = -Infinity;
  for (const item of list) {
    const value = valueOf(item);
    if (value > top) {
      top = value;
      best = item;
    }
  }
  return best;
};

/**
 * A look-ahead score for playing `index`: what it captures, the opponent's best capture in reply and
 * whether they get two capturing replies (both cannot be blocked), and the mover's capturing moves next.
 */
function lookAhead(game, index, near) {
  const player = game.turn;
  const copy = cloneGame(game);
  const move = play(copy, index);
  const gained = move.captures.reduce((sum, item) => sum + (item.by === player ? item.dots : -item.dots), 0);
  let danger = 0;
  let dangers = 0;
  let threats = 0;
  for (const point of near) {
    if (!canPlace(copy, point)) continue;
    const theirs = moveValue(copy, point, other(player));
    if (theirs > 0) {
      dangers += 1;
      danger = Math.max(danger, theirs);
    }
    if (moveValue(copy, point, player) > 0) threats += 1;
  }
  return gained * 10 - danger * 8 - (dangers > 1 ? 6 : 0) + (threats > 1 ? 5 : threats);
}

/**
 * The computer's move for the player to move. easy: loose shape, takes and blocks only sometimes;
 * normal: always takes the biggest capture, blocks the opponent's captures, then plays for shape;
 * hard: the same priorities, but weighs each choice by a look-ahead (its follow-up threats, the opponent's
 * capturing replies). Returns -1 when the board is full.
 */
export function chooseMove(game, level, rng) {
  const player = game.turn;
  const opponent = other(player);
  const list = candidates(game, 2);
  if (!list.length) {
    const centre = Math.floor(game.h / 2) * game.w + Math.floor(game.w / 2);
    if (canPlace(game, centre)) return centre + (game.moves.length ? 0 : randomInt(rng, 3) - 1);
    const free = [];
    for (let i = 0; i < game.dot.length; i += 1) if (canPlace(game, i)) free.push(i);
    return free.length ? free[randomInt(rng, free.length)] : -1;
  }
  const easy = level === 'easy';
  const jitter = easy ? 2.5 : level === 'normal' ? 0.6 : 0.2;
  const own = new Map(list.map((i) => [i, moveValue(game, i, player)]));
  const theirs = new Map(list.map((i) => [i, moveValue(game, i, opponent)]));
  const safe = list.filter((i) => own.get(i) >= 0);
  const pool = safe.length ? safe : list;
  const noisy = new Map(pool.map((i) => [i, shape(game, i, player) + rng() * jitter]));

  const takes = pool.filter((i) => own.get(i) > 0);
  const blocks = pool.filter((i) => theirs.get(i) > 0);
  if (level !== 'hard') {
    if (takes.length && (!easy || rng() < 0.6)) return bestOf(takes, (i) => own.get(i) * 10 + noisy.get(i));
    if (blocks.length && (!easy || rng() < 0.35)) return bestOf(blocks, (i) => theirs.get(i) * 10 + noisy.get(i));
    return bestOf(pool, (i) => noisy.get(i));
  }
  // Hard: the same priorities, each choice weighed by what happens next.
  if (takes.length) return bestOf(takes, (i) => own.get(i) * 10 + lookAhead(game, i, list) * 0.5 + noisy.get(i));
  if (blocks.length) return bestOf(blocks, (i) => theirs.get(i) * 10 + lookAhead(game, i, list) + noisy.get(i));
  const shortlist = [...pool].sort((a, b) => noisy.get(b) - noisy.get(a)).slice(0, 24);
  return bestOf(shortlist, (i) => noisy.get(i) + lookAhead(game, i, list));
}

/* ---------- drawing captured areas ---------- */

/**
 * The shape of `player`'s captured territory as triangles of grid points (for the fill) and the outline
 * (edges used by one triangle only). It covers the captured points and the walls that touch them, so the
 * outline runs through the dots of the surrounding chains, straight or diagonal.
 */
export function territory(game, player) {
  const { w, h } = game;
  const n = w * h;
  const inArea = (i) => game.area[i] === player;
  const inside = new Uint8Array(n);
  for (let i = 0; i < n; i += 1) if (inArea(i)) inside[i] = 1;
  for (let i = 0; i < n; i += 1) {
    if (!inside[i] && alive(game, i, player) && sideNeighbours(game, i).some(inArea)) inside[i] = 1;
  }
  const triangles = [];
  for (let y = 0; y < h - 1; y += 1) {
    for (let x = 0; x < w - 1; x += 1) {
      const a = y * w + x;
      const corners = [a, a + 1, a + w + 1, a + w];
      const count = inside[a] + inside[a + 1] + inside[a + w + 1] + inside[a + w];
      if (count === 4 && corners.some(inArea)) {
        triangles.push([corners[0], corners[1], corners[2]], [corners[0], corners[2], corners[3]]);
      } else if (count === 3) {
        // Fill the half-square only when its right-angle corner (opposite the missing one) is captured ground.
        const missing = corners.findIndex((i) => !inside[i]);
        if (inArea(corners[(missing + 2) % 4])) triangles.push(corners.filter((_, k) => k !== missing));
      }
    }
  }
  const uses = new Map();
  for (const [p, q, r] of triangles) {
    for (const [u, v] of [[p, q], [q, r], [r, p]]) {
      const key = u < v ? u * n + v : v * n + u;
      uses.set(key, (uses.get(key) ?? 0) + 1);
    }
  }
  const outline = [];
  for (const [key, count] of uses) if (count === 1) outline.push([Math.floor(key / n), key % n]);
  return { triangles, outline };
}
