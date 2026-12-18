`verify_kama.py` proves each Kama2 line reaches Rodent IV with its exact value. It needs a test-only
Rodent build with one extra UCI command, `hfdump`, which prints `Par.values[]` and `Par.keep[]`
(added to `uci.cpp` for the test only; the shipped `rodent.wasm` is unmodified). For each line it loads
Kama2 and a copy with only that value changed by +7: exactly one parameter must move, and it must hold
Kama2's value in the unaltered load. Result on 1.3.0: 45 of 45 confirmed.
