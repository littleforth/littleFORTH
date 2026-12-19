\ flash.fth - FLASH-ERASE and FLASH-WRITE on the Pico 2, through the boot ROM's
\ flash routines, for SAVE and EMPTY (save.fth). Part of the system block in
\ flash (dev/design/architecture-design.md s.2.9); it may also be loaded from
\ source, and then overrides the block's words.
\ The ROM routines run with XIP off, and no code may be fetched from flash
\ meanwhile. Only FLASH-OP runs in that time: machine code in RAM, which calls
\ nothing in flash. FLASH-ERASE and FLASH-WRITE prepare its arguments in flash.
\ INCLUDE kernel.fth
\ INCLUDE ../../thumb2/call.fth
: ROM ( c1 c2 -- fn ) 8 LSHIFT OR 4 0 0 $16 H@ CALL ;   \ the boot ROM's lookup

\ 'FLASH-OP ( -- a )  FLASH-OP's code, 44 B, then the addresses of four ROM
\ routines, 16 B. In RAM: in block RAM when built into the block, where the
\ kernel copies it at boot (src/interp.c). FLASH-OP ( a b c d fn -- r ) calls
\ fn with a to d in r0 to r3 (as CALL does), with interrupts off, and with XIP
\ off around the call:
\   push {r4, r7, lr}   cpsid i            mov r4, r6          adr r7, roms
\   ldr r0, [r7]        blx r0             (connect_internal_flash)
\   ldr r0, [r7, #4]    blx r0             (flash_exit_xip)
\   ldr r3, [r5]        ldr r2, [r5, #4]   ldr r1, [r5, #8]    ldr r0, [r5, #12]
\   adds r5, #16        blx r4             mov r6, r0
\   ldr r0, [r7, #8]    blx r0             (flash_flush_cache)
\   ldr r0, [r7, #12]   blx r0             (flash_enter_cmd_xip)
\   cpsie i             pop {r4, r7, pc}   nop
\   roms: four cells, 0 until ROMS fills them
\ Interrupts are off meanwhile: a handler that failed with XIP off would leave
\ it off, and every later read of flash would fault. They are on after, even if
\ they were off before.
CREATE 'FLASH-OP 60 ALLOT
$B672B590 'FLASH-OP !        $A7094634 'FLASH-OP 4 + !    $47806838 'FLASH-OP 8 + !
$47806878 'FLASH-OP 12 + !   $686A682B 'FLASH-OP 16 + !   $68E868A9 'FLASH-OP 20 + !
$47A03510 'FLASH-OP 24 + !   $68B84606 'FLASH-OP 28 + !   $68F84780 'FLASH-OP 32 + !
$B6624780 'FLASH-OP 36 + !   $BF00BD90 'FLASH-OP 40 + !
0 'FLASH-OP 44 + !  0 'FLASH-OP 48 + !  0 'FLASH-OP 52 + !  0 'FLASH-OP 56 + !
: FLASH-OP ( a b c d fn -- r ) 'FLASH-OP 1 OR EXECUTE ;
VARIABLE ROM-ERASE  VARIABLE ROM-PROGRAM
\ ROMS ( -- )  finds the ROM routines the first time it runs: not while the
\ file loads, since the block is built under QEMU, which has no RP2350 ROM.
: ROMS ( -- )
    'FLASH-OP 44 + @ IF EXIT THEN
    $49 $46 ROM 'FLASH-OP 44 + !   $45 $58 ROM 'FLASH-OP 48 + !     \ IF, EX
    $46 $43 ROM 'FLASH-OP 52 + !   $43 $58 ROM 'FLASH-OP 56 + !     \ FC, CX
    $52 $45 ROM ROM-ERASE !        $52 $50 ROM ROM-PROGRAM ! ;      \ RE, RP
4096 CONSTANT FLASH-PAGE   \ what FLASH-ERASE erases: one 4 KB sector
: FLASH-ERASE ( a -- ) ROMS $10000000 - 4096 65536 $D8 ROM-ERASE @ FLASH-OP DROP ;
: FLASH-WRITE ( src dst n -- ) ROMS >R $10000000 - SWAP R> 0 ROM-PROGRAM @ FLASH-OP DROP ;
\ INCLUDE save.fth
\ REBOOT-SAFE ( -- )  resets the chip in safe mode: the boot loader skips the
\ saved image, which stays in flash, and the dictionary starts empty. The
\ request is in WATCHDOG.SCRATCH0, which keeps its value through the system
\ reset REBOOT makes (board/pico2.c reads it). The watchdog trigger is not
\ used: with PSM.WDSEL at 0 it resets nothing, and with WDSEL set as the SDK
\ sets it the Pico 2 did not come back, even to the debugger (2026-12-02).
: REBOOT-SAFE ( -- )  $5AFEB007 $400D800C !  REBOOT ;   \ WATCHDOG.SCRATCH0
\ REBOOT-BOOTSEL ( -- )  restarts the chip into its USB boot drive (BOOTSEL), to
\ copy a new firmware onto it without the probe or the BOOTSEL button: the boot
\ ROM's reboot ('R','B', RP2350 datasheet 5.4.8.24) with REBOOT_TYPE_BOOTSEL
\ ($0002) and NO_RETURN_ON_SUCCESS ($0100), after 10 ms; p0 = 0 keeps both the
\ drive and PICOBOOT.
: REBOOT-BOOTSEL ( -- )  $102 10 0 0 $52 $42 ROM CALL DROP ;
