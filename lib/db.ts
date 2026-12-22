import postgres from "postgres";
const globals = globalThis as typeof globalThis & {
  devanira?: ReturnType<typeof postgres>;
  migration?: Promise<void>;
};
export function database() {
  if (!process.env.DATABASE_URL && !process.env.PGHOST)
    throw Error("PostgreSQL is not configured");
  return (globals.devanira ??= postgres(process.env.DATABASE_URL ?? "", {
    max: 5,
    connect_timeout: 4,
    onnotice: () => {},
  }));
}
export type Tx = postgres.TransactionSql;
export async function migrate() {
  const sql = database();
  await (globals.migration ??= sql
    .begin(async (q) => {
      await q`select pg_advisory_xact_lock(410273)`;
      await q.unsafe(`
 CREATE TABLE IF NOT EXISTS tasks(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner text NOT NULL, request_id uuid NOT NULL,
 prompt text NOT NULL, kind text NOT NULL, mode text NOT NULL, project text, attachment text,
 state text NOT NULL DEFAULT 'queued', detail text NOT NULL DEFAULT '', attempt int NOT NULL DEFAULT 0,
 lease uuid, deadline timestamptz, created timestamptz DEFAULT now(), UNIQUE(owner,request_id), UNIQUE(owner,id));
 CREATE INDEX IF NOT EXISTS ready ON tasks(state,created);
 CREATE TABLE IF NOT EXISTS events(
 seq bigserial PRIMARY KEY,owner text NOT NULL,task uuid NOT NULL,state text NOT NULL,detail text NOT NULL,
 created timestamptz DEFAULT now(), FOREIGN KEY(owner,task) REFERENCES tasks(owner,id));
 CREATE TABLE IF NOT EXISTS files(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),owner text NOT NULL,task uuid NOT NULL,name text NOT NULL,
 mime text NOT NULL,body bytea NOT NULL,created timestamptz DEFAULT now(), UNIQUE(task,name),
 FOREIGN KEY(owner,task) REFERENCES tasks(owner,id));
 CREATE TABLE IF NOT EXISTS records(
 owner text NOT NULL, collection text NOT NULL,id uuid DEFAULT gen_random_uuid(),version integer DEFAULT 1,
 data jsonb NOT NULL,created timestamptz DEFAULT now(),PRIMARY KEY(owner,collection,id));
 CREATE TABLE IF NOT EXISTS profile_versions(
 owner text NOT NULL, family uuid NOT NULL, latest integer NOT NULL, PRIMARY KEY(owner,family));
 CREATE TABLE IF NOT EXISTS audit(owner text NOT NULL, action text NOT NULL,subject uuid,created timestamptz DEFAULT now());
 CREATE TABLE IF NOT EXISTS ledger(
 owner text NOT NULL,task uuid NOT NULL,call uuid NOT NULL,month date NOT NULL,sku text NOT NULL,
 reserved bigint NOT NULL CHECK(reserved>0),actual bigint CHECK(actual>=0 AND actual<=reserved),
 created timestamptz DEFAULT now(),PRIMARY KEY(owner,call),FOREIGN KEY(owner,task) REFERENCES tasks(owner,id));
 ALTER TABLE ledger ADD COLUMN IF NOT EXISTS settled_month date;
 ALTER TABLE tasks ADD COLUMN IF NOT EXISTS cost_limit bigint CHECK(cost_limit BETWEEN 1 AND 5000000);
 CREATE INDEX IF NOT EXISTS monthly ON ledger(owner,month);
 ALTER TABLE tasks ADD COLUMN IF NOT EXISTS role text;
 ALTER TABLE tasks ADD COLUMN IF NOT EXISTS pinned boolean NOT NULL DEFAULT false;
 ALTER TABLE tasks ADD COLUMN IF NOT EXISTS rating smallint CHECK(rating IN (-1,1));
 CREATE TABLE IF NOT EXISTS archive(
 owner text NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), source text NOT NULL, title text NOT NULL,
 created timestamptz, text text NOT NULL, hash text NOT NULL, added timestamptz NOT NULL DEFAULT now(),
 tsv tsvector GENERATED ALWAYS AS (to_tsvector('simple', title || ' ' || text)) STORED,
 PRIMARY KEY(owner,id), UNIQUE(owner,hash));
 CREATE INDEX IF NOT EXISTS archive_tsv ON archive USING gin(tsv);
 ALTER TABLE tasks ADD COLUMN IF NOT EXISTS source uuid;
 ALTER TABLE tasks ADD COLUMN IF NOT EXISTS erased boolean NOT NULL DEFAULT false;
 ALTER TABLE tasks ADD COLUMN IF NOT EXISTS review jsonb;
 CREATE TABLE IF NOT EXISTS sessions(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner text NOT NULL, hash text NOT NULL UNIQUE, label text NOT NULL,
 kind text NOT NULL, created timestamptz NOT NULL DEFAULT now(), seen timestamptz NOT NULL DEFAULT now(), expires timestamptz NOT NULL);
 ALTER TABLE audit ADD COLUMN IF NOT EXISTS seq bigserial;
 ALTER TABLE audit ADD COLUMN IF NOT EXISTS link bigint;
 ALTER TABLE audit ADD COLUMN IF NOT EXISTS hash text;
 CREATE UNIQUE INDEX IF NOT EXISTS audit_link ON audit(link) WHERE link IS NOT NULL;
 CREATE UNIQUE INDEX IF NOT EXISTS audit_seq ON audit(seq);
 CREATE INDEX IF NOT EXISTS audit_recent ON audit(owner,action,created);
 CREATE OR REPLACE FUNCTION audit_line(o text,a text,s uuid,c timestamptz) RETURNS text LANGUAGE sql IMMUTABLE AS
 $$ select '|'||o||'|'||a||'|'||coalesce(s::text,'')||'|'||extract(epoch from c)::text $$;
 -- Entries are chained at commit, so the short lock never overlaps other row locks.
 CREATE OR REPLACE FUNCTION audit_seal() RETURNS trigger LANGUAGE plpgsql AS $$
 DECLARE last_link bigint; last_hash text;
 BEGIN
  PERFORM pg_advisory_xact_lock(410275);
  SELECT link,hash INTO last_link,last_hash FROM audit WHERE link IS NOT NULL ORDER BY link DESC LIMIT 1;
  UPDATE audit SET link=coalesce(last_link,0)+1,
   hash=encode(sha256(convert_to(coalesce(last_hash,'')||audit_line(owner,action,subject,created),'UTF8')),'hex') WHERE seq=NEW.seq;
  RETURN NULL;
 END $$;
 CREATE OR REPLACE FUNCTION audit_locked() RETURNS trigger LANGUAGE plpgsql AS $$
 BEGIN
  IF TG_OP='UPDATE' AND OLD.hash IS NULL AND (OLD.owner,OLD.action,OLD.created) IS NOT DISTINCT FROM (NEW.owner,NEW.action,NEW.created) THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'The activity log is append-only';
 END $$;
 DO $$ BEGIN
  IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgname='audit_chain' AND tgrelid='audit'::regclass) THEN
   CREATE CONSTRAINT TRIGGER audit_chain AFTER INSERT ON audit DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION audit_seal();
   CREATE TRIGGER audit_append_only BEFORE UPDATE OR DELETE ON audit FOR EACH ROW EXECUTE FUNCTION audit_locked();
  END IF;
 END $$;
 CREATE TABLE IF NOT EXISTS runtime(name text PRIMARY KEY, data jsonb NOT NULL, updated timestamptz NOT NULL DEFAULT now());
 `);
    })
    .catch((error) => {
      globals.migration = undefined;
      throw error;
    }));
  return sql;
}
