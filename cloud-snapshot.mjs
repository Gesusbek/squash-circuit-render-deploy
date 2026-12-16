import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';

const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const validId=id=>typeof id==='string' && /^[A-Za-z0-9_-]{1,32}$/.test(id);
const validPath=p=>p==='tournament.sqlite' || p==='catalog.sqlite' ||
  /^tournaments\/[A-Za-z0-9_-]{1,32}\.sqlite$/.test(p) && p!=='tournaments/main.sqlite';

function catalogIds(path) {
  const db=new DatabaseSync(path,{readOnly:true});
  try { return db.prepare('SELECT id FROM tournaments ORDER BY id').all().map(row=>row.id); }
  finally { db.close(); }
}
function pathsFor(ids) {
  if (!ids.includes('main') || ids.some(id=>!validId(id)) || new Set(ids).size!==ids.length)
    throw new Error('Некорректный каталог.');
  return ['tournament.sqlite','catalog.sqlite',...ids.filter(id=>id!=='main').map(id=>'tournaments/'+id+'.sqlite')];
}

// VACUUM INTO includes committed WAL data. Raw copies of live SQLite files do not.
export function snapshotCloud(dbPath) {
  const directory=dirname(dbPath), stage=mkdtempSync(join(tmpdir(),'squash-snapshot-'));
  try {
    const ids=catalogIds(join(directory,'catalog.sqlite')), files=[];
    for (const path of pathsFor(ids)) {
      const source=path==='tournament.sqlite' ? dbPath : join(directory,path);
      const target=join(stage,'copy.sqlite');
      const db=new DatabaseSync(source);
      try { db.prepare('VACUUM INTO ?').run(target); }
      finally { db.close(); }
      const bytes=readFileSync(target);
      files.push({path,sha256:digest(bytes),data:bytes.toString('base64')});
      rmSync(target);
    }
    const json=JSON.stringify({version:1,files});
    if (Buffer.byteLength(json)>128*1024*1024) throw new Error('Снимок превысил допустимый размер.');
    return gzipSync(json,{level:3});
  } finally { rmSync(stage,{recursive:true,force:true}); }
}

// The destination must be a newly created, empty process-local directory.
export function restoreCloud(payload, dbPath) {
  const directory=dirname(dbPath);
  const data=JSON.parse(gunzipSync(payload,{maxOutputLength:128*1024*1024}).toString('utf8'));
  if (data.version!==1 || !Array.isArray(data.files)) throw new Error('Неизвестный формат снимка.');
  const paths=data.files.map(f=>f.path);
  if (paths.some(p=>typeof p!=='string' || !validPath(p)) || new Set(paths).size!==paths.length ||
      !paths.includes('tournament.sqlite') || !paths.includes('catalog.sqlite'))
    throw new Error('Некорректные пути снимка.');
  for (const file of data.files) {
    const bytes=Buffer.from(file.data,'base64');
    if (digest(bytes)!==file.sha256) throw new Error('Контрольная сумма снимка не совпадает.');
    const path=file.path==='tournament.sqlite' ? dbPath : join(directory,file.path);
    mkdirSync(dirname(path),{recursive:true});
    writeFileSync(path,bytes,{flag:'wx',mode:0o600});
    const db=new DatabaseSync(path,{readOnly:true});
    try { if (db.prepare('PRAGMA quick_check').get()?.quick_check!=='ok') throw new Error('Повреждённая база.'); }
    finally { db.close(); }
  }
  const expected=pathsFor(catalogIds(join(directory,'catalog.sqlite')));
  if (expected.length!==paths.length || expected.some(path=>!paths.includes(path))) throw new Error('Неполный снимок.');
}
