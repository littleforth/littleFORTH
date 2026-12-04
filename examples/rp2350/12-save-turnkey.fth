\ 12-save-turnkey.fth - Pico 2: keep words through a reset, and run one at
\ start-up.
\
\ Wiring: LED  GP15 to an LED and 330 ohms to GND
\
\ Use:  ' HELLO TURNKEY  SAVE  REBOOT
\           HELLO runs at every reset, before the first prompt. Escape typed
\           within 300 ms of the reset skips it.
\       0 TURNKEY  SAVE      keeps the words, with nothing run at reset.
\       EMPTY REBOOT         erases the saved words.
\
\ SAVE copies the dictionary to flash; the boot loader copies it back at each
\ reset. The command Forth: Save Words to Flash does the same.

\ INCLUDE flash.fth
\ INCLUDE gpio.fth
\ INCLUDE timer.fth

15 CONSTANT LED

\ Three quick flashes and a greeting.
: HELLO ( -- )
    TIMER0.INIT  LED GPIO.OUT
    6 0 DO  LED GPIO.TOGGLE  150 MS  LOOP
    CR ." saved words loaded"
;
