// Starts a new game from templates/game-starter (STYLE_GUIDE.md §9).
//   npm run new-game -- <name> [--title "Title"] [--accent cyan|violet|magenta|lime|amber|orange|teal|indigo|sky|rose]
import { cp, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ACCENTS, gamesDirectory, listGames, readManifest, root } from './build.mjs';

const args = process.argv.slice(2);
const option = (flag) => {
  const index = args.indexOf(flag);
  if (index < 0) return null;
  const [, value] = args.splice(index, 2);
  return value;
};
const titleArg = option('--title');
const accent = option('--accent') ?? 'amber';
const name = args[0];

if (!name || !/^[a-z][a-z0-9-]{1,30}$/.test(name)) {
  console.error('Usage: npm run new-game -- <name> [--title "Title"] [--accent ' + Object.keys(ACCENTS).join('|') + ']');
  console.error('The name is lowercase letters, digits and dashes; it becomes apps/<name>.html.');
  process.exit(1);
}
if (!ACCENTS[accent]) {
  console.error('Unknown accent "' + accent + '". Use one of: ' + Object.keys(ACCENTS).join(', '));
  process.exit(1);
}
const target = join(gamesDirectory, name);
if (await stat(target).then(() => true, () => false)) {
  console.error('games/' + name + ' already exists.');
  process.exit(1);
}

const title = titleArg ?? name.split('-').map((word) => word[0].toUpperCase() + word.slice(1)).join(' ');
const orders = await Promise.all((await listGames()).map(async (game) => (await readManifest(game)).order));
const values = { __NAME__: name, __TITLE__: title, __ACCENT__: accent, __ORDER__: String(Math.max(0, ...orders) + 1) };

await cp(join(root, 'templates', 'game-starter'), target, { recursive: true });
async function fill(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) await fill(path);
    else {
      let content = await readFile(path, 'utf8');
      for (const [key, value] of Object.entries(values)) content = content.replaceAll(key, value);
      await writeFile(path, content);
    }
  }
}
await fill(target);
console.log('Created games/' + name + '. Next:');
console.log('  1. Edit games/' + name + '/game.json (summary, tagline, glyph, tags).');
console.log('  2. npm run build && npm run test -- ' + name);
console.log('  3. Follow the checklist in STYLE_GUIDE.md before the first commit.');
