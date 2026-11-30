import {runContactDiscovery,queueContactDiscovery,contactDiscoveryVersion} from '../contact-discovery.mjs';
import {refreshRegistryCards} from '../integrations.mjs';
import {recoverExternal} from './recovery.mjs';
import {runSource} from '../worker.mjs';
import {runPipeline,queuePipeline} from '../pipeline.mjs';
import {runResearch} from '../research.mjs';
import {scanCompanySite} from '../site-scan.mjs';
import {runDiscovery,queueDiscovery} from '../discovery.mjs';
import {runWebProspecting,queueWebProspecting} from '../web-prospecting.mjs';
import {syncTrigga,syncVerification,syncBitrix} from '../providers.mjs';
import {runSavedSearches,notify} from '../prospecting.mjs';
import {dispatchMail,syncMailbox,mailConfiguration} from '../mail.mjs';
import {createBackup} from '../maintenance.mjs';
import {now} from '../db.mjs';
import {safeError} from '../net.mjs';
export function handlers(s,env,{backupDirectory}={}){return {
 'gp.collect':async({id})=>{const result=await runSource(s,id,env);if(result.busy)throw new Error('Source lease busy');return result},
 'gp.pipeline':({id})=>runPipeline(s,id,env),
 'gp.contact':({id})=>runContactDiscovery(s,id,env),
 'gp.research':async({id})=>{const j=s.get('SELECT status,processor_version FROM research_jobs WHERE id=?',id);if(j?.status==='queued'){if(j.processor_version.startsWith('contact-discovery-'))await runContactDiscovery(s,id,env);else await runResearch(s,id)}},
 'gp.scan':async({id})=>{const j=s.get('SELECT * FROM site_scans WHERE id=?',id);if(j?.status==='queued'){const owner='scan:'+id;if(!s.lease('site-scan:'+j.company_id,owner,900))throw new Error('Site scan busy');try{return await scanCompanySite(s,j.company_id,id)}finally{s.release('site-scan:'+j.company_id,owner)}}},
 'gp.discovery':({id})=>runDiscovery(s,id,env),
 'gp.prospect':({id})=>runWebProspecting(s,id,env),
 'gp.refresh':async()=>{
  await refreshRegistryCards(s,env);
  if(env.ZAI_API_KEY||env.YANDEX_SEARCH_API_KEY)for(const c of s.all("SELECT DISTINCT c.id FROM companies c JOIN web_company_matches wp ON wp.company_id=c.id WHERE wp.state IN ('candidate','accepted') AND c.customer=0 AND c.excluded=0 AND NOT EXISTS(SELECT 1 FROM company_facts cf WHERE cf.company_id=c.id AND cf.risks LIKE '%\"inactive\":true%') AND NOT EXISTS(SELECT 1 FROM research_jobs r WHERE r.company_id=c.id AND (r.status IN ('queued','running') OR (r.processor_version=? AND r.requested_at>?))) LIMIT 2",contactDiscoveryVersion,new Date(Date.now()-86400000).toISOString()))queueContactDiscovery(s,c.id);

  for(const r of s.all('SELECT * FROM company_refresh WHERE enabled=1 AND next_run<=? LIMIT 100',now())){try{queuePipeline(s,r.company_id,r.profile_id);s.run('UPDATE company_refresh SET next_run=? WHERE company_id=?',new Date(Date.now()+r.interval_days*86400000).toISOString(),r.company_id)}catch(e){s.audit('refresh_error',r.company_id,safeError(e))}}
  for(const c of s.all('SELECT * FROM discovery_campaigns WHERE enabled=1 AND next_run<=?',now())){queueDiscovery(s,c.id);s.run('UPDATE discovery_campaigns SET next_run=? WHERE id=?',new Date(Date.now()+c.interval_hours*3600000).toISOString(),c.id)}
  for(const m of s.all('SELECT * FROM web_prospect_monitors WHERE enabled=1 AND next_run<=?',now())){queueWebProspecting(s,m.query);s.run('UPDATE web_prospect_monitors SET next_run=? WHERE id=?',new Date(Date.now()+86400000).toISOString(),m.id)}
 },
 'gp.providers':async()=>{
  for(const op of s.all("SELECT * FROM provider_operations WHERE status='success' AND (provider='trigga' AND operation='search' OR provider='coldy' AND operation='verification') ORDER BY updated_at LIMIT 20")){const r=JSON.parse(op.result);if(r.sync_complete)continue;try{let x;if(op.provider==='trigga'&&env.TRIGGA_API_KEY){x=await syncTrigga(s,op.remote_id,env);x.sync_complete=x.status?.status==='completed'}else if(op.provider==='coldy'&&env.COLDY_API_KEY){x=await syncVerification(s,op.id,env);x.sync_complete=['completed','failed'].includes(x.status)}else continue;s.run('UPDATE provider_operations SET result=?,error=?,updated_at=? WHERE id=?',JSON.stringify({...r,last_sync:x,sync_complete:x.sync_complete}),'',now(),op.id)}catch(e){s.run('UPDATE provider_operations SET error=?,updated_at=? WHERE id=?',safeError(e),now(),op.id)}}
  if(env.BITRIX_WEBHOOK)await syncBitrix(s,env);
 },
 'gp.saved-searches':async()=>{runSavedSearches(s);for(const t of s.all("SELECT * FROM manager_tasks WHERE state='open' AND due IS NOT NULL AND due<?",now()))notify(s,'overdue',t.title,{company_id:t.company_id,link:'tasks',key:'overdue:'+t.id+':'+t.due})},
 'gp.mail':()=>dispatchMail(s,env),
 'gp.mailbox':()=>mailConfiguration(env).imap?syncMailbox(s,env):{blocked:'IMAP не подключён'},
 'gp.maintenance':async()=>{recoverExternal(s);s.run('DELETE FROM resource_cache WHERE expires_at<?',now());const last=s.get("SELECT finished_at FROM backup_runs WHERE status='succeeded' ORDER BY finished_at DESC LIMIT 1");if(!last||Date.now()-Date.parse(last.finished_at)>86400000)return createBackup(s,backupDirectory)},
}}
export const schedules={'gp.refresh':'* * * * *','gp.providers':'*/3 * * * *','gp.saved-searches':'*/5 * * * *','gp.mail':'* * * * *','gp.mailbox':'*/2 * * * *','gp.maintenance':'*/10 * * * *'};
