import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const moduleRoot = process.env.MUX_PLAYWRIGHT_ROOT;
assert.ok(moduleRoot, 'Set MUX_PLAYWRIGHT_ROOT to the isolated, pinned Playwright install');
const { chromium, webkit } = createRequire(join(moduleRoot, 'package.json'))('playwright');
const temp = mkdtempSync(join(tmpdir(), 'feria-mux-'));
// [name, synthetic markup, desktop font size, touch font size].
const cases = [
  ['search', '<input type="search" class="w-full text-sm" value="市集商品搜尋">', 14, 16],
  ['checklist', '<input class="w-full text-base md:text-sm" value="新增待辦">', 14, 16],
  ['notes', '<textarea class="w-full text-sm">現場交接筆記</textarea>', 14, 16],
  ['brand', '<input class="w-full text-base md:text-sm" value="品牌名稱">', 14, 16],
  ['select', '<select class="w-full text-sm"><option>分析篩選</option></select>', 14, 16],
  ['email', '<input type="email" class="w-full text-xs" value="fixture@example.invalid">', 12, 16],
  ['password', '<input type="password" class="w-full text-sm" value="synthetic">', 14, 16],
  ['amount', '<input type="number" class="w-full text-lg" value="1200">', 18, 18],
  ['large', '<input type="number" class="w-full text-xl" value="1000">', 20, 20],
  ['date', '<input type="date" class="w-full text-base sm:text-sm" value="2026-12-06">', 14, 16],
  ['time', '<input type="time" class="w-full text-sm" value="12:30">', 14, 16],
  ['picker', '<input type="text" readonly class="w-full text-sm" value="2026-12-06">', 14, 16],
  ['import', '<textarea class="market-import-input w-full text-base">活動名稱：測試市集</textarea>', 16, 16],
  ['checkbox', '<input type="checkbox" class="text-xs">', 12, 12],
  ['radio', '<input type="radio" class="text-xs">', 12, 12],
  ['file', '<input type="file" class="w-full text-xs">', 12, 12],
];
const fixture = '<!doctype html><html lang="zh-TW"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><main class="p-3 min-w-0">' +
  cases.map(([id, markup]) => '<div data-case="' + id + '" class="min-w-0 mb-2">' + markup + '</div>').join('') +
  '</main><div id="portal" class="p-3"><input type="text" class="w-full text-sm" value="獨立彈窗欄位"></div></body></html>';
const profiles = [
  ['320',320,568,true], ['360',360,640,true], ['375',375,667,true],
  ['390',390,844,true], ['430',430,932,true], ['landscape',844,390,true],
  ['tablet-touch',820,1180,true], ['desktop',1440,900,false],
];
try {
  const htmlPath = join(temp,'fixture.html');
  const cssPath = join(temp,'compiled.css');
  writeFileSync(htmlPath, fixture);
  execFileSync(process.execPath, [join(root,'node_modules/tailwindcss/lib/cli.js'),
    '-c',join(root,'tailwind.config.ts'),'-i',join(root,'app/globals.css'),'-o',cssPath,
    '--content',htmlPath], {cwd:root,stdio:'inherit'});
  const compiled = readFileSync(cssPath,'utf8');
  assert.match(compiled,/font-size:\s*max\(1rem,\s*16px\)/);
  for (const [engine, driver] of [['chromium',chromium],['webkit',webkit]]) {
    const browser = await driver.launch({headless:true});
    try {
      for (const [name,width,height,touch] of profiles) {
        const context = await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch,deviceScaleFactor:1,offline:true});
        try {
          const page = await context.newPage();
          await page.setContent(fixture);
          await page.addStyleTag({content:compiled});
          const sizes = await page.evaluate(() => Object.fromEntries(
            [...document.querySelectorAll('[data-case]')].map(el=>[el.dataset.case,parseFloat(getComputedStyle(el.firstElementChild).fontSize)])
          ));
          for (const [id,,desktop,mobile] of cases) {
            assert.equal(sizes[id],touch?mobile:desktop,engine+'/'+name+'/'+id);
          }
          const portalFont = await page.locator('#portal input').evaluate(el=>parseFloat(getComputedStyle(el).fontSize));
          assert.equal(portalFont,touch?16:14,engine+'/'+name+'/portal');
          const metrics = await page.evaluate(()=>({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,body:document.body.scrollWidth,coarse:matchMedia('(pointer: coarse)').matches}));
          assert.ok(Math.max(metrics.scroll,metrics.body)<=metrics.width+1,engine+'/'+name+' overflow '+JSON.stringify(metrics));
          if(touch) {
            await page.addStyleTag({content:'html { font-size: 20px; }'});
            assert.ok(await page.locator('#portal input').evaluate(el=>parseFloat(getComputedStyle(el).fontSize))>=20,engine+'/'+name+' accessibility text scale');
          }
          console.log('MUX-01 browser fixture PASS '+engine+'/'+name+' controls='+cases.length+' portal=1');
        } finally { await context.close(); }
      }
    } finally { await browser.close(); }
  }
  console.log('MUX-01 computed-style fixture matrix passed (not native keyboard or authenticated app E2E)');
} finally { rmSync(temp,{recursive:true,force:true}); }
