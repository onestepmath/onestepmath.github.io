// 빠른 계산 (2026-12-30 사용자: 수능 문제를 풀 때 바로 나와야 하는 계산 연습): 유형별 연습 첫 화면 맨 위 칸
// 한 판 10문제, 보기를 누르면 바로 다음 문제. 9개 이상 맞혀야 기록. 성취도 · 속도 등급 · 걸음 · 오답노트에는 안 들어감. 기록은 이 기기에만(localStorage)
import { UNITS, PACKS, makeRound } from './calc-gen.js?v=2';
import { mathText } from './paper.js?v=30';
import { Pad } from './pad.js?v=3';

const N = 10, NEED = 9;
const STEP = [2, 1.5, 1];   // 목표 1 · 2 · 3단계 = 기준 시간의 몇 배 (2026-12-30 사용자). 단계는 모두 열려 있고 학생이 고름
let pad = null;   // 풀이 칸 (2026-12-30 사용자: 암산이 힘든 학생이 대부분). 폰도 나옴. 저장 안 하고 문제마다 새 칸
let on = false, run = null, unit = null, kind = null, who = '', box = null, head = null;
const key = () => `math-quiz-calc:${who}`;
const load = () => { try { return JSON.parse(localStorage.getItem(key())) || {}; } catch { return {}; } };
const save = (r) => { try { localStorage.setItem(key(), JSON.stringify(r)); } catch { /* 저장 못 해도 연습은 됨 */ } };
const secT = (ms) => { const s = Math.round(ms / 1000); return s < 60 ? `${s}초` : `${Math.floor(s / 60)}분${s % 60 ? ` ${s % 60}초` : ''}`; };
const packOf = (id) => PACKS.find((p) => p.id === id);
const goal = (qs, k) => qs.reduce((a, q) => a + q.sec, 0) * 1000 * STEP[k - 1];
const FN = /^(log|sin|cos|tan|lim)$/;
const mt = (s) => mathText(s.replace(/\([^()]*\)/g, (m) => m.replace(/ /g, '\u00a0')))   // 괄호 안에서 줄이 갈리지 않게
  .replace(/<span class="up">([a-z]+)<\/span>/g, (m, w) => (FN.test(w) ? m : `<i>${w}</i>`))   // xy · abc · dx 도 기울임
  .replace(/<span class="up">lim<\/span><sub class="ix">(.*?)<\/sub>/g, '<span class="ca-lim"><span class="up">lim</span><span class="ca-lo">$1</span></span>')
  .replace(/∫<sub class="ix">(.*?)<\/sub><sup class="ex">(.*?)<\/sup>/g, '<span class="ca-int"><span class="ca-is">∫</span><span class="ca-ie"><span>$2</span><span>$1</span></span></span>');

export const calcOn = () => on;
export function calcOff() { on = false; run = null; unit = null; kind = null; }
// 유형별 연습 첫 화면에 넣는 칸
export const calcCard = (more = '') => `<div class="card su-list"><button type="button" class="su-row sj" data-calc="open">
  <span class="su-name"><b>빠른 계산</b><span class="small muted">바로 나와야 하는 계산을 ${N}문제씩 · 시간 재기</span></span><span class="ser-ar">›</span></button>${more}</div>`;

// head(제목, 뒤로 글, 설명) · box = 그릴 곳
export function openCalc(no, main, setHead) { who = no; box = main; head = setHead; on = true; unit = null; kind = null; home(); }
export function calcBack() {   // true = 안에서 한 단계 뒤로, false = 빠른 계산을 나감
  if (run) { run = null; steps(); return true; }
  if (kind) { kind = null; list(); return true; }
  if (unit) { unit = null; home(); return true; }
  on = false; return false;
}
// 단원 고르기
function home() {
  const rec = load();
  head('빠른 계산', '‹ 유형별 연습', '');
  box.innerHTML = [...new Set(UNITS.map((u) => u.subj))].map((sj) => `<div class="card su-list ca-units"><h2 class="ca-subj">${sj}</h2>${UNITS.filter((u) => u.subj === sj).map((u) => {
    const n = u.packs.filter((id) => rec[id]?.best).length;
    return `<button type="button" class="su-row sj" data-calc="u:${u.id}"><span class="su-name"><b>${u.name}</b><span class="small muted">${u.packs.map((id) => packOf(id).name).join(' · ')}</span></span>${n ? `<span class="small ca-best">${n}/${u.packs.length}</span>` : ''}<span class="ser-ar">›</span></button>`;
  }).join('')}</div>`).join('');
  window.scrollTo(0, 0);
}
function list() {
  const rec = load();
  head(unit.name, '‹ 빠른 계산', '');
  box.innerHTML = `<div class="card su-list">${unit.packs.map(packOf).map((p) => {
    const r = rec[p.id];
    return `<button type="button" class="su-row sj" data-calc="${p.id}"><span class="su-name"><b>${p.name}</b><span class="small muted">${p.sub}</span>${r?.best ? `<span class="small ca-best">${r.lv ? `${r.lv}단계 달성 · ` : ''}최고 기록 ${secT(r.best)}</span>` : ''}</span><span class="ser-ar">›</span></button>`;
  }).join('')}</div><p class="muted small ser-note">${N}문제 중 ${NEED}개 이상 맞혀야 기록으로 남아요. 숫자는 할 때마다 바뀌고, 성취도에는 들어가지 않아요.</p>`;
  window.scrollTo(0, 0);
}
// 목표 단계 고르기
function steps() {
  const p = packOf(kind), r = load()[kind], lv = r?.lv || 0, avg = p.T.reduce((a, t) => a + t.sec, 0) / p.T.length;
  head(p.name, `‹ ${unit.name}`, '');
  box.innerHTML = `<div class="card su-list"><h2 class="ca-subj">목표 단계 고르기</h2>${STEP.map((m, i) => `<button type="button" class="su-row sj" data-calc="g:${i + 1}"><span class="su-name"><b>${i + 1}단계${i === lv ? '<span class="ca-next">추천</span>' : ''}</b><span class="small muted">한 문제에 약 ${Math.round(avg * m)}초 · ${N}문제 약 ${secT(Math.round(avg * m * N / 5) * 5000)}</span></span>${i < lv ? '<span class="small ca-best">달성 ✓</span>' : ''}<span class="ser-ar">›</span></button>`).join('')}</div>
    <p class="muted small ser-note">${NEED}개 이상 맞히고 목표 시간 안에 풀면 달성이에요. 처음이면 1단계부터 해 봐요.${r?.best ? ` 최고 기록은 ${secT(r.best)}예요.` : ''}</p>`;
  window.scrollTo(0, 0);
}
const used = () => run.acc + (run.t0 != null ? performance.now() - run.t0 : 0);
function start(id, step) {
  run = { id, step, qs: makeRound(id, N), i: 0, picks: [], acc: 0, t0: null, lock: false };
  head(packOf(id).name, '‹ 그만하기', '');
  box.innerHTML = `<div class="ca-play"><div id="ca-now"></div><div class="card ca-pad"><div class="ca-ptop"><span class="small muted">풀이 칸</span><button type="button" data-cp="undo" aria-label="되돌리기">↶</button><button type="button" data-cp="eraser" aria-pressed="false">지우개</button><button type="button" data-cp="clear">모두 지우기</button></div><div class="pad-wrap"><canvas class="pad-canvas"></canvas></div></div></div>`;
  pad = new Pad(box.querySelector('.pad-wrap'), box.querySelector('.pad-canvas'), () => {});
  ask();
}
const eraser = (v) => { pad.setTool(v ? 'eraser' : 'pen'); box.querySelector('[data-cp="eraser"]').setAttribute('aria-pressed', String(v)); };
// 풀이 칸은 화면 아래 끝까지. 220이 안 되는 작은 폰은 문제 카드를 화면 맨 위로 올려 자리를 만듦
function fitPad() {
  const w = box?.querySelector('.ca-pad .pad-wrap'); if (!w) return;
  const top = w.getBoundingClientRect().top + scrollY, card = box.querySelector('.ca-play').getBoundingClientRect().top + scrollY - 8;
  const room = Math.floor(innerHeight - top - 14), up = room < 220;
  w.style.height = `${Math.max(200, up ? room + Math.floor(card) : room)}px`;
  window.scrollTo(0, up ? card : 0);
}
window.addEventListener('resize', () => { if (run) fitPad(); });
function ask() {
  const q = run.qs[run.i], one = q.opts.some((o) => o.replace(/[{}^]/g, '').length > 10), len = q.expr.replace(/[{}^_]/g, '').length;
  box.querySelector('#ca-now').innerHTML = `<div class="card ca-card">
    <div class="ca-top"><span class="ca-dots" aria-hidden="true">${run.qs.map((_, k) => `<i class="${k < run.i ? (run.picks[k] === run.qs[k].a ? 'ok' : 'no') : k === run.i ? 'now' : ''}"></i>`).join('')}</span><span class="small muted">목표 ${secT(goal(run.qs, run.step))} · ${run.i + 1} / ${N}</span></div>
    <div class="ca-q paper-text">${q.given ? `<div class="ca-given">${mt(q.given)}</div>` : ''}${q.expr ? `<div class="ca-expr${len > 34 ? ' long xl' : len > 18 ? ' long' : ''}">${mt(q.expr)}</div>` : ''}<div class="ca-ask">${mt(q.ask)}</div></div>
    <div class="ca-opts${one ? ' one' : q.opts.every((o) => o.replace(/[−{}^]/g, '').length <= 4) ? ' four' : ''}">${q.opts.map((o, k) => `<button type="button" class="ca-opt paper-text" data-ca="${k}">${mt(o)}</button>`).join('')}</div></div>`;
  eraser(false); fitPad(); pad.load('');
  run.lock = false;
  run.t0 = document.hidden ? null : performance.now();
}
function choose(k) {
  if (run.lock) return;
  const mine = run, q = run.qs[run.i], ok = k === q.a;
  run.acc = used(); run.t0 = null; run.lock = true;   // 정답을 보여 주는 동안은 시간을 안 셈
  run.picks.push(k);
  box.querySelectorAll('.ca-opt').forEach((b, j) => { b.disabled = true; if (j === q.a) b.classList.add('ok'); else if (j === k) b.classList.add('no'); });
  setTimeout(() => { if (run !== mine || !on) return; run.i++; if (run.i < N) ask(); else finish(); }, ok ? 220 : 900);
}
function finish() {
  const { id, step, qs, picks, acc } = run, good = picks.filter((k, i) => k === qs[i].a).length, pass = good >= NEED;
  const rec = load(), old = rec[id]?.best || null, best = pass && (!old || acc < old);
  const was = rec[id]?.lv || 0, met = pass ? STEP.filter((_, i) => acc <= goal(qs, i + 1)).length : 0;   // 더 빠른 단계 목표까지 들었으면 한꺼번에 달성
  if (pass) { rec[id] = { best: best ? acc : old, n: (rec[id]?.n || 0) + 1, lv: Math.max(was, met) }; save(rec); }
  const g = goal(qs, step), next = met >= step && met < STEP.length ? met + 1 : 0, wrong = qs.map((q, i) => ({ q, k: picks[i] })).filter((x) => x.k !== x.q.a);
  head(packOf(id).name, '‹ 단계 고르기', '');
  box.innerHTML = `<div class="card ca-end"><div class="ca-sum"><div><span class="small muted">맞힌 개수</span><b>${good} / ${N}</b></div><div><span class="small muted">걸린 시간</span><b>${secT(acc)}</b></div><div><span class="small muted">최고 기록</span><b>${rec[id]?.best ? secT(rec[id].best) : '-'}</b></div></div>
    <p class="ca-msg">${!pass ? `${NEED}개 이상 맞히면 기록으로 남아요. 천천히 정확하게 한 번 더 해 봐요.` : best ? (old ? `최고 기록이에요! ${secT(old)} → ${secT(acc)}` : '첫 기록이 생겼어요!') : '기록으로 인정됐어요.'} <span class="${met >= step ? 'ca-best' : 'muted'} small">${met >= step ? `${met}단계 목표 달성 ✓ ` : ''}${met > step ? `(목표 ${secT(goal(qs, met))})` : `(${step}단계 목표 ${secT(g)})`}</span></p>
    <div class="note-btns"><button type="button" class="soft" data-calc="list">다른 계산</button><button type="button" class="primary" data-calc="g:${next || step}">${next ? `${next}단계 도전` : '한 판 더'}</button></div></div>
    ${wrong.length ? `<div class="card"><h2 class="ca-h">틀린 문제 ${wrong.length}개</h2>${wrong.map(({ q, k }) => `<div class="ca-wr paper-text"><div>${[q.given, q.expr].filter(Boolean).map(mt).join('<br>')} <span class="muted small">${mt(q.ask)}</span></div>
      <div class="small">내 답 <span class="ca-no">${mt(q.opts[k])}</span></div><div class="small">정답 <b>${mt(q.opts[q.a])}</b></div><div class="ca-how small">${mt(q.how)}</div></div>`).join('')}</div>` : ''}`;
  window.scrollTo(0, 0);
}
// 화면을 내리면 시간을 멈춤
document.addEventListener('visibilitychange', () => {
  if (!run || run.lock || run.i >= N) return;
  if (document.hidden) { run.acc = used(); run.t0 = null; } else if (run.t0 == null) run.t0 = performance.now();
});
// 처리했으면 true
export function calcClick(t) {
  if (!on) return false;
  const o = t.closest('[data-ca]'); if (o && run) { choose(Number(o.dataset.ca)); return true; }
  const p = t.closest('[data-cp]'); if (p && run) { const k = p.dataset.cp; if (k === 'eraser') eraser(pad.tool !== 'eraser'); else pad[k](); return true; }
  const c = t.closest('[data-calc]'); if (!c) return false;
  if (c.dataset.calc.startsWith('u:')) { unit = UNITS.find((u) => u.id === c.dataset.calc.slice(2)); list(); }
  else if (c.dataset.calc === 'list') { run = null; kind = null; list(); }
  else if (c.dataset.calc.startsWith('g:')) start(kind, Number(c.dataset.calc.slice(2)));
  else if (packOf(c.dataset.calc)) { kind = c.dataset.calc; steps(); }
  return true;
}
