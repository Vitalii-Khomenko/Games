// Colonies: the hex map (SVG), selection and orders, the colony and research panels, turns, records. The rules and
// the computer factions live in core.js; the sprites are pictures embedded by the build (assets/, GAME_ASSETS).
import {
  BUILDINGS, FOCUSES, IMPROVEMENTS, LEVELS, MAX_SIZE, SIZES, TECHS, TERRAIN, UNITS, attack, availableTechs, buildOptions, colonyAt,
  colonyYields, costOf, disband, endTurn, fortify, found, idleUnits, improve, improvementsFor, isExplored, moveUnit, newGame, preview,
  reachable, scienceOf, scoreOf, setBuild, setFocus, setResearch, siteValue, targetsOf, techCost, tileYields, upkeepOf, validState, visibleSet
} from './core.js';
import { randomSeed } from '../../../shared/kit.js';
import {
  bindSegmented, createNode, createSvg, dialogOpen, initPage, openDialog, playTones, setSegmented, setStatus, storageGet, storageSet, vibrate
} from '../../../shared/game.js';

const SAVE_KEY = 'games.colonies.save';
const SETTINGS_KEY = 'games.colonies.settings';
const BEST_KEY = 'games.colonies.best';
const $ = (id) => document.getElementById(id);
const ART = typeof GAME_ASSETS === 'object' ? GAME_ASSETS : {};
const YIELD_NAMES = ['food', 'ore', 'science'];

const storedSettings = storageGet(SETTINGS_KEY, {});
const settings = {
  size: 'small', level: 'normal', confirm: true, grid: false, sound: true, zoom: 0,
  ...(storedSettings && typeof storedSettings === 'object' ? storedSettings : {})
};
if (!SIZES[settings.size]) settings.size = 'small';
if (!LEVELS[settings.level]) settings.level = 'normal';
for (const key of ['confirm', 'grid', 'sound']) if (typeof settings[key] !== 'boolean') settings[key] = key !== 'grid';
if (!Number.isInteger(settings.zoom) || settings.zoom < 0 || settings.zoom > 3) settings.zoom = 0;
const saveSettings = () => storageSet(SETTINGS_KEY, settings);

function readBest() {
  const raw = storageGet(BEST_KEY, {});
  const count = (value) => (Number.isInteger(value) && value >= 0 ? value : 0);
  return { played: count(raw?.played), won: count(raw?.won), lost: count(raw?.lost), bestScore: count(raw?.bestScore), fastest: count(raw?.fastest) };
}
const best = readBest();

const game = { state: null, counted: false, finished: false };
const view = { selected: null, colony: null, tile: -1, aim: -1 }; // selected unit id, colony id, tile, enemy tile aimed at

/* ---------- sounds ---------- */

const SOUNDS = {
  select: [{ frequency: 660, ms: 30, type: 'sine', gain: 0.03 }],
  move: [{ frequency: 360, slide: 520, ms: 90, type: 'triangle', gain: 0.035 }],
  hit: [{ frequency: 160, slide: 70, ms: 160, type: 'sawtooth', gain: 0.04 }, { frequency: 90, ms: 120, at: 80, type: 'square', gain: 0.03 }],
  kill: [{ frequency: 200, slide: 60, ms: 260, type: 'sawtooth', gain: 0.045 }, { frequency: 640, ms: 80, at: 200, type: 'triangle', gain: 0.035 }],
  found: [{ frequency: 523, ms: 90 }, { frequency: 784, ms: 140, at: 90 }],
  build: [{ frequency: 440, ms: 50, type: 'square', gain: 0.025 }, { frequency: 660, ms: 60, at: 60, type: 'square', gain: 0.025 }],
  turn: [{ frequency: 330, ms: 80, type: 'triangle', gain: 0.03 }, { frequency: 494, ms: 120, at: 80, type: 'triangle', gain: 0.03 }],
  nope: [{ frequency: 180, ms: 90, type: 'square', gain: 0.025 }],
  win: [{ frequency: 523, ms: 120 }, { frequency: 659, ms: 120, at: 110 }, { frequency: 784, ms: 120, at: 220 }, { frequency: 1047, ms: 160, at: 330 }, { frequency: 1319, ms: 420, at: 480 }],
  lose: [{ frequency: 392, ms: 180, type: 'triangle' }, { frequency: 330, ms: 180, at: 170, type: 'triangle' }, { frequency: 262, ms: 420, at: 340, type: 'triangle' }]
};
function sound(name) {
  if (settings.sound) playTones(SOUNDS[name]);
}

/* ---------- map geometry ---------- */

const R = 24; // hex radius in map units
const HW = Math.sqrt(3) * R; // hex width
const ZOOMS = [1, 1.5, 2, 3];
const svg = $('map');
const scroller = $('mapScroll');
const centerOf = (i) => {
  const { w } = game.state;
  const x = i % w;
  const y = Math.floor(i / w);
  return [HW * (x + 0.5 + (y & 1) * 0.5), R + y * 1.5 * R];
};
const CORNERS = Array.from({ length: 6 }, (_, k) => {
  const a = Math.PI / 180 * (60 * k - 30);
  return [Math.cos(a), Math.sin(a)];
});
const hexPoints = (cx, cy, r = R) => CORNERS.map(([dx, dy]) => (cx + dx * r).toFixed(1) + ',' + (cy + dy * r).toFixed(1)).join(' ');

/** A sprite: the picture when it is there, else a lettered disc. */
function sprite(name, cx, cy, size, label) {
  if (ART[name]) return createSvg('image', { href: ART[name], x: cx - size / 2, y: cy - size / 2, width: size, height: size, class: 'sprite' });
  const g = createSvg('g', { class: 'glyph ' + name });
  g.append(createSvg('circle', { cx, cy, r: size * 0.32 }));
  const text = createSvg('text', { x: cx, y: cy + size * 0.12 });
  text.textContent = label;
  g.append(text);
  return g;
}

/* ---------- the map, built per game ---------- */

const layers = {};
let tiles = []; // per tile: { hex, claim, deco }

function buildMap() {
  const { state } = game;
  const width = HW * (state.w + 0.5);
  const height = R * (1.5 * state.h + 0.5);
  svg.setAttribute('viewBox', '0 0 ' + width.toFixed(1) + ' ' + height.toFixed(1));
  svg.dataset.w = String(width);
  svg.replaceChildren();
  for (const name of ['ground', 'deco', 'claims', 'borders', 'marks', 'places', 'units', 'fog', 'top']) {
    layers[name] = createSvg('g', { class: 'layer-' + name });
    svg.append(layers[name]);
  }
  tiles = [];
  for (let i = 0; i < state.w * state.h; i += 1) {
    const [cx, cy] = centerOf(i);
    const hex = createSvg('polygon', { points: hexPoints(cx, cy), class: 'hex', 'data-tile': String(i) });
    const claim = createSvg('polygon', { points: hexPoints(cx, cy, R * 0.98), class: 'claim' });
    const deco = createSvg('g', {});
    const fog = createSvg('polygon', { points: hexPoints(cx, cy, R + 0.6), class: 'fog' });
    layers.ground.append(hex);
    layers.claims.append(claim);
    layers.deco.append(deco);
    layers.fog.append(fog);
    tiles.push({ hex, claim, deco, fog, decoKey: '' });
  }
  sizeMap();
}

/** Picks a zoom: the stored one, or the smallest that makes a hex at least 34 px wide. */
function sizeMap() {
  if (!game.state) return;
  const fit = scroller.clientWidth || 600;
  const width = Number(svg.dataset.w);
  if (!settings.zoom) {
    const k = ZOOMS.findIndex((z) => (fit * z) / (game.state.w + 0.5) >= 34);
    view.zoom = ZOOMS[k < 0 ? ZOOMS.length - 1 : k];
  } else view.zoom = ZOOMS[settings.zoom - 1];
  svg.style.width = Math.round(fit * view.zoom) + 'px';
  svg.style.height = Math.round((fit * view.zoom * Number(svg.viewBox.baseVal.height)) / width) + 'px';
  $('zoomOut').disabled = view.zoom === ZOOMS[0];
  $('zoomIn').disabled = view.zoom === ZOOMS[ZOOMS.length - 1];
}
function zoom(step) {
  const now = ZOOMS.indexOf(view.zoom);
  const next = Math.max(0, Math.min(ZOOMS.length - 1, now + step));
  if (next === now) return;
  const keep = view.selected !== null ? unitOf(view.selected)?.at : view.colony !== null ? colonyOf(view.colony)?.at : undefined;
  settings.zoom = next + 1;
  saveSettings();
  sizeMap();
  if (keep !== undefined) scrollToTile(keep, true);
}

/** Scrolls the map so tile i is in view (centred when `center`). */
function scrollToTile(i, center = false) {
  const [cx, cy] = centerOf(i);
  const scale = svg.clientWidth / Number(svg.dataset.w);
  const x = cx * scale;
  const y = cy * scale;
  const { clientWidth: vw, clientHeight: vh, scrollLeft, scrollTop } = scroller;
  const margin = 60;
  if (center || x < scrollLeft + margin || x > scrollLeft + vw - margin || y < scrollTop + margin || y > scrollTop + vh - margin) {
    scroller.scrollTo({ left: x - vw / 2, top: y - vh / 2, behavior: 'auto' });
  }
}

/* ---------- drawing ---------- */

const unitOf = (id) => game.state.units.find((u) => u.id === id);
const colonyOf = (id) => game.state.colonies.find((c) => c.id === id);
const factionName = (k) => (k < 0 ? 'Xenos' : k === 0 ? 'You' : game.state.factions[k].name);
const TERRAIN_SPRITE = { f: 'forest', h: 'hills', m: 'mountain', c: 'crater' };
const LETTERS = {
  scout: 'S', engineer: 'E', colonist: 'C', trooper: 'T', raider: 'R', artillery: 'A', tank: 'K', drone: 'D', walker: 'W', xeno: 'X',
  ore: '◆', crystal: '✦', ruins: '?', nest: '!', farm: '≡', mine: '⚒', extractor: '✧', forest: '♣', hills: '^', mountain: '▲', crater: '○'
};

function render() {
  const { state } = game;
  if (!state) return;
  const seen = visibleSet(state, 0);
  const all = state.over;
  svg.classList.toggle('grid', settings.grid);

  // Tiles: terrain, deposits and buildings, land claims, fog.
  for (let i = 0; i < tiles.length; i += 1) {
    const tile = tiles[i];
    const known = all || isExplored(state, 0, i);
    tile.hex.setAttribute('class', 'hex ' + (known ? 't-' + state.terrain[i] : 'unknown'));
    const key = known ? state.terrain[i] + state.feature[i] + state.improvement[i] : '';
    if (key !== tile.decoKey) {
      tile.decoKey = key;
      tile.deco.replaceChildren();
      if (known) {
        const [cx, cy] = centerOf(i);
        const terrainArt = TERRAIN_SPRITE[state.terrain[i]];
        if (terrainArt && !state.feature[i] && !state.improvement[i]) tile.deco.append(sprite(terrainArt, cx, cy, R * 1.55, LETTERS[terrainArt]));
        if (state.feature[i]) tile.deco.append(sprite(state.feature[i], cx, cy, R * 1.45, LETTERS[state.feature[i]]));
        if (state.improvement[i]) tile.deco.append(sprite(state.improvement[i], cx, cy, R * 1.5, LETTERS[state.improvement[i]]));
      }
    }
    const owner = state.claim[i];
    tile.claim.setAttribute('class', 'claim' + (known && owner >= 0 ? ' team-' + owner : ''));
    tile.fog.setAttribute('class', 'fog' + (!known ? ' hidden' : all || seen.has(i) ? ' clear' : ''));
  }

  // Borders between territories.
  layers.borders.replaceChildren();
  const paths = new Map();
  for (let i = 0; i < tiles.length; i += 1) {
    const owner = state.claim[i];
    if (owner < 0 || !(all || isExplored(state, 0, i))) continue;
    const [cx, cy] = centerOf(i);
    const sides = edgeNeighbours(i);
    for (let k = 0; k < 6; k += 1) {
      const n = sides[k];
      if (n >= 0 && state.claim[n] === owner) continue;
      const [ax, ay] = CORNERS[k];
      const [bx, by] = CORNERS[(k + 1) % 6];
      const r = R * 0.94;
      const seg = 'M' + (cx + ax * r).toFixed(1) + ' ' + (cy + ay * r).toFixed(1) + 'L' + (cx + bx * r).toFixed(1) + ' ' + (cy + by * r).toFixed(1);
      paths.set(owner, (paths.get(owner) ?? '') + seg);
    }
  }
  for (const [owner, d] of paths) layers.borders.append(createSvg('path', { d, class: 'border team-' + owner }));

  // Marks: where the selected unit may go, what it may attack, the selection.
  layers.marks.replaceChildren();
  layers.top.replaceChildren();
  const unit = view.selected !== null ? unitOf(view.selected) : null;
  if (unit && unit.owner === 0 && !state.over) {
    for (const [t, left] of reachable(state, unit)) {
      if (t === unit.at) continue;
      const [cx, cy] = centerOf(t);
      layers.marks.append(createSvg('polygon', { points: hexPoints(cx, cy, R * 0.86), class: 'reach' + (left === 0 ? ' last' : '') }));
    }
    for (const target of targetsOf(state, unit)) {
      const [cx, cy] = centerOf(target.at);
      layers.top.append(createSvg('polygon', { points: hexPoints(cx, cy, R * 0.9), class: 'target' + (view.aim === target.at ? ' aimed' : '') }));
    }
  }
  const focusTile = unit ? unit.at : view.colony !== null ? colonyOf(view.colony)?.at : view.tile;
  if (focusTile !== undefined && focusTile >= 0) {
    const [cx, cy] = centerOf(focusTile);
    layers.top.append(createSvg('polygon', { points: hexPoints(cx, cy, R * 0.92), class: 'selected' }));
  }

  // Colonies (the ones you know of) and units (the ones you see).
  layers.places.replaceChildren();
  for (const colony of state.colonies) {
    if (!all && !isExplored(state, 0, colony.at)) continue;
    const [cx, cy] = centerOf(colony.at);
    const art = colony.capital ? 'lander' : 'colony-' + Math.min(3, Math.ceil(colony.size / 2.5));
    const g = createSvg('g', { class: 'place team-' + colony.owner });
    g.append(createSvg('ellipse', { cx, cy: cy + R * 0.42, rx: R * 0.78, ry: R * 0.3, class: 'base' }));
    g.append(sprite(art, cx, cy - R * 0.12, R * 1.75, '⌂'));
    if (colony.buildings.includes('uplink')) g.append(sprite('uplink', cx + R * 0.5, cy - R * 0.4, R, '⚑'));
    const label = createSvg('g', { class: 'label' });
    const name = colony.name + ' ' + colony.size + (colony.owner === 0 && !colony.build ? ' !' : '');
    const w = name.length * 5.4 + 10;
    label.append(createSvg('rect', { x: cx - w / 2, y: cy + R * 0.62, width: w, height: 11, rx: 5.5 }));
    const text = createSvg('text', { x: cx, y: cy + R * 0.62 + 8.4 });
    text.textContent = name;
    label.append(text);
    g.append(label);
    layers.places.append(g);
  }
  layers.units.replaceChildren();
  for (const u of state.units) {
    if (!all && u.owner !== 0 && !seen.has(u.at)) continue;
    const [cx, cy] = centerOf(u.at);
    const inColony = Boolean(colonyAt(state, u.at));
    const ux = inColony ? cx + R * 0.42 : cx;
    const uy = inColony ? cy - R * 0.32 : cy;
    const size = inColony ? R * 1.05 : R * 1.45;
    const team = u.owner < 0 ? 'wild' : 'team-' + u.owner;
    const g = createSvg('g', { class: 'unit ' + team + (u.owner === 0 && u.moves > 0 && !u.fortified && !u.task ? ' ready' : '') + (u.id === view.selected ? ' chosen' : '') });
    g.append(createSvg('ellipse', { cx: ux, cy: uy + size * 0.33, rx: size * 0.4, ry: size * 0.15, class: 'ring' }));
    g.append(sprite('unit-' + u.type, ux, uy, size, LETTERS[u.type]));
    if (u.hp < 10) {
      const bw = size * 0.6;
      g.append(createSvg('rect', { x: ux - bw / 2, y: uy - size * 0.5, width: bw, height: 3, class: 'hp-back' }));
      g.append(createSvg('rect', { x: ux - bw / 2, y: uy - size * 0.5, width: (bw * u.hp) / 10, height: 3, class: 'hp' + (u.hp <= 3 ? ' low' : '') }));
    }
    if (u.fortified || u.task) {
      const mark = createSvg('text', { x: ux + size * 0.36, y: uy - size * 0.22, class: 'flag' });
      mark.textContent = u.task ? '⚒' : '⛨';
      g.append(mark);
    }
    if (u.vet) {
      const star = createSvg('text', { x: ux - size * 0.38, y: uy - size * 0.22, class: 'flag vet' });
      star.textContent = '★';
      g.append(star);
    }
    layers.units.append(g);
  }

  renderHud();
  renderInfo();
  renderResearch();
  renderFactions();
}

/** The neighbour across each hex side (corner k to k+1), or −1 off the map. */
function edgeNeighbours(i) {
  const { w, h } = game.state;
  const x = i % w;
  const y = Math.floor(i / w);
  const odd = y & 1;
  // Sides in corner order: lower right, bottom left… for pointy-top hexes with corners at −30°, 30°, 90°…
  const steps = [[1, 0], [odd ? 1 : 0, 1], [odd ? 0 : -1, 1], [-1, 0], [odd ? 0 : -1, -1], [odd ? 1 : 0, -1]];
  return steps.map(([dx, dy]) => {
    const nx = x + dx;
    const ny = y + dy;
    return nx >= 0 && nx < w && ny >= 0 && ny < h ? ny * w + nx : -1;
  });
}

function renderHud() {
  const { state } = game;
  const me = state.factions[0];
  $('hudTurn').textContent = state.turn + '/' + state.maxTurns;
  $('hudScience').textContent = '+' + scienceOf(state, 0);
  $('hudColonies').textContent = String(state.colonies.filter((c) => c.owner === 0).length);
  $('hudScore').textContent = String(scoreOf(state, 0));
  $('techCount').textContent = me.tech.length + '/' + Object.keys(TECHS).length;
  $('record').textContent = best.won + ' won';
  $('newHelper').textContent = 'Played ' + best.played + ': won ' + best.won + ', lost ' + best.lost +
    (best.bestScore ? '. Best score ' + best.bestScore : '') + (best.fastest ? ', fastest win on turn ' + best.fastest : '') + '.';
  const idle = idleUnits(state, 0).length;
  $('nextBtn').textContent = idle ? 'Next unit (' + idle + ')' : 'Next unit';
  $('nextBtn').disabled = !idle || state.over;
  $('endBtn').disabled = state.over;
}

/* ---------- the selection panel ---------- */

const info = $('info');
function button(label, onClick, { kind = '', pressed, disabled = false, title } = {}) {
  const el = createNode('button', 'button small' + (kind ? ' ' + kind : ''), label);
  el.type = 'button';
  if (pressed !== undefined) el.setAttribute('aria-pressed', String(pressed));
  if (title) el.title = title;
  el.disabled = disabled;
  el.addEventListener('click', onClick);
  return el;
}
const yieldText = (y) => y.map((v, k) => (v ? v + ' ' + YIELD_NAMES[k] : '')).filter(Boolean).join(', ') || 'nothing';
const stat = (label, value) => {
  const el = createNode('span', 'stat');
  el.append(createNode('span', 'stat-label', label), createNode('b', '', value));
  return el;
};

function renderInfo() {
  const { state } = game;
  const unit = view.selected !== null ? unitOf(view.selected) : null;
  const colony = view.colony !== null ? colonyOf(view.colony) : null;
  if (unit) unitInfo(unit);
  else if (colony) colonyInfo(colony);
  else if (view.tile >= 0) tileInfo(view.tile);
  else {
    info.replaceChildren(createNode('p', 'helper', state.over ? 'The game is over. Start a new one from the panel.' :
      'Tap one of your units or colonies. Lit tiles show where a unit can go; red ones what it can attack.'));
  }
}

function head(title, sub, art) {
  const header = createNode('div', 'info-head');
  if (art) {
    const pic = createNode('span', 'info-art');
    const small = createSvg('svg', { viewBox: '0 0 48 48', 'aria-hidden': 'true' });
    small.append(sprite(art.name, 24, 24, 46, art.letter));
    pic.append(small);
    header.append(pic);
  }
  const text = createNode('div', 'info-title');
  text.append(createNode('h3', '', title), createNode('span', 'helper', sub));
  header.append(text);
  return header;
}

function unitInfo(unit) {
  const { state } = game;
  const spec = UNITS[unit.type];
  const mine = unit.owner === 0;
  const parts = [head(spec.name + (unit.vet ? ' ★' : ''), factionName(unit.owner) + (mine ? '' : ' unit') + ' · ' + TERRAIN[state.terrain[unit.at]].name,
    { name: 'unit-' + unit.type, letter: LETTERS[unit.type] })];
  const stats = createNode('div', 'stats');
  stats.append(stat('Health', unit.hp + '/10'), stat('Attack', String(spec.attack) + (spec.range > 1 ? ' · range ' + spec.range : '')), stat('Defence', String(spec.defense)),
    stat('Moves', (mine ? unit.moves + '/' : '') + spec.moves));
  parts.push(stats);
  if (unit.task) parts.push(createNode('p', 'helper', 'Building a ' + IMPROVEMENTS[unit.task.kind].name.toLowerCase() + ': ' + unit.task.turns + ' turn' + (unit.task.turns === 1 ? '' : 's') + ' left.'));
  else if (unit.fortified) parts.push(createNode('p', 'helper', 'Fortified: defence +25 % until it moves.'));
  if (mine && !state.over) {
    const row = createNode('div', 'actions info-actions');
    if (unit.type === 'colonist') {
      const ok = siteValue(state, unit.at, 0) >= 0;
      row.append(button('Found colony', () => order(found(game.state, unit.id), 'found'), { kind: 'primary', disabled: !ok || unit.moves <= 0, title: ok ? '' : 'Too close to a colony, or not land you can settle' }));
    }
    for (const kind of improvementsFor(state, unit)) {
      row.append(button(IMPROVEMENTS[kind].name + ' · ' + IMPROVEMENTS[kind].turns + 't', () => order(improve(game.state, unit.id, kind), 'build'), { disabled: Boolean(unit.task) && unit.task.kind === kind }));
    }
    row.append(button(spec.attack ? 'Fortify' : 'Skip', () => order(fortify(game.state, unit.id), 'select', true), { disabled: unit.moves <= 0 && (unit.fortified || !spec.attack) }));
    row.append(button('Disband', () => disbandUnit(unit), { kind: 'ghost danger' }));
    parts.push(row);
    if (unit.type === 'engineer' && !improvementsFor(state, unit).length && !unit.task) {
      parts.push(createNode('p', 'helper', state.claim[unit.at] !== 0 ? 'Engineers build on your own land.' : 'Nothing to build here yet: farms need Agronomy, mines Mining, extractors Xenobiology.'));
    }
    const aimed = view.aim >= 0 ? state.units.find((u) => u.at === view.aim) : null;
    if (aimed) {
      const p = preview(state, unit, aimed);
      parts.push(createNode('p', 'helper aim', 'Attack the ' + UNITS[aimed.type].name + ': it loses ' + p.damage + (p.kills ? ' (destroyed)' : '') + ', you lose ' + p.retaliation +
        (p.dies ? ' (lost)' : '') + '. Tap it again to attack.'));
    }
  }
  info.replaceChildren(...parts);
}

function colonyInfo(colony) {
  const { state } = game;
  const mine = colony.owner === 0;
  const out = colonyYields(state, colony);
  const parts = [head(colony.name, (mine ? 'Your colony' : factionName(colony.owner) + ' colony') + ' · size ' + colony.size + (colony.capital ? ' · capital' : ''),
    { name: colony.capital ? 'lander' : 'colony-' + Math.min(3, Math.ceil(colony.size / 2.5)), letter: '⌂' })];
  if (!mine) {
    parts.push(createNode('p', 'helper', 'Buildings: ' + (colony.buildings.map((b) => BUILDINGS[b].name).join(', ') || 'none') + '.'));
    info.replaceChildren(...parts);
    return;
  }
  const stats = createNode('div', 'stats');
  const growth = colony.size >= MAX_SIZE ? 'full' : out.food > 0 ? 'grows in ' + out.growIn : out.food < 0 ? 'starving' : 'not growing';
  stats.append(stat('Food', (out.food >= 0 ? '+' : '') + out.food + ' · ' + growth), stat('Ore', '+' + out.ore), stat('Science', '+' + out.science),
    stat('Food store', colony.food + '/' + out.grow));
  parts.push(stats);
  // Focus.
  const focus = createNode('div', 'segmented focus');
  focus.setAttribute('role', 'radiogroup');
  focus.setAttribute('aria-label', 'Focus');
  for (const f of FOCUSES) {
    const el = createNode('button', '', f[0].toUpperCase() + f.slice(1));
    el.type = 'button';
    el.setAttribute('role', 'radio');
    el.setAttribute('aria-checked', String(colony.focus === f));
    el.addEventListener('click', () => order(setFocus(game.state, colony.id, f)));
    focus.append(el);
  }
  parts.push(focus);
  // Building.
  const now = colony.build;
  const turnsFor = (item) => Math.max(1, Math.ceil((costOf(item) - (now === item ? colony.progress : Math.min(colony.progress, costOf(item)))) / Math.max(1, out.ore)));
  parts.push(createNode('p', 'helper', now ? 'Building: ' + (UNITS[now] ?? BUILDINGS[now]).name + ' — ' + Math.min(colony.progress, costOf(now)) + '/' + costOf(now) + ' ore, ' +
    turnsFor(now) + ' turn' + (turnsFor(now) === 1 ? '' : 's') + '.' : 'Nothing to build: choose below (' + colony.progress + ' ore in store).'));
  const list = createNode('div', 'build-list');
  for (const item of buildOptions(state, colony)) {
    const spec = UNITS[item] ?? BUILDINGS[item];
    const detail = UNITS[item] ? spec.attack + '/' + spec.defense + '/' + spec.moves : spec.text;
    const el = button('', () => order(setBuild(game.state, colony.id, item), 'select'), { pressed: now === item, kind: 'build' });
    el.append(createNode('b', '', spec.name), createNode('span', 'cost', costOf(item) + ' · ' + turnsFor(item) + 't'), createNode('span', 'detail', detail));
    list.append(el);
  }
  parts.push(list);
  if (colony.buildings.length) parts.push(createNode('p', 'helper', 'Built: ' + colony.buildings.map((b) => BUILDINGS[b].name).join(', ') + '.'));
  const upkeep = upkeepOf(state, 0);
  if (upkeep) parts.push(createNode('p', 'helper warn', 'Upkeep: ' + upkeep + ' ore a turn for units over your limit.'));
  info.replaceChildren(...parts);
}

function tileInfo(i) {
  const { state } = game;
  if (!isExplored(state, 0, i) && !state.over) {
    info.replaceChildren(createNode('p', 'helper', 'Unexplored. Send a scout.'));
    return;
  }
  const terrain = TERRAIN[state.terrain[i]];
  const extra = [state.feature[i] ? ({ ore: 'Ore deposit', crystal: 'Crystal field', ruins: 'Alien ruins', nest: 'Xeno nest' })[state.feature[i]] : '',
    state.improvement[i] ? IMPROVEMENTS[state.improvement[i]].name : ''].filter(Boolean).join(' · ');
  const owner = state.claim[i];
  info.replaceChildren(head(terrain.name + (extra ? ' · ' + extra : ''), (owner >= 0 ? factionName(owner) + (owner === 0 ? 'r land' : ' land') : 'Unclaimed') + ' · gives ' + yieldText(tileYields(state, i)) +
    (terrain.cost >= 99 ? ' · impassable' : terrain.cost > 1 ? ' · costs 2 moves' : '') + (terrain.defense > 1 ? ' · defence ×' + terrain.defense : '')));
}

/* ---------- research and factions ---------- */

function renderResearch() {
  const { state } = game;
  const me = state.factions[0];
  const box = $('research');
  const parts = [];
  const science = scienceOf(state, 0);
  if (me.research) {
    const cost = techCost(state, 0, me.research);
    const bar = createNode('progress', 'research-bar');
    bar.max = cost;
    bar.value = Math.min(cost, me.progress);
    const turns = Math.max(1, Math.ceil((cost - me.progress) / Math.max(1, science)));
    parts.push(createNode('p', 'helper', 'Researching ' + TECHS[me.research].name + ': ' + Math.min(cost, me.progress) + '/' + cost + ', ' + turns + ' turn' + (turns === 1 ? '' : 's') + '.'), bar);
  } else if (availableTechs(state, 0).length) parts.push(createNode('p', 'helper warn', 'Choose what to research (' + me.progress + ' points in store).'));
  else parts.push(createNode('p', 'helper', 'Everything is known.'));
  const list = createNode('div', 'tech-list');
  for (const id of availableTechs(state, 0)) {
    const el = button('', () => order(setResearch(game.state, 0, id), 'select'), { pressed: me.research === id, kind: 'build', disabled: state.over });
    el.append(createNode('b', '', TECHS[id].name), createNode('span', 'cost', String(techCost(state, 0, id))), createNode('span', 'detail', TECHS[id].text));
    list.append(el);
  }
  parts.push(list);
  if (me.tech.length) parts.push(createNode('p', 'helper known', 'Known: ' + me.tech.map((t) => TECHS[t].name).join(', ') + '.'));
  box.replaceChildren(...parts);
}

function renderFactions() {
  const { state } = game;
  const items = state.factions.map((f, k) => {
    const li = createNode('li', 'faction team-' + k + (f.alive ? '' : ' gone'));
    const colonies = state.colonies.filter((c) => c.owner === k).length;
    const met = k === 0 || state.colonies.some((c) => c.owner === k && isExplored(state, 0, c.at)) || state.over;
    li.append(createNode('span', 'swatch'), createNode('b', '', k === 0 ? f.name + ' (you)' : f.name),
      createNode('span', 'helper', !f.alive ? 'gone' : met ? colonies + ' colon' + (colonies === 1 ? 'y' : 'ies') + ' · score ' + scoreOf(state, k) : 'not met yet'));
    return li;
  });
  $('factions').replaceChildren(...items);
  const entries = state.log.filter((e) => e.to === 0 || e.to === -1).slice(-8).reverse();
  $('log').replaceChildren(...entries.map((e) => {
    const li = createNode('li', '');
    li.append(createNode('span', 'when', 'T' + e.turn), document.createTextNode(' ' + e.text));
    return li;
  }));
}

/* ---------- orders ---------- */

/** Applies the result of an action (a new state, or null when it was not allowed). */
function order(next, soundName = 'build', advance = false) {
  if (!next) {
    sound('nope');
    return false;
  }
  const before = game.state;
  game.state = next;
  view.aim = -1;
  countGame();
  const news = next.log.slice(before.log.length).filter((e) => e.to === 0 || e.to === -1);
  if (soundName) sound(soundName);
  if (news.length) setStatus(news.map((e) => e.text).join(' '), 'info');
  if (advance) nextUnit(true);
  render();
  persist();
  checkOver();
  return true;
}

function countGame() {
  if (game.counted) return;
  game.counted = true;
  best.played += 1;
  storageSet(BEST_KEY, best);
}

async function disbandUnit(unit) {
  const ok = await openDialog({
    title: 'Disband the ' + UNITS[unit.type].name + '?',
    text: 'The unit is gone for good.',
    actions: [{ label: 'Keep it', value: false, kind: 'ghost' }, { label: 'Disband', value: true, kind: 'primary' }],
    dismissValue: false
  });
  if (!ok) return;
  view.selected = null;
  order(disband(game.state, unit.id), 'nope');
}

function select(kind, id) {
  view.selected = kind === 'unit' ? id : null;
  view.colony = kind === 'colony' ? id : null;
  view.tile = kind === 'tile' ? id : -1;
  view.aim = -1;
}

function onTile(i) {
  const { state } = game;
  if (dialogOpen()) return;
  const unit = view.selected !== null ? unitOf(view.selected) : null;
  const visible = state.over || visibleSet(state, 0).has(i);
  const there = state.units.find((u) => u.at === i && (u.owner === 0 || visible));
  const colony = (state.over || isExplored(state, 0, i)) ? colonyAt(state, i) : null;
  if (unit && unit.owner === 0 && !state.over) {
    if (i === unit.at) {
      if (colony && colony.owner === 0) select('colony', colony.id);
      else select(null);
      sound('select');
      render();
      return;
    }
    const target = targetsOf(state, unit).find((u) => u.at === i);
    if (target) {
      if (view.aim === i) {
        const hp = target.hp;
        const next = attack(state, unit.id, i);
        if (next) {
          const after = next.units.find((u) => u.id === target.id);
          const survived = next.units.find((u) => u.id === unit.id);
          if (!survived) view.selected = null;
          order(next, after ? 'hit' : 'kill');
          if (!next.log.slice(state.log.length).some((e) => e.to === 0)) {
            setStatus('The ' + UNITS[target.type].name + ' loses ' + (hp - (after?.hp ?? 0)) + '.', 'info');
          }
        }
        return;
      }
      view.aim = i;
      sound('select');
      render();
      setStatus('Tap the ' + UNITS[target.type].name + ' again to attack it.', 'info');
      return;
    }
    const reach = reachable(state, unit);
    if (reach.has(i) && !there) {
      order(moveUnit(state, unit.id, i), 'move');
      const moved = unitOf(unit.id);
      if (moved) scrollToTile(moved.at);
      return;
    }
  }
  if (there && there.owner === 0) select('unit', there.id);
  else if (colony) select('colony', colony.id);
  else if (there) select('unit', there.id);
  else select('tile', i);
  sound('select');
  render();
}

svg.addEventListener('click', (event) => {
  const hex = event.target.closest('[data-tile]');
  if (hex && game.state) onTile(Number(hex.dataset.tile));
});

/** Selects the next unit of yours with moves left. */
function nextUnit(quiet = false) {
  const { state } = game;
  const idle = idleUnits(state, 0);
  if (!idle.length) {
    select(null);
    if (!quiet) setStatus('Every unit has its orders. End the turn when you are ready.', 'info');
    render();
    return;
  }
  const at = idle.findIndex((u) => u.id === view.selected);
  const unit = idle[(at + 1) % idle.length];
  select('unit', unit.id);
  scrollToTile(unit.at);
  if (!quiet) sound('select');
  render();
}

/* ---------- turns ---------- */

async function requestEnd() {
  const { state } = game;
  if (state.over || dialogOpen()) return;
  const idle = idleUnits(state, 0).length;
  if (settings.confirm && idle) {
    const ok = await openDialog({
      title: 'End the turn?',
      text: idle + ' unit' + (idle === 1 ? ' has' : 's have') + ' not moved yet.',
      actions: [{ label: 'Back', value: false, kind: 'ghost' }, { label: 'End turn', value: true, kind: 'primary' }],
      dismissValue: false
    });
    if (!ok) return;
  }
  doEndTurn();
}

function doEndTurn() {
  const before = game.state;
  countGame();
  // Research does not wait: with nothing chosen, the cheapest is started.
  let state = before;
  if (!state.factions[0].research) {
    const options = availableTechs(state, 0).sort((a, b) => techCost(state, 0, a) - techCost(state, 0, b));
    if (options.length) state = setResearch(state, 0, options[0]);
  }
  const next = endTurn(state);
  game.state = next;
  view.aim = -1;
  if (view.selected !== null && !unitOf(view.selected)) view.selected = null;
  if (view.colony !== null && colonyOf(view.colony)?.owner !== 0) view.colony = null;
  const news = next.log.slice(before.log.length).filter((e) => e.to === 0 || e.to === -1).map((e) => e.text);
  const idleColonies = next.colonies.filter((c) => c.owner === 0 && !c.build);
  if (idleColonies.length) news.push(idleColonies.map((c) => c.name).join(', ') + (idleColonies.length === 1 ? ' has' : ' have') + ' nothing to build.');
  if (!next.factions[0].research && availableTechs(next, 0).length) news.push('Choose what to research next.');
  sound('turn');
  setStatus('Turn ' + next.turn + '. ' + (news.join(' ') || 'All quiet.'), news.some((t) => /destroyed|takes|lost|starving/.test(t)) ? 'warning' : 'info');
  if (!next.over) nextUnit(true);
  render();
  persist();
  checkOver();
}

async function checkOver() {
  const { state } = game;
  if (!state.over || game.finished) return;
  game.finished = true;
  const won = state.winner === 0;
  const score = scoreOf(state, 0);
  if (game.counted) {
    if (won) best.won += 1;
    else best.lost += 1;
    best.bestScore = Math.max(best.bestScore, score);
    if (won && (!best.fastest || state.turn < best.fastest)) best.fastest = state.turn;
    storageSet(BEST_KEY, best);
  }
  render();
  persist();
  sound(won ? 'win' : 'lose');
  if (won) vibrate([30, 60, 30]);
  const how = { uplink: 'by completing the Uplink', conquest: 'by conquest', score: 'on score at the last turn' }[state.victory] ?? '';
  const text = won ? 'You win ' + how + ' on turn ' + state.turn + '.' : (state.factions[0].alive ? '' : 'Your last colony has fallen. ') + factionName(state.winner) + ' wins ' + how + '.';
  setStatus(text, won ? 'success' : 'warning');
  await new Promise((resolve) => setTimeout(resolve, 700));
  if (dialogOpen() || game.state !== state) return;
  const again = await openDialog({
    title: won ? 'Victory' : 'Defeat',
    text,
    details: state.factions.map((f, k) => [k === 0 ? 'You' : f.name, String(scoreOf(state, k))]),
    actions: [{ label: 'Look at the map', value: false, kind: 'ghost' }, { label: 'New game', value: true, kind: 'primary' }],
    dismissValue: false
  });
  if (again) startGame();
}

/* ---------- game ---------- */

function persist() {
  if (!game.state) return;
  storageSet(SAVE_KEY, { version: 1, active: !game.state.over, counted: game.counted, state: game.state });
}

function startGame() {
  game.state = newGame({ size: settings.size, level: settings.level, seed: randomSeed() });
  game.counted = false;
  game.finished = false;
  select(null);
  buildMap();
  sound('found');
  const capital = game.state.colonies.find((c) => c.owner === 0);
  select('colony', capital.id);
  render();
  persist();
  scrollToTile(capital.at, true);
  requestAnimationFrame(() => scrollToTile(capital.at, true));
  setStatus('Landed. ' + capital.name + ' is your first colony: choose what it builds, pick a research, and send the scout out.', 'success');
}

async function requestNew() {
  if (game.counted && !game.finished) {
    const ok = await openDialog({
      title: 'New game?',
      text: 'This game is not finished: leaving it counts as a loss.',
      actions: [{ label: 'Keep playing', value: false, kind: 'ghost' }, { label: 'New game', value: true, kind: 'primary' }],
      dismissValue: false
    });
    if (!ok) return;
    best.lost += 1;
    storageSet(BEST_KEY, best);
  }
  startGame();
}

/* ---------- controls ---------- */

document.addEventListener('keydown', (event) => {
  if (dialogOpen() || event.altKey || event.metaKey || event.ctrlKey || !game.state) return;
  if (event.target.closest?.('.segmented, input, button')) {
    if (!['n', 'e', 'f', 'b', 'escape', '+', '=', '-'].includes(event.key.toLowerCase()) || event.target.closest?.('input')) return;
  }
  const key = event.key.toLowerCase();
  const unit = view.selected !== null ? unitOf(view.selected) : null;
  if (key === 'n') nextUnit();
  else if (key === 'e') requestEnd();
  else if (key === 'f' && unit?.owner === 0) order(fortify(game.state, unit.id), 'select', true);
  else if (key === 'b' && unit?.type === 'colonist' && unit.owner === 0) order(found(game.state, unit.id), 'found');
  else if (key === 'escape') {
    select(null);
    render();
  } else if (key === '+' || key === '=') zoom(1);
  else if (key === '-') zoom(-1);
  else return;
  event.preventDefault();
});
$('nextBtn').addEventListener('click', () => nextUnit());
$('endBtn').addEventListener('click', requestEnd);
$('newBtn').addEventListener('click', requestNew);
$('zoomIn').addEventListener('click', () => zoom(1));
$('zoomOut').addEventListener('click', () => zoom(-1));
bindSegmented($('sizes'), (value) => {
  settings.size = value;
  saveSettings();
  setStatus('Next game: ' + value + ' map, ' + SIZES[value].players + ' factions. Press New game to start it now.', 'info');
});
bindSegmented($('levels'), (value) => {
  settings.level = value;
  saveSettings();
  setStatus('Rivals: ' + value + ', from the next game.', 'info');
});
for (const [id, key] of [['optConfirm', 'confirm'], ['optGrid', 'grid'], ['optSound', 'sound']]) {
  $(id).checked = settings[key];
  $(id).addEventListener('change', (event) => {
    settings[key] = event.target.checked;
    saveSettings();
    if (game.state) render();
  });
}
let lastWidth = 0;
new ResizeObserver(() => {
  if (game.state && scroller.clientWidth !== lastWidth) {
    lastWidth = scroller.clientWidth;
    sizeMap();
  }
}).observe(scroller);
window.addEventListener('pagehide', persist);

/* ---------- start ---------- */

function restore() {
  const saved = storageGet(SAVE_KEY, null);
  if (!saved || saved.version !== 1 || !saved.active || !validState(saved.state) || saved.state.over) return false;
  game.state = saved.state;
  game.counted = Boolean(saved.counted);
  game.finished = false;
  select(null);
  buildMap();
  render();
  const idle = idleUnits(game.state, 0);
  const focus = idle[0]?.at ?? game.state.colonies.find((c) => c.owner === 0)?.at;
  if (idle[0]) select('unit', idle[0].id);
  render();
  if (focus !== undefined) requestAnimationFrame(() => scrollToTile(focus, true));
  setStatus('Welcome back — turn ' + game.state.turn + ' of your game is restored.', 'info');
  return true;
}

setSegmented($('sizes'), settings.size);
setSegmented($('levels'), settings.level);
if (!restore()) startGame();
initPage();
