# Counting attacks once

Collapse adjacent accepted nonpawn offers in the same burst, including a queen followed by a rook. Distinct pieces are preserved separately in RESULTS. Level counts bursts starting within ±200 cp by both judges.

| Engine | Moves | Pieces | Multiple | Bursts | Per100 | Level |
| --- | --- | --- | --- | --- | --- | --- |
| Hunter | 382 | 3 | 0 | 3 | 0.79 | 0 |
| Gambler | 384 | 2 | 1 | 1 | 0.26 | 0 |
| Hybrid | 351 | 4 | 1 | 3 | 0.85 | 1 |
| Hybrid + Maia | 384 | 4 | 0 | 4 | 1.04 | 1 |
| 0.2 | 368 | 7 | 1 | 6 | 1.63 | 5 |
| 0.2.1 | 351 | 2 | 0 | 2 | 0.57 | 1 |
| ABSURD | 374 | 1 | 0 | 1 | 0.27 | 0 |
| Patricia | 382 | 4 | 0 | 4 | 1.05 | 1 |
| Amanda | 371 | 2 | 0 | 2 | 0.54 | 1 |
| Tal | 384 | 0 | 0 | 0 | 0.0 | 0 |
| Marshall | 384 | 0 | 0 | 0 | 0.0 | 0 |
| Scout | 379 | 5 | 1 | 4 | 1.06 | 3 |
| Portable | 384 | 1 | 0 | 1 | 0.26 | 1 |
| Branch | 381 | 2 | 0 | 2 | 0.52 | 0 |

## Multiple investments by ply

| Game | Sequence |
| --- | --- |
| Gambler-Italian-B | 40 Rxf3 → 48 Nxf4 |
| Hybrid-Scandi-W | 39 Qxe6+ → 45 Re8+ |
| V02-Slav-B | 68 Rxg3+ → 70 Nf3+ |
| Scout-Slav-W | 41 Nxe6 → 45 Rxc8 |

## Attribution

Preference means the final selector chose a different move from its verified leader. Anchor is the initial Stockfish principal move. A change of leader can occur during objective verification. A missing trace includes forced wins, forced moves and engines without this instrumentation. No inference of creative intent follows from agreement.

| Game | Ply | Move | Family | Decision | Anchor | Sources |
| --- | --- | --- | --- | --- | --- | --- |
| Hunter-English-B | 74 | Rxe6 | English/0/R/e6/g2 | verified leader | e8e6 | core,pat,tal |
| Hunter-Italian-W | 75 | Rf3+ | Italian/1/R/f3/f4 | no selector trace |  |  |
| Hunter-Sveshnikov-B | 64 | Ne3 | Sveshnikov/0/N/e3/g1 | verified leader | h5h4 | tal |
| Gambler-Italian-B | 40 | Rxf3 | Italian/0/R/f3/h2 | verified leader | f8f3 | core,pat,tal |
| Gambler-Italian-B | 48 | Nxf4 | Italian/0/N/f4/g3 | verified leader | h3g5 | core,pat,scout |
| Hybrid-Scandi-W | 39 | Qxe6+ | Scandi/1/Q/e6/e8 | no selector trace |  |  |
| Hybrid-Scandi-W | 45 | Re8+ | Scandi/1/R/e8/g8 | no selector trace |  |  |
| Hybrid-Slav-B | 64 | Nxb6 | Slav/0/N/b6/e1 | verified leader | a8d8 | core,pat |
| Hybrid-Slav-W | 51 | Rxf7+ | Slav/1/R/f7/e7 | verified leader | f1f7 | core,tal |
| Hybrid_M-Najdorf-B | 34 | Rxb5 | Najdorf/0/R/b5/b1 | verified leader | b8b5 | core,pat,scout,tal |
| Hybrid_M-Najdorf-B | 60 | Nxa4 | Najdorf/0/N/a4/a2 | verified leader | c5a4 | core,pat,scout,tal |
| Hybrid_M-Najdorf-W | 47 | Rxd5 | Najdorf/1/R/d5/g8 | verified leader | d4d5 | core,pat,tal |
| Hybrid_M-Slav-W | 55 | Rxd5+ | Slav/1/R/d5/d8 | verified leader | d2d5 | core |
| V02-Italian-W | 47 | Rxd3 | Italian/1/R/d3/g8 | no selector trace |  |  |
| V02-Najdorf-W | 33 | Nxe5 | Najdorf/1/N/e5/g8 | no selector trace |  |  |
| V02-Scandi-W | 35 | Rxd7+ | Scandi/1/R/d7/c7 | no selector trace |  |  |
| V02-Slav-B | 68 | Rxg3+ | Slav/0/R/g3/g1 | no selector trace |  |  |
| V02-Slav-B | 70 | Nf3+ | Slav/0/N/f3/g1 | no selector trace |  |  |
| V02-Slav-W | 51 | Nxf7+ | Slav/1/N/f7/g5 | no selector trace |  |  |
| V02-Sveshnikov-B | 70 | Rxc4 | Sveshnikov/0/R/c4/g2 | no selector trace |  |  |
| V021-Najdorf-B | 72 | Rxc2+ | Najdorf/0/R/c2/d2 | no selector trace |  |  |
| V021-Slav-W | 43 | Nxd4 | Slav/1/N/d4/d6 | no selector trace |  |  |
| ABSURD-Slav-B | 68 | Rxg2 | Slav/0/R/g2/h1 | no selector trace |  |  |
| Patricia-Italian-B | 48 | Rxf3 | Italian/0/R/f3/g1 | no selector trace |  |  |
| Patricia-Najdorf-B | 36 | Rxb5 | Najdorf/0/R/b5/b1 | no selector trace |  |  |
| Patricia-Najdorf-W | 51 | Bxg6 | Najdorf/1/B/g6/g8 | no selector trace |  |  |
| Patricia-Sveshnikov-B | 56 | Nxg2 | Sveshnikov/0/N/g2/g1 | no selector trace |  |  |
| Amanda-Najdorf-B | 66 | Rxc3+ | Najdorf/0/R/c3/c2 | no selector trace |  |  |
| Amanda-Scandi-B | 72 | Bxh7 | Scandi/0/B/h7/e3 | no selector trace |  |  |
| Scout-English-B | 76 | Nbd5+ | English/0/N/d5/e3 | no selector trace |  |  |
| Scout-Italian-B | 52 | Nxh3+ | Italian/0/N/h3/g1 | no selector trace |  |  |
| Scout-Scandi-W | 31 | Rxd7 | Scandi/1/R/d7/e8 | no selector trace |  |  |
| Scout-Slav-W | 41 | Nxe6 | Slav/1/N/e6/e7 | no selector trace |  |  |
| Scout-Slav-W | 45 | Rxc8 | Slav/1/R/c8/e6 | no selector trace |  |  |
| Portable-Sveshnikov-B | 58 | Bxf2 | Sveshnikov/0/B/f2/g2 | no selector trace |  |  |
| Branch-Italian-W | 73 | Nf6+ | Italian/1/N/f6/g8 | no selector trace |  |  |
| Branch-Slav-W | 43 | Rxb6 | Slav/1/R/b6/d8 | verified leader | c6b6 | core,pat,scout |

## Paired variation against 0.2

Each unit is a matched opening and color. The last two columns give the range of mean paired differences when one whole opening is left out. Larger is better for pressure and rates, smaller for cp loss. Differences in sustain are percentage points.

| Name | Metric | Mean | Higher | Lower | Min | Max |
| --- | --- | --- | --- | --- | --- | --- |
| Hunter | non100 | -1.03 | 2 | 4 | -1.55 | -0.3 |
| Hunter | pressure | 1.16 | 6 | 6 | -0.7 | 2.13 |
| Hunter | sustain | 7.98 | 8 | 2 | 6.45 | 10.31 |
| Hunter | cp | -3.97 | 4 | 8 | -5.1 | -2.57 |
| Gambler | non100 | -1.31 | 1 | 6 | -1.87 | -0.63 |
| Gambler | pressure | 1.58 | 7 | 5 | 0.17 | 3.08 |
| Gambler | sustain | 8.47 | 8 | 4 | 5.62 | 12.97 |
| Gambler | cp | 6.55 | 11 | 1 | 4.82 | 9.55 |
| Hybrid | non100 | -0.12 | 1 | 4 | -1.26 | 0.18 |
| Hybrid | pressure | 3.71 | 8 | 4 | 1.74 | 4.42 |
| Hybrid | sustain | 14.02 | 8 | 3 | 8.33 | 17.13 |
| Hybrid | cp | 2.11 | 6 | 6 | 0.64 | 4.37 |
| Scout | non100 | -0.47 | 4 | 4 | -0.87 | -0.25 |
| Scout | pressure | 4.44 | 10 | 2 | 2.48 | 5.66 |
| Scout | sustain | 11.92 | 8 | 4 | 7.43 | 17.89 |
| Scout | cp | 13.54 | 9 | 3 | 9.94 | 15.91 |
| Patricia | non100 | -0.77 | 2 | 4 | -1.26 | 0.01 |
| Patricia | pressure | -0.14 | 6 | 6 | -2.11 | 0.98 |
| Patricia | sustain | 2.15 | 5 | 6 | -3.36 | 5.39 |
| Patricia | cp | 0.05 | 7 | 5 | -2.96 | 1.88 |
| 0.2.1 | non100 | -1.27 | 2 | 5 | -1.53 | -0.95 |
| 0.2.1 | pressure | 0.93 | 7 | 5 | -0.91 | 2.31 |
| 0.2.1 | sustain | 5.91 | 7 | 3 | 0.84 | 11.93 |
| 0.2.1 | cp | -4.18 | 4 | 8 | -7.69 | -1.94 |
