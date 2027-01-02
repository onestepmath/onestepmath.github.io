// 일정 탭의 [오늘] 화면(바탕화면 위젯과 같은 짜임)과 [오늘 | 달력 | 방과후] 바꾸기.
// 할 일 카드는 todo.js 가, 학교 일정 · 대입 자료는 schedule-admin.js 가 넘겨 줌.
import { api } from './api.js?v=33';
import { go } from './nav.js?v=39';
import { PERIODS } from './my-tt.js?v=21';
import { loadEvening } from './evening.js?v=21';
import { todoOpen } from './todo.js?v=30';
import { appRows, ownOnly } from './apps.js?v=24';
import { weekday, parseLink, dayCount } from './schedule.js?v=5';

const $ = (id) => document.getElementById(id);
const now = () => new Date(Date.now() + 9 * 3600000);   // 한국 시각 (getUTC* 로 읽음)
const kst = () => now().toISOString().slice(0, 10);
const short = (d) => `${+d.slice(5, 7)}.${+d.slice(8)} ${weekday(d)}`;
const make = (tag, text, cls) => { const e = document.createElement(tag); e.textContent = text; if (cls) e.className = cls; return e; };
const btn = () => { const b = make('button', ''); b.type = 'button'; return b; };
const TIMES = PERIODS.map((p) => p.map((t) => { const [h, m] = t.split(':'); return h * 60 + +m; }));

let on = false, turn = 0, lessons = [], plan = { school: [], adm: [] }, openKey = '';

// ── [오늘] [달력] [방과후] ──
export function showView(name) {
  $('view-main').classList.toggle('cal-on', name === 'cal');
  $('view-main').classList.toggle('evg-on', name === 'evening');
  for (const b of $('sc-seg').children) {
    const hit = b.dataset.view === name;
    b.classList.toggle('on', hit); b.setAttribute('aria-pressed', String(hit));
  }
  window.scrollTo(0, 0);
  if (name === 'evening') loadEvening();
  if (name === 'today') loadTt();
}
$('sc-seg').addEventListener('click', (e) => { const b = e.target.closest('button[data-view]'); if (b) showView(b.dataset.view); });

// ── 큰 날짜 · 오늘 시간표 ──
function drawTop() {
  const d = now(), [date, wd, count] = $('td-date').children;
  date.textContent = `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`;
  wd.textContent = weekday(kst()) + '요일';
  const n = todoOpen();
  count.textContent = n ? `남은 할 일 ${n}개` : '오늘 남은 할 일이 없습니다';
  drawTt();
}
function drawTt() {
  const d = now(), m = d.getUTCHours() * 60 + d.getUTCMinutes(), today = lessons.filter((x) => x.dow === d.getUTCDay());
  const [ol, note] = $('td-tt').children;
  $('td-tt').classList.toggle('hidden', !today.length);
  if (!today.length) { ol.replaceChildren(); note.textContent = ''; return; }
  const cur = today.find((x) => TIMES[x.period - 1][0] <= m && m < TIMES[x.period - 1][1]);
  const next = today.find((x) => TIMES[x.period - 1][0] > m);
  ol.replaceChildren(...TIMES.map(([, end], i) => {
    const x = today.find((v) => v.period === i + 1), li = make('li', '', x && x === cur ? 'now' : x && x === next ? 'next' : m >= end ? 'done' : '');
    if (x) li.title = [x.subject, x.room].filter(Boolean).join(' ');
    li.append(make('i', i + 1), make('span', x?.subject ?? ''), make('small', x?.room ?? ''));
    return li;
  }));
  const what = (x) => [`${x.period}교시`, x.subject, x.room].filter(Boolean).join(' ');
  note.textContent = cur ? `지금 ${what(cur)} · ${PERIODS[cur.period - 1][1]}까지` : next ? `다음 ${what(next)} · ${PERIODS[next.period - 1][0]}` : '오늘 수업 끝';
}
// 오늘 상담 예약 한 줄 (내 담당 반). 누르면 담임 > 상담
async function loadCounsel() {
  const t = turn;
  try {
    const got = await api.counselToday();
    if (t !== turn) return;
    const box = $('td-counsel');
    box.classList.toggle('hidden', !got.length);
    box.replaceChildren(...(got.length ? [make('b', `오늘 상담 ${got.length}명 ›`),
      make('span', got.map((x) => `${x.time} ${/^\d{5}$/.test(x.no) ? Number(x.no.slice(3)) + '번 ' : ''}${x.name}`).join(', '))] : []));
  } catch { /* 연결이 안 되면 앞의 것 그대로 */ }
}
$('td-counsel').addEventListener('click', () => {
  go('class');
  document.querySelector('#cls-seg [data-sub="counsel"]').click();
});
async function loadTt() {
  if (!on) return;
  loadCounsel();
  const t = turn;
  try {
    const got = await api.listMyTt();
    if (t === turn) { lessons = got; drawTt(); }
  } catch { /* 연결이 안 되면 앞의 것 그대로 */ }
}

// ── 지원 대학 알림: 3일 안이거나 진행 중인 것 ──
function drawAlert() {
  const t = kst(), rows = appRows().filter((r) => (r.x.end || r.x.date) >= t && dayCount(t, r.x.date) <= 3);
  const box = $('td-alert');
  box.classList.toggle('hidden', !rows.length);
  box.replaceChildren(...(rows.length ? [make('b', ownOnly() ? '우리 반 지원 대학 일정 ›' : '지원 대학 일정 · 살펴봐 주세요 ›'), ...rows.slice(0, 3).map((r) => {
    const n = dayCount(t, r.x.date), line = make('span', '');
    line.append(make('i', n > 0 ? 'D-' + n : n === 0 ? '오늘' : '진행'), make('em', r.x.title));
    return line;
  }), ...(rows.length > 3 ? [make('span', `외 ${rows.length - 3}건`)] : [])] : []));
}

// ── 학교 일정 · 대입: 가까운 것 3개. 시작 전이면 시작일, 진행 중이면 끝나는 날이 기준 ──
function near(items) {
  const t = kst();
  return items.filter((x) => x.date && (x.end || x.date) >= t)
    .map((x) => { const going = x.date < t; return { ...x, going, day: going ? x.end : x.date }; })
    .sort((a, b) => a.day.localeCompare(b.day));
}
function planRows(card, kind, items) {
  const t = kst();
  $(card).classList.toggle('hidden', !items.length);
  $(card).querySelector('ul').replaceChildren(...items.slice(0, kind === 'a' ? 5 : 3).map((x, i) => {
    const n = dayCount(t, x.day), key = kind + x.id, open = key === openKey, li = make('li', ''), b = btn();
    b.dataset.key = key;
    b.setAttribute('aria-expanded', String(open));
    const tone = /수능|수학능력/.test(x.name) ? 'd-hot' : ['d-hot', 'd-week', 'd-month'][i] || 'd-far';
    b.append(make('i', `${x.day.slice(5, 7)}.${x.day.slice(8)} (${weekday(x.day)})`, x.going ? 'tl' : ''), make('span', x.name), make('b', n ? `D-${n}` : x.going ? '오늘까지' : '오늘', tone));
    li.append(b);
    if (!open) return li;
    const range = x.end && x.end !== x.date ? `${short(x.date)} ~ ${short(x.end)}` : short(x.date);
    li.append(make('p', [[range + (x.tentative ? ' (예정)' : ''), x.tag].filter(Boolean).join(' · '), x.more].filter(Boolean).join('\n')));
    if (x.link && parseLink(x.link)) {
      const a = make('a', '링크 열기');
      a.href = x.link; a.target = '_blank'; a.rel = 'noopener noreferrer';
      li.append(a);
    }
    return li;
  }));
}
function drawPlan() {
  planRows('td-school', 's', near(plan.school));
  planRows('td-adm', 'a', near(plan.adm));
}
$('td-plan').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-key]');
  if (!b) return;
  const key = b.dataset.key;
  openKey = openKey === key ? '' : key;
  drawPlan();
  [...$('td-plan').querySelectorAll('button[data-key]')].find((v) => v.dataset.key === key)?.focus({ preventScroll: true });
});
$('td-to-adm').addEventListener('click', () => go('admission', 'events'));

// school = 우리에게 해당하는 학교 일정, adm = 입시 안내 전부
export function drawToday(school, adm) {
  plan = {
    school: school.map((x) => ({ id: x.id, date: x.date, end: x.end, name: x.text, tag: [x.ban ? x.ban + '반' : '', x.category].filter(Boolean).join(' · ') })),
    // 대학별 일정은 너무 많고, 자료는 날짜가 중요하지 않아서 뺌
    adm: adm.filter((x) => !['대학별', '자료'].includes(x.category))
      .map((x) => ({ id: x.id, date: x.date, end: x.end, name: x.title, more: x.text, link: x.link, tentative: x.tentative })),
  };
  drawTop(); drawAlert(); drawPlan();
}
export function initToday() { on = true; drawTop(); loadTt(); }
export function clearToday() {
  turn++; on = false; lessons = []; openKey = '';
  $('td-counsel').classList.add('hidden'); $('td-counsel').replaceChildren();
  drawToday([], []);
  showView('today');
}

window.addEventListener('eum-todos', drawTop);
// 내 시간표를 고치고 돌아오면 다시 읽음
window.addEventListener('eum-page', (e) => { if (e.detail === 'events') loadTt(); });
// 지금 교시 · 날짜는 시간이 지나면 바뀜
setInterval(() => { if (on) drawTop(); }, 30000);
document.addEventListener('visibilitychange', () => { if (on && document.visibilityState !== 'hidden') { drawTop(); loadTt(); } });
