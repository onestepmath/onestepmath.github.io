// 이음 교사 화면 '신청 · 제출'(모집 · 구글 설문지). 원본 학년부앱 Teacher.html 의 같은 화면. 권한 확인은 서버(083)에서 다시 합니다.
import { api, noticeImage } from './api.js?v=21';
import { photoField } from './sheet.js?v=12';
import { esc } from '../../js/grade.js';
import { buildXlsx } from './xlsx.js?v=7';
import { sortAdmissions, parseFormLink, isFormEditLink, FORM_LINK_MSG } from './schedule.js?v=4';

const $ = (id) => document.getElementById(id);
let me = null, toast = () => {};
let gen = 0;   // 로그아웃 · 다시 그리기 뒤 늦게 온 답은 버림
let rcs = [], rcToday = '', rcScope = -1, rcEdit = '';
let fms = [], fmEdit = '';
let fileUrl = '';
let pics = { recruits: {}, forms: {} };
const rcPhoto = photoField($('rc-photo'), (m) => toast(m)), fmPhoto = photoField($('fm-photo'), (m) => toast(m));
const thumb = (p) => (p && noticeImage(p.image) ? `<img class="nt-thumb" src="${esc(noticeImage(p.image))}" alt="넣은 사진" loading="lazy" onerror="this.remove()">` : '');
// 글을 저장한 뒤 사진(바뀐 때만)
async function savePhoto(type, id, ban, change) {
  if (!change) return;
  try { await api.setItemImage(type, id, ban, change.photo, change.keep); } catch (x) { toast(`글은 저장했지만 사진은 못 올렸어요. ${x.message}`); }
}
const fail = (e) => toast(e.message);
const banName = (b) => (b ? b + '반' : '전체');

function tab(name) {
  document.querySelectorAll('#su-card [data-panel]').forEach((el) => el.classList.toggle('hidden', el.dataset.panel !== name));
  document.querySelectorAll('#su-seg button').forEach((b) => { const on = b.dataset.sub === name; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
}
const load = () => Promise.all([loadRecruits(), loadForms()]).catch(fail);

export function initSignup(staff, showToast) {
  const changed = !me || me.email !== staff.email;
  me = staff; toast = showToast; gen++;
  if (changed) tab('app');
  const g = gen;
  api.expireImages().catch(() => {}).then(() => { if (g === gen) load(); });   // 기간 지난 사진 정리
}
export function clearSignup() {
  gen++; me = null; rcs = []; fms = [];
  dropFile();
  for (const id of ['rc-list', 'fm-list', 'rc-ban', 'fm-ban']) $(id).innerHTML = '';
  resetRc(); resetFm();
}

// 고를 수 있는 대상. 비어 있으면 읽기만
function fillTargets(sel, box, note, targets) {
  const prev = $(sel).value;
  $(sel).innerHTML = targets.map((b) => `<option value="${b}">${banName(b)}</option>`).join('');
  if (targets.map(String).includes(prev)) $(sel).value = prev;
  $(box).classList.toggle('hidden', !targets.length);
  $(note).classList.toggle('hidden', !!targets.length);
}
// 다가오는 것 → 날짜 없는 것 → 지난 것 (목록은 최근에 올린 순으로 옵니다)
const tags = (x, today) => `<div class="tags"><span class="tag">${banName(x.ban)}</span>${x.closed || x.past ? '<span class="tag">마감</span>'
  : x.date ? `<span class="tag dday">${x.dday ? 'D-' + x.dday : 'D-DAY'}</span>` : ''}${x.date ? `<span>${esc(x.date)}까지</span>` : ''}</div>
  <h3 class="adm-title">${esc(x.title)}</h3>${x.text ? `<p class="adm-text">${esc(x.text)}</p>` : ''}`;
const editBtn = '<button type="button" data-act="edit">수정</button>', delBtn = '<button type="button" class="danger" data-act="del">삭제</button>';

// ── 모집 ──
async function loadRecruits() {
  const g = gen, [res, images] = await Promise.all([api.listRecruits(), api.itemImages()]);
  if (g !== gen) return;
  pics = images;
  rcs = sortAdmissions(res.items, res.today); rcToday = res.today; rcScope = res.scope;
  fillTargets('rc-ban', 'rc-box', 'rc-readonly', res.targets);
  drawRecruits();
}
function drawRecruits() {
  const open = new Set([...$('rc-list').querySelectorAll('details[open]')].map((d) => d.closest('[data-id]').dataset.id));
  dropFile();
  $('rc-list').innerHTML = rcs.length ? rcs.map((x) => {
    const counts = x.options.map((o) => `<div class="rc-count"><span>${esc(o.name)}</span><b class="${o.cap && o.count >= o.cap ? 'rc-full' : ''}">${o.count}${o.cap ? '/' + o.cap : ''}명${rcScope > 0 ? ' · 우리 반 ' + o.seen : ''}</b></div>`).join('');
    let last = null;
    const people = rcScope < 0 ? '' : `<details class="rc-people"${open.has(x.id) ? ' open' : ''}><summary>${rcScope ? '우리 반 신청자' : '신청자'} ${x.people.length}명</summary>${x.people.map((p) => {
      const head = p.choice !== last ? `<div class="rc-group">${esc(last = p.choice)}</div>` : '';
      return `${head}<div class="rc-person">${p.ban}반 ${esc(p.sid)} ${esc(p.name)}${p.answer ? `<span>${esc(x.question || '답')}: ${esc(p.answer)}</span>` : ''}</div>`;
    }).join('')}</details>
      <button type="button" class="primary wide" data-act="excel">엑셀 받기</button><div class="rc-file hidden"></div>`;
    // 날짜가 지난 것은 다시 열 수 없으니 고치기에서 마감일을 바꿉니다.
    const closeBtn = x.past ? '' : `<button type="button" data-act="close">${x.closed ? '다시 열기' : '마감하기'}</button>`;
    const buttons = x.canEdit ? `<div class="su-actions">${editBtn}${closeBtn}${delBtn}</div>` : '';
    return `<article class="adm" data-id="${esc(x.id)}">${tags(x, rcToday)}${thumb(pics.recruits[x.id])}<span class="muted small">만든 사람: ${esc(x.author)}</span>
      <div class="rc-counts">${counts}</div>${people}${buttons}</article>`;
  }).join('') : '<p class="muted">만든 모집이 없습니다.</p>';
}
function addOption(name = '', cap = 0) {
  if ($('rc-options').children.length >= 30) return;
  const row = document.createElement('div');
  row.className = 'rc-opt';
  row.innerHTML = `<input type="text" class="rc-opt-name" maxlength="40" autocomplete="off" placeholder="항목 이름" aria-label="항목 이름" value="${esc(name)}">
    <input type="text" class="rc-opt-cap" inputmode="numeric" maxlength="3" autocomplete="off" placeholder="정원" aria-label="정원 (비우면 제한 없음)" value="${cap || ''}">
    <button type="button" aria-label="이 항목 빼기">×</button>`;
  row.querySelector('button').addEventListener('click', () => {
    if ($('rc-options').children.length > 1) row.remove();
    else row.querySelectorAll('input').forEach((i) => { i.value = ''; });
  });
  $('rc-options').append(row);
}
function resetRc() {
  rcEdit = '';
  $('rc-form').reset();
  rcPhoto.set();
  $('rc-options').innerHTML = ''; addOption(); addOption();
  $('rc-ftitle').textContent = '모집 만들기';
  $('rc-save').textContent = '만들기';
  $('rc-save').disabled = false;
  $('rc-cancel').classList.add('hidden');
  $('rc-box').open = false;
}
$('rc-add-opt').addEventListener('click', () => addOption());
$('rc-cancel').addEventListener('click', resetRc);
$('rc-list').addEventListener('click', async (e) => {
  const b = e.target.closest('button[data-act]');
  if (!b) return;
  const card = b.closest('[data-id]'), x = rcs.find((v) => v.id === card.dataset.id), act = b.dataset.act;
  if (!x) return;
  if (act === 'excel') return download(x, card.querySelector('.rc-file'));
  if (act === 'edit') {
    resetRc();
    rcEdit = x.id;
    $('rc-title').value = x.title; $('rc-text').value = x.text; $('rc-question').value = x.question;
    $('rc-date').value = x.date; $('rc-ban').value = String(x.ban);
    $('rc-options').innerHTML = '';
    x.options.forEach((o) => addOption(o.name, o.cap));
    rcPhoto.set(pics.recruits[x.id]?.image, pics.recruits[x.id]?.keep);
    $('rc-ftitle').textContent = '모집 고치기';
    $('rc-save').textContent = '고친 내용 저장';
    $('rc-cancel').classList.remove('hidden');
    $('rc-box').open = true;
    $('rc-box').scrollIntoView();
    return;
  }
  if (act === 'del' && !confirm(`정말 삭제할까요? 신청 ${x.total}건도 함께 지워지고 되돌릴 수 없습니다.`)) return;
  b.disabled = true;
  try {
    if (act === 'del') { await api.deleteRecruit(x.id, pics.recruits[x.id]?.image); if (rcEdit === x.id) resetRc(); toast('삭제했습니다.'); }
    else { await api.closeRecruit(x.id, !x.closed); toast(x.closed ? '다시 열었습니다.' : '마감했습니다.'); }
  } catch (err) { toast(err.message); }
  loadRecruits().catch(fail);
});
$('rc-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const options = [...$('rc-options').children].map((row) => ({ name: row.querySelector('.rc-opt-name').value.trim(), cap: row.querySelector('.rc-opt-cap').value.trim() }))
    .filter((o) => o.name || o.cap);
  const x = { id: rcEdit, title: $('rc-title').value.trim(), text: $('rc-text').value.trim(), question: $('rc-question').value.trim(),
    date: $('rc-date').value, ban: +$('rc-ban').value, options };
  if (!x.title) return toast('제목을 입력해 주세요.');
  if (!options.length) return toast('선택 항목을 하나 이상 넣어 주세요.');
  if (options.some((o) => !o.name)) return toast('정원만 적은 줄이 있습니다. 항목 이름을 넣어 주세요.');
  if (options.some((o) => o.cap && !/^[1-9]\d{0,2}$/.test(o.cap))) return toast('정원은 1~999 숫자로 넣거나 비워 주세요.');
  if (rcPhoto.busy()) return toast('사진을 준비하는 중이에요. 잠깐 뒤에 눌러 주세요.');
  const g = gen, change = rcPhoto.change();
  $('rc-save').disabled = true;
  try {
    const id = await api.saveRecruit(x);
    await savePhoto('recruit', id, x.ban, change);
    if (!change) toast(x.id ? '고쳤습니다.' : '만들었습니다.');
    if (g !== gen) return;
    resetRc();
    await loadRecruits();
  } catch (err) { toast(err.message); $('rc-save').disabled = false; }
});

// ── 엑셀 (원본과 같은 두 시트). 글 칸은 모두 글자로 저장되어 수식이 되지 않습니다. ──
function sheets(x) {
  const scope = rcScope;
  const sub = `받은 날: ${rcToday} · 대상: ${banName(x.ban)}${x.date ? ' · 마감: ' + x.date : ''}${scope ? ` · 명단은 ${scope}반만` : ''} · ${x.people.length}명`;
  const head = ['번호', '항목', '반', '학번', '이름'], widths = [7, 24, 6, 11, 13];
  if (x.question) { head.push(x.question); widths.push(30); }
  head.push('신청 시각'); widths.push(18);
  const top = () => [[[x.title, 1]], [[sub, 2]], []];
  const list = top().concat([head.map((h) => [h, 3])]);
  x.people.forEach((p, i) => {
    const row = [[i + 1, 6], [p.choice, 4], [p.ban, 6], [String(p.sid), 5], [p.name, 5]];
    if (x.question) row.push([p.answer, 4]);
    row.push([p.at, 5]);
    list.push(row);
  });
  const sumHead = ['항목', '정원', scope ? '신청(전체)' : '신청', '남은 자리'], sumWidths = [30, 9, 12, 11];
  if (scope) { sumHead.push(scope + '반'); sumWidths.push(9); }
  const summary = top().concat([sumHead.map((h) => [h, 3])]);
  let total = 0, mine = 0;
  x.options.forEach((o) => {
    const row = [[o.name, 4], [o.cap || '-', 6], [o.count, 6], [o.cap ? Math.max(0, o.cap - o.count) : '-', 6]];
    if (scope) row.push([o.seen, 6]);
    total += o.count; mine += o.seen;
    summary.push(row);
  });
  const sum = [['합계', 7], ['', 8], [total, 8], ['', 8]];
  if (scope) sum.push([mine, 8]);
  summary.push(sum);
  return [{ name: '전체 명단', widths, head: 4, rows: list }, { name: '항목별 요약', widths: sumWidths, head: 4, rows: summary }];
}
// 파일이 막히는 곳을 위한 붙여넣기용 표. 수식으로 읽힐 글은 앞에 작은따옴표를 붙입니다.
const tableText = (rows) => rows.slice(3).map((row) => row.map(([v]) => {
  const s = String(v).replace(/[\t\r\n]+/g, ' ');
  return typeof v !== 'number' && s !== '-' && /^\s*[=+\-@]/.test(s) ? "'" + s : s;
}).join('\t')).join('\n');
function dropFile() {
  if (fileUrl) URL.revokeObjectURL(fileUrl);
  fileUrl = '';
}
function download(x, box) {
  const all = sheets(x);
  const name = (x.title.replace(/[\\/:*?"<>|\u0000-\u001F]+/g, ' ').trim().slice(0, 40) || '모집') + '_' + rcToday + '.xlsx';
  dropFile();
  $('rc-list').querySelectorAll('.rc-file').forEach((el) => { el.classList.add('hidden'); el.innerHTML = ''; });
  fileUrl = URL.createObjectURL(new Blob([buildXlsx(all)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  box.innerHTML = `<p class="muted small">파일이 안 받아지면 다시 받기를 누르거나, 표를 복사해 엑셀에 붙여 넣으세요.</p>
    <div class="su-actions"><a class="abtn">파일 다시 받기</a><button type="button">표 복사</button></div>
    <textarea class="rc-copy hidden" readonly aria-label="복사할 표"></textarea>`;
  const link = box.querySelector('a'), area = box.querySelector('textarea'), note = box.querySelector('p');
  link.href = fileUrl; link.download = name;
  box.querySelector('button').addEventListener('click', () => {
    area.value = tableText(all[0].rows);
    area.classList.remove('hidden');
    area.focus(); area.select();
    let done = false;
    try { done = document.execCommand('copy'); } catch { /* 길게 눌러 복사 */ }
    note.textContent = done ? '복사했습니다. 엑셀이나 구글 시트에 붙여 넣으세요.' : '아래 글을 길게 눌러 모두 선택한 뒤 복사하세요.';
  });
  box.classList.remove('hidden');
  link.click();
}

// ── 설문지 ──
async function loadForms() {
  const g = gen, [res, images] = await Promise.all([api.listForms(), api.itemImages()]);
  if (g !== gen) return;
  pics = images;
  fms = sortAdmissions(res.items, res.today);
  fillTargets('fm-ban', 'fm-box', 'fm-readonly', res.targets);
  $('fm-list').innerHTML = fms.length ? fms.map((x) => `<article class="adm${x.past ? ' su-past' : ''}" data-id="${esc(x.id)}">${tags(x, res.today)}${thumb(pics.forms[x.id])}
    <span class="muted small">올린 사람: ${esc(x.author)}</span>
    <div class="su-actions">${parseFormLink(x.link) ? `<a class="abtn" href="${esc(x.link)}" target="_blank" rel="noopener noreferrer">열기</a>` : ''}${x.canEdit ? editBtn + delBtn : ''}</div>
  </article>`).join('') : '<p class="muted">올린 설문지가 없습니다.</p>';
}
function resetFm() {
  fmEdit = '';
  $('fm-form').reset();
  fmPhoto.set();
  $('fm-ftitle').textContent = '설문지 올리기';
  $('fm-save').textContent = '올리기';
  $('fm-save').disabled = false;
  $('fm-cancel').classList.add('hidden');
  $('fm-box').open = false;
}
$('fm-cancel').addEventListener('click', resetFm);
$('fm-list').addEventListener('click', async (e) => {
  const b = e.target.closest('button[data-act]');
  if (!b) return;
  const x = fms.find((v) => v.id === b.closest('[data-id]').dataset.id);
  if (!x) return;
  if (b.dataset.act === 'edit') {
    resetFm();
    fmEdit = x.id;
    $('fm-title').value = x.title; $('fm-link').value = x.link; $('fm-text').value = x.text;
    $('fm-date').value = x.date; $('fm-ban').value = String(x.ban);
    fmPhoto.set(pics.forms[x.id]?.image, pics.forms[x.id]?.keep);
    $('fm-ftitle').textContent = '설문지 고치기';
    $('fm-save').textContent = '고친 내용 저장';
    $('fm-cancel').classList.remove('hidden');
    $('fm-box').open = true;
    $('fm-box').scrollIntoView();
    return;
  }
  if (!confirm(`정말 삭제할까요? 설문지와 응답은 지워지지 않습니다.`)) return;
  b.disabled = true;
  try { await api.deleteForm(x.id, pics.forms[x.id]?.image); if (fmEdit === x.id) resetFm(); toast('삭제했습니다.'); } catch (err) { toast(err.message); }
  loadForms().catch(fail);
});
$('fm-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const x = { id: fmEdit, title: $('fm-title').value.trim(), link: $('fm-link').value.trim(), text: $('fm-text').value.trim(), date: $('fm-date').value, ban: +$('fm-ban').value };
  if (!x.title) return toast('제목을 입력해 주세요.');
  if (!parseFormLink(x.link)) return toast(FORM_LINK_MSG);
  if (isFormEditLink(x.link)) return toast('설문지를 고치는 주소입니다. 설문지의 보내기에서 링크를 복사해 넣어 주세요.');
  if (fmPhoto.busy()) return toast('사진을 준비하는 중이에요. 잠깐 뒤에 눌러 주세요.');
  const g = gen, change = fmPhoto.change();
  $('fm-save').disabled = true;
  try {
    const id = await api.saveForm(x);
    await savePhoto('form', id, x.ban, change);
    if (!change) toast(x.id ? '고쳤습니다.' : '올렸습니다.');
    if (g !== gen) return;
    resetFm();
    await loadForms();
  } catch (err) { toast(err.message); $('fm-save').disabled = false; }
});

$('su-seg').addEventListener('click', (e) => { const b = e.target.closest('button[data-sub]'); if (b) tab(b.dataset.sub); });
$('su-reload').addEventListener('click', load);
resetRc();
