import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateReadPolicy, POLICY_ROLES, READ_CAPABILITIES, SESSION_LIMITS } from './read-policy.mjs';

const NOW = 1_800_000_000_000;
const platform = {kind:'platform'};
const account = {kind:'account',id:'synthetic-account-a'};
const owner = {kind:'owner',id:'synthetic-owner-a'};
const ticket = {kind:'ticket',id:'synthetic-ticket-a'};
const scopeFor = cap => cap === 'member.read_minimal' ? account :
  cap === 'billing.read_summary' ? owner : cap === 'support.assigned' ? ticket : platform;
const req = (capability,scope=scopeFor(capability)) => ({capability,scope});
const fixture = overrides => ({
  identityKind:'platform_admin',audience:'stallight-admin',principalState:'active',
  sessionState:'active',assurance:'aal2',principalId:'synthetic-admin',
  sessionPrincipalId:'synthetic-admin',issuedAtMs:NOW-60_000,lastSeenAtMs:NOW-1000,
  checkedAtMs:NOW,expiresAtMs:NOW+60_000,roles:['ops'],
  grants:[req('overview.read')],...overrides,
});
const allowed = (state,request,now=NOW) => evaluateReadPolicy(state,request,now).allowed;
const expected = {
  super_admin:['admin.roles.read','audit.read','governance.read_status'],
  ops:['overview.read','member.read_minimal','beta.read','announcement.read'],
  finance:['billing.read_summary','price.read','cost.read_aggregate'],
  product:['overview.read','analytics.read_aggregate','beta.read','release.read'],
  support:['support.assigned','member.read_minimal'],
  developer:['health.read_sanitized','release.read'],
  analyst:['overview.read','analytics.read_aggregate','cost.read_aggregate'],
};
test('role and capability catalogs are exact and unique',()=>{
  assert.deepEqual([...POLICY_ROLES].sort(),Object.keys(expected).sort());
  assert.deepEqual([...READ_CAPABILITIES].sort(),[...new Set(Object.values(expected).flat())].sort());
});
for(const role of POLICY_ROLES)for(const cap of READ_CAPABILITIES){
  test('matrix '+role+' / '+cap,()=>{
    assert.equal(allowed(fixture({roles:[role],grants:[req(cap)]}),req(cap)),expected[role].includes(cap));
  });
}
for(const [label,overrides] of [
  ['anonymous',{identityKind:'anonymous'}],['product user',{identityKind:'product_user'}],
  ['owner',{roles:['owner']}],['manager',{roles:['manager']}],['operator',{roles:['operator']}],
  ['viewer',{roles:['viewer']}],['mixed product role',{roles:['ops','owner']}],
  ['unknown role',{roles:['constructor']}],['duplicate roles',{roles:['ops','ops']}],
  ['no role',{roles:[]}],['wrong audience',{audience:'stallight-app'}],
  ['principal inactive',{principalState:'inactive'}],['principal revoked',{principalState:'revoked'}],
  ['session revoked',{sessionState:'revoked'}],['no MFA',{assurance:'aal1'}],
  ['MFA unknown',{assurance:undefined}],['subject mismatch',{sessionPrincipalId:'different'}],
  ['empty principal',{principalId:''}],['missing expiry',{expiresAtMs:undefined}],
  ['expired exactly',{expiresAtMs:NOW}],['future snapshot',{checkedAtMs:NOW+1}],
  ['stale snapshot',{checkedAtMs:NOW-SESSION_LIMITS.snapshotMs-1,lastSeenAtMs:NOW-SESSION_LIMITS.snapshotMs-1}],
  ['idle boundary',{issuedAtMs:NOW-SESSION_LIMITS.idleMs,lastSeenAtMs:NOW-SESSION_LIMITS.idleMs}],
  ['absolute boundary',{issuedAtMs:NOW-SESSION_LIMITS.absoluteMs,expiresAtMs:NOW+1}],
  ['oversized session',{expiresAtMs:NOW+SESSION_LIMITS.absoluteMs}],
  ['invalid numeric time',{checkedAtMs:NaN}],['inconsistent time',{lastSeenAtMs:NOW+1}],
  ['no grant',{grants:[]}],['malformed grant',{grants:[req('overview.read'),null]}],
  ['unrecognized grant',{grants:[req('overview.read'),req('unknown.read')]}],
  ['wildcard grant',{grants:[{capability:'*',scope:platform}]}],
])test('deny '+label,()=>assert.equal(allowed(fixture(overrides),req('overview.read')),false));
for(const [label,cap,role,scope] of [
  ['account','member.read_minimal','ops',account],
  ['owner','billing.read_summary','finance',owner],
  ['ticket','support.assigned','support',ticket],
])test('exact '+label+' scope only',()=>{
  const state=fixture({roles:[role],grants:[req(cap,scope)]});
  assert.equal(allowed(state,req(cap,scope)),true);
  for(const bad of [platform,{...scope,id:'different'},{...scope,id:'*'},{...scope,id:'all'},{...scope,id:''},{kind:scope.kind},null])
    assert.equal(allowed(state,req(cap,bad)),false);
});
test('no broad role inheritance; explicit grant required even for super admin',()=>{
  const state=fixture({roles:['super_admin','finance'],grants:[req('billing.read_summary',owner)]});
  assert.equal(allowed(state,req('billing.read_summary',owner)),true);
  assert.equal(allowed(state,req('admin.roles.read')),false);
  assert.equal(allowed(state,req('member.read_minimal')),false);
});
for(const cap of ['admin.roles.manage','price.approve','release.operational','billing.refund','billing.write','member.export','governance.delete','sales.read_raw','photos.read','*','__proto__'])test('deny unimplemented or private action '+cap,()=>{
  assert.equal(allowed(fixture({roles:['super_admin'],grants:[req(cap)]}),req(cap)),false);
});
test('reject malformed inputs and platform id',()=>{
  for(const bad of [null,undefined,[],{},'admin']) assert.equal(allowed(bad,req('overview.read')),false);
  assert.equal(allowed(fixture(),null),false);
  assert.equal(allowed(fixture(),req('overview.read',{kind:'platform',id:'anything'})),false);
  assert.equal(allowed(fixture(),req('overview.read'),NaN),false);
});
test('snapshot freshness boundary is inclusive, expiry and idle are exclusive',()=>{
  const state=fixture({checkedAtMs:NOW-SESSION_LIMITS.snapshotMs,lastSeenAtMs:NOW-SESSION_LIMITS.snapshotMs});
  assert.equal(allowed(state,req('overview.read')),true);
  assert.equal(allowed(state,req('overview.read'),NOW+1),false);
});
