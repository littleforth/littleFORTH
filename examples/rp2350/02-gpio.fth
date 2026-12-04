\ 02-gpio.fth - Pico 2: inputs and outputs with the GPIO driver.
\
\ Wiring: LED      GP15 to an LED and 330 ohms to GND
\         BIG-LED  GP16, as LED (driven at 12 mA)
\         BTN      GP20 to a push button to GND (internal pull-up)
\         BTN2     GP14 to a push button to 3V3 (internal pull-down)
\         OD-PIN   GP18, open drain: a line with a pull-up resistor to 3V3
\
\ Use:  3 FLASHES    flashes LED three times.
\       10 MIRROR    LED follows BTN for ten seconds.
\       BTN-PRESSED? .   BTN2-PRESSED? .   -1 pressed, 0 not
\       OD-SETUP  OD-PULL-LOW  OD-RELEASE
\
\ Sending the file only defines words: no pin changes until a word is run.
\
\ The driver's words (lib/rp2350/drivers/gpio.fth):
\   output          gpio GPIO.OUT          gpio GPIO.HIGH  GPIO.LOW  GPIO.TOGGLE
\   input           gpio GPIO.IN           gpio GPIO.READ ( -- flag )
\   pulls           gpio GPIO.IN-PULLUP    gpio GPIO.IN-PULLDOWN
\   open drain      gpio GPIO.OD           gpio GPIO.OD-LOW  GPIO.OD-RELEASE
\   drive strength  gpio GPIO.2MA ( 4MA 8MA 12MA ) GPIO.DRIVE
\   pin function    gpio GPIO.F-UART ( F-SPI F-I2C F-PWM F-SIO ) GPIO.FUNC

\ INCLUDE gpio.fth
\ INCLUDE timer.fth

15 CONSTANT LED
16 CONSTANT BIG-LED
20 CONSTANT BTN
14 CONSTANT BTN2
18 CONSTANT OD-PIN

\ An LED: a push-pull output at 8 mA.
: LED-SETUP ( -- )  LED GPIO.OUT  LED GPIO.8MA GPIO.DRIVE ;

\ A bigger load: 12 mA, the most a pad gives.
: BIG-LED-SETUP ( -- )  BIG-LED GPIO.OUT  BIG-LED GPIO.12MA GPIO.DRIVE ;

\ A button to ground with the pull-up on: it reads low when pressed.
: BTN-SETUP ( -- )  BTN GPIO.IN-PULLUP ;
: BTN-PRESSED? ( -- flag )  BTN GPIO.READ 0= ;

\ A button to 3V3 with the pull-down on: it reads high when pressed.
: BTN2-SETUP ( -- )  BTN2 GPIO.IN-PULLDOWN ;
: BTN2-PRESSED? ( -- flag )  BTN2 GPIO.READ ;

\ Open drain, for a line shared with other devices: pull it low, or let it
\ go and the pull-up resistor takes it high.
: OD-SETUP ( -- )     OD-PIN GPIO.OD  OD-PIN GPIO.4MA GPIO.DRIVE ;
: OD-PULL-LOW ( -- )  OD-PIN GPIO.OD-LOW ;
: OD-RELEASE ( -- )   OD-PIN GPIO.OD-RELEASE ;

\ Flash LED n times, 200 ms on and 200 ms off.
: FLASHES ( n -- )
    TIMER0.INIT  LED-SETUP
    2* ?DUP  IF
        0 DO  LED GPIO.TOGGLE  200 MS  LOOP
    THEN
;

\ For s seconds, light LED while BTN is held down.
: MIRROR ( s -- )
    TIMER0.INIT  LED-SETUP  BTN-SETUP
    1000000 * MICROS +                         ( end )
    BEGIN
        BTN-PRESSED?  IF  LED GPIO.HIGH  ELSE  LED GPIO.LOW  THEN
        DUP MICROS - 0<
    UNTIL
    DROP  LED GPIO.LOW
;
