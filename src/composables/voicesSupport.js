import { useConnectionStore } from '@/stores/connectionStore';

export function setMicrophoneState(muteMicrophone) {
    const connectionStore = useConnectionStore()  
    var stream = connectionStore.getMediaStream
    //console.log("stream in mute",stream)
    if (stream == null)
      return
    const audioTracks = stream.getAudioTracks();
    audioTracks.forEach(function(track) {
        track.enabled = !muteMicrophone
    });
    //console.log("*** microphone mute state", muteMicrophone)
  
}

export function voiceAddMicrophoneSupport(msg) {
    msg.onstart = () => { 
      console.log('Speech started');
      setMicrophoneState(true)
    }
    msg.onend = () => {
        console.log('Speech ended');
        setMicrophoneState(false)
    }
    msg.onerror = (event) => {
      console.error('Speech error:', event.error);
      setMicrophoneState(false)
    }
    msg.onpause = () => {
      console.log('Speech paused');
      setMicrophoneState(false)
    }
    msg.onresume = () => {
      console.log('Speech resumed');
      setMicrophoneState(false)
    }
  }