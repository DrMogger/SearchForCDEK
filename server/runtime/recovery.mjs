import {now} from '../db.mjs';
const domains={
 'gp.pipeline':['company_pipeline','status','pipeline:', 'company_id'],
 'gp.contact':['research_jobs','status','research:', 'company_id'],
 'gp.research':['research_jobs','status','research:', 'company_id'],
 'gp.scan':['site_scans','status','site-scan:', 'company_id'],
 'gp.discovery':['discovery_runs','status','discovery:', 'campaign_id'],
 'gp.prospect':['web_prospect_jobs','state','web-prospect:', 'id'],
 'gp.collect':['sources','state','source:', 'id'],
};
export function recoverTask(s,queue,id){const spec=domains[queue];if(!spec||!id)return;const [table,column,prefix,entity]=spec,row=s.get(`SELECT * FROM ${table} WHERE id=?`,id);if(!row)return;const lease=s.get('SELECT name FROM leases WHERE name=? AND expires_at>?',prefix+row[entity],now());if(lease)throw new Error('Задание уже выполняется другим воркером');if(row[column]==='running')s.transaction(()=>{s.run(`UPDATE ${table} SET ${column}=? WHERE id=?`,queue==='gp.collect'?'error':'queued',id);if(queue==='gp.collect')s.run("UPDATE runs SET status='error',finished_at=?,message='Восстановлено после остановки воркера' WHERE source_id=? AND status='running'",now(),id);s.audit('job_recovered',id,queue)})}
export function recoverExternal(s){s.run("UPDATE outbox SET state='uncertain',error='Воркер остановился до фиксации результата: нужна сверка',updated_at=now() WHERE kind='external' AND state='sending' AND updated_at<now()-interval '20 minutes'");for(const m of s.all("SELECT m.* FROM mail_messages m JOIN outbox o ON o.request_key='smtp:'||m.message_id WHERE m.state='sending' AND o.state='uncertain'")){s.run("UPDATE mail_messages SET state='uncertain',error='Результат отправки требует сверки' WHERE id=?",m.id);s.run("UPDATE sequence_enrollments SET state='stopped',stop_reason='Результат отправки требует сверки' WHERE id=?",m.enrollment_id)}}

export function taskIsCurrent(s,queue,data){const spec=domains[queue];if(!spec||!data?.id||!data.scheduled_for)return true;const row=s.get(`SELECT * FROM ${spec[0]} WHERE id=?`,data.id);if(!row)return false;const next={"gp.collect":"next_run","gp.pipeline":"next_attempt","gp.research":"next_attempt_at","gp.contact":"next_attempt_at","gp.scan":"requested_at","gp.discovery":"next_attempt","gp.prospect":"next_at"}[queue];return row[next]===data.scheduled_for&&(!data.stage||row.stage===data.stage)&&(queue!=='gp.collect'||row.enabled===1)}
