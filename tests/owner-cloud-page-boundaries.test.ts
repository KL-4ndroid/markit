import assert from 'node:assert/strict';
import { readCloudPages, readOwnerCountedPages } from '../lib/sync/bounded-cloud-reading';
async function main() {
  for (const size of [783,850,1000,1001,1501]) {
    const expected = Array.from({length:size}, (_,i)=>i);
    const ranges: number[][] = [];
    const rows = await readCloudPages(async (start,end)=>{
      ranges.push([start,end]); return expected.slice(start,end+1);
    }, {pageSize:1000,concurrency:1});
    assert.deepEqual(rows,expected);
    assert.equal(ranges.length,Math.floor(size/1000)+1);
    assert.deepEqual(ranges[0],[0,999]);
  }
  for (const size of [783,850,1000,1001,1501]) {
    for (const cap of [500,1000]) {
      const expected = Array.from({length:size}, (_,i)=>i);
      let calls = 0;
      const rows = await readOwnerCountedPages(async (start,end)=>{
        calls++; return {rows:expected.slice(start,Math.min(end+1,start+cap)),count:size};
      }, {pageSize:1000});
      assert.deepEqual(rows,expected);
      assert.equal(calls,Math.ceil(size/cap));
    }
  }
  for (const size of [0, 499, 500, 783, 850, 1000, 1001, 1501]) {
    for (const cap of [250, 500]) {
      const expected = Array.from({length:size}, (_,i)=>i);
      const offsets: number[] = [];
      const rows = await readOwnerCountedPages(async (start,end)=>{
        offsets.push(start); assert.equal(end-start+1,500);
        return {rows:expected.slice(start,Math.min(end+1,start+cap)),count:null};
      }, {pageSize:500});
      assert.deepEqual(rows,expected);
      assert.equal(offsets.at(-1),size);
    }
  }
  await assert.rejects(readOwnerCountedPages(async(start)=>{
    if(start===500) throw new Error('second page timeout');
    return {rows:Array.from({length:500},(_,i)=>i),count:null};
  },{pageSize:500}),/second page timeout/);
  await assert.rejects(readOwnerCountedPages(async()=>({rows:[],count:783}),{pageSize:1000}),/truncated/);
  await assert.rejects(readCloudPages(async()=>{throw new Error('page fault');},{pageSize:1000}),/page fault/);
  console.log('PASS owner page boundaries');
}
void main();
