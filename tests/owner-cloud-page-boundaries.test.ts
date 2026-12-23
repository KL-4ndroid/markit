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
  // A count is authoritative for termination; observed page sizes are not.
  for (const size of [0, 217, 283, 566, 783, 1000, 1501]) {
    for (const caps of [[500], [283], [500, 200, 83]]) {
      const expected = Array.from({length:size}, (_,i)=>i);
      let calls = 0;
      const rows = await readOwnerCountedPages(async (start,end)=>{
        const cap = caps[calls % caps.length];
        return {rows:expected.slice(start,Math.min(end+1,start+cap)),count:calls++ === 0 ? size : null};
      }, {pageSize:500});
      assert.deepEqual(rows,expected);
      if (size === 783 && caps.length === 1 && caps[0] === 500) assert.equal(calls,2);
    }
  }
  // Without count, a changing cap must not silently truncate the history.
  const expected = Array.from({length:783}, (_,i)=>i);
  const offsets: number[] = [];
  const read = async (start:number,end:number) => {
    offsets.push(start);
    return {rows:expected.slice(start,Math.min(end+1,start+(start===0?500:200))),count:null};
  };
  assert.deepEqual(await readOwnerCountedPages(read,{pageSize:500}),expected);
  assert.deepEqual(offsets,[0,500,700,783]);
  await assert.rejects(readOwnerCountedPages(async(start)=>{
    if(start===500) throw new Error('second page timeout');
    return {rows:Array.from({length:500},(_,i)=>i),count:null};
  },{pageSize:500}),/second page timeout/);
  await assert.rejects(readOwnerCountedPages(async()=>({rows:[],count:783}),{pageSize:1000}),/truncated/);
  await assert.rejects(readCloudPages(async()=>{throw new Error('page fault');},{pageSize:1000}),/page fault/);
  console.log('PASS owner page boundaries');
}
void main();
void (async () => {
  // Exact count: remaining pages overlap two at a time, never an empty page.
  for (const [size, count, expectedMax, expectedStarts] of [
    [2500, 2500, 2, [0, 1000, 2000]],
    [2000, 2000, 1, [0, 1000]],
    // Count unavailable: serial fallback, empty terminal page required.
    [2000, null, 1, [0, 1000, 2000]],
  ] as const) {
    const expected = Array.from({ length: size }, (_, i) => i);
    const starts: number[] = [];
    let inFlight = 0;
    let maxInFlight = 0;
    const rows = await readOwnerCountedPages(async (start, end) => {
      starts.push(start);
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise(resolve => setTimeout(resolve, 5));
      inFlight -= 1;
      return { rows: expected.slice(start, end + 1), count };
    }, { pageSize: 1000 });
    assert.deepEqual(rows, expected);
    assert.deepEqual(starts, expectedStarts);
    assert.equal(maxInFlight, expectedMax);
  }
  console.log('PASS counted pages parallel/serial');
})();
