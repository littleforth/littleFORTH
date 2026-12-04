# pico2.mk - the RP2350 (Cortex-M33) on the Raspberry Pi Pico 2 and Pico 2 W.
# Own startup (boot block, copy to SRAM), no cortexm.c. --param=min-pagesize=0:
# the boot ROM's table pointer is at address 0x16, which GCC otherwise takes for
# a null-pointer access.
BUILDS += build/pico2.uf2
DIST += build/pico2.uf2 build/rp2350.tbl
FIRMWARE += build/pico2.uf2
SRC_pico2 := src/cg_thumb.c board/pico2.c board/pico2.ld board/loader.h board/pico2.mk
KBASE_pico2 := 0x20000000
BIOFF_pico2 := -DFORTH_SAVE
FLAGS_pico2 := -mcpu=cortex-m33 -DFORTH_SAVE -DNIRQ=52 -DREGTABLE=0x10003000u -DRTB4 -DDICT_SIZE=49152 -DFLASH_AREA_SIZE=53248 -DLOADER -DBLKBASE=0x10000000 -DBLOCKS=0x10007000u --param=min-pagesize=0
# The stamp covers the library blocks' sources too (the files in the two lists,
# the builder): a SAVE image holds calls into the blocks, so firmware whose
# blocks changed must refuse an image made with the old ones. Not kernel.fth,
# which is made from the stamp.
MODSRC_pico2 := lib/rp2350/asm.list lib/rp2350/drivers.list lib/thumb2/block-build.fth tools/blockbuild.py \
  $(addprefix lib/rp2350/,$(shell grep -hv '^\#' lib/rp2350/asm.list lib/rp2350/drivers.list))
STAMP_pico2 := $(call stampof,$(SRC_pico2) $(MODSRC_pico2))

build/pico2.uf2: build/pico2.bin build/rp2350.tbl build/rp2350-asm.blk build/rp2350-drivers.blk tools/uf2.py
	python3 -I tools/uf2.py $< $@ build/rp2350.tbl@0x10003000 build/rp2350-asm.blk@0x10007000 build/rp2350-drivers.blk@0x10019000

# the library blocks (dev/design/architecture-design.md s.2.4, s.2.7), a chain:
# lib/thumb2/asm.fth at 0x1000_7000, then the drivers at 0x1001_9000, compiled on
# the M33 test board under QEMU, then made the Pico 2's. The drivers' RAM follows
# the assembler's, so they are built after it.
BLOCKDEPS := build/an505.elf build/pico2.elf build/rp2350.tbl tools/blockbuild.py tools/kernel_fth.py lib/thumb2/block-build.fth
build/rp2350-asm.blk: $(BLOCKDEPS) lib/thumb2/asm.fth lib/rp2350/asm.list
	python3 -I tools/blockbuild.py rp2350 asm $@
build/rp2350-drivers.blk: $(BLOCKDEPS) build/rp2350-asm.blk lib/rp2350/drivers.list $(wildcard lib/rp2350/drivers/*.fth)
	python3 -I tools/blockbuild.py rp2350 drivers $@
