import assert from 'node:assert/strict';
import { listGames } from '../scripts/build.mjs';
import {
  appUrl, assertNoHorizontalScroll, assertStylesApplied, assertThemeToggles, runE2e, waitFor
} from '../shared/test-kit.mjs';

const games = await listGames();

runE2e('hub: cards, saved-game chip, theme shared with the games', async (t, browser) => {
  await browser.open(appUrl('index'));
  await assertStylesApplied(browser);

  await t.test('one card per game', async () => {
    assert.equal(await browser.eval('document.querySelectorAll(".card[data-game]").length'), games.length);
  });

  await t.test('a game in progress shows "Saved game"', async () => {
    await browser.eval('(localStorage.setItem("games.sudoku.save", JSON.stringify({ active: true })), true)');
    await browser.open(appUrl('index'));
    await waitFor(browser, 'document.documentElement.dataset.ready === "true"', 'reloaded');
    assert.equal(await browser.eval('document.querySelectorAll(".chip.resume").length'), 1);
    assert.match(await browser.eval('document.querySelector(\'[data-game="sudoku"] .card-play\').textContent'), /Resume/);
  });

  await t.test('the theme chosen on the hub carries into a game', async () => {
    await assertThemeToggles(browser);
    await browser.eval('(document.getElementById("themeToggle").click(), true)');
    const theme = await browser.eval('document.documentElement.dataset.theme');
    await browser.open(appUrl(games[0]));
    await waitFor(browser, 'document.documentElement.dataset.ready === "true"', 'game loaded');
    assert.equal(await browser.eval('document.documentElement.dataset.theme'), theme);
  });

  await t.test('no sideways scrolling on a phone', async () => {
    await browser.open(appUrl('index'));
    await assertNoHorizontalScroll(browser, 375);
  });
});

/** The repository as a tiny web server on localhost, as GitHub Pages would serve it. */
async function serve() {
  const { createServer } = await import('node:http');
  const { readFile } = await import('node:fs/promises');
  const { extname, join, normalize } = await import('node:path');
  const { root } = await import('../scripts/build.mjs');
  const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
  const server = createServer(async (request, response) => {
    const path = normalize(decodeURIComponent(new URL(request.url, 'http://x').pathname)).replace(/^[/\\]+/, '') || 'index.html';
    try {
      const body = await readFile(join(root, path));
      response.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' });
      response.end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: 'http://localhost:' + server.address().port + '/',
    close: () => {
      server.close();
      server.closeAllConnections();
    }
  };
}

runE2e('install: from a file nothing is added; served, the app is installable and offline', async (t, browser) => {
  await t.test('opened from a file: no manifest, no service worker, no install panel', async () => {
    await browser.open(appUrl('index'));
    assert.equal(await browser.eval('document.querySelectorAll("link[rel=manifest]").length'), 0);
    assert.equal(await browser.eval('document.getElementById("install").hidden'), true);
  });

  const server = await serve();
  try {
    await t.test('served: the manifest is linked and the service worker caches every page', async () => {
      await browser.open(server.url + 'index.html');
      await waitFor(browser, 'document.documentElement.dataset.ready === "true"', 'hub over http');
      assert.equal(await browser.eval('document.querySelector("link[rel=manifest]").getAttribute("href")'), './manifest.webmanifest');
      // Once the worker is active its cache holds every page, the manifest and the icons.
      await browser.eval('(navigator.serviceWorker.ready.then(() => caches.keys()).then((keys) => caches.open(keys.find((key) => key.startsWith("games-"))))' +
        '.then((cache) => cache.keys()).then((requests) => { window.cachedFiles = requests.map((r) => new URL(r.url).pathname); }), true)');
      await waitFor(browser, 'Array.isArray(window.cachedFiles)', 'service worker active with its cache', 15000);
      const cached = await browser.eval('window.cachedFiles');
      for (const game of games) assert.ok(cached.includes('/apps/' + game + '.html'), game + ' is kept for offline play');
      assert.ok(cached.includes('/manifest.webmanifest') && cached.includes('/icons/icon-512.png'));
    });

    await t.test('a game page links the same manifest from one level down', async () => {
      await browser.open(server.url + 'apps/' + games[0] + '.html');
      await waitFor(browser, 'document.documentElement.dataset.ready === "true"', 'game over http');
      assert.equal(await browser.eval('document.querySelector("link[rel=manifest]").getAttribute("href")'), '../manifest.webmanifest');
    });

    if (browser.command) {
      await t.test('Chrome finds nothing in the way of installing', async () => {
        await browser.open(server.url + 'index.html');
        await waitFor(browser, 'document.documentElement.dataset.ready === "true"', 'hub over http');
        let errors = null;
        for (let attempt = 0; attempt < 20; attempt += 1) {
          ({ installabilityErrors: errors } = await browser.command('Page.getInstallabilityErrors'));
          if (!errors.length) break;
          await new Promise((resolve) => setTimeout(resolve, 300));
        }
        assert.deepEqual(errors, []);
        const manifest = await browser.command('Page.getAppManifest');
        assert.deepEqual(manifest.errors, []);
      });
    }

    await t.test('with the server gone, the hub and the games still open from the cache', async () => {
      server.close();
      await browser.open(server.url + 'index.html');
      await waitFor(browser, 'document.documentElement.dataset.ready === "true"', 'hub offline', 10000);
      assert.equal(await browser.eval('document.querySelectorAll(".card[data-game]").length'), games.length);
      await browser.open(server.url + 'apps/' + games.at(-1) + '.html');
      await waitFor(browser, 'document.documentElement.dataset.ready === "true"', 'a game offline', 10000);
    });
  } finally {
    server.close();
  }
});
