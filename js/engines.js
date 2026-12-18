// Browser engine manager: three single-threaded WebAssembly engines in Web Workers,
// driven serially by the Hybrid selector, exactly one search running at a time.
(function (root) {
  'use strict';
  const S = root.HFSelector;
  const SF_JS = 'engine/stockfish-17.1-lite-single-03e3232.js';
  const now = () => performance.now() / 1000;

  // Patricia / Scout: batch protocol
  class WasiTransport {
    constructor(wasm, files, extra) {
      this.w = new Worker('engine/wasi-worker.js'); this.seq = 0; this.pending = new Map();
      this.w.onmessage = e => { const p = this.pending.get(e.data.id); if (!p) return; this.pending.delete(e.data.id); if (e.data.error) p.rej(new Error(e.data.error)); else { const l = e.data.lines; l.goMs = e.data.goMs; p.res(l); } };
      this.w.onerror = e => { for (const p of this.pending.values()) p.rej(new Error(e.message || 'worker error')); this.pending.clear(); };
      this.ready = this._post(Object.assign({ type: 'init', wasm, files }, extra || {}));
    }
    _post(msg) { return new Promise((res, rej) => { const id = ++this.seq; this.pending.set(id, { res, rej }); this.w.postMessage(Object.assign({ id }, msg)); }); }
    async run(cmds) { await this.ready; return this._post({ type: 'run', cmds }); }
    close() { this.w.terminate(); }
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
    close() { this.w.terminate(); }
  }

  // Opponents. Only the selected one is loaded; switching terminates the other's workers.
  const OPPONENTS = {
    blaze: { name: 'Blaze Hellfire', engine: 'HELLFIRE 0.3 Hybrid', parts: ['Stockfish 17.1', 'Patricia 5.1', 'Scout (Amanda)'] },
    gary: { name: 'Gary Rod', engine: 'Rodent IV 0.33, Kama2', parts: ['Rodent IV 0.33', 'Kama2 personality'] },
  };
  const KAMA_FILE = 'kama2.txt';

  const Engine = {
    OPPONENTS, garyBook: false, state: 'idle', kind: null, detail: {}, inferno: null, rodent: null, busy: null, gameKey: 1, loadSeq: 0, transports: [], onStatus: () => {},
    unload() {
      this.cancel();
      for (const t of this.transports) { try { t.close(); } catch (e) { /* already gone */ } }
      this.transports = []; this.inferno = null; this.rodent = null; this.busy = null; this.detail = {}; this.state = 'idle'; this.kind = null;
    },
    // kind: 'blaze' | 'gary'; kama: text of the Kama2 personality file (required for gary)
    async load(kind, kama) {
      if (this.kind === kind && (this.state === 'ready' || this.state === 'loading') && (kind !== 'gary' || this.kama === kama)) return;
      this.unload();
      const seq = ++this.loadSeq;
      this.kind = kind; this.kama = kama; this.state = 'loading'; this.error = null; this.onStatus();
      const mark = (k, v) => { if (seq === this.loadSeq) { this.detail[k] = v; this.onStatus(); } };
      const finish = (state, err) => { if (seq === this.loadSeq) { this.state = state; this.error = err || null; this.onStatus(); } };
      if (kind === 'gary') return this._loadGary(kama, mark, finish, seq);
      const sfT = new SfTransport(SF_JS); this.transports.push(sfT);
      const sf = new S.UciEngine(sfT, 'sf');
      const pSf = sf.init().then(() => mark('Stockfish 17.1', 'ok'));
      let pat = null, scout = null;
      const patT = new WasiTransport('patricia.wasm'), scoutT = new WasiTransport('scout.wasm', 'personalities.json');
      this.transports.push(patT, scoutT);
      const pPat = (async () => { const e = new S.UciEngine(patT, 'pat'); await e.init(); pat = e; mark('Patricia 5.1', 'ok'); })().catch(err => mark('Patricia 5.1', 'failed: ' + err.message));
      const pScout = (async () => { const e = new S.UciEngine(scoutT, 'scout'); await e.init({ Personality: 'Amanda', UseBook: 'false' }); scout = e; mark('Scout (Amanda)', 'ok'); })().catch(err => mark('Scout (Amanda)', 'failed: ' + err.message));
      try {
        await Promise.race([pSf, new Promise((_, rej) => setTimeout(() => rej(new Error('Stockfish did not start')), 60000))]);
        await Promise.all([pPat, pScout]);
        if (seq !== this.loadSeq) return;
        this.inferno = new S.Inferno({ sf, pat, scout });
        finish('ready');
      } catch (err) { finish('error', err.message); }
    },
    // Unmodified Rodent IV with the user's Kama2 personality file, loaded the way the desktop
    // engine loads it: "setoption name PersonalityFile value kama2.txt" from personalities/.
    async _loadGary(kama, mark, finish, seq) {
      if (!kama || !kama.trim()) { mark('Kama2 personality', 'not imported'); finish('error', 'Gary Rod needs the Kama2 personality file. Import it in Settings.'); return; }
      try {
        const text = {}; text['personalities/' + KAMA_FILE] = kama;
        const t = new WasiTransport('rodent.wasm', 'personalities.json', { text, bin: { 'books/rodent.bin': 'books/rodent.bin', 'books/guide.bin': 'books/guide.bin' } });
        this.transports.push(t);
        const e = new S.UciEngine(t, 'rodent');
        await e.init();
        mark('Rodent IV 0.33', 'ok');
        // Verbose makes Rodent confirm the file it read; count the options it applied ourselves.
        const out = await t.run(['setoption name Verbose value true', 'setoption name PersonalityFile value ' + KAMA_FILE, 'setoption name Verbose value false', 'isready']);
        const okLine = out.find(l => l.includes("reading personality '" + KAMA_FILE + "'"));
        if (!okLine || !okLine.includes('(success)')) throw new Error('Rodent could not read the Kama2 file');
        const opts = kama.split(/\r?\n/).filter(l => /^\s*setoption\s+name\s+/i.test(l)).length;
        if (!opts) throw new Error('the Kama2 file contains no "setoption name ..." lines');
        if (seq !== this.loadSeq) return;
        const missing = out.filter(l => l.includes('reading book file') && l.includes('(failure)')).map(l => (/'([^']+)'/.exec(l) || [])[1]).filter(Boolean);
        this.personality = { file: KAMA_FILE, options: opts, confirm: okLine.replace(/^info string /, ''), missingBooks: missing };
        mark('Kama2 personality', 'ok');
        this.rodent = e; finish('ready');
      } catch (err) { mark('Kama2 personality', 'failed'); finish('error', 'Gary Rod failed to load: ' + err.message); }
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
      if (this.kind === 'gary') return this._thinkGary(board, seconds, task, prev, t0);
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
  // Gary Rod: one plain "go movetime" on Rodent, as a GUI would send it.
  Engine._thinkGary = async function (board, seconds, task, prev, t0) {
    const e = this.rodent, legal = board.legalMoves();
    let move = legal[0], score = null, book = false, error = null, complete = false, searchMs = null, depth = null, searched = false;
    const run = (async () => {
      if (prev) await prev;
      if (task.done) return;
      e.gameKey = this.gameKey;
      const cmds = [];
      if (e.first || e.game !== e.gameKey) { e.first = false; e.game = e.gameKey; cmds.push('ucinewgame', 'isready'); }
      // Opening book off by default: Kama2's evaluation chooses every move from move one.
      cmds.push('setoption name UseBook value ' + (this.garyBook ? 'true' : 'false'));
      cmds.push(board.positionCommand(), 'go movetime ' + Math.max(50, Math.round(seconds * 1000 - 60)));
      const out = await e.t.run(cmds, 'bestmove');
      for (const l of out) {
        const m = / score (cp|mate) (-?\d+)/.exec(l);
        const tm = / time (\d+)/.exec(l), dp = /^info depth (\d+)/.exec(l);
        if (l.startsWith('info ') && tm) searched = true;  // a book move prints one info line with no time field
        if (l.startsWith('info ') && dp && m) depth = +dp[1];
        if (l.startsWith('info ') && m) score = m[1] === 'cp' ? +m[2] : (+m[2] > 0 ? 30000 - +m[2] : -30000 - +m[2]);
        if (l.startsWith('bestmove')) { const mvv = root.HFChess.parseUci((l.split(/\s+/)[1] || '').trim()); if (mvv && legal.includes(mvv)) { move = mvv; complete = true; } }
      }
      book = complete && !searched;
      searchMs = book || out.goMs == null ? null : Math.round(out.goMs);
    })();
    this.busy = run.catch(() => {});
    try { await run; } catch (err) { error = err; }
    const cancelled = task.done; task.done = true;
    return { move, cancelled, complete, error, ms: Math.round((now() - t0) * 1000), trace: null, plain: { score, book, searchMs, depth }, failures: [] };
  };
  root.HFEngine = Engine;
})(self);
