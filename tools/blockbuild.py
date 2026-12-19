#!/usr/bin/env python3
"""blockbuild.py rp2350 MODULE OUT.bin - build a library block (docs/kernel.md,
"Library blocks").

rp2350 asm | rp2350 drivers: the assembler block and the drivers block, a chain
from 0x1000_7000. Boots the M33 test board's kernel under QEMU (qemu33), which
has the Pico 2's memory layout, with empty block and SAVE areas. Sends: HERE
set above block RAM; the board's kernel.fth; lib/thumb2/block-build.fth;
BLOCK-BEGIN; the files of lib/rp2350/MODULE.list in order (each loads after
the files it uses); BLOCK-END, which checks the block and prints it as hex.
Writes the block's bytes to OUT.bin. Exit status 0 only if the build printed
no error. The drivers' RAM follows the assembler's: build asm
first. Each block is written as built for the M33 test board
(build/rp2350-MODULE-m33.bin), then made the Pico 2's: each veneer's kernel
address is replaced with the Pico 2's address of the same function (from
build/an505.elf and build/pico2.elf), the magic takes the Pico 2's STAMP, and
the kernel words the block copies inline must be alike in both.
"""
import os, re, struct, subprocess, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import run_forth as rf
import kernel_fth

ROOT = rf.ROOT
MODULES = {   # the RP2350's chain: start, size, block RAM's most, the next block, the block before (whose RAM this one's follows)
    "asm": (0x10007000, 20 * 1024, 64, 0x10019000, None),
    "drivers": (0x10019000, 24 * 1024, 512, 0x1001F000, "asm"),
    "system": (0x1001F000, 4 * 1024, 256, 0, "drivers"),
}
VENEER = 0xF000F8DF   # ldr.w pc, [pc, #0]

def symbols(board):   # function address (no Thumb bit) -> name, and back
    nm = subprocess.run(["arm-none-eabi-nm", os.path.join(ROOT, "build", board + ".elf")],
                        capture_output=True, text=True, check=True).stdout
    by = {}
    for p in (l.split() for l in nm.splitlines()):
        if len(p) == 3 and p[1] in "tT":
            by.setdefault(int(p[0], 16) & ~1, p[2])
    return by, {n: a for a, n in by.items()}

def elf_bytes(board, addr, n):   # n bytes at a run address of the board's ELF (its loadable segments)
    d = open(os.path.join(ROOT, "build", board + ".elf"), "rb").read()
    phoff, = struct.unpack_from("<I", d, 28); phsz, phn = struct.unpack_from("<HH", d, 42)
    for i in range(phn):
        t, off, va, pa, fsz = struct.unpack_from("<5I", d, phoff + i * phsz)
        if t == 1 and va <= addr and addr + n <= va + fsz:
            return d[off + addr - va: off + addr - va + n]
    raise SystemExit(f"blockbuild: no bytes at ${addr:08X} in build/{board}.elf")

def inline_names():   # the builtins cg_call may copy inline (wordlist.h flag L): w_<name>
    return re.findall(r'X\((\w+),"(?:[^"\\]|\\.)*",L\)', open(os.path.join(ROOT, "src", "wordlist.h")).read())

def relocate(data, base, size):
    """The block built on the M33 test board, made the Pico 2's (see the module's text)."""
    data = bytearray(data)
    stamp = int(open(os.path.join(ROOT, "build", "pico2.stamp")).read().strip(), 16)
    struct.pack_into("<I", data, 0, 0x464F5254 ^ stamp)
    a505, _ = symbols("an505"); _, p2 = symbols("pico2")
    n, top = 0, size - 8
    while top >= 0 and struct.unpack_from("<I", data, top)[0] == VENEER:
        xt, = struct.unpack_from("<I", data, top + 4)
        name = a505.get(xt & ~1)
        if name is None or name not in p2:
            raise SystemExit(f"blockbuild rp2350: FAIL  veneer at ${base + top:08X}: ${xt:08X} is "
                             f"{name or 'no function'} in an505.elf, not in pico2.elf")
        struct.pack_into("<I", data, top + 4, p2[name] | 1)
        n, top = n + 1, top - 8
    _, a505n = symbols("an505")
    for w in inline_names():
        f = "w_" + w
        if f in a505n and f in p2 and elf_bytes("an505", a505n[f], 24) != elf_bytes("pico2", p2[f], 24):
            x, y = elf_bytes("an505", a505n[f], 24), elf_bytes("pico2", p2[f], 24)
            if x[:x.find(b"\x70\x47") + 2] != y[:y.find(b"\x70\x47") + 2]:   # up to its bx lr
                raise SystemExit(f"blockbuild rp2350: FAIL  {f} differs between an505.elf and pico2.elf")
    return bytes(data), n

def constants(path):
    return {m.group(2): int(m.group(1), 16)
            for m in re.finditer(r"^\$([0-9A-F]+) CONSTANT (\S+)", open(path).read(), re.M)}

def build(board, mode, on, builder, kfth, k, files, begin, ram_top, tag):
    """Sends the build to the board's kernel; returns the dump's bytes, or exits on an error."""
    read = lambda f: open(f, encoding="latin-1").read() + "\n"
    src = (f"{ram_top} {k[chr(39) + 'HERE']} !\n" + read(kfth) + read(os.path.join(ROOT, builder)) + begin +
           "".join(read(f) for f in files) + "BLOCK-END\nCR .( " + rf.MARK + ") CR\n")
    os.environ.pop("FORTH_BLOCK", None); os.environ.pop("FORTH_BLOCK_LIST", None)            # built on an empty block area
    cmd, limit = rf.command(mode)
    text = rf.run(cmd, src, limit)
    os.makedirs(os.path.join(ROOT, "build"), exist_ok=True)
    open(os.path.join(ROOT, "build", f"{tag}-blockbuild.log"), "w").write(text)
    n = re.search(r"^BLK-LEN (\d+)", text, re.M)
    errs = re.findall(r"\?-\d+", text)
    if errs or not n:
        tail = "\n".join(text.strip().splitlines()[-8:])
        print(f"blockbuild {tag}: FAIL  errors={len(errs)}  (build/{tag}-blockbuild.log)\n{tail}")
        sys.exit(1)
    return bytes.fromhex("".join(re.findall(r"^BLK ([0-9A-F]+)", text, re.M)))[:int(n.group(1))]

def kernel_constants(board, on, kfth):
    k = constants(kfth)
    stamp = int(open(os.path.join(ROOT, "build", on + ".stamp")).read().strip(), 16)
    if k["STAMP"] != stamp:      # the block's magic comes from kernel.fth: it must be this kernel's
        print(f"blockbuild {board}: FAIL  {os.path.relpath(kfth, ROOT)} has STAMP ${k['STAMP']:08X}, the kernel "
              f"${stamp:08X}: run tools/kernel_fth.py {on} {os.path.relpath(kfth, ROOT)}")
        sys.exit(1)
    return k

def listed(lib, name):
    return [os.path.join(lib, ln.strip()) for ln in open(os.path.join(lib, name))
            if ln.strip() and not ln.startswith("#")]

def main():
    if len(sys.argv) == 4 and sys.argv[1] == "rp2350" and sys.argv[2] in MODULES:
        return module(sys.argv[2], sys.argv[3])
    sys.exit(__doc__)

def module(name, out):
    """One block of the RP2350's chain, built on the M33 test board, then made the Pico 2's."""
    base, size, bram, nxt, prev = MODULES[name]
    tag = f"rp2350-{name}"
    kfth = os.path.join(ROOT, "build", "an505-kernel.fth")   # the M33 test board's, made now
    open(kfth, "w", newline="\n").write(kernel_fth.text("an505"))
    k = kernel_constants(tag, "an505", kfth)
    ram = k["DICT0"]
    if prev:   # this block's RAM follows the previous block's: its header's RAM end
        ram = struct.unpack_from("<I", open(os.path.join(ROOT, "build", f"rp2350-{prev}-m33.bin"), "rb").read(), 4)[0]
    files = listed(os.path.join(ROOT, "lib", "rp2350"), name + ".list")
    pk = os.path.join(ROOT, "build", "pico2-kernel.fth")   # the system block's kernel.fth: made from this build's
    open(pk, "w", newline="\n").write(kernel_fth.text("pico2"))   # pico2.elf, whatever lib/ holds
    files = [pk if os.path.basename(f) == "kernel.fth" else f for f in files]
    data = build(tag, "qemu33", "an505", "lib/thumb2/block-build.fth", kfth, k, files,
                 f"${base:X} {size} ${ram:X} {bram} ${nxt:X} BLOCK-BEGIN\n", ram + bram, tag)
    h = struct.unpack_from("<8I", data, 0)   # magic, RAM end, table, its length, next, RAM start, RAM image, 0
    open(os.path.join(ROOT, "build", f"{tag}-m33.bin"), "wb").write(data)   # as built: for the M33 test board
    data, nv = relocate(data, base, size)
    used = h[6] + (h[1] - h[5]) - base + 8 * nv
    print(f"blockbuild {tag}: PASS  {used} B of {size} (code {h[2] - base - 32} B, names {h[3]} B, "
          f"RAM image {h[1] - h[5]} B, {nv} veneers {8 * nv} B), block RAM ${h[5]:08X}-${h[1]:08X}")
    open(out, "wb").write(data)

if __name__ == "__main__":
    main()
