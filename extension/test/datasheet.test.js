'use strict';
// The Datasheet panel (src/datasheet.js): the page of every register, the search, the links.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const S = require('./vscode-stub');
const { find, search, D } = require('../src/datasheet');
const PERIPH = require('../data/rp2350.periph.json');
const printed = n => find(n).page - 1;

test('datasheet: every register has a page, and only these lack one of their own', () => {
  const none = [], section = new Set();
  for (const [p, v] of Object.entries(PERIPH)) for (const r of v.regs) {
    const f = find(`${p}.${r.n}`);
    if (!f || !(f.page >= 1 && f.page <= D.pages)) none.push(`${p}.${r.n}`);
    else if (!f.reg) section.add(p);
  }
  assert.deepStrictEqual(none, []);
  assert.deepStrictEqual([...section], ['USB_DPRAM']);
});

test('datasheet: pages read from the PDF by eye', () => {
  assert.strictEqual(printed('UART0.UARTFR'), 883);
  assert.strictEqual(printed('uart1.uartfr'), 883);
  assert.strictEqual(printed('UART0'), 871);
  assert.strictEqual(printed('ADC.CS.AINSEL'), 970);
  assert.strictEqual(printed('DMA.CH5_READ_ADDR'), 1040);
  assert.strictEqual(printed('ACCESSCTRL.RSM'), 782);   // headed PSM
  assert.strictEqual(find('BOOTRAM').line, '4.3. Boot RAM');
  for (const n of ['DUP', '', undefined, 'UART0.NOPE', 'constructor']) assert.strictEqual(find(n), null);
});

test('datasheet: search finds peripherals, registers and sections', () => {
  assert.strictEqual(search('uart')[0].name, 'UART');
  assert.strictEqual(search('UARTFR')[0].name, 'UART.UARTFR');
  assert.strictEqual(search('uart0.uartfr')[0].page, 884);
  assert.ok(search('function select').some(h => /Function select/.test(h.name)));
  assert.deepStrictEqual(search('zzzz'), []);
});

test('datasheet: the command, the editor menu and the links', () => {
  const pkg = require('../package.json');
  const item = pkg.contributes.menus['editor/context'].find(m => m.command === 'forth.datasheetAtCursor');
  assert.match(item.when, /forth\.inDatasheet/);
  const ov = fs.readFileSync(path.join(__dirname, '..', 'media', 'overview.js'), 'utf8');
  assert.match(ov, /data-ds="541">page 540</);
  assert.match(fs.readFileSync(path.join(__dirname, '..', '..', 'NOTICE'), 'utf8'), new RegExp(`RP2350 Datasheet, Release ${D.release},`));
  assert.ok(S.commands);
});

test('datasheet: the page index was made from the PDF in datasheet/', () => {
  const pdf = fs.readFileSync(path.join(__dirname, '..', 'datasheet', 'rp2350-datasheet.pdf'));
  assert.strictEqual(require('crypto').createHash('sha256').update(pdf).digest('hex'), D.sha256, 'run node tools/datasheet.js --index');
});
