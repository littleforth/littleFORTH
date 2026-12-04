\ 07-random.fth - Pico 2: random numbers from the hardware TRNG.
\
\ Wiring: LED  GP15 to an LED and 330 ohms to GND
\
\ Use:  10 DICE      ten throws of a die.
\       20 SPARKLE   the LED flashes 20 times at random moments.
\       TRNG.RANDOM U.   a random 32-bit number.
\
\ TRNG.CHOOSE ( n -- u ) gives 0 to n-1. The numbers suit seeds, IDs and
\ games; on their own they are not for cryptographic keys.

\ INCLUDE trng.fth
\ INCLUDE gpio.fth
\ INCLUDE timer.fth

15 CONSTANT LED

\ One throw: 1 to 6.
: THROW-DIE ( -- n )  6 TRNG.CHOOSE 1+ ;

\ n throws, printed.
: DICE ( n -- )
    TRNG.INIT
    ?DUP  IF
        0 DO  THROW-DIE .  LOOP
    THEN
;

\ n short flashes, each after a random pause of 50 to 549 ms.
: SPARKLE ( n -- )
    TRNG.INIT  TIMER0.INIT  LED GPIO.OUT
    ?DUP  IF
        0 DO
            500 TRNG.CHOOSE 50 + MS
            LED GPIO.HIGH  30 MS  LED GPIO.LOW
        LOOP
    THEN
;
