// 학생 화면 > 신청 · 제출 맨 위 '동아리 희망 조사' 카드 (108) + 처음 화면 '오늘 알림' 한 줄. 다른 학생 정보는 받지도 않음
import { api } from '../../js/api.js?v=34';
import { weekday } from '../../js/schedule.js?v=5';
import { esc } from '../../../js/grade.js';

const $ = (id) => document.getElementById(id);
const md = (d) => `${+d.slice(5, 7)}/${+d.slice(8)}`;
let getWho = () => null, expired = () => {}, onTodo = () => {};
let data = null, seq = 0, busy = false, editing = false, sel = [], wish = '';

export function initClubView(who, onExpired, todo) { getWho = who; expired = onExpired; onTodo = todo; }
export function clearClubView() {
  seq++; data = null; editing = false; sel = []; wish = '';
  $('cb-card').innerHTML = $('cb-note').innerHTML = '';
  onTodo(0);
}

export async function loadClub(msg = '') {
  const who = getWho();
  if (!who) return;
  const s = ++seq;
  try {
    const got = await api.studentClub(who.no, who.name, who.pin);
    if (s !== seq) return;
    // 조사가 바뀌었으면 고르던 것을 버림
    if (got.survey?.id !== data?.survey?.id) { editing = false; sel = []; wish = ''; }
    data = got;
    draw(msg);
  } catch (x) {
    if (s !== seq) return;
    if (x.server) return expired();
    const m = $('cb-msg');
    if (m) m.textContent = '불러오지 못했어요. 인터넷을 확인하고 새로고침해 주세요.';
  }
}

const mineList = (m) => `<ul class="cb-mine">${m.picks.map((f, i) => `<li><b>${i + 1}지망</b><span>${esc(f)}</span></li>`).join('')}${m.wish ? `<li><b>활동</b><span>${esc(m.wish)}</span></li>` : ''}</ul>`;

function draw(msg = '') {
  const v = data?.survey, mine = data?.mine;
  const todo = !!v?.open && !mine;
  onTodo(todo ? 1 : 0);
  const line = todo ? `동아리 희망 조사 · ${md(v.due)}까지` : v?.state === 'done' ? `동아리 배정이 나왔어요${data.club ? ` · ${data.club.name}` : ''}` : '';
  $('cb-note').innerHTML = line ? `<button type="button" class="cb-line-note" data-view="signup"><div class="nt"><span class="nt-tag own">동아리</span><div class="nt-tx"><b>${esc(line)}</b></div></div></button>` : '';
  if (!v) { $('cb-card').innerHTML = ''; return; }
  const say = `<p id="cb-msg" class="rc-msg" role="status">${esc(msg)}</p>`;
  if (v.state === 'done') {
    const c = data.club;
    $('cb-card').innerHTML = `<section class="card"><h2>내 동아리</h2>${c ? `<p class="cb-club">${esc(c.name)}</p>
      <p class="muted small">${esc([c.field, c.teacher && `담당 ${c.teacher}`, c.place && `장소 ${c.place}`].filter(Boolean).join(' · '))}</p>`
      : '<p>아직 배정되지 않았어요. 담임 선생님께 여쭤보세요.</p>'}${say}</section>`;
    return;
  }
  const top = `<h2>${esc(v.title)}</h2>`;
  if (!v.open) {
    $('cb-card').innerHTML = `<section class="card">${top}<p>배정을 기다리는 중이에요.</p>${mine ? mineList(mine) : '<p class="muted small">희망을 내지 않았어요. 담임 선생님께 말씀해 주세요.</p>'}${say}</section>`;
    return;
  }
  const due = `<p class="muted small">${md(v.due)}(${weekday(v.due)}) 밤 12시까지</p>`;
  if (mine && !editing) {
    $('cb-card').innerHTML = `<section class="card">${top}${due}<p>냈어요. 마감까지 고칠 수 있어요.</p>${mineList(mine)}<button type="button" class="wide" data-club="edit">고치기</button>${say}</section>`;
    return;
  }
  sel = sel.filter((f) => v.fields.includes(f)).slice(0, v.picks);
  $('cb-card').innerHTML = `<section class="card">${top}${due}<p class="small">${v.picks > 1 ? `희망 분야를 1지망부터 차례로 ${v.picks}개 눌러 주세요. 다시 누르면 빠져요.` : '희망 분야를 하나 눌러 주세요.'}</p>
    <div class="cb-fields">${v.fields.map((f) => { const i = sel.indexOf(f); return `<button type="button" data-field="${esc(f)}" class="${i >= 0 ? 'on' : ''}" aria-pressed="${i >= 0}"><i>${i >= 0 ? i + 1 : ''}</i><span>${esc(f)}</span></button>`; }).join('')}</div>
    <label class="field"><span>하고 싶은 활동 (안 써도 돼요)</span><input type="text" id="cb-wish" maxlength="100" autocomplete="off" value="${esc(wish)}"></label>
    <button type="button" class="primary wide" data-club="send">내기</button>${mine ? '<button type="button" class="wide" data-club="cancel">그만두기</button>' : ''}${say}</section>`;
}

async function send() {
  const who = getWho(), v = data.survey;
  if (!who || busy) return;
  if (sel.length !== v.picks) { $('cb-msg').textContent = `${v.picks}지망까지 모두 골라 주세요.`; return; }
  busy = true;
  const picks = [...sel], text = wish.trim();
  let msg = '';
  try {
    const res = await api.studentClubPick(who.no, who.name, who.pin, v.id, picks, text);
    if (res.ok) { msg = '냈어요.'; editing = false; } else msg = res.message;
  } catch (x) {
    busy = false;
    if (x.server) return expired();
    const m = $('cb-msg');
    if (m) m.textContent = '저장하지 못했어요. 인터넷을 확인하고 다시 해 주세요.';
    return;
  }
  busy = false;
  if (getWho() === who) await loadClub(msg);
}

$('cb-card').addEventListener('input', (e) => { if (e.target.id === 'cb-wish') wish = e.target.value; });
$('cb-card').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || !data?.survey) return;
  const f = b.dataset.field;
  if (f !== undefined) {
    const i = sel.indexOf(f);
    if (i >= 0) sel.splice(i, 1);
    else if (data.survey.picks === 1) sel = [f];
    else if (sel.length < data.survey.picks) sel.push(f);
    else { $('cb-msg').textContent = `${data.survey.picks}개까지예요. 누른 것을 다시 누르면 빠져요.`; return; }
    draw();
    [...$('cb-card').querySelectorAll('[data-field]')].find((x) => x.dataset.field === f)?.focus({ preventScroll: true });
    return;
  }
  if (b.dataset.club === 'edit') { editing = true; sel = [...data.mine.picks]; wish = data.mine.wish; return draw(); }
  if (b.dataset.club === 'cancel') { editing = false; return draw(); }
  if (b.dataset.club === 'send') send();
});
$('su-reload').addEventListener('click', () => loadClub());
