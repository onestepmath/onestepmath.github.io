// 이음 교사 화면 이동: 아래 탭 4개 (넓은 화면은 왼쪽 메뉴). 신청 · 설정은 '더보기' 안. 뒤로 버튼은 js/back.js
import { setupBack } from '../../js/back.js?v=5';
import { unsaved } from './sheet.js?v=16';

const $ = (id) => document.getElementById(id);
const PAGES = { events: '일정', class: '담임', admission: '진학', more: '더보기', mytt: '내 시간표', signup: '신청 · 제출', settings: '설정' };
const UNDER_MORE = ['signup', 'settings', 'mytt'];
const wide = matchMedia('(min-width: 1100px)');
let cur = 'events', toastTimer = 0;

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

export function go(page) {
  if (page !== cur && unsaved()) toast(`저장 안 한 줄이 ${unsaved()}개 있어요. 돌아가서 저장해 주세요.`);
  cur = page;
  const under = UNDER_MORE.includes(page), tab = under ? 'more' : page;
  document.querySelectorAll('#view-main > [data-page]:not(button)').forEach((el) => el.classList.toggle('hidden', el.dataset.page !== page));
  document.querySelectorAll('#tabs button').forEach((b) => b.setAttribute('aria-current', String(b.dataset.page === tab)));
  $('top-back').classList.toggle('hidden', !under);
  $('top-title').textContent = PAGES[page];
  openForms();
  window.dispatchEvent(new CustomEvent('eum-page', { detail: page }));
  window.scrollTo(0, 0);
}
// 담임 탭은 담임(자기 반) · 부장 · 관리자만
export function setTabs(canClass) {
  document.querySelector('#tabs [data-page="class"]').classList.toggle('hidden', !canClass);
  if (!canClass && cur === 'class') go('events');
}
// 빨간 숫자: settings = 교사 승인 대기(더보기 탭 · 그 안의 설정)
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

document.querySelectorAll('#view-main button[data-page], #top-back').forEach((b) => b.addEventListener('click', () => go(b.dataset.page)));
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
    go(UNDER_MORE.includes(cur) ? 'more' : 'events');
    return true;
  }
  if (!$('view-signup').classList.contains('hidden')) { document.querySelector('#view-signup [data-go=login]').click(); return true; }
  return false;
});
