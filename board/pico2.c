/* pico2.c - Raspberry Pi Pico 2 (RP2350, Cortex-M33, secure) board layer.
 *
 * Entry: boot ROM -> stub() (flash) -> kmain() (SRAM) -> kernel_init() and
 * quit() in src/interp.c. There is no main() on the boards.
 *
 * Boot: the boot ROM finds the IMAGE_DEF block below in the first 4 KB of
 * flash, takes SP and the reset vector from the start of the image, and runs
 * stub() from flash (XIP).
 * The stub is the boot loader: it copies the kernel into SRAM and clears .bss,
 * starts the clocks and the console, decides on safe mode, checks the saved image
 * and copies it into the dictionary (board/loader.h), then runs kmain() in SRAM:
 * flash at 0x10000000 is out of BL range of SRAM, so kernel and dictionary must
 * both be in SRAM. The vector table is built in RAM.
 * Layout (board/pico2.ld): flash 4 KB boot, 8 KB kernel; RAM 4 KB vector
 * table and kernel data, 8 KB kernel, 48 KB dictionary, 4 KB machine stack.
 * Clocks: 12 MHz crystal, PLL_SYS 1500 MHz / 5 / 2 = 150 MHz to clk_sys,
 * clk_peri = clk_sys, clk_ref = crystal undivided, 12 MHz (the Pico SDK's
 * defaults).
 * Console: UART0, GP0 TX, GP1 RX, 115200 8N1, receive by interrupt (IRQ 33).
 * SAVE area: a 4 KB header sector at 0x1000C000 and 48 KB of data above it,
 * written by lib/rp2350/system/save.fth.
 * Safe mode: the image is skipped when WATCHDOG.SCRATCH0 holds the request
 * that REBOOT-SAFE writes (lib/rp2350/system/flash.fth), or when the
 * watchdog has reset the chip three times in a row (counted in SCRATCH1).
 * Every address, bit and value here is checked against RP2350.svd by
 * tools/svdcheck_pico2.py.
 */
#include "forth.h"

#define R(a)    (*(volatile uint32_t *)(a))     /* a 32-bit register */
#define CLR(a)  R((a) + 0x3000)                 /* atomic bit-clear alias */
#define RESETS  0x40020000u                     /* Reset Control */
#define CLOCKS  0x40010000u                     /* Clock Control */
#define XOSC    0x40048000u                     /* External Oscillator */
#define PLL     0x40050000u                     /* PLL_SYS */
#define IOB     0x40028000u                     /* IO_BANK0 */
#define PADS    0x40038000u                     /* PADS_BANK0 */
#define UART    0x40070000u                     /* UART0 */
#define UART_IRQ 33                             /* UART0 interrupt number */
#define WDOG    0x400D8000u                     /* Watchdog */
#define SYST    0xE000E010u                     /* SysTick */

/* The registers, by their names in RP2350.svd (peripheral, register);
   tools/svdcheck_pico2.py checks each address */
#define RESETS_RESET      (RESETS + 0x00)   /* RESET: 1 = out of reset */
#define RESETS_RESET_DONE (RESETS + 0x08)   /* RESET_DONE: 1 = out of reset */
#define CLK_REF_CTRL      (CLOCKS + 0x30)   /* CTRL: clock control for clk_ref */
#define CLK_REF_DIV       (CLOCKS + 0x34)   /* DIV: integer part in bits 31:16, fractional part in bits 15:0 */
#define CLK_REF_SELECTED  (CLOCKS + 0x38)   /* SELECTED: clk_ref on clk_xtal or pll_ref */
#define CLK_SYS_CTRL      (CLOCKS + 0x3C)   /* CTRL: clock control for clk_sys */
#define CLK_SYS_SELECTED  (CLOCKS + 0x44)   /* SELECTED: clk_sys on clk_ref or pll_sys */
#define CLK_PERI_CTRL     (CLOCKS + 0x48)   /* CTRL: clock control for peripheral clocks */
#define XOSC_CTRL         (XOSC + 0x00)     /* CTRL: FREQ_RANGE 1_15MHZ, ENABLE */
#define XOSC_STATUS       (XOSC + 0x04)     /* STATUS: STABLE */
#define XOSC_STARTUP      (XOSC + 0x0C)     /* STARTUP: delay for stable clock, ~6 ms at 12 MHz */
#define PLL_SYS_CS        (PLL + 0x00)      /* CS: LOCK, REFDIV, POSTDIV1, POSTDIV2 */
#define PLL_SYS_PWR       (PLL + 0x04)      /* PWR: power down PD, VCOPD, POSTDIVPD */
#define PLL_SYS_FBDIV_INT (PLL + 0x08)      /* FBDIV: 12 MHz x 125 = 1500 MHz */
#define PLL_SYS_PRIM      (PLL + 0x0C)      /* PRIM: POSTDIV1, POSTDIV2, FBDIV */
#define GPIO0_CTRL        (IOB + 0x04)      /* GPIO0_CTRL, GPIO1_CTRL: FUNCSEL 2 = uart0_tx, uart0_rx */
#define GPIO1_CTRL        (IOB + 0x0C)      /* GPIO0_CTRL, GPIO1_CTRL: FUNCSEL 2 = uart0_tx, uart0_rx */
#define PADS_GPIO0        (PADS + 0x04)     /* PADS_GPIO0, PADS_GPIO1: output enabled, input enabled, isolation removed */
#define PADS_GPIO1        (PADS + 0x08)     /* PADS_GPIO0, PADS_GPIO1: output enabled, input enabled, isolation removed */
#define UARTDR            (UART + 0x00)     /* DR: TX FIFO, RX FIFO */
#define UARTFR            (UART + 0x18)     /* FR: TXFF RXFE */
#define UARTIBRD          (UART + 0x24)     /* 24/64 integer part */
#define UARTFBRD          (UART + 0x28)     /* 24/64 fractional part */
#define UARTLCR_H         (UART + 0x2C)     /* 8 bits, FIFOs on */
#define UARTCR            (UART + 0x30)     /* UARTEN TXE RXE */
#define UARTIMSC          (UART + 0x38)     /* RX and RX timeout */
#define UARTICR           (UART + 0x44)     /* IMSC and ICR share the same bits */
#define WDOG_CTRL         (WDOG + 0x00)     /* the watchdog's control register */
#define WDOG_REASON       (WDOG + 0x08)     /* the reason for the last reset */
#define WDOG_SCRATCH0     (WDOG + 0x0C)     /* the request from REBOOT-SAFE, or 0 */
#define WDOG_SCRATCH1     (WDOG + 0x10)     /* the count of watchdog resets in a row */
#define SYST_CSR          (SYST + 0x00)     /* SysTick Control and Status */
#define SYST_RVR          (SYST + 0x04)     /* SysTick Reload Value */
#define SYST_CVR          (SYST + 0x08)     /* SysTick Current Value */
#define NVIC_ISER0        0xE000E100u       /* NVIC Interrupt Set-Enable 0 */
#define VTOR              0xE000ED08u       /* Vector Table Offset Register */
#define AIRCR             0xE000ED0Cu       /* Application Interrupt and Reset Control Register */
#define FLASH   0x10000000u                 /* XIP flash */
#define SAVE_AREA (FLASH + 0xC000)          /* the header sector; the data follows at 0x1000D000 */
#define SAVE_DATA_SIZE 49152                /* 48 KB of data after the header sector */
#define SAFE_REQ 0x5AFEB007u                /* in SCRATCH0: REBOOT-SAFE's request */
#define ESC_WAIT 3                          /* x 100 ms: Escape skips the TURNKEY word */

extern uint32_t _ram_lma, _ram_start, _ram_end, _sbss, _ebss, _sstack, _estack;
void kmain(void) __attribute__((noreturn));

/* ---- the boot loader: runs from flash ---- */
#define LOADER_TEXT __attribute__((section(".boot_text")))      /* the boot loader's code, in flash */
#define LOADER_DATA __attribute__((section(".boot_rodata")))    /* the boot loader's read-only data, in flash */
#include "loader.h"

LOADER_TEXT static void clocks(void)                /* 150 MHz from the 12 MHz crystal, as the Pico SDK */
{
    CLR(CLK_SYS_CTRL) = 1;                          /* clk_sys from clk_ref while we work */
    while (!(R(CLK_SYS_SELECTED) & 1)) ;            /* SELECTED: clk_sys on clk_ref */
    R(XOSC_STARTUP) = 282;                          /* STARTUP: ~6 ms at 12 MHz, as the SDK */
    R(XOSC_CTRL) = 0xAA0 | 0xFAB << 12;             /* FREQ_RANGE 1_15MHZ, ENABLE */
    while (!(R(XOSC_STATUS) & 1u << 31)) ;          /* STATUS.STABLE */
    R(CLK_REF_CTRL) = 2;                            /* clk_ref = xosc */
    while (!(R(CLK_REF_SELECTED) & 1u << 2)) ;      /* SELECTED: clk_ref on xosc */
    R(CLK_REF_DIV) = 1u << 16;                      /* CLK_REF_DIV = 1: the boot ROM leaves 4 */
    CLR(RESETS_RESET) = 1u << 14;                   /* PLL_SYS out of reset */
    while (!(R(RESETS_RESET_DONE) & 1u << 14)) ;    /* PLL_SYS reset done */
    R(PLL_SYS_FBDIV_INT) = 125;                     /* FBDIV: 12 MHz x 125 = 1500 MHz */
    CLR(PLL_SYS_PWR) = 1u << 0 | 1u << 5;           /* PWR: power up PD and VCOPD */
    while (!(R(PLL_SYS_CS) & 1u << 31)) ;           /* CS.LOCK */
    R(PLL_SYS_PRIM) = 5u << 16 | 2u << 12;          /* PRIM: /5 /2 = 150 MHz */
    CLR(PLL_SYS_PWR) = 1u << 3;                     /* PWR: power up POSTDIVPD */
    R(CLK_SYS_CTRL) = 0;                            /* AUXSRC = pll_sys, SRC still clk_ref */
    R(CLK_SYS_CTRL) = 1;                            /* SRC = aux */
    while (!(R(CLK_SYS_SELECTED) & 1u << 1)) ;      /* SELECTED: clk_sys on pll_sys */
    R(CLK_PERI_CTRL) = 1u << 11;                    /* clk_peri = clk_sys, ENABLE */
}
LOADER_TEXT static void console(void)
{
    uint32_t m = 1u << 6 | 1u << 9 | 1u << 26;      /* IO_BANK0, PADS_BANK0, UART0 */
    CLR(RESETS_RESET) = m;                          /* out of reset */
    while ((R(RESETS_RESET_DONE) & m) != m) ;       /* reset done */
    CLR(PADS_GPIO0) = 1u << 7;                      /* GP0 (TX): output enabled, OD clear */
    R(PADS_GPIO1) |= 1u << 6;                       /* GP1 (RX): input enable */
    R(GPIO0_CTRL) = 2;                              /* GP0 FUNCSEL uart0_tx */
    R(GPIO1_CTRL) = 2;                              /* GP1 FUNCSEL uart0_rx */
    CLR(PADS_GPIO0) = 1u << 8;                      /* GP0: isolation removed */
    CLR(PADS_GPIO1) = 1u << 8;                      /* GP1: isolation removed */
    R(UARTIBRD) = 81;                               /* 150 MHz / (16 x 115200) = 81 24/64 */
    R(UARTFBRD) = 24;                               /* 24/64 fractional part */
    R(UARTLCR_H) = 3u << 5 | 1u << 4;               /* LCR_H: 8 bits, FIFOs on */
    R(UARTIMSC) = 1u << 4 | 1u << 6;                /* IMSC: RX and RX timeout, taken once kmain enables IRQ 33 */
    R(UARTCR) = 1u << 0 | 1u << 8 | 1u << 9;        /* CR: UARTEN TXE RXE */
}
LOADER_TEXT static void say_c(int c)                /* one byte to UART0's transmit FIFO, waiting while it is full */
{
    while (R(UARTFR) & 1u << 5) ;                   /* FR.TXFF */
    R(UARTDR) = (uint8_t)c;                         /* TX FIFO */
}
LOADER_TEXT static void say(const char *m)      /* a line to UART0: the string, then \r\n */
{
    while (*m) say_c(*m++);                     /* the string */
    say_c('\r'); say_c('\n');                   /* end of line */
}
/* Safe mode, from the watchdog's registers, which keep their values through
   a watchdog reset. REASON.TIMER is set only after a watchdog timeout; any
   other reset (power, the RUN pin, the debugger, the forced reset of
   REBOOT-SAFE) clears the count. */
LOADER_TEXT static int safe_mode(void)
{
    int safe = R(WDOG_SCRATCH0) == SAFE_REQ;        /* SCRATCH0 */
    R(WDOG_SCRATCH0) = 0;                           /* clear the request */
    uint32_t n = R(WDOG_REASON) & 1 ? R(WDOG_SCRATCH1) + 1 : 0;   /* REASON.TIMER; SCRATCH1 */
    if (n >= 3) { safe = 1; n = 0; }                /* three watchdog resets in a row: safe mode */
    R(WDOG_SCRATCH1) = n;                           /* SCRATCH1: the count of watchdog resets */
    if (safe) CLR(WDOG_CTRL) = 1u << 30;            /* CTRL.ENABLE: the watchdog off */
    return safe;                                    /* 1: image_load() skips the saved image */
}
/* ESC_WAIT x 100 ms for Escape (27) on the console; other input is dropped */
LOADER_TEXT static int escape_typed(void)
{
    int esc = 0;
    R(SYST_RVR) = 15000000 - 1;                 /* RVR: 100 ms at 150 MHz */
    R(SYST_CVR) = 0;                            /* CVR */
    R(SYST_CSR) = 5;                            /* CSR: ENABLE, processor clock */
    for (int t = 0; t < ESC_WAIT; ) {           /* 100 ms x ESC_WAIT */
        if (R(SYST_CSR) & 1u << 16) t++;        /* CSR.COUNTFLAG */
        if (!(R(UARTFR) & 1u << 4) && (R(UARTDR) & 0xFF) == 27) esc = 1;   /* FR.RXFE clear */
    }
    R(SYST_CSR) = 0;                            /* CSR: disable */
    return esc;                                 /* 1 if Escape was typed */
}

/* ==== The entry point ====
   The boot ROM runs stub() from flash (see boot_vec below). It copies the
   kernel into SRAM, starts the clocks and the console, loads the saved image,
   and runs the kernel in SRAM (kmain). It never returns. */
__attribute__((section(".boot_text"), noreturn)) void stub(void)
{
    __asm volatile("msr msplim, %0" : : "r"((uint32_t)&_sstack));   /* stack limit: see fault() in hw.c */
    uint32_t *s = &_ram_lma, *d = &_ram_start;   /* the kernel's code and data, flash to SRAM */
    while (d < &_ram_end) *d++ = *s++;           /* (the linker checks that they fit) */
    for (d = &_sbss; d < &_ebss; ) *d++ = 0;     /* .bss cleared */
    clocks();                                    /* 150 MHz from the 12 MHz crystal, as the Pico SDK */
    console();                                   /* UART0: GP0 TX, GP1 RX, 115200 8N1 */
    const char *m = image_load(safe_mode());     /* the saved image into the dictionary; a message if it is refused */
    if (m) say(m);                               /* the kernel runs without the image */
    if (bootinfo.boot && escape_typed()) bootinfo.boot = 0;   /* Escape: the image is kept, its TURNKEY word is not run */
    kmain();                                     /* the kernel, in SRAM; never returns */
}

/* The boot ROM takes the initial SP (the top of the machine stack, _estack)
   and the entry point (stub) from the first two words of the image. */
__attribute__((section(".boot_vec"), used)) const void *const boot_vec[2] = { &_estack, stub };

/* IMAGE_DEF, which the boot ROM looks for in the first 4 KB of flash: start
   marker; IMAGE_TYPE item = EXE | SECURE | ARM | RP2350; LAST item, 1 word;
   link to self; end marker (pico-sdk embedded_start_block) */
__attribute__((section(".boot_block"), used)) const uint32_t boot_block[5] =
    { 0xFFFFDED3, 0x10210142, 0x000001FF, 0x00000000, 0xAB123579 };

/* ---- runs from SRAM ---- */
void irq_entry(void);                          /* hw.c: every interrupt; calls board_irq() */
void fault(void);                              /* hw.c: every fault exception */

/* 16 + 52 entries; VTOR needs 512-byte alignment, given by placing it at the
   start of SRAM (section .vtab in pico2.ld) */
#define NVEC (16 + NIRQ)
static void (*vtab[NVEC])(void) __attribute__((section(".vtab")));
/* The console's receive buffer: filled by board_irq(), emptied by con_key() */
static volatile uint8_t ring[128], head, tail;

/* The vector table in SRAM, the UART's interrupt (IRQ 33 on the RP2350)
   enabled; then kernel_init() (the dictionary, the blocks' RAM, the saved
   image, the code generator), the banner, and quit(), the outer interpreter,
   which runs the TURNKEY word if there is one, then reads and runs lines for
   ever. */
void kmain(void)
{
    for (int i = 1; i < NVEC; i++) vtab[i] = i < 16 ? fault : irq_entry;    /* 1-15: system exceptions to fault(); the IRQs to irq_entry() */
    R(VTOR) = (uint32_t)vtab;                                   /* VTOR */
    R(NVIC_ISER0 + UART_IRQ / 32 * 4) = 1u << (UART_IRQ % 32);  /* NVIC ISER */
    kernel_init();                                              /* the dictionary, the blocks' RAM, the saved image, the code generator */
    for (const char *b = FORTH_NAME; *b; b++) emit(*b);         /* the banner */
    cr();                                                       /* newline */
    quit();                                                     /* the outer interpreter, which runs the TURNKEY word if there is one, then reads and runs lines for ever */
}

/* Called by irq_entry() (hw.c) with the IRQ number; returns 0 if the IRQ is
   not the board's. UART0: received bytes into the ring; Ctrl+C (3) empties
   it and ends the running word with ?-28. */
int board_irq(unsigned n)
{
    if (n != UART_IRQ) return 0;                /* not the board's IRQ */
    while (!(R(UARTFR) & 1u << 4)) {            /* FR.RXFE clear: data waiting */
        uint8_t c = R(UARTDR);                  /* RX FIFO */
        if (c == 3) {                           /* Ctrl+C: user interrupt, typed input dropped */
            R(UARTICR) = 1u << 6;               /* ICR: receive timeout cleared */
            head = tail;                        /* the ring emptied */
            escape(-28);                        /* the running word ends with ?-28 */
        }
        if ((uint8_t)(head + 1) % sizeof ring != tail) {  /* not full */
            ring[head] = c;                     /* the next byte from the UART */
            head = (head + 1) % sizeof ring;    /* advance the head */
        }
    }
    R(UARTICR) = 1u << 6;                       /* ICR: receive timeout */
    return 1;                                   /* handled */
}

/* The next byte from the ring; sleeps (WFI) until one arrives */
int con_key(void)
{
    /* WFI with interrupts masked still wakes on a pending interrupt */
    for (;;) {
        __asm volatile("cpsid i");              /* mask interrupts */
        if (head != tail) break;                /* a byte is waiting */
        __asm volatile("wfi");                  /* sleep until an interrupt (the UART's) wakes us */
        __asm volatile("cpsie i");              /* unmask interrupts */
    }
    __asm volatile("cpsie i");              /* unmask interrupts */
    int c = ring[tail];                     /* the next byte from the ring */
    tail = (tail + 1) % sizeof ring;        /* advance the tail */
    return c;                               /* return the byte */
}

/* One byte to UART0's transmit FIFO, waiting while it is full; \n as \r\n */
void con_emit(int c)
{
    if (c == '\n') con_emit('\r');      /* \n as \r\n */
    while (R(UARTFR) & 1u << 5) ;       /* FR.TXFF */
    R(UARTDR) = (uint8_t)c;             /* TX FIFO */
}

/* SAVE and EMPTY are Forth (lib/rp2350/system/save.fth and flash.fth); the
   boot loader above reads a saved image back (board/loader.h). The SAVE
   area's address, for the kernel. */
uint32_t *board_flash_area(void) { return (uint32_t *)SAVE_AREA; }

/* REBOOT: a system reset (AIRCR SYSRESETREQ). The chip starts again from the
   boot ROM, and the boot loader runs as at power-on. */
void board_reboot(void)
{
    R(AIRCR) = 0x05FA0004;     /* AIRCR SYSRESETREQ */
    for (;;) ;                 /* wait for the reset */
}
