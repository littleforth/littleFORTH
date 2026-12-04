'use strict';
// The debugger on QEMU's Cortex-M33 (mps2-an521, the M33 test board): a breakpoint in a word, steps,
// the stack beside the running line, and stepping back through recorded stops.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
const os = require('os');
const net = require('net');
const { spawn, execFileSync } = require('child_process');
const S = require('./vscode-stub');
const vscode = require('vscode');

const ELF = path.resolve(__dirname, '..', '..', 'build', 'an505.elf');
let qemu = true;
try { execFileSync('qemu-system-arm', ['--version']); } catch { qemu = false; }
const skip = (!qemu || !fs.existsSync(ELF)) && 'needs qemu-system-arm and build/an505.elf';
const freeport = () => new Promise(res => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
// something already answering on a port (an OpenOCD left running for a board)
const listening = port => new Promise(res => { const c = net.connect(port, '127.0.0.1', () => { c.destroy(); res(true); }); c.once('error', () => res(false)); c.setTimeout(500, () => { c.destroy(); res(false); }); });
const until = async (f, ms = 15000) => { const end = Date.now() + ms; while (!f()) { if (Date.now() > end) throw new Error('timed out: ' + f); await new Promise(r => setTimeout(r, 20)); } };

// A memoryReference in an answer makes VS Code offer its own hex editor: the
// Memory view is the place for memory (Show in Memory)
test('no memory references in the debugger\'s answers', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'dap.js'), 'utf8');
  assert.strictEqual(src.match(/memoryReference:/g), null);
});

// the library blocks, as the block chain gate loads them (tools/gates/40-an505.sh)
const BLOCKS = [['rp2350-asm-m33.bin', '0x10007000'], ['rp2350-drivers-m33.bin', '0x10019000']]
  .filter(([f]) => fs.existsSync(path.join(path.dirname(ELF), f)));

test('the profiler puts a block word\'s time down to it: ranges from the xts, capped at 512 B', () => {
  const P = require('../src/profiler');
  const r = P.blockRanges(new Map([['B', 0x10019101], ['A', 0x10019000], ['C', 0x10019400]]));
  assert.deepStrictEqual(r.map(x => [x.name, x.lo.toString(16), x.hi.toString(16), x.firmware]),
    [['A', '10019000', '10019100', true], ['B', '10019100', '10019300', true], ['C', '10019400', '10019600', true]]);
  const t = P.tally([0x10019010, 0x10019010, 0x20004000], [...r, { lo: 0x20004000, hi: 0x20004010, name: 'A' }], [], 0);
  assert.deepStrictEqual(t.words.map(w => [w.name, w.n, w.firmware]), [['A', 2, true], ['A', 1, false]]);
});

test('break, step, stack beside the line, step back', { skip, timeout: 90000 }, async tc => {
  const sp = await freeport(), gp = await freeport();
  const q = spawn('qemu-system-arm', ['-M', 'mps2-an521', '-nographic', '-monitor', 'none',
    '-device', `loader,file=${path.join(path.dirname(ELF), 'rp2350.tbl')},addr=0x10003000`,   // as tools/targets/qemu33.py
    ...BLOCKS.flatMap(([f, a]) => ['-device', `loader,file=${path.join(path.dirname(ELF), f)},addr=${a}`]),
    '-serial', `tcp:127.0.0.1:${sp},server=on,wait=on`, '-gdb', `tcp:127.0.0.1:${gp}`, '-kernel', ELF], { stdio: 'ignore' });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fnext-'));
  fs.writeFileSync(path.join(dir, 'forth.json'), JSON.stringify({ board: 'Pico 2', port: `tcp:127.0.0.1:${sp}`, gdb: `127.0.0.1:${gp}` }));
  const file = path.join(dir, 'sq.fth');
  fs.writeFileSync(file, ': SQ ( n -- n*n )\n   DUP\n   * ;\n: T ( -- )\n   3 SQ . ;\n');
  S.vscode.workspace.workspaceFolders = [{ uri: { fsPath: dir } }];
  const decos = [];
  vscode.window.showTextDocument = async doc => ({ document: doc, setDecorations: (t, d) => decos.push(...d), revealRange() {} });
  vscode.window.visibleTextEditors = [];
  const ext = require('../src/extension');
  ext.activate({ subscriptions: [], extensionPath: path.join(__dirname, '..') });
  const C = S.commands;
  try {
    assert.ok(await C['forth.connect']());
    await C['forth.sendFile']({ fsPath: file });
    const cfg = await S.debugReg.config.resolveDebugConfiguration(undefined, {});
    const ad = S.debugReg.factory.createDebugAdapterDescriptor().implementation;
    let seq = 1;
    const waiting = new Map(), events = [];
    ad.onDidSendMessage(m => { if (m.type === 'response') waiting.get(m.request_seq)(m); else events.push(m); });
    const req = async (command, args = {}) => {
      const s = seq++; const p = new Promise(r => waiting.set(s, r));
      ad.handleMessage({ type: 'request', seq: s, command, arguments: args });
      const r = await p; if (!r.success) throw new Error(r.message); return r.body;
    };
    const stops = () => events.filter(e => e.event === 'stopped').length;
    const caps = await req('initialize');
    assert.ok(caps.supportsStepBack);
    await req('attach', cfg);
    await req('setBreakpoints', { source: { path: file }, breakpoints: [{ line: 2 }] });
    await req('configurationDone');
    await C['forth.console']();
    for (const k of 'T\r') S.term.pty.handleInput(k);
    await until(() => stops() === 1);
    const where = async () => (await req('stackTrace', { threadId: 1 })).stackFrames[0];
    assert.strictEqual((await where()).line, 2);
    // the running line shows the stack beside it
    await until(() => decos.some(d => /▶ SQ.*\( 3 \)/.test(d.renderOptions.after.contentText)));
    await req('setBreakpoints', { source: { path: file }, breakpoints: [] });
    await req('next', { threadId: 1 });
    await until(() => stops() === 2);
    assert.strictEqual((await where()).line, 3);
    await until(() => decos.some(d => /\( 3 3 \)/.test(d.renderOptions.after.contentText)));
    // back: line 2 again, its stack as it was, marked as a recorded stop
    await req('stepBack', { threadId: 1 });
    await until(() => stops() === 3);
    assert.strictEqual((await where()).line, 2);
    assert.match(events.filter(e => e.event === 'stopped').pop().body.description, /recorded stop 1 of 2/);
    await until(() => decos.some(d => /\( 3 \)\s+⟲ 1\/2/.test(d.renderOptions.after.contentText)));
    // forward replays the record, then the CPU runs on
    await req('next', { threadId: 1 });
    assert.strictEqual((await where()).line, 3);
    await req('continue', { threadId: 1 });
    await until(() => /(^|[^0-9])9 ok/.test(S.term.out.replace(/\[[0-9;]*m/g, '')));
    // a line that calls a word in the firmware (bl call_blk, then a halfword):
    // Step Over goes to the next line; Step Into a word with no source does the same.
    // The breakpoint, on a line inside the word, stays set: hit on each run
    if (BLOCKS.length === 2) {
      const f2 = path.join(dir, 'mx.fth');
      fs.writeFileSync(f2, ': MX2 ( -- n )\n    5 TRNG.MIX\n    1+ ;\n');
      await C['forth.sendFile']({ fsPath: f2 });
      await req('setBreakpoints', { source: { path: f2 }, breakpoints: [{ line: 2 }] });
      for (const step of ['stepIn', 'next']) {
        const k = stops() + 1;
        for (const c of 'MX2 .\r') S.term.pty.handleInput(c);
        try { await until(() => stops() === k); } catch (e) { throw new Error(`${step}: no stop; events ${JSON.stringify(events.slice(-4).map(x => [x.event, x.body && x.body.reason]))}; out ${JSON.stringify(S.term.out.slice(-200))}`); }
        assert.deepStrictEqual([(await where()).line, (await where()).source.path], [2, f2]);
        assert.strictEqual(events.filter(e => e.event === 'stopped').pop().body.reason, 'breakpoint');
        await req('next', { threadId: 1 });                 // a step is a word: from 5 to TRNG.MIX
        await until(() => stops() === k + 1);
        assert.match((await where()).name, /^MX2\+/);
        assert.strictEqual((await where()).column, 7);
        await req(step, { threadId: 1 });
        await until(() => stops() === k + 2);
        const w = await where();
        assert.deepStrictEqual([w.line, w.source && w.source.path], [3, f2], `${step}: ${JSON.stringify(w)}`);
        const o = S.term.out.length;
        await req('continue', { threadId: 1 });
        await until(() => /ok/.test(S.term.out.slice(o)));
      }
      await req('setBreakpoints', { source: { path: f2 }, breakpoints: [] });
    }
    await req('disconnect');
    // profile: a word that spins; the samples land in it. The profiler asks OpenOCD
    // (port 6666) first: one running for a board would be sampled instead of QEMU
    if (await listening(6666)) { tc.diagnostic('profile part skipped: an OpenOCD is running (port 6666); stop debugging the board and run again'); return; }
    fs.writeFileSync(file, ': SPIN ( n -- ) 0 DO 100 0 DO I DROP LOOP LOOP ;\n: WORK ( -- ) 30000 SPIN ;\n');
    await C['forth.sendFile']({ fsPath: file });
    const t = await C['forth.profile']('WORK');
    assert.ok(t && t.total > 10, JSON.stringify(t && t.total));
    assert.strictEqual(t.words[0].name, 'SPIN', JSON.stringify(t.words.slice(0, 3)));
    assert.ok([...t.lines.keys()].some(k => k.endsWith('|1')));
    const rep = S.panels.find(p => p.id === 'forth.profile').webview.html;
    assert.match(rep, /Profile of <code>WORK<\/code>/);
    // a word in the drivers block, run in place in flash: named, marked as in the firmware
    if (BLOCKS.length === 2) {
      fs.writeFileSync(file, ': MIXES ( -- ) 3000000 0 DO I TRNG.MIX DROP LOOP ;\n');
      await C['forth.sendFile']({ fsPath: file });
      const b = await C['forth.profile']('MIXES');
      const mix = b.words.find(w => w.name === 'TRNG.MIX');
      assert.ok(mix && mix.firmware && mix.n > 0, JSON.stringify({ total: b.total, idle: b.idle, words: b.words.slice(0, 4), out: S.term.out.slice(-300) }));
      assert.match(S.panels.find(p => p.id === 'forth.profile').webview.html, /TRNG\.MIX<\/a> <span class="meta">in the firmware/);
      // Inspect (the Overview's tab): a call into the block is named; the block word's own code is read and decoded
      const ov = () => S.panels.find(p => p.id === 'forth.overview');
      const said = async name => {
        await C['forth.inspect'](name);
        const n = ov().posts.length;
        ov().click({ inspect: name });                // what the webview's Inspect tab sends
        await until(() => ov() && ov().posts.slice(n).some(m => m.inspect && m.inspect.name === name));
        return ov().posts.slice(n).filter(m => m.inspect).pop().inspect;
      };
      const mx = await said('MIXES');
      assert.ok(mx.calls.includes('TRNG.MIX'), JSON.stringify(mx.calls));
      assert.ok(mx.rows.some(r => /call_blk/.test(r.ins) && r.forth === 'TRNG.MIX'), JSON.stringify(mx.rows.map(r => [r.ins, r.forth])));
      const tm = await said('TRNG.MIX');
      assert.ok(tm.firmware && /^1001/.test(tm.lo) && tm.rows.some(r => /^(mul|eor)/.test(r.ins)), JSON.stringify({ lo: tm.lo, why: tm.why, rows: tm.rows.slice(0, 6).map(r => r.ins) }));
    } else tc.diagnostic('block part skipped: build the m33 blocks (make check-kernel)');
  } finally {
    await C['forth.disconnect']();
    q.kill();
  }
});
