// firmware.js - copy the firmware images into the extension before packaging, so
// Flash works without the repository. The register data in data/ is generated from
// the same lib/ files as the images' tables (tools/vscode_data.py).
'use strict';
const fs = require('fs');
const path = require('path');
const build = path.join(__dirname, '..', '..', 'build');
const out = path.join(__dirname, '..', 'firmware');
fs.mkdirSync(out, { recursive: true });
for (const f of require('../boards').real.flatMap(b => b.firmware || [])) {   // each board's files (boards/)
  const src = path.join(build, f);
  if (!fs.existsSync(src)) { console.error(`${src} missing: run make in the repository first`); process.exit(1); }
  fs.copyFileSync(src, path.join(out, f));
  console.log(`firmware/${f}: ${fs.statSync(src).size} B`);
}
// the Forth files each board keeps in RAM (its ramLib, paths under lib/), to lib/ in the
// extension: found after the project's own folders (extension.js roots)
const lib = path.join(__dirname, '..', '..', 'lib'), libOut = path.join(__dirname, '..', 'lib');
fs.rmSync(libOut, { recursive: true, force: true });
for (const f of require('../boards').real.flatMap(b => b.ramLib || [])) {
  const src = path.join(lib, f), dst = path.join(libOut, f);
  if (!fs.existsSync(src)) { console.error(`${src} missing`); process.exit(1); }
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
  console.log(`lib/${f}: ${fs.statSync(src).size} B`);
}
// the examples, for the Examples view (src/examples.js): the numbered files and notebooks
const exIn = path.join(__dirname, '..', '..', 'examples'), exOut = path.join(__dirname, '..', 'examples');
fs.rmSync(exOut, { recursive: true, force: true });
for (const dir of ['rp2350', 'rp2350/notebooks']) {
  const from = path.join(exIn, dir);
  if (!fs.existsSync(from)) continue;
  for (const f of fs.readdirSync(from).filter(n => /^\d\d-.*\.(fth|fthnb)$/.test(n))) {
    fs.mkdirSync(path.join(exOut, dir), { recursive: true });
    fs.copyFileSync(path.join(from, f), path.join(exOut, dir, f));
  }
}
console.log(`examples/: ${fs.readdirSync(path.join(exOut, 'rp2350')).length} entries`);
// the documents, for the Documents view (src/docs.js), with their pictures and the two
// READMEs they link to (../lib/rp2350/drivers/README.md, ../examples/rp2350/README.md)
const repo = path.join(__dirname, '..', '..'), docOut = path.join(__dirname, '..', 'docs');
fs.rmSync(docOut, { recursive: true, force: true });
fs.mkdirSync(path.join(docOut, 'img'), { recursive: true });
for (const f of fs.readdirSync(path.join(repo, 'docs')).filter(n => n.endsWith('.md'))) fs.copyFileSync(path.join(repo, 'docs', f), path.join(docOut, f));
for (const f of fs.readdirSync(path.join(repo, 'docs', 'img'))) fs.copyFileSync(path.join(repo, 'docs', 'img', f), path.join(docOut, 'img', f));
for (const f of ['lib/rp2350/drivers/README.md', 'examples/rp2350/README.md']) {
  const src = path.join(repo, f), dst = path.join(__dirname, '..', f);
  if (!fs.existsSync(src)) continue;
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
}
console.log(`docs/: ${fs.readdirSync(docOut).length} entries`);
// the RP2350 datasheet and pdf.js, for the Datasheet panel (src/datasheet.js)
require('child_process').execFileSync(process.execPath, [path.join(__dirname, 'datasheet.js')], { stdio: 'inherit' });
// the firmware files' words, for the Words view's block groups (src/views.js):
// data/<chip>.drivers.json [{file, dir ('drivers', 'thumb2'), where: 'firmware'|'lib',
// block: 'asm'|'drivers'|'system'|'' , words: [[name, stack, note]]}].
// A file's block is read from lib/<chip>/<block>.list, the lists tools/blockbuild.py
// compiles (docs/kernel.md, "Which block a file is in"). RP2350 only (the public release's chip).
const model = require('../src/model');
const BLOCKS = ['asm', 'drivers', 'system'];
function blockOf(chip) {
  const m = new Map();                              // 'rp2350/system/save.fth' -> 'system'
  for (const blk of BLOCKS) {
    const lp = path.join(lib, chip, blk + '.list');
    for (const line of fs.readFileSync(lp, 'utf8').split(/\r?\n/)) {
      const t = line.trim();
      if (!t || t.startsWith('#')) continue;
      m.set(path.posix.normalize(`${chip}/${t}`), blk);
    }
  }
  return m;
}
for (const b of require('../boards').real.filter(b => require('../boards').chipOf(b.name) === 'rp2350')) {
  const blk = blockOf('rp2350');
  // the board's hand-kept list must be exactly the files the lists name
  const want = [...blk.keys()].sort().join(' '), have = [...(b.inFirmware || [])].sort().join(' ');
  if (want !== have) throw new Error(`boards: ${b.name} inFirmware differs from lib/rp2350/*.list:\n  lists: ${want}\n  board: ${have}`);
  const files = [...blk.keys()].map(f => [f, 'firmware']).concat((b.ramLib || []).map(f => [f, 'lib']));
  const outD = [];
  for (const [f, where] of files) {
    const p = path.join(lib, f);
    if (!fs.existsSync(p)) continue;
    const defs = Object.values(model.definitions(fs.readFileSync(p, 'utf8'), f)).sort((a, c) => a.line - c.line);
    if (defs.length) outD.push({ file: path.basename(f), dir: path.dirname(f).split(/[\/]/).pop(), where, block: blk.get(f) || '', words: defs.map(d => [d.name, d.stack || '', d.note || '']) });
  }
  const dst = path.join(__dirname, '..', 'data', 'rp2350.drivers.json');
  fs.writeFileSync(dst, JSON.stringify(outD) + '\n');
  console.log(`data/rp2350.drivers.json: ${outD.length} files, ${outD.reduce((n, d) => n + d.words.length, 0)} words`);
}
