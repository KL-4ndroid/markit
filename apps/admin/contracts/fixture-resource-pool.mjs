// Unix-socket disposable PostgreSQL 17 only. No live DB URL or generic runtime.
import pg from 'pg';
export const FIXTURE_DB_LIMITS=Object.freeze({max:2,connectionTimeoutMillis:1000,statementMs:1000,lockMs:200,idleTransactionMs:3000,transactionMs:5000});
export function createFixtureResourcePool(socket){
 if(typeof socket!=='string'||!/^\/tmp\/stallight-admin-socket-[A-Za-z0-9]+$/.test(socket))throw Error('Fixture pool unavailable');
 const limits=FIXTURE_DB_LIMITS;
 const pool=new pg.Pool({host:socket,port:5432,user:'postgres',database:'admin_fixture_db',
  max:limits.max,connectionTimeoutMillis:limits.connectionTimeoutMillis,
  options:'-c statement_timeout='+limits.statementMs+' -c lock_timeout='+limits.lockMs+
   ' -c idle_in_transaction_session_timeout='+limits.idleTransactionMs+' -c transaction_timeout='+limits.transactionMs});
 // Consume idle pool errors without logging private detail; pg removes dead clients.
 pool.on('error',()=>{});
 return Object.freeze({
  async transaction(work){
   if(typeof work!=='function')throw Error('Fixture transaction unavailable');
   const c=await pool.connect();let broken=false,open=true,terminalError;
   const onError=error=>{
    broken=true;
    // pg can report a server FATAL followed by a generic socket-close error.
    if(!terminalError||(error.severity==='FATAL'&&terminalError.severity!=='FATAL'))terminalError=error;
   };c.on('error',onError);
   try{
    await c.query('BEGIN');
    await c.query('SET LOCAL ROLE fixture_resource_worker');
    // This port is trusted test code only, not a request-selected SQL interface.
    const result=await work((sql,values=[])=>{
     if(!open||broken)throw terminalError??Error('Fixture transaction unavailable');
     return c.query(sql,values);
    });
    open=false;
    if(broken)throw terminalError??Error('Fixture transaction unavailable');
    const committed=await c.query('COMMIT');
    if(committed.command!=='COMMIT')throw Error('Fixture commit unavailable');
    return result;
   }catch(e){
    open=false;
    if(!broken)try{await c.query('ROLLBACK');}catch{broken=true;}
    // With an active query, pg delivers the backend error to that query.
    throw e?.severity==='FATAL'?e:terminalError??e;
   }finally{open=false;c.removeListener('error',onError);c.release(broken);}
  },
  close:()=>pool.end()
 });
}
