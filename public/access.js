const root = document.querySelector('#access');
const match = location.pathname.match(/^\/t\/([A-Za-z0-9_-]+)\//);
const base = match ? '/t/' + match[1] : '';
const esc = value => String(value ?? '').replace(/[&<>"']/g, c =>
  ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
const sharedInvite = new URLSearchParams(location.hash.slice(1)).get('invite') || '';
let state, view = sharedInvite || new URLSearchParams(location.search).get('view')==='register' ? 'register' : 'login';
async function request(path, data, global = false) {
  const response = await fetch((global ? '' : base) + path, data === undefined ? {cache:'no-store'} : {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(data)
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Не удалось выполнить действие.');
  return result;
}
const field = (label, name, type, attrs = '') =>
  '<label class="field">' + label + '<input class="input" name="' + name + '" type="' + type + '" ' + attrs + ' required></label>';
const submit = label => '<button class="btn btn-primary" type="submit">' + label + '</button>';
const action = (label, id) => '<button class="btn btn-secondary" type="button" data-view="' + id + '">' + label + '</button>';
function documents() {
  if (!state.documents) return '';
  return '<details class="privacy-document"><summary>Политика обработки данных</summary><p>' + esc(state.documents.policy) + '</p></details>' +
    '<details class="privacy-document"><summary>Текст согласия</summary><p>' + esc(state.documents.consent) + '</p></details>';
}
function consentField() {
  return '<label class="check-field"><input type="checkbox" name="consent" required> Я прочитал(а) текст согласия и согласен(на) на обработку данных.</label>';
}
function render() {
  let content = '';
  if (view === 'admin') {
    content = '<form class="form-stack" data-form="admin">' +
      field('Пароль организатора','password','password','autocomplete="current-password" maxlength="200"') +
      submit('Войти как организатор') + action('Назад','login') + '</form>';
  } else if (!state.ready) {
    content = '<div class="notice warn">Доступ участников временно закрыт. Организатору нужно настроить обработку данных и размещение сервиса.</div>' +
      action('Вход организатора','admin') + documents();
  } else if (state.signedIn) {
    content = '<p>Подтвердите приглашение и согласие для доступа к турниру.</p>' + documents() +
      '<form class="form-stack" data-form="join">' +
      (state.member || sharedInvite ? '' : field('Код приглашения','invite','text','autocomplete="off" maxlength="100"')) +
      consentField() + submit('Подтвердить доступ') + '</form>' + action('Выйти из аккаунта','logout');
  } else if (view === 'register') {
    content = '<p>' + (sharedInvite ? 'Введите ФИО и подтвердите согласие для входа в турнир.' : 'Введите ФИО и личный код приглашения от организатора.') + '</p>' + documents() +
      '<form class="form-stack" data-form="register">' +
      field('ФИО','name','text','autocomplete="name" maxlength="100"') +
      (sharedInvite ? '' : field('Код приглашения','invite','text','autocomplete="off" maxlength="100"')) +
      consentField() + submit('Зарегистрироваться') + '</form>' + action('Уже есть аккаунт','login');
  } else {
    content = '<p>Войдите с кодом доступа или зарегистрируйтесь по личному приглашению.</p>' +
      '<form class="form-stack" data-form="login">' +
      field('ФИО','name','text','autocomplete="username" maxlength="100"') +
      field('Код доступа','code','password','autocomplete="current-password" maxlength="200"') +
      submit('Войти') + '</form><div class="form-actions">' + action('Регистрация по приглашению','register') +
      action('Вход организатора','admin') + '</div>' + documents();
  }
  root.innerHTML = '<div class="access-card panel"><div class="eyebrow">Squash Circuit</div><h1>Закрытый турнир</h1>' +
    content + '<p class="dialog-error" role="alert"></p></div>';
}
async function load() {
  state = await request('/api/access');
  if (state.hasAccess) { location.replace(base+'/'); return; }
  render();
}
root.addEventListener('click', async event => {
  const el = event.target.closest('[data-view]');
  if (!el) return;
  if (el.dataset.view === 'logout') {
    try { await request('/api/logout',{role:'user'}); view='login'; await load(); }
    catch (error) { root.querySelector('.dialog-error').textContent=error.message; }
  } else { view=el.dataset.view; render(); }
});
root.addEventListener('submit', async event => {
  event.preventDefault();
  const form=event.target, data=Object.fromEntries(new FormData(form)), button=form.querySelector('[type=submit]');
  button.disabled=true;
  const errorNode=root.querySelector('.dialog-error');
  errorNode.textContent='';
  try {
    if (form.dataset.form === 'admin') {
      await request('/api/platform/login',data,true); location.replace(base+'/'); return;
    }
    if (form.dataset.form === 'login') {
      await request('/api/login',data); view='login'; await load(); return;
    }
    if (form.dataset.form === 'join' || form.dataset.form === 'register') {
    const payload={...data,...(sharedInvite ? {invite:sharedInvite} : {}),
      consent:form.elements.consent.checked,version:state.documents.version};
      if (form.dataset.form === 'join') {
        await request('/api/access/join',payload); location.reload(); return;
      }
      const result=await request('/api/register',payload);
      root.innerHTML='<div class="access-card panel"><h1>Сохраните код доступа</h1>' +
        '<p>Код понадобится для следующего входа.</p><div class="code-box" id="new-code">' + esc(result.code) +
        '</div><div class="form-actions"><button class="btn btn-secondary" type="button" id="copy-code">Скопировать</button>' +
        '<button class="btn btn-primary" type="button" id="enter-tournament">Я сохранил(а) код</button></div></div>';
      root.querySelector('#copy-code').onclick=async () => {
        try { await navigator.clipboard.writeText(result.code); }
        catch { const node=root.querySelector('#new-code'); const range=document.createRange(); range.selectNodeContents(node);
          const selection=window.getSelection(); selection.removeAllRanges(); selection.addRange(range); }
      };
      root.querySelector('#enter-tournament').onclick=()=>location.reload();
    }
  } catch (error) { errorNode.textContent=error.message; }
  finally { button.disabled=false; }
});
load().catch(error=>{ root.innerHTML='<p class="notice warn">'+esc(error.message)+'</p>'; });
