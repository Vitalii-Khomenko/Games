// Draws the app icons for "install on the home screen" (manifest.webmanifest) with headless Chrome:
//   CHROME_BIN=/usr/bin/google-chrome-stable node scripts/icons.mjs
// Writes icons/icon-192.png, icon-512.png, icon-maskable-512.png and apple-touch-icon.png. The PNGs are committed;
// run this again only when the mark changes.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { root } from './build.mjs';

const chrome = process.env.CHROME_BIN || 'google-chrome';
const out = resolve(root, 'icons');
mkdirSync(out, { recursive: true });

/**
 * The hub's mark ◈ drawn as shapes: a diamond ring with a solid diamond inside, in the hub accent, on the page
 * background with its faint grid. `inset` keeps the mark inside the safe zone of maskable icons; `round` gives the
 * plain icons rounded corners (maskable and Apple icons are cut to shape by the system).
 */
function svg(size, { inset, round }) {
  const r = round ? size * 0.22 : 0;
  const c = size / 2;
  const outer = (size / 2) * (1 - inset);
  const ring = outer * 0.2;
  const inner = outer * 0.42;
  const diamond = (radius) => 'M' + c + ' ' + (c - radius) + ' L' + (c + radius) + ' ' + c + ' L' + c + ' ' + (c + radius) + ' L' + (c - radius) + ' ' + c + ' Z';
  const grid = [];
  for (let k = 1; k < 8; k += 1) {
    const p = (size / 8) * k;
    grid.push('M' + p + ' 0 V' + size, 'M0 ' + p + ' H' + size);
  }
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" width="' + size + '" height="' + size + '" viewBox="0 0 ' + size + ' ' + size + '">',
    '<defs><radialGradient id="g" cx="50%" cy="35%" r="75%"><stop offset="0" stop-color="#0e2a33"/><stop offset="1" stop-color="#05070d"/></radialGradient>',
    '<filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="' + size * 0.025 + '"/></filter></defs>',
    '<rect width="' + size + '" height="' + size + '" rx="' + r + '" fill="url(#g)"/>',
    '<path d="' + grid.join(' ') + '" stroke="#22d3ee" stroke-opacity="0.07" stroke-width="' + Math.max(1, size / 256) + '"/>',
    '<g filter="url(#glow)" opacity="0.7"><path d="' + diamond(outer) + '" fill="none" stroke="#22d3ee" stroke-width="' + ring + '"/></g>',
    '<path d="' + diamond(outer) + '" fill="none" stroke="#22d3ee" stroke-width="' + ring + '" stroke-linejoin="round"/>',
    '<path d="' + diamond(inner) + '" fill="#a5f3fc"/>',
    '</svg>'
  ].join('');
}

const ICONS = [
  { file: 'icon-192.png', size: 192, inset: 0.28, round: true },
  { file: 'icon-512.png', size: 512, inset: 0.28, round: true },
  { file: 'icon-maskable-512.png', size: 512, inset: 0.4, round: false },
  { file: 'apple-touch-icon.png', size: 180, inset: 0.3, round: false }
];

const work = mkdtempSync(join(tmpdir(), 'games-icons-'));
try {
  for (const icon of ICONS) {
    const page = join(work, icon.file + '.html');
    writeFileSync(page, '<!doctype html><html><body style="margin:0;background:transparent">' + svg(icon.size, icon) + '</body></html>');
    execFileSync(chrome, [
      '--headless=new', '--disable-gpu', '--hide-scrollbars', '--default-background-color=00000000', '--force-device-scale-factor=1',
      '--window-size=' + icon.size + ',' + icon.size, '--screenshot=' + join(out, icon.file), 'file://' + page
    ], { stdio: 'ignore' });
    console.log('drew icons/' + icon.file);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
