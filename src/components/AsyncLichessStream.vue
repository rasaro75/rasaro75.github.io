<template>
  
</template>

<script setup>

  import { computed } from "@vue/reactivity"
  import { watch } from "vue";
  import { useConnectionStore } from '@/stores/connectionStore';

  const emit = defineEmits(['controller-callback','received-string'])

  const props = defineProps({
    lichessURL : {
        type : String,
        default : ""
    },
    accessToken : {
      type : String,
      default : ""
    },
    isDone : {
      type : Boolean,
      default : false
    }
    })

  var controller = null

  // https://stackoverflow.com/questions/71534322/http-stream-using-axios-node-js

  // fetch
  // https://stackoverflow.com/questions/8936984/uint8array-to-string-in-javascript
  // https://developer.chrome.com/articles/fetch-streaming-requests/

  function abortFunction(controller) {
    //console.log("******* IN Abort Function",controller)
    if (controller != null) {
      try {
        controller.abort()
      }
      catch (error) {
        console.log("abort error",error)
      }
    }
    controller = null
    //console.log("end abort function")
  }

  setupFetch(props.lichessURL,props.accessToken)

  function Utf8ArrayToStr(array) {
    var out, i, len, c;
    var char2, char3;

    out = "";
    len = array.length;
    i = 0;
    while(i < len) {
    c = array[i++];
    switch(c >> 4)
    { 
      case 0: case 1: case 2: case 3: case 4: case 5: case 6: case 7:
        // 0xxxxxxx
        out += String.fromCharCode(c);
        break;
      case 12: case 13:
        // 110x xxxx   10xx xxxx
        char2 = array[i++];
        out += String.fromCharCode(((c & 0x1F) << 6) | (char2 & 0x3F));
        break;
      case 14:
        // 1110 xxxx  10xx xxxx  10xx xxxx
        char2 = array[i++];
        char3 = array[i++];
        out += String.fromCharCode(((c & 0x0F) << 12) |
                       ((char2 & 0x3F) << 6) |
                       ((char3 & 0x3F) << 0));
        break;
      }
    }
    return out;
  }

  async function setupFetch (url,accessToken) {
    if (url == "" || accessToken == "")
      return

    //console.log("SETUP FETCH",url,accessToken)

    controller = new AbortController()

    emit('controller-callback',abortFunction,controller)

    var response = null
    try {
      response = await fetch(url, {
        method: 'GET',
        headers: {
          'Accept' : 'application/json',
          'Authorization' : "Bearer " + accessToken
        },
        signal : controller.signal
      })
    }
    catch(error) {
      console.error('Error:', error);
    }

    // an expired or revoked token: forget it, so the next request says to connect again
    if (response != null && response.status == 401) {
      useConnectionStore().setLichessAccessToken("")
      response = null
    }

    const reader = (response == null) ? null : response.body.getReader();

  // check if we're done with the stream on each loop. Calling program sets 'isDone'
  while (reader != null && controller != null && props.isDone == false) {
    const {value, done} = await reader.read();
    if (controller == null || done) 
      break;
    const receivedString = Utf8ArrayToStr(value)
    emit('received-string',receivedString)
    console.log('Received', receivedString,value,props.isDone);
  }

  emit('received-string',"ABORT")
  //console.log("before abort call")
  abortFunction(controller)
  //console.log('Response fully received');
   
  }

</script>

<style scoped>

</style>