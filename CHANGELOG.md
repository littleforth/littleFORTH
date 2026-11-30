# Changes

## 0.6.1 (beta)

- Ctrl+C on the console ends a running word with `?-28` (user interrupt). The
  extension's Stop sends it.
- `S"`, `."` and `ABORT"` compiled through `EVALUATE` check the room for the
  whole string first (`?-8`), instead of writing past the dictionary.
- `QUIT` inside an interrupt handler leaves the handler first and empties the
  data stack, so the console keeps working.
- `LSHIFT` and `RSHIFT` by 32 or more give 0 on every build; the kernel is
  compiled with `-fwrapv`, so arithmetic wraps by definition.
- The fault report includes the data stack whenever r5 points into it; the
  register table's whole `RTB3` magic is checked.
- Docs: architecture.md's memory map is checked against the build; removed
  claims of a `?-21` range check and of `FORGET`; CI builds the WebAssembly
  kernel.
- The firmware changed: a dictionary SAVEd with an earlier firmware is not
  loaded by this one.

## 0.6.0 (beta)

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
- Extension: an Overview panel with tabs: Words (target dictionary,
  workspace, primitives by word set, in collapsible groups), Memory (map,
  user dictionary, stacks), Inspect (source, location, Thumb-2 and memory of
  a word) and Pins (traces of SIO GPIO_IN/OUT, or the Pico 2 header with each
  pin's function and level; outputs toggle, inputs swap pull). Words open in
  its Inspect tab; *Pins* replaces the board picture.
- Extension: the Memory view switches between RAM, Flash and Registers, with
  a close-up of the region around the address. The Code lens is off outside
  code regions. In register space only registers safe to read are read: not
  FIFOs, write-only registers or peripherals held in reset.
- Extension: debugger Variables fixed (register rows expand; data stack
  columns aligned); no hex editor links.
- Extension: technical wording in commands, views and messages.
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
