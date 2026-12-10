# Changelog — Chess

## 5.0.0 — 2026-12-10

Rewritten from scratch for the Games collection (previously the `Chess-4.1` repository).

### Added
- New rules engine (0x88, Zobrist hashing) verified with perft; all draw rules.
- New engine with five levels running in a Web Worker; the page never freezes.
- Original geometric piece set drawn for this project, coloured by the theme.
- Save game file / Open game file (PGN with mode, colour and level; PGN and FEN from other programs),
  Copy PGN, drag-and-drop of game files.
- Synthesized sounds with an off switch.
- Checkmate and draws stay visible: highlighted king, result badge, delayed summary dialog.
- Two-player mode with optional board turning, random colour, hints, flip, keyboard play, captured pieces and
  material balance, engine depth and evaluation, automatic save and restore.
- Neon Grid design, light and dark themes, phone layout; unit and end-to-end tests.

### Fixed (compared with 4.1)
- Knights were written as `K` in notation.
- Castling through an attacked square was allowed.
- Undo did not restore the "has moved" state, so castling rights could come back or vanish.
- The engine searched with deep board copies and could freeze the browser for many seconds.

### Removed
- Stockfish build (1.5 MB, GPL, needed a server for its worker), the service worker and the downloaded
  Wikimedia piece images.
- Russian interface texts: the interface is English only.

## 4.1 — 2025-04-13
- Previous standalone version (`Chess-4.1` repository): play against a JavaScript engine or Stockfish,
  service worker for offline use.
