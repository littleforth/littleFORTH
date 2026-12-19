// wordgroups.js - the Words view's groups, for the sidebar (views.js WordsTree) and the
// Overview's Words tab (media/overview.js). Both are made here, so the two cannot differ:
// the same groups, in the same order, with the same counts and meanings (colours:
// src/colours.js, media/palette.css). test/palette.test.js checks it.
'use strict';
const BUILTINS = require('../data/builtins.json');
const BOARDS = require('../boards');
const ASM = require('./asmdoc');

// the firmware files' words (data/<chip>.drivers.json, made by tools/firmware.js)
const DRIVERS = {};
function driversOf(chip) {
  if (!chip) return [];
  if (!(chip in DRIVERS)) { try { DRIVERS[chip] = require(`../data/${chip}.drivers.json`); } catch { DRIVERS[chip] = []; } }
  return DRIVERS[chip];
}

// the system block by purpose: its words, the flash and boot ROM words, the kernel's
// addresses (kernel.fth), and the internals, shown and labelled
const SYS_WORDS = ['SAVE', 'EMPTY', 'TURNKEY', 'MARKER', '.S', 'UNUSED', 'REBOOT-SAFE', 'REBOOT-BOOTSEL'];
const SYS_FLASH = ['FLASH-ERASE', 'FLASH-WRITE', 'FLASH-PAGE', 'CALL', 'ROM', 'CRC32'];
const SYS_PARTS = [['Words', 'save, empty, restart', 'symbol-method'], ['Flash and boot ROM', 'erase, program, ROM calls', 'symbol-method'],
  ['Kernel addresses', 'kernel.fth', 'symbol-constant'], ['Internals', 'used by the words above', 'gear']];
function systemParts(files) {
  const all = files.flatMap(f => f.words.map(([n, st, note]) => ({ name: n, stack: st, note: `${f.file}${note ? ': ' + note : ''}` , file: f.file })));
  const part = w => SYS_WORDS.includes(w.name) ? 0 : SYS_FLASH.includes(w.name) ? 1 : w.file === 'kernel.fth' ? 2 : 3;
  return SYS_PARTS.map(([label, desc, icon], i) => ({ label, desc, icon, words: all.filter(w => part(w) === i) })).filter(p => p.words.length);
}

// the builtins in the board's kernel, by word set: [{label, words: [{name, stack, note}]}]
function builtinParts(board) {
  const g = {};
  for (const [k, v] of Object.entries(BUILTINS)) if (BOARDS.inKernel(k, board, BUILTINS)) (g[v[2]] = g[v[2]] || []).push({ name: k, stack: v[0], note: v[1] });
  return Object.entries(g).map(([label, words]) => ({ label, words }));
}

// The top-level groups: [{key, label, count, meaning, addr, data}]. key: what the group
// holds; meaning: its colour (src/colours.js, --m-<meaning> in media/palette.css), by the
// palette's Memory rule as on the Map: yours amber, the flash blocks teal, the kernel blue.
function top(ix, forth) {
  const g = [];
  if (forth.connected) g.push({ key: 'board', label: 'Target dictionary', count: forth.words.length, meaning: 'yours' });
  // one group per firmware block, in flash order, from the block lists; a file sent from
  // lib/ goes with the drivers
  const drv = driversOf(ix.chip), inBlk = k => drv.filter(f => f.block === k);
  const nw = fs => fs.reduce((n, f) => n + f.words.length, 0);
  const asm = inBlk('asm'), files = drv.filter(f => f.block === 'drivers' || f.where === 'lib'), sys = inBlk('system');
  if (asm.length) g.push({ key: 'asm', label: 'Assembler', count: nw(asm), meaning: 'block', addr: '0x1000_7000', data: asm });
  if (files.length) g.push({ key: 'drivers', label: 'Drivers', count: files.length, meaning: 'block', addr: '0x1001_9000', data: files });
  if (sys.length) g.push({ key: 'system', label: 'System', count: nw(sys), meaning: 'block', addr: '0x1001_F000', data: sys });
  const np = Object.keys(ix.periphs).length;
  if (np) g.push({ key: 'periphs', label: 'Registers', count: np, meaning: 'block' });
  g.push({ key: 'builtins', label: 'Built in', count: builtinParts(forth.board).reduce((n, p) => n + p.words.length, 0), meaning: 'kernel' });
  return g;
}

// The same groups for the Overview, each with its words in parts:
// [{key, label, count, meaning, addr, parts: [{label, desc, words: [{name, stack, note}]}]}]
function flat(ix, forth) {
  const stackOf = n => { const d = ix.word(n); return d ? d.stack || '' : ''; };
  const noteOf = n => { const d = ix.word(n); return d ? d.note || '' : ''; };
  return top(ix, forth).map(g => {
    const o = { key: g.key, label: g.label, count: g.count, meaning: g.meaning, addr: g.addr || '' };
    if (g.key === 'board') o.parts = [{ label: '', words: forth.words.map(n => ({ name: n, stack: stackOf(n), note: noteOf(n) })) }];
    else if (g.key === 'asm') {
      const ws = g.data.flatMap(f => f.words.map(([n, st, note]) => ({ name: n, stack: st, note })));
      const of = p => ws.filter(w => (ASM.byWord.get(w.name) || {}).part === p);
      o.parts = [['Instruction set', 'Thumb-2', 'instruction'], ['Assembler operations', 'structure, registers, conditions', 'operation'], ['Internals', 'encoders and state', 'internal']]
        .map(([label, desc, p]) => ({ label, desc, words: of(p) })).filter(p => p.words.length);
    } else if (g.key === 'drivers') o.parts = g.data.map(f => ({ label: f.file, desc: f.where === 'lib' ? 'sent from lib/' : '', words: f.words.map(([n, st, note]) => ({ name: n, stack: st, note })) }));
    else if (g.key === 'system') o.parts = systemParts(g.data).map(p => ({ label: p.label, desc: p.desc, words: p.words.map(w => ({ name: w.name, stack: w.stack, note: w.note })) }));
    else if (g.key === 'periphs') o.parts = Object.values(ix.periphs).sort((a, b) => a.name.localeCompare(b.name))
      .map(p => ({ label: p.name, desc: `${p.regs.size} registers`, words: [...p.regs.values()].map(r => ({ name: `${p.name}.${r.name}`, stack: '$' + (r.addr >>> 0).toString(16).toUpperCase(), note: r.desc || '' })) }));
    else if (g.key === 'builtins') o.parts = builtinParts(forth.board);
    return o;
  });
}

module.exports = { top, flat, systemParts, builtinParts, driversOf, SYS_WORDS, SYS_FLASH };
