#!/usr/bin/env python3
"""wordsdoc.py OUT.md - docs/words.md: every builtin word, its stack effect and
one line, from tools/wordhelp.py (the same text the extension shows on hover),
grouped as wordhelp.py's comments group them. make check compares the result
with docs/words.md, so edit wordhelp.py, not the page."""
import ast, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "wordhelp.py")
sys.path.insert(0, HERE)
import wordhelp

text = open(SRC, encoding="utf-8").read()
lines = text.splitlines()
tree = ast.parse(text)
hdict = next(n.value for n in tree.body if isinstance(n, ast.Assign) and n.targets[0].id == "H")
start, end = hdict.lineno, hdict.end_lineno
groups = [(i + 1, m.group(1)) for i, ln in enumerate(lines[start - 1:end], start - 1)
          if (m := re.match(r"\s+# (.+)", ln))]

def group_of(lineno):
    g = None
    for n, name in groups:
        if n <= lineno:
            g = name
    return g

out = {}
for k in hdict.keys:
    out.setdefault(group_of(k.lineno), []).append(k.value)

def cell(s):
    return s.replace("|", "\\|")

NOTATION = [("n", "a signed number, one cell (32 bits)"), ("u", "an unsigned number, one cell"),
            ("x", "any cell"), ("d", "a signed double-cell number (64 bits)"),
            ("ud", "an unsigned double-cell number"), ("a", "an address"), ("c", "a character, or a byte"),
            ("h", "a 16-bit halfword"), ("f", "a flag: 0 is false, -1 (every bit set) is true"),
            ("xt", "an execution token: the address of a word's code"),
            ("q, r", "a quotient and a remainder"), ('"name"', "the next word in the input line")]
md = ["# Words", "",
      "This list gives every word built into the kernel, grouped by purpose. The",
      "drivers, the assembler and the system block add further words; on the Pico 2",
      "they are compiled into the firmware. Their words are listed in",
      "[lib/rp2350/drivers/README.md](../lib/rp2350/drivers/README.md),",
      "[lib/rp2350/system/README.md](../lib/rp2350/system/README.md) and",
      "[assembler.md](assembler.md). The list is",
      "made by `tools/wordsdoc.py` from `tools/wordhelp.py`, which also supplies the",
      "text the VS Code extension shows on hover; it is not edited by hand.", "",
      "The stack action of each word is shown as the items on the stack before and",
      "after the word executes, in the form `( before -- after )`, with the top of",
      "the stack on the right. `( R: ... )` shows the return stack in the same way.",
      "The items are represented by these symbols:", "",
      "| Symbol | Meaning |", "|---|---|"] + [f"| {cell(k)} | {cell(v)} |" for k, v in NOTATION] + ["",
      "Numbers are typed in the current base, or with a Forth 2012 prefix: `$FF`",
      "is hexadecimal, `#10` decimal, `%101` binary, and `'A'` the code of a",
      "character. Register names such as `UART0.UARTDR` and `IO_BANK0` need nothing",
      "to be loaded, because the firmware holds a table of them",
      "([architecture.md](architecture.md), section 8).", "",
      "On the Pico 2, `SAVE` and `EMPTY` are written in Forth, in",
      "`lib/rp2350/system/save.fth`, and are compiled into the firmware's system",
      "block, so they are present from the first boot.", "",
      "The file `lib/words.fth` adds the following Forth 2012 words, which are not",
      "built in: `VALUE` and `TO`; `DEFER`, `IS`, `DEFER!`, `DEFER@` and `ACTION-OF`;",
      "`CASE`, `OF`, `ENDOF` and `ENDCASE`; and `PICK`. Each word is described in",
      "the file, which is loaded with `\\ INCLUDE` and the path to the file.",
      "`MARKER`, `.S` and `UNUSED` are defined in `lib/marker.fth`, `lib/tools.fth`",
      "and `lib/rp2350/system/save.fth`; on the Pico 2 they are compiled into the",
      "system block, with `SAVE` and `EMPTY`.", ""]
for g, words in out.items():
    md += [f"## {g[0].upper() + g[1:]}", "", "| Word | Stack action | Description |", "|---|---|---|"]
    for w in words:
        st, what = wordhelp.H[w]
        md.append(f"| `{cell(w)}` | `{cell(st)}` | {cell(what)} |")
    md.append("")
open(sys.argv[1], "w", encoding="utf-8", newline="\n").write("\n".join(md))
