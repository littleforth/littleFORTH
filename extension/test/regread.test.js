'use strict';
// The register page's one reason a register was not read.
const test = require('node:test');
const assert = require('node:assert');
const L = require('../src/live');

const RESETS = 0x40020000;
const link = (resets, fail) => ({ readCells: async a => { if (fail) throw new Error('no reply'); return a.map(x => (x >>> 0) === RESETS ? resets : 0x1234); } });
const adc = name => ({ periph: 'ADC', name, addr: 0x400A0008 });

test('register page: the one reason a register was not read', async () => {
  assert.match((await L.readRegister(link(0), 'Pico 2', adc('FIFO'))).why, /reading this register changes it/);
  const held = await L.readRegister(link(0xFFFFFFFF), 'Pico 2', adc('FCS'), 'ADC.INIT');
  assert.match(held.why, /^not read: ADC is held in reset \(RESETS\.RESET bit \d+\); ADC\.INIT takes it out of reset$/);
  assert.strictEqual((await L.readRegister(link(0), 'Pico 2', adc('FCS'))).value, 0x1234);
  assert.match((await L.readRegister(link(0, true), 'Pico 2', adc('FCS'))).why, /the target did not answer \(no reply\)/);
});
