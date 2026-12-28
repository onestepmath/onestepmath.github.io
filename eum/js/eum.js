// 이음: 교사 로그인 · 가입 신청 · 승인 · 교사 관리
import { api, isDemo, classCount, loadClasses } from './api.js?v=13';
import { initBoard, clearBoard } from './board-admin.js?v=12';
import { initSchedule, clearSchedule } from './schedule-admin.js?v=9';
import { initSignup, clearSignup } from './signup-admin.js?v=8';
import { startTodo, clearTodo } from './todo.js?v=7';
import { go, setSettingsCard, setPending } from './nav.js?v=8';
import { unsaved } from './sheet.js?v=5';
import { esc } from '../../js/grade.js';

const $ = (id) => document.getElementById(id);
const VIEWS = ['login', 'signup', 'wait', 'nostaff', 'main'];
let me = null;         // 로그인한 이음 교사
let staff = [];
let signups = [];

function show(view) {
  const moved = $('view-' + view).classList.contains('hidden');   // 같은 화면을 다시 그릴 때는 위치 그대로
  $('loading').classList.add('hidden');
  $('btn-top-logout').classList.toggle('hidden', view !== 'main');
  if (view !== 'main' || moved) go('home');
  VIEWS.forEach((v) => $('view-' + v).classList.toggle('hidden', v !== view));
  document.querySelectorAll('.error').forEach((p) => { p.textContent = ''; });
  if (moved) window.scrollTo(0, 0);
}
let toastTimer;
function toast(msg) {
  $('toast').textContent = msg;
  $('toast').classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.add('hidden'), 3500);
}
// 반 수를 줄여 지금은 안 쓰는 반
const banText = (b) => (b > classCount ? `${b}반(숨김)` : `${b}반`);
const roleLabel = (s) => { const b = s.ban || s.hiddenBan; return b ? `${s.role} · ${banText(b)}` : s.role; };

// 고른 값이 숨긴 반이면 그 반도 목록에 남김 (그대로 저장할 수 있게)
const banOptions = (sel) => `<option value="">담임 아님</option>` +
  [...Array.from({ length: classCount }, (_, i) => i + 1), ...(sel > classCount ? [sel] : [])]
    .map((b) => `<option value="${b}"${sel === b ? ' selected' : ''}>${banText(b)}</option>`).join('');
const roleOptions = (sel) => (me.role === '관리자' ? ['관리자', '부장', '담임', '교사'] : ['부장', '담임', '교사'])
  .map((r) => `<option${r === sel ? ' selected' : ''}>${r}</option>`).join('');

async function start() {
  const [s] = await Promise.all([api.me(), loadClasses()]);
  me = s?.staff || null;
  // 숨긴 반의 담임은 담당 반이 없는 것처럼 (보기만)
  if (me?.ban > classCount) me = { ...me, ban: null, hiddenBan: me.ban };
  $('su-ban').innerHTML = banOptions(+$('su-ban').value || null);
  if (!s) { clearTodo(); return show('login'); }
  if (!me) { clearTodo(); return show('nostaff'); }
  $('me-name').textContent = `${me.name} 선생님`;
  $('me-role').textContent = roleLabel(me);
  const head = me.role === '관리자' || me.role === '부장';
  $('head-area').classList.toggle('hidden', !head);
  $('school-card').classList.toggle('hidden', !head);
  const roster = head || (me.role === '담임' && !!me.ban);
  $('roster-card').classList.toggle('hidden', !roster);
  setSettingsCard(me);
  if (!head) signups = [];
  if (!roster) waiting = [];
  drawPending();
  show('main');
  startTodo(s.email, toast, () => { start().catch((e) => toast(e.message)); });
  initBoard(me, toast);
  initSchedule(me, toast);
  initSignup(me, toast);
  if (roster) await loadRoster();
  if (head) await Promise.all([loadHead(), loadSchool()]);
}

async function loadHead() {
  [signups, staff] = await Promise.all([api.listSignups(), api.listStaff()]);
  drawSignups();
  drawStaff();
  drawSetTab();
}

// 처음 화면 '설정' 숫자: 교사 신청(부장) + 학생 신청
const drawPending = () => setPending(signups.length + waiting.length);

function drawSignups() {
  $('signup-count').textContent = `${signups.length}명`;
  drawPending();
  $('signup-list').innerHTML = signups.length ? signups.map((s) => {
    const role = s.ban ? '담임' : '교사';
    return `<li data-email="${esc(s.email)}" data-name="${esc(s.name)}">
      <div class="who"><b>${esc(s.name)}</b><span class="muted small">${s.ban ? `${banText(+s.ban)} 신청` : '담임 아님'}</span>${s.had_account ? '<span class="pill">있던 계정</span>' : ''}</div>
      <div class="row">
        <label class="mini"><span>역할</span><select data-role>${roleOptions(role)}</select></label>
        <label class="mini"><span>담당 반</span><select data-ban>${banOptions(s.ban > classCount ? null : s.ban)}</select></label>
      </div>
      <div class="row"><button type="button" data-act="reject">거절</button><button type="button" class="primary" data-act="approve">승인</button></div>
    </li>`;
  }).join('') : '<li class="muted">기다리는 신청이 없어요.</li>';
}

// PC에서는 설정을 '학생 명단 | 교사' 탭으로 나누고, 교사는 한 명을 한 줄로
const pc = matchMedia('(min-width: 1000px)');
let setTab = 'roster';
function drawSetTab() {
  const on = pc.matches && !$('roster-card').classList.contains('hidden') && !$('head-area').classList.contains('hidden');
  $('set-seg').classList.toggle('hidden', !on);
  $('roster-card').classList.toggle('set-off', on && setTab !== 'roster');
  $('head-area').classList.toggle('set-off', on && setTab !== 'staff');
  const wait = $('signup-list').querySelectorAll('li[data-email]').length;
  $('set-seg').querySelectorAll('button').forEach((b) => {
    b.classList.toggle('on', b.dataset.set === setTab);
    if (b.dataset.set === 'staff') b.textContent = wait ? `교사 (승인 대기 ${wait})` : '교사';
    else b.textContent = waiting.length ? `학생 명단 (승인 대기 ${waiting.length})` : '학생 명단';
  });
}
$('set-seg').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-set]');
  if (b) { setTab = b.dataset.set; drawSetTab(); }
});
pc.addEventListener('change', () => { if (me) { drawStaff(); drawSetTab(); } });

function drawStaff() {
  $('staff-count').textContent = `${staff.length}명`;
  $('staff-list').innerHTML = staff.map((s) => {
    const self = s.email === me.email;
    const locked = s.role === '관리자' && me.role !== '관리자';
    const head = `<div class="who"><b>${esc(s.name)}</b><span class="muted small">${esc(roleLabel(s))}</span>${s.jinhak ? '<span class="pill">진학 담당</span>' : ''}${self ? '<span class="pill">나</span>' : ''}${s.active ? '' : '<span class="pill bad">사용 중지</span>'}</div>`;
    if (locked) return `<li>${head}<p class="muted small">관리자 계정은 관리자만 바꿀 수 있어요.</p></li>`;
    const edit = `<select data-role aria-label="역할"${self && s.role === '관리자' ? ' disabled' : ''}>${roleOptions(s.role)}</select>
          <select data-ban aria-label="담당 반">${banOptions(s.ban)}</select>
          <button type="button" class="primary" data-act="save">저장</button>`;
    const flag = s.role === '관리자' || s.role === '부장' ? '' : `<label class="jh-flag"><input type="checkbox" data-jinhak${s.jinhak ? ' checked' : ''}> 진학 담당</label>`;
    const btns = self ? '' : `<span class="st-btns"><button type="button" data-act="active" data-on="${!s.active}">${s.active ? '사용 중지' : '다시 사용'}</button>
          <button type="button" data-act="pw">암호 초기화</button>
          <button type="button" class="danger" data-act="remove">삭제</button></span>`;
    if (pc.matches) {
      return `<li class="st-line" data-email="${esc(s.email)}" data-name="${esc(s.name)}">${head}
      <div class="st-edit">${edit}</div><span class="st-jh">${flag}</span>${btns}
    </li>`;
    }
    return `<li data-email="${esc(s.email)}" data-name="${esc(s.name)}">
      <details${openRows.has(s.email) ? ' open' : ''}><summary>${head}</summary>
        <div class="st-edit">${edit}</div>
        <div class="st-more">${flag}${btns}</div>
      </details>
    </li>`;
  }).join('');
}
const openRows = new Set();
$('staff-list').addEventListener('toggle', (e) => {
  const li = e.target.closest('li[data-email]');
  if (li) openRows[e.target.open ? 'add' : 'delete'](li.dataset.email);
}, true);

// 승인 대기 · 교사 목록 버튼
async function onAct(e) {
  const b = e.target.closest('button[data-act]');
  if (!b) return;
  const li = b.closest('li'), { email, name } = li.dataset, act = b.dataset.act;
  const role = li.querySelector('[data-role]')?.value;
  const ban = +li.querySelector('[data-ban]')?.value || null;
  if (act === 'pw') return openPw({ email, name });
  const ask = {
    approve: `${name} 선생님을 '${role}${role === '담임' && ban ? ` · ${ban}반` : ''}'(으)로 승인할까요?`,
    reject: `${name} 선생님의 신청을 거절할까요? 신청 내용이 지워져요.`,
    remove: `${name} 선생님을 이음에서 삭제할까요? 되돌릴 수 없어요.`,
    active: b.dataset.on === 'true' ? `${name} 선생님이 다시 이음을 쓰게 할까요?` : `${name} 선생님의 이음 사용을 중지할까요?`,
    save: email === me.email && me.role === '부장' && role !== '부장' ? '본인의 부장 권한이 없어져요. 바꿀까요?' : (role === '관리자' || role === '부장' ? `${name} 선생님을 '${role}'(으)로 저장할까요?` : null),
  }[act];
  if (ask && !confirm(ask)) return;
  b.disabled = true;
  try {
    if (act === 'approve') await api.approve(email, role, ban);
    else if (act === 'reject') await api.reject(email);
    else if (act === 'remove') await api.remove(email);
    else if (act === 'active') await api.setActive(email, b.dataset.on === 'true');
    else if (act === 'save') await api.setRole(email, role, ban);
    toast({ approve: '승인했어요.', reject: '거절했어요.', remove: '삭제했어요.', active: '바꿨어요.', save: '저장했어요.' }[act]);
    await start();
  } catch (err) {
    toast(err.message);
    b.disabled = false;
    await start().catch(() => {});
  }
}
// 진학 담당 표시: 누르면 바로 저장
$('staff-list').addEventListener('change', async (e) => {
  const box = e.target.closest('input[data-jinhak]');
  if (!box) return;
  const { email, name } = box.closest('li').dataset, on = box.checked;
  box.disabled = true;
  try {
    await api.setJinhak(email, on);
    toast(on ? `${name} 선생님을 진학 담당으로 정했어요.` : `${name} 선생님의 진학 담당을 풀었어요.`);
  } catch (err) { toast(err.message); }
  await start().catch((x) => toast(x.message));
});
$('signup-list').addEventListener('click', onAct);
$('staff-list').addEventListener('click', onAct);
$('btn-reload').addEventListener('click', () => start().catch((e) => toast(e.message)));

// ── 학년 · 반 (부장 · 관리자. 반 수는 관리자만) ──
async function loadSchool() {
  const { grade } = await api.boardSettings();
  $('grade-sel').value = String(grade);
  $('cls-sel').innerHTML = Array.from({ length: 20 }, (_, i) => `<option value="${i + 1}">${i + 1}개 반</option>`).join('');
  $('cls-sel').value = String(classCount);
  $('cls-sel').disabled = me.role !== '관리자';
  $('cls-note').classList.toggle('hidden', me.role === '관리자');
}
$('grade-sel').addEventListener('change', async () => {
  const sel = $('grade-sel');
  sel.disabled = true;
  try { await api.setGrade(+sel.value); toast('올해 학년을 저장했어요.'); await start(); } catch (x) { toast(x.message); await loadSchool().catch(() => {}); }
  sel.disabled = false;
});
$('cls-sel').addEventListener('change', async () => {
  const sel = $('cls-sel'), next = +sel.value;
  sel.disabled = true;
  try {
    if (next < classCount) {
      const [students, teachers, waiting] = await Promise.all([api.hiddenStudents(next), api.listStaff(), api.listSignups()]);
      const homeroom = teachers.filter((t) => t.role === '담임' && t.ban > next).length;
      const asked = waiting.filter((t) => t.ban > next).length;
      const where = next + 1 === classCount ? `${classCount}반` : `${next + 1}~${classCount}반`;
      if ((students || homeroom || asked) && !confirm(`${where}에 학생 ${students}명, 담임 ${homeroom}명${asked ? `, 가입 신청 ${asked}건` : ''}이 있어요.\n\n`
        + '자료는 지우지 않고 숨겨요. 다시 늘리면 그대로 보여요.\n학생은 로그인할 수 있지만 전체 공지 · 일정만 봐요.\n담임은 보기만 할 수 있어요.\n\n줄일까요?')) {
        sel.value = String(classCount); sel.disabled = false; return;
      }
    }
    await api.setClasses(next);
    pasted = []; $('ro-pre').classList.add('hidden');
    await start();
    toast(`반 수를 ${next}개로 바꿨어요.`);
  } catch (x) { toast(x.message); await loadSchool().catch(() => {}); }
});

// ── 학생 명단 (부장 · 관리자는 모든 반, 담임은 자기 반) ──
let rosterBan = null, roster = [], pasted = [], waiting = [];
const allBans = () => me.role !== '담임';
async function loadRoster() {
  loadWaiting().catch((e) => toast(e.message));
  const bans = allBans() ? Array.from({ length: classCount }, (_, i) => i + 1) : [me.ban];
  if (!bans.includes(rosterBan)) rosterBan = bans.includes(me.ban) ? me.ban : bans[0];
  $('ro-ban').innerHTML = bans.map((b) => `<option value="${b}"${b === rosterBan ? ' selected' : ''}>${b}반</option>`).join('');
  $('ro-ban').disabled = bans.length === 1;
  const ban = rosterBan;
  const list = await api.listRoster(ban);
  if (ban !== rosterBan) return;   // 받는 사이에 반을 바꿈
  roster = list;
  $('roster-count').textContent = `가입 ${roster.filter((r) => r.joined_at).length} / ${roster.length}명`;
  $('roster-list').innerHTML = roster.length ? roster.map((r) => `<li data-no="${esc(r.student_no)}" data-name="${esc(r.student_name)}">
    <div class="stu"><div class="who"><span class="muted small">${esc(r.student_no)}</span><b>${esc(r.student_name)}</b><span class="pill${r.joined_at ? ' good' : ''}">${r.joined_at ? '가입' : '가입 전'}</span></div>
    <div class="row"><button type="button" data-ro="reset">암호 초기화</button><button type="button" class="danger" data-ro="remove">삭제</button></div></div>
  </li>`).join('') : '<li class="muted">아직 명단이 없어요.</li>';
}
$('ro-ban').addEventListener('change', () => {
  rosterBan = +$('ro-ban').value;
  loadRoster().catch((e) => toast(e.message));
});
// ── 학생 가입 신청 (담임은 자기 반, 부장 · 관리자는 모든 반) ──
async function loadWaiting() {
  waiting = await api.listStudentSignups();
  drawWaiting();
}
function drawWaiting() {
  $('wait-box').classList.toggle('hidden', !waiting.length);
  $('wait-none').parentElement.classList.toggle('hidden', !!waiting.length);
  $('wait-count').textContent = `${waiting.length}명`;
  $('wait-list').innerHTML = waiting.map((s) => `<li data-no="${esc(s.student_no)}" data-name="${esc(s.student_name)}">
    <div class="stu"><div class="who"><span class="muted small">${esc(s.student_no)}</span><b>${esc(s.student_name)}</b></div>
    <div class="row"><button type="button" class="primary" data-wait="approve">승인</button><button type="button" data-wait="reject">거절</button></div></div>
  </li>`).join('');
  drawPending();
  drawSetTab();
}
$('wait-reload').addEventListener('click', () => loadRoster().then(() => toast('새로 읽었어요.'), (e) => toast(e.message)));
$('wait-list').addEventListener('click', async (e) => {
  const b = e.target.closest('button[data-wait]');
  if (!b) return;
  const { no, name } = b.closest('li').dataset, ok = b.dataset.wait === 'approve';
  if (!ok && !confirm(`${no} ${name} 학생의 가입 신청을 거절할까요? 신청 내용이 지워져요.`)) return;
  b.disabled = true;
  try {
    if (ok) await api.approveStudent(no); else await api.rejectStudent(no);
    toast(ok ? '승인했어요.' : '거절했어요.');
  } catch (err) { toast(err.message); }
  await loadRoster().catch((x) => toast(x.message));
});
$('wait-all').addEventListener('click', async () => {
  const list = [...waiting];
  if (!list.length || !confirm(`${list.length}명의 가입 신청을 모두 승인할까요?`)) return;
  $('wait-all').disabled = true;
  let done = 0, why = '';
  for (const s of list) {
    try { await api.approveStudent(s.student_no); done++; } catch (err) { why ||= `${s.student_no} ${s.student_name}: ${err.message}`; }
  }
  toast(why ? `${done}명 승인, ${list.length - done}명은 남았어요. ${why}` : `${done}명을 승인했어요.`);
  await loadRoster().catch((x) => toast(x.message));
  $('wait-all').disabled = false;
});
$('roster-list').addEventListener('click', async (e) => {
  const b = e.target.closest('button[data-ro]');
  if (!b) return;
  const { no, name } = b.closest('li').dataset, reset = b.dataset.ro === 'reset';
  if (!confirm(reset
    ? `${no} ${name} 학생의 비밀번호를 지울까요? 학생이 다시 가입 신청하고 승인을 받아야 해요. 수학 한 걸음 비밀번호도 같이 지워져요.`
    : `${no} ${name} 학생을 이음 명단에서 지울까요? (수학 한 걸음 계정과 기록은 그대로예요)`)) return;
  b.disabled = true;
  try {
    if (reset) await api.studentResetPin(no); else await api.removeRoster(no);
    await loadRoster();
    toast(reset ? '암호를 초기화했어요.' : '삭제했어요.');
  } catch (err) { toast(err.message); b.disabled = false; }
});
// 붙여넣은 글 → [{no, name, ban, error}]
function parseRoster(text) {
  const seen = new Set();
  return text.split('\n').map((l) => l.trim()).filter(Boolean).map((line) => {
    const hit = /^(\d+)[\s,]+(.+)$/.exec(line);
    if (!hit) return { line, error: "'학번 이름' 모양이 아니에요" };
    const no = hit[1], name = hit[2].replace(/[\s,]+/g, ' ').trim(), ban = Number(no.slice(1, 3));
    let error = null;
    if (no.length !== 5) error = '학번은 5자리';
    else if (ban < 1 || ban > classCount) error = `반(2~3번째 숫자)이 1~${classCount}이 아니에요`;
    else if (name.length > 30) error = '이름이 너무 길어요';
    else if (!allBans() && ban !== me.ban) error = '우리 반이 아니에요';
    else if (seen.has(no)) error = '학번이 두 번 나와요';
    seen.add(no);
    return { line, no, name, ban, error };
  });
}
$('ro-preview').addEventListener('click', () => {
  const rows = parseRoster($('ro-text').value);
  pasted = rows.filter((r) => !r.error);
  const bad = rows.length - pasted.length;
  $('ro-pre').classList.remove('hidden');
  $('ro-sum').textContent = rows.length
    ? `저장할 학생 ${pasted.length}명${bad ? ` · 빠지는 줄 ${bad}개` : ''}. 같은 학번이 이미 있으면 이름 · 반을 새로 고쳐요.`
    : '붙여넣은 줄이 없어요.';
  $('ro-rows').innerHTML = [...rows.filter((r) => r.error), ...pasted].map((r) => (r.error
    ? `<li class="bad">${esc(r.line)} <span>${esc(r.error)}</span></li>`
    : `<li>${r.ban}반 · ${esc(r.no)} <b>${esc(r.name)}</b></li>`)).join('');
  $('ro-save').disabled = !pasted.length;
});
$('ro-text').addEventListener('input', () => { pasted = []; $('ro-pre').classList.add('hidden'); });
$('ro-save').addEventListener('click', async () => {
  if (!pasted.length) return;
  $('ro-save').disabled = true;
  try {
    await api.saveRoster(pasted.map((r) => ({ student_no: r.no, student_name: r.name, ban: r.ban })));
    const n = pasted.length;
    if (!pasted.some((r) => r.ban === rosterBan)) rosterBan = pasted[0].ban;
    pasted = []; $('ro-text').value = ''; $('ro-pre').classList.add('hidden');
    await loadRoster();
    toast(`${n}명을 저장했어요.`);
  } catch (e) { toast(e.message); $('ro-save').disabled = false; }
});

// 암호 바꾸기(나) · 초기화(다른 교사)
let pwTarget = null;
function openPw(target) {
  pwTarget = target;
  $('form-pw').reset();
  $('form-pw').querySelector('.error').textContent = '';
  $('pw-title').textContent = target ? `${target.name} 선생님 암호 초기화` : '암호 바꾸기';
  $('pw-note').textContent = target ? '새 암호를 정한 뒤 선생님께 직접 알려 주세요.' : '수학 한 걸음 교무실 로그인 암호도 같이 바뀌어요.';
  $('dlg-pw').showModal();
}
$('btn-pw').addEventListener('click', () => openPw(null));
$('pw-cancel').addEventListener('click', () => $('dlg-pw').close());

// 작은 창: 같은 주소 아래라 로그인을 그대로 씁니다
$('todo-pop').addEventListener('click', () => {
  window.open('todo/' + (isDemo ? '?demo' : ''), 'eumTodo', 'popup,width=340,height=520');
});

// 폼 제출: 두 번 누르기 막고, 실패 문구는 폼 안에
function onSubmit(id, work) {
  $(id).addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.currentTarget, btn = form.querySelector('[type=submit]'), err = form.querySelector('.error');
    err.textContent = '';
    btn.disabled = true;
    try { await work(form); } catch (x) { err.textContent = x.message; }
    btn.disabled = false;
  });
}
onSubmit('form-login', async (f) => {
  await api.signIn($('li-id').value, $('li-pw').value);
  f.reset();
  await start();
});
onSubmit('form-signup', async (f) => {
  const name = $('su-name').value.replace(/\s/g, ''), pw = $('su-pw').value;
  if (name.length < 1 || name.length > 10 || name.includes('@')) throw new Error('이름은 1~10글자로 넣어 주세요. @는 넣을 수 없어요.');
  if (pw !== $('su-pw2').value) throw new Error('암호가 서로 달라요.');
  await api.signup(name, +$('su-ban').value || null, pw);
  f.reset();
  $('wait-name').textContent = name;
  show('wait');
});
onSubmit('form-pw', async () => {
  const pw = $('pw-1').value;
  if (pw.length < 8) throw new Error('암호는 8자 이상으로 정해 주세요.');
  if (pw !== $('pw-2').value) throw new Error('암호가 서로 달라요.');
  if (pwTarget) {
    if (!confirm(`${pwTarget.name} 선생님의 암호를 바꿀까요? 지금 암호는 못 쓰게 돼요.`)) return;
    await api.resetPw(pwTarget.email, pw);
  } else await api.changePassword(pw);
  $('dlg-pw').close();
  $('form-pw').reset();
  toast('암호를 바꿨어요.');
});

document.addEventListener('click', async (e) => {
  const go = e.target.closest('[data-go]');
  if (go) {
    if (go.dataset.go === 'signup') { await loadClasses(); $('su-ban').innerHTML = banOptions(+$('su-ban').value || null); }
    return show(go.dataset.go);
  }
  if (e.target.closest('[data-logout]')) {
    if (unsaved() && !confirm(`저장 안 한 줄이 ${unsaved()}개 있어요. 그래도 로그아웃할까요?`)) return;
    try { await api.signOut(); clearBoard(); clearSchedule(); clearSignup(); clearTodo(); me = null; openRows.clear(); rosterBan = null; pasted = []; signups = []; waiting = []; $('wait-list').innerHTML = ''; $('ro-text').value = ''; $('ro-pre').classList.add('hidden'); $('roster-list').innerHTML = ''; show('login'); } catch (x) { toast(x.message); }
  }
});

if (isDemo) {
  $('ro-link').href = 's/?demo';
  const b = $('demo-banner');
  b.classList.remove('hidden');
  b.innerHTML = '데모: 이 브라우저에만 저장되는 가짜 교사예요. 이름 <b>관리자</b> · <b>김부장</b> · <b>이담임</b> · <b>박선생</b>(진학 담당), 암호 <b>demo1234</b> <button type="button" class="link" id="btn-reset">처음으로</button>';
  $('btn-reset').addEventListener('click', async () => { await api.resetDemo(); location.reload(); });
}
start().catch((e) => { show('login'); toast(e.message); });
