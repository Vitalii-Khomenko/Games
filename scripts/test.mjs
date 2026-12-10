// Test runner (STYLE_GUIDE.md §9): finds the test files and hands them to node:test.
//
//   node scripts/test.mjs                    unit + build + E2E tests of every game
//   node scripts/test.mjs unit [game…]       tests/*.test.mjs and games/<game>/tests/*.test.mjs except e2e
//   node scripts/test.mjs e2e [game…]        games/<game>/tests/e2e.test.mjs (real browsers)
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { relative, resolve } from 'node:path';
import { listGames, root } from './build.mjs';

const args = process.argv.slice(2);
const kind = ['unit', 'e2e', 'all'].includes(args[0]) ? args.shift() : 'all';
const games = await listGames();
const unknown = args.filter((name) => !games.includes(name) && name !== 'hub');
if (unknown.length) {
  console.error('Unknown game: ' + unknown.join(', ') + '. Games: ' + games.join(', '));
  process.exit(2);
}
const selected = args.length ? args : [...games, 'hub'];

async function testFiles(directory) {
  if (!existsSync(directory)) return [];
  return (await readdir(directory)).filter((file) => file.endsWith('.test.mjs')).sort().map((file) => resolve(directory, file));
}

const files = [];
if (kind !== 'e2e' && !args.length) files.push(...(await testFiles(resolve(root, 'tests'))).filter((file) => !file.endsWith('e2e.test.mjs')));
for (const name of selected) {
  const directory = name === 'hub' ? resolve(root, 'tests') : resolve(root, 'games', name, 'tests');
  for (const file of await testFiles(directory)) {
    const isE2e = file.endsWith('e2e.test.mjs');
    if (name === 'hub' && !isE2e) continue;
    if (kind === 'all' || (kind === 'e2e') === isE2e) files.push(file);
  }
}

console.log('node --test ' + files.map((file) => relative(root, file)).join(' '));
const child = spawn(process.execPath, ['--test', '--test-concurrency=1', ...files], { cwd: root, stdio: 'inherit' });
child.on('exit', (code) => process.exit(code ?? 1));
