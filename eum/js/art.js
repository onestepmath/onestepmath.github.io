// 화면 머리의 갈색 선 그림 (직접 그린 것, svg[data-art] 에 채움)
const L = 'fill="none" stroke="#7a5c3c" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"';
const F = 'fill="none" stroke="rgba(122,92,60,.45)" stroke-width="2" stroke-linecap="round"';
const ART = {
  home: `<path d="M8 108H162" ${L}/><path d="M50 108a35 35 0 0 1 70 0" ${L}/><path d="M85 58V42M51 72l-11-12M119 72l11-12M32 96l-16-5M138 96l16-5" ${L}/><path d="M30 120h110" ${F}/>`,
  board: `<rect x="18" y="20" width="134" height="84" rx="8" ${L}/><path d="M36 44h62M36 62h92M36 80h44" ${F}/><path d="M60 104l-10 20M110 104l10 20" ${L}/>`,
  schedule: `<rect x="30" y="24" width="110" height="96" rx="12" ${L}/><path d="M30 52h110M58 12v22M112 12v22" ${L}/><path d="M50 72h14M78 72h14M106 72h14M50 96h14M78 96h14" ${F}/><circle cx="113" cy="96" r="9" ${L}/>`,
  admission: `<path d="M12 50l73-30 73 30-73 30z" ${L}/><path d="M46 66v30c20 18 58 18 78 0V66" ${L}/><path d="M146 56v40" ${L}/><path d="M30 122h110" ${F}/>`,
  signup: `<rect x="40" y="22" width="90" height="102" rx="12" ${L}/><rect x="64" y="12" width="42" height="20" rx="7" ${L}/><path d="M56 68l11 11 21-23" ${L}/><path d="M56 100h58M96 72h18" ${F}/>`,
  settings: `<path d="M24 36h122M24 70h122M24 104h122" ${F}/><circle cx="58" cy="36" r="13" ${L}/><circle cx="112" cy="70" r="13" ${L}/><circle cx="76" cy="104" r="13" ${L}/>`,
};
export function paintArt(svg, name) {
  svg.setAttribute('viewBox', '0 0 170 130');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = ART[name] || '';
}
document.querySelectorAll('svg[data-art]').forEach((s) => paintArt(s, s.dataset.art));
