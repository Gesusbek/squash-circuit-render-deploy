import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';

const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const validId=id=>typeof id==='string' && /^[A-Za-z0-9_-]{1,32}$/.test(id);
const validPath=path=>path==='tournament.sqlite' || path==='catalog.sqlite' ||
  /^tournaments\/[A-Za-z0-9_-]{1,32}\.sqlite$/.test(path) && path!=='tournaments/main.sqlite';

// The seed is a private export. Never commit it or put it in a Docker image.
export function packSeed(backupDirectory, output) {
  const manifest=JSON.parse(readFileSync(join(backupDirectory,'complete.json'),'utf8'));
  if (!Array.isArray(manifest.tournaments) || !manifest.tournaments.includes('main') ||
      manifest.tournaments.some(id=>!validId(id))) throw new Error('Некорректная копия турниров.');
  const paths=['tournament.sqlite','catalog.sqlite',...manifest.tournaments
    .filter(id=>id!=='main').map(id=>'tournaments/'+id+'.sqlite')];
  const files=paths.map(path=>{
    const bytes=readFileSync(join(backupDirectory,path));
    return {path,sha256:hash(bytes),data:bytes.toString('base64')};
  });
  const encoded=gzipSync(JSON.stringify({version:1,files})).toString('base64');
  writeFileSync(output,encoded,{flag:'wx',mode:0o600});
}

function isEmpty(directory, dbPath) {
  const catalog=join(directory,'catalog.sqlite'), other=join(directory,'tournaments');
  if (existsSync(other) && readdirSync(other).length) return false;
  if (existsSync(catalog)) {
    const db=new DatabaseSync(catalog,{readOnly:true});
    try {
      const rows=db.prepare('SELECT id,title FROM tournaments').all();
      if (rows.length!==1 || rows[0].id!=='main' || rows[0].title!=='Сквош · Турнир на 16 игроков') return false;
    } finally { db.close(); }
  }
  if (existsSync(dbPath)) {
    const db=new DatabaseSync(dbPath,{readOnly:true});
    try {
      for (const table of ['users','players','matches','bets','ledger'])
        if (db.prepare('SELECT 1 FROM '+table+' LIMIT 1').get()) return false;
      if (db.prepare("SELECT value FROM settings WHERE key='title'").get()?.value!=='Сквош · Турнир на 16 игроков') return false;
    } finally { db.close(); }
  }
  return true;
}

export function importRenderSeed(dbPath, seedPath) {
  if (!existsSync(seedPath)) return false;
  const directory=dirname(dbPath), marker=join(directory,'.render-seed-imported');
  if (existsSync(marker)) return false;
  mkdirSync(directory,{recursive:true});
  const encoded=readFileSync(seedPath,'utf8').trim();
  if (encoded.length>90_000_000) throw new Error('Слишком большой файл импорта.');
  const payload=JSON.parse(gunzipSync(Buffer.from(encoded,'base64'),{maxOutputLength:128*1024*1024}).toString('utf8'));
  if (payload.version!==1 || !Array.isArray(payload.files)) throw new Error('Неверный формат импорта.');
  const paths=payload.files.map(f=>f.path);
  if (paths.some(p=>typeof p!=='string' || !validPath(p)) || new Set(paths).size!==paths.length ||
      !paths.includes('tournament.sqlite') || !paths.includes('catalog.sqlite'))
    throw new Error('Некорректные пути в файле импорта.');
  if (!isEmpty(directory,dbPath)) throw new Error('Импорт остановлен. В базе уже есть данные.');
  const stage=mkdtempSync(join(directory,'.seed-stage-'));
  try {
    for (const file of payload.files) {
      const bytes=Buffer.from(file.data,'base64');
      if (hash(bytes)!==file.sha256) throw new Error('Контрольная сумма не совпадает.');
      const path=join(stage,file.path);
      mkdirSync(dirname(path),{recursive:true});
      writeFileSync(path,bytes,{flag:'wx',mode:0o600});
      const db=new DatabaseSync(path);
      try {
        if (db.prepare('PRAGMA quick_check').get()?.quick_check!=='ok') throw new Error('Повреждённая база.');
        db.exec('PRAGMA journal_mode=DELETE');
        if (file.path==='catalog.sqlite') db.exec('DELETE FROM admin_sessions');
        else db.exec('DELETE FROM sessions');
      } finally { db.close(); }
    }
    const catalog=new DatabaseSync(join(stage,'catalog.sqlite'),{readOnly:true});
    let ids;
    try { ids=catalog.prepare('SELECT id FROM tournaments').all().map(row=>row.id); }
    finally { catalog.close(); }
    if (!ids.includes('main') || ids.some(id=>!validId(id)) ||
        ids.filter(id=>id!=='main').some(id=>!paths.includes('tournaments/'+id+'.sqlite')) ||
        paths.length!==ids.length+1) throw new Error('Неполный набор баз турниров.');

    // Keep the previous empty installation available for recovery.
    const existing=[dbPath,dbPath+'-wal',dbPath+'-shm',join(directory,'catalog.sqlite'),
      join(directory,'catalog.sqlite-wal'),join(directory,'catalog.sqlite-shm'),join(directory,'tournaments')]
      .filter(path=>existsSync(path));
    if (existing.length) {
      const recovery=join(directory,'pre-import-'+Date.now()+'-'+randomBytes(3).toString('hex'));
      mkdirSync(recovery);
      for (const path of existing) renameSync(path,join(recovery,basename(path)));
    }
    renameSync(join(stage,'tournament.sqlite'),dbPath);
    renameSync(join(stage,'catalog.sqlite'),join(directory,'catalog.sqlite'));
    if (existsSync(join(stage,'tournaments'))) renameSync(join(stage,'tournaments'),join(directory,'tournaments'));
    writeFileSync(marker,'Импорт завершён.\n',{flag:'wx',mode:0o600});
    return true;
  } finally { rmSync(stage,{recursive:true,force:true}); }
}
