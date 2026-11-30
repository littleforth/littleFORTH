# Contributing

Bug reports, ideas and questions: open an [issue](https://github.com/littleforth/littleFORTH/issues).

Code: open an issue first to talk it over. Then a pull request, with `make check`
passing (see [docs/building.md](docs/building.md)). After changing `lib/` or the
kernel, regenerate the generated files first: `python3 tools/vscode_data.py
extension/data`, `python3 tools/wordsdoc.py docs/words.md`,
`python3 tools/kernel_fth.py pico2 lib/rp2350/drivers/kernel.fth` and
`python3 tools/archmap.py --write`. `make check` fails on any that are stale.

Drivers and examples in Forth are especially welcome: put drivers in
`lib/rp2350/drivers/`, one file per peripheral, and examples in `examples/rp2350/`.

By contributing you agree that your work is released under the MIT licence.
