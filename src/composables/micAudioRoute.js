// Opening the microphone without moving iPhone playback to the earpiece.
//
// On iOS, opening the microphone puts the audio system in a phone-call style mode.
// Two things decide whether the computer's spoken moves then come out of the
// loudspeaker or the quiet earpiece at the top of the phone:
//
// 1. Echo cancellation. Without it, iOS routes playback to the earpiece
//    (https://bugs.webkit.org/show_bug.cgi?id=326286). EVERY getUserMedia call must
//    use MIC_CONSTRAINTS below. An earlier version of restartVosk() asked for just
//    { audio: true }, so users got the earpiece after the microphone was reopened.
//
// 2. When the audio session type is set. Setting 'play-and-record' only AFTER the
//    microphone is open makes iOS re-evaluate the route, which helps it pick the
//    loudspeaker (or headphones if connected)
//    (https://bugs.webkit.org/show_bug.cgi?id=282939).
//
// navigator.audioSession exists only in Safari (iOS 16.4+). Elsewhere these
// functions do nothing.

export const MIC_CONSTRAINTS = {
  video: false,
  audio: {
    echoCancellation: true,  // keeps playback on the loudspeaker, and stops the app hearing its own voice as commands
    //noiseSuppression: true,  // cleaner mic in noisy environments
  }
}

export function setAudioSessionType(type) {
  if (!('audioSession' in navigator))
    return
  try {
    navigator.audioSession.type = type
  } catch (e) {
    console.log('audioSession type not supported:', type, e)
  }
}

// Opens the microphone with the right constraints and audio session sequence.
// Returns the MediaStream; throws if the user or browser refuses the microphone.
export async function openMicrophone() {
  setAudioSessionType('auto')            // start from the defaults
  const stream = await navigator.mediaDevices.getUserMedia(MIC_CONSTRAINTS)
  setAudioSessionType('play-and-record') // now nudge iOS to re-route output
  return stream
}
