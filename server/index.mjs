import {loadConnections} from './connections.mjs';
import {webProspectWorker} from './web-prospecting.mjs';
import {prospectWorker} from './prospecting.mjs';
import {mailWorker} from './mail.mjs';
import {maintenanceWorker} from './maintenance.mjs';
import {pipelineWorker} from './pipeline.mjs';
import {discoveryWorker} from './discovery.mjs';
import {providerWorker} from './providers.mjs';
import {researchWorker} from './research.mjs';
import {resolve,dirname} from 'node:path';import {fileURLToPath} from 'node:url';import {existsSync,readFileSync} from 'node:fs';import {openDB,Store} from './db.mjs';import {initSources} from './connectors/catalog.mjs';import {scheduler,runSource} from './worker.mjs';import {createApp} from './http.mjs';import {startSiteScanWorker} from './site-scan.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
if(existsSync(resolve(root,'.env')))process.loadEnvFile(resolve(root,'.env'));
const configPath=process.env.CONNECTIONS_PATH||resolve(root,'data','connections.env');loadConnections(configPath,process.env);
const store=new Store(openDB(process.env.DATABASE_PATH||resolve(root,'data/gruzopotok.sqlite')));initSources(store);
if(process.argv[2]==='collect'){for(const s of store.all("SELECT id FROM sources WHERE enabled=1")){const result=await runSource(store,s.id);console.log(s.id,JSON.stringify(result))}store.db.close()}else{
 if(!process.env.ADMIN_PASSWORD||process.env.ADMIN_PASSWORD.length<12){console.error('Задайте ADMIN_PASSWORD длиной от 12 символов в .env. См. .env.example');process.exit(1)}
 const app=createApp(store,{webRoot:resolve(root,'web'),configPath});const stopBase=process.env.SCHEDULER_ENABLED==='0'?()=>{}:scheduler(store),stopScans=process.env.SCHEDULER_ENABLED==='0'?()=>{}:startSiteScanWorker(store);const stopResearch=process.env.SCHEDULER_ENABLED==='0'?()=>{}:researchWorker(store);const stopProviders=process.env.SCHEDULER_ENABLED==='0'?()=>{}:providerWorker(store);const stopDiscovery=process.env.SCHEDULER_ENABLED==='0'?()=>{}:discoveryWorker(store);const stopPipeline=process.env.SCHEDULER_ENABLED==='0'?()=>{}:pipelineWorker(store);const stopMaintenance=process.env.SCHEDULER_ENABLED==='0'?()=>{}:maintenanceWorker(store,process.env.BACKUP_DIRECTORY||resolve(root,'backups'));const stopWebProspects=process.env.SCHEDULER_ENABLED==='0'?()=>{}:webProspectWorker(store,process.env);const stopProspects=prospectWorker(store),stopMail=process.env.SCHEDULER_ENABLED==='0'?()=>{}:mailWorker(store,process.env);const stop=()=>{stopWebProspects();stopProspects();stopMail();stopMaintenance();stopBase();stopScans();stopResearch();stopProviders();stopDiscovery();stopPipeline()};const host=process.env.HOST||'127.0.0.1',port=Number(process.env.PORT||4180);app.listen(port,host,()=>console.log(`Грузопоток: http://${host}:${port} · SQLite · scheduler=${process.env.SCHEDULER_ENABLED!=='0'}`));for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>{stop();app.close(()=>{store.db.close();process.exit(0)});setTimeout(()=>process.exit(0),3000).unref()})
}
