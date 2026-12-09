// Repertoire lines, training progress and trainer options, kept on the device.
//
// A line is { id, color : "w"|"b", num, chapter, san : [moves from the start] }.
// Progress per line id: { seen, ok, fail, streak, lastOk, last }.

import { Chess } from 'chess.js'

const KEY_CUSTOM = "repertoire_custom_lines"
const KEY_CUSTOM_NAME = "repertoire_custom_name"
const KEY_PROGRESS = "repertoire_progress"
const KEY_OPTIONS = "repertoire_options"

function readJson(key, fallback) {
  try {
    const s = localStorage.getItem(key)
    return s ? JSON.parse(s) : fallback
  } catch (e) {
    return fallback
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch (e) {
    console.warn("repertoire: could not save", key, e)
  }
}

export function loadRepertoire() {
  const custom = readJson(KEY_CUSTOM, null)
  if (Array.isArray(custom) && custom.length > 0)
    return { lines : custom, custom : true, name : localStorage.getItem(KEY_CUSTOM_NAME) || "PGN" }
  return { lines : [], custom : false, name : "" }
}

export function saveCustomRepertoire(lines, name) {
  writeJson(KEY_CUSTOM, lines)
  localStorage.setItem(KEY_CUSTOM_NAME, name)
  return loadRepertoire()
}

export function clearCustomRepertoire() {
  localStorage.removeItem(KEY_CUSTOM)
  localStorage.removeItem(KEY_CUSTOM_NAME)
}

// Every line of every PGN game (chapter): the main line and each side
// variation, from the start position to its last move. The colour trained
// comes from the [Orientation] tag; without it, from "Negras"/"Black" in the
// chapter or file name, else White.
export function parseRepertoirePgn(text, fileName) {
  const games = text.replace(/\r/g, "").split(/\n(?=\[Event )/)
  const lines = []
  const counters = { w : 0, b : 0 }
  for (const g of games) {
    if (!g.includes("[")) continue
    const tag = (name) => {
      const m = g.match(new RegExp("\\[" + name + ' "([^"]*)"\\]'))
      return m ? m[1] : ""
    }
    const name = tag("ChapterName") || tag("Event")
    const orient = tag("Orientation").toLowerCase()
    const color = orient == "black" ? "b" : orient == "white" ? "w" :
                  (/negras|black/i.test(name + " " + fileName) ? "b" : "w")
    const fen = tag("FEN")
    if (fen && !fen.startsWith("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w")) continue   // lines must start from the initial position
    const paths = pgnPaths(g.replace(/^\[.*\]\s*$/gm, ""))
    const numMatch = name.match(/(\d{1,4})/)
    const seenHere = new Set()
    for (const path of paths) {
      const c = new Chess()
      const san = []
      try {
        for (const t of path) san.push(c.move(t).san)
      } catch (e) {
        console.warn("repertoire: stopped reading a line at a move it could not play", name, e)
      }
      const key = san.join(" ")
      if (san.length == 0 || seenHere.has(key)) continue
      seenHere.add(key)
      counters[color]++
      const num = (numMatch && paths.length == 1) ? parseInt(numMatch[1]) : counters[color]
      lines.push({ id : color + "-" + lines.length + "-" + key.replace(/ /g, "").slice(0, 48), color, num,
                   chapter : name, san })
    }
  }
  return lines
}

// The move sequences of a PGN movetext, one per leaf of its variation tree.
function pgnPaths(movetext) {
  let body = movetext.replace(/\{[^}]*\}/g, " ").replace(/;[^\n]*/g, " ")
  body = body.replace(/\$\d+/g, " ").replace(/\(/g, " ( ").replace(/\)/g, " ) ")
  const tokens = body.split(/\s+/)
    .map(t => t.replace(/^\d+\.+/, "").replace(/[!?]+$/, ""))
    .filter(t => t != "" && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t))
  const root = { children : [] }
  let parent = root            // node the next move hangs from
  let last = null              // last move added
  const stack = []
  for (const t of tokens) {
    if (t == "(") {
      stack.push({ parent, last })
      parent = last ? last.parentNode : root     // a variation replaces the last move
      last = null
    }
    else if (t == ")") {
      const s = stack.pop()
      if (s) { parent = s.parent; last = s.last }
    }
    else {
      const node = { san : t, children : [], parentNode : parent }
      parent.children.push(node)
      last = node
      parent = node
    }
  }
  const paths = []
  const walk = (node, path) => {
    if (node.children.length == 0) { if (path.length) paths.push(path); return }
    for (const ch of node.children) walk(ch, path.concat([ch.san]))
  }
  walk(root, [])
  return paths
}

export function loadProgress() {
  return readJson(KEY_PROGRESS, {})
}

export function saveProgress(progress) {
  writeJson(KEY_PROGRESS, progress)
}

export function recordResult(progress, id, clean) {
  const p = progress[id] || { seen : 0, ok : 0, fail : 0, streak : 0, lastOk : null, last : 0 }
  p.seen++
  if (clean) { p.ok++; p.streak++ } else { p.fail++; p.streak = 0 }
  p.lastOk = clean
  p.last = Date.now()
  progress[id] = p
}

export function setSummary(lines, progress) {
  let seen = 0, mastered = 0, mistakes = 0
  for (const l of lines) {
    const p = progress[l.id]
    if (!p) continue
    seen++
    if (p.streak >= 2) mastered++
    if (p.lastOk === false) mistakes++
  }
  return { total : lines.length, seen, mastered, mistakes }
}

export function loadTrainerOptions() {
  const o = readJson(KEY_OPTIONS, {})
  if (o.order != "random" && o.order != "sequence") o.order = "random"
  if (!o.nextIndex) o.nextIndex = {}
  return o
}

export function saveTrainerOptions(options) {
  writeJson(KEY_OPTIONS, options)
}

// Random order: lines failed last time first, then new lines, then the rest
// by fewest clean repetitions in a row and longest since practised.
// In order: one after the other, remembering where you stopped.
export function pickNextLine(lines, progress, options, setKey, avoidId) {
  if (options.order == "sequence") {
    let i = options.nextIndex[setKey] || 0
    if (i >= lines.length) i = 0
    options.nextIndex[setKey] = i + 1
    return lines[i]
  }
  const rank = (l) => {
    const p = progress[l.id]
    if (!p) return 1
    if (p.lastOk === false) return 0
    return 2 + p.streak
  }
  let candidates = lines.filter(l => l.id != avoidId)
  if (candidates.length == 0) candidates = lines
  let best = Infinity
  for (const l of candidates) best = Math.min(best, rank(l))
  let group = candidates.filter(l => rank(l) == best)
  if (best >= 2) {
    // among practised lines, prefer the ones seen longest ago
    group.sort((a, b) => (progress[a.id].last || 0) - (progress[b.id].last || 0))
    group = group.slice(0, Math.max(1, Math.ceil(group.length / 3)))
  }
  return group[Math.floor(Math.random() * group.length)]
}
