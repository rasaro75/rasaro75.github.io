// Spoken moves in Rafa's Spanish nomenclature, for the opening trainer.
//
// Pieces: peón, caballo, alfil, torre, dama or reina, rey.
// Files: a be ce de e efe ge hache, or alfa bravo charly delta eco fox(trot)
// golf hotel. Ranks: uno … ocho (or digits).
//
//   e cinco / eco cinco / peón e cinco      pawn to e5
//   caballo efe tres                         piece to a square
//   caballo be de dos / torre uno de uno     the piece's file or rank, then the square
//   caballo por de cinco                     capture on a square
//   caballo por peón                         capture of a piece (if only one fits)
//   e por de cinco / peón por caballo        pawn captures
//   enroque corto / enroque largo
//   e ocho dama                              promotion (queen if not said)
//
// "jaque" and "mate" are ignored. When more than one legal move fits, the
// result is "ambiguous"; the player then says the square (and the piece's
// file or rank).

const FILES = {
  a : "a", alfa : "a",
  be : "b", b : "b", bravo : "b",
  ce : "c", c : "c", charly : "c", charlie : "c",
  de : "d", d : "d", delta : "d",
  e : "e", eco : "e",
  efe : "f", f : "f", fox : "f", foxtrot : "f",
  ge : "g", g : "g", golf : "g",
  hache : "h", h : "h", hotel : "h",
}
const RANKS = { uno : "1", dos : "2", tres : "3", cuatro : "4", cinco : "5", seis : "6", siete : "7", ocho : "8",
                "1" : "1", "2" : "2", "3" : "3", "4" : "4", "5" : "5", "6" : "6", "7" : "7", "8" : "8" }
const PIECES = { peon : "p", caballo : "n", alfil : "b", torre : "r", dama : "q", reina : "q", rey : "k" }
const CAPTURE = new Set(["por", "toma", "captura"])
const IGNORE = new Set(["jaque", "mate", "a", "en"])   // "a" is a file only before a rank (see below)

// words the recognizer must know (each written "=word" so it is not translated)
export const SPANISH_MOVE_WORDS = Object.keys(FILES).filter((w) => (w.length > 1 || w == "a" || w == "e") && w != "foxtrot" && w != "charlie")
  .concat(Object.keys(RANKS).filter((w) => !/^\d$/.test(w)))
  .concat(Object.keys(PIECES), ["peón", "por", "toma", "captura", "enroque", "corto", "largo", "jaque", "mate"])
  .map((w) => "=" + w).join(" ")

function normalize(w) {
  return w.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
}

// text : what was heard; moves : chess.js verbose moves of the position.
// Returns ["play", index] | ["ambiguous"] | ["illegal"] | ["unknown"]
export function parseSpanishMove(text, moves) {
  const words = text.split(/\s+/).map(normalize).filter((w) => w != "")
  if (words.length == 0)
    return ["unknown"]

  // castling
  if (words.includes("enroque")) {
    const long = words.includes("largo")
    return pick(moves.map((m, i) => [m, i]).filter(([m]) => m.san.startsWith(long ? "O-O-O" : "O-O") &&
                                                         (long || !m.san.startsWith("O-O-O"))))
  }

  // atoms: piece, file, rank, capture
  const atoms = []
  for (let i = 0; i < words.length; i++) {
    const w = words[i]
    const next = words[i + 1]
    if (PIECES[w]) atoms.push({ t : "piece", v : PIECES[w] })
    else if (CAPTURE.has(w)) atoms.push({ t : "cap" })
    else if (RANKS[w]) atoms.push({ t : "rank", v : RANKS[w] })
    else if (FILES[w] && (w != "a" || (next && RANKS[next]))) atoms.push({ t : "file", v : FILES[w] })
    else if (IGNORE.has(w)) continue
    else return ["unknown"]
  }

  // the moving piece comes first; without it, a pawn
  let piece = "p"
  if (atoms.length && atoms[0].t == "piece") { piece = atoms[0].v; atoms.shift() }

  // squares: a file followed by a rank
  const parts = []
  for (let i = 0; i < atoms.length; i++) {
    const a = atoms[i]
    if (a.t == "file" && atoms[i + 1] && atoms[i + 1].t == "rank") {
      parts.push({ t : "square", v : a.v + atoms[i + 1].v })
      i++
    }
    else
      parts.push(a)
  }

  // [from] [cap] (square | captured piece) [promotion piece]
  let promotion = null
  if (parts.length >= 2 && parts[parts.length - 1].t == "piece" && parts[parts.length - 2].t == "square") {
    promotion = parts.pop().v
  }
  const capIndex = parts.findIndex((p) => p.t == "cap")
  const capture = capIndex >= 0
  let target = null            // { square } or { piece }
  let from = null              // file, rank or square of the moving piece
  if (capture) {
    const after = parts.slice(capIndex + 1)
    const before = parts.slice(0, capIndex)
    if (after.length != 1 || before.length > 1) return ["unknown"]
    if (after[0].t == "square") target = { square : after[0].v }
    else if (after[0].t == "piece") target = { piece : after[0].v }
    else return ["unknown"]
    if (before.length == 1) from = before[0]
  }
  else {
    if (parts.length == 0 || parts.length > 2) return ["unknown"]
    const last = parts[parts.length - 1]
    if (last.t != "square") return ["unknown"]
    target = { square : last.v }
    if (parts.length == 2) from = parts[0]
  }
  if (from && !["file", "rank", "square"].includes(from.t)) return ["unknown"]

  const fits = moves.map((m, i) => [m, i]).filter(([m]) => {
    if (m.piece != piece) return false
    if (m.san.startsWith("O-O")) return false
    if (target.square && m.to != target.square) return false
    if (target.piece) {
      if (!m.captured || m.captured != target.piece) return false
    }
    if (capture && !m.captured) return false
    if (from) {
      if (from.t == "file" && m.from[0] != from.v) return false
      if (from.t == "rank" && m.from[1] != from.v) return false
      if (from.t == "square" && m.from != from.v) return false
    }
    if (m.promotion && m.promotion != (promotion || "q")) return false
    return true
  })
  return pick(fits)
}

function pick(fits) {
  if (fits.length == 1) return ["play", fits[0][1]]
  if (fits.length > 1) return ["ambiguous"]
  return ["illegal"]
}
