import {assessDemand} from './demand.mjs';
import {initResearch} from './research.mjs';
import {now} from './db.mjs';import {randomUUID} from 'node:crypto';

export const SERVICE_PROFILES={
 sdek_ecommerce:{id:'sdek_ecommerce',name:'Интернет-магазины для СДЭК',description:'Магазины физических товаров с доставкой покупателям. Совпадение оценивается по наблюдениям сайта, а не по названию отрасли.',regions:[],parcel_categories:['одежда','обувь','косметика','аксессуары','запчасти','товары для дома'],excluded_categories:['негабарит','опасные грузы','скоропортящиеся товары'],fresh_days:90},
 young_companies:{id:'young_companies',name:'Молодые компании',description:'Регистрация — повод исследовать работающий бизнес, но не подтверждение потребности в доставке.',regions:[],fresh_days:90},
 manufacturers:{id:'manufacturers',name:'Производители и оптовики',description:'Образцы, запчасти и небольшие партии; наличие завода само по себе не подтверждает пригодность посылочной доставки.',regions:[],fresh_days:90},
 early_projects:{id:'early_projects',name:'Ранние проекты',description:'Строительство и оборудование — ранняя гипотеза с отдельным ЛПР и длинным циклом.',regions:[],fresh_days:180}
};
const empty={fit:0,timing:0,evidence:0,contact_readiness:0};
export function scoreOpportunity(store,c,profileId='sdek_ecommerce'){
 const profile=SERVICE_PROFILES[profileId]||SERVICE_PROFILES.sdek_ecommerce;
 const signals=store.all(`SELECT s.*,d.title,d.url,d.published_at,d.fetched_at FROM signals s JOIN documents d ON d.id=s.document_id WHERE s.company_id=? AND s.review_state!='rejected'`,c.id);
 const latest=store.get('SELECT * FROM site_scans WHERE company_id=? ORDER BY requested_at DESC LIMIT 1',c.id);
 const scan=latest?{...latest,observations:store.all('SELECT * FROM delivery_observations WHERE scan_id=? ORDER BY observed_at DESC',latest.id)}:null;
 const contacts=store.all('SELECT * FROM contacts WHERE company_id=?',c.id);
 initResearch(store);const a=assessDemand(store,c,profileId);
 const components=a.components,priority=a.priority,excluded=['excluded','not_suitable'].includes(a.state);
 const delivery=scan?.cdek_status||'unknown';
 const readiness=excluded?'excluded':a.state==='ready_for_review'?'contact_ready':a.hypothesis?'research':'insufficient_data';
 const offer=a.next_step;
 return {profile_id:profileId,profile_name:profile.name,assessment_id:a.id,components,priority,readiness,qualification_state:a.state,delivery_status:delivery,scan,offer,signals,contacts,excluded,warnings:[...a.unknowns,...a.counterevidence]};
}
export function saveOpportunityAssessment(store,c,profileId='sdek_ecommerce'){
 const result=scoreOpportunity(store,c,profileId);const prior=store.get('SELECT * FROM opportunity_scores WHERE company_id=? AND profile_id=? ORDER BY version DESC LIMIT 1',c.id,profileId);const components=JSON.stringify(result.components);
 if(!prior||prior.total!==result.priority||prior.components!==components||prior.readiness!==result.readiness||prior.delivery_status!==result.delivery_status){const version=(prior?.version||0)+1;store.run('INSERT INTO opportunity_scores(company_id,profile_id,version,total,components,readiness,delivery_status,created_at) VALUES(?,?,?,?,?,?,?,?)',c.id,profileId,version,result.priority,components,result.readiness,result.delivery_status,now())}
 if(!result.excluded&&result.readiness!=='existing_cdek'&&result.priority>0&&result.qualification_state!=='no_current_trigger'){store.run(`INSERT INTO opportunities(id,company_id,profile_id,state,next_action,created_at,updated_at) VALUES(?,?,?,'research',?,?,?) ON CONFLICT(company_id,profile_id) DO NOTHING`,randomUUID(),c.id,profileId,result.delivery_status==='competitor_only'?'Проверить текущую доставку и предложить СДЭК вторым вариантом.':'Проверить ассортимент, отгрузки и ответственного за доставку.',now(),now())}
 return {...result,score_version:store.get('SELECT version FROM opportunity_scores WHERE company_id=? AND profile_id=? ORDER BY version DESC LIMIT 1',c.id,profileId)?.version||1,opportunity:store.get('SELECT * FROM opportunities WHERE company_id=? AND profile_id=?',c.id,profileId)||null};
}
export function queueSiteScan(store,companyId,{force=false}={}){const prior=store.get("SELECT * FROM site_scans WHERE company_id=? AND status IN ('queued','running')",companyId);if(prior)return prior.id;const last=store.get("SELECT * FROM site_scans WHERE company_id=? AND status='succeeded' ORDER BY finished_at DESC LIMIT 1",companyId);if(!force&&last&&last.next_scan_at&&Date.parse(last.next_scan_at)>Date.now())return last.id;const id=randomUUID();store.run("INSERT INTO site_scans(id,company_id,status,requested_at,next_scan_at) VALUES(?,?,'queued',?,?)",id,companyId,now(),new Date(Date.now()+90*86400000).toISOString());store.audit('site_scan_queued',companyId,id);return id}
