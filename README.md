<p align="center"><img src="docs/logo/littleforth.svg" width="120" alt="littleFORTH logo"></p>

# littleFORTH

[![check](https://github.com/littleforth/littleFORTH/actions/workflows/check.yml/badge.svg)](https://github.com/littleforth/littleFORTH/actions/workflows/check.yml)

littleFORTH is a small Forth for microcontrollers that compiles to native
code, with a VS Code extension for interactive development and debugging.

**Beta:** the RP2350, on the Raspberry Pi Pico 2 and Pico 2 W.

![The Pins tab: each pin marked on a photo of the Pico 2, with GP15 selected](docs/screenshots/pins.png)

## Features

- **A Forth kernel** in less than 8 KB of flash.
- **Forth 2012 CORE compliance.** The kernel passes the
  [Forth 2012 CORE tests](https://forth-standard.org/standard/testsuite), John
  Hayes' 1995 suite for ANS Forth, in [test/core.fr](test/core.fr).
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

## Screenshots

An example sent to a Pico 2 and run from the console:

![01-blink.fth in the editor, the Forth sidebar, and the console after 3 BLINK](docs/screenshots/blink.png)

A word as Forth source, machine code and memory:

![The Inspect tab showing LED-ON in three columns: source, machine code and memory](docs/screenshots/inspect.png)

The page of a Thumb-2 instruction, with each encoding and its bits:

![The Inspect tab showing the ADD instruction, its encodings and the bits of one of them](docs/screenshots/instruction.png)

A register's live value, with the RP2350 datasheet open at its page:

![IO_BANK0.GPIO15_STATUS in the Inspect tab, beside page 572 of the RP2350 datasheet](docs/screenshots/datasheet.png)

## Quick start

The following are needed: **VS Code**, a **Raspberry Pi Pico 2** or
**Pico 2 W**, and a **Raspberry Pi Debug Probe**.

1. Install **littleFORTH** from the Extensions view in VS Code. The command
   **Forth: Use the Host Build** runs the kernel inside VS Code, without a
   board.
2. Wire the probe to the Pico, flash the firmware from the extension, and
   make an LED flash, as given in [Getting started](docs/getting-started.md).
3. The console is on UART0 (GP0 and GP1), through the probe. A USB-serial
   adapter on GP0 and GP1 can be used instead, but it gives the console
   only: the debugger, the profiler and flashing over SWD then cannot be
   used.

## Documentation

- [Getting started](docs/getting-started.md)
- [The extension](docs/extension.md)
- [Words](docs/words.md)
- [The Scope](docs/scope.md)
- [The Profiler](docs/profile.md)
- [The Thumb-2 assembler](docs/assembler.md)
- [Drivers](lib/rp2350/drivers/README.md)
- [System architecture](docs/architecture.md)
- [Inside the kernel](docs/kernel.md)
- [Building from source](docs/building.md)
- [Changes](CHANGELOG.md)

## Layout of the repository

| Folder | Contents |
|---|---|
| [src/](src) | the kernel: the interpreter, the compiler, the code generators, the words |
| [board/](board) | one set of files per board: startup, clocks, console, linker script |
| [lib/](lib) | Forth libraries: the RP2350 drivers, the Thumb-2 assembler, `SAVE`, further Forth 2012 words |
| [examples/](examples) | example programs for the Pico 2 |
| [extension/](extension) | the VS Code extension |
| [test/](test) | the kernel's tests, including the Hayes CORE suite |
| [tools/](tools) | scripts for building, testing and generating code |
| [docs/](docs) | the documentation |

The program starts, on the Pico 2, in `kmain()` in
[board/pico2.c](board/pico2.c), which sets up the chip and then calls
`kernel_init()` and `quit()`, the outer interpreter, in
[src/interp.c](src/interp.c). The host build's `main()` is in
[board/host.c](board/host.c).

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

littleFORTH is released under the MIT licence ([LICENSE](LICENSE)). The
third-party files and their licences are listed in [NOTICE](NOTICE).
