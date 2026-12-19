// overview.js - one panel with tabs as the place to start
// (dev/design/todo-ui-ideas.md; the look: the panel mockups): Words, Memory, Inspect
// and Pins.
// Colours: the mockups' accent and region colours; the theme's for the rest.
'use strict';
const WG = require('./wordgroups');
const fs = require('fs');
const path = require('path');
const M = require('./memory');
const I = require('./inspect');
const { usedBy } = require('./inspector');
const B = require('./board');
const live = require('./live');
const PD = require('./periphdata');
const { readPico2, PICO2 } = require('./boardpic');
const P = require('./probe');
const PV = require('./periphview');
const LIVE = ['Pins', 'Analog', 'PWM', 'Buses'];     // the tabs that read the board while shown
const { nonce } = require('./views');
const BOARDS = require('../boards');
const MAPS = BOARDS.maps;
const Img = require('./image');
const BUILTINS = require('../data/builtins.json');

const hex8 = v => (v >>> 0).toString(16).toUpperCase().padStart(8, '0');
function size(n) {
  if (n >= 1 << 20) return `${(n / (1 << 20)).toFixed(n % (1 << 20) ? 1 : 0)} MB`;
  if (n >= 1024) return `${(n / 1024).toFixed(n % 1024 ? 1 : 0)} KB`;
  return `${n} B`;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
const hx = v => '$' + (v >>> 0).toString(16).toUpperCase();
const DS_CELLS = 64;          // the kernel's data stack (src/forth.h)
// the built-in words, once: [{name, stack, help, group}]
const BUILT = Object.entries(BUILTINS).map(([name, v]) => ({ name, stack: v[0], help: v[1], group: v[2] }));

// The definition of name in text, when text holds others too; else text as it is
function oneDefinition(text, name) {
  const lines = text.split('\n');
  const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp('(^|\\s):\\s+' + esc + '(\\s|$)', 'i').exec(lines[0]);
  if (!m) {
    // made by a defining word, several to a line two spaces apart: 12 reg: r12  13 reg: sp
    if (lines.length !== 1) return text;
    const seg = lines[0].split(/\s{2,}/).find(p => { const t = p.trim().split(/\s+/); return t.length > 1 && t[t.length - 1].toUpperCase() === name.toUpperCase(); });
    return seg ? seg.trim() : text;
  }
  const start = m.index + m[1].length;
  const end = /\s;(\s|$)/.exec(lines[0].slice(start));
  if (lines.length === 1 && end) return lines[0].slice(start, start + end.index + 2);
  lines[0] = ' '.repeat(start) + lines[0].slice(start);
  return lines.join('\n');
}

class Overview {
  constructor(vscode, forth, lang, memory) {
    this.vscode = vscode; this.forth = forth; this.lang = lang; this.memory = memory;
    this.panel = null;
    this.deepest = 0;          // deepest data stack seen since connecting (by the extension's reads)
    this.pinsOn = false; this.paused = false; this.cfg = null; this.cfgAt = 0; this.sent = ''; this.probeRetry = 0; this.liveTab = null;
    this.lv = { on: [0, 1, 2], win: 5, all: false, run: false, samples: [], cs: null, why: null, rate: 0 };
    forth.on('state', s => { if (s === 'off' || s === 'lost') { this.deepest = 0; this.rdeep = 0; this.cfg = null; this.postCfg(); } this.draw(); });
    forth.on('changed', () => this.draw());
    // the memory browser (memory.js) draws into the Memory tab
    if (memory) memory.host = {
      open: () => !!this.panel,
      shown: () => !!(this.panel && this.panel.visible !== false && this.liveTab === 'Memory'),
      post: m => { if (this.panel) this.panel.webview.postMessage({ mem: m }); },
      reveal: () => this.open('Memory'),
    };
  }

  // tab: the one to show; word: a word to inspect there; view: Traces or Board on Pins
  open(tab, word, view) {
    const vscode = this.vscode;
    this.want = typeof tab === 'string' ? { show: tab, word: word || null, view: view || null } : null;
    if (this.panel) { this.panel.reveal(); if (this.want) this.panel.webview.postMessage(this.want); return this.draw(); }
    this.panel = vscode.window.createWebviewPanel('forth.overview', 'littleFORTH', vscode.ViewColumn.Beside, { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [vscode.Uri.file(MEDIA)] });
    this.panel.onDidDispose(() => { this.panel = null; this.sent = ''; this.wgKey = null; });
    if (this.panel.onDidChangeViewState) this.panel.onDidChangeViewState(() => { this.pinLoop(); this.liveLoop(); });
    this.panel.webview.onDidReceiveMessage(m => {
      if (m.mem) return this.memory && this.memory.message(m.mem).catch(e => this.memory.post({ status: e.message, bad: true }));
      if (m.ready) { this.wgKey = null; this.panel.webview.postMessage({ builtins: BUILT.filter(b => BOARDS.inKernel(b.name, this.forth.board, BUILTINS)), layout: PICO2 }); if (this.want) this.panel.webview.postMessage(this.want); this.draw(); }
      else if (m.inspect) this.inspect(m.inspect).catch(() => {});
      else if (m.regfield) { const r = m.regfield; this.reg.writeField(r.name, r).then(() => this.inspect(r.name)).catch(() => {}); }
      else if (m.tab !== undefined) { this.pinsOn = m.tab === 'Pins'; this.liveTab = m.tab; this.cfgAt = 0; this.pinLoop(); this.liveLoop(); if (m.tab === 'Memory' && this.memory) this.memory.draw().catch(() => {}); }
      else if (m.lv) { Object.assign(this.lv, m.lv); this.liveLoop(); }
      else if (m.pause !== undefined) { this.paused = m.pause; this.pinLoop(); }
      else if (m.drive !== undefined) this.drive(m.drive).catch(() => {});
      else if (m.ctrl !== undefined) this.panel.webview.postMessage({ show: 'Inspect', word: `IO_BANK0.GPIO${m.ctrl}_CTRL` });
      else if (m.memory !== undefined) vscode.commands.executeCommand('forth.memory', m.memory);
      else if (m.source) this.goSource(m.source);
      else if (m.arm) vscode.commands.executeCommand('forth.armManual', m.arm);
      else if (m.ds) vscode.commands.executeCommand('forth.datasheet', m.ds);
      else if (m.url && /^https:\/\//.test(m.url)) vscode.env.openExternal(vscode.Uri.parse(m.url));
    });
    this.panel.webview.html = page(vscode, this.panel.webview);
  }

  // a file's path as the workspace shows it; outside the workspace, its name
  rel(p) {
    const w = this.vscode.workspace, r = w.asRelativePath ? w.asRelativePath(p, false) : p;
    return /^([a-z]:)?[\\/]/i.test(r) ? r.split(/[\\/]/).pop() : r;
  }

  // A word as written and as it is on the board, for the Inspect tab
  async inspect(name) {
    const f = this.forth, ix = this.lang.index();
    this.reg = this.reg || new (require('./inspector').Inspector)(this.vscode, f, this.lang);
    const r = await this.reg.regData(name);
    if (r) { if (this.panel) this.panel.webview.postMessage({ inspect: { register: true, ...r } }); return; }
    let w;
    try {
      w = f.connected
        ? await f.job(link => I.inspect(name, { link, index: ix, board: f.board, lineMap: f.lineMap }))
        : await I.inspect(name, { link: null, index: ix });
    } catch (e) {
      w = { name: name.toUpperCase(), kind: '', stack: '', rows: [], calls: [], why: `not read: ${e.message}` };
    }
    const src = w.source;
    // an assembler word (lib/thumb2/asm.fth): which part it is and what it does (asmdoc.js)
    let asm = (src ? /asm\.fth$/i.test(src.path || '') : w.firmware) ? require('./asmdoc').lookup(name) : null;
    if (asm && asm.part === 'instruction') asm = { ...asm, ...require('./isa').page(asm) };   // its bits and what it does
    // compiled into the firmware there is no line map: show this definition only, not
    // the others on its line (: add,   0 0 addsub ;   : adds,  0 1 addsub ;)
    if (src && w.firmware) src.text = oneDefinition(src.text, w.name);
    const rows = (w.rows || []).map(r => ({
      addr: r.addr, off: r.addr - w.lo, hex: r.hex, n: r.hex.replace(/\s/g, '').length / 2, ins: r.ins, forth: r.forth || '',
      line: src && r.line !== null && r.line !== undefined && r.line - 1 >= src.first ? r.line - 1 - src.first : null,   // the line map counts from 1, src.first from 0
    }));
    const inl = [...new Set(rows.filter(r => /\(inline\)/.test(r.forth)).map(r => r.forth.replace(/\s*\(inline\)$/, '')))];
    if (!this.panel) return;
    this.panel.webview.postMessage({ inspect: {
      name: w.name, kind: w.kind, stack: w.stack || '', help: w.help || '', group: w.group || '', why: w.why || '',
      source: src ? { text: src.text, file: this.rel(src.path), line: src.line + 1, first: src.first + 1 } : null,
      header: w.header === undefined ? null : hex8(w.header), lo: w.lo === undefined ? null : hex8(w.lo), size: w.lo === undefined ? null : w.hi - w.lo,
      older: w.older || 0, calls: w.calls || [], inlined: inl, firmware: !!w.firmware, asm,
      used: [...new Set(usedBy(ix, w.name).map(u => u.name))],
      rows, dump: w.dump ? { addr: w.dump.addr, head: w.dump.head, bytes: [...w.dump.bytes] } : null,
    } });
  }

  postCfg() {
    if (this.panel && this.cfg && this.cfg.pins) this.panel.webview.postMessage({ pinsread: 1 });   // for "read n s ago"
    const k = JSON.stringify(this.cfg);
    if (!this.panel || k === this.sent) return;
    this.sent = k; this.panel.webview.postMessage({ pincfg: this.cfg });
  }

  // While the Pins tab shows: SIO's three registers, each pin's set-up every 2 s.
  // Through the Debug Probe when there is one (probe.js): while the program runs,
  // 50 samples a batch, each with the board's microsecond time. Otherwise through
  // the console, as fast as it allows, at the ok prompt only.
  async pinLoop() {
    if (this.looping) return;
    this.looping = true;
    try {
      while (this.panel && this.panel.visible && this.pinsOn && !this.paused) {
        const f = this.forth, ad = this.memory && this.memory.session && this.memory.session.debug;
        if (this.board() !== 'Pico 2') { this.cfg = { why: 'Available on the Pico 2 only.' }; this.postCfg(); break; }
        const p = f.connected && Date.now() > this.probeRetry ? await P.open(this.board()).catch(() => null) : null;
        if (!p && f.connected) this.probeRetry = Date.now() + 5000;      // no probe: the console, and try again in 5 s
        if (p) {
          try {
            if (Date.now() - this.cfgAt > 2000) { this.cfg = await readPins(p); if (this.cfg.pins) { this.cfg.names = this.pinNames(); this.cfg.at = this.cfg.names.at; } this.cfg.via = 'probe'; this.cfgAt = Date.now(); this.postCfg(); }
            const ss = await p.samples(SIO().cells, 50);
            const now = Date.now(), last = ss[ss.length - 1].us;      // the last sample is now; the others by the board's clock
            if (this.panel) this.panel.webview.postMessage({ pinsamps: ss.map(s => [now - ((last - s.us) >>> 0) / 1000, ...s.v]) });
          } catch { P.release(); this.probeRetry = Date.now() + 5000; await sleep(300); }
          continue;
        }
        if (!f.connected || f.state !== 'ready' || !f.link.interpreting || (ad && ad.halted)) { await sleep(300); continue; }
        try {
          if (Date.now() - this.cfgAt > 2000) { this.cfg = await f.link.locked(() => readPins(f.link)); if (this.cfg.pins) { this.cfg.names = this.pinNames(); this.cfg.at = this.cfg.names.at; } this.cfg.via = 'console'; this.cfgAt = Date.now(); this.postCfg(); }
          const [i, o, e] = await f.link.locked(() => B.readCells(f.link, SIO().cells));
          if (this.panel) this.panel.webview.postMessage({ pinsamp: [Date.now(), i, o, e] });
        } catch { await sleep(300); }
        await sleep(20);
      }
    } finally { this.looping = false; if (!this.liveShown()) P.release(); }
  }

  liveShown() { return !!(this.panel && this.panel.visible && LIVE.includes(this.liveTab)); }

  // A reader for the Analog, PWM and Buses tabs: the Debug Probe, or the console
  // at the ok prompt (null: neither now). Analog needs the probe (it writes).
  async reader() {
    const f = this.forth;
    if (!f.connected) return null;
    const p = Date.now() > this.probeRetry ? await P.open(this.board()).catch(() => null) : null;
    if (p) return p;
    this.probeRetry = Date.now() + 5000;
    if (f.state !== 'ready' || !f.link.interpreting) return null;
    return { readCells: addrs => f.link.locked(() => B.readCells(f.link, addrs)) };
  }

  // While the Analog, PWM or Buses tab shows: read and draw it (PWM and Buses
  // twice a second; Analog as fast as the probe converts, while started)
  async liveLoop() {
    if (this.liveLooping) return;
    this.liveLooping = true;
    const post = (tab, html) => { if (this.panel) this.panel.webview.postMessage({ live: { tab, html } }); };
    const lv = this.lv;
    let adcHeld = null;                // the probe and CS while the ADC is taken over
    const giveBack = async () => { if (adcHeld) { const [p, cs] = adcHeld; adcHeld = null; await PV.adcRestore(p, cs).catch(() => {}); } };
    try {
      while (this.liveShown() && this.liveTab !== 'Pins') {
        const tab = this.liveTab;
        if (this.board() !== 'Pico 2') { post(tab, '<div class="why dim">Available on the Pico 2 only.</div>'); break; }
        if (tab !== 'Analog' || !lv.run) await giveBack();
        const r = await this.reader().catch(() => null);
        if (!r) { post(tab, `<div class="why dim">${this.forth.connected ? 'Waiting for the ok prompt. With the Debug Probe connected, the registers are read while a program runs.' : 'Not connected.'}</div>`); await sleep(500); continue; }
        try {
          if (tab === 'PWM') { post(tab, PV.pwmHtml(await PV.readPwm(r), lv.all)); await sleep(500); }
          else if (tab === 'Buses') { post(tab, PV.busHtml(await PV.readBuses(r))); await sleep(500); }
          else if (tab === 'Analog') {
            if (!lv.run || !lv.on.length) { lv.rate = 0; post(tab, PV.analogHtml({ ...lv, running: false })); await sleep(300); continue; }
            if (!r.probe) { lv.why = 'Connect the Debug Probe. Each conversion is started through it.'; post(tab, PV.analogHtml({ ...lv, running: false })); await sleep(500); continue; }
            if (!adcHeld) {
              const a = await PV.adcState(r);
              if (a.why) { lv.why = a.why; post(tab, PV.analogHtml({ ...lv, running: false })); await sleep(1000); continue; }
              adcHeld = [r, a.cs]; lv.why = null;
            }
            const t0 = Date.now(), ss = await PV.adcSamples(r, lv.on, 20);
            const now = Date.now(), last = ss[ss.length - 1].us;
            for (const x of ss) lv.samples.push({ t: now - ((last - x.us) >>> 0) / 1000, raw: x.raw });
            let k = 0; while (k < lv.samples.length && lv.samples[k].t < now - 62000) k++; if (k) lv.samples.splice(0, k);
            lv.rate = 20 * lv.on.length / Math.max(0.001, (now - t0) / 1000);
            lv.why = ss.some(x => Object.values(x.raw).every(v => v === null)) ? 'Some conversions did not finish. Run ADC.INIT, which starts the ADC\'s clock.' : null;
            post(tab, PV.analogHtml({ ...lv, running: true }));
          }
        } catch (e) { if (r.probe) { adcHeld = null; P.release(); this.probeRetry = Date.now() + 5000; } await sleep(300); }
      }
    } finally { await giveBack(); this.liveLooping = false; if (!this.liveShown()) P.release(); }
  }

  // Your CONSTANTs on the board whose value is a GPIO number: {g: [names]}
  pinNames() {
    const on = new Set((this.forth.words || []).map(n => n.toUpperCase())), out = {};
    for (const t of this.lang.index().texts.values()) {
      for (const m of t.matchAll(/(?:^|\s)(\d+)\s+CONSTANT\s+(\S+)/gi)) {
        const g = Number(m[1]), n = m[2].toUpperCase();
        if (g < 30 && on.has(n)) (out[g] = out[g] || []).includes(n) || out[g].push(n);
      }
    }
    // where each is defined: {NAME: 'file:line'}
    const ix = this.lang.index(), at = {};
    for (const ns of Object.values(out)) for (const n of ns) { const d = ix.word(n); if (d && d.path) at[n] = `${this.rel(d.path)}:${d.line + 1}`; }
    Object.defineProperty(out, 'at', { value: at, enumerable: false });
    return out;
  }

  // Click on a pin: an output toggles; an input swaps its pull-up and pull-down
  async drive(g) {
    const p = this.cfg && this.cfg.pins && this.cfg.pins.find(x => x.g === g);
    if (!p) return;
    let cmd;
    if (p.kind === 'out') cmd = `${hx(1 << g)} ${hx(SIO().xor)} !`;
    else if (p.kind === 'in') { const a = hx(reg('PADS_BANK0', `GPIO${g}`).addr); cmd = `${a} @ $C INVERT AND ${p.pull === 'pull-up' ? '$4' : '$8'} OR ${a} !`; }
    else return;
    await this.forth.job(link => link.exchange(cmd, 5000));
    this.cfgAt = 0;
  }

  // Open the file and line where a word is defined
  async goSource(name) {
    const d = this.lang.index().word(name);
    if (!d || !d.path) return;
    const doc = await this.vscode.workspace.openTextDocument(d.path);
    const ed = await this.vscode.window.showTextDocument(doc, this.vscode.ViewColumn.One);
    const pos = new this.vscode.Position(d.line || 0, 0);
    ed.selection = new this.vscode.Selection(pos, pos);
    ed.revealRange(new this.vscode.Range(pos, pos));
  }

  board() {
    const f = this.forth;
    return f.board && f.board !== 'Host build' ? f.board : (this.lang.board ? this.lang.board() : f.board);
  }

  // The debugger's PC and LR as word + offset, when it is paused
  where(recs) {
    const s = this.memory && this.memory.session, ad = s && s.debug;
    if (!ad || !ad.halted || !ad.regs) return null;
    const name = a => {
      a = (a >>> 0) & ~1;
      const r = recs.find(x => x.lo <= a && a < x.hi);
      return r ? `${r.name}+${a - r.lo}` : null;
    };
    return [['pc', 'PC'], ['lr', 'LR'], ['r6', 'TOS (r6)'], ['r5', 'PSP (r5)'], ['sp', 'RSP (sp)']].filter(([k]) => ad.regs[k] !== undefined)
      .map(([k, label]) => ({ k: label, v: ad.regs[k] >>> 0, word: k === 'pc' || k === 'lr' ? name(ad.regs[k]) : null, num: k === 'r6' }));
  }

  // The firmware image's use of each library block (image.js blockUse), by
  // region start; read once per image file.
  blockUse(board) {
    const fw = this.memory && this.memory.firmware ? this.memory.firmware() : null;
    const m = MAPS[board];
    if (!fw || !m) return {};
    let t = 0;
    try { t = fs.statSync(fw).mtimeMs; } catch { return {}; }
    if (this.useOf && this.useOf.fw === fw && this.useOf.t === t) return this.useOf.use;
    const use = {};
    try {
      const parts = Img.load(fw);
      for (const [lo, hi, name] of m.regions) {
        if (!/block \(/.test(name)) continue;
        const n = Img.blockUse(parts, lo, hi);
        if (n !== null) use[lo] = n;
      }
    } catch { /* no image: sizes only */ }
    this.useOf = { fw, t, use };
    return use;
  }

  draw() {
    if (!this.panel) return;
    const f = this.forth, board = this.board();
    const items = (f.stack && f.stack.items) || [];
    if (f.connected) this.deepest = Math.max(this.deepest, items.length);
    const as = M.areas(board).filter(a => a.name !== 'Peripherals');
    const use = this.blockUse(board);
    const { bars, chipLine } = mapBars(board, f, use);
    // the return stack grows down from the top of the free RAM; its depth is known when the debugger is paused
    const free = (as.find(a => a.name === 'RAM') || { parts: [] }).parts.find(p => M.kindOf(p.name) === 'free');
    const ad = this.memory && this.memory.session && this.memory.session.debug;
    let rs = null;
    if (free && ad && ad.halted && ad.regs && ad.regs.sp !== undefined) {
      const used = free.hi - (ad.regs.sp >>> 0);
      if (used >= 0 && used <= free.hi - free.lo) { this.rdeep = Math.max(this.rdeep || 0, used); rs = { now: used, deepest: this.rdeep, room: free.hi - free.lo }; }
    }
    const m = MAPS[board];
    const dr = m && m.regions.find(r => r[2] === 'RAM: the dictionary');
    const recs = f.here === null ? [] : M.records(f.heads, f.here);
    const bytes = new Map(recs.map(r => [r.name.toUpperCase(), r.hi - r.h]));
    const ix = this.lang.index();
    const mine = (f.words || []).map(n => {
      const d = ix.word(n);
      return { name: n, def: d && d.def || null, stack: d && d.stack || '', note: d && d.note || '', bytes: bytes.get(n.toUpperCase()) ?? null, file: d && d.path ? this.rel(d.path) : null, line: d && d.path ? d.line + 1 : null };
    });
    // the Words tab's groups, as the sidebar's (src/wordgroups.js); sent when they change
    const wtop = WG.top(ix, f), wkey = JSON.stringify(wtop.map(g => [g.key, g.count])) + (f.words || []).join(' ');
    if (wkey !== this.wgKey) { this.wgKey = wkey; this.panel.webview.postMessage({ wgroups: WG.flat(ix, f) }); }
    this.panel.webview.postMessage({
      board: board || 'no board', port: f.connected ? f.port : 'not connected', connected: !!f.connected,
      bars,
      dict: f.dict ? { used: f.dict.used, size: f.dict.size, usedText: size(f.dict.used), sizeText: size(f.dict.size), freeText: size(f.dict.size - f.dict.used) } : null,
      dictLo: dr ? hex8(dr[0]) : null, here: f.here === null ? null : hex8(f.here),
      words: recs.map(r => ({ name: r.name, bytes: r.hi - r.h, h: r.h, head: r.lo - r.h, code: r.hi - r.lo })),
      chipLine,
      mine,
      stack: items.map(String), depth: items.length, deepest: this.deepest, cells: DS_CELLS,
      where: this.where(recs), halted: !!(ad && ad.halted), rs,
    });
  }
}

// The Map's bars: RAM by kind, flash to scale with each block's use (use: {lo: bytes},
// from the firmware image); f: {dict, here}. Also the line under the title.
function mapBars(board, f, use) {
  const as = M.areas(board).filter(a => a.name !== 'Peripherals');
  const bd = BOARDS.get(board) || {};
  const bars = as.map(a => {
    const parts = a.parts.map(p => {
      const kind = p.gap ? 'gap' : M.kindOf(p.name), o = { name: p.gap ? 'unused' : M.shortName(p.name), full: p.name, kind, gap: !!p.gap, lo: p.lo, hi: p.hi, size: size(p.hi - p.lo), w: 1 + Math.log2(Math.max(256, p.hi - p.lo) / 256) };
      if (M.shortName(p.name) === 'dictionary' && f.dict) { o.fill = Math.min(1, f.dict.used / f.dict.size); o.name = `dictionary ${size(f.dict.used)} of ${size(f.dict.size)}`; o.here = f.here; }
      return o;
    });
    if (a.name !== 'Flash') return { name: a.name, total: size(a.hi - a.lo), parts };
    // flash to scale: each region with the space after it, the part in use brighter
    const out = [];
    for (const p of parts) {
      const last = out[out.length - 1];
      if (p.gap && last) { last.hi = p.hi; continue; }
      out.push({ ...p, used: p.gap ? 0 : use[p.lo] !== undefined ? use[p.lo] : /SAVE area/.test(p.full) ? null : p.hi - p.lo });
    }
    const top = bd.bounds ? a.lo + bd.bounds[0] : a.hi;
    if (top > out[out.length - 1].hi) out.push({ name: 'unused', full: 'not used by the firmware', kind: 'gap', gap: true, lo: out[out.length - 1].hi, hi: top, used: 0 });
    for (const p of out) { p.cap = p.hi - p.lo; p.capText = size(p.cap); p.usedText = p.used === null || p.used === undefined ? null : size(p.used); }
    return { name: a.name, total: size(top - a.lo), parts: out, scale: true };
  });
  const ram = as.find(a => a.name === 'RAM');
  const chipLine = bd.chipName && bd.bounds && bd.chipMemory
    ? `${bd.chipName} · littleFORTH uses ${size(bd.bounds[0])} of the ${bd.chipMemory[0]} flash and ${size(ram ? ram.hi - ram.lo : bd.bounds[1])} of the ${bd.chipMemory[1]} RAM` : '';
  return { bars, chipLine };
}

// The page: media/overview.html (the body), overview.css and overview.js, loaded
// from the extension's media folder; the script runs under this page's nonce.
const MEDIA = path.join(__dirname, '..', 'media');
function page(vscode, webview) {
  const n = nonce();
  const uri = f => (webview.asWebviewUri ? webview.asWebviewUri(vscode.Uri.file(path.join(MEDIA, f))) : vscode.Uri.file(path.join(MEDIA, f))).toString();
  const src = webview.cspSource || '';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${src} data:; style-src ${src} 'unsafe-inline'; script-src 'nonce-${n}';">
<link rel="stylesheet" href="${uri('palette.css')}"><link rel="stylesheet" href="${uri('overview.css')}"><link rel="stylesheet" href="${uri('browser.css')}">
</head><body>
${fs.readFileSync(path.join(MEDIA, 'overview.html'), 'utf8')}<script nonce="${n}" src="${uri('overview.js')}"></script><script nonce="${n}" src="${uri('browser.js')}"></script>
</body></html>`;
}

// ---- Pins (Pico 2) ----
const reg = (p, n) => PD.load('Pico 2').byName.get(p).regs.find(r => r.name === n);
const SIO = () => ({ cells: ['GPIO_IN', 'GPIO_OUT', 'GPIO_OE'].map(n => reg('SIO', n).addr), xor: reg('SIO', 'GPIO_OUT_XOR').addr });

// Each header pin's set-up: {pins: [{g, kind, text, pull, note}]} or {why}
async function readPins(link) {
  const st = await readPico2(link);
  if (!st.pins) return { why: st.why };
  const ask = [];
  for (const [g, x] of st.pins) {
    if (x.func === 'SIO') ask.push({ periph: 'PADS_BANK0', name: `GPIO${g}`, addr: reg('PADS_BANK0', `GPIO${g}`).addr });
    if (x.func.startsWith('PWM')) for (const n of ['CSR', 'CC', 'TOP']) { const r = `CH${(g >> 1) & 7}_${n}`; ask.push({ periph: 'PWM', name: r, addr: reg('PWM', r).addr }); }
  }
  const v = await live.readRegisters(link, 'Pico 2', ask);
  const get = (pe, n) => v.get(reg(pe, n).addr >>> 0);
  const pins = [...st.pins].map(([g, x]) => {
    const p = { g, kind: 'none', text: 'not set up', fsel: x.fsel };
    if (x.func === 'SIO') {
      const pad = get('PADS_BANK0', `GPIO${g}`);
      p.kind = x.oe ? 'out' : 'in';
      p.pull = pad === undefined ? '' : (pad >> 3) & 1 ? 'pull-up' : (pad >> 2) & 1 ? 'pull-down' : 'floating';
      p.text = x.oe ? 'out' : 'in' + (p.pull ? ' · ' + p.pull : '');
      if (pad !== undefined) p.drive = ['2 mA', '4 mA', '8 mA', '12 mA'][(pad >> 4) & 3];
      if (pad !== undefined) { p.slew = pad & 1 ? 'fast' : 'slow'; p.schmitt = !!((pad >> 1) & 1); p.ie = !!((pad >> 6) & 1); }
    } else if (x.func.startsWith('PWM')) {
      const k = (g >> 1) & 7, csr = get('PWM', `CH${k}_CSR`), cc = get('PWM', `CH${k}_CC`), top = get('PWM', `CH${k}_TOP`);
      p.kind = 'pwm'; p.text = `out · PWM ${k}${g & 1 ? 'B' : 'A'}`;
      if (csr === undefined) p.note = 'PWM in reset';
      else if (!(csr & 1)) p.note = `slice ${k} disabled`;
      else p.note = `duty ${Math.min(100, Math.round(100 * (g & 1 ? cc >>> 16 : cc & 0xFFFF) / ((top & 0xFFFF) + 1)))} % (PWM.CH${k}_CC)`;
    } else if (x.func) {
      p.kind = 'periph'; p.text = x.func.replace(/_/g, ' ') + (/^UART0/.test(x.func) && g < 2 ? ' · console' : '');
    }
    return p;
  });
  return { pins };
}

module.exports = { mapBars, Overview };
