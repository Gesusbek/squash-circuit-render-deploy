import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, extname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { AppError, hashPassword, verifyPassword, randomToken } from './store.mjs';
import { createPlatform } from './platform.mjs';
import { parseLanCidr } from './network.mjs';
import { privacyStore, privacyDocuments, privacyConfiguration, savePrivacyConfiguration } from './privacy.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const files = new Map([
  ['/', 'portal.html'], ['/index.html', 'portal.html'], ['/app.js', 'app.js'], ['/portal.js','portal.js'],
  ['/access.js','access.js'],
  ['/styles.css', 'styles.css'], ['/favicon.svg', 'favicon.svg'], ['/balance.js', 'balance.js'], ['/courts.js', 'courts.js']
]);
const mime = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8', '.svg':'image/svg+xml' };
const cookieName = 'pool_session';
const adminCookieName = 'pool_admin_session';
function cookieToken(req, name) {
  const cookie = (req.headers.cookie ?? '').split(';').map(x => x.trim())
    .find(x => x.startsWith(name+'='));
  return cookie?.slice(name.length+1) ?? '';
}
async function readJson(req) {
  if (!(req.headers['content-type'] ?? '').toLowerCase().startsWith('application/json'))
    throw new AppError('Ожидается JSON.', 415);
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 65536) throw new AppError('Слишком большой запрос.', 413);
    chunks.push(chunk);
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
    return body;
  } catch { throw new AppError('Некорректный JSON.'); }
}
export function createApp({ dbPath = ':memory:', adminPassword, secureCookies = false, publicOrigin = '', lanCidr = '',
  persist = null, onPersistenceError = null, privacyMode = true,
  collectionEnabled = process.env.PERSONAL_DATA_COLLECTION_ENABLED !== '0' } = {}) {
  const lan=lanCidr ? parseLanCidr(lanCidr) : null;
  if (lan && publicOrigin) throw new Error('LAN_CIDR нельзя использовать вместе с PUBLIC_ORIGIN.');
  if (dbPath !== ':memory:') mkdirSync(dirname(dbPath), { recursive:true });
  if (adminPassword && (typeof adminPassword !== 'string' || adminPassword.length < 8 || adminPassword.length > 200)) {
    throw new Error('ADMIN_PASSWORD должен содержать от 8 до 200 символов.');
  }
  const platform=createPlatform(dbPath), store=platform.tournament('main').store;
  let generatedAdminPassword = null;
  const existingHash = platform.setting('admin_hash');
  if (!existingHash || (adminPassword && !verifyPassword(adminPassword, existingHash))) {
    const password = adminPassword || randomToken();
    platform.setSetting('admin_hash', hashPassword(password));
    platform.resetAdminSessions();
    if (!adminPassword) generatedAdminPassword = password;
  }
  const allowedOrigin = publicOrigin ? new URL(publicOrigin).origin : '';
  const secure = secureCookies || allowedOrigin.startsWith('https://');
  const attempts = new Map();
  function rateLimit(req, kind, max) {
    const now = Date.now(), key = kind+':'+req.socket.remoteAddress;
    let entry = attempts.get(key);
    if (!entry || entry.until <= now) { entry = { count:0, until:now+600000 }; attempts.set(key, entry); }
    if (++entry.count > max) throw new AppError('Слишком много попыток. Попробуйте позже.', 429);
    if (attempts.size > 10000) for (const [k,v] of attempts) if (v.until <= now) attempts.delete(k);
  }
  let storageFailed=false;
  const handleRequest=async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    const send = async (status, data) => {
      if (persist && status<400 && ['POST','PUT'].includes(req.method)) {
        try { await persist(); }
        catch (error) {
          storageFailed=true;
          console.error('Не удалось сохранить облачные данные.',error.code || '');
          res.writeHead(503, { 'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store' });
          res.end(JSON.stringify({error:'Хранилище временно недоступно. Проверьте состояние после переподключения.'}));
          onPersistenceError?.(error);
          return;
        }
      }
      res.writeHead(status, { 'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store' });
      res.end(JSON.stringify(data));
    };
    if (storageFailed) return send(503,{error:'Хранилище временно недоступно.'});
    const setSession = (name, token, expire = false) => {
      const previous=res.getHeader('Set-Cookie') || [];
      const cookies=Array.isArray(previous) ? previous : [previous];
      res.setHeader('Set-Cookie',[...cookies,
        name+'='+token+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+(expire ? 0 : 604800)+(secure ? '; Secure' : '')]);
    };
    const serve = name => {
      res.writeHead(200,{ 'Content-Type':mime[extname(name)], 'Cache-Control':'no-cache' });
      res.end(readFileSync(join(root,'public',name)));
    };
    try {
      if (lan && (!lan.allows(req.socket.remoteAddress) || !lan.allowsHost(req.headers.host)))
        throw new AppError('Доступ разрешён только из локальной сети турнира.',403);
      const rawPath=new URL(req.url,'http://localhost').pathname;
      const scoped=rawPath.match(/^\/t\/([A-Za-z0-9_-]+)(\/.*)?$/);
      const tournamentId=scoped ? scoped[1] : 'main';
      if (scoped) platform.info(tournamentId);
      if (scoped && !scoped[2] && req.method==='GET') {
        res.writeHead(308,{Location:'/t/'+tournamentId+'/'}); res.end(); return;
      }
      const path=scoped ? scoped[2] || '/' : rawPath;
      if (req.method==='GET' && !scoped && files.has(path)) return serve(files.get(path));
      const store=platform.tournament(tournamentId).store;
      const userCookie=tournamentId==='main' ? cookieName : cookieName+'_'+tournamentId;
      const userToken=cookieToken(req,userCookie), adminToken=cookieToken(req,adminCookieName);
      const userSession=store.session(userToken);
      const userAuth=userSession?.role==='user' ? userSession : null;
      const legacyAdmin=tournamentId==='main' ? platform.adminSession(userToken) : null;
      const explicitAdmin=platform.adminSession(adminToken);
      const adminAuth=explicitAdmin || legacyAdmin;
      const privacy=privacyMode ? privacyStore(store) : null;
      const documents=privacyMode ? privacyDocuments(platform,tournamentId) : null;
      const ready=!!(collectionEnabled && documents);
      const playerAccess=!!(userAuth && ready && privacy?.hasAccess(userAuth.user_id,documents.version));
      if (privacyMode && scoped && req.method==='GET' && path==='/access') return serve('access.html');
      if (req.method==='GET' && scoped && ['/', '/index.html'].includes(path)) {
        if (privacyMode && !adminAuth && !playerAccess) return serve('access.html');
        return serve('index.html');
      }
      const phoneUrl=adminAuth && lan ? 'http://'+lan.address+':'+req.socket.localPort+
        (scoped ? '/t/'+tournamentId+'/' : '/') : null;
      if (!scoped && req.method==='GET' && path==='/api/platform/state')
        return send(200,{admin:!!adminAuth,tournaments:!privacyMode || adminAuth ? platform.list() : [],
          closed:privacyMode,network:phoneUrl?{phoneUrl}:null});
      if (privacyMode && req.method==='GET' && path==='/api/access')
        return send(200,{enabled:!!collectionEnabled,configured:!!documents,ready,signedIn:!!userAuth,
          member:!!userAuth && privacy.isMember(userAuth.user_id),hasAccess:playerAccess,admin:!!adminAuth,documents});
      const consentRecord=privacyMode && path.match(/^\/api\/admin\/privacy\/consents\/(\d+)$/);
      if (consentRecord && req.method==='GET') {
        if (!adminAuth) throw new AppError('Войдите как организатор.',403);
        return send(200,privacy.consentRecord(Number(consentRecord[1])));
      }
      if (req.method === 'GET' && path === '/api/state') {
        if (privacyMode && !adminAuth && !playerAccess)
          throw new AppError('Войдите по приглашению.',401);
        const state=store.state(userAuth,!!adminAuth);
        state.network=phoneUrl ? {phoneUrl} : null;
        state.closed=privacyMode;
        if (privacyMode && adminAuth) state.privacy={enabled:!!collectionEnabled,configured:!!documents,
          configuration:privacyConfiguration(platform),...privacy.summary(documents?.version)};
        if (privacyMode && !adminAuth) return send(200,privacy.redactState(state,documents.version));
        return send(200,state);
      }
      if (!['POST','PUT'].includes(req.method) || !path.startsWith('/api/')) throw new AppError('Страница не найдена.', 404);
      if (req.headers.origin) {
        let origin;
        try { origin = new URL(req.headers.origin); } catch { throw new AppError('Недопустимый источник.', 403); }
        if (allowedOrigin ? origin.origin !== allowedOrigin : origin.host !== req.headers.host)
          throw new AppError('Недопустимый источник.', 403);
      }
      const body = await readJson(req);
      if (privacyMode && !adminAuth && !playerAccess &&
          !['/api/login','/api/register','/api/logout','/api/admin/login','/api/access/join','/api/access/withdraw'].includes(path) &&
          !(!scoped && ['/api/platform/login','/api/platform/logout'].includes(path)))
        throw new AppError('Войдите по приглашению.',401);
      const user = () => {
        if (!userAuth) throw new AppError('Войдите как участник.', 401);
        if (privacyMode && !playerAccess) throw new AppError('Подтвердите доступ к турниру.',403);
        return userAuth.user_id;
      };
      const admin = () => { if (!adminAuth) throw new AppError('Войдите как организатор.', 403); };
      const signIn = (role, id = null) => {
        if (role==='admin') {
          if (explicitAdmin) platform.logoutAdmin(adminToken);
          if (legacyAdmin) {
            if (userToken!==adminToken) platform.logoutAdmin(userToken);
            setSession(userCookie,'',true);
          }
          setSession(adminCookieName,platform.createAdminSession());
        } else {
          if (legacyAdmin && !explicitAdmin) setSession(adminCookieName,userToken);
          else if (legacyAdmin && userToken!==adminToken) platform.logoutAdmin(userToken);
          else if (!legacyAdmin) store.logout(userToken);
          setSession(userCookie,store.createSession('user',id));
        }
      };
      if (!scoped && path==='/api/platform/login' && req.method==='POST') {
        rateLimit(req,'admin',30);
        if (typeof body.password!=='string' || body.password.length>200 ||
          !verifyPassword(body.password,platform.setting('admin_hash'))) throw new AppError('Неверный пароль.',401);
        signIn('admin'); return send(200,{ok:true});
      }
      if (!scoped && path==='/api/platform/logout' && req.method==='POST') {
        if (explicitAdmin) platform.logoutAdmin(adminToken);
        if (legacyAdmin) { platform.logoutAdmin(userToken); setSession(userCookie,'',true); }
        setSession(adminCookieName,'',true); return send(200,{ok:true});
      }
      if (!scoped && path==='/api/platform/tournaments' && req.method==='POST') {
        admin(); return send(201,platform.create(body.title));
      }
      const rename=!scoped && path.match(/^\/api\/platform\/tournaments\/([A-Za-z0-9_-]+)$/);
      if (rename && req.method==='PUT') {
        admin(); return send(200,platform.rename(rename[1],body.title));
      }
      if (req.method === 'POST' && path === '/api/register') {
        rateLimit(req, 'register', 100);
        if (privacyMode && !ready) throw new AppError('Регистрация временно недоступна.',503);
        const result = privacyMode ? privacy.register(body,documents) : store.register(body.name);
        signIn('user', result.id);
        return send(200, { ok:true, code:result.code });
      }
      if (req.method === 'POST' && path === '/api/login') {
        rateLimit(req, 'login', 40);
        if (privacyMode && !ready) throw new AppError('Доступ участников временно недоступен.',503);
        if (typeof body.code !== 'string' || body.code.length > 200) throw new AppError('Неверное ФИО или код доступа.', 401);
        signIn('user', store.loginUser(body.name, body.code));
        return send(200, { ok:true });
      }
      if (privacyMode && req.method==='POST' && path==='/api/access/join') {
        if (!ready) throw new AppError('Доступ участников временно недоступен.',503);
        if (!userAuth) throw new AppError('Сначала войдите в аккаунт.',401);
        privacy.join(userAuth.user_id,body,documents);
        return send(200,{ok:true});
      }
      if (privacyMode && req.method==='POST' && path==='/api/access/withdraw') {
        if (!userAuth) throw new AppError('Сначала войдите в аккаунт.',401);
        privacy.withdraw(userAuth.user_id);
        return send(200,{ok:true});
      }
      if (req.method === 'POST' && path === '/api/admin/login') {
        rateLimit(req, 'admin', 30);
        if (typeof body.password !== 'string' || body.password.length > 200 ||
          !verifyPassword(body.password, platform.setting('admin_hash'))) throw new AppError('Неверный пароль.', 401);
        signIn('admin');
        return send(200, { ok:true });
      }
      if (req.method === 'POST' && path === '/api/logout') {
        const role=body.role ?? 'all';
        if (!['all','user','admin'].includes(role)) throw new AppError('Некорректный выход.');
        if (role==='all' || role==='admin') {
          if (explicitAdmin) platform.logoutAdmin(adminToken);
          if (legacyAdmin) { platform.logoutAdmin(userToken); setSession(userCookie,'',true); }
          setSession(adminCookieName,'',true);
        }
        if (role==='all' || role==='user') {
          if (userAuth) { store.logout(userToken); setSession(userCookie,'',true); }
          else if (role==='all' && !legacyAdmin) setSession(userCookie,'',true);
        }
        return send(200, { ok:true });
      }
      if (req.method === 'POST' && path === '/api/bets') {
        store.placeBet(user(), body.matchId, body.playerId, body.stake);
        return send(200, { ok:true });
      }
      const report = path.match(/^\/api\/matches\/(\d+)\/report$/);
      if (req.method === 'POST' && report) {
        store.submitReport(user(),Number(report[1]),body.gameScores);
        return send(200,{ok:true});
      }
      if (path.startsWith('/api/admin/')) {
        admin();
        if (privacyMode && path==='/api/admin/privacy/settings' && req.method==='PUT') {
          if (!collectionEnabled) throw new AppError('Сначала настройте размещение данных.',503);
          savePrivacyConfiguration(platform,body);
          return send(200,{ok:true});
        }
        if (privacyMode && path==='/api/admin/privacy/invites' && req.method==='POST') {
          if (!ready) throw new AppError('Сначала настройте обработку данных.',503);
          return send(201,privacy.issueInvite(body.name));
        }
        if (privacyMode && path==='/api/admin/privacy/shared-invites' && req.method==='POST') {
          if (!ready) throw new AppError('Сначала настройте обработку данных.',503);
          return send(201,privacy.issueSharedInvite());
        }
        const revokeShared=privacyMode && path.match(/^\/api\/admin\/privacy\/shared-invites\/(\d+)\/revoke$/);
        if (revokeShared && req.method==='POST') {
          privacy.revokeSharedInvite(Number(revokeShared[1])); return send(200,{ok:true});
        }
        const revokeInvite=privacyMode && path.match(/^\/api\/admin\/privacy\/invites\/(\d+)\/revoke$/);
        if (revokeInvite && req.method==='POST') {
          privacy.revokeInvite(Number(revokeInvite[1])); return send(200,{ok:true});
        }
        const deleteInvite=privacyMode && path.match(/^\/api\/admin\/privacy\/invites\/(\d+)\/delete$/);
        if (deleteInvite && req.method==='POST') {
          privacy.deleteInvite(Number(deleteInvite[1]),body.confirmed); return send(200,{ok:true});
        }
        const revokeMember=privacyMode && path.match(/^\/api\/admin\/privacy\/members\/(\d+)\/revoke$/);
        if (revokeMember && req.method==='POST') {
          privacy.revokeMember(Number(revokeMember[1])); return send(200,{ok:true});
        }
        if (req.method === 'POST' && path === '/api/admin/courts') {
          store.saveCourtSchedule(body.schedule,body.revision);
          return send(200,{ok:true});
        }
        if (req.method === 'POST' && path === '/api/admin/groups/preview')
          return send(200,store.previewGroupEdit(body.layout));
        if (req.method === 'POST' && path === '/api/admin/groups/apply') {
          store.applyGroupEdit(body.layout,body.revision,body.confirmed);
          return send(200,{ok:true});
        }
        if (req.method === 'POST' && path === '/api/admin/players/replace/preview')
          return send(200,store.previewPlayerReplacement(body.playerId,body.name,body.rating));
        if (req.method === 'POST' && path === '/api/admin/players/replace/apply') {
          store.applyPlayerReplacement(body.playerId,body.name,body.rating,body.revision,body.confirmed);
          return send(200,{ok:true});
        }
        if (req.method === 'POST' && path === '/api/admin/bets/reset-preview')
          return send(200,store.previewBetReset());
        if (req.method === 'POST' && path === '/api/admin/bets/reset')
          return send(200,store.resetBets(body.revision,body.confirmed));
        if (req.method === 'PUT' && path === '/api/admin/config') {
          if (!Array.isArray(body.players) || body.players.some(p => !p || typeof p !== 'object'))
            throw new AppError('Некорректный список игроков.');
          store.saveConfig(body); platform.rename(tournamentId,body.title); return send(200, { ok:true });
        }
        if (req.method === 'POST' && path === '/api/admin/generate') {
          store.generate(); return send(200, { ok:true });
        }
        const match = path.match(/^\/api\/admin\/matches\/(\d+)\/(start|resolve|result|correct-result|close-bets|reopen-bets)$/);
        if (req.method === 'POST' && match) {
          const id = Number(match[1]);
          if (match[2] === 'start') store.startMatch(id);
          else if (match[2] === 'resolve') store.resolveReport(id,body.userId);
          else if (match[2] === 'result') store.enterResult(id,body.gameScores);
          else if (match[2] === 'correct-result') store.correctResult(id,body.gameScores,body.revision);
          else store.setBettingOpen(id,match[2] === 'reopen-bets');
          return send(200, { ok:true });
        }
        const reset = path.match(/^\/api\/admin\/users\/(\d+)\/reset-code$/);
        if (req.method === 'POST' && reset) return send(200, { ok:true, code:store.resetUserCode(Number(reset[1])) });
        const deleteUser=path.match(/^\/api\/admin\/users\/(\d+)\/(delete-preview|delete)$/);
        if (deleteUser && req.method==='POST') {
          const id=Number(deleteUser[1]);
          if (deleteUser[2]==='delete-preview') return send(200,store.previewUserDeletion(id));
          store.deleteUser(id,body.revision,body.confirmed); return send(200,{ok:true});
        }
        const verify = path.match(/^\/api\/admin\/users\/(\d+)\/verify$/);
        if (req.method === 'POST' && verify) {
          store.verifyUser(Number(verify[1]),body.verified);
          return send(200,{ok:true});
        }
      }
      throw new AppError('Действие не найдено.', 404);
    } catch (error) {
      if (!error.status) console.error(error);
      if (!res.headersSent) await send(error.status ?? 500, { error:error.status ? error.message : 'Внутренняя ошибка сервера.' });
    }
  };
  // Cloud checkpoints and requests must be ordered together, including reads.
  let queue=Promise.resolve();
  const server=createServer((req,res)=>{
    if (!persist) { void handleRequest(req,res); return; }
    const task=queue.then(()=>handleRequest(req,res));
    queue=task.catch(()=>{});
  });
  if (persist) { server.requestTimeout=15000; server.headersTimeout=10000; }
  return { server, store, platform, generatedAdminPassword, close:() => new Promise(resolve => server.close(() => { platform.close(); resolve(); })) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const lanCidr=process.env.LAN_CIDR || '';
  const app = createApp({
    dbPath:process.env.DB_PATH || join(root, 'data', 'tournament.sqlite'),
    adminPassword:process.env.ADMIN_PASSWORD,
    secureCookies:process.env.SECURE_COOKIES === '1',
    publicOrigin:process.env.PUBLIC_ORIGIN || '', lanCidr
  });
  const port = Number(process.env.PORT || 3000), host = process.env.HOST || (lanCidr ? '0.0.0.0' : '127.0.0.1');
  app.server.listen(port, host, () => {
    if (lanCidr) {
      console.log(`Турнир на компьютере — http://127.0.0.1:${port}`);
      console.log(`Ссылка для телефона — http://${parseLanCidr(lanCidr).address}:${port}`);
    } else if (host === '0.0.0.0') {
      console.log(`Турнирный пул на этом компьютере — http://127.0.0.1:${port}`);
      for (const [name, addresses] of Object.entries(networkInterfaces()))
        for (const address of addresses ?? [])
          if (!address.internal && address.family === 'IPv4')
            console.log(`Доступ по сети (${name}) — http://${address.address}:${port}`);
    } else console.log(`Турнирный пул: http://${host}:${port}`);
    if (app.generatedAdminPassword) {
      console.log('Пароль организатора (сохраните его): '+app.generatedAdminPassword);
      console.log('Для смены пароля задайте ADMIN_PASSWORD при запуске.');
    }
  });
  for (const signal of ['SIGINT','SIGTERM']) process.on(signal, async () => { await app.close(); process.exit(0); });
}
