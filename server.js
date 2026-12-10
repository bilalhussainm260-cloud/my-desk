// My desk backend server.
// Plain Node.js, no packages needed. Serves the website from /public
// and stores tasks, links and notes in data.json through a small REST API.
//
//   GET    /api/desk               -> { tasks, links, notes }
//   GET    /api/:list              -> all items in a list (tasks | links | notes)
//   POST   /api/:list              -> add an item (optional "index" to insert at a position)
//   PUT    /api/:list              -> replace the whole list (used by undo)
//   PATCH  /api/:list/:id          -> change some fields of one item
//   DELETE /api/:list/:id          -> delete one item
//   DELETE /api/tasks?done=true    -> clear all finished tasks
//   POST   /api/reset              -> restore the sample content

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, 'public');
// In Docker this points into a volume (/app/data/data.json) so data survives container restarts.
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, 'data.json');
fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });

/* ---------- data storage ---------- */
const id = () => crypto.randomBytes(5).toString('hex');
const sample = () => ({
  tasks: [
    { id: id(), t: 'Reply to the IT ticket about VPN access', done: true },
    { id: id(), t: 'Finish the weekly report', done: false },
    { id: id(), t: 'Call the bank before 5', done: false },
    { id: id(), t: '30 minutes of reading', done: false },
    { id: id(), t: 'Clean the laptop fan vents', done: true }
  ],
  links: [
    { id: id(), name: 'Gmail', url: 'https://mail.google.com' },
    { id: id(), name: 'YouTube', url: 'https://youtube.com' },
    { id: id(), name: 'GitHub', url: 'https://github.com' },
    { id: id(), name: 'Calendar', url: 'https://calendar.google.com' },
    { id: id(), name: 'Maps', url: 'https://maps.google.com' },
    { id: id(), name: 'Wikipedia', url: 'https://wikipedia.org' }
  ],
  notes: [
    { id: id(), text: 'Gift idea for mum: a small herb garden kit.', at: Date.now() - 36e5 * 5, pin: true },
    { id: id(), text: 'Wi-Fi at the café: guest / sunrise42', at: Date.now() - 864e5, pin: false },
    { id: id(), text: 'Book to read next\n"The Pragmatic Programmer"', at: Date.now() - 864e5 * 3, pin: false }
  ]
});

let db;
try {
  db = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
} catch {
  db = sample();
  persist();
  console.log('Created data.json with sample content');
}

// Write to a temp file first, then rename, so a crash never leaves half a file.
function persist() {
  const tmp = DATA_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DATA_FILE);
}

/* ---------- validation: only keep known fields of the right type ---------- */
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : undefined);
const clean = {
  tasks: (b, old = {}) => ({
    id: old.id || str(b.id, 40) || id(),
    t: str(b.t, 500) ?? old.t,
    done: typeof b.done === 'boolean' ? b.done : !!old.done
  }),
  links: (b, old = {}) => {
    let url = str(b.url, 2000) ?? old.url;
    if (url && !/^https:\/\//i.test(url)) url = 'https://' + url.replace(/^[a-z]+:\/\//i, '');
    return { id: old.id || str(b.id, 40) || id(), name: str(b.name, 60) ?? old.name, url };
  },
  notes: (b, old = {}) => ({
    id: old.id || str(b.id, 40) || id(),
    text: str(b.text, 5000) ?? old.text,
    at: Number.isFinite(b.at) ? b.at : old.at || Date.now(),
    pin: typeof b.pin === 'boolean' ? b.pin : !!old.pin
  })
};
const required = { tasks: 't', links: 'url', notes: 'text' };

/* ---------- helpers ---------- */
function send(res, status, data) {
  if (status === 204) { res.writeHead(204); return res.end(); }
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', c => {
      raw += c;
      if (raw.length > 1e6) { reject(new Error('Body too large')); req.destroy(); }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch { reject(new Error('Invalid JSON')); }
    });
  });
}

/* ---------- API ---------- */
async function handleApi(req, res, url) {
  const parts = url.pathname.split('/').filter(Boolean).slice(1); // drop "api"
  const [list, itemId] = parts;
  const m = req.method;

  if (list === 'desk' && m === 'GET') return send(res, 200, db);
  if (list === 'reset' && m === 'POST') { db = sample(); persist(); return send(res, 200, db); }
  if (!clean[list]) return send(res, 404, { error: 'Unknown list' });

  const items = db[list];
  const body = m === 'GET' || m === 'DELETE' ? {} : await readBody(req);

  if (!itemId) {
    if (m === 'GET') return send(res, 200, items);

    if (m === 'POST') {
      const item = clean[list](body);
      if (!item[required[list]]) return send(res, 400, { error: `"${required[list]}" is required` });
      if (items.some(x => x.id === item.id)) return send(res, 409, { error: 'Item already exists' });
      const at = Number.isInteger(body.index) ? Math.max(0, Math.min(body.index, items.length)) : items.length;
      items.splice(at, 0, item);
      persist();
      return send(res, 201, item);
    }

    if (m === 'PUT') {
      if (!Array.isArray(body)) return send(res, 400, { error: 'Send an array' });
      db[list] = body.map(b => clean[list](b)).filter(x => x[required[list]]);
      persist();
      return send(res, 200, db[list]);
    }

    if (m === 'DELETE' && list === 'tasks' && url.searchParams.get('done') === 'true') {
      db.tasks = items.filter(t => !t.done);
      persist();
      return send(res, 204);
    }
    return send(res, 405, { error: 'Method not allowed' });
  }

  const i = items.findIndex(x => x.id === itemId);
  if (i === -1) return send(res, 404, { error: 'Not found' });

  if (m === 'GET') return send(res, 200, items[i]);
  if (m === 'PATCH') {
    const item = clean[list](body, items[i]);
    if (!item[required[list]]) return send(res, 400, { error: `"${required[list]}" can't be empty` });
    items[i] = item;
    persist();
    return send(res, 200, item);
  }
  if (m === 'DELETE') {
    items.splice(i, 1);
    persist();
    return send(res, 204);
  }
  return send(res, 405, { error: 'Method not allowed' });
}

/* ---------- static files ---------- */
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };
function serveStatic(req, res, url) {
  const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).replace(/^\/+/, '');
  const file = path.normalize(path.join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end('Forbidden'); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
}

/* ---------- server ---------- */
http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  try {
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
    serveStatic(req, res, url);
  } catch (e) {
    send(res, 400, { error: e.message });
  }
}).listen(PORT, () => console.log(`My desk is running at http://localhost:${PORT}`));
