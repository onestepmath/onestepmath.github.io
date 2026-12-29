// 해설 · 힌트 속 작은 그래프. 글 한 줄로 적으면 앱이 그려 줌 (답이 공개 저장소에 그림으로 남지 않게)
//   @g x -3 4 ; y -1 7 ; x^2 ; x+2 ; 점 -1,1 2,4
// 식: 숫자 x + - * / ^ ( ) abs( ) sqrt( ). 곱하기는 * 를 꼭 씀. 앞에 ~ 를 붙이면 점선. '빈점'은 속이 빈 점
//     축 이름은 범위 뒤에 (선택): 'x -1 3 t' = 가로축 t, 'y -1 9 xy' = 세로축 xy. 안 쓰면 x, y
//     log( ) log2( ) log3( )도 됨. '세로 3 -1' = 세로 점선 x = 3, x = -1 (점근선 · 대칭축)
// 점 뒤에 붙이는 선택 표시 (띄어쓰기 없이, 빈점도 같음)
//   2,4=A  이름만 · 2,4=A+  이름과 좌표 A(2, 4) · 2,4=  이름표 없음
//   2,4>α  점에서 x축까지 점선, x축에 점과 α · 2,4>  x축에 값(2) · 2,4=A>α  둘 다
import { esc } from './grade.js';

const FUNCS = { sin: Math.sin, cos: Math.cos, tan: Math.tan, abs: Math.abs, sqrt: Math.sqrt, log: Math.log10, log2: Math.log2, log3: (x) => Math.log(x) / Math.log(3) };

// eval을 쓰지 않는 작은 식 읽기
function compile(src) {
  const t = src.replace(/\s+/g, '').match(/sin|cos|tan|abs|sqrt|log[23](?=\()|log|\d+(\.\d+)?|[x+\-*/^()]|./g) || [];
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

// 이름표 속 분수 · 근호 (π/4, −√3/2): 위아래 분수 · 윗줄 있는 근호로. 음수 부호는 분수선 앞. 없으면 null
const MATH = /([0-9A-Za-zπθ]*√[0-9A-Za-zπθ]+|[0-9A-Za-zπθ.]+)\/([0-9A-Za-zπθ]*√[0-9A-Za-zπθ]+|[0-9A-Za-zπθ.]+)|√(\d+|[A-Za-zπθ])/g;
const cw = (t) => [...t].reduce((n, c) => n + (/[ㄱ-힣]/.test(c) ? 18 : /[A-Z]/.test(c) ? 13 : /[ ().,]/.test(c) ? 6 : 10), 0);
function mathLabel(t) {
  if (!t.match(MATH)) return null;
  const line = (d) => `<path d="${d}" fill="none" stroke="#fff" stroke-width="5"/><path d="${d}" fill="none" stroke="#2f3440" stroke-width="1.3"/>`;
  // 한 덩어리(글자 + 근호)의 폭과 그리기
  const word = (w) => {
    const i = w.indexOf('√');
    if (i < 0) return { w: cw(w), draw: (x, y, text) => text(r1(x), r1(y), w) };
    const a = w.slice(0, i), b = w.slice(i + 1);
    return { w: cw(a) + 11 + cw(b) + 2, rad: true, draw: (x, y, text) => {
      const s = x + cw(a);
      return (a ? text(r1(x), r1(y), a) : '') + text(r1(s + 11), r1(y), b)
        + line(`M${r1(s)} ${r1(y - 6)}l2.5 -1.5l3 8.5l4.5 -18H${r1(s + 12 + cw(b))}`);
    } };
  };
  const bits = [];
  let at = 0, up = 16, down = 3;
  for (const m of t.matchAll(MATH)) {
    if (m.index > at) bits.push(word(t.slice(at, m.index)));
    if (m[3]) { bits.push(word(m[0])); up = Math.max(up, 18); }
    else {
      const n = word(m[1]), d = word(m[2]), w = Math.max(n.w, d.w) + 4;
      up = Math.max(up, n.rad ? 28 : 24); down = Math.max(down, 13);
      bits.push({ w: w + 2, draw: (x, y, text) => n.draw(x + 1 + (w - n.w) / 2, y - (n.rad ? 11 : 9.5), text)
        + d.draw(x + 1 + (w - d.w) / 2, y + (d.rad ? 14 : 11), text) + line(`M${r1(x + 1)} ${r1(y - 5.5)}h${r1(w)}`) });
    }
    at = m.index + m[0].length;
  }
  if (at < t.length) bits.push(word(t.slice(at)));
  return { w: bits.reduce((n, b) => n + b.w, 0), up, down,
    draw: (x, y, text) => bits.map((b) => { const s = b.draw(x, y, text); x += b.w; return s; }).join('') };
}

// 못 읽는 줄이면 '' (해설 글은 그대로 보임)
export function graphSvg(spec) {
  try {
    let xr = [-4, 4], yr = [-4, 4], xn = 'x', yn = 'y';
    const curves = [], pts = [], verts = [];
    for (const part of spec.split(';').map((s) => s.trim()).filter(Boolean)) {
      const [head, ...rest] = part.split(/\s+/);
      if ((head === 'x' || head === 'y') && (rest.length === 2 || rest.length === 3) && rest.slice(0, 2).every((v) => Number.isFinite(Number(v)))) {
        const range = rest.slice(0, 2).map(Number);
        if (head === 'x') { xr = range; xn = rest[2] || xn; } else { yr = range; yn = rest[2] || yn; }
      } else if (head === '점' || head === '빈점') {
        for (const p of rest) {
          const [, xy, name, xm] = p.match(/^([^=>]*)(?:=([^>]*))?(?:>(.*))?$/);
          const [a, b] = xy.split(',').map(Number);
          if (Number.isFinite(a) && Number.isFinite(b)) pts.push([a, b, head === '빈점', name, xm]);
        }
      } else if (head === '세로') verts.push(...rest.map(Number).filter((v) => v >= xr[0] && v <= xr[1]));
      else curves.push({ f: compile(part.replace(/^~/, '')), dash: part.startsWith('~') });
    }
    const W = 320, H = 260, m = 14, [x0, x1] = xr, [y0, y1] = yr;
    if (!(x1 > x0 && y1 > y0) || !curves.length) return '';
    const X = (x) => r1(m + (x - x0) / (x1 - x0) * (W - 2 * m)), Y = (y) => r1(m + (y1 - y) / (y1 - y0) * (H - 2 * m));
    const ax = Math.min(Math.max(0, x0), x1), ay = Math.min(Math.max(0, y0), y1);
    const text = (x, y, s, a = 'start') => `<text x="${x}" y="${y}" text-anchor="${a}" font-size="19" fill="#2f3440" stroke="#fff" stroke-width="4" paint-order="stroke">${s}</text>`;
    let s = `<path d="M${X(x0)} ${Y(ay)}H${X(x1)}M${X(ax)} ${Y(y0)}V${Y(y1)}" stroke="#888" stroke-width="1.2" fill="none"/>`
      + text(X(x1), Y(ay) + 18, esc(xn), 'end') + text(X(ax) + 7, Y(y1) + 10, esc(yn)) + text(X(ax) - 5, Y(ay) + 18, 'O', 'end');
    // 글자는 곡선 · 다른 글자와 덜 겹치는 자리에
    const flat = (c) => { const h = c.f(x0); return h >= y0 && h <= y1 && [.31, .57, 1].every((r) => c.f(x0 + (x1 - x0) * r) === h); };
    const boxes = [], dots = [];
    for (const c of curves) {
      const line = flat(c);
      for (let i = 0; i <= 480; i++) { const y = c.f(x0 + (x1 - x0) * i / 480); if (Number.isFinite(y) && y >= y0 && y <= y1) dots.push([m + (W - 2 * m) * i / 480, Y(y), line ? .4 : 1]); }
    }
    for (let y = m; y <= H - m; y += 3) for (const v of [ax, ...verts]) dots.push([X(v), y, .5]);
    for (let x = m; x <= W - m; x += 3) dots.push([x, Y(ay), .5]);
    // x축으로 내리는 점선 (이름표 자리를 잡기 전에 선 · 점 자리를 알려 둠)
    const marks = pts.filter((p) => p[4] !== undefined);
    for (const [a, b] of marks) {
      s += `<path d="M${X(a)} ${Y(b)}V${Y(ay)}" stroke="#666" stroke-width="1.5" stroke-dasharray="4 4" fill="none"/>`;
      for (let y = Math.min(Y(b), Y(ay)); y <= Math.max(Y(b), Y(ay)); y += 3) dots.push([X(a), y, .5]);
    }
    const place = (t, cand, w = t.length * 9.6, ref) => {   // cand = [[왼쪽 x, 글자 밑줄 y], …], ref = 이름을 붙이는 점의 높이
      const m = mathLabel(t), up = m ? m.up : 16, down = m ? m.down : 3;
      if (m) {   // 분수 · 근호는 키가 크므로 점 아래 자리는 더 아래로, 위 자리는 더 위로
        cand = cand.map(([x, y]) => [x + (w - m.w) / 2, ref === undefined ? y : y > ref ? y + up - 16 : y - down + 3]);
        w = m.w;
      }
      let best = null;
      cand.forEach(([x, y], n) => {
        const b = [x - 1, y - up, x + w + 1, y + down];
        let bad = n * .3 + (b[0] < 2 || b[2] > W - 2 || b[1] < 2 || b[3] > H - 2 ? 500 : 0);
        for (const [dx, dy, k] of dots) if (dx > b[0] && dx < b[2] && dy > b[1] && dy < b[3]) bad += k;
        for (const o of boxes) if (b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]) bad += 200;
        if (!best || bad < best.bad) best = { bad, b, x, y };
      });
      boxes.push(best.b); return m ? m.draw(best.x, best.y, text) : text(r1(best.x), r1(best.y), t);
    };
    boxes.push([X(ax) + 6, Y(y1) - 6, X(ax) + 8 + cw(yn), Y(y1) + 14], [X(ax) - 20, Y(ay) + 3, X(ax) - 4, Y(ay) + 21], [X(x1) - 1 - cw(xn), Y(ay) + 3, X(x1), Y(ay) + 21]);
    // 두 자리 아래 첨자(b₁₀)는 첨자 글자끼리 벌어져 'b1 0'으로 보임 → 작은 보통 숫자를 내려 그림 (한 그래프 안에서는 모두 같은 모양으로)
    const long = /[₀-₉]{2}/.test(spec);
    const sub = (h) => (long ? h.replace(/([₀-₉]+)([^₀-₉]*)/g, (_, d, rest) => `<tspan font-size="13" dy="4">${[...d].map((c) => c.charCodeAt(0) - 0x2080).join('')}</tspan>${rest ? `<tspan dy="-4">${rest}</tspan>` : ''}`) : h);
    let names = '';
    // 선생님이 붙인 이름: 글자 폭을 따로 재고 esc()를 거침
    const wide = (t) => [...t].reduce((n, c) => n + (/[ㄱ-힣]/.test(c) ? 18 : /[A-Z]/.test(c) ? 13 : 10), 0);
    const minus = (t) => t.replace(/-/g, '−');
    for (const [a] of marks) boxes.push([X(a) - 3, Y(ay) - 3, X(a) + 3, Y(ay) + 3]);
    for (const [a, b, , , xm] of marks) {   // x축 위 이름(값)은 자리가 좁아 먼저 놓음
      const t = xm ? minus(xm) : num(a), w = wide(t), px = X(a), y = Y(ay);
      const under = [[px - w / 2, y + 19], [px + 5, y + 19], [px - 5 - w, y + 19]], over = [[px - w / 2, y - 8], [px + 5, y - 8], [px - 5 - w, y - 8]];
      names += place(sub(esc(t)), [...(b < 0 ? [...over, ...under] : [...under, ...over]), [px - w / 2, y + 38]], w, y);
    }
    for (const [a, b, , name] of pts) {
      if (name === '') continue;
      const xy = `(${num(a)}, ${num(b)})`;
      const t = name === undefined ? xy : name.endsWith('+') ? minus(name.slice(0, -1)) + xy : minus(name);
      const w = name === undefined ? t.length * 9.6 : wide(t), px = X(a), py = Y(b);
      const cand = [[px + 8, py + 19], [px - 8 - w, py + 19], [px + 8, py - 8], [px - 8 - w, py - 8]];
      // 이름은 짧아서 점 바로 옆 · 위아래 · 조금 먼 자리도 살펴봄
      if (name !== undefined) cand.push([px - w - 10, py + 1], [px + 10, py + 1], [px - w - 10, py + 6],[px + 10, py + 6], [px - w / 2, py - 10], [px - w / 2, py + 23], [px - w - 14, py - 12], [px + 14, py - 12], [px - w - 14, py + 24], [px + 14, py + 24]);
      names += place(sub(esc(t)), cand, w, py);
    }
    for (const c of curves) if (flat(c)) { const h = c.f(x0), t = `y = ${num(h)}`, w = t.length * 9.6, ly = Y(h); names += place(t, [-5, 18].flatMap((d) => [[X(x0) + 2, ly + d], [X(ax) + 8, ly + d], [X(x1) - w - 2, ly + d], [X(ax) - w - 8, ly + d]])); }
    for (const v of verts) {
      const t = `x = ${num(v)}`, w = t.length * 9.6;
      names += place(t, [Y(y1) + 12, Y(y0) - 4].flatMap((y) => [[X(v) + 5, y], [X(v) - w - 5, y]]));
      if (v !== ax) s += `<path d="M${X(v)} ${Y(y0)}V${Y(y1)}" stroke="#d9614f" stroke-width="2" stroke-dasharray="5 5"/>`;
    }
    curves.forEach((c, k) => {
      let d = '', pen = false;
      for (let i = 0; i <= 480; i++) {
        const x = x0 + (x1 - x0) * i / 480, y = c.f(x);
        if (!Number.isFinite(y) || y < y0 || y > y1) { pen = false; continue; }
        d += (pen ? 'L' : 'M') + X(x) + ' ' + Y(y); pen = true;
      }
      s += `<path d="${d}" fill="none" stroke="${COLORS[k % COLORS.length]}" stroke-width="2.6"${c.dash ? ' stroke-dasharray="7 5"' : ''}/>`;
    });
    for (const [a, b, hollow] of pts) {
      s += `<circle cx="${X(a)}" cy="${Y(b)}" r="4" fill="${hollow ? '#fff' : '#2f3440'}" stroke="#2f3440" stroke-width="1.6"/>`;
    }
    for (const [a] of marks) s += `<circle cx="${X(a)}" cy="${Y(ay)}" r="3.5" fill="#2f3440"/>`;
    s += names;
    return `<svg class="exp-graph" viewBox="0 0 ${W} ${H}" role="img" aria-label="그래프"><rect width="${W}" height="${H}" rx="8" fill="#fff"/>${s}</svg>`;
  } catch { return ''; }
}
