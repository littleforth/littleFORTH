'use strict';
// board.js expand: an \ INCLUDE of a file compiled into the firmware's library blocks is not sent.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
const B = require('../src/board');
const pico2 = require('../boards/pico2');
const ROOT = path.resolve(__dirname, '..', '..');
const LIB = path.join(ROOT, 'lib', 'rp2350');
const have = fs.existsSync(path.join(LIB, 'drivers.list')) || 'needs the dev repo (lib/rp2350/*.list)';

test('pico2 inFirmware is the files of lib/rp2350/asm.list, drivers.list and system.list', { skip: have === true ? false : have }, () => {
  const listed = ['asm.list', 'drivers.list', 'system.list'].flatMap(f => fs.readFileSync(path.join(LIB, f), 'utf8').split(/\r?\n/))
    .map(l => l.trim()).filter(l => l && !l.startsWith('#'))
    .map(l => path.relative(path.join(ROOT, 'lib'), path.join(LIB, l)).replace(/\\/g, '/'));
  assert.deepStrictEqual([...pico2.inFirmware].sort(), listed.sort());
});

test('an include of a block file is left out and listed; the rest is sent', { skip: have === true ? false : have }, () => {
  const file = path.join(ROOT, 'examples', 'rp2350', '02-gpio.fth');
  const ctx = { stack: [], seen: new Set(), skipped: [], files: [], firmware: pico2.inFirmware };
  const lines = B.expand(file, [path.join(LIB, 'drivers')], null, [], ctx);
  assert.deepStrictEqual(ctx.inFirmware.map(f => path.basename(f)), ['gpio.fth', 'timer.fth']);
  assert.ok(lines.length > 0 && lines.every(l => l.file === path.resolve(file)));
  const all = B.expand(file, [path.join(LIB, 'drivers')]);       // without the list: as before
  assert.ok(all.some(l => path.basename(l.file) === 'gpio.fth'));
});

test('an include of a firmware file is left out even with no copy of the libraries (a workspace without lib/)', () => {
  const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'fexp-'));
  const file = path.join(dir, 'ex.fth');
  fs.writeFileSync(file, '\\ INCLUDE gpio.fth\n\\ INCLUDE ../../lib/thumb2/asm.fth\n: X ( -- ) ;\n');
  const ctx = { stack: [], seen: new Set(), skipped: [], files: [], firmware: pico2.inFirmware };
  const lines = B.expand(file, [], null, [], ctx);
  assert.deepStrictEqual(ctx.inFirmware, ['gpio.fth', '../../lib/thumb2/asm.fth']);
  assert.deepStrictEqual(lines.map(l => l.text), [': X ( -- ) ;']);
  fs.writeFileSync(file, '\\ INCLUDE powman.fth\n');                   // not in the firmware, not here: an error
  assert.throws(() => B.expand(file, [], null, [], { stack: [], seen: new Set(), skipped: [], files: [], firmware: pico2.inFirmware }), /include file not found: powman.fth/);
});
