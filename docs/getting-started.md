# Getting started

Blink an LED on a Raspberry Pi Pico 2 or Pico 2 W.

## Requirements

- **Raspberry Pi Pico 2** or **Pico 2 W**.
- **Raspberry Pi Debug Probe.**
  - UART port: the console, on the chip's UART0 (GP0/GP1). The Pico's USB
    port is for power and BOOTSEL flashing only.
  - SWD port: debugger, profiler, flashing without BOOTSEL.
  - A USB-serial adapter on GP0/GP1 gives the console only: no debugger,
    profiler or SWD flashing.
- **VS Code** 1.80 or later.
- **OpenOCD**: the SWD connection for the debugger, profiler and flashing.
  Install: **Forth: Install OpenOCD** (Raspberry Pi's build, with RP2350
  support, into the extension's storage). Linux: also needs `libusb-1.0`,
  `libhidapi` and a udev rule for the probe. Search order: the installed
  copy, `~/.pico-sdk/openocd` (*Raspberry Pi Pico* VS Code extension), PATH.
- LED, 330 Ω resistor, jumper wires, breadboard.
- USB cables for the Pico and the probe.

## 1. Install the extension

Extensions view: search **littleFORTH**, install. Alternative: the `.vsix`
from a [Release](https://github.com/littleforth/littleFORTH/releases),
`...` > *Install from VSIX...*.

Without hardware: **Forth: Use the Host Build** (Command Palette) runs the
kernel in VS Code (WebAssembly). The console switches to the target when one
is connected.

## 2. Examples and libraries

Clone this repository (or download the ZIP) and open the folder in VS Code.
`forth.json` sets the board and the library path:

```json
{
  "board": "Pico 2",
  "libraries": ["lib/rp2350/drivers"]
}
```

For a separate project: same file, `libraries` pointing to a copy of
`lib/rp2350/drivers`.

## 3. Wiring

Probe **U** port (UART) to the Pico:

| Debug Probe UART | Pico 2 / Pico 2 W |
|---|---|
| TX (orange) | GP1 (pin 2) |
| RX (yellow) | GP0 (pin 1) |
| GND (black) | GND (pin 3) |

Probe **D** port (SWD) to the Pico's 3-pin debug header (SWCLK, GND, SWDIO).
Connect the probe and the Pico to USB.

## 4. Flash the firmware

Status bar Forth item, or **Forth: Flash Firmware**:

- Pico in BOOTSEL mode (hold **BOOTSEL** while connecting USB; drive
  `RP2350` appears): `pico2.uf2` is copied to the drive.
- Otherwise: written over SWD with OpenOCD.

Manual: copy `pico2.uf2` from a Release to the `RP2350` drive.

One firmware image for Pico 2 and Pico 2 W.

## 5. Connect

The extension finds the probe by USB VID/PID and connects. Status bar: target
state; click to connect or disconnect. The **Forth** panel (Activity Bar):
Board, Stacks and Words views. The console opens with the banner and a
prompt.

Console:

```
1 2 + .
```

Output: `3`. The stack after each line is shown in the prompt and in the
Stacks view. Errors: `?-` followed by the Forth 2012 throw code; the stack is
cleared.

## 6. Blink

`examples/rp2350/blink.fth`: `LED` is GP28. Connect an LED and 330 Ω
resistor from GP28 to GND, or change the pin number. On-board LED: Pico 2
GPIO 25; Pico 2 W: on the wireless chip, not accessible.

- **Send File** (Ctrl+Shift+Enter): sends the file, after the files named in
  its `\ INCLUDE` lines.
- **Send Line or Selection** (Shift+Enter): sends one line.

Console: `10 BLINK`. **Stop** (Ctrl+.) stops a running word.

Hot reload: on save, only changed words and the words that use them are
resent.

## 7. Debug

**Forth: Debug (SWD)** attaches through the probe; OpenOCD starts
automatically.

- Breakpoint: click the gutter on the `BLINK` line in `blink.fth`.
- Console: `4 BLINK`. Execution stops at the breakpoint.
- Step Over (F10): one word per step. The stack after each word is shown
  beside it in the editor.
- Variables view: data stack, return stack, CPU registers, and the registers
  of the peripheral on the current line (SIO for `SIO.GPIO_OUT_XOR`).
- Continue (F5) runs on; Shift+F5 ends the session.

Profile: **Forth: Profile…**, phrase `10 BLINK`. PC sampling over SWD while
it runs; source lines are shaded by time spent.

## 8. Save to flash

The dictionary is in RAM. **Forth: Save Words to Flash** (or `SAVE`, with
`flash.fth` loaded) copies it to flash; it is restored at boot. `EMPTY REBOOT`
erases it.

A saved image is tied to the kernel build that saved it. After a firmware
update the image is ignored: resend and `SAVE` again.

## Further reading

- [extension.md](extension.md): extension reference.
- [words.md](words.md): kernel word list.
- [lib/rp2350/drivers/README.md](../lib/rp2350/drivers/README.md): drivers
  (GPIO, timers, ADC, PWM, UART, SPI, I2C, watchdog, ...).
- `examples/rp2350/`: timer interrupts, PWM, GPIO cookbook, assembler words.
