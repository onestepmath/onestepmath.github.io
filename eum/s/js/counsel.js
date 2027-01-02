// 학생 화면 > 상담: 우리 반의 빈 시간을 보고 신청 · 옮기기 · 취소 (106). 다른 학생 이름은 받지도 않음
import { api } from '../../js/api.js?v=34';
import { weekday } from '../../js/schedule.js?v=5';
import { esc } from '../../../js/grade.js';

const $ = (id) => document.getElementById(id);
const longDay = (d) => `${+d.slice(5, 7)}월 ${+d.slice(8)}일 (${weekday(d)})`;
let getWho = () => null, expired = () => {}, data = null, seq = 0, busy = false;

export function initCounselView(who, onExpired) { getWho = who; expired = onExpired; }
export function clearCounsel() { seq++; data = null; $('cn-mine').innerHTML = $('cn-list').innerHTML = $('cn-msg').textContent = ''; }

export async function loadCounsel(keepMsg = false) {
  const who = getWho();
  if (!who) return false;
  const s = ++seq;
  if (!keepMsg) $('cn-msg').textContent = '';
  if (!data) $('cn-list').innerHTML = '<p class="muted">불러오는 중…</p>';
  try {
    const got = await api.studentCounsel(who.no, who.name, who.pin);
    if (s !== seq) return false;
    data = got;
    draw();
    return true;
  } catch (x) {
    if (s !== seq) return false;
    if (x.server) { expired(); return false; }
    $('cn-msg').textContent = '불러오지 못했어요. 인터넷을 확인하고 새로고침해 주세요.';
    if (!data) $('cn-list').innerHTML = '';
    return false;
  }
}

function draw() {
  const { slots, mine } = data, fixed = !!mine?.by_teacher;
  $('cn-mine').innerHTML = mine ? `<section class="card cn-mine"><h2>내 상담</h2><p class="cn-when">${longDay(mine.day)} ${mine.time}<small>${mine.minutes}분</small></p>
    ${fixed ? '<p class="muted small">선생님이 정한 시간이에요. 바꾸려면 담임 선생님께 말씀해 주세요.</p>'
    : '<p class="muted small">바꾸려면 아래에서 다른 시간을 눌러 주세요.</p><button type="button" class="wide" id="cn-cancel">예약 취소</button>'}</section>` : '';
  if (fixed) { $('cn-list').innerHTML = ''; return; }
  const days = [...new Set(slots.map((x) => x.day))];
  $('cn-list').innerHTML = days.length ? `<section class="card"><h2>${mine ? '다른 시간' : '신청할 수 있는 시간'}</h2>${days.map((d) => `<h3>${longDay(d)}</h3><div class="cn-times">${slots.filter((x) => x.day === d).map((x) => `<button type="button" data-slot="${x.id}">${x.time}</button>`).join('')}</div>`).join('')}</section>`
    : '<section class="card"><p class="muted">지금 신청할 수 있는 시간이 없어요.</p></section>';
}

async function act(work, done) {
  const who = getWho();
  if (!who || busy) return;
  busy = true;
  try {
    const res = await work(who);
    if (getWho() === who) $('cn-msg').textContent = res.ok ? done : res.message;
  } catch (x) {
    if (x.server) { busy = false; return expired(); }
    $('cn-msg').textContent = '저장하지 못했어요. 인터넷을 확인하고 다시 해 주세요.';
  }
  busy = false;
  await loadCounsel(true);
  window.scrollTo(0, 0);
}

$('view-counsel').addEventListener('click', (e) => {
  if (e.target.closest('#cn-reload')) return loadCounsel();
  if (e.target.closest('#cn-cancel')) {
    const m = data?.mine;
    if (!m || !confirm(`${longDay(m.day)} ${m.time} 상담 예약을 취소할까요?`)) return;
    return act((w) => api.studentCounselCancel(w.no, w.name, w.pin), '예약을 취소했어요.');
  }
  const b = e.target.closest('button[data-slot]');
  const x = b && data?.slots.find((v) => String(v.id) === b.dataset.slot);
  if (!x) return;
  const move = !!data.mine;
  if (!confirm(`${longDay(x.day)} ${x.time}${move ? '(으)로 상담 시간을 옮길까요?' : '에 상담을 신청할까요?'}`)) return;
  act((w) => api.studentCounselBook(w.no, w.name, w.pin, x.id), move ? '시간을 옮겼어요.' : '신청했어요.');
});
