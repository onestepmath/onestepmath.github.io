// 이음 교사 화면 '전자칠판 공지': 공지·종례 · 영상 · 칠판(디자인 · 시간표 · 미리보기)
// 원본 학년부앱 Teacher.html 의 같은 화면을 옮긴 것. 권한 확인은 서버(081)에서 다시 합니다.
import { api, isDemo } from './api.js?v=6';
import { esc } from '../../js/grade.js';
import { xlsxFileProblem, readXlsxSheets, pickTimetable, findStudentNo, timetableTemplate, XLSX_BYTES_MAX } from './xlsx.js?v=3';

const $ = (id) => document.getElementById(id);
const CLASSES = 10;
const THEMES = [['v5', '벚꽃 캠퍼스'], ['v1', '수채화 캠퍼스'], ['v2', '새벽 하늘'], ['v3', '밤 칠판 별자리'], ['v4', '종이와 연필'], ['v6', '바다 수평선'],
  ['y1', '그라데이션'], ['y2', '네온 밤 도시'], ['y3', '파스텔 캐릭터'], ['y4', '볼드 포스터'], ['y5', '단색']];
const COLORS = [['sky', '하늘', '#d6e8f7'], ['cream', '크림', '#f3ecdd'], ['mint', '민트', '#d5efe2'], ['lavender', '라벤더', '#e4ddf6'],
  ['pink', '핑크', '#f9dbe3'], ['navy', '남색', '#17223f'], ['forest', '숲', '#16352c'], ['charcoal', '먹색', '#222429']];

let me = null, toast = () => {};
let gen = 0;   // 로그아웃 · 다시 그리기 뒤 늦게 온 답은 버림
const isHead = () => me.role === '관리자' || me.role === '부장';
const canEdit = (ban) => isHead() || (me.role === '담임' && !!me.ban && ban === me.ban);
const myBans = (withAll) => (isHead() ? Array.from({ length: CLASSES + (withAll ? 1 : 0) }, (_, i) => i + (withAll ? 0 : 1))
  : me.role === '담임' && me.ban ? [me.ban] : []);
const options = (sel, bans, all) => {
  const prev = sel.value;
  sel.innerHTML = bans.map((b) => `<option value="${b}">${b ? b + '반' : all}</option>`).join('');
  if (bans.map(String).includes(prev)) sel.value = prev;
};
const ymd = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
const fail = (e) => toast(e.message);

export function initBoard(staff, showToast) {
  me = staff; toast = showToast; gen++;
  const bans = myBans(true);
  options($('nt-ban'), bans, '공통');
  options($('vd-ban'), bans, '모든 반');
  $('nt-form').classList.toggle('hidden', !bans.length);
  $('vd-form').classList.toggle('hidden', !bans.length);
  document.querySelectorAll('#board-card .readonly').forEach((p) => p.classList.toggle('hidden', !!bans.length));
  if (!$('nt-start').value) { $('nt-start').value = ymd(); $('nt-end').value = ymd(); }
  loadNotices().catch(fail);
  showTab(tab);
  renderLinks();
}
export function clearBoard() {
  gen++; me = null;
  for (const id of ['nt-list', 'vd-list', 'link-list', 'theme-grid', 'theme-colors', 'nt-ban', 'vd-ban', 'theme-ban']) $(id).innerHTML = '';
  settings = null; tab = 'notice';
  $('nt-text').value = ''; $('vd-url').value = ''; $('vd-title').value = ''; $('nt-start').value = '';
  closeBig(); clearTt();
}

// ── 작은 탭 ──
let tab = 'notice';
function showTab(name) {
  tab = name;
  document.querySelectorAll('#board-card [data-panel]').forEach((el) => el.classList.toggle('hidden', el.dataset.panel !== name));
  document.querySelectorAll('#bd-seg button').forEach((b) => { const on = b.dataset.sub === name; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  if (!me) return;
  if (name === 'video') loadVideos().catch(fail);
  if (name === 'design') { loadSettings().catch(fail); loadTt().catch(fail); fitPreviews(); }
}
$('bd-seg').addEventListener('click', (e) => { const b = e.target.closest('button[data-sub]'); if (b) showTab(b.dataset.sub); });

// ── 공지 · 종례 ──
async function loadNotices() {
  const g = gen, res = await api.listNotices();
  if (g !== gen) return;
  $('nt-list').innerHTML = res.notices.length ? res.notices.map((n) => {
    const cut = String(n.text).search(/[|｜]/);
    const body = cut < 0 ? n.text : [n.text.slice(0, cut).trim(), n.text.slice(cut + 1).trim()].filter(Boolean).join('\n');
    return `<li data-id="${esc(n.id)}">
      <div class="who">${n.kind === '종례' ? '<span class="pill bad">종례</span>' : ''}<span class="pill">${n.ban ? +n.ban + '반' : '공통'}</span>${n.start > res.today ? '<span class="pill good">예정</span>' : ''}<span class="muted small">${esc(n.start === n.end ? n.start : n.start + ' ~ ' + n.end)}</span></div>
      <p class="nt-body">${esc(body)}</p>
      <div class="nt-foot"><span class="muted small">작성자: ${esc(n.author || '')}</span>${n.canDelete ? '<button type="button" class="danger small-btn" data-del>삭제</button>' : ''}</div>
    </li>`;
  }).join('') : '<li class="muted">현재 표시 중인 안내가 없습니다.</li>';
}
$('nt-list').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-del]');
  if (!b || !confirm('정말 삭제할까요?')) return;
  b.disabled = true;
  try { await api.deleteNotice(b.closest('li').dataset.id); toast('삭제했어요.'); } catch (x) { toast(x.message); }
  loadNotices().catch(fail);
});
$('nt-text').addEventListener('input', () => { $('nt-count').textContent = `${$('nt-text').value.length} / 500`; });
$('nt-reload').addEventListener('click', () => loadNotices().catch(fail));
$('nt-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = $('nt-text').value.trim(), start = $('nt-start').value, end = $('nt-end').value;
  if (!text) return toast('안내 내용을 입력해 주세요.');
  if (!start || !end || end < start) return toast('날짜를 다시 확인해 주세요.');
  $('nt-add').disabled = true;
  try {
    await api.addNotice({ ban: +$('nt-ban').value, kind: $('nt-kind').value, text, start, end });
    $('nt-text').value = ''; $('nt-count').textContent = '0 / 500';
    toast('등록했어요. 칠판에는 1분 안에 나옵니다.');
    await loadNotices();
  } catch (x) { toast(x.message); }
  $('nt-add').disabled = false;
});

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

// ── 올해 학년 · 디자인 ──
let settings = null, thumbs = null;
async function loadSettings() {
  const g = gen;
  if (!thumbs) thumbs = await fetch('board/themes/thumbs.json?v=1').then((r) => r.json()).catch(() => ({}));
  const res = await api.boardSettings();
  if (g !== gen) return;
  settings = res;
  $('grade-field').classList.toggle('hidden', !isHead());
  $('grade-sel').value = String(res.grade);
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
$('grade-sel').addEventListener('change', async () => {
  const sel = $('grade-sel');
  sel.disabled = true;
  try { await api.setGrade(+sel.value); toast('올해 학년을 저장했습니다.'); } catch (x) { toast(x.message); loadSettings().catch(fail); }
  sel.disabled = false;
});

// ── 교실별 칠판 링크 · 미리보기 (1920x1080 화면을 그대로 줄여서) ──
const boardUrl = (ban, extra = '') => new URL(`board/?ban=${ban}${isDemo ? '&demo' : ''}${extra}`, location.href).href;
function renderLinks() {
  $('link-list').innerHTML = `<li><a href="${new URL(`board/${isDemo ? '?demo' : ''}`, location.href).href}" target="_blank" rel="noopener">공통 주소 (반을 눌러 고름)</a></li>` + Array.from({ length: CLASSES }, (_, i) => i + 1).map((ban) => `<li data-ban="${ban}">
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
    if (!s.b || s.b < 1 || s.b > CLASSES) error = `반을 골라 주세요. (1~${CLASSES})`;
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
