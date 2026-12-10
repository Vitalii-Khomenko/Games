// Chess rules, notation and engine (no DOM).
//
// Everything lives inside chessKernel() and uses nothing from outside it, so the same code can run in a
// Web Worker: app.js starts the worker from chessKernel.toString(). The board is 0x88 (index = row * 16 + col,
// row 0 = rank 8); the UI uses 0–63 (row * 8 + col). Moves are integers: from | to << 7 | promo << 14 | flags << 17.
export function chessKernel() {
  const WHITE = 0;
  const BLACK = 1;
  const PAWN = 1;
  const KNIGHT = 2;
  const BISHOP = 3;
  const ROOK = 4;
  const QUEEN = 5;
  const KING = 6;
  const TYPE_LETTERS = ' pnbrqk';
  const F_CAPTURE = 1;
  const F_EP = 2;
  const F_CASTLE = 4;
  const F_DOUBLE = 8;
  const F_PROMO = 16;
  const KNIGHT_STEPS = [-33, -31, -18, -14, 14, 18, 31, 33];
  const BISHOP_STEPS = [-17, -15, 15, 17];
  const ROOK_STEPS = [-16, -1, 1, 16];
  const KING_STEPS = [-17, -16, -15, -1, 1, 15, 16, 17];
  const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

  const colorOf = (piece) => piece >> 3;
  const typeOf = (piece) => piece & 7;
  const makePiece = (color, type) => (color << 3) | type;
  const to64 = (sq) => (sq >> 4) * 8 + (sq & 7);
  const to88 = (index) => (index >> 3) * 16 + (index & 7);
  const squareName = (sq) => 'abcdefgh'[sq & 7] + (8 - (sq >> 4));
  const parseSquare = (name) => (/^[a-h][1-8]$/.test(name) ? (8 - Number(name[1])) * 16 + name.charCodeAt(0) - 97 : -1);
  const encode = (from, to, promo, flags) => from | (to << 7) | (promo << 14) | (flags << 17);
  const moveFrom = (move) => move & 127;
  const moveTo = (move) => (move >> 7) & 127;
  const movePromo = (move) => (move >> 14) & 7;
  const moveFlags = (move) => move >> 17;
  const onBoard = (sq) => (sq & 0x88) === 0;

  // Castling rights: 1 = white king side, 2 = white queen side, 4 = black king side, 8 = black queen side.
  const CASTLE_MASK = new Uint8Array(128).fill(15);
  CASTLE_MASK[0x74] = 12;
  CASTLE_MASK[0x77] = 14;
  CASTLE_MASK[0x70] = 13;
  CASTLE_MASK[0x04] = 3;
  CASTLE_MASK[0x07] = 11;
  CASTLE_MASK[0x00] = 7;

  // Zobrist keys (two 32-bit halves), fixed seed so hashes are the same in every run.
  let zSeed = 0x2545f491;
  const rand32 = () => {
    zSeed ^= zSeed << 13;
    zSeed ^= zSeed >>> 17;
    zSeed ^= zSeed << 5;
    return zSeed | 0;
  };
  const Z_PIECE = [new Int32Array(16 * 128), new Int32Array(16 * 128)];
  const Z_CASTLE = [new Int32Array(16), new Int32Array(16)];
  const Z_EP = [new Int32Array(8), new Int32Array(8)];
  for (const table of [...Z_PIECE, ...Z_CASTLE, ...Z_EP]) for (let i = 0; i < table.length; i += 1) table[i] = rand32();
  const Z_SIDE = [rand32(), rand32()];

  /* ================= position ================= */

  class Position {
    constructor(fen = START_FEN) {
      this.board = new Int8Array(128);
      this.stack = [];
      this.historyLo = [];
      this.historyHi = [];
      this.load(fen);
    }

    load(fen) {
      const parts = String(fen).trim().split(/\s+/);
      if (parts.length < 4) throw new Error('Invalid FEN: expected at least 4 fields.');
      const [placement, side, castling, ep, half = '0', full = '1'] = parts;
      const rows = placement.split('/');
      if (rows.length !== 8) throw new Error('Invalid FEN: expected 8 ranks.');
      this.board.fill(0);
      this.kings = [-1, -1];
      rows.forEach((row, r) => {
        let c = 0;
        for (const char of row) {
          if (/[1-8]/.test(char)) {
            c += Number(char);
            continue;
          }
          const type = TYPE_LETTERS.indexOf(char.toLowerCase());
          if (type < 1 || c > 7) throw new Error('Invalid FEN: bad piece "' + char + '".');
          const color = char === char.toUpperCase() ? WHITE : BLACK;
          const sq = r * 16 + c;
          if (type === KING) {
            if (this.kings[color] !== -1) throw new Error('Invalid FEN: two kings of one colour.');
            this.kings[color] = sq;
          }
          if (type === PAWN && (r === 0 || r === 7)) throw new Error('Invalid FEN: pawn on the first or last rank.');
          this.board[sq] = makePiece(color, type);
          c += 1;
        }
        if (c !== 8) throw new Error('Invalid FEN: rank ' + (8 - r) + ' does not have 8 squares.');
      });
      if (this.kings[WHITE] < 0 || this.kings[BLACK] < 0) throw new Error('Invalid FEN: each side needs one king.');
      if (side !== 'w' && side !== 'b') throw new Error('Invalid FEN: side to move must be w or b.');
      this.side = side === 'w' ? WHITE : BLACK;
      this.castling = 0;
      if (castling !== '-') {
        for (const char of castling) {
          const bit = 'KQkq'.indexOf(char);
          if (bit < 0) throw new Error('Invalid FEN: bad castling field.');
          this.castling |= 1 << bit;
        }
      }
      // Drop rights that the pieces cannot have.
      const has = (sq, piece) => this.board[sq] === piece;
      if (!has(0x74, makePiece(WHITE, KING))) this.castling &= ~3;
      if (!has(0x77, makePiece(WHITE, ROOK))) this.castling &= ~1;
      if (!has(0x70, makePiece(WHITE, ROOK))) this.castling &= ~2;
      if (!has(0x04, makePiece(BLACK, KING))) this.castling &= ~12;
      if (!has(0x07, makePiece(BLACK, ROOK))) this.castling &= ~4;
      if (!has(0x00, makePiece(BLACK, ROOK))) this.castling &= ~8;
      this.ep = ep === '-' ? -1 : parseSquare(ep);
      if (ep !== '-' && this.ep < 0) throw new Error('Invalid FEN: bad en passant square.');
      if (this.ep >= 0 && !this.epCapturable(this.ep, this.side)) this.ep = -1;
      this.halfmove = Math.max(0, Number.parseInt(half, 10) || 0);
      this.fullmove = Math.max(1, Number.parseInt(full, 10) || 1);
      this.stack.length = 0;
      this.historyLo.length = 0;
      this.historyHi.length = 0;
      this.computeHash();
      if (this.attacked(this.kings[this.side ^ 1], this.side)) throw new Error('Invalid FEN: the side not to move is in check.');
      return this;
    }

    /** True when a pawn of `side` can capture onto the en passant square. */
    epCapturable(epSquare, side) {
      const pawn = makePiece(side, PAWN);
      const from = side === WHITE ? [epSquare + 15, epSquare + 17] : [epSquare - 15, epSquare - 17];
      return from.some((sq) => onBoard(sq) && this.board[sq] === pawn);
    }

    computeHash() {
      let lo = 0;
      let hi = 0;
      for (let sq = 0; sq < 128; sq += 1) {
        if (!onBoard(sq) || !this.board[sq]) continue;
        lo ^= Z_PIECE[0][this.board[sq] * 128 + sq];
        hi ^= Z_PIECE[1][this.board[sq] * 128 + sq];
      }
      lo ^= Z_CASTLE[0][this.castling];
      hi ^= Z_CASTLE[1][this.castling];
      if (this.ep >= 0) {
        lo ^= Z_EP[0][this.ep & 7];
        hi ^= Z_EP[1][this.ep & 7];
      }
      if (this.side === BLACK) {
        lo ^= Z_SIDE[0];
        hi ^= Z_SIDE[1];
      }
      this.hashLo = lo;
      this.hashHi = hi;
    }

    fen() {
      let out = '';
      for (let r = 0; r < 8; r += 1) {
        let empty = 0;
        for (let c = 0; c < 8; c += 1) {
          const piece = this.board[r * 16 + c];
          if (!piece) {
            empty += 1;
            continue;
          }
          if (empty) out += empty;
          empty = 0;
          const letter = TYPE_LETTERS[typeOf(piece)];
          out += colorOf(piece) === WHITE ? letter.toUpperCase() : letter;
        }
        if (empty) out += empty;
        if (r < 7) out += '/';
      }
      let rights = '';
      'KQkq'.split('').forEach((char, bit) => {
        if (this.castling & (1 << bit)) rights += char;
      });
      return [out, this.side === WHITE ? 'w' : 'b', rights || '-', this.ep >= 0 ? squareName(this.ep) : '-', this.halfmove, this.fullmove].join(' ');
    }

    /** Is `sq` attacked by any piece of colour `by`? */
    attacked(sq, by) {
      const board = this.board;
      const pawn = makePiece(by, PAWN);
      if (by === WHITE) {
        if (onBoard(sq + 15) && board[sq + 15] === pawn) return true;
        if (onBoard(sq + 17) && board[sq + 17] === pawn) return true;
      } else {
        if (onBoard(sq - 15) && board[sq - 15] === pawn) return true;
        if (onBoard(sq - 17) && board[sq - 17] === pawn) return true;
      }
      const knight = makePiece(by, KNIGHT);
      for (const step of KNIGHT_STEPS) if (onBoard(sq + step) && board[sq + step] === knight) return true;
      const king = makePiece(by, KING);
      for (const step of KING_STEPS) if (onBoard(sq + step) && board[sq + step] === king) return true;
      const rook = makePiece(by, ROOK);
      const bishop = makePiece(by, BISHOP);
      const queen = makePiece(by, QUEEN);
      for (const step of ROOK_STEPS) {
        for (let t = sq + step; onBoard(t); t += step) {
          const piece = board[t];
          if (piece) {
            if (piece === rook || piece === queen) return true;
            break;
          }
        }
      }
      for (const step of BISHOP_STEPS) {
        for (let t = sq + step; onBoard(t); t += step) {
          const piece = board[t];
          if (piece) {
            if (piece === bishop || piece === queen) return true;
            break;
          }
        }
      }
      return false;
    }

    inCheck(color = this.side) {
      return this.attacked(this.kings[color], color ^ 1);
    }

    /** Pseudo-legal moves into `list`. With `tactical`, only captures and queen promotions. */
    generate(list = [], tactical = false) {
      const board = this.board;
      const us = this.side;
      const them = us ^ 1;
      const forward = us === WHITE ? -16 : 16;
      const startRow = us === WHITE ? 6 : 1;
      const lastRow = us === WHITE ? 0 : 7;
      const addPawn = (from, to, flags) => {
        if (to >> 4 === lastRow) {
          list.push(encode(from, to, QUEEN, flags | F_PROMO));
          if (!tactical) for (const promo of [KNIGHT, ROOK, BISHOP]) list.push(encode(from, to, promo, flags | F_PROMO));
        } else if (!tactical || flags & F_CAPTURE) {
          list.push(encode(from, to, 0, flags));
        }
      };
      for (let sq = 0; sq < 128; sq += 1) {
        if (sq & 0x88) {
          sq += 7;
          continue;
        }
        const piece = board[sq];
        if (!piece || colorOf(piece) !== us) continue;
        const type = typeOf(piece);
        if (type === PAWN) {
          const one = sq + forward;
          if (onBoard(one) && !board[one]) {
            addPawn(sq, one, 0);
            if (!tactical && sq >> 4 === startRow && !board[one + forward]) list.push(encode(sq, one + forward, 0, F_DOUBLE));
          }
          for (const side of [-1, 1]) {
            const target = one + side;
            if (!onBoard(target)) continue;
            if (board[target] && colorOf(board[target]) === them) addPawn(sq, target, F_CAPTURE);
            else if (target === this.ep) list.push(encode(sq, target, 0, F_CAPTURE | F_EP));
          }
        } else if (type === KNIGHT || type === KING) {
          for (const step of type === KNIGHT ? KNIGHT_STEPS : KING_STEPS) {
            const target = sq + step;
            if (!onBoard(target)) continue;
            const other = board[target];
            if (!other) {
              if (!tactical) list.push(encode(sq, target, 0, 0));
            } else if (colorOf(other) === them) {
              list.push(encode(sq, target, 0, F_CAPTURE));
            }
          }
          if (type === KING && !tactical) this.castles(sq, list);
        } else {
          const steps = type === BISHOP ? BISHOP_STEPS : type === ROOK ? ROOK_STEPS : KING_STEPS;
          for (const step of steps) {
            for (let target = sq + step; onBoard(target); target += step) {
              const other = board[target];
              if (!other) {
                if (!tactical) list.push(encode(sq, target, 0, 0));
              } else {
                if (colorOf(other) === them) list.push(encode(sq, target, 0, F_CAPTURE));
                break;
              }
            }
          }
        }
      }
      return list;
    }

    castles(kingSquare, list) {
      const board = this.board;
      const us = this.side;
      const them = us ^ 1;
      const home = us === WHITE ? 0x74 : 0x04;
      if (kingSquare !== home) return;
      const rook = makePiece(us, ROOK);
      const kingSide = us === WHITE ? 1 : 4;
      const queenSide = us === WHITE ? 2 : 8;
      if (this.castling & kingSide && !board[home + 1] && !board[home + 2] && board[home + 3] === rook &&
        !this.attacked(home, them) && !this.attacked(home + 1, them) && !this.attacked(home + 2, them)) {
        list.push(encode(home, home + 2, 0, F_CASTLE));
      }
      if (this.castling & queenSide && !board[home - 1] && !board[home - 2] && !board[home - 3] && board[home - 4] === rook &&
        !this.attacked(home, them) && !this.attacked(home - 1, them) && !this.attacked(home - 2, them)) {
        list.push(encode(home, home - 2, 0, F_CASTLE));
      }
    }

    xorPiece(piece, sq) {
      this.hashLo ^= Z_PIECE[0][piece * 128 + sq];
      this.hashHi ^= Z_PIECE[1][piece * 128 + sq];
    }

    /** Plays a pseudo-legal move. Returns false (and takes it back) when it leaves the own king in check. */
    make(move) {
      const board = this.board;
      const from = moveFrom(move);
      const to = moveTo(move);
      const promo = movePromo(move);
      const flags = moveFlags(move);
      const us = this.side;
      const them = us ^ 1;
      const piece = board[from];
      const captureSquare = flags & F_EP ? to + (us === WHITE ? 16 : -16) : to;
      const captured = board[captureSquare];
      this.stack.push(move, captured, this.castling, this.ep, this.halfmove, this.hashLo, this.hashHi);
      this.historyLo.push(this.hashLo);
      this.historyHi.push(this.hashHi);

      this.xorPiece(piece, from);
      if (captured) {
        this.xorPiece(captured, captureSquare);
        board[captureSquare] = 0;
      }
      const placed = promo ? makePiece(us, promo) : piece;
      board[from] = 0;
      board[to] = placed;
      this.xorPiece(placed, to);
      if (flags & F_CASTLE) {
        const rookFrom = to > from ? from + 3 : from - 4;
        const rookTo = to > from ? from + 1 : from - 1;
        const rook = board[rookFrom];
        board[rookTo] = rook;
        board[rookFrom] = 0;
        this.xorPiece(rook, rookFrom);
        this.xorPiece(rook, rookTo);
      }
      if (typeOf(piece) === KING) this.kings[us] = to;

      this.hashLo ^= Z_CASTLE[0][this.castling];
      this.hashHi ^= Z_CASTLE[1][this.castling];
      this.castling &= CASTLE_MASK[from] & CASTLE_MASK[to];
      this.hashLo ^= Z_CASTLE[0][this.castling];
      this.hashHi ^= Z_CASTLE[1][this.castling];
      if (this.ep >= 0) {
        this.hashLo ^= Z_EP[0][this.ep & 7];
        this.hashHi ^= Z_EP[1][this.ep & 7];
      }
      this.ep = -1;
      if (flags & F_DOUBLE) {
        const square = (from + to) >> 1;
        if (this.epCapturable(square, them)) {
          this.ep = square;
          this.hashLo ^= Z_EP[0][square & 7];
          this.hashHi ^= Z_EP[1][square & 7];
        }
      }
      this.halfmove = typeOf(piece) === PAWN || captured ? 0 : this.halfmove + 1;
      if (us === BLACK) this.fullmove += 1;
      this.side = them;
      this.hashLo ^= Z_SIDE[0];
      this.hashHi ^= Z_SIDE[1];

      if (this.attacked(this.kings[us], them)) {
        this.unmake();
        return false;
      }
      return true;
    }

    unmake() {
      const stack = this.stack;
      const hashHi = stack.pop();
      const hashLo = stack.pop();
      const halfmove = stack.pop();
      const ep = stack.pop();
      const castling = stack.pop();
      const captured = stack.pop();
      const move = stack.pop();
      this.historyLo.pop();
      this.historyHi.pop();
      this.side ^= 1;
      const us = this.side;
      if (us === BLACK) this.fullmove -= 1;
      this.castling = castling;
      this.ep = ep;
      this.halfmove = halfmove;
      this.hashLo = hashLo;
      this.hashHi = hashHi;
      if (move === 0) return; // null move
      const board = this.board;
      const from = moveFrom(move);
      const to = moveTo(move);
      const flags = moveFlags(move);
      const piece = movePromo(move) ? makePiece(us, PAWN) : board[to];
      board[from] = piece;
      board[to] = 0;
      if (flags & F_EP) board[to + (us === WHITE ? 16 : -16)] = captured;
      else board[to] = captured;
      if (flags & F_CASTLE) {
        const rookFrom = to > from ? from + 3 : from - 4;
        const rookTo = to > from ? from + 1 : from - 1;
        board[rookFrom] = board[rookTo];
        board[rookTo] = 0;
      }
      if (typeOf(piece) === KING) this.kings[us] = from;
    }

    makeNull() {
      this.stack.push(0, 0, this.castling, this.ep, this.halfmove, this.hashLo, this.hashHi);
      this.historyLo.push(this.hashLo);
      this.historyHi.push(this.hashHi);
      if (this.ep >= 0) {
        this.hashLo ^= Z_EP[0][this.ep & 7];
        this.hashHi ^= Z_EP[1][this.ep & 7];
      }
      this.ep = -1;
      this.halfmove += 1;
      if (this.side === BLACK) this.fullmove += 1;
      this.side ^= 1;
      this.hashLo ^= Z_SIDE[0];
      this.hashHi ^= Z_SIDE[1];
    }

    legalMoves() {
      const legal = [];
      for (const move of this.generate([])) {
        if (this.make(move)) {
          this.unmake();
          legal.push(move);
        }
      }
      return legal;
    }

    hasLegalMove() {
      for (const move of this.generate([])) {
        if (this.make(move)) {
          this.unmake();
          return true;
        }
      }
      return false;
    }

    /** True when the current position already occurred since the last capture or pawn move (search draw). */
    isRepetition() {
      const length = this.historyLo.length;
      const stop = Math.max(0, length - this.halfmove);
      for (let i = length - 2; i >= stop; i -= 2) {
        if (this.historyLo[i] === this.hashLo && this.historyHi[i] === this.hashHi) return true;
      }
      return false;
    }

    /** How many times the current position has occurred, this time included. */
    repetitionCount() {
      let count = 1;
      const length = this.historyLo.length;
      const stop = Math.max(0, length - this.halfmove);
      for (let i = length - 2; i >= stop; i -= 2) {
        if (this.historyLo[i] === this.hashLo && this.historyHi[i] === this.hashHi) count += 1;
      }
      return count;
    }

    /** King vs king, king and one minor piece vs king, or bishops all on one square colour. */
    insufficientMaterial() {
      let minors = 0;
      let bishopColors = 0;
      let knights = 0;
      for (let sq = 0; sq < 128; sq += 1) {
        if (sq & 0x88) {
          sq += 7;
          continue;
        }
        const type = typeOf(this.board[sq]);
        if (!type || type === KING) continue;
        if (type === PAWN || type === ROOK || type === QUEEN) return false;
        minors += 1;
        if (type === KNIGHT) knights += 1;
        else bishopColors |= 1 << (((sq >> 4) + (sq & 7)) & 1);
      }
      if (minors <= 1) return true;
      return knights === 0 && bishopColors !== 3;
    }
  }

  /* ================= notation ================= */

  function moveToUci(move) {
    const promo = movePromo(move);
    return squareName(moveFrom(move)) + squareName(moveTo(move)) + (promo ? TYPE_LETTERS[promo] : '');
  }

  function findMove(position, uci) {
    const text = String(uci).trim().toLowerCase();
    return position.legalMoves().find((move) => moveToUci(move) === text) ?? 0;
  }

  /** Standard algebraic notation of a legal move, with + or #. */
  function toSan(position, move, legal = position.legalMoves()) {
    const from = moveFrom(move);
    const to = moveTo(move);
    const flags = moveFlags(move);
    const piece = position.board[from];
    const type = typeOf(piece);
    let san;
    if (flags & F_CASTLE) {
      san = to > from ? 'O-O' : 'O-O-O';
    } else if (type === PAWN) {
      san = (flags & F_CAPTURE ? 'abcdefgh'[from & 7] + 'x' : '') + squareName(to);
      if (flags & F_PROMO) san += '=' + TYPE_LETTERS[movePromo(move)].toUpperCase();
    } else {
      san = TYPE_LETTERS[type].toUpperCase();
      const rivals = legal.filter((other) => other !== move && moveTo(other) === to && position.board[moveFrom(other)] === piece);
      if (rivals.length) {
        const sameFile = rivals.some((other) => (moveFrom(other) & 7) === (from & 7));
        const sameRank = rivals.some((other) => moveFrom(other) >> 4 === from >> 4);
        if (!sameFile) san += 'abcdefgh'[from & 7];
        else if (!sameRank) san += String(8 - (from >> 4));
        else san += squareName(from);
      }
      if (flags & F_CAPTURE) san += 'x';
      san += squareName(to);
    }
    position.make(move);
    if (position.inCheck()) san += position.hasLegalMove() ? '+' : '#';
    position.unmake();
    return san;
  }

  function perft(position, depth) {
    if (depth === 0) return 1;
    let nodes = 0;
    for (const move of position.generate([])) {
      if (!position.make(move)) continue;
      nodes += depth === 1 ? 1 : perft(position, depth - 1);
      position.unmake();
    }
    return nodes;
  }

  /* ================= evaluation ================= */

  const VALUE = [0, 100, 320, 330, 500, 900, 0];
  const PHASE = [0, 0, 1, 1, 2, 4, 0];
  // Piece-square tables from White's side, row 0 = rank 8.
  const PST = [
    null,
    [0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5,
      0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
    [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30,
      -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
    [-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10,
      -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20],
    [0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0],
    [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5,
      0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
    [-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30,
      -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20]
  ];
  const KING_END = [-50, -40, -30, -20, -20, -30, -40, -50, -30, -20, -10, 0, 0, -10, -20, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30,
    -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -30, 0, 0, 0, 0, -30, -30, -50, -30, -30, -30, -30, -30, -30, -50];
  const PAWN_END = [0, 0, 0, 0, 0, 0, 0, 0, 90, 90, 90, 90, 90, 90, 90, 90, 50, 50, 50, 50, 50, 50, 50, 50, 30, 30, 30, 30, 30, 30, 30, 30,
    15, 15, 15, 15, 15, 15, 15, 15, 5, 5, 5, 5, 5, 5, 5, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

  /** Static evaluation in centipawns, from the side to move. */
  function evaluate(position) {
    const board = position.board;
    let mid = 0;
    let end = 0;
    let phase = 0;
    const bishops = [0, 0];
    for (let sq = 0; sq < 128; sq += 1) {
      if (sq & 0x88) {
        sq += 7;
        continue;
      }
      const piece = board[sq];
      if (!piece) continue;
      const type = typeOf(piece);
      const color = colorOf(piece);
      const index = color === WHITE ? (sq >> 4) * 8 + (sq & 7) : (7 - (sq >> 4)) * 8 + (sq & 7);
      const sign = color === WHITE ? 1 : -1;
      phase += PHASE[type];
      if (type === BISHOP) bishops[color] += 1;
      if (type === KING) {
        mid += sign * PST[KING][index];
        end += sign * KING_END[index];
      } else {
        const base = VALUE[type] + PST[type][index];
        mid += sign * base;
        end += sign * (type === PAWN ? VALUE[PAWN] + PAWN_END[index] : base);
      }
    }
    if (bishops[WHITE] >= 2) {
      mid += 30;
      end += 40;
    }
    if (bishops[BLACK] >= 2) {
      mid -= 30;
      end -= 40;
    }
    const weight = Math.min(phase, 24);
    const score = Math.round((mid * weight + end * (24 - weight)) / 24);
    return position.side === WHITE ? score + 10 : -score + 10; // +10: the move is worth a little
  }

  /* ================= search ================= */

  const INF = 32000;
  const MATE = 30000;
  const TT_BITS = 18;
  const TT_SIZE = 1 << TT_BITS;
  const TT_EXACT = 1;
  const TT_LOWER = 2;
  const TT_UPPER = 3;
  let tt = null;
  const allocateTable = () => {
    tt = {
      key: new Int32Array(TT_SIZE),
      move: new Int32Array(TT_SIZE),
      score: new Int16Array(TT_SIZE),
      depth: new Int8Array(TT_SIZE),
      flag: new Int8Array(TT_SIZE)
    };
  };

  /** Engine levels: depth limit, time limit and root noise (centipawns) make the weaker levels human. */
  const LEVELS = [
    { level: 1, name: 'Rookie', depth: 1, timeMs: 400, noise: 240 },
    { level: 2, name: 'Casual', depth: 2, timeMs: 500, noise: 110 },
    { level: 3, name: 'Club', depth: 3, timeMs: 700, noise: 35 },
    { level: 4, name: 'Expert', depth: 64, timeMs: 1000, noise: 0 },
    { level: 5, name: 'Master', depth: 64, timeMs: 2600, noise: 0 }
  ];

  function hasPieces(position, color) {
    for (let sq = 0; sq < 128; sq += 1) {
      if (sq & 0x88) {
        sq += 7;
        continue;
      }
      const piece = position.board[sq];
      if (piece && colorOf(piece) === color && typeOf(piece) !== PAWN && typeOf(piece) !== KING) return true;
    }
    return false;
  }

  /**
   * Best move for the side to move. options: { depth, timeMs, noise, random }.
   * Returns { move, score, depth, nodes, ms } (score in centipawns from the side to move; ±29xxx = mate).
   */
  function search(position, { depth: maxDepth = 64, timeMs = 1000, noise = 0, random = Math.random } = {}) {
    if (!tt) allocateTable();
    const started = Date.now();
    const deadline = started + timeMs;
    let nodes = 0;
    let stopped = false;
    const killers = new Int32Array(128 * 2);
    const historyScore = new Int32Array(16 * 128);

    const orderScore = (move, ttMove, ply) => {
      if (move === ttMove) return 1000000;
      const flags = moveFlags(move);
      if (flags & F_CAPTURE) {
        const victim = flags & F_EP ? PAWN : typeOf(position.board[moveTo(move)]);
        return 100000 + VALUE[victim] * 10 - typeOf(position.board[moveFrom(move)]);
      }
      if (flags & F_PROMO) return movePromo(move) === QUEEN ? 90000 : -1000;
      if (move === killers[ply * 2]) return 80000;
      if (move === killers[ply * 2 + 1]) return 79000;
      return historyScore[position.board[moveFrom(move)] * 128 + moveTo(move)];
    };
    const sortMoves = (moves, ttMove, ply) => {
      const scores = moves.map((move) => orderScore(move, ttMove, ply));
      const order = moves.map((_, i) => i).sort((a, b) => scores[b] - scores[a]);
      return order.map((i) => moves[i]);
    };

    const timeUp = () => {
      if ((nodes & 1023) === 0 && Date.now() > deadline) stopped = true;
      return stopped;
    };

    const quiesce = (alpha, beta, ply) => {
      nodes += 1;
      if (timeUp()) return 0;
      const stand = evaluate(position);
      if (ply >= 100) return stand;
      if (stand >= beta) return stand;
      if (stand > alpha) alpha = stand;
      const moves = sortMoves(position.generate([], true), 0, Math.min(ply, 127));
      for (const move of moves) {
        if (!(moveFlags(move) & F_PROMO)) {
          const victim = moveFlags(move) & F_EP ? PAWN : typeOf(position.board[moveTo(move)]);
          if (stand + VALUE[victim] + 200 < alpha) continue; // delta pruning
        }
        if (!position.make(move)) continue;
        const score = -quiesce(-beta, -alpha, ply + 1);
        position.unmake();
        if (stopped) return 0;
        if (score >= beta) return score;
        if (score > alpha) alpha = score;
      }
      return alpha;
    };

    const negamax = (depth, alpha, beta, ply, allowNull) => {
      if (ply > 0) {
        if (position.halfmove >= 100 || position.isRepetition() || position.insufficientMaterial()) return 0;
        alpha = Math.max(alpha, -MATE + ply);
        beta = Math.min(beta, MATE - ply - 1);
        if (alpha >= beta) return alpha;
      }
      const inCheck = position.inCheck();
      if (inCheck) depth += 1;
      if (depth <= 0 || ply >= 100) return quiesce(alpha, beta, ply);
      nodes += 1;
      if (timeUp()) return 0;

      const slot = position.hashLo & (TT_SIZE - 1);
      let ttMove = 0;
      if (tt.key[slot] === position.hashHi && tt.flag[slot]) {
        ttMove = tt.move[slot];
        if (ply > 0 && tt.depth[slot] >= depth) {
          let score = tt.score[slot];
          if (score > MATE - 200) score -= ply;
          else if (score < -MATE + 200) score += ply;
          const flag = tt.flag[slot];
          if (flag === TT_EXACT || (flag === TT_LOWER && score >= beta) || (flag === TT_UPPER && score <= alpha)) return score;
        }
      }

      if (allowNull && !inCheck && depth >= 3 && ply > 0 && beta < MATE - 200 && hasPieces(position, position.side) && evaluate(position) >= beta) {
        position.makeNull();
        const score = -negamax(depth - 3, -beta, -beta + 1, ply + 1, false);
        position.unmake();
        if (stopped) return 0;
        if (score >= beta) return beta;
      }

      const moves = sortMoves(position.generate([]), ttMove, Math.min(ply, 127));
      const startAlpha = alpha;
      let best = -INF;
      let bestMove = 0;
      let legal = 0;
      for (const move of moves) {
        if (!position.make(move)) continue;
        legal += 1;
        const quiet = !(moveFlags(move) & (F_CAPTURE | F_PROMO));
        let score;
        if (legal === 1) {
          score = -negamax(depth - 1, -beta, -alpha, ply + 1, true);
        } else {
          const reduce = depth >= 3 && legal > 4 && quiet && !inCheck && !position.inCheck() ? 1 : 0;
          score = -negamax(depth - 1 - reduce, -alpha - 1, -alpha, ply + 1, true);
          if (score > alpha && !stopped) score = -negamax(depth - 1, -beta, -alpha, ply + 1, true);
        }
        position.unmake();
        if (stopped) return 0;
        if (score > best) {
          best = score;
          bestMove = move;
        }
        if (score > alpha) {
          alpha = score;
          if (alpha >= beta) {
            if (quiet && ply < 128) {
              if (killers[ply * 2] !== move) {
                killers[ply * 2 + 1] = killers[ply * 2];
                killers[ply * 2] = move;
              }
              historyScore[position.board[moveFrom(move)] * 128 + moveTo(move)] += depth * depth;
            }
            break;
          }
        }
      }
      if (!legal) return inCheck ? -MATE + ply : 0;
      let stored = best;
      if (stored > MATE - 200) stored += ply;
      else if (stored < -MATE + 200) stored -= ply;
      tt.key[slot] = position.hashHi;
      tt.move[slot] = bestMove;
      tt.score[slot] = stored;
      tt.depth[slot] = depth;
      tt.flag[slot] = best >= beta ? TT_LOWER : best > startAlpha ? TT_EXACT : TT_UPPER;
      return best;
    };

    let rootMoves = position.legalMoves();
    if (!rootMoves.length) return { move: 0, score: position.inCheck() ? -MATE : 0, depth: 0, nodes: 0, ms: 0 };
    const jitter = new Map(rootMoves.map((move) => [move, noise ? Math.round((random() * 2 - 1) * noise) : 0]));
    let bestMove = rootMoves[0];
    let bestScore = -INF;
    let reached = 0;
    for (let depth = 1; depth <= maxDepth; depth += 1) {
      let iterationBest = 0;
      let iterationScore = -INF;
      const scored = [];
      let alpha = -INF;
      for (const move of rootMoves) {
        position.make(move);
        let score;
        if (noise) {
          // Noise blurs ordinary scores only: a mate is never hidden or invented.
          const raw = -negamax(depth - 1, -INF, INF, 1, true);
          score = Math.abs(raw) > MATE - 200 ? raw : raw + jitter.get(move);
        } else if (!scored.length) {
          score = -negamax(depth - 1, -INF, -alpha, 1, true);
        } else {
          score = -negamax(depth - 1, -alpha - 1, -alpha, 1, true);
          if (score > alpha && !stopped) score = -negamax(depth - 1, -INF, -alpha, 1, true);
        }
        position.unmake();
        if (stopped) break;
        scored.push([move, score]);
        if (score > iterationScore) {
          iterationScore = score;
          iterationBest = move;
        }
        if (score > alpha) alpha = score;
      }
      if (iterationBest) {
        bestMove = iterationBest;
        bestScore = iterationScore;
        reached = stopped ? depth - 1 : depth;
      }
      if (stopped) break;
      // Best move first in the next iteration.
      const seen = new Set(scored.map(([move]) => move));
      rootMoves = scored.sort((a, b) => b[1] - a[1]).map(([move]) => move).concat(rootMoves.filter((move) => !seen.has(move)));
      if (Math.abs(bestScore) > MATE - 200) break;
      if (Date.now() - started > timeMs * 0.5) break;
    }
    return { move: bestMove, score: bestScore, depth: Math.max(1, reached), nodes, ms: Date.now() - started };
  }

  /** Engine entry point (also used by the worker): plays `moves` (UCI) from `fen`, then searches. */
  function think({ fen = START_FEN, moves = [], level = 3, timeMs = null, seed = null }) {
    const position = new Position(fen);
    for (const uci of moves) {
      const move = findMove(position, uci);
      if (!move) throw new Error('Illegal move in history: ' + uci);
      position.make(move);
    }
    const config = LEVELS[Math.min(5, Math.max(1, level | 0)) - 1];
    let state = (seed ?? Math.floor(Math.random() * 4294967296)) >>> 0;
    const random = () => {
      state = (state + 0x6d2b79f5) >>> 0;
      let value = Math.imul(state ^ (state >>> 15), state | 1);
      value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
      return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };
    // A little noise in the first moves gives the strong levels some opening variety.
    const noise = config.noise || (position.historyLo.length < 6 ? 14 : 0);
    const result = search(position, { depth: config.depth, timeMs: timeMs ?? config.timeMs, noise, random });
    if (!result.move) return { uci: null, san: null, score: result.score, mate: 0, depth: 0, nodes: 0, ms: 0 };
    const mate = Math.abs(result.score) > MATE - 200 ? Math.sign(result.score) * Math.ceil((MATE - Math.abs(result.score)) / 2) : 0;
    return { uci: moveToUci(result.move), san: toSan(position, result.move), score: result.score, mate, depth: result.depth, nodes: result.nodes, ms: result.ms };
  }

  /** Worker entry: answers { id, fen, moves, level } with { id, ...think() } or { id, error }. */
  function workerMain(scope) {
    scope.onmessage = (event) => {
      const { id } = event.data;
      try {
        scope.postMessage({ id, ...think(event.data) });
      } catch (error) {
        scope.postMessage({ id, error: String(error && error.message ? error.message : error) });
      }
    };
  }

  /* ================= game (for the UI) ================= */

  const COLOR_NAMES = ['w', 'b'];

  /** A game from a start position: legal moves in 0–63 squares, SAN history, result, PGN. */
  class ChessGame {
    constructor(fen = START_FEN) {
      this.startFen = new Position(fen).fen();
      this.position = new Position(this.startFen);
      this.records = [];
      this.cache = null;
    }

    static replay(fen, uciMoves) {
      const game = new ChessGame(fen);
      for (const uci of uciMoves) if (!game.play(uci)) throw new Error('Illegal move in saved game: ' + uci);
      return game;
    }

    get turn() {
      return COLOR_NAMES[this.position.side];
    }

    fen() {
      return this.position.fen();
    }

    /** Legal moves: [{ from, to, promotion, uci, capture, castle }] with 0–63 squares. */
    moves() {
      if (!this.cache) {
        this.cache = this.position.legalMoves().map((move) => ({
          move,
          from: to64(moveFrom(move)),
          to: to64(moveTo(move)),
          promotion: movePromo(move) ? TYPE_LETTERS[movePromo(move)] : null,
          capture: Boolean(moveFlags(move) & F_CAPTURE),
          castle: Boolean(moveFlags(move) & F_CASTLE),
          uci: moveToUci(move)
        }));
      }
      return this.cache;
    }

    movesFrom(square) {
      return this.moves().filter((item) => item.from === square);
    }

    /** Plays a move given as UCI ("e2e4", "e7e8q") or { from, to, promotion }. Returns the record or null. */
    play(input) {
      const uci = typeof input === 'string' ? input.trim().toLowerCase()
        : squareName(to88(input.from)) + squareName(to88(input.to)) + (input.promotion ?? '');
      const legal = this.moves();
      const found = legal.find((item) => item.uci === uci);
      if (!found) return null;
      const position = this.position;
      const piece = position.board[moveFrom(found.move)];
      const flags = moveFlags(found.move);
      const capturedPiece = flags & F_EP ? makePiece(position.side ^ 1, PAWN) : position.board[moveTo(found.move)];
      const record = {
        uci: found.uci,
        san: toSan(position, found.move, legal.map((item) => item.move)),
        color: COLOR_NAMES[position.side],
        piece: TYPE_LETTERS[typeOf(piece)],
        captured: capturedPiece ? TYPE_LETTERS[typeOf(capturedPiece)] : null,
        from: found.from,
        to: found.to,
        promotion: found.promotion,
        fenBefore: position.fen()
      };
      position.make(found.move);
      this.records.push(record);
      this.cache = null;
      return record;
    }

    undo() {
      const record = this.records.pop();
      if (!record) return null;
      this.position.unmake();
      this.cache = null;
      return record;
    }

    /** [{ color: 'w'|'b', type: 'p'|'n'|… } | null] × 64, index = row * 8 + col, row 0 = rank 8. */
    board() {
      const out = new Array(64).fill(null);
      for (let index = 0; index < 64; index += 1) {
        const piece = this.position.board[to88(index)];
        if (piece) out[index] = { color: COLOR_NAMES[colorOf(piece)], type: TYPE_LETTERS[typeOf(piece)] };
      }
      return out;
    }

    kingSquare(color) {
      return to64(this.position.kings[color === 'w' ? WHITE : BLACK]);
    }

    inCheck() {
      return this.position.inCheck();
    }

    /** { over, result: '1-0' | '0-1' | '1/2-1/2' | '*', reason, winner: 'w' | 'b' | null, check } */
    status() {
      const position = this.position;
      const check = position.inCheck();
      if (!this.moves().length) {
        if (check) {
          const winner = COLOR_NAMES[position.side ^ 1];
          return { over: true, result: winner === 'w' ? '1-0' : '0-1', reason: 'checkmate', winner, check };
        }
        return { over: true, result: '1/2-1/2', reason: 'stalemate', winner: null, check };
      }
      if (position.insufficientMaterial()) return { over: true, result: '1/2-1/2', reason: 'insufficient material', winner: null, check };
      if (position.halfmove >= 100) return { over: true, result: '1/2-1/2', reason: 'fifty-move rule', winner: null, check };
      if (position.repetitionCount() >= 3) return { over: true, result: '1/2-1/2', reason: 'threefold repetition', winner: null, check };
      return { over: false, result: '*', reason: null, winner: null, check };
    }

    /** Captured pieces by their colour, and material balance (positive: White is ahead). */
    material() {
      const taken = { w: [], b: [] };
      for (const record of this.records) {
        if (record.captured) taken[record.color === 'w' ? 'b' : 'w'].push(record.captured);
      }
      const worth = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
      let balance = 0;
      for (const square of this.board()) if (square) balance += (square.color === 'w' ? 1 : -1) * worth[square.type];
      const order = 'qrbnp';
      for (const color of ['w', 'b']) taken[color].sort((a, b) => order.indexOf(a) - order.indexOf(b));
      return { taken, balance };
    }

    uciMoves() {
      return this.records.map((record) => record.uci);
    }

    /**
     * Plays a move written in SAN as other programs write it: "Nf3", "exd5", "O-O" or "0-0", "e8=Q+", "e8Q",
     * over-specified "Ngf3", with or without + # ! ? marks. A UCI move ("e2e4") is accepted too. Returns the record or null.
     */
    playSan(token) {
      const text = String(token).trim().replace(/(?:e\.p\.)$/, '').replace(/[+#!?]+$/, '');
      const legal = this.moves();
      const castle = text.replace(/0/g, 'O');
      if (castle === 'O-O' || castle === 'O-O-O') {
        const found = legal.find((item) => item.castle && (item.to % 8 === 6) === (castle === 'O-O'));
        return found ? this.play(found.uci) : null;
      }
      const match = /^([KQRBN])?([a-h])?([1-8])?[x:-]?([a-h][1-8])(?:=?([QRBNqrbn]))?$/.exec(text);
      if (!match) return /^[a-h][1-8][a-h][1-8][qrbn]?$/i.test(text) ? this.play(text) : null;
      const [, pieceLetter, fromFile, fromRank, target, promo] = match;
      const board = this.board();
      const type = (pieceLetter ?? 'P').toLowerCase();
      const name = (index) => 'abcdefgh'[index % 8] + (8 - Math.floor(index / 8));
      const options = legal.filter((item) => {
        const from = name(item.from);
        return board[item.from].type === type && name(item.to) === target &&
          (!fromFile || from[0] === fromFile) && (!fromRank || from[1] === fromRank) &&
          (item.promotion ?? '') === (promo ? promo.toLowerCase() : (item.promotion ? 'q' : ''));
      });
      return options.length === 1 ? this.play(options[0].uci) : null;
    }

    /**
     * Reads a saved game: PGN (the first game of the file; comments, variations and annotations are skipped)
     * or a single FEN line. Returns { game, tags }. Throws an Error with a readable message.
     */
    static fromText(input) {
      const source = String(input ?? '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
      if (!source) throw new Error('The file is empty.');
      if (!source.startsWith('[') && /^[pnbrqkPNBRQK1-8]+(\/[pnbrqkPNBRQK1-8]+){7} [wb]( |$)/.test(source)) {
        return { game: new ChessGame(source.split('\n')[0].trim()), tags: {} };
      }
      const tags = {};
      const moveLines = [];
      for (const line of source.split('\n')) {
        const tag = /^\s*\[(\w+)\s+"((?:[^"\\]|\\.)*)"\s*\]\s*$/.exec(line);
        if (tag) {
          if (moveLines.some((text) => text.trim())) break; // the next game of a multi-game file
          tags[tag[1]] = tag[2].replace(/\\(.)/g, '$1');
        } else if (!line.trim().startsWith('%')) {
          moveLines.push(line.replace(/;.*$/, ''));
        }
      }
      let text = moveLines.join(' ').replace(/\{[^}]*\}/g, ' ');
      while (/\([^()]*\)/.test(text)) text = text.replace(/\([^()]*\)/g, ' ');
      text = text.replace(/\$\d+/g, ' ').replace(/\d+\.(\.\.)?/g, ' ').replace(/(^|\s)(1-0|0-1|1\/2-1\/2|½-½|\*)(?=\s|$)/g, ' ');
      const tokens = text.split(/\s+/).filter(Boolean);
      if (!tokens.length && !tags.FEN && !Object.keys(tags).length) throw new Error('No chess game found in this file.');
      let game;
      try {
        game = new ChessGame(tags.FEN || START_FEN);
      } catch (error) {
        throw new Error('The FEN tag is not a valid position: ' + error.message);
      }
      tokens.forEach((token, i) => {
        if (!game.playSan(token)) {
          if (i === 0 && !Object.keys(tags).length) throw new Error('This file does not hold a chess game (PGN or FEN).');
          const ply = i + (game.startFen.split(' ')[1] === 'b' ? 1 : 0);
          throw new Error('Move ' + (Math.floor(ply / 2) + 1) + (ply % 2 ? '…' : '.') + ' "' + token + '" is not legal in that position.');
        }
      });
      return { game, tags };
    }

    /** PGN text. `extra` adds tags, e.g. [['Mode', 'engine']]: other programs ignore tags they do not know. */
    pgn({ white = 'White', black = 'Black', event = 'Casual game', date = new Date(), extra = [] } = {}) {
      const status = this.status();
      const pad = (n) => String(n).padStart(2, '0');
      const day = date.getFullYear() + '.' + pad(date.getMonth() + 1) + '.' + pad(date.getDate());
      const tags = [['Event', event], ['Site', 'Games · Chess'], ['Date', day], ['Round', '-'], ['White', white], ['Black', black], ['Result', status.result]];
      if (this.startFen !== START_FEN) tags.push(['SetUp', '1'], ['FEN', this.startFen]);
      tags.push(...extra);
      const startNumber = Number(this.startFen.split(' ')[5]) || 1;
      const blackFirst = this.startFen.split(' ')[1] === 'b';
      const parts = [];
      this.records.forEach((record, i) => {
        const ply = i + (blackFirst ? 1 : 0);
        const number = startNumber + Math.floor(ply / 2);
        if (record.color === 'w') parts.push(number + '. ' + record.san);
        else parts.push(i === 0 ? number + '... ' + record.san : record.san);
      });
      parts.push(status.result);
      const lines = [];
      let line = '';
      for (const part of parts) {
        if ((line + ' ' + part).trim().length > 80) {
          lines.push(line.trim());
          line = '';
        }
        line += ' ' + part;
      }
      lines.push(line.trim());
      return tags.map(([key, value]) => '[' + key + ' "' + String(value).replace(/["\\]/g, '') + '"]').join('\n') + '\n\n' + lines.join('\n') + '\n';
    }
  }

  return { START_FEN, LEVELS, Position, ChessGame, perft, think, workerMain, toSan, moveToUci, evaluate };
}

export const { START_FEN, LEVELS, Position, ChessGame, perft, think, workerMain } = chessKernel();
