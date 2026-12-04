#!/bin/sh
# sizegate.sh ELF BIN - T1 and T7 for one target image.
# T1: the flash image (BIN: vector table to the end of .data's load copy) < 8192 B (A11).
#     A build with a boot part (section .boot, the Pico 2's boot loader) is
#     measured by its kernel, .ram_image, and its boot part must be < 4096 B.
# T7: RAM = .data + .bss minus the dictionary arena (symbol ram_dict) < 2048 B.
ELF=$1; BIN=$2
[ -f "$ELF" ] && [ -f "$BIN" ] || { echo "size $(basename $ELF): FAIL  not built"; exit 1; }
FLASH=$(stat -c %s "$BIN")
BOOT=$(arm-none-eabi-size -A "$ELF" | awk '$1==".boot"{print $2}')
if [ -n "$BOOT" ]; then
    FLASH=$(arm-none-eabi-size -A "$ELF" | awk '$1==".ram_image"{print $2}')
    [ "$BOOT" -lt 4096 ] || { echo "size $(basename $ELF .elf): boot part $BOOT B (FAIL, limit 4096)"; exit 1; }
fi
RAM=$(arm-none-eabi-size -A "$ELF" | awk '$1==".data"||$1==".bss"||$1==".vtab"||$1==".dict"{s+=$2} END{print s+0}')
DICT=$(arm-none-eabi-nm -S "$ELF" | awk '$4=="ram_dict"{print $2}')
DICT=$((0x${DICT:-0}))
KRAM=$((RAM - ${DICT:-0}))
F=PASS; [ "$FLASH" -lt 8192 ] || F=FAIL
R=PASS; [ "$KRAM" -lt 2048 ] || R=FAIL
echo "size $(basename $ELF .elf): ${BOOT:+boot $BOOT B (limit 4096)  }flash $FLASH B ($F, limit 8192)  kernel RAM $KRAM B ($R, limit 2048)  dictionary ${DICT:-0} B"
[ $F = PASS ] && [ $R = PASS ]
