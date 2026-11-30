import {spawn} from 'node:child_process';
import {loadEnvironment} from './config.mjs';
const {root}=loadEnvironment();
const children=new Set();let stopping=false;
async function shutdown(code){if(stopping)return;stopping=true;for(const child of children)child.kill('SIGTERM');const deadline=setTimeout(()=>{for(const child of children)child.kill('SIGKILL')},140000);deadline.unref();await Promise.all([...children].map(child=>child.exitCode!==null?Promise.resolve():new Promise(r=>child.once('exit',r))));clearTimeout(deadline);process.exit(code)}
for(const sig of ['SIGTERM','SIGINT'])process.on(sig,()=>void shutdown(0));
for(const role of ['api','worker','browser-worker']){const child=spawn(process.execPath,['server/index.mjs'],{cwd:root,env:{...process.env,PROCESS_ROLE:role},stdio:'inherit'});children.add(child);child.once('error',()=>void shutdown(1));child.once('exit',(code)=>{children.delete(child);if(!stopping){console.error(role+' stopped: '+code);void shutdown(code||1)}})}
