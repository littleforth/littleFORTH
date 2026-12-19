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
// Each GPIO's functions F0-F11 (RP2350 datasheet, section 9.4, "Function select", page 541):
// the table follows these rules for GPIO 0 to 29.
const F9 = { 0: 'QMI CS1n', 1: 'TRACECLK', 2: 'TRACEDATA0', 3: 'TRACEDATA1', 4: 'TRACEDATA2', 5: 'TRACEDATA3', 8: 'QMI CS1n',
  12: 'CLOCK GPIN0', 13: 'CLOCK GPOUT0', 14: 'CLOCK GPIN1', 15: 'CLOCK GPOUT1', 19: 'QMI CS1n', 20: 'CLOCK GPIN0',
  21: 'CLOCK GPOUT0', 22: 'CLOCK GPIN1', 23: 'CLOCK GPOUT1', 24: 'CLOCK GPOUT2', 25: 'CLOCK GPOUT3' };
function funcs(g) {
  const uart = ((g + 4) >> 3) & 1, us = ['TX', 'RX', 'CTS', 'RTS'][g & 3];
  return [
    g >= 12 && g <= 19 ? 'HSTX' : '',
    `SPI${(g >> 3) & 1} ${['RX', 'CSn', 'SCK', 'TX'][g & 3]}`,
    `UART${uart} ${us}`,
    `I2C${(g >> 1) & 1} ${g & 1 ? 'SCL' : 'SDA'}`,
    `PWM${(g >> 1) & 7} ${g & 1 ? 'B' : 'A'}`,
    'SIO', 'PIO0', 'PIO1', 'PIO2',
    F9[g] || '',
    `USB ${['OVCUR DET', 'VBUS DET', 'VBUS EN'][g % 3]}`,
    us === 'CTS' ? `UART${uart} TX` : us === 'RTS' ? `UART${uart} RX` : '',
  ];
}
PICO2.funcs = Object.fromEntries([...Array(30).keys()].map(g => [g, funcs(g)]));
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
    pins.set(g, { func, fsel: f, level: o ? (out >>> g) & 1 : (inp >>> g) & 1, oe: o, out: (out >>> g) & 1 });
  });
  return { pins, sioXor: reg(sio, 'GPIO_OUT_XOR').addr };
}

module.exports = { readPico2, PICO2 };
