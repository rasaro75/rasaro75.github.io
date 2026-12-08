// Piece odds for games against the engine (standalone mode).
//
// The engine gives the odds: the piece is taken from the engine's side.
// Following the traditional handicaps (https://en.wikipedia.org/wiki/Handicap_(chess)):
//   pawn    the f-pawn (removing any other would open a line for a rook, bishop or queen)
//   knight  the queen's knight (b1 / b8), the older custom
//   bishop  the queen's bishop (c1 / c8); tradition doesn't settle which
//   rook    the queen's rook (a1 / a8), and no castling queenside
//   queen   the queen (d1 / d8)
// White still moves first, so with the engine as Black and pawn odds this is
// the classic "pawn and move".

export const ODDS_NONE = "none"

// Values saved in the engine options, labels for the options screen, and the
// words that pick each one by voice. Every word must be in translationText.js.
export const ODDS_VALUES  = [ODDS_NONE,  "pawn",     "knight", "bishop", "rook", "queen"]
export const ODDS_LABELS  = ["No Odds",  "Pawn (f)", "Knight", "Bishop", "Rook", "Queen"]
export const ODDS_WORDS   = ["none",     "pawn",     "knight", "bishop", "rook", "queen"]

const INITIAL_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"

// The engine's back rank and pawn rank after giving the odds (as White; the
// same in lower case for Black), and the castling rights it keeps.
const WHITE_GIVES = {
  pawn   : { back : "RNBQKBNR", pawns : "PPPPP1PP", castle : "KQ" },
  knight : { back : "R1BQKBNR", pawns : "PPPPPPPP", castle : "KQ" },
  bishop : { back : "RN1QKBNR", pawns : "PPPPPPPP", castle : "KQ" },
  rook   : { back : "1NBQKBNR", pawns : "PPPPPPPP", castle : "K"  },
  queen  : { back : "RNB1KBNR", pawns : "PPPPPPPP", castle : "KQ" }
}

export function isValidOdds(odds) {
  return ODDS_VALUES.includes(odds)
}

// The starting position for a game with these odds.
export function oddsStartFen(odds, engineIsWhite) {
  const gives = WHITE_GIVES[odds]
  if (gives == null)
    return INITIAL_FEN

  let ranks = ["rnbqkbnr", "pppppppp", "8", "8", "8", "8", "PPPPPPPP", "RNBQKBNR"]
  let castling = ""
  if (engineIsWhite) {
    ranks[7] = gives.back
    ranks[6] = gives.pawns
    castling = gives.castle + "kq"
  }
  else {
    ranks[0] = gives.back.toLowerCase()
    ranks[1] = gives.pawns.toLowerCase()
    castling = "KQ" + gives.castle.toLowerCase()
  }
  return ranks.join("/") + " w " + castling + " - 0 1"
}

// The piece the engine gave, where it started, and the castling right that
// went with it (rook odds): { square : "b1", piece : "N", castle : "" }, or
// null for an even game. The opening book puts it back while its square is
// empty (openingBook.js).
const MISSING_AS_WHITE = {
  pawn   : { square : "f2", piece : "P", castle : "" },
  knight : { square : "b1", piece : "N", castle : "" },
  bishop : { square : "c1", piece : "B", castle : "" },
  rook   : { square : "a1", piece : "R", castle : "Q" },
  queen  : { square : "d1", piece : "Q", castle : "" }
}

export function oddsMissingPiece(odds, engineIsWhite) {
  const missing = MISSING_AS_WHITE[odds]
  if (missing == null)
    return null
  if (engineIsWhite)
    return { ...missing }
  return { square : missing.square[0] + (missing.square[1] == "1" ? "8" : "7"),
           piece : missing.piece.toLowerCase(), castle : missing.castle.toLowerCase() }
}

// "Knight Odds" ("Pawn Odds" for the f-pawn) for history and review, "" for
// an even game. English words, for translateEnglishWords.
export function oddsTitle(odds) {
  const index = ODDS_VALUES.indexOf(odds)
  if (index <= 0)
    return ""
  return ODDS_LABELS[index].split(" ")[0] + " Odds"
}
