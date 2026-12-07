// Downloads the Vosk speech models into public/, where the app loads them from
// (App.vue asks for "/" + the model's file name). They're about 245 MB in all,
// so they aren't kept in git (see .gitignore); run this once before
// `npm run dev` or `npm run build` on a new copy of the repo:
//
//     npm run get-models
//
// Models that are already there are skipped. The models are by Alpha Cephei
// (https://alphacephei.com/vosk/models), Apache 2.0 licensed. They're
// downloaded from this project's own copy (the "speech-models" release, made
// by .github/workflows/speech-models.yml) and, failing that, from Alpha Cephei.
// To change a model: update its name here and in App.vue (startASR's switch),
// and give it a new file name so phones don't keep the cached old one.

import { createWriteStream, existsSync, mkdirSync, renameSync, statSync } from "node:fs"
import { Readable } from "node:stream"
import { pipeline } from "node:stream/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"

const MODELS = [
  "vosk-model-small-en-us-0.15.zip",   // English
  "vosk-model-small-es-0.42.zip",      // Spanish
  "vosk-model-small-fr-0.22.zip",      // French
  "vosk-model-small-de-0.15.zip",      // German
  "vosk-model-small-it-0.22.zip",      // Italian
  "vosk-model-small-pt-0.3.zip",       // Portuguese
]
const SOURCES = [
  "https://github.com/verbalchess/verbalchess.github.io/releases/download/speech-models/",
  "https://alphacephei.com/vosk/models/",
]
const SMALLEST_MODEL = 10e6            // bytes; anything smaller is an error page

const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public")
mkdirSync(publicDir, { recursive: true })

let failed = 0
for (const name of MODELS) {
  const target = path.join(publicDir, name)
  if (existsSync(target)) {
    console.log(`have      ${name}`)
    continue
  }
  let done = false
  for (const source of SOURCES) {
    process.stdout.write(`download  ${name} from ${new URL(source).host} ... `)
    try {
      const response = await fetch(source + name)
      if (!response.ok)
        throw new Error(`HTTP ${response.status}`)
      const partial = target + ".part"          // only a finished download gets the real name
      await pipeline(Readable.fromWeb(response.body), createWriteStream(partial))
      if (statSync(partial).size < SMALLEST_MODEL)
        throw new Error("too small to be the model")
      renameSync(partial, target)
      console.log(`${Math.round(statSync(target).size / 1e6)} MB`)
      done = true
      break
    } catch (e) {
      console.log(`failed (${e.message})`)
    }
  }
  if (!done)
    failed++
}
process.exit(failed ? 1 : 0)
