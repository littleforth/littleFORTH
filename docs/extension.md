# The VS Code extension

For installation, refer to [getting-started.md](getting-started.md).

Commands are given by the name they have in the Command Palette
(Ctrl+Shift+P), where each is listed under the category **Forth**. The
extension adds the **Forth** panel to the Activity Bar, holding the Board,
Stacks and Words views, together with the console, one item in the status
bar, and the commands listed in section 8.

## 1. The console and the editor

**The console.** Each line typed at the console is executed on the target.
The stack is shown on the line above the prompt:

```
› 3 4
( 3 4 )
›
```

**Stop** (Ctrl+.) sends Ctrl+C to the target, which ends the running word
with the error `?-28` (user interrupt) and returns to the prompt. Stop has no
effect on the host build.

**Sending source.** **Send Line or Selection** (Shift+Enter) sends the
current line or the selected text, and **Send File** (Ctrl+Shift+Enter) sends
the whole file. A line of the form `\ INCLUDE file.fth` names a file to be
sent first; each included file is sent once only. A file named in an
`\ INCLUDE` line that is compiled into the firmware (on the Pico 2, the
assembler and the drivers) is not sent, whether or not it is on disk, and
the console names it. A line that fails is marked in the editor and listed
in the Problems view.

**CODE in ARM syntax.** A `CODE` block written in ARM's own syntax, such as
`ldr r0, =SIO.GPIO_OUT_XOR`, is assembled by the extension and sent as
machine code. Register names are taken from the register table, and the
value of a `CONSTANT` is read from the target.
`examples/rp2350/14-code-arm-asm.fth` is an example.

**Language support.** The extension provides syntax highlighting, the stack
effect of a word when the pointer rests on it, completion, and Go to
Definition (F12) across the workspace and the libraries. It warns about
words that the target does not know, and about words used before they are
defined.

**Finding the port.** The Debug Probe is found by its USB vendor and product
IDs. A port named in `forth.json`, or in the `forth.port` setting, is used
instead. If the port gives no littleFORTH reply, the extension offers to
flash the firmware.

## 2. The stack

**The stack lens.** After each line of source, the editor shows the stack
that the line leaves, such as `( 3 4 )`. The stack is worked out from the
stack comments as the source is edited, without the target. A definition
whose code does not match its stack comment is flagged before it is sent.

**The Stacks view** shows the target's data stack, brought up to date after
every line.

## 3. Live features

**Hot reload.** When a file that has been sent is saved, the words that have
changed are sent again, together with every word that uses them.

**Live values.** At the end of each line that names a register or a
`VARIABLE`, the editor shows its current value on the target. The values are
read again while the target is idle.

**Overview.** **Overview** opens one panel with seven tabs:

1. Words: the target's dictionary, the words in the workspace, and the
   primitives grouped by word set;
2. Memory: the memory map, the user dictionary and the stacks;
3. Inspect: the source, location, Thumb-2 code and memory of a word;
4. Pins (Pico 2 only): traces of `SIO.GPIO_IN` and `SIO.GPIO_OUT`, or a
   picture of the board's header with each pin's function and level. Clicking
   an output pin toggles it; clicking an input pin changes its pull-up or
   pull-down. With the Debug Probe connected, the pins are read through it
   while a program runs, each sample with the time from the chip's TIMER0;
   without it, through the console while the target waits at the `ok`
   prompt. The footer gives the number of samples a second and the source;
5. Analog (Pico 2 only): the chosen ADC channels (GP26 to GP29, and the
   temperature sensor) against time. **Start** takes the ADC over: each
   conversion is started through the Debug Probe, so a program that uses the
   ADC at the same time is disturbed, and the ADC's setting is put back at
   **Stop**. `ADC.INIT` must have been run on the target, and each pin set
   with `ADC.PIN`;
6. PWM (Pico 2 only): for each slice that is enabled or routed to a pin, its
   frequency, period, divider and `TOP`, and for channels A and B the duty,
   the pins and the waveform. The figures and the waveform are worked out
   from the slice's registers; the pins are not sampled. The frequency is
   150 MHz / (divider x (`TOP` + 1)), halved for a phase-correct slice;
7. Buses (Pico 2 only): UART0 and UART1 (baud rate, format), I2C0 and I2C1
   (role, target address, SCL rate), SPI0 and SPI1 (role, clock, mode, frame
   size), each with its status and pins. The data registers are not read,
   since a read removes a byte from the FIFO before the program receives it.

The PWM and Buses tabs are read twice a second, through the Debug Probe or,
without it, through the console at the `ok` prompt.

**Scope.** **Open the Scope** or **Plot Word at Cursor** plots variables,
registers or bit fields against time.

## 4. Inspection

**Inspect.** **Inspect Word at Cursor** (Ctrl+Alt+I), or a click on a word in
the Words view, opens the Overview's Inspect tab. It shows the word's source,
location and size, its code read back from the target and disassembled as
Thumb-2, and its memory. A word compiled into the firmware is shown in the
same way, without a source line; a call to such a word is shown as `bl`
followed by `@ call_blk`. For a register, the register inspector opens
instead, showing its value and its fields.

**Memory.** **Show in Memory** displays any address as Forth records,
labelled cells, bytes or disassembled code, with a close-up of the region
around it. Points to note:

1. The view has three areas: RAM, Flash and Registers.
2. Pointers are shown as links. The address box accepts Forth, such as
   `HITS`, `' BLINK` or `HERE 64 -`.
3. Cells can be edited in place.
4. The code view is offered only in regions that hold code.
5. In register space, only registers that are safe to read are read. FIFOs,
   registers that can only be written, and peripherals held in reset are
   left alone.

**The Words view** lists the words on the target, the words in the workspace
and the libraries, the builtins, and the registers.

## 5. Notebooks

**New Notebook** creates a notebook, a `.fthnb` file. Each cell holds Forth,
which is executed on the target; the output of the cell and the stack it
leaves are shown below it.

## 6. Debugging and profiling

The debugger and the profiler need the Debug Probe's SWD port and OpenOCD,
which **Install OpenOCD** provides ([getting-started.md](getting-started.md)).

**Debug (SWD)** allows breakpoints to be set in Forth source. Each step
executes one word, and the stack is shown beside each word; earlier stops are
recorded, so that execution can be stepped back through them. Variables and
registers are shown in the Variables view. A word compiled into the firmware
is named on the call stack; Step Into a call to a word that has no source
steps over it.

**Profile…** samples the program counter while the program runs, and shades
each source line by the time spent in it. The target keeps running while it
is sampled. Time spent in a word compiled into the firmware is put down to
that word, which the report marks "in the firmware".

## 7. The host build

**Use the Host Build** runs the kernel inside VS Code, compiled to
WebAssembly. The console, sending, the stack features and Inspect work as
they do with a target; the features that need hardware do not. The console
changes over to the target when one is connected.

## 8. Commands

| Command | Action |
|---|---|
| Connect, Disconnect | open or close the console |
| Choose Serial Port | select a port when more than one is present |
| Board Menu | open the status bar item's menu |
| Send File, Send Line or Selection | send source to the target |
| Stop | send Ctrl+C to the target, which ends the running word (`?-28`) |
| Flash Firmware | write the firmware, to the BOOTSEL drive or over SWD |
| Save Words to Flash | run `SAVE`, which keeps the dictionary across resets |
| Reset Target | reset the chip: on the Pico 2 through the Debug Probe when OpenOCD is installed, so a CPU that no longer answers is reset too; otherwise by `REBOOT` on the console |
| Restart Holding Escape | reset the chip and send Escape, so the `TURNKEY` word is not run |
| Restart in Safe Mode | reset the chip so that the saved image is not loaded at the next boot; through the Debug Probe it works even when a `TURNKEY` word never returns (Pico 2) |
| Show Console | show the console |
| Inspect Word, Inspect Word at Cursor | for a word, open the Overview's Inspect tab; for a register, the register inspector |
| Show in Memory | open the Memory view at a word or an address |
| Overview | open the Overview panel |
| Pins | open the Overview's Pins tab, showing the board |
| Open the Scope, Plot Word at Cursor | open the scope |
| New Notebook | create a `.fthnb` notebook |
| Debug (SWD) | start the debugger |
| Profile…, Clear Profile | start the profiler, or remove its shading |
| Use the Host Build | run the WebAssembly kernel |
| Install OpenOCD | download Raspberry Pi's build of OpenOCD into the extension's storage |

## 9. forth.json

`forth.json` is kept in the workspace folder. Every field is optional.

| Field | Meaning |
|---|---|
| `board` | the board's name as the Board view shows it (`"Pico 2"`); it selects the register names |
| `libraries` | the folders searched for `\ INCLUDE` files and for words, relative to `forth.json` |
| `port` | the serial port (`"COM3"`); by default the port is found by the probe's USB IDs |
| `baud` | the baud rate; the default is 115200 |
| `main` | the file sent by **Send File** when no Forth file is open |
| `gdb` | the GDB server, as `host:port`; the default is `localhost:3333`, served by OpenOCD, which is started when needed |

## 10. Settings

| Setting | Default | Meaning |
|---|---|---|
| `forth.port` | none | the serial port, when `forth.json` names none (user settings only) |
| `forth.board` | none | the board whose register names are used when no target is connected and there is no `forth.json` |
| `forth.unknownWords` | on | warn about words unknown to the target |
| `forth.stackLens` | on | show the stack lens |
| `forth.hotReload` | on | resend changed words when a sent file is saved |
| `forth.liveValues` | on | show live values |
| `forth.gdbServer` | `localhost:3333` | the GDB server, when `forth.json` names none |
| `forth.startOpenocd` | on | start OpenOCD on attaching if nothing is listening on the GDB port |
| `forth.openocd` | none | a custom command line for the GDB server, run on attaching (user settings only) |
