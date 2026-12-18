# HELLFIRE 0.3 • Experiment report

**Use Hybrid at RiskCeiling 250 for the first game. Keep 0.2 installed.** The new engine produced two independently verified queen investments in different openings. The earlier 0.2 still found more qualifying nonpawn offers overall and more from near-level positions. Sustained pressure improved on the first sample and regressed sharply on the second. This is a research build.

[Windows and Arena](WINDOWS.md) · [Replay 14 games](Replay.html) · [Annotated highlights](highlights.pgn) · [Architecture and public sources](RESEARCH.md) · [Reproduction](REPRODUCE.md)

## What to watch

* **Hybrid, Scandinavian as White, 20.Qxe6+!** The queen opens the file. After 20...fxe6 21.Rxe6+ Kf7 22.Ng5+ Kg8 23.Re8+! Rxe8 24.Bd5+ Re6 25.Bxe6#, both white heavy pieces have gone. Count this as one combination. The core already saw mate, so the game demonstrates tactical conversion.
* **Hybrid, Dragon as Black, 34...Qxc6!** The queen takes a rook, deflecting the b4 knight from a6. Black doubles rooks against the cornered king. After six plies Black still has a three-unit deficit. At 500,000 nodes both judges chose the offer in a roughly balanced position. Stockfish and ABSURD proposed it and it was already the anchor. The game stopped at the cap.
* **Gambler, Italian as Black, 20...Rxf3 and 24...Nxf4.** One attack sends the king from the corner to d4. The recorded game is unfinished. **Hunter, Italian as White** combines rook lifts and a late rook clearance before 40.g4 mate.
* **Scout, Slav as White.** A knight and rook combination followed by a chase to h5. The queen imbalance predates the sacrifices. Scout also made one severe nonpawn giveaway under deeper review.
* **Failure in the second Hybrid run, Italian as White, 34.Qxe4?** The two deeper searches found losses of 311 and 276 cp. It had looked attractive to the preference layer. No Maia alternative was searched at that turn. The narrow waste rule misses it because one acceptance score stopped short of its cutoff.

## Main comparisons

200 games, including **168 at 250 ms** across 14 rows and **32 at 500 ms** across four rows. Common opponent Rodent IV default, colors reversed. Most games ended at a 64-additional-ply limit. These are observed frequencies and heuristic attacks, without an Elo estimate or evidence about human performance.

| Tested engine | 250 ms pieces / moves | Per 100 | Sustained % | 500 ms pieces / moves | Per 100 | Sustained % |
| --- | --- | --- | --- | --- | --- | --- |
| 0.3 Hybrid | 4 / 351 | 1.14 | 29.06 | 2 / 256 | 0.78 | 12.11 |
| 0.2 | 7 / 368 | 1.90 | 15.76 | 1 / 256 | 0.39 | 24.22 |
| 0.2.1 | 2 / 351 | 0.57 | 19.09 | 1 / 245 | 0.41 | 21.63 |
| Patricia 5.1 | 4 / 382 | 1.05 | 17.28 | 0 / 250 | 0 | 24.80 |

ABSURD timed out in the supplementary King's Indian pair and Hybrid continued without it. Excluding that opening still leaves Hybrid behind 0.2 in sustained pressure, 15.10% versus 30.21%. The two samples use different openings and times. Their descriptive totals below include the four shared rows only. They should not be interpreted as one standardized time control. Each row played 20 games.

| Engine | Moves | Qualifying nonpawns per 100 | Minor | Rook | Queen | Multi-piece bursts | Distinct bursts | From near level, pieces | Mean loss cp |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Hybrid | 607 | 0.99 | 2 | 2 | 2 | 1 | 5 | 2 | 21.49 |
| 0.2 | 624 | 1.28 | 3 | 5 | 0 | 1 | 7 | 5 | 20.71 |
| 0.2.1 | 596 | 0.50 | 1 | 2 | 0 | 0 | 3 | 1 | 19.62 |
| Patricia | 632 | 0.63 | 2 | 2 | 0 | 0 | 4 | 1 | 24.29 |

Both tactical judges retained every nonpawn pass/fail classification at the deeper budget across the 54 primary and five additional direct events. The severe-loss classifications are less stable. No statistical significance claim follows. On the first six starts, Hybrid exceeded 0.2 on sustain in eight of twelve color pairs, with one tie. Leaving any single opening out still gave +8.33 to +17.13 percentage points in the paired average. The reversal on four additional openings is a warning about generalization.

## What did and did not work

1. **The tree modification is promising.** Under the same Amanda personality, Scout increased pressure from 7.09 to 15.02 and qualified five nonpawn sacrifices versus two. The tradeoff was 34.89 versus 28.59 mean cp loss. The extra search and evaluation changes were tested together. Scout is separately selectable in the launcher.
2. **Root preference did not reliably create investment.** The original three 0.3 modes produced no qualifying nonpawn offer directly attributable to changing the verified leader in their traced primary decisions. Earlier choices may have helped create the positions. The trace cannot establish that causally. Gambler's two pieces were part of a single attack. The additional two-branch test found only two eligible path bonuses and 0.52 qualifying pieces per 100.
3. **Raising maximum risk had little leverage.** Of 329 Hybrid decisions with traces, changing 55 to 250 changed five moves. No additional change at 400. The highest Gambler concession in the replay was 163 cp. There was no justification for indiscriminate material discounts.
4. **Maia had limited effect.** At 250 ms it never evaluated a likely alternative. At 1.25 seconds it changed two Hybrid decisions out of 48. At five seconds it again changed two. Hybrid matched 19 of 24 historical targets at five seconds either way. Eighteen of the 19 also passed the new single-judge position screen. These are rediscoveries. None of the profiles at five seconds made a qualifying pressure jump through defense in the quieter half. The model is optional.
5. **Traps are hypotheses.** Across the shared samples Hybrid produced 53 narrow-defense positions and five subsequent large swings, versus 45 and eight for 0.2. The counts do not establish that a person would find the defense difficult.
6. **Deployment differed.** The full research rows included ABSURD and reserved time for Maia. An early portable run with a child-engine error managed only one qualifying nonpawn in 384 moves. The revised executable passed repeated Wine tests. On 48 positions at five seconds it replayed 19 of 24 known moves, 18 of which also passed the judge screen. It created zero qualifying pressure jumps on 24 quieter positions. Maximum observed response was 4.308 seconds. Native Windows and Arena are still unverified. See [final release position tests](RELEASE.md).

## Next experiments in order

1. Make Scout propose a short plan with two credible defender replies and a second attacking move. Test against identical Stockfish-only candidate and verification budgets. Retain both accepted and refused lines. This targets the weak conversion of activity into offers.
2. Reserve a deeper acceptance and counterattack search whenever a major piece is exposed, even on short clocks. Compare to equal-time verification of ordinary moves. Include the failed Italian queen sacrifice as a regression.
3. Split Scout evaluation, pruning exemptions and extension into separate toggles. Measure on fresh positions with equal material, balanced starting pressure, two opponents and repeated seeds. Keep 0.2 as the reference.
4. Run full games at the actual five-second Arena setting. Then measure human choices in the narrow-defense positions, blinded to the engine identity, before paying more search time for a larger Maia model.

## Evidence index

* [First games](RESULTS.md) and [additional games](followup/RESULTS.md) include pawn, piece and major rates, timing, defensive choices, pressure, traps, results and candidate sources. [Method](METHOD.md) defines every proxy.
* [Combinations and attribution](BURSTS.md), [primary 500k review](STABILITY.md) and [additional 500k review](followup/STABILITY.md) separate repeated tactical ideas, participation and verification.
* [1.25 s policy panel](PANEL.md) and [5 s policy panel](PANEL5.md) report all 30 combinations of style, risk and human preference per time control. [Release](RELEASE.md) tests the packaged executable.
* [All 168 main games](all.pgn) and [32 supplementary games](followup/all.pgn) include the full seed lines. The viewer opens at the selected moment. Use the Start button to see the supplied moves. Scores are from the tested side.
* Source entry points are hellfire.py and inferno.py. Rodent modifications are in sources/src with a compact scout.patch. The raw, audits, matrix, matrix5, release_panel and deep directories and CSVs support reanalysis. Private Gary configurations and Vala RAMPAGE were unavailable.
