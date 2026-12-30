// 지원 현황: 반마다 '누군가 지원한' 대학 · 전형 목록만 (이름 · 학과 · 인원 수는 읽지 않고, 학번은 반만 알아낸 뒤 버림, 099).
// 담임은 자기 반 것만, 부장 · 관리자 · 진학 담당은 모든 반 것을 서버가 줌.
// 대학별 일정과 맞춰 '일정' 탭에 알림. 학생 · 칠판 화면에는 없음.
import { api, classCount } from './api.js?v=27';
import { esc } from '../../js/grade.js';
import { xlsxFileProblem, readXlsxSheets, buildXlsx } from './xlsx.js?v=8';
import { xrow, fillRows } from './rows.js?v=5';
import { unmatched, applies, univPart } from './univ.js?v=4';
import { weekday, dayCount } from './schedule.js?v=5';

const $ = (id) => document.getElementById(id);
let me = null, toast = () => {}, gen = 0;
let data = null;            // { grade, canManage, at, items: [{ban, univ, track}] } · 서버에 기능이 없으면 null
let adm = [], today = '';   // 입시 안내 (schedule-admin 이 넘겨 줌)

export function initApps(staff, showToast) {
  me = staff; toast = showToast; gen++;
  load().catch((e) => toast(e.message));
}
export function clearApps() {
  gen++; me = null; data = null; adm = []; today = '';
  closeDialog();
  $('dlg-app').close();
  draw();
}
export function setAppsDays(items, day) { adm = items; today = day; draw(); }
async function load() {
  const g = gen, res = await api.applyList();
  if (g !== gen) return;
  data = res; draw();
}
window.addEventListener('eum-page', (e) => {
  if (me && (e.detail === 'events' || e.detail === 'admission')) load().catch((x) => toast(x.message));
});

// ── '일정' 탭(그리는 것은 schedule-admin) · '진학' 탭 관리 칸 ──
export const KIND_NAMES = { '1단계 합격자 발표': '1단계 발표', '최초 합격자 발표': '최초 합격 발표', 논술고사: '논술' };
const md = (d) => `${+d.slice(5, 7)}.${+d.slice(8)} (${weekday(d)})`;
const stateOf = (x) => { const n = dayCount(today, x.date); return (x.end || x.date) < today ? '지남' : n < 0 ? '진행 중' : n === 0 ? '오늘' : 'D-' + n; };
// 지원한 곳의 대학별 일정 [{ x, list }], 날짜순
export function appRows() {
  const items = data?.items || [];
  return !items.length ? [] : adm.filter((x) => x.category === '대학별' && x.date)
    .map((x) => ({ x, list: items.filter((a) => applies(x.title, a)) })).filter((r) => r.list.length)
    .sort((a, b) => a.x.date.localeCompare(b.x.date) || a.x.title.localeCompare(b.x.title, 'ko'));
}
// 자기 반 것만 받는 교사인가 (알림 글에 '우리 반')
export const ownOnly = () => !!data && !data.canManage;
const bansOf = (list) => [...new Set(list.map((a) => a.ban).filter(Boolean))].sort((a, b) => a - b);
export function appLi(r) {
  const bans = bansOf(r.list), ours = bans.includes(me?.ban);
  const who = ownOnly() ? '우리 반' : bans.map((b) => `${b}반`).join(' · ');
  const n = dayCount(today, r.x.date), end = r.x.end || r.x.date;
  const tracks = [...new Set(r.list.map((a) => a.track).filter(Boolean))];
  return xrow({ id: r.x.id, title: r.x.title, sub: `${md(r.x.date)} · ${stateOf(r.x)}${who && !ownOnly() ? ` · ${who}` : ''}`, badge: ours ? '우리 반' : '지원 있음', hot: n <= 0 && end >= today,
    body: `<p class="small">${who ? who + '에 ' : ''}지원한 학생이 있어요. 발표 · 안내 내용을 살펴봐 주세요.</p>${tracks.length ? `<p class="muted small">지원 전형: ${esc(tracks.join(', '))}</p>` : ''}${r.x.text ? `<p class="small">${esc(r.x.text)}</p>` : ''}` });
}
const univCount = (items) => new Set(items.map((a) => a.univ)).size;
function draw() {
  const items = data?.items || [];
  window.dispatchEvent(new Event('eum-apps'));
  $('ap-admin').classList.toggle('hidden', !data?.canManage);
  if (!data?.canManage) { $('ap-miss-list').textContent = ''; return; }
  $('ap-status').textContent = items.length ? `${data.grade}학년 지원 대학 ${univCount(items)}곳${data.at ? ` (${data.at} 올림)` : ''}` : '올린 지원 현황이 없습니다.';
  $('ap-clear').classList.toggle('hidden', !items.length);
  const miss = unmatched(items, adm.filter((x) => x.category === '대학별').map((x) => x.title));
  $('ap-miss').classList.toggle('hidden', !miss.length);
  $('ap-miss').querySelector('summary').textContent = `맞는 일정이 없는 대학 ${miss.length}곳`;
  $('ap-miss-list').textContent = miss.join(', ');
}
$('ap-clear').addEventListener('click', async () => {
  if (!confirm('올린 지원 현황을 모두 지울까요? 되돌릴 수 없습니다.')) return;
  const b = $('ap-clear');
  b.disabled = true;
  try { await api.applyClear(); toast('지원 현황을 지웠어요.'); await load(); } catch (e) { toast(e.message); }
  b.disabled = false;
});

// ── 올리기 창 ──
// [칸, 화면 이름, 머리글 후보 (앞의 것부터)]. 읽는 칸은 이 셋뿐. 반 칸이 없으면 학번에서 반만 알아냄
const FIELDS = [
  ['ban', '반', [/^(반|학급|반명|학급명|소속반)$/, /^(학년반|학년\/반|학년-반)$/, /^(학번|학생번호)$/]],
  ['univ', '대학', [/^(대학명|대학교명|지원대학)/, /^(대학|대학교)$/]],
  ['track', '전형', [/^(전형명|전형명칭|세부전형)/, /^(전형|지원전형)$/, /^전형/]],
];
let grid = null, ready = null, seq = 0;   // grid: 읽은 표 (창을 닫으면 버림)
const cell = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const colName = (i) => (i >= 26 ? String.fromCharCode(64 + Math.floor(i / 26)) : '') + String.fromCharCode(65 + (i % 26));
function findCols(row) {
  const cols = {}, used = new Set();
  for (const [key, , res] of FIELDS) {
    for (const re of res) {
      const i = row.findIndex((v, c) => !used.has(c) && cell(v).replace(/ /g, '').length <= 12 && re.test(cell(v).replace(/ /g, '')));
      if (i >= 0) { cols[key] = i; used.add(i); break; }
    }
  }
  return cols;
}
function findHead() {
  let best = 0, score = -1;
  grid.slice(0, 20).forEach((r, i) => { const c = findCols(r.cells), n = Object.keys(c).length + ('univ' in c ? 1 : 0); if (n > score) { best = i; score = n; } });
  return best;
}
function drawMap(head, cols) {
  const row = grid[head].cells, width = Math.max(...grid.slice(head, head + 6).map((r) => r.cells.length));
  const opts = Array.from({ length: width }, (_, i) => `<option value="${i}">${colName(i)}열 · ${esc(cell(row[i]).slice(0, 12) || '(빈 칸)')}</option>`).join('');
  $('ap-map').innerHTML = `<label class="mini"><span>제목 줄</span><select data-head>${grid.slice(0, 20).map((r, i) => `<option value="${i}">${r.n}번째 줄</option>`).join('')}</select></label>`
    + FIELDS.map(([key, label]) => `<label class="mini"><span>${label}</span><select data-col="${key}"><option value="">없음</option>${opts}</select></label>`).join('');
  $('ap-map').querySelector('[data-head]').value = String(head);
  for (const s of $('ap-map').querySelectorAll('[data-col]')) s.value = cols[s.dataset.col] ?? '';
}
// 3 · 03 · 3반 · 3학년 5반 · 3-5 · 3-5-12 · 30512(학번) → 반. 못 읽으면 0
function banOf(text) {
  const s = text.replace(/\s/g, '');
  const m = /(\d{1,2})반/.exec(s) || /^(?:0?\d)-(\d{1,2})(?:-\d{1,2})?$/.exec(s) || /^\d(\d{2})\d{2}$/.exec(s) || /^(\d{1,2})$/.exec(s);
  return m ? +m[1] : 0;
}
function toRow(cells, cols) {
  const get = (k) => (cols[k] === undefined ? '' : cell(cells[cols[k]]));
  const x = { ban: banOf(get('ban')), univ: get('univ'), track: get('track') };
  const error = !x.ban ? '반을 읽지 못함' : x.ban > classCount ? `${x.ban}반은 없는 반` : x.univ.length > 40 ? '대학 이름이 너무 김' : x.track.length > 60 ? '전형 글이 너무 김' : '';
  return { x, empty: !x.univ, error };
}
function preview() {
  ready = null;
  const head = +$('ap-map').querySelector('[data-head]').value;
  const cols = {};
  for (const s of $('ap-map').querySelectorAll('[data-col]')) if (s.value !== '') cols[s.dataset.col] = +s.value;
  const lacks = [cols.ban === undefined && '반', cols.univ === undefined && '대학'].filter(Boolean);
  $('ap-save').classList.add('hidden');
  $('ap-pre').innerHTML = '';
  if (lacks.length) { $('ap-map-box').open = true; $('ap-sum').textContent = `${lacks.join(', ')} 칸을 골라 주세요.`; return; }
  const seen = new Set(), rows = [], bad = [];
  for (const r of grid.slice(head + 1)) {
    const v = toRow(r.cells, cols);
    if (v.empty) continue;
    if (v.error) { bad.push(`${r.n}번째 줄: ${v.error}`); continue; }
    const key = Object.values(v.x).join('|');
    if (!seen.has(key)) { seen.add(key); rows.push(v.x); }
  }
  rows.sort((p, q) => p.ban - q.ban || p.univ.localeCompare(q.univ, 'ko') || p.track.localeCompare(q.track, 'ko'));
  $('ap-sum').textContent = `${bansOf(rows).map((b) => b + '반').join(' · ') || '읽은 반 없음'} / 대학 ${univCount(rows)}곳 · 모두 ${rows.length}가지${bad.length ? ` · 못 읽어 빼는 줄 ${bad.length}개` : ''}`;
  $('ap-pre').innerHTML = bad.slice(0, 5).map((t) => `<div class="prev-row bad"><span>${esc(t)}</span></div>`).join('')
    + rows.slice(0, 8).map((x) => `<div class="prev-row"><b>${x.ban}반 ${esc(x.univ)}</b><span>${esc(x.track)}</span></div>`).join('')
    + (rows.length > 8 ? `<p class="muted small">외 ${rows.length - 8}가지</p>` : '');
  if (!rows.length) return;
  if (rows.length > 5000) { $('ap-sum').textContent = '한 번에 5000건까지 저장할 수 있어요.'; return; }
  ready = rows;
  $('ap-save').textContent = `${rows.length}가지 저장`;
  $('ap-save').classList.remove('hidden');
}
function closeDialog() {
  seq++; grid = null; ready = null;
  $('ap-file').value = ''; $('ap-map').innerHTML = ''; $('ap-pre').innerHTML = ''; $('ap-sum').textContent = ''; $('ap-link').innerHTML = '';
  $('ap-map-box').classList.add('hidden'); $('ap-map-box').open = false; $('ap-save').classList.add('hidden'); $('ap-save').disabled = false;
}
$('dlg-app').addEventListener('close', closeDialog);
$('ap-open').addEventListener('click', () => { closeDialog(); $('dlg-app').showModal(); });
$('ap-close').addEventListener('click', () => $('dlg-app').close());
$('ap-pick').addEventListener('click', () => { $('ap-file').value = ''; $('ap-file').click(); });
$('ap-map').addEventListener('change', (e) => {
  if (e.target.dataset.head !== undefined) { const h = +e.target.value; drawMap(h, findCols(grid[h].cells)); }
  preview();
});
$('ap-file').addEventListener('change', async () => {
  const file = $('ap-file').files?.[0];
  if (!file) return;
  closeDialog();
  const mine = seq;
  const stop = (m) => { if (mine === seq) { $('ap-sum').textContent = m; toast(m); } };
  const problem = xlsxFileProblem(file, 5 * 1048576);
  if (problem) return stop(problem);
  try {
    const found = await readXlsxSheets(await file.arrayBuffer(),
      (rows) => (rows.length > 1 ? rows.slice(0, 6000).map((r) => ({ n: r.n, cells: Array.from(r.cells, (c) => (c ? c.value : '')) })) : null),
      '내용이 있는 시트를 찾지 못했습니다.');
    if (mine !== seq) return;
    grid = found[0].rows;
    const head = findHead(), cols = findCols(grid[head].cells);
    drawMap(head, cols);
    $('ap-map-box').classList.remove('hidden');
    preview();
  } catch (err) { stop(err && err.friendly ? err.message : '엑셀 파일(.xlsx)을 읽지 못했습니다. 엑셀에서 다시 저장해 올려 주세요.'); }
});
$('ap-save').addEventListener('click', async () => {
  if (!ready) return;
  if (data.items.length && !confirm('지금 저장된 지원 현황을 이 파일 내용으로 모두 바꿀까요?')) return;
  const g = gen, b = $('ap-save');
  b.disabled = true;
  try {
    const res = await api.applySave(ready);
    if (g !== gen) return;
    toast(`지원 대학 ${res.saved}가지를 저장했습니다.`);
    $('dlg-app').close();
    await load();
  } catch (e) { toast(e.message); b.disabled = false; }
});
// 가짜 예시 파일
$('ap-sample').addEventListener('click', () => {
  const list = [['1', '충남대학교', '학생부종합'], ['1', '한밭대학교', '학생부교과'], ['2', '건국대', '논술'], ['2', '충남대학교', '학생부종합'], ['3', '건국대학교(서울캠퍼스)', '학생부교과'], ['3', '우송대학교', '일반']];
  const rows = [[['지원 현황 예시 (가짜)', 1]], [['반 · 대학 · 전형 칸만 읽습니다. 번호 · 이름 칸은 지우고 올려 주세요.', 2]],
    ['반', '대학명', '전형명'].map((h) => [h, 3]), ...list.map((r) => r.map((v) => [v, 4]))];
  const url = URL.createObjectURL(new Blob([buildXlsx([{ name: '지원 현황', widths: [8, 28, 18], head: 3, rows, colStyle: 9 }])], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const link = document.createElement('a');
  link.className = 'abtn wide'; link.textContent = '안 받아지면 여기를 누르세요'; link.href = url; link.download = '지원현황_예시.xlsx';
  $('ap-link').replaceChildren(link); link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
});
