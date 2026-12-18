#!/bin/sh
# Build Patricia 5.1 as a single-threaded wasm32-wasi reactor with its three nets embedded.
set -eu
SRC=${1:?path to Patricia-5.1-source}; OUT=${2:?output wasm}
HERE=$(cd "$(dirname "$0")" && pwd)
TMP=$(mktemp -d); cp -r "$SRC"/src "$SRC"/nets "$TMP/"
python3 "$HERE/patch_patricia.py" "$TMP/src"
python3 -m ziglang c++ -target wasm32-wasi -mexec-model=reactor -std=c++23 -O3 -ffast-math -DNDEBUG -w \
  -msimd128 -mbulk-memory -mnontrapping-fptoint -msign-ext -s -include "$HERE/hf_threads.h" \
  "$TMP/src/patricia.cpp" "$HERE/compat_patricia.cpp" -o "$OUT" \
  -Wl,--export=hf_init,--export=hf_cmd,--export=hf_buf,-z,stack-size=8388608,--initial-memory=33554432,--max-memory=536870912
rm -rf "$TMP"
