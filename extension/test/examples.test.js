'use strict';
// The Examples view: its list, what it reads from each file, and Copy to workspace.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
const os = require('os');
const S = require('./vscode-stub');
const E = require('../src/examples');

test('the examples are listed with what each file says about itself', async () => {
  const ext = path.join(__dirname, '..');
  assert.ok(E.root(ext), 'the repository\'s examples are found when run from source');
  const d = E.describe(path.join(E.root(ext), 'rp2350', '06-adc.fth'));
  assert.match(d.desc, /^analogue input/);
  assert.ok(d.words.includes('READINGS') && d.uses.includes('adc.fth'));
  assert.match(d.wiring, /GP26/);

  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'ex-'));
  S.vscode.workspace.workspaceFolders = [{ name: 'ws', uri: { fsPath: ws } }];
  const tree = E.register(S.vscode, { subscriptions: [], extensionPath: ext }, async () => {});
  const groups = tree.getChildren();
  assert.deepStrictEqual(groups.map(g => g.label.replace(/ \(\d+\)$/, '')), ['Pico 2 · RP2350', 'Notebooks']);
  const files = tree.getChildren(groups[0]);
  assert.ok(files.length >= 14 && files.every(f => /^\d\d-.*\.fth$/.test(f.label)), 'the numbered files only, no scratch files');
  const adc = files.find(f => f.label === '06-adc.fth');
  assert.match(adc.description, /^analogue input/);
  assert.match(adc.tooltip.value, /Uses: `adc\.fth pwm\.fth timer\.fth` \(in the firmware\)/);
  assert.ok(tree.getChildren(groups[1]).every(f => f.contextValue === 'exampleNotebook'));

  // Copy to workspace: into the workspace folder; the row then says so
  S.answers.pick = items => items[0];
  await S.commands['forth.examples.copy'](adc);
  assert.strictEqual(fs.readFileSync(path.join(ws, '06-adc.fth'), 'utf8'), fs.readFileSync(path.join(E.root(ext), 'rp2350', '06-adc.fth'), 'utf8'));
  assert.match(tree.getChildren(groups[0]).find(f => f.label === '06-adc.fth').description, /^in workspace/);
  S.answers.pick = undefined;
  S.vscode.workspace.workspaceFolders = [];
  fs.rmSync(ws, { recursive: true, force: true });
});
