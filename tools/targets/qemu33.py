"""qemu33: build/an505.elf on QEMU's mps2-an521, a Cortex-M33 (the RP2350's core).
FORTH_BLOCK=FILE[@ADDR],...: QEMU loads those library blocks too, at ADDR (default
0x10007000, the first of the chain; tools/blockbuild.py rp2350 MODULE)."""
import os
def command(root, exe):
    b = [f if "@" in f else f + "@0x10007000" for f in os.environ.get("FORTH_BLOCK", "").split(",") if f]
    return ["qemu-system-arm", "-M", "mps2-an521",
            "-nographic", "-monitor", "none", "-serial", "stdio",
            "-kernel", os.path.join(root, "build", "an505.elf"),
            "-device", "loader,file=" + os.path.join(root, "build", "rp2350.tbl") + ",addr=0x10003000"] + [x for f in b for x in ("-device", "loader,file={},addr={}".format(*f.rsplit("@", 1)))], 600
