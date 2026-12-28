// 이음 교사 화면 이동: 처음 화면 + 카드 → 기능 화면, 위에 [‹ 처음 화면] (넓은 화면은 왼쪽 메뉴). 뒤로 버튼은 js/back.js
import { setupBack } from '../../js/back.js?v=5';
import { unsaved } from './sheet.js?v=5';

const $ = (id) => document.getElementById(id);
const PAGES = { home: '', board: '전자칠판 공지', events: '일정', admission: '입시 안내', signup: '신청 · 제출', settings: '설정' };
const wide = matchMedia('(min-width: 1100px)');
const toastBox = () => $('toast');
let cur = 'home';

export function go(page) {
  if (page !== cur && unsaved()) {
    const t = toastBox();
    t.textContent = `저장 안 한 줄이 ${unsaved()}개 있어요. 돌아가서 저장해 주세요.`;
    t.classList.remove('hidden');
    setTimeout(() => t.classList.add('hidden'), 3500);
  }
  cur = page;
  document.querySelectorAll('#view-main > [data-page]:not(button)').forEach((el) => el.classList.toggle('hidden', el.dataset.page !== page));
  document.querySelectorAll('#tabs button').forEach((b) => b.setAttribute('aria-current', String(b.dataset.page === page)));
  $('nav-head').classList.toggle('hidden', page === 'home');
  $('nav-title').textContent = PAGES[page];
  openForms();
  window.scrollTo(0, 0);
}
// 처음 화면 '설정' 카드: 권한에 맞는 설명, 승인 대기 수
export function setSettingsCard(me) {
  const head = me.role === '관리자' || me.role === '부장';
  $('hm-settings-sub').textContent = head ? '학년 · 반 · 명단 · 교사 승인' : me.role === '담임' && me.ban ? '학생 명단 · 암호 바꾸기' : '내 계정 · 암호 바꾸기';
  if (!head) setPending(0);
}
export function setPending(n) {
  $('hm-pending').textContent = n;
  $('hm-pending').classList.toggle('hidden', !n);
}

// ── 넓은 화면(PC) ──
// 신청 · 제출: 만들기 칸을 열어 둠
function openForms() {
  if (cur === 'signup' && wide.matches) for (const id of ['rc-box', 'fm-box']) $(id).open = true;
}
wide.addEventListener('change', openForms);

document.querySelectorAll('#view-main button[data-page]').forEach((b) => b.addEventListener('click', () => go(b.dataset.page)));
$('brand-home').addEventListener('click', () => go('home'));
setupBack(() => {
  const big = document.querySelector('.preview-overlay');
  if (big) { big.remove(); return true; }
  if (!$('view-main').classList.contains('hidden')) {
    if (cur === 'home') return false;
    go('home');
    return true;
  }
  if (!$('view-signup').classList.contains('hidden')) { document.querySelector('#view-signup [data-go=login]').click(); return true; }
  return false;
});
