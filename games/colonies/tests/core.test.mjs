import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BUILDINGS, SIZES, TECHS, UNITS, attack, autoTurn, availableTechs, buildOptions, colonyYields, distance, endTurn, found, improve, moveUnit,
  neighbours, newGame, preview, reachable, scoreOf, setBuild, setResearch, siteValue, targetsOf, upkeepOf, validState, within
} from '../src/core.js';

/**
 * A plain world for tests: a small map of moss plains, nothing on it, everything explored, and only what the test
 * adds. `terrain` may set some tiles: { index: letter }.
 */
function world({ terrain = {}, players = 2 } = {}) {
  const state = newGame({ size: 'small', seed: 7, players });
  const n = state.w * state.h;
  const letters = Array(n).fill('p');
  for (const [i, t] of Object.entries(terrain)) letters[i] = t;
  state.terrain = letters.join('');
  state.feature = Array(n).fill('');
  state.improvement = Array(n).fill('');
  state.claim = Array(n).fill(-1);
  state.colonies = [];
  state.units = [];
  state.log = [];
  for (const f of state.factions) {
    f.explored = '1'.repeat(n);
    f.tech = [];
    f.research = '';
    f.progress = 0;
  }
  return state;
}
const at = (state, x, y) => y * state.w + x;
function unit(state, type, owner, i, extra = {}) {
  const u = { id: state.nextId++, type, owner, at: i, hp: 10, moves: UNITS[type].moves, fortified: false, vet: false, kills: 0, task: null, ...extra };
  state.units.push(u);
  return u;
}
function colony(state, owner, i, extra = {}) {
  const c = { id: state.nextId++, name: 'C' + state.nextId, owner, at: i, size: 1, food: 0, build: '', progress: 0, buildings: [], focus: 'balanced', capital: false, founded: 1, ...extra };
  state.colonies.push(c);
  for (const t of within(state, i, c.size >= 3 ? 2 : 1)) state.claim[t] = owner;
  return c;
}

test('hexes: six neighbours inside, fewer on the edge; distance is symmetric', () => {
  const state = world();
  assert.equal(neighbours(state, at(state, 5, 5)).length, 6);
  assert.equal(neighbours(state, 0).length, 2);
  for (const n of neighbours(state, at(state, 5, 5))) assert.equal(distance(state, n, at(state, 5, 5)), 1);
  assert.equal(distance(state, at(state, 2, 3), at(state, 9, 7)), distance(state, at(state, 9, 7), at(state, 2, 3)));
  assert.equal(within(state, at(state, 6, 6), 1).length, 7);
  assert.equal(within(state, at(state, 6, 6), 2).length, 19);
});

test('a new game: one landed colony and a few units for each faction, spread apart, the same for the same seed', () => {
  for (const size of Object.keys(SIZES)) {
    const state = newGame({ size, seed: 42 });
    assert.equal(state.factions.length, SIZES[size].players);
    assert.equal(validState(state), true);
    for (let k = 0; k < state.factions.length; k += 1) {
      const mine = state.colonies.filter((c) => c.owner === k);
      assert.equal(mine.length, 1);
      assert.equal(mine[0].capital, true);
      assert.ok(state.units.some((u) => u.owner === k && u.type === 'trooper'));
      assert.ok(state.units.some((u) => u.owner === k && u.type === 'scout'));
    }
    const starts = state.colonies.map((c) => c.at);
    for (let a = 0; a < starts.length; a += 1) for (let b = a + 1; b < starts.length; b += 1) assert.ok(distance(state, starts[a], starts[b]) >= 5);
    assert.ok(state.units.every((u) => u.moves === UNITS[u.type].moves), 'everyone can move on turn 1');
  }
  assert.deepEqual(newGame({ seed: 9 }).terrain, newGame({ seed: 9 }).terrain);
  assert.notDeepEqual(newGame({ seed: 9 }).terrain, newGame({ seed: 10 }).terrain);
});

test('moving: hills cost two, lakes and mountains are walls (not for drones), and a move stops next to an enemy', () => {
  const state = world({ terrain: { [33]: 'w', [34]: 'm', [35]: 'h' } });
  const s = unit(state, 'scout', 0, at(state, 1, 1));
  const reach = reachable(state, s);
  assert.equal(reach.has(at(state, 4, 1)), true, 'three steps over plains');
  assert.equal(reach.has(33), false, 'a lake');
  assert.equal(reach.has(34), false, 'a mountain');
  assert.equal(reach.get(35), 0, 'the hill costs two');
  const d = unit(state, 'drone', 0, at(state, 0, 3));
  assert.equal(reachable(state, d).has(34), true, 'drones fly over');
  // An enemy trooper next to (3,1): a scout may go there but no further.
  unit(state, 'trooper', 1, at(state, 3, 0));
  const near = reachable(state, s);
  assert.equal(near.has(at(state, 2, 1)), true);
  assert.equal(near.has(at(state, 4, 2)), false);
  // A slow unit may always take one step, even onto a hill.
  const t = unit(state, 'trooper', 0, at(state, 4, 2));
  assert.equal(reachable(state, t).has(35), true);
  // Moving through ruins explores them.
  state.feature[at(state, 0, 2)] = 'ruins';
  const after = moveUnit(state, s.id, at(state, 0, 2));
  assert.equal(after.feature[at(state, 0, 2)], '');
  assert.equal(after.log.length, 1);
});

test('combat: the preview matches the result; terrain and fortifying help; artillery is not hit back', () => {
  const state = world({ terrain: { [at(world(), 6, 5)]: 'h' } });
  const tank = unit(state, 'tank', 0, at(state, 5, 5));
  const open = unit(state, 'trooper', 1, at(state, 5, 4));
  const hill = unit(state, 'trooper', 1, at(state, 6, 5), { fortified: true });
  const p1 = preview(state, tank, open);
  const p2 = preview(state, tank, hill);
  assert.ok(p2.damage < p1.damage, 'a fortified trooper on a hill takes less');
  const after = attack(state, tank.id, open.at);
  const hit = after.units.find((u) => u.id === open.id);
  assert.equal(hit ? 10 - hit.hp : 10, p1.damage);
  assert.equal(10 - after.units.find((u) => u.id === tank.id).hp, p1.retaliation);
  assert.equal(attack(after, tank.id, hill.at), null, 'one attack a turn');
  // Artillery at range 2.
  const art = unit(state, 'artillery', 0, at(state, 3, 5));
  assert.ok(targetsOf(state, art).some((u) => u.id === hill.id) === false);
  const far = unit(state, 'trooper', 1, at(state, 1, 5));
  assert.ok(targetsOf(state, art).some((u) => u.id === far.id));
  const p3 = preview(state, art, far);
  assert.equal(p3.retaliation, 0);
  // Engineers and colonists cannot attack.
  assert.deepEqual(targetsOf(state, unit(state, 'engineer', 0, at(state, 1, 4))), []);
});

test('conquest: taking the last colony of a faction ends it, and the game', () => {
  const state = world();
  colony(state, 0, at(state, 2, 2), { capital: true });
  const target = colony(state, 1, at(state, 6, 2));
  const guard = unit(state, 'trooper', 1, target.at, { hp: 1 });
  const tank = unit(state, 'tank', 0, at(state, 5, 2));
  const after = attack(state, tank.id, guard.at);
  assert.equal(after.units.some((u) => u.id === guard.id), false);
  assert.equal(after.units.find((u) => u.id === tank.id).at, target.at, 'the tank moves in');
  assert.equal(after.colonies.find((c) => c.id === target.id).owner, 0);
  assert.equal(after.factions[1].alive, false);
  assert.equal(after.over, true);
  assert.equal(after.winner, 0);
  assert.equal(after.victory, 'conquest');
  // An empty colony is taken by walking in.
  const s2 = world();
  colony(s2, 0, at(s2, 2, 2));
  const c2 = colony(s2, 1, at(s2, 6, 2));
  colony(s2, 1, at(s2, 12, 8));
  const t2 = unit(s2, 'trooper', 0, at(s2, 5, 2));
  const walked = moveUnit(s2, t2.id, c2.at);
  assert.equal(walked.colonies.find((c) => c.id === c2.id).owner, 0);
  assert.equal(walked.over, false, 'the other colony is still theirs');
  // Colonists cannot walk into an enemy colony.
  const s3 = world();
  const c3 = colony(s3, 1, at(s3, 6, 2));
  const col = unit(s3, 'colonist', 0, at(s3, 5, 2));
  assert.equal(reachable(s3, col).has(c3.at), false);
});

test('founding: a colonist settles three or more tiles from any colony and claims the land around', () => {
  const state = world();
  colony(state, 0, at(state, 2, 2));
  const near = unit(state, 'colonist', 0, at(state, 4, 2));
  assert.equal(siteValue(state, near.at), -1);
  assert.equal(found(state, near.id), null);
  const far = unit(state, 'colonist', 0, at(state, 8, 6));
  const after = found(state, far.id);
  assert.equal(after.colonies.length, 2);
  assert.equal(after.units.some((u) => u.id === far.id), false);
  for (const t of within(after, far.at, 1)) assert.equal(after.claim[t], 0);
  assert.equal(found(state, unit(state, 'scout', 0, at(state, 12, 9)).id), null, 'only colonists found colonies');
});

test('engineers: a mine needs Mining and hills or ore on your land, and is done after three turns', () => {
  const hill = 3 * 16 + 4;
  const state = world({ terrain: { [hill]: 'h' } });
  colony(state, 0, at(state, 3, 3), { capital: true });
  colony(state, 1, at(state, 12, 9), { capital: true });
  const eng = unit(state, 'engineer', 0, hill);
  assert.equal(improve(state, eng.id, 'mine'), null, 'no Mining yet');
  state.factions[0].tech.push('mining');
  let s = improve(state, eng.id, 'mine');
  assert.ok(s);
  assert.equal(improve(state, eng.id, 'farm'), null, 'no farm on a hill');
  const before = colonyYields(s, s.colonies[0]);
  for (let turn = 0; turn < 3; turn += 1) s = endTurn(s);
  assert.equal(s.improvement[hill], 'mine');
  assert.equal(s.units.find((u) => u.id === eng.id).task, null);
  assert.ok(colonyYields(s, s.colonies[0]).ore >= before.ore, 'the colony works the mine');
});

test('colonies: food grows them; ore builds what is chosen; buildings need their research', () => {
  const state = world();
  const home = colony(state, 0, at(state, 4, 4), { capital: true, food: 100, build: 'trooper', progress: 24 });
  colony(state, 1, at(state, 12, 9), { capital: true });
  assert.deepEqual(buildOptions(state, home).filter((item) => BUILDINGS[item]), []);
  assert.equal(setBuild(state, home.id, 'workshop'), null);
  assert.equal(buildOptions(state, home).includes('colonist'), false, 'a colonist needs size 2');
  const next = endTurn(state);
  const grown = next.colonies.find((c) => c.id === home.id);
  assert.equal(grown.size, 2);
  assert.equal(next.units.filter((u) => u.owner === 0 && u.type === 'trooper').length, 1);
  assert.equal(grown.build, 'trooper', 'it keeps building troopers');
  next.factions[0].tech.push('mining');
  assert.ok(buildOptions(next, grown).includes('workshop'));
  assert.ok(buildOptions(next, grown).includes('colonist'));
});

test('research: prerequisites, progress from science, and a finished technology', () => {
  const state = world();
  colony(state, 0, at(state, 4, 4), { capital: true });
  colony(state, 1, at(state, 12, 9), { capital: true });
  const first = availableTechs(state, 0);
  assert.deepEqual(first.sort(), Object.keys(TECHS).filter((t) => TECHS[t].tier === 1).sort());
  assert.equal(setResearch(state, 0, 'robotics'), null);
  let s = setResearch(state, 0, 'mining');
  s.factions[0].progress = 29;
  s = endTurn(s);
  assert.ok(s.factions[0].tech.includes('mining'));
  assert.equal(s.factions[0].research, '');
  assert.ok(availableTechs(s, 0).includes('ballistics'));
});

test('upkeep: units over the free limit cost ore', () => {
  const state = world();
  const home = colony(state, 0, at(state, 4, 4), { capital: true });
  colony(state, 1, at(state, 12, 9), { capital: true });
  const ore = colonyYields(state, home).ore;
  for (let k = 0; k < 3; k += 1) unit(state, 'trooper', 0, at(state, 1 + k, 8));
  assert.equal(upkeepOf(state, 0), 0, 'two per colony plus one per person are free');
  unit(state, 'trooper', 0, at(state, 6, 8));
  unit(state, 'trooper', 0, at(state, 7, 8));
  assert.equal(upkeepOf(state, 0), 2);
  assert.equal(colonyYields(state, home).ore, ore - 2);
});

test('victory: completing the Uplink wins; at the last turn the best score wins', () => {
  const state = world();
  const home = colony(state, 0, at(state, 4, 4), { capital: true, build: 'uplink', progress: 299, buildings: [] });
  colony(state, 1, at(state, 12, 9), { capital: true });
  const s = endTurn(state);
  assert.equal(s.over, true);
  assert.equal(s.victory, 'uplink');
  assert.equal(s.winner, 0);
  assert.ok(s.colonies.find((c) => c.id === home.id).buildings.includes('uplink'));
  const late = world();
  colony(late, 0, at(late, 4, 4), { capital: true, size: 5 });
  colony(late, 1, at(late, 12, 9), { capital: true });
  late.turn = late.maxTurns;
  const end = endTurn(late);
  assert.equal(end.over, true);
  assert.equal(end.victory, 'score');
  assert.equal(end.winner, scoreOf(end, 0) >= scoreOf(end, 1) ? 0 : 1);
});

test('computer factions play whole games to an end, every state valid', () => {
  for (const [size, seed] of [['small', 3], ['medium', 4]]) {
    let state = newGame({ size, seed });
    let guard = 0;
    while (!state.over && guard < 200) {
      state = endTurn(autoTurn(state, 0));
      assert.equal(validState(state), true, 'turn ' + state.turn);
      guard += 1;
    }
    assert.equal(state.over, true, size + ' game ended');
    assert.ok(['conquest', 'uplink', 'score'].includes(state.victory));
    for (const u of state.units) assert.ok(u.hp > 0 && u.hp <= 10);
    const tiles = state.units.map((u) => u.at);
    assert.equal(new Set(tiles).size, tiles.length, 'one unit a tile');
  }
});

test('validState rejects broken saves', () => {
  const state = newGame({ seed: 5 });
  assert.equal(validState(state), true);
  assert.equal(validState(null), false);
  assert.equal(validState({ ...state, version: 2 }), false);
  assert.equal(validState({ ...state, terrain: state.terrain.slice(1) }), false);
  assert.equal(validState({ ...state, terrain: 'z' + state.terrain.slice(1) }), false);
  assert.equal(validState({ ...state, units: [{ type: 'dragon', at: 0 }] }), false);
  assert.equal(validState({ ...state, colonies: [{ at: -1, owner: 0 }] }), false);
});
