/* The M33 test board (board/an505.c), run on QEMU's mps2-an521: the Pico 2's
   memory layout (board/pico2.ld), so that a block built here runs on the
   Pico 2 (dev/design/architecture-design.md s.2.8, step 3). SSRAM1 at
   0x10000000 stands in for flash; the SSE-200's 128 KB of SRAM at 0x20000000
   holds the RAM block (QEMU's mps2-an505 has only 32 KB there). Flash: boot
   (the vector table and reset()), the kernel image copied to RAM by reset(),
   the register table at 0x10003000, the SAVE area at 0x1000C000. RAM: the
   space the Pico 2's RAM vector table takes, the kernel's data, the kernel,
   the dictionary, the machine stack (MSPLIM at its bottom). */
MEMORY {
    boot   (rx)  : ORIGIN = 0x10000000, LENGTH = 4K
    kflash (rx)  : ORIGIN = 0x10001000, LENGTH = 8K
    sys    (rwx) : ORIGIN = 0x20000000, LENGTH = 4K
    kram   (rwx) : ORIGIN = 0x20001000, LENGTH = 8K
    dict   (rwx) : ORIGIN = 0x20003000, LENGTH = 48K
    stack  (rwx) : ORIGIN = 0x2000F000, LENGTH = 4K
}
SECTIONS {
    .boot : { KEEP(*(.vectors)) *(.boot_text*) . = ALIGN(4); } > boot
    .vtab (NOLOAD) : { . += 272; } > sys      /* as the Pico 2's RAM vector table: the kernel's data at the same addresses */
    .ram_image : { _ram_start = .; *(SORT_BY_ALIGNMENT(.text*)) *(SORT_BY_ALIGNMENT(.rodata*)) *(.data*) . = ALIGN(4); _ram_end = .; } > kram AT > kflash
    _ram_lma = LOADADDR(.ram_image);
    .dict (NOLOAD) : { *(.bss.ram_dict) } > dict
    .bss (NOLOAD) : { _sbss = .; *(.bss*) *(COMMON) . = ALIGN(4); _ebss = .; } > sys
    _sstack = ORIGIN(stack);
    _estack = ORIGIN(stack) + LENGTH(stack);
    ASSERT(ADDR(.dict) == 0x20003000, "the dictionary must start at 0x20003000")
    /DISCARD/ : { *(.ARM.exidx*) *(.comment) }
}
INCLUDE an505-bioff.ld
