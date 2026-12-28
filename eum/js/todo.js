// 이음 교사의 '오늘의 할 일'(본인 것만). 교사 화면과 작은 창(todo/)이 같이 씀. 원본 학년부앱 Teacher.html 의 같은 기능.
// 화면을 먼저 바꾸고, 저장은 한 번에 하나씩 차례로 보냅니다. 권한 · 글자 수 · 개수는 서버(084)에서 다시 확인.
import { api } from './api.js?v=13';

const $ = (id) => document.getElementById(id);
let owner = null;                  // 로그인한 계정. null 이면 멈춤
let toast = () => {}, onLost = () => {};
let todos = [], queue = [], undoList = [], undoTimer = 0;
let seq = 0;                       // 로그아웃하면 올라가고, 늦게 온 답은 버립니다
let version = 0;                   // 화면에서 바꿀 때마다 올라갑니다
let busy = false, loading = false, loaded = false, loadedAt = 0, checking = false;

const indexOf = (id) => todos.findIndex((x) => x.id === id);
const newId = () => crypto.randomUUID?.() || 't' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);

function render() {
  $('todo-list').replaceChildren(...todos.map((x) => {
    const li = document.createElement('li'), label = document.createElement('label');
    const box = document.createElement('input'), text = document.createElement('span');
    box.type = 'checkbox';
    box.addEventListener('change', () => finish(x.id));
    text.textContent = x.text;
    label.append(box, text);
    li.append(label);
    return li;
  }));
  $('todo-count').textContent = String(todos.length);
  $('todo-count').classList.toggle('hidden', !todos.length);
  $('todo-empty').textContent = loaded ? '남은 할 일이 없습니다' : '불러오는 중...';
  $('todo-empty').classList.toggle('hidden', !!todos.length);
  const last = undoList[undoList.length - 1];
  $('todo-undo').classList.toggle('hidden', !last);
  $('todo-undo-text').textContent = last ? '끝냄: ' + last.item.text : '';
}

export function clearTodo() {
  seq++; owner = null;
  clearTimeout(undoTimer);
  todos = []; queue = []; undoList = [];
  busy = loading = loaded = false;
  $('todo-input').value = '';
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
    if (!loaded) $('todo-empty').textContent = '할 일을 불러오지 못했습니다. 잠시 후 다시 읽습니다.';
    checkAccount();
    return;
  }
  if (s !== seq) return;
  loading = false;
  // 그 사이 화면에서 바꾼 것이 있으면 다시 읽습니다.
  if (v !== version) return load();
  loadedAt = Date.now();
  const same = loaded && JSON.stringify(items) === JSON.stringify(todos);
  loaded = true;
  if (same) return;
  todos = items.slice();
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

function send(run, id, onFail) {
  version++;
  queue.push({ run, id, onFail });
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
  else if (failed || !loaded) load();   // 서버에 남은 것과 다시 맞춥니다
}

function add(text) {
  const item = { id: newId(), text };
  todos.push(item);
  render();
  send(() => api.addTodo(text, item.id), item.id, () => {
    const i = indexOf(item.id);
    if (i >= 0) todos.splice(i, 1);
    queue = queue.filter((j) => j.id !== item.id);
    undoList = undoList.filter((u) => u.item.id !== item.id);
    if (!$('todo-input').value) $('todo-input').value = text;
  });
}
function finish(id) {
  const i = indexOf(id);
  if (i < 0) return;
  const item = todos.splice(i, 1)[0];
  const entry = { item, at: i };
  undoList.push(entry);
  clearTimeout(undoTimer);
  undoTimer = setTimeout(() => { undoList = []; render(); }, 6000);
  render();
  send(() => api.setTodoDone(id, true), id, () => {
    undoList = undoList.filter((u) => u !== entry);
    if (indexOf(id) < 0) todos.splice(i, 0, item);
  });
}
function undo() {
  const u = undoList.pop();
  if (!u) return;
  if (indexOf(u.item.id) < 0) todos.splice(u.at, 0, u.item);
  render();
  send(() => api.setTodoDone(u.item.id, false), u.item.id, () => {
    const i = indexOf(u.item.id);
    if (i >= 0) todos.splice(i, 1);
  });
}
$('todo-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = $('todo-input').value.replace(/\s+/g, ' ').trim();
  if (!text || !owner) return;
  $('todo-input').value = '';
  add(text);
});
$('todo-undo-btn').addEventListener('click', undo);

// 창으로 돌아왔을 때와 60초마다 다시 읽습니다.
const visible = () => document.visibilityState !== 'hidden';
async function wake() {
  if (!visible() || !owner || Date.now() - loadedAt <= 2000) return;
  if (await checkAccount()) load();
}
window.addEventListener('focus', wake);
document.addEventListener('visibilitychange', wake);
setInterval(() => { if (visible()) load(); }, 60000);
