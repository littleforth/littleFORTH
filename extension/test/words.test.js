'use strict';
// The Words view's groups: Drivers by file, the Assembler, Registers by peripheral,
// Built in; no Workspace group.
const test = require('node:test');
const assert = require('node:assert');
const S = require('./vscode-stub');
const V = require('../src/views');
const model = require('../src/model');

test('Words: one group per block (Assembler, Drivers, System), Registers, Built in', () => {
  const ix = new model.Index(require('../data/builtins.json'), require('../data/rp2350.json'));
  ix.chip = 'rp2350';
  ix.files.set('/ws/lib/rp2040/drivers/gpio.fth', { 'GPIO.X': { name: 'GPIO.X', stack: '', line: 0, col: 0 } });
  const forth = { connected: false, words: [], blockWords: [], on() {} };
  const tree = new V.WordsTree(S.vscode, forth, () => ix);
  const top = tree.getChildren();
  assert.deepStrictEqual(top.map(g => g.label.replace(/ \(\d+\)$/, '')), ['Assembler', 'Drivers', 'System', 'Registers', 'Built in']);
  const files = tree.getChildren(top[1]);
  const gpio = files.find(f => f.label === 'gpio.fth');
  assert.match(gpio.description, /^\d+ words$/);
  assert.ok(!files.some(f => ['save.fth', 'marker.fth', 'asm.fth', 'kernel.fth'].includes(f.label)), 'Drivers: the drivers block only');
  // System, by purpose, from the system block's list
  const sys = tree.getChildren(top[2]);
  assert.deepStrictEqual(sys.map(g => g.label.replace(/ \(\d+\)$/, '')), ['Words', 'Flash and boot ROM', 'Kernel addresses', 'Internals']);
  assert.deepStrictEqual(tree.getChildren(sys[0]).map(w => w.label).sort(), ['.S', 'EMPTY', 'MARKER', 'REBOOT-BOOTSEL', 'REBOOT-SAFE', 'SAVE', 'TURNKEY', 'UNUSED']);
  assert.ok(tree.getChildren(sys[2]).some(w => w.label === 'DICT0'));
  assert.ok(top.every(g => g.iconPath), 'every group has an icon');
  assert.match(files.find(f => f.label === 'powman.fth').description, /sent from lib\/$/);
  assert.ok(tree.getChildren(gpio).some(w => w.label === 'GPIO.OUT'));
  const uart = tree.getChildren(top[3]).find(p => p.label === 'UART0');
  assert.match(uart.description, /^\d+ registers$/);
  assert.ok(tree.getChildren(uart).some(r => /UARTFR$/.test(r.label)));
});
