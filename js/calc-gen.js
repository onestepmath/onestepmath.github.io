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
const same = (a, b) => (typeof a === 'number' ? a === b : PT.every((x) => Math.abs(a.f(x) - b.f(x)) < 1e-6));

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

export const PACKS = [
  { id: 'expand', name: '곱셈공식', sub: '전개한 식 바로 쓰기', T: EXPAND },
  { id: 'value', name: '식의 값', sub: '합과 곱으로 바로 구하기', T: VALUE },
  { id: 'factor', name: '인수분해', sub: '보자마자 인수 찾기', T: FACTOR },
  { id: 'remain', name: '나머지정리', sub: '대입해서 바로 구하기', T: REMAIN },
];

export function makeOne(tpl) {
  for (let g = 0; g < 5000; g++) {
    const q = tpl.make();
    if (!q) continue;
    if (typeof q.ans === 'number') q.ans += 0;
    const wrong = [];
    const add = (w) => { const v = typeof w === 'number' ? w + 0 : w; if (typeof v === 'number' && ((q.pos && v < 0) || Math.abs(v) > 3 * Math.abs(q.ans) + 40)) return; if (wrong.length < 3 && !same(v, q.ans) && !wrong.some((y) => same(y, v))) wrong.push(v); };
    q.wrong.forEach(add);
    if (typeof q.ans === 'number') shuffle([2, -2, 4, -4, 6, -6]).forEach((d) => add(q.ans + d));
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
