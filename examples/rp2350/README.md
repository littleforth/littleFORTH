# Pico 2 examples

Each example stands alone. Its first lines give the wiring and the words to
type. Open the file in VS Code and send it with **Send File**
(Ctrl+Shift+Enter). The drivers it names in `\ INCLUDE` lines are compiled
into the firmware, so they are not sent. `SAVE`, `EMPTY` and `TURNKEY` are
in the firmware as well.

| File | Peripheral | What it does |
|---|---|---|
| `01-blink.fth` | GPIO, TIMER0 | Flashes an LED |
| `02-gpio.fth` | GPIO | Outputs, inputs, pull-ups and pull-downs, open drain, drive strength |
| `03-button-irq.fth` | GPIO interrupts | Counts button presses in an interrupt handler |
| `04-timer-irq.fth` | TIMER0 alarms | Runs a word twice a second, and once after a delay |
| `05-pwm.fth` | PWM | Fades an LED; plays notes on a buzzer |
| `06-adc.fth` | ADC | Reads a potentiometer and the temperature sensor; a dimmer |
| `07-random.fth` | TRNG | Throws dice; flashes an LED at random moments |
| `08-watchdog.fth` | Watchdog | Resets the board when the program stops kicking it |
| `09-uart.fth` | UART1 | Sends and receives bytes through a loopback wire |
| `10-spi.fth` | SPI0 | Exchanges bytes through a loopback wire |
| `11-i2c.fth` | I2C0 | Scans the bus; reads a sensor's ID register |
| `12-save-turnkey.fth` | Flash | Keeps words through a reset; runs a word at start-up |
| `13-code-forth-asm.fth` | Forth assembler | Machine code in Forth's postfix assembler |
| `14-code-arm-asm.fth` | ARM assembler | Machine code in ARM syntax, assembled by VS Code |
| `15-registers.fth` | SIO, through its registers | Flashes an LED without a driver |

The notebooks in `notebooks/` introduce the system a cell at a time: open
one, connect, and run the cells in order.

The drivers' words are listed in
[lib/rp2350/drivers/README.md](../../lib/rp2350/drivers/README.md).

## Layout

The examples follow the common practice of published Forth code: the
OpenBoot style guide (Sun, *Writing FCode 3.x Programs*, Appendix C) and the
sources of zeptoforth and Mecrisp-Stellaris.

1. A file begins with a block of `\` comments: its name and purpose, the
   wiring, and the words to type.
2. A one-line `\` comment above each definition says what the word does.
3. The stack comment, `( before -- after )`, is on the definition's first
   line. Parentheses are used only for stack comments.
4. A short definition is written on one line. In a longer one, the body is
   indented four spaces and `;` stands alone at the left margin.
5. A control structure that fits on a line is written on one line, with two
   spaces before and after `IF`, `ELSE`, `THEN`, `DO`, `LOOP` and the
   rest. A longer one ends its line with `IF`, `DO` or `BEGIN`; its body is
   indented four more spaces, and `ELSE`, `THEN`, `LOOP`, `UNTIL` or
   `REPEAT` stands at the indentation of the line that opened it.
6. Two spaces separate phrases (groups of words that do one thing) on a
   line; one space separates the words of a phrase.
7. A stack comment at the end of a line shows the stack at that point:
   `( end )`. A return-stack comment begins with `r:`, as `( r: base )`.
8. Hexadecimal numbers have a `$` prefix. Pins and other fixed numbers are
   constants, defined at the top of the file.
