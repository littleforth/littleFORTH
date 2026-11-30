# Inside the littleFORTH kernel

Nov 27, 2026 · littleFORTH contributors

## Aims

littleFORTH is a native-code Forth for the RP2350. Definitions are compiled to Thumb-2 on the target as they are entered and can run immediately: there is no host-side compile, link or flash step between typing a word and executing it. The kernel is under 8 KB. The VS Code extension shows the generated code and live peripheral registers, and checks stack effects as the source is edited.

This document describes the kernel's implementation at source level: how its parts fit together in under 8 KB of code, and the trade-offs behind them.

It describes v0.6.0 on the RP2350 (Raspberry Pi Pico 2). [docs/architecture.md](https://github.com/littleforth/littleforth/blob/main/docs/architecture.md) summarises the memory map and dictionary layout; this document covers the implementation beneath them.

## Overview

The kernel is about 1,300 lines of C in eight files. Only the code generator depends on the output format; the rest is common to the target and host builds.

| File | Lines | What it holds |
| --- | --- | --- |
| `src/interp.c` | 406 | Builtin table, `FIND`, the text interpreter, `QUIT`, `THROW`, defining and control words |
| `src/hw.c` | 171 | Interrupts, fault handling, `IRQ!`, `REBOOT` |
| `src/cg_thumb.c` | 145 | Code generator for the chip: Thumb-2 |
| `src/forth.h` | 148 | Cells, the stack registers, `struct sys`, kernel services |
| `src/words.c` | 130 | Primitives: stack, arithmetic, memory |
| `src/io.c` | 132 | `ACCEPT`, `PARSE`, number output |
| `src/cg_token.c` | 90 | Code generator for the host and WebAssembly: tokens |
| `src/wordlist.h` | 48 | Every builtin: C name, Forth name, flags |

**The stack lives in registers.** The top of stack is in r6 and the data stack pointer in r5, full descending. Both are C global register variables, reserved for the whole program with `-ffixed-r6 -ffixed-r5`. Builtins written in C and words compiled at run time therefore share the stack directly, with no marshalling between them. The return stack is the hardware stack, `sp`.

**Builtins are a table, not headers.** `wordlist.h` lists each builtin once as an X-macro. It expands into the function table, a packed name string with a flag byte after each name, and an enum. On the chip each builtin's xt is a 16-bit offset above `KBASE`, resolved by the linker from `board/bioff.ld.in`. The builtins cost no dictionary RAM, and the RAM dictionary starts empty.

**Boot.** The boot ROM enters a stub in flash, which copies the kernel into SRAM and jumps to `kmain()` in `board/pico2.c`. That sets up clocks, the vector table and the UART, then calls `kernel_init()` and `quit()`. Running from SRAM puts the kernel and the dictionary in one address range, so every call is a plain `BL`.

**The outer loop.** `quit()` reads a line into the 128-byte input buffer and calls `interpret()`. For each name, `interpret()` tries in order:

1. The RAM dictionary, newest first, then the builtin table.
2. The register table, for names like `UART0.UARTDR`.
3. A number, in `BASE` or with a `#`, `$` or `%` prefix.

After each word it checks the stack depth, throwing `?-4` for underflow and `?-3` for overflow. Errors go through `throw_()`, which resets the stack, discards any incomplete definition and `longjmp`s back to `quit()`.

## One kernel, two code generators

The same kernel source builds for the chip and for a PC or WebAssembly, because only the code generator knows the output format. `src/cg.h` is the whole interface: about 25 functions such as `cg_enter`, `cg_call`, `cg_lit`, `cg_br`, `cg_resolve`, `cg_do` and `cg_loop`. The compiling words in `interp.c` call only these.

|  | `cg_thumb.c` (chip) | `cg_token.c` (host, WebAssembly) |
| --- | --- | --- |
| Output | Thumb-2 instructions | One token per cell |
| Runs by | Branching to the code | `vm()`, a switch loop |
| Return stack | Hardware `sp` | An array of 256 cells |
| Builtin xt | Real address, Thumb bit set | `0x80000000` + index |
| A branch site | A `B.W` or `B<cond>.W`, patched | A cell, patched |

Two details keep them in step:

- **The return stack has the same layout.** In both, the loop index is on top and the limit below it, so `I`, `J` and `UNLOOP` mean the same thing in each.
- **`+LOOP` uses one test.** Both end the loop on signed overflow of `(index − limit) XOR 0x80000000` plus the step. On the chip that is a `BVC.W`; the token VM does the same sum in 64 bits.

The token generator serves as the reference implementation. The test suites run on it first, then on the Thumb-2 generator under QEMU, on a Cortex-M4 and a Cortex-M33.

**Host build.** The extension's host build (*Use the Host Build*) is the same kernel compiled with clang for `wasm32`, together with `extension/wasm/board.c` (48 lines). Console I/O becomes two imported functions, and the `longjmp` to `quit()` becomes a JavaScript exception that unwinds the WebAssembly stack. The host build therefore runs the same interpreter and compiler as the target; only code generation and I/O differ.

## Native code

A colon definition compiles straight to Thumb-2 as it is typed: subroutine threading, with small primitives copied inline. Every encoding in `cg_thumb.c` was checked against `arm-none-eabi-as`.

**Entry, exit and calls.** `:` lays down `push {lr}` and `;` lays down `pop {pc}`. Each word in the body becomes a `BL` to its xt, with a range of ±16 MB, sufficient because the kernel and dictionary are both in SRAM. `RECURSE` is a `BL` to the word being defined.

**Inlining.** Forty builtins are flagged `L` in `wordlist.h`, among them `DUP`, `DROP`, `SWAP`, `+`, `@`, `!` and the comparisons. When one is compiled, `inline_copy()` copies its machine code up to its `bx lr`, at most 11 halfwords, instead of calling it. Because the stack lives in r5 and r6 for the whole program, a primitive's C body compiles to code that works unchanged wherever it is copied. The build checks this: `tools/inlinecheck.sh` disassembles every `L` word and fails if one has a branch out, a PC-relative load, a stack frame, or more than 11 halfwords.

**Literals** take the shortest encoding that fits: `movs r6,#n` below 256, `mvn` for small negatives, otherwise `movw`, plus `movt` when the high half is non-zero. Each is preceded by `str r6,[r5,#-4]!` to push the old top of stack.

**Branches.** `IF` compiles `cmp r6,#0`, a pop, and an open `beq.w`, and leaves the site's address on the data stack. `THEN` patches it to `HERE`. `ELSE`, `BEGIN`, `UNTIL`, `AGAIN`, `WHILE` and `REPEAT` are compositions of two operations, opening a branch and resolving it, so each control word is one line of C. All branches use the 32-bit encodings, so no branch needs relaxing after it is laid down. Each site or target taken from the stack must lie within the definition being compiled, and `;` checks that the stack depth equals its value at `:`. A mismatched structure throws `?-22`, and nothing is patched.

**Loops.** `DO` moves index and limit onto the return stack with `push {r0,r1}`. `I` is `ldr r6,[sp]` and `J` is `ldr r6,[sp,#8]`. `LEAVE` compiles an open `b.w`; until `LOOP` resolves them, the open branches form a chain, each holding the distance to the previous one in its first halfword, so no table is needed.

**`CREATE` and `DOES>`.** A created word is a fixed 16 bytes: push, `ldr r6,[pc,#4]`, `bx lr`, two `nop`s, then the body address. `DOES>` overwrites the `bx lr` and first `nop` with a `b.w` to the code after `DOES>`.

The result for `: SQUARE DUP * ;` is a `push {lr}`, the bodies of `DUP` and `*` copied in line, and a `pop {pc}`: the definition contains no calls. The extension's Inspect view displays the generated code of any word.

## Register names from the SVD

Every RP2350 register can be typed by its datasheet name, such as `UART0.UARTDR`, and none of them uses dictionary space. The names live in a 35 KB table in flash at `0x1038_0000`, beside the kernel, covering 54 peripherals and 3,033 registers.

**The table is generated.** `tools/svd2forth.py` reads Raspberry Pi's `RP2350.svd` and writes one Forth file per peripheral in `lib/rp2350/registers/`. `tools/regtable.py` packs those into `build/rp2350.tbl`. The Forth files remain usable on their own: loaded, each register becomes a constant and is found before the table.

**Instances share types.** The table holds two lists. Instances map a name to a base address and a type, for example `UART0` at `0x4007_0000`. Types map a member name to a 24-bit offset, for example `UARTDR` at 0. Peripherals with the same layout share one type, so `UART0` and `UART1` share `UART`.

**Lookup.** `reg()` in `interp.c` splits the name at the dot, finds the instance, and adds the member's offset to its base. A name with no dot gives the base alone. The lookup comes after the dictionary but before numbers, so `ADC` is a register, not hex `$ADC`, whatever `BASE` is. A table whose version byte isn't `3`, as in erased flash, is ignored.

**Instance words (interim).** When the member isn't a register, `reg()` builds the type's name plus the member, such as `UART.EMIT`, in a buffer of its own. If a dictionary word of that name exists, it is called with the instance's base on the stack, so `UART1.EMIT` runs `UART.EMIT` for UART1. This mechanism is provisional. The intended design holds library code as members of the register table, with per-instance records.

## Interrupts and faults in Forth

Any Forth word can be an interrupt handler, and a fault in user code returns to the `ok` prompt instead of hanging the chip. Both are in `src/hw.c`.

**One shim for every vector.** Every interrupt vector points at `irq_entry()`. It reads the interrupt number from IPSR and offers it to the board first, through `board_irq()`, which handles the console's UART receive. Otherwise it runs the xt stored for that number in `irq_xt[]`.

**The 8-cell gap.** Before running a handler, `irq_entry()` saves `tos` and `psp` and moves `psp` down 8 cells. The interrupted word may be halfway through changing its stack; the handler works below it, and the two registers are restored afterwards. A handler therefore cannot damage the interrupted word's stack, as long as it stays within 8 cells of net depth.

**`IRQ!`.** `' TICK 0 IRQ!` stores the xt and enables interrupt 0 in the NVIC through its set-enable register. An xt of 0 disables it through the clear-enable register. `EINT` and `DINT` are `cpsie i` and `cpsid i`.

**Faults.** All fault vectors go to `fault`, written in assembly so that it uses no stack before it has moved to a safe one. It records the state in `crash[]`: the stacked r0–r3, r12, lr, pc and xPSR, the CFSR, r5 and r6, and the top 8 cells of the data stack when r5 points into it. The extension reads this to show where the fault happened.

**Recovery.** Handler mode can only be left by an exception return, so `fault` rewrites the return frame:

1. **No other exception active** (ICSR.RETTOBASE set): it builds a fresh frame at the top of the main stack whose PC is `throw_`, with `?-5` for a stack-limit overflow (UFSR.STKOF, using the M33's `MSPLIM`) and `?-9` otherwise. The exception return lands in `throw_`, which prints the error and goes back to `quit()`.
2. **A fault inside an interrupt handler:** it returns into that handler at `escape`, which repeats step 1 one level out. `THROW` inside a handler also goes through `escape`.

With all interrupts at the default single priority, every fault is recovered. With priorities set by the user, a fault in a handler that has preempted another is not, because the outer one stays active.

## SAVE and EMPTY

`SAVE` copies the RAM dictionary to flash, and boot copies it back to the same addresses, so nothing is ever relocated. On the Pico 2 both words are Forth, in `lib/save.fth`, built on the flash driver; the kernel keeps only the reader, `image_restore()` in `hw.c`.

**The image.** The save area is 128 KB at the top of flash. Its first 256-byte page is a header of four cells: the magic word, `HERE`, `LATEST`, and the length. The dictionary follows, rounded up to whole 256-byte pages.

**Write order.** `SAVE` erases the area, writes the dictionary, and writes the header page last. Erased flash reads `$FFFFFFFF`, which never matches the magic, so a `SAVE` cut short by a reset or power loss leaves no image, never a half-valid one.

**The build stamp.** The magic is `$464F5254` ("FORT") XORed with the kernel's `STAMP`. The Makefile makes `STAMP` from a hash of everything the build is made of: kernel sources, headers, board files, the Makefile and the compiler version. A saved dictionary holds `BL`s into the kernel at fixed addresses, so after any rebuild an old image would jump into the wrong code. Because the stamp is part of the magic, a kernel rejects any image saved by a different build.

**`kernel.fth` must match.** The Forth `SAVE` needs the kernel's addresses (`DICT0`, `SAVE-AREA`, `'HERE`, `'LATEST`, `STAMP`). They come from `lib/rp2350/drivers/kernel.fth`, generated from the build. Loading it checks `'HERE @ HERE =` and aborts if the file belongs to another firmware.

**`EMPTY`** first disables every interrupt given a handler with `IRQ!`, since the handlers' code is about to be freed; the board's own interrupts are unaffected. It then erases the header page and resets `HERE` and `LATEST` to the start of the dictionary. A saved program always occupies its full size in RAM, because it runs from RAM.

## The link to the VS Code extension

The kernel implements no protocol specific to the extension. The extension communicates through the console in plain Forth, as a user would, and builds everything it displays from standard words and a small set of fixed properties of the kernel.

**What the kernel guarantees.**

- **`ok` on a line of its own** after every line interpreted, and an error as `  ?-n `. The link waits for `\nok\n` to know a line has finished.
- **Echo can be turned off.** `struct sys` has an echo flag at a fixed offset from `STATE`, so `[ 0 STATE #40 + !` stops `ACCEPT` echoing. The leading `[` also ends any half-typed definition.
- **A fixed memory layout.** `HERE`, `LATEST` and the dictionary bounds are at addresses the extension reads from the build's data files, and checks against the board.
- **The `crash[]` block** described above, read through the debug probe after a fault.

**Extension features built on these guarantees.**

| Feature | How it works |
| --- | --- |
| Stack lens | Worked out in the editor from stack-effect comments such as `( a b -- c )`, without the board. It also flags underflow, and `IF`/`ELSE` branches that leave different stacks. |
| Live values | About once a second while the board is idle, sends `BASE @ HEX addr @ U. … BASE !` for each register or variable named on a visible line. Registers that change when read, and write-only ones, are skipped. |
| Inspect | Reads a word's code back through the console and disassembles it in JavaScript (`thumbdis.js`), naming each `BL` target. |
| Hot reload | On save, re-sends the definitions that changed and every later definition that uses them, since compiled calls point at the old code. |
| Debugger | Uses the Debug Probe through OpenOCD and GDB: breakpoints on words, stepping word by word, with the data and return stacks decoded in Forth terms. |

Restricting the protocol to plain Forth has costs: every exchange crosses a 115,200-baud serial link, and replies must be parsed as text. In return, every operation the extension performs can be reproduced by hand in a terminal, and the kernel has no dependency on its tools.

## Known limits and open issues

Reviews of v0.5.2 identified the issues below. Each was reproduced on the host build under AddressSanitizer unless marked otherwise. Most are fixed in v0.6.0.

| Issue | Status in v0.6.0 | Fix or cause |
| --- | --- | --- |
| Underflow inside a compiled word wrote past `dstack[]` | Fixed | 16 guard cells now sit above the stack; the underflow is reported as `?-4` when control returns to the interpreter. |
| Mismatched control structures compiled silently | Fixed | Branch sites are range-checked, and `;` compares the stack depth with its value at `:`. Both throw `?-22`. |
| `EMPTY` left interrupt handlers pointing at freed code | Fixed (found by reading) | `EMPTY` disables every interrupt set with `IRQ!`. |
| `BASE` of 0 crashed the host build | Fixed | `BASE` outside 2 to 36 throws `?-24`. |
| Negative `>IN` hung the host build | Fixed | A `>IN` outside the line ends it. |
| `CHAR` and `[CHAR]` with no name give no error | Open | Neither checks for an empty name. |
| `LSHIFT` by 32 or more differs between target and host | Fixed after v0.6.0 | `LSHIFT` and `RSHIFT` by 32 or more give 0 on every build; arithmetic is compiled with `-fwrapv`. |
| Long compiled strings through `EVALUATE` wrote past the dictionary | Fixed after v0.6.0 | `S"`, `."` and `ABORT"` check the room for the whole string before copying it (`?-8`). |
| `QUIT` in an interrupt handler left the CPU in Handler mode | Fixed after v0.6.0 | `QUIT` goes through `throw_()` with code -56: it prints nothing and keeps the stack; in a handler it leaves the handler first and empties the stack, whose top is the handler's. |
| A running word could only be ended by a reset | Fixed after v0.6.0 | Ctrl+C on the console throws `?-28` (user interrupt) from the UART interrupt; the extension's Stop sends it. |
| `0 33 IRQ!` disables the console | Not tested | `IRQ!` accepts interrupts the board uses itself. |

`LEAN` builds, for the smallest boards, omit: the 16 guard cells above the data stack, the `?-22` control-structure checks, the `BASE` and `>IN` range checks, and the compiled-string room check. The errors those checks report are undefined behaviour there.

**Other limits.** The console runs on UART0, not USB. Faults are recovered only when interrupts use the default single priority. The kernel runs on one core. One chip is supported, the RP2350.
