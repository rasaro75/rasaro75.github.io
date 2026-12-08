// The opening book for games against Stockfish on this device: so the engine
// doesn't open every game the same way, its first moves are picked at random
// from moves people really play, weighted by how often (as the server does
// from its opening tables, pick_from_move_tree).
//
// public/openings.json is exported from the server's tables by
// cli_export_opening_book.php (server_side_programs):
//   { "half_moves" : 6, "bands" : [...],
//     "positions" : { "<board> <w|b> <castling>" : [ ["e2e4", band0, band1, band2], ... ] } }
// with game counts in three rating bands. The skill picks the band:
//   skill 0-2  -> up to 1500     skill 3-6 -> 1501-1800     skill 7+ -> above 1800
//   Piece Odds -> up to 1500, whatever the skill
//
// Piece Odds: while the square of the engine's missing piece is empty, the
// position is looked up as if the piece were still there. Every book move must
// be legal in the real position, so the missing piece's own moves are never
// picked (its square is empty), nor are en passant captures the book lists
// without the en passant square.
//
// No position in the book, or no move left after those checks: null, and
// Stockfish plays.

import { Chess } from 'chess.js'
import { ODDS_NONE, oddsMissingPiece } from '@/composables/pieceOdds.js'

let bookPromise = null

// Loaded once, the first time the engine moves; cached for offline use (vite.config.js).
export function loadOpeningBook() {
  if (bookPromise == null)
    bookPromise = fetch("/openings.json")
      .then((response) => response.ok ? response.json() : null)
      .catch((error) => { console.log("opening book", error); return null })
  return bookPromise
}

export function openingBookBand(skill, odds) {
  if (odds != null && odds != ODDS_NONE)
    return 0
  if (skill <= 2)
    return 0
  if (skill <= 6)
    return 1
  return 2
}

const FILES = "abcdefgh"

// the book's key for a position: a FEN's board, side to move and castling,
// with the missing odds piece put back if its square is empty
export function openingBookKey(fen, missing) {
  let [board, side, castling] = fen.split(" ")
  if (missing == null)
    return board + " " + side + " " + castling

  // the board as 64 squares, a8 first
  const squares = []
  for (const ch of board.replace(/\//g, ""))
    if (ch >= "1" && ch <= "8")
      for (let i = 0; i < Number(ch); i++)
        squares.push(" ")
    else
      squares.push(ch)
  const index = (8 - Number(missing.square[1])) * 8 + FILES.indexOf(missing.square[0])
  if (squares[index] == " ") {
    squares[index] = missing.piece
    // rook odds: the castling right comes back with the rook, if the king is still home
    const kingHome = (missing.piece == "R") ? squares[60] == "K" : squares[4] == "k"
    if (missing.castle != "" && kingHome && !castling.includes(missing.castle)) {
      const rights = (castling == "-" ? "" : castling) + missing.castle
      castling = ["K", "Q", "k", "q"].filter((r) => rights.includes(r)).join("")
    }
  }

  const ranks = []
  for (let r = 0; r < 8; r++) {
    let rank = "", empty = 0
    for (const ch of squares.slice(r * 8, r * 8 + 8)) {
      if (ch == " ")
        empty++
      else {
        if (empty > 0)
          rank += empty
        empty = 0
        rank += ch
      }
    }
    if (empty > 0)
      rank += empty
    ranks.push(rank)
  }
  return ranks.join("/") + " " + side + " " + castling
}

// The engine's book move here ("e2e4"), or null. random() is for testing.
export async function openingBookMove(fen, skill, odds, engineIsWhite, random = Math.random) {
  const book = await loadOpeningBook()
  if (book == null || book.positions == null)
    return null

  const missing = oddsMissingPiece(odds, engineIsWhite)
  const entries = book.positions[openingBookKey(fen, missing)]
  if (entries == null)
    return null

  let legal
  try {
    legal = new Set(new Chess(fen).moves({ verbose : true }).map((m) => m.from + m.to + (m.promotion || "")))
  } catch (e) {
    return null
  }
  const band = 1 + openingBookBand(skill, odds)
  const candidates = entries.filter((entry) => entry[band] > 0 && legal.has(entry[0]))
  const total = candidates.reduce((sum, entry) => sum + entry[band], 0)
  if (total == 0)
    return null

  let pick = random() * total
  for (const entry of candidates) {
    pick -= entry[band]
    if (pick < 0)
      return entry[0]
  }
  return candidates[candidates.length - 1][0]
}
