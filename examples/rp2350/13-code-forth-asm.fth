\ 13-code-forth-asm.fth - Pico 2: machine code written with the Forth
\ assembler, which is in the firmware.
\
\ Wiring: LED  GP15 to an LED and 330 ohms to GND
\
\ Use:  5 FLASH      flashes the LED five times.
\       SEE TOGGLE   shows TOGGLE's code as the board holds it.
\
\ Each instruction is written in Forth's order: operands, then the
\ instruction. The comment on each line is the same instruction as the ARM
\ manuals, SEE and the debugger write it. The data stack's top is in r6
\ (tos), the rest of the stack is at r5 (psp).

\ INCLUDE gpio.fth

15 CONSTANT LED

\ Flip the LED: write its bit to SIO's XOR register.
CODE TOGGLE ( -- )
    r0 SIO.GPIO_OUT_XOR mov32,         \ movw r0, #lo16 ; movt r0, #hi16
    r1 1 LED LSHIFT mov32,             \ mov.w r1, #(1 << LED)
    r1 r0 0 str,                       \ str r1, [r0, #0]
    ret,                               \ bx lr
END-CODE

\ Count n (above 0) down to 0: about 50 million a second.
CODE SPIN ( n -- )
    BEGIN,                             \ 1:
        tos tos 1 subs,                \    subs r6, r6, #1
    eq UNTIL,                          \    bne.w 1b
    tos popd,                          \ ldr r6, [r5], #4  (drop)
    ret,                               \ bx lr
END-CODE

\ Flash the LED n times, about four a second.
: FLASH ( n -- )
    LED GPIO.OUT
    2* ?DUP  IF
        0 DO  TOGGLE  6000000 SPIN  LOOP
    THEN
;
