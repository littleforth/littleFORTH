'use strict';
// The page of an instruction (src/isa.js): its bits, operation and manual pages; and the
// download of Arm's manual (src/datasheet.js, Manual).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
require('./vscode-stub');
const A = require('../src/asmdoc');
const { page, O, LAYOUT, MANUAL } = require('../src/isa');
const { Manual } = require('../src/datasheet');
const all = Object.values(A.I);

test('instructions: each has its operation, a layout for every encoding, and manual pages', () => {
  assert.strictEqual(all.length, 77);
  assert.deepStrictEqual(Object.keys(O).sort(), all.map(v => v.mn).sort());
  for (const v of all) {
    const p = page(v);
    // flags: null, not changed
    assert.ok(p.result.length && Array.isArray(p.limits) && 'flags' in p, v.mn);
    assert.strictEqual(p.layout.length, v.enc.length, v.mn);
    for (const [t, n] of p.pages) assert.ok(n > 1 && n <= MANUAL.n, `${v.mn}: ${t}`);
  }
  assert.strictEqual(Object.keys(LAYOUT).length, all.reduce((n, v) => n + v.enc.length, 0));
});

test('instructions: each example has the fixed bits of its layout, and every field is described once', () => {
  for (const v of all) page(v).layout.forEach((l, i) => {
    const at = `${v.mn}, ${v.enc[i][1]}`;
    const code = l.code.split(' ').map(h => parseInt(h, 16).toString(2).padStart(16, '0')).join('');
    assert.strictEqual(code.length, v.enc[i][2], at);
    assert.strictEqual(l.bits.length, code.length, at);
    [...l.bits].forEach((b, k) => assert.ok(b === '?' || b === code[k], `${at}: bit ${k} of ${l.src}`));
    const held = new Set(l.fields.flatMap(([, s, w]) => Array.from({ length: w }, (_, k) => s + k)));
    [...l.bits].forEach((b, k) => assert.strictEqual(held.has(k), b === '?', `${at}: bit ${k}`));
    assert.deepStrictEqual(l.rows.flatMap(r => r[0].split(' ')).sort(), [...new Set(l.fields.map(f => f[0]))].sort(), at);
    for (const r of l.rows) for (const n of r[0].split(' ')) for (const f of l.fields) if (f[0] === n) assert.strictEqual(f[3], r[3], `${at}: the colour of ${n}`);
    assert.ok(l.text && !/undefined|\?/.test(l.text), `${at}: ${l.text}`);
  });
});

test('register descriptions that are cut end in "..." after a whole word', () => {
  const R = require('../data/rp2350.json'), P = require('../data/rp2350.periph.json');
  const flat = s => s.replace(/\s+/g, ' ').trim();
  const full = new Map(Object.entries(P).flatMap(([p, v]) => v.regs.map(r => [`${p}.${r.n}`, flat(r.d || '')])));
  let cut = 0;
  for (const [p, [, regs]] of Object.entries(R)) for (const [n, , d] of regs) {
    const t = full.get(`${p}.${n}`);
    if (!t || !d || d.endsWith(t)) continue;
    cut++;
    assert.match(d, /[^ ]\.\.\.$/, `${p}.${n}: ${d}`);
    const words = d.slice(0, -3).split(' ');
    assert.ok(t.split(' ').some(w => w.replace(/[ ,;:.(]+$/, '') === words[words.length - 1]), `${p}.${n}: ${d}`);
  }
  assert.ok(cut > 500);
});

// a Manual with its window stubbed. answer: the button; fetch: what the download writes
function manual(answer, fetch) {
  const store = fs.mkdtempSync(path.join(os.tmpdir(), 'arm-')), log = [];
  const vscode = { Uri: { parse: String }, ProgressLocation: {}, env: { openExternal: u => log.push(['browser', u]) },
    window: { showInformationMessage: async (m, o) => { log.push(['ask', m, o.modal]); return answer; }, showErrorMessage: m => log.push(['error', m]), withProgress: (o, f) => f() } };
  const m = new Manual(vscode, null, store, async (url, file) => { log.push(['download', url]); fetch(file); });
  m.show = (id, title, doc, want) => log.push(['show', want.go && want.go.page]);
  return { m, log, store, names: () => log.map(l => l[0]) };
}
const whole = f => { fs.writeFileSync(f, ''); fs.truncateSync(f, MANUAL.bytes); };
const packaged = { skip: !fs.existsSync(path.join(__dirname, '..', 'datasheet', 'pdf.min.mjs')) && 'pdf.js is not in datasheet/' };

test("Arm's manual: asked for, downloaded once, opened at the page", packaged, async () => {
  const t = manual('Download', whole);
  await t.m.open('ADD (register)');
  await t.m.open('LDR (immediate)');
  assert.deepStrictEqual(t.names(), ['ask', 'download', 'show', 'show']);
  assert.deepStrictEqual(t.log.filter(l => l[0] === 'show').map(l => l[1]), [542, 667]);
  assert.match(t.log[1][1], /^https:\/\/documentation-service\.arm\.com\//);
  fs.rmSync(t.store, { recursive: true });
});

test("Arm's manual: refused, or not complete, leaves no file", packaged, async () => {
  const no = manual(undefined, whole);
  await no.m.open('ADD (register)');
  assert.deepStrictEqual(no.names(), ['ask']);
  const part = manual('Download', f => fs.writeFileSync(f, 'half'));
  await part.m.open('ADD (register)');
  assert.deepStrictEqual(part.names(), ['ask', 'download', 'error']);
  for (const t of [no, part]) { assert.deepStrictEqual(fs.readdirSync(t.store), []); fs.rmSync(t.store, { recursive: true }); }
});

test("Arm's manual is not in the repository or the package", () => {
  const pdfs = fs.readdirSync(path.join(__dirname, '..', 'datasheet')).filter(f => /\.pdf$/.test(f));
  assert.deepStrictEqual(pdfs, ['rp2350-datasheet.pdf']);
  assert.match(fs.readFileSync(path.join(__dirname, '..', '..', 'NOTICE'), 'utf8'), /Copyright 2010-2026 Arm Limited or its affiliates\./);
});
