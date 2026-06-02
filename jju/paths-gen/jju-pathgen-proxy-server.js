// Tiny local Anthropic proxy for path-gen-fixed.html
// Run with: node jju-pathgen-proxy-server.js
// Then paste this into the tool's API Endpoint field:
// http://localhost:8787/anthropic

const http = require('http');

const PORT = process.env.PORT || 8787;
const ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages';

function send(res, status, body, headers = {}) {
  res.writeHead(status, {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Content-Type': 'application/json',
    ...headers,
  });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') return send(res, 204, '');
  if (req.method !== 'POST' || req.url !== '/anthropic') {
    return send(res, 404, { error: 'Use POST /anthropic' });
  }

  let raw = '';
  req.on('data', chunk => { raw += chunk; });
  req.on('end', async () => {
    try {
      const { apiKey, payload } = JSON.parse(raw || '{}');
      if (!apiKey) return send(res, 400, { error: 'Missing apiKey' });
      if (!payload) return send(res, 400, { error: 'Missing payload' });

      const upstream = await fetch(ANTHROPIC_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify(payload),
      });

      const text = await upstream.text();
      res.writeHead(upstream.status, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Content-Type': upstream.headers.get('content-type') || 'application/json',
      });
      res.end(text);
    } catch (err) {
      send(res, 500, { error: err.message || String(err) });
    }
  });
});

server.listen(PORT, () => {
  console.log(`JJU PathGen proxy running at http://localhost:${PORT}/anthropic`);
});
