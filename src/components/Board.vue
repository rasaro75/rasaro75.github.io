<template>
  <div>

    <!-- canvas for arrows never uses the spare pieces so board is square -->

    <canvas v-show="arrows !== null" id="canvas" :width="boardSize" :height="boardSize" ></canvas>

    <div id="board1"></div>
  </div>
</template>

<script setup>

  import { ref, onMounted, onBeforeUnmount } from 'vue'
  import { watch } from "vue";
  import { computed } from "@vue/reactivity"
  import { useConnectionStore } from '@/stores/connectionStore';

  const props = defineProps({
    fen : String,
    orientation : String,
    validMoves : {
      type : Array,
      default : []
    },
    boardSize : Number,
    arrows : {
      type : Array,
      default : null
    },
    setSquareColor : {
      type : Array,
      default : null
    },
    hint : {
      type : Array,   // 0=currentFen, 1=fen to hint to
      default : null
    },
    animateOnePly : {
      type : Array,   // 0=currentFen, 1=fen to animate to
      default : null
    },
    flagBadMove : {
      type : Boolean,
      default : false
    },
    animateSequence : {
      type : Array,
      default : null
    },
    reportFromTo : {
      type : Boolean,
      default : false
    },
    sparePieces : {
      type : Boolean,
      default : false
    },
    pieceSet : {
      type : String,
      default : "regular"
    }
  })

  const emit = defineEmits(['board-move','move-animated','board-from-to-tap'])

  const connectionStore = useConnectionStore()
  const coordinates = connectionStore.getCoordinateLocation   
  const darkMode = connectionStore.getDarkmode

  const hint = computed({
    get() {
      return props.hint
    },
    set(value) {
      //emit('subscribe:user', value)
    }
  })

  const willHaveArrows = computed({
    get() {
      return props.willHaveArrows
    },
    set(value) {
      //emit('subscribe:user', value)
    }
  })

  const animateOnePly = computed({
    get() {
      return props.animateOnePly
    },
    set(value) {
      //emit('subscribe:user', value)
    }
  })

  const animateSequence = computed({
    get() {
      return props.animateSequence
    },
    set(value) {
      //emit('subscribe:user', value)
    }
  })

  const fen = computed({
    get() {
      return props.fen
    },
    set(value) {
      //emit('subscribe:user', value)
    }
  })

const arrows = computed({
  get() {
    return props.arrows
  },
  set(value) {
    //emit('subscribe:user', value)
  }
})

const setSquareColor = computed({
  get() {
    return props.setSquareColor
  },
  set(value) {
    //emit('subscribe:user', value)
  }
})

const orientation = computed({
  get() {
    return props.orientation
  },
  set(value) {
    //emit('subscribe:user', value)
  }
})

const reportFromTo = computed({
  get() {
    return props.reportFromTo
  },
  set(value) {
    //emit('subscribe:user', value)
  }
})

const boardSize = computed({
  get() {
    return props.boardSize
  },
  set(value) {
    //emit('subscribe:user', value)
  }
})

const pieceSet = computed({
    get() {
      return props.pieceSet
    }
  })

  // onFromTo is for visualized puzzles, user can tap any from/to squares.
  const config = {
      orientation : (orientation.value.charAt(0) == "w") ? "white" : "black",
      draggable : true,
      position : props.fen,
      onDragStart : onDragStart,
      onDrop : onDrop,
      onFromTo : onFromTo,
      sparePieces : props.sparePieces,
      dropOffBoard : "trash",
      showErrors : 'console',
      darkmode : darkMode,
      coordinate : coordinates,
      flagBadMove : props.flagBadMove,
      pieceTheme : pieceTheme
    }
    
  const columnLetters = 'abcdefgh'.split('')

  var board = null

  const styleObject = computed({
    get() {
      //console.log("get styleObject",props.boardSize)
      const styleObject = {
        width : props.boardSize + "px",
        height : props.boardSize + "px",
        position: "absolute"
        }
      return styleObject
    },
    set(value) {
      //emit('subscribe:user', value)
    }
  })

  watch(boardSize, (newVal,oldVal) => {
    //console.log('*********** boardsize changed',newVal)
    styleObject.value.width = newVal + "px"
    styleObject.value.height = newVal + "px"
    board.resize(newVal)
  })

  watch(fen, (newVal,oldVal) => {
    //console.log('*********** fen changed',newVal)
    board.position(newVal)
  })

  watch(reportFromTo, (newVal,oldVal) => {
    //console.log('*********** report From to changed',newVal)
    board.useFromTo(newVal)
    //board.position(newVal)
  })

  watch (arrows , (newVal,oldVal) => {
      //console.log("**** IN BOARD -- arrows",newVal)

      // https://stackoverflow.com/questions/64011375/canvas-size-is-different-when-drawing-canvas-size

      applyArrows(newVal)
   
  })

  watch (setSquareColor , (newVal,oldVal) => {
      //console.log("**** IN BOARD -- setSquareColor",newVal)
      board.setSquareColor(newVal)
  })

  watch (orientation, () => {
    //console.log("board orientation ",orientation.value)
    board.orientation((orientation.value.charAt(0) == "w") ? "white" : "black")
  })

  watch(hint, (newVal,oldVal) => {
    //console.log('*********** HINT changed',newVal,oldVal)
    const currentFen = newVal[0]
    const hintFen = newVal[1]
    board.position(hintFen,true)

    setTimeout(function() {
						board.position(currentFen, true);
					}, 500);
    
  })
  
  watch(animateOnePly, (newVal,oldVal) => {
    //console.log('*********** Animate one ply changed',newVal,oldVal)
    const currentFen = newVal[0]
    const nextFen = newVal[1]
    board.position(nextFen,true)
  })

  watch(animateSequence, (newVal,oldVal) => {
    //console.log('*********** Animate Sequence changed',newVal,oldVal)

    var index = 1

    function show_nextmove() {
      emit("move-animated",index - 1)
      board.position(newVal[index], true);
      if (index == newVal.length -1 )
        clearInterval(id)
      else
        index++;
    }
    board.position(newVal[0],false)
    if (newVal.length >= 2)
      var id = setInterval(show_nextmove, 750)
  })

  watch(pieceSet, (newVal,oldVal) => {
    //console.log('*********** PieceSet changed',newVal,oldVal)
    board.resize(props.boardSize)
  })

  onMounted(() => {
    //console.log("board mounted",config)
    board = ChessBoard('board1',config);
    board.useFromTo(props.reportFromTo)
  })

  onBeforeUnmount(() => {
    //console.log("*** board onBeforeUnmount")
    board.destroy()
  })

  function applyArrows(arrows) {
    var vueCanvas = document.getElementById("canvas").getContext("2d");
    //console.log("CANVAS SIZE ",vueCanvas.canvas,styleObject.value.width)
    //console.log("in apply arrows.  boardsize and style width",props.boardSize,styleObject.value.width)
    vueCanvas.canvas.width=  props.boardSize  // vueCanvas.canvas.clientWidth //300->1200
    vueCanvas.canvas.height= props.boardSize  //vueCanvas.canvas.clientHeight //150->700
    board.arrows(vueCanvas,arrows)
  }

  function columnToNumber(letter) {
    for (var i =0; i < columnLetters.length; i++)
      if (letter == columnLetters[i])
        return (i)
    return (0)
  }

  function onFromTo(from, to) {
    //console.log("on from to ",from,to)

    var tmp = from.split("")
    var colNumber = columnToNumber(tmp[0])
    const fromSquareNumber = (8 - tmp[1]) * 8 + colNumber

    if (to != "") {
      var tmp = to.split("")
      var colNumber = columnToNumber(tmp[0])
      const toSquareNumber = (8 - tmp[1]) * 8 + colNumber
      emit("board-from-to-tap",fromSquareNumber,toSquareNumber,from,to)
    }
    else
      emit("board-from-to-tap",fromSquareNumber,-1,from,"")

  }

  function pieceTheme (piece) {
    //console.log("calling piece Theme ",piece)

    //console.log("Piece ",piece,props.pieceSet)
    const dir = "img/chesspieces/wikipedia/"
    switch (props.pieceSet) {
      case "regular" :
        return (dir + piece + ".svg")
      case "one_color" :
        const pieceChar = piece.charAt(1)
        return (dir + "w" + pieceChar + ".svg")
      case "two_disks" :
        const color = (piece.charAt(0) == 'b') ? "black" : "white"
        return (dir + color + "_disk.png")
      case "one_disk" :
        return (dir + "white_disk.png")
      case "invisible" :
        return (dir + "invisible_disk.png")
    }
  }

  function onDragStart (source, piece, position, orientation) {
    const tmp = source.split("")
    const colNumber = columnToNumber(tmp[0])
    const squareNumber = (8 - tmp[1]) * 8 + colNumber
    //console.log('Drag started:', source,squareNumber)

    // if there is only one entry and the "from" value is "any" then everything is 'true'
    if (props.validMoves.length == 1 && props.validMoves[0].from == "any")
      return true
      
    for (var i=0; i < props.validMoves.length; i++)
      if (props.validMoves[i].from == squareNumber)
        return true
    return false
  }

  function onDrop (source, target, piece, newPos, oldPos, orientation) {
    var tmp = source.split("")
    var colNumber = columnToNumber(tmp[0])
    const fromSquareNumber = (8 - tmp[1]) * 8 + colNumber

    var tmp = target.split("")
    var colNumber = columnToNumber(tmp[0])
    const toSquareNumber = (8 - tmp[1]) * 8 + colNumber

    //console.log("on drop",arguments,fromSquareNumber,toSquareNumber)
      
    // if there is only one entry and the "from" value is "any" then everything is 'true'
    // this is for "static boards" and "move following" -- always send the board position back too
    if (props.validMoves.length == 1 && props.validMoves[0].from == "any") {
      //console.log("newpos",newPos)
      const fen = board.fen(newPos)
      emit("board-move",fen)
      return "drop"
    }

    for (var i=0; i < props.validMoves.length; i++) {
      if (props.validMoves[i].from != fromSquareNumber)
        continue
      if (props.validMoves[i].to != toSquareNumber)
        continue
      console.log("***** BOARD",board.fen())
      emit("board-move",i,source,target,fromSquareNumber,toSquareNumber)
      return "drop"
    }
    return 'snapback'
  }

</script>

<style scoped>

#canvas {
  position: absolute;
  z-index: 2;
  pointer-events: none;
  float: left;
}
</style>
