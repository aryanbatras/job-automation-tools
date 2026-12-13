'use strict';

const fs = require('node:fs');
const path = require('node:path');

class HttpError extends Error {
  constructor(status, reason, details) {
    super(reason);
    this.status = status;
    this.reason = reason;
    this.details = details;
  }
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

const securityHeaders = (response) => {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'no-referrer');
  response.setHeader('X-Frame-Options', 'DENY');
  response.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  response.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  response.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  );
  response.setHeader('Cache-Control', 'no-store');
};

const sendJson = (response, status, payload) => {
  const body = JSON.stringify(payload);
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  response.end(body);
};

const sendText = (response, status, body, type = 'text/plain; charset=utf-8', extra = {}) => {
  const buffer = Buffer.isBuffer(body) ? body : Buffer.from(String(body), 'utf8');
  response.writeHead(status, {
    'Content-Type': type,
    'Content-Length': buffer.length,
    ...extra,
  });
  response.end(buffer);
};

const readBody = (request, limit = 8 * 1024 * 1024) =>
  new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    request.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new HttpError(413, 'body_too_large'));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on('error', () => reject(new HttpError(400, 'request_error')));
    request.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
  });

const readJson = async (request, limit) => {
  const type = String(request.headers['content-type'] || '');
  // A JSON content type is required on writes: it forces a CORS preflight from
  // any other origin, and this server never answers that preflight.
  if (!/^application\/json\b/i.test(type)) throw new HttpError(415, 'json_content_type_required');
  const text = await readBody(request, limit);
  if (!text.trim()) throw new HttpError(400, 'json_body_required');
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, 'invalid_json');
  }
};

const HOSTNAMES = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);

const assertLocalRequest = (request) => {
  const host = String(request.headers.host || '');
  const hostname = host.startsWith('[') ? host.slice(0, host.indexOf(']') + 1) : host.split(':')[0];
  if (!HOSTNAMES.has(hostname)) throw new HttpError(403, 'local_host_required');
  const origin = request.headers.origin;
  if (origin) {
    let parsed;
    try {
      parsed = new URL(origin);
    } catch {
      throw new HttpError(403, 'origin_rejected');
    }
    if (!HOSTNAMES.has(parsed.hostname) || !['http:', 'https:'].includes(parsed.protocol)) {
      throw new HttpError(403, 'origin_rejected');
    }
  }
};

// Only a fixed allowlist of public assets is served; there is no general
// filesystem route.
const sendAsset = (response, publicDir, urlPath) => {
  const relative = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const resolved = path.resolve(publicDir, relative);
  if (!resolved.startsWith(`${path.resolve(publicDir)}${path.sep}`) && resolved !== path.resolve(publicDir, 'index.html')) {
    throw new HttpError(404, 'not_found');
  }
  let stat;
  try {
    stat = fs.statSync(resolved);
  } catch {
    throw new HttpError(404, 'not_found');
  }
  if (!stat.isFile()) throw new HttpError(404, 'not_found');
  const body = fs.readFileSync(resolved);
  response.writeHead(200, {
    'Content-Type': MIME[path.extname(resolved)] || 'application/octet-stream',
    'Content-Length': body.length,
  });
  response.end(body);
};

module.exports = {
  HttpError,
  readBody,
  readJson,
  sendJson,
  sendText,
  sendAsset,
  securityHeaders,
  assertLocalRequest,
};
