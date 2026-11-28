# Changes

## Unreleased

- Stack underflow inside a compiled word is caught (?-4) before anything
  outside the stack is written.
- Mismatched IF / THEN, BEGIN / UNTIL, DO / LOOP and the like give ?-22
  instead of patching code at a stray address.
- `BASE` outside 2..36 gives ?-24 instead of a crash in no-board mode; a
  `>IN` outside the line ends it instead of hanging.
- `EMPTY` switches off the interrupt handlers set with `IRQ!`.
- `.S` in `lib/tools.fth`.
- Extension: a project's `forth.json` can no longer start a program
  (`run:`); `forth.port` and `forth.openocd` are user settings only; the
  extension does not run in untrusted folders.
- The firmware changed: a dictionary SAVEd with an earlier firmware is not
  loaded by this one.

## 0.5.3 (beta)

Links point to the repository's new name, littleforth/littleFORTH.

## 0.5.2 (beta)

The extension's store page and description now match the README.

## 0.5.1 (beta)

The first public release: the RP2350, on the Raspberry Pi Pico 2 and Pico 2 W.

Kernel:
- Native Forth: definitions compiled to Thumb-2 on the chip, under 8 KB of
  flash, a 64 KB dictionary in RAM. Passes the Forth 2012 CORE tests.
- The RP2350's registers by name, from a table in the firmware.
- Interrupt handlers in Forth (`IRQ!`); faults reported and recovered.
- `SAVE` and `EMPTY`: the dictionary kept in flash across resets.
- Drivers in Forth (GPIO and GPIO interrupts, timers, ADC, PWM, UART, SPI,
  I2C, watchdog, TRNG, power manager) and a Thumb-2 assembler.

VS Code extension:
- Console, send line and file, `\ INCLUDE`, hover help, completion, Go to
  Definition, and the Board, Stacks and Words views.
- Stack lens, hot reload, live values.
- Inspect, Memory, board picture, scope, notebooks.
- Debugger with the stack beside each word, and a profiler (Debug Probe and
  OpenOCD).
- The kernel built to WebAssembly: works with no board.
- Flashes the firmware it carries, by BOOTSEL drive or through the probe.
