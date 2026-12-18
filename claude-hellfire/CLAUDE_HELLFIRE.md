# Claude Hellfire 1.0 — experimental attacking engine (Patricia 5.1 fork)

**Status: experimental prototype, from one ~30-minute research session. Not validated on your PC yet.**

## What it is
Claude Hellfire is a fork of Patricia 5.1 (Adam Kulju, GPL-3). Patricia is open-source and already the highest-EAS engine on Stefan Pohl's aggression list. I added a hand-written attacking layer on top of its NNUE:

1. **King-hunt evaluation** (`src/hellfire.h`). It scores:
   - weighted hits on the enemy king zone, with the zone extended one rank toward the attacker
   - a non-linear bonus for coordination, so a lone attacker counts for almost nothing
   - fewer safe flight squares for the enemy king
   - holes in the enemy pawn shield
   - open files near the king, multiplied by how many heavy pieces you have
   - a king dragged off its home ranks while queens are still on
   - a big cut when your queen is gone
   - a fade-out as material comes off

   The term is **asymmetric**. Your attack counts 100%; the opponent's attack against you counts only 40%.
2. **Compensation gating.** Being down material earns a bonus only when the attack is real (2+ attackers in the zone). If there's no attack behind the deficit, it's penalised. The goal is sacrifices, not giveaways.
3. **Sacrifice-friendly search.** For the engine's own moves that land in the enemy king zone or aim at it: late-move reduction is 1 ply less, and the SEE pruning threshold is 3× looser. So speculative sacrifices near the king get searched instead of pruned.
4. **Danger root selector** (OFF by default, see results). It searches 4 lines and picks the scariest move within 45cp of the best one, or within 110cp if it's a sacrifice backed by a real attack.

ABSURD's source is private, so it couldn't be used as a base. Patricia was the strongest open-source aggressive base available.

## Arena 3.5.1 installation
1. Copy the `Claude_Hellfire` folder somewhere new, e.g. `C:\Engines\Claude_Hellfire\`. Nothing existing gets overwritten.
2. In Arena, go to Engines → Install New Engine, pick `Claude_Hellfire.exe`, and choose type **UCI**.
3. Under Engines → Manage → Claude Hellfire → UCI tab, set:
   - Hash = 256
   - Threads = 10 (leave 2 threads free for Maia or the GUI)
   - Move_Overhead = 100
4. Set the time control so moves are ≤5 s, e.g. Arena "Tournament" or "Fixed time per move" = 4.5 s.

The build targets AVX2 (x86-64-v3), which matches the i5-10400F. The NNUE nets are embedded, so you don't need any extra files.

## Recommended configuration (style knobs)
| Option | Default | Range | Meaning |
|---|---|---|---|
| HF_KingHunt | 100 | 0–300 | Weight of the king-hunt term. Try 150 for wilder play. |
| HF_TheirAttack | 40 | 0–150 | How much it respects your attack. Lower = more reckless. |
| HF_Compensation | 100 | 0–300 | Material-for-attack credit. |
| HF_SacSearch | 1 | 0/1 | Sacrifice-friendly pruning and LMR. |
| HF_Selector | 0 | 0/1 | Danger root selector. Turn it ON only at ≥3 s/move. |
| HF_SelectorMargin / HF_SacMargin | 45 / 110 | cp | Selector risk budget. |

Maia: Claude Hellfire doesn't call Maia. Your existing Maia 79M CUDA setup is untouched.

## Benchmark (measured, small sample — treat as indicative only)
**Setup:**
- 12 games per variant: 6 sharp openings, both colours
- Opponent: Stockfish 16 at full strength, 0.12 s/move
- Every move of the tested engine verified by Stockfish at depth 9
- "Sacrifice" means a net material drop of 2 or more pawn-units that lasts 4 plies, made from a position that was not already lost (SF ≥ −1.50)
- "Meaningful" means SF eval after the sacrifice is ≥ −1.50 and it cost ≤1.20

| Variant | Score | Meaningful sacs /100 | Pointless sacs /100 | Checks /100 | Avg king-zone attackers | Moves with ≥3 attackers | Enemy king displacement | Avg CPL | Blunders /100 |
|---|---|---|---|---|---|---|---|---|---|
| Patricia 5.1 (stock) | 12.5% | 0.53 | 0.00 | 6.6 | 0.73 | 2.4% | 0.81 | 26.0 | 1.32 |
| **Claude Hellfire eval layer (shipped)** | **29.2%** | 0.44 | 0.30 | 8.6 | **0.76** | **2.8%** | **1.31** | 33.5 | 1.92 |
| Claude Hellfire + selector | 12.5% | 0.49 | 0.00 | 9.0 | 0.61 | 0.8% | 1.10 | 39.8 | 2.14 |
| Selector only | 16.7% | 0.16 | 0.16 | 5.3 | 0.48 | 0.5% | 0.97 | 37.5 | 1.57 |

**Interpretation:**
- **Eval layer:** the enemy king ended up about 60% further from home on average (1.31 vs 0.81). It also gave slightly more checks and slightly more zone pressure. This cost about 7 cp per move in accuracy. The 29% score is almost certainly noise at n=12.
- **Root selector: it failed at this time control.** Running 4 lines at 0.12 s makes the search too shallow, so it made the engine *less* dangerous and less accurate. That's why it ships OFF. It might work at 5 s/move, but that's **untested**.
- **Sacrifices:** none of the variants made many meaningful sacrifices against full-strength Stockfish (≈0.5 per 100 moves). Every difference between them is within noise.
- **Not measured:** comparisons with ABSURD, Gary, Gary Unorthodox, Kama2, Vala RAMPAGE/KAMIKAZE, OpenTal and Rodent Amanda. Those engines are on your PC, and the desktop app wasn't open, so I couldn't reach them. Trap creation and trap success were not measured either.

## Ranked improvements (by measured effect)
1. King-hunt eval and compensation gating: the only change with a positive signal.
2. Sacrifice-friendly LMR/SEE: bundled with item 1, not measured separately.
3. Danger root selector: negative at fast time controls, so it's disabled.

## Remaining weaknesses
- About 25% lower speed (1.5M vs 2.0M nps) because the king-attack scan runs at every eval.
- The asymmetric eval (40% respect for the opponent's attack) makes it vulnerable to counter-attacks.
- The sample size is far too small to claim anything with confidence.
- The Windows exe was cross-compiled and has **not been run on Windows yet**.
- The weights are hand-chosen and untuned.

## Recommended next steps
1. Run a gauntlet on your PC against ABSURD, Vala RAMPAGE and Gary Unorthodox at 5 s/move, 50+ games each, using `benchmark/metrics.py`.
2. Test HF_Selector=1 at 5 s/move.
3. Make the king-attack calculation incremental, or cache it in the pawn hash, to recover speed.
4. Tune HF_KingHunt and HF_TheirAttack with SPSA, using an objective that combines EAS score with an Elo floor.
5. Use Maia as a human-reply predictor in the selector to make traps.

## Files (in this folder)
- `Claude_Hellfire.exe` — Windows build (AVX2); checksum in `SHA256SUMS`
- `engine/` — full source including the NNUE nets. `src/hellfire.h` is the attacking layer. Build with `make build`, or with mingw: `x86_64-w64-mingw32-g++-posix src/patricia.cpp src/fathom/src/tbprobe.c -O3 -march=x86-64-v3 -std=c++20 -ffast-math -static -pthread -o Claude_Hellfire.exe`
- `benchmark/` — match runner, metrics script, raw PGNs and JSON, and `Claude_Hellfire_games_annotated.pgn`

License: GPL-3.0 (inherited from Patricia).
