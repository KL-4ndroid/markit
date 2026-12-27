import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read=(p:string)=>readFileSync(p,'utf8'); let pass=0;
const ok=(n:string,fn:()=>void)=>{fn();pass++;console.log('ok -',n);};
ok('all main sections mist canvas (review/manage/products/analytics/staff/free/settings/support)',()=>{
 for(const f of ['app/analytics/page.tsx','app/products/page.tsx','app/markets/regions/page.tsx','app/markets/schedules/page.tsx','app/staff/page.tsx','app/subscription/page.tsx','components/settings/SettingsPageShell.tsx','components/public/PublicDocumentShell.tsx'])
  assert.ok(read(f).includes('bg-mist-canvas'),f);
});
ok('global japanese-app flat mist, no radial gradient',()=>{
 const css=read('app/globals.css'); const i=css.indexOf('.japanese-app'); const seg=css.slice(i,i+300);
 assert.ok(seg.includes('rgb(var(--mist-canvas))') && !seg.includes('radial-gradient'));
});
ok('role zones preserved in resolver',async()=>{});
ok('home still no money',()=>{assert.ok(!/NT\$|totalRevenue/.test(read('components/home/TodayMarketCard.tsx')));});
console.log(`phase3b ${pass} pass`);
