\ 15-registers.fth - Pico 2: flash an LED through the registers.
\
\ Wiring: an LED and a 330 ohm resistor in series from GP15 to GND. The
\ Pico 2's own LED is on GPIO 25; the Pico 2 W's is on its wireless chip,
\ which littleFORTH cannot reach. To use another pin, change the number in LED.
\
\ Use:  10 BLINK   flashes the LED ten times.
\       LED-ON  LED-OFF
\
\ No driver is used: the register names (SIO.GPIO_OUT_XOR and the rest) come
\ from the firmware's register table. 01-blink.fth does the same with the
\ drivers gpio.fth and timer.fth.

\ The GPIO pin with the LED on it.
15 CONSTANT LED

\ The LED's bit in the SIO registers.
: LED-BIT ( -- mask )  1 LED LSHIFT ;

\ Make the LED pin a plain output: give the pin to SIO (the CPU's own GPIO
\ block), take its pad out of isolation (the RP2350 starts with its pads
\ isolated; $3000 is the register's clear-bits alias), enable the output.
: LED-INIT ( -- )
    5 IO_BANK0 LED 8 * + 4 + !                  \ GPIOn_CTRL: FUNCSEL 5 = SIO
    $100 PADS_BANK0 LED 4 * + 4 + $3000 + !     \ GPIOn pad: clear ISO
    LED-BIT SIO.GPIO_OE_SET !
;

\ Wait about n milliseconds, by counting (not calibrated).
: WAIT ( n -- )
    ?DUP  IF
        0 DO  20000 0 DO LOOP  LOOP
    THEN
;

\ Flash the LED n times: flip it and wait 250 ms, 2n times.
: BLINK ( n -- )
    LED-INIT
    2* ?DUP  IF
        0 DO  LED-BIT SIO.GPIO_OUT_XOR !  250 WAIT  LOOP
    THEN
;

\ Switch the LED on, or off.
: LED-ON ( -- )   LED-INIT  LED-BIT SIO.GPIO_OUT_SET ! ;
: LED-OFF ( -- )  LED-INIT  LED-BIT SIO.GPIO_OUT_CLR ! ;
