#!/usr/bin/env python3
r"""regtable.py DIR OUT [ROUTINE.elf] - the register table (A12) from a chip's register files.

DIR holds one Forth file per peripheral (lib/<chip>/registers), as
svd2forth.py writes them: the base, then PERIPH.REGISTER constants. Names the
generator had to shorten for the 31-character dictionary limit get their
PERIPH. prefix back here: the table has no such limit.

Each instance has a type: the file's "\ type: NAME" line (svd2forth.py
writes the SVD's groupName, through derivedFrom), or else the instance's
name less trailing digits. INSTANCE.WORD that is no register finds the
library word TYPE.WORD (GPIOA.BASE is GPIO.BASE with GPIOA's base). Instances
of one type with the same registers (names and offsets) share one list, so
UART0 and UART1 store their 22 registers once.

Format, little-endian, byte-packed (the Cortex-M reads unaligned words):
  "RTB3"
  instances:  u8 len, name, u16 where its type starts, u32 base; then 0
  each type:  u8 len, type name; then u8 len, name, u24 offset per member; then 0
  three zero bytes of padding, so a word read at the last field stays inside

With ROUTINE.elf (src/rt/regfind.c, linked at 0) the table is RTB4: the same
lists, with an array of registers whose names differ only by numbers stored
once, as a pattern record, and the lookup routine carried after the data:
  "RTB4", u32 offset of the routine from the table's start, plus 1 (Thumb)
  instances, as above
  each type:  u8 len, type name; then its members; then 0
    plain:    u8 len (< 128), name, u24 offset
    pattern:  u8 len + 128, template (# for each index), u24 offset of the
              first; then for each #: u8 first, u8 count, u16 stride
  zero bytes to a 4-byte boundary, then the routine
A group of names becomes a pattern record when every combination of its
indices exists, no index has a leading 0, the offsets step regularly, and the
record is smaller than the plain records it replaces.
"""
import glob, os, re, struct, subprocess, sys

def chip(dirname):
    """{instance: (base, {member: offset})}"""
    out = {}
    for p in sorted(glob.glob(os.path.join(dirname, "*.fth"))):
        inst = os.path.basename(p)[:-4]
        base, regs, typ = None, {}, re.sub(r"\d+$", "", inst)
        for line in open(p, encoding="latin-1"):
            t = re.match(r"\\ type: (\S+)", line)
            if t:
                typ = t.group(1)
            m = re.match(r"\s*(\$[0-9A-Fa-f]+|\d+)\s+CONSTANT\s+(\S+)", line)
            if not m:
                continue
            v, name = int(m.group(1).replace("$", "0x"), 0), m.group(2)
            if name == inst:
                base = v
            elif name.startswith(inst + "."):
                regs[name[len(inst) + 1:]] = v
            else:
                regs[name] = v                      # prefix dropped for length: give it back
        if base is None:
            sys.exit(f"{p}: no base constant {inst}")
        mem = {}
        for n, v in regs.items():
            off = v - base
            if not 0 <= off < 1 << 24:
                sys.exit(f"{inst}.{n}: offset {off:#x} out of range")
            mem[n] = off
        out[inst] = (base, mem, typ)
    return out

def pattern(tmpl, group):
    """The pattern record for group [(indices, offset)] with template tmpl, or None."""
    h = tmpl.count("#")
    if not h or len(tmpl.encode()) > 127:
        return None
    ranges = []
    for i in range(h):
        xs = [ix[i] for ix, _ in group]
        if any(str(int(x)) != x for x in xs):
            return None                                # a leading 0
        vs = sorted({int(x) for x in xs})
        first, count = vs[0], len(vs)
        if vs[-1] - first + 1 != count or first > 255 or count > 255:
            return None                                # not a whole range
        ranges.append((first, count))
    n = 1
    for _, c in ranges:
        n *= c
    if n != len(group):
        return None                                    # a combination is missing
    at = {tuple(int(x) for x in ix): off for ix, off in group}
    firsts = tuple(f for f, _ in ranges)
    base = at[firsts]
    strides = []
    for i, (f, c) in enumerate(ranges):
        if c == 1:
            strides.append(0); continue
        nxt = list(firsts); nxt[i] += 1
        st = at[tuple(nxt)] - base
        if not 0 <= st < 1 << 16:
            return None
        strides.append(st)
    for ix, off in at.items():
        if base + sum(st * (x - f) for st, x, (f, _) in zip(strides, ix, ranges)) != off:
            return None                                # the offsets do not step regularly
    tb = tmpl.encode()
    return (bytes([128 + len(tb)]) + tb + struct.pack("<I", base)[:3]
            + b"".join(struct.pack("<BBH", f, c, st) for (f, c), st in zip(ranges, strides)))

def members4(members):
    """A type's members as RTB4 records: pattern records where they are smaller."""
    groups = {}
    for n, off in members:
        parts = re.split(r"(\d+)", n)
        tmpl = "".join("#" if i % 2 else x for i, x in enumerate(parts))
        groups.setdefault(tmpl, []).append((tuple(parts[1::2]), off, n))
    out, npat = bytearray(), 0
    for tmpl, g in groups.items():
        plain = b"".join(bytes([len(n.encode())]) + n.encode() + struct.pack("<I", off)[:3] for _, off, n in g)
        rec = pattern(tmpl, [(ix, off) for ix, off, _ in g])
        if rec and len(rec) < len(plain):
            out += rec; npat += 1
        else:
            out += plain
    return bytes(out), npat

def routine(elf):
    """The lookup routine's code and its entry's offset, from ROUTINE.elf (linked at 0)."""
    rel = subprocess.run(["arm-none-eabi-readelf", "-r", elf], capture_output=True, text=True, check=True).stdout
    bad = [l for l in rel.splitlines() if "R_ARM_ABS" in l]
    if bad:
        sys.exit(f"{elf}: the routine uses absolute addresses, so it cannot run from the table: {bad[0].strip()}")
    sym = subprocess.run(["arm-none-eabi-nm", elf], capture_output=True, text=True, check=True).stdout
    entry = next(int(l.split()[0], 16) for l in sym.splitlines() if l.split()[-1] == "regfind")
    out = elf[:-4] + ".bin"
    subprocess.run(["arm-none-eabi-objcopy", "-O", "binary", "-j", ".text", elf, out], check=True)
    return open(out, "rb").read(), entry

def build(insts, elf=None):
    types, tindex = [], {}
    for name, (base, mem, typ) in insts.items():
        key = (typ, tuple(sorted(mem.items())))
        if key not in tindex:
            tindex[key] = len(types)
            types.append(key)
    head = (8 if elf else 4) + sum(1 + len(n.encode()) + 6 for n in insts) + 1
    lists, where, npat = bytearray(), [], 0
    for typ, members in types:
        where.append(head + len(lists))
        tb = typ.encode()
        if not 0 < len(tb) < 32:
            sys.exit(f"{typ}: a type name is 1-31 characters (TYPE.WORD is a dictionary name)")
        lists += bytes([len(tb)]) + tb
        for n, off in members:
            if not 0 < len(n.encode()) < (128 if elf else 256):
                sys.exit(f"{n}: bad name length")
        if elf:
            recs, k = members4(members)
            lists += recs; npat += k
        else:
            for n, off in members:
                nb = n.encode()
                lists += bytes([len(nb)]) + nb + struct.pack("<I", off)[:3]
        lists += b"\0"
    if where and where[-1] >= 1 << 16:
        sys.exit("table over 64 KB: type offsets need more than 16 bits")
    b = bytearray(b"RTB4\0\0\0\0" if elf else b"RTB3")
    for name, (base, mem, typ) in insts.items():
        nb = name.encode()
        b += bytes([len(nb)]) + nb + struct.pack("<HI", where[tindex[(typ, tuple(sorted(mem.items())))]], base)
    b += b"\0"
    assert len(b) == head
    data = b + lists + b"\0\0\0"
    if elf:
        code, entry = routine(elf)
        data += b"\0" * (-len(data) % 4)
        data[4:8] = struct.pack("<I", len(data) + entry + 1)
        data += code
    return bytes(data), len(types), npat

def main():
    insts = chip(sys.argv[1])
    data, nt, npat = build(insts, sys.argv[3] if len(sys.argv) > 3 else None)
    open(sys.argv[2], "wb").write(data)
    regs = sum(len(v[1]) for v in insts.values())
    print(f"{os.path.basename(sys.argv[2])}: {len(insts)} peripherals, {nt} types, {regs} registers"
          + (f", {npat} pattern records" if len(sys.argv) > 3 else "") + f", {len(data)} B")

if __name__ == "__main__":
    main()
