// 이음 교사 화면 '알림'(종례 · 공지 · 영상) · '담임'의 청소 (학생 명단은 eum.js, 출석은 attend.js) + 전자칠판 미리보기 · 주소 + 설정의 개인 시간표 엑셀.
// 전자칠판은 여기저기 적은 것을 모아 보여 주는 곳이라 따로 메뉴가 없고, 테마는 칠판 화면에서 바꿉니다.
// 원본 학년부앱 Teacher.html 의 같은 화면을 옮긴 것. 권한 확인은 서버(081)에서 다시 합니다.
import { api, isDemo, classCount, noticeImage } from './api.js?v=34';
import { esc } from '../../js/grade.js';
import { cameFrom } from './nav.js?v=40';
import { pickDays, daysText, daysNote, readDay } from './day-range.js?v=3';
import { createSheet, watchSheet, unsaved, dayLabel, photoField } from './sheet.js?v=27';
import { xrow, fillRows, guardForm, drafts, allowLeave } from './rows.js?v=6';
import { xlsxFileProblem, readXlsxSheets, pickTimetable, findStudentNo, timetableTemplate, noticePick, noticeTemplate, XLSX_BYTES_MAX } from './xlsx.js?v=8';

const $ = (id) => document.getElementById(id);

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
  if (!nfEdit && !$('nf-line').value && !$('nf-detail').value) resetNf();
  loadList().catch(fail);
  options($('vd-ban'), bans, '모든 반');
  $('vd-card').classList.toggle('hidden', !bans.length);
  document.querySelectorAll('#notice-card [data-panel="video"] .readonly').forEach((p) => p.classList.toggle('hidden', !!bans.length));
  const g = gen;
  api.expireImages().then(() => { if (g === gen) loadList().catch(fail); }).catch(() => {});   // 기간 지난 사진 정리
  options($('cl-ban'), Array.from({ length: classCount }, (_, i) => i + 1), '');
  if (!cleanSheet.dirty() && me.ban && me.ban <= classCount) $('cl-ban').value = String(me.ban);
  if (!cleanSheet.dirty()) { clBan = +$('cl-ban').value; cleanSheet.clear(); }
  showNt(ntTab);
  showCls(clsTab);
  initLinks();
  if (page === 'settings') loadTt().catch(fail);
}
export function clearBoard() {
  gen++; me = null;
  for (const id of ['vd-list', 'cl-ban', 'vd-ban', 'bl-ban', 'ln-ban']) $(id).innerHTML = '';
  ntTab = 'closing'; clsTab = 'roster'; ntKind = '종례'; nfBan = nlBan = null; nl = {};
  resetNf(); $('dlg-nf').close(); $('nl-list').innerHTML = $('nl-past').innerHTML = $('nl-ban').innerHTML = '';
  clearXl(); $('xl-link').innerHTML = '';
  cleanSheet.clear();
  $('vd-url').value = ''; $('vd-title').value = '';
  closeBig(); clearTt();
}

// ── 작은 탭: 알림(종례 · 공지 · 영상) · 담임(출석 · 학생 · 청소) ──
let ntTab = 'closing', clsTab = 'roster';
const KIND = { closing: '종례', notice: '공지' };
// 고른 버튼과 그 칸만 보이게
function pick(seg, card, name, panel = name) {
  document.querySelectorAll(`#${card} [data-panel]`).forEach((el) => el.classList.toggle('hidden', el.dataset.panel !== panel));
  document.querySelectorAll(`#${seg} button`).forEach((b) => { const on = b.dataset.sub === name; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
}
function showNt(name) {
  if (me && KIND[name] && KIND[name] !== ntKind) {
    ntKind = KIND[name];
    clearXl(); $('xl-link').innerHTML = '';
    nl = {}; resetNf(true);
    loadList().catch(fail);
  }
  ntTab = name;
  pick('nt-seg', 'notice-card', name, KIND[name] ? 'notice' : name);
  if (!me) return;
  drawNf();
  if (name === 'video') loadVideos().catch(fail);
}
function showCls(name) {
  clsTab = name;
  pick('cls-seg', 'class-card', name);
  if (me && name === 'clean') { if (cleanSheet.dirty()) cleanSheet.render(); else loadCleaning().catch(fail); }
}
for (const [id, show] of [['nt-seg', showNt], ['cls-seg', showCls]]) $(id).addEventListener('click', (e) => { const b = e.target.closest('button[data-sub]'); if (b) show(b.dataset.sub); });

// ── 종례 · 공지 (저장 모양은 '제목 | 세부 내용') ──
let ntKind = '종례';
const join = (d) => (d.detail.trim() ? `${d.line.trim()} | ${d.detail.trim()}` : d.line.trim());
const split = (text) => {
  const cut = String(text).search(/[|｜]/);
  return cut < 0 ? { line: String(text), detail: '' } : { line: text.slice(0, cut).trim(), detail: text.slice(cut + 1).trim() };
};
$('nt-preview').addEventListener('click', () => openBig(nlBan || me?.ban || 1));

// ── 올린 목록 + 쓰기 창 #dlg-nf (한 건 / 엑셀. 저장 함수에 한 줄씩 넘김) ──
let nfDays = { start: '', end: '' };   // 보이는 기간
let nlBan = null;   // 목록에 보이는 반 (부장 · 관리자는 고름. 전체로 올린 것은 늘 함께)
let nfBan = null, nfEdit = null, nfImage = '', nl = {}, nlSeq = 0, pastOpen = false;
const nfPhoto = photoField($('nf-photo'), (m) => toast(m));
const kst = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
const md = (d) => `${+d.slice(5, 7)}.${+d.slice(8)}`;
const banName = (b) => (!b ? '전체' : b === me.ban ? '우리 반' : b + '반');
function setDays(start, end) {
  nfDays = { start, end };
  $('nf-days-tx').textContent = daysText(start, end);
  $('nf-days-n').textContent = daysNote(start, end);
}
// 넣을 값: x 가 없으면 빈 칸. edit 이면 그 글을 고침, 아니면 새 글(다시 올리기)
function fillNf(x, edit) {
  const t = kst(), d = x ? split(x.text) : { line: '', detail: '' };
  nfEdit = edit ? x : null;
  nfImage = x?.image || '';
  $('nf-line').value = d.line; $('nf-detail').value = d.detail;
  setDays(edit ? x.start : t, edit ? x.end : t);
  nfPhoto.set(nfImage, x?.keep || '1w');
  $('nf-more').open = !!nfImage;
  if (x) nfBan = x.ban;
  else if (me) nfBan = isHead() ? nlBan ?? 0 : me.ban;   // 전체로 올린 뒤에도 다음 글은 우리 반부터
  $('nf-save').textContent = edit ? '저장' : '올리기';
  drawNf();
}
function resetNf(keepText) {
  if (keepText && !nfEdit) return drawNf();
  fillNf(null);
}
function drawNf() {
  $('nf-head').textContent = nfEdit ? ntKind + ' 고치기' : '새 ' + ntKind;
  $('nl-head').textContent = '올린 ' + ntKind;
  $('nf-open').textContent = `+ ${ntKind} 쓰기`;
  $('nf-photo').classList.toggle('plain', ntKind === '공지');   // 공지 사진은 끝나면 바로 지움 (보관 기간 없음)
  if (!me) return;
  if (isHead()) {
    if (!$('nf-to').querySelector('select')) $('nf-to').innerHTML = '<select aria-label="대상"></select>';
    const sel = $('nf-to').firstChild;
    sel.innerHTML = myBans(true).map((b) => `<option value="${b}"${b === nfBan ? ' selected' : ''}>${esc(banName(b))}</option>`).join('');
    sel.disabled = !!nfEdit;
  } else {
    $('nf-to').innerHTML = [me.ban, 0].filter((b) => nl[b]?.canEdit).map((b) => `<button type="button" class="chip" data-ban="${b}" aria-pressed="${b === nfBan}"${nfEdit ? ' disabled' : ''}>${banName(b)}</button>`).join('');
  }
  // 쓰기 버튼은 종례 · 공지에서, 올릴 수 있는 교사만
  $('nf-open').classList.toggle('hidden', !KIND[ntTab] || !Object.values(nl).some((r) => r.canEdit));
}
async function loadList() {
  const g = gen, seq = ++nlSeq, kind = ntKind;
  nlBan ??= me.ban && me.ban <= classCount ? me.ban : 0;
  if (nlBan > classCount) nlBan = 0;
  nfBan ??= nlBan;
  $('nl-ban').classList.toggle('hidden', !isHead());
  if (isHead()) { options($('nl-ban'), myBans(true), '전체'); $('nl-ban').value = String(nlBan); }
  const bans = [...new Set([isHead() ? nlBan : me.ban, 0])].filter((b) => b != null);
  const res = await Promise.all(bans.map((b) => api.sheetNotices(b, kind)));
  if (g !== gen || seq !== nlSeq) return;
  nl = Object.fromEntries(res.map((r, i) => [bans[i], { ...r, ban: bans[i], items: r.items.map((x) => ({ ...x, ban: bans[i] })) }]));
  if (!isHead() && !nl[nfBan]?.canEdit) nfBan = bans.find((b) => nl[b].canEdit) ?? nfBan;
  drawNf(); drawList();
}
function drawList() {
  const t = Object.values(nl)[0]?.today || kst(), items = Object.values(nl).flatMap((r) => r.items);
  const li = (x) => {
    const on = x.start <= t && t <= x.end, d = split(x.text), mine = x.canEdit ?? nl[x.ban].canEdit, can = Object.values(nl).some((r) => r.canEdit);
    const when = x.start === x.end ? (x.start === t ? '오늘' : dayLabel(x.start)) : `${md(x.start)} ~ ${md(x.end)}`;
    const pic = noticeImage(x.image);
    return xrow({ id: x.id, title: d.line, sub: [banName(x.ban), when, d.detail ? '세부 내용' : '', pic ? '사진' : ''].filter(Boolean).join(' · '),
      badge: on ? '오늘' : x.start > t ? '예정' : '지남', hot: on,
      body: `${d.detail ? `<p class="pre">${esc(d.detail)}</p>` : ''}${pic ? `<img class="xr-pic" src="${esc(pic)}" alt="사진" loading="lazy" onerror="this.remove()">` : ''}${x.author ? `<p class="muted small">올린 사람: ${esc(x.author)}</p>` : ''}`,
      acts: `${mine ? '<button type="button" data-nl="edit">고치기</button>' : ''}${can ? '<button type="button" data-nl="copy">다시 올리기</button>' : ''}${mine ? '<button type="button" data-nl="del">지우기</button>' : ''}` });
  };
  const live = items.filter((x) => x.end >= t).sort((a, b) => a.start.localeCompare(b.start)), past = items.filter((x) => x.end < t).sort((a, b) => b.end.localeCompare(a.end));
  fillRows($('nl-list'), live.map(li).join('') || `<li class="muted small">지금 올린 ${ntKind}가 없습니다</li>`);
  $('nl-past-btn').classList.toggle('hidden', !past.length);
  $('nl-past-btn').textContent = `지난 ${ntKind} ${past.length}개 ${pastOpen ? '접기' : '보기'}`;
  $('nl-past-btn').setAttribute('aria-expanded', String(pastOpen));
  $('nl-past').classList.toggle('hidden', !pastOpen || !past.length);
  fillRows($('nl-past'), pastOpen ? past.map(li).join('') : '');
}
$('nl-past-btn').addEventListener('click', () => { pastOpen = !pastOpen; drawList(); });
$('nf-days').addEventListener('click', async () => {
  const g = gen, was = nfEdit, got = await pickDays({ ...nfDays, title: ntKind + ' 보이는 기간', past: !!nfEdit });
  if (got && g === gen && was === nfEdit) setDays(got.start, got.end);
});
$('nf-to').addEventListener('click', (e) => { const b = e.target.closest('button[data-ban]'); if (b) { nfBan = +b.dataset.ban; drawNf(); } });
$('nf-to').addEventListener('change', (e) => { nfBan = +e.target.value; });
$('nl-ban').addEventListener('change', () => { nlBan = +$('nl-ban').value; loadList().catch(fail); });
// 쓰기 창
function nfTab(name) {
  $('nf-form').classList.toggle('hidden', name !== 'one');
  $('xl-box').classList.toggle('hidden', name !== 'xl');
  $('nf-seg').querySelectorAll('button').forEach((b) => { const on = b.dataset.nf === name; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
}
const nfDraft = () => !nfEdit && !!($('nf-line').value.trim() || $('nf-detail').value.trim() || nfPhoto.change()?.photo);
const nfWin = guardForm($('dlg-nf'), {
  state: () => { const c = nfPhoto.change(); return JSON.stringify([$('nf-line').value, $('nf-detail').value, nfDays, nfBan, c && [c.photo ? c.photo.size : String(c.photo), c.keep]]); },
  editing: () => !!nfEdit, draft: nfDraft, reset: () => fillNf(null), toast: (m) => toast(m),
});
function openNf(isCopy) {
  $('nf-seg').classList.toggle('hidden', !!nfEdit || !!isCopy);
  $('nf-cancel').classList.toggle('hidden', !nfDraft() || !!isCopy);
  nfTab('one'); drawNf();
  nfWin.open(isCopy);
}
$('nf-open').addEventListener('click', () => { if (!nfDraft()) fillNf(null); openNf(); });
$('nf-close').addEventListener('click', () => $('dlg-nf').close());
$('nf-seg').addEventListener('click', (e) => { const b = e.target.closest('button[data-nf]'); if (b) nfTab(b.dataset.nf); });
$('nf-cancel').addEventListener('click', () => { if (confirm('쓰던 글을 지우고 새로 쓸까요?')) { fillNf(null); $('nf-cancel').classList.add('hidden'); } });
window.addEventListener('eum-page', (e) => { if (me && e.detail === 'notice' && KIND[ntTab]) loadList().catch(fail); });
const reread = () => { loadList().catch(fail); };
$('nf-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  // '|' 는 제목과 세부 내용을 나누는 표시라 제목에는 못 씀
  const d = { line: $('nf-line').value.replace(/[|｜]/g, '/').replace(/\s+/g, ' '), detail: $('nf-detail').value };
  if (!d.line.trim()) { $('nf-line').focus(); return toast('제목을 써 주세요.'); }
  const text = join(d);
  if (text.length > 500) return toast('제목과 세부 내용을 합쳐 500자까지예요.');
  if (nfPhoto.busy()) return toast('사진을 준비하는 중이에요. 잠깐 뒤에 눌러 주세요.');
  const g = gen, old = nfEdit, ch = nfPhoto.change();
  $('nf-save').disabled = true;
  try {
    let photo = ch?.photo;
    // 다시 올리기: 사진은 새 파일로 (지워졌으면 글만)
    if (!old && photo === undefined && noticeImage(nfImage)) photo = await fetch(noticeImage(nfImage)).then((r) => (r.ok ? r.blob() : undefined)).catch(() => undefined);
    const row = { key: 'one', id: old?.id || '', ver: old?.ver || '', del: false, text, start: nfDays.start, end: nfDays.end, keep: ch?.keep || old?.keep || '1w' };
    if (old ? photo !== undefined : photo) row.photo = photo;
    const res = await api.saveNoticeSheet(nfBan, ntKind, [row]);
    if (g !== gen) return;
    toast(res?.conflicts?.length ? '다른 선생님이 먼저 고친 글이라 저장하지 않았습니다. 새로 읽었으니 다시 확인해 주세요.' : (old ? '저장했습니다.' : '올렸습니다.') + ' 칠판에는 1분 안에 나옵니다.');
    if (isHead() && nfBan) nlBan = nfBan;   // 올린 반의 목록을 보여 줌
    fillNf(null);
    $('dlg-nf').close();
    reread();
  } catch (x) { toast(x.message); } finally { $('nf-save').disabled = false; }
});
for (const id of ['nl-list', 'nl-past']) $(id).addEventListener('click', async (e) => {
  const b = e.target.closest('button[data-nl]');
  if (!b) return;
  const x = Object.values(nl).flatMap((r) => r.items).find((v) => v.id === b.closest('li').dataset.id);
  if (!x) return;
  if (b.dataset.nl !== 'del') {
    const edit = b.dataset.nl === 'edit', ban = isHead() ? nlBan : me.ban;
    if (nfDraft() && !confirm('쓰던 글이 있습니다. 지우고 이 글을 열까요?')) return;
    fillNf(x, edit);
    if (!edit && !nl[x.ban].canEdit) { nfBan = ban; drawNf(); }   // 남의 전체 글을 우리 반에 다시 올릴 때
    openNf(!edit);
    return;
  }
  if (!confirm(`'${split(x.text).line}' ${ntKind}를 지울까요?`)) return;
  b.disabled = true;
  try {
    const res = await api.saveNoticeSheet(x.ban, ntKind, [{ key: 'one', id: x.id, ver: x.ver, del: true }]);
    toast(res?.conflicts?.length ? '다른 선생님이 먼저 고친 글이라 지우지 않았습니다. 새로 읽었습니다.' : '지웠습니다.');
    if (nfEdit?.id === x.id) fillNf(null);
  } catch (err) { toast(err.message); }
  reread();
});

// ── 엑셀로 한꺼번에 넣기: 읽기 → 미리보기 → [N개 넣기]를 눌러야 저장 ──
let xlRows = null, xlBan = 0, xlSeq = 0, xlSaving = false, xlUrl = '';
function clearXl() {
  xlSeq++; xlRows = null;
  $('xl-summary').textContent = ''; $('xl-list').innerHTML = '';
  $('xl-foot').classList.add('hidden'); $('xl-dup').checked = false;
}
// 날짜 칸의 글 → { start, end } 또는 { why }. 연도 규칙은 달력 창(readDay)과 같음. '1.4~1.6'은 기간
function xlDays(raw, num) {
  const help = '날짜를 읽지 못했어요. 1/4 처럼 써 주세요';
  if (!raw) return { why: '날짜가 비었어요' };
  if (num && /^\d{1,2}\.[123]$/.test(raw)) { const [m, d] = raw.split('.'); return { why: `숫자 ${raw}로 바뀌어 ${m}월 ${d}일인지 ${d}0일인지 몰라요. ${m}/${d} 처럼 써 주세요` }; }
  const parts = raw.split(/[~～〜∼]/).map((s) => s.replace(/\([^)]*\)?/g, '').trim());
  const start = readDay(parts[0]);
  if (!start || parts.length > 2) return { why: help };
  let end = start;
  if (parts.length === 2) {
    const z = parts[1], year = +start.slice(0, 4);
    if (/^\d{1,2}\s*일?$/.test(z)) end = readDay(`${year}.${+start.slice(5, 7)}.${parseInt(z, 10)}`);
    else if (/^(\d{4}\D|\d{8}$)/.test(z)) end = readDay(z);
    else {
      const got = readDay(z);
      const at = (y) => (got ? readDay(`${y}.${+got.slice(5, 7)}.${+got.slice(8)}`) : '');
      end = at(year);
      if (end && end.slice(5, 7) < start.slice(5, 7)) end = at(year + 1);   // 12월 ~ 1월
    }
    if (!end) return { why: help };
  }
  if (end < start) return { why: '끝나는 날이 시작하는 날보다 빨라요' };
  if (end < kst()) return { why: '이미 지난 날이에요' };
  return { start, end };
}
function xlParse(x) {
  const d = { line: x.title.replace(/[|｜]/g, '/').replace(/\s+/g, ' ').trim(), detail: x.text.replace(/\r\n?/g, '\n') };
  const days = xlDays(x.date, x.num), text = join(d);
  const why = days.why || (!d.line ? '제목이 비었어요' : text.length > 500 ? '제목과 내용을 합쳐 500자까지예요' : '');
  return { ...d, ...days, n: x.n, raw: x.date, text, why };
}
const xlBans = () => (isHead() ? myBans(true) : [me.ban, 0].filter((b) => nl[b]?.canEdit));
const xlPicked = () => (xlRows || []).filter((r) => !r.why && (!r.dup || $('xl-dup').checked));
function drawXl() {
  const picked = xlPicked(), bad = xlRows.filter((r) => r.why).length, dup = xlRows.filter((r) => !r.why && r.dup).length;
  $('xl-summary').textContent = [`읽은 줄 ${xlRows.length}개`, `넣을 것 ${picked.length}개`, dup ? `이미 있음 ${dup}개` : '', bad ? `문제 ${bad}개` : ''].filter(Boolean).join(' · ');
  $('xl-list').innerHTML = xlRows.map((r) => {
    const note = r.why || (r.dup ? r.dup + ($('xl-dup').checked ? ' (그래도 넣음)' : ' (빼고 넣음)') : '');
    return `<div class="prev-row${r.why ? ' bad' : r.dup && !$('xl-dup').checked ? ' dup' : ''}"><span>${esc(r.start ? daysText(r.start, r.end) : r.raw || '날짜 없음')}</span><b>${esc(r.line || '(제목 없음)')}</b>${r.detail ? `<span class="pre">${esc(r.detail)}</span>` : ''}${note ? `<span class="xl-why">${esc(`${note} · 엑셀 ${r.n}번째 줄`)}</span>` : ''}</div>`;
  }).join('');
  if (isHead()) {
    $('xl-to').innerHTML = `<select aria-label="대상">${xlBans().map((b) => `<option value="${b}"${b === xlBan ? ' selected' : ''}>${esc(banName(b))}</option>`).join('')}</select>`;
  } else {
    $('xl-to').innerHTML = xlBans().map((b) => `<button type="button" class="chip" data-ban="${b}" aria-pressed="${b === xlBan}">${esc(banName(b))}</button>`).join('');
  }
  $('xl-dup-row').classList.toggle('hidden', !dup);
  $('xl-save').textContent = `${picked.length}개 넣기`;
  $('xl-save').disabled = xlSaving || !picked.length;
  $('xl-foot').classList.remove('hidden');
}
// 고른 대상에 이미 있는 것(같은 날 · 같은 내용)을 표시
async function checkXl() {
  const g = gen, seq = ++xlSeq, kind = ntKind;
  $('xl-save').disabled = true;
  const res = await api.sheetNotices(xlBan, kind);
  if (g !== gen || seq !== xlSeq || !xlRows) return;
  const key = (start, end, text) => [start, end, String(text).replace(/\r\n?/g, '\n').trim()].join('\n');
  const have = new Set(res.items.map((n) => key(n.start, n.end, n.text))), seen = new Set();
  for (const r of xlRows) {
    if (r.why) continue;
    const k = key(r.start, r.end, r.text);
    r.dup = have.has(k) ? '이미 있음' : seen.has(k) ? '파일에 같은 줄이 있음' : '';
    seen.add(k);
  }
  drawXl();
}
$('xl-template').addEventListener('click', () => {
  if (xlUrl) URL.revokeObjectURL(xlUrl);
  xlUrl = URL.createObjectURL(new Blob([noticeTemplate(ntKind)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a');
  a.className = 'abtn wide';
  a.textContent = '안 받아지면 여기를 누르세요';
  a.href = xlUrl;
  a.download = ntKind + '_양식.xlsx';
  $('xl-link').replaceChildren(a);
  a.click();
});
$('xl-upload').addEventListener('click', () => { $('xl-file').value = ''; $('xl-file').click(); });
$('xl-file').addEventListener('change', async () => {
  const file = $('xl-file').files?.[0];
  if (!file) return;
  clearXl();
  const g = gen, seq = xlSeq;
  const stop = (message) => { if (g !== gen || seq !== xlSeq) return; clearXl(); toast(message); $('xl-summary').textContent = message; };
  const problem = xlsxFileProblem(file, 1024 * 1024);
  if (problem) return stop(problem);
  try {
    const found = await readXlsxSheets(await file.arrayBuffer(), noticePick, '"날짜 · 제목 · 내용" 머리 줄을 찾지 못했습니다. 받은 양식에 적어 올려 주세요.');
    if (g !== gen || seq !== xlSeq) return;
    if (!found[0].rows.length) return stop('넣을 줄이 없습니다. (예시) 줄 아래에 적어 주세요.');
    xlRows = found[0].rows.map(xlParse);
    const bans = xlBans();
    xlBan = bans.includes(nfBan) ? nfBan : bans[0];
    drawXl();
    await checkXl();
  } catch (err) {
    stop(err && err.friendly ? err.message : '엑셀 파일(.xlsx)을 읽지 못했습니다. 엑셀에서 다시 저장해 올려 주세요.');
  }
});
const pickXlBan = (ban) => { if (xlSaving || !xlRows) return; xlBan = ban; drawXl(); checkXl().catch(fail); };
$('xl-to').addEventListener('click', (e) => { const b = e.target.closest('button[data-ban]'); if (b) pickXlBan(+b.dataset.ban); });
$('xl-to').addEventListener('change', (e) => pickXlBan(+e.target.value));
$('xl-dup').addEventListener('change', () => { if (xlRows) drawXl(); });
$('xl-save').addEventListener('click', async () => {
  const picked = xlPicked();
  if (xlSaving || !picked.length) return;
  const g = gen, ban = xlBan, kind = ntKind;
  xlSaving = true; $('xl-save').disabled = true;
  try {
    await api.saveNoticeSheet(ban, kind, picked.map((r, i) => ({ key: 'x' + i, id: '', ver: '', del: false, text: r.text, start: r.start, end: r.end, keep: '1w' })));
    if (g !== gen) return;
    const message = `${banName(ban)}에 ${kind} ${picked.length}개를 올렸습니다.`;
    clearXl(); $('dlg-nf').close();
    toast(message + ' 칠판에는 1분 안에 나옵니다.');
    if (isHead() && ban) nlBan = ban;   // 올린 반의 목록을 보여 줌
    reread();
  } catch (x) {
    toast(x.message);
    if (xlRows) $('xl-save').disabled = false;
  } finally { xlSaving = false; }
});

// ── 청소 구역: 반마다 '구역 | 담당' 목록 하나 (날짜 · 사진 없음) ──
let clBan = 0, clSeq = 0, clCanEdit = false;
const cleanSheet = watchSheet(createSheet({
  root: $('cl-sheet'), saveBtn: $('cl-save'), variant: 'clean', saveLabel: '청소 구역 저장하기', savedNote: ' 칠판의 청소 구역 버튼에서 볼 수 있어요.',
  toast: (m) => toast(m),
  cols: [{ key: 'area', label: '구역', head: '구역명', type: 'line', max: 30, main: true, blankPh: '청소 구역' },
    { key: 'who', label: '담당', head: '담당 학생 (번호)', type: 'line', max: 60, ph: '예) 1, 3', blankPh: '예) 1, 3' }],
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
  $('cl-add').classList.toggle('hidden', !res.canEdit);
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
$('cl-add').addEventListener('click', () => $('cl-sheet').querySelector('.sh-row.blank textarea')?.focus());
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
  $('vd-list').innerHTML = list.map((v) => `<li data-key="${esc(v.key)}"><div class="rw"><div><b>${esc(v.title || '제목 없는 영상')}</b><span>${[v.ban ? +v.ban + '반' : '모든 반', esc(v.author || '')].filter(Boolean).join(' · ')}</span></div><b class="dd${v.mode === 'show' ? ' hot' : ''}">${v.mode === 'show' ? '바로 띄움' : '링크만'}</b></div>
    <div class="row-acts"><a target="_blank" rel="noopener noreferrer" href="https://www.youtube.com/watch?v=${encodeURIComponent(v.id)}${v.start ? '&amp;t=' + Number(v.start) + 's' : ''}">영상 확인</a>${v.canStop ? '<button type="button" data-stop>끝내기</button>' : ''}</div></li>`).join('') || '<li class="muted small">지금 켜진 영상이 없습니다</li>';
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

// ── 전자칠판: 미리보기(더보기 · 알림 · 담임 · 진학) · 주소(설정) ──
const boardUrl = (ban, extra = '') => {
  const q = [ban ? 'ban=' + ban : '', isDemo ? 'demo' : '', extra].filter(Boolean).join('&');
  return new URL('../yangji/board/' + (q ? '?' + q : ''), location.href).href;
};
function initLinks() {
  const bans = Array.from({ length: classCount }, (_, i) => i + 1), first = !$('bl-ban').value;
  options($('bl-ban'), bans, '');
  if (first && me.ban) $('bl-ban').value = String(me.ban);
  options($('ln-ban'), [0, ...bans], '공통 (반을 눌러 고름)');
  drawLink();
}
function drawLink() {
  $('ln-open').href = $('ln-url').textContent = boardUrl(+$('ln-ban').value);
  $('ln-url').classList.add('hidden');
}
$('ln-ban').addEventListener('change', drawLink);
$('ln-copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(boardUrl(+$('ln-ban').value)); toast('전자칠판 주소를 복사했습니다.'); }
  catch { $('ln-url').classList.remove('hidden'); toast('복사하지 못했습니다. 아래 주소를 직접 선택해 복사해 주세요.'); }
});
$('bl-preview').addEventListener('click', () => openBig(+$('bl-ban').value || 1));
$('adm-preview').addEventListener('click', () => openBig(me?.ban || 1));

// 미리보기. 폰: 칠판 페이지를 그대로 엶(뒤로 버튼 · [닫기]로 돌아옴) — 돌린 iframe 은 폰에서 깜빡이고 글자가 안 그려졌음.
// 태블릿 · PC: 겹친 창
const BACK_KEY = 'eum-back';
const forgetBack = () => { try { sessionStorage.removeItem(BACK_KEY); } catch { /* 없어도 됩니다 */ } };
function closeBig() { document.querySelector('.preview-overlay')?.remove(); }
export function openBig(ban) {
  closeBig();
  if (Math.min(screen.width, screen.height) < 600 || innerWidth < 700) {
    const n = unsaved() + drafts() + xlPicked().length;
    if (n && !confirm(`저장 안 한 글이 ${n}개 있어요. 미리보기를 열면 지워질 수 있어요. 열까요?`)) return;
    try { sessionStorage.setItem(BACK_KEY, JSON.stringify({ page, tab: page === 'notice' ? ntTab : clsTab, from: cameFrom() })); } catch { /* '일정'으로 돌아옴 */ }
    allowLeave();
    location.href = boardUrl(ban, 'preview=1');
    return;
  }
  const overlay = document.createElement('div'), f = document.createElement('iframe');
  overlay.className = 'preview-overlay';
  overlay.innerHTML = '<div class="preview-stage"></div><button type="button" class="preview-close">닫기</button>';
  f.title = ban + '반 전자칠판 미리보기';
  f.src = boardUrl(ban, 'preview=1');
  overlay.firstChild.appendChild(f);
  overlay.lastChild.addEventListener('click', closeBig);
  document.body.appendChild(overlay);
}
// 미리보기에서 돌아와 화면을 새로 그릴 때 보던 화면 { page, from } (한 번만). 없으면 null
export function backPage() {
  let was = null;
  try { was = JSON.parse(sessionStorage.getItem(BACK_KEY)); } catch { /* 처음 화면 */ }
  forgetBack();
  let target = was?.page;
  if (!['boss', 'notice', 'class', 'admission', 'more', 'signup', 'settings', 'mytt'].includes(target)) return null;
  const inNotice = ['closing', 'notice', 'video'].includes(was.tab);
  if (target === 'class' && inNotice) target = 'notice';   // 탭을 나누기 전에 저장한 값
  if (target === 'notice' && inNotice) showNt(was.tab);
  if (target === 'class' && was.tab === 'clean') showCls('clean');
  return { page: target, from: ['events', 'boss'].includes(was.from) ? was.from : '' };
}
window.addEventListener('pageshow', (e) => { if (e.persisted) forgetBack(); });   // 화면이 그대로 살아 돌아옴

// ── 설정 > 개인 시간표 엑셀 (학번 칸만 읽고, 이름 칸은 읽지도 보내지도 않습니다) ──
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
let page = 'events';
window.addEventListener('eum-page', (e) => { page = e.detail; if (me && page === 'settings') loadTt().catch(fail); });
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
