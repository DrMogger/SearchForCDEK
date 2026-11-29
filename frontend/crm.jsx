import React,{useState,useEffect,useMemo} from 'react';
import {Kanban,Plus,Trash2,Search,Phone,Mail,Video,MessageSquare,NotebookPen,CircleDot,Building2,Check,X} from 'lucide-react';

let pending=null;
// The company card hands a company over to the "new deal" form.
export function openNewDeal(company){pending=company;location.hash='crm'}
const takePending=()=>{const p=pending;pending=null;return p};
export const crmIcon=Kanban;

const closedStages=['won','lost'];
const kindIcons={call:Phone,email:Mail,meeting:Video,message:MessageSquare,note:NotebookPen,other:CircleDot,stage:Kanban};
const money=v=>new Intl.NumberFormat('ru-RU').format(v)+' ₽';
const today=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};
const ownerLabel=(name,role)=>[name,role].filter(Boolean).join(', ');

export function CrmPage({ui,data,notify,open,reload}){
 const {B,Choice,Input,Empty,Sheet,Form,Metrics,date,fmt,clean}=ui;
 const [q,setQ]=useState(''),[owner,setOwner]=useState('all'),[selectedId,setSelectedId]=useState(''),[creating,setCreating]=useState(false),[preset,setPreset]=useState(null),[startStage,setStartStage]=useState('qualification');
 useEffect(()=>{const p=takePending();if(p){setPreset(p);setStartStage('qualification');setCreating(true)}},[data]);
 const needle=q.trim().toLowerCase();
 const deals=useMemo(()=>data.deals.filter(d=>(owner==='all'||d.owner===owner)&&(!needle||[d.company_name,d.title,d.owner,d.next_action].join(' ').toLowerCase().includes(needle))),[data,owner,needle]);
 const selected=data.deals.find(d=>d.id===selectedId)||null;
 const start=stage=>{setPreset(null);setStartStage(stage||'qualification');setCreating(true)};
 const openStages=data.stages.filter(([id])=>!closedStages.includes(id));
 const order=(a,b)=>(a.due||'9999-12-31').localeCompare(b.due||'9999-12-31')||b.priority-a.priority;
 return <>
  <Metrics items={[['Открытые сделки',data.summary.open,'Сделки в работе до результата'],['Просрочены',data.summary.overdue,'Открытые сделки с прошедшим сроком'],['Выиграно',data.summary.won,'Сделки на этапе «Сделка»'],['Сумма в работе',Math.round(data.summary.amount/1000),'Тысяч рублей по открытым сделкам с указанной суммой']]}/>
  <div className="filter-panel task-filters">
   <div className="search-input"><Search size={17}/><Input value={q} onValueChange={setQ} aria-label="Поиск сделок" placeholder="Компания, сделка или ответственный"/></div>
   <Choice label="Ответственный" value={owner} onChange={setOwner} items={[['all','Все ответственные'],...data.owners.map(o=>[o,o])]}/>
  </div>
  {data.deals.length>0&&<div className="section-title"><p>{deals.length===data.deals.length?data.deals.length+' сделок':deals.length+' из '+data.deals.length+' сделок'}</p><B primary icon={Plus} onClick={()=>start()}>Новая сделка</B></div>}
  {data.deals.length?<>
   <section className="board" aria-label="Сделки по этапам">
    {data.stages.map(([id,label])=>{const items=deals.filter(d=>d.stage===id).sort(order),total=items.reduce((n,d)=>n+(d.amount||0),0),closed=closedStages.includes(id);
     return <section className={'board-column'+(closed?' closed':'')} key={id} aria-label={label}>
      <header className="board-head"><h3>{label}</h3><span className="status">{items.length}</span>{total>0&&<small>{fmt(total)} ₽</small>}</header>
      <div className="board-cards">{items.map(d=><B key={d.id} className="deal-card" aria-label={'Открыть сделку '+d.company_name} onClick={()=>setSelectedId(d.id)}><span className="deal-body">
       <strong>{clean(d.company_name)}</strong>
       {d.title!==d.company_name&&<span>{clean(d.title)}</span>}
       {d.next_action&&<span className="deal-step">{clean(d.next_action)}</span>}
       <span className="deal-meta">
        {d.priority>0&&<span className="score deal-score">{d.priority}<small>/100</small></span>}
        {d.amount!=null&&<span>{money(d.amount)}</span>}
        {d.due&&<span className={d.overdue?'overdue':''}>{d.overdue?'Просрочено: ':'Срок '}{date(d.due+'T00:00:00')}</span>}
        <span>{d.owner||'Без ответственного'}</span>
       </span>
       {d.customer?<span className="status">Действующий клиент</span>:d.excluded?<span className="status">Исключена из привлечения</span>:null}
      </span></B>)}</div>
      {!items.length&&<p className="board-empty">{needle||owner!=='all'?'Нет сделок в этом фильтре':'Нет сделок'}</p>}
      {!closed&&<B className="board-add" icon={Plus} onClick={()=>start(id)}>Сделка</B>}
     </section>})}
   </section>
   <p className="footnote">Выигранная сделка помечает компанию действующим клиентом, а исход сделки попадает в оценку качества возможностей.</p>
  </>:<div className="table-panel"><Empty icon={Kanban} title="Сделок пока нет" text="Создайте сделку по компании из каталога или из карточки компании." action={<B primary icon={Plus} onClick={()=>start()}>Новая сделка</B>}/></div>}
  <Sheet title="Новая сделка" open={creating} onClose={()=>setCreating(false)}>{creating&&<NewDeal ui={ui} data={data} preset={preset} stage={startStage} openStages={openStages} notify={notify} reload={reload} onCreated={id=>{setCreating(false);setSelectedId(id)}}/>}</Sheet>
  <Sheet title="Сделка" open={!!selected} onClose={()=>setSelectedId('')} wide>{selected&&<DealSheet ui={ui} d={selected} stages={data.stages} kinds={data.activity_kinds} open={open} onClose={()=>setSelectedId('')} notify={notify} reload={reload}/>}</Sheet>
 </>
}

function CompanyPicker({ui,company,onPick}){
 const {B,Input,clean}=ui;
 const [term,setTerm]=useState(''),[results,setResults]=useState([]),[searched,setSearched]=useState(false),[problem,setProblem]=useState('');
 useEffect(()=>{
  let valid=true;
  const timer=setTimeout(async()=>{
   try{const r=await ui.api('/crm/companies?q='+encodeURIComponent(term.trim()));if(valid){setResults(r.items);setSearched(true);setProblem('')}}
   catch(e){if(valid)setProblem(e.message)}
  },180);
  return()=>{valid=false;clearTimeout(timer)}
 },[term]);
 const line=c=>[c.inn?'ИНН '+c.inn:'',c.region,c.open_deals?c.open_deals+' в работе':''].filter(Boolean).join(', ');
 return <>
  <h3>Компания</h3>
  <div className="search-input"><Search size={17}/><Input aria-label="Компания для сделки" value={term} onValueChange={setTerm} placeholder="Название или ИНН"/></div>
  {problem&&<p className="error" role="alert">{problem}</p>}
  {company?<div className="crm-selected"><Building2 size={18}/><p>{clean(company.name)}<small>{line(company)}</small></p><B className="icon-btn" aria-label="Сбросить компанию" icon={X} onClick={()=>onPick(null)}/></div>:null}
  <div className="crm-picker" role="group" aria-label="Найденные компании">
   {results.map(c=><B key={c.id} className={'crm-option'+(company?.id===c.id?' selected':'')} aria-pressed={company?.id===c.id} onClick={()=>onPick(c)}><Building2 size={16}/><span>{clean(c.name)}<small>{line(c)}</small></span>{company?.id===c.id&&<Check size={16}/>}</B>)}
   {searched&&!results.length&&<p className="board-empty">Компаний не найдено. Добавьте компанию в разделе «Компании».</p>}
  </div>
 </>
}

function NewDeal({ui,data,preset,stage,openStages,notify,reload,onCreated}){
 const {B,Choice,Form,api}=ui;
 const [company,setCompany]=useState(preset||null);
 return <>
  <CompanyPicker ui={ui} company={company} onPick={setCompany}/>
  <Form fields={[{name:'title',label:'Название сделки'},{name:'owner',label:'Ответственный'},{name:'amount',label:'Сумма, ₽',type:'number'},{name:'next_action',label:'Следующий шаг'},{name:'due',label:'Срок, ГГГГ-ММ-ДД',type:'date'}]} initial={{title:'',owner:localStorage.getItem('gp-crm-owner')||data.owners[0]||'',amount:'',next_action:'',due:'',stage}} label="Создать сделку" submit={async v=>{
   if(!company)throw new Error('Выберите компанию');
   const d=await api('/crm/deals','POST',{company_id:company.id,title:v.title,stage:v.stage,owner:v.owner,amount:v.amount===''?null:v.amount,next_action:v.next_action,due:v.due||null});
   if(v.owner)localStorage.setItem('gp-crm-owner',v.owner);
   notify('Сделка создана');reload();onCreated(d.id)}}>
   {(v,set)=><>
    <div className="choice-field"><span>Этап сделки</span><Choice label="Этап сделки" value={v.stage} onChange={x=>set({...v,stage:x})} items={openStages}/></div>
    {data.owners.length>0&&<div className="crm-owners">{data.owners.filter(o=>o!==v.owner).map(o=><B key={o} onClick={()=>set({...v,owner:o})}>{o}</B>)}</div>}
   </>}
  </Form>
 </>
}

function DealSheet({ui,d,stages,kinds,open,onClose,notify,reload}){
 const {B,Choice,Field,Form,api,date,clean}=ui;
 // The board carries a light deal row; history and contacts are loaded with the full view.
 const [full,setFull]=useState(null),[problem,setProblem]=useState(''),[confirm,setConfirm]=useState(false),[addingContact,setAddingContact]=useState(false);
 useEffect(()=>{let valid=true;api('/crm/deals/'+d.id).then(v=>{if(valid){setFull(v);setProblem('')}}).catch(e=>{if(valid)setProblem(e.message)});return()=>{valid=false}},[d.id]);
 if(!full)return <p role="status">{problem||'Загрузка сделки…'}</p>;
 const refresh=async()=>{setFull(await api('/crm/deals/'+full.id));reload()};
 const act=async(fn,msg)=>{try{await fn();if(msg)notify(msg);await refresh()}catch(e){notify(e.message)}};
 const remove=async()=>{try{await api('/crm/deals/'+full.id,'DELETE');onClose();notify('Сделка удалена');reload()}catch(e){notify(e.message)}};
 const stageTitle=Object.fromEntries(stages),kindLabel=Object.fromEntries(kinds);
 return <>
  <div className="company-summary"><span>{full.inn?'ИНН '+full.inn:'Юрлицо не установлено'}</span><span>{full.region||'Регион не установлен'}</span><span className="status">{full.profile_name}</span></div>
  <div className="subhead"><h3>{clean(full.company_name)}</h3><B icon={Building2} onClick={()=>{onClose();open(full.company_id)}}>Открыть компанию</B></div>
  {full.customer?<p className="muted">Компания уже действующий клиент: новая сделка не запускает её поиск и обращения.</p>:full.excluded?<p className="muted">Компания исключена из привлечения: новая сделка не запускает её поиск и обращения.</p>:full.priority>0?<p className="muted">Приоритет возможности {full.priority} из 100. Вопрос для квалификации: {full.next_step}</p>:null}
  {/* The stage is the most frequent change, so it saves on its own. */}
  <div className="choice-field"><span>Этап сделки</span><Choice label="Этап сделки" value={full.stage} items={stages} onChange={stage=>act(()=>api('/crm/deals/'+full.id,'PATCH',{stage}),'Этап изменён: '+stageTitle[stage])}/></div>
  <div className="crm-sheet">
   <div>
    <h3>Реквизиты</h3>
    <Form key={full.id} initial={{title:full.title,owner:full.owner,amount:full.amount??'',next_action:full.next_action,due:full.due||'',lost_reason:full.lost_reason,contact_id:full.contact_id||'none'}} fields={[{name:'title',label:'Название сделки',required:true},{name:'owner',label:'Ответственный'},{name:'amount',label:'Сумма, ₽',type:'number'},{name:'next_action',label:'Следующий шаг'},{name:'due',label:'Срок, ГГГГ-ММ-ДД',type:'date'}]} label="Сохранить реквизиты" submit={async v=>{
     await api('/crm/deals/'+full.id,'PATCH',{title:v.title,owner:v.owner,amount:v.amount===''?null:v.amount,next_action:v.next_action,due:v.due||null,lost_reason:v.lost_reason||'',contact_id:v.contact_id==='none'?'':v.contact_id});
     if(v.owner)localStorage.setItem('gp-crm-owner',v.owner);
     notify('Реквизиты сохранены');await refresh()}}>
     {(v,set)=><>
      <div className="choice-field"><span>Контакт</span><Choice label="Контакт" value={v.contact_id||'none'} onChange={x=>set({...v,contact_id:x})} items={[['none','Не выбран'],...full.contacts.map(k=>[k.id,ownerLabel(k.name,k.role)])]}/></div>
      {full.stage==='lost'&&<Field label="Причина отказа" name="lost_reason" multiline value={v.lost_reason} onChange={s=>set({...v,lost_reason:s})}/>}
     </>}
    </Form>
    <div className="subhead"><h3>Контакты компании</h3>{!addingContact&&<B icon={Plus} onClick={()=>setAddingContact(true)}>Добавить контакт</B>}</div>
    {addingContact&&<Form key={'contact'+full.contacts.length} fields={[{name:'name',label:'Имя',required:true},{name:'role',label:'Роль'},{name:'email',label:'Email'},{name:'phone',label:'Телефон'}]} initial={{name:'',role:'',email:'',phone:''}} label="Сохранить контакт" submit={async v=>{
     const k=await api('/crm/companies/'+full.company_id+'/contacts','POST',{name:v.name,role:v.role,email:v.email,phone:v.phone});
     // The first contact of a company becomes the deal's contact.
     if(full.contacts.length===0)await api('/crm/deals/'+full.id,'PATCH',{contact_id:k.id});
     setAddingContact(false);notify('Контакт добавлен');await refresh()}}>
    </Form>}
    {full.contacts.map(k=><div className="contact-row" key={k.id}>{k.email?<Mail size={18}/>:<Phone size={18}/>}<div><strong>{clean(k.name)}</strong>{k.role&&<span>{k.role}</span>}{[k.email,k.phone].filter(Boolean).map(x=><small key={x}>{x}</small>)}{k.note&&<small>{clean(k.note)}</small>}</div><B className="icon-btn" aria-label={'Удалить контакт '+k.name} icon={Trash2} onClick={()=>act(()=>api('/crm/contacts/'+k.id,'DELETE'),'Контакт удалён')}/></div>)}
    {!full.contacts.length&&!addingContact&&<p className="muted">Контактов пока нет</p>}
    {full.research_contacts?.filter((k,i,all)=>all.findIndex(x=>x.kind===k.kind&&x.value===k.value)===i&&!full.contacts.some(x=>x.email===k.value||x.phone===k.value)).map(k=><div className="contact-row" key={k.id}><Mail size={18}/><div><strong>{k.name||'Подтверждённый рабочий канал'}</strong><small>{k.value}</small><small>{k.role}</small><a href={k.source_url} target="_blank" rel="noreferrer">Источник исследования</a></div><B onClick={()=>act(async()=>{const c=await api('/crm/companies/'+full.company_id+'/research-contact','POST',{contact_id:k.id});await api('/crm/deals/'+full.id,'PATCH',{contact_id:c.id})},'Контакт добавлен из исследования')}>Использовать контакт</B></div>)}
   </div>
   <div>
    <h3>История</h3>
    <Form key={'log'+full.activities.length} fields={[{name:'text',label:'Текст записи',multiline:true,required:true},{name:'occurred_at',label:'Дата, ГГГГ-ММ-ДД',type:'date'}]} initial={{kind:'call',text:'',occurred_at:today()}} label="Добавить запись" submit={async v=>{await api('/crm/deals/'+full.id+'/activities','POST',{kind:v.kind,text:v.text,occurred_at:v.occurred_at||undefined});notify('Запись добавлена');await refresh()}}>
     {(v,set)=><div className="choice-field"><span>Тип записи</span><Choice label="Тип записи" value={v.kind} onChange={x=>set({...v,kind:x})} items={kinds}/></div>}
    </Form>
    <div className="crm-history">{full.activities.length?full.activities.map(a=>{const Icon=kindIcons[a.kind]||CircleDot;return <div className="timeline-row" key={a.id}><strong><Icon size={14}/>{kindLabel[a.kind]||'Этап'}{a.owner?', '+a.owner:''}</strong><small>{date(a.occurred_at)}</small><p>{clean(a.text)}</p></div>}):<p className="muted">Записей пока нет</p>}</div>
   </div>
  </div>
  <div className="crm-actions">
   {!confirm?<B icon={Trash2} onClick={()=>setConfirm(true)}>Удалить сделку</B>:<div className="discard-confirm" role="alert"><p>Удалить сделку вместе с историей?</p><div><B onClick={()=>setConfirm(false)}>Отменить</B><B primary onClick={remove}>Удалить</B></div></div>}
  </div>
 </>
}
