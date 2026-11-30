import {validINN} from './identity.mjs';
import {hash,now} from './db.mjs';
export function graphEnabled(s){return s.db.dialect==='postgres'}
export function syncEntityGraph(s){if(!graphEnabled(s))return;for(const c of s.all("SELECT * FROM companies WHERE inn IS NOT NULL AND inn!=''"))linkEntity(s,c,{inn:c.inn,name:c.name,source_url:s.get('SELECT source_url FROM company_facts WHERE company_id=?',c.id)?.source_url||'',evidence:'Перенесённый ИНН существующей карточки',method:'legacy_migration',state:c.identity==='verified'?'verified':'candidate'});}
export function linkEntity(s,c,{inn,name=c.name,ogrn='',relationship='seller',source_url='',evidence,method='manager_review',state='candidate'}){if(!graphEnabled(s))return null;let legalId=hash('inn:'+inn);s.run('INSERT INTO legal_entities(id,inn,ogrn,name,created_at,updated_at) VALUES(?,?,?,?,?,?) ON CONFLICT(inn) DO UPDATE SET updated_at=excluded.updated_at',legalId,inn,ogrn,name,now(),now());legalId=s.get('SELECT id FROM legal_entities WHERE inn=?',inn).id;const id=hash(c.id+'|'+legalId+'|'+relationship);s.run('INSERT INTO business_entity_links(id,business_id,legal_entity_id,relationship,state,source_url,evidence,method,confirmed_at,created_at) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(business_id,legal_entity_id,relationship) DO UPDATE SET state=excluded.state,source_url=excluded.source_url,evidence=excluded.evidence,method=excluded.method,confirmed_at=excluded.confirmed_at',id,c.id,legalId,relationship,state,source_url,evidence,method,state==='verified'?now():null,now());return id}
export function entityGraph(s,id){if(!graphEnabled(s))return {business:s.get('SELECT * FROM companies WHERE id=?',id),entities:[],websites:s.all('SELECT * FROM business_sites WHERE company_id=?',id)};return {business:s.get('SELECT * FROM businesses WHERE id=?',id),entities:s.all('SELECT l.*,e.inn,e.ogrn,e.name,e.status FROM business_entity_links l JOIN legal_entities e ON e.id=l.legal_entity_id WHERE l.business_id=? ORDER BY l.created_at',id),websites:s.all('SELECT * FROM business_sites WHERE company_id=?',id)}}
export function hasVerifiedIdentity(s,c){if(graphEnabled(s)){const links=s.all("SELECT state FROM business_entity_links WHERE business_id=? AND relationship='seller'",c.id);if(links.length)return links.some(x=>x.state==='verified')}return c.identity==='verified'&&!!c.inn}

export function relatedExclusion(s,c){if(!graphEnabled(s))return false;return !!s.get("SELECT l.id FROM business_entity_links l JOIN legal_entities e ON e.id=l.legal_entity_id WHERE l.business_id=? AND l.state='verified' AND l.relationship='seller' AND (EXISTS(SELECT 1 FROM exclusions ex WHERE ex.inn=e.inn) OR EXISTS(SELECT 1 FROM business_entity_links other JOIN companies c2 ON c2.id=other.business_id WHERE other.legal_entity_id=l.legal_entity_id AND other.state='verified' AND c2.customer=1)) LIMIT 1",c.id)}

export function reviewEntityLink(s,businessId,linkId,input,actor='manager'){
 const bad=message=>{throw Object.assign(new Error(message),{status:400})};if(!graphEnabled(s))bad('Проверка связей доступна с PostgreSQL');
 const link=s.get('SELECT l.*,e.inn FROM business_entity_links l JOIN legal_entities e ON e.id=l.legal_entity_id WHERE l.id=? AND l.business_id=?',linkId,businessId);
 if(!link||!['candidate','verified','rejected'].includes(input.state)||typeof input.evidence!=='string'||input.evidence.trim().length<10||input.evidence.length>2000)bad('Нужны связь, состояние и основание проверки от 10 до 2000 символов');
 const source=input.source_url===undefined?link.source_url:String(input.source_url);if(source){const url=new URL(source);if(url.protocol!=='https:'||url.username||url.password)bad('Источник должен быть HTTPS без пароля')}
 if(input.state==='verified'&&(!validINN(link.inn)||!source))bad('Нужны корректный ИНН и источник связи с продавцом');
 return s.transaction(()=>{
  s.run('UPDATE business_entity_links SET state=?,evidence=?,source_url=?,method=?,confirmed_at=? WHERE id=?',input.state,input.evidence.trim(),source,'manager_review',input.state==='verified'?now():null,linkId);
  const verified=s.get("SELECT e.inn FROM business_entity_links l JOIN legal_entities e ON e.id=l.legal_entity_id WHERE l.business_id=? AND l.state='verified' AND l.relationship='seller' ORDER BY l.confirmed_at DESC LIMIT 1",businessId),company=s.get('SELECT * FROM companies WHERE id=?',businessId);
  const inn=verified?.inn||((input.state==='rejected'&&company.inn===link.inn)?null:company.inn),duplicate=inn&&s.get('SELECT id FROM companies WHERE inn=? AND id!=?',inn,businessId);
  s.run('UPDATE companies SET inn=?,identity=?,updated_at=? WHERE id=?',duplicate?null:inn,verified?'verified':'candidate',now(),businessId);
  s.audit('entity_link_review',businessId,JSON.stringify({actor,previous:link,next:{state:input.state,evidence:input.evidence.trim(),source_url:source}}));
  return entityGraph(s,businessId);
 });
}
