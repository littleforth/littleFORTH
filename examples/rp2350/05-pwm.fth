\ 05-pwm.fth - Pico 2: PWM, to dim an LED and to sound a buzzer.
\
\ Wiring: LED     GP15 to an LED and 330 ohms to GND
\         BUZZER  GP18 to a passive piezo buzzer to GND
\
\ Use:  3 FADE    three slow fades up and down, then off.
\       BREATHE   fades until stopped (Stop, Ctrl+.).
\       SCALE     plays eight notes on the buzzer.
\       440 500 TONE   440 Hz for 500 ms.
\
\ PWM.START ( gpio hz duty% -- ) starts a pin's slice; PWM.DUTY and PWM.FREQ
\ change it while it runs. clk_sys is 150 MHz: about 9 Hz to a few MHz.

\ INCLUDE pwm.fth
\ INCLUDE timer.fth

15 CONSTANT LED
18 CONSTANT BUZZER

\ PWM and the timer out of reset; LED at 1 kHz, 0 %.
: FADE-SETUP ( -- )  PWM.RESET  TIMER0.INIT  LED 1000 0 PWM.START ;

\ 0 % to 100 %, and back, in 1 % steps of 15 ms.
: FADE-UP ( -- )    101 0 DO  LED I PWM.DUTY  15 MS  LOOP ;
: FADE-DOWN ( -- )  0 100 DO  LED I PWM.DUTY  15 MS  -1 +LOOP ;

\ n fades, then off.
: FADE ( n -- )
    FADE-SETUP
    ?DUP  IF
        0 DO  FADE-UP FADE-DOWN  LOOP
    THEN
    LED 0 PWM.DUTY
;

\ Fade until stopped.
: BREATHE ( -- )
    FADE-SETUP
    BEGIN  FADE-UP FADE-DOWN  AGAIN
;

\ A square wave (50 %) of hz on the buzzer for ms milliseconds.
: TONE ( hz ms -- )
    PWM.RESET  TIMER0.INIT
    SWAP BUZZER SWAP 50 PWM.START
    MS
    BUZZER PWM.OFF
;

\ C major, C4 to C5.
CREATE NOTES  262 , 294 , 330 , 349 , 392 , 440 , 494 , 523 ,
: SCALE ( -- )
    8 0 DO
        NOTES I CELLS + @  200 TONE
        50 MS
    LOOP
;
