#!/usr/bin/env python3
"""docreview.py [--mark] - the user documentation must be reviewed after core changes.

The commit at which the user documentation was last proofread against the code
is kept in release/docs-reviewed. Without arguments: exit 1 if any core
file (CORE below) has changed since that commit, committed or not. export.py
runs this first and will not make a release while it fails.

--mark  record HEAD as reviewed. Run it only after proofreading every user
        document (doccheck.py's list) against the code, in the agreed style
        (dev/AGENTS.md: "User documentation"), and committing the fixes.
"""
import subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
STAMP = ROOT / 'release/docs-reviewed'
# what the user documentation describes: kernel, boards, layout, Forth libraries the docs
# name, the table tools, the extension
CORE = ['src', 'board', 'Makefile', 'lib/save.fth', 'lib/block-build.fth', 'lib/rp2350/drivers',
        'lib/rp2350/system', 'lib/rp2350/asm.list', 'lib/rp2350/drivers.list', 'lib/rp2350/system.list',
        'lib/thumb2', 'lib/tools.fth', 'lib/marker.fth',
        'tools/regtable.py', 'tools/svd2forth.py', 'extension/src', 'extension/package.json']


def git(*a):
    return subprocess.run(['git', *a], cwd=ROOT, capture_output=True, text=True)


def main():
    if '--mark' in sys.argv:
        head = git('rev-parse', 'HEAD').stdout.strip()
        if git('diff', '--quiet', 'HEAD', '--', *CORE).returncode:
            sys.exit('docreview: core files have uncommitted changes; commit them first')
        STAMP.write_text(head + '\n', encoding='utf-8', newline='\n')
        print(f'docreview: user documentation reviewed at {head[:10]}')
        return
    if not STAMP.exists():
        sys.exit('docreview: no review recorded (release/docs-reviewed); proofread the docs, then --mark')
    base = STAMP.read_text().split()[0]
    changed = sorted(set(git('diff', '--name-only', base, '--', *CORE).stdout.split()))
    if changed:
        print('docreview: core files changed since the docs were last reviewed (' + base[:10] + '):')
        for f in changed: print('  ' + f)
        sys.exit('docreview: proofread the user documentation against the code, then python3 tools/docreview.py --mark')
    print(f'docreview: no core change since the review at {base[:10]}')


main()
