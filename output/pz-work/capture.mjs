import {chromium} from 'playwright';
import {execFileSync} from 'node:child_process';
const cookie=execFileSync('docker',['compose','--env-file','.env.architecture','exec','-T','api','node','--input-type=module','-e',`const r=await fetch('http://127.0.0.1:4180/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:process.env.ADMIN_PASSWORD})});if(!r.ok)throw new Error('Login failed');process.stdout.write(r.headers.get('set-cookie').match(/gp_session=([a-f0-9]+)/)[1]);`],{encoding:'utf8'}).trim();
const browser=await chromium.launch({headless:true});const context=await browser.newContext({viewport:{width:1440,height:1000},deviceScaleFactor:1.5,reducedMotion:'reduce'});await context.addCookies([{name:'gp_session',value:cookie,url:'http://127.0.0.1:4180'}]);const page=await context.newPage();
await page.goto('http://127.0.0.1:4180/#prospecting');await page.waitForTimeout(1500);console.log((await page.locator('body').innerText()).slice(0,4500));await page.screenshot({path:'output/pz-work/assets/live-initial.png'});
await page.goto('http://127.0.0.1:4180/#contact-search');await page.waitForTimeout(700);console.log('CONTACTS', (await page.locator('body').innerText()).slice(0,1500));await page.screenshot({path:'output/pz-work/assets/live-contacts.png'});
await context.request.post('http://127.0.0.1:4180/api/logout');await browser.close();
