// Build (STYLE_GUIDE.md §9): games/<name>/src + shared/ -> apps/<name>.html, and hub/ -> index.html.
//
//   node scripts/build.mjs                  build every game and the hub
//   node scripts/build.mjs sudoku chess     build some games (and the hub)
//   node scripts/build.mjs --check [name]   fail if a committed file does not match its sources (CI)
//
// Each page is one self-contained HTML file. The build writes the <head> (meta tags, CSP, favicon) and
// wraps the game's src/template.html, so every game shares the same frame. Script = shared/kit.js +
// shared/game.js + (kits) + src/core.js + src/app.js joined into one classic <script> (import lines and export
// keywords removed). Styles = shared/game.css + (kits) + src/styles.css. A kit is a folder of shared/ that games
// list in game.json "kits" (e.g. shared/cards): its *.js, its *.css and the pictures in its art/ folder. The CSP allows the inline script and
// style only by their SHA-256 hashes, so a stale or hand-edited page is blocked by the browser.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const gamesDirectory = resolve(root, 'games');
export const appsDirectory = resolve(root, 'apps');
const sharedDirectory = resolve(root, 'shared');
const hubDirectory = resolve(root, 'hub');
/** Shared kits a game may include (folders of shared/ with their own scripts, styles and pictures). */
export const KITS = ['cards'];

export const AUTHOR = 'Vitalii Khomenko';
export const REPOSITORY = 'https://github.com/Vitalii-Khomenko/Games';

/** Accent palette (STYLE_GUIDE.md §2). Dark value first, light value second. */
export const ACCENTS = {
  cyan: ['#22d3ee', '#0891b2'],
  violet: ['#a78bfa', '#7c3aed'],
  magenta: ['#f472b6', '#db2777'],
  lime: ['#a3e635', '#4d7c0f'],
  amber: ['#fbbf24', '#b45309'],
  orange: ['#fb923c', '#c2410c'],
  teal: ['#2dd4bf', '#0f766e'],
  indigo: ['#818cf8', '#4f46e5'],
  sky: ['#38bdf8', '#0369a1'],
  rose: ['#fb7185', '#e11d48'],
  red: ['#f87171', '#b91c1c'],
  emerald: ['#34d399', '#047857'],
  fuchsia: ['#e879f9', '#a21caf'],
  blue: ['#60a5fa', '#1d4ed8'],
  yellow: ['#facc15', '#a16207'],
  purple: ['#c084fc', '#7e22ce'],
  green: ['#4ade80', '#15803d'],
  slate: ['#cbd5e1', '#475569'],
  gold: ['#e9b949', '#946200']
};

// The base policy. A game may widen img-src (bare https hosts) or worker-src ('blob:' only) in game.json
// and must explain why in its TECHNICAL_SPECIFICATION.md. Script and style sources can never be widened.
const BASE_CSP = {
  'default-src': ["'none'"],
  'base-uri': ["'none'"],
  'connect-src': ["'none'"],
  'form-action': ["'none'"],
  'img-src': ["'self'", 'data:', 'blob:'],
  'manifest-src': ["'self'"],
  'object-src': ["'none'"],
  // 'self': the service worker that lets the games be installed and work offline (sw.js, registered only over https).
  'worker-src': ["'self'"]
};
const EXTENDABLE = {
  'img-src': (source) => /^https:\/\/[a-z0-9.-]+$/.test(source),
  'worker-src': (source) => source === 'blob:'
};

export async function listGames() {
  const entries = await readdir(gamesDirectory, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isDirectory() && existsSync(resolve(gamesDirectory, entry.name, 'game.json')))
    .map((entry) => entry.name)
    .sort();
}

export async function readManifest(name) {
  const manifest = JSON.parse(await readFile(resolve(gamesDirectory, name, 'game.json'), 'utf8'));
  for (const key of ['name', 'title', 'version', 'summary', 'tagline', 'glyph', 'accent']) {
    if (typeof manifest[key] !== 'string' || !manifest[key]) throw new Error(name + '/game.json: "' + key + '" is required.');
  }
  if (manifest.name !== name) throw new Error(name + '/game.json: "name" must equal the folder name.');
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name)) throw new Error(name + ': folder name must be kebab-case.');
  if (!/^\d+\.\d+\.\d+$/.test(manifest.version)) throw new Error(name + '/game.json: "version" must be X.Y.Z.');
  if (!ACCENTS[manifest.accent]) throw new Error(name + '/game.json: "accent" must be one of ' + Object.keys(ACCENTS).join(', ') + '.');
  if (!Array.isArray(manifest.tags) || !manifest.tags.length) throw new Error(name + '/game.json: "tags" must be a non-empty array.');
  if (manifest.icon !== undefined && (typeof manifest.icon !== 'string' || !/^[MmLlHhVvCcSsQqTtAaZz0-9 .,-]+$/.test(manifest.icon))) {
    throw new Error(name + '/game.json: "icon" must be SVG path data (viewBox 0 0 100 100).');
  }
  if (manifest.kits !== undefined && (!Array.isArray(manifest.kits) || !manifest.kits.every((kit) => KITS.includes(kit)))) {
    throw new Error(name + '/game.json: "kits" must list folders of shared/: ' + KITS.join(', ') + '.');
  }
  if (typeof manifest.order !== 'number') throw new Error(name + '/game.json: "order" (number) is required.');
  for (const [directive, sources] of Object.entries(manifest.csp ?? {})) {
    const valid = EXTENDABLE[directive];
    if (!valid) throw new Error(name + '/game.json: CSP directive ' + directive + ' cannot be extended.');
    for (const source of sources) {
      if (!valid(source)) throw new Error(name + '/game.json: CSP source not allowed for ' + directive + ': ' + source);
    }
  }
  return manifest;
}

export const artifactPath = (name) => (name === 'index' ? resolve(root, 'index.html') : resolve(appsDirectory, name + '.html'));

const sha256 = (value) => createHash('sha256').update(value, 'utf8').digest('base64');
// Normalise line endings: the HTML parser turns CR into LF, which would change the hashed text.
const read = async (path) => (await readFile(path, 'utf8')).replace(/\r\n?/g, '\n');
export const escapeHtml = (value) =>
  String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Module syntax -> one shared classic-script scope.
function bundleModule(source) {
  return source
    .replace(/^import\s[^;]*?from\s*['"][^'"]+['"];?[ \t]*\n/gm, '')
    .replace(/^export (?=(?:async\s+)?function|const|let|class)/gm, '')
    .trim();
}

// Top-level names of the joined script; a repeated name would break or shadow silently.
function topLevelNames(script) {
  const names = [];
  for (const match of script.matchAll(/^(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)|^(?:const|let|var|class)\s+([A-Za-z_$][\w$]*)/gm)) {
    names.push(match[1] ?? match[2]);
  }
  return names;
}

/** The game's mark: its SVG icon (path data, viewBox 0 0 100 100) when it has one, else its glyph. */
export function markHtml(manifest) {
  if (manifest.icon) return '<svg viewBox="0 0 100 100" aria-hidden="true" focusable="false"><path d="' + manifest.icon + '"/></svg>';
  return escapeHtml(manifest.glyph);
}

function favicon(manifest, accent) {
  const mark = manifest.icon
    ? "<path transform='translate(12 10) scale(.4)' fill='" + accent + "' d='" + manifest.icon + "'/>"
    : "<text x='32' y='45' font-size='34' font-family='system-ui,sans-serif' font-weight='700' text-anchor='middle' fill='" + accent + "'>" + escapeHtml(manifest.glyph) + '</text>';
  const svg = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><rect width='64' height='64' rx='14' fill='#070a12'/>" +
    "<rect x='2' y='2' width='60' height='60' rx='12' fill='none' stroke='" + accent + "' stroke-opacity='.55' stroke-width='2'/>" + mark + '</svg>';
  return 'data:image/svg+xml,' + encodeURIComponent(svg).replace(/'/g, '%27');
}

function cspFor(manifest, script, style) {
  const policy = structuredClone(BASE_CSP);
  for (const [directive, sources] of Object.entries(manifest.csp ?? {})) {
    policy[directive] = policy[directive].filter((source) => source !== "'none'").concat(sources);
  }
  policy['script-src'] = ["'sha256-" + sha256(script) + "'"];
  policy['style-src'] = ["'sha256-" + sha256(style) + "'"];
  return Object.keys(policy).sort().map((directive) => directive + ' ' + policy[directive].join(' ')).join('; ');
}

function topbar(manifest) {
  return [
    '<header class="topbar">',
    '  <a class="back" href="../index.html" aria-label="All games"><span aria-hidden="true">◂</span><span class="back-text">Games</span></a>',
    '  <div class="brand">',
    '    <span class="brand-mark" aria-hidden="true">' + markHtml(manifest) + '</span>',
    '    <div class="brand-text">',
    '      <h1>' + escapeHtml(manifest.title) + '</h1>',
    '      <p class="brand-sub">' + escapeHtml(manifest.tagline) + '</p>',
    '    </div>',
    '  </div>',
    '  <div class="topbar-right">',
    '    <span class="badge" title="Runs in your browser. Nothing is sent anywhere."><span class="dot ok" aria-hidden="true"></span>Offline</span>',
    '    <button id="themeToggle" class="button ghost small" type="button" aria-pressed="true">Light</button>',
    '  </div>',
    '</header>'
  ].join('\n');
}

function footer(label, version) {
  return '<footer class="footer"><span>games · ' + escapeHtml(label) + ' v' + version + '</span><span>Offline · no ads · no tracking</span>' +
    '<span>by ' + AUTHOR + '</span></footer>';
}

/** Wraps a page body into the standard document. */
function page({ manifest, root, bodyClass, title, description, body, style, script }) {
  const [dark] = ACCENTS[manifest.accent];
  const csp = cspFor(manifest, script, style);
  return [
    '<!doctype html>',
    '<html lang="en" data-theme="dark" data-accent="' + manifest.accent + '" data-root="' + root + '">',
    '<head>',
    '<meta charset="UTF-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">',
    '<meta http-equiv="Content-Security-Policy" content="' + csp + '">',
    '<meta name="description" content="' + escapeHtml(description) + '">',
    '<meta name="theme-color" content="#05070d">',
    '<meta name="color-scheme" content="dark light">',
    '<meta name="mobile-web-app-capable" content="yes">',
    '<meta name="apple-mobile-web-app-capable" content="yes">',
    '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">',
    '<meta name="apple-mobile-web-app-title" content="' + escapeHtml(manifest.title) + '">',
    '<meta name="format-detection" content="telephone=no">',
    '<title>' + escapeHtml(title) + '</title>',
    '<link rel="icon" href="' + favicon(manifest, dark) + '">',
    '<style>' + style + '</style>',
    '</head>',
    '<body class="' + bodyClass + '">',
    body.trim(),
    '<script>' + script + '</script>',
    '</body>',
    '</html>',
    ''
  ].join('\n');
}

function assemble(name, parts) {
  const script = parts.map(bundleModule).filter(Boolean).join('\n\n').replaceAll('</script', '<\\/script') + '\n';
  const names = topLevelNames(script);
  const repeated = names.filter((value, index) => names.indexOf(value) !== index);
  if (repeated.length) throw new Error(name + ': top-level name declared twice: ' + [...new Set(repeated)].join(', '));
  return script;
}

function checkOutput(name, output) {
  const left = output.match(/__[A-Z]+__/g);
  if (left) throw new Error(name + ': placeholder not replaced: ' + [...new Set(left)].join(', '));
  // Only data: URIs, in-page anchors and links between the pages of this repository.
  const external = output.match(/\s(?:href|src)="(?!data:|#|\.\.\/index\.html"|apps\/[a-z0-9-]+\.html")[^"]+"/g);
  if (external) throw new Error(name + ': external references in the page: ' + external.join(', '));
}

const [sharedKit, sharedGame, sharedStyles] = await Promise.all([
  read(resolve(sharedDirectory, 'kit.js')),
  read(resolve(sharedDirectory, 'game.js')),
  read(resolve(sharedDirectory, 'game.css'))
]);

const ASSET_TYPES = { '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };

async function pictures(directory) {
  if (!existsSync(directory)) return [];
  const files = (await readdir(directory)).filter((file) => ASSET_TYPES[extname(file)]).sort();
  return Promise.all(files.map(async (file) =>
    [basename(file, extname(file)), 'data:' + ASSET_TYPES[extname(file)] + ';base64,' + (await readFile(resolve(directory, file))).toString('base64')]));
}

/**
 * Pictures of the game's kits (shared/<kit>/art/) and of the game (games/<name>/assets/, WebP, PNG, JPEG, SVG),
 * embedded in the page as data: URIs, so the page stays one self-contained file: `GAME_ASSETS['king-spades']` is
 * the data: URI of king-spades.webp. A game's own picture wins over a kit's of the same name.
 */
async function readAssets(name, kits) {
  const entries = [];
  for (const kit of kits) entries.push(...(await pictures(resolve(sharedDirectory, kit, 'art'))));
  entries.push(...(await pictures(resolve(gamesDirectory, name, 'assets'))));
  if (!entries.length) return '';
  return '// Pictures, embedded as data: URIs by the build.\nconst GAME_ASSETS = Object.freeze(' + JSON.stringify(Object.fromEntries(entries)) + ');';
}

/** A kit's scripts and styles, each in file-name order. */
async function readKit(kit) {
  const directory = resolve(sharedDirectory, kit);
  const files = (await readdir(directory)).sort();
  const scripts = await Promise.all(files.filter((file) => file.endsWith('.js')).map((file) => read(resolve(directory, file))));
  const styles = await Promise.all(files.filter((file) => file.endsWith('.css')).map((file) => read(resolve(directory, file))));
  return { scripts, styles };
}

export async function buildGame(name) {
  const manifest = await readManifest(name);
  const src = resolve(gamesDirectory, name, 'src');
  const [template, styles, core, app] = await Promise.all(
    ['template.html', 'styles.css', 'core.js', 'app.js'].map((file) => read(resolve(src, file)))
  );
  const kits = await Promise.all((manifest.kits ?? []).map(readKit));
  const script = assemble(name, [sharedKit, sharedGame, await readAssets(name, manifest.kits ?? []), ...kits.flatMap((kit) => kit.scripts), core, app]);
  const style = [sharedStyles, ...kits.flatMap((kit) => kit.styles), styles].map((part) => part.trim()).join('\n\n') + '\n';
  const body = template
    .replace('__TOPBAR__', () => topbar(manifest))
    .replace('__FOOTER__', () => footer(name, manifest.version))
    .replaceAll('__VERSION__', () => manifest.version);
  const output = page({
    manifest,
    root: '../',
    bodyClass: 'game game-' + name,
    title: manifest.title + ' · Games',
    description: manifest.summary,
    body,
    style,
    script
  });
  checkOutput(name, output);
  return output;
}

export async function buildHub() {
  const manifest = JSON.parse(await read(resolve(hubDirectory, 'hub.json')));
  const games = (await Promise.all((await listGames()).map(readManifest))).sort((a, b) => a.order - b.order);
  const [template, styles, app] = await Promise.all(['template.html', 'styles.css', 'app.js'].map((file) => read(resolve(hubDirectory, file))));
  const cards = games.map((game, index) => [
    '<a class="card" href="apps/' + game.name + '.html" data-accent="' + game.accent + '" data-game="' + game.name + '">',
    '  <span class="card-index">' + String(index + 1).padStart(2, '0') + '</span>',
    '  <span class="card-glyph" aria-hidden="true">' + markHtml(game) + '</span>',
    '  <span class="card-title">' + escapeHtml(game.title) + '</span>',
    '  <span class="card-tagline">' + escapeHtml(game.tagline) + '</span>',
    '  <span class="card-summary">' + escapeHtml(game.summary) + '</span>',
    '  <span class="card-tags">' + game.tags.map((tag) => '<span class="chip">' + escapeHtml(tag) + '</span>').join('') + '</span>',
    '  <span class="card-foot"><span class="card-version">v' + game.version + '</span><span class="card-play">Play <span aria-hidden="true">▸</span></span></span>',
    '</a>'
  ].join('\n')).join('\n');
  const script = assemble('hub', [sharedKit, sharedGame, app]);
  const style = sharedStyles.trim() + '\n\n' + styles.trim() + '\n';
  const body = template
    .replace('__GAMES__', () => cards)
    .replace('__COUNT__', () => String(games.length))
    .replace('__FOOTER__', () => footer('hub', manifest.version))
    .replaceAll('__VERSION__', () => manifest.version);
  const output = page({ manifest, root: './', bodyClass: 'hub', title: manifest.title, description: manifest.summary, body, style, script });
  checkOutput('hub', output);
  return output;
}

export const buildPage = (name) => (name === 'index' ? buildHub() : buildGame(name));

/* ---------- install as an app: web manifest and service worker (served from GitHub Pages) ---------- */

export const ICONS = [
  { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
  { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
  { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  { src: 'icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png', purpose: 'any' }
];

/** manifest.webmanifest: the hub is the app; every game opens inside it. */
export async function buildWebManifest() {
  const hub = JSON.parse(await read(resolve(hubDirectory, 'hub.json')));
  const manifest = {
    id: './',
    name: hub.title + ' · ' + hub.tagline,
    short_name: hub.title,
    description: hub.summary,
    lang: 'en',
    start_url: './index.html',
    scope: './',
    display: 'standalone',
    orientation: 'any',
    background_color: '#05070d',
    theme_color: '#05070d',
    categories: ['games', 'entertainment'],
    icons: ICONS.filter((icon) => !icon.src.includes('apple'))
  };
  return JSON.stringify(manifest, null, 2) + '\n';
}

/**
 * sw.js: keeps every page, the manifest and the icons in a cache, so the installed app works offline. Pages are
 * fetched fresh when online (and the copy updated), and come from the cache when not. The cache name carries a
 * hash of everything it holds: a new build installs a new cache and drops the old one.
 */
export async function buildServiceWorker() {
  const games = await listGames();
  const pages = ['index.html', ...games.map((game) => 'apps/' + game + '.html')];
  const hash = createHash('sha256');
  for (const name of ['index', ...games]) hash.update(await buildPage(name));
  hash.update(await buildWebManifest());
  for (const icon of ICONS) {
    const file = resolve(root, icon.src);
    if (!existsSync(file)) throw new Error(icon.src + ' missing: run node scripts/icons.mjs');
    hash.update(await readFile(file));
  }
  const files = ['./', ...pages.map((page) => './' + page), './manifest.webmanifest', ...ICONS.map((icon) => './' + icon.src)];
  return [
    '// Service worker for the installed app (built by scripts/build.mjs; do not edit). Same-origin files only.',
    "const CACHE = 'games-" + hash.digest('hex').slice(0, 12) + "';",
    'const FILES = ' + JSON.stringify(files, null, 2) + ';',
    '',
    "self.addEventListener('install', (event) => {",
    '  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));',
    '});',
    '',
    "self.addEventListener('activate', (event) => {",
    '  event.waitUntil(',
    "    caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith('games-') && key !== CACHE).map((key) => caches.delete(key))))",
    '      .then(() => self.clients.claim())',
    '  );',
    '});',
    '',
    "self.addEventListener('fetch', (event) => {",
    '  const { request } = event;',
    "  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;",
    '  event.respondWith(',
    '    fetch(request)',
    '      .then((response) => {',
    '        if (response.ok) {',
    '          const copy = response.clone();',
    '          caches.open(CACHE).then((cache) => cache.put(request, copy));',
    '        }',
    '        return response;',
    '      })',
    "      .catch(() => caches.match(request, { ignoreSearch: true }).then((hit) => hit || caches.match('./index.html')))",
    '  );',
    '});',
    ''
  ].join('\n');
}

const INSTALL_FILES = { 'manifest.webmanifest': buildWebManifest, 'sw.js': buildServiceWorker };

async function main() {
  const args = process.argv.slice(2);
  const check = args.includes('--check');
  const requested = args.filter((arg) => !arg.startsWith('--'));
  const all = await listGames();
  const unknown = requested.filter((name) => !all.includes(name) && name !== 'index');
  if (unknown.length) {
    console.error('Unknown game: ' + unknown.join(', ') + '. Games: ' + all.join(', '));
    process.exit(2);
  }
  const targets = [...new Set([...(requested.length ? requested : all), 'index'])];
  let stale = 0;
  for (const name of targets) {
    if (name !== 'index' && !existsSync(resolve(gamesDirectory, name, 'src', 'template.html'))) throw new Error(name + ': src/template.html missing.');
    const output = await buildPage(name);
    const target = artifactPath(name);
    const label = name === 'index' ? 'index.html' : 'apps/' + name + '.html';
    if (check) {
      const current = await readFile(target, 'utf8').catch(() => '');
      if (current === output) console.log('ok    ' + label);
      else {
        console.error('STALE ' + label + ' — run: npm run build');
        stale += 1;
      }
    } else {
      await writeFile(target, output, 'utf8');
      console.log('built ' + label + '  (' + (Buffer.byteLength(output) / 1024).toFixed(1) + ' KB)');
    }
  }
  for (const [file, make] of Object.entries(INSTALL_FILES)) {
    const output = await make();
    const target = resolve(root, file);
    if (check) {
      const current = await readFile(target, 'utf8').catch(() => '');
      if (current === output) console.log('ok    ' + file);
      else {
        console.error('STALE ' + file + ' — run: npm run build');
        stale += 1;
      }
    } else {
      await writeFile(target, output, 'utf8');
      console.log('built ' + file);
    }
  }
  if (stale) process.exit(1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await main();
}
