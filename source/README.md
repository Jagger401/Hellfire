# HELLFIRE Mobile — source and build notes

HELLFIRE Mobile is the HELLFIRE 0.3 Hybrid engine running entirely in the browser.
Nothing is computed off the device.

| Part | Origin | How it gets here |
| --- | --- | --- |
| Hybrid selector (`js/selector.js`) | `fire.py`, `inferno.py`, `hellfire.py` from HELLFIRE 0.3 | Line-for-line JavaScript port |
| Chess rules (`js/chess.js`) | written for this port | Generates moves in python-chess order, which the selector's tie-breaks depend on |
| Stockfish 17.1 core | [nmrugg/stockfish.js](https://github.com/nmrugg/stockfish.js) 17.1, lite single-threaded build, network `nn-9067e33176e8` | npm package `stockfish@17.1.0`, unmodified |
| Patricia 5.1 proposer | `Patricia-5.1-source/` in HELLFIRE-0.3-Source-and-Research.zip | `build_patricia.sh` |
| Scout proposer | modified Rodent IV 0.33, `sources/` in the same archive, Amanda personality | `build_scout.sh` |

Maia and ABSURD are not included. The Hunter, Gambler and Scout personalities are not exposed; the app plays Hybrid.

## Differences from the desktop build

* Stockfish uses the 7 MB "lite" network instead of the 75 MB desktop network. Search code is the same.
* Engines are single-threaded WebAssembly, so they search fewer nodes per second than native AVX2 binaries.
* The desktop adapter caps a move at five seconds. Here the limit is the slider value (1 to 30 s);
  the selector still receives 86 % of it and an independent timer still returns the latest candidate 125 ms early.
* Subprocess pipes are replaced by Web Workers. A hung advisor cannot occur; a failed one is quarantined as before.
* Syzygy probing in Patricia is stubbed out (no tablebases on the phone).

## Rebuilding the two proposer engines

Requires Python 3 and Zig (`pip install ziglang`, 0.17 used). No Emscripten.

```sh
unzip HELLFIRE-0.3-Source-and-Research.zip
sh build_patricia.sh HELLFIRE-0.3-Source-and-Research/Patricia-5.1-source ../engine/patricia.wasm
sh build_scout.sh    HELLFIRE-0.3-Source-and-Research/sources/src        ../engine/scout.wasm
```

The patch scripts only replace process I/O (one UCI command per call instead of a blocking stdin loop),
embed the Patricia nets with `#embed`, and add a WebAssembly SIMD path for Patricia's output layer.
Search and evaluation are untouched: at fixed depth the WebAssembly Patricia reproduces the native
build's node count, score and PV exactly, and the WebAssembly Scout reproduces a native Clang build exactly.

## Tests

* `tests/gen_vectors.py` runs the original Python selector over 648 positions; `tests/test_port.js` requires the
  JavaScript port to reproduce every feature, candidate, profile, allowance and preference value exactly,
  replays the 2,520 frozen policy decisions from the desktop experiments, and runs perft.
* `tests/panel.js` plays the 48-position release panel; `tests/compare_panel.py` compares with `release_panel.csv`.
* `tests/browser2.py` drives the app in a mobile browser profile: legality, time limits, mate, sacrifice selection,
  undo, PGN, autosave and a fully offline reload.

## Licences

HELLFIRE, Stockfish and Rodent IV are GPLv3 (`../licenses/GPL-3.0.txt`). Patricia is MIT
(`../licenses/Patricia-LICENSE.txt`). This port is distributed under GPLv3.

## Gary Rod (added in 1.2.0)

`engine/rodent.wasm` is unmodified Rodent IV 0.33 from [nescitus/rodent-iv](https://github.com/nescitus/rodent-iv)
(commit 5760f47), built with the same `build_scout.sh` and `patch_scout.py` (process I/O only), with the upstream
`books/rodent.bin` and `books/guide.bin`. At fixed depth it reproduces a native build's node count, score and PV exactly.
The Kama2 personality is not part of Rodent IV. Since 1.2.1 the owner's file is bundled as `engine/kama2.txt` (a replacement can be imported
in Settings); it is loaded with `setoption name PersonalityFile value kama2.txt`. Without it Gary Rod does not play.
Only the selected opponent's engines are loaded; switching terminates the other's Web Workers.
