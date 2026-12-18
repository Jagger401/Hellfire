# HELLFIRE 0.3 for Arena 3.5.1

## Portable installation

1. Extract the entire Windows archive into a **new** directory such as `C:\Chess\Hellfire03`. Keep the DLLs, scripts, personalities, scout.exe, patricia_v3.exe and stockfish folder together. Leave older engine directories and Arena entries in place. No global Python installation or elevation is intended.
2. In Arena choose **Engines → Install New Engine** and select **Hellfire03.exe** as UCI. Use a distinct Arena name. Wait for readyok before play. Choose fixed time **5 seconds per move**. Turn off the GUI book and pondering.
3. In engine configuration start with **Personality = Hybrid** and **RiskCeiling = 250**. For a tighter cap try 55. The number limits relative search-score loss among verified finalists where evidence permits. A wrong evaluation can still lose material. Higher settings do not guarantee more sacrifices.
4. Try **Scout** for the strongest emphasis on classical attack inside the tree. This runs the modified Rodent directly, under Amanda and with book off. It bypasses the external safety screen and ignores RiskCeiling and Maia. **Hunter** values restricted flights and sustained contact. **Gambler** values developing activity while material stays invested.
5. Optional ABSURD proposer. Download [CSTal 2.07 ABSURD AVX2](https://github.com/ChrisWhittington/Chess-System-Tal-NNUE-2/releases/download/v2.07/CSTal-2.07-cst-absurd-AVX2.zip) from the publisher and put **CSTal-2.07-cst-absurd-AVX2.exe** alongside Hellfire03.exe, then restart. Tested SHA-256 eae83ed070248e45b17ab2946715adc1d9b02cfbe1a4bdcc82c5742f8247ca12. Its proprietary executable is omitted.

The unsigned x64 cross-build targets AVX2 and x86-64-v3 on a machine such as the i5-10400F. It runs without a GPU. It ships with Stockfish 17.1, Patricia 5.1, Scout and Python 3.12.10. It omits Maia and ABSURD, so it can choose differently from the full experimental rows. For the portable build, start Arena without HF_* overrides from earlier installations. The optional model requires a normal Python environment. Windows, Arena and CUDA were not tested natively. Wine 10 on Linux was used for emulation.

For regular UCI go commands, the five-second cap starts when the adapter handles go, including waiting for a previous worker. An independent timer aims to return the latest legal candidate up to 125 ms early. The usual selector budget is 86% of remaining time, 81% for direct Scout. A cold start or badly delayed worker can cause an emergency first legal move. OS scheduling can still cause overruns. Initialization and GUI time are separate. Analysis with go infinite waits for stop per UCI, with bounded internal search. No ponder, searchmoves, depth or node-control implementation. Reduced mode is reported by an info string if an adviser is quarantined. Restart the engine to retry it. On Windows the adapter bounds shutdown separately after quit.

## Rebuilding

Use the **source archive** in a clean, writable directory. With Python 3.12 and network access, run

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install ziglang==0.13.0
.\.venv\Scripts\python.exe build_windows.py
```

This creates a new HELLFIRE-0.3-Windows-AVX2 subdirectory and refuses to overwrite it. The script checks the three binary downloads against SHA-256, installs chess 1.11.2 into the output and compiles both the launcher and modified C++ engine. The distributed package was staged from already downloaded dependencies and cross-compiled with Zig 0.13.0 on Linux. The script reconstructs runtime contents, without guaranteeing byte-identical outputs. For a launcher-only test, from the extracted folder run Hellfire03.exe in a console, type uci, isready, position startpos, go movetime 5000 and quit on separate lines, waiting for each response.

## Optional full source setup

From the same source directory after rebuilding, use the commands below. Leave HF_MAIA unset when using the embedded runtime.

```powershell
$python = (Resolve-Path .\.venv\Scripts\python.exe).Path
& $python -m pip install torch==2.7.1 --index-url https://download.pytorch.org/whl/cpu
& $python -m pip install chess==1.11.2 "https://github.com/CSSLab/maia3/archive/1e13597c42d4858b7cfd7cfdae01e297263364b2.zip"
Invoke-WebRequest "https://huggingface.co/UofTCSSLab/Maia3-5M/resolve/b6559de2398d7140b985f28fd2c19fb5e47ddabe/maia3-5m.pt" -OutFile maia.pt
if ((Get-FileHash maia.pt).Hash -ne 'ba14208b2992d85502f5fb501934abf6aaaeb355e9f3fdf90e326911f562524f') { throw "Unexpected Maia checkpoint" }
$env:HF_CORE = (Resolve-Path .\HELLFIRE-0.3-Windows-AVX2\stockfish\stockfish-windows-x86-64-avx2.exe).Path
$env:HF_PAT = (Resolve-Path .\HELLFIRE-0.3-Windows-AVX2\patricia_v3.exe).Path
$env:HF_MAIA = (Resolve-Path .\maia.pt).Path
$env:HF_ROD = (Resolve-Path .\HELLFIRE-0.3-Windows-AVX2\scout.exe).Path
& $python -m pip install --no-deps .
& $python hellfire.py
```

Use the full source entry .venv\Scripts\hellfire03-uci.exe from an Arena launched with those variables set. Enable **UseMaia** in UCI settings. HF_TAL can also specify an absolute ABSURD path. This setup is untested on Windows. Maia runs on CPU at rating 1700. When the model is loaded but UseMaia is off, its predictions may be computed for controlled comparisons without affecting the preference term. Unset HF_MAIA to reallocate that time.

## Source and licenses

HELLFIRE is provided under GPLv3, see COPYING. Scout includes the original Rodent copyright headers and LICENSE. Embedded Python has LICENSE.txt, python-chess has chess-LICENSE.txt, Patricia has Patricia-LICENSE.txt, [Patricia source](https://github.com/Adam-Kulju/Patricia/tree/5.1) and Stockfish carries its original source, network script, AUTHORS and Copying.txt. Optional components retain their publishers' terms.

## Recorded checks on this build

The release smoke test in Wine 10 exercised all four personalities, a 5,000 ms request (4.036 s), a 9,000 ms request capped internally (4.007 s), FEN, stop and quit. The repeated test completed 96 legal responses over 48 full histories and exited with status zero. One 250 ms request took 253.01 ms. The maximum at 1,250 ms was 1,135.90 ms. The previous build had stalled at shutdown after a child timeout. A longer Windows adviser timeout and bounded shutdown were then added. See the attached logs. This is limited emulation evidence.
