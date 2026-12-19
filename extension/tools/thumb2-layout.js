// thumb2-layout.js <Instructions.json> - make data/thumb2.layout.json: the bits and fields of
// each encoding in src/asmdoc.js, with an example, for an instruction's page in Inspect.
//
// The bits are from Arm's machine-readable architecture (AARCHMRS, the open source package,
// BSD 3-clause: see ../NOTICE), file Instructions.json. It is for the A-profile; the
// encodings the assembler uses are the same on the Cortex-M33, except the special register
// fields of MRS, MSR and CPS, which are given here. The examples are from
// ../test/asm-cases.json, which tools/asmcheck.py runs through the Forth assembler and
// compares with GNU as. Run by hand when src/asmdoc.js or the cases change; not at packaging.
//
// enc: "ADD|ADD (register) T1" -> [bits, fields, source, code]
//   bits    "0001100?????????", the first halfword first; ? belongs to a field
//   fields  [name, place in bits from the left, width]
'use strict';
const fs = require('fs');
const path = require('path');
const A = require('../src/asmdoc');
const asm = require('../src/thumb2asm');
const CASES = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'test', 'asm-cases.json'), 'utf8'));
const OUT = path.join(__dirname, '..', 'data', 'thumb2.layout.json');

const src = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const leaf = new Map();
(function walk(n, up) {
  const enc = n.encoding ? [...up, n.encoding] : up;
  if (n._type === 'Instruction.Instruction') leaf.set(n.name, enc);
  for (const c of n.children || []) walk(c, enc);
})(src.instructions.find(i => i.name === 'T32'), []);

// the bits and field names of one of Arm's instructions
function flat(encs) {
  const w = encs[encs.length - 1].width, bits = Array(w).fill('?'), names = Array(w).fill(null);
  for (const e of encs) for (const v of e.values) {
    const { start, width } = v.range, val = v.value.value.replace(/'/g, '');
    for (let i = 0; i < width; i++) {
      const at = w - 1 - (start + i), c = val[width - 1 - i];
      if (at < 0) continue;
      if (c === '0' || c === '1') bits[at] = c;
      if (v.name) names[at] = v.name;
    }
  }
  return { bits, names };
}
const FORM = { register: '_r', immediate: '_i', 'SP plus immediate': '_SP_i', 'SP minus immediate': '_SP_i' };
const SHIFT = { LSL: '00', LSR: '01', ASR: '10', ROR: '11' };
// Arm's instructions for one of our encodings (with and without the flags, each addressing
// mode), and the bits that are fixed in ours: {place: bits}
function find(mn, enc) {
  const [, b, form, t, as] = /^(\S+?)(?: \((.*?)\))? (T\d)(?: \((\w+)\))?$/.exec(enc);
  if (SHIFT[b] && form === 'immediate') return t === 'T2' ? ['MOVS?_r_T2', { 3: SHIFT[b] }] : ['MOVS?_r_T3(_RRX)?', { 26: SHIFT[b] }];
  if (SHIFT[b]) return t === 'T1' ? [`MOVS?_rr_T1_${b}`, {}] : ['MOVS?_rr_T2', { 9: SHIFT[b] }];
  if (enc === 'MOV (register) T2') return ['MOVS?_r_T2', { 3: '0000000' }];
  if (b === 'PUSH') return as === 'STR' ? ['STR_i_T4_.*', { 12: '1101', 21: '10100000100' }] : as ? ['STMDB_T1', { 10: '1', 12: '1101' }] : ['PUSH_T1', {}];
  if (b === 'POP') return as === 'LDR' ? ['LDR_i_T4_.*', { 12: '1101', 21: '01100000100' }] : as ? ['LDM_T2', { 10: '1', 12: '1101' }] : ['POP_T1', {}];
  if (b === 'LDMDB' || b === 'STMDB') return [`${b}_T1`, { 10: '1' }];
  return [`${b}S?${form ? FORM[form] : '(_[ri])?'}_${t}(_.*)?`, {}];
}
const OWN = {                                        // the Cortex-M fields: im, SYSm
  CPS: ['10110110011?0010', [['im', 11, 1]]],
  MRS: ['11110011111011111000????????????', [['Rd', 20, 4], ['SYSm', 24, 8]]],
  MSR: ['111100111000????10001000????????', [['Rn', 12, 4], ['SYSm', 24, 8]]],
};
const BRANCH = {                                     // to 104 bytes on (tools/asmcheck.py has the branches' own checks)
  'B T4': ['HERE 104 + b,', 'F000 B832'], 'B T3': ['HERE 104 + eq bc,', 'F000 8032'], 'BL T1': ['HERE 104 + bl,', 'F000 F832'],
};
const RENAME = { stype: 'type' };

function layout(mn, enc) {
  if (OWN[mn]) return OWN[mn];
  const [re, fix] = find(mn, enc);
  const all = [...leaf].filter(([n]) => new RegExp(`^${re}$`).test(n)).map(([, e]) => flat(e));
  if (!all.length) throw new Error(`${enc}: not in Instructions.json (${re})`);
  const w = all[0].bits.length;
  const bits = [...Array(w).keys()].map(i => { const s = new Set(all.map(a => a.bits[i])); return s.size === 1 ? [...s][0] : '?'; });
  for (const [at, v] of Object.entries(fix)) [...v].forEach((c, i) => { bits[Number(at) + i] = c; });
  const names = bits.map((b, i) => { const a = all.map(x => x.names[i]).filter(Boolean); return a.find(n => !/^op/.test(n)) || a[0] || null; });
  const fields = [];
  bits.forEach((b, i) => {
    if (b !== '?') return;
    let n = RENAME[names[i]] || names[i];
    if (n === 'Rn' && ['REV', 'REV16', 'REVSH', 'RBIT', 'CLZ'].includes(mn)) n = 'Rm';       // rm, written twice
    const l = fields[fields.length - 1];
    if (l && l[0] === n && l[1] + l[2] === i && i % 16) l[2]++; else fields.push([n, i, 1]);
  });
  return [bits.join(''), fields];
}
const matches = (bits, code) => bits.length === code.length * 16 && [...bits].every((b, i) => b === '?' || b === String((code[i >> 4] >> (15 - (i & 15))) & 1));

const out = {}, want = [];
for (const [mn, v] of Object.entries(A.I)) for (const e of v.enc) {
  const [bits, fields] = layout(mn, e[1]);
  if (bits.length !== e[2]) throw new Error(`${e[1]}: ${bits.length} bits`);
  let ex = BRANCH[e[1]] || null;
  if (ex && !matches(bits, ex[1].split(' ').map(h => parseInt(h, 16)))) throw new Error(`${e[1]}: the example`);
  for (const [forth, gnu] of ex ? [] : CASES) {
    const words = forth.split(/\s+/);
    if (mn === 'IT') { if (!v.words.includes(words[1])) continue; } else if (!v.words.includes(words[words.length - 1])) continue;
    const r = asm.assemble(gnu.split('\n').map((text, no) => ({ text, no })));
    const code = mn === 'IT' ? r.code.slice(0, 1) : r.code;
    if (r.errors.length || !matches(bits, code)) continue;
    ex = [mn === 'IT' ? words.slice(0, 2).join(' ') : forth, code.map(h => h.toString(16).toUpperCase().padStart(4, '0')).join(' ')];
    break;
  }
  if (!ex) want.push(`${mn}|${e[1]}   ${e[0]}`);
  out[`${mn}|${e[1]}`] = [bits, fields, ...(ex || [])];
}
if (want.length) console.log(`no example in test/asm-cases.json for:\n  ${want.join('\n  ')}`);
const v = src._meta.version;
fs.writeFileSync(OUT, `{"source": "Arm AARCHMRS ${v.ref}, Copyright (c) 2010-2026 Arm Limited or its affiliates, BSD 3-clause",\n"enc": {\n${Object.entries(out).map(([k, x]) => `${JSON.stringify(k)}: ${JSON.stringify(x)}`).join(',\n')}\n}}\n`);
console.log(`data/thumb2.layout.json: ${Object.keys(out).length} encodings`);
