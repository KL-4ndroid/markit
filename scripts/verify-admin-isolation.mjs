import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join, resolve, extname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const markers = ['STALLIGHT_ADMIN_ISOLATION_A00_06_PAGE', 'STALLIGHT_ADMIN_ISOLATION_A00_06_SERVER'];
const productRuntimeMarker = 'stallight_admin_private.admin_runtime_available()';
const previewMarker = 'STALLIGHT_ADMIN_DESIGN_PREVIEW_A01_01';
const loginPreviewMarker = 'STALLIGHT_ADMIN_LOGIN_PREVIEW_A01_02';
const textTypes = new Set(['.js', '.mjs', '.cjs', '.json', '.txt', '.html', '.css', '.map', '.rsc', '.body', '.meta']);
const privateRoute = /(?:^|\/)api\/isolation-probe(?:\/|$)/;
const adminRoute = /(?:^|\/)api\/admin\/v1(?:\/|$)/;
const productAdminRoute = /^\/admin(?:\/|$)/;
const previewRoute = /(?:^|\/)design-preview(?:\/|$)/;
function walk(dir) {
  assert.ok(existsSync(dir), 'Missing required artifact: ' + dir);
  return readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const path = join(dir, e.name);
    return e.isDirectory() ? walk(path) : e.isFile() ? [path] : [];
  });
}
function readManifest(dir) {
  const path = join(dir, 'server', 'app-paths-manifest.json');
  return JSON.parse(readFileSync(path, 'utf8'));
}
function markerSet(dir) {
  const found = new Set();
  for (const file of walk(dir)) {
    if (!textTypes.has(extname(file))) continue;
    const value = readFileSync(file, 'utf8');
    for (const marker of [...markers, previewMarker, loginPreviewMarker]) if (value.includes(marker)) found.add(marker);
  }
  return found;
}
function rejectMarkers(dir) {
  assert.equal(markerSet(dir).size, 0, 'Admin fixture leaked into ' + dir);
}
function rejectProductRuntime(dir) {
  const files = walk(dir).filter(file => textTypes.has(extname(file)));
  assert.ok(!files.some(file => readFileSync(file, 'utf8').includes(productRuntimeMarker)), 'Admin runtime leaked into ' + dir);
}
function verifyWeb(dir) {
  const keys = Object.keys(readManifest(dir));
  assert.ok(keys.includes('/page'), 'Root app page missing');
  assert.deepEqual(keys.filter(key => productAdminRoute.test(key)), ['/admin/route'], 'Only the same-origin admin entry can ship in root Web');
  assert.ok(!keys.some(key => privateRoute.test(key) || previewRoute.test(key) || adminRoute.test(key)), 'Admin route leaked into root Web');
  rejectMarkers(join(dir, 'server', 'app'));
  if (existsSync(join(dir, 'server', 'chunks'))) rejectMarkers(join(dir, 'server', 'chunks'));
  rejectMarkers(join(dir, 'static'));
  rejectProductRuntime(join(dir, 'static'));
}
function verifyMobile(dir) {
  assert.ok(existsSync(join(dir, 'index.html')), 'Missing mobile index');
  assert.ok(!existsSync(join(dir, 'api', 'isolation-probe')), 'Admin route leaked into mobile');
  assert.ok(!existsSync(join(dir, 'api', 'admin')), 'Admin API leaked into mobile');
  assert.ok(!existsSync(join(dir, 'design-preview')), 'Admin preview route leaked into mobile');
  assert.ok(!existsSync(join(dir, 'admin')) && !existsSync(join(dir, 'admin.html')), 'Web-only admin entry leaked into mobile');
  rejectMarkers(dir);
  rejectProductRuntime(dir);
}
function verifyAdmin(dir) {
  const keys = Object.keys(readManifest(dir));
  assert.ok(keys.includes('/page'), 'Admin page missing');
  assert.ok(keys.some(key => privateRoute.test(key)), 'Admin probe missing');
  assert.ok(keys.includes('/api/admin/v1/overview/route'), 'Disabled overview route missing');
  assert.ok(keys.includes('/api/admin/v1/auth/route'), 'Disabled auth route missing');
  assert.ok(!keys.some(key => adminRoute.test(key) && !['/api/admin/v1/overview/route','/api/admin/v1/auth/route'].includes(key)), 'Unexpected admin API');
  assert.ok(!keys.some(key => /^\/(markets|products|sales|subscription)(\/|$)/.test(key)), 'Product routes leaked into admin');
  const middleware = join(dir, 'server', 'middleware-manifest.json');
  assert.ok(existsSync(middleware), 'Admin middleware manifest missing');
  const manifest = JSON.parse(readFileSync(middleware, 'utf8'));
  assert.deepEqual(Object.keys(manifest.middleware ?? {}), [], 'Unexpected proxy/middleware in isolated admin fixture');
  const found = markerSet(join(dir, 'server'));
  for (const marker of markers) assert.ok(found.has(marker), 'Missing admin marker: ' + marker);
}
function selfTest() {
  const temp = mkdtempSync(join(tmpdir(), 'stallight-isolation-'));
  try {
    const web = join(temp,'web'), mobile = join(temp,'mobile'), admin = join(temp,'admin');
    for (const d of [web,admin]) {
      mkdirSync(join(d,'server','app'),{recursive:true});
      mkdirSync(join(d,'static'),{recursive:true});
    }
    mkdirSync(mobile);
    writeFileSync(join(web,'server','app-paths-manifest.json'),JSON.stringify({'/page':'app/page.js','/admin/route':'app/admin/route.js'}));
    writeFileSync(join(admin,'server','app-paths-manifest.json'),JSON.stringify({'/page':'app/page.js','/api/isolation-probe/route':'app/api/isolation-probe/route.js','/api/admin/v1/overview/route':'app/api/admin/v1/overview/route.js','/api/admin/v1/auth/route':'app/api/admin/v1/auth/route.js'}));
    writeFileSync(join(admin,'server','app','fixture.js'),markers.join(' '));
    writeFileSync(join(admin,'server','middleware-manifest.json'),JSON.stringify({middleware:{}}));
    writeFileSync(join(mobile,'index.html'),'<main>product</main>');
    verifyWeb(web); verifyMobile(mobile); verifyAdmin(admin);
    writeFileSync(join(web,'server','app-paths-manifest.json'),JSON.stringify({'/page':'app/page.js','/admin/route':'app/admin/route.js','/admin/members/page':'bad'}));
    assert.throws(()=>verifyWeb(web),/Only the same-origin admin entry/);
    writeFileSync(join(web,'server','app-paths-manifest.json'),JSON.stringify({'/page':'app/page.js','/admin/route':'app/admin/route.js'}));
    writeFileSync(join(web,'static','bad.js'),markers[0]);
    assert.throws(()=>verifyWeb(web),/leaked/);
    writeFileSync(join(mobile,'bad.js'),previewMarker);
    assert.throws(()=>verifyMobile(mobile),/leaked/);
    writeFileSync(join(mobile,'bad.js'),loginPreviewMarker);
    assert.throws(()=>verifyMobile(mobile),/leaked/);
    writeFileSync(join(admin,'server','middleware-manifest.json'),JSON.stringify({middleware:{'/':{}}}));
    assert.throws(()=>verifyAdmin(admin),/Unexpected proxy/);
    writeFileSync(join(admin,'server','middleware-manifest.json'),JSON.stringify({middleware:{}}));
    writeFileSync(join(admin,'server','app-paths-manifest.json'),JSON.stringify({'/page':'app/page.js','/api/isolation-probe/route':'probe','/api/admin/v1/overview/route':'overview','/api/admin/v1/auth/route':'auth','/markets/page':'bad'}));
    assert.throws(()=>verifyAdmin(admin),/Product routes leaked/);
  } finally { rmSync(temp,{recursive:true,force:true}); }
}
const mode=process.argv[2];
if (mode==='self-test') selfTest();
else if (mode==='web') verifyWeb(resolve(root,'.next'));
else if (mode==='mobile') verifyMobile(resolve(root,'out'));
else if (mode==='admin') verifyAdmin(resolve(root,'apps/admin/.next'));
else throw new Error('Expected web, mobile, admin or self-test');
console.log('PASS admin isolation ' + mode);
