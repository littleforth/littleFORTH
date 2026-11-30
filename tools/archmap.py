#!/usr/bin/env python3
"""archmap.py [--write] - the SRAM addresses in docs/architecture.md's Pico 2 memory map,
from the build (build/pico2.elf). Without --write: exit 1 if a document differs.

Each address line in the map ends in a region marker; the address is the symbol's:
  dictionary start  ram_dict    struct sys  sysv    top of .bss  _ebss
"""
import re, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
# this tree's architecture.md, and in a tree with a separate public copy, that one too
DOCS = [ROOT / 'docs/architecture.md'] + sorted(ROOT.glob('*/release/public/docs/architecture.md'))
ELF = ROOT / 'build/pico2.elf'

def symbols():
    out = subprocess.run(['arm-none-eabi-nm', str(ELF)], capture_output=True, text=True, check=True).stdout
    sym = {}
    for line in out.splitlines():
        p = line.split()
        if len(p) == 3: sym[p[2]] = int(p[0], 16)
    return sym

def fmt(a): return '0x%04X_%04X' % (a >> 16, a & 0xFFFF)

# (regex for the SRAM column on a map line, symbol). Group 1 is the address.
RULES = [
    (re.compile(r'(0x2\w{3}_\w{4}) \+-+\+\r?\n(?=.*\| rx ring, data stack\|)'), '_ebss'),
    (re.compile(r'(0x2\w{3}_\w{4}) \| struct sys'), 'sysv'),
    (re.compile(r'(0x2\w{3}_\w{4}) \+-+\+\r?\n(?=.*\| kernel ~8 KB)'), 'ram_dict'),
]

def main():
    write = '--write' in sys.argv
    sym = symbols()
    bad = 0
    for doc in DOCS:
        if not doc.exists(): continue
        s = open(doc, encoding='utf-8', newline='').read()
        new = s
        for rx, name in RULES:
            m = rx.search(new)
            if not m: print(f'{doc.relative_to(ROOT)}: no map line for {name}'); bad += 1; continue
            want = fmt(sym[name])
            if m.group(1) != want:
                if write: new = new[:m.start(1)] + want + new[m.end(1):]
                else: print(f'{doc.relative_to(ROOT)}: {name} is {m.group(1)}, build has {want}'); bad += 1
        if write and new != s: open(doc, 'w', encoding='utf-8', newline='').write(new); print(f'{doc.relative_to(ROOT)}: updated')
    sys.exit(1 if bad else 0)

main()
