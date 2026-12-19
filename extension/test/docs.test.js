'use strict';
// The Documents view: its list, in order, and opening a document in the Markdown preview.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const S = require('./vscode-stub');
const D = require('../src/docs');

test('the documents are listed in order, each opening in the Markdown preview', async () => {
  const ext = path.join(__dirname, '..');
  assert.ok(D.root(ext), 'the repository\'s docs are found when run from source');
  const ctx = { subscriptions: [], extensionPath: ext };
  let tree;
  const cv = S.vscode.window.createTreeView;
  S.vscode.window.createTreeView = (id, o) => { if (id === 'forth.docs') tree = o.treeDataProvider; return { dispose() {} }; };
  D.register(S.vscode, ctx);
  S.vscode.window.createTreeView = cv;
  const rows = tree.getChildren();
  assert.deepStrictEqual(rows.map(r => path.basename(r.file)), D.DOCS.map(d => d[0]));
  assert.strictEqual(rows[0].label, 'Getting started');
  assert.strictEqual(rows[0].description, 'flash, connect, first words');
  let ran;
  const ex = S.vscode.commands.executeCommand;
  S.vscode.commands.executeCommand = (c, u) => { ran = [c, u]; };
  await S.commands['forth.docs.open'](rows[1]);
  S.vscode.commands.executeCommand = ex;
  assert.strictEqual(ran[0], 'markdown.showPreview');
  assert.match(ran[1].fsPath || ran[1].path || String(ran[1]), /words\.md$/);
});
