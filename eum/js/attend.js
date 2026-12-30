// 담임 > 출석: 외부활동 출석부 (102). 5칸 번호판, 누르면 빈칸 → 출석 → 미출석, 길게 누르면 그 번호만 골라 사유.
// 칸마다 바로 저장 · 조회/종례 마감 · 부장 탭에서 열면 그 반 자세히 · ⋯ 안에 새로고침과 담임 대리 지정. 이 화면은 학교 그림 · 알약 줄 없이.
import { api } from './api.js?v=27';
import { toast, go, cameFrom } from './nav.js?v=30';
import { weekday } from './schedule.js?v=5';
import { esc } from '../../js/grade.js';

const $ = (id) => document.getElementById(id);
const SLOT = { am: '조회', pm: '종례' };
const MARK = { '': '', o: '출석', x: '미출석' };
const NEXT = { '': 'o', o: 'x', x: '' };
const OPEN = () => ({ am: false, pm: false });

let me = null, seq = 0;
let day = '', follow = true;      // follow: 오늘을 보고 있으면 날짜가 넘어가도 오늘
let view = 'check', ban = 0, info = null, rows = [], closed = OPEN(), shown = '';
let sum = { rows: [], closed: [] };
let slot = 'am', sel = null, lastSub = 'roster', wasFull = false;
const openBans = new Set();
let only = 0, fromBoss = false;   // 부장 탭에서 연 반
const pending = new Map();        // 칸마다 저장 줄 { chain, n, saved }

const today = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
const addDays = (d, n) => new Date(Date.parse(d) + n * 86400000).toISOString().slice(0, 10);
const md = (d) => `${+d.slice(5, 7)}/${+d.slice(8)}`;
const longDay = (d) => `${+d.slice(5, 7)}월 ${+d.slice(8)}일 (${weekday(d)})`;
const isHead = () => !!me && ['관리자', '부장'].includes(me.role);
const canProxy = (b) => isHead() || (!!me && me.ban === b);
// 학번 5자리(30815 = 8반 15번)의 끝 두 자리가 번호
const numOf = (no) => (/^\d{5}$/.test(no) ? Number(no.slice(3)) : no);
const active = () => !!me && !$('view-main').classList.contains('hidden') && !$('class-card').classList.contains('hidden') && !$('att').classList.contains('hidden');
const flush = () => Promise.all([...pending.values()].map((p) => p.chain));
const typing = () => document.activeElement === $('att-wi');
const commit = () => { if (typing()) $('att-wi').blur(); };
const nowSlot = () => (new Date(Date.now() + 9 * 3600000).getUTCHours() < 12 ? 'am' : 'pm');
const rowOf = (no) => rows.find((r) => r.no === no);
// 사유는 조회 · 종례가 같이 씀: 하나라도 마감이면 적힌 것은 못 바꾸고, 둘 다 마감이면 모두 잠금
const noteLocked = (r) => (closed.am && closed.pm) || ((closed.am || closed.pm) && !!r.note);

export function initAttend(staff) {
  if (me?.email !== staff.email) {
    seq++; day = today(); follow = true; ban = 0; view = 'check'; fromBoss = false;
    rows = []; closed = OPEN(); shown = ''; sel = null; slot = nowSlot(); lastSub = 'roster'; openBans.clear();
  }
  me = staff;
  wasFull = false;
  sync();
}
export function clearAttend() {
  seq++; me = null; lastSub = 'roster'; view = 'check'; fromBoss = false; info = null; rows = []; sum = { rows: [], closed: [] }; shown = ''; sel = null; pending.clear();
  for (const id of ['att-grid', 'att-sum', 'att-ban', 'att-px-list', 'att-px-who', 'att-hint']) $(id).innerHTML = '';
  $('att-copytext').value = ''; $('att-wi').value = ''; $('att-copybox').classList.add('hidden');
  if ($('att-sheet').open) $('att-sheet').close();
  sync();
}

// 부장 탭의 반 칸: 그 반의 자세히 보기. 뒤로 가면 부장 탭
export function openBanDetail(b, s) {
  if (!isHead()) return;
  only = b; view = 'sum'; slot = s; day = today(); follow = true;
  openBans.clear(); openBans.add(b);
  go('class', 'boss');
  fromBoss = true;
  $('seg-att').click();
}
// 출석에서 다른 화면으로 가면 담임 탭은 원래대로 (담임 탭을 열자마자 출석이 뜨지 않게)
function leave() {
  commit();
  fromBoss = false; view = 'check';
  document.querySelector(`#cls-seg [data-sub="${lastSub}"]`).click();
}

// 출석 화면일 때만 윗줄 · 학교 그림 · 알약 줄을 숨김. 새로 들어오면 읽음
function sync() {
  const on = active();
  document.body.classList.toggle('att-full', on);
  if (on && !wasFull) { window.scrollTo(0, 0); load(); }
  wasFull = on;
}
const watch = new MutationObserver(sync);
for (const id of ['view-main', 'class-card', 'att']) watch.observe($(id), { attributes: true, attributeFilter: ['class'] });
$('cls-seg').addEventListener('click', (e) => { const b = e.target.closest('button[data-sub]'); if (b && b.dataset.sub !== 'att') lastSub = b.dataset.sub; });

async function load() {
  if (!me) return;
  const g = ++seq, sumView = view === 'sum';
  if (follow) day = today();
  $('att-date').value = day;
  $('att-day').textContent = longDay(day);
  $('att-notoday').classList.toggle('hidden', day === today());
  $('att-check').classList.toggle('hidden', sumView);
  $('att-sum').classList.toggle('hidden', !sumView);
  $('att-ban').classList.toggle('hidden', sumView);
  $('att-hint').classList.toggle('hidden', sumView);
  $('att-copybox').classList.add('hidden');
  if (shown !== `${view}|${day}|${ban}`) {   // 다른 날 · 다른 반: 예전 것을 지움
    rows = []; closed = OPEN(); sel = null; sum = { rows: [], closed: [] };
    $('att-grid').innerHTML = ''; $('att-sum').innerHTML = ''; draw();
  }
  $('att-state').textContent = '불러오는 중…';
  try {
    await flush();   // 저장 중인 칸이 있으면 끝난 뒤에 읽음
    if (g !== seq) return;
    if (sumView) {
      const got = await api.attSummary(day);
      if (g !== seq) return;
      sum = { rows: got.rows.filter((r) => r.ban === only), closed: got.closed.filter((c) => c.ban === only) }; shown = `sum|${day}|${ban}`;
      draw();
    } else {
      const got = await api.attBans(day);
      if (g !== seq) return;
      info = got;
      if (!info.bans.includes(ban)) ban = info.bans.includes(me.ban) ? me.ban : info.bans[0] || 0;
      $('att-ban').innerHTML = info.bans.map((b) => `<option value="${b}"${b === ban ? ' selected' : ''}>${b}반${info.proxies.some((p) => p.ban === b) && b !== me.ban ? ' (대리)' : ''}</option>`).join('');
      $('att-ban').disabled = info.bans.length < 2;
      $('att-hint').textContent = info.proxies.map((p) => `대리로 맡은 반: ${p.ban}반 (${md(p.from)}~${md(p.to)} 날짜만)`).join(' · ');
      const data = ban ? await api.attGet(day, ban) : { rows: [], closed: OPEN() };
      if (g !== seq) return;
      shown = `check|${day}|${ban}`;
      take(data);
    }
    $('att-state').textContent = '';
  } catch (e) {
    if (g !== seq) return;
    $('att-state').textContent = '불러오지 못했어요. ⋯ 에서 새로고침을 눌러 주세요.';
    toast(e.message);
  }
}
function take(data) {
  rows = data.rows; closed = data.closed;
  if (!rowOf(sel)) sel = null;
  buildGrid();
  draw();
}

// ── 번호판 (번호가 같으면 칸을 다시 만들지 않고 글 · 색만 바꿈: 다시 만들면 누르는 중인 터치가 사라짐) ──
function buildGrid() {
  const have = [...$('att-grid').querySelectorAll('.att-c')].map((b) => b.dataset.no).join();
  if (rows.length && have === rows.map((r) => r.no).join()) return;
  $('att-grid').innerHTML = rows.length ? rows.map((r) => `<button type="button" class="att-c" data-no="${esc(r.no)}"><b>${esc(numOf(r.no))}</b><i></i></button>`).join('')
    : `<p>${ban ? '명단이 없어요. 담임 > 학생에서 명단을 넣어 주세요.' : '볼 수 있는 반이 없어요.'}</p>`;
}
function draw() {
  drawTabs();
  if (view === 'sum') { drawSum(); return; }
  [...$('att-grid').querySelectorAll('.att-c')].forEach((b) => {
    const r = rowOf(b.dataset.no);
    if (!r) return;
    const v = r[slot];
    b.className = `att-c ${v || 'e'}${r.note ? ' n' : ''}${r.no === sel ? ' sel' : ''}`;
    b.querySelector('i').textContent = v === 'o' ? MARK.o : r.name;
    b.setAttribute('aria-label', `${numOf(r.no)}번 ${r.name} ${SLOT[slot]} ${MARK[v] || '확인 전'}${r.note ? ', 사유 있음' : ''}`);
  });
  $('att-grid').classList.toggle('shut', closed[slot]);
  drawNote();
  const left = rows.filter((r) => !r[slot]).length;
  $('att-foot').classList.toggle('hidden', !rows.length);
  $('att-fill').disabled = !left || closed[slot];
  $('att-copy').textContent = `${SLOT[slot]} 빈칸 번호 복사`;
  $('att-close').classList.toggle('hidden', closed[slot]);
  $('att-close').textContent = `${SLOT[slot]} 마감하기`;
  $('att-close').setAttribute('aria-disabled', String(!!left));   // 눌러는 지고 안내를 띄움
  $('att-closed').classList.toggle('hidden', !closed[slot]);
  $('att-closed').querySelector('span').textContent = `${SLOT[slot]} 마감됨`;
}
function drawTabs() {
  const sumView = view === 'sum';
  const list = sumView ? sum.rows : rows;
  $('att-slot').querySelectorAll('button').forEach((b) => {
    const s = b.dataset.slot, n = (v) => list.filter((r) => r[s] === v).length;
    b.classList.toggle('on', s === slot);
    b.setAttribute('aria-pressed', String(s === slot));
    b.innerHTML = `<b>${SLOT[s]}</b>${!sumView && closed[s] ? '<em>마감</em>' : ''}`;
  });
  const c = (v) => list.filter((r) => r[slot] === v).length;
  $('att-stat').innerHTML = `<p><span class="left">남음 ${c('')}</span><span class="o">출석 ${c('o')}</span><span class="x">미출석 ${c('x')}</span></p><small>출석 ${c('o')} · 미출석 ${c('x')} · 미체크 ${c('')}</small>`;
  $('att-slot').querySelectorAll('button').forEach(() => {
  });
}
function drawNote() {
  const r = rowOf(sel), i = $('att-wi');
  $('att-wn').textContent = r ? `${numOf(r.no)}번 ${r.name}` : '사유';
  $('att-ws').textContent = r ? MARK[r[slot]] || '확인 전' : '';
  $('att-ws').className = r ? r[slot] : '';
  $('att-ws').classList.toggle('hidden', !r);
  const locked = !r || noteLocked(r);
  if (i.dataset.no !== (r?.no || '') || !typing()) { i.value = r?.note || ''; i.dataset.no = r?.no || ''; }
  i.disabled = locked;
  i.placeholder = !r ? '번호를 먼저 눌러 주세요' : locked ? '마감돼서 못 바꿔요' : '사유 입력 (없으면 비움)';
  document.querySelectorAll('#att-q button').forEach((b) => { b.disabled = locked; b.classList.toggle('sel', !!r && r.note === b.textContent); });
}

// 칸 하나 저장. 같은 칸은 누른 순서대로 보내고, 실패하면 마지막으로 저장된 값으로 되돌림
function store(no, field, value) {
  const r = rowOf(no), d = day, b = ban, key = `${d}|${no}|${field}`;
  if (!r || r[field] === value) return;
  let p = pending.get(key);
  if (!p) pending.set(key, p = { chain: Promise.resolve(), n: 0, saved: r[field], failed: '' });
  r[field] = value; p.n++; draw();
  p.chain = p.chain.then(() => (field === 'note' ? api.attNote(d, no, value) : api.attMark(d, no, field, value)))
    .then(() => { p.saved = value; p.failed = ''; }, (e) => {
      p.failed = e.message;
      toast(`${md(d)} ${numOf(no)}번 ${field === 'note' ? '사유' : SLOT[field]} 저장 실패: ${e.message}`);
    })
    .then(() => {
      if (--p.n) return;
      pending.delete(key);
      const now = day === d && ban === b && rowOf(no);
      if (p.failed && now) {
        now[field] = p.saved; draw();
        if (p.failed.includes('마감')) setTimeout(load);   // 다른 선생님이 마감함: 다시 읽음
      }
    });
}

// 누르면 다음 상태, 길게 누르면 상태는 그대로 두고 고르기만
let hold = 0, held = false, from = null;
const cell = (e) => e.target.closest('.att-c');
$('att-grid').addEventListener('pointerdown', (e) => {
  const b = cell(e);
  held = false; clearTimeout(hold);
  if (!b) return;
  from = [e.clientX, e.clientY];
  hold = setTimeout(() => { held = true; commit(); sel = b.dataset.no; navigator.vibrate?.(20); draw(); }, 450);
});
$('att-grid').addEventListener('pointermove', (e) => { if (from && Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 10) clearTimeout(hold); });
for (const t of ['pointerup', 'pointercancel', 'pointerleave']) $('att-grid').addEventListener(t, () => clearTimeout(hold));
$('att-grid').addEventListener('contextmenu', (e) => e.preventDefault());
$('att-grid').addEventListener('click', (e) => {
  if (held) { held = false; return; }
  const b = cell(e);
  if (!b) return;
  commit();
  sel = b.dataset.no;
  if (closed[slot]) { draw(); return toast(`${SLOT[slot]} 마감됨. 바꾸려면 [마감 풀기]를 눌러 주세요.`); }
  store(sel, slot, NEXT[rowOf(sel)[slot]]);
  draw();
});

$('att-wi').addEventListener('change', (e) => { const i = e.target; if (i.dataset.no) store(i.dataset.no, 'note', i.value.replace(/\s+/g, ' ').trim()); });
$('att-wi').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.blur(); });
$('att-q').addEventListener('click', (e) => {
  const b = e.target.closest('button'), r = rowOf(sel);
  if (!b || !r || noteLocked(r)) return;
  commit();
  store(r.no, 'note', r.note === b.textContent ? '' : b.textContent);
});

$('att-slot').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-slot]');
  if (!b || b.dataset.slot === slot) return;
  commit(); slot = b.dataset.slot;
  $('att-copybox').classList.add('hidden');
  draw();
});

// 빈칸 모두 미출석 (사유가 있어도 빈칸이면 바꿈). 서버는 그때 빈칸인 칸만 바꿈
$('att-fill').addEventListener('click', async () => {
  commit();
  const g = seq, d = day, b = ban, s = slot;
  $('att-fill').disabled = true;
  try {
    await flush();
    const data = await api.attGet(d, b);   // 다른 선생님이 체크한 것까지 반영해서 셈
    if (g !== seq || s !== slot) return;
    take(data);
    const n = rows.filter((r) => !r[s]).length;
    if (data.closed[s]) return toast(`${SLOT[s]} 마감됨`);
    if (!n) return toast('남은 빈칸이 없어요.');
    if (!confirm(`${md(d)} ${b}반 ${SLOT[s]} 빈칸 ${n}명을 미출석으로 바꿀까요?`)) return;
    const done = await api.attFill(d, b, s);
    toast(`${done}명을 미출석으로 바꿨어요.`);
    const after = await api.attGet(d, b);
    if (g === seq) take(after);
  } catch (e) {
    toast(`저장 실패: ${e.message}`);
  } finally { if (g === seq) draw(); }
});

// ── 마감 · 마감 풀기 ──
async function setClosed(on) {
  commit();
  const g = seq, d = day, b = ban, s = slot;
  try {
    await flush();
    const data = await api.attGet(d, b);
    if (g !== seq || s !== slot) return;
    take(data);
    if (on) {
      const n = rows.filter((r) => !r[s]).length;
      if (n) return toast(`남은 ${n}명을 먼저 확인해 주세요`);
    } else if (!confirm(`${md(d)} ${b}반 ${SLOT[s]} 마감을 풀까요?`)) return;
    await (on ? api.attClose(d, b, s) : api.attReopen(d, b, s));
    const after = await api.attGet(d, b);
    if (g === seq) take(after);
    toast(on ? `${SLOT[s]} 마감했어요.` : '마감을 풀었어요.');
  } catch (e) { toast(e.message); }
}
$('att-close').addEventListener('click', () => setClosed(true));
$('att-reopen').addEventListener('click', () => setClosed(false));

// ── 빈칸 번호 복사: 그 칸이 빈칸이고 사유도 없는 학생만 (이름은 넣지 않음) ──
$('att-copy').addEventListener('click', async () => {
  commit();
  const g = seq, d = day, b = ban, s = slot;
  $('att-copybox').classList.add('hidden');
  let text = null;   // '' = 모두 확인
  // 복사 직전에 다시 읽어 다른 선생님이 체크한 것도 반영. 아이폰은 누른 즉시 복사를 시작해야 해서 약속(Promise)을 넘김
  const ready = flush().then(() => api.attGet(d, b)).then((data) => {
    if (g === seq) take(data);
    const left = data.rows.filter((r) => !r[s] && !r.note.trim()).map((r) => numOf(r.no));
    text = left.length ? `[${md(d)} ${b}반 ${SLOT[s]}] 아직 확인 안 됨: ${left.join(', ')}번` : '';
    if (!text) throw new Error('none');
    return new Blob([text], { type: 'text/plain' });
  });
  try {
    if (window.ClipboardItem && navigator.clipboard?.write) await navigator.clipboard.write([new ClipboardItem({ 'text/plain': ready })]);
    else await ready.then(() => navigator.clipboard.writeText(text));
    toast(`복사했어요. ${text}`);
  } catch {
    try { await ready; } catch (e) { if (text === null) return toast(e.message); }
    if (!text) return toast('모두 확인했습니다');
    $('att-copytext').value = text;
    $('att-copybox').classList.remove('hidden');
    $('att-copytext').focus();
    $('att-copytext').select();
    toast('자동 복사가 안 됐어요. 아래 글을 길게 눌러 복사해 주세요.');
  }
});

// ── 반 자세히 (부장 탭에서 연 것): 한 줄, 누르면 접고 펼침 ──
function drawSum() {
  const bans = [...new Set(sum.rows.map((r) => r.ban))];
  const list = (rs) => rs.map((r) => esc(numOf(r.no))).join(', ') + '번';
  $('att-sum').innerHTML = bans.length ? bans.map((b) => {
    const mine = sum.rows.filter((r) => r.ban === b);
    const x = mine.filter((r) => r[slot] === 'x'), left = mine.filter((r) => !r[slot]), why = mine.filter((r) => r.note);
    const shut = sum.closed.some((c) => c.ban === b && c.slot === slot);
    const line = left.length === mine.length ? '<span class="dim">아직 확인 전</span>'
      : `<span class="${x.length ? 's-x' : 'dim'}">미출석 ${x.length}</span> · <span class="${left.length ? '' : 'dim'}">남음 ${left.length}</span>`;
    const open = openBans.has(b);
    return `<div class="att-ban-row${open ? ' open' : ''}">
      <button type="button" class="att-line" data-ban="${b}" aria-expanded="${open}"><strong>${b}반</strong> · ${line}${shut ? ' <em>마감</em>' : ''}</button>
      ${open ? `<div class="att-detail">
        ${x.length ? `<p class="s-x"><b>미출석</b>${list(x)}</p>` : ''}
        ${left.length ? `<p><b>남음</b>${list(left)}</p>` : ''}
        ${!x.length && !left.length ? '<p>모두 출석</p>' : ''}
        ${why.length ? `<p><b>사유</b>${why.map((r) => `<i>${esc(numOf(r.no))}번 ${esc(r.note)} (${MARK[r[slot]] || '확인 전'})</i>`).join('')}</p>` : ''}
        <button type="button" class="att-go" data-check="${b}">출석 체크</button></div>` : ''}
    </div>`;
  }).join('') : '<p>명단이 없어요.</p>';
}
$('att-sum').addEventListener('click', (e) => {
  const go = e.target.closest('[data-check]'), line = e.target.closest('[data-ban]');
  if (go) { ban = +go.dataset.check; view = 'check'; load(); window.scrollTo(0, 0); return; }
  if (!line) return;
  const b = +line.dataset.ban;
  if (!openBans.delete(b)) openBans.add(b);
  drawSum();
});

// ── ⋯ : 새로고침 · 담임 대리 지정 ──
$('att-more').addEventListener('click', () => {
  commit();
  $('att-px').classList.add('hidden');
  $('att-px').open = false;
  $('att-sheet').showModal();
  drawProxy(seq);
});
$('att-sheet').addEventListener('click', (e) => { if (e.target === $('att-sheet') || e.target.closest('[data-close]')) $('att-sheet').close(); });
$('att-reload').addEventListener('click', async () => { $('att-sheet').close(); await load(); if (!$('att-state').textContent) toast('새로고침했어요.'); });

async function drawProxy(g) {
  const b = ban;
  const can = view === 'check' && !!b && canProxy(b);
  $('att-px').classList.toggle('hidden', !can);
  if (!can) return;
  try {
    const { teachers, list } = await api.attProxyList(b);
    if (g !== seq || b !== ban) return;
    $('att-px-title').textContent = `${b}반 대리 지정`;
    $('att-px-count').textContent = list.length ? `${list.length}명` : '';
    $('att-px-count').classList.toggle('hidden', !list.length);
    const prev = $('att-px-who').value;
    $('att-px-who').innerHTML = '<option value="">담임 선생님 고르기</option>' + teachers.map((t) => `<option value="${esc(t.email)}">${esc(t.name)} (${t.ban}반)</option>`).join('');
    $('att-px-who').value = teachers.some((t) => t.email === prev) ? prev : '';
    if (!$('att-px-from').value || $('att-px-from').value < today()) $('att-px-from').value = $('att-px-to').value = today();
    $('att-px-list').innerHTML = list.map((p) => `<li data-id="${p.id}" data-name="${esc(p.name)}"><span><b>${esc(p.name)}</b> ${md(p.from)}${p.to !== p.from ? `~${md(p.to)}` : ''}</span><button type="button" class="danger">취소</button></li>`).join('')
      || '<li class="muted">지정한 선생님이 없어요.</li>';
  } catch (e) { if (g === seq) toast(e.message); }
}
$('att-px-from').addEventListener('change', () => { if ($('att-px-to').value < $('att-px-from').value) $('att-px-to').value = $('att-px-from').value; });
$('att-px-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const who = $('att-px-who').value, a = $('att-px-from').value, z = $('att-px-to').value;
  if (!who) return toast('대리할 담임 선생님을 골라 주세요.');
  if (!a || !z) return toast('시작일과 끝나는 날을 골라 주세요.');
  $('att-px-add').disabled = true;
  try {
    await api.attProxyAdd(ban, who, a, z);
    $('att-px-who').value = '';
    await drawProxy(seq);
    toast('대리를 지정했어요.');
  } catch (x) { toast(x.message); }
  $('att-px-add').disabled = false;
});
$('att-px-list').addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const li = b.closest('li');
  if (!confirm(`${li.dataset.name} 선생님의 대리 지정을 취소할까요?`)) return;
  b.disabled = true;
  try { await api.attProxyRemove(+li.dataset.id); await drawProxy(seq); toast('취소했어요.'); }
  catch (x) { toast(x.message); b.disabled = false; }
});

// ── 왼쪽 위 화살표 · 날짜 · 반 ──
$('att-back').addEventListener('click', () => {
  commit();
  if (!fromBoss) { document.querySelector(`#cls-seg [data-sub="${lastSub}"]`).click(); return; }
  if (view === 'sum') { go('boss'); return; }
  if (ban !== only) { only = ban; openBans.clear(); openBans.add(ban); }
  view = 'sum'; load();
});
function setDay(d) {
  commit();
  day = d || today();
  follow = day === today();
  load();
}
$('att-date').addEventListener('change', () => setDay($('att-date').value));
$('att-date').addEventListener('click', (e) => { try { e.target.showPicker(); } catch { /* 지원 안 하면 기본 동작 */ } });
$('att-prev').addEventListener('click', () => setDay(addDays(day, -1)));
$('att-next').addEventListener('click', () => setDay(addDays(day, 1)));
$('att-today').addEventListener('click', () => setDay(today()));
$('att-ban').addEventListener('change', () => { commit(); ban = +$('att-ban').value; load(); });
// 아래 탭을 누르거나 부장 탭으로 돌아갈 때 (부장 탭에서 여는 openBanDetail 은 옮긴 뒤에 출석을 누름)
window.addEventListener('eum-page', () => { if (!$('att').classList.contains('hidden')) leave(); });
// 다른 앱에 갔다 오면 새로 읽음 (쓰던 사유는 먼저 저장)
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') commit(); else if (active() && !typing() && !$('att-sheet').open) load();
});
