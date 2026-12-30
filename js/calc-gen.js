// 빠른 계산 문제 생성기 (2026-12-30): 숫자를 바꿔 끝없이 만듦. 화면과 상관없는 순수 계산만 (시험: 문제 글을 다시 읽어 검산)
// 틀 하나 = { id, sec(목표 초), make() → { given, ask, expr, ans, wrong, how } 또는 null(조건에 안 맞음 → 다시 뽑음) }
// 보기 = 수(값) 또는 { t: 글, f: x의 함수 }(식). 정답과 같은 보기 · 서로 같은 보기는 make 뒤에 저절로 걸러짐
const ri = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const nz = (a, b) => { let v; do v = ri(a, b); while (!v); return v; };
const pick = (xs) => xs[ri(0, xs.length - 1)];
const shuffle = (xs) => { const a = [...xs]; for (let i = a.length - 1; i > 0; i--) { const j = ri(0, i); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a));
const SUP = { 1: '', 2: '²', 3: '³', 4: '⁴' };
export const num = (v) => (v < 0 ? `−${-v}` : String(v));
const par = (v) => (v < 0 ? `(${num(v)})` : String(v));
const plus = (v) => (v < 0 ? ` − ${-v}` : ` + ${v}`);
const ro = (n) => ([0, 3, 6].includes(Math.abs(n) % 10) ? '으로' : '로');

// 다항식: 계수는 높은 차수부터
const polyT = (c) => {
  let s = '';
  c.forEach((k, i) => {
    if (!k) return;
    const d = c.length - 1 - i, body = (Math.abs(k) === 1 && d ? '' : Math.abs(k)) + (d ? `x${SUP[d]}` : '');
    s += s ? (k < 0 ? ` − ${body}` : ` + ${body}`) : (k < 0 ? `−${body}` : body);
  });
  return s || '0';
};
const polyF = (c) => (x) => c.reduce((a, k) => a * x + k, 0);
const P = (...c) => ({ t: polyT(c), f: polyF(c) });
const mul = (a, b) => { const r = Array(a.length + b.length - 1).fill(0); a.forEach((x, i) => b.forEach((y, j) => { r[i + j] += x * y; })); return r; };
const mulAll = (...fs) => fs.reduce(mul);
// 인수의 곱: 순서를 늘 같게(차수 → 앞 계수 → 상수) 늘어놓아 순서로 정답이 드러나지 않게, 같은 인수는 제곱으로
const F = (...fs) => {
  const key = (c) => c.length * 1e6 + c[0] * 1e3 + c[c.length - 1] + (c.length > 2 ? c[1] / 100 : 0);
  const s = [...fs].sort((a, b) => key(a) - key(b)), out = [];
  for (const c of s) { const t = polyT(c), l = out[out.length - 1]; if (l && l.t === t) l.n++; else out.push({ t, n: 1 }); }
  return { t: out.map((o) => (o.t === 'x' ? `x${SUP[o.n]}` : `(${o.t})${SUP[o.n]}`)).join(''), f: (x) => fs.reduce((a, c) => a * polyF(c)(x), 1) };
};
const xm = (k) => (k ? `x${plus(-k)}` : 'x');
const PT = [0.37, 1.9, -2.3, 3.1];
const same = (a, b) => (a.raw || b.raw ? a.t === b.t : a.f || b.f ? !!(a.f && b.f) && PT.every((x) => Math.abs(a.f(x) - b.f(x)) < 1e-6) : Math.abs(val(a) - val(b)) < 1e-9);

const EXPAND = [
  { id: 'sq', sec: 6, make() { const a = ri(1, 3), b = nz(-6, 6); return { ask: '전개한 식은?', expr: `(${polyT([a, b])})²`, ans: P(a * a, 2 * a * b, b * b),
    wrong: [P(a * a, a * b, b * b), P(a * a, -2 * a * b, b * b), P(a * a, 0, b * b), P(a, 2 * a * b, b * b)], how: `(A ${b < 0 ? '−' : '+'} B)² = A² ${b < 0 ? '−' : '+'} 2AB + B²` }; } },
  { id: 'xaxb', sec: 5, make() { const a = nz(-9, 9), b = nz(-9, 9); if (a === b || a === -b) return null; return { ask: '전개한 식은?', expr: `(${polyT([1, a])})(${polyT([1, b])})`, ans: P(1, a + b, a * b),
    wrong: [P(1, -a - b, a * b), P(1, a + b, -a * b), P(1, a - b, a * b), P(1, a * b, a + b)], how: `합 ${num(a + b)}, 곱 ${num(a * b)}` }; } },
  { id: 'diff', sec: 4, make() { const a = ri(1, 5), b = ri(2, 9); if (gcd(a, b) > 1) return null; return { ask: '전개한 식은?', expr: `(${polyT([a, b])})(${polyT([a, -b])})`, ans: P(a * a, 0, -b * b),
    wrong: [P(a * a, 0, b * b), P(a * a, -2 * a * b, b * b), P(a, 0, -b * b), P(a * a, 0, -2 * b), P(a * a, 0, -b)], how: '(A + B)(A − B) = A² − B²' }; } },
  { id: 'cross', sec: 9, make() { const a = ri(1, 4), c = ri(1, 4), b = nz(-5, 5), d = nz(-5, 5); if (a * c === 1 || gcd(a, b) > 1 || gcd(c, d) > 1 || a * d + b * c === 0) return null;
    return { ask: '전개한 식은?', expr: `(${polyT([a, b])})(${polyT([c, d])})`, ans: P(a * c, a * d + b * c, b * d),
      wrong: [P(a * c, a * d - b * c, b * d), P(a * c, a * b + c * d, b * d), P(a * c, a * d + b * c, -b * d), P(a * c, -a * d - b * c, b * d)], how: `x의 계수: ${par(a)} × ${par(d)} + ${par(b)} × ${par(c)} = ${num(a * d + b * c)}` }; } },
  { id: 'cube', sec: 9, make() { const a = nz(-4, 4); return { ask: '전개한 식은?', expr: `(${polyT([1, a])})³`, ans: P(1, 3 * a, 3 * a * a, a ** 3),
    wrong: [P(1, -3 * a, 3 * a * a, -(a ** 3)), P(1, a, a * a, a ** 3), P(1, 3 * a, 3 * a, a ** 3), P(1, 3 * a, -3 * a * a, a ** 3), P(1, 3 * a * a, 3 * a, a ** 3)], how: a < 0 ? '(A − B)³ = A³ − 3A²B + 3AB² − B³' : '(A + B)³ = A³ + 3A²B + 3AB² + B³' }; } },
  { id: 'cubesum', sec: 7, make() { const a = nz(-5, 5); return { ask: '전개한 식은?', expr: `(${polyT([1, a])})(${polyT([1, -a, a * a])})`, ans: P(1, 0, 0, a ** 3),
    wrong: [P(1, 0, 0, -(a ** 3)), P(1, 3 * a, 3 * a * a, a ** 3), P(1, 0, 0, a * a), P(1, -a, a * a, a ** 3), P(1, 0, 0, 3 * a)], how: a < 0 ? '(A − B)(A² + AB + B²) = A³ − B³' : '(A + B)(A² − AB + B²) = A³ + B³' }; } },
  { id: 'coef', sec: 12, make() { const [a, b, c, d, e, f] = Array.from({ length: 6 }, () => nz(-4, 4)); if (Math.abs(a * d) > 6) return null; return { given: '전개식에서', ask: 'x²의 계수는?', expr: `(${polyT([a, b, c])})(${polyT([d, e, f])})`, ans: a * f + b * e + c * d,
    wrong: [a * f - b * e + c * d, a * d + b * e + c * f, a * f + c * d, a * d], how: `${par(a)} × ${par(f)} + ${par(b)} × ${par(e)} + ${par(c)} × ${par(d)} = ${num(a * f + b * e + c * d)}` }; } },
  { id: 'number', sec: 7, make() { const n = pick([20, 30, 40, 50, 100, 200]), k = ri(1, n > 50 ? 6 : 4), v = n * n - k * k; return { ask: '계산한 값은?', expr: `${n + k} × ${n - k}`, ans: v,
    wrong: [n * n + k * k, n * n - 2 * k, n * n - k, v - 10, v + 10], how: `(${n} + ${k})(${n} − ${k}) = ${n * n} − ${k * k}` }; } },
];

const VALUE = [
  { id: 'v2', sec: 7, make() { const a = nz(-9, 9), b = nz(-9, 9); if (a * a < 4 * b) return null; return { given: `x + y = ${num(a)}, xy = ${num(b)}일 때`, expr: 'x² + y²', pos: 1, ans: a * a - 2 * b,
    wrong: [a * a + 2 * b, a * a - b, a * a - 4 * b], how: `(x + y)² − 2xy = ${a * a}${plus(-2 * b)}` }; } },
  { id: 'v2d', sec: 8, make() { const a = nz(-9, 9), b = nz(-10, 10); if (a * a <= 4 * b) return null; return { given: `x + y = ${num(a)}, xy = ${num(b)}일 때`, expr: '(x − y)²', pos: 1, ans: a * a - 4 * b,
    wrong: [a * a - 2 * b, a * a + 4 * b, a * a - b], how: `(x + y)² − 4xy = ${a * a}${plus(-4 * b)}` }; } },
  { id: 'v3', sec: 12, make() { const a = nz(-6, 6), b = nz(-6, 6); if (Math.abs(a) === 1 || a * a < 4 * b) return null; return { given: `x + y = ${num(a)}, xy = ${num(b)}일 때`, expr: 'x³ + y³', ans: a ** 3 - 3 * a * b,
    wrong: [a ** 3 + 3 * a * b, a ** 3 - 3 * b, a ** 3 - a * b, a ** 3 - 2 * a * b], how: `(x + y)³ − 3xy(x + y) = ${num(a ** 3)}${plus(-3 * a * b)}` }; } },
  { id: 'v3d', sec: 12, make() { const a = ri(2, 6), b = nz(-6, 6); if (a * a + 4 * b < 0) return null; return { given: `x − y = ${a}, xy = ${num(b)}일 때`, expr: 'x³ − y³', ans: a ** 3 + 3 * a * b,
    wrong: [a ** 3 - 3 * a * b, a ** 3 + 3 * b, a ** 3 + a * b, a ** 3 + 2 * a * b], how: `(x − y)³ + 3xy(x − y) = ${a ** 3}${plus(3 * a * b)}` }; } },
  { id: 'r2', sec: 6, make() { const a = ri(3, 12); return { given: `x + 1/x = ${a}일 때`, expr: 'x² + 1/x²', ans: a * a - 2, wrong: [a * a + 2, a * a - 4, a * a - 1], how: `(x + 1/x)² − 2 = ${a * a} − 2` }; } },
  { id: 'r2m', sec: 6, make() { const a = ri(2, 12); return { given: `x − 1/x = ${a}일 때`, expr: 'x² + 1/x²', ans: a * a + 2, wrong: [a * a - 2, a * a + 4, a * a + 1], how: `(x − 1/x)² + 2 = ${a * a} + 2` }; } },
  { id: 'r3', sec: 10, make() { const a = ri(3, 7), m = Math.random() < 0.5; return { given: `x ${m ? '−' : '+'} 1/x = ${a}일 때`, expr: m ? 'x³ − 1/x³' : 'x³ + 1/x³', ans: a ** 3 + (m ? 3 : -3) * a,
    wrong: [a ** 3 + (m ? -3 : 3) * a, a ** 3 + (m ? 3 : -3), a ** 3 + (m ? 2 : -2) * a], how: m ? `(x − 1/x)³ + 3(x − 1/x) = ${a ** 3} + ${3 * a}` : `(x + 1/x)³ − 3(x + 1/x) = ${a ** 3} − ${3 * a}` }; } },
  { id: 'xyz', sec: 12, make() { const a = ri(2, 10), b = ri(2, 50), d = a * a - b; if (!d || d % 2 || 3 * b < a * a) return null; return { given: `x + y + z = ${a}, x² + y² + z² = ${b}일 때`, expr: 'xy + yz + zx', ans: d / 2,
    wrong: [d, (a * a + b) / 2, -d / 2], how: `{(x + y + z)² − (x² + y² + z²)} ÷ 2 = (${a * a} − ${b}) ÷ 2` }; } },
];

const FACTOR = [
  { id: 'f2', sec: 6, make() { const p = nz(-9, 9), q = nz(-9, 9); if (Math.abs(p) === Math.abs(q)) return null; return { ask: '인수분해하면?', expr: polyT([1, p + q, p * q]), ans: F([1, p], [1, q]),
    wrong: [F([1, -p], [1, -q]), F([1, p], [1, -q]), F([1, -p], [1, q])], how: `더해서 ${num(p + q)}, 곱해서 ${num(p * q)}인 두 수: ${num(p)}, ${num(q)}` }; } },
  { id: 'fsq', sec: 6, make() { const a = ri(1, 4), b = nz(-7, 7); if (gcd(a, b) > 1) return null; return { ask: '인수분해하면?', expr: polyT([a * a, 2 * a * b, b * b]), ans: F([a, b], [a, b]),
    wrong: [F([a, -b], [a, -b]), F([a, b], [a, -b]), F([a, 2 * b], [a, 2 * b]), F([1, a * b], [1, a * b])], how: `(${a > 1 ? `${a}x` : 'x'})²과 ${Math.abs(b)}², 가운데는 2배` }; } },
  { id: 'fcross', sec: 12, make() { const a = ri(1, 3), c = ri(2, 5), b = nz(-5, 5), d = nz(-5, 5); if (a * c > 10 || gcd(a, b) > 1 || gcd(c, d) > 1 || a * d + b * c === 0 || (a === c && Math.abs(b) === Math.abs(d))) return null;
    return { ask: '인수분해하면?', expr: polyT([a * c, a * d + b * c, b * d]), ans: F([a, b], [c, d]),
      wrong: [F([a, d], [c, b]), F([a, -b], [c, -d]), F([a, -b], [c, d]), F([a, b], [c, -d])], how: `x의 계수: ${a} × ${par(d)} + ${par(b)} × ${c} = ${num(a * d + b * c)}` }; } },
  { id: 'fcube', sec: 8, make() { const a = ri(1, 3), b = nz(-4, 4); if (gcd(a, b) > 1) return null; return { ask: '인수분해하면?', expr: polyT([a ** 3, 0, 0, b ** 3]), ans: F([a, b], [a * a, -a * b, b * b]),
    wrong: [F([a, b], [a * a, a * b, b * b]), F([a, b], [a * a, -2 * a * b, b * b]), F([a, -b], [a * a, a * b, b * b]), F([a, b], [a, b], [a, b])], how: b < 0 ? 'A³ − B³ = (A − B)(A² + AB + B²)' : 'A³ + B³ = (A + B)(A² − AB + B²)' }; } },
  { id: 'fdiff', sec: 8, make() { const a = ri(1, 3), b = nz(-6, 6), c = ri(2, 7); if (Math.abs(b) === c || gcd(a, b + c) > 1 || gcd(a, b - c) > 1) return null; return { ask: '인수분해하면?', expr: `(${polyT([a, b])})² − ${c * c}`, ans: F([a, b + c], [a, b - c]),
    wrong: [F([a, b + c * c], [a, b - c * c]), F([a, b - c], [a, b - c]), F([a, -b + c], [a, -b - c]), F([a, b + c], [a, b + c])], how: `A² − ${c}² = (A + ${c})(A − ${c})` }; } },
  { id: 'fbi', sec: 12, make() { const p = ri(1, 3), q = ri(p + 1, 5); return { ask: '인수분해하면?', expr: polyT([1, 0, -(p * p + q * q), 0, p * p * q * q]), ans: F([1, -p], [1, p], [1, -q], [1, q]),
    wrong: [F([1, -p], [1, -p], [1, -q], [1, -q]), F([1, -p], [1, p], [1, 0, q * q]), F([1, -q], [1, q], [1, 0, p * p]), F([1, p], [1, p], [1, -q], [1, -q])], how: `x² = X로 보면 (X − ${p * p})(X − ${q * q})` }; } },
  { id: 'fgroup', sec: 12, make() { const a = nz(-5, 5), b = ri(1, 4); if (Math.abs(a) === b) return null; return { ask: '인수분해하면?', expr: polyT([1, a, -b * b, -a * b * b]), ans: F([1, a], [1, -b], [1, b]),
    wrong: [F([1, -a], [1, -b], [1, b]), F([1, a], [1, -b], [1, -b]), F([1, a], [1, b], [1, b]), F([1, a], [1, 0, b * b])], how: `x²(${polyT([1, a])}) − ${b > 1 ? b * b : ''}(${polyT([1, a])})` }; } },
  { id: 'fthm', sec: 15, make() { const r = pick([1, -1, 2]), p = nz(-4, 4), q = nz(-4, 4); if (new Set([-r, p, q]).size < 3 || p === -q) return null; return { ask: '인수분해하면?', expr: polyT(mulAll([1, -r], [1, p], [1, q])), ans: F([1, -r], [1, p], [1, q]),
    wrong: [F([1, -r], [1, -p], [1, -q]), F([1, r], [1, p], [1, q]), F([1, -r], [1, p], [1, -q]), F([1, -r], [1, -p], [1, q]), F([1, r], [1, -p], [1, -q])], how: `x = ${num(r)} 대입하면 0 → 인수 ${xm(r)}` }; } },
  { id: 'fquart', sec: 15, make() { const a = ri(1, 3), b = ri(1, 4), m = 2 * b - a * a, s = Math.sqrt(a * a - 4 * b); if (!m || Number.isInteger(s) || Number.isInteger(Math.sqrt(a * a - 2 * b * 2)) || Number.isInteger(Math.sqrt(m * m - 4 * b * b))) return null; return { ask: '인수분해하면?', expr: polyT([1, 0, m, 0, b * b]), ans: F([1, a, b], [1, -a, b]),
    wrong: [F([1, a, -b], [1, -a, -b]), F([1, a, b], [1, a, b]), F([1, 0, b], [1, 0, b]), F([1, a, b], [1, -a, -b])], how: `(x² + ${b})² − ${a > 1 ? `(${a}x)²` : 'x²'}` }; } },
];

const REMAIN = [
  { id: 'rem', sec: 12, make() { const a = ri(1, 2), b = ri(-6, 6), c = ri(-6, 6), d = nz(-6, 6), k = pick([-2, -1, 1, 2, 3]), v = polyF([a, b, c, d]); if (Math.abs(v(k)) > 60 || (!b && !c)) return null; return { given: `P(x) = ${polyT([a, b, c, d])}`, ask: `${xm(k)}${ro(k)} 나눈 나머지는?`, ans: v(k),
    wrong: [v(-k), -v(-k), v(k) - d, a * k * k + b * k + c, -v(k)], how: `P(${num(k)}) = ${num(v(k))}` }; } },
  { id: 'fac', sec: 15, make() { const a = nz(-5, 5), c = nz(-10, 10), k = pick([-2, -1, 1, 2]), s = k ** 3 + a * k * k + c; if (s % k || !s) return null; return { given: `다음 식이 ${xm(k)}${ro(k)} 나누어떨어질 때`, expr: `x³${a < 0 ? ' − ' : ' + '}${Math.abs(a) === 1 ? '' : Math.abs(a)}x² + mx${plus(c)}`, ask: 'm의 값은?', ans: -s / k,
    wrong: [s / k, -(-(k ** 3) + a * k * k + c) / k, -s, s], how: `x = ${num(k)} 대입: ${num(s)}${plus(k).replace(/([12])$/, (z) => (z === '1' ? 'm' : `${z}m`))} = 0` }; } },
  { id: 'rem2', sec: 18, make() { const p = nz(-3, 4), q = nz(-3, 4), t = ri(-4, 5), m = nz(-3, 3), r = ri(-9, 9), s = m * (q - p) + r; if (p >= q || t === p || t === q || Math.abs(s) > 12) return null; const v = m * (t - p) + r;
    return { given: `P(${num(p)}) = ${num(r)}, P(${num(q)}) = ${num(s)}이고 P(x)를 (${xm(p)})(${xm(q)})${ro(q)} 나눈 나머지가 R(x)일 때`, ask: `R(${num(t)})의 값은?`, ans: v, wrong: [m * (t + p) + r, m * t + r, -m * (t - p) + r, r + s], how: `R(x) = ${polyT([m, r - m * p])}` }; } },
  { id: 'even', sec: 15, make() { const a = ri(1, 3), b = nz(-3, 3), n = pick([3, 4]), even = Math.random() < 0.5, u = (a + b) ** n, w = (b - a) ** n; if (a + b === 0 || a === b || Math.abs(a + b) > 4 || Math.abs(b - a) > 4) return null;
    const e = (u + w) / 2, o = (u - w) / 2; return { given: `(${polyT([a, b])})${SUP[n]}의 전개식에서`, ask: even ? '짝수차 항의 계수와 상수항의 합은?' : '홀수차 항의 계수의 합은?', ans: even ? e : o, wrong: [even ? o : e, even ? u + w : u - w, u, w],
      how: `x = 1이면 ${num(u)}, x = −1이면 ${num(w)} → ${even ? '더해서' : '빼서'} 2로 나눔` }; } },
  { id: 'cubic', sec: 15, make() { const [a, b, c] = shuffle([-2, -1, 1, 2, 3, 4]).slice(0, 3).sort((x, y) => x - y), t = ri(-3, 5), k = nz(-5, 5), m = (t - a) * (t - b) * (t - c); if (!m || Math.abs(m) > 60) return null;
    return { given: `x³의 계수가 1인 삼차식 P(x)가 P(${num(a)}) = P(${num(b)}) = P(${num(c)}) = ${num(k)}일 때`, ask: `P(${num(t)})의 값은?`, ans: m + k, wrong: [m - k, m, (t + a) * (t + b) * (t + c) + k, -m + k],
      how: `P(x) = ${F([1, -a], [1, -b], [1, -c]).t}${plus(k)}` }; } },
];

// ---------------- 2단원부터 (2026-12-30): 답이 분수 · 근호 · π인 것은 { t: 글, v: 값 } ----------------
const T = (id, sec, make) => ({ id, sec, make });
const rat = (p, q = 1) => {
  if (q < 0) { p = -p; q = -q; }
  const g = gcd(p, q) || 1; p /= g; q /= g;
  if (q === 1) return p + 0;
  return { t: `${num(p)}/${q}`, v: p / q, alt: () => [rat(p + 1, q), rat(p - 1, q), rat(-p, q), rat(p + q, q), rat(q, p), rat(p + 2, q)] };
};
const root = (p, n, q = 1) => {   // p√n / q
  if (n < 0) return NaN;
  for (let k = 2; k * k <= n; k++) while (n % (k * k) === 0) { n /= k * k; p *= k; }
  if (n < 2 || !p) return rat(p * n, q);
  const g = gcd(p, q); p /= g; q /= g;
  const s = Math.abs(p) === 1 ? `√${n}` : `${Math.abs(p)}√${n}`;
  return { t: (p < 0 ? '−' : '') + (q === 1 ? s : Math.abs(p) === 1 ? `${s}/${q}` : `(${s})/${q}`), v: p * Math.sqrt(n) / q, alt: () => [root(p + 1, n, q), root(p, n + 1, q), root(2 * p, n, q), root(p, n + 2, q)] };
};
const pie = (p, q = 1) => { const g = gcd(p, q); p /= g; q /= g; const s = `${Math.abs(p) === 1 ? '' : Math.abs(p)}π`; return { t: (p < 0 ? '−' : '') + s + (q > 1 ? `/${q}` : ''), v: p * Math.PI / q, alt: () => [pie(p + 1, q), pie(p + 2, q), pie(2 * p, q), pie(p, 2 * q)] }; };
const raw = (t) => ({ t, raw: 1 });
const val = (x) => (typeof x === 'number' ? x : x.v);
const sum = (a, r) => (typeof r === 'number' ? a + r : { t: `${num(a)} + ${r.t}`, v: a + r.v });
const term = (c, v) => (c ? `${c < 0 ? ' − ' : ' + '}${Math.abs(c) === 1 ? '' : Math.abs(c)}${v}` : '');
const lead = (c, v) => (c === 1 ? v : c === -1 ? `−${v}` : `${num(c)}${v}`);
const cst = (c) => (c ? plus(c) : '');
const SUBD = '₀₁₂₃₄₅₆₇₈₉';
const sb = (n) => [...String(n)].map((d) => SUBD[d]).join('');
const pw = (n) => [...String(n)].map((d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[d]).join('');
const vx = (t, v) => t.replace(/x/g, v);
const fact = (n) => (n < 2 ? 1 : n * fact(n - 1));
const C = (n, r) => (r < 0 || r > n ? 0 : fact(n) / fact(r) / fact(n - r));
const coin = () => Math.random() < 0.5;
const abs = Math.abs;

// 이차방정식 · 이차함수
const VIETA = (() => {
  const mk = (f) => () => { const s = nz(-7, 7), q = nz(-9, 9); if (s * s <= 4 * q) return null; return { given: `${polyT([1, -s, q])} = 0의 두 근이 α, β일 때`, ...f(s, q) }; };
  return [
    T('va', 8, mk((s, q) => ({ expr: 'α² + β²', pos: 1, ans: s * s - 2 * q, wrong: [s * s + 2 * q, s * s - q, s * s - 4 * q], how: `(α + β)² − 2αβ = ${s * s}${plus(-2 * q)}` }))),
    T('vb', 7, mk((s, q) => ({ expr: '1/α + 1/β', ans: rat(s, q), wrong: [rat(-s, q), rat(q, s), rat(-q, s)], how: `(α + β)/αβ, 합 ${num(s)}, 곱 ${num(q)}` }))),
    T('vc', 9, mk((s, q) => ({ expr: '(α − β)²', pos: 1, ans: s * s - 4 * q, wrong: [s * s - 2 * q, s * s + 4 * q, s * s - q], how: `(α + β)² − 4αβ = ${s * s}${plus(-4 * q)}` }))),
    T('vd', 13, () => { const s = nz(-4, 4), q = nz(-5, 5); if (s * s <= 4 * q) return null; return { given: `${polyT([1, -s, q])} = 0의 두 근이 α, β일 때`, expr: 'α³ + β³', ans: s ** 3 - 3 * s * q, wrong: [s ** 3 + 3 * s * q, -(s ** 3) + 3 * s * q, s ** 3 - s * q], how: `(α + β)³ − 3αβ(α + β) = ${num(s ** 3)}${plus(-3 * s * q)}` }; }),
    T('ve', 9, () => { const s = nz(-6, 6), q = nz(-9, 9), k = nz(-3, 3), v = k * k - s * k + q; if (s * s <= 4 * q) return null; return { given: `${polyT([1, -s, q])} = 0의 두 근이 α, β일 때`, expr: `(α${plus(-k)})(β${plus(-k)})`, ans: v, wrong: [k * k + s * k + q, q - k * k, q + k * k, -v], how: `왼쪽 식에 x = ${num(k)} 대입 = ${num(v)}` }; }),
  ];
})();
const DISC = [
  T('da', 7, () => { const a = nz(-10, 10); return { given: `x²${term(a, 'x')} + k = 0이 중근을 가질 때`, ask: 'k의 값은?', ans: rat(a * a, 4), wrong: [rat(a * a, 2), rat(abs(a), 2), a * a, rat(-a * a, 4)], how: `x의 계수의 반을 제곱: k = ${a % 2 ? `(${num(a)}/2)²` : `${par(a / 2)}²`}` }; }),
  T('db', 8, () => { const c = ri(1, 18); return { given: `x² + kx + ${c} = 0이 중근을 가질 때`, ask: '양수 k의 값은?', ans: root(2, c), wrong: [root(1, c), root(4, c), 2 * c, 4 * c], how: `k² = 4 × ${c}` }; }),
  T('dc', 12, () => { const a = nz(-5, 5), b = nz(-12, 12), D = a * a - b; if (D < 2 || D > 24 || Number.isInteger(Math.sqrt(D))) return null; return { expr: `${polyT([1, -2 * a, b])} = 0`, ask: '큰 근은?', ans: sum(a, root(1, D)), wrong: [sum(-a, root(1, D)), sum(a, root(2, D)), ...(a * a + b > 0 ? [sum(a, root(1, a * a + b))] : []), sum(2 * a, root(1, D)), sum(a, root(1, D + 1))], how: `(${polyT([1, -a])})² = ${D}` }; }),
  T('dd', 9, () => { const p = ri(-6, 4), q = p + ri(2, 8), e = coin(); if (!p || !q || p === -q) return null; return { expr: `${polyT([1, -p - q, p * q])} ${e ? '≤' : '<'} 0`, ask: '정수 x의 개수는?', pos: 1, ans: e ? q - p + 1 : q - p - 1, wrong: [q - p, e ? q - p - 1 : q - p + 1, q - p + 2], how: `${num(p)} ${e ? '≤' : '<'} x ${e ? '≤' : '<'} ${num(q)}` }; }),
  T('de', 14, () => { const a = ri(-5, 5), b = ri(-6, 9), m = nz(-4, 4), d = a - m; if (!d || d % 2 || abs(d) > 8) return null; const h = d * d / 4; return { given: `이차함수 y = ${polyT([1, a, b])}의 그래프와 직선 y = ${lead(m, 'x')} + k가 접할 때`, ask: 'k의 값은?', ans: b - h, wrong: [b + h, h - b, b - d * d, h], how: `${polyT([1, d, 0])}${cst(b)} = k가 중근: k = ${num(b)} − ${h}` }; }),
];
const VERTEX = [
  T('ea', 10, () => { const a = pick([1, 1, 2, 3]), m = nz(-4, 4), n = ri(-9, 9), c = a * m * m + n; return { expr: `y = ${polyT([a, -2 * a * m, c])}`, ask: '최솟값은?', ans: n, wrong: [c, c + a * m * m, m, -n], how: `y = ${a > 1 ? a : ''}(${xm(m)})²${cst(n)}` }; }),
  T('eb', 11, () => { const a = pick([-1, -1, -2]), m = nz(-4, 4), n = ri(-6, 12), c = a * m * m + n; return { expr: `y = ${polyT([a, -2 * a * m, c])}`, ask: '최댓값은?', ans: n, wrong: [c, c + a * m * m, m, -n], how: `y = ${a === -1 ? '−' : num(a)}(${xm(m)})²${cst(n)}` }; }),
  T('ec', 6, () => { const a = nz(-4, 4), b = nz(-12, 12), c = ri(-9, 9); return { expr: `y = ${polyT([a, b, c])}`, ask: '그래프의 축이 직선 x = p일 때 p의 값은?', ans: rat(-b, 2 * a), wrong: [rat(b, 2 * a), rat(-b, a), rat(b, a)], how: `x = −b/2a = ${rat(-b, 2 * a).t || num(-b / (2 * a))}` }; }),
  T('ed', 11, () => { const m = nz(-3, 3), n = ri(-6, 6), p = ri(-4, 3), q = p + ri(2, 5), f = (x) => (x - m) ** 2 + n, big = coin(); const mn = m >= p && m <= q ? n : Math.min(f(p), f(q)), mx = Math.max(f(p), f(q)); return { given: `${num(p)} ≤ x ≤ ${num(q)}에서`, expr: `y = (${xm(m)})²${cst(n)}`, ask: big ? '최댓값은?' : '최솟값은?', ans: big ? mx : mn, wrong: [big ? mn : mx, f(p), f(q), n], how: `x = ${num(p)}일 때 ${num(f(p))}, x = ${num(q)}일 때 ${num(f(q))}${m >= p && m <= q ? `, 꼭짓점 ${num(n)}` : ', 꼭짓점은 범위 밖'}` }; }),
];
// 도형의 방정식
const pt = (x, y) => `(${num(x)}, ${num(y)})`;
const lineT = (a, b, c) => `${lead(a, 'x')}${term(b, 'y')}${cst(c)} = 0`;
const LINE = [
  T('ga', 8, () => { const x = ri(-5, 5), y = ri(-5, 5), a = nz(-8, 8), b = nz(-8, 8); if (a * a === b * b) return null; return { given: `두 점 A${pt(x, y)}, B${pt(x + a, y + b)}`, ask: '선분 AB의 길이는?', ans: root(1, a * a + b * b), wrong: [root(1, abs(a * a - b * b)), abs(a) + abs(b), root(1, a * a + b * b + 3), root(2, a * a + b * b)], how: `√(${par(a)}² + ${par(b)}²) = √${a * a + b * b}` }; }),
  T('gb', 11, () => { const a = ri(-8, 8), b = ri(-8, 8), m = ri(1, 4), n = ri(1, 4); if (a === b || m === n || gcd(m, n) > 1 || (m * b + n * a) % (m + n)) return null; return { given: `두 점 A${pt(a, ri(-5, 5))}, B${pt(b, ri(-5, 5))}에 대하여 선분 AB를 ${m} : ${n}${ro(n)} 내분하는 점`, ask: 'x좌표는?', ans: (m * b + n * a) / (m + n), wrong: [rat(m * a + n * b, m + n), rat(a + b, 2), m * b + n * a], how: `(${m} × ${par(b)} + ${n} × ${par(a)})/${m + n}` }; }),
  T('gc', 7, () => { const a = nz(-6, 6), b = nz(-6, 6); if (gcd(a, b) > 1 || abs(a) === abs(b)) return null; return { given: `직선 ${lineT(a, b, nz(-7, 7))}에 수직인 직선`, ask: '기울기는?', ans: rat(b, a), wrong: [rat(-a, b), rat(a, b), rat(-b, a)], how: `기울기 ${rat(-a, b).t || num(-a / b)}의 역수에 −` }; }),
  T('gd', 12, () => { const [a, b] = pick([[3, 4], [4, 3], [1, 1], [1, 2], [2, 1], [1, 3], [5, 12]]), B = coin() ? b : -b, c = nz(-12, 12), x = ri(-4, 4), y = ri(-4, 4), k = abs(a * x + B * y + c), s = a * a + b * b; if (!k || !(x || y) || k > 40) return null; return { given: `점 ${pt(x, y)}${/[013678]$/.test(abs(y)) ? '과' : '와'} 직선 ${lineT(a, B, c)}`, ask: '점과 직선 사이의 거리는?', ans: root(k, s, s), wrong: [rat(k, s), k, root(abs(a * x + B * y), s, s), root(abs(a * x - B * y + c), s, s)], how: `|${num(a * x + B * y + c)}|/√${s}` }; }),
  T('ge', 7, () => { const x = nz(-5, 5), y = ri(-6, 6), m = nz(-4, 4); return { given: `점 ${pt(x, y)}을 지나고 기울기가 ${num(m)}인 직선`.replace(/(\d)\)을/, (z, d) => `${d})${'013678'.includes(d) ? '을' : '를'}`), ask: 'y절편은?', ans: y - m * x, wrong: [y + m * x, x - m * y, m * x - y, y], how: `y = ${lead(m, 'x')}${cst(y - m * x)}` }; }),
];
const CIRCLE = [
  T('ha', 11, () => { const p = ri(-4, 4), q = ri(-4, 4), r2 = ri(2, 30), c = p * p + q * q - r2; if (!c || (!p && !q)) return null; return { expr: `x² + y²${term(-2 * p, 'x')}${term(-2 * q, 'y')}${cst(c)} = 0`, ask: '원의 반지름의 길이는?', ans: root(1, r2), wrong: [r2, ...(p * p + q * q + c > 0 ? [root(1, p * p + q * q + c)] : []), root(1, abs(c)), root(2, r2)], how: `(${xm(p)})² + (${vx(xm(q), 'y')})² = ${r2}` }; }),
  T('hb', 7, () => { const p = nz(-5, 5), q = nz(-5, 5), r2 = ri(1, 20), c = p * p + q * q - r2; if (abs(p) === abs(q)) return null; return { expr: `x² + y²${term(-2 * p, 'x')}${term(-2 * q, 'y')}${cst(c)} = 0`, ask: '원의 중심의 좌표는?', ans: raw(pt(p, q)), wrong: [pt(-p, -q), pt(2 * p, 2 * q), pt(p, -q), pt(q, p)].map(raw), how: 'x, y의 계수의 반에 −를 붙임' }; }),
  T('hc', 7, () => { const a = nz(-5, 5), b = nz(-5, 5), s = a * a + b * b, L = (x, y, r) => raw(`${lead(x, 'x')}${term(y, 'y')} = ${r}`); if (abs(a) === abs(b)) return null; return { given: `원 x² + y² = ${s} 위의 점 ${pt(a, b)}에서의 접선`, ask: '접선의 방정식은?', ans: L(a, b, s), wrong: [L(a, -b, s), L(b, a, s), L(b, -a, s)], how: `x₁x + y₁y = r²` }; }),
  T('hd', 9, () => { const r = ri(3, 13), d = ri(1, r - 1); if (r * r - d * d > 80) return null; return { given: `반지름의 길이가 ${r}인 원의 중심에서 현까지의 거리가 ${d}일 때`, ask: '현의 길이는?', ans: root(2, r * r - d * d), wrong: [root(1, r * r - d * d), root(2, r * r + d * d), 2 * (r - d)], how: `2√(${r}² − ${d}²)` }; }),
  T('he', 10, () => { const x = nz(-7, 7), y = nz(-7, 7), r2 = ri(1, 25), s = x * x + y * y - r2; if (s < 2) return null; return { given: `점 P${pt(x, y)}에서 원 x² + y² = ${r2}에 그은 접선의 접점을 T라 할 때`, ask: '선분 PT의 길이는?', ans: root(1, s), wrong: [root(1, x * x + y * y), root(1, x * x + y * y + r2), s], how: `√(OP² − r²) = √(${x * x + y * y} − ${r2})` }; }),
];
// 지수 · 로그
const powV = (b, n) => (n >= 0 ? b ** n : rat(1, b ** -n));
const EXPO = [
  T('ia', 7, () => { const [b, n] = pick([[2, 2], [2, 3], [2, 4], [3, 2], [3, 3], [5, 2], [5, 3], [4, 3], [2, 5]]), m = nz(-3, 4); if (gcd(m, n) > 1 || abs(b ** m) > 260) return null; return { expr: `${b ** n}^{${num(m)}/${n}}`, ans: powV(b, m), wrong: [powV(b, -m), powV(b, m + 1), powV(b, m - 1), rat(b ** n * m, n)], how: `(${b}${pw(n)})의 ${num(m)}/${n}제곱 = ${b}^{${num(m)}}` }; }),
  T('ib', 7, () => { const b = pick([2, 3, 5]), q = ri(2, 5), s = ri(1, b === 2 ? 5 : 3), p = nz(-6, 9), r = s * q - p; if (!r || gcd(p, q) > 1 || abs(r) > 14) return null; return { expr: `${b}^{${num(p)}/${q}} × ${b}^{${num(r)}/${q}}`, ans: b ** s, wrong: [b ** (s + 1), powV(b, s - 1), (b * b) ** s, b * s], how: `지수의 합: ${s}` }; }),
  T('ic', 8, () => { const B = pick([4, 9, 16, 25, 36]), [a, b, c, d] = pick([[3, 4, 2, 3], [5, 3, 3, 10], [2, 3, 9, 4], [3, 5, 5, 6], [3, 4, 2, 1], [5, 4, 6, 5], [2, 5, 5, 4], [1, 3, 9, 2]]), n = 2 * a * c / (b * d), k = Math.sqrt(B); return { expr: `(${B}^{${a}/${b}})^{${d === 1 ? c : `${c}/${d}`}}`, ans: k ** n, wrong: [B ** n, k ** (n + 1), powV(k, n - 1), k * n], how: `지수의 곱: ${rat(a * c, b * d).t || a * c / b / d}, ${B} = ${k}²` }; }),
  T('id', 7, () => { const a = pick([2, 3, 5]), c = ri(2, 7), k = pick([2, 3, -1, -2]), sh = coin(); if (c === a) return null; if (sh) { const u = pick([1, 2, 3, -1]); return { given: `${a}^{x} = ${c}일 때`, expr: `${a}^{x${plus(u)}}`, ans: u > 0 ? c * a ** u : rat(c, a), wrong: [u > 0 ? c + a ** u : c - a, u > 0 ? c * a * u : c * a, c + u, c ** 2], how: `${a}^{x} × ${a}^{${num(u)}}` }; } const B = k > 0 ? a ** k : a ** -k; if (c ** abs(k) > 130) return null; return { given: `${a}^{x} = ${c}일 때`, expr: k > 0 ? `${B}^{x}` : `${B}^{−x}`, ans: powV(c, k), wrong: [k > 0 ? c * k : rat(1, c * B), powV(c, -k), k > 0 ? c + B : -c, powV(c, k + 1)], how: `(${a}^{x})^{${num(k)}} = ${c}^{${num(k)}}` }; }),
  T('ie', 9, () => { const k = ri(3, 11), a = ri(2, 5); return { given: `${a}^{x} + ${a}^{−x} = ${k}일 때`, expr: `${a * a}^{x} + ${a * a}^{−x}`, ans: k * k - 2, wrong: [k * k, k * k + 2, k * k - 4, 2 * k], how: `(${a}^{x} + ${a}^{−x})² − 2 = ${k * k} − 2` }; }),
];
const lg = (b, x) => `log${b === 10 ? '' : sb(b)} ${x}`;
const LOGSUM = [[6, 4, 9, 2], [6, 2, 3, 1], [6, 12, 3, 2], [6, 18, 2, 2], [10, 4, 25, 2], [10, 2, 5, 1], [10, 8, 125, 3], [10, 20, 5, 2], [10, 50, 2, 2], [10, 40, 25, 3], [6, 8, 27, 3], [6, 24, 9, 3], [12, 3, 4, 1], [12, 9, 16, 2], [12, 2, 6, 1], [12, 8, 18, 2], [15, 3, 5, 1], [15, 9, 25, 2], [14, 2, 7, 1]];
const LOGS = [
  T('ja', 5, () => { const b = pick([2, 3, 5, 10]), n = nz(-3, 5); if (b ** abs(n) > 1000) return null; return { expr: lg(b, n > 0 ? b ** n : `1/${b ** -n}`), ans: n, wrong: [-n, n + 1, n - 1, rat(1, n)], how: `${b}^{${num(n)}} = ${n > 0 ? b ** n : `1/${b ** -n}`}` }; }),
  T('jb', 7, () => { const b = pick([2, 3, 5]), n = pick([1, 3, 5]); if (b ** n > 250) return null; return { expr: lg(b, `√${b ** n}`), ans: rat(n, 2), wrong: [n, rat(2, n), 2 * n, rat(n + 1, 2)], how: `√${b ** n} = ${b}^{${n}/2}` }; }),
  T('jc', 7, () => { const [b, m, n, s] = pick(LOGSUM), sw = coin(); return { expr: `${lg(b, sw ? n : m)} + ${lg(b, sw ? m : n)}`, ans: s, wrong: [s + 1, s - 1, m + n, s + 2], how: lg(b, `(${m} × ${n})`) + ` = ${lg(b, m * n)}` }; }),
  T('jd', 7, () => { const b = pick([2, 3, 5]), c = pick([3, 5, 7, 6, 10, 11]), s = ri(1, 3), u = c * b ** s; if (c % b === 0 || u > 200) return null; return { expr: `${lg(b, u)} − ${lg(b, c)}`, ans: s, wrong: [s + 1, s - 1, u - c, -s], how: `${lg(b, `${u}/${c}`)} = ${lg(b, b ** s)}` }; }),
  T('je', 10, () => { const b = pick([2, 3, 5]), c = pick([3, 5, 7, 2]), s = ri(1, 2), u = ri(0, 1), M = c * b ** s, N = c * c * b ** u; if (c === b || M > 60 || N > 150) return null; return { expr: `2${lg(b, M)} − ${lg(b, N)}`, ans: 2 * s - u, wrong: [2 * s - u + 1, 2 * s - u - 1, s - u, 2 * s + u + 2], how: `${lg(b, `${M * M}/${N}`)} = ${lg(b, M * M / N)}` }; }),
  T('jf', 7, () => { const b = pick([2, 3, 5]), c = pick([3, 5, 7, 2, 4]), s = nz(-1, 2); if (c === b || c * b ** s > 80) return null; return { expr: `${b}^{${num(s)} + ${lg(b, c)}}`, ans: s > 0 ? c * b ** s : rat(c, b), wrong: [s > 0 ? c + b ** s : c - b, s + c, s > 0 ? c * b * s * 2 : c * b, c], how: `${b}^{${num(s)}} × ${c}` }; }),
];
const L2 = Math.log10(2), L3 = Math.log10(3);
const ab3 = (a, b, k = 0) => { let t = k ? String(k) : ''; for (const [c, v] of [[a, 'a'], [b, 'b']]) if (c) t += t ? term(c, v) : lead(c, v); return { t: t || '0', v: k + a * L2 + b * L3 }; };
const BASE = [
  T('ka', 7, () => { const b = pick([2, 3, 5]), m = ri(2, 5), n = nz(-3, 7); if (n % m === 0 || b ** m > 130 || b ** abs(n) > 250) return null; return { expr: lg(b ** m, n > 0 ? b ** n : `1/${b ** -n}`), ans: rat(n, m), wrong: [rat(m, n), rat(-n, m), n, rat(n + 1, m), n * m], how: `밑과 진수를 ${b}의 거듭제곱으로: ${num(n)}/${m}` }; }),
  T('kb', 8, () => { const [a, b] = shuffle([2, 3, 5, 7]), m = ri(1, 2), n = ri(1, 4); if (a ** n > 130 || b ** m > 50 || m * n === 1) return null; return { expr: `${lg(a, b ** m)} × ${lg(b, a ** n)}`, ans: m * n, wrong: [m + n, m * n + 1, rat(1, m * n), n + 3], how: `밑을 같게: ${m > 1 ? `${m} × ` : ''}${n} (약분)` }; }),
  T('kc', 10, () => { const [a, b, c] = shuffle([2, 3, 5, 7]), n = ri(1, 4); if (a ** n > 130) return null; return { expr: `${lg(a, b)} × ${lg(b, c)} × ${lg(c, a ** n)}`, ans: n, wrong: [n + 1, n + 2, rat(1, n), n - 1], how: `차례로 약분하면 ${lg(a, a ** n)}` }; }),
  T('kd', 9, () => { const [N, m, n, s] = pick(LOGSUM.filter((x) => x[0] !== 10)); return { expr: `1/(${lg(m, N)}) + 1/(${lg(n, N)})`, ans: s, wrong: [rat(1, s), s + 1, s + 2, s - 1, rat(s, 2)], how: `${lg(N, m)} + ${lg(N, n)} = ${lg(N, m * n)}` }; }),
  T('ke', 8, () => { const b = pick([2, 3, 5]), m = ri(2, 3), c = pick([2, 3, 5, 6, 7]); if (b === c || c ** m > 130) return null; return { expr: `${b ** m}^{${lg(b, c)}}`, ans: c ** m, wrong: [c, c * m, b ** m * c, c ** (m + 1)], how: `${c}^{${lg(b, b ** m)}} = ${c}${pw(m)}` }; }),
  T('kf', 9, () => { const i = ri(0, 3), j = ri(0, 2), five = ri(0, 1), N = 2 ** i * 3 ** j * 5 ** five; if (i + j + five < 2 || (five && i)) return null; const A = ab3(i - five, j, five); return { given: 'log 2 = a, log 3 = b일 때', expr: `log ${N}`, ans: A, wrong: [ab3(j, i, five), ab3(i + five, j, five), ab3(i - five, j + 1, five), ab3(i + 1, j, five), { t: `${i || j}ab`, v: (i || j) * L2 * L3 }], how: five ? 'log 5 = 1 − log 2' : `${N} = ${[i && `2${i > 1 ? pw(i) : ''}`, j && `3${j > 1 ? pw(j) : ''}`].filter(Boolean).join(' × ')}` }; }),
  T('kg', 9, () => { const i = ri(0, 3), j = ri(0, 2), N = 2 ** i * 3 ** j; if (!j || i + j < 2 || !i) return null; const fr2 = (x, y, z) => ({ t: `(${ab3(x, y).t})/${z}`, v: (x * L2 + y * L3) / (z === 'a' ? L2 : L3) }), two = coin(); return { given: 'log 2 = a, log 3 = b일 때', expr: lg(two ? 2 : 3, N), ans: fr2(i, j, two ? 'a' : 'b'), wrong: [fr2(i, j, two ? 'b' : 'a'), fr2(j, i, two ? 'a' : 'b'), fr2(j, i, two ? 'b' : 'a'), fr2(i + 1, j, two ? 'a' : 'b')], how: `log ${N}을 log ${two ? 2 : 3}으로 나눔`.replace('log 2으로', 'log 2로').replace(/([2459])을/, '$1를') }; }),
];
// 삼각함수: k × π/12
const sin2 = (k) => { k = ((k % 24) + 24) % 24; const s = k > 12 ? -1 : 1, r = k % 12, q = { 0: 0, 2: 1, 3: 2, 4: 3, 6: 4, 8: 3, 9: 2, 10: 1 }[r]; return [s, q]; };   // sin = s√q / 2
const sinV = (k) => { const [s, q] = sin2(k); return q ? root(s, q, 2) : 0; };
const tanV = (k) => { const [a, p] = sin2(k), [b, q] = sin2(k + 6); return q ? (p ? root(a * b, p * q, q) : 0) : null; };
const ANG = [2, 3, 4, 8, 9, 10, 14, 15, 16, 20, 21, 22];
const half = [rat(1, 2), root(1, 2, 2), root(1, 3, 2), rat(-1, 2), root(-1, 2, 2), root(-1, 3, 2)];
const SPECIAL = [
  T('la', 6, () => { const k = pick(ANG), c = coin(), v = sinV(c ? k + 6 : k); return { expr: `${c ? 'cos' : 'sin'} ${pie(k, 12).t}`, ans: v, wrong: [sinV(c ? k + 18 : k + 12), sinV(c ? k : k + 6), ...shuffle(half)], how: `기준 각 ${pie([2, 3, 4][[2, 3, 4].findIndex((r) => [r, 12 - r, 12 + r, 24 - r].includes(k))], 12).t}, 제${Math.floor(k / 6) + 1}사분면` }; }),
  T('lt', 7, () => { const k = pick(ANG); return { expr: `tan ${pie(k, 12).t}`, ans: tanV(k), wrong: [tanV(-k), tanV(6 - k), tanV(k - 6), 1, -1], how: `기준 각 ${pie([2, 3, 4][[2, 3, 4].findIndex((r) => [r, 12 - r, 12 + r, 24 - r].includes(k))], 12).t}, 제${Math.floor(k / 6) + 1}사분면` }; }),
  T('lb', 5, () => { const d = pick([30, 45, 60, 120, 135, 150, 210, 225, 240, 270, 300, 315, 330, 15, 75, 105, 72, 36]), v = pie(d, 180), up = pick([pie(d + 15, 180), pie(d + 30, 180)]); return { expr: `${d}°`, ask: '호도법으로 나타내면?', ans: v, wrong: [pie(d + 30, 180), pie(abs(d - 30) || 60, 180), pie(d, 360), up], how: `${d} × π/180` }; }),
  T('lc', 9, () => { const a = pick(ANG), b = pick(ANG), [s, p] = sin2(a), [t, q] = sin2(b + 6), v = root(s * t, p * q, 4); return { expr: `sin ${pie(a, 12).t} × cos ${pie(b, 12).t}`, ans: v, wrong: [root(-s * t, p * q, 4), root(s * t, p * q, 2), rat(s * t, 4), root(s * t, 3, 4), root(-s * t, 3, 4), rat(3 * s * t, 4)], how: `${typeof sinV(a) === 'number' ? num(sinV(a)) : sinV(a).t} × ${s2(sinV(b + 6))}` }; }),
];
function s2(v) { return typeof v === 'number' ? par(v) : v.v < 0 ? `(${v.t})` : v.t; }
const TURN = [['π/2 + θ', (t) => Math.PI / 2 + t], ['π/2 − θ', (t) => Math.PI / 2 - t], ['π − θ', (t) => Math.PI - t], ['π + θ', (t) => Math.PI + t], ['−θ', (t) => -t], ['2π − θ', (t) => 2 * Math.PI - t], ['3π/2 + θ', (t) => 1.5 * Math.PI + t], ['3π/2 − θ', (t) => 1.5 * Math.PI - t]];
const TRANS = [
  T('ma', 5, () => { const [t, f] = pick(TURN), fn = pick(['sin', 'cos']), v = Math[fn](f(0.4)), O = [['sin θ', Math.sin(0.4)], ['−sin θ', -Math.sin(0.4)], ['cos θ', Math.cos(0.4)], ['−cos θ', -Math.cos(0.4)]], a = O.find((o) => abs(o[1] - v) < 1e-9); return { expr: `${fn}(${t})`, ask: '간단히 하면?', ans: raw(a[0]), wrong: O.filter((o) => o !== a).map((o) => raw(o[0])), how: `θ를 작은 예각으로 보고 사분면의 부호를 정함` }; }),
  T('mt', 5, () => { const [t, f] = pick(TURN), v = Math.tan(f(0.4)), k = Math.tan(0.4), O = [['tan θ', k], ['−tan θ', -k], ['1/(tan θ)', 1 / k], ['−1/(tan θ)', -1 / k]], a = O.find((o) => abs(o[1] - v) < 1e-9); return { expr: `tan(${t})`, ask: '간단히 하면?', ans: raw(a[0]), wrong: O.filter((o) => o !== a).map((o) => raw(o[0])), how: t.includes('/2') ? 'π/2, 3π/2가 들어 있으면 역수 꼴' : '주기가 π, 홀함수' }; }),
  T('mb', 11, () => { const r = pick([3, 3, 4, 5, 5, 13]), p = r === 13 ? pick([5, 12]) : ri(1, r - 1), z = ri(1, 4), o = r * r - p * p, S = z < 3 ? 1 : -1, K = z === 1 || z === 4 ? 1 : -1, gs = coin(), tn = Math.random() < 0.4; if (gcd(p, r) > 1) return null; const sg = gs ? S : K, ot = gs ? K : S; const ans = tn ? (gs ? root(S * K * p, o, o) : root(S * K, o, p)) : root(ot, o, r); return { given: `θ가 제${z}사분면의 각이고 ${gs ? 'sin' : 'cos'} θ = ${rat(sg * p, r).t}일 때`, expr: tn ? 'tan θ' : gs ? 'cos θ' : 'sin θ', ans, wrong: [tn ? (gs ? root(-S * K * p, o, o) : root(-S * K, o, p)) : root(-ot, o, r), tn ? root(ot, o, r) : rat(ot * (r - p), r), tn ? (gs ? root(S * K, o, p) : root(S * K * p, o, o)) : root(ot, o, p), rat(ot * p, r)], how: `sin² θ + cos² θ = 1, 제${z}사분면의 부호` }; }),
  T('mc', 10, () => { const q = ri(2, 5), p = nz(-6, 6); if (gcd(p, q) > 1 || p * p >= 2 * q * q) return null; const m = coin(); const v = m ? rat(q * q - p * p, 2 * q * q) : rat(p * p - q * q, 2 * q * q); return { given: `sin θ ${m ? '−' : '+'} cos θ = ${rat(p, q).t || num(p)}일 때`, expr: 'sin θ cos θ', ans: v, wrong: [m ? rat(p * p - q * q, 2 * q * q) : rat(q * q - p * p, 2 * q * q), rat(p * p - q * q, q * q), rat(p * p + q * q, 2 * q * q), rat(p * p, 2 * q * q)], how: `제곱하면 1 ${m ? '−' : '+'} 2sin θ cos θ = ${p * p}/${q * q}` }; }),
  T('md', 9, () => { const q = ri(2, 6), p = ri(1, q - 1), s = coin(); if (gcd(p, q) > 1) return null; return { given: `${s ? 'sin' : 'cos'} θ = ${p}/${q}일 때`, expr: 'cos² θ − sin² θ', ans: rat(s ? q * q - 2 * p * p : 2 * p * p - q * q, q * q), wrong: [rat(s ? 2 * p * p - q * q : q * q - 2 * p * p, q * q), rat(q * q - p * p, q * q), rat(q - 2 * p, q), rat(p * p, q * q)], how: s ? `1 − 2sin² θ` : `2cos² θ − 1` }; }),
];
const WAVE = [
  T('na', 6, () => { const f = pick(['sin', 'cos', 'tan']), b = ri(2, 6), inv = Math.random() < 0.35, a = ri(1, 5), c = ri(-3, 3), w = f === 'tan' ? 1 : 2, ans = inv ? pie(w * b) : pie(w, b); return { expr: `y = ${a > 1 ? a : ''}${f} ${inv ? `x/${b}` : `${b}x`}${cst(c)}`, ask: '주기는?', ans, wrong: [inv ? pie(3 - w > 1 ? 2 * b : b) : pie(3 - w, b), inv ? pie(w, b) : pie(w * b), pie(w), pie(b)], how: `${w > 1 ? '2π' : 'π'}를 x의 계수 ${inv ? `1/${b}` : b}${ro(inv ? 1 : b)} 나눔` }; }),
  T('nb', 6, () => { const f = pick(['sin', 'cos']), a = nz(-6, 6), b = ri(2, 5), c = nz(-6, 6), mx = coin(), A = abs(a); return { expr: `y = ${lead(a, f)} ${b}x${cst(c)}`, ask: mx ? '최댓값은?' : '최솟값은?', ans: mx ? A + c : c - A, wrong: [mx ? c - A : A + c, A, mx ? A - c : -A - c, b + c, A * b + c], how: `${num(c)} ${mx ? '+' : '−'} |${num(a)}|` }; }),
  T('nc', 11, () => { const f = pick(['sin', 'cos']), c = f === 'cos', q = pick([1, 2, 3]), s = coin() ? 1 : -1, sols = ANG.filter((k) => { const [z, u] = sin2(c ? k + 6 : k); return z === s && u === q; }), S = sols[0] + sols[1]; return { given: '0 ≤ x < 2π일 때', expr: `${f} x = ${root(s, q, 2).t}`, ask: '모든 해의 합은?', ans: pie(S, 12), wrong: [pie(S === 24 ? 12 : 24, 12), pie(sols[0], 12), pie(sols[1], 12), pie(S + 12, 12)], how: `x = ${pie(sols[0], 12).t}, ${pie(sols[1], 12).t}` }; }),
];
const DEG = { 30: 1, 45: 2, 60: 3, 120: 3, 135: 2, 150: 1 };
const LAW = [
  T('oa', 12, () => { const b = ri(2, 8), c = ri(2, 8), A = pick([60, 120]), u = b * b + c * c, k = A === 60 ? -1 : 1; if (b === c && A === 60) return null; return { given: `삼각형 ABC에서 AB = ${c}, AC = ${b}, A = ${A}°일 때`, ask: '선분 BC의 길이는?', ans: root(1, u + k * b * c), wrong: [root(1, u - k * b * c), root(1, u), root(1, u + 2 * b * c), u + k * b * c], how: `BC² = ${c * c} + ${b * b} ${k < 0 ? '−' : '+'} ${b * c}` }; }),
  T('ob', 13, () => { const a = ri(2, 8), b = ri(2, 8), c = ri(2, 8), n = b * b + c * c - a * a; if (a >= b + c || b >= a + c || c >= a + b || !n || (a === b && b === c)) return null; return { given: `a = ${a}, b = ${b}, c = ${c}인 삼각형 ABC에서`, expr: 'cos A', ans: rat(n, 2 * b * c), wrong: [rat(-n, 2 * b * c), rat(n, b * c), rat(a * a + c * c - b * b, 2 * a * c), rat(a * a + b * b - c * c, 2 * a * b)], how: `(${b}² + ${c}² − ${a}²)/(2 × ${b} × ${c})` }; }),
  T('oc', 10, () => { const a = ri(1, 12), A = pick(Object.keys(DEG)), p = DEG[A]; return { given: `삼각형 ABC에서 BC = ${a}, A = ${A}°일 때`, ask: '외접원의 반지름의 길이는?', ans: root(a, p, p), wrong: [root(2 * a, p, p), root(a, p, 2), rat(a, 2), root(a, p, 1), 3 * a], how: `BC/(sin A) = 2R` }; }),
  T('od', 9, () => { const b = ri(2, 10), c = ri(2, 10), A = pick(Object.keys(DEG)), p = DEG[A]; return { given: `삼각형 ABC에서 AB = ${c}, AC = ${b}, A = ${A}°일 때`, ask: '삼각형 ABC의 넓이는?', ans: root(b * c, p, 4), wrong: [root(b * c, p, 2), root(b * c, 4 - p, 4), root(b * c, 2, 4), rat(b * c, 2)], how: `1/2 × ${c} × ${b} × sin ${A}°` }; }),
  T('oe', 8, () => { const r = ri(2, 9), q = pick([2, 3, 4, 5, 6]), p = ri(1, q - 1), ar = coin(); if (gcd(p, q) > 1) return null; const L = pie(r * p, q), S = pie(r * r * p, 2 * q); return { given: `반지름의 길이가 ${r}, 중심각의 크기가 ${pie(p, q).t}인 부채꼴`, ask: ar ? '넓이는?' : '호의 길이는?', ans: ar ? S : L, wrong: [ar ? L : S, ar ? pie(r * r * p, q) : pie(r * p, 2 * q), ar ? pie(r * p, 2 * q) : pie(2 * r * p, q)], how: ar ? '1/2 × r² × θ' : 'r × θ' }; }),
];
// 수열
const AN = '{aₙ}';
const ARITH = [
  T('pa', 7, () => { const a = nz(-9, 12), d = nz(-5, 7), n = ri(6, 21); return { given: `첫째항이 ${num(a)}, 공차가 ${num(d)}인 등차수열 ${AN}에서`, expr: `a${sb(n)}`, ans: a + (n - 1) * d, wrong: [a + n * d, a + (n - 2) * d, a * n + d, d + (n - 1) * a], how: `${num(a)} + ${n - 1} × ${par(d)}` }; }),
  T('pb', 8, () => { const m = ri(2, 6), g = ri(2, 6), d = nz(-6, 7), x = ri(-9, 12); return { given: `등차수열 ${AN}에서 a${sb(m)} = ${num(x)}, a${sb(m + g)} = ${num(x + g * d)}일 때`, ask: '공차는?', ans: d, wrong: [-d, d + 1, d - 1, g * d], how: `(${num(x + g * d)} − ${par(x)}) ÷ ${g}` }; }),
  T('pc', 11, () => { const a = nz(-6, 9), d = nz(-4, 5), n = pick([5, 8, 10, 12, 20]), S = n * (2 * a + (n - 1) * d) / 2; if (abs(S) > 700) return null; return { given: `첫째항이 ${num(a)}, 공차가 ${num(d)}인 등차수열의`, ask: `첫째항부터 제${n}항까지의 합은?`, ans: S, wrong: [n * (2 * a + n * d) / 2, 2 * S, n * (a + (n - 1) * d), S + n], how: `${n} × (${num(a)} + ${par(a + (n - 1) * d)}) ÷ 2` }; }),
  T('pd', 6, () => { const m = ri(1, 6), g = ri(1, 5), v = nz(-10, 15), t = coin(); return { given: `등차수열 ${AN}에서 a${sb(m)}${t ? ` + a${sb(m + g)}` : ''} + a${sb(m + 2 * g)} = ${num(t ? 3 * v : 2 * v)}일 때`, expr: `a${sb(m + g)}`, ans: v, wrong: [t ? 3 * v : 2 * v, v + 1, -v, t ? rat(3 * v, 2) : rat(2 * v, 3)], how: `가운데 항의 ${t ? 3 : 2}배` }; }),
  T('pe', 8, () => { const a = ri(1, 3), b = nz(-5, 6), k = ri(3, 12), S = (n) => a * n * n + b * n; return { given: `수열 ${AN}의 첫째항부터 제n항까지의 합이 Sₙ = ${vx(polyT([a, b, 0]), 'n')}일 때`, expr: `a${sb(k)}`, ans: S(k) - S(k - 1), wrong: [S(k), 2 * a * k + b, S(k + 1) - S(k), a * k + b], how: `S${sb(k)} − S${sb(k - 1)} = ${num(S(k))} − ${par(S(k - 1))}` }; }),
];
const GEOM = [
  T('qa', 7, () => { const a = nz(-3, 5), r = pick([2, 3, -2, -3]), n = ri(3, 7), v = a * r ** (n - 1); if (abs(v) > 400) return null; return { given: `첫째항이 ${num(a)}, 공비가 ${num(r)}인 등비수열 ${AN}에서`, expr: `a${sb(n)}`, ans: v, wrong: [v * r, v / r, -v, a * r * (n - 1)], how: `${num(a)} × ${par(r)}${pw(n - 1)}` }; }),
  T('qb', 8, () => { const m = ri(1, 4), g = ri(2, 4), r = ri(2, 4), x = pick([1, 2, 3, 5, -2]); if (abs(x * r ** g) > 330) return null; return { given: `공비가 양수인 등비수열 ${AN}에서 a${sb(m)} = ${num(x)}, a${sb(m + g)} = ${num(x * r ** g)}일 때`, ask: '공비는?', pos: 1, ans: r, wrong: [r ** g, r + 1, r - 1, rat(1, r), g * r], how: `r${pw(g)} = ${r ** g}` }; }),
  T('qc', 6, () => { const m = ri(1, 5), g = ri(1, 4), v = ri(2, 12); return { given: `모든 항이 양수인 등비수열 ${AN}에서 a${sb(m)} × a${sb(m + 2 * g)} = ${v * v}일 때`, expr: `a${sb(m + g)}`, pos: 1, ans: v, wrong: [v * v, rat(v * v, 2), 2 * v, v + 2], how: `가운데 항의 제곱 = ${v * v}` }; }),
  T('qd', 11, () => { const a = ri(1, 4), r = pick([2, 3, -2]), n = ri(4, r === 2 ? 8 : 5), S = a * (r ** n - 1) / (r - 1); if (abs(S) > 600) return null; return { given: `첫째항이 ${a}, 공비가 ${num(r)}인 등비수열의`, ask: `첫째항부터 제${n}항까지의 합은?`, ans: S, wrong: [a * r ** n, S + a, a * (r ** (n - 1) - 1) / (r - 1), S * (r - 1), a * r ** (n - 1)], how: `${a}(${par(r)}${pw(n)} − 1)/(${num(r)} − 1)`.replace(/^1\(/, '(') }; }),
];
const SG = (lo, hi, body) => `Σ_{k=${lo}}^{${hi}} ${body}`;
const SIG = [
  T('ra', 10, () => { const a = ri(1, 6), b = nz(-7, 7), n = pick([5, 6, 8, 9, 10, 12, 15, 20]), s = n * (n + 1) / 2; return { expr: SG(1, n, `(${vx(polyT([a, b]), 'k')})`), ans: a * s + b * n, wrong: [a * s + b, a * n * (n + 1) + b * n, a * s - b * n, a * n + b], how: `${a > 1 ? `${a} × ` : ''}${s}${plus(b * n)}` }; }),
  T('rb', 9, () => { const n = ri(4, 12), c = ri(0, 3), s = n * (n + 1) * (2 * n + 1) / 6; return { expr: SG(1, n, c ? `(k² + ${c})` : 'k²'), ans: s + c * n, wrong: [c ? s + c : (n * (n + 1) / 2) ** 2, n * (n + 1) * (2 * n + 1) / 3 + c * n, s - n + c * n, n * (n + 1) / 2 + c * n, s + (c + 1) * n], how: `${n} × ${n + 1} × ${2 * n + 1} ÷ 6${c ? ` + ${c * n}` : ''}` }; }),
  T('rc', 10, () => { const n = ri(5, 25), m = coin() ? 1 : 2; return m === 1 ? { expr: SG(1, n, '1/{k(k + 1)}'), ans: rat(n, n + 1), wrong: [rat(n - 1, n), rat(1, n + 1), rat(n + 1, n + 2), rat(n, 2 * n + 2)], how: `1 − 1/${n + 1}` } : { expr: SG(1, n, '1/{(k + 1)(k + 2)}'), ans: rat(n, 2 * (n + 2)), wrong: [rat(n, n + 2), rat(n + 1, n + 2), rat(n - 1, 2 * (n + 1)), rat(1, n + 2)], how: `1/2 − 1/${n + 2}` }; }),
  T('rd', 9, () => { const b = pick([2, 3]), n = ri(4, b === 2 ? 8 : 5), z = coin() ? 1 : 0, S = (b ** (n + z) - b ** z) / (b - 1); return { expr: SG(1, n, `${b}^{${z ? 'k' : 'k − 1'}}`), ans: S, wrong: [b ** n, S + 1, b ** (n + z), S - b ** (n + z - 1), S + b], how: `첫째항 ${b ** z}, 공비 ${b}, 항 ${n}개` }; }),
  T('re', 9, () => { const n = pick([5, 8, 10, 12, 20]), A = nz(-10, 20), p = ri(2, 5), q = nz(-4, 5); return { given: `${SG(1, n, 'aₖ')} = ${num(A)}일 때`, expr: SG(1, n, `(${p}aₖ${plus(q)})`), ans: p * A + q * n, wrong: [p * A + q, p * A - q * n, A + q * n, p * (A + q)], how: `${p} × ${par(A)}${plus(q * n)}` }; }),
];
// 함수의 극한
const LZ = [
  T('sa', 8, () => { const a = nz(-4, 5), b = ri(-6, 6); if (a === b || !b || a === -b && coin()) return null; return { expr: `lim_{x→${num(a)}} (${polyT([1, -a - b, a * b])})/(${xm(a)})`, ans: a - b, wrong: [a + b, b - a, 0, a, -a - b], how: `약분하면 ${xm(b)}, x = ${num(a)} 대입` }; }),
  T('sb', 11, () => { const a = nz(-3, 4), b = nz(-5, 5), c = nz(-5, 5); if (new Set([a, b, c]).size < 3 || a + c === 0 && coin()) return null; return { expr: `lim_{x→${num(a)}} (${polyT([1, -a - b, a * b])})/(${polyT([1, -a - c, a * c])})`, ans: rat(a - b, a - c), wrong: [rat(a - c, a - b), rat(b, c), rat(a + b, (a + c) || 1), 1, rat(b - a, a - c)], how: `(${xm(b)})/(${xm(c)})에 x = ${num(a)} 대입` }; }),
  T('sc', 11, () => { const m = ri(2, 6), c = nz(-4, 8), k = m * m - c, up = coin(); if (!k || abs(k) > 30) return null; const R = `√(x${plus(k)}) − ${m}`; return { expr: `lim_{x→${num(c)}} ${up ? `(${R})/(${xm(c)})` : `(${xm(c)})/(${R})`}`, ans: up ? rat(1, 2 * m) : 2 * m, wrong: up ? [rat(1, m), 2 * m, 0, rat(1, 4 * m)] : [m, rat(1, 2 * m), 0, 4 * m], how: `유리화하면 ${up ? `1/(√(x${plus(k)}) + ${m})` : `√(x${plus(k)}) + ${m}`}` }; }),
  T('sd', 12, () => { const c = nz(-3, 4), d = nz(-6, 6), L = c - d, wh = coin(); if (!L || c === -d) return null; return { given: `lim_{x→${num(c)}} (x² + ax + b)/(${xm(c)}) = ${num(L)}일 때`, ask: `상수 ${wh ? 'a' : 'b'}의 값은?`, ans: wh ? -c - d : c * d, wrong: wh ? [c + d, c * d, L, -c + d] : [-c * d, -c - d, c * (c - L) + L, L], how: `분자 = (${xm(c)})(${xm(d)})` }; }),
];
const LI = [
  T('ta', 6, () => { const a = nz(-9, 9), d = nz(-6, 6), low = Math.random() < 0.2, n = low ? [a, nz(-9, 9)] : [a, nz(-9, 9), ri(-9, 9)], q = [d, ri(-9, 9), nz(-9, 9)]; return { expr: `lim_{x→∞} (${polyT(n)})/(${polyT(q)})`, ans: low ? 0 : rat(a, d), wrong: [low ? rat(a, d) : 0, rat(d, a), rat(n[n.length - 1] || 1, q[2]), rat(-a, d), 1], how: low ? '분모의 차수가 더 큼' : '최고차항의 계수의 비' }; }),
  T('tb', 9, () => { const a = nz(-10, 10), b = coin() ? nz(-10, 10) : 0; if (a === b) return null; return { expr: `lim_{x→∞} {√(x²${term(a, 'x')}) − ${b ? `√(x²${term(b, 'x')})` : 'x'}}`, ans: rat(a - b, 2), wrong: [a - b, rat(b - a, 2), 0, rat(a + b || 1, 2), rat(a - b, 4)], how: `유리화하면 ${b ? `${lead(a - b, 'x')}/(2x)` : `${lead(a, 'x')}/(2x)`} 꼴` }; }),
  T('tc', 8, () => { const a = nz(-9, 9), b = nz(-9, 9), c = nz(-9, 9), d = ri(0, 4), k = ri(1, 3); return { expr: `lim_{x→∞} (${polyT([a, b])})/(√(${polyT([k * k, 0, c])})${d ? ` + ${lead(d, 'x')}` : ''})`, ans: rat(a, k + d), wrong: [rat(a, k * k + d), rat(a, d || k + 1), 0, rat(-a, k + d), rat(k + d, a)], how: `x로 나누면 ${num(a)}/(${k}${d ? ` + ${d}` : ''})` }; }),
];
// 미분
const dif = (c) => c.slice(0, -1).map((k, i) => k * (c.length - 1 - i));
const DER = [
  T('ua', 9, () => { const c = [nz(-2, 3), ri(-5, 5), ri(-7, 7), ri(-9, 9)], k = pick([-2, -1, 1, 2, 3]), f = polyF(c), v = polyF(dif(c))(k); if (abs(v) > 60 || (!c[1] && !c[2])) return null; return { given: `f(x) = ${polyT(c)}일 때`, expr: `f′(${num(k)})`, ans: v, wrong: [f(k), polyF(dif(c))(-k), v + c[3], v - c[2]], how: `f′(x) = ${polyT(dif(c))}` }; }),
  T('ub', 12, () => { const p = [1, ri(-3, 3), nz(-4, 4)], q = [ri(1, 3), nz(-5, 5)], k = pick([-1, 0, 1, 2]), P1 = polyF(p)(k), Q1 = polyF(q)(k), dp = polyF(dif(p))(k), v = dp * Q1 + P1 * q[0]; if (abs(v) > 50) return null; return { given: `f(x) = (${polyT(p)})(${polyT(q)})일 때`, expr: `f′(${num(k)})`, ans: v, wrong: [dp * q[0], dp * Q1 - P1 * q[0], P1 * Q1, dp * Q1], how: `${par(dp)} × ${par(Q1)} + ${par(P1)} × ${q[0]}` }; }),
  T('uc', 7, () => { const a = nz(-3, 5), D = nz(-6, 8), k = ri(1, 5), j = ri(0, 3), h = (z) => (z === 1 ? 'h' : `${z}h`); if (k === 1 && !j) return null; return { given: `다항함수 f(x)에 대하여 f′(${num(a)}) = ${num(D)}일 때`, expr: `lim_{h→0} {f(${num(a)} + ${h(k)}) − f(${num(a)}${j ? ` − ${h(j)}` : ''})}/h`, ans: (k + j) * D, wrong: [D, j ? (k - j) * D : rat(D, k), k * D, k + j + D, -(k + j) * D], how: `${k + j} × f′(${num(a)})` }; }),
  T('ud', 12, () => { const c = [1, ri(-3, 3), ri(-4, 4), ri(-6, 6)], t = pick([-2, -1, 1, 2]), f = polyF(c)(t), m = polyF(dif(c))(t), v = f - t * m; if (abs(v) > 40 || !m) return null; return { given: `곡선 y = ${polyT(c)} 위의 점 ${pt(t, f)}에서의 접선`, ask: '접선의 y절편은?', ans: v, wrong: [f + t * m, m, f, -v], how: `기울기 ${num(m)}, ${num(f)} − ${par(m)} × ${par(t)}` }; }),
  T('ue', 9, () => { const a = ri(1, 4), D = nz(-9, 12); return { given: `다항함수 f(x)에 대하여 f′(${a}) = ${num(D)}일 때`, expr: `lim_{x→${a}} {f(x) − f(${a})}/(x² − ${a * a})`, ans: rat(D, 2 * a), wrong: [D, 2 * a * D, rat(D, a), rat(D, a * a), rat(2 * a, D)], how: `f′(${a}) × 1/(x + ${a})` }; }),
];
const EXT = [
  T('xa', 12, () => { const p = ri(1, 3), h = ri(-3, 3), c = ri(-9, 9), mx = coin(), co = [1, -3 * h, 3 * h * h - 3 * p * p, -(h ** 3) + 3 * p * p * h + c]; if (co.some((x) => abs(x) > 30)) return null; const v = c + (mx ? 1 : -1) * 2 * p ** 3; return { given: `f(x) = ${polyT(co)}일 때`, ask: mx ? '극댓값은?' : '극솟값은?', ans: v, wrong: [c - (mx ? 1 : -1) * 2 * p ** 3, c, mx ? h - p : h + p, v + (mx ? 4 : -4), co[3]], how: `f′(x) = 0의 해 x = ${num(h - p)}, ${num(h + p)}` }; }),
  T('xb', 9, () => { const a = ri(-4, 5), b = a + 3 * nz(-3, 3), v = (a + 2 * b) / 3; if (!a || !b) return null; return { expr: `f(x) = (${xm(a)})²(${xm(b)})`, ask: `x = ${num(a)} 말고 극값을 갖는 x의 값은?`, ans: v, wrong: [(2 * a + b) / 3, rat(a + b, 2), b, (4 * b - a) / 3], how: `${num(a)}에서 ${num(b)}까지 2 : 1로 나눈 점` }; }),
  T('xc', 9, () => { const k = ri(1, 4), a = ri(-3, 3), d = ri(1, 4), v = rat(k * d ** 3, 2); return { given: `최고차항의 계수가 ${k}인 삼차함수 f(x)가 x = ${num(a)}, x = ${num(a + d)}에서 극값을 가질 때`, ask: '극댓값과 극솟값의 차는?', ans: v, wrong: [k * d ** 3, rat(k * d ** 3, 6), rat(k * d ** 3, 4), rat(3 * k * d ** 3, 2)], how: `${k} × ${d}³ ÷ 2` }; }),
  T('xd', 9, () => { const a = ri(-6, 6), t = nz(-3, 3), v = -a - 2 * t; if (v === t) return null; return { given: `곡선 y = ${polyT([1, a, ri(-5, 5), ri(-5, 5)])} 위의 x = ${num(t)}인 점에서의 접선`, ask: '곡선과 다시 만나는 점의 x좌표는?', ans: v, wrong: [a + 2 * t, a - 2 * t, -a - t, -v, -2 * t], how: `${num(t)} + ${par(t)} + p = ${num(-a)}` }; }),
  T('xe', 10, () => { const a = ri(-3, 2), d = pick([2, 4, 2, 1, 3]), k = ri(1, 3), b = a + d; if (!a || !b) return null; return { expr: `f(x) = ${k > 1 ? k : ''}(${xm(a)})²(${xm(b)})²`, ask: '극댓값은?', ans: rat(k * d ** 4, 16), wrong: [rat(k * d ** 4, 8), rat(k * d * d, 4), k * d ** 4, 0, rat(k * d ** 4, 4)], how: `한가운데 x = ${s2(rat(a + b, 2)).replace(/[()]/g, '')}에서 극대` }; }),
];
// 적분
const IT = (a, b, f) => `∫_{${num(a)}}^{${num(b)}} ${f} dx`;
const prim = (c) => [...c.map((k, i) => k / (c.length - i)), 0];
const INT = [
  T('ya', 10, () => { const c = [3 * ri(0, 2), 2 * ri(-4, 4), ri(-5, 5)], a = ri(-2, 1), b = a + ri(1, 3), F1 = polyF(prim(c)); if (c.filter(Boolean).length < 2) return null; const v = F1(b) - F1(a); if (abs(v) > 50 || a === -b) return null; return { expr: IT(a, b, `(${polyT(c)})`), ans: Math.round(v), wrong: [F1(b) + F1(a), polyF(c)(b) - polyF(c)(a), F1(b), -v].map(Math.round), how: `${polyT(prim(c).map((x) => Math.round(x)))}에 ${num(b)}, ${num(a)} 대입` }; }),
  T('yb', 9, () => { const a = ri(1, 3), c = [nz(-5, 5), 3 * nz(-2, 3), nz(-7, 7), nz(-5, 6)], v = 2 * (c[1] / 3 * a ** 3 + c[3] * a); return { expr: IT(-a, a, `(${polyT(c)})`), ans: v, wrong: [v / 2, 0, 2 * c[3] * a, 2 * (c[1] * a ** 3 + c[3] * a), -v], how: `짝수차만 남음: 2(${polyT([c[1] / 3 * a ** 3])}${plus(c[3] * a)})` }; }),
  T('yc', 10, () => { const c = ri(1, 4), b = c + ri(1, 4), k = ri(1, 2); return { expr: IT(0, b, `|${k > 1 ? `2x − ${2 * c}` : `x − ${c}`}|`), ans: rat(k * (c * c + (b - c) ** 2), 2), wrong: [rat(k * abs((b - c) ** 2 - c * c), 2), k * (c * c + (b - c) ** 2), rat(k * (b - c) ** 2, 2), rat(k * b * b, 2)], how: `삼각형 두 개의 넓이의 합` }; }),
  T('yd', 6, () => { const c = [nz(-3, 4), nz(-6, 6), ri(-6, 6)], a = ri(-3, 3), k = pick([-2, -1, 1, 2, 3]), v = polyF(c)(k); return { given: `f(x) = ∫_{${num(a)}}^{x} (${vx(polyT(c), 't')}) dt일 때`, expr: `f′(${num(k)})`, ans: v, wrong: [polyF(dif(c))(k), polyF(c)(-k), v - polyF(c)(a), polyF(c)(a)], how: `f′(x) = ${polyT(c)}` }; }),
];
const AREA = [
  T('za', 8, () => { const k = nz(-3, 3), a = ri(-4, 3), d = ri(1, 6), b = a + d; if (abs(k) * d ** 3 > 220) return null; return { expr: `y = ${polyT([k, -k * (a + b), k * a * b])}`, ask: '그래프와 x축으로 둘러싸인 부분의 넓이는?', pos: 1, ans: rat(abs(k) * d ** 3, 6), wrong: [rat(abs(k) * d ** 3, 3), rat(d ** 3, 6 * abs(k)), rat(abs(k) * d ** 3, 12), rat(abs(k) * d ** 3, 2), rat(abs(k) * d * d, 6)], how: `${abs(k)} × ${d}³ ÷ 6` }; }),
  T('zb', 11, () => { const a = ri(-4, 3), d = ri(1, 6), b = a + d, m = nz(-3, 3), n = ri(-4, 4); return { given: `곡선 y = ${polyT([1, -(a + b) + m, a * b + n])}, 직선 y = ${polyT([m, n])}`, ask: '둘러싸인 부분의 넓이는?', pos: 1, ans: rat(d ** 3, 6), wrong: [rat(d ** 3, 3), rat(d ** 3, 12), rat(d ** 3, 2), rat(d * d, 6), d ** 3], how: `만나는 점 x = ${num(a)}, ${num(b)} → ${d}³ ÷ 6` }; }),
  T('zc', 9, () => { const a = ri(-3, 3), d = nz(-4, 4), k = ri(1, 3), b = a + d; if (!a && !b) return null; const s = a ? `(${xm(a)})²` : 'x²', e = b ? `(${xm(b)})` : 'x'; return { expr: `y = ${k > 1 ? k : ''}${b ? s + e : e + s}`, ask: '그래프와 x축으로 둘러싸인 부분의 넓이는?', pos: 1, ans: rat(k * d ** 4, 12), wrong: [rat(k * d ** 4, 6), rat(k * abs(d) ** 3, 12), rat(k * d ** 4, 4), rat(k * abs(d) ** 3, 6), rat(k * d ** 4, 3)], how: `${k} × ${abs(d)}⁴ ÷ 12` }; }),
  T('zd', 10, () => { const k = ri(1, 3), t = ri(-2, 3), d = ri(1, 4); return { given: `곡선 y = ${polyT([k, 0, 0])}, 이 곡선 위의 x = ${num(t)}인 점에서의 접선, 직선 x = ${num(t + d)}`, ask: '둘러싸인 부분의 넓이는?', pos: 1, ans: rat(k * d ** 3, 3), wrong: [rat(k * d ** 3, 6), rat(k * d ** 3, 2), k * d ** 3, rat(k * d * d, 3), rat(k * d ** 3, 12)], how: `${k} × ${d}³ ÷ 3` }; }),
];
// 경우의 수 · 이항정리 · 확률 · 통계
const COUNT = [
  T('ca', 5, () => { const n = ri(4, 10), r = ri(2, n - 1); return { expr: `${sb(n)}C${sb(r)}`, ans: C(n, r), wrong: [C(n, r) * fact(r), C(n, r - 1), C(n - 1, r), C(n + 1, r), n * r], how: `${sb(n)}C${sb(Math.min(r, n - r))}` }; }),
  T('cb', 6, () => { const n = ri(4, 9), r = ri(2, 3), v = C(n, r) * fact(r); return { expr: `${sb(n)}P${sb(r)}`, ans: v, wrong: [C(n, r), n ** r, v - n, C(n - 1, r) * fact(r), n * r], how: Array.from({ length: r }, (_, i) => n - i).join(' × ') }; }),
  T('cc', 8, () => { const n = ri(2, 6), r = ri(2, 7), v = C(n + r - 1, r); if (v > 300) return null; return { expr: `${sb(n)}H${sb(r)}`, ans: v, wrong: [C(n + r, r), C(n + r - 1, r - 1), n ** r, C(n + r - 2, r), n * r], how: `${sb(n + r - 1)}C${sb(r)}` }; }),
  T('cd', 5, () => { const n = ri(2, 6), r = ri(2, 5), v = n ** r; if (n === r || v > 1000) return null; return { expr: `${sb(n)}Π${sb(r)}`, ans: v, wrong: [r ** n, n * r, C(n + r - 1, r), n ** (r - 1), n ** r - n], how: `${n}${pw(r)}` }; }),
  T('ce', 9, () => { const p = ri(2, 4), q = ri(1, 3), r = ri(0, 2), n = p + q + r, v = fact(n) / fact(p) / fact(q) / fact(r); if (v > 500 || n < 4) return null; return { given: [...'a'.repeat(p), ...'b'.repeat(q), ...'c'.repeat(r)].join(', '), ask: '모두 일렬로 나열하는 경우의 수는?', ans: v, wrong: [fact(n) / fact(p), fact(n - 1) / fact(p) / fact(q), v * 2, v / 2, fact(n)].filter(Number.isInteger), how: `${n}!/(${[p, q, r].filter((x) => x > 1).map((x) => `${x}!`).join(' × ')})` }; }),
  T('cf', 9, () => { const n = ri(3, 10), k = ri(3, 4), v = C(n + k - 1, k - 1); if (v > 300) return null; const vs = 'x, y, z, w'.slice(0, k * 3 - 2); return { given: `${vs.replace(/, /g, ' + ')} = ${n}${ro(n) && ''}`, ask: `음이 아닌 정수 ${vs}의 순서쌍의 개수는?`, ans: v, wrong: [C(n - 1, k - 1), C(n + k, k), C(n + k - 2, k - 1), C(n + k - 1, k - 2)], how: `${sb(k)}H${sb(n)} = ${sb(n + k - 1)}C${sb(k - 1)}` }; }),
];
const BINO = [
  T('ba', 10, () => { const n = ri(4, 7), r = ri(1, n - 1), a = pick([1, 1, 2, 3]), b = nz(-3, 3), v = C(n, r) * a ** r * b ** (n - r); if (abs(v) > 700 || (a === 1 && abs(b) === 1)) return null; return { given: '전개식에서', expr: `(${polyT([a, b])})${pw(n)}`, ask: `x${r > 1 ? pw(r) : ''}의 계수는?`, ans: v, wrong: [C(n, r), C(n, r) * a ** (n - r) * b ** r, -v, C(n, r) * a * b, v / b], how: `${sb(n)}C${sb(r)} × ${a > 1 ? `${a}${pw(r)} × ` : ''}${par(b)}${pw(n - r)}` }; }),
  T('bb', 6, () => { const n = ri(4, 9), o = coin(), xs = [...Array(n + 1).keys()].filter((k) => !o || k % 2), one = (k) => `${sb(n)}C${sb(k)}`, v = o ? 2 ** (n - 1) : 2 ** n; return { expr: xs.length > 4 ? `${xs.slice(0, 3).map(one).join(' + ')} + … + ${one(xs[xs.length - 1])}` : xs.map(one).join(' + '), ans: v, wrong: [o ? 2 ** n : 2 ** (n - 1), v - 1, 2 ** (n + 1), n * n, v - 2], how: `2^{${o ? n - 1 : n}}` }; }),
  T('bc', 7, () => { const n = ri(4, 9), r = ri(1, n - 2), v = C(n + 1, r + 1); return { expr: `${sb(n)}C${sb(r)} + ${sb(n)}C${sb(r + 1)}`, ans: v, wrong: [C(n + 1, r), C(2 * n, r) > 300 ? v + n : C(2 * n, r), C(n, r) * 2, v - n, v + 2], how: `${sb(n + 1)}C${sb(r + 1)}` }; }),
  T('bd', 10, () => { const h = ri(2, 3), n = 2 * h, a = nz(-3, 3), v = C(n, h) * a ** h; return { given: '전개식에서', expr: `(x${a < 0 ? ' − ' : ' + '}${abs(a)}/x)${pw(n)}`, ask: '상수항은?', ans: v, wrong: [C(n, h), -v, a ** n, C(n, h - 1) * a ** (h - 1), C(n, h) * a], how: `${sb(n)}C${sb(h)} × ${par(a)}${pw(h)}` }; }),
];
const pf = (p, q) => (typeof rat(p, q) === 'number' ? String(rat(p, q)) : rat(p, q).t);
const PROB = [
  T('sA', 8, () => { const q = pick([6, 8, 10, 12]), a = ri(2, q - 2), b = ri(2, q - 2), i = ri(1, Math.min(a, b)), u = a + b - i; if (u > q || i === a || i === b) return null; const ask = coin(); return ask ? { given: `P(A) = ${pf(a, q)}, P(B) = ${pf(b, q)}, P(A ∩ B) = ${pf(i, q)}일 때`, expr: 'P(A ∪ B)', pos: 1, ans: rat(u, q), wrong: [rat(a + b, q), rat(u - i, q), rat(a * b, q * q), rat(u + 1, q)], how: 'P(A) + P(B) − P(A ∩ B)' } : { given: `P(A) = ${pf(a, q)}, P(B) = ${pf(b, q)}, P(A ∪ B) = ${pf(u, q)}일 때`, expr: 'P(A ∩ B)', pos: 1, ans: rat(i, q), wrong: [rat(a + b, q), rat(a * b, q * q), rat(u, q), rat(i + 1, q)], how: 'P(A) + P(B) − P(A ∪ B)' }; }),
  T('sB', 7, () => { const q = pick([6, 8, 10, 12]), a = ri(2, q - 1), b = ri(2, q - 1), i = ri(1, Math.min(a, b) - 1), sw = coin(); if (a === b || a + b - i > q) return null; return { given: `P(A) = ${pf(a, q)}, P(B) = ${pf(b, q)}, P(A ∩ B) = ${pf(i, q)}일 때`, expr: sw ? 'P(B|A)' : 'P(A|B)', pos: 1, ans: rat(i, sw ? a : b), wrong: [rat(i, sw ? b : a), rat(i * (sw ? a : b), q * q), rat(i, q), rat(b, a)], how: `P(A ∩ B)를 ${sw ? 'P(A)' : 'P(B)'}로 나눔` }; }),
  T('sC', 8, () => { const p = ri(2, 6), q = ri(2, 6), a = ri(1, p - 1), b = ri(1, q - 1), u = coin(); if (gcd(a, p) > 1 || gcd(b, q) > 1) return null; const I = rat(a * b, p * q), U = rat(a * q + b * p - a * b, p * q); return { given: `두 사건 A, B가 서로 독립이고 P(A) = ${a}/${p}, P(B) = ${b}/${q}일 때`, expr: u ? 'P(A ∪ B)' : 'P(A ∩ B)', pos: 1, ans: u ? U : I, wrong: [u ? I : U, rat(a * q + b * p, p * q), rat((p - a) * (q - b), p * q), rat(a + b, p + q)], how: `P(A ∩ B) = P(A)P(B) = ${pf(a * b, p * q)}` }; }),
];
const STAT = [
  T('sD', 7, () => { const q = pick([2, 3, 4, 5, 6]), p = ri(1, q - 1), n = q * q * ri(1, 6), E = n * p / q, V = E * (q - p) / q, v = coin(); if (gcd(p, q) > 1 || n < 9 || n > 180) return null; return { given: `확률변수 X가 이항분포 B(${n}, ${p}/${q})${[2, 4, 5].includes(p) ? '를' : '을'} 따를 때`, expr: v ? 'V(X)' : 'E(X)', pos: 1, ans: v ? V : E, wrong: [v ? E : V, n * (q - p) / q, E * E, v ? root(1, V) : rat(E, 2), E + q], how: v ? `${n} × ${p}/${q} × ${q - p}/${q}` : `${n} × ${p}/${q}` }; }),
  T('sE', 7, () => { const E = nz(-5, 8), V = ri(1, 9), a = pick([2, 3, -2, 4, -3]), b = nz(-6, 6), k = ri(1, 3), L = polyT([a, b]).replace('x', 'X'); return { given: `E(X) = ${num(E)}, V(X) = ${V}일 때`, expr: k === 1 ? `E(${L})` : k === 2 ? `V(${L})` : 'E(X²)', ans: k === 1 ? a * E + b : k === 2 ? a * a * V : V + E * E, wrong: k === 1 ? [a * E, a * E - b, a * (E + b), E + b] : k === 2 ? [abs(a) * V, a * a * V + b, abs(a) * V + b, V] : [E * E, V - E * E, V + E, E * E - V], how: k === 1 ? `${num(a)} × ${par(E)}${plus(b)}` : k === 2 ? `${par(a)}² × ${V}` : `V(X) + {E(X)}² = ${V} + ${E * E}` }; }),
  T('sF', 6, () => { const m = ri(2, 20) * 5, s = ri(2, 10), z = pick([-2, -1.5, -1, 0.5, 1, 1.5, 2, 2.5, -0.5]), k = m + z * s, hi = coin(), D = (x) => rat(x * 2, 2); if (!Number.isInteger(k) || k < 1) return null; return { given: `X가 정규분포 N(${m}, ${s}²)을 따르고 P(X ${hi ? '≥' : '≤'} ${k}) = P(Z ${hi ? '≥' : '≤'} a)일 때`, ask: 'a의 값은?', ans: D(z), wrong: [D(-z), k - m, D(z + 0.5), D(z - 0.5), rat(k - m, s * s)], how: `(${k} − ${m})/${s}` }; }),
  T('sG', 7, () => { const n = pick([4, 9, 16, 25, 36, 49, 64, 100]), s = ri(2, 20), r = Math.sqrt(n), k = coin(); return { given: `모표준편차가 ${s}인 모집단에서 크기가 ${n}인 표본을 임의추출할 때`, expr: k ? 'σ(X̄)' : 'V(X̄)', pos: 1, ans: k ? rat(s, r) : rat(s * s, n), wrong: [k ? rat(s, n) : rat(s, r), k ? rat(s * s, n) : rat(s, n), s, rat(s, 2 * r)], how: k ? `${s}/√${n}` : `${s}²/${n}` }; }),
];

// 단원(수능 범위 기준, 2026-12-30 확정) → 종류
export const UNITS = [
  { id: 'poly', subj: '공통수학', name: '다항식과 인수분해', packs: ['expand', 'value', 'factor', 'remain'] },
  { id: 'quad', subj: '공통수학', name: '이차방정식과 이차함수', packs: ['vieta', 'disc', 'vertex'] },
  { id: 'geo', subj: '공통수학', name: '도형의 방정식', packs: ['line', 'circle'] },
  { id: 'log', subj: '대수', name: '지수와 로그', packs: ['expo', 'logs', 'base'] },
  { id: 'trig', subj: '대수', name: '삼각함수', packs: ['special', 'trans', 'wave', 'law'] },
  { id: 'seq', subj: '대수', name: '수열', packs: ['arith', 'geom', 'sigma'] },
  { id: 'lim', subj: '미적분Ⅰ', name: '함수의 극한', packs: ['limz', 'limi'] },
  { id: 'diff', subj: '미적분Ⅰ', name: '미분', packs: ['deriv', 'ext'] },
  { id: 'int', subj: '미적분Ⅰ', name: '정적분', packs: ['integ', 'area'] },
  { id: 'stat', subj: '확률과 통계', name: '경우의 수와 확률 · 통계', packs: ['count', 'bino', 'prob', 'dist'] },
];
export const PACKS = [
  { id: 'expand', name: '곱셈공식', sub: '전개한 식 바로 쓰기', T: EXPAND },
  { id: 'value', name: '식의 값', sub: '합과 곱으로 바로 구하기', T: VALUE },
  { id: 'factor', name: '인수분해', sub: '보자마자 인수 찾기', T: FACTOR },
  { id: 'remain', name: '나머지정리', sub: '대입해서 바로 구하기', T: REMAIN },
  { id: 'vieta', name: '근과 계수의 관계', sub: '두 근의 합과 곱', T: VIETA },
  { id: 'disc', name: '판별식과 근', sub: '중근 · 접할 조건 · 이차부등식', T: DISC },
  { id: 'vertex', name: '최대 · 최소', sub: '꼭짓점과 축', T: VERTEX },
  { id: 'line', name: '점과 직선', sub: '거리 · 내분점 · 수직', T: LINE },
  { id: 'circle', name: '원', sub: '중심 · 반지름 · 접선 · 현', T: CIRCLE },
  { id: 'expo', name: '지수 계산', sub: '유리수 지수', T: EXPO },
  { id: 'logs', name: '로그 계산', sub: '로그의 값과 합 · 차', T: LOGS },
  { id: 'base', name: '밑변환', sub: '밑을 바꿔 약분하기', T: BASE },
  { id: 'special', name: '특수각', sub: '호도법과 삼각함수의 값', T: SPECIAL },
  { id: 'trans', name: '각의 변환', sub: 'π ± θ · 삼각함수 사이의 관계', T: TRANS },
  { id: 'wave', name: '그래프와 방정식', sub: '주기 · 최대 · 최소 · 해', T: WAVE },
  { id: 'law', name: '사인법칙과 코사인법칙', sub: '길이 · 넓이 · 부채꼴', T: LAW },
  { id: 'arith', name: '등차수열', sub: '일반항 · 공차 · 합', T: ARITH },
  { id: 'geom', name: '등비수열', sub: '일반항 · 공비 · 합', T: GEOM },
  { id: 'sigma', name: '시그마', sub: '자연수의 합 · 부분분수', T: SIG },
  { id: 'limz', name: '0/0 꼴', sub: '인수분해와 유리화', T: LZ },
  { id: 'limi', name: '무한대 꼴', sub: '계수의 비와 유리화', T: LI },
  { id: 'deriv', name: '미분계수와 접선', sub: '다항함수의 미분', T: DER },
  { id: 'ext', name: '삼차 · 사차함수', sub: '극값과 비율 관계', T: EXT },
  { id: 'integ', name: '정적분 계산', sub: '짝수차 · 절댓값', T: INT },
  { id: 'area', name: '넓이 공식', sub: '6분의 1 · 12분의 1 · 3분의 1', T: AREA },
  { id: 'count', name: '순열과 조합', sub: 'C · P · H · Π 바로 계산', T: COUNT },
  { id: 'bino', name: '이항정리', sub: '전개식의 계수', T: BINO },
  { id: 'prob', name: '확률', sub: '덧셈정리 · 조건부확률 · 독립', T: PROB },
  { id: 'dist', name: '확률분포', sub: '평균 · 분산 · 정규분포', T: STAT },
];

export function makeOne(tpl) {
  for (let g = 0; g < 20000; g++) {
    const q = tpl.make();
    if (!q || q.ans == null) continue;
    if (typeof q.ans === 'number') q.ans += 0;
    const wrong = [], lim = q.ans.raw || q.ans.f ? 0 : 3 * Math.abs(val(q.ans)) + 40;
    const add = (w) => {
      if (w == null || (typeof w === 'number' && !Number.isInteger(w))) return;
      const v = typeof w === 'number' ? w + 0 : w;
      if (lim && (Number.isNaN(val(v)) || (q.pos && val(v) < 0) || Math.abs(val(v)) > lim)) return;
      if (wrong.length < 3 && !same(v, q.ans) && !wrong.some((y) => same(y, v))) wrong.push(v);
    };
    q.wrong.forEach(add);
    if (typeof q.ans === 'number') shuffle([1, 2, -2, 3, 4, -4]).forEach((d) => add(q.ans + d));
    else if (q.ans.alt) q.ans.alt().forEach(add);
    if (wrong.length < 3) continue;
    const text = (v) => (typeof v === 'number' ? num(v) : v.t);
    const opts = shuffle([q.ans, ...wrong]).map(text);
    return { id: tpl.id, sec: tpl.sec, given: q.given || '', ask: q.ask || '의 값은?', expr: q.expr || '', opts, a: opts.indexOf(text(q.ans)), how: q.how };
  }
  throw new Error(`문제를 만들지 못함: ${tpl.id}`);
}
// 한 판: 틀을 골고루(한 바퀴씩 섞어서), 같은 문제는 두 번 안 나오게
export function makeRound(packId, n = 10) {
  const T = PACKS.find((p) => p.id === packId).T, out = [], seen = new Set();
  let bag = [];
  while (out.length < n) {
    if (!bag.length) bag = shuffle(T);
    const q = makeOne(bag.pop()), k = q.given + q.expr + q.ask;
    if (!seen.has(k)) { seen.add(k); out.push(q); }
  }
  return out;
}
