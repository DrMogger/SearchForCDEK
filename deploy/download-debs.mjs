// apt still verifies repository signatures and package integrity. This downloader
// avoids long CDN transfers by fetching large public packages in bounded ranges.
import {spawnSync} from 'node:child_process';
import {open,readFile,rename,stat,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const packages=process.argv.slice(2);
await mkdir('/var/cache/apt/archives/partial',{recursive:true});
const plan=spawnSync('apt-get',['--print-uris','--yes','--no-install-recommends','install',...packages],{encoding:'utf8',maxBuffer:4000000});
if(plan.status!==0)throw new Error(plan.stderr);
const files=[];
for(const line of plan.stdout.split('\n')){
 const match=line.match(/^'([^']+)' (\S+) (\d+)(?: (\w+):([a-f0-9]+))?\s*$/i);
 if(!match){if(line.startsWith("'"))console.log('APT will fetch an unparsed package entry:',line);continue;}
 const [,url,name,size,printedAlgorithm,printedDigest]=match;
 let algorithm=printedAlgorithm?.toLowerCase().replace(/sum$/,''),digest=printedDigest;
 if(!digest){const pkg=name.split('_')[0],metadata=spawnSync('apt-cache',['show',pkg],{encoding:'utf8',maxBuffer:4000000});if(metadata.status!==0)throw new Error('Package metadata unavailable: '+pkg);const basename=decodeURIComponent(new URL(url).pathname.split('/').at(-1));for(const record of metadata.stdout.split(/\n\s*\n/)){const fields=Object.fromEntries(record.split('\n').filter(x=>x.includes(': ')).map(x=>{const i=x.indexOf(': ');return [x.slice(0,i),x.slice(i+2)]}));if(decodeURIComponent((fields.Filename||'').split('/').at(-1))===basename&&Number(fields.Size)===Number(size)){algorithm=fields.SHA256?'sha256':fields.SHA512?'sha512':null;digest=fields.SHA256||fields.SHA512;break}}if(!algorithm||!digest)throw new Error('Missing trusted repository hash: '+name)}
 if(!/^[a-zA-Z0-9_.+:%~\-]+\.deb$/.test(name))throw new Error('Unexpected Debian archive name');
 files.push({url:url.replace(/^http:/,'https:'),name,size:Number(size),algorithm,digest});
}
if(!files.length){console.log('APT reports no additional archives to prefetch');process.exit(0)}
const tasks=[],chunk=1024*1024;
for(const file of files){
 file.path='/var/cache/apt/archives/'+file.name;
 try{if((await stat(file.path)).size===file.size){const digest=createHash(file.algorithm).update(await readFile(file.path)).digest('hex');if(digest===file.digest)continue}}catch{}
 file.handle=await open(file.path+'.partial','w');
 file.parts=Math.ceil(file.size/chunk);file.remaining=file.parts;
 for(let start=0;start<file.size;start+=chunk)tasks.push({file,start,end:Math.min(start+chunk,file.size)-1});
}
let next=0,completed=0;
async function fetchPart(task){
 const {file,start,end}=task;
 for(let attempt=0;attempt<4;attempt++){
  try{
   const response=await fetch(file.url,{headers:{Range:`bytes=${start}-${end}`},signal:AbortSignal.timeout(30000)});
   if(response.status!==206&&!(response.status===200&&start===0&&end===file.size-1))throw new Error('Package HTTP '+response.status);
   const bytes=Buffer.from(await response.arrayBuffer());
   if(bytes.length!==end-start+1)throw new Error('Package range length mismatch');
   let written=0;while(written<bytes.length){const result=await file.handle.write(bytes,written,bytes.length-written,start+written);if(!result.bytesWritten)throw new Error('Empty package write');written+=result.bytesWritten}
   if(--file.remaining===0){await file.handle.close();const digest=createHash(file.algorithm).update(await readFile(file.path+'.partial')).digest('hex');if(digest!==file.digest)throw new Error('Package checksum mismatch: '+file.name);await rename(file.path+'.partial',file.path);completed++;if(completed%20===0)console.log(`Verified ${completed} Debian packages`)}
   return;
  }catch(error){if(attempt===3)throw error;await new Promise(resolve=>setTimeout(resolve,1000*(attempt+1)))}
 }
}
await Promise.all(Array.from({length:8},async()=>{while(next<tasks.length)await fetchPart(tasks[next++])}));
console.log(`Verified ${completed} downloaded Debian packages; apt will verify them again`);
