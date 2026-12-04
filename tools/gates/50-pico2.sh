# the Pico 2 / Pico 2 W
gate kq "build pico2"       make -s build/pico2.uf2
gate kq "T1p/T7p pico2"     sh tools/sizegate.sh build/pico2.elf build/pico2.bin
gate kq "inline pico2"      sh tools/inlinecheck.sh build/pico2.elf
# in quick too: any change to the kernel's RAM layout (even the banner) moves these
gate kq "kernel.fth pico2"  kfth pico2 rp2350
gate kq "memory map pico2" sh -c '[ -n "$CI" ] && { echo "skipped on CI: another compiler"; exit 0; }; python3 -I tools/archmap.py && python3 -I tools/diagrams.py'
gate kq "table part pico2"  sh -c 'n=$(stat -c %s build/rp2350.tbl); echo "rp2350.tbl: $n B, part 16384 B"; [ "$n" -le 16384 ]'
