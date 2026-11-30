import {DatabaseSync} from 'node:sqlite';
import {resolve} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {loadEnvironment} from './config.mjs';
import {openDB,Store} from '../db.mjs';
import {initializeApplication} from './schema.mjs';
import {migrateArchitecture,backfillArchitecture} from './migrations.mjs';
import {syncEntityGraph} from '../entity-graph.mjs';
export function migrateSQLite(path,s){
 if(s.db.dialect!=='postgres')throw new Error('Migration target must be PostgreSQL');
 const source=new DatabaseSync(path,{readOnly:true});
 try{
 source.exec('BEGIN');
 const tables=source.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'company_search%' ORDER BY name").all();
 const available=new Set(s.all("SELECT table_name FROM information_schema.tables WHERE table_schema=current_schema()").map(x=>x.table_name));
 const missing=tables.filter(t=>!available.has(t.name));if(missing.length)throw new Error('Target schema missing: '+missing.map(t=>t.name).join(', '));
 const counts=Object.fromEntries(tables.map(t=>[t.name,source.prepare(`SELECT COUNT(*) n FROM "${t.name}"`).get().n]));
 const manifest={id:randomUUID(),source:path,checksums:{},created_at:new Date().toISOString(),tables:counts,total:Object.values(counts).reduce((a,b)=>a+b,0)};
 if(s.get('SELECT COUNT(*) n FROM companies').n)throw new Error('Target is not empty. Migration refuses to merge or overwrite existing data');
 const ordered=[],remaining=new Set(tables.map(t=>t.name));while(remaining.size){let moved=false;for(const name of remaining){const refs=source.prepare(`PRAGMA foreign_key_list("${name}")`).all().map(r=>r.table).filter(x=>x!==name);if(refs.some(x=>remaining.has(x)))continue;ordered.push(name);remaining.delete(name);moved=true}if(!moved)throw new Error('Cyclic foreign keys require explicit migration')}
 s.transaction(()=>{
 if(s.get('SELECT COUNT(*) n FROM companies').n)throw new Error('Target is not empty. Migration refuses to overwrite data');
 s.db.request('TRUNCATE outbox,'+ordered.map(n=>'\"'+n+'\"').join(',')+' RESTART IDENTITY CASCADE');
 for(const name of ordered){const rows=source.prepare(`SELECT * FROM "${name}"`).all();if(!rows.length)continue;const columns=Object.keys(rows[0]);for(const row of rows){s.run(`INSERT INTO "${name}"(${columns.map(c=>'"'+c+'"').join(',')}) VALUES(${columns.map(()=>'?').join(',')}) ON CONFLICT DO NOTHING`,...columns.map(c=>row[c]))}
  const imported=s.get(`SELECT COUNT(*) n FROM "${name}"`).n;if(imported!==counts[name])throw new Error(`Row count mismatch: ${name} ${imported}/${counts[name]}`);
  const digest=rs=>createHash('sha256').update(rs.map(r=>JSON.stringify(Object.fromEntries(Object.entries(r).sort(([a],[b])=>a.localeCompare(b))))).sort().join('\n')).digest('hex');const from=digest(rows),to=digest(s.all(`SELECT ${columns.map(c=>'\"'+c+'\"').join(',')} FROM \"${name}\"`));if(from!==to)throw new Error('Content checksum mismatch: '+name);manifest.checksums[name]=from;
 }
 // Integer primary keys copied explicitly must advance PostgreSQL sequences.
 for(const {table_name,column_name} of s.all("SELECT table_name,column_name FROM information_schema.columns WHERE table_schema=current_schema() AND is_identity='YES'")){s.db.request(`SELECT setval(pg_get_serial_sequence('"${table_name}"','${column_name}'),COALESCE((SELECT MAX("${column_name}") FROM "${table_name}"),1),EXISTS(SELECT 1 FROM "${table_name}"))`)}
 s.setSetting('sqlite_migration',manifest);
 });
 backfillArchitecture(s);syncEntityGraph(s);return manifest;
 }finally{source.close()}
}
if(process.argv[1]&&import.meta.url===new URL('file://'+resolve(process.argv[1])).href){
 const {root}=loadEnvironment(),path=resolve(process.argv[2]||resolve(root,'data/gruzopotok.sqlite'));const s=new Store(openDB(process.env.DATABASE_URL));
 try{initializeApplication(s);migrateArchitecture(s);const result=migrateSQLite(path,s);mkdirSync(resolve(root,'backups'),{recursive:true,mode:0o700});writeFileSync(resolve(root,'backups','migration-'+result.id+'.json'),JSON.stringify(result,null,2),{mode:0o600});console.log(JSON.stringify({migrated:true,tables:Object.keys(result.tables).length,rows:result.total,id:result.id}))}finally{s.db.close()}
}
