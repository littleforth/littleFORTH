// boardpic.js - the board's header pins and how to read what each GPIO is doing,
// for the Overview's Pins tab (its Board view draws them). Pico 2 for now.
'use strict';
const live = require('./live');
const PD = require('./periphdata');

// The Pico 2's 40 pins: left side 1-20 top to bottom, right side 40-21 top to bottom.
// A number is a GPIO; text is a power or control pin.
const PICO2 = {
  name: 'Pico 2',
  left: [0, 1, 'GND', 2, 3, 4, 5, 'GND', 6, 7, 8, 9, 'GND', 10, 11, 12, 13, 'GND', 14, 15],
  right: ['VBUS', 'VSYS', 'GND', '3V3_EN', '3V3', 'ADC_VREF', 28, 'AGND', 27, 26, 'RUN', 22, 'GND', 21, 20, 19, 18, 'GND', 17, 16],
};
const GPIOS = [...Array(30).keys()].filter(g => g !== 23 && g !== 24 && g !== 25 && g !== 29);   // the ones on the header

// -> {pins: Map gpio -> {func, level, oe, out}} or {why}
async function readPico2(link) {
  const d = PD.load('Pico 2');
  const io = d.byName.get('IO_BANK0'), sio = d.byName.get('SIO');
  const reg = (p, n) => p.regs.find(r => r.name === n);
  const ctrl = GPIOS.map(g => ({ periph: 'IO_BANK0', name: `GPIO${g}_CTRL`, addr: reg(io, `GPIO${g}_CTRL`).addr }));
  const s = ['GPIO_IN', 'GPIO_OUT', 'GPIO_OE'].map(n => ({ periph: 'SIO', name: n, addr: reg(sio, n).addr }));
  const vals = await live.readRegisters(link, 'Pico 2', [...ctrl, ...s]);
  if (!vals.has(ctrl[0].addr)) return { why: 'IO_BANK0 in reset' };
  const [inp, out, oe] = s.map(r => vals.get(r.addr) >>> 0);
  const pins = new Map();
  GPIOS.forEach((g, i) => {
    const fsel = reg(io, `GPIO${g}_CTRL`).fields.find(f => f.name === 'FUNCSEL').enums || {};   // each pin's own names
    const f = vals.get(ctrl[i].addr) & 0x1F;
    const func = f === 5 ? 'SIO' : f === 31 ? '' : (fsel[f] || String(f)).replace(/_\d+$/, '').replace(/^siob_proc$/, 'SIO').toUpperCase();
    // an output shows what SIO drives: a pad's input is off at reset, so GPIO_IN reads 0
    const o = (oe >>> g) & 1;
    pins.set(g, { func, level: o ? (out >>> g) & 1 : (inp >>> g) & 1, oe: o, out: (out >>> g) & 1 });
  });
  return { pins, sioXor: reg(sio, 'GPIO_OUT_XOR').addr };
}

module.exports = { readPico2, PICO2 };
