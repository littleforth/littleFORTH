/* regfind.c - the lookup routine of a register table in format RTB4
 * (tools/regtable.py). It is compiled on its own for ARMv6-M (Thumb-1, which
 * every Cortex-M runs) and carried in the table after the data; the kernel
 * calls it through the offset in the table's header (reg() in src/interp.c).
 * The host build links it directly. It uses nothing outside itself: no
 * globals, no library calls, no switch tables, so it runs wherever the table
 * is placed.
 *
 * Table, little-endian, byte-packed:
 *   "RTB4", u32 offset of regfind from the table's start, plus 1 (Thumb)
 *   instances:  u8 len, name, u16 where its type starts, u32 base; then 0
 *   each type:  u8 len, type name; then its members; then 0
 *   a plain member:    u8 len (< 128), name, u24 offset
 *   a pattern member:  u8 len + 128, template, u24 offset of the first;
 *                      then for each # in the template: u8 first, u8 count,
 *                      u16 stride
 *   then this routine.
 * In a template each # stands for a decimal index without leading zeros,
 * first <= index < first + count, and adds (index - first) x stride to the
 * offset: GPIO#_CTRL, 0 48 8 gives GPIO5_CTRL at 0x004 + 5 x 8.
 *
 * regfind(t, s, n, v, w): s, n is a token, INSTANCE or INSTANCE.MEMBER.
 * Returns 0: not in the table. 1: *v is its address. 2 + k: INSTANCE.WORD
 * where WORD is no register: *v is the instance's base, and w holds the
 * k-character name TYPE.WORD of the library word to be run (k < 32).
 */
#include <stdint.h>

static uint32_t ld(const uint8_t *p, int k)
{
    uint32_t v = 0;
    while (k--) v = v << 8 | p[k];
    return v;
}
static int up(int c) { return c >= 'a' && c <= 'z' ? c - 32 : c; }
static int digit(int c) { return c >= '0' && c <= '9'; }
static int same(const uint8_t *a, const char *s, int n)
{
    while (n--) if (up(*a++) != up(*s++)) return 0;
    return 1;
}
/* template tp (tl characters) against s, n; ix: first, count, stride for
   each #; *off: the first offset in, the register's offset out */
static int pattern(const uint8_t *tp, int tl, const char *s, int n, const uint8_t *ix, uint32_t *off)
{
    int j = 0;
    uint32_t o = *off;
    for (int i = 0; i < tl; i++) {
        if (tp[i] == '#') {
            uint32_t x = 0;
            int d = 0;
            while (j < n && digit(s[j])) { x = x * 10 + (s[j++] - '0'); d++; }
            if (d == 0 || d > 3 || (d > 1 && s[j - d] == '0')) return 0;   /* no digits, too many, or a leading 0 */
            if (x < ix[0] || x >= (uint32_t)ix[0] + ix[1]) return 0;
            o += (x - ix[0]) * ld(ix + 2, 2);
            ix += 4;
        } else if (j >= n || up(s[j++]) != up(tp[i])) return 0;
    }
    if (j != n) return 0;
    *off = o;
    return 1;
}
int regfind(const uint8_t *t, const char *s, int n, uint32_t *v, char *w)
{
    int d = 0, l, k;
    const uint8_t *p, *q, *ty;
    while (d < n && s[d] != '.') d++;
    for (p = t + 8; ; p += 7 + l) {            /* the instances */
        if (!(l = *p)) return 0;
        if (l == d && same(p + 1, s, d)) break;
    }
    q = p + 1 + l;
    *v = ld(q + 2, 4);                         /* the instance's base */
    if (d == n) return 1;
    ty = t + ld(q, 2);                         /* its type: name, then members */
    for (p = ty + 1 + *ty; *p; ) {
        l = *p & 0x7F;
        q = p + 1 + l;
        uint32_t off = ld(q, 3);
        if (*p & 0x80) {
            int h = 0;
            for (k = 0; k < l; k++) h += p[1 + k] == '#';
            if (pattern(p + 1, l, s + d + 1, n - d - 1, q + 3, &off)) { *v += off; return 1; }
            p = q + 3 + 4 * h;
        } else {
            if (l == n - d - 1 && same(p + 1, s + d + 1, l)) { *v += off; return 1; }
            p = q + 3;
        }
    }
    /* a library word: GPIOA.BASE finds GPIO.BASE (the type's name) */
    k = *ty + n - d;
    if (k > 31) return 0;
    for (l = 0; l < k; l++) w[l] = l < *ty ? ty[1 + l] : s[d + l - *ty];
    return 2 + k;
}
