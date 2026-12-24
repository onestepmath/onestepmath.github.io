// 이음 교사 화면 이동: 처음 화면 + 카드 → 기능 화면, 위에 [‹ 처음 화면] (넓은 화면은 왼쪽 메뉴). 뒤로 버튼은 js/back.js
import { setupBack } from '../../js/back.js?v=5';
import { isDemo } from './api.js?v=6';

const $ = (id) => document.getElementById(id);
const PAGES = { home: '', board: '전자칠판 공지', events: '일정', admission: '입시 안내', signup: '신청 · 제출', settings: '설정' };
const wide = matchMedia('(min-width: 1100px)');
let cur = 'home';

export function go(page) {
  cur = page;
  document.querySelectorAll('#view-main > [data-page]:not(button)').forEach((el) => el.classList.toggle('hidden', el.dataset.page !== page));
  document.querySelectorAll('#tabs button').forEach((b) => b.setAttribute('aria-current', String(b.dataset.page === page)));
  $('nav-head').classList.toggle('hidden', page === 'home');
  $('nav-title').textContent = PAGES[page];
  openForms();
  preview();
  window.scrollTo(0, 0);
}
// 처음 화면 '설정' 카드: 권한에 맞는 설명, 승인 대기 수
export function setSettingsCard(me) {
  const head = me.role === '관리자' || me.role === '부장';
  $('hm-settings-sub').textContent = head ? '학생 명단 · 교사 승인 · 암호' : me.role === '담임' && me.ban ? '학생 명단 · 암호 바꾸기' : '내 계정 · 암호 바꾸기';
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
// 전자칠판: 공지 입력 옆에 고른 반의 칠판 화면. 보이는 동안만 만들고, 목록이 바뀌면 다시 읽음
let myBan = 1, shownBan = 0, timer = 0;
function preview(reload) {
  const box = document.querySelector('#pc-preview .board-preview');
  if (cur !== 'board' || !wide.matches || !box.getClientRects().length) return;
  const ban = +$('nt-ban').value || myBan;
  let f = box.firstChild;
  if (!f) {
    f = document.createElement('iframe');
    f.setAttribute('scrolling', 'no');
    f.setAttribute('tabindex', '-1');
    box.appendChild(f);
    shownBan = 0;
  }
  if (reload || ban !== shownBan) {
    shownBan = ban;
    f.title = ban + '반 전자칠판 미리보기';
    f.src = new URL(`board/?ban=${ban}${isDemo ? '&demo' : ''}&preview=1`, location.href).href;
    $('pc-preview-ban').textContent = ban + '반';
  }
  f.style.transform = `scale(${box.clientWidth / 1920})`;
}
export function clearPreview() {
  document.querySelector('#pc-preview .board-preview').textContent = '';
}
new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(() => preview(true), 400); }).observe($('nt-list'), { childList: true });
$('nt-ban').addEventListener('change', () => preview());
$('bd-seg').addEventListener('click', () => setTimeout(preview, 0));
wide.addEventListener('change', () => { openForms(); preview(); });
// 일정: 달력이 넣기 칸 옆에 있으니, 날짜를 누르면 바로 넣기 칸에 (고치는 중이면 그대로)
$('ev-cal').addEventListener('click', (e) => {
  const d = e.target.closest('button[data-day]');
  if (d && wide.matches && $('ev-cancel').classList.contains('hidden')) $('ev-date').value = d.dataset.day;
});
export function setMyBan(ban) { myBan = ban || 1; }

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
