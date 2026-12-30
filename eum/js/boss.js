// 부장 탭 (부장 · 관리자): 전자칠판 전 반 · 외부활동 날의 오늘 출석 · 바로 가기 세 줄
import { api, classCount } from './api.js?v=28';
import { go, toast } from './nav.js?v=34';
import { SHORT, stateOf, boardData, onBoard, openBoard } from './board-state.js?v=15';
import { openBanDetail } from './attend.js?v=16';

const $ = (id) => document.getElementById(id);
// 출석 칸이 뜨는 조건: 오늘 어느 한 반이라도 조회 또는 종례에서 이 수 이상 체크(출석 · 미출석)했거나, 마감함
const ATT_MIN = 10;
const SLOT = { am: '조회', pm: '종례' };
let me = null, page = '', timer = null, seq = 0, attSeq = 0, waiting = async () => 0;
let att = null, slot = 'am';

const today = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
const bans = () => Array.from({ length: classCount }, (_, i) => i + 1);
const nowSlot = () => (new Date(Date.now() + 9 * 3600000).getUTCHours() < 12 ? 'am' : 'pm');
const active = () => !!me && page === 'boss' && !document.hidden;

function drawBoard() {
  const data = boardData();
  const list = data.missing ? [] : bans().map((b) => ({ ban: b, s: stateOf(b) })).filter((x) => x.s);
  $('bs-board').classList.toggle('hidden', !list.length);
  const n = (...kinds) => list.filter((x) => kinds.includes(x.s.kind)).length;
  $('bs-sum').innerHTML = !list.length ? '' : data.failed ? '확인하지 못했어요'
    : `전체 ${list.length}개 반 · 접속 <b>${n('full', 'on')}</b> · 미접속 <b>${n('off', 'rest')}</b>`;
  $('bs-bans').innerHTML = list.map(({ ban, s }) => `<button type="button" class="bs-t ${s.kind}" data-ban="${ban}" aria-label="${ban}반 칠판 ${s.label}"><b>${ban}반</b><span><i aria-hidden="true"></i>${{ full: '접속', on: '창', off: '미접속', rest: '미접속' }[s.kind] || SHORT[s.kind]}</span></button>`).join('');
}

// 조건이 안 차면 칸 자체를 안 보임 (실수로 몇 개 누른 것으로는 안 뜸)
const needed = (sum) => sum.closed.some((c) => c.ban <= classCount)
  || bans().some((b) => ['am', 'pm'].some((k) => sum.rows.filter((r) => r.ban === b && r[k]).length >= ATT_MIN));
function drawAtt() {
  const show = !!att && needed(att);
  $('bs-att').classList.toggle('hidden', !show);
  if (!show) { $('bs-att-bans').innerHTML = ''; return; }
  $('bs-slot').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.slot === slot)));
  $('bs-x').textContent = att.rows.filter((r) => r[slot] === 'x').length;
  $('bs-att-bans').innerHTML = bans().map((b) => {
    const mine = att.rows.filter((r) => r.ban === b), left = mine.filter((r) => !r[slot]).length, x = mine.filter((r) => r[slot] === 'x').length;
    const shut = att.closed.some((c) => c.ban === b && c.slot === slot), none = !mine.length || (!shut && left === mine.length);
    const state = !mine.length ? '명단 없음' : shut ? '마감' : none ? '확인 전' : `남음 ${left}`;
    return `<button type="button" class="bs-t" data-ban="${b}" aria-label="${b}반 ${SLOT[slot]} ${none ? '' : `미출석 ${x}명 `}${state}"><b>${b}반</b><em class="${none ? 'none' : x ? 'x' : ''}">${none ? '–' : x}</em><span>${state}</span></button>`;
  }).join('');
}

async function loadAtt() {
  if (!active()) return;
  const g = ++attSeq;
  try {
    const got = await api.attSummary(today());
    if (g !== attSeq || !me) return;
    att = got;
  } catch (e) {
    if (g !== attSeq || !me) return;
    att = null;   // 옛 출석을 지금 것처럼 두지 않음
    toast(e.message);
  }
  drawAtt();
}

const line = (id, text, hot = false) => { const el = $(id); el.textContent = text; el.classList.toggle('hot', hot); };
async function loadLines() {
  const g = seq, ok = (id, work) => work().catch(() => { if (g === seq) line(id, '확인하지 못했어요'); });
  ok('bs-wait', async () => {
    const n = await waiting();
    if (g === seq) line('bs-wait', n ? `${n}명 대기` : '없음', !!n);
  });
  ok('bs-join', async () => {
    const [n, until] = await Promise.all([api.joinedCount(), api.studentSignupWindow()]);
    if (g === seq) line('bs-join', `가입 ${n}명 · ${until && Date.parse(until) > Date.now() ? '받는 중' : '닫힘'}`);
  });
  ok('bs-apply', async () => {
    const [rc, fm] = await Promise.all([api.listRecruits(), api.listForms()]);
    if (g !== seq) return;
    const open = [...rc.items, ...fm.items].filter((x) => !x.closed && !(x.date && x.date < rc.today));
    const next = open.map((x) => x.date).filter(Boolean).sort()[0];
    line('bs-apply', open.length ? `${open.length}개${next ? ` · 가까운 마감 ${+next.slice(5, 7)}/${+next.slice(8)}` : ''}` : '없음');
  });
}

function load() {
  if (!active()) return;
  loadAtt();
  loadLines();
}
// 부장 탭이 보이는 동안 출석은 1분마다 (칠판은 board-state.js 가 읽음)
function watch() {
  clearInterval(timer);
  timer = null;
  if (!active()) return;
  load();
  timer = setInterval(loadAtt, 60000);
}
window.addEventListener('eum-page', (e) => { page = e.detail; watch(); });
document.addEventListener('visibilitychange', watch);
onBoard(drawBoard);

$('bs-bans').addEventListener('click', (e) => { const b = e.target.closest('[data-ban]'); if (b) openBoard(+b.dataset.ban); });
$('bs-att-bans').addEventListener('click', (e) => { const b = e.target.closest('[data-ban]'); if (b) openBanDetail(+b.dataset.ban, slot); });
$('bs-slot').addEventListener('click', (e) => { const b = e.target.closest('[data-slot]'); if (b) { slot = b.dataset.slot; drawAtt(); } });
$('bs-go').addEventListener('click', (e) => {
  const to = e.target.closest('[data-to]')?.dataset.to;
  if (to === 'wait') { go('settings', 'boss'); $('signup-list').closest('section').scrollIntoView({ block: 'center' }); }
  if (to === 'join') { go('class', 'boss'); $('seg-roster').click(); }
  if (to === 'apply') go('signup', 'boss');
});

// waitingCount: 교사 승인 대기 수를 새로 읽어 돌려주는 함수
export function initBoss(staff, waitingCount) {
  if (me?.email !== staff.email) slot = nowSlot();
  me = staff; waiting = waitingCount; seq++;
  watch();
}
export function clearBoss() {
  me = null; att = null; seq++; attSeq++;
  watch();
  for (const id of ['bs-wait', 'bs-join', 'bs-apply']) line(id, '');
  drawAtt();
  $('bs-bans').innerHTML = '';
  $('bs-board').classList.add('hidden');
}
