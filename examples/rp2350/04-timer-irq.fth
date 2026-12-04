\ 04-timer-irq.fth - Pico 2: timer alarms that call Forth words.
\
\ Wiring: LED  GP15 to an LED and 330 ohms to GND
\
\ Use:  START   flashes the LED twice a second, by alarm 0 of TIMER0.
\       HITS @ .   how many times the alarm has fired.
\       STOP    stops it.
\       LATER   lights the LED once, two seconds from now (alarm 1).
\
\ The console stays free while the alarms run. A handler is an ordinary
\ word ( -- ); the driver clears the interrupt before calling it.

\ INCLUDE gpio.fth
\ INCLUDE timer.fth

15 CONSTANT LED
VARIABLE HITS

\ Alarm 0's handler: count, and flip the LED.
: TICK ( -- )  1 HITS +!  LED GPIO.TOGGLE ;

\ Alarm 0 every 500,000 us. ALARM-EVERY sets each alarm from the time the
\ last one was due, so the period does not drift.
: START ( -- )
    TIMER0.INIT  LED GPIO.OUT  0 HITS !
    ['] TICK 0 TIMER0.HANDLER!
    500000 0 TIMER0.ALARM-EVERY
;

\ Alarm 0 stopped, its interrupt off and its handler removed.
: STOP ( -- )  0 TIMER0.ALARM-OFF  LED GPIO.LOW ;

\ Alarm 1's handler.
: LIGHT ( -- )  LED GPIO.HIGH ;

\ Alarm 1, once, two seconds from now.
: LATER ( -- )
    TIMER0.INIT  LED GPIO.OUT  LED GPIO.LOW
    ['] LIGHT 1 TIMER0.HANDLER!
    2000000 1 TIMER0.ALARM-IN
;
