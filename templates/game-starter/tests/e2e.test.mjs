import assert from 'node:assert/strict';
import {
  appUrl, assertNoHorizontalScroll, assertStylesApplied, assertThemeToggles, click, runE2e, text
} from '../../../shared/test-kit.mjs';

runE2e('__NAME__: board, moves, undo', async (t, browser) => {
  await browser.open(appUrl('__NAME__'));
  await assertStylesApplied(browser);

  await t.test('a tap counts a move; undo takes it back', async () => {
    await browser.eval(click('[data-index="12"]'));
    assert.equal(await browser.eval(text('hudMoves')), '1');
    await browser.eval(click('#undoBtn'));
    assert.equal(await browser.eval(text('hudMoves')), '0');
  });

  await t.test('theme, and no sideways scrolling on a phone', async () => {
    await assertThemeToggles(browser);
    await assertNoHorizontalScroll(browser, 375);
  });
});
