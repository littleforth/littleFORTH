'use strict';
// The assembler in three parts (src/asmdoc.js): every word in asm.fth is described once.
const test = require('node:test');
const assert = require('node:assert');
const A = require('../src/asmdoc');
const D = require('../data/rp2350.drivers.json');

test('every assembler word is in exactly one part', () => {
  const words = D.find(f => f.file === 'asm.fth').words.map(w => w[0]);
  for (const w of words) assert.ok(A.lookup(w), 'not described: ' + w);
  const parts = new Set(words.map(w => A.lookup(w).part));
  assert.deepStrictEqual([...parts].sort(), ['instruction', 'internal', 'operation']);
});

test('add, is the ADD instruction; IF, an operation; addsub an internal', () => {
  assert.strictEqual(A.lookup('add,').part, 'instruction');
  assert.strictEqual(A.lookup('ADD,').mn, 'ADD');
  assert.strictEqual(A.lookup('IF,').part, 'operation');
  assert.strictEqual(A.lookup('addsub').part, 'internal');
});
