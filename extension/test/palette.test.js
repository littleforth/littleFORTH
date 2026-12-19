'use strict';
// Consistency, enforced: (1) no view names a colour, only a meaning; (2) the meanings in
// src/colours.js (the sidebar) and media/palette.css (the panels) agree; (3) the sidebar's
// Words view and the Overview's Words tab have the same groups, order, counts and colours.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const S = require('./vscode-stub');
const V = require('../src/views');
const WG = require('../src/wordgroups');
const C = require('../src/colours');
const model = require('../src/model');

const ROOT = path.join(__dirname, '..');
const COL = '(amber|green|red|grey|blue|teal|violet|pink|orange)';
const css = fs.readFileSync(path.join(ROOT, 'media', 'palette.css'), 'utf8');

test('palette: no view names a colour, only a meaning', () => {
  const bad = [];
  for (const dir of ['src', 'media']) for (const f of fs.readdirSync(path.join(ROOT, dir))) {
    if (!/\.(js|css|html)$/.test(f) || f === 'palette.css' || f === 'colours.js') continue;
    const lines = fs.readFileSync(path.join(ROOT, dir, f), 'utf8').split('\n');
    lines.forEach((l, i) => {
      if (new RegExp(`littleforth\\.${COL}\\b`).test(l)) bad.push(`${dir}/${f}:${i + 1}: littleforth.<colour>: use src/colours.js`);
      if (new RegExp(`--lf-${COL}`).test(l)) bad.push(`${dir}/${f}:${i + 1}: --lf-<colour>: use a --m- meaning (media/palette.css)`);
    });
  }
  assert.deepStrictEqual(bad, []);
});

// --m-name: var(--lf-colour) in palette.css
const cssMeaning = n => { const m = new RegExp(`--m-${n}:\\s*var\\(--lf-${COL}\\)`).exec(css); return m && m[1]; };

test('palette: the sidebar\'s meanings are the panels\' (src/colours.js = media/palette.css)', () => {
  for (const n of ['kernel', 'block', 'yours']) assert.strictEqual(C[n], `littleforth.${cssMeaning(n)}`, `meaning ${n}`);
  // the profiler's editor shading is --m-heat-hi's dark value
  const hi = cssMeaning('heat-hi'), hex = new RegExp(`--lf-${hi}:\\s*#([0-9A-F]{6})`, 'i').exec(css)[1];
  assert.strictEqual(C.HEAT_RGB, [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16)).join(', '));
});

test('palette: the sidebar\'s Words view and the Overview\'s Words tab agree', () => {
  const ix = new model.Index(require('../data/builtins.json'), require('../data/rp2350.json'));
  ix.chip = 'rp2350';
  const forth = { connected: true, words: ['POT', 'LED'], blockWords: [], board: 'Pico 2', on() {} };
  const side = new V.WordsTree(S.vscode, forth, () => ix).getChildren();
  const over = WG.flat(ix, forth);
  assert.deepStrictEqual(side.map(t => t.label), over.map(g => `${g.label} (${g.count})`), 'the same groups, order and counts');
  side.forEach((t, i) => {
    assert.ok(C[over[i].meaning] && cssMeaning(over[i].meaning), `group ${over[i].label}: meaning ${over[i].meaning} in both colours.js and palette.css`);
    assert.strictEqual(t.iconPath.color.id, C[over[i].meaning], `group ${over[i].label}: the sidebar's colour is its meaning's`);
  });
  // each group's count is what the Overview lists
  for (const g of over) if (g.key !== 'drivers' && g.key !== 'periphs') assert.strictEqual(g.parts.reduce((n, p) => n + p.words.length, 0), g.count, g.label);
});

test('palette: the Map colours every flash block as a flash block (teal), as the Words view', () => {
  const M = require('../src/memory');
  const regs = require('../data/memmap/pico2.json').regions.map(r => r[2]).filter(n => /^flash: /i.test(n) && /block|register table/.test(n));
  assert.ok(regs.length >= 4, 'the four flash blocks are in the map');
  for (const n of regs) assert.strictEqual(M.kindOf(n), 'tab', n);
});
