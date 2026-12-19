\ call.fth - CALL ( a b c d fn -- r ) calls a C function (AAPCS): a to d in r0
\ to r3, its result from r0. Machine code, so no assembler is needed. After the
\ push { lr } that : compiles:
\ push { r4 }  mov ip,r6  ldr r3,[r5]  ldr r2,[r5,#4]  ldr r1,[r5,#8]
\ ldr r0,[r5,#12]  adds r5,#16  blx ip  mov r6,r0  pop { r4 }
\ and ; compiles pop { pc }. r4 is pushed only to keep the stack 8-byte aligned.
\ No ALLOT, so the same file builds into a library block (lib/rp2350/system.list).
: CALL [ $10 C, $B4 C, $682B46B4 , $68A9686A , $351068E8 , $460647E0 , $10 C, $BC C, ] ;
