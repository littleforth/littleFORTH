\ kernel.fth - addresses in the pico2 kernel, made by tools/kernel_fth.py
\ from the build. Do not edit: rebuild the kernel and run the tool again.
$20003000 CONSTANT DICT0      \ start of the dictionary
$1000C000 CONSTANT SAVE-HDR   \ SAVE's header sector, 4 KB; the boot loader checks it
$1000D000 CONSTANT SAVE-DATA  \ SAVE's data: the dictionary image
$0000C000 CONSTANT SAVE-SIZE  \ the data part's size in bytes
$20000674 CONSTANT 'BOOTINFO  \ what the loader passes: HERE LATEST boot-xt STAMP
$2000025C CONSTANT 'HERE      \ the kernel's HERE
$20000260 CONSTANT 'LATEST    \ the newest word's header
$D1745484 CONSTANT STAMP      \ the kernel build's ID, in SAVE's magic
$10007000 CONSTANT BLOCKS     \ the library block's header, 0: none
$20000270 CONSTANT 'BLKTAB    \ the block's name table that find searches, 0: none
$10000000 CONSTANT KBASE      \ a block's name table holds xt less KBASE
$20000160 CONSTANT 'IRQS      \ IRQ!'s table of xts
$00000034 CONSTANT #IRQS      \ its length in cells
$20000274 CONSTANT 'FARXT     \ the block builder's veneer word, called by the kernel for a call out of BL reach
