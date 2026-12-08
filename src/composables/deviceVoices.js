// Speaking with the device's own voices (the browser's speechSynthesis), for
// standalone mode, where the server's Google clips aren't available.
//
// A device voice is stored like a server voice (connectionStore player/opponent
// Mp3 name, lang, vendor), with vendor "device" and the voice's name. When none
// has been chosen, the player gets the language's first female voice and the
// opponent its first male voice, as the hosted defaults (Wavenet-C and -D).
// Device voices don't say which they are, so deviceVoiceGenders.js tells by
// name; without a match it's the first voice and a different second one.

import { voiceAddMicrophoneSupport } from '@/composables/voicesSupport.js'
import { guessVoiceGender } from '@/composables/deviceVoiceGenders.js'

export const DEVICE_VENDOR = "device"

export function deviceVoicesAvailable() {
  return typeof window !== "undefined" && "speechSynthesis" in window
}

// The list fills in a moment after the page loads in some browsers.
function loadVoices() {
  return new Promise((resolve) => {
    if (!deviceVoicesAvailable()) {
      resolve([])
      return
    }
    const voices = speechSynthesis.getVoices()
    if (voices.length > 0) {
      resolve(voices)
      return
    }
    const done = () => resolve(speechSynthesis.getVoices())
    speechSynthesis.addEventListener("voiceschanged", done, { once : true })
    setTimeout(done, 1500)
  })
}

// "en-US" matches "en-US" voices first, then any "en" voice.
function voicesForLanguage(voices, lang) {
  const exact = voices.filter((v) => v.lang.replace("_", "-") == lang)
  const prefix = lang.split("-")[0]
  const same = voices.filter((v) => v.lang.startsWith(prefix) && !exact.includes(v))
  return exact.concat(same)
}

// For Select Voices: the device's voices for a language ("en", "es", ...),
// in the shape the screen lists server voices.
export async function getDeviceVoices(languageInUse) {
  const voices = (await loadVoices()).filter((v) => v.lang.startsWith(languageInUse))
  return voices.map((v, index) => {
    const gender = guessVoiceGender(v.name)
    return {
      index : index,
      lang : v.lang.replace("_", "-"),
      name : v.name,
      vendor : DEVICE_VENDOR,
      displayName : "device: " + v.lang.replace("_", "-") + " " + v.name + (gender ? " (" + gender + ")" : "")
    }
  })
}

// The voice to use when none was chosen: the first female voice for the
// player, the first male for the opponent; failing that, the first voice for
// the player and a different one, if there is one, for the opponent.
function defaultVoice(candidates, forOpponent) {
  const female = candidates.find((v) => guessVoiceGender(v.name) == "f")
  const male = candidates.find((v) => guessVoiceGender(v.name) == "m")
  if (!forOpponent)
    return female || candidates[0]
  const playerVoice = female || candidates[0]
  return male || candidates.find((v) => v !== playerVoice) || candidates[0]
}

// Says `text`. `name` is a device voice's name, or "" to choose one for
// `lang`; `forOpponent` chooses the opponent's voice rather than the player's.
// onFinished (optional) is called once, when the speech ends, fails, or
// never reports back (iOS sometimes doesn't): App.vue reopens the microphone then.
export async function speakWithDeviceVoice(text, lang, name, forOpponent, onFinished) {
  let finished = false
  const finish = () => {
    if (finished)
      return
    finished = true
    if (onFinished)
      onFinished()
  }
  if (!deviceVoicesAvailable()) {
    finish()
    return
  }
  const candidates = voicesForLanguage(await loadVoices(), lang)
  let voice = candidates.find((v) => v.name == name)
  if (voice == null)
    voice = defaultVoice(candidates, forOpponent)

  const utterance = new SpeechSynthesisUtterance(text)
  utterance.lang = lang
  if (voice != null)
    utterance.voice = voice
  voiceAddMicrophoneSupport(utterance)     // the microphone is muted while it speaks
  if (onFinished) {
    for (const event of ["onend", "onerror"]) {
      const before = utterance[event]
      utterance[event] = (e) => { if (before) before(e); finish() }
    }
    // a generous limit, in case neither event comes
    setTimeout(finish, Math.min(20000, 2500 + 150 * text.length))
  }
  speechSynthesis.speak(utterance)
}
