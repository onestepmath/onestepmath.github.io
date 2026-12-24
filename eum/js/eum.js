// 이음: 교사 로그인 · 가입 신청 · 승인 · 교사 관리
import { api, isDemo } from './api.js?v=1';
import { esc } from '../../js/grade.js';

const $ = (id) => document.getElementById(id);
const VIEWS = ['login', 'signup', 'wait', 'nostaff', 'main'];
let me = null;         // 로그인한 이음 교사
let staff = [];
let signups = [];

function show(view) {
  const moved = $('view-' + view).classList.contains('hidden');   // 같은 화면을 다시 그릴 때는 위치 그대로
  $('loading').classList.add('hidden');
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
const roleLabel = (s) => (s.ban ? `${s.role} · ${s.ban}반` : s.role);

const banOptions = (sel) => `<option value="">담임 아님</option>` +
  Array.from({ length: 10 }, (_, i) => `<option value="${i + 1}"${sel === i + 1 ? ' selected' : ''}>${i + 1}반</option>`).join('');
const roleOptions = (sel) => (me.role === '관리자' ? ['관리자', '부장', '담임', '교사'] : ['부장', '담임', '교사'])
  .map((r) => `<option${r === sel ? ' selected' : ''}>${r}</option>`).join('');

async function start() {
  const s = await api.me();
  me = s?.staff || null;
  if (!s) return show('login');
  if (!me) return show('nostaff');
  $('me-name').textContent = `${me.name} 선생님`;
  $('me-role').textContent = roleLabel(me);
  const head = me.role === '관리자' || me.role === '부장';
  $('head-area').classList.toggle('hidden', !head);
  show('main');
  if (head) await loadHead();
}

async function loadHead() {
  [signups, staff] = await Promise.all([api.listSignups(), api.listStaff()]);
  drawSignups();
  drawStaff();
}

function drawSignups() {
  $('signup-count').textContent = `${signups.length}명`;
  $('signup-list').innerHTML = signups.length ? signups.map((s) => {
    const role = s.ban ? '담임' : '교사';
    return `<li data-email="${esc(s.email)}" data-name="${esc(s.name)}">
      <div class="who"><b>${esc(s.name)}</b><span class="muted small">${s.ban ? `${+s.ban}반 신청` : '담임 아님'}</span>${s.had_account ? '<span class="pill">있던 계정</span>' : ''}</div>
      <div class="row">
        <label class="mini"><span>역할</span><select data-role>${roleOptions(role)}</select></label>
        <label class="mini"><span>담당 반</span><select data-ban>${banOptions(s.ban)}</select></label>
      </div>
      <div class="row"><button type="button" data-act="reject">거절</button><button type="button" class="primary" data-act="approve">승인</button></div>
    </li>`;
  }).join('') : '<li class="muted">기다리는 신청이 없어요.</li>';
}

function drawStaff() {
  $('staff-count').textContent = `${staff.length}명`;
  $('staff-list').innerHTML = staff.map((s) => {
    const self = s.email === me.email;
    const locked = s.role === '관리자' && me.role !== '관리자';
    const head = `<div class="who"><b>${esc(s.name)}</b><span class="muted small">${esc(roleLabel(s))}</span>${self ? '<span class="pill">나</span>' : ''}${s.active ? '' : '<span class="pill bad">사용 중지</span>'}</div>`;
    if (locked) return `<li>${head}<p class="muted small">관리자 계정은 관리자만 바꿀 수 있어요.</p></li>`;
    return `<li data-email="${esc(s.email)}" data-name="${esc(s.name)}">
      <details${openRows.has(s.email) ? ' open' : ''}><summary>${head}</summary>
        <div class="row">
          <label class="mini"><span>역할</span><select data-role${self && s.role === '관리자' ? ' disabled' : ''}>${roleOptions(s.role)}</select></label>
          <label class="mini"><span>담당 반</span><select data-ban>${banOptions(s.ban)}</select></label>
        </div>
        <button type="button" class="primary wide" data-act="save">역할 · 반 저장</button>
        ${self ? '' : `<div class="row three">
          <button type="button" data-act="active" data-on="${!s.active}">${s.active ? '사용 중지' : '다시 사용'}</button>
          <button type="button" data-act="pw">암호 초기화</button>
          <button type="button" class="danger" data-act="remove">삭제</button>
        </div>`}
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
$('signup-list').addEventListener('click', onAct);
$('staff-list').addEventListener('click', onAct);
$('btn-reload').addEventListener('click', () => start().catch((e) => toast(e.message)));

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
  if (go) return show(go.dataset.go);
  if (e.target.closest('[data-logout]')) {
    try { await api.signOut(); me = null; openRows.clear(); show('login'); } catch (x) { toast(x.message); }
  }
});

$('su-ban').innerHTML = banOptions(null);
if (isDemo) {
  const b = $('demo-banner');
  b.classList.remove('hidden');
  b.innerHTML = '데모: 이 브라우저에만 저장되는 가짜 교사예요. 이름 <b>관리자</b> · <b>김부장</b> · <b>이담임</b>, 암호 <b>demo1234</b> <button type="button" class="link" id="btn-reset">처음으로</button>';
  $('btn-reset').addEventListener('click', async () => { await api.resetDemo(); location.reload(); });
}
start().catch((e) => { show('login'); toast(e.message); });
