import {initMail,createSequence,enrollContacts} from './mail.mjs';
import {managerBrief,ensureTask} from './manager.mjs';
import {initCrm,createDeal,importResearchContact} from './crm.mjs';
import {now} from './db.mjs';
const bad=message=>{throw Object.assign(new Error(message),{status:400})};
// Only prepares a draft and CRM work. Approval and starting mail remain separate actions.
export function handoffToSales(s,draftId,input,env={}){
 initMail(s);initCrm(s);
 return s.transaction(()=>{
  const d=s.get('SELECT * FROM handoff_drafts WHERE id=?',draftId);if(!d||d.channel!=='email'||d.state!=='approved')bad('Сначала сохраните и утвердите письмо');
  const b=managerBrief(s,d.company_id,d.profile_id);if(b.blocked||b.assessment.id!==d.assessment_id)bad('Данные изменились: подготовьте обращение заново');
  if(b.assessment.state!=='ready_for_review')bad('Подтвердите пригодность отправлений, компанию, событие и ответственного в карточке возможности');
  const contact=b.contacts.find(c=>c.id===input.contact_id&&c.kind==='email');if(!contact)bad('Выберите рабочий email этой компании');
  const subject=String(input.subject||'').trim();if(!subject||subject.length>200||/[\r\n]/.test(subject))bad('Укажите тему письма до 200 символов');
  const key='sales_handoff:'+d.id+':'+contact.id,prior=s.setting(key,null);if(prior)return {...prior,existing:true,sent:false};
  if(/\[[^\]]+\]|\{\{/.test(d.text))bad('Замените незаполненные поля в обращении');
  const body=d.text.replace(/^Тема:[^\n]*\n\s*/i,'');
  const sequence=createSequence(s,{name:(b.company.name+' — обращение').slice(0,200),profile_id:d.profile_id,owner:String(input.owner||'').slice(0,150),steps:[{subject,body,delay_days:0}]});
  const enrolled=enrollContacts(s,sequence.id,[contact.id],env);if(enrolled.items[0]?.state!=='added')bad(enrolled.items[0]?.reason||'Контакт не добавлен');
  const message=s.get('SELECT m.* FROM mail_messages m JOIN sequence_enrollments e ON e.id=m.enrollment_id WHERE e.sequence_id=?',sequence.id);
  // Use the exact reviewed text; template expansion must not alter an approved handoff.
  s.run('UPDATE mail_messages SET subject=?,body=? WHERE id=?',subject,body,message.id);
  const crmContact=importResearchContact(s,d.company_id,contact.id);
  let deal=s.get("SELECT * FROM crm_deals WHERE company_id=? AND profile_id=? AND stage NOT IN ('won','lost') ORDER BY created_at DESC LIMIT 1",d.company_id,d.profile_id);
  if(!deal)deal=createDeal(s,{company_id:d.company_id,profile_id:d.profile_id,contact_id:crmContact.id,stage:'contact',owner:input.owner||'',next_action:'Проверить письмо и запустить согласованное касание'});
  s.setSetting('sequence_crm_deal:'+sequence.id,deal.id);
  const task=ensureTask(s,b.company,d.profile_id,'handoff:'+d.id,'Проверить письмо и запустить согласованное касание',{owner:input.owner||''});
  const result={draft_id:d.id,message_id:message.id,sequence_id:sequence.id,deal_id:deal.id,task_id:task.id,sent:false};s.setSetting(key,result);s.audit('handoff_to_sales',d.company_id,JSON.stringify({...result,at:now()}));return result;
 });
}
