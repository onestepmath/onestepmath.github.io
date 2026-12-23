// 뱃지 (2026-12 사용자): 얻은 것만 보이고, 못 얻은 것은 이름 · 조건 없이 '?'로 숨김 (궁금증)
// 1단계 동그라미 · 2단계 방패 · 3단계 별. DB 없이 이미 불러온 기록으로 계산하고, 한 번 얻은 단계는 이 기기에 남김
const ICON = {
  steps: '<path d="M5 12.5C5 10 6.4 9 7.8 9C9.3 9 10.4 10.3 10.2 12.5C10 14.3 9.1 15.5 7.7 15.5C6.2 15.5 5 14.3 5 12.5ZM19 6.5C19 4 17.6 3 16.2 3C14.7 3 13.6 4.3 13.8 6.5C14 8.3 14.9 9.5 16.3 9.5C17.8 9.5 19 8.3 19 6.5Z"/><circle cx="7.7" cy="19.2" r="1.8"/><circle cx="16.3" cy="13.2" r="1.8"/>',
  days: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M8 3v3.5M16 3v3.5M3.5 10h17M8.5 15.2l2.5 2.3 4.8-4.5"/>',
  perfect: '<path d="M9.5 12.5l.8-4.5a2.5 2.5 0 1 1 3.4 0l.8 4.5M5 20.5h14"/><rect x="4.5" y="12.5" width="15" height="4.5" rx="1.5"/>',
  wrong: '<path d="M19.7 14.1A8 8 0 1 1 17.66 6.34M17.66 3.5v2.84h-2.84M8.8 12.2l2.3 2.3 4.4-4.5"/>',
  stair: '<path d="M4 20h5.5v-5h5v-5H20M16 10V3.5l4.5 2-4.5 2"/>',
  picked: '<path d="M12 3.5l2.6 5.3 5.9.9-4.2 4.1 1 5.8L12 16.9l-5.3 2.7 1-5.8-4.2-4.1 5.9-.9Z"/>',
  faster: '<circle cx="14" cy="13.5" r="6.5"/><path d="M11.5 4.5h5M14 4.5V7M14 13.5l2.8-2.8M2.5 11h3M3.5 15.5h2"/>',
};
export const BADGES = [
  { key: 'steps', name: '발자국', levels: [100, 500, 1500], text: (n) => `걸음 ${n}개를 걸었어요` },
  { key: 'days', name: '꾸준걸음', levels: [7, 30, 100], text: (n) => `${n}일 동안 걸었어요` },
  { key: 'perfect', name: '만점도장', levels: [1, 5, 15], text: (n) => `문제지 ${n}개에서 만점` },
  { key: 'wrong', name: '오답극복', levels: [5, 30, 100], text: (n) => `틀린 문제 ${n}개를 해결했어요` },
  { key: 'stair', name: '계단오름', levels: [1, 6, 18], text: (n) => `문제집 STEP ${n}개를 넘었어요` },
  { key: 'faster', name: '어제보다', levels: [1, 3, 8], text: (n) => `풀이가 빨라진 유형 ${n}개` },
  { key: 'picked', name: '빛난풀이', levels: [1, 3, 6], text: (n) => `좋은 풀이에 ${n}번 뽑혔어요` },
];
const TONE = [['#F2C29B', '#C07342', '#783E1E', '#4D2410'], ['#F3F6FA', '#AEB8C6', '#5F6B7A', '#333D4B'], ['#FBE7A1', '#D9A234', '#8C5B12', '#5A3608']];
// 바깥 모양: 동그라미 · 방패 · 별(12각)
const star = (R, r) => Array.from({ length: 24 }, (_, i) => { const a = (Math.PI * i) / 12 - Math.PI / 2, d = i % 2 ? r : R; return `${i ? 'L' : 'M'}${(24 + d * Math.cos(a)).toFixed(2)} ${(24 + d * Math.sin(a)).toFixed(2)}`; }).join('') + 'Z';
const SHAPE = [
  'M24 3a21 21 0 1 1 0 42a21 21 0 1 1 0-42Z',
  'M24 3L43 9.5V23C43 34.5 35 41.5 24 45.5C13 41.5 5 34.5 5 23V9.5Z',
  star(22.5, 19),
];
let uid = 0;
export function badgeSvg(key, level, size) {
  const [L, M, D, I] = TONE[level - 1], id = `bg${uid++}`, small = size < 40, d = SHAPE[level - 1];
  return `<svg class="bdg-svg" viewBox="0 0 48 48" width="${size}" height="${size}" aria-hidden="true">
    <defs><linearGradient id="${id}a" x1=".15" y1=".1" x2=".85" y2=".9"><stop offset="0" stop-color="${L}"/><stop offset=".4" stop-color="${M}"/><stop offset=".68" stop-color="${L}"/><stop offset="1" stop-color="${D}"/></linearGradient>
    <linearGradient id="${id}b" x1=".2" y1=".15" x2=".8" y2=".85"><stop offset="0" stop-color="${L}"/><stop offset="1" stop-color="${M}"/></linearGradient></defs>
    <path d="${d}" fill="url(#${id}a)" stroke="${D}" stroke-width="1" stroke-linejoin="round"/>
    <circle cx="24" cy="24" r="${small ? 15 : 13.5}" fill="url(#${id}b)" stroke="${D}" stroke-width=".9"/>
    ${small ? '' : `<circle cx="24" cy="24" r="16" fill="none" stroke="${L}" stroke-width="1.2" stroke-linecap="round" stroke-dasharray=".1 4.1"/>`}
    <g transform="translate(${small ? '13.2 13.2) scale(.9' : '15 15) scale(.75'})" fill="none" stroke="${I}" stroke-width="${small ? 2.3 : 1.9}" stroke-linecap="round" stroke-linejoin="round">${ICON[key]}</g>
  </svg>`;
}
// 지금 값 → 얻은 단계(0~3). 값이 줄어도(빨라진 유형 등) 한 번 얻은 단계는 유지
export function earnedBadges(values, storeKey) {
  let kept = {};
  try { kept = JSON.parse(localStorage.getItem(storeKey)) || {}; } catch { /* 무시 */ }
  const list = BADGES.map((b) => {
    const now = b.levels.filter((n) => (values[b.key] || 0) >= n).length;
    const level = Math.max(now, Math.min(3, Number(kept[b.key]) || 0));
    kept[b.key] = level;
    return { ...b, level };
  });
  try { localStorage.setItem(storeKey, JSON.stringify(kept)); } catch { /* 저장 못 하면 지금 값만 */ }
  return list;
}

let current = [];
function closeSheet() { document.getElementById('badge-sheet')?.remove(); }
function openSheet() {
  closeSheet();
  const got = current.filter((b) => b.level).sort((a, b) => b.level - a.level), rest = current.length - got.length;
  const cell = (b) => `<div class="bdg-cell">${badgeSvg(b.key, b.level, 68)}<b>${b.name}</b><span>${b.text(b.levels[b.level - 1])}</span></div>`;
  const hidden = '<div class="bdg-cell bdg-hidden"><i>?</i><b>???</b></div>';
  const box = document.createElement('div');
  box.id = 'badge-sheet';
  box.innerHTML = `<div class="bdg-panel" role="dialog" aria-modal="true" aria-label="내 뱃지">
    <div class="bdg-head"><strong>내 뱃지 <em>${got.length}</em></strong><button type="button" class="bdg-x" data-bdg-close>닫기</button></div>
    <div class="bdg-grid">${got.map(cell).join('')}${hidden.repeat(rest)}</div>
    <p class="bdg-tip">${rest ? `숨어 있는 뱃지가 ${rest}개 있어요. 어떻게 얻는지는 비밀!` : '숨은 뱃지를 모두 찾았어요. 모양이 더 바뀔지도 몰라요.'}</p>
  </div>`;
  box.addEventListener('click', (ev) => { if (ev.target === box || ev.target.closest('[data-bdg-close]')) closeSheet(); });
  document.body.appendChild(box);
}
document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') closeSheet(); });

// 윗줄 '수학 한 걸음' 옆: 등급 높은 것부터 3개. 하나도 없으면 '?' 하나
export function renderBadges(el, list) {
  if (!el) return;
  if (!list) { current = []; el.classList.add('hidden'); el.innerHTML = ''; closeSheet(); return; }
  current = list;
  const top = list.filter((b) => b.level).sort((a, b) => b.level - a.level).slice(0, 3);
  el.innerHTML = top.length ? top.map((b) => badgeSvg(b.key, b.level, 25)).join('') : '<i>?</i>';
  el.classList.remove('hidden');
  el.onclick = openSheet;
}
