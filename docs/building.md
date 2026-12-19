# Building from source

A build from source is needed only to change the kernel, the library blocks
compiled into the firmware, or the extension.
The firmware and the extension are published ready-built with each
[release](https://github.com/littleforth/littleFORTH/releases), and the
extension can flash the firmware itself ([getting-started.md](getting-started.md)).

Commands in this document are typed in a shell: on Windows, the **MSYS2
MINGW64** shell; on Linux, any shell.

## 1. Tools

| Command | What it makes | Tools needed |
|---|---|---|
| `make` | the firmware, the register table and the library blocks | GNU make, `arm-none-eabi-gcc`, Python 3, a C compiler for the PC, QEMU (`qemu-system-arm`) |
| `make check` | runs every test | the above and Node |
| `make dist` | the release files | the above; Node packages the extension |

The build is made and tested on Windows under MSYS2, and on Ubuntu 24.04 by
the continuous integration workflow (`.github/workflows/check.yml`). It has
not been tested on macOS, although the tools are all standard packages
there.

## 2. Windows (MSYS2)

1. Install [MSYS2](https://www.msys2.org/), and open the **MSYS2 MINGW64**
   shell (not the "MSYS2 MSYS" shell).
2. Install the tools:

   ```
   pacman -S make diffutils git mingw-w64-x86_64-python mingw-w64-x86_64-gcc mingw-w64-x86_64-arm-none-eabi-gcc mingw-w64-x86_64-qemu
   ```
3. For `make check` and `make dist` only, install the LTS release of Node
   from [nodejs.org](https://nodejs.org/), then put it on the PATH and install
   the extension's packages:

   ```
   export PATH="$PATH:/c/Program Files/nodejs"
   cd extension && npm ci && cd ..
   ```
4. Change to the project folder and type `make`. In the MINGW64 shell the
   Windows drives are `/c`, `/d` and so on.

The three library blocks, which hold the assembler, the drivers, and the
system words (`SAVE`, `EMPTY`, `TURNKEY` and others) compiled into the
firmware, are made by running the firmware's kernel under QEMU on a
Cortex-M33 board and sending it the Forth files. QEMU is therefore needed by
`make` as well as by `make check`. The files of each block are named in
`lib/rp2350/asm.list`, `drivers.list` and `system.list`; the list alone
decides which block a file is in ([kernel.md](kernel.md), "Library blocks").

A firmware built from source has its own build ID, `STAMP`, which is a hash
of the kernel's sources, the board's files, the files of the library blocks
and the compiler's version, with their comments removed: a change to a comment
leaves it as it was. A dictionary saved by
`SAVE` carries the ID of the firmware that saved it, and is loaded at boot
only by that firmware. The file `lib/rp2350/system/kernel.fth` holds the ID of the released
firmware. The build compiles a copy made from the build itself into the system
block, so `SAVE` in the firmware always matches it. The file in `lib/` is used
only when `save.fth` or `marker.fth` is loaded from source, and after a build
from source it must be made again from the build:

```
python3 tools/kernel_fth.py pico2 lib/rp2350/system/kernel.fth
```

Otherwise `SAVE` writes an image that the firmware ignores at boot.

## 3. Outputs

`make` writes the following files to `build/`:

| File | Contents |
|---|---|
| `build/pico2.uf2` | the kernel, the register table and the three library blocks, for the Pico 2 and the Pico 2 W |
| `build/rp2350.tbl` | the register table alone |
| `build/rp2350-asm.blk`, `build/rp2350-drivers.blk`, `build/rp2350-system.blk` | the library blocks alone |
| `build/host` | the kernel built for the PC, for testing and interactive use |

`make dist` copies the release files to `dist/`, with the extension packaged
as `dist/littleforth-<version>.vsix`. The `.vsix` file is installed from the
Extensions view with `...` > *Install from VSIX...*.

## 4. Tests

`make check` runs every test, in groups called gates. It prints one line per
gate, beginning PASS or FAIL, and writes the full output to
`build/check.log`. Three subsets can be run on their own:

| Command | What it runs |
|---|---|
| `make check-quick` | the builds, the size limits, and the core tests on the host build and under QEMU |
| `make check-kernel` | the builds, and every Forth test under QEMU on a Cortex-M4 and a Cortex-M33 (the RP2350's core) |
| `make check-vscode` | the extension's data and tests |

The kernel passes the Forth 2012 CORE tests (`test/core.fr`). The gates are
defined in `tools/gates/`.

## 5. The extension

The extension's source is in `extension/`, and its tests are run with
`cd extension && npm test`. After a change to `lib/`, the extension's data
must be made again:

```
python3 tools/vscode_data.py extension/data
```

`sh tools/package-extension.sh` builds the WebAssembly kernel
(`extension/wasm/`) and the `.vsix` file, both into `build/`.

## 6. Layout of the repository

| Folder | Contents |
|---|---|
| `src/` | the kernel: the interpreter, the words, the code generators |
| `board/` | one set of files per board: startup code, linker script, build settings (`<board>.mk`) |
| `lib/` | Forth libraries: the RP2350's register files, drivers and system words (`SAVE`), the assembler |
| `examples/` | example programs |
| `extension/` | the VS Code extension |
| `test/` | the Forth tests |
| `tools/` | the generators used by the build, and the test gates |
| `docs/` | the documentation |
