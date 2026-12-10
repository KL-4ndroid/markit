import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const moduleRoot = process.env.MUX_PLAYWRIGHT_ROOT;
assert.ok(moduleRoot, 'Set MUX_PLAYWRIGHT_ROOT to the isolated Playwright install');
const { chromium, webkit } = createRequire(join(moduleRoot, 'package.json'))('playwright');
const temp = mkdtempSync(join(tmpdir(), 'feria-dialog-mux-'));

// Representative DOM mirrors the opt-in AppDialog classes, not authenticated
// app rendering or native OS keyboard behavior. Samples are injected explicitly.
function fixture(sheet, scrollAtLargeText = false) {
  const frame = sheet ? 'p-0 sm:p-4 mobile-dialog-fit-sheet-frame' : 'p-4';
  const position = sheet ? 'items-end sm:items-center' : 'items-center';
  const panel = sheet ? 'max-h-[85dvh] pb-[env(safe-area-inset-bottom)] max-sm:rounded-b-none' : '';
  return '<!doctype html><html lang="zh-TW"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body>' +
    '<div id="frame" class="fixed inset-0 overflow-y-auto mobile-dialog-fit-frame ' + frame + (scrollAtLargeText ? ' mobile-dialog-text-reflow' : '') + '">' +
    '<div id="position" class="flex min-h-full justify-center mobile-dialog-fit-position ' + position + '">' +
    '<section id="panel" role="dialog" class="japanese-surface-card flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden mobile-dialog-fit-panel ' + panel + '">' +
    '<header id="header" class="flex shrink-0 items-start justify-between gap-4 border-b border-primary/10 bg-soft-yellow/45 px-5 py-4"><h2 class="text-lg">測試視窗</h2><button id="close" type="button" class="min-h-11 min-w-11">關閉</button></header>' +
    '<div id="body" class="min-h-0 overflow-y-auto overscroll-contain px-5 py-5 mobile-dialog-fit-body"><label>測試欄位<input id="input" class="w-full text-base" value="測試"></label>' +
    Array.from({length:24}, (_, i) => '<p class="min-h-11">長內容測試 ' + (i + 1) + '</p>').join('') +
    '</div><footer id="footer" class="flex shrink-0 flex-col-reverse gap-3 border-t border-primary/10 px-5 py-4 sm:flex-row sm:justify-end"><button type="button" id="action" class="min-h-12 w-full sm:w-auto">確認</button></footer>' +
    '</section></div></div></body></html>';
}

// Representative full-screen form: retain two footer actions, description,
// editable draft, and the production shell's class contract.
function fullFixture() {
  return '<!doctype html><html lang="zh-TW"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body>' +
    '<div id="frame" class="fixed inset-0 overflow-hidden sm:p-4 mobile-form-fit-frame">' +
    '<div id="position" class="flex min-h-full items-center justify-center mobile-form-fit-position">' +
    '<section id="panel" role="dialog" class="flex h-[100dvh] w-full flex-col overflow-hidden bg-atelier-canvas shadow-atelier-lift sm:h-auto sm:max-h-[92dvh] sm:rounded-dialog sm:border sm:border-primary/10 sm:max-w-3xl mobile-form-fit-panel">' +
    '<header id="header" class="japanese-gradient-header relative flex shrink-0 items-start justify-between gap-4 overflow-hidden rounded-b-[2rem] border-b border-white/15 px-5 pb-6 pt-[calc(1.25rem+env(safe-area-inset-top))] text-white sm:rounded-b-none sm:px-6 sm:pb-5 sm:pt-5 mobile-form-fit-header"><div class="relative min-w-0"><p class="mb-1 text-xs">測試表單</p><h2 class="text-xl font-semibold sm:text-2xl">編輯市集</h2><p class="mt-1 max-w-xl text-sm leading-6">模擬較長表單說明與欄位內容</p></div><button id="close" type="button" class="min-h-11 min-w-11">關閉</button></header>' +
    '<div id="body" class="japanese-form-scroll min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6 sm:py-6 mobile-form-fit-body"><form id="draft"><label>市集名稱<input id="input" class="w-full text-base" value="原始資料"></label>' +
    Array.from({length:24}, (_, i) => '<p class="min-h-11">長表單欄位 ' + (i+1) + '</p>').join('') +
    '</form></div><footer id="footer" class="japanese-form-footer flex shrink-0 flex-col-reverse gap-3 border-t border-primary/10 bg-atelier-paper/95 px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-4 backdrop-blur-md sm:flex-row sm:justify-end sm:px-6 sm:pb-4 mobile-form-fit-footer"><button id="cancel" type="button" class="min-h-12 w-full sm:w-auto">取消</button><button id="action" type="button" class="min-h-12 w-full sm:w-auto">儲存</button></footer>' +
    '</section></div></div></body></html>';
}

async function sample(page, height, top = 0, compact = false) {
  await page.locator('#frame').evaluate((el, state) => {
    if (state.height === null) {
      el.style.removeProperty('--workspace-visible-height');
      el.style.removeProperty('--workspace-visible-top');
    } else {
      el.style.setProperty('--workspace-visible-height', state.height + 'px');
      el.style.setProperty('--workspace-visible-top', state.top + 'px');
    }
    if (state.compact) el.dataset.viewportCompact = 'true';
    else delete el.dataset.viewportCompact;
  }, {height,top,compact});
}
const measure = page => page.evaluate(() => {
  const box = id => {
    const el = document.getElementById(id);
    const r = el.getBoundingClientRect();
    return {top:r.top,bottom:r.bottom,left:r.left,right:r.right,height:r.height,client:el.clientHeight,scroll:el.scrollHeight,scrollTop:el.scrollTop};
  };
  return {frame:box('frame'),panel:box('panel'),header:box('header'),body:box('body'),footer:box('footer'),action:box('action'),width:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth};
});
const closeTo = (actual,expected,label) => assert.ok(Math.abs(actual-expected)<=2,label+' '+actual+' vs '+expected);
function assertNormal(m,height,top,label) {
  closeTo(m.frame.height,height,label+' frame height');
  closeTo(m.frame.top,top,label+' frame top');
  assert.ok(m.panel.top>=m.frame.top-2 && m.panel.bottom<=m.frame.bottom+2,label+' panel in visible bounds');
  assert.ok(m.header.top>=m.frame.top-2 && m.action.bottom<=m.frame.bottom+2,label+' header/footer reachable');
  assert.ok(m.body.scroll>m.body.client+1,label+' inner body scrolls');
  assert.ok(m.frame.scroll<=m.frame.client+2,label+' no outer overflow');
  assert.ok(m.panel.left>=-1 && m.panel.right<=m.width+1 && m.scrollWidth<=m.width+1,label+' no horizontal overflow');
}
async function assertCompact(page,height,top,label) {
  const m=await measure(page);
  closeTo(m.frame.height,height,label+' compact height');
  closeTo(m.frame.top,top,label+' compact top');
  assert.ok(m.header.top>=m.frame.top-2,label+' header reachable at start');
  assert.ok(m.frame.scroll>m.frame.client+1,label+' outer scroll available');
  assert.ok(m.body.scroll<=m.body.client+2,label+' no nested body scroll');
  await page.locator('#frame').evaluate(el=>{el.scrollTop=el.scrollHeight;});
  const end=await measure(page);
  assert.ok(end.action.top>=end.frame.top-2 && end.action.bottom<=end.frame.bottom+2,label+' footer reachable at end');
  await page.locator('#action').click();
}
const profiles=[['320',320,568,true],['390',390,844,true],['landscape',844,390,true]];
try {
  const html=join(temp,'fixture.html'), cssPath=join(temp,'compiled.css');
  writeFileSync(html,fixture(false,true)+'\n'+fixture(true)+'\n'+fullFixture());
  execFileSync(process.execPath,[join(root,'node_modules/tailwindcss/lib/cli.js'),'-c',join(root,'tailwind.config.ts'),'-i',join(root,'app/globals.css'),'-o',cssPath,'--content',html],{cwd:root,stdio:'inherit'});
  const css=readFileSync(cssPath,'utf8');
  for(const [engine,driver] of [['chromium',chromium],['webkit',webkit]]) {
    const browser=await driver.launch({headless:true});
    try {
      for(const [name,width,height,touch] of profiles) {
        for(const sheet of [false,true]) {
          const label=engine+'/'+name+'/'+(sheet?'sheet':'center');
          const context=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch,deviceScaleFactor:1,offline:true});
          try {
            const page=await context.newPage();
            await page.setContent(fixture(sheet));
            await page.addStyleTag({content:css});
            await sample(page,height);
            assertNormal(await measure(page),height,0,label+'/open');
            const reduced=Math.min(482,height-40);
            await sample(page,reduced,20);
            assertNormal(await measure(page),reduced,20,label+'/reduced');
            await sample(page,240,25,true);
            await assertCompact(page,240,25,label+'/compact');
            await sample(page,height);
            await page.locator('#frame').evaluate(el=>{el.scrollTop=0;});
            assertNormal(await measure(page),height,0,label+'/restored');
            await sample(page,null);
            assertNormal(await measure(page),height,0,label+'/fallback');
            // CSS-only short layout (no viewport sample).
            await page.setViewportSize({width,height:300});
            await assertCompact(page,300,0,label+'/short-css-fallback');
            console.log('MUX-02 dialog fixture PASS '+label+' open/reduced/compact/restored/fallback/short-css');
          } finally { await context.close(); }
        }
      }
      for (const [name,width,height,touch] of profiles) {
        const label=engine+'/'+name+'/fullscreen';
        const context=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch,deviceScaleFactor:1,offline:true});
        try {
          const page=await context.newPage();
          await page.setContent(fullFixture());
          await page.addStyleTag({content:css});
          await sample(page,height,0,height<420);
          if(height<420) {
            await assertCompact(page,height,0,label+'/open-compact');
            await page.locator('#frame').evaluate(el=>{el.scrollTop=0;});
          } else assertNormal(await measure(page),height,0,label+'/open');
          await page.locator('#input').fill('尚未儲存的草稿');
          const reduced=Math.min(482,height-40);
          await sample(page,reduced,20,reduced<420);
          assert.equal(await page.locator('#input').inputValue(),'尚未儲存的草稿',label+' draft after resize');
          assert.equal(await page.locator('#input').evaluate(el=>el===document.activeElement),true,label+' focus after resize');
          if(reduced<420) await assertCompact(page,reduced,20,label+'/reduced-compact');
          else assertNormal(await measure(page),reduced,20,label+'/reduced');
          await page.locator('#frame').evaluate(el=>{el.scrollTop=0;});
          await sample(page,240,25,true);
          await assertCompact(page,240,25,label+'/compact');
          await sample(page,height,0,height<420);
          await page.locator('#frame').evaluate(el=>{el.scrollTop=0;});
          if(height<420) await assertCompact(page,height,0,label+'/restored-compact');
          else assertNormal(await measure(page),height,0,label+'/restored');
          assert.equal(await page.locator('#input').inputValue(),'尚未儲存的草稿',label+' draft after restore');
          await page.locator('#frame').evaluate(el=>{el.scrollTop=0;});
          await sample(page,null);
          if(height<420) await assertCompact(page,height,0,label+'/fallback-compact');
          else assertNormal(await measure(page),height,0,label+'/fallback');
          await page.locator('#frame').evaluate(el=>{el.scrollTop=0;});
          await page.setViewportSize({width,height:380});
          await assertCompact(page,380,0,label+'/short-css-fallback');
          console.log('MUX-02c form fixture PASS '+label+' open/reduced/compact/restored/fallback/short-css; draft/focus');
        } finally { await context.close(); }
      }
      const largeText=await browser.newContext({viewport:{width:320,height:568},isMobile:true,hasTouch:true,offline:true});
      try {
        const page=await largeText.newPage();
        await page.setContent(fixture(false));
        await page.addStyleTag({content:css+'\nhtml { font-size: 200%; }'});
        await sample(page,568,0,false);
        assertNormal(await measure(page),568,0,engine+'/bounded dialog without large-text opt-in');
        for(const [label,html] of [['dialog',fixture(false,true)],['fullscreen',fullFixture()]]) {
          await page.setContent(html);
          await page.addStyleTag({content:css+'\nhtml { font-size: 200%; }'});
          await sample(page,568,0,false);
          await assertCompact(page,568,0,engine+'/'+label+'/200% text');
          const geometry=await measure(page);
          assert.ok(geometry.scrollWidth<=geometry.width+1,engine+'/'+label+' no horizontal overflow at 200% text');
        }
        console.log('MUX-02 '+engine+' 200% text can scroll to dialog and fullscreen actions');
      } finally { await largeText.close(); }
      const context=await browser.newContext({viewport:{width:1440,height:900},offline:true});
      try {
        const page=await context.newPage();
        await page.setContent(fixture(false));
        await page.addStyleTag({content:css});
        await sample(page,240,25,true);
        const m=await measure(page);
        closeTo(m.frame.height,900,engine+'/desktop preserves frame height');
        closeTo(m.frame.top,0,engine+'/desktop preserves frame top');
        console.log('MUX-02 dialog fixture PASS '+engine+'/desktop unchanged');
        await page.setContent(fullFixture());
        await page.addStyleTag({content:css});
        await sample(page,240,25,true);
        const fullDesktop=await measure(page);
        closeTo(fullDesktop.frame.height,900,engine+'/desktop form preserves frame height');
        closeTo(fullDesktop.frame.top,0,engine+'/desktop form preserves frame top');
        assert.ok(fullDesktop.panel.height<=900,engine+'/desktop form stays bounded');
        console.log('MUX-02c form fixture PASS '+engine+'/desktop unchanged');
      } finally { await context.close(); }
    } finally { await browser.close(); }
  }
  console.log('MUX-02 dialog layout fixture matrix passed; not native keyboard or authenticated React E2E');
} finally { rmSync(temp,{recursive:true,force:true}); }
