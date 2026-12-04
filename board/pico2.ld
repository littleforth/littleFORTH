/* Raspberry Pi Pico 2 (RP2350): the 128 KB flash block and 64 KB RAM block of
   dev/design/architecture-design.md s.2, each part on a 4 KB boundary. Flash:
   boot (vector pair, IMAGE_DEF block, the boot loader) runs from flash; the
   kernel is linked to run in SRAM and copied there by the loader. The SAVE
   area (header sector 0x1000C000, data 0x1000D000, 48 KB) is not in the
   image. RAM: the vector table and the kernel's data, the kernel, the
   dictionary, the machine stack (MSPLIM at its bottom). */
MEMORY {
    boot  (rx)  : ORIGIN = 0x10000000, LENGTH = 4K
    kflash (rx) : ORIGIN = 0x10001000, LENGTH = 8K
    sys   (rwx) : ORIGIN = 0x20000000, LENGTH = 4K
    kram  (rwx) : ORIGIN = 0x20001000, LENGTH = 8K
    dict  (rwx) : ORIGIN = 0x20003000, LENGTH = 48K
    stack (rwx) : ORIGIN = 0x2000F000, LENGTH = 4K
}
SECTIONS {
    .boot : { KEEP(*(.boot_vec)) KEEP(*(.boot_block)) *(.boot_text*) *(.boot_rodata*) . = ALIGN(4); } > boot
    .vtab (NOLOAD) : { KEEP(*(.vtab)) . = ALIGN(4); } > sys
    .ram_image : { _ram_start = .; *(SORT_BY_ALIGNMENT(.text*)) *(SORT_BY_ALIGNMENT(.rodata*)) *(.data*) . = ALIGN(4); _ram_end = .; } > kram AT > kflash
    _ram_lma = LOADADDR(.ram_image);
    .dict (NOLOAD) : { *(.bss.ram_dict) } > dict
    .bss (NOLOAD) : { _sbss = .; *(.bss*) *(COMMON) . = ALIGN(4); _ebss = .; } > sys
    _sstack = ORIGIN(stack);
    _estack = ORIGIN(stack) + LENGTH(stack);
    ASSERT(ADDR(.vtab) % 512 == 0, "vector table must be 512-byte aligned")
    ASSERT(ADDR(.dict) == 0x20003000, "the dictionary must start at 0x20003000")
    /DISCARD/ : { *(.ARM.exidx*) *(.comment) }
}
INCLUDE pico2-bioff.ld
