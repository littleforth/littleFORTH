\ drvblock.fth - the chain of library blocks on the M33 test board: the
\ assembler block at 0x1000_7000 and the drivers block at 0x1001_9000
\ (tools/blockbuild.py rp2350 asm, drivers), loaded by QEMU (FORTH_BLOCK).
\ HERE starts above the drivers' RAM, which follows the assembler's
HEX HERE U. DECIMAL
\ a driver word is found in the drivers block, an assembler word in its own
' GPIO.HIGH $10019000 - $6000 U< .
' adds, $10007000 - $5000 U< .
\ values set while i2c.fth loaded: copied from the block's RAM image at boot
I2C.TIMEOUT @ .
\ CREATE T.XT 8 CELLS ALLOT: its space is in RAM, zero, and can be written
T.XT $20003024 - $10C U< .
T.XT 7 CELLS + @ .
5 T.XT !  T.XT @ .  0 T.XT !
\ words in RAM call both blocks through call_blk
: Z I2C.TIMEOUT @ 1+ ;  Z .
CODE 3+ tos tos 3 adds, ret, END-CODE  4 3+ .
\ a defining word of the assembler block, run here: its word is in RAM and
\ reaches the DOES> code in flash through does_blk (cmn r1, r2: one halfword)
8 $42C0 test: mytst,  HERE  r1 r2 mytst,  HERE SWAP - .  HERE 2 - H@ HEX . DECIMAL
