import assert from 'node:assert/strict';
import { installSessionStatePort } from '../lib/platform/session-state-capability';
import { productListStateKey, readProductListState, writeProductListState } from '../lib/products/product-list-return-state';
import { clampListScroll } from '../lib/navigation/list-scroll-position';

const values = new Map<string,string>();
const restore = installSessionStatePort({read:key=>values.get(key)??null,write:(key,value)=>{values.set(key,value);}});
try {
  const owner = productListStateKey('a','a',false);
  assert.equal(owner,'product-list:return-state:v2:a:a:owner');
  const state = {category:'accessory',query:'耳環',showInactive:true,scrollY:420} as const;
  writeProductListState(owner,state);
  assert.deepEqual(readProductListState(owner),state);
  writeProductListState(owner,{...state,showInactive:false,needsRestock:true});
  assert.deepEqual(readProductListState(owner),{...state,showInactive:false,needsRestock:true});
  values.set(owner,JSON.stringify({...state,needsRestock:'true'}));
  assert.deepEqual(readProductListState(owner),state);
  values.set('product-list:return-state:v2:a:b:staff',JSON.stringify(state));
  const viewer=productListStateKey('a','b',true,'viewer');
  const manager=productListStateKey('a','b',true,'manager');
  assert.equal(readProductListState(viewer),null);
  writeProductListState(viewer,{...state,showInactive:false});
  assert.equal(readProductListState(manager),null);
  assert.equal(readProductListState(productListStateKey('b','b',true,'viewer')),null);
  assert.equal(readProductListState(productListStateKey('a','c',true,'viewer')),null);
  assert.notEqual(productListStateKey('a:b','c',true,'viewer'),productListStateKey('a','b:c',true,'viewer'));
  values.set(owner,'null');assert.equal(readProductListState(owner),null);
  values.set(owner,JSON.stringify({category:'all',query:12,showInactive:'true',scrollY:-2}));
  assert.deepEqual(readProductListState(owner),{category:'all',query:'',showInactive:false,scrollY:0});
  assert.equal(clampListScroll(420,2000,500),420);
  assert.equal(clampListScroll(420,700,500),200);
  assert.equal(clampListScroll(420,200,500),0);
} finally {restore();}
console.log('PASS scoped product return state and common scroll bounds');
