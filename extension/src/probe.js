// probe.js - the board's memory read through the Debug Probe while the program
// runs: OpenOCD's Tcl port (6666), as profiler.js does. No Forth is involved, so
// a word running on the board does not stop the reading, and nothing is halted.
// The Pins tab uses it; one OpenOCD is shared: if one runs (a debug session, the
// profiler), it is used; otherwise one is started here and stopped by release().
'use strict';
const net = require('net');
const { findOpenocd, openocdArgs } = require('./openocd');

const TIMERAWL = 0x400B0028;      // TIMER0's microsecond count, low word: no side effects (RP2350 datasheet, Table 1349)
const hex = a => '0x' + (a >>> 0).toString(16);

// A connection to OpenOCD's Tcl port: cmd(text) -> its answer (a command and its answer end with 0x1A)
function tcl(host = '127.0.0.1', port = 6666) {
  return new Promise((res, rej) => {
    const s = net.connect(port, host, () => {
      s.setTimeout(0);
      let buf = '', wait = null, fail = null, closed = false;
      s.on('data', d => { buf += d.toString('latin1'); if (wait && buf.includes('\x1a')) wait(); });
      s.on('close', () => { closed = true; if (fail) fail(new Error('OpenOCD closed the connection')); });
      s.on('error', () => {});                   // 'close' follows
      let chain = Promise.resolve();
      const cmd = c => (chain = chain.catch(() => {}).then(async () => {
        if (closed) throw new Error('OpenOCD closed the connection');
        buf = '';
        s.write(c + '\x1a');
        await new Promise((r, j) => { wait = r; fail = j; if (buf.includes('\x1a')) r(); });
        wait = fail = null;
        return buf.slice(0, buf.indexOf('\x1a'));
      }));
      res({ cmd, close: () => s.destroy() });
    });
    s.once('error', rej);
    s.setTimeout(2000, () => { s.destroy(); rej(new Error('no answer')); });
  });
}

const words = (text, n) => {
  const v = text.trim().split(/\s+/).map(x => parseInt(x, 16) >>> 0);
  if (v.length !== n || v.some(Number.isNaN)) throw new Error(`probe read failed: ${text.trim().slice(0, 120)}`);
  return v;
};

// The reads, on a Tcl connection t
function reader(t) {
  return {
    // cells at these addresses, read once each
    async readCells(addrs) {
      if (!addrs.length) return [];
      return words(await t.cmd(`return [list ${addrs.map(a => `[read_memory ${hex(a)} 32 1]`).join(' ')}]`), addrs.length);
    },
    // n samples, each: the cells, then TIMER0's microseconds: [{us, v: [..]}]
    async samples(addrs, n) {
      const one = [...addrs, TIMERAWL].map(a => `[read_memory ${hex(a)} 32 1]`).join(' ');
      const r = words(await t.cmd(`set r {}; for {set i 0} {$i < ${n}} {incr i} {lappend r ${one}}; return $r`), n * (addrs.length + 1));
      const out = [], k = addrs.length + 1;
      for (let i = 0; i < n; i++) out.push({ us: r[i * k + addrs.length], v: r.slice(i * k, i * k + addrs.length) });
      return out;
    },
    // a Tcl script of OpenOCD's (read_memory, write_memory, loops): its answer as numbers
    async run(script, n) { return words(await t.cmd(script), n); },
    probe: true,
    close: () => t.close(),
  };
}

let server = null, conn = null, opening = null;

// The shared connection, opening (and if need be starting) OpenOCD: null if
// there is no probe to use (no OpenOCD, no board file for it).
async function open(board) {
  if (conn) return conn;
  if (opening) return opening;
  opening = (async () => {
    let t = null;
    try { t = await tcl(); } catch { /* none running */ }
    if (!t) {
      const found = findOpenocd();
      const args = found && openocdArgs(board, found);
      if (!args) return null;
      server = await require('./debug').startServer(args);
      t = await tcl();
    }
    conn = reader(t);
    return conn;
  })().finally(() => { opening = null; });
  return opening;
}

// Let go of the probe: the connection, and the OpenOCD started here, unless a
// debug session is using it (then it goes when the session ends: keep(false)).
let keep = false;
function release() {
  if (conn) { conn.close(); conn = null; }
  if (server && !keep) { server.kill(); server = null; }
}
function setKeep(k) { keep = k; if (!k && !conn && server) { server.kill(); server = null; } }
const started = () => !!server;

module.exports = { tcl, reader, open, release, setKeep, started, TIMERAWL };
