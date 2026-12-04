\ 14-code-arm-asm.fth - Pico 2: machine code written in ARM's own syntax,
\ as the ARM manuals, SEE and the Disassembly view write it.
\
\ Wiring: LED  GP15 to an LED and 330 ohms to GND
\
\ Use:  5 FLASH   flashes the LED five times. Set a breakpoint on a line
\                 inside a CODE block, and the debugger stops there and steps
\                 one instruction at a time.
\
\ VS Code assembles each CODE block and sends the bytes. Registers: r6 is
\ the top of the data stack (tos) and r5 the rest (psp, full descending).
\ Return with bx lr. r0 to r3 and r12 are free; keep r4 and r7 to r11.

\ INCLUDE gpio.fth

15 CONSTANT LED

\ Flip the LED: write its bit to SIO's XOR register.
CODE TOGGLE ( -- )
    ldr  r0, =SIO.GPIO_OUT_XOR   \ a register name or value: movw/movt
    movs r1, #1
    ldr  r2, =LED                \ a CONSTANT: its value read from the board
    lsls r1, r1, r2              \ 1 << LED
    str  r1, [r0]
    bx   lr
END-CODE

\ Count n (above 0) down to 0: about 50 million a second.
CODE SPIN ( n -- )
loop:
    subs r6, r6, #1
    bne  loop
    ldr  r6, [r5], #4            \ drop: the next item becomes the top
    bx   lr
END-CODE

\ Flash the LED n times, about four a second.
: FLASH ( n -- )
    LED GPIO.OUT
    2* ?DUP  IF
        0 DO  TOGGLE  6000000 SPIN  LOOP
    THEN
;
