'use strict';
/* Zero-dependency static + API server. Synthetic data only. */
const http = require('http');
const fs = require('fs');
const path = require('path');
const core = require('./src/core.js');
const data = require('./src/data.js');

const PORT = process.env.PORT || 4192;
const ROOT = __dirname;
const MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml' };

function sendJson(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  if (url.pathname === '/api/health') return sendJson(res, 200, { ok: true, synthetic: true, lab: 'ai-support-triage-lab', model: 'rule-based + TF-IDF centroid (not an LLM)' });
  if (url.pathname === '/api/inbox') return sendJson(res, 200, { synthetic: true, tickets: data.INBOX, triage: core.triageInbox(data.INBOX) });
  if (url.pathname === '/api/evaluate') return sendJson(res, 200, { synthetic: true, ...core.evaluate(data.EVAL_SET) });
  if (url.pathname === '/api/triage' && req.method === 'POST') {
    let body = '';
    req.on('data', c => { body += c; if (body.length > 65536) req.destroy(); });
    req.on('end', () => {
      try {
        const ticket = JSON.parse(body || '{}');
        if (!ticket.body && !ticket.subject) return sendJson(res, 400, { error: 'subject or body required' });
        return sendJson(res, 200, { synthetic: true, result: core.triageTicket({ id: ticket.id || 'T-DEMO', customer: ticket.customer || 'Demo User', company: ticket.company || 'Demo Co', plan: ticket.plan || 'free', repeatContacts: ticket.repeatContacts || 0, subject: ticket.subject || '', body: ticket.body || '', createdHoursAgo: ticket.createdHoursAgo || 0 }) });
      } catch { return sendJson(res, 400, { error: 'invalid JSON' }); }
    });
    return;
  }
  const rel = url.pathname === '/' ? 'public/index.html' : url.pathname.replace(/^\//, '');
  const file = path.normalize(path.join(ROOT, rel));
  if (!(file === ROOT || file.startsWith(ROOT + path.sep)) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found');
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

if (require.main === module) server.listen(PORT, '127.0.0.1', () => console.log(`AI Support Triage Lab (synthetic) at http://127.0.0.1:${PORT}`));
module.exports = server;
