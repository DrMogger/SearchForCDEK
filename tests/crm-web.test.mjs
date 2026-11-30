import{test}from'node:test';import assert from'node:assert/strict';import{mkdtempSync,rmSync}from'node:fs';import{tmpdir}from'node:os';import{resolve,join}from'node:path';import{chromium}from'playwright';import{openDB,Store}from'../server/db.mjs';import{initSources}from'../server/connectors/catalog.mjs';import{createApp}from'../server/http.mjs';import{normalizeIngest}from'../server/logic.mjs';
// The SDK select ignores a pointer click that lands within a frame or two of opening, so automated
// selection goes through the keyboard (ArrowDown opens, ArrowDown moves, Enter selects);
// one mouse selection covers the pointer path.
const choose=async(page,label,option,{mouse=false}={})=>{const trigger=page.getByRole('combobox',{name:label,exact:true}),list=page.getByRole('listbox',{name:label,exact:true}),item=page.getByRole('option',{name:option,exact:true});
 if(mouse){await trigger.click();await list.waitFor();await page.waitForTimeout(300);await item.click()}
 else{const current=await trigger.innerText();await trigger.focus();await page.keyboard.press('ArrowDown');await list.waitFor();const items=await page.getByRole('option').allInnerTexts();assert.ok(items.includes(option),option+' is not offered');for(let i=items.indexOf(current);i<items.indexOf(option);i++)await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter')}
 // A stage chosen in the deal sheet arrives back from the server, so callers assert after the toast.
 await list.waitFor({state:'hidden'})};
test('CRM board: create a deal, log history, add a contact, win it, start a deal from the company card, responsive routes',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'gp-crm-web-')),store=new Store(openDB(join(dir,'db.sqlite')));initSources(store);const src=store.get("SELECT * FROM sources WHERE id='manual'");
 for(const name of['Компания для проверки','Второй магазин','Третий склад'])store.ingest(src,normalizeIngest({title:'Открыли магазин',url:'https://example.com/news/'+encodeURIComponent(name),kind:'new_online_store',published_at:new Date().toISOString(),company:{name,region:'Москва'}}));
 const server=createApp(store,{env:{ADMIN_PASSWORD:'test-only-password-123'},webRoot:resolve('web')});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({headless:true}),page=await browser.newPage({viewport:{width:1440,height:1000},reducedMotion:'reduce'});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 t.after(async()=>{await browser.close();await new Promise(r=>server.close(r));store.db.close();rmSync(dir,{recursive:true,force:true})});
 const origin='http://127.0.0.1:'+server.address().port;
 const sheet=title=>page.getByRole('dialog').filter({has:page.getByRole('heading',{name:title,exact:true})}),toast=text=>page.locator('.toast').filter({hasText:text}),company=name=>store.get('SELECT id FROM companies WHERE name=?',name).id;
 await page.goto(origin);await page.getByLabel('Пароль',{exact:true}).fill('test-only-password-123');await page.getByRole('button',{name:'Войти',exact:true}).click();await page.getByRole('heading',{name:'База компаний',exact:true}).waitFor();
 await page.goto(origin+'/#crm');await page.locator('.skeleton').waitFor({state:'hidden'});
 assert.equal(await page.locator('h1').innerText(),'CRM');assert.match(await page.locator('.empty').innerText(),/Сделок пока нет/);
 // A new deal starts from a company picked in the form.
 await page.getByRole('button',{name:'Новая сделка',exact:true}).click();await sheet('Новая сделка').waitFor();
 await page.getByLabel('Компания для сделки',{exact:true}).fill('второй');await sheet('Новая сделка').getByRole('button',{name:/Второй магазин/}).click();assert.match(await sheet('Новая сделка').locator('.crm-selected').innerText(),/Второй магазин/);
 await page.getByLabel('Название сделки',{exact:true}).fill('Посылочки');await sheet('Новая сделка').getByLabel('Ответственный',{exact:true}).fill('Мария');await sheet('Новая сделка').getByLabel('Сумма, ₽',{exact:true}).fill('12000');await sheet('Новая сделка').getByLabel('Следующий шаг',{exact:true}).fill('Позвонить логисту');await choose(page,'Этап сделки','Встреча');assert.equal(await page.getByRole('combobox',{name:'Этап сделки',exact:true}).innerText(),'Встреча');
 await page.getByRole('button',{name:'Создать сделку',exact:true}).click();await toast('Сделка создана').waitFor();
 const created=store.get('SELECT * FROM crm_deals');assert.equal(created.company_id,company('Второй магазин'));assert.equal(created.owner,'Мария');assert.equal(created.amount,12000);assert.equal(created.stage,'meeting');assert.equal(created.next_action,'Позвонить логисту');assert.equal(created.title,'Посылочки');
 // The deal sheet opens with the full view.
 await sheet('Сделка').waitFor();assert.match(await sheet('Сделка').innerText(),/Второй магазин/);
 await page.getByLabel('Текст записи',{exact:true}).fill('Созвонились с логистом');await choose(page,'Тип записи','Встреча',{mouse:true});await page.getByRole('button',{name:'Добавить запись',exact:true}).click();await toast('Запись добавлена').waitFor();
 assert.equal(store.get('SELECT kind FROM crm_activities WHERE kind=?','meeting').kind,'meeting');await page.locator('.crm-history').getByText('Созвонились с логистом').waitFor();
 // The record is saved as one form; the stage saves on its own.
 await sheet('Сделка').getByLabel('Следующий шаг',{exact:true}).fill('Отправить расчёт');await page.getByRole('button',{name:'Сохранить реквизиты',exact:true}).click();await toast('Реквизиты сохранены').waitFor();assert.equal(store.get('SELECT next_action FROM crm_deals').next_action,'Отправить расчёт');
 // Winning marks the company as a client and feeds the quality loop.
 await choose(page,'Этап сделки','Сделка');await toast('Этап изменён: Сделка').waitFor();assert.equal(await page.getByRole('combobox',{name:'Этап сделки',exact:true}).innerText(),'Сделка');
 assert.equal(store.get('SELECT stage FROM crm_deals').stage,'won');assert.equal(store.get('SELECT customer FROM companies WHERE id=?',created.company_id).customer,1);assert.equal(store.get('SELECT outcome FROM demand_feedback').outcome,'won');assert.equal(store.get('SELECT COUNT(*) n FROM manager_touches').n,0);
 // The first contact of a company becomes the contact of the deal.
 await page.getByRole('button',{name:'Добавить контакт',exact:true}).click();await page.getByLabel('Имя',{exact:true}).fill('Иван Петров');await page.getByLabel('Роль',{exact:true}).fill('Логист');await page.getByLabel('Email',{exact:true}).fill('ivan@example.org');await page.getByRole('button',{name:'Сохранить контакт',exact:true}).click();await toast('Контакт добавлен').waitFor();
 assert.equal(store.get('SELECT name FROM crm_contacts').name,'Иван Петров');assert.equal(store.get('SELECT contact_id FROM crm_deals').contact_id,store.get('SELECT id FROM crm_contacts').id);
 await sheet('Сделка').getByRole('button',{name:'Закрыть',exact:true}).click();await sheet('Сделка').waitFor({state:'hidden'});
 // CRM work leaves the legacy funnel tables to the legacy flow.
 for(const table of['deals','opportunities','manager_tasks','manager_touches'])assert.equal(store.get('SELECT COUNT(*) n FROM '+table).n,0,table+' must stay untouched');
 const card=page.getByRole('button',{name:'Открыть сделку Второй магазин',exact:true});await card.waitFor();assert.equal(await page.locator('.board-column.closed').first().locator('.deal-card').count(),1);assert.match(await card.innerText(),/Мария/);
 // Integer flags from SQLite must never leak into the card as a bare "0".
 assert.equal(await card.evaluate(e=>[...e.querySelectorAll('.deal-body')].flatMap(b=>[...b.childNodes]).filter(n=>n.nodeType===3&&n.textContent.trim()).length),0);
 await page.getByLabel('Поиск сделок',{exact:true}).fill('Петя');assert.equal(await page.locator('.deal-card').count(),0);await page.getByLabel('Поиск сделок',{exact:true}).fill('магазин');assert.equal(await page.locator('.deal-card').count(),1);await page.getByLabel('Поиск сделок',{exact:true}).fill('');
 // The company card hands its company over to the new deal form.
 await page.goto(origin+'/#companies');await page.locator('.skeleton').waitFor({state:'hidden'});await page.getByRole('button',{name:'Открыть Компания для проверки',exact:true}).click();await page.getByRole('tab',{name:'Задача и CRM',exact:true}).click();await page.getByRole('button',{name:'Создать сделку',exact:true}).click();
 await sheet('Новая сделка').waitFor();assert.equal(new URL(page.url()).hash,'#crm');assert.match(await sheet('Новая сделка').locator('.crm-selected').innerText(),/Компания для проверки/);await page.getByRole('button',{name:'Создать сделку',exact:true}).click();await toast('Сделка создана').first().waitFor();
 assert.equal(store.get('SELECT COUNT(*) n FROM crm_deals').n,2);assert.equal(store.get("SELECT title FROM crm_deals WHERE stage='qualification'").title,'Компания для проверки');

 await sheet('Сделка').getByRole('button',{name:'Закрыть',exact:true}).click();await sheet('Сделка').waitFor({state:'hidden'});
 for(const width of[1440,768,390,320]){await page.setViewportSize({width,height:900});await page.goto(origin+'/#crm');await page.locator('.skeleton').waitFor({state:'hidden'});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'overflow '+width);assert.equal(await page.locator('.deal-card').count(),2);assert.equal(await page.locator('.board').evaluate(e=>e.scrollWidth<=e.clientWidth),true,'board scrolls sideways '+width)}
 assert.deepEqual(errors.filter(e=>!e.includes('401')),[])});
