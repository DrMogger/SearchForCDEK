import {chromium} from 'playwright';import {execFileSync} from 'node:child_process';
const cookie=execFileSync('docker',['compose','--env-file','.env.architecture','exec','-T','api','node','--input-type=module','-e',`const r=await fetch('http://127.0.0.1:4180/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:process.env.ADMIN_PASSWORD})});if(!r.ok)throw new Error('Login');process.stdout.write(r.headers.get('set-cookie').match(/gp_session=([a-f0-9]+)/)[1]);`],{encoding:'utf8'}).trim();
const browser=await chromium.launch({headless:true});const context=await browser.newContext({viewport:{width:1100,height:1150},deviceScaleFactor:2,reducedMotion:'reduce'});await context.addCookies([{name:'gp_session',value:cookie,url:'http://127.0.0.1:4180'}]);const page=await context.newPage();
await page.goto('http://127.0.0.1:4180/#prospecting');await page.waitForTimeout(1000);
await page.locator('.ai-search-panel').screenshot({path:'output/pz-work/assets/ai-search.png'}).catch(async()=>{await page.screenshot({path:'output/pz-work/assets/ai-search.png'})});
await page.getByRole('textbox',{name:'Поиск по базе компаний',exact:true}).fill('Тимир');await page.waitForTimeout(1800);
await page.getByRole('button',{name:'Открыть ГМК «Тимир»',exact:true}).click();await page.waitForTimeout(700);
await page.locator('.company-essentials').screenshot({path:'output/pz-work/assets/company-timir.png'});
await context.request.post('http://127.0.0.1:4180/api/logout');await browser.close();
