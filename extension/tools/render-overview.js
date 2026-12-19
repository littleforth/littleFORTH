// tools/render-overview.js - draw the Overview page with fixed data and save a
// screenshot of each tab, to check the layout by eye (the unit tests cannot).
//
//   node tools/render-overview.js [out-dir]     (default: ../build/render)
//
// The page is media/overview.html, .css and .js, as the panel loads them, with
// VS Code's dark theme colours and a stub for acquireVsCodeApi. The data is a
// Pico 2 with examples/rp2350/06-adc.fth loaded, the shape Overview.draw() posts.
// Screenshots are taken by Microsoft Edge (headless); no Edge, no screenshots.
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const M = require('../src/memory');
const { PICO2 } = require('../src/boardpic');
// pins as Overview.pinLoop() reports them: console UART on GP0/GP1, a button in on GP14,
// the LED out on GP15 (high), the pot on GP26
const PINS = { via: 'probe', pins: [
  { g: 0, kind: 'periph', text: 'UART0 TX · console', fsel: 2 }, { g: 1, kind: 'periph', text: 'UART0 RX · console', fsel: 2 },
  { g: 14, kind: 'in', text: 'in · pull-up', pull: 'pull-up', drive: '4 mA', fsel: 5, slew: 'slow', schmitt: true, ie: true }, { g: 15, kind: 'out', text: 'out', pull: 'floating', drive: '4 mA', fsel: 5, slew: 'slow', schmitt: true, ie: true },
  { g: 26, kind: 'periph', text: 'ADC0', fsel: 31 }], names: { 15: ['LED'], 26: ['POT'] } };
// the Words tab's groups, as the extension sends them (src/wordgroups.js)
function wgroups() {
  const model = require('../src/model');
  const ix = new model.Index(require('../data/builtins.json'), require('../data/rp2350.json'));
  ix.chip = 'rp2350';
  return require('../src/wordgroups').flat(ix, { connected: true, board: 'Pico 2', words: ['POT', 'POT-INPUT', 'LED', 'ADC-SETUP', 'POT-MV', 'READINGS', 'DIMMER'] });
}

const ROOT = path.join(__dirname, '..');
const OUT = path.resolve(process.argv[2] || path.join(ROOT, '..', 'build', 'render'));
const media = f => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');

// VS Code's Dark Modern colours, for the variables the page uses
const THEME = {
  '--vscode-font-family': 'Segoe UI, system-ui, sans-serif', '--vscode-editor-font-family': 'Consolas, monospace',
  '--vscode-foreground': '#CCCCCC', '--vscode-descriptionForeground': '#9D9D9D', '--vscode-editor-background': '#1F1F1F',
  '--vscode-editorWidget-background': '#202020', '--vscode-panel-border': '#2B2B2B', '--vscode-input-background': '#313131',
  '--vscode-input-foreground': '#CCCCCC', '--vscode-input-border': '#3C3C3C', '--vscode-button-secondaryBackground': '#313131',
  '--vscode-button-secondaryForeground': '#CCCCCC',
};

// the data: what Overview.draw() would post for this board
function data() {
  const size = n => n >= 1024 ? `${(n / 1024).toFixed(n % 1024 ? 1 : 0)} KB` : `${n} B`;
  const dict = { used: 360, size: 48848 };
  // the real Map code (src/overview.js), with the block use of build/pico2.uf2
  const { mapBars } = require('../src/overview');
  const Img = require('../src/image');
  const use = {};
  try {
    const parts = Img.load(path.join(ROOT, '..', 'build', 'pico2.uf2'));
    for (const [lo, hi, name] of require('../boards').maps['Pico 2'].regions) {
      if (!/block \(/.test(name)) continue;
      const n = Img.blockUse(parts, lo, hi);
      if (n !== null) use[lo] = n;
    }
  } catch { /* sizes only */ }
  const { bars, chipLine } = mapBars('Pico 2', { dict, here: 0x20003298 }, use);
  const words = [['POT', 24], ['POT-INPUT', 28], ['LED', 24], ['ADC-SETUP', 40], ['POT-MV', 40], ['READINGS', 84], ['DIMMER', 120]];
  return {
    board: 'Pico 2', port: 'COM3', connected: true, bars,
    dict: { ...dict, usedText: size(dict.used), sizeText: size(dict.size), freeText: size(dict.size - dict.used) },
    dictLo: '20003130', here: '20003298',
    words: words.map(([name, bytes], k) => ({ name, bytes, h: 0x20003130 + words.slice(0, k).reduce((n, w) => n + w[1], 0), head: 16, code: bytes - 16 })),
    chipLine, blocks: { asm: use[0x10007000] ?? null, drv: use[0x10019000] ?? null, lib: 451 },
    sys: { version: '0.6.4', stamp: 0x7D806515, boardStamp: 0x7D806515, probe: 'Debug Probe' },
    mine: words.map(([name]) => ({ name, def: ':', stack: name === 'READINGS' ? '( n -- )' : '', note: '', bytes: null, file: 'examples/rp2350/06-adc.fth', line: 29 })),
    stack: [], depth: 0, deepest: 9, cells: 64, where: null, halted: false, rs: null,
  };
}

// a word for the Inspect tab: READINGS from examples/rp2350/06-adc.fth (the code is illustrative)
function word() {
  const text = ': READINGS ( n -- )\n    ADC-SETUP\n    ?DUP  IF\n        0 DO\n            CR  POT-MV .  ." mV   "  ADC.TEMP .  ." C"\n            500 MS\n        LOOP\n    THEN\n;';
  const code = [[0, 'B500', 'push {lr}', '', 0], [2, 'F7FF FF20', 'bl', 'ADC-SETUP', 1], [6, '2E00', 'cmp r6, #0', '?DUP', 2], [8, 'D02E', 'beq +$6C', 'IF', 2],
    [10, 'F845 6D04', 'str r6, [r5, #-4]!', '0', 3], [14, '2600', 'movs r6, #0', '0', 3], [16, 'F7FF FE9C', 'bl', '(DO)', 3], [20, 'F7FF FC21', 'bl', 'CR', 4],
    [24, 'F7FF FFC0', 'bl', 'POT-MV', 4], [28, 'F7FF FB7A', 'bl', '.', 4], [32, 'F7FF FD02', 'bl', '(.")', 4], [36, 'F7FF FFD0', 'bl', 'ADC.TEMP', 4],
    [40, 'F7FF FB72', 'bl', '.', 4], [44, 'F7FF FCFA', 'bl', '(.")', 4], [48, 'F845 6D04', 'str r6, [r5, #-4]!', '500', 5], [52, 'F44F 76FA', 'mov.w r6, #500', '500', 5],
    [56, 'F7FF FE41', 'bl', 'MS', 5], [60, 'F7FF FEA8', 'bl', '(LOOP)', 6], [64, 'D0E2', 'beq +$14', 'LOOP', 6], [66, 'BD00', 'pop {pc}', ';', 8]];
  const bytes = [];
  for (const [, hx] of code) for (const h of hx.split(' ')) { const v = parseInt(h, 16); bytes.push(v & 255, v >> 8); }
  return { name: 'READINGS', stack: '( n -- )', help: 'n readings of the voltage and the temperature.', kind: 'colon',
    source: { file: 'examples/rp2350/06-adc.fth', line: 29, first: 29, text }, header: '200031CC', lo: '200031DC', size: 68, firmware: false,
    calls: ['ADC-SETUP', 'CR', 'POT-MV', '.', 'ADC.TEMP', 'MS'], inlined: [], used: [], older: 0,
    rows: code.map(([off, hex, ins, forth, line]) => ({ off, hex, ins, forth, line, addr: 0x200031DC + off, n: hex.split(' ').length * 2 })),
    dump: { addr: 0x200031DC, bytes, head: 0 } };
}

// ASM=add, (or IF, or addsub): an assembler word in the firmware, as Inspect shows it (the code is illustrative)
function asmWord(name) {
  const code = [[0, 'B500', 'push {lr}', ': (enter)'], [2, 'F845 6D04', 'str.w r6, [r5, #-4]!', '0'], [6, '2600', 'movs r6, #0', ''], [8, 'F845 6D04', 'str.w r6, [r5, #-4]!', '0'],
    [12, '2600', 'movs r6, #0', ''], [14, 'F7FF FD05', 'bl', 'addsub'], [18, 'BD00', 'pop {pc}', '; (exit)']];
  return { name: name.toUpperCase(), stack: '', help: '', kind: 'colon', firmware: true, asm: (a => (a && a.part === 'instruction' ? { ...a, ...require('../src/isa').page(a) } : a))(require('../src/asmdoc').lookup(name)),
    source: { file: 'lib/thumb2/asm.fth', line: 115, first: 115, text: ': add,   0 0 addsub ;' }, header: null, lo: '100081AC', size: 20,
    calls: ['addsub'], inlined: [], used: [], older: 0,
    rows: code.map(([off, hex, ins, forth]) => ({ off, hex, ins, forth, line: null, addr: 0x100081AC + off, n: hex.split(' ').length * 2 })), dump: null };
}

// The Memory tab's parts, as memory.js draws them offline from the firmware image
async function browser() {
  const fw = path.join(ROOT, '..', 'build', 'pico2.uf2');
  if (!fs.existsSync(fw)) return [];
  const posts = [];
  const forth = { on() {}, board: 'Pico 2', heads: [], here: null, state: 'off', link: null };
  const lang = { index: () => ({ periphs: {}, classify: () => ({ kind: 'none' }) }), board: () => 'Pico 2' };
  const m = new M.Memory(null, forth, lang, () => fw);
  m.host = { open: () => true, shown: () => false, post: x => posts.push(x), reveal: async () => {} };
  m.lens = process.env.MLENS || 'cells';
  await m.open(process.env.MADDR || '$10000000');
  clearInterval(m.timer);
  return posts;
}

// REG=1: Inspect shows a register (IO_BANK0.GPIO0_CTRL, as the pin card's Registers opens it)
const REGISTER = { register: true, name: 'IO_BANK0.GPIO0_CTRL', addr: 0x40028004, desc: "GPIO0's function and overrides", access: '', value: 2, why: '',
  fields: [['IRQOVER', 28, 2, 'rw', ''], ['INOVER', 16, 2, 'rw', ''], ['OEOVER', 12, 2, 'rw', ''], ['OUTOVER', 8, 2, 'rw', ''], ['FUNCSEL', 0, 5, 'rw', '2: UART0 TX (GP0)']] };

function page(tab, mem) {
  const vars = Object.entries(THEME).map(([k, v]) => `${k}: ${v};`).join(' ');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>:root { ${vars} }\n${media('palette.css')}\n${media('overview.css')}\n${media('browser.css')}</style></head><body>
${media('overview.html')}<script>
const acquireVsCodeApi = () => ({ postMessage() {}, setState() {}, getState: () => ({ tab: ${JSON.stringify(tab)}, pview: ${JSON.stringify(process.env.PVIEW || 'Board')}, pin: 15 }) });
</script><script>${media('overview.js')}</script><script>${media('browser.js')}</script><script>
window.postMessage(${JSON.stringify({ builtins: [], layout: PICO2 })}, '*');
window.postMessage(${JSON.stringify(data())}, '*');
window.postMessage(${JSON.stringify({ wgroups: wgroups() })}, '*');
window.postMessage(${JSON.stringify({ pincfg: PINS })}, '*');
window.postMessage(${JSON.stringify({ pinsamps: [[0, 1 << 14, 1 << 15, 1 << 15]] })}, '*');
window.postMessage(${JSON.stringify({ inspect: process.env.REG ? REGISTER : process.env.ASM ? asmWord(process.env.ASM) : word() })}, '*');
${(mem || []).map(x => `window.postMessage(${JSON.stringify({ mem: x })}, '*');`).join('\n')}
setTimeout(() => { const l = document.querySelector('[data-line="4"]'); if (l) l.click(); }, 50);
</script></body></html>`;
}

function edge() {
  for (const p of ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe', '/usr/bin/microsoft-edge'])
    if (fs.existsSync(p)) return p;
  return null;
}

fs.mkdirSync(OUT, { recursive: true });
for (const f of ['pico-2.png', 'icon.svg']) fs.copyFileSync(path.join(ROOT, 'media', f), path.join(OUT, f));   // the stylesheet's url()s
const exe = edge();
(async () => {
const mem = await browser();
for (const tab of process.env.TABS ? process.env.TABS.split(',') : ['Map', 'Memory', 'Words', 'Inspect', 'Pins']) {
  const html = path.join(OUT, `overview-${tab}.html`);
  fs.writeFileSync(html, page(tab, mem));
  if (!exe) { console.log(`wrote ${html} (no Edge: no screenshot)`); continue; }
  const png = path.join(OUT, `overview-${tab}.png`);
  execFileSync(exe, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--window-size=1150,${process.env.HEIGHT || 860}`, `--screenshot=${png}`, 'file:///' + html.replace(/\\/g, '/')], { stdio: 'ignore' });
  console.log(`wrote ${png}`);
}
})();
