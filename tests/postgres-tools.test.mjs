import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {executePostgresTool} from '../server/storage/postgres-backup.mjs';
test('Backup archive listing tolerates an early successful reader; a failing reader still fails verification',async t=>{const dir=mkdtempSync(join(tmpdir(),'gp-pg-stream-')),path=join(dir,'archive');t.after(()=>rmSync(dir,{recursive:true,force:true}));writeFileSync(path,Buffer.alloc(4000000));await executePostgresTool({file:process.execPath,args:['-e',"process.stdin.once('data',()=>process.exit(0))"],env:process.env},{input:path,allowEarlyClose:true});await assert.rejects(executePostgresTool({file:process.execPath,args:['-e',"process.stdin.once('data',()=>{process.stderr.write('invalid archive');process.exit(1)})"],env:process.env},{input:path,allowEarlyClose:true}),/invalid archive/)});
