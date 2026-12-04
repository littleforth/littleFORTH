\ 06-adc.fth - Pico 2: analogue input, and the chip's temperature sensor.
\
\ Wiring: POT  a 10k potentiometer: its ends to 3V3 and GND (AGND), its
\              wiper to GP26 (ADC input 0)
\         LED  GP15 to an LED and 330 ohms to GND
\
\ Use:  10 READINGS   ten lines, half a second apart: the voltage on GP26
\                     in millivolts, and the chip's temperature in degrees C.
\       20 DIMMER     for 20 seconds, the LED's brightness follows the pot.
\
\ ADC inputs 0 to 3 are GPIO 26 to 29; input 4 is the temperature sensor.
\ A reading is 0 to 4095 for 0 to 3.3 V.

\ INCLUDE adc.fth
\ INCLUDE pwm.fth
\ INCLUDE timer.fth

26 CONSTANT POT
0 CONSTANT POT-INPUT
15 CONSTANT LED

\ The ADC on, with GP26 an analogue input.
: ADC-SETUP ( -- )  TIMER0.INIT  ADC.INIT  POT ADC.PIN ;

\ The voltage on GP26.
: POT-MV ( -- mv )  POT-INPUT ADC.READ ADC.MV ;

\ n readings of the voltage and the temperature.
: READINGS ( n -- )
    ADC-SETUP
    ?DUP  IF
        0 DO
            CR  POT-MV .  ." mV   "  ADC.TEMP .  ." C"
            500 MS
        LOOP
    THEN
;

\ For s seconds, set the LED's duty from the pot, ten times a second.
: DIMMER ( s -- )
    ADC-SETUP  PWM.RESET  LED 1000 0 PWM.START
    10 * ?DUP  IF
        0 DO
            LED  POT-INPUT ADC.READ 100 4096 */  PWM.DUTY
            100 MS
        LOOP
    THEN
    LED 0 PWM.DUTY
;
