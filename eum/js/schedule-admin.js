// 이음 교사 화면 '일정' · '진학'(입시 안내). 원본 학년부앱 Teacher.html 의 같은 화면. 권한 확인은 서버(082)에서 다시 합니다.
import { api, classCount, noticeImage } from './api.js?v=23';
import { createSheet, watchSheet, photoField } from './sheet.js?v=14';
import { esc } from '../../js/grade.js';
import { xlsxFileProblem, readXlsxSheets, admissionPick, admissionTemplate } from './xlsx.js?v=7';
import { xrow, fillRows, guardForm } from './rows.js?v=1';
import { todosIn, todoRow, todoWait, setTodoDay } from './todo.js?v=18';
import { initApps, clearApps, setAppsDays, appRows, appLi, ownOnly, KIND_NAMES } from './apps.js?v=10';
import { univPart } from './univ.js?v=3';
import { parseEventLines, parseAdmissionRows, admissionKey, sortAdmissions, schoolYear, weekday, parseLink, SITES, EVENT_CATS, ADM_CATS, admName, dayCount } from './schedule.js?v=4';

const $ = (id) => document.getElementById(id);
let me = null, toast = () => {};
let gen = 0;   // 로그아웃 · 다시 그리기 뒤 늦게 온 답은 버림
const isHead = () => me.role === '관리자' || me.role === '부장';
const canAddEvent = () => isHead() || (me.role === '담임' && !!me.ban);
const today = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
const fail = (e) => toast(e.message);

function seg(boxId, cardId, name) {
  document.querySelectorAll(`#${cardId} [data-panel]`).forEach((el) => el.classList.toggle('hidden', el.dataset.panel !== name));
  document.querySelectorAll(`#${boxId} button`).forEach((b) => { const on = b.dataset.sub === name; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
}
const evTab = (name) => seg('ev-seg', 'event-card', name);
function admTab(name) {
  seg('adm-seg', 'dlg-adm', name);
  $('dlg-adm').classList.toggle('many', name === 'form');   // 표가 들어가게 넓게
  if (name === 'form') admSheet.render();
}

export function initSchedule(staff, showToast) {
  const changed = !me || me.email !== staff.email;
  me = staff; toast = showToast; gen++;
  const bans = isHead() ? Array.from({ length: classCount + 1 }, (_, i) => i) : canAddEvent() ? [me.ban] : [];
  evBans = bans;
  for (const id of ['bk-ban', 'ef-ban']) {
    const sel = $(id), prev = sel.value;
    sel.innerHTML = bans.map((b) => `<option value="${b}">${b ? b + '반' : '전체'}</option>`).join('');
    if (bans.map(String).includes(prev)) sel.value = prev;
  }
  const year = schoolYear(today());
  const prev = $('bk-year').value;
  $('bk-year').innerHTML = [year, year + 1].map((y) => `<option value="${y}">${y}학년도</option>`).join('');
  // '학년도'라는 말은 수능과 헷갈리므로 기간으로 보여 줍니다.
  const prevX = $('ax-year').value;
  $('ax-year').innerHTML = [year, year + 1].map((y) => `<option value="${y}">${y}년 3월 ~ ${y + 1}년 2월</option>`).join('');
  if (prev) $('bk-year').value = prev;
  if (prevX) $('ax-year').value = prevX;
  $('add-seg').classList.toggle('hidden', !bans.length);   // 학교 일정을 넣을 수 있는 교사만
  $('adm-sites').innerHTML = SITES;
  if (changed) { evTab('bulk'); admCat = '전체'; fillAf(null); }
  api.expireImages().catch(() => {}).then(() => { loadAdmissions().catch(fail); });   // 기간 지난 사진 정리
  loadEvents().catch(fail);
  initApps(staff, showToast);
}
export function clearSchedule() {
  clearApps();
  gen++; me = null;
  ev = { at: '', day: '', events: [], today: '' };
  adm = []; admPastOpen = false; fillAf(null); $('dlg-adm').close();
  for (const id of ['ev-cal', 'adm-list', 'adm-past', 'adm-cats', 'bk-ban', 'ef-ban', 'day-events', 'day-todos', 'next-list', 'ap-day-list', 'ap-next-list']) $(id).innerHTML = '';
  for (const id of ['ap-line', 'ev-tabs', 'tab-uni', 'ap-next']) $(id).classList.add('hidden');
  $('tab-school').classList.remove('hidden'); evTabOn = 'school';
  $('day-title').textContent = '';
  $('dlg-add').close(); efEdit = null;
  evSheet.clear(); admSheet.clear();
  clearBulk(); $('bk-text').value = ''; $('bk-cat').value = '';
  clearXlsx();
}

// ── 달력(한 주 ↔ 한 달) · 고른 날 · 다가오는 7일 ──
// day = 고른 날, at = 달력이 보여 주는 주 · 달에 든 날
let ev = { at: '', day: '', events: [], today: '' };
let evTabOn = 'school';   // 보던 탭(학교일정 / 대학일정)은 날짜를 바꿔도 그대로
// 대학 일정 목록: 여럿이면 종류별로 묶음
function uniList(rows) {
  if (rows.length < 2) return rows.map(appLi).join('');
  const kinds = new Map();
  for (const r of rows) { const k = univPart(r.x.title).kind; kinds.set(k, [...(kinds.get(k) || []), r]); }
  return [...kinds].map(([k, list]) => `<li class="ap-kind">${KIND_NAMES[k] || k}</li>${list.map(appLi).join('')}`).join('');
}
const OPEN_KEY = 'eum-cal-open';   // 펼침 기억 (이 기기만). 처음에는 폰은 접힘, 넓은 화면은 펼침
let calOpen = matchMedia('(min-width: 1000px)').matches;
try { calOpen = { 1: true, 0: false }[localStorage.getItem(OPEN_KEY)] ?? calOpen; } catch { /* 기억 못 해도 됩니다 */ }
const dot = (d) => `${+d.slice(5, 7)}.${+d.slice(8)}`;
const longDay = (d) => `${+d.slice(5, 7)}월 ${+d.slice(8)}일 (${weekday(d)})`;
const moveDays = (d, n) => new Date(Date.parse(d) + n * 86400000).toISOString().slice(0, 10);
function dday(x) {
  const n = dayCount(ev.today, x.date);
  return x.end < ev.today ? '<b class="dd">지남</b>' : n <= 0 ? '<b class="dd hot">오늘</b>' : `<b class="dd${n === 1 ? ' hot' : ''}">D-${n}</b>`;
}
function eventLi(x, acts) {
  const when = x.end > x.date ? `${dot(x.date)} ~ ${dot(x.end)}` : `${dot(x.date)} (${weekday(x.date)})`;
  const sub = [when, x.ban ? x.ban + '반' : acts ? '학교 일정' : '', x.category].filter(Boolean).join(' · ');
  return `<li data-id="${esc(x.id)}"><div class="rw"><div><b>${esc(x.text)}</b><span>${esc(sub)}</span></div>${dday(x)}</div>${acts && x.canEdit
    ? '<div class="row-acts"><button type="button" data-ev="edit">고치기</button><button type="button" data-ev="del">지우기</button></div>' : ''}</li>`;
}
// 공통 + 우리 반. 반이 없는 부장 · 관리자는 모두
const forMe = (x) => x.ban === 0 || x.ban === me.ban || (isHead() && !me.ban);
const parse = (html) => { const t = document.createElement('template'); t.innerHTML = html; return t.content.firstElementChild; };
function drawEvents() {
  if (!me || !ev.at) return;
  const t = ev.today, [y, m] = ev.at.split('-').map(Number), first = ev.at.slice(0, 8) + '01';
  const wd = (d) => new Date(Date.parse(d)).getUTCDay();
  const from = calOpen ? first : moveDays(ev.at, -wd(ev.at));
  const n = calOpen ? new Date(Date.UTC(y, m, 0)).getUTCDate() : 7, to = moveDays(from, n - 1);
  const dues = new Set(todosIn(from, to).map((x) => x.due));
  // 앞으로 남은 해당 대학 일정이 없으면(일반 교사 포함) 탭 없이 학교 일정만
  const all = appRows(), tabs = all.some((r) => (r.x.end || r.x.date) >= t);
  const covers = (r, d) => r.x.date <= d && d <= (r.x.end || r.x.date);
  const uni = tabs ? all : [], uniOn = (d) => uni.filter((r) => covers(r, d));
  let legend = false;
  let cells = [...'일월화수목금토'].map((w, i) => `<span${i ? '' : ' class="sun"'}>${w}</span>`).join('') + '<span></span>'.repeat(wd(from));
  for (let i = 0; i < n; i++) {
    const d = moveDays(from, i), some = dues.has(d) || ev.events.some((x) => x.date <= d && d <= x.end);
    const cls = [wd(d) ? '' : 'sun', d === t ? 'today' : '', d === ev.day ? 'on' : ''].filter(Boolean).join(' ');
    const u = uniOn(d).length > 0;
    legend ||= u;
    cells += `<button type="button" class="${cls}" data-day="${d}" aria-label="${longDay(d)}${some ? ', 일정 있음' : ''}${u ? ', 대학 일정 있음' : ''}" aria-pressed="${d === ev.day}">${+d.slice(8)}<i>${some ? '<em></em>' : ''}${u ? '<em class="uni"></em>' : ''}</i></button>`;
  }
  const unit = calOpen ? '달' : '주';
  $('ev-cal').innerHTML = `<div class="cal-top"><h2>${y}년 ${m}월</h2><span><button type="button" class="mv" data-move="-1" aria-label="이전 ${unit}">‹</button><button type="button" class="mv" data-move="1" aria-label="다음 ${unit}">›</button><button type="button" data-open aria-expanded="${calOpen}">${calOpen ? '접기' : '한 달 펼치기'}</button></span></div><div class="cal-grid">${cells}</div>${legend ? '<p class="cal-key"><span><em></em>학교 일정 · 할 일</span><span><em class="uni"></em>대학 일정</span></p>' : ''}`;

  // 고른 날: 학교 일정 + 할 일. 오늘이면 지난 할 일도. 다른 반 일정은 접어 둠
  const now = ev.day === t, here = ev.events.filter((x) => x.date <= ev.day && ev.day <= x.end);
  const mine = here.filter(forMe), other = here.filter((x) => !forMe(x)), jobs = todosIn(now ? '' : ev.day, ev.day);
  $('day-title').textContent = (now ? '오늘 ' : '') + longDay(ev.day);
  $('day-now').classList.toggle('hidden', now && from <= t && t <= to);
  $('day-events').innerHTML = mine.map((x) => eventLi(x, true)).join('');
  $('day-todos').replaceChildren(...jobs.map((x) => todoRow(x, false)));
  $('day-empty').textContent = todoWait() || (now ? '오늘 일정과 할 일이 없습니다' : '일정이 없습니다');
  $('day-empty').classList.toggle('hidden', !todoWait() && !!(mine.length || jobs.length));
  $('day-other').classList.toggle('hidden', !other.length);
  $('day-other').querySelector('summary').textContent = `다른 반 일정 ${other.length}개`;
  $('day-other').querySelector('ul').innerHTML = other.map((x) => eventLi(x)).join('');

  // 오늘 알림 줄: 어느 날 · 어느 탭을 보든 오늘 것
  const todays = uniOn(t);
  $('ap-line').classList.toggle('hidden', !todays.length);
  $('ap-line').textContent = todays.length ? ownOnly() ? `오늘 우리 반 지원 대학 일정 ${todays.length}건` : `오늘 지원 대학 일정 ${todays.length}건 · 살펴봐 주세요` : '';

  // 다가오는 7일: 내일부터, 학교 일정과 할 일을 날짜순으로
  const a = moveDays(t, 1), b = moveDays(t, 7);
  const next = [...ev.events.filter((x) => forMe(x) && a <= x.date && x.date <= b).map((x) => [x.date, parse(eventLi(x))]),
    ...todosIn(a, b).map((x) => [x.due, todoRow(x, false)])].sort((p, q) => p[0].localeCompare(q[0])).map((p) => p[1]);
  $('next-list').replaceChildren(...(next.length ? next : [parse(`<li class="muted small">${todoWait() || '7일 안에 일정과 할 일이 없습니다'}</li>`)]));

  // 탭 · 대학일정
  const day = uni.filter((r) => covers(r, ev.day)), soon = uni.filter((r) => a <= r.x.date && r.x.date <= b);
  $('ap-day-head').textContent = (now ? '오늘 ' : '') + longDay(ev.day);
  $('ap-now').classList.toggle('hidden', now && from <= t && t <= to);
  fillRows($('ap-day-list'), uniList(day));
  $('ap-empty').textContent = '해당 일정이 없습니다';
  $('ap-empty').classList.toggle('hidden', !!day.length);
  $('ap-next').classList.toggle('hidden', !soon.length);
  fillRows($('ap-next-list'), uniList(soon));
  const tab = tabs ? evTabOn : 'school';
  $('ev-tabs').classList.toggle('hidden', !tabs);
  for (const btn of $('ev-tabs').children) {
    const on = btn.dataset.tab === tab;
    btn.classList.toggle('on', on); btn.setAttribute('aria-pressed', String(on));
    btn.textContent = btn.dataset.tab === 'uni' ? `대학일정 ${day.length}` : `학교일정 ${mine.length + jobs.length}`;
  }
  $('tab-school').classList.toggle('hidden', tab !== 'school');
  $('tab-uni').classList.toggle('hidden', tab !== 'uni');
}
window.addEventListener('eum-todos', drawEvents);
window.addEventListener('eum-apps', drawEvents);
$('ap-line').addEventListener('click', () => {
  ev.day = ev.at = ev.today; evTabOn = 'uni'; drawEvents();
  $('ev-tabs').scrollIntoView({ behavior: 'smooth', block: 'start' });
});
$('ev-tabs').addEventListener('click', (e) => { const btn = e.target.closest('button[data-tab]'); if (btn) { evTabOn = btn.dataset.tab; drawEvents(); } });
$('ap-now').addEventListener('click', () => { ev.day = ev.at = ev.today; drawEvents(); });
$('ev-cal').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.move) {
    const n = +b.dataset.move, [y, m] = ev.at.split('-').map(Number);
    ev.at = calOpen ? new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 10) : moveDays(ev.at, 7 * n);
  } else if (b.dataset.day) ev.day = ev.at = b.dataset.day;
  else {
    calOpen = !calOpen;
    try { localStorage.setItem(OPEN_KEY, calOpen ? '1' : '0'); } catch { /* 기억 못 해도 됩니다 */ }
    if (ev.day.slice(0, 7) === ev.at.slice(0, 7)) ev.at = ev.day;   // 접으면 고른 날이 든 주로
  }
  const at = b.dataset.move ? `[data-move="${b.dataset.move}"]` : b.dataset.day ? `[data-day="${b.dataset.day}"]` : '[data-open]';
  drawEvents();
  $('ev-cal').querySelector(at)?.focus({ preventScroll: true });
});
$('day-now').addEventListener('click', () => { ev.day = ev.at = ev.today; drawEvents(); });
// 켜 둔 채 날이 바뀌면 새 오늘로
document.addEventListener('visibilitychange', () => { if (me && ev.today && document.visibilityState !== 'hidden' && today() !== ev.today) { loadEvents().catch(fail); loadAdmissions().catch(fail); } });
async function loadEvents(carry) {
  const g = gen, res = await api.listEvents();
  if (g !== gen) return;
  if (!ev.day || (ev.day === ev.today && res.today !== ev.today)) ev.day = ev.at = res.today;
  ev.events = res.events; ev.today = res.today;
  drawEvents();
  if (carry || !evSheet.dirty()) fillEvents(carry);
}

// 표: 고칠 수 있는 앞으로의 일정
let evBans = [];
const banList = () => evBans.map((b) => [String(b), b ? b + '반' : '전체']);
function fillEvents(carry) {
  evSheet.load(ev.events.filter((x) => x.canEdit && x.end >= ev.today)
    .map((x) => ({ id: x.id, ver: x.ver, data: { date: x.date, end: x.end > x.date ? x.end : '', ban: String(x.ban), category: x.category, text: x.text } })), carry);
}
const evSheet = watchSheet(createSheet({
  root: $('ev-sheet'), saveBtn: $('ev-save'), variant: 'event', toast: (m) => toast(m),
  cols: [
    { key: 'date', label: '날짜', type: 'date' },
    { key: 'end', label: '끝나는 날', head: '끝나는 날 (선택)', type: 'date', skip: true },
    { key: 'ban', label: '대상', type: 'select', options: banList, skip: true },
    { key: 'category', label: '분류', type: 'select', options: EVENT_CATS.map((c) => [c, c || '-']), skip: true },
    { key: 'text', label: '내용', type: 'line', max: 100, main: true },
  ],
  blank: () => ({ date: '', end: '', ban: String(evBans[0] ?? 0), category: '', text: '' }),
  isEmpty: (d) => !d.text.trim() && !d.date,
  validate(d) {
    if (!d.date) return '날짜를 골라 주세요.';
    if (d.end && d.end < d.date) return '끝나는 날은 시작일보다 빠를 수 없어요.';
    if (d.end && dayCount(d.date, d.end) > 100) return '기간은 100일 이하로 넣어 주세요.';
    return d.text.trim() ? '' : '내용을 적어 주세요.';
  },
  payload: (r) => ({ ...r.data, end: r.data.end || r.data.date, ban: +r.data.ban, text: r.data.text.trim() }),
  describe: (d) => d.text,
  layout: (rows) => [{ key: '', canAdd: !!evBans.length, rows }],
  save: (rows) => api.saveEventSheet(rows),
  reload: (carry) => loadEvents(carry),
}));
$('ev-seg').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-sub]');
  if (!b) return;
  evTab(b.dataset.sub);
  if (b.dataset.sub === 'one') evSheet.render();
});
// ── [+ 추가] 창: 할 일(todo.js) / 학교 일정 하나 / 여러 개('many': 글로 붙여넣기 · 표) ──
let efEdit = null;   // 고치는 일정
function addTab(name) {
  $('add-seg').querySelectorAll('button').forEach((b) => { const on = b.dataset.add === (name === 'many' ? 'event' : name); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  $('todo-form').classList.toggle('hidden', name !== 'todo');
  $('ev-form').classList.toggle('hidden', name !== 'event');
  $('event-card').classList.toggle('hidden', name !== 'many');
  $('dlg-add').classList.toggle('many', name === 'many');   // 표가 들어가게 넓게
  if (name === 'many' && evSheet.rows().length) evSheet.render();
}
function openAdd(x) {
  efEdit = x || null;
  const day = ev.day > ev.today ? ev.day : '';   // 달력에서 고른 날을 미리 넣음
  $('add-title').textContent = x ? '학교 일정 고치기' : '추가';
  $('add-seg').classList.toggle('hidden', !!x || !evBans.length);
  $('ef-text').value = x?.text || ''; $('ef-date').value = x?.date || day; $('ef-end').value = x && x.end > x.date ? x.end : '';
  $('ef-cat').value = x?.category || ''; $('ef-ban').value = String(x ? x.ban : evBans[0] ?? 0);
  $('ef-save').textContent = x ? '저장' : '올리기';
  $('ef-many').classList.toggle('hidden', !!x);
  if (!x) setTodoDay(day);
  addTab(x ? 'event' : 'todo');
  $('dlg-add').showModal();
}
$('add-open').addEventListener('click', () => openAdd());
$('add-close').addEventListener('click', () => $('dlg-add').close());
$('dlg-add').addEventListener('close', () => { if (me && evSheet.dirty()) toast(`표에 저장 안 한 줄이 ${evSheet.dirty()}개 있습니다. [+ 추가] → 학교 일정 → 여러 개 넣기에 남아 있습니다.`); });
$('add-seg').addEventListener('click', (e) => { const b = e.target.closest('button[data-add]'); if (b) addTab(b.dataset.add); });
$('ef-many').addEventListener('click', () => addTab('many'));
$('ev-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const x = { date: $('ef-date').value, end: $('ef-end').value || $('ef-date').value, ban: +$('ef-ban').value, category: $('ef-cat').value, text: $('ef-text').value.replace(/\s+/g, ' ').trim() };
  if (!x.text) { $('ef-text').focus(); return toast('일정을 써 주세요.'); }
  if (!x.date) return toast('날짜를 골라 주세요.');
  if (x.end < x.date) return toast('끝나는 날은 시작일보다 빠를 수 없어요.');
  if (dayCount(x.date, x.end) > 100) return toast('기간은 100일 이하로 넣어 주세요.');
  const g = gen, old = efEdit;
  $('ef-save').disabled = true;
  try {
    let msg = '올렸습니다.';
    if (old) {
      const res = await api.saveEventSheet([{ key: 'one', id: old.id, ver: old.ver, del: false, ...x }]);
      msg = res.conflicts?.length ? '다른 선생님이 먼저 고친 일정이라 저장하지 않았습니다. 새로 읽었으니 다시 확인해 주세요.' : '저장했습니다.';
    } else if (!(await api.addEvents([x])).added) msg = '이미 있는 일정입니다.';
    if (g !== gen) return;
    ev.day = ev.at = x.date;
    $('dlg-add').close();
    toast(msg);
    loadEvents().catch(fail);
  } catch (err) { toast(err.message); } finally { $('ef-save').disabled = false; }
});
$('ev-reload').addEventListener('click', () => {
  if (evSheet.dirty() && !confirm(`저장 안 한 줄이 ${evSheet.dirty()}개 있어요. 버릴까요?`)) return;
  evSheet.clear();
  loadEvents().catch(fail);
});
$('day-events').addEventListener('click', async (e) => {
  const b = e.target.closest('button[data-ev]');
  if (!b) return;
  const x = ev.events.find((v) => v.id === b.closest('[data-id]').dataset.id);
  if (!x) return;
  if (b.dataset.ev === 'edit') return openAdd(x);
  if (!confirm(`'${x.text}' 일정을 삭제할까요?`)) return;
  b.disabled = true;
  try { await api.deleteEvent(x.id); toast('삭제했어요.'); } catch (err) { toast(err.message); }
  loadEvents().catch(fail);
});

// ── 여러 줄 붙여넣기 ──
let bulk = null;
function clearBulk() {
  bulk = null;
  $('bk-list').innerHTML = ''; $('bk-summary').textContent = '';
  $('bk-save').classList.add('hidden'); $('bk-save').disabled = false;
}
for (const id of ['bk-text', 'bk-ban', 'bk-cat', 'bk-year']) $(id).addEventListener(id === 'bk-text' ? 'input' : 'change', clearBulk);
$('bk-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  clearBulk();
  const res = parseEventLines($('bk-text').value, { ban: +$('bk-ban').value, category: $('bk-cat').value, year: +$('bk-year').value }, ev.events);
  if (res.message) return toast(res.message);
  const add = res.items.filter((x) => !x.error && !x.duplicate), dup = res.items.filter((x) => x.duplicate).length;
  const day = (d) => `${d} (${weekday(d)})`;
  $('bk-list').innerHTML = res.items.map((x) => (x.error
    ? `<div class="prev-row bad"><b>${esc(x.line)}</b><span>${esc(x.error)}</span></div>`
    : `<div class="prev-row${x.duplicate ? ' dup' : ''}"><b>${esc(x.text)}</b><span>${day(x.date)}${x.end > x.date ? ' ~ ' + day(x.end) : ''}${x.duplicate ? ' · 이미 있음' : x.end < today() ? ' · 지난 날짜' : ''}</span></div>`)).join('');
  $('bk-summary').textContent = res.errors
    ? `읽지 못한 줄 ${res.errors}개. 고친 뒤 다시 미리 보기를 눌러 주세요.`
    : `새로 넣을 일정 ${add.length}개${dup ? `, 이미 있는 일정 ${dup}개` : ''}. 날짜를 확인해 주세요.`;
  bulk = add.map(({ date, end, ban, category, text }) => ({ date, end, ban, category, text }));
  $('bk-save').textContent = `${add.length}개 저장`;
  $('bk-save').classList.toggle('hidden', !!res.errors || !add.length);
});
$('bk-save').addEventListener('click', async () => {
  if (!bulk?.length) return;
  $('bk-save').disabled = true;
  try {
    const res = await api.addEvents(bulk);
    $('bk-text').value = ''; clearBulk(); $('dlg-add').close();
    toast(`일정 ${res.added}개를 넣었습니다.`);
    await loadEvents();
  } catch (err) { toast(err.message); $('bk-save').disabled = false; }
});

// ── 입시 안내 ──
let adm = [], admCat = '전체', admPastOpen = false;
// 위 알약 버튼: 올린 것이 있는 분류만 + 사이트
function drawAdmissions() {
  const cats = ['전체', ...ADM_CATS.filter((c) => adm.some((x) => x.category === c)), '사이트'];
  if (!cats.includes(admCat)) admCat = '전체';
  $('adm-cats').innerHTML = cats.map((c) => `<button type="button" data-cat="${c}" class="${c === admCat ? 'on' : ''}" aria-pressed="${c === admCat}">${admName(c)}</button>`).join('');
  const site = admCat === '사이트', all = admCat === '전체';
  $('adm-box').classList.toggle('hidden', site); $('adm-site-box').classList.toggle('hidden', !site);
  $('adm-open').classList.toggle('hidden', site || !admCanAdd);
  $('adm-head').textContent = all ? '진행 · 예정' : admName(admCat);
  const far = (x) => (Math.abs(x.dday) > 180 ? x.date.slice(0, 4) + '.' : '');   // 먼 날짜는 연도도 (내년 1월과 그다음 해 1월 구별)
  const li = (x) => {
    const pic = noticeImage(x.image), when = !x.date ? '' : x.end && x.end !== x.date ? `${far(x)}${dot(x.date)} ~ ${dot(x.end)}` : `${far(x)}${dot(x.date)} (${weekday(x.date)})`;
    return xrow({ id: x.id, title: x.title, sub: [all || !when ? (x.category === '대학별' ? '대학별' : admName(x.category)) : '', when, x.tentative ? '날짜 예정' : ''].filter(Boolean).join(' · '),
      badge: !x.date ? '' : x.past ? '지남' : x.ongoing ? '진행 중' : x.dday === 0 ? '오늘' : 'D-' + x.dday, hot: x.ongoing || (!x.past && x.date && x.dday <= 1),
      body: `${x.text ? `<p class="pre">${esc(x.text)}</p>` : ''}${parseLink(x.link) ? `<a class="adm-link" href="${esc(x.link)}" target="_blank" rel="noopener noreferrer">링크 열기</a>` : ''}${pic
        ? `<img class="xr-pic" src="${esc(pic)}" alt="안내 사진" loading="lazy" onerror="this.remove()">` : ''}<p class="muted small">올린 사람: ${esc(x.author || '')}</p>`,
      acts: x.canEdit ? '<button type="button" data-adm="edit">고치기</button><button type="button" data-adm="del">지우기</button>' : '' });
  };
  const shown = adm.filter((x) => all || x.category === admCat), live = shown.filter((x) => !x.past), past = shown.filter((x) => x.past);
  fillRows($('adm-list'), live.map(li).join('') || '<li class="muted small">지금 올린 안내가 없습니다</li>');
  $('adm-past-btn').classList.toggle('hidden', !past.length);
  $('adm-past-btn').textContent = `지난 안내 ${past.length}개 ${admPastOpen ? '접기' : '보기'}`;
  $('adm-past-btn').setAttribute('aria-expanded', String(admPastOpen));
  $('adm-past').classList.toggle('hidden', !admPastOpen || !past.length);
  fillRows($('adm-past'), admPastOpen ? past.map(li).join('') : '');
}
$('adm-cats').addEventListener('click', (e) => { const b = e.target.closest('button[data-cat]'); if (b) { admCat = b.dataset.cat; drawAdmissions(); } });
$('adm-past-btn').addEventListener('click', () => { admPastOpen = !admPastOpen; drawAdmissions(); });
window.addEventListener('eum-page', (e) => { if (me && e.detail === 'admission') loadAdmissions().catch(fail); });
async function loadAdmissions(carry) {
  const g = gen, res = await api.listAdmissions();
  if (g !== gen) return;
  adm = sortAdmissions(res.items, res.today);
  $('adm-readonly').classList.toggle('hidden', res.canAdd);
  $('adm-defaults').classList.toggle('hidden', !res.canDefaults);
  admCanAdd = res.canAdd;
  setAppsDays(res.items, res.today);
  drawAdmissions();
  // 표는 올린 순서(새 줄은 맨 아래)
  if (carry || !admSheet.dirty()) {
    admSheet.load(res.items.filter((x) => x.canEdit).reverse().map((x) => ({ id: x.id, ver: x.ver, image: x.image,
      data: { category: x.category, title: x.title, text: x.text, date: x.date, end: x.end, tentative: !!x.tentative, link: x.link, keep: x.keep || '1w' } })), carry);
  }
}
let admCanAdd = false;
function admProblem(d) {
  if (!d.title.trim()) return '제목을 적어 주세요.';
  if (d.date && d.end && d.end < d.date) return '마감·끝은 날짜와 같거나 뒤여야 해요.';
  if (d.date && d.end && dayCount(d.date, d.end) > 200) return '기간은 200일 이하로 넣어 주세요.';
  return d.link.trim() && !parseLink(d.link.trim()) ? '링크는 http:// 또는 https:// 로 시작해야 해요.' : '';
}
// 하루짜리를 '마감·끝'에만 적었으면 그날로
const admData = (d) => ({ ...d, date: d.date || d.end, end: d.date ? d.end : '', title: d.title.trim(), text: d.text.trim(), link: d.link.trim() });
const admSheet = watchSheet(createSheet({
  root: $('adm-sheet'), saveBtn: $('adm-save'), variant: 'adm', photo: 'keep', savedNote: ' 날짜가 있으면 칠판에도 1분 안에 나옵니다.', toast: (m) => toast(m),
  cols: [
    { key: 'category', label: '분류', type: 'select', options: ADM_CATS.map((c) => [c, admName(c)]), skip: true },
    { key: 'title', label: '제목', type: 'line', max: 60, main: true },
    { key: 'text', label: '내용', head: '내용 (신청 방법 · 장소)', type: 'area', multi: true, max: 1000, ph: '신청 방법 · 장소 (선택)' },
    { key: 'date', label: '날짜', type: 'date' },
    { key: 'end', label: '마감·끝', type: 'date' },
    { key: 'tentative', label: '예정', type: 'check' },
    { key: 'link', label: '링크', type: 'url', max: 500, ph: 'https://' },
  ],
  blank: () => ({ category: '일정', title: '', text: '', date: '', end: '', tentative: false, link: '', keep: '1w' }),
  isEmpty: (d) => !d.title.trim() && !d.text.trim() && !d.date && !d.end && !d.link.trim(),
  validate: admProblem,
  payload: (r) => admData(r.data),
  describe: (d) => d.title,
  layout: (rows) => [{ key: '', canAdd: admCanAdd, rows }],
  save: (rows) => api.saveAdmissionSheet(rows),
  reload: (carry) => loadAdmissions(carry),
}));
$('adm-seg').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-sub]');
  if (!b) return;
  admTab(b.dataset.sub);
});
$('adm-reload').addEventListener('click', () => {
  if (admSheet.dirty() && !confirm(`저장 안 한 줄이 ${admSheet.dirty()}개 있어요. 버릴까요?`)) return;
  admSheet.clear();
  loadAdmissions().catch(fail);
});
$('adm-defaults').addEventListener('click', async () => {
  const b = $('adm-defaults');
  b.disabled = true;
  try {
    const res = await api.addAdmissionDefaults();
    toast(`${res.added}개를 넣었습니다.${res.skipped ? ` 이미 있는 ${res.skipped}개는 건너뛰었습니다.` : ''} '예정'은 발표 뒤 고쳐 주세요.`);
    await loadAdmissions();
  } catch (err) { toast(err.message); }
  b.disabled = false;
});
for (const id of ['adm-list', 'adm-past']) $(id).addEventListener('click', async (e) => {
  const b = e.target.closest('button[data-adm]');
  if (!b) return;
  const x = adm.find((v) => v.id === b.closest('[data-id]').dataset.id);
  if (!x) return;
  if (b.dataset.adm === 'edit') {
    if (afDraft() && !confirm('쓰던 글이 있습니다. 지우고 이 글을 열까요?')) return;
    fillAf(x); return openAf();
  }
  if (!confirm(`'${x.title}' 안내를 삭제할까요?`)) return;
  b.disabled = true;
  try { await api.deleteAdmission(x.id, x.image); toast('삭제했어요.'); } catch (err) { toast(err.message); }
  loadAdmissions().catch(fail);
});

// 쓰기 창 #dlg-adm: 하나 쓰기 / 표 입력 / 엑셀
let afEdit = null;
const afPhoto = photoField($('af-photo'), (m) => toast(m));
$('af-cat').innerHTML = ADM_CATS.map((c) => `<option value="${c}">${admName(c)}</option>`).join('');
const afRead = () => ({ title: $('af-title').value.replace(/\s+/g, ' '), text: $('af-text').value, date: $('af-date').value, end: $('af-end').value, category: $('af-cat').value, tentative: $('af-tent').checked, link: $('af-link').value });
function fillAf(x) {
  afEdit = x;
  $('af-title').value = x?.title || ''; $('af-text').value = x?.text || ''; $('af-link').value = x?.link || '';
  $('af-date').value = x?.date || ''; $('af-end').value = x?.end || ''; $('af-tent').checked = !!x?.tentative;
  $('af-cat').value = x?.category || (ADM_CATS.includes(admCat) ? admCat : '일정');
  afPhoto.set(x?.image || '', x?.keep || '1w');
  $('af-more').open = !!x?.image;
  $('af-save').textContent = x ? '저장' : '올리기';
  $('af-head').textContent = x ? '안내 고치기' : '새 안내';
  $('af-uni').value = ''; $('af-own').value = ''; $('af-track').value = ''; $('af-kind').selectedIndex = 0;
  uniFields();
}
// 새로 쓸 때 '대학별'이면 제목 대신 대학 이름 · 일정 종류 (대학마다 한 건으로 저장)
const uniMode = () => !afEdit && $('af-cat').value === '대학별';
function uniFields() {
  const on = uniMode();
  $('af-title').closest('label').classList.toggle('hidden', on);
  $('af-uni-box').classList.toggle('hidden', !on); $('af-kind-box').classList.toggle('hidden', !on);
  $('af-track-box').classList.toggle('hidden', !on);
  $('af-own-box').classList.toggle('hidden', !on || !!$('af-kind').value);
}
for (const id of ['af-cat', 'af-kind']) $(id).addEventListener('change', uniFields);
const uniRead = () => (uniMode() ? [$('af-uni').value, $('af-kind').value, $('af-own').value, $('af-track').value] : null);
async function saveUniv() {
  const names = [...new Set($('af-uni').value.split(/[,，、]/).map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean))];
  const kind = ($('af-kind').value || $('af-own').value).replace(/\s+/g, ' ').trim();
  if (!names.length) { $('af-uni').focus(); return toast('대학 이름을 적어 주세요.'); }
  if (!kind) { $('af-own').focus(); return toast('일정 종류를 적어 주세요.'); }
  if (names.length > 50) return toast('한 번에 50곳까지 올릴 수 있어요.');
  const track = $('af-track').value.replace(/[[\]]/g, '').replace(/\s+/g, ' ').trim();
  const d = afRead(), ch = afPhoto.change();
  const items = names.map((n) => admData({ ...d, title: `${n} ${kind}${track ? ` [${track}]` : ''}` }));
  const long = items.find((x) => x.title.length > 60);
  if (long) return toast(`제목이 60자를 넘어요: ${long.title.slice(0, 20)}…`);
  const bad = admProblem(items[0]);
  if (bad) return toast(bad);
  if (afPhoto.busy()) return toast('사진을 준비하는 중이에요. 잠깐 뒤에 눌러 주세요.');
  const g = gen;
  $('af-save').disabled = true;
  try {
    // 이미 있는 것(같은 제목 · 날짜)은 빼서, 연결이 끊긴 뒤 다시 눌러도 두 번 올라가지 않게
    const have = new Set((await api.listAdmissions()).items.map(admissionKey));
    const rows = items.filter((x) => !have.has(admissionKey(x)))
      .map((x, i) => ({ key: 'u' + i, id: '', ver: '', del: false, ...x, keep: ch?.keep || '1w', ...(ch?.photo ? { photo: ch.photo } : {}) }));
    const skipped = items.length - rows.length;
    if (rows.length) await api.saveAdmissionSheet(rows);   // 한 번에 저장: 모두 되거나 모두 안 됨
    if (g !== gen) return;
    toast((rows.length ? `${rows.length}건을 올렸습니다.` : '새로 올린 것이 없습니다.') + (skipped ? ` 이미 있는 ${skipped}건은 건너뛰었어요.` : '') + (rows.length && d.date + d.end ? ' 칠판에는 1분 안에 나옵니다.' : ''));
    fillAf(null);
    $('dlg-adm').close();
    loadAdmissions().catch(fail);
  } catch (err) {
    toast(err.message + ' 다시 눌러도 이미 올라간 것은 또 올라가지 않아요.');
    loadAdmissions().catch(fail);
  } finally { $('af-save').disabled = false; }
}
const afDraft = () => { const d = afRead(); return !afEdit && !!($('af-uni').value.trim() || d.title.trim() || d.text.trim() || d.date || d.end || d.link.trim() || afPhoto.change()?.photo); };
const afWin = guardForm($('dlg-adm'), {
  state: () => { const c = afPhoto.change(); return JSON.stringify([afRead(), uniRead(), c && [c.photo ? c.photo.size : String(c.photo), c.keep]]); },
  editing: () => !!afEdit, draft: afDraft, reset: () => fillAf(null), toast: (m) => toast(m),
});
$('dlg-adm').addEventListener('close', () => { if (me && admSheet.dirty()) toast(`표에 저장 안 한 줄이 ${admSheet.dirty()}개 있습니다. [+ 안내 올리기] → 표 입력에 남아 있습니다.`); });
function openAf() {
  $('adm-seg').classList.toggle('hidden', !!afEdit);
  $('af-clear').classList.toggle('hidden', !afDraft());
  admTab('one');
  afWin.open();
}
$('adm-open').addEventListener('click', () => { if (!afDraft()) fillAf(null); openAf(); });
$('af-close').addEventListener('click', () => $('dlg-adm').close());
$('af-clear').addEventListener('click', () => { if (confirm('쓰던 글을 지우고 새로 쓸까요?')) { fillAf(null); $('af-clear').classList.add('hidden'); } });
$('af-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (uniMode()) return saveUniv();
  const d = afRead(), bad = admProblem(d);
  if (bad) { if (!d.title.trim()) $('af-title').focus(); return toast(bad); }
  if (afPhoto.busy()) return toast('사진을 준비하는 중이에요. 잠깐 뒤에 눌러 주세요.');
  const g = gen, old = afEdit, ch = afPhoto.change();
  const row = { key: 'one', id: old?.id || '', ver: old?.ver || '', del: false, ...admData(d), keep: ch?.keep || old?.keep || '1w' };
  if (ch && (old ? ch.photo !== undefined : ch.photo)) row.photo = ch.photo;
  $('af-save').disabled = true;
  try {
    const res = await api.saveAdmissionSheet([row]);
    if (g !== gen) return;
    toast(res?.conflicts?.length ? '다른 선생님이 먼저 고친 안내라 저장하지 않았습니다. 새로 읽었으니 다시 확인해 주세요.' : (old ? '저장했습니다.' : '올렸습니다.') + (row.date ? ' 칠판에는 1분 안에 나옵니다.' : ''));
    fillAf(null);
    $('dlg-adm').close();
    loadAdmissions().catch(fail);
  } catch (err) { toast(err.message); } finally { $('af-save').disabled = false; }
});

// ── 수능 일정 엑셀 ──
let xRows = null, xItems = null, xSeq = 0, xUrl = '';
function clearXlsxPreview() {
  xSeq++; xItems = null;
  $('ax-list').innerHTML = ''; $('ax-summary').textContent = '';
  $('ax-save').classList.add('hidden'); $('ax-save').disabled = false;
  $('ax-upload').disabled = false;
}
function clearXlsx() {
  clearXlsxPreview();
  xRows = null; $('ax-file').value = '';
  if (xUrl) URL.revokeObjectURL(xUrl);
  xUrl = ''; $('ax-link').innerHTML = '';
}
function previewXlsx() {
  clearXlsxPreview();
  if (!xRows) return;
  const res = parseAdmissionRows(xRows, +$('ax-year').value, adm);
  if (res.message) { $('ax-summary').textContent = res.message; return toast(res.message); }
  $('ax-list').innerHTML = res.items.map((x) => {
    if (x.error) return `<div class="prev-row bad"><b>${esc(x.line)}</b><span>${esc(x.error)}</span></div>`;
    const day = (d) => `${d} (${weekday(d)})`;
    return `<div class="prev-row${x.duplicate ? ' dup' : ''}"><b>${esc(x.title)}</b><span>${day(x.date)}${x.end ? ' ~ ' + day(x.end) : ''} · ${esc(admName(x.category))}${x.tentative ? ' · 예정' : ''}${x.duplicate ? ' · 이미 있음' : ''}</span></div>`;
  }).join('');
  const add = res.items.filter((x) => !x.error && !x.duplicate), dup = res.items.filter((x) => x.duplicate).length;
  const past = add.filter((x) => (x.end || x.date) < today()).length;
  $('ax-summary').textContent = (res.errors
    ? `틀린 줄 ${res.errors}개. 엑셀 파일을 고친 뒤 다시 올려 주세요.`
    : `새로 넣을 일정 ${add.length}개${dup ? `, 이미 있어 건너뜀 ${dup}개` : ''}. 연도와 날짜를 확인해 주세요.`)
    + (res.examples ? ` 예시 ${res.examples}줄은 뺐습니다.` : '') + (past ? ` 지난 날짜가 ${past}개 있습니다.` : '');
  xItems = add.map(({ category, title, text, date, end, tentative, link }) => ({ category, title, text, date, end, tentative, link }));
  $('ax-save').textContent = `${add.length}개 저장`;
  $('ax-save').classList.toggle('hidden', !!res.errors || !add.length);
}
$('ax-template').addEventListener('click', () => {
  if (xUrl) URL.revokeObjectURL(xUrl);
  xUrl = URL.createObjectURL(new Blob([admissionTemplate()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a');
  a.className = 'abtn wide';
  a.textContent = '안 받아지면 여기를 누르세요';
  a.href = xUrl;
  a.download = '수능일정_양식.xlsx';
  $('ax-link').replaceChildren(a);
  a.click();
});
$('ax-upload').addEventListener('click', () => { $('ax-file').value = ''; $('ax-file').click(); });
$('ax-year').addEventListener('change', previewXlsx);
$('ax-file').addEventListener('change', async () => {
  const file = $('ax-file').files?.[0];
  if (!file) return;
  clearXlsxPreview();
  xRows = null;
  const seq = xSeq;
  const stop = (message) => { if (seq !== xSeq) return; clearXlsxPreview(); toast(message); $('ax-summary').textContent = message; };
  const problem = xlsxFileProblem(file, 1024 * 1024);
  if (problem) return stop(problem);
  $('ax-upload').disabled = true;
  try {
    const found = await readXlsxSheets(await file.arrayBuffer(), admissionPick, '"시작일"과 "이름" 제목 줄을 찾지 못했습니다. 받은 양식에 적어 올려 주세요.');
    if (seq !== xSeq) return;
    if (!found[0].rows.length) return stop('넣을 일정이 없습니다. 제목 줄 아래에 적어 주세요.');
    xRows = found[0].rows;
    previewXlsx();
  } catch (err) {
    stop(err && err.friendly ? err.message : '엑셀 파일(.xlsx)을 읽지 못했습니다. 엑셀에서 다시 저장해 올려 주세요.');
  }
});
$('ax-save').addEventListener('click', async () => {
  if (!xItems?.length) return;
  $('ax-save').disabled = true;
  try {
    const res = await api.addAdmissions(xItems);
    xRows = null; clearXlsxPreview();
    $('dlg-adm').close();
    toast(`일정 ${res.added}개를 넣었습니다.`);
    await loadAdmissions();
  } catch (err) { toast(err.message); $('ax-save').disabled = false; }
});
