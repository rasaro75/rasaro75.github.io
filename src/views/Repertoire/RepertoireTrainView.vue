<template>
  <ion-page id="repertoire-page">
    <ion-content>
      <TopLine :style="styleTopline" :title="playTitle" :microphoneIsMuted="microphoneIsMuted"
               @topline-click="toplineClick"/>
      <div :style="styleMiddle">

        <div v-if="micCheck" class="mic-check" :class="{ 'text-dark' : isDark, 'text-light' : !isDark }">{{ micCheckText }}</div>

        <!-- choose what to train -->
        <div v-if="showState == SHOW_MENU" class="rep-menu" :class="{ 'text-dark' : isDark, 'text-light' : !isDark }">
          <ion-list>
            <ion-item v-for="item in menuItems" :key="item.key" button @click="menuChoice(item.key)">
              <ion-label class="ion-text-wrap">
                <h2>{{ item.label }}</h2>
                <p>{{ item.detail }}</p>
              </ion-label>
            </ion-item>
            <ion-item>
              <ion-label class="ion-text-wrap">
                <p v-html="T.helpMenu"></p>
                <p v-html="T.helpTrain"></p>
              </ion-label>
            </ion-item>
            <ion-item>
              <ion-label class="ion-text-wrap">
                <p>{{ repertoireSourceText }}</p>
              </ion-label>
              <ion-button slot="end" size="small" @click="pickPgnFiles">{{ T.loadPgn }}</ion-button>
              <ion-button v-if="hasCustom" slot="end" size="small" fill="outline" @click="resetRepertoire">{{ T.remove }}</ion-button>
            </ion-item>
            <ion-item>
              <ion-button slot="end" size="small" fill="outline" color="danger" @click="resetProgressClick">
                {{ resetProgressLabel }}
              </ion-button>
            </ion-item>
          </ion-list>
          <input ref="fileInput" type="file" accept=".pgn,text/plain" multiple style="display:none" @change="pgnFilesChosen"/>
        </div>

        <!-- training -->
        <div v-show="showState == SHOW_TRAIN">
          <div v-show="showBoard" id="the-board" :style="styleBoard">
            <CMChessboard :fen="forceFen" :validMoves="availableMoves"
                          :orientation="orientation"
                          :boardSize="boardSize"
                          :animateOnePly="animateFen"
                          :pieceSet="pieceSet"
                          @board-move="boardMove" />
          </div>
          <div :style="styleTextArea" :class="{ 'text-dark' : isDark,'text-light' : !isDark }">
            <div v-html="textareaMessage"></div>
          </div>
        </div>
      </div>
      <ToolBar :style="styleToolbar" :elements="toolbarElements" :trigger="toolbarTrigger" @toolbar-click="toolbarClick" />
    </ion-content>
  </ion-page>
</template>

<script setup>
  // Opening repertoire trainer: the app plays the opponent's moves of each
  // repertoire line and the player says theirs, by voice, as in an
  // interactive lesson. Lines, progress and options are kept on the device.

  import { IonPage, IonContent, IonList, IonItem, IonLabel, IonButton } from '@ionic/vue';
  import CMChessboard from '@/components/CMChessboard.vue'
  import { Chess } from 'chess.js'
  import { computed } from "@vue/reactivity"
  import { ref, watch, onMounted, onUnmounted } from 'vue'
  import ToolBar from '@/components/ToolBar.vue'
  import TopLine from '@/components/TopLine.vue'
  import { useConnectionStore } from '@/stores/connectionStore';
  import { useWindowSizeStore } from '@/stores/windowSizeStore';
  import { buildWordList, parseGameWordsSaid, processDescribe } from '@/composables/parsePlay.js'
  import { buildAvailableMoves, buildVerbalSan, getPieceSetName } from '@/composables/blindfoldSupport.js'
  import { buildStyleToolbar, buildStyleTopline, availableWidthHeight, buildStyleMiddle,
           calculateChessBoardRect, isScreenPortraitOrientation } from '@/composables/screenSize'
  import { trainerText } from '@/composables/repertoireTranslations.js'
  import { parseSpanishMove, SPANISH_MOVE_WORDS } from '@/composables/spanishMoves.js'
  import { isCarMode, setCarMode, startCarAudio, stopCarAudio, updateCarTitle } from '@/composables/carAudio.js'
  import { loadRepertoire, saveCustomRepertoire, clearCustomRepertoire, parseRepertoirePgn,
           loadProgress, saveProgress, recordResult, pickNextLine, setSummary,
           loadTrainerOptions, saveTrainerOptions } from '@/composables/repertoireTrainer.js'

  const emit = defineEmits(['where-next','word-list','mic-is-muted','string-to-speak'])

  const props = defineProps({
    wordsSaid : { type : String, default : "" },
    wordsSaidNative : { type : String, default : "" },
    wordsSaidTrigger : { type : Number, default : 0 }
  })
  const wordsSaidTrigger = computed({get() {return props.wordsSaidTrigger}})

  const connectionStore = useConnectionStore()
  const windowSizeStore = useWindowSizeStore()
  const fileWords = connectionStore.getFileWords
  const isDark = ref(connectionStore.getDarkmode != "light")
  const T = trainerText(connectionStore.getLanguageInUse)

  const SHOW_MENU = 0
  const SHOW_TRAIN = 1
  const showState = ref(SHOW_MENU)

  const playTitle = ref(T.title)
  const microphoneIsMuted = ref(connectionStore.getMicrophoneIsMuted)
  emit("mic-is-muted", microphoneIsMuted.value)

  // ---- words the recognizer listens for

  const menuWords = "command white black both mistakes review random order in done mute listen ignore"
  const trainCommandWords = "command repeat moves hint answer restart skip next score stop done mute listen board"
  const wordlistMenu = menuWords
  // in Spanish, moves follow Rafa's own nomenclature (spanishMoves.js)
  const isSpanish = connectionStore.getLanguageInUse == "es"
  const wordlistTrain = buildWordList("computer", connectionStore.getLanguageInUse) + " " + trainCommandWords +
                        (isSpanish ? " " + SPANISH_MOVE_WORDS : "")
  const wordlist = ref(wordlistMenu)
  emit("word-list", wordlist.value)

  // ---- repertoire, progress, options

  var repertoire = loadRepertoire()          // { lines : [...], custom : bool, name : string }
  var progress = loadProgress()
  var options = loadTrainerOptions()         // { order : "random"|"sequence", nextIndex : {w,b,both} }

  const repertoireSourceText = ref("")
  const hasCustom = ref(false)
  const resetProgressLabel = ref(T.resetProgress)
  var resetProgressArmed = false
  const fileInput = ref(null)

  const menuItems = ref([])

  // microphone check: device, rates and input level, shown at the top
  const micCheck = ref(options.micCheck === true)
  const micCheckText = ref("")
  var micCheckTimer = null
  function setMicCheck(on) {
    micCheck.value = on
    options.micCheck = on
    saveTrainerOptions(options)
    buildMenu()
    runMicCheck()
  }
  function runMicCheck() {
    if (micCheckTimer) { clearInterval(micCheckTimer); micCheckTimer = null }
    if (!micCheck.value) return
    micCheckTimer = setInterval(() => {
      const i = window.__verbalMicInfo ? window.__verbalMicInfo() : null
      if (!i) { micCheckText.value = "—"; return }
      const bars = i.level == null ? "nivel ?" : "nivel " + i.level.toFixed(3) + " " + "▮".repeat(Math.min(20, Math.round(Math.sqrt(i.level) * 40)))
      micCheckText.value = (i.device || "mic") + " · " + i.trackState + " · " + (i.trackRate || "?") + " Hz / " +
        (i.contextRate || "?") + " Hz " + i.contextState + (i.released ? " · released" : "") +
        (i.rebuilds ? " · rebuilt " + i.rebuilds : "") +
        (i.resumeTries ? " · resume " + i.resumeTries + " " + i.resumeResult : "") +
        ((i.micReopens || i.reopenResult) ? " · reopen " + i.micReopens + " " + i.reopenResult : "") + " · " + bars + " · habla " + i.phrases + (i.speaking ? "*" : "") +
        (i.speechEndsMissed ? " · fin perdido " + i.speechEndsMissed : "") + " · coche " + (i.carMode ? "sí" : "no") + " · v7" + (i.heard ? " · «" + i.heard + "»" : "")
    }, 300)
  }
  function buildMenu() {
    const lines = repertoire.lines
    const items = []
    for (const [key, label, color] of [["white", T.whiteRep, "w"], ["black", T.blackRep, "b"], ["both", T.bothRep, null]]) {
      const set = lines.filter(l => color == null || l.color == color)
      const s = setSummary(set, progress)
      items.push({ key, label, detail : T.setDetail(s) })
    }
    const all = setSummary(lines, progress)
    items.push({ key : "mistakes", label : T.reviewMistakes, detail : T.mistakesDetail(all.mistakes) })
    items.push({ key : "order", label : options.order == "random" ? T.orderRandom : T.orderSequence, detail : T.orderDetail })
    items.push({ key : "car", label : T.carMode(isCarMode()), detail : T.carModeDetail })
    items.push({ key : "mic", label : T.micCheck(micCheck.value), detail : T.micCheckDetail })
    menuItems.value = items
    hasCustom.value = repertoire.custom
    repertoireSourceText.value = repertoire.custom ? T.loaded(repertoire.name, lines.length) : T.noRepertoire
  }
  buildMenu()

  // ---- training state

  var currentSet = []            // lines being trained
  var currentSetKey = "both"
  var line = null                // current line
  var ply = 0                    // index into line.san of the next move to play
  var myColor = "w"
  var wrongTries = 0
  var lineClean = true           // no wrong move, hint or answer in this line
  var waitingForPlayer = false
  var lastSpoken = ""
  var lastSpokenAsOpponent = false
  var sessionDone = 0
  var sessionClean = 0
  var pendingTimer = null

  const chess = new Chess()
  const availableMoves = ref([])
  const INITIAL_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
  const forceFen = ref(INITIAL_FEN)
  var fenOfCurrentBoard = INITIAL_FEN
  const animateFen = ref([])
  const orientation = ref("white")
  const pieceSet = ref(getPieceSetName(1))
  const showBoard = ref(options.showBoard === true)
  const textareaMessage = ref("")

  // ---- toolbar

  const TB_MENU = [ { index : 0, label : T.tbWhite, disabled : false }, { index : 1, label : T.tbBlack, disabled : false },
                    { index : 2, label : T.tbBoth, disabled : false }, { index : 3, label : T.tbMistakes, disabled : false } ]
  const TB_TRAIN = [ { index : 0, label : T.tbHint, disabled : false }, { index : 1, label : T.tbAnswer, disabled : false },
                     { index : 2, label : T.tbSkip, disabled : false }, { index : 3, label : T.tbBoard, disabled : false },
                     { index : 4, label : T.tbStop, disabled : false } ]
  const toolbarElements = ref(TB_MENU)
  const toolbarTrigger = ref(0)

  function toolbarClick(index) {
    if (showState.value == SHOW_MENU)
      processWords(["command white", "command black", "command both", "command mistakes"][index])
    else
      processWords(["command hint", "command answer", "command skip", "command board", "command stop"][index])
  }

  function toplineClick(whatClicked) {
    switch (whatClicked) {
      case "done" :
        processWords(showState.value == SHOW_TRAIN ? "command stop" : "command done")
        break
      case "microphone" :
        setMuted(!microphoneIsMuted.value)
        break
    }
  }

  function setMuted(muted) {
    microphoneIsMuted.value = muted
    emit("mic-is-muted", muted)
    connectionStore.setMicrophoneIsMuted(muted)
  }

  // ---- speaking

  function say(text, asOpponent) {
    lastSpoken = text
    lastSpokenAsOpponent = asOpponent
    emit('string-to-speak', !asOpponent, text)
  }

  function verbal(san, fen) {
    chess.load(fen)
    const m = chess.move(san)
    return buildVerbalSan(m, fileWords)
  }

  // ---- layout

  const TEXTAREA_FONTSIZE = 18
  const styleToolbar = ref(buildStyleToolbar(availableWidthHeight()))
  const styleTopline = ref(buildStyleTopline(availableWidthHeight()))
  const styleMiddle = ref(buildStyleMiddle(availableWidthHeight()))
  const boardSize = ref(100)
  const styleBoard = ref({ position : "absolute", top : "0px", left : "0px", width : "0px", height : "0px" })
  const styleTextArea = ref({ position : "absolute", "overflow-y" : "auto", top : "0px", left : "0px",
                              width : "0px", height : "0px", "font-size" : TEXTAREA_FONTSIZE + "px",
                              "text-align" : "center", "line-height" : "1.3em", padding : "8px" })

  function updateWidthHeights() {
    const space = availableWidthHeight()
    styleToolbar.value = buildStyleToolbar(space)
    styleTopline.value = buildStyleTopline(space)
    styleMiddle.value = buildStyleMiddle(space)
    const portrait = isScreenPortraitOrientation(space)
    if (!showBoard.value) {
      styleTextArea.value.top = "0px"
      styleTextArea.value.left = space.leftRightIndent + "px"
      styleTextArea.value.width = (space.width - space.leftRightIndent * 2) + "px"
      styleTextArea.value.height = (space.height - space.topIndent - 56) + "px"
      return
    }
    if (portrait) {
      const b = calculateChessBoardRect({ width : space.width, height : space.height - TEXTAREA_FONTSIZE * 8 - space.topIndent - 56, isPortrait : true }, 1.0)
      setBoard(b.width, b.height, b.y, b.x + space.leftRightIndent)
      styleTextArea.value.top = (b.y + b.height) + "px"
      styleTextArea.value.left = space.leftRightIndent + "px"
      styleTextArea.value.width = (space.width - space.leftRightIndent * 2) + "px"
      styleTextArea.value.height = Math.max(60, space.height - space.topIndent - 56 - b.y - b.height) + "px"
    }
    else {
      const b = calculateChessBoardRect({ width : space.width - 220, height : space.height - space.topIndent - 56, isPortrait : false }, 1.0)
      setBoard(b.width, b.height, b.y, b.x + space.leftRightIndent)
      const left = b.x + space.leftRightIndent + b.width + space.leftRightIndent
      styleTextArea.value.top = "0px"
      styleTextArea.value.left = left + "px"
      styleTextArea.value.width = (space.width - left) + "px"
      styleTextArea.value.height = (space.height - space.topIndent - 56) + "px"
    }
  }
  function setBoard(w, h, top, left) {
    boardSize.value = h
    styleBoard.value = { position : "absolute", width : w + "px", height : h + "px", top : top + "px", left : left + "px" }
  }

  watch(() => windowSizeStore.getWindowSize, () => updateWidthHeights())
  onMounted(() => {
    updateWidthHeights()
    runMicCheck()
    say(repertoire.lines.length ? T.sayWelcome : T.sayWelcomeEmpty, false)
  })
  onUnmounted(() => { if (pendingTimer) clearTimeout(pendingTimer); if (micCheckTimer) clearInterval(micCheckTimer); stopCarAudio() })

  // ---- menu actions

  function menuChoice(key) {
    switch (key) {
      case "white" : case "black" : case "both" : case "mistakes" :
        startSet(key)
        break
      case "order" :
        setOrder(options.order == "random" ? "sequence" : "random")
        break
      case "mic" :
        setMicCheck(!micCheck.value)
        break
      case "car" :
        setCarMode(!isCarMode())
        buildMenu()
        say(isCarMode() ? T.carOn : T.carOff, false)
        break
    }
  }

  function setOrder(order) {
    options.order = order
    saveTrainerOptions(options)
    buildMenu()
    say(order == "random" ? T.sayRandom : T.sayInOrder, false)
  }

  function startSet(key) {
    const lines = repertoire.lines
    if (key == "mistakes") {
      currentSet = lines.filter(l => progress[l.id] && progress[l.id].lastOk === false)
      if (currentSet.length == 0) {
        say(T.sayNoMistakes, false)
        return
      }
    }
    else
      currentSet = lines.filter(l => key == "both" || l.color == (key == "white" ? "w" : "b"))
    if (currentSet.length == 0) {
      say(T.sayNoLines, false)
      return
    }
    currentSetKey = key
    sessionDone = 0
    sessionClean = 0
    showState.value = SHOW_TRAIN
    toolbarElements.value = TB_TRAIN
    toolbarTrigger.value++
    wordlist.value = wordlistTrain
    emit("word-list", wordlist.value)
    updateWidthHeights()
    // (the silent "Now Playing" sound made the car switch to music mode,
    // with no microphone and no voice, so it is no longer started)
    nextLine(null)
  }

  function backToMenu() {
    if (pendingTimer) { clearTimeout(pendingTimer); pendingTimer = null }
    waitingForPlayer = false
    stopCarAudio()
    showState.value = SHOW_MENU
    toolbarElements.value = TB_MENU
    toolbarTrigger.value++
    wordlist.value = wordlistMenu
    emit("word-list", wordlist.value)
    buildMenu()
    playTitle.value = T.title
    say(sessionDone > 0 ? T.saySession(sessionClean, sessionDone) : T.sayMenu, false)
  }

  // ---- training flow

  function nextLine(prefix) {
    const keyForOrder = currentSetKey
    if (currentSetKey == "mistakes")
      currentSet = currentSet.filter(l => !(progress[l.id] && progress[l.id].lastOk === true))
    if (currentSet.length == 0) {
      say((prefix ? prefix + " " : "") + T.sayAllReviewed, false)
      pendingTimer = setTimeout(backToMenu, 2500)
      return
    }
    const r = pickNextLine(currentSet, progress, options, keyForOrder, line ? line.id : null)
    saveTrainerOptions(options)
    startLine(r, prefix)
  }

  function startLine(l, prefix) {
    line = l
    ply = 0
    wrongTries = 0
    lineClean = true
    myColor = l.color
    orientation.value = myColor == "w" ? "white" : "black"
    setPosition(INITIAL_FEN, null)
    const colorName = T.colorName(myColor)
    playTitle.value = colorName + " " + l.num
    updateCarTitle(playTitle.value)
    // spoken: nothing about the line itself; "Next line." between lines,
    // then "Your move." with White, or White's first move with Black
    const intro = prefix ? prefix + " " : ""
    if (myColor == "w") {
      waitingForPlayer = true
      showText(T.yourMove)
      say(intro + T.yourMove, false)
    }
    else {
      // the opponent (White) starts
      const san = line.san[0]
      playOpponentMove(san, verbal(san, fenOfCurrentBoard), intro)
    }
  }

  function playOpponentMove(san, verbalMove, intro) {
    chess.load(fenOfCurrentBoard)
    const m = chess.move(san)
    const before = fenOfCurrentBoard
    ply++
    setPosition(m.after, before)
    say((intro || "") + verbalMove, true)
    if (ply >= line.san.length) {
      lineFinished()
      return
    }
    waitingForPlayer = true
    wrongTries = 0
    showText(T.yourMove)
  }

  function setPosition(fen, previousFen) {
    fenOfCurrentBoard = fen
    if (previousFen)
      animateFen.value = [previousFen, fen]
    forceFen.value = fen
    chess.load(fen)
    availableMoves.value = buildAvailableMoves(chess.moves({ verbose : true }), true)
  }

  function movesSoFarText() {
    const c = new Chess()
    const out = []
    for (let i = 0; i < ply; i++) {
      const m = c.move(line.san[i])
      out.push((i % 2 == 0 ? (i / 2 + 1) + ". " : "") + m.san)
    }
    return out.join(" ")
  }

  function showText(status) {
    textareaMessage.value = "<b>" + playTitle.value + "</b>" +
        (line && line.chapter ? "<br><small>" + escapeHtml(line.chapter) + "</small>" : "") +
        "<br><br>" + escapeHtml(movesSoFarText() || "—") + "<br><br><b>" + escapeHtml(status) + "</b>" +
        "<br><br><small>" + T.sessionShow(sessionClean, sessionDone) + "</small>"
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"]/g, c => ({ "&" : "&amp;", "<" : "&lt;", ">" : "&gt;", '"' : "&quot;" }[c]))
  }

  function playerMoved(index) {
    if (!waitingForPlayer || line == null)
      return
    const played = availableMoves.value[index]
    const expected = line.san[ply]
    if (sameMove(played.san, expected)) {
      waitingForPlayer = false
      const before = fenOfCurrentBoard
      ply++
      setPosition(played.fen, before)
      if (ply >= line.san.length) {
        lineFinished()
        return
      }
      const san = line.san[ply]
      playOpponentMove(san, verbal(san, fenOfCurrentBoard))
      return
    }
    // wrong move
    lineClean = false
    wrongTries++
    const heard = buildVerbalSan(played.chessJS, fileWords)
    if (wrongTries >= 3) {
      const v = verbal(expected, fenOfCurrentBoard)
      showText(T.moveIsShow(expected))
      say(T.no + ".\t" + T.moveIs + "\t" + v + ".\t" + T.sayIt, false)
    }
    else {
      showText(T.notThis(played.san))
      say(T.no + ",\t" + heard + ".\t" + T.tryAgain, false)
    }
  }

  function sameMove(a, b) {
    const strip = s => s.replace(/[+#!?]/g, "")
    return strip(a) == strip(b)
  }

  function lineFinished() {
    waitingForPlayer = false
    sessionDone++
    if (lineClean)
      sessionClean++
    recordResult(progress, line.id, lineClean)
    saveProgress(progress)
    showText(lineClean ? T.lineComplete : T.lineCompleteMistakes)
    pendingTimer = setTimeout(() => { pendingTimer = null; nextLine(T.nextLine) }, 1200)
  }

  // ---- commands

  function trainCommand(cmd) {
    switch (cmd) {
      case "repeat" :
        if (lastSpoken)
          say(lastSpoken, lastSpokenAsOpponent)
        break
      case "moves" : {
        const c = new Chess()
        const parts = []
        for (let i = 0; i < ply; i++) {
          const m = c.move(line.san[i])
          parts.push(buildVerbalSan(m, fileWords))
        }
        say(parts.length ? parts.join(",\t") : T.noMovesYet, false)
        break
      }
      case "hint" :
        if (!waitingForPlayer) break
        lineClean = false
        say(hintFor(line.san[ply]), false)
        break
      case "answer" :
        if (!waitingForPlayer) break
        lineClean = false
        wrongTries = 3
        showText(T.moveIsShow(line.san[ply]))
        say(T.moveIs + "\t" + verbal(line.san[ply], fenOfCurrentBoard) + ".\t" + T.sayIt, false)
        break
      case "restart" :
        if (pendingTimer) { clearTimeout(pendingTimer); pendingTimer = null }
        startLine(line, null)
        break
      case "skip" :
        if (pendingTimer) { clearTimeout(pendingTimer); pendingTimer = null }
        waitingForPlayer = false
        nextLine(T.nextLine)
        break
      case "score" :
        say(T.score(sessionClean, sessionDone), false)
        break
      case "board" :
        showBoard.value = !showBoard.value
        options.showBoard = showBoard.value
        saveTrainerOptions(options)
        updateWidthHeights()
        break
      case "stop" :
        backToMenu()
        break
      case "mute" :
        setMuted(true)
        break
      case "listen" :
        setMuted(false)
        break
    }
  }

  function hintFor(san) {
    if (san.startsWith("O-O-O")) return T.castleLong
    if (san.startsWith("O-O")) return T.castleShort
    const piece = T.pieces[san[0]] || T.pieces.P
    return T.pieceMove(piece, san.includes("x"))
  }

  // command words, with or without the word "command" first
  const TRAIN_COMMANDS = { repeat : "repeat", again : "repeat", moves : "moves", hint : "hint", answer : "answer",
                           restart : "restart", skip : "skip", next : "skip", score : "score", stop : "stop",
                           done : "stop", mute : "mute", listen : "listen", board : "board" }
  const MENU_COMMANDS = { white : "white", black : "black", both : "both", mistakes : "mistakes", mistake : "mistakes",
                          review : "mistakes", random : "random", order : "sequence", sequence : "sequence",
                          done : "done", mute : "mute", listen : "listen", score : "score" }

  function findCommand(words, table) {
    for (const w of words)
      if (table[w])
        return table[w]
    return null
  }

  function processWords(text, native) {
    if (text == null || text == "")
      return
    const words = text.toLowerCase().split(" ").filter(w => w != "")
    if (words.includes("ignore"))
      return

    if (showState.value == SHOW_MENU) {
      const cmd = findCommand(words, MENU_COMMANDS)
      switch (cmd) {
        case "white" : case "black" : case "both" : case "mistakes" :
          startSet(cmd); break
        case "random" : setOrder("random"); break
        case "sequence" : setOrder("sequence"); break
        case "done" : emit("where-next", "/"); break
        case "mute" : setMuted(true); break
        case "listen" : setMuted(false); break
      }
      return
    }

    // training: a command word wins over a move
    const cmd = findCommand(words, TRAIN_COMMANDS)
    if (cmd && !words.includes("describe")) {
      trainCommand(cmd)
      return
    }
    if (isSpanish && native) {
      const sr = parseSpanishMove(native, availableMoves.value.map((m) => m.chessJS))
      switch (sr[0]) {
        case "play" : playerMoved(sr[1]); return
        case "ambiguous" : say(T.ambiguous, false); return
        case "illegal" : say(T.illegal, false); return
      }
      // not in the nomenclature: try Verbal Chess's own words (describe …)
    }
    const r = parseGameWordsSaid(words.join(" "), true, false, availableMoves, "no")
    if (isSpanish && native && !["play", "ambiguous", "describe"].includes(r[0])) {
      say(T.notUnderstood, false)
      return
    }
    switch (r[0]) {
      case "play" :
        playerMoved(r[1])
        break
      case "ambiguous" :
        say(r[2], false)
        break
      case "describe" :
        say(processDescribe(r[1], r[2], r[3], r[4], r[5], r[6], fileWords, fenOfCurrentBoard), false)
        break
    }
  }

  function boardMove(arrayIndex) {
    playerMoved(arrayIndex)
  }

  watch(wordsSaidTrigger, () => processWords(props.wordsSaid, props.wordsSaidNative))

  // ---- PGN loading and progress reset (menu)

  function pickPgnFiles() {
    fileInput.value?.click()
  }

  async function pgnFilesChosen(event) {
    const files = Array.from(event.target.files || [])
    if (files.length == 0) return
    let lines = []
    const names = []
    for (const f of files) {
      const text = await f.text()
      lines = lines.concat(parseRepertoirePgn(text, f.name))
      names.push(f.name)
    }
    event.target.value = ""
    if (lines.length == 0) {
      say(T.noLinesInFile, false)
      return
    }
    repertoire = saveCustomRepertoire(lines, names.join(", "))
    buildMenu()
    say(T.loadedLines(lines.length), false)
  }

  function resetRepertoire() {
    clearCustomRepertoire()
    repertoire = loadRepertoire()
    buildMenu()
    say(T.removed, false)
  }

  function resetProgressClick() {
    if (!resetProgressArmed) {
      resetProgressArmed = true
      resetProgressLabel.value = T.tapAgain
      setTimeout(() => { resetProgressArmed = false; resetProgressLabel.value = T.resetProgress }, 4000)
      return
    }
    resetProgressArmed = false
    resetProgressLabel.value = T.resetProgress
    progress = {}
    saveProgress(progress)
    buildMenu()
    say(T.progressReset, false)
  }

  // test hook (development only): feed recognised text without a microphone
  if (import.meta.env.DEV)
    window.__repertoireSay = (text) => processWords(text)
</script>

<style scoped>
.mic-check {
  position: absolute;
  bottom: 0px;
  left: 0px;
  right: 0px;
  z-index: 10;
  font-size: 13px;
  padding: 4px 8px;
  background: rgba(127,127,127,0.25);
}
.rep-menu {
  height: 100%;
  overflow-y: auto;
}
</style>
