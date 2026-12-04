'use strict';
// probe.js: reads through OpenOCD's Tcl port, against a stand-in that answers as OpenOCD does.
const test = require('node:test');
const assert = require('node:assert');
const net = require('net');
const P = require('../src/probe');

// A stand-in Tcl port: each read_memory of an address answers mem(addr), the
// sample loop runs n times; a command ends with 0x1A, as does the answer.
function standIn(mem) {
  const seen = [];
  const srv = net.createServer(s => {
    let buf = '';
    s.on('data', d => {
      buf += d.toString('latin1');
      let i;
      while ((i = buf.indexOf('\x1a')) >= 0) {
        const c = buf.slice(0, i); buf = buf.slice(i + 1); seen.push(c);
        const reads = [...c.matchAll(/read_memory (0x[0-9a-f]+) 32 1/g)].map(m => parseInt(m[1], 16));
        const loop = /\$i < (\d+)/.exec(c);
        const out = [];
        for (let k = 0; k < (loop ? Number(loop[1]) : 1); k++) for (const a of reads) out.push('0x' + (mem(a, k) >>> 0).toString(16));
        s.write((reads.length ? out.join(' ') : 'invalid command name') + '\x1a');
      }
    });
  });
  return new Promise(res => srv.listen(0, '127.0.0.1', () => res({ port: srv.address().port, seen, close: () => srv.close() })));
}

test('readCells: one read_memory per address, the answers in order', async () => {
  const sv = await standIn(a => a + 1);
  const t = await P.tcl('127.0.0.1', sv.port), r = P.reader(t);
  assert.deepStrictEqual(await r.readCells([0xD0000004, 0xD0000010]), [0xD0000005, 0xD0000011]);
  assert.match(sv.seen[0], /read_memory 0xd0000004 32 1.*read_memory 0xd0000010 32 1/);
  r.close(); sv.close();
});

test('samples: n samples of the cells, each with TIMER0 TIMERAWL, in one command', async () => {
  const sv = await standIn((a, k) => a === P.TIMERAWL ? 1000 + 7 * k : a === 0xD0000004 ? k : 0x55);
  const t = await P.tcl('127.0.0.1', sv.port), r = P.reader(t);
  const s = await r.samples([0xD0000004, 0xD0000010, 0xD0000030], 50);
  assert.strictEqual(sv.seen.length, 1);
  assert.strictEqual(s.length, 50);
  assert.deepStrictEqual(s[3], { us: 1021, v: [3, 0x55, 0x55] });
  r.close(); sv.close();
});

test('an answer that is not numbers is an error, not zeros', async () => {
  const r = P.reader({ cmd: async () => 'Error: Failed to read memory at 0x00000004', close() {} });
  await assert.rejects(() => r.readCells([4]), /probe read failed/);
  await assert.rejects(() => r.samples([4], 2), /probe read failed/);
});
