// overview.js - one panel with tabs as the place to start
// (dev/design/todo-ui-ideas.md; the look: the panel mockups): Words, Memory, Inspect
// and Pins.
// Colours: the mockups' accent and region colours; the theme's for the rest.
'use strict';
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
const MAPS = require('../boards').maps;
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

class Overview {
  constructor(vscode, forth, lang, memory) {
    this.vscode = vscode; this.forth = forth; this.lang = lang; this.memory = memory;
    this.panel = null;
    this.deepest = 0;          // deepest data stack seen since connecting (by the extension's reads)
    this.pinsOn = false; this.paused = false; this.cfg = null; this.cfgAt = 0; this.sent = ''; this.probeRetry = 0; this.liveTab = null;
    this.lv = { on: [0, 1, 2], win: 5, all: false, run: false, samples: [], cs: null, why: null, rate: 0 };
    forth.on('state', s => { if (s === 'off' || s === 'lost') { this.deepest = 0; this.rdeep = 0; this.cfg = null; this.postCfg(); } this.draw(); });
    forth.on('changed', () => this.draw());
  }

  // tab: the one to show; word: a word to inspect there; view: Traces or Board on Pins
  open(tab, word, view) {
    const vscode = this.vscode;
    this.want = typeof tab === 'string' ? { show: tab, word: word || null, view: view || null } : null;
    if (this.panel) { this.panel.reveal(); if (this.want) this.panel.webview.postMessage(this.want); return this.draw(); }
    this.panel = vscode.window.createWebviewPanel('forth.overview', 'littleFORTH', vscode.ViewColumn.Beside, { enableScripts: true, retainContextWhenHidden: true });
    this.panel.onDidDispose(() => { this.panel = null; this.sent = ''; });
    if (this.panel.onDidChangeViewState) this.panel.onDidChangeViewState(() => { this.pinLoop(); this.liveLoop(); });
    this.panel.webview.onDidReceiveMessage(m => {
      if (m.ready) { this.panel.webview.postMessage({ builtins: BUILT, layout: PICO2 }); if (this.want) this.panel.webview.postMessage(this.want); this.draw(); }
      else if (m.inspect) this.inspect(m.inspect).catch(() => {});
      else if (m.tab !== undefined) { this.pinsOn = m.tab === 'Pins'; this.liveTab = m.tab; this.cfgAt = 0; this.pinLoop(); this.liveLoop(); }
      else if (m.lv) { Object.assign(this.lv, m.lv); this.liveLoop(); }
      else if (m.pause !== undefined) { this.paused = m.pause; this.pinLoop(); }
      else if (m.drive !== undefined) this.drive(m.drive).catch(() => {});
      else if (m.ctrl !== undefined) vscode.commands.executeCommand('forth.inspect', `IO_BANK0.GPIO${m.ctrl}_CTRL`);
      else if (m.memory !== undefined) vscode.commands.executeCommand('forth.memory', m.memory);
      else if (m.source) this.goSource(m.source);
    });
    this.panel.webview.html = page();
  }

  // a file's path as the workspace shows it
  rel(p) { const w = this.vscode.workspace; return w.asRelativePath ? w.asRelativePath(p, false) : path.basename(p); }

  // A word as written and as it is on the board, for the Inspect tab
  async inspect(name) {
    const f = this.forth, ix = this.lang.index();
    let w;
    try {
      w = f.connected
        ? await f.job(link => I.inspect(name, { link, index: ix, board: f.board, lineMap: f.lineMap }))
        : await I.inspect(name, { link: null, index: ix });
    } catch (e) {
      w = { name: name.toUpperCase(), kind: '', stack: '', rows: [], calls: [], why: `not read: ${e.message}` };
    }
    const src = w.source;
    const rows = (w.rows || []).map(r => ({
      addr: r.addr, off: r.addr - w.lo, hex: r.hex, n: r.hex.replace(/\s/g, '').length / 2, ins: r.ins, forth: r.forth || '',
      line: src && r.line !== null && r.line !== undefined && r.line >= src.first ? r.line - src.first : null,
    }));
    const inl = [...new Set(rows.filter(r => /\(inline\)/.test(r.forth)).map(r => r.forth.replace(/\s*\(inline\)$/, '')))];
    if (!this.panel) return;
    this.panel.webview.postMessage({ inspect: {
      name: w.name, kind: w.kind, stack: w.stack || '', help: w.help || '', group: w.group || '', why: w.why || '',
      source: src ? { text: src.text, file: this.rel(src.path), line: src.line + 1 } : null,
      header: w.header === undefined ? null : hex8(w.header), lo: w.lo === undefined ? null : hex8(w.lo), size: w.lo === undefined ? null : w.hi - w.lo,
      older: w.older || 0, calls: w.calls || [], inlined: inl, firmware: !!w.firmware,
      used: [...new Set(usedBy(ix, w.name).map(u => u.name))],
      rows, dump: w.dump ? { addr: w.dump.addr, head: w.dump.head, bytes: [...w.dump.bytes] } : null,
    } });
  }

  postCfg() {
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
        if (this.board() !== 'Pico 2') { this.cfg = { why: 'Pico 2 only.' }; this.postCfg(); break; }
        const p = f.connected && Date.now() > this.probeRetry ? await P.open(this.board()).catch(() => null) : null;
        if (!p && f.connected) this.probeRetry = Date.now() + 5000;      // no probe: the console, and try again in 5 s
        if (p) {
          try {
            if (Date.now() - this.cfgAt > 2000) { this.cfg = await readPins(p); if (this.cfg.pins) this.cfg.names = this.pinNames(); this.cfg.via = 'probe'; this.cfgAt = Date.now(); this.postCfg(); }
            const ss = await p.samples(SIO().cells, 50);
            const now = Date.now(), last = ss[ss.length - 1].us;      // the last sample is now; the others by the board's clock
            if (this.panel) this.panel.webview.postMessage({ pinsamps: ss.map(s => [now - ((last - s.us) >>> 0) / 1000, ...s.v]) });
          } catch { P.release(); this.probeRetry = Date.now() + 5000; await sleep(300); }
          continue;
        }
        if (!f.connected || f.state !== 'ready' || !f.link.interpreting || (ad && ad.halted)) { await sleep(300); continue; }
        try {
          if (Date.now() - this.cfgAt > 2000) { this.cfg = await f.link.locked(() => readPins(f.link)); if (this.cfg.pins) this.cfg.names = this.pinNames(); this.cfg.via = 'console'; this.cfgAt = Date.now(); this.postCfg(); }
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
        if (this.board() !== 'Pico 2') { post(tab, '<div class="why dim">Pico 2 only.</div>'); break; }
        if (tab !== 'Analog' || !lv.run) await giveBack();
        const r = await this.reader().catch(() => null);
        if (!r) { post(tab, `<div class="why dim">${this.forth.connected ? 'Waiting for the ok prompt (or connect the Debug Probe).' : 'Not connected.'}</div>`); await sleep(500); continue; }
        try {
          if (tab === 'PWM') { post(tab, PV.pwmHtml(await PV.readPwm(r), lv.all)); await sleep(500); }
          else if (tab === 'Buses') { post(tab, PV.busHtml(await PV.readBuses(r))); await sleep(500); }
          else if (tab === 'Analog') {
            if (!lv.run || !lv.on.length) { lv.rate = 0; post(tab, PV.analogHtml({ ...lv, running: false })); await sleep(300); continue; }
            if (!r.probe) { lv.why = 'Analog needs the Debug Probe: each conversion is started through it.'; post(tab, PV.analogHtml({ ...lv, running: false })); await sleep(500); continue; }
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
            lv.why = ss.some(x => Object.values(x.raw).every(v => v === null)) ? 'Some conversions did not finish: is clk_adc running (ADC.INIT)?' : null;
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

  draw() {
    if (!this.panel) return;
    const f = this.forth, board = this.board();
    const items = (f.stack && f.stack.items) || [];
    if (f.connected) this.deepest = Math.max(this.deepest, items.length);
    const as = M.areas(board).filter(a => a.name !== 'Peripherals');
    const bars = as.map(a => ({
      name: a.name, total: size(a.hi - a.lo),
      parts: a.parts.map(p => {
        const kind = p.gap ? 'gap' : M.kindOf(p.name), o = { name: p.gap ? 'unused' : M.shortName(p.name), full: p.name, kind, lo: p.lo, hi: p.hi, size: size(p.hi - p.lo), w: 1 + Math.log2(Math.max(256, p.hi - p.lo) / 256) };
        if (M.shortName(p.name) === 'dictionary' && f.dict) { o.fill = Math.min(1, f.dict.used / f.dict.size); o.name = `dictionary ${size(f.dict.used)} of ${size(f.dict.size)}`; }
        return o;
      }),
    }));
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
    this.panel.webview.postMessage({
      board: board || 'no board', port: f.connected ? f.port : 'not connected', connected: !!f.connected,
      bars,
      dict: f.dict ? { used: f.dict.used, size: f.dict.size, usedText: size(f.dict.used), sizeText: size(f.dict.size), freeText: size(f.dict.size - f.dict.used) } : null,
      dictLo: dr ? hex8(dr[0]) : null, here: f.here === null ? null : hex8(f.here),
      words: recs.map(r => ({ name: r.name, bytes: r.hi - r.h })),
      mine,
      stack: items.map(String), depth: items.length, deepest: this.deepest, cells: DS_CELLS,
      where: this.where(recs), halted: !!(ad && ad.halted), rs,
    });
  }
}

function page() {
  const n = nonce();
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${n}';">
<style>
:root { --accent: #FDB022; --accent-soft: #FFD27A; --accent-bg: rgba(253,176,34,.16); --accent-sel: rgba(253,176,34,.32);
  --kern: #4A6FA5; --dict: #B07A1E; --stack: #8E5BA8; --tab: #3E8E7E; --other: #6B5B95; --free: #B04A6E;
  --card: var(--vscode-editorWidget-background); --line: var(--vscode-panel-border); --dim: var(--vscode-descriptionForeground); }
body { margin: 0; font-family: var(--vscode-font-family); font-size: 13px; color: var(--vscode-foreground); background: var(--vscode-editor-background); }
.mono { font-family: var(--vscode-editor-font-family); font-size: 12px; }
.dim { color: var(--dim); }
button { font: inherit; }
a { color: var(--accent); cursor: pointer; text-decoration: none; } a:hover { text-decoration: underline; }
nav { display: flex; flex-wrap: wrap; align-items: center; gap: 2px; padding: 0 16px; border-bottom: 1px solid var(--line); background: var(--card); }
nav b { color: var(--accent); margin-right: 14px; font-weight: 600; }
nav button { background: none; border: none; border-bottom: 2px solid transparent; color: var(--dim); padding: 12px 14px; cursor: pointer; }
nav button.on { color: var(--vscode-foreground); border-bottom-color: var(--accent); }
nav button:hover { color: var(--vscode-foreground); }
nav .grow { flex-grow: 1; }
.pane { display: none; } .pane.on { display: block; }
body { display: flex; flex-direction: column; min-height: 100vh; }
footer { margin-top: auto; height: 26px; flex: none; display: flex; align-items: center; gap: 20px; padding: 0 16px; background: var(--accent); color: #1E1E1E; font-size: 12px; }
/* Pins */
.ptools { display: flex; flex-wrap: wrap; align-items: center; gap: 16px; padding: 12px 16px; border-bottom: 1px solid var(--line); }
.ptools .grow { flex-grow: 1; }
.seg3 { display: flex; border: 1px solid var(--line); border-radius: 4px; overflow: hidden; }
.seg3 button { background: none; color: var(--vscode-foreground); border: none; border-left: 1px solid var(--line); padding: 6px 14px; cursor: pointer; }
.seg3 button:first-child { border-left: none; }
.seg3 button.on { background: var(--accent); color: #1E1E1E; }
.pgrid { display: grid; grid-template-columns: 90px 170px 60px minmax(0, 1fr); column-gap: 12px; align-items: center; padding: 0 16px; }
.phead { padding-top: 8px; font-size: 12px; }
.phead .ends { display: flex; justify-content: space-between; }
.prow { height: 64px; border-bottom: 1px solid var(--card); }
.prow .g { font-family: var(--vscode-editor-font-family); font-size: 12px; }
.prow svg { display: block; width: 100%; height: 40px; }
.prow .small { font-size: 12px; }
.dot { display: block; width: 18px; height: 18px; border-radius: 9px; border: 2px solid var(--dim); background: none; padding: 0; cursor: pointer; box-sizing: border-box; }
.dot.out.hi { background: var(--accent); border-color: var(--accent); }
.dot.in.hi { background: #7FB8E6; border-color: #7FB8E6; }
.dot:hover { border-color: var(--vscode-foreground); }
.pwm { height: 28px; border-radius: 3px; background: var(--accent-bg); display: flex; align-items: center; padding: 0 10px; color: var(--accent-soft); font-size: 12px; }
.busy { height: 2px; background: var(--line); }
.pmore { display: flex; gap: 12px; align-items: center; padding: 20px 16px 0; }
.dash { background: var(--card); color: var(--vscode-foreground); border: 1px dashed var(--line); border-radius: 4px; padding: 8px 14px; cursor: pointer; }
#pctl { display: flex; align-items: center; gap: 16px; }
.bbody { display: flex; flex-wrap: wrap; gap: 24px; padding: 20px 16px; align-items: flex-start; }
.bwrap { flex: 1 1 640px; display: flex; justify-content: center; }
.bgrid { display: grid; grid-template-columns: minmax(0, 290px) 220px minmax(0, 290px); align-items: start; }
.bcol { display: flex; flex-direction: column; gap: 2px; }
.bp { display: flex; align-items: center; gap: 10px; height: 26px; padding: 0 8px; border-radius: 3px; cursor: pointer; }
.bp.l { flex-direction: row-reverse; } .bp.l .bl, .bp.l .bf { text-align: right; }
.bp:hover { background: var(--card); } .bp.sel { background: var(--accent-sel); outline: 1px solid var(--accent); }
.bp.pw { cursor: default; } .bp.pw:hover { background: none; }
.bn { width: 20px; flex: none; text-align: center; font-size: 11px; color: var(--dim); font-family: var(--vscode-editor-font-family); }
.bl { width: 64px; flex: none; font-family: var(--vscode-editor-font-family); font-size: 12px; }
.bf { flex: 1; min-width: 0; font-size: 12px; color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.bf.out, .bf.pwm { color: var(--accent-soft); } .bf.in { color: #7FB8E6; }
.bd { width: 14px; height: 14px; flex: none; box-sizing: border-box; border-radius: 7px; border: 2px solid #5A5A5A; }
.bd.out { border-color: var(--accent); cursor: pointer; } .bd.out.hi { background: var(--accent); box-shadow: 0 0 8px var(--accent); }
.bd.in { border-color: #7FB8E6; } .bd.in.hi { background: #7FB8E6; }
.bd.pwm { border-color: var(--accent); background: linear-gradient(90deg, var(--accent) 50%, transparent 50%); }
.bd.periph { border: none; border-radius: 3px; background: var(--tab); }
.bd.pw { border: none; border-radius: 3px; background: var(--line); }
.pcb { position: relative; align-self: stretch; margin: 0 8px; background: #1B4D33; border: 1px solid #2A6B48; border-radius: 8px; }
.pcb .usb { position: absolute; top: -12px; left: 50%; transform: translateX(-50%); width: 46px; height: 24px; background: #8A8E94; border-radius: 3px; }
.pcb .chip { position: absolute; top: 40%; left: 50%; transform: translate(-50%, -50%); width: 64px; height: 64px; background: #1A1A1A; border-radius: 4px; color: #8A8A8A; font-size: 10px; display: flex; align-items: center; justify-content: center; font-family: var(--vscode-editor-font-family); }
.pcb .bname { position: absolute; bottom: 14px; left: 0; right: 0; text-align: center; color: #9ED1B4; font-size: 11px; font-weight: 600; letter-spacing: .04em; }
.baside { flex: 0 1 300px; display: flex; flex-direction: column; gap: 16px; }
.key span { display: flex; align-items: center; gap: 8px; font-size: 12px; }
#pnew { width: 9em; background: var(--vscode-input-background); color: var(--vscode-input-foreground); border: 1px solid var(--vscode-input-border, var(--line)); border-radius: 4px; padding: 7px 8px; font: inherit; }
.pnote { padding: 12px 16px; max-width: 760px; }
.lcards { display: flex; flex-wrap: wrap; gap: 16px; padding: 16px; }
.lcard { flex: 1 1 340px; max-width: 520px; background: var(--card); border-radius: 6px; padding: 12px 14px; display: flex; flex-direction: column; gap: 10px; }
.lcard.off { opacity: .6; }
.lhead { display: flex; gap: 12px; align-items: baseline; }
.kvr { display: grid; grid-template-columns: max-content minmax(0, 1fr); column-gap: 14px; row-gap: 4px; font-size: 12px; }
.lch { display: grid; grid-template-columns: 110px 110px 70px minmax(0, 1fr); column-gap: 10px; align-items: center; font-size: 12px; }
.lch svg { display: block; width: 100%; height: 40px; }
.chips { display: flex; flex-wrap: wrap; gap: 8px; padding: 12px 16px; border-bottom: 1px solid var(--line); }
.chip { background: var(--card); border-radius: 4px; padding: 6px 10px; }
.chip .w, .chip b { color: var(--accent); font-weight: 600; }
.chip b.n { color: var(--vscode-foreground); }
.body { display: flex; flex-wrap: wrap; gap: 16px; padding: 16px; }
.left { flex: 999 1 480px; min-width: 0; display: flex; flex-direction: column; gap: 20px; }
aside { flex: 1 1 280px; display: flex; flex-direction: column; gap: 16px; }
.head { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 8px; }
.head b { font-weight: 600; }
.bar { display: flex; height: 40px; border-radius: 4px; overflow: hidden; }
.bar.ram { height: 56px; }
.seg { min-width: 0; padding: 4px 8px; box-sizing: border-box; color: #fff; font-size: 12px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; border-right: 1px solid var(--vscode-editor-background); cursor: pointer; }
.seg.kern { background: var(--kern); } .seg.dict { background: var(--dict); } .seg.stack { background: var(--stack); }
.seg.tab { background: var(--tab); } .seg.other { background: var(--other); } .seg.free { background: var(--card); color: var(--dim); display: flex; justify-content: space-between; gap: 6px; }
.seg.free .rs { background: var(--free); color: #fff; padding: 0 6px; border-radius: 2px; align-self: flex-start; }
.seg.dict.fill { background: var(--accent-bg); padding: 0; display: flex; }
.seg.dict.fill .u { background: var(--accent); color: #1E1E1E; font-weight: 600; padding: 4px 8px; min-width: 0; overflow: hidden; }
.seg.dict.fill .t { padding: 4px 8px; color: var(--vscode-foreground); overflow: hidden; text-overflow: ellipsis; }
.seg.gap { background: var(--card); color: var(--dim); }
.legend { display: flex; flex-wrap: wrap; gap: 16px; font-size: 12px; }
.sw { display: inline-block; width: 10px; height: 10px; margin-right: 6px; vertical-align: -1px; }
.tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(130px, 1fr)); gap: 4px; }
.tile { background: var(--accent-bg); border: 1px solid transparent; border-radius: 3px; padding: 8px; color: var(--accent-soft); text-align: left; cursor: pointer; }
.tile:hover, .tile.sel { border-color: var(--accent); }
.tile.sel { background: var(--accent-sel); color: var(--vscode-foreground); }
.tile .dim { margin-left: 4px; }
.card { background: var(--card); border-radius: 6px; padding: 14px; display: flex; flex-direction: column; gap: 10px; }
.card > b { font-weight: 600; }
.gauge { position: relative; height: 8px; border-radius: 4px; background: var(--vscode-editor-background); }
.gauge .now { height: 8px; border-radius: 4px; background: var(--stack); min-width: 2px; }
.gauge .max { position: absolute; top: -4px; width: 2px; height: 16px; background: var(--vscode-foreground); }
.row { display: flex; justify-content: space-between; gap: 12px; font-size: 12px; }
.cells { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.cells span.c { background: var(--vscode-editor-background); border-radius: 3px; padding: 3px 8px; }
.note { font-size: 12px; line-height: 1.5; }
/* Words */
.search { display: flex; gap: 8px; align-items: center; margin-bottom: 12px; }
.search input { flex: 1; background: var(--vscode-input-background); color: var(--vscode-input-foreground); border: 1px solid var(--vscode-input-border, var(--line)); border-radius: 4px; padding: 6px 10px; font: inherit; }
.search input:focus { outline: 1px solid var(--accent); }
.grp { width: 100%; margin: 2px 0; padding: 7px 10px; border: none; border-radius: 3px; background: none; color: var(--vscode-foreground); font: inherit; font-weight: 600; display: flex; gap: 8px; align-items: baseline; text-align: left; cursor: pointer; }
.grp:hover { background: var(--card); }
.grp .chev { color: var(--dim); width: 10px; display: inline-block; }
.grp .dim { margin-left: auto; font-weight: 400; }
.grp.shut .chev { transform: rotate(-90deg); }
.wl + .grp { margin-top: 8px; }
.wtools { display: flex; gap: 12px; margin: -4px 0 10px; font-size: 12px; }
.wl { display: flex; flex-direction: column; }
.w { display: grid; grid-template-columns: minmax(110px, 180px) minmax(0, 1fr) auto; gap: 12px; align-items: baseline; padding: 6px 10px; border: none; border-radius: 3px; background: none; color: var(--vscode-foreground); text-align: left; cursor: pointer; }
.w:hover { background: var(--card); }
.w.sel { background: var(--accent-sel); }
.w .n { font-family: var(--vscode-editor-font-family); font-size: 12px; }
.w.mine .n { color: var(--accent-soft); }
.w .s { font-family: var(--vscode-editor-font-family); font-size: 12px; color: var(--dim); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.w .z { font-size: 12px; color: var(--dim); }
.big { font-family: var(--vscode-editor-font-family); font-size: 18px; font-weight: 500; }
.acts { display: flex; flex-wrap: wrap; gap: 8px; }
.btn { background: var(--accent); color: #1E1E1E; border: none; border-radius: 4px; padding: 6px 12px; cursor: pointer; }
.btn.alt { background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); }
.btn:disabled { opacity: .5; cursor: default; }
.empty { padding: 8px 10px; }
/* Inspect */
.ihead { display: flex; flex-wrap: wrap; align-items: baseline; gap: 16px; padding: 14px 16px; border-bottom: 1px solid var(--line); }
.ihead .grow { flex-grow: 1; }
.stages { display: flex; flex-wrap: wrap; padding: 0 16px 16px; }
.stage { overflow: hidden; padding: 12px; border-right: 1px solid var(--line); min-width: 0; box-sizing: border-box; }
.stage:last-child { border-right: none; }
.stage h3 { margin: 0 0 10px; font-size: 12px; font-weight: 500; color: var(--dim); }
.st-src { flex: 1 1 260px; } .st-where { flex: 0 1 190px; } .st-code { flex: 3 1 380px; } .st-bytes { flex: 1 1 250px; }
.src div { white-space: pre-wrap; overflow-wrap: anywhere; padding: 2px 6px; border-left: 2px solid transparent; cursor: pointer; line-height: 22px; }
.src div.hl { background: var(--accent-sel); border-left-color: var(--accent); }
.src div.dead { cursor: default; }
.kv { display: flex; flex-direction: column; gap: 2px; margin-bottom: 10px; font-size: 12px; }
.kv .k { color: var(--dim); }
.code { display: grid; grid-template-columns: 52px 92px minmax(0, 1fr) minmax(0, 150px); column-gap: 10px; line-height: 22px; }
.code span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: pointer; padding: 0 2px; }
.code span.o, .code span.x { color: var(--dim); }
.code span.f { color: var(--accent-soft); }
.code span.hl { background: var(--accent-sel); color: var(--vscode-foreground); }
.bytes div { white-space: pre; line-height: 22px; }
.bytes .a { color: var(--dim); margin-right: 8px; }
.bytes .h { color: var(--dim); }
.bytes .hl { background: var(--accent-sel); color: var(--vscode-foreground); }
.why { padding: 16px; }
</style></head><body>
<nav><b>littleFORTH</b><button data-tab="Words">Words</button><button data-tab="Memory">Memory</button><button data-tab="Inspect">Inspect</button><button data-tab="Pins">Pins</button><button data-tab="Analog">Analog</button><button data-tab="PWM">PWM</button><button data-tab="Buses">Buses</button><span class="grow"></span><span class="dim" id="conn"></span></nav>

<section class="pane" id="t-Words">
<div class="body">
<div class="left">
<div class="search"><label for="q" class="dim">Find</label><input id="q" type="search" placeholder="name, stack effect or text" autocomplete="off"></div>
<div id="wlist"></div>
</div>
<aside id="wdetail"></aside>
</div>
</section>

<section class="pane" id="t-Memory">
<div class="chips mono" id="chips"></div>
<div class="body"><div class="left" id="left"></div><aside id="aside"></aside></div>
</section>

<section class="pane" id="t-Inspect">
<div class="ihead">
<span class="big" id="iname">—</span><span class="mono dim" id="istack"></span><span class="dim" id="ihelp"></span><span class="grow"></span>
<span id="ifile"></span>
<label for="iq" class="dim">Inspect</label><input id="iq" class="mono" style="width: 12em; background: var(--vscode-input-background); color: var(--vscode-input-foreground); border: 1px solid var(--vscode-input-border, var(--line)); border-radius: 4px; padding: 5px 8px" placeholder="a word" autocomplete="off">
<button class="btn alt" id="iagain">Read again</button>
</div>
<div id="ibody"><div class="why dim">No word selected.</div></div>
</section>

<section class="pane" id="t-Pins">
<div class="ptools"><div class="seg3"><button data-pview="Traces">Traces</button><button data-pview="Board">Board</button></div>
<span class="dim" id="phint"></span><span class="grow"></span>
<span id="pctl"><span class="dim">window</span><div class="seg3"><button data-win="5">5 s</button><button data-win="20">20 s</button><button data-win="60">60 s</button></div>
<button class="btn alt" id="ppause">Pause</button></span></div>
<div id="pv-Traces">
<div class="pgrid phead dim"><span>pin</span><span>function</span><span>now</span><div class="ends"><span id="pfrom"></span><span>now</span></div></div>
<div id="prows"></div>
<div class="pmore"><button class="dash" id="padd">+ Add GPIO</button><input id="pnew" placeholder="GP number" hidden autocomplete="off"><button class="dash" id="pall">Show all</button></div>
<p class="dim note pnote" id="pnote"></p>
</div>
<div id="pv-Board"></div>
</section>

<section class="pane" id="t-Analog">
<div class="ptools"><button class="btn" id="arun">Start</button><div class="seg3" id="achs"><button data-ach="0">ADC0</button><button data-ach="1">ADC1</button><button data-ach="2">ADC2</button><button data-ach="3">ADC3</button><button data-ach="4">temp</button></div>
<span class="grow"></span><span class="dim">window</span><div class="seg3"><button data-awin="5">5 s</button><button data-awin="20">20 s</button><button data-awin="60">60 s</button></div></div>
<div id="lv-Analog"></div>
</section>

<section class="pane" id="t-PWM">
<div class="ptools"><span class="dim">Each slice as its registers set it.</span><span class="grow"></span><button class="dash" id="pwmall">Show all 12</button></div>
<div id="lv-PWM"></div>
</section>

<section class="pane" id="t-Buses">
<div id="lv-Buses"></div>
</section>
<footer id="foot"></footer>

<script nonce="${n}">
const vs = acquireVsCodeApi();
const st = Object.assign({ tab: 'Memory', q: '', sel: null, word: null, open: ['Target dictionary'], win: 5, all: false, extra: [], pview: 'Traces', pin: null, adcOn: [0, 1, 2], awin: 5, pwmAll: false }, vs.getState() || {});
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hex = v => (v >>> 0).toString(16).toUpperCase().padStart(8, '0');
const h2 = v => v.toString(16).toUpperCase().padStart(2, '0');
let LAYOUT = null, D = null, BUILT = [], W = null, HL = null, CFG = null, S = [], paused = false, RATE = 0;   // HL: {line} or {row}

function save() { vs.setState(st); }
function tab(t) {
  st.tab = t; save();
  document.querySelectorAll('nav [data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
  document.querySelectorAll('.pane').forEach(s => s.classList.toggle('on', s.id === 't-' + t));
  vs.postMessage({ tab: t }); foot();
}
function inspect(name) { st.word = name; save(); tab('Inspect'); document.getElementById('iname').textContent = name; document.getElementById('ibody').innerHTML = '<div class="why dim">Reading ' + esc(name) + '…</div>'; vs.postMessage({ inspect: name }); }

document.addEventListener('click', e => {
  const t = e.target.closest('[data-drive],[data-win],[data-pview],[data-ctrl],[data-trace],[data-pin],[data-grp],[data-all],[data-tab],[data-ext],[data-inspect],[data-goto],[data-word],[data-source],[data-line],[data-row]');
  if (!t) return;
  if (t.dataset.drive) vs.postMessage({ drive: Number(t.dataset.drive) });
  else if (t.dataset.win) { st.win = Number(t.dataset.win); save(); wins(); traces(); }
  else if (t.dataset.pview) { st.pview = t.dataset.pview; save(); pview(); }
  else if (t.dataset.ctrl) vs.postMessage({ ctrl: Number(t.dataset.ctrl) });
  else if (t.dataset.trace) { const g = Number(t.dataset.trace); st.extra = [...new Set([...st.extra, g])]; st.pview = 'Traces'; save(); pview(); pinRows(); }
  else if (t.dataset.pin) { st.pin = Number(t.dataset.pin); save(); pboard(); }
  else if (t.dataset.grp) { const g = t.dataset.grp, o = new Set(st.open); o.has(g) ? o.delete(g) : o.add(g); st.open = [...o]; save(); words(); }
  else if (t.dataset.all) { st.open = t.dataset.all === 'open' ? ['Target dictionary', ...new Set(BUILT.map(w => w.group))] : []; save(); words(); }
  else if (t.dataset.tab) tab(t.dataset.tab);
  else if (t.dataset.ext) vs.postMessage({ tab: t.dataset.ext });
  else if (t.dataset.inspect) inspect(t.dataset.inspect);
  else if (t.dataset.source) vs.postMessage({ source: t.dataset.source });
  else if (t.dataset.word) { st.sel = t.dataset.word; save(); words(); }
  else if (t.dataset.line !== undefined) { HL = { line: Number(t.dataset.line) }; light(); }
  else if (t.dataset.row !== undefined) { HL = { row: Number(t.dataset.row) }; light(); }
  else vs.postMessage({ memory: Number(t.dataset.goto) });
});
const q = document.getElementById('q');
q.value = st.q;
q.addEventListener('input', () => { st.q = q.value; save(); words(); });
const iq = document.getElementById('iq');
iq.addEventListener('keydown', e => { if (e.key === 'Enter' && iq.value.trim()) { inspect(iq.value.trim().toUpperCase()); iq.value = ''; } });
document.getElementById('iagain').addEventListener('click', () => { if (st.word) inspect(st.word); });

// ---- Words ----
function match(w, s) {
  if (!s) return true;
  s = s.toLowerCase();
  return w.name.toLowerCase().includes(s) || (w.stack || '').toLowerCase().includes(s) || (w.help || w.note || '').toLowerCase().includes(s);
}
function row(w, mine) {
  const z = mine ? (w.bytes === null ? '' : w.bytes + ' B') : '';
  return '<button class="w' + (mine ? ' mine' : '') + (st.sel === w.name ? ' sel' : '') + '" data-word="' + esc(w.name) + '"><span class="n">' + esc(w.name) + '</span><span class="s">' + esc(w.stack || '') + '</span><span class="z">' + z + '</span></button>';
}
function grp(name, count, body) {
  const open = st.q.trim() || st.open.includes(name);
  return '<button class="grp' + (open ? '' : ' shut') + '" data-grp="' + esc(name) + '" aria-expanded="' + !!open + '"><span class="chev">▾</span><span>' + esc(name) + '</span><span class="dim">' + count + '</span></button>'
    + (open ? '<div class="wl">' + body() + '</div>' : '');
}
function words() {
  const s = st.q.trim();
  const mine = ((D && D.mine) || []).filter(w => match(w, s));
  let h = s ? '' : '<div class="wtools"><a data-all="open">Expand all</a><a data-all="shut">Collapse all</a></div>';
  h += grp('Target dictionary', D && D.connected ? mine.length + ' · newest first' : 'not connected', () => mine.length ? mine.map(w => row(w, true)).join('')
    : '<div class="empty dim">' + (D && D.connected ? (s ? 'None match.' : 'Empty.') : 'Not connected.') + '</div>');
  const groups = {};
  for (const w of BUILT) if (match(w, s)) (groups[w.group] = groups[w.group] || []).push(w);
  for (const [g, ws] of Object.entries(groups)) h += grp(g, ws.length, () => ws.map(w => row(w, false)).join(''));
  document.getElementById('wlist').innerHTML = h;
  detail();
}
function detail() {
  const el = document.getElementById('wdetail');
  const m = ((D && D.mine) || []).find(w => w.name === st.sel), b = BUILT.find(w => w.name === st.sel);
  const w = m || b;
  if (!w) { el.innerHTML = '<div class="card"><b>Word</b><div class="dim note">None selected.</div></div>'; return; }
  let h = '<div class="card"><span class="big">' + esc(w.name) + '</span>';
  if (w.stack) h += '<span class="mono dim">' + esc(w.stack) + '</span>';
  const text = m ? m.note : b.help;
  if (text) h += '<div class="note">' + esc(text) + '</div>';
  const kind = !m ? 'primitive (kernel)' : !m.def ? 'user definition' : m.def === ':' ? 'colon definition' : m.def === 'CODE' ? 'code definition' : esc(m.def);
  h += '<div class="row"><span class="dim">kind</span><span class="mono">' + kind + '</span></div>';
  h += '<div class="row"><span class="dim">' + (m ? 'location' : 'word set') + '</span><span>' + (m ? 'RAM dictionary' : esc(b.group)) + '</span></div>';
  if (m && m.bytes !== null) h += '<div class="row"><span class="dim">size</span><span>' + m.bytes + ' B</span></div>';
  if (m && m.file) h += '<div class="row"><span class="dim">defined in</span><span class="mono">' + esc(m.file) + (m.line ? ':' + m.line : '') + '</span></div>';
  h += '<div class="acts"><button class="btn" data-inspect="' + esc(w.name) + '">Inspect</button>';
  if (m && m.file) h += '<button class="btn alt" data-source="' + esc(w.name) + '">Go to source</button>';
  h += '</div></div>';
  el.innerHTML = h;
}

// ---- Memory ----
const LEG = [['kern', 'kernel'], ['accent', 'user dictionary'], ['dict', 'SAVE area'], ['stack', 'data stack'], ['free', 'return stack'], ['tab', 'register names'], ['other', 'other']];
function seg(p) {
  const tip = ' title="' + esc(p.full) + ' · ' + p.size + ' · $' + hex(p.lo) + '" data-goto="' + p.lo + '" style="flex:' + p.w.toFixed(2) + ' 1 0"';
  if (p.fill !== undefined) return '<div class="seg dict fill"' + tip + '><div class="u" style="width:' + Math.max(2, p.fill * 100).toFixed(1) + '%">' + (p.fill > 0.15 ? 'used' : '') + '</div><div class="t">' + esc(p.name) + '</div></div>';
  if (p.kind === 'free') return '<div class="seg free"' + tip + '><span>free</span><span class="rs" data-goto="' + (p.hi - 4) + '">return stack ↓</span></div>';
  return '<div class="seg ' + p.kind + '"' + tip + '>' + esc(p.name) + '</div>';
}
function memory() {
  const d = D;
  const chips = [];
  for (const w of d.where || []) chips.push('<span class="chip">' + esc(w.k) + ' ' + (w.word ? '<b>' + esc(w.word) + '</b> ' : '') + (w.num ? '<b class="n">' + (w.v | 0) + '</b>' : '<span class="dim">$' + hex(w.v) + '</span>') + '</span>');
  if (d.here) chips.push('<span class="chip">HERE <span class="dim">$' + d.here + '</span></span>');
  if (!(d.where || []).length) chips.push('<span class="chip">depth <b class="n">' + d.depth + '</b></span><span class="chip dim">PC, LR: target running</span>');
  document.getElementById('chips').innerHTML = chips.join('');
  let left = '';
  for (const b of d.bars) {
    left += '<section><div class="head"><b>' + esc(b.name) + '</b><span class="dim">' + b.total + ' · not to scale</span></div><div class="bar' + (b.name === 'RAM' ? ' ram' : '') + '">'
      + b.parts.map(seg).join('') + '</div></section>';
  }
  if (!d.bars.length) left += '<div class="dim">No map for this board.</div>';
  else left += '<div class="legend dim">' + LEG.map(([k, t]) => '<span><span class="sw" style="background:var(--' + k + ')"></span>' + t + '</span>').join('') + '</div>';
  left += '<section><div class="head"><b>User dictionary</b><span class="dim">oldest first</span></div>'
    + (d.words.length ? '<div class="tiles mono">' + d.words.map(w => '<button class="tile' + (st.word && st.word.toUpperCase() === w.name.toUpperCase() ? ' sel' : '') + '" data-inspect="' + esc(w.name) + '">' + esc(w.name) + '<span class="dim">' + w.bytes + ' B</span></button>').join('') + '</div>'
      : '<div class="dim">' + (d.connected ? 'Empty.' : 'Not connected.') + '</div>') + '</section>';
  document.getElementById('left').innerHTML = left;
  const pc = (n, of) => Math.min(100, 100 * n / of).toFixed(1) + '%';
  let aside = '<div class="card"><b>Data stack</b>'
    + '<div class="cells mono">' + (d.stack.length ? d.stack.map(s => '<span class="c">' + esc(s) + '</span>').join('') + '<span class="dim">← top</span>' : '<span class="dim">empty</span>') + '</div>'
    + '<div class="gauge"><div class="now" style="width:' + pc(d.depth, d.cells) + '"></div><div class="max" style="left:' + pc(d.deepest, d.cells) + '"></div></div>'
    + '<div class="row"><span class="dim">' + d.depth + ' / ' + d.cells + ' cells</span><span>max ' + d.deepest + '</span></div></div>';
  aside += '<div class="card"><b>Return stack</b>' + (d.rs
    ? '<div class="gauge"><div class="now" style="background:var(--free);width:' + pc(d.rs.now, 1024) + '"></div><div class="max" style="left:' + pc(d.rs.deepest, 1024) + '"></div></div>'
      + '<div class="row"><span class="dim">' + d.rs.now + ' B</span><span>max ' + d.rs.deepest + ' B</span></div><div class="dim note">scale: 1 KB of ' + Math.round(d.rs.room / 1024) + ' KB</div>'
    : '<div class="dim note">SP: target running</div>')
    + '<div class="dim note">max: observed by the host; no high-water mark in the kernel</div></div>';
  if (d.dict) aside += '<div class="card"><b>Dictionary</b>'
    + (d.dictLo ? '<div class="row"><span class="dim">starts</span><span class="mono">$' + d.dictLo + '</span></div>' : '')
    + (d.here ? '<div class="row"><span class="dim">HERE</span><span class="mono">$' + d.here + '</span></div>' : '')
    + '<div class="row"><span class="dim">used</span><span>' + d.dict.usedText + ' of ' + d.dict.sizeText + '</span></div></div>';
  document.getElementById('aside').innerHTML = aside;
}

// ---- Inspect ----
const link = n => '<a data-inspect="' + esc(n) + '">' + esc(n) + '</a>';
function inspected() {
  const w = W;
  document.getElementById('iname').textContent = w.name;
  document.getElementById('istack').textContent = w.stack;
  document.getElementById('ihelp').textContent = w.help;
  document.getElementById('ifile').innerHTML = w.source ? '<a data-source="' + esc(w.name) + '" class="mono">' + esc(w.source.file) + ':' + w.source.line + '</a>' : '';
  const src = w.source ? w.source.text.split('\\n') : null;
  const has = new Set(w.rows.filter(r => r.line !== null).map(r => r.line));
  let h = '<div class="stages">';
  h += '<div class="stage st-src"><h3>1 · Source</h3>' + (src ? '<div class="src mono">' + src.map((l, i) => '<div ' + (has.has(i) ? 'data-line="' + i + '"' : 'class="dead"') + ' id="L' + i + '">' + esc(l || ' ') + '</div>').join('') + '</div>'
    + (has.size ? '' : w.firmware ? '<p class="dim note">Compiled into the firmware: no line map.</p>' : '<p class="dim note">No line map: file not sent.</p>')
    : '<div class="dim note">' + (w.kind === 'builtin' ? 'primitive (kernel)' + (w.group ? ' · ' + esc(w.group) : '') : w.firmware ? 'Compiled into the firmware (library block).' : 'No source.') + '</div>') + '</div>';
  h += '<div class="stage st-where"><h3>2 · Location</h3>';
  if (w.firmware) h += '<div class="kv"><span class="k">in</span><span>the firmware (library block)</span></div>';
  if (w.header) h += '<div class="kv"><span class="k">header</span><a class="mono" data-goto="' + parseInt(w.header, 16) + '">$' + w.header + '</a></div>';
  if (w.lo) h += '<div class="kv"><span class="k">code</span><a class="mono" data-goto="' + parseInt(w.lo, 16) + '">$' + w.lo + '</a></div>';
  if (w.size !== null) h += '<div class="kv"><span class="k">size</span><span>' + w.size + ' B</span></div>';
  h += '<div class="kv"><span class="k">calls</span><span class="mono">' + (w.calls.length ? w.calls.map(link).join(' ') : '—') + '</span></div>';
  if (w.inlined.length) h += '<div class="kv"><span class="k">inlined</span><span class="mono">' + w.inlined.map(esc).join(' ') + '</span></div>';
  h += '<div class="kv"><span class="k">used by</span><span class="mono">' + (w.used.length ? w.used.map(link).join(' ') : '—') + '</span></div>';
  if (w.older) h += '<div class="kv"><span class="k">older versions</span><span>' + w.older + ' superseded, still in the dictionary</span></div>';
  h += '</div>';
  h += '<div class="stage st-code"><h3>3 · Machine code (Thumb-2)</h3>' + (w.rows.length
    ? '<div class="code mono">' + w.rows.map((r, i) => ['o', 'x', 'i', 'f'].map(c => '<span class="' + c + '" data-row="' + i + '">' + esc(c === 'o' ? '+' + r.off : c === 'x' ? r.hex : c === 'i' ? r.ins : r.forth) + '</span>').join('')).join('') + '</div>'
    : '<div class="dim note">' + esc(w.why || 'Nothing to decompile.') + '</div>') + '</div>';
  h += '<div class="stage st-bytes"><h3>4 · Memory</h3>' + (w.dump ? bytes() : '<div class="dim note">' + esc(w.why || 'Not read.') + '</div>') + '</div>';
  h += '</div>';
  document.getElementById('ibody').innerHTML = h;
  light();
}
function bytes() {
  const d = W.dump, out = [];
  for (let i = 0; i < d.bytes.length; i += 8) {
    let l = '<span class="a">' + hex(d.addr + i).slice(4) + '</span>';
    for (let j = i; j < Math.min(i + 8, d.bytes.length); j++) l += '<span id="B' + j + '"' + (j < d.head ? ' class="h"' : '') + '>' + h2(d.bytes[j]) + '</span> ';
    out.push('<div>' + l + '</div>');
  }
  return '<div class="bytes mono">' + out.join('') + '</div><p class="dim note">dim: header (link, name)</p>';
}
function light() {
  document.querySelectorAll('#ibody .hl').forEach(e => e.classList.remove('hl'));
  if (!W || !HL) return;
  const rows = W.rows.map((r, i) => i).filter(i => HL.row !== undefined ? i === HL.row : W.rows[i].line === HL.line);
  const line = HL.line !== undefined ? HL.line : W.rows[HL.row] && W.rows[HL.row].line;
  if (line !== null && line !== undefined) { const el = document.getElementById('L' + line); if (el) el.classList.add('hl'); }
  for (const i of rows) {
    document.querySelectorAll('#ibody [data-row="' + i + '"]').forEach(e => e.classList.add('hl'));
    if (W.dump) {
      const start = W.rows[i].addr - W.dump.addr;
      for (let j = start; j < start + W.rows[i].n; j++) { const b = document.getElementById('B' + j); if (b) b.classList.add('hl'); }
    }
  }
}

window.addEventListener('message', ({ data }) => {
  if (data.builtins) { BUILT = data.builtins; LAYOUT = data.layout || null; if (D) words(); pboard(); return; }
  if (data.show) { if (data.view) { st.pview = data.view; save(); pview(); } if (data.word) inspect(data.word); else tab(data.show); return; }
  if (data.inspect) { W = data.inspect; HL = null; inspected(); return; }
  if ('pincfg' in data) { CFG = data.pincfg; if (!CFG) S = []; pinRows(); pboard(); return; }
  if (data.pinsamp) { const [t, i, o, e] = data.pinsamp; S.push({ t, i, o, e }); while (S.length && S[0].t < t - 62000) S.shift(); return; }
  if (data.live) { const el = document.getElementById('lv-' + data.live.tab); if (el) el.innerHTML = data.live.html; return; }
  if (data.pinsamps) { for (const [t, i, o, e] of data.pinsamps) S.push({ t, i, o, e }); const t = S.length ? S[S.length - 1].t : 0; let k = 0; while (k < S.length && S[k].t < t - 62000) k++; if (k) S.splice(0, k); return; }
  D = data;
  document.getElementById('conn').textContent = D.board + ' · ' + D.port + (D.halted ? ' · stopped at a breakpoint' : '');
  memory(); words(); pinRows(); foot();
});
// ---- Pins ----
const KORD = { out: 0, in: 1, pwm: 2, periph: 3, none: 4 };
function wins() {
  document.querySelectorAll('[data-win]').forEach(b => b.classList.toggle('on', Number(b.dataset.win) === st.win));
  document.getElementById('pfrom').textContent = '−' + st.win + ' s';
}
function pinRows() {
  const el = document.getElementById('prows');
  document.getElementById('pnote').textContent = 'Source: SIO.GPIO_IN / SIO.GPIO_OUT, read ' + (CFG && CFG.via === 'probe' ? 'through the Debug Probe, while the program runs' : 'through the console, at the ok prompt') + '. Pins owned by a peripheral are not traced.';
  if (!CFG || CFG.why) { el.innerHTML = '<div class="empty dim pnote">' + (CFG ? esc(CFG.why) : D && D.connected ? 'Reading…' : 'Not connected.') + '</div>'; return; }
  const ps = CFG.pins.filter(p => st.all || p.kind !== 'none' || st.extra.includes(p.g)).sort((a, b) => KORD[a.kind] - KORD[b.kind] || a.g - b.g);
  el.innerHTML = ps.length ? ps.map(p => {
    let now = '', tr = '<svg viewBox="0 0 1000 40" preserveAspectRatio="none" aria-hidden="true"><path id="tr' + p.g + '" fill="none" stroke="' + (p.kind === 'out' ? 'var(--accent)' : '#7FB8E6') + '" stroke-width="2" vector-effect="non-scaling-stroke"></path></svg>';
    if (p.kind === 'out') now = '<button class="dot out" id="d' + p.g + '" data-drive="' + p.g + '" title="GP' + p.g + ': click to toggle"></button>';
    else if (p.kind === 'in') now = '<button class="dot in" id="d' + p.g + '" data-drive="' + p.g + '" title="GP' + p.g + ': click for ' + (p.pull === 'pull-up' ? 'pull-down' : 'pull-up') + '"></button>';
    else if (p.kind === 'pwm') { now = '<span class="dim small">PWM</span>'; tr = '<div class="pwm">' + esc(p.note) + '</div>'; }
    else if (p.kind === 'periph') { now = '<span class="dim small">busy</span>'; tr = '<div class="busy"></div>'; }
    else now = '<span class="dim small" id="d' + p.g + '"></span>';
    return '<div class="pgrid prow"><span class="g">GP' + p.g + '</span><span' + (p.kind === 'periph' || p.kind === 'none' ? ' class="dim"' : '') + '>' + esc(p.text) + '</span><span>' + now + '</span>' + tr + '</div>';
  }).join('') : '<div class="empty dim pnote">No GPIO configured.</div>';
  document.getElementById('pall').textContent = st.all ? 'Show pins in use' : 'Show all ' + CFG.pins.length;
  traces();
}
function traces() {
  if (!CFG || !CFG.pins) return;
  const now = paused && S.length ? S[S.length - 1].t : Date.now(), win = st.win * 1000, from = now - win;
  const vis = S.filter(s => s.t >= from - 2000);
  const x = t => Math.min(1000, Math.max(0, (t - from) / win * 1000)).toFixed(1);
  for (const p of CFG.pins) {
    const path = document.getElementById('tr' + p.g), dot = document.getElementById('d' + p.g);
    if (!path && !dot) continue;
    const lv = s => (((s.e >>> p.g) & 1 ? s.o : s.i) >>> p.g) & 1;
    if (path) {
      let d = '', prev = null, last = null;
      for (const s of vis) {
        const y = lv(s) ? 6 : 34;
        if (!last || s.t - last.t > 1500) d += 'M' + x(s.t) + ' ' + y;
        else if (y !== prev) d += 'H' + x(s.t) + 'V' + y;
        prev = y; last = s;
      }
      if (last) d += 'H' + x(Math.min(now, last.t + 1500));
      path.setAttribute('d', d);
    }
    if (dot && S.length) {
      const hi = lv(S[S.length - 1]);
      dot.classList.toggle('hi', !!hi);
      if (p.kind === 'none') dot.textContent = hi ? 'high' : 'low';
    }
  }
  blevels();
  RATE = paused ? RATE : S.filter(s => s.t > now - 2000).length / 2;
  if (st.tab === 'Pins') foot();
}
function foot() {
  if (!D) return;
  const f = [D.board, D.port];
  if (st.tab === 'Pins') f.push(paused ? 'paused' : RATE ? RATE.toFixed(0) + ' samples/s' + (CFG && CFG.via ? ' · ' + (CFG.via === 'probe' ? 'Debug Probe' : 'console') : '') : '');
  else if (D.dict) f.push(D.dict.freeText + ' free');
  document.getElementById('foot').innerHTML = f.filter(Boolean).map(t => '<span>' + esc(t) + '</span>').join('');
}
document.getElementById('ppause').addEventListener('click', e => { paused = !paused; e.target.textContent = paused ? 'Resume' : 'Pause'; vs.postMessage({ pause: paused }); foot(); });
document.getElementById('pall').addEventListener('click', () => { st.all = !st.all; save(); pinRows(); });
const pnew = document.getElementById('pnew');
document.getElementById('padd').addEventListener('click', () => { pnew.hidden = false; pnew.focus(); });
pnew.addEventListener('keydown', e => {
  if (e.key === 'Escape') { pnew.hidden = true; return; }
  if (e.key !== 'Enter') return;
  const g = parseInt(pnew.value.replace(/^\\s*gp/i, ''), 10);
  if (CFG && CFG.pins && CFG.pins.some(p => p.g === g)) { st.extra = [...new Set([...st.extra, g])]; save(); pinRows(); pnew.value = ''; pnew.hidden = true; }
  else pnew.select();
});
setInterval(() => { if (st.tab === 'Pins' && !paused) traces(); }, 100);

// ---- Analog, PWM, Buses: drawn by the extension (periphview.js); the choices sent to it ----
let arun = false;
function lvSend() {
  document.querySelectorAll('[data-ach]').forEach(b => b.classList.toggle('on', st.adcOn.includes(Number(b.dataset.ach))));
  document.querySelectorAll('[data-awin]').forEach(b => b.classList.toggle('on', Number(b.dataset.awin) === st.awin));
  document.getElementById('arun').textContent = arun ? 'Stop' : 'Start';
  document.getElementById('pwmall').textContent = st.pwmAll ? 'Show slices in use' : 'Show all 12';
  vs.postMessage({ lv: { on: st.adcOn, win: st.awin, all: st.pwmAll, run: arun } });
}
document.getElementById('achs').addEventListener('click', e => { const b = e.target.closest('[data-ach]'); if (!b) return; const n = Number(b.dataset.ach); st.adcOn = st.adcOn.includes(n) ? st.adcOn.filter(x => x !== n) : [...st.adcOn, n].sort(); save(); lvSend(); });
document.querySelectorAll('[data-awin]').forEach(b => b.addEventListener('click', () => { st.awin = Number(b.dataset.awin); save(); lvSend(); }));
document.getElementById('arun').addEventListener('click', () => { arun = !arun; lvSend(); });
document.getElementById('pwmall').addEventListener('click', () => { st.pwmAll = !st.pwmAll; save(); lvSend(); });
lvSend();
wins();

// ---- Pins: the board ----
function pview() {
  document.querySelectorAll('[data-pview]').forEach(b => b.classList.toggle('on', b.dataset.pview === st.pview));
  document.getElementById('pv-Traces').hidden = st.pview !== 'Traces';
  document.getElementById('pv-Board').hidden = st.pview !== 'Board';
  document.getElementById('pctl').style.display = st.pview === 'Traces' ? '' : 'none';
  document.getElementById('phint').textContent = st.pview === 'Traces'
    ? 'output: click to toggle · input: click to swap pull'
    : 'output: click to toggle';
}
const pinNo = g => { const k = LAYOUT.left.indexOf(g); return k >= 0 ? k + 1 : 40 - LAYOUT.right.indexOf(g); };
const lastLevel = g => { const s = S[S.length - 1]; return s ? ((((s.e >>> g) & 1 ? s.o : s.i) >>> g) & 1) : null; };
const duty = x => { const m = /duty (\\d+) %/.exec(x.note || ''); return m ? ' · ' + m[1] + ' %' : ''; };
function fnText(x) {
  const names = (CFG.names && CFG.names[x.g]) || [];
  if (x.kind === 'out') return 'out' + (names.length ? ' · ' + names.join(', ') : '');
  if (x.kind === 'pwm') return x.text.replace(/^out · /, '') + duty(x);
  return x.kind === 'none' ? '' : x.text;
}
function pboard() {
  const el = document.getElementById('pv-Board');
  if (!LAYOUT) { el.innerHTML = ''; return; }
  if (!CFG || CFG.why) { el.innerHTML = '<div class="empty dim pnote">' + (CFG ? esc(CFG.why) : D && D.connected ? 'Reading…' : 'Not connected.') + '</div>'; return; }
  const by = new Map(CFG.pins.map(p => [p.g, p]));
  const pin = (p, side, k) => {
    const num = side === 'l' ? k + 1 : 40 - k;
    if (typeof p !== 'number') return '<div class="bp pw ' + side + '"><span class="bn">' + num + '</span><span class="bd pw"></span><span class="bl dim">' + esc(p) + '</span><span class="bf"></span></div>';
    const x = by.get(p), kind = x ? x.kind : 'none';
    return '<div class="bp ' + side + (st.pin === p ? ' sel' : '') + '" data-pin="' + p + '"><span class="bn">' + num + '</span>'
      + '<span class="bd ' + kind + '" id="b' + p + '"' + (kind === 'out' ? ' data-drive="' + p + '" title="GP' + p + ': click to toggle"' : '') + '></span>'
      + '<span class="bl' + (kind === 'none' ? ' dim' : '') + '">GP' + p + '</span><span class="bf ' + kind + '">' + esc(x ? fnText(x) : '') + '</span></div>';
  };
  const dot = (c, t) => '<span><span class="bd ' + c + '"></span>' + t + '</span>';
  el.innerHTML = '<div class="bbody"><div class="bwrap"><div class="bgrid"><div class="bcol">' + LAYOUT.left.map((p, k) => pin(p, 'l', k)).join('') + '</div>'
    + '<div class="pcb"><div class="usb"></div><div class="chip">RP2350</div><div class="bname">' + esc(LAYOUT.name) + '</div></div>'
    + '<div class="bcol">' + LAYOUT.right.map((p, k) => pin(p, 'r', k)).join('') + '</div></div></div>'
    + '<aside class="baside"><div id="pcard"></div><div class="card key"><b>Key</b>'
    + dot('out hi', 'output, high') + dot('out', 'output, low') + dot('in hi', 'input, high <span class="dim">(hollow: low)</span>') + dot('pwm', 'PWM')
    + dot('periph', 'given to a peripheral') + dot('none', 'not set up') + dot('pw', 'power, ground, control') + '</div></aside></div>';
  pcard(); blevels();
}
function pcard() {
  const el = document.getElementById('pcard');
  if (!el) return;
  const x = CFG && CFG.pins && CFG.pins.find(p => p.g === st.pin);
  if (!x) { el.innerHTML = '<div class="card"><b>Pin</b><div class="dim note">None selected.</div></div>'; return; }
  const names = (CFG.names && CFG.names[x.g]) || [];
  const row = (k, v) => '<div class="row"><span class="dim">' + k + '</span><span>' + v + '</span></div>';
  let h = '<div class="card"><div><span class="big">GP' + x.g + '</span> <span class="dim">pin ' + pinNo(x.g) + '</span></div>';
  h += row('function', esc(x.kind === 'out' ? 'SIO · output' : x.kind === 'in' ? 'SIO · input' : x.kind === 'none' ? 'not set up' : x.text));
  if (x.kind === 'out' || x.kind === 'in') h += row('level', '<span id="plv"></span>');
  if (names.length) h += row('CONSTANT', names.map(n => '<a class="mono" data-inspect="' + esc(n) + '">' + esc(n) + '</a>').join(' '));
  if (x.kind === 'out' || x.kind === 'in') h += row('pad', esc([x.pull === 'floating' ? 'no pull' : x.pull, x.drive].filter(Boolean).join(' · ')));
  if (x.kind === 'pwm') h += row('PWM', esc(x.note || ''));
  h += '<div class="acts">' + (x.kind === 'out' ? '<button class="btn" data-drive="' + x.g + '">Toggle</button>' : x.kind === 'in' ? '<button class="btn" data-drive="' + x.g + '">Swap pull</button>' : '')
    + '<button class="btn alt" data-ctrl="' + x.g + '">GPIO' + x.g + '_CTRL</button><button class="btn alt" data-trace="' + x.g + '">Trace</button></div></div>';
  el.innerHTML = h;
  blevels();
}
function blevels() {
  if (!CFG || !CFG.pins || st.pview !== 'Board') return;
  for (const x of CFG.pins) {
    const d = document.getElementById('b' + x.g), lv = lastLevel(x.g);
    if (d && (x.kind === 'out' || x.kind === 'in')) d.classList.toggle('hi', lv === 1);
    if (x.g === st.pin) { const e = document.getElementById('plv'); if (e) { e.textContent = lv === null ? '—' : lv ? 'high' : 'low'; e.style.color = lv ? (x.kind === 'out' ? 'var(--accent)' : '#7FB8E6') : ''; } }
  }
}
pview();

tab(st.tab);
if (st.tab === 'Inspect' && st.word) inspect(st.word);
vs.postMessage({ ready: true });
</script></body></html>`;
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
    const p = { g, kind: 'none', text: 'not set up' };
    if (x.func === 'SIO') {
      const pad = get('PADS_BANK0', `GPIO${g}`);
      p.kind = x.oe ? 'out' : 'in';
      p.pull = pad === undefined ? '' : (pad >> 3) & 1 ? 'pull-up' : (pad >> 2) & 1 ? 'pull-down' : 'floating';
      p.text = x.oe ? 'out' : 'in' + (p.pull ? ' · ' + p.pull : '');
      if (pad !== undefined) p.drive = ['2 mA', '4 mA', '8 mA', '12 mA'][(pad >> 4) & 3];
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

module.exports = { Overview };
