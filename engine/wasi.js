// Minimal WASI preview1 host for the HELLFIRE proposer engines (Patricia, Scout).
// Read-only in-memory file system, stdout line callback, monotonic clock.
(function (root) {
  'use strict';
  const ENOENT = 44, EBADF = 8, ENOSYS = 52, EROFS = 69;
  function norm(p) {
    const out = [];
    for (const part of p.split('/')) {
      if (!part || part === '.') continue;
      if (part === '..') out.pop(); else out.push(part);
    }
    return out.join('/');
  }
  async function createWasiEngine(wasm, opts) {
    opts = opts || {};
    const files = {};
    for (const k in (opts.files || {})) files[norm(k)] = opts.files[k];
    const dirs = new Set(['']);
    for (const k in files) { const s = k.split('/'); for (let i = 1; i < s.length; i++) dirs.add(s.slice(0, i).join('/')); }
    const onLine = opts.onLine || function () {};
    const now = (typeof performance !== 'undefined' && performance.now) ? () => performance.now() : () => Date.now();
    const dec = new TextDecoder(), enc = new TextEncoder();
    let mem, pending = '';
    const fds = { 3: { dir: '' } };
    let nextFd = 4;
    const dv = () => new DataView(mem.buffer);
    const u8 = () => new Uint8Array(mem.buffer);
    const str = (p, n) => dec.decode(u8().subarray(p, p + n));
    function stat(buf, isDir, size) {
      const d = dv(); for (let i = 0; i < 64; i += 8) d.setBigUint64(buf + i, 0n, true);
      d.setUint8(buf + 16, isDir ? 3 : 4); d.setBigUint64(buf + 24, 1n, true); d.setBigUint64(buf + 32, BigInt(size), true);
    }
    function resolve(fd, p, n) { const f = fds[fd]; if (!f || f.dir === undefined) return null; return norm(f.dir + '/' + str(p, n)); }
    const wasi = {
      fd_close(fd) { if (fd > 3) delete fds[fd]; return 0; },
      environ_get() { return 0; },
      environ_sizes_get(c, s) { dv().setUint32(c, 0, true); dv().setUint32(s, 0, true); return 0; },
      args_get() { return 0; },
      args_sizes_get(c, s) { dv().setUint32(c, 0, true); dv().setUint32(s, 0, true); return 0; },
      clock_time_get(id, prec, out) {
        const ms = id === 0 ? Date.now() : now();
        dv().setBigUint64(out, BigInt(Math.round(ms * 1e6)), true); return 0;
      },
      clock_res_get(id, out) { dv().setBigUint64(out, 1000000n, true); return 0; },
      fd_fdstat_get(fd, buf) {
        const d = dv(); const f = fds[fd];
        if (fd > 2 && !f) return EBADF;
        d.setUint8(buf, fd <= 2 ? 2 : f.dir !== undefined ? 3 : 4); d.setUint16(buf + 2, 0, true);
        d.setBigUint64(buf + 8, 0xffffffffffffffffn, true); d.setBigUint64(buf + 16, 0xffffffffffffffffn, true); return 0;
      },
      fd_fdstat_set_flags() { return 0; },
      fd_filestat_get(fd, buf) { const f = fds[fd]; if (!f) { stat(buf, false, 0); return 0; } stat(buf, f.dir !== undefined, f.data ? f.data.length : 0); return 0; },
      fd_prestat_get(fd, buf) { if (fd !== 3) return EBADF; dv().setUint8(buf, 0); dv().setUint32(buf + 4, 1, true); return 0; },
      fd_prestat_dir_name(fd, p, n) { if (fd !== 3) return EBADF; u8()[p] = 47; return 0; },
      fd_read(fd, iovs, n, nread) {
        const f = fds[fd]; let total = 0; const d = dv();
        if (f && f.data) for (let i = 0; i < n; i++) {
          const p = d.getUint32(iovs + 8 * i, true), len = d.getUint32(iovs + 8 * i + 4, true);
          const take = Math.min(len, f.data.length - f.pos);
          u8().set(f.data.subarray(f.pos, f.pos + take), p); f.pos += take; total += take;
          if (take < len) break;
        }
        dv().setUint32(nread, total, true); return 0;
      },
      fd_seek(fd, off, whence, out) {
        const f = fds[fd]; if (!f || !f.data) return fd <= 2 ? 70 : EBADF;
        const base = whence === 0 ? 0 : whence === 1 ? f.pos : f.data.length;
        f.pos = Math.max(0, base + Number(off)); dv().setBigUint64(out, BigInt(f.pos), true); return 0;
      },
      fd_write(fd, iovs, n, nwritten) {
        let total = 0; const d = dv();
        for (let i = 0; i < n; i++) {
          const p = d.getUint32(iovs + 8 * i, true), len = d.getUint32(iovs + 8 * i + 4, true);
          pending += dec.decode(u8().subarray(p, p + len), { stream: true }); total += len;
        }
        let k;
        while ((k = pending.indexOf('\n')) >= 0) { const line = pending.slice(0, k).replace(/\r$/, ''); pending = pending.slice(k + 1); if (fd <= 2) onLine(line); }
        dv().setUint32(nwritten, total, true); return 0;
      },
      path_filestat_get(fd, flags, p, n, buf) {
        const path = resolve(fd, p, n); if (path === null) return EBADF;
        if (files[path]) { stat(buf, false, files[path].length); return 0; }
        if (dirs.has(path)) { stat(buf, true, 0); return 0; }
        return ENOENT;
      },
      path_open(fd, dirflags, p, n, oflags, rb, ri, fdflags, out) {
        const path = resolve(fd, p, n); if (path === null) return EBADF;
        if (files[path]) { if (oflags & 2) return 54; fds[nextFd] = { data: files[path], pos: 0 }; }
        else if (dirs.has(path)) fds[nextFd] = { dir: path };
        else return (oflags & 1) ? EROFS : ENOENT;
        dv().setUint32(out, nextFd++, true); return 0;
      },
      path_readlink() { return ENOENT; },
      path_create_directory() { return EROFS; },
      path_unlink_file() { return EROFS; },
      path_remove_directory() { return EROFS; },
      path_rename() { return EROFS; },
      fd_readdir(fd, buf, len, cookie, used) { dv().setUint32(used, 0, true); return 0; },
      fd_sync() { return 0; }, fd_tell(fd, out) { const f = fds[fd]; dv().setBigUint64(out, BigInt(f && f.pos || 0), true); return 0; },
      poll_oneoff(inp, outp, nsubs, nev) {
        const d = dv();
        for (let i = 0; i < nsubs; i++) {
          d.setBigUint64(outp + 32 * i, d.getBigUint64(inp + 48 * i, true), true);
          d.setUint16(outp + 32 * i + 8, 0, true); d.setUint8(outp + 32 * i + 10, d.getUint8(inp + 48 * i + 8));
        }
        d.setUint32(nev, nsubs, true); return 0;
      },
      proc_exit(code) { throw new Error('engine exit ' + code); },
      random_get(p, n) { const a = u8(); for (let i = 0; i < n; i++) a[p + i] = (Math.random() * 256) | 0; return 0; },
      sched_yield() { return 0; },
    };
    const proxy = new Proxy(wasi, { get(t, k) { return t[k] || function () { return ENOSYS; }; }, has() { return true; } });
    const module = wasm instanceof WebAssembly.Module ? wasm : await WebAssembly.compile(wasm);
    const imports = {};
    for (const imp of WebAssembly.Module.imports(module)) {
      (imports[imp.module] = imports[imp.module] || {})[imp.name] = imp.module === 'wasi_snapshot_preview1' ? proxy[imp.name] : function () { return 0; };
    }
    const inst = await WebAssembly.instantiate(module, imports);
    const ex = inst.exports; mem = ex.memory;
    if (ex._initialize) ex._initialize();
    ex.hf_init();
    const buf = ex.hf_buf();
    return {
      // Run one UCI command to completion (a "go" returns after bestmove was printed).
      cmd(line) {
        const bytes = enc.encode(line);
        if (bytes.length > 65000) throw new Error('command too long');
        const a = u8(); a.set(bytes, buf); a[buf + bytes.length] = 0;
        ex.hf_cmd();
      },
      memoryBytes() { return mem.buffer.byteLength; },
    };
  }
  root.createWasiEngine = createWasiEngine;
  if (typeof module !== 'undefined' && module.exports) module.exports = { createWasiEngine };
})(typeof self !== 'undefined' ? self : globalThis);
