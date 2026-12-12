// Imports pictures into a game's assets/ (embedded in the page by the build as data: URIs):
//   node scripts/import-art.mjs <game> <folder> [--size 240x320] [--quality 76]
// Every PNG or JPEG in <folder> is resized to fit --size and saved as WebP under games/<game>/assets/ with the same
// base name. Needs ImageMagick (`magick`). Keep the pictures small: they travel inside the page.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { basename, extname, resolve } from 'node:path';
import { gamesDirectory } from './build.mjs';

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(name);
  return index >= 0 ? args.splice(index, 2)[1] : fallback;
};
const size = option('--size', '240x320');
const quality = option('--quality', '76');
const [game, folder] = args;
if (!game || !folder || !existsSync(resolve(gamesDirectory, game, 'game.json')) || !existsSync(folder)) {
  console.error('Usage: node scripts/import-art.mjs <game> <folder> [--size 240x320] [--quality 76]');
  process.exit(2);
}

const target = resolve(gamesDirectory, game, 'assets');
mkdirSync(target, { recursive: true });
let total = 0;
for (const file of readdirSync(folder).filter((name) => /\.(png|jpe?g)$/i.test(name)).sort()) {
  const out = resolve(target, basename(file, extname(file)) + '.webp');
  execFileSync('magick', [resolve(folder, file), '-resize', size, '-strip', '-quality', quality, '-define', 'webp:method=6', out]);
  total += statSync(out).size;
  console.log('assets/' + basename(out) + '  ' + (statSync(out).size / 1024).toFixed(1) + ' KB');
}
console.log('total ' + (total / 1024).toFixed(1) + ' KB — run npm run build');
