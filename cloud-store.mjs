import pg from 'pg';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { restoreCloud, snapshotCloud } from './cloud-snapshot.mjs';

const hash=bytes=>createHash('sha256').update(bytes).digest('hex');

export async function connectCloud(url) {
  const parsed=new URL(url);
  if (!['postgres:','postgresql:'].includes(parsed.protocol)) throw new Error('Неверный DATABASE_URL.');
  // Supabase uses its own public CA. Keep certificate and hostname verification enabled.
  const supabase=parsed.hostname.endsWith('.pooler.supabase.com') || parsed.hostname.endsWith('.supabase.co');
  for (const key of ['sslmode','sslrootcert','sslcert','sslkey','uselibpqcompat']) parsed.searchParams.delete(key);
  const ssl=supabase
    ? {ca:readFileSync(new URL('./certs/supabase-prod-ca-2021.crt',import.meta.url)),rejectUnauthorized:true}
    : {rejectUnauthorized:true};
  const pool=new pg.Pool({connectionString:parsed.toString(),ssl,max:2,connectionTimeoutMillis:15000,idleTimeoutMillis:10000});
  try {
    await pool.query(`CREATE SCHEMA IF NOT EXISTS squash_private;
      REVOKE ALL ON SCHEMA squash_private FROM PUBLIC;
      CREATE TABLE IF NOT EXISTS squash_private.squash_snapshot (
      singleton smallint PRIMARY KEY CHECK (singleton=1),
      revision bigint NOT NULL, payload bytea NOT NULL, sha256 text NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now()
      );
      ALTER TABLE squash_private.squash_snapshot ENABLE ROW LEVEL SECURITY;
      REVOKE ALL ON TABLE squash_private.squash_snapshot FROM PUBLIC;`);
    const {rows}=await pool.query('SELECT revision,payload,sha256 FROM squash_private.squash_snapshot WHERE singleton=1');
    let revision=rows[0]?.revision ?? null;
    if (rows[0] && hash(rows[0].payload)!==rows[0].sha256) throw new Error('Повреждённый облачный снимок.');
    return {
      hasData:!!rows[0],
      restore:dbPath=>{ if (rows[0]) restoreCloud(rows[0].payload,dbPath); },
      async save(dbPath) {
        const payload=snapshotCloud(dbPath), sha256=hash(payload);
        const result=revision===null
          ? await pool.query('INSERT INTO squash_private.squash_snapshot(singleton,revision,payload,sha256) VALUES(1,1,$1,$2) ON CONFLICT DO NOTHING RETURNING revision',[payload,sha256])
          : await pool.query('UPDATE squash_private.squash_snapshot SET revision=revision+1,payload=$1,sha256=$2,updated_at=now() WHERE singleton=1 AND revision=$3 RETURNING revision',[payload,sha256,revision]);
        if (result.rowCount!==1) throw new Error('Версия облачной базы изменилась.');
        revision=result.rows[0].revision;
      },
      close:()=>pool.end()
    };
  } catch (error) { await pool.end(); throw error; }
}
