import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MARKET_TEXT_IMPORT_V2_CASES } from './fixtures/market-text-import-v2-user-scenarios';

type Case = { id:string; family?:string; inputText:string; referenceDate:string; sourceMode?:string; derivedFrom?:string; split?:string; expected:unknown };
const files=['gmail-scenarios','phase2','phase3','phase3-expansion-b','phase4-expansion-a','phase4-expansion-b','phase5-expansion-a','phase5b-equipment'];
const rows: Case[] = MARKET_TEXT_IMPORT_V2_CASES.map(x=>({...x,sourceMode:'user_reported_synthetic'}));
for(const file of files){
  const parsed=JSON.parse(readFileSync(join(__dirname,'fixtures','market-text-import-v2-'+file+'.json'),'utf8'));
  rows.push(...(parsed.cases??parsed));
}
assert.equal(rows.length,340);
const byId=new Map(rows.map(x=>[x.id,x]));
assert.equal(byId.size,rows.length);
for(const row of rows){
  assert.ok(row.inputText.trim() && /^\d{4}-\d{2}-\d{2}$/.test(row.referenceDate),row.id);
  if(row.derivedFrom){
    const parent=byId.get(row.derivedFrom);
    assert.ok(parent,row.id+' missing parent');
    assert.equal(row.family,parent.family,row.id+' family changed');
    assert.ok(!parent.derivedFrom,row.id+' chained variant');
    assert.notEqual(row.inputText,parent.inputText,row.id+' unchanged variant');
  }
  assert.ok(!row.split||row.split==='development',row.id+' nondevelopment material');
}
// Count equivalence classes, not claimed independent source families.
// Unicode/whitespace equivalence is diagnostic: differences may be intentional.
const groups=new Map<string,Case[]>();
for(const row of rows){
  const key=row.inputText.normalize('NFKC').replace(/\s/g,'');
  groups.set(key,[...(groups.get(key)??[]),row]);
}
const duplicates=[...groups.values()].filter(g=>g.length>1);
console.log('market text import V2 corpus audit: '+JSON.stringify({
  total:rows.length, roots:rows.filter(r=>!r.derivedFrom).length,
  variants:rows.filter(r=>r.derivedFrom).length,normalizedTextGroups:groups.size,
  duplicateGroups:duplicates.length, duplicateExcess:rows.length-groups.size,
  authoredRoots:rows.filter(r=>r.sourceMode==='authored_counterexample'&&!r.derivedFrom).length,
  provisionalFamilyLabels:new Set(rows.map(r=>r.family).filter(Boolean)).size,
  crossFamilyDuplicateGroups:duplicates.filter(g=>new Set(g.map(r=>r.family)).size>1).map(g=>g.map(r=>r.id)),
  certification:'development only; independent source grouping not certified'
}));
