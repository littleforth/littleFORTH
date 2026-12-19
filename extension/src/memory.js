// memory.js - the Memory view: a map of the whole chip, then any
// range as Forth records, labelled cells, bytes or code. Cells that point at
// something known are links; the address box takes Forth names; the rows on
// screen refresh while the board is idle, changed cells flash, rows can be pinned
// and edited. Read through the console while the board runs, the probe while the
// debugger is paused, else the firmware file.
'use strict';
const path = require('path');
const B = require('./board');
const Img = require('./image');
const T = require('./thumb');
const I = require('./inspect');
const { rows: decode } = require('./thumbdis');
const { esc } = require('./views');
const PD = require('./periphdata');
const { usedBy } = require('./inspector');
const MAPS = require('../boards').maps;

const u32 = v => v >>> 0;
const hex8 = v => u32(v).toString(16).toUpperCase().padStart(8, '0');
const hex = v => u32(v).toString(16).toUpperCase();
const CELLS = 128;            // bytes a page of cells (32 rows)
const BYTES = 256;            // bytes a page of bytes (16 rows)
const CODE = 128;             // bytes a page of code
const RECS = 40;              // words a page of the Forth lens
// the regions that hold Thumb-2 code (shortName)
const CODE_PARTS = /^(boot|kernel|kernel \(exe\)|dictionary|save area)$/;
const LENS_FN = { forth: 'lensForth', cells: 'lensCells', bytes: 'lensBytes', code: 'lensCode' };

// ---- what memory holds (no board, no vscode: test/memory.test.js) ----

// The map of a board, as areas to draw: [{name, lo, hi, parts: [{lo, hi, name, gap}]}]
// (gaps: what the firmware doesn't use). Areas: Flash, RAM; Peripherals added.
function areas(board) {
  const m = MAPS[board];
  if (!m) return [];
  const regs = m.regions.map(([lo, hi, name]) => ({ lo, hi, name }));
  const area = (name, pick) => {
    const r = regs.filter(x => x.name.startsWith(pick)).sort((a, b) => a.lo - b.lo);
    if (!r.length) return null;
    // merge the regions that share a name (the receive buffer is three)
    const parts = [];
    for (const x of r) {
      const last = parts[parts.length - 1];
      if (last && last.name === x.name && last.hi >= x.lo - 1) { last.hi = Math.max(last.hi, x.hi); continue; }
      if (last && x.lo > last.hi) parts.push({ lo: last.hi, hi: x.lo, name: 'not used by the firmware', gap: true });
      parts.push({ ...x });
    }
    return { name, lo: parts[0].lo, hi: parts[parts.length - 1].hi, parts };
  };
  const out = [area('Flash', 'flash'), area('RAM', 'RAM')].filter(Boolean);
  out.push({ name: 'Peripherals', lo: 0x40000000, hi: 0x60000000, parts: [{ lo: 0x40000000, hi: 0x60000000, name: 'peripherals: the chip\'s registers' }] });
  return out;
}

// What region of the map an address is in: its name, or ''.
function regionOf(board, a) {
  const m = MAPS[board];
  a = u32(a);
  const r = m && m.regions.find(([lo, hi]) => lo <= a && a < hi);
  if (r) return r[2];
  if (a >= 0x40000000 && a < 0x60000000) return 'peripherals';
  if (a >= 0xE0000000) return "the CPU's own registers";
  return '';
}

// The board's kernel variables (STATE, BASE, HERE ...): Map addr -> name
function kernelCells(board) {
  const m = MAPS[board];
  return new Map(m ? Object.entries(m.cells).map(([a, n]) => [Number(a), n]) : []);
}

// Your words, oldest first: {h, name, lo, hi} as stored (h: header, lo: code,
// hi: the next newer header or HERE).
function records(heads, here) {
  const out = [];
  let newer = here;
  for (const [h, name] of heads || []) { out.push({ h, name, lo: (h + 5 + name.length + 3) & ~3, hi: newer }); newer = h; }
  return out.reverse();
}

// A CREATEd word (VARIABLE, CREATE, BUFFER:) keeps its body's address in its code
// (cg_create): [where the pointer is, where the body is], from the code's start:
// Thumb-2 (cg_thumb.c), ARMv6-M (Thumb-1), the host build's tokens (cg_token.c).
// cellAt(addr) -> number|undefined. -> the body's address, or null.
const BODY_AT = [[12, 16], [16, 20], [4, 16]];
function bodyOf(rec, cellAt) {
  for (const [k, b] of BODY_AT) {
    if (rec.lo + b > rec.hi) continue;
    if (cellAt(rec.lo + k) === u32(rec.lo + b)) return u32(rec.lo + b);
  }
  return null;
}

// What a 32-bit value points at, if anything known: {text, to} (to: the address to
// open) or null. ctx: {recs (with body), alias, builtins: Map addr -> name,
// regs: Map addr -> name, kcells: Map addr -> name, here, board}
function labelOf(v, ctx) {
  v = u32(v);
  const alias = ctx.alias || 0;
  for (const r of ctx.recs || []) {
    if (r.body !== null && r.body !== undefined && v >= r.body && v < r.hi)
      return { text: v === r.body ? `address of ${r.name}` : `${r.name} body +${v - r.body}`, to: v };
    if (v === u32(r.h)) return { text: `header of ${r.name}`, to: v };
    const c = u32(v - alias);
    if (c >= r.lo && c < r.hi) {
      const off = (c & ~1) - r.lo;
      if (v & 1 && off > 0) return { text: `return address into ${r.name}+${off}`, to: c & ~1 };
      return { text: off ? `code of ${r.name}+${off}` : `code of ${r.name}`, to: c & ~1 };
    }
  }
  if (ctx.kcells && ctx.kcells.has(v)) return { text: ctx.kcells.get(v), to: v };
  if (ctx.regs && ctx.regs.has(v)) return { text: ctx.regs.get(v), to: v };
  if (ctx.builtins && ctx.builtins.size) {
    const a = v & ~1;
    if (ctx.builtins.has(a)) return { text: `kernel word ${ctx.builtins.get(a)}`, to: a };
    let best = null;
    for (const [b, n] of ctx.builtins) if (b < a && a - b < 256 && (!best || b > best[0])) best = [b, n];
    if (best && v & 1) return { text: `return address into ${best[1]}+${a - best[0]}`, to: a };
  }
  if (ctx.here !== null && ctx.here !== undefined && v === u32(ctx.here)) return { text: 'HERE', to: v };
  // a guess: a value inside a region of the firmware's own map (RAM, flash) may be a
  // pointer there. Not for peripherals or the CPU's registers (only exact register
  // names count there): any data word lands in those ranges.
  const m = MAPS[ctx.board];
  const r = m && v !== 0xFFFFFFFF && m.regions.find(([lo, hi]) => lo <= v && v < hi);
  if (r) return { text: `→ ${shortName(r[2])}`, to: v, weak: true };
  return null;
}

// Which word or kernel cell an address belongs to: a short note, or ''.
function ownerOf(a, ctx) {
  a = u32(a);
  for (const r of ctx.recs || []) {
    if (a < r.h || a >= r.hi) continue;
    if (a < r.lo) return `${r.name}: header`;
    if (r.body !== null && r.body !== undefined && a >= r.body) return `${r.name}: body`;
    return `${r.name}: code`;
  }
  if (ctx.kcells && ctx.kcells.has(a)) return ctx.kcells.get(a);
  if (ctx.here !== null && ctx.here !== undefined && a >= ctx.here && ctx.dict && a < ctx.dict.hi) return 'free';
  if (ctx.regs && ctx.regs.has(a)) return ctx.regs.get(a);
  const r = regionOf(ctx.board, a);
  return r ? shortName(r) : '';
}

// The address box: Forth, worked out here (nothing runs on the board). Numbers
// ($hex, 0xhex, decimal), names (name(tok) -> number|null, tick(tok) -> xt|null),
// ' NAME, + - * . RPN, like Forth: HERE 64 -.
function evaluate(text, name, tick) {
  const toks = String(text).trim().split(/\s+/).filter(Boolean);
  if (!toks.length) throw new Error('type an address, a word, a register or HERE');
  const st = [];
  const pop = () => { if (!st.length) throw new Error('stack underflow'); return st.pop(); };
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t === '+') { const b = pop(); st.push(u32(pop() + b)); continue; }
    if (t === '-') { const b = pop(); st.push(u32(pop() - b)); continue; }
    if (t === '*') { const b = pop(); st.push(u32(Math.imul(pop(), b))); continue; }
    if (t === "'" || t === "[']") {
      const n = toks[++i];
      if (!n) throw new Error("' needs a word after it");
      const x = tick(n);
      if (x === null || x === undefined) throw new Error(`${n}: no such word`);
      st.push(u32(x)); continue;
    }
    const m = /^(-)?(?:\$|0x)([0-9a-f]+)$/i.exec(t);
    if (m) { st.push(u32((m[1] ? -1 : 1) * parseInt(m[2], 16))); continue; }
    if (/^-?\d+$/.test(t)) { st.push(u32(parseInt(t, 10))); continue; }
    const v = name(t);
    if (v === null || v === undefined) throw new Error(`${t}: not a word, register or number`);
    st.push(u32(v));
  }
  if (st.length !== 1) throw new Error(`that leaves ${st.length} values: the address box takes one`);
  return st[0];
}

// The dictionary's use: {used, size, words: [{name, bytes, copies}], spare: bytes in
// older copies of a word (free once FORGET exists)}
function budget(recs, size) {
  const by = new Map();
  let used = 0;
  for (const r of recs) {
    const n = r.hi - r.h;
    used += n;
    const k = r.name.toUpperCase();
    const e = by.get(k) || { name: r.name, bytes: 0, copies: 0, last: 0 };
    e.bytes += n; e.copies++; e.last = n;
    by.set(k, e);
  }
  const words = [...by.values()].sort((a, b) => b.bytes - a.bytes);
  const spare = words.reduce((s, w) => s + (w.copies > 1 ? w.bytes - w.last : 0), 0);
  return { used, size, words, spare };
}

// A firmware file's bytes for an address: the kernel copied into RAM at boot is
// read from where it sits in flash. -> read(addr, n): bytes, null where unknown
function imageReader(file, board) {
  const parts = Img.load(file);
  const m = MAPS[board];
  let copy = null;
  if (m) {
    const fl = m.regions.find(r => /^flash: .*copied into RAM/.test(r[2]));
    const ram = m.regions.find(r => /^RAM: .*copied from flash/.test(r[2]));
    if (fl && ram) copy = { lo: ram[0], hi: ram[1], from: fl[0] };
  }
  return (addr, n) => {
    if (copy && addr >= copy.lo && addr + n <= copy.hi) return Img.read(parts, copy.from + (addr - copy.lo), n);
    return Img.read(parts, addr, n);
  };
}

// ---- the panel ----

class Memory {
  // firmware(): the firmware file for the board, or null
  constructor(vscode, forth, lang, firmware) {
    this.vscode = vscode; this.forth = forth; this.lang = lang; this.firmware = firmware;
    this.session = null;                  // the debugger's (debugview.js): set by extension.js
    this.host = null;                     // the Overview's Memory tab: {open(), shown(), post(m), reveal()}
    this.lens = 'forth';
    this.addr = null;                     // the page's first address (cells, bytes, code) or the record shown (forth)
    this.target = null;                   // what was asked for: highlighted
    this.text = 'HERE';
    this.back = [];                       // earlier {lens, addr, target, text}
    this.pins = [];                       // addresses of pinned cells
    this.prev = new Map();                // addr -> value last shown: changes flash
    this.live = true;
    this.busy = false;
    this.timer = null;
    this.bodyCache = new Map();           // 'header:end' -> body address or null
    forth.on('state', s => { if (s === 'off' || s === 'lost') this.bodyCache.clear(); });
  }

  // what: a word, register, address or phrase (string), a Words item ({word}), a
  // debugger variable ({variable: {memoryReference}}), a number; none: HERE.
  async open(what) {
    let text = null;
    if (typeof what === 'number') text = '$' + hex(what);
    else if (typeof what === 'string') text = what;
    else if (what && what.word) text = what.word;
    else if (what && what.variable && what.variable.memoryReference) text = '$' + String(what.variable.memoryReference).replace(/^0x/i, '');
    else if (what && what.variable && /0x[0-9a-f]+/i.test(what.variable.value || '')) text = '$' + /0x([0-9a-f]+)/i.exec(what.variable.value)[1];
    if (!this.host) throw new Error('the Overview is not set up');
    await this.host.reveal();
    if (!this.timer) { this.timer = setInterval(() => this.tick(), 1000); if (this.timer.unref) this.timer.unref(); }
    if (text) await this.go(text).catch(e => this.post({ status: e.message, bad: true }));
    else await this.draw();
  }

  post(m) { if (this.host && this.host.open()) this.host.post(m); }

  // The debugger stopped: what is on screen may have changed.
  async stopped() { if (this.host && this.host.open()) await this.draw().catch(() => {}); }

  // ---- where the bytes come from ----
  source() {
    const ad = this.session && this.session.debug;
    if (ad && ad.halted && ad.d) {
      return {
        kind: 'probe', status: `halted${ad.where ? ' at ' + ad.where : ''} · via SWD`,
        read: (a, n) => ad.d.g.mem(a, n),
        write: (a, v) => { const b = Buffer.alloc(4); b.writeUInt32LE(u32(v)); return ad.d.g.writeMem(a, b); },
      };
    }
    const f = this.forth, link = f.link;
    if (link && f.state === 'ready' && link.interpreting) {
      return {
        kind: 'console', status: `${f.board || 'target'} running · via console`,
        read: (a, n) => link.locked(() => B.readMem(link, a, n)),
        cells: addrs => link.locked(() => B.readCells(link, addrs)),
        write: async (a, v) => { const r = await link.locked(() => link.exchange(`$${hex(v)} $${hex(a)} !`, 5000)); if (r.error !== null) throw new Error(`! ? ${B.throwText(r.error)}`); },
      };
    }
    if (link) return { kind: 'busy', status: f.state === 'busy' ? 'busy: executing' : 'a definition is open: end it with ;' };
    const fw = this.firmware && this.firmware();
    if (fw) {
      const rd = imageReader(fw, this.board());
      return { kind: 'image', status: `offline · image ${path.basename(fw)}`, read: async (a, n) => rd(a, n) };
    }
    return null;
  }

  board() { return this.forth.board && this.forth.board !== 'Host build' ? this.forth.board : (this.lang.board ? this.lang.board() : this.forth.board); }

  // Cells at these addresses: numbers (undefined where unknown)
  // Cells, as numbers (undefined: not read). In register space only known
  // registers are read, and not those that change when read (FIFOs), write-only
  // ones or a peripheral held in reset.
  async cells(src, addrs) {
    if (!addrs.length) return [];
    const rg = regArea(this.board());
    const blk = a => rg && rg.parts.find(q => a >= q.lo && a < q.hi);
    if (!rg || !addrs.some(a => blk(u32(a)))) return this.rawCells(src, addrs);
    const d = PD.load(this.board());
    const ok = new Map(), held = new Map();
    for (const a0 of addrs) {
      const a = u32(a0), p = blk(a);
      if (!p) { ok.set(a, true); continue; }
      const r = p.regs.find(x => u32(x.addr) === a);
      ok.set(a, !!r && !r.changesOnRead && r.access !== 'w');
      const rs = d && d.resets && d.resets.get(p.name);
      if (rs) held.set(p.name, rs);
    }
    const rsAddrs = [...new Set([...held.values()].map(x => u32(x.addr)))];
    const rsVals = new Map(rsAddrs.map((a, i) => [a, null]));
    if (rsAddrs.length) (await this.rawCells(src, rsAddrs)).forEach((v, i) => rsVals.set(rsAddrs[i], v));
    for (const a0 of addrs) {
      const a = u32(a0), p = blk(a), rs = p && held.get(p.name);
      if (!rs) continue;
      const v = rsVals.get(u32(rs.addr));
      if (v === undefined || v === null || ((v >>> rs.bit) & 1)) ok.set(a, false);
    }
    const safe = addrs.map(u32).filter(a => ok.get(a));
    const vals = safe.length ? await this.rawCells(src, safe) : [];
    const got = new Map(safe.map((a, i) => [a, vals[i]]));
    return addrs.map(a => got.get(u32(a)));
  }

  // n bytes from addr; in register space through cells(), so unsafe registers are not read
  async bytesSafe(src, addr, n) {
    const rg = regArea(this.board());
    if (!rg || !rg.parts.some(q => addr < q.hi && addr + n > q.lo)) return src.read(addr, n);
    const lo = addr & ~3, as = [];
    for (let a = lo; a < addr + n; a += 4) as.push(u32(a));
    const vs = await this.cells(src, as), out = [];
    vs.forEach(v => { for (let k = 0; k < 4; k++) out.push(v === undefined ? null : (v >>> (8 * k)) & 0xFF); });
    return out.slice(addr - lo, addr - lo + n);
  }

  async rawCells(src, addrs) {
    if (!addrs.length) return [];
    if (src.cells) return src.cells(addrs.map(u32));
    const out = [];
    for (const a of addrs) {
      const b = await src.read(a, 4);
      out.push(b.length < 4 || [...b].some(x => x === null) ? undefined : u32(b[0] | b[1] << 8 | b[2] << 16 | b[3] << 24));
    }
    return out;
  }

  // What the labels need: {recs, alias, builtins, regs, kcells, here, board, dict}
  async context(src) {
    const f = this.forth, board = this.board();
    const ad = this.session && this.session.debug;
    const link = f.link;
    let builtins = new Map();
    if (link && link.biAddrs) builtins = link.biAddrs;
    else if (src && src.kind === 'console') { try { builtins = await link.locked(() => B.builtinAddrs(link)); } catch { /* without them */ } }
    else if (ad && ad.d && ad.d.builtins) builtins = ad.d.builtins;
    const alias = (link && link.codeAlias) || (ad && ad.d && ad.d.alias) || 0;
    const live = src && (src.kind === 'console' || src.kind === 'probe');
    const recs = live ? records(f.heads, f.here) : [];
    const m = MAPS[board];
    const dr = m && m.regions.find(r => r[2] === 'RAM: the dictionary');
    return {
      recs, alias, builtins, board, here: live ? f.here : null,
      regs: I.regNames(this.lang.index()), kcells: kernelCells(board),
      dict: dr ? { lo: dr[0], hi: dr[1] } : null,
    };
  }

  // Each record's body (CREATE, VARIABLE): read the cells that would point at it.
  async bodies(src, ctx, recs) {
    for (const r of recs) { const k = `${r.h}:${r.hi}`; if (this.bodyCache.has(k)) r.body = this.bodyCache.get(k); }
    const want = [];
    for (const r of recs) if (r.body === undefined) for (const [k, bo] of BODY_AT) if (r.lo + bo <= r.hi) want.push(r.lo + k);
    const vals = await this.cells(src, [...new Set(want)]);
    const at = new Map([...new Set(want)].map((a, i) => [a, vals[i]]));
    for (const r of recs) if (r.body === undefined) { r.body = bodyOf(r, a => at.get(a)); this.bodyCache.set(`${r.h}:${r.hi}`, r.body); }
    // the same records in the context, for labels
    for (const r of ctx.recs) { const s = recs.find(x => x.h === r.h); if (s) r.body = s.body; }
  }

  // ---- the address box ----
  resolve(text, ctx) {
    const ix = this.lang.index();
    const ad = this.session && this.session.debug;
    const mine = n => ctx.recs.slice().reverse().find(r => r.name.toUpperCase() === n.toUpperCase());
    const name = t => {
      const u = t.toUpperCase();
      if (u === 'HERE') return ctx.here !== null ? ctx.here : null;
      if (ad && ad.halted && ad.regs) {
        const r = { TOS: 'r6', PSP: 'r5', RSP: 'sp', PC: 'pc', SP: 'sp' }[u] || t.toLowerCase();
        if (r in ad.regs) return u32(ad.regs[r]);
      }
      const w = mine(t);
      if (w) return w.body !== null && w.body !== undefined ? w.body : w.h;      // what it gives: a VARIABLE its body
      for (const [a, n] of ctx.kcells) if (n.split(' ')[0].toUpperCase() === u) return a;
      for (const [a, n] of ctx.builtins) if (n.toUpperCase() === u) return a;
      const c = ix.classify(t, 10);
      if (c.kind === 'register') return u32(c.reg.addr);
      if (c.kind === 'periph') return u32(c.periph.base);
      return null;
    };
    const tick = t => {
      const w = mine(t);
      if (w) return u32(w.lo + ctx.alias);
      for (const [a, n] of ctx.builtins) if (n.toUpperCase() === t.toUpperCase()) return a;
      return null;
    };
    return evaluate(text, name, tick);
  }

  async go(text) {
    const src = this.source();
    const ctx = await this.context(src);
    if (src && src.kind !== 'image' && ctx.recs.length) await this.bodies(src, ctx, ctx.recs);
    const a = this.resolve(text, ctx);
    if (this.addr !== null) this.back.push({ lens: this.lens, addr: this.addr, target: this.target, text: this.text });
    if (this.back.length > 50) this.back.shift();
    this.text = text; this.target = a; this.recPage = 0;
    // a word's record: the Forth lens; a register or anything outside your words: cells
    const inDict = ctx.recs.some(r => a >= r.h && a < r.hi);
    const ix = this.lang.index().classify(text.trim(), 10);
    if (ix.kind === 'register' || ix.kind === 'periph') this.lens = 'cells';
    else if (this.lens === 'forth' && !inDict) this.lens = 'cells';
    this.addr = this.pageOf(a);
    await this.draw();
  }

  pageOf(a) {
    if (this.lens === 'code') return u32(a & ~1);
    if (this.lens === 'bytes') return u32(a & ~15);
    if (this.lens === 'cells') return u32(a & ~3);
    return u32(a);
  }

  async message(m) {
    if (m.go !== undefined) return this.go(m.go);
    if (m.lens) {
      this.lens = m.lens;
      if (this.addr !== null) this.addr = this.pageOf(this.target !== null ? this.target : this.addr);
      if (m.quiet) return;
      return this.draw();
    }
    if (m.page) {
      const step = { cells: CELLS, bytes: BYTES, code: CODE }[this.lens];
      if (step && this.addr !== null) this.addr = u32(this.addr + m.page * step);
      if (this.lens === 'forth') this.recPage = (this.recPage || 0) + m.page;
      return this.draw();
    }
    if (m.goto !== undefined) return this.go('$' + hex(m.goto));
    if (m.area) {
      const ar = m.area === 'Peripherals' ? regArea(this.board()) : areas(this.board()).find(a => a.name === m.area);
      if (!ar) return;
      const was = this.lastIn && this.lastIn[m.area];
      const start = ar.parts.find(q => !q.gap && shortName(q.name) === (m.area === 'RAM' ? 'dictionary' : 'kernel')) || ar.parts.find(q => !q.gap);
      return this.go('$' + hex(was !== undefined ? was : start.lo));
    }
    if (m.map) return this.vscode.commands.executeCommand('forth.overview', 'Map');
    if (m.back) {
      const b = this.back.pop();
      if (b) Object.assign(this, b);
      return this.draw();
    }
    if (m.pin !== undefined) { if (!this.pins.includes(m.pin)) this.pins.push(m.pin); return this.draw(); }
    if (m.unpin !== undefined) { this.pins = this.pins.filter(a => a !== m.unpin); return this.draw(); }
    if (m.live !== undefined) { this.live = m.live; return this.draw(); }
    if (m.inspect) return this.vscode.commands.executeCommand('forth.inspect', m.inspect);
    if (m.copy !== undefined) { await this.vscode.env.clipboard.writeText('$' + hex8(m.copy)); return; }
    if (m.edit !== undefined) {
      const v = evaluate(m.value, () => null, () => null);
      const src = this.source();
      if (!src || !src.write) throw new Error('not written: no target is connected');
      await src.write(m.edit, v);
      return this.draw();
    }
    if (m.draw) return this.draw();
  }

  // every second: the rows on screen again, when the board is idle and the panel shown
  async tick() {
    if (!this.host || !this.host.shown() || !this.live || this.busy || this.editing) return;
    const src = this.source();
    if (!src || src.kind !== 'console') return;
    await this.draw({ quiet: true }).catch(() => {});
  }

  // ---- drawing ----
  async draw({ quiet = false } = {}) {
    if (!this.host || !this.host.open()) return;
    // drawing already: draw again after it, and resolve when that one is done
    if (this.busy) { this.again = true; return this.waiting || (this.waiting = new Promise(res => { this.wake = res; })); }
    this.busy = true;
    try {
      const src = this.source();
      const board = this.board();
      const ctx = await this.context(src);
      const rg = this.target === null ? null : regArea(board);
      const ar = this.target === null ? null : (rg && rg.parts.some(q => !q.gap && this.target >= q.lo && this.target < q.hi)) ? rg : areas(board).find(a => a.name !== 'Peripherals' && this.target >= a.lo && this.target < a.hi);
      if (ar) (this.lastIn = this.lastIn || {})[ar.name] = this.target;
      // the Code lens only where there is code: not registers, tables, stacks or buffers
      const part = ar && ar.parts.find(q => this.target >= q.lo && this.target < q.hi);
      const noCode = !!(ar && (ar.name === 'Peripherals' || !part || part.gap || !CODE_PARTS.test(shortName(part.name))));
      if (noCode && this.lens === 'code') { this.lens = 'cells'; this.addr = null; }
      const top = { map: mapHtml(board, ctx, this.target), lens: this.lens, live: this.live, text: this.text, nocode: noCode };
      if (!src || src.kind === 'busy') {
        this.post({ ...top, status: src ? src.status : 'not connected, and there is no firmware file for this board', bad: !src, ...(src ? {} : { main: '', pins: '', info: '' }) });
        return;
      }
      if (ctx.recs.length && src.kind !== 'image') await this.bodies(src, ctx, ctx.recs);
      if (this.addr === null) this.addr = this.pageOf(this.target === null ? (ctx.here !== null ? ctx.here : (ctx.recs[0] ? ctx.recs[0].h : 0x20000000)) : this.target);
      const seen = new Map();
      const main = await this[LENS_FN[this.lens]](src, ctx, seen);
      const pins = await this.pinsHtml(src, ctx, seen);
      const info = await this.infoHtml(src, ctx).catch(() => '');
      this.prev = new Map([...this.prev, ...seen]);
      if (this.prev.size > 4000) this.prev = new Map(seen);
      this.post({ ...top, status: src.status, main, pins, info, quiet, read: Date.now() });
    } finally {
      this.busy = false;
      if (this.again) {
        const wake = this.wake;
        this.again = false; this.waiting = null; this.wake = null;
        setTimeout(() => this.draw().catch(() => {}).then(wake), 0);
      }
    }
  }

  changed(a, v, seen) {
    const was = this.prev.get(a);
    seen.set(a, v);
    return was !== undefined && v !== undefined && was !== v;
  }

  cellRow(a, v, ctx, seen, { pinned = false } = {}) {
    const lab = v === undefined ? null : labelOf(v, ctx);
    const reg = regionOf(this.board(), a), own0 = ownerOf(a, ctx), own = reg && own0 === shortName(reg) ? '' : own0;
    const chg = this.changed(a, v, seen) ? ' chg' : '';
    const hit = this.target !== null && a === this.target ? ' hit' : '';
    const val = v === undefined ? '<span class="meta">--------</span>' : `$${hex8(v)}`;
    const dec = v === undefined ? '' : String(v | 0);
    const link = lab ? `<a class="${lab.weak ? 'weak' : ''}" data-goto="${lab.to}">${esc(lab.text)}</a>` : '';
    return `<tr class="${hit}"><td class="a"><a data-goto="${a}">${hex8(a)}</a></td><td class="v${chg}" data-edit="${a}" title="Double-click to change">${val}</td><td class="d">${dec}</td><td>${link}</td><td class="meta">${esc(own)}</td>`
      + `<td class="pin"><a data-${pinned ? 'unpin' : 'pin'}="${a}" title="${pinned ? 'Unpin' : 'Pin: keep this cell in view'}">${pinned ? '✕' : '📌'}</a></td></tr>`;
  }

  async pinsHtml(src, ctx, seen) {
    if (!this.pins.length) return '';
    const vals = await this.cells(src, this.pins);
    return `<h3>Pinned</h3><table>${this.pins.map((a, i) => this.cellRow(a, vals[i], ctx, seen, { pinned: true })).join('')}</table>`;
  }

  // Forth: the dictionary as records
  async lensForth(src, ctx, seen) {
    const recs = ctx.recs;
    if (!recs.length) return `<p class="meta">${src.kind === 'image' ? 'The firmware file does not hold the dictionary. Connect the target to show it.' : 'The dictionary is empty. Send a file, or define a word at the console.'}</p>`;
    // the page holding the target, else the newest words
    let at = this.target === null ? -1 : recs.findIndex(r => this.target >= r.h && this.target < r.hi);
    if (at < 0) at = recs.length - 1;
    const base = Math.max(0, Math.min(recs.length - RECS, at - Math.floor(RECS / 2)));
    const first = Math.max(0, Math.min(recs.length - 1, base + (this.recPage || 0) * RECS));
    const page = recs.slice(first, first + RECS);
    const want = [];
    for (const r of page) if (r.body !== null && r.body !== undefined) for (let a = r.body; a < Math.min(r.hi, r.body + 16); a += 4) want.push(a);
    const vals = await this.cells(src, want);
    const at4 = new Map(want.map((a, i) => [a, vals[i]]));
    const ix = this.lang.index();
    const rows = page.map(r => {
      const def = ix.word(r.name);
      const kind = r.body !== null ? (r.hi - r.body === 4 ? 'VARIABLE' : 'CREATE') : def && /CONSTANT/.test(def.stack) ? 'CONSTANT' : ':';
      let body = '';
      if (r.body !== null) {
        const n = (r.hi - r.body) >> 2;
        const cs = [];
        for (let a = r.body; a < Math.min(r.hi, r.body + 16); a += 4) {
          const v = at4.get(a);
          const chg = this.changed(a, v, seen) ? ' chg' : '';
          const lab = v === undefined ? null : labelOf(v, ctx);
          cs.push(`<span class="v${chg}" data-edit="${a}" title="${lab ? esc(lab.text) + ' · ' : ''}double-click to change">${v === undefined ? '?' : kind === 'VARIABLE' ? String(v | 0) + ` <span class="meta">$${hex(v)}</span>` : '$' + hex(v)}</span>`);
        }
        body = cs.join(' ') + (n > 4 ? ` <span class="meta">… ${n} cells</span>` : '');
      }
      const dup = recs.filter(x => x.name.toUpperCase() === r.name.toUpperCase());
      const older = dup.length > 1 && dup[dup.length - 1] !== r ? ' <span class="warn">older copy</span>' : '';
      const hit = this.target !== null && this.target >= r.h && this.target < r.hi ? ' hit' : '';
      return `<tr class="${hit}"><td class="a"><a data-goto="${r.h}" data-lens="cells">${hex8(r.h)}</a></td><td class="f"><a data-inspect="${esc(r.name)}">${esc(r.name)}</a>${older}</td>`
        + `<td class="meta">${kind}</td><td class="d">${r.lo - r.h} + ${(r.body !== null ? r.body : r.hi) - r.lo}${r.body !== null ? ' + ' + (r.hi - r.body) : ''}</td><td>${body}</td></tr>`;
    }).join('');
    const nav = `<div class="meta">words ${first + 1}–${first + page.length} of ${recs.length}, oldest first · sizes: header + code (+ body), bytes</div>`;
    return `${nav}<table><tr><th>Header</th><th>Word</th><th>Kind</th><th>Bytes</th><th>Body</th></tr>${rows}</table>`;
  }

  // Cells: 32-bit values, labelled
  async lensCells(src, ctx, seen) {
    const addrs = [];
    for (let a = this.addr; a < this.addr + CELLS; a += 4) addrs.push(u32(a));
    const vals = await this.cells(src, addrs);
    const heads = new Map(ctx.recs.map(r => [r.h, r]));
    const rows = addrs.map((a, i) => {
      const h = heads.get(a);
      const sep = h ? `<tr class="sep"><td colspan="6"><a data-inspect="${esc(h.name)}">${esc(h.name)}</a></td></tr>` : '';
      return sep + this.cellRow(a, vals[i], ctx, seen);
    }).join('');
    return `<table><tr><th>Address</th><th>Value</th><th>Decimal</th><th>Points at</th><th>Symbol</th><th></th></tr>${rows}</table>`;
  }

  // Bytes: hex and ASCII
  async lensBytes(src, ctx, seen) {
    const raw = await this.bytesSafe(src, this.addr, BYTES);
    const rows = [];
    for (let o = 0; o < BYTES; o += 16) {
      const a = u32(this.addr + o);
      const bs = [...raw].slice(o, o + 16);
      const cells = [];
      for (let k = 0; k < 16; k += 4) {
        const q = bs.slice(k, k + 4);
        const v = q.some(x => x === null || x === undefined) ? undefined : u32(q[0] | q[1] << 8 | q[2] << 16 | q[3] << 24);
        const chg = this.changed(a + k, v, seen) ? ' chg' : '';
        cells.push(`<span class="${chg}">${q.map((b, j) => `<i class="${partOf(a + k + j, ctx, this.target)}">${b === null || b === undefined ? '--' : b.toString(16).toUpperCase().padStart(2, '0')}</i>`).join(' ')}</span>`);
      }
      const asc = bs.map(b => (b !== null && b !== undefined && b >= 0x20 && b < 0x7F ? esc(String.fromCharCode(b)) : '<span class="meta">.</span>')).join('');
      const hit = this.target !== null && this.target >= a && this.target < a + 16 ? ' hit' : '';
      const starts = ctx.recs.filter(r => r.h >= a && r.h < a + 16).map(r => `<a data-inspect="${esc(r.name)}">${esc(r.name)}</a>`).join(' ');
      rows.push(`<tr class="${hit}"><td class="a"><a data-goto="${a}" data-lens="cells">${hex8(a)}</a></td><td class="hx">${cells.join('  ')}</td><td class="asc">${asc}</td><td class="f">${starts}</td></tr>`);
    }
    const coloured = ctx.recs.some(r => r.hi > this.addr && r.h < this.addr + BYTES);
    const key = coloured ? '<div class="bkey meta"><span><i class="sw p-link"></i>link</span><span><i class="sw p-name"></i>length and name</span><span><i class="sw p-code"></i>code</span><span><i class="sw p-other"></i>other words</span></div>' : '';
    return `${key}<table class="bytes"><tr><th>Address</th><th>00 01 02 03  04 05 06 07  08 09 0A 0B  0C 0D 0E 0F</th><th>ASCII</th><th>Word</th></tr>${rows.join('')}</table>`;
  }

  // The right-hand panel: what the address shown is, and the word it is in
  async infoHtml(src, ctx) {
    const a = this.target;
    if (a === null) return '';
    const board = this.board(), row = (k, v) => `<tr><td class="k">${k}</td><td>${v}</td></tr>`;
    const out = [];
    const reg = regionOf(board, a);
    const m = MAPS[board], r = m && m.regions.find(([lo, hi]) => lo <= u32(a) && u32(a) < hi);
    if (reg) out.push(row('region', esc(shortName(reg) === 'dictionary' ? 'user dictionary' : shortName(reg))));
    if (r) out.push(row('offset', `<span class="mono">+$${(u32(a) - r[0]).toString(16).toUpperCase()}</span>`));
    // the bytes at the address, read four ways
    const dec = [];
    if (src && src.kind !== 'busy') {
      const raw = await src.read(u32(a & ~1), 4).catch(() => null);
      if (raw && ![...raw].some(b => b === null || b === undefined)) {
        const b = Buffer.from(raw), v = b.readUInt32LE(0) >>> 0;
        dec.push(row('cell', `<span class="mono">$${hex8(v)}</span>`), row('signed', `<span class="mono">${(v | 0).toLocaleString('en-GB')}</span>`),
          row('halfword', `<span class="mono">$${b.readUInt16LE(0).toString(16).toUpperCase().padStart(4, '0')}</span>`));
        const ins = this.forth.board !== 'Host build' && CODE_AT(a, board, ctx) ? decode(b, u32(a & ~1))[0] : null;
        if (ins) dec.push(row('Thumb-2', `<span class="mono ins">${esc(T.rename(ins[2]))}</span>`));
      }
    }
    const w = ctx.recs.find(x => a >= x.h && a < x.hi);
    if (w) out.push(row('in word', `<a data-inspect="${esc(w.name)}">${esc(w.name)}</a>, ${a >= w.lo ? `code +${a - w.lo}` : 'header'}`));
    const acts = `<div class="bacts">${w ? `<button data-inspect="${esc(w.name)}">Inspect ${esc(w.name)}</button>` : ''}<button data-copy="${u32(a)}">Copy address</button></div>`;
    return `<h4 class="mono">$${hex8(a)}</h4><table class="kv">${out.join('')}</table>${dec.length ? `<h3>Decode at cursor</h3><table class="kv">${dec.join('')}</table>` : ''}${acts}`;
  }

  // Code: Thumb disassembly with Forth names
  async lensCode(src, ctx) {
    const raw = await src.read(this.addr, CODE);
    if ([...raw].some(b => b === null || b === undefined)) return '<p class="meta">There is no known code at this address.</p>';
    if (this.forth.board === 'Host build') return '<p class="meta">The host build compiles token code, not Thumb-2. Choose Cells or Bytes.</p>';
    const names = new Map(ctx.builtins);
    for (const r of ctx.recs) names.set(u32(r.lo + ctx.alias), r.name);
    const starts = new Map(ctx.recs.map(r => [u32(r.lo + ctx.alias), r.name]));
    const rows = decode(Buffer.from(raw), this.addr).map(([a, hx, ins]) => {
      const t = /\bbl\s+0x([0-9a-f]+)/.exec(ins);
      const to = t ? parseInt(t[1], 16) : null;
      const called = to !== null ? names.get(to) : null;
      const sep = starts.has(a) ? `<tr class="sep"><td colspan="4"><a data-inspect="${esc(starts.get(a))}">${esc(starts.get(a))}</a></td></tr>` : names.has(a) ? `<tr class="sep"><td colspan="4">kernel: ${esc(names.get(a))}</td></tr>` : '';
      const hit = this.target !== null && a === (this.target & ~1) ? ' hit' : '';
      return `${sep}<tr class="${hit}"><td class="a">${hex8(a)}</td><td class="meta">${esc(hx)}</td><td>${esc(T.rename(ins))}</td><td class="f">${called ? `<a data-inspect="${esc(called)}">${esc(called)}</a>` : to !== null ? `<a data-goto="${to}" data-lens="code">$${hex8(to)}</a>` : ''}</td></tr>`;
    }).join('');
    return `<table><tr><th>Address</th><th>Bytes</th><th>Instruction</th><th>Calls</th></tr>${rows}</table>`;
  }
}

// The part of a dictionary word a byte is in, for the Bytes lens: its link (the
// header's first cell), length and name, code of the word shown; another word's;
// or none ('').
function partOf(a, ctx, target) {
  a = u32(a);
  const w = ctx.recs.find(x => a >= x.h && a < x.hi);
  if (!w) return '';
  if (target !== null && target !== undefined && !(target >= w.h && target < w.hi)) return 'p-other';
  if (a < w.h + 4) return 'p-link';
  if (a < w.lo) return 'p-name';
  return 'p-code';
}

// Whether an address is in a region that holds code (the Code lens's test)
function CODE_AT(a, board, ctx) {
  const m = MAPS[board], r = m && m.regions.find(([lo, hi]) => lo <= u32(a) && u32(a) < hi);
  if (ctx.recs.some(x => a >= x.lo && a < x.hi)) return true;
  return !!(r && CODE_PARTS.test(shortName(r[2])));
}

// ---- above the rows: RAM / Flash / Registers, and the region of the address shown (HTML) ----

function mapHtml(board, ctx, target) {
  const as = areas(board);
  if (!as.length) return '<p class="meta">There is no memory map for this board.</p>';
  const rg = regArea(board);
  const has = t => t !== null && t !== undefined;
  const inRegs = has(target) && rg && rg.parts.some(q => !q.gap && target >= q.lo && target < q.hi);
  const ar = !has(target) ? null : inRegs ? rg : as.find(a => a.name !== 'Peripherals' && target >= a.lo && target < a.hi);
  const ORDER = { RAM: 0, Flash: 1, Peripherals: 2 };
  const tabs = [...as.filter(a => a.name !== 'Peripherals'), ...(rg ? [rg] : [])].sort((x, y) => (ORDER[x.name] ?? 9) - (ORDER[y.name] ?? 9));
  const sw = `<span class="tabs">${tabs.map(a => `<button data-area="${a.name}" class="${ar && ar.name === a.name ? 'on' : ''}">${a.name === 'Peripherals' ? 'Registers' : a.name}</button>`).join('')}</span>`;
  const p = ar && ar.parts.find(q => target >= q.lo && target < q.hi);
  let where = '';
  if (p && inRegs) {
    const r = p.regs.find(x => x.addr === target) || p.regs.find(x => target >= x.addr && target < x.addr + 4);
    where = `<div class="where"><b>${esc(p.label)}${r ? '.' + esc(r.name) : ''}</b> <span class="meta mono">$${hex8(r ? r.addr : p.lo)}</span></div>`;
  } else if (p) {
    const name = p.gap ? 'unused ' + ar.name : shortName(p.name) === 'dictionary' ? 'user dictionary' : shortName(p.name);
    where = `<div class="where"><b>${esc(name)}</b> <span class="meta"><span class="mono">$${hex8(p.lo)}</span> to <span class="mono">$${hex8(p.hi - 1)}</span> · ${size(p.hi - p.lo)}</span></div>`;
  }
  return `<div class="strip"><div class="shead">${sw}</div>${where}</div>`;
}

// The chip's registers as an area: one block per peripheral (from the SVD data),
// neighbours side by side (the space between is left out). null without register data.
function regArea(board) {
  let d = null;
  try { d = PD.load(board); } catch { d = null; }
  if (!d || !d.list || !d.list.length) return null;
  const ps = [...d.list].sort((a, b) => a.base - b.base);
  const parts = [];
  ps.forEach((p, k) => {
    const top = p.regs.reduce((m, r) => Math.max(m, r.addr + 4), p.base + 4);
    const next = ps[k + 1] ? ps[k + 1].base : Infinity;
    const hi = Math.min(next, p.base + Math.ceil((top - p.base) / 0x1000) * 0x1000);
    parts.push({ name: p.name, label: p.name, kind: 'per', lo: p.base, hi, regs: p.regs });
  });
  return { name: 'Peripherals', lo: parts[0].lo, hi: parts[parts.length - 1].hi, parts };
}

// A region's name in a word or two, for the legend (the full one is its tooltip).
const SHORT = [
  [/^flash: boot/, 'boot'], [/^flash: the kernel/, 'kernel'], [/register table/, 'register table'],
  [/SAVE area/, 'save area'], [/vector table/, 'vector table'], [/kernel's code and constants/, 'kernel (exe)'],
  [/last fault/, 'fault log'], [/^RAM: IPSR/, 'IPSR'], [/interrupt handlers/, 'interrupt handlers'],
  [/error recovery/, 'recovery point'], [/the dictionary$/, 'dictionary'], [/^RAM: kernel variables/, 'kernel: variables'],
  [/pointer to the kernel variables/, 'kernel: varpointer'], [/the data stack$/, 'data stack'],
  [/characters dropped/, 'previous input'], [/something printed/, 'current input'], [/receive buffer/, 'UART RX buffer'],
  [/free, then the return stack/, 'FREE'], [/^RAM: free$/, 'FREE'], [/the return stack \(/, 'return stack'], [/call_bi/, 'call_bi'], [/call_blk/, 'call_blk'],
  [/assembler block/, 'assembler block'], [/drivers block/, 'drivers block'],
];
function shortName(name) {
  for (const [rx, s] of SHORT) if (rx.test(name)) return s;
  return name.replace(/^(flash|RAM): (the )?/, '').replace(/\s*[(,].*$/, '');
}

function kindOf(name) {
  if (/register table|assembler block|drivers block|system block/.test(name)) return 'tab';   // the flash blocks: teal (first: the system block's name says SAVE)
  if (/dictionary|SAVE/.test(name)) return 'dict';
  if (/^RAM: free/.test(name)) return 'free';           // "free, then the return stack": free first
  if (/stack/.test(name)) return 'stack';
  if (/kernel|boot|vector/.test(name)) return 'kern';
  if (/peripheral/.test(name)) return 'per';
  return 'other';
}

function size(n) {
  if (n >= 1 << 20) return `${(n / (1 << 20)).toFixed(n % (1 << 20) ? 1 : 0)} MB`;
  if (n >= 1024) return `${(n / 1024).toFixed(n % 1024 ? 1 : 0)} KB`;
  return `${n} B`;
}

module.exports = { Memory, mapHtml, shortName, kindOf, areas, regionOf, records, bodyOf, labelOf, ownerOf, evaluate, budget, imageReader, kernelCells };
