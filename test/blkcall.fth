\ blkcall.fth - calls from RAM to a word in flash, out of BL reach (M33 test
\ board, the Pico 2 layout): BL call_blk and a halfword (cg_thumb.c). A word
\ is placed by hand at 0x1000_7000, where the Pico 2's assembler block starts:
\ str r6,[r5,#-4]!  movs r6,#42  bx lr
HEX 6D04F845 10007000 !  4770262A 10007004 !  DECIMAL
: T [ $10007001 COMPILE, ] ;  T .
: T2 T 1+ ;  T2 .
\ the call is bl call_blk (4 B), then (xt - 0x1000_0000) / 2 = $3800
' T -2 AND 6 + @ $FFFF AND HEX . DECIMAL
\ a call out of reach and outside the block's 128 KB is refused
: BAD [ $10100001 COMPILE, ] ;
\ a DOES> branch from a word in RAM to code in the block is out of B.W reach:
\ it goes through does_blk, with (code - 0x1000_0000) / 2 at +10 (a defining
\ word of the block, run on the board). DOES> code at 0x1000_7008: ldr r6,[r6]  bx lr
HEX 47706836 10007008 !  DECIMAL
CREATE X  77 ,  $10007008 (DOES>)
X .
: Z X 1+ ;  Z .
' X -2 AND 10 + @ $FFFF AND HEX . DECIMAL
\ DOES> code outside the block's 128 KB is refused
CREATE Y  $10100000 (DOES>)
1 2 + .
