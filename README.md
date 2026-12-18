# HELLFIRE Duo 0.3

[Windows build instructions](WINDOWS.md) · [Installation](WINDOWS.md) · [Benchmarks](EXPERIMENTS.md) · [Annotated games](highlights.pgn)

Extract the whole ZIP on Windows and add Hellfire03.exe as a UCI engine in Arena. Select Hybrid for verified attacking moves or Scout for a more speculative, modified Rodent IV search. Hunter and Gambler are also available.

This experimental build was tested under Wine 10. Native Windows and Arena compatibility remain unverified. Maia and ABSURD are optional and distributed separately by their publishers.

See [research](RESEARCH.md) for design and attribution and [reproduction instructions](REPRODUCE.md) for the full evidence archive including original logs. HELLFIRE is licensed under GPLv3. Bundled dependencies retain their own licenses.

[Download the full source, build scripts, evaluation data and game archives](https://github.com/Jagger401/Hellfire/raw/refs/heads/main/HELLFIRE-0.3-Source-and-Research.zip). Extract this archive to follow the build and reproduction instructions.

## Windows download

[Download the Windows ZIP from Releases](https://github.com/Jagger401/Hellfire/releases/latest) or use the following offline option. Download the repository using **Code → Download ZIP**. Extract it, then run this command in Windows Command Prompt from the extracted folder.

```bat
copy /b Duo.part?? HELLFIRE-0.3-Windows-AVX2.zip
```

Check the SHA-256 against SHA256SUMS before extracting.

## Claude Hellfire 1.0 (separate engine)

A different, standalone engine lives in [`claude-hellfire/`](claude-hellfire/). It's a fork of Patricia 5.1 with a hand-written king-hunt evaluation, compensation gating for sacrifices and sacrifice-friendly search. It shows up in Arena as "Claude Hellfire 1.0".

- Windows exe (AVX2): [`claude-hellfire/Claude_Hellfire.exe`](claude-hellfire/Claude_Hellfire.exe)
- Setup, settings, benchmarks and weaknesses: [`claude-hellfire/CLAUDE_HELLFIRE.md`](claude-hellfire/CLAUDE_HELLFIRE.md)
- Annotated games: [`claude-hellfire/benchmark/Claude_Hellfire_games_annotated.pgn`](claude-hellfire/benchmark/Claude_Hellfire_games_annotated.pgn)

The exe was cross-compiled on Linux and has not been tested on Windows yet. GPLv3, inherited from Patricia (Adam Kulju).
