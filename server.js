'use strict';
/* Optional loopback-only HTTP server for local API demonstration and verification.
 * Zero external dependencies, no database, no request-body logging, strict CSP headers.
 * Static frontend in docs/ also works standalone on GitHub Pages without this server.
 */
const http = require('node:http');
const { readFileSync, existsSync } = require('node:fs');
const { join } = require('node:path');
const engine = require('./docs/engine');

const STATIC_ROOT = join(__dirname, 'docs');
const MAX_BODY_BYTES = 8192;
const PORT = Number(process.env.PORT) || 3100;
const HOST = '127.0.0.1';

const MIME_TYPES = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json'
};

const ASSET_PATHS = [
  '/index.html',
  '/style.css',
  '/engine.js',
  '/js/storage.js',
  '/js/charts.js',
  '/js/assistant.js',
  '/js/app.js',
  '/assets/logo.svg',
  '/assets/favicon.svg'
];

function buildFileMap() {
  const map = new Map();
  for (const rel of ASSET_PATHS) {
    const full = join(STATIC_ROOT, rel.slice(1));
    if (existsSync(full)) {
      const content = rel.endsWith('.png') ? readFileSync(full) : readFileSync(full, 'utf8');
      map.set(rel, content);
    }
  }
  if (map.has('/index.html')) {
    const html = map.get('/index.html');
    const injectedMarker = '<div id="local-api-hook" hidden>Verify calculation</div>';
    map.set(
      '/index.html',
      html
        .replace('</body>', injectedMarker + '\n<script src="verify.js"></script>\n</body>')
    );
  }
  const verifyPath = join(__dirname, 'verify.js');
  if (existsSync(verifyPath)) {
    map.set('/verify.js', readFileSync(verifyPath, 'utf8'));
  }
  return map;
}

const files = buildFileMap();

function getContentType(urlPath) {
  const dot = urlPath.lastIndexOf('.');
  const ext = dot >= 0 ? urlPath.slice(dot) : '.html';
  return MIME_TYPES[ext] || 'application/octet-stream';
}

function createHeaders(type) {
  const isBinary = type.startsWith('image/') && !type.includes('svg');
  const headers = {
    'Content-Type': isBinary ? type : type + '; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer'
  };
  if (type === 'text/html') {
    headers['Content-Security-Policy'] =
      "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";
  }
  return headers;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const contentType = (req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    if (contentType !== 'application/json') {
      const err = Error('Use application/json');
      err.status = 415;
      return reject(err);
    }
    let byteLength = 0;
    const chunks = [];
    let settled = false;
    req.on('data', chunk => {
      if (settled) return;
      byteLength += chunk.length;
      if (byteLength > MAX_BODY_BYTES) {
        settled = true;
        const err = Error('Request too large');
        err.status = 413;
        return reject(err);
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (settled) return;
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        if (!raw.trim()) {
          const err = Error('Invalid JSON');
          err.status = 400;
          return reject(err);
        }
        resolve(JSON.parse(raw));
      } catch {
        const err = Error('Invalid JSON');
        err.status = 400;
        reject(err);
      }
    });
    req.on('error', () => {
      if (settled) return;
      settled = true;
      const err = Error('Request stream error');
      err.status = 400;
      reject(err);
    });
  });
}

const POST_ROUTES = {
  '/api/plan': body => engine.plan(body?.profile, body?.payment),
  '/api/analyse': body => engine.analyseProfile(body?.profile, body?.payment),
  '/api/simulate': body => {
    const target = body?.targetUtilisation === undefined ? 30 : body.targetUtilisation;
    return engine.simulatePayment(body?.profile, body?.payment, target);
  },
  '/api/roadmap': body => {
    const strategy = body?.strategy === undefined ? 'avalanche' : body.strategy;
    return {
      multiCard: engine.planMultiCard(body?.profile, strategy, body?.payment),
      roadmap: engine.buildRoadmap(body?.profile, body?.payment, strategy)
    };
  }
};

const GET_ROUTES = {
  '/api/health': () => ({
    status: 'ok',
    service: 'CreditSteps API',
    version: '2.0.0',
    storage: 'in-memory',
    endpoints: [
      'GET /api/health',
      'GET /api/sample',
      'GET /api/profiles',
      'POST /api/plan',
      'POST /api/analyse',
      'POST /api/simulate',
      'POST /api/roadmap'
    ]
  }),
  '/api/sample': urlObj => (
    urlObj.searchParams.get('full') === '1'
      ? engine.cloneSample('base')
      : engine.defaults
  ),
  '/api/profiles': () => Object.values(engine.SAMPLE_PROFILES)
};

const server = http.createServer(async (req, res) => {
  const send = (status, body, type = 'application/json') => {
    if (res.writableEnded) return;
    res.writeHead(status, createHeaders(type));
    if (Buffer.isBuffer(body) || typeof body === 'string') res.end(body);
    else res.end(JSON.stringify(body));
  };

  let urlObj;
  try {
    urlObj = new URL(req.url || '/', 'http://' + HOST);
  } catch {
    return send(400, { error: 'Invalid URL' });
  }

  const pathname = urlObj.pathname === '/' ? '/index.html' : urlObj.pathname;

  // Static files
  if (files.has(pathname)) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return send(405, { error: 'Use GET' });
    }
    const content = files.get(pathname);
    const type = getContentType(pathname);
    if (req.method === 'HEAD') {
      res.writeHead(200, createHeaders(type));
      return res.end();
    }
    return send(200, content, type);
  }

  // GET API routes
  if (Object.hasOwn(GET_ROUTES, pathname)) {
    if (req.method !== 'GET') return send(405, { error: 'Use GET' });
    return send(200, GET_ROUTES[pathname](urlObj));
  }

  // POST API routes
  if (Object.hasOwn(POST_ROUTES, pathname)) {
    if (req.method !== 'POST') return send(405, { error: 'Use POST' });
    try {
      const body = await readJsonBody(req);
      const output = POST_ROUTES[pathname](body);
      return send(200, output);
    } catch (err) {
      const status = err && Number.isInteger(err.status) ? err.status : 400;
      return send(status, { error: err && err.message ? err.message : 'Invalid request' });
    }
  }

  return send(404, { error: 'Not found' });
});

if (require.main === module) {
  server.listen(PORT, HOST, () => {
    console.log('CreditSteps API running at http://' + HOST + ':' + PORT);
  });
}

module.exports = server;
