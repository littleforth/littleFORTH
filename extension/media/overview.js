const vs = acquireVsCodeApi();
// the tab row's height (it wraps in a narrow panel): the word card stays below it
new ResizeObserver(([e]) => document.body.style.setProperty('--navh', e.target.offsetHeight + 'px')).observe(document.querySelector('nav'));
const st = Object.assign({ tab: 'Map', q: '', sel: null, word: null, open: ['Target dictionary'], win: 5, all: false, extra: [], pview: 'Traces', pin: null, adcOn: [0, 1, 2], awin: 5, pwmAll: false }, vs.getState() || {});
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hex = v => (v >>> 0).toString(16).toUpperCase().padStart(8, '0');
const h2 = v => v.toString(16).toUpperCase().padStart(2, '0');
let LAYOUT = null, D = null, BUILT = [], WG = null, W = null, HL = null, CFG = null, S = [], paused = false;   // HL: {line} or {row}
if (st.pview === 'Table') st.pview = 'Board';            // a view before 0.6.3

function save() { vs.setState(st); }
function tab(t) {
  st.tab = t; save();
  document.querySelectorAll('nav [data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
  document.querySelectorAll('.pane').forEach(s => s.classList.toggle('on', s.id === 't-' + t));
  vs.postMessage({ tab: t }); record();
  if (t === 'Inspect') fitCols();
}
function inspect(name) { st.word = name; save(); tab('Inspect'); document.getElementById('iname').textContent = name; document.getElementById('istack').textContent = ''; document.getElementById('ibody').innerHTML = '<div class="why dim">Reading ' + esc(name) + '…</div>'; vs.postMessage({ inspect: name }); }

// Back and Forward: where the panel has been (the tab; the word or register in Inspect;
// the address in Memory, which browser.js keeps in MEMTEXT)
let HIST = [], HPOS = -1, MEMTEXT = null, RESTORING = false;
const hback = document.getElementById('hback'), hfwd = document.getElementById('hfwd');
function record() {
  if (RESTORING) return;
  const h = { tab: st.tab, word: st.tab === 'Inspect' ? st.word || null : null, mem: st.tab === 'Memory' ? MEMTEXT : null };
  const cur = HIST[HPOS];
  if (cur && cur.tab === h.tab && cur.word === h.word && cur.mem === h.mem) return;
  if (cur && cur.tab === h.tab && h.tab === 'Memory' && !cur.mem) HIST[HPOS] = h;     // its address came after the tab
  else { HIST = HIST.slice(0, HPOS + 1); HIST.push(h); if (HIST.length > 100) HIST.shift(); HPOS = HIST.length - 1; }
  hbtn();
}
function hbtn() { hback.disabled = HPOS <= 0; hfwd.disabled = HPOS >= HIST.length - 1; }
function hgo(d) {
  const h = HIST[HPOS + d];
  if (!h) return;
  HPOS += d; RESTORING = true;
  if (h.tab === 'Inspect' && h.word) inspect(h.word);
  else if (h.tab === 'Memory' && h.mem) { MEMTEXT = h.mem; tab('Memory'); vs.postMessage({ mem: { go: h.mem } }); }
  else tab(h.tab);
  RESTORING = false; hbtn();
}
hback.addEventListener('click', () => hgo(-1));
hfwd.addEventListener('click', () => hgo(1));

document.addEventListener('click', e => {
  if (e.target.closest('#t-Memory')) return;           // browser.js handles its own
  const t = e.target.closest('[data-drive],[data-win],[data-pview],[data-ctrl],[data-trace],[data-pin],[data-grp],[data-all],[data-tab],[data-ext],[data-inspect],[data-goto],[data-word],[data-source],[data-line],[data-row],[data-url],[data-ds],[data-arm],[data-enc],[data-bit],[data-fw]');
  if (!t) return;
  if (t.dataset.drive) vs.postMessage({ drive: Number(t.dataset.drive) });
  else if (t.dataset.win) { st.win = Number(t.dataset.win); save(); wins(); traces(); }
  else if (t.dataset.pview) { st.pview = t.dataset.pview; save(); pview(); }
  else if (t.dataset.ctrl) vs.postMessage({ ctrl: Number(t.dataset.ctrl) });
  else if (t.dataset.trace) { const g = Number(t.dataset.trace); st.extra = [...new Set([...st.extra, g])]; st.pview = 'Traces'; save(); pview(); pinRows(); }
  else if (t.dataset.pin) { st.pin = Number(t.dataset.pin); save(); pboard(); }
  else if (t.dataset.grp) { const g = t.dataset.grp, o = new Set(st.open); o.has(g) ? o.delete(g) : o.add(g); st.open = [...o]; save(); words(); }
  else if (t.dataset.all) { st.open = t.dataset.all === 'open' ? (WG || []).flatMap(g => [g.label, ...g.parts.filter(p => p.label).map(p => g.label + '/' + p.label)]) : []; save(); words(); }
  else if (t.dataset.tab) tab(t.dataset.tab);
  else if (t.dataset.ext) vs.postMessage({ tab: t.dataset.ext });
  else if (t.dataset.bit !== undefined) vs.postMessage({ regfield: { name: W.name, lsb: Number(t.dataset.bit), width: 1, value: t.dataset.v } });
  else if (t.dataset.fw !== undefined) { const f = W.fields[Number(t.dataset.fw)], i = document.getElementById('fw' + t.dataset.fw); vs.postMessage({ regfield: { name: W.name, lsb: f[1], width: f[2], value: i.value } }); }
  else if (t.dataset.inspect) inspect(t.dataset.inspect);
  else if (t.dataset.source) vs.postMessage({ source: t.dataset.source });
  else if (t.dataset.url) vs.postMessage({ url: t.dataset.url });
  else if (t.dataset.ds) vs.postMessage({ ds: /^\d+$/.test(t.dataset.ds) ? Number(t.dataset.ds) : t.dataset.ds });   // a page of the PDF, or a name
  else if (t.dataset.arm) vs.postMessage({ arm: t.dataset.arm });
  else if (t.dataset.enc !== undefined) encoding(Number(t.dataset.enc));
  else if (t.dataset.word) { st.sel = t.dataset.word; save(); words(); }
  else if (t.dataset.line !== undefined) { HL = { line: Number(t.dataset.line) }; light(); }
  else if (t.dataset.row !== undefined) { HL = { row: Number(t.dataset.row) }; light(); }
  else vs.postMessage({ memory: Number(t.dataset.goto) });
});
const q = document.getElementById('q');
q.value = st.q;
q.addEventListener('input', () => { st.q = q.value; save(); words(); });
const iq = document.getElementById('iq');
iq.addEventListener('keydown', e => { if (e.key === 'Enter' && iq.value.trim()) { inspect(iq.value.trim().toUpperCase()); iq.value = ''; } });
document.getElementById('iagain').addEventListener('click', () => { if (st.word) inspect(st.word); });

// ---- Words ----
function match(w, s) {
  if (!s) return true;
  s = s.toLowerCase();
  return w.name.toLowerCase().includes(s) || (w.stack || '').toLowerCase().includes(s) || (w.help || w.note || '').toLowerCase().includes(s);
}
function row(w, mine) {
  const z = mine ? (w.bytes === null || w.bytes === undefined ? '' : w.bytes + ' B') : '';
  return '<button class="w' + (mine ? ' mine' : '') + (st.sel === w.name ? ' sel' : '') + '" data-word="' + esc(w.name) + '"' + (w.note || w.help ? ' title="' + esc(w.note || w.help) + '"' : '') + '><span class="n">' + esc(w.name) + '</span><span class="s">' + esc(w.stack || '') + '</span><span class="z">' + z + '</span></button>';
}
// a group: key (its place in st.open), its label, count, colour (a meaning in palette.css)
function grp(key, label, count, body, meaning, sub) {
  const open = st.q.trim() || st.open.includes(key);
  return '<button class="grp' + (sub ? ' sub' : '') + (open ? '' : ' shut') + '" data-grp="' + esc(key) + '" aria-expanded="' + !!open + '"><span class="chev">▾</span>'
    + (meaning ? '<span class="cbar" style="background:var(--m-' + meaning + ')"></span>' : '') + '<span>' + esc(label) + '</span><span class="dim">' + count + '</span></button>'
    + (open ? '<div class="wl' + (sub ? ' sub' : '') + '">' + body() + '</div>' : '');
}
// The groups are the sidebar's (src/wordgroups.js): the same, in the same order and colours.
function words() {
  const s = st.q.trim(), gs = WG || [];
  const nIn = k => gs.filter(g => k.includes(g.key)).reduce((n, g) => n + g.parts.reduce((m, p) => m + p.words.length, 0), 0);
  const bi = gs.find(g => g.key === 'builtins');
  document.getElementById('wsub').textContent = (D && D.connected ? ((D.mine || []).length + ' in the target dictionary · ') : '')
    + nIn(['asm', 'drivers', 'system']) + ' in the firmware\'s blocks · ' + (bi ? bi.count : BUILT.length) + ' built in';
  const mine = ((D && D.mine) || []).filter(w => match(w, s));
  let h = '';
  if (!gs.some(g => g.key === 'board')) h += grp('Target dictionary', 'Target dictionary', 'not connected', () => '<div class="empty dim">Not connected.</div>', 'yours');
  for (const g of gs) {
    if (g.key === 'board') {
      h += grp(g.label, g.label, mine.length + ' · newest first', () => mine.length ? mine.map(w => row(w, true)).join('') : '<div class="empty dim">' + (s ? 'None match.' : 'Empty.') + '</div>', g.meaning);
      continue;
    }
    const parts = g.parts.map(p => ({ ...p, words: p.words.filter(w => match(w, s)) })).filter(p => p.words.length);
    if (s && !parts.length) continue;
    h += grp(g.label, g.label, g.count + (g.addr ? ' · block ' + g.addr : ''), () => parts.map(p => p.label
      ? grp(g.label + '/' + p.label, p.label, p.words.length + (p.desc ? ' · ' + p.desc : ''), () => p.words.map(w => row(w, false)).join(''), null, true)
      : p.words.map(w => row(w, false)).join('')).join(''), g.meaning);
  }
  document.getElementById('wlist').innerHTML = '<div class="wbox">' + h + '</div>';
  detail();
}
function detail() {
  const el = document.getElementById('wdetail');
  const m = ((D && D.mine) || []).find(w => w.name === st.sel), b = BUILT.find(w => w.name === st.sel);
  let g = null, o = null;   // the word in a group (a block's word, a register)
  if (!m && !b) for (const x of WG || []) for (const p of x.parts) { const f = p.words.find(w => w.name === st.sel); if (f) { g = x.label + (p.label ? ' · ' + p.label : ''); o = f; } }
  const w = m || b || o;
  if (!w) { el.innerHTML = '<div class="card"><div class="dim note">Click a word to show it here.</div></div>'; return; }
  let h = '<div class="card"><span class="big">' + esc(w.name) + '</span>';
  if (w.stack) h += '<span class="mono dim">' + esc(w.stack) + '</span>';
  const text = m ? m.note : b ? b.help : o.note;
  if (text) h += '<div class="note">' + esc(text) + '</div>';
  if (m && m.file) h += '<div class="row"><span class="dim">defined in</span><a class="mono" data-source="' + esc(w.name) + '">' + esc(m.file.split('/').pop()) + (m.line ? ':' + m.line : '') + '</a></div>';
  else if (b) h += '<div class="row"><span class="dim">word set</span><span>' + esc(b.group) + '</span></div>';
  else if (g) h += '<div class="row"><span class="dim">in</span><span>' + esc(g) + '</span></div>';
  h += '<div class="acts"><button class="btn" data-inspect="' + esc(w.name) + '">Inspect</button></div></div>';
  el.innerHTML = h;
}

// ---- Map ----
// Colours: system parts cool (blues, teals), the user dictionary and SAVE area warm,
// the stacks violet and pink, free and unused grey.
const KIND = { kern: 'var(--kern)', tab: 'var(--tab)', other: 'var(--sys)', dict: 'var(--dict)', stack: 'var(--stack)', free: 'var(--freec)', gap: 'var(--gapc)' };
function colour(p) {
  if (p.fill !== undefined) return 'var(--accent)';
  if (/return stack/.test(p.full)) return 'var(--rstack)';
  return KIND[p.kind] || 'var(--sys)';
}
// small system parts (under 1 KB, not a stack, not free) next to each other become one
function group(parts) {
  const out = [];
  for (const p of parts) {
    const stack = /^(data|return) stack$/.test(p.name);
    const last = out[out.length - 1];
    if (p.gap && p.hi - p.lo < 64 && last && last.merged) { last.hi = p.hi; continue; }   // a few bytes of padding
    const small = p.hi - p.lo < 1024 && !p.gap && p.kind !== 'free' && !stack && p.fill === undefined;
    if (small && last && last.merged) { last.hi = p.hi; last.items.push(p.full); continue; }
    out.push(small ? { ...p, merged: true, items: [p.full], name: p.name } : { ...p, name: p.kind === 'free' ? 'free' : p.name });
  }
  for (const g of out) if (g.merged && g.items.length > 1) { g.name = g.lo < 0x20000400 ? 'system' : 'buffers'; g.full = g.items.join('\n'); g.kind = 'kern'; }
  return out;
}
const kb = n => n >= 1024 ? (n / 1024).toFixed(n % 1024 ? 1 : 0) + ' KB' : n + ' B';
// "7.7 of 8 KB": the number before "of" without its unit when the units match
const ofText = (u, c) => { const a = kb(u), b = kb(c); return (a.split(' ')[1] === b.split(' ')[1] ? a.split(' ')[0] : a) + ' of ' + b; };
// One block of a bar: to scale (its width its size, at least 92 px), its name and size
// under it; the address in its tooltip. A flash block shows the part in use brighter;
// the user dictionary fills up to HERE.
function block(p) {
  const n = p.hi - p.lo, c = colour(p), free = p.gap || p.kind === 'free';
  const name = p.fill !== undefined ? 'user dictionary' : free ? (p.gap ? 'unused' : 'free') : p.name;
  const sz = p.fill !== undefined && D.dict ? ofText(D.dict.used, D.dict.size) : p.cap !== undefined && p.used !== null && p.used !== undefined && !free ? ofText(p.used, p.cap) : kb(n);
  let bar;
  if (free) bar = '<div class="seg gap"></div>';
  else if (p.fill !== undefined) {
    const x = Math.max(0.5, p.fill * 100).toFixed(1);
    bar = '<div class="seg" style="background:color-mix(in srgb, ' + c + ' 32%, transparent)"><div class="u" style="width:' + x + '%;background:' + c + '"></div>'
      + (p.here ? '<i class="here" style="left:' + x + '%"><em>▼ HERE: next free byte, $' + hex(p.here) + '</em></i>' : '') + '</div>';
  } else if (p.cap !== undefined) {
    const u = p.used === null || p.used === undefined ? 1 : p.used / p.cap;
    bar = '<div class="seg" style="background:color-mix(in srgb, ' + c + ' 32%, transparent)"><div class="u" style="width:' + (u * 100).toFixed(1) + '%;background:' + c + '"></div></div>';
  } else bar = '<div class="seg" style="background:' + c + '"></div>';
  return '<div class="blk' + (free ? ' free' : '') + '" data-goto="' + p.lo + '" title="' + esc(p.full) + '\n$' + hex(p.lo) + ' to $' + hex(p.hi - 1) + ' · ' + kb(n) + '" style="flex:' + n + ' 1 0">'
    + bar + '<div class="lab"><span>' + esc(name) + '</span><span class="dim">' + esc(sz) + '</span></div></div>';
}
function memory() {
  const d = D;
  const mo = document.getElementById('mopen'); if (d.dictLo) mo.dataset.goto = parseInt(d.dictLo, 16); else mo.removeAttribute('data-goto');
  document.getElementById('msub').textContent = d.chipLine || d.board || '';
  let left = '';
  for (const b of d.bars) {
    const parts = b.scale ? b.parts : group(b.parts);
    left += '<section class="msec"><div class="head"><span><b>' + esc(b.name) + '</b> <span class="dim">' + b.total + (b.scale ? ' · the brighter part of each block is in use' : '') + '</span></span></div>'
      + '<div class="mbar' + (b.name === 'RAM' ? ' ram' : '') + '">' + parts.map(block).join('') + '</div></section>';
  }
  if (!d.bars.length) left += '<div class="dim msec">There is no map for this board.</div>';
  // the user dictionary, word by word, to scale (words at least 70 px)
  const used = d.words.reduce((n, w) => n + (w.bytes || 0), 0);
  left += '<section class="msec zoom"><div class="head"><span><b>User dictionary</b> <span class="dim">' + d.words.length + ' word' + (d.words.length === 1 ? '' : 's')
    + (d.dict ? ' · ' + ofText(d.dict.used, d.dict.size) : '') + (d.dictLo ? ' · from $' + d.dictLo : '') + ' · oldest first · click a word to inspect it</span></span></div>'
    + (d.words.length ? '<div class="zbar mono">' + d.words.map(w => '<button class="zw' + (st.word && st.word.toUpperCase() === w.name.toUpperCase() ? ' sel' : '') + '" data-inspect="' + esc(w.name) + '" title="' + esc(w.name) + ' · ' + w.bytes + ' B · $' + hex(w.h || 0) + '" style="flex:' + Math.max(16, w.bytes) + ' 1 0">' + esc(w.name) + '<span>' + w.bytes + ' B</span></button>').join('')
      + (d.dict ? '<div class="zfree" style="flex:' + Math.max(60, used * 0.4) + ' 1 0">free · ' + esc(d.dict.freeText) + '</div>' : '') + '</div>'
      : '<div class="dim">' + (d.connected ? 'Empty.' : 'Not connected.') + '</div>') + '</section>';
  document.getElementById('left').innerHTML = left;
}

// ---- Inspect ----
const link = n => '<a data-inspect="' + esc(n) + '">' + esc(n) + '</a>';
// the columns' widths (px), dragged by the grips between them; null: the default flex
const IW0 = [null, null, null];
function cols() { return (st.iw && st.iw.length === 3) ? st.iw : IW0; }
function colStyle(i) { const w = cols()[i]; return w ? ' style="flex:0 0 ' + w + 'px"' : ''; }
// the columns fill the panel to its bottom edge; each scrolls on its own
function fitCols() {
  const el = document.querySelector('#ibody .stages');
  if (!el || st.tab !== 'Inspect') return;
  el.style.height = Math.max(200, window.innerHeight - el.getBoundingClientRect().top - 8) + 'px';
}
window.addEventListener('resize', fitCols);
// A line of Forth as coloured HTML: comments, strings, control words, numbers, the name
// a colon definition defines, other words. state.c: inside ( ... ) over lines.
const CONTROL = new Set(': ; IF ELSE THEN DO ?DO LOOP +LOOP BEGIN UNTIL WHILE REPEAT AGAIN CASE OF ENDOF ENDCASE EXIT RECURSE ?DUP LEAVE UNLOOP CODE END-CODE IMMEDIATE'.split(' '));
function forthHtml(line, state) {
  let out = '', i = 0, defName = false;
  const tok = (cls, t) => { out += '<span class="tk-' + cls + '">' + esc(t) + '</span>'; };
  while (i < line.length) {
    if (state.c) { const e = line.indexOf(')', i); const j = e < 0 ? line.length : e + 1; tok('c', line.slice(i, j)); i = j; if (e >= 0) state.c = false; continue; }
    if (/\s/.test(line[i])) { let j = i; while (j < line.length && /\s/.test(line[j])) j++; out += line.slice(i, j); i = j; continue; }
    let j = i; while (j < line.length && !/\s/.test(line[j])) j++;
    const w = line.slice(i, j), u = w.toUpperCase();
    if (w === '\\') { tok('c', line.slice(i)); break; }
    if (w === '(' ) { state.c = true; continue; }
    if (/^[.SC]?"$/i.test(w) || u === 'ABORT"') { const e = line.indexOf('"', j + 1); const k = e < 0 ? line.length : e + 1; tok('s', line.slice(i, k)); i = k; continue; }
    if (defName) { tok('d', w); defName = false; }
    else if (CONTROL.has(u)) { tok('k', w); if (w === ':') defName = true; }
    else if (/^(-?\d+|[$#%&'-]?[$#%]?[0-9A-F]+|'.')$/i.test(w) && /\d|'/.test(w) && !/[G-Z]/i.test(w.replace(/^[$#%&]/, '').replace(/^-/, '')) ) tok('n', w);
    else tok('w', w);
    i = j;
  }
  return out || ' ';
}

function inspected() {
  const w = W;
  if (w.register) return regView();
  document.getElementById('iwidths').hidden = false;
  document.getElementById('iname').textContent = w.name;
  document.getElementById('istack').textContent = w.stack;
  document.getElementById('ihelp').innerHTML = w.asm ? asmTag(w.asm) : esc(w.help);
  document.getElementById('ifile').innerHTML = w.source ? '<a data-source="' + esc(w.name) + '" class="mono">' + esc(w.source.file.split('/').pop()) + ':' + w.source.line + '</a>' : '';
  const src = w.source ? w.source.text.split('\n') : null;
  const has = new Set(w.rows.filter(r => r.line !== null).map(r => r.line));
  const head = (t, x) => '<div class="colh"><span>' + t + '</span><span class="dim">' + (x || '') + '</span></div>';
  const grip = i => '<div class="grip" data-grip="' + i + '" title="Drag to resize"></div>';
  // Location: one row
  const loc = [];
  const kv = (k, v) => loc.push('<span><span class="dim">' + k + '</span> ' + v + '</span>');
  if (w.firmware) kv('in', 'the firmware (library block)');
  if (w.header) kv('header', '<a class="mono" data-goto="' + parseInt(w.header, 16) + '">$' + w.header + '</a>');
  if (w.lo) kv('code', '<a class="mono" data-goto="' + parseInt(w.lo, 16) + '">$' + w.lo + '</a>');
  if (w.size !== null) kv('size', '<span class="mono">' + w.size + ' B</span>');
  kv('calls', w.calls.length ? '<span class="mono">' + w.calls.map(link).join(' ') + '</span>' : '—');
  if (w.inlined.length) kv('inlined', '<span class="mono">' + w.inlined.map(esc).join(' ') + '</span>');
  kv('called by', w.used.length ? '<span class="mono">' + w.used.map(link).join(' ') + '</span>' : '—');
  if (w.older) kv('older versions', w.older + ' still in the dictionary');
  let h = w.asm ? asmSections(w.asm) + '<div class="aitself"><b>DEFINITION OF ' + esc(w.name) + '</b><span class="dim">Executed at assembly time; not compiled into the current definition.</span></div>' : '';
  h += '<div class="iloc">' + loc.join('') + '</div>';
  h += '<div class="isel dim" id="isel">' + (w.rows.length ? 'Click a line, an instruction or a byte to select the others.' : '') + '</div><div class="stages">';
  h += '<div class="stage st-src"' + colStyle(0) + '>' + head('SOURCE', w.source ? esc(w.source.file.split('/').pop()) : '') + '<div class="sbody">' + (src ? '<div class="src mono">' + ((fs) => src.map((l, i) => '<div ' + (has.has(i) ? 'data-line="' + i + '"' : 'class="dead"') + ' id="L' + i + '"><span class="ln">' + (w.source.first + i) + '</span>' + forthHtml(l, fs) + '</div>').join(''))({ c: false }) + '</div>'
    + (has.size ? '' : w.firmware ? '<p class="dim note">There is no line map: the word is compiled into the firmware.</p>' : '<p class="dim note">There is no line map: the file was not sent.</p>')
    : '<div class="dim note">' + (w.kind === 'builtin' ? 'primitive (kernel)' + (w.group ? ' · ' + esc(w.group) : '') : w.firmware ? 'Compiled into the firmware (library block).' : 'No source.') + '</div>') + '</div></div>' + grip(0);
  const fcol = r => /^bl/.test(r.ins) && r.forth && !/\s/.test(r.forth) ? '<span class="f" data-row-link="1">' + link(r.forth) + '</span>' : null;
  h += '<div class="stage st-code"' + colStyle(1) + '>' + head('MACHINE CODE', w.rows.length ? 'Thumb-2 · ' + w.rows.length + ' instructions' : '') + '<div class="sbody">' + (w.rows.length
    ? '<div class="code mono">' + w.rows.map((r, i) => { const sp = r.ins.indexOf(' '), mn = sp < 0 ? r.ins : r.ins.slice(0, sp), ar = sp < 0 ? '' : r.ins.slice(sp + 1); return ['o', 'x', 'm', 'i', 'f'].map(c => c === 'f' && fcol(r) ? fcol(r).replace('<span class="f"', '<span class="f" data-row="' + i + '"') : '<span class="' + c + '" data-row="' + i + '">' + esc(c === 'o' ? '+' + r.off : c === 'x' ? r.hex : c === 'm' ? mn : c === 'i' ? ar : r.forth) + '</span>').join(''); }).join('') + '</div>'
    : '<div class="dim note">' + esc(w.why || 'Nothing to decompile.') + '</div>') + '</div></div>' + grip(1);
  h += '<div class="stage st-bytes"' + colStyle(2) + '>' + head('MEMORY', w.dump ? '$' + hex(w.dump.addr) : '') + '<div class="sbody">' + (w.dump ? bytes() : '<div class="dim note">' + esc(w.why || 'Not read.') + '</div>') + '</div></div>';
  h += '</div>';
  document.getElementById('ibody').innerHTML = h;
  fitCols();
  light();
}
// An assembler word (src/asmdoc.js): the part it belongs to, then what it is
const APART = { instruction: 'instruction set', operation: 'assembler operation', internal: 'assembler internal' };
function asmTag(a) {
  const line = a.part === 'instruction' ? 'Compiles one ' + a.mn + ' instruction into the current definition.' : '';
  return '<span class="atag">' + APART[a.part] + '</span> ' + esc(line);
}
// One encoding: its bits, each field in its colour, over an example's bits, and the fields
function encLayout(a, i) {
  const e = a.enc[i], l = a.layout[i], wide = e[2] === 32, code = l.code.split(' ').map(x => parseInt(x, 16));
  let h = '<div class="alay"><div class="alay-h"><b>' + esc(e[1]) + '</b><span class="dim">' + e[2] + ' bits</span><span class="grow"></span>'
    + '<span class="mono">' + esc(l.src) + '</span><span class="dim">compiles</span><span class="mono asm">' + esc(l.text) + '</span></div><div class="alay-b">';
  code.forEach((hw, n) => {
    let num = '', lay = '', ex = '';
    for (let b = 0; b < 16; b++) {
      const at = n * 16 + b, f = l.fields.find(x => at >= x[1] && at < x[1] + x[2]), bit = (hw >> (15 - b)) & 1;
      const c = f ? ' style="--c:var(--m-field-' + f[3] + ')"' : '';
      num += '<span class="dim">' + (15 - b) + '</span>';
      if (!f) lay += '<span class="k">' + l.bits[at] + '</span>';
      else if (f[1] === at) lay += '<span class="f" style="--c:var(--m-field-' + f[3] + ');grid-column:span ' + f[2] + '" title="' + esc(f[0]) + '">' + esc(f[0]) + '</span>';
      ex += '<span class="' + (f ? bit ? 'e1' : 'e0' : 'k dim') + '"' + c + '>' + bit + '</span>';
    }
    const cap = t => '<span class="dim cap">' + t + '</span>';
    h += '<div class="abits mono">' + cap(wide ? (n ? 'second halfword' : 'first halfword') : 'bit') + num + '<span></span>' + cap('layout') + lay + '<span></span>' + cap('example') + ex + '<span class="hw">$' + hw.toString(16).toUpperCase().padStart(4, '0') + '</span></div>';
  });
  if (l.rows.length) h += '<table class="afields">' + l.rows.map(r => '<tr><td><i class="sw" style="background:var(--m-field-' + r[3] + ')"></i></td><td class="mono">' + esc(r[0]) + '</td><td class="dim">' + r[1] + '</td><td>' + esc(r[2]) + '</td></tr>').join('') + '</table>';
  return h + '</div></div>';
}
function encoding(i) {
  document.querySelectorAll('.pickenc tr[data-enc]').forEach(r => r.classList.toggle('on', Number(r.dataset.enc) === i));
  document.getElementById('alayout').innerHTML = encLayout(W.asm, i);
}
function asmOperation(a) {
  const [who, rule] = a.flags || ['Not changed.', {}], list = Object.entries(rule);
  const keep = ['N', 'Z', 'C', 'V'].filter(f => !rule[f]);
  return '<div class="aop"><div><div class="dim">Result</div><div class="mono ares">' + a.result.map(esc).join('<br>') + '</div>'
    + (a.limits.length ? '<div class="dim">Restrictions and notes</div>' + a.limits.map(t => '<p>' + esc(t) + '</p>').join('') : '') + '</div>'
    + '<div><div class="dim">Flags</div><p>' + esc(who) + '</p>' + (list.length ? '<table class="aflags">' + list.map(([f, t]) => '<tr><td class="mono"><b>' + f + '</b></td><td>' + esc(t) + '</td></tr>').join('') + (keep.length ? '<tr><td class="mono"><b>' + keep.join(' ') + '</b></td><td>not changed</td></tr>' : '') + '</table>' : '') + '</div></div>';
}
function asmSections(a) {
  const sect = (t, sub, body) => '<div class="asect"><div class="asect-h"><b>' + t + '</b><span class="dim">' + (sub || '') + '</span></div><div class="asect-b">' + body + '</div></div>';
  const table = (cols, rows) => '<table class="aenc"><tr>' + cols.map(c => '<th>' + c + '</th>').join('') + '</tr>' + rows.map(r => '<tr>' + r.map((v, i) => '<td' + (i === 0 ? ' class="mono asm"' : '') + '>' + esc(String(v)) + '</td>').join('') + '</tr>').join('') + '</table>';
  const use = u => u && u.length ? sect('EXAMPLES', '', '<div class="ause mono"><span class="dim">source</span><span class="dim">compiled</span>' + u.map(([x, y]) => '<span>' + esc(x) + '</span><span class="asm">' + esc(y) + '</span>').join('') + '</div>') : '';
  if (a.part === 'instruction')
    return sect('THE INSTRUCTION: ' + esc(a.mn), 'Thumb-2 · ' + esc(a.group), '<p>' + esc(a.text) + '</p>'
      + '<p class="dim">Encodings, in the order asm.fth tries them. Select one for its layout:</p>'
      + '<table class="aenc pickenc"><tr><th>compiled</th><th>Arm encoding</th><th>bits</th><th>condition</th></tr>'
      + a.enc.map((r, i) => '<tr data-enc="' + i + '"' + (i ? '' : ' class="on"') + '>' + r.map((v, k) => '<td' + (k ? '' : ' class="mono asm"') + '>' + (k ? esc(String(v)) : '<button>' + esc(v) + '</button>') + '</td>').join('') + '</tr>').join('') + '</table>'
      + '<div id="alayout">' + encLayout(a, 0) + '</div>'
      + '<p class="dim">Armv8-M Architecture Reference Manual: ' + a.pages.map(([t, p]) => '<a data-arm="' + esc(t) + '">' + esc(t) + ', page ' + p + '</a>').join(' · ') + '</p>')
      + sect('OPERATION', '', asmOperation(a)) + use(a.use);
  if (a.part === 'operation')
    return sect('FUNCTION', esc(a.group), '<p>' + esc(a.text) + '</p>'
      + (a.produces ? (a.produces.length ? '<p class="dim">Compiles:</p>' + table(['compiled', 'Arm encoding', 'bits'], a.produces) : '<p class="dim">Compiles no instruction.</p>') : ''));
  return sect('FUNCTION', '', '<p>' + esc(a.job) + '</p>' + (a.steps ? '<table class="aenc">' + a.steps.map(([l, t]) => '<tr><td class="mono dim" style="white-space:nowrap">asm.fth:' + esc(l) + '</td><td>' + esc(t) + '</td></tr>').join('') + '</table>' : ''));
}
// A register in the Inspect tab: its value, each bit coloured by field, the fields
// with a Write box each where the field can be written
const FCOL = [1, 2, 3, 4, 5, 6, 7].map(i => 'var(--m-field-' + i + ')');   // media/palette.css
function regView() {
  const r = W, v = r.value;
  document.getElementById('iwidths').hidden = true;
  document.getElementById('iname').textContent = r.name;
  document.getElementById('istack').innerHTML = '$' + hex(r.addr) + (r.page ? '<a class="rds" data-ds="' + esc(r.name) + '">Datasheet, page ' + r.page + '</a>' : '');
  document.getElementById('ihelp').textContent = 'register' + (r.desc ? ' · ' + r.desc : '');
  document.getElementById('ifile').innerHTML = '<a data-goto="' + r.addr + '">Show in Memory</a>';
  const fields = (r.fields || []).slice().sort((a, b) => b[1] - a[1]);
  const colOf = new Map(fields.map((f, i) => [f[0], FCOL[i % FCOL.length]]));
  const fieldAt = n => fields.find(f => n >= f[1] && n < f[1] + f[2]);
  let h = '<div class="rbody">';
  h += '<div class="rval mono">' + (v === null ? '<span class="dim">' + esc(r.why) + '</span>' : '$' + hex(v) + ' <span class="dim">' + (v >>> 0) + '</span>') + '</div>';
  if (v !== null) {
    h += '<div class="rbits mono">';
    for (let n = 31; n >= 0; n--) {
      const f = fieldAt(n), b = (v >>> n) & 1, c = f ? colOf.get(f[0]) : null, w = f && /w/.test(f[3]);
      h += '<div><span class="dim">' + n + '</span><b' + (c ? ' style="background:color-mix(in srgb, ' + c + (b ? ' 85%' : ' 30%') + ', transparent)"' : '') + (w ? ' data-bit="' + n + '" data-v="' + (b ^ 1) + '" title="' + esc(f[0]) + ': click to set bit ' + n + ' to ' + (b ^ 1) + '"' : f ? ' title="' + esc(f[0]) + '"' : '') + '>' + b + '</b></div>';
    }
    h += '</div>';
  }
  if (fields.length) {
    h += '<table class="rfields"><tr><th>field</th><th>bits</th><th>access</th><th>value</th><th>write</th><th></th></tr>';
    fields.forEach((f, i) => {
      const [name, lsb, width, acc, desc] = f;
      const fv = v === null ? null : width === 32 ? v >>> 0 : (v >>> lsb) & ((1 << width) - 1);
      const k = r.fields.indexOf(f);
      h += '<tr><td class="mono"><i class="sw" style="background:' + colOf.get(name) + '"></i>' + esc(name) + '</td><td class="mono dim">' + (width === 1 ? lsb : (lsb + width - 1) + ':' + lsb) + '</td><td class="dim">' + esc(acc) + '</td>'
        + '<td class="mono">' + (fv === null ? '' : fv) + '</td><td>' + (/w/.test(acc) && v !== null ? '<input class="mono" id="fw' + k + '" value="' + fv + '"><button class="btn alt" data-fw="' + k + '">Write</button>' : '') + '</td><td class="dim">' + esc(desc || '') + '</td></tr>';
    });
    h += '</table>';
  }
  h += '</div>';
  document.getElementById('ibody').innerHTML = h;
}
// dragging a grip sets the width of the column to its left; the widths are kept (vs.setState)
document.addEventListener('mousedown', e => {
  const g = e.target.closest('[data-grip]');
  if (!g) return;
  e.preventDefault();
  const i = Number(g.dataset.grip), col = g.previousElementSibling, x0 = e.clientX, w0 = col.getBoundingClientRect().width;
  const all = [...document.querySelectorAll('#ibody .stage')].map(c => Math.round(c.getBoundingClientRect().width));
  const move = m => { const w = Math.max(80, Math.round(w0 + m.clientX - x0)); col.style.flex = '0 0 ' + w + 'px'; all[i] = w; };
  const up = () => { document.removeEventListener('mousemove', move); document.removeEventListener('mouseup', up); st.iw = all; st.iw[2] = null; save(); };
  document.addEventListener('mousemove', move); document.addEventListener('mouseup', up);
});
document.getElementById('iwidths').addEventListener('click', () => { st.iw = null; save(); if (W) inspected(); });
function bytes() {
  const d = W.dump, out = [];
  for (let i = 0; i < d.bytes.length; i += 8) {
    let l = '<span class="a">' + hex(d.addr + i) + '</span>';
    for (let j = i; j < Math.min(i + 8, d.bytes.length); j++) l += '<span id="B' + j + '"' + (j < d.head ? ' class="h"' : '') + '>' + h2(d.bytes[j]) + '</span> ';
    out.push('<div>' + l + '</div>');
  }
  return '<div class="bytes mono">' + out.join('') + '</div>';
}
function light() {
  document.querySelectorAll('#ibody .hl').forEach(e => e.classList.remove('hl'));
  if (!W || !HL) return;
  const rows = W.rows.map((r, i) => i).filter(i => HL.row !== undefined ? i === HL.row : W.rows[i].line === HL.line);
  const line = HL.line !== undefined ? HL.line : W.rows[HL.row] && W.rows[HL.row].line;
  if (line !== null && line !== undefined) { const el = document.getElementById('L' + line); if (el) el.classList.add('hl'); }
  const sel = document.getElementById('isel');
  if (sel && rows.length) {
    const r0 = W.rows[rows[0]], r1 = W.rows[rows[rows.length - 1]], n = r1.addr + r1.n - r0.addr;
    sel.innerHTML = (line !== null && line !== undefined && W.source ? 'Line ' + (W.source.first + line) + ' selected: ' : 'Selected: ') + rows.length + ' instruction' + (rows.length > 1 ? 's' : '')
      + ', <span class="mono">+' + r0.off + '</span> to <span class="mono">+' + (r1.off + r1.n - 1) + '</span>, ' + n + ' bytes at <span class="mono">$' + hex(r0.addr) + '</span>.';
  }
  for (const i of rows) {
    document.querySelectorAll('#ibody [data-row="' + i + '"]').forEach(e => e.classList.add('hl'));
    if (W.dump) {
      const start = W.rows[i].addr - W.dump.addr;
      for (let j = start; j < start + W.rows[i].n; j++) { const b = document.getElementById('B' + j); if (b) b.classList.add('hl'); }
    }
  }
  for (const c of document.querySelectorAll('#ibody .sbody')) reveal(c);
}
// scroll a column so its first and last selected parts are in view (the clicked one stays)
function reveal(c) {
  const hs = c.querySelectorAll('.hl');
  if (!hs.length) return;
  const top = c.getBoundingClientRect().top, a = hs[0].getBoundingClientRect().top - top + c.scrollTop, b = hs[hs.length - 1].getBoundingClientRect().bottom - top + c.scrollTop;
  if (a >= c.scrollTop && b <= c.scrollTop + c.clientHeight) return;
  c.scrollTop = Math.max(0, a - Math.max(24, (c.clientHeight - (b - a)) / 3));
}

window.addEventListener('message', ({ data }) => {
  if (data.mem) return;                    // the Memory tab's: browser.js
  if (data.wgroups) { WG = data.wgroups; if (D) words(); return; }
  if (data.builtins) { BUILT = data.builtins; LAYOUT = data.layout || null; if (D) words(); pboard(); return; }
  if (data.show) { if (data.view) { st.pview = data.view; save(); pview(); } if (data.word) inspect(data.word); else tab(data.show); return; }
  if (data.inspect) { W = data.inspect; HL = null; inspected(); return; }
  if ('pinsread' in data) return;
  if ('pincfg' in data) { CFG = data.pincfg; if (!CFG) S = []; pinRows(); pboard(); pstat(); return; }
  if (data.pinsamp) { const [t, i, o, e] = data.pinsamp; S.push({ t, i, o, e }); while (S.length && S[0].t < t - 62000) S.shift(); return; }
  if (data.live) { const el = document.getElementById('lv-' + data.live.tab); if (el) el.innerHTML = data.live.html; return; }
  if (data.pinsamps) { for (const [t, i, o, e] of data.pinsamps) S.push({ t, i, o, e }); const t = S.length ? S[S.length - 1].t : 0; let k = 0; while (k < S.length && S[k].t < t - 62000) k++; if (k) S.splice(0, k); return; }
  D = data;
  const cn = document.getElementById('conn');
  cn.className = 'pill' + (!D.connected ? ' off' : D.halted ? ' halt' : '');
  cn.innerHTML = '<i></i>' + esc(D.board) + (D.port ? ' · ' + esc(D.port) : '') + (D.connected ? D.halted ? ' · stopped' : '' : ' · not connected');
  memory(); words(); pinRows();
});
// ---- Pins ----
const KORD = { out: 0, in: 1, pwm: 2, periph: 3, none: 4 };
function wins() {
  document.querySelectorAll('[data-win]').forEach(b => b.classList.toggle('on', Number(b.dataset.win) === st.win));
  document.getElementById('pfrom').textContent = '−' + st.win + ' s';
}
function pinRows() {
  const el = document.getElementById('prows');
  document.getElementById('pnote').textContent = 'Source: SIO.GPIO_IN / SIO.GPIO_OUT, read ' + (CFG && CFG.via === 'probe' ? 'through the Debug Probe, while the program runs' : 'through the console, at the ok prompt') + '. Pins used by a peripheral are not traced.';
  if (!CFG || CFG.why) { el.innerHTML = '<div class="empty dim pnote">' + (CFG ? esc(CFG.why) : D && D.connected ? 'Reading…' : 'Not connected.') + '</div>'; return; }
  const ps = CFG.pins.filter(p => st.all || p.kind !== 'none' || st.extra.includes(p.g)).sort((a, b) => KORD[a.kind] - KORD[b.kind] || a.g - b.g);
  el.innerHTML = ps.length ? ps.map(p => {
    let now = '', tr = '<svg viewBox="0 0 1000 40" preserveAspectRatio="none" aria-hidden="true"><path id="tr' + p.g + '" fill="none" style="stroke: ' + (p.kind === 'out' ? 'var(--m-trace-1)' : 'var(--m-trace-2)') + '" stroke-width="2" vector-effect="non-scaling-stroke"></path></svg>';
    if (p.kind === 'out') now = '<button class="dot out" id="d' + p.g + '" data-drive="' + p.g + '" title="GP' + p.g + ': click to toggle"></button>';
    else if (p.kind === 'in') now = '<button class="dot in" id="d' + p.g + '" data-drive="' + p.g + '" title="GP' + p.g + ': click for ' + (p.pull === 'pull-up' ? 'pull-down' : 'pull-up') + '"></button>';
    else if (p.kind === 'pwm') { now = '<span class="dim small">PWM</span>'; tr = '<div class="pwm">' + esc(p.note) + '</div>'; }
    else if (p.kind === 'periph') { now = '<span class="dim small">busy</span>'; tr = '<div class="busy"></div>'; }
    else now = '<span class="dim small" id="d' + p.g + '"></span>';
    return '<div class="pgrid prow"><span class="g">GP' + p.g + '</span><span' + (p.kind === 'periph' || p.kind === 'none' ? ' class="dim"' : '') + '>' + esc(p.text) + '</span><span>' + now + '</span>' + tr + '</div>';
  }).join('') : '<div class="empty dim pnote">No GPIO configured.</div>';
  document.getElementById('pall').textContent = st.all ? 'Show pins in use' : 'Show all ' + CFG.pins.length;
  traces();
}
function traces() {
  if (!CFG || !CFG.pins) return;
  const now = paused && S.length ? S[S.length - 1].t : Date.now(), win = st.win * 1000, from = now - win;
  const vis = S.filter(s => s.t >= from - 2000);
  const x = t => Math.min(1000, Math.max(0, (t - from) / win * 1000)).toFixed(1);
  for (const p of CFG.pins) {
    const path = document.getElementById('tr' + p.g), dot = document.getElementById('d' + p.g);
    if (!path && !dot) continue;
    const lv = s => (((s.e >>> p.g) & 1 ? s.o : s.i) >>> p.g) & 1;
    if (path) {
      let d = '', prev = null, last = null;
      for (const s of vis) {
        const y = lv(s) ? 6 : 34;
        if (!last || s.t - last.t > 1500) d += 'M' + x(s.t) + ' ' + y;
        else if (y !== prev) d += 'H' + x(s.t) + 'V' + y;
        prev = y; last = s;
      }
      if (last) d += 'H' + x(Math.min(now, last.t + 1500));
      path.setAttribute('d', d);
    }
    if (dot && S.length) {
      const hi = lv(S[S.length - 1]);
      dot.classList.toggle('hi', !!hi);
      if (p.kind === 'none') dot.textContent = hi ? 'high' : 'low';
    }
  }
  blevels();
}
document.getElementById('ppause').addEventListener('click', e => { paused = !paused; e.target.textContent = paused ? 'Resume' : 'Pause'; vs.postMessage({ pause: paused }); });
document.getElementById('pall').addEventListener('click', () => { st.all = !st.all; save(); pinRows(); });
const pnew = document.getElementById('pnew');
document.getElementById('padd').addEventListener('click', () => { pnew.hidden = false; pnew.focus(); });
pnew.addEventListener('keydown', e => {
  if (e.key === 'Escape') { pnew.hidden = true; return; }
  if (e.key !== 'Enter') return;
  const g = parseInt(pnew.value.replace(/^\s*gp/i, ''), 10);
  if (CFG && CFG.pins && CFG.pins.some(p => p.g === g)) { st.extra = [...new Set([...st.extra, g])]; save(); pinRows(); pnew.value = ''; pnew.hidden = true; }
  else pnew.select();
});
setInterval(() => { if (st.tab === 'Pins' && !paused) traces(); }, 100);

// ---- Analog, PWM, Buses: drawn by the extension (periphview.js); the choices sent to it ----
let arun = false;
function lvSend() {
  document.querySelectorAll('[data-ach]').forEach(b => b.classList.toggle('on', st.adcOn.includes(Number(b.dataset.ach))));
  document.querySelectorAll('[data-awin]').forEach(b => b.classList.toggle('on', Number(b.dataset.awin) === st.awin));
  document.getElementById('arun').textContent = arun ? 'Stop' : 'Start';
  document.getElementById('pwmall').textContent = st.pwmAll ? 'Show slices in use' : 'Show all 12';
  vs.postMessage({ lv: { on: st.adcOn, win: st.awin, all: st.pwmAll, run: arun } });
}
document.getElementById('achs').addEventListener('click', e => { const b = e.target.closest('[data-ach]'); if (!b) return; const n = Number(b.dataset.ach); st.adcOn = st.adcOn.includes(n) ? st.adcOn.filter(x => x !== n) : [...st.adcOn, n].sort(); save(); lvSend(); });
document.querySelectorAll('[data-awin]').forEach(b => b.addEventListener('click', () => { st.awin = Number(b.dataset.awin); save(); lvSend(); }));
document.getElementById('arun').addEventListener('click', () => { arun = !arun; lvSend(); });
document.getElementById('pwmall').addEventListener('click', () => { st.pwmAll = !st.pwmAll; save(); lvSend(); });
lvSend();
wins();

// ---- Pins: the board ----
function pview() {
  document.querySelectorAll('[data-pview]').forEach(b => b.classList.toggle('on', b.dataset.pview === st.pview));
  document.getElementById('pv-Traces').hidden = st.pview !== 'Traces';
  document.getElementById('pv-Board').hidden = st.pview !== 'Board';
  document.getElementById('pctl').style.display = st.pview === 'Traces' ? '' : 'none';
  document.getElementById('phint').textContent = st.pview === 'Traces'
    ? 'output: click to toggle · input: click to swap pull'
    : 'output: click to toggle';
}
// "5 pins set up"
function pstat() {
  const el = document.getElementById('pstat');
  if (!CFG || !CFG.pins) { el.textContent = ''; return; }
  const n = CFG.pins.filter(p => pkind(p) !== 'none').length;
  el.textContent = n + ' pin' + (n === 1 ? '' : 's') + ' set up';
}
const pinNo = g => { const k = LAYOUT.left.indexOf(g); return k >= 0 ? k + 1 : 40 - LAYOUT.right.indexOf(g); };
const lastLevel = g => { const s = S[S.length - 1]; return s ? ((((s.e >>> g) & 1 ? s.o : s.i) >>> g) & 1) : null; };
const duty = x => { const m = /duty (\d+) %/.exec(x.note || ''); return m ? ' · ' + m[1] + ' %' : ''; };
function fnText(x) {
  const names = (CFG.names && CFG.names[x.g]) || [];
  if (x.kind === 'out') return 'out' + (names.length ? ' · ' + names.join(', ') : '');
  if (x.kind === 'pwm') return x.text.replace(/^out · /, '') + duty(x);
  return x.kind === 'none' ? '' : x.text;
}
// pin kinds as the board view colours them
function pkind(x) {
  if (!x) return 'none';
  if (x.kind === 'periph' && /^ADC/.test(x.text)) return 'adc';
  return x.kind;
}
function pboard() {
  const el = document.getElementById('pv-Board');
  if (!LAYOUT) { el.innerHTML = ''; return; }
  if (!CFG || CFG.why) { el.innerHTML = '<div class="empty dim pnote">' + (CFG ? esc(CFG.why) : D && D.connected ? 'Reading…' : 'Not connected.') + '</div>'; return; }
  const by = new Map(CFG.pins.map(p => [p.g, p]));
  if (st.pin === null || st.pin === undefined || !by.has(st.pin)) {   // a pin to show: the first output, else the first set up
    const f = CFG.pins.find(p => p.kind === 'out') || CFG.pins.find(p => p.kind !== 'none');
    st.pin = f ? f.g : null;
  }
  const pin = (p, side, k) => {
    const num = side === 'l' ? k + 1 : 40 - k;
    if (typeof p !== 'number') {
      const c = /GND/.test(p) ? 'gnd' : 'pwr';
      return '<div class="bp pw ' + side + '"><span class="bn">' + num + '</span><span class="badge name ' + c + '">' + esc(p) + '</span><span class="bf"></span></div>';
    }
    const x = by.get(p), kind = pkind(x), set = kind !== 'none';
    const fn = x && set ? '<span class="badge fn ' + kind + '">' + esc(fnText(x)) + '</span>' : '';
    return '<div class="bp ' + side + (st.pin === p ? ' sel' : '') + '" data-pin="' + p + '"><span class="bn">' + num + '</span>'
      + '<span class="badge name ' + kind + '" id="b' + p + '"' + (kind === 'out' ? ' data-drive="' + p + '" title="GP' + p + ': click to toggle"' : '') + '>GP' + p + '</span>'
      + fn + '<span class="bf"></span></div>';
  };
  const key = (c, t) => '<span><span class="badge sw ' + c + '"></span>' + t + '</span>';
  el.innerHTML = '<div class="bbody"><div class="bwrap"><div class="bgrid"><div class="bcol">' + LAYOUT.left.map((p, k) => pin(p, 'l', k)).join('') + '</div>'
    + photo(by)
    + '<div class="bcol">' + LAYOUT.right.map((p, k) => pin(p, 'r', k)).join('') + '</div></div></div>'
    + '<aside class="baside"><div id="pcard"></div></aside></div>'
    + '<div class="bkey">' + key('out hi', 'output, high') + key('out', 'output, low') + key('in hi', 'input, high') + key('in', 'input, low') + key('pwm', 'PWM')
    + key('periph', 'UART, SPI, I2C') + key('adc', 'analogue') + key('none', 'not set up') + key('gnd', 'ground') + key('pwr', 'power, control')
    + '<span class="dim">Click a pin to show it. Click an output to toggle it.</span></div>';
  pcard(); blevels();
}
function pcard() {
  const el = document.getElementById('pcard');
  if (!el) return;
  const x = CFG && CFG.pins && CFG.pins.find(p => p.g === st.pin);
  if (!x) { el.innerHTML = '<div class="card"><b>Pin</b><div class="dim note">None selected.</div></div>'; return; }
  const names = (CFG.names && CFG.names[x.g]) || [];
  const fs = (LAYOUT.funcs && LAYOUT.funcs[x.g]) || [];
  const row = (k, v) => '<div class="row"><span class="dim">' + k + '</span><span>' + v + '</span></div>';
  const sio = x.kind === 'out' || x.kind === 'in';
  let h = '<div class="card pcard"><div class="phd"><span class="big">GP' + x.g + '</span><span class="dim">physical pin ' + pinNo(x.g) + '</span><span class="grow"></span>' + (sio ? '<span id="plv"></span>' : '') + '</div>';
  h += row('function', x.fsel === 31 || x.kind === 'none' ? 'not set up' : esc((fs[x.fsel] || x.text) + (x.fsel !== undefined ? ' (F' + x.fsel + ')' : '')));
  if (sio) h += row('direction', x.kind === 'out' ? 'output' : 'input');
  if (sio) h += row('pull', esc(x.pull === 'floating' ? 'none' : x.pull || '—'));
  if (sio && x.drive) h += row('drive', esc(x.drive + (x.slew ? ' · slew ' + x.slew : '')));
  if (sio && x.ie !== undefined) h += row('input', x.ie ? 'enabled' + (x.schmitt ? ', Schmitt' : '') : 'disabled');
  if (x.kind === 'pwm') h += row('PWM', esc(x.note || ''));
  if (names.length) h += row('used by', names.map(n => '<a class="mono" data-inspect="' + esc(n) + '">' + esc(n) + '</a>' + (CFG.at && CFG.at[n] ? ' <a class="dim" data-source="' + esc(n) + '">' + esc(CFG.at[n].split('/').pop()) + '</a>' : '')).join(' '));
  h += '<div class="acts">' + (x.kind === 'out' ? '<button class="btn" data-drive="' + x.g + '">Toggle</button>' : x.kind === 'in' ? '<button class="btn" data-drive="' + x.g + '">Swap pull</button>' : '')
    + (names.length ? '<button class="btn alt" data-source="' + esc(names[0]) + '">Open in code</button>' : '')
    + '<button class="btn alt" data-ctrl="' + x.g + '">Registers</button><button class="btn alt" data-trace="' + x.g + '">Trace</button></div>';
  if (sio) h += '<div class="forth mono">' + x.g + (x.kind === 'out' ? ' GPIO.TOGGLE' : ' GPIO.READ .') + '</div>';
  if (fs.length) h += '<div><b>Functions</b> <span class="dim">FUNCSEL</span><div class="fns">'
    + fs.map((f, i) => f ? '<span class="dim mono">F' + i + '</span><span' + (i === x.fsel ? ' class="now"' : '') + '>' + esc(f) + (i === x.fsel ? '  ← now' : '') + '</span>' : '').join('') + '</div></div>';
  h += '<div class="dim note">RP2350 datasheet §9.4, <a data-ds="541">page 540</a></div></div>';
  el.innerHTML = h;
  blevels();
}
// The board: Raspberry Pi's photo of the Pico 2 (media/pico-2.png, CC BY-SA 4.0), scaled so
// its pads (x 419 and 585, y 126 + 22.34 a pin, in the 1000 x 667 photo) meet the 28 px rows,
// with each pad marked as its pin is set up.
function photo(by) {
  const sc = 28 / 22.34, top = 13, X0 = 404;
  const mark = (p, side, k) => {
    if (typeof p !== 'number') return '';
    const x = by.get(p), kind = pkind(x);
    const cx = ((side === 'l' ? 419 : 585) - X0) * sc, cy = top + 28 * k;
    return '<span class="pad ' + kind + (st.pin === p ? ' sel' : '') + '" id="m' + p + '" data-pin="' + p + '" style="left:' + cx.toFixed(1) + 'px;top:' + cy + 'px" title="GP' + p + '"></span>';
  };
  return '<div class="photo" style="width:' + ((598 - X0) * sc).toFixed(0) + 'px;background-size:' + (1000 * sc).toFixed(0) + 'px auto;background-position:' + (-X0 * sc).toFixed(1) + 'px ' + (-(126 * sc - top)).toFixed(1) + 'px">'
    + LAYOUT.left.map((p, k) => mark(p, 'l', k)).join('') + LAYOUT.right.map((p, k) => mark(p, 'r', k)).join('')
    + '<span class="credit">Photo: Raspberry Pi Ltd, CC BY-SA 4.0</span></div>';
}
function blevels() {
  if (!CFG || !CFG.pins || st.pview !== 'Board') return;
  for (const x of CFG.pins) {
    const d = document.getElementById('b' + x.g), lv = lastLevel(x.g);
    if (d && (x.kind === 'out' || x.kind === 'in')) d.classList.toggle('hi', lv === 1);
    const m = document.getElementById('m' + x.g);
    if (m && (x.kind === 'out' || x.kind === 'in')) m.classList.toggle('hi', lv === 1);
    if (x.g === st.pin) { const e = document.getElementById('plv'); if (e) { e.textContent = lv === null ? '—' : lv ? 'high' : 'low'; e.style.color = lv ? (x.kind === 'out' ? 'var(--accent)' : 'var(--m-trace-2)') : ''; } }
  }
}
pview();

if (st.tab === 'Browser') st.tab = 'Memory';           // a name used before 0.6.3
tab(st.tab);
if (st.tab === 'Inspect' && st.word) inspect(st.word);
vs.postMessage({ ready: true });
