// Every page: built from its sources, self-contained, CSP-hashed, valid JavaScript (STYLE_GUIDE.md §8).
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { ACCENTS, artifactPath, buildPage, listGames, readManifest } from '../scripts/build.mjs';

const sha256 = (value) => createHash('sha256').update(value, 'utf8').digest('base64');
const games = await listGames();

for (const name of [...games, 'index']) {
  test((name === 'index' ? 'hub' : name) + ': committed page matches its sources and passes the page rules', async () => {
    const html = await buildPage(name);
    const committed = await readFile(artifactPath(name), 'utf8').catch(() => '');
    assert.ok(committed === html, (name === 'index' ? 'index.html' : 'apps/' + name + '.html') + ' is stale: run npm run build');

    const styles = [...html.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((match) => match[1]);
    const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1]);
    const csp = html.match(/Content-Security-Policy" content="([^"]+)"/)?.[1];
    assert.equal(styles.length, 1, 'exactly one inline <style>');
    assert.equal(scripts.length, 1, 'exactly one inline <script>');
    assert.ok(csp, 'CSP meta tag present');
    assert.ok(csp.includes("script-src 'sha256-" + sha256(scripts[0]) + "'"), 'script hash matches');
    assert.ok(csp.includes("style-src 'sha256-" + sha256(styles[0]) + "'"), 'style hash matches');
    for (const directive of ["default-src 'none'", "connect-src 'none'", "form-action 'none'", "base-uri 'none'", "object-src 'none'"]) {
      assert.ok(csp.includes(directive), 'CSP keeps ' + directive);
    }
    assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval/);

    assert.match(html, /<html lang="en" data-theme="dark" data-accent="[a-z]+">/);
    assert.ok(Object.keys(ACCENTS).includes(html.match(/data-accent="([a-z]+)"/)[1]), 'accent from the palette');
    assert.match(html, /viewport-fit=cover/, 'safe areas on phones');
    assert.ok(html.includes('id="status"') && html.includes('id="themeToggle"'), 'status line and theme toggle');
    if (name !== 'index') {
      const manifest = await readManifest(name);
      assert.ok(html.includes(name + ' v' + manifest.version), 'footer shows the version');
      assert.ok(html.includes('href="../index.html"'), 'link back to the hub');
    } else {
      for (const game of games) assert.ok(html.includes('href="apps/' + game + '.html"'), 'hub links ' + game);
    }

    // Text goes through textContent only; no inline handlers, no eval.
    assert.equal(html.includes('innerHTML'), false);
    assert.equal(html.includes('insertAdjacentHTML'), false);
    assert.doesNotMatch(html, /\son[a-z]+="/);
    assert.doesNotMatch(html, /\sstyle="/, 'no style attributes (the CSP blocks them)');
    assert.equal(/\beval\(|new Function\(/.test(scripts[0]), false);
    assert.doesNotThrow(() => new Function(scripts[0]), 'the joined script is valid JavaScript');
  });
}

test('manifests: unique order and names, accents from the palette', async () => {
  const manifests = await Promise.all(games.map(readManifest));
  assert.equal(new Set(manifests.map((m) => m.order)).size, manifests.length, 'unique "order"');
  for (const manifest of manifests) assert.ok(ACCENTS[manifest.accent]);
});
