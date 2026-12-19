\ save.fth - SAVE, EMPTY and TURNKEY on the Pico 2, in Forth. SAVE writes the
\ dictionary image in format 2, which the boot loader checks and copies back
\ at reset (board/loader.h): a header sector, SAVE-HDR, whose first page
\ holds eight cells, and the data part, SAVE-DATA.
\   0 magic   1 format (2)   2 HERE   3 LATEST   4 length of the data
\   5 the TURNKEY xt, 0: none   6 CRC-32 of the data   7 CRC-32 of cells 0 to 6
\ The header sector is erased first and the header page written last, so a
\ SAVE cut short leaves no valid image. flash.fth includes this file after
\ kernel.fth and FLASH-PAGE ( -- n ), FLASH-ERASE ( a -- ), which erases
\ FLASH-PAGE bytes at a, and FLASH-WRITE ( src dst n -- ), whole 256-byte
\ pages. The M33 test board includes it from test/flash-m33.fth.
: KERNEL? ( -- )   \ kernel.fth must come from the firmware on the board
    'HERE @ HERE <>  'BOOTINFO 12 + @ STAMP <> OR
    ABORT" kernel.fth is not for this firmware: rebuild it" ;
\ KERNEL? is not run here: in the system block the file is built under QEMU,
\ where 'BOOTINFO holds the test board's values. Loaded from source, run it
\ after the file, as test/flash-m33.fth does.
: MAGIC ( -- x ) $464F5254 STAMP XOR ;   \ as the kernel's MAGIC (src/forth.h)

\ CRC32 ( a n -- x )  the CRC-32 of the n bytes at a, n > 0, as zlib computes
\ it: polynomial $EDB88320, reflected, inverted.
: CRC32 ( a n -- x )
    -1 SWAP 0 DO
        OVER I + C@ XOR
        8 0 DO  DUP 1 RSHIFT SWAP 1 AND NEGATE $EDB88320 AND XOR  LOOP
    LOOP NIP INVERT ;

\ TURNKEY ( xt -- )  the next SAVE records xt, which then runs once at each
\ reset, before the first prompt. 0 TURNKEY records none. Escape typed within
\ 300 ms of the reset, or safe mode, skips it.
VARIABLE BOOT-XT
: TURNKEY ( xt -- ) BOOT-XT ! ;

: SAVE ( -- )
    HERE DICT0 - 255 + -256 AND >R                  \ length, in whole pages
    R@ SAVE-SIZE > ABORT" save area full"
    SAVE-HDR FLASH-ERASE                            \ no valid header while the data changes
    R@ 0 DO SAVE-DATA I + FLASH-ERASE FLASH-PAGE +LOOP
    DICT0 SAVE-DATA R@ FLASH-WRITE
    DICT0 R@ CRC32                                  \ of the RAM copy, before the header is built at HERE
    HERE 256 -1 FILL                                \ the header, built at HERE
    MAGIC HERE !  2 HERE CELL+ !  HERE HERE 8 + !  'LATEST @ HERE 12 + !
    R> HERE 16 + !  BOOT-XT @ HERE 20 + !  HERE 24 + !
    HERE 28 CRC32 HERE 28 + !
    HERE SAVE-HDR 256 FLASH-WRITE ;
: START ( -- a )   \ where the dictionary starts, as at boot: above the RAM of the last
    DICT0 BLOCKS                 \ library block of the chain (header: magic, RAM end, ..., next at +16)
    BEGIN DUP IF DUP @ MAGIC = ELSE FALSE THEN WHILE  NIP DUP CELL+ @ SWAP 16 + @  REPEAT DROP ;
\ IRQS-OFF ( -- )  switch off every interrupt given a handler with IRQ!: EMPTY
\ frees the handlers' code. The board's own interrupts (the console) are not
\ in the table, so they stay on.
: IRQS-OFF ( -- )
    #IRQS IF #IRQS 0 DO 'IRQS I CELLS + @ IF 0 I IRQ! THEN LOOP THEN ;
: EMPTY ( -- ) IRQS-OFF SAVE-HDR FLASH-ERASE  START 'HERE !  0 'LATEST ! ;
\ UNUSED ( -- u )  the bytes left in the dictionary: its end (DICT0 + SAVE-SIZE,
\ the 48 KB that SAVE can keep) less HERE.
: UNUSED ( -- u ) DICT0 SAVE-SIZE + HERE - ;
