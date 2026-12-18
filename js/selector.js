// HELLFIRE 0.3 Hybrid selector — JavaScript port of fire.py and inferno.py.
// Function names, constants and control flow follow the Python source line for line
// so that the two can be diffed. Engines are reached through async UCI adapters
// instead of python-chess subprocess transports.
(function (root) {
  'use strict';
  const C = root.HFChess || require('./chess.js');
  const { WHITE, PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING, VAL, KING_T, fileOf, rankOf, typeOf, colorOf, dist, uci, parseUci, mFrom, mTo } = C;
  const MODES = ['Hunter', 'Gambler', 'Hybrid'];
  const LIMITS = [55, 100, 150, 250, 400];

  // ---- numeric helpers that reproduce CPython semantics --------------------------
  // round(x, 2): correctly rounded on the exact binary value, ties to even.
  function round2(x) {
    if (!isFinite(x)) return x;
    const y = x * 100;
    if (Math.abs(y) < 2 ** 50 && Number.isInteger(x * 8) && Math.abs(y - Math.trunc(y)) === 0.5) {
      const lo = Math.floor(y); return (lo % 2 === 0 ? lo : lo + 1) / 100;
    }
    return Number(x.toFixed(2));
  }
  // statistics.mean: exact rational sum, one correctly rounded division.
  const f64 = new Float64Array(1), u64 = new BigUint64Array(f64.buffer);
  function exactParts(x) { // x = num * 2^-1074
    f64[0] = x; const bits = u64[0];
    const neg = bits >> 63n, e = Number((bits >> 52n) & 0x7ffn), frac = bits & 0xfffffffffffffn;
    const num = e === 0 ? frac : (frac | (1n << 52n)) << BigInt(e - 1);
    return neg ? -num : num;
  }
  function ratioToNumber(num, den) { // num/den * 2^-1074, den > 0
    if (num === 0n) return 0;
    const neg = num < 0n; if (neg) num = -num;
    const bl = v => v.toString(2).length;
    let shift = 55 - (bl(num) - bl(den)); if (shift < 0) shift = 0;
    let q = (num << BigInt(shift)) / den; const rem = (num << BigInt(shift)) % den;
    let extra = bl(q) - 54; if (extra < 0) extra = 0; // keep 54 bits: 53 + round bit
    let sticky = rem !== 0n;
    if (extra > 0) { if (q & ((1n << BigInt(extra)) - 1n)) sticky = true; q >>= BigInt(extra); }
    const exp = -1074 - shift + extra; // value = q * 2^exp, q has <= 54 bits
    let m = q >> 1n; const half = q & 1n;
    if (half && (sticky || (m & 1n))) m += 1n;
    const v = Number(m) * Math.pow(2, exp + 1);
    return neg ? -v : v;
  }
  function mean(xs) {
    if (xs.every(Number.isInteger)) { let s = 0; for (const x of xs) s += x; return s / xs.length; }
    let s = 0n; for (const x of xs) s += exactParts(x);
    return ratioToNumber(s, BigInt(xs.length));
  }

  // ---- fire.py -------------------------------------------------------------------
  function material(b, s) { return b.material(s); }

  // Attacked ring squares, available flights, attackers and preparation.
  function features(b, s) {
    const q = b.sq, o = 1 - s;
    const k = b.king(o), ring = KING_T[k];
    let attacks = 0, flights = 0; const men = new Set();
    for (const sq of ring) {
      const a = b.attackers(s, sq, k);
      if (a.length) { attacks++; for (const x of a) if (typeOf(q[x]) !== KING) men.add(x); }
      else if (!(q[sq] && colorOf(q[sq]) === o)) flights++;
    }
    const rank = s ? 7 - rankOf(k) : rankOf(k);
    let shield = 0; for (const sq of ring) if (q[sq] === (PAWN | (o << 3))) shield++;
    const breach = Math.max(0, 3 - shield);
    const n = men.size;
    const pressure = attacks * 2 + n * 2 + Math.min(n, 3) * (breach + Math.min(rank, 3) + 0.7 * (5 - flights));
    let prep = 0;
    const inRing = new Uint8Array(64); for (const sq of ring) inRing[sq] = 1;
    for (let sq = 0; sq < 64; sq++) {
      const c = q[sq];
      if (!c || colorOf(c) !== s || typeOf(c) === KING) continue;
      const p = typeOf(c);
      const r = s ? rankOf(sq) : 7 - rankOf(sq);
      const d = dist(sq, k);
      if (p === PAWN) {
        if (Math.abs(fileOf(k) - fileOf(sq)) <= 1) prep += Math.max(0, r - 1) * 0.75;
        if ((fileOf(sq) === 3 || fileOf(sq) === 4) && r >= 3) prep += 1;
      } else {
        prep += Math.max(0, 6 - d) * 0.6;
        if ((p === KNIGHT || p === BISHOP) && r) prep += 1.6;
        if (p === ROOK && (r === 2 || r === 3 || r === 4) && d <= 5) prep += 2;
        const att = b.attacksFrom(sq);
        if (p === ROOK || p === QUEEN) {
          for (const t of att) { const tc = q[t]; if (tc && colorOf(tc) === s && (typeOf(tc) === ROOK || typeOf(tc) === QUEEN)) { prep += 0.8; break; } }
        }
        for (const t of att) if (inRing[t]) { prep += 1; break; }
      }
    }
    return { pressure: round2(pressure), flights, men: n, ring: attacks, shield, rank, prep: round2(prep) };
  }

  // ---- inferno.py ----------------------------------------------------------------
  // Opponent-half reach along real unobstructed lines and development.
  function activity(b, s) {
    const q = b.sq, k = b.king(1 - s), kf = fileOf(k);
    const adv = sq => s ? sq >= 32 : sq < 32;
    const reach = new Uint8Array(64);
    let heavy = 0;
    for (let sq = 0; sq < 64; sq++) {
      const c = q[sq]; if (!c || colorOf(c) !== s) continue;
      const p = typeOf(c); if (p === PAWN || p === KING) continue;
      let onFile = false;
      for (const t of b.attacksFrom(sq)) {
        if (q[t] && colorOf(q[t]) === s) continue;
        reach[t] = 1;
        if (fileOf(t) === kf && adv(t)) onFile = true;
      }
      if ((p === ROOK || p === QUEEN) && onFile) heavy++;
    }
    let ra = 0, rt = 0;
    for (let sq = 0; sq < 64; sq++) if (reach[sq]) { rt++; if (adv(sq)) ra++; }
    let home = 0; const base = s ? 0 : 56;
    for (let f = 0; f < 8; f++) { const c = q[base + f]; if (c && colorOf(c) === s && (typeOf(c) === KNIGHT || typeOf(c) === BISHOP)) home++; }
    return (0.36 * ra + 0.11 * rt + 1.4 * heavy - 1.35 * home);
  }

  function structure(b, s) {
    const f = features(b, s), opp = features(b, 1 - s);
    // A piece still on the board matters only through its activity.
    f.force = f.pressure - 0.64 * opp.pressure;
    f.flow = activity(b, s) - activity(b, 1 - s) + 0.42 * (f.prep - opp.prep);
    f.danger = opp.pressure;
    f.balance = material(b, s);
    return f;
  }

  // Reconstruct the last two attacking turns from UCI history, even on undo.
  function recent(b, s) {
    const probe = b.copy(4), rows = [];
    while (probe.moves.length >= 2) { probe.pop(); probe.pop(); rows.push(features(probe, s)); }
    return rows;
  }

  // Largest material-taking reply, including an offer elsewhere on the board.
  // This orders analysis. Only verified lines receive a compensation premium.
  function acceptance(b, m) {
    const won = b.isEnPassant(m) ? 1 : VAL[b.pieceType(mTo(m))];
    b._make(m);
    let answer = null;
    for (const r of b.legalCaptures()) {
      const sq = mTo(r), value = VAL[b.pieceType(sq)];
      if (value <= won) continue;
      // Suppress routine equal swaps on defended squares.
      if (b.isAttackedBy(1 - b.turn, sq) && value <= won + VAL[b.pieceType(mFrom(r))] && value > 1) continue;
      if (answer === null || value - won > answer[0]) answer = [value - won, r];
    }
    b._unmake();
    return answer;
  }

  function discover(b, existing) {
    const s = b.turn, quiet = [], offers = [];
    for (const m of b.legalMoves()) {
      if (existing.includes(m)) continue;
      b._make(m);
      const f = features(b, s);
      const quality = f.pressure + 1.5 * f.prep + 0.8 * activity(b, s);
      // "quiet" includes captures. Only threat construction is ranked.
      quiet.push([quality, m]);
      b._unmake();
      const offer = acceptance(b, m);
      // Rook and queen offers get a reserved inspection slot only.
      if (offer) offers.push([quality + Math.min(5, offer[0]), m, offer[0]]);
    }
    quiet.sort((x, y) => y[0] - x[0]); offers.sort((x, y) => y[0] - x[0]);
    const out = quiet.slice(0, 1).map(r => r[1]);
    for (const condition of [d => d >= 4, d => d >= 1]) {
      for (const [, m, d] of offers) if (condition(d) && !out.includes(m)) { out.push(m); break; }
    }
    return out;
  }

  // Evaluate the path through best defense. Return the evidence, not a move.
  function profile(b, pv, initial, history) {
    const a = b.copy(false), s = b.turn;
    const samples = [], debts = [];
    let first = null, plies = 0;
    for (const m of pv.slice(0, 11)) {
      if (!a.isLegal(m)) break; // defensive: an engine PV should always be legal
      a.push(m); plies++;
      if (plies === 1) first = structure(a, s);
      if (plies % 2 === 0) samples.push(structure(a, s));
      else if (plies >= 3) debts.push(Math.max(0, initial.balance - material(a, s)));
    }
    if (!samples.length) samples.push(first);
    const avg = k => mean(samples.map(x => x[k]));
    const cnt = f => samples.reduce((n, x) => n + (f(x) ? 1 : 0), 0);
    const flow = avg('flow') - initial.flow;
    const pressure = avg('pressure');
    const last = samples[samples.length - 1];
    const force = 0.18 * first.force + 0.62 * avg('force') + 0.20 * last.force;
    const hot = cnt(x => x.men >= 2 && x.pressure >= 12);
    const net = cnt(x => x.men >= 2 && x.flights <= 1 && x.ring >= 2);
    const build = avg('prep') - initial.prep;
    const keep = !!(history.length && Math.max(...history.map(x => x.pressure)) >= 10 && hot >= 2);
    const shelter = Math.max(0, initial.shield - avg('shield'));
    const disturb = Math.max(0, avg('rank') - initial.rank);
    // Distinguish a brief exchange from a material deficit two turns later.
    const debt = debts.length ? debts[0] : 0;
    const lasting = debts.length >= 2 ? Math.min(debts[0], debts[1]) : 0;
    const late = debts.length > 1 ? Math.max(...debts.slice(1, 3)) : 0;
    const permitted = avg('danger') <= pressure + 6;
    let support = [hot >= 2, flow >= 2, net >= 1, shelter >= 0.6 || disturb >= 0.5, build >= 2 || keep, pressure >= 17 && avg('men') >= 2].filter(Boolean).length;
    if (!permitted || samples.length < 2) support = 0;
    // The value of investment comes from residual activity through defense.
    const evidence = Math.max(0, Math.min(1, (support - 1) / 3));
    const dynamic = evidence * (Math.max(0, flow) * 4 + Math.max(0, force) * 2 + 8 * hot + 5 * net);
    const investment = Math.min(175, dynamic) * (lasting ? 1 : debt ? 0.72 : late ? 0.38 : 0);
    const hunt = (3.3 * force + 3 * build + 6 * net + 7 * shelter + 6 * disturb + 8 * (keep ? 1 : 0));
    const positional = 4.5 * flow + 2 * build + 1.4 * force + 6 * hot;
    return { hunt: round2(hunt), pos: round2(positional), invest: round2(investment), support, debt, lasting, late, hot, net,
      flow: round2(flow), force: round2(force), pressure: round2(pressure), danger: round2(avg('danger')), plies };
  }

  // An exceptional allowance needs both persistent pressure and a scarce defense.
  function allowance(x) {
    const level = x.support;
    if (level >= 5 && x.hot >= 3 && x.gap >= 110 && x.lasting && x.force > 18) return 400;
    if (level >= 4 && x.hot >= 2 && x.gap >= 60 && x.force >= 12) return 250;
    if (level >= 3 && x.hot >= 2 && x.force >= 6) return 150;
    if (level >= 2 && (x.flow >= 2 || x.hot)) return 100;
    return 55;
  }

  function preference(x, mode) {
    const hunt = x.hunt, pos = x.pos, invest = x.invest;
    const difficult = x.hot ? Math.min(35, Math.max(0, x.gap - 25) * 0.22) : 0;
    if (mode === 'Hunter') return 1.55 * hunt + 0.22 * pos + 0.30 * invest + difficult;
    if (mode === 'Gambler') return 0.36 * hunt + 1.12 * pos + 1.7 * invest + 0.65 * difficult;
    if (mode === 'Branch') return 0.6 * hunt + 0.4 * pos + 0.75 * invest + difficult + (x.robust || 0);
    return hunt + 0.57 * pos + 1.08 * invest + difficult;
  }

  // Can be replayed with exactly the same PVs for a matched ablation.
  function pick(trace, mode, ceiling, maia) {
    const rows = trace.rows, best = trace.best, top = rows[best].score;
    if (Math.abs(top) > 29000) return best;
    let result = best, value = 0;
    for (const m of Object.keys(rows)) {
      const x = rows[m];
      if (m === best || !x.verified) continue;
      const cost = Math.max(0, top - x.score);
      const cap = Math.min(ceiling, allowance(x));
      if (cost > cap || x.score < Math.min(top, -Math.min(210, cap + 20))) continue;
      // Major investments with no credible attacking resources must stand on merit.
      if (x.debt >= 2 && x.support < 2 && cost > 20) continue;
      if (cost > 55 && (x.force < 0 || x.danger > x.pressure + 4)) continue;
      let gain = preference(x, mode) - preference(rows[best], mode);
      if (maia) gain += x.human - rows[best].human;
      const utility = gain - cost;
      if (utility > value) { result = m; value = utility; }
    }
    return result;
  }

  // ---- UCI adapter (python-chess SimpleEngine semantics) -------------------------
  // transport.run(commands, waitFor) -> Promise<string[]> of engine output lines.
  class UciEngine {
    constructor(transport, name) { this.t = transport; this.name = name; this.options = {}; this.config = {}; this.first = true; this.game = undefined; this.gameKey = 0; }
    async init(configure) {
      const out = await this.t.run(['uci'], 'uciok');
      for (const l of out) { const m = /^option name (.+?) type (\w+)(?: default (.*?))?(?: (?:min|var) .*)?$/.exec(l); if (m) this.options[m[1]] = { type: m[2], def: m[3] }; }
      const pre = [];
      // fire.run(): Threads=1 and Move_Overhead=0 where the engine advertises them
      if ('Threads' in this.options) this._set(pre, 'Threads', '1');
      if ('Move_Overhead' in this.options) this._set(pre, 'Move_Overhead', '0');
      for (const [k, v] of Object.entries(configure || {})) this._set(pre, k, v);
      pre.push('isready');
      await this.t.run(pre, 'readyok');
    }
    _set(cmds, name, value) {
      if (!(name in this.options)) return;
      value = String(value);
      if (this.config[name] === value) return;
      this.config[name] = value; cmds.push(`setoption name ${name} value ${value}`);
    }
    _prelude(cmds, board, game) {
      if (this.first || this.game !== game) { this.first = false; this.game = game; cmds.push('ucinewgame', 'isready'); }
      this._set(cmds, 'UCI_Chess960', 'false');
      cmds.push(board.positionCommand());
    }
    _go(seconds, rootMoves) {
      let g = 'go movetime ' + Math.max(1, Math.round(seconds * 1000));
      if (rootMoves) g += ' searchmoves ' + (rootMoves.length ? rootMoves.map(uci).join(' ') : '0000');
      return g;
    }
    // engine.analyse(board, Limit(time), multipv, root_moves) -> Map(firstMove -> info)
    async analyse(board, seconds, multipv, rootMoves) {
      const cmds = [];
      this._set(cmds, 'Ponder', 'false');
      this._set(cmds, 'UCI_AnalyseMode', 'true');
      if ('MultiPV' in this.options || (multipv && multipv > 1)) this._set(cmds, 'MultiPV', String(multipv || 1));
      this._prelude(cmds, board, this.gameKey);
      cmds.push(this._go(seconds, rootMoves));
      const out = await this.t.run(cmds, 'bestmove');
      const slots = [{}];
      for (const line of out) {
        if (!line.startsWith('info ')) continue;
        const info = parseInfo(line, board);
        if (!info) continue;
        const n = info.multipv || 1;
        while (slots.length < n) slots.push({});
        Object.assign(slots[n - 1], info);
      }
      const res = new Map();
      for (const a of (multipv ? slots : slots.slice(0, 1))) if (a.pv && a.pv.length && a.score !== undefined) res.set(a.pv[0], a);
      return res;
    }
    // engine.play(board, Limit(time)).move
    async play(board, seconds) {
      const cmds = [];
      this._set(cmds, 'UCI_AnalyseMode', 'false');
      this._set(cmds, 'Ponder', 'false');
      if ('MultiPV' in this.options) this._set(cmds, 'MultiPV', this.options.MultiPV.def || '1');
      this._prelude(cmds, board, this.gameKey);
      cmds.push(this._go(seconds));
      const out = await this.t.run(cmds, 'bestmove');
      for (let i = out.length - 1; i >= 0; i--) if (out[i].startsWith('bestmove')) return parseUci(out[i].split(/\s+/)[1] || '');
      return 0;
    }
  }

  function parseInfo(line, board) {
    const w = line.trim().split(/\s+/), info = {};
    for (let i = 1; i < w.length; i++) {
      const t = w[i];
      if (t === 'string') return null;
      if (t === 'multipv') info.multipv = parseInt(w[++i], 10);
      else if (t === 'depth') info.depth = parseInt(w[++i], 10);
      else if (t === 'score') {
        const kind = w[++i], v = parseInt(w[++i], 10);
        if (w[i + 1] === 'lowerbound' || w[i + 1] === 'upperbound') i++;
        // Score.pov(turn).score(mate_score=30000), from the side to move
        if (kind === 'cp') info.score = v; else if (kind === 'mate') info.score = v > 0 ? 30000 - v : -30000 - v;
      } else if (t === 'pv') {
        const pv = [], a = board.copy(false);
        for (i++; i < w.length; i++) { const m = parseUci(w[i]); if (!m || !a.isLegal(m)) break; a.push(m); pv.push(m); }
        if (pv.length) info.pv = pv;
        break;
      }
    }
    return info;
  }
  // cp(info, side): the root side asks; negate when the analysed board had the other side to move
  const cp = (info, board, side) => board.turn === side ? info.score : -info.score;

  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;

  // ---- Inferno.choose ------------------------------------------------------------
  class Inferno {
    // engines: { sf, pat, scout, tal } — UciEngine instances or null
    constructor(engines) {
      this.sf = engines.sf; this.pat = engines.pat || null; this.scout = engines.scout || null; this.tal = engines.tal || null;
      this.mode = 'Hybrid'; this.risk = 250; this.useMaia = false; this.model = null;
      this.trace = {}; this.failures = [];
      this.lastScore = null; // interface only: latest evaluation of the move being returned
    }
    reset(tag) { for (const e of [this.sf, this.pat, this.scout, this.tal]) if (e) e.gameKey = tag; }

    async choose(b, seconds, update, stop) {
      update = update || (() => {}); stop = stop || (() => false);
      const start = now();
      const left = () => seconds + start - now();
      this.trace = {}; this.lastScore = null;
      const moves = b.legalMoves();
      if (moves.length < 2) return moves.length ? moves[0] : 0;
      const side = b.turn;
      const base = await this.sf.analyse(b, Math.max(0.003, seconds * (seconds >= 0.145 ? 0.14 : 0.78)), Math.min(3, moves.length));
      if (!base.size) return moves[0];
      const anchor = base.keys().next().value; update(anchor);
      this.lastScore = cp(base.get(anchor), b, side);
      if (seconds < 0.145 || stop() || cp(base.get(anchor), b, side) > 29000) return anchor;
      const sources = { core: [...base.keys()] };
      for (const [label, frac] of [['pat', 0.075], ['scout', 0.070], ['tal', 0.06]]) {
        const e = this[label];
        if (!e || stop() || left() < 0.045) continue;
        try {
          if (label === 'pat') sources[label] = [...(await e.analyse(b, Math.max(0.003, seconds * frac), 2)).keys()];
          else {
            const move = await e.play(b, seconds * frac);
            if (move && moves.includes(move)) sources[label] = [move];
          }
        } catch (exc) {
          // Quarantine a failed advisor. The core can still provide a legal move.
          this.failures.push([b.moves.length, label, String(exc && exc.message || exc)]);
          this[label] = null;
        }
      }
      const pool = [];
      for (const k of Object.keys(sources)) for (const m of sources[k]) if (!pool.includes(m)) pool.push(m);
      sources.geometry = discover(b, pool);
      pool.push(...sources.geometry);
      if (left() < 0.035 || stop()) return anchor;
      const info = await this.sf.analyse(b, Math.max(0.003, left() * 0.47), pool.length, pool);
      if (!info.size || !info.has(anchor)) return anchor;
      let lead = null, top = -Infinity;
      for (const [m, line] of info) { const v = cp(line, b, side); if (v > top) { top = v; lead = m; } }
      update(lead); this.lastScore = top;
      if (Math.abs(top) > 29000 || stop()) return lead;
      const initial = structure(b, side);
      const history = recent(b, side);
      const rows = {};
      for (const [m, line] of info) {
        const score = cp(line, b, side);
        if (score < top - 400 || score < Math.min(-250, top)) continue;
        const x = profile(b, line.pv, initial, history);
        Object.assign(x, { root: score, score, verified: m === lead, gap: 0, human: 0, pv: line.pv.slice(0, 11).map(uci) });
        rows[uci(m)] = x;
      }
      let best = uci(lead);
      // Allocate additional search to contenders selected by any of the profiles.
      const priority = key => {
        const x = rows[key];
        return Math.max(...MODES.map(mode => preference(x, mode) - preference(rows[best], mode))) + x.score - top;
      };
      const order = Object.keys(rows).filter(k => k !== best).map(k => [priority(k), k]).sort((x, y) => y[0] - x[0]).map(r => r[1]);
      const finalists = [best].concat(order.slice(0, seconds >= 0.6 ? 3 : 2));
      const checked = new Map();
      const reserve = this.model ? 0.35 : 0.03;
      if (finalists.length > 1) {
        const per = left() * (1 - reserve) / finalists.length;
        for (const key of finalists) {
          if (per < 0.004 || stop() || left() < per + 0.001) break;
          const a = b.copy(10), m = a.pushUci(key);
          if (a.isGameOver()) continue;
          const replies = await this.sf.analyse(a, Math.max(0.003, per >= 0.045 ? per * 0.8 : per), Math.min(2, a.legalMoves().length));
          if (!replies.size) continue;
          let reply = null, low = Infinity;
          for (const [z, r] of replies) { const v = cp(r, a, side); if (v < low) { low = v; reply = z; } }
          const values = [...replies.values()].map(r => cp(r, a, side)).sort((p, q) => p - q);
          const x = rows[key];
          x.defense = values[0];
          x.gap = values.length > 1 ? Math.min(300, values[1] - values[0]) : 0;
          // Conservative scoring and a separate evaluation of the defended plan.
          x.score = Math.min(x.score, values[0]);
          const confirmed = profile(b, [m].concat(replies.get(reply).pv), initial, history);
          for (const field of ['hunt', 'pos', 'force', 'pressure', 'flow', 'invest']) x[field] = round2(0.40 * x[field] + 0.60 * confirmed[field]);
          x.support = Math.min(x.support, confirmed.support);
          x.hot = Math.min(x.hot, confirmed.hot);
          x.lasting = Math.min(x.lasting, confirmed.lasting);
          if (x.support < 2) x.invest = 0;
          x.verified = true;
          checked.set(key, [a, reply]);
          const offer = acceptance(b, m);
          if (offer && per >= 0.045 && offer[1] !== reply && left() > per * 0.20 && !stop()) {
            const detail = await this.sf.analyse(a, Math.max(0.003, per * 0.20), 1, [offer[1]]);
            if (detail.size) {
              x.accept = cp(detail.values().next().value, a, side);
              x.score = Math.min(x.score, x.accept);
            }
          }
          if (values[0] > 29000) { update(m); this.lastScore = values[0]; return m; }
        }
      }
      // Do not migrate to a worse unverified root based on shallow PV disagreement.
      let bestScore = -Infinity;
      for (const k of Object.keys(rows)) if (rows[k].verified && rows[k].score > bestScore) { bestScore = rows[k].score; best = k; }
      update(parseUci(best));
      // (Maia predicted-reply jobs run here on the desktop when HF_MAIA is set; not bundled.)
      this.trace = { rows, best, examined: 0, anchor: uci(anchor), sources: Object.fromEntries(Object.entries(sources).map(([k, g]) => [k, g.map(uci)])) };
      const selected = pick(this.trace, this.mode, this.risk, this.useMaia);
      this.trace.selected = selected; this.lastScore = rows[selected].score;
      this.trace.top = top;
      this.trace.elapsed = now() - start;
      return parseUci(selected);
    }
  }

  const api = { MODES, LIMITS, round2, mean, material, features, activity, structure, recent, acceptance, discover, profile, allowance, preference, pick, UciEngine, Inferno, parseInfo };
  root.HFSelector = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis);
