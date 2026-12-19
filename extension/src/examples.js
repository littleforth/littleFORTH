// examples.js - the Examples view in the Forth sidebar (dev/STATE.md item 14; the
// look: the mockups' "Examples view" page). The examples ship in the extension
// (examples/, copied by tools/firmware.js); run from the repository, the
// repository's own. An example opens read-only (the forth-example: scheme);
// Copy to workspace makes a copy to change, Send sends it as it is.
'use strict';
const C = require('./colours');
const fs = require('fs');
const path = require('path');

const SCHEME = 'forth-example';
// the groups: a folder under examples/ and its label
const GROUPS = [{ dir: 'rp2350', label: 'Pico 2 · RP2350' }];
const IS_EXAMPLE = /^\d\d-.*\.fth$/;          // 01-blink.fth: not a scratch file kept beside them

// The examples' folder: the extension's copy, else the repository's (run from source)
function root(extPath) {
  const own = path.join(extPath, 'examples');
  if (fs.existsSync(own)) return own;
  const repo = path.join(extPath, '..', 'examples');
  return fs.existsSync(repo) ? repo : null;
}

// What a file says about itself: {desc, about, wiring, words, uses}
function describe(file) {
  let text = '';
  try { text = fs.readFileSync(file, 'utf8'); } catch { return { desc: '' }; }
  if (file.endsWith('.fthnb')) {
    let first = '';
    try { const nb = JSON.parse(text); const c = (nb.cells || [])[0]; first = c ? String(c.value || c.source || '') : ''; } catch { /* not JSON */ }
    const lines = first.split('\n').map(s => s.trim()).filter(Boolean);
    const title = (lines[0] || '').replace(/^#+\s*/, '');
    return { desc: title, about: lines.slice(1, 3).join(' ') };
  }
  const lines = text.split(/\r?\n/);
  // the opening comment: "\ 06-adc.fth - Pico 2: analogue input, and ..." and its next lines
  const head = [];
  for (const l of lines) { if (!/^\\/.test(l)) break; head.push(l.replace(/^\\ ?/, '')); }
  let about = '';
  const m = /^\S+\s+-\s+(?:[^:]+:\s+)?(.*)$/.exec(head[0] || '');
  if (m) {
    about = m[1];
    for (let i = 1; i < head.length && head[i].trim() && !/^\w+:/.test(head[i].trim()); i++) about += ' ' + head[i].trim();
  }
  about = about.replace(/\s+/g, ' ').trim();
  const desc = about.replace(/\.$/, '');
  const wi = head.findIndex(l => /^Wiring:/.test(l.trim()));
  let wiring = '';
  if (wi >= 0) { wiring = head[wi].trim().replace(/^Wiring:\s*/, ''); for (let i = wi + 1; i < head.length && /^\s{3,}\S/.test(head[i]); i++) wiring += ' ' + head[i].trim(); }
  const words = [], uses = [];
  for (const l of lines) {
    const d = /^:\s+(\S+)/.exec(l);
    if (d && !words.includes(d[1])) words.push(d[1]);
    const u = /^\\\s+INCLUDE\s+(\S+)/i.exec(l) || /^INCLUDE\s+(\S+)/i.exec(l);
    if (u) uses.push(path.basename(u[1]));
  }
  wiring = wiring.replace(/\s+/g, ' ').replace(/\.\s.*$/, '').replace(/\.$/, '');   // its first sentence
  return { desc, about, wiring, words, uses };
}

class ExamplesTree {
  constructor(vscode, extPath) {
    this.vscode = vscode; this.extPath = extPath;
    this.ev = new vscode.EventEmitter();
    this.onDidChangeTreeData = this.ev.event;
  }
  refresh() { this.ev.fire(); }
  dir() { return root(this.extPath); }
  // where a copy would be found in the workspace: the folder itself and examples/ in it
  inWorkspace(name) {
    for (const f of this.vscode.workspace.workspaceFolders || []) {
      for (const d of ['', 'examples', path.join('examples', 'rp2350')]) if (fs.existsSync(path.join(f.uri.fsPath, d, name))) return true;
    }
    return false;
  }
  getTreeItem(e) { return e; }
  getChildren(e) {
    const vscode = this.vscode, base = this.dir();
    if (!base) return [];
    if (!e) {
      const out = [];
      for (const g of GROUPS) {
        const files = this.files(g.dir).filter(f => f.endsWith('.fth'));
        if (!files.length) continue;
        const t = new vscode.TreeItem(`${g.label} (${files.length})`, vscode.TreeItemCollapsibleState.Expanded);   // as the Words groups
        t.iconPath = new vscode.ThemeIcon('symbol-namespace', vscode.ThemeColor ? new vscode.ThemeColor(C.example) : undefined);
        t.group = g; t.kind = 'files'; t.contextValue = 'exampleGroup';
        out.push(t);
      }
      const nb = GROUPS.flatMap(g => this.files(path.join(g.dir, 'notebooks')).map(f => path.join('notebooks', f)).map(f => [g, f]));
      if (nb.length) {
        const t = new vscode.TreeItem(`Notebooks (${nb.length})`, vscode.TreeItemCollapsibleState.Expanded);
        t.iconPath = new vscode.ThemeIcon('symbol-namespace', vscode.ThemeColor ? new vscode.ThemeColor(C.notebook) : undefined);
        t.kind = 'notebooks'; t.contextValue = 'exampleGroup';
        out.push(t);
      }
      return out;
    }
    if (e.kind === 'files') return this.files(e.group.dir).filter(f => f.endsWith('.fth')).map(f => this.item(path.join(e.group.dir, f)));
    if (e.kind === 'notebooks') return GROUPS.flatMap(g => this.files(path.join(g.dir, 'notebooks')).map(f => this.item(path.join(g.dir, 'notebooks', f))));
    return [];
  }
  files(rel) {
    const d = path.join(this.dir(), rel);
    let names = [];
    try { names = fs.readdirSync(d); } catch { return []; }
    return names.filter(n => IS_EXAMPLE.test(n) || /^\d\d-.*\.fthnb$/.test(n)).sort();
  }
  // rel: the file's path under examples/
  item(rel) {
    const vscode = this.vscode, file = path.join(this.dir(), rel), name = path.basename(rel);
    const nb = name.endsWith('.fthnb'), d = describe(file);
    const t = new vscode.TreeItem(name, vscode.TreeItemCollapsibleState.None);
    const copied = this.inWorkspace(name);
    t.description = (copied ? 'in workspace · ' : '') + (d.desc || '');
    // the mockup's colours: amber for a source file, violet for a notebook (not 'file':
    // with a resourceUri that is the file icon theme's icon, which takes no colour)
    t.iconPath = new vscode.ThemeIcon(nb ? 'notebook' : 'file-code', vscode.ThemeColor ? new vscode.ThemeColor(nb ? C.notebook : C.example) : undefined);
    t.contextValue = nb ? 'exampleNotebook' : 'example';
    t.rel = rel;
    t.resourceUri = vscode.Uri.from ? vscode.Uri.from({ scheme: SCHEME, path: '/' + rel.split(path.sep).join('/') }) : undefined;
    const md = new vscode.MarkdownString();
    md.appendMarkdown(`**${name}**\n\n`);
    if (d.about) md.appendMarkdown(esc(d.about.replace(/^./, c => c.toUpperCase())) + '\n\n');
    if (d.wiring) md.appendMarkdown(`Wiring: ${esc(d.wiring)}\n\n`);
    if (d.words && d.words.length) md.appendMarkdown(`Words: \`${d.words.slice(0, 8).join(' ')}\`${d.words.length > 8 ? ' …' : ''}\n\n`);
    if (d.uses && d.uses.length) {
      const fw = new Set(((require('../boards').get('Pico 2') || {}).inFirmware || []).map(f => path.basename(f)));
      const inFw = d.uses.filter(u => fw.has(u)), sent = d.uses.filter(u => !fw.has(u));
      md.appendMarkdown(`Uses: ${[inFw.length ? `\`${inFw.join(' ')}\` (in the firmware)` : '', sent.length ? `\`${sent.join(' ')}\` (sent with it)` : ''].filter(Boolean).join(', ')}\n\n`);
    }
    md.appendMarkdown(copied ? '_A copy is in the workspace._' : '_This example is read-only. To change it, copy it to the workspace._');
    t.tooltip = md;
    t.command = { command: 'forth.examples.open', title: 'Open', arguments: [t] };
    return t;
  }
}
const esc = s => s.replace(/[\\`*_{}[\]()#+!|<>]/g, c => '\\' + c);

// The examples, read-only, as forth-example:/rp2350/06-adc.fth
class ExampleFs {
  constructor(vscode, dir) {
    this.vscode = vscode; this.dir = dir;
    this.ev = new vscode.EventEmitter(); this.onDidChangeFile = this.ev.event;
  }
  file(uri) { return path.join(this.dir(), ...uri.path.split('/').filter(Boolean)); }
  watch() { return { dispose() {} }; }
  stat(uri) {
    const FT = this.vscode.FileType;
    let s;
    try { s = fs.statSync(this.file(uri)); } catch { throw this.vscode.FileSystemError.FileNotFound(uri); }
    return { type: s.isDirectory() ? FT.Directory : FT.File, ctime: s.ctimeMs, mtime: s.mtimeMs, size: s.size, permissions: 1 /* FilePermission.Readonly */ };
  }
  readDirectory(uri) {
    const FT = this.vscode.FileType;
    return fs.readdirSync(this.file(uri), { withFileTypes: true }).map(d => [d.name, d.isDirectory() ? FT.Directory : FT.File]);
  }
  readFile(uri) {
    try { return fs.readFileSync(this.file(uri)); } catch { throw this.vscode.FileSystemError.FileNotFound(uri); }
  }
  no(uri) { throw this.vscode.FileSystemError.NoPermissions(uri); }
  createDirectory(uri) { this.no(uri); }
  writeFile(uri) { this.no(uri); }
  delete(uri) { this.no(uri); }
  rename(uri) { this.no(uri); }
}

function register(vscode, context, sendFile) {
  const sub = x => context.subscriptions.push(x);
  const tree = new ExamplesTree(vscode, context.extensionPath || path.join(__dirname, '..'));
  const dir = () => tree.dir();
  if (vscode.workspace.registerFileSystemProvider)
    sub(vscode.workspace.registerFileSystemProvider(SCHEME, new ExampleFs(vscode, dir), { isCaseSensitive: true, isReadonly: true }));
  sub(vscode.window.createTreeView('forth.examples', { treeDataProvider: tree, showCollapseAll: true }));
  if (vscode.workspace.onDidCreateFiles) sub(vscode.workspace.onDidCreateFiles(() => tree.refresh()));
  if (vscode.workspace.onDidDeleteFiles) sub(vscode.workspace.onDidDeleteFiles(() => tree.refresh()));

  // the example a command is for: a row, an example's URI, or the active editor's
  const relOf = x => {
    if (x && x.rel) return x.rel;
    const u = (x && x.scheme) ? x : (vscode.window.activeTextEditor && vscode.window.activeTextEditor.document.uri);
    return u && u.scheme === SCHEME ? u.path.split('/').filter(Boolean).join(path.sep) : null;
  };
  const uriOf = rel => vscode.Uri.from({ scheme: SCHEME, path: '/' + rel.split(path.sep).join('/') });
  const openFile = async uri => {
    if (uri.path.endsWith('.fthnb')) return vscode.commands.executeCommand('vscode.open', uri);
    const doc = await vscode.workspace.openTextDocument(uri);
    if (doc.languageId !== 'forth' && vscode.languages.setTextDocumentLanguage) await vscode.languages.setTextDocumentLanguage(doc, 'forth');
    return vscode.window.showTextDocument(doc, { preview: true });
  };

  sub(vscode.commands.registerCommand('forth.examples.open', x => { const r = relOf(x); if (r) return openFile(uriOf(r)); }));

  sub(vscode.commands.registerCommand('forth.examples.send', async x => {
    const r = relOf(x);
    if (!r || r.endsWith('.fthnb')) return;
    // sent from the extension's own copy: its INCLUDEs resolve as they do in the repository
    return sendFile(vscode.Uri.file(path.join(dir(), r)));
  }));

  // where to copy to: the workspace folder, examples/ in it, or a folder chosen
  async function target(name) {
    const fs0 = vscode.workspace.workspaceFolders || [];
    const items = [];
    for (const f of fs0) {
      items.push({ label: `$(folder) ${f.name}/`, description: 'the workspace folder', dir: f.uri.fsPath });
      items.push({ label: `$(folder) ${f.name}/examples/`, description: fs.existsSync(path.join(f.uri.fsPath, 'examples')) ? 'the examples folder' : 'a new examples folder', dir: path.join(f.uri.fsPath, 'examples') });
    }
    items.push({ label: '$(folder-opened) Choose a folder…', choose: true });
    const pick = await vscode.window.showQuickPick(items, { placeHolder: `Copy ${name} to …` });
    if (!pick) return null;
    if (!pick.choose) return pick.dir;
    const got = await vscode.window.showOpenDialog({ canSelectFolders: true, canSelectFiles: false, canSelectMany: false, openLabel: 'Copy here' });
    return got && got[0] ? got[0].fsPath : null;
  }
  // a free name beside an existing one: 06-adc-2.fth, 06-adc-3.fth ...
  const freeName = (d, name) => {
    const ext = path.extname(name), stem = name.slice(0, -ext.length);
    for (let i = 2; ; i++) if (!fs.existsSync(path.join(d, `${stem}-${i}${ext}`))) return `${stem}-${i}${ext}`;
  };

  sub(vscode.commands.registerCommand('forth.examples.copy', async x => {
    const r = relOf(x);
    if (!r) return;
    const name = path.basename(r), d = await target(name);
    if (!d) return;
    let to = path.join(d, name);
    if (fs.existsSync(to)) {
      const other = freeName(d, name);
      const pick = await vscode.window.showWarningMessage(`${name} is already in ${path.basename(d)}/.`, 'Open it', `Copy as ${other}`);
      if (!pick) return;
      if (pick !== 'Open it') { to = path.join(d, other); fs.copyFileSync(path.join(dir(), r), to); }
    } else {
      fs.mkdirSync(d, { recursive: true });
      fs.copyFileSync(path.join(dir(), r), to);
    }
    tree.refresh();
    const u = vscode.Uri.file(to);
    return to.endsWith('.fthnb') ? vscode.commands.executeCommand('vscode.open', u) : vscode.window.showTextDocument(u);
  }));

  sub(vscode.commands.registerCommand('forth.examples.copyAll', async () => {
    const d = await target('every example');
    if (!d) return;
    let n = 0, kept = 0;
    for (const g of GROUPS) {
      for (const sub2 of ['', 'notebooks']) {
        for (const f of tree.files(path.join(g.dir, sub2))) {
          const to = path.join(d, sub2, f);
          if (fs.existsSync(to)) { kept++; continue; }
          fs.mkdirSync(path.dirname(to), { recursive: true });
          fs.copyFileSync(path.join(dir(), g.dir, sub2, f), to);
          n++;
        }
      }
    }
    tree.refresh();
    vscode.window.showInformationMessage(`${n} examples were copied to ${d}${kept ? `; ${kept} there already, left as they were` : ''}.`);
  }));

  // over an open example: what it is, and the two things to do with it
  if (vscode.languages.registerCodeLensProvider) sub(vscode.languages.registerCodeLensProvider({ scheme: SCHEME }, {
    provideCodeLenses(doc) {
      const r = new vscode.Range(0, 0, 0, 0), u = doc.uri;
      return [
        new vscode.CodeLens(r, { title: '$(lock) Example: read-only', command: '' }),
        new vscode.CodeLens(r, { title: 'Copy to Workspace', command: 'forth.examples.copy', arguments: [u] }),
        new vscode.CodeLens(r, { title: 'Send to Target', command: 'forth.examples.send', arguments: [u] }),
      ];
    },
  }));
  return tree;
}

module.exports = { register, describe, root, ExamplesTree, SCHEME };
