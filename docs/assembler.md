# The Thumb-2 assembler

Some knowledge of Arm Thumb-2 machine code is assumed. The instructions themselves are defined in the Armv8-M Architecture Reference Manual (Arm DDI 0553).

Numbers are decimal unless they are written with `$`, which marks a hexadecimal number. An Arm register is written in lower case (`r0`), as both the Arm manual and the assembler write it. An error is shown as the console prints it.

## 1. Introduction

littleFORTH compiles every colon definition to Thumb-2 machine code, so a word written in Forth already runs as machine code. There remain a few cases in which it is necessary to write the machine code directly:

1. A loop whose speed is limited by the code the compiler generates, such as a delay loop or a bit-banged protocol.
2. An instruction which no Forth word produces, such as `CLZ`, `UMULL`, `WFI` or `CPSID`.
3. Access to a special register, such as `PRIMASK` or `CONTROL`.

The assembler is a set of Forth words in `lib/thumb2/asm.fth` (335 lines). On the Pico 2 it is compiled into the firmware as the assembler block, at 0x1000_7000 in flash ([architecture.md](architecture.md)), and is therefore present from reset; it does not need to be loaded. The assembler block is 20 KB, and the assembler's variables take 36 bytes of RAM.

Every encoding the assembler produces is checked against the GNU assembler, `arm-none-eabi-as`: `tools/asmcheck.py` assembles 213 cases with both and requires the same bytes. Where an instruction has a 16-bit form, the assembler uses it, as the GNU assembler does.

## 2. An example

The word `3+` adds 3 to the top of the data stack. In machine code it is written:

```forth
CODE 3+ ( n -- n+3 )
    tos tos 3 adds,
    ret,
END-CODE
```

and used as any other word:

```
› 4 3+ .
7 ok
```

`CODE` and `END-CODE` begin and end a machine-code definition, as `:` and `;` begin and end a colon definition. `CODE` creates the header for the name which follows it, but, unlike `:`, it leaves the system in interpretation state. The words between `CODE` and `END-CODE` are therefore executed, not compiled. Each mnemonic, such as `adds,`, compiles one instruction into the definition when it is executed. The whole process of assembly is an ordinary interpretation of the text, and all of Forth is available during it: `3` is a number placed on the stack, and `tos` is a constant.

Two conventions follow from this:

1. Each mnemonic ends with a comma. The Forth word `,` compiles a value into the dictionary, and by analogy the comma marks the point at which an instruction is compiled. It also distinguishes a mnemonic from a Forth word of the same name, such as `and,` from `AND`, and from a number: in base 16, `add` would be read as the number $ADD.
2. The operands come before the mnemonic, in the order the Arm manual gives them. `adds r6, r6, #3` is written `tos tos 3 adds,`. A number in a place where a register could stand is an immediate value; no `#` is written.

The following table compares the two forms:

| Forth | Arm |
| --- | --- |
| `tos tos 3 adds,` | `adds r6, r6, #3` |
| `r0 r1 mov,` | `mov r0, r1` |
| `tos psp 4 []+ ldr,` | `ldr r6, [r5], #4` |
| `{ r4 lr } push,` | `push {r4, lr}` |
| `ret,` | `bx lr` |

`CODE` compiles no instructions of its own, and `END-CODE` compiles no return. A `CODE` word must therefore end with `ret,` or with an instruction which returns, such as `{ pc } pop,`.

## 3. The registers

A `CODE` word is called with `BL`, as every compiled word is, and returns to the address in `lr`. The registers are used as follows:

| Register | Name | Use |
| --- | --- | --- |
| r6 | `tos` | the top item of the data stack |
| r5 | `psp` | the data stack pointer: the second item is at `[psp]`, the third at `[psp, #4]` |
| r0 to r3, r12 | | free: they need not be preserved |
| r4, r7 to r11 | | must have the same values on return as on entry |
| sp (r13) | `sp` | the machine stack, which is also the return stack; it must be the same on return |
| lr (r14) | `lr` | the return address |

The data stack is full descending: it grows towards lower addresses, and `psp` points at the second item, not at free space. A word which takes one item and leaves one, as `3+` does, uses `tos` and need not touch `psp`.

A register that must be preserved is pushed onto the machine stack and popped before the return:

```forth
CODE FIVE ( -- 5 )
    { r4 } push,
    r4 5 movs,
    tos pushd,
    tos r4 mov,
    { r4 } pop,
    ret,
END-CODE
```

```
› FIVE .
5 ok
```

The register names are constants. Each holds the register's number, 0 to 15, with `$7A510000` added, so that the assembler never takes a number for a register. The word `reg:` defines them:

```forth
: reg:  ( n "name" -- )  $7A510000 OR CONSTANT ;
```

## 4. The data stack

`tos` holds the top item. To take a second item from the stack, the word loads it from `[psp]` and adds 4 to `psp`; to leave an extra item, it subtracts 4 from `psp` and stores `tos` there. The two words `popd,` and `pushd,` compile these instructions:

| Forth | Arm | Action |
| --- | --- | --- |
| `r0 popd,` | `ldr r0, [r5], #4` | the second item into r0, and the stack one item shorter |
| `tos pushd,` | `str r6, [r5, #-4]!` | the stack one item longer, its second item the old top |

The drawing shows the registers, and the stack before and after each of the two words, at the Pico 2's addresses:

![Registers and the data stack](img/asm-stack.svg)

`PLUS` adds the top two items:

```forth
CODE PLUS ( a b -- a+b )
    r0 popd,
    tos tos r0 adds,
    ret,
END-CODE
```

```
› 2 40 PLUS .
42 ok
```

A word which removes the top item loads the next item into `tos`: `tos popd,`.

## 5. Operands and immediate values

Each instruction takes its operands in the order of the Arm manual: the destination first, then the sources. Where the last operand may be either a register or a number, the assembler examines it and chooses the encoding.

An immediate value must be one that the instruction can encode. The 32-bit data-processing instructions accept a modified immediate: an 8-bit value shifted to any position, or a byte repeated in a pattern such as `$00FF00FF` or `$ABABABAB`. `ADD` and `SUB` also accept any value below 4096, and `MOV` any value below 65536. A value outside these ranges is an error (section 12).

`mov32,` loads any 32-bit value into a register, without changing the flags. It compiles one instruction where the value allows it, otherwise two:

| Forth | Arm |
| --- | --- |
| `r0 10 mov32,` | `mov r0, #10` |
| `r0 -2 mov32,` | `mvn r0, #1` |
| `r0 $D0000000 mov32,` | `mov r0, #0xD0000000` |
| `r0 $12345678 mov32,` | `movw r0, #0x5678` and `movt r0, #0x1234` |

The address of a variable is a number like any other, and is loaded with `mov32,`:

```forth
VARIABLE V
CODE V+! ( n -- )
    r0 V mov32,
    r1 r0 0 ldr,
    r1 r1 tos adds,
    r1 r0 0 str,
    tos popd,
    ret,
END-CODE
```

```
› 5 V !  3 V+!  V @ .
8 ok
```

## 6. The mnemonics

The mnemonics are the Arm mnemonics in lower case, each followed by a comma. Where an instruction may or may not set the condition flags, there are two words: `add,` leaves the flags unchanged, and `adds,` sets them, as `ADD` and `ADDS` do.

| Group | Mnemonics |
| --- | --- |
| Arithmetic | `add,` `adds,` `sub,` `subs,` `rsb,` `rsbs,` `adc,` `adcs,` `sbc,` `sbcs,` `mul,` `muls,` `mla,` `mls,` `smull,` `umull,` `sdiv,` `udiv,` |
| Logic | `and,` `ands,` `orr,` `orrs,` `eor,` `eors,` `bic,` `bics,` `orn,` `orns,` `mvn,` `mvns,` |
| Move | `mov,` `movs,` `movw,` `movt,` |
| Shift | `lsl,` `lsls,` `lsr,` `lsrs,` `asr,` `asrs,` `ror,` `rors,` |
| Compare | `cmp,` `cmn,` `tst,` `teq,` |
| Bit field and byte | `rev,` `rev16,` `revsh,` `rbit,` `clz,` `uxtb,` `uxth,` `sxtb,` `sxth,` `ubfx,` `sbfx,` `bfi,` `bfc,` |
| Load and store | `ldr,` `str,` `ldrb,` `strb,` `ldrh,` `strh,` `ldrsb,` `ldrsh,` `ldrd,` `strd,` `ldm,` `ldm!,` `stm,` `stm!,` `ldmdb!,` `stmdb!,` `push,` `pop,` |
| Branch | `b,` `bc,` `bl,` `bx,` `blx,` `ret,` |
| If-Then | `it,` `itt,` `ite,` `ittt,` `itte,` `itet,` `itee,` |
| System | `nop,` `yield,` `wfe,` `wfi,` `sev,` `cpsie,` `cpsid,` `bkpt,` `svc,` `dsb,` `dmb,` `isb,` `mrs,` `msr,` |

Many instructions have both a 16-bit and a 32-bit encoding. The assembler compiles the 16-bit form when the operands allow it and the 32-bit form otherwise. Most 16-bit forms are restricted to the registers r0 to r7, and their effect on the flags is fixed: outside an If-Then block they set the flags, and inside one they do not. The assembler takes this into account, so that `adds,` never compiles an instruction which leaves the flags unchanged, and `add,` never one which sets them:

| Forth | Arm | Size |
| --- | --- | --- |
| `r0 r1 r2 adds,` | `adds r0, r1, r2` | 16 bits |
| `r8 r9 r10 sub,` | `sub r8, r9, r10` | 32 bits |
| `r0 r1 3 adds,` | `adds r0, r1, #3` | 16 bits |
| `r0 r1 4095 add,` | `addw r0, r1, #4095` | 32 bits |
| `r0 r1 -5 adds,` | `subs r0, r1, #5` | 16 bits |

The last line shows that a negative immediate is compiled as the opposite instruction: `ADD` becomes `SUB`, and `CMP` becomes `CMN`.

The multiply, divide and bit-field instructions take all their operands as registers, except the bit position and width of a bit field:

```forth
CODE NIBBLE ( x -- bits4-7 )
    tos tos 4 4 ubfx,
    ret,
END-CODE
```

```
› $AB NIBBLE .
10 ok
```

## 7. Loads and stores

A load or store takes the register to be loaded or stored, the base register, and an offset, which is either a number or a register:

| Forth | Arm |
| --- | --- |
| `r0 r1 0 ldr,` | `ldr r0, [r1, #0]` |
| `r0 r1 -4 ldr,` | `ldr r0, [r1, #-4]` |
| `r0 r1 r2 ldr,` | `ldr r0, [r1, r2]` |
| `r0 sp 8 str,` | `str r0, [sp, #8]` |
| `r0 r1 31 ldrb,` | `ldrb r0, [r1, #31]` |

The offset may be -255 to 4095. Two words placed before the mnemonic select the indexed forms, in which the base register is updated:

| Word | Form | Address used | Base register afterwards |
| --- | --- | --- | --- |
| `[]!` | pre-indexed: `[rn, #x]!` | rn + x | rn + x |
| `[]+` | post-indexed: `[rn], #x` | rn | rn + x |

In the indexed forms the offset must be a number from -255 to 255. `tos psp -4 []! str,` compiles `str r6, [r5, #-4]!`, which is `pushd,`.

A register list for `push,`, `pop,` and the multiple loads and stores is written between `{` and `}`. `{` leaves a marker on the stack, and `}` combines the registers above it into one mask:

| Forth | Arm |
| --- | --- |
| `{ r4 lr } push,` | `push {r4, lr}` |
| `{ r4 r5 r6 r7 pc } pop,` | `pop {r4, r5, r6, r7, pc}` |
| `r0 { r1 r2 } ldm!,` | `ldm r0!, {r1, r2}` |
| `r5 { r0 r1 } stmdb!,` | `stmdb r5!, {r0, r1}` |

## 8. Conditions and structured branches

Branches are seldom written with addresses. The assembler provides structured branches in the form of Forth's own control structures, each ending with a comma:

```
cond IF,  ...  ELSE,  ...  THEN,
BEGIN,  ...  cond UNTIL,
BEGIN,  ...  cond WHILE,  ...  REPEAT,
BEGIN,  ...  AGAIN,
```

A condition is one of the words in the following table. Each leaves the Arm condition code on the stack.

| Word | Condition | Flags |
| --- | --- | --- |
| `eq` | equal | Z set |
| `ne` | not equal | Z clear |
| `cs` or `hs` | unsigned higher or same | C set |
| `cc` or `lo` | unsigned lower | C clear |
| `mi` | negative | N set |
| `pl` | positive or zero | N clear |
| `vs` | overflow | V set |
| `vc` | no overflow | V clear |
| `hi` | unsigned higher | C set and Z clear |
| `ls` | unsigned lower or same | C clear or Z set |
| `ge` | signed greater than or equal | N = V |
| `lt` | signed less than | N ≠ V |
| `gt` | signed greater than | Z clear and N = V |
| `le` | signed less than or equal | Z set or N ≠ V |

`IF,` executes the code which follows it when the condition is true. To do so it compiles a branch on the opposite condition, over that code; the address of the branch is left on the stack, and `THEN,` writes the destination into it. `UNTIL,` repeats the loop until the condition is true, and `WHILE,` leaves the loop when the condition is false. Each branch is a 32-bit instruction: a conditional branch reaches ±1 MB, and an unconditional one ±16 MB.

`SUM` adds the integers from 1 to n:

```forth
CODE SUM ( n -- 1+2+..+n )
    r0 0 movs,
    BEGIN,
        tos 0 cmp,
    ne WHILE,
        r0 r0 tos adds,
        tos tos 1 subs,
    REPEAT,
    tos r0 mov,
    ret,
END-CODE
```

```
› 10 SUM .  0 SUM .
55 0 ok
```

`SGN` leaves -1, 0 or 1 according to the sign of n, with one `IF,` inside another:

```forth
CODE SGN ( n -- -1|0|1 )
    tos 0 cmp,
    gt IF,
        tos 1 movs,
    ELSE,
        lt IF,
            tos -1 mov32,
        THEN,
    THEN,
    ret,
END-CODE
```

```
› 5 SGN .  -5 SGN .  0 SGN .
1 -1 0 ok
```

A branch to a known address is compiled by `b,` (always) or `bc,` (on a condition): `dest b,` and `dest cond bc,`.

## 9. If-Then blocks

An If-Then (IT) instruction makes the one to four instructions which follow it conditional. The word gives the pattern: in `itt,` both following instructions are executed if the condition is true, and in `ite,` the first is executed if it is true and the second if it is false. The condition is placed before the word:

| Forth | Arm |
| --- | --- |
| `eq it,  r0 r0 1 add,` | `it eq`, `addeq r0, r0, #1` |
| `ge ite,  r0 r1 mov,  r0 r2 mov,` | `ite ge`, `movge r0, r1`, `movlt r0, r2` |

The assembler counts the instructions of an open IT block, and chooses the encodings inside it as described in section 6. `MAX2` leaves the larger of two numbers:

```forth
CODE MAX2 ( a b -- max )
    r0 popd,
    tos r0 cmp,
    lt it,
    tos r0 mov,
    ret,
END-CODE
```

```
› 3 9 MAX2 .  9 3 MAX2 .  -4 -7 MAX2 .
9 9 -4 ok
```

## 10. Calling other words

`' name bl,` compiles a call to a Forth word. The call changes `lr`, so a `CODE` word which calls another word must save `lr` first, and return by popping it into `pc`:

```forth
: TWICE ( n -- 2n )  2* ;
CODE QUAD ( n -- 4n )
    { lr } push,
    ' TWICE bl,
    ' TWICE bl,
    { pc } pop,
END-CODE
```

```
› 7 QUAD .
28 ok
```

A called word keeps the data stack in `tos` and `psp`, and may change r0 to r3 and r12.

`bl,` reaches ±16 MB. The dictionary and the kernel are both in SRAM, so a call from one to the other is always within range. The words of the library blocks are in flash, 256 MB below SRAM, and `bl,` cannot reach them: it aborts with `asm: branch out of range`. Such a word is called through a register: its execution token is loaded with `mov32,` and called with `blx,`, as in `r12 ' name mov32,  r12 blx,`.

`CALL ( a b c d fn -- r )`, in `lib/thumb2/call.fth`, calls a C function at address fn according to the Arm procedure call standard: a, b, c and d are passed in r0 to r3, and the function's result is returned from r0.

## 11. System instructions and special registers

The system instructions take no operands, except `bkpt,` and `svc,`, which take a number:

| Forth | Arm |
| --- | --- |
| `cpsid,` | `cpsid i`: interrupts disabled |
| `cpsie,` | `cpsie i`: interrupts enabled |
| `wfi,` | `wfi` |
| `3 bkpt,` | `bkpt 3` |
| `dsb,` | `dsb sy` |

`mrs,` reads a special register and `msr,` writes one. The special registers are named by the constants `apsr`, `xpsr`, `ipsr`, `epsr`, `msp`, `psp-sys`, `primask`, `basepri`, `faultmask` and `control`. The CPU's process stack pointer is named `psp-sys`, because `psp` is littleFORTH's data stack pointer.

| Forth | Arm |
| --- | --- |
| `r0 primask mrs,` | `mrs r0, primask` |
| `primask r0 msr,` | `msr primask, r0` |

## 12. Errors

The assembler checks its operands as each instruction is compiled. An error prints a message and aborts with the error code -2, as `ABORT"` does; the console shows the message, followed by `? ABORT" (-2)`:

| Message | Cause |
| --- | --- |
| `asm: a register is needed here` | a number where the instruction requires a register |
| `asm: the immediate can't be encoded (try mov32,)` | an immediate value that the instruction cannot encode |
| `asm: the immediate can't be encoded` | the same, for `add,` and `sub,` |
| `asm: the offset must be -255 to 4095` | a load or store offset out of range |
| `asm: the offset must be -255 to 255` | an offset out of range in an indexed form |
| `asm: []! and []+ take an offset, not a register` | a register offset in an indexed form |
| `asm: muls, takes r0-r7 with rd = rm` | `muls,` with other registers: `mul,` has no such restriction |
| `asm: branch out of range` | a branch beyond ±16 MB, or a conditional branch beyond ±1 MB |

## 13. How the assembler is built

The assembler is written entirely in Forth, and every word of it may be read in `lib/thumb2/asm.fth` and inspected in the VS Code extension. Its words fall into three parts:

1. The instruction words, such as `add,` and `ldr,`. Each compiles one instruction (or, for `mov32,`, two).
2. The assembler operations: the structured branches, the register and condition names, the operand words `{`, `}`, `[]!` and `[]+`, and `CODE` and `END-CODE`. None of them is an instruction.
3. The internals: the words from which the other two parts are built.

An instruction word is short. `add,` is defined as

```forth
: add,   0 0 addsub ;
```

The two numbers select addition rather than subtraction, and leave the flags unchanged. `addsub`, the encoder shared by `add,`, `adds,`, `sub,` and `subs,`, does the work. It stores the operands in the variables `'d`, `'n` and `'x`, tries the encodings in order of size, and compiles the first that fits, with `i16,` or `i32,`. These two words compile a halfword at `HERE` and count one instruction off an open IT block.

Groups of instructions which differ only in their opcodes are made by defining words. `dp:` defines `and,`, `orr,`, `eor,`, `bic,`, `adc,`, `sbc,` and their flag-setting forms, each with its two opcodes:

```forth
0 0 0 dp: and,   0 0 1 dp: ands,
```

`mem:` defines the loads and stores in the same way, `test:` the compare instructions `cmn,`, `tst,` and `teq,`, and `it:` the IT words.

An instruction word executes at assembly time and none of its own code is compiled into the definition being assembled. The code of `add,` itself is 20 bytes, which pass two numbers and call `addsub`; the instruction it compiles is 2 or 4 bytes.

## 14. The assembler in the VS Code extension

The Words view lists the assembler's words under **Assembler**, in the three parts of section 13. **Instruction set** lists the instructions by group, each with the words that compile it. **Assembler operations** and **Internals** list the remaining words. A word opens in the Overview's Inspect tab, which shows, for an instruction, its encodings in the order the assembler tries them, the bits of each, its operation, its effect on the flags, and examples; for an operation, its function; and for an internal, its function step by step against the lines of `asm.fth`. Each page ends with the definition of the word itself, its source and its own machine code ([extension.md](extension.md)).

The extension also accepts `CODE` definitions written in Arm syntax, which it assembles itself and sends as machine code. `examples/rp2350/14-code-arm-asm.fth` is an example.
