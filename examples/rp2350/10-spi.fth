\ 10-spi.fth - Pico 2: SPI0 as a controller, tested by looping it back.
\
\ Wiring: GP19 (TX) joined to GP16 (RX), with one wire. For a real device:
\         SCK  GP18 to its SCK
\         TX   GP19 to its MOSI (SDI)
\         RX   GP16 to its MISO (SDO)
\         CS   GP17 to its CS
\
\ Use:  LOOPBACK   sends $A5 and prints what comes back: A5
\       EXCHANGE   sends four bytes and prints the four received: 1 2 3 4
\
\ The format is 8 bits, mode 0; SPI0.FORMAT ( bits mode -- ) changes it.

\ INCLUDE spi.fth

18 CONSTANT SCK
19 CONSTANT TX
16 CONSTANT RX
17 CONSTANT CS

\ SPI0 at 1 MHz, with its pins and a chip select.
: SPI-SETUP ( -- )  1000000 SPI0.INIT DROP  SCK TX RX SPI0.PINS  CS SPI0.CS ;

\ Print u in hex, leaving BASE as it was.
: .HEX ( u -- )
    BASE @ >R                                  ( r: base )
    HEX U.
    R> BASE !                                  ( r: )
;

\ One byte out and one back.
: LOOPBACK ( -- )  SPI-SETUP  $A5 SPI0.XFER .HEX ;

CREATE BUF 4 ALLOT

\ Four bytes sent from BUF; the four received replace them.
: EXCHANGE ( -- )
    SPI-SETUP
    4 0 DO  I 1+ BUF I + C!  LOOP
    SPI0.SELECT  BUF 4 SPI0.EXCHANGE  SPI0.DESELECT
    4 0 DO  BUF I + C@ .  LOOP
;
