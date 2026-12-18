import { mkdirSync, statSync, chownSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startRenderKeepalive } from './render-keepalive.mjs';

const dbPath=process.env.DB_PATH || '/app/data/tournament.sqlite';
const directory=dirname(dbPath);
if (process.getuid?.()===0) {
  mkdirSync(directory,{recursive:true});
  if (statSync(directory).uid!==1000 || statSync(directory).gid!==1000) chownSync(directory,1000,1000);
  process.setgroups([]);
  process.setgid(1000);
  process.setuid(1000);
}
if (process.env.DATABASE_URL) {
  await import('./cloud-start.mjs');
} else {
const { importRenderSeed }=await import('./render-seed.mjs');
if (importRenderSeed(dbPath,process.env.RENDER_SEED_PATH || '/etc/secrets/tournament-seed.txt'))
  console.log('Данные турниров импортированы.');
process.argv[1]=fileURLToPath(new URL('./server.mjs',import.meta.url));
await import(join(dirname(fileURLToPath(import.meta.url)),'server.mjs'));
}
startRenderKeepalive();
