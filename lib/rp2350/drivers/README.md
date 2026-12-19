# RP2350 drivers

Each file in this folder holds the driver words for one type of RP2350 peripheral.

The words are named `TYPE.WORD`. For a peripheral with several instances
(UART, SPI, I2C, TIMER), the word takes the instance's base address as its
last argument, and the form `INSTANCE.WORD` supplies it: `$41 UART1.EMIT` is
the same as `$41 UART1 UART.EMIT`. The register names (`UART1.UARTDR`,
`IO_BANK0`) come from the register table in the firmware, so no register
files need to be loaded. Each file names the files it needs in `\ INCLUDE`
lines, and describes its use at the top.

When this folder is named as a library in `forth.json`
(`"libraries": ["lib/rp2350/drivers"]`), a line such as `\ INCLUDE gpio.fth`
finds the file from any folder. A file that is in the firmware is not sent
in any case (see "In the firmware", below).

| File | Words |
|---|---|
| core.fth | `UNRESET` `HOLD-RESET` |
| gpio.fth | `GPIO.OUT` `.IN` `.IN-PULLUP` `.IN-PULLDOWN` `.READ` `.HIGH` `.LOW` `.TOGGLE` `.OD` `.OD-LOW` `.OD-RELEASE` `.FUNC` `.DRIVE` |
| gpio-irq.fth | `GPIO.FALL` `.RISE` `.BOTH` `.IRQ-ON` `.IRQ-OFF` `.IRQ-CLEAR` `.IRQ?` `GPIO.IRQ` |
| timer.fth | `TIMER0.INIT` `US` `MS` `MICROS`; the alarms `TIMERn.HANDLER!` `.ALARM-IN` `.ALARM-AT` `.ALARM-EVERY` `.ALARM-OFF` `.ALARM-CANCEL` `.ALARM?` `.FIRED?` `.CLEAR` |
| adc.fth | `ADC.INIT` `.READ` `.PIN` `.TEMP` `.MV` |
| pwm.fth | `PWM.RESET` `.START` `.START-PC` `.DUTY` `.FREQ` `.ON` `.OFF` `.PAIR` |
| watchdog.fth | `WATCHDOG.START` `.KICK` `.STOP` `.FORCE` `.LEFT` `.WHY` |
| powman.fth | `POWMAN.KEEP` `.KEPT` `.WAKE` `.REQUEST` `.NOW` `.SLEEP` (experimental) |
| trng.fth | `TRNG.INIT` `.RANDOM` `.CHOOSE` |
| spi.fth | `SPIn.INIT` `.PINS` `.FORMAT` `.CS` `.SELECT` `.DESELECT` `.XFER` `.SEND` `.RECV` `.WRITE` `.READ` `.EXCHANGE` |
| i2c.fth | `I2Cn.INIT` `.PINS` `.WRITE` `.READ` `.WRITE-NOSTOP` `.REG!` `.REG@` `.PROBE` `.SCAN` `.ERROR` |
| uart.fth | `UART1.INIT` `.PINS` `.DRAIN` `.FORMAT` `.EMIT` `.TYPE` `.FLUSH` `.KEY?` `.KEY` `.KEY-WAIT` `.BUFFER` `.UNBUFFER` |

Every instance also has `.RESET`, and the UART, SPI and I2C instances have
`.IRQ`, which gives the instance's interrupt number. The interrupt number of
a timer alarm is given by `alarm TIMERn.IRQ`.

## In the firmware

Which block a file is compiled into is decided by the lists in `lib/rp2350/`
(`asm.list`, `drivers.list`, `system.list`), not by the folder the file is in:
the folders only keep the files apart for the reader ([kernel.md](../../../docs/kernel.md),
"Library blocks"). The system block's own files are in `lib/rp2350/system/`.

The Pico 2 firmware carries these files already compiled, as the drivers
block in flash at 0x1001_9000 (`lib/rp2350/drivers.list`): core, gpio,
timer, adc, gpio-irq, i2c, pwm, spi, trng, uart and watchdog. Their words
are present at every boot and take no dictionary space; their variables and
tables take 268 bytes of RAM below the dictionary, and start with the values
the files give them. A second block, the system block at 0x1001_F000
(`lib/rp2350/system.list`), holds `system/kernel.fth`, `system/flash.fth`,
`system/save.fth`, `lib/thumb2/call.fth`, `lib/tools.fth` and `lib/marker.fth`, so `SAVE`,
`EMPTY`, `TURNKEY`, `MARKER`, `.S`, `UNUSED`, `REBOOT-SAFE` and
`REBOOT-BOOTSEL` are present from the first boot; its RAM takes 72 bytes more, and holds `FLASH-OP`, the code
that runs while the flash is switched off. One file is in neither block and
is sent from source: `powman.fth`, which is experimental. A file sent from source defines its words again in the
dictionary, and the dictionary's words are found before the block's: a
driver is changed this way without new firmware. An `\ INCLUDE` of a file in
the block is not sent by the extension, so an example that includes
`gpio.fth` uses the block's words.

### Changing a driver

A driver in the block is changed by editing its file and sending it with
Send File. The file itself is sent, although it is in the block; the files
it names in `\ INCLUDE` lines that are in the block are not. Its words are
compiled into the dictionary, and from then on are found before the block's
words of the same names. `SAVE` keeps them: after a reset the changed words
are present again, without the file being sent. For example, with `gpio.fth`
changed and sent:

```
SAVE REBOOT
```

The board restarts, restores the saved image, and `GPIO.TOGGLE` is the
changed word.

Three points are to be noted:

1. Words already compiled keep calling the words they were compiled with.
   The words of the block's other files, such as those of `adc.fth`, which
   call the words of `gpio.fth`, still call the block's copies. Such a file
   is sent as well if its words are to use the changed ones.
2. The changed file takes dictionary space, as any file sent does. `HERE .`
   typed before and after the file is sent shows how much.
3. Firmware whose blocks differ from those a saved image was made with does
   not restore it, since the image's words call the blocks' words at fixed
   addresses. The board then reports `saved image is for another build`, and
   the files are sent again.

Loaded from source, all the files together take about 19 KB of dictionary. Every register write
is checked on the PC against a simulated memory (`make check`, gate E4), and
the procedures are checked against the RP2350 datasheet (RP-008373-DS-3,
2026-11-18). The two I2C instances keep separate state, so an interrupt
handler may use one while the other is busy.

Points to note from the datasheet:

1. clk_adc must run at 48 MHz (section 12.4.3), so `ADC.INIT` starts PLL_USB
   to provide it.
2. On A2 chips (erratum RP2350-E9), an input with the pull-down enabled and
   its input buffer on can stick near 2.2 V. `GPIO.IN-PULLDOWN` therefore
   leaves the buffer off, and `GPIO.READ` turns it on only for the read. A
   pull-up, or an external pull-down of 8.2 kΩ or less, is not affected.
