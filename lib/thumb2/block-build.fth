\ block-build.fth - builds a Thumb-2 library block (dev/design/architecture-design.md
\ s.2.4; the ARMv6-M builder is lib/block-build.fth). Loaded only for the build,
\ on the M33 test board under QEMU, which has the Pico 2's memory layout, after
\ its kernel.fth. tools/blockbuild.py sets HERE above block RAM first, then
\ sends this file, "base size ram bram next BLOCK-BEGIN", the files, and
\ BLOCK-END. The blocks form a chain (src/forth.h): next is the address of the
\ next block's header, 0: none; ram is where this block's RAM starts (DICT0
\ for the first block, the end of the previous block's RAM otherwise).
\ While building: code goes to the block area at HERE with no headers; each
\ word's name goes to the name table; VARIABLE, BUFFER: and CREATE ... ALLOT
\ get addresses in block RAM. Values the files store in block RAM while they
\ load are kept as the block's RAM image, which the kernel copies at boot.
\ The kernel's : and CREATE make each word, with their header put in a scratch spot (BB-SCR) and dropped when the word is done.
\ The table grows in the SAVE area (RAM under QEMU), where the kernel's find
\ searches it ('BLKTAB).
\ Calls into the kernel: the kernel is out of BL reach of the block, so the
\ kernel's cg_call runs BB-FAR ('FARXT), which gives an 8-byte veneer,
\ ldr pc,[pc,#0] and the address, one per kernel word, placed down from the
\ block area's top. tools/blockbuild.py later maps each veneer's address to
\ the Pico 2's address of the same kernel word.
\ Defining words: a block word that makes words (it compiles CREATE, CONSTANT,
\ VARIABLE or :) gets a RAM word of its name, BB-WRAP, which runs it at the top
\ level with HERE in the scratch spot, then moves the word it made into the
\ block (BB-RUN): a CREATE word with its data and DOES> branch, or a CONSTANT.
\ This file's own words are named BB-..., so no block word is shadowed.

' ; CONSTANT BB-K;                 \ the kernel's : ; IMMEDIATE and POSTPONE:
' : CONSTANT BB-K:                 \ the words at the end of this file replace them
' IMMEDIATE CONSTANT BB-KIMM
' POSTPONE CONSTANT BB-KPOST
SAVE-HDR $4000 + CONSTANT BB-SCR   \ the kernel's header for the word being built (within B.W reach of the block)
VARIABLE BB-F      \ the word's code, in the block
VARIABLE BB-L0     \ 'LATEST before its header
VARIABLE BB-TB     \ the table's end (its 0)
VARIABLE BB-REC    \ the last record, for IMMEDIATE
VARIABLE BB-RAM    \ the next free block RAM
VARIABLE BB-RTOP   \ block RAM's end
VARIABLE BB-SIZE   \ the block area's size
VARIABLE BB-T      \ the table, after the code
VARIABLE BB-LINK   \ the newest header before the words that stay visible
VARIABLE BB-VT     \ the lowest veneer
VARIABLE BB-VN     \ veneers made
CREATE BB-VL 128 CELLS ALLOT      \ pairs: kernel xt, its veneer
VARIABLE BB-DEF    \ the word being compiled makes words
VARIABLE BB-RH     \ the RAM dictionary's HERE, for the BB-WRAP words
VARIABLE BB-BASE   \ the block's start: its header
VARIABLE BB-NEXT   \ the next block's header, for this one's
VARIABLE BB-R0     \ block RAM's start
VARIABLE BB-CR     \ the last word was made by CREATE at the top level, with no data yet
VARIABLE BB-I      \ the RAM image, after the table
VARIABLE BB-S  VARIABLE BB-H1  VARIABLE BB-H2  VARIABLE BB-C  VARIABLE BB-N  VARIABLE BB-W

: BB-MAGIC ( -- x ) $464F5254 STAMP XOR ;   \ as the kernel's (src/forth.h)
: BB-ZERO? ( a n -- f )   \ all n bytes at a are 0
    BEGIN DUP WHILE 1- 2DUP + C@ IF 2DROP FALSE EXIT THEN REPEAT 2DROP TRUE ;
: BB-INBLK? ( a -- f ) BB-BASE @ - BB-SIZE @ U< ;

\ B.W at a: read its destination, write it (as cg_thumb.c's put_t4)
: BB-T4@ ( a -- dest )
    DUP H@ BB-H1 !  DUP 2 + H@ BB-H2 !
    BB-H1 @ 10 RSHIFT 1 AND BB-S !
    BB-H2 @ 13 RSHIFT 1 AND BB-S @ XOR 1 XOR 23 LSHIFT
    BB-H2 @ 11 RSHIFT 1 AND BB-S @ XOR 1 XOR 22 LSHIFT OR
    BB-H1 @ $3FF AND 12 LSHIFT OR  BB-H2 @ $7FF AND 2* OR
    BB-S @ IF $FF000000 OR THEN  + 4 + ;
: BB-T4! ( dest a -- )
    TUCK - 4 -                                   ( a off )
    DUP 24 RSHIFT 1 AND BB-S !
    DUP 23 RSHIFT 1 AND 1 XOR BB-S @ XOR 13 LSHIFT
    OVER 22 RSHIFT 1 AND 1 XOR BB-S @ XOR 11 LSHIFT OR
    OVER 1 RSHIFT $7FF AND OR $9000 OR           ( a off h2 )
    SWAP 12 RSHIFT $3FF AND BB-S @ 10 LSHIFT OR $F000 OR   ( a h2 h1 )
    ROT DUP >R H!  R> 2 + H! ;

\ the kernel's hook: a veneer for a call from the block to the kernel
: BB-FAR ( xt -- veneer )
    DUP DICT0 U< 0= ABORT" a word in RAM called from the block"
    BB-VL BEGIN DUP BB-VL BB-VN @ 2* CELLS + U< WHILE
        2DUP @ = IF NIP CELL+ @ EXIT THEN  2 CELLS +  REPEAT DROP
    BB-VN @ 64 = ABORT" more than 64 veneers"
    -8 BB-VT +!  $F000F8DF BB-VT @ !  DUP BB-VT @ CELL+ !    \ ldr.w pc,[pc,#0]; .word xt
    BB-VL BB-VN @ 2* CELLS +  TUCK !  BB-VT @ SWAP CELL+ !  1 BB-VN +!  BB-VT @ ;

\ one word: its code at BB-F, its header in BB-SCR, then a table record
: BB-FULL? ( -- ) HERE BB-VT @ U< 0= ABORT" the block is full" ;
: BB-BEGIN ( -- ) 0 BB-CR !  ALIGN BB-FULL?  HERE BB-F !  'LATEST @ BB-L0 !  BB-SCR 'HERE ! ;
: BB-C, ( c -- ) BB-TB @ C!  1 BB-TB +! ;
VARIABLE BB-P
: BB-SAME ( a1 a2 n -- f )   \ n bytes alike
    BEGIN DUP WHILE  1- >R  OVER C@ OVER C@ <> IF R> DROP 2DROP FALSE EXIT THEN
    1+ SWAP 1+ SWAP R>  REPEAT DROP 2DROP TRUE ;
: BB-DUP? ( -- f )   \ the name in BB-SCR is in the table already (the kernel would find the first)
    SAVE-HDR BB-P !
    BEGIN BB-P @ C@ WHILE
        BB-P @ C@ BB-SCR 4 + C@ 31 AND =
        IF BB-P @ 1+ BB-SCR 5 + BB-P @ C@ BB-SAME IF TRUE EXIT THEN THEN
        BB-P @ C@ 4 + BB-P +!
    REPEAT FALSE ;
: BB-RECORD ( -- )   \ len, name, xt less the block's start (u16), flags 0; then the end 0
    BB-DUP? IF BB-SCR 5 + BB-SCR 4 + C@ 31 AND TYPE  TRUE ABORT"  is defined twice in the block" THEN
    BB-TB @ BB-REC !  BB-SCR 4 + C@ 31 AND  DUP BB-C,
    BB-SCR 5 + BB-TB @ ROT DUP BB-TB +! MOVE
    BB-F @ 1+ BB-BASE @ -  DUP $10000 U< 0= ABORT" out of the name table's reach"
    DUP BB-C,  8 RSHIFT BB-C,  0 BB-C,  0 BB-TB @ C! ;
: BB-DONE ( -- ) BB-RECORD  BB-L0 @ 'LATEST !  BB-FULL? ;   \ the scratch header goes
CREATE BB-STR 48 ALLOT
: BB-WRAPPER ( -- )   \ the word just built makes words: "BB-WRAP name" in RAM
    'HERE @ >R  BB-RH @ 'HERE !
    S" BB-WRAP " BB-STR SWAP MOVE
    BB-SCR 4 + C@ 31 AND >R  BB-SCR 5 + BB-STR 8 + R@ MOVE
    BB-F @ 1+  BB-STR R> 8 + EVALUATE
    HERE BB-RH !  R> 'HERE ! ;
: BB-: ( "name" -- ) 0 BB-DEF !  BB-BEGIN  BB-K: EXECUTE  BB-F @ 'HERE !  $00 C, $B5 C, ;   \ push {lr}
: BB-; ( -- ) BB-K; EXECUTE  BB-DONE  BB-DEF @ IF BB-WRAPPER THEN  0 BB-DEF ! ;
: BB-IMM ( -- ) BB-REC @ DUP C@ + 3 +  DUP C@ 1 OR SWAP C! ;

\ a word made by a block word run at the top level: moved from BB-SCR to BB-F
: BB-MOVE ( -- )
    BB-C @ BB-F @ BB-N @ MOVE
    BB-C @ H@ $F845 = IF   \ CREATE's code: the body's address, and DOES>'s branch
        BB-C @ 12 + @ BB-C @ 16 + <> ABORT" a CREATE word with its body elsewhere"
        BB-F @ 16 + BB-F @ 12 + !
        BB-C @ 6 + H@ $4770 <> IF BB-C @ 6 + BB-T4@ BB-F @ 6 + BB-T4! THEN
    ELSE BB-C @ H@ $B500 <> BB-N @ 20 U< 0= OR
        ABORT" a block word makes only CREATE and CONSTANT words at the top level"
    THEN  BB-F @ BB-N @ + 'HERE ! ;
: BB-RUN ( xt -- )
    BB-BEGIN  EXECUTE
    'LATEST @ DUP BB-L0 @ = ABORT" no word was made"
    DUP @ BB-L0 @ <> ABORT" more than one word was made"
    DUP BB-SCR <> ABORT" the word was not made at the scratch spot"
    DUP 4 + C@ 31 AND 5 + + 3 + -4 AND  DUP BB-C !  HERE SWAP - BB-N !
    BB-MOVE  BB-DONE ;

: BLOCK-BEGIN ( base size ram bram next -- )   \ the block's start and size; its RAM's start and most
    BB-NEXT !  OVER + BB-RTOP !  DUP BB-RAM !  BB-R0 !
    DUP BB-SIZE !  OVER + BB-VT !  DUP BB-BASE !  0 BB-VN !  0 BB-CR !
    DUP @ ABORT" the block area is not empty"
    HERE BB-RTOP @ U< ABORT" block RAM would overlap this file's words"
    SAVE-HDR BB-TB !  0 SAVE-HDR C!
    DUP 32 0 FILL  BB-MAGIC OVER !  SAVE-HDR OVER 8 + !  DUP 'BLKTAB !   \ a header for the build: find searches the table
    'LATEST @ BEGIN DUP @ BB-LINK @ <> WHILE @ REPEAT  0 SWAP !
    HERE BB-RH !  ['] BB-FAR 'FARXT !
    32 + 'HERE ! ;   \ after the 32-byte header

: BB-.B ( c -- ) 0 <# # # #> TYPE ;
: BB-DUMP ( -- )   \ BLK-LEN n, then lines "BLK " and 32 bytes in hex: the whole block area
    CR ." BLK-CODE " BB-T @ BB-BASE @ - .  ." BLK-VENEERS " BB-VN @ .  ." BLK-RAM " BB-RAM @ BB-R0 @ - .
    CR ." BLK-LEN " BB-SIZE @ .
    BASE @ >R HEX  BB-BASE @
    BEGIN DUP BB-BASE @ BB-SIZE @ + U< WHILE  CR ." BLK " 32 0 DO DUP I + C@ BB-.B LOOP 32 +  REPEAT
    DROP CR R> BASE ! ;
: BB-END ( -- )
    'IRQS #IRQS CELLS BB-ZERO? 0= ABORT" IRQ! run while loading"
    ALIGN HERE BB-T !  BB-TB @ 1+ SAVE-HDR -  >R
    BB-T @ R@ + ALIGNED BB-I !                                  \ the RAM image, after the table
    BB-VT @ BB-I @ BB-RAM @ + BB-R0 @ - U< ABORT" the block is full"
    SAVE-HDR BB-T @ R@ MOVE  BB-R0 @ BB-I @ BB-RAM @ BB-R0 @ - MOVE
    BB-BASE @ >R  BB-MAGIC R@ !  BB-RAM @ R@ 4 + !  BB-T @ R@ 8 + !
    BB-NEXT @ R@ 16 + !  BB-R0 @ R@ 20 + !  BB-I @ R@ 24 + !  R> 12 +  R@ SWAP !   \ the table's length
    SAVE-HDR R> 0 FILL  0 'FARXT !
    BB-DUMP ;

\ the defining words, as the block needs them
: BB-CONSTANT ( x "name" -- ) >R BB-: R> POSTPONE LITERAL BB-; ;   \ x off the stack: the kernel checks its depth at ;
: BB-BUFFER: ( n "name" -- ) BB-RAM @ BB-CONSTANT  ALIGNED BB-RAM +!
    BB-RTOP @ BB-RAM @ U< ABORT" block RAM full" ;
: BB-CREATE ( "name" -- )   \ the kernel's CREATE code (16 B), moved to BB-F
    BB-BEGIN CREATE  HERE 16 - BB-F @ 16 MOVE
    BB-F @ 16 + DUP BB-F @ 12 + !  'HERE !  BB-DONE  TRUE BB-CR ! ;
: BB-ALLOT ( n -- )   \ straight after CREATE: the space is in block RAM, as VARIABLE's
    BB-CR @ HERE BB-F @ 16 + = AND 0= ABORT" ALLOT in a block: only straight after CREATE"
    BB-F @ 12 + DUP @ BB-INBLK? IF BB-RAM @ SWAP ! ELSE DROP THEN
    ALIGNED BB-RAM +!  BB-RTOP @ BB-RAM @ U< ABORT" block RAM full" ;
: BB-NO ( -- ) TRUE ABORT" not inside a definition in a block" ;
: BB-POSTPONE ( "name" -- )   \ a builder word's name means the kernel's word
    >IN @ BB-N !  BL WORD DUP BB-W ! FIND
    DUP 0= IF 2DROP BB-N @ >IN ! BB-KPOST EXECUTE EXIT THEN
    OVER DICT0 U< 0= IF   \ a word in RAM: the builder's; find the kernel's
        2DROP  'LATEST @ >R  'BLKTAB @ >R  0 'LATEST !  0 'BLKTAB !
        BB-W @ FIND  R> 'BLKTAB !  R> 'LATEST !
        1 <> ABORT" POSTPONE in a block: only an immediate kernel word"
        COMPILE, EXIT THEN
    1 = IF COMPILE, EXIT THEN
    BB-INBLK? 0= ABORT" POSTPONE in a block: of a kernel word that is not immediate"
    BB-N @ >IN !  BB-KPOST EXECUTE ;

\ Only the words below stay visible while the files load: BLOCK-BEGIN cuts
\ the RAM dictionary's chain under them, so no file finds kernel.fth or a
\ BB- word in RAM (block code calling the builder would fail on the board).
\ The defining words are immediate: inside a definition they compile the
\ kernel's own, and mark the word being compiled as one that makes words.
'LATEST @ BB-LINK !
: BLOCK-END ( -- ) BB-END ;
: BB-WRAP ( xt "name" -- ) CREATE , IMMEDIATE
    DOES> @ STATE @ IF COMPILE, TRUE BB-DEF ! EXIT THEN BB-RUN ;
: CONSTANT  STATE @ IF ['] CONSTANT COMPILE, TRUE BB-DEF ! EXIT THEN BB-CONSTANT ; BB-KIMM EXECUTE
: VARIABLE  STATE @ IF ['] VARIABLE COMPILE, TRUE BB-DEF ! EXIT THEN 4 BB-BUFFER: ; BB-KIMM EXECUTE
: CREATE    STATE @ IF ['] CREATE COMPILE, TRUE BB-DEF ! EXIT THEN BB-CREATE ; BB-KIMM EXECUTE
: BUFFER:   STATE @ IF BB-NO THEN BB-BUFFER: ; BB-KIMM EXECUTE
: 2VARIABLE STATE @ IF BB-NO THEN 8 BB-BUFFER: ; BB-KIMM EXECUTE
: ALLOT     STATE @ IF ['] ALLOT COMPILE, EXIT THEN BB-ALLOT ; BB-KIMM EXECUTE
: RECURSE ( -- ) BB-F @ 1+ COMPILE, ; BB-KIMM EXECUTE
: IMMEDIATE ( -- ) STATE @ IF ['] IMMEDIATE COMPILE, EXIT THEN BB-IMM ; BB-KIMM EXECUTE
: POSTPONE ( "name" -- ) BB-POSTPONE ; BB-KIMM EXECUTE
: ['] ( "name" -- ) ' DUP DICT0 U< OVER BB-INBLK? 0= AND ABORT" ['] of a kernel word in a block"
    POSTPONE LITERAL ; BB-KIMM EXECUTE
\ last: from here on : and ; are these, so each ends with the kernel's ;
: ; ( -- ) BB-; [ BB-K; EXECUTE BB-KIMM EXECUTE
: : ( "name" -- ) STATE @ IF BB-K: COMPILE, TRUE BB-DEF ! EXIT THEN BB-: [ BB-K; EXECUTE BB-KIMM EXECUTE
