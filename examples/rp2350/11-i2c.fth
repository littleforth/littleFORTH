\ 11-i2c.fth - Pico 2: I2C0 as a controller: find the devices on the bus,
\ read a register.
\
\ Wiring: SDA  GP4 to the device's SDA
\         SCL  GP5 to the device's SCL
\         and 3V3 and GND. The internal pull-ups are switched on; for a long
\         bus or a fast rate, fit 4.7k resistors from SDA and SCL to 3V3.
\
\ Use:  BUS-SCAN   prints the address of each device that answers.
\       CHIP-ID    reads register $D0 of a BME280 or BMP280 sensor at $76:
\                  60 for a BME280, 58 for a BMP280.
\
\ For another device, change SENSOR and the register number.

\ INCLUDE i2c.fth

4 CONSTANT SDA
5 CONSTANT SCL
$76 CONSTANT SENSOR

\ I2C0 at 100 kHz on GP4 and GP5.
: I2C-SETUP ( -- )  100000 I2C0.INIT DROP  SDA SCL I2C0.PINS ;

\ The addresses that answer, in hex.
: BUS-SCAN ( -- )  I2C-SETUP  I2C0.SCAN ;

\ Print register $D0 of SENSOR in hex, or the error.
: CHIP-ID ( -- )
    I2C-SETUP
    $D0 SENSOR I2C0.REG@
    DUP 0<  IF
        DROP ." no answer: error " I2C0.ERROR @ .
    ELSE
        BASE @ >R  HEX .  R> BASE !
    THEN
;
