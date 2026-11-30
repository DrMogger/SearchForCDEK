import {parentPort,workerData} from 'node:worker_threads';
import pg from 'pg';
pg.types.setTypeParser(20,v=>{const n=Number(v);if(!Number.isSafeInteger(n))throw new Error('Integer exceeds JS safe range');return n});
pg.types.setTypeParser(1700,Number);
let client,broken=true,inTransaction=false,transactionLost=false;
function disconnect(origin){if(origin!==client)return;broken=true;if(inTransaction)transactionLost=true;inTransaction=false}
async function connect(){
 if(client&&!broken)return;
 if(client)try{await client.end()}catch{}
 const current=new pg.Client({connectionString:workerData.url,application_name:'gruzopotok-'+workerData.role,connectionTimeoutMillis:10000,statement_timeout:30000,lock_timeout:10000,idle_in_transaction_session_timeout:60000});
 client=current;current.on('error',()=>disconnect(current));current.on('end',()=>disconnect(current));
 await current.connect();if(workerData.schema)await current.query(`SET search_path TO "${workerData.schema}",public`);broken=false;
}
parentPort.on('message',async({sql,args,signal,port,close})=>{
 try{
  if(close){if(client)await client.end();port.postMessage({result:{rows:[],rowCount:0}});return}
  const rollback=/^ROLLBACK\s*;?$/i.test(sql.trim());
  if(transactionLost){if(rollback){transactionLost=false;port.postMessage({result:{rows:[],rowCount:0}});return}throw Object.assign(new Error('PostgreSQL transaction lost; rollback required'),{code:'GP_TX_LOST'})}
  await connect();
  const result=await client.query(sql,args?.length?args:undefined);
  if(/^BEGIN\s*;?$/i.test(sql.trim()))inTransaction=true;
  if(/^(?:COMMIT|ROLLBACK)\s*;?$/i.test(sql.trim()))inTransaction=false;
  const r=Array.isArray(result)?result.at(-1):result;port.postMessage({result:{rows:r?.rows||[],rowCount:r?.rowCount||0}});
 }catch(e){if(/^(?:08|ECONN|EPIPE|57P0)/.test(e.code||'')||/connection (?:terminated|closed)/i.test(e.message||''))disconnect(client);port.postMessage({error:{message:e.message,code:e.code,detail:e.detail}})}
 finally{Atomics.store(new Int32Array(signal),0,1);Atomics.notify(new Int32Array(signal),0);port.close()}
});
