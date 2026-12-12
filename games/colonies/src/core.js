// Colonies: pure rules of a small turn-based 4X game on a hex map, and the computer players. No DOM;
// unit-tested in tests/core.test.mjs.
//
// The map is a grid of pointy-top hexes in "odd-r" offset layout (odd rows shifted right by half a hex); a tile is
// its index y × w + x. The state is plain JSON (see newGame). Every exported action returns a new state, or null
// when it is not allowed; the computer players work on that copy in place.
import { createRng } from '../../../shared/kit.js';

/* ---------- hexes ---------- */

const ODD = [[1, 0], [1, -1], [0, -1], [-1, 0], [0, 1], [1, 1]];
const EVEN = [[1, 0], [0, -1], [-1, -1], [-1, 0], [-1, 1], [0, 1]];

/** The tiles next to tile i (up to six). */
export function neighbours(state, i) {
  const { w, h } = state;
  const x = i % w;
  const y = Math.floor(i / w);
  const out = [];
  for (const [dx, dy] of (y & 1 ? ODD : EVEN)) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx >= 0 && nx < w && ny >= 0 && ny < h) out.push(ny * w + nx);
  }
  return out;
}

const toCube = (w, i) => {
  const x = i % w;
  const y = Math.floor(i / w);
  const q = x - (y - (y & 1)) / 2;
  return [q, y, -q - y];
};
/** Steps between two tiles. */
export function distance(state, a, b) {
  const [ax, ay, az] = toCube(state.w, a);
  const [bx, by, bz] = toCube(state.w, b);
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by), Math.abs(az - bz));
}
/** Every tile within `radius` steps of i (i included). */
export function within(state, i, radius) {
  const seen = new Set([i]);
  let edge = [i];
  for (let r = 0; r < radius; r += 1) {
    const next = [];
    for (const t of edge) for (const n of neighbours(state, t)) if (!seen.has(n)) {
      seen.add(n);
      next.push(n);
    }
    edge = next;
  }
  return [...seen];
}

/* ---------- the world ---------- */

/** Terrain: one letter per tile. Yields are [food, ore, science]. */
export const TERRAIN = {
  p: { name: 'Moss plain', yields: [2, 1, 0], cost: 1, defense: 1 },
  d: { name: 'Dunes', yields: [1, 1, 0], cost: 1, defense: 1 },
  f: { name: 'Fungus forest', yields: [1, 2, 0], cost: 2, defense: 1.5 },
  h: { name: 'Hills', yields: [1, 2, 0], cost: 2, defense: 1.5 },
  m: { name: 'Mountain', yields: [0, 1, 0], cost: 99, defense: 2 },
  w: { name: 'Lake', yields: [2, 0, 0], cost: 99, defense: 1 },
  c: { name: 'Crater', yields: [0, 1, 1], cost: 1, defense: 1 }
};
/** Things on a tile: deposits that a building makes pay, ruins to explore, xeno nests. */
export const FEATURES = {
  ore: { name: 'Ore deposit', yields: [0, 1, 0] },
  crystal: { name: 'Crystal field', yields: [0, 0, 1] },
  ruins: { name: 'Alien ruins', yields: [0, 0, 0] },
  nest: { name: 'Xeno nest', yields: [0, 0, 0] }
};
/** What engineers build on a tile, and where. */
export const IMPROVEMENTS = {
  farm: { name: 'Farm', tech: 'agronomy', yields: [2, 0, 0], turns: 2, on: (s, i) => 'pdc'.includes(s.terrain[i]) && !s.feature[i] },
  mine: { name: 'Mine', tech: 'mining', yields: [0, 2, 0], turns: 3, on: (s, i) => s.terrain[i] === 'h' || s.feature[i] === 'ore' },
  extractor: { name: 'Extractor', tech: 'xenobiology', yields: [0, 1, 2], turns: 3, on: (s, i) => s.feature[i] === 'crystal' }
};

/* ---------- units, buildings, research ---------- */

/** Unit types. attack 0 cannot attack; range > 1 shoots without being hit back. */
export const UNITS = {
  scout: { name: 'Scout', cost: 20, attack: 1, defense: 1, moves: 3, range: 1, sight: 3 },
  engineer: { name: 'Engineer', cost: 30, attack: 0, defense: 1, moves: 2, range: 1, sight: 2 },
  colonist: { name: 'Colonist', cost: 40, attack: 0, defense: 1, moves: 2, range: 1, sight: 2, pop: 1 },
  trooper: { name: 'Trooper', cost: 25, attack: 2, defense: 3, moves: 1, range: 1, sight: 2 },
  raider: { name: 'Raider', cost: 35, attack: 3, defense: 1, moves: 3, range: 1, sight: 2, tech: 'hover' },
  artillery: { name: 'Artillery', cost: 45, attack: 4, defense: 1, moves: 1, range: 2, sight: 2, tech: 'ballistics' },
  tank: { name: 'Tank', cost: 60, attack: 5, defense: 4, moves: 2, range: 1, sight: 2, tech: 'armor', crystal: true },
  drone: { name: 'Drone', cost: 50, attack: 3, defense: 1, moves: 4, range: 1, sight: 3, tech: 'flight', flies: true },
  walker: { name: 'Walker', cost: 90, attack: 7, defense: 6, moves: 2, range: 1, sight: 2, tech: 'robotics', crystal: true },
  xeno: { name: 'Xeno beast', cost: 0, attack: 3, defense: 2, moves: 2, range: 1, sight: 2, wild: true }
};
export const CIVIL = ['scout', 'engineer', 'colonist'];

/** Colony buildings: one of each per colony. */
export const BUILDINGS = {
  workshop: { name: 'Workshop', cost: 40, tech: 'mining', yields: [0, 2, 0], text: '+2 ore' },
  hydroponics: { name: 'Hydroponics', cost: 40, tech: 'agronomy', yields: [2, 0, 0], text: '+2 food' },
  lab: { name: 'Lab', cost: 50, tech: 'xenobiology', yields: [0, 0, 3], text: '+3 science' },
  shield: { name: 'Shield dome', cost: 60, tech: 'shields', yields: [0, 0, 0], text: 'defenders ×2, heal faster' },
  uplink: { name: 'Uplink', cost: 300, tech: 'quantum', yields: [0, 0, 0], text: 'wins the game when it is done', crystal: true }
};

/** The research tree. */
export const TECHS = {
  survey: { name: 'Survey', tier: 1, needs: [], text: 'All units see one tile further' },
  agronomy: { name: 'Agronomy', tier: 1, needs: [], text: 'Farms, Hydroponics' },
  mining: { name: 'Mining', tier: 1, needs: [], text: 'Mines, Workshop' },
  hover: { name: 'Hover drive', tier: 1, needs: [], text: 'Raider' },
  ballistics: { name: 'Ballistics', tier: 2, needs: ['mining'], text: 'Artillery' },
  xenobiology: { name: 'Xenobiology', tier: 2, needs: ['agronomy'], text: 'Crystal extractors, Lab' },
  armor: { name: 'Armour', tier: 2, needs: ['mining', 'hover'], text: 'Tank (needs crystal)' },
  shields: { name: 'Shields', tier: 2, needs: ['survey'], text: 'Shield dome' },
  flight: { name: 'Flight', tier: 3, needs: ['hover', 'ballistics'], text: 'Drone: flies over mountains and lakes' },
  robotics: { name: 'Robotics', tier: 3, needs: ['armor', 'xenobiology'], text: 'Walker (needs crystal)' },
  deepcore: { name: 'Deep core', tier: 3, needs: ['mining', 'ballistics'], text: 'Mines and Workshops +1 ore' },
  genetics: { name: 'Genetics', tier: 3, needs: ['xenobiology'], text: 'Colonies grow a third faster' },
  quantum: { name: 'Quantum link', tier: 4, needs: ['robotics', 'genetics', 'flight'], text: 'The Uplink: build it to win' }
};
export const TECH_COST = { 1: 30, 2: 70, 3: 130, 4: 220 };

export const SIZES = {
  small: { w: 16, h: 12, players: 2, turns: 100 },
  medium: { w: 22, h: 15, players: 3, turns: 120 },
  large: { w: 28, h: 19, players: 4, turns: 140 }
};
export const LEVELS = { easy: 0.75, normal: 1, hard: 1.3 };
export const FACTIONS = [
  { name: 'Aurora', color: '#38bdf8' },
  { name: 'Crimson Reach', color: '#f87171' },
  { name: 'Verdant', color: '#4ade80' },
  { name: 'Halcyon', color: '#fbbf24' }
];
const COLONY_NAMES = [
  'First Light', 'New Hope', 'Basalt', 'Meridian', 'Tycho', 'Corvid', 'Ember', 'Solace', 'Vantage', 'Halley', 'Cinder', 'Arbor', 'Kestrel', 'Lumen',
  'Ridge', 'Harbor', 'Quill', 'Zenith', 'Morrow', 'Shale', 'Juniper', 'Orison', 'Drift', 'Cobalt', 'Mesa', 'Tern', 'Aster', 'Vale', 'Pike', 'Rook'
];
export const MAX_SIZE = 8;

/* ---------- map generation ---------- */

function noise(rng, w, h, scale) {
  // Value noise: random values on a coarse grid, smoothly blended.
  const gw = Math.ceil(w / scale) + 2;
  const gh = Math.ceil(h / scale) + 2;
  const grid = Array.from({ length: gw * gh }, () => rng());
  const smooth = (t) => t * t * (3 - 2 * t);
  return (x, y) => {
    const fx = x / scale;
    const fy = y / scale;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = smooth(fx - x0);
    const ty = smooth(fy - y0);
    const v = (gx, gy) => grid[gy * gw + gx];
    const a = v(x0, y0) * (1 - tx) + v(x0 + 1, y0) * tx;
    const b = v(x0, y0 + 1) * (1 - tx) + v(x0 + 1, y0 + 1) * tx;
    return a * (1 - ty) + b * ty;
  };
}

/** Terrain and features for a map of w × h from a seed. */
export function generateMap(w, h, seed) {
  const rng = createRng(seed >>> 0);
  const height = [noise(rng, w, h, 5), noise(rng, w, h, 2.5)];
  const wet = noise(rng, w, h, 4);
  const terrain = [];
  const feature = [];
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const px = x + (y & 1) * 0.5;
      const e = height[0](px, y) * 0.75 + height[1](px, y) * 0.25;
      const m = wet(px, y);
      let t = 'p';
      if (e < 0.24) t = 'w';
      else if (e > 0.8) t = 'm';
      else if (e > 0.66) t = 'h';
      else if (m > 0.62) t = 'f';
      else if (m < 0.3) t = 'd';
      else if (rng() < 0.04) t = 'c';
      terrain.push(t);
      feature.push('');
    }
  }
  // Deposits, ruins and nests on land.
  for (let i = 0; i < w * h; i += 1) {
    const t = terrain[i];
    if (t === 'w' || t === 'm') continue;
    const roll = rng();
    if (roll < 0.06 && (t === 'h' || t === 'd' || t === 'p')) feature[i] = 'ore';
    else if (roll < 0.1 && (t === 'c' || t === 'd' || t === 'f')) feature[i] = 'crystal';
    else if (roll < 0.125) feature[i] = 'ruins';
    else if (roll < 0.14 && t !== 'c') feature[i] = 'nest';
  }
  return { terrain: terrain.join(''), feature };
}

const passableLand = (state, i) => state.terrain[i] !== 'w' && state.terrain[i] !== 'm';

/** A good place to found a colony: land, no colony within 3 steps; value of the tiles around. */
export function siteValue(state, i, owner = -1) {
  if (!passableLand(state, i) || state.feature[i] === 'nest') return -1;
  for (const colony of state.colonies) if (distance(state, colony.at, i) < 3) return -1;
  if (owner >= 0 && state.claim[i] >= 0 && state.claim[i] !== owner) return -1;
  let value = 0;
  for (const t of within(state, i, 2)) {
    const [f, o, s] = tileYields(state, t, true);
    value += f * 1.2 + o + s * 1.1 + (state.feature[t] === 'crystal' ? 2 : 0) + (state.feature[t] === 'ore' ? 1 : 0);
  }
  if (state.terrain[i] === 'h') value += 3; // a colony on a hill defends well
  return value;
}

/* ---------- a new game ---------- */

/**
 * A new game: the map, one colony (the landed ship) with a trooper and a scout for each faction, an engineer for
 * yours. Faction 0 is the person. { size: small | medium | large, players: 2–4, level: easy | normal | hard, seed }
 */
export function newGame({ size = 'small', players, level = 'normal', seed = 1 } = {}) {
  const spec = SIZES[size] ?? SIZES.small;
  const count = Math.min(4, Math.max(2, players ?? spec.players));
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const mapSeed = (seed + attempt * 7919) >>> 0;
    const { terrain, feature } = generateMap(spec.w, spec.h, mapSeed);
    const state = {
      version: 1, seed: mapSeed, size, level: LEVELS[level] ? level : 'normal', w: spec.w, h: spec.h, turn: 1, maxTurns: spec.turns,
      terrain, feature, improvement: Array(spec.w * spec.h).fill(''), claim: Array(spec.w * spec.h).fill(-1),
      factions: FACTIONS.slice(0, count).map((f, k) => ({
        name: f.name, color: f.color, human: k === 0, alive: true, tech: [], research: k === 0 ? '' : 'mining', progress: 0,
        explored: '0'.repeat(spec.w * spec.h), score: 0
      })),
      colonies: [], units: [], nextId: 1, names: 0, log: [], over: false, winner: -1, victory: '', nestTimer: 6
    };
    const starts = pickStarts(state, count, createRng(mapSeed ^ 0x5bd1e995));
    if (!starts) continue;
    starts.forEach((at, k) => {
      feature[at] = '';
      for (const n of neighbours(state, at)) if (feature[n] === 'nest') feature[n] = '';
      foundColony(state, k, at, true);
      const free = neighbours(state, at).filter((n) => passableLand(state, n));
      addUnit(state, 'trooper', k, at);
      addUnit(state, 'scout', k, free[0] ?? at);
      if (k === 0 || level !== 'easy') addUnit(state, 'engineer', k, free[1] ?? at);
    });
    // No nest near a start.
    for (let i = 0; i < state.w * state.h; i += 1) {
      if (feature[i] === 'nest' && starts.some((s) => distance(state, s, i) < 5)) feature[i] = '';
    }
    for (const unit of state.units) unit.moves = UNITS[unit.type].moves;
    for (let k = 0; k < count; k += 1) reveal(state, k);
    return state;
  }
  throw new Error('no map with room for every faction');
}

function pickStarts(state, count, rng) {
  const candidates = [];
  for (let i = 0; i < state.w * state.h; i += 1) {
    const x = i % state.w;
    const y = Math.floor(i / state.w);
    if (x < 2 || y < 2 || x >= state.w - 2 || y >= state.h - 2 || !'pdh'.includes(state.terrain[i])) continue;
    const land = within(state, i, 2).filter((t) => passableLand(state, t)).length;
    if (land >= 15) candidates.push(i);
  }
  if (candidates.length < count) return null;
  // Spread them out: pick the candidate farthest from those chosen, starting from a random one.
  let best = null;
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const chosen = [candidates[Math.floor(rng() * candidates.length)]];
    while (chosen.length < count) {
      let far = -1;
      let farAt = -1;
      for (const c of candidates) {
        const d = Math.min(...chosen.map((s) => distance(state, s, c)));
        if (d > far) {
          far = d;
          farAt = c;
        }
      }
      chosen.push(farAt);
    }
    const spread = Math.min(...chosen.flatMap((a, k) => chosen.slice(k + 1).map((b) => distance(state, a, b))));
    if (!best || spread > best.spread) best = { chosen, spread };
  }
  return best.spread >= Math.min(state.w, state.h) * 0.45 ? best.chosen : null;
}

function addUnit(state, type, owner, at) {
  const unit = { id: state.nextId, type, owner, at, hp: 10, moves: 0, fortified: false, vet: false, kills: 0, task: null };
  state.nextId += 1;
  state.units.push(unit);
  return unit;
}

function foundColony(state, owner, at, capital = false) {
  const colony = {
    id: state.nextId, name: COLONY_NAMES[state.names % COLONY_NAMES.length] + (state.names >= COLONY_NAMES.length ? ' II' : ''), owner, at, size: 1,
    food: 0, build: owner === 0 ? '' : 'trooper', progress: 0, buildings: [], focus: 'balanced', capital, founded: state.turn
  };
  state.nextId += 1;
  state.names += 1;
  state.colonies.push(colony);
  state.feature[at] = state.feature[at] === 'ruins' || state.feature[at] === 'nest' ? '' : state.feature[at];
  claimAround(state, colony);
  return colony;
}

function claimAround(state, colony) {
  const radius = colony.size >= 3 ? 2 : 1;
  for (const t of within(state, colony.at, radius)) if (state.claim[t] < 0 || t === colony.at) state.claim[t] = colony.owner;
}

/* ---------- what each side knows ---------- */

export const hasTech = (state, owner, tech) => owner >= 0 && state.factions[owner].tech.includes(tech);
const sight = (state, unit) => UNITS[unit.type].sight + (hasTech(state, unit.owner, 'survey') ? 1 : 0);

/** Tiles faction k sees now: around its units and colonies. */
export function visibleSet(state, k) {
  const seen = new Set();
  for (const unit of state.units) if (unit.owner === k) for (const t of within(state, unit.at, sight(state, unit))) seen.add(t);
  for (const colony of state.colonies) if (colony.owner === k) for (const t of within(state, colony.at, colony.size >= 3 ? 3 : 2)) seen.add(t);
  return seen;
}
function reveal(state, k) {
  const faction = state.factions[k];
  const explored = faction.explored.split('');
  for (const t of visibleSet(state, k)) explored[t] = '1';
  faction.explored = explored.join('');
}
export const isExplored = (state, k, i) => state.factions[k].explored[i] === '1';

/* ---------- yields ---------- */

/** What a tile gives: terrain + deposit + building on it. `potential`: as if improved. */
export function tileYields(state, i, potential = false) {
  const y = TERRAIN[state.terrain[i]].yields.slice();
  const add = (more) => more.forEach((v, k) => { y[k] += v; });
  if (state.feature[i] && FEATURES[state.feature[i]]) add(FEATURES[state.feature[i]].yields);
  const built = state.improvement[i];
  if (built) {
    add(IMPROVEMENTS[built].yields);
    if (built === 'mine' && hasTech(state, state.claim[i], 'deepcore')) y[1] += 1;
  } else if (potential) {
    for (const imp of Object.values(IMPROVEMENTS)) if (imp.on(state, i)) {
      add(imp.yields.map((v) => v / 2));
      break;
    }
  }
  return y;
}

const FOCUS = { balanced: [1.1, 1, 1], food: [2, 0.8, 0.8], ore: [0.8, 2, 0.8], science: [0.8, 0.8, 2] };
export const FOCUSES = Object.keys(FOCUS);

/** The tiles a colony works: its own tile and the best `size` others in its territory, by its focus. */
export function workedTiles(state, colony) {
  const radius = colony.size >= 3 ? 2 : 1;
  const enemyNear = new Set(state.units.filter((u) => u.owner !== colony.owner).map((u) => u.at));
  const weights = FOCUS[colony.focus] ?? FOCUS.balanced;
  const options = within(state, colony.at, radius).filter((t) => t !== colony.at && state.claim[t] === colony.owner && !enemyNear.has(t) &&
    !state.colonies.some((c) => c.at === t));
  options.sort((a, b) => value(b) - value(a));
  function value(t) {
    const y = tileYields(state, t);
    return y[0] * weights[0] + y[1] * weights[1] + y[2] * weights[2];
  }
  return [colony.at, ...options.slice(0, colony.size)];
}

/** A colony's output per turn: { food (after eating), ore, science, grow (food needed), growIn (turns) }. */
export function colonyYields(state, colony) {
  const total = [0, 0, 0];
  for (const t of workedTiles(state, colony)) tileYields(state, t).forEach((v, k) => { total[k] += v; });
  total[0] += 2; // the colony tile always gives a little more
  total[1] += 1;
  for (const b of colony.buildings) BUILDINGS[b].yields.forEach((v, k) => { total[k] += v; });
  if (colony.buildings.includes('workshop') && hasTech(state, colony.owner, 'deepcore')) total[1] += 1;
  total[2] += 1 + Math.floor(colony.size / 2); // people do research
  if (colony.capital) {
    total[1] += 2;
    total[2] += 2;
  }
  total[1] = Math.max(0, total[1] - upkeepShare(state, colony));
  const bonus = colony.owner > 0 ? LEVELS[state.level] : 1;
  const food = total[0] - colony.size * 2;
  const grow = growthNeed(state, colony);
  return {
    food, ore: Math.round(total[1] * bonus), science: Math.round(total[2] * bonus), grow,
    growIn: food > 0 && colony.size < MAX_SIZE ? Math.ceil((grow - colony.food) / food) : 0
  };
}
/**
 * Upkeep: a faction supports two units per colony plus one per person for free; each unit over that costs one ore a
 * turn, taken from the biggest colonies first.
 */
export function upkeepOf(state, k) {
  const colonies = state.colonies.filter((c) => c.owner === k);
  const free = colonies.reduce((sum, c) => sum + 2 + c.size, 0);
  return Math.max(0, state.units.filter((u) => u.owner === k && u.type !== 'colonist').length - free);
}
function upkeepShare(state, colony) {
  const total = upkeepOf(state, colony.owner);
  if (!total) return 0;
  const colonies = state.colonies.filter((c) => c.owner === colony.owner).sort((a, b) => b.size - a.size || a.id - b.id);
  const rank = colonies.indexOf(colony);
  return Math.floor(total / colonies.length) + (rank < total % colonies.length ? 1 : 0);
}
const growthNeed = (state, colony) => Math.round((8 + colony.size * 5) * (hasTech(state, colony.owner, 'genetics') ? 0.67 : 1));

/** Science per turn of a faction. */
export const scienceOf = (state, k) => state.colonies.filter((c) => c.owner === k).reduce((sum, c) => sum + colonyYields(state, c).science, 0);

/* ---------- research ---------- */

/** Techs a faction may research now. */
export function availableTechs(state, k) {
  const known = state.factions[k].tech;
  return Object.keys(TECHS).filter((id) => !known.includes(id) && TECHS[id].needs.every((n) => known.includes(n)));
}
export const techCost = (state, k, id) => Math.round(TECH_COST[TECHS[id].tier] * (1 + 0.08 * Math.max(0, state.colonies.filter((c) => c.owner === k).length - 1)));

/* ---------- what can be built ---------- */

/** Has the faction a crystal field with an extractor in its territory (needed for tanks, walkers, the uplink)? */
export const hasCrystal = (state, k) => state.improvement.some((imp, i) => imp === 'extractor' && state.claim[i] === k);

/** What a colony may build now: unit types and buildings. */
export function buildOptions(state, colony) {
  const k = colony.owner;
  const units = Object.keys(UNITS).filter((type) => {
    const spec = UNITS[type];
    if (spec.wild || (spec.tech && !hasTech(state, k, spec.tech)) || (spec.crystal && !hasCrystal(state, k))) return false;
    if (spec.pop && colony.size < 2) return false;
    return true;
  });
  const buildings = Object.keys(BUILDINGS).filter((id) => {
    const spec = BUILDINGS[id];
    if (colony.buildings.includes(id) || !hasTech(state, k, spec.tech) || (spec.crystal && !hasCrystal(state, k))) return false;
    if (id === 'uplink' && state.colonies.some((c) => c.owner === k && c !== colony && c.build === 'uplink')) return false;
    return true;
  });
  return [...units, ...buildings];
}
export const costOf = (item) => (UNITS[item] ?? BUILDINGS[item])?.cost ?? 0;

/* ---------- movement ---------- */

const unitAt = (state, i) => state.units.find((u) => u.at === i);
export const colonyAt = (state, i) => state.colonies.find((c) => c.at === i);

/** Move cost into a tile for a unit (99: cannot enter). */
function stepCost(state, unit, i) {
  if (UNITS[unit.type].flies) return 1;
  return TERRAIN[state.terrain[i]].cost;
}
const hostile = (a, b) => a !== b;
/** Is tile i next to an enemy (a unit of another side)? Entering such a tile ends the move. */
const nearEnemy = (state, owner, i) => neighbours(state, i).some((n) => state.units.some((u) => u.at === n && hostile(u.owner, owner) && UNITS[u.type].attack > 0));

/**
 * Where a unit can go this turn: Map of tile → moves left after getting there. It cannot pass through other
 * units, stops next to an enemy, and may always take one step if it has not moved yet.
 */
export function reachable(state, unit) {
  const result = new Map([[unit.at, unit.moves]]);
  if (unit.moves <= 0) return result;
  const queue = [[unit.at, unit.moves]];
  while (queue.length) {
    const [at, left] = queue.shift();
    if (at !== unit.at && nearEnemy(state, unit.owner, at)) continue;
    for (const n of neighbours(state, at)) {
      const cost = stepCost(state, unit, n);
      if (cost >= 99) continue;
      const blocker = unitAt(state, n);
      if (blocker) continue;
      const colony = colonyAt(state, n);
      if (colony && colony.owner !== unit.owner && UNITS[unit.type].attack === 0) continue;
      // A first step is always allowed, even if it costs more than the moves left.
      const rest = left >= cost ? left - cost : at === unit.at && left === UNITS[unit.type].moves ? 0 : -1;
      if (rest < 0) continue;
      if ((result.get(n) ?? -1) >= rest) continue;
      result.set(n, rest);
      queue.push([n, rest]);
    }
  }
  return result;
}

/** A path for the unit to tile `to` over this turn's reachable tiles (start excluded), or null. */
export function pathTo(state, unit, to) {
  const reach = reachable(state, unit);
  if (!reach.has(to) || to === unit.at) return null;
  // Walk back from the target through neighbours that had more moves left.
  const path = [to];
  let at = to;
  for (let guard = 0; guard < 30 && at !== unit.at; guard += 1) {
    const prev = neighbours(state, at).filter((n) => reach.has(n) && (n === unit.at || reach.get(n) > reach.get(at)))
      .sort((a, b) => (a === unit.at ? -1 : b === unit.at ? 1 : reach.get(b) - reach.get(a)))[0];
    if (prev === undefined) return null;
    if (prev !== unit.at) path.unshift(prev);
    at = prev;
  }
  return path;
}

/* ---------- combat ---------- */

const strength = (state, unit, role, at) => {
  const spec = UNITS[unit.type];
  let value = (role === 'attack' ? spec.attack : spec.defense) * (0.5 + unit.hp / 20) * (unit.vet ? 1.25 : 1);
  if (role === 'defend') {
    if (!spec.flies) value *= TERRAIN[state.terrain[at]].defense;
    if (unit.fortified) value *= 1.25;
    const colony = colonyAt(state, at);
    if (colony && colony.owner === unit.owner) value *= colony.buildings.includes('shield') ? 2 : 1.25;
  }
  return value;
};

/**
 * What an attack would do: { damage to the defender, retaliation to the attacker, kills, dies }. Ranged attacks
 * (artillery at range 2) are not answered.
 */
export function preview(state, attacker, defender) {
  const a = strength(state, attacker, 'attack', attacker.at);
  const d = Math.max(0.1, strength(state, defender, 'defend', defender.at));
  const damage = Math.max(1, Math.round((10 * a) / (a + d) * 0.95));
  const kills = damage >= defender.hp;
  const ranged = distance(state, attacker.at, defender.at) > 1;
  const answer = kills || ranged || UNITS[defender.type].attack === 0 ? 0 : Math.max(0, Math.round((10 * d) / (a + d) * 0.55));
  return { damage: Math.min(damage, defender.hp), retaliation: Math.min(answer, attacker.hp), kills, dies: answer >= attacker.hp };
}

/** Enemies this unit can attack from where it stands. */
export function targetsOf(state, unit) {
  const spec = UNITS[unit.type];
  if (!spec.attack || unit.moves <= 0 || unit.attacked) return [];
  return state.units.filter((u) => hostile(u.owner, unit.owner) && distance(state, unit.at, u.at) <= spec.range);
}

/* ---------- actions ---------- */

const clone = (state) => structuredClone(state);
const unitById = (state, id) => state.units.find((u) => u.id === id);
function say(state, k, text) {
  state.log.push({ turn: state.turn, to: k, text });
  if (state.log.length > 60) state.log.shift();
}

/** Moves a unit along to tile `to` (this turn's reach). Ruins are explored on the way in. */
export function moveUnit(state, id, to) {
  const next = clone(state);
  return doMove(next, unitById(next, id), to) ? next : null;
}
function doMove(state, unit, to) {
  if (!unit) return false;
  const path = pathTo(state, unit, to);
  if (!path) return false;
  const reach = reachable(state, unit);
  unit.moves = reach.get(to);
  unit.at = to;
  unit.fortified = false;
  unit.task = null;
  const colony = colonyAt(state, to);
  if (colony && colony.owner !== unit.owner && unit.owner >= 0) capture(state, colony, unit.owner);
  if (state.feature[to] === 'ruins' && unit.owner >= 0) exploreRuins(state, unit);
  if (unit.owner >= 0) reveal(state, unit.owner);
  return true;
}

function exploreRuins(state, unit) {
  state.feature[unit.at] = '';
  const k = unit.owner;
  const faction = state.factions[k];
  const roll = (state.turn * 31 + unit.at * 17 + unit.id) % 4;
  if (roll === 0 && faction.research) {
    faction.progress += 25;
    say(state, k, 'The ruins hold old records: +25 research.');
  } else if (roll === 1) {
    const home = nearestColony(state, k, unit.at);
    if (home) {
      home.progress += 25;
      say(state, k, 'Salvage from the ruins: +25 ore for ' + home.name + '.');
    }
  } else if (roll === 2) {
    const at = within(state, unit.at, 2).find((t) => passableLand(state, t) && !unitAt(state, t));
    if (at === undefined) return;
    addUnit(state, 'scout', k, at);
    say(state, k, 'A lost survey crew joins you from the ruins: a free Scout.');
  } else {
    const explored = faction.explored.split('');
    for (const t of within(state, unit.at, 5)) explored[t] = '1';
    faction.explored = explored.join('');
    say(state, k, 'A map in the ruins shows the land around.');
  }
}
const freeNear = (state, at) => within(state, at, 2).find((t) => passableLand(state, t) && !unitAt(state, t));
const nearestColony = (state, k, at) => state.colonies.filter((c) => c.owner === k).sort((a, b) => distance(state, a.at, at) - distance(state, b.at, at))[0];

function capture(state, colony, k) {
  const was = colony.owner;
  colony.owner = k;
  colony.size = Math.max(1, colony.size - 1);
  colony.build = k === 0 ? '' : 'trooper';
  colony.progress = 0;
  colony.buildings = colony.buildings.filter((b) => b !== 'shield' && b !== 'uplink');
  colony.capital = false;
  for (let t = 0; t < state.claim.length; t += 1) if (state.claim[t] === was && distance(state, t, colony.at) <= 2) state.claim[t] = -1;
  claimAround(state, colony);
  say(state, k, 'You take ' + colony.name + '.');
  say(state, was, state.factions[k].name + ' takes ' + colony.name + '.');
  checkFactions(state);
}

/** Attacks the unit on tile `to` (in range). Melee winners move in when the tile is empty after the fight. */
export function attack(state, id, to) {
  const next = clone(state);
  return doAttack(next, unitById(next, id), to) ? next : null;
}
function doAttack(state, unit, to) {
  const defender = unitAt(state, to);
  if (!unit || !defender || !targetsOf(state, unit).includes(defender)) return false;
  const result = preview(state, unit, defender);
  defender.hp -= result.damage;
  unit.hp -= result.retaliation;
  unit.moves = 0;
  unit.attacked = true;
  unit.fortified = false;
  const names = [unit.owner >= 0 ? state.factions[unit.owner].name : 'Xenos', defender.owner >= 0 ? state.factions[defender.owner].name : 'xenos'];
  if (defender.hp <= 0) {
    state.units = state.units.filter((u) => u !== defender);
    unit.kills += 1;
    if (unit.kills >= 2 && !unit.vet) unit.vet = true;
    if (defender.owner >= 0) say(state, defender.owner, 'Your ' + UNITS[defender.type].name + ' is destroyed by ' + names[0] + '.');
    if (unit.owner >= 0) say(state, unit.owner, 'Your ' + UNITS[unit.type].name + ' destroys ' + (defender.owner >= 0 ? 'a ' + names[1] : 'a xeno') + ' ' + UNITS[defender.type].name + '.');
    // Melee: take the tile (and a colony on it).
    if (UNITS[unit.type].range === 1 && unit.hp > 0 && stepCost(state, unit, to) < 99 && !unitAt(state, to)) {
      unit.at = to;
      const colony = colonyAt(state, to);
      if (colony && colony.owner !== unit.owner && unit.owner >= 0 && !UNITS[unit.type].flies) capture(state, colony, unit.owner);
      if (unit.owner >= 0) reveal(state, unit.owner);
    }
  }
  if (unit.hp <= 0) {
    state.units = state.units.filter((u) => u !== unit);
    if (unit.owner >= 0) say(state, unit.owner, 'Your ' + UNITS[unit.type].name + ' is lost in the attack.');
  }
  return true;
}

/** Founds a colony with a colonist where it stands. */
export function found(state, id) {
  const next = clone(state);
  const unit = unitById(next, id);
  if (!unit || unit.type !== 'colonist' || unit.moves <= 0 || siteValue(next, unit.at, unit.owner) < 0) return null;
  const colony = foundColony(next, unit.owner, unit.at);
  next.units = next.units.filter((u) => u !== unit);
  reveal(next, unit.owner);
  say(next, unit.owner, colony.name + ' is founded.');
  return next;
}

/** An engineer starts building an improvement on its tile (it works on it at the end of each turn). */
export function improve(state, id, kind) {
  const next = clone(state);
  const unit = unitById(next, id);
  const spec = IMPROVEMENTS[kind];
  if (!unit || unit.type !== 'engineer' || !spec || !hasTech(next, unit.owner, spec.tech) || !spec.on(next, unit.at)) return null;
  if (next.claim[unit.at] !== unit.owner || next.improvement[unit.at] === kind || colonyAt(next, unit.at)) return null;
  unit.task = { kind, turns: spec.turns };
  unit.moves = 0;
  unit.fortified = false;
  return next;
}
/** Improvements an engineer could start where it stands. */
export function improvementsFor(state, unit) {
  if (unit.type !== 'engineer' || state.claim[unit.at] !== unit.owner || colonyAt(state, unit.at)) return [];
  return Object.keys(IMPROVEMENTS).filter((kind) => IMPROVEMENTS[kind].on(state, unit.at) && hasTech(state, unit.owner, IMPROVEMENTS[kind].tech) &&
    state.improvement[unit.at] !== kind);
}

/** Fortify (defence +25 % until it moves) or just skip: the unit spends its turn. */
export function fortify(state, id) {
  const next = clone(state);
  const unit = unitById(next, id);
  if (!unit) return null;
  unit.fortified = UNITS[unit.type].attack > 0;
  unit.moves = 0;
  return next;
}

export function disband(state, id) {
  const next = clone(state);
  const unit = unitById(next, id);
  if (!unit) return null;
  next.units = next.units.filter((u) => u !== unit);
  return next;
}

/** Sets what a colony builds (a unit type or a building), keeping the ore already in it. */
export function setBuild(state, colonyId, item) {
  const next = clone(state);
  const colony = next.colonies.find((c) => c.id === colonyId);
  if (!colony || !buildOptions(next, colony).includes(item)) return null;
  colony.build = item;
  return next;
}
export function setFocus(state, colonyId, focus) {
  const next = clone(state);
  const colony = next.colonies.find((c) => c.id === colonyId);
  if (!colony || !FOCUS[focus]) return null;
  colony.focus = focus;
  return next;
}
export function setResearch(state, k, tech) {
  const next = clone(state);
  if (!availableTechs(next, k).includes(tech)) return null;
  next.factions[k].research = tech;
  return next;
}

/* ---------- turns ---------- */

/** Units of faction k with moves left that have nothing to do yet (for "next unit"). */
export const idleUnits = (state, k) => state.units.filter((u) => u.owner === k && u.moves > 0 && !u.fortified && !u.task);

/**
 * Ends the person's turn: the computer players move, every faction's colonies produce and grow, research advances,
 * engineers build, units heal, xenos roam, and the next turn starts. Returns the new state.
 */
export function endTurn(state) {
  const next = clone(state);
  for (let k = 1; k < next.factions.length && !next.over; k += 1) if (next.factions[k].alive) aiTurn(next, k);
  if (!next.over) wildTurn(next);
  for (let k = 0; k < next.factions.length && !next.over; k += 1) if (next.factions[k].alive) upkeep(next, k);
  checkFactions(next);
  if (!next.over) {
    next.turn += 1;
    if (next.turn > next.maxTurns) finishOnScore(next);
  }
  for (const unit of next.units) {
    unit.moves = UNITS[unit.type].moves;
    unit.attacked = false;
  }
  for (let k = 0; k < next.factions.length; k += 1) {
    next.factions[k].score = scoreOf(next, k);
    if (next.factions[k].alive) reveal(next, k);
  }
  return next;
}

function upkeep(state, k) {
  const faction = state.factions[k];
  // Research.
  if (!faction.research || !availableTechs(state, k).includes(faction.research)) faction.research = k === 0 ? '' : aiResearch(state, k);
  if (faction.research) {
    faction.progress += scienceOf(state, k);
    const cost = techCost(state, k, faction.research);
    if (faction.progress >= cost) {
      faction.progress -= cost;
      faction.tech.push(faction.research);
      say(state, k, 'Research done: ' + TECHS[faction.research].name + ' — ' + TECHS[faction.research].text + '.');
      faction.research = k === 0 ? '' : aiResearch(state, k);
    }
  } else faction.progress += scienceOf(state, k); // kept until something is chosen
  // Colonies.
  for (const colony of state.colonies.filter((c) => c.owner === k)) {
    const out = colonyYields(state, colony);
    colony.food += out.food;
    if (colony.food >= out.grow && colony.size < MAX_SIZE) {
      colony.food = 0;
      colony.size += 1;
      claimAround(state, colony);
      if (colony.size === 3) say(state, k, colony.name + ' grows to size 3 and claims more land.');
    } else if (colony.food < 0) {
      if (colony.size > 1) {
        colony.size -= 1;
        say(state, k, colony.name + ' is starving and shrinks.');
      }
      colony.food = 0;
    }
    if (!colony.build && k > 0) colony.build = aiBuild(state, colony);
    if (colony.build) {
      colony.progress += out.ore;
      const cost = costOf(colony.build);
      if (colony.progress >= cost && completeBuild(state, colony)) colony.progress -= cost;
    } else colony.progress += out.ore;
  }
  // Engineers at work, units healing.
  for (const unit of state.units.filter((u) => u.owner === k)) {
    if (unit.task) {
      unit.task.turns -= 1;
      if (unit.task.turns <= 0) {
        state.improvement[unit.at] = unit.task.kind;
        say(state, k, IMPROVEMENTS[unit.task.kind].name + ' built.');
        unit.task = null;
      }
    }
    const colony = colonyAt(state, unit.at);
    const home = colony && colony.owner === k;
    if (unit.hp < 10 && (unit.moves === UNITS[unit.type].moves || home)) {
      unit.hp = Math.min(10, unit.hp + (home ? (colony.buildings.includes('shield') ? 5 : 3) : 2));
    }
  }
}

function completeBuild(state, colony) {
  const item = colony.build;
  const k = colony.owner;
  if (UNITS[item]) {
    const at = unitAt(state, colony.at) ? freeNear(state, colony.at) : colony.at;
    if (at === undefined || unitAt(state, at)) return false; // no room: wait
    if (UNITS[item].pop) {
      if (colony.size < 2) return false;
      colony.size -= 1;
    }
    addUnit(state, item, k, at);
    say(state, k, colony.name + ' built a ' + UNITS[item].name + '.');
    // You keep building the same unit until you change it (a colonist costs a person, so it is not repeated).
    colony.build = k === 0 ? (UNITS[item].pop ? '' : item) : aiBuild(state, colony);
    return true;
  }
  colony.buildings.push(item);
  say(state, k, colony.name + ' built the ' + BUILDINGS[item].name + '.');
  colony.build = k === 0 ? '' : aiBuild(state, colony);
  if (item === 'uplink') {
    state.over = true;
    state.winner = k;
    state.victory = 'uplink';
    say(state, -1, state.factions[k].name + ' completes the Uplink.');
  }
  return true;
}

function checkFactions(state) {
  state.factions.forEach((faction, k) => {
    if (faction.alive && !state.colonies.some((c) => c.owner === k)) {
      faction.alive = false;
      state.units = state.units.filter((u) => u.owner !== k);
      say(state, -1, faction.name + ' is gone from the planet.');
    }
  });
  const alive = state.factions.map((f, k) => (f.alive ? k : -1)).filter((k) => k >= 0);
  if (!state.over && alive.length === 1) {
    state.over = true;
    state.winner = alive[0];
    state.victory = 'conquest';
  }
  if (!state.over && !state.factions[0].alive) {
    state.over = true;
    state.winner = alive.sort((a, b) => scoreOf(state, b) - scoreOf(state, a))[0];
    state.victory = 'conquest';
  }
}

/** Score: people, colonies, techs, wonders. */
export function scoreOf(state, k) {
  const colonies = state.colonies.filter((c) => c.owner === k);
  return colonies.reduce((sum, c) => sum + c.size * 3 + 5 + c.buildings.length * 2, 0) + state.factions[k].tech.length * 6 +
    state.improvement.filter((imp, i) => imp && state.claim[i] === k).length;
}
function finishOnScore(state) {
  state.over = true;
  state.turn = state.maxTurns;
  state.victory = 'score';
  state.winner = state.factions.map((f, k) => k).filter((k) => state.factions[k].alive).sort((a, b) => scoreOf(state, b) - scoreOf(state, a))[0];
}

/* ---------- xenos ---------- */

function wildTurn(state) {
  // Nests send out a beast now and then, while few are about.
  state.nestTimer -= 1;
  if (state.nestTimer <= 0) {
    state.nestTimer = 7;
    const wild = state.units.filter((u) => u.owner < 0).length;
    for (let i = 0; i < state.w * state.h && wild < 2 + state.factions.length; i += 1) {
      if (state.feature[i] === 'nest' && !unitAt(state, i) && (i * 13 + state.turn) % 3 === 0) {
        addUnit(state, 'xeno', -1, i);
        break;
      }
    }
  }
  for (const beast of state.units.filter((u) => u.owner < 0)) {
    beast.moves = UNITS.xeno.moves;
    beast.attacked = false;
    const prey = targetsOf(state, beast).sort((a, b) => a.hp - b.hp)[0];
    if (prey && preview(state, beast, prey).damage >= 3) {
      doAttack(state, beast, prey.at);
      continue;
    }
    // Roam towards the nearest colony or unit within 6 steps, else wander.
    const near = state.units.filter((u) => u.owner >= 0 && distance(state, u.at, beast.at) <= 6).sort((a, b) => distance(state, a.at, beast.at) - distance(state, b.at, beast.at))[0];
    const reach = [...reachable(state, beast).keys()].filter((t) => t !== beast.at && !colonyAt(state, t));
    if (!reach.length) continue;
    const goal = near ? near.at : beast.at;
    reach.sort((a, b) => distance(state, a, goal) - distance(state, b, goal));
    const to = near ? reach[0] : reach[(state.turn + beast.id) % reach.length];
    doMove(state, beast, to);
    const after = targetsOf(state, beast)[0];
    if (after && beast.moves > 0) doAttack(state, beast, after.at);
  }
}

/* ---------- computer players ---------- */

const PRIORITY = ['mining', 'agronomy', 'hover', 'survey', 'ballistics', 'xenobiology', 'armor', 'shields', 'deepcore', 'genetics', 'flight', 'robotics', 'quantum'];
function aiResearch(state, k) {
  const options = availableTechs(state, k);
  if (!options.length) return '';
  return PRIORITY.find((t) => options.includes(t)) ?? options[0];
}

const military = (type) => UNITS[type].attack > 0 && !UNITS[type].wild && type !== 'scout';
const powerOf = (state, k) => state.units.filter((u) => u.owner === k && military(u.type)).reduce((sum, u) => sum + (UNITS[u.type].attack + UNITS[u.type].defense) * u.hp / 10, 0);
function bestUnit(state, colony, role) {
  const options = buildOptions(state, colony).filter((item) => UNITS[item] && military(item));
  const rate = (type) => (role === 'defend' ? UNITS[type].defense * 2 + UNITS[type].attack : UNITS[type].attack * 2 + UNITS[type].defense + UNITS[type].moves) / Math.sqrt(UNITS[type].cost);
  return options.sort((a, b) => rate(b) - rate(a))[0] ?? 'trooper';
}

function aiBuild(state, colony) {
  const k = colony.owner;
  const options = buildOptions(state, colony);
  const mine = state.colonies.filter((c) => c.owner === k);
  const units = state.units.filter((u) => u.owner === k);
  const defenders = units.filter((u) => u.at === colony.at && military(u.type)).length;
  const threat = state.units.some((u) => u.owner !== k && (military(u.type) || u.owner < 0) && distance(state, u.at, colony.at) <= 4);
  if (options.includes('uplink')) return 'uplink';
  if (defenders === 0 || (threat && defenders < 2)) return bestUnit(state, colony, 'defend');
  const overLimit = upkeepOf(state, k) > 0;
  const colonists = units.filter((u) => u.type === 'colonist').length;
  const sites = mine.length < 7 && hasSiteNear(state, k, colony.at);
  if (sites && colonists === 0 && colony.size >= 2 && options.includes('colonist') && mine.length < 2 + state.turn / 12) return 'colonist';
  if (units.filter((u) => u.type === 'engineer').length < Math.min(4, Math.ceil(mine.length / 2)) && state.turn > 3) return 'engineer';
  // Now and then a ranged or flying unit, so the army is not all of one kind.
  const army = units.filter((u) => military(u.type));
  for (const type of ['artillery', 'drone']) {
    if (options.includes(type) && army.length >= 4 && army.filter((u) => u.type === type).length < army.length / 5) return type;
  }
  if (units.filter((u) => u.type === 'scout').length === 0 && state.turn < 30) return 'scout';
  for (const b of ['workshop', 'hydroponics', 'lab', 'shield']) if (options.includes(b) && (b !== 'shield' || threat || colony.capital)) return b;
  if (overLimit) {
    if (colony.size >= 3 && options.includes('colonist') && sites) return 'colonist';
    const building = options.find((item) => BUILDINGS[item]);
    if (building) return building;
  }
  const enemies = state.factions.map((f, j) => j).filter((j) => j !== k && state.factions[j].alive);
  const strongest = Math.max(0, ...enemies.map((j) => powerOf(state, j)));
  if (powerOf(state, k) < strongest * 1.3 + 6 || state.turn > 25) return bestUnit(state, colony, 'attack');
  return colony.size >= 3 && options.includes('colonist') && sites ? 'colonist' : bestUnit(state, colony, 'attack');
}
function hasSiteNear(state, k, at) {
  return within(state, at, 6).some((t) => isExplored(state, k, t) && siteValue(state, t, k) > 18);
}

function aiTurn(state, k) {
  for (const unit of state.units.filter((u) => u.owner === k)) {
    if (!state.units.includes(unit) || state.over) continue;
    unit.moves = UNITS[unit.type].moves;
    unit.attacked = false;
    if (unit.type === 'colonist') aiColonist(state, unit);
    else if (unit.type === 'engineer') aiEngineer(state, unit);
    else if (unit.type === 'scout') aiScout(state, unit);
    else aiSoldier(state, unit);
  }
  for (const colony of state.colonies.filter((c) => c.owner === k)) {
    const options = buildOptions(state, colony);
    if (!colony.build || !options.includes(colony.build)) colony.build = aiBuild(state, colony);
    // Feed small colonies, push science once settled.
    colony.focus = colony.size < 3 ? 'food' : colony.buildings.includes('lab') ? 'science' : 'balanced';
  }
}

/** Steps from tile `from` to every tile over land (or anywhere, for fliers), ignoring units; Infinity: no way. */
function stepsFrom(state, from, flies = false) {
  const steps = Array(state.w * state.h).fill(Infinity);
  steps[from] = 0;
  const queue = [from];
  for (let head = 0; head < queue.length; head += 1) {
    const at = queue[head];
    for (const n of neighbours(state, at)) {
      if (steps[n] !== Infinity || (!flies && !passableLand(state, n))) continue;
      steps[n] = steps[at] + 1;
      queue.push(n);
    }
  }
  return steps;
}

/** Moves a unit as far as it can towards a goal tile this turn, around lakes and mountains. */
function stepToward(state, unit, goal) {
  const reach = reachable(state, unit);
  const field = stepsFrom(state, goal, UNITS[unit.type].flies);
  let best = unit.at;
  let bestD = field[unit.at];
  for (const t of reach.keys()) {
    const d = field[t];
    if (d < bestD || (d === bestD && reach.get(t) > (reach.get(best) ?? -1))) {
      best = t;
      bestD = d;
    }
  }
  if (best !== unit.at) doMove(state, unit, best);
}

function aiColonist(state, unit) {
  const k = unit.owner;
  if (siteValue(state, unit.at, k) > 18 && !nearEnemy(state, k, unit.at)) {
    const colony = foundColony(state, k, unit.at);
    state.units = state.units.filter((u) => u !== unit);
    reveal(state, k);
    colony.build = aiBuild(state, colony);
    return;
  }
  let goal = -1;
  let best = -Infinity;
  const steps = stepsFrom(state, unit.at);
  for (let t = 0; t < state.w * state.h; t += 1) {
    if (!isExplored(state, k, t) || steps[t] === Infinity) continue;
    const value = siteValue(state, t, k);
    if (value < 18) continue;
    const score = value - steps[t] * 2.2;
    if (score > best) {
      best = score;
      goal = t;
    }
  }
  if (goal >= 0) stepToward(state, unit, goal);
}

function aiEngineer(state, unit) {
  if (unit.task) return;
  const k = unit.owner;
  const here = improvementsFor(state, unit);
  if (here.length && !state.improvement[unit.at]) {
    const kind = ['extractor', 'mine', 'farm'].find((x) => here.includes(x));
    unit.task = { kind, turns: IMPROVEMENTS[kind].turns };
    unit.moves = 0;
    return;
  }
  let goal = -1;
  let best = -Infinity;
  const steps = stepsFrom(state, unit.at);
  for (let t = 0; t < state.claim.length; t += 1) {
    if (state.claim[t] !== k || state.improvement[t] || colonyAt(state, t) || steps[t] === Infinity || (unitAt(state, t) && unitAt(state, t) !== unit)) continue;
    const kinds = Object.keys(IMPROVEMENTS).filter((kind) => IMPROVEMENTS[kind].on(state, t) && hasTech(state, k, IMPROVEMENTS[kind].tech));
    if (!kinds.length) continue;
    const score = (kinds.includes('extractor') ? 12 : kinds.includes('mine') ? 8 : 6) - steps[t];
    if (score > best) {
      best = score;
      goal = t;
    }
  }
  if (goal >= 0) stepToward(state, unit, goal);
}

function aiScout(state, unit) {
  const k = unit.owner;
  // Ruins first, else the nearest unexplored tile.
  let goal = -1;
  let best = Infinity;
  const steps = stepsFrom(state, unit.at);
  for (let t = 0; t < state.w * state.h; t += 1) {
    const unknown = !isExplored(state, k, t);
    const ruins = isExplored(state, k, t) && state.feature[t] === 'ruins';
    if ((!unknown && !ruins) || steps[t] === Infinity) continue;
    const d = steps[t] - (ruins ? 4 : 0);
    if (d < best) {
      best = d;
      goal = t;
    }
  }
  if (goal >= 0) stepToward(state, unit, goal);
  else aiSoldier(state, unit);
}

function aiSoldier(state, unit) {
  const k = unit.owner;
  const hard = state.level === 'hard';
  // Attack the best target in reach, if the fight is worth it.
  const tryAttack = () => {
    const options = targetsOf(state, unit).map((target) => ({ target, p: preview(state, unit, target) }))
      .filter(({ p }) => !p.dies && (p.kills || p.damage >= p.retaliation + (hard ? 0 : 1)))
      .sort((a, b) => Number(b.p.kills) - Number(a.p.kills) || b.p.damage - b.p.retaliation - (a.p.damage - a.p.retaliation));
    if (!options.length) return false;
    doAttack(state, unit, options[0].target.at);
    return true;
  };
  if (tryAttack()) return;
  // Wounded: go home to heal.
  const home = nearestColony(state, k, unit.at);
  if (unit.hp <= 4 && home) {
    if (unit.at !== home.at) stepToward(state, unit, home.at);
    return;
  }
  // Keep one defender in every colony.
  const colonyHere = colonyAt(state, unit.at);
  if (colonyHere && colonyHere.owner === k && state.units.filter((u) => u.at === unit.at && u.owner === k).length === 1) {
    const guards = state.units.filter((u) => u.owner === k && military(u.type) && u !== unit && colonyAt(state, u.at)?.id === colonyHere.id);
    if (!guards.length && (UNITS[unit.type].defense >= UNITS[unit.type].attack || state.turn < 20)) {
      unit.fortified = true;
      return;
    }
  }
  const empty = state.colonies.find((c) => c.owner === k && !state.units.some((u) => u.at === c.at && u.owner === k) &&
    distance(state, c.at, unit.at) <= 5);
  if (empty && UNITS[unit.type].defense >= 3) {
    stepToward(state, unit, empty.at);
    if (unit.at === empty.at) unit.fortified = true;
    return;
  }
  // Go for the nearest known enemy colony once strong enough, else the nearest wild beast or enemy unit nearby.
  const army = powerOf(state, k);
  const targets = state.colonies.filter((c) => c.owner !== k && isExplored(state, k, c.at));
  const enemyPower = (owner) => powerOf(state, owner);
  const goal = targets.filter((c) => army > enemyPower(c.owner) * (hard ? 0.8 : 1) || state.turn > 60)
    .sort((a, b) => distance(state, a.at, unit.at) - distance(state, b.at, unit.at))[0];
  const prey = state.units.filter((u) => u.owner !== k && distance(state, u.at, unit.at) <= 5).sort((a, b) => distance(state, a.at, unit.at) - distance(state, b.at, unit.at))[0];
  const to = prey?.at ?? goal?.at;
  if (to === undefined) {
    if (home && distance(state, unit.at, home.at) > 2) stepToward(state, unit, home.at);
    else unit.fortified = true;
    return;
  }
  stepToward(state, unit, to);
  if (unit.moves > 0) tryAttack();
}

/** The computer plays faction k's units and colonies for one turn (used for testing, and for a hand-off). */
export function autoTurn(state, k) {
  const next = clone(state);
  if (next.factions[k]?.alive) aiTurn(next, k);
  if (!next.factions[k].research) next.factions[k].research = aiResearch(next, k);
  for (const colony of next.colonies) if (colony.owner === k) colony.build = aiBuild(next, colony);
  return next;
}

/* ---------- saves ---------- */

/** Checks a saved game enough that the page cannot break on it. */
export function validState(raw) {
  if (!raw || typeof raw !== 'object' || raw.version !== 1 || !SIZES[raw.size]) return false;
  const n = raw.w * raw.h;
  if (!Number.isInteger(raw.w) || !Number.isInteger(raw.h) || typeof raw.terrain !== 'string' || raw.terrain.length !== n) return false;
  if (![...raw.terrain].every((t) => TERRAIN[t])) return false;
  for (const key of ['feature', 'improvement', 'claim']) if (!Array.isArray(raw[key]) || raw[key].length !== n) return false;
  if (!Array.isArray(raw.factions) || raw.factions.length < 2 || raw.factions.length > 4) return false;
  if (!raw.factions.every((f) => f && typeof f.explored === 'string' && f.explored.length === n && Array.isArray(f.tech))) return false;
  if (!Array.isArray(raw.colonies) || !raw.colonies.every((c) => c && Number.isInteger(c.at) && c.at >= 0 && c.at < n && c.owner >= 0 && c.owner < raw.factions.length)) return false;
  if (!Array.isArray(raw.units) || !raw.units.every((u) => u && UNITS[u.type] && Number.isInteger(u.at) && u.at >= 0 && u.at < n)) return false;
  return Number.isInteger(raw.turn) && raw.turn >= 1;
}
