import {Worker,MessageChannel,receiveMessageOnPort} from 'node:worker_threads';
import {postgresSQL} from './postgres-sql.mjs';
// Compatibility boundary for synchronous domain modules. One dedicated PG session
// per process preserves transaction semantics; network I/O runs in its own thread.
// New queue/runtime modules use pg's asynchronous interface directly.
export class PostgresDatabase{
 constructor(url,{schema=process.env.DATABASE_SCHEMA,role=process.env.PROCESS_ROLE||'api'}={}){if(schema&&!/^[a-z][a-z0-9_]{0,62}$/.test(schema))throw new Error('Invalid database schema');this.dialect='postgres';this.url=url;this.schema=schema||'public';this.thread=new Worker(new URL('./postgres-thread.mjs',import.meta.url),{workerData:{url,schema,role},execArgv:[]});this.thread.unref();try{this.request('SELECT 1')}catch(e){this.closed=true;this.thread.terminate();throw e}}
 request(sql,args=[],close=false){if(this.closed)throw new Error('Database connection closed');const signal=new SharedArrayBuffer(4),{port1,port2}=new MessageChannel();this.thread.postMessage({sql,args,signal,port:port2,close},[port2]);const status=Atomics.wait(new Int32Array(signal),0,0,45000);if(status==='timed-out'){this.closed=true;this.thread.terminate();port1.close();throw new Error('PostgreSQL request timed out; connection discarded')}const message=receiveMessageOnPort(port1)?.message;port1.close();if(!message)throw new Error('No PostgreSQL response');if(message.error)throw Object.assign(new Error(message.error.message),message.error);return message.result}
 prepare(sql){const query=postgresSQL(sql);return {all:(...args)=>query?this.request(query,args).rows:[],get:(...args)=>query?this.request(query,args).rows[0]:undefined,run:(...args)=>({changes:query?this.request(query,args).rowCount:0})}}
 exec(sql){const query=postgresSQL(sql);if(query)this.request(query);return this}
 function(){/* SQL functions are expressed natively by postgresSQL. */}
 close(){if(!this.closed){try{this.request('',[],true)}finally{this.closed=true;this.thread.terminate()}}}
}
