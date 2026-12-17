// The device's own voice (speechSynthesis) only speaks once the user has tapped
// the page: iPhone Safari, and Chrome too, silently drop a phrase asked for
// without a tap, and on iPhone the phrases can then stay queued forever.
// Verbal Chess 4.0.1 no longer unlocks it on the welcome tap (that took the
// sound away from the page's own voices), so the opening trainer unlocks it
// itself, with the first tap on its screen in normal mode.

import { ref } from 'vue'

export const deviceSpeechUnlocked = ref(false)

// Must be called straight from a tap's event handler, not after any wait.
export function unlockDeviceSpeech() {
  if (deviceSpeechUnlocked.value || typeof window === "undefined" || !("speechSynthesis" in window))
    return
  try {
    speechSynthesis.cancel()                               // anything stuck from before the tap
    speechSynthesis.speak(new SpeechSynthesisUtterance(" "))
    deviceSpeechUnlocked.value = true
  } catch (e) {
    console.error("unlock device speech", e)
  }
}
