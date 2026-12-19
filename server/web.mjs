import http from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist-web');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.mp4': 'video/mp4' };
const allowed = /^\/v1\/(?:models(?:\/[\w.-]+)?|chat\/completions|responses|images\/generations|audio\/speech|videos(?:\/[\w.-]+(?:\/content)?)?)$/;
const maxBody = 24 * 1024 * 1024;
function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}
async function proxy(req, res, url) {
  if (!['GET', 'POST'].includes(req.method)) return json(res, 405, {error:'Method not allowed'});
  const origin = req.headers.origin;
  if (origin && new URL(origin).host !== req.headers.host) return json(res, 403, {error:'Cross-origin request forbidden'});
  const target = url.searchParams.get('url');
  let upstream;
  try { upstream = new URL(target); } catch { return json(res, 400, {error:'Invalid API endpoint'}); }
  if (upstream.origin !== 'https://relay.fast' || upstream.username || upstream.password || !allowed.test(upstream.pathname) || upstream.search || upstream.hash)
    return json(res, 403, {error:'Only approved Relay.fast API endpoints are accessible through this proxy'});
  const auth = req.headers.authorization;
  if (typeof auth !== 'string' || !/^Bearer [^\s]+$/.test(auth)) return json(res, 401, {error:'Enter your Relay.fast API key in the studio'});
  try {
    let size = 0;
    const chunks = [];
    if (req.method === 'POST') for await (const chunk of req) {
      size += chunk.length;
      if (size > maxBody) return json(res, 413, {error:'Request is too large'});
      chunks.push(chunk);
    }
    const headers = { Authorization: auth, Accept: req.headers.accept || 'application/json' };
    if (req.headers['content-type']) headers['Content-Type'] = req.headers['content-type'];
    const resp = await fetch(upstream, { method: req.method, headers, body: req.method === 'POST' ? Buffer.concat(chunks) : undefined, redirect: 'manual', signal: AbortSignal.timeout(120000) });
    if (resp.status >= 300 && resp.status < 400) return json(res, 502, {error:'Unexpected upstream redirect'});
    res.writeHead(resp.status, {'Content-Type': resp.headers.get('content-type') || 'application/octet-stream', 'Cache-Control':'no-store'});
    if (resp.body) await pipeline(Readable.fromWeb(resp.body), res); else res.end();
  } catch {
    if (!res.headersSent) json(res, 502, {error:'Relay.fast request failed. Check the job status before submitting again.'});
    else res.destroy();
  }
}
const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  try {
    const url = new URL(req.url || '/', 'http://localhost');
    if (url.pathname === '/health') return json(res, 200, {status:'ok'});
    if (url.pathname === '/__api_proxy') return await proxy(req, res, url);
    if (!['GET','HEAD'].includes(req.method)) return json(res, 405, {error:'Method not allowed'});
    const relative = decodeURIComponent(url.pathname);
    let file = path.resolve(root, '.' + relative);
    if (file !== root && !file.startsWith(root + path.sep)) return json(res, 403, {error:'Forbidden'});
    try { if (!(await stat(file)).isFile()) throw Error(); } catch { file = path.join(root, 'index.html'); }
    const info = await stat(file);
    res.writeHead(200, {'Content-Type':types[path.extname(file)] || 'application/octet-stream','Content-Length':info.size,'Cache-Control':file.includes('/assets/')?'public, max-age=31536000, immutable':'no-cache'});
    if (req.method === 'HEAD') return res.end();
    await pipeline(createReadStream(file), res);
  } catch { if (!res.headersSent) json(res, 500, {error:'Application unavailable'}); else res.destroy(); }
});
server.listen(Number(process.env.PORT || 8080), '0.0.0.0', () => console.log('Moyin Creator web server ready'));
