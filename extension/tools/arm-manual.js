// arm-manual.js <file.pdf> - make data/armv8m.manual.json: where the Armv8-M Architecture
// Reference Manual is on Arm's site, and the page of each section src/asmdoc.js names, from
// the PDF's own outline. The manual itself may not be copied: it is not in the repository
// or the package, and the extension downloads it from Arm when its user asks
// (src/datasheet.js). Run by hand, for a new issue: put its link in URL first.
'use strict';
const fs = require('fs');
const path = require('path');
const URL = 'https://documentation-service.arm.com/static/6afda50af9801b21a7a77c02';
const OUT = path.join(__dirname, '..', 'data', 'armv8m.manual.json');
if (!fs.existsSync(OUT)) fs.writeFileSync(OUT, '{"pages": {}}');
const A = require('../src/asmdoc');
(async () => {
  const data = fs.readFileSync(process.argv[2]);
  const { getDocument } = await import('file://' + path.join(__dirname, '..', 'node_modules/pdfjs-dist/legacy/build/pdf.mjs').replace(/\\/g, '/'));
  const doc = await getDocument({ data: new Uint8Array(data), verbosity: 0 }).promise;
  const want = new Set(Object.values(A.I).flatMap(i => i.ref)), pages = {};
  const walk = async l => {
    for (const o of l || []) {
      const m = /^C2\.4\.\d+ (.*)$/.exec(o.title.trim());
      if (m && want.has(m[1])) {
        const d = typeof o.dest === 'string' ? await doc.getDestination(o.dest) : o.dest;
        pages[m[1]] = await doc.getPageIndex(d[0]) + 1;
      }
      await walk(o.items);
    }
  };
  await walk(await doc.getOutline());
  const none = [...want].filter(t => !pages[t]);
  if (none.length) throw new Error(`not sections of the manual: ${none.join('; ')}`);
  const text = (await (await doc.getPage(1)).getTextContent()).items.map(i => i.str).join(' ');
  const issue = /DDI0553[A-Z]\.[a-z]+/.exec(text)[0];
  fs.writeFileSync(OUT, JSON.stringify({ url: URL, issue, bytes: data.length, n: doc.numPages, pages }, null, 1) + '\n');
  console.log(`data/armv8m.manual.json: ${issue}, ${Object.keys(pages).length} sections`);
})().catch(e => { console.error(e.message); process.exit(1); });
