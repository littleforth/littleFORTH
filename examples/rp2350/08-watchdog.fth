\ 08-watchdog.fth - Pico 2: the watchdog resets the board if the program
\ stops kicking it.
\
\ Wiring: LED  GP15 to an LED and 330 ohms to GND
\
\ Use:  SAVE    first: the reset empties the dictionary, and SAVE keeps
\               these words in flash for after it.
\       GUARD   kicks the watchdog every 100 ms for 5 s while the LED
\               flashes, then stops kicking: 2 s later the board resets.
\       WHY     after the reset, says why the board last reset.
\
\ The watchdog pauses while the debugger has the CPU halted.

\ INCLUDE watchdog.fth
\ INCLUDE gpio.fth
\ INCLUDE timer.fth

15 CONSTANT LED

\ Start a 2000 ms watchdog and keep it fed for 5 s, then stop feeding it.
: GUARD ( -- )
    TIMER0.INIT  LED GPIO.OUT
    2000 WATCHDOG.START
    50 0 DO
        WATCHDOG.KICK
        LED GPIO.TOGGLE
        100 MS
    LOOP
    LED GPIO.LOW
    CR ." no more kicks: the board resets in 2 s"
;

\ Print the reason for the last reset.
: WHY ( -- )
    CR  WATCHDOG.WHY
    DUP 1 =  IF  ." the watchdog timed out"  THEN
    DUP 2 =  IF  ." the watchdog was forced"  THEN
    0=  IF  ." not the watchdog"  THEN
;
