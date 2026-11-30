# VS Code extension

Console on the target, language support for Forth source, views of target
state at run time. Setup: [getting-started.md](getting-started.md).

UI: the **Forth** panel in the Activity Bar (Board, Stacks, Words views), the
console, one status bar item, and the commands below.

## Console and editor

- **Console.** Each line executes on the target. Prompt shows the stack:
  `( 3 4 ) ›`. **Stop** (Ctrl+.) sends Ctrl+C: the target
  throws `?-28` (user interrupt) and returns to the prompt. Not in the host
  build.
- **Send.** *Send Line or Selection* (Shift+Enter), *Send File*
  (Ctrl+Shift+Enter). `\ INCLUDE file.fth` lines are followed; included files
  are sent first, once each. A failing line is marked in the editor and listed
  in Problems.
- **Language.** Highlighting, hover with stack effects, completion, Go to
  Definition (F12) across workspace and libraries, warnings for words unknown
  to the target or used before definition.
- **Port detection.** The Debug Probe is found by USB VID/PID; `forth.json` or
  the `forth.port` setting overrides. No littleFORTH response: the extension
  offers to flash the firmware.

## Stack

- **Stack lens.** Stack effect after each source line, `( 3 4 )`, computed
  from stack comments while editing. A definition whose code does not match
  its stack comment is flagged before sending.
- **Stacks view.** The target's data stack, after every line.

## Live

- **Hot reload.** On save of a sent file, changed words and their dependents
  are resent.
- **Live values.** Each register and VARIABLE named in a file: current target
  value at line end, refreshed while the target is idle.
- **Overview.** *Overview*: one panel, four tabs.
  - Words: target dictionary, workspace, primitives by word set.
  - Memory: memory map, user dictionary, stacks.
  - Inspect: source, location, Thumb-2, memory of a word.
  - Pins (Pico 2): traces of SIO.GPIO_IN/OUT, or the header with each pin's
    function and level. Outputs toggle; inputs swap pull-up/pull-down.
- **Scope.** *Open the Scope* or *Plot Word at Cursor*: variables, registers
  or bit fields plotted over time.

## Inspection

- **Inspect.** *Inspect Word at Cursor* (Ctrl+Alt+I), or a word in the Words
  view: the Overview's Inspect tab. Source, location, size, code read back
  from the target as Thumb-2, memory. A register opens in the register
  inspector: value and fields.
- **Memory.** *Show in Memory*: any address as Forth records, labelled cells,
  bytes or disassembly, with a close-up of the surrounding region.
  - Areas: RAM, Flash, Registers.
  - Pointers are links. The address box takes Forth (`HITS`, `' BLINK`,
    `HERE 64 -`).
  - Cells editable in place.
  - Code view in code regions only.
  - Register space: only registers safe to read are read. Excluded: FIFOs,
    write-only registers, peripherals held in reset.
- **Words view.** Words on the target, in the workspace and libraries,
  builtins, registers.

## Notebooks

*New Notebook*: a `.fthnb` file. Cells of Forth executed on the target; each
cell's output and resulting stack shown below it.

## Debugging and profiling

Requires the Debug Probe's SWD port and OpenOCD (*Install OpenOCD*,
[getting-started.md](getting-started.md)).

- **Debug (SWD).** Breakpoints in Forth source. Step per word, stack shown
  per word; step back through recorded stops. Variables and registers in the
  Variables view.
- **Profile.** PC sampling while the program runs; source lines shaded by
  time spent. The target keeps running.

## Host build

*Use the Host Build*: the kernel in VS Code (WebAssembly). Console, send,
stack, inspect: available. Hardware features: not available. The console
switches to the target when one is connected.

## Commands

| Command | Function |
|---|---|
| Connect / Disconnect | open or close the console |
| Choose Serial Port | select a port when more than one is present |
| Board Menu | status bar item menu |
| Send File, Send Line or Selection | send source to the target |
| Stop | Ctrl+C to the target: end the running word (`?-28`) |
| Flash Firmware | write firmware: BOOTSEL drive or SWD |
| Save Words to Flash | `SAVE`: keep the dictionary across resets |
| Reset Target | reset the chip |
| Show Console | show the console |
| Inspect Word, Inspect Word at Cursor | word: Overview, Inspect tab; register: register inspector |
| Show in Memory | Memory view at a word or address |
| Overview | Overview panel |
| Pins | Overview, Pins tab, board view |
| Open the Scope, Plot Word at Cursor | scope |
| New Notebook | new `.fthnb` notebook |
| Debug (SWD) | start the debugger |
| Profile…, Clear Profile | profiler |
| Use the Host Build | WebAssembly kernel |
| Install OpenOCD | download Raspberry Pi's OpenOCD build into the extension's storage |

## forth.json

In the workspace folder. All fields optional.

| Field | Function |
|---|---|
| `board` | board name as in the Board view (`"Pico 2"`); selects register names |
| `libraries` | folders searched for `\ INCLUDE` files and words, relative to `forth.json` |
| `port` | serial port (`"COM3"`); default: found by the probe's USB VID/PID |
| `baud` | default 115200 |
| `main` | file sent by *Send File* when no Forth file is open |
| `gdb` | GDB server, `host:port` (default `localhost:3333`, OpenOCD, started automatically) |

## Settings

| Setting | Default | Function |
|---|---|---|
| `forth.port` | | serial port, when `forth.json` gives none (user settings only) |
| `forth.board` | | board for register names with no target connected and no `forth.json` |
| `forth.unknownWords` | on | warn about words unknown to the target |
| `forth.stackLens` | on | stack lens |
| `forth.hotReload` | on | hot reload |
| `forth.liveValues` | on | live values |
| `forth.gdbServer` | `localhost:3333` | GDB server, when `forth.json` gives none |
| `forth.startOpenocd` | on | start OpenOCD on attach if nothing listens on the GDB port |
| `forth.openocd` | | custom GDB server command line (user settings only) |
