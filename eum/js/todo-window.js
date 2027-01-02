// 할 일만 보는 작은 창 (eum/todo/). 로그인은 이음 교사 화면과 같은 것을 씁니다.
import { api, isDemo } from './api.js?v=34';
import { startTodo, clearTodo } from './todo.js?v=31';
import { setupBack } from '../../js/back.js?v=6';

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
// '항상 위' 작은 창 (PC 크롬 · 엣지). 같은 화면을 그 창 안에 다시 띄우고, 이 창은 안내만 둡니다.
let pip = null;
if (window.documentPictureInPicture && window.top === window) $('todo-top').classList.remove('hidden');
$('todo-top').addEventListener('click', async () => {
  try { pip = await window.documentPictureInPicture.requestWindow({ width: 340, height: 520 }); }
  catch { return toast('항상 위 창을 열지 못했어요. 다시 눌러 주세요.'); }
  const frame = pip.document.createElement('iframe');
  frame.src = new URL('index.html' + location.search, location.href).href;
  frame.title = '이음 할 일';
  frame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0';
  pip.document.body.append(frame);
  $('view-main').classList.add('hidden');
  $('view-top').classList.remove('hidden');
  pip.addEventListener('pagehide', () => {
    pip = null;
    $('view-top').classList.add('hidden');
    $('view-main').classList.toggle('hidden', view !== 'main');
    window.dispatchEvent(new Event('focus'));   // 작은 창에서 바꾼 것을 다시 읽습니다.
  });
});
$('todo-top-off').addEventListener('click', () => pip?.close());
setupBack(() => false);
start().catch((e) => { show('login'); toast(e.message); });
