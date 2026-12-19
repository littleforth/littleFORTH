// asmdoc.js - what each word of the Thumb-2 assembler (lib/thumb2/asm.fth) is, for the
// Words view and Inspect: the instruction set (a word that assembles one instruction),
// the assembler operations (its own language: structure, registers, conditions, CODE),
// and the internals (how it is built). The design: the mockups' "Inspect: assembler
// words (17 Dec)" page.
//
// The instruction texts are our own words. `ref` names the sections of the Armv8-M
// Architecture Reference Manual (Arm DDI 0553) that describe the instruction; `enc`
// lists the encodings the assembler chooses between, shortest first, and when, as
// asm.fth chooses them: [assembles, Arm encoding, bits, used when].
'use strict';

const LO = 'r0-r7';
const IT16 = 'inside an IT block only (outside one the 16-bit form would set the flags)';
const S16 = 'outside an IT block only (the 16-bit form sets the flags)';

// ---- the instruction set: mnemonic -> {group, words, text, ref, enc, use} ----
const I = {};
const ins = (group, mn, words, text, ref, enc, use) => { I[mn] = { group, mn, words, text, ref, enc, use: use || [] }; };

// Arithmetic
ins('Arithmetic', 'ADD', ['add,', 'adds,'], 'Adds a register or an immediate value to a register: rd := rn + x. A negative immediate is assembled as SUB.',
  ['ADD (immediate)', 'ADD (register)', 'ADD (SP plus immediate)'],
  [['adds rd, rn, rm', 'ADD (register) T1', 16, `adds, with rd, rn, rm all ${LO}; add, ${IT16}`],
   ['add rdn, rm', 'ADD (register) T2', 16, 'add, with rd = rn; any registers; the flags are not changed'],
   ['add.w rd, rn, rm', 'ADD (register) T3', 32, 'any other register form'],
   ['add sp, sp, #imm', 'ADD (SP plus immediate) T2', 16, 'rd = rn = sp; imm a multiple of 4 below 512'],
   ['add rd, sp, #imm', 'ADD (SP plus immediate) T1', 16, `add, with rn = sp, rd ${LO}; imm a multiple of 4 below 1024`],
   ['adds rdn, #imm8', 'ADD (immediate) T2', 16, `adds, with rd = rn, ${LO}, imm below 256`],
   ['adds rd, rn, #imm3', 'ADD (immediate) T1', 16, `adds, with rd, rn ${LO}, imm below 8`],
   ['add.w rd, rn, #const', 'ADD (immediate) T3', 32, 'imm a modified immediate (an 8-bit value, shifted or repeated)'],
   ['addw rd, rn, #imm12', 'ADD (immediate) T4', 32, 'add, with imm below 4096']],
  [['tos tos 1 add,', 'add.w r6, r6, #1'], ['r0 r0 r1 add,', 'add r0, r1'], ['sp sp 16 add,', 'add sp, sp, #16'], ['r2 r3 -4 add,', 'sub.w r2, r3, #4']]);
ins('Arithmetic', 'SUB', ['sub,', 'subs,'], 'Subtracts a register or an immediate value from a register: rd := rn - x. A negative immediate is assembled as ADD.',
  ['SUB (immediate)', 'SUB (register)', 'SUB (SP minus immediate)'],
  [['subs rd, rn, rm', 'SUB (register) T1', 16, `subs, with rd, rn, rm all ${LO}; sub, ${IT16}`],
   ['sub.w rd, rn, rm', 'SUB (register) T2', 32, 'any other register form'],
   ['sub sp, sp, #imm', 'SUB (SP minus immediate) T1', 16, 'rd = rn = sp; imm a multiple of 4 below 512'],
   ['subs rdn, #imm8', 'SUB (immediate) T2', 16, `subs, with rd = rn, ${LO}, imm below 256`],
   ['subs rd, rn, #imm3', 'SUB (immediate) T1', 16, `subs, with rd, rn ${LO}, imm below 8`],
   ['sub.w rd, rn, #const', 'SUB (immediate) T3', 32, 'imm a modified immediate'],
   ['subw rd, rn, #imm12', 'SUB (immediate) T4', 32, 'sub, with imm below 4096']],
  [['sp sp 8 sub,', 'sub sp, sp, #8'], ['r0 r0 1 subs,', 'subs r0, #1']]);
ins('Arithmetic', 'RSB', ['rsb,', 'rsbs,'], 'Reverse subtract: rd := x - rn. With x = 0 it negates rn.',
  ['RSB (immediate)', 'RSB (register)'],
  [['rsbs rd, rn, #0', 'RSB (immediate) T1', 16, `x = 0, rd and rn ${LO}, flags as for the 16-bit forms`],
   ['rsb.w rd, rn, #const', 'RSB (immediate) T2', 32, 'x a modified immediate'],
   ['rsb.w rd, rn, rm', 'RSB (register) T1', 32, 'x a register']],
  [['r0 r1 0 rsbs,', 'rsbs r0, r1, #0']]);
ins('Arithmetic', 'ADC', ['adc,', 'adcs,'], 'Add with carry: rd := rn + x + C. Used for arithmetic wider than 32 bits.', ['ADC (immediate)', 'ADC (register)'],
  [['adcs rdn, rm', 'ADC (register) T1', 16, `rd = rn, all ${LO}; adcs, ${S16}`], ['adc.w rd, rn, rm', 'ADC (register) T2', 32, 'any other register form'], ['adc.w rd, rn, #const', 'ADC (immediate) T1', 32, 'x a modified immediate']]);
ins('Arithmetic', 'SBC', ['sbc,', 'sbcs,'], 'Subtract with carry: rd := rn - x - NOT(C). Used for arithmetic wider than 32 bits.', ['SBC (immediate)', 'SBC (register)'],
  [['sbcs rdn, rm', 'SBC (register) T1', 16, `rd = rn, all ${LO}; sbcs, ${S16}`], ['sbc.w rd, rn, rm', 'SBC (register) T2', 32, 'any other register form'], ['sbc.w rd, rn, #const', 'SBC (immediate) T1', 32, 'x a modified immediate']]);
ins('Arithmetic', 'MUL', ['mul,', 'muls,'], 'Multiplies two registers and keeps the low 32 bits: rd := rn × rm.', ['MUL'],
  [['muls rdm, rn, rdm', 'MUL T1', 16, `muls, only: rd = rm, all ${LO}, outside an IT block`], ['mul rd, rn, rm', 'MUL T2', 32, 'mul,']],
  [['tos tos r0 mul,', 'mul r6, r6, r0']]);
ins('Arithmetic', 'MLA', ['mla,'], 'Multiply and add: rd := ra + rn × rm.', ['MLA'], [['mla rd, rn, rm, ra', 'MLA T1', 32, 'always']]);
ins('Arithmetic', 'MLS', ['mls,'], 'Multiply and subtract: rd := ra - rn × rm.', ['MLS'], [['mls rd, rn, rm, ra', 'MLS T1', 32, 'always']]);
ins('Arithmetic', 'SMULL', ['smull,'], 'Signed 32 × 32 multiply with a 64-bit result in two registers (lo, hi).', ['SMULL'], [['smull rdlo, rdhi, rn, rm', 'SMULL T1', 32, 'always']]);
ins('Arithmetic', 'UMULL', ['umull,'], 'Unsigned 32 × 32 multiply with a 64-bit result in two registers (lo, hi).', ['UMULL'], [['umull rdlo, rdhi, rn, rm', 'UMULL T1', 32, 'always']]);
ins('Arithmetic', 'SDIV', ['sdiv,'], 'Signed divide: rd := rn / rm, rounded towards zero. Dividing by zero gives 0 unless the divide-by-zero trap is enabled.', ['SDIV'], [['sdiv rd, rn, rm', 'SDIV T1', 32, 'always']]);
ins('Arithmetic', 'UDIV', ['udiv,'], 'Unsigned divide: rd := rn / rm, rounded towards zero.', ['UDIV'], [['udiv rd, rn, rm', 'UDIV T1', 32, 'always']]);

// Logic
const dp = (mn, words, text) => ins('Logic', mn, words, text, [`${mn} (immediate)`, `${mn} (register)`],
  [[`${mn.toLowerCase()}s rdn, rm`, `${mn} (register) T1`, 16, `rd = rn, all ${LO}; the s form ${S16}`],
   [`${mn.toLowerCase()}.w rd, rn, rm`, `${mn} (register) T2`, 32, 'any other register form'],
   [`${mn.toLowerCase()} rd, rn, #const`, `${mn} (immediate) T1`, 32, 'x a modified immediate']]);
dp('AND', ['and,', 'ands,'], 'Bitwise AND: rd := rn AND x.');
dp('ORR', ['orr,', 'orrs,'], 'Bitwise OR: rd := rn OR x.');
dp('EOR', ['eor,', 'eors,'], 'Bitwise exclusive OR: rd := rn XOR x.');
dp('BIC', ['bic,', 'bics,'], 'Bit clear: rd := rn AND NOT x. Clears the bits that are set in x.');
ins('Logic', 'ORN', ['orn,', 'orns,'], 'OR NOT: rd := rn OR NOT x. There is no 16-bit form.', ['ORN (immediate)', 'ORN (register)'],
  [['orn rd, rn, rm', 'ORN (register) T1', 32, 'x a register'], ['orn rd, rn, #const', 'ORN (immediate) T1', 32, 'x a modified immediate']]);
ins('Logic', 'MVN', ['mvn,', 'mvns,'], 'Move NOT: rd := NOT x.', ['MVN (immediate)', 'MVN (register)'],
  [['mvns rd, rm', 'MVN (register) T1', 16, `rd, rm ${LO}; mvns, ${S16}`], ['mvn.w rd, rm', 'MVN (register) T2', 32, 'any other register form'], ['mvn rd, #const', 'MVN (immediate) T1', 32, 'x a modified immediate']]);

// Move
ins('Move', 'MOV', ['mov,', 'movs,'], 'Copies a register or an immediate value into rd. For any 32-bit value see mov32,.',
  ['MOV (register)', 'MOV (immediate)'],
  [['mov rd, rm', 'MOV (register) T1', 16, 'mov, with a register; any registers'],
   ['movs rd, rm', 'MOV (register) T2', 16, `movs, with rd, rm ${LO}`],
   ['movs rd, #imm8', 'MOV (immediate) T1', 16, `rd ${LO}, imm below 256; movs, outside an IT block, mov, inside one`],
   ['mov.w rd, #const', 'MOV (immediate) T2', 32, 'imm a modified immediate'],
   ['movw rd, #imm16', 'MOV (immediate) T3', 32, 'mov, with imm below 65536']],
  [['r0 tos mov,', 'mov r0, r6'], ['r0 $FF00 mov,', 'mov.w r0, #$FF00'], ['r0 1000 mov,', 'movw r0, #1000']]);
ins('Move', 'MOVW', ['movw,'], 'Writes a 16-bit value into the low half of rd and clears the high half.', ['MOV (immediate)'], [['movw rd, #imm16', 'MOV (immediate) T3', 32, 'always']]);
ins('Move', 'MOVT', ['movt,'], 'Writes a 16-bit value into the high half of rd, leaving the low half. After movw, it completes a 32-bit value.', ['MOVT'], [['movt rd, #imm16', 'MOVT T1', 32, 'always']]);

// Shift
const sh = (mn, text, imm16) => ins('Shift', mn, [mn.toLowerCase() + ',', mn.toLowerCase() + 's,'], text, [`${mn} (immediate)`, `${mn} (register)`],
  [...(imm16 ? [[`${mn.toLowerCase()}s rd, rm, #n`, `${mn} (immediate) T2`, 16, `rd, rm ${LO}; the s form ${S16}`]] : []),
   [`${mn.toLowerCase()}.w rd, rm, #n`, `${mn} (immediate) T3`, 32, 'any other shift by a count'],
   [`${mn.toLowerCase()}s rdn, rm`, `${mn} (register) T1`, 16, `rd = rm, all ${LO}; the s form ${S16}`],
   [`${mn.toLowerCase()}.w rd, rm, rs`, `${mn} (register) T2`, 32, 'any other shift by a register']]);
sh('LSL', 'Logical shift left: rd := rm << x, x a count 0-31 or a register.', true);
sh('LSR', 'Logical shift right: rd := rm >> x, zeros shifted in. A count of 32 gives 0.', true);
sh('ASR', 'Arithmetic shift right: rd := rm >> x, copies of the sign bit shifted in.', true);
sh('ROR', 'Rotate right: the bits shifted out at the bottom come in at the top.', false);

// Compare
ins('Compare', 'CMP', ['cmp,'], 'Compares rn with x: sets N, Z, C and V from rn - x and discards the result. A negative immediate is assembled as CMN.', ['CMP (immediate)', 'CMP (register)'],
  [['cmp rn, rm', 'CMP (register) T1', 16, `rn, rm ${LO}`], ['cmp rn, rm', 'CMP (register) T2', 16, 'any other registers'], ['cmp rn, #imm8', 'CMP (immediate) T1', 16, `rn ${LO}, imm below 256`], ['cmp.w rn, #const', 'CMP (immediate) T2', 32, 'imm a modified immediate']],
  [['tos 0 cmp,', 'cmp r6, #0']]);
const cmpl = (mn, text, n16) => ins('Compare', mn, [mn.toLowerCase() + ','], text, [`${mn} (immediate)`, `${mn} (register)`],
  [...(n16 ? [[`${mn.toLowerCase()} rn, rm`, `${mn} (register) T1`, 16, `rn, rm ${LO}`]] : []), [`${mn.toLowerCase()}.w rn, rm`, `${mn} (register) ${n16 ? 'T2' : 'T1'}`, 32, n16 ? 'any other registers' : 'x a register'], [`${mn.toLowerCase()} rn, #const`, `${mn} (immediate) T1`, 32, 'x a modified immediate']]);
cmpl('CMN', 'Compare negative: sets the flags from rn + x.', true);
cmpl('TST', 'Test: sets N and Z from rn AND x. Used to test bits.', true);
cmpl('TEQ', 'Test equivalence: sets N and Z from rn XOR x.', false);

// Bit field and byte
const two = (mn, text, n16) => ins('Bit field and byte', mn, [mn.toLowerCase() + ','], text, [mn],
  [...(n16 ? [[`${mn.toLowerCase()} rd, rm`, `${mn} T1`, 16, `rd, rm ${LO}`]] : []), [`${mn.toLowerCase()}.w rd, rm`, `${mn} ${n16 ? 'T2' : 'T1'}`, 32, n16 ? 'any other registers' : 'always']]);
two('REV', 'Reverses the byte order of a word: big-endian to little-endian and back.', true);
two('REV16', 'Reverses the byte order of each halfword.', true);
two('REVSH', 'Reverses the byte order of the low halfword and sign-extends it.', true);
two('RBIT', 'Reverses the bit order of a word.', false);
two('CLZ', 'Counts the leading zero bits: 32 for 0.', false);
two('UXTB', 'Zero-extends the low byte: rd := rm AND $FF.', true);
two('UXTH', 'Zero-extends the low halfword: rd := rm AND $FFFF.', true);
two('SXTB', 'Sign-extends the low byte.', true);
two('SXTH', 'Sign-extends the low halfword.', true);
const bf = (mn, w, text) => ins('Bit field and byte', mn, [w], text, [mn], [[`${mn.toLowerCase()} rd, rn, #lsb, #width`, `${mn} T1`, 32, 'always']]);
bf('UBFX', 'ubfx,', 'Extracts a bit field, zero-extended: rd := (rn >> lsb) with width bits kept.');
bf('SBFX', 'sbfx,', 'Extracts a bit field, sign-extended.');
bf('BFI', 'bfi,', 'Inserts the low width bits of rn into rd at lsb; the other bits of rd are kept.');
ins('Bit field and byte', 'BFC', ['bfc,'], 'Clears width bits of rd from lsb.', ['BFC'], [['bfc rd, #lsb, #width', 'BFC T1', 32, 'always']]);

// Load and store
const mem = (mn, w, text, scale, sp) => ins('Load and store', mn, [w], text, [`${mn} (immediate)`, `${mn} (register)`],
  [[`${mn.toLowerCase()} rt, [rn, rm]`, `${mn} (register) T1`, 16, `rt, rn, rm ${LO}`],
   [`${mn.toLowerCase()}.w rt, [rn, rm]`, `${mn} (register) T2`, 32, 'any other register offset'],
   ...(scale ? [[`${mn.toLowerCase()} rt, [rn, #imm]`, `${mn} (immediate) T1`, 16, `rt, rn ${LO}; offset a multiple of ${scale} below ${32 * scale}`]] : []),
   ...(sp ? [[`${mn.toLowerCase()} rt, [sp, #imm]`, `${mn} (immediate) T2`, 16, `rn = sp, rt ${LO}; offset a multiple of 4 below 1024`]] : []),
   [`${mn.toLowerCase()}.w rt, [rn, #imm12]`, `${mn} (immediate) ${scale ? (sp ? 'T3' : 'T2') : 'T1'}`, 32, 'offset 0-4095'],
   [`${mn.toLowerCase()} rt, [rn, #-imm8]`, `${mn} (immediate) ${scale ? (sp ? 'T4' : 'T3') : 'T2'}`, 32, 'offset -255 to -1; and the []! (pre-indexed) and []+ (post-indexed) forms']],
  [[`r0 tos 0 ${w}`, `${mn.toLowerCase()} r0, [r6, #0]`]]);
mem('LDR', 'ldr,', 'Loads a word from memory: rt := [rn + x].', 4, true);
mem('STR', 'str,', 'Stores a word to memory: [rn + x] := rt.', 4, true);
mem('LDRB', 'ldrb,', 'Loads a byte, zero-extended.', 1, false);
mem('STRB', 'strb,', 'Stores the low byte of rt.', 1, false);
mem('LDRH', 'ldrh,', 'Loads a halfword, zero-extended.', 2, false);
mem('STRH', 'strh,', 'Stores the low halfword of rt.', 2, false);
mem('LDRSB', 'ldrsb,', 'Loads a byte, sign-extended.', 0, false);
mem('LDRSH', 'ldrsh,', 'Loads a halfword, sign-extended.', 0, false);
ins('Load and store', 'LDRD', ['ldrd,'], 'Loads two words into two registers: rt := [rn + x], rt2 := [rn + x + 4]. x a multiple of 4, -1020 to 1020.', ['LDRD (immediate)'], [['ldrd rt, rt2, [rn, #imm]', 'LDRD (immediate) T1', 32, 'always; also the []! and []+ forms']]);
ins('Load and store', 'STRD', ['strd,'], 'Stores two registers to two words.', ['STRD (immediate)'], [['strd rt, rt2, [rn, #imm]', 'STRD (immediate) T1', 32, 'always; also the []! and []+ forms']]);
ins('Load and store', 'LDM', ['ldm,', 'ldm!,'], 'Loads several registers from successive words from rn upwards. The ! form writes the end address back to rn. The registers are a list: { r0 r1 r2 }.', ['LDM, LDMIA, LDMFD'],
  [['ldm rn!, {list}', 'LDM T1', 16, `ldm!, with rn and the list in ${LO}, rn not in the list`], ['ldm.w rn{!}, {list}', 'LDM T2', 32, 'any other']], [['r0 { r1 r2 } ldm!,', 'ldm r0!, {r1, r2}']]);
ins('Load and store', 'STM', ['stm,', 'stm!,'], 'Stores several registers to successive words from rn upwards. The ! form writes the end address back to rn.', ['STM, STMIA, STMEA'],
  [['stm rn!, {list}', 'STM T1', 16, `stm!, with rn and the list in ${LO}`], ['stm.w rn{!}, {list}', 'STM T2', 32, 'any other']]);
ins('Load and store', 'LDMDB', ['ldmdb!,'], 'Loads several registers from the words below rn, and writes the lowest address back to rn.', ['LDMDB, LDMEA'], [['ldmdb rn!, {list}', 'LDMDB T1', 32, 'always']]);
ins('Load and store', 'STMDB', ['stmdb!,'], 'Stores several registers to the words below rn, and writes the lowest address back to rn.', ['STMDB, STMFD'], [['stmdb rn!, {list}', 'STMDB T1', 32, 'always']]);
ins('Load and store', 'PUSH', ['push,'], 'Pushes registers onto the machine stack (sp): { r4 r5 lr } push,.', ['PUSH (multiple registers)', 'PUSH (single register)'],
  [['push {list}', 'PUSH T2', 16, `the list in ${LO} and lr`], ['str.w rt, [sp, #-4]!', 'PUSH T4 (STR)', 32, 'one other register'], ['push.w {list}', 'PUSH T1 (STMDB)', 32, 'any other list']],
  [['{ r4 lr } push,', 'push {r4, lr}']]);
ins('Load and store', 'POP', ['pop,'], 'Pops registers from the machine stack (sp). Popping pc returns.', ['POP (multiple registers)', 'POP (single register)'],
  [['pop {list}', 'POP T3', 16, `the list in ${LO} and pc`], ['ldr.w rt, [sp], #4', 'POP T4 (LDR)', 32, 'one other register'], ['pop.w {list}', 'POP T2 (LDM)', 32, 'any other list']],
  [['{ r4 pc } pop,', 'pop {r4, pc}']]);

// Branch
ins('Branch', 'B', ['b,'], 'Branches to an address. The assembler always uses the 32-bit form, which reaches ±16 MB.', ['B'], [['b.w label', 'B T4', 32, 'always']]);
ins('Branch', 'B<c>', ['bc,'], 'Branches to an address if the condition holds: dest cond bc,. Reaches ±1 MB.', ['B'], [['b<c>.w label', 'B T3', 32, 'always']], [['HERE ... eq bc,', 'beq.w <dest>']]);
ins('Branch', 'BL', ['bl,'], 'Calls a subroutine: branches and puts the return address in lr. \' WORD bl, calls a Forth word.', ['BL'], [['bl label', 'BL T1', 32, 'always']], [["' DUP bl,", 'bl <DUP>']]);
ins('Branch', 'BX', ['bx,'], 'Branches to the address in a register. bx lr returns from a subroutine (ret,).', ['BX, BXNS'], [['bx rm', 'BX T1', 16, 'always']]);
ins('Branch', 'BLX', ['blx,'], 'Calls the subroutine whose address is in a register.', ['BLX, BLXNS'], [['blx rm', 'BLX (register) T1', 16, 'always']]);
ins('Branch', 'IT', ['it,', 'itt,', 'ite,', 'ittt,', 'itte,', 'itet,', 'itee,'], 'If-Then: makes the next one to four instructions conditional. Each t runs the instruction if cond holds, each e if it does not: eq ite, runs the first if equal, the second if not. Inside the block the 16-bit forms do not set the flags.', ['IT'], [['it<x> cond', 'IT T1', 16, 'always']], [['eq ite,  r0 1 mov,  r0 0 mov,', 'ite eq; moveq r0, #1; movne r0, #0']]);

// System
const sys = (mn, w, text, bits) => ins('System', mn, [w], text, [mn], [[w.replace(/,$/, ''), `${mn} T1`, bits || 16, 'always']]);
sys('NOP', 'nop,', 'Does nothing.');
sys('YIELD', 'yield,', 'A hint that the code is waiting; does nothing on a single core.');
sys('WFE', 'wfe,', 'Waits for an event: the core sleeps until an event or interrupt.');
sys('WFI', 'wfi,', 'Waits for an interrupt: the core sleeps until one arrives.');
sys('SEV', 'sev,', 'Sends an event, waking a core waiting in WFE.');
ins('System', 'CPS', ['cpsie,', 'cpsid,'], 'Changes PRIMASK: cpsie, enables interrupts, cpsid, disables them.', ['CPS'], [['cpsie i / cpsid i', 'CPS T1', 16, 'always']]);
sys('BKPT', 'bkpt,', 'Breakpoint: stops the core for the debugger. n bkpt, puts n (0-255) in the instruction.');
sys('SVC', 'svc,', 'Supervisor call: raises the SVCall exception. n svc,.');
sys('DSB', 'dsb,', 'Data synchronisation barrier: waits until all memory accesses before it have completed.', 32);
sys('DMB', 'dmb,', 'Data memory barrier: memory accesses before it are seen before those after it.', 32);
sys('ISB', 'isb,', 'Instruction synchronisation barrier: refetches the instructions after it.', 32);
ins('System', 'MRS', ['mrs,'], 'Reads a special register into rd: rd primask mrs,.', ['MRS'], [['mrs rd, spec', 'MRS T1', 32, 'always']]);
ins('System', 'MSR', ['msr,'], 'Writes rn to a special register: primask rn msr,.', ['MSR (register)'], [['msr spec, rn', 'MSR T1', 32, 'always']]);

// ---- the assembler operations: word -> {group, text, produces} ----
const O = {};
const op = (group, words, text, produces) => { for (const w of words) O[w] = { group, text: typeof text === 'function' ? text(w) : text, produces: produces || null }; };
const REGS = { r0: 0, r1: 1, r2: 2, r3: 3, r4: 4, r5: 5, r6: 6, r7: 7, r8: 8, r9: 9, r10: 10, r11: 11, r12: 12, sp: 13, lr: 14, pc: 15 };
op('Registers', Object.keys(REGS), w => `( -- reg ) Register r${REGS[w]}. A CONSTANT: the register number OR $7A510000, the tag that distinguishes a register from a number.${w === 'sp' ? ' The machine stack pointer.' : w === 'lr' ? ' The link register: the return address after BL.' : w === 'pc' ? ' The program counter.' : ''}`);
op('Registers', ['tos'], 'Register r6, which holds the top item of the data stack.');
op('Registers', ['psp'], 'Register r5, the data stack pointer. The second item of the data stack is at [psp].');
const SPEC = { apsr: 'the flags', xpsr: 'the flags, exception number and execution state', ipsr: 'the exception number', epsr: 'the execution state', msp: 'the main stack pointer', 'psp-sys': 'the CPU\'s process stack pointer (not littleFORTH\'s psp)', primask: 'the interrupt mask: 1 masks interrupts', basepri: 'the priority mask', faultmask: 'the fault mask', control: 'the stack and privilege control' };
op('Registers', Object.keys(SPEC), w => `( -- n ) Special register for mrs, and msr,: ${SPEC[w]}.`);
const CONDS = { eq: 'equal (Z set)', ne: 'not equal (Z clear)', cs: 'carry set, unsigned higher or same', hs: 'unsigned higher or same (= cs)', cc: 'carry clear, unsigned lower', lo: 'unsigned lower (= cc)', mi: 'negative (N set)', pl: 'positive or zero (N clear)', vs: 'overflow (V set)', vc: 'no overflow (V clear)', hi: 'unsigned higher', ls: 'unsigned lower or same', ge: 'signed greater than or equal', lt: 'signed less than', gt: 'signed greater than', le: 'signed less than or equal' };
op('Conditions', Object.keys(CONDS), w => `( -- cond ) Condition ${w}: ${CONDS[w]}. Used with IF, UNTIL, WHILE, bc, and the IT words.`);
op('Structure', ['IF,'], '( cond -- site ) Compiles a 32-bit conditional branch on the inverse of cond, so that the code which follows is executed when cond is true. The destination is resolved by THEN, or ELSE,.', [['b<c>.w (cond inverted)', 'B T3', 32]]);
op('Structure', ['THEN,'], '( site -- ) Resolves the branch left by IF, or ELSE, to the current address. Compiles no instruction.', []);
op('Structure', ['ELSE,'], '( site1 -- site2 ) Compiles an unconditional branch over the false part, and resolves the IF, branch to the current address.', [['b.w', 'B T4', 32]]);
op('Structure', ['AHEAD,'], '( -- site ) Compiles an unconditional forward branch, resolved by THEN,.', [['b.w', 'B T4', 32]]);
op('Structure', ['BEGIN,'], '( -- dest ) Marks the start of a loop. Compiles no instruction.', []);
op('Structure', ['UNTIL,'], '( dest cond -- ) Compiles a conditional branch back to BEGIN,, taken while cond is false.', [['b<c>.w (cond inverted)', 'B T3', 32]]);
op('Structure', ['AGAIN,'], '( dest -- ) Compiles an unconditional branch back to BEGIN,.', [['b.w', 'B T4', 32]]);
op('Structure', ['WHILE,'], '( dest cond -- site dest ) Compiles a conditional branch out of the loop, taken when cond is false.', [['b<c>.w (cond inverted)', 'B T3', 32]]);
op('Structure', ['REPEAT,'], '( site dest -- ) Compiles a branch back to BEGIN,, and resolves the WHILE, branch to the current address.', [['b.w', 'B T4', 32]]);
op('Operands', ['{', '}'], 'Delimit a register list for push, pop, ldm, and stm,. { r4 r5 lr } leaves a mask with one bit for each register.');
op('Operands', ['[]!'], 'Pre-indexed addressing for the next load or store: [rn, #x]!, the address is rn + x and rn is updated.');
op('Operands', ['[]+'], 'Post-indexed addressing for the next load or store: [rn], #x, the address is rn and then rn := rn + x.');
op('Macros', ['mov32,'], '( rd x -- ) Loads any 32-bit value into rd without changing the flags: one MOV or MVN where x allows it, otherwise MOVW and MOVT.', [['mov.w / mvn / movw + movt', 'MOV, MVN, MOVT', '32-64']]);
op('Macros', ['pushd,'], '( reg -- ) Pushes reg onto the data stack: psp -4 []! str,.', [['str rt, [r5, #-4]!', 'STR (immediate) T4', 32]]);
op('Macros', ['popd,'], '( reg -- ) Pops the data stack into reg: psp 4 []+ ldr,.', [['ldr rt, [r5], #4', 'LDR (immediate) T4', 32]]);
op('Macros', ['ret,'], '( -- ) Compiles the return from a CODE word: lr bx,.', [['bx lr', 'BX T1', 16]]);
op('Defining', ['CODE'], '( "name" -- ) Begins a definition in machine code, ended by END-CODE. The word is called with BL and returns with ret,. The data stack is held in tos and psp.');
op('Defining', ['END-CODE'], '( -- ) Ends a CODE definition.');

// ---- the internals: word -> job, and (for some) the steps of the job with their lines ----
const N = {
  'reg:': '( n "name" -- ) Defining word. Creates a CONSTANT name with the value n OR $7A510000, the register tag.',
  'reg?': '( x -- flag ) True if x carries the register tag $7A510000.',
  'lo?': '( x -- flag ) True if x is one of the registers r0-r7.',
  '#r': '( reg -- n ) The register number, 0-15.',
  '?reg': '( x -- x ) Aborts with "asm: a register is needed here" if x does not carry the register tag.',
  itn: 'VARIABLE. The number of instructions remaining in the current IT block; 0 outside one.',
  'h,': '( x -- ) Compiles the halfword x at HERE.',
  'it-': '( -- ) Decrements itn if an IT block is open.',
  'i16,': '( x -- ) Compiles a 16-bit instruction and decrements itn.',
  'i32,': '( hw1 hw2 -- ) Compiles a 32-bit instruction, hw1 first, and decrements itn.',
  's-ok': '( s -- flag ) True if a 16-bit form may be used. Outside an IT block the 16-bit forms set the flags; inside one they do not.',
  "'d": 'VARIABLE. Operand rd of the instruction being compiled.',
  "'n": 'VARIABLE. Operand rn of the instruction being compiled.',
  "'x": 'VARIABLE. Operand x of the instruction being compiled: a register or a number.',
  "'s": 'VARIABLE. Non-zero if the instruction being compiled sets the flags.',
  "'m": 'VARIABLE. The addressing mode set by []! or []+ for the next load or store.',
  'd#': '( -- n ) The register number of rd.',
  'n#': '( -- n ) The register number of rn.',
  'x#': '( -- n ) The register number of x.',
  'xreg?': '( -- flag ) True if x is a register.',
  ops3: '( rd rn x -- ) Stores the operands in \'d, \'n and \'x. Aborts unless rd and rn are registers.',
  ops2: '( rd x -- ) Stores the operands in \'d and \'x, and pc in \'n: MOV and MVN have no rn.',
  'dn=': '( -- flag ) True if rd = rn. The 16-bit two-operand forms require it.',
  lo3: '( -- flag ) True if rd, rn and x are all in r0-r7.',
  rol: '( x n -- x\' ) Rotates x left by n bits.',
  b0b0: '( b -- x ) Copies the byte b into bits 16-23. Used by mimm.',
  mimm: '( v -- imm12 true | false ) Returns the 12-bit encoding of v if v is a modified immediate (ThumbExpandImm in the Arm manual).',
  'imm12>': '( imm12 -- i hw2 ) Splits a 12-bit immediate into the i, imm3 and imm8 fields of a 32-bit instruction.',
  wide: '( op -- ) Compiles the 32-bit data-processing instruction op, with x a register or a modified immediate. Aborts with "asm: the immediate can\'t be encoded (try mov32,)" otherwise.',
  'dp:': '( wide-op narrow-op s "name" -- ) Defining word for and, ands, bic, bics, orr, orrs, eor, eors, adc, adcs, sbc and sbcs,. Compiles the 16-bit form when the operands allow it, otherwise calls wide.',
  addsub: '( rd rn x sub? s -- ) Encoder shared by add, adds, sub, and subs, which tries the encodings in order of size and compiles the first that fits.',
  rsb3: '( rd rn x s -- ) The encoder for rsb, and rsbs,.',
  mvn3: '( rd x s -- ) The encoder for mvn, and mvns,.',
  movwt: '( rd imm16 base -- ) Compiles MOVW or MOVT.',
  'test:': '( wide-op narrow "name" -- ) Defining word for cmn, tst, and teq,.',
  shift: '( rd rm x type s -- ) The encoder for LSL, LSR, ASR and ROR.',
  rrr: '( rd rn rm -- d n m ) Checks three register operands and returns their numbers.',
  mla4: '( rd rn rm ra op -- ) The encoder for mla, and mls,.',
  'long:': '( base "name" -- ) Defining word for smull, and umull,.',
  'div:': '( base "name" -- ) Defining word for sdiv, and udiv,.',
  rdm: '( rd rm -- d m ) Checks two register operands.',
  'two:': '( hw2 narrow "name" -- ) Defining word for rev, rev16, revsh, rbit, and clz,.',
  'ext:': '( narrow hw1 "name" -- ) Defining word for uxtb, uxth, sxtb, and sxth,.',
  lsbw: '( rd lsb w -- hw2 ) Builds the second halfword of a bit-field instruction from rd, lsb and the width.',
  "'f": 'VARIABLE. The parameters of the load or store being compiled.',
  'mem:': '( nreg scale nimm wide "name" -- ) Defining word for the loads and stores. Chooses the register-offset, 16-bit immediate, SP-relative, 12-bit or 8-bit form.',
  dual: '( rt rt2 rn x load -- ) The encoder for ldrd, and strd,.',
  'one?': '( mask -- n true | false ) Returns the register number if the list mask holds one register.',
  multi: '( rn mask hw1 -- ) Compiles LDM or STM with a register list.',
  "'o": 'VARIABLE. The branch offset being encoded.',
  obit: '( n -- b ) Bit n of the branch offset.',
  t4: '( dest site link -- hw1 hw2 ) Encodes a 32-bit unconditional branch or BL (B T4, BL T1). Aborts with "asm: branch out of range" beyond ±16 MB.',
  t3: '( dest site cond -- hw1 hw2 ) Encodes a 32-bit conditional branch (B T3). Aborts with "asm: branch out of range" beyond ±1 MB.',
  'hw!': '( hw1 hw2 site -- ) Stores a 32-bit instruction at site. Used to resolve a forward branch.',
  "'it": 'VARIABLE. The IT instruction being compiled.',
  'it:': '( pattern n "name" -- ) Defining word for the IT words (it, itt, ite, ...).',
};
const STEPS = {
  addsub: [['92', 'If x is a negative number, ADD is exchanged for SUB, or SUB for ADD, and x is negated.'],
    ['93-99', 'If x is a register: the 16-bit ADDS or SUBS rd, rn, rm is compiled when all three are in r0-r7 and s-ok allows it; otherwise the 16-bit ADD rdn, rm when rd = rn and the flags are not set; otherwise the 32-bit form through wide.'],
    ['100-105', 'If rn is sp: the 16-bit ADD sp, sp, #imm or ADD rd, sp, #imm is compiled when the offset fits.'],
    ['106-110', 'If rd and rn are in r0-r7 and s-ok allows it: the 16-bit ADDS rdn, #imm8 or ADDS rd, rn, #imm3 is compiled.'],
    ['111', 'If x is a modified immediate (mimm): the 32-bit ADD.W or SUB.W is compiled through wide.'],
    ['112-113', 'If x is below 4096 and the flags are not set: the 32-bit ADDW or SUBW is compiled.'],
    ['114', 'Otherwise it aborts with "asm: the immediate can\'t be encoded".']],
};

const byWord = new Map();
for (const v of Object.values(I)) for (const w of v.words) byWord.set(w, { part: 'instruction', ...v });
for (const [w, v] of Object.entries(O)) byWord.set(w, { part: 'operation', ...v });
for (const [w, job] of Object.entries(N)) byWord.set(w, { part: 'internal', job, steps: STEPS[w] || null });

// What the word is: {part: 'instruction'|'operation'|'internal', ...} or null
function lookup(word) { return byWord.get(String(word).toLowerCase()) || byWord.get(String(word)) || null; }

const GROUPS = ['Arithmetic', 'Logic', 'Move', 'Shift', 'Compare', 'Bit field and byte', 'Load and store', 'Branch', 'System'];
const OGROUPS = ['Structure', 'Registers', 'Conditions', 'Operands', 'Macros', 'Defining'];

module.exports = { lookup, I, O, N, GROUPS, OGROUPS, byWord };
