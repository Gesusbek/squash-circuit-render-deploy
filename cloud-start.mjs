import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connectCloud } from './cloud-store.mjs';
import { importRenderSeed } from './render-seed.mjs';
import { createApp } from './server.mjs';

if (!process.env.DATABASE_URL)
  throw new Error('Для облачного запуска задайте DATABASE_URL.');
const directory=mkdtempSync(join(tmpdir(),'squash-cloud-'));
const dbPath=join(directory,'tournament.sqlite');
let cloud, app;
try {
  cloud=await connectCloud(process.env.DATABASE_URL);
  if (cloud.hasData) cloud.restore(dbPath);
  else {
    const imported=importRenderSeed(dbPath,process.env.RENDER_SEED_PATH || '/etc/secrets/tournament-seed.txt');
    if (!imported && !process.env.ADMIN_PASSWORD)
      throw new Error('Для пустой базы задайте ADMIN_PASSWORD или предварительно импортируйте турнир.');
  }
  app=createApp({
    dbPath,adminPassword:process.env.ADMIN_PASSWORD,secureCookies:true,
    publicOrigin:process.env.PUBLIC_ORIGIN || process.env.RENDER_EXTERNAL_URL || '',
    persist:()=>cloud.save(dbPath),
    onPersistenceError:()=>setTimeout(()=>process.exit(1),200)
  });
  await cloud.save(dbPath);
  const port=Number(process.env.PORT || 10000);
  app.server.listen(port,'0.0.0.0',()=>console.log('Squash Circuit listening on '+port));
  for (const signal of ['SIGINT','SIGTERM']) process.on(signal,async()=>{
    await app.close(); await cloud.close();
    rmSync(directory,{recursive:true,force:true}); process.exit(0);
  });
} catch (error) {
  if (app) await app.close();
  if (cloud) await cloud.close();
  rmSync(directory,{recursive:true,force:true});
  console.error('Не удалось запустить облачный сервис.',error.code || error.message);
  process.exitCode=1;
}
