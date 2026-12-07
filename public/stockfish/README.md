# Stockfish (in-browser engine)

`stockfish-19-lite-single.js` and `stockfish-19-lite-single.wasm` are
Stockfish.js 19.0.1 by Nathan Rugg (https://github.com/nmrugg/stockfish.js),
a WebAssembly build of Stockfish (https://github.com/official-stockfish/Stockfish).
They are unmodified copies from the `stockfish` npm package, "lite,
single-threaded" flavor: about 1.8 MB, and it needs no special server headers.

Stockfish is free software under the GNU General Public License version 3;
see COPYING.txt. Its source code is at the two links above.

Verbal Chess runs it as a separate Web Worker (src/composables/stockfishEngine.js)
and talks to it only through UCI text messages.

To update: `npm pack stockfish`, then copy `bin/stockfish-*-lite-single.js`
and `.wasm` here and change the file name in stockfishEngine.js.
