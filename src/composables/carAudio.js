// Car mode: keeps this app as the phone's "Now Playing" audio app.
//
// With a Bluetooth hands-free, each time the microphone opens or closes the
// phone changes the Bluetooth audio mode, and many cars answer with a "play"
// command that starts the last media app (Podcasts, Spotify) and silences
// this one. A silent sound playing in a loop, with Media Session handlers,
// makes this app the one those commands reach. The steering-wheel buttons
// can then be used: next track skips the line, previous track repeats.
//
// The sound must be started from a tap (browsers refuse to start audio
// without one).

const KEY_CAR_MODE = "verbal_car_mode"

var audio = null
var handlers = {}

export function isCarMode() {
  try {
    return localStorage.getItem(KEY_CAR_MODE) == "1"
  } catch (e) {
    return false
  }
}

export function setCarMode(on) {
  try {
    if (on)
      localStorage.setItem(KEY_CAR_MODE, "1")
    else
      localStorage.removeItem(KEY_CAR_MODE)
  } catch (e) {
    console.warn("car mode not saved", e)
  }
  if (!on)
    stopCarAudio()
}

// one second of silence, 8 kHz, 8-bit mono WAV
function silentWavUrl() {
  const rate = 8000
  const n = rate
  const buf = new ArrayBuffer(44 + n)
  const v = new DataView(buf)
  const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)) }
  str(0, "RIFF"); v.setUint32(4, 36 + n, true); str(8, "WAVE")
  str(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true)
  v.setUint32(24, rate, true); v.setUint32(28, rate, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true)
  str(36, "data"); v.setUint32(40, n, true)
  for (let i = 0; i < n; i++) v.setUint8(44 + i, 128)
  return URL.createObjectURL(new Blob([buf], { type : "audio/wav" }))
}

// callbacks : { next, previous } called from the car's track buttons
export function startCarAudio(title, callbacks) {
  if (!isCarMode())
    return
  handlers = callbacks || {}
  try {
    if (audio == null) {
      audio = new Audio(silentWavUrl())
      audio.loop = true
      audio.setAttribute("playsinline", "")
    }
    const p = audio.play()
    if (p && p.catch)
      p.catch((e) => console.log("car audio not started (needs a tap)", e))
  } catch (e) {
    console.log("car audio", e)
  }
  if ("mediaSession" in navigator) {
    try {
      navigator.mediaSession.metadata = new MediaMetadata({ title : title, artist : "Verbal Openings" })
      // play and pause from the car keep this app playing instead of handing over
      navigator.mediaSession.setActionHandler("play", () => { audio?.play().catch(() => {}) })
      navigator.mediaSession.setActionHandler("pause", () => { audio?.play().catch(() => {}) })
      navigator.mediaSession.setActionHandler("nexttrack", () => { handlers.next && handlers.next() })
      navigator.mediaSession.setActionHandler("previoustrack", () => { handlers.previous && handlers.previous() })
      navigator.mediaSession.playbackState = "playing"
    } catch (e) {
      console.log("media session", e)
    }
  }
}

export function updateCarTitle(title) {
  if (audio && "mediaSession" in navigator && navigator.mediaSession.metadata)
    navigator.mediaSession.metadata.title = title
}

export function stopCarAudio() {
  if (audio) {
    audio.pause()
  }
  if ("mediaSession" in navigator) {
    try {
      for (const a of ["play", "pause", "nexttrack", "previoustrack"])
        navigator.mediaSession.setActionHandler(a, null)
      navigator.mediaSession.playbackState = "none"
    } catch (e) {
      console.log("media session", e)
    }
  }
  handlers = {}
}
