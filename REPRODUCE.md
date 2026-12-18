# Reproduce the 0.3 experiments

## Offline reports

Use Python 3.12 in a copy of the extracted source archive. Only chess 1.11.2 is needed for reports. The cached records are the exact observations. Bash commands below use the source directory as current directory.

```sh
python -m pip install chess==1.11.2
python analysis3.py
python bursts.py
python followup.py report
python verify.py report
python panel_report.py
HF_PANEL_DIR=matrix5 python -c 'from panel_report import report; report(names=["Hybrid"],suffix="5")'
python annotate.py
python viewer.py
python -m unittest test_selector test_features
```

The optional viewer test requires Playwright and Chromium. The policy test skips without HF_MAIA. Raw game JSON stores move, elapsed milliseconds and trace. The separate audits contain one row per tested turn. Panel records retain actual histories, decisions and judge variations. make_panel.py records how positions were sampled from the earlier 0.2.1 archive extracted as ../hellfire. It is unnecessary to regenerate panel.json.
## Public inputs


| Dependency | Location or steps |
|---|---|
| [Stockfish 15.1 Debian amd64](https://deb.debian.org/debian/pool/main/s/stockfish/stockfish_15.1-4_amd64.deb) | dpkg-deb -x to /tmp/s. SHA256 ee9da8f9784d87432e6071b7707f22f89955ce44616b701ca4b11334757aa2ae |
| [Stockfish 17.1 core](https://deb.debian.org/debian/pool/main/s/stockfish/stockfish_17-1_amd64.deb) | dpkg-deb -x to /tmp/sf. SHA256 05a3fc698931f7b8c5faf8cdf3e2212e2bb971ce35d468085570d6f025e57ea1 |
| [Patricia 5.1](https://github.com/Adam-Kulju/Patricia/releases/download/5.1/patricia_v3) | /tmp/patricia_v3. SHA256 29b946070d5482090b68d63b95f5bcd149e9febc58b988bea3f2282d304cfa18 |
| [Rodent IV source](https://github.com/nescitus/rodent-iv/tree/5760f4752a84172ffc20fa28f542bdf86f77dcec) | Extract under /tmp/rodent-iv-master. In sources run make DATADIR=/tmp/rodent-iv-master EXENAME=/tmp/rodent. Preserve personalities and books. |
| [ABSURD AVX2](https://github.com/ChrisWhittington/Chess-System-Tal-NNUE-2/releases/download/v2.07/CSTal-2.07-cst-absurd-AVX2.zip) | ZIP SHA256 34694e81e12023a1496d6bfab6361a3bc43d6c13e01f42660043dc065b0d2b6a. Create /tmp/absurd as an executable shell wrapper running the extracted EXE with Wine 8. |
| [Berserk 14 AVX2](https://github.com/jhonnold/berserk/releases/download/14/berserk-14-avx2.exe) | SHA256 129df854a536d72143d431d1b764ddbd7e50e2f54c28e6ac9ffb50d7a85d6462. /tmp/berserk is an executable wrapper running the EXE with Wine 10. |
| Maia | See WINDOWS.md for exact checkpoint, SHA256 and source commit. Use CPU torch 2.7.1. Linux used the repository on PYTHONPATH. |

Set execute permission on Linux binaries and wrappers. Each wrapper can be two lines, a bash shebang and `exec wine /absolute/path/to/engine.exe`. Initialize separate 64-bit Wine prefixes first. Use WINEDEBUG=-all to reduce logs. For a fresh Python environment install chess, NumPy, huggingface-hub, torch and upstream Maia-3 as described in WINDOWS.md. Only the small model was tested.

## Fresh searches

Create a private copy of the source and put the existing raw, audits, matrix, matrix5, deep and followup folders elsewhere. The drivers resume from existing files. Relative paths matter. The original Rodent command embeds the path to its data. Rebuild Scout in your extracted location before Linux use. Only the original Rodent needs external data for the build. All additional optional binary inputs should be obtained from their publishers. The Windows rebuild is documented in WINDOWS.md.

```sh
mkdir -p raw audits matrix matrix5 deep followup/raw followup/audits
bash build_scout.sh
export HF_ROD="$PWD/bin/scout" HF_ORIG=/tmp/rodent
export HF_CORE=/tmp/sf/usr/games/stockfish HF_SF=/tmp/s/usr/games/stockfish
export HF_PAT=/tmp/patricia_v3 HF_TAL=/tmp/absurd HF_MAIA=/tmp/maia.pt
export HF_CHECK=/tmp/berserk HF_SECOND=/tmp/s/usr/games/stockfish
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
# HF_PORTABLE should run the extracted Hellfire03.exe via Wine 10,
# with HF_* variables and PYTHONPATH unset in that wrapper.
export HF_PORTABLE=/tmp/win03
python starts.py
for row in Hunter Gambler Hybrid Hybrid_M V02 V021 ABSURD Patricia Amanda Tal Marshall Scout Portable Branch
do
  python games.py "$row"
  python audit3.py "$row"
done
python verify.py
for row in Hybrid V02 V021 Patricia
do
  bash followup.sh "$row"
done
python matrix.py Hybrid V02 V021 Patricia ABSURD
python matrix.py judge Hybrid V02 V021 Patricia ABSURD
bash deep_panel.sh
python smoke.py "$HF_PORTABLE"
python endurance.py "$HF_PORTABLE"
```

Then rerun the offline steps. The original workload overlapped independent streams. Wall-clock searches, timeouts, cache state and engine scheduling make exact move reproduction unlikely. The Portable baseline predates the Windows timeout and menu changes. See logs/early_uci.py.txt and logs/early_selector.py.txt for that adapter and timeout configuration. The base Hybrid and Gambler matches began before adviser quarantine was introduced. No scores or risk rules were changed by that guard. Some Windows child processes timed out during teardown after writing all records, including the five-second panel judge. The cached results were checked for completeness. The replay scripts never need a Wine process.

## Release panel and additional verification

```sh
# Rebuild the two extra reports offline from the distributed evidence
python release_report.py
(cd followup && python ../verify.py report)
# New five-second sessions and judge, if desired
RELEASE_PANEL=known python endurance.py "$HF_PORTABLE"
RELEASE_PANEL=level python endurance.py "$HF_PORTABLE"
python release_report.py judge
(cd followup && python ../verify.py)
```
