// Export the games played against the engine on this device (standalone
// mode) as one PGN file, so they survive a cleared browser or a new phone,
// and open in any chess program.
//
// Everything Game History keeps goes into standard PGN:
//   engine, skill, date, result        header tags
//   piece odds                         [SetUp "1"] [FEN "..."] and an [Odds "Knight"] tag
//   blindfold level                    a [Blindfold "Two Discs"] tag
//   Stockfish's score after each move  {[%eval 0.3]}, as Lichess writes it (its
//                                      analysis board draws them as a graph)
//
// There is no import: a file of games from elsewhere wouldn't have the scores
// or engine details Game Review needs.

import { ODDS_VALUES, ODDS_LABELS } from '@/composables/pieceOdds.js'

const INITIAL_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
const BLINDFOLD_LEVELS = ["", "Not Blind", "Shared Pieces", "Two Discs", "Shared Disc", "Empty Board"]
const LINE_LENGTH = 79

function twoDigits(n) {
  return (n < 10) ? "0" + n : "" + n
}

// PGN dates are YYYY.MM.DD, in this device's time
function pgnDate(milliseconds) {
  const d = new Date(milliseconds)
  return d.getFullYear() + "." + twoDigits(d.getMonth() + 1) + "." + twoDigits(d.getDate())
}

function tag(name, value) {
  return "[" + name + " \"" + String(value).replace(/\\/g, "\\\\").replace(/"/g, "\\\"") + "\"]"
}

// Game Review's score ("+0.3", "-1.2", "#3", "#-3") as a %eval, or "" when
// there is none ("", or "##" / "draw" after the game ended)
export function evalComment(score) {
  if (score == null || score == "" || score == "##" || score == "draw")
    return ""
  const value = score.startsWith("+") ? score.substring(1) : score
  if (!/^(#-?\d+|-?\d+(\.\d+)?)$/.test(value))
    return ""
  return "{[%eval " + value + "]}"
}

// The moves, numbered from the starting position, with scores, wrapped to
// PGN's usual line length
function movetext(game, result) {
  const startFields = (game.start_fen || INITIAL_FEN).split(" ")
  let whiteToMove = (startFields[1] != "b")
  let moveNumber = parseInt(startFields[5]) || 1
  const scores = game.scores || []

  const tokens = []
  let needNumber = true                // after a comment Black's move is numbered again
  for (let i = 0; i < game.sans.length; i++) {
    if (whiteToMove)
      tokens.push(moveNumber + ".")
    else
    if (needNumber)
      tokens.push(moveNumber + "...")
    tokens.push(game.sans[i])
    const comment = evalComment(scores[i])
    if (comment != "")
      tokens.push(comment)
    needNumber = (comment != "")
    if (!whiteToMove)
      moveNumber++
    whiteToMove = !whiteToMove
  }
  tokens.push(result)

  const lines = []
  let line = ""
  for (const token of tokens) {
    if (line != "" && line.length + 1 + token.length > LINE_LENGTH) {
      lines.push(line)
      line = token
    }
    else
      line = (line == "") ? token : line + " " + token
  }
  lines.push(line)
  return lines.join("\n")
}

// One game, as stored by localGame.js
export function gameToPgn(game) {
  const engine = "Stockfish (skill " + game.skill + ")"
  const playerIsWhite = (game.white == 1)
  const result = game.result || "*"
  const startFen = game.start_fen || INITIAL_FEN

  const tags = [
    tag("Event", "Verbal Chess vs Stockfish"),
    tag("Site", "Verbal Chess"),
    tag("Date", pgnDate(game.gameid)),
    tag("Round", "-"),
    tag("White", playerIsWhite ? "Player" : engine),
    tag("Black", playerIsWhite ? engine : "Player"),
    tag("Result", result)
  ]
  if (startFen != INITIAL_FEN) {
    tags.push(tag("SetUp", "1"))
    tags.push(tag("FEN", startFen))
  }
  const oddsIndex = ODDS_VALUES.indexOf(game.odds)
  if (oddsIndex > 0)
    tags.push(tag("Odds", ODDS_LABELS[oddsIndex]))
  if (game.level > 0 && BLINDFOLD_LEVELS[game.level])
    tags.push(tag("Blindfold", BLINDFOLD_LEVELS[game.level]))

  return tags.join("\n") + "\n\n" + movetext(game, result) + "\n"
}

export function gamesToPgn(games) {
  return games.map(gameToPgn).join("\n")
}

export function exportFileName() {
  const d = new Date()
  return "verbal-chess-games-" + d.getFullYear() + "-" + twoDigits(d.getMonth() + 1)
         + "-" + twoDigits(d.getDate()) + ".pgn"
}

// Hands the file to the user. On a phone the share sheet opens (save to
// Files or Drive, email it ...); elsewhere, or if sharing isn't allowed (a
// voice command isn't a tap), it downloads. Resolves to "shared",
// "downloaded" or "cancelled".
export async function saveGamesFile(text, fileName) {
  const file = new File([text], fileName, { type : "application/x-chess-pgn" })
  const isPhone = window.matchMedia && window.matchMedia("(pointer: coarse)").matches
  if (isPhone && navigator.canShare && navigator.canShare({ files : [file] })) {
    try {
      await navigator.share({ files : [file], title : fileName })
      return "shared"
    }
    catch (error) {
      if (error.name == "AbortError")
        return "cancelled"
      console.log("share failed, downloading instead", error)
    }
  }
  const url = URL.createObjectURL(file)
  const link = document.createElement("a")
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
  return "downloaded"
}
