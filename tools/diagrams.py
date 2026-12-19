#!/usr/bin/env python3
"""diagrams.py [--write] - the architecture drawings in docs/img/ (SVG), in one style.
Without --write: exit 1 if a drawing differs from what the build gives.

Numbers that come from the build are read from it: register table records from
build/CHIP.tbl. The memory maps are drawn by tools/archmap.py, in the same style.

  word-header.svg      a definition: header bytes, flags byte, the chain
  save-boot.svg        SAVE and the boot loader: the format 2 image
  lookup-rp2350.svg    the order interpret tries a token in
  regtable-rp2350.svg  the RTB4 format, with real records
  asm-stack.svg        the registers in a CODE word, and the data stack

Drawings for the private parts of the dev repo are made by modules there,
loaded when present: dev/ports/ports.py (ports not yet released) and
dev/design/drawings.py (proposals). Each gives DRAWINGS: [(folder, name, function)].
"""
import struct, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# fill, stroke: one colour per kind of thing, as in the memory maps
KERNEL = ('#dbe6fb', '#4a72c4'); DICT = ('#dcf1e2', '#3d9a5b'); TABLE = ('#ebe2fa', '#7d5bc4')
SAVE = ('#fde6d2', '#d27a2c'); STACK = ('#fff1c4', '#c9a227'); VARS = ('#eceff3', '#8a94a6')
FREE = ('#ffffff', '#b8bec9')
STYLE = ('<style>text{font-family:-apple-system,"Segoe UI",Helvetica,Arial,sans-serif;fill:#1f2328}'
         '.h{font-size:16px;font-weight:600}.b{font-size:13px;font-weight:600}'
         '.m{font-family:ui-monospace,Consolas,monospace;font-size:13px;font-weight:600}'
         '.c{font-family:ui-monospace,Consolas,monospace;font-size:12px}'
         '.f{font-size:13px;fill:#6e7781}.s{font-size:12px;fill:#57606a}.d{font-size:11.5px;fill:#57606a}'
         '.a{font-family:ui-monospace,Consolas,monospace;font-size:11px;fill:#57606a}</style>')
DEFS = ('<defs><marker id="ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" '
        'orient="auto-start-reverse"><path d="M0 0 L10 5 L 0 10 z" fill="#57606a"/></marker></defs>')


def esc(t): return str(t).replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')
def hx(a): return '0x%04X_%04X' % (a >> 16, a & 0xFFFF)


class D:
    def __init__(self, w=880): self.w, self.o = w, []
    def rect(self, x, y, w, h, c, dash=False, rx=0):
        self.o.append(f'<rect x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" rx="{rx}" fill="{c[0]}" '
                      f'stroke="{c[1]}"' + (' stroke-dasharray="4 3"' if dash else '') + '/>')
    def fill(self, x, y, w, h, colour):          # a fill with no outline (to join cells)
        self.o.append(f'<rect x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" fill="{colour}"/>')
    def text(self, x, y, t, cls, anchor='start'):
        self.o.append(f'<text x="{x:.1f}" y="{y:.1f}" class="{cls}" text-anchor="{anchor}">{esc(t)}</text>')
    def box(self, x, y, w, h, c, title, sub=None, dash=False, cls='b', anchor='middle', rx=4):
        self.rect(x, y, w, h, c, dash, rx)
        tx = x + w / 2 if anchor == 'middle' else x + 10
        if sub: self.text(tx, y + h / 2 - 3, title, cls, anchor); self.text(tx, y + h / 2 + 13, sub, 'd', anchor)
        else: self.text(tx, y + h / 2 + 5, title, cls, anchor)
    def line(self, pts, arrow=True, dash=False):
        d = 'M' + ' L'.join(f'{x:.1f} {y:.1f}' for x, y in pts)
        self.o.append(f'<path d="{d}" fill="none" stroke="#57606a" stroke-width="1.5"'
                      + (' stroke-dasharray="4 3"' if dash else '') + (' marker-end="url(#ar)"' if arrow else '') + '/>')
    def bracket(self, x1, x2, y, t, t2=None):
        self.o.append(f'<path d="M{x1 + 2:.1f} {y:.1f} v6 H{x2 - 2:.1f} v-6" fill="none" stroke="#8a94a6"/>')
        self.text((x1 + x2) / 2, y + 22, t, 'b', 'middle')
        if t2: self.text((x1 + x2) / 2, y + 38, t2, 'd', 'middle')
    def svg(self, h):
        w = self.w
        return '\n'.join([f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">',
                          STYLE, DEFS, f'<rect width="{w}" height="{h}" rx="8" fill="#f6f8fa"/>'] + self.o + ['</svg>']) + '\n'


# ---- build facts ----
def nm(elf):
    out = subprocess.run(['arm-none-eabi-nm', '-S', str(ROOT / 'build' / elf)], capture_output=True, text=True, check=True).stdout
    s = {}
    for line in out.splitlines():
        p = line.split()
        if len(p) == 4: s[p[3]] = (int(p[0], 16), int(p[1], 16))
        elif len(p) == 3: s[p[2]] = (int(p[0], 16), 0)
    return s


def table(chip):
    """{instance: (record offset, type offset, base)}, {type offset: (name, [(member, offset)])}, size.
    In RTB4 a pattern member is (template, first offset, [(first, count, stride)], record offset)."""
    b = (ROOT / 'build' / f'{chip}.tbl').read_bytes()
    rtb4 = b[:4] == b'RTB4'
    inst, i = {}, 8 if rtb4 else 4
    while b[i]:
        n = b[i]; name = b[i + 1:i + 1 + n].decode()
        t, base = struct.unpack('<HI', b[i + 1 + n:i + 7 + n]); inst[name] = (i, t, base); i += 7 + n
    types = {}
    for _, t, _ in inst.values():
        if t in types: continue
        n = b[t]; tn = b[t + 1:t + 1 + n].decode(); j = t + 1 + n; mem = []
        while b[j]:
            m = b[j] & 0x7F; nm = b[j + 1:j + 1 + m].decode(); off = int.from_bytes(b[j + 1 + m:j + 4 + m], 'little')
            if b[j] & 0x80:
                h = nm.count('#')
                ix = [struct.unpack('<BBH', b[j + 4 + m + 4 * k:j + 8 + m + 4 * k]) for k in range(h)]
                mem.append((nm, off, ix, j)); j += 4 + m + 4 * h
            else:
                mem.append((nm, off)); j += 4 + m
        types[t] = (tn, mem)
    return inst, types, len(b)


# ---- word header ----
def word_header():
    d = D(); X0 = 40
    d.text(X0, 26, 'A word in the dictionary: header and code, example  : BLINK', 'h')
    bw, y, h = 44, 60, 40
    x = X0
    d.rect(x, y, 4 * bw, h, VARS); d.text(x + 2 * bw, y + 25, '→ previous header', 's', 'middle'); x += 4 * bw
    d.rect(x, y, bw, h, SAVE); d.text(x + bw / 2, y + 25, '0x05', 'm', 'middle'); x += bw
    for c in 'BLINK': d.rect(x, y, bw, h, DICT); d.text(x + bw / 2, y + 25, c, 'm', 'middle'); x += bw
    for _ in range(2): d.rect(x, y, bw, h, FREE, True); d.text(x + bw / 2, y + 25, '·', 'm', 'middle'); x += bw
    for off in (0, 4, 5, 10, 12): d.text(X0 + off * bw + 3, y - 6, f'+{off}', 'a')
    cw = d.w - 40 - x
    d.rect(x, y, cw, h, KERNEL); d.text(x + 12, y + 25, 'Thumb code: push {lr} … pop {pc}', 'b')
    d.bracket(X0, X0 + 4 * bw, y + h + 6, 'link', '4 B')
    d.bracket(X0 + 4 * bw, X0 + 5 * bw, y + h + 6, 'flags', '1 B: 0x05')
    d.bracket(X0 + 5 * bw, X0 + 10 * bw, y + h + 6, 'name', '1–31 B')
    d.bracket(X0 + 10 * bw, X0 + 12 * bw, y + h + 6, 'pad', 'to 4 B')
    d.bracket(X0 + 12 * bw, x + cw, y + h + 6, 'code', 'starts 4-byte aligned')
    d.text(X0, y + h + 80, 'header address = LATEST (newest word) or the next word’s link.   xt = code address | 1 (Thumb bit).   '
           'Header size = 4 + (1 + name length, rounded up to 4).', 'd')
    y2 = 230; d.text(X0, y2, 'Length and flags byte (+4)', 'h')
    bw2, y = 88, y2 + 30
    for i, (n, v, c) in enumerate([('IMMEDIATE', '0x80', STACK), ('hidden', '0x40', STACK), ('0', 'unused', VARS)]):
        d.rect(X0 + i * bw2, y, bw2, h, c); d.text(X0 + i * bw2 + bw2 / 2, y + 18, n, 'b', 'middle'); d.text(X0 + i * bw2 + bw2 / 2, y + 33, v, 'd', 'middle')
    for i in range(3, 8): d.rect(X0 + i * bw2, y, bw2, h, SAVE)
    d.fill(X0 + 3 * bw2 + 1, y + 1, 5 * bw2 - 2, h - 2, SAVE[0])
    d.text(X0 + 5.5 * bw2, y + 18, 'name length', 'b', 'middle'); d.text(X0 + 5.5 * bw2, y + 33, '1–31  (BLINK: 5)', 'd', 'middle')
    for i in range(8): d.text(X0 + i * bw2 + bw2 / 2, y - 6, f'bit {7 - i}', 'a', 'middle')
    d.text(X0, y + h + 22, 'IMMEDIATE: runs while compiling.   hidden: set by : while the word is being defined, cleared by ;  so a word cannot find itself.', 'd')
    y3 = 360; d.text(X0, y3, 'The chain: newest first, each link to the previous header', 'h')
    y, bh, xx, prev = y3 + 22, 40, X0, None
    for n, sub, c in [('LATEST', 'struct sys', VARS), ('BLINK', 'newest', DICT), ('LED', None, DICT), ('…', None, FREE), ('first word', 'link = 0', DICT)]:
        d.box(xx, y, 118, bh, c, n, sub, dash=(n == '…'))
        if prev: d.line([(prev, y + bh / 2), (xx - 2, y + bh / 2)])
        prev = xx + 118; xx += 154
    d.text(X0, y + bh + 22, 'A link of 0 ends the chain; find then searches the builtins.', 'd')
    return d.svg(y3 + 22 + bh + 40)


# ---- the assembler's registers and the data stack (docs/assembler.md; src/forth.h DS_TOP, src/interp.c dstack) ----
def asm_stack():
    d = D(); X0 = 40
    d.text(X0, 26, 'The registers in a CODE word', 'h')
    use = {6: ('tos', STACK), 5: ('psp', STACK), 13: ('sp', KERNEL), 14: ('lr', KERNEL), 15: ('pc', KERNEL)}
    bw, y, h = 50, 50, 40
    for r in range(16):
        x = X0 + r * bw
        name, c = use.get(r, (None, FREE if r in (0, 1, 2, 3, 12) else VARS))
        d.rect(x, y, bw, h, c)
        d.text(x + bw / 2, y + (17 if name else 25), f'r{r}', 'm', 'middle')
        if name: d.text(x + bw / 2, y + 33, name, 'd', 'middle')
    ly = y + h + 24
    for i, (c, t) in enumerate([(STACK, 'data stack: tos, psp'), (FREE, 'free: r0–r3, r12'),
                                (VARS, 'preserve: r4, r7–r11'), (KERNEL, 'machine stack, return, pc')]):
        x = X0 + i * 200
        d.rect(x, ly - 11, 14, 14, c); d.text(x + 20, ly, t, 's')
    # the data stack: three states
    y2 = 170; d.text(X0, y2, 'The data stack (Pico 2): 2 40 on the stack, then r0 popd, or tos pushd,', 'h')
    cells = [0x2000059C, 0x200005A0, 0x200005A4]
    states = [('2 40 on the stack', {0x200005A0: '2'}, 0x200005A0, '40', None),
              ('after  r0 popd,', {}, 0x200005A4, '40', 'r0 = 2'),
              ('after  tos pushd,', {0x2000059C: '40', 0x200005A0: '2'}, 0x2000059C, '40', None)]
    cw, ch, top = 120, 34, y2 + 50
    for i, (title, mem, psp, tos, extra) in enumerate(states):
        x = X0 + 100 + i * 250
        d.text(x + cw / 2, top - 12, title, 'b', 'middle')
        for j, a in enumerate(cells):
            cy = top + j * ch
            if i == 0: d.text(X0 + 90, cy + 22, hx(a), 'a', 'end')
            if a in mem: d.rect(x, cy, cw, ch, STACK); d.text(x + cw / 2, cy + 22, mem[a], 'm', 'middle')
            else: d.rect(x, cy, cw, ch, FREE, True); d.text(x + cw / 2, cy + 22, 'not an item', 'd', 'middle')
            if a == psp: d.line([(x + cw + 44, cy + ch / 2), (x + cw + 4, cy + ch / 2)]); d.text(x + cw + 48, cy + ch / 2 + 4, 'psp', 'm')
        ty = top + 3 * ch + 14
        d.rect(x, ty, cw, ch, STACK); d.text(x + cw / 2, ty + 22, f'tos (r6) = {tos}', 'm', 'middle')
        if extra: d.text(x + cw / 2, ty + ch + 20, extra, 'm', 'middle')
    ny = top + 4 * ch + 64
    d.text(X0, ny, 'Full descending: psp points at the second item; the stack grows towards lower addresses, 4 bytes an item.', 'd')
    d.text(X0, ny + 18, 'Empty: psp = 0x2000_05A8.   DEPTH = (0x2000_05A8 − psp) / 4.   The 64 cells are 0x2000_04AC–0x2000_05AB.', 'd')
    return d.svg(ny + 36)


# ---- SAVE and boot (as built: lib/rp2350/system/save.fth, the boot loader in board/loader.h) ----
def kpath(chip):   # the chip's kernel.fth: lib/CHIP/system/ (the Pico 2's system block), else lib/CHIP/drivers/
    p = ROOT / 'lib' / chip / 'system' / 'kernel.fth'
    return p if p.exists() else ROOT / 'lib' / chip / 'drivers' / 'kernel.fth'


def kconst(chip):
    import re
    kf = kpath(chip).read_text()
    return {m.group(2): int(m.group(1), 16) for m in re.finditer(r'\$([0-9A-F]+) CONSTANT (\S+)', kf)}


def save_boot():
    k = kconst('rp2350')
    d = D(); X0 = 40
    d.text(X0, 26, 'SAVE and boot: the dictionary is copied whole, to and from the same RAM addresses', 'h')
    y, h = 64, 70
    d.box(X0, y, 200, h, DICT, 'RAM dictionary', f"DICT0 {hx(k['DICT0'])} … HERE")
    sx, sw = 320, 300
    d.rect(sx, y, 90, h, SAVE); d.text(sx + 45, y + h / 2 - 3, 'header', 'b', 'middle'); d.text(sx + 45, y + h / 2 + 13, '4 KB sector', 'd', 'middle')
    d.rect(sx + 90, y, sw - 90, h, DICT); d.text(sx + 90 + (sw - 90) / 2, y + h / 2 - 3, 'data', 'b', 'middle')
    d.text(sx + 90 + (sw - 90) / 2, y + h / 2 + 13, f"length B, whole 256 B pages; {k['SAVE-SIZE'] // 1024} KB", 'd', 'middle')
    d.text(sx, y - 8, 'SAVE area (flash)', 'b')
    d.text(sx, y + h + 16, hx(k['SAVE-HDR']), 'a'); d.text(sx + 94, y + h + 16, hx(k['SAVE-DATA']), 'a')
    d.box(700, y, 160, h, DICT, 'RAM dictionary', 'same addresses')
    d.line([(X0 + 200 + 4, y + h / 2), (sx - 4, y + h / 2)]); d.text((X0 + 200 + sx) / 2, y + h / 2 - 8, 'SAVE', 'b', 'middle')
    d.line([(sx + sw + 4, y + h / 2), (700 - 4, y + h / 2)]); d.text((sx + sw + 700) / 2, y + h / 2 - 8, 'boot', 'b', 'middle')
    # the header page: eight cells
    y1 = y + h + 64
    d.text(X0, y1 - 10, 'Header page (format 2): the first 256 B of the header sector, eight cells; the rest reads $FF', 'b')
    cells = [('+0', 'magic', 'XOR STAMP'), ('+4', 'format', '2'), ('+8', 'HERE', 'at SAVE'),
             ('+12', 'LATEST', 'at SAVE'), ('+16', 'length', 'data, B'), ('+20', 'boot', 'TURNKEY xt'),
             ('+24', 'crc_body', 'of the data'), ('+28', 'crc_head', 'of +0 to +27')]
    cw = 102
    for i, (off, name, what) in enumerate(cells):
        cx = X0 + i * cw
        d.box(cx, y1, cw, 46, SAVE, name, what)
        d.text(cx + 2, y1 + 60, off, 'a')
    d.text(X0, y1 + 82, 'magic: $464F5254 XOR the build’s STAMP.  boot: 0 when no TURNKEY word is set.  CRC-32 as zlib: polynomial $EDB88320.', 'd')
    y2 = y1 + 116
    d.text(X0, y2, 'SAVE  (lib/rp2350/system/save.fth)', 'b')
    for i, t in enumerate(['1. erase the header sector: no valid header remains',
                           '2. erase the data sectors the image needs (4 KB each)',
                           '3. write the dictionary to the data part',
                           '4. CRC-32 of the dictionary in RAM',
                           '5. write the header page last',
                           '   a SAVE cut short leaves no header, so no image']):
        d.text(X0, y2 + 22 + i * 18, t, 's')
    d.text(460, y2, 'Boot  (the boot loader, board/loader.h)', 'b')
    for i, t in enumerate(['1. header erased: no image, no message',
                           '2. safe mode: the image is skipped',
                           '3. magic and format checked: another build’s image is rejected',
                           '4. crc_head, then crc_body checked: a damaged image is rejected',
                           '5. copy length bytes to DICT0; HERE, LATEST and boot to the kernel',
                           '   a rejected image is reported; the dictionary starts empty']):
        d.text(460, y2 + 22 + i * 18, t, 's')
    return d.svg(y2 + 22 + 6 * 18 + 16)


# ---- token lookup ----
EXAMPLES = {'rp2350': ('UART0', 'UARTDR', 'UART1', 'EMIT')}   # a port adds its own (dev/ports/ports.py)


def lookup(chip):
    inst, types, _ = table(chip)
    i0, mem, i1, word = EXAMPLES[chip]
    _, t0, b0 = inst[i0]; off = dict(m for m in types[t0][1] if len(m) == 2)[mem]
    _, t1, b1 = inst[i1]; tname = types[t1][0]
    d = D(); X0 = 40
    d.text(X0, 26, 'Looking up a token: interpret tries each in turn', 'h')
    blk = chip == 'rp2350'        # the RP2350's library blocks; other chips' drawings are left as they were
    y, h, w, gap = (52, 56, 118, 22) if blk else (52, 56, 132, 26)
    fmt = (ROOT / 'build' / f'{chip}.tbl').read_bytes()[:4].decode()
    steps = [('RAM dictionary', 'newest first', DICT)] + ([('library blocks', 'in flash', STACK)] if blk else []) + [('builtins', 'in the kernel', KERNEL), ('register table', f'{fmt}, in flash', TABLE),
             ('number', 'in BASE', VARS), ('?-13', 'undefined', SAVE)]
    for i, (n, sub, c) in enumerate(steps):
        x = X0 + i * (w + gap)
        d.box(x, y, w, h, c, n, sub)
        if i: d.line([(x - gap + 2, y + h / 2), (x - 3, y + h / 2)])
        if i < len(steps) - 1: d.text(x + w / 2, y + h + 18, 'found: run or compile' if i < len(steps) - 2 else 'push it', 'd', 'middle')
    d.text(d.w - 40, 26, '→  not found', 's', 'end')
    y2 = y + h + 54
    d.text(X0, y2, f'Register table, three forms ({chip.upper()} examples, from build/{chip}.tbl)', 'b')
    rows = [(i0, f'base: {hx(b0)}'), (f'{i0}.{mem}', f'base + offset: {hx(b0)} + 0x{off:X} = {hx(b0 + off)}'),
            (f'{i1}.{word}', f'no member {word}: runs the dictionary word {tname}.{word} with {i1}’s base ({hx(b1)}) on the stack')]
    for i, (tok, res) in enumerate(rows):
        yy = y2 + 14 + i * 36
        d.box(X0, yy, 190, 28, TABLE, tok, cls='m', anchor='start')
        d.line([(X0 + 194, yy + 14), (X0 + 226, yy + 14)])
        d.text(X0 + 234, yy + 19, res, 's')
    if blk:
        d.text(X0, y2 + 14 + 3 * 36 + 14, 'A word in the dictionary therefore takes precedence over a block word, a block word over a builtin, and all three over register names.', 'd')
        d.text(X0, y2 + 14 + 3 * 36 + 32, 'One driver word serves every instance of a type.', 'd')
        return d.svg(y2 + 14 + 3 * 36 + 52)
    d.text(X0, y2 + 14 + 3 * 36 + 14, 'A word in the dictionary therefore takes precedence over a builtin, and both over register names. One driver word serves every instance of a type.', 'd')
    return d.svg(y2 + 14 + 3 * 36 + 34)


# ---- register table format ----
PATTERN = {'rp2350': ('IO_BANK0', 'GPIO#_CTRL')}      # an instance and one of its pattern records


def regtable(chip):
    raw = (ROOT / 'build' / f'{chip}.tbl').read_bytes()
    if raw[:4] != b'RTB4':
        return regtable3(chip)
    inst, types, size = table(chip)
    entry = struct.unpack('<I', raw[4:8])[0] - 1
    i0, _, i1, _ = EXAMPLES[chip]
    a0, t0, b0 = inst[i0]; a1, t1, b1 = inst[i1]
    plain = [m for ty in types.values() for m in ty[1] if len(m) == 2]
    pats = [m for ty in types.values() for m in ty[1] if len(m) == 4]
    d = D(); X0 = 40; h = 40
    d.text(X0, 26, f'Register table (RTB4): {chip.upper()}, {size:,} B, {len(inst)} instances, {len(types)} types', 'h')
    d.text(X0, 46, f'{len(plain)} plain records and {len(pats)} pattern records, then the lookup routine ({(ROOT / 'build' / 'regfind.bin').stat().st_size:,} B). Little-endian, byte-packed.', 'd')
    y = 84

    def record(x, y, fields):
        for n, w, c, sub in fields:
            d.box(x, y, w, h, c, n, cls='m'); d.text(x + w / 2, y + h + 16, sub, 'd', 'middle'); x += w
        return x
    d.text(X0, y - 6, '+0', 'a')
    x = record(X0 + 30, y, [('"RTB4"', 80, VARS, 'magic'), (f'0x{entry + 1:X}', 110, KERNEL, 'u32 routine offset + 1')])
    d.text(x + 14, y + 26, 'the kernel calls the routine at this offset; any other magic: the table is ignored', 's')
    y = 200; d.text(X0, y - 26, 'Instances: one record each, then a 0 byte', 'b')
    recs = []
    for name, at, t, base in [(i0, a0, t0, b0), (i1, a1, t1, b1)]:
        d.text(X0, y + 2, f'+0x{at:X}', 'a')
        x = record(X0 + 70, y - 12, [(str(len(name)), 50, VARS, 'u8 len'), (name, 120, TABLE, 'name'),
                                     (f'0x{t:X}', 90, TABLE, 'u16 type at'), (hx(base), 130, KERNEL, 'u32 base')])
        recs.append((x + 4, y - 12 + h / 2))
        y += 70
    d.text(X0 + 70, y - 6, '… 0', 'm')
    tname, mem = types[t0]
    y += 40; d.text(X0, y - 10, f'Type {tname} at +0x{t0:X}: its name, its records, then a 0 byte', 'b')
    yt = y
    d.text(X0, y + 22, f'+0x{t0:X}', 'a')
    record(X0 + 70, y, [(str(len(tname)), 50, VARS, 'u8 len'), (tname, 100, TABLE, 'type name')])
    y += 70
    for n, off in [m for m in mem if len(m) == 2][:3]:
        record(X0 + 70, y, [(str(len(n)), 50, VARS, 'u8 len'), (n, 130, TABLE, 'register'), (f'0x{off:06X}', 110, KERNEL, 'u24 offset')])
        y += 62
    d.text(X0 + 70, y + 18, f'… {len(mem)} records, then 0', 'm')
    vx = recs[0][0] + 30
    for x, ym in recs:
        d.line([(x, ym), (vx, ym)], arrow=False, dash=True)
    d.line([(vx, recs[0][1]), (vx, yt + h / 2), (X0 + 70 + 150 + 4, yt + h / 2)], dash=True)
    d.text(vx + 10, (recs[0][1] + recs[1][1]) / 2 + 4, 'u16 type at: where the type starts', 'd')
    d.text(X0 + 70 + 150 + 16, yt + h / 2 - 8, f'{i0} and {i1} share one list', 'd')
    # a pattern record, from the table
    pi, pt = PATTERN[chip]
    _, tp, bp = inst[pi]
    tn, ms = types[tp]
    tmpl, off, ix, at = next(m for m in ms if len(m) == 4 and m[0] == pt)
    y += 76; d.text(X0, y - 10, f'A pattern record in type {tn}: one array of registers, the length byte + 128', 'b')
    d.text(X0, y + 22, f'+0x{at:X}', 'a')
    fields = [(f'0x{128 + len(tmpl):02X}', 60, SAVE, 'u8 len + 128'), (tmpl, 130, TABLE, 'template'),
              (f'0x{off:06X}', 100, KERNEL, 'u24 first offset')]
    for f0, c, st in ix:
        fields += [(str(f0), 50, STACK, 'u8 first'), (str(c), 50, STACK, 'u8 count'), (f'0x{st:X}', 60, STACK, 'u16 stride')]
    record(X0 + 70, y, fields)
    f0, c, st = ix[0]
    ex = f0 + min(5, c - 1)
    name = tmpl.replace('#', str(ex), 1)
    y += 70
    d.text(X0, y + 8, f'{pi}.{name}: # = {ex}, which lies in {f0} to {f0 + c - 1}; offset = 0x{off:X} + ({ex} - {f0}) x 0x{st:X} = 0x{off + (ex - f0) * st:X}; '
           f'address {hx(bp + off + (ex - f0) * st)}', 's')
    d.text(X0, y + 28, 'An index outside its range, or written with a leading 0, matches nothing, and the token goes on to number conversion.', 'd')
    return d.svg(y + 48)


# ---- register table format: RTB3 (a table without the lookup routine) ----
def regtable3(chip):
    inst, types, size = table(chip)
    i0, _, i1, _ = EXAMPLES[chip]
    a0, t0, b0 = inst[i0]; a1, t1, b1 = inst[i1]
    d = D(); X0 = 40; h = 40
    d.text(X0, 26, f'Register table (RTB3): {chip.upper()}, {size:,} B, {len(inst)} instances, {len(types)} types', 'h')
    y = 66
    d.box(X0, y, 70, h, VARS, '"RTB3"', cls='m'); d.text(X0, y - 6, '+0', 'a'); d.text(X0 + 35, y + h + 16, '4 B', 'd', 'middle')
    d.text(X0 + 90, y + 26, 'magic and format version; any other version byte: the table is ignored', 's')

    def record(x, y, fields):
        for n, w, c, sub in fields:
            d.box(x, y, w, h, c, n, cls='m'); d.text(x + w / 2, y + h + 16, sub, 'd', 'middle'); x += w
        return x
    y = 180; d.text(X0, y - 26, 'Instances: one record each, then a 0 byte', 'b')
    recs = []
    for name, at, t, base in [(i0, a0, t0, b0), (i1, a1, t1, b1)]:
        d.text(X0, y + 2, f'+0x{at:X}', 'a')
        x = record(X0 + 70, y - 12, [(str(len(name)), 50, VARS, 'u8 len'), (name, 120, TABLE, 'name'),
                                     (f'0x{t:X}', 90, TABLE, 'u16 type at'), (hx(base), 130, KERNEL, 'u32 base')])
        recs.append((x + 4, y - 12 + h / 2))
        y += 70
    d.text(X0 + 70, y - 6, '… 0', 'm')
    tname, mem = types[t0]
    y += 40; d.text(X0, y - 10, f'Type {tname} at +0x{t0:X}: its name, then one record per register, then a 0 byte', 'b')
    yt = y
    d.text(X0, y + 22, f'+0x{t0:X}', 'a')
    x = record(X0 + 70, y, [(str(len(tname)), 50, VARS, 'u8 len'), (tname, 100, TABLE, 'type name')])
    y += 70
    for n, off in mem[:3]:
        record(X0 + 70, y, [(str(len(n)), 50, VARS, 'u8 len'), (n, 130, TABLE, 'register'), (f'0x{off:06X}', 110, KERNEL, 'u24 offset')])
        y += 62
    d.text(X0 + 70, y + 18, f'… {len(mem)} registers, then 0', 'm')
    # type pointers: from each instance's u16 field down to the type
    vx = recs[0][0] + 30
    for x, ym in recs:
        d.line([(x, ym), (vx, ym)], arrow=False, dash=True)
    d.line([(vx, recs[0][1]), (vx, yt + h / 2), (X0 + 70 + 150 + 4, yt + h / 2)], dash=True)
    d.text(vx + 10, (recs[0][1] + recs[1][1]) / 2 + 4, 'u16 type at: where the type starts', 'd')
    d.text(X0 + 70 + 150 + 16, yt + h / 2 - 8, f'{i0} and {i1} share one list', 'd')
    d.text(X0, y + 48, 'Little-endian, byte-packed (the Cortex-M reads unaligned words); 3 zero bytes end the table.', 'd')
    return d.svg(y + 68)


def extra(path):
    """a private module of the dev repo, given this module's names, or None"""
    f = ROOT / path
    if not f.exists(): return None
    import importlib.util
    spec = importlib.util.spec_from_file_location(f.stem, f)
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
    m.setup(sys.modules[__name__])
    return m


def outputs():
    img = ROOT / 'docs/img'
    out = [(img, 'word-header.svg', word_header), (img, 'save-boot.svg', save_boot),
           (img, 'lookup-rp2350.svg', lambda: lookup('rp2350')), (img, 'regtable-rp2350.svg', lambda: regtable('rp2350')),
           (img, 'asm-stack.svg', asm_stack)]
    for path in ('dev/ports/ports.py', 'dev/design/drawings.py'):
        m = extra(path)
        if m: out += m.DRAWINGS
    for d, name, f in out:
        try: s = f()
        except FileNotFoundError as e:       # a build file a full check makes (gate B1), not check-quick
            print(f'{name}: skipped, {Path(e.filename).name} not built'); continue
        yield d / name, s


def main():
    write = '--write' in sys.argv
    bad = 0
    for p, s in outputs():
        have = open(p, encoding='utf-8', newline='').read() if p.exists() else None
        if have != s:
            if write:
                p.parent.mkdir(parents=True, exist_ok=True)
                open(p, 'w', encoding='utf-8', newline='').write(s); print(f'{p.relative_to(ROOT)}: updated')
            else: print(f'{p.relative_to(ROOT)}: differs (python3 tools/diagrams.py --write)'); bad += 1
    sys.exit(1 if bad else 0)


main()
