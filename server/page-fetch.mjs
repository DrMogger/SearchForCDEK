import {request,RemoteError} from './net.mjs';
import {robotsAllowed} from './crawler-policy.mjs';
let browserPromise;
export function needsRendering(html){const text=html.replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi,'').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();return /CDEKWidget|cdek[-_.]?widget|widget\.cdek\.ru/i.test(html)||text.length<350&&/<script\b/i.test(html)||/enable javascript|включите javascript|id=["'](?:root|__next|app)["'][^>]*>\s*<\//i.test(html)&&text.length<1000}
export async function renderPage(url,{timeout=20000,limit=1800000,transport=request,launch}={}){
 const root=new URL(url);if(root.protocol!=='https:'||root.username||root.password||root.port&&root.port!=='443')throw new RemoteError('Browser accepts public HTTPS only');
 let robots='';try{robots=(await transport(root.origin+'/robots.txt',{timeout:10000,limit:200000,redirects:0})).text}catch(e){if(e.status!==404)throw e}if(!robotsAllowed(robots,root.pathname))throw new RemoteError('robots.txt запрещает исследование');
 if(!browserPromise)browserPromise=(async()=>{if(launch)return launch();const {chromium}=await import('playwright');return chromium.launch({headless:true,chromiumSandbox:process.env.BROWSER_SANDBOX!=='0',...(process.env.BROWSER_EXECUTABLE_PATH?{executablePath:process.env.BROWSER_EXECUTABLE_PATH}:{}),args:['--disable-quic','--force-webrtc-ip-handling-policy=disable_non_proxied_udp']})})().catch(e=>{browserPromise=null;throw e});
 const browser=await browserPromise,context=await browser.newContext({acceptDownloads:false,serviceWorkers:'block',viewport:{width:1280,height:900}});let requests=0,total=0;
 try{
  await context.route('**/*',async route=>{const req=route.request();try{if(!['GET','HEAD'].includes(req.method())||['image','font','media'].includes(req.resourceType())||++requests>40)return route.abort();const r=await transport(req.url(),{method:'GET',timeout:10000,limit:1800000,redirects:0});total+=r.bytes?.length||Buffer.byteLength(r.text);if(total>8000000)return route.abort();const headers={};for(const k of ['content-type','cache-control'])if(r.headers[k])headers[k]=r.headers[k];await route.fulfill({status:r.status,headers,body:r.bytes||r.text})}catch{await route.abort()}});
  await context.routeWebSocket('**/*',socket=>socket.close());
  const page=await context.newPage();page.setDefaultTimeout(timeout);await page.goto(url,{waitUntil:'domcontentloaded',timeout});await page.waitForTimeout(1200);const html=await page.content();if(Buffer.byteLength(html)>limit)throw new RemoteError('Rendered page exceeds limit');return {status:200,headers:{'content-type':'text/html; charset=utf-8'},text:html,bytes:Buffer.from(html),rendered:true};
 }finally{await context.close()}
}
export async function requestPage(url,options={}){const r=await request(url,options);if(process.env.PROCESS_ROLE==='browser-worker'&&/html/i.test(r.headers['content-type']||'')&&needsRendering(r.text))return renderPage(url,options);return {...r,rendered:false}}
export async function closeBrowser(){const p=browserPromise;browserPromise=null;if(p)await (await p).close()}
