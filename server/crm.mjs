import {randomUUID} from 'node:crypto';
import {now} from './db.mjs';
import {assessDemand,initDemand} from './demand.mjs';
import {initResearch} from './research.mjs';
import {SERVICE_PROFILES} from './scoring.mjs';

export const crmStages=[['qualification','Квалификация'],['contact','Контакт найден'],['outreach','Первое касание'],['response','Ответ'],['meeting','Встреча'],['won','Сделка'],['lost','Отказ']];
export const activityKinds=[['call','Звонок'],['email','Письмо'],['meeting','Встреча'],['message','Сообщение'],['note','Заметка'],['other','Другое']];
const closed=['won','lost'],stageIds=crmStages.map(x=>x[0]);
const stageTitle=v=>crmStages.find(x=>x[0]===v)?.[1]||v;
export const isClosed=stage=>closed.includes(stage);

const bad=message=>{throw Object.assign(new Error(message),{status:400})};
const notFound=(what,status=404)=>{throw Object.assign(new Error(what),{status})};
const text=(v,max,name,required=false)=>{const s=typeof v==='string'?v.trim():'';if(required&&!s)bad('Заполните поле «'+name+'»');if(s.length>max)bad('Поле «'+name+'»: до '+max+' символов');return s};
const money=v=>{if(v===undefined||v===null||v==='')return null;if(!['number','string'].includes(typeof v))bad('Сумма: неотрицательное число');const n=Number(v);if(!Number.isFinite(n)||n<0||n>1e15)bad('Сумма: неотрицательное число');return n};
const day=v=>{if(v===undefined||v===null||v==='')return null;if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||Number.isNaN(Date.parse(v+'T00:00:00Z')))bad('Некорректная дата: ГГГГ-ММ-ДД');return v};
const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};

export function initCrm(s){
 // The assessment shown on a deal reads demand and research tables; createApp normally makes them.
 initDemand(s);initResearch(s);
 s.db.exec(`
CREATE TABLE IF NOT EXISTS crm_contacts(id TEXT PRIMARY KEY,company_id TEXT NOT NULL REFERENCES companies(id),name TEXT NOT NULL,role TEXT NOT NULL DEFAULT '',email TEXT NOT NULL DEFAULT '',phone TEXT NOT NULL DEFAULT '',note TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS crm_contacts_company ON crm_contacts(company_id);
CREATE TABLE IF NOT EXISTS crm_deals(id TEXT PRIMARY KEY,company_id TEXT NOT NULL REFERENCES companies(id),profile_id TEXT NOT NULL,title TEXT NOT NULL,stage TEXT NOT NULL,owner TEXT NOT NULL DEFAULT '',amount REAL,contact_id TEXT REFERENCES crm_contacts(id) ON DELETE SET NULL,next_action TEXT NOT NULL DEFAULT '',due TEXT,lost_reason TEXT NOT NULL DEFAULT '',closed_at TEXT,created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS crm_deals_company ON crm_deals(company_id);
CREATE INDEX IF NOT EXISTS crm_deals_stage ON crm_deals(stage,due);
CREATE TABLE IF NOT EXISTS crm_activities(id TEXT PRIMARY KEY,deal_id TEXT NOT NULL REFERENCES crm_deals(id) ON DELETE CASCADE,kind TEXT NOT NULL,text TEXT NOT NULL,owner TEXT NOT NULL DEFAULT '',occurred_at TEXT NOT NULL,created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS crm_activities_deal ON crm_activities(deal_id,occurred_at);
`)}

const dealSelect=`SELECT d.*,c.name company_name,c.inn,c.region,c.customer,c.excluded,k.name contact_name,k.role contact_role,k.email contact_email,k.phone contact_phone,
 (SELECT MAX(occurred_at) FROM crm_activities a WHERE a.deal_id=d.id) last_activity_at,
 (SELECT COUNT(*) FROM crm_activities a WHERE a.deal_id=d.id) activity_count
 FROM crm_deals d JOIN companies c ON c.id=d.company_id LEFT JOIN crm_contacts k ON k.id=d.contact_id`;

function present(s,d,cache=new Map()){
 const key=d.company_id+'|'+d.profile_id;if(!cache.has(key))cache.set(key,assessDemand(s,s.get('SELECT * FROM companies WHERE id=?',d.company_id),d.profile_id));
 const a=cache.get(key);
 return {...d,profile_name:SERVICE_PROFILES[d.profile_id]?.name||d.profile_id,overdue:!isClosed(d.stage)&&!!d.due&&d.due<today(),priority:a.priority,state:a.state,next_step:a.next_step}
}

function contactFor(s,id,companyId){const v=String(id||'');if(!v)return null;const k=s.get('SELECT * FROM crm_contacts WHERE id=?',v);if(!k||k.company_id!==companyId)bad('Контакт не найден у этой компании');return k}

function requireDeal(s,id){const d=s.get('SELECT * FROM crm_deals WHERE id=?',String(id||''));if(!d)notFound('Сделка не найдена');return d}
function requireCompany(s,id){const c=s.get('SELECT * FROM companies WHERE id=?',String(id||''));if(!c)notFound('Компания не найдена');return c}

// Closing a deal is an outcome for the assessment made before the company became a client.
function stageChange(s,from,to){
 const company=requireCompany(s,from.company_id),a=assessDemand(s,company,from.profile_id);
 s.run('INSERT INTO crm_activities(id,deal_id,kind,text,owner,occurred_at,created_at) VALUES(?,?,?,?,?,?,?)',randomUUID(),from.id,'stage','Этап: '+stageTitle(from.stage)+' → '+stageTitle(to.stage),to.owner||from.owner,to.updated_at,to.updated_at);
 // Every arrival at a closed stage is an outcome; the quality report reads the latest one.
 if(isClosed(to.stage))s.run('INSERT INTO demand_feedback(company_id,assessment_id,outcome,note,created_at) VALUES(?,?,?,?,?)',company.id,a.id,to.stage,'CRM: '+from.title,to.updated_at);
 // The client flag is never cleared here: another deal or a manager may have set it.
 if(to.stage==='won')s.run('UPDATE companies SET customer=1 WHERE id=?',company.id)
}

export function crmBoard(s){initCrm(s);
 const cache=new Map(),deals=s.all(dealSelect+' ORDER BY d.updated_at DESC LIMIT 2000').map(d=>present(s,d,cache)),t=today();
 const summary=Object.fromEntries(Object.entries(s.get(`SELECT COALESCE(SUM(CASE WHEN stage NOT IN ('won','lost') THEN 1 ELSE 0 END),0) open,COALESCE(SUM(CASE WHEN stage NOT IN ('won','lost') AND due IS NOT NULL AND due<? THEN 1 ELSE 0 END),0) overdue,COALESCE(SUM(CASE WHEN stage='won' THEN 1 ELSE 0 END),0) won,COALESCE(SUM(CASE WHEN stage='lost' THEN 1 ELSE 0 END),0) lost,COALESCE(SUM(CASE WHEN stage NOT IN ('won','lost') THEN amount END),0) amount FROM crm_deals`,t)).map(([k,v])=>[k,Number(v)]));
 return {stages:crmStages,closed,activity_kinds:activityKinds,deals,owners:[...new Set(deals.map(d=>d.owner).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ru')),profiles:Object.values(SERVICE_PROFILES).map(x=>[x.id,x.name]),active_profile:s.setting('active_service_profile','sdek_ecommerce'),summary}
}

export function crmCompanies(s,q=''){initCrm(s);const needle=String(q).trim().toLowerCase();
 const items=s.all('SELECT id,name,inn,region,customer,excluded FROM companies ORDER BY updated_at DESC LIMIT 3000').filter(c=>!needle||[c.name,c.inn||'',c.region||''].join(' ').toLowerCase().includes(needle)).slice(0,20);
 return {items:items.map(c=>({...c,open_deals:s.get("SELECT COUNT(*) n FROM crm_deals WHERE company_id=? AND stage NOT IN ('won','lost')",c.id).n}))}
}

export function dealView(s,id){initCrm(s);const d=s.get(dealSelect+' WHERE d.id=?',String(id||''));if(!d)notFound('Сделка не найдена');
 return {...present(s,d),research_contacts:s.all("SELECT cc.*,p.name FROM contact_claims cc LEFT JOIN people p ON p.id=cc.person_id WHERE cc.company_id=? AND cc.state='verified' AND cc.opt_out=0 AND cc.kind IN ('email','phone') ORDER BY cc.observed_at DESC",d.company_id),activities:s.all('SELECT * FROM crm_activities WHERE deal_id=? ORDER BY occurred_at DESC,created_at DESC',d.id),contacts:s.all('SELECT * FROM crm_contacts WHERE company_id=? ORDER BY created_at',d.company_id)}}

export function createDeal(s,input){initCrm(s);
 const company=requireCompany(s,input.company_id),profileId=String(input.profile_id||s.setting('active_service_profile','sdek_ecommerce'));
 if(!Object.hasOwn(SERVICE_PROFILES,profileId))bad('Неизвестный профиль услуги');
 const stage=String(input.stage||'qualification');if(!stageIds.includes(stage)||isClosed(stage))bad('Новая сделка начинается с открытого этапа');
 const title=text(input.title,200,'Название сделки')||company.name.slice(0,200),contact=contactFor(s,input.contact_id,company.id),id=randomUUID(),at=now();
 s.transaction(()=>{
  s.run('INSERT INTO crm_deals(id,company_id,profile_id,title,stage,owner,amount,contact_id,next_action,due,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',id,company.id,profileId,title,stage,text(input.owner,150,'Ответственный'),money(input.amount),contact?.id||null,text(input.next_action,500,'Следующий шаг'),day(input.due),at,at);
  s.run('INSERT INTO crm_activities(id,deal_id,kind,text,owner,occurred_at,created_at) VALUES(?,?,?,?,?,?,?)',randomUUID(),id,'stage','Сделка создана: этап '+stageTitle(stage),text(input.owner,150,'Ответственный'),at,at);
  s.audit('crm_deal_created',id,company.id)});
 return dealView(s,id)
}

export function updateDeal(s,id,patch){initCrm(s);const d=requireDeal(s,id),next={...d};let changed=false;
 if(patch.company_id!==undefined&&patch.company_id!==d.company_id)bad('Компания у сделки не меняется');
 for(const [key,max,name,required] of [['title',200,'Название сделки',true],['owner',150,'Ответственный'],['next_action',500,'Следующий шаг'],['lost_reason',500,'Причина отказа']])if(patch[key]!==undefined){next[key]=text(patch[key],max,name,required);changed=true}
 if(patch.amount!==undefined){next.amount=money(patch.amount);changed=true}
 if(patch.due!==undefined){next.due=day(patch.due);changed=true}
 if(patch.contact_id!==undefined){next.contact_id=contactFor(s,patch.contact_id,d.company_id)?.id??null;changed=true}
 if(patch.stage!==undefined){if(!stageIds.includes(patch.stage))bad('Неизвестный этап');if(patch.stage!==d.stage){next.stage=patch.stage;changed=true}}
 if(!changed)return dealView(s,id);
 const at=now();next.updated_at=at;
 next.closed_at=isClosed(next.stage)?(next.stage===d.stage?d.closed_at:at):null;
 s.transaction(()=>{
  s.run('UPDATE crm_deals SET title=?,stage=?,owner=?,amount=?,contact_id=?,next_action=?,due=?,lost_reason=?,closed_at=?,updated_at=? WHERE id=?',next.title,next.stage,next.owner,next.amount,next.contact_id,next.next_action,next.due,next.lost_reason,next.closed_at,at,id);
  if(next.stage!==d.stage)stageChange(s,{...d,title:next.title},next);
  s.audit('crm_deal_updated',id,Object.keys(patch).join(',')||'')});
 return dealView(s,id)
}

export function deleteDeal(s,id){initCrm(s);const d=requireDeal(s,id);
 s.transaction(()=>{s.run('DELETE FROM crm_activities WHERE deal_id=?',id);s.run('DELETE FROM crm_deals WHERE id=?',id);s.audit('crm_deal_deleted',id,d.company_id)});
 return {ok:true}}

export function addActivity(s,id,input){initCrm(s);const d=requireDeal(s,id),kind=String(input.kind||'note');
 if(!activityKinds.some(x=>x[0]===kind))bad('Неизвестный тип записи');
 const body=text(input.text,3000,'Текст записи',true);
 let at=now();if(input.occurred_at!==undefined&&input.occurred_at!==''){const v=String(input.occurred_at),dateOnly=/^\d{4}-\d{2}-\d{2}$/.test(v),t=Date.parse(dateOnly?v+'T12:00:00':v);if(Number.isNaN(t)||(dateOnly?v>today():t>Date.now()+60000))bad('Дата записи: не позже сегодня');at=new Date(dateOnly&&v===today()?Math.min(t,Date.now()):t).toISOString()}
 s.transaction(()=>{
  s.run('INSERT INTO crm_activities(id,deal_id,kind,text,owner,occurred_at,created_at) VALUES(?,?,?,?,?,?,?)',randomUUID(),id,kind,body,text(input.owner,150,'Ответственный')||d.owner,at,now());
  // A logged contact means the deal was touched now, even if the record is backdated.
  s.run("UPDATE crm_deals SET updated_at=? WHERE id=?",now(),id);
  s.audit('crm_activity_added',id,kind)});
 return dealView(s,id)
}

export function addContact(s,companyId,input){initCrm(s);const company=requireCompany(s,companyId),email=text(input.email,200,'Email');
 if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))bad('Некорректный email');
 const id=randomUUID(),at=now();
 s.run('INSERT INTO crm_contacts(id,company_id,name,role,email,phone,note,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)',id,company.id,text(input.name,150,'Имя',true),text(input.role,150,'Роль'),email,text(input.phone,60,'Телефон'),text(input.note,1000,'Заметка'),at,at);
 s.audit('crm_contact_added',id,company.id);return s.get('SELECT * FROM crm_contacts WHERE id=?',id)}

export function updateContact(s,id,patch){initCrm(s);const k=s.get('SELECT * FROM crm_contacts WHERE id=?',String(id||''));if(!k)notFound('Контакт не найден');
 const next={name:patch.name===undefined?k.name:text(patch.name,150,'Имя',true),role:patch.role===undefined?k.role:text(patch.role,150,'Роль'),email:patch.email===undefined?k.email:text(patch.email,200,'Email'),phone:patch.phone===undefined?k.phone:text(patch.phone,60,'Телефон'),note:patch.note===undefined?k.note:text(patch.note,1000,'Заметка')};
 if(next.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next.email))bad('Некорректный email');
 s.run('UPDATE crm_contacts SET name=?,role=?,email=?,phone=?,note=?,updated_at=? WHERE id=?',next.name,next.role,next.email,next.phone,next.note,now(),id);
 s.audit('crm_contact_updated',id,k.company_id);return s.get('SELECT * FROM crm_contacts WHERE id=?',id)}

export function deleteContact(s,id){initCrm(s);const k=s.get('SELECT * FROM crm_contacts WHERE id=?',String(id||''));if(!k)notFound('Контакт не найден');
 s.run('DELETE FROM crm_contacts WHERE id=?',id);s.audit('crm_contact_deleted',id,k.company_id);return {ok:true}}

export function crmExport(s){initCrm(s);return {version:1,exported_at:now(),deals:s.all('SELECT * FROM crm_deals'),contacts:s.all('SELECT * FROM crm_contacts'),activities:s.all('SELECT * FROM crm_activities')}}

export function importResearchContact(s,companyId,claimId){initCrm(s);const claim=s.get("SELECT cc.*,p.name FROM contact_claims cc LEFT JOIN people p ON p.id=cc.person_id WHERE cc.id=? AND cc.company_id=? AND cc.state='verified' AND cc.opt_out=0 AND cc.kind IN ('email','phone')",claimId,companyId);if(!claim)bad('Подтвердите контакт компании перед передачей в CRM');const prior=claim.kind==='email'?s.get('SELECT * FROM crm_contacts WHERE company_id=? AND lower(email)=lower(?)',companyId,claim.value):s.get('SELECT * FROM crm_contacts WHERE company_id=? AND phone=?',companyId,claim.value);return prior||addContact(s,companyId,{name:claim.name||'Общий рабочий канал',role:claim.role,email:claim.kind==='email'?claim.value:'',phone:claim.kind==='phone'?claim.value:'',note:'Источник: '+claim.source_url+'; исследование '+claim.id})}
