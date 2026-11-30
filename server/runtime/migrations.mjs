import {hash} from '../db.mjs';
const sql=`
CREATE TABLE IF NOT EXISTS runtime_heartbeats(id text PRIMARY KEY,role text NOT NULL,pid integer NOT NULL,state text NOT NULL,last_seen timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS outbox(id text PRIMARY KEY,request_key text NOT NULL UNIQUE,kind text NOT NULL,provider text NOT NULL,payload jsonb NOT NULL,state text NOT NULL DEFAULT 'pending',remote_id text,attempts integer NOT NULL DEFAULT 0,available_at timestamptz NOT NULL DEFAULT now(),created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),error text NOT NULL DEFAULT '');
CREATE INDEX IF NOT EXISTS outbox_due ON outbox(available_at) WHERE state='pending';
CREATE TABLE IF NOT EXISTS job_runs(id text PRIMARY KEY,queue text NOT NULL,entity_id text,handler_version text NOT NULL,state text NOT NULL,started_at timestamptz NOT NULL DEFAULT now(),finished_at timestamptz,error text NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS businesses(id text PRIMARY KEY REFERENCES companies(id),name text NOT NULL,created_at text NOT NULL,updated_at text NOT NULL);
CREATE TABLE IF NOT EXISTS legal_entities(id text PRIMARY KEY,inn text NOT NULL UNIQUE,ogrn text NOT NULL DEFAULT '',name text NOT NULL,status text NOT NULL DEFAULT 'unknown',created_at text NOT NULL,updated_at text NOT NULL);
CREATE TABLE IF NOT EXISTS business_entity_links(id text PRIMARY KEY,business_id text NOT NULL REFERENCES businesses(id),legal_entity_id text NOT NULL REFERENCES legal_entities(id),relationship text NOT NULL DEFAULT 'seller',state text NOT NULL DEFAULT 'candidate',source_url text NOT NULL,evidence text NOT NULL,method text NOT NULL,confirmed_at text,created_at text NOT NULL,UNIQUE(business_id,legal_entity_id,relationship));
CREATE TABLE IF NOT EXISTS source_cursors(source_id text PRIMARY KEY REFERENCES sources(id),value jsonb NOT NULL,updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS raw_items(id text PRIMARY KEY REFERENCES documents(id),source_id text NOT NULL REFERENCES sources(id),external_id text NOT NULL,url text NOT NULL,publication_date text,event_date text,detected_at text NOT NULL);
CREATE TABLE IF NOT EXISTS raw_item_versions(id text PRIMARY KEY,raw_item_id text NOT NULL REFERENCES raw_items(id),content_hash text NOT NULL,payload jsonb NOT NULL,observed_at text NOT NULL,UNIQUE(raw_item_id,content_hash));
CREATE OR REPLACE FUNCTION gp_emit_job() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE j jsonb := to_jsonb(NEW); state_value text; next_value text; token text; q text := TG_ARGV[0];
BEGIN
 state_value:=j->>TG_ARGV[1]; next_value:=j->>TG_ARGV[2];
 IF (q='gp.collect' AND (j->>'enabled')='1' AND state_value<>'running') OR (q<>'gp.collect' AND state_value IN ('queued','waiting_jobs')) THEN
 token:=q||':'||(j->>'id')||':'||md5(concat_ws('|',state_value,next_value,j->>'stage',j->>'attempts'));
 INSERT INTO outbox(id,request_key,kind,provider,payload,available_at)
 VALUES(md5(token),token,'job',q,jsonb_build_object('id',j->>'id'),COALESCE(NULLIF(next_value,'')::timestamptz,now())) ON CONFLICT(request_key) DO NOTHING;
 END IF;
 RETURN NEW;
END $$;
DO $$
DECLARE spec text[];
BEGIN
 FOREACH spec SLICE 1 IN ARRAY ARRAY[
 ['sources','gp.collect','state','next_run'],
 ['company_pipeline','gp.pipeline','status','next_attempt'],
 ['research_jobs','gp.research','status','next_attempt_at'],
 ['site_scans','gp.scan','status','requested_at'],
 ['discovery_runs','gp.discovery','status','next_attempt'],
 ['web_prospect_jobs','gp.prospect','state','next_at']
 ] LOOP
 EXECUTE format('DROP TRIGGER IF EXISTS gp_queue ON %I',spec[1]);
 EXECUTE format('CREATE TRIGGER gp_queue AFTER INSERT OR UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION gp_emit_job(%L,%L,%L)',spec[1],spec[2],spec[3],spec[4]);
 END LOOP;
END $$;
CREATE OR REPLACE FUNCTION gp_company_projection() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO businesses(id,name,created_at,updated_at) VALUES(NEW.id,NEW.name,NEW.created_at,NEW.updated_at) ON CONFLICT(id) DO UPDATE SET name=excluded.name,updated_at=excluded.updated_at;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS gp_business ON companies;
CREATE TRIGGER gp_business AFTER INSERT OR UPDATE ON companies FOR EACH ROW EXECUTE FUNCTION gp_company_projection();
CREATE OR REPLACE FUNCTION gp_document_projection() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO raw_items(id,source_id,external_id,url,publication_date,detected_at) VALUES(NEW.id,NEW.source_id,NEW.external_id,NEW.url,NEW.published_at,NEW.fetched_at) ON CONFLICT(id) DO UPDATE SET publication_date=excluded.publication_date;
 INSERT INTO raw_item_versions(id,raw_item_id,content_hash,payload,observed_at) VALUES(md5(NEW.id||NEW.content_hash),NEW.id,NEW.content_hash,to_jsonb(NEW),NEW.fetched_at) ON CONFLICT DO NOTHING;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS gp_raw_item ON documents;
CREATE TRIGGER gp_raw_item AFTER INSERT OR UPDATE ON documents FOR EACH ROW EXECUTE FUNCTION gp_document_projection();
CREATE OR REPLACE FUNCTION gp_cursor_projection() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO source_cursors(source_id,value) VALUES(NEW.id,NEW.cursor::jsonb) ON CONFLICT(source_id) DO UPDATE SET value=excluded.value,updated_at=now();RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS gp_source_cursor ON sources;
CREATE TRIGGER gp_source_cursor AFTER INSERT OR UPDATE OF cursor ON sources FOR EACH ROW EXECUTE FUNCTION gp_cursor_projection();
`;
const searchSQL=`CREATE TABLE IF NOT EXISTS company_search(company_id text PRIMARY KEY REFERENCES companies(id) ON DELETE CASCADE,body text NOT NULL,search_vector tsvector GENERATED ALWAYS AS(to_tsvector('russian',body)) STORED);
CREATE INDEX IF NOT EXISTS company_search_gin ON company_search USING gin(search_vector);
CREATE OR REPLACE FUNCTION gp_refresh_search(cid text) RETURNS void LANGUAGE sql AS $$
 INSERT INTO company_search(company_id,body)
 SELECT c.id,concat_ws(' ',c.name,c.inn,c.region,c.okved,c.website,
 COALESCE((SELECT string_agg(d.title||' '||d.excerpt,' ') FROM documents d WHERE d.company_id=c.id AND d.review_state<>'rejected'),''),
 COALESCE((SELECT string_agg(e.role,' ') FROM employment_claims e WHERE e.company_id=c.id AND e.state<>'rejected'),''))
 FROM companies c WHERE c.id=cid ON CONFLICT(company_id) DO UPDATE SET body=excluded.body;
$$;
CREATE OR REPLACE FUNCTION gp_employment_index() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN PERFORM gp_refresh_search(NEW.company_id);RETURN NEW;END $$;
DROP TRIGGER IF EXISTS gp_search_employment ON employment_claims;
CREATE TRIGGER gp_search_employment AFTER INSERT OR UPDATE ON employment_claims FOR EACH ROW EXECUTE FUNCTION gp_employment_index();

CREATE OR REPLACE FUNCTION gp_index_company_trigger() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN PERFORM gp_refresh_search(CASE WHEN TG_TABLE_NAME='companies' THEN NEW.id ELSE NEW.company_id END);RETURN NEW;END $$;
DROP TRIGGER IF EXISTS gp_search_company ON companies;
CREATE TRIGGER gp_search_company AFTER INSERT OR UPDATE ON companies FOR EACH ROW EXECUTE FUNCTION gp_index_company_trigger();
DROP TRIGGER IF EXISTS gp_search_document ON documents;
CREATE TRIGGER gp_search_document AFTER INSERT OR UPDATE ON documents FOR EACH ROW EXECUTE FUNCTION gp_index_company_trigger();
SELECT gp_refresh_search(id) FROM companies;
`;
const recoverySQL=`
CREATE OR REPLACE FUNCTION gp_index_company_trigger() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN PERFORM gp_refresh_search(to_jsonb(NEW)->>(CASE WHEN TG_TABLE_NAME='companies' THEN 'id' ELSE 'company_id' END));RETURN NEW;END $$;
`;
const precisionSQL=`DO $$ DECLARE col record;BEGIN FOR col IN SELECT table_name,column_name FROM information_schema.columns WHERE table_schema=current_schema() AND data_type='real' LOOP EXECUTE format('ALTER TABLE %I ALTER COLUMN %I TYPE double precision',col.table_name,col.column_name);END LOOP;END $$;`;
const projectionSQL=`
ALTER TABLE sequences ADD COLUMN IF NOT EXISTS profile_id text NOT NULL DEFAULT 'sdek_ecommerce';
CREATE OR REPLACE FUNCTION gp_primary_entity_projection() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE lid text;
BEGIN
 IF NEW.inn IS NULL OR NEW.inn='' THEN RETURN NEW;END IF;
 INSERT INTO legal_entities(id,inn,name,created_at,updated_at) VALUES(encode(sha256(convert_to('inn:'||NEW.inn,'UTF8')),'hex'),NEW.inn,NEW.name,NEW.created_at,NEW.updated_at)
 ON CONFLICT(inn) DO UPDATE SET updated_at=excluded.updated_at RETURNING id INTO lid;
 INSERT INTO business_entity_links(id,business_id,legal_entity_id,state,source_url,evidence,method,confirmed_at,created_at)
 VALUES(encode(sha256(convert_to(NEW.id||'|'||lid||'|seller','UTF8')),'hex'),NEW.id,lid,CASE WHEN NEW.identity='verified' THEN 'verified' ELSE 'candidate' END,'','Основной ИНН карточки; способ подтверждения хранится в аудите','primary_card',CASE WHEN NEW.identity='verified' THEN NEW.updated_at ELSE NULL END,NEW.created_at)
 ON CONFLICT(business_id,legal_entity_id,relationship) DO UPDATE SET state=CASE WHEN business_entity_links.method='primary_card' THEN excluded.state ELSE business_entity_links.state END;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS gp_primary_entity ON companies;
CREATE TRIGGER gp_primary_entity AFTER INSERT OR UPDATE OF inn,identity ON companies FOR EACH ROW EXECUTE FUNCTION gp_primary_entity_projection();
UPDATE companies SET inn=inn WHERE inn IS NOT NULL;
`;
const workerSafetySQL=`
ALTER TABLE runtime_heartbeats ADD COLUMN IF NOT EXISTS instance text NOT NULL DEFAULT '';
CREATE OR REPLACE FUNCTION gp_emit_job() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE j jsonb := to_jsonb(NEW); state_value text; next_value text; token text; q text := TG_ARGV[0];
BEGIN
 state_value:=j->>TG_ARGV[1]; next_value:=j->>TG_ARGV[2];
 IF (q='gp.collect' AND (j->>'enabled')='1' AND state_value<>'running') OR (q<>'gp.collect' AND state_value IN ('queued','waiting_jobs')) THEN
 token:=q||':'||(j->>'id')||':'||md5(concat_ws('|',state_value,next_value,j->>'stage',j->>'attempts'));
 INSERT INTO outbox(id,request_key,kind,provider,payload,available_at)
 VALUES(md5(token),token,'job',q,jsonb_build_object('id',j->>'id','scheduled_for',next_value,'stage',j->>'stage'),COALESCE(NULLIF(next_value,'')::timestamptz,now())) ON CONFLICT(request_key) DO NOTHING;
 END IF;
 RETURN NEW;
END $$;

UPDATE outbox o SET payload=o.payload||jsonb_build_object('scheduled_for',s.next_run),available_at=s.next_run::timestamptz FROM sources s WHERE o.kind='job' AND o.provider='gp.collect' AND o.state='pending' AND o.payload->>'id'=s.id;
`;
const legacyHistorySQL=`INSERT INTO raw_item_versions(id,raw_item_id,content_hash,payload,observed_at) SELECT md5(v.document_id||v.content_hash),v.document_id,v.content_hash,jsonb_build_object('excerpt',v.excerpt,'content_hash',v.content_hash,'legacy_document_version',true),v.observed_at FROM document_versions v ON CONFLICT DO NOTHING`;
const registryHistorySQL=`CREATE TABLE IF NOT EXISTS registry_snapshots(id text PRIMARY KEY,company_id text NOT NULL REFERENCES companies(id),content_hash text NOT NULL,payload text NOT NULL,source_url text NOT NULL,observed_at text NOT NULL,UNIQUE(company_id,content_hash));CREATE INDEX IF NOT EXISTS registry_snapshot_time ON registry_snapshots(company_id,observed_at)`;
const contactQueueSQL=workerSafetySQL.split('UPDATE outbox')[0].replace(" state_value:=", " IF q='gp.research' AND (j->>'processor_version') LIKE 'contact-discovery-%' THEN q:='gp.contact'; END IF;\n state_value:=")+`UPDATE outbox o SET provider='gp.contact' FROM research_jobs r WHERE o.kind='job' AND o.provider='gp.research' AND o.state='pending' AND o.payload->>'id'=r.id AND r.processor_version LIKE 'contact-discovery-%';`;
export function migrateArchitecture(s){
 if(s.db.dialect!=='postgres')return;
 s.db.request('CREATE TABLE IF NOT EXISTS schema_migrations(version integer PRIMARY KEY,checksum text NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())');
 for(const [version,body] of [[1,sql],[2,searchSQL],[3,recoverySQL],[4,precisionSQL],[5,projectionSQL],[6,workerSafetySQL],[7,legacyHistorySQL],[8,registryHistorySQL],[9,contactQueueSQL],[10,"ALTER TABLE business_profile_facts ADD COLUMN IF NOT EXISTS state text NOT NULL DEFAULT 'candidate'"]]){const checksum=hash(body),prior=s.get('SELECT checksum FROM schema_migrations WHERE version=?',version);
 if(prior){if(prior.checksum!==checksum)throw new Error('Migration '+version+' checksum mismatch');continue}
 s.transaction(()=>{s.db.request(body);s.run('INSERT INTO schema_migrations(version,checksum) VALUES(?,?)',version,checksum)});
 }
}
export function backfillArchitecture(s){
 s.transaction(()=>{
 s.run('UPDATE companies SET updated_at=updated_at');s.run('UPDATE documents SET fetched_at=fetched_at');s.run('UPDATE sources SET cursor=cursor');
 s.db.request(legacyHistorySQL);
 // This function is used only by the one-time import, after the previous app stops.
 s.run('DELETE FROM leases');
 for(const [table,col] of [['company_pipeline','status'],['research_jobs','status'],['site_scans','status'],['discovery_runs','status'],['web_prospect_jobs','state']])s.run(`UPDATE ${table} SET ${col}='queued' WHERE ${col}='running'`);
 s.run("UPDATE sources SET state='error',next_run=? WHERE state='running'",new Date().toISOString());
 for(const [table,col] of [['company_pipeline','status'],['research_jobs','status'],['site_scans','status'],['discovery_runs','status'],['web_prospect_jobs','state']])s.run(`UPDATE ${table} SET ${col}=${col} WHERE ${col} IN ('queued','waiting_jobs')`);
 });
}
