\ marker.fth - MARKER, which removes the words defined after it. It needs the
\ kernel's addresses ('HERE 'LATEST 'IRQS #IRQS), from the board's kernel.fth.
\ On the Pico 2 the file is compiled into the firmware (the system block), so
\ MARKER is present from the first boot. On a board whose flash.fth loads kernel.fth, load it after:
\   \ INCLUDE flash.fth
\   \ INCLUDE ../../marker.fth   (the path from the drivers folder)

\ IRQS-FROM ( a -- a )  switch off every interrupt whose handler is at or
\ above a: MARKER frees that code.
: IRQS-FROM ( a -- a )
    #IRQS IF #IRQS 0 DO 'IRQS I CELLS + @ OVER U< 0= IF 0 I IRQ! THEN LOOP THEN ;

\ MARKER ( "name" -- )  defines name, which, when executed, removes itself
\ and every word defined after it, and frees their space. Interrupts whose
\ handlers are removed are switched off first. A dictionary saved in flash
\ is not changed until the next SAVE.
: MARKER ( "name" -- )
    'LATEST @ HERE CREATE , ,
    DOES> DUP CELL+ @ 'LATEST !  @ IRQS-FROM 'HERE ! ;
