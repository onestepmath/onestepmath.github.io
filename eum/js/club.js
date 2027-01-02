// 더보기 > 동아리: 희망 분야 조사 → 동아리 만들기 → 자동 배정 후 손으로 고치기 → 확정 (108)
// 담임 · 부장 · 관리자가 같은 일을 함(전체 반). 여러 명이 고치므로 저장할 때 화면에서 본 rev 를 보내고, 그 사이 바뀌었으면 서버가 거절
import { api } from './api.js?v=34';
import { toast } from './nav.js?v=40';
import { weekday } from './schedule.js?v=5';
import { assign } from './club-assign.js?v=1';
import { buildXlsx } from './xlsx.js?v=8';
import { readTable, guessColumns, checkSurvey, AS_BLANK } from './import.js?v=1';
import { esc } from '../../js/grade.js';

const $ = (id) => document.getElementById(id);
const md = (d) => `${+d.slice(5, 7)}/${+d.slice(8)}`;
const numOf = (no) => (/^\d{5}$/.test(no) ? Number(no.slice(3)) : no);
const DEFAULT_FIELDS = ['공학', '의생명', '자연과학', '인문', '사회', '교육', '예술', '체육'];
const button = () => document.querySelector('.more-list [data-page="club"]');
const active = () => !!me && !$('view-main').classList.contains('hidden') && !$('club-page').classList.contains('hidden');
const freshOpen = () => new Set(me?.role === '담임' && me.ban ? ['ban' + me.ban] : []);   // 담임은 자기 반을 처음에 펼침

let me = null, data = null, seq = 0, tab = 'want', busy = false;
let seen = null;          // 대신 입력 창을 열 때 본 희망 (그 사이 바뀌었으면 저장이 거절됨)
let opened = new Set();   // 펼쳐 둔 반 · 동아리 (다시 그려도 그대로)
let imp = null;           // 설문 결과 올리기 창: 읽은 표 · 고른 열 · 맞춘 분야 · 체크

export function initClub(staff) {
  const changed = !me || me.email !== staff.email || me.role !== staff.role || me.ban !== staff.ban;
  if (changed) clearClub();
  me = staff;
  if (changed) opened = freshOpen();
  button().classList.remove('hidden');
  if (changed && active()) load();
}
export function clearClub() {
  seq++; me = null; data = null; imp = null; tab = 'want'; opened = new Set();
  button().classList.add('hidden');
  for (const id of ['cb-top', 'cb-seg', 'cb-body', 'cb-dh', 'cb-dbody']) $(id).innerHTML = '';
  $('dlg-cb').close();
}

async function load() {
  if (!me) return;
  const g = ++seq;
  if (!data) $('cb-top').innerHTML = '<section class="card"><p class="muted">불러오는 중…</p></section>';
  try {
    const got = await api.clubGet();
    if (g !== seq) return;
    data = got;
    draw();
  } catch (e) {
    if (g !== seq) return;
    if (!data) $('cb-top').innerHTML = '<section class="card"><p class="muted">불러오지 못했어요.</p><button type="button" class="wide" data-act="reload">다시 불러오기</button></section>';
    toast(e.message);
  }
}

// ── 계산 ──
const clubOf = (id) => data.clubs.find((c) => c.id === id);
const rankOf = (s) => { const c = clubOf(s.club); return c ? s.picks.indexOf(c.field) + 1 : null; };
const rankText = (s) => { const r = rankOf(s); return r === null ? '미배정' : r ? `${r}지망` : '희망 밖'; };
const bans = () => [...new Set(data.students.map((s) => s.ban))].sort((a, b) => a - b);
const inBan = (b) => data.students.filter((s) => s.ban === b);
const who = (s) => `${s.ban}-${numOf(s.no)} ${s.name}`;
const when = (t) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

// ── 그리기 ──
function draw() {
  const s = data.survey;
  if (!s) {
    $('cb-top').innerHTML = `<section class="card cb-empty"><h2>동아리 희망 조사</h2><p class="muted">아직 조사가 없어요.</p>
      <div class="cb-ways">
        <div><button type="button" class="primary wide" data-act="new">조사 만들기</button><p>학생이 이음 앱에서 내요.</p></div>
        <div><button type="button" class="wide" data-act="import">설문 결과 올리기</button><p>구글 설문 파일로 채워요.</p></div>
      </div>
      <div class="cb-small"><button type="button" class="link" data-act="reload">새로고침</button></div></section>`;
    $('cb-seg').innerHTML = $('cb-body').innerHTML = '';
    $('cb-seg').classList.add('hidden');
    return;
  }
  const total = data.students.length, sent = data.students.filter((x) => x.picks.length).length;
  const late = s.state === 'open' && data.today > s.due;
  const state = s.state === 'open' ? (late ? '마감일 지남' : '받는 중') : s.state === 'closed' ? '배정 중' : '확정';
  const big = { open: ['close', '마감하기'], closed: ['done', data.joined ? '배정 확정하고 학생에게 알리기' : '배정 확정하기'], done: ['undo', '확정 취소'] }[s.state];
  $('cb-top').innerHTML = `<section class="card cb-head">
    <div class="cb-line"><h2>${esc(s.title)}</h2><span class="cb-state s-${s.state}">${state}</span></div>
    <p class="cb-sub">마감 ${md(s.due)}(${weekday(s.due)}) 밤 12시까지</p>
    <p class="cb-num">낸 학생 <b>${sent}</b> / 전체 ${total}</p>
    <button type="button" class="wide cb-big${s.state === 'done' ? '' : ' primary'}" data-act="${big[0]}">${big[1]}</button>
    ${s.updated_at ? `<p class="cb-edited">마지막으로 고침: ${esc(s.updated_name || '알 수 없음')} · ${when(s.updated_at)}</p>` : ''}
    <div class="cb-small">${s.state !== 'done' ? '<button type="button" class="cb-imp" data-act="import">설문 결과 올리기</button>' : ''}<button type="button" class="link" data-act="reload">새로고침</button>${s.state === 'closed' ? '<button type="button" class="link" data-act="reopen">다시 받기</button>' : ''}
      ${s.state !== 'done' ? '<button type="button" class="link" data-act="edit">조사 고치기</button>' : ''}${s.can_delete ? '<button type="button" class="link cb-del" data-act="delete">조사 지우기</button>' : ''}</div>
  </section>`;
  $('cb-seg').classList.remove('hidden');
  $('cb-seg').innerHTML = [['want', '희망 현황'], ['clubs', '동아리'], ['assign', '배정']]
    .map(([k, t]) => `<button type="button" data-tab="${k}" class="${k === tab ? 'on' : ''}" aria-pressed="${k === tab}">${t}</button>`).join('');
  $('cb-body').innerHTML = tab === 'want' ? drawWant() : tab === 'clubs' ? drawClubs() : drawAssign();
}

const pickRow = (x) => `<li><button type="button" data-pick="${esc(x.no)}"><b class="cb-n">${esc(numOf(x.no))}</b><span class="cb-who">${esc(x.name)}${x.source === 'teacher' ? '<em>대신 입력</em>' : x.source === 'form' ? '<em>설문</em>' : ''}</span>
  <span class="cb-picks${x.picks.length ? '' : ' none'}">${x.picks.length ? x.picks.map((f, i) => `${i + 1} ${esc(f)}`).join(' · ') : '안 냄'}</span></button></li>`;
function missing(b) {
  const no = inBan(b).filter((x) => !x.picks.length);
  if (!no.length) return '<p class="muted small">모두 냈어요.</p>';
  return `<div class="cb-miss"><span class="muted small">안 낸 번호</span>
    <div class="cb-chips">${no.map((x) => `<button type="button" data-pick="${esc(x.no)}">${esc(numOf(x.no))}</button>`).join('')}</div><button type="button" data-copy="${b}">번호 복사</button></div>`;
}
function drawWant() {
  const s = data.survey;
  const count = (f, i) => data.students.filter((x) => x.picks[i] === f).length;
  const rows = s.fields.map((f) => ({ f, n: [0, 1, 2].slice(0, s.picks).map((i) => count(f, i)) })).sort((a, b) => b.n[0] - a.n[0]);
  const max = Math.max(1, ...rows.map((r) => r.n[0]));
  return `<section class="card"><h2>분야별 희망</h2>${rows.map((r) => `<div class="cb-bar"><span class="cb-fn">${esc(r.f)}</span><span class="cb-track"><i style="width:${(r.n[0] / max) * 100}%"></i></span>
      <b>${r.n[0]}<small>명</small></b>${r.n.length > 1 ? `<span class="cb-rest">${r.n.slice(1).map((n, i) => `${i + 2}지망 ${n}`).join(' · ')}</span>` : ''}</div>`).join('')}</section>
    <section class="card"><h2>반별</h2>${bans().map((b) => {
    const list = inBan(b), key = 'ban' + b;
    return `<details class="cb-fold" data-key="${key}"${opened.has(key) ? ' open' : ''}><summary><b>${b}반</b><span>낸 수 ${list.filter((x) => x.picks.length).length}/${list.length}</span></summary>
        ${missing(b)}<ul class="cb-list">${list.map(pickRow).join('')}</ul></details>`;
  }).join('') || '<p class="muted">명단이 없어요.</p>'}
    ${s.state === 'done' ? '' : '<p class="muted small">학생 줄을 누르면 대신 넣거나 고칠 수 있어요.</p>'}</section>`;
}

function drawClubs() {
  const s = data.survey, closed = s.state === 'closed';
  const cap = data.clubs.reduce((n, c) => n + c.cap, 0), total = data.students.length;
  return `<section class="card"><p class="cb-sum">전체 정원 <b>${cap}</b> · 전체 학생 <b>${total}</b>${cap < total ? `<em class="cb-lack">${total - cap}자리 모자람</em>` : ''}</p>
    ${s.state === 'open' ? '<p class="muted small">마감한 뒤에 동아리를 만들 수 있어요. 아래 숫자로 미리 가늠해 보세요.</p>' : ''}
    ${s.state === 'done' ? '<p class="muted small">확정한 뒤에는 고칠 수 없어요. 고치려면 [확정 취소]를 눌러 주세요.</p>' : ''}
    ${closed ? '<button type="button" class="primary wide" data-act="add">+ 동아리 추가</button>' : ''}</section>
  ${s.fields.map((f) => {
    const mine = data.clubs.filter((c) => c.field === f), want = data.students.filter((x) => x.picks[0] === f).length;
    const seats = mine.reduce((n, c) => n + c.cap, 0), taken = mine.reduce((n, c) => n + c.count, 0);
    return `<section class="card cb-field"><h3>${esc(f)}<small>1지망 ${want}명 · 자리 ${taken}/${seats}</small>${want > seats ? `<em class="cb-lack">${want - seats}자리 모자람</em>` : ''}</h3>
      ${mine.length ? `<ul class="cb-list">${mine.map((c) => `<li><button type="button" data-club="${c.id}"${closed ? '' : ' disabled'}><span class="cb-who">${esc(c.name)}</span><b class="cb-cnt">${c.count}/${c.cap}</b>
        <span class="cb-picks">${esc([c.teacher, c.place].filter(Boolean).join(' · '))}</span></button></li>`).join('')}</ul>` : ''}</section>`;
  }).join('')}`;
}

const memberRow = (x) => `<li><button type="button" data-member="${esc(x.no)}"><span class="cb-who">${esc(who(x))}${x.fixed ? '<em>직접</em>' : ''}</span>
  <em class="cb-rank${rankOf(x) === 0 ? ' out' : ''}">${x.club ? rankText(x) : x.picks.length ? `1지망 ${esc(x.picks[0])}` : '희망 안 냄'}</em></button></li>`;
function drawAssign() {
  const s = data.survey;
  if (s.state === 'open') return '<section class="card"><p class="muted">마감한 뒤에 배정할 수 있어요.</p></section>';
  const assigned = data.students.filter((x) => clubOf(x.club)), left = data.students.filter((x) => !clubOf(x.club));
  const n = (r) => assigned.filter((x) => rankOf(x) === r).length;
  const sum = [...[1, 2, 3].slice(0, s.picks).map((r) => [`${r}지망`, n(r)]), ['희망 밖', n(0)], ['미배정', left.length]];
  const fold = (key, title, count, list, isOpen) => `<details class="cb-fold" data-key="${key}"${isOpen ? ' open' : ''}><summary><b>${title}</b><span>${count}</span></summary>
    ${list.length ? `<ul class="cb-list">${list.map(memberRow).join('')}</ul>` : '<p class="muted small">학생이 없어요.</p>'}</details>`;
  return `<section class="card">${s.state === 'closed' ? `<button type="button" class="primary wide" data-act="auto"${data.clubs.length ? '' : ' disabled'}>자동 배정</button>
      ${data.clubs.length ? '' : '<p class="muted small">동아리를 먼저 만들어 주세요.</p>'}` : ''}
    <p class="cb-result">${sum.map(([t, v]) => `<span>${t} <b>${v}</b>명</span>`).join('')}</p>
    <button type="button" class="wide" data-act="excel">엑셀 내려받기</button></section>
    <section class="card">${left.length ? fold('left', '미배정', `${left.length}명`, left, !opened.has('left-shut')) : '<p class="muted small">미배정 학생이 없어요.</p>'}
    ${data.clubs.map((c) => fold('club' + c.id, esc(c.name), `${c.count}/${c.cap}`, assigned.filter((x) => x.club === c.id), opened.has('club' + c.id))).join('')}</section>`;
}

// ── 창 ── (data-rev = 창을 열 때 본 값: 그 사이 다른 선생님이 바꿨으면 저장이 거절됨)
function dialog(title, body) {
  imp = null;
  $('cb-dh').textContent = title;
  $('cb-dbody').innerHTML = body;
  $('dlg-cb').showModal();
}
const closeBtn = '<button type="button" data-close>닫기</button>';
const option = (v, sel, text = v) => `<option value="${esc(v)}"${v === sel ? ' selected' : ''}>${esc(text)}</option>`;

function openPick(no) {
  const x = data.students.find((v) => v.no === no), s = data.survey;
  if (!x) return;
  if (s.state === 'done') return toast('확정한 조사는 고칠 수 없어요.');
  seen = { survey: s.id, no, from: [...x.picks], fromWish: x.wish || '' };
  dialog(who(x), `<form data-form="pick" novalidate>
    ${Array.from({ length: s.picks }, (_, i) => `<label class="field"><span>${i + 1}지망</span><select name="p">${option('', x.picks[i] || '', '분야 고르기')}${s.fields.map((f) => option(f, x.picks[i])).join('')}</select></label>`).join('')}
    <label class="field"><span>하고 싶은 활동 (안 써도 돼요)</span><input type="text" name="wish" maxlength="100" autocomplete="off" value="${esc(x.wish)}"></label>
    <div class="row">${closeBtn}<button type="submit" class="primary">${x.picks.length ? '고치기' : '대신 넣기'}</button></div></form>`);
}
function openSurvey(s, note = '') {
  const due = s ? s.due : new Date(Date.parse(data.today) + 14 * 86400000).toISOString().slice(0, 10);
  dialog(s ? '조사 고치기' : '조사 만들기', `${note ? `<p class="cb-note">${esc(note)}</p>` : ''}<form data-form="survey" data-id="${s ? s.id : ''}" data-rev="${s ? s.rev : ''}" novalidate>
    <label class="field"><span>제목</span><input type="text" name="title" maxlength="40" autocomplete="off" value="${esc(s ? s.title : `${data.today.slice(0, 4)} 동아리 희망 조사`)}"></label>
    <label class="field"><span>분야 (한 줄에 하나씩, 2~20개)</span><textarea name="fields" rows="8">${esc((s ? s.fields : DEFAULT_FIELDS).join('\n'))}</textarea></label>
    <label class="field"><span>지망 수</span><select name="picks">${[1, 2, 3].map((n) => option(n, s ? s.picks : 3, `${n}지망까지`)).join('')}</select></label>
    <label class="field"><span>마감일 (그날 밤 12시까지)</span><input type="date" name="due" value="${due}"></label>
    <div class="row">${closeBtn}<button type="submit" class="primary">${s ? '저장' : '시작하기'}</button></div></form>`);
}
function openClub(c) {
  const s = data.survey;
  dialog(c ? '동아리 고치기' : '동아리 추가', `<form data-form="club" data-id="${c ? c.id : ''}" data-rev="${s.rev}" novalidate>
    <label class="field"><span>이름</span><input type="text" name="name" maxlength="30" autocomplete="off" value="${esc(c?.name || '')}"></label>
    <label class="field"><span>분야</span><select name="field">${option('', c?.field || '', '분야 고르기')}${s.fields.map((f) => option(f, c?.field)).join('')}</select></label>
    <label class="field"><span>정원 (1~100)</span><input type="number" name="cap" min="1" max="100" inputmode="numeric" value="${c ? c.cap : 20}"></label>
    <label class="field"><span>담당 선생님 (안 써도 돼요)</span><input type="text" name="teacher" maxlength="20" autocomplete="off" value="${esc(c?.teacher || '')}"></label>
    <label class="field"><span>장소 (안 써도 돼요)</span><input type="text" name="place" maxlength="30" autocomplete="off" value="${esc(c?.place || '')}"></label>
    <div class="row">${closeBtn}<button type="submit" class="primary">저장</button></div>
    ${c ? `<button type="button" class="wide danger" data-remove="${c.id}" data-rev="${s.rev}">이 동아리 지우기</button>` : ''}</form>`);
}
function openMember(no) {
  const x = data.students.find((v) => v.no === no), s = data.survey;
  if (!x) return;
  const edit = s.state === 'closed', now = clubOf(x.club);
  const from = `data-no="${esc(no)}" data-from="${now ? now.id : ''}"`;
  dialog(who(x), `<p class="cb-picks">${x.picks.length ? x.picks.map((f, i) => `${i + 1}지망 ${esc(f)}`).join(' · ') : '희망을 안 냈어요.'}</p>
    ${x.wish ? `<p class="cb-wish">${esc(x.wish)}</p>` : ''}
    <p class="cb-sub">지금: ${now ? `${esc(now.name)} (${rankText(x)})` : '미배정'}</p>
    ${edit ? `<div class="cb-move">${data.clubs.map((c) => {
    const left = c.cap - c.count, mine = c.id === x.club, r = x.picks.indexOf(c.field) + 1;
    return `<button type="button" data-move="${c.id}" ${from}${mine || left <= 0 ? ' disabled' : ''}><span>${esc(c.name)}${r ? `<em>${r}지망</em>` : ''}</span><small>${mine ? '지금' : left > 0 ? `남은 자리 ${left}` : '꽉 참'}</small></button>`;
  }).join('')}</div>` : '<p class="muted small">확정한 뒤에는 옮길 수 없어요.</p>'}
    <div class="row">${closeBtn}${edit && now ? `<button type="button" class="danger" data-move="" ${from}>빼기</button>` : ''}</div>`);
}

// ── 설문 결과 올리기 ── (파일은 이 브라우저에서만 읽음)
function openImport() {
  if (data.survey?.state === 'done') return toast('확정을 취소한 뒤에 올릴 수 있어요.');
  dialog('설문 결과 올리기', `<p class="muted small">구글 시트에서 [파일] > [다운로드]한 .xlsx 또는 .csv 파일을 골라 주세요. 첫 줄에 학번 · 이름 · 1지망 제목이 있어야 해요.</p>
    <input type="file" id="cb-file" accept=".xlsx,.csv" aria-label="설문 결과 파일"><div id="cb-imp"></div><div class="row">${closeBtn}</div>`);
  imp = { table: null, cols: null, fieldMap: Object.create(null), replace: false, add: null, title: `${data.today.slice(0, 4)} 동아리 희망 조사`, send: null };
}
async function readImport(file) {
  const mine = imp;
  if (!mine || !file) return;
  mine.table = null; mine.send = null;
  $('cb-imp').innerHTML = '<p class="muted">읽는 중…</p>';
  try {
    const table = await readTable(file);
    if (imp !== mine) return;
    Object.assign(mine, { table, cols: guessColumns(table.head), fieldMap: Object.create(null), replace: false, add: null });
    drawImport();
  } catch (e) {
    if (imp === mine) $('cb-imp').innerHTML = `<p class="cb-note">${esc(e.friendly || /[가-힣]/.test(e.message) ? e.message : '파일을 읽지 못했어요.')}</p>`;
  }
}
const problemList = (problems) => problems.map((p) => `<details class="cb-fold"><summary><b>${p.reason}</b><span>${p.lines.length}줄</span></summary>
  <ul class="cb-bad">${p.lines.slice(0, 100).map((l) => `<li>${l.line}줄 · ${esc(l.text)}</li>`).join('')}${p.lines.length > 100 ? `<li>그 밖 ${p.lines.length - 100}줄</li>` : ''}</ul></details>`).join('');
function drawImport() {
  const m = imp;
  if (!m?.table || !data) return;
  const s = data.survey, box = $('cb-imp');
  m.send = null;
  if (s?.state === 'done') return void (box.innerHTML = '<p class="cb-note">확정을 취소한 뒤에 올릴 수 있어요.</p>');
  const add = m.add ?? !data.students.length;
  const r = checkSurvey(m.table, m.cols, {
    names: new Map(data.students.map((x) => [x.no, x.name])), classes: data.classes,
    have: new Set(data.students.filter((x) => x.picks.length).map((x) => x.no)),
    fields: s ? s.fields : null, picks: s ? s.picks : 3, fieldMap: m.fieldMap, replace: m.replace, add,
    now: new Map(data.students.map((x) => [x.no, { picks: x.picks, wish: x.wish || '' }])),
  });
  const colSelect = (key, label, now) => `<label class="field"><span>${label}</span><select data-col="${key}">${option(-1, now, '없음')}${m.table.head.map((h, i) => option(i, now, `${i + 1}열 ${h}`)).join('')}</select></label>`;
  const cols = `<div class="cb-cols">${colSelect('no', '학번', m.cols.no)}${colSelect('name', '이름', m.cols.name)}
    ${[0, 1, 2].map((i) => colSelect(`p${i}`, `${i + 1}지망`, m.cols.picks[i])).join('')}${colSelect('wish', '하고 싶은 활동', m.cols.wish)}${colSelect('time', '타임스탬프', m.cols.time)}</div>`;
  if (r.fatal) return void (box.innerHTML = `${cols}<p class="cb-note">${esc(r.fatal)}</p>`);
  const maps = r.unknown.length ? `<p class="cb-note">조사에 없는 분야가 있어요. 조사의 분야로 맞춰 주세요. 맞추지 않은 줄은 빠져요.</p>
    ${r.unknown.map((f) => `<label class="field"><span>${esc(f)}</span><select data-map="${esc(f)}">${option('', m.fieldMap[f] || '', '맞추지 않음')}${option(AS_BLANK, m.fieldMap[f], '빈칸으로 보기')}${s.fields.map((v) => option(v, m.fieldMap[f])).join('')}</select></label>`).join('')}` : '';
  const head = s ? (m.cols.picks.filter((i) => i >= 0).length > s.picks ? `<p class="muted small">이 조사는 ${s.picks}지망까지라 그 뒤 지망은 넣지 않아요.</p>` : '')
    : `<label class="field"><span>조사 제목</span><input type="text" data-title maxlength="40" autocomplete="off" value="${esc(m.title)}"></label>
      <p class="muted small">파일에 나온 분야 ${r.fields.length}개(${r.fields.map(esc).join(' · ')}) · ${r.picks}지망까지로 조사를 만들고, 바로 '배정 중'이 돼요.</p>`;
  const over = r.rows.length > 1000;
  const sheet = m.table.sheetNote ? `<p class="cb-note">${esc(m.table.sheetNote)}</p>` : '';
  box.innerHTML = `${sheet}${cols}${head}${maps}
    <p class="cb-sum">넣을 학생 <b>${r.rows.length}</b>명</p>
    ${r.have ? `<label class="cb-check"><input type="checkbox" data-opt="replace"${m.replace ? ' checked' : ''}><span>이미 낸 학생도 설문 결과로 바꾸기 (${r.have}명, 안 켜면 그대로)</span></label>` : ''}
    ${r.missing ? `<label class="cb-check"><input type="checkbox" data-opt="add"${add ? ' checked' : ''}><span>명단에 없는 학생 ${r.missing}명도 명단에 넣기</span></label>` : ''}
    ${add && r.newOnes.length ? `<details class="cb-fold"><summary><b>명단에 새로 넣을 학생</b><span>${r.newOnes.length}명</span></summary>
      <ul class="cb-bad">${r.newOnes.map((x) => `<li>${esc(x.no)} ${esc(x.name)}</li>`).join('')}</ul></details>` : ''}
    ${r.dup ? `<p class="muted small">같은 학번이 여러 번 있어 마지막 것만 써요 (${r.dup}건).</p>` : ''}
    ${r.cut ? `<p class="muted small">하고 싶은 활동이 100자를 넘는 ${r.cut}명은 앞 100자만 넣어요.</p>` : ''}
    ${r.problems.length ? `<p class="cb-sub">빠지는 줄</p>${problemList(r.problems)}` : ''}
    ${over ? '<p class="cb-note">한 번에 1000명까지예요. 파일을 나눠 주세요.</p>' : ''}
    <button type="button" class="primary wide" data-import${r.rows.length && !over ? '' : ' disabled'}>${r.rows.length}명 넣기</button>`;
  m.send = { survey: s ? s.id : null, base: s ? s.rev : null, title: null, fields: s ? null : r.fields, picks: s ? null : r.picks, rows: r.rows, replace: m.replace, add };
}
function saveImport() {
  const m = imp;
  if (!m?.send) return;
  const o = { ...m.send, title: m.send.survey ? null : m.title.trim() };
  if (!o.survey && !o.title) return toast('조사 제목을 넣어 주세요.');
  let out;
  return run(async () => {
    out = await api.clubImport(o);
    if (out.roster_added) window.dispatchEvent(new CustomEvent('eum-roster'));
  }, () => `${out.added + out.replaced}명을 넣었어요.${out.skipped ? ` 건너뜀 ${out.skipped}명.` : ''}${out.roster_added ? ` 명단에 ${out.roster_added}명 추가.` : ''}`);
}

// ── 바꾸기 ──
// 겹쳐 누르기는 막고, 끝나면 다시 읽음. 실패하면 창을 그대로 둠
async function run(work, done) {
  if (busy) return;
  busy = true;
  const email = me?.email;
  try {
    await work();
    if (me?.email === email) { $('dlg-cb').close(); toast(typeof done === 'function' ? done() : done); }
  } catch (e) { toast(e.message); }
  busy = false;
  if (me?.email === email) await load();
  if (imp && $('dlg-cb').open) drawImport();   // 저장이 거절되면 새로 읽은 값으로 다시 검사
}

function autoAssign() {
  const s = data.survey;
  if (data.students.some((x) => x.club) && !confirm('손으로 넣은 학생은 그대로 두고 나머지를 다시 나눠요. 다시 배정할까요?')) return;
  const { members } = assign({ students: data.students.map((x) => ({ no: x.no, picks: x.picks, fixedClub: x.fixed ? x.club : null })), clubs: data.clubs });
  run(() => api.clubAssignSave(s.id, s.rev, members.map((m) => ({ no: m.no, club: m.club }))), '자동 배정을 했어요.');
}

function excel() {
  const s = data.survey;
  const list = data.students.map((x) => ({ x, c: clubOf(x.club) }))
    .sort((a, b) => (!a.c - !b.c) || (a.c?.name || '').localeCompare(b.c?.name || '', 'ko') || a.x.no.localeCompare(b.x.no));
  // 반별: 학생이 앱을 안 쓰면 담임이 이 시트를 보고 알림
  const byBan = [[[`${s.title} · 반별`, 1]], [[`${md(data.today)} 기준`, 2]], ['반', '번호', '이름', '동아리', '담당', '장소'].map((h) => [h, 3]),
    ...[...data.students].sort((a, b) => a.ban - b.ban || a.no.localeCompare(b.no)).map((x) => {
      const c = clubOf(x.club);
      return [[x.ban, 8], [Number(numOf(x.no)) || 0, 8], [x.name, 4], [c ? c.name : '미배정', 4], [c?.teacher || '', 4], [c?.place || '', 4]];
    })];
  const rows = [[[`${s.title} · 배정 결과`, 1]], [[`${md(data.today)} 기준 · ${list.length}명`, 2]], ['동아리', '반', '번호', '이름', '지망'].map((h) => [h, 3]),
    ...list.map(({ x, c }) => [[c ? c.name : '미배정', 4], [x.ban, 8], [Number(numOf(x.no)) || 0, 8], [x.name, 4], [c ? rankText(x) : '', 5]])];
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([buildXlsx([{ name: '동아리 배정', head: 3, widths: [24, 6, 7, 14, 10], rows }, { name: '반별', head: 3, widths: [6, 7, 14, 24, 14, 18], rows: byBan }])], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  a.download = `${s.title.replace(/[\\/:*?"<>|\u0000-\u001F]+/g, ' ').trim() || '동아리'}_배정.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

async function copy(b) {
  const text = inBan(b).filter((x) => !x.picks.length).map((x) => numOf(x.no)).join(', ');
  try { await navigator.clipboard.writeText(text); toast('안 낸 번호를 복사했어요.'); }
  catch { prompt('길게 눌러 복사해 주세요.', text); }
}

$('club-page').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || !me) return;
  const d = b.dataset;
  if (d.act === 'reload') return load();
  if (!data) return;
  if (d.tab) { tab = d.tab; return draw(); }
  if (d.pick) return openPick(d.pick);
  if (d.member) return openMember(d.member);
  if (d.club) return openClub(clubOf(+d.club));
  if (d.copy) return copy(+d.copy);
  if (d.act === 'import') return openImport();
  const s = data.survey;
  if (d.act === 'new') return openSurvey(null);
  if (d.act === 'edit') return openSurvey(s);
  if (d.act === 'add') return openClub(null);
  if (d.act === 'auto') return autoAssign();
  if (d.act === 'excel') return excel();
  if (d.act === 'close') {
    if (!confirm('마감할까요? 학생은 더 이상 낼 수 없어요.')) return;
    return run(() => api.clubState(s.id, s.rev, 'closed'), '마감했어요.');
  }
  if (d.act === 'reopen') {
    if (s.due < data.today) return openSurvey(s, '마감일을 오늘 이후로 고쳐 저장한 뒤 [다시 받기]를 눌러 주세요.');
    if (!confirm('다시 받을까요? 학생이 마감일까지 내거나 고칠 수 있어요.')) return;
    return run(() => api.clubState(s.id, s.rev, 'open'), '다시 받아요.');
  }
  if (d.act === 'done') {
    const left = data.students.filter((x) => !clubOf(x.club)).length;
    if (!confirm(`${left ? `${left}명이 미배정이에요.\n\n` : ''}배정을 ${data.joined ? '확정하고 학생에게 알릴까요?' : '확정할까요?'}`)) return;
    return run(() => api.clubState(s.id, s.rev, 'done'), '확정했어요.');
  }
  if (d.act === 'undo') {
    if (!confirm('확정을 취소할까요? 학생에게는 배정이 다시 숨겨져요.')) return;
    return run(() => api.clubState(s.id, s.rev, 'closed'), '확정을 취소했어요.');
  }
  if (d.act === 'delete') {
    if (!confirm(`'${s.title}' 조사를 지울까요?\n\n학생이 낸 희망과 배정이 모두 지워져요. 되돌릴 수 없어요.`)) return;
    return run(() => api.clubSurveyDelete(s.id), '조사를 지웠어요.');
  }
});
// 펼침 기억 (미배정 묶음은 처음에 펼침이라 닫은 것을 기억)
$('cb-body').addEventListener('toggle', (e) => {
  const key = e.target.dataset?.key;
  if (!key) return;
  if (key === 'left') opened[e.target.open ? 'delete' : 'add']('left-shut');
  else opened[e.target.open ? 'add' : 'delete'](key);
}, true);

$('dlg-cb').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || !data) return;
  if ('close' in b.dataset) return $('dlg-cb').close();
  if ('import' in b.dataset) return saveImport();
  if (b.dataset.remove) {
    const c = clubOf(+b.dataset.remove), rev = +b.dataset.rev;
    if (!c || !confirm(`'${c.name}' 동아리를 지울까요?${c.count ? ` 배정된 ${c.count}명은 미배정이 돼요.` : ''}`)) return;
    return run(() => api.clubRemove(c.id, rev), '지웠어요.');
  }
  if ('move' in b.dataset) {
    const club = b.dataset.move ? +b.dataset.move : null, from = b.dataset.from ? +b.dataset.from : null;
    return run(() => api.clubMove(b.dataset.no, club, from), club ? '옮겼어요.' : '뺐어요.');
  }
});
$('dlg-cb').addEventListener('close', () => { imp = null; });
$('dlg-cb').addEventListener('change', (e) => {
  const t = e.target, d = t.dataset;
  if (!imp) return;
  if (t.id === 'cb-file') return void readImport(t.files[0]);
  if (d.col) { if (d.col[0] === 'p' && d.col.length === 2) imp.cols.picks[+d.col[1]] = +t.value; else imp.cols[d.col] = +t.value; }
  else if (d.map !== undefined) imp.fieldMap[d.map] = t.value;
  else if (d.opt === 'replace') imp.replace = t.checked;
  else if (d.opt === 'add') imp.add = t.checked;
  else return;
  const box = $('dlg-cb'), top = box.scrollTop;
  drawImport();
  box.scrollTop = top;
});
$('dlg-cb').addEventListener('input', (e) => { if (imp && e.target.dataset.title !== undefined) imp.title = e.target.value; });
$('dlg-cb').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target, kind = f.dataset.form, el = f.elements, s = data?.survey;
  if (!data) return;
  if (kind === 'pick') {
    const picks = [...f.querySelectorAll('select[name="p"]')].map((x) => x.value);
    if (picks.some((v) => !v)) return toast(`${s.picks}지망까지 모두 골라 주세요.`);
    if (new Set(picks).size !== picks.length) return toast('같은 분야는 한 번만 골라 주세요.');
    const o = { ...seen, picks, wish: el.wish.value.trim() };
    return run(() => api.clubPickFor(o), '저장했어요.');
  }
  if (kind === 'survey') {
    const id = Number(f.dataset.id) || null;
    const o = { id, base: id ? Number(f.dataset.rev) : null, title: el.title.value.trim(), fields: el.fields.value.split('\n').map((v) => v.trim()).filter(Boolean), picks: +el.picks.value, due: el.due.value };
    return run(() => api.clubSurveySave(o), id ? '저장했어요.' : '조사를 시작했어요.');
  }
  if (kind === 'club') {
    const c = { id: Number(f.dataset.id) || null, name: el.name.value.trim(), field: el.field.value, cap: Number(el.cap.value), teacher: el.teacher.value.trim(), place: el.place.value.trim() };
    if (!c.name) return toast('동아리 이름을 넣어 주세요.');
    if (!c.field) return toast('분야를 골라 주세요.');
    if (!Number.isInteger(c.cap) || c.cap < 1 || c.cap > 100) return toast('정원은 1~100명이에요.');
    return run(() => api.clubSave(s.id, Number(f.dataset.rev), c), '저장했어요.');
  }
});
window.addEventListener('eum-page', (e) => { if (e.detail === 'club') load(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'hidden' && active() && !$('dlg-cb').open) load(); });
