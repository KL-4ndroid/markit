import assert from 'node:assert/strict';
import { readSelectedFee, reconcileSelectedFees } from '../lib/market-text-import/selected-fee';
const verify=(raw:string,days:number|undefined,total:number)=>{
 const result=readSelectedFee(raw,days);
 assert.equal(result.state,'verified',raw);
 if(result.state==='verified')assert.equal(result.calculation.total,total,raw);
};
verify('NT$ 800/日 × 2天，合計1600元',2,1600);
verify('NT$ 200/張/場 × 1張',2,200);
verify('NT$ 50/張/日 × 2張 × 2天',2,200);
verify('TWD 500',2,500);
verify('ＮＴ＄ １,２３４',undefined,1234);
verify('NT$ 0',undefined,0);
for(const [raw,days] of [
 ['800元',2],['USD 800',2],['NT$ 800/日 × 2天，合計1800元',2],
 ['NT$ 800/日 × 2天',3],['NT$ 800/日',2],['NT$ 50/張/日 × 2張',2],
 ['NT$ 200/張 × 1支',2],['NT$ 12,34',2],['NT$ -800',2],['NT$ 800.5',2],
 ['NT$ 9007199254740992',2],['NT$ 800 × 2天',2],['NT$ 50/張 × 0張',2],
 ['NT$ 50/張/日 × 2張 × 2天，合計500元',2],['NT$ 200/日/日 × 2天',2]
] as const)assert.equal(readSelectedFee(raw,days).state,'review',raw);
assert.equal(reconcileSelectedFees([1600,200,200,500],2500),true);
assert.equal(reconcileSelectedFees([1600,200,200,500],2600),false);
assert.equal(reconcileSelectedFees([1600,-200],1400),false);
assert.equal(reconcileSelectedFees([],0),false);
assert.equal(reconcileSelectedFees([Number.MAX_SAFE_INTEGER,1],Number.MAX_SAFE_INTEGER),false);
console.log('market text import V2 selected fee arithmetic passed');
