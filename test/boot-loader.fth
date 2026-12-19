\ boot-loader.fth - the boot loader's checks of a format 2 image (board/loader.h)
\ and TURNKEY, on the M33 test board (compare boot-loader.expect).
\ INCLUDE flash-m33.fth
EMPTY REBOOT
\ INCLUDE flash-m33.fth
: KEPT ( -- ) 111 . ;  SAVE  REBOOT
KEPT
\ a bit error in the data: reported, and the dictionary starts empty
SAVE-DATA 64 + DUP @ 1 XOR SWAP !  REBOOT
KEPT
\ a damaged header
\ INCLUDE flash-m33.fth
: KEPT ( -- ) 111 . ;  SAVE  SAVE-HDR 8 + DUP @ 4 + SWAP !  REBOOT
KEPT
\ the magic of another build
\ INCLUDE flash-m33.fth
SAVE  SAVE-HDR DUP @ 1 XOR SWAP !  REBOOT
\ kernel.fth from another build: its STAMP differs from the loader's
\ INCLUDE flash-m33.fth
'BOOTINFO 12 + DUP @ 1 XOR SWAP !
\ INCLUDE ../lib/rp2350/system/save.fth
KERNEL?
'BOOTINFO 12 + DUP @ 1 XOR SWAP !
\ TURNKEY: the word runs once at reset, before the first prompt
: HELLO ( -- ) 222 . ;  ' HELLO TURNKEY  SAVE  REBOOT
333 .
\ a TURNKEY word that fails: the prompt follows, and it does not run again
: BAD ( -- ) 444 . 1 ABORT" failed" ;  ' BAD TURNKEY  SAVE  REBOOT
555 .
0 TURNKEY  SAVE  REBOOT
666 .
EMPTY REBOOT
