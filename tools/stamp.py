#!/usr/bin/env python3
r"""stamp.py FILE... - the files a build is made from, with their comments
removed and their white space reduced to single spaces, on standard output.
The Makefile hashes this, with the compiler's version, into the build's STAMP:
so a change to a comment, or to the layout, keeps the stamp, and a change to
anything the compiler or the block builder reads changes it.

C, headers and linker scripts: /* */ and // comments (not inside string or
character literals). Forth: \ to the end of the line and ( ... ), each only
as a word of its own, not inside ." S" C" ABORT" .( strings. Python, makefiles
and lists: # lines. Any other file is taken whole.
"""
import re, sys

def c(t):
    out, i, n = [], 0, len(t)
    while i < n:
        ch = t[i]
        if ch in "\"'":
            j = i + 1
            while j < n and t[j] != ch:
                j += 2 if t[j] == "\\" else 1
            out.append(t[i:j + 1]); i = j + 1
        elif t.startswith("/*", i):
            j = t.find("*/", i + 2); i = n if j < 0 else j + 2; out.append(" ")
        elif t.startswith("//", i):
            j = t.find("\n", i); i = n if j < 0 else j
        else:
            out.append(ch); i += 1
    return "".join(out)

STRINGS = {'."': '"', 's"': '"', 'c"': '"', 'abort"': '"', '.(': ')'}

def forth(t):
    out = []
    for line in t.splitlines():
        words, i = line.split(" "), 0
        while i < len(words):
            w = words[i]
            if w == "\\":
                break
            if w == "(":
                while i < len(words) and not words[i].endswith(")"):
                    i += 1
                i += 1
                continue
            out.append(w)
            end = STRINGS.get(w.lower())
            if end:   # the string, kept whole
                i += 1
                while i < len(words):
                    out.append(words[i])
                    if words[i].endswith(end):
                        break
                    i += 1
            i += 1
        out.append("\n")
    return " ".join(out)

def hashes(t):
    return "\n".join(l for l in t.splitlines() if not l.lstrip().startswith("#"))

for f in sys.argv[1:]:
    t = open(f, encoding="latin-1").read()
    if re.search(r"\.(c|h|ld|ld\.in)$", f):
        t = c(t)
    elif f.endswith((".fth", ".fr")):
        t = forth(t)
    elif f.endswith((".py", ".mk", ".list")) or f.endswith("Makefile"):
        t = hashes(t)
    sys.stdout.write(f + "\n" + " ".join(t.split()) + "\n")
