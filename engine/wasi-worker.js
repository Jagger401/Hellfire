// Web Worker hosting one proposer engine (Patricia or Scout) compiled to wasm32-wasi.
// A command batch runs synchronously inside the worker; "go" returns once bestmove is printed.
importScripts('wasi.js');
let engine = null, out = [];
async function load(msg) {
  const files = {};
  if (msg.files) {
    const pack = await (await fetch(msg.files)).json();
    const enc = new TextEncoder();
    for (const k in pack) files[k] = enc.encode(pack[k]);
  }
  for (const k in (msg.text || {})) files[k] = new TextEncoder().encode(msg.text[k]);
  for (const k in (msg.bin || {})) files[k] = new Uint8Array(await (await fetch(msg.bin[k])).arrayBuffer());
  let mod;
  try { mod = await WebAssembly.compileStreaming(fetch(msg.wasm)); }
  catch (e) { mod = await WebAssembly.compile(await (await fetch(msg.wasm)).arrayBuffer()); }
  engine = await createWasiEngine(mod, { files, onLine: l => out.push(l) });
}
onmessage = async e => {
  const msg = e.data;
  try {
    if (msg.type === 'init') { await load(msg); postMessage({ id: msg.id, lines: [] }); return; }
    out = []; let goMs = null;
    for (const c of msg.cmds) {
      if (c.startsWith('go')) { const t0 = performance.now(); engine.cmd(c); goMs = performance.now() - t0; } // measured search duration
      else engine.cmd(c);
    }
    postMessage({ id: msg.id, lines: out, goMs });
  } catch (err) {
    postMessage({ id: msg.id, error: String(err && err.message || err) });
  }
};
