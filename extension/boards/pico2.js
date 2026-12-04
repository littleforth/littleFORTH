// boards/pico2.js - the RP2350 on the Raspberry Pi Pico 2 and Pico 2 W
// (board/pico2.c): console on UART0, GP0/GP1, through the Raspberry Pi Debug Probe.
'use strict';
module.exports = {
  id: 'pico2',
  name: 'Pico 2',
  order: 1,
  chip: 'rp2350',
  dictSize: 48848,                                 // 48 KB less the blocks' RAM, 304 B (docs/architecture.md s.2)
  firmware: ['pico2.uf2'],
  probes: [['2e8a', '000c']],                      // the Debug Probe's serial port
  openocd: ['-c', 'set USE_CORE cm0', '-f', 'interface/cmsis-dap.cfg', '-f', 'target/rp2350.cfg', '-c', 'adapter speed 5000'],
  flashDriver: 'flash.fth',                        // SAVE is Forth (lib/rp2350/drivers)
  blockArea: [0x10007000, 0x10020000],             // the library blocks: the assembler, then the drivers
  blockChain: true,                                // each header links the next (src/forth.h, BLKBASE)
  // the files compiled into those blocks (lib/rp2350/asm.list, drivers.list): an
  // \ INCLUDE of one is not sent, its words are in the firmware (board.js expand)
  inFirmware: ['thumb2/asm.fth', ...['core', 'gpio', 'timer', 'adc', 'gpio-irq', 'i2c', 'pwm', 'spi', 'trng', 'uart', 'watchdog']
    .map(f => `rp2350/drivers/${f}.fth`)],
  // the Forth files that stay in RAM (SAVE, EMPTY, TURNKEY, REBOOT-SAFE, POWMAN), from
  // lib/: packaged with the firmware (tools/firmware.js) so SAVE and an \ INCLUDE of
  // one work without the repository; kernel.fth is made by the same build as the image
  ramLib: ['rp2350/drivers/flash.fth', 'rp2350/drivers/save.fth', 'rp2350/drivers/kernel.fth', 'rp2350/drivers/powman.fth', 'thumb2/call.fth'],
  picture: true,                                   // boardpic.js
  // through the BOOTSEL drive if one is mounted, else through the probe
  flash(fw, { F, openocd }) {
    return F.uf2Drives().length || !openocd ? () => F.flashPico2(fw) : () => F.flashPico2Swd(fw, openocd);
  },
};
