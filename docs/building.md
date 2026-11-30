# Building from source

Required only to modify the kernel or the extension. Prebuilt firmware and
extension: [Releases](https://github.com/littleforth/littleFORTH/releases), or
flash from the extension ([getting-started.md](getting-started.md)).

## Tools

| Target | Tools |
|---|---|
| `make`: firmware and register table | GNU make, `arm-none-eabi-gcc`, Python 3, host C compiler |
| `make check`: all tests | the above, QEMU (`qemu-system-arm`), Node |
| `make dist`: release files | the above, Node (extension packaging) |

Built and tested on Windows (MSYS2), and on Ubuntu 24.04 by CI
(`.github/workflows/check.yml`). macOS: untested; the tools are standard
packages.

## Windows (MSYS2)

1. Install [MSYS2](https://www.msys2.org/). Use the **MSYS2 MINGW64** shell
   (not "MSYS2 MSYS").
2. Tools:

   ```
   pacman -S make diffutils git mingw-w64-x86_64-python mingw-w64-x86_64-gcc mingw-w64-x86_64-arm-none-eabi-gcc mingw-w64-x86_64-qemu
   ```
3. `make check` and `make dist` only: Node LTS from
   [nodejs.org](https://nodejs.org/), then:

   ```
   export PATH="$PATH:/c/Program Files/nodejs"
   cd extension && npm ci && cd ..
   ```
4. In the project folder (Windows drives: `/c`, `/d`, ...): `make`.

## Outputs

| File | Contents |
|---|---|
| `build/pico2.uf2` | kernel and register table, Pico 2 and Pico 2 W |
| `build/rp2350.tbl` | register table only |
| `build/host` | host build of the kernel (test build, interactive) |

`make dist`: release files to `dist/`, extension packaged as
`dist/littleforth-<version>.vsix` (install: Extensions view, `...`,
*Install from VSIX...*).

## Tests

`make check` runs all test gates. One PASS/FAIL line per gate; full output in
`build/check.log`. Subsets:

| Command | Runs |
|---|---|
| `make check-quick` | builds, size limits, core tests on the host build and under QEMU |
| `make check-kernel` | builds, all Forth tests under QEMU on Cortex-M4 and Cortex-M33 (RP2350 core) |
| `make check-vscode` | extension data and tests |

The kernel passes the Forth 2012 CORE tests (`test/core.fr`). Gates:
`tools/gates/`.

## Extension

Source: `extension/`. Tests: `cd extension && npm test`. After changes to
`lib/`, regenerate the extension data:
`python3 tools/vscode_data.py extension/data`.
`sh tools/package-extension.sh` builds the WebAssembly kernel
(`extension/wasm/`) and the `.vsix` into `build/`.

## Layout

| Folder | Contents |
|---|---|
| `src/` | kernel: interpreter, words, code generator |
| `board/` | per board: startup, linker script, build settings (`<board>.mk`) |
| `lib/` | Forth libraries: RP2350 register files and drivers, assembler, SAVE |
| `examples/` | example programs |
| `extension/` | VS Code extension |
| `test/` | Forth tests |
| `tools/` | build generators, test gates |
| `docs/` | documentation |
