// 이음 학생 화면: 로그인 · 처음 가입(반 코드) · 동의. 저장 키는 수학 한 걸음(js/student.js)과 같게 → 한 번 로그인하면 이어짐
import { api, isDemo, STU_CONSENT_VER } from '../../js/api.js?v=6';
import { easyPinReason, esc } from '../../../js/grade.js';
import { setupBack } from '../../../js/back.js?v=5';
import { initSignupView, loadSignups, clearSignups } from './signup.js?v=2';
import { drawCalendar, sortAdmissions, admissionHtml, dayCount, shortDay, SITES } from '../../js/schedule.js?v=2';

const $ = (id) => document.getElementById(id);
const STUDENT_KEY = isDemo ? 'math-quiz-student-demo' : 'math-quiz-student';
const PIN_KEY = isDemo ? 'math-quiz-pin-demo' : 'math-quiz-pin';
const PIN_KEEP_KEY = PIN_KEY + '-keep';
const PIN_KEEP_DAYS = 30;
const NO_CONSENT = '동의하지 않으면 이음을 쓸 수 없어요. 담임 선생님께 말씀해 주세요.';
let pendingNew = false;
let who = null;   // 로그인한 학생 { no, name, pin } (일정 · 입시를 다시 읽을 때)
let cal = { month: '', day: '', events: [], today: '' };
let seq = 0;      // 로그아웃 뒤 늦게 온 답은 버림

function keptPin() {
  try { const d = JSON.parse(localStorage.getItem(PIN_KEEP_KEY)); if (d?.pin && d.until > Date.now()) return d.pin; } catch { /* 무시 */ }
  return null;
}
function forgetPin() { sessionStorage.removeItem(PIN_KEY); localStorage.removeItem(PIN_KEEP_KEY); }
function remember(no, name, pin, keep) {
  localStorage.setItem(STUDENT_KEY, JSON.stringify({ no, name }));
  sessionStorage.setItem(PIN_KEY, pin);
  if (keep) localStorage.setItem(PIN_KEEP_KEY, JSON.stringify({ pin, until: Date.now() + PIN_KEEP_DAYS * 864e5 }));
  else localStorage.removeItem(PIN_KEEP_KEY);
}
function show(view) {
  $('loading').classList.add('hidden');
  $('btn-logout').classList.toggle('hidden', view === 'login');
  for (const v of ['login', 'home', 'schedule', 'admission', 'signup']) $('view-' + v).classList.toggle('hidden', v !== view);
  window.scrollTo(0, 0);
}
function resetNew() {
  pendingNew = false;
  $('new-box').classList.add('hidden');
  $('btn-login').textContent = '로그인';
  $('in-pin2').value = ''; $('in-code').value = '';
  needNew(false);
}
// 처음 가입 칸은 보일 때만 필수 (다 차야 버튼이 진해짐)
function needNew(on) { for (const id of ['in-pin2', 'in-code']) $(id).required = on; }
function toLogin(msg = '') {
  clearData();
  resetNew();
  $('in-pin').value = '';
  $('form-login').dispatchEvent(new Event('eum-hide-pw'));
  $('login-error').textContent = msg;
  show('login');
}
function askConsent() {
  return new Promise((resolve) => {
    const d = $('dlg-consent');
    $('cs-chk').checked = false; $('cs-ok').disabled = true;
    const fin = (v) => { d.oncancel = null; d.close(); resolve(v); };
    d.oncancel = (e) => { e.preventDefault(); fin(false); };
    $('cs-ok').onclick = () => fin(true);
    $('cs-no').onclick = () => fin(false);
    d.showModal();
    d.querySelector('.consent-text').scrollTop = 0;
  });
}
$('cs-chk').addEventListener('change', () => { $('cs-ok').disabled = !$('cs-chk').checked; });

// 오늘 공지 · 종례 (칠판과 같은 자료). "짧은 제목 | 내용"은 두 줄로
function noticeItem(n, tag) {
  const s = String(n.t), cut = s.search(/[|｜]/);
  const head = cut < 0 ? '' : s.slice(0, cut).trim(), rest = cut < 0 ? s : s.slice(cut + 1).trim();
  return `<div class="item">${tag ? `<span class="pill">${esc(tag)}</span> ` : ''}${head ? `<b>${esc(head)}</b>${rest ? '<br>' : ''}` : ''}${esc(rest)}</div>`;
}
async function loadNotices(ban) {
  const fill = (id, list, empty, tag) => { $(id).innerHTML = list.length ? list.map((n) => noticeItem(n, tag(n))).join('') : `<p class="muted">${esc(empty)}</p>`; };
  $('own-heading').textContent = `${ban}반 공지`;
  try {
    const res = await api.board(ban, null);
    if (!res.ok) throw new Error();
    fill('own-list', res.notice.filter((n) => n.c), '오늘은 반 공지가 없습니다.', () => '');
    fill('common-list', res.notice.filter((n) => !n.c), '오늘은 전체 공지가 없습니다.', () => '');
    fill('closing-list', res.closing, '', (n) => (n.c ? ban + '반' : ''));
    $('closing-card').classList.toggle('hidden', !res.closing.length);
  } catch {
    fill('own-list', [], '공지를 불러오지 못했어요.', () => '');
    fill('common-list', [], '공지를 불러오지 못했어요.', () => '');
    $('closing-card').classList.add('hidden');
  }
}

// ── 일정 · 입시 안내 ──
function clearData() {
  seq++; who = null;
  clearSignups();
  cal = { month: '', day: '', events: [], today: '' };
  for (const id of ['next-list', 'dd-row', 'ev-cal', 'adm-list', 'past-list']) $(id).innerHTML = '';
  $('past-box').classList.add('hidden'); $('past-box').open = false;
}
async function loadSchedule() {
  if (!who) return false;
  const s = ++seq;
  const empty = (id, text) => { $(id).innerHTML = `<p class="muted">${esc(text)}</p>`; };
  try {
    const res = await api.studentSchedule(who.no, who.name, who.pin);
    if (s !== seq) return false;
    cal.events = res.events; cal.today = res.today; cal.month ||= res.today.slice(0, 7);
    const next = res.events.filter((x) => x.end >= res.today);
    $('next-list').innerHTML = next.length ? next.slice(0, 3).map((x) => {
      const [, m, d] = x.date.split('-').map(Number);
      return `<div class="item"><b>${m}월 ${d}일</b> ${esc(x.text)}${x.end > x.date ? ` (${shortDay(x.end)}까지)` : ''}</div>`;
    }).join('') : '<p class="muted">다가오는 일정이 없습니다.</p>';
    $('dd-row').innerHTML = next.slice(0, 3).map((x) => {
      const n = dayCount(res.today, x.date);
      return `<div class="dd${n <= 7 ? ' soon' : ''}"><b>${n > 0 ? 'D-' + n : n === 0 ? 'D-DAY' : '진행 중'}</b><span>${esc(x.text)}</span></div>`;
    }).join('');
    drawCalendar($('ev-cal'), cal);
    const all = sortAdmissions(res.admissions, res.today);
    const item = (x) => `<article class="adm">${admissionHtml(x)}</article>`;
    const now = all.filter((x) => !x.past), past = all.filter((x) => x.past);
    $('adm-list').innerHTML = now.length ? now.map(item).join('') : '<p class="muted">새 입시 안내가 없습니다.</p>';
    $('past-list').innerHTML = past.map(item).join('');
    $('past-summary').textContent = `지난 일정 ${past.length}건`;
    $('past-box').classList.toggle('hidden', !past.length);
    return true;
  } catch (x) {
    if (s !== seq) return false;
    if (x.server) { forgetPin(); toLogin('다시 로그인해 주세요.'); return false; }
    empty('next-list', '일정을 불러오지 못했어요.');
    if (!cal.today) { empty('ev-cal', '일정을 불러오지 못했어요.'); empty('adm-list', '입시 안내를 불러오지 못했어요.'); }
    return false;
  }
}
document.addEventListener('click', async (e) => {
  const v = e.target.closest('button[data-view]'), r = e.target.closest('button[data-reload]');
  if (v) { show(v.dataset.view); if (v.dataset.view === 'signup') loadSignups(); else if (v.dataset.view !== 'home') loadSchedule(); }
  if (r) { r.disabled = true; r.textContent = '불러오는 중'; await loadSchedule(); r.disabled = false; r.textContent = '새로고침'; }
});
$('sites').innerHTML = SITES;
initSignupView(() => who, () => { forgetPin(); toLogin('다시 로그인해 주세요.'); });

// 확인 → (이음 동의를 아직 안 했으면 물어봄) → 첫 화면
async function enter(no, name, pin) {
  const me = await api.studentHome(no, name, pin);
  if (me.consent_ver < STU_CONSENT_VER) {
    if (!(await askConsent())) { forgetPin(); toLogin(NO_CONSENT); return false; }
    await api.studentConsent(no, name, pin, STU_CONSENT_VER);
  }
  $('me-name').textContent = `${me.name} 학생`;
  $('me-ban').textContent = `${me.ban}반`;
  clearData();
  who = { no, name, pin };
  show('home');
  loadNotices(me.ban);
  loadSchedule();
  return true;
}

$('form-login').addEventListener('submit', async (e) => {
  e.preventDefault();
  const err = $('login-error');
  err.textContent = '';
  const no = $('in-no').value.trim(), name = $('in-name').value.trim(), pin = $('in-pin').value.trim();
  if (!/^\d{3,10}$/.test(no) || !name) { err.textContent = '학번과 이름을 넣어 주세요.'; return; }
  if (!/^\d{4}$/.test(pin)) { err.textContent = '비밀번호는 숫자 4자리예요.'; return; }
  const keep = $('in-remember').checked;
  $('btn-login').disabled = true;
  try {
    if (!pendingNew) {
      const res = await api.studentLogin(no, name, pin);
      if (res.status === 'new') {
        const why = easyPinReason(pin, no);
        if (why) { err.textContent = `처음이라 비밀번호를 정해야 해요. ${why}`; $('in-pin').value = ''; $('in-pin').focus(); return; }
        pendingNew = true;
        $('new-box').classList.remove('hidden');
        needNew(true);
        $('btn-login').textContent = '비밀번호 정하고 시작하기';
        $('in-pin2').focus();
        return;
      }
    } else {
      const code = $('in-code').value.replace(/\s/g, '').toUpperCase();
      if ($('in-pin2').value.trim() !== pin) { err.textContent = '두 비밀번호가 달라요. 다시 넣어 주세요.'; return; }
      if (!code) { err.textContent = '반 코드를 넣어 주세요.'; return; }
      const why = easyPinReason(pin, no);
      if (why) { err.textContent = why; return; }
      if (!(await askConsent())) { err.textContent = NO_CONSENT; return; }
      await api.studentSignup(no, name, code, pin, STU_CONSENT_VER);
    }
    remember(no, name, pin, keep);
    if (await enter(no, name, pin)) { $('in-pin').value = ''; resetNew(); }
  } catch (x) {
    err.textContent = x.message;
  } finally {
    $('btn-login').disabled = false;
  }
});
// 학번 · 이름을 바꾸면 '처음' 단계를 취소
for (const id of ['in-no', 'in-name']) $(id).addEventListener('input', () => { if (pendingNew) resetNew(); });

$('btn-logout').addEventListener('click', () => {
  forgetPin();
  localStorage.removeItem(STUDENT_KEY);
  $('in-no').value = ''; $('in-name').value = ''; $('in-remember').checked = false;
  toLogin();
});

// 왼쪽 위 이름 = 처음 화면. 휴대폰 뒤로 버튼: 다른 화면 → 처음 화면, 처음 화면 · 로그인에서는 '종료할까요?'
$('brand-home').addEventListener('click', () => { if (who) show('home'); });
setupBack(() => {
  if (!who || !$('view-home').classList.contains('hidden') || !$('view-login').classList.contains('hidden')) return false;
  show('home');
  return true;
});

if (isDemo) {
  $('demo-banner').classList.remove('hidden');
  $('demo-banner').textContent = '데모: 가짜 학생이에요. 10101 김민준 3847 (가입한 학생) · 10113 정하늘 (처음, 반 코드 HAN234)';
  $('go-math').href = '../../index.html?demo';
}

(async () => {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(STUDENT_KEY)); } catch { /* 무시 */ }
  const pin = sessionStorage.getItem(PIN_KEY) || keptPin();
  $('in-no').value = saved?.no || ''; $('in-name').value = saved?.name || '';
  $('in-remember').checked = !!keptPin();
  if (!saved?.no || !saved?.name || !pin) return toLogin();
  try { await enter(saved.no, saved.name, pin); }
  catch (x) {
    // 서버가 거절했으면 저장한 비밀번호를 지움 (틀린 비밀번호로 계속 시도해 잠기지 않게). 인터넷 문제면 그대로
    if (x.server) forgetPin();
    toLogin(x.server ? '다시 로그인해 주세요.' : '연결하지 못했어요. 인터넷을 확인하고 다시 해 주세요.');
  }
})();
