'use strict';
// The Memory view's own parts, with no board: the map, records, bodies, labels,
// the address box, the budget, and reading the firmware file.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
const M = require('../src/memory');
// the Pico 2 kernel's addresses, from its generated kernel.fth (they move when the kernel changes)
const KF = fs.readFileSync(path.join(__dirname, '../../lib/rp2350/drivers/kernel.fth'), 'utf8');
const kconst = n => parseInt(KF.match(new RegExp('\\$([0-9A-F]+) CONSTANT ' + n + ' '))[1], 16);
const DICT0 = kconst('DICT0'), HEREPTR = kconst("'HERE");

test('the map: flash and RAM of the Pico 2, gaps marked, the dictionary in RAM', () => {
  const as = M.areas('Pico 2');
  assert.deepStrictEqual(as.map(a => a.name), ['Flash', 'RAM', 'Peripherals']);
  const ram = as[1];
  assert.ok(ram.parts.some(p => p.name === 'RAM: the dictionary' && p.lo === DICT0));
  assert.ok(as[0].parts.some(p => p.gap), 'flash has space the firmware does not use');
  assert.strictEqual(M.regionOf('Pico 2', 0x20003084), 'RAM: the dictionary');
  assert.strictEqual(M.regionOf('Pico 2', 0x40028000), 'peripherals');
  assert.strictEqual(M.kernelCells('Pico 2').get(HEREPTR), 'HERE (dictionary pointer)');
});

// two words: LED-INIT (code) then HITS (VARIABLE, Thumb-2 layout)
const LED = 0x20002188, HITS = 0x200021C4, HERE = 0x200021E4;
const heads = [[HITS, 'HITS'], [LED, 'LED-INIT']];
const recs = () => M.records(heads, HERE);

test('records: oldest first, code after the header, up to the next one', () => {
  const r = recs();
  assert.deepStrictEqual(r.map(x => x.name), ['LED-INIT', 'HITS']);
  assert.strictEqual(r[0].lo, (LED + 5 + 8 + 3) & ~3);
  assert.strictEqual(r[0].hi, HITS);
  assert.strictEqual(r[1].hi, HERE);
});

test('bodies: CREATE points at its body (Thumb-2, ARMv6-M, host tokens)', () => {
  const [code, v] = recs();
  const thumb = new Map([[v.lo + 12, v.lo + 16]]);
  assert.strictEqual(M.bodyOf(v, a => thumb.get(a)), v.lo + 16);
  const tok = new Map([[v.lo + 4, v.lo + 16]]);
  assert.strictEqual(M.bodyOf(v, a => tok.get(a)), v.lo + 16);
  assert.strictEqual(M.bodyOf(code, () => 0x12345678), null);
});

test('labels: what a cell points at', () => {
  const r = recs();
  r[0].body = null; r[1].body = r[1].lo + 16;
  const ctx = { recs: r, alias: 0, builtins: new Map([[0x20000400, 'DUP']]), regs: new Map([[0xD0000010, 'SIO.GPIO_OUT']]),
    kcells: M.kernelCells('Pico 2'), here: HERE, board: 'Pico 2' };
  assert.strictEqual(M.labelOf(r[1].body, ctx).text, 'address of HITS');
  assert.strictEqual(M.labelOf(LED, ctx).text, 'header of LED-INIT');
  assert.strictEqual(M.labelOf(r[0].lo + 8, ctx).text, 'code of LED-INIT+8');
  assert.strictEqual(M.labelOf(r[0].lo + 9, ctx).text, 'return address into LED-INIT+8');
  assert.strictEqual(M.labelOf(0xD0000010, ctx).text, 'SIO.GPIO_OUT');
  assert.strictEqual(M.labelOf(0x20000400, ctx).text, 'kernel word DUP');
  assert.strictEqual(M.labelOf(0x20000411, ctx).text, 'return address into DUP+16');
  assert.strictEqual(M.labelOf(HEREPTR, ctx).text, 'HERE (dictionary pointer)');
  assert.strictEqual(M.labelOf(HERE, ctx).text, 'HERE');
  assert.strictEqual(M.labelOf(42, ctx), null);
  // data that only looks like an address: no guess outside the firmware's own map
  assert.strictEqual(M.labelOf(0xFFFFFFFF, ctx), null, 'erased flash');
  assert.strictEqual(M.labelOf(0x464F665B, ctx), null, 'data in the peripheral range');
  assert.strictEqual(M.labelOf(0xF000D306, ctx), null, 'an instruction in the CPU register range');
  assert.strictEqual(M.labelOf(0x20000110, ctx).text, '→ kernel (exe)');
  assert.strictEqual(M.ownerOf(0x103E0000, ctx), 'save area');
  assert.strictEqual(M.ownerOf(r[1].body, ctx), 'HITS: body');
  assert.strictEqual(M.ownerOf(LED + 2, ctx), 'LED-INIT: header');
});

test('the address box: Forth, worked out here', () => {
  const names = { HERE, HITS: 0x200021E4 - 4, 'SIO.GPIO_OUT': 0xD0000010 };
  const name = t => names[t.toUpperCase()] ?? null;
  const tick = t => (t.toUpperCase() === 'BLINK' ? 0x20002285 : null);
  assert.strictEqual(M.evaluate('$200021C4', name, tick), 0x200021C4);
  assert.strictEqual(M.evaluate('HERE 64 -', name, tick), HERE - 64);
  assert.strictEqual(M.evaluate("' BLINK", name, tick), 0x20002285);
  assert.strictEqual(M.evaluate('sio.gpio_out', name, tick), 0xD0000010);
  assert.strictEqual(M.evaluate('0x10 2 *', name, tick), 32);
  assert.throws(() => M.evaluate('NOPE', name, tick), /NOPE: not a word/);
  assert.throws(() => M.evaluate('1 2', name, tick), /leaves 2 values/);
  assert.throws(() => M.evaluate("' NOPE", name, tick), /no such word/);
});

test('the budget: bytes by word, older copies counted', () => {
  const r = M.records([[0x2000, 'SQ'], [0x1F00, 'SQ'], [0x1E00, 'BLINK']], 0x2020);
  const b = M.budget(r, 65536);
  assert.strictEqual(b.used, 0x2020 - 0x1E00);
  const sq = b.words.find(w => w.name === 'SQ');
  assert.strictEqual(sq.copies, 2);
  assert.strictEqual(b.spare, 0x100, 'the older SQ');
});

const UF2 = path.resolve(__dirname, '..', 'firmware', 'pico2.uf2');
test('the firmware file: the kernel in RAM is read from its copy in flash', { skip: !fs.existsSync(UF2) && 'no firmware/pico2.uf2' }, () => {
  const rd = M.imageReader(UF2, 'Pico 2');
  const inRam = rd(0x20000110, 64), inFlash = rd(0x10000068, 64);
  assert.ok(inRam.every(b => b !== null));
  assert.deepStrictEqual(inRam, inFlash);
  assert.ok(rd(0x20003084, 4).every(b => b === null), 'the dictionary is not in the file');
});

test('register space: only registers safe to read are read', async () => {
  const mem = { board: () => 'Pico 2', rawCells: M.Memory.prototype.rawCells, cells: M.Memory.prototype.cells };
  const asked = [];
  const src = { cells: async as => { asked.push(...as); return as.map(() => 0); } };
  const PD = require('../src/periphdata');
  const d = PD.load('Pico 2');
  const uart = d.byName.get('UART0');
  const dr = uart.regs.find(r => r.name === 'UARTDR'), fr = uart.regs.find(r => r.name === 'UARTFR');
  const rs = d.resets.get('UART0');
  asked.length = 0;
  const v = await mem.cells(src, [dr.addr, fr.addr]);
  assert.ok(!asked.includes(dr.addr >>> 0), 'UARTDR (a FIFO) not read');
  assert.ok(asked.includes(rs.addr >>> 0), 'the reset register read first');
  assert.strictEqual(v[0], undefined);
  assert.strictEqual(v[1], 0, 'UARTFR read');
});

test('the close-up: the region shown and its neighbours, named, HERE inside', () => {
  const ctx = { here: 0x20002284, recs: [{ h: 0x20002188, name: 'X', lo: 0x20002190, hi: 0x20002284 }] };
  const html = M.mapHtml('Pico 2', ctx, 0x20002204, null);
  const zoom = html.slice(html.indexOf('class="zbar"'));
  assert.match(zoom, /zseg dict cur[^]*<span>dictionary<\/span><small>64 KB/);
  assert.match(zoom, /recovery point/);
  assert.match(zoom, /kernel: variables/);
  assert.match(zoom, /title="HERE \$20002284"/);
  assert.match(html, /not to scale/);
  assert.strictEqual(M.mapHtml('Pico 2', ctx, 0x30000000, null).includes('class="zbar"'), false, 'none outside the map');
  const regs = M.mapHtml('Pico 2', ctx, 0xD0000010, null);
  assert.match(regs, /data-area="Peripherals" class="on">Registers/, 'a register: the Registers switch on');
  assert.match(regs, /zseg per cur[^]*<span>SIO<\/span>/, 'the peripheral named in the close-up');
  assert.match(regs, /<b>SIO\.[A-Z_0-9]+<\/b>/, 'the register named');
});
