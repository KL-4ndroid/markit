import assert from 'node:assert/strict';
import { getInitialSyncPresentation } from '../lib/sync/initial-sync-presentation';
import { SyncStatus } from '../lib/sync/sync-runtime-state';
const base={pendingCount:0,isOnline:true,isTakingLonger:false};
assert.equal(getInitialSyncPresentation({...base,status:SyncStatus.SYNCING,downloadProgress:{current:0,total:787,phase:'replaying'}}).canEnterEarly,true);
assert.equal(getInitialSyncPresentation({...base,status:SyncStatus.SYNCING,downloadProgress:{current:500,total:0,phase:'incremental'}}).canEnterEarly,false);
assert.equal(getInitialSyncPresentation({...base,status:SyncStatus.SUCCESS,downloadProgress:{current:787,total:787,phase:'replaying'}}).canEnterEarly,false);
assert.equal(getInitialSyncPresentation({...base,status:SyncStatus.ERROR,downloadProgress:{current:0,total:787,phase:'replaying'}}).canEnterEarly,false);
console.log('background-replay-presentation PASS');
