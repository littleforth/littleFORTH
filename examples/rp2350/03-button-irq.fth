\ 03-button-irq.fth - Pico 2: a button handled by a GPIO interrupt.
\
\ Wiring: BTN  GP20 to a push button to GND (internal pull-up)
\         LED  GP15 to an LED and 330 ohms to GND
\
\ Use:  START   then press the button: the LED changes at each press.
\       PRESSES @ .   how many presses so far.
\       STOP    removes the handler.
\
\ The console stays free while the handler runs. A mechanical button bounces,
\ so one press may count more than once.

\ INCLUDE gpio.fth
\ INCLUDE gpio-irq.fth

20 CONSTANT BTN
15 CONSTANT LED
VARIABLE PRESSES

\ The handler. One interrupt (IO_IRQ_BANK0) serves every GPIO, so it checks
\ that BTN caused it, then clears it.
: ON-PRESS ( -- )
    BTN GPIO.IRQ?  IF
        BTN GPIO.IRQ-CLEAR
        1 PRESSES +!
        LED GPIO.TOGGLE
    THEN
;

\ Set up the pins and attach ON-PRESS to BTN's falling edge.
: START ( -- )
    LED GPIO.OUT  BTN GPIO.IN-PULLUP
    0 PRESSES !
    BTN GPIO.IRQ-CLEAR
    ['] ON-PRESS GPIO.IRQ IRQ!
    BTN GPIO.FALL
;

\ Stop: BTN's interrupt off, the handler removed.
: STOP ( -- )  BTN GPIO.EDGE-LOW GPIO.IRQ-OFF  0 GPIO.IRQ IRQ! ;
