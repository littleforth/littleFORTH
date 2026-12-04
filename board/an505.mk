# an505.mk - the M33 test board (Cortex-M33, the RP2350's core), run on QEMU's mps2-an521,
# in the Pico 2's memory layout (an505.ld).
BUILDS += build/an505.elf
SRC_an505 := src/cg_thumb.c board/cortexm.c board/an505.c board/an505.ld board/cmsdk.h board/loader.h board/an505.mk
KBASE_an505 := 0x20000000
BIOFF_an505 := -DFORTH_SAVE
FLAGS_an505 := -mcpu=cortex-m33 -DFORTH_SAVE -DECHO=0 -DNIRQ=52 -DREGTABLE=0x10003000u -DRTB4 -DDICT_SIZE=49152 -DRAM_IMAGE -DFLASH_AREA_SIZE=53248 -DLOADER -DBLKBASE=0x10000000 -DBLOCKS=0x10007000u
STAMP_an505 := $(call stampof,$(SRC_an505))
