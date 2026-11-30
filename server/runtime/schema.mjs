import {initSources} from '../connectors/catalog.mjs';
import {initSales} from '../sales-api.mjs';
import {initTeam} from '../team.mjs';
import {initPipeline} from '../pipeline.mjs';
import {initDiscovery} from '../discovery.mjs';
import {initCrm} from '../crm.mjs';
import {initMaintenance} from '../maintenance.mjs';
export function initializeApplication(s){
 s.db.exec('CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY,expires_at TEXT NOT NULL)');
 initTeam(s);initSources(s);initSales(s);initPipeline(s);initDiscovery(s);initCrm(s);initMaintenance(s);
}
