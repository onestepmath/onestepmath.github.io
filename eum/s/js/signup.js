// 이음 학생 화면 '신청 · 제출'. 원본 학년부앱 Student.html 과 같은 흐름. 학번 · 이름 · 반은 서버가 명단에서 찾습니다.
import { api, noticeImage } from '../../js/api.js?v=27';
import { esc } from '../../../js/grade.js';
import { sortAdmissions, parseFormLink } from '../../js/schedule.js?v=5';

const $ = (id) => document.getElementById(id);
let who = () => null, relogin = () => {}, onCount = () => {};
let seq = 0;   // 로그아웃 뒤 늦게 온 답은 버림
let items = [];
const pic = (v) => (noticeImage(v) ? `<button type="button" class="nt-pic" data-photo aria-label="사진 크게 보기"><img src="${esc(noticeImage(v))}" alt="안내 사진" loading="lazy" onerror="this.parentNode.remove()"></button>` : '');

export function initSignupView(getWho, onExpired, count) {
  who = getWho; relogin = onExpired; onCount = count;
  tab('app');
}
function tab(name) {
  $('rc-area').classList.toggle('hidden', name !== 'app');
  $('fm-area').classList.toggle('hidden', name !== 'form');
  document.querySelectorAll('#su-seg button').forEach((b) => { const on = b.dataset.sub === name; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
}
function say(el, text, error) {
  el.textContent = text;
  el.classList.toggle('err', !!error);
}
export function clearSignups() {
  seq++; items = [];
  for (const id of ['rc-list', 'fm-list', 'fm-past-list']) $(id).innerHTML = '';
  say($('su-msg'), '');
  $('fm-past-box').classList.add('hidden'); $('fm-past-box').open = false;
  tab('app');
}

const tags = (x, closed) => `<div class="tags"><span class="tag">${x.ban ? x.ban + '반' : '전체'}</span>${closed ? '<span class="tag">마감</span>'
  : x.date ? `<span class="tag dday">${x.dday ? 'D-' + x.dday : 'D-DAY'}</span>` : ''}${x.date ? `<span>${esc(x.date)}까지</span>` : ''}</div>
  <h3 class="adm-title">${esc(x.title)}</h3>${x.text ? `<p class="adm-text">${esc(x.text)}</p>` : ''}`;

function card(x, i, draft) {
  const mine = x.mine ? `<div class="rc-mine">신청함: ${esc(x.mine.choice)}${x.mine.answer ? `<span>${esc(x.question || '답')}: ${esc(x.mine.answer)}</span>` : ''}</div>` : '';
  if (!x.open) return `<article class="card rc-card" data-id="${esc(x.id)}">${tags(x, true)}${pic(x.image)}${mine}<p class="rc-msg"></p></article>`;
  const picks = x.options.map((o) => {
    const own = x.mine?.choice === o.name, full = o.left === 0 && !own;
    const checked = !full && (draft?.choice ? draft.choice === o.name : own);
    return `<label class="rc-pick${full ? ' full' : ''}"><input type="radio" name="rc${i}" value="${esc(o.name)}"${full ? ' disabled' : ''}${checked ? ' checked' : ''}>
      <span>${esc(o.name)}</span><small>${!o.cap ? '' : o.left ? `남은 자리 ${o.left}/${o.cap}` : '정원 참'}</small></label>`;
  }).join('');
  const answer = draft?.answer || x.mine?.answer || '';
  return `<article class="card rc-card" data-id="${esc(x.id)}">${tags(x, false)}${pic(x.image)}${mine}
    <form novalidate>${picks}${x.question ? `<label class="field"><span>${esc(x.question)}</span><input type="text" maxlength="100" autocomplete="off" value="${esc(answer)}"></label>` : ''}
      <button type="submit" class="primary wide">${x.mine ? '신청 바꾸기' : '신청하기'}</button></form>
    ${x.mine ? '<button type="button" class="wide danger" data-cancel>신청 취소</button>' : ''}<p class="rc-msg" role="status"></p></article>`;
}
const formItem = (x) => `<article class="adm${x.past ? ' su-past' : ''}">${tags(x, x.past)}${pic(x.image)}
  ${parseFormLink(x.link) ? `<a class="btn primary sub-go" href="${esc(x.link)}" target="_blank" rel="noopener noreferrer">작성하기</a>` : ''}</article>`;

// flash: { id, text, error } 방금 한 일의 결과를 그 모집 칸에 적습니다.
export async function loadSignups(flash) {
  const me = who();
  if (!me) return;
  const s = ++seq;
  $('su-reload').disabled = true; $('su-reload').textContent = '불러오는 중';
  try {
    const res = await api.studentForms(me.no, me.name, me.pin);
    if (s !== seq) return;
    // 다시 그려도 고르던 것과 적던 답은 남깁니다.
    const drafts = {};
    $('rc-list').querySelectorAll('[data-id]').forEach((el) => {
      drafts[el.dataset.id] = { choice: el.querySelector('input[type="radio"]:checked')?.value, answer: el.querySelector('input[type="text"]')?.value };
    });
    items = sortAdmissions(res.recruits, res.today);
    onCount(items.filter((x) => x.open && !x.mine).length);
    $('rc-list').innerHTML = items.length ? items.map((x, i) => card(x, i, drafts[x.id])).join('')
      : '<section class="card"><p class="muted">지금 신청할 것이 없습니다.</p></section>';
    const forms = sortAdmissions(res.forms, res.today), now = forms.filter((x) => !x.past), past = forms.filter((x) => x.past);
    $('fm-list').innerHTML = now.length ? now.map(formItem).join('') : '<p class="muted">지금 신청하거나 제출할 것이 없습니다.</p>';
    $('fm-past-list').innerHTML = past.map(formItem).join('');
    $('fm-past-summary').textContent = `마감 지난 것 ${past.length}건`;
    $('fm-past-box').classList.toggle('hidden', !past.length);
    say($('su-msg'), '');
    if (flash) {
      const el = [...$('rc-list').querySelectorAll('[data-id]')].find((v) => v.dataset.id === flash.id);
      // 마감 등으로 그 모집 칸이 사라졌으면 위에 알립니다.
      say(el ? el.querySelector('.rc-msg') : $('su-msg'), flash.text, flash.error);
    }
  } catch (x) {
    if (s !== seq) return;
    if (x.server) return relogin();
    say($('su-msg'), '불러오지 못했어요. 인터넷을 확인하고 새로고침해 주세요.', true);
  }
  $('su-reload').disabled = false; $('su-reload').textContent = '새로고침';
}

// 신청 · 취소. 끝나면 남은 자리를 다시 읽습니다.
async function act(el, btn, busy, okText, call) {
  const me = who(), s = seq, msg = el.querySelector('.rc-msg'), label = btn.textContent;
  if (!me) return;
  const buttons = el.querySelectorAll('button');
  buttons.forEach((b) => { b.disabled = true; });
  btn.textContent = busy;
  say(msg, '');
  const restore = () => { buttons.forEach((b) => { b.disabled = false; }); btn.textContent = label; };
  try {
    const res = await call(me);
    if (s !== seq) return;
    if (res.ok) return loadSignups({ id: el.dataset.id, text: okText });
    if (res.full || res.closed) return loadSignups({ id: el.dataset.id, text: res.message, error: true });
    restore();
    say(msg, res.message || '처리하지 못했습니다.', true);
  } catch (x) {
    if (s !== seq) return;
    if (x.server) return relogin();
    restore();
    say(msg, '연결하지 못했어요. 잠시 후 다시 눌러 주세요.', true);
  }
}
$('rc-list').addEventListener('submit', (e) => {
  e.preventDefault();
  const el = e.target.closest('[data-id]'), x = items.find((v) => v.id === el.dataset.id);
  if (!x) return;
  const choice = el.querySelector('input[type="radio"]:checked')?.value;
  const input = el.querySelector('input[type="text"]'), answer = input ? input.value.trim() : '';
  if (!choice) return say(el.querySelector('.rc-msg'), '항목을 골라 주세요.', true);
  if (input && !answer) return say(el.querySelector('.rc-msg'), '질문에 답해 주세요.', true);
  act(el, e.target.querySelector('[type="submit"]'), '보내는 중...', x.mine ? '바꿨습니다.' : '신청했습니다.',
    (me) => api.studentApply(me.no, me.name, me.pin, x.id, choice, answer));
});
$('rc-list').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-cancel]');
  if (!b) return;
  if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = '한 번 더 누르면 취소됩니다'; return; }
  const el = b.closest('[data-id]');
  act(el, b, '취소하는 중...', '신청을 취소했습니다.', (me) => api.studentCancel(me.no, me.name, me.pin, el.dataset.id));
});
$('su-seg').addEventListener('click', (e) => { const b = e.target.closest('button[data-sub]'); if (b) tab(b.dataset.sub); });
$('su-reload').addEventListener('click', () => loadSignups());
