import {canonicalPhone} from './phone.mjs';
import {hash} from './db.mjs';
import {profileFromFacts} from './business-profile.mjs';
import {regionLabel,activityLabel} from './regions.mjs';
export function tableNames(s){return new Set(s.all("SELECT name FROM sqlite_master WHERE type='table'").map(x=>x.name))}
export function interactionSQL(tables,alias='c'){
 const parts=[];
 if(tables.has('manager_touches'))parts.push(`EXISTS(SELECT 1 FROM manager_touches mt WHERE mt.company_id=${alias}.id)`);
 if(tables.has('mail_messages'))parts.push(`EXISTS(SELECT 1 FROM mail_messages mm WHERE mm.company_id=${alias}.id AND (mm.direction='inbound' OR mm.state IN ('sent','uncertain')))`);
 if(tables.has('crm_activities'))parts.push(`EXISTS(SELECT 1 FROM crm_activities ca JOIN crm_deals cd ON cd.id=ca.deal_id WHERE cd.company_id=${alias}.id AND ca.kind IN ('call','email','meeting','message'))`);
 return '('+(parts.join(' OR ')||'1=0')+')';
}
export function salesBriefs(s,companies){
 if(!companies.length)return companies;
 const tables=tableNames(s),ids=companies.map(c=>c.id),marks=ids.map(()=>'?').join(',');
 const rows=(table,sql)=>tables.has(table)?s.all(sql,...ids):[];
 const contacts=rows('contact_claims',`SELECT cc.*,p.name FROM contact_claims cc LEFT JOIN people p ON p.id=cc.person_id WHERE cc.company_id IN (${marks}) AND cc.state!='rejected' AND cc.opt_out=0 ORDER BY cc.state='verified' DESC,cc.observed_at DESC`);
 const research=rows('research_jobs',`SELECT company_id,status FROM research_jobs WHERE company_id IN (${marks}) AND status IN ('queued','running')`);
 const supplierRoutes=rows('company_contact_routes',`SELECT * FROM company_contact_routes WHERE company_id IN (${marks}) ORDER BY observed_at DESC`);
 const hypotheses=rows('company_email_hypotheses',`SELECT email,role,state,detail,company_id FROM company_email_hypotheses WHERE company_id IN (${marks})`);
 const legacy=rows('contacts',`SELECT * FROM contacts WHERE company_id IN (${marks}) ORDER BY created_at DESC`);
 const facts=rows('company_fact_versions',`SELECT * FROM company_fact_versions WHERE company_id IN (${marks}) AND field='goods' AND state!='rejected' ORDER BY observed_at DESC`);
 const profileFacts=rows('business_profile_facts',`SELECT * FROM business_profile_facts WHERE company_id IN (${marks}) ORDER BY observed_at DESC`);
 const translations=rows('business_profile_translations',`SELECT * FROM business_profile_translations WHERE company_id IN (${marks})`);
 const registryFacts=rows('company_facts',`SELECT company_id,address,source_url,risks FROM company_facts WHERE company_id IN (${marks})`);
 const touches=rows('manager_touches',`SELECT company_id,occurred_at at,channel,outcome,note FROM manager_touches WHERE company_id IN (${marks})`);
 const mail=rows('mail_messages',`SELECT company_id,COALESCE(sent_at,created_at) at,'email' channel,CASE WHEN direction='inbound' THEN 'reply' ELSE state END outcome,subject note FROM mail_messages WHERE company_id IN (${marks}) AND (direction='inbound' OR state IN ('sent','uncertain'))`);
 const crm=rows('crm_activities',`SELECT d.company_id,a.occurred_at at,a.kind channel,'recorded' outcome,a.text note FROM crm_activities a JOIN crm_deals d ON d.id=a.deal_id WHERE d.company_id IN (${marks}) AND a.kind IN ('call','email','meeting','message')`);
 const events=[...touches,...mail,...crm].sort((a,b)=>String(b.at).localeCompare(String(a.at)));
 const blocked=new Set();if(tables.has('contact_claims'))for(const x of s.all('SELECT value FROM contact_claims WHERE opt_out=1'))blocked.add(x.value.toLowerCase());if(tables.has('exclusions'))for(const x of s.all('SELECT contact_channel FROM exclusions WHERE contact_channel IS NOT NULL'))blocked.add(x.contact_channel.toLowerCase());
 return companies.map(c=>{
  const own=contacts.filter(x=>x.company_id===c.id),old=legacy.filter(x=>x.company_id===c.id);
  const registry=old.find(x=>x.name&&x.channel.startsWith('registry:'));
  const named=own.find(x=>x.name&&/генеральн|гендир|\bceo\b|основател|собственник/i.test(x.role));
  const director=registry?{name:registry.name,role:registry.role,source_url:registry.source_url,state:'registry'}:named?{name:named.name,role:named.role,source_url:named.source_url,state:named.state}:null;
  const channels=[...supplierRoutes.filter(x=>x.company_id===c.id).map(x=>({id:x.id,kind:'supplier_portal',value:x.url,role:x.label,state:'published',source_url:x.source_url})),...own.map(x=>({id:x.id,kind:x.kind,value:x.value,name:x.name,role:x.role,state:x.state,source_url:x.source_url})),...old.filter(x=>!x.channel.startsWith('registry:')).map(x=>({id:x.id,kind:x.channel.includes('@')?'email':'phone',value:x.channel.replace(/^(mailto:|tel:)/,''),name:x.name,role:x.role,state:x.verified?'verified':'candidate',source_url:x.source_url}))];
  const contactRank=x=>/rabota|career|recruit|talent acquisition|human resources|hr@|press@|ваканс|подбор персонал/i.test(x.value+' '+x.role)?-100:/logist|snab|zakup|procure|supply|логист|закуп|снаб/i.test(x.value+' '+x.role)?100:/sales|info@|office@|приемн/i.test(x.value+' '+x.role)?60:x.kind==='phone'?30:0;channels.sort((a,b)=>contactRank(b)-contactRank(a));
  const unique=[];const seen=new Set();for(const x of channels){const value=x.kind==='phone'?canonicalPhone(x.value):x.value,key=x.kind+':'+value.toLowerCase();if(seen.has(key)||blocked.has(x.value.toLowerCase())||x.kind==='phone'&&[...blocked].some(v=>canonicalPhone(v)===value))continue;seen.add(key);unique.push({...x,value})}
  const goods=facts.find(x=>x.company_id===c.id);let activity=activityLabel(c.okved);if(goods)try{activity=JSON.parse(goods.value)}catch{}
  const profile=profileFromFacts(profileFacts.filter(f=>f.company_id===c.id),{companyName:c.name}),registryAddress=registryFacts.find(f=>f.company_id===c.id);if(!profile.address&&registryAddress?.address){profile.address=registryAddress.address;profile.address_type='legal_address';profile.address_source=registryAddress.source_url}
  for(const f of ['products','description','customers','supply_regions','shipments']){const translation=translations.find(t=>t.company_id===c.id&&t.field===f&&t.source_hash===hash(profile[f]));if(translation)profile[f]=translation.value}
  if(profile.products||profile.description)activity=profile.products||profile.description;
  const history=events.filter(x=>x.company_id===c.id);
  return {...c,registry_inactive:!!(registryAddress&&JSON.parse(registryAddress.risks||'{}').inactive),business_profile:profile,email_hypotheses:hypotheses.filter(x=>x.company_id===c.id),address:profile.address,contact_research:research.find(r=>r.company_id===c.id)?.status||null,region_name:regionLabel(c.region),activity,decision_maker:director,channels:unique,interaction_count:history.length,last_interaction:history[0]||null};
 });
}
