// 일정 · 입시 안내에서 교사 화면과 학생 화면이 함께 쓰는 것: 날짜 계산 · 달력 · 줄 읽기.
// 원본 학년부앱(Code.gs · Teacher.html · Student.html)과 같은 규칙. 저장 전 검사는 서버(082)에서 다시 합니다.
import { esc } from '../../js/grade.js';

export const EVENT_CATS = ['', '학사', '시험', '행사', '기타'];
// 저장 값. '일정' = 전국 공통 일정, '대학별' = 대학마다 다른 발표 · 고사일
export const ADM_CATS = ['일정', '대학별', '신청', '설명회', '자료', '기타'];
const ADM_NAMES = { 일정: '공통 일정', 대학별: '대학별 일정' };
export const admName = (c) => ADM_NAMES[c] || c;
// 엑셀에는 화면 이름을 적어도 받음
const admValue = (s) => ADM_CATS.find((c) => [c, admName(c)].some((n) => n.replace(/\s/g, '') === s.replace(/\s/g, ''))) || s;
export const SITES = `<ul class="sites">
  <li><a href="https://www.adiga.kr" target="_blank" rel="noopener noreferrer"><b>대입정보포털 어디가</b><span>adiga.kr</span></a></li>
  <li><a href="https://www.suneung.re.kr" target="_blank" rel="noopener noreferrer"><b>대학수학능력시험(수능)</b><span>suneung.re.kr</span></a></li>
  <li><a href="https://www.kcue.or.kr" target="_blank" rel="noopener noreferrer"><b>한국대학교육협의회</b><span>kcue.or.kr</span></a></li>
</ul>`;

// ── 날짜 ──
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const parts = (ymd) => ymd.split('-').map(Number);
export const weekday = (ymd) => { const [y, m, d] = parts(ymd); return WEEK[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]; };
export const shortDay = (ymd) => { const [, m, d] = parts(ymd); return `${m}/${d}`; };
export const dayCount = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
// 3월부터 다음 해 2월까지가 한 학년도
export const schoolYear = (ymd) => { const [y, m] = parts(ymd); return m >= 3 ? y : y - 1; };
const pad = (n) => String(n).padStart(2, '0');
function ymd(y, m, d) {
  if (!(m >= 1 && m <= 12) || !(d >= 1) || d > new Date(Date.UTC(y, m, 0)).getUTCDate()) return '';
  return `${y}-${pad(m)}-${pad(d)}`;
}
export const cleanLine = (s) => String(s ?? '').replace(/[\u0000-\u001F\u007F\u200B-\u200F\u202A-\u202E]/g, ' ').replace(/\s+/g, ' ').trim();
export const cleanText = (s) => String(s ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000B-\u001F\u007F\u200B-\u200F\u202A-\u202E]/g, ' ').trim();
export const parseLink = (s) => (s && s.length <= 500 && /^https?:\/\/[^/?#@\s<>"'`\\]+([/?#][^\s<>"'`\\]*)?$/i.test(s) ? s : '');

// 구글 설문지 https 주소만 (083 eum_save_form 과 같게). 고치는 주소(/edit)는 isFormEditLink 로 따로 거름
export const parseFormLink = (s) => (parseLink(s) && /^https:\/\/(docs\.google\.com\/forms\/|forms\.gle\/)[A-Za-z0-9_\-/]+([?#][^\s<>"'`\\\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E]*)?$/i.test(s) ? s : '');
export const isFormEditLink = (s) => /\/edit\/?([?#]|$)/i.test(s);
export const FORM_LINK_MSG = '링크는 구글 설문지 주소만 넣을 수 있습니다. (https://docs.google.com/forms/... 또는 https://forms.gle/...)';

// ── 여러 줄 붙여넣기 ──  '3/2 개학식', '5/4~5/8 중간고사', '3월 2일 개학식', '2027-03-02 개학식'
function parseEventLine(line, year) {
  const one = '(?:(\\d{4})\\s*[-./]\\s*)?(\\d{1,2})\\s*(?:[/.]|월)\\s*(\\d{1,2})(?!\\d)\\s*일?\\.?(?:\\s*\\([월화수목금토일]\\))?';
  const re = new RegExp('^' + one + '(?:\\s*[~〜∼～]\\s*(?:' + one + '|(\\d{1,2})(?!\\d)\\s*일?(?:\\s*\\([월화수목금토일]\\))?))?(?:\\s*[:：]\\s*|\\s+)(.+)$');
  // 2027-03-02 처럼 적은 날짜는 점으로 바꿔 읽습니다.
  const m = re.exec(line.replace(/(^|[~〜∼～]\s*)(\d{4})-(\d{1,2})-(\d{1,2})/g, '$1$2.$3.$4'));
  if (!m) return { error: '날짜와 내용을 읽지 못했습니다. 예: 3/2 개학식' };
  const make = (y, mo, d) => ymd(y ? +y : (+mo >= 3 ? year : year + 1), +mo, +d);
  const date = make(m[1], m[2], m[3]);
  let end = date;
  if (m[5]) end = make(m[4] || (m[1] && +m[5] >= +m[2] ? m[1] : ''), m[5], m[6]);
  else if (m[7]) end = make(date.slice(0, 4), m[2], m[7]);
  if (!date || !end) return { error: '없는 날짜입니다.' };
  if (end < date) return { error: '끝나는 날이 시작일보다 빠릅니다.' };
  if (dayCount(date, end) > 100) return { error: '기간이 100일을 넘습니다.' };
  const text = cleanLine(m[8]);
  if (!text || text.length > 100) return { error: '내용은 1자 이상 100자 이하로 적어 주세요.' };
  return { date, end, text };
}
export const eventKey = (x) => [x.date, x.end, x.ban, x.text].join('|');
// { items, errors } 또는 { message }. existing: 이미 있는 일정
export function parseEventLines(raw, { ban, category, year }, existing) {
  const tooBig = { message: '한 번에 100줄까지 넣을 수 있습니다. 나눠서 넣어 주세요.' };
  if (raw.length > 20000) return tooBig;
  const lines = raw.split(/\r?\n|\r/).map((s) => s.trim()).filter(Boolean);
  if (!lines.length) return { message: '일정을 한 줄에 하나씩 적어 주세요.' };
  if (lines.length > 100) return tooBig;
  const seen = new Set(existing.map(eventKey));
  let errors = 0;
  const items = lines.map((line) => {
    const x = parseEventLine(line, year);
    if (x.error) { errors++; return { ...x, line }; }
    Object.assign(x, { line, ban, category });
    x.duplicate = seen.has(eventKey(x));
    seen.add(eventKey(x));
    return x;
  });
  return { items, errors };
}

// ── 입시 일정 엑셀 ──
export const ADM_ROWS_MAX = 300;
// '2027-09-20', '9/20', '9월 20일', '2027. 9. 20.(월)'
function looseDate(s) {
  const m = /^(?:(\d{4})\s*(?:[-./]|년)\s*)?(\d{1,2})\s*(?:[-./]|월)\s*(\d{1,2})\s*일?\.?(?:\s*\([월화수목금토일]\))?$/.exec(s);
  // 연도 없이 '9-20'처럼 적은 것은 받지 않습니다.
  if (!m || (!m[1] && /^\d{1,2}\s*-/.test(s))) return null;
  return { y: m[1] ? +m[1] : 0, m: +m[2], d: +m[3] };
}
function parseAdmissionRow(v, year) {
  let first = v.date, last = v.end;
  const range = /^([^~〜∼～]+)[~〜∼～]([^~〜∼～]+)$/.exec(first);
  if (range && !last) { first = range[1].trim(); last = range[2].trim(); }
  if (!first) return { error: '시작일 칸이 비어 있습니다.' };
  const a = looseDate(first);
  if (!a) return { error: '시작일을 읽지 못했습니다. 예: 2027-09-20 또는 9/20' };
  const y = a.y || (a.m >= 3 ? year : year + 1);
  const date = ymd(y, a.m, a.d);
  if (!date) return { error: '없는 날짜입니다.' };
  let end = '';
  if (last) {
    const day = /^(\d{1,2})\s*일?\.?(?:\s*\([월화수목금토일]\))?$/.exec(last);
    const b = day ? { y, m: a.m, d: +day[1] } : looseDate(last);
    if (!b) return { error: '끝 날짜를 읽지 못했습니다. 예: 9/23' };
    // 연도 없는 끝 날짜는 시작일을 따르고, 달이 앞서면 다음 해로 봅니다.
    end = ymd(b.y || (b.m < a.m ? y + 1 : y), b.m, b.d);
    if (!end) return { error: '없는 날짜입니다.' };
    if (end < date) return { error: '끝 날짜가 시작일보다 빠릅니다.' };
    if (dayCount(date, end) > 200) return { error: '기간이 200일을 넘습니다.' };
    if (end === date) end = '';
  }
  if (!v.title) return { error: '이름 칸이 비어 있습니다.' };
  if (v.title.length > 60) return { error: '이름은 60자 이하로 적어 주세요.' };
  if (v.text.length > 1000) return { error: '내용은 1000자 이하로 적어 주세요.' };
  const tent = v.tent.toLowerCase();
  const yes = ['예정', 'o', '○', 'ㅇ', 'y', '예', 'v', '√', '✓'].includes(tent);
  if (!yes && !['', '확정', 'x', 'n', '아니오'].includes(tent)) return { error: '예정 칸은 비우거나 "예정"이라고 적어 주세요.' };
  const category = admValue(v.cat || '일정');
  if (!ADM_CATS.includes(category)) return { error: '분류는 일정, 대학별, 신청, 설명회, 자료, 기타 중 하나이거나 비워 주세요.' };
  const link = v.link ? parseLink(v.link) : '';
  if (v.link && !link) return { error: '링크는 http:// 또는 https:// 로 시작하는 주소만 넣을 수 있습니다.' };
  return { category, title: v.title, text: v.text, date, end, tentative: yes, link };
}
export const admissionKey = (x) => x.title.replace(/\s+/g, '') + '|' + x.date;
// rows: 엑셀에서 읽은 줄 { n, date, end, title, tent, cat, text, link }
export function parseAdmissionRows(rows, year, existing) {
  const tooBig = { message: `한 번에 ${ADM_ROWS_MAX}줄까지 넣을 수 있습니다. 파일을 나눠 주세요.` };
  const seen = new Set(existing.map(admissionKey));
  const limits = { date: 100, end: 100, title: 300, tent: 100, cat: 100, text: 1200, link: 600 };
  const items = [];
  let errors = 0, examples = 0;
  for (const r of rows) {
    const v = {};
    let long = false, any = false;
    for (const [name, max] of Object.entries(limits)) {
      const raw = r[name] || '';
      if (raw.length > max) long = true;
      v[name] = name === 'text' ? cleanText(raw.slice(0, max)) : cleanLine(raw.slice(0, max));
      if (v[name]) any = true;
    }
    if (!any) continue;
    if (/^[(（]\s*예시\s*[)）]/.test(v.title)) { examples++; continue; }
    const x = long ? { error: '칸에 적은 글이 너무 깁니다.' } : parseAdmissionRow(v, year);
    x.line = `${r.n}번째 줄: ` + [v.date, v.title].join(' ').trim().slice(0, 60);
    if (x.error) errors++;
    else { x.duplicate = seen.has(admissionKey(x)); seen.add(admissionKey(x)); }
    items.push(x);
  }
  if (items.length > ADM_ROWS_MAX) return tooBig;
  if (!items.length) return { message: examples ? '예시 줄만 있습니다. 예시 아래에 일정을 적어 주세요.' : '넣을 일정이 없습니다. 제목 줄 아래에 적어 주세요.' };
  return { items, errors, examples };
}

// ── 입시 안내 목록 ──
// 다가오는 날짜(가까운 순), 날짜 없는 것(최근에 올린 순), 지난 날짜(최근 순). items 는 최근에 올린 순으로 옵니다.
export function sortAdmissions(items, today) {
  const list = items.map((x) => {
    const past = !!x.date && (x.end || x.date) < today;
    const dday = x.date ? dayCount(today, x.date) : null;
    return { ...x, past, dday, ongoing: !!x.end && !past && dday <= 0 };
  });
  const group = (x) => (!x.date ? 1 : x.past ? 2 : 0);
  return list.sort((a, b) => group(a) - group(b) || (a.date === b.date ? 0 : (a.date < b.date ? -1 : 1) * (group(a) === 2 ? -1 : 1)));
}
export function admissionHtml(x) {
  const label = x.past ? '지남' : x.ongoing ? '진행 중' : x.dday === 0 ? 'D-DAY' : 'D-' + x.dday;
  return `<div class="tags"><span class="tag">${esc(admName(x.category))}</span>${x.date
    ? `<span class="tag${x.past ? '' : ' dday'}">${esc(label)}</span><span>${esc(x.end ? `${x.date} ~ ${x.end}` : x.date)}</span>` : ''}${x.tentative ? '<span class="tag">예정</span>' : ''}</div>
    <h3 class="adm-title">${esc(x.title)}</h3>
    ${x.text ? `<p class="adm-text">${esc(x.text)}</p>` : ''}
    ${parseLink(x.link) ? `<a class="adm-link" href="${esc(x.link)}" target="_blank" rel="noopener noreferrer">링크 열기</a>` : ''}`;
}

// ── 달력과 일정 목록 ──
// state: { month: 'YYYY-MM', day, events, today }. actions(x) → 그 줄에 붙일 HTML (고칠 수 있을 때)
function moveMonth(month, step) {
  const [y, m] = parts(month);
  return new Date(Date.UTC(y, m - 1 + step, 1)).toISOString().slice(0, 7);
}
function eventRow(x, today, actions) {
  const past = x.end < today, soon = !past && dayCount(today, x.date) <= 7;
  const sub = [x.ban ? x.ban + '반' : '전체', x.category, x.end > x.date ? shortDay(x.end) + '까지' : ''].filter(Boolean).join(' · ');
  return `<div class="ev-row${past ? ' past' : soon ? ' soon' : ''}" data-id="${esc(x.id || '')}">
    <div class="ev-day">${esc(shortDay(x.date))}<small>(${weekday(x.date)})</small></div>
    <div class="ev-body"><b>${esc(x.text)}</b><span>${esc(sub)}</span>${actions ? actions(x) : ''}</div>
  </div>`;
}
// box 는 누를 때 다시 그립니다. (box.onclick 하나만 씀)
export function drawCalendar(box, state, actions) {
  const [y, m] = parts(state.month);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  let cells = WEEK.map((w, i) => `<span${i ? '' : ' class="sun"'}>${w}</span>`).join('') + '<span></span>'.repeat(first);
  for (let n = 1; n <= last; n++) {
    const day = `${state.month}-${pad(n)}`;
    const here = state.events.filter((x) => x.date <= day && x.end >= day);
    const cls = [(first + n - 1) % 7 === 0 ? 'sun' : '', day === state.today ? 'today' : '', day === state.day ? 'on' : ''].filter(Boolean).join(' ');
    cells += `<button type="button" class="${cls}" data-day="${day}" aria-label="${m}월 ${n}일, 일정 ${here.length}개">${n}<i>${here.slice(0, 3).map((x) => `<em${x.ban ? ' class="own"' : ''}></em>`).join('')}</i></button>`;
  }
  const from = state.day || `${state.month}-01`, to = state.day || `${state.month}-${pad(last)}`;
  const shown = state.events.filter((x) => x.date <= to && x.end >= from);
  box.innerHTML = `<div class="cal-head"><button type="button" data-move="-1" aria-label="이전 달">‹</button><strong>${y}년 ${m}월</strong><button type="button" data-move="1" aria-label="다음 달">›</button></div>
    <div class="cal-grid">${cells}</div>
    <div class="ev-title"><span>${state.day ? `${shortDay(state.day)} (${weekday(state.day)})` : `${m}월 일정`} · ${shown.length}개</span>${state.day ? '<button type="button" data-all>이 달 전체</button>' : ''}</div>
    ${shown.length ? shown.map((x) => eventRow(x, state.today, actions)).join('') : '<div class="ev-row">일정이 없습니다.</div>'}`;
  box.onclick = (e) => {
    const b = e.target.closest('button[data-move], button[data-day], button[data-all]');
    if (!b) return;
    if (b.dataset.move) { state.month = moveMonth(state.month, +b.dataset.move); state.day = ''; }
    else if (b.dataset.day) state.day = state.day === b.dataset.day ? '' : b.dataset.day;
    else state.day = '';
    drawCalendar(box, state, actions);
  };
}
