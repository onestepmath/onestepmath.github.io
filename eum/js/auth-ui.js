// 이음 로그인 화면 공통: 비밀번호 보기(눈), 앱 안 브라우저면 설치 안내
function setEye(b, on) {
  b.parentElement.querySelector('input').type = on ? 'text' : 'password';
  b.classList.toggle('on', on);
  b.setAttribute('aria-label', on ? '비밀번호 숨기기' : '비밀번호 보기');
}
document.querySelectorAll('.fl-eye').forEach((b) => b.addEventListener('click', () => setEye(b, !b.classList.contains('on'))));
// 로그인 · 가입이 끝나거나 칸을 비우면 다시 가림
document.querySelectorAll('.fl-form').forEach((f) => {
  const hide = () => f.querySelectorAll('.fl-eye').forEach((b) => setEye(b, false));
  f.addEventListener('reset', hide);
  f.addEventListener('eum-hide-pw', hide);
});

// 카카오톡 같은 앱 안 브라우저에서는 홈 화면 설치가 안 됩니다
const ua = navigator.userAgent;
const tip = document.getElementById('inapp-tip');
if (tip && /KAKAOTALK|NAVER\(|Instagram|FBAN|FBAV|Line\/|DaumApps|; wv\)/i.test(ua)) {
  if (/Android/i.test(ua)) {
    const a = document.createElement('a');
    a.textContent = '크롬으로 열기';
    a.href = `intent://${location.host}${location.pathname}${location.search}#Intent;scheme=https;package=com.android.chrome;end`;
    tip.append('홈 화면에 설치하려면 ', a);
  } else tip.textContent = '홈 화면에 설치하려면 메뉴에서 Safari로 열어 주세요.';
  tip.classList.remove('hidden');
}
