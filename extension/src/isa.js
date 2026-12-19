// isa.js - what an instruction of the Thumb-2 assembler does, for its page in Inspect:
// the result, the restrictions, the flags, the bits of each encoding and the meaning of
// its fields. The texts are our own; the bits are data/thumb2.layout.json, from Arm's
// BSD-licensed architecture data (tools/thumb2-layout.js). What the instruction is and
// which encodings the assembler chooses between are in asmdoc.js.
'use strict';
const LAYOUT = require('../data/thumb2.layout.json').enc;
const { disassemble } = require('./thumbdis');
const MANUAL = require('../data/armv8m.manual.json');

// ---- flags: {N, Z, C, V} by rule; a flag that is left out is not changed ----
const N = 'bit 31 of the result', Z = '1 if the result is 0';
const V = '1 if the signed result does not fit in 32 bits';
const ADDF = { N, Z, C: 'the carry out of bit 31', V };
const SUBF = { N, Z, C: '1 if there was no borrow: the unsigned subtraction did not go below 0', V };
const LOGF = { N, Z, C: 'not changed by a register or a plain 8-bit value; bit 31 of a modified immediate made by shifting' };
const SHF = { N, Z, C: 'the last bit shifted out; not changed by a shift of 0' };
const by = s => `Set by ${s}, only; the form without s leaves them as they are.`;

const MI = 'A modified immediate is an 8-bit value shifted to any position, or one of the repeated patterns $00XY00XY, $XY00XY00 and $XYXYXYXY.';
const PCSP = r => `In the 32-bit forms ${r} may not be sp or pc.`;
const ANY = r => `${r} may not be sp or pc.`;
const O = {};
// result: lines of Forth-like notation; limits: sentences; flags: [who sets them, the rules]
const op = (mn, result, limits, flags) => { O[mn] = { result, limits: limits || [], flags: flags || null }; };

op('ADD', ['rd := rn + x', 'x: rm, or the immediate value'], ['In the 32-bit forms rd and rm may not be sp or pc, and rn may not be pc. rn = sp has encodings of its own.', MI], [by('adds'), ADDF]);
op('SUB', ['rd := rn - x', 'x: rm, or the immediate value'], ['In the 32-bit forms rd and rm may not be sp or pc, and rn may not be pc. rn = sp has encodings of its own.', MI], [by('subs'), SUBF]);
op('RSB', ['rd := x - rn', 'x: rm, or the immediate value'], [PCSP('rd, rn and rm'), MI], [by('rsbs'), SUBF]);
op('ADC', ['rd := rn + x + C', 'x: rm, or the immediate value', 'C: the carry flag, 0 or 1'], [PCSP('rd, rn and rm'), MI], [by('adcs'), ADDF]);
op('SBC', ['rd := rn - x - NOT(C)', 'x: rm, or the immediate value', 'C: the carry flag; 0 takes one more away'], [PCSP('rd, rn and rm'), MI], [by('sbcs'), SUBF]);
op('MUL', ['rd := low 32 bits of rn × rm'], [PCSP('rd, rn and rm')], [by('muls'), { N, Z }]);
op('MLA', ['rd := low 32 bits of ra + rn × rm'], [ANY('rd, rn, rm and ra')]);
op('MLS', ['rd := low 32 bits of ra - rn × rm'], [ANY('rd, rn, rm and ra')]);
op('SMULL', ['rdhi:rdlo := rn × rm, all 64 bits, signed'], [ANY('rdlo, rdhi, rn and rm'), 'rdlo and rdhi must be different registers.']);
op('UMULL', ['rdhi:rdlo := rn × rm, all 64 bits, unsigned'], [ANY('rdlo, rdhi, rn and rm'), 'rdlo and rdhi must be different registers.']);
op('SDIV', ['rd := rn / rm, signed, rounded towards 0', 'rd := 0 if rm = 0'], [ANY('rd, rn and rm'), 'If CCR.DIV_0_TRP is set, dividing by 0 raises a UsageFault instead.', 'There is no remainder: it is rn - rd × rm, which mls, computes.']);
op('UDIV', ['rd := rn / rm, unsigned, rounded down', 'rd := 0 if rm = 0'], [ANY('rd, rn and rm'), 'If CCR.DIV_0_TRP is set, dividing by 0 raises a UsageFault instead.', 'There is no remainder: it is rn - rd × rm, which mls, computes.']);

const logic = (mn, f) => op(mn, [`rd := ${f}`, 'x: rm, or the immediate value'], [PCSP('rd, rn and rm'), MI], [by(mn.toLowerCase() + 's'), LOGF]);
logic('AND', 'rn AND x'); logic('ORR', 'rn OR x'); logic('EOR', 'rn XOR x'); logic('BIC', 'rn AND NOT x'); logic('ORN', 'rn OR NOT x');
op('MVN', ['rd := NOT x', 'x: rm, or the immediate value'], [PCSP('rd and rm'), MI], [by('mvns'), LOGF]);

op('MOV', ['rd := x', 'x: rm, or the immediate value'], ['Moving a register to pc branches to the address in it; inside an IT block it must be the last instruction.', PCSP('rd'), MI], [by('movs'), LOGF]);
op('MOVW', ['rd := imm16', 'bits 31-16 of rd: 0'], [ANY('rd')]);
op('MOVT', ['bits 31-16 of rd := imm16', 'bits 15-0 of rd: not changed'], [ANY('rd')]);

const shift = (mn, f, count) => op(mn, [`rd := ${f}`, 'n: the count, or the low 8 bits of rs'], [PCSP('rd, rm and rs'), count], [by(mn.toLowerCase() + 's'), SHF]);
shift('LSL', 'rm shifted left n places, 0 shifted in', 'The count is 0 to 31. A register count of 32 or more gives 0.');
shift('LSR', 'rm shifted right n places, 0 shifted in', 'The count is 1 to 32, and 32 is encoded as 0. A register count of 32 or more gives 0.');
shift('ASR', 'rm shifted right n places, bit 31 shifted in', 'The count is 1 to 32, and 32 is encoded as 0. A register count of 32 or more gives 0 or -1, as the sign.');
shift('ROR', 'rm rotated right n places', 'The count is 1 to 31. A register count is taken modulo 32.');

op('CMP', ['flags := those of rn - x', 'x: rm, or the immediate value'], ['rn and rm may not be pc.', MI], ['Always set.', SUBF]);
op('CMN', ['flags := those of rn + x', 'x: rm, or the immediate value'], ['In the 32-bit forms rn may not be pc, and rm may not be sp or pc.', MI], ['Always set.', ADDF]);
op('TST', ['flags := those of rn AND x', 'x: rm, or the immediate value'], [PCSP('rn and rm'), MI], ['Always set.', LOGF]);
op('TEQ', ['flags := those of rn XOR x', 'x: rm, or the immediate value'], [ANY('rn and rm'), MI], ['Always set.', LOGF]);

op('REV', ['rd bits 31-24 := rm bits 7-0', 'rd bits 23-16 := rm bits 15-8', 'rd bits 15-8  := rm bits 23-16', 'rd bits 7-0   := rm bits 31-24'], [PCSP('rd and rm')]);
op('REV16', ['rd bits 31-24 := rm bits 23-16', 'rd bits 23-16 := rm bits 31-24', 'rd bits 15-8  := rm bits 7-0', 'rd bits 7-0   := rm bits 15-8'], [PCSP('rd and rm')]);
op('REVSH', ['rd bits 15-8  := rm bits 7-0', 'rd bits 7-0   := rm bits 15-8', 'rd bits 31-16 := copies of rm bit 7'], [PCSP('rd and rm')]);
op('RBIT', ['rd bit n := rm bit 31-n, for n = 0 to 31'], [ANY('rd and rm')]);
op('CLZ', ['rd := the number of 0 bits above the highest 1 in rm', 'rd := 32 if rm = 0'], [ANY('rd and rm')]);
op('UXTB', ['rd := rm bits 7-0', 'bits 31-8 of rd: 0'], [PCSP('rd and rm')]);
op('UXTH', ['rd := rm bits 15-0', 'bits 31-16 of rd: 0'], [PCSP('rd and rm')]);
op('SXTB', ['rd := rm bits 7-0', 'bits 31-8 of rd: copies of rm bit 7'], [PCSP('rd and rm')]);
op('SXTH', ['rd := rm bits 15-0', 'bits 31-16 of rd: copies of rm bit 15'], [PCSP('rd and rm')]);
op('UBFX', ['rd := width bits of rn, from bit lsb up', 'the bits above them: 0'], [ANY('rd and rn'), 'lsb is 0 to 31, width 1 to 32 - lsb.']);
op('SBFX', ['rd := width bits of rn, from bit lsb up', 'the bits above them: copies of the highest'], [ANY('rd and rn'), 'lsb is 0 to 31, width 1 to 32 - lsb.']);
op('BFI', ['width bits of rd, from bit lsb up := the low width bits of rn', 'the other bits of rd: not changed'], [ANY('rd and rn'), 'lsb is 0 to 31, width 1 to 32 - lsb.']);
op('BFC', ['width bits of rd, from bit lsb up := 0', 'the other bits of rd: not changed'], [ANY('rd'), 'lsb is 0 to 31, width 1 to 32 - lsb.']);

// loads and stores: the size and the alignment it needs
const MODES = ['address: rn + x', '[]!  rn := rn + x first, then the access at rn', '[]+  the access at rn, then rn := rn + x'];
const ALIGN = { 4: 'An address that is not a multiple of 4 is allowed in RAM and flash, unless CCR.UNALIGN_TRP is set, and faults on a peripheral.', 2: 'An address that is not a multiple of 2 is allowed in RAM and flash, unless CCR.UNALIGN_TRP is set, and faults on a peripheral.', 1: null };
const mem = (mn, line, size, rt) => op(mn, [line, 'x: rm, or the immediate value', ...MODES], [rt, 'In the 32-bit register form rm may not be sp or pc.', 'In the []! and []+ forms rn and rt must be different registers.', ...(ALIGN[size] ? [ALIGN[size]] : [])]);
mem('LDR', 'rt := the word at the address', 4, 'Loading pc branches to the address loaded, whose bit 0 must be 1.');
mem('STR', 'the word at the address := rt', 4, 'rt may not be pc.');
mem('LDRB', 'rt := the byte at the address; bits 31-8: 0', 1, 'rt may not be sp or pc.');
mem('STRB', 'the byte at the address := rt bits 7-0', 1, 'rt may not be sp or pc.');
mem('LDRH', 'rt := the halfword at the address; bits 31-16: 0', 2, 'rt may not be sp or pc.');
mem('STRH', 'the halfword at the address := rt bits 15-0', 2, 'rt may not be sp or pc.');
mem('LDRSB', 'rt := the byte at the address; bits 31-8: copies of its bit 7', 1, 'rt may not be sp or pc.');
mem('LDRSH', 'rt := the halfword at the address; bits 31-16: copies of its bit 15', 2, 'rt may not be sp or pc.');
const FOUR = 'The address must be a multiple of 4: any other address raises a UsageFault.';
op('LDRD', ['rt  := the word at the address', 'rt2 := the word at the address + 4', ...MODES], ['rt and rt2 may not be sp or pc, and must be different registers.', 'In the []! and []+ forms rn may not be rt or rt2.', FOUR]);
op('STRD', ['the word at the address     := rt', 'the word at the address + 4 := rt2', ...MODES], ['rt and rt2 may not be sp or pc, and rn may not be pc.', 'In the []! and []+ forms rn may not be rt or rt2.', FOUR]);
const LIST = 'The lowest-numbered register is at the lowest address, whatever the order in the list.';
const TWO = 'The 32-bit form needs at least two registers.';
op('LDM', ['each register in the list := the next word, from rn up', 'ldm!,  rn := rn + 4 × the number of registers'], [LIST, TWO, 'With ! rn may not be in the list. sp may not be in the list, nor lr and pc together.', 'Loading pc branches to the address loaded.', FOUR]);
op('STM', ['the next word, from rn up := each register in the list', 'stm!,  rn := rn + 4 × the number of registers'], [LIST, TWO, 'With ! rn may not be in the list in the 32-bit form. sp and pc may not be in the list.', FOUR]);
op('LDMDB', ['rn := rn - 4 × the number of registers', 'each register in the list := the next word, from rn up'], [LIST, 'At least two registers; rn may not be in the list. sp may not be in the list, nor lr and pc together.', FOUR]);
op('STMDB', ['rn := rn - 4 × the number of registers', 'the next word, from rn up := each register in the list'], [LIST, 'At least two registers; rn may not be in the list. sp and pc may not be in the list.', FOUR]);
op('PUSH', ['sp := sp - 4 × the number of registers', 'the next word, from sp up := each register in the list'], [LIST, 'sp and pc may not be in the list.']);
op('POP', ['each register in the list := the next word, from sp up', 'sp := sp + 4 × the number of registers'], [LIST, 'sp may not be in the list, nor lr and pc together.', 'Popping pc branches to the address popped, whose bit 0 must be 1.']);

const LASTIT = 'Inside an IT block it must be the last instruction.';
op('B', ['pc := the destination'], [LASTIT, 'The offset counts from the address of the instruction + 4.']);
op('B<c>', ['pc := the destination, if cond holds'], ['Not allowed inside an IT block.', 'The offset counts from the address of the instruction + 4.']);
op('BL', ['lr := the address of the next instruction, with bit 0 set', 'pc := the destination'], [LASTIT, 'Reaches ±16 MB. The offset counts from the address of the instruction + 4.']);
op('BX', ['pc := rm, with bit 0 cleared'], ['rm may not be sp or pc.', 'Bit 0 of rm must be 1, which keeps the processor in Thumb state; 0 raises a UsageFault.', LASTIT]);
op('BLX', ['lr := the address of the next instruction, with bit 0 set', 'pc := rm, with bit 0 cleared'], ['rm may not be sp or pc.', 'Bit 0 of rm must be 1, which keeps the processor in Thumb state; 0 raises a UsageFault.', LASTIT]);
op('IT', ['the next 1 to 4 instructions: each executed only if its condition holds', 't: cond holds    e: cond does not hold'], ['An IT block may not hold another IT, a conditional branch or cpsie, and cpsid,.', 'A branch may only be the last instruction in the block.', 'The condition al allows t only.']);

op('NOP', ['nothing'], ['It is not a delay: the processor may take no time over it.']);
op('YIELD', ['nothing on the RP2350'], []);
op('WFE', ['if the event register is 1: event register := 0, and go on', 'otherwise sleep until an event, an interrupt or a debug request'], ['Sleep may end without an event, so the condition waited for must be tested again.']);
op('WFI', ['sleep until an interrupt or a debug request'], ['An interrupt that PRIMASK holds back still ends the sleep.', 'Sleep may end without an interrupt, so the condition waited for must be tested again.']);
op('SEV', ['event register := 1, on every core'], []);
op('CPS', ['cpsie,  PRIMASK := 0: interrupts enabled', 'cpsid,  PRIMASK := 1: interrupts disabled'], ['Not allowed inside an IT block.', 'Does nothing in unprivileged mode.', 'NMI and HardFault are not held back.']);
op('BKPT', ['stops the processor, if a debugger is connected'], ['Without a debugger it raises a DebugMonitor exception if that is enabled, otherwise a HardFault.', 'The processor does not use n; a debugger may read it. It is executed in an IT block whatever the condition.']);
op('SVC', ['raises the SVCall exception'], ['The processor does not use n; the exception handler may read it from the instruction.']);
op('DSB', ['waits until every memory access before it has completed'], ['No instruction after it is executed until then.']);
op('DMB', ['every memory access before it is seen before any after it'], ['It orders memory accesses only, and does not wait for them to complete.']);
op('ISB', ['the instructions after it are fetched again'], ['Needed after a change to a system register, such as CONTROL, that the next instructions depend on.']);
op('MRS', ['rd := the special register'], [ANY('rd'), 'In unprivileged mode most special registers read as 0.']);
op('MSR', ['the special register := rn'], [ANY('rn'), 'In unprivileged mode a write to most special registers is ignored.'], ['Changed only by a write to apsr.', {}]);

// ---- the fields of an encoding ----
const SHIFTED = 'the shift applied to rm, by imm3:imm2 places; always 0 here, no shift';
const IMM = new Set(['i', 'imm2', 'imm3', 'imm4', 'imm5', 'imm6', 'imm7', 'imm8', 'imm10', 'imm11', 'imm12', 'J1', 'J2', 'widthm1', 'msb']);
// The colour of a field (media/palette.css --m-field-n)
function tone(n) {
  if (/^(Rd|Rt|Rdn|Rdm|RdLo|D|DN)$/.test(n)) return 1;
  if (/^(Rn|N)$/.test(n)) return 2;
  if (/^(Rm|Rs)$/.test(n)) return 3;
  if (IMM.has(n)) return 4;
  if (/^(S|P|U|W|im|M)$/.test(n)) return 5;
  if (/^(Ra|Rt2|RdHi|register_list|SYSm|cond|firstcond|option)$/.test(n)) return 6;
  return 7;
}
// rows of a field table: [names, text]. A value held in several fields is one row.
function describe(mn, group, enc, fields) {
  const has = n => fields.some(f => f[0] === n), low = enc[2] === 16 ? ', r0-r7' : '';
  const load = group === 'Load and store', br = group === 'Branch', multi = has('register_list');
  const rows = [], add = (names, t) => { const l = names.filter(has); if (l.length) rows.push([l, t]); };
  const shiftImm = group === 'Shift' && has('imm3') && !has('i');
  if (br && has('S')) {
    add(['cond'], 'the condition, from eq = 0 to le = 13');
    add(['S', 'imm10', 'imm6', 'J1', 'J2', 'imm11'], has('imm10') ? 'together the offset to the destination, in halfwords; bits 23 and 22 of the byte offset are NOT(J1 XOR S) and NOT(J2 XOR S)' : 'together the offset to the destination, in halfwords: S:J2:J1:imm6:imm11');
    return rows;
  }
  if (multi) {
    add(['W'], '1: rn is changed to the end address, as with !');
    add(['Rn'], 'the register that holds the address' + low);
    add(['P'], 'pc is in the list'); add(['M'], 'lr is in the list');
    add(['register_list'], enc[2] === 16 ? 'one bit for each of r0-r7, r0 at bit 0' : 'one bit for each of r0-r12, r0 at bit 0');
    return rows;
  }
  add(['S'], '1 for the s form, which sets the flags; 0 for the other');
  add(['im'], '0 for cpsie, 1 for cpsid,');
  add(['firstcond'], 'the condition, from eq = 0 to al = 14'); add(['mask'], 'the number of instructions, and t or e for each after the first');
  add(['DN', 'Rdn'], (has('DN') ? 'DN:Rdn, ' : '') + 'the destination and the first operand' + (has('DN') ? '' : low));
  add(['Rdm'], group === 'Shift' ? 'the destination and the value shifted' + low : 'the destination and the second operand' + low);
  add(['RdLo'], 'the register for the low 32 bits'); add(['RdHi'], 'the register for the high 32 bits');
  add(['D', 'Rd'], (has('D') ? 'D:Rd, ' : '') + 'the destination' + (has('D') ? '' : low));
  add(['Rt'], (/^(STR|PUSH)/.test(mn) ? 'the register stored' : 'the register loaded') + low);
  add(['Rt2'], mn === 'STRD' ? 'the second register stored' : 'the second register loaded');
  add(['N', 'Rn'], (has('N') ? 'N:Rn, ' : '') + (load ? 'the base register, which holds the address' : group === 'Bit field and byte' ? 'the register the bits come from' : mn === 'MSR' ? 'the register whose value is written' : group === 'Compare' ? 'the first operand' : 'the first operand') + (has('N') ? '' : low));
  add(['Rm'], (load ? 'the offset register' : br ? 'the register that holds the address' : group === 'Shift' ? 'the value shifted' : group === 'Move' || mn === 'MVN' || group === 'Bit field and byte' ? 'the source' : 'the second operand') + (br || fields.some(f => f[0] === 'Rm' && f[2] === 4) ? '' : low) + (fields.filter(f => f[0] === 'Rm').length === 2 ? '; the same register in both places' : ''));
  add(['Rs'], 'the register that holds the count' + low); add(['Ra'], mn === 'MLS' ? 'the register subtracted from' : 'the register added');
  add(['P', 'U', 'W'], 'P 1: the access at rn + x, 0: at rn ([]+). U 1: x added, 0: subtracted. W 1: rn is changed');
  if (has('widthm1')) { add(['imm3', 'imm2'], 'imm3:imm2, lsb'); add(['widthm1'], 'width - 1'); } else if (has('msb')) { add(['imm3', 'imm2'], 'imm3:imm2, lsb'); add(['msb'], 'lsb + width - 1'); } else if (shiftImm) add(['imm3', 'imm2'], 'imm3:imm2, the count');
  else if (has('type')) add(['imm3', 'imm2', 'type'], SHIFTED);
  else if (has('imm4')) add(['imm4', 'i', 'imm3', 'imm8'], 'imm4:i:imm3:imm8, the 16-bit value');
  else if (has('i')) add(['i', 'imm3', 'imm8'], /T4$/.test(enc[1]) ? 'i:imm3:imm8, the value, 0-4095' : 'i:imm3:imm8, the modified immediate');
  else if (has('imm2')) add(['imm2'], 'shifts rm left 0-3 places; always 0 here');
  else {
    const unit = /^(LDRD|STRD)$/.test(mn) ? 4 : /SP (plus|minus)/.test(enc[1]) ? 4 : load && enc[2] === 16 ? (has('imm8') ? 4 : /B$/.test(mn) ? 1 : /H$/.test(mn) ? 2 : 4) : 1;
    add(['imm3', 'imm5', 'imm7', 'imm8', 'imm12'], group === 'Shift' ? 'the count' : group === 'System' ? 'n, 0-255' : (load ? 'the offset' : 'the value') + (unit > 1 ? ` divided by ${unit}` : ''));
  }
  add(['rotate'], 'rotates rm right by 0, 8, 16 or 24 places first; always 0 here');
  add(['SYSm'], 'the number of the special register: primask is 16'); add(['option'], 'the extent of the barrier: always 15 here, the full system');
  return rows;
}

// Where field f is, as the Arm manual numbers the bits: "8:6", or "hw2 11:8" in a 32-bit encoding
const where = (f, wide) => { const hi = 15 - f[1] % 16, lo = hi - f[2] + 1; return (wide ? `hw${f[1] < 16 ? 1 : 2} ` : '') + (hi === lo ? hi : `${hi}:${lo}`); };

// the example as Arm writes it; a branch's destination is relative: the instruction's own address is .
function compiled(mn, code) {
  if (['B', 'B<c>', 'BL'].includes(mn)) return { B: 'b.w', 'B<c>': 'beq.w', BL: 'bl' }[mn] + ' .+104';
  const b = Buffer.alloc(code.split(' ').length * 2);
  code.split(' ').forEach((h, i) => b.writeUInt16LE(parseInt(h, 16), i * 2));
  return disassemble(b, 0x20000000)[0].text;
}

// the colour of a row and of each field in it: the fields of one value have one colour
const rowTone = names => (names.includes('imm11') ? 4 : tone(names[0]));

const cache = new Map();
// v: an instruction from asmdoc.js -> { result, limits, flags, layout: one per v.enc, pages }
function page(v) {
  if (cache.has(v.mn)) return cache.get(v.mn);
  const layout = v.enc.map(e => {
    const [bits, fields, src, code] = LAYOUT[`${v.mn}|${e[1]}`];
    const rows = describe(v.mn, v.group, e, fields);
    const colour = n => { const r = rows.find(x => x[0].includes(n)); return r ? rowTone(r[0]) : tone(n); };
    return { bits, src, code, text: compiled(v.mn, code), fields: fields.map(([n, at, w]) => [n, at, w, colour(n)]),
      rows: rows.map(([names, text]) => [names.join(' '), names.flatMap(n => fields.filter(f => f[0] === n).map(f => where(f, e[2] === 32))).join(', '), text, rowTone(names)]) };
  });
  const r = { ...O[v.mn], layout, pages: v.ref.map(t => [t, MANUAL.pages[t] || null]) };
  cache.set(v.mn, r);
  return r;
}

module.exports = { page, O, LAYOUT, MANUAL };
