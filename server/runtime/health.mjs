import {hostname} from 'node:os';
import {loadEnvironment} from './config.mjs';
import {openDB,Store} from '../db.mjs';
loadEnvironment();const s=new Store(openDB(process.env.DATABASE_URL));try{const healthy=s.get("SELECT id FROM runtime_heartbeats WHERE role=? AND instance=? AND state='running' AND last_seen>now()-interval '60 seconds' LIMIT 1",process.argv[2],process.env.HOSTNAME||hostname());process.exitCode=healthy?0:1}finally{s.db.close()}
