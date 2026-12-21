// Real HTTP boundary parity with real GoTrue-issued JWTs. No raw token or
// response payload logging; all records are disposable synthetic fixtures.
import assert from 'node:assert/strict';
import type {DbrHttpActors,DbrHttpServices} from './dbr-098-http-services';

export function dbrHttpProbe(s:DbrHttpServices,actors:DbrHttpActors,ids:{market:string;otherMarket:string;otherJournal:string;eventIds:string[]}) {
  let before:unknown;
  return async (phase:'before'|'after',journal:string)=>{
    const read=async (table:Parameters<DbrHttpServices['read']>[0],query:string,actor:keyof DbrHttpActors,range?:string)=>{
      const r=await s.read(table,query,actors[actor],range);
      assert.ok(r.status===200||r.status===206,'DBR authenticated HTTP response: '+table+'/'+actor+' status='+r.status);
      assert.ok(Array.isArray(r.data),'DBR HTTP rows');
      return r.data as Record<string,unknown>[];
    };
    const eventFilter='id=in.('+ids.eventIds.join(',')+')';
    const eventQuery='select=*&order=created_at.asc,id.asc&'+eventFilter;
    const events=await read('owner_accessible_events',eventQuery,'owner','0-9');
    assert.equal(events.length,2);
    assert.deepEqual(events.map(e=>e.id),ids.eventIds);
    assert.equal(events[0].created_at,events[1].created_at,'same timestamp fixture');
    const first=await read('owner_accessible_events',eventQuery,'owner','0-0');
    const second=await read('owner_accessible_events',eventQuery,'owner','1-1');
    assert.deepEqual([...first,...second],events,'two real HTTP range pages');
    const eventBoundary=await read('owner_accessible_events',eventQuery+'&created_at=gte.'+encodeURIComponent(String(events[0].created_at)),'owner','0-9');
    assert.deepEqual(eventBoundary,events);
    assert.equal((await read('owner_accessible_events','select=*&'+eventFilter,'other')).length,0);
    assert.equal((await read('owner_accessible_events','select=*&'+eventFilter,'staff')).length,0);
    const markets=await read('owner_accessible_markets','select=*&id=in.('+ids.market+','+ids.otherMarket+')','owner');
    assert.equal(markets.length,1);assert.equal(markets[0].id,ids.market);
    const freeMarkets=await read('owner_accessible_markets','select=*&id=in.('+ids.market+','+ids.otherMarket+')','other');
    assert.equal(freeMarkets.length,1);assert.equal(freeMarkets[0].id,ids.otherMarket);
    for(const key of ['total_revenue','total_profit','total_interactions','total_deals'])assert.equal(freeMarkets[0][key],null);
    const ownerList=await read('staff_accessible_markets','select=*&access_type=eq.owner&id=eq.'+ids.market+'&order=created_at.desc','owner');
    assert.equal(ownerList.length,1);
    const staffList=await read('staff_accessible_markets','select=*&access_type=eq.staff&id=eq.'+ids.market+'&order=created_at.desc','staff');
    assert.equal(staffList.length,1);
    assert.equal(staffList[0].total_profit,null);
    assert.equal(staffList[0].booth_cost,null);
    const journals=await read('market_journals','select=*&id=eq.'+journal,'owner');
    assert.equal(journals.length,1);
    const freeJournal=await read('market_journals','select=*&id=eq.'+ids.otherJournal,'other');
    assert.equal(freeJournal.length,1);
    for(const actor of ['other','staff'] as const)assert.equal((await read('market_journals','select=*&id=eq.'+journal,actor)).length,0);
    assert.equal((await read('market_journals','select=*&id=eq.'+ids.otherJournal,'owner')).length,0);
    for(const table of ['owner_accessible_events','owner_accessible_markets','staff_accessible_markets','market_journals'] as const){
      const anon=await s.read(table,'select=id');
      // Permission errors are expected; zero rows is also a valid fail-closed
      // outcome if PostgREST/RLS exposes the relation without data.
      assert.ok(anon.status===401||anon.status===403||anon.status===404||(anon.status===200&&Array.isArray(anon.data)&&anon.data.length===0),'anonymous denied');
    }
    const bad=await s.invalidToken('owner_accessible_events');assert.equal(bad.status,401);
    const state={events,markets,freeMarkets,ownerList,staffList,journals,freeJournal};
    if(phase==='before')before=state;
    else {assert.ok(before);assert.deepEqual(state,before,'exact HTTP JSON parity before/after 098 approval');}
  };
}
