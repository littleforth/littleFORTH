\ bench-board.fth - speed on the Pico 2, in processor clock cycles (150 MHz).
\ Send it straight after a reset, with nothing else sent: part 2 measures the
\ first call of a driver word, before its code is in the XIP cache.
\ SysTick counts down from $FFFFFF on the processor clock; RUN gives the cycles
\ an xt takes, less those of an empty word (B0).
DECIMAL
$FFFFFF $E000E014 !  0 $E000E018 !  5 $E000E010 !
: B0 ;
: (RUN) ( xt -- n ) $E000E018 @ SWAP EXECUTE $E000E018 @ - ;
' B0 (RUN) DROP
: RUN ( xt -- n ) (RUN) ['] B0 (RUN) - ;

\ 1. Part 1: the T5 loops (test/bench.fth), 10000 times each
: B1 10000 BEGIN 1 - DUP 0= UNTIL DROP ;
: B2 10000 0 DO I DROP LOOP ;
: SQ DUP * ;
: B3 10000 BEGIN DUP SQ DROP 1 - DUP 0= UNTIL DROP ;

\ 2. A driver word called from RAM: its first call (the code read from flash),
\ then the second (from the cache). GPIO 28 is toggled, twice in all.
: C1 28 GPIO.TOGGLE ;
: C2 28 GPIO.HIGH ;
: C3 28 GPIO.LOW ;

\ 3. GPIO.TOGGLE in the drivers block, and the same two words defined in RAM,
\ 1000 times each (an even number: GPIO 28 ends as it started)
: RPIN ( gpio -- mask ) 1 SWAP LSHIFT ;
: RTOG ( gpio -- ) RPIN SIO.GPIO_OUT_XOR ! ;
: LOOP0 1000 0 DO 28 DROP LOOP ;
: LB 1000 0 DO 28 GPIO.TOGGLE LOOP ;
: LR 1000 0 DO 28 RTOG LOOP ;

: REPORT
    CR ." first and second call (cycles):"
    CR ."   C1 GPIO.TOGGLE " ['] C1 RUN . ['] C1 RUN .
    CR ."   C2 GPIO.HIGH   " ['] C2 RUN . ['] C2 RUN .
    CR ."   C3 GPIO.LOW    " ['] C3 RUN . ['] C3 RUN .
    CR ." 1000 calls (cycles): loop alone, block word, RAM word"
    CR ."   " ['] LOOP0 RUN . ['] LB RUN . ['] LR RUN .
    CR ." 10000 loops (cycles): B1 B2 B3"
    CR ."   " ['] B1 RUN . ['] B2 RUN . ['] B3 RUN .
    CR ;
REPORT
