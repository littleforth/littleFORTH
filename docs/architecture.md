# Architecture

The kernel's implementation is described in [kernel.md](kernel.md).

Addresses are given in hexadecimal, with an underscore between the upper and
lower halfwords (0x1000_0000). Sizes are in bytes; 1 KB is 1,024 bytes. In the
memory map, addresses increase from bottom to top.

## 1. Model

littleFORTH compiles to native code. The kernel is written in C and occupies
under 8 KB of Thumb-2 code. It includes a code generator, which turns each
colon definition into machine code as it is compiled. This method is known as
subroutine threading: a call to another word compiles to a single `BL`
instruction, and small primitives such as `DUP` and `+` are copied into the
definition instead of being called.

Two values are kept in processor registers at all times:

1. the top item of the data stack (TOS), in r6;
2. the data stack pointer, in r5. The stack is full descending: r5 points at
   the second item, and the stack grows towards lower addresses.

Both registers are reserved by the compiler options `-ffixed-r6 -ffixed-r5`, so
the C primitives and the compiled code share them directly, without a calling
layer between them (`src/forth.h`).

The return stack is the processor's hardware stack (sp). A colon definition
begins with `push {lr}` and ends with `pop {pc}`.

The Thumb-2 code generator is `src/cg_thumb.c` (Cortex-M4 and Cortex-M33). The
host build, which runs the same kernel on a PC and inside the VS Code
extension, uses a token code generator instead (`src/cg_token.c`). Its memory
is an array `M`, and the macros `P()` and `A()` convert between Forth addresses
and C pointers.

## 2. Memory map: Pico 2

The RP2350 has 4 MB of flash, from 0x1000_0000, from which code can be executed
in place (XIP), and 520 KB of SRAM, from 0x2000_0000. The build uses the first
512 KB of SRAM; the last 8 KB (SRAM8 and SRAM9, 0x2008_0000 to 0x2008_1FFF) is
not used.

The diagram and the tables below are generated from the build by
`tools/archmap.py`, and `make check` fails if either differs from the build.

![Pico 2 memory map](img/memory-map-pico2.svg)

<details><summary>Addresses</summary>

Flash:

<!-- archmap pico2 flash -->
| Start | End | Size | Contents |
|---|---|---|---|
| 0x1000_0000 | 0x1000_0343 | 836 B | boot: vectors, IMAGE_DEF, boot loader |
| 0x1000_0344 | 0x1000_0FFF | 3,260 B (3.2 KB) | free |
| 0x1000_1000 | 0x1000_2ED3 | 7,892 B (7.7 KB) | kernel image: copied to SRAM at boot |
| 0x1000_2ED4 | 0x1000_2FFF | 300 B | free |
| 0x1000_3000 | 0x1000_6747 | 14,152 B (13.8 KB) | register table (RTB4) |
| 0x1000_6748 | 0x1000_6FFF | 2,232 B (2.2 KB) | free |
| 0x1000_7000 | 0x1000_BFFF | 20,480 B (20 KB) | assembler block: lib/thumb2/asm.fth, compiled, in the UF2 |
| 0x1000_C000 | 0x1000_CFFF | 4,096 B (4 KB) | SAVE header: the format 2 header page, 4 KB sector |
| 0x1000_D000 | 0x1001_8FFF | 49,152 B (48 KB) | SAVE data: the dictionary image |
| 0x1001_9000 | 0x1001_EFFF | 24,576 B (24 KB) | drivers block: lib/rp2350/drivers, compiled, in the UF2 |
| 0x1001_F000 | 0x1001_FFFF | 4,096 B (4 KB) | system block: SAVE, EMPTY, TURNKEY, compiled, in the UF2 |
| 0x1002_0000 | 0x103F_FFFF | 4,063,232 B (3.9 MB) | free |

Used (save area counted in full): 125,280 B (122.3 KB) of 4,194,304 B (4 MB); free: 4,069,024 B (3.9 MB).
<!-- /archmap -->

SRAM (the build uses 0x2000_0000 to 0x2007_FFFF; SRAM8/9, 0x2008_0000 to
0x2008_1FFF, 8 KB, is not used):

<!-- archmap pico2 ram -->
| Start | End | Size | Contents |
|---|---|---|---|
| 0x2000_0000 | 0x2000_010F | 272 B | vector table |
| 0x2000_0110 | 0x2000_0243 | 308 B | kernel variables: crash, irq_now, irq_xt, jb |
| 0x2000_0244 | 0x2000_03A7 | 356 B | struct sys: STATE, BASE, HERE, LATEST, TIB, ... |
| 0x2000_03A8 | 0x2000_03AB | 4 B | kernel variables: S |
| 0x2000_03AC | 0x2000_04AB | 256 B | stack guard: overflow, 64 cells, caught as ?-3 |
| 0x2000_04AC | 0x2000_05AB | 256 B | data stack: 64 cells, grows down from the top cell |
| 0x2000_05AC | 0x2000_05EB | 64 B | stack guard: underflow, 16 cells, caught as ?-4 |
| 0x2000_05EC | 0x2000_05F2 | 7 B | kernel variables: accept_lost, out_col, tail, head |
| 0x2000_05F3 | 0x2000_0672 | 128 B | console rx ring |
| 0x2000_0673 | 0x2000_0673 | 1 B | alignment padding |
| 0x2000_0674 | 0x2000_0683 | 16 B | bootinfo: variables the boot loader sets |
| 0x2000_0684 | 0x2000_0FFF | 2,428 B (2.4 KB) | free |
| 0x2000_1000 | 0x2000_2ED3 | 7,892 B (7.7 KB) | kernel code and data: copied from flash |
| 0x2000_2ED4 | 0x2000_2FFF | 300 B | free |
| 0x2000_3000 | 0x2000_EFFF | 49,152 B (48 KB) | dictionary |
| 0x2000_F000 | 0x2000_FFFF | 4,096 B (4 KB) | machine stack: the return stack; overflow, ?-5 |
| 0x2001_0000 | 0x2007_FFFF | 458,752 B (448 KB) | free: not used by littleFORTH |

Used by littleFORTH: 65,536 B (64 KB) of 524,288 B (512 KB).
<!-- /archmap -->

</details>

Each part of the layout starts on a 4 KB boundary. A library block is a set
of Forth files compiled into the firmware when it is built
([kernel.md](kernel.md), "Library blocks"). In flash, the boot part (4 KB)
holds the boot loader and the kernel part (8 KB) the kernel image; the
register table (16 KB) follows at 0x1000_3000, the assembler block (20 KB)
at 0x1000_7000, the SAVE area at 0x1000_C000, the drivers block (24 KB) at
0x1001_9000, and the system block (4 KB) at 0x1001_F000, which holds `SAVE`,
`EMPTY`, `TURNKEY`, `MARKER`, `.S`, `UNUSED`, `REBOOT-SAFE` and
`REBOOT-BOOTSEL`. In RAM, the first 4 KB hold the vector table and the kernel's variables, the
next 8 KB the kernel, then 48 KB of dictionary and a 4 KB machine stack,
which is also the return stack. The variables of the three blocks take the
first 376 bytes of the dictionary's part (36 bytes for the assembler, 268
for the drivers and 72 for the system block), so 48,776 bytes remain for
definitions. `MSPLIM` is set to
the bottom of the machine stack, so an overflow is caught as `?-5`.

At reset, the boot loader in flash copies the kernel image into SRAM, restores
a saved image (section 6), and jumps to the kernel. The kernel and the
dictionary therefore both run from SRAM, and every call between them is a
plain `BL`. A call from the dictionary to a word of a block goes through
`call_blk`, because flash is out of the reach of `BL` from SRAM; it costs a
few cycles more.

The code of the blocks runs from flash. The RP2350 reads flash through
a 16 KB cache (the XIP cache), which is hardware of its own: it is not part
of the 520 KB of SRAM and has no place in the map above. The three blocks
hold about 40 KB of code and names (18,068, 19,888 and 3,144 bytes), more than the cache holds at once, so the first call of
a block word, or a call after other code has displaced it, waits for the
flash; later calls run at nearly the speed of SRAM. The kernel and the
dictionary do not use the cache.

The build writes these addresses as Forth constants (`DICT0`, `SAVE-HDR`,
`SAVE-DATA`, `'HERE` and others) to `lib/rp2350/system/kernel.fth`, which the
system block holds, for `SAVE` and `EMPTY`. `make check` verifies that the
file matches the build.

## 3. Why the dictionary is in RAM

The compiler writes each definition a little at a time. A forward branch is
compiled with an empty offset, which is filled in later at `THEN` or `REPEAT`,
and literals are placed in the code as they occur. This needs memory that can
be written a byte at a time. Flash is unsuitable, for three reasons:

1. it can only be erased a whole sector (4 KB) at a time;
2. the processor stalls while flash is being programmed;
3. each sector can be erased only a limited number of times.

The dictionary is therefore kept in RAM, and `SAVE` copies it to flash when the
program is to be kept.

## 4. Header layout

Every definition in the dictionary consists of a header followed by its code.
The header holds a link to the previous header, one byte containing the name
length and two flags, and the name itself, padded so that the code which
follows starts on a 4-byte boundary. Headers and code are interleaved in a
single region, and a single pointer, HERE, marks the next free byte. The
drawing shows the entry made by `: BLINK`.

![Word header](img/word-header.svg)

The execution token (xt) of a word is the address of its code with bit 0 set,
which marks it as Thumb code.

## 5. Calls

A `BL` instruction reaches 16 MB either side of its own address. On the Pico 2
all compiled code and the whole kernel are in SRAM, well within that range.
The library blocks are in flash, 256 MB below SRAM, so a call to a block word
is compiled as `bl call_blk` followed by a halfword that locates the word
([kernel.md](kernel.md), "Library blocks"). Builtins marked as inline in
`src/wordlist.h` are not called at all: their code is copied into the
definition.

## 6. SAVE and boot

`SAVE` copies the whole dictionary to the SAVE area in flash, together with
HERE and LATEST. At boot the boot loader checks the image and copies it back
to the RAM addresses it came from, so the code needs no relocation.

![SAVE and boot](img/save-boot.svg)

Points to note:

1. The header sector is erased first and the header page written last. A
   SAVE that is interrupted, for example by a power failure, leaves no header
   and so no valid image.
2. The magic word is combined with the build ID of the kernel (STAMP, a hash
   of the kernel's build inputs, the files of the library blocks among
   them). An image saved by a different kernel build is
   rejected, and the board starts with an empty dictionary.
3. Two CRC-32 values, one of the header and one of the data, detect a damaged
   image, which is also rejected. The loader prints the reason for a rejection
   before the banner.
4. The flash programming is done in Forth, by `lib/rp2350/system/save.fth`
   and `lib/rp2350/system/flash.fth`, not by the kernel. Both files are
   compiled into the system block at 0x1001_F000, so `SAVE`, `EMPTY` and
   `TURNKEY` are present from the first boot. Only the word that runs while
   flash cannot be read, `FLASH-OP`, executes from RAM: its code is part of
   the block's RAM image, which the kernel copies into RAM at boot.
5. A saved image occupies RAM at its full size, since it is restored into the
   dictionary.

## 7. Token lookup

When `interpret` reads a token, it tries the following in order and acts on
the first that succeeds:

1. the dictionary in RAM, newest definition first, then the name tables of
   the library blocks, and then the builtins (`find`);
2. the register table (`reg`);
3. conversion as a number in the current BASE.

If all three fail, the token is undefined and error -13 is raised (`?-13` as
the kernel prints it). A definition in the dictionary therefore takes precedence over a
block word of the same name, a block word over a builtin, and all three over
register names.

![Token lookup](img/lookup-rp2350.svg)

## 8. Register table

The register table holds the name, address and offset of every peripheral
register of the chip, so that registers can be used by their datasheet names
without taking dictionary space. It is generated from the chip's SVD file in
three steps: `tools/svd2forth.py` writes one Forth file per peripheral to
`lib/rp2350/registers/`, `tools/regtable.py` packs these into
`build/rp2350.tbl`, and the table is flashed at 0x1000_3000. For the RP2350 it
covers 54 peripherals and 3,029 registers in 14,152 bytes, within its 16 KB
part; `make check` fails if it outgrows the part.

The table is in format RTB4. Most register names differ only by a number,
such as `GPIO0_CTRL` to `GPIO47_CTRL`. Such an array is stored once, as a
pattern record: a template in which `#` stands for each index, the offset of
the first register, and for each index its first value, its count and the
step between offsets (the stride). The table also carries its own lookup
routine, `src/rt/regfind.c`, after the data; the kernel calls it through the
offset in the table's header, and so holds no lookup code of its own. The
routine is compiled for ARMv6-M, which every Cortex-M processor executes, and
uses only addresses relative to itself, so it runs wherever the table is
placed. The drawing shows the header, two instances, a type, and the pattern
record of `IO_BANK0`.

![Register table format](img/regtable-rp2350.svg)

A token is resolved from the table in one of three forms:

1. an instance name, such as `UART0`, gives the base address of that
   peripheral;
2. an instance and a register name, such as `UART0.UARTDR`, gives the base
   address plus the register's offset;
3. an instance and a name which is not one of its registers, such as
   `UART1.EMIT`, executes the dictionary word formed from the instance's type
   and that name (`UART.EMIT`), with the instance's base address on the stack.
   One driver word therefore serves every instance of a peripheral type.

Instances with the same registers share one type, and so one list of
registers. The type is the SVD's groupName (followed through derivedFrom) or,
failing that, the instance name without its trailing digits.

A name is matched against a pattern record as follows:

1. the characters of the template other than `#` must match;
2. each `#` takes a decimal number written without leading zeros, which must
   lie between the first value and the first value plus the count, less one;
3. the offset is the first offset plus, for each index, the stride times the
   index less its first value.

`IO_BANK0.GPIO5_CTRL` therefore gives 0x4002_8000 + 0x004 + 5 x 8 =
0x4002_802C. `IO_BANK0.GPIO48_CTRL` and `IO_BANK0.GPIO05_CTRL` match nothing,
and go on to conversion as a number. If the table does not begin with the
characters `RTB4`, as with erased flash or a table from an older build, the
table is ignored.

As an alternative to the table, the files in `lib/rp2350/registers/` can be
loaded directly. Each register then becomes a constant in the dictionary, and
is found before the table.

## 9. Testing

`make check` runs the kernel under the QEMU emulator on two boards, MPS2 AN386
(Cortex-M4) and MPS2 AN521 (Cortex-M33, the core used in the RP2350, set up
with the Pico 2's memory layout), and
executes the Forth test files on each, including the Forth 2012 CORE tests.
The host build runs the same files. QEMU has no model of the RP2350, so the
Pico 2 itself is tested on the hardware.
