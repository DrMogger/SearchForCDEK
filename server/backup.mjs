import {resolve} from 'node:path';
import {loadEnvironment} from './runtime/config.mjs';
import {openDB,Store} from './db.mjs';
import {createBackup} from './maintenance.mjs';
const {root}=loadEnvironment(),s=new Store(openDB(process.env.DATABASE_URL||process.env.DATABASE_PATH||resolve(root,'data/gruzopotok.sqlite')));try{console.log(JSON.stringify(await createBackup(s,process.env.BACKUP_DIRECTORY||resolve(root,'backups'))))}finally{s.db.close()}
