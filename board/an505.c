/* an505.c - the M33 test board (Cortex-M33), run on QEMU's mps2-an521: the
 * mps2 board with the CMSDK UART0 at 0x40200000, in the Pico 2's memory
 * layout (an505.ld), with the save area where the Pico 2 has it, in SSRAM1.
 * Runs the same tests on M33 code that the Pico 2 build compiles to, and the
 * Pico 2's boot loader check of a saved image (board/loader.h): a 4 KB header
 * sector, then 48 KB of data. */
#define UART      0x40200000u
#define SAVE_AREA 0x1000C000u
#define SAVE_DATA_SIZE 49152
#include "cmsdk.h"
