// Sea Battle: DOM wiring. Rules, fleet checks and the computer's shots live in core.js.
import {
  CELLS, COLUMNS, FLEET, HIT, LEVELS, MARK, MISS, SIZE, allSunk, canPlace, cellName, chooseShot, createBoard, fire, fleetComplete,
  inBounds, isSunk, knowledge, missingSizes, randomFleet, restoreBoard, shipCells, shipName, shipsLeft, shotStats, validFleet
} from './core.js';
import { createRng, randomSeed } from '../../../shared/kit.js';
import {
  bindSegmented, createNode, createSvg, dialogOpen, initPage, openDialog, playTones, setSegmented, setStatus, storageGet, storageSet, vibrate
} from '../../../shared/game.js';

const SAVE_KEY = 'games.sea-battle.save';
const SETTINGS_KEY = 'games.sea-battle.settings';
const BEST_KEY = 'games.sea-battle.best';
const SAVE_VERSION = 1;
const ENEMY_DELAY = 700; // ms between the computer's shots, so each one can be followed
const $ = (id) => document.getElementById(id);

const storedSettings = storageGet(SETTINGS_KEY, {});
const settings = { level: 'normal', sound: true, vibrate: true, ...(storedSettings && typeof storedSettings === 'object' ? storedSettings : {}) };
if (!LEVELS[settings.level]) settings.level = 'normal';

const ui = {
  stage: $('stage'),
  enemyBoard: $('enemyBoard'),
  ownBoard: $('ownBoard'),
  enemyTracker: $('enemyTracker'),
  ownTracker: $('ownTracker'),
  levels: $('levels')
};

const game = {
  phase: 'setup', // setup → battle → over
  level: settings.level,
  seed: 0,
  fleet: [], // the player's ships while placing them
  held: null, // the ship being placed: { size, vertical }
  preview: -1, // the cell under the pointer or focus while placing
  player: null, // board: the player's ships and the computer's shots at them
  enemy: null, // board: the computer's ships and the player's shots at them
  turn: 'player',
  aiShots: 0,
  lastPlayer: -1,
  lastEnemy: -1,
  winner: null
};
let enemyTimer = null;
const seaCells = { own: [], enemy: [] };

/* ---------- sounds and haptics (synthesized, see playTones) ---------- */

const SOUNDS = {
  place: [{ frequency: 520, slide: 360, ms: 70, type: 'triangle', gain: 0.08 }],
  pickup: [{ frequency: 360, slide: 560, ms: 70, type: 'triangle', gain: 0.06 }],
  rotate: [{ frequency: 440, slide: 700, ms: 60, type: 'triangle', gain: 0.05 }, { frequency: 700, slide: 440, ms: 60, at: 60, type: 'triangle', gain: 0.04 }],
  random: [{ frequency: 400, ms: 40, type: 'triangle', gain: 0.05 }, { frequency: 520, ms: 40, at: 50, type: 'triangle', gain: 0.05 }, { frequency: 660, ms: 60, at: 100, type: 'triangle', gain: 0.05 }],
  invalid: [{ frequency: 190, ms: 120, type: 'square', gain: 0.03 }],
  start: [{ frequency: 392, ms: 90, type: 'triangle', gain: 0.07 }, { frequency: 523, ms: 90, at: 100, type: 'triangle', gain: 0.07 }, { frequency: 784, ms: 200, at: 200, type: 'triangle', gain: 0.07 }],
  miss: [{ frequency: 900, slide: 260, ms: 180, type: 'sine', gain: 0.07 }, { frequency: 300, slide: 160, ms: 200, at: 70, type: 'sine', gain: 0.04 }],
  hit: [{ frequency: 170, slide: 55, ms: 260, type: 'square', gain: 0.05 }, { frequency: 620, slide: 220, ms: 90, type: 'sawtooth', gain: 0.025 }],
  sunk: [
    { frequency: 150, slide: 40, ms: 480, type: 'square', gain: 0.06 }, { frequency: 330, slide: 110, ms: 260, at: 30, type: 'sawtooth', gain: 0.025 },
    { frequency: 659, ms: 100, at: 300, type: 'triangle', gain: 0.06 }, { frequency: 988, ms: 160, at: 400, type: 'triangle', gain: 0.06 }
  ],
  enemyMiss: [{ frequency: 620, slide: 220, ms: 170, type: 'sine', gain: 0.05 }],
  struck: [{ frequency: 120, slide: 45, ms: 300, type: 'square', gain: 0.055 }],
  lost: [{ frequency: 130, slide: 35, ms: 520, type: 'square', gain: 0.06 }, { frequency: 392, ms: 120, at: 280, type: 'triangle', gain: 0.05 }, { frequency: 311, ms: 200, at: 400, type: 'triangle', gain: 0.05 }],
  win: [{ frequency: 523, ms: 120 }, { frequency: 659, ms: 120, at: 110 }, { frequency: 784, ms: 120, at: 220 }, { frequency: 1047, ms: 360, at: 330 }],
  lose: [{ frequency: 440, ms: 160 }, { frequency: 370, ms: 160, at: 150 }, { frequency: 294, ms: 420, at: 300 }]
};

function sound(name) {
  if (settings.sound) playTones(SOUNDS[name]);
}

function haptic(pattern) {
  if (settings.vibrate) vibrate(pattern);
}

/* ---------- boards ---------- */

function buildSea(container, side) {
  const list = [];
  container.append(createNode('span', 'axis corner'));
  for (const letter of COLUMNS) container.append(createNode('span', 'axis', letter));
  for (let row = 0; row < SIZE; row += 1) {
    container.append(createNode('span', 'axis', String(row + 1)));
    for (let col = 0; col < SIZE; col += 1) {
      const index = row * SIZE + col;
      const cell = createNode('button', 'cell');
      cell.type = 'button';
      cell.dataset.index = String(index);
      cell.tabIndex = index === 0 ? 0 : -1;
      const mark = createSvg('svg', { class: 'mk', viewBox: '0 0 100 100', 'aria-hidden': 'true', focusable: 'false' });
      mark.append(createSvg('use', { href: '#mk-hit' }));
      cell.append(mark);
      list.push(cell);
      container.append(cell);
    }
  }
  container.addEventListener('click', (event) => {
    const cell = event.target.closest('.cell');
    if (!cell) return;
    rove(list, Number(cell.dataset.index));
    if (side === 'own') onOwnCell(Number(cell.dataset.index));
    else onEnemyCell(Number(cell.dataset.index));
  });
  container.addEventListener('keydown', (event) => {
    const step = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[event.key];
    const cell = event.target.closest('.cell');
    if (!step || !cell) return;
    event.preventDefault();
    const index = Number(cell.dataset.index);
    const row = Math.min(SIZE - 1, Math.max(0, Math.floor(index / SIZE) + step[0]));
    const col = Math.min(SIZE - 1, Math.max(0, (index % SIZE) + step[1]));
    rove(list, row * SIZE + col);
    list[row * SIZE + col].focus();
  });
  return list;
}

/** One focusable cell per board (roving tabindex). */
function rove(list, index) {
  for (const cell of list) cell.tabIndex = -1;
  list[index].tabIndex = 0;
}

/** Ship part classes: a hull drawn from bow to stern across cells. */
function hullClass(ship, index) {
  if (ship.size === 1) return ' ship solo';
  const at = shipCells(ship).indexOf(index);
  return ' ship ' + (ship.vertical ? 'v' : 'h') + (at === 0 ? ' start' : at === ship.size - 1 ? ' end' : ' mid');
}

function owners(ships) {
  const owner = new Array(CELLS).fill(null);
  for (const ship of ships) for (const cell of shipCells(ship)) owner[cell] = ship;
  return owner;
}

const MARKS = { [HIT]: '#mk-hit', [MISS]: '#mk-miss', [MARK]: '#mk-mark' };

function paintMark(cell, state) {
  const mark = cell.firstChild;
  const href = MARKS[state];
  mark.classList.toggle('on', Boolean(href));
  if (href) mark.firstChild.setAttribute('href', href);
}

/** The ship being placed at the preview cell: its cells on the grid and whether it may go there. */
function previewShip() {
  if (game.phase !== 'setup' || !game.held || game.preview < 0) return null;
  const ship = { row: Math.floor(game.preview / SIZE), col: game.preview % SIZE, ...game.held };
  const cells = [];
  for (let i = 0; i < ship.size; i += 1) {
    const row = ship.row + (ship.vertical ? i : 0);
    const col = ship.col + (ship.vertical ? 0 : i);
    if (row < SIZE && col < SIZE) cells.push(row * SIZE + col);
  }
  return { ship, cells, ok: canPlace(game.fleet, ship) };
}

function renderOwn() {
  const setup = game.phase === 'setup';
  const board = game.player;
  const ships = setup ? game.fleet : board.ships;
  const owner = owners(ships);
  const preview = previewShip();
  seaCells.own.forEach((cell, index) => {
    const ship = owner[index];
    const state = setup ? 0 : board.shots[index];
    const sunk = ship && !setup && isSunk(board, ship);
    let className = 'cell' + (ship ? hullClass(ship, index) : '') + (sunk ? ' sunk' : '') + (state === HIT ? ' hit' : '') +
      (index === game.lastEnemy && !setup ? ' last' : '');
    if (preview?.cells.includes(index)) className += preview.ok ? ' pv-ok' : ' pv-bad';
    cell.className = className;
    paintMark(cell, state);
    cell.setAttribute('aria-label', cellName(index) + ', ' + (ship ? (sunk ? 'your sunk ship' : 'your ship') : 'water') +
      (state === HIT ? ', hit' : state === MISS ? ', enemy missed' : ''));
  });
  ui.ownBoard.classList.toggle('placing', setup);
}

function renderEnemy() {
  const board = game.enemy;
  const owner = board ? owners(board.ships) : [];
  const over = game.phase === 'over';
  const canFire = game.phase === 'battle' && game.turn === 'player';
  seaCells.enemy.forEach((cell, index) => {
    const state = board ? board.shots[index] : 0;
    const ship = board ? owner[index] : null;
    const sunk = ship && isSunk(board, ship);
    const shown = sunk || (over && ship);
    cell.className = 'cell' + (shown ? hullClass(ship, index) + (sunk ? ' sunk' : ' reveal') : '') + (state === HIT ? ' hit' : '') +
      (index === game.lastPlayer ? ' last' : '') + (canFire && state === 0 ? ' target' : '');
    paintMark(cell, state);
    const what = sunk ? 'sunk ship' : state === HIT ? 'hit' : state === MISS ? 'miss' : state === MARK ? 'open water' : shown ? 'enemy ship' : 'not fired at';
    cell.setAttribute('aria-label', cellName(index) + ', ' + what);
  });
}

/** Ship tiles in fleet order; `classOf(size, nth)` names the state of the nth ship of that size. */
function renderTracker(node, classOf, label) {
  const seen = {};
  node.replaceChildren(...FLEET.map((size) => {
    seen[size] = (seen[size] ?? 0) + 1;
    const item = createNode('span', 'trk ' + classOf(size, seen[size]));
    item.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < size; i += 1) item.append(createNode('i'));
    return item;
  }));
  node.setAttribute('aria-label', label);
}

const countBySize = (ships) => ships.reduce((counts, ship) => ({ ...counts, [ship.size]: (counts[ship.size] ?? 0) + 1 }), {});

function renderTrackers() {
  if (game.phase === 'setup') {
    const placed = countBySize(game.fleet);
    const heldSize = game.held?.size;
    let heldShown = false;
    renderTracker(ui.ownTracker, (size, nth) => {
      if (nth <= (placed[size] ?? 0)) return 'placed';
      if (size === heldSize && !heldShown) {
        heldShown = true;
        return 'held';
      }
      return 'waiting';
    }, 'Ships placed: ' + game.fleet.length + ' of ' + FLEET.length);
    return;
  }
  for (const [board, node, who] of [[game.player, ui.ownTracker, 'Your fleet'], [game.enemy, ui.enemyTracker, 'Enemy fleet']]) {
    const sunk = countBySize(board.ships.filter((ship) => isSunk(board, ship)));
    renderTracker(node, (size, nth) => (nth <= (sunk[size] ?? 0) ? 'gone' : 'afloat'), who + ': ' + shipsLeft(board) + ' of ' + FLEET.length + ' afloat');
  }
}

function renderHud() {
  const battle = game.phase !== 'setup';
  $('hudTurn').textContent = !battle ? 'Setup' : game.phase === 'over' ? (game.winner === 'player' ? 'Won' : 'Lost') : game.turn === 'player' ? 'You' : 'Enemy';
  const { shots, hits } = battle ? shotStats(game.enemy) : { shots: 0, hits: 0 };
  $('hudShots').textContent = String(shots);
  $('hudAccuracy').textContent = shots ? Math.round((hits / shots) * 100) + '%' : '—';
  const mine = battle ? shipsLeft(game.player) : game.fleet.length;
  const theirs = battle ? shipsLeft(game.enemy) : FLEET.length;
  $('hudFleets').textContent = mine + ' : ' + theirs;
  $('ownLeft').textContent = battle ? mine + ' afloat' : game.fleet.length + ' / ' + FLEET.length + ' placed';
  $('enemyLeft').textContent = theirs + ' afloat';
  const record = readRecord();
  $('record').textContent = record.wins + 'W · ' + record.losses + 'L';
  $('record').title = record.wins + ' win(s), ' + record.losses + ' loss(es)' + (record.fewest ? ', best win in ' + record.fewest + ' shots' : '');
}

function renderSetupBar() {
  const setup = game.phase === 'setup';
  $('setupBar').hidden = !setup;
  $('rotateBtn').disabled = !setup || !game.held || game.held.size === 1;
  $('rotateBtn').textContent = game.held?.vertical ? 'Rotate ↔' : 'Rotate ↕';
  $('clearBtn').disabled = !setup || !game.fleet.length;
  $('battleBtn').disabled = !setup || !fleetComplete(game.fleet);
}

function render() {
  ui.stage.className = 'stage phase-' + game.phase + (game.phase === 'battle' && game.turn === 'enemy' ? ' turn-enemy' : '');
  $('enemySea').hidden = game.phase === 'setup';
  renderOwn();
  if (game.phase !== 'setup') renderEnemy();
  renderTrackers();
  renderHud();
  renderSetupBar();
}

/* ---------- record ---------- */

function readRecord() {
  const raw = storageGet(BEST_KEY, {});
  const count = (value) => (Number.isInteger(value) && value >= 0 ? value : 0);
  return {
    wins: count(raw?.wins),
    losses: count(raw?.losses),
    fewest: Number.isInteger(raw?.fewest) && raw.fewest >= 20 ? raw.fewest : null
  };
}

/* ---------- save and restore ---------- */

function persist() {
  storageSet(SAVE_KEY, {
    version: SAVE_VERSION,
    active: game.phase === 'battle',
    phase: game.phase,
    level: game.level,
    seed: game.seed,
    turn: game.turn,
    aiShots: game.aiShots,
    lastPlayer: game.lastPlayer,
    lastEnemy: game.lastEnemy,
    fleet: game.fleet,
    player: game.player,
    enemy: game.enemy
  });
}

function restore(saved) {
  if (!saved || typeof saved !== 'object' || saved.version !== SAVE_VERSION) return false;
  const level = LEVELS[saved.level] ? saved.level : settings.level;
  const cellOr = (value) => (Number.isInteger(value) && value >= 0 && value < CELLS ? value : -1);
  if (saved.phase === 'setup') {
    const fleet = validFleet(saved.fleet);
    if (!fleet) return false;
    Object.assign(game, { phase: 'setup', level, fleet, player: null, enemy: null, winner: null, lastPlayer: -1, lastEnemy: -1 });
    holdNext();
    return true;
  }
  if (saved.phase !== 'battle' && saved.phase !== 'over') return false;
  const player = restoreBoard(saved.player);
  const enemy = restoreBoard(saved.enemy);
  if (!player || !enemy || !Number.isInteger(saved.seed)) return false;
  const winner = allSunk(enemy) ? 'player' : allSunk(player) ? 'enemy' : null;
  if ((saved.phase === 'over') !== Boolean(winner)) return false;
  Object.assign(game, {
    phase: saved.phase,
    level,
    seed: saved.seed >>> 0,
    fleet: player.ships.map((ship) => ({ ...ship })),
    held: null,
    player,
    enemy,
    turn: winner ?? (saved.turn === 'enemy' ? 'enemy' : 'player'),
    aiShots: Number.isInteger(saved.aiShots) && saved.aiShots >= 0 ? saved.aiShots : 0,
    lastPlayer: cellOr(saved.lastPlayer),
    lastEnemy: cellOr(saved.lastEnemy),
    winner
  });
  return true;
}

/* ---------- placing the fleet ---------- */

/** Takes the largest ship still to place, keeping the current orientation. */
function holdNext() {
  const missing = missingSizes(game.fleet);
  game.held = missing.length ? { size: missing[0], vertical: game.held?.vertical ?? false } : null;
}

function startSetup() {
  clearTimeout(enemyTimer);
  enemyTimer = null;
  const fleet = game.player ? game.player.ships.map((ship) => ({ ...ship })) : game.fleet;
  Object.assign(game, { phase: 'setup', level: settings.level, fleet, player: null, enemy: null, turn: 'player', aiShots: 0, lastPlayer: -1, lastEnemy: -1, winner: null });
  holdNext();
  render();
  persist();
  if (fleetComplete(game.fleet)) setStatus('Your last layout is kept. Tap a ship to move it, Random for a new one, or press Battle.', 'info');
  else setStatus('Place your ships: tap a cell to drop the ' + shipName(game.held.size) + ', or press Random.', 'info');
}

function onOwnCell(index) {
  if (game.phase !== 'setup') {
    if (game.phase === 'battle') setStatus('This is your fleet. Fire at the enemy waters.', 'info');
    return;
  }
  const ship = owners(game.fleet)[index];
  if (ship) {
    game.fleet = game.fleet.filter((other) => other !== ship);
    game.held = { size: ship.size, vertical: ship.vertical };
    game.preview = ship.row * SIZE + ship.col;
    sound('pickup');
    render();
    persist();
    setStatus('Picked up a ' + shipName(ship.size) + '. Tap a cell to place it' + (ship.size > 1 ? '; Rotate turns it.' : '.'), 'info');
    return;
  }
  if (!game.held) {
    setStatus('Your fleet is ready. Tap a ship to move it, or press Battle.', 'info');
    return;
  }
  const placing = { row: Math.floor(index / SIZE), col: index % SIZE, ...game.held };
  if (!canPlace(game.fleet, placing)) {
    sound('invalid');
    setStatus(inBounds(placing) ? 'Ships may not touch, not even at a corner. Try another cell.' : 'The ' + shipName(placing.size) + ' does not fit there. Try another cell or rotate it.', 'warning');
    return;
  }
  game.fleet = [...game.fleet, placing];
  holdNext();
  sound('place');
  haptic(10);
  render();
  persist();
  if (game.held) setStatus(cellName(index) + ': placed. Next: the ' + shipName(game.held.size) + '.', 'info');
  else setStatus('Fleet ready. Press Battle to start — or tap a ship to move it.', 'success');
}

function rotate() {
  if (game.phase !== 'setup' || !game.held || game.held.size === 1) return;
  game.held = { ...game.held, vertical: !game.held.vertical };
  sound('rotate');
  render();
  setStatus('The ' + shipName(game.held.size) + ' is now ' + (game.held.vertical ? 'vertical' : 'horizontal') + '.', 'info');
}

function randomLayout() {
  if (game.phase !== 'setup') return;
  game.fleet = randomFleet(createRng(randomSeed()));
  game.held = null;
  sound('random');
  render();
  persist();
  setStatus('A random fleet is ready. Press Battle, Random again, or tap a ship to move it.', 'success');
}

function clearFleet() {
  if (game.phase !== 'setup') return;
  game.fleet = [];
  holdNext();
  sound('pickup');
  render();
  persist();
  setStatus('The grid is empty. Tap a cell to place the ' + shipName(game.held.size) + '.', 'info');
}

function startBattle() {
  if (game.phase !== 'setup') return;
  if (!fleetComplete(game.fleet)) {
    setStatus('Place all ' + FLEET.length + ' ships first (' + game.fleet.length + ' placed).', 'warning');
    return;
  }
  game.seed = randomSeed();
  Object.assign(game, {
    phase: 'battle',
    level: settings.level,
    player: createBoard(game.fleet),
    enemy: createBoard(randomFleet(createRng(game.seed))),
    held: null,
    preview: -1,
    turn: 'player',
    aiShots: 0,
    lastPlayer: -1,
    lastEnemy: -1
  });
  sound('start');
  render();
  persist();
  setStatus('Battle stations! You fire first: tap a cell in the enemy waters. A hit earns another shot.', 'info');
  rove(seaCells.enemy, 0);
}

/* ---------- the battle ---------- */

function onEnemyCell(index) {
  if (game.phase !== 'battle') return;
  if (game.turn !== 'player') {
    setStatus('Hold fire — the enemy is shooting.', 'warning');
    return;
  }
  const { result, ship } = fire(game.enemy, index);
  const name = cellName(index);
  if (result === 'repeat' || result === 'known') {
    sound('invalid');
    setStatus(result === 'repeat' ? 'You already fired at ' + name + '. Pick another cell.' : name + ' is open water: ships never touch. Pick another cell.', 'warning');
    return;
  }
  game.lastPlayer = index;
  if (result === 'miss') {
    game.turn = 'enemy';
    sound('miss');
    setStatus(name + ': miss. The enemy is aiming…', 'info');
    scheduleEnemy();
  } else if (result === 'hit') {
    sound('hit');
    haptic(25);
    setStatus(name + ': hit! Fire again.', 'success');
  } else {
    if (allSunk(game.enemy)) {
      finish('player');
      return;
    }
    sound('sunk');
    haptic([30, 40, 60]);
    setStatus(name + ': you sank a ' + shipName(ship.size) + '! ' + shipsLeft(game.enemy) + ' enemy ship(s) left. Fire again.', 'success');
  }
  render();
  persist();
}

function scheduleEnemy() {
  clearTimeout(enemyTimer);
  enemyTimer = setTimeout(enemyFire, ENEMY_DELAY);
}

function enemyFire() {
  enemyTimer = null;
  if (game.phase !== 'battle' || game.turn !== 'enemy') return;
  // A fresh, reproducible RNG per shot, so a reloaded game continues the same way.
  const rng = createRng((game.seed ^ 0x5bd1e995) + game.aiShots * 7919);
  const index = chooseShot(knowledge(game.player), game.level, rng);
  if (index < 0) return;
  game.aiShots += 1;
  const { result, ship } = fire(game.player, index, game.level === 'easy');
  const name = cellName(index);
  game.lastEnemy = index;
  if (result === 'miss') {
    game.turn = 'player';
    sound('enemyMiss');
    setStatus('The enemy fired at ' + name + ' and missed. Your turn.', 'info');
  } else if (result === 'hit') {
    sound('struck');
    haptic(40);
    setStatus('The enemy hit your ship at ' + name + '. It fires again…', 'error');
    scheduleEnemy();
  } else {
    if (allSunk(game.player)) {
      finish('enemy');
      return;
    }
    sound('lost');
    haptic([60, 40, 60]);
    setStatus('The enemy sank your ' + shipName(ship.size) + ' at ' + name + '. It fires again…', 'error');
    scheduleEnemy();
  }
  render();
  persist();
}

async function finish(winner) {
  clearTimeout(enemyTimer);
  enemyTimer = null;
  Object.assign(game, { phase: 'over', winner, turn: winner });
  const record = readRecord();
  const { shots, hits } = shotStats(game.enemy);
  const newBest = winner === 'player' && (!record.fewest || shots < record.fewest);
  if (winner === 'player') record.wins += 1;
  else record.losses += 1;
  if (newBest) record.fewest = shots;
  storageSet(BEST_KEY, record);
  render();
  persist();
  sound(winner === 'player' ? 'win' : 'lose');
  haptic([40, 60, 40]);
  const accuracy = Math.round((hits / Math.max(1, shots)) * 100) + '%';
  if (winner === 'player') setStatus('Victory! You sank the whole enemy fleet in ' + shots + ' shots (' + accuracy + ' accuracy).', 'success');
  else setStatus('Defeat: your last ship went down. The enemy ships still afloat are shown on its grid.', 'error');
  const board = game.enemy;
  await new Promise((resolve) => setTimeout(resolve, 1100));
  if (game.enemy !== board || dialogOpen()) return;
  const again = await openDialog({
    title: winner === 'player' ? (newBest ? 'Victory · best ever' : 'Victory') : 'Defeat',
    text: winner === 'player' ? 'Every enemy ship is on the sea floor.' : 'The enemy found all ten of your ships.',
    details: [['Shots', String(shots)], ['Hits', String(hits)], ['Accuracy', accuracy], ['Your ships left', String(shipsLeft(game.player))]],
    actions: [{ label: 'Close', value: false, kind: 'ghost' }, { label: 'New game', value: true, kind: 'primary' }],
    dismissValue: false
  });
  if (again) startSetup();
}

async function requestNew() {
  if (game.phase === 'battle' && shotStats(game.enemy).shots > 0) {
    const ok = await openDialog({
      title: 'New game?',
      text: 'The current battle is abandoned. It does not count as a loss.',
      actions: [{ label: 'Keep fighting', value: false, kind: 'ghost' }, { label: 'New game', value: true, kind: 'primary' }],
      dismissValue: false
    });
    if (!ok) return;
  }
  startSetup();
}

/* ---------- events ---------- */

seaCells.own = buildSea(ui.ownBoard, 'own');
seaCells.enemy = buildSea(ui.enemyBoard, 'enemy');

const showPreview = (index) => {
  if (game.phase !== 'setup' || game.preview === index) return;
  game.preview = index;
  renderOwn();
};
ui.ownBoard.addEventListener('pointerover', (event) => {
  const cell = event.target.closest('.cell');
  if (cell && event.pointerType !== 'touch') showPreview(Number(cell.dataset.index));
});
ui.ownBoard.addEventListener('pointerleave', () => showPreview(-1));
ui.ownBoard.addEventListener('focusin', (event) => {
  const cell = event.target.closest('.cell');
  if (cell && cell.matches(':focus-visible')) showPreview(Number(cell.dataset.index));
});
ui.ownBoard.addEventListener('focusout', () => showPreview(-1));

$('rotateBtn').addEventListener('click', rotate);
$('randomBtn').addEventListener('click', randomLayout);
$('clearBtn').addEventListener('click', clearFleet);
$('battleBtn').addEventListener('click', startBattle);
$('newBtn').addEventListener('click', requestNew);
setSegmented(ui.levels, settings.level);
bindSegmented(ui.levels, (level) => {
  settings.level = level;
  storageSet(SETTINGS_KEY, settings);
  if (game.phase === 'setup') {
    game.level = level;
    persist();
    setStatus('Opponent: ' + LEVELS[level].label + '.', 'info');
  } else {
    setStatus('The ' + LEVELS[level].label + ' opponent plays from the next game. Press New game to switch now.', 'info');
  }
});
for (const [id, key] of [['optSound', 'sound'], ['optVibrate', 'vibrate']]) {
  $(id).checked = Boolean(settings[key]);
  $(id).addEventListener('change', (event) => {
    settings[key] = event.target.checked;
    storageSet(SETTINGS_KEY, settings);
  });
}

document.addEventListener('keydown', (event) => {
  if (dialogOpen() || event.ctrlKey || event.altKey || event.metaKey || event.target.closest?.('input, .segmented')) return;
  if (event.key === 'r' || event.key === 'R') {
    event.preventDefault();
    rotate();
  }
});
window.addEventListener('pagehide', persist);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) persist();
});

/* ---------- start ---------- */

if (restore(storageGet(SAVE_KEY, null))) {
  render();
  if (game.phase === 'battle') {
    const left = shipsLeft(game.enemy);
    setStatus('Welcome back — ' + left + ' enemy ship(s) still afloat. ' + (game.turn === 'player' ? 'Your turn.' : 'The enemy is aiming…'), 'info');
    if (game.turn === 'enemy') scheduleEnemy();
  } else if (game.phase === 'over') {
    setStatus(game.winner === 'player' ? 'You won the last battle. Press New game for another.' : 'You lost the last battle. Press New game for a rematch.', game.winner === 'player' ? 'success' : 'warning');
  } else {
    setStatus(game.held ? 'Keep placing: tap a cell to drop the ' + shipName(game.held.size) + ', or press Random.' : 'Fleet ready. Press Battle to start.', 'info');
  }
} else {
  startSetup();
}
initPage();
