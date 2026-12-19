// datasheet.js [--index] - the RP2350 datasheet for the Datasheet panel (src/datasheet.js).
//
// The PDF, exactly as Raspberry Pi publishes it, is in the repository:
// datasheet/rp2350-datasheet.pdf.
//
// Without --index (packaging, tools/firmware.js): puts pdf.js (from node_modules) and
// NOTICE beside it.
//
// --index: makes data/rp2350.datasheet.json from the PDF. For a new datasheet release,
// replace the PDF, put its link in URL, then run this.
//   regs      heading prefix -> register name -> page ("UART: UARTFR Register")
//   sections  [number and title, page, depth], from the PDF's outline
// A page is its place in the PDF, counted from 1: the number printed on it is one less.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ext = path.join(__dirname, '..');
const URL = 'https://pip-assets.raspberrypi.com/categories/1214-rp2350/documents/RP-008373-DS-4-rp2350-datasheet.pdf';
const INDEX = path.join(ext, 'data', 'rp2350.datasheet.json');
const OUT = path.join(ext, 'datasheet');
const PDF = path.join(OUT, 'rp2350-datasheet.pdf');
const PJ = path.join(ext, 'node_modules', 'pdfjs-dist');
const sha = b => crypto.createHash('sha256').update(b).digest('hex');

// The names in a heading: "A", or "A… Z" with every name between, each number of the
// name counting from its value in A to its value in Z (RXF0_PUTGET0… RXF3_PUTGET3)
function names(s) {
  const [a, b] = s.split('…').map(x => x.trim());
  if (!b) return [a];
  const pa = a.split(/(\d+)/), pb = b.split(/(\d+)/);
  if (pa.length !== pb.length || pa.some((x, k) => k % 2 === 0 && x !== pb[k])) throw new Error(`datasheet: heading not understood: ${s}`);
  return pa.reduce((out, x, k) => {
    if (k % 2 === 0) return out.map(o => o + x);
    const r = [];
    for (const o of out) for (let n = Number(x); n <= Number(pb[k]); n++) r.push(o + n);
    return r;
  }, ['']);
}

async function index() {
  const data = fs.readFileSync(PDF);
  const { getDocument } = await import('file://' + path.join(PJ, 'legacy/build/pdf.mjs').replace(/\\/g, '/'));
  const doc = await getDocument({ data: new Uint8Array(data), verbosity: 0 }).promise;
  const regs = {}, odd = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const c = await page.getTextContent();
    const text = c.items.map(i => i.str + (i.hasEOL ? '\n' : '')).join('');
    for (const m of text.matchAll(/^([A-Z][A-Z0-9_]*): ([A-Z][A-Z0-9_]*(?:\s*…\s*[A-Z][A-Z0-9_]*)?)\s+Registers?\s*$/gm)) {
      const t = regs[m[1]] = regs[m[1]] || {};
      for (const n of names(m[2])) if (!(n in t)) t[n] = p;
    }
    const last = text.trim().split(/\s+/).pop();
    if (/^\d+$/.test(last) && Number(last) !== p - 1) odd.push(p);
    page.cleanup();
  }
  if (odd.length) throw new Error(`datasheet: the printed page number is not the PDF page less one on pages ${odd.slice(0, 5)}`);
  const sections = [];
  const walk = async (list, depth) => {
    for (const o of list || []) {
      const d = typeof o.dest === 'string' ? await doc.getDestination(o.dest) : o.dest;
      if (d) sections.push([o.title.replace(/\s+/g, ' ').trim(), await doc.getPageIndex(d[0]) + 1, depth]);
      await walk(o.items, depth + 1);
    }
  };
  await walk(await doc.getOutline(), 0);
  const first = await (await doc.getPage(2)).getTextContent();
  const about = first.items.map(i => i.str + (i.hasEOL ? '\n' : '')).join('');
  const out = { url: URL, sha256: sha(data), pages: doc.numPages, release: (/^Release (\S+)$/m.exec(about) || [])[1], regs, sections };
  fs.writeFileSync(INDEX, JSON.stringify(out) + '\n');
  console.log(`data/rp2350.datasheet.json: ${Object.values(regs).reduce((n, t) => n + Object.keys(t).length, 0)} registers, ${sections.length} sections, ${doc.numPages} pages`);
}

function copy() {
  for (const f of ['pdf.min.mjs', 'pdf.worker.min.mjs']) fs.copyFileSync(path.join(PJ, 'legacy', 'build', f), path.join(OUT, f));
  fs.copyFileSync(path.join(ext, '..', 'NOTICE'), path.join(OUT, 'NOTICE.txt'));
  fs.copyFileSync(path.join(PJ, 'LICENSE'), path.join(OUT, 'pdfjs-LICENSE.txt'));
  console.log('datasheet/: pdf.js, NOTICE.txt');
}

if (process.argv.includes('--index')) index().catch(e => { console.error(e.message); process.exit(1); });
else copy();
