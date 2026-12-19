// views.js - the Forth panel: Board, Stacks, Words. They only show what the Forth
// service knows and call commands; none of them talks to the board itself.
'use strict';
const C = require('./colours');
const crypto = require('crypto');

const BUILTINS = require('../data/builtins.json');
const BOARDS = require('../boards');
const ASM = require('./asmdoc');
const WG = require('./wordgroups');
const kb = n => (n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`);
// media/palette.css, for pages that carry their styles inline (Scope, Profile)
let paletteCss = null;
function palette() {
  if (paletteCss === null) {
    try { paletteCss = require('fs').readFileSync(require('path').join(__dirname, '..', 'media', 'palette.css'), 'utf8'); }
    catch { paletteCss = ''; }
  }
  return paletteCss;
}

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---- Board ----
class BoardTree {
  constructor(vscode, forth) {
    this.vscode = vscode; this.forth = forth;
    this.ev = new vscode.EventEmitter();
    this.onDidChangeTreeData = this.ev.event;
    forth.on('state', () => this.ev.fire());
    forth.on('changed', () => this.ev.fire());
  }
  item(label, icon, command, desc, tip, args) {
    const t = new this.vscode.TreeItem(label, 0);
    // the icon's colour: the group the row belongs to (the mockups' Board view (now Target) icons, A)
    const col = GROUP_COLOUR[command] || GROUP_COLOUR[icon];
    t.iconPath = new this.vscode.ThemeIcon(icon, col && this.vscode.ThemeColor ? new this.vscode.ThemeColor(col) : undefined);
    if (command) t.command = { command, title: label, ...(args ? { arguments: args } : {}) };
    if (desc) t.description = desc;
    if (tip) t.tooltip = tip;
    return t;
  }
  getTreeItem(e) { return e; }
  getChildren(e) {
    if (e) return [];
    const f = this.forth, i = (...a) => this.item(...a);
    const state = {
      off: i('Not connected', 'debug-disconnect', 'forth.connect', 'Click to connect'),
      connecting: i('Connecting…', 'sync~spin'),
      lost: i('Connection lost', 'warning', 'forth.connect', 'reconnecting…'),
    }[f.state] || i(f.board || 'Target', 'circle-filled', 'forth.disconnect', f.port + (f.dict ? ` · ${kb(f.dict.size - f.dict.used)} free` : ''), 'Connected. Click to disconnect.');
    const rows = [state];
    rows.push(i('Overview', 'layout', 'forth.overview', '', 'Words, Map, Memory, Inspect, Pins, Analog, PWM, Buses'));
    if (f.connected) {
      rows.push(i('Scope', 'graph-line', 'forth.plot', 'plot'));
      rows.push(i('Debug', 'debug-alt', 'forth.debug', 'SWD', 'Breakpoints in words, stepping by word, and the stack at each line. Needs the Debug Probe.'));
      rows.push(i('Profile', 'flame', 'forth.profile', 'PC sampling', 'Samples the program counter while a Forth phrase runs, and shades the source lines by their share of the time. Needs the Debug Probe.'));
      rows.push(i('New notebook', 'notebook', 'forth.newNotebook', '.fthnb'));
      rows.push(i('SAVE to flash', 'save', 'forth.save', 'SAVE'));
      rows.push(i('Reset target', 'debug-restart', 'forth.reset'));
    }
    rows.push(i('Flash firmware', 'zap', 'forth.flash', f.board ? f.board : ''));
    return rows;
  }
}

// The Target view's icon colours, by group: the theme's chart colours, so light and
// high-contrast themes give their own shades. Keyed by command, or by icon for the
// connection rows (connected: green; lost: red; not connected: none).
const GROUP_COLOUR = {
  'circle-filled': C.live, warning: C.danger,
  'forth.overview': C.view, 'forth.boardPicture': C.view, 'forth.memory': C.view,
  'forth.plot': C.scope,
  'forth.debug': C.probe, 'forth.profile': C.probe,
  'forth.newNotebook': C.notebook,
  'forth.save': C.danger, 'forth.reset': C.danger, 'forth.flash': C.danger,
};

// ---- Stacks ----
function nonce() { return crypto.randomBytes(12).toString('base64').replace(/[^A-Za-z0-9]/g, ''); }

class StacksView {
  constructor(vscode, forth) {
    this.vscode = vscode; this.forth = forth; this.view = null; this.hex = false;
    forth.on('changed', () => this.draw());
    forth.on('state', () => this.draw());
  }
  resolveWebviewView(view) {
    this.view = view;
    view.webview.options = { enableScripts: true };
    view.webview.onDidReceiveMessage(m => {
      if (m.hex !== undefined) { this.hex = m.hex; this.draw(); }
      if (m.mem !== undefined) this.vscode.commands.executeCommand('forth.memory', m.mem >>> 0);
    });
    this.draw();
  }
  draw() {
    if (!this.view) return;
    const f = this.forth, n = nonce();
    const fmt = v => {
      const x = parseInt(v, f.stack.base);
      if (Number.isNaN(x)) return esc(v);
      return this.hex ? '$' + (x >>> 0).toString(16).toUpperCase() : String(x | 0);
    };
    const items = f.stack.items.slice().reverse();
    const rows = !f.connected ? '<p class="dim">Not connected.</p>'
      : !items.length ? '<p class="dim">Empty.</p>'
        : `<table>${items.map((v, k) => `<tr class="${k === 0 ? 'top' : ''}"><td class="i">${k === 0 ? 'TOS' : k}</td><td class="v" data-mem="${parseInt(v, f.stack.base) >>> 0}" title="Show in Memory">${fmt(v)}</td></tr>`).join('')}</table>`;
    this.view.webview.html = `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${n}';">
<style>
body{font-family:var(--vscode-editor-font-family);font-size:var(--vscode-editor-font-size);color:var(--vscode-foreground);padding:4px 8px}
table{border-collapse:collapse;width:100%}td{padding:2px 6px;border-bottom:1px solid var(--vscode-widget-border,transparent)}
td.i{color:var(--vscode-descriptionForeground);width:3em}td.v{text-align:right;font-variant-numeric:tabular-nums;cursor:pointer}td.v:hover{text-decoration:underline}
tr.top td.v{color:var(--vscode-terminal-ansiYellow);font-weight:bold}
.dim{color:var(--vscode-descriptionForeground)}.bar{display:flex;justify-content:space-between;align-items:center;margin-bottom:4px}
button{background:none;border:1px solid var(--vscode-button-border,var(--vscode-widget-border));color:var(--vscode-foreground);cursor:pointer;padding:1px 8px;border-radius:2px}
</style></head><body>
<div class="bar"><span class="dim">Data stack · ${f.stack.items.length}</span><button id="b">${this.hex ? 'hex' : 'dec'}</button></div>
${rows}
<script nonce="${n}">const vs=acquireVsCodeApi();document.getElementById('b').onclick=()=>vs.postMessage({hex:${!this.hex}});
document.querySelectorAll('[data-mem]').forEach(e=>e.onclick=()=>vs.postMessage({mem:+e.dataset.mem}));</script>
</body></html>`;
  }
}

// ---- Words ----
class WordsTree {
  constructor(vscode, forth, index) {
    this.vscode = vscode; this.forth = forth; this.index = index;   // index(): the model.Index
    this.ev = new vscode.EventEmitter();
    this.onDidChangeTreeData = this.ev.event;
    forth.on('changed', () => this.ev.fire());
  }
  refresh() { this.ev.fire(); }
  group(label, kind, data, open) {
    const t = new this.vscode.TreeItem(label, open ? 2 : 1);
    t.kind = kind; t.data = data;
    return t;
  }
  word(name, desc, tip) {
    const t = new this.vscode.TreeItem(name, 0);
    t.description = desc || '';
    if (tip) t.tooltip = tip;
    t.contextValue = 'word';
    t.word = name;
    t.command = { command: 'forth.inspect', title: 'Inspect', arguments: [name] };
    return t;
  }
  getTreeItem(e) { return e; }
  // a group row with an icon in a palette colour (media/palette.css)
  icon(t, name, colour) {
    t.iconPath = new this.vscode.ThemeIcon(name, this.vscode.ThemeColor ? new this.vscode.ThemeColor(colour) : undefined);
    return t;
  }

  getChildren(e) {
    const ix = this.index();
    if (!e) {
      // the groups, as in the Overview's Words tab: src/wordgroups.js
      return WG.top(ix, this.forth).map(gr => {
        const t = this.icon(this.group(`${gr.label} (${gr.count})`, gr.key, gr.data || null, gr.key === 'board'), 'symbol-namespace', C[gr.meaning]);
        if (gr.addr) t.description = `block ${gr.addr}`;
        return t;
      });
    }
    const stackOf = n => { const d = ix.word(n); return d ? d.stack : ''; };
    switch (e.kind) {
      case 'board': return this.forth.words.map(n => this.word(n, stackOf(n)));
      case 'drivers': return e.data.map(f => {
        const t = this.group(f.file, 'dfile', f);
        t.description = `${f.words.length} words` + (f.where === 'lib' ? ' · sent from lib/' : '');
        t.iconPath = new this.vscode.ThemeIcon('file-code', this.vscode.ThemeColor ? new this.vscode.ThemeColor(C.block) : undefined);
        return t;
      });
      // the assembler in three parts (src/asmdoc.js): the instruction set, by
      // instruction; its operations; its internals, shown and labelled
      case 'asm': {
        const words = new Map(e.data.flatMap(f => f.words.map(([n, st, note]) => [n, { st, note }])));
        const has = w => words.has(w);
        const ins = Object.values(ASM.I).filter(v => v.words.some(has));
        const ops = Object.keys(ASM.O).filter(has), int = Object.keys(ASM.N).filter(has);
        const part = (label, desc, kind, data, icon, colour, n) => {
          const t = this.group(`${label} (${n})`, kind, data);
          t.description = desc;
          t.iconPath = new this.vscode.ThemeIcon(icon, this.vscode.ThemeColor ? new this.vscode.ThemeColor(colour) : undefined);
          return t;
        };
        return [part('Instruction set', 'Thumb-2', 'isa', { ins, words }, 'symbol-operator', C.block, ins.reduce((n, v) => n + v.words.filter(has).length, 0)),
          part('Assembler operations', 'structure, registers, conditions', 'aops', { ops, words }, 'symbol-keyword', C.block, ops.length),
          part('Internals', 'encoders and state', 'aint', { int, words }, 'gear', C.block, int.length)];
      }
      case 'isa': return ASM.GROUPS.filter(g => e.data.ins.some(v => v.group === g)).map(g => this.group(g, 'isagroup', { ...e.data, g }));
      case 'isagroup': return e.data.ins.filter(v => v.group === e.data.g).map(v => {
        const t = this.word(v.words[0], v.words.join(' '), v.text);
        t.label = v.mn;
        t.iconPath = new this.vscode.ThemeIcon('symbol-operator', this.vscode.ThemeColor ? new this.vscode.ThemeColor(C.block) : undefined);
        return t;
      });
      case 'aops': return ASM.OGROUPS.filter(g => e.data.ops.some(w => ASM.O[w].group === g)).map(g => {
        const t = this.group(g, 'aopgroup', e.data.ops.filter(w => ASM.O[w].group === g));
        t.description = t.data.slice(0, 5).join(' ') + (t.data.length > 5 ? ' …' : '');
        return t;
      });
      case 'aopgroup': return e.data.map(w => this.word(w, '', ASM.O[w].text));
      case 'aint': return e.data.int.map(w => this.word(w, ASM.N[w], ASM.N[w]));
      case 'dfile': return e.data.words.map(([n, st, note]) => this.word(n, st, note));
      // the system block by purpose: its words, the flash and boot ROM words, the kernel's
      // addresses (kernel.fth), and the internals, shown and labelled
      case 'system': return WG.systemParts(e.data).map(p => {
        const t = this.icon(this.group(`${p.label} (${p.words.length})`, 'sgroup', p.words, p.label === 'Words'), p.icon, C.block);
        t.description = p.desc;
        return t;
      });
      case 'sgroup': return e.data.map(w => this.word(w.name, w.stack, w.note));
      case 'builtins': return WG.builtinParts(this.forth.board).map(p => this.icon(this.group(p.label, 'bgroup', p.words.map(w => w.name)), 'symbol-method', C.kernel));
      case 'bgroup': return e.data.map(n => this.word(n, BUILTINS[n][0], BUILTINS[n][1]));
      case 'periphs': return Object.values(ix.periphs).sort((a, b) => a.name.localeCompare(b.name)).map(p => {
        const t = this.group(p.name, 'periph', p);
        t.description = `${p.regs.size} registers`;
        t.iconPath = new this.vscode.ThemeIcon('symbol-structure', this.vscode.ThemeColor ? new this.vscode.ThemeColor(C.block) : undefined);
        return t;
      });
      case 'periph': return [...e.data.regs.values()].map(r => this.word(`${e.data.name}.${r.name}`, '$' + (r.addr >>> 0).toString(16).toUpperCase(), r.desc));
      default: return [];
    }
  }
}

module.exports = { BoardTree, StacksView, WordsTree, esc, nonce, kb, palette };
