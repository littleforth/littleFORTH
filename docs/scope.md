# The Scope

The Scope is a panel of the VS Code extension. It plots values read from the target against time. The commands and the other panels of the extension are described in [extension.md](extension.md).

Numbers are decimal unless they are written with `$`, which marks a hexadecimal number.

## 1. Introduction

The Scope reads one or more values from the target many times a second and draws each as a line against time. A value may be a register, a bit field of a register, a `VARIABLE`, or any Forth phrase that leaves one number on the stack. It is used to watch a value change while the program runs: the voltage on an analogue input, a counter, the state of a pin.

The Scope reads the values through the console. It needs no Debug Probe SWD connection, and works with any board the extension connects to.

## 2. Opening the Scope

The Scope is opened in four ways:

1. **Open the Scope**, from the Command Palette or the board's menu in the status bar.
2. The **Scope** row of the Target view.
3. **Plot Word at Cursor**, from the editor's context menu, which opens the Scope with the word under the cursor already plotted.
4. The **Open the Scope** button shown beside a word or register in the Words view when the pointer is over it, which opens the Scope with that word plotted.

The Scope opens beside the editor. Its top line has a box in which a value is typed, the **Plot** button, the **Pause** button, and the number of samples taken in the last second. Below it is one label for each value plotted, with its colour, its last value and a ✕ that takes it off. The plot fills the rest of the panel.

## 3. What can be plotted

A name typed into the box, followed by Enter or **Plot**, is read as follows.

| Typed | Read as | Example |
|---|---|---|
| a register | the register's value, `@` | `SIO.GPIO_IN` |
| a register and field, `PERIPH.REG.FIELD` | the register's value, shifted and masked to the field | `ADC.CS.AINSEL` |
| a `VARIABLE` | its value, `@` | `COUNT` |
| anything else | the phrase itself, which must leave one number | `0 ADC.READ` |

The register and field names are those of the RP2350 datasheet, as the register table in the firmware gives them. A field is shown as a number from 0 to 2^width - 1; any other value is shown as a signed 32-bit number.

A register that changes when it is read, such as `ADC.FIFO` or a UART's data register, is refused, with the message `ADC.FIFO has read side effects: not plotted`. Reading it would take data from the program.

Up to six values are told apart by colour: amber, blue, pink, green, violet and teal, in that order. A seventh takes the first colour again.

## 4. How the values are read

The values are read only when the target is at the `ok` prompt, between the commands typed at the console. Each sample is one console line, which reads every value plotted:

```forth
HEX SIO.GPIO_IN @ U. 0 ADC.READ U. #10 BASE !
```

The line prints each value in hexadecimal and then puts back the number base the console was using. Nothing is left on the stack.

A sample is taken 30 ms after the reply to the one before it. The rate is therefore set by the speed of the console link, and is shown in the top line as samples per second. While a word typed at the console is running, no samples are taken, and the plot stops until the word ends.

The Scope keeps the last 60 seconds of samples and draws the last 20 seconds. The vertical scale is set by the highest and lowest values drawn, with a margin of 8 per cent. A value is drawn as a step: it holds its level until the next sample.

**Pause** stops the sampling and keeps the plot as it is; **Run** starts it again.

## 5. Errors

A phrase that fails stops the sampling, so that it is not run again on every sample.

| Cause | What the Scope does |
|---|---|
| an undefined word | takes that value off, and names up to three words whose names contain it: `RD: no such word (-13); "RD" taken off. Did you mean …?` |
| any other error in the phrase | pauses, and shows the error |
| no reply within 2 seconds | pauses, with `no reply to the sample (…): a phrase is still running; the Scope is paused. Reset the target, then press Run.` |

The last case is a phrase that never returns, such as a word that waits for a peripheral which has not been set up. The target is then still running the phrase, and does not answer the console. **Reset Target**, in the board's menu, restarts it; the value that caused it is taken off before **Run** is pressed.

## 6. An example

The example `examples/rp2350/06-adc.fth` reads a potentiometer whose wiper is connected to GP26. With the file sent, the ADC is set up at the console:

```forth
ADC-SETUP
```

Then these three values are plotted, one at a time, from the Scope's box:

```
0 ADC.READ
ADC.TEMP
ADC.CS.AINSEL
```

The first line follows the potentiometer, from 0 to 4095 as it is turned. The second is the chip's temperature in degrees Celsius, which changes slowly. The third steps between 0 and 4, since each of the first two selects its own ADC input before it reads.

Without `ADC-SETUP`, the ADC is held in reset, and `ADC.READ` aborts with `ADC: not initialised (ADC.INIT)`; the Scope pauses and shows that message.
