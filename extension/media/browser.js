// browser.js - the Overview's Memory tab: the memory browser. src/memory.js draws
// its parts (map, rows, pinned cells, address info) and sends them as {mem: ...};
// this page sends what was clicked back as {mem: ...}. Loaded after overview.js,
// whose vs (the VS Code API) it shares.
(() => {
  const $ = id => document.getElementById(id);
  const pane = $('t-Memory');
  const send = m => vs.postMessage({ mem: m });
  const last = {};
  let editing = null;

  $('bgo').onclick = () => send({ go: $('btext').value });
  $('btext').onkeydown = e => { if (e.key === 'Enter') send({ go: $('btext').value }); };
  $('bprev').onclick = () => send({ page: -1 });
  $('bnext').onclick = () => send({ page: 1 });
  $('blive').onchange = () => send({ live: $('blive').checked });

  pane.addEventListener('click', e => {
    const t = e.target.closest('[data-area],[data-goto],[data-lens],[data-inspect],[data-pin],[data-unpin],[data-copy],[data-source]');
    if (!t) return;
    if (t.dataset.area) return send({ area: t.dataset.area });
    if (t.dataset.copy !== undefined) { send({ copy: Number(t.dataset.copy) }); t.textContent = 'Copied'; setTimeout(() => { t.textContent = 'Copy address'; }, 1200); return; }
    if (t.dataset.source !== undefined) return vs.postMessage({ source: t.dataset.source });
    if (t.dataset.inspect !== undefined) return inspect(t.dataset.inspect);       // overview.js: the Inspect tab
    if (t.dataset.pin !== undefined) return send({ pin: Number(t.dataset.pin) });
    if (t.dataset.unpin !== undefined) return send({ unpin: Number(t.dataset.unpin) });
    if (t.dataset.goto !== undefined) { if (t.dataset.lens) send({ lens: t.dataset.lens, quiet: true }); return send({ goto: Number(t.dataset.goto) }); }
    if (t.dataset.lens) return send({ lens: t.dataset.lens });
  });

  // double-click a value to write a new one
  pane.addEventListener('dblclick', e => {
    const t = e.target.closest('[data-edit]');
    if (!t || editing) return;
    editing = t;
    const was = t.innerHTML, i = document.createElement('input');
    i.value = t.textContent.trim().split(' ')[0]; i.style.width = '9em';
    t.innerHTML = ''; t.appendChild(i); i.focus(); i.select();
    const done = ok => { if (!editing) return; const v = i.value; editing = null; if (ok) send({ edit: Number(t.dataset.edit), value: v }); else t.innerHTML = was; };
    i.onkeydown = k => { if (k.key === 'Enter') done(true); if (k.key === 'Escape') done(false); };
    i.onblur = () => done(false);
  });

  window.addEventListener('message', ({ data }) => {
    const m = data.mem;
    if (!m) return;
    if (m.text !== undefined && document.activeElement !== $('btext')) $('btext').value = m.text;
    if (m.text) { MEMTEXT = m.text; record(); }        // overview.js: Back and Forward
    const lens = [...$('blens').querySelectorAll('button')];
    if (m.lens) lens.forEach(b => b.classList.toggle('on', b.dataset.lens === m.lens));
    if (m.nocode !== undefined) lens.forEach(b => { b.disabled = m.nocode && b.dataset.lens === 'code'; b.title = b.disabled ? 'no code in this region' : ''; });
    if (m.live !== undefined) { $('blive').checked = m.live; $('blivet').textContent = 'Live'; }
    const put = (id, h) => { if (h !== undefined && last[id] !== h) { last[id] = h; $(id).innerHTML = h; } };
    put('bmapv', m.map);
    if (m.status !== undefined) { $('bstatus').textContent = m.status; $('bstatus').className = m.bad ? 'bad' : 'meta'; }
    if (editing) return;
    put('bpins', m.pins); put('bmain', m.main); put('binfo', m.info);
  });
  send({ draw: true });             // the page is new: ask for what to show
})();
