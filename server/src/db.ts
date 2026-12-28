import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { config } from './config.ts';

export const db = new DatabaseSync(process.env.DB_FILE ?? join(config.dataDir, 'beamodel.db'));
db.exec('PRAGMA journal_mode=WAL;PRAGMA foreign_keys=ON;PRAGMA busy_timeout=5000;PRAGMA synchronous=NORMAL;PRAGMA secure_delete=ON;');

/** Migraciones en orden: para ampliar el esquema se añade un elemento al final, nunca se edita uno anterior. */
const MIGRATIONS = [`
CREATE TABLE users(id TEXT PRIMARY KEY,username TEXT NOT NULL UNIQUE COLLATE NOCASE,pass TEXT NOT NULL,role TEXT NOT NULL DEFAULT 'user',settings TEXT NOT NULL DEFAULT '{}',created INTEGER NOT NULL);
CREATE TABLE sessions(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,device TEXT NOT NULL,ip TEXT NOT NULL,created INTEGER NOT NULL,seen INTEGER NOT NULL);
CREATE TABLE assets(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,kind TEXT NOT NULL,mime TEXT NOT NULL,w INTEGER,h INTEGER,size INTEGER NOT NULL,created INTEGER NOT NULL);
CREATE TABLE people(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,name TEXT NOT NULL,consent INTEGER NOT NULL,avatar TEXT,look TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'nuevo',cover TEXT,created INTEGER NOT NULL,updated INTEGER NOT NULL);
CREATE TABLE person_photos(id TEXT PRIMARY KEY,person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,asset_id TEXT NOT NULL REFERENCES assets(id) ON DELETE CASCADE,ok INTEGER,reason TEXT NOT NULL DEFAULT '',created INTEGER NOT NULL);
CREATE TABLE looks(id TEXT PRIMARY KEY,person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,name TEXT NOT NULL,look TEXT NOT NULL,created INTEGER NOT NULL);
CREATE TABLE presets(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,name TEXT NOT NULL,note TEXT NOT NULL DEFAULT '',swatch TEXT NOT NULL,data TEXT NOT NULL,source TEXT NOT NULL DEFAULT '',created INTEGER NOT NULL);
CREATE TABLE inspirations(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,name TEXT NOT NULL,source TEXT NOT NULL,assets TEXT NOT NULL DEFAULT '[]',analysis TEXT,status TEXT NOT NULL,error TEXT,created INTEGER NOT NULL);
CREATE TABLE shoots(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,name TEXT NOT NULL,cfg TEXT NOT NULL,look TEXT NOT NULL,created INTEGER NOT NULL);
CREATE TABLE photos(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,shoot_id TEXT REFERENCES shoots(id) ON DELETE CASCADE,parent_id TEXT REFERENCES photos(id) ON DELETE SET NULL,idx INTEGER NOT NULL DEFAULT 0,original TEXT REFERENCES assets(id),asset TEXT REFERENCES assets(id),mask TEXT REFERENCES assets(id),edit TEXT,status TEXT NOT NULL,error TEXT,ai INTEGER NOT NULL DEFAULT 0,engine TEXT NOT NULL DEFAULT '',fav INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL);
CREATE TABLE videos(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,name TEXT NOT NULL,cfg TEXT NOT NULL,asset TEXT REFERENCES assets(id),poster TEXT REFERENCES assets(id),status TEXT NOT NULL,error TEXT,ai INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL);
CREATE TABLE jobs(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,type TEXT NOT NULL,lane TEXT NOT NULL,title TEXT NOT NULL,status TEXT NOT NULL,progress REAL NOT NULL DEFAULT 0,payload TEXT NOT NULL,error TEXT,attempts INTEGER NOT NULL DEFAULT 0,ref TEXT,created INTEGER NOT NULL,started INTEGER,finished INTEGER);
CREATE TABLE activity(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id TEXT REFERENCES users(id) ON DELETE CASCADE,kind TEXT NOT NULL,detail TEXT NOT NULL,ip TEXT NOT NULL DEFAULT '',at INTEGER NOT NULL);
CREATE INDEX i_ph ON photos(user_id,created);CREATE INDEX i_sh ON photos(shoot_id);CREATE INDEX i_jobs ON jobs(status,lane,created);CREATE INDEX i_as ON assets(user_id);CREATE INDEX i_pp ON person_photos(person_id);CREATE INDEX i_ac ON activity(user_id,at);`, `
ALTER TABLE photos ADD COLUMN person_id TEXT REFERENCES people(id) ON DELETE CASCADE;
ALTER TABLE photos ADD COLUMN angle TEXT;
ALTER TABLE photos ADD COLUMN note TEXT NOT NULL DEFAULT '';
CREATE INDEX i_pv ON photos(person_id);
CREATE TABLE extra_models(id TEXT PRIMARY KEY,provider TEXT NOT NULL,kind TEXT NOT NULL,created INTEGER NOT NULL);`, `
ALTER TABLE users ADD COLUMN blocked INTEGER NOT NULL DEFAULT 0;`, `
CREATE TABLE prompts(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,name TEXT NOT NULL,text TEXT NOT NULL,asset TEXT REFERENCES assets(id) ON DELETE SET NULL,created INTEGER NOT NULL);
CREATE INDEX i_pr ON prompts(user_id,created);
UPDATE shoots SET cfg=json_set(cfg,'$.use',json('{"scene":true,"light":true,"camera":true,"acting":true,"style":true,"look":true,"guide":true}'));
UPDATE shoots SET cfg=json_set(cfg,'$.use.guide',json('false')) WHERE json_extract(cfg,'$.engine.guide') IS NOT 1;`, `
CREATE TABLE backdrops(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,name TEXT NOT NULL,text TEXT NOT NULL DEFAULT '',cfg TEXT NOT NULL DEFAULT '{}',asset TEXT REFERENCES assets(id) ON DELETE SET NULL,source TEXT NOT NULL,status TEXT NOT NULL,error TEXT,created INTEGER NOT NULL);
CREATE INDEX i_bd ON backdrops(user_id,created);
ALTER TABLE prompts ADD COLUMN kind TEXT NOT NULL DEFAULT 'foto';
ALTER TABLE users ADD COLUMN folder TEXT NOT NULL DEFAULT '';`];
const ver = (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
// Antes de cambiar una base con datos se guarda una copia entera en data/copias. Se conservan las tres últimas.
if (ver > 0 && ver < MIGRATIONS.length && !process.env.DB_FILE) {
  const d = join(config.dataDir, 'copias'); mkdirSync(d, { recursive: true, mode: 0o700 });
  db.prepare('VACUUM INTO ?').run(join(d, `beamodel-v${ver}-${Date.now()}.db`));
  const old = readdirSync(d).filter((x) => /^beamodel-v\d+-\d+\.db$/.test(x)).sort((a, b) => Number(/-(\d+)\.db$/.exec(b)![1]) - Number(/-(\d+)\.db$/.exec(a)![1])); old.slice(3).forEach((x) => rmSync(join(d, x), { force: true }));
}
for (let i = ver; i < MIGRATIONS.length; i++) { db.exec('BEGIN'); db.exec(MIGRATIONS[i]!); db.exec(`PRAGMA user_version=${i + 1}`); db.exec('COMMIT'); }

/** Consultas siempre parametrizadas. */
export type Row = Record<string, any>;
const st = new Map<string, ReturnType<typeof db.prepare>>(), prep = (q: string) => { let s = st.get(q); if (!s) st.set(q, (s = db.prepare(q))); return s; };
export const all = (q: string, ...p: SQLInputValue[]) => prep(q).all(...p) as Row[];
export const one = (q: string, ...p: SQLInputValue[]) => prep(q).get(...p) as Row | undefined;
export const run = (q: string, ...p: SQLInputValue[]) => prep(q).run(...p);
export const newId = () => randomBytes(12).toString('base64url');
export const tx = <T>(f: () => T): T => { db.exec('BEGIN IMMEDIATE'); try { const r = f(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };
export const activity = (user: string | null, kind: string, detail: string, ip = '') => { run('INSERT INTO activity(user_id,kind,detail,ip,at) VALUES(?,?,?,?,?)', user, kind, detail.slice(0, 300), ip, Date.now()); run('DELETE FROM activity WHERE at<?', Date.now() - 180 * 864e5); };
