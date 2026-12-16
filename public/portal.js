const root=document.querySelector('#portal'), dialog=document.querySelector('#portal-dialog');
const legacyPages=['overview','matches','bracket','courts','ratings','bets','admin'];
if (legacyPages.includes(location.hash.slice(1))) location.replace('/t/main/'+location.hash);
const esc=value=>String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let state=null, mode=null;
async function api(path,body,method='POST') {
  const res=await fetch(path,body===undefined ? {cache:'no-store'} : {
    method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
  });
  const data=await res.json();
  if (!res.ok) throw new Error(data.error || 'Не удалось выполнить действие.');
  return data;
}
function button(text,action,kind='secondary',id='') {
  return '<button type="button" class="btn btn-'+kind+'" data-action="'+action+'" data-id="'+esc(id)+'">'+esc(text)+'</button>';
}
function render() {
  root.innerHTML=`<div class="portal-shell">
    <header class="portal-header"><a class="portal-brand" href="/"><img src="/favicon.svg" alt="" width="42" height="42">
      <span><strong>Squash Circuit</strong><small>Турнирный пул</small></span></a>
      <div class="portal-header-actions">
      ${state.admin ? button('Выйти из кабинета','logout') : button('Вход организатора','login','primary')}</div></header>
    <main class="portal-main">
      <section class="portal-hero"><div class="eyebrow">Squash Circuit</div><h1>Турниры</h1>
      <p>${state.admin ? 'Управляйте турнирами и приглашениями.' : 'Турниры доступны по личному приглашению организатора.'}</p>
      ${state.admin ? button('Создать турнир','create','light') : ''}</section>
      ${state.closed && !state.admin ? '<div class="notice portal-network">Откройте ссылку на турнир, которую прислал организатор.</div>' : ''}
      ${state.closed && !state.admin ? '' : '<div class="portal-heading"><div><h2>Все турниры</h2><p>'+state.tournaments.length+' в каталоге</p></div>'+(state.admin ? '<span class="status open">Организатор</span>' : '')+'</div>'}
      <div class="portal-grid">${state.tournaments.map(t=>`<article class="portal-card">
        <div class="portal-card-icon"><img src="/favicon.svg" width="32" height="32" alt=""></div>
        <h3>${esc(t.title)}</h3><div class="portal-card-actions">
        <a class="btn btn-primary" href="/t/${encodeURIComponent(t.id)}/">Открыть турнир</a>
        ${state.admin ? button('Переименовать','rename','secondary',t.id) : ''}</div></article>`).join('')}</div>
      ${state.network?.phoneUrl ? '<p class="notice portal-network">Ссылка для телефона · <a href="'+esc(state.network.phoneUrl)+'">'+esc(state.network.phoneUrl)+'</a></p>' : ''}
    </main></div>`;
}
async function refresh() { state=await api('/api/platform/state'); render(); }
function openDialog(kind,id='') {
  mode={kind,id};
  const title=kind==='login'?'Вход организатора':kind==='create'?'Создать турнир':'Переименовать турнир';
  const name=kind==='rename' ? state.tournaments.find(t=>t.id===id)?.title || '' : '';
  dialog.innerHTML=`<div class="dialog-head"><h2 id="portal-dialog-title">${title}</h2>
    <button class="icon-btn" type="button" data-action="close" aria-label="Закрыть">×</button></div>
    <form class="form-stack">
      <label class="field">${kind==='login'?'Пароль':'Название турнира'}
      <input name="value" class="input" type="${kind==='login'?'password':'text'}"
        ${kind==='login'?'autocomplete="current-password" maxlength="200"':'minlength="3" maxlength="80"'} required></label>
      <button type="submit" class="btn btn-primary">${kind==='login'?'Войти':kind==='create'?'Создать':'Сохранить'}</button>
    </form><div class="dialog-error" role="alert"></div>`;
  dialog.querySelector('input').value=name;
  dialog.showModal(); dialog.querySelector('input').focus();
}
document.addEventListener('click',async e=>{
  const el=e.target.closest('[data-action]');
  if (!el) return;
  const action=el.dataset.action;
  if (['login','create','rename'].includes(action)) return openDialog(action,el.dataset.id);
  if (action==='close') return dialog.close();
  if (action==='logout') {
    try { await api('/api/platform/logout',{}); await refresh(); }
    catch (error) { root.querySelector('.portal-main')?.insertAdjacentHTML('afterbegin','<p class="notice warn">'+esc(error.message)+'</p>'); }
  }
});
dialog.addEventListener('submit',async e=>{
  e.preventDefault();
  const value=new FormData(e.target).get('value'), submit=e.target.querySelector('button[type=submit]');
  submit.disabled=true;
  try {
    if (mode.kind==='login') await api('/api/platform/login',{password:value});
    else if (mode.kind==='create') {
      const t=await api('/api/platform/tournaments',{title:value});
      location.assign('/t/'+encodeURIComponent(t.id)+'/#admin'); return;
    } else await api('/api/platform/tournaments/'+encodeURIComponent(mode.id),{title:value},'PUT');
    dialog.close(); await refresh();
  } catch (error) { dialog.querySelector('.dialog-error').textContent=error.message; }
  finally { submit.disabled=false; }
});
refresh().catch(error=>{ root.innerHTML='<main class="loading">'+esc(error.message)+' '+button('Повторить','retry')+'</main>'; });
document.addEventListener('click',e=>{ if (e.target.closest('[data-action=retry]')) refresh().catch(()=>location.reload()); });
