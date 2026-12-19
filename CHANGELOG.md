# Changes

## 0.6.4 (beta)

- The editor knows the words of the drivers and the assembler in the firmware
  without their source in the workspace: they are not reported as unknown
  words, and they have hover text and completion. `01-blink.fth` and the other
  examples open without warnings.
- Overview: a file outside the workspace is shown by its name, not its full
  path.

## 0.6.3 (beta)

- Pico 2: `SAVE`, `EMPTY` and `TURNKEY` are in the firmware, in a third
  library block, the system block, at 0x1001_F000 (3,144 B of 4 KB). They
  are present from the first boot, nothing is sent for them, and `EMPTY` no
  longer removes them. The flash is erased and written by `FLASH-OP`, 60 B
  of machine code in the block's RAM, the only code that runs while the
  flash is switched off. The dictionary starts 72 B higher, at 0x2000_3178.
  The block also holds `MARKER` (`lib/marker.fth`), `.S` (`lib/tools.fth`),
  `UNUSED`, and `REBOOT-BOOTSEL`, which restarts the chip into its USB boot
  drive. The build ID changes: a dictionary saved with the previous firmware
  is refused once.
- `lib/thumb2/call.fth`: `CALL` no longer uses `ALLOT`, so it can be built
  into a block.
- Datasheet: the RP2350 datasheet (Release 9, Raspberry Pi Ltd, CC BY-ND 4.0)
  is installed with the extension and opens in a tab beside the code. Show in
  Datasheet, in the editor's context menu, opens it at the register or
  peripheral at the cursor; a register's Inspect page and the Pins card link
  to it; Forth: Datasheet searches it. The Pins card gave the function
  table's page as 541; the number printed on the page is 540.
- Overview, Inspect: the page of an assembler instruction shows the bits and
  fields of each encoding with an example, the operation, the restrictions and
  the effect on the flags, for all 77 instructions. Links open the Armv8-M
  Architecture Reference Manual at the instruction's page; it is downloaded
  from Arm, once, on request. Twelve encodings had the wrong number: LSL, LSR,
  ASR and ROR (immediate), PUSH and POP.
- Register descriptions cut short in the list of registers end in `...`, after
  a whole word.
- Commands and views renamed, so that one thing has one name: Send to Target
  (was Send to Board), Reset Holding Escape and Reset in Safe Mode (were
  Restart ...), Target Menu (was Board Menu), and the Target view in the
  sidebar (was Board). Their command IDs, and so any key bindings, are the
  same.
- Examples: `01-blink.fth` uses the GPIO and timer drivers. The version that
  writes to the registers is now `15-registers.fth`.
- The extension's messages, tooltips and setting descriptions are rewritten as
  complete sentences: each says what happened and what to do.
- Pico 2, `ADC.READ` and `ADC.TEMP` abort with `ADC: not initialised
  (ADC.INIT)` when the ADC is held in reset, instead of waiting for ever.
- Scope: an error in a sample, or no reply within 2 s, pauses the Scope with
  the reason, so a phrase that hangs is not run again after a reconnect.
- Words view and Overview: on the Pico 2, `SAVE` and `EMPTY` are not listed
  as built in.
- Overview: Back and Forward buttons beside the name step through the tabs,
  words, registers and addresses shown. The panel has no footer; the status
  bar gives the board, the port and the free dictionary space.
- Overview, Map: both bars drawn to scale, each block at least wide enough
  for its name and size, which are written under it. A line gives what
  littleFORTH uses of the chip's flash and RAM; the flash blocks are brighter
  for the part in use; HERE is marked on the RAM bar.
- Overview, Memory: the region of the address shown is named once above the
  rows; bytes coloured by the part of the word they are in, with a key; the
  word column names a word where it starts; the panel gives the region,
  offset, the word, and the bytes decoded as a cell, a signed number, a
  halfword and a Thumb-2 instruction, with Inspect and Copy address buttons.
- Overview, Inspect: a register opens in the Inspect tab, not in a tab of its
  own, with each bit coloured by its field. The word's location is a row
  under its name; the source, code and memory columns each scroll on their
  own and keep the selection in view.
- Target view: one Overview row in place of Dictionary, Pins and Memory; the
  board's row gives the free dictionary space.
- Overview, Pins: the number of pins set up, and each user of a pin with its
  file and line.
- One colour palette across the extension (media/palette.css): amber for the
  selection and user words, green for live, red for danger, grey for free. The
  Overview, Scope, Profile and sidebar icons share it, with light and
  high-contrast values.
- Overview, Words: the description of the selected word stays in view while
  the list scrolls.
- Overview: the tab row at the top and the status bar at the bottom stay in
  view on long pages.
- Overview: the Memory tab is renamed Map, and redrawn: the flash and RAM
  maps and the user dictionary word by word. Small system areas are drawn as
  one block.
- Overview, Pins: the Board view shows a photo of the Pico 2 (Raspberry Pi
  Ltd, CC BY-SA 4.0; see NOTICE), with each pad marked as its pin is set up.
  Each pin is a coloured badge with its function beside it. The card for the
  selected pin gives the function and its FUNCSEL number, direction, pull,
  drive and slew, the Forth words that name the pin, the Forth line to use
  it, all twelve functions (F0 to F11) with the current one marked, and a
  link to the datasheet's function table.
- Overview: the connection is a pill in the tab row: connected, stopped at
  a breakpoint, or not connected.
- Overview, Memory: the Memory view is now the Overview's Memory tab. The
  live switch shows whether the rows are read again each second.
- Examples view in the Forth sidebar: the Pico 2 examples and notebooks,
  installed with the extension. An example opens read-only; Copy to
  Workspace copies it to change it, Send to Target sends it as it is.
- Words view: Drivers, one row for each driver file with its words under it,
  in place of the flat Library block list; Assembler; Registers with a count
  for each peripheral. The Workspace group is removed; Go to Symbol in
  Workspace (Ctrl+T) finds a word in the workspace's files.
- Inspect, a register: when the value is not read, the page gives the one
  reason: the peripheral is held in reset (and the word that takes it out),
  the register changes when read, it is write-only, or the board did not
  answer.
- Assembler words shown in three parts, in the Words view and in Inspect: the instruction set (each instruction, its encodings and examples), the assembler's operations (structure, registers, conditions), and its internals (each with its job). Inspect also shows the word's own code, which runs while assembling.
- `kernel.fth`, `flash.fth` and `save.fth` moved from `lib/rp2350/drivers/` to
  `lib/rp2350/system/`, the system block's folder.
- docs/assembler.md: a drawing of the registers in a CODE word and the data
  stack, before and after `popd,` and `pushd,` (docs/img/asm-stack.svg).
- docs/scope.md and docs/profile.md: the Scope and the Profiler, each in its
  own document, listed in the Documents view.
- Colours by meaning: the panels use --m-<meaning> (media/palette.css), the sidebar
  src/colours.js; a test fails on a colour named elsewhere. The Map's system block is
  teal, as the other flash blocks. The profiler's line shading covers the whole line again.
- The Overview's Words tab has the sidebar's groups (src/wordgroups.js), in the same
  order and colours: Target dictionary, Assembler, Drivers, System, Registers, Built in.
- Words view colours follow the palette's Memory rule, as the Map: the flash blocks
  and the register table teal, the kernel's words blue, your words amber.
- Words view: one group per library block (Assembler, Drivers, System), taken
  from `lib/rp2350/*.list` when packaging; System lists the system block's words
  by purpose.
- Documents view in the Forth sidebar: the documents in `docs/`, installed
  with the extension, opened in the Markdown preview.
- The board watch says why a serial port does not answer, once for each
  reason, while the Host build runs.
- Scope: a phrase with an undefined word names the word, suggests words
  that contain it, and is taken off; other errors give their name.
- The Forth editor settings (4-space tabs, spaces, no indent detection)
  apply again: a second "[forth]" block in package.json had replaced them.
- Target view: icons coloured by group (connection, views, Scope, probe
  tools, notebooks, and the rows that change the board).
- Overview, Inspect: Forth syntax colours in the source; the mnemonic in a
  column of its own; whole addresses in the memory column.
- Overview, Inspect: column headers, line numbers in the source, columns that
  can be resized (Reset widths restores them), the words a line calls as
  links, and a line giving the selected line's instructions and bytes.
- Overview, Words: a title row with the number of words, and the list in one
  bordered block.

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
