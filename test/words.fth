\ words.fth - lib/words.fth: VALUE TO DEFER IS CASE PICK (compare words.expect).
\ INCLUDE ../lib/words.fth
\ VALUE and TO, outside and inside a definition
5 VALUE V  V .
7 TO V  V .
: SET-V ( x -- ) TO V ;  9 SET-V  V .
\ DEFER and IS; a word compiled before IS follows the change
DEFER GREET
: HELLO ( -- ) 1 . ;  : BYE ( -- ) 2 . ;
: TWICE ( -- ) GREET GREET ;
' HELLO IS GREET  TWICE
' BYE IS GREET  TWICE
: USE-HELLO ( -- ) ['] HELLO IS GREET ;  USE-HELLO GREET
ACTION-OF GREET ' HELLO = .
: GET ( -- xt ) ACTION-OF GREET ;  GET ' HELLO = .
' BYE ' GREET DEFER!  ' GREET DEFER@ ' BYE = .
\ an unset DEFER executes ABORT, which empties the stack and ends the line
DEFER UNSET  11 22 UNSET
DEPTH .
\ CASE: a match, no match with a default, and nested
: KIND ( n -- ) CASE 1 OF 10 . ENDOF 2 OF 20 . ENDOF 99 . ENDCASE ;
1 KIND 2 KIND 3 KIND DEPTH .
: NEST ( a b -- ) SWAP CASE 1 OF CASE 5 OF 15 . ENDOF 0 . ENDCASE ENDOF DROP 77 . ENDCASE ;
1 5 NEST 1 6 NEST 2 5 NEST DEPTH .
\ PICK
10 20 30  0 PICK . 1 PICK . 2 PICK .  DEPTH .  2DROP DROP
