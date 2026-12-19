// datasheet.js - the Datasheet panel's page (src/datasheet.js): the PDF drawn by pdf.js.
// Every page has a place of its own size in one long column; only those in view and
// next to it are drawn, so 1,371 pages cost no more than a few.
const vs = acquireVsCodeApi();
const $ = id => document.getElementById(id);
const B = document.body.dataset, N = Number(B.pages), OFF = Number(B.off);   // OFF 1: the printed number is one less
const view = $('view');
let pdf = null, lib = null, cur = 1, zoom = 0;        // zoom 0: fit the width
let sections = [], back = [], fwd = [], hits = [], pick = 0, want = null, size = { w: 595, h: 842 };
const boxes = [], drawn = new Map();

const say = t => { $('say').textContent = t || ''; };
const scale = () => zoom || Math.max(0.3, (view.clientWidth - 24) / size.w);

function lay() {                     // every page's place, at the present scale
  const s = scale();
  for (const b of boxes) { b.style.width = Math.floor((b._w || size.w) * s) + 'px'; b.style.height = Math.floor((b._h || size.h) * s) + 'px'; }
  for (const p of [...drawn.keys()]) drop(p);
  look();
}
function drop(p) { const d = drawn.get(p); if (d && d.task) d.task.cancel(); drawn.delete(p); boxes[p - 1].replaceChildren(); }

async function draw(p) {
  if (drawn.has(p)) return;
  const d = {}; drawn.set(p, d);
  try {
    const page = await pdf.getPage(p), box = boxes[p - 1], u = page.getViewport({ scale: 1 });
    if (drawn.get(p) !== d) return;
    if (u.width !== (box._w || size.w) || u.height !== (box._h || size.h)) {
      box._w = u.width; box._h = u.height;
      box.style.width = Math.floor(u.width * scale()) + 'px'; box.style.height = Math.floor(u.height * scale()) + 'px';
    }
    const v = page.getViewport({ scale: scale() }), r = Math.min(window.devicePixelRatio || 1, 2);
    const c = document.createElement('canvas');
    c.width = Math.floor(v.width * r); c.height = Math.floor(v.height * r);
    box.replaceChildren(c);
    d.task = page.render({ canvasContext: c.getContext('2d'), viewport: v, transform: r !== 1 ? [r, 0, 0, r, 0, 0] : null });
    await d.task.promise;
    if (drawn.get(p) !== d) return;
    const t = document.createElement('div');
    t.className = 'tl'; t.style.setProperty('--scale-factor', v.scale);
    box.append(t);
    await new lib.TextLayer({ textContentSource: await page.getTextContent(), container: t, viewport: v }).render();
    if (drawn.get(p) === d) links(box, u, await page.getAnnotations());
  } catch (e) { if (e && e.name !== 'RenderingCancelledException') { drawn.delete(p); say('Page ' + (p - OFF) + ' cannot be drawn: ' + e.message); } }
}

// the page's own links: a clear area over each, to another page or to the web
function links(box, u, list) {
  for (const n of list) {
    if (n.subtype !== 'Link' || !(n.dest || n.url)) continue;
    const [x0, y0, x1, y1] = u.convertToViewportRectangle(n.rect), a = document.createElement('a');
    a.className = 'lk';
    a.style.left = Math.min(x0, x1) / u.width * 100 + '%'; a.style.width = Math.abs(x1 - x0) / u.width * 100 + '%';
    a.style.top = Math.min(y0, y1) / u.height * 100 + '%'; a.style.height = Math.abs(y1 - y0) / u.height * 100 + '%';
    if (n.url) a.title = n.url;
    a.onclick = () => (n.url ? vs.postMessage({ url: n.url }) : follow(n.dest));
    box.append(a);
  }
}
async function follow(dest) {
  const d = typeof dest === 'string' ? await pdf.getDestination(dest) : dest;
  if (!d) return;
  const y = d[1].name === 'XYZ' ? d[3] : /^FitB?H$/.test(d[1].name) ? d[2] : null;
  q.value = ''; say('');
  go({ page: await pdf.getPageIndex(d[0]) + 1, y });
}

function look() {                    // the page in view, and the pages to draw
  if (!pdf) return;
  const top = view.scrollTop, bottom = top + view.clientHeight;
  let lo = 0, hi = N - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (boxes[m].offsetTop + boxes[m].offsetHeight < top + 40) lo = m + 1; else hi = m; }
  const first = lo + 1;
  let last = first;
  while (last < N && boxes[last].offsetTop < bottom) last++;
  cur = first;
  if (document.activeElement !== $('page')) $('page').value = cur > OFF ? cur - OFF : '';
  let s = ''; for (const x of sections) if (x[1] <= cur) s = x[0];
  $('sec').textContent = s.replace(/^([\d.A-Z]+)\. /, '$1 '); $('sec').title = s;
  const from = Math.max(1, first - 1), to = Math.min(N, last + 1);
  for (const p of [...drawn.keys()]) if (p < from - 2 || p > to + 2) drop(p);
  for (let p = first; p <= to; p++) draw(p);
  draw(from);
}

// How far down page p the register's heading, or the section's title, is (0 to 1)
async function place(g) {
  if (typeof g.y === 'number') return Math.max(0, 1 - g.y / (await pdf.getPage(g.page)).getViewport({ scale: 1 }).height);
  if (!g.reg && !g.line) return 0;
  const page = await pdf.getPage(g.page), c = await page.getTextContent(), h = page.getViewport({ scale: 1 }).height;
  const lines = []; let t = '', y = null;
  for (const i of c.items) { if (y === null && i.str.trim()) y = i.transform[5] + i.height; t += i.str; if (i.hasEOL) { lines.push([t.trim(), y]); t = ''; y = null; } }
  if (t.trim()) lines.push([t.trim(), y]);
  const shape = s => s.replace(/\d+/g, '#');
  let hit = null;
  if (g.reg) {
    const rs = lines.filter(l => l[0].startsWith(g.head + ': ') && /Registers?$/.test(l[0])).map(l => [l[0].slice(g.head.length + 2).replace(/ Registers?$/, ''), l[1]]);
    hit = rs.find(r => r[0] === g.reg) || rs.find(r => r[0].includes('…') && shape(r[0].split('…')[0].trim()) === shape(g.reg));
  } else {
    const flat = s => s.replace(/\s+/g, ' ');
    hit = lines.find(l => flat(l[0]).startsWith(flat(g.line))) || lines.find(l => l[0].startsWith(g.line.split(' ')[0]));
  }
  return hit ? Math.max(0, 1 - hit[1] / h) : 0;
}
// the place in view, for Back and Forward: the page, and how far down it
const here = () => { const b = boxes[cur - 1]; return { page: cur, top: (view.scrollTop - b.offsetTop) / b.offsetHeight }; };
async function go(g, keep) {
  if (!pdf) { want = g; return; }
  if (!keep) { back.push(here()); fwd = []; }
  const at = await place(g).catch(() => 0), b = boxes[g.page - 1];
  view.scrollTop = g.top !== undefined ? b.offsetTop + g.top * b.offsetHeight : b.offsetTop + Math.max(0, at * b.offsetHeight - 24) + (at ? 0 : -6);
  look(); arrows();
}
function arrows() { $('back').disabled = !back.length; $('fwd').disabled = !fwd.length; }
$('back').onclick = () => { if (back.length) { fwd.push(here()); go(back.pop(), true); } };
$('fwd').onclick = () => { if (fwd.length) { back.push(here()); go(fwd.pop(), true); } };

function hold(f) { const p = cur, b = boxes[p - 1], k = b ? (view.scrollTop - b.offsetTop) / b.offsetHeight : 0; f(); lay(); if (b) { view.scrollTop = b.offsetTop + k * b.offsetHeight; look(); } }
$('in').onclick = () => hold(() => { zoom = Math.min(4, scale() * 1.2); });
$('out').onclick = () => hold(() => { zoom = Math.max(0.3, scale() / 1.2); });
$('fit').onclick = () => hold(() => { zoom = 0; });
let wait = 0, width = 0;
new ResizeObserver(() => { if (zoom || !pdf || view.clientWidth === width || !view.clientWidth) return; clearTimeout(wait); wait = setTimeout(() => { width = view.clientWidth; hold(() => {}); }, 120); }).observe(view);
let tick = 0;
view.addEventListener('scroll', () => { if (!tick) tick = requestAnimationFrame(() => { tick = 0; look(); }); });

$('page').addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  const n = Number($('page').value);
  if (Number.isInteger(n) && n >= 1 && n <= N - OFF) { say(''); $('page').blur(); go({ page: n + OFF }); } else say('Pages are numbered from 1 to ' + (N - OFF) + '.');
});
$('page').addEventListener('blur', () => { $('page').value = cur > OFF ? cur - OFF : ''; });

// ---- the search box ----
const q = $('q');
function showHits() {
  const el = $('hits');
  el.replaceChildren(...hits.map((h, i) => {
    const r = document.createElement('div'); r.className = 'hit' + (i === pick ? ' on' : ''); r.setAttribute('role', 'option'); r.dataset.i = i;
    for (const [k, t] of [['n', h.name], ['d dim', h.note === h.name ? '' : h.note], ['dim', 'p. ' + (h.page - OFF)]]) { const s = document.createElement('span'); s.className = k; s.textContent = t; r.append(s); }
    return r;
  }));
  if (!hits.length && q.value.trim()) { const r = document.createElement('div'); r.className = 'hit dim'; r.textContent = reading ? 'Reading the list of sections…' : B.outline ? 'No section has this in its title.' : 'No register, peripheral or section has this in its name.'; el.append(r); }
  el.hidden = !q.value.trim();
  const on = el.querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest' });
}
function take(i) { const h = hits[i]; if (!h) return; q.value = h.name; $('hits').hidden = true; say(''); view.focus(); go(h); }
q.addEventListener('input', () => { if (!B.outline) vs.postMessage({ q: q.value }); else { hits = local(q.value); pick = 0; showHits(); } });
let reading = !!B.outline;
// a document whose sections are read from the PDF's own outline
async function outline() {
  const all = [];
  const walk = async l => { for (const o of l || []) {
    try { const d = typeof o.dest === 'string' ? await pdf.getDestination(o.dest) : o.dest; if (d) all.push([o.title.trim(), await pdf.getPageIndex(d[0]) + 1]); } catch { /* a title without a page */ }
    await walk(o.items);
  } };
  await walk(await pdf.getOutline());
  reading = false; sections = all; look();           // all at once: part of a list would name the wrong section
  if (document.activeElement === q && q.value.trim()) { hits = local(q.value); showHits(); }
}
function local(v) {
  const s = v.trim().toUpperCase(), out = [];
  if (!s) return out;
  const bare = t => t.toUpperCase().replace(/^[A-Z]?[\d.]+ /, '');
  for (const f of [t => bare(t) === s, t => bare(t).startsWith(s + ' ') || bare(t).startsWith(s + ','), t => bare(t).startsWith(s), t => t.toUpperCase().includes(s)])
    for (const [name, page] of sections) { if (out.length >= 12) return out; if (f(name) && !out.some(o => o.name === name)) out.push({ name, note: '', page, line: name }); }
  return out;
}
q.addEventListener('focus', () => { q.select(); });
q.addEventListener('keydown', e => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (hits.length) { pick = (pick + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length; showHits(); } }
  else if (e.key === 'Enter') take(pick);
  else if (e.key === 'Escape') $('hits').hidden = true;
});
$('hits').addEventListener('mousedown', e => { const r = e.target.closest('[data-i]'); if (r) { e.preventDefault(); take(Number(r.dataset.i)); } });
q.addEventListener('blur', () => { $('hits').hidden = true; });

window.addEventListener('message', e => {
  const m = e.data;
  if (m.sections) { sections = m.sections; look(); }
  if (m.hits && m.q === q.value) { hits = m.hits; pick = 0; showHits(); }
  if (m.say !== undefined) say(m.say);
  if (m.go) { q.value = m.go.name || ''; $('hits').hidden = true; go(m.go); }
  if (m.box) { if (m.q !== undefined) q.value = m.q; q.focus(); q.select(); }
});

// ---- start: the worker runs from a blob, as a panel may not start one from a file ----
(async () => {
  try {
    say('Opening the document…');
    const get = async u => { const r = await fetch(u); if (!r.ok) throw new Error(u.split('/').pop() + ': ' + r.status); return r; };
    const [l, w, d] = await Promise.all([import(B.lib), get(B.worker).then(r => r.text()), get(B.pdf).then(r => r.arrayBuffer())]);
    lib = l;
    lib.GlobalWorkerOptions.workerPort = new Worker(URL.createObjectURL(new Blob([w], { type: 'text/javascript' })), { type: 'module' });
    pdf = await lib.getDocument({ data: new Uint8Array(d), isEvalSupported: false }).promise;
    const u = (await pdf.getPage(2)).getViewport({ scale: 1 });
    size = { w: u.width, h: u.height };
    for (let i = 0; i < N; i++) { const b = document.createElement('div'); b.className = 'page'; boxes.push(b); }
    $('pages').append(...boxes);
    width = view.clientWidth;
    say(''); lay();
    if (want) { const g = want; want = null; go(g, true); }
    if (B.outline) outline();
  } catch (e) { say('The document cannot be opened: ' + e.message); }
})();
vs.postMessage({ ready: true });
