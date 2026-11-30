import {resolve} from 'node:path';
import {loadEnvironment} from './runtime/config.mjs';
import {openDB,Store} from './db.mjs';
import {initializeApplication} from './runtime/schema.mjs';
import {migrateArchitecture,backfillArchitecture} from './runtime/migrations.mjs';
import {startWorker} from './runtime/worker.mjs';
import {createApp} from './http.mjs';
import {runSource} from './worker.mjs';
const {root,configPath}=loadEnvironment(),role=['api','worker','browser-worker'].includes(process.argv[2])?process.argv[2]:process.env.PROCESS_ROLE||'api';
if(!process.env.DATABASE_URL?.match(/^postgres(?:ql)?:/))throw new Error('Задайте DATABASE_URL PostgreSQL. Для переноса прежней базы: npm run migrate:sqlite');
if(!['api','worker','browser-worker'].includes(role))throw new Error('PROCESS_ROLE: api | worker | browser-worker');
process.env.PROCESS_ROLE=role;
const s=new Store(openDB(process.env.DATABASE_URL));
try{s.db.request("SELECT pg_advisory_lock(hashtext('gruzopotok-schema'))");initializeApplication(s);migrateArchitecture(s)}finally{s.db.request("SELECT pg_advisory_unlock(hashtext('gruzopotok-schema'))")}
if(process.argv[2]==='collect'){for(const source of s.all('SELECT id FROM sources WHERE enabled=1'))console.log(source.id,JSON.stringify(await runSource(s,source.id)));s.db.close()}else{
 let close;
 if(role==='api'){
  if(!process.env.ADMIN_PASSWORD||process.env.ADMIN_PASSWORD.length<12)throw new Error('Задайте ADMIN_PASSWORD от 12 символов');
  const app=createApp(s,{webRoot:resolve(root,'web'),configPath});const host=process.env.HOST||'127.0.0.1',port=Number(process.env.PORT||4180);
  await new Promise((resolve,reject)=>{app.once('error',reject);app.listen(port,host,resolve)});
  console.log(`Грузопоток: http://${host}:${port} · PostgreSQL · API`);
  close=()=>new Promise((resolve,reject)=>{app.close(e=>e?reject(e):resolve());app.closeIdleConnections()});
 }else{close=await startWorker(s,{role,configPath,backupDirectory:process.env.BACKUP_DIRECTORY||resolve(root,'backups')});console.log('Грузопоток: PostgreSQL · '+role)}
 let stopping=false;for(const signal of ['SIGTERM','SIGINT'])process.on(signal,async()=>{if(stopping)return;stopping=true;const deadline=setTimeout(()=>process.exit(1),135000);deadline.unref();try{await close();s.db.close();clearTimeout(deadline);process.exit(0)}catch(e){console.error('Shutdown:',e.code||e.name);process.exit(1)}});
}
