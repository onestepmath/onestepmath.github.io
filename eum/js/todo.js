// 이음 교사의 '할 일'. 교사 앱 [오늘]의 할 일 카드(#todo-body: 오늘 · 이번 주 · 그다음, [달력]의 그날 것은 schedule-admin.js),
// 작은 창(#todo-body: 전부 · 추가)이 같이 씀. 교사 앱에서는 입력 칸이 [+ 추가] 창(#dlg-add) 안에 있음.
// 마감일 · 받는 사람(나/학년부/전체) · 완료 확인. 화면을 먼저 바꾸고, 저장은 한 번에 하나씩 차례로 보냅니다.
// 누가 보고 지울 수 있는지, 글자 수 · 개수는 서버(094)에서 다시 확인.
import { api } from './api.js?v=28';

const $ = (id) => document.getElementById(id);
const FAR_DAYS = 14;               // 작은 창: 이보다 먼 일정은 접어 둠
const NEXT_SHOW = 5;               // 교사 앱: '그다음'은 이만큼만 보이고 [더 보기]

$('todo-body').innerHTML = `
  <form id="todo-form" class="todo-form hidden" novalidate>
    <input type="text" id="todo-input" maxlength="100" autocomplete="off" enterkeyhint="done" aria-label="새 할 일" placeholder="할 일">
    <div class="todo-row" role="group" aria-label="날짜 빨리 고르기">
      <button type="button" class="chip" data-day="today">오늘</button><button type="button" class="chip" data-day="tomorrow">내일</button><button type="button" class="chip" data-day="fri">금요일</button><button type="button" class="chip" data-day="mon">다음 월</button>
      <input type="date" id="todo-due" min="2020-01-01" max="2100-12-31" aria-label="마감일 또는 일정 날짜">
    </div>
    <div class="todo-row" role="group" aria-label="받는 사람">
      <span class="muted small">받는 사람</span>
      <button type="button" class="chip" data-to="나">나</button><button type="button" class="chip" data-to="학년부">학년부</button><button type="button" class="chip" data-to="전체">전체</button>
    </div>
    <label id="todo-track-line" class="todo-track hidden"><input type="checkbox" id="todo-track">누가 했는지 확인</label>
    <button type="submit" class="primary">올리기</button>
  </form>
  <ul id="todo-list" class="todo-list"></ul>
  <p id="todo-empty" class="muted small"></p>
  <button type="button" id="todo-later-btn" class="todo-fold hidden" aria-expanded="false"></button>
  <ul id="todo-later" class="todo-list hidden"></ul>
  <div class="todo-foot">
    <button type="button" id="todo-mine-btn" class="todo-fold hidden" aria-expanded="false"></button>
    <button type="button" id="todo-done-btn" class="todo-fold" aria-expanded="false">끝낸 일 ▾</button>
  </div>
  <ul id="todo-mine" class="todo-list hidden"></ul>
  <p id="todo-done-empty" class="muted small hidden"></p>
  <ul id="todo-done" class="todo-list hidden"></ul>
  <div id="todo-undo" class="todo-undo hidden"><span></span><button type="button" id="todo-undo-btn">되돌리기</button></div>`;

const dlg = $('dlg-add');             // 교사 앱의 [+ 추가] 창. 작은 창에는 없음
if (dlg) {
  $('todo-form-box').append($('todo-form'));
  $('view-main').append($('todo-undo'));   // 어느 탭에서 체크해도 아래 탭 위에 한 줄로
}

let owner = null;                  // 로그인한 계정. null 이면 멈춤
let toast = () => {}, onLost = () => {};
let todos = [], queue = [], undoList = [], undoTimer = 0;
let seq = 0;                       // 로그아웃하면 올라가고, 늦게 온 답은 버립니다
let version = 0;                   // 화면에서 바꿀 때마다 올라갑니다
let busy = false, loading = false, loaded = false, failed = false, loadedAt = 0, loadedDay = '', checking = false;
let to = '나', laterOpen = false, mineOpen = false, doneOpen = false;
let doneList = null;               // '끝낸 일'(최근 7일). null 이면 아직 못 읽음
const status = new Map();          // 펼친 완료 현황: no → null(읽는 중) | [{name, done}]

const newId = () => crypto.randomUUID?.() || 't' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
const today = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
const addDays = (d, n) => new Date(Date.parse(d) + n * 86400000).toISOString().slice(0, 10);
const weekday = (d) => new Date(Date.parse(d)).getUTCDay();
const daysLeft = (d) => Math.round((Date.parse(d) - Date.parse(today())) / 86400000);
const dayText = (d) => `${+d.slice(5, 7)}.${+d.slice(8)}`;
const quickDay = (kind) => {
  const t = today(), w = weekday(t);
  if (kind === 'fri') return addDays(t, (5 - w + 7) % 7);
  if (kind === 'mon') return addDays(t, (8 - w) % 7 || 7);
  return kind === 'tomorrow' ? addDays(t, 1) : t;
};
// 가까운 순, 날짜 없는 옛 것은 뒤에. 같으면 올린 순서
const byDue = (a, b) => (a.due || '9999').localeCompare(b.due || '9999') || (a.no ?? Infinity) - (b.no ?? Infinity);

function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text != null) e.textContent = text;
  return e;
}
function button(className, text, run) {
  const b = el('button', className, text);
  b.type = 'button';
  b.addEventListener('click', run);
  return b;
}

// check: 체크 칸을 두는 줄 ('내가 올린 것' 목록은 끝낸 뒤에도 남으므로 칸 없이). manage: 올린 사람의 지우기 · 완료 확인
function row(x, check, manage = true) {
  const li = el('li', x.mine ? 'mine' : ''), line = el('div', 'todo-line'), label = el('label'), main = el('span', 'todo-main');
  if (check) {
    const box = el('input');
    box.type = 'checkbox';
    box.addEventListener('change', () => finish(x));
    label.append(box);
  }
  main.append(el('span', 'todo-text', x.text));
  const who = !x.mine ? x.by : x.to === '나' ? '나' : '내가 올림';
  main.append(el('span', 'todo-meta', [x.due && dayText(x.due) + '까지', who, x.to !== '나' && x.to, !check && x.done && '나는 완료'].filter(Boolean).join(' · ')));
  label.append(main);
  line.append(label);
  if (x.due) {
    const n = daysLeft(x.due);
    line.append(el('b', 'dd' + (n <= 1 ? ' hot' : ''), n < 0 ? `${-n}일 지남` : n === 0 ? '오늘' : `D-${n}`));
  }
  li.append(line);
  if (x.mine && manage) {
    const side = el('div', 'row-acts');
    if (x.track) {
      const b = button('', x.m == null ? '확인' : `${x.n}/${x.m} 완료`, () => toggleStatus(x.no));
      b.disabled = x.no == null;
      b.setAttribute('aria-expanded', status.has(x.no));
      side.append(b);
    }
    const del = button('', '지우기', () => remove(x));
    del.disabled = x.no == null;
    side.append(del);
    li.append(side);
  }
  if (manage && x.track && status.has(x.no)) li.append(statusBox(status.get(x.no)));
  return li;
}
function statusBox(list) {
  const box = el('div', 'todo-who');
  if (!list) box.textContent = '불러오는 중...';
  else if (!list.length) box.textContent = '받는 선생님이 없습니다';
  else {
    for (const [title, done] of [['안 함', false], ['완료', true]]) {
      const names = list.filter((p) => p.done === done).map((p) => p.name);
      const p = el('p');
      p.append(el('b', '', `${title} ${names.length}`), ' ' + (names.join(', ') || '없음'));
      box.append(p);
    }
  }
  return box;
}

function fold(btn, list, items, open, title, check, label) {
  $(btn).classList.toggle('hidden', !items.length);
  $(btn).textContent = label || `${title} ${items.length}개 ${open ? '접기' : '보기'}`;
  $(btn).setAttribute('aria-expanded', open);
  $(list).classList.toggle('hidden', !open || !items.length);
  $(list).replaceChildren(...(open ? items.map((x) => row(x, check)) : []));
}
function drawUndo(box) {
  const last = undoList[undoList.length - 1];
  box.classList.toggle('hidden', !last);
  box.querySelector('span').textContent = last ? '끝냄: ' + last.text : '';
}
// 교사 앱 [오늘]: 오늘(지난 것 포함) · 이번 주(일요일까지) · 그다음
const weekLeft = () => (7 - weekday(today())) % 7;
function drawApp(open) {
  const group = (x) => { const n = x.due ? daysLeft(x.due) : Infinity; return n <= 0 ? '오늘' : n <= weekLeft() ? '이번 주' : '그다음'; };
  const main = [], rest = [];
  let last = '', after = 0;
  for (const x of open) {
    const g = group(x);
    if (g === '그다음' && ++after > NEXT_SHOW) { rest.push(x); continue; }
    if (g !== last) main.push(el('li', 'todo-sec', last = g));
    main.push(row(x, true, false));
  }
  $('todo-list').replaceChildren(...main);
  fold('todo-later-btn', 'todo-later', rest, laterOpen, '', true, laterOpen ? '접기' : `${rest.length}개 더 보기`);
  $('todo-later').replaceChildren(...(laterOpen ? rest.map((x) => row(x, true, false)) : []));
  // 지우기 · 완료 확인은 여기서
  const mine = todos.filter((x) => x.mine && !(x.done && x.to === '나')).sort(byDue);
  fold('todo-mine-btn', 'todo-mine', mine, mineOpen, '', false, mineLabel(mine.length));
  $('todo-empty').textContent = todoWait() || '남은 할 일이 없습니다';
  $('todo-empty').classList.toggle('hidden', !!open.length);
}
function drawWindow(open) {
  const far = (x) => !!x.due && daysLeft(x.due) > FAR_DAYS;
  const near = open.filter((x) => !far(x)), later = open.filter(far);
  $('todo-list').replaceChildren(...near.map((x) => row(x, true)));
  fold('todo-later-btn', 'todo-later', later, laterOpen, '2주 뒤 일정', true);
  const mine = todos.filter((x) => x.mine && x.to !== '나').sort(byDue);
  fold('todo-mine-btn', 'todo-mine', mine, mineOpen, '', false, mineLabel(mine.length));
  $('todo-empty').textContent = todoWait() || (later.length ? '가까운 할 일은 없습니다' : '남은 할 일이 없습니다');
  $('todo-empty').classList.toggle('hidden', !!near.length);
}
// '끝낸 일': 실수로 체크한 것을 다시 살리는 곳
function doneRow(x) {
  const li = row({ ...x, done: false }, false, false), box = el('input');
  li.classList.add('todo-was');
  if (x.doneAt) li.querySelector('.todo-meta').textContent = `${dayText(x.doneAt)} 끝냄`;
  li.querySelector('.dd')?.remove();
  box.type = 'checkbox';
  box.checked = true;
  box.addEventListener('change', () => revive(x));
  li.querySelector('label').prepend(box);
  return li;
}
const mineLabel = (n) => `내가 올린 것 ${n} ${mineOpen ? '▴' : '▾'}`;
function drawDone() {
  $('todo-done-btn').textContent = doneOpen ? '끝낸 일 ▴' : '끝낸 일 ▾';
  $('todo-done-btn').setAttribute('aria-expanded', doneOpen);
  $('todo-done').classList.toggle('hidden', !doneOpen);
  $('todo-done').replaceChildren(...(doneOpen && doneList ? doneList.map(doneRow) : []));
  $('todo-done-empty').textContent = doneList ? '최근 7일 동안 끝낸 일이 없습니다' : '불러오는 중...';
  $('todo-done-empty').classList.toggle('hidden', !doneOpen || !!doneList?.length);
}
async function loadDone() {
  const s = seq, v = version;
  try {
    const list = await api.doneTodos();
    if (s !== seq || !doneOpen || v !== version) return;   // 그 사이 바꿨으면 저장 뒤에 다시 읽음
    doneList = list;
  } catch (e) {
    if (s !== seq || !doneOpen) return;
    doneOpen = false;
    toast(e.message || '끝낸 일을 불러오지 못했습니다.');
  }
  drawDone();
}
function revive(item) {
  doneList = doneList.filter((x) => x !== item);
  undoList = undoList.filter((x) => x.no !== item.no);
  const back = { ...item };
  delete back.doneAt;
  setDone(back, false);
  render();
  send(() => check(back, false), back, () => {
    if (back.mine && back.to !== '나') setDone(back, true);
    else todos = todos.filter((x) => x.no !== back.no);
    doneList?.unshift(item);
  });
}
function render() {
  const open = todos.filter((x) => !x.done).sort(byDue);
  (dlg ? drawApp : drawWindow)(open);
  $('todo-count').textContent = String(open.length);
  $('todo-count').classList.toggle('hidden', !open.length);
  drawUndo($('todo-undo'));
  drawDone();
  if (dlg) window.dispatchEvent(new Event('eum-todos'));   // 달력 · 그날 내용을 다시 그림
}
// 달력: 그 기간의 남은 할 일 / 그 줄. [오늘]의 큰 날짜 옆 숫자
export const todoOpen = () => todos.filter((x) => !x.done).length;
export const todosIn = (from, to) => todos.filter((x) => !x.done && x.due && from <= x.due && x.due <= to).sort(byDue);
export const todoRow = (x) => row(x, true, false);   // 지우기는 '내가 올린 것'에서만
// 아직 못 읽었으면 그 안내, 읽었으면 ''
export const todoWait = () => (loaded ? '' : failed ? '할 일을 불러오지 못했습니다. 잠시 후 다시 읽습니다.' : '불러오는 중...');

// 입력 칸: 평소에는 접어 둠
function setTo(value) {
  to = value;
  for (const b of $('todo-form').querySelectorAll('[data-to]')) b.setAttribute('aria-pressed', b.dataset.to === to);
  $('todo-track-line').classList.toggle('hidden', to === '나');
}
function markDay() {
  const day = $('todo-due').value;
  let found = false;   // 오늘이 금요일이면 '오늘'만 켬
  for (const b of $('todo-form').querySelectorAll('[data-day]')) {
    const on = !found && !!day && quickDay(b.dataset.day) === day;
    found ||= on;
    b.setAttribute('aria-pressed', on);
  }
}
function openForm(on) {
  if (dlg) {
    if (!on) dlg.close();
    else { if (!dlg.open) dlg.showModal(); $('add-seg').querySelector('[data-add="todo"]').click(); }
    return;
  }
  $('todo-form').classList.toggle('hidden', !on);
  $('todo-new').setAttribute('aria-expanded', on);
  $('todo-new').textContent = on ? '닫기' : '+ 추가';
  if (on) $('todo-input').focus();
}
export function setTodoDay(day) { $('todo-due').value = day; markDay(); }
function resetForm() {
  $('todo-input').value = ''; $('todo-due').value = ''; $('todo-track').checked = false;
  setTo('나'); markDay();
}

export function clearTodo() {
  seq++; owner = null;
  clearTimeout(undoTimer);
  todos = []; queue = []; undoList = []; status.clear();
  busy = loading = loaded = failed = laterOpen = mineOpen = doneOpen = false;
  doneList = null;
  openForm(false); resetForm();
  render();
}
// 같은 계정으로 다시 불러도 화면은 그대로 두고 새로 읽기만 합니다.
export function startTodo(email, showToast, lost) {
  if (owner !== email) clearTodo();
  owner = email; toast = showToast; onLost = lost;
  load();
}

async function load() {
  if (!owner || loading || busy) return;
  const s = seq, v = version;
  loading = true;
  let items;
  try { items = await api.listTodos(); } catch (e) {
    if (s !== seq) return;
    loading = false;
    failed = true;
    if (!loaded) render();
    checkAccount();
    return;
  }
  if (s !== seq) return;
  loading = false;
  // 그 사이 화면에서 바꾼 것이 있으면 다시 읽습니다.
  if (v !== version) return load();
  loadedAt = Date.now();
  if (doneOpen) loadDone();
  const same = loaded && loadedDay === today() && JSON.stringify(items) === JSON.stringify(todos);
  loaded = true; loadedDay = today();
  for (const no of status.keys()) loadStatus(no);
  if (same) return;
  todos = items.slice();
  render();
}
async function loadStatus(no) {
  const s = seq;
  try {
    const list = await api.todoStatus(no);
    if (s !== seq || !status.has(no) || JSON.stringify(status.get(no)) === JSON.stringify(list)) return;
    status.set(no, list);
  } catch (e) {
    if (s !== seq || !status.has(no)) return;
    status.delete(no);
    toast(e.message || '완료 현황을 불러오지 못했습니다.');
  }
  render();
}
function toggleStatus(no) {
  if (status.has(no)) status.delete(no);
  else { status.set(no, null); loadStatus(no); load(); }
  render();
}
// 다른 창에서 로그아웃했거나 다른 계정으로 바꿨으면 화면을 비우고 알립니다.
async function checkAccount() {
  if (!owner || checking) return true;
  checking = true;
  const s = seq;
  try {
    const who = await api.me();
    if (s === seq && (!who?.staff || who.email !== owner)) { clearTodo(); onLost(); return false; }
  } catch { /* 연결이 안 되면 그대로 */ } finally { checking = false; }
  return true;
}

function send(run, item, onFail) {
  version++;
  queue.push({ run, item, onFail });
  runQueue();
}
async function runQueue() {
  if (busy || !queue.length) return;
  const job = queue.shift(), s = seq;
  busy = true;
  let failed = false;
  try { await job.run(); } catch (e) {
    if (s !== seq) return;
    failed = true;
    job.onFail();
    version++;
    render();
    toast(e.message || '서버와 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.');
  }
  if (s !== seq) return;
  busy = false;
  if (failed && !(await checkAccount())) return;
  if (queue.length) runQueue();
  else load();   // 서버에 남은 것과 다시 맞춥니다
}

function add(draft) {
  const item = { no: null, id: newId(), ...draft, mine: true, by: '', done: false, n: null, m: null };
  todos.push(item);
  if (item.due && daysLeft(item.due) > (dlg ? weekLeft() : FAR_DAYS)) laterOpen = true;   // 접힌 곳에 들어가지 않게
  render();
  send(async () => { item.no = (await api.addTodo(item)).no; render(); }, item, () => {
    todos = todos.filter((x) => x.id !== item.id);
    queue = queue.filter((j) => j.item !== item);
    undoList = undoList.filter((x) => x !== item);
    if (!$('todo-input').value) {
      $('todo-input').value = item.text; $('todo-due').value = item.due; $('todo-track').checked = item.track;
      setTo(item.to); markDay(); openForm(true);
    }
  });
}
// 방금 올려 번호가 아직 없는 것도, 앞의 저장이 끝난 뒤 보내므로 번호를 그때 읽습니다.
const check = (item, done) => api.setTodoDone(item.no, done);
function setDone(item, done) {
  const same = todos.find((x) => x.id === item.id && x.mine === item.mine);
  if (same) same.done = done;
  else if (!done) todos.push({ ...item, done });
}
function finish(item) {
  undoList.push(item);
  clearTimeout(undoTimer);
  undoTimer = setTimeout(() => { undoList = []; render(); }, 10000);
  setDone(item, true);
  render();
  send(() => check(item, true), item, () => {
    undoList = undoList.filter((x) => x !== item);
    setDone(item, false);
  });
}
function undo() {
  const item = undoList.pop();
  if (!item) return;
  setDone(item, false);
  render();
  send(() => check(item, false), item, () => setDone(item, true));
}
function remove(item) {
  const who = item.to === '나' ? '' : '\n받은 선생님들의 목록에서도 사라집니다.';
  if (!confirm(`'${item.text}' 할 일을 지울까요?${who}`)) return;
  todos = todos.filter((x) => x.id !== item.id || !x.mine);
  undoList = undoList.filter((x) => x.id !== item.id);
  status.delete(item.no);
  render();
  send(() => api.deleteTodo(item.no), item, () => { todos.push(item); });
}

// 작은 창의 [+ 추가] (교사 앱의 것은 schedule-admin.js)
$('todo-new')?.addEventListener('click', () => openForm($('todo-form').classList.contains('hidden')));
$('todo-form').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-day], button[data-to]');
  if (!b) return;
  if (b.dataset.to) return setTo(b.dataset.to);
  $('todo-due').value = quickDay(b.dataset.day);
  markDay();
});
$('todo-due').addEventListener('input', markDay);
$('todo-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = $('todo-input').value.replace(/\s+/g, ' ').trim(), due = $('todo-due').value;
  if (!owner) return;
  if (!text) { $('todo-input').focus(); return toast('할 일을 써 주세요.'); }
  if (!due) return toast('날짜를 골라 주세요.');
  if (due < '2020-01-01' || due > '2100-12-31') return toast('날짜를 다시 확인해 주세요.');
  const draft = { text, due, to, track: to !== '나' && $('todo-track').checked };
  resetForm();
  openForm(false);
  add(draft);
});
$('todo-later-btn').addEventListener('click', () => { laterOpen = !laterOpen; render(); });
$('todo-mine-btn').addEventListener('click', () => { mineOpen = !mineOpen; render(); });
$('todo-undo-btn').addEventListener('click', undo);
$('todo-done-btn').addEventListener('click', () => {
  doneOpen = !doneOpen;
  if (doneOpen) { doneList = null; loadDone(); }
  drawDone();
});
setTo('나');

// 창으로 돌아왔을 때와 60초마다 다시 읽습니다.
const visible = () => document.visibilityState !== 'hidden';
async function wake() {
  if (!visible() || !owner || Date.now() - loadedAt <= 2000) return;
  if (await checkAccount()) load();
}
window.addEventListener('focus', wake);
document.addEventListener('visibilitychange', wake);
setInterval(() => { if (visible()) load(); }, 60000);
