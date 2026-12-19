// docs.js - the Documents view in the Forth sidebar (the look:
// the mockups' "Documents (17 Dec)" page). The documents ship in the extension (docs/,
// copied by tools/firmware.js); run from the repository, the repository's own. A
// document opens in VS Code's Markdown preview.
'use strict';
const C = require('./colours');
const fs = require('fs');
const path = require('path');

// the order in the list, and a line on what each holds
const DOCS = [
  ['getting-started.md', 'flash, connect, first words'],
  ['words.md', 'every word in the kernel'],
  ['extension.md', 'commands, panels, settings'],
  ['scope.md', 'plot values against time'],
  ['profile.md', 'where the time goes'],
  ['assembler.md', 'the Thumb-2 assembler: CODE words'],
  ['kernel.md', 'how the kernel works'],
  ['architecture.md', 'memory map, dictionary, calls'],
  ['building.md', 'the firmware and the extension'],
];

// The documents' folder: the extension's copy, else the repository's (run from source)
function root(extPath) {
  for (const d of [path.join(extPath, 'docs'), path.join(extPath, '..', 'docs')])
    if (fs.existsSync(path.join(d, DOCS[0][0]))) return d;
  return null;
}

// A document's title: its first heading
function title(file) {
  let text = '';
  try { text = fs.readFileSync(file, 'utf8'); } catch { return null; }
  const m = /^#\s+(.+)$/m.exec(text);
  return m ? m[1].trim() : path.basename(file, '.md');
}

class DocsTree {
  constructor(vscode, extPath) {
    this.vscode = vscode; this.extPath = extPath;
  }
  getTreeItem(e) { return e; }
  getChildren(e) {
    const vscode = this.vscode, base = root(this.extPath);
    if (e || !base) return [];
    const out = [];
    for (const [name, desc] of DOCS) {
      const file = path.join(base, name), t0 = title(file);
      if (!t0) continue;
      const t = new vscode.TreeItem(t0, vscode.TreeItemCollapsibleState.None);
      t.description = desc;
      t.iconPath = new vscode.ThemeIcon('book', vscode.ThemeColor ? new vscode.ThemeColor(C.view) : undefined);
      t.tooltip = `${name}: ${desc}`;
      t.contextValue = 'document';
      t.file = file;
      t.command = { command: 'forth.docs.open', title: 'Open', arguments: [t] };
      out.push(t);
    }
    return out;
  }
}

function register(vscode, context) {
  const tree = new DocsTree(vscode, context.extensionPath || path.join(__dirname, '..'));
  context.subscriptions.push(vscode.window.createTreeView('forth.docs', { treeDataProvider: tree }));
  context.subscriptions.push(vscode.commands.registerCommand('forth.docs.open', x => {
    if (x && x.file) return vscode.commands.executeCommand('markdown.showPreview', vscode.Uri.file(x.file));
  }));
}

module.exports = { register, root, title, DOCS };
