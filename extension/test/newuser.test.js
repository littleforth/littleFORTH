'use strict';
// What a new user sees: the extension installed, and no littleFORTH source in the
// workspace. The driver words come from data/<chip>.drivers.json alone.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const S = require('./vscode-stub');
const model = require('../src/model');
const { driversOf } = require('../src/wordgroups');

const EX = path.join(__dirname, '..', '..', 'examples', 'rp2350');
const index = () => {
  const ix = new model.Index(require('../data/builtins.json'), require('../data/rp2350.json'));
  ix.chip = 'rp2350';
  ix.setFirmware(driversOf('rp2350'));
  return ix;
};

test('every example opens without warnings', () => {
  const files = fs.readdirSync(EX).filter(f => /^\d\d-.*\.fth$/.test(f));
  assert.ok(files.length >= 15);
  for (const f of files) {
    const text = fs.readFileSync(path.join(EX, f), 'latin1'), ix = index();
    ix.setFile(path.join(EX, f), text);
    assert.deepStrictEqual(ix.check(text), [], f);
  }
});

test('every example notebook opens without warnings', () => {
  const dir = path.join(EX, 'notebooks');
  for (const f of fs.readdirSync(dir).filter(n => n.endsWith('.fthnb'))) {
    const cells = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).cells.filter(c => c.kind !== 'markdown');
    const text = cells.map(c => c.source).join('\n'), ix = index();
    ix.setFile(path.join(dir, f), text);
    assert.deepStrictEqual(ix.check(text), [], f);
  }
});

test('the editor itself: no warnings, hover says where the word is, no jump to a missing file', () => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'new-'));
  const p = path.join(ws, '01-blink.fth');
  fs.copyFileSync(path.join(EX, '01-blink.fth'), p);
  S.vscode.workspace.workspaceFolders = [{ name: 'ws', uri: S.vscode.Uri.file(ws) }];
  const lang = require('../src/language').register({ subscriptions: [] }, null, () => 'Pico 2');
  assert.deepStrictEqual(lang.index().check(fs.readFileSync(p, 'latin1')), []);
  const text = ': X TIMER0.INIT 15 GPIO.OUT ;';
  const doc = { languageId: 'forth', lineCount: 1, lineAt: () => ({ text }), getText: () => text, uri: S.vscode.Uri.file(p) };
  for (const [word, file] of [['TIMER0.INIT', 'timer.fth'], ['GPIO.OUT', 'gpio.fth']]) {
    const at = { line: 0, character: text.indexOf(word) + 1 };
    assert.match(S.providers.hover.provideHover(doc, at).contents.value, new RegExp(`Defined in ${file}, in the firmware`));
    assert.strictEqual(S.providers.definition.provideDefinition(doc, at), null);
  }
  S.vscode.workspace.workspaceFolders = [];
  fs.rmSync(ws, { recursive: true, force: true });
});

test('a file\'s own definition comes before the firmware\'s', () => {
  const ix = index();
  ix.setFile('/mine.fth', ': MS ( mine -- ) DROP ;');
  assert.strictEqual(ix.word('MS').stack, '( mine -- )');
});

test('the Overview shows a file outside the workspace by its name', () => {
  const { Overview } = require('../src/overview');
  const rel = asRelativePath => Overview.prototype.rel.call({ vscode: { workspace: { asRelativePath } } }, 'x');
  assert.strictEqual(rel(() => 'c:\\Users\\me\\.vscode\\extensions\\x\\01-blink.fth'), '01-blink.fth');
  assert.strictEqual(rel(() => '/home/me/01-blink.fth'), '01-blink.fth');
  assert.strictEqual(rel(() => 'src/01-blink.fth'), 'src/01-blink.fth');
});
