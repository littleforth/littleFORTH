/* loader.h - the boot loader's check of a saved image (format 2), shared by
 * the Pico 2 (board/pico2.c, run from flash before the kernel) and its QEMU
 * stand-in (board/an505.c). The image is written by
 * lib/rp2350/drivers/save.fth. The board defines SAVE_AREA (the header
 * sector; the data part follows 4 KB above it), SAVE_DATA_SIZE, LOADER_TEXT
 * and LOADER_DATA (the sections the loader's code and strings are placed in)
 * before including this file.
 *
 * Header, the first 256-byte page of the header sector, eight cells:
 *   0 magic ($464F5254 XOR STAMP)   1 format (2)   2 HERE   3 LATEST
 *   4 length of the data, a multiple of 256       5 boot xt, 0: none
 *   6 CRC-32 of the data            7 CRC-32 of cells 0 to 6
 */
#define SAVE_DATA (SAVE_AREA + 4096)

struct bootinfo bootinfo;                      /* written here, read by the kernel (src/hw.c) */
extern uint8_t ram_dict[];

/* CRC-32 as zlib computes it: polynomial $EDB88320, reflected, inverted */
LOADER_TEXT static uint32_t crc32(const uint8_t *p, uint32_t n)
{
    uint32_t c = 0xFFFFFFFFu;
    while (n--) {
        c ^= *p++;
        for (int k = 0; k < 8; k++) c = c >> 1 ^ (0xEDB88320u & -(c & 1));
    }
    return ~c;
}

LOADER_DATA static const char msg_other[] = "saved image is for another build";
LOADER_DATA static const char msg_damaged[] = "saved image damaged";
LOADER_DATA static const char msg_safe[] = "safe mode: saved image skipped";

/* Copies a valid image to the dictionary and fills bootinfo. Returns the
   message to print when an image is present but not restored, else 0. Runs
   after .bss is cleared, since bootinfo and the dictionary are there. */
LOADER_TEXT static const char *image_load(int safe)
{
    const uint32_t *h = (const uint32_t *)SAVE_AREA, *s = (const uint32_t *)SAVE_DATA;
    uint32_t *d = (uint32_t *)ram_dict;
    bootinfo.stamp = STAMP;
    if (h[0] == 0xFFFFFFFFu || h[0] == 0) return 0;   /* erased flash, or memory never written: no image */
    if (safe) return msg_safe;
    if (h[0] != MAGIC || h[1] != 2) return msg_other;
    if (crc32((const uint8_t *)h, 28) != h[7] || h[4] > SAVE_DATA_SIZE || h[4] > DICT_SIZE
        || crc32((const uint8_t *)s, h[4]) != h[6]) return msg_damaged;
    for (uint32_t i = 0; i < h[4] / 4; i++) d[i] = s[i];
    bootinfo.here = h[2]; bootinfo.latest = h[3]; bootinfo.boot = h[5];
    return 0;
}
