// My desk front end. Talks to the backend in server.js through /api.
{
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);

let S = { tasks: [], links: [], notes: [] };

/* ---------- backend connection ---------- */
const syncState = (cls, txt) => { $('#sync').className = 'sync ' + cls; $('#syncT').textContent = txt; };
let pending = 0;
async function api(method, path, body) {
  pending++; syncState('busy', 'Saving…');
  try {
    const r = await fetch('/api' + path, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined
    });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.statusText);
    const data = r.status === 204 ? null : await r.json();
    if (--pending === 0) syncState('ok', 'Saved to server');
    return data;
  } catch (e) {
    pending = Math.max(0, pending - 1);
    syncState('', "Couldn't reach the server");
    toast("Couldn't save: " + e.message);
    throw e;
  }
}

/* ---------- clock + greeting ---------- */
const hello=()=>{const h=new Date().getHours(),left=S.tasks.filter(t=>!t.done).length;$('#hi').textContent=(h<5?'Working late?':h<12?'Good morning.':h<17?'Good afternoon.':'Good evening.')+' '+(left?left+(left===1?' task':' tasks')+' left on today\'s list.':'Nothing left on today\'s list.');};
const tick = () => {hello();
  const d = new Date(), h = d.getHours();
  $('#time').textContent = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  $('#date').textContent = d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
  };
tick(); setInterval(tick, 15000);

/* ---------- toast + undo ---------- */
let undoFn = null, tTimer;
const toast = (msg, fn) => {
  undoFn = fn; $('#toastT').textContent = msg; $('#undo').style.display = fn ? '' : 'none';
  $('#toast').classList.add('show'); clearTimeout(tTimer);
  tTimer = setTimeout(() => $('#toast').classList.remove('show'), 4500);
};
$('#undo').onclick = () => { if (undoFn) undoFn(); undoFn = null; $('#toast').classList.remove('show'); };

/* ---------- Today ---------- */
const C = 2 * Math.PI * 36; $('#arc').style.strokeDasharray = C;
const meter = () => {
  const n = S.tasks.length, d = S.tasks.filter(t => t.done).length, p = n ? Math.round(d / n * 100) : 0;
  $('#arc').style.strokeDashoffset = C * (1 - p / 100); $('#pct').textContent = p + '%';
  $('#sum').textContent = `${d} of ${n} ${n === 1 ? 'task' : 'tasks'} done`;
  const nx = S.tasks.find(t => !t.done);
  $('#next').classList.toggle('done', !nx);
  $('#nextT').textContent = nx ? nx.t : (n ? 'All done. Nice work.' : 'Nothing planned yet. Add a task below.');hello();
};
const check = '<svg viewBox="0 0 16 16"><path d="M3 8.5l3.2 3L13 4.5"/></svg>';
const ICON_X='<svg class="i" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>';
const ICON_PIN='<svg class="i" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.8l1.9 3.9 4.3.6-3.1 3 .7 4.3L8 11.6l-3.8 2 .7-4.3-3.1-3 4.3-.6z"/></svg>';
const renderTasks = () => {
  $('#tasks').innerHTML = S.tasks.length ? S.tasks.map((t, i) =>
    `<li data-id="${esc(t.id)}" class="${t.done ? 'done' : ''}"><button class="chk" aria-label="Mark done"><i>${check}</i></button><span class="tt">${esc(t.t)}</span><button class="x" aria-label="Delete task">${ICON_X}</button></li>`
  ).join('') : '<div class="empty">A clear desk. Add your first task.</div>';
  meter();
};
$('#tForm').onsubmit = e => {
  e.preventDefault();
  const v = $('#tIn').value.trim(); if (!v) return;
  const t = { id: uid(), t: v, done: false };
  S.tasks.push(t); $('#tIn').value = ''; renderTasks();
  api('POST', '/tasks', t).catch(() => {});
};
$('#tasks').onclick = e => {
  const li = e.target.closest('li'); if (!li) return;
  const t = S.tasks.find(x => x.id === li.dataset.id); if (!t) return;
  if (e.target.closest('.chk')) {
    t.done = !t.done; li.classList.toggle('done', t.done); meter();
    api('PATCH', '/tasks/' + t.id, { done: t.done }).catch(() => {});
  } else if (e.target.closest('.x')) {
    const i = S.tasks.indexOf(t); li.classList.add('out');
    setTimeout(() => {
      S.tasks.splice(i, 1); renderTasks();
      api('DELETE', '/tasks/' + t.id).catch(() => {});
      toast('Task deleted', () => { S.tasks.splice(i, 0, t); renderTasks(); api('POST', '/tasks', { ...t, index: i }).catch(() => {}); });
    }, 280);
  } else if (e.target.closest('.tt') && !li.querySelector('.tt input')) {
    const sp = li.querySelector('.tt');
    sp.innerHTML = `<input value="${esc(t.t)}" aria-label="Edit task">`;
    const inp = sp.firstChild; inp.focus(); inp.select();
    const done = () => {
      const v = inp.value.trim(), changed = v && v !== t.t;
      if (changed) t.t = v;
      renderTasks();
      if (changed) api('PATCH', '/tasks/' + t.id, { t: v }).catch(() => {});
    };
    inp.onblur = done;
    inp.onkeydown = k => { if (k.key === 'Enter') inp.blur(); if (k.key === 'Escape') { inp.value = t.t; inp.blur(); } };
  }
};
$('#clearDone').onclick = () => {
  const old = S.tasks.slice(), n = old.filter(t => t.done).length; if (!n) return;
  S.tasks = S.tasks.filter(t => !t.done); renderTasks();
  api('DELETE', '/tasks?done=true').catch(() => {});
  toast(`Cleared ${n} finished ${n === 1 ? 'task' : 'tasks'}`, () => { S.tasks = old; renderTasks(); api('PUT', '/tasks', old).catch(() => {}); });
};

/* ---------- Quick links ---------- */
const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return u; } };
const renderLinks = () => {
  $('#links').innerHTML = S.links.length ? S.links.map((l, i) =>
    `<a class="link" href="${/^https:\/\//i.test(l.url) ? esc(l.url) : '#'}" target="_blank" rel="noopener" data-id="${esc(l.id)}"><span class="ic">${esc((l.name[0] || '?').toUpperCase())}</span><div><b>${esc(l.name)}</b><small>${esc(host(l.url))}</small></div><button class="x" aria-label="Remove link">${ICON_X}</button></a>`
  ).join('') : '<div class="empty" style="grid-column:1/-1">No links yet.</div>';
};
$('#links').onclick = e => {
  const x = e.target.closest('.x'); if (!x) return; e.preventDefault();
  const id = x.closest('.link').dataset.id, i = S.links.findIndex(l => l.id === id), l = S.links[i];
  S.links.splice(i, 1); renderLinks();
  api('DELETE', '/links/' + id).catch(() => {});
  toast('Link removed', () => { S.links.splice(i, 0, l); renderLinks(); api('POST', '/links', { ...l, index: i }).catch(() => {}); });
};
$('#lForm').onsubmit = e => {
  e.preventDefault();
  let u = $('#lUrl').value.trim(); if (!u) return;
  u = 'https://' + u.replace(/^[a-z]+:\/\//i, '');
  const n = $('#lName').value.trim() || host(u).split('.')[0];
  const l = { id: uid(), name: n.charAt(0).toUpperCase() + n.slice(1), url: u };
  S.links.push(l); $('#lName').value = $('#lUrl').value = ''; renderLinks();
  api('POST', '/links', l).catch(() => {});
};

/* ---------- Notes ---------- */
const ago = t => {
  const m = Math.round((Date.now() - t) / 6e4); if (m < 1) return 'just now'; if (m < 60) return m + ' min ago';
  const h = Math.round(m / 60); if (h < 24) return h + ' h ago';
  const d = Math.round(h / 24); return d === 1 ? 'yesterday' : d + ' days ago';
};
const renderNotes = () => {
  const q = $('#nSearch').value.trim().toLowerCase();
  const list = S.notes.filter(n => n.text.toLowerCase().includes(q)).sort((a, b) => (b.pin ? 1 : 0) - (a.pin ? 1 : 0) || b.at - a.at);
  $('#notes').innerHTML = list.length ? list.map((n, i) =>
    `<div class="note${n.pin ? ' pin' : ''}" data-id="${esc(n.id)}">${esc(n.text)}<footer><span>${ago(n.at)}</span><div><button class="x pinb${n.pin ? ' on' : ''}" aria-label="${n.pin ? 'Unpin' : 'Pin'} note">${ICON_PIN}</button><button class="x del" aria-label="Delete note">${ICON_X}</button></div></footer></div>`
  ).join('') : `<div class="empty" style="column-span:all">${q ? 'No notes match.' : 'Nothing jotted down yet.'}</div>`;
};
$('#nForm').onsubmit = e => {
  e.preventDefault();
  const v = $('#nIn').value.trim(); if (!v) return;
  const n = { id: uid(), text: v, at: Date.now(), pin: false };
  S.notes.push(n); $('#nIn').value = ''; renderNotes();
  api('POST', '/notes', n).catch(() => {});
};
$('#nIn').onkeydown = e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) $('#nForm').requestSubmit(); };
$('#nSearch').oninput = renderNotes;
$('#notes').onclick = e => {
  const b = e.target.closest('.x'); if (!b) return;
  const id = b.closest('.note').dataset.id, i = S.notes.findIndex(n => n.id === id), n = S.notes[i];
  if (b.classList.contains('pinb')) {
    n.pin = !n.pin; api('PATCH', '/notes/' + id, { pin: n.pin }).catch(() => {});
  } else {
    S.notes.splice(i, 1); api('DELETE', '/notes/' + id).catch(() => {});
    toast('Note deleted', () => { S.notes.splice(i, 0, n); renderNotes(); api('POST', '/notes', { ...n, index: i }).catch(() => {}); });
  }
  renderNotes();
};

/* ---------- Tool: unit converter ---------- */
const U = {
  Length: { mm: .001, cm: .01, m: 1, km: 1000, in: .0254, ft: .3048, yd: .9144, mi: 1609.344 },
  Weight: { g: 1, kg: 1000, oz: 28.3495, lb: 453.592 },
  Volume: { ml: 1, l: 1000, tsp: 4.92892, tbsp: 14.7868, cup: 240, 'fl oz': 29.5735 },
  Temperature: { '°C': 1, '°F': 1, K: 1 }
};
const pre = { Length: ['km', 'mi'], Weight: ['kg', 'lb'], Volume: ['cup', 'ml'], Temperature: ['°C', '°F'] };
let cat = 'Length';
const nice = v => Math.abs(v) >= 1e6 || (Math.abs(v) < 1e-3 && v !== 0) ? v.toExponential(3) : (+v.toFixed(4)).toLocaleString(undefined, { maximumFractionDigits: 4 });
const toC = (v, u) => u === '°F' ? (v - 32) * 5 / 9 : u === 'K' ? v - 273.15 : v;
const fromC = (v, u) => u === '°F' ? v * 9 / 5 + 32 : u === 'K' ? v + 273.15 : v;
const conv = () => {
  const v = parseFloat($('#cVal').value), f = $('#cFrom').value, t = $('#cTo').value;
  if (isNaN(v)) { $('#cOut').innerHTML = ''; return; }
  const r = cat === 'Temperature' ? fromC(toC(v, f), t) : v * U[cat][f] / U[cat][t];
  $('#cOut').innerHTML = `${esc(nice(r))} <small>${esc(t)}</small>`;
};
const setCat = c => {
  cat = c;
  const opts = Object.keys(U[c]).map(u => `<option>${esc(u)}</option>`).join('');
  $('#cFrom').innerHTML = opts; $('#cTo').innerHTML = opts;
  $('#cFrom').value = pre[c][0]; $('#cTo').value = pre[c][1];
  $('#cats').innerHTML = Object.keys(U).map(k => `<button type="button" class="${k === c ? 'on' : ''}">${k}</button>`).join('');
  conv();
};
$('#cats').onclick = e => { if (e.target.tagName === 'BUTTON') setCat(e.target.textContent); };
$('#cVal').oninput = conv; $('#cFrom').onchange = conv; $('#cTo').onchange = conv;
$('#swap').onclick = () => { const f = $('#cFrom').value; $('#cFrom').value = $('#cTo').value; $('#cTo').value = f; conv(); };
setCat('Length');

/* ---------- Tool: recipe scaler ---------- */
const UNI = { '½': .5, '⅓': 1 / 3, '⅔': 2 / 3, '¼': .25, '¾': .75, '⅛': .125 };
const parseQ = line => {
  let m;
  if ((m = line.match(/^\s*(\d+)\s+(\d+)\/(\d+)\s*(.*)$/))) return [+m[1] + m[2] / m[3], m[4]];
  if ((m = line.match(/^\s*(\d+)\/(\d+)\s*(.*)$/))) return [m[1] / m[2], m[3]];
  if ((m = line.match(/^\s*(\d+(?:\.\d+)?)\s*([½⅓⅔¼¾⅛])?\s*(.*)$/))) return [+m[1] + (m[2] ? UNI[m[2]] : 0), m[3]];
  if ((m = line.match(/^\s*([½⅓⅔¼¾⅛])\s*(.*)$/))) return [UNI[m[1]], m[2]];
  return [null, line.trim()];
};
const frac = n => {
  const w = Math.floor(n), r = n - w;
  const F = [[0, ''], [.125, '⅛'], [.25, '¼'], [1 / 3, '⅓'], [.5, '½'], [2 / 3, '⅔'], [.75, '¾'], [1, '']];
  let best = F[0]; for (const f of F) if (Math.abs(r - f[0]) < Math.abs(r - best[0])) best = f;
  if (Math.abs(r - best[0]) > .04) return (+n.toFixed(2)).toString();
  const W = best[0] === 1 ? w + 1 : w;
  return (W ? W : '') + (best[1] && W ? ' ' : '') + best[1] || '0';
};
const scale = () => {
  const a = +$('#sFrom').value, b = +$('#sTo').value, k = a > 0 && b > 0 ? b / a : 1;
  const lines = $('#ing').value.split('\n').filter(l => l.trim());
  $('#scaled').innerHTML = lines.length
    ? `<li class="mute">×${esc(+k.toFixed(2))} for ${esc(b || a)} servings</li>` + lines.map(l => { const [q, rest] = parseQ(l); return `<li>${q === null ? '' : `<b>${esc(frac(q * k))}</b> `}${esc(rest)}</li>`; }).join('')
    : '<li class="mute">Paste ingredients above, one per line.</li>';
};
['#sFrom', '#sTo', '#ing'].forEach(s => $(s).addEventListener('input', scale));
scale();

/* ---------- load from the backend ---------- */
const renderAll = () => { renderTasks(); renderLinks(); renderNotes(); };
$('#reset').onclick = async () => {
  try { S = await api('POST', '/reset'); renderAll(); toast('Sample content restored'); } catch (e) {}
};
async function load() {
  try {
    const r = await fetch('/api/desk');
    if (!r.ok) throw new Error(r.statusText);
    S = await r.json();
    syncState('ok', 'Connected to server');
  } catch (e) {
    syncState('', 'Server offline. Run: npm start');
  }
  renderAll();
}
load();
setInterval(renderNotes, 60000);
}
