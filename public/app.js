import { balanceSubgroups } from './balance.js';
import { autoCourtSchedule, courtIssues, courtTime, validCourtSettings, MAX_COURT_SLOT } from './courts.js';

const icons = {
  grid:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  matches:'<path d="M4 5h16v5H4zM4 14h16v5H4zM7 7.5h2M7 16.5h2M16 7.5h1M16 16.5h1"/>',
  bracket:'<rect x="2.5" y="3" width="6" height="5" rx="1.4"/><rect x="2.5" y="16" width="6" height="5" rx="1.4"/><rect x="15.5" y="9.5" width="6" height="5" rx="1.4"/><path d="M8.5 5.5h3v13h-3m3-6.5h4"/>',
  ticket:'<path d="M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v3a2 2 0 0 0 0 4v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-3a2 2 0 0 0 0-4zM14 5v3m0 3v2m0 3v3"/>',
  settings:'<circle cx="12" cy="12" r="3"/><path d="m9 3-.8 2.4-2.2 1L3.7 5.6 2 8.5l1.8 1.8v2.5L2 14.6l1.7 2.9 2.3-.8 2.2 1L9 20.5h3.5l.8-2.8 2.2-1 2.4.8 1.7-2.9-1.8-1.8v-2.5l1.8-1.8-1.7-2.9-2.4.8-2.2-1L12.5 3z" transform="translate(1 0)"/>',
  users:'<circle cx="9" cy="8" r="3.2"/><path d="M2.8 20v-1.3a6.2 6.2 0 0 1 12.4 0V20zM16 5.1a3.2 3.2 0 0 1 0 6.2m1.4 3.1a5.6 5.6 0 0 1 3.8 5.3V20h-3"/>',
  trophy:'<path d="M7 3h10v6a5 5 0 0 1-10 0zM7 5H3v2a4 4 0 0 0 4 4m10-6h4v2a4 4 0 0 1-4 4m-5 3v5m-4 2h8m-7-2h6"/>',
  coins:'<ellipse cx="9" cy="6" rx="6" ry="3"/><path d="M3 6v4c0 1.7 2.7 3 6 3m-6-3v4c0 1.7 2.7 3 6 3m-6-3v3c0 1.7 2.7 3 6 3"/><ellipse cx="16" cy="13" rx="5" ry="2.7"/><path d="M11 13v5c0 1.5 2.2 2.7 5 2.7s5-1.2 5-2.7v-5"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>',
  chevron:'<path d="m9 6 6 6-6 6"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  menu:'<path d="M3 6h18M3 12h18M3 18h18"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9h.01"/>',
  plus:'<path d="M12 4v16M4 12h16"/>',
  trash:'<path d="M4 7h16M9 7V4h6v3m-9 0 1 14h10l1-14M10 10v8m4-8v8"/>',
  lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>',
  check:'<path d="m4 12 5 5L20 6"/>',
  copy:'<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h3"/>',
  logout:'<path d="M10 4H5v16h5m5-4 4-4-4-4m-6 4h10"/>'
};
const icon = (name) => '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">'+(icons[name] || '')+'</svg>';
const mark = '<svg viewBox="0 0 32 32" aria-hidden="true"><g fill="none" stroke="white" stroke-width="2" stroke-linecap="round"><ellipse cx="19" cy="10" rx="7" ry="9" transform="rotate(35 19 10)"/><path d="m14 17-9 12m10-15 9-12m-13 9 10-10m-9 8 9 7m-7-12 9 7"/></g><circle cx="26" cy="23" r="3" fill="white"/></svg>';
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = (n) => Number(n).toLocaleString('ru-RU');
const odd = (n) => Number(n).toFixed(2).replace('.', ',');
const key = (n) => String(n).normalize('NFKC').trim().replace(/\s+/gu,' ').toLocaleLowerCase('ru').replace(/ё/gu,'е');
const pages = { overview:['Обзор','grid'], matches:['Матчи и ставки','matches'], bracket:['Турнирная сетка','bracket'], courts:['Расписание кортов','matches'],
  ratings:['Рейтинг','trophy'], bets:['Мои ставки','ticket'], admin:['Кабинет организатора','settings'] };
const stageNames = { league:'Групповой этап', group:'Стыковые матчи', placement:'Итоговые места',
  division_league:'Круговой этап', lower_semi:'Стыки за 5–8 места',
  round16:'1/8 финала', quarter:'1/4 финала', semi:'1/2 финала', final:'Финал', third:'Матч за 3-е место' };
const statusNames = { open:'Приём ставок', closed:'Ставки закрыты', started:'Матч начался', finished:'Завершён', waiting:'Ожидание',
  pending:'Ожидает', won:'Выигрыш', lost:'Проигрыш', refunded:'Возвращено' };
const fmtName = (f) => f === 'divisions' ? 'По группам' : f === 'olympic' ? 'Олимпийский' : 'Круговой';
const modeNames = { split_placement:'2×4 · круговой со стыками за места',
  split_playoff:'2×4 · круговой и плей-офф', split_only:'2×4 · только круговой',
  round_robin:'Круговой на 8', olympic:'Олимпийский на 8' };
const poolCodes = ['A1','A2','B1','B2'];
const tournamentPath=(location.pathname || '').match(/^\/t\/([A-Za-z0-9_-]+)(?:\/|$)/)?.[1];
const apiPrefix=tournamentPath ? '/t/'+tournamentPath : '';
const defaultDivision = (mode = 'split_placement') => ({mode, thirdPlace:true, consolation:true});
const currentPage = () => Object.hasOwn(pages, location.hash.slice(1)) ? location.hash.slice(1) : 'overview';
let page = currentPage(), state = null, adminTab = 'config', draft = null, filter = 'open', search = '', adminFilter = 'active';
let matchGroup='all', matchSubgroup='all', matchRound='all', groupDraft=null, groupPreview=null, draggingPlayer=null;
let adminGroup='all', adminSubgroup='all', adminCourt='all', adminSearch='', adminLayout='schedule';
let courtDraft=null, courtDrag=null, courtFilter='all', courtVertical=false, courtZoom=100, courtList=false, courtExtra=0;
let menuOpen = false, modalContext = null, toastTimer, lastSnapshot = '';
const app = document.querySelector('#app'), dialog = document.querySelector('#dialog');

async function api(path, body, method = 'POST') {
  const res = await fetch(apiPrefix+path, body === undefined ? {cache:'no-store'} : {
    method, headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Не удалось выполнить действие.');
  return data;
}
async function refresh(renderPage = true) {
  const next = await api('/api/state');
  if (courtDraft && (!next.courtEditor || (!courtDraft.touched && courtDraft.revision!==next.courtEditor.revision)))
    courtDraft=null;
  if (groupDraft && (!next.groupEditor || groupDraft.pools.some(p=>!next.players.some(x=>x.id===p.id))))
    groupDraft=null;
  else if (groupDraft && !groupDraft.dirty) groupDraft=null;
  state = next;
  lastSnapshot = JSON.stringify(next);
  if (renderPage) render();
}
function toast(message) {
  const el = document.querySelector('#toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
}
function button(text, action, kind = 'secondary', ico = '', attrs = '') {
  return '<button type="button" class="btn btn-'+kind+'" data-action="'+action+'" '+attrs+'>'+
    (ico ? icon(ico) : '')+esc(text)+'</button>';
}
function navButton(id) {
  return '<button type="button" data-action="navigate" data-page="'+id+'" class="nav-button '+(page === id ? 'active' : '')+
    '" '+(page === id ? 'aria-current="page"' : '')+'>'+icon(pages[id][1])+esc(pages[id][0])+'</button>';
}
function shell(content) {
  const profile = state.me ? [state.me.name.slice(0,1).toLocaleUpperCase('ru'),state.me.name,
    state.admin?'Игрок и организатор':'Участник'] :
    state.admin ? ['О','Организатор','Управление турниром'] : ['?', 'Гость','Вход или регистрация'];
  return `<div class="shell ${menuOpen ? 'menu-open' : ''}">
    <aside class="sidebar" aria-label="Основная навигация">
      <div class="brand"><div class="brand-mark">${mark}</div><div><div class="brand-name">Squash Circuit</div><div class="brand-sub">ТУРНИРНЫЙ ПУЛ</div></div></div>
      <a class="portal-back" href="/">← Все турниры</a>
      <p class="nav-caption">Турнир</p><nav class="nav-list">${['overview','matches','bracket','courts','ratings','bets'].map(navButton).join('')}</nav>
      <div class="nav-sep"></div><p class="nav-caption">Управление</p><nav class="nav-list">${navButton('admin')}</nav>
      <div class="side-bottom"><div class="side-profile">
        <div class="profile-line"><div class="avatar">${esc(profile[0])}</div><div><div class="profile-name">${esc(profile[1])}</div><div class="profile-detail">${esc(profile[2])}</div></div></div>
        ${state.me ? '<button class="side-action" type="button" data-action="logout-user">Выйти как игрок</button>' :
          '<button class="side-action" type="button" data-action="auth-login">Войти как игрок</button>'}
        ${state.me ? '<button class="side-action" type="button" data-action="privacy-info">Персональные данные</button>' : ''}
        ${state.admin ? '<button class="side-action" type="button" data-action="logout-admin">Выйти из кабинета</button>' : ''}
      </div></div>
    </aside>
    <button class="scrim" data-action="menu-close" aria-label="Закрыть меню"></button>
    <div class="main-area"><header class="topbar">
      <div class="crumbs"><button class="icon-btn menu-toggle" type="button" data-action="menu-toggle" aria-label="Открыть меню">${icon('menu')}</button>
      <span>Турнир</span>${icon('chevron')}<strong>${esc(pages[page][0])}</strong></div>
      <div class="top-actions">${state.me ? '<div class="balance-chip">'+icon('coins')+fmt(state.me.balance)+' очк.</div>' : ''}
        ${state.admin ? '<div class="balance-chip">'+icon('lock')+'Организатор</div>' : ''}
        ${!state.me ? (state.admin ? button('Войти как игрок','auth-login','primary','user') :
          button('Войти','auth-login','secondary','user')+button('Регистрация','auth-register','primary')) : ''}</div>
    </header><main id="main" class="content" tabindex="-1">${content}</main></div>
  </div>`;
}
function statusBadge(s) { return '<span class="status '+esc(s)+'">'+esc(statusNames[s] || s)+'</span>'; }
function acceptingBets(m) { return m.status==='open' && m.bettingOpen!==false; }
function matchStatus(m) { return m.status==='open' && !acceptingBets(m) ? 'closed' : m.status; }
function empty(title, text, action = '', label = '') {
  return `<div class="empty"><div class="empty-art">${icon('bracket')}</div><h3>${esc(title)}</h3>
    <p>${esc(text)}</p>${action ? button(label,action,'primary','arrow') : ''}</div>`;
}
function metric(label, value, note, ico, color) {
  return `<div class="metric"><div class="metric-top"><span class="metric-label">${esc(label)}</span>
    <span class="metric-icon ${color}">${icon(ico)}</span></div><div class="metric-value">${esc(value)}</div><div class="metric-note">${esc(note)}</div></div>`;
}
function overview() {
  const t = state.tournament, open = state.matches.filter(acceptingBets);
  const finished = state.matches.filter(m => m.status === 'finished').length;
  const phase = !t.generated ? 'Подготовка турнира' : finished === state.matches.length ? 'Турнир завершён' : 'Турнир активен';
  return `<section class="hero"><div class="hero-copy"><div class="eyebrow">${phase}</div>
    <h1>${esc(t.title)}</h1><p>Сквош · BO3. Независимые группы, турнирная сетка и ставки на виртуальные очки.</p>
    <div class="hero-actions">${t.generated ? button('Смотреть матчи','go-matches','light','arrow') :
      button('Настроить турнир','go-admin','light','arrow')}
      ${button('Правила пула','rules','outline-light','info')}</div></div></section>
    <div class="metrics">
      ${metric('Игроки',state.players.length+' / 16','В составе турнира','users','')}
      ${metric('Матчи',state.matches.length,finished+' завершено','matches','teal')}
      ${metric('Формат',fmtName(t.format),'Система турнира','trophy','amber')}
      ${metric('Стартовые очки','1 000','При регистрации','coins','blue')}
    </div>
    <div class="overview-grid"><section class="panel">
      <div class="section-head"><h2>Матчи с приёмом ставок</h2><button class="text-link" data-action="go-matches" type="button">Все матчи ${icon('chevron')}</button></div>
      ${open.length ? '<div class="bet-list">'+open.slice(0,4).map(overviewMatch).join('')+'</div>' :
        empty('Пока нет открытых матчей',t.generated ? 'Новые матчи появятся по мере завершения предыдущих.' :
          'После настройки состава и жеребьёвки здесь появятся первые пары.',!t.generated ? 'go-admin' : '', 'Открыть кабинет')}
    </section>
    <section class="panel"><div class="section-head"><h2>Как работает пул</h2></div>
      <div class="rule-list">
        ${[['Регистрация','Укажите ФИО и получите 1 000 очков.'],['Выбор исхода','Выберите победителя и сумму от 50 очков.'],['Начисление','После матча выигрыш рассчитывается по коэффициенту.']].map((r,i) =>
          '<div class="rule"><span class="rule-number">0'+(i+1)+'</span><div><strong>'+esc(r[0])+'</strong><p>'+esc(r[1])+'</p></div></div>').join('')}
      </div><div class="form-actions"><button class="text-link" type="button" data-action="rules">Все правила ${icon('chevron')}</button></div>
    </section></div>`;
}
function overviewMatch(m) {
  return `<div class="bet-item"><div><strong>${esc(m.a.name)} · ${esc(m.b.name)}</strong>
    <p>Матч №${m.num} · ${esc(stageNames[m.stage])}</p></div>
    <button type="button" class="text-link" data-action="go-matches">${icon('chevron')}</button></div>`;
}
function heading(title, subtitle) {
  return '<div class="page-heading"><h1>'+esc(title)+'</h1><p>'+esc(subtitle)+'</p></div>';
}
function matchLabel(m) {
  const prefix = m.group && ['A','B'].includes(m.group) ? 'Группа '+m.group+' · ' : '';
  if (m.stage==='placement') return prefix+'За '+(m.slot*2-1)+'–'+(m.slot*2)+' места';
  if (m.stage==='group') return 'Группа '+m.group+' · за '+(m.slot*2-1)+'–'+(m.slot*2)+' места';
  if (m.stage==='league') return 'Подгруппа '+m.group+' · круг '+m.round;
  if (m.stage==='division_league') return prefix+'круг '+m.round;
  return prefix+stageNames[m.stage];
}
function matchCard(m, management = false) {
  const own = !!state.me && [m.a,m.b].some(p => p && key(p.name) === state.me.nameKey);
  const existing = state.myBets.find(b => b.matchId === m.id);
  const choices = [m.a,m.b].map((p,i) => {
    const name = p?.name ?? (i ? m.labelB : m.labelA);
    const winner = p && m.winnerId === p.id;
    const inner = '<span class="pick-name">'+esc(name)+(p ? '<span class="pick-rating">'+
      (p.rating == null ? 'Без рейтинга · расчёт '+fmt(p.effectiveRating) : 'Рейтинг '+fmt(p.rating))+'</span>' : '')+
      '</span>'+(m.odds ? '<span class="pick-odds"><span class="odd">×'+odd(m.odds[i])+'</span>'+
      '<small>≈ '+Math.round(100/m.odds[i])+'%</small></span>' : '');
    if (!management && acceptingBets(m))
      return '<button type="button" class="pick" data-action="bet" data-id="'+m.id+'" data-player="'+p.id+'" '+
        (own || existing ? 'disabled' : '')+'>'+inner+'</button>';
    return '<div class="pick '+(winner ? 'winner' : '')+'">'+inner+'</div>';
  }).join('');
  const notes = [];
  if (!management && own && acceptingBets(m)) notes.push('Ставки на собственный матч запрещены.');
  if (!management && existing) notes.push('Ваша ставка '+fmt(existing.stake)+' очк. · '+existing.pickName);
  if (m.status === 'waiting') notes.push('Участники определятся после предыдущих матчей.');
  if (m.status === 'finished' && m.scoreA !== null)
    notes.push('Геймы '+m.scoreA+':'+m.scoreB+(m.gameScores ? ' · '+m.gameScores.map(s=>s.join(':')).join(', ') : ''));
  if (m.status==='started' && m.reportStatus==='pending') notes.push('Ожидает подтверждения результата');
  if (m.status==='started' && m.reportStatus==='disputed') notes.push('Результаты расходятся');
  if (m.status==='finished' && m.ratingDeltaA != null)
    notes.push('Рейтинг '+[m.ratingDeltaA,m.ratingDeltaB].map(n=>(n>0?'+':'')+fmt(n)).join(' / '));
  const footer = notes.join(' · ');
  return `<article class="match-card">
    <div class="match-meta"><span>№${m.num} · ${esc(matchLabel(m))} <span class="bo-tag">BO3</span></span>${statusBadge(matchStatus(m))}</div>
    <div class="pick-list">${choices}</div>
    ${footer ? '<div class="match-footer">'+esc(footer)+'</div>' : ''}
    ${management ? '<div class="admin-match-actions">'+adminMatchActions(m)+
      '</div>' : m.canReport ? '<div class="admin-match-actions">'+
        button(m.myReport?'Изменить отчёт':'Внести результат','report-match','primary','check','data-id="'+m.id+'"')+'</div>' : ''}
  </article>`;
}
function matchDivision(m) {
  return /^[AB][12]?$/.test(m.group || '') ? m.group[0] : m.a?.pool?.[0] || '';
}
function inSubgroup(m, code) {
  return m.group===code || [m.a,m.b].some(p=>p?.pool===code) ||
    [m.labelA,m.labelB].some(label=>label?.endsWith('· '+code));
}
function circular(m) { return ['league','division_league'].includes(m.stage); }
function matchScope(m) {
  return (matchGroup==='all' || matchDivision(m)===matchGroup) &&
    (matchSubgroup==='all' || inSubgroup(m,matchSubgroup));
}
function matchSections(rows, management=false) {
  const divisions=[...new Set(rows.map(matchDivision))].sort((a,b)=>(a||'Z').localeCompare(b||'Z'));
  return divisions.map(division=>{
    const members=rows.filter(m=>matchDivision(m)===division);
    const keys=[...new Set(members.map(m=>circular(m)?'round:'+m.round:'stage:'+m.stage+':'+m.round))];
    keys.sort((a,b)=>{
      const aa=a.split(':'), bb=b.split(':');
      return Number(aa.at(-1))-Number(bb.at(-1)) || (aa[0]==='round'?-1:1);
    });
    const sections=keys.map(k=>{
      const games=members.filter(m=>(circular(m)?'round:'+m.round:'stage:'+m.stage+':'+m.round)===k)
        .sort((a,b)=>(a.group || '').localeCompare(b.group || '') || a.num-b.num);
      const title=k.startsWith('round:') ? 'Круг '+games[0].round :
        games[0].stage==='group' ? 'Стыки за места' : stageNames[games[0].stage] || 'Матчи';
      return '<section class="match-round"><div class="round-heading"><h3>'+esc(title)+'</h3><span>'+games.length+' матч.</span></div>'+
        '<div class="match-grid">'+games.map(m=>matchCard(m,management)).join('')+'</div></section>';
    }).join('');
    return '<section class="match-division">'+(division?'<h2>Группа '+esc(division)+'</h2>':'')+sections+'</section>';
  }).join('');
}
function matchResults() {
  const q = key(search);
  const rows = state.matches.filter(m => matchScope(m) &&
    (matchRound==='all' || (matchRound==='playoff' ? !circular(m) : circular(m) && m.round===Number(matchRound))) &&
    (filter === 'all' || matchStatus(m) === filter ||
    (filter==='mine' && state.me && [m.a,m.b].some(p=>p && key(p.name)===state.me.nameKey))) &&
    (!q || key([m.num,m.a?.name,m.b?.name,m.labelA,m.labelB,stageNames[m.stage],m.group].join(' ')).includes(q)));
  if (!rows.length) return empty('Матчи не найдены',state.tournament.generated ?
    'Измените фильтр или поисковый запрос.' : 'Сетка появится после настройки турнира.');
  return matchSections(rows);
}
function matchesPage() {
  const tabs = [['open','Приём ставок'],['closed','Ставки закрыты'],['started','Начались'],['finished','Завершены'],['all','Все'],
    ...(state.me ? [['mine','Мои матчи']] : [])];
  const subgroups=poolCodes.filter(code=>matchGroup==='all' || code[0]===matchGroup);
  const rounds=[...new Set(state.matches.filter(m=>matchScope(m) && circular(m)).map(m=>m.round))].sort((a,b)=>a-b);
  return heading('Матчи и ставки','Выберите группу и круг, затем исход открытого матча.')+
    '<div class="toolbar"><div class="tabs">'+tabs.map(([v,l]) =>
      '<button type="button" class="tab '+(filter===v?'active':'')+'" data-action="match-filter" data-value="'+v+'">'+l+'</button>').join('')+
    '</div><input class="input search" id="match-search" type="search" aria-label="Поиск матчей" placeholder="Поиск игрока или матча" value="'+esc(search)+'"></div>'+
    '<div class="match-filters"><div class="tabs">'+[['all','Все группы'],['A','Группа A'],['B','Группа B']].map(([v,l])=>
      '<button type="button" class="tab '+(matchGroup===v?'active':'')+'" data-action="match-group" data-value="'+v+'">'+l+'</button>').join('')+
    '</div><label class="filter-field">Подгруппа<select class="input" data-match-subgroup>'+
      '<option value="all">Все подгруппы</option>'+subgroups.map(code=>'<option value="'+code+'" '+(matchSubgroup===code?'selected':'')+'>'+code+'</option>').join('')+
    '</select></label><label class="filter-field">Этап<select class="input" data-match-round>'+
      '<option value="all">Все круги и этапы</option>'+rounds.map(n=>'<option value="'+n+'" '+(matchRound===String(n)?'selected':'')+'>Круг '+n+'</option>').join('')+
      '<option value="playoff" '+(matchRound==='playoff'?'selected':'')+'>Стыки и плей-офф</option></select></label></div>'+
    (filter==='mine' && state.me && !state.me.verified ? '<div class="notice warn">Для внесения результатов попросите организатора подтвердить ваш аккаунт игрока.</div>' : '')+
    '<div id="match-results">'+matchResults()+'</div>';
}
function makeCourtDraft() {
  const editor=state.courtEditor;
  if (!editor) return;
  courtDraft={settings:structuredClone(editor.settings),assignments:structuredClone(editor.assignments),
    revision:editor.revision,dirty:false,touched:false};
  if (!editor.published && state.matches.length) {
    courtDraft.assignments=autoCourtSchedule(state.matches,courtDraft.settings).assignments;
    courtDraft.dirty=true;
  }
}
function courtMatchName(m) { return (m.a?.name ?? m.labelA)+' · '+(m.b?.name ?? m.labelB); }
function courtMatchVisible(m) {
  return courtFilter==='all' || (courtFilter.length===1 ? matchDivision(m)===courtFilter : inSubgroup(m,courtFilter));
}
function courtColor(m) {
  const code=m?.group || matchDivision(m);
  return ['A1','A2','B1','B2','A','B'].includes(code) ? 'court-color-'+code.toLowerCase() : 'court-color-other';
}
function courtStage(m) { return circular(m) ? 'Круг '+m.round : stageNames[m.stage] || 'Матч'; }
function courtCard(m, editable) {
  const movable=editable && !['started','finished'].includes(m.status);
  const label='№'+m.num+' · '+(m.group || '')+' · '+courtStage(m);
  const inner='<span class="court-card-meta">'+esc(label)+'</span><strong>'+esc(m.a?.name ?? m.labelA)+
    '</strong><span class="court-vs">'+esc(m.b?.name ?? m.labelB)+'</span>';
  const attrs=' class="court-match '+courtColor(m)+'" title="'+esc(courtMatchName(m))+'"';
  return movable ? '<button type="button"'+attrs+' draggable="true" data-court-match="'+m.id+'" data-action="court-move" data-id="'+m.id+'">'+inner+'</button>' :
    '<div'+attrs+'>'+inner+'</div>';
}
function courtDateLabel(date) {
  if (!date) return '';
  const [year,month,day]=date.split('-');
  return day+'.'+month+'.'+year;
}
function courtTimeline(schedule, editable) {
  const {settings,assignments}=schedule;
  if (!validCourtSettings(settings)) return '<div class="notice warn">Проверьте параметры расписания.</div>';
  const byId=new Map(state.matches.map(m=>[m.id,m]));
  const occupied=new Map(assignments.map(a=>[a.court+':'+a.slot,byId.get(a.matchId)]));
  const maxSlot=Math.min(MAX_COURT_SLOT,Math.max(0,...assignments.map(a=>a.slot))+2+(editable?courtExtra:0));
  const slots=Array.from({length:maxSlot+1},(_,i)=>i);
  const courts=Array.from({length:settings.courtCount},(_,i)=>i+1);
  const cell=(court,slot)=>{
    const m=occupied.get(court+':'+slot), time=courtTime(settings,slot);
    const body=m ? courtMatchVisible(m) ? courtCard(m,editable) : '<span class="court-hidden">№'+m.num+' · '+esc(m.group || '')+'</span>' :
      editable ? '<button type="button" class="court-empty" data-action="court-place" data-court="'+court+'" data-slot="'+slot+'" aria-label="Выбрать матч для корта '+court+' на '+time.time+'">+</button>' :
        '<span class="court-empty-label">—</span>';
    return '<td class="court-cell" data-court-cell data-court="'+court+'" data-slot="'+slot+'">'+body+'</td>';
  };
  const timeHead=slot=>{
    const t=courtTime(settings,slot);
    return '<span>'+t.time+'</span>'+(t.date!==settings.date?'<small>'+courtDateLabel(t.date)+'</small>':'');
  };
  const head=courtVertical ? '<th class="court-axis">Время</th>'+courts.map(c=>'<th>Корт '+c+'</th>').join('') :
    '<th class="court-axis">Корт</th>'+slots.map(s=>'<th>'+timeHead(s)+'</th>').join('');
  const body=courtVertical ? slots.map(s=>'<tr><th class="court-axis">'+timeHead(s)+'</th>'+courts.map(c=>cell(c,s)).join('')+'</tr>').join('') :
    courts.map(c=>'<tr><th class="court-axis">Корт '+c+'</th>'+slots.map(s=>cell(c,s)).join('')+'</tr>').join('');
  return '<div class="court-scroll" data-court-scroll tabindex="0" aria-label="Расписание кортов, прокручивается">'+
    '<table class="court-table" style="--court-cell-width:'+Math.round(180*courtZoom/100)+'px"><thead><tr>'+head+'</tr></thead><tbody>'+body+'</tbody></table></div>';
}
function courtListView(schedule, editable) {
  const byId=new Map(state.matches.map(m=>[m.id,m]));
  const rows=schedule.assignments.filter(a=>byId.has(a.matchId) && courtMatchVisible(byId.get(a.matchId)))
    .sort((a,b)=>a.slot-b.slot || a.court-b.court);
  if (!rows.length) return '<div class="notice">Нет матчей для выбранного фильтра.</div>';
  return '<div class="court-list">'+[...new Set(rows.map(a=>a.slot))].map(slot=>{
    const t=courtTime(schedule.settings,slot);
    return '<section><h3>'+t.time+' · '+courtDateLabel(t.date)+'</h3><div class="court-list-items">'+
      rows.filter(a=>a.slot===slot).map(a=>'<div class="court-list-item"><span>Корт '+a.court+'</span>'+
        courtCard(byId.get(a.matchId),editable)+'</div>').join('')+'</div></section>';
  }).join('')+'</div>';
}
function courtBoard(schedule, editable) {
  const groups=[...new Set(state.matches.map(m=>m.group).filter(Boolean))].sort();
  const legend=groups.map(code=>'<span class="court-legend-item"><i class="'+courtColor({group:code})+'"></i>'+esc(code)+'</span>').join('');
  return `<section class="court-board">
    <div class="court-toolbar"><label class="filter-field">Группа<select class="input" data-court-filter>
      <option value="all">Все группы</option>${['A','B',...poolCodes].map(code=>'<option value="'+code+'" '+(courtFilter===code?'selected':'')+'>'+code+'</option>').join('')}</select></label>
      <div class="court-view-controls">
        <button type="button" class="tab ${!courtList&&!courtVertical?'active':''}" data-action="court-view" data-value="rows">Кортами в строках</button>
        <button type="button" class="tab ${!courtList&&courtVertical?'active':''}" data-action="court-view" data-value="columns">В столбцах</button>
        <button type="button" class="tab ${courtList?'active':''}" data-action="court-view" data-value="list">Список</button>
      </div>
      ${!courtList ? '<div class="court-zoom"><button type="button" data-action="court-zoom" data-step="-10" aria-label="Уменьшить масштаб">−</button>'+
        '<input type="range" min="60" max="150" step="10" value="'+courtZoom+'" data-court-zoom aria-label="Масштаб">'+
        '<span id="court-zoom-value">'+courtZoom+'%</span><button type="button" data-action="court-zoom" data-step="10" aria-label="Увеличить масштаб">+</button></div>' : ''}
    </div><div class="court-legend"><span>Цвет группы</span>${legend}</div>
    ${courtList ? courtListView(schedule,editable) : courtTimeline(schedule,editable)}
  </section>`;
}
function courtsPage() {
  const header=heading('Расписание кортов','Плановое время и корт каждого матча.');
  const schedule=state.courtSchedule;
  if (!schedule) return header+'<div class="panel">'+empty('Расписание ещё не опубликовано','Организатор может составить и опубликовать расписание в кабинете.')+'</div>'+
    (state.admin?'<div class="form-actions">'+button('Редактор кортов','go-courts','primary','settings')+'</div>':'');
  const missing=state.matches.filter(m=>!schedule.assignments.some(a=>a.matchId===m.id)).length;
  return header+(state.admin?'<div class="form-actions">'+button('Редактировать расписание','go-courts','secondary','settings')+'</div>':'')+
    '<p class="muted">'+courtDateLabel(schedule.settings.date)+' · начало '+esc(schedule.settings.start)+' · блок '+schedule.settings.slotMinutes+' мин.</p>'+
    (missing?'<div class="notice warn">Матчей без назначенного корта '+missing+'.</div>':'')+courtBoard(schedule,false);
}
function courtEditorPage() {
  if (!state.courtEditor || !state.matches.length)
    return '<div class="panel">'+empty('Нет матчей для расписания','Сначала создайте турнирную сетку.')+'</div>';
  if (!courtDraft) makeCourtDraft();
  const s=courtDraft.settings, issues=courtIssues(state.matches,s,courtDraft.assignments);
  const fixed=state.matches.some(m=>['started','finished'].includes(m.status) && state.courtEditor.assignments.some(a=>a.matchId===m.id));
  const stale=courtDraft.revision!==state.courtEditor.revision;
  const missing=state.matches.filter(m=>!courtDraft.assignments.some(a=>a.matchId===m.id));
  const field=(label,key,type,min,max,disabled=false)=>'<label class="field">'+label+'<input class="input" data-court-setting="'+key+'" type="'+type+
    '" value="'+esc(s[key])+'" '+(min!=null?'min="'+min+'" max="'+max+'" step="1" ':'')+(disabled?'disabled':'')+'></label>';
  return `<div class="admin-layout">
    <section class="panel form-stack"><h2 class="panel-title">Параметры расписания</h2>
      <div class="court-settings">
        ${field('Дата','date','date',null,null,fixed)}${field('Начало','start','time',null,null,fixed)}
        ${field('Кортов','courtCount','number',1,12)}${field('Блок, мин','slotMinutes','number',10,180,fixed)}
        ${field('Отдых, мин','restMinutes','number',0,180)}
      </div>
      <div class="hint">Время плановое, по местному времени площадки. Начатые и завершённые матчи нельзя перемещать.</div>
      <div class="form-actions">${button('Распределить автоматически','court-auto','secondary','bracket')}
        ${button('Загрузить сохранённое','court-reset','ghost')}</div>
    </section>
    <div class="notice">Перетащите матч в свободную ячейку или нажмите на него для выбора корта и времени. При переносе на занятый слот матчи обменяются местами.</div>
    ${stale?'<div class="notice warn">Матчи или расписание изменились. Загрузите сохранённое расписание перед публикацией.</div>':''}
    ${courtBoard(courtDraft,true)}
    ${missing.length?'<section class="panel"><h3>Без назначения · '+missing.length+'</h3><div class="unassigned-list">'+
      missing.map(m=>'<div><span>№'+m.num+' · '+esc(courtMatchName(m))+'</span>'+
        (!['started','finished'].includes(m.status)?button('Назначить','court-move','secondary','','data-id="'+m.id+'"'):'<small>Матч уже начался</small>')+'</div>').join('')+
      '</div></section>':''}
    ${issues.length?'<div class="notice warn"><strong>Проверьте расписание</strong><ul>'+issues.slice(0,8).map(i=>'<li>'+esc(i.message)+'</li>').join('')+'</ul></div>':''}
    <div class="form-actions">${button('Опубликовать расписание','court-publish','primary','check',issues.length || stale?'disabled':'')}</div>
  </div>`;
}
function moveCourtMatch(id,court,slot) {
  const m=state.matches.find(x=>x.id===id);
  if (!courtDraft || !m || ['started','finished'].includes(m.status)) return toast('Этот матч нельзя переместить.');
  if (!Number.isInteger(court) || court<1 || court>courtDraft.settings.courtCount ||
      !Number.isInteger(slot) || slot<0 || slot>MAX_COURT_SLOT) return toast('Проверьте корт и время.');
  const current=courtDraft.assignments.find(a=>a.matchId===id);
  const target=courtDraft.assignments.find(a=>a.court===court && a.slot===slot);
  if (target?.matchId===id) { closeDialog(); return; }
  if (target && (!current || ['started','finished'].includes(state.matches.find(x=>x.id===target.matchId)?.status)))
    return toast('Слот занят. Выберите свободное время.');
  if (target) { target.court=current.court; target.slot=current.slot; }
  if (current) { current.court=court; current.slot=slot; }
  else courtDraft.assignments.push({matchId:id,court,slot});
  courtDraft.dirty=true; courtDraft.touched=true; closeDialog(); render();
}
function courtMoveDialog(id) {
  const m=state.matches.find(x=>x.id===id);
  if (!courtDraft || !m || ['started','finished'].includes(m.status)) return;
  const s=courtDraft.settings;
  if (!validCourtSettings(s)) return toast('Сначала проверьте параметры расписания.');
  const current=courtDraft.assignments.find(a=>a.matchId===id);
  const max=Math.min(MAX_COURT_SLOT,Math.max(3,...courtDraft.assignments.map(a=>a.slot))+4+courtExtra);
  const slots=Array.from({length:max+1},(_,i)=>{
    const t=courtTime(s,i);
    return '<option value="'+i+'" '+(current?.slot===i?'selected':'')+'>'+t.time+
      (t.date!==s.date?' · '+courtDateLabel(t.date):'')+'</option>';
  }).join('');
  showDialog('Переместить матч №'+m.num,`<p class="muted">${esc(courtMatchName(m))}</p>
    <form class="form-stack" data-form="court-move">
      <label class="field">Корт<select name="court" class="input">${Array.from({length:s.courtCount},(_,i)=>
        '<option value="'+(i+1)+'" '+(current?.court===i+1?'selected':'')+'>Корт '+(i+1)+'</option>').join('')}</select></label>
      <label class="field">Время<select name="slot" class="input">${slots}</select></label>
      <div class="hint">Занятые слоты можно обменять. Конфликты будут показаны в редакторе.</div>
      <button class="btn btn-primary" type="submit">Переместить</button>
      ${current?button('Убрать из расписания','court-unassign','ghost','','data-id="'+id+'"'):''}
    </form>`,{type:'court-move',id});
}
function courtPlaceDialog(court,slot) {
  if (!courtDraft) return;
  const matches=state.matches.filter(m=>!['started','finished'].includes(m.status));
  showDialog('Корт '+court+' · '+courtTime(courtDraft.settings,slot).time,`
    <form class="form-stack" data-form="court-place">
      <label class="field">Матч<select class="input" name="matchId" required>${matches.map(m=>
        '<option value="'+m.id+'">№'+m.num+' · '+esc(courtMatchName(m))+
        (courtDraft.assignments.some(a=>a.matchId===m.id)?' · назначен':' · свободен')+'</option>').join('')}</select></label>
      <button type="submit" class="btn btn-primary">Назначить</button>
    </form>`,{type:'court-place',court,slot});
}
function autoPlaceCourts() {
  const result=autoCourtSchedule(state.matches,courtDraft.settings,courtDraft.assignments);
  courtDraft.assignments=result.assignments; courtDraft.dirty=true; courtDraft.touched=true; closeDialog(); render();
  if (result.issues.length) toast(result.issues[0].message);
}
function standingsPanel(code) {
  const g = state.standings[code];
  if (!g) return '';
  return `<section class="panel"><div class="section-head"><h2 class="panel-title">${code.length===1?'Группа':'Подгруппа'} ${code}</h2>
    <span class="status ${g.complete?'finished':'waiting'}">${g.complete?'Завершена':'Таблица'}</span></div>
    <div class="table-wrap"><table><thead><tr><th>Место</th><th>Игрок</th><th class="number">И</th><th class="number">В</th><th class="number">П</th><th class="number">Геймы</th></tr></thead>
    <tbody>${g.rows.map(r => '<tr><td>'+r.rank+'</td><td>'+esc(r.player.name)+'</td><td class="number">'+r.played+
      '</td><td class="number">'+r.wins+'</td><td class="number">'+r.losses+'</td><td class="number">'+(r.gamesFor ?? 0)+':'+(r.gamesAgainst ?? 0)+'</td></tr>').join('')}</tbody></table></div></section>`;
}
function compactMatch(m) {
  return `<div class="bracket-match"><small>МАТЧ №${m.num}</small>
    ${[m.a,m.b].map((p,i) => '<div class="bracket-player '+(p && m.winnerId===p.id?'winner':'')+'">'+
      esc(p?.name ?? (i ? m.labelB : m.labelA))+'</div>').join('')}</div>`;
}
function placementSummary() {
  const olympic = state.tournament.format==='olympic';
  const games = state.matches.filter(m => olympic ? ['final','third'].includes(m.stage) : m.stage==='placement');
  const places = new Map();
  for (const m of games) {
    if (m.status!=='finished') continue;
    const first = olympic ? (m.stage==='final' ? 1 : 3) : m.slot*2-1;
    const winner = [m.a,m.b].find(p=>p?.id===m.winnerId);
    const loser = [m.a,m.b].find(p=>p && p.id!==m.winnerId);
    if (winner) places.set(first,winner.name);
    if (loser) places.set(first+1,loser.name);
  }
  const count = olympic ? 4 : 16;
  return '<section class="panel" style="margin-top:20px"><div class="section-head"><h2 class="panel-title">Итоговые места</h2></div>'+
    '<div class="table-wrap"><table><thead><tr><th>Место</th><th>Игрок</th></tr></thead><tbody>'+
    Array.from({length:count},(_,i)=>'<tr><td>'+(i+1)+'</td><td>'+esc(places.get(i+1) ?? 'Ожидается результат')+'</td></tr>').join('')+
    '</tbody></table></div></section>';
}
function divisionResults(code, config) {
  if (config.mode==='split_only') return '';
  const places = new Map(), expected = new Set([1,2]);
  const record = (m, first) => {
    if (m.status!=='finished') return;
    const winner=[m.a,m.b].find(p=>p?.id===m.winnerId);
    const loser=[m.a,m.b].find(p=>p && p.id!==m.winnerId);
    if (winner) places.set(first,winner.name);
    if (loser) places.set(first+1,loser.name);
  };
  if (config.mode==='round_robin') {
    for (let i=1;i<=8;i++) expected.add(i);
    if (state.standings[code]?.complete)
      state.standings[code].rows.forEach(r=>places.set(r.rank,r.player.name));
  } else {
    if (config.mode==='split_placement') for (let i=1;i<=8;i++) expected.add(i);
    if (config.thirdPlace) { expected.add(3); expected.add(4); }
    if (config.mode==='split_playoff' && config.consolation) for (let i=5;i<=8;i++) expected.add(i);
    for (const m of state.matches.filter(m=>m.group===code)) {
      if (m.stage==='group') record(m,m.slot*2-1);
      if (m.stage==='final') record(m,1);
      if (m.stage==='third') record(m,3);
      if (m.stage==='placement') record(m,m.slot*2-1);
    }
  }
  return '<section class="panel"><div class="section-head"><h3 class="panel-title">Итоговые места · '+code+'</h3></div>'+
    '<table><thead><tr><th>Место</th><th>Игрок</th></tr></thead><tbody>'+
    [...expected].sort((a,b)=>a-b).map(i=>'<tr><td>'+i+'</td><td>'+esc(places.get(i) ?? 'Ожидается результат')+'</td></tr>').join('')+
    '</tbody></table></section>';
}
function divisionSection(code) {
  const config=state.tournament.divisions[code];
  const games=state.matches.filter(m=>m.group===code || m.group?.startsWith(code));
  const codes=config.mode==='round_robin' ? [code] : config.mode==='olympic' ? [] : [code+'1',code+'2'];
  const stages=['league','division_league','group','quarter','semi','lower_semi','final','third','placement'];
  const stagesHtml=stages.map(stage=>{
    const rows=games.filter(m=>m.stage===stage);
    if (!rows.length) return '';
    const label=stage==='group'?'Стыки за места':stage==='league'?'Матчи подгрупп':stageNames[stage];
    return '<details class="stage-details"><summary>'+esc(label)+' <span>'+rows.length+' матч.</span></summary>'+
      '<div class="match-grid">'+rows.map(m=>matchCard(m)).join('')+'</div></details>';
  }).join('');
  return '<section class="division-section"><div class="division-heading"><div><div class="eyebrow-dark">Независимая группа</div>'+
    '<h2>Группа '+code+'</h2></div><span class="division-badge">8 игроков</span></div>'+
    '<p class="muted">'+esc(modeNames[config.mode])+'</p>'+
    (codes.length ? '<div class="standings-grid">'+codes.map(standingsPanel).join('')+'</div>' : '')+
    stagesHtml+divisionResults(code,config)+'</section>';
}
function bracketPage() {
  const header = heading('Турнирная сетка',fmtName(state.tournament.format)+' формат · 16 игроков')+
    (state.admin && state.groupEditor ? '<div class="form-actions">'+button('Редактировать группы и сетки','go-groups','secondary','settings')+'</div>' : '');
  if (!state.tournament.generated) return header+'<div class="panel">'+empty('Сетка ещё не создана','Организатор сформирует сетку после настройки состава.')+'</div>';
  if (state.tournament.format==='divisions')
    return header+'<div class="notice">Группы A и B играют независимо. Матчей между ними нет.</div>'+
      ['A','B'].map(divisionSection).join('');
  if (state.tournament.format === 'olympic') {
    const rounds = [['round16','1/8 финала'],['quarter','1/4 финала'],['semi','1/2 финала'],['final','Финал'],['third','За 3-е место']];
    return header+'<div class="panel bracket-scroll"><div class="bracket">'+rounds.map(([s,l]) =>
      '<div class="bracket-col"><h3>'+l+'</h3>'+state.matches.filter(m=>m.stage===s).map(compactMatch).join('')+'</div>').join('')+
      '</div></div>'+placementSummary();
  }
  const stage = (s, title) => '<section style="margin-top:24px"><div class="section-head"><h2>'+title+'</h2></div>'+
    '<div class="match-grid">'+state.matches.filter(m=>m.stage===s).map(m => matchCard(m)).join('')+'</div></section>';
  return header+'<div class="standings-grid">'+['A1','A2','B1','B2'].map(standingsPanel).join('')+'</div>'+
    stage('group','Стыки групп A и B')+stage('placement','Матчи за итоговые места')+placementSummary();
}
function betsPage() {
  const header = heading('Мои ставки','История ставок и начислений на вашем аккаунте.');
  if (!state.me) return header+'<div class="panel">'+empty('Войдите в аккаунт','После входа здесь появятся ваши ставки и результаты.','auth-login','Войти')+'</div>';
  const debt=state.me.debt ? '<div class="notice warn">После исправления результата осталось скорректировать '+fmt(state.me.debt)+' очк. Разница удерживается из будущих начислений.</div>' : '';
  if (!state.myBets.length) return header+debt+'<div class="panel">'+empty('Ставок пока нет','Выберите открытый матч и поставьте виртуальные очки.','go-matches','Смотреть матчи')+'</div>';
  return header+debt+'<div class="bet-list">'+state.myBets.map(b =>
    `<article class="bet-item"><div><strong>Матч №${b.matchNum} · ${esc(b.pickName)}</strong>
      <p>${fmt(b.stake)} очк. × ${odd(b.odds)}${b.status==='won'?' · Начислено '+fmt(b.payout)+' очк.':''}</p></div>
      ${statusBadge(b.status)}</article>`).join('')+'</div>';
}
function ratingsPage() {
  const rows=state.players.map((p,i)=>'<tr><td>'+(i+1)+'</td><td>'+esc(p.name)+'</td><td>'+
    (p.rating==null?'Без рейтинга · '+fmt(p.effectiveRating)+' для расчёта':fmt(p.rating))+'</td><td class="number">'+
    (p.ratedMatches ?? 0)+'</td></tr>').join('');
  const history=(state.ratingHistory || []).map(r=>'<tr><td>№'+r.matchNum+'</td><td>'+esc(r.name)+'</td><td>'+
    fmt(r.before)+' → '+fmt(r.after)+'</td><td class="number">'+(r.delta>0?'+':'')+fmt(r.delta)+'</td></tr>').join('');
  return heading('Рейтинг игроков','Текущая шкала 0–5 и история изменений после матчей.')+
    (rows?'<section class="panel"><div class="table-wrap"><table><thead><tr><th>№</th><th>Игрок</th><th>Рейтинг</th><th class="number">Учтено матчей</th></tr></thead><tbody>'+rows+'</tbody></table></div></section>':
      '<div class="panel">'+empty('Состав ещё не добавлен','Рейтинг появится после настройки турнира.')+'</div>')+
    (history?'<section class="panel" style="margin-top:16px"><h2 class="panel-title">История изменений</h2><div class="table-wrap"><table><thead><tr><th>Матч</th><th>Игрок</th><th>Рейтинг</th><th class="number">Изменение</th></tr></thead><tbody>'+history+'</tbody></table></div></section>':'');
}
function makeDraft() {
  const t=state.tournament;
  const divisions=t.format==='divisions' ? structuredClone(t.divisions) :
    {A:defaultDivision(t.format==='olympic'?'olympic':'split_placement'), B:defaultDivision(t.format==='olympic'?'olympic':'split_placement')};
  draft = {title:t.title, format:'divisions', divisions, distribution:t.format==='divisions'?t.distribution:'division_manual',
    unratedRating:t.unratedRating ?? 2, dynamicRating:t.dynamicRating ?? true, ratingK:t.ratingK ?? 0.3,
    players:state.players.map(p => ({name:p.name, rating:p.rating, pool:p.pool || '', division:p.pool?.[0] || 'A', previousRating:p.previousRating})), dirty:false};
}
function previewPools() {
  const value=p=>p.rating == null || p.rating==='' ? Number(draft.unratedRating) : Number(p.rating);
  if (state.tournament.generated && (state.tournament.locked || !draft.dirty))
    return Object.fromEntries(draft.players.map((p,i)=>[i,p.pool]));
  if (draft.distribution==='division_manual') {
    const result={};
    for (const division of ['A','B']) {
      const members=draft.players.flatMap((p,i)=>p.division===division ? [{id:i,rating:value(p)}] : []);
      for (const [index,subgroup] of balanceSubgroups(members)) result[index]=division+subgroup;
    }
    return result;
  }
  if (draft.distribution==='manual') return Object.fromEntries(draft.players.map((p,i)=>[i,p.pool]));
  const order=[...draft.players.keys()].sort((a,b)=>value(draft.players[b])-value(draft.players[a]) || a-b);
  const codes=['A1','A2','A2','A1','A1','A2','A2','A1','B1','B2','B2','B1','B1','B2','B2','B1'];
  return Object.fromEntries(order.map((index,i)=>[index,codes[i] || '']));
}
function poolCounts() {
  const preview=previewPools();
  return Object.fromEntries(poolCodes.map(code=>[code,draft.players.filter((p,i)=>
    (draft.distribution==='manual'?p.pool:preview[i])===code).length]));
}
function poolSummary() {
  const counts=poolCounts();
  const divisions=draft.distribution==='division_manual' ? ['A','B'].map(code=>{
    const count=draft.players.filter(p=>p.division===code).length;
    return '<span class="division-badge">'+code+' · '+count+'/8</span>';
  }).join('') : '';
  const preview=previewPools();
  return divisions+poolCodes.map(code=>{
    const sum=draft.players.reduce((total,p,i)=>total+(preview[i]===code ? Number(p.rating ?? draft.unratedRating) : 0),0);
    return '<span class="division-badge">'+code+' · '+counts[code]+'/4'+
      (draft.distribution==='division_manual' ? ' · '+fmt(sum)+' р.' : '')+'</span>';
  }).join('');
}
function nextPool() {
  const counts=poolCounts();
  return [...poolCodes].sort((a,b)=>counts[a]-counts[b])[0];
}
function nextDivision() {
  return draft.players.filter(p=>p.division==='A').length<8 ? 'A' : 'B';
}
function savedDivisionReady() {
  return state.tournament.distribution!=='division_manual' ||
    ['A','B'].every(code=>state.players.filter(p=>p.pool?.[0]===code).length===8);
}
function adminLogin() {
  return heading('Кабинет организатора','Управление составом, сеткой и результатами турнира.')+
    `<section class="panel admin-login"><div class="empty-art">${icon('lock')}</div>
    <h2 class="panel-title">Вход организатора</h2><p class="muted">Введите пароль организатора. Вход игрока останется активным.</p>
    <form class="form-stack" data-form="admin-login">
      <label class="field">Пароль<input type="password" name="password" autocomplete="current-password" required maxlength="200"></label>
      <button class="btn btn-primary" type="submit">Войти в кабинет</button>
    </form></section>`;
}
function adminConfig() {
  if (!draft) makeDraft();
  const locked = state.tournament.locked, dis = locked ? 'disabled' : '';
  const available = state.registered.filter(u => !draft.players.some(p => key(p.name)===key(u.name)));
  const preview=previewPools();
  const divisionControls=['A','B'].map(code=>{
    const config=draft.divisions[code];
    return `<div class="division-config"><h3>Группа ${code} · 8 игроков</h3>
      <label class="field">Формат<select class="input" data-division="${code}" data-option="mode" ${dis}>
        ${Object.entries(modeNames).map(([v,l])=>'<option value="'+v+'" '+(config.mode===v?'selected':'')+'>'+esc(l)+'</option>').join('')}
      </select></label>
      ${['split_playoff','olympic'].includes(config.mode) ? '<label class="check-field"><input type="checkbox" data-division="'+code+
        '" data-option="thirdPlace" '+(config.thirdPlace?'checked ':'')+dis+'> Матч за 3-е место</label>' : ''}
      ${config.mode==='split_playoff' ? '<label class="check-field"><input type="checkbox" data-division="'+code+
        '" data-option="consolation" '+(config.consolation?'checked ':'')+dis+'> Розыгрыш мест 5–8</label>' : ''}
    </div>`;
  }).join('');
  return `<div class="admin-layout">
    ${locked ? '<div class="notice warn">Сетка зафиксирована. Ставки или начатые матчи защищают состав и формат от изменений.</div>' : ''}
    ${state.tournament.format!=='divisions' && state.tournament.generated ? '<div class="notice warn">Это старая общая сетка. Новые независимые группы применятся после сохранения настроек, если сетка ещё не зафиксирована.</div>' : ''}
    <form data-form="config" class="admin-layout">
      <section class="panel form-stack"><h2 class="panel-title">Параметры турнира</h2>
        <label class="field">Название<input class="input" data-draft="title" value="${esc(draft.title)}" maxlength="80" required ${dis}></label>
        <div class="notice">Группы A и B независимы. Все матчи играются в формате BO3.</div>
        <div class="format-options">${divisionControls}</div>
        <label class="field">Распределение игроков<select class="input" data-distribution ${dis}>
          <option value="division_manual" ${draft.distribution==='division_manual'?'selected':''}>Вручную A/B, подгруппы по рейтингу</option>
          <option value="rating" ${draft.distribution==='rating'?'selected':''}>По рейтингу</option>
          <option value="manual" ${draft.distribution==='manual'?'selected':''}>Вручную по подгруппам</option>
        </select></label>
        <div class="hint">${draft.distribution==='division_manual' ? 'Выберите каждому игроку A или B. В каждой группе нужно 8 человек. Подгруппы по 4 игрока будут подобраны по суммарному рейтингу.' : draft.distribution==='rating' ? 'Первые 8 по рейтингу попадают в A, остальные в B.' : 'Выберите подгруппу A1, A2, B1 или B2 для каждого игрока.'}</div>
        ${state.tournament.generated && !locked && draft.distribution==='division_manual' ? '<div class="hint">При сохранении настроек сетка будет перестроена с новым балансом подгрупп.</div>' : ''}
        <label class="field">Расчётный рейтинг без рейтинга
          <input type="number" min="0" max="5" step="0.01" data-draft="unratedRating" value="${esc(draft.unratedRating)}" required ${dis}>
        </label>
        <div class="hint">Используется для коэффициентов и посева игроков без данных. По умолчанию 2.</div>
        <label class="check-field"><input type="checkbox" data-draft="dynamicRating" ${draft.dynamicRating?'checked':''} ${dis}> Обновлять рейтинг после матчей</label>
        ${draft.dynamicRating ? `<label class="field">Шаг изменения рейтинга K
          <input type="number" min="0.01" max="2" step="0.01" data-draft="ratingK" value="${esc(draft.ratingK)}" required ${dis}>
        </label><div class="hint">Изменение зависит от ожидаемой вероятности победы. Принятые ставки сохраняют коэффициенты.</div>` : ''}
      </section>
      <section class="panel">
        <div class="section-head"><h2 class="panel-title">Состав игроков</h2><span class="status waiting">${draft.players.length} / 16</span></div>
        <p class="hint">ФИО сопоставляется с регистрацией. Укажите рейтинг от 0 до 5 или отметьте «Без рейтинга».</p>
        <div class="pool-summary" id="pool-summary">${poolSummary()}</div>
        ${!locked ? `<div class="roster-tools">
          ${button('Добавить игрока','add-player','secondary','plus',draft.players.length>=16?'disabled':'')}
          ${button('Пример состава','demo-roster','ghost')}
          ${available.length && draft.players.length<16 ? '<select class="input" id="import-user" aria-label="Добавить зарегистрированного участника"><option value="">Из регистраций…</option>'+
            available.map(u=>'<option value="'+u.id+'">'+esc(u.name)+'</option>').join('')+'</select>' : ''}
        </div>` : ''}
        ${draft.players.length ? '<div class="roster-heading pool-row"><span>№</span><span>ФИО</span><span>Рейтинг</span><span>Группа</span><span></span></div>'+
          draft.players.map((p,i)=>`<div class="roster-row pool-row"><span class="seed">${i+1}</span>
            <input class="input" aria-label="ФИО игрока ${i+1}" data-player-index="${i}" data-field="name" value="${esc(p.name)}" maxlength="100" required ${dis}>
            <div class="rating-field"><input class="input" aria-label="Рейтинг игрока ${i+1}" data-player-index="${i}" data-field="rating"
              type="number" min="0" max="5" step="0.01" value="${esc(p.rating)}" required ${locked || p.rating==null ? 'disabled' : ''}>
              ${p.previousRating != null ? '<span class="hint">Ранее: '+fmt(p.previousRating)+'</span>' : ''}
              <label class="rating-toggle"><input type="checkbox" data-unrated-index="${i}" ${p.rating==null?'checked':''} ${dis}> Без рейтинга</label></div>
            ${draft.distribution==='division_manual' ? '<div class="division-picker"><select class="input" aria-label="Группа игрока '+(i+1)+'" data-player-index="'+i+'" data-field="division" '+dis+'>'+
              ['A','B'].map(code=>'<option value="'+code+'" '+(p.division===code?'selected':'')+'>'+code+'</option>').join('')+'</select>'+
              '<span class="pool-preview" data-pool-preview="'+i+'">'+esc(preview[i] || '—')+'</span></div>' :
              draft.distribution==='manual' ? '<select class="input" aria-label="Подгруппа игрока '+(i+1)+'" data-player-index="'+i+'" data-field="pool" '+dis+'>'+
              poolCodes.map(code=>'<option value="'+code+'" '+(p.pool===code?'selected':'')+'>'+code+'</option>').join('')+'</select>' :
              '<span class="pool-preview" data-pool-preview="'+i+'">'+esc(preview[i] || '—')+'</span>'}
            <button type="button" class="icon-btn" data-action="remove-player" data-index="${i}" aria-label="Удалить игрока" ${dis}>${icon('trash')}</button>
          </div>`).join('') : '<div class="notice">Добавьте 16 игроков вручную или заполните пример состава.</div>'}
        ${!locked ? '<div class="form-actions"><button type="submit" class="btn btn-primary">'+icon('check')+'Сохранить настройки</button></div>' : ''}
      </section>
    </form>
    <section class="panel"><div class="section-head"><h2 class="panel-title">Жеребьёвка</h2></div>
      <p class="muted">${state.tournament.generated ? 'Сетка создана. Матчи доступны в разделе управления.' :
        'Сохраните состав из 16 игроков, затем создайте сетку.'}</p>
      ${state.tournament.generated ? button('Управлять матчами','admin-matches','secondary','arrow') :
        button('Создать сетку','generate','primary','bracket',state.players.length!==16 || !savedDivisionReady()?'disabled':'')}
      ${state.players.length===16 && !savedDivisionReady() ? '<p class="hint">Для жеребьёвки сохраните по 8 игроков в A и B.</p>' : ''}
    </section>
  </div>`;
}
function adminMatchActions(m) {
  if (m.status==='open') return (acceptingBets(m) ? button('Закрыть ставки','close-bets','primary','lock','data-id="'+m.id+'"') :
      button('Открыть ставки','reopen-bets','secondary','', 'data-id="'+m.id+'"'))+
    button('Матч начался','start-match','ghost','', 'data-id="'+m.id+'"');
  if (m.status==='started') return button('Внести результат','admin-result','primary','check','data-id="'+m.id+'"')+
    (m.reports.length ? button('Утвердить отчёт','resolve-match','secondary','check','data-id="'+m.id+'"') : '');
  if (m.status==='finished') return button('Исправить результат','admin-correct-result','secondary','check','data-id="'+m.id+'"');
  return '';
}
function adminPlacementSection(rows, schedule, assignments) {
  if (!rows.length) return '';
  const card=m=>{
    const a=assignments.get(m.id), t=a && schedule ? courtTime(schedule.settings,a.slot) : null;
    const location=t ? 'Корт '+a.court+' · '+t.time+' · '+courtDateLabel(t.date) : '';
    const actions=adminMatchActions(m);
    const score=m.status==='finished' && m.scoreA!=null ? m.scoreA+':'+m.scoreB : '';
    return '<article class="admin-placement-card '+courtColor(m)+'">'+
      '<div class="admin-placement-meta">№'+m.num+' · '+esc(matchDivision(m))+' · Стыковые матчи</div>'+
      '<strong>'+esc(m.a?.name ?? m.labelA)+'</strong><strong>'+esc(m.b?.name ?? m.labelB)+'</strong>'+
      (location?'<small>'+esc(location)+'</small>':'')+
      (m.status!=='waiting' ? '<div class="admin-placement-actions">'+statusBadge(matchStatus(m))+
        (score?'<strong>'+esc(score)+'</strong>':'')+actions+'</div>' : '')+'</article>';
  };
  const divisions=[...new Set(rows.map(matchDivision))].sort();
  return '<section class="admin-placement"><div class="round-heading"><h2>Стыковые матчи</h2><span>'+rows.length+' матч.</span></div>'+
    '<div class="admin-placement-columns">'+divisions.map(d=>'<div class="admin-placement-column">'+
      rows.filter(m=>matchDivision(m)===d).sort((a,b)=>a.round-b.round || a.slot-b.slot || a.num-b.num)
        .map(card).join('')+'</div>').join('')+'</div></section>';
}
function adminMatchResults() {
  const schedule=state.courtSchedule, assignments=new Map((schedule?.assignments || []).map(a=>[a.matchId,a]));
  const q=key(adminSearch);
  const rows=state.matches.filter(m=>{
    const a=assignments.get(m.id), status=matchStatus(m);
    return (adminGroup==='all' || matchDivision(m)===adminGroup) &&
      (adminSubgroup==='all' || inSubgroup(m,adminSubgroup)) &&
      (adminCourt==='all' || (adminCourt==='none' ? !a : a?.court===Number(adminCourt))) &&
      (adminFilter==='all' || (adminFilter==='active' ?
        ['open','closed','started'].includes(status) || (m.stage==='group' && status==='waiting') : status===adminFilter)) &&
      (!q || key([m.num,m.a?.name,m.b?.name,m.labelA,m.labelB,m.group,matchLabel(m)].join(' ')).includes(q));
  });
  if (!rows.length) return '<div class="panel">'+empty('Нет подходящих матчей',
    state.tournament.generated?'Измените фильтры или поисковый запрос.':'Сначала создайте сетку в настройках.')+'</div>';
  const row=(m)=>{
    const a=assignments.get(m.id), t=a && schedule ? courtTime(schedule.settings,a.slot) : null;
    const location=a && t ? 'Корт '+a.court+' · '+t.time+' · '+courtDateLabel(t.date) : 'Без корта';
    const names=[m.a?.name ?? m.labelA,m.b?.name ?? m.labelB];
    const details=m.status==='finished' && m.scoreA!=null ? ' · '+m.scoreA+':'+m.scoreB :
      m.status==='started' && m.reportStatus==='disputed' ? ' · Результаты расходятся' : '';
    const actions=adminMatchActions(m);
    return '<article class="admin-ops-row '+courtColor(m)+'"><div class="admin-ops-main">'+
      '<div class="admin-ops-meta"><span>№'+m.num+' · '+esc(matchLabel(m))+' · BO3</span></div>'+
      '<strong>'+esc(names[0])+' <span class="admin-vs">·</span> '+esc(names[1])+'</strong>'+
      '<small>'+esc(location+details)+'</small></div><div class="admin-ops-actions">'+
      statusBadge(matchStatus(m))+actions+'</div></article>';
  };
  const section=(title, games)=>'<section class="admin-ops-section"><div class="round-heading"><h3>'+esc(title)+'</h3>'+
    '<span>'+games.length+' матч.</span></div><div class="admin-ops-list">'+games.map(row).join('')+'</div></section>';
  const ordinary=rows.filter(m=>m.stage!=='group'), placements=rows.filter(m=>m.stage==='group');
  const divisions=[...new Set(ordinary.map(matchDivision))].sort((a,b)=>(a || 'Z').localeCompare(b || 'Z'));
  const main=divisions.map(d=>{
    const games=ordinary.filter(m=>matchDivision(m)===d);
    let sections='';
    if (adminLayout==='schedule' && schedule) {
      const placed=games.filter(m=>assignments.has(m.id)).sort((a,b)=>
        assignments.get(a.id).slot-assignments.get(b.id).slot ||
        assignments.get(a.id).court-assignments.get(b.id).court || a.num-b.num);
      const slots=[...new Set(placed.map(m=>assignments.get(m.id).slot))];
      sections=slots.map(slot=>{
        const t=courtTime(schedule.settings,slot);
        return section(t.time+' · '+courtDateLabel(t.date),placed.filter(m=>assignments.get(m.id).slot===slot));
      }).join('');
      const unplaced=games.filter(m=>!assignments.has(m.id)).sort((a,b)=>a.round-b.round || a.num-b.num);
      if (unplaced.length) sections+=section('Без корта',unplaced);
    } else {
      const sorted=[...games].sort((a,b)=>a.round-b.round || a.num-b.num);
      const keys=[...new Set(sorted.map(m=>circular(m)?'Круг '+m.round:stageNames[m.stage] || 'Матчи'))];
      sections=keys.map(k=>section(k,sorted.filter(m=>(circular(m)?'Круг '+m.round:stageNames[m.stage] || 'Матчи')===k))).join('');
    }
    return '<div class="admin-ops-division"><h2>'+(d?'Группа '+esc(d):'Без группы')+'</h2>'+sections+'</div>';
  }).join('');
  return main+adminPlacementSection(placements,schedule,assignments);
}
function adminMatches() {
  const subgroups=poolCodes.filter(code=>adminGroup==='all' || code[0]===adminGroup);
  const courts=state.courtSchedule?.settings.courtCount || 0;
  const tabs=(items,current,action)=>'<div class="tabs">'+items.map(([v,l])=>
    '<button type="button" class="tab '+(current===v?'active':'')+'" data-action="'+action+'" data-value="'+v+'">'+l+'</button>').join('')+'</div>';
  return '<div class="notice admin-ops-notice">«Матч начался» закрывает ставки. После старта можно внести результат. Для исправления откройте «Завершены». Время в расписании ориентировочное.</div>'+
    '<div class="form-actions">'+button('Удалить все ставки и вернуть очки','reset-bets-preview','danger')+'</div>'+
    '<div class="admin-ops-toolbar">'+
    tabs([['all','Все группы'],['A','Группа A'],['B','Группа B']],adminGroup,'admin-group')+
    tabs([['schedule','По кортам'],['group','По этапам']],adminLayout,'admin-layout')+'</div>'+
    '<div class="match-filters"><label class="filter-field">Подгруппа<select class="input" data-admin-subgroup>'+
      '<option value="all">Все подгруппы</option>'+subgroups.map(c=>'<option value="'+c+'" '+(adminSubgroup===c?'selected':'')+'>'+c+'</option>').join('')+
    '</select></label><label class="filter-field">Корт<select class="input" data-admin-court>'+
      '<option value="all">Все корты</option><option value="none" '+(adminCourt==='none'?'selected':'')+'>Без корта</option>'+
      Array.from({length:courts},(_,i)=>'<option value="'+(i+1)+'" '+(adminCourt===String(i+1)?'selected':'')+'>Корт '+(i+1)+'</option>').join('')+
    '</select></label><input class="input search" id="admin-match-search" type="search" aria-label="Поиск матчей" placeholder="Поиск игрока или матча" value="'+esc(adminSearch)+'"></div>'+
    '<div class="admin-ops-toolbar">'+tabs([['active','Активные'],['open','Ставки открыты'],['closed','Ставки закрыты'],
      ['started','Начались'],['finished','Завершены'],['waiting','Ожидание'],['all','Все']],adminFilter,'admin-filter')+'</div>'+
    (!state.courtSchedule ? '<p class="hint">Расписание ещё не опубликовано. Настройте его во вкладке «Корты».</p>' : '')+
    '<div id="admin-match-results">'+adminMatchResults()+'</div>';
}
function registrations() {
  if (!state.registered.length) return '<div class="panel">'+empty('Регистраций пока нет','Участники могут зарегистрироваться по ФИО на главной странице.')+'</div>';
  return '<section class="panel"><div class="section-head"><h2 class="panel-title">Зарегистрированные участники</h2></div>'+
    '<div class="table-wrap"><table><thead><tr><th>ФИО</th><th class="number">Баланс</th><th></th></tr></thead><tbody>'+
    state.registered.map(u=>'<tr><td>'+esc(u.name)+(u.verified?' <span class="bo-tag">Подтверждён</span>':'')+'</td><td class="number">'+fmt(u.balance)+
      (u.debt?'<small> · Коррекция '+fmt(u.debt)+'</small>':'')+'</td><td class="number">'+
      (u.canVerify ? button(u.verified?'Отозвать':'Подтвердить игрока','verify-user','ghost','check',
        'data-id="'+u.id+'" data-verified="'+(!u.verified)+'"') : '')+
      button('Новый код','reset-code','ghost','lock','data-id="'+u.id+'"')+
      button('Удалить аккаунт','delete-user','danger','','data-id="'+u.id+'"')+'</td></tr>').join('')+'</tbody></table></div></section>';
}
function makeGroupDraft() {
  if (!state.groupEditor) return;
  groupDraft={pools:state.players.map(p=>({id:p.id,pool:p.pool})),
    divisions:structuredClone(state.tournament.divisions),seeds:structuredClone(state.groupEditor.seeds),dirty:false};
}
function groupPlayer(id) { return state.players.find(p=>p.id===Number(id)); }
function draftPool(id) { return groupDraft?.pools.find(p=>p.id===Number(id))?.pool; }
function canMoveGroup(code) { return !!state.groupEditor?.editable[code?.[0]]; }
function swapGroupPlayers(from,to) {
  const a=groupDraft.pools.find(p=>p.id===Number(from)), b=groupDraft.pools.find(p=>p.id===Number(to));
  if (!a || !b || a===b || a.pool===b.pool || !canMoveGroup(a.pool) || !canMoveGroup(b.pool)) return;
  const da=a.pool[0], db=b.pool[0];
  if (da!==db) {
    groupDraft.seeds[da]=groupDraft.seeds[da].map(id=>id===a.id?b.id:id);
    groupDraft.seeds[db]=groupDraft.seeds[db].map(id=>id===b.id?a.id:id);
  }
  [a.pool,b.pool]=[b.pool,a.pool]; groupDraft.dirty=true;
}
function groupSwapDialog(id, destination='') {
  const source=draftPool(id), player=groupPlayer(id);
  if (!source || !player || !canMoveGroup(source)) return;
  const groups=poolCodes.filter(code=>code!==source && canMoveGroup(code) && (!destination || destination===code));
  showDialog('Переместить игрока',`<p class="muted">Игрок ${esc(player.name)} из ${source}. Выберите участника для обмена, чтобы в каждой подгруппе осталось 4 человека.</p>
    <div class="swap-options">${groups.map(code=>'<div class="swap-group"><strong>Подгруппа '+code+'</strong>'+
      groupDraft.pools.filter(p=>p.pool===code).map(p=>'<button type="button" class="swap-option" data-action="group-swap" data-from="'+id+'" data-to="'+p.id+'">'+
        esc(groupPlayer(p.id)?.name || '')+' <span>↔</span></button>').join('')+'</div>').join('') || '<p class="hint">Нет доступных подгрупп.</p>'}</div>`);
}
function playerReplacementPanel() {
  if (!state.tournament.generated || !state.players.length) return '';
  return '<section class="panel"><div class="section-head"><h2>Замена игрока</h2></div>'+
    '<p class="muted">Новый игрок займёт то же место в сетке. Ставки на его матчи будут возвращены на балансы.</p>'+
    '<form class="form-stack" data-form="replace-player">'+
    '<label class="field">Кого заменить<select class="input" name="playerId" required>'+
    '<option value="" selected disabled>Выберите игрока</option>'+
    state.players.map(p=>'<option value="'+p.id+'">'+esc(p.name)+' · '+esc(p.pool || 'сетка')+'</option>').join('')+
    '</select></label><label class="field">ФИО нового игрока<input name="name" maxlength="100" required placeholder="Имя и фамилия"></label>'+
    '<label class="field">Рейтинг нового игрока<input name="rating" type="number" min="0" max="5" step="0.01" placeholder="Без рейтинга"></label>'+
    '<p class="hint">Без рейтинга для коэффициентов используется значение '+fmt(state.tournament.unratedRating)+
    '. Замена доступна, пока у выбранного игрока нет начатых или завершённых матчей.</p>'+
    '<div class="form-actions"><button type="submit" class="btn btn-primary">Проверить замену</button></div></form></section>';
}
function groupEditorPage() {
  if (!state.groupEditor) return '<div class="panel">'+empty('Редактор пока недоступен','Создайте сетку независимых групп в настройках.')+'</div>';
  if (!groupDraft) makeGroupDraft();
  const cards=poolCodes.map(code=>{
    const members=groupDraft.pools.filter(p=>p.pool===code), editable=canMoveGroup(code);
    const total=members.reduce((n,p)=>n+(groupPlayer(p.id)?.effectiveRating || 0),0);
    return `<section class="group-card" data-group-card="${code}">
      <div class="group-card-head"><h3>Подгруппа ${code}</h3><span class="division-badge">${fmt(total)} р.</span></div>
      ${!editable ? '<p class="hint">В группе уже начались матчи</p>' : ''}
      <div class="group-members">${members.map(p=>{
        const player=groupPlayer(p.id);
        return `<div class="group-member" data-drop-player="${p.id}" ${editable?'draggable="true" data-drag-player="'+p.id+'"':''}>
          <div><strong>${esc(player?.name || '')}</strong><small>Рейтинг ${fmt(player?.effectiveRating ?? 0)}${player?.rating==null?' · без рейтинга':''}</small></div>
          <button type="button" class="move-button" data-action="group-move" data-id="${p.id}" ${editable?'':'disabled'} aria-label="Переместить ${esc(player?.name || '')}">↔</button></div>`;
      }).join('')}</div></section>`;
  }).join('');
  const configs=['A','B'].map(code=>{
    const config=groupDraft.divisions[code], editable=state.groupEditor.editable[code], disabled=editable?'':'disabled';
    const seeds=config.mode==='olympic' ? `<div class="seed-editor"><div class="section-head"><strong>Посев 1–8</strong>
      ${button('По рейтингу','group-seed-rating','ghost','', 'data-code="'+code+'" '+disabled)}</div>
      <div class="seed-list">${groupDraft.seeds[code].map((id,i)=>`<div class="seed-item"><span>${i+1}. ${esc(groupPlayer(id)?.name || '')}</span>
        <div><button type="button" class="move-button" data-action="group-seed-step" data-code="${code}" data-index="${i}" data-step="-1" ${!editable||i===0?'disabled':''}>↑</button>
        <button type="button" class="move-button" data-action="group-seed-step" data-code="${code}" data-index="${i}" data-step="1" ${!editable||i===7?'disabled':''}>↓</button></div></div>`).join('')}</div>
      <p class="hint">Четвертьфиналы 1–8, 4–5, 2–7, 3–6.</p></div>` : '';
    return `<section class="division-config"><h3>Сетка группы ${code}</h3>
      <label class="field">Формат<select class="input" data-group-mode="${code}" ${disabled}>
        ${Object.entries(modeNames).map(([v,l])=>'<option value="'+v+'" '+(config.mode===v?'selected':'')+'>'+esc(l)+'</option>').join('')}</select></label>
      ${['split_playoff','olympic'].includes(config.mode)?'<label class="check-field"><input type="checkbox" data-group-option="thirdPlace" data-code="'+code+'" '+(config.thirdPlace?'checked ':'')+disabled+'> Матч за 3-е место</label>':''}
      ${config.mode==='split_playoff'?'<label class="check-field"><input type="checkbox" data-group-option="consolation" data-code="'+code+'" '+(config.consolation?'checked ':'')+disabled+'> Розыгрыш мест 5–8</label>':''}
      ${seeds}</section>`;
  }).join('');
  return `<div class="admin-layout"><div class="notice">Перетащите игрока на другого или нажмите ↔ и выберите, с кем обменять. Каждая подгруппа сохраняет 4 места.</div>
    <div class="group-cards">${cards}</div>
    <div class="form-actions">${['A','B'].map(code=>button('Баланс '+code,'group-balance','secondary','', 'data-code="'+code+'" '+(state.groupEditor.editable[code]?'':'disabled'))).join('')}</div>
    <div class="format-options">${configs}</div>
    <div class="form-actions">${button('Проверить изменения','group-review','primary','check',groupDraft.dirty?'':'disabled')}
      ${button('Отменить изменения','group-reset','secondary','',groupDraft.dirty?'':'disabled')}</div>
    <p class="hint">После начала первого матча группа фиксируется. При перестроении незапущенной группы её ожидающие ставки возвращаются.</p>
  </div>`;
}
function privacyAdmin() {
  const p=state.privacy;
  if (!p) return '<div class="notice warn">Управление согласиями недоступно.</div>';
  const c=p.configuration || {}, ready=p.enabled && p.configured;
  const input=(label,name,value,placeholder,type='text')=>'<label class="field">'+label+
    '<input class="input" type="'+type+'" name="'+name+'" value="'+esc(value || '')+
    '" placeholder="'+esc(placeholder)+'" required></label>';
  const date=value=>value ? esc(new Date(value).toLocaleString('ru-RU')) : '—';
  return '<div class="admin-layout">' +
    (!p.enabled ? '<div class="notice warn">Сбор данных отключён в настройках сервера.</div>' : '')+
    '<section class="panel"><div class="section-head"><h2>Политика и согласие</h2></div>'+
    '<p class="muted">Укажите реальные сведения об операторе и обработке. Изменение текста потребует повторного согласия участников.</p>'+
    '<form class="form-stack" data-form="privacy-settings">'+
    input('ФИО оператора','operator',c.operator,'ФИО организатора')+
    input('Почта для обращений','contact',c.contact,'name@example.ru','email')+
    input('Срок хранения','retention',c.retention,'Укажите срок и момент его отсчёта')+
    input('Место хранения и получатели','location',c.location,'Укажите фактические хостинг, базу и обработчиков')+
    '<button class="btn btn-primary" type="submit" '+(p.enabled?'':'disabled')+'>Сохранить документы</button></form></section>'+
    '<section class="panel"><h2>Общая ссылка для регистрации</h2><p class="muted">Отправьте одну ссылку участникам. По ней они введут ФИО, подтвердят согласие и получат доступ. Любой, кому перешлют ссылку, тоже сможет зарегистрироваться.</p>'+
    '<div class="form-actions">'+button(p.sharedInvite?'Создать новую ссылку':'Создать ссылку','privacy-shared-create','primary')+
    (p.sharedInvite?button('Отозвать ссылку','privacy-shared-revoke','secondary','','data-id="'+p.sharedInvite.id+'"'):'')+'</div>'+
    (p.sharedInvite?'<p class="hint">Ссылка действует с '+date(p.sharedInvite.createdAt)+'. Новая ссылка отключит прежнюю.</p>':'')+'</section>'+
    '<section class="panel"><h2>Личные приглашения</h2><p class="muted">Создайте личное приглашение и передайте код адресату по закрытому каналу. Существующий аккаунт сохранит баланс.</p>'+
    '<form class="form-stack" data-form="privacy-invite">'+input('ФИО приглашённого','name','','ФИО участника')+
    '<button class="btn btn-primary" type="submit" '+(ready?'':'disabled')+'>Создать приглашение</button></form>'+
    '<div class="privacy-list">'+p.invites.map(i=>'<div class="privacy-row"><span><strong>'+esc(i.name)+'</strong><small>'+
      (i.usedAt?'Использовано':i.revokedAt?'Отозвано':'Действует')+' · '+date(i.createdAt)+'</small></span>'+
      '<div class="form-actions">'+(!i.usedAt && !i.revokedAt?button('Отозвать','privacy-revoke-invite','secondary','','data-id="'+i.id+'"'):'')+
      button('Удалить приглашение','delete-invite','danger','','data-id="'+i.id+'"')+'</div></div>').join('')+'</div></section>'+
    '<section class="panel"><h2>Доступ участников</h2><div class="privacy-list">'+
    p.members.map(m=>'<div class="privacy-row"><span><strong>'+esc(m.name)+'</strong><small>'+
      (m.active?'Доступ открыт':m.withdrawnAt?'Согласие отозвано':m.revokedAt?'Доступ закрыт':'Ожидает согласия')+
      '</small></span><div class="form-actions">'+(m.approvedAt && !m.revokedAt?button('Закрыть доступ','privacy-revoke-member','secondary','','data-id="'+m.id+'"'):'')+
      button('Удалить аккаунт','delete-user','danger','','data-id="'+m.id+'"')+'</div></div>').join('')+'</div></section>'+
    '<section class="panel"><h2>Журнал согласий</h2><p class="muted">Последние 200 записей.</p><div class="privacy-list">'+
    p.records.map(r=>'<div class="privacy-row"><span><strong>'+esc(r.name)+'</strong><small>'+date(r.acceptedAt)+
      (r.withdrawnAt?' · Отозвано '+date(r.withdrawnAt):'')+'</small></span>'+
      button('Текст','privacy-record','secondary','','data-id="'+r.id+'"')+'</div>').join('')+'</div></section></div>';
}
async function showPrivacyInfo() {
  const info=await api('/api/access');
  showDialog('Персональные данные', (info.documents ?
    '<details class="privacy-document"><summary>Политика</summary><p>'+esc(info.documents.policy)+'</p></details>'+
    '<details class="privacy-document"><summary>Согласие</summary><p>'+esc(info.documents.consent)+'</p></details>' :
    '<p class="muted">Политика ещё не настроена.</p>')+
    (state.me?'<div class="form-actions">'+button('Отозвать согласие','privacy-withdraw','secondary')+'</div>':''));
}
function adminPage() {
  if (!state.admin) return adminLogin();
  const tabs = [['config','Настройки'],['groups','Группы и сетки'],['courts','Корты'],['matches','Матчи'],['users','Регистрации'],['privacy','Согласия']];
  return heading('Кабинет организатора','Настройка турнира, управление матчами и участниками.')+
    (state.network?.phoneUrl ? '<div class="notice lan-notice"><span>Для телефона в той же сети Wi-Fi · <a href="'+
      esc(state.network.phoneUrl)+'">'+esc(state.network.phoneUrl)+'</a></span>'+button('Скопировать ссылку','phone-link','secondary')+'</div>' : '')+
    '<div class="toolbar"><div class="tabs">'+tabs.map(([v,l])=>'<button type="button" class="tab '+
      (adminTab===v?'active':'')+'" data-action="admin-tab" data-value="'+v+'">'+l+'</button>').join('')+'</div></div>'+
    (adminTab==='config'?adminConfig():adminTab==='groups'?playerReplacementPanel()+groupEditorPage():adminTab==='courts'?courtEditorPage():adminTab==='matches'?adminMatches():adminTab==='privacy'?privacyAdmin():registrations());
}
function render() {
  if (!state) return;
  const previous=document.querySelector('[data-court-scroll]');
  const scroll=previous ? [previous.scrollLeft,previous.scrollTop] : null;
  const view = {overview, matches:matchesPage, bracket:bracketPage, courts:courtsPage, ratings:ratingsPage, bets:betsPage, admin:adminPage}[page]();
  app.innerHTML = shell(view);
  const next=document.querySelector('[data-court-scroll]');
  if (next && scroll) { next.scrollLeft=scroll[0]; next.scrollTop=scroll[1]; }
}

function showDialog(title, body, context = null) {
  modalContext = context;
  dialog.innerHTML = `<div class="dialog-head"><h2 id="dialog-title">${esc(title)}</h2>
    <button class="icon-btn" type="button" data-action="close-dialog" aria-label="Закрыть">${icon('close')}</button></div>
    ${body}<div class="dialog-error" role="alert"></div>`;
  if (!dialog.open) dialog.showModal();
  dialog.querySelector('input, select, button[type="submit"]')?.focus();
}
function closeDialog() { if (dialog.open) dialog.close(); modalContext = null; }
function authDialog(mode = 'login') {
  const register = mode === 'register';
  if (state?.closed && register) {
    location.assign('/t/'+tournamentPath+'/access?view=register'); return;
  }
  showDialog(register ? 'Регистрация' : 'Вход в аккаунт',
    `<p class="muted">${register ? 'Укажите ФИО. После регистрации вы получите 1 000 виртуальных очков и код доступа.' :
      'Введите ФИО и сохранённый код доступа.'}</p>
    <form class="form-stack" data-form="${register?'register':'login'}">
      <label class="field">ФИО<input name="name" autocomplete="name" maxlength="100" required placeholder="Иванов Иван Иванович"></label>
      ${register ? '' : '<label class="field">Код доступа<input name="code" autocomplete="current-password" maxlength="200" required></label>'}
      <button type="submit" class="btn btn-primary">${register?'Зарегистрироваться':'Войти'}</button>
    </form>
    <div class="form-actions"><span class="hint">${register?'Уже есть аккаунт?':'Первый раз здесь?'}</span>
      ${button(register?'Войти':'Зарегистрироваться',register?'auth-login':'auth-register','ghost')}</div>`);
}
function codeDialog(code, title = 'Сохраните код доступа') {
  showDialog(title, `<p class="muted">Передайте код владельцу аккаунта или сохраните его для следующего входа. Код показывается только сейчас.</p>
    <div class="code-box" id="secret-code">${esc(code)}</div>
    <div class="form-actions">${button('Скопировать','copy-code','secondary','copy')}
      ${button('Готово','close-dialog','primary','check')}</div>`);
}
function rulesDialog() {
  showDialog('Правила пула', `<div class="rule-list">
    ${[
      ['Баланс','При регистрации начисляется 1 000 очков. Пополнений нет.'],
      ['Ставки','Одна ставка на матч, от 50 очков до текущего баланса. На собственные матчи и после старта ставить нельзя.'],
      ['Коэффициент','Рассчитывается по разнице рейтингов на шкале 0–5. Для игроков без рейтинга используется расчётное значение организатора. Оценка вероятности ограничена 5–95%, коэффициент равен 1 / вероятность. Принятые ставки сохраняют коэффициент.'],
      ['Начисление','При победе начисляется сумма ставки × коэффициент с округлением вниз. При проигрыше начисления нет.'],
      ['Результаты','Один подтверждённый игрок может завершить свой матч. Организатор может исправить счёт. Начисления пересчитываются, а ранее потраченная разница удерживается из будущих начислений.'],
      ['Сквош · BO3','Побеждает игрок, выигравший два гейма. Возможный счёт матча 2:0 или 2:1. Гейм играют до 11 очков с преимуществом в 2.'],
      ['Группы','Группы A и B по 8 игроков независимы. В каждой можно выбрать круговой формат, подгруппы или олимпийскую сетку. При равенстве двух игроков учитывается личная встреча. При равенстве трёх и более учитывается разница геймов, далее личная встреча двух игроков и рейтинг.']
    ].map((r,i)=>'<div class="rule"><span class="rule-number">0'+(i+1)+'</span><div><strong>'+esc(r[0])+'</strong><p>'+esc(r[1])+'</p></div></div>').join('')}
    </div><div class="form-actions">${button('Закрыть','close-dialog','secondary')}</div>`);
}
function betDialog(id, playerId) {
  const m = state.matches.find(x=>x.id===id);
  if (!m || !acceptingBets(m)) { toast('Приём ставок закрыт.'); return; }
  if (!state.me) {
    showDialog('Вход для ставки', `<p class="muted">Войдите как участник или зарегистрируйтесь, чтобы сделать ставку.</p>
      <div class="form-actions">${button('Войти','auth-login','primary')}${button('Регистрация','auth-register','secondary')}</div>`);
    return;
  }
  if ([m.a,m.b].some(p=>p && key(p.name)===state.me.nameKey)) { toast('На собственный матч ставить нельзя.'); return; }
  if (state.myBets.some(b=>b.matchId===id)) { toast('На этот матч уже есть ставка.'); return; }
  const i = m.a?.id===playerId ? 0 : m.b?.id===playerId ? 1 : -1;
  if (i<0) return;
  const p = i===0 ? m.a : m.b, coef = m.odds[i];
  if (state.me.balance<50) {
    showDialog('Недостаточно очков','<p class="muted">Для ставки нужно минимум 50 очков.</p>');
    return;
  }
  const amount = Math.min(100,state.me.balance);
  showDialog('Ставка на матч №'+m.num, `<p class="muted">Победа <strong>${esc(p.name)}</strong> · коэффициент <strong>${odd(coef)}</strong></p>
    <form class="form-stack" data-form="bet">
      <label class="field">Сумма ставки<input name="stake" type="number" min="50" max="${state.me.balance}" step="1" value="${amount}" required></label>
      <div class="hint">Доступно ${fmt(state.me.balance)} очков</div>
      <div class="payout-preview"><span>При победе</span><strong id="payout-value">${fmt(Math.floor(amount*Math.round(coef*100)/100))} очк.</strong></div>
      <button type="submit" class="btn btn-primary">Подтвердить ставку</button>
    </form>`, {type:'bet', id, playerId, coef});
}
function reportDialog(id, management=false, correction=false) {
  const m = state.matches.find(x=>x.id===id);
  if (management ? (!state.admin || m?.status!==(correction?'finished':'started')) : !m?.canReport) return;
  const games=correction ? m.gameScores || [] : management ? [] : m.myReport || [];
  showDialog((correction?'Исправление результата · №':management?'Результат организатора · №':'Отчёт BO3 · №')+m.num, `<p class="muted">Первый — <strong>${esc(m.a.name)}</strong><br>Второй — <strong>${esc(m.b.name)}</strong></p>
    ${!correction && m.reports.length ? '<div class="notice">'+m.reports.map(r=>esc(r.name)+' · '+esc(r.gameScores.map(g=>g.join(':')).join(', '))).join('<br>')+'</div>' : ''}
    ${correction?'<div class="notice warn">Начисления будут пересчитаны. Ставки на изменившиеся пары вернутся. Если прежнее начисление уже потрачено, разница будет учтена в будущих начислениях.</div>':''}
    <form class="form-stack" data-form="${correction?'correct-result':management?'admin-result':'report'}">
      ${[0,1,2].map(i=>`<div class="game-input-row"><strong>Гейм ${i+1}${i===2?'*':''}</strong>
        <label class="field">Первый<input name="gameA${i}" type="number" min="0" max="999" step="1" value="${esc(games[i]?.[0] ?? '')}" ${i<2?'required':''}></label>
        <label class="field">Второй<input name="gameB${i}" type="number" min="0" max="999" step="1" value="${esc(games[i]?.[1] ?? '')}" ${i<2?'required':''}></label>
      </div>`).join('')}
      <div class="hint">* Третий гейм нужен при 1:1. Гейм до 11 очков, после 10:10 — до преимущества в 2.</div>
      <div class="payout-preview"><span>Счёт матча</span><strong id="report-score">—</strong></div>
      <div class="hint">${correction?'Исправление обновит результат и начисления.':
        'Отправка завершит матч и рассчитает ставки.'}</div>
      <button class="btn btn-primary" type="submit">${correction?'Сохранить исправление':management?'Зафиксировать результат':'Отправить отчёт'}</button>
    </form>`, {type:correction?'correct-result':management?'admin-result':'report', id, revision:m.resultRevision});
}
function reportData(data) {
  const games=[];
  let a=0,b=0;
  for (let i=0;i<3;i++) {
    const av=data['gameA'+i], bv=data['gameB'+i];
    if ((av==='' || av==null) && (bv==='' || bv==null)) {
      if (i<2) return {error:'Заполните первые два гейма.'};
      break;
    }
    if (av==='' || av==null || bv==='' || bv==null) return {error:'Заполните оба очка гейма.'};
    const x=Number(av), y=Number(bv), hi=Math.max(x,y), lo=Math.min(x,y);
    if (a===2 || b===2) return {error:'Лишний гейм после победы.'};
    if (!Number.isInteger(x) || !Number.isInteger(y) || lo<0 || hi>999 ||
        !((hi===11 && lo<=9) || (hi>11 && hi-lo===2 && lo>=10)))
      return {error:'Гейм до 11 с преимуществом в 2.'};
    games.push([x,y]); if (x>y) a++; else b++;
  }
  if (a!==2 && b!==2) return {error:'При 1:1 нужен третий гейм.'};
  return {games,score:a+':'+b};
}
function resolveDialog(id) {
  const m=state.matches.find(x=>x.id===id);
  if (!state.admin || !m?.reports.length || m.status!=='started') return;
  showDialog('Утвердить отчёт · №'+m.num, `<p class="muted">Выберите один из отчётов игроков. После утверждения результат и начисления окончательны.</p>
    <form class="form-stack" data-form="resolve">
      ${m.reports.map(r=>`<label class="format-option"><input type="radio" name="reportUser" value="${r.userId}" required>
        <span><strong>${esc(r.name)}</strong><small>${esc(r.gameScores.map(g=>g.join(':')).join(', '))}</small></span></label>`).join('')}
      <button class="btn btn-primary" type="submit">Утвердить</button>
    </form>`, {type:'resolve',id});
}
function confirmAction(title, text, label, action, id = '') {
  showDialog(title, `<p class="muted">${esc(text)}</p><div class="form-actions">
    <button class="btn btn-primary" type="button" data-action="${action}" data-id="${id}">${esc(label)}</button>
    ${button('Отмена','close-dialog','secondary')}</div>`);
}
function navigate(target) {
  if (!Object.hasOwn(pages,target)) return;
  menuOpen = false;
  if (page===target) { render(); return; }
  location.hash = target;
}
function demoRoster() {
  const names = ['Алексей Волков','Мария Соколова','Дмитрий Орлов','Анна Белова','Илья Морозов','Елена Лебедева',
    'Максим Козлов','Ольга Новикова','Артём Петров','Ирина Павлова','Никита Фёдоров','Дарья Зайцева',
    'Павел Васильев','Софья Семёнова','Роман Егоров','Виктория Кузнецова'];
  draft.players = names.map((name,i)=>({name, rating:i>=10 ? null : Math.round((5-i*0.3)*100)/100, division:i<8?'A':'B'}));
  const preview=previewPools();
  draft.players.forEach((p,i)=>{ p.pool=draft.distribution==='manual' ? poolCodes[Math.floor(i/4)] : preview[i]; });
  draft.dirty = true; render(); toast('Пример состава добавлен. Сохраните настройки.');
}
async function handleAction(el) {
  const action = el.dataset.action, id = Number(el.dataset.id);
  switch (action) {
    case 'navigate': return navigate(el.dataset.page);
    case 'go-matches': return navigate('matches');
    case 'go-admin': return navigate('admin');
    case 'menu-toggle': menuOpen=!menuOpen; return render();
    case 'menu-close': menuOpen=false; return render();
    case 'close-dialog': return closeDialog();
    case 'auth-login': return authDialog('login');
    case 'auth-register': return authDialog('register');
    case 'rules': return rulesDialog();
    case 'privacy-info': return showPrivacyInfo();
    case 'privacy-withdraw': return confirmAction('Отозвать согласие?',
      'Доступ к турниру закроется. Запись об отзыве сохранится для обработки запроса.',
      'Отозвать','privacy-confirm-withdraw');
    case 'privacy-confirm-withdraw':
      await api('/api/access/withdraw',{}); location.assign('/t/'+tournamentPath+'/access'); return;
    case 'privacy-shared-create':
      if (state.privacy?.sharedInvite) return confirmAction('Создать новую ссылку?',
        'Старая ссылка перестанет работать. Доступ зарегистрированных участников сохранится.',
        'Создать','privacy-confirm-shared-create');
    case 'privacy-confirm-shared-create': {
      const invite=await api('/api/admin/privacy/shared-invites',{});
      const url=location.origin+'/t/'+(tournamentPath || 'main')+'/access#invite='+encodeURIComponent(invite.token);
      await refresh();
      return showDialog('Общая ссылка', '<p class="muted">Скопируйте и отправьте участникам. Ссылка показывается один раз.</p>'+
        '<div class="code-box" id="secret-code">'+esc(url)+'</div><div class="form-actions">'+
        button('Скопировать','copy-code','secondary')+button('Готово','close-dialog','primary')+'</div>');
    }
    case 'privacy-shared-revoke': return confirmAction('Отозвать общую ссылку?',
      'Новые регистрации по ней прекратятся. Доступ зарегистрированных участников сохранится.',
      'Отозвать','privacy-confirm-shared-revoke',id);
    case 'privacy-confirm-shared-revoke':
      await api('/api/admin/privacy/shared-invites/'+id+'/revoke',{}); closeDialog(); await refresh();
      return toast('Ссылка отозвана.');
    case 'privacy-record': {
      const r=await api('/api/admin/privacy/consents/'+id);
      return showDialog('Запись согласия', '<p>'+esc(r.name)+' · '+esc(r.accepted_at)+'</p>'+
        '<p class="hint">Версия '+esc(r.version)+(r.withdrawn_at?' · Отозвано '+esc(r.withdrawn_at):'')+'</p>'+
        '<div class="privacy-document-text">'+esc(r.document)+'</div>'+
        (r.policy?'<details class="privacy-document"><summary>Политика на момент согласия</summary><p>'+esc(r.policy)+'</p></details>':''));
    }
    case 'privacy-revoke-invite': return confirmAction('Отозвать приглашение?',
      'Код приглашения перестанет работать.','Отозвать','privacy-confirm-invite',id);
    case 'privacy-confirm-invite':
      await api('/api/admin/privacy/invites/'+id+'/revoke',{}); closeDialog(); await refresh(); return toast('Приглашение отозвано.');
    case 'delete-invite': {
      const invite=state.privacy?.invites.find(i=>i.id===id);
      if (!invite) return;
      return confirmAction('Удалить приглашение?',invite.name+'. Код перестанет работать. Доступ уже зарегистрированного аккаунта сохранится.',
        'Удалить','confirm-delete-invite',id);
    }
    case 'reset-bets-preview': {
      const plan=await api('/api/admin/bets/reset-preview',{});
      return showDialog('Удалить все ставки?','<p>Ставок к возврату '+plan.count+' на '+fmt(plan.stake)+' очков.</p>'+
        (plan.payout?'<div class="notice warn">Ранее начисленные выигрыши на '+fmt(plan.payout)+' очков будут отменены.</div>':'')+
        '<p class="hint">История возвратов ('+plan.archivedCount+') также будет удалена. Записи движения баланса сохранятся. Отменить удаление нельзя.</p>'+
        '<div class="form-actions">'+button('Удалить и вернуть очки','reset-bets-confirm','danger')+
        button('Отмена','close-dialog','secondary')+'</div>',{type:'reset-bets',revision:plan.revision});
    }
    case 'reset-bets-confirm':
      if (modalContext?.type!=='reset-bets') return;
      await api('/api/admin/bets/reset',{revision:modalContext.revision,confirmed:true});
      closeDialog(); await refresh(); return toast('Ставки удалены, очки возвращены.');
    case 'confirm-delete-invite':
      await api('/api/admin/privacy/invites/'+id+'/delete',{confirmed:true});
      closeDialog(); await refresh(); return toast('Приглашение удалено.');
    case 'delete-user': {
      const plan=await api('/api/admin/users/'+id+'/delete-preview',{});
      return showDialog('Удалить аккаунт?','<p><strong>'+esc(plan.name)+'</strong></p>'+
        '<div class="notice warn">Будут удалены аккаунт, его сеансы, ставки и записи согласия. Баланс '+fmt(plan.balance)+
        ' очков исчезнет. Ставок '+plan.betCount+', из них ожидающих '+plan.pendingCount+'.</div>'+
        '<p class="hint">Записей согласия '+plan.consentCount+', отчётов '+plan.reportCount+'. Результаты матчей и состав турнира сохранятся.'+
        (plan.roster?' Имя игрока останется в составе.':'')+' Отменить удаление нельзя.</p>'+
        '<div class="form-actions">'+button('Удалить аккаунт','confirm-delete-user','danger')+
        button('Отмена','close-dialog','secondary')+'</div>',{type:'delete-user',id,revision:plan.revision});
    }
    case 'confirm-delete-user':
      if (modalContext?.type!=='delete-user') return;
      await api('/api/admin/users/'+modalContext.id+'/delete',{revision:modalContext.revision,confirmed:true});
      closeDialog(); await refresh(); return toast('Аккаунт удалён.');
    case 'privacy-revoke-member': return confirmAction('Закрыть доступ?',
      'Сеансы участника будут завершены. История турнира сохранится.','Закрыть доступ','privacy-confirm-member',id);
    case 'privacy-confirm-member':
      await api('/api/admin/privacy/members/'+id+'/revoke',{}); closeDialog(); await refresh(); return toast('Доступ закрыт.');
    case 'bet': return betDialog(id,Number(el.dataset.player));
    case 'report-match': return reportDialog(id);
    case 'admin-result': return reportDialog(id,true);
    case 'admin-correct-result': return reportDialog(id,true,true);
    case 'resolve-match': return resolveDialog(id);
    case 'verify-user':
      return confirmAction(el.dataset.verified==='true'?'Подтвердить игрока?':'Отозвать подтверждение?',
        el.dataset.verified==='true'?'Убедитесь, что аккаунт принадлежит указанному игроку. Подтверждение разрешит вносить результаты его матчей.':
        'Игрок потеряет право отправлять отчёты.','Подтвердить','confirm-verify',id+'_'+el.dataset.verified);
    case 'confirm-verify': {
      const [userId,verified]=el.dataset.id.split('_');
      await api('/api/admin/users/'+userId+'/verify',{verified:verified==='true'});
      closeDialog(); await refresh(); return toast('Статус игрока обновлён.');
    }
    case 'match-filter': filter=el.dataset.value; return render();
    case 'match-group': matchGroup=el.dataset.value; matchSubgroup='all'; matchRound='all'; return render();
    case 'admin-filter': adminFilter=el.dataset.value; return render();
    case 'admin-group': adminGroup=el.dataset.value; adminSubgroup='all'; return render();
    case 'admin-layout': adminLayout=el.dataset.value; return render();
    case 'admin-tab': adminTab=el.dataset.value; return render();
    case 'admin-matches': adminTab='matches'; return render();
    case 'go-groups': adminTab='groups'; return navigate('admin');
    case 'go-courts': adminTab='courts'; return navigate('admin');
    case 'phone-link':
      if (!state.network?.phoneUrl) return;
      return showDialog('Ссылка для телефона','<p class="muted">Телефон и компьютер должны быть в одной сети Wi-Fi.</p>'+
        '<label class="field">Адрес<input class="input" id="phone-url" readonly value="'+esc(state.network.phoneUrl)+'"></label>'+
        '<div class="form-actions">'+button('Скопировать','copy-phone','primary')+'</div>');
    case 'copy-phone': {
      const field=document.querySelector('#phone-url');
      if (!field) return;
      try { await navigator.clipboard.writeText(field.value); toast('Ссылка скопирована.'); }
      catch { field.focus(); field.select(); toast('Ссылка выделена для копирования.'); }
      return;
    }
    case 'court-view':
      courtList=el.dataset.value==='list'; courtVertical=el.dataset.value==='columns'; return render();
    case 'court-zoom':
      courtZoom=Math.max(60,Math.min(150,courtZoom+Number(el.dataset.step))); return render();
    case 'court-move': return courtMoveDialog(id);
    case 'court-place': return courtPlaceDialog(Number(el.dataset.court),Number(el.dataset.slot));
    case 'court-unassign':
      if (!courtDraft) return;
      courtDraft.assignments=courtDraft.assignments.filter(a=>a.matchId!==id);
      courtDraft.dirty=true; courtDraft.touched=true; closeDialog(); return render();
    case 'court-auto':
      if (!courtDraft) return;
      if (courtDraft.assignments.length) return confirmAction('Перераспределить матчи?',
        'Ручные назначения незапущенных матчей будут заменены.','Перераспределить','court-auto-confirm');
      return autoPlaceCourts();
    case 'court-auto-confirm': return autoPlaceCourts();
    case 'court-reset':
      if (courtDraft?.dirty) return confirmAction('Загрузить сохранённое?',
        'Несохранённые изменения расписания будут сброшены.','Загрузить','court-reset-confirm');
      courtDraft=null; courtExtra=0; return render();
    case 'court-reset-confirm':
      courtDraft=null; courtExtra=0; closeDialog(); return render();
    case 'court-publish': {
      if (!courtDraft || courtIssues(state.matches,courtDraft.settings,courtDraft.assignments).length) return;
      const missing=state.matches.length-courtDraft.assignments.length;
      return confirmAction('Опубликовать расписание?',
        'Игроки увидят назначения кортов и времени.'+(missing?' Без назначения останется матчей '+missing+'.':''),
        'Опубликовать','court-publish-confirm');
    }
    case 'court-publish-confirm':
      if (!courtDraft) return;
      await api('/api/admin/courts',{schedule:{settings:courtDraft.settings,assignments:courtDraft.assignments},revision:courtDraft.revision});
      courtDraft=null; courtExtra=0; closeDialog(); await refresh(); return toast('Расписание опубликовано.');
    case 'group-move': return groupSwapDialog(Number(el.dataset.id));
    case 'group-swap':
      swapGroupPlayers(el.dataset.from,el.dataset.to); closeDialog(); return render();
    case 'group-reset': groupDraft=null; return render();
    case 'group-balance': {
      const code=el.dataset.code;
      if (!state.groupEditor.editable[code]) return;
      const members=groupDraft.pools.filter(p=>p.pool[0]===code);
      const balanced=balanceSubgroups(members.map(p=>({id:p.id,rating:groupPlayer(p.id).effectiveRating})));
      for (const p of members) p.pool=code+balanced.get(p.id);
      groupDraft.dirty=true; return render();
    }
    case 'group-seed-step': {
      const code=el.dataset.code, i=Number(el.dataset.index), j=i+Number(el.dataset.step);
      if (!state.groupEditor.editable[code] || j<0 || j>7) return;
      const order=groupDraft.seeds[code]; [order[i],order[j]]=[order[j],order[i]];
      groupDraft.dirty=true; return render();
    }
    case 'group-seed-rating': {
      const code=el.dataset.code;
      if (!state.groupEditor.editable[code]) return;
      groupDraft.seeds[code].sort((a,b)=>groupPlayer(b).effectiveRating-groupPlayer(a).effectiveRating || a-b);
      groupDraft.dirty=true; return render();
    }
    case 'group-review': {
      const layout=structuredClone({pools:groupDraft.pools,divisions:groupDraft.divisions,seeds:groupDraft.seeds});
      const plan=await api('/api/admin/groups/preview',{layout});
      if (!plan.divisions.length) { groupDraft=null; render(); return toast('Изменений нет.'); }
      groupPreview={layout,revision:plan.revision};
      showDialog('Проверка изменений','<p class="muted">Будут перестроены группы '+esc(plan.divisions.join(', '))+'.</p>'+
        '<div class="notice warn">'+(plan.refundCount ? 'Ожидающие ставки в этих группах будут отменены. Очки вернутся на балансы. Ставок к возврату '+plan.refundCount+'.' :
          'Ожидающих ставок для возврата нет.')+'</div>'+
        (plan.closedCount?'<p class="hint">Закрытый приём сохранится для совпадающих позиций сетки. Проверьте новые матчи после перестроения.</p>':'')+
        (draft?.dirty?'<p class="hint">Несохранённые настройки турнира будут сброшены.</p>':'')+'<div class="form-actions">'+
        button('Применить изменения','group-apply','primary','check')+button('Назад','close-dialog','secondary')+'</div>');
      return;
    }
    case 'group-apply':
      if (!groupPreview) return;
      await api('/api/admin/groups/apply',{...groupPreview,confirmed:true});
      draft=null; groupDraft=null; groupPreview=null; courtDraft=null; closeDialog(); await refresh(); return toast('Группы и сетки обновлены.');
    case 'replace-player-apply': {
      if (modalContext?.type!=='replace-player') return;
      await api('/api/admin/players/replace/apply',{...modalContext.input,revision:modalContext.revision,confirmed:true});
      closeDialog(); await refresh(); return toast('Игрок заменён. Ставки на его матчи возвращены.');
    }
    case 'logout-user':
      await api('/api/logout',{role:'user'}); await refresh(); return toast('Вы вышли из аккаунта игрока.');
    case 'logout-admin':
      await api('/api/logout',{role:'admin'}); draft=null; groupDraft=null; groupPreview=null; courtDraft=null;
      adminTab='config'; await refresh(); return toast('Вы вышли из кабинета организатора.');
    case 'add-player':
      if (draft && draft.players.length<16) { draft.players.push({name:'',rating:null,pool:nextPool(),division:nextDivision()}); draft.dirty=true; render();
        document.querySelector('[data-player-index="'+(draft.players.length-1)+'"][data-field="name"]')?.focus(); }
      return;
    case 'remove-player':
      draft.players.splice(Number(el.dataset.index),1); draft.dirty=true; return render();
    case 'demo-roster':
      if (draft.players.length) return confirmAction('Заменить черновик?','Текущий состав в форме будет заменён примером.',
        'Заменить','confirm-demo');
      return demoRoster();
    case 'confirm-demo': closeDialog(); return demoRoster();
    case 'generate':
      if (draft?.dirty) return toast('Сначала сохраните настройки.');
      await api('/api/admin/generate',{}); adminTab='matches'; await refresh(); return toast('Сетка создана.');
    case 'start-match':
      return confirmAction('Закрыть приём ставок?','Отметка начала матча немедленно закроет ставки.',
        'Матч начался','confirm-start',id);
    case 'close-bets':
    case 'reopen-bets': {
      const reopen=el.dataset.action==='reopen-bets';
      el.disabled=true;
      try {
        await api('/api/admin/matches/'+id+(reopen?'/reopen-bets':'/close-bets'),{});
        await refresh();
        return toast(reopen?'Приём ставок открыт.':'Приём ставок закрыт.');
      } finally { el.disabled=false; }
    }
    case 'confirm-start':
      await api('/api/admin/matches/'+id+'/start',{}); closeDialog(); await refresh(); return toast('Приём ставок закрыт.');
    case 'reset-code':
      return confirmAction('Выдать новый код?','Старый код и активные сеансы участника будут отключены.',
        'Выдать код','confirm-reset',id);
    case 'confirm-reset': {
      const result = await api('/api/admin/users/'+id+'/reset-code',{});
      return codeDialog(result.code,'Новый код доступа');
    }
    case 'copy-code': {
      const node = document.querySelector('#secret-code');
      if (!node) return;
      try { await navigator.clipboard.writeText(node.textContent); toast('Код скопирован.'); }
      catch {
        const range = document.createRange(); range.selectNodeContents(node);
        const selection = window.getSelection(); selection.removeAllRanges(); selection.addRange(range);
        toast('Код выделен. Скопируйте его вручную.');
      }
      return;
    }
    case 'retry': return init();
  }
}
document.addEventListener('click', async (event) => {
  const el = event.target.closest('[data-action]');
  if (!el || el.disabled) return;
  try { await handleAction(el); }
  catch (error) { showError(error); }
});
function showError(error) {
  const message = error?.message || 'Не удалось выполнить действие.';
  if (dialog.open) dialog.querySelector('.dialog-error').textContent = message;
  else toast(message);
}
dialog.addEventListener('close', () => { modalContext=null; });
dialog.addEventListener('click', e => { if (e.target===dialog) closeDialog(); });
document.addEventListener('input', (event) => {
  const el = event.target;
  if (el.hasAttribute('data-court-zoom')) {
    courtZoom=Number(el.value);
    document.querySelector('.court-table')?.style.setProperty('--court-cell-width',Math.round(180*courtZoom/100)+'px');
    const value=document.querySelector('#court-zoom-value');
    if (value) value.textContent=courtZoom+'%';
  }
  if (el.id==='match-search') {
    search=el.value;
    const results=document.querySelector('#match-results');
    if (results) results.innerHTML=matchResults();
  }
  if (el.id==='admin-match-search') {
    adminSearch=el.value;
    const results=document.querySelector('#admin-match-results');
    if (results) results.innerHTML=adminMatchResults();
  }
  if (draft && el.dataset.draft && (el.type!=='radio' || el.checked)) {
    draft[el.dataset.draft]=el.type==='checkbox' ? el.checked :
      ['unratedRating','ratingK'].includes(el.dataset.draft) && el.value!=='' ? Number(el.value) : el.value;
    draft.dirty=true;
  }
  if (draft && el.dataset.playerIndex!==undefined) {
    const player=draft.players[Number(el.dataset.playerIndex)];
    if (player) { player[el.dataset.field]=el.dataset.field==='rating' && el.value!=='' ? Number(el.value) : el.value; draft.dirty=true; }
    if (el.dataset.field==='rating') {
      const preview=previewPools();
      document.querySelectorAll('[data-pool-preview]').forEach(node=>{ node.textContent=preview[node.dataset.poolPreview] || '—'; });
      const summary=document.querySelector('#pool-summary');
      if (summary) summary.innerHTML=poolSummary();
    }
  }
  if (el.dataset.draft==='dynamicRating') render();
  if (el.dataset.draft==='unratedRating') {
    const preview=previewPools();
    document.querySelectorAll('[data-pool-preview]').forEach(node=>{ node.textContent=preview[node.dataset.poolPreview] || '—'; });
    const summary=document.querySelector('#pool-summary');
    if (summary) summary.innerHTML=poolSummary();
  }
  const reportForm=el.closest('form[data-form="report"],form[data-form="admin-result"],form[data-form="correct-result"]');
  if (reportForm) {
    const result=reportData(Object.fromEntries(new FormData(reportForm)));
    const score=document.querySelector('#report-score');
    if (score) score.textContent=result.score || result.error;
  }
  if (modalContext?.type==='bet' && el.name==='stake') {
    const n=Number(el.value);
    const preview=document.querySelector('#payout-value');
    if (preview) preview.textContent=(Number.isSafeInteger(n) && n>=0 ? fmt(Math.floor(n*Math.round(modalContext.coef*100)/100)) : '—')+' очк.';
  }
});
document.addEventListener('change', (event) => {
  const el=event.target;
  if (el.hasAttribute('data-admin-subgroup')) {
    adminSubgroup=el.value;
    if (adminSubgroup!=='all') adminGroup=adminSubgroup[0];
    return render();
  }
  if (el.hasAttribute('data-admin-court')) { adminCourt=el.value; return render(); }
  if (el.hasAttribute('data-court-filter')) { courtFilter=el.value; return render(); }
  if (el.hasAttribute('data-court-setting') && courtDraft) {
    const k=el.dataset.courtSetting;
    courtDraft.settings[k]=['courtCount','slotMinutes','restMinutes'].includes(k) ? Number(el.value) : el.value;
    courtDraft.dirty=true; courtDraft.touched=true; return render();
  }
  if (el.hasAttribute('data-match-subgroup')) {
    matchSubgroup=el.value;
    if (matchSubgroup!=='all') matchGroup=matchSubgroup[0];
    matchRound='all'; return render();
  }
  if (el.hasAttribute('data-match-round')) { matchRound=el.value; return render(); }
  if (groupDraft && el.dataset.groupMode) {
    groupDraft.divisions[el.dataset.groupMode].mode=el.value; groupDraft.dirty=true; return render();
  }
  if (groupDraft && el.dataset.groupOption) {
    groupDraft.divisions[el.dataset.code][el.dataset.groupOption]=el.checked; groupDraft.dirty=true; return render();
  }
  if (draft && el.dataset.unratedIndex!==undefined) {
    draft.players[Number(el.dataset.unratedIndex)].rating=el.checked ? null : Number(draft.unratedRating);
    draft.dirty=true; render(); return;
  }
  if (draft && el.hasAttribute('data-distribution')) {
    const preview=previewPools();
    if (el.value==='division_manual' && draft.distribution!=='division_manual')
      draft.players.forEach((p,i)=>{ p.division=preview[i]?.[0] || (i<8?'A':'B'); });
    if (el.value==='manual' && draft.distribution!=='manual') {
      draft.players.forEach((p,i)=>{ p.pool=preview[i]; });
    }
    draft.distribution=el.value; draft.dirty=true; render(); return;
  }
  if (draft && el.dataset.division && el.dataset.option) {
    draft.divisions[el.dataset.division][el.dataset.option]=el.type==='checkbox'?el.checked:el.value;
    draft.dirty=true; render(); return;
  }
  if (draft && el.dataset.field==='pool') {
    draft.players[Number(el.dataset.playerIndex)].pool=el.value; draft.dirty=true; render(); return;
  }
  if (draft && el.dataset.field==='division') {
    draft.players[Number(el.dataset.playerIndex)].division=el.value; draft.dirty=true; render(); return;
  }
  if (event.target.id==='import-user' && draft) {
    const u=state.registered.find(x=>x.id===Number(event.target.value));
    if (u && draft.players.length<16) { draft.players.push({name:u.name,rating:null,pool:nextPool(),division:nextDivision()}); draft.dirty=true; render(); }
  }
});
document.addEventListener('dragstart',e=>{
  const row=e.target.closest('[data-drag-player]');
  const card=e.target.closest('[data-court-match]');
  if (row && groupDraft) draggingPlayer=Number(row.dataset.dragPlayer);
  else if (card && courtDraft) courtDrag=Number(card.dataset.courtMatch);
  else return;
  e.dataTransfer.effectAllowed='move'; e.dataTransfer.setData('text/plain',String(draggingPlayer ?? courtDrag));
});
document.addEventListener('dragover',e=>{
  if (courtDrag!=null && e.target.closest('[data-court-cell]')) {
    e.preventDefault(); e.dataTransfer.dropEffect='move'; return;
  }
  const row=e.target.closest('[data-drop-player]');
  if (draggingPlayer!=null && row && canMoveGroup(draftPool(row.dataset.dropPlayer))) {
    e.preventDefault(); e.dataTransfer.dropEffect='move';
  }
});
document.addEventListener('drop',e=>{
  const cell=e.target.closest('[data-court-cell]');
  if (courtDrag!=null && cell) {
    e.preventDefault(); moveCourtMatch(courtDrag,Number(cell.dataset.court),Number(cell.dataset.slot)); courtDrag=null; return;
  }
  const row=e.target.closest('[data-drop-player]');
  if (draggingPlayer==null || !row) return;
  e.preventDefault(); swapGroupPlayers(draggingPlayer,Number(row.dataset.dropPlayer)); draggingPlayer=null; render();
});
document.addEventListener('dragend',()=>{ draggingPlayer=null; courtDrag=null; });
document.addEventListener('submit', async (event) => {
  const form=event.target.closest('form[data-form]');
  if (!form) return;
  event.preventDefault();
  const data = Object.fromEntries(new FormData(form));
  const submit=form.querySelector('button[type="submit"]');
  if (submit) submit.disabled=true;
  const errorNode=dialog.querySelector('.dialog-error');
  if (errorNode) errorNode.textContent='';
  try {
    switch (form.dataset.form) {
      case 'court-move':
        return moveCourtMatch(modalContext.id,Number(data.court),Number(data.slot));
      case 'court-place':
        return moveCourtMatch(Number(data.matchId),modalContext.court,modalContext.slot);
      case 'register': {
        const r=await api('/api/register',{name:data.name});
        codeDialog(r.code); await refresh(); break;
      }
      case 'login':
        await api('/api/login',data);
        if (state.closed && !(await api('/api/access')).hasAccess) {
          location.assign('/t/'+tournamentPath+'/access'); return;
        }
        closeDialog(); await refresh(); toast('Вход выполнен.'); break;
      case 'privacy-settings':
        await api('/api/admin/privacy/settings',data,'PUT'); await refresh();
        toast('Документы сохранены.'); break;
      case 'privacy-invite': {
        const invite=await api('/api/admin/privacy/invites',data);
        await refresh();
        showDialog('Личное приглашение','<p class="muted">Передайте этот одноразовый код приглашённому по закрытому каналу. Он откроет ссылку на турнир и введёт код.</p>'+
          '<div class="code-box" id="secret-code">'+esc(invite.token)+'</div><div class="form-actions">'+
          button('Скопировать','copy-code','secondary')+button('Готово','close-dialog','primary')+'</div>');
        break;
      }
      case 'admin-login':
        await api('/api/admin/login',data); draft=null; adminTab='config'; await refresh(); toast('Вход организатора выполнен.'); break;
      case 'config':
        await api('/api/admin/config',{title:draft.title,format:draft.format,divisions:draft.divisions,
          distribution:draft.distribution,unratedRating:draft.unratedRating,dynamicRating:draft.dynamicRating,
          ratingK:draft.ratingK,players:draft.players},'PUT');
        draft=null; groupDraft=null; courtDraft=null; await refresh(); toast('Настройки сохранены.'); break;
      case 'replace-player': {
        const input={playerId:Number(data.playerId),name:data.name,rating:data.rating===''?null:Number(data.rating)};
        const plan=await api('/api/admin/players/replace/preview',input);
        showDialog('Проверка замены','<p class="muted">'+esc(plan.oldName)+' → <strong>'+esc(plan.newName)+'</strong></p>'+
          '<div class="notice warn">Место в сетке и расписание сохранятся. Матчей с заменой '+plan.matchCount+
          '. Ставок к возврату '+plan.refundCount+' на '+fmt(plan.refundPoints)+' очков.</div>'+
          '<p class="hint">Коэффициенты этих матчей будут пересчитаны. После регистрации нового игрока подтвердите его во вкладке «Регистрации».</p>'+
          '<div class="form-actions">'+button('Подтвердить замену','replace-player-apply','primary','check')+
          button('Отмена','close-dialog','secondary')+'</div>',{type:'replace-player',input,revision:plan.revision});
        break;
      }
      case 'bet':
        await api('/api/bets',{matchId:modalContext.id,playerId:modalContext.playerId,stake:Number(data.stake)});
        closeDialog(); await refresh(); toast('Ставка принята.'); break;
      case 'report': {
        const result=reportData(data);
        if (result.error) throw new Error(result.error);
        await api('/api/matches/'+modalContext.id+'/report',{gameScores:result.games});
        closeDialog(); await refresh(); toast('Отчёт отправлен.'); break;
      }
      case 'admin-result': {
        const result=reportData(data);
        if (result.error) throw new Error(result.error);
        await api('/api/admin/matches/'+modalContext.id+'/result',{gameScores:result.games});
        closeDialog(); await refresh(); toast('Результат зафиксирован.'); break;
      }
      case 'correct-result': {
        const result=reportData(data);
        if (result.error) throw new Error(result.error);
        await api('/api/admin/matches/'+modalContext.id+'/correct-result',{gameScores:result.games,revision:modalContext.revision});
        closeDialog(); await refresh(); toast('Результат и начисления пересчитаны.'); break;
      }
      case 'resolve':
        await api('/api/admin/matches/'+modalContext.id+'/resolve',{userId:Number(data.reportUser)});
        closeDialog(); await refresh(); toast('Результат утверждён.'); break;
    }
  } catch (error) { showError(error); }
  finally { if (submit) submit.disabled=false; }
});
window.addEventListener('hashchange', () => {
  page=currentPage(); menuOpen=false; closeDialog(); render(); window.scrollTo(0,0);
});
async function init() {
  try { await refresh(); }
  catch { app.innerHTML='<div class="loading">Не удалось подключиться к серверу. '+button('Повторить','retry','primary')+'</div>'; }
}
setInterval(async () => {
  if (!state || dialog.open || (page==='admin' && ['config','privacy'].includes(adminTab)) ||
      document.activeElement?.matches('input,select,textarea')) return;
  try {
    const next=await api('/api/state'), snapshot=JSON.stringify(next);
    if (snapshot!==lastSnapshot) {
      if (courtDraft && (!next.courtEditor || (!courtDraft.touched && courtDraft.revision!==next.courtEditor.revision)))
        courtDraft=null;
      if (groupDraft && (!next.groupEditor || !groupDraft.dirty ||
          groupDraft.pools.some(p=>!next.players.some(x=>x.id===p.id)))) groupDraft=null;
      state=next; lastSnapshot=snapshot; render();
    }
  } catch { /* Retry on the next poll. */ }
}, 12000);
init();
