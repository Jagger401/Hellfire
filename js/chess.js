// HELLFIRE Mobile chess core.
// Rules, move generation in python-chess order (the selector's tie-breaks depend on
// that order), FEN/SAN, and the attack queries used by fire.py / inferno.py.
(function (root) {
  'use strict';
  const WHITE = 1, BLACK = 0;
  const PAWN = 1, KNIGHT = 2, BISHOP = 3, ROOK = 4, QUEEN = 5, KING = 6;
  const VAL = [0, 1, 3, 3, 5, 9, 0];
  const fileOf = s => s & 7, rankOf = s => s >> 3;
  const typeOf = c => c & 7, colorOf = c => c >> 3;
  const mk = (t, c) => t | (c << 3);
  const dist = (a, b) => Math.max(Math.abs(fileOf(a) - fileOf(b)), Math.abs(rankOf(a) - rankOf(b)));
  const sqName = s => 'abcdefgh'[s & 7] + (1 + (s >> 3));
  const sqFrom = n => (n.charCodeAt(0) - 97) + 8 * (n.charCodeAt(1) - 49);
  const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const PCH = ' pnbrqk';

  const KNIGHT_T = [], KING_T = [], PAWN_T = [[], []]; // PAWN_T[color][sq] = squares a pawn of color on sq attacks
  const RAYS = []; // RAYS[sq][dir] = squares along the ray, nearest first; dirs 0-3 rook, 4-7 bishop
  (function init() {
    const KD = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
    const GD = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
    for (let s = 0; s < 64; s++) {
      const f = s & 7, r = s >> 3;
      const col = d => d.map(([df, dr]) => [f + df, r + dr]).filter(([a, b]) => a >= 0 && a < 8 && b >= 0 && b < 8).map(([a, b]) => a + 8 * b);
      KNIGHT_T.push(col(KD)); KING_T.push(col(GD));
      PAWN_T[WHITE].push(col([[-1, 1], [1, 1]])); PAWN_T[BLACK].push(col([[-1, -1], [1, -1]]));
      RAYS.push(GD.map(([df, dr]) => { const o = []; let a = f + df, b = r + dr; while (a >= 0 && a < 8 && b >= 0 && b < 8) { o.push(a + 8 * b); a += df; b += dr; } return o; }));
    }
  })();

  const mv = (from, to, promo) => from | (to << 6) | ((promo || 0) << 12);
  const mFrom = m => m & 63, mTo = m => (m >> 6) & 63, mPromo = m => m >> 12;
  const uci = m => sqName(mFrom(m)) + sqName(mTo(m)) + (mPromo(m) ? PCH[mPromo(m)] : '');
  function parseUci(u) {
    if (!/^[a-h][1-8][a-h][1-8][nbrq]?$/.test(u)) return 0;
    return mv(sqFrom(u.slice(0, 2)), sqFrom(u.slice(2, 4)), u.length > 4 ? PCH.indexOf(u[4]) : 0);
  }

  class Board {
    constructor(fen) {
      this.sq = new Int8Array(64);
      this.stack = [];   // undo records
      this.moves = [];   // moves since root (ints)
      this.setFen(fen || START_FEN);
    }
    setFen(fen) {
      const p = fen.trim().split(/\s+/);
      this.sq.fill(0);
      let s = 56;
      for (const ch of p[0]) {
        if (ch === '/') s -= 16;
        else if (ch >= '1' && ch <= '8') s += +ch;
        else { const t = PCH.indexOf(ch.toLowerCase()); this.sq[s++] = mk(t, ch === ch.toLowerCase() ? BLACK : WHITE); }
      }
      this.turn = p[1] === 'b' ? BLACK : WHITE;
      const c = p[2] || '-';
      this.castling = (c.includes('K') ? 1 : 0) | (c.includes('Q') ? 2 : 0) | (c.includes('k') ? 4 : 0) | (c.includes('q') ? 8 : 0);
      this.ep = p[3] && p[3] !== '-' ? sqFrom(p[3]) : -1;
      this.half = p[4] ? +p[4] : 0; this.full = p[5] ? +p[5] : 1;
      this.stack = []; this.moves = [];
      this.rootFen = this.fen();
      this.keys = [this.key()];
    }
    fen() {
      let out = '';
      for (let r = 7; r >= 0; r--) {
        let e = 0;
        for (let f = 0; f < 8; f++) {
          const c = this.sq[r * 8 + f];
          if (!c) { e++; continue; }
          if (e) { out += e; e = 0; }
          const ch = PCH[typeOf(c)]; out += colorOf(c) === WHITE ? ch.toUpperCase() : ch;
        }
        if (e) out += e;
        if (r) out += '/';
      }
      const cr = this.cleanCastling();
      const cs = (cr & 1 ? 'K' : '') + (cr & 2 ? 'Q' : '') + (cr & 4 ? 'k' : '') + (cr & 8 ? 'q' : '');
      return `${out} ${this.turn === WHITE ? 'w' : 'b'} ${cs || '-'} ${this.ep >= 0 ? sqName(this.ep) : '-'} ${this.half} ${this.full}`;
    }
    cleanCastling() {
      let c = this.castling; const q = this.sq;
      if (q[4] !== mk(KING, WHITE)) c &= ~3;
      if (q[7] !== mk(ROOK, WHITE)) c &= ~1;
      if (q[0] !== mk(ROOK, WHITE)) c &= ~2;
      if (q[60] !== mk(KING, BLACK)) c &= ~12;
      if (q[63] !== mk(ROOK, BLACK)) c &= ~4;
      if (q[56] !== mk(ROOK, BLACK)) c &= ~8;
      return c;
    }
    // Copy keeping the last n moves on the stack (python-chess Board.copy(stack=n)).
    copy(n) {
      const keep = n === undefined || n === true ? this.moves.length : n === false ? 0 : Math.min(n, this.moves.length);
      const hist = this.moves.slice(this.moves.length - keep);
      const tmp = this._clone();
      for (let i = 0; i < keep; i++) tmp.pop();
      const out = new Board(tmp.fen());
      // keep the full repetition history even when the UCI stack is truncated
      out.preKeys = (this.preKeys || []).concat(this.keys.slice(0, this.keys.length - keep - 1));
      for (const m of hist) out.push(m);
      return out;
    }
    _clone() {
      const b = Object.create(Board.prototype);
      b.sq = this.sq.slice(); b.turn = this.turn; b.castling = this.castling; b.ep = this.ep; b.half = this.half; b.full = this.full;
      b.stack = this.stack.slice(); b.moves = this.moves.slice(); b.rootFen = this.rootFen; b.keys = this.keys.slice(); b.preKeys = this.preKeys;
      return b;
    }
    king(color) { const k = mk(KING, color), q = this.sq; for (let s = 0; s < 64; s++) if (q[s] === k) return s; return -1; }
    pieceType(s) { return typeOf(this.sq[s]); }
    // Squares attacked by the piece standing on s (python-chess attacks_mask).
    attacksFrom(s) {
      const c = this.sq[s], t = typeOf(c), q = this.sq;
      if (t === PAWN) return PAWN_T[colorOf(c)][s];
      if (t === KNIGHT) return KNIGHT_T[s];
      if (t === KING) return KING_T[s];
      const out = [];
      const lo = t === BISHOP ? 4 : 0, hi = t === ROOK ? 4 : 8;
      if (!t) return out;
      for (let d = lo; d < hi; d++) { const ray = RAYS[s][d]; for (let i = 0; i < ray.length; i++) { out.push(ray[i]); if (q[ray[i]]) break; } }
      return out;
    }
    // Pieces of `color` attacking s; `ignore` is treated as an empty square for sliders
    // (python-chess attackers_mask(color, square, occupied ^ BB_SQUARES[ignore])).
    attackers(color, s, ignore) {
      const q = this.sq, out = [];
      if (ignore === undefined) ignore = -1;
      const kn = mk(KNIGHT, color), kg = mk(KING, color), pw = mk(PAWN, color);
      for (const t of KING_T[s]) if (q[t] === kg) out.push(t);
      for (const t of KNIGHT_T[s]) if (q[t] === kn) out.push(t);
      for (let d = 0; d < 8; d++) {
        const ray = RAYS[s][d];
        for (let i = 0; i < ray.length; i++) {
          const t = ray[i], c = q[t];
          if (!c || t === ignore) continue;
          if (colorOf(c) === color) { const ty = typeOf(c); if (ty === QUEEN || ty === (d < 4 ? ROOK : BISHOP)) out.push(t); }
          break;
        }
      }
      for (const t of PAWN_T[1 - color][s]) if (q[t] === pw) out.push(t);
      return out;
    }
    isAttackedBy(color, s, ignore) {
      const q = this.sq;
      if (ignore === undefined) ignore = -1;
      const kn = mk(KNIGHT, color), kg = mk(KING, color), pw = mk(PAWN, color);
      for (const t of KNIGHT_T[s]) if (q[t] === kn) return true;
      for (const t of PAWN_T[1 - color][s]) if (q[t] === pw) return true;
      for (const t of KING_T[s]) if (q[t] === kg) return true;
      for (let d = 0; d < 8; d++) {
        const ray = RAYS[s][d];
        for (let i = 0; i < ray.length; i++) {
          const t = ray[i], c = q[t];
          if (!c || t === ignore) continue;
          if (colorOf(c) === color) { const ty = typeOf(c); if (ty === QUEEN || ty === (d < 4 ? ROOK : BISHOP)) return true; }
          break;
        }
      }
      return false;
    }
    inCheck() { const k = this.king(this.turn); return k >= 0 && this.isAttackedBy(1 - this.turn, k); }
    isEnPassant(m) {
      const f = mFrom(m), t = mTo(m), d = Math.abs(t - f);
      return this.ep === t && typeOf(this.sq[f]) === PAWN && (d === 7 || d === 9) && !this.sq[t];
    }
    isCapture(m) { const c = this.sq[mTo(m)]; return (c !== 0 && colorOf(c) !== this.turn) || this.isEnPassant(m); }
    isCastling(m) { return typeOf(this.sq[mFrom(m)]) === KING && Math.abs(fileOf(mFrom(m)) - fileOf(mTo(m))) === 2; }
    push(m) {
      const q = this.sq, f = mFrom(m), t = mTo(m), pr = mPromo(m), pc = q[f], ty = typeOf(pc), us = this.turn;
      const rec = { m, cap: q[t], castling: this.castling, ep: this.ep, half: this.half, epCap: -1 };
      this.half++;
      if (ty === PAWN || q[t]) this.half = 0;
      if (ty === PAWN && this.isEnPassant(m)) { const cs = t + (us === WHITE ? -8 : 8); rec.epCap = cs; rec.epPiece = q[cs]; q[cs] = 0; }
      this.ep = -1;
      if (ty === PAWN && Math.abs(t - f) === 16) this.ep = (f + t) >> 1;
      q[t] = pr ? mk(pr, us) : pc; q[f] = 0;
      if (ty === KING) {
        if (t - f === 2) { q[t - 1] = q[t + 1]; q[t + 1] = 0; }
        else if (f - t === 2) { q[t + 1] = q[t - 2]; q[t - 2] = 0; }
        this.castling &= us === WHITE ? ~3 : ~12;
      }
      if (f === 7 || t === 7) this.castling &= ~1;
      if (f === 0 || t === 0) this.castling &= ~2;
      if (f === 63 || t === 63) this.castling &= ~4;
      if (f === 56 || t === 56) this.castling &= ~8;
      if (us === BLACK) this.full++;
      this.turn = 1 - us;
      this.stack.push(rec); this.moves.push(m);
      if (this.keys) this.keys.push(this.key());
      return m;
    }
    // push without history bookkeeping (search/legality probes)
    _make(m) { const k = this.keys; this.keys = null; this.push(m); this.keys = k; }
    _unmake() { const k = this.keys; this.keys = null; this.pop(); this.keys = k; }
    pop() {
      const rec = this.stack.pop(); this.moves.pop();
      if (this.keys) this.keys.pop();
      const q = this.sq, m = rec.m, f = mFrom(m), t = mTo(m), us = 1 - this.turn;
      let pc = q[t]; if (mPromo(m)) pc = mk(PAWN, us);
      q[f] = pc; q[t] = rec.cap;
      if (rec.epCap >= 0) q[rec.epCap] = rec.epPiece;
      if (typeOf(pc) === KING) {
        if (t - f === 2) { q[t + 1] = q[t - 1]; q[t - 1] = 0; }
        else if (f - t === 2) { q[t - 2] = q[t + 1]; q[t + 1] = 0; }
      }
      this.castling = rec.castling; this.ep = rec.ep; this.half = rec.half;
      if (us === BLACK) this.full--;
      this.turn = us;
      return m;
    }
    peek() { return this.moves.length ? this.moves[this.moves.length - 1] : 0; }
    pushUci(u) {
      const m = parseUci(u);
      if (!m || !this.isLegal(m)) throw new Error('illegal move ' + u);
      return this.push(m);
    }
    isLegal(m) { return this.legalMoves().includes(m); }
    _epMoves(out) {
      if (this.ep < 0 || this.sq[this.ep]) return;
      const us = this.turn, pw = mk(PAWN, us), want = us === WHITE ? 4 : 3;
      const from = PAWN_T[1 - us][this.ep].filter(s => this.sq[s] === pw && rankOf(s) === want).sort((a, b) => b - a);
      for (const s of from) out.push(mv(s, this.ep));
    }
    pseudoLegal() {
      const q = this.sq, us = this.turn, them = 1 - us, out = [];
      for (let s = 63; s >= 0; s--) {
        const c = q[s];
        if (!c || colorOf(c) !== us || typeOf(c) === PAWN) continue;
        const tg = this.attacksFrom(s).filter(t => !q[t] || colorOf(q[t]) !== us).sort((a, b) => b - a);
        for (const t of tg) out.push(mv(s, t));
      }
      const cr = this.cleanCastling(), ks = us === WHITE ? 4 : 60;
      const kside = us === WHITE ? 1 : 4, qside = us === WHITE ? 2 : 8;
      if ((cr & kside) && !q[ks + 1] && !q[ks + 2] && !this.isAttackedBy(them, ks) && !this.isAttackedBy(them, ks + 1) && !this.isAttackedBy(them, ks + 2)) out.push(mv(ks, ks + 2));
      if ((cr & qside) && !q[ks - 1] && !q[ks - 2] && !q[ks - 3] && !this.isAttackedBy(them, ks) && !this.isAttackedBy(them, ks - 1) && !this.isAttackedBy(them, ks - 2)) out.push(mv(ks, ks - 2));
      const pw = mk(PAWN, us), fwd = us === WHITE ? 8 : -8, promoRank = us === WHITE ? 7 : 0;
      const pawns = [];
      for (let s = 63; s >= 0; s--) if (q[s] === pw) pawns.push(s);
      const addP = (f, t) => { if (rankOf(t) === promoRank) { out.push(mv(f, t, QUEEN), mv(f, t, ROOK), mv(f, t, BISHOP), mv(f, t, KNIGHT)); } else out.push(mv(f, t)); };
      for (const s of pawns) {
        const tg = PAWN_T[us][s].filter(t => q[t] && colorOf(q[t]) === them).sort((a, b) => b - a);
        for (const t of tg) addP(s, t);
      }
      const singles = pawns.filter(s => !q[s + fwd]);          // already ordered by to-square descending
      for (const s of singles) addP(s, s + fwd);
      const startRank = us === WHITE ? 1 : 6;
      for (const s of singles) if (rankOf(s) === startRank && !q[s + 2 * fwd]) out.push(mv(s, s + 2 * fwd));
      this._epMoves(out);
      return out;
    }
    legalMoves() {
      const us = this.turn, out = [], kingMoves = [];
      const k0 = this.king(us);
      if (k0 < 0) return this.pseudoLegal();
      const checked = this.isAttackedBy(1 - us, k0);
      for (const m of this.pseudoLegal()) {
        this._make(m);
        const k = mFrom(m) === k0 ? mTo(m) : k0;
        const ok = !this.isAttackedBy(1 - us, k);
        this._unmake();
        if (!ok) continue;
        if (checked && mFrom(m) === k0) kingMoves.push(m); else out.push(m);
      }
      return checked ? kingMoves.concat(out) : out;
    }
    // python-chess generate_legal_captures: captures in legal order, then en passant
    legalCaptures() {
      const q = this.sq, them = 1 - this.turn, legal = this.legalMoves();
      const a = legal.filter(m => q[mTo(m)] && colorOf(q[mTo(m)]) === them);
      const b = legal.filter(m => this.isEnPassant(m));
      return a.concat(b);
    }
    hasLegalEp() { if (this.ep < 0) return false; const e = []; this._epMoves(e); if (!e.length) return false; return this.legalMoves().some(m => this.isEnPassant(m)); }
    key() {
      let s = '';
      const q = this.sq;
      for (let i = 0; i < 64; i++) s += String.fromCharCode(65 + q[i]);
      return s + this.turn + this.cleanCastling() + (this.ep >= 0 && this.hasLegalEp() ? this.ep : '-');
    }
    repetitions() {
      const k = this.keys[this.keys.length - 1]; let n = 0;
      for (const x of this.keys) if (x === k) n++;
      if (this.preKeys) for (const x of this.preKeys) if (x === k) n++;
      return n;
    }
    insufficient(color) {
      const q = this.sq; let own = 0, knights = 0, bishops = 0, oppOther = 0, light = 0, dark = 0, pawnsAny = 0, knightsAny = 0;
      for (let s = 0; s < 64; s++) {
        const c = q[s]; if (!c) continue; const t = typeOf(c);
        if (t === PAWN) pawnsAny++; if (t === KNIGHT) knightsAny++;
        if (t === BISHOP) { if ((fileOf(s) + rankOf(s)) & 1) light++; else dark++; }
        if (colorOf(c) === color) {
          own++;
          if (t === PAWN || t === ROOK || t === QUEEN) return false;
          if (t === KNIGHT) knights++; if (t === BISHOP) bishops++;
        } else if (t !== KING && t !== QUEEN) oppOther++;
      }
      if (knights) return own <= 2 && !oppOther;
      if (bishops) return (!dark || !light) && !pawnsAny && !knightsAny;
      return true;
    }
    isInsufficientMaterial() { return this.insufficient(WHITE) && this.insufficient(BLACK); }
    // python-chess is_game_over() with claim_draw=False
    isGameOver() {
      if (this.isInsufficientMaterial()) return true;
      if (!this.legalMoves().length) return true;
      if (this.half >= 150) return true;
      return this.repetitions() >= 5;
    }
    // Result for the interface (threefold and fifty-move are applied automatically).
    status() {
      const legal = this.legalMoves();
      if (!legal.length) return this.inCheck() ? { over: true, result: this.turn === WHITE ? '0-1' : '1-0', reason: 'Checkmate' } : { over: true, result: '1/2-1/2', reason: 'Stalemate' };
      if (this.isInsufficientMaterial()) return { over: true, result: '1/2-1/2', reason: 'Insufficient material' };
      if (this.repetitions() >= 3) return { over: true, result: '1/2-1/2', reason: 'Threefold repetition' };
      if (this.half >= 100) return { over: true, result: '1/2-1/2', reason: 'Fifty-move rule' };
      return { over: false, check: this.inCheck() };
    }
    san(m) {
      const q = this.sq, f = mFrom(m), t = mTo(m), ty = typeOf(q[f]);
      let s;
      if (this.isCastling(m)) s = t > f ? 'O-O' : 'O-O-O';
      else {
        const cap = this.isCapture(m);
        if (ty === PAWN) s = (cap ? 'abcdefgh'[fileOf(f)] + 'x' : '') + sqName(t) + (mPromo(m) ? '=' + PCH[mPromo(m)].toUpperCase() : '');
        else {
          const others = this.legalMoves().filter(o => o !== m && mTo(o) === t && typeOf(q[mFrom(o)]) === ty);
          let dis = '';
          if (others.length) {
            if (!others.some(o => fileOf(mFrom(o)) === fileOf(f))) dis = 'abcdefgh'[fileOf(f)];
            else if (!others.some(o => rankOf(mFrom(o)) === rankOf(f))) dis = String(1 + rankOf(f));
            else dis = sqName(f);
          }
          s = PCH[ty].toUpperCase() + dis + (cap ? 'x' : '') + sqName(t);
        }
      }
      this._make(m);
      if (this.inCheck()) s += this.legalMoves().length ? '+' : '#';
      this._unmake();
      return s;
    }
    // UCI "position" command with the whole stack, as python-chess sends it.
    positionCommand() {
      const head = this.rootFen === START_FEN ? 'position startpos' : 'position fen ' + this.rootFen;
      return this.moves.length ? head + ' moves ' + this.moves.map(uci).join(' ') : head;
    }
    material(s) {
      let v = 0; const q = this.sq;
      for (let i = 0; i < 64; i++) { const c = q[i]; if (c) v += colorOf(c) === s ? VAL[typeOf(c)] : -VAL[typeOf(c)]; }
      return v;
    }
  }

  const api = { Board, WHITE, BLACK, PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING, VAL, KING_T, START_FEN,
    fileOf, rankOf, typeOf, colorOf, mk, dist, sqName, sqFrom, mv, mFrom, mTo, mPromo, uci, parseUci };
  root.HFChess = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis);
