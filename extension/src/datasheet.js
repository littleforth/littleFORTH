// datasheet.js - the Datasheet panel: the RP2350 datasheet, as Raspberry Pi publishes
// it, beside the code, opened at the page of a register, a peripheral or a section.
// The PDF and pdf.js are in datasheet/ (tools/datasheet.js puts pdf.js there when the
// extension is packaged); the page of each name is in data/rp2350.datasheet.json.
// A page here is its place in the PDF, from 1; the number printed on it is one less,
// and is the one shown.
// The same panel shows the Armv8-M Architecture Reference Manual, which Arm does not allow
// to be copied: it is downloaded from Arm, once, when the user asks for it (Manual).
'use strict';
const fs = require('fs');
const path = require('path');
const { nonce } = require('./views');
const EXT = path.join(__dirname, '..');
const DIR = path.join(EXT, 'datasheet'), MEDIA = path.join(EXT, 'media');
const D = require('../data/rp2350.datasheet.json');
const PERIPH = require('../data/rp2350.periph.json');

// the register file's names that the datasheet heads differently
const HEADS = { PPB: 'M33', PPB_NS: 'M33', SIO_NS: 'SIO', EPPB: 'M33_EPPB', XIP_CTRL: 'XIP', OTP_DATA_RAW: 'OTP_DATA' };
const HOME = { BOOTRAM: '4.3. Boot RAM', HSTX_FIFO: '12.11. HSTX', HSTX_CTRL: '12.11. HSTX', USB_DPRAM: '12.7.1.1.3. USB DPRAM', PPB: '3.7.5. List of registers', PPB_NS: '3.7.5. List of registers' };
const LIST = /^[\d.]+ (List of .*|Registers|Overview)$/i;
const headOf = p => HEADS[p] || (D.regs[p] ? p : [p.replace(/\d+$/, ''), p.replace(/_[A-Z]+$/, '')].find(h => D.regs[h]) || null);

// the start of a peripheral's own section: the closest one round its first register
function home(periph) {
  const own = D.sections.find(s => s[0] === HOME[periph]);
  if (own) return { page: own[1], line: own[0] };
  const head = headOf(periph);
  if (!head) return null;
  const first = Math.min(...Object.values(D.regs[head]));
  const up = [];
  for (const s of D.sections) if (s[1] <= first) { up.length = s[2]; up[s[2]] = s; }
  const s = up.filter(x => x && !LIST.test(x[0])).pop();
  return { page: s[1], line: s[0] };
}

// Where a name is: {name, page, head, line}, or null. UART0.UARTFR, UART0, ADC.CS.AINSEL
// (its register). head, line: what to look for on the page, to scroll to it.
function find(name) {
  const [p, r] = String(name || '').toUpperCase().split('.');
  if (!p || !(PERIPH[p] || D.regs[p])) return null;
  const head = headOf(p);
  if (!r) { const h = home(p); return h && { name: p, ...h }; }
  const t = head && D.regs[head];
  const known = (PERIPH[p] && PERIPH[p].regs.some(x => x.n === r)) || (t && r in t);
  if (!known) return null;
  // the register file calls ACCESSCTRL.PSM (offset 0x0dc) RSM
  const n = t && [r, r.replace(/\d+$/, ''), r === 'RSM' ? 'PSM' : r].find(x => x in t);
  if (n) return { name: `${p}.${r}`, page: t[n], head, reg: n };
  const h = home(p);          // not headed in the datasheet on its own: its peripheral's section
  return h && { name: `${p}.${r}`, ...h };
}

// the names the box searches: each peripheral, each register once for its type, each section
let all = null;
function list() {
  if (all) return all;
  all = [];
  const desc = new Map(), periph = new Map();
  for (const [p, v] of Object.entries(PERIPH)) {
    const h = headOf(p);
    if (!h) continue;
    const t = p.replace(/\d+$/, '') === h ? h : p;
    if (!periph.has(t)) periph.set(t, v.desc || '');
    for (const r of v.regs) if (!desc.has(`${h}.${r.n}`)) desc.set(`${h}.${r.n}`, r.d || '');
  }
  for (const [t] of periph) { const h = home(t); if (h) all.push({ name: t, note: h.line, page: h.page, line: h.line, rank: 0 }); }
  for (const [h, t] of Object.entries(D.regs)) for (const [r, page] of Object.entries(t)) all.push({ name: `${h}.${r}`, short: r, note: (desc.get(`${h}.${r}`) || '').split('\n')[0], page, head: h, reg: r, rank: 1 });
  for (const [title, page] of D.sections) all.push({ name: title, note: '', page, line: title, rank: 2 });
  return all;
}
function search(q, max = 12) {
  const s = String(q || '').trim().toUpperCase();
  if (!s) return [];
  const out = [], exact = find(s);
  if (exact) out.push({ ...exact, note: exact.line || '' });
  const score = x => {
    const n = x.name.toUpperCase(), r = (x.short || x.name).toUpperCase(), title = x.rank === 2 ? n.replace(/^[\dA-Z.]+ /, '') : r;
    if (n === s || r === s) return 0;
    if (n.startsWith(s)) return 1 + x.rank / 10;
    if (r.startsWith(s) || title.startsWith(s)) return 1.5 + x.rank / 10;
    return n.includes(s) ? 2 + x.rank / 10 : -1;
  };
  const hits = list().map(x => [score(x), x]).filter(h => h[0] >= 0).sort((a, b) => a[0] - b[0] || a[1].page - b[1].page);
  for (const [, x] of hits) {
    if (out.length >= max) break;
    if (!out.some(o => o.page === x.page && (o.reg || o.line) === (x.reg || x.line))) out.push(x);
  }
  return out.map(({ name, note, page, head, reg, line }) => ({ name, note, page, head, reg, line }));
}

// The panel's page. d: {pdf, n (its pages), off (1 if the printed number is one less),
// hint, foot, outline (the sections are read from the PDF itself)}
function html(webview, vscode, d) {
  const n = nonce(), src = webview.cspSource || '';
  const uri = f => { const u = vscode.Uri.file(f); return String(webview.asWebviewUri ? webview.asWebviewUri(u) : u); };
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${src} data: blob:; font-src ${src} data: blob:; style-src ${src} 'unsafe-inline'; script-src 'nonce-${n}' ${src}; worker-src blob:; connect-src ${src};">
<link rel="stylesheet" href="${uri(path.join(MEDIA, 'palette.css'))}"><link rel="stylesheet" href="${uri(path.join(MEDIA, 'datasheet.css'))}">
</head><body data-pdf="${uri(d.pdf)}" data-lib="${uri(path.join(DIR, 'pdf.min.mjs'))}" data-worker="${uri(path.join(DIR, 'pdf.worker.min.mjs'))}" data-pages="${d.n}" data-off="${d.off}"${d.outline ? ' data-outline="1"' : ''}>
<header>
<button id="back" title="Back" aria-label="Back" disabled>‹</button><button id="fwd" title="Forward" aria-label="Forward" disabled>›</button>
<span class="box"><input id="q" type="text" placeholder="${d.hint}" aria-label="Find: ${d.hint}" autocomplete="off" spellcheck="false"><div id="hits" role="listbox" hidden></div></span>
<span id="sec" class="dim"></span><span class="grow"></span>
<label class="pg">page <input id="page" type="text" inputmode="numeric" aria-label="Page"> <span class="dim">of ${(d.n - d.off).toLocaleString('en-US')}</span></label>
<button id="out" title="Zoom out" aria-label="Zoom out">−</button><button id="fit" title="Fit the page to the width of the panel">Fit width</button><button id="in" title="Zoom in" aria-label="Zoom in">+</button>
</header>
<div id="say" role="status"></div>
<main id="view" tabindex="0"><div id="pages"></div></main>
<footer>${d.foot}</footer>
<script type="module" nonce="${n}" src="${uri(path.join(MEDIA, 'datasheet.js'))}"></script>
</body></html>`;
}

class PdfPanel {
  // column: the column to open in, so that it is a tab beside the Overview when that is open
  constructor(vscode, column) { this.vscode = vscode; this.column = column; this.panel = null; this.ready = false; this.want = null; }
  // want: {go: {page, name, ...}, say, box, q} (media/datasheet.js)
  show(id, title, doc, want) {
    const vscode = this.vscode;
    this.want = want;
    if (this.panel) { this.panel.reveal(); this.send(); return; }
    this.panel = vscode.window.createWebviewPanel(id, title, (this.column && this.column()) || vscode.ViewColumn.Beside,
      { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [vscode.Uri.file(DIR), vscode.Uri.file(MEDIA), vscode.Uri.file(path.dirname(doc.pdf))] });
    this.panel.onDidDispose(() => { this.panel = null; this.ready = false; });
    this.panel.webview.onDidReceiveMessage(m => this.message(m));
    this.panel.webview.html = html(this.panel.webview, vscode, doc);
  }
  send() { if (this.panel && this.ready && this.want) { this.panel.webview.postMessage(this.want); this.want = null; } }
  message(m) {
    if (m.ready) { this.ready = true; this.start(); this.send(); }
    else if (m.url && /^https?:/.test(m.url)) this.vscode.env.openExternal(this.vscode.Uri.parse(m.url));
    else if (m.q !== undefined) this.panel.webview.postMessage({ hits: this.search(m.q), q: m.q });
  }
  start() {}
  search() { return []; }
}
const packaged = () => fs.existsSync(path.join(DIR, 'pdf.min.mjs'));       // false when run from source

class Datasheet extends PdfPanel {
  // x: a name, a page number of the PDF, or nothing (the search box is selected)
  open(x) {
    const to = typeof x === 'number' ? { page: x } : x ? find(x) : null;
    const missing = x && !to ? `${x} is not in the datasheet's lists of registers.` : '';
    if (!packaged()) return this.vscode.env.openExternal(this.vscode.Uri.parse(D.url + (to ? `#page=${to.page}` : '')));
    return this.show('forth.datasheet', 'RP2350 datasheet',
      { pdf: path.join(DIR, 'rp2350-datasheet.pdf'), n: D.pages, off: 1, hint: 'Register, peripheral or section', foot: `RP2350 Datasheet © Raspberry Pi Ltd · CC BY-ND 4.0 · Release ${D.release}` },
      { go: to, say: missing, box: !to, q: missing ? String(x) : undefined });
  }
  start() { this.panel.webview.postMessage({ sections: D.sections.filter(s => s[2] <= 1).map(s => [s[0], s[1]]) }); }
  search(q) { return search(q); }
}

const MAN = require('../data/armv8m.manual.json');
class Manual extends PdfPanel {
  // store: the folder the manual is kept in (the extension's storage)
  constructor(vscode, column, store, download) { super(vscode, column); this.store = store; this.download = download; this.busy = null; }
  get file() { return path.join(this.store, `${MAN.issue}.pdf`); }
  // title: a section data/armv8m.manual.json has the page of, such as "ADD (register)"
  async open(title) {
    const page = MAN.pages[title];
    if (!packaged() || !this.store) return this.vscode.env.openExternal(this.vscode.Uri.parse(MAN.url));
    if (!fs.existsSync(this.file)) {
      const mb = (MAN.bytes / 1e6).toFixed(1);
      const yes = await this.vscode.window.showInformationMessage('Download the Armv8-M Architecture Reference Manual?',
        { modal: true, detail: `${mb} MB, from ${new URL(MAN.url).host}. Arm does not allow littleFORTH to include it. The file is kept on this computer and is downloaded once.` }, 'Download');
      if (yes !== 'Download') return undefined;
      try {
        this.busy = this.busy || this.vscode.window.withProgress({ location: this.vscode.ProgressLocation.Notification, title: 'Downloading the Armv8-M manual' }, () => this.fetch());
        await this.busy;
      } catch (e) { this.vscode.window.showErrorMessage(`The Armv8-M manual was not downloaded: ${e.message}`); return undefined; } finally { this.busy = null; }
    }
    return this.show('forth.armManual', 'Armv8-M manual',
      { pdf: this.file, n: MAN.n, off: 0, outline: true, hint: 'Instruction or section', foot: `Armv8-M Architecture Reference Manual © Arm Limited · ${MAN.issue} · downloaded from Arm` },
      page ? { go: { page, name: title } } : { box: true });
  }
  async fetch() {
    fs.mkdirSync(this.store, { recursive: true });
    const part = `${this.file}.part`;
    try {
      await this.download(MAN.url, part);
      const got = fs.statSync(part).size;
      if (got !== MAN.bytes) throw new Error(`the download is not complete, or Arm has changed the file (${got} bytes, not ${MAN.bytes})`);
      fs.renameSync(part, this.file);
    } finally { fs.rmSync(part, { force: true }); }
  }
}

module.exports = { Datasheet, Manual, find, search, D };
