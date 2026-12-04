\ words.fth - Forth 2012 words that are not in the kernel: VALUE and TO,
\ DEFER and IS, CASE, and PICK. Any chip, and the host build. Load it with
\ \ INCLUDE ../../lib/words.fth  (the path from your file), or send it once
\ and SAVE. MARKER is in marker.fth, as it needs the kernel's addresses
\ from the board's kernel.fth.

\ ---- VALUE and TO ----
\ VALUE ( x "name" -- )  defines name, which leaves x. TO changes it.
: VALUE ( x "name" -- )  CREATE , DOES> @ ;

\ TO ( x "name" -- )  stores x in the value name. Inside a definition it
\ compiles the store, so that it happens when the definition runs.
: TO ( x "name" -- )
    ' >BODY STATE @ IF POSTPONE LITERAL POSTPONE ! ELSE ! THEN ; IMMEDIATE

\ ---- DEFER and IS ----
\ DEFER ( "name" -- )  defines name, which executes the word set by IS.
\ Until IS has been used, name executes ABORT. A word that calls name through
\ the deferred slot need not be compiled again when IS changes the word.
: DEFER ( "name" -- )  CREATE ['] ABORT , DOES> @ EXECUTE ;

\ DEFER! ( xt2 xt1 -- )  sets the deferred word xt1 to execute xt2.
: DEFER! ( xt2 xt1 -- )  >BODY ! ;

\ DEFER@ ( xt1 -- xt2 )  leaves the xt that the deferred word xt1 executes.
: DEFER@ ( xt1 -- xt2 )  >BODY @ ;

\ IS ( xt "name" -- )  sets the deferred word name to execute xt.
: IS ( xt "name" -- )
    STATE @ IF POSTPONE ['] POSTPONE DEFER! ELSE ' DEFER! THEN ; IMMEDIATE

\ ACTION-OF ( "name" -- xt )  leaves the xt that the deferred word name
\ executes.
: ACTION-OF ( "name" -- xt )
    STATE @ IF POSTPONE ['] POSTPONE DEFER@ ELSE ' DEFER@ THEN ; IMMEDIATE

\ ---- CASE ----
\ x CASE  a OF ... ENDOF  b OF ... ENDOF  ... ENDCASE
\ OF compares x with a; if they are equal, x is dropped, the words up to
\ ENDOF are executed, and execution continues after ENDCASE. If no OF
\ matches, the words before ENDCASE are executed with x on the stack, and
\ ENDCASE drops x. At compile time the stack holds the branch of each ENDOF,
\ with the count of them on top.
: CASE ( -- 0 )  0 ; IMMEDIATE
: OF ( n -- orig n+1 )
    1+ >R  POSTPONE OVER POSTPONE = POSTPONE IF POSTPONE DROP  R> ; IMMEDIATE
: ENDOF ( orig1 n -- orig2 n )  >R POSTPONE ELSE R> ; IMMEDIATE
: ENDCASE ( orig1 .. origN N -- )
    POSTPONE DROP  BEGIN ?DUP WHILE >R POSTPONE THEN R> 1- REPEAT ; IMMEDIATE

\ ---- PICK ----
\ PICK ( xu .. x1 x0 u -- xu .. x1 x0 xu )  copies the item u below the top
\ to the top: 0 PICK is DUP, 1 PICK is OVER. Each level keeps one item on the
\ return stack, so u must be less than the depth of the return stack allows.
: PICK ( u -- x )
    ?DUP IF SWAP >R 1- RECURSE R> SWAP ELSE DUP THEN ;
