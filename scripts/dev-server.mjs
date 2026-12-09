import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';

const PORT = Number(process.env.PORT || 8500);
const ROOT = resolve(process.cwd());

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

const ALLOWED_SUFFIXES = [
  'youtube.com',
  'googlevideo.com',
  'ytimg.com',
  'ggpht.com',
  'googleusercontent.com',
  'sponsor.ajay.app',
  'suggestqueries.google.com',
  'github.com',
  'githubusercontent.com',
];

function isAllowedHost(hostname) {
  const host = String(hostname || '').toLowerCase();
  return ALLOWED_SUFFIXES.some((s) => host === s || host.endsWith('.' + s));
}

async function handleProxy(req, res, targetRaw) {
  let targetUrl;
  try {
    targetUrl = new URL(targetRaw);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain' });
    res.end('Invalid URL');
    return;
  }
  if (!['https:', 'http:'].includes(targetUrl.protocol) || !isAllowedHost(targetUrl.hostname)) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    res.end('Host not whitelisted');
    return;
  }

  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = chunks.length ? Buffer.concat(chunks) : undefined;

  const headers = {};
  if (req.headers['x-proxy-headers']) {
    try {
      const parsed = JSON.parse(String(req.headers['x-proxy-headers']));
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === 'string') headers[k] = v;
      }
    } catch { /* ignore */ }
  }
  if (req.headers['content-type'] && !headers['Content-Type'] && !headers['content-type']) {
    headers['Content-Type'] = req.headers['content-type'];
  }
  if (req.headers['range']) {
    headers['Range'] = req.headers['range'];
  }

  try {
    const upstream = await fetch(targetUrl.href, {
      method: req.method,
      headers,
      body: ['GET', 'HEAD'].includes(req.method) ? undefined : body,
    });
    const outHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Expose-Headers': '*',
    };
    const ct = upstream.headers.get('content-type');
    if (ct) outHeaders['Content-Type'] = ct;
    const cr = upstream.headers.get('content-range');
    if (cr) outHeaders['Content-Range'] = cr;
    const cl = upstream.headers.get('content-length');
    if (cl) outHeaders['Content-Length'] = cl;

    res.writeHead(upstream.status, outHeaders);
    const buf = Buffer.from(await upstream.arrayBuffer());
    res.end(buf);
  } catch (err) {
    res.writeHead(502, {
      'Content-Type': 'text/plain',
      'Access-Control-Allow-Origin': '*',
    });
    res.end('Proxy error: ' + err.message);
  }
}

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url, `http://127.0.0.1:${PORT}`);
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': '*',
    });
    res.end();
    return;
  }

  if (urlObj.pathname === '/__dev_proxy.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
    res.end('window.__WENYA_DEV_PROXY__=true;');
    return;
  }

  if (urlObj.pathname === '/$WEBAPIS/webapis/webapis.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
    res.end('// desktop stub');
    return;
  }

  if (urlObj.pathname === '/__proxy') {
    const target = urlObj.searchParams.get('url');
    if (!target) {
      res.writeHead(400);
      res.end('Missing url param');
      return;
    }
    await handleProxy(req, res, target);
    return;
  }

  let rel = decodeURIComponent(urlObj.pathname);
  if (rel === '/') rel = '/index.html';
  const filePath = resolve(ROOT, '.' + rel);
  if (!filePath.startsWith(ROOT + sep) && filePath !== ROOT) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  try {
    let data = await readFile(filePath);
    const ext = extname(filePath).toLowerCase();
    if (rel === '/index.html') {
      const html = data.toString('utf8').replace('</head>', '<script src="/__dev_proxy.js"></script></head>');
      data = Buffer.from(html, 'utf8');
    }
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end('Not found');
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Wenya-Tube dev server running at http://127.0.0.1:${PORT}`);
});
