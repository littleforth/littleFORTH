# The Profiler

The Profiler is a panel of the VS Code extension. It shows where a program spends its time. The commands and the other panels of the extension are described in [extension.md](extension.md).

## 1. Introduction

The Profiler runs a Forth phrase on the target and, while it runs, samples the processor's program counter through the Debug Probe. Each sample is put down to the word whose code it fell in, and, for a word sent from a source file, to the line of the source. The result is a report of the words by their share of the time, and the source lines shaded in the editor by the same measure.

The Profiler needs the Debug Probe's SWD connection and OpenOCD, which **Install OpenOCD** provides ([getting-started.md](getting-started.md)). It cannot be used while a debug session is running, since both need the probe: **Profile…** then gives the message `End the debug session. The Profiler needs the Debug Probe.`.

## 2. Running the Profiler

**Profile…**, from the Command Palette or the board's menu in the status bar, asks for a Forth phrase to execute. The phrase should run for a second or more: a shorter run gives too few samples to be useful. Section 6 gives an example.

The extension then:

1. Reads from the target the address range of every word: the words in the dictionary, the words in the firmware's library blocks, and the builtins.
2. Starts OpenOCD, if it is not already running.
3. Sends the phrase to the console and samples the program counter until the phrase returns.
4. Opens the report beside the editor, and shades the source lines.

## 3. How the samples are taken

With OpenOCD, the program counter is read from the processor's PC sample register, `DWT_PCSR` (address $E000101C), 100 reads at a time. The processor is not stopped: the program runs at its full speed, and its timing is not disturbed.

With any other GDB server, named by the `forth.gdbServer` setting or the project's `gdb` entry, the processor is halted for each sample, its program counter read, and then restarted. This is slower and disturbs the program's timing, but works with any server. The report names the method it used.

## 4. The report

The report is headed with the phrase, the number of samples, the time the phrase took, the method of sampling, and the share of the samples that fell outside any word. Those samples are in the kernel's own code, such as the console's input routine.

Below is a table of the 40 words that received the most samples, each with its share of the samples as a percentage and as a bar, and the number of samples. A word is marked:

| Mark | Meaning |
|---|---|
| none | a word in the dictionary, sent from source or typed at the console |
| built in | a word compiled into the kernel |
| in the firmware | a word in one of the firmware's library blocks, such as `ADC.READ` |

A word in the firmware and a word of the same name sent from source are counted apart. A click on a word's name opens it in the Overview's Inspect tab.

## 5. The shaded lines

Each line of source that received samples is shaded orange in the editor, more deeply the larger its share, and its share is written at the end of the line. There are five depths of shading:

| Share of the samples | Shading |
|---|---|
| less than 10 % | the lightest |
| 10 % to 20 % | |
| 20 % to 30 % | |
| 30 % to 40 % | |
| 40 % or more | the deepest |

Only words sent from a file have lines to shade. A word typed at the console, a builtin, and a word in the firmware are counted in the report, but have no source lines.

**Clear Profile** removes the shading. The next profile replaces it.

## 6. An example

The following words are saved in a file, `profile-test.fth`, and the file is sent:

```forth
\ profile-test.fth

: ONE ( -- )
    0  10000000 0 DO  1+  LOOP  DROP
;

: THREE ( -- )
    0  30000000 0 DO  1+  LOOP  DROP
;

: BOTH ( -- )
    ONE  THREE
;
```

**Profile…** with the phrase `BOTH` gives a report in which `THREE` has about 75 per cent of the samples and `ONE` about 25 per cent, since `THREE` counts three times as far. In `profile-test.fth`, the lines of the two loops are shaded, the line in `THREE` more deeply than the line in `ONE`.
