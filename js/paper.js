// 모의고사 시험지처럼 문제를 보여 주는 도구
// - 한글은 명조, 숫자·영문은 Times 계열, 문자(x, a, f …)는 기울임
// - (가)(나) 조건은 네모 상자, ㄱ.ㄴ.ㄷ.은 <보기> 상자
// - 맨 끝 출처 줄 "[… · 3점]"에서 배점을 뽑아 문장 끝에 [3점]
import { graphSvg } from './graph.js?v=8';
import { esc, imgHtml } from './grade.js';

// 문제 그림(표·그래프)은 글자 크기에 맞춰 같이 커지고 작아지게: 원래 폭 20px = 1em (표 칸 여백이 넓어 본문보다 조금 작게)
// (표 그림 속 글자가 17px로 그려져 있어 본문 글자와 크기가 같아짐. 화면보다 넓으면 max-width로 줄어듦)
document.addEventListener('load', (e) => {
  const t = e.target;
  if (t.tagName === 'IMG' && t.classList.contains('prob-img') && t.closest('.q') && t.naturalWidth) {
    t.style.width = (t.naturalWidth / 20).toFixed(2) + 'em';
  }
}, true);

// 위·아래 첨자 숫자와 문자(2ᵃ, xₖ …) → 시험지 글씨로 (목록에 없는 첨자 글자는 폰 기본 글꼴로 보여 모양이 달라짐)
const SUP = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁺': '+', '⁻': '−', 'ⁿ': 'n', 'ᵃ': 'a', 'ᵇ': 'b', 'ᶜ': 'c', 'ᵈ': 'd', 'ᵉ': 'e', 'ᶠ': 'f', 'ᵍ': 'g', 'ʰ': 'h', 'ⁱ': 'i', 'ʲ': 'j', 'ᵏ': 'k', 'ˡ': 'l', 'ᵐ': 'm', 'ᵒ': 'o', 'ᵖ': 'p', 'ʳ': 'r', 'ˢ': 's', 'ᵗ': 't', 'ᵘ': 'u', 'ᵛ': 'v', 'ʷ': 'w', 'ˣ': 'x', 'ʸ': 'y', 'ᶻ': 'z' };
const SUB = { '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9', 'ₙ': 'n', 'ᵣ': 'r', 'ₖ': 'k', 'ₐ': 'a', 'ₑ': 'e', 'ₒ': 'o', 'ₓ': 'x', 'ₕ': 'h', 'ₗ': 'l', 'ₘ': 'm', 'ₚ': 'p', 'ₛ': 's', 'ₜ': 't', 'ᵢ': 'i', 'ⱼ': 'j', 'ᵤ': 'u', 'ᵥ': 'v', '₊': '+', '₋': '−' };
const SUP_RE = /[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻ⁿᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐᵒᵖʳˢᵗᵘᵛʷˣʸᶻ]+/;
const SUB_RE = /[₀₁₂₃₄₅₆₇₈₉ₙᵣₖₐₑₒₓₕₗₘₚₛₜᵢⱼᵤᵥ₊₋]+/;
const TOKEN = /((?:[A-Za-z][\u0304\u0302]?)+|[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻ⁿᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐᵒᵖʳˢᵗᵘᵛʷˣʸᶻ]+|[₀₁₂₃₄₅₆₇₈₉ₙᵣₖₐₑₒₓₕₗₘₚₛₜᵢⱼᵤᵥ₊₋]+)/;   // X̄ (윗줄) · p̂ (모자)도 글자와 함께
const conv = (s, map, italic) => [...s].map((c) => {
  const v = map[c];
  return /[a-z]/.test(v) && italic ? `<i>${v}</i>` : esc(v);
}).join('');

// 분수 a/b → 위아래 분수 (2026-12 사용자 요청: 1/3 대신 시험지 같은 분수)
// n(A)/n(S) · V(X)/n 처럼 글자 + 괄호(함수 꼴)도 한 덩어리
// 위·아래는 숫자 · 문자 · 첨자 · √ 덩어리 또는 괄호 하나 (괄호는 벗김: (n+1)/2 → n+1 위, 2 아래)
const ATOM = String.raw`(?:[A-Za-z]\([^()]*\)|\([^()]*\)!?|[√−-]?[0-9A-Za-zα-ωΔ.\u0304\u0302\u202f⁰¹²³⁴⁵⁶⁷⁸⁹ⁿₙᵣₖ₀₁₂₃₄₅₆₇₈₉ₘₚ₊₋\uE000-\uF8FF]+!?)`;   // 059: 5!/(2! × 2!) · n!/(n − r)! 도 분수로
const FRAC = new RegExp(`(${ATOM})/(${ATOM})`, 'g');
const unwrap = (t) => (/^\(.*\)$/.test(t) ? t.slice(1, -1) : t);
// 근호 (2026-12 사용자 요청: 루트 기호를 교과서처럼) √n · √100 → 윗줄 아래에 n
// √(…) → 괄호를 벗기고 윗줄 아래에. 안에 분수가 있으면 근호도 그만큼 길게 (근호 모양은 늘어나는 선 그림)
const RAD_SVG = '<svg viewBox="0 0 10 20" preserveAspectRatio="none" aria-hidden="true"><path d="M.6 12.2 2.8 10.6 5.6 19.4 9.9.5" fill="none" stroke="currentColor" stroke-width="1.1" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>';
const radHtml = (body, tall) => `<span class="rad${tall ? ' tall' : ''}"><span class="rs">${RAD_SVG}<span class="sr">√</span></span><span class="rb">${body}</span></span>`;
const RAD_ATOM = /(√[0-9A-Za-zσμπ.\u0304\u0302\u202f]+)/;
const radAtoms = (s, inner) => s.split(RAD_ATOM).map((t, k) => (k % 2 ? radHtml(inner(t.slice(1))) : inner(t))).join('');
// 겹친 괄호 · 중괄호 · 근호 합이 있는 분수 (1/{(k+1)(k+2)} · 1/(√(a) + √(b)) · 1/((2k−1)a)): 위 ATOM으로는 못 읽어 짝 괄호를 세어 찾음
// 먼저 만든 분수는 글자 하나(HELD)로 바꿔 두고 나머지 글을 평소처럼 처리한 뒤 되돌림
const HELD = /[\uE800-\uF7FF]/;
const WORD = /[0-9A-Za-zα-ωΔ]/;
const LAST_ATOM = new RegExp(`(?:${ATOM})$`);
const NEXT_ATOM = new RegExp(ATOM, 'y');
const PAIR = { ')': '(', '}': '{' };
function mate(s, i, step) {   // s[i] 괄호의 짝 자리 (없으면 -1)
  let depth = 0;
  for (let j = i; j >= 0 && j < s.length; j += step) {
    if (s[j] === '(' || s[j] === '{') depth += step; else if (s[j] === ')' || s[j] === '}') depth -= step;
    if (!depth) return (step > 0 ? PAIR[s[j]] === s[i] : PAIR[s[i]] === s[j]) ? j : -1;
  }
  return -1;
}
// '/' 앞(분자) · 뒤(분모) 덩어리. big = 위 ATOM으로는 못 읽는 것. 바깥 괄호 · 중괄호는 벗김 (근호 · 함수 꼴 · ! 은 그대로)
function before(s, slash) {
  const e = s[slash - 1] === '!' ? slash - 2 : slash - 1;
  if (!PAIR[s[e]]) { const m = LAST_ATOM.exec(s.slice(0, slash)); return m && { at: m.index, text: m[0], big: false }; }
  const a = mate(s, e, -1);
  if (a < 0 || /[\^_]/.test(s[a - 1] || '')) return null;   // 지수의 중괄호는 덩어리가 아님
  const at = s[a - 1] === '√' ? a - 1 : a - /[A-Za-z]*$/.exec(s.slice(0, a))[0].length;
  const whole = at === a && e === slash - 1;
  return { at, whole, text: whole ? s.slice(a + 1, e) : s.slice(at, slash), big: s[a] === '{' || s[a - 1] === '√' || /[(){}]/.test(s.slice(a + 1, e)) };
}
function after(s, from) {
  const open = from + /^(?:√|[A-Za-z]+)?/.exec(s.slice(from))[0].length;
  if (s[open] !== '(' && s[open] !== '{') { NEXT_ATOM.lastIndex = from; const m = NEXT_ATOM.exec(s); return m && { end: from + m[0].length, text: m[0], big: false }; }
  const b = mate(s, open, 1);
  if (b < 0) return null;
  const end = s[b + 1] === '!' ? b + 2 : b + 1;
  return { end, text: open === from && end === b + 1 ? s.slice(open + 1, b) : s.slice(from, end), big: s[open] === '{' || s[from] === '√' || /[(){}]/.test(s.slice(open + 1, b)) };
}
// β/(−3/4)처럼 새로 읽게 된 그리스 문자 분수 속의 괄호 분수는 안쪽도 위아래 분수로 (전부터 위아래였던 것)
const nested = (a, b) => /[α-ορτ-ωΔ]/.test(a.text) && b.text.includes('/');
function bigFrac(s) {
  for (let i = s.indexOf('/'); i >= 0; i = s.indexOf('/', i + 1)) {
    const n = before(s, i), d = n && after(s, i + 1);
    if (!d || !(n.big || d.big || nested(n, d) || nested(d, n)) || !WORD.test(n.text) || !WORD.test(d.text)) continue;
    const sign = !n.whole && /^[−-]./.test(n.text) ? 1 : 0;   // 부호는 분수선 앞 (괄호로 묶은 분자의 − 는 분자 안에 그대로)
    return { at: n.at + sign, end: d.end, num: n.text.slice(sign), den: d.text };
  }
  return null;
}
function fracWith(str, inner, held = 0) {
  const s = String(str ?? '');
  const big = bigFrac(s);
  if (big) {
    const mark = String.fromCharCode(0xE800 + held);
    const frac = `<span class="frac"><span class="fn">${fracWith(big.num, inner, held)}</span><span class="fd">${fracWith(big.den, inner, held)}</span></span>`;
    return fracWith(s.slice(0, big.at) + mark + s.slice(big.end), inner, held + 1).replace(mark, () => frac);
  }
  const i = s.indexOf('√(');
  const e = s.indexOf('^{');   // 분수 · 근호 지수: a^{2/3} · 2^{5√2} → 위첨자 (바깥에 있는 것부터)
  if (e >= 0 && (i < 0 || e < i)) {
    let depth = 0, j = e + 1;
    for (; j < s.length; j++) { if (s[j] === '{') depth++; else if (s[j] === '}' && --depth === 0) break; }
    if (j < s.length) return fracWith(s.slice(0, e), inner, held) + `<sup class="ex">${fracWith(s.slice(e + 2, j), inner, held)}</sup>` + fracWith(s.slice(j + 1), inner, held);
  }
  if (i >= 0) {   // √( … ) 짝 괄호 찾기
    let depth = 0, j = i + 1;
    for (; j < s.length; j++) { if (s[j] === '(') depth++; else if (s[j] === ')' && --depth === 0) break; }
    if (j < s.length) {
      const body = fracWith(s.slice(i + 2, j), inner, held);
      return fracWith(s.slice(0, i), inner, held) + radHtml(body, body.includes('class="frac"') || HELD.test(body)) + fracWith(s.slice(j + 1), inner, held);
    }
  }
  return fracOnly(s, (x) => radAtoms(x, inner));
}
function fracOnly(s, inner) {
  let out = '', at = 0;
  for (const m of s.matchAll(FRAC)) {
    if (!WORD.test(m[1]) || !WORD.test(m[2])) continue;   // 숫자나 문자가 있어야 분수
    const sign = /^[−-]./.test(m[1]) ? 1 : 0;   // −1/4 → 부호는 분수선 앞
    out += inner(s.slice(at, m.index + sign))
      + `<span class="frac"><span class="fn">${inner(unwrap(m[1].slice(sign)))}</span><span class="fd">${inner(unwrap(m[2]))}</span></span>`;
    at = m.index + m[0].length;
  }
  out += inner(s.slice(at));
  return at || HELD.test(out) ? stretchDelims(out) : out;
}
// 분수를 감싼 괄호 ( ) { } [ ] | | 는 분수 높이만큼 길게 (2026-12 사용자 요청: 괄호 안에 분수가 있으면 괄호가 위아래로 길어야)
// HTML 태그는 건너뛰고 글자만 짝을 맞춤. 짝 안에 분수가 있을 때만 바꿈 (짝이 안 맞으면 그대로)
const DL_OPEN = { '(': ')', '{': '}', '[': ']' };
function stretchDelims(html) {
  const ps = html.split(/(<[^>]*>)/).flatMap((t, k) => (k % 2 ? [t] : [...t]));
  const stack = [];
  for (let k = 0; k < ps.length; k++) {
    const c = ps[k];
    const top = stack[stack.length - 1];
    const close = (top && (top.c === '|' ? c === '|' : DL_OPEN[top.c] === c));
    if (close) {
      stack.pop();
      if (ps.slice(top.k + 1, k).some((t) => t.startsWith('<span class="frac"') || (t[0] !== '<' && HELD.test(t)))) {
        ps[top.k] = `<span class="dl dl-l">${top.c}</span>`;
        ps[k] = `<span class="dl dl-r">${c}</span>`;
      }
    } else if (DL_OPEN[c] || c === '|') stack.push({ c, k });
  }
  return ps.join('');
}
// 긴 괄호(.dl)는 inline-block이라 좁은 화면에서 '(' 와 수 사이에서 줄이 갈림 → 띄어쓰기 없이 붙은 덩어리를 한 줄에 묶음
// 짧은 괄호 안의 띄어쓰기에서도 안 끊음. 긴 식은 띄어쓰기에서 그대로 줄바꿈 (한 덩어리가 GLUE_MAX 글자를 넘으면 묶지 않음)
const GLUE_MAX = 16;
const seen = (h) => h.replace(/<[^>]*>/g, '').length;
function topUnits(html) {   // 맨 바깥의 글자 하나 또는 태그 덩어리 하나
  const units = [];
  let depth = 0;
  for (const t of html.match(/<[^>]*>|&[#\w]+;|[^<]/gu) || []) {
    if (depth) units[units.length - 1] += t; else units.push(t);
    if (t.length > 1 && t[0] === '<') {
      if (t[1] === '/') depth--; else if (!t.endsWith('/>') && !/^<(br|img)\b/.test(t)) depth++;
    }
  }
  return units;
}
// lim 만 줄 끝에 남지 않게: 바로 뒤 식(짧으면 괄호 끝까지)과 한 줄에 묶음
const LIM_MAX = 20;
function glueLims(html) {
  if (!html.includes('class="lm"')) return html;
  const u = topUnits(html);
  const wide = (x) => Math.max(...x.split('<span class="fd">').map(seen));   // 분수는 위 · 아래 중 긴 쪽
  let out = '';
  for (let i = 0; i < u.length; i++) {
    if (!u[i].startsWith('<span class="lm"') || u[i + 1] !== '\u00a0' || !u[i + 2]) { out += u[i]; continue; }
    let j = i + 2, w = wide(u[j]), open = u[j] === '(' ? 1 : 0;
    while (u[j + 1] && (open > 0 || !/^[\s가-힣]/.test(u[j + 1]))) {
      j++; w += wide(u[j]);
      if (u[j] === '(') open++; else if (u[j] === ')') open--;
    }
    if (w > LIM_MAX) { j = i + 2; w = wide(u[j]); }
    if (w > LIM_MAX + 4) { out += u[i]; continue; }
    out += `<span class="dnw">${u.slice(i, j + 1).join('')}</span>`;
    i = j;
  }
  return out;
}
function glueDelims(html) {
  if (!html.includes('class="dl ')) return html;
  const units = topUnits(html);
  const keep = new Set(), open = [];   // 짧은 괄호 안의 띄어쓰기 자리
  units.forEach((u, k) => {
    if (u.startsWith('<span class="dl dl-l">')) open.push(k);
    else if (u.startsWith('<span class="dl dl-r">') && open.length) {
      const a = open.pop();
      if (seen(units.slice(a, k + 1).join('')) <= GLUE_MAX) for (let i = a; i < k; i++) if (units[i] === ' ') keep.add(i);
    }
  });
  let out = '', word = '';
  const flush = () => { out += word.includes('class="dl ') && seen(word) <= GLUE_MAX ? `<span class="dnw">${word}</span>` : word; word = ''; };
  units.forEach((u, k) => { if ((u === '\u00a0' && (units[k - 1] || '').startsWith('<span class="lm"')) || (u === ' ' && !keep.has(k))) { flush(); out += u; } else word += u; });
  flush();
  return out;
}
// 로그의 밑처럼 아래 첨자 문자가 없는 것: log_{b} · log_{1/2} → 아래 첨자 (분수 처리 전에 한 글자로 빼 두었다가 되돌림)
// Σ_{k=1}^{10} 는 교과서처럼 Σ 아래에 시작, 위에 끝
const SIGMA = /Σ_\{([^{}]*)\}(?:\^\{([^{}]*)\})?/g;
// 극한 lim(x → a) 은 교과서처럼 lim 아래에 x → a (2027-01 사용자 요청). lim 뒤에서는 줄이 안 갈림
const LIM = /lim[ \u00a0\u202f]?\(([^()→]*→[^()→]*)\)(?:[ \u00a0\u202f]*(?=[^\s\u00a0\u202f,.)\]}=]))?/g;
const withSub = (str, run) => {
  const bag = [];
  const keep = (v) => String.fromCharCode(0xE000 + bag.push(v) - 1);
  const out = run(String(str ?? '')
    .replace(LIM, (m, x, at, all) => keep({ lim: x.trim().replace(/[ \u00a0\u202f]*→[ \u00a0\u202f]*/, '\u00a0→\u00a0') }) + (/[\s,.)\]}=]/.test(all[at + m.length] ?? ' ') ? '' : '\u00a0'))
    .replace(SIGMA, (_, lo, hi = '') => keep({ lo, hi }))
    .replace(/_\{([^{}]*)\}/g, (_, x) => keep(x)));
  if (!bag.length) return out;
  return out.replace(/[\uE000-\uF8FF]/g, (c) => {
    const v = bag[c.charCodeAt(0) - 0xE000] ?? '';
    if (typeof v === 'string') return `<sub class="ix">${run(v)}</sub>`;
    if (v.lim) return `<span class="lm"><span class="up">lim</span><span class="lm-lo">${run(v.lim)}</span></span>`;
    return `<span class="sig"><span class="sig-hi">${run(v.hi)}</span><span class="sig-s">Σ</span><span class="sig-lo">${run(v.lo)}</span></span>`;
  });
};
// 정적분 ∫_{0}^{1} · 경곗값 [F(x)]_{0}^{1} 은 아래끝 · 위끝을 위아래로 (2027-01 미적분Ⅱ)
const LIMITS = /(∫|\]|<span class="dl dl-r">\]<\/span>)<sub class="ix">((?:(?!<\/?su[bp]\b).)*)<\/sub><sup class="ex">((?:(?!<\/?su[bp]\b).|<sup>[^<]*<\/sup>)*)<\/sup>/g;
// ∫는 글꼴마다 모양 · 폭이 달라서 그림으로 (어느 기기에서나 같게)
const INT = '<svg class="ca-is" viewBox="0 0 11 28" role="img" aria-label="적분"><path d="M9.6 4.1C9.5 1.9 7.2 1.3 6.5 4.6C5.8 8.2 5.4 19.6 4.6 23.4C3.9 26.7 1.5 26.1 1.4 23.9" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round"/><path d="M6.15 8C5.9 12 5.5 17 4.95 20.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><circle cx="9.3" cy="4" r="1.15" fill="currentColor"/><circle cx="1.7" cy="24" r="1.15" fill="currentColor"/></svg>';
const intLimits = (h) => (h.includes('∫') ? h.replace(/ (?=<i>d[xytu]<\/i>)/g, '\u00a0') : h).replace(LIMITS, (_, c, lo, hi) => (c === '∫'
  ? `<span class="ca-int">${INT}<span class="ca-ie"><span>${hi}</span><span>${lo}</span></span></span>`
  : `${c}<span class="ca-int br"><span class="ca-ie"><span>${hi}</span><span>${lo}</span></span></span>`)).replace(/∫/g, `<span class="ca-int no">${INT}</span>`);
// 시험지 글씨(문자 기울임 · 첨자) + 분수
export const mathText = (str) => glueLims(glueDelims(intLimits(withSub(str, (s) => fracWith(s, plainMath)))));
// 분수만 (교사 화면 · 답 표시처럼 보통 글씨인 곳)
export const fracText = (str) => glueLims(glueDelims(withSub(str, (s) => fracWith(s, esc))));
// 해설 · 힌트: 한 줄씩. '@g …' 줄은 그래프 (js/graph.js)
export const expHtml = (t) => String(t).split('\n').map((l) => (/^\s*@g\s/.test(l) ? graphSvg(l.replace(/^\s*@g\s+/, '')) : (l.trim() ? `<p>${mathText(l)}</p>` : ''))).join('');

// 한 줄의 글을 수식처럼 꾸민 HTML로 (입력은 날 글자, 출력은 안전한 HTML)
function plainMath(str) {
  const parts = String(str ?? '').split(TOKEN);
  let out = '';
  for (let k = 0; k < parts.length; k++) {
    const t = parts[k];
    if (!t) continue;
    if (k % 2 === 0) { out += esc(t); continue; }
    if (SUP_RE.test(t) && SUP_RE.exec(t)[0] === t) { out += `<sup>${conv(t, SUP, true)}</sup>`; continue; }
    if (SUB_RE.test(t) && SUB_RE.exec(t)[0] === t) { out += `<sub>${conv(t, SUB, true)}</sub>`; continue; }
    // 영문자
    const prev = parts[k - 1] ?? '', next = parts[k + 1] ?? '';
    const afterSub = k >= 2 && prev === '' && SUB_RE.test(parts[k - 2] || '');
    const letters = t.replace(/[\u0304\u0302]/g, '');
    const upright = (letters.length > 1 && !/^d[xytu]$/.test(letters))   // log, sin, cm … (dx · dy · dt · du는 기울임)
      || (/^[CHP]$/.test(letters) && afterSub)                           // ₙCᵣ, ₙHᵣ, ₙPᵣ
      || (/^[PEV]$/.test(letters) && next.startsWith('('));              // P(A), E(X), V(X)
    // X̄ · x̄: 글꼴의 윗줄(U+0304)은 짧아서 글자 폭만큼 선을 따로 그림 (2026-12 사용자: X 위 바가 너무 짧음)
    const inner = esc(t).replace(/([A-Za-z])\u0304/g, (_, c) => `<span class="ovl${/[a-z]/.test(c) && !/[bdfhklt]/.test(c) ? ' lo' : ''}">${c}</span>`);
    out += upright ? `<span class="up">${inner}</span>` : `<i>${inner}</i>`;
  }
  return out;
}

const COND = /^\((가|나|다|라|마)\)\s*/;
const BOGI = /^(ㄱ|ㄴ|ㄷ|ㄹ)\.\s*/;
const SOURCE = /^\[(.+)\]$/;

// 문제 본문 → 시험지 모양 HTML
export function bodyHtml(body) {
  const lines = String(body ?? '').replace(/\r/g, '').split('\n');
  let source = '', points = '';
  while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
  const m = lines.length ? SOURCE.exec(lines[lines.length - 1].trim()) : null;
  if (m) {
    lines.pop();
    const pm = /\s*·?\s*(\d+)\s*점$/.exec(m[1]);
    if (pm) { points = pm[1]; source = m[1].slice(0, pm.index).trim(); } else source = m[1];
  }
  // 줄을 묶음으로: 일반 문장 / 조건 상자 / 보기 상자
  const blocks = [];
  for (const line of lines) {
    const kind = COND.test(line) ? 'cond' : BOGI.test(line) ? 'bogi' : 'p';
    const last = blocks[blocks.length - 1];
    if (kind !== 'p' && last && last.kind === kind) last.lines.push(line);
    else blocks.push({ kind, lines: [line] });
  }
  // 배점은 '?' 또는 '시오.'로 끝나는 마지막 문장 뒤에 (없으면 마지막 문장 뒤)
  if (points) {
    const ps = blocks.filter((b) => b.kind === 'p' && b.lines[0].trim());
    const target = [...ps].reverse().find((b) => /(\?|시오\.)\s*$/.test(b.lines[0])) || ps[ps.length - 1];
    if (target) target.points = points;
  }
  const html = blocks.map((b) => {
    if (b.kind === 'p') {
      if (!b.lines[0].trim()) return '<div class="q-gap"></div>';
      return `<p class="q-text">${mathText(b.lines[0])}${b.points ? ` <span class="q-pt">[${esc(b.points)}점]</span>` : ''}</p>`;
    }
    const re = b.kind === 'cond' ? COND : BOGI;
    const rows = b.lines.map((l) => {
      const mark = re.exec(l)[0].trim();
      return `<div class="box-row"><span class="box-mark">${esc(mark)}</span><span>${mathText(l.replace(re, ''))}</span></div>`;
    }).join('');
    return b.kind === 'bogi'
      ? `<div class="q-box bogi"><div class="bogi-title">&lt;보 기&gt;</div>${rows}</div>`
      : `<div class="q-box">${rows}</div>`;
  }).join('');
  return { html, source, points };
}

// 문제 하나 전체 (번호 · 본문 · 그림 · 보기/답 칸)
export function problemHtml(p, no, saved, extra = '') {
  const { html, source } = bodyHtml(p.body);
  let answer;
  if (p.kind === 'choice') {
    const cs = p.choices || [];
    // 보이는 폭: 한글 1칸, 숫자·영문·기호 반 칸. 수능처럼 되도록 한 줄에 5개 (한 칸 약 4글자까지)
    const vis = (c) => [...String(c).replace(SIGMA, 'Σ')].reduce((w, ch) => w + (/[\u1100-\u11ff\u3130-\u318f\uac00-\ud7a3]/.test(ch) ? 1 : 0.55), 0);
    const longest = Math.max(0, ...cs.map(vis));
    const cols = longest <= 4 ? 5 : longest <= 8 ? 3 : 1;   // 짧으면 한 줄에 5개, 길면 3개, 아주 길면 한 줄에 1개
    answer = `<div class="q-choices cols-${cols}">${cs.map((c, k) => `
      <button type="button" class="choice" aria-pressed="${String(saved) === String(k + 1)}" data-val="${k + 1}" aria-label="${k + 1}번 ${esc(c)}">
        <span class="mark">${k + 1}</span><span class="ctext">${mathText(c)}</span></button>`).join('')}</div>`;
  } else {
    answer = `<label class="q-answer"><span>답</span>
      <input type="text" class="short-input" inputmode="numeric" enterkeyhint="done" autocomplete="off" maxlength="50" aria-label="${no}번 답" value="${esc(saved ?? '')}"><button type="button" class="kb-swap" aria-label="글자 자판으로 바꾸기">가</button></label>`;
  }
  return `
    <div class="problem q" data-pid="${esc(p.id)}">
      ${extra}
      ${source ? `<div class="q-src">${esc(source)}</div>` : ''}
      <div class="q-main">
        <div class="q-no">${no}.</div>
        <div class="q-body">
          ${html}
          ${imgHtml(p.image_url)}
          ${answer}
        </div>
      </div>
    </div>`;
}
