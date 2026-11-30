import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {existsSync} from 'node:fs';
import {loadConnections} from '../connections.mjs';
export const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
export function loadEnvironment(){for(const path of ['.env','.env.architecture'])if(existsSync(resolve(root,path)))process.loadEnvFile(resolve(root,path));const configPath=process.env.CONNECTIONS_PATH||resolve(root,'data/connections.env');loadConnections(configPath,process.env);return {root,configPath}}
