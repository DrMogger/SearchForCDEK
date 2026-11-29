import {importResearchContact,initCrm,crmBoard,crmCompanies,crmExport,dealView,createDeal,updateDeal,deleteDeal,addActivity,addContact,updateContact,deleteContact} from './crm.mjs';

export async function crmAPI(s,p,method,data,url){
 if(!/^\/api\/crm(?:\/|$)/.test(p))return;
 initCrm(s);
 const ok=(body,status=200)=>({body,status}),created=body=>ok(body,201),input=data&&typeof data==='object'&&!Array.isArray(data)?data:{};
 let m;
 if(p==='/api/crm'&&method==='GET')return ok(crmBoard(s));
 if(p==='/api/crm/deals'&&method==='POST')return created(createDeal(s,input));
 if(p==='/api/crm/export'&&method==='GET')return ok(crmExport(s));
 if(p==='/api/crm/companies'&&method==='GET')return ok(crmCompanies(s,url.searchParams.get('q')||''));
 m=p.match(/^\/api\/crm\/companies\/([^/]+)\/research-contact$/);if(m&&method==='POST')return created(importResearchContact(s,m[1],input.contact_id));
 m=p.match(/^\/api\/crm\/companies\/([^/]+)\/contacts$/);if(m&&method==='POST')return created(addContact(s,m[1],input));
 m=p.match(/^\/api\/crm\/deals\/([^/]+)\/activities$/);if(m&&method==='POST')return created(addActivity(s,m[1],input));
 m=p.match(/^\/api\/crm\/deals\/([^/]+)$/);
 if(m){if(method==='GET')return ok(dealView(s,m[1]));if(method==='PATCH')return ok(updateDeal(s,m[1],input));if(method==='DELETE')return ok(deleteDeal(s,m[1]))}
 m=p.match(/^\/api\/crm\/contacts\/([^/]+)$/);
 if(m){if(method==='PATCH')return ok(updateContact(s,m[1],input));if(method==='DELETE')return ok(deleteContact(s,m[1]))}
 return ok({error:'Endpoint не найден'},404)
}
