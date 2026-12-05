import test from 'node:test';
import assert from 'node:assert/strict';
import { respond } from '../app/admin/http';
import type { AdminRuntime } from '../app/admin/runtime';
const origin='https://admin.example.test';
const owner='00000000-0000-4000-8000-000000000101';
const id='00000000-0000-4000-8000-000000000123';
const session='A'.repeat(43);
const csrf=(body:string,action:string)=>{
 const forms=body.match(/<form method="post">[\s\S]*?<\/form>/g)??[];
 const form=forms.find(f=>f.includes('name="action" value="'+action+'"'));
 const token=form?.match(/name="csrf" value="([A-Za-z0-9_-]{43})"/)?.[1];
 assert.ok(token,'missing action '+action);return token;
};
test('production form handler supports Team, permanent grants, downgrade preview, and old database fallback',async()=>{
 let plan='free',source='free',enabled=false,until:Date|null=null;
 let target='team',expiry:Date|null=null,previewCalls=0,confirmCalls=0;
 const events:{before_plan:string,after_plan:string,reason:string,receipt:string,occurred_at:Date}[]=[];
 const storage={
   authorize:async()=>({rows:[{capability:'member.manage_platform',owner_id:null}]}),
   read:async()=>({found:true,plan_code:plan,plan_source:source,billing_status:'none',entitlement_status:'active',entitlement_ends_at:until,updated_at:new Date()}),
   audit:async()=>events, auditPlan:async()=>events,
   planAvailable:async()=>enabled,
   previewPlan:async (_:string,p:{target:string,expiresAt:Date|null,owner:string,reason:string})=>{
     assert.equal(p.owner,owner);target=p.target;expiry=p.expiresAt;previewCalls++;
     return {preview_id:id,before_plan:plan,after_plan:target,grant_until:expiry};
   },
   confirmPlan:async (_:string,ref:string)=>{
     assert.equal(ref,id);confirmCalls++;events.push({before_plan:plan,after_plan:target,reason:'approved_exception',receipt:id,occurred_at:new Date()});
     plan=target;source=target==='free'?'free':'admin';until=expiry;return id;
   }
 };
 const runtime={origin,csrfKey:Buffer.alloc(32,1),available:async()=>true,storage} as unknown as AdminRuntime;
 const get=()=>respond(new Request(origin+'/admin',{headers:{host:new URL(origin).host,cookie:'__Host-stallight-admin-session='+session}}),runtime);
 const post=(values:Record<string,string>,requestOrigin=origin)=>respond(new Request(origin+'/admin',{method:'POST',headers:{host:new URL(origin).host,origin:requestOrigin,cookie:'__Host-stallight-admin-session='+session},body:new URLSearchParams(values)}),runtime);
 const home=await (await get()).text();
 const find=async()=>{const r=await post({action:'search',account:owner,csrf:csrf(home,'search')});assert.equal(r.status,200);return r.text();};
 let body=await find();assert.match(body,/授予 Pro/);assert.doesNotMatch(body,/Team｜最高等級/);
 enabled=true;body=await find();assert.match(body,/Team｜最高等級/);assert.match(body,/永久授權/);
 const params={action:'preview_plan',account:owner,csrf:csrf(body,'preview_plan'),intent:'team',days:'permanent',reason:'approved_exception'};
 assert.equal((await post({...params,days:'366'})).status,400);
 assert.equal((await post({...params,csrf:'A'.repeat(43)})).status,403);
 assert.equal((await post(params,'https://untrusted.test')).status,403);assert.equal(previewCalls,0);
 const preview=await post(params);assert.equal(preview.status,200);
 body=await preview.text();assert.match(body,/Free → Team/);assert.match(body,/永久授權（可撤銷）/);assert.equal(expiry,null);
 const result=await post({action:'confirm_plan',account:owner,preview:id,csrf:csrf(body,'confirm_plan')});
 assert.equal(result.status,200);body=await result.text();assert.match(body,/id="effective-plan">Team/);assert.equal(confirmCalls,1);
 const downgrade=await post({...params,csrf:csrf(body,'preview_plan'),intent:'pro',days:'365'});
 assert.equal(downgrade.status,200);body=await downgrade.text();assert.match(body,/Team → Pro/);assert.match(body,/確認後將暫停員工協作權限/);assert.ok((expiry as Date | null) instanceof Date);
 const committed=await post({action:'confirm_plan',account:owner,preview:id,csrf:csrf(body,'confirm_plan')});assert.equal(committed.status,200);
 assert.match(await committed.text(),/id="effective-plan">Pro/);
 source='billing';body=await find();assert.match(body,/付費或其他來源訂閱僅供查閱/);assert.doesNotMatch(body,/name="action" value="preview_plan"/);
});
