#!/usr/bin/env python3
"""archmap.py [--write] - the memory map drawings and tables in docs/architecture.md, from the build
(and those of ports not yet released, from dev/ports/ports.py when present).
Without --write: exit 1 if a document differs from the build.

A table sits between two marker lines:
  <!-- archmap BOARD flash|ram -->
  ...generated...
  <!-- /archmap -->
Sources: build/BOARD.elf (sections, symbols), build/CHIP.tbl (register table),
lib/CHIP/system/ or drivers/kernel.fth (SAVE-AREA or SAVE-HDR and SAVE-DATA, SAVE-SIZE, BLOCKS), board/BOARD.mk (REGTABLE).
"""
import re, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DOCS = [ROOT / 'docs/architecture.md']
KB = 1024
BOARDS = {  # chip memory: (start, size); img: where the memory map drawing goes
    'pico2': dict(chip='rp2350', flash=(0x10000000, 4 * KB * KB), ram=(0x20000000, 512 * KB), img=ROOT / 'docs/img',
                  note='Code in flash (the two blocks) runs through the 16 KB XIP cache, which is separate hardware, not in this map.'),
}
# ports not yet released add theirs from the dev repo's private module, when present
_ports = ROOT / 'dev/ports/ports.py'
if _ports.exists():
    import importlib.util
    _spec = importlib.util.spec_from_file_location('ports', _ports)
    _m = importlib.util.module_from_spec(_spec); _spec.loader.exec_module(_m)
    BOARDS.update(_m.ARCHMAP); DOCS += _m.DOCS
MARK = re.compile(r'(<!-- archmap (\w+) (flash|ram) -->\r?\n)(.*?)(<!-- /archmap -->)', re.S)


def kpath(chip):   # the chip's kernel.fth: lib/CHIP/system/ (the Pico 2's system block), else lib/CHIP/drivers/
    p = ROOT / 'lib' / chip / 'system' / 'kernel.fth'
    return p if p.exists() else ROOT / 'lib' / chip / 'drivers' / 'kernel.fth'


def fmt(a): return '0x%04X_%04X' % (a >> 16, a & 0xFFFF)


def size(n):
    s = f'{n:,} B'
    for unit, d in (('MB', KB * KB), ('KB', KB)):
        if n >= d:
            k = n / d
            return s + (f' ({k:,.0f} {unit})' if n % d == 0 else f' ({k:,.1f} {unit})')
    return s


def run(*a): return subprocess.run(a, capture_output=True, text=True, check=True).stdout


def facts(board):
    b = BOARDS[board]
    elf = ROOT / 'build' / f'{board}.elf'
    if not elf.exists(): sys.exit(f'archmap: {elf.relative_to(ROOT)} not built')
    sec = {}
    for line in run('arm-none-eabi-objdump', '-h', str(elf)).splitlines():
        p = line.split()
        if len(p) >= 6 and p[0].isdigit():
            sec[p[1]] = dict(size=int(p[2], 16), vma=int(p[3], 16), lma=int(p[4], 16))
    sym, sz = {}, {}
    for line in run('arm-none-eabi-nm', '-S', '-n', str(elf)).splitlines():
        p = line.split()
        if len(p) == 3: sym[p[2]] = int(p[0], 16)
        elif len(p) == 4: sym[p[3]] = int(p[0], 16); sz[p[3]] = int(p[1], 16)
    kf = kpath(b['chip']).read_text()
    const = {m.group(2): int(m.group(1), 16) for m in re.finditer(r'\$([0-9A-F]+) CONSTANT (\S+)', kf)}
    mk = (ROOT / 'board' / f'{board}.mk').read_text()
    regtable = int(re.search(r'-DREGTABLE=(0x[0-9A-Fa-f]+)', mk).group(1), 16)
    tbl = (ROOT / 'build' / f"{b['chip']}.tbl").stat().st_size
    h = (ROOT / 'src/forth.h').read_text()
    cells = (int(re.search(r'#define DSTACK_CELLS (\d+)', h).group(1)),
             int(re.search(r'#define DSTACK_GUARD (\d+)', h).group(1)))     # stack cells, lower guard cells
    return b, sec, sym, sz, const, regtable, tbl, cells


def table(rows, start, end):
    """rows: (addr, size, text), sorted; gaps between them are free."""
    out, at = [], start
    for a, n, t in sorted(rows):
        if a > at: out.append((at, a - at, 'free'))
        out.append((a, n, t)); at = a + n
    if end > at: out.append((at, end - at, 'free'))
    s = '| Start | End | Size | Contents |\n|---|---|---|---|\n'
    s += ''.join(f'| {fmt(a)} | {fmt(a + n - 1)} | {size(n)} | {t} |\n' for a, n, t in out)
    used = sum(n for _, n, t in out if t != 'free')
    return s, used, out


def flash(board, svg_out=None):
    b, sec, sym, sz, const, regtable, tbl, cells = facts(board)
    start, total = b['flash']
    rows = []
    if '.boot' in sec:                                   # RP2350: boot part runs from flash
        rows.append((sec['.boot']['lma'], sec['.boot']['size'], 'boot: vectors, IMAGE_DEF, boot loader'))
        r = sec['.ram_image']
        rows.append((r['lma'], r['size'], 'kernel image: copied to SRAM at boot'))
    else:                                                # kernel runs from flash
        rows.append((sec['.text']['lma'], sec['.text']['size'], 'kernel: vectors, code, constants'))
        if '.data' in sec:
            rows.append((sec['.data']['lma'], sec['.data']['size'], '.data: copied to RAM at boot'))
    if const.get('BLOCKS') and const['BLOCKS'] < regtable:   # a block area below the register table
        rows.append((const['BLOCKS'], regtable - const['BLOCKS'], 'library block area: the drivers, written with the firmware'))
    elif const.get('BLOCKS'):                            # RP2350: the assembler block, up to the SAVE header
        rows.append((const['BLOCKS'], const['SAVE-HDR'] - const['BLOCKS'], 'assembler block: lib/thumb2/asm.fth, compiled, in the UF2'))
        drv = ROOT / 'build' / 'rp2350-drivers.blk'      # the next block of the chain (tools/blockbuild.py)
        if drv.exists():
            rows.append((0x10019000, drv.stat().st_size, 'drivers block: lib/rp2350/drivers, compiled, in the UF2'))
        sysb = ROOT / 'build' / 'rp2350-system.blk'      # the last block of the chain: SAVE, EMPTY, TURNKEY
        if sysb.exists():
            rows.append((0x1001F000, sysb.stat().st_size, 'system block: SAVE, EMPTY, TURNKEY, compiled, in the UF2'))
    rows.append((regtable, tbl, 'register table (' + (ROOT / 'build' / f"{b['chip']}.tbl").read_bytes()[:4].decode() + ')'))
    if 'SAVE-HDR' in const:                              # format 2: the boot loader checks it
        rows.append((const['SAVE-HDR'], const['SAVE-DATA'] - const['SAVE-HDR'], 'SAVE header: the format 2 header page, 4 KB sector'))
        rows.append((const['SAVE-DATA'], const['SAVE-SIZE'], 'SAVE data: the dictionary image'))
    else:
        rows.append((const['SAVE-AREA'], const['SAVE-SIZE'], 'SAVE area: 256 B header, then the dictionary image'))
    s, used, out = table(rows, start, start + total)
    if svg_out is not None: svg_out.extend(out)
    free = total - used
    s += f'\nUsed (save area counted in full): {size(used)} of {size(total)}; free: {size(free)}.\n'
    return s


def ram(board, svg_out=None):
    b, sec, sym, sz, const, regtable, tbl, cells = facts(board)
    start, total = b['ram']
    rows = []
    if '.vtab' in sec: rows.append((sec['.vtab']['vma'], sec['.vtab']['size'], 'vector table'))
    if '.ram_image' in sec: rows.append((sec['.ram_image']['vma'], sec['.ram_image']['size'], 'kernel code and data: copied from flash'))
    elif '.data' in sec and sec['.data']['size']:
        rows.append((sec['.data']['vma'], sec['.data']['size'], '.data: ' + ', '.join(
            n for n in sz if sec['.data']['vma'] <= sym[n] < sec['.data']['vma'] + sec['.data']['size'])))
    named = {'ram_dict': 'dictionary', 'sysv': 'struct sys: STATE, BASE, HERE, LATEST, TIB, ...',
             'ring': 'console rx ring', 'bootinfo': 'bootinfo: variables the boot loader sets'}
    for n, t in named.items():
        if n in sym: rows.append((sym[n], sz[n], t))
    # the data stack array: lower guard (overflow, ?-3), the stack, upper guard (underflow, ?-4)
    ncell, nguard = cells
    ds, dn = sym['dstack'], sz['dstack']
    ntop = dn // 4 - nguard - ncell
    rows.append((ds, nguard * 4, f'stack guard: overflow, {nguard} cells, caught as ?-3'))
    rows.append((ds + nguard * 4, ncell * 4, f'data stack: {ncell} cells, grows down from the top cell'))
    if ntop: rows.append((ds + (nguard + ncell) * 4, ntop * 4, f'stack guard: underflow, {ntop} cells, caught as ?-4'))
    ebss = sym['_ebss']
    # gaps up to _ebss: kernel variables, named by their symbols, or alignment padding
    def gap(lo, hi):
        if lo >= ebss: return 'free'
        names = [k for k in sz if lo <= sym[k] < hi]
        return 'kernel variables: ' + ', '.join(names) if names else 'alignment padding'
    top = start + total
    fixed = '_sstack' in sym                             # a machine stack of fixed size (MSPLIM at its bottom)
    if fixed:
        rows.append((sym['_sstack'], sym['_estack'] - sym['_sstack'],
                     f"machine stack: the return stack; overflow, ?-5"))
    rows.sort()
    filled, at = [], start
    for a, n, t in rows:
        if a > at and at < ebss < a:                     # the end of .bss falls in this gap
            filled.append((at, ebss - at, gap(at, ebss)))
            filled.append((ebss, a - ebss, 'free'))
        elif a > at:
            filled.append((at, a - at, gap(at, a)))
        filled.append((a, n, t)); at = a + n
    if fixed:
        if top > at: filled.append((at, top - at, 'free: not used by littleFORTH'))
    else:
        if ebss > at:
            filled.append((at, ebss - at, gap(at, ebss)))
        filled.append((ebss, top - ebss, f'free; return stack grows down from {fmt(top)}'))
    s, _, out = table(filled, start, top)
    if svg_out is not None: svg_out.extend(out)
    if fixed:
        used = sym['_estack'] - start
        s += f'\nUsed by littleFORTH: {size(used)} of {size(total)}.\n'
    else:
        used = ebss - start
        s += f'\nUsed below the return stack: {size(used)} of {size(total)}.\n'
    return s


# ---- diagram: docs/img/memory-map-BOARD.svg, both columns, high addresses at the top ----
COLOURS = [  # (match in the contents, fill, stroke)
    ('free', '#ffffff', '#b8bec9'), ('SAVE', '#fde6d2', '#d27a2c'),
    ('dictionary', '#dcf1e2', '#3d9a5b'), ('register table', '#ebe2fa', '#7d5bc4'),
    ('library block', '#fde6d2', '#d27a2c'), ('guard', '#fde2e1', '#cf5c55'), ('stack', '#fff1c4', '#c9a227'),
    ('rx ring', '#fff1c4', '#c9a227'), ('struct sys', '#eceff3', '#8a94a6'),
    ('variables', '#eceff3', '#8a94a6'), ('padding', '#eceff3', '#8a94a6'),
    ('', '#dbe6fb', '#4a72c4'),                      # boot, kernel, vectors, .data
]
BW, AW, GAP, TOP = 300, 100, 60, 56                  # block width, address column, column gap, title band


def esc(t): return t.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')


def height(n):
    import math
    return round(22 + 10 * math.log2(max(n, 16) / 16))


def column(rows, x, title):
    out = [f'<text x="{x + BW / 2}" y="30" class="h">{esc(title)}</text>']
    y = TOP
    for a, n, t in sorted(rows, reverse=True):
        h = height(n)
        fill, stroke = next((f, k) for m, f, k in COLOURS if m in t)
        dash = ' stroke-dasharray="4 3"' if t.startswith('free') else ''
        out.append(f'<rect x="{x}" y="{y}" width="{BW}" height="{h}" fill="{fill}" stroke="{stroke}"{dash}/>')
        head, _, detail = t.partition(': ') if ': ' in t else t.partition('; ')
        big = h >= 40
        ty = y + (h / 2 + 4 if not big else h / 2 - 3)
        cls = 'f' if t.startswith('free') else 'b'
        if not big and detail:                   # a short row: the detail on the same line, after the name
            out.append(f'<text x="{x + 10}" y="{ty}" class="{cls}">{esc(head)}<tspan class="d" font-weight="400">  {esc(detail)}</tspan></text>')
        else:
            out.append(f'<text x="{x + 10}" y="{ty}" class="{cls}">{esc(head)}</text>')
        out.append(f'<text x="{x + BW - 10}" y="{ty}" class="s" text-anchor="end">{esc(size(n))}</text>')
        if big and detail:
            out.append(f'<text x="{x + 10}" y="{ty + 16}" class="d">{esc(detail)}</text>')
        out.append(f'<text x="{x - 8}" y="{y + h - 3}" class="a" text-anchor="end">{fmt(a)}</text>')
        y += h
    out.append(f'<text x="{x - 8}" y="{TOP + 9}" class="a" text-anchor="end">{fmt(max(a + n for a, n, _ in rows))}</text>')
    return out, y


def svg(board):
    b = BOARDS[board]
    fr, rr = [], []
    flash(board, fr); ram(board, rr)
    unit = lambda n: size(n).split('(')[-1].rstrip(')') if n >= KB else size(n)
    fx = AW
    rx = AW + BW + GAP + AW
    f, fy = column(fr, fx, f'Flash  {unit(b["flash"][1])}')
    r, ry = column(rr, rx, f'SRAM  {unit(b["ram"][1])}')
    w, h = rx + BW + 20, max(fy, ry) + 20
    if b.get('note'):                                    # a line under both columns
        f.append(f'<text x="{fx}" y="{h + 4}" class="d">{esc(b["note"])}</text>')
        h += 30
    style = ('<style>text{font-family:-apple-system,"Segoe UI",Helvetica,Arial,sans-serif;fill:#1f2328}'
             '.h{font-size:16px;font-weight:600;text-anchor:middle}.b{font-size:13px;font-weight:600}'
             '.f{font-size:13px;fill:#6e7781}.s{font-size:12px;fill:#57606a}.d{font-size:11.5px;fill:#57606a}'
             '.a{font-family:ui-monospace,Consolas,monospace;font-size:11px;fill:#57606a}</style>')
    body = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">', style,
            f'<rect width="{w}" height="{h}" rx="8" fill="#f6f8fa"/>'] + f + r + ['</svg>']
    return chr(10).join(body) + chr(10)


def main():
    write = '--write' in sys.argv
    bad = 0
    for doc in DOCS:
        if not doc.exists(): continue
        s = open(doc, encoding='utf-8', newline='').read()
        nl = '\r\n' if '\r\n' in s else '\n'
        def sub(m):
            body = (flash if m.group(3) == 'flash' else ram)(m.group(2)).replace('\n', nl)
            return m.group(1) + body + m.group(5)
        new = MARK.sub(sub, s)
        if not MARK.search(s): print(f'{doc.relative_to(ROOT)}: no archmap tables'); bad += 1
        if new != s:
            if write: open(doc, 'w', encoding='utf-8', newline='').write(new); print(f'{doc.relative_to(ROOT)}: updated')
            else: print(f'{doc.relative_to(ROOT)}: memory map differs from the build (python3 tools/archmap.py --write)'); bad += 1
    for board in BOARDS:
        if not (ROOT / 'build' / f'{board}.elf').exists(): continue
        d = BOARDS[board]['img']
        f, want = d / f'memory-map-{board}.svg', svg(board)
        have = open(f, encoding='utf-8', newline='').read() if f.exists() else None
        if have != want:
            if write: d.mkdir(parents=True, exist_ok=True); open(f, 'w', encoding='utf-8', newline='').write(want); print(f'{f.relative_to(ROOT)}: updated')
            else: print(f'{f.relative_to(ROOT)}: differs from the build (python3 tools/archmap.py --write)'); bad += 1
    sys.exit(1 if bad else 0)


main()
