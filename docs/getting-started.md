# Getting started

Commands are given in bold, as they appear in the VS Code Command Palette
(Ctrl+Shift+P); **Forth: Flash Firmware** is an example. Keys are given for
Windows and Linux.
What is typed at the console is shown after the prompt, `›`, and the system's
reply on the lines that follow.

## Requirements

The following are needed:

1. a **Raspberry Pi Pico 2** or **Pico 2 W**;
2. a **Raspberry Pi Debug Probe**, or a USB-serial adapter (see the next
   section);
3. **VS Code**, version 1.80 or later;
4. **OpenOCD**, the program that drives the SWD connection for the debugger,
   the Profiler and flashing. **Forth: Install OpenOCD** downloads Raspberry
   Pi's build, which supports the RP2350, into the extension's storage. On
   Linux, OpenOCD also needs `libusb-1.0`, `libhidapi` and a udev rule for
   the probe. The extension looks for OpenOCD first in its own storage, then
   in `~/.pico-sdk/openocd` (where the *Raspberry Pi Pico* VS Code extension
   installs it), and then on the PATH;
5. an LED, a 330 Ω resistor, jumper wires and a breadboard;
6. USB cables for the Pico and for the probe.

## Connecting to the Pico

The littleFORTH console runs on the chip's UART0, on pins GP0 and GP1. There
are three ways of working:

1. **With the Raspberry Pi Debug Probe.** This is the intended connection.
   The wires are connected as follows:

   | Probe port | Wire | Pico 2 / Pico 2 W |
   |---|---|---|
   | **D** (SWD) | orange | SWCLK |
   | | yellow | SWDIO |
   | | black | GND |
   | **U** (UART) | orange | GP1 (pin 2) |
   | | yellow | GP0 (pin 1) |
   | | black | GND (pin 3) |

   If the Pico has a 3-pin debug connector, the probe's 3-pin cable connects
   the **D** port to it directly.
   Both the probe and the Pico are connected to the PC by USB.
2. **With a USB-serial adapter** on GP0 and GP1. This gives the console
   only. The firmware is flashed through the BOOTSEL drive, and the
   debugger, the Profiler and the fault record cannot be used.
3. **With no board.** **Forth: Use the Host Build** runs the kernel inside
   VS Code, compiled to WebAssembly (section 1). The console, sending source,
   the stack features and Inspect work as they do with a board; the features
   that need hardware do not.

The console does not use the Pico's own USB port. A console on USB needs a
USB device driver in the kernel, which would take several kilobytes; the
whole kernel is less than 8 KB. Keeping the console on UART0 keeps the kernel
small, and leaves the USB port free for the program. The Pico's USB port is
used for power, and for flashing in BOOTSEL mode.

## 1. Install the extension

In the Extensions view, search for **littleFORTH** and install it. Each
[release](https://github.com/littleforth/littleFORTH/releases) also has the
extension as a `.vsix` file, which is installed from the Extensions view with
`...` > *Install from VSIX...*.

**Forth: Use the Host Build** runs the kernel inside VS Code, compiled to
WebAssembly, without a board. The console changes
over to the target when one is connected.

## 2. Examples and libraries

The examples in `examples/rp2350/` can be sent from any folder. A file named
in an `\ INCLUDE` line that is compiled into the firmware is not sent, whether
or not it is on disk. `SAVE`, `EMPTY` and `TURNKEY` are compiled into the
firmware, so nothing needs to be sent for them.

The source of the drivers is needed to change a driver. Clone this
repository, or download it as a ZIP file, and open its folder in VS Code.
The file `forth.json` in the folder names the board and the folder of driver
libraries:

```json
{
  "board": "Pico 2",
  "libraries": ["lib/rp2350/drivers"]
}
```

To work in another folder instead of this repository:

1. Copy `lib/rp2350/drivers` into the folder, for example as `drivers/`.
2. Add a `forth.json` to the folder:

   ```json
   {
     "board": "Pico 2",
     "libraries": ["drivers"]
   }
   ```

The paths in `libraries` are relative to `forth.json`; an absolute path to
the drivers in a clone of this repository also works. The extension searches
these folders for the files named in `\ INCLUDE` lines, and for the
definitions of words.

## 3. Flash the firmware

Choose **Forth: Flash Firmware**, or click the Forth item in the status bar
and choose it from the menu. The firmware is written in one of two ways:

1. if the Pico is in BOOTSEL mode, `pico2.uf2` is copied to the drive it
   presents. To enter BOOTSEL mode, hold the **BOOTSEL** button while
   connecting the Pico's USB cable; a drive named `RP2350` appears;
2. otherwise the firmware is written over SWD by OpenOCD.

The firmware can also be installed by hand, by copying `pico2.uf2` from a
release to the `RP2350` drive. The same firmware image serves the Pico 2 and
the Pico 2 W.

## 4. Connect

The extension finds the probe by its USB vendor and product IDs, and
connects to it. The status bar item shows the state of the target; clicking
it connects or disconnects. The **littleFORTH** panel in the Activity Bar
holds the Board, Stacks, Words, Examples and Documents views. The console opens with the system's name and a
prompt.

Each line typed at the console is executed on the target. For example:

```
› 1 2 + .
3 ok
```

When numbers are left on the stack, the console shows them on the line above
the prompt, and the Stacks view shows them too:

```
› 3 4
( 3 4 )
›
```

The kernel reports an error as `?-` followed by its Forth 2012 throw code,
and then empties the stack. The console shows the word, the name of the
error and its code:

```
› FOO
FOO ? undefined word (-13)
```

## 5. Blink

Open `examples/rp2350/01-blink.fth`. The program drives an LED on GP15, set by
the constant `LED`. Connect an LED and a 330 Ω resistor in series from GP15
to GND, or change the number in `LED` to the pin used. A carrier board with
an LED on each GPIO, such as Cytron's Maker Pi Pico, needs no wiring. The Pico 2's own LED
is on GPIO 25; the Pico 2 W's LED is on its wireless chip, which littleFORTH
cannot reach.

Two commands send source code to the target:

1. **Send File** (Ctrl+Shift+Enter) sends the whole file, after first
   sending any files named in its `\ INCLUDE` lines. A file already
   compiled into the firmware (the assembler, the drivers and the system
   block on the Pico 2)
   is not sent, and the console names it;
2. **Send Line or Selection** (Shift+Enter) sends the current line, or the
   selected text.

Send the file, then type at the console:

```
› 10 BLINK
```

The LED flashes ten times. **Stop** (Ctrl+.) ends a word that is still
running, with the error -28, user interrupt.

When a file that has been sent is saved again, the extension sends only the
words that have changed and the words that use them (hot reload).

## 6. Debug

**Forth: Debug (SWD)** attaches to the target through the probe, and starts
OpenOCD when it is not already running. Then:

1. Set a breakpoint by clicking in the gutter beside the `BLINK` line in
   `01-blink.fth`.
2. Type `4 BLINK` at the console. Execution stops at the breakpoint.
3. Step Over (F10) executes one word at a time. After each step, the stack is
   shown beside the word in the editor.
4. The Variables view shows the data stack, the return stack, the CPU
   registers, and the registers of the peripheral named on the current line:
   on a line with `SIO.GPIO_OUT_XOR`, as in `15-registers.fth`, the registers
   of SIO.
5. Continue (F5) lets the program run on; Shift+F5 ends the session.

**Forth: Profile…** asks for a phrase to run, and samples the program counter
over SWD while it runs. Each source line is then shaded by the time spent in
it ([The Profiler](profile.md)). Send `15-registers.fth`, which flashes the LED
without the drivers, and profile `10 BLINK`: nearly all the time is spent in
its word `WAIT`. In `01-blink.fth` the time is spent in `MS`, which is in the
firmware and has no source lines to shade.

## 7. Save to flash

The dictionary is held in RAM and is lost at a reset. **Forth: Save Words to
Flash**, or the word `SAVE`, copies the
dictionary to flash, and it is restored at every boot. `EMPTY` erases the
saved dictionary and empties the dictionary in RAM; the words of the
firmware's blocks remain.

A saved dictionary belongs to the kernel build that saved it. After the
firmware is updated, the saved dictionary is ignored: send the source again
and use `SAVE` again.

## Further reading

- [The VS Code extension](extension.md)
- [Words](words.md)
- [The Scope](scope.md)
- [The Profiler](profile.md)
- [The Thumb-2 assembler](assembler.md)
- [RP2350 drivers](../lib/rp2350/drivers/README.md)
- [Examples](../examples/rp2350/README.md): one for each peripheral, and
  notebooks that introduce the system a cell at a time
