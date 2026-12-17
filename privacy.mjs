import { createHash } from 'node:crypto';
import { AppError, cleanName, nameKey, randomToken, validName } from './store.mjs';

const hash = value => createHash('sha256').update(value).digest('hex');
const configKey = 'privacy_configuration_v1';
const stores = new WeakMap();
const now = () => new Date().toISOString();

export function privacyConfiguration(platform) {
  try { return JSON.parse(platform.setting(configKey) || 'null'); }
  catch { return null; }
}

export function savePrivacyConfiguration(platform, input) {
  const operator = cleanName(input.operator), contact = String(input.contact || '').trim();
  const retention = cleanName(input.retention), location = cleanName(input.location);
  if (operator.length < 3 || operator.length > 150) throw new AppError('Укажите ФИО оператора.');
  if (contact.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact))
    throw new AppError('Укажите адрес электронной почты для обращений.');
  if (retention.length < 10 || retention.length > 500) throw new AppError('Укажите срок хранения данных.');
  if (location.length < 5 || location.length > 500) throw new AppError('Укажите место хранения и получателей данных.');
  platform.setSetting(configKey, JSON.stringify({ operator, contact, retention, location }));
}

export function privacyDocuments(platform, tournamentId) {
  const config = privacyConfiguration(platform);
  if (!config) return null;
  const title = platform.info(tournamentId).title;
  const policy = [
    'Политика обработки персональных данных Squash Circuit',
    'Оператор: ' + config.operator + '. Обращения: ' + config.contact + '.',
    'Цели обработки — регистрация, управление доступом и проведение турнира. Обрабатываются ФИО, данные аккаунта и сеансов, сведения об участии, рейтинге, результатах и виртуальных очках и ставках.',
    'Обработка ведётся с использованием информационной системы. Данные записываются, хранятся, уточняются и используются для указанных целей. ФИО, рейтинг и результаты доступны организатору и подтверждённым участникам этого турнира. Сведения о ставках других пользователей участникам не показываются.',
    'Размещение и получатели данных: ' + config.location + '.',
    'Сроки хранения: ' + config.retention + '.',
    'Запросить сведения о своих данных, уточнение, прекращение обработки или отзыв согласия можно по указанному адресу. В личном кабинете доступен отзыв согласия и прекращение доступа к турниру. Оператор рассматривает запрос с учётом предусмотренных законом оснований хранения.'
  ].join('\n\n');
  const consent = [
    'Согласие на обработку персональных данных',
    'Я даю оператору ' + config.operator + ' (' + config.contact + ') согласие на обработку моих персональных данных для регистрации и участия в турнире «' + title + '».',
    'Данные — ФИО, данные аккаунта и сеансов, сведения об участии, рейтинге, результатах, виртуальных очках и ставках. Разрешаю их сбор, запись, систематизацию, хранение, уточнение, использование, предоставление доступа в указанном ниже объёме, блокирование, удаление и уничтожение с использованием информационной системы.',
    'ФИО, рейтинг и результаты могут быть доступны организатору и подтверждённым участникам этого турнира. Открытая публикация не предусмотрена. Сведения о ставках доступны владельцу аккаунта и оператору при необходимости управления сервисом.',
    'Размещение и получатели данных: ' + config.location + '.',
    'Срок хранения: ' + config.retention + '. Согласие можно отозвать в кабинете или по адресу ' + config.contact + '. Отзыв прекращает доступ к турниру. При наличии иных законных оснований оператор может продолжить необходимую обработку.'
  ].join('\n\n');
  return { policy, consent, version: hash(policy + '\n' + consent) };
}

export function privacyStore(store) {
  if (stores.has(store)) return stores.get(store);
  const db = store.db;
  db.exec(
    'CREATE TABLE IF NOT EXISTS privacy_invites (' +
    'id INTEGER PRIMARY KEY AUTOINCREMENT, target_key TEXT NOT NULL, target_name TEXT NOT NULL,' +
    'token_hash TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL, used_at TEXT, revoked_at TEXT);' +
    'CREATE TABLE IF NOT EXISTS privacy_shared_invites (' +
    'id INTEGER PRIMARY KEY AUTOINCREMENT, token_hash TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL, revoked_at TEXT);' +
    'CREATE TABLE IF NOT EXISTS privacy_members (' +
    'user_id INTEGER PRIMARY KEY REFERENCES users(id), invite_id INTEGER REFERENCES privacy_invites(id),' +
    'approved_at TEXT NOT NULL, revoked_at TEXT);' +
    'CREATE TABLE IF NOT EXISTS privacy_consents (' +
    'id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id),' +
    'version TEXT NOT NULL, document TEXT NOT NULL, policy TEXT NOT NULL DEFAULT \'\', accepted_at TEXT NOT NULL, withdrawn_at TEXT);' +
    'CREATE INDEX IF NOT EXISTS privacy_consents_user ON privacy_consents(user_id,version);'
  );
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  if (!all('PRAGMA table_info(privacy_consents)').some(c => c.name==='policy'))
    db.exec("ALTER TABLE privacy_consents ADD COLUMN policy TEXT NOT NULL DEFAULT ''");
  const transaction = fn => {
    db.exec('BEGIN IMMEDIATE');
    try { const result = fn(); db.exec('COMMIT'); return result; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  };
  const hasAccess = (userId, version) => !!version && !!get(
    'SELECT 1 FROM privacy_members m JOIN privacy_consents c ON c.user_id=m.user_id ' +
    'WHERE m.user_id=? AND m.revoked_at IS NULL AND c.version=? AND c.withdrawn_at IS NULL LIMIT 1',
    userId, version
  );
  const isMember = userId => !!get('SELECT 1 FROM privacy_members WHERE user_id=? AND revoked_at IS NULL', userId);
  function issueInvite(rawName) {
    const name = validName(rawName), token = randomToken(), time = now();
    const id = Number(run(
      'INSERT INTO privacy_invites(target_key,target_name,token_hash,created_at) VALUES(?,?,?,?)',
      nameKey(name), name, hash(token), time
    ).lastInsertRowid);
    return { id, token };
  }
  function inviteFor(token, name) {
    if (typeof token !== 'string' || token.length > 100) throw new AppError('Неверное приглашение.', 403);
    const invite = get(
      'SELECT * FROM privacy_invites WHERE token_hash=? AND used_at IS NULL AND revoked_at IS NULL', hash(token)
    );
    if (!invite || invite.target_key !== nameKey(name))
      throw new AppError('Приглашение недействительно или выдано для другого имени.', 403);
    return invite;
  }
  function isSharedInvite(token) {
    return typeof token === 'string' && token.length === 32 && !!get(
      'SELECT 1 FROM privacy_shared_invites WHERE token_hash=? AND revoked_at IS NULL', hash(token)
    );
  }
  function issueSharedInvite() {
    return transaction(() => {
      const token = randomToken(), time = now();
      run('UPDATE privacy_shared_invites SET revoked_at=? WHERE revoked_at IS NULL', time);
      const id = Number(run('INSERT INTO privacy_shared_invites(token_hash,created_at) VALUES(?,?)',
        hash(token), time).lastInsertRowid);
      return { id, token };
    });
  }
  function revokeSharedInvite(id) {
    if (!run('UPDATE privacy_shared_invites SET revoked_at=? WHERE id=? AND revoked_at IS NULL', now(), id).changes)
      throw new AppError('Активная ссылка не найдена.', 404);
  }
  function checkConsent(input, docs) {
    if (!docs || input.consent !== true || input.version !== docs.version)
      throw new AppError('Откройте актуальный текст согласия и подтвердите его.', 409);
  }
  function grant(userId, invite, docs) {
    const time = now();
    if (invite) {
      const updated = run(
        'UPDATE privacy_invites SET used_at=? WHERE id=? AND used_at IS NULL AND revoked_at IS NULL', time, invite.id
      );
      if (updated.changes !== 1) throw new AppError('Приглашение уже использовано.', 409);
      run(
        'UPDATE privacy_invites SET revoked_at=? WHERE target_key=? AND id<>? AND used_at IS NULL AND revoked_at IS NULL',
        time, invite.target_key, invite.id
      );
    }
    run(
      'INSERT INTO privacy_members(user_id,invite_id,approved_at,revoked_at) VALUES(?,?,?,NULL) ' +
      'ON CONFLICT(user_id) DO UPDATE SET invite_id=excluded.invite_id,approved_at=excluded.approved_at,revoked_at=NULL',
      userId, invite?.id ?? get('SELECT invite_id FROM privacy_members WHERE user_id=?', userId)?.invite_id ?? null, time
    );
    run('INSERT INTO privacy_consents(user_id,version,document,policy,accepted_at) VALUES(?,?,?,?,?)',
      userId, docs.version, docs.consent, docs.policy, time);
  }
  function register(input, docs) {
    checkConsent(input, docs);
    const name = validName(input.name), invite = isSharedInvite(input.invite) ? null : inviteFor(input.invite, name);
    return store.register(name, id => grant(id, invite, docs));
  }
  function join(userId, input, docs) {
    checkConsent(input, docs);
    return transaction(() => {
      const user = get('SELECT * FROM users WHERE id=?', userId);
      if (!user) throw new AppError('Войдите в аккаунт.', 401);
      const member = get('SELECT * FROM privacy_members WHERE user_id=? AND revoked_at IS NULL', userId);
      const previous = get('SELECT * FROM privacy_members WHERE user_id=?', userId);
      if (!member && previous?.revoked_at && isSharedInvite(input.invite))
        throw new AppError('Доступ закрыт. Обратитесь к организатору за личным приглашением.', 403);
      const invite = member || isSharedInvite(input.invite) ? null : inviteFor(input.invite, user.name);
      if (hasAccess(userId, docs.version)) throw new AppError('Согласие уже сохранено.', 409);
      grant(userId, invite, docs);
    });
  }
  function withdraw(userId) {
    return transaction(() => {
      const time = now();
      run('UPDATE privacy_consents SET withdrawn_at=? WHERE user_id=? AND withdrawn_at IS NULL', time, userId);
      run('UPDATE privacy_members SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL', time, userId);
      const user = get('SELECT name_key FROM users WHERE id=?', userId);
      if (user) run(
        'UPDATE privacy_invites SET revoked_at=? WHERE target_key=? AND used_at IS NULL AND revoked_at IS NULL',
        time, user.name_key
      );
    });
  }
  function revokeInvite(id) {
    if (!run('UPDATE privacy_invites SET revoked_at=? WHERE id=? AND used_at IS NULL AND revoked_at IS NULL', now(), id).changes)
      throw new AppError('Активное приглашение не найдено.', 404);
  }
  function deleteInvite(id, confirmed) {
    return transaction(() => {
      if (confirmed!==true) throw new AppError('Подтвердите удаление приглашения.');
      if (!get('SELECT 1 FROM privacy_invites WHERE id=?',id)) throw new AppError('Приглашение не найдено.',404);
      run('UPDATE privacy_members SET invite_id=NULL WHERE invite_id=?',id);
      run('DELETE FROM privacy_invites WHERE id=?',id);
    });
  }
  function revokeMember(id) {
    return transaction(() => {
      if (!run('UPDATE privacy_members SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL', now(), id).changes)
        throw new AppError('Активный доступ не найден.', 404);
      run('DELETE FROM sessions WHERE user_id=?', id);
    });
  }
  function summary(version) {
    return {
      sharedInvite: get('SELECT id,created_at AS createdAt FROM privacy_shared_invites WHERE revoked_at IS NULL ORDER BY id DESC LIMIT 1') || null,
      invites: all('SELECT id,target_name AS name,created_at AS createdAt,used_at AS usedAt,revoked_at AS revokedAt ' +
        'FROM privacy_invites ORDER BY id DESC LIMIT 200'),
      records: all('SELECT c.id,u.name,c.version,c.accepted_at AS acceptedAt,c.withdrawn_at AS withdrawnAt ' +
        'FROM privacy_consents c JOIN users u ON u.id=c.user_id ORDER BY c.id DESC LIMIT 200'),
      members: all(
        'SELECT u.id,u.name,m.approved_at AS approvedAt,m.revoked_at AS revokedAt,' +
        '(SELECT c.id FROM privacy_consents c WHERE c.user_id=u.id ORDER BY c.id DESC LIMIT 1) AS consentId,' +
        '(SELECT c.accepted_at FROM privacy_consents c WHERE c.user_id=u.id ORDER BY c.id DESC LIMIT 1) AS acceptedAt,' +
        '(SELECT c.withdrawn_at FROM privacy_consents c WHERE c.user_id=u.id ORDER BY c.id DESC LIMIT 1) AS withdrawnAt ' +
        'FROM users u LEFT JOIN privacy_members m ON m.user_id=u.id ORDER BY u.name'
      ).map(m => ({ ...m, active: hasAccess(m.id, version) }))
    };
  }
  function consentRecord(id) {
    const row = get('SELECT c.*,u.name FROM privacy_consents c JOIN users u ON u.id=c.user_id WHERE c.id=?', id);
    if (!row) throw new AppError('Запись согласия не найдена.', 404);
    return row;
  }
  function redactState(state, version) {
    const permitted = new Set(all(
      'SELECT DISTINCT u.name_key FROM users u JOIN privacy_members m ON m.user_id=u.id ' +
      'JOIN privacy_consents c ON c.user_id=u.id WHERE m.revoked_at IS NULL AND c.withdrawn_at IS NULL AND c.version=?',
      version
    ).map(r => r.name_key));
    const unconfirmed = new Set(state.players.filter(p => !permitted.has(nameKey(p.name))).map(p => nameKey(p.name)));
    const revoked = new Set(all(
      'SELECT u.name_key FROM users u JOIN privacy_members m ON m.user_id=u.id WHERE m.revoked_at IS NOT NULL'
    ).map(r => r.name_key));
    const hidden = new Map(state.players.filter(p => unconfirmed.has(nameKey(p.name)) && revoked.has(nameKey(p.name)))
      .map(p => [nameKey(p.name), 'Игрок №' + p.id]));
    state.ratingHistory = state.ratingHistory.filter(r => !unconfirmed.has(nameKey(r.name)));
    const visit = value => {
      if (typeof value === 'string') return hidden.get(nameKey(value)) || value;
      if (Array.isArray(value)) return value.map(visit);
      if (!value || typeof value !== 'object') return value;
      const copy = Object.fromEntries(Object.entries(value).map(([k, v]) => [k, visit(v)]));
      if (typeof value.name === 'string' && unconfirmed.has(nameKey(value.name)) && 'effectiveRating' in value) {
        copy.rating = null;
        copy.effectiveRating = null;
        copy.ratedMatches = 0;
        delete copy.previousRating;
      }
      return copy;
    };
    return visit(state);
  }
  const result = { hasAccess, isMember, issueInvite, issueSharedInvite, revokeSharedInvite, register, join, withdraw, revokeInvite, deleteInvite, revokeMember, summary, consentRecord, redactState };
  stores.set(store, result);
  return result;
}
