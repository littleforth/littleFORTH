\ marker.fth - MARKER (lib/marker.fth) on the M33 test board (compare marker.expect).
\ INCLUDE flash-m33.fth
\ INCLUDE ../lib/marker.fth
: KEEP ( -- ) 1 . ;
VARIABLE BEFORE  HERE BEFORE !
MARKER FORGET-ME
: GONE ( -- ) 2 . ;  VARIABLE GV
: TICK ( -- ) ;  ' TICK 5 IRQ!  'IRQS 5 CELLS + @ 0<> .
FORGET-ME
HERE BEFORE @ = .  'IRQS 5 CELLS + @ .
KEEP
GONE
FORGET-ME
\ the space is used again
: AGAIN ( -- ) 3 . ;  AGAIN
