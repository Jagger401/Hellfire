// Browser engine manager: three single-threaded WebAssembly engines in Web Workers,
// driven serially by the Hybrid selector, exactly one search running at a time.
(function (root) {
  'use strict';
  const S = root.HFSelector;
  const SF_JS = 'engine/stockfish-17.1-lite-single-03e3232.js';
  const now = () => performance.now() / 1000;

  // Patricia / Scout: batch protocol
  class WasiTransport {
    constructor(wasm, files) {
      this.w = new Worker('engine/wasi-worker.js'); this.seq = 0; this.pending = new Map();
      this.w.onmessage = e => { const p = this.pending.get(e.data.id); if (!p) return; this.pending.delete(e.data.id); e.data.error ? p.rej(new Error(e.data.error)) : p.res(e.data.lines); };
      this.w.onerror = e => { for (const p of this.pending.values()) p.rej(new Error(e.message || 'worker error')); this.pending.clear(); };
      this.ready = this._post({ type: 'init', wasm, files });
    }
    _post(msg) { return new Promise((res, rej) => { const id = ++this.seq; this.pending.set(id, { res, rej }); this.w.postMessage(Object.assign({ id }, msg)); }); }
    async run(cmds) { await this.ready; return this._post({ type: 'run', cmds }); }
  }
  // Stockfish.js: line protocol
  class SfTransport {
    constructor(url) {
      this.w = new Worker(url); this.lines = []; this.wait = null;
      this.w.onmessage = e => {
        for (const l of String(e.data).split('\n')) {
          this.lines.push(l);
          if (this.wait && l.startsWith(this.wait.w)) { const w = this.wait; this.wait = null; w.res(this.lines); }
        }
      };
      this.w.onerror = e => { if (this.wait) { const w = this.wait; this.wait = null; w.rej(new Error(e.message || 'Stockfish worker error')); } };
    }
    run(cmds, w) {
      return new Promise((res, rej) => {
        this.lines = []; this.wait = w ? { w, res, rej } : null;
        for (const c of cmds) this.w.postMessage(c);
        if (!w) res([]);
      });
    }
  }

  const Engine = {
    state: 'idle', detail: {}, inferno: null, busy: null, gameKey: 1, onStatus: () => {},
    async load() {
      if (this.state === 'ready' || this.state === 'loading') return;
      this.state = 'loading'; this.onStatus();
      const mark = (k, v) => { this.detail[k] = v; this.onStatus(); };
      const sfT = new SfTransport(SF_JS);
      const sf = new S.UciEngine(sfT, 'sf');
      const pSf = sf.init().then(() => mark('Stockfish 17.1', 'ok'));
      let pat = null, scout = null;
      const pPat = (async () => { const e = new S.UciEngine(new WasiTransport('patricia.wasm'), 'pat'); await e.init(); pat = e; mark('Patricia 5.1', 'ok'); })().catch(err => mark('Patricia 5.1', 'failed: ' + err.message));
      const pScout = (async () => { const e = new S.UciEngine(new WasiTransport('scout.wasm', 'personalities.json'), 'scout'); await e.init({ Personality: 'Amanda', UseBook: 'false' }); scout = e; mark('Scout (Amanda)', 'ok'); })().catch(err => mark('Scout (Amanda)', 'failed: ' + err.message));
      try {
        await Promise.race([pSf, new Promise((_, rej) => setTimeout(() => rej(new Error('Stockfish did not start')), 60000))]);
        await Promise.all([pPat, pScout]);
        this.inferno = new S.Inferno({ sf, pat, scout });
        this.state = 'ready';
      } catch (err) { this.state = 'error'; this.error = err.message; }
      this.onStatus();
    },
    newGame() { this.gameKey++; },
    cancel() { if (this.current) this.current.done = true; },
    // hellfire.py Task: the deadline starts now, the selector gets 86% of what is left,
    // and an independent timer returns the latest legal candidate up to 125 ms early.
    async think(board, seconds, risk) {
      const t0 = now(), deadline = t0 + seconds;
      const task = { done: false }; this.cancel(); this.current = task;
      const legal = board.legalMoves();
      let latest = legal[0], finished = false;
      const prev = this.busy;
      const inf = this.inferno;
      const run = (async () => {
        if (prev) await prev;
        if (task.done) return;
        inf.reset(this.gameKey); inf.mode = 'Hybrid'; inf.risk = risk; inf.useMaia = false;
        const m = await inf.choose(board, Math.max(0.001, (deadline - now()) * 0.86), x => { if (x) latest = x; }, () => task.done);
        if (m && !task.done) { latest = m; finished = true; }
      })();
      this.busy = run.catch(() => {});
      let error = null;
      const timer = new Promise(r => setTimeout(r, Math.max(1, (seconds - Math.min(0.125, 0.13 * seconds)) * 1000)));
      await Promise.race([run.catch(e => { error = e; }), timer]);
      const cancelled = task.done; task.done = true;
      return { move: latest, cancelled, complete: finished, error, ms: Math.round((now() - t0) * 1000),
        trace: finished ? inf.trace : null, failures: inf.failures.slice() };
    },
  };
  root.HFEngine = Engine;
})(self);
