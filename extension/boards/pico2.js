// boards/pico2.js - the RP2350 on the Raspberry Pi Pico 2 and Pico 2 W
// (board/pico2.c): console on UART0, GP0/GP1, through the Raspberry Pi Debug Probe.
'use strict';
module.exports = {
  id: 'pico2',
  name: 'Pico 2',
  order: 1,
  chip: 'rp2350',
  chipName: 'RP2350',
  bounds: [128 * 1024, 64 * 1024],               // what littleFORTH may use: flash, RAM (docs/architecture.md)
  chipMemory: ['4 MB', '520 KB'],                // the board's flash and the chip's RAM
  dictSize: 48776,                                 // 48 KB less the blocks' RAM, 376 B (docs/architecture.md s.2)
  firmware: ['pico2.uf2'],
  probes: [['2e8a', '000c']],                      // the Debug Probe's serial port
  openocd: ['-c', 'set USE_CORE cm0', '-f', 'interface/cmsis-dap.cfg', '-f', 'target/rp2350.cfg', '-c', 'adapter speed 5000'],
  saveInForth: true,                               // SAVE, EMPTY are Forth, in the system block (not the kernel)
  blockArea: [0x10007000, 0x10020000],             // the library blocks: the assembler, the drivers, the system block
  blockChain: true,                                // each header links the next (src/forth.h, BLKBASE)
  // the files compiled into those blocks (lib/rp2350/asm.list, drivers.list, system.list):
  // an \ INCLUDE of one is not sent, its words are in the firmware (board.js expand)
  inFirmware: ['thumb2/asm.fth', ...['core', 'gpio', 'timer', 'adc', 'gpio-irq', 'i2c', 'pwm', 'spi', 'trng', 'uart', 'watchdog']
    .map(f => `rp2350/drivers/${f}.fth`), 'rp2350/system/kernel.fth', 'thumb2/call.fth', 'rp2350/system/flash.fth', 'rp2350/system/save.fth', 'tools.fth', 'marker.fth'],
  // the Forth file that stays in RAM (POWMAN), from lib/: packaged with the firmware
  // (tools/firmware.js) so an \ INCLUDE of it works without the repository
  ramLib: ['rp2350/drivers/powman.fth'],
  picture: true,                                   // boardpic.js
  // through the BOOTSEL drive if one is mounted, else through the probe
  flash(fw, { F, openocd }) {
    return F.uf2Drives().length || !openocd ? () => F.flashPico2(fw) : () => F.flashPico2Swd(fw, openocd);
  },
};
