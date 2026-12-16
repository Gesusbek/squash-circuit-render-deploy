import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { AppError, cleanName, createStore, randomToken } from './store.mjs';

const digest=value=>createHash('sha256').update(value).digest('hex');
function validTitle(value) {
  if (typeof value !== 'string') throw new AppError('Введите название турнира.');
  const title=cleanName(value);
  if (title.length<3 || title.length>80) throw new AppError('Название должно содержать от 3 до 80 символов.');
  return title;
}

export function createPlatform(dbPath) {
  const memory=dbPath===':memory:', directory=memory ? null : dirname(dbPath);
  if (directory) {
    mkdirSync(directory,{recursive:true});
    mkdirSync(join(directory,'tournaments'),{recursive:true});
  }
  const catalog=new DatabaseSync(memory ? ':memory:' : join(directory,'catalog.sqlite'));
  catalog.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS admin_sessions(token_hash TEXT PRIMARY KEY,expires_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS tournaments(
      id TEXT PRIMARY KEY,title TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
  const get=(sql,...args)=>catalog.prepare(sql).get(...args);
  const all=(sql,...args)=>catalog.prepare(sql).all(...args);
  const run=(sql,...args)=>catalog.prepare(sql).run(...args);
  const setting=key=>get('SELECT value FROM settings WHERE key=?',key)?.value || '';
  const setSetting=(key,value)=>run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',key,value);
  const stores=new Map();
  const main=createStore(dbPath);
  stores.set('main',main);
  if (!get('SELECT 1 FROM tournaments WHERE id=?','main'))
    run('INSERT INTO tournaments(id,title) VALUES(?,?)','main',main.setting('title'));
  if (!setting('admin_hash') && main.setting('admin_hash')) setSetting('admin_hash',main.setting('admin_hash'));
  // Existing organizer sessions remain valid after moving them to the catalog.
  for (const s of main.db.prepare("SELECT token_hash,expires_at FROM sessions WHERE role='admin'").all())
    run('INSERT OR IGNORE INTO admin_sessions(token_hash,expires_at) VALUES(?,?)',s.token_hash,s.expires_at);
  main.db.prepare("DELETE FROM sessions WHERE role='admin'").run();

  function info(id) {
    if (typeof id!=='string' || !/^[A-Za-z0-9_-]{1,32}$/.test(id)) throw new AppError('Турнир не найден.',404);
    const row=get('SELECT id,title,created_at AS createdAt FROM tournaments WHERE id=?',id);
    if (!row) throw new AppError('Турнир не найден.',404);
    return row;
  }
  function tournament(id) {
    const meta=info(id);
    if (!stores.has(id)) stores.set(id,createStore(memory ? ':memory:' : join(directory,'tournaments',id+'.sqlite')));
    const store=stores.get(id);
    if (store.setting('title')!==meta.title) store.setSetting('title',meta.title);
    return { ...meta,store };
  }
  function create(title) {
    title=validTitle(title);
    let id;
    do { id=randomToken().slice(0,12); } while (get('SELECT 1 FROM tournaments WHERE id=?',id));
    const store=createStore(memory ? ':memory:' : join(directory,'tournaments',id+'.sqlite'));
    try {
      store.setSetting('title',title);
      run('INSERT INTO tournaments(id,title) VALUES(?,?)',id,title);
      stores.set(id,store);
      return info(id);
    } catch (error) { store.close(); throw error; }
  }
  function rename(id,title) {
    title=validTitle(title);
    const t=tournament(id);
    t.store.setSetting('title',title);
    run('UPDATE tournaments SET title=? WHERE id=?',title,id);
    return info(id);
  }
  function adminSession(token) {
    if (!token || token.length>100) return null;
    return get('SELECT * FROM admin_sessions WHERE token_hash=? AND expires_at>?',digest(token),Date.now()) || null;
  }
  function createAdminSession() {
    const token=randomToken();
    run('DELETE FROM admin_sessions WHERE expires_at<=?',Date.now());
    run('INSERT INTO admin_sessions(token_hash,expires_at) VALUES(?,?)',digest(token),Date.now()+7*86400000);
    return token;
  }
  function logoutAdmin(token) { if (token) run('DELETE FROM admin_sessions WHERE token_hash=?',digest(token)); }
  function resetAdminSessions() { run('DELETE FROM admin_sessions'); }
  return {
    catalog,setting,setSetting,info,tournament,create,rename,adminSession,createAdminSession,logoutAdmin,resetAdminSessions,
    list:()=>all('SELECT id,title,created_at AS createdAt FROM tournaments ORDER BY created_at DESC,id'),
    close:()=>{ for (const store of stores.values()) store.close(); catalog.close(); }
  };
}
