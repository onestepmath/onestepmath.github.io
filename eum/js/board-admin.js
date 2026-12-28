// 이음 교사 화면 '전자칠판 공지': 공지·종례 · 영상 · 칠판(디자인 · 시간표 · 미리보기)
// 원본 학년부앱 Teacher.html 의 같은 화면을 옮긴 것. 권한 확인은 서버(081)에서 다시 합니다.
import { api, isDemo, classCount, noticeImage } from './api.js?v=13';
import { esc } from '../../js/grade.js';
import { createSheet, watchSheet, addDays, dayLabel } from './sheet.js?v=5';
import { parseLink, dayCount } from './schedule.js?v=3';
import { xlsxFileProblem, readXlsxSheets, pickTimetable, findStudentNo, timetableTemplate, XLSX_BYTES_MAX } from './xlsx.js?v=4';

const $ = (id) => document.getElementById(id);
const THEMES = [['v5', '벚꽃 캠퍼스'], ['v1', '수채화 캠퍼스'], ['v2', '새벽 하늘'], ['v3', '밤 칠판 별자리'], ['v4', '종이와 연필'], ['v6', '바다 수평선'],
  ['y1', '그라데이션'], ['y2', '네온 밤 도시'], ['y3', '파스텔 캐릭터'], ['y4', '볼드 포스터'], ['y5', '단색']];
const COLORS = [['sky', '하늘', '#d6e8f7'], ['cream', '크림', '#f3ecdd'], ['mint', '민트', '#d5efe2'], ['lavender', '라벤더', '#e4ddf6'],
  ['pink', '핑크', '#f9dbe3'], ['navy', '남색', '#17223f'], ['forest', '숲', '#16352c'], ['charcoal', '먹색', '#222429']];

let me = null, toast = () => {};
let gen = 0;   // 로그아웃 · 다시 그리기 뒤 늦게 온 답은 버림
const isHead = () => me.role === '관리자' || me.role === '부장';
const canEdit = (ban) => isHead() || (me.role === '담임' && !!me.ban && ban === me.ban);
const myBans = (withAll) => (isHead() ? Array.from({ length: classCount + (withAll ? 1 : 0) }, (_, i) => i + (withAll ? 0 : 1))
  : me.role === '담임' && me.ban ? [me.ban] : []);
const options = (sel, bans, all) => {
  const prev = sel.value;
  sel.innerHTML = bans.map((b) => `<option value="${b}">${b ? b + '반' : all}</option>`).join('');
  if (bans.map(String).includes(prev)) sel.value = prev;
};
const fail = (e) => toast(e.message);

export function initBoard(staff, showToast) {
  me = staff; toast = showToast; gen++;
  const bans = myBans(true);
  options($('vd-ban'), bans, '모든 반');
  $('vd-form').classList.toggle('hidden', !bans.length);
  document.querySelectorAll('#board-card [data-panel="video"] .readonly').forEach((p) => p.classList.toggle('hidden', !!bans.length));
  // 종례 · 공지의 대상: 부장은 공통 + 모든 반, 그 밖은 공통 + 내 반 (고치기는 서버가 정함)
  const view = isHead() ? bans : me.ban ? [0, me.ban] : [0];
  options($('nt-ban'), view, '공통');
  if (!sheet.dirty()) {
    if (!isHead() && me.ban) $('nt-ban').value = String(me.ban);
    ntBan = +$('nt-ban').value;
    const g = gen;
    api.expireImages().catch(() => {}).then(() => { if (g === gen) loadNotices().catch(fail); });   // 기간 지난 사진 정리
  }
  options($('cl-ban'), Array.from({ length: classCount }, (_, i) => i + 1), '');
  if (!cleanSheet.dirty() && me.ban && me.ban <= classCount) $('cl-ban').value = String(me.ban);
  if (!cleanSheet.dirty()) { clBan = +$('cl-ban').value; cleanSheet.clear(); }
  showTab(tab);
  renderLinks();
}
export function clearBoard() {
  gen++; me = null;
  for (const id of ['vd-list', 'link-list', 'theme-grid', 'theme-colors', 'nt-ban', 'cl-ban', 'vd-ban', 'theme-ban']) $(id).innerHTML = '';
  settings = null; tab = 'closing'; ntKind = '종례';
  sheet.clear(); cleanSheet.clear(); jhSheet.clear();
  $('nt-day').value = ''; $('vd-url').value = ''; $('vd-title').value = '';
  closeBig(); clearTt();
}

// ── 작은 탭 ──
let tab = 'closing';
const KIND = { closing: '종례', notice: '공지' };
function showTab(name) {
  if (me && KIND[name] && KIND[name] !== ntKind) {
    if (!discard()) return;
    ntKind = KIND[name];
    sheet.clear();
    loadNotices().catch(fail);
  }
  tab = name;
  const panel = KIND[name] ? 'notice' : name;
  document.querySelectorAll('#board-card [data-panel]').forEach((el) => el.classList.toggle('hidden', el.dataset.panel !== panel));
  document.querySelectorAll('#bd-seg button').forEach((b) => { const on = b.dataset.sub === name; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  if (!me) return;
  if (name === 'video') loadVideos().catch(fail);
  if (name === 'design') { loadSettings().catch(fail); loadTt().catch(fail); fitPreviews(); }
  if (KIND[name]) sheet.render();
  if (name === 'jinhak') { if (jhSheet.dirty()) jhSheet.render(); else loadJinhak().catch(fail); }
  if (name === 'clean') { if (cleanSheet.dirty()) cleanSheet.render(); else loadCleaning().catch(fail); }
}
$('bd-seg').addEventListener('click', (e) => { const b = e.target.closest('button[data-sub]'); if (b) showTab(b.dataset.sub); });

// ── 종례 · 공지: 표 입력 (저장 모양은 '한 줄 | 자세한 내용') ──
let ntKind = '종례', ntBan = 0, ntSeq = 0, ntToday = '', ntCanEdit = false;
const join = (d) => (d.detail.trim() ? `${d.line.trim()} | ${d.detail.trim()}` : d.line.trim());
const split = (text) => {
  const cut = String(text).search(/[|｜]/);
  return cut < 0 ? { line: String(text), detail: '' } : { line: text.slice(0, cut).trim(), detail: text.slice(cut + 1).trim() };
};
const LINE = { key: 'line', type: 'line', max: 500, main: true };
const DETAIL = { key: 'detail', label: '자세한 내용', head: '자세한 내용 (선택)', type: 'area', multi: true, max: 500, ph: '자세한 내용 (선택)' };
const COLS = {
  종례: [{ ...LINE, label: '종례사항', head: '종례사항 (칠판에 보이는 한 줄)' }, DETAIL],
  공지: [{ ...LINE, label: '공지', head: '공지 (칠판에 보이는 한 줄)' }, DETAIL, { key: 'end', label: '끝나는 날', type: 'date' }],
};
const written = (r) => r.id || r.data.line.trim() || r.data.detail.trim() || r.photo;
const target = () => $('nt-day').value || ntToday;
const dayName = (d) => (d === ntToday ? '오늘' : d === addDays(ntToday, -1) ? '어제' : d === addDays(ntToday, 1) ? '내일' : '');

function layout(rows) {
  const to = target();
  if (!to) return [];
  const dates = [...new Set(rows.filter(written).map((r) => r.group))].filter((d) => d !== to).sort().reverse();
  return [to, ...dates].map((d) => {
    const mine = rows.filter((r) => r.group === d), n = mine.filter(written).length;
    const copy = d !== to && ntCanEdit && n ? `<button type="button" class="sh-copy" data-act="copy">${to === ntToday ? '오늘' : dayLabel(to).split(' ')[0]}로 복사</button>` : '';
    return { key: d, canAdd: d === to && ntCanEdit, rows: mine,
      head: `<b>${esc(dayLabel(d))}${ntKind === '공지' ? '부터' : ''}</b><span>${[dayName(d), n + '건'].filter(Boolean).join(' · ')}</span>${copy}` };
  });
}

const sheet = watchSheet(createSheet({
  root: $('nt-sheet'), saveBtn: $('nt-save'), variant: 'notice', dateFirst: true, savedNote: ' 칠판에는 1분 안에 나옵니다.',
  toast: (m) => toast(m),
  get cols() { return COLS[ntKind]; },
  get photo() { return ntKind === '종례' ? 'keep' : 'plain'; },
  blank: (date) => ({ line: '', detail: '', end: date, keep: '1w' }),
  isEmpty: (d) => !d.line.trim() && !d.detail.trim(),
  validate(d, r) {
    if (!d.line.trim()) return '칠판에 보일 한 줄을 적어 주세요.';
    if (join(d).length > 500) return '두 칸을 합쳐 500자까지예요.';
    if (ntKind === '공지' && (!d.end || d.end < r.group)) return '끝나는 날은 시작하는 날과 같거나 뒤여야 해요.';
    return '';
  },
  payload: (r) => ({ text: join(r.data), start: r.group, end: ntKind === '종례' && !(r.data.end > r.group) ? r.group : r.data.end, keep: r.data.keep }),
  describe: (d) => join(d),
  layout,
  save: (rows) => api.saveNoticeSheet(ntBan, ntKind, rows),
  reload: (carry) => loadNotices(carry),
  onAction: (act, group) => { if (act === 'copy') copyGroup(group).catch(fail); },
}));
const discard = () => !sheet.dirty() || confirm(`저장 안 한 줄이 ${sheet.dirty()}개 있어요. 버릴까요?`);

async function loadNotices(carry) {
  const g = gen, seq = ++ntSeq;
  const res = await api.sheetNotices(ntBan, ntKind);
  if (g !== gen || seq !== ntSeq) return;
  ntToday = res.today; ntCanEdit = res.canEdit;
  if (!$('nt-day').value) $('nt-day').value = res.today;
  $('nt-readonly').classList.toggle('hidden', res.canEdit);
  $('nt-save').classList.toggle('hidden', !res.canEdit);
  $('nt-copy').classList.toggle('hidden', !res.canEdit);
  $('nt-sheet').classList.toggle('k-notice', ntKind === '공지');
  $('nt-keep-hint').textContent = ntKind === '공지' ? '공지 사진은 공지가 끝나면 지워집니다. 글은 남아요.'
    : '사진은 끝난 뒤 1주일이 지나면 지워집니다(사진마다 늘릴 수 있음).';
  sheet.load(res.items.map((n) => ({ id: n.id, ver: n.ver, image: n.image, editable: res.canEdit, group: n.start,
    data: { ...split(n.text), end: n.end, keep: n.keep } })), carry);
}

// 지난 날짜의 줄을 고른 날로 복사. 사진은 새 파일로 (지워졌으면 글만)
async function copyGroup(from) {
  const g = gen, seq = ntSeq, to = target();
  let n = 0;
  for (const r of sheet.rows().filter((x) => x.group === from && !x.del && x.data.line.trim())) {
    if (sheet.rows().some((x) => x.group === to && join(x.data) === join(r.data))) continue;
    let photo = r.photo || null;
    if (!photo && r.photo !== null && noticeImage(r.image)) {
      photo = await fetch(noticeImage(r.image)).then((x) => (x.ok ? x.blob() : null)).catch(() => null);
    }
    if (g !== gen || seq !== ntSeq) return;
    if (sheet.add(to, { ...r.data, end: ntKind === '종례' || r.data.end < to ? to : r.data.end }, photo)) n++;
  }
  toast(n ? `${n}줄을 복사했어요. 저장을 눌러야 들어갑니다.` : '복사할 새 줄이 없어요.');
}
$('nt-copy').addEventListener('click', () => {
  const from = sheet.rows().filter((r) => written(r) && r.group < target()).map((r) => r.group).sort().pop();
  if (from) copyGroup(from).catch(fail);
  else toast('복사할 지난 줄이 없어요.');
});
$('nt-ban').addEventListener('change', () => {
  if (!discard()) { $('nt-ban').value = String(ntBan); return; }
  ntBan = +$('nt-ban').value;
  sheet.clear();
  loadNotices().catch(fail);
});
$('nt-day').addEventListener('change', () => { if (!$('nt-day').value) $('nt-day').value = ntToday; sheet.render(); });
$('nt-reload').addEventListener('click', () => { if (discard()) loadNotices().catch(fail); });
$('nt-preview').addEventListener('click', () => openBig(ntBan || me?.ban || 1));

// ── 진학 안내: 입시 안내(eum_admissions) 중 신청 · 설명회 · 기타. 권한은 입시 안내와 같음 ──
const JH_CATS = ['신청', '설명회', '기타'];
let jhSeq = 0, jhCanAdd = false;
const jhSheet = watchSheet(createSheet({
  root: $('jh-sheet'), saveBtn: $('jh-save'), variant: 'adm', photo: 'keep', savedNote: ' 칠판에는 1분 안에 나옵니다.',
  toast: (m) => toast(m),
  cols: [
    { key: 'category', label: '분류', type: 'select', options: JH_CATS.map((c) => [c, c]), skip: true },
    { key: 'title', label: '제목', type: 'line', max: 60, main: true },
    { key: 'text', label: '내용', head: '내용 (신청 방법 등)', type: 'area', multi: true, max: 1000, ph: '신청 방법 · 장소' },
    { key: 'date', label: '시작일', head: '시작일 (선택)', type: 'date' },
    { key: 'end', label: '마감·끝', type: 'date' },
    { key: 'link', label: '링크', type: 'url', max: 500, ph: 'https://' },
  ],
  blank: () => ({ category: '신청', title: '', text: '', date: '', end: '', tentative: false, link: '', keep: '1w' }),
  isEmpty: (d) => !d.title.trim() && !d.text.trim() && !d.date && !d.end && !d.link.trim(),
  validate(d) {
    if (!d.title.trim()) return '제목을 적어 주세요.';
    if (!d.date && !d.end) return '마감·끝 날짜를 골라 주세요. 날짜가 있어야 칠판에 나와요.';
    if (d.date && d.end && d.end < d.date) return '마감·끝은 시작일과 같거나 뒤여야 해요.';
    if (d.date && d.end && dayCount(d.date, d.end) > 200) return '기간은 200일 이하로 넣어 주세요.';
    return d.link.trim() && !parseLink(d.link.trim()) ? '링크는 http:// 또는 https:// 로 시작해야 해요.' : '';
  },
  // 저장 모양은 입시 안내와 같음: 하루짜리는 date 만
  payload: (r) => ({ ...r.data, date: r.data.date || r.data.end, end: r.data.date ? r.data.end : '',
    title: r.data.title.trim(), text: r.data.text.trim(), link: r.data.link.trim() }),
  describe: (d) => d.title,
  layout: (rows) => [{ key: '', canAdd: jhCanAdd, rows }],
  save: (rows) => api.saveAdmissionSheet(rows),
  reload: async (carry) => { await loadJinhak(carry); window.dispatchEvent(new Event('eum-adm-saved')); },
}));
async function loadJinhak(carry) {
  const g = gen, seq = ++jhSeq;
  const res = await api.listAdmissions();
  if (g !== gen || seq !== jhSeq) return;
  jhCanAdd = res.canAdd;
  $('jh-readonly').classList.toggle('hidden', res.canAdd);
  $('jh-save').classList.toggle('hidden', !res.canAdd);
  // 끝난 것은 '입시 안내' 화면에서 봅니다. 올린 순서(새 줄은 맨 아래)
  const rows = res.items.filter((x) => JH_CATS.includes(x.category) && (!x.date || (x.end || x.date) >= res.today)).reverse();
  jhSheet.load(rows.map((x) => ({ id: x.id, ver: x.ver, image: x.image, editable: x.canEdit,
    data: { category: x.category, title: x.title, text: x.text, date: x.end ? x.date : '', end: x.end || x.date,
      tentative: !!x.tentative, link: x.link, keep: x.keep || '1w' } })), carry);
}
window.addEventListener('eum-adm-loaded', () => { if (me && !jhSheet.dirty()) loadJinhak().catch(fail); });
$('jh-reload').addEventListener('click', () => {
  if (jhSheet.dirty() && !confirm(`저장 안 한 줄이 ${jhSheet.dirty()}개 있어요. 버릴까요?`)) return;
  jhSheet.clear();
  loadJinhak().catch(fail);
});
$('jh-preview').addEventListener('click', () => openBig(me?.ban || 1));

// ── 청소 구역: 반마다 '구역 | 담당' 목록 하나 (날짜 · 사진 없음) ──
let clBan = 0, clSeq = 0, clCanEdit = false;
const cleanSheet = watchSheet(createSheet({
  root: $('cl-sheet'), saveBtn: $('cl-save'), variant: 'clean', savedNote: ' 칠판의 청소 구역 버튼에서 볼 수 있어요.',
  toast: (m) => toast(m),
  cols: [{ key: 'area', label: '구역', type: 'line', max: 30, main: true },
    { key: 'who', label: '담당', head: '담당 (번호: 1, 5, 12번)', type: 'line', max: 60, ph: '1, 5, 12번' }],
  blank: () => ({ area: '', who: '' }),
  isEmpty: (d) => !d.area.trim() && !d.who.trim(),
  validate: (d) => (d.area.trim() ? '' : '구역 이름을 적어 주세요.'),
  payload: (r) => ({ area: r.data.area.trim(), who: r.data.who.trim() }),
  describe: (d) => d.area + ' · ' + d.who,
  layout: (rows) => (clBan ? [{ key: 'all', canAdd: clCanEdit, rows }] : []),
  save: (rows) => api.saveCleaningSheet(clBan, rows),
  reload: (carry) => loadCleaning(carry),
}));
async function loadCleaning(carry) {
  const g = gen, seq = ++clSeq;
  if (!clBan) return;
  const res = await api.sheetCleaning(clBan);
  if (g !== gen || seq !== clSeq) return;
  clCanEdit = res.canEdit;
  $('cl-readonly').textContent = res.items.length || res.canEdit ? '읽기만 할 수 있습니다.' : '아직 등록된 청소 구역이 없어요. 읽기만 할 수 있습니다.';
  $('cl-readonly').classList.toggle('hidden', res.canEdit);
  $('cl-save').classList.toggle('hidden', !res.canEdit);
  cleanSheet.load(res.items.map((c) => ({ id: c.id, ver: c.ver, editable: res.canEdit, group: 'all', data: { area: c.area, who: c.who } })), carry);
}
const discardClean = () => !cleanSheet.dirty() || confirm(`저장 안 한 줄이 ${cleanSheet.dirty()}개 있어요. 버릴까요?`);
$('cl-ban').addEventListener('change', () => {
  if (!discardClean()) { $('cl-ban').value = String(clBan); return; }
  clBan = +$('cl-ban').value;
  cleanSheet.clear();
  loadCleaning().catch(fail);
});
$('cl-reload').addEventListener('click', () => { if (discardClean()) loadCleaning().catch(fail); });
$('cl-preview').addEventListener('click', () => openBig(clBan || me?.ban || 1));

// ── 영상 ──
// 유튜브 주소에서 영상 ID와 시작 시간만 꺼냅니다. 다른 주소는 null (원본과 같은 규칙)
export function parseYouTube(url) {
  const s = String(url || '').trim();
  if (!s || s.length > 500 || /[\s<>"'\\]/.test(s)) return null;
  const m = /^(?:https?:\/\/)?([^/?#]+)(\/[^?#]*)?(?:\?([^#]*))?(?:#(.*))?$/i.exec(s);
  if (!m) return null;
  const host = m[1].toLowerCase(), path = m[2] || '/', params = {};
  for (const pair of ((m[3] || '') + '&' + (m[4] || '')).split('&')) {
    const eq = pair.indexOf('=');
    if (eq > 0 && !Object.hasOwn(params, pair.slice(0, eq))) params[pair.slice(0, eq)] = pair.slice(eq + 1);
  }
  let id = '';
  if (host === 'youtu.be') id = /^\/([^/]+)\/?$/.exec(path)?.[1] || '';
  else if (['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(host)) {
    id = path === '/watch' || path === '/watch/' ? params.v || '' : /^\/(?:shorts|live|embed)\/([^/]+)\/?$/.exec(path)?.[1] || '';
  }
  if (!/^[A-Za-z0-9_-]{11}$/.test(id)) return null;
  const t = /^(?:(\d{1,2})h)?(?:(\d{1,4})m)?(?:(\d{1,5})s?)?$/.exec(params.t || params.start || '');
  const sec = t ? (+t[1] || 0) * 3600 + (+t[2] || 0) * 60 + (+t[3] || 0) : 0;
  return { id, start: sec <= 86400 ? sec : 0 };
}
async function loadVideos() {
  const g = gen, list = await api.listVideos();
  if (g !== gen) return;
  $('vd-list').innerHTML = list.length ? list.map((v) => `<li data-key="${esc(v.key)}">
    <div class="who"><b>${esc(v.title || '제목 없는 영상')}</b><span class="pill">${v.ban ? +v.ban + '반' : '모든 반'}</span></div>
    <p class="muted small">${v.mode === 'show' ? '바로 띄우기' : '링크만'} · ${esc(v.author || '')}</p>
    <div class="row"><a class="abtn" target="_blank" rel="noopener noreferrer" href="https://www.youtube.com/watch?v=${encodeURIComponent(v.id)}${v.start ? '&amp;t=' + Number(v.start) + 's' : ''}">영상 확인</a>${v.canStop ? '<button type="button" class="danger" data-stop>끝내기</button>' : ''}</div>
  </li>`).join('') : '<li class="muted">지금 켜진 영상이 없습니다.</li>';
}
$('vd-list').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-stop]');
  if (!b) return;
  b.disabled = true;
  try { await api.stopVideo(b.closest('li').dataset.key); toast('영상을 끝냈습니다. 칠판은 1분 안에 닫힙니다.'); } catch (x) { toast(x.message); }
  loadVideos().catch(fail);
});
$('vd-reload').addEventListener('click', () => loadVideos().catch(fail));
$('vd-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const video = parseYouTube($('vd-url').value);
  if (!video) { $('vd-url').focus(); return toast($('vd-url').value.trim() ? '유튜브 영상 주소를 확인해 주세요.' : '유튜브 링크를 붙여 넣어 주세요.'); }
  $('vd-send').disabled = true; $('vd-send').textContent = '보내는 중...';
  try {
    await api.sendVideo({ ...video, title: $('vd-title').value.replace(/\s+/g, ' ').trim(), mode: $('vd-mode').value, ban: +$('vd-ban').value });
    $('vd-url').value = ''; $('vd-title').value = '';
    toast('영상을 보냈습니다. 칠판에는 1분 안에 나옵니다.');
    await loadVideos();
  } catch (x) { toast(x.message); }
  $('vd-send').disabled = false; $('vd-send').textContent = '보내기';
});

// ── 디자인 (올해 학년은 설정 화면) ──
let settings = null, thumbs = null;
async function loadSettings() {
  const g = gen;
  if (!thumbs) thumbs = await fetch('../yangji/board/themes/thumbs.json?v=1').then((r) => r.json()).catch(() => ({}));
  const res = await api.boardSettings();
  if (g !== gen) return;
  settings = res;
  $('grade-now').textContent = `올해 학년: ${res.grade}학년` + (isHead() ? ' (설정에서 바꿈)' : '');
  const bans = myBans(true);
  $('theme-form').classList.toggle('hidden', !bans.length);
  $('theme-readonly').classList.toggle('hidden', !!bans.length);
  if (!bans.length) return;
  options($('theme-ban'), bans, '모든 반');
  drawThemes();
}
function drawThemes() {
  if (!settings) return;
  const ban = +$('theme-ban').value || 0, now = settings.current[ban] || 'v5';
  const [base, color = ''] = now.split('-');
  $('theme-hint').textContent = ban ? '누르면 바로 바뀝니다. 칠판에는 1분 안에 나옵니다.' : '모든 반이 같은 디자인이 됩니다. 반마다 정한 것은 지워집니다.';
  $('theme-grid').innerHTML = THEMES.map(([id, name]) => {
    const src = thumbs?.[id];
    return `<button type="button" data-theme="${id}" class="${id === base ? 'on' : ''}" aria-pressed="${id === base}">${/^data:image\/(jpeg|png);base64,/.test(src || '') ? `<img alt="" src="${src}">` : '<i></i>'}<span>${name}</span></button>`;
  }).join('');
  $('theme-colors').classList.toggle('hidden', base !== 'y5');
  $('theme-colors').innerHTML = COLORS.map(([id, name, hex]) => `<button type="button" data-color="${id}" class="${id === color ? 'on' : ''}" aria-pressed="${id === color}"><i style="background:${hex}"></i><span>${name}</span></button>`).join('');
}
let themeBusy = false;
async function chooseTheme(id) {
  if (themeBusy) return;
  themeBusy = true;
  try { await api.setTheme(+$('theme-ban').value || 0, id); toast('칠판 디자인을 바꿨습니다.'); await loadSettings(); } catch (x) { toast(x.message); }
  themeBusy = false;
}
$('theme-ban').addEventListener('change', drawThemes);
$('theme-grid').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-theme]');
  if (!b) return;
  const color = (settings.current[+$('theme-ban').value || 0] || '').split('-')[1] || COLORS[0][0];
  chooseTheme(b.dataset.theme === 'y5' ? 'y5-' + color : b.dataset.theme);
});
$('theme-colors').addEventListener('click', (e) => { const b = e.target.closest('button[data-color]'); if (b) chooseTheme('y5-' + b.dataset.color); });

// ── 교실별 칠판 링크 · 미리보기 (1920x1080 화면을 그대로 줄여서) ──
const boardUrl = (ban, extra = '') => new URL(`../yangji/board/?ban=${ban}${isDemo ? '&demo' : ''}${extra}`, location.href).href;
function renderLinks() {
  $('link-list').innerHTML = `<li><a href="${new URL(`../yangji/board/${isDemo ? '?demo' : ''}`, location.href).href}" target="_blank" rel="noopener">공통 주소 (반을 눌러 고름)</a></li>` + Array.from({ length: classCount }, (_, i) => i + 1).map((ban) => `<li data-ban="${ban}">
    <div class="link-actions"><b>${ban}반</b><button type="button" class="primary" data-act="preview">미리보기</button><a class="abtn" target="_blank" rel="noopener" href="${esc(boardUrl(ban))}">열기</a><button type="button" data-act="copy">복사</button></div>
    <p class="muted small hidden link-url">${esc(boardUrl(ban))}</p>
  </li>`).join('');
}
function boardFrame(ban) {
  const f = document.createElement('iframe');
  f.title = ban + '반 전자칠판 미리보기';
  f.setAttribute('scrolling', 'no');
  f.src = boardUrl(ban, '&preview=1');
  return f;
}
$('link-list').addEventListener('click', async (e) => {
  const b = e.target.closest('button[data-act]');
  if (!b) return;
  const li = b.closest('li'), ban = +li.dataset.ban;
  if (b.dataset.act === 'copy') {
    try { await navigator.clipboard.writeText(boardUrl(ban)); toast(`${ban}반 전자칠판 링크를 복사했습니다.`); }
    catch { li.querySelector('.link-url').classList.remove('hidden'); toast('링크를 복사하지 못했습니다. 주소를 직접 선택해 복사해 주세요.'); }
    return;
  }
  if (b.dataset.act === 'big') { openBig(ban); return; }
  const old = li.querySelector('.preview-wrap');
  if (old) { old.remove(); b.textContent = '미리보기'; return; }
  b.textContent = '닫기';
  const wrap = document.createElement('div');
  wrap.className = 'preview-wrap';
  wrap.innerHTML = '<div class="board-preview"></div><button type="button" class="wide" data-act="big">크게 보기</button>';
  wrap.firstChild.appendChild(boardFrame(ban));
  li.appendChild(wrap);
  fitPreviews();
});
function closeBig() { document.querySelector('.preview-overlay')?.remove(); }
function openBig(ban) {
  closeBig();
  const overlay = document.createElement('div');
  overlay.className = 'preview-overlay';
  overlay.innerHTML = '<div class="preview-stage"></div><button type="button" class="preview-close">닫기</button>';
  overlay.firstChild.appendChild(boardFrame(ban));
  overlay.lastChild.addEventListener('click', closeBig);
  document.body.appendChild(overlay);
  fitPreviews();
}
function fitPreviews() {
  document.querySelectorAll('.board-preview').forEach((box) => { if (box.firstChild) box.firstChild.style.transform = `scale(${box.clientWidth / 1920})`; });
  const overlay = document.querySelector('.preview-overlay');
  if (!overlay) return;
  // 폰을 세워 들었으면 90도 돌려 가로 화면으로 크게
  const w = overlay.clientWidth, h = overlay.clientHeight, turn = h > w;
  const scale = turn ? Math.min(h / 1920, w / 1080) : Math.min(w / 1920, h / 1080);
  const stage = overlay.querySelector('.preview-stage');
  stage.style.width = 1920 * scale + 'px';
  stage.style.height = 1080 * scale + 'px';
  stage.style.transform = 'translate(-50%, -50%)' + (turn ? ' rotate(90deg)' : '');
  stage.firstChild.style.transform = `scale(${scale})`;
}
window.addEventListener('resize', fitPreviews);

// ── 개인 시간표 엑셀 (학번 칸만 읽고, 이름 칸은 읽지도 보내지도 않습니다) ──
const TT_PERIODS = 7, TT_NUM_MAX = 60, TT_NOTES = 50;
let ttSeq = 0, ttTables = [], ttSending = null, ttBans = [], ttNow = {}, ttUrl = '';

function clearTtPreview() {
  ttSeq++; ttTables = []; ttSending = null;
  $('tt-pick').innerHTML = ''; $('tt-result').innerHTML = ''; $('tt-summary').textContent = '';
  for (const id of ['tt-check', 'tt-save']) { $(id).classList.add('hidden'); $(id).disabled = false; }
  $('tt-upload').disabled = false; $('tt-upload').textContent = '엑셀 올리기';
}
function clearTt() {
  clearTtPreview();
  $('tt-file').value = ''; $('tt-note').value = ''; ttBans = []; ttNow = {};
  if (ttUrl) URL.revokeObjectURL(ttUrl);
  ttUrl = ''; $('tt-link').innerHTML = ''; $('tt-ban').innerHTML = ''; $('tt-now').textContent = '';
  $('tt-box').classList.add('hidden');
}
async function loadTt() {
  const g = gen, list = await api.listTimetables();
  if (g !== gen) return;
  $('tt-box').classList.toggle('hidden', !list.length);
  ttBans = list.map((x) => x.ban);
  ttNow = Object.fromEntries(list.map((x) => [x.ban, x.nums]));
  options($('tt-ban'), (ttBans.length > 1 ? [0] : []).concat(ttBans), '모든 반');
  const done = list.filter((x) => x.nums.length);
  $('tt-now').textContent = done.length ? '지금 들어 있는 시간표: ' + done.map((x) => `${x.ban}반 ${x.nums.length}명`).join(', ') : '아직 넣은 시간표가 없습니다.';
}

// 두 줄(과목, 교사(교실)) 또는 '과목 / 교사(교실)' → '과목 / 교사(교실)'. 파란 글씨는 끝에 ' [파랑]' (원본 timetableCell_ 과 같게)
const cleanLine = (s) => String(s).replace(/[\u0000-\u001F\u007F\u200B\uFEFF]/g, ' ').replace(/\s+/g, ' ').trim();
export function timetableCell(raw) {
  const blue = raw.includes('[파랑]');
  const s = raw.replace(/\[파랑\]/g, '').trim().replace(/／/g, '/');
  if (/^#(N\/A|REF!|VALUE!|NAME\?|DIV\/0!|NULL!|NUM!|SPILL!|CALC!)/.test(s)) return { error: `엑셀 오류 글자(${s.slice(0, 8)})가 있습니다.` };
  const lines = s.split(/[\r\n]+/).map(cleanLine).filter(Boolean);
  if (!lines.length || (lines.length === 1 && /^[-–—]+$/.test(lines[0]))) return { text: '' };
  let subject = lines[0], who = '';
  if (lines.length > 1) { who = lines.pop(); subject = lines.join(' '); }
  else if (subject.includes('/')) { who = subject.slice(subject.lastIndexOf('/') + 1).trim(); subject = subject.slice(0, subject.lastIndexOf('/')).trim(); }
  who = who.replace(/\s*\/\s*/g, '/');
  subject = subject.replace(/\s*\/\s*/g, '/');
  if (!subject) return { error: '과목이 없습니다.' };
  if (/^[\d\s.\-]+(\(숫자\))?$/.test(subject)) return { error: `"${subject.slice(0, 12)}"은 과목이 아닙니다. 칸이 밀렸는지 확인해 주세요.` };
  if (subject.length > 20) return { error: '과목 이름은 20자까지입니다.' };
  if (who.length > 25) return { error: '교사 · 교실은 25자까지입니다.' };
  return { text: subject + (who ? ' / ' + who : '') + (blue ? ' [파랑]' : '') };
}

// 저장하기 전 검사 (원본 parseTimetables_ 와 같은 안내)
function parseTables(students) {
  const items = [], errors = [], notes = [], people = {}, seen = {}, days = ['월', '화', '수', '목', '금'];
  let oneLine = 0;
  students.forEach((s, i) => {
    let error = '';
    if (!s.b || s.b < 1 || s.b > classCount) error = `반을 골라 주세요. (1~${classCount})`;
    else if (!ttBans.includes(s.b)) error = `${s.b}반은 올릴 수 없습니다. 담임은 자기 반만 올립니다.`;
    else if (!s.n || s.n < 1 || s.n > TT_NUM_MAX) error = `번호를 1~${TT_NUM_MAX} 숫자로 적어 주세요.`;
    else if (seen[s.b + '-' + s.n]) error = `${s.b}반 ${s.n}번 표가 두 개 있습니다.`;
    else if (s.t.length > 300) error = '기간 안내 글은 300자까지입니다.';
    seen[s.b + '-' + s.n] = true;
    const empty = [], wrong = [];
    let one = 0;
    const d = s.d.map((list, day) => {
      const cells = Array.from({ length: TT_PERIODS }, (_, p) => {
        const raw = list[p] || '';
        const c = raw.length > 200 ? { error: '칸에 적은 글이 너무 깁니다.' } : timetableCell(raw);
        if (c.error) wrong.push(`${days[day]} ${p + 1}교시: ${c.error}`);
        else if (c.text && !c.text.includes(' / ')) one++;
        return c.text || '';
      });
      if (!cells.some(Boolean)) empty.push(days[day]);
      return cells;
    });
    if (!error && empty.length === days.length && !wrong.length) error = '시간표가 비어 있습니다.';
    if (!error && wrong.length) error = wrong.slice(0, 3).join(' ') + (wrong.length > 3 ? ` 외 ${wrong.length - 3}칸` : '');
    if (error) return errors.push({ i, text: error });
    (people[s.b] ||= new Set()).add(s.n);
    oneLine += one;
    if (empty.length) notes.push(`${s.b}반 ${s.n}번: ${empty.join(' · ')} 시간표가 비어 있습니다.`);
    items.push({ b: s.b, n: s.n, t: s.t.trim(), d });
  });
  const bans = Object.keys(people).map(Number).sort((a, b) => a - b).map((ban) => {
    const old = ttNow[ban] || [], gone = old.filter((n) => !people[ban].has(n));
    if (gone.length) notes.unshift(`${ban}반: 지금 있는 ${gone.join(', ')}번이 이 파일에는 없습니다. 저장하면 지워집니다.`);
    return { ban, count: people[ban].size, before: old.length };
  });
  if (oneLine) notes.push(`교사 · 교실 없이 한 줄만 있는 칸이 ${oneLine}개 있습니다.`);
  return { items, bans, errors, notes };
}

// 학번 칸에서 못 찾으면 시트 이름 · 파일 이름을 봅니다. (표가 하나뿐일 때만 번호로 씁니다)
function nameTables(files) {
  const list = [];
  for (const f of files) {
    const total = f.sheets.reduce((sum, s) => sum + s.rows.length, 0);
    f.sheets.forEach((s, k) => {
      const bySheet = findStudentNo(s.name), byFile = findStudentNo(f.name.replace(/\.[^.]*$/, ''));
      s.rows.forEach((x, i) => {
        const n = x.n || (s.rows.length === 1 && bySheet.n) || (total === 1 && byFile.n) || 0;
        const b = x.b || bySheet.b || byFile.b || +$('tt-ban').value || 0;
        // 파일 이름에는 학생 이름이 들어 있을 수 있어 화면에만 보이고 보내지 않습니다.
        list.push({ b, n, note: x.note, d: x.d, found: n > 0 && b > 0 && x.sure,
          where: (files.length > 1 ? f.name + ' · ' : '') + (f.sheets.length > 1 ? `${k + 1}번째 시트 ` : '') + `${i + 1}번째 표 (${x.row}번째 줄)` });
      });
    });
  }
  return list;
}
// 표마다 반 · 번호 칸. 못 찾았거나 확실하지 않은 표를 위에, 나머지는 접어 둡니다.
function renderPick(extraNotes = []) {
  const line = (x, i) => {
    let first = '';
    x.d.some((list) => list.some((c) => { first = c.replace('[파랑]', '').replace(/\n/g, ' · '); return !!first; }));
    const bans = (ttBans.includes(x.b) ? [] : [x.b]).concat(ttBans);
    return `<div class="prev-row${x.found ? '' : ' bad'}" data-i="${i}"><b>${esc(x.where)}</b><span>첫 수업: ${esc(first)}</span>
      <div class="tt-line"><select aria-label="반">${bans.map((b) => `<option value="${b}"${b === x.b ? ' selected' : ''}>${b ? b + '반' : '반'}</option>`).join('')}</select>
      <input type="number" min="1" max="60" inputmode="numeric" aria-label="번호" placeholder="번호" value="${x.n || ''}"><span>번</span></div></div>`;
  };
  const rows = ttTables.map((x, i) => ({ x, i }));
  const lost = rows.filter((r) => !r.x.found), found = rows.filter((r) => r.x.found);
  $('tt-pick').innerHTML = (lost.length ? `<p class="muted small">학번을 못 찾았거나 확실하지 않은 표가 ${lost.length}개 있습니다. 반과 번호를 확인해 주세요.</p>${lost.map((r) => line(r.x, r.i)).join('')}` : '')
    + (found.length ? `<details class="paste"><summary><b>학번을 찾은 표 ${found.length}개 보기 · 고치기</b></summary>${found.map((r) => line(r.x, r.i)).join('')}</details>` : '')
    + extraNotes.map((t) => `<p class="muted small">${esc(t)}</p>`).join('');
}
// 번호나 안내 글을 고치면 다시 확인해야 저장할 수 있습니다.
function needCheck() {
  if (!ttTables.length) return;
  ttSending = null;
  $('tt-result').innerHTML = ''; $('tt-summary').textContent = '';
  $('tt-save').classList.add('hidden');
  $('tt-check').classList.remove('hidden');
}
function check() {
  needCheck();
  const note = $('tt-note').value.trim();
  const res = parseTables(ttTables.map((x) => ({ b: x.b, n: x.n, t: note || x.note || '', d: x.d })));
  const rows = [];
  for (const x of res.errors.slice(0, TT_NOTES)) rows.push(`<div class="prev-row bad"><b>${esc(ttTables[x.i]?.where || '')}</b><span>${esc(x.text)}</span></div>`);
  if (res.errors.length > TT_NOTES) rows.push(`<p class="muted small">고칠 표가 ${res.errors.length - TT_NOTES}개 더 있습니다.</p>`);
  if (!res.errors.length) {
    for (const b of res.bans) rows.push(`<div class="prev-row"><b>${b.ban}반 · 학생 ${b.count}명</b><span>${b.before ? `지금 있는 ${b.before}명의 시간표를 이 파일로 바꿉니다.` : '새로 넣습니다.'}</span></div>`);
    for (const n of res.notes.slice(0, TT_NOTES)) rows.push(`<div class="prev-row">확인: ${esc(n)}</div>`);
    const texts = [...new Set(res.items.map((x) => x.t).filter(Boolean))];
    rows.push(`<div class="prev-row"><b>표 아래 안내 글${texts.length > 1 ? ` (${texts.length}가지)` : ''}</b><span class="pre">${esc(texts[0] || '없음')}</span></div>`);
    ttSending = res.items;
  }
  $('tt-result').innerHTML = rows.join('');
  $('tt-summary').textContent = res.errors.length ? `고칠 표 ${res.errors.length}개. 반 · 번호를 고치거나 엑셀을 고쳐 다시 올려 주세요.` : '아직 저장하지 않았습니다. 확인한 뒤 저장을 눌러 주세요.';
  $('tt-save').textContent = res.bans.map((b) => b.ban + '반').join(' · ') + ' 시간표 저장';
  $('tt-save').classList.toggle('hidden', !!res.errors.length);
  $('tt-check').classList.toggle('hidden', !res.errors.length);
}
$('tt-check').addEventListener('click', check);
$('tt-note').addEventListener('input', needCheck);
$('tt-pick').addEventListener('input', (e) => {
  const row = e.target.closest('[data-i]');
  if (!row) return;
  const x = ttTables[+row.dataset.i];
  x.b = +row.querySelector('select').value;
  x.n = +row.querySelector('input').value || 0;
  needCheck();
});
$('tt-template').addEventListener('click', () => {
  const count = parseInt($('tt-count').value, 10);
  if (!(count >= 1 && count <= 60)) { $('tt-count').focus(); return toast('끝 번호를 1~60 숫자로 적어 주세요.'); }
  const ban = +$('tt-ban').value || 0;
  if (ttUrl) URL.revokeObjectURL(ttUrl);
  ttUrl = URL.createObjectURL(new Blob([timetableTemplate(ban ? [ban] : ttBans, count)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a');
  a.className = 'abtn wide';
  a.textContent = '안 받아지면 여기를 누르세요';
  a.href = ttUrl;
  a.download = '개인시간표_양식' + (ban ? `_${ban}반` : '') + '.xlsx';
  $('tt-link').replaceChildren(a);
  a.click();
});
$('tt-upload').addEventListener('click', () => { $('tt-file').value = ''; $('tt-file').click(); });
$('tt-file').addEventListener('change', async () => {
  const files = [...($('tt-file').files || [])];
  if (!files.length) return;
  clearTtPreview();
  const seq = ttSeq;
  const stop = (message) => { if (seq !== ttSeq) return; clearTtPreview(); toast(message); $('tt-summary').textContent = message; };
  if (files.length > 60) return stop('파일은 한 번에 60개까지 고를 수 있습니다.');
  for (const f of files) {
    const problem = xlsxFileProblem(f, XLSX_BYTES_MAX);
    if (problem) return stop((files.length > 1 ? f.name + ': ' : '') + problem);
  }
  $('tt-upload').disabled = true; $('tt-upload').textContent = '읽는 중...';
  try {
    const read = [];
    for (const f of files) {
      read.push({ name: f.name, sheets: await readXlsxSheets(await f.arrayBuffer(), pickTimetable, '"교시 · 월 · 화 · 수 · 목 · 금" 머리 줄이 있는 표를 찾지 못했습니다.', true) });
    }
    if (seq !== ttSeq) return;
    ttTables = nameTables(read);
    if (!ttTables.length) return stop('표가 모두 비어 있습니다. 시간표를 채워 주세요.');
    let empty = 0, extra = false;
    for (const f of read) for (const s of f.sheets) { empty += s.rows.empty || 0; if (s.rows.extra) extra = true; }
    renderPick([...(empty ? [`빈 표 ${empty}개는 뺐습니다.`] : []), ...(extra ? ['8교시 수업은 넣지 않습니다. 7교시까지만 읽었습니다.'] : [])]);
    $('tt-upload').disabled = false; $('tt-upload').textContent = '엑셀 올리기';
    if (ttTables.every((x) => x.found)) check(); else needCheck();
  } catch (err) {
    stop(err && err.friendly ? err.message : '엑셀 파일(.xlsx)을 읽지 못했습니다. 엑셀에서 다시 저장해 올려 주세요.');
  }
});
$('tt-save').addEventListener('click', async () => {
  if (!ttSending || $('tt-save').disabled) return;
  $('tt-save').disabled = true; $('tt-upload').disabled = true;
  try {
    const res = await api.saveTimetables(ttSending);
    const message = res.bans.map((b) => `${b.ban}반 ${b.count}명`).join(', ') + ' 시간표를 저장했습니다.';
    clearTtPreview();
    $('tt-summary').textContent = message + ' 칠판의 시간표 버튼에서 볼 수 있습니다.';
    toast(message);
    await loadTt();
  } catch (x) {
    toast(x.message);
    $('tt-save').disabled = false; $('tt-upload').disabled = false;
  }
});
