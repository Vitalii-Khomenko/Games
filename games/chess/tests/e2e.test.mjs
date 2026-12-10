import assert from 'node:assert/strict';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ChessGame, START_FEN } from '../src/core.js';
import {
  appUrl, assertNoHorizontalScroll, assertStylesApplied, assertThemeToggles, click, runE2e, sleep, tap, text, waitFor
} from '../../../shared/test-kit.mjs';

const sq = (name) => '[data-square="' + ((8 - Number(name[1])) * 8 + name.charCodeAt(0) - 97) + '"]';
const saved = 'JSON.parse(localStorage.getItem("games.chess.save"))';
const move = async (browser, from, to) => {
  await browser.eval(tap(sq(from)));
  await browser.eval(tap(sq(to)));
};

runE2e('chess: engine, undo, rules, checkmate, save and open a file', async (t, browser, work) => {
  await browser.open(appUrl('chess'));
  await assertStylesApplied(browser);
  await waitFor(browser, 'document.querySelectorAll("#board .sq svg.piece").length === 32', '32 pieces');

  await t.test('legal-move markers for the e2 pawn', async () => {
    await browser.eval(tap(sq('e2')));
    assert.equal(await browser.eval('document.querySelectorAll("#board .sq.target").length'), 2);
    await browser.eval(tap(sq('e2')));
    assert.equal(await browser.eval('document.querySelectorAll("#board .sq.target").length'), 0, 'second tap deselects');
  });

  await t.test('the engine answers in a worker', async () => {
    await browser.eval(click('#level [data-value="1"]'));
    await move(browser, 'e2', 'e4');
    await waitFor(browser, saved + '.moves.length === 2', 'engine reply', 15000);
    assert.equal(await browser.eval('document.querySelectorAll("#moveList .move-san").length'), 2);
    assert.match(await browser.eval(text('engineInfo')), /^depth \d+/);
  });

  await t.test('undo goes back to your move', async () => {
    await browser.eval(click('#undoBtn'));
    assert.equal(await browser.eval(saved + '.moves.length'), 0);
    assert.equal(await browser.eval('document.querySelector(\'' + sq('e2') + ' svg.piece\') !== null'), true);
  });

  await t.test('two players: castling and en passant by tapping', async () => {
    await browser.eval(click('#mode [data-value="local"]'));
    await waitFor(browser, saved + '.mode === "local"', 'local mode');
    for (const [from, to] of [['e2', 'e4'], ['a7', 'a6'], ['e4', 'e5'], ['d7', 'd5'], ['e5', 'd6'], ['a6', 'a5'], ['g1', 'f3'], ['a5', 'a4'], ['f1', 'c4'], ['a4', 'a3'], ['e1', 'g1']]) {
      await move(browser, from, to);
    }
    assert.match(await browser.eval(text('moveList')), /exd6.*O-O/s);
    assert.equal(await browser.eval('document.querySelector(\'' + sq('d5') + ' svg.piece\') === null'), true, 'the d5 pawn was taken en passant');
    assert.equal(await browser.eval('document.querySelector(\'' + sq('f1') + ' use\').getAttribute("href")'), '#pc-r', 'the rook jumped to f1');
    await browser.eval(click('#newQuickBtn'));
    await waitFor(browser, 'Boolean(document.querySelector("dialog[open]"))', 'confirm new game');
    await browser.eval(click('dialog[open] .dialog-actions .button.primary'));
    await waitFor(browser, saved + '.moves.length === 0', 'new game');
  });

  await t.test('checkmate stays visible: highlighted king, board badge, status, then the summary', async () => {
    for (const [from, to] of [['e2', 'e4'], ['e7', 'e5'], ['f1', 'c4'], ['b8', 'c6'], ['d1', 'h5'], ['g8', 'f6'], ['h5', 'f7']]) await move(browser, from, to);
    assert.equal(await browser.eval('!document.getElementById("resultBadge").hidden'), true);
    assert.equal(await browser.eval('document.querySelector("#resultBadge .result-title").textContent'), 'Checkmate');
    assert.equal(await browser.eval('document.querySelector(\'' + sq('e8') + '\').classList.contains("mated")'), true);
    assert.match(await browser.eval(text('status')), /^Checkmate! White wins/);
    assert.equal(await browser.eval('Boolean(document.querySelector("dialog[open]"))'), false, 'the summary waits so the mate can be seen');
    await waitFor(browser, 'Boolean(document.querySelector("dialog[open]"))', 'game-over dialog');
    assert.equal(await browser.eval('document.querySelector("dialog[open] .dialog-title").textContent'), 'Checkmate');
    await browser.eval(click('dialog[open] .dialog-actions .button.ghost'));
    await sleep(300);
    assert.match(await browser.eval(text('status')), /^Checkmate! White wins/, 'nothing replaces the result');
    assert.equal(await browser.eval('!document.getElementById("resultBadge").hidden'), true);
    assert.equal(await browser.eval(saved + '.active'), false);
    assert.match(await browser.eval(text('moveList')), /Qxf7#/);
    await browser.eval(tap(sq('e2')));
    assert.match(await browser.eval(text('status')), /^Checkmate!/, 'tapping the board after the end changes nothing');
  });

  await t.test('save a game file, then open it to continue', async () => {
    await browser.eval(click('#newBtn'));
    await waitFor(browser, saved + '.moves.length === 0', 'new game');
    for (const [from, to] of [['d2', 'd4'], ['d7', 'd5'], ['c2', 'c4']]) await move(browser, from, to);
    let file = '';
    if (browser.supportsDownloads) {
      await browser.eval(click('#saveFileBtn'));
      for (let i = 0; i < 80 && !file; i += 1) {
        file = (await readdir(work.downloads)).find((name) => name.endsWith('.pgn') && !name.endsWith('.crdownload')) ?? '';
        if (!file) await sleep(100);
      }
      assert.ok(file, 'a .pgn file was saved');
    } else {
      // This driver cannot catch downloads: write the same file the page would save.
      file = 'chess-20260101-1200.pgn';
      const game = ChessGame.replay(START_FEN, await browser.eval(saved + '.moves'));
      await writeFile(join(work.downloads, file), game.pgn({ extra: [['Mode', 'TwoPlayers'], ['PlayerColor', 'White'], ['EngineLevel', '1']] }));
    }
    const pgn = await readFile(join(work.downloads, file), 'utf8');
    assert.match(pgn, /\[Mode "TwoPlayers"\]/);
    assert.match(pgn, /1\. d4 d5 2\. c4 \*/);

    await browser.eval(click('#newBtn'));
    await waitFor(browser, 'Boolean(document.querySelector("dialog[open]"))', 'confirm new game');
    await browser.eval(click('dialog[open] .dialog-actions .button.primary'));
    await waitFor(browser, saved + '.moves.length === 0', 'empty board');
    await browser.setFiles('#openFile', [join(work.downloads, file)]);
    await waitFor(browser, saved + '.moves.length === 3', 'game opened from the file');
    assert.match(await browser.eval(text('status')), /^Opened chess-.*\.pgn \(3 half-moves\)\. Black to move/);
    await move(browser, 'd5', 'c4');
    assert.deepEqual(await browser.eval(saved + '.moves'), ['d2d4', 'd7d5', 'c2c4', 'd5c4'], 'play continues');
  });

  await t.test('a broken file gives a clear message and keeps the game', async () => {
    const bad = join(work.dir, 'broken.pgn');
    await writeFile(bad, '1. e4 e5 2. Ke3 *');
    await browser.setFiles('#openFile', [bad]);
    await waitFor(browser, 'document.getElementById("status").dataset.status === "error"', 'error status');
    assert.match(await browser.eval(text('status')), /Move 2\. "Ke3" is not legal/);
    assert.equal(await browser.eval(saved + '.moves.length'), 4);
  });

  await t.test('promotion opens a picker', async () => {
    await browser.eval('(localStorage.setItem("games.chess.save", JSON.stringify({ active: true, mode: "local", human: "w", level: 3, flipped: false, startFen: "4k3/P7/8/8/8/8/8/4K3 w - - 0 1", moves: [] })), true)');
    await browser.open(appUrl('chess'));
    await waitFor(browser, 'document.documentElement.dataset.ready === "true"', 'reloaded');
    await move(browser, 'a7', 'a8');
    await waitFor(browser, 'Boolean(document.querySelector("dialog.promotion[open]"))', 'promotion picker');
    await browser.eval(click('dialog.promotion [data-piece="n"]'));
    assert.deepEqual(await browser.eval(saved + '.moves'), ['a7a8n']);
    assert.match(await browser.eval(text('moveList')), /a8=N/);
  });

  await t.test('flip turns the board', async () => {
    await browser.eval(click('#flipBtn'));
    assert.equal(await browser.eval('document.querySelector("#board .sq").dataset.square'), '63');
    await browser.eval(click('#flipBtn'));
  });

  await t.test('theme, and no sideways scrolling on a phone', async () => {
    await assertThemeToggles(browser);
    await assertNoHorizontalScroll(browser, 375);
  });
});
