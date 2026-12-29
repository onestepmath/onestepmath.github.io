// 이음 학생 화면: 로그인 · 처음 가입 신청(선생님 승인) · 동의. 저장 키는 수학 한 걸음(js/student.js)과 같게 → 한 번 로그인하면 이어짐
import { api, isDemo, STU_CONSENT_VER, loadClasses, noticeImage } from '../../js/api.js?v=22';
import { easyPinReason, esc } from '../../../js/grade.js';
import { setupBack } from '../../../js/back.js?v=5';
import { initSignupView, loadSignups, clearSignups } from './signup.js?v=17';
import { drawCalendar, sortAdmissions, admissionHtml, dayCount, shortDay, weekday, SITES } from '../../js/schedule.js?v=4';

const $ = (id) => document.getElementById(id);
const STUDENT_KEY = isDemo ? 'math-quiz-student-demo' : 'math-quiz-student';
const PIN_KEY = isDemo ? 'math-quiz-pin-demo' : 'math-quiz-pin';
const PIN_KEEP_KEY = PIN_KEY + '-keep';
const PIN_KEEP_DAYS = 30;
const NO_CONSENT = '동의하지 않으면 이음을 쓸 수 없어요. 담임 선생님께 말씀해 주세요.';
let pendingNew = false;   // 가입 신청 칸이 열림
let manual = false;       // '가입하기'를 눌러 연 것 (학번 · 이름을 고쳐도 안 닫힘)
const WAITING = '승인을 기다리는 중이에요. 담임 선생님이 승인하면 로그인할 수 있어요.';
const APPLIED = '신청했어요. 담임 선생님이 승인하면 로그인할 수 있어요.';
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
// 가입 신청 칸 열기 · 닫기. 처음 가입 칸은 보일 때만 필수 (다 차야 버튼이 진해짐)
function setNew(on, byButton = false) {
  pendingNew = on; manual = on && byButton;
  $('new-box').classList.toggle('hidden', !on);
  $('new-note').classList.toggle('hidden', !on || byButton);
  $('remember-row').classList.toggle('hidden', on);
  $('btn-login').textContent = on ? '가입 신청하기' : '로그인';
  $('btn-mode').textContent = on ? '로그인으로 돌아가기' : '처음이에요 · 가입하기';
  $('in-pin2').value = '';
  $('in-pin2').required = on;
}
const resetNew = () => setNew(false);
function toLogin(msg = '') {
  clearData();
  resetNew();
  $('in-pin').value = '';
  $('form-login').dispatchEvent(new Event('eum-hide-pw'));
  $('login-error').textContent = msg;
  $('login-note').textContent = '';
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

// 오늘 알림: 종례 · 반 공지 · 전체 공지 (칠판과 같은 자료)를 이름표를 달아 한 카드에. "짧은 제목 | 내용"은 두 줄로
function noticeItem(n, tag, cls) {
  const s = String(n.t), cut = s.search(/[|｜]/);
  const head = cut < 0 ? s : s.slice(0, cut).trim(), rest = cut < 0 ? '' : s.slice(cut + 1).trim();
  const img = noticeImage(n.img);
  const pic = img ? `<button type="button" class="nt-pic" data-photo aria-label="사진 크게 보기"><img src="${esc(img)}" alt="공지 사진" loading="lazy" onerror="this.parentNode.remove()"></button>` : '';
  return `<div class="nt"><span class="nt-tag ${cls}">${esc(tag)}</span><div class="nt-tx">${head ? `<b>${esc(head)}</b>` : ''}${rest ? `<span>${esc(rest)}</span>` : ''}${pic}</div></div>`;
}
async function loadNotices(ban) {
  const me = who;
  let html;
  try {
    // 지금 쓰지 않는 반이면 전체 공지만 (1반 자료에서 반 것은 뺌)
    const hidden = ban > await loadClasses();
    const res = await api.board(hidden ? 1 : ban, null);
    if (!res.ok) throw new Error();
    const keep = (n) => !hidden || !n.c;
    html = res.closing.filter(keep).map((n) => noticeItem(n, '종례', 'end')).join('')
      + res.notice.filter((n) => n.c && keep(n)).map((n) => noticeItem(n, `${ban}반`, 'own')).join('')
      + res.notice.filter((n) => !n.c).map((n) => noticeItem(n, '전체', '')).join('')
      || '<p class="muted">오늘은 알림이 없습니다.</p>';
  } catch { html = '<p class="muted">공지를 불러오지 못했어요.</p>'; }
  if (who === me) $('note-list').innerHTML = html;
}

// 작은 사진을 누르면 크게 (뒤로 버튼 · Esc · 누르기로 닫힘)
document.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-photo]');
  if (!b) return;
  $('photo-big').src = b.querySelector('img').src;
  $('dlg-photo').showModal();
});
$('dlg-photo').addEventListener('click', () => $('dlg-photo').close());

// ── 일정 · 입시 안내 ──
function clearData() {
  seq++; who = null;
  $('me-name').textContent = '';
  clearSignups();
  cal = { month: '', day: '', events: [], today: '' };
  for (const id of ['note-list', 'dday', 'next-list', 'dd-row', 'ev-cal', 'adm-list', 'past-list']) $(id).innerHTML = '';
  $('dlg-photo').close(); $('photo-big').removeAttribute('src');
  $('past-box').classList.add('hidden'); $('past-box').open = false;
  $('next-card').classList.add('hidden');
  showOpen(0);
}
// 맨 위 큰 D-day (가장 가까운 일정). 없으면 인사말
const dLabel = (n) => (n > 0 ? 'D-' + n : n === 0 ? 'D-DAY' : '진행 중');
const when = (x) => `${shortDay(x.date)}(${weekday(x.date)})${x.end > x.date ? ` ~ ${shortDay(x.end)}(${weekday(x.end)})` : ''} · ${x.ban ? x.ban + '반' : '전체'}`;
// 다음 일정 줄 오른쪽: 하루면 요일까지, 여러 날이면 기간만 (한 줄에 들어가게)
const span = (x) => (x.ban ? x.ban + '반 · ' : '') + (x.end > x.date ? `${shortDay(x.date)} ~ ${shortDay(x.end)}` : `${shortDay(x.date)}(${weekday(x.date)})`);
function drawDday(x, today, note = '다가오는 일정이 없어요') {
  $('dday').innerHTML = x ? `<b class="dd-n">${dLabel(dayCount(today, x.date))}</b><span class="dd-t"><b>${esc(x.text)}</b><span>${esc(when(x))}</span></span>`
    : `<span class="dd-t"><b>${esc(who?.name || '')}님, 반가워요</b><span>${esc(note)}</span></span>`;
}
// 메뉴의 빨간 숫자: 아직 신청하지 않은 모집 수
function showOpen(n) { $('su-n').textContent = n || ''; $('su-n').classList.toggle('hidden', !n); $('su-n').closest('.hm').classList.toggle('main', !!n); }
async function loadSchedule() {
  if (!who) return false;
  const s = ++seq;
  const empty = (id, text) => { $(id).innerHTML = `<p class="muted">${esc(text)}</p>`; };
  try {
    const res = await api.studentSchedule(who.no, who.name, who.pin);
    if (s !== seq) return false;
    cal.events = res.events; cal.today = res.today; cal.month ||= res.today.slice(0, 7);
    const next = res.events.filter((x) => x.end >= res.today);
    drawDday(next[0], res.today);
    const rest = next.slice(1, 5);
    $('next-card').classList.toggle('hidden', !rest.length);
    $('next-list').innerHTML = rest.map((x) => {
      const n = dayCount(res.today, x.date);
      return `<div class="nx${n <= 7 ? ' soon' : ''}"><b class="nx-d">${dLabel(n)}</b><b class="nx-t">${esc(x.text)}</b><span class="nx-w">${esc(span(x))}</span></div>`;
    }).join('');
    $('dd-row').innerHTML = next.slice(0, 3).map((x) => {
      const n = dayCount(res.today, x.date);
      return `<div class="dd${n <= 7 ? ' soon' : ''}"><b>${dLabel(n)}</b><span>${esc(x.text)}</span></div>`;
    }).join('');
    drawCalendar($('ev-cal'), cal);
    const all = sortAdmissions(res.admissions, res.today);
    const pic = (v) => (noticeImage(v) ? `<button type="button" class="nt-pic" data-photo aria-label="사진 크게 보기"><img src="${esc(noticeImage(v))}" alt="안내 사진" loading="lazy" onerror="this.parentNode.remove()"></button>` : '');
    const item = (x) => `<article class="adm">${admissionHtml(x)}${pic(x.image)}</article>`;
    const now = all.filter((x) => !x.past), past = all.filter((x) => x.past);
    $('adm-list').innerHTML = now.length ? now.map(item).join('') : '<p class="muted">새 입시 안내가 없습니다.</p>';
    $('past-list').innerHTML = past.map(item).join('');
    $('past-summary').textContent = `지난 일정 ${past.length}건`;
    $('past-box').classList.toggle('hidden', !past.length);
    return true;
  } catch (x) {
    if (s !== seq) return false;
    if (x.server) { forgetPin(); toLogin('다시 로그인해 주세요.'); return false; }
    if (!$('dday').querySelector('.dd-n')) drawDday(null, '', '일정을 불러오지 못했어요');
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
initSignupView(() => who, () => { forgetPin(); toLogin('다시 로그인해 주세요.'); }, showOpen);

// 확인 → (이음 동의를 아직 안 했으면 물어봄) → 첫 화면
async function enter(no, name, pin) {
  const me = await api.studentHome(no, name, pin);
  if (me.consent_ver < STU_CONSENT_VER) {
    if (!(await askConsent())) { forgetPin(); toLogin(NO_CONSENT); return false; }
    await api.studentConsent(no, name, pin, STU_CONSENT_VER);
  }
  clearData();
  $('me-name').textContent = `${me.ban}반 ${me.name}`;
  who = { no, name, pin };
  show('home');
  loadNotices(me.ban);
  loadSchedule();
  loadSignups();
  return true;
}

$('form-login').addEventListener('submit', async (e) => {
  e.preventDefault();
  const err = $('login-error'), note = $('login-note');
  err.textContent = ''; note.textContent = '';
  const no = $('in-no').value.trim(), name = $('in-name').value.trim(), pin = $('in-pin').value.trim();
  if (!/^\d{3,10}$/.test(no) || !name) { err.textContent = '학번과 이름을 넣어 주세요.'; return; }
  if (!/^\d{4}$/.test(pin)) { err.textContent = '비밀번호는 숫자 4자리예요.'; return; }
  const keep = $('in-remember').checked;
  // 로그인 칸으로 돌려놓고 안내만 남김
  const waiting = (msg) => { resetNew(); $('in-pin').value = ''; $('form-login').dispatchEvent(new Event('eum-hide-pw')); note.textContent = msg; };
  $('btn-login').disabled = true; $('btn-mode').disabled = true;
  try {
    if (!pendingNew) {
      const res = await api.studentLogin(no, name, pin);
      if (res.status === 'wait') { waiting(WAITING); return; }
      if (res.status === 'new') {
        const why = easyPinReason(pin, no);
        if (why) { err.textContent = `처음이라 비밀번호를 정해야 해요. ${why}`; $('in-pin').value = ''; $('in-pin').focus(); return; }
        setNew(true);
        $('in-pin2').focus();
        return;
      }
    } else {
      if ($('in-pin2').value.trim() !== pin) { err.textContent = '두 비밀번호가 달라요. 다시 넣어 주세요.'; return; }
      const why = easyPinReason(pin, no);
      if (why) { err.textContent = why; return; }
      if (!(await askConsent())) { err.textContent = NO_CONSENT; return; }
      await api.studentSignup(no, name, pin, STU_CONSENT_VER);
      waiting(APPLIED);
      return;
    }
    remember(no, name, pin, keep);
    if (await enter(no, name, pin)) { $('in-pin').value = ''; resetNew(); }
  } catch (x) {
    err.textContent = x.message;
  } finally {
    $('btn-login').disabled = false; $('btn-mode').disabled = false;
  }
});
$('btn-mode').addEventListener('click', () => {
  $('login-error').textContent = ''; $('login-note').textContent = '';
  setNew(!pendingNew, true);
  $('form-login').dispatchEvent(new Event('eum-hide-pw'));
});
// 학번 · 이름을 바꾸면 '처음' 단계를 취소 (가입하기를 눌러 연 것은 그대로)
for (const id of ['in-no', 'in-name']) $(id).addEventListener('input', () => { if (pendingNew && !manual) resetNew(); });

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
  $('demo-banner').textContent = '데모: 가짜 학생이에요. 10101 김민준 3847 (가입한 학생) · 10113 정하늘 (처음: 가입하기) · 10114 학생A 2591 (승인 대기)';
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
