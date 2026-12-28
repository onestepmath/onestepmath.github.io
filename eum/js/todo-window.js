// 할 일만 보는 작은 창 (eum/todo/). 로그인은 이음 교사 화면과 같은 것을 씁니다.
import { api, isDemo } from './api.js?v=13';
import { startTodo, clearTodo } from './todo.js?v=7';
import { setupBack } from '../../js/back.js?v=5';

const $ = (id) => document.getElementById(id);
let view = '';
function show(name) {
  view = name;
  $('loading').classList.add('hidden');
  for (const v of ['login', 'nostaff', 'main']) $('view-' + v).classList.toggle('hidden', v !== name);
}
let toastTimer;
function toast(msg) {
  $('toast').textContent = msg;
  $('toast').classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.add('hidden'), 3500);
}
async function start() {
  const s = await api.me();
  if (!s?.staff) { clearTodo(); return show(s ? 'nostaff' : 'login'); }
  show('main');
  startTodo(s.email, toast, () => { start().catch((e) => toast(e.message)); });
}
$('form-login').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.currentTarget, btn = form.querySelector('[type=submit]'), err = form.querySelector('.error');
  err.textContent = '';
  btn.disabled = true;
  try { await api.signIn($('li-id').value, $('li-pw').value); form.reset(); await start(); } catch (x) { err.textContent = x.message; }
  btn.disabled = false;
});
// 다른 창에서 로그인한 뒤 돌아오면 바로 보입니다.
const again = () => { if (document.visibilityState !== 'hidden' && (view === 'login' || view === 'nostaff')) start().catch(() => {}); };
window.addEventListener('focus', again);
document.addEventListener('visibilitychange', again);
if (isDemo) $('home').href = '../?demo';
setupBack(() => false);
start().catch((e) => { show('login'); toast(e.message); });
