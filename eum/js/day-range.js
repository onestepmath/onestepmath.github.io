// 기간 고르기 창 (#dlg-days): 달력에서 첫 날 → 끝 날을 누르거나, 위 두 칸에 날짜를 씀. 하루면 한 번만 누르고 확인.
import { weekday } from './schedule.js?v=5';

const $ = (id) => document.getElementById(id);
const pad = (n) => String(n).padStart(2, '0');
const today = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
const count = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000) + 1;
const dayText = (d) => `${d.slice(0, 4) === today().slice(0, 4) ? '' : +d.slice(0, 4) + '.'}${+d.slice(5, 7)}.${+d.slice(8)} (${weekday(d)})`;
export const daysText = (a, b) => (a === b ? dayText(a) : `${dayText(a)} ~ ${dayText(b)}`);
export const daysNote = (a, b) => (a === b ? (a === today() ? '오늘 하루' : '하루') : count(a, b) + '일');

// '1.4', '1/4', '1월 4일', '0104', '2027.1.4', '20270104' → YYYY-MM-DD, 아니면 ''. 연도가 없으면 오늘과 가장 가까운 해
export function readDay(text) {
  const s = String(text).replace(/\([^)]*\)?/g, '').trim();
  const m = /^(?:(\d{4})(\d{2})(\d{2})|(\d{2})(\d{2})|(?:(\d{4})\s*[-./년]\s*)?(\d{1,2})\s*[-./월]\s*(\d{1,2})\s*일?\.?)$/.exec(s);
  if (!m) return '';
  const mo = +(m[2] || m[4] || m[7]), d = +(m[3] || m[5] || m[8]), year = +(m[1] || m[6] || 0), now = today();
  const make = (y) => (mo >= 1 && mo <= 12 && d >= 1 && d <= new Date(Date.UTC(y, mo, 0)).getUTCDate() ? `${y}-${pad(mo)}-${pad(d)}` : '');
  if (year) return make(year);
  const y = +now.slice(0, 4), far = (v) => Math.abs(Date.parse(v) - Date.parse(now));
  return [y, y + 1, y - 1].map(make).filter(Boolean).sort((a, b) => far(a) - far(b))[0] || '';
}

let a = '', b = '', picking = false;   // picking: 첫 날만 누른 상태 (끝 날을 기다림)
let month = '', past = false, done = null;

function draw() {
  const [y, m] = month.split('-').map(Number), now = today();
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate(), first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  let cells = [...'일월화수목금토'].map((w, i) => `<span${i ? '' : ' class="sun"'}>${w}</span>`).join('') + '<span></span>'.repeat(first);
  for (let n = 1; n <= last; n++) {
    const d = `${month}-${pad(n)}`, on = a <= d && d <= b;
    const cls = [(first + n - 1) % 7 === 0 ? 'sun' : '', d === now ? 'today' : '', on ? 'in' : '', d === a ? 'from' : '', d === b ? 'to' : ''].filter(Boolean).join(' ');
    cells += `<button type="button" class="${cls}" data-day="${d}" aria-label="${m}월 ${n}일" aria-pressed="${on}"${!past && d < now ? ' disabled' : ''}>${n}</button>`;
  }
  $('dp-cal').innerHTML = `<div class="cal-top"><button type="button" data-move="-1" aria-label="이전 달">‹ 이전</button><b>${y}년 ${m}월</b><button type="button" data-move="1" aria-label="다음 달">다음 ›</button></div><div class="cal-grid">${cells}</div>`;
}
function say(text, bad) {
  $('dp-say').textContent = text;
  $('dp-say').classList.toggle('bad', !!bad);
}
function show() {
  $('dp-from').value = dayText(a); $('dp-to').value = dayText(b);
  say(picking ? '하루면 확인, 더 길면 끝 날을 누르세요' : a === b ? daysNote(a, b) + '만 보입니다' : `${count(a, b)}일 동안 보입니다`);
  draw();
}
// 쓴 날짜를 읽음. 잘못됐으면 까닭을 알리고 false (쓴 글은 그대로 둠)
function read() {
  const x = readDay($('dp-from').value), z = readDay($('dp-to').value), now = today();
  const bad = !x ? '시작하는 날을 다시 써 주세요. 예: 1.4' : !z ? '끝나는 날을 다시 써 주세요. 예: 1.8'
    : z < x ? '끝나는 날이 시작하는 날보다 빠릅니다' : !past && x < now ? '이미 지난 날입니다' : '';
  if (bad) { say(bad, true); return false; }
  if (x !== a || z !== b) { picking = false; month = (x !== a ? x : z).slice(0, 7); }
  a = x; b = z;
  return true;
}
$('dp-cal').addEventListener('click', (e) => {
  const t = e.target.closest('button');
  if (!t) return;
  if (t.dataset.move) {
    const [y, m] = month.split('-').map(Number);
    month = new Date(Date.UTC(y, m - 1 + +t.dataset.move, 1)).toISOString().slice(0, 7);
    return draw();
  }
  const d = t.dataset.day;
  if (picking && d >= a) { b = d; picking = false; } else { a = b = d; picking = true; }
  show();
});
for (const id of ['dp-from', 'dp-to']) {
  $(id).addEventListener('focus', () => $(id).select());
  $(id).addEventListener('change', () => {
    // 하루짜리에서 시작하는 날을 뒤로 옮기면 끝나는 날도 같이
    const x = id === 'dp-from' && readDay($('dp-from').value);
    if (x && x > b && a === b) $('dp-to').value = $('dp-from').value;
    if (read()) show();
  });
}
$('dp-form').addEventListener('submit', (e) => {
  e.preventDefault();
  if (!read()) return;
  const f = done;
  done = null;
  $('dlg-days').close();
  f?.({ start: a, end: b });
});
$('dp-cancel').addEventListener('click', () => $('dlg-days').close());
$('dlg-days').addEventListener('close', () => { done?.(null); done = null; });   // 취소 · 뒤로 버튼

// 고른 { start, end }, 취소하면 null. past: 지난 날도 고를 수 있게 (이미 올린 것을 고칠 때)
export function pickDays({ start, end, title, past: old }) {
  a = start; b = end; past = !!old; picking = false;
  month = a.slice(0, 7);
  $('dp-title').textContent = title;
  show();
  if (a === b) say('첫 날과 끝 날을 차례로 누르세요');
  $('dlg-days').showModal();
  return new Promise((r) => { done = r; });
}
