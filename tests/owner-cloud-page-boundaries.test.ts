import assert from 'node:assert/strict';
import { readCloudPages } from '../lib/sync/bounded-cloud-reading';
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
  await assert.rejects(readCloudPages(async()=>{throw new Error('page fault');},{pageSize:1000}),/page fault/);
  console.log('PASS owner page boundaries');
}
void main();
