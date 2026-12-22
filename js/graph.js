// 해설 · 힌트 속 작은 그래프. 글 한 줄로 적으면 앱이 그려 줌 (답이 공개 저장소에 그림으로 남지 않게)
//   @g x -3 4 ; y -1 7 ; x^2 ; x+2 ; 점 -1,1 2,4
// 식: 숫자 x + - * / ^ ( ) abs( ) sqrt( ). 곱하기는 * 를 꼭 씀. 앞에 ~ 를 붙이면 점선. '빈점'은 속이 빈 점
const FUNCS = { abs: Math.abs, sqrt: Math.sqrt };

// eval을 쓰지 않는 작은 식 읽기
function compile(src) {
  const t = src.replace(/\s+/g, '').match(/abs|sqrt|\d+(\.\d+)?|[x+\-*/^()]|./g) || [];
  let i = 0;
  const take = (c) => { if (t[i] !== c) throw new Error('식'); i++; };
  const sum = () => { let a = term(); while (t[i] === '+' || t[i] === '-') { const l = a, op = t[i++], r = term(); a = op === '+' ? (x) => l(x) + r(x) : (x) => l(x) - r(x); } return a; };
  const term = () => { let a = unary(); while (t[i] === '*' || t[i] === '/') { const l = a, op = t[i++], r = unary(); a = op === '*' ? (x) => l(x) * r(x) : (x) => l(x) / r(x); } return a; };
  const unary = () => { if (t[i] === '-') { i++; const a = unary(); return (x) => -a(x); } return power(); };
  const power = () => { const a = atom(); if (t[i] !== '^') return a; i++; const b = unary(); return (x) => a(x) ** b(x); };
  const atom = () => {
    const c = t[i++];
    if (c === 'x') return (x) => x;
    if (/^\d/.test(c || '')) { const n = Number(c); return () => n; }
    if (c === '(') { const a = sum(); take(')'); return a; }
    if (Object.hasOwn(FUNCS, c)) { take('('); const a = sum(); take(')'); return (x) => FUNCS[c](a(x)); }
    throw new Error('식');
  };
  const f = sum();
  if (i !== t.length) throw new Error('식');
  return f;
}

const COLORS = ['#2f3440', '#d9614f', '#3f6fb5', '#4c8c62'];
const r1 = (v) => Math.round(v * 10) / 10;
const num = (v) => String(v).replace('-', '−');

// 못 읽는 줄이면 '' (해설 글은 그대로 보임)
export function graphSvg(spec) {
  try {
    let xr = [-4, 4], yr = [-4, 4];
    const curves = [], pts = [];
    for (const part of spec.split(';').map((s) => s.trim()).filter(Boolean)) {
      const [head, ...rest] = part.split(/\s+/);
      if ((head === 'x' || head === 'y') && rest.length === 2 && rest.every((v) => Number.isFinite(Number(v)))) {
        if (head === 'x') xr = rest.map(Number); else yr = rest.map(Number);
      } else if (head === '점' || head === '빈점') {
        for (const p of rest) { const [a, b] = p.split(',').map(Number); if (Number.isFinite(a) && Number.isFinite(b)) pts.push([a, b, head === '빈점']); }
      } else curves.push({ f: compile(part.replace(/^~/, '')), dash: part.startsWith('~') });
    }
    const W = 320, H = 260, m = 14, [x0, x1] = xr, [y0, y1] = yr;
    if (!(x1 > x0 && y1 > y0) || !curves.length) return '';
    const X = (x) => r1(m + (x - x0) / (x1 - x0) * (W - 2 * m)), Y = (y) => r1(m + (y1 - y) / (y1 - y0) * (H - 2 * m));
    const ax = Math.min(Math.max(0, x0), x1), ay = Math.min(Math.max(0, y0), y1);
    const text = (x, y, s, a = 'start') => `<text x="${x}" y="${y}" text-anchor="${a}" font-size="14" fill="#2f3440" stroke="#fff" stroke-width="3" paint-order="stroke">${s}</text>`;
    let s = `<path d="M${X(x0)} ${Y(ay)}H${X(x1)}M${X(ax)} ${Y(y0)}V${Y(y1)}" stroke="#888" stroke-width="1.2" fill="none"/>`
      + text(X(x1), Y(ay) + 14, 'x', 'end') + text(X(ax) + 6, Y(y1) + 8, 'y') + text(X(ax) - 5, Y(ay) + 14, 'O', 'end');
    curves.forEach((c, k) => {
      let d = '', pen = false;
      for (let i = 0; i <= 480; i++) {
        const x = x0 + (x1 - x0) * i / 480, y = c.f(x);
        if (!Number.isFinite(y) || y < y0 || y > y1) { pen = false; continue; }
        d += (pen ? 'L' : 'M') + X(x) + ' ' + Y(y); pen = true;
      }
      const h = c.f(x0);   // 가로선이면 높이를 적음
      if (h >= y0 && h <= y1 && [.31, .57, 1].every((r) => c.f(x0 + (x1 - x0) * r) === h)) s += text(X(x0) + 2, Y(h) - 4, `y = ${num(h)}`);
      s += `<path d="${d}" fill="none" stroke="${COLORS[k % COLORS.length]}" stroke-width="2.2"${c.dash ? ' stroke-dasharray="7 5"' : ''}/>`;
    });
    for (const [a, b, hollow] of pts) {
      s += `<circle cx="${X(a)}" cy="${Y(b)}" r="4" fill="${hollow ? '#fff' : '#2f3440'}" stroke="#2f3440" stroke-width="1.6"/>`;
      const right = X(a) < W - 70;
      s += text(X(a) + (right ? 7 : -7), Y(b) + (Y(b) > H - 40 ? -8 : 16), `(${num(a)}, ${num(b)})`, right ? 'start' : 'end');
    }
    return `<svg class="exp-graph" viewBox="0 0 ${W} ${H}" role="img" aria-label="그래프"><rect width="${W}" height="${H}" rx="8" fill="#fff"/>${s}</svg>`;
  } catch { return ''; }
}
