\ checks.fth - error checks left out of LEAN builds (the smallest boards).
\ Data stack underflow inside a compiled word: reported as ?-4, nothing past
\ the stack written (guard cells above it).
: UU DROP DROP 1 ; UU
DEPTH . 1 2 + .
\ Mismatched control structures: ?-22, nothing patched, nothing left behind.
5 : M1 THEN ;
DEPTH .
: M2 IF ;
DEPTH .
: M3 0 DO ;
DEPTH .
: M4 BEGIN 1 IF AGAIN ;
DEPTH .
: M5 3 0 DO I . LOOP 1 IF 2 ELSE 3 THEN . ; M5
\ BASE outside 2..36: ?-24 when a number is printed, and BASE is back to 10.
1 0 BASE ! .
BASE @ .
\ >IN outside the line is taken as its end: the rest of the line is skipped.
-5 >IN ! 7 .
1000 >IN ! 8 .
9 .
\ LSHIFT and RSHIFT by 32 or more: 0, the same on the host and the target.
1 32 LSHIFT . 1 31 LSHIFT 31 RSHIFT . -1 32 RSHIFT . 1 256 LSHIFT .
\ QUIT: no message, the rest of the line skipped, the stack kept.
11 22 QUIT 33 .
DEPTH . 2DROP
