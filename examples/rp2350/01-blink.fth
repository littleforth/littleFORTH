\ 01-blink.fth - Pico 2: flash an LED.
\
\ Wiring: an LED and a 330 ohm resistor in series from GP15 to GND. The
\ Pico 2's own LED is on GPIO 25; the Pico 2 W's is on its wireless chip,
\ which littleFORTH cannot reach. To use another pin, change the number in LED.
\
\ Use:  10 BLINK   flashes the LED ten times.
\       LED-ON  LED-OFF
\
\ The drivers used, gpio.fth and timer.fth, are in the firmware.
\ 15-registers.fth does the same through the registers, without a driver.

\ INCLUDE gpio.fth
\ INCLUDE timer.fth

\ The GPIO pin with the LED on it.
15 CONSTANT LED

\ Flash the LED n times: 250 ms on and 250 ms off.
: BLINK ( n -- )
    TIMER0.INIT  LED GPIO.OUT
    2* ?DUP  IF
        0 DO  LED GPIO.TOGGLE  250 MS  LOOP
    THEN
;

\ Switch the LED on, or off.
: LED-ON ( -- )   LED GPIO.OUT  LED GPIO.HIGH ;
: LED-OFF ( -- )  LED GPIO.OUT  LED GPIO.LOW ;
