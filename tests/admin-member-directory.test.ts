import test from 'node:test';
import assert from 'node:assert/strict';
import {respond} from '../app/admin/http';
import type {AdminRuntime} from '../app/admin/runtime';
const origin='https://admin.example.test',handle='A'.repeat(43),id='00000000-0000-4000-8000-000000000101';
test('directory opens automatically for platform admin, searches and pages with POST, and escapes profile data',async()=>{
 let platform=true,authorized=true,calls=0;
 const storage={
  authorize:async()=>authorized?{rows:[{capability:platform?'member.manage_platform':'member.read_minimal',owner_id:platform?null:id}]}:null,
  directoryAvailable:async()=>true,
  listMembers:async(_:string,query:string,index:number)=>{calls++;return platform&&authorized?{total:'26',members:[{id,display_name:index===0?'<script>Test</script>':null,email:'test@example.test'}]}:null;}
 };
 const runtime={origin,csrfKey:Buffer.alloc(32,1),available:async()=>true,storage} as unknown as AdminRuntime;
 const request=(params?:Record<string,string>,site=origin)=>respond(new Request(origin+'/admin',{method:params?'POST':'GET',headers:{host:new URL(origin).host,cookie:'__Host-stallight-admin-session='+handle,...(params?{origin:site}:{})},...(params?{body:new URLSearchParams(params)}:{})}),runtime);
 const first=await request();assert.equal(first.status,200);const html=await first.text();assert.match(html,/會員列表/);assert.match(html,/&lt;script&gt;Test/);assert.doesNotMatch(html,/<script>/);assert.match(html,/test@example.test/);assert.match(html,new RegExp(id));assert.match(html,/管理訂閱/);assert.match(html,/下一頁/);
 const csrf=html.match(/name="action" value="directory"><input type="hidden" name="csrf" value="([A-Za-z0-9_-]{43})"/)?.[1];assert.ok(csrf);
 const form={action:'directory',csrf,query:'test',page:'1'};
 assert.equal((await request(form,'https://untrusted.test')).status,403);
 assert.equal((await request({...form,csrf:'B'.repeat(43)})).status,403);
 assert.equal((await request({...form,page:'-1'})).status,400);
 assert.equal(calls,1);
 const second=await request(form);assert.equal(second.status,200);assert.match(await second.text(),/未設定名稱/);
 platform=false;assert.doesNotMatch(await (await request()).text(),/test@example.test/);
 assert.equal((await request(form)).status,403);
 authorized=false;assert.match(await (await request()).text(),/管理員登入/);
});
