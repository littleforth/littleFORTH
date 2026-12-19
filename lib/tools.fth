\ tools.fth - programming tools that are not in the kernel. Any chip.
\ Load it with  \ INCLUDE ../../lib/tools.fth  (the path from your file), or
\ send it once and SAVE. On the Pico 2 it is compiled into the firmware (the
\ system block, lib/rp2350/system.list), so .S is present from the first boot.

\ (.S) ( xn .. x1 n -- xn .. x1 )  print the top n cells, deepest first,
\ and leave them as they were: each level keeps one cell on the return stack.
: (.S) ( n -- )
    ?DUP IF SWAP >R 1- RECURSE R> DUP . THEN ;

\ .S ( -- )  show the stack without changing it:  <2> 3 4
: .S ( -- )
    [CHAR] < EMIT DEPTH 0 <# #S #> TYPE [CHAR] > EMIT SPACE DEPTH (.S) ;
