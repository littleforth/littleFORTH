#!/usr/bin/env python3
"""exampletest.py - gate E4b: every word of the Pico 2 examples (examples/rp2350)
run on the host build against the simulated memory of gate E4
(test/rp2350lib/mock.fth, the drivers loaded from source). After each call the
stack must be empty (a word prints what it returns) and no error reported.
13-code-forth-asm and 14-code-arm-asm are left out: their CODE words need the
target (they are compiled on QEMU by the extension's tests). A call that never
ends (BREATHE) is not listed. A new example needs its calls added here."""
import glob, os, re, subprocess, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
from forthsource import expand

CALLS = {
    "01-blink": ["1 BLINK", "0 BLINK", "LED-ON", "LED-OFF"],
    "02-gpio": ["LED-SETUP", "BIG-LED-SETUP", "BTN-SETUP", "BTN-PRESSED? .", "BTN2-SETUP", "BTN2-PRESSED? .",
                "OD-SETUP", "OD-PULL-LOW", "OD-RELEASE", "1 FLASHES", "0 FLASHES", "1 MIRROR"],
    "03-button-irq": ["START", "ON-PRESS", "PRESSES @ .", "STOP"],
    "04-timer-irq": ["START", "TICK", "HITS @ .", "STOP", "LATER", "LIGHT"],
    "05-pwm": ["FADE-SETUP", "FADE-UP", "FADE-DOWN", "1 FADE", "0 FADE", "440 10 TONE", "SCALE"],
    "06-adc": ["ADC-SETUP", "POT-MV .", "2 READINGS", "0 READINGS", "1 DIMMER"],
    "07-random": ["TRNG.INIT THROW-DIE .", "3 DICE", "0 DICE", "2 SPARKLE"],
    "08-watchdog": ["GUARD", "WHY"],
    "09-uart": ["UART-SETUP", "2 RECEIVE", "0 RECEIVE", "LOOPBACK", "BUFFERED"],
    "10-spi": ["SPI-SETUP", "$A5 .HEX", "LOOPBACK", "EXCHANGE"],
    "11-i2c": ["I2C-SETUP", "BUS-SCAN", "CHIP-ID"],
    "12-save-turnkey": ["HELLO"],
    "15-registers": ["1 BLINK", "0 BLINK", "LED-ON", "LED-OFF", "1 WAIT", "LED-BIT DROP"],
}
SKIP = {"13-code-forth-asm", "14-code-arm-asm"}


def main():
    ex = os.path.join(ROOT, "examples", "rp2350")
    have = {os.path.basename(f)[:-4] for f in glob.glob(os.path.join(ex, "[0-9][0-9]-*.fth"))}
    fails = [f"{n}: no calls listed in tools/exampletest.py" for n in sorted(have - set(CALLS) - SKIP)]
    fails += [f"{n}: listed, but there is no such example" for n in sorted(set(CALLS) - have)]
    lib, seen = [], set()
    for f in sorted(glob.glob(os.path.join(ROOT, "lib", "rp2350", "drivers", "*.fth"))):
        if os.path.basename(f) not in ("flash.fth", "save.fth"):   # as gate E4
            lib += [l.text for l in expand(f, roots=[ROOT], _seen=seen)]
    mock = open(os.path.join(ROOT, "test", "rp2350lib", "mock.fth"), encoding="latin-1").read()
    env = dict(os.environ, FORTH_REGS=os.path.join(ROOT, "build", "rp2350.tbl"))
    ncalls = 0
    for name, calls in CALLS.items():
        if name not in have:
            continue
        src = open(os.path.join(ex, name + ".fth"), encoding="latin-1").read()
        run = "\n".join(f"CR .( @@{i} ) {c}  .( |D ) DEPTH . " for i, c in enumerate(calls))
        text = mock + "\n" + "\n".join(lib) + "\nCR .( ===L) CR\n" + src + "\nCR .( ===X) CR\n" + run + "\nCR .( ===E) CR\n"
        out = subprocess.run([os.path.join(ROOT, "build", "host")], input=text, capture_output=True,
                             text=True, env=env, timeout=300).stdout
        load, _, rest = out.partition("===X")
        for l in load.split("\n"):
            if re.search(r"\?-\d+", l):
                fails.append(f"{name}: while loading: {l.strip()}")
        for i, c in enumerate(calls):
            ncalls += 1
            m = re.search(rf"@@{i} (.*?)\|D (-?\d+)", rest, re.S)
            if not m:
                fails.append(f"{name}: {c}: no result (an error, or it did not return)")
            elif int(m.group(2)) != 0 or re.search(r"\?-\d+", m.group(1)):
                fails.append(f"{name}: {c}: stack depth {m.group(2)} after it{', error ' + ' '.join(re.findall(r'[?]-[0-9]+', m.group(1))) if '?-' in m.group(1) else ''}")
        if "===E" not in rest:
            fails.append(f"{name}: the run did not reach its end")
    if fails:
        for f in fails[:20]:
            print(" ", f)
        print(f"host examples: FAIL  {len(fails)} problems")
        sys.exit(1)
    print(f"host examples: PASS  {len(CALLS)} examples, {ncalls} calls, the stack empty after each")


if __name__ == "__main__":
    main()
