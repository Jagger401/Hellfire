// HELLFIRE Mobile interface: board, game state, autosave, settings, PGN.
(function () {
  'use strict';
  const C = self.HFChess, Engine = self.HFEngine;
  const { Board, WHITE, BLACK, PAWN, KING, uci, parseUci, mFrom, mTo, mPromo, mv, typeOf, colorOf, rankOf, fileOf, sqName } = C;
  const VERSION = '1.3.0';
  const KEY = 'hellfire-mobile-v1', KAMA_KEY = 'hellfire-mobile-kama2';
  const $ = id => document.getElementById(id);
  const LETTER = ' pnbrqk';

  // ---- state ---------------------------------------------------------------------
  const state = { opponent: 'blaze', garyBook: false, side: 'w', risk: 250, time: 5, showEval: true, flip: false, edit: false, blackBottom: false, moves: [], info: {}, last: null, started: Date.now() };
  let board = new Board(), sel = -1, targets = [], thinking = false, token = 0, thinkStart = 0, thinkSecs = 0, pendingPromo = null, toast = '';

  function load() {
    try {
      const raw = localStorage.getItem(KEY); if (!raw) return;
      const s = JSON.parse(raw);
      for (const k of ['opponent', 'garyBook', 'side', 'risk', 'time', 'showEval', 'flip', 'edit', 'blackBottom', 'info', 'last', 'started']) if (k in s) state[k] = s[k];
      if (!Engine.OPPONENTS[state.opponent]) state.opponent = 'blaze';
      state.risk = Math.min(400, Math.max(55, +state.risk || 250)); state.time = Math.min(30, Math.max(1, +state.time || 5));
      if (!('blackBottom' in s)) state.blackBottom = (state.side === 'b') !== !!state.flip; // saves from 1.0
      const b = new Board();
      for (const u of s.moves || []) { try { b.pushUci(u); state.moves.push(u); } catch (e) { break; } }
      board = b;
    } catch (e) { /* storage unavailable or corrupt: start fresh */ }
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* private mode */ } }
  let kama = '', kamaSource = 'bundled';
  try { kama = localStorage.getItem(KAMA_KEY) || ''; if (kama.trim()) kamaSource = 'imported'; } catch (e) { /* no storage */ }
  async function bundledKama() { try { const r = await fetch('engine/kama2.txt'); return r.ok ? await r.text() : ''; } catch (e) { return ''; } }
  const opp = () => Engine.OPPONENTS[state.opponent];
  // Load the selected opponent only; the other one's workers are terminated.
  function startEngine() { Engine.load(state.opponent, kama); }
  function setOpponent(kind) {
    if (!Engine.OPPONENTS[kind] || kind === state.opponent && Engine.kind === kind) return;
    token++; Engine.cancel(); thinking = false; state.opponent = kind; toast = ''; save(); render(); startEngine();
  }
  function setKama(text, source) {
    kama = String(text || ''); kamaSource = source || 'imported';
    try { if (kamaSource === 'bundled') localStorage.removeItem(KAMA_KEY); else localStorage.setItem(KAMA_KEY, kama); } catch (e) { /* kept for this session only */ }
    if (state.opponent === 'gary') { token++; Engine.cancel(); thinking = false; Engine.kind = null; startEngine(); }
    render();
  }
  const userColor = () => state.side === 'w' ? WHITE : BLACK;
  // Edit mode: the engine is parked and both sides are moved by hand.
  const engineTurn = () => !state.edit && board.turn !== userColor();

  // ---- board rendering -----------------------------------------------------------
  const boardEl = $('board'), cells = [];
  function pieceSvg(code) {
    const col = colorOf(code) === WHITE ? '#fbf6ee' : '#2b211c', line = colorOf(code) === WHITE ? '#1c1512' : '#0b0806', det = colorOf(code) === WHITE ? '#1c1512' : '#eadbcb';
    return `<svg viewBox="0 0 100 100" style="fill:${col};stroke:${line};stroke-width:3.2;stroke-linejoin:round;--d:${det}"><use href="#pc-${LETTER[typeOf(code)]}"/></svg>`;
  }
  const style = document.createElement('style');
  style.textContent = '.eye{fill:var(--d);stroke:none}.cut{stroke:var(--d);stroke-width:4;stroke-linecap:round}';
  document.head.appendChild(style);
  for (let i = 0; i < 64; i++) { const d = document.createElement('div'); d.className = 'sq'; boardEl.appendChild(d); cells.push(d); }
  const flipped = () => !!state.blackBottom;
  const sqAt = i => { const r = i >> 3, c = i & 7; return flipped() ? r * 8 + (7 - c) : (7 - r) * 8 + c; };

  function render() {
    const st = board.status(), last = board.peek(), kingChk = st.check || st.reason === 'Checkmate' ? board.king(board.turn) : -1;
    for (let i = 0; i < 64; i++) {
      const s = sqAt(i), el = cells[i], code = board.sq[s];
      let cls = 'sq ' + (((fileOf(s) + rankOf(s)) & 1) ? 'l' : 'd');
      if (last && (mFrom(last) === s || mTo(last) === s)) cls += ' last';
      if (s === sel) cls += ' sel';
      if (s === kingChk) cls += ' chk';
      if (targets.includes(s)) cls += ' tgt' + (code ? ' occ' : '');
      el.className = cls; el.dataset.sq = s;
      let html = code ? pieceSvg(code) : '';
      if ((i & 7) === 0) html += `<span class="co r">${1 + rankOf(s)}</span>`;
      if ((i >> 3) === 7) html += `<span class="co f">${'abcdefgh'[fileOf(s)]}</span>`;
      if (el.innerHTML !== html) el.innerHTML = html;
    }
    const eng = opp().name, you = 'You';
    const topIsWhite = flipped();
    const label = col => state.edit ? (col === WHITE ? 'White' : 'Black') : col === userColor() ? you : eng;
    $('topName').textContent = label(topIsWhite ? WHITE : BLACK);
    $('botName').textContent = label(topIsWhite ? BLACK : WHITE);
    $('bEdit').textContent = state.edit ? 'Edit: on' : 'Edit: off'; $('bEdit').classList.toggle('on', !!state.edit);
    $('bGo').disabled = Engine.state !== 'ready' || thinking || st.over;
    $('bGo').textContent = 'Make move (' + (board.turn === WHITE ? 'White' : 'Black') + ')';
    const cap = captured();
    $('topCap').textContent = topIsWhite ? cap.w : cap.b; $('botCap').textContent = topIsWhite ? cap.b : cap.w;
    renderMoves(); renderStatus(st); renderWhy();
    $('bUndo').disabled = !canUndo();
  }
  function captured() {
    // pieces each side has taken, plus the material lead
    const start = [0, 8, 2, 2, 2, 1, 0], cnt = [[0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0]];
    for (let s = 0; s < 64; s++) { const c = board.sq[s]; if (c) cnt[colorOf(c)][typeOf(c)]++; }
    const G = ['', '\u265F\uFE0E', '\u265E\uFE0E', '\u265D\uFE0E', '\u265C\uFE0E', '\u265B\uFE0E'];
    const lost = col => { let o = ''; for (let t = 5; t >= 1; t--) o += G[t].repeat(Math.max(0, start[t] - cnt[col][t])); return o; };
    const diff = board.material(WHITE);
    return { w: lost(BLACK) + (diff > 0 ? ' +' + diff : ''), b: lost(WHITE) + (diff < 0 ? ' +' + (-diff) : '') };
  }
  function renderMoves() {
    const b = new Board(); let html = '';
    state.moves.forEach((u, i) => {
      const m = parseUci(u), san = b.san(m), inf = state.info[i + 1];
      if (i % 2 === 0) html += `<span class="n">${i / 2 + 1}.</span>`;
      const secs = inf && (inf.search !== undefined ? inf.search : inf.ms);
      const tm = inf && inf.book ? '<small class="t">book</small>' : secs !== undefined && secs !== null ? `<small class="t">${(secs / 1000).toFixed(1)}s</small>` : '';
      html += `<span class="m${i === state.moves.length - 1 ? ' cur' : ''}${inf && inf.cost > 0 ? ' sac' : ''}">${san}${tm}</span>`;
      b.push(m);
    });
    const el = $('moves');
    el.innerHTML = html || '<span class="n">No moves yet.</span>';
    el.scrollTop = el.scrollHeight;
  }
  const fmtScore = cp => Math.abs(cp) > 29000 ? (cp > 0 ? '+' : '\u2212') + 'M' + (30000 - Math.abs(cp)) : (cp > 0 ? '+' : cp < 0 ? '\u2212' : '') + (Math.abs(cp) / 100).toFixed(2);
  function renderStatus(st) {
    let msg;
    if (st.over) msg = st.reason + (st.result === '1/2-1/2' ? ' \u2014 draw' : ' \u2014 ' + (state.edit ? (st.result === '1-0' ? 'White wins' : 'Black wins') : (st.result === '1-0') === (state.side === 'w') ? 'you win' : opp().name + ' wins'));
    else if (Engine.state === 'error') msg = Engine.error || 'Engine failed to load.';
    else if (Engine.state !== 'ready') msg = 'Loading ' + opp().name + '\u2026';
    else if (thinking) msg = opp().name + ' is thinking\u2026';
    else if (state.edit) msg = (st.check ? 'Check. ' : '') + 'Edit mode: move either side. ' + (board.turn === WHITE ? 'White' : 'Black') + ' to move.';
    else msg = (st.check ? 'Check. ' : '') + 'Your move';
    if (toast) msg = toast;
    $('msg').textContent = msg;
    const inf = state.info[state.moves.length] || state.info[state.moves.length - 1];
    $('eval').textContent = state.showEval && inf && inf.score !== undefined && inf.score !== null ? fmtScore(inf.score) : '';
  }
  function renderWhy() {
    const el = $('why'), t = state.last;
    if (!state.showEval || !t || t.ply !== state.moves.length && t.ply !== state.moves.length - 1) { el.style.display = 'none'; return; }
    el.style.display = 'block';
    let html = '';
    if (t.rows && t.rows.length) {
      html += '<table><tr><th>Candidate</th><th>Eval</th><th>Cost</th><th>Evidence</th><th>From</th></tr>';
      for (const r of t.rows) html += `<tr class="${r.pick ? 'pick' : ''}"><td>${r.san}${r.verified ? '' : ' ?'}</td><td>${fmtScore(r.score)}</td><td>${r.cost}</td><td>${r.support}/6</td><td>${r.src}</td></tr>`;
      html += '</table>';
      html += `<div class="src">${t.note} Evals are from White\u2019s side; \u201c?\u201d marks a candidate that was not re-verified.</div>`;
    } else html += `<div class="src">${t.note || ''}</div>`;
    el.innerHTML = html;
  }

  // ---- moves ---------------------------------------------------------------------
  function canUndo() {
    if (thinking) return state.moves.length > 0;
    const n = state.moves.length;
    if (!n) return false;
    if (state.edit || engineTurn()) return true;        // edit mode, or the game ended on the user's move
    return n >= 2;
  }
  function trimInfo() { for (const k of Object.keys(state.info)) if (+k > state.moves.length) delete state.info[k]; if (state.last && state.last.ply > state.moves.length) state.last = null; }
  function undo() {
    if (!canUndo()) return;
    token++; Engine.cancel();
    let n = thinking || state.edit || engineTurn() ? 1 : 2;
    thinking = false;
    while (n-- > 0 && state.moves.length) { board.pop(); state.moves.pop(); }
    sel = -1; targets = []; toast = ''; trimInfo(); save(); render(); maybeEngine();
  }
  function newGameQuiet(side) {
    token++; Engine.cancel(); Engine.newGame(); thinking = false;
    state.side = side; state.flip = false; state.edit = false; state.blackBottom = side === 'b'; state.moves = []; state.info = {}; state.last = null; state.started = Date.now();
    board = new Board(); sel = -1; targets = []; toast = '';
  }
  function newGame(side) { newGameQuiet(side); save(); render(); maybeEngine(); }
  function play(m) {
    board.push(m); state.moves.push(uci(m)); sel = -1; targets = []; toast = '';
    save(); render(); maybeEngine();
  }
  function tryMove(from, to) {
    const cands = board.legalMoves().filter(m => mFrom(m) === from && mTo(m) === to);
    if (!cands.length) return false;
    if (cands.length > 1) { askPromo(from, to); return true; }
    play(cands[0]); return true;
  }
  function askPromo(from, to) {
    const el = $('promo'), col = board.turn;
    el.innerHTML = [5, 4, 3, 2].map(t => `<button data-p="${t}">${pieceSvg(t | (col << 3))}</button>`).join('');
    el.style.display = 'flex'; pendingPromo = { from, to };
  }
  $('promo').addEventListener('click', e => {
    const b = e.target.closest('button'); $('promo').style.display = 'none';
    if (b && pendingPromo) play(mv(pendingPromo.from, pendingPromo.to, +b.dataset.p));
    else { sel = -1; targets = []; render(); }
    pendingPromo = null;
  });
  function select(s) {
    sel = s; targets = board.legalMoves().filter(m => mFrom(m) === s).map(mTo); render();
  }
  const interactive = () => (state.edit || Engine.state === 'ready') && !thinking && !engineTurn() && !board.status().over;

  // tap-to-move and drag-and-drop share one pointer handler
  let drag = null;
  const dragEl = $('drag');
  boardEl.addEventListener('pointerdown', e => {
    const cell = e.target.closest('.sq'); if (!cell || !interactive()) return;
    e.preventDefault();
    const s = +cell.dataset.sq, code = board.sq[s];
    if (sel >= 0 && targets.includes(s)) { tryMove(sel, s); return; }
    if (code && colorOf(code) === board.turn) {
      const again = sel === s;
      select(s);
      drag = { from: s, x: e.clientX, y: e.clientY, moved: false, again, size: cell.getBoundingClientRect().width };
      boardEl.setPointerCapture(e.pointerId);
    } else { sel = -1; targets = []; render(); }
  });
  boardEl.addEventListener('pointermove', e => {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 8) {
      drag.moved = true;
      dragEl.innerHTML = pieceSvg(board.sq[drag.from]); dragEl.style.width = dragEl.style.height = drag.size * 1.5 + 'px'; dragEl.style.display = 'block';
      dragEl.firstChild.style.width = dragEl.firstChild.style.height = '100%';
    }
    if (drag.moved) { dragEl.style.left = e.clientX + 'px'; dragEl.style.top = e.clientY + 'px'; }
  });
  const endDrag = e => {
    if (!drag) return;
    const d = drag; drag = null; dragEl.style.display = 'none';
    if (d.moved) {
      const el = document.elementFromPoint(e.clientX, e.clientY), cell = el && el.closest ? el.closest('#board .sq') : null;
      if (cell && +cell.dataset.sq !== d.from && tryMove(d.from, +cell.dataset.sq)) return;
      render();
    } else if (d.again) { sel = -1; targets = []; render(); }
  };
  boardEl.addEventListener('pointerup', endDrag);
  boardEl.addEventListener('pointercancel', () => { drag = null; dragEl.style.display = 'none'; });

  // ---- engine turn ---------------------------------------------------------------
  function maybeEngine() {
    if (Engine.state !== 'ready' || thinking || !engineTurn() || board.status().over) return;
    engineMove();
  }
  async function engineMove() {
    const my = ++token, ply = state.moves.length + 1;
    thinking = true; thinkStart = performance.now(); thinkSecs = state.time; render(); tick();
    const b = board.copy();
    let res;
    try { res = await Engine.think(b, state.time, state.risk); }
    catch (e) { res = { error: e, move: b.legalMoves()[0] }; }
    if (my !== token) return;
    thinking = false;
    if (!res.move) { render(); return; }
    record(b, res, ply);
    play(res.move);
    if (res.error) { toast = 'Engine error: ' + (res.error.message || res.error) + '. Played a fallback move.'; render(); }
  }
  function record(b, res, ply) {
    const side = b.turn, sign = side === WHITE ? 1 : -1, t = res.trace, chosen = uci(res.move);
    const inf = { ms: res.ms };
    const last = { ply, rows: [], note: '' };
    if (t && t.rows) {
      const tag = { core: 'SF', pat: 'Pat', scout: 'Scout', tal: 'Tal', geometry: 'Geo' };
      const top = t.rows[t.best].score;
      inf.score = sign * t.rows[chosen].score; inf.cost = Math.max(0, top - t.rows[chosen].score);
      for (const k of Object.keys(t.rows)) {
        const x = t.rows[k];
        last.rows.push({ san: b.san(parseUci(k)), score: sign * x.score, cost: Math.max(0, top - x.score), support: x.support, verified: x.verified, pick: k === chosen,
          src: Object.keys(t.sources).filter(s => t.sources[s].includes(k)).map(s => tag[s]).join('+') });
      }
      last.rows.sort((p, q) => q.pick - p.pick || p.cost - q.cost);
      last.rows = last.rows.slice(0, 7);
      inf.search = res.ms;
      last.note = (chosen === t.best ? `Played the best verified move.`
        : `Chose ${b.san(res.move)} over ${b.san(parseUci(t.best))}, investing ${inf.cost} cp (RiskCeiling ${state.risk}) for the attack.`) + ` Searched ${(res.ms / 1000).toFixed(2)} s (limit ${state.time} s).`;
    } else if (res.plain) {
      const pl = res.plain;
      if (pl.score !== null) inf.score = sign * pl.score;
      if (pl.searchMs !== null) inf.search = pl.searchMs;
      inf.book = !!pl.book; inf.depth = pl.depth;
      last.note = !res.complete ? 'Engine did not answer: played a fallback move.'
        : pl.book ? `Gary Rod \u00b7 Kama2: opening book move (book is on), no search.`
        : `Gary Rod \u00b7 Kama2: searched ${pl.searchMs !== null ? (pl.searchMs / 1000).toFixed(2) : '?'} s to depth ${pl.depth} (limit ${state.time} s, book ${state.garyBook ? 'on' : 'off'}).`;
    } else {
      const s = Engine.inferno && Engine.inferno.lastScore;
      if (res.complete && s !== null && s !== undefined) inf.score = sign * s;
      inf.search = res.ms;
      last.note = res.complete ? `Forced or decisive move, no comparison needed. Searched ${(res.ms / 1000).toFixed(2)} s.` : 'Time limit reached: played the latest verified candidate.';
    }
    if (res.failures && res.failures.length) last.note += ' Advisor disabled: ' + res.failures.map(f => f[1]).join(', ') + '.';
    state.info[ply] = inf; state.last = last;
  }
  function tick() {
    const bar = $('bar').firstElementChild;
    if (!thinking) { bar.style.width = '0'; return; }
    bar.style.width = Math.min(100, (performance.now() - thinkStart) / (thinkSecs * 10)) + '%';
    requestAnimationFrame(tick);
  }

  // ---- PGN -----------------------------------------------------------------------
  function pgn() {
    const st = board.status(), d = new Date(state.started), pad = n => String(n).padStart(2, '0');
    const eng = state.opponent === 'gary' ? `Gary Rod (Rodent IV 0.33, Kama2, ${state.time}s)` : `Blaze Hellfire (HELLFIRE 0.3 Hybrid Mobile, RiskCeiling ${state.risk}, ${state.time}s)`;
    const result = st.over ? st.result : '*';
    const tags = [['Event', 'HELLFIRE Mobile game'], ['Site', 'iPhone, offline'], ['Date', `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`], ['Round', '-'],
      ['White', state.side === 'w' ? 'Player' : eng], ['Black', state.side === 'b' ? 'Player' : eng], ['Result', result]];
    const b = new Board(); const words = [];
    state.moves.forEach((u, i) => { const m = parseUci(u); if (i % 2 === 0) words.push(i / 2 + 1 + '.'); words.push(b.san(m)); b.push(m); });
    words.push(result);
    let body = '', line = '';
    for (const w of words) { if (line.length + w.length + 1 > 78) { body += line.trimEnd() + '\n'; line = ''; } line += w + ' '; }
    body += line.trimEnd();
    return tags.map(([k, v]) => `[${k} "${v}"]`).join('\n') + '\n\n' + body + '\n';
  }
  const flash = (btn, text) => { const o = btn.textContent; btn.textContent = text; setTimeout(() => { btn.textContent = o; }, 1400); };
  $('bCopy').onclick = async e => {
    const ta = $('pgn');
    try { await navigator.clipboard.writeText(ta.value); flash(e.target, 'Copied'); }
    catch (err) { ta.focus(); ta.select(); try { document.execCommand('copy'); flash(e.target, 'Copied'); } catch (e2) { flash(e.target, 'Select & copy'); } }
  };
  const pgnName = () => `hellfire-${new Date(state.started).toISOString().slice(0, 10)}.pgn`;
  $('bShare').onclick = async e => {
    const text = $('pgn').value;
    try {
      const file = new File([text], pgnName(), { type: 'application/x-chess-pgn' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: 'HELLFIRE game' });
      else if (navigator.share) await navigator.share({ title: 'HELLFIRE game', text });
      else flash(e.target, 'Not available');
    } catch (err) { if (err && err.name !== 'AbortError') flash(e.target, 'Not available'); }
  };
  $('bSave').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([$('pgn').value], { type: 'application/x-chess-pgn' })); a.download = pgnName();
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };

  // ---- sheets and settings -------------------------------------------------------
  const open = id => $(id).classList.add('open'), close = el => el.classList.remove('open');
  document.querySelectorAll('.sheet').forEach(s => s.addEventListener('click', e => { if (e.target === s || e.target.closest('[data-close]')) close(s); }));
  const markOpp = () => document.querySelectorAll('[data-opp]').forEach(b => b.classList.toggle('on', b.dataset.opp === state.opponent));
  document.querySelectorAll('[data-opp]').forEach(b => b.onclick = () => { setOpponent(b.dataset.opp); markOpp(); renderEngines(); });
  $('bNew').onclick = () => { markOpp(); open('sNew'); };
  $('sNew').querySelectorAll('[data-side]').forEach(b => b.onclick = () => { close($('sNew')); newGame(b.dataset.side); });
  $('bUndo').onclick = undo;
  $('bFlip').onclick = () => { state.blackBottom = !state.blackBottom; save(); render(); };
  // Make move: the engine takes whichever side is to move now and keeps it; you play the other side.
  function makeMove() {
    if (Engine.state !== 'ready' || thinking || board.status().over) return;
    state.edit = false; state.side = board.turn === WHITE ? 'b' : 'w';
    sel = -1; targets = []; toast = ''; save(); render(); maybeEngine();
  }
  $('bGo').onclick = makeMove;
  $('bEdit').onclick = () => {
    if (!state.edit) { token++; Engine.cancel(); thinking = false; state.edit = true; }
    else { state.edit = false; state.side = board.turn === WHITE ? 'w' : 'b'; } // leaving edit: you are the side to move
    sel = -1; targets = []; toast = ''; save(); render(); maybeEngine();
  };
  function syncSettings() {
    $('risk').value = state.risk; $('riskOut').textContent = state.risk;
    $('time').value = state.time; $('timeOut').textContent = state.time + ' s';
    $('showEval').checked = !!state.showEval;
    $('garyBook').checked = !!state.garyBook;
  }
  $('bSet').onclick = () => { syncSettings(); markOpp(); $('kamaText').value = kama; $('pgn').value = pgn(); renderEngines(); open('sSet'); };
  $('risk').oninput = e => { state.risk = +e.target.value; $('riskOut').textContent = state.risk; save(); };
  $('riskChips').onclick = e => { if (e.target.tagName === 'BUTTON') { state.risk = +e.target.textContent; syncSettings(); save(); } };
  $('time').oninput = e => { state.time = +e.target.value; $('timeOut').textContent = state.time + ' s'; save(); };
  $('garyBook').onchange = e => { state.garyBook = e.target.checked; Engine.garyBook = state.garyBook; save(); renderEngines(); };
  $('kamaReset').onclick = async e => {
    const txt = await bundledKama();
    if (!txt.trim()) { flash(e.target, 'Not available'); return; }
    $('kamaText').value = txt; setKama(txt, 'bundled'); renderEngines(); flash(e.target, 'Reset');
  };
  $('showEval').onchange = e => { state.showEval = e.target.checked; save(); render(); };
  function renderEngines() {
    const d = Engine.detail, names = opp().parts;
    let html = opp().name + ' (' + opp().engine + '): ' + names.map(n => `<span class="${d[n] === 'ok' ? 'ok' : d[n] ? 'bad' : ''}">${n} ${d[n] === 'ok' ? '\u2713' : d[n] || '\u2026'}</span>`).join(' \u00b7 ');
    const p = Engine.personality;
    if (state.opponent === 'gary' && Engine.state === 'ready' && p) html += `<br>Rodent confirmed: ${p.confirm.replace(/</g, '&lt;')}; ${p.options} options applied.` + (p.missingBooks.length ? ` Book files it asked for that are not bundled: ${p.missingBooks.join(', ').replace(/</g, '&lt;')}.` : '');
    $('engines').innerHTML = html;
    const n = kama.split(/\r?\n/).filter(l => /^\s*setoption/i.test(l)).length;
    $('kamaState').textContent = !kama.trim() ? 'No Kama2 file available. Gary Rod cannot play without it.'
      : kamaSource === 'bundled' ? `Using the bundled Kama2 (${n} settings).` : `Using an imported file (${n} settings). Reset to Kama2 restores the bundled one.`;
    $('ver').textContent = 'Version ' + VERSION;
  }
  $('kamaFile').onchange = async e => { const f = e.target.files[0]; if (f) { $('kamaText').value = await f.text(); } };
  $('kamaUse').onclick = e => { setKama($('kamaText').value, 'imported'); renderEngines(); flash(e.target, kama.trim() ? 'Stored' : 'Cleared'); };

  // ---- offline -------------------------------------------------------------------
  function netStatus(text, ok) { const n = $('net'); n.textContent = text; n.className = ok ? 'ok' : ''; }
  async function setupOffline() {
    if (!('serviceWorker' in navigator)) { netStatus('online only'); return; }
    try {
      const reg = await navigator.serviceWorker.register('sw.js');
      navigator.serviceWorker.addEventListener('message', e => { if (e.data && e.data.type === 'cached') netStatus('offline ready \u2713', true); if (e.data && e.data.type === 'progress') netStatus('saving for offline ' + e.data.pct + '%'); });
      const had = !!navigator.serviceWorker.controller; let reloaded = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !reloaded && !thinking) { reloaded = true; location.reload(); } });
      await navigator.serviceWorker.ready;
      const sw = reg.active || navigator.serviceWorker.controller;
      if (sw) sw.postMessage({ type: 'status' });
    } catch (e) { netStatus('online only'); }
  }

  // ---- start ---------------------------------------------------------------------
  load(); syncSettings(); render();
  Engine.onStatus = () => { render(); if ($('sSet').classList.contains('open')) renderEngines(); if (Engine.state === 'ready') maybeEngine(); };
  setupOffline();
  // Gary Rod's Kama2 file ships with the app; a file imported in Settings takes precedence.
  (async () => {
    if (!kama.trim()) { kama = await bundledKama(); kamaSource = 'bundled'; }
    Engine.garyBook = !!state.garyBook;
    startEngine();
  })();
  // test hook (used by the automated browser checks)
  function loadGame(moves, side) {
    newGameQuiet(side);
    for (const u of moves) { board.pushUci(u); state.moves.push(u); }
    save(); render(); maybeEngine();
  }
  self.__hf = { get kamaSource() { return kamaSource; }, setOpponent, setKama, makeMove, loadGame, state, get board() { return board; }, Engine, play: u => { const m = parseUci(u); if (!board.isLegal(m)) throw new Error('illegal move ' + u); play(m); }, newGame, undo, pgn, get thinking() { return thinking; } };
})();
