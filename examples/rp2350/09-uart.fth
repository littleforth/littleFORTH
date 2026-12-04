\ 09-uart.fth - Pico 2: a serial port (UART1), tested by looping it back.
\
\ Wiring: TX  GP4 joined to GP5 (RX), with one wire. For a real device,
\             GP4 to its RX, GP5 to its TX, and GND to its GND.
\
\ Use:  LOOPBACK   sends "hello" and prints what comes back: hello
\       BUFFERED   the same, received by interrupt into a 64-byte ring.
\
\ UART0 is the console, so programs use UART1. The format is 8N1;
\ UART1.FORMAT ( bits parity stop -- ) changes it.

\ INCLUDE uart.fth

4 CONSTANT TX
5 CONSTANT RX

\ UART1 at 9600 baud on GP4 and GP5.
: UART-SETUP ( -- )  9600 UART1.INIT DROP  TX RX UART1.PINS ;

\ Print n bytes received, waiting up to 100 ms for each; ? for one that
\ did not come.
: RECEIVE ( n -- )
    ?DUP  IF
        0 DO
            100000 UART1.KEY-WAIT
            DUP 0<  IF  DROP [CHAR] ?  THEN
            EMIT
        LOOP
    THEN
;

\ Send five bytes and print them as they come back.
: LOOPBACK ( -- )
    UART-SETUP
    S" hello" UART1.TYPE
    CR 5 RECEIVE
;

\ As LOOPBACK, with the bytes received by interrupt.
: BUFFERED ( -- )
    UART-SETUP  UART1.BUFFER
    S" hello" UART1.TYPE  UART1.FLUSH
    CR 5 RECEIVE
    UART1.UNBUFFER
;
