#!/usr/bin/env python3
"""doccheck.py - the user documentation's rules (dev/AGENTS.md: "User documentation").

1. As built: no proposals or plans ("proposed", "planned", "not yet built",
   "TODO", ...). Proposals go in dev/design/architecture-design.md.
2. Register: plain technical English, as the model manual
   (Forth on the BBC Microcomputer): no chatty words ("simply", "just",
   "easy", "you'll", "let's", ...) and no exclamation marks.

3. No header: no date or author line under the title, and no "About this
   document". A document opens on its subject.

Fenced code and inline code are not checked. Exit 1 on any finding.
Clipped, telegraphic sentences cannot be found by a pattern: that rule is
checked by the proofread before a release (tools/docreview.py).
"""
import re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
# the user documentation: one copy each, published by release/export.py
FILES = ['README.md', 'CONTRIBUTING.md', 'extension/README.md', 'dist/README.md', 'lib/rp2350/drivers/README.md',
         'lib/rp2350/system/README.md'] + \
    sorted(str(p.relative_to(ROOT)).replace('\\', '/') for p in (ROOT / 'docs').glob('*.md'))

RULES = [
    ('as built', re.compile(r"\b(proposed|proposal|planned|not (yet )?built(?! in)|not built yet|will be added|"
                            r"coming soon|in (the )?future|roadmap|todo|tbd)\b", re.I)),
    ('register', re.compile(r"\b(simply|just|easy|easily|awesome|amazing|exciting|you'll|let's|don't worry|"
                            r"no problem|super)\b", re.I)),
    # commentary about the document or the product, which the BBC manual never has
    ('commentary', re.compile(r"\b(welcome|takes you|lets you|every feature|from nothing|of your own|"
                              r"really|powerful|particularly|straight away|this guide)\b", re.I)),
    ('commentary', re.compile(r"\babout this (document|manual|page)\b|"
                              r"\bthis (document|manual|page) (applies|describes|explains|covers|gives|shows)\b", re.I)),
    # no date or author line: git has the dates, LICENSE the authors
    ('header', re.compile(r"littleFORTH contributors|"
                          r"^\W*(\d{1,2} )?(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.? (\d{1,2}, )?20\d\d\b")),
    # Markdown has no a), b) lists: such lines run into one paragraph. Use 1. or -
    ('list', re.compile(r"^\s*[a-h]\) ")),
    ('register', re.compile(r"[a-z]!(\s|$)")),          # lower case only: Forth words such as IRQ! are upper case
]


def check(path):
    out, fence = [], False
    for n, line in enumerate(open(ROOT / path, encoding='utf-8'), 1):
        if line.lstrip().startswith('```'): fence = not fence; continue
        if fence or line.lstrip().startswith('<!--'): continue
        text = re.sub(r'`[^`]*`', '', line)                      # inline code
        text = re.sub(r'\]\([^)]*\)', ']', text)                 # link targets
        for rule, rx in RULES:
            m = rx.search(text)
            if m: out.append(f'{path}:{n}: {rule}: "{m.group(0).strip()}": {line.strip()[:100]}')
    return out


def main():
    bad = [f for p in FILES for f in check(p)]
    for f in bad: print(f)
    print(f'doccheck: {len(FILES)} files, {len(bad)} findings')
    sys.exit(1 if bad else 0)


main()
