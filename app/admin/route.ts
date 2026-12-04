export const dynamic = 'force-dynamic';

const headers = {
  'Cache-Control': 'no-store',
  'Content-Security-Policy': "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'Content-Type': 'text/html; charset=utf-8',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow',
};

// The same-site entry stays closed until the production authorization review.
// Serve it without the product layout, client scripts, service worker or session.
export function GET() {
  return new Response(`<!doctype html>
<html lang="zh-Hant">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>拾光日子｜管理後台</title>
<main>
  <h1>拾光日子管理後台</h1>
  <p>管理後台目前尚未開放。</p>
  <a href="/">返回拾光日子</a>
</main>
</html>`, { status: 503, headers });
}

export function HEAD() {
  return new Response(null, { status: 503, headers });
}
