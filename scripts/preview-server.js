'use strict';
// Browser preview of the dashboard: `npm run preview`, then open http://127.0.0.1:4317
// Listens on this computer only (127.0.0.1). Uses the same data code as the desktop app.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { Collector } = require('../src/collector');
const { buildSnapshot } = require('../src/snapshot');
const { fetchLimits } = require('../src/limits');

const PORT = Number(process.env.PORT) || 4317;
const ROOT = path.join(__dirname, '..', 'renderer');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png' };

const collector = new Collector();
let limits = { status: 'loading', limits: [], plan: null, fetchedAt: 0 };
let lastLimits = 0;

async function refreshLimits(force) {
  if (!force && Date.now() - lastLimits < 3 * 60 * 1000) return;
  lastLimits = Date.now();
  const next = await fetchLimits().catch((e) => ({ status: 'error', message: String(e.message || e), limits: [] }));
  limits = next.status === 'ok' || !limits.limits.length ? next : { ...limits, status: next.status, message: next.message };
}

const send = (res, code, body, type) => { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' }); res.end(body); };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  try {
    if (url.pathname === '/api/snapshot') {
      await collector.scan();
      await refreshLimits(false);
      const range = [7, 30, 90].includes(Number(url.searchParams.get('range'))) ? Number(url.searchParams.get('range')) : 30;
      return send(res, 200, JSON.stringify({ ...buildSnapshot(collector, range), limits }), 'application/json');
    }
    if (url.pathname === '/api/refresh' && req.method === 'POST') {
      await collector.scan();
      await refreshLimits(true);
      return send(res, 200, '{}', 'application/json');
    }
    const rel = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file)) return send(res, 404, 'Not found', 'text/plain');
    return send(res, 200, fs.readFileSync(file), TYPES[path.extname(file)] || 'application/octet-stream');
  } catch (e) {
    return send(res, 500, String(e.message || e), 'text/plain');
  }
});

collector.scan().then(() => refreshLimits(true)).then(() => {
  server.listen(PORT, '127.0.0.1', () => console.log(`AI Usage Monitor preview: http://127.0.0.1:${PORT}`));
});
