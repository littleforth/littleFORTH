# dist

This folder receives the files that are installed on a board or in VS Code.
They are made by `make dist` and are not kept in git; each release on GitHub
carries them.

| File | Contents |
|---|---|
| `pico2.uf2` | the kernel, the register table and the three library blocks (the assembler, the drivers and the system block), for the Pico 2 and the Pico 2 W. Hold BOOTSEL while connecting the Pico by USB, then copy the file to the `RP2350` drive that appears. |
| `rp2350.tbl` | the register table alone; it is already included in `pico2.uf2` |
| `littleforth-*.vsix` | the VS Code extension, installed from the Extensions view with `...` > *Install from VSIX...* |
