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
