// 일정 > 방과후: 저녁 1~3타임에 방과후 · 초근 · 출장 · 기타를 넣고 빈 날을 봄. 본인만 보고 고침(101).
import { api } from './api.js?v=24';
import { toast } from './nav.js?v=22';
import { weekday } from './schedule.js?v=4';
import { offName } from './holidays.js?v=1';
import { esc } from '../../js/grade.js';

const $ = (id) => document.getElementById(id);
export const SLOTS = [['18:40', '19:30'], ['19:40', '20:30'], ['20:40', '21:30']];
const KINDS = { 방과후: ['a', '방과'], 초근: ['b', '초근'], 출장: ['c', '출장'], 기타: ['d', '기타'] };

let me = '', seq = 0, state = 'none';   // none · loading · ok · error
let items = new Map(), events = [], month = '', picked = new Set(), busy = false;
let kind = '방과후', slots = new Set();

const today = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
const addDays = (d, n) => new Date(Date.parse(d) + n * 86400000).toISOString().slice(0, 10);
const dow = (d) => new Date(Date.parse(d)).getUTCDay();
const short = (d) => `${+d.slice(5, 7)}.${+d.slice(8)}`;
const long = (d) => `${+d.slice(5, 7)}월 ${+d.slice(8)}일 (${weekday(d)})`;
const at = (d, s) => items.get(d + '/' + s);
const isWeekend = (d) => dow(d) === 0 || dow(d) === 6;

function monthDays() {
  const [y, m] = month.split('-').map(Number);
  return Array.from({ length: new Date(Date.UTC(y, m, 0)).getUTCDate() }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
}

function cell(d, t) {
  const off = offName(d, events), rest = !!off || isWeekend(d);
  const used = [1, 2, 3].map((s) => at(d, s));
  const has = used.some(Boolean), free = !rest && !has && d >= t && state === 'ok';
  const cls = ['evg-day', rest ? 'rest' : '', free ? 'free' : '', d < t ? 'past' : '', d === t ? 'today' : '', picked.has(d) ? 'on' : ''].filter(Boolean).join(' ');
  const bars = rest && !has ? '' : used.map((x) => (x ? `<i class="k-${KINDS[x.kind][0]}">${KINDS[x.kind][1]}</i>` : '<i></i>')).join('');
  const said = used.map((x, i) => (x ? `${i + 1}타임 ${x.kind}` : '')).filter(Boolean).join(', ');
  return `<button type="button" class="${cls}" data-day="${d}" aria-pressed="${picked.has(d)}" aria-label="${long(d)}${off ? ', 쉬는 날 ' + off : ''}${said ? ', ' + said : rest ? '' : ', 비어 있음'}">
    <b>${+d.slice(8)}</b>${off ? `<small>${esc(off)}</small>` : ''}<span>${bars}</span></button>`;
}

function freeList(t) {
  if (state !== 'ok') return '';
  const days = monthDays().filter((d) => d >= t && !isWeekend(d) && !offName(d, events));
  const all = [], some = [];
  for (const d of days) {
    const open = [1, 2, 3].filter((s) => !at(d, s));
    if (open.length === 3) all.push(d);
    else if (open.length) some.push([d, open]);
  }
  if (!days.length) return `<p class="muted small">${monthDays().at(-1) < t ? '지난 달이에요.' : '남은 평일이 없어요.'}</p>`;
  if (!all.length && !some.length) return '<p class="muted small">빈 타임이 없어요.</p>';
  return (all.length ? `<h3>세 타임 모두 빔 <em>${all.length}일</em></h3><div class="evg-free">${all.map((d) => `<button type="button" data-open="${d}">${short(d)} <small>${weekday(d)}</small></button>`).join('')}</div>` : '')
    + (some.length ? `<h3>일부만 빔 <em>${some.length}일</em></h3><ul class="evg-some">${some.map(([d, open]) => `<li><button type="button" data-open="${d}"><b>${short(d)} (${weekday(d)})</b><span>${open.join(' · ')}타임 빔</span></button></li>`).join('')}</ul>` : '');
}

function draw() {
  if (!month) return;
  const t = today(), [y, m] = month.split('-').map(Number), days = monthDays();
  const head = '월화수목금토일'.split('').map((w, i) => `<em${i > 4 ? ' class="we"' : ''}>${w}</em>`).join('');
  $('evg-title').textContent = `${y}년 ${m}월`;
  $('evg-grid').innerHTML = head + '<em></em>'.repeat((dow(days[0]) + 6) % 7) + days.map((d) => cell(d, t)).join('');
  $('evg-free').innerHTML = freeList(t);
  $('evg-state').textContent = state === 'loading' ? '불러오는 중...' : '';
  $('evg-pick').classList.toggle('hidden', !picked.size);
  $('evg-open').textContent = picked.size === 1 ? `${short([...picked][0])} 입력하기` : `${picked.size}일 입력하기`;
}

async function load() {
  const s = ++seq;
  state = 'loading';
  draw();
  // 차례로: 데모는 첫 listEvening 이 예시 쉬는 날을 일정에 넣음
  const [mine] = await Promise.allSettled([api.listEvening()]);
  const [school] = await Promise.allSettled([api.listEvents()]);
  if (s !== seq) return;
  events = school.status === 'fulfilled' ? school.value.events : [];
  if (mine.status === 'fulfilled') {
    items = new Map(mine.value.map((x) => [x.day + '/' + x.slot, x]));
    state = 'ok';
  } else { items = new Map(); state = 'error'; }
  draw();
  if (state === 'error') $('evg-state').textContent = '방과후 일정을 불러오지 못했어요. ' + mine.reason.message;
  else if (school.status === 'rejected') $('evg-state').textContent = '학교 일정을 못 불러와 공휴일만 표시해요.';
}

// ── 입력 창 ──
function drawForm() {
  document.querySelectorAll('#evg-kinds button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.kind === kind)));
  document.querySelectorAll('#evg-slots button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.slot === 'all' ? slots.size === 3 : slots.has(+b.dataset.slot))));
}
function openForm() {
  if (state !== 'ok' || !picked.size) return;
  const days = [...picked].sort();
  const used = days.flatMap((d) => [1, 2, 3].map((s) => at(d, s)).filter(Boolean));
  $('evg-head').textContent = days.length === 1 ? long(days[0]) : `${days.length}일 선택`;
  $('evg-days').textContent = days.length === 1 ? offName(days[0], events) : days.map(short).join(', ');
  $('evg-days').classList.toggle('hidden', !$('evg-days').textContent);
  $('evg-now').innerHTML = used.map((x) => `<li><i class="k-${KINDS[x.kind][0]}"></i>${days.length > 1 ? short(x.day) + ' · ' : ''}${x.slot}타임 ${x.kind}${x.memo ? ' · ' + esc(x.memo) : ''}</li>`).join('');
  $('evg-del').disabled = !used.length;
  slots = new Set();
  $('evg-memo').value = '';
  drawForm();
  $('dlg-evg').showModal();
}
async function put(k) {
  if (busy) return;
  const wipe = !k && !slots.size;   // 타임을 안 고르고 비우면 그날 것 모두
  if (k && !slots.size) return toast('타임을 골라 주세요.');
  if (wipe && !confirm('고른 날짜의 1 · 2 · 3타임을 모두 비울까요?')) return;
  const owner = me, days = [...picked].sort(), s = wipe ? [1, 2, 3] : [...slots].sort();
  busy = true; $('evg-save').disabled = $('evg-del').disabled = true;
  try {
    await api.saveEvening(days, s, k, k ? $('evg-memo').value.trim() : '');
    if (owner === me) {
      $('dlg-evg').close();
      picked.clear();
      await load();
      toast(k ? '저장했어요.' : '비웠어요.');
    }
  } catch (e) { toast(e.message || '저장하지 못했어요.'); }
  busy = false; $('evg-save').disabled = $('evg-del').disabled = false;
}

// ── 학교 일정 ↔ 방과후 ──
function view(evening) {
  $('view-main').classList.toggle('evg-on', evening);
  document.querySelectorAll('#sc-seg button').forEach((b) => {
    const on = (b.dataset.view === 'evening') === evening;
    b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
  });
  window.scrollTo(0, 0);
  if (evening) load();
}

export function initEvening(staff) {
  if (me === staff.email) return;
  clearEvening();
  me = staff.email;
  month = today().slice(0, 7);
}
export function clearEvening() {
  seq++; me = ''; state = 'none'; items = new Map(); events = []; picked.clear(); month = '';
  for (const id of ['evg-grid', 'evg-free', 'evg-now']) $(id).innerHTML = '';
  $('evg-memo').value = '';
  $('dlg-evg').close();
  view(false);
}

$('sc-seg').addEventListener('click', (e) => { const b = e.target.closest('button[data-view]'); if (b) view(b.dataset.view === 'evening'); });
$('evg-page').addEventListener('click', (e) => {
  const day = e.target.closest('button[data-day]'), open = e.target.closest('button[data-open]'), mv = e.target.closest('button[data-move]');
  if (mv) month = addDays(month + '-15', 30 * +mv.dataset.move).slice(0, 7);
  else if (day) { const d = day.dataset.day; picked.has(d) ? picked.delete(d) : picked.add(d); }
  else if (open) { picked = new Set([open.dataset.open]); draw(); return openForm(); }
  else return;
  draw();
  if (day) $('evg-grid').querySelector(`[data-day="${day.dataset.day}"]`).focus({ preventScroll: true });
});
$('evg-open').addEventListener('click', openForm);
$('evg-unpick').addEventListener('click', () => { picked.clear(); draw(); });
$('evg-kinds').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { kind = b.dataset.kind; drawForm(); } });
$('evg-slots').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.slot === 'all') slots = new Set(slots.size === 3 ? [] : [1, 2, 3]);
  else { const n = +b.dataset.slot; slots.has(n) ? slots.delete(n) : slots.add(n); }
  drawForm();
});
$('evg-form').addEventListener('submit', (e) => { e.preventDefault(); put(kind); });
$('evg-del').addEventListener('click', () => put(''));
$('evg-close').addEventListener('click', () => $('dlg-evg').close());
