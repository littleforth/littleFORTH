# RP2350 system block

The files in this folder are compiled into the Pico 2 firmware as the system
block, in flash at 0x1001_F000, by `tools/blockbuild.py rp2350 system`. The
block's files are listed in `lib/rp2350/system.list`, which also names
`../thumb2/call.fth`, `../tools.fth` (`.S`) and `../marker.fth` (`MARKER`). The words are present
from the first boot after the firmware is flashed, and `EMPTY` does not
remove them ([kernel.md](../../../docs/kernel.md), "Library blocks" and
"Saving the dictionary").

| File | Words |
|---|---|
| flash.fth | `FLASH-ERASE` ( a -- ) and `FLASH-WRITE` ( src dst n -- ), for `SAVE` and `EMPTY`; `FLASH-OP`, which runs a boot ROM flash routine with XIP off; `REBOOT-SAFE`, which restarts in safe mode; `REBOOT-BOOTSEL`, which restarts into the USB boot drive; `ROM` ( c1 c2 -- fn ), which finds a boot ROM function; `CALL` ( a b c d fn -- r ), which calls a C function (`../../thumb2/call.fth`) |
| kernel.fth | the kernel's addresses (`DICT0` `SAVE-HDR` `SAVE-DATA` `SAVE-SIZE` `'BOOTINFO` `'HERE` `'LATEST`), made by `tools/kernel_fth.py`; not to be edited |
| save.fth | `SAVE` in image format 2, which the boot loader checks; `EMPTY`, `TURNKEY`, `CRC32` ( a n -- x ) and `UNUSED` ( -- u ) |

`kernel.fth` is made by `tools/kernel_fth.py pico2 lib/rp2350/system/kernel.fth`
and must match the firmware; the build compiles a fresh copy into the block.
