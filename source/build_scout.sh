#!/bin/sh
# Build Rodent IV 0.33 (HELLFIRE Scout sources, or unmodified upstream sources) as a single-threaded wasm32-wasi reactor.
set -eu
SRC=${1:?path to HELLFIRE sources/src}; OUT=${2:?output wasm}
HERE=$(cd "$(dirname "$0")" && pwd)
TMP=$(mktemp -d); cp -r "$SRC" "$TMP/src"
python3 "$HERE/patch_scout.py" "$TMP/src"
python3 -m ziglang c++ -target wasm32-wasi -mexec-model=reactor -std=c++14 -O3 -DNDEBUG -DNO_THREADS -DNO_MM_POPCNT -w \
  -msimd128 -mbulk-memory -mnontrapping-fptoint -msign-ext -s \
  "$TMP"/src/*.cpp "$HERE/compat_scout.cpp" -o "$OUT" \
  -Wl,--export=hf_init,--export=hf_cmd,--export=hf_buf,-z,stack-size=8388608,--initial-memory=33554432,--max-memory=268435456
rm -rf "$TMP"
