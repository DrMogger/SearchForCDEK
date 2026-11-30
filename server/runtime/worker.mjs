import {hostname} from 'node:os';
import {recoverTask,taskIsCurrent} from './recovery.mjs';
import {closeBrowser} from '../page-fetch.mjs';
import {randomUUID} from 'node:crypto';
import {createQueue,queuePool,publishOutbox} from './queue.mjs';
import {handlers,schedules} from './handlers.mjs';
import {loadConnections} from '../connections.mjs';
import {safeError} from '../net.mjs';
export async function startWorker(s,{role,env=process.env,configPath,backupDirectory}){
 const boss=await createQueue(env),pool=queuePool(env),id=randomUUID(),instance=process.env.HOSTNAME||hostname();let stopping=false,publishing=false;
 const heartbeat=()=>s.run("INSERT INTO runtime_heartbeats(id,role,pid,instance,state) VALUES(?,?,?,?,'running') ON CONFLICT(id) DO UPDATE SET last_seen=now(),state='running'",id,role,process.pid,instance);
 const dispatch=async()=>{if(stopping||publishing||role==='browser-worker')return;publishing=true;try{await publishOutbox(pool,boss,{scheduling:env.SCHEDULER_ENABLED!=='0'})}catch(e){s.audit('queue_dispatch_error',role,safeError(e))}finally{publishing=false}};
 const all=handlers(s,env,{backupDirectory}),browserQueues=new Set(['gp.research','gp.scan']);
 for(const [name,handler] of Object.entries(all)){
  if(browserQueues.has(name)!==(role==='browser-worker'))continue;
  await boss.work(name,{batchSize:name==='gp.contact'?3:1,pollingIntervalSeconds:1,includeMetadata:true},async jobs=>{
   return Promise.all(jobs.map(async job=>{if(configPath)loadConnections(configPath,env);s.run("INSERT INTO job_runs(id,queue,entity_id,handler_version,state) VALUES(?,?,?,'architecture-1','running') ON CONFLICT(id) DO UPDATE SET state='running',started_at=now(),finished_at=NULL,error=''",job.id,name,job.data?.id||null);try{if(env.SCHEDULER_ENABLED==='0'&&Object.hasOwn(schedules,name)){s.run("UPDATE job_runs SET state='disabled',finished_at=now() WHERE id=?",job.id);return {disabled:true}}if(!taskIsCurrent(s,name,job.data)){s.run("UPDATE job_runs SET state='superseded',finished_at=now() WHERE id=?",job.id);return {superseded:true}}recoverTask(s,name,job.data?.id);const result=await handler(job.data||{});s.run("UPDATE job_runs SET state='succeeded',finished_at=now() WHERE id=?",job.id);return result||{ok:true}}catch(e){s.run("UPDATE job_runs SET state='failed',finished_at=now(),error=? WHERE id=?",safeError(e),job.id);throw e}}));
  });
 }
 if(role==='worker'&&env.SCHEDULER_ENABLED!=='0')for(const [name,cron] of Object.entries(schedules))await boss.schedule(name,cron,{}, {tz:'UTC'});
 heartbeat();await dispatch();const heart=setInterval(heartbeat,15000),pump=setInterval(()=>void dispatch(),2000);
 return async()=>{stopping=true;clearInterval(heart);clearInterval(pump);s.run("UPDATE runtime_heartbeats SET state='draining',last_seen=now() WHERE id=?",id);await boss.stop({graceful:true,timeout:120000});while(publishing)await new Promise(r=>setTimeout(r,50));await pool.end();await closeBrowser();s.run("UPDATE runtime_heartbeats SET state='stopped',last_seen=now() WHERE id=?",id)};
}
