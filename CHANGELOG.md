# Changes

## 0.6.2 (beta)

- The Pico 2 firmware uses 128 KB of flash and 64 KB of RAM: the boot
  loader, the kernel, the register table, the assembler and the drivers in
  flash, with one SAVE area; a dictionary of 48,848 bytes in RAM.
- The assembler (`lib/thumb2/asm.fth`) and eleven driver files (core, gpio,
  timer, adc, gpio-irq, i2c, pwm, spi, trng, uart, watchdog) are in the
  firmware, compiled: their words are present at every boot and take no
  dictionary space. A driver file sent from source defines its words again
  in the dictionary, and `SAVE` keeps them.
- A defining word of the assembler makes words on the target (`DOES>`
  from flash).
- The extension does not send an `\ INCLUDE` of a file that is in the
  firmware, and says so on the console.
- A saved image is refused, with `saved image is for another build`, by
  firmware whose kernel or compiled libraries differ from those it was
  made with.
- Overview: the Pins tab reads the pins through the Debug Probe while a
  program runs; new tabs Analog (ADC channels against time), PWM (each
  slice's frequency, duty and waveform, from its registers) and Buses
  (UART, I2C and SPI settings and status).
- The profiler, Inspect and the debugger know the words compiled into the
  firmware: the profiler puts their time down to them ("in the firmware"),
  Inspect shows their code and names calls to them, and the debugger names
  them on the call stack. Step Into a call to a word with no source steps
  over it.
- An `\ INCLUDE` of a file in the firmware is left out even when the file
  is not on disk, so the examples send from any folder. The Forth files
  that stay in RAM on the Pico 2 (`flash.fth`, `save.fth`, `kernel.fth`,
  `powman.fth`, `call.fth`) are packaged with the extension, so `SAVE`
  works without a copy of the repository.
- A CODE block in ARM syntax sent from a file or a notebook knows register
  names (`SIO.GPIO_OUT_XOR`); before, only the editor's check knew them.
- New command Forth: Restart in Safe Mode (Pico 2): the saved image is
  skipped at the next boot; through the Debug Probe it works even when a
  TURNKEY word never returns.
- Reset Target on the Pico 2 resets the chip through the Debug Probe when
  OpenOCD is installed; before, it typed `REBOOT`, which a hung CPU never
  ran.
- Overview, Analog: the traces fill the width of the window; they were drawn
  across its first tenth.
- The Board view and the status bar give the Pico 2's dictionary as 48,848
  bytes; they said 64 KB.
- Debugger: a breakpoint on a line inside a definition was taken out after
  its first hit; it now stays set.
- `UART1.PINS` empties the receive FIFO once the pins are connected
  (`UART.DRAIN`); before, the first bytes received were junk left by the
  break the UART saw while RX was not yet connected.
- The examples and notebooks drive their LED on GP15 (GP28 drives the RGB
  LED of a Cytron Maker Pi Pico).
- Examples: `examples/rp2350/` has one example for each peripheral
  (`01-blink.fth` to `14-code-arm-asm.fth`), each standing alone with its
  wiring at the top, laid out to one documented style
  (`examples/rp2350/README.md`); four notebooks in
  `examples/rp2350/notebooks/` introduce the system a cell at a time. The
  old examples (`blink.fth`, `gpio-cookbook.fth`, `pwm-fade.fth`,
  `timer-irq.fth`, `asm-blink.fth`, `code-blink.fth`) are replaced.
- The firmware changed: a dictionary SAVEd with an earlier firmware is not
  loaded by this one.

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
