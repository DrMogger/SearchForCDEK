import https from 'node:https';
import {lookup} from 'node:dns/promises';
import net from 'node:net';
export class RemoteError extends Error{constructor(message,status=0){super(message);this.status=status}}
export function privateIP(ip){if(ip.startsWith('::ffff:'))return privateIP(ip.slice(7));if(net.isIP(ip)===6)return !/^[23]/.test(ip);if(net.isIP(ip)!==4)return true;const [a,b]=ip.split('.').map(Number);return a===0||a===10||a===127||a===169&&b===254||a===172&&b>=16&&b<=31||a===192&&b===168||a===100&&b>=64&&b<=127||a>=224||a===198&&(b===18||b===19)}
export async function request(url,{method='GET',headers={},body,limit=4000000,timeout=20000,redirects=3}={}){
 const u=new URL(url);if(u.protocol!=='https:'||u.username||u.password||u.port&&u.port!=='443')throw new RemoteError('Разрешены только публичные HTTPS-адреса на порту 443');
 const ips=await lookup(u.hostname,{all:true});if(!ips.length||ips.some(x=>privateIP(x.address)))throw new RemoteError('Локальный адрес источника запрещён');const ip=ips.find(x=>x.family===4)||ips[0];
 const r=await new Promise((resolve,reject)=>{const req=https.request(u,{method,headers:{'User-Agent':'Gruzopotok/2.0',...headers},lookup:(_host,opts,cb)=>opts?.all?cb(null,[ip]):cb(null,ip.address,ip.family)},res=>{const chunks=[];let length=0;res.on('data',b=>{length+=b.length;if(length>limit){res.destroy();reject(new RemoteError('Ответ источника превышает лимит'))}else chunks.push(b)});res.on('error',reject);res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,bytes:Buffer.concat(chunks),text:Buffer.concat(chunks).toString('utf8')}))});req.setTimeout(timeout,()=>req.destroy(new RemoteError('Источник не ответил вовремя')));req.on('error',reject);if(body)req.write(body);req.end()});
 if([301,302,303,307,308].includes(r.status)){if(redirects<=0)throw new RemoteError('Слишком много перенаправлений');const next=new URL(r.headers.location,u);if(next.origin!==u.origin&&(headers.Authorization||body))throw new RemoteError('Перенаправление с авторизацией запрещено');return request(next,{method,headers,body,limit,timeout,redirects:redirects-1})}
 if(r.status!==304&&(r.status<200||r.status>=300))throw new RemoteError(`Источник вернул HTTP ${r.status}`,r.status);return r;
}
export async function json(url,options){const r=await request(url,options);let data;try{data=JSON.parse(r.text)}catch{throw new RemoteError('Источник вернул не JSON')}return data}
export function safeError(e){return e instanceof RemoteError?e.message:`Ошибка сети или обработки (${e.code||e.name||'unknown'})`}
