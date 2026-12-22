const http = require('http');
const env = { SB_SECRET_KEY: process.env.SB_SECRET_KEY || '', SERVICE_ROLE_KEY: process.env.SERVICE_ROLE_KEY || '' };
const routes = [
  { prefix: '/auth/v1', port: Number(process.env.AUTH_PORT || 9999), strip: '/auth/v1' },
  { prefix: '/rest/v1', port: Number(process.env.REST_PORT || 3000), strip: '/rest/v1' },
];
const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
  res.setHeader('Access-Control-Allow-Headers', req.headers['access-control-request-headers'] || 'authorization, x-client-info, apikey, content-type, prefer, range, x-supabase-api-version, accept-profile, content-profile');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Expose-Headers', 'content-range, content-location');
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
  const route = routes.find(r => req.url.startsWith(r.prefix));
  if (!route) { res.writeHead(404, {'Content-Type':'application/json'}); res.end('{"error":"no route"}'); return; }
  const path = req.url.slice(route.strip.length) || '/';
  const headers = { ...req.headers, host: `localhost:${route.port}` };
  if (headers.apikey === env.SB_SECRET_KEY) headers.apikey = env.SERVICE_ROLE_KEY;
  if (headers.authorization === 'Bearer ' + env.SB_SECRET_KEY) headers.authorization = 'Bearer ' + env.SERVICE_ROLE_KEY;
  const upstream = http.request({ host: '127.0.0.1', port: route.port, path, method: req.method, headers }, (up) => {
    const h = { ...up.headers }; delete h['access-control-allow-origin'];
    res.writeHead(up.statusCode, h); up.pipe(res);
  });
  upstream.on('error', (e) => { res.writeHead(502, {'Content-Type':'application/json'}); res.end(JSON.stringify({error: String(e)})); });
  req.pipe(upstream);
});
const API_PORT = Number(process.env.API_PORT || 54321);
server.listen(API_PORT, '127.0.0.1', () => console.log('proxy on 127.0.0.1:' + API_PORT));
