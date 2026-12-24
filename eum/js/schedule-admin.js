// 이음 교사 화면 '일정' · '입시 안내'. 원본 학년부앱 Teacher.html 의 같은 화면. 권한 확인은 서버(082)에서 다시 합니다.
import { api } from './api.js?v=6';
import { esc } from '../../js/grade.js';
import { xlsxFileProblem, readXlsxSheets, admissionPick, admissionTemplate } from './xlsx.js?v=3';
import { drawCalendar, parseEventLines, parseAdmissionRows, sortAdmissions, admissionHtml, schoolYear, weekday, parseLink, SITES } from './schedule.js?v=2';

const $ = (id) => document.getElementById(id);
const CLASSES = 10;
let me = null, toast = () => {};
let gen = 0;   // 로그아웃 · 다시 그리기 뒤 늦게 온 답은 버림
const isHead = () => me.role === '관리자' || me.role === '부장';
const canAddEvent = () => isHead() || (me.role === '담임' && !!me.ban);
const today = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
const fail = (e) => toast(e.message);

function seg(boxId, cardId, name) {
  document.querySelectorAll(`#${cardId} [data-panel]`).forEach((el) => el.classList.toggle('hidden', el.dataset.panel !== name));
  document.querySelectorAll(`#${boxId} button`).forEach((b) => { const on = b.dataset.sub === name; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
}
const evTab = (name) => seg('ev-seg', 'event-card', name);
const admTab = (name) => seg('adm-seg', 'adm-card', name);

export function initSchedule(staff, showToast) {
  const changed = !me || me.email !== staff.email;
  me = staff; toast = showToast; gen++;
  const bans = isHead() ? Array.from({ length: CLASSES + 1 }, (_, i) => i) : canAddEvent() ? [me.ban] : [];
  for (const id of ['ev-ban', 'bk-ban']) {
    const sel = $(id), prev = sel.value;
    sel.innerHTML = bans.map((b) => `<option value="${b}">${b ? b + '반' : '전체'}</option>`).join('');
    if (bans.map(String).includes(prev)) sel.value = prev;
  }
  const year = schoolYear(today());
  const prev = $('bk-year').value;
  $('bk-year').innerHTML = [year, year + 1].map((y) => `<option value="${y}">${y}학년도</option>`).join('');
  // '학년도'라는 말은 수능과 헷갈리므로 기간으로 보여 줍니다.
  const prevX = $('ax-year').value;
  $('ax-year').innerHTML = [year, year + 1].map((y) => `<option value="${y}">${y}년 3월 ~ ${y + 1}년 2월</option>`).join('');
  if (prev) $('bk-year').value = prev;
  if (prevX) $('ax-year').value = prevX;
  $('ev-seg').classList.toggle('hidden', !bans.length);
  $('adm-sites').innerHTML = SITES;
  if (changed) { evTab('cal'); admTab('list'); }
  loadEvents().catch(fail);
  loadAdmissions().catch(fail);
}
export function clearSchedule() {
  gen++; me = null;
  ev = { month: '', day: '', events: [], today: '' };
  adm = [];
  for (const id of ['ev-cal', 'adm-list', 'ev-ban', 'bk-ban']) $(id).innerHTML = '';
  resetEventForm(); clearBulk(); $('bk-text').value = ''; $('bk-cat').value = '';
  resetAdmForm(); clearXlsx();
}

// ── 일정 달력 ──
let ev = { month: '', day: '', events: [], today: '' };
let editId = null;
const rowActions = (x) => (x.canEdit ? `<details><summary></summary><div class="row">
  <button type="button" data-ev="edit">고치기</button><button type="button" class="danger" data-ev="del">삭제</button></div></details>` : '');
const drawEvents = () => drawCalendar($('ev-cal'), ev, rowActions);
async function loadEvents() {
  const g = gen, res = await api.listEvents();
  if (g !== gen) return;
  ev.events = res.events; ev.today = res.today;
  ev.month ||= res.today.slice(0, 7);
  drawEvents();
}
function resetEventForm() {
  editId = null;
  $('ev-form').reset();
  $('ev-title').textContent = '';
  $('ev-add').textContent = '넣기';
  $('ev-add').disabled = false;
  $('ev-cancel').classList.add('hidden');
}
$('ev-seg').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-sub]');
  if (!b) return;
  // 달력에서 고른 날짜를 미리 넣어 줍니다.
  if (b.dataset.sub === 'one' && !editId && ev.day) $('ev-date').value = ev.day;
  evTab(b.dataset.sub);
});
$('ev-reload').addEventListener('click', () => loadEvents().catch(fail));
$('ev-cancel').addEventListener('click', () => { resetEventForm(); evTab('cal'); });
$('ev-cal').addEventListener('click', async (e) => {
  const b = e.target.closest('button[data-ev]');
  if (!b) return;
  const x = ev.events.find((v) => v.id === b.closest('[data-id]').dataset.id);
  if (!x) return;
  if (b.dataset.ev === 'edit') {
    resetEventForm();
    editId = x.id;
    $('ev-date').value = x.date;
    $('ev-end').value = x.end > x.date ? x.end : '';
    $('ev-text').value = x.text;
    $('ev-cat').value = x.category;
    $('ev-ban').value = String(x.ban);
    $('ev-title').textContent = '일정 고치기';
    $('ev-add').textContent = '고친 내용 저장';
    $('ev-cancel').classList.remove('hidden');
    evTab('one');
    $('event-card').scrollIntoView();
    return;
  }
  if (!confirm(`'${x.text}' 일정을 삭제할까요?`)) return;
  b.disabled = true;
  try { await api.deleteEvent(x.id); if (editId === x.id) resetEventForm(); toast('삭제했어요.'); } catch (err) { toast(err.message); }
  loadEvents().catch(fail);
});
$('ev-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const x = { id: editId, date: $('ev-date').value, end: $('ev-end').value, text: $('ev-text').value.trim(), ban: +$('ev-ban').value, category: $('ev-cat').value };
  if (!x.date) return toast('날짜를 골라 주세요.');
  if (x.end && x.end < x.date) return toast('끝나는 날은 시작일보다 빠를 수 없습니다.');
  if (!x.text) return toast('내용을 입력해 주세요.');
  const g = gen;
  $('ev-add').disabled = true;
  try {
    await api.saveEvent(x);
    toast(x.id ? '고쳤습니다.' : '일정을 넣었습니다.');
    if (g !== gen) return;
    resetEventForm();
    ev.month = x.date.slice(0, 7); ev.day = '';
    evTab('cal');
    await loadEvents();
  } catch (err) { toast(err.message); $('ev-add').disabled = false; }
});

// ── 여러 줄 붙여넣기 ──
let bulk = null;
function clearBulk() {
  bulk = null;
  $('bk-list').innerHTML = ''; $('bk-summary').textContent = '';
  $('bk-save').classList.add('hidden'); $('bk-save').disabled = false;
}
for (const id of ['bk-text', 'bk-ban', 'bk-cat', 'bk-year']) $(id).addEventListener(id === 'bk-text' ? 'input' : 'change', clearBulk);
$('bk-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  clearBulk();
  const res = parseEventLines($('bk-text').value, { ban: +$('bk-ban').value, category: $('bk-cat').value, year: +$('bk-year').value }, ev.events);
  if (res.message) return toast(res.message);
  const add = res.items.filter((x) => !x.error && !x.duplicate), dup = res.items.filter((x) => x.duplicate).length;
  const day = (d) => `${d} (${weekday(d)})`;
  $('bk-list').innerHTML = res.items.map((x) => (x.error
    ? `<div class="prev-row bad"><b>${esc(x.line)}</b><span>${esc(x.error)}</span></div>`
    : `<div class="prev-row${x.duplicate ? ' dup' : ''}"><b>${esc(x.text)}</b><span>${day(x.date)}${x.end > x.date ? ' ~ ' + day(x.end) : ''}${x.duplicate ? ' · 이미 있음' : x.end < today() ? ' · 지난 날짜' : ''}</span></div>`)).join('');
  $('bk-summary').textContent = res.errors
    ? `읽지 못한 줄 ${res.errors}개. 고친 뒤 다시 미리 보기를 눌러 주세요.`
    : `새로 넣을 일정 ${add.length}개${dup ? `, 이미 있는 일정 ${dup}개` : ''}. 날짜를 확인해 주세요.`;
  bulk = add.map(({ date, end, ban, category, text }) => ({ date, end, ban, category, text }));
  $('bk-save').textContent = `${add.length}개 저장`;
  $('bk-save').classList.toggle('hidden', !!res.errors || !add.length);
});
$('bk-save').addEventListener('click', async () => {
  if (!bulk?.length) return;
  $('bk-save').disabled = true;
  try {
    const res = await api.addEvents(bulk);
    $('bk-text').value = ''; clearBulk(); evTab('cal');
    toast(`일정 ${res.added}개를 넣었습니다.`);
    await loadEvents();
  } catch (err) { toast(err.message); $('bk-save').disabled = false; }
});

// ── 입시 안내 ──
let adm = [];
let admEdit = null;
async function loadAdmissions() {
  const g = gen, res = await api.listAdmissions();
  if (g !== gen) return;
  adm = sortAdmissions(res.items, res.today);
  $('adm-seg').classList.toggle('hidden', !res.canAdd);
  $('adm-readonly').classList.toggle('hidden', res.canAdd);
  $('adm-defaults').classList.toggle('hidden', !res.canDefaults);
  if (!res.canAdd) admTab('list');
  $('adm-list').innerHTML = adm.length ? adm.map((x) => `<article class="adm" data-id="${esc(x.id)}">${admissionHtml(x)}
    <div class="nt-foot"><span class="muted small">올린 사람: ${esc(x.author || '')}</span>${x.canEdit
    ? '<span class="row"><button type="button" class="small-btn" data-adm="edit">고치기</button><button type="button" class="small-btn danger" data-adm="del">삭제</button></span>' : ''}</div>
  </article>`).join('') : '<p class="muted">올린 안내가 없습니다.</p>';
}
function resetAdmForm() {
  admEdit = null;
  $('adm-form').reset();
  $('adm-ftitle').textContent = '';
  $('adm-add').textContent = '올리기';
  $('adm-add').disabled = false;
  $('adm-cancel').classList.add('hidden');
}
$('adm-seg').addEventListener('click', (e) => { const b = e.target.closest('button[data-sub]'); if (b) admTab(b.dataset.sub); });
$('adm-reload').addEventListener('click', () => loadAdmissions().catch(fail));
$('adm-cancel').addEventListener('click', () => { resetAdmForm(); admTab('list'); });
$('adm-defaults').addEventListener('click', async () => {
  const b = $('adm-defaults');
  b.disabled = true;
  try {
    const res = await api.addAdmissionDefaults();
    toast(`${res.added}개를 넣었습니다.${res.skipped ? ` 이미 있는 ${res.skipped}개는 건너뛰었습니다.` : ''} '예정'은 발표 뒤 고쳐 주세요.`);
    await loadAdmissions();
  } catch (err) { toast(err.message); }
  b.disabled = false;
});
$('adm-list').addEventListener('click', async (e) => {
  const b = e.target.closest('button[data-adm]');
  if (!b) return;
  const x = adm.find((v) => v.id === b.closest('[data-id]').dataset.id);
  if (!x) return;
  if (b.dataset.adm === 'edit') {
    resetAdmForm();
    admEdit = x.id;
    $('adm-cat').value = x.category;
    $('adm-title-in').value = x.title;
    $('adm-text').value = x.text;
    $('adm-date').value = x.date;
    $('adm-end').value = x.end;
    $('adm-tent').checked = !!x.tentative;
    $('adm-url').value = x.link;
    $('adm-ftitle').textContent = '입시 안내 고치기';
    $('adm-add').textContent = '고친 내용 저장';
    $('adm-cancel').classList.remove('hidden');
    admTab('form');
    $('adm-card').scrollIntoView();
    return;
  }
  if (!confirm(`'${x.title}' 안내를 삭제할까요?`)) return;
  b.disabled = true;
  try { await api.deleteAdmission(x.id); if (admEdit === x.id) resetAdmForm(); toast('삭제했어요.'); } catch (err) { toast(err.message); }
  loadAdmissions().catch(fail);
});
$('adm-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const x = { id: admEdit, category: $('adm-cat').value, title: $('adm-title-in').value.trim(), text: $('adm-text').value.trim(),
    date: $('adm-date').value, end: $('adm-end').value, tentative: $('adm-tent').checked, link: $('adm-url').value.trim() };
  if (!x.title) return toast('제목을 입력해 주세요.');
  if (x.end && (!x.date || x.end < x.date)) return toast('끝나는 날은 날짜와 같거나 뒤여야 합니다.');
  if (x.link && !parseLink(x.link)) return toast('링크는 http:// 또는 https:// 로 시작해야 합니다.');
  const g = gen;
  $('adm-add').disabled = true;
  try {
    await api.saveAdmission(x);
    toast(x.id ? '고쳤습니다.' : '올렸습니다.');
    if (g !== gen) return;
    resetAdmForm(); admTab('list');
    await loadAdmissions();
  } catch (err) { toast(err.message); $('adm-add').disabled = false; }
});

// ── 수능 일정 엑셀 ──
let xRows = null, xItems = null, xSeq = 0, xUrl = '';
function clearXlsxPreview() {
  xSeq++; xItems = null;
  $('ax-list').innerHTML = ''; $('ax-summary').textContent = '';
  $('ax-save').classList.add('hidden'); $('ax-save').disabled = false;
  $('ax-upload').disabled = false;
}
function clearXlsx() {
  clearXlsxPreview();
  xRows = null; $('ax-file').value = '';
  if (xUrl) URL.revokeObjectURL(xUrl);
  xUrl = ''; $('ax-link').innerHTML = '';
}
function previewXlsx() {
  clearXlsxPreview();
  if (!xRows) return;
  const res = parseAdmissionRows(xRows, +$('ax-year').value, adm);
  if (res.message) { $('ax-summary').textContent = res.message; return toast(res.message); }
  $('ax-list').innerHTML = res.items.map((x) => {
    if (x.error) return `<div class="prev-row bad"><b>${esc(x.line)}</b><span>${esc(x.error)}</span></div>`;
    const day = (d) => `${d} (${weekday(d)})`;
    return `<div class="prev-row${x.duplicate ? ' dup' : ''}"><b>${esc(x.title)}</b><span>${day(x.date)}${x.end ? ' ~ ' + day(x.end) : ''} · ${esc(x.category)}${x.tentative ? ' · 예정' : ''}${x.duplicate ? ' · 이미 있음' : ''}</span></div>`;
  }).join('');
  const add = res.items.filter((x) => !x.error && !x.duplicate), dup = res.items.filter((x) => x.duplicate).length;
  const past = add.filter((x) => (x.end || x.date) < today()).length;
  $('ax-summary').textContent = (res.errors
    ? `틀린 줄 ${res.errors}개. 엑셀 파일을 고친 뒤 다시 올려 주세요.`
    : `새로 넣을 일정 ${add.length}개${dup ? `, 이미 있어 건너뜀 ${dup}개` : ''}. 연도와 날짜를 확인해 주세요.`)
    + (res.examples ? ` 예시 ${res.examples}줄은 뺐습니다.` : '') + (past ? ` 지난 날짜가 ${past}개 있습니다.` : '');
  xItems = add.map(({ category, title, text, date, end, tentative, link }) => ({ category, title, text, date, end, tentative, link }));
  $('ax-save').textContent = `${add.length}개 저장`;
  $('ax-save').classList.toggle('hidden', !!res.errors || !add.length);
}
$('ax-template').addEventListener('click', () => {
  if (xUrl) URL.revokeObjectURL(xUrl);
  xUrl = URL.createObjectURL(new Blob([admissionTemplate()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a');
  a.className = 'abtn wide';
  a.textContent = '안 받아지면 여기를 누르세요';
  a.href = xUrl;
  a.download = '수능일정_양식.xlsx';
  $('ax-link').replaceChildren(a);
  a.click();
});
$('ax-upload').addEventListener('click', () => { $('ax-file').value = ''; $('ax-file').click(); });
$('ax-year').addEventListener('change', previewXlsx);
$('ax-file').addEventListener('change', async () => {
  const file = $('ax-file').files?.[0];
  if (!file) return;
  clearXlsxPreview();
  xRows = null;
  const seq = xSeq;
  const stop = (message) => { if (seq !== xSeq) return; clearXlsxPreview(); toast(message); $('ax-summary').textContent = message; };
  const problem = xlsxFileProblem(file, 1024 * 1024);
  if (problem) return stop(problem);
  $('ax-upload').disabled = true;
  try {
    const found = await readXlsxSheets(await file.arrayBuffer(), admissionPick, '"시작일"과 "이름" 제목 줄을 찾지 못했습니다. 받은 양식에 적어 올려 주세요.');
    if (seq !== xSeq) return;
    if (!found[0].rows.length) return stop('넣을 일정이 없습니다. 제목 줄 아래에 적어 주세요.');
    xRows = found[0].rows;
    previewXlsx();
  } catch (err) {
    stop(err && err.friendly ? err.message : '엑셀 파일(.xlsx)을 읽지 못했습니다. 엑셀에서 다시 저장해 올려 주세요.');
  }
});
$('ax-save').addEventListener('click', async () => {
  if (!xItems?.length) return;
  $('ax-save').disabled = true;
  try {
    const res = await api.addAdmissions(xItems);
    xRows = null; clearXlsxPreview();
    $('ax-summary').textContent = `일정 ${res.added}개를 넣었습니다. '목록'에서 볼 수 있습니다.`;
    toast(`일정 ${res.added}개를 넣었습니다.`);
    await loadAdmissions();
  } catch (err) { toast(err.message); $('ax-save').disabled = false; }
});
