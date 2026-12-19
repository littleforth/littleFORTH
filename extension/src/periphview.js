// periphview.js - the Overview's Analog, PWM and Buses tabs (Pico 2): what the
// registers say, read through the Debug Probe (probe.js) or, at the ok prompt,
// the console. Models from register values (pure, tested), and their HTML.
// Plan: dev/design/img/fast-signals-plan.svg, parts 2, 4 and 5.
'use strict';
const live = require('./live');
const PD = require('./periphdata');
const { readPico2 } = require('./boardpic');

const CLK = 150e6;               // clk_sys = clk_peri on the Pico 2 (board/pico2.c)
const VREF = 3.3;                // the Pico 2's ADC reference (ADC_VREF from 3V3)
const ADC_CS = 0x400A0000;       // CS, then RESULT at +4: read together
const TIMERAWL = 0x400B0028;

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const bits = (v, lsb, w) => (v >>> lsb) & ((1 << w) - 1);
const reg = (p, n) => PD.load('Pico 2').byName.get(p).regs.find(r => r.name === n);
const hz = f => !isFinite(f) ? '—' : f >= 1e6 ? (f / 1e6).toPrecision(4) + ' MHz' : f >= 1e3 ? (f / 1e3).toPrecision(4) + ' kHz' : f.toPrecision(4) + ' Hz';
const secs = s => !isFinite(s) ? '—' : s >= 1 ? s.toPrecision(4) + ' s' : s >= 1e-3 ? (s * 1e3).toPrecision(4) + ' ms' : s >= 1e-6 ? (s * 1e6).toPrecision(4) + ' µs' : (s * 1e9).toPrecision(4) + ' ns';
const pct = x => (100 * x).toFixed(x < 0.1 ? 2 : 1) + ' %';

// GPIOs by function, from readPico2: Map func -> [gpio]
function byFunc(pins) {
  const m = new Map();
  if (pins) for (const [g, x] of pins) if (x.func) (m.get(x.func) || m.set(x.func, []).get(x.func)).push(g);
  return m;
}

// ---- PWM ----
// One slice from its registers: CSR, DIV, CC, TOP (RP2350 datasheet, PWM)
function pwmSlice(k, csr, div, cc, top) {
  const s = { k, en: !!bits(csr, 0, 1), ph: !!bits(csr, 1, 1), ainv: !!bits(csr, 2, 1), binv: !!bits(csr, 3, 1), divmode: bits(csr, 4, 2) };
  s.div = (bits(div, 4, 8) || 256) + bits(div, 0, 4) / 16;
  s.top = top & 0xFFFF;
  s.cc = { a: cc & 0xFFFF, b: cc >>> 16 };
  const steps = s.top + 1;
  s.freq = s.divmode ? NaN : CLK / (s.div * steps * (s.ph ? 2 : 1));
  s.duty = { a: Math.min(1, s.cc.a / steps), b: Math.min(1, s.cc.b / steps) };
  return s;
}

const MODES = ['free-running', 'counts while B is high', 'counts B rising edges', 'counts B falling edges'];

// Two periods of one channel, 0..1000 wide: high for duty of each period
// (centred when phase-correct), inverted if so set
function wave(duty, ph, inv) {
  const pts = [];
  for (let p = 0; p < 2; p++) {
    const x0 = p * 500, w = duty * 500;
    const a = ph ? x0 + (500 - w) / 2 : x0, b = a + w;
    pts.push([a, b]);
  }
  const hi = inv ? 34 : 6, lo = inv ? 6 : 34;
  let d = `M0 ${lo}`;
  for (const [a, b] of pts) { if (b > a) d += `H${a.toFixed(1)}V${hi}H${b.toFixed(1)}V${lo}`; }
  return d + 'H1000';
}

async function readPwm(link) {
  const ask = [{ periph: 'PWM', name: 'EN', addr: reg('PWM', 'EN').addr }];
  for (let k = 0; k < 12; k++) for (const n of ['CSR', 'DIV', 'CC', 'TOP']) ask.push({ periph: 'PWM', name: `CH${k}_${n}`, addr: reg('PWM', `CH${k}_${n}`).addr });
  const v = await live.readRegisters(link, 'Pico 2', ask);
  if (!v.has(ask[0].addr >>> 0)) return { why: 'The PWM is in reset. No slice is set up.' };
  const g = (n) => v.get(reg('PWM', n).addr >>> 0) >>> 0;
  const pins = byFunc((await readPico2(link)).pins);
  const slices = [];
  for (let k = 0; k < 12; k++) {
    const s = pwmSlice(k, g(`CH${k}_CSR`), g(`CH${k}_DIV`), g(`CH${k}_CC`), g(`CH${k}_TOP`));
    s.pins = { a: (pins.get('PWM_A') || []).filter(x => ((x >> 1) & 7) === k), b: (pins.get('PWM_B') || []).filter(x => ((x >> 1) & 7) === k) };
    slices.push(s);
  }
  return { slices };
}

function pwmHtml(m, all) {
  if (m.why) return `<div class="why dim">${esc(m.why)}</div>`;
  const show = m.slices.filter(s => all || s.en || s.pins.a.length || s.pins.b.length);
  const cards = show.map(s => {
    const steps = s.top + 1, per = 1 / s.freq;
    const head = `<div class="lhead"><b>PWM ${s.k}</b><span class="dim">${s.en ? 'enabled' : 'disabled'}${s.ph ? ' · phase-correct' : ''}</span></div>`;
    const kv = s.divmode
      ? `<div class="kvr"><span class="dim">mode</span><span>${esc(MODES[s.divmode])}: the frequency follows the B pin</span></div>`
      : `<div class="kvr"><span class="dim">frequency</span><span>${hz(s.freq)}</span><span class="dim">period</span><span>${secs(per)}</span>`
        + `<span class="dim">divider</span><span>${s.div}</span><span class="dim">TOP</span><span>${s.top} (${steps} steps)</span></div>`;
    const ch = ['a', 'b'].map(c => {
      const inv = c === 'a' ? s.ainv : s.binv, pins = s.pins[c];
      return `<div class="lch"><span class="mono">${c.toUpperCase()}${pins.length ? ' · ' + pins.map(x => 'GP' + x).join(' ') : ''}</span>`
        + `<span>${pct(s.duty[c])}${inv ? ' · inverted' : ''}</span><span class="dim">CC ${s.cc[c]}</span>`
        + (s.divmode ? '<span></span>' : `<svg viewBox="0 0 1000 40" preserveAspectRatio="none"><path d="${wave(s.duty[c], s.ph, inv)}" fill="none" style="stroke: var(--m-trace-1)" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`)
        + '</div>';
    }).join('');
    return `<div class="lcard${s.en ? '' : ' off'}">${head}${kv}${ch}</div>`;
  });
  return (cards.length ? `<div class="lcards">${cards.join('')}</div>` : '<div class="why dim">No PWM slice is enabled or routed to a pin.</div>')
    + `<p class="dim note pnote">From PWM.CHn_CSR, _DIV, _TOP and _CC: frequency = 150 MHz / (divider × (TOP + 1)), halved when phase-correct; duty = CC / (TOP + 1). The waveforms are drawn from the registers, not sampled.</p>`;
}

// ---- UART, I2C, SPI ----
function uartModel(r) {
  if (!r) return { reset: true };
  const div = (r.IBRD & 0xFFFF) + (r.FBRD & 0x3F) / 64;
  const lcr = r.LCR_H, cr = r.CR, fr = r.FR;
  return {
    en: !!bits(cr, 0, 1), tx: !!bits(cr, 8, 1), rx: !!bits(cr, 9, 1),
    baud: div ? CLK / (16 * div) : NaN,
    format: `${5 + bits(lcr, 5, 2)}${bits(lcr, 1, 1) ? (bits(lcr, 2, 1) ? 'E' : 'O') : 'N'}${bits(lcr, 3, 1) ? 2 : 1}`,
    fifo: !!bits(lcr, 4, 1),
    flags: [bits(fr, 3, 1) && 'busy', !bits(fr, 7, 1) && 'TX FIFO not empty', bits(fr, 5, 1) && 'TX FIFO full', !bits(fr, 4, 1) && 'RX FIFO has data', bits(fr, 6, 1) && 'RX FIFO full'].filter(Boolean),
  };
}
function i2cModel(r) {
  if (!r) return { reset: true };
  const speed = bits(r.CON, 1, 2), fast = speed >= 2;
  const h = fast ? r.FS_HCNT & 0xFFFF : r.SS_HCNT & 0xFFFF, l = fast ? r.FS_LCNT & 0xFFFF : r.SS_LCNT & 0xFFFF;
  return {
    en: !!bits(r.ENABLE, 0, 1), master: !!bits(r.CON, 0, 1),
    target: bits(r.TAR, 0, 10), speed: ['', 'standard', 'fast', 'fast'][speed] || '?',
    scl: h + l ? CLK / (h + l) : NaN,
    flags: [bits(r.STATUS, 5, 1) && 'master active', bits(r.STATUS, 6, 1) && 'target active', !bits(r.STATUS, 2, 1) && 'TX FIFO not empty', bits(r.STATUS, 3, 1) && 'RX FIFO has data'].filter(Boolean),
  };
}
function spiModel(r) {
  if (!r) return { reset: true };
  const cpsr = r.CPSR & 0xFF, scr = bits(r.CR0, 8, 8);
  return {
    en: !!bits(r.CR1, 1, 1), master: !bits(r.CR1, 2, 1),
    clock: cpsr ? CLK / (cpsr * (1 + scr)) : NaN,
    mode: bits(r.CR0, 6, 1) * 2 + bits(r.CR0, 7, 1), cpol: bits(r.CR0, 6, 1), cpha: bits(r.CR0, 7, 1),
    frame: ['Motorola', 'TI', 'National Microwire', '?'][bits(r.CR0, 4, 2)], size: bits(r.CR0, 0, 4) + 1,
    flags: [bits(r.SR, 4, 1) && 'busy', !bits(r.SR, 0, 1) && 'TX FIFO not empty', bits(r.SR, 2, 1) && 'RX FIFO has data'].filter(Boolean),
  };
}

const BUS = {
  UART: { regs: { IBRD: 'UARTIBRD', FBRD: 'UARTFBRD', LCR_H: 'UARTLCR_H', CR: 'UARTCR', FR: 'UARTFR' }, model: uartModel },
  I2C: { regs: { CON: 'IC_CON', TAR: 'IC_TAR', ENABLE: 'IC_ENABLE', STATUS: 'IC_STATUS', SS_HCNT: 'IC_SS_SCL_HCNT', SS_LCNT: 'IC_SS_SCL_LCNT', FS_HCNT: 'IC_FS_SCL_HCNT', FS_LCNT: 'IC_FS_SCL_LCNT' }, model: i2cModel },
  SPI: { regs: { CR0: 'SSPCR0', CR1: 'SSPCR1', CPSR: 'SSPCPSR', SR: 'SSPSR' }, model: spiModel },
};

async function readBuses(link) {
  const ask = [];
  for (const [t, b] of Object.entries(BUS)) for (const i of [0, 1]) for (const n of Object.values(b.regs)) ask.push({ periph: t + i, name: n, addr: reg(t + i, n).addr });
  const v = await live.readRegisters(link, 'Pico 2', ask);
  const pins = byFunc((await readPico2(link)).pins);
  const out = [];
  for (const [t, b] of Object.entries(BUS)) for (const i of [0, 1]) {
    const p = t + i, r = {};
    let have = true;
    for (const [k, n] of Object.entries(b.regs)) { const x = v.get(reg(p, n).addr >>> 0); if (x === undefined) have = false; r[k] = x >>> 0; }
    const m = b.model(have ? r : null);
    m.name = p; m.type = t;
    m.pins = [...pins].filter(([f]) => f.startsWith(p + '_')).flatMap(([f, gs]) => gs.map(g => `GP${g} ${f.slice(p.length + 1)}`));
    out.push(m);
  }
  return { buses: out };
}

function busHtml(m) {
  const cards = m.buses.map(b => {
    const state = b.reset ? 'in reset' : b.en ? 'enabled' : 'disabled';
    let kv = '';
    if (!b.reset) {
      if (b.type === 'UART') kv = `<span class="dim">baud</span><span>${isFinite(b.baud) ? Math.round(b.baud) : '—'}</span><span class="dim">format</span><span>${b.format}${b.fifo ? ', FIFOs on' : ''}</span><span class="dim">TX, RX</span><span>${b.tx ? 'on' : 'off'}, ${b.rx ? 'on' : 'off'}</span>`;
      if (b.type === 'I2C') kv = `<span class="dim">role</span><span>${b.master ? 'controller' : 'target'}</span><span class="dim">target address</span><span class="mono">$${b.target.toString(16).toUpperCase()}</span><span class="dim">SCL</span><span>${b.speed}, about ${hz(b.scl)}</span>`;
      if (b.type === 'SPI') kv = `<span class="dim">role</span><span>${b.master ? 'controller' : 'target'}</span><span class="dim">clock</span><span>${hz(b.clock)}</span><span class="dim">mode</span><span>${b.mode} (CPOL ${b.cpol}, CPHA ${b.cpha}), ${b.size} bits, ${b.frame}</span>`;
      kv += `<span class="dim">status</span><span>${b.flags.length ? b.flags.join(', ') : 'idle'}</span>`;
    }
    kv += `<span class="dim">pins</span><span class="mono">${b.pins.length ? b.pins.join(', ') : 'none'}</span>`;
    return `<div class="lcard${b.reset || !b.en ? ' off' : ''}"><div class="lhead"><b>${b.name}</b><span class="dim">${state}</span></div><div class="kvr">${kv}</div></div>`;
  });
  return `<div class="lcards">${cards.join('')}</div><p class="dim note pnote">From each block's settings and status registers. The data registers are not read, because a read takes a byte from the FIFO before the program reads it. The I2C clock rate is approximate: the rise and fall times reduce it.</p>`;
}

// ---- Analog ----
// Channels: 0-3 are GP26-29, 4 the temperature sensor
const ADC_CH = [{ n: 0, name: 'ADC0', pin: 'GP26' }, { n: 1, name: 'ADC1', pin: 'GP27' }, { n: 2, name: 'ADC2', pin: 'GP28' }, { n: 3, name: 'ADC3', pin: 'GP29 (VSYS / 3 on the Pico 2)' }, { n: 4, name: 'temperature', pin: 'on the chip' }];
const volts = raw => raw * VREF / 4096;
const celsius = raw => 27 - (volts(raw) - 0.706) / 0.001721;

// The ADC's state before sampling, or why it can't be sampled
async function adcState(p) {
  const v = await live.readRegisters(p, 'Pico 2', [{ periph: 'ADC', name: 'CS', addr: ADC_CS }]);
  if (!v.has(ADC_CS)) return { why: 'The ADC is in reset. Run ADC.INIT on the target.' };
  return { cs: v.get(ADC_CS) >>> 0 };
}

// n rounds: for each channel a conversion started by the probe (CS: EN, AINSEL,
// START_ONCE, TS_EN for the sensor), then CS and RESULT read together; and
// TIMER0's microseconds. -> [{us, raw: {ch: value or null}}]
async function adcSamples(p, chans, n) {
  const one = chans.map(c => `write_memory 0x400a0000 32 ${0x5 | c << 12 | (c === 4 ? 2 : 0)}; lappend r {*}[read_memory 0x400a0000 32 2]`).join('; ');
  const k = chans.length * 2 + 1;
  const r = await p.run(`set r {}; for {set i 0} {$i < ${n}} {incr i} {${one}; lappend r [read_memory 0x${TIMERAWL.toString(16)} 32 1]}; return $r`, n * k);
  const out = [];
  for (let i = 0; i < n; i++) {
    const s = { us: r[i * k + k - 1], raw: {} };
    chans.forEach((c, j) => { const cs = r[i * k + 2 * j], res = r[i * k + 2 * j + 1]; s.raw[c] = bits(cs, 8, 1) && bits(cs, 12, 4) === c ? res & 0xFFF : null; });
    out.push(s);
  }
  return out;
}
const adcRestore = (p, cs) => p.run(`write_memory 0x400a0000 32 ${cs & ~0x4}; return 0`, 1);

// samples: [{t (ms), raw}], on: [ch], win: s
function analogHtml(st) {
  const { samples, on, win, running, why, rate } = st;
  const now = samples.length ? samples[samples.length - 1].t : Date.now(), from = now - win * 1000;
  const x = t => Math.min(1000, Math.max(0, (t - from) / win)).toFixed(1);   // ms over win s, to 0..1000
  const rows = ADC_CH.filter(c => on.includes(c.n)).map(c => {
    const shown = true;
    let path = '', last = null;
    if (shown) for (const s of samples) {
      if (s.t < from || s.raw[c.n] == null) continue;
      const y = (36 - 32 * Math.min(1, s.raw[c.n] / 4095)).toFixed(1);
      path += (last === null || s.t - last > 1000 ? 'M' : 'L') + x(s.t) + ' ' + y; last = s.t;
    }
    const lastRaw = [...samples].reverse().find(s => s.raw[c.n] != null);
    const val = !lastRaw ? '—' : c.n === 4 ? celsius(lastRaw.raw[c.n]).toFixed(1) + ' °C' : volts(lastRaw.raw[c.n]).toFixed(3) + ' V';
    return `<div class="pgrid prow"><span class="g">${c.name}</span><span class="dim">${esc(c.pin)}</span><span class="mono">${shown ? val : ''}</span>`
      + `<svg viewBox="0 0 1000 40" preserveAspectRatio="none"><path d="${path}" fill="none" style="stroke: var(--m-trace-2)" stroke-width="2" vector-effect="non-scaling-stroke"/></svg></div>`;
  }).join('');
  return (why ? `<div class="why dim">${esc(why)}</div>` : '')
    + `<div class="pgrid phead dim"><span>channel</span><span>input</span><span>now</span><div class="ends"><span>${win} s ago</span><span>now</span></div></div>${rows || '<div class="empty dim pnote">No channel chosen.</div>'}`
    + `<p class="dim note pnote">${running ? `Sampling: ${rate ? Math.round(rate) + ' conversions/s, ' : ''}the Debug Probe starts each conversion, so the ADC is taken over while this runs; its setting is put back at Stop.` : 'Stopped. Start begins conversions through the Debug Probe, which disturbs a program that uses the ADC. Set each pin up with ADC.PIN, which turns its input buffer off.'} 0 to 4095 is drawn as 0 to ${VREF} V.</p>`;
}

module.exports = { pwmSlice, wave, readPwm, pwmHtml, uartModel, i2cModel, spiModel, readBuses, busHtml, ADC_CH, volts, celsius, adcState, adcSamples, adcRestore, analogHtml, CLK };
