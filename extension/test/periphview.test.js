'use strict';
// periphview.js: the PWM, UART, I2C, SPI and ADC figures from register values,
// against the RP2350 datasheet's formulas; and the reads, from a stand-in board.
const test = require('node:test');
const assert = require('node:assert');
const V = require('../src/periphview');
const PD = require('../src/periphdata');

const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} is not ${b}`);

test('PWM: frequency = 150 MHz / (DIV x (TOP+1)), halved phase-correct; duty = CC / (TOP+1)', () => {
  const s = V.pwmSlice(2, 0x1, 0x10, (750 << 16) | 250, 999);       // EN, DIV 1.0, A 250, B 750
  near(s.freq, 150000); near(s.duty.a, 0.25); near(s.duty.b, 0.75);
  assert.strictEqual(s.top, 999); assert.strictEqual(s.div, 1);
  const p = V.pwmSlice(2, 0x3, 0x28, 0, 9999);                       // phase-correct, DIV 2.5
  near(p.freq, 150e6 / (2.5 * 10000 * 2));
  assert.strictEqual(V.pwmSlice(0, 1, 0x000, 0, 0).div, 256);         // INT 0 is 256
  assert.ok(Number.isNaN(V.pwmSlice(0, 0x11, 0x10, 0, 99).freq));     // DIVMODE 1: set by the B pin
  const s2 = V.pwmSlice(0, 0x5, 0x10, 0, 99);
  assert.ok(s2.ainv && !s2.binv);
});

test('PWM waveform: high for the duty share of each of two periods; centred when phase-correct', () => {
  assert.strictEqual(V.wave(0.25, false, false), 'M0 34H0.0V6H125.0V34H500.0V6H625.0V34H1000');
  assert.strictEqual(V.wave(0.5, true, false), 'M0 34H125.0V6H375.0V34H625.0V6H875.0V34H1000');
  assert.strictEqual(V.wave(0, false, false), 'M0 34H1000');
  assert.ok(V.wave(0.25, false, true).startsWith('M0 6'));            // inverted: low while counting
});

test('UART: baud = 150 MHz / (16 x (IBRD + FBRD/64)); format from LCR_H', () => {
  const u = V.uartModel({ IBRD: 81, FBRD: 24, LCR_H: 0x70, CR: 0x301, FR: 0x90 });
  near(u.baud, 150e6 / (16 * (81 + 24 / 64)));
  assert.strictEqual(u.format, '8N1'); assert.ok(u.fifo && u.en && u.tx && u.rx);
  assert.deepStrictEqual(u.flags, []);                                // TXFE and RXFE set: idle
  assert.strictEqual(V.uartModel({ IBRD: 1, FBRD: 0, LCR_H: 0x2E, CR: 0, FR: 0x08 }).format, '6E2');
  assert.ok(V.uartModel(null).reset);
});

test('I2C and SPI settings', () => {
  const i = V.i2cModel({ CON: 0x65, TAR: 0x3C, ENABLE: 1, STATUS: 0x06, SS_HCNT: 0, SS_LCNT: 0, FS_HCNT: 150, FS_LCNT: 225 });
  assert.strictEqual(i.speed, 'fast'); assert.strictEqual(i.target, 0x3C); assert.ok(i.master && i.en);
  near(i.scl, 400000);
  const s = V.spiModel({ CR0: (2 << 8) | 0xC7, CR1: 0x2, CPSR: 10, SR: 0x3 });   // SCR 2, CPOL 1, CPHA 1, 8 bits
  near(s.clock, 5e6); assert.strictEqual(s.mode, 3); assert.strictEqual(s.size, 8); assert.ok(s.master && s.en);
});

test('ADC: a conversion counts only if READY and AINSEL say so; volts and the sensor', async () => {
  const fake = { run: async (script, n) => {
    assert.match(script, /write_memory 0x400a0000 32 5;.*write_memory 0x400a0000 32 16391;/);  // ch 0; ch 4 with TS_EN
    const r = []; for (let i = 0; i < 2; i++) r.push(0x100, 2048, (4 << 12) | 0x100, 876, 5000 + i); return r.slice(0, n);
  } };
  const s = await V.adcSamples(fake, [0, 4], 2);
  assert.deepStrictEqual(s[0], { us: 5000, raw: { 0: 2048, 4: 876 } });
  near(V.volts(2048), 1.65);
  near(V.celsius(876), 27 - (876 * 3.3 / 4096 - 0.706) / 0.001721);
  const bad = await V.adcSamples({ run: async () => [0x000, 7, 1] }, [0], 1);     // not READY
  assert.strictEqual(bad[0].raw[0], null);
});

test('readPwm and readBuses through a stand-in board: registers by address', async () => {
  const d = PD.load('Pico 2'), at = (p, n) => d.byName.get(p).regs.find(r => r.name === n).addr >>> 0;
  const mem = new Map([[at('PWM', 'CH2_CSR'), 1], [at('PWM', 'CH2_DIV'), 0x10], [at('PWM', 'CH2_TOP'), 999], [at('PWM', 'CH2_CC'), 500],
    [at('IO_BANK0', 'GPIO4_CTRL'), 4], [at('UART1', 'UARTCR'), 0x301], [at('UART1', 'UARTIBRD'), 81], [at('UART1', 'UARTFBRD'), 24], [at('UART1', 'UARTLCR_H'), 0x70], [at('UART1', 'UARTFR'), 0x90]]);
  const link = { readCells: async addrs => addrs.map(a => mem.get(a >>> 0) || 0) };   // RESETS 0: nothing in reset
  const pw = await V.readPwm(link);
  const s2 = pw.slices[2];
  near(s2.freq, 150000); near(s2.duty.a, 0.5); assert.deepStrictEqual(s2.pins.a, [4]);
  assert.match(V.pwmHtml(pw, false), /PWM 2/);
  const b = await V.readBuses(link);
  const u1 = b.buses.find(x => x.name === 'UART1');
  assert.ok(u1.en); near(u1.baud, 150e6 / (16 * 81.375));
  assert.match(V.busHtml(b), /UART1/);
});

test('analog: the trace spans the whole window, oldest sample at the left edge, newest at the right', () => {
  const t = Date.now();
  for (const win of [5, 20, 60]) {
    const h = V.analogHtml({ samples: [{ t: t - win * 1000, raw: { 0: 100 } }, { t: t - win * 500, raw: { 0: 150 } }, { t, raw: { 0: 200 } }], on: [0], win, running: true, rate: 1 });
    const xs = [...h.match(/ d="([^"]*)"/)[1].matchAll(/[ML]([\d.]+) /g)].map(m => Number(m[1]));
    assert.deepStrictEqual(xs, [0, 500, 1000]);
  }
});
