// 이음 교사 화면 이동 (넓은 화면은 왼쪽 메뉴). 아래 탭: 담임 = 일정 · 알림 · 담임 · 더보기, 부장 · 관리자는 '부장'까지, 교사 = 일정 · 진학 · 더보기.
// 신청 · 설정과 담임 · 부장 · 관리자의 진학은 '더보기' 안. 뒤로 버튼은 js/back.js
import { setupBack } from '../../js/back.js?v=6';
import { unsaved } from './sheet.js?v=27';

const $ = (id) => document.getElementById(id);
const PAGES = { events: '일정', notice: '알림', class: '담임', boss: '부장', admission: '진학', more: '더보기', mytt: '내 시간표', proxy: '대리 지정', club: '동아리', signup: '신청 · 제출', settings: '설정' };
const UNDER_MORE = ['signup', 'settings', 'mytt', 'proxy', 'club'];
const wide = matchMedia('(min-width: 1100px)');
let cur = 'events', from = '', toastTimer = 0;   // from: 다른 탭의 바로 가기로 연 화면이면 그 탭 (뒤로 = 거기로)
let admUnder = false;   // 진학이 '더보기' 안에 있는 사람 (담임 · 부장 · 관리자)
const isUnder = (page) => UNDER_MORE.includes(page) || (admUnder && page === 'admission');

// 누르면 가운데 내용이 옆으로 이어서 넘어감: 옛 화면이 밀려 나가고 새 화면이 붙어 들어옴 (View Transition, 모양은 app.css).
// 오른쪽 탭으로 가면 왼쪽으로, 더보기 안의 화면은 더보기보다 오른쪽으로 침. 안 되는 브라우저 · '움직임 줄이기'는 바로 바뀜
const still = matchMedia('(prefers-reduced-motion: reduce)');
const side = matchMedia('(min-width: 1000px)');   // 왼쪽 메뉴가 있는 넓은 화면은 바로 바뀜
let sliding = null, want = "";   // want: 마지막으로 누른 화면 (넘어가는 중에 또 눌러도 그쪽으로)
const place = (tab, page) => [...document.querySelectorAll('#tabs button')].findIndex((b) => b.dataset.page === tab) + (isUnder(page) ? 0.5 : 0);
function slideTo(page) {
  want = page;
  const tab = isUnder(page) ? 'more' : page;
  const now = document.querySelector('#tabs [aria-current="true"]')?.dataset.page;
  const dir = Math.sign(place(tab, page) - place(now, cur));
  if (page === cur || !dir || !canSlide()) return go(page);
  slide(dir, () => go(want));
}
const canSlide = () => !!document.startViewTransition && !still.matches && !side.matches;
function slide(dir, change, sub = false) {
  const root = document.documentElement;
  root.dataset.slide = dir > 0 ? 'next' : 'prev';
  root.toggleAttribute('data-sub-slide', sub);
  const vt = sliding = document.startViewTransition(change);
  vt.ready.catch(() => {});   // 빠르게 또 누르면 건너뜀 (오류 아님)
  vt.finished.finally(() => { if (vt === sliding) { delete root.dataset.slide; root.removeAttribute('data-sub-slide'); } });
}

// 윗줄 탭(일정 · 알림 · 담임 안)도 아래 탭처럼 옆으로 넘어감. 누른 것을 잠깐 붙잡았다가 화면 넘김 안에서 다시 누름
let replay = false;
document.addEventListener('click', (e) => {
  const b = e.target.closest?.('#sc-seg button, #nt-seg button, #cls-seg button, #ev-tabs button');
  if (!b || replay || !e.isTrusted || !canSlide()) return;
  const list = [...b.parentElement.children];
  const now = list.findIndex((x) => x.matches('.on, [aria-pressed="true"]'));
  const dir = now < 0 ? 0 : Math.sign(list.indexOf(b) - now);
  if (!dir) return;
  e.stopPropagation();
  slide(dir, () => { replay = true; try { b.click(); } finally { replay = false; } }, true);
}, true);

// 창(dialog)이 열려 있으면 그 안에 띄워야 가려지지 않음
export function toast(msg) {
  const t = $('toast');
  ([...document.querySelectorAll('dialog[open]')].pop() || document.body).append(t);
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), 3500);
}
document.addEventListener('close', (e) => { if (e.target.contains($('toast'))) document.body.append($('toast')); }, true);

export const cameFrom = () => from;
// back: 다른 탭의 바로 가기로 열 때 온 탭
export function go(page, back = '') {
  if (page === 'admission' && !admUnder) back = '';   // 아래 탭에 있는 진학은 그 탭으로
  if (page !== cur && unsaved()) toast(`저장 안 한 줄이 ${unsaved()}개 있어요. 돌아가서 저장해 주세요.`);
  cur = page;
  from = back;
  const under = isUnder(page), tab = back || (under ? 'more' : page);
  document.querySelectorAll('#view-main > [data-page]:not(button)').forEach((el) => el.classList.toggle('hidden', el.dataset.page !== page));
  document.querySelectorAll('#tabs button').forEach((b) => b.setAttribute('aria-current', String(b.dataset.page === tab)));
  $('top-back').classList.toggle('hidden', !under && !back);
  $('top-back').setAttribute('aria-label', back ? `${PAGES[back]} 화면으로 돌아가기` : '더보기로 돌아가기');
  $('top-title').textContent = PAGES[page];
  openForms();
  window.dispatchEvent(new CustomEvent('eum-page', { detail: page }));
  window.scrollTo(0, 0);
}
// 알림 · 담임 탭은 담임(자기 반) · 부장 · 관리자만, 부장 탭은 부장 · 관리자만. 그 밖의 교사는 그 자리에 진학
export function setTabs(canClass, head) {
  const show = (page, on) => document.querySelector(`#tabs [data-page="${page}"]`).classList.toggle('hidden', !on);
  show('boss', head);
  show('notice', canClass);
  show('class', canClass);
  show('admission', !canClass);
  document.querySelector('.more-list [data-page="admission"]').classList.toggle('hidden', !canClass);
  const moved = admUnder !== canClass;
  admUnder = canClass;
  if ((!head && cur === 'boss') || (!canClass && (cur === 'notice' || cur === 'class'))) go('events');
  else if (moved && cur === 'admission') go('admission');
}
// 빨간 숫자: boss = 교사 승인 대기(부장 탭)
export function setPending(page, n) {
  document.querySelectorAll(`[data-dot="${page}"]`).forEach((el) => { el.textContent = n; el.classList.toggle('hidden', !n); });
}

// ── 넓은 화면(PC) ──
// 신청 · 제출: 만들기 칸을 열어 둠
function openForms() {
  if (cur === 'signup' && wide.matches) for (const id of ['rc-box', 'fm-box']) $(id).open = true;
}
wide.addEventListener('change', openForms);

// ── 자판이 올라오면 아래 탭을 숨김 (글 쓰는 칸 위에 탭이 떠서 가리지 않게) ──
let tall = 0, width = 0;
const typing = () => {
  const a = document.activeElement;
  return !!a && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|file|date)$/.test(a.type)));
};
function keyboard() {
  const v = window.visualViewport, h = v ? v.height * v.scale : innerHeight;
  if (innerWidth !== width) { width = innerWidth; tall = 0; }   // 돌리면 다시 잼
  tall = Math.max(tall, h);
  document.body.classList.toggle('kb', typing() && tall - h > 120);
}
for (const [on, type] of [[window.visualViewport || window, 'resize'], [document, 'focusin'], [document, 'focusout']]) on.addEventListener(type, () => setTimeout(keyboard));
keyboard();

document.querySelectorAll('#view-main button[data-page], #top-back').forEach((b) => b.addEventListener('click', () => slideTo(b.id === 'top-back' && from ? from : b.dataset.page)));
// 뒤로 버튼: 열린 창(dialog 는 back.js 가 먼저 닫음) → 더보기 안의 화면은 더보기로 → 일정 [오늘] → 종료 안내
setupBack(() => {
  const big = document.querySelector('.preview-overlay');
  if (big) { big.remove(); return true; }
  if (!$('view-main').classList.contains('hidden')) {
    if (document.body.classList.contains('att-full')) { $('att-back').click(); return true; }   // 출석 화면: 왼쪽 위 화살표와 같게
    if (cur === 'events') {   // 달력 · 방과후에서는 [오늘]로, [오늘]에서는 종료 안내
      if (!$('view-main').matches('.cal-on, .evg-on')) return false;
      document.querySelector('#sc-seg [data-view="today"]').click();
      return true;
    }
    go(from || (isUnder(cur) ? 'more' : 'events'));
    return true;
  }
  if (!$('view-signup').classList.contains('hidden')) { document.querySelector('#view-signup [data-go=login]').click(); return true; }
  return false;
});
