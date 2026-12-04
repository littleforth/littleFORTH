# Contributing

Bug reports, ideas and questions go in
[issues](https://github.com/littleforth/littleFORTH/issues).

A change to the code should first be discussed in an issue. It is then
submitted as a pull request, with `make check` passing
([docs/building.md](docs/building.md)). Several files are generated from
`lib/` and the kernel, and must be made again after either is changed:

```
python3 tools/vscode_data.py extension/data
python3 tools/wordsdoc.py docs/words.md
python3 tools/kernel_fth.py pico2 lib/rp2350/drivers/kernel.fth
python3 tools/archmap.py --write
python3 tools/diagrams.py --write
```

`make check` fails if any of these files is out of date.

Drivers go in `lib/rp2350/drivers/`, one file per peripheral, and examples
in `examples/rp2350/`. Forth source is laid out with an indent of four
spaces, by the rules given under "Layout" in
[examples/rp2350/README.md](examples/rp2350/README.md).

Contributions are accepted under the MIT licence, the licence of the project.
