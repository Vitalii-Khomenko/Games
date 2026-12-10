import assert from 'node:assert/strict';
import test from 'node:test';
import { ChessGame, LEVELS, Position, START_FEN, perft, think } from '../src/core.js';

// Reference node counts: https://www.chessprogramming.org/Perft_Results
const PERFT = [
  ['start position', START_FEN, [20, 400, 8902, 197281]],
  ['kiwipete', 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039, 97862]],
  ['position 3', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812, 43238]],
  ['position 4', 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264, 9467]],
  ['position 5', 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486, 62379]],
  ['position 6', 'r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10', [46, 2079, 89890]]
];

for (const [name, fen, counts] of PERFT) {
  test('perft: ' + name, () => {
    counts.forEach((expected, i) => assert.equal(perft(new Position(fen), i + 1), expected, 'depth ' + (i + 1)));
  });
}

test('FEN round trip and SAN', () => {
  const game = new ChessGame();
  assert.equal(game.fen(), START_FEN);
  const sans = ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Bxc6', 'dxc6', 'O-O'].map((uci) => uci);
  for (const san of ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6', 'b5c6', 'd7c6', 'e1g1']) assert.ok(game.play(san), san);
  assert.deepEqual(game.records.map((record) => record.san), sans);
  assert.equal(game.fen(), 'r1bqkbnr/1pp2ppp/p1p5/4p3/4P3/5N2/PPPP1PPP/RNBQ1RK1 b kq - 1 5');
  assert.deepEqual(game.material().taken, { w: ['b'], b: ['n'] }, 'pieces each side has lost');
  assert.equal(game.material().balance, 0);
});

test('SAN disambiguation, promotion and check marks', () => {
  const game = new ChessGame('4k3/P7/8/8/8/8/8/R3K2R w KQ - 0 1');
  assert.equal(game.play('a7a8q').san, 'a8=Q+');
  const rooks = new ChessGame('4k3/8/8/8/8/8/8/R4RK1 w - - 0 1');
  assert.equal(rooks.play('a1d1').san, 'Rad1');
  const files = new ChessGame('4k3/8/R7/8/8/8/8/R5K1 w - - 0 1');
  assert.equal(files.play('a1a3').san, 'R1a3');
  const knights = new ChessGame('4k3/8/8/8/8/2N3N1/8/4K3 w - - 0 1');
  assert.equal(knights.play('c3e2').san, 'Nce2');
});

test('illegal moves are refused; undo restores the position', () => {
  const game = new ChessGame();
  assert.equal(game.play('e2e5'), null);
  assert.equal(game.play('e1e2'), null);
  game.play('e2e4');
  game.undo();
  assert.equal(game.fen(), START_FEN);
  assert.equal(game.records.length, 0);
});

test('castling through check is illegal', () => {
  const game = new ChessGame('4k3/8/8/8/8/8/5r2/4K2R w K - 0 1');
  assert.equal(game.moves().some((move) => move.castle), false);
});

test('checkmate, stalemate and draws', () => {
  const mate = ChessGame.replay(START_FEN, ['f2f3', 'e7e5', 'g2g4', 'd8h4']);
  assert.deepEqual(mate.status(), { over: true, result: '0-1', reason: 'checkmate', winner: 'b', check: true });
  const stale = new ChessGame('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
  assert.equal(stale.status().reason, 'stalemate');
  assert.equal(new ChessGame('8/8/4k3/8/8/2B5/4K3/8 w - - 0 1').status().reason, 'insufficient material');
  assert.equal(new ChessGame('8/8/4k3/8/8/2R5/4K3/8 w - - 100 80').status().reason, 'fifty-move rule');
  const repeat = ChessGame.replay(START_FEN, ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1', 'f6g8']);
  assert.equal(repeat.status().reason, 'threefold repetition');
});

test('PGN export', () => {
  const game = ChessGame.replay(START_FEN, ['f2f3', 'e7e5', 'g2g4', 'd8h4']);
  const pgn = game.pgn({ white: 'You', black: 'Engine' });
  assert.match(pgn, /\[White "You"\]/);
  assert.match(pgn, /\[Result "0-1"\]/);
  assert.match(pgn, /1\. f3 e5 2\. g4 Qh4# 0-1/);
});

test('engine: finds mate in one at every level', () => {
  for (const level of LEVELS) {
    const result = think({ fen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', moves: [], level: level.level, timeMs: 300, seed: 1 });
    assert.equal(result.uci, 'a1a8', level.name);
    assert.equal(result.mate, 1);
  }
});

test('engine: takes a hanging queen, and declines a defended one', () => {
  const free = think({ fen: '4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1', moves: [], level: 3, timeMs: 400, seed: 2 });
  assert.equal(free.san, 'Rxd5');
  // After 1.e4 d5 2.Qh5 Qd6 3.Qxd5 the queen on d5 is guarded by e4: Black must not take it.
  const guarded = think({ fen: START_FEN, moves: ['e2e4', 'd7d5', 'd1h5', 'd8d6', 'h5d5'], level: 3, timeMs: 400, seed: 2 });
  assert.notEqual(guarded.uci, 'd6d5');
});

/* ---------- every rule, one by one ---------- */

const sans = (game) => game.moves().map((move) => move.uci).sort();

test('rules: en passant only right after the double step, and it removes the pawn', () => {
  const game = ChessGame.replay(START_FEN, ['e2e4', 'a7a6', 'e4e5', 'd7d5']);
  const record = game.play('e5d6');
  assert.equal(record.san, 'exd6');
  assert.equal(record.captured, 'p');
  assert.equal(game.board()[27], null, 'the d5 pawn is gone');
  const late = ChessGame.replay(START_FEN, ['e2e4', 'd7d5', 'e4e5', 'a7a6', 'h2h3', 'a6a5']);
  assert.equal(late.play('e5d6'), null, 'the right expires after one move');
});

test('rules: en passant that exposes the king is illegal', () => {
  // White king a5, pawn b5; black pawn c7 → c5, black rook h5: bxc6 would open the rank.
  const game = new ChessGame('4k3/2p5/8/KP5r/8/8/8/8 b - - 0 1');
  game.play('c7c5');
  assert.equal(game.moves().some((move) => move.uci === 'b5c6'), false);
});

test('rules: castling both ways, and the rook moves too', () => {
  const short = new ChessGame('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  assert.equal(short.play('e1g1').san, 'O-O');
  assert.deepEqual(short.board()[61], { color: 'w', type: 'r' });
  assert.equal(short.play('e8c8').san, 'O-O-O');
  assert.deepEqual(short.board()[3], { color: 'b', type: 'r' });
});

test('rules: no castling out of check, through check, into check or past a piece', () => {
  assert.equal(new ChessGame('4k3/8/8/8/8/8/4r3/R3K2R w KQ - 0 1').moves().some((m) => m.castle), false, 'in check');
  assert.equal(new ChessGame('4k3/8/8/8/8/8/3r4/R3K3 w Q - 0 1').moves().some((m) => m.castle), false, 'd1 attacked');
  assert.equal(new ChessGame('4k3/8/8/8/8/8/6r1/4K2R w K - 0 1').moves().some((m) => m.castle), false, 'g1 attacked');
  assert.equal(new ChessGame('4k3/8/8/8/8/8/1r6/R3K3 w Q - 0 1').moves().some((m) => m.castle), true, 'b1 attacked is fine');
  assert.equal(new ChessGame('4k3/8/8/8/8/8/8/RN2K3 w Q - 0 1').moves().some((m) => m.castle), false, 'knight in the way');
});

test('rules: castling rights are lost by king or rook moves and by a captured rook', () => {
  const king = ChessGame.replay('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', ['e1e2', 'a8b8', 'e2e1', 'b8a8']);
  assert.equal(king.moves().some((m) => m.castle), false);
  const rook = ChessGame.replay('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', ['h1h2', 'a8b8', 'h2h1', 'b8a8']);
  assert.deepEqual(rook.moves().filter((m) => m.castle).map((m) => m.uci), ['e1c1']);
  const taken = ChessGame.replay('r3k2r/8/8/8/8/8/6B1/R3K2R w KQkq - 0 1', ['g2a8']);
  assert.deepEqual(taken.moves().filter((m) => m.castle).map((m) => m.uci), ['e8g8'], 'black lost queenside');
});

test('rules: promotion to any piece, with capture', () => {
  for (const [type, letter] of [['q', 'Q'], ['r', 'R'], ['b', 'B'], ['n', 'N']]) {
    const game = new ChessGame('1r2k3/P7/8/8/8/8/8/4K3 w - - 0 1');
    const record = game.play('a7b8' + type);
    assert.equal(record.san.replace(/[+#]/, ''), 'axb8=' + letter);
    assert.deepEqual(game.board()[1], { color: 'w', type });
  }
  assert.equal(new ChessGame('1r2k3/P7/8/8/8/8/8/4K3 w - - 0 1').movesFrom(8).length, 8, '2 squares × 4 pieces');
});

test('rules: pinned pieces cannot leave the pin line, and a king cannot step into check', () => {
  const game = new ChessGame('4k3/4r3/8/8/8/8/4B3/4K3 w - - 0 1');
  assert.equal(game.movesFrom(52).length, 0, 'the e2 bishop is pinned');
  const king = new ChessGame('4k3/8/8/8/8/8/3r4/4K3 w - - 0 1');
  assert.deepEqual(king.movesFrom(60).map((m) => m.uci).sort(), ['e1d2', 'e1f1'].sort());
});

test('rules: checkmate vs stalemate', () => {
  const backRank = ChessGame.replay('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', ['a1a8']);
  assert.equal(backRank.status().reason, 'checkmate');
  assert.equal(backRank.status().winner, 'w');
  assert.equal(backRank.records[0].san, 'Ra8#');
  const stalemate = new ChessGame('k7/8/1Q6/8/8/8/8/7K b - - 0 1');
  assert.deepEqual(stalemate.status(), { over: true, result: '1/2-1/2', reason: 'stalemate', winner: null, check: false });
});

test('rules: insufficient material', () => {
  const draw = (fen) => new ChessGame(fen).status().reason === 'insufficient material';
  assert.ok(draw('8/8/4k3/8/8/8/4K3/8 w - - 0 1'), 'K v K');
  assert.ok(draw('8/8/4k3/8/8/8/4KN2/8 w - - 0 1'), 'K+N v K');
  assert.ok(draw('8/8/4k3/8/8/8/4KB2/8 w - - 0 1'), 'K+B v K');
  assert.ok(draw('8/8/2b1k3/8/8/8/4K3/1B6 w - - 0 1'), 'K+B v K+B, bishops on one colour');
  assert.ok(!draw('8/8/3bk3/8/8/8/4K3/1B6 w - - 0 1'), 'bishops on opposite colours can still mate');
  assert.ok(!draw('8/8/4k3/8/8/8/4KP2/8 w - - 0 1'), 'a pawn is enough');
  assert.ok(!draw('8/8/4k3/8/8/8/3NKN2/8 w - - 0 1'), 'two knights are not an automatic draw');
});

test('rules: fifty-move rule counts from the last capture or pawn move', () => {
  const game = new ChessGame('8/8/4k3/8/8/2R5/4K3/8 w - - 98 80');
  game.play('c3c4');
  assert.equal(game.status().over, false);
  game.play('e6e5');
  assert.equal(game.status().reason, 'fifty-move rule');
  const reset = new ChessGame('8/8/4k3/8/8/2R5/4K2P/8 w - - 99 80');
  reset.play('h2h3');
  assert.equal(reset.status().over, false, 'a pawn move resets the count');
});

test('rules: threefold repetition needs the same castling rights', () => {
  // Rooks shuffle away and back: the first position still had castling rights, so it does not repeat.
  const moves = ['h1h2', 'h8h7', 'h2h1', 'h7h8', 'h1h2', 'h8h7', 'h2h1', 'h7h8'];
  const game = ChessGame.replay('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', moves);
  assert.equal(game.status().over, false, 'the start had other castling rights, so this is only the 2nd time');
  game.play('h1h2'); // 2nd time with these rights (ply 1 still had Black's short castling)
  assert.equal(game.status().over, false);
  game.play('h8h7'); // 3rd time: plies 2, 6 and 10
  assert.equal(game.status().reason, 'threefold repetition');
});

test('rules: undo restores rights, en passant and captured pieces exactly', () => {
  const game = ChessGame.replay(START_FEN, ['e2e4', 'a7a6', 'e4e5', 'd7d5']);
  const before = game.fen();
  game.play('e5d6');
  game.undo();
  assert.equal(game.fen(), before);
  assert.deepEqual(sans(game), sans(ChessGame.replay(START_FEN, ['e2e4', 'a7a6', 'e4e5', 'd7d5'])));
});

/* ---------- saved files ---------- */

test('files: our PGN round-trips with mode, colour and level', () => {
  const game = ChessGame.replay(START_FEN, ['e2e4', 'c7c5', 'g1f3', 'd7d6', 'd2d4', 'c5d4', 'f3d4', 'g8f6', 'b1c3', 'a7a6']);
  const text = game.pgn({ white: 'You', black: 'Engine', extra: [['Mode', 'Engine'], ['PlayerColor', 'White'], ['EngineLevel', '4']] });
  const loaded = ChessGame.fromText(text);
  assert.equal(loaded.game.fen(), game.fen());
  assert.deepEqual(loaded.game.uciMoves(), game.uciMoves());
  assert.equal(loaded.tags.Mode, 'Engine');
  assert.equal(loaded.tags.EngineLevel, '4');
});

test('files: PGN from other programs — comments, variations, NAGs, 0-0, "e8Q", Windows line ends', () => {
  const text = '[Event "Club"]\r\n[White "A"]\r\n\r\n1. e4 {main} e5 2. Nf3 (2. f4 exf4 (2... d5)) Nc6 $1 3. Bc4 Bc5 4. 0-0 Nf6!? ; comment\r\n5. d3 d6 *\r\n';
  const { game, tags } = ChessGame.fromText(text);
  assert.equal(tags.White, 'A');
  assert.deepEqual(game.records.map((record) => record.san), ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'O-O', 'Nf6', 'd3', 'd6']);
  const promo = ChessGame.fromText('[SetUp "1"]\n[FEN "4k3/P7/8/8/8/8/8/4K3 w - - 0 1"]\n\n1. a8Q+ *');
  assert.equal(promo.game.records[0].san, 'a8=Q+');
});

test('files: only the first game of a multi-game file is read', () => {
  const { game } = ChessGame.fromText('[Event "1"]\n\n1. e4 e5 1-0\n\n[Event "2"]\n\n1. d4 d5 0-1\n');
  assert.deepEqual(game.uciMoves(), ['e2e4', 'e7e5']);
});

test('files: a FEN line opens as a position', () => {
  const { game } = ChessGame.fromText('r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 3 20\n');
  assert.equal(game.turn, 'b');
  assert.equal(game.records.length, 0);
});

test('files: clear errors for broken files', () => {
  assert.throws(() => ChessGame.fromText(''), /empty/);
  assert.throws(() => ChessGame.fromText('Shopping list: milk'), /does not hold a chess game/);
  assert.throws(() => ChessGame.fromText('1. e4 e5 2. Ke3'), /Move 2\. "Ke3" is not legal/);
  assert.throws(() => ChessGame.fromText('[FEN "8/8/8/8/8/8/8/8 w - - 0 1"]\n\n*'), /FEN tag/);
});
