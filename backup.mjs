import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';

const root=dirname(fileURLToPath(import.meta.url));
const source=resolve(process.env.DB_PATH || join(root,'data','tournament.sqlite'));
if (!existsSync(source)) throw new Error('База не найдена: '+source);
const directory=dirname(source), catalogPath=join(directory,'catalog.sqlite');
const stamp=new Date().toISOString().replace(/[:.]/g,'-');
const target=join(directory,'backup-'+stamp+'-'+randomBytes(3).toString('hex'));
mkdirSync(target);

function snapshot(from,to) {
  if (!existsSync(from)) throw new Error('База не найдена: '+from);
  const db=new DatabaseSync(from);
  try { db.prepare('VACUUM INTO ?').run(to); }
  finally { db.close(); }
}

snapshot(source,join(target,'tournament.sqlite'));
const ids=[];
if (existsSync(catalogPath)) {
  snapshot(catalogPath,join(target,'catalog.sqlite'));
  const catalog=new DatabaseSync(join(target,'catalog.sqlite'),{readOnly:true});
  try {
    for (const {id} of catalog.prepare('SELECT id FROM tournaments').all()) {
      if (!/^[A-Za-z0-9_-]{1,32}$/.test(id)) throw new Error('Некорректный ID турнира.');
      if (id!=='main') ids.push(id);
    }
  } finally { catalog.close(); }
  if (ids.length) mkdirSync(join(target,'tournaments'));
  for (const id of ids)
    snapshot(join(directory,'tournaments',id+'.sqlite'),join(target,'tournaments',id+'.sqlite'));
}
writeFileSync(join(target,'complete.json'),JSON.stringify({createdAt:new Date().toISOString(),tournaments:['main',...ids]},null,2));
console.log('Резервная копия: '+target);
