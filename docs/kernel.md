# Inside the littleFORTH kernel

The memory map and the layout of the dictionary are given in [architecture.md](architecture.md).

Addresses are given in hexadecimal, with an underscore between the upper and lower halfwords (0x1000_3000). Sizes are in bytes; 1 KB is 1,024 bytes. An error is shown as the kernel prints it, `?-` followed by the Forth 2012 throw code (`?-4`); the extension's console shows the same error with its name, as `? stack underflow (-4)`.

## Overview

The kernel is a native-code Forth: definitions are compiled to Thumb-2 code on the target as they are entered. It consists of 1,429 lines of C in eight files, and occupies less than 8 KB. Only the code generator depends on the form of the output; the rest is common to the target and host builds.

| File | Lines | Contents |
| --- | --- | --- |
| `src/interp.c` | 478 | the builtin table, `FIND`, the text interpreter, `QUIT`, `THROW`, the defining and control words |
| `src/hw.c` | 181 | interrupts, fault handling, `IRQ!`, `REBOOT` |
| `src/forth.h` | 170 | cells, the stack registers, `struct sys`, the kernel's services |
| `src/cg_thumb.c` | 200 | the code generator for the chip: Thumb-2 |
| `src/io.c` | 132 | `ACCEPT`, `PARSE`, number output |
| `src/words.c` | 130 | the primitives: stack, arithmetic, memory |
| `src/cg_token.c` | 90 | the code generator for the host and WebAssembly: tokens |
| `src/wordlist.h` | 48 | every builtin: its C name, Forth name and flags |

**The stack is kept in registers.** The top item of the data stack is in r6 and the data stack pointer in r5; the stack is full descending. Both are C global register variables, reserved for the whole program by the compiler options `-ffixed-r6 -ffixed-r5`. Builtins written in C and words compiled at run time therefore share the stack directly, with no conversion between them. The return stack is the processor's hardware stack, `sp`.

**Builtins are held in a table, not in headers.** `wordlist.h` lists each builtin once, as an X-macro. The macro expands into the table of functions, a packed string of names with a flag byte after each name, and an enumeration. On the chip the execution token (xt) of each builtin is a 16-bit offset above `KBASE`, resolved by the linker from `board/bioff.ld.in`. The builtins take no dictionary RAM, and the RAM dictionary starts empty.

**Boot.** The boot ROM enters the boot loader, `stub()` in `board/pico2.c`, which runs from flash. The loader copies the kernel into SRAM, clears the kernel's variables, sets up the clocks and the UART, checks the saved image and copies it into the dictionary, and then jumps to `kmain()`. `kmain()` sets up the vector table and the console's interrupt, then calls `kernel_init()` and `quit()`. The loader is not part of the 8 KB kernel. Because the kernel runs from SRAM, the kernel and the dictionary are in one address range, and every call between them is a plain `BL`.

**The outer loop.** `quit()` reads a line into the 128-byte input buffer and calls `interpret()`. For each name in the line, `interpret()` tries the following in order:

1. the RAM dictionary, newest definition first;
2. the name tables of the library blocks in flash (see "Library blocks", below), and then the builtin table;
3. the register table, for names such as `UART0.UARTDR`;
4. conversion as a number, in the current `BASE` or with a `#`, `$` or `%` prefix.

After each word it checks the depth of the stack, and throws `?-4` for underflow and `?-3` for overflow. Every error goes through `throw_()`, which resets the stack, discards any incomplete definition and returns to `quit()` with `longjmp`.

## One kernel, two code generators

The same kernel source is built for the chip and for a PC or WebAssembly, because only the code generator knows the form of the output. The whole interface is `src/cg.h`: 23 functions, such as `cg_enter`, `cg_call`, `cg_lit`, `cg_br`, `cg_resolve`, `cg_do` and `cg_loop`. The compiling words in `interp.c` call only these.

|  | `cg_thumb.c` (chip) | `cg_token.c` (host, WebAssembly) |
| --- | --- | --- |
| Output | Thumb-2 instructions | one token per cell |
| Executed by | branching to the code | `vm()`, a loop over a `switch` |
| Return stack | the hardware `sp` | an array of 256 cells |
| Builtin xt | the real address, with the Thumb bit set | `0x8000_0000` plus the index |
| Branch site | a `B.W` or `B<cond>.W`, patched | a cell, patched |

Two details keep the generators in step:

1. The return stack has the same layout in both. The loop index is on top and the limit below it, so `I`, `J` and `UNLOOP` have the same meaning in each.
2. `+LOOP` uses the same test in both. The loop ends on signed overflow when the step is added to `(index − limit) XOR 0x8000_0000`. On the chip the test is a `BVC.W`; the token interpreter does the same sum in 64 bits.

The token generator serves as the reference implementation. The test suites are run on it first, and then on the Thumb-2 generator under QEMU, on a Cortex-M4 and a Cortex-M33.

**The host build.** The extension's host build (**Use the Host Build**) is the same kernel compiled with clang for `wasm32`, together with `extension/wasm/board.c` (48 lines). Console input and output become two imported functions, and the `longjmp` to `quit()` becomes a JavaScript exception, which unwinds the WebAssembly stack. The host build therefore runs the same interpreter and compiler as the target; only the generation of code and the input and output differ.

## Native code

A colon definition is compiled directly to Thumb-2 code as it is typed. The method is subroutine threading, with small primitives copied in line. Every encoding in `cg_thumb.c` has been checked against the GNU assembler, `arm-none-eabi-as`.

**Entry, exit and calls.** `:` lays down `push {lr}` and `;` lays down `pop {pc}`. Each word in the body becomes a `BL` to its xt. A `BL` reaches 16 MB either side of its own address, which is sufficient because the kernel and the dictionary are both in SRAM. A word in a library block, in flash, is out of that reach, and is called as described under "Library blocks", below. `RECURSE` is a `BL` to the word being defined.

**Inlining.** Forty builtins are flagged `L` in `wordlist.h`, among them `DUP`, `DROP`, `SWAP`, `+`, `@`, `!` and the comparisons. When one of them is compiled, `inline_copy()` copies its machine code, up to its `bx lr` and at most 11 halfwords, instead of calling it. Because the stack is in r5 and r6 for the whole program, the C body of a primitive compiles to code that works unchanged wherever it is copied. The build checks this: `tools/inlinecheck.sh` disassembles every `L` word and fails if one contains a branch out of the word, a PC-relative load, a stack frame, or more than 11 halfwords.

**Literals** take the shortest encoding that fits the value: `movs r6,#n` for values below 256, `mvn` for small negative values, and otherwise `movw`, followed by `movt` when the upper halfword is not zero. Each is preceded by `str r6,[r5,#-4]!`, which pushes the old top of the stack.

**Branches.** `IF` compiles `cmp r6,#0`, a pop and an open `beq.w`, and leaves the address of the branch on the data stack; `THEN` patches the branch to reach `HERE`. `ELSE`, `BEGIN`, `UNTIL`, `AGAIN`, `WHILE` and `REPEAT` are each made of two operations, opening a branch and resolving one, so each control word is one line of C. Every branch uses the 32-bit encoding, so no branch has to be lengthened after it has been laid down. Each branch address taken from the stack must lie within the definition being compiled, and `;` checks that the depth of the stack is the same as it was at `:`. A mismatched structure throws `?-22`, and nothing is patched.

**Loops.** `DO` moves the index and the limit onto the return stack with `push {r0,r1}`. `I` is `ldr r6,[sp]` and `J` is `ldr r6,[sp,#8]`. `LEAVE` compiles an open `b.w`. Until `LOOP` resolves them, the open branches form a chain: each holds, in its first halfword, the distance to the previous one, so no table is needed.

**`CREATE` and `DOES>`.** A word made by `CREATE` is always 16 bytes long: a push of the top of the stack, `ldr r6,[pc,#4]`, `bx lr`, two `nop` instructions, and then the address of the body. `DOES>` overwrites the `bx lr` and the first `nop` with a `b.w` to the code that follows `DOES>`.

For example, `: SQUARE DUP * ;` compiles to `push {lr}`, the code of `DUP` and of `*` copied in line, and `pop {pc}`: the definition contains no calls. The extension's Inspect view displays the generated code of any word.

## Register names from the SVD

Every register of the RP2350 can be typed by its datasheet name, such as `UART0.UARTDR`, and none of the names takes dictionary space. The names are held in a table of 14,152 bytes in flash at 0x1000_3000, separate from the kernel, which covers 54 peripherals and 3,029 registers.

**The table is generated.** `tools/svd2forth.py` reads Raspberry Pi's `RP2350.svd` and writes one Forth file per peripheral to `lib/rp2350/registers/`. `tools/regtable.py` packs these files into `build/rp2350.tbl`. The Forth files can also be used on their own: when one is loaded, each register becomes a constant, which is found before the table.

**Instances share types.** The table holds two lists. The first maps an instance name to a base address and a type, for example `UART0` to 0x4007_0000. The second maps a member name of a type to a 24-bit offset, for example `UARTDR` to 0. Peripherals with the same registers share one type, so `UART0` and `UART1` share the type `UART`. An array of registers whose names differ only by numbers, such as `GPIO0_CTRL` to `GPIO47_CTRL`, is stored once, as a pattern record: the template `GPIO#_CTRL`, the offset of `GPIO0_CTRL`, and the range and stride of the index. The format, RTB4, is described in [architecture.md](architecture.md), section 8.

**Lookup.** The lookup routine is carried in the table, after its data (`src/rt/regfind.c`), and the kernel's `reg()` in `interp.c` calls it through the offset in the table's header. The routine splits the name at the dot, finds the instance, and adds the member's offset to its base address. A name without a dot gives the base address alone. The register table is searched after the dictionary but before conversion as a number, so `ADC` is a register and not the hexadecimal number `$ADC`, whatever the value of `BASE`. A table that does not begin with `RTB4`, as in erased flash, is ignored.

**Instance words.** When the member is not a register, the routine builds a name from the type and the member, such as `UART.EMIT`, in a buffer of its own. If a dictionary word of that name exists, it is called with the instance's base address on the stack, so `UART1.EMIT` runs `UART.EMIT` for UART1. One driver word therefore serves every instance of a peripheral type.

## Library blocks

A library block is a set of Forth files compiled when the firmware is built and stored with it in flash. Its words are present at every boot and take no dictionary space. The Pico 2 firmware has three blocks: the assembler (`lib/thumb2/asm.fth`) at 0x1000_7000, the drivers listed in `lib/rp2350/drivers.list` at 0x1001_9000, and the system block listed in `lib/rp2350/system.list` at 0x1001_F000, which holds `SAVE`, `EMPTY`, `TURNKEY`, `MARKER`, `.S`, `UNUSED`, `REBOOT-SAFE` and `REBOOT-BOOTSEL`. Their places in flash are given in [architecture.md](architecture.md), section 2.

**Which block a file is in.** Each block has a list of its files: `lib/rp2350/asm.list` for the assembler block, `lib/rp2350/drivers.list` for the drivers block, and `lib/rp2350/system.list` for the system block. `tools/blockbuild.py rp2350 NAME` compiles the files of `NAME.list`, in the order given, into that block, and nothing else decides it: a file's folder has no part in it. The files are kept in a folder for each block (`lib/rp2350/drivers/` for the drivers block, `lib/rp2350/system/` for the system block), but only for the reader: moving a file to another folder changes nothing in the firmware unless its line in the lists is moved too. A file is moved to another block by moving its line from one list to the other and building again; the build ID changes, since the lists are among its inputs. A file named in no list is not in the firmware, and is sent from source when an `\ INCLUDE` names it.

**Building.** `tools/blockbuild.py` runs the firmware's own kernel under QEMU, loads `lib/thumb2/block-build.fth`, and sends the files. While a block is built, the code of each word goes to the block with no header, and its name goes to the block's name table; `VARIABLE`, `BUFFER:` and `CREATE` followed by `ALLOT` take addresses in the block's RAM, below the dictionary. Values that a file stores in the block's RAM while it loads become the block's starting values. A call from the block to the kernel, which runs from SRAM, goes through an 8-byte veneer in the block.

**The header.** Each block begins with a header of eight cells: the magic word, `HERE` above the block's RAM, the address of its name table, the length of the table, the address of the next block's header (0 for none), the start of the block's RAM, the address in flash of the RAM's starting values, and 0. Each record of a name table holds the length of the name, the name, the offset of the word's xt from the start of the block as a 16-bit number, and a flag byte, whose bit 0 marks an immediate word.

**At boot.** `kernel_init()` follows the chain of headers from 0x1000_7000. For each block it copies the starting values into the block's RAM, unless a saved image was restored, since the image holds the values that were current when it was saved. `HERE` starts above the last block's RAM. `FIND` searches the blocks' name tables after the RAM dictionary, so a word sent from source replaces a block's word of the same name.

**Calls into a block.** A `BL` from the dictionary in SRAM cannot reach flash. A call to a block word is therefore compiled as `bl call_blk` followed by a halfword, the distance of the xt from 0x1000_0000 divided by 2; `call_blk`, in the kernel, reads the halfword and branches to the word. The code that follows `DOES>` in a block is reached in the same way, through `does_blk`. The extension's Inspect view shows such a call as `bl` to the word's address, followed by `@ call_blk`.

**The stamp.** A block's magic word is made from the build stamp, as a saved image's is (see "The build stamp", below), and the stamp includes the files of the blocks. A block compiled for another kernel is not followed.

## Interrupts and faults in Forth

Any Forth word can be an interrupt handler, and a fault in user code returns to the `ok` prompt. Both are implemented in `src/hw.c`.

**One routine for every vector.** Every interrupt vector points at `irq_entry()`. It reads the interrupt number from IPSR and offers the interrupt first to the board, through `board_irq()`, which handles the console UART's receive interrupt. Otherwise it runs the xt stored for that number in `irq_xt[]`.

**The 8-cell gap.** Before running a handler, `irq_entry()` saves the top of the stack (`tos`) and the stack pointer (`psp`), and moves `psp` down by 8 cells. The interrupted word may be part of the way through changing its stack; the handler works below it, and both registers are restored afterwards. A handler therefore cannot damage the interrupted word's stack, provided that its net depth stays within 8 cells.

**`IRQ!`.** `' TICK 0 IRQ!` stores the xt of `TICK` for interrupt 0 and enables the interrupt in the NVIC, through its set-enable register. An xt of 0 disables the interrupt, through the clear-enable register. `EINT` and `DINT` are `cpsie i` and `cpsid i`.

**Faults.** Every fault vector leads to `fault`, which is written in assembly language so that it uses no stack until it has moved to a safe one. It records the state of the processor in `crash[]`: the stacked r0–r3, r12, lr, pc and xPSR, the CFSR, r5 and r6, and the top 8 cells of the data stack when r5 points into it. The extension reads this record to show where the fault occurred.

**Recovery.** Handler mode can be left only by an exception return, so `fault` rewrites the return frame. There are two cases:

1. No other exception is active (ICSR.RETTOBASE is set). `fault` builds a new frame at the top of the main stack, whose PC is `throw_`, with the code `?-5` for a stack-limit overflow (UFSR.STKOF, detected through the M33's `MSPLIM`) and `?-9` for any other fault. The exception return lands in `throw_`, which prints the error and returns to `quit()`.
2. The fault occurred inside an interrupt handler. `fault` returns into that handler at `escape`, which repeats case 1 one level out. `THROW` inside a handler also goes through `escape`.

With every interrupt at the default priority, every fault is recovered. If the user sets other priorities, a fault in a handler that has preempted another handler is not recovered, because the outer handler remains active.

## SAVE and EMPTY

`SAVE` copies the RAM dictionary to flash, and the boot loader copies it back to the same addresses, so nothing is ever relocated. On the Pico 2 both words are written in Forth, in `lib/rp2350/system/save.fth`, on top of the flash driver, `lib/rp2350/system/flash.fth`. Both files are compiled into the system block, so the words are present from the first boot and `EMPTY` does not remove them. The boot loader checks the image and copies it (`board/loader.h`); the kernel only takes `HERE` and `LATEST` from the loader, in `image_restore()` in `hw.c`. The layout of the SAVE area is drawn in [architecture.md](architecture.md), section 6.

**The image.** The SAVE area is a 4 KB header sector at 0x1000_C000 and a 48 KB data part at 0x1000_D000. The first 256-byte page of the header sector holds eight cells: the magic word, the format (2), `HERE`, `LATEST`, the length of the data, the `TURNKEY` xt, the CRC-32 of the data and the CRC-32 of the first seven cells. The data part holds the dictionary, rounded up to whole 256-byte pages.

**The order of writing.** `SAVE` erases the header sector, erases the data sectors the image needs, writes the dictionary, computes its CRC-32, and writes the header page last. Erased flash reads `$FFFFFFFF`, which never matches the magic word, so a `SAVE` cut short by a reset or a power failure leaves no image, never a partly valid one. The previous image is lost in that case.

**The checks at boot.** The loader restores the image only when the magic word matches the build, the format is 2, and both CRC-32 values match. Otherwise the dictionary starts empty, and the loader prints the reason before the banner: `saved image is for another build`, `saved image damaged`, or, in safe mode, `safe mode: saved image skipped`. Nothing is printed when the header sector is erased.

**`TURNKEY`** ( xt -- ) records a word that the next `SAVE` stores in the header. At each reset the word is executed once, after the banner and before the first prompt. If it fails, the prompt follows, and it is not executed again until the next reset. Escape typed on the console within 300 ms of the reset skips it. `0 TURNKEY` records none.

**Safe mode.** The loader skips the image, which stays in flash, in two cases:

1. `REBOOT-SAFE` (`lib/rp2350/system/flash.fth`) has reset the chip. It writes a request to the watchdog's `SCRATCH0` register, which keeps its value through the reset, and then resets the chip as `REBOOT` does. The VS Code command **Forth: Reset in Safe Mode** writes the same request through the Debug Probe after resetting the chip, while the CPU is halted, so it works even when a `TURNKEY` word never returns. The boot ROM uses only `SCRATCH2` to `SCRATCH7`, so `SCRATCH0` is free for this request.
2. The watchdog has reset the chip three times in a row. The count is kept in `SCRATCH1`; any other kind of reset clears it.

In safe mode the loader also switches the watchdog off.

**The build stamp.** The magic word is `$464F5254` (the characters "FORT") combined by XOR with the kernel's `STAMP`. The Makefile makes `STAMP` from a hash of everything the build is made from: the kernel sources and headers, the board files, the files of the library blocks, the Makefile and the compiler version. The files are hashed with their comments removed (`tools/stamp.py`), so a change to a comment, which changes no code, keeps the stamp. A saved dictionary contains `BL` instructions into the kernel at fixed addresses, so after any rebuild an old image would jump into the wrong code. Because the stamp is part of the magic word, a kernel rejects any image saved by a different build.

**The flash routines.** The boot ROM erases and programs the flash with execution from flash (XIP) switched off, so no instruction may be fetched from flash in that time. `FLASH-ERASE` and `FLASH-WRITE` are in the system block, in flash; they prepare the arguments and call `FLASH-OP` ( a b c d fn -- r ), which is held in the block's RAM: 44 bytes of machine code, followed by the addresses of four ROM routines. `FLASH-OP` disables interrupts, switches XIP off, calls the ROM routine fn, switches XIP on, and enables interrupts; it calls nothing in flash. The addresses of the ROM routines are found by the ROM's lookup function the first time either word runs, since the block is built under QEMU, which has no RP2350 boot ROM.

**`kernel.fth` must match the firmware.** `SAVE` needs the kernel's addresses (`DICT0`, `SAVE-HDR`, `SAVE-DATA`, `'BOOTINFO`, `'HERE`, `'LATEST`, `STAMP`). They come from `lib/rp2350/system/kernel.fth`, which is generated from the build and compiled into the system block. When `save.fth` is loaded from source instead, `KERNEL?` checks that `'HERE @` equals `HERE` and that the `STAMP` in the file equals the one the loader received from the firmware, and aborts if either differs.

**`EMPTY`** first disables every interrupt given a handler with `IRQ!`, since the handlers' code is about to be freed; the board's own interrupts are not affected. It then erases the header sector and resets `HERE` and `LATEST` to the start of the dictionary, above the RAM of the library blocks. A saved program always occupies its full size in RAM, because it runs from RAM.

## The link to the VS Code extension

The kernel implements no protocol of its own for the extension. The extension communicates through the console in plain Forth, as a user would, and builds everything it displays from standard words and a small set of fixed properties of the kernel.

The kernel guarantees the following:

1. `ok` on a line of its own after every line interpreted, and an error in the form `  ?-n `. The extension waits for `\nok\n` to know that a line has finished.
2. Echo can be turned off. `struct sys` holds an echo flag at a fixed offset of 40 bytes from `STATE`, so `[ 0 STATE #40 + !` stops `ACCEPT` echoing its input. The leading `[` also ends any half-typed definition.
3. A fixed memory layout. `HERE`, `LATEST` and the bounds of the dictionary are at addresses that the extension reads from the build's data files and checks against the board.
4. The `crash[]` record described above, which the extension reads through the Debug Probe after a fault.

The extension's features are built on these guarantees:

| Feature | How it works |
| --- | --- |
| Stack lens | The stack is worked out in the editor from stack-effect comments such as `( a b -- c )`, without the board. Underflow is flagged, and so are `IF` and `ELSE` branches that leave different stacks. |
| Live values | About once a second while the board is idle, the extension sends `BASE @ HEX addr @ U. … BASE !` for each register or variable named on a visible line. Registers that change when they are read, and registers that can only be written, are skipped. |
| Inspect | A word's code is read back through the console and disassembled in JavaScript (`thumbdis.js`), with the target of each `BL` named. |
| Hot reload | When a file is saved, the definitions that changed are sent again, together with every later definition that uses them, since compiled calls point at the old code. |
| Debugger | The Debug Probe is used through OpenOCD and GDB: breakpoints on words and stepping word by word, with the data and return stacks decoded in Forth terms. |

Restricting the protocol to plain Forth has costs: every exchange crosses a serial link at 115,200 baud, and the replies must be parsed as text. In return, every operation that the extension performs can be repeated by hand in a terminal, and the kernel does not depend on its tools.

## Errors checked, and limits

The kernel checks for the following errors:

1. A stack underflow inside a compiled word. Sixteen guard cells lie above the data stack, so an underflow does not write past `dstack[]`; it is reported as `?-4` when control returns to the interpreter.
2. A mismatched control structure, which throws `?-22` (see "Branches", above).
3. A `BASE` outside the range 2 to 36, which throws `?-24`.
4. A `>IN` outside the line, which ends the line.
5. A string compiled by `S"`, `."` or `ABORT"` for which there is no room in the dictionary, which throws `?-8` before anything is copied.

`EMPTY` disables every interrupt set with `IRQ!`, so that no handler is left pointing at code that has been freed. `LSHIFT` and `RSHIFT` by 32 or more give 0, and arithmetic is compiled with `-fwrapv`, so the host build and the target give the same results. Ctrl+C at the console throws `?-28` (user interrupt) from the UART interrupt; the extension's Stop command sends it. `QUIT` throws the code -56, which prints nothing and keeps the stack; inside an interrupt handler it leaves the handler first, and empties the stack.

The kernel has the following limits:

1. `CHAR` and `[CHAR]` do not check for an empty name, and give no error when no name follows them.
2. `IRQ!` does not refuse the interrupts that the kernel uses itself, such as the console's UART0 interrupt.
3. Faults are recovered only when every interrupt has the default priority (see "Recovery", above).
4. The console runs on UART0, not on USB.
5. The kernel runs on one core.
6. One chip is supported: the RP2350.
