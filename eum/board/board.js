// 이음 전자칠판: 원본 학년부앱 Board.html 의 화면·동작을 그대로 옮긴 것. 자료는 eum_board 함수에서만 받습니다.
import { api, isDemo } from '../js/api.js?v=6';

const THEME_ID = /^(v[1-6]|y[1-4]|y5-[a-z]+)$/, THEME_VER = 1;
// 교사 화면의 미리보기: 받은 자료를 한 번 그리고 끝냅니다.
var preview = new URLSearchParams(location.search).has('preview');
var NS = 'http://www.w3.org/2000/svg';
var DAYS = ['일', '월', '화', '수', '목', '금', '토'];
var S_LBL = ['국', '수', '영', '한', '사', '과', '외'];
var CX = 290, CY = 280;
var PERIODS = [['08:40', '10:00', '1교시', '국어'], ['10:30', '12:10', '2교시', '수학'], ['13:10', '14:20', '3교시', '영어'],
  ['14:50', '15:20', '4교시', '한국사'], ['15:35', '16:15', '4교시', '통합사회'], ['16:30', '17:10', '4교시', '통합과학'], ['17:35', '18:05', '5교시', '제2외국어']];
// 크게 보기의 도움말. 입시 탭에 적은 글은 칠판에 내보내지 않고, 제목에 맞는 일반 안내만 보여 줍니다.
var TIPS = [
  [/모집\s*요강/, ['대학별 누리집에서 확인', '전형 · 최저 기준 · 제출 서류 살펴보기']],
  [/학생부.*기준/, ['수시에 반영되는 학생부 마감']],
  [/수시.*원서\s*접수/, ['대학마다 이 가운데 3일 이상', '대학별 마감 시각 꼭 확인']],
  [/수시.*전형/, ['면접 · 논술 · 실기', '대학별 날짜가 겹치는지 확인']],
  [/^(수능|대학수학능력시험)$/, ['08:10까지 입실', '통합사회 · 통합과학 모두 응시']],
  [/성적\s*(통지|발표)/, ['수시 최저 기준 충족 확인']],
  [/수시.*합격자\s*발표/, ['대학별 발표일이 다름']],
  [/수시.*충원/, ['마지막 날 18시까지', '등록 12월 31일까지']],
  [/수시.*등록/, ['등록 기간을 꼭 확인']],
  [/정시.*원서\s*접수/, ['대학마다 이 가운데 3일 이상']],
  [/정시.*합격자\s*발표/, ['등록 2월 11일 ~ 14일']]
];
// 단색 테마의 배경색
var PRESETS = { cream: '#f3ecdd', sky: '#d6e8f7', mint: '#d5efe2', lavender: '#e4ddf6', pink: '#f9dbe3', navy: '#17223f', forest: '#16352c', charcoal: '#222429' };

var ban = null, lastSig = null, data = null, pollTimer = null, resizeTimer = null;
var theme = '', ver = null, ttv = null, nums = [], themeSeq = 0;
var lastDay = '', curState = null, selKey = '', curOv = '', ovSig = '', ovTimer = null;

function $(id) { return document.getElementById(id); }
function clearEl(el) { while (el.firstChild) el.removeChild(el.firstChild); }
function makeEl(tag, cls, text) {
  var el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined && text !== null) el.textContent = text;
  return el;
}
function mk(tag, a, text) {
  var n = document.createElementNS(NS, tag);
  for (var k in a) n.setAttribute(k, a[k]);
  if (text !== undefined && text !== null) n.textContent = text;
  return n;
}
function pad2(n) { return (n < 10 ? '0' : '') + n; }

// 한국 시간을 이 컴퓨터의 날짜 값 모양으로 만듭니다.
function getNow() {
  var u = new Date(Date.now() + 9 * 3600000);
  return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate(), u.getUTCHours(), u.getUTCMinutes(), u.getUTCSeconds(), u.getUTCMilliseconds());
}
function dayStart(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
function parseD(s) { var p = s.split('-'); return new Date(+p[0], p[1] - 1, +p[2]); }
function daysFrom(today, s) { return Math.round((parseD(s) - today) / 864e5); }
function ddayStr(s, today) {
  var n = daysFrom(today, s);
  return n === 0 ? 'D-DAY' : n > 0 ? 'D-' + n : 'D+' + (-n);
}
function endOf(x) { return x.e || x.d; }
function openOn(x, today) { return parseD(x.d) <= today && parseD(endOf(x)) >= today; }
function running(x, today) { return !!x.e && openOn(x, today); }
function md(s) { var d = parseD(s); return (d.getMonth() + 1) + '.' + d.getDate(); }
function fmtShort(x) {
  if (x.by) return '~' + md(x.d);
  if (!x.e) return md(x.d);
  var a = parseD(x.d), b = parseD(x.e);
  return md(x.d) + '~' + (a.getMonth() === b.getMonth() ? b.getDate() : md(x.e));
}
function fmtFull(x) {
  function f(s) { var d = parseD(s); return d.getFullYear() + '년 ' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + DAYS[d.getDay()] + ')'; }
  if (x.by) return f(x.d) + '까지';
  return x.e ? f(x.d) + ' ~ ' + f(x.e) : f(x.d);
}

// ---------- 자료 정리 ----------
var YMD = /^\d{4}-\d{2}-\d{2}$/;
function examKey(title, cat) {
  if (/학력\s*평가|모의\s*평가|수능/.test(title)) return '';
  var m = title.match(/(중간|기말)\s*(고사|시험|평가)/);
  if (m) return m[1] + '고사';
  return cat === '시험' ? (title.length > 8 ? title.slice(0, 8) : title) : '';
}
function colorOf(title) {
  if (/수시/.test(title)) return '수시';
  if (/정시/.test(title)) return '정시';
  return '시험';
}
function schoolItem(x) {
  if (!x || !YMD.test(x.d)) return null;
  var t = String(x.t || '');
  return { d: x.d, e: YMD.test(x.e) && x.e > x.d ? x.e : '', t: t, c: '학교', s: 1, k: examKey(t, x.cat), q: false, by: false, x: [] };
}
function admItem(x) {
  if (!x || !YMD.test(x.d)) return null;
  var t = String(x.t || '');
  var e = YMD.test(x.e) && x.e > x.d ? x.e : '';
  var c = colorOf(t);
  var tips = [];
  for (var i = 0; i < TIPS.length; i++) if (TIPS[i][0].test(t)) { tips = TIPS[i][1]; break; }
  return { d: x.d, e: e, t: t, c: c, lab: c !== '시험' ? c : (x.cat && x.cat !== '일정' ? String(x.cat) : '시험'),
    s: 0, k: '', q: !!x.q, by: !e && /(모집\s*요강|합격자)\s*발표/.test(t), x: tips };
}
function byDate(a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : 0; }
function isCsat(x) { return /^(수능|대학수학능력시험)(\s*\(.*\))?$/.test(x.t); }

function normalize(raw) {
  function texts(list) {
    return (Array.isArray(list) ? list : []).map(function (n) { return { t: String(n.t || ''), c: n.c ? 1 : 0 }; }).filter(function (n) { return n.t; });
  }
  function items(list, fn) { return (Array.isArray(list) ? list : []).map(fn).filter(Boolean).sort(byDate); }
  return { ban: ban, grade: +raw.grade === 1 || +raw.grade === 2 ? +raw.grade : 3, notice: texts(raw.notice), closing: texts(raw.closing), school: items(raw.school, schoolItem), adm: items(raw.adm, admItem) };
}

// ---------- 학년도 · 수능 ----------
// 학년도는 3월 1일에 시작해 다음 해 2월 말에 끝납니다.
function schoolYearOf(today) { return today.getMonth() >= 2 ? today.getFullYear() : today.getFullYear() - 1; }
function yearEnd(today) { return new Date(schoolYearOf(today) + 1, 2, 1); }
// 수능 '시험 날' 항목: 성적 · 모의 · 접수처럼 다른 날을 가리키는 제목은 뺍니다.
function isCsatDay(x) { return !x.s && /수능|대학수학능력시험/.test(x.t) && !/성적|모의|접수|원서|발표|설명/.test(x.t); }
// 학년부 설정 '올해 학년'. 자료에 없으면 3학년.
function grade() { return data ? data.grade : 3; }
function csatIn(y) {
  if (!data) return null;
  var list = data.adm.filter(function (x) { return isCsatDay(x) && schoolYearOf(parseD(x.d)) === y; });
  return list.filter(isCsat)[0] || list[0] || csatGuess(y);
}
function csatGuess(y) {
  var d = 15 + (4 - new Date(y, 10, 1).getDay() + 7) % 7;
  return { d: y + '-11-' + pad2(d), e: '', t: '수능', c: '시험', lab: '시험', s: 0, k: '', q: false, by: false, x: [] };
}
function csatOf(today) { return csatIn(schoolYearOf(today)); }
// 수능 다음 날부터 2월 말까지. 등록된 수능이 없으면 11월 셋째 목요일.
function isOff(today) {
  var cs = csatOf(today);
  var y = schoolYearOf(today);
  var day = cs ? parseD(cs.d) : new Date(y, 10, 15 + (4 - new Date(y, 10, 1).getDay() + 7) % 7);
  return today > day;
}
// 수능 시계(색 띠)를 켜는 때: 3학년은 3월 1일 ~ 수능 날, 2학년은 수능 다음 날 ~ 2월 말(예비 고3), 1학년은 없음.
function ringOn(today) { var g = grade(); return g === 3 ? !isOff(today) : g === 2 && isOff(today); }
// 디데이가 가리키는 수능: 예비 고3은 다음 학년도 수능
function targetCsat(today) {
  var g = grade();
  if (g === 1) return null;
  return g === 2 && isOff(today) ? csatIn(schoolYearOf(today) + 1) : csatOf(today);
}
function nextExam(today) { return data.school.filter(function (x) { return x.k && parseD(endOf(x)) >= today; })[0] || null; }
function allItems() { return data.school.concat(data.adm).sort(byDate); }
function upcoming(list, today) { return list.filter(function (x) { return parseD(endOf(x)) >= today; }); }
// 학기 중에는 이번 학년도 일정만 보여 줍니다.
function shown(list, today) {
  var off = isOff(today), end = yearEnd(today);
  return upcoming(list, today).filter(function (x) { return off || parseD(x.d) < end; });
}
// 수능 뒤의 '다음 일정': 열려 있는 접수 · 등록 > 곧 시작하는 것 > 진행 중인 것
function nextItem(list, today) {
  var a = upcoming(list, today).filter(function (x) { return !isCsatDay(x); });
  return a.filter(function (x) { return isWin(x) && openOn(x, today); })[0] ||
    a.filter(function (x) { return parseD(x.d) >= today; })[0] || a[0] || null;
}
function ddayOf(x, today) { return running(x, today) ? '진행 중' : ddayStr(x.d, today); }

// ---------- 대입 집중 ----------
// 규칙: 접수·등록 기간이 오늘 열려 있거나, 45일 안의 대입 항목(평가 제외)이 5개 이상
function isWin(x) { return !x.s && !!x.e && /접수|등록/.test(x.t); }
function focusOn(today) {
  var lim = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 45);
  var a = data.adm.filter(function (x) { return !/평가$/.test(x.t); });
  return a.some(function (x) { return isWin(x) && openOn(x, today); }) ||
    a.filter(function (x) { return parseD(endOf(x)) >= today && parseD(x.d) <= lim; }).length > 4;
}

// ---------- 시계 ----------
var arcNodes = [];
function toMin(s) { var p = s.split(':'); return +p[0] * 60 + +p[1]; }
function buildClock() {
  var i, a;
  for (i = 0; i < 60; i++) {
    a = i * 6 * Math.PI / 180;
    var mj = i % 5 === 0, r1 = mj ? 164 : 171;
    $('ticks').appendChild(mk('line', { x1: (CX + r1 * Math.sin(a)).toFixed(1), y1: (CY - r1 * Math.cos(a)).toFixed(1), x2: (CX + 180 * Math.sin(a)).toFixed(1), y2: (CY - 180 * Math.cos(a)).toFixed(1), stroke: mj ? 'var(--ink)' : 'var(--brown)', 'stroke-width': i % 15 === 0 ? 3.6 : mj ? 2.6 : 1.2, opacity: mj ? 1 : 0.48 }));
  }
  for (i = 1; i <= 12; i++) {
    a = i * 30 * Math.PI / 180;
    $('numerals').appendChild(mk('text', { x: (CX + 136 * Math.sin(a)).toFixed(1), y: (CY - 136 * Math.cos(a)).toFixed(1), 'text-anchor': 'middle', 'dominant-baseline': 'central', fill: 'var(--ink)', 'font-size': i % 3 === 0 ? 35 : 29, 'font-weight': i % 3 === 0 ? 800 : 600 }, i));
  }
  arcNodes = PERIODS.map(function (p, i) {
    var a1 = toMin(p[0]) / 2, a2 = toMin(p[1]) / 2, R = 209;
    function rad(d) { return d * Math.PI / 180; }
    function px(d) { return (CX + R * Math.sin(rad(d))).toFixed(1); }
    function py(d) { return (CY - R * Math.cos(rad(d))).toFixed(1); }
    var path = mk('path', { d: 'M' + px(a1) + ' ' + py(a1) + ' A' + R + ' ' + R + ' 0 0 1 ' + px(a2) + ' ' + py(a2), fill: 'none', stroke: 'var(--sun)', 'stroke-opacity': 0.55, 'stroke-width': 32 });
    var am = (a1 + a2) / 2;
    var lb = mk('text', { x: px(am), y: py(am), 'text-anchor': 'middle', 'dominant-baseline': 'central', fill: 'var(--brown)', 'font-size': 23, 'font-weight': 800 }, S_LBL[i]);
    $('arcs').appendChild(path);
    $('arcs').appendChild(lb);
    return { path: path, lb: lb };
  });
}
function getState(now) {
  var cur = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
  var i, s, e;
  for (i = 0; i < PERIODS.length; i++) {
    s = toMin(PERIODS[i][0]); e = toMin(PERIODS[i][1]);
    if (cur >= s && cur < e) return { idx: i, active: 1, main: PERIODS[i][2] + ' ' + PERIODS[i][3], pct: (cur - s) / (e - s) * 100 };
  }
  var nx = PERIODS.filter(function (p) { return toMin(p[0]) > cur; })[0];
  function gap(name, a, b) { return { idx: -1, active: 0, main: name, pct: b > a ? Math.max(0, Math.min(100, (cur - a) / (b - a) * 100)) : 100 }; }
  if (cur < 490) return gap('입실 전', 0, 490);
  if (cur < 520) return gap('입실 완료', 490, 520);
  if (cur >= 1085) return gap('시험 종료', 1085, 1085);
  if (cur >= 730 && cur < 790) return gap('점심시간', 730, 790);
  if (cur >= 920 && cur < 935) return gap('문답지 교체', 920, 935);
  if (cur >= 975 && cur < 990) return gap('문답지 교체', 975, 990);
  var pv = PERIODS.filter(function (p) { return toMin(p[1]) <= cur; }).pop();
  return gap('쉬는 시간', pv ? toMin(pv[1]) : 520, nx ? toMin(nx[0]) : 1085);
}

// ---------- 머리글 · 일정 ----------
function seasonOf(m) { return m >= 3 && m <= 5 ? 'spring' : m >= 6 && m <= 8 ? 'summer' : m >= 9 && m <= 11 ? 'autumn' : 'winter'; }
function timeOf(h) { return h < 5 || h >= 17 ? 'evening' : h < 9 ? 'morning' : 'day'; }

function cheer(now) {
  var today = dayStart(now), h = now.getHours(), t = timeOf(h), L = [];
  var g = grade(), ring = ringOn(today), cs = ring ? targetCsat(today) : null, ex = data ? nextExam(today) : null;
  var n = cs ? daysFrom(today, cs.d) : null, k = ex ? daysFrom(today, ex.d) : 99;
  if (n === 0) return '오늘, 네 편이 여기 있어';
  if (ex && k <= 0) return '아는 것부터 차근차근';
  if (g === 3 && data && data.adm.some(function (x) { return /원서\s*접수/.test(x.t) && openOn(x, today); })) return '원서 쓰는 너, 이미 멋져';
  if (now.getMonth() === 2 && now.getDate() < 8) return h >= 17 ? '첫 주, 정말 애썼어' : '새 학년, 만나서 반가워';
  if (g === 3 && !ring) {
    L = { morning: ['좋은 아침, 오늘도 반가워', '느긋하게 시작해도 좋아'], day: ['지금까지 정말 잘 왔어', '오늘 하루도 기분 좋게'], evening: ['오늘 하루도 수고했어', '따뜻한 저녁 보내'] }[t];
    return L[Math.floor((h * 60 + now.getMinutes()) / 5) % L.length];
  }
  if (n > 100) L.push('수능까지 ' + n + '일, 한 걸음씩');
  else if (n > 30) L.push('D-' + n + ', 지금부터가 진짜야');
  else if (n > 0) L.push('D-' + n + ', 하던 대로만 하자');
  if (ex && k <= 14) L.push(ex.k + ' ' + k + '일 전, 할 수 있어');
  if (h === 12) L.push('맛있게 먹고 힘내자');
  L = L.concat({ morning: ['좋은 아침, 오늘도 반가워', '어제보다 딱 한 문제 더'], day: ['잘하고 있어, 그대로 가자', '지금 이 시간이 쌓이는 중', '졸리면 기지개 한 번 쭉'], evening: ['오늘도 정말 애썼어', '늦게까지 멋지다, 우리'] }[t]);
  L.push({ spring: '새 학기, 새 마음으로', summer: '더워도 우리는 간다', autumn: '그동안 쌓은 걸 믿어 봐', winter: '추운 날에도 자라는 중' }[seasonOf(now.getMonth() + 1)]);
  return L[Math.floor((h * 60 + now.getMinutes()) / 5) % L.length];
}

function renderHead(today) {
  var g = grade(), off = isOff(today), main = null, sub = null;
  var ex = nextExam(today);
  var exBox = ex ? { n: ex.k, d: parseD(ex.d) < today ? '진행 중' : ddayStr(ex.d, today) } : null;
  if (g === 1) {
    var ev = upcoming(data.school, today).filter(function (x) { return !x.k; })[0] || null;
    main = exBox;
    sub = ev ? { n: ev.t, d: ddayOf(ev, today) } : null;
  } else {
    var cs = targetCsat(today), big = null;
    if (g === 3 && off) big = nextItem(data.adm, today);
    else if (cs && parseD(cs.d) >= today) big = cs;
    else if (g === 3) big = shown(data.adm, today).filter(function (x) { return parseD(x.d) >= today; })[0] || null;
    if (big) main = { n: isCsatDay(big) ? '수능' : big.t.replace('합격자 ', '').replace('수능 성적 통지', '수능 성적'), d: ddayOf(big, today) };
    sub = exBox;
  }
  [['csatBox', 'dn-csat', 'dd-csat', main], ['schoolBox', 'dn-school', 'dd-school', sub]].forEach(function (b) {
    $(b[0]).hidden = !b[3];
    if (b[3]) { $(b[1]).textContent = b[3].n; $(b[2]).textContent = b[3].d; }
  });
}

function keyOf(x) { return x.s + '|' + x.d + '|' + x.t; }

function tile(x, today) {
  var op = running(x, today), w = op && isWin(x), le = daysFrom(today, endOf(x));
  var el = makeEl('div', 'tile' + (w ? ' now' : ''));
  var top = makeEl('div', 'tile-top');
  var d = makeEl('span', 'tile-d c-' + x.c);
  d.appendChild(makeEl('i', 'tile-dot dot-' + x.c));
  d.appendChild(document.createTextNode(op ? '진행 중' : ddayStr(x.d, today)));
  top.appendChild(d);
  top.appendChild(makeEl('span', 'tile-date', w ? (le ? '마감 D-' + le : '오늘 마감') : op ? '~' + md(x.e) : fmtShort(x)));
  el.appendChild(top);
  var t = makeEl('div', 'tile-t', x.t);
  if (x.q) t.appendChild(makeEl('span', 'tile-q', '(예정)'));
  el.appendChild(t);
  el.addEventListener('click', function (ev) { ev.stopPropagation(); openOverlay('exam', keyOf(x)); });
  return el;
}

function renderTiles(today) {
  var one = grade() === 1, school = shown(data.school, today), adm = one ? [] : shown(data.adm, today);
  var foc = adm.length > 0 && (focusOn(today) || !school.length);
  document.body.setAttribute('data-focus', one ? 'school' : foc ? 'on' : 'off');
  var rows = one ? [school.slice(0, 4), school.slice(4, 8)] : foc ? [adm.slice(0, 4), adm.slice(4, 8)] : [school.slice(0, 4), adm.slice(0, 4)];
  var empty = one ? ['등록된 학교 일정이 없습니다', ''] : foc ? ['', ''] : ['등록된 학교 일정이 없습니다', '등록된 대입 일정이 없습니다'];
  ['tiles-school', 'tiles-exam'].forEach(function (id, i) {
    var box = $(id);
    clearEl(box);
    rows[i].forEach(function (x) { box.appendChild(tile(x, today)); });
    if (!rows[i].length && empty[i]) box.appendChild(makeEl('div', 'tile-empty', empty[i]));
  });
  var hid = school.length - (one ? 8 : 4);
  $('more-school').textContent = !foc && hid > 0 ? '+' + hid : '';
  var rest = adm.length - (foc ? 8 : 4);
  $('more-exam').textContent = rest > 0 ? '+' + rest : '';
}

function renderTimeline(today) {
  var svg = $('timeline');
  clearEl(svg);
  var year = schoolYearOf(today);
  var t0 = new Date(year, 2, 1), t1 = new Date(year + 1, 2, 1), x0 = 20, x1 = 1080;
  function add() { for (var i = 0; i < arguments.length; i++) svg.appendChild(arguments[i]); }
  function fx(d) { return x0 + Math.max(0, Math.min(1, (d - t0) / (t1 - t0))) * (x1 - x0); }
  function inYear(x) { var d = parseD(x.d); return d >= t0 && d < t1; }
  add(mk('rect', { x: x0, y: 62, width: x1 - x0, height: 14, rx: 7, fill: 'var(--beige)' }), mk('line', { x1: x0, y1: 146, x2: x1, y2: 146, stroke: 'var(--beige)', 'stroke-width': 1.5 }));
  for (var d = new Date(t0); d < t1; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
    var xm = fx(d), m = d.getMonth() + 1, yr = m === 1 || d.getTime() === t0.getTime(), nm = new Date(d.getFullYear(), d.getMonth() + 1, 1);
    add(mk('line', { x1: xm, y1: 60, x2: xm, y2: 78, stroke: 'var(--brown)', 'stroke-opacity': yr ? 0.42 : 0.2, 'stroke-width': yr ? 1.8 : 1 }),
      mk('line', { x1: xm, y1: 140, x2: xm, y2: 150, stroke: 'var(--brown)', 'stroke-opacity': yr ? 0.55 : 0.28, 'stroke-width': yr ? 1.8 : 1 }),
      mk('text', { x: (xm + fx(nm)) / 2, y: 171, 'text-anchor': 'middle', fill: 'var(--brown)', 'font-size': yr ? 22 : 20, 'font-weight': yr ? 800 : 600 }, yr ? String(d.getFullYear()).slice(2) + '.' + m : String(m)));
  }
  var adm = grade() === 1 ? [] : data.adm;
  function find(re) { return adm.filter(function (x) { return inYear(x) && re.test(x.t); })[0] || null; }
  function bar(x, col, op, h) {
    h = h || 18;
    var a = fx(parseD(x.d)), b = fx(parseD(endOf(x))), w = Math.max(10, b - a), ax = b - a < 10 ? a - 5 : a;
    add(mk('rect', { x: ax, y: 69 - h / 2, width: w, height: h, rx: 5, fill: col, 'fill-opacity': op }));
    return ax + w / 2;
  }
  var susi = find(/수시.*원서\s*접수/), proc = find(/수시.*전형/), jung = find(/정시.*원서\s*접수/);
  var pub1 = find(/수시.*합격자\s*발표/), pub2 = find(/정시.*합격자\s*발표/), cs = grade() === 1 ? null : csatOf(today);
  var above = [], below = [];
  if (susi) { var xs = bar(susi, 'var(--coral)', 1); if (parseD(endOf(susi)) >= today) above.push({ x: xs, t: '수시 접수', c: 'var(--coral)' }); }
  if (proc) below.push({ x: bar(proc, 'var(--coral)', 0.46, 14), t: '수시 전형', c: 'var(--coral)' });
  if (jung) above.push({ x: bar(jung, 'var(--brown)', 1), t: '정시 접수', c: 'var(--brown)' });
  if (cs) {
    var xc = fx(parseD(cs.d));
    add(mk('circle', { cx: xc, cy: 69, r: 9.5, fill: 'var(--sun)', stroke: 'var(--ink)', 'stroke-width': 3 }));
    if (parseD(cs.d) >= today) above.push({ x: xc, t: '수능', c: 'var(--ink)' });
  }
  [[pub1, 'var(--coral)', '수시 발표'], [pub2, 'var(--brown)', '정시 발표']].forEach(function (p) {
    if (!p[0]) return;
    var x = fx(parseD(p[0].d));
    add(mk('circle', { cx: x, cy: 69, r: 7.5, fill: p[1], stroke: 'var(--ivory)', 'stroke-width': 2 }));
    below.push({ x: x, t: p[2], c: p[1] });
  });
  // 학교 시험: 이름표가 넘치지 않게 가까운 다섯 개까지
  data.school.filter(function (x) { return x.k && inYear(x) && parseD(endOf(x)) >= today; }).slice(0, 5).forEach(function (x) {
    above.push({ x: bar(x, 'var(--school)', 1), t: x.k, c: 'var(--school)' });
  });
  if (today >= t0 && today < t1) {
    var xn = fx(today);
    add(mk('line', { x1: xn, y1: 38, x2: xn, y2: 84, stroke: 'var(--ink)', 'stroke-width': 2.5 }), mk('circle', { cx: xn, cy: 69, r: 6.5, fill: 'var(--ink)', stroke: 'var(--ivory)', 'stroke-width': 2 }));
    above.push({ x: xn, t: '오늘', c: 'var(--ink)', pill: 1 });
  }
  function place(items, up) {
    items.sort(function (a, b) { return a.x - b.x; });
    items.forEach(function (it) { it.w = it.pill ? 78 : it.t.length * 22; it.lx = it.x; });
    var i, p, c;
    for (i = 1; i < items.length; i++) { p = items[i - 1]; c = items[i]; var mn = p.lx + p.w / 2 + c.w / 2 + 12; if (c.lx < mn) c.lx = mn; }
    var last = items[items.length - 1];
    if (last && last.lx + last.w / 2 > 1094) last.lx = 1094 - last.w / 2;
    for (i = items.length - 2; i >= 0; i--) { var nx = items[i + 1]; c = items[i]; var mx = nx.lx - nx.w / 2 - c.w / 2 - 12; if (c.lx > mx) c.lx = mx; }
    if (items[0] && items[0].lx - items[0].w / 2 < 6) items[0].lx = 6 + items[0].w / 2;
    items.forEach(function (it) {
      if (it.pill) { add(mk('rect', { x: it.lx - 34, y: 2, width: 68, height: 35, rx: 17, fill: 'var(--ink)' }), mk('text', { x: it.lx, y: 28, 'text-anchor': 'middle', fill: 'var(--ivory)', 'font-size': 23, 'font-weight': 800 }, it.t)); return; }
      add(mk('path', { d: 'M' + it.x.toFixed(1) + ' ' + (up ? 57 : 81) + ' L' + it.lx.toFixed(1) + ' ' + (up ? 34 : 103), fill: 'none', stroke: it.c, 'stroke-opacity': 0.6, 'stroke-width': 1.8 }),
        mk('text', { x: it.lx, y: up ? 25 : 124, 'text-anchor': 'middle', fill: it.c, 'font-size': 24, 'font-weight': 800 }, it.t));
    });
  }
  place(above, true);
  place(below, false);
}

function renderSchedule() {
  if (!data) return;
  var today = dayStart(getNow());
  renderHead(today);
  renderTimeline(today);
  renderTiles(today);
}

// ---------- 공지 · 종례 · 급식 ----------
// "짧은 제목 | 자세한 내용"
function splitNotice(text) {
  var s = String(text);
  var i = s.search(/[|｜]/);
  if (i < 0) return { head: s.trim(), detail: '' };
  var head = s.slice(0, i).trim(), detail = s.slice(i + 1).trim();
  return head ? { head: head, detail: detail } : { head: detail, detail: '' };
}
function clsMark() { return makeEl('b', 'cls', ban + '반'); }

// 칸에 들어가는 만큼만 보여 주고 나머지는 "+N건 더"
function fitList(id, rows, max, build, unit, emptyText) {
  var ul = $(id);
  clearEl(ul);
  ul.className = 'list';
  if (!rows.length) {
    ul.appendChild(makeEl('li', 'list-empty', emptyText));
    return;
  }
  var count = Math.min(rows.length, max);
  function fill() {
    clearEl(ul);
    ul.className = count < 4 ? 'list few' : 'list';
    rows.slice(0, count).forEach(function (r, i) { ul.appendChild(build(r, i)); });
    if (rows.length > count) ul.appendChild(makeEl('li', 'more', '+' + (rows.length - count) + unit));
  }
  fill();
  while (ul.scrollHeight > ul.clientHeight + 1 && count > 1) { count--; fill(); }
}
function noticeRow(numbered) {
  return function (n, i) {
    var li = makeEl('li');
    if (numbered) li.appendChild(makeEl('span', 'num', String(i + 1)));
    li.appendChild(makeEl('span', 'txt', splitNotice(n.t).head.replace(/\s+/g, ' ')));
    if (n.c) li.appendChild(clsMark());
    return li;
  };
}
function renderCards() {
  fitList('list-notice', data ? data.notice : [], 5, noticeRow(false), '건 더', '공지가 없습니다');
  fitList('list-closing', data ? data.closing : [], 5, noticeRow(true), '건 더', '종례사항이 없습니다');
  renderLunch();
}

// 급식 (나이스 공개 자료를 브라우저에서 바로 읽습니다. 안내와 따로 움직입니다)
// 학교 코드는 공개 저장소에 두지 않고 DB 설정(eum_settings 'neis' = '교육청코드/학교코드')에서 받습니다
function lunchUrl(neis) {
  var p = String(neis || '').split('/');
  return 'https://open.neis.go.kr/hub/mealServiceDietInfo?Type=json&ATPT_OFCDC_SC_CODE=' + encodeURIComponent(p[0]) +
    '&SD_SCHUL_CODE=' + encodeURIComponent(p[1] || '') + '&MLSV_YMD=';
}
var lunch = { ymd: '', state: 'loading', meals: [], next: 0, busy: false };
function cleanDishes(raw) {
  return String(raw || '').split(/<br\s*\/?>/i).map(function (s) {
    return s.replace(/\(\s*\d[\d.\s,]*\)/g, '').replace(/[*@#^+]+/g, '').replace(/\s+/g, ' ').trim();
  }).filter(Boolean);
}
function parseMeals(json) {
  var info = json && json.mealServiceDietInfo;
  if (!info) {
    if (json && json.RESULT && json.RESULT.CODE === 'INFO-200') return [];
    throw new Error('neis');
  }
  return info[1].row.map(function (r) { return { name: String(r.MMEAL_SC_NM || '급식'), dishes: cleanDishes(r.DDISH_NM) }; })
    .filter(function (m) { return m.dishes.length > 0; });
}
function checkLunch(ymd) {
  if (ymd !== lunch.ymd) {
    lunch = { ymd: ymd, state: 'loading', meals: [], next: 0, busy: false };
    lunchChanged();
  }
  if (!lunch.busy && lunch.state !== 'ok' && Date.now() >= lunch.next) fetchLunch(lunch);
}
function fetchLunch(target) {
  if (!window.fetch || !data) return;
  if (!data.neis) { target.state = 'none'; lunchChanged(); return; }
  target.busy = true;
  var ctl = window.AbortController ? new AbortController() : null;
  var timeout = setTimeout(function () { if (ctl) ctl.abort(); }, 15000);
  fetch(lunchUrl(data.neis) + target.ymd.replace(/-/g, ''), ctl ? { signal: ctl.signal } : {})
    .then(function (res) { if (!res.ok) throw new Error('neis ' + res.status); return res.json(); })
    .then(function (json) {
      var meals = parseMeals(json);
      target.meals = meals;
      target.state = meals.length ? 'ok' : 'none';
      target.next = Date.now() + 3600000;
    })
    .catch(function () { target.state = 'error'; target.next = Date.now() + 300000; })
    .then(function () {
      clearTimeout(timeout);
      target.busy = false;
      if (target === lunch) lunchChanged();
    });
}
function lunchMessage() {
  if (lunch.state === 'loading') return '급식 정보를 불러오는 중';
  if (lunch.state === 'error') return '급식 정보를 불러오지 못했습니다';
  return lunch.meals.length ? '오늘은 중식이 없습니다' : '오늘은 급식이 없습니다';
}
function mainMeal() { return lunch.meals.filter(function (m) { return m.name === '중식'; })[0]; }
function renderLunch() {
  var meal = mainMeal();
  fitList('list-meal', meal ? meal.dishes : [], 6, function (d) {
    var li = makeEl('li');
    li.appendChild(makeEl('span', 'txt', d));
    return li;
  }, '가지', lunchMessage());
}
function lunchChanged() {
  if ($('board').hidden) return;
  renderLunch();
  if (curOv === 'meal') renderOverlay();
}

// ---------- 크게 보기 ----------
function bigList(rows, kind) {
  var long = rows.some(function (r) { return r.t.length > 16 || r.detail; });
  var size = rows.length <= 5 && !long ? (kind === 'closing' ? 98 : kind === 'meal' ? 88 : 84) : rows.length <= 7 ? 62 : 50;
  var ol = makeEl('ol', 'ov-list' + (kind === 'meal' ? ' meal-ov' : ''));
  ol.style.setProperty('--fs', size + 'px');
  rows.forEach(function (r, i) {
    var li = makeEl('li', 'ov-item');
    if (kind === 'closing') li.appendChild(makeEl('span', 'ov-num', String(i + 1)));
    var body = makeEl('span', 'ov-text', r.t);
    if (r.detail) body.appendChild(makeEl('span', 'detail', r.detail));
    li.appendChild(body);
    if (r.c) li.appendChild(clsMark());
    ol.appendChild(li);
  });
  return ol;
}
function emptyBox(text) { return makeEl('div', 'ov-empty', text); }

// 일반 시계를 누르면: 큰 시각 · 날짜와 다가오는 일정
function renderPlainOv(body) {
  var now = getNow(), today = dayStart(now);
  var items = data ? upcoming(viewItems(), today).filter(function (x) { return !isCsatDay(x); }) : [];
  var first = data ? nextItem(viewItems(), today) : null;
  if (first) items = [first].concat(items.filter(function (x) { return x !== first && parseD(x.d) >= today; })).slice(0, 4);
  var time = pad2(now.getHours()) + ':' + pad2(now.getMinutes());
  var date = (now.getMonth() + 1) + '월 ' + now.getDate() + '일 ' + DAYS[now.getDay()] + '요일';
  $('ov-title').textContent = '다음 일정';
  $('ov-badge').hidden = true;
  var sig = 'plain' + time + date + JSON.stringify(items);
  if (sig === ovSig) return;
  ovSig = sig;
  clearEl(body);
  var head = makeEl('div', 'off-now');
  head.appendChild(makeEl('div', 'off-clock', time));
  head.appendChild(makeEl('div', 'off-date', date));
  body.appendChild(head);
  if (!items.length) { body.appendChild(emptyBox('예정된 일정이 없습니다.')); return; }
  var ul = makeEl('ul', 'tt-list off-list');
  items.forEach(function (x) {
    var li = makeEl('li', 'tt-row');
    li.appendChild(makeEl('span', 'tt-p', ddayOf(x, today)));
    li.appendChild(makeEl('span', 'tt-s', x.t + (x.q ? ' (예정)' : '')));
    li.appendChild(makeEl('span', 'tt-t', fmtShort(x)));
    ul.appendChild(li);
  });
  body.appendChild(ul);
}

function renderTimeOv(body) {
  var today = dayStart(getNow()), cs = data ? targetCsat(today) : null;
  if (!ringOn(today)) { renderPlainOv(body); return; }
  $('ov-title').textContent = (cs ? (parseD(cs.d).getFullYear() + 1) + ' ' : '') + '수능 시간표 (예정)';
  var b = $('ov-badge');
  b.hidden = false;
  b.textContent = curState.active ? curState.main + ' 진행 중' : curState.main;
  var sig = 'time' + curState.idx + b.textContent + $('ov-title').textContent;
  if (sig === ovSig) return;
  ovSig = sig;
  clearEl(body);
  var ul = makeEl('ul', 'tt-list');
  PERIODS.forEach(function (p, i) {
    var li = makeEl('li', 'tt-row' + (i === curState.idx ? ' now' : ''));
    li.appendChild(makeEl('span', 'tt-p', p[2]));
    li.appendChild(makeEl('span', 'tt-s', p[3]));
    li.appendChild(makeEl('span', 'tt-t', p[0] + ' ~ ' + p[1]));
    if (i === curState.idx) li.appendChild(makeEl('span', 'tt-tag', '지금'));
    ul.appendChild(li);
  });
  body.appendChild(ul);
}

function viewItems() { return grade() === 1 ? data.school : allItems(); }
function renderExamOv(body) {
  var today = dayStart(getNow());
  var items = data ? shown(viewItems(), today) : [];
  $('ov-title').textContent = '전체 일정';
  $('ov-badge').hidden = true;
  var sig = 'exam' + selKey + today.getTime() + JSON.stringify(items);
  if (sig === ovSig) return;
  ovSig = sig;
  var oldList = body.querySelector('.ex-list');
  var top = oldList ? oldList.scrollTop : -1;
  clearEl(body);
  if (!items.length) {
    body.appendChild(emptyBox('예정된 일정이 없습니다.'));
    return;
  }
  var sel = items.filter(function (x) { return keyOf(x) === selKey; })[0] || items[0];
  function dd(x) { return running(x, today) ? '진행 중' : ddayStr(x.d, today); }
  var wrap = makeEl('div', 'exam-ov'), list = makeEl('div', 'ex-list'), pm = '', py = 0;
  var selRow = null;
  items.forEach(function (x, i) {
    var d = parseD(x.d), y = d.getFullYear(), m = d.getMonth() + 1, mkey = y + '-' + m, nw = mkey !== pm;
    var ml = nw ? (y !== py ? String(y).slice(2) + '.' + m : m + '월') : '';
    pm = mkey; py = y;
    var row = makeEl('div', 'ex-row' + (nw && i ? ' mg' : '') + (x === sel ? ' sel' : ''));
    row.appendChild(makeEl('span', 'ex-m', ml));
    row.appendChild(makeEl('span', 'ex-bar dot-' + x.c));
    row.appendChild(makeEl('span', 'ex-dt', fmtShort(x)));
    row.appendChild(makeEl('span', 'ex-ti', x.t + (x.q ? ' (예정)' : '')));
    row.appendChild(makeEl('span', 'ex-dd c-' + x.c, dd(x)));
    row.addEventListener('click', function () { selKey = keyOf(x); renderOverlay(); armClose(); });
    if (x === sel) selRow = row;
    list.appendChild(row);
  });
  var det = makeEl('div', 'ex-detail');
  det.appendChild(makeEl('span', 'ex-cat dot-' + sel.c + ' cat-' + sel.c, (sel.s ? '학교' : sel.lab) + (sel.q ? ' · 예정' : '')));
  det.appendChild(makeEl('div', 'ex-bigd c-' + sel.c, dd(sel)));
  det.appendChild(makeEl('div', 'ex-bigt', sel.t));
  det.appendChild(makeEl('div', 'ex-bigdt', fmtFull(sel)));
  var ul = makeEl('ul', 'ex-lines');
  sel.x.forEach(function (l) { ul.appendChild(makeEl('li', '', l)); });
  det.appendChild(ul);
  wrap.appendChild(list);
  wrap.appendChild(det);
  body.appendChild(wrap);
  if (top >= 0) list.scrollTop = top;
  else if (selRow) list.scrollTop = Math.max(0, selRow.offsetTop - list.offsetTop - list.clientHeight / 3);
}

// ---------- 개인 시간표 ----------
// 번호 목록만 받아 두고, 번호를 누르면 그 한 사람 것만 가져옵니다. 이름은 받지 않습니다.
var TT_DAYS = ['월', '화', '수', '목', '금'], TT_CLOSE_MS = 30000;
var tt = { key: '', mine: {}, ver: 0 };
var ttOpen = false, ttNum = 0, ttDay = 0, ttSig = '', ttTimer = null;
// 시간표가 바뀌면(ttv) 받아 둔 것을 버립니다.
function takeTimetables() {
  var key = ban + '|' + ttv;
  if (tt.key !== key) tt = { key: key, mine: {}, ver: tt.ver + 1 };
  renderTt();
}
function loadOne(n) {
  var box = tt;
  if (box.mine[n] && !box.mine[n].failed) return;
  box.mine[n] = { wait: true };
  function done(x) {
    if (box !== tt) return;
    box.mine[n] = x;
    box.ver++;
    renderTt();
  }
  api.boardTt(ban, n).then(function (res) { done(res && res.ok ? res : { failed: true }); }, function () { done({ failed: true }); });
}
// 오늘 요일 (월 0 ~ 금 4). 주말이면 -1
function todayIndex() { var d = getNow().getDay() - 1; return d >= 0 && d < 5 ? d : -1; }
function openTimetable() {
  ttOpen = true;
  ttNum = 0;
  ttSig = '';
  $('tt-panel').hidden = false;
  renderTt();
  armTt();
  watchBack();
}
function closeTimetable() {
  clearTimeout(ttTimer);
  ttOpen = false;
  ttNum = 0;
  $('tt-panel').hidden = true;
  clearEl($('tt-body'));
  unwatchBack();
}
function armTt() {
  clearTimeout(ttTimer);
  ttTimer = setTimeout(closeTimetable, TT_CLOSE_MS);
}
function showNumber(n) {
  ttNum = n;
  ttDay = Math.max(todayIndex(), 0);   // 주말에는 다음 수업일인 월요일부터
  loadOne(n);
  renderTt();
}
function moveDay(step) {
  ttDay = (ttDay + step + 5) % 5;      // 금요일 다음은 월요일
  renderTt();
}
function dayLabel() {
  var t = todayIndex(), name = TT_DAYS[ttDay] + '요일';
  if (t < 0) return ttDay === 0 ? '다음 ' + name : name;
  return { '0': '오늘 ', '1': '내일 ', '-1': '어제 ' }[ttDay - t] ? { '0': '오늘 ', '1': '내일 ', '-1': '어제 ' }[ttDay - t] + name : name;
}
function ttRow(p, text) {
  var s = String(text || ''), blue = / \[파랑\]$/.test(s);
  if (blue) s = s.slice(0, -5);
  var at = s.lastIndexOf(' / ');
  var row = makeEl('li', 'pt-row' + (blue ? ' blue' : ''));
  row.appendChild(makeEl('i', '', String(p)));
  var subject = at < 0 ? s : s.slice(0, at);
  row.appendChild(makeEl('b', subject.length > 13 ? 's' : '', subject));
  row.appendChild(makeEl('span', '', at < 0 ? '' : s.slice(at + 3)));
  return row;
}
// 오른쪽 아래 작은 카드에 그립니다. 카드가 덮는 만큼만 가립니다.
function renderTt() {
  if (!ttOpen) return;
  if (nums.indexOf(ttNum) < 0) ttNum = 0;
  var me = ttNum ? tt.mine[ttNum] || null : null;
  if (ttNum && !me) { loadOne(ttNum); me = tt.mine[ttNum]; }
  var sig = [ttNum, ttDay, tt.ver, todayIndex()].join('|');
  if (sig === ttSig) return;
  ttSig = sig;
  var body = $('tt-body'), n = nums.length;
  clearEl(body);
  $('tt-title').textContent = me ? ttNum + '번' : n ? '번호를 누르세요' : '개인 시간표';
  $('tt-nav').hidden = $('tt-back').hidden = !me;
  $('tt-day').textContent = me ? dayLabel() : '';
  $('tt-day').className = me && ttDay === todayIndex() ? 'today' : '';
  if (!n) {
    body.appendChild(makeEl('p', 'pt-empty', ttv !== null ? '아직 등록된 시간표가 없습니다' : '시간표를 불러오는 중입니다'));
    return;
  }
  if (!me) {
    var grid = makeEl('div', 'pn-grid');
    grid.style.setProperty('--cols', n <= 49 ? 7 : 8);
    nums.forEach(function (num) {
      var b = makeEl('button', 'pn-btn', String(num));
      b.type = 'button';
      b.setAttribute('aria-label', num + '번');
      b.addEventListener('click', function () { showNumber(num); });
      grid.appendChild(b);
    });
    body.appendChild(grid);
    return;
  }
  if (me.wait || me.failed) {
    body.appendChild(makeEl('p', 'pt-empty', me.wait ? '시간표를 불러오는 중입니다' : '시간표를 불러오지 못했습니다. 닫고 다시 눌러 주세요'));
    return;
  }
  var list = makeEl('ul', 'pt-list');
  for (var p = 0; p < 7; p++) list.appendChild(ttRow(p + 1, (me.d[ttDay] || [])[p]));
  // 파란 글씨 수업은 어두운 디자인에서 밝은 파랑으로
  var ink = getComputedStyle(document.body).getPropertyValue('--ink').trim();
  list.style.setProperty('--blue', /^#[0-9a-f]{6}$/i.test(ink) && lum(ink) > 0.4 ? '#9cc2ff' : '#1440d8');
  body.appendChild(list);
  if (me.t) body.appendChild(makeEl('p', 'pt-note', me.t));
}
// 뒤로: 시간표 → 번호 고르기 → 칠판. 뒤로 버튼이 있는 기기에서는 감시자(CloseWatcher)가 받습니다. (교사 · 학생 화면과 같은 방식)
var ttWatcher = null;
function stepBack() {
  if (curOv || !ttOpen) { closeOverlay(); return; }
  if (!ttNum) { closeTimetable(); return; }
  ttNum = 0;
  renderTt();
  armTt();
}
function watchBack() {
  if (preview || ttWatcher || !ttOpen || typeof window.CloseWatcher !== 'function') return;
  try {
    ttWatcher = new window.CloseWatcher();
    ttWatcher.onclose = function () {
      ttWatcher = null;
      if ($('player').hidden) stepBack(); else closePlayer();
      watchBack();
    };
  } catch (err) { ttWatcher = null; }
}
function unwatchBack() { if (ttWatcher) { ttWatcher.destroy(); ttWatcher = null; } }

// 자료가 바뀐 때만 다시 그려 읽던 위치를 지킵니다.
function renderOverlay() {
  if (!curOv) return;
  var body = $('ov-body');
  if (curOv === 'time') { renderTimeOv(body); return; }
  if (curOv === 'exam') { renderExamOv(body); return; }
  $('ov-badge').hidden = true;
  var title, rows, empty;
  if (curOv === 'meal') {
    title = '오늘의 급식';
    empty = lunchMessage();
    rows = [];
    lunch.meals.forEach(function (m) {
      m.dishes.forEach(function (d) { rows.push({ t: d, detail: '' }); });
    });
    var meal = mainMeal();
    if (meal) rows = meal.dishes.map(function (d) { return { t: d, detail: '' }; });
  } else {
    title = curOv === 'notice' ? '공지사항' : '종례사항';
    empty = curOv === 'notice' ? '공지가 없습니다' : '종례사항이 없습니다';
    rows = (data ? data[curOv] : []).map(function (n) { var s = splitNotice(n.t); return { t: s.head, detail: s.detail, c: n.c }; });
  }
  $('ov-title').textContent = title;
  var sig = curOv + JSON.stringify(rows) + empty;
  if (sig === ovSig) return;
  ovSig = sig;
  var old = body.querySelector('.ov-list');
  var top = old ? old.scrollTop : 0;
  clearEl(body);
  if (!rows.length) { body.appendChild(emptyBox(empty)); return; }
  var list = bigList(rows, curOv);
  body.appendChild(list);
  list.scrollTop = top;
}

function armClose() {
  clearTimeout(ovTimer);
  ovTimer = setTimeout(closeOverlay, 180000);
}
function openOverlay(kind, key) {
  closeTimetable();
  curOv = kind;
  ovSig = '';
  selKey = key || '';
  clearEl($('ov-body'));
  $('overlay').classList.add('open');
  renderOverlay();
  armClose();
  $('close-btn').focus();
}
function closeOverlay() {
  clearTimeout(ovTimer);
  curOv = '';
  $('overlay').classList.remove('open');
}

// ---------- 영상 ----------
var video = null, openKey = '', seenKeys = {};
// 서버가 준 값도 모양을 확인한 뒤에만 주소에 씁니다.
function cleanVideo(v) {
  if (!v || !/^[A-Za-z0-9_-]{11}$/.test(String(v.id)) || !v.key) return null;
  var start = Math.floor(Number(v.start));
  return { id: String(v.id), title: String(v.title || ''), mode: v.mode === 'show' ? 'show' : 'link', key: String(v.key), start: start > 0 ? start : 0 };
}
function exitFull() {
  if (document.fullscreenElement && document.exitFullscreen) {
    var p = document.exitFullscreen();
    if (p && p.catch) p.catch(function () {});
  }
}
function showPlayButton() {
  var stage = $('playerStage');
  clearEl(stage);
  var btn = makeEl('button', '', '▶ 재생');
  btn.type = 'button';
  btn.id = 'playBtn';
  btn.addEventListener('click', startPlaying);
  stage.appendChild(btn);
}
// 소리가 나는 재생은 눌러야 시작할 수 있어서, 누를 때 재생기를 만듭니다.
function startPlaying() {
  if (preview || !video || video.key !== openKey) return;
  var frame = document.createElement('iframe');
  frame.title = video.title || '영상';
  // 주소를 넣기 전에 설정해야 합니다. 리퍼러가 없으면 유튜브 오류 153이 납니다.
  frame.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
  frame.setAttribute('allow', 'autoplay; fullscreen; encrypted-media; picture-in-picture');
  frame.setAttribute('allowfullscreen', '');
  frame.src = 'https://www.youtube.com/embed/' + video.id + '?autoplay=1&rel=0&playsinline=1' + (video.start ? '&start=' + video.start : '');
  clearEl($('playerStage'));
  $('playerStage').appendChild(frame);
}
function openPlayer() {
  if (!video || examFrame) return;
  openKey = video.key;
  seenKeys[video.key] = true;
  $('playerTitle').textContent = video.title || '영상';
  $('youtubeLink').href = 'https://www.youtube.com/watch?v=' + video.id + (video.start ? '&t=' + video.start + 's' : '');
  $('fullBtn').hidden = !preview && !document.fullscreenEnabled;
  showPlayButton();
  $('player').hidden = false;
}
function closePlayer() {
  openKey = '';
  exitFull();
  clearEl($('playerStage'));
  $('player').hidden = true;
}
function applyVideo(next) {
  video = next;
  // 끝냈거나 새 영상으로 바뀌면 닫습니다. 같은 영상이면 재생 중인 화면을 그대로 둡니다.
  if (openKey && (!video || video.key !== openKey)) closePlayer();
  $('videoBar').hidden = !video;
  $('cheer').hidden = !!video;
  $('videoBar').textContent = video ? '▶ 영상 보기' + (video.title ? ': ' + video.title : '') : '';
  if (video && video.mode === 'show' && !seenKeys[video.key]) openPlayer();
}

// ---------- 테마 · 크기 ----------
function h2r(h) { return [1, 3, 5].map(function (i) { return parseInt(h.slice(i, i + 2), 16); }); }
function r2h(a) { return '#' + a.map(function (v) { return Math.round(v).toString(16).padStart(2, '0'); }).join(''); }
function lum(h) {
  var f = h2r(h).map(function (c) { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); });
  return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2];
}
function cr(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
function mix(a, b, t) { var x = h2r(a), y = h2r(b); return r2h(x.map(function (v, i) { return v + (y[i] - v) * t; })); }
function readable(c, bg, min) {
  var to = lum(bg) > 0.3 ? '#000000' : '#ffffff', t = 0, o = c;
  while (cr(o, bg) < min && t < 1) { t += 0.04; o = mix(c, to, t); }
  return o;
}
// 단색 테마: 배경색에서 나머지 색을 만들고 읽힐 때까지 조정합니다.
function setColour(bg) {
  var light = lum(bg) > 0.3, ink = readable(mix(bg, light ? '#0b1020' : '#ffffff', 0.9), bg, 10);
  var coral = readable(light ? '#e23d5c' : '#ff8fa3', bg, 6.6), sun = light ? '#f0a800' : '#ffd166';
  function hz(d, l, s) {
    var c3 = h2r(bg).map(function (v) { return v / 255; }), r = c3[0], g = c3[1], b = c3[2];
    var mx = Math.max(r, g, b), c = mx - Math.min(r, g, b);
    var h = c ? (mx === r ? ((g - b) / c + 6) % 6 : mx === g ? (b - r) / c + 2 : (r - g) / c + 4) * 60 : 220;
    return 'hsl(' + (h + d) + ' ' + s + '% ' + l + '%)';
  }
  var v = { d1: light ? hz(-8, 82, 70) : hz(0, 27, 42), d2: light ? hz(28, 86, 75) : hz(30, 27, 34), d3: light ? '#ffffff' : hz(-30, 25, 36),
    gl: light ? 'rgba(255,255,255,.2)' : 'rgba(255,255,255,.06)', hl: light ? 'rgba(255,255,255,.85)' : 'rgba(255,255,255,.26)',
    ring: mix(bg, light ? ink : '#ffffff', light ? 0.27 : 0.3), ivory: bg, white: mix(bg, '#ffffff', light ? 0.45 : 0.07),
    face: mix(bg, '#ffffff', light ? 0.45 : 0.05), bezel: mix(bg, ink, 0.09), beige: mix(bg, ink, 0.18), ink: ink,
    brown: readable(mix(bg, ink, light ? 0.8 : 0.88), bg, 7), sun: sun, coral: coral, school: readable(light ? '#0f8a78' : '#5fe0c4', bg, 6.6),
    onaccent: cr('#ffffff', coral) > cr('#111111', coral) ? '#ffffff' : '#111111', onsun: cr('#ffffff', sun) > cr('#111111', sun) ? '#ffffff' : '#111111' };
  for (var n in v) document.body.style.setProperty('--' + n, v[n]);
}
function useTheme(id, html) {
  if (typeof html === 'string') $('themeRoot').innerHTML = html;
  theme = id || '';
  document.body.removeAttribute('style');
  var c = /^y5-(\w+)$/.exec(theme);
  if (c && PRESETS[c[1]]) setColour(PRESETS[c[1]]);
}

// 1920x1080 기준으로 그린 화면을 창 크기에 맞춰 줄이거나 키웁니다.
function fitStage() {
  var w = window.innerWidth || 1920, h = window.innerHeight || 1080;
  var s = Math.min(w / 1920, h / 1080);
  var st = $('stage').style;
  st.width = (w / s) + 'px';
  st.height = (h / s) + 'px';
  st.transform = 'scale(' + s + ')';
}

// ---------- 시계 갱신 ----------
function tick() {
  var now = getNow(), s = now.getSeconds() + now.getMilliseconds() / 1000, m = now.getMinutes() + s / 60, h = (now.getHours() % 12) + m / 60;
  $('hand-h').setAttribute('transform', 'rotate(' + (h * 30).toFixed(2) + ' ' + CX + ' ' + CY + ')');
  $('hand-m').setAttribute('transform', 'rotate(' + (m * 6).toFixed(2) + ' ' + CX + ' ' + CY + ')');
  $('hand-s').setAttribute('transform', 'rotate(' + (s * 6).toFixed(2) + ' ' + CX + ' ' + CY + ')');
  var ymd = now.getFullYear() + '-' + pad2(now.getMonth() + 1) + '-' + pad2(now.getDate());
  $('date-line').textContent = (now.getMonth() + 1) + '월 ' + now.getDate() + '일 ' + DAYS[now.getDay()] + '요일';
  $('digital-time').textContent = pad2(now.getHours()) + ':' + pad2(now.getMinutes());
  var st = getState(now);
  curState = st;
  document.body.setAttribute('data-season', seasonOf(now.getMonth() + 1));
  document.body.setAttribute('data-time', timeOf(now.getHours()));
  var ch = cheer(now);
  if ($('cheer').textContent !== ch) $('cheer').textContent = ch;
  arcNodes.forEach(function (a, i) {
    var on = i === st.idx;
    a.path.setAttribute('stroke', on ? 'var(--coral)' : 'var(--sun)');
    a.path.setAttribute('stroke-opacity', on ? 1 : 0.52);
    a.path.setAttribute('stroke-width', on ? 36 : 32);
    a.lb.setAttribute('fill', on ? 'var(--onaccent)' : 'var(--ink)');
    a.lb.setAttribute('font-weight', on ? 800 : 700);
  });
  var today = dayStart(now), off = !ringOn(today);
  document.body.setAttribute('data-off', off ? '1' : '0');
  $('clock-col').setAttribute('aria-label', off ? '시계와 다음 일정 보기' : '수능 시간표 보기');
  if (off) renderCheerPill(today); else renderCsatPill(now, st);
  if (ymd !== lastDay) { lastDay = ymd; renderSchedule(); }
  checkLunch(ymd);
  if (curOv === 'time' || curOv === 'exam') renderOverlay();
  renderTt();
}
// 일반 시계일 때 시계 아래 응원 문구. 날마다 바뀝니다.
function cheerLine(today) {
  var m = today.getMonth() + 1, ex = data ? nextExam(today) : null, k = ex ? daysFrom(today, ex.d) : 99, lines;
  if (m < 3 || (m === 12 && today.getDate() >= 24)) lines = ['겨울방학, 따뜻하게 푹 쉬어', '새로운 시작을 응원해', '하고 싶던 것, 하나씩 해 보자'];
  else if (grade() === 3) lines = ['긴 시간 정말 애썼어', '이제 조금 쉬어 가도 괜찮아', '여기까지 온 너, 충분히 멋져'];
  else if (k <= 0) lines = ['아는 것부터 차근차근', '끝까지 침착하게, 잘할 수 있어'];
  else if (k <= 14) lines = [ex.k + ' ' + k + '일 전, 하나씩 해내자', '오늘 한 만큼 분명히 남아'];
  else lines = ['너의 속도로 가도 충분해', '오늘도 한 걸음, 잘하고 있어', '웃는 하루가 되길 응원해', '작은 노력이 쌓여 큰 힘이 돼'];
  return lines[today.getDate() % lines.length];
}
function renderCheerPill(today) {
  $('csat-pill').className = 'csat-pill gap';
  $('pill-kick').textContent = '오늘의 응원';
  $('pill-left').textContent = '';
  $('pill-sub').textContent = '';
  $('pill-main').textContent = cheerLine(today);
}
function renderCsatPill(now, st) {
  $('csat-pill').className = 'csat-pill ' + (st.active ? 'active' : 'gap');
  var cm = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
  var nx = st.active ? PERIODS[st.idx] : PERIODS.filter(function (p) { return toMin(p[0]) > cm; })[0] || PERIODS[0];
  var lf = Math.ceil(toMin(nx[st.active ? 1 : 0]) - cm);
  var hm = lf >= 60 ? Math.floor(lf / 60) + '시간' + (lf % 60 ? ' ' + lf % 60 + '분' : '') : lf + '분';
  $('pill-kick').textContent = '지금 수능이라면' + (st.active ? '' : ' ' + st.main);
  var main = $('pill-main');
  clearEl(main);
  if (!st.active) main.appendChild(makeEl('small', '', '다음'));
  main.appendChild(document.createTextNode(nx[2] + ' ' + nx[3]));
  $('pill-sub').textContent = nx[0] + ' ~ ' + nx[1];
  $('pill-left').textContent = lf < 0 ? '' : (st.active ? '끝까지 ' : '시작까지 ') + hm;
  $('pill-bar').style.width = st.pct.toFixed(1) + '%';
}

// ---------- 자료 받기 ----------
function parseBanParam(v) {
  if (v === null || v === undefined) return null;
  var s = String(v).trim();
  if (!/^\d+$/.test(s)) return null;
  var n = parseInt(s, 10);
  return n >= 1 ? n : null;
}
function setState(text) { $('state').textContent = text || ''; }
function showPick(message) {
  closeOverlay();
  closeTimetable();
  applyVideo(null);
  $('stage').hidden = true;
  $('pick').hidden = false;
  $('pickMsg').textContent = message || '';
  $('banChange').hidden = true;
}
function showBoard() {
  $('pick').hidden = true;
  $('stage').hidden = false;
  $('board').hidden = false;
  fitStage();
}
function refit() {
  fitStage();
  if ($('board').hidden) return;
  renderCards();
  renderSchedule();
}

function draw(raw) {
  if (!raw || !raw.ok) {
    var msg = raw && raw.message ? raw.message : '안내를 불러오지 못했습니다.';
    if (raw && raw.badBan) {
      stopPolling();
      data = null;
      showPick(msg);
    } else {
      if (!data) { showBoard(); renderCards(); }
      setState(msg);
    }
    return;
  }
  var want = THEME_ID.test(raw.theme) ? raw.theme : 'v5';
  if (want !== theme) {
    // 디자인이 바뀌었으면 그림 파일을 먼저 받고 그립니다.
    var seq = ++themeSeq;
    fetch('themes/' + want.split('-')[0] + '.html?v=' + THEME_VER)
      .then(function (r) { if (!r.ok) throw new Error('theme'); return r.text(); })
      .then(function (text) { if (seq !== themeSeq) return; useTheme(want, text); lastSig = null; show(raw); },
        function () { if (seq !== themeSeq) return; ver = null; show(raw); });
    return;
  }
  show(raw);
}

function show(raw) {
  ver = raw.ver || null;
  ttv = raw.ttv || '';
  nums = Array.isArray(raw.nums) ? raw.nums : [];
  var next = normalize(raw);
  var sig = JSON.stringify(next);
  var v = cleanVideo(raw.video);
  setState(isDemo ? '데모: 가짜 자료입니다' : '');
  takeTimetables();
  if (sig === lastSig && !$('board').hidden) {
    applyVideo(v);
    return;
  }
  lastSig = sig;
  data = next;
  showBoard();
  applyVideo(v);
  renderCards();
  renderSchedule();
  renderOverlay();
}

function load() {
  var mine = ban;
  if (!mine) return;
  api.board(mine, ver).then(function (res) {
    if (mine !== ban) return;
    if (res && res.same) { setState(isDemo ? '데모: 가짜 자료입니다' : ''); return; }
    draw(res);
  }).catch(function () {
    if (mine !== ban) return;
    if (!data) { showBoard(); renderCards(); }
    setState('새 내용을 불러오지 못했습니다. 잠시 후 다시 시도합니다.');
  });
}
function stopPolling() { if (pollTimer) { clearInterval(pollTimer); pollTimer = null; } }
function startBoard(n) {
  ban = n;
  lastSig = null;
  data = null;
  ver = null;
  ttv = null;
  nums = [];
  stopPolling();
  load();
  pollTimer = setInterval(load, 60000);
}

// ---------- 시작 ----------
$('videoBar').addEventListener('click', function (e) { e.stopPropagation(); openPlayer(); });
$('closeVideoBtn').addEventListener('click', closePlayer);
$('fullBtn').addEventListener('click', function () {
  if (preview) return;
  if (document.fullscreenElement) { exitFull(); return; }
  function failed() { $('playerNote').textContent = '전체 화면이 안 되면 영상 안의 전체 화면 버튼이나 F11 키를 써 주세요.'; }
  var p = $('player').requestFullscreen && $('player').requestFullscreen();
  if (p && p.catch) p.catch(failed);
  else if (!p) failed();
});
// 유튜브 창을 열면 여기 영상은 멈춰 소리가 겹치지 않게 합니다.
$('youtubeLink').addEventListener('click', function (e) {
  if (preview) { e.preventDefault(); return; }
  exitFull();
  showPlayButton();
});

function clickable(el, fn) {
  el.addEventListener('click', fn);
  el.addEventListener('keydown', function (e) {
    if (e.target !== el) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); }
  });
}
clickable($('clock-col'), function () { openOverlay('time'); });
clickable($('exam-panel'), function () { openOverlay('exam'); });
Array.prototype.forEach.call(document.querySelectorAll('[data-ov]'), function (n) {
  clickable(n, function () { openOverlay(n.getAttribute('data-ov')); });
});
$('close-btn').addEventListener('click', closeOverlay);
$('tt-btn').addEventListener('click', function () { if (ttOpen) closeTimetable(); else openTimetable(); });
$('tt-close').addEventListener('click', closeTimetable);
$('tt-back').addEventListener('click', stepBack);
$('tt-prev').addEventListener('click', function () { moveDay(-1); });
$('tt-next').addEventListener('click', function () { moveDay(1); });
// 시간표를 만지는 동안에는 닫히는 시간을 다시 셉니다.
$('tt-panel').addEventListener('click', function () { if (ttOpen) armTt(); });
document.addEventListener('keydown', function (e) {
  if (e.key !== 'Escape' || !$('player').hidden) return;
  if (ttOpen) e.preventDefault();
  stepBack();
});

// 반 고르기: 주소는 하나, 고른 반은 이 기기가 기억합니다. 주소에 ?ban= 이 있으면 그 반이 먼저입니다.
var BAN_KEY = 'eum-board-ban';
function savedBan() { try { return parseBanParam(localStorage.getItem(BAN_KEY)); } catch (e) { return 0; } }
function showBanChange(n) {
  $('banChange').textContent = n + '반 · 반 바꾸기';
  $('banChange').hidden = false;
}
Array.from({ length: 10 }, function (_, i) { return i + 1; }).forEach(function (n) {
  var b = makeEl('button', '', n + '반');
  b.type = 'button';
  b.addEventListener('click', function () {
    try { localStorage.setItem(BAN_KEY, String(n)); } catch (e) { /* 저장 못 해도 화면은 엽니다 */ }
    startBoard(n);
    showBanChange(n);
  });
  $('pickBans').appendChild(b);
});
$('banChange').addEventListener('click', function () {
  try { localStorage.removeItem(BAN_KEY); } catch (e) { /* 없어도 됩니다 */ }
  location.reload();
});
window.addEventListener('resize', function () {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(refit, 120);
});
// 글꼴이 늦게 도착하면 줄 수를 다시 맞춥니다.
if (document.fonts) {
  if (document.fonts.ready) document.fonts.ready.then(refit);
  if (document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', function () { clearTimeout(resizeTimer); resizeTimer = setTimeout(refit, 120); });
}

if (!preview) document.body.classList.add('live');
useTheme($('themeRoot').getAttribute('data-theme'));
buildClock();
fitStage();
tick();
setInterval(tick, 200);

var first = parseBanParam(new URLSearchParams(location.search).get('ban'));
var saved = first ? 0 : savedBan();
if (first) startBoard(first);
else if (saved) { startBoard(saved); showBanChange(saved); }
else showPick('');

// 수능 시험장 모드: 새 주소로 넘어가지 않고 칠판 위에 덮어 띄웁니다(전체 화면이 풀리지 않게).
var examFrame = null;
$('exam-btn').addEventListener('click', function () {
  if (preview || examFrame) return;
  examFrame = makeEl('iframe');
  examFrame.id = 'examFrame';
  examFrame.title = '수능 시험장 모드';
  examFrame.allow = 'fullscreen; screen-wake-lock';
  examFrame.src = 'suneung/';
  document.body.appendChild(examFrame);
});
window.addEventListener('message', function (e) {
  if (!examFrame || e.origin !== location.origin || e.source !== examFrame.contentWindow || e.data !== 'suneung-close') return;
  examFrame.remove();
  examFrame = null;
});
