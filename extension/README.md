# littleFORTH

littleFORTH is a small Forth for microcontrollers that compiles to native
code, with a VS Code extension for interactive development and debugging.

**Beta:** the RP2350, on the Raspberry Pi Pico 2 and Pico 2 W.

## Features

- **A Forth kernel** in less than 8 KB of flash.
- **Forth 2012 CORE compliance.** The kernel passes the
  [Forth 2012 CORE tests](https://forth-standard.org/standard/testsuite), John
  Hayes' 1995 suite for ANS Forth, in [test/core.fr](https://github.com/littleforth/littleFORTH/blob/main/test/core.fr).
- **A native-code compiler.** Definitions are compiled to machine code on the
  chip as they are entered.
- **Subroutine threading with inlining.** Each word in a definition is
  compiled as a call (`BL`), but small primitives such as `DUP` and `+` are
  copied into the definition instead.
- **A dictionary of 48,776 bytes in RAM** holds new definitions. `SAVE`
  stores it in flash.
- **An assembler.** Words can be written in Thumb-2 assembly language, between
  `CODE` and `END-CODE`, in Forth's postfix form or, when sent from VS Code,
  in ARM's own syntax.
- **Register names.** Every register is known by its datasheet name
  (`UART0.UARTDR`, `IO_BANK0`). The names are generated from the chip's SVD
  file and held in a table in flash, so nothing has to be loaded and no
  dictionary space is used.
- **Interrupts in Forth.** `' TICK 0 IRQ!` makes the word `TICK` the handler
  for interrupt 0, and the console remains free while it runs. A fault in
  user code prints an error and returns to the prompt.
- **Drivers in Forth** for GPIO, timers, the ADC, PWM, UART, SPI, I2C, the
  watchdog and other peripherals. The drivers, the assembler and the system
  words (`SAVE`, `EMPTY`, `TURNKEY`, `MARKER`) are compiled into the
  firmware, so their words are present at every boot and take no dictionary
  space.
- **A VS Code extension**, which provides:
  - a debugger over SWD, with breakpoints on words, stepping word by word
    with the stack shown beside each word, and the registers in the
    Variables view;
  - a profiler that samples the program counter;
  - the target's stack after every line, and stack effects worked out from
    stack comments as the source is edited;
  - live values beside the source, and hot reload;
  - an Overview of the words, the memory, the pins, the ADC, the PWM slices
    and the UART, I2C and SPI blocks, a Thumb-2 disassembly
    of any word, a memory view, a scope, and notebooks.

## Quick start

The following are needed: **VS Code**, a **Raspberry Pi Pico 2** or
**Pico 2 W**, and a **Raspberry Pi Debug Probe**.

1. Install **littleFORTH** from the Extensions view in VS Code. The command
   **Forth: Use the Host Build** runs the kernel inside VS Code, without a
   board.
2. Wire the probe to the Pico, flash the firmware from the extension, and
   make an LED flash, as given in [Getting started](https://github.com/littleforth/littleFORTH/blob/main/docs/getting-started.md).
3. The console is on UART0 (GP0 and GP1), through the probe. A USB-serial
   adapter on GP0 and GP1 can be used instead, but it gives the console
   only: the debugger, the profiler and flashing over SWD then cannot be
   used.

## Documentation

- [Getting started](https://github.com/littleforth/littleFORTH/blob/main/docs/getting-started.md)
- [The extension](https://github.com/littleforth/littleFORTH/blob/main/docs/extension.md)
- [Words](https://github.com/littleforth/littleFORTH/blob/main/docs/words.md)
- [The Scope](https://github.com/littleforth/littleFORTH/blob/main/docs/scope.md)
- [The Profiler](https://github.com/littleforth/littleFORTH/blob/main/docs/profile.md)
- [The Thumb-2 assembler](https://github.com/littleforth/littleFORTH/blob/main/docs/assembler.md)
- [Drivers](https://github.com/littleforth/littleFORTH/blob/main/lib/rp2350/drivers/README.md)
- [System architecture](https://github.com/littleforth/littleFORTH/blob/main/docs/architecture.md)
- [Inside the kernel](https://github.com/littleforth/littleFORTH/blob/main/docs/kernel.md)
- [Building from source](https://github.com/littleforth/littleFORTH/blob/main/docs/building.md)
- [Changes](https://github.com/littleforth/littleFORTH/blob/main/CHANGELOG.md)

## Further resources

- Brad Rodriguez,
  [Moving Forth](https://www.bradrodriguez.com/papers/index.html): a series
  on writing Forth kernels.
- [Silicon Valley Forth Interest Group (SVFIG)](https://www.forth.org/svfig/),
  and its [YouTube channel](https://www.youtube.com/c/SiliconValleyForthInterestGroup).
- [Forth2020](https://www.forth2020.org/), and its
  [YouTube channel](https://www.youtube.com/c/Forth2020) of the group's
  monthly meetings.
- Hans Bezemer, [YouTube channel](https://www.youtube.com/@HansBezemer), and
  [4tH](https://sourceforge.net/projects/forth-4th/), his Forth compiler.

Thanks are due to Brad Rodriguez for the Moving Forth series.

## Help and ideas

Bug reports, questions and ideas go in
[Issues](https://github.com/littleforth/littleFORTH/issues).

littleFORTH is free. Donations are received through
[Ko-fi](https://ko-fi.com/littleforth).

## Licence

littleFORTH is released under the MIT licence ([LICENSE](https://github.com/littleforth/littleFORTH/blob/main/LICENSE)). The
third-party files and their licences are listed in [NOTICE](https://github.com/littleforth/littleFORTH/blob/main/NOTICE).
