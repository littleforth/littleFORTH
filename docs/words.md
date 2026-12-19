# Words

This list gives every word built into the kernel, grouped by purpose. The
drivers, the assembler and the system block add further words; on the Pico 2
they are compiled into the firmware. Their words are listed in
[lib/rp2350/drivers/README.md](../lib/rp2350/drivers/README.md),
[lib/rp2350/system/README.md](../lib/rp2350/system/README.md) and
[assembler.md](assembler.md). The list is
made by `tools/wordsdoc.py` from `tools/wordhelp.py`, which also supplies the
text the VS Code extension shows on hover; it is not edited by hand.

The stack action of each word is shown as the items on the stack before and
after the word executes, in the form `( before -- after )`, with the top of
the stack on the right. `( R: ... )` shows the return stack in the same way.
The items are represented by these symbols:

| Symbol | Meaning |
|---|---|
| n | a signed number, one cell (32 bits) |
| u | an unsigned number, one cell |
| x | any cell |
| d | a signed double-cell number (64 bits) |
| ud | an unsigned double-cell number |
| a | an address |
| c | a character, or a byte |
| h | a 16-bit halfword |
| f | a flag: 0 is false, -1 (every bit set) is true |
| xt | an execution token: the address of a word's code |
| q, r | a quotient and a remainder |
| "name" | the next word in the input line |

Numbers are typed in the current base, or with a Forth 2012 prefix: `$FF`
is hexadecimal, `#10` decimal, `%101` binary, and `'A'` the code of a
character. Register names such as `UART0.UARTDR` and `IO_BANK0` need nothing
to be loaded, because the firmware holds a table of them
([architecture.md](architecture.md), section 8).

On the Pico 2, `SAVE` and `EMPTY` are written in Forth, in
`lib/rp2350/system/save.fth`, and are compiled into the firmware's system
block, so they are present from the first boot.

The file `lib/words.fth` adds the following Forth 2012 words, which are not
built in: `VALUE` and `TO`; `DEFER`, `IS`, `DEFER!`, `DEFER@` and `ACTION-OF`;
`CASE`, `OF`, `ENDOF` and `ENDCASE`; and `PICK`. Each word is described in
the file, which is loaded with `\ INCLUDE` and the path to the file.
`MARKER`, `.S` and `UNUSED` are defined in `lib/marker.fth`, `lib/tools.fth`
and `lib/rp2350/system/save.fth`; on the Pico 2 they are compiled into the
system block, with `SAVE` and `EMPTY`.

## Stack

| Word | Stack action | Description |
|---|---|---|
| `DUP` | `( x -- x x )` | Duplicates the top item of the stack. |
| `DROP` | `( x -- )` | Removes the top item from the stack. |
| `SWAP` | `( x1 x2 -- x2 x1 )` | Exchanges the top two items of the stack. |
| `OVER` | `( x1 x2 -- x1 x2 x1 )` | Leaves a copy of the second item on top of the stack. |
| `ROT` | `( x1 x2 x3 -- x2 x3 x1 )` | Moves the third item of the stack to the top. |
| `?DUP` | `( x -- x x \| 0 )` | Duplicates the top item if it is not zero. |
| `NIP` | `( x1 x2 -- x2 )` | Removes the second item from the stack. |
| `TUCK` | `( x1 x2 -- x2 x1 x2 )` | Places a copy of the top item beneath the second item. |
| `2DUP` | `( x1 x2 -- x1 x2 x1 x2 )` | Duplicates the top two items of the stack. |
| `2DROP` | `( x1 x2 -- )` | Removes the top two items from the stack. |
| `2SWAP` | `( x1 x2 x3 x4 -- x3 x4 x1 x2 )` | Exchanges the top two pairs of items. |
| `2OVER` | `( x1 x2 x3 x4 -- x1 x2 x3 x4 x1 x2 )` | Leaves a copy of the second pair on top of the stack. |
| `DEPTH` | `( -- n )` | Leaves the number of items that were on the data stack before n was placed there. |

## Arithmetic

| Word | Stack action | Description |
|---|---|---|
| `+` | `( n1 n2 -- n )` | Leaves the sum of n1 and n2. |
| `-` | `( n1 n2 -- n )` | Leaves the difference n1 - n2. |
| `*` | `( n1 n2 -- n )` | Leaves the product of n1 and n2. |
| `/` | `( n1 n2 -- q )` | Leaves the quotient of n1 divided by n2, rounded towards zero. |
| `MOD` | `( n1 n2 -- r )` | Leaves the remainder of n1 divided by n2. The remainder has the sign of n1. |
| `/MOD` | `( n1 n2 -- r q )` | Leaves the remainder and the quotient of n1 divided by n2. |
| `*/` | `( n1 n2 n3 -- q )` | Leaves n1 * n2 / n3. The product is held as a 64-bit intermediate result, so it cannot overflow. |
| `*/MOD` | `( n1 n2 n3 -- r q )` | Acts as */, and leaves the remainder beneath the quotient. |
| `NEGATE` | `( n -- -n )` | Changes the sign of n. |
| `ABS` | `( n -- u )` | Leaves the absolute value of n. |
| `MIN` | `( n1 n2 -- n )` | Leaves the smaller of n1 and n2. |
| `MAX` | `( n1 n2 -- n )` | Leaves the larger of n1 and n2. |
| `1+` | `( n -- n+1 )` | Adds one to n. |
| `1-` | `( n -- n-1 )` | Subtracts one from n. |
| `2*` | `( x -- x*2 )` | Shifts x left by one bit. |
| `2/` | `( x -- x/2 )` | Shifts x right by one bit, keeping the sign bit. |
| `LSHIFT` | `( x u -- x' )` | Shifts x left by u bits. For example, 1 5 LSHIFT leaves 32. |
| `RSHIFT` | `( x u -- x' )` | Shifts x right by u bits, filling the vacated bits with zeros. |
| `AND` | `( x1 x2 -- x )` | Leaves the bitwise AND of x1 and x2. |
| `OR` | `( x1 x2 -- x )` | Leaves the bitwise inclusive OR of x1 and x2. |
| `XOR` | `( x1 x2 -- x )` | Leaves the bitwise exclusive OR of x1 and x2. |
| `INVERT` | `( x -- x' )` | Inverts every bit of x. |
| `M*` | `( n1 n2 -- d )` | Multiplies two signed numbers, leaving a double-cell product. |
| `UM*` | `( u1 u2 -- ud )` | Multiplies two unsigned numbers, leaving a double-cell product. |
| `UM/MOD` | `( ud u -- r q )` | Divides the unsigned double-cell number ud by u, leaving the remainder and the quotient. |
| `FM/MOD` | `( d n -- r q )` | Divides the signed double-cell number d by n, leaving the remainder and the quotient, rounded towards minus infinity. |
| `SM/REM` | `( d n -- r q )` | Divides the signed double-cell number d by n, leaving the remainder and the quotient, rounded towards zero. |
| `S>D` | `( n -- d )` | Extends n to a double-cell number of the same value. |

## Comparison

| Word | Stack action | Description |
|---|---|---|
| `0=` | `( x -- f )` | Leaves a true flag if x is zero. |
| `0<` | `( n -- f )` | Leaves a true flag if n is negative. |
| `=` | `( x1 x2 -- f )` | Leaves a true flag if x1 equals x2. |
| `<` | `( n1 n2 -- f )` | Leaves a true flag if n1 is less than n2, both taken as signed. |
| `>` | `( n1 n2 -- f )` | Leaves a true flag if n1 is greater than n2, both taken as signed. |
| `U<` | `( u1 u2 -- f )` | Leaves a true flag if u1 is less than u2, both taken as unsigned. |
| `<>` | `( x1 x2 -- f )` | Leaves a true flag if x1 does not equal x2. |
| `0<>` | `( x -- f )` | Leaves a true flag if x is not zero. |
| `TRUE` | `( -- -1 )` | Leaves the true flag, a cell with every bit set. |
| `FALSE` | `( -- 0 )` | Leaves the false flag, zero. |

## Memory

| Word | Stack action | Description |
|---|---|---|
| `@` | `( a -- x )` | Leaves the 32-bit cell at address a. Any address may be used, including a peripheral register. |
| `!` | `( x a -- )` | Stores x in the 32-bit cell at address a. |
| `C@` | `( a -- c )` | Leaves the byte at address a. |
| `C!` | `( c a -- )` | Stores the byte c at address a. |
| `H@` | `( a -- h )` | Leaves the 16-bit halfword at address a. |
| `H!` | `( h a -- )` | Stores the 16-bit halfword h at address a. |
| `+!` | `( n a -- )` | Adds n to the cell at address a. |
| `2@` | `( a -- x1 x2 )` | Leaves two cells: x2 from address a and x1 from address a+4. |
| `2!` | `( x1 x2 a -- )` | Stores two cells: x2 at address a and x1 at address a+4. |
| `,` | `( x -- )` | Stores x in the next cell of the dictionary and advances HERE by 4. |
| `C,` | `( c -- )` | Stores the byte c in the next byte of the dictionary and advances HERE by 1. |
| `ALLOT` | `( n -- )` | Reserves n bytes of dictionary space by advancing HERE. |
| `ALIGN` | `( -- )` | Advances HERE to the next cell boundary, if it is not on one. |
| `ALIGNED` | `( a -- a' )` | Leaves address a rounded up to the next cell boundary. |
| `HERE` | `( -- a )` | Leaves the address of the next free byte of the dictionary. |
| `CELLS` | `( n -- n*4 )` | Leaves the number of bytes in n cells. |
| `CELL+` | `( a -- a+4 )` | Adds the size of a cell, 4 bytes, to address a. |
| `CHARS` | `( n -- n )` | Leaves the number of bytes in n characters; a character is one byte. |
| `CHAR+` | `( a -- a+1 )` | Adds the size of a character, 1 byte, to address a. |
| `COUNT` | `( a -- a+1 u )` | Converts the counted string at address a into the address and length of its text. |
| `FILL` | `( a u c -- )` | Stores the byte c in u bytes of memory, starting at address a. |
| `MOVE` | `( a1 a2 u -- )` | Copies u bytes from address a1 to address a2. The areas may overlap. |
| `BL` | `( -- 32 )` | Leaves 32, the code of the space character. |

## System variables

| Word | Stack action | Description |
|---|---|---|
| `STATE` | `( -- a )` | Leaves the address of STATE, which is non-zero while a definition is being compiled. |
| `BASE` | `( -- a )` | Leaves the address of BASE, the number base used for input and output. |
| `>IN` | `( -- a )` | Leaves the address of >IN, the offset of the next character to be read from the input line. |
| `SOURCE` | `( -- a u )` | Leaves the address and length of the current input line. |
| `DECIMAL` | `( -- )` | Sets the number base to 10. |
| `HEX` | `( -- )` | Sets the number base to 16. |

## Input and output

| Word | Stack action | Description |
|---|---|---|
| `EMIT` | `( c -- )` | Sends the character c to the console. |
| `KEY` | `( -- c )` | Waits for a character from the console and leaves its code. |
| `CR` | `( -- )` | Starts a new line on the console. |
| `SPACE` | `( -- )` | Sends one space to the console. |
| `SPACES` | `( n -- )` | Sends n spaces to the console. |
| `TYPE` | `( a u -- )` | Sends u characters, starting at address a, to the console. |
| `ACCEPT` | `( a n -- u )` | Reads a line of at most n characters from the console into memory at address a, and leaves the number received. |
| `.` | `( n -- )` | Prints n as a signed number, followed by one space. |
| `U.` | `( u -- )` | Prints u as an unsigned number, followed by one space. |
| `<#` | `( -- )` | Begins the conversion of a number to text (pictured numeric output). |
| `#` | `( ud -- ud' )` | Converts the next digit of ud and adds it to the text, leaving the quotient. |
| `#S` | `( ud -- 0 0 )` | Converts every remaining digit of ud. |
| `#>` | `( ud -- a u )` | Ends the conversion, leaving the address and length of the text. |
| `HOLD` | `( c -- )` | Adds the character c to the text of the number being converted. |
| `SIGN` | `( n -- )` | Adds a minus sign to the text of the number if n is negative. |
| `>NUMBER` | `( ud a u -- ud' a' u' )` | Converts the digits of the text at address a, length u, accumulating them into ud. Conversion stops at the first character that is not a digit, whose address and the remaining length are left. |
| `WORD` | `( c -- a )` | Reads the next word from the input line, delimited by the character c, and leaves the address of it as a counted string. |
| `CHAR` | `( "name" -- c )` | Leaves the code of the first character of the next word. For example, CHAR A leaves 65. |
| `[CHAR]` | `( "name" -- )` | Used inside a definition: compiles the code of the first character of the next word, which is left on the stack when the definition runs. |
| `(` | `( "text)" -- )` | Begins a comment, which ends at the next ). Stack comments are written in this form. |
| `\` | `( -- )` | Begins a comment, which ends at the end of the line. |
| `.(` | `( "text)" -- )` | Prints the text up to the next ) at once, even inside a definition. |
| `."` | `( "text"" -- )` | Used inside a definition: compiles the text up to the next ", which is printed when the definition runs. |
| `S"` | `( "text"" -- a u )` | Leaves the address and length of the text up to the next ". |

## Dictionary and execution

| Word | Stack action | Description |
|---|---|---|
| `FIND` | `( a -- a 0 \| xt 1 \| xt -1 )` | Looks up the name held as a counted string at address a. Leaves the xt and 1 for an immediate word, the xt and -1 for any other word, or a and 0 if the name is not found. |
| `'` | `( "name" -- xt )` | Leaves the execution token of the next word. |
| `[']` | `( "name" -- )` | Used inside a definition: compiles the execution token of the next word, which is left on the stack when the definition runs. For example, ['] TICK 0 IRQ! |
| `EXECUTE` | `( xt -- )` | Executes the word whose execution token is xt. |
| `EVALUATE` | `( a u -- )` | Interprets the text at address a, length u, as if it had been typed. |
| `QUIT` | `( -- )` | Empties the return stack and returns control to the console. |
| `ABORT` | `( -- )` | Empties both stacks and returns control to the console, with the error code -1. |
| `ABORT"` | `( f "text"" -- )` | Used inside a definition: when the definition runs and f is true, prints the text up to the next " and aborts, with the error code -2. |
| `ENVIRONMENT?` | `( a u -- false )` | Leaves false for every environment query; none is answered. |
| `[` | `( -- )` | Used inside a definition: stops compiling, so that the words that follow are executed. |
| `]` | `( -- )` | Resumes compiling. |
| `:` | `( "name" -- )` | Begins a colon definition of the next word. The definition is ended by ;. |
| `;` | `( -- )` | Ends a colon definition. |
| `CREATE` | `( "name" -- )` | Creates a definition of the next word, which leaves the address of the data space that follows it. |
| `DOES>` | `( -- )` | Gives the word most recently made by CREATE the action of the code that follows DOES>. |
| `VARIABLE` | `( "name" -- )` | Creates a variable of one cell; the next word becomes its name, which leaves its address. |
| `CONSTANT` | `( x "name" -- )` | Creates a constant; the next word becomes its name, which leaves x. |
| `IMMEDIATE` | `( -- )` | Marks the most recent definition as immediate, so that it is executed even while compiling. |
| `>BODY` | `( xt -- a )` | Leaves the address of the data space of a word made by CREATE. |
| `LITERAL` | `( x -- )` | Used inside a definition: compiles x, which is left on the stack when the definition runs. |
| `POSTPONE` | `( "name" -- )` | Used inside a definition: compiles the compilation behaviour of the next word into the current definition. |
| `COMPILE,` | `( xt -- )` | Compiles a call to the word whose execution token is xt. |
| `RECURSE` | `( -- )` | Compiles a call to the word being defined. |
| `EXIT` | `( -- )` | Returns from the current definition. |

## Control flow (inside a definition)

| Word | Stack action | Description |
|---|---|---|
| `IF` | `( f -- )` | Executes the code that follows only if f is true. Used in the form f IF ... THEN or f IF ... ELSE ... THEN. |
| `ELSE` | `( -- )` | Begins the code executed when the flag given to IF is false. |
| `THEN` | `( -- )` | Ends an IF ... THEN or IF ... ELSE ... THEN structure. |
| `BEGIN` | `( -- )` | Marks the start of a loop, used in the forms BEGIN ... f UNTIL, BEGIN ... AGAIN and BEGIN ... f WHILE ... REPEAT. |
| `UNTIL` | `( f -- )` | Returns to BEGIN if f is false, and ends the loop if f is true. |
| `AGAIN` | `( -- )` | Returns to BEGIN unconditionally. |
| `WHILE` | `( f -- )` | Ends the loop if f is false, continuing after REPEAT; otherwise execution continues. |
| `REPEAT` | `( -- )` | Returns to BEGIN, and marks the end of a BEGIN ... WHILE ... REPEAT loop. |
| `DO` | `( limit start -- )` | Begins a counted loop. For example, 10 0 DO ... LOOP runs with I from 0 to 9. |
| `LOOP` | `( -- )` | Adds one to the loop index, and returns to DO until the index reaches the limit. |
| `+LOOP` | `( n -- )` | Adds n to the loop index, and returns to DO until the index crosses the limit. |
| `I` | `( -- n )` | Leaves the index of the innermost DO loop. |
| `J` | `( -- n )` | Leaves the index of the next outer DO loop. |
| `LEAVE` | `( -- )` | Ends the DO loop at once, continuing after LOOP or +LOOP. |
| `UNLOOP` | `( -- )` | Removes the loop's control values from the return stack. It is needed before EXIT inside a DO loop. |
| `>R` | `( x -- ) ( R: -- x )` | Moves x to the return stack. |
| `R>` | `( -- x ) ( R: x -- )` | Moves the top item of the return stack to the data stack. |
| `R@` | `( -- x ) ( R: x -- x )` | Copies the top item of the return stack to the data stack. |

## System

| Word | Stack action | Description |
|---|---|---|
| `SAVE` | `( -- )` | Copies the dictionary to flash, from which it is restored at every boot. |
| `EMPTY` | `( -- )` | Erases the saved dictionary, and empties the dictionary in RAM. |
| `REBOOT` | `( -- )` | Resets the chip. |
| `IRQ!` | `( xt n -- )` | Makes the word xt the handler for interrupt n, and enables the interrupt. An xt of 0 disables the interrupt. |
| `EINT` | `( -- )` | Enables interrupts. |
| `DINT` | `( -- )` | Disables interrupts. |
| `(DOES>)` | `( a -- )` | Compiled by DOES>; not used directly. |
| `(ABORT")` | `( f a u -- )` | Compiled by ABORT"; not used directly. |
