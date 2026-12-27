import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolveWorkspace } from '@/lib/markets/workspace-resolver';
import type { Market } from '@/types/db';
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
ok('role zones preserved in resolver', () => {
  const market = {
    id: 'm1', owner_id: 'owner', name: '市集', location: '場地', status: 'paid',
    startDate:'2026-12-27',endDate:'2026-12-27',startTime:'10:00',endTime:'18:00',
    registrationFee:0,boothCost:0,createdAt:1,updatedAt:1,
  } as Market;
  for (const [hour, owner, staff] of [[8,'manage','tasks'],[11,'live','live'],[21,'overview','records']] as const) {
    const context = { market, now: new Date(2026,11,27,hour) };
    assert.equal(resolveWorkspace({...context, canRecord:true}).zone, owner);
    assert.equal(resolveWorkspace({...context, isStaff:true}).zone, staff);
    assert.equal(resolveWorkspace(context).zone, 'arrangement');
    assert.equal(resolveWorkspace({...context, isStaff:true, task:'costs'}).taskAllowed, false);
  }
});
ok('home still no money',()=>{assert.ok(!/NT\$|totalRevenue/.test(read('components/home/TodayMarketCard.tsx')));});
console.log(`phase3b ${pass} pass`);
