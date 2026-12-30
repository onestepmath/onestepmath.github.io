// 전자칠판 상태 (103): 윗줄의 '우리 반 칠판' 마크와 눌렀을 때 창. 부장 탭(boss.js)의 반 창도 같이 씀.
// 앱이 보이는 동안만 1분마다 읽음 (담당 반이 있으면 어느 탭에서든, 담당 반 없는 부장은 부장 탭에서만)
import { api } from './api.js?v=26';
import { toast } from './nav.js?v=28';
import { openBig } from './board-admin.js?v=35';

const $ = (id) => document.getElementById(id);
const FRESH = 3 * 60000;   // 3분 안에 온 신호만 지금 상태로
let me = null, page = '', timer = null, seq = 0;
let data = { res: null, failed: false, missing: false };
let shown = 0;   // 창에 띄운 반
let mine = true; // 창이 머리 마크에서 열린 것인지
const subs = new Set();

// 색 = 접속, 모양 = 전체화면
const G = '#23804a', R = '#c5281c', GR = '#7d7f87';
const svg = (c, x) => `<svg class="bd-svg" viewBox="0 0 32 26" aria-hidden="true" fill="none" stroke="${c}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 20v4M10 24.6h12"/>${x}</svg>`;
const screen = (fill) => `<rect x="2" y="1.6" width="28" height="18.4" rx="2" fill="${fill}"/>`;
const CROSS = '<path d="M11.8 6.6l8.4 8.4M20.2 6.6l-8.4 8.4" stroke-width="2.8"/>';
export const ICON = {
  full: svg(G, screen(G)),
  on: svg(G, `${screen('#fff')}<rect x="6" y="9.2" width="11" height="7" rx=".6" fill="${G}" stroke="none"/>`),
  off: svg(R, screen('#fff') + CROSS),
  rest: svg(GR, screen('#fff') + CROSS),
  fail: svg(GR, `${screen('#fff')}<path d="M13 8.2a3.1 3.1 0 1 1 4.4 2.8c-1 .5-1.4 1-1.4 2" stroke-width="2.6"/><path d="M16 16.4h.01" stroke-width="3.2"/>`),
};
const LABEL = { full: '전체화면', on: '켜짐 · 전체화면 아님', off: '꺼짐', rest: '꺼짐', fail: '확인하지 못했어요' };
export const SHORT = { full: '전체', on: '창', off: '꺼짐', rest: '꺼짐', fail: '확인 실패' };

const kst = (t) => new Date(t + 9 * 3600000);
// 평일 08:00~17:00(한국)
const schoolTime = (now) => { const d = kst(now), day = d.getUTCDay(), h = d.getUTCHours(); return day > 0 && day < 6 && h >= 8 && h < 17; };
// 마지막 신호 때: '오늘 16:40' · '어제 16:40' · '12/3 16:40'
function when(v, now) {
  if (!v) return '기록 없음';
  const d = kst(Date.parse(v)), days = Math.floor(kst(now).getTime() / 86400000) - Math.floor(d.getTime() / 86400000);
  const day = days === 0 ? '오늘' : days === 1 ? '어제' : `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
  return `${day} ${d.toISOString().slice(11, 16)}`;
}
// 그 반의 지금 상태. 시각 비교는 서버가 준 지금 시각으로. 읽은 값이 없으면 null
export function stateOf(ban) {
  if (data.failed) return { kind: 'fail', label: LABEL.fail, seen: '–', full: '–', out: false };
  const row = data.res?.bans.find((r) => r.ban === ban);
  if (!row) return null;
  const now = Date.parse(data.res.now), fresh = (v) => !!v && now - Date.parse(v) < FRESH, out = !schoolTime(now);
  const kind = fresh(row.full_at) ? 'full' : fresh(row.seen_at) ? 'on' : out ? 'rest' : 'off';
  return { kind, label: LABEL[kind], seen: when(row.seen_at, now), full: when(row.full_at, now), out };
}
export const boardData = () => data;
export const onBoard = (fn) => subs.add(fn);

const TIP = {
  full: '지금 교실 칠판이 전체화면으로 켜져 있어요.',
  on: '교실 칠판에서 [전체 화면]을 누르면 돼요.',
  off: '교실 칠판의 전원과 인터넷을 확인해 주세요.',
  rest: '평일 8시~17시 밖이라 꺼져 있어도 괜찮아요.',
  fail: '인터넷을 확인하고 [다시 확인]을 눌러 주세요.',
};
const SUB = { full: '전체 화면으로 켜져 있음', on: '창으로 켜져 있음', off: '칠판이 꺼졌거나 인터넷이 끊김', rest: '수업 시간 밖', fail: '인터넷 연결을 확인해 주세요' };

function draw() {
  const s = me?.ban && !data.missing ? stateOf(me.ban) : null;
  const mark = $('bd-mark');
  mark.classList.toggle('hidden', !s);
  if (s) {
    mark.innerHTML = ICON[s.kind];
    mark.setAttribute('aria-label', `우리 반 칠판: ${s.label}${s.kind === 'rest' ? ' (수업 시간 밖)' : ''}`);
  }
  if ($('dlg-bd').open) drawBox();
  subs.forEach((fn) => fn());
}
function drawBox() {
  const s = stateOf(shown);
  if (!s) { $('dlg-bd').close(); return; }
  $('bd-ic').innerHTML = ICON[s.kind];
  $('bd-title').textContent = mine ? s.label : `${shown}반 · ${s.label}`;
  $('bd-sub').textContent = mine ? '우리 반 칠판' : SUB[s.kind];
  $('bd-seen').textContent = s.seen;
  $('bd-last').textContent = s.full;
  $('bd-tip').textContent = TIP[s.kind];
  $('bd-view').textContent = mine ? '칠판 미리보기' : `${shown}반 칠판 미리보기`;
}
// head: 머리 마크에서(위에 뜸), 아니면 부장 탭의 반 칸에서(아래에 뜸)
export function openBoard(ban, head = false) {
  if (!stateOf(ban)) return;
  shown = ban; mine = head;
  const d = $('dlg-bd');
  d.classList.toggle('top', head);
  drawBox();
  d.showModal();
}

async function load() {
  if (!me || document.hidden) return;
  const g = ++seq;
  try {
    const res = await api.boardStates();
    if (g !== seq || !me) return;
    data = { res, failed: false, missing: !res };   // res 없음 = DB 에 아직 없음
  } catch {
    if (g !== seq || !me) return;
    data = { res: null, failed: true, missing: false };   // 옛 상태를 지금 것처럼 두지 않음
  }
  draw();
}
// 읽기 시작 · 멈춤
function watch() {
  const want = !!me && !document.hidden && (!!me.ban || page === 'boss');
  if (!want) { clearInterval(timer); timer = null; return; }
  if (timer) return;
  load();
  timer = setInterval(load, 60000);
}

window.addEventListener('eum-page', (e) => {
  page = e.detail;
  const running = !!timer;
  watch();
  if (running && page === 'boss') load();   // 부장 탭에 들어오면 바로 새로
});
document.addEventListener('visibilitychange', watch);

$('bd-mark').addEventListener('click', () => openBoard(me.ban, true));
$('dlg-bd').addEventListener('click', (e) => { if (e.target === $('dlg-bd') || e.target.closest('#bd-close')) $('dlg-bd').close(); });
$('bd-view').addEventListener('click', () => { $('dlg-bd').close(); openBig(shown); });
$('bd-again').addEventListener('click', async () => {
  const b = $('bd-again');
  b.disabled = true;
  await load();
  b.disabled = false;
  if (me && !data.failed) toast('새로 확인했어요.');
});
$('bd-leg').innerHTML = [['full', '전체화면'], ['on', '창'], ['off', '꺼짐']].map(([k, t]) => `<span>${ICON[k]}${t}</span>`).join('');

export function initBoardState(staff) {
  if (me && (me.email !== staff.email || me.ban !== staff.ban)) data = { res: null, failed: false, missing: false };
  me = staff;
  draw();
  watch();
}
export function clearBoardState() {
  me = null;
  seq++;
  data = { res: null, failed: false, missing: false };
  watch();
  if ($('dlg-bd').open) $('dlg-bd').close();
  $('bd-mark').innerHTML = '';
  draw();
}
