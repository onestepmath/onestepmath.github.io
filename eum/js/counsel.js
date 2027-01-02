// 담임 > 상담: 상담 시간 한꺼번에 열기 · 학생 지정 · 취소 · 빈 시간 지우기 (106). 상담 내용은 저장하지 않음
import { api, classCount } from './api.js?v=34';
import { toast } from './nav.js?v=40';
import { weekday } from './schedule.js?v=5';
import { esc } from '../../js/grade.js';

const $ = (id) => document.getElementById(id);
const today = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
const addDays = (d, n) => new Date(Date.parse(d) + n * 86400000).toISOString().slice(0, 10);
const longDay = (d) => `${+d.slice(5, 7)}월 ${+d.slice(8)}일 (${weekday(d)})`;
const md = (d) => `${+d.slice(5, 7)}/${+d.slice(8)}`;
const numOf = (no) => (/^\d{5}$/.test(no) ? Number(no.slice(3)) : no);
const who = (s) => `${numOf(s.no)}번 ${s.name ?? ''}`;

let me = null, ban = 0, data = null, seq = 0, wasOn = false, pick = null, busy = false;
const ahead = (s) => `${s.day} ${s.time}` > data.now;
const mins = (t) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
const active = () => !!me && !$('view-main').classList.contains('hidden') && !$('class-card').classList.contains('hidden') && !$('cns').classList.contains('hidden');

export function initCounsel(staff) {
  if (me?.email !== staff.email) { seq++; ban = 0; data = null; resetForm(); }
  me = staff;
  wasOn = false;
  sync();
}
export function clearCounsel() {
  seq++; me = null; ban = 0; data = null; wasOn = false;
  for (const id of ['cns-ban', 'cns-list', 'cns-sum', 'cns-pick']) $(id).innerHTML = '';
  $('dlg-cns').close();
}
function resetForm() {
  $('cns-from').value = today(); $('cns-to').value = addDays(today(), 13);
  $('cns-from').min = $('cns-to').min = today();
  $('cns-start').value = '16:00'; $('cns-end').value = '17:00'; $('cns-min').value = '20';
  document.querySelectorAll('#cns-dows input').forEach((c) => { c.checked = +c.value >= 1 && +c.value <= 5; });
  $('cns-box').open = false;
  preview();
}
// 새로 들어오면 읽음
function sync() {
  const on = active();
  if (on && !wasOn) load();
  wasOn = on;
}
const watch = new MutationObserver(sync);
for (const id of ['view-main', 'class-card', 'cns']) watch.observe($(id), { attributes: true, attributeFilter: ['class'] });

async function load() {
  if (!me) return;
  const g = ++seq;
  const bans = me.role === '담임' ? [me.ban] : Array.from({ length: classCount }, (_, i) => i + 1);
  if (!bans.includes(ban)) ban = bans.includes(me.ban) ? me.ban : bans[0];
  $('cns-ban').innerHTML = bans.map((b) => `<option value="${b}"${b === ban ? ' selected' : ''}>${b}반</option>`).join('');
  $('cns-ban').disabled = bans.length < 2;
  if (data?.ban !== ban) { data = null; $('cns-list').innerHTML = ''; }
  $('cns-sum').textContent = '불러오는 중…';
  try {
    const got = await api.counselList(ban);
    if (g !== seq) return;
    data = { ...got, ban };
    draw();
  } catch (e) {
    if (g !== seq) return;
    $('cns-sum').textContent = '불러오지 못했어요.';
    toast(e.message);
  }
}

function draw() {
  const slots = data.slots;
  const booked = slots.filter((s) => s.no && ahead(s)).length, free = slots.filter((s) => !s.no && ahead(s)).length;
  $('cns-sum').textContent = slots.length ? `예약 ${booked} · 빈 시간 ${free}` : '';
  const days = [...new Set(slots.map((s) => s.day))];
  $('cns-list').innerHTML = days.length ? days.map((d) => {
    const mine = slots.filter((s) => s.day === d);
    const empty = mine.some((s) => !s.no);
    return `<section class="card cns-day"><div class="cns-dh"><h2>${longDay(d)}${d === today() ? ' <small>오늘</small>' : ''}</h2>${empty ? `<button type="button" class="link" data-clear="${d}">빈 시간 지우기</button>` : ''}</div><ul>${mine.map((s) => {
      const past = !ahead(s);
      const name = s.no ? `<b>${esc(who(s))}</b>${s.by_teacher ? '<em>지정</em>' : ''}` : `<span>${past ? '지난 시간' : '빈 시간'}</span>`;
      const btns = s.no ? (past ? '' : `<button type="button" data-release="${s.id}">취소</button>`)
        : `${past ? '' : `<button type="button" class="primary" data-assign="${s.id}">지정</button>`}<button type="button" data-remove="${s.id}">삭제</button>`;
      return `<li class="${s.no ? 'got' : 'free'}${past ? ' past' : ''}"><time>${s.time}</time><div>${name}</div>${btns}</li>`;
    }).join('')}</ul></section>`;
  }).join('') : '<p class="muted cns-none">열어 둔 상담 시간이 없어요. [상담 시간 열기]를 눌러 주세요.</p>';
}

// 바꾸고 나서 다시 읽음. 겹쳐 누르기는 막음
async function run(work, done) {
  if (busy) return;
  busy = true;
  try {
    const got = await work();
    toast(typeof done === 'function' ? done(got) : done);
  } catch (e) { toast(e.message); }
  busy = false;
  await load();
}

$('cns-list').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || !data) return;
  const { clear, assign, release, remove } = b.dataset;
  if (clear) {
    if (!confirm(`${longDay(clear)}의 빈 시간을 모두 지울까요?`)) return;
    return run(() => api.counselClear(ban, clear, clear), (n) => `빈 시간 ${n}개를 지웠어요.`);
  }
  const s = data.slots.find((x) => String(x.id) === (assign || release || remove));
  if (!s) return;
  if (assign) return openPick(s);
  if (release) {
    if (!confirm(`${md(s.day)} ${s.time} ${who(s)} 학생의 상담 예약을 취소할까요?`)) return;
    return run(() => api.counselRelease(s.id, s.no), '예약을 취소했어요.');
  }
  if (!confirm(`${md(s.day)} ${s.time} 빈 시간을 지울까요?`)) return;
  run(() => api.counselRemove(s.id), '지웠어요.');
});

// ── 학생 지정 창 ──
const nextOf = (no) => data.slots.find((s) => s.no === no && ahead(s));
function openPick(slot) {
  pick = slot;
  $('cns-dt').textContent = `${longDay(slot.day)} ${slot.time}`;
  $('cns-pick').innerHTML = data.students.map((r) => {
    const has = nextOf(r.no);
    return `<button type="button" data-no="${esc(r.no)}"${has ? ' class="has"' : ''}><b>${esc(numOf(r.no))}</b><span>${esc(r.name)}</span>${has ? `<i>${md(has.day)} ${has.time}</i>` : ''}</button>`;
  }).join('') || '<p class="muted">명단이 없어요. 담임 > 학생에서 명단을 넣어 주세요.</p>';
  $('dlg-cns').showModal();
}
$('cns-pick').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-no]');
  if (!b || !pick) return;
  const r = data.students.find((x) => x.no === b.dataset.no), has = nextOf(r.no), id = pick.id;
  if (has && !confirm(`${numOf(r.no)}번 ${r.name} 학생은 ${md(has.day)} ${has.time}에 예약이 있어요. 이 시간으로 옮길까요?`)) return;
  $('dlg-cns').close();
  run(() => api.counselAssign(id, r.no, !!has), `${numOf(r.no)}번 ${r.name} 학생을 지정했어요.`);
});
$('cns-close').addEventListener('click', () => $('dlg-cns').close());

// ── 한꺼번에 열기 ──
function form() {
  return {
    from: $('cns-from').value, to: $('cns-to').value, start: $('cns-start').value.slice(0, 5), end: $('cns-end').value.slice(0, 5), minutes: +$('cns-min').value,
    dows: [...document.querySelectorAll('#cns-dows input:checked')].map((c) => +c.value),
  };
}
function preview() {
  const f = form();
  let days = 0;
  if (f.from && f.to) for (let d = f.from, i = 0; d <= f.to && i < 100; d = addDays(d, 1), i++) if (f.dows.includes(new Date(d).getUTCDay())) days++;
  const each = f.start && f.end ? Math.max(0, Math.floor((mins(f.end) - mins(f.start)) / f.minutes)) : 0;
  $('cns-pre').textContent = days && each ? `${days}일 × 하루 ${each}명 = ${days * each}칸 (이미 있는 시간은 건너뜀)` : '날짜 · 요일 · 시각을 확인해 주세요.';
}
$('cns-box').addEventListener('input', preview);
$('cns-make').addEventListener('click', () => {
  const f = form(), b = ban;
  run(() => api.counselOpen(b, f), (n) => { if (n) $('cns-box').open = false; return n ? `상담 시간 ${n}칸을 열었어요.` : '새로 열린 시간이 없어요.'; });
});
$('cns-wipe').addEventListener('click', () => {
  const f = form(), b = ban;
  if (!f.from || !f.to) return toast('시작일과 끝나는 날을 골라 주세요.');
  if (!confirm(`${b}반 ${md(f.from)}~${md(f.to)}의 남은 빈 시간을 모두 지울까요? 예약된 시간은 남아요.`)) return;
  run(() => api.counselClear(b, f.from, f.to), (n) => `빈 시간 ${n}개를 지웠어요.`);
});

$('cns-ban').addEventListener('change', () => { ban = +$('cns-ban').value; load(); });
$('cns-reload').addEventListener('click', () => load());
document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'hidden' && active() && !$('dlg-cns').open) load(); });
