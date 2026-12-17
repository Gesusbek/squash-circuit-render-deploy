import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { balanceSubgroups } from './public/balance.js';
import { courtIssues, validCourtSettings } from './public/courts.js';

export class AppError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export const nameKey = (name) => String(name).normalize('NFKC').trim()
  .replace(/\s+/gu, ' ').toLocaleLowerCase('ru').replace(/ё/gu, 'е');
export const cleanName = (name) => String(name ?? '').normalize('NFKC').trim().replace(/\s+/gu, ' ');
const digest = (value) => createHash('sha256').update(value).digest('hex');
export const randomToken = () => randomBytes(24).toString('base64url');
export function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  return salt + ':' + scryptSync(password, salt, 64).toString('hex');
}
export function verifyPassword(password, hash) {
  try {
    const [salt, hex] = hash.split(':');
    const expected = Buffer.from(hex, 'hex');
    const actual = scryptSync(password, salt, 64);
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  } catch { return false; }
}
export function oddsFor(a, b) {
  const rating = p => p.rating == null || p.rating < 0 ? 2 : p.rating;
  const probability = Math.max(0.05, Math.min(0.95, 1 / (1 + 10 ** ((rating(b) - rating(a)) / 3))));
  return [Math.round(100 / probability), Math.round(100 / (1 - probability))];
}
function legacyOdds(a, b) {
  const probability = Math.max(0.1, Math.min(0.9, 1 / (1 + 10 ** ((b-a)/400))));
  return [Math.round(100/probability), Math.round(100/(1-probability))];
}
export function validName(value) {
  const name = cleanName(value);
  if (name.length < 3 || name.length > 100 || !/^[\p{L}\p{M}][\p{L}\p{M}\s.'’\-]*$/u.test(name))
    throw new AppError('Укажите ФИО буквами, от 3 до 100 символов.');
  return name;
}
function integer(value, min, max, message) {
  if (!Number.isSafeInteger(value) || value < min || value > max) throw new AppError(message);
  return value;
}
function ratingValue(value, nullable = false) {
  if (nullable && value == null) return -1;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 5 ||
      Math.abs(value*100-Math.round(value*100)) > 1e-8)
    throw new AppError('Рейтинг должен быть числом от 0 до 5, максимум с двумя знаками после запятой.');
  return Math.round(value*100)/100;
}

export function createStore(filename) {
  const db = new DatabaseSync(filename);
  db.exec(`
    PRAGMA foreign_keys=ON;
    PRAGMA journal_mode=WAL;
    PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, name_key TEXT NOT NULL UNIQUE,
      code_hash TEXT NOT NULL, balance INTEGER NOT NULL DEFAULT 1000 CHECK(balance >= 0),
      debt INTEGER NOT NULL DEFAULT 0 CHECK(debt >= 0),
      verified_player_key TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY, user_id INTEGER REFERENCES users(id), role TEXT NOT NULL,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS players (
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, name_key TEXT NOT NULL UNIQUE,
      rating INTEGER NOT NULL, pool TEXT NOT NULL DEFAULT '', legacy_rating REAL,
      seed_rating REAL, rated_matches INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS matches (
      id INTEGER PRIMARY KEY AUTOINCREMENT, num INTEGER NOT NULL UNIQUE,
      stage TEXT NOT NULL, group_code TEXT, round_no INTEGER NOT NULL, slot INTEGER NOT NULL,
      source_a TEXT NOT NULL, source_b TEXT NOT NULL,
      a_id INTEGER REFERENCES players(id), b_id INTEGER REFERENCES players(id),
      status TEXT NOT NULL DEFAULT 'waiting', winner_id INTEGER REFERENCES players(id),
      score_a INTEGER, score_b INTEGER, game_scores TEXT, odds_a_bp INTEGER, odds_b_bp INTEGER,
      rating_delta_a REAL, rating_delta_b REAL,
      started_at TEXT, finished_at TEXT, betting_closed_at TEXT
    );
    CREATE TABLE IF NOT EXISTS match_reports (
      match_id INTEGER NOT NULL REFERENCES matches(id), user_id INTEGER NOT NULL REFERENCES users(id),
      game_scores TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY(match_id,user_id)
    );
    CREATE TABLE IF NOT EXISTS court_assignments (
      match_id INTEGER PRIMARY KEY REFERENCES matches(id) ON DELETE CASCADE,
      court INTEGER NOT NULL, slot INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS rating_changes (
      id INTEGER PRIMARY KEY AUTOINCREMENT, match_id INTEGER NOT NULL REFERENCES matches(id),
      player_id INTEGER NOT NULL REFERENCES players(id), before_rating REAL NOT NULL, after_rating REAL NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE(match_id,player_id)
    );
    CREATE TABLE IF NOT EXISTS bets (
      id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id),
      match_id INTEGER NOT NULL REFERENCES matches(id), player_id INTEGER NOT NULL REFERENCES players(id),
      stake INTEGER NOT NULL CHECK(stake >= 50), odds_bp INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending', payout INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE(user_id, match_id)
    );
    CREATE TABLE IF NOT EXISTS ledger (
      id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id),
      amount INTEGER NOT NULL, kind TEXT NOT NULL, reference_id INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS refunded_bets (
      bet_id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
      match_id INTEGER NOT NULL, match_num INTEGER NOT NULL, pick_name TEXT NOT NULL,
      stake INTEGER NOT NULL, odds_bp INTEGER NOT NULL,
      refunded_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS match_corrections (
      id INTEGER PRIMARY KEY AUTOINCREMENT, match_id INTEGER NOT NULL REFERENCES matches(id),
      previous_result TEXT NOT NULL, new_result TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS player_substitutions (
      id INTEGER PRIMARY KEY AUTOINCREMENT, player_id INTEGER NOT NULL REFERENCES players(id),
      previous_name TEXT NOT NULL, new_name TEXT NOT NULL, previous_rating REAL, new_rating REAL,
      refunded_bets INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS bets_match ON bets(match_id);
    CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);
  `);
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  const setting = (key, fallback = '') => get('SELECT value FROM settings WHERE key=?', key)?.value ?? fallback;
  const setSetting = (key, value) => run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', key, String(value));
  if (!all('PRAGMA table_info(players)').some(column => column.name === 'pool'))
    db.exec("ALTER TABLE players ADD COLUMN pool TEXT NOT NULL DEFAULT ''");
  if (!all('PRAGMA table_info(players)').some(column => column.name === 'legacy_rating'))
    db.exec('ALTER TABLE players ADD COLUMN legacy_rating REAL');
  for (const [table, column, type] of [
    ['players','seed_rating','REAL'], ['players','rated_matches','INTEGER NOT NULL DEFAULT 0'],
    ['users','verified_player_key','TEXT'], ['users','debt','INTEGER NOT NULL DEFAULT 0 CHECK(debt >= 0)'],
    ['matches','rating_delta_a','REAL'], ['matches','rating_delta_b','REAL'],
    ['matches','betting_closed_at','TEXT']
  ]) if (!all('PRAGMA table_info('+table+')').some(c => c.name === column))
    db.exec('ALTER TABLE '+table+' ADD COLUMN '+column+' '+type);
  if (!all('PRAGMA table_info(matches)').some(column => column.name === 'game_scores'))
    db.exec('ALTER TABLE matches ADD COLUMN game_scores TEXT');
  for (const column of ['odds_a_bp','odds_b_bp'])
    if (!all('PRAGMA table_info(matches)').some(c => c.name === column))
      db.exec('ALTER TABLE matches ADD COLUMN '+column+' INTEGER');
  if (!setting('rating_scale')) {
    db.exec('BEGIN IMMEDIATE');
    try {
      // Preserve the odds of existing bets and started/finished matches.
      for (const m of all(`SELECT m.id, a.rating AS ra, b.rating AS rb FROM matches m
        JOIN players a ON a.id=m.a_id JOIN players b ON b.id=m.b_id
        WHERE m.status IN ('started','finished') OR EXISTS (SELECT 1 FROM bets WHERE match_id=m.id)`)) {
        const [a,b]=legacyOdds(m.ra,m.rb);
        run('UPDATE matches SET odds_a_bp=?, odds_b_bp=? WHERE id=?',a,b,m.id);
      }
      run('UPDATE players SET legacy_rating=rating, rating=round(max(0,min(5,(rating-999)*5.0/11001)),2)');
      setSetting('rating_scale','0-5');
      db.exec('COMMIT');
    } catch (error) { db.exec('ROLLBACK'); throw error; }
  }
  if (!setting('unrated_rating')) setSetting('unrated_rating','2');
  if (!setting('dynamic_rating')) setSetting('dynamic_rating','1');
  if (!setting('rating_k')) setSetting('rating_k','0.3');
  if (get('SELECT 1 FROM matches LIMIT 1')) {
    run(`UPDATE players SET seed_rating=CASE WHEN rating < 0 THEN ? ELSE rating END
      WHERE seed_rating IS NULL`,Number(setting('unrated_rating')));
  }
  const defaultDivision = () => ({ mode:'split_placement', thirdPlace:true, consolation:true });
  const oldMode = format => format === 'olympic' ? 'olympic' : 'split_placement';
  const existingFormat = setting('format');
  // Keep old, already generated tournaments intact, including their bets and results.
  if (!existingFormat || (['round_robin','olympic'].includes(existingFormat) &&
      !get('SELECT 1 FROM matches LIMIT 1'))) {
    setSetting('format', 'divisions');
    const mode = oldMode(existingFormat);
    setSetting('divisions', JSON.stringify({ A:{...defaultDivision(),mode}, B:{...defaultDivision(),mode} }));
  }
  if (!setting('divisions')) setSetting('divisions', JSON.stringify({ A:defaultDivision(), B:defaultDivision() }));
  if (!setting('distribution')) setSetting('distribution', 'division_manual');
  if (!setting('title') || (setting('title') === 'Турнир на 16 участников' && !get('SELECT 1 FROM matches LIMIT 1')))
    setSetting('title', 'Сквош · Турнир на 16 игроков');
  const transaction = (fn) => {
    db.exec('BEGIN IMMEDIATE');
    try { const result = fn(); db.exec('COMMIT'); return result; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  };
  function creditPoints(userId, amount, kind, referenceId) {
    const user=get('SELECT balance,debt FROM users WHERE id=?',userId);
    if (!user || !Number.isSafeInteger(amount)) throw new AppError('Некорректное начисление.');
    const net=user.balance-user.debt+amount;
    if (!Number.isSafeInteger(net)) throw new AppError('Превышен допустимый баланс.');
    run('UPDATE users SET balance=?, debt=? WHERE id=?',Math.max(0,net),Math.max(0,-net),userId);
    run('INSERT INTO ledger(user_id,amount,kind,reference_id) VALUES(?,?,?,?)',userId,amount,kind,referenceId);
  }
  const unratedRating = () => Number(setting('unrated_rating','2'));
  const effective = p => p.rating == null || p.rating < 0 ? unratedRating() : p.rating;
  const seedRating = p => p.seed_rating ?? effective(p);
  const comparePlayers = (a,b) => seedRating(b)-seedRating(a) ||
    (b.legacy_rating ?? -1)-(a.legacy_rating ?? -1) || a.id-b.id;
  const players = () => all('SELECT * FROM players ORDER BY CASE WHEN rating < 0 THEN ? ELSE rating END DESC, legacy_rating DESC, id ASC',unratedRating());
  const matchOdds = (m,a,b) => m.odds_a_bp != null && m.odds_b_bp != null ? [m.odds_a_bp,m.odds_b_bp] :
    oddsFor({rating:effective(a)},{rating:effective(b)});
  const matches = () => all('SELECT * FROM matches ORDER BY num');
  const locked = () => !!get("SELECT 1 FROM player_substitutions LIMIT 1") || !!get("SELECT 1 FROM bets LIMIT 1") ||
    !!get("SELECT 1 FROM matches WHERE status IN ('started','finished') OR betting_closed_at IS NOT NULL LIMIT 1");
  const generated = () => !!get('SELECT 1 FROM matches LIMIT 1');
  const requireEditable = () => {
    if (locked()) throw new AppError('Сетка зафиксирована ставками, закрытием приёма или началом матчей.', 409);
  };
  const divisionSettings = () => JSON.parse(setting('divisions'));
  const poolCodes = ['A1','A2','B1','B2'];
  function assignedRoster(roster) {
    if (setting('distribution') === 'manual') return roster.map(p => ({...p, pool:p.pool}));
    if (setting('distribution') === 'division_manual') {
      const groups = new Map();
      for (const division of ['A','B']) {
        const members = roster.filter(p => p.pool?.[0] === division);
        const subgroups = balanceSubgroups(members.map(p => ({id:p.id, rating:effective(p)})));
        for (const p of members) groups.set(p.id, division+subgroups.get(p.id));
      }
      return roster.map(p => ({...p, pool:groups.get(p.id) || ''}));
    }
    const codes = ['A1','A2','A2','A1','A1','A2','A2','A1',
      'B1','B2','B2','B1','B1','B2','B2','B1'];
    return roster.map((p,i) => ({...p, pool:codes[i] ?? ''}));
  }
  function validatePools(roster) {
    if (setting('distribution') === 'division_manual' &&
        ['A','B'].some(division => roster.filter(p => p.pool[0] === division).length !== 8))
      throw new AppError('В группах A и B должно быть по 8 игроков.');
    if (poolCodes.some(code => roster.filter(p => p.pool === code).length !== 4))
      throw new AppError('В каждой подгруппе A1, A2, B1 и B2 должно быть по 4 игрока.');
  }
  // Enable division selection without changing existing match schedules.
  if (!setting('division_balance_v1')) {
    if (setting('format') === 'divisions' && setting('distribution') !== 'division_manual' && !locked()) {
      if (!generated()) {
        const roster = assignedRoster(players());
        for (const [i,p] of roster.entries())
          run('UPDATE players SET pool=? WHERE id=?', ['A','B'].includes(p.pool?.[0]) ? p.pool[0] : i<8 ? 'A' : 'B', p.id);
      }
      setSetting('distribution','division_manual');
    }
    setSetting('division_balance_v1','1');
  }
  if (generated() && setting('format')==='divisions') {
    for (const p of assignedRoster(players()))
      if (!p.pool) continue;
      else run("UPDATE players SET pool=? WHERE id=? AND pool=''",p.pool,p.id);
  }

  function groupStandings(code, rows = matches(), roster = players()) {
    const divisionLeague = ['A','B'].includes(code);
    const games = rows.filter(m => m.stage === (divisionLeague ? 'division_league' : 'league') && m.group_code === code);
    const ids = [...new Set(games.flatMap(m => [m.a_id, m.b_id]).filter(Boolean))];
    const byId = new Map(roster.map(p => [p.id, p]));
    const table = ids.map(id => {
      const played = games.filter(m => m.status === 'finished' && (m.a_id === id || m.b_id === id));
      const wins = played.filter(m => m.winner_id === id).length;
      let gamesFor = 0, gamesAgainst = 0;
      for (const m of played) {
        if (![[2,0],[2,1],[0,2],[1,2]].some(([a,b]) => a===m.score_a && b===m.score_b)) continue;
        gamesFor += m.a_id===id ? m.score_a : m.score_b;
        gamesAgainst += m.a_id===id ? m.score_b : m.score_a;
      }
      return { player: byId.get(id), wins, losses: played.length - wins, played: played.length,
        gamesFor, gamesAgainst, gamesDiff:gamesFor-gamesAgainst };
    }).filter(row => row.player);
    const buckets = new Map();
    for (const row of table) {
      if (!buckets.has(row.wins)) buckets.set(row.wins, []);
      buckets.get(row.wins).push(row);
    }
    const resolveTie = bucket => {
      if (bucket.length === 2) {
        const [a,b] = bucket;
        const direct = games.find(m => m.status === 'finished' &&
          ((m.a_id === a.player.id && m.b_id === b.player.id) || (m.b_id === a.player.id && m.a_id === b.player.id)));
        if (direct) return direct.winner_id === a.player.id ? [a,b] : [b,a];
      }
      return bucket.sort((a,b) => comparePlayers(a.player,b.player));
    };
    const sorted = [...buckets.entries()].sort((a,b) => b[0]-a[0]).flatMap(([, bucket]) => {
      if (bucket.length <= 2) return resolveTie(bucket);
      const byGames = new Map();
      for (const row of bucket) {
        if (!byGames.has(row.gamesDiff)) byGames.set(row.gamesDiff, []);
        byGames.get(row.gamesDiff).push(row);
      }
      return [...byGames.entries()].sort((a,b) => b[0]-a[0]).flatMap(([, tied]) => resolveTie(tied));
    });
    return { complete: games.length === (divisionLeague ? 28 : 6) && games.every(m => m.status === 'finished'),
      rows: sorted.map((r, i) => ({ ...r, rank: i+1 })) };
  }
  function refundChangedMatch(m) {
    const bets=all('SELECT b.*,p.name AS pick_name FROM bets b JOIN players p ON p.id=b.player_id WHERE b.match_id=?',m.id);
    if (bets.some(b=>b.status!=='pending')) throw new AppError('У зависимого матча уже рассчитаны ставки.',409);
    for (const b of bets) {
      run('INSERT INTO refunded_bets(bet_id,user_id,match_id,match_num,pick_name,stake,odds_bp) VALUES(?,?,?,?,?,?,?)',
        b.id,b.user_id,m.id,m.num,b.pick_name,b.stake,b.odds_bp);
      creditPoints(b.user_id,b.stake,'refund',b.id);
      run('DELETE FROM bets WHERE id=?',b.id);
    }
    run('UPDATE matches SET odds_a_bp=NULL, odds_b_bp=NULL WHERE id=?',m.id);
  }
  function refresh({correcting=false}={}) {
    const rows = matches();
    const roster = players();
    const map = new Map(rows.map(m => [m.id, m]));
    const groups = new Map(['A','B',...poolCodes].map(g => [g, groupStandings(g, rows, roster)]));
    const resolve = (source) => {
      const [type, arg, rank] = source.split(':');
      if (type === 'p') return Number(arg);
      if (type === 'g') {
        const group = groups.get(arg);
        return group?.complete ? group.rows[Number(rank)-1]?.player.id ?? null : null;
      }
      const match = map.get(Number(arg));
      if (!match || match.status !== 'finished') return null;
      if (type === 'w') return match.winner_id;
      if (type === 'l') return match.winner_id === match.a_id ? match.b_id : match.a_id;
      return null;
    };
    for (const m of rows) {
      const a = resolve(m.source_a), b = resolve(m.source_b);
      const changed=a!==m.a_id || b!==m.b_id;
      if (m.status === 'started' || m.status === 'finished') {
        if (correcting && changed)
          throw new AppError('Исправление изменит участников уже начатого матча №'+m.num+'. Сначала разберите зависимые матчи.',409);
        continue;
      }
      if (correcting && changed) refundChangedMatch(m);
      const status = a && b ? 'open' : 'waiting';
      run('UPDATE matches SET a_id=?, b_id=?, status=? WHERE id=?', a, b, status, m.id);
      Object.assign(m, { a_id:a, b_id:b, status });
    }
  }
  function generateInternal() {
    const roster = players();
    if (roster.length !== 16) throw new AppError('Для жеребьёвки нужны ровно 16 игроков.');
    const assigned = assignedRoster(roster);
    validatePools(assigned);
    run('DELETE FROM matches');
    for (const p of assigned) run('UPDATE players SET pool=?, seed_rating=? WHERE id=?',p.pool,effective(p),p.id);
    buildSchedule(assigned,['A','B']);
  }
  function buildSchedule(assigned, divisions, startNum=0, seedOrders={}) {
    let num = startNum;
    const add = (stage, group, round, slot, a, b) => {
      const result = run('INSERT INTO matches(num,stage,group_code,round_no,slot,source_a,source_b) VALUES(?,?,?,?,?,?,?)',
        ++num, stage, group, round, slot, a, b);
      return Number(result.lastInsertRowid);
    };
    const p = player => 'p:' + player.id;
    const league = (stage, code, members) => {
      const rotation = members.map(p);
      for (let round=1; round<members.length; round++) {
        for (let i=0; i<members.length/2; i++)
          add(stage, code, round, i+1, rotation[i], rotation[members.length-1-i]);
        rotation.splice(1, 0, rotation.pop());
      }
    };
    const configs = divisionSettings();
    for (const division of divisions) {
      const config = configs[division];
      let members = assigned.filter(p => p.pool.startsWith(division));
      if (config.mode==='olympic' && seedOrders[division])
        members=seedOrders[division].map(id=>members.find(p=>p.id===id));
      if (config.mode === 'round_robin') {
        league('division_league', division, members);
      } else if (config.mode === 'olympic') {
        const order = [0,7,3,4,1,6,2,5];
        const quarters = [];
        for (let i=0; i<8; i+=2)
          quarters.push(add('quarter', division, 1, i/2+1, p(members[order[i]]), p(members[order[i+1]])));
        const semis = [0,1].map(i => add('semi', division, 2, i+1, 'w:'+quarters[i*2], 'w:'+quarters[i*2+1]));
        add('final', division, 3, 1, 'w:'+semis[0], 'w:'+semis[1]);
        if (config.thirdPlace) add('third', division, 3, 1, 'l:'+semis[0], 'l:'+semis[1]);
      } else {
        league('league', division+'1', members.filter(p => p.pool === division+'1'));
        league('league', division+'2', members.filter(p => p.pool === division+'2'));
        const rank = (subgroup, place) => 'g:'+division+subgroup+':'+place;
        if (config.mode === 'split_placement') {
          for (let place=1; place<=4; place++)
            add('group', division, 4, place, rank(1,place), rank(2,place));
        } else if (config.mode === 'split_playoff') {
          const semis = [
            add('semi', division, 4, 1, rank(1,1), rank(2,2)),
            add('semi', division, 4, 2, rank(2,1), rank(1,2))
          ];
          add('final', division, 5, 1, 'w:'+semis[0], 'w:'+semis[1]);
          if (config.thirdPlace) add('third', division, 5, 1, 'l:'+semis[0], 'l:'+semis[1]);
          if (config.consolation) {
            const lower = [
              add('lower_semi', division, 4, 1, rank(1,3), rank(2,4)),
              add('lower_semi', division, 4, 2, rank(2,3), rank(1,4))
            ];
            add('placement', division, 5, 3, 'w:'+lower[0], 'w:'+lower[1]);
            add('placement', division, 5, 4, 'l:'+lower[0], 'l:'+lower[1]);
          }
        }
      }
    }
    refresh();
  }
  const seedPositions=[0,7,3,4,1,6,2,5];
  function divisionSeeds(division, roster=players(), rows=matches()) {
    const members=roster.filter(p=>p.pool[0]===division).sort(comparePlayers);
    if (divisionSettings()[division].mode!=='olympic') return members.map(p=>p.id);
    const quarters=rows.filter(m=>m.group_code===division && m.stage==='quarter').sort((a,b)=>a.slot-b.slot);
    const seeds=[];
    quarters.flatMap(m=>[m.source_a,m.source_b]).forEach((source,i)=>{
      if (i<8 && source.startsWith('p:')) seeds[seedPositions[i]]=Number(source.slice(2));
    });
    return seeds.length===8 && new Set(seeds).size===8 &&
      Array.from(seeds).every(id=>members.some(p=>p.id===id)) ? seeds : members.map(p=>p.id);
  }
  function groupEditPlan(input) {
    if (setting('format')!=='divisions' || !generated())
      throw new AppError('Сначала создайте сетку независимых групп.',409);
    const roster=players(), rows=matches(), oldConfigs=divisionSettings();
    if (!Array.isArray(input?.pools) || input.pools.length!==16 || roster.length!==16)
      throw new AppError('Нужны все 16 игроков.');
    const byId=new Map(roster.map(p=>[p.id,p]));
    const seen=new Set(), pools=input.pools.map(item=>{
      if (!item || !byId.has(item.id) || seen.has(item.id) || !poolCodes.includes(item.pool))
        throw new AppError('Некорректный состав подгрупп.');
      seen.add(item.id); return {id:item.id,pool:item.pool};
    });
    validatePools(pools);
    const configs={}, seeds={}, affected=new Set();
    for (const p of pools) {
      const old=byId.get(p.id).pool;
      if (old!==p.pool) { affected.add(old[0]); affected.add(p.pool[0]); }
    }
    for (const division of ['A','B']) {
      const config=input.divisions?.[division];
      if (!config || !['split_placement','split_playoff','split_only','round_robin','olympic'].includes(config.mode) ||
          typeof config.thirdPlace!=='boolean' || typeof config.consolation!=='boolean')
        throw new AppError('Некорректный формат группы '+division+'.');
      configs[division]={mode:config.mode,thirdPlace:config.thirdPlace,consolation:config.consolation};
      if (JSON.stringify(configs[division])!==JSON.stringify(oldConfigs[division])) affected.add(division);
      if (config.mode==='olympic') {
        const order=input.seeds?.[division], members=pools.filter(p=>p.pool[0]===division).map(p=>p.id);
        if (!Array.isArray(order) || order.length!==8 || new Set(order).size!==8 || order.some(id=>!members.includes(id)))
          throw new AppError('Проверьте посев группы '+division+'.');
        seeds[division]=order;
        if (oldConfigs[division].mode==='olympic' &&
            JSON.stringify(order)!==JSON.stringify(divisionSeeds(division,roster,rows))) affected.add(division);
      }
    }
    const divisions=[...affected].sort();
    const changedRows=rows.filter(m=>divisions.includes(m.group_code?.[0]));
    if (changedRows.some(m=>['started','finished'].includes(m.status)))
      throw new AppError('В группе уже начались матчи.',409);
    const ids=new Set(changedRows.map(m=>m.id));
    const bets=all(`SELECT b.*, m.num AS match_num, p.name AS pick_name FROM bets b
      JOIN matches m ON m.id=b.match_id JOIN players p ON p.id=b.player_id ORDER BY b.id`)
      .filter(b=>ids.has(b.match_id));
    if (bets.some(b=>b.status!=='pending')) throw new AppError('В группе есть рассчитанные ставки.',409);
    const revision=digest(JSON.stringify({pools,configs,seeds,divisions,
      current:roster.map(p=>[p.id,p.pool]),oldConfigs,
      matches:changedRows.map(m=>[m.id,m.status,m.betting_closed_at]),bets:bets.map(b=>[b.id,b.stake,b.status])}));
    return {pools,configs,seeds,divisions,changedRows,bets,revision};
  }
  function previewGroupEdit(input) {
    const plan=groupEditPlan(input);
    return {divisions:plan.divisions,refundCount:plan.bets.length,
      closedCount:plan.changedRows.filter(m=>m.betting_closed_at).length,revision:plan.revision};
  }
  function applyGroupEdit(input, revision, confirmed) {
    return transaction(()=>{
      if (confirmed!==true) throw new AppError('Подтвердите изменение сетки.');
      const plan=groupEditPlan(input);
      if (revision!==plan.revision) throw new AppError('Сетка или ставки изменились. Проверьте изменения ещё раз.',409);
      if (!plan.divisions.length) return;
      for (const b of plan.bets) {
        run('INSERT INTO refunded_bets(bet_id,user_id,match_id,match_num,pick_name,stake,odds_bp) VALUES(?,?,?,?,?,?,?)',
          b.id,b.user_id,b.match_id,b.match_num,b.pick_name,b.stake,b.odds_bp);
        creditPoints(b.user_id,b.stake,'refund',b.id);
        run('DELETE FROM bets WHERE id=?',b.id);
      }
      for (const m of plan.changedRows) run('DELETE FROM matches WHERE id=?',m.id);
      let poolsChanged=false;
      for (const p of plan.pools) {
        const old=get('SELECT pool FROM players WHERE id=?',p.id).pool;
        if (old!==p.pool) { poolsChanged=true; run('UPDATE players SET pool=? WHERE id=?',p.pool,p.id); }
      }
      if (poolsChanged) setSetting('distribution','manual');
      setSetting('divisions',JSON.stringify(plan.configs));
      const start=get('SELECT COALESCE(MAX(num),0) AS n FROM matches').n;
      buildSchedule(players(),plan.divisions,start,plan.seeds);
      for (const m of plan.changedRows.filter(m=>m.betting_closed_at))
        run('UPDATE matches SET betting_closed_at=? WHERE stage=? AND group_code=? AND round_no=? AND slot=?',
          m.betting_closed_at,m.stage,m.group_code,m.round_no,m.slot);
    });
  }
  function playerReplacementPlan(playerId, rawName, rawRating) {
    integer(playerId,1,Number.MAX_SAFE_INTEGER,'Выберите игрока.');
    if (!generated()) throw new AppError('До создания сетки измените состав в настройках.',409);
    const player=get('SELECT * FROM players WHERE id=?',playerId);
    if (!player) throw new AppError('Игрок не найден.',404);
    const name=validName(rawName), key=nameKey(name), rating=ratingValue(rawRating,true);
    if (get('SELECT 1 FROM players WHERE name_key=?',key))
      throw new AppError('Игрок с таким ФИО уже есть в составе.');
    const affected=all('SELECT * FROM matches WHERE a_id=? OR b_id=? ORDER BY num',playerId,playerId);
    if (affected.some(m=>['started','finished'].includes(m.status)))
      throw new AppError('У этого игрока уже есть начатые или завершённые матчи. Замена потребует отдельного решения по их результатам.',409);
    const bets=all('SELECT * FROM bets ORDER BY id').filter(b=>affected.some(m=>m.id===b.match_id));
    if (bets.some(b=>b.status!=='pending')) throw new AppError('У матча уже рассчитаны ставки.',409);
    const revision=digest(JSON.stringify([player.id,player.name,player.rating,name,rating,
      affected.map(m=>[m.id,m.status,m.a_id,m.b_id,m.betting_closed_at]),
      bets.map(b=>[b.id,b.user_id,b.player_id,b.stake,b.odds_bp,b.status])]));
    return {player,name,rating,affected,bets,revision};
  }
  function previewPlayerReplacement(playerId, name, rating) {
    const p=playerReplacementPlan(playerId,name,rating);
    return {oldName:p.player.name,newName:p.name,rating:p.rating<0?null:p.rating,
      matchCount:p.affected.length,refundCount:p.bets.length,
      refundPoints:p.bets.reduce((sum,b)=>sum+b.stake,0),revision:p.revision};
  }
  function applyPlayerReplacement(playerId, name, rating, revision, confirmed) {
    return transaction(()=>{
      if (confirmed!==true) throw new AppError('Подтвердите замену игрока.');
      const p=playerReplacementPlan(playerId,name,rating);
      if (revision!==p.revision) throw new AppError('Состав или ставки изменились. Проверьте замену ещё раз.',409);
      // Refund while the old name is still available for the bet history.
      for (const match of p.affected) refundChangedMatch(match);
      run('UPDATE players SET name=?, name_key=?, rating=?, legacy_rating=NULL, rated_matches=0 WHERE id=?',
        p.name,nameKey(p.name),p.rating,playerId);
      run('UPDATE users SET verified_player_key=NULL WHERE verified_player_key=?',p.player.name_key);
      run('INSERT INTO player_substitutions(player_id,previous_name,new_name,previous_rating,new_rating,refunded_bets) VALUES(?,?,?,?,?,?)',
        playerId,p.player.name,p.name,p.player.rating,p.rating,p.bets.length);
    });
  }
  function saveConfig(input) {
    return transaction(() => {
      requireEditable();
      const title = cleanName(input.title);
      if (title.length < 3 || title.length > 80) throw new AppError('Название должно содержать от 3 до 80 символов.');
      if (!['divisions','round_robin','olympic'].includes(input.format)) throw new AppError('Неизвестный формат.');
      const distribution = input.distribution ?? 'rating';
      if (!['rating','manual','division_manual'].includes(distribution)) throw new AppError('Неизвестный способ распределения.');
      const defaultRating = ratingValue(input.unratedRating ?? unratedRating());
      const dynamicRating = input.dynamicRating ?? (setting('dynamic_rating') === '1');
      if (typeof dynamicRating !== 'boolean') throw new AppError('Некорректный режим рейтинга.');
      const ratingK = ratingValue(input.ratingK ?? Number(setting('rating_k')));
      if (ratingK <= 0 || ratingK > 2) throw new AppError('Шаг рейтинга должен быть больше 0 и не больше 2.');
      const configs = {};
      for (const division of ['A','B']) {
        const config = input.divisions?.[division] ?? {
          ...defaultDivision(), mode:oldMode(input.format)
        };
        if (!['split_placement','split_playoff','split_only','round_robin','olympic'].includes(config.mode))
          throw new AppError('Неизвестный формат группы '+division+'.');
        if ((config.thirdPlace !== undefined && typeof config.thirdPlace !== 'boolean') ||
            (config.consolation !== undefined && typeof config.consolation !== 'boolean'))
          throw new AppError('Некорректные параметры матчей за места.');
        configs[division] = { mode:config.mode, thirdPlace:config.thirdPlace ?? true, consolation:config.consolation ?? true };
      }
      if (!Array.isArray(input.players) || input.players.length > 16) throw new AppError('Допустимо до 16 игроков.');
      const roster = input.players.map(p => ({
        name: validName(p.name),
        rating: ratingValue(p.rating, true),
        pool: distribution === 'manual' ? p.pool : distribution === 'division_manual' ? (p.division ?? p.pool?.[0]) : ''
      }));
      if (distribution === 'manual' && roster.some(p => !poolCodes.includes(p.pool)))
        throw new AppError('Для каждого игрока выберите подгруппу.');
      if (distribution === 'division_manual' && roster.some(p => !['A','B'].includes(p.pool)))
        throw new AppError('Для каждого игрока выберите группу A или B.');
      if (new Set(roster.map(p => nameKey(p.name))).size !== roster.length) throw new AppError('ФИО игроков не должны повторяться.');
      const hadMatches = generated();
      run('DELETE FROM matches');
      run('DELETE FROM players');
      for (const p of roster) run('INSERT INTO players(name,name_key,rating,pool) VALUES(?,?,?,?)', p.name, nameKey(p.name), p.rating, p.pool);
      setSetting('title', title);
      setSetting('format', 'divisions');
      setSetting('divisions', JSON.stringify(configs));
      setSetting('distribution', distribution);
      setSetting('unrated_rating', defaultRating);
      setSetting('dynamic_rating', dynamicRating ? '1' : '0');
      setSetting('rating_k', ratingK);
      if (hadMatches && roster.length === 16) generateInternal();
    });
  }
  function generate() {
    return transaction(() => { requireEditable(); if (generated()) throw new AppError('Сетка уже создана.', 409); generateInternal(); });
  }
  function register(rawName, afterInsert = null) {
    const name = validName(rawName), key = nameKey(name), code = randomToken();
    return transaction(() => {
      if (get('SELECT id FROM users WHERE name_key=?', key)) throw new AppError('Это ФИО уже зарегистрировано.', 409);
      const id = Number(run('INSERT INTO users(name,name_key,code_hash) VALUES(?,?,?)', name, key, digest(code)).lastInsertRowid);
      run('INSERT INTO ledger(user_id,amount,kind) VALUES(?,1000,?)', id, 'registration');
      if (afterInsert) afterInsert(id);
      return { id, code };
    });
  }
  function loginUser(rawName, code) {
    const user = get('SELECT * FROM users WHERE name_key=?', nameKey(rawName));
    if (!user || typeof code !== 'string' || !timingSafeEqual(Buffer.from(user.code_hash), Buffer.from(digest(code))))
      throw new AppError('Неверное ФИО или код доступа.', 401);
    return user.id;
  }
  function resetUserCode(id) {
    const code = randomToken();
    return transaction(() => {
      if (!get('SELECT id FROM users WHERE id=?', id)) throw new AppError('Участник не найден.', 404);
      run('UPDATE users SET code_hash=? WHERE id=?', digest(code), id);
      run('DELETE FROM sessions WHERE user_id=?', id);
      return code;
    });
  }
  const hasTable = name => !!get("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",name);
  function userDeletionPlan(id) {
    integer(id,1,Number.MAX_SAFE_INTEGER,'Выберите аккаунт.');
    const user=get('SELECT id,name,name_key,balance,debt FROM users WHERE id=?',id);
    if (!user) throw new AppError('Аккаунт не найден.',404);
    const bets=all('SELECT id,status,payout FROM bets WHERE user_id=? ORDER BY id',id);
    const refunds=all('SELECT bet_id FROM refunded_bets WHERE user_id=? ORDER BY bet_id',id);
    const reports=all('SELECT match_id,updated_at FROM match_reports WHERE user_id=? ORDER BY match_id',id);
    const consents=hasTable('privacy_consents') ?
      all('SELECT id,withdrawn_at FROM privacy_consents WHERE user_id=? ORDER BY id',id) : [];
    const invites=hasTable('privacy_invites') ?
      all('SELECT id,used_at,revoked_at FROM privacy_invites WHERE target_key=? ORDER BY id',user.name_key) : [];
    const roster=!!get('SELECT 1 FROM players WHERE name_key=?',user.name_key);
    const revision=digest(JSON.stringify([user,bets,refunds,reports,consents,invites,roster]));
    return {user,bets,refunds,reports,consents,invites,roster,revision};
  }
  function previewUserDeletion(id) {
    const p=userDeletionPlan(id);
    return {name:p.user.name,balance:p.user.balance,betCount:p.bets.length,
      pendingCount:p.bets.filter(b=>b.status==='pending').length,reportCount:p.reports.length,
      consentCount:p.consents.length,inviteCount:p.invites.length,roster:p.roster,revision:p.revision};
  }
  function deleteUser(id, revision, confirmed) {
    return transaction(()=>{
      if (confirmed!==true) throw new AppError('Подтвердите удаление аккаунта.');
      const p=userDeletionPlan(id);
      if (revision!==p.revision) throw new AppError('Данные аккаунта изменились. Проверьте удаление ещё раз.',409);
      for (const table of ['sessions','match_reports','bets','refunded_bets','ledger'])
        run('DELETE FROM '+table+' WHERE user_id=?',id);
      if (hasTable('privacy_consents')) run('DELETE FROM privacy_consents WHERE user_id=?',id);
      if (hasTable('privacy_members')) run('DELETE FROM privacy_members WHERE user_id=?',id);
      if (hasTable('privacy_invites')) run('DELETE FROM privacy_invites WHERE target_key=? '+
        'AND NOT EXISTS (SELECT 1 FROM privacy_members m WHERE m.invite_id=privacy_invites.id)',p.user.name_key);
      run('DELETE FROM users WHERE id=?',id);
    });
  }
  function verifyUser(id, verified) {
    return transaction(() => {
      if (typeof verified !== 'boolean') throw new AppError('Некорректное подтверждение.');
      const user=get('SELECT * FROM users WHERE id=?',id);
      if (!user) throw new AppError('Участник не найден.',404);
      if (verified && !get('SELECT 1 FROM players WHERE name_key=?',user.name_key))
        throw new AppError('Сначала добавьте игрока с таким ФИО в состав.');
      run('UPDATE users SET verified_player_key=? WHERE id=?',verified ? user.name_key : null,id);
    });
  }
  function createSession(role, userId = null) {
    const token = randomToken();
    run('DELETE FROM sessions WHERE expires_at < ?', Date.now());
    run('INSERT INTO sessions(token_hash,user_id,role,expires_at) VALUES(?,?,?,?)',
      digest(token), userId, role, Date.now()+7*86400000);
    return token;
  }
  function session(token) {
    if (!token || token.length > 100) return null;
    return get('SELECT * FROM sessions WHERE token_hash=? AND expires_at>?', digest(token), Date.now()) ?? null;
  }
  function logout(token) { if (token) run('DELETE FROM sessions WHERE token_hash=?', digest(token)); }
  function placeBet(userId, matchId, playerId, stake) {
    return transaction(() => {
      integer(matchId, 1, Number.MAX_SAFE_INTEGER, 'Некорректный матч.');
      integer(playerId, 1, Number.MAX_SAFE_INTEGER, 'Некорректный исход.');
      integer(stake, 50, Math.floor(Number.MAX_SAFE_INTEGER / 1000), 'Ставка должна быть целым числом от 50.');
      const user = get('SELECT * FROM users WHERE id=?', userId);
      const match = get('SELECT * FROM matches WHERE id=?', matchId);
      if (!user) throw new AppError('Войдите в аккаунт.', 401);
      if (!match || match.status !== 'open' || match.betting_closed_at)
        throw new AppError('Приём ставок на этот матч закрыт.', 409);
      if (![match.a_id, match.b_id].includes(playerId)) throw new AppError('Такого исхода нет.');
      const a = get('SELECT * FROM players WHERE id=?', match.a_id);
      const b = get('SELECT * FROM players WHERE id=?', match.b_id);
      if ([a.name_key,b.name_key].includes(user.name_key)) throw new AppError('Нельзя ставить на собственный матч.', 403);
      if (get('SELECT 1 FROM bets WHERE user_id=? AND match_id=?', userId, matchId))
        throw new AppError('На этот матч уже сделана ставка.', 409);
      if (stake > user.balance) throw new AppError('Недостаточно очков.', 409);
      const odds = matchOdds(match,a,b)[playerId === a.id ? 0 : 1];
      if (match.odds_a_bp == null || match.odds_b_bp == null) {
        const [oa,ob]=matchOdds(match,a,b);
        run('UPDATE matches SET odds_a_bp=?, odds_b_bp=? WHERE id=?',oa,ob,matchId);
      }
      const betId = Number(run('INSERT INTO bets(user_id,match_id,player_id,stake,odds_bp) VALUES(?,?,?,?,?)',
        userId, matchId, playerId, stake, odds).lastInsertRowid);
      run('UPDATE users SET balance=balance-? WHERE id=?', stake, userId);
      run('INSERT INTO ledger(user_id,amount,kind,reference_id) VALUES(?,?,?,?)', userId, -stake, 'bet', betId);
      return betId;
    });
  }
  function betResetPlan() {
    const bets=all('SELECT * FROM bets ORDER BY id');
    const refunds=all('SELECT * FROM refunded_bets ORDER BY bet_id');
    if (bets.some(b=>!['pending','won','lost'].includes(b.status) || !Number.isSafeInteger(b.payout) || b.payout<0))
      throw new AppError('Обнаружена некорректная ставка. Возврат остановлен.',409);
    const userIds=[...new Set(bets.map(b=>b.user_id))];
    const balances=userIds.map(id=>get('SELECT id,balance,debt FROM users WHERE id=?',id));
    const matchIds=[...new Set(bets.map(b=>b.match_id))];
    const matches=matchIds.map(id=>get('SELECT id,status FROM matches WHERE id=?',id));
    const revision=digest(JSON.stringify([bets,refunds,balances,matches]));
    return {bets,refunds,matches,revision};
  }
  function previewBetReset() {
    const p=betResetPlan();
    return {count:p.bets.length,archivedCount:p.refunds.length,
      stake:p.bets.reduce((n,b)=>n+b.stake,0),payout:p.bets.reduce((n,b)=>n+b.payout,0),revision:p.revision};
  }
  function resetBets(revision, confirmed) {
    return transaction(()=>{
      if (confirmed!==true) throw new AppError('Подтвердите удаление ставок.');
      const p=betResetPlan();
      if (revision!==p.revision) throw new AppError('Ставки или балансы изменились. Проверьте возврат ещё раз.',409);
      for (const b of p.bets) {
        if (b.payout) creditPoints(b.user_id,-b.payout,'payout-reversal',b.id);
        creditPoints(b.user_id,b.stake,'refund',b.id);
      }
      run('DELETE FROM bets');
      run('DELETE FROM refunded_bets');
      for (const m of p.matches) if (m && ['open','waiting'].includes(m.status))
        run('UPDATE matches SET odds_a_bp=NULL, odds_b_bp=NULL WHERE id=?',m.id);
      return {count:p.bets.length,archivedCount:p.refunds.length};
    });
  }
  function setBettingOpen(id, open) {
    return transaction(()=>{
      integer(id,1,Number.MAX_SAFE_INTEGER,'Некорректный матч.');
      if (typeof open!=='boolean') throw new AppError('Некорректное действие.');
      const m=get('SELECT * FROM matches WHERE id=?',id);
      if (!m || m.status!=='open') throw new AppError('Приём можно менять только до начала матча.',409);
      if (open) run('UPDATE matches SET betting_closed_at=NULL WHERE id=?',id);
      else run("UPDATE matches SET betting_closed_at=COALESCE(betting_closed_at,datetime('now')) WHERE id=?",id);
    });
  }
  function startMatch(id) {
    return transaction(() => {
      const m = get('SELECT * FROM matches WHERE id=?', id);
      if (!m || m.status !== 'open') throw new AppError('Матч пока недоступен или уже начался.', 409);
      const [oa,ob]=matchOdds(m,get('SELECT * FROM players WHERE id=?',m.a_id),get('SELECT * FROM players WHERE id=?',m.b_id));
      run("UPDATE matches SET status='started', odds_a_bp=?, odds_b_bp=?, started_at=datetime('now'), betting_closed_at=COALESCE(betting_closed_at,datetime('now')) WHERE id=?",oa,ob,id);
    });
  }
  function validateGames(gameScores) {
    if (!Array.isArray(gameScores) || gameScores.length < 2 || gameScores.length > 3)
      throw new AppError('Укажите счёт двух или трёх геймов.');
    let scoreA=0, scoreB=0;
    for (const pair of gameScores) {
      if (scoreA===2 || scoreB===2 || !Array.isArray(pair) || pair.length!==2)
        throw new AppError('Матч заканчивается после второго выигранного гейма.');
      const [a,b]=pair;
      integer(a,0,999,'Очки гейма должны быть целыми числами от 0 до 999.');
      integer(b,0,999,'Очки гейма должны быть целыми числами от 0 до 999.');
      const high=Math.max(a,b), low=Math.min(a,b);
      if (!((high===11 && low<=9) || (high>11 && high-low===2 && low>=10)))
        throw new AppError('Гейм играют до 11 очков с преимуществом в 2.');
      if (a>b) scoreA++; else scoreB++;
    }
    if (scoreA!==2 && scoreB!==2) throw new AppError('Для победы нужны два гейма.');
    return {scoreA,scoreB};
  }
  function updateRatings(m, winnerId, replay=false) {
    if (!replay && setting('dynamic_rating')!=='1') return;
    const a=get('SELECT * FROM players WHERE id=?',m.a_id), b=get('SELECT * FROM players WHERE id=?',m.b_id);
    const winner=winnerId===a.id ? a : b, loser=winnerId===a.id ? b : a;
    const w=effective(winner), l=effective(loser);
    const expected=Math.max(0.1,Math.min(0.9,1/(1+10**((l-w)/5))));
    const wu=Math.round(w*100), lu=Math.round(l*100);
    const change=Math.min(Math.round(Number(setting('rating_k'))*(1-expected)*100),500-wu,lu);
    const nextW=(wu+change)/100, nextL=(lu-change)/100;
    for (const [p,rating] of [[winner,nextW],[loser,nextL]]) {
      run('UPDATE players SET rating=?, rated_matches=rated_matches+1 WHERE id=?',rating,p.id);
      run('INSERT INTO rating_changes(match_id,player_id,before_rating,after_rating) VALUES(?,?,?,?)',m.id,p.id,effective(p),rating);
    }
    const da=(a.id===winner.id ? change : -change)/100, dbDelta=-da;
    run('UPDATE matches SET rating_delta_a=?, rating_delta_b=? WHERE id=?',da,dbDelta,m.id);
  }
  function replayRatings() {
    const history=all('SELECT * FROM rating_changes ORDER BY id');
    const first=new Map(), counts=new Map();
    for (const h of history) {
      if (!first.has(h.player_id)) first.set(h.player_id,h.before_rating);
      counts.set(h.player_id,(counts.get(h.player_id) || 0)+1);
    }
    for (const [id,before] of first) {
      const p=get('SELECT rated_matches FROM players WHERE id=?',id);
      run('UPDATE players SET rating=?, rated_matches=? WHERE id=?',before,Math.max(0,p.rated_matches-counts.get(id)),id);
    }
    run('DELETE FROM rating_changes');
    for (const id of new Set(history.map(h=>h.match_id))) {
      const m=get('SELECT * FROM matches WHERE id=?',id);
      run('UPDATE matches SET rating_delta_a=NULL, rating_delta_b=NULL WHERE id=?',id);
      updateRatings(m,m.winner_id,true);
    }
  }
  function resultRevision(m) {
    const last=get('SELECT MAX(id) AS id FROM match_corrections WHERE match_id=?',m.id).id;
    return digest(JSON.stringify([m.id,m.winner_id,m.score_a,m.score_b,m.game_scores,last]));
  }
  function finishInternal(id, winnerId, scoreA = null, scoreB = null, gameScores = null) {
      const m = get('SELECT * FROM matches WHERE id=?', id);
      if (!m || m.status !== 'started') throw new AppError('Сначала отметьте начало матча.', 409);
      if (![m.a_id,m.b_id].includes(winnerId)) throw new AppError('Выберите победителя матча.');
      if (![[2,0],[2,1],[0,2],[1,2]].some(([a,b]) => a===scoreA && b===scoreB))
        throw new AppError('Для BO3 укажите 2:0, 2:1, 0:2 или 1:2 по геймам.');
      if ((scoreA > scoreB ? m.a_id : m.b_id) !== winnerId)
        throw new AppError('Счёт должен соответствовать победителю.');
      if (gameScores !== null) {
        const score=validateGames(gameScores);
        if (score.scoreA !== scoreA || score.scoreB !== scoreB)
          throw new AppError('Счёт геймов не соответствует счёту матча.');
      }
      run("UPDATE matches SET status='finished', winner_id=?, score_a=?, score_b=?, game_scores=?, finished_at=datetime('now') WHERE id=?",
        winnerId, scoreA, scoreB, gameScores === null ? null : JSON.stringify(gameScores), id);
      for (const bet of all("SELECT * FROM bets WHERE match_id=? AND status='pending'", id)) {
        const won = bet.player_id === winnerId;
        const payout = won ? Math.floor(bet.stake * bet.odds_bp / 100) : 0;
        if (!Number.isSafeInteger(payout)) throw new AppError('Слишком большая сумма начисления.');
        run('UPDATE bets SET status=?, payout=? WHERE id=?', won ? 'won' : 'lost', payout, bet.id);
        if (won) creditPoints(bet.user_id,payout,'payout',bet.id);
      }
      updateRatings(m,winnerId);
      refresh();
  }
  function finishMatch(id, winnerId, scoreA = null, scoreB = null, gameScores = null) {
    return transaction(()=>finishInternal(id,winnerId,scoreA,scoreB,gameScores));
  }
  function enterResult(id, gameScores) {
    return transaction(()=>{
      integer(id,1,Number.MAX_SAFE_INTEGER,'Некорректный матч.');
      const m=get('SELECT * FROM matches WHERE id=?',id);
      if (!m || m.status!=='started') throw new AppError('Сначала отметьте начало матча.',409);
      const {scoreA,scoreB}=validateGames(gameScores);
      finishInternal(id,scoreA>scoreB ? m.a_id : m.b_id,scoreA,scoreB,gameScores);
    });
  }
  function correctResult(id, gameScores, revision) {
    return transaction(()=>{
      integer(id,1,Number.MAX_SAFE_INTEGER,'Некорректный матч.');
      const m=get('SELECT * FROM matches WHERE id=?',id);
      if (!m || m.status!=='finished') throw new AppError('Исправить можно завершённый матч.',409);
      if (revision!==resultRevision(m)) throw new AppError('Результат изменился. Откройте его заново.',409);
      const {scoreA,scoreB}=validateGames(gameScores);
      const winner=scoreA>scoreB ? m.a_id : m.b_id, games=JSON.stringify(gameScores);
      if (m.game_scores===games && m.winner_id===winner) return;
      const previous=JSON.stringify({winnerId:m.winner_id,scoreA:m.score_a,scoreB:m.score_b,
        games:m.game_scores ? JSON.parse(m.game_scores) : null});
      const next=JSON.stringify({winnerId:winner,scoreA,scoreB,games:gameScores});
      run('UPDATE matches SET winner_id=?, score_a=?, score_b=?, game_scores=? WHERE id=?',winner,scoreA,scoreB,games,id);
      refresh({correcting:true});
      for (const b of all('SELECT * FROM bets WHERE match_id=?',id)) {
        const won=b.player_id===winner, payout=won ? Math.floor(b.stake*b.odds_bp/100) : 0;
        if (!Number.isSafeInteger(payout)) throw new AppError('Слишком большая сумма начисления.');
        const delta=payout-b.payout;
        if (delta) creditPoints(b.user_id,delta,'correction',b.id);
        run('UPDATE bets SET status=?, payout=? WHERE id=?',won?'won':'lost',payout,b.id);
      }
      if (winner!==m.winner_id && get('SELECT 1 FROM rating_changes WHERE match_id=? LIMIT 1',id)) replayRatings();
      run('INSERT INTO match_corrections(match_id,previous_result,new_result) VALUES(?,?,?)',id,previous,next);
    });
  }
  function submitReport(userId, matchId, gameScores) {
    return transaction(()=>{
      integer(matchId,1,Number.MAX_SAFE_INTEGER,'Некорректный матч.');
      const m=get('SELECT * FROM matches WHERE id=?',matchId);
      const user=get('SELECT * FROM users WHERE id=?',userId);
      if (!user || !user.verified_player_key || user.verified_player_key!==user.name_key)
        throw new AppError('Организатор должен подтвердить аккаунт игрока.',403);
      if (!m || m.status!=='started') throw new AppError('Матч не начался или уже завершён.',409);
      const a=get('SELECT * FROM players WHERE id=?',m.a_id), b=get('SELECT * FROM players WHERE id=?',m.b_id);
      if (![a.name_key,b.name_key].includes(user.verified_player_key))
        throw new AppError('Можно отправить результат только своего матча.',403);
      validateGames(gameScores);
      const json=JSON.stringify(gameScores);
      run(`INSERT INTO match_reports(match_id,user_id,game_scores) VALUES(?,?,?)
        ON CONFLICT(match_id,user_id) DO UPDATE SET game_scores=excluded.game_scores, updated_at=datetime('now')`,matchId,userId,json);
      const {scoreA,scoreB}=validateGames(gameScores);
      finishInternal(matchId,scoreA>scoreB?m.a_id:m.b_id,scoreA,scoreB,gameScores);
    });
  }
  function resolveReport(matchId, reportUserId) {
    return transaction(()=>{
      const m=get('SELECT * FROM matches WHERE id=?',matchId);
      const report=get('SELECT * FROM match_reports WHERE match_id=? AND user_id=?',matchId,reportUserId);
      if (!m || m.status!=='started' || !report) throw new AppError('Отчёт недоступен.',409);
      const games=JSON.parse(report.game_scores), {scoreA,scoreB}=validateGames(games);
      finishInternal(matchId,scoreA>scoreB?m.a_id:m.b_id,scoreA,scoreB,games);
    });
  }
  function scheduleMatches(rows=matches()) {
    return rows.map(m=>{
      const dependencies=new Set();
      for (const source of [m.source_a,m.source_b]) {
        const [type,arg]=source.split(':');
        if (type==='w' || type==='l') dependencies.add(Number(arg));
        if (type==='g') for (const other of rows)
          if (other.group_code===arg && ['league','division_league'].includes(other.stage)) dependencies.add(other.id);
      }
      if (['league','division_league'].includes(m.stage) && m.round_no>1)
        for (const other of rows)
          if (other.stage===m.stage && other.group_code===m.group_code && other.round_no===m.round_no-1) dependencies.add(other.id);
      return {id:m.id,num:m.num,round:m.round_no,status:m.status,
        a:m.a_id==null?null:{id:m.a_id},b:m.b_id==null?null:{id:m.b_id},dependencies:[...dependencies].sort((a,b)=>a-b)};
    });
  }
  function courtSnapshot(rows=matches()) {
    const saved=setting('court_settings');
    const settings=saved ? JSON.parse(saved) : {
      date:new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Moscow',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),
      start:'14:00',courtCount:4,slotMinutes:30,restMinutes:15
    };
    const assignments=all('SELECT match_id AS matchId, court, slot FROM court_assignments ORDER BY match_id');
    const revision=digest(JSON.stringify({settings,assignments,matches:scheduleMatches(rows)}));
    return {published:!!saved,settings,assignments,revision};
  }
  function saveCourtSchedule(input, revision) {
    return transaction(()=>{
      const rows=matches(), snapshot=courtSnapshot(rows);
      if (revision!==snapshot.revision) throw new AppError('Матчи или расписание изменились. Обновите редактор.',409);
      const settings=input?.settings;
      if (!validCourtSettings(settings) || !Array.isArray(input.assignments) || input.assignments.length>rows.length)
        throw new AppError('Проверьте параметры расписания.');
      const assignments=input.assignments.map(a=>({matchId:a?.matchId,court:a?.court,slot:a?.slot}));
      const fixed=rows.filter(m=>['started','finished'].includes(m.status));
      for (const m of fixed) {
        const old=snapshot.assignments.find(a=>a.matchId===m.id), next=assignments.find(a=>a.matchId===m.id);
        if (JSON.stringify(old)!==JSON.stringify(next))
          throw new AppError('Нельзя перемещать начатые или завершённые матчи.',409);
      }
      if (fixed.some(m=>snapshot.assignments.some(a=>a.matchId===m.id)) &&
          ['date','start','slotMinutes'].some(k=>settings[k]!==snapshot.settings[k]))
        throw new AppError('Дата, начало и длительность зафиксированы для начатых матчей.',409);
      const issues=courtIssues(scheduleMatches(rows),settings,assignments);
      if (issues.length) throw new AppError(issues[0].message);
      const clean={date:settings.date,start:settings.start,courtCount:settings.courtCount,
        slotMinutes:settings.slotMinutes,restMinutes:settings.restMinutes};
      run('DELETE FROM court_assignments');
      for (const a of assignments) run('INSERT INTO court_assignments(match_id,court,slot) VALUES(?,?,?)',a.matchId,a.court,a.slot);
      setSetting('court_settings',JSON.stringify(clean));
    });
  }
  function state(auth = null, admin = false) {
    const isAdmin=admin || auth?.role==='admin';
    const format = setting('format');
    const roster = format === 'divisions' && !generated() ? assignedRoster(players()) : players(), rows = matches();
    const byId = new Map(roster.map(p => [p.id,p]));
    const user = auth?.role === 'user' ? get('SELECT * FROM users WHERE id=?', auth.user_id) : null;
    const verified = !!user && user.verified_player_key===user.name_key && roster.some(p=>p.name_key===user.name_key);
    const reportRows=all(`SELECT r.*, u.name FROM match_reports r JOIN users u ON u.id=r.user_id`);
    const publicPlayer = p => p ? { id:p.id, name:p.name, rating:p.rating < 0 ? null : p.rating,
      effectiveRating:effective(p), ratedMatches:p.rated_matches, pool:p.pool || '' } : null;
    const scheduleMeta=new Map(scheduleMatches(rows).map(m=>[m.id,m.dependencies]));
    const matchViews = rows.map(m => {
      const a = byId.get(m.a_id), b = byId.get(m.b_id);
      const odds = a && b ? matchOdds(m,a,b) : null;
      const reports=reportRows.filter(r=>r.match_id===m.id).map(r=>({
        userId:r.user_id, name:r.name, gameScores:JSON.parse(r.game_scores)
      }));
      const canReport=verified && m.status==='started' && [a?.name_key,b?.name_key].includes(user.name_key);
      const visibleReports=isAdmin || canReport;
      const sourceLabel = (s) => {
        const [type,arg,rank] = s.split(':');
        if (type === 'p') return byId.get(Number(arg))?.name ?? 'Игрок';
        if (type === 'g') return `Место ${rank} · ${arg}`;
        const ref = rows.find(r => r.id === Number(arg));
        return `${type === 'w' ? 'Победитель' : 'Проигравший'} матча №${ref?.num ?? '?'}`;
      };
      return { id:m.id, num:m.num, stage:m.stage, group:m.group_code, round:m.round_no, slot:m.slot,
        dependencies:scheduleMeta.get(m.id),
        ...(isAdmin && m.status==='finished' ? {resultRevision:resultRevision(m)} : {}),
        bettingOpen:m.status==='open' && !m.betting_closed_at, bettingClosedAt:m.betting_closed_at,
        a:publicPlayer(a), b:publicPlayer(b), labelA:sourceLabel(m.source_a), labelB:sourceLabel(m.source_b),
        status:m.status, winnerId:m.winner_id, scoreA:m.score_a, scoreB:m.score_b,
        gameScores:m.game_scores ? JSON.parse(m.game_scores) : null,
        ratingDeltaA:m.rating_delta_a, ratingDeltaB:m.rating_delta_b,
        reportStatus:m.status==='finished' ? 'confirmed' : reports.length===0 ? 'none' :
          reports.length===2 && JSON.stringify(reports[0].gameScores)!==JSON.stringify(reports[1].gameScores) ? 'disputed' : 'pending',
        canReport:!!canReport, reports:visibleReports ? reports : [],
        myReport:canReport ? reports.find(r=>r.userId===user.id)?.gameScores ?? null : null,
        odds:odds ? odds.map(x => x/100) : null };
    });
    const myBets = user ? all(`SELECT b.*, m.num, p.name AS pick_name FROM bets b
      JOIN matches m ON m.id=b.match_id JOIN players p ON p.id=b.player_id
      WHERE b.user_id=? ORDER BY b.id DESC`, user.id).map(b => ({
        id:b.id, matchId:b.match_id, matchNum:b.num, playerId:b.player_id, pickName:b.pick_name,
        stake:b.stake, odds:b.odds_bp/100, status:b.status, payout:b.payout
      })) : [];
    if (user) {
      for (const b of all('SELECT * FROM refunded_bets WHERE user_id=? ORDER BY bet_id DESC',user.id))
        myBets.push({id:b.bet_id,matchId:b.match_id,matchNum:b.match_num,pickName:b.pick_name,
          stake:b.stake,odds:b.odds_bp/100,status:'refunded',payout:b.stake});
      myBets.sort((a,b)=>b.id-a.id);
    }
    const groupEditor=isAdmin && format==='divisions' && generated() ? {
      seeds:Object.fromEntries(['A','B'].map(d=>[d,divisionSeeds(d,roster,rows)])),
      editable:Object.fromEntries(['A','B'].map(d=>[d,!rows.some(m=>m.group_code?.[0]===d &&
        ['started','finished'].includes(m.status))]))
    } : null;
    const courts=courtSnapshot(rows);
    return {
      tournament: { title:setting('title'), format, divisions:divisionSettings(), distribution:setting('distribution'),
        unratedRating:unratedRating(), dynamicRating:setting('dynamic_rating')==='1', ratingK:Number(setting('rating_k')),
        generated:generated(), locked:locked() },
      players:roster.map(p=>({...publicPlayer(p),...(isAdmin && p.legacy_rating != null ? {previousRating:p.legacy_rating} : {})})),
      matches:matchViews,
      courtSchedule:courts.published ? {settings:courts.settings,assignments:courts.assignments} : null,
      courtEditor:isAdmin ? courts : null,
      ratingHistory:all(`SELECT c.*, p.name, m.num FROM rating_changes c
        JOIN players p ON p.id=c.player_id JOIN matches m ON m.id=c.match_id ORDER BY c.id DESC LIMIT 50`)
        .map(c=>({name:c.name,matchNum:c.num,before:c.before_rating,after:c.after_rating,
          delta:Math.round((c.after_rating-c.before_rating)*100)/100})),
      standings:rows.length ?
        Object.fromEntries(['A','B',...poolCodes].filter(g => rows.some(m =>
          m.group_code === g && m.stage === (['A','B'].includes(g) ? 'division_league' : 'league'))).map(g => [g, {
          complete:groupStandings(g,rows,roster).complete,
          rows:groupStandings(g,rows,roster).rows.map(r => ({ ...r, player:publicPlayer(r.player) }))
        }])) : {},
      me:user ? { id:user.id, name:user.name, balance:user.balance, debt:user.debt, nameKey:user.name_key, verified } : null,
      admin:isAdmin, myBets, groupEditor,
      registered:isAdmin ? all('SELECT id,name,name_key,balance,debt,verified_player_key FROM users ORDER BY name').map(u=>({
        id:u.id,name:u.name,balance:u.balance,debt:u.debt,verified:u.verified_player_key===u.name_key,
        canVerify:roster.some(p=>p.name_key===u.name_key)
      })) : []
    };
  }
  return { db, close:() => db.close(), setting, setSetting, register, loginUser, resetUserCode, previewUserDeletion, deleteUser, verifyUser, createSession, session, logout,
    saveConfig, generate, placeBet, previewBetReset, resetBets, setBettingOpen, startMatch, finishMatch, enterResult, correctResult, submitReport, resolveReport,
    previewGroupEdit, applyGroupEdit, previewPlayerReplacement, applyPlayerReplacement, saveCourtSchedule, state };
}
