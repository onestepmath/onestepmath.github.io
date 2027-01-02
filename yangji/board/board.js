// 이음 전자칠판: 원본 학년부앱 Board.html 의 화면·동작을 그대로 옮긴 것. 자료는 eum_board 함수에서만 받습니다.
import { api, isDemo, classCount, loadClasses, noticeImage } from '../../eum/js/api.js?v=33';
import { U_KINDS, EXAMPLE, univPart, U_REGIONS, regionOf } from '../../eum/js/univ.js?v=4';
import { qrSvg } from './qr.js?v=2';

const THEME_ID = /^(v[1-6]|y[1-4]|y5-[a-z]+)$/, THEME_VER = 2;
// 교사 화면의 미리보기: 받은 자료를 한 번 그리고 끝냅니다. (다시 받기 · 초침 · 배경 효과 없음 - 폰에서 깜빡임)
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

var COLOR_NAMES = { sky: '하늘', cream: '크림', mint: '민트', lavender: '라벤더', pink: '핑크', navy: '남색', forest: '숲', charcoal: '먹색' };
var THEMES = [['v5', '벚꽃 캠퍼스'], ['v1', '수채화 캠퍼스'], ['v2', '새벽 하늘'], ['v3', '밤 칠판 별자리'], ['v4', '종이와 연필'], ['v6', '바다 수평선'],
  ['y1', '그라데이션'], ['y2', '네온 밤 도시'], ['y3', '파스텔 캐릭터'], ['y4', '볼드 포스터'], ['y5', '단색']];

var ban = null, lastSig = null, data = null, pollTimer = null, resizeTimer = null;
var theme = '', ver = null, ttv = null, nums = [], themeSeq = 0;
var lastDay = '', curState = null, selKey = '', curOv = '', ovSig = '', ovTimer = null;
// 진학 안내 분류(대입 줄에 마감 표시와 함께). '일정'은 보통 대입 일정
var JH_CATS = ['신청', '설명회', '기타'];
// '대학별'(u): 대학 발표 · 고사일. 진학 창에 보이고 날짜가 지나면 빠짐. 위 D-day · 수능 · 띠 · 대입 집중 판단에는 쓰지 않음
function common(list) { return list.filter(function (x) { return !x.u; }); }
// 공지 창: ovBig = 크게 보기, smallKey = 작은 창에서 내용을 펼친 글
var ovBig = false, smallKey = '';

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
  var cat = String(x.cat || ''), link = String(x.l || '');
  return { id: String(x.id || ''), cat: cat, j: JH_CATS.indexOf(cat) >= 0, u: cat === '대학별', b: String(x.b || ''),
    link: /^https?:\/\/[^\s<>"'`\\]+$/i.test(link) ? link : '', img: noticeImage(x.img),
    d: x.d, e: e, t: t, c: c, lab: cat === '대학별' ? cat : c !== '시험' ? c : (x.cat && x.cat !== '일정' ? String(x.cat) : '시험'),
    s: 0, k: '', q: !!x.q, by: cat !== '대학별' && !e && /(모집\s*요강|합격자)\s*발표/.test(t), x: tips };
}
// 세부 창을 여는 것: 진학 항목 전부, 그 밖에는 링크 · 사진이 있는 것('자료'는 내용만 있어도). 기본 대입 일정은 지금처럼 전체 일정 창
function hasDetail(x) { return !!(x && x.id) && (x.j || x.u || !!(x.link || x.img || (x.cat !== '일정' && x.b))); }
function byDate(a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : 0; }
function isCsat(x) { return /^(수능|대학수학능력시험)(\s*\(.*\))?$/.test(x.t); }

function normalize(raw) {
  function texts(list) {
    return (Array.isArray(list) ? list : []).map(function (n) { return { t: String(n.t || ''), c: n.c ? 1 : 0, img: noticeImage(n.img),
      s: YMD.test(n.s) ? n.s : '', e: YMD.test(n.e) ? n.e : '' }; }).filter(function (n) { return n.t; });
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
  var list = common(data.adm).filter(function (x) { return isCsatDay(x) && schoolYearOf(parseD(x.d)) === y; });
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
  var a = common(data.adm).filter(function (x) { return !x.j && !/평가$/.test(x.t); });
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
  if (g === 3 && data && common(data.adm).some(function (x) { return /원서\s*접수/.test(x.t) && openOn(x, today); })) return '원서 쓰는 너, 이미 멋져';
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

var headItem = null;   // 위 D-day 가 가리키는 대입 항목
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
    if (g === 3 && off) big = nextItem(common(data.adm), today);
    else if (cs && parseD(cs.d) >= today) big = cs;
    else if (g === 3) big = shown(common(data.adm), today).filter(function (x) { return parseD(x.d) >= today; })[0] || null;
    if (big) main = { n: isCsatDay(big) ? '수능' : big.t.replace('합격자 ', '').replace('수능 성적 통지', '수능 성적'), d: ddayOf(big, today) };
    sub = exBox;
  }
  headItem = main && g !== 1 ? big : null;
  $('csatBox').style.cursor = hasDetail(headItem) ? 'pointer' : '';
  [['csatBox', 'dn-csat', 'dd-csat', main], ['schoolBox', 'dn-school', 'dd-school', sub]].forEach(function (b) {
    $(b[0]).hidden = !b[3];
    if (b[3]) { $(b[1]).textContent = b[3].n; $(b[2]).textContent = b[3].d; }
  });
}

function keyOf(x) { return x.s + '|' + x.d + '|' + x.t; }

// 진학 안내는 빨간색, 신청은 마감 날짜로 (D-day 도 마감까지)
function colorClass(x) { return x.j || x.u ? '수시' : x.c; }
function dayText(x, today) { return x.j ? jhDay(x, today) : running(x, today) ? '진행 중' : ddayStr(x.d, today); }
function dateText(x) { return x.grp ? md(x.d) : x.j && x.cat === '신청' ? '~' + md(endOf(x)) + ' 마감' : fmtShort(x); }

function tile(x, today) {
  var op = !x.j && running(x, today), w = op && isWin(x), le = daysFrom(today, endOf(x));
  var el = makeEl('div', 'tile' + (w ? ' now' : '') + (x.j ? ' jh' : ''));
  var top = makeEl('div', 'tile-top');
  var d = makeEl('span', 'tile-d c-' + colorClass(x));
  d.appendChild(makeEl('i', 'tile-dot dot-' + colorClass(x)));
  d.appendChild(document.createTextNode(dayText(x, today)));
  top.appendChild(d);
  top.appendChild(makeEl('span', 'tile-date', w ? (le ? '마감 D-' + le : '오늘 마감') : op ? '~' + md(x.e) : dateText(x)));
  el.appendChild(top);
  var t = makeEl('div', 'tile-t', x.t);
  if (x.q) t.appendChild(makeEl('span', 'tile-q', '(예정)'));
  el.appendChild(t);
  el.addEventListener('click', function (ev) {
    ev.stopPropagation();
    if (x.grp) openDay(x.d); else if (hasDetail(x)) openOverlay('jinhak', x.id); else openSchedule(x.s ? 'school' : 'adm', keyOf(x));
  });
  return el;
}

// 대입 줄: 대입 일정 + 진학 안내를 가까운 날짜(진학 안내는 마감) 순으로. 1학년은 진학 안내만
function admRow(today) {
  var jh = jinhakList(today);
  var adm = grade() === 1 ? [] : shown(data.adm, today).filter(function (x) {
    return !x.j && !x.u && !jh.some(function (j) { return j.t === x.t && j.d === x.d; });
  });
  function key(x) { return x.j ? endOf(x) : x.d; }
  return groupU(adm.concat(jh).sort(function (a, b) { return key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : byDate(a, b); }));
}
// 칸 n개에 넣을 것: 대학별은 가장 가까운 날 한 칸만
function pickTiles(list, n) {
  var one = false;
  return list.filter(function (x) { if (!x.u) return true; if (one) return false; one = true; return true; }).slice(0, n);
}

// ---------- 대학별 묶음 ----------
function byKind(items) {
  return U_KINDS.map(function (k) { return k[0]; }).concat('그 밖').map(function (kind) {
    return { kind: kind, items: items.filter(function (x) { return univPart(x.t).kind === kind; }) };
  }).filter(function (g) { return g.items.length; });
}
// 같은 날(시작일) 대학별이 둘 이상이면 한 줄로
function univGroup(items) {
  if (items.length === 1) return items[0];
  var names = {};
  items.forEach(function (x) { names[univPart(x.t).name] = 1; });
  var n = Object.keys(names).length, d = items[0].d;
  var e = items.reduce(function (m, x) { return endOf(x) > m ? endOf(x) : m; }, d);
  return { grp: true, u: true, j: false, s: 0, id: '', cat: '대학별', c: '시험', lab: '대학별', d: d, e: e > d ? e : '',
    t: '대학 일정 ' + (n > 1 ? n + '곳' : items.length + '건'), q: items.every(function (x) { return x.q; }), by: false, k: '', b: '', link: '', img: '',
    x: byKind(items).map(function (g) { return g.kind + ' ' + g.items.length + '곳'; }) };
}
function groupU(list) {
  var out = [], seen = {};
  list.forEach(function (x) {
    if (!x.u) { out.push(x); return; }
    if (seen[x.d]) return;
    seen[x.d] = 1;
    out.push(univGroup(list.filter(function (y) { return y.u && y.d === x.d; })));
  });
  return out;
}
var moreKey = '';   // '대입 +N' 을 누르면 전체 일정에서 처음 고를 것

function renderTiles(today) {
  var g1 = grade() === 1, school = shown(data.school, today), adm = admRow(today);
  var one = g1 && !adm.length;   // 1학년: 진학 안내가 없으면 학교 일정 두 줄
  var foc = !g1 && adm.length > 0 && (focusOn(today) || !school.length);
  document.body.setAttribute('data-focus', one ? 'school' : foc ? 'on' : 'off');
  $('more-exam').parentNode.firstChild.textContent = g1 ? '진학' : '대입';
  var picked = pickTiles(adm, foc ? 8 : 4);
  var rows = one ? [school.slice(0, 4), school.slice(4, 8)] : foc ? [picked.slice(0, 4), picked.slice(4, 8)] : [school.slice(0, 4), picked];
  var empty = one ? ['등록된 학교 일정이 없습니다', ''] : foc ? ['', ''] : ['등록된 학교 일정이 없습니다', '등록된 대입 일정이 없습니다'];
  ['tiles-school', 'tiles-exam'].forEach(function (id, i) {
    var box = $(id);
    clearEl(box);
    var kind = one ? 'school' : foc ? 'adm' : i ? 'adm' : 'school';
    box.setAttribute('data-kind', kind);
    (i ? $('more-exam') : $('more-school')).parentNode.setAttribute('data-kind', kind);
    rows[i].forEach(function (x) { box.appendChild(tile(x, today)); });
    if (!rows[i].length && empty[i]) box.appendChild(makeEl('div', 'tile-empty', empty[i]));
  });
  var hid = school.length - (one ? 8 : 4);
  $('more-school').textContent = !foc && hid > 0 ? '+' + hid : '';
  var hidden = adm.filter(function (x) { return picked.indexOf(x) < 0; }), rest = hidden.length;
  $('more-exam').textContent = rest > 0 ? '+' + rest : '';
  moreKey = rest > 0 ? keyOf(hidden[0]) : '';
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
  var adm = grade() === 1 ? [] : common(data.adm);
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

// 새 글 = 게시 시작일이 오늘이나 어제. 새 글을 앞에 둡니다
function isNew(n) {
  if (!n.s) return false;
  var k = daysFrom(dayStart(getNow()), n.s);
  return k === 0 || k === -1;
}
function noticeList() {
  var list = data ? data.notice : [];
  return list.filter(isNew).concat(list.filter(function (n) { return !isNew(n); }));
}
function newMark() { return makeEl('b', 'cls new', '새 글'); }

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
var tapKey = '';   // 종례 칸에서 누른 줄 → 창을 열 때 그 줄부터
function noticeRow(numbered) {
  return function (n, i) {
    var li = makeEl('li');
    if (numbered) li.appendChild(makeEl('span', 'num', String(i + 1)));
    var s = splitNotice(n.t);
    li.appendChild(makeEl('span', 'txt', s.head.replace(/\s+/g, ' ')));
    if (numbered && s.detail) li.appendChild(makeEl('b', 'cls pic', '내용'));   // 누르면 세부 내용이 있음
    if (numbered) li.addEventListener('click', function () { tapKey = rowKey({ t: s.head, detail: s.detail, img: n.img }); });
    if (!numbered && isNew(n)) { li.className = 'fresh'; li.appendChild(newMark()); }
    if (n.img) li.appendChild(makeEl('b', 'cls pic', '사진'));
    if (n.c) li.appendChild(clsMark());
    return li;
  };
}
// ---------- 진학 안내 ----------
// 끝나지 않은 것만, 마감(끝나는 날)이 가까운 순
function jinhakList(today) {
  if (!data) return [];
  return data.adm.filter(function (x) { return (x.j || x.u) && parseD(endOf(x)) >= today; })
    .sort(function (a, b) { return endOf(a) < endOf(b) ? -1 : endOf(a) > endOf(b) ? 1 : byDate(a, b); });
}
// 기간이 아직 안 열렸으면 '시작 전', 아니면 마감(하루짜리는 그날)까지 D-day
function notYet(x, today) { return !!x.e && parseD(x.d) > today; }
function jhDay(x, today) { return notYet(x, today) ? '시작 전' : ddayStr(endOf(x), today); }
// 진학 창: 작게 = 목록 ↔ 한 건, 크게 = 왼쪽 목록 · 오른쪽 내용. 대입 줄 · 위 D-day 에서 연 다른 분류는 그 하나만
var jhShown = '';
function renderJinhakOv(body) {
  var today = dayStart(getNow()), list = jinhakList(today);
  var one = data && selKey && !list.some(function (x) { return x.id === selKey; }) ? data.adm.filter(function (x) { return x.id === selKey; })[0] : null;
  var items = one ? [one] : groupU(list);
  var picked = items.filter(function (x) { return !x.grp && x.id === selKey; })[0];
  var sel = picked || (ovBig ? items.filter(function (x) { return !x.grp; })[0] || null : null);
  jhShown = sel ? sel.id : '';
  $('ov-title').textContent = one && !one.j && !one.u ? '대입 일정' : '진학 안내';
  $('ov-list-back').hidden = ovBig || !!one || !picked;
  var sig = 'jinhak' + ovBig + selKey + today.getTime() + JSON.stringify(items);
  if (sig === ovSig) return;
  ovSig = sig;
  var old = body.querySelector('.ov-list, .nw-list'), top = old ? old.scrollTop : 0;
  clearEl(body);
  if (!items.length) { body.appendChild(emptyBox('진학 안내가 없습니다')); return; }
  function day(x) { return x.j ? jhDay(x, today) : ddayOf(x, today); }
  function pick(x) { if (x.grp) { openDay(x.d); return; } selKey = x.id; ovFull = false; renderOverlay(); armClose(); }
  function row(x, cls, textCls, on) {
    var li = makeEl('li', cls + (on ? ' on' : ''));
    li.appendChild(makeEl('span', 'jh-dd', day(x)));
    li.appendChild(makeEl('span', textCls, x.t));
    li.setAttribute('role', 'button');
    li.setAttribute('aria-current', on ? 'true' : 'false');
    li.tabIndex = 0;
    clickable(li, function () { pick(x); });
    return li;
  }
  var foot = function () { if (!one || one.j) body.appendChild(makeEl('p', 'nw-foot', '자세한 내용은 내 폰의 이음 앱에서')); };
  if (!ovBig) {
    if (!sel) {
      var ul = makeEl('ul', 'nw-list');
      items.forEach(function (x) { ul.appendChild(row(x, 'nw-item', 'nw-t', false)); });
      body.appendChild(ul);
      ul.scrollTop = top;
    } else {
      var small = makeEl('div', 'nw-det jh-det');
      fillJinhak(small, sel, day(sel), null);
      body.appendChild(small);
    }
    foot();
    return;
  }
  var wrap = makeEl('div', 'ov-split jh-split' + (one ? ' solo' : '') + (ovFull && sel && sel.img ? ' full' : ''));
  var ol = makeEl('ol', 'ov-list');
  items.forEach(function (x) { ol.appendChild(row(x, 'ov-item', 'ov-text', x === sel)); });
  var det = makeEl('div', 'ov-det');
  if (sel) fillJinhak(det, sel, day(sel), wrap);
  else det.appendChild(emptyBox('왼쪽에서 날짜를 누르면 대학이 나옵니다'));
  wrap.appendChild(ol);
  wrap.appendChild(det);
  body.appendChild(wrap);
  ol.scrollTop = top;
}
// 한 건의 내용. wrap 이 없으면 작은 창 (사진을 누르면 큰 창에서 가득)
function fillJinhak(det, sel, dayText, wrap) {
  var big = !!wrap;
  var title = makeEl('h3', big ? 'ov-det-t' : 'nw-title', sel.t);
  if (big) title.style.fontSize = sizeBy(sel.t, [[20, 60], [40, 50], [0, 42]]);
  det.appendChild(title);
  var when = makeEl('p', 'jh-when');
  when.appendChild(makeEl('b', '', dayText));
  when.appendChild(makeEl('span', '', (sel.cat && sel.cat !== '일정' ? sel.cat + ' · ' : '') + fmtFull(sel) + (sel.q ? ' · 예정' : '')));
  det.appendChild(when);
  var cols = makeEl('div', 'jh-body' + (sel.link ? ' has-link' : '')), main = makeEl('div', 'jh-main');
  if (sel.b) {
    var text = makeEl('p', big ? 'ov-det-x' : 'nw-text', sel.b);
    if (big) text.style.fontSize = sizeBy(sel.b, sel.img ? [[80, 38], [0, 32]] : [[80, 48], [200, 40], [0, 34]]);
    main.appendChild(text);
  }
  if (sel.img) {
    var fig = makeEl('button', 'ov-photo');
    fig.type = 'button';
    var img = makeEl('img');
    img.alt = '안내 사진';
    img.src = sel.img;
    img.onerror = function () { clearEl(fig); fig.appendChild(makeEl('span', 'ov-empty', '사진을 불러오지 못했습니다')); };
    fig.appendChild(img);
    var hint = makeEl('p', 'ov-hint');
    var say = function () { hint.textContent = big && ovFull ? '사진을 누르면 돌아가기' : '사진을 누르면 더 크게'; };
    say();
    fig.addEventListener('click', function () {
      if (big) { ovFull = !ovFull; wrap.classList.toggle('full', ovFull); say(); armClose(); return; }
      selKey = sel.id; toggleBig(); ovFull = true; ovSig = ''; renderOverlay();
    });
    main.appendChild(fig);
    main.appendChild(hint);
  }
  cols.appendChild(main);
  if (sel.link) {
    var side = makeEl('div', 'jh-link'), svg = qrSvg(sel.link);
    if (svg) {
      var box = makeEl('div', 'jh-qr');
      box.innerHTML = svg;
      box.setAttribute('role', 'img');
      box.setAttribute('aria-label', '링크 QR 코드');
      side.appendChild(box);
    }
    side.appendChild(makeEl('b', '', svg ? '폰으로 찍기' : '링크 주소'));
    side.appendChild(makeEl('span', '', sel.link));
    cols.appendChild(side);
  }
  det.appendChild(cols);
}
function renderCards() {
  fitList('list-notice', noticeList(), 6, noticeRow(false), '건 더', '공지가 없습니다');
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
function mealList(rows) {
  var long = rows.some(function (r) { return r.t.length > 16; });
  var size = rows.length <= 5 && !long ? 84 : rows.length <= 7 ? 62 : 50;
  var ol = makeEl('ol', 'ov-list meal-ov');
  ol.style.setProperty('--fs', size + 'px');
  rows.forEach(function (r) {
    var li = makeEl('li', 'ov-item');
    li.appendChild(makeEl('span', 'ov-text', r.t));
    ol.appendChild(li);
  });
  return ol;
}
function emptyBox(text) { return makeEl('div', 'ov-empty', text); }

// 일반 시계를 누르면: 큰 시각 · 날짜와 다가오는 일정
function renderTimeOv(body) {
  var today = dayStart(getNow()), cs = data ? targetCsat(today) : null;
  if (!ringOn(today)) { closeOverlay(); return; }   // 수능 시간표가 없는 때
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

var exKind = '';   // 일정 창: '' 전체 · 'school' 학교 · 'adm' 대입
function openSchedule(kind, key) {
  exKind = kind;
  openOverlay('exam', key);
}
function viewItems() { return grade() === 1 ? data.school : allItems(); }
function renderExamOv(body) {
  var today = dayStart(getNow());
  var items = data ? shown(viewItems(), today) : [];
  // 진학 안내는 학년과 상관없이 끝나지 않은 것 모두 ('+N' 뒤의 것까지 볼 수 있게)
  if (data) items = items.concat(jinhakList(today).filter(function (x) { return items.indexOf(x) < 0; })).sort(byDate);
  // 학교 · 대입을 따로 볼 때 (대입 = 대입 줄과 같은 것)
  if (data && exKind === 'school') items = shown(data.school, today);
  if (data && exKind === 'adm') items = admRow(today).sort(byDate);
  items = groupU(items);
  $('ov-title').textContent = exKind === 'school' ? '학교 일정' : exKind === 'adm' ? (grade() === 1 ? '진학 일정' : '대입 일정') : '전체 일정';
  $('ov-badge').hidden = true;
  var sig = 'exam' + exKind + selKey + today.getTime() + JSON.stringify(items);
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
  function dd(x) { return dayText(x, today); }
  var wrap = makeEl('div', 'exam-ov'), list = makeEl('div', 'ex-list'), pm = '', py = 0;
  var selRow = null;
  items.forEach(function (x, i) {
    var d = parseD(x.d), y = d.getFullYear(), m = d.getMonth() + 1, mkey = y + '-' + m, nw = mkey !== pm;
    var ml = nw ? (y !== py ? String(y).slice(2) + '.' + m : m + '월') : '';
    pm = mkey; py = y;
    var row = makeEl('div', 'ex-row' + (nw && i ? ' mg' : '') + (x === sel ? ' sel' : ''));
    row.appendChild(makeEl('span', 'ex-m', ml));
    row.appendChild(makeEl('span', 'ex-bar dot-' + colorClass(x)));
    row.appendChild(makeEl('span', 'ex-dt', x.grp ? md(x.d) : x.j && x.cat === '신청' ? '~' + md(endOf(x)) : fmtShort(x)));
    row.appendChild(makeEl('span', 'ex-ti', x.t + (x.q ? ' (예정)' : '')));
    row.appendChild(makeEl('span', 'ex-dd c-' + colorClass(x), dd(x)));
    row.addEventListener('click', function () { selKey = keyOf(x); renderOverlay(); armClose(); });
    if (x === sel) selRow = row;
    list.appendChild(row);
  });
  var det = makeEl('div', 'ex-detail');
  det.appendChild(makeEl('span', 'ex-cat dot-' + colorClass(sel) + ' cat-' + colorClass(sel), (sel.s ? '학교' : sel.lab) + (sel.q ? ' · 예정' : '')));
  det.appendChild(makeEl('div', 'ex-bigd c-' + colorClass(sel), dd(sel)));
  det.appendChild(makeEl('div', 'ex-bigt', sel.t));
  det.appendChild(makeEl('div', 'ex-bigdt', fmtFull(sel.grp ? { d: sel.d } : sel)));
  var ul = makeEl('ul', 'ex-lines');
  sel.x.forEach(function (l) { ul.appendChild(makeEl('li', '', l)); });
  det.appendChild(ul);
  if (sel.grp || hasDetail(sel)) {
    var go = makeEl('button', 'size-btn ex-go', sel.grp ? '대학 이름 보기' : '자세히 보기');
    go.type = 'button';
    go.addEventListener('click', function () { if (sel.grp) openDay(sel.d); else openOverlay('jinhak', sel.id); });
    det.appendChild(go);
  }
  wrap.appendChild(list);
  wrap.appendChild(det);
  body.appendChild(wrap);
  if (top >= 0) list.scrollTop = top;
  else if (selRow) list.scrollTop = Math.max(0, selRow.offsetTop - list.offsetTop - list.clientHeight / 3);
}

// ---------- 대학 일정 창 (같은 날 대학별 묶음) ----------
var uDay = '', uId = '';
// 창을 거쳐 들어온 길: 닫기 · 뒤로는 한 단계씩 (openOverlay 가 비우므로 연 뒤에 다시 넣음)
var ovBack = [];
function openVia(path, open) { open(); ovBack = path; }
function here() { return { kind: curOv, key: curOv === 'univ' ? uDay : selKey, ex: exKind, big: ovBig }; }
function openDay(day) { openVia(curOv ? ovBack.concat(here()) : [], function () { openOverlay('univ', day); }); }
function stepClose() {
  var back = ovBack.slice(), p = back.pop();
  if (!p) { closeOverlay(); return; }
  openVia(back, function () {
    exKind = p.ex;
    openOverlay(p.kind, p.key);
    if (ovBig !== p.big) { ovBig = p.big; ovSig = ''; renderOverlay(); }
  });
}
function openAllAdm() {
  var last = ovBack[ovBack.length - 1];
  if (last && last.kind === 'exam') { stepClose(); return; }
  var day = uDay, today = dayStart(getNow()), row = admRow(today).filter(function (x) { return x.u && x.d === day; })[0];
  openVia(ovBack.concat(here()), function () { openSchedule('adm', row ? keyOf(row) : ''); });
}
function renderUnivOv(body) {
  var today = dayStart(getNow()), list = jinhakList(today).filter(function (x) { return x.u; });
  var days = list.map(function (x) { return x.d; }).sort().filter(function (d, i, a) { return a.indexOf(d) === i; });
  if (days.indexOf(uDay) < 0) uDay = days.filter(function (d) { return d >= uDay; })[0] || days[days.length - 1] || '';
  var items = list.filter(function (x) { return x.d === uDay; });
  var sel = items.filter(function (x) { return x.id === uId; })[0];
  if (!sel) uId = '';
  $('ov-list-back').hidden = !sel;
  var sig = 'univ' + uDay + uId + today.getTime() + JSON.stringify(list);
  if (sig === ovSig) return;
  ovSig = sig;
  var old = body.querySelector('.uv-scroll'), top = old && old.getAttribute('data-day') === uDay ? old.scrollTop : Number(body.getAttribute('data-top') || 0);
  clearEl(body);
  if (!items.length) { $('ov-title').textContent = '대학 일정'; body.appendChild(emptyBox('예정된 대학 일정이 없습니다')); return; }
  var d = parseD(uDay), group = univGroup(items);
  $('ov-title').textContent = (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + DAYS[d.getDay()] + ') 대학 일정';
  $('ov-title').appendChild(makeEl('span', 'uv-dd', ddayOf(group, today)));
  if (sel) {
    var wrap = makeEl('div', 'ov-split jh-split solo' + (ovFull && sel.img ? ' full' : '')), det = makeEl('div', 'ov-det');
    fillJinhak(det, sel, ddayOf(sel, today), wrap);
    wrap.appendChild(det);
    body.appendChild(wrap);
    return;
  }
  var scroll = makeEl('div', 'uv-scroll');
  scroll.setAttribute('data-day', uDay);
  // 지역별로 (그 안에서는 종류 순), 종류는 이름 아래에
  var ordered = byKind(items).reduce(function (a, g) { return a.concat(g.items); }, []);
  U_REGIONS.map(function (r) {
    return { kind: r, items: ordered.filter(function (x) { return regionOf(univPart(x.t).name) === r; }) };
  }).filter(function (g) { return g.items.length; }).forEach(function (g) {
    var h = makeEl('h3', 'uv-kind', g.kind);
    h.appendChild(makeEl('small', '', g.items.length + '곳'));
    scroll.appendChild(h);
    var grid = makeEl('div', 'uv-grid');
    g.items.forEach(function (x) {
      var p = univPart(x.t), name = p.name;
      var b = makeEl('button', 'uv-name' + (name.length > 7 ? ' long' : ''), name);
      var sub = [p.kind === '그 밖' ? '' : p.kind, p.track || ''].filter(Boolean).join(' · ');
      if (sub) b.appendChild(makeEl('small', '', sub));
      b.type = 'button';
      b.addEventListener('click', function () {
        body.setAttribute('data-top', scroll.scrollTop);
        uId = x.id; ovFull = false; renderOverlay(); armClose();
      });
      grid.appendChild(b);
    });
    scroll.appendChild(grid);
  });
  scroll.addEventListener('scroll', armClose);
  body.appendChild(scroll);
  var at = days.indexOf(uDay), nav = makeEl('div', 'uv-nav');
  function go(step, label) {
    var day = days[at + step];
    var b = makeEl('button', 'size-btn', day ? label.replace('@', md(day)) : '');
    b.type = 'button';
    if (!day) b.style.visibility = 'hidden';
    b.addEventListener('click', function () { uDay = day; body.removeAttribute('data-top'); clearEl(body); renderOverlay(); armClose(); });
    return b;
  }
  nav.appendChild(go(-1, '< 이전 날 @'));
  nav.appendChild(makeEl('p', '', '대학 이름을 누르면 날짜 · 내용 · 링크가 나옵니다' + (items.some(function (x) { return EXAMPLE.test(x.t); }) ? ' (예시 자료)' : '')));
  nav.appendChild(go(1, '다음 날 @ >'));
  body.appendChild(nav);
  scroll.scrollTop = top;
}

// ---------- 개인 시간표 ----------
// 반 · 번호를 고르면 그 한 사람 것만 가져옵니다. 이름은 받지 않습니다. 이동수업이라 다른 반도 고를 수 있습니다.
var TT_DAYS = ['월', '화', '수', '목', '금'], TT_CLOSE_MS = 30000;
var tt = { key: '', mine: {}, ver: 0 };
var ttOpen = false, ttBan = 0, ttOther = {}, ttNum = 0, ttDay = 0, ttSig = '', ttTimer = null;
// 시간표가 바뀌면(ttv) 받아 둔 것을 버립니다.
function takeTimetables() {
  var key = ban + '|' + ttv;
  if (tt.key !== key) tt = { key: key, mine: {}, ver: tt.ver + 1 };
  renderTt();
}
function loadOne(b, n) {
  var box = tt, key = b + '-' + n;
  if (box.mine[key] && !box.mine[key].failed) return;
  box.mine[key] = { wait: true };
  function done(x) {
    if (box !== tt) return;
    box.mine[key] = x;
    box.ver++;
    renderTt();
  }
  api.boardTt(b, n).then(function (res) { done(res && res.ok ? res : { failed: true }); }, function () { done({ failed: true }); });
}
// 고른 반의 번호 목록. 이 칠판 반은 받아 둔 것, 다른 반은 고를 때 받습니다
function numsOf(b) {
  if (b === ban) return { nums: nums, wait: ttv === null };
  return ttOther[b] || { nums: [], wait: true };
}
function loadBan(b) {
  var box = ttOther;
  if (b === ban || (box[b] && !box[b].failed)) return;
  box[b] = { nums: [], wait: true };
  function done(x) {
    if (box !== ttOther) return;
    box[b] = x;
    tt.ver++;
    renderTt();
  }
  api.board(b, null).then(function (res) { done(res && res.ok ? { nums: Array.isArray(res.nums) ? res.nums : [] } : { nums: [], failed: true }); },
    function () { done({ nums: [], failed: true }); });
}
function pickTtBan(b) {
  ttBan = b;
  loadBan(b);
  tt.ver++;
  renderTt();
}
// 오늘 요일 (월 0 ~ 금 4). 주말이면 -1
function todayIndex() { var d = getNow().getDay() - 1; return d >= 0 && d < 5 ? d : -1; }
function openTimetable() {
  leaveCounsel();
  ttOpen = true;
  // 열 때마다 이 칠판 반부터, 받아 둔 다른 반 것은 버립니다
  ttBan = ban;
  ttOther = {};
  tt = { key: tt.key, mine: {}, ver: tt.ver + 1 };
  ttNum = 0;
  ttSig = '';
  loadClasses().then(function () { tt.ver++; renderTt(); });
  $('tt-panel').hidden = false;
  renderTt();
  armTt();
  watchBack();
}
function closeTimetable() {
  clearTimeout(ttTimer);
  ttOpen = false;
  ttNum = 0;
  leaveCounsel();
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
  loadOne(ttBan, n);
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
  if (!ttOpen || cs) return;
  var list0 = numsOf(ttBan), key = ttBan + '-' + ttNum;
  if (!list0.wait && list0.nums.indexOf(ttNum) < 0) ttNum = 0;
  var me = ttNum ? tt.mine[key] || null : null;
  if (ttNum && !me) { loadOne(ttBan, ttNum); me = tt.mine[key]; }
  var sig = [ttBan, ttNum, ttDay, tt.ver, todayIndex(), list0.wait, classCount, grade()].join('|');
  if (sig === ttSig) return;
  ttSig = sig;
  var body = $('tt-body'), n = list0.nums.length;
  clearEl(body);
  $('tt-panel').classList.toggle('pick', !me);
  // 학번 = 학년 1자리 + 반 2자리 + 번호 2자리 (예: 30815 = 3학년 8반 15번)
  $('tt-title').textContent = me ? '학번 ' + grade() + pad2(ttBan) + pad2(ttNum) : '반과 번호를 누르세요';
  $('tt-nav').hidden = $('tt-back').hidden = !me;
  $('tt-day').textContent = me ? dayLabel() : '';
  $('tt-day').className = me && ttDay === todayIndex() ? 'today' : '';
  if (!me) {
    var bans = makeEl('div', 'pb-grid');
    bans.style.setProperty('--cols', Math.min(classCount, 10));
    for (var b = 1; b <= classCount; b++) bans.appendChild(banButton(b));
    body.appendChild(bans);
    if (!n) {
      body.appendChild(makeEl('p', 'pt-empty', list0.wait ? '시간표를 불러오는 중입니다' : list0.failed ? '시간표를 불러오지 못했습니다. 반을 다시 눌러 주세요' : ttBan + '반은 아직 등록된 시간표가 없습니다'));
      return;
    }
    var grid = makeEl('div', 'pn-grid');
    grid.style.setProperty('--cols', n <= 40 ? 8 : 10);
    list0.nums.forEach(function (num) {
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
function banButton(b) {
  var el = makeEl('button', 'pb-btn' + (b === ttBan ? ' on' : ''), b + '반');
  el.type = 'button';
  el.setAttribute('aria-pressed', b === ttBan ? 'true' : 'false');
  el.addEventListener('click', function () { pickTtBan(b); });
  return el;
}
// ---------- 상담 신청 ----------
// 개인 시간표 카드를 같이 씁니다 (같은 모양 · 30초 뒤 닫힘 · 뒤로). 빈 시간만 받고, 학번은 신청할 때만 보냅니다.
var cs = null;   // 열려 있을 때만: { step: 'no' | 'slot' | 'ask' | 'done' | 'fail', no, slots, slot, msg, retry, busy }
function leaveCounsel() {
  cs = null;
  $('tt-panel').classList.remove('cn');
  $('tt-back').textContent = '반·번호';
}
function openCounsel() {
  closeTimetable();
  ttOpen = true;
  cs = { step: 'no', no: '', slots: null, slot: null, msg: '', retry: false, busy: false };
  $('tt-panel').classList.add('pick', 'cn');
  $('tt-panel').hidden = false;
  $('tt-nav').hidden = true;
  renderCounsel();
  armTt();
  watchBack();
}
function slotText(x) { var d = parseD(x.day); return (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + DAYS[d.getDay()] + ') ' + x.time; }
function loadSlots() {
  var box = cs;
  box.slots = null;
  box.step = 'slot';
  renderCounsel();
  function done(res) {
    if (box !== cs) return;
    box.slots = res && res.ok ? res.slots || [] : false;
    if (box.step === 'slot') renderCounsel();
  }
  api.boardCounsel(ban).then(done, function () { done(null); });
}
function bookSlot() {
  var box = cs;
  if (box.busy) return;
  if (preview && !isDemo) { box.step = 'fail'; box.retry = false; box.msg = '미리보기에서는 신청되지 않아요.'; renderCounsel(); return; }
  box.busy = true;
  renderCounsel();
  function done(res) {
    if (box !== cs) return;   // 그 사이에 닫힘
    box.busy = false;
    box.step = res && res.ok ? 'done' : 'fail';
    box.retry = !!(res && res.retry);
    box.msg = res && res.message ? res.message : '저장하지 못했어요. 잠시 뒤 다시 하거나 담임 선생님께 말씀해 주세요.';
    renderCounsel();
    clearTimeout(ttTimer);
    ttTimer = setTimeout(closeTimetable, res && res.ok ? 4000 : TT_CLOSE_MS);
  }
  api.boardCounselBook(ban, box.no, box.slot.id).then(done, function () { done(null); });
}
function csButton(text, cls, fn) {
  var b = makeEl('button', 'pn-btn' + (cls ? ' ' + cls : ''), text);
  b.type = 'button';
  b.addEventListener('click', fn);
  return b;
}
function renderCounsel() {
  var body = $('tt-body');
  clearEl(body);
  $('tt-title').textContent = '상담 신청';
  $('tt-back').textContent = '뒤로';
  $('tt-back').hidden = cs.step !== 'slot' && cs.step !== 'ask';
  if (cs.step === 'no') {
    body.appendChild(makeEl('p', 'cs-msg', '학번 5자리를 눌러 주세요'));
    var shown = makeEl('div', 'cs-no', cs.no);
    shown.setAttribute('role', 'status');
    var pad = makeEl('div', 'cs-pad');
    var next = csButton('다음', 'word go', loadSlots);
    var press = function (v) {
      cs.no = v;
      shown.textContent = v;
      next.disabled = v.length !== 5;
    };
    for (var i = 1; i <= 9; i++) (function (d) { pad.appendChild(csButton(d, '', function () { if (cs.no.length < 5) press(cs.no + d); })); })(String(i));
    pad.appendChild(csButton('지우기', 'word', function () { press(cs.no.slice(0, -1)); }));
    pad.appendChild(csButton('0', '', function () { if (cs.no.length < 5) press(cs.no + '0'); }));
    pad.appendChild(next);
    next.disabled = cs.no.length !== 5;
    body.appendChild(shown);
    body.appendChild(pad);
    return;
  }
  if (cs.step === 'slot') {
    if (!cs.slots || !cs.slots.length) {
      body.appendChild(makeEl('p', 'pt-empty', cs.slots === null ? '불러오는 중입니다' : cs.slots ? '지금 신청할 수 있는 시간이 없어요' : '불러오지 못했어요. 닫고 다시 눌러 주세요'));
      return;
    }
    body.appendChild(makeEl('p', 'cs-msg', cs.no + ' · 원하는 시간을 눌러 주세요'));
    var days = makeEl('div', 'cs-days'), grid = null, day = '';
    cs.slots.forEach(function (x) {
      if (x.day !== day) {
        day = x.day;
        days.appendChild(makeEl('h3', '', slotText(x).slice(0, -x.time.length - 1)));
        grid = makeEl('div', 'cs-times');
        days.appendChild(grid);
      }
      grid.appendChild(csButton(x.time, '', function () { cs.slot = x; cs.step = 'ask'; renderCounsel(); }));
    });
    days.addEventListener('scroll', armTt);
    body.appendChild(days);
    return;
  }
  if (cs.step === 'ask') {
    body.appendChild(makeEl('p', 'cs-msg big', slotText(cs.slot)));
    body.appendChild(makeEl('p', 'cs-msg', '학번 ' + cs.no + ' · 이 시간에 상담을 신청할까요?'));
    var two = makeEl('div', 'cs-two');
    two.appendChild(csButton('아니요', '', stepBack));
    var yes = csButton(cs.busy ? '신청하는 중' : '신청하기', 'go', bookSlot);
    yes.disabled = cs.busy;
    two.appendChild(yes);
    body.appendChild(two);
    return;
  }
  if (cs.step === 'done') {
    body.appendChild(makeEl('p', 'cs-msg big', '신청했어요'));
    body.appendChild(makeEl('p', 'cs-msg', slotText(cs.slot)));
    return;
  }
  body.appendChild(makeEl('p', 'cs-msg big warn', cs.msg));
  var one = makeEl('div', 'cs-two');
  one.appendChild(csButton(cs.retry ? '다른 시간 고르기' : '학번 다시 누르기', '', function () {
    if (cs.retry) { loadSlots(); return; }
    cs.no = ''; cs.step = 'no'; renderCounsel();
  }));
  one.appendChild(csButton('닫기', 'go', closeTimetable));
  body.appendChild(one);
}
// 상담 신청의 뒤로: 확인 → 시간 → 학번 → 닫기
function backCounsel() {
  if (cs.step === 'ask' && !cs.busy) cs.step = 'slot';
  else if (cs.step === 'slot') cs.step = 'no';
  else { closeTimetable(); return; }
  renderCounsel();
  armTt();
}

// 뒤로: 시간표 → 번호 고르기 → 칠판. 뒤로 버튼이 있는 기기에서는 감시자(CloseWatcher)가 받습니다. (교사 · 학생 화면과 같은 방식)
var ttWatcher = null;
function stepBack() {
  if ((curOv === 'notice' || curOv === 'closing') && !ovBig && smallKey) { openSmall(''); return; }
  if (curOv === 'jinhak' && !ovBig && jinhakList(dayStart(getNow())).some(function (x) { return x.id === selKey; })) { backToList(); return; }
  if (!$('theme-panel').hidden) { closeThemes(); return; }
  if (curOv === 'univ' && uId) { backToList(); return; }
  if (curOv || !ttOpen) { stepClose(); return; }
  if (cs) { backCounsel(); return; }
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
  $('ov-date').hidden = curOv !== 'closing';
  // 공지 · 진학 · 종례 · 청소는 두 가지 크기
  var sized = curOv === 'notice' || curOv === 'jinhak' || curOv === 'closing' || curOv === 'clean';
  var small = sized && !ovBig;
  $('overlay').classList.toggle('small', small);
  $('overlay').classList.toggle('jinhak', curOv === 'jinhak');
  $('overlay').classList.toggle('closing', curOv === 'closing');
  $('ov-size').hidden = !sized;
  $('ov-size').textContent = ovBig ? '작게' : '크게 보기';
  $('ov-list-back').hidden = true;
  $('ov-all').hidden = curOv !== 'univ';
  $('ov-all').textContent = grade() === 1 ? '전체 진학 일정' : '전체 대입 일정';
  $('overlay').classList.toggle('clean', curOv === 'clean');
  $('overlay').classList.add('themed');   // 모든 창이 같은 테마
  setTimeout(paintWin, 0);
  if (curOv === 'clean') { renderCleanOv(body); return; }
  if (curOv === 'jinhak') { $('ov-badge').hidden = true; renderJinhakOv(body); return; }
  if (curOv === 'time') { renderTimeOv(body); return; }
  if (curOv === 'exam') { renderExamOv(body); return; }
  if (curOv === 'univ') { $('ov-badge').hidden = true; renderUnivOv(body); return; }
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
    var src = curOv === 'notice' ? noticeList() : data ? data.closing : [];
    if (curOv === 'closing') {
      drawDayBar();
      if (clDay) {
        var past = loadClosing(clDay);
        src = past.rows || [];
        empty = past.wait ? '불러오는 중입니다' : past.failed ? '지난 종례를 불러오지 못했습니다' : '그 날 종례가 없습니다';
      }
    }
    rows = src.map(function (n) { var s = splitNotice(n.t); return { t: s.head, detail: s.detail, c: n.c, img: n.img, e: n.e, n: curOv === 'notice' && isNew(n) }; });
  }
  var fresh = rows.filter(function (r) { return r.n; }).length;
  $('ov-title').textContent = title + (fresh ? ' · 새 글 ' + fresh : '');
  if (small) $('ov-list-back').hidden = !rows.some(function (r) { return rowKey(r) === smallKey; });
  var sig = curOv + ovBig + smallKey + clDay + JSON.stringify(rows) + empty;
  if (sig === ovSig) return;
  ovSig = sig;
  if (small) { renderSmall(body, rows, empty); return; }
  var old = body.querySelector('.ov-list'), oldDet = body.querySelector('.ov-det'), was = ovSel;
  var top = old ? old.scrollTop : 0, detTop = oldDet ? oldDet.scrollTop : 0;
  clearEl(body);
  if (!rows.length) { body.appendChild(emptyBox(empty)); return; }
  if (curOv === 'meal') {
    var list = mealList(rows);
    body.appendChild(list);
    list.scrollTop = top;
    return;
  }
  var view = noticeView(rows, curOv);
  body.appendChild(view);
  view.querySelector('.ov-list').scrollTop = top;
  if (ovSel === was) view.querySelector('.ov-det').scrollTop = detTop;
}

// 공지 · 종례: 왼쪽 제목 목록, 오른쪽 고른 것의 내용 · 사진. 사진을 누르면 창 가득
var ovSel = '', ovFull = false;
function rowKey(r) { return r.t + '\n' + r.detail + '\n' + (r.img || ''); }
function sizeBy(text, steps) {
  for (var i = 0; i < steps.length; i++) if (text.length <= steps[i][0]) return steps[i][1] + 'px';
  return steps[steps.length - 1][1] + 'px';
}
function noticeView(rows, kind) {
  // 처음에는 사진 있는 첫 줄, 없으면 첫 줄
  var sel = rows.filter(function (r) { return rowKey(r) === ovSel; })[0];
  if (!sel) { sel = rows.filter(function (r) { return r.img; })[0] || rows[0]; ovFull = false; }
  var wrap = makeEl('div', 'ov-split'), list = makeEl('ol', 'ov-list'), det = makeEl('div', 'ov-det'), items = [];
  function show(r) {
    ovSel = rowKey(r);
    wrap.className = 'ov-split' + (ovFull && r.img ? ' full' : '');
    items.forEach(function (li, i) {
      li.classList.toggle('on', rows[i] === r);
      li.setAttribute('aria-current', rows[i] === r ? 'true' : 'false');
    });
    clearEl(det);
    det.scrollTop = 0;
    var title = makeEl('h3', 'ov-det-t', r.t);
    title.style.fontSize = sizeBy(r.t, r.img ? [[20, 60], [60, 48], [0, 40]] : [[18, 88], [40, 70], [100, 54], [0, 44]]);
    if (r.c) title.appendChild(clsMark());
    det.appendChild(title);
    if (r.detail) {
      var text = makeEl('p', 'ov-det-x', r.detail);
      text.style.fontSize = sizeBy(r.detail, r.img ? [[60, 42], [0, 34]] : [[60, 60], [160, 50], [0, 42]]);
      det.appendChild(text);
    }
    if (!r.img) return;
    var fig = makeEl('button', 'ov-photo');
    fig.type = 'button';
    var img = makeEl('img');
    img.alt = '공지 사진';
    img.src = r.img;
    img.onerror = function () { clearEl(fig); fig.appendChild(makeEl('span', 'ov-empty', '사진을 불러오지 못했습니다')); };
    fig.appendChild(img);
    var hint = makeEl('p', 'ov-hint');
    function say() { hint.textContent = ovFull ? '사진을 누르면 돌아가기' : '사진을 누르면 더 크게'; }
    say();
    fig.addEventListener('click', function () { ovFull = !ovFull; wrap.classList.toggle('full', ovFull); say(); armClose(); });
    det.appendChild(fig);
    det.appendChild(hint);
  }
  rows.forEach(function (r, i) {
    var li = makeEl('li', 'ov-item');
    if (kind === 'closing') li.appendChild(makeEl('span', 'ov-num', String(i + 1)));
    li.appendChild(makeEl('span', 'ov-text', r.t));
    if (r.n) li.appendChild(newMark());
    if (r.img) li.appendChild(makeEl('span', 'pic-tag', '사진'));
    if (r.c) li.appendChild(clsMark());
    li.setAttribute('role', 'button');
    li.tabIndex = 0;
    clickable(li, function () { ovFull = false; show(r); armClose(); });
    items.push(li);
    list.appendChild(li);
  });
  wrap.appendChild(list);
  wrap.appendChild(det);
  show(sel);
  return wrap;
}

// 공지 작은 창: 제목 목록. 누르면 같은 창에서 내용 · 사진, '목록'으로 돌아감
function until(r) { return r.e ? '~' + md(r.e) : ''; }
function renderSmall(body, rows, empty) {
  var closing = curOv === 'closing';
  var old = body.querySelector('.nw-list'), top = old ? old.scrollTop : Number(body.getAttribute('data-top') || 0);
  var oldDet = body.querySelector('.nw-det'), detKey = oldDet ? oldDet.getAttribute('data-key') : null, detTop = oldDet ? oldDet.scrollTop : 0;
  if (old) body.setAttribute('data-top', top);
  clearEl(body);
  if (!rows.length) { smallKey = ''; body.appendChild(emptyBox(empty)); return; }
  var sel = rows.filter(function (r) { return rowKey(r) === smallKey; })[0];
  if (sel) {
    var det = makeEl('div', 'nw-det');
    det.setAttribute('data-key', smallKey);
    var h = makeEl('h3', 'nw-title', sel.t);
    if (sel.n) h.appendChild(newMark());
    if (sel.c) h.appendChild(clsMark());
    det.appendChild(h);
    if (sel.e) det.appendChild(makeEl('p', 'nw-date', until(sel) + '까지'));
    if (sel.detail) det.appendChild(makeEl('p', 'nw-text', sel.detail));
    if (sel.img) {
      var img = makeEl('img', 'nw-img');
      img.alt = '공지 사진';
      img.src = sel.img;
      img.onerror = function () { img.replaceWith(makeEl('p', 'nw-text', '사진을 불러오지 못했습니다')); };
      det.appendChild(img);
    }
    body.appendChild(det);
    if (detKey === smallKey) det.scrollTop = detTop;
  } else {
    smallKey = '';
    var ul = makeEl('ul', 'nw-list');
    rows.forEach(function (r, i) {
      var li = makeEl('li', 'nw-item' + (r.n ? ' fresh' : ''));
      if (closing) li.appendChild(makeEl('span', 'ov-num', String(i + 1)));
      li.appendChild(makeEl('span', 'nw-t', r.t));
      if (r.n) li.appendChild(newMark());
      if (r.img) li.appendChild(makeEl('b', 'cls pic', '사진'));
      if (r.c) li.appendChild(clsMark());
      li.appendChild(makeEl('small', 'nw-until', until(r)));
      li.setAttribute('role', 'button');
      li.tabIndex = 0;
      clickable(li, function () { openSmall(rowKey(r)); });
      ul.appendChild(li);
    });
    body.appendChild(ul);
    ul.scrollTop = top;
  }
  if (!closing) body.appendChild(makeEl('p', 'nw-foot', '자세한 내용은 내 폰의 이음 앱에서'));
}
// 작은 창의 '< 목록'
function backToList() {
  closeCal();
  if (curOv === 'univ') { uId = ''; ovFull = false; renderOverlay(); armClose(); return; }
  if (curOv !== 'jinhak') { openSmall(''); return; }
  selKey = '';
  renderOverlay();
  armClose();
}
function openSmall(key) {
  smallKey = key;
  renderOverlay();
  armClose();
}
function toggleBig() {
  closeCal();
  if (curOv === 'jinhak' && ovBig) selKey = jhShown || selKey;   // 보던 것을 작은 창에서도
  ovBig = !ovBig;
  ovSel = ovBig ? smallKey : '';
  ovFull = false; smallKey = ''; ovSig = '';
  clearEl($('ov-body'));
  $('ov-body').removeAttribute('data-top');
  renderOverlay();
  armClose();
}

// 지난 종례: 날짜를 바꿔 봅니다 (오늘부터 1년 전까지). clDay 가 비면 오늘 = 칠판이 받아 둔 것
var clDay = '', clCache = {};
function ymdOf(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
function loadClosing(day) {
  var box = clCache, key = ban + '|' + day;
  if (box[key]) return box[key];
  box[key] = { wait: true };
  function done(x) {
    if (box !== clCache) return;
    box[key] = x;
    renderOverlay();
  }
  api.boardClosing(ban, day).then(function (res) {
    done(res && res.ok ? { rows: (res.closing || []).map(function (n) { return { t: String(n.t || ''), c: n.c ? 1 : 0, img: noticeImage(n.img) }; }).filter(function (n) { return n.t; }) } : { failed: true });
  }, function () { done({ failed: true }); });
  return box[key];
}
function drawDayBar() {
  var today = dayStart(getNow()), d = clDay ? parseD(clDay) : today;
  $('day-label').textContent = (d.getFullYear() === today.getFullYear() ? '' : d.getFullYear() + '년 ') + (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + DAYS[d.getDay()] + ')';
  $('day-next').disabled = $('day-today').disabled = !clDay;
  $('day-prev').disabled = daysFrom(today, ymdOf(d)) <= -365;
}
function moveClosing(step) {
  closeCal();
  var today = dayStart(getNow()), d = clDay ? parseD(clDay) : today;
  d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + step);
  clDay = step && d < today ? ymdOf(d) : '';
  if (clDay && daysFrom(today, clDay) < -365) clDay = ymdOf(new Date(today.getTime() - 365 * 864e5));
  ovSel = ''; ovFull = false; ovSig = '';
  clearEl($('ov-body'));
  renderOverlay();
  armClose();
}

// 달력: 날짜를 눌러 한 번에 이동 (오늘부터 1년 전까지)
var calMonth = null;
function closeCal() {
  $('day-cal').hidden = true;
  $('day-pick').setAttribute('aria-expanded', 'false');
}
function toggleCal() {
  if (!$('day-cal').hidden) { closeCal(); armClose(); return; }
  var d = clDay ? parseD(clDay) : dayStart(getNow());
  calMonth = new Date(d.getFullYear(), d.getMonth(), 1);
  var box = $('day-cal'), head = document.querySelector('#overlay .ov-head');
  box.style.top = (head.offsetTop + head.offsetHeight + 8) + 'px';
  box.hidden = false;
  $('day-pick').setAttribute('aria-expanded', 'true');
  drawCal();
}
function drawCal() {
  var box = $('day-cal'), today = dayStart(getNow()), y = calMonth.getFullYear(), m = calMonth.getMonth();
  var first = new Date(today.getTime() - 365 * 864e5), sel = clDay || ymdOf(today);
  clearEl(box);
  var bar = makeEl('div', 'cal-bar');
  [['<', -1, '앞 달', new Date(y, m, 0) < first], ['>', 1, '다음 달', new Date(y, m + 1, 1) > today]].forEach(function (p, i) {
    var b = makeEl('button', 'day-b', p[0]);
    b.type = 'button';
    b.setAttribute('aria-label', p[2]);
    b.disabled = p[3];
    b.addEventListener('click', function () { calMonth = new Date(y, m + p[1], 1); drawCal(); armClose(); });
    bar.appendChild(b);
    if (!i) bar.appendChild(makeEl('strong', 'cal-title', y + '년 ' + (m + 1) + '월'));
  });
  box.appendChild(bar);
  var grid = makeEl('div', 'cal-grid');
  DAYS.forEach(function (n) { grid.appendChild(makeEl('span', 'cal-w', n)); });
  for (var i = 0; i < new Date(y, m, 1).getDay(); i++) grid.appendChild(makeEl('span'));
  var last = new Date(y, m + 1, 0).getDate();
  for (var n = 1; n <= last; n++) (function (d) {
    var key = ymdOf(d);
    var b = makeEl('button', 'cal-d' + (key === sel ? ' on' : '') + (key === ymdOf(today) ? ' today' : ''), String(d.getDate()));
    b.type = 'button';
    b.disabled = d > today || daysFrom(today, key) < -365;
    b.addEventListener('click', function () { pickClosing(key); });
    grid.appendChild(b);
  })(new Date(y, m, n));
  box.appendChild(grid);
}
function pickClosing(day) {
  clDay = day === ymdOf(dayStart(getNow())) ? '' : day;
  closeCal();
  ovSel = ''; ovFull = false; ovSig = ''; smallKey = '';
  clearEl($('ov-body'));
  renderOverlay();
  armClose();
}

function armClose() {
  clearTimeout(ovTimer);
  ovTimer = setTimeout(closeOverlay, 180000);
}
// ---------- 청소 구역 ----------
// 누를 때 받고, 창이 열려 있는 동안은 칠판이 새로 받을 때 함께 받습니다
var clean = { ban: 0, rows: null, failed: false };
function loadCleaning() {
  var mine = ban;
  if (clean.ban !== mine) clean = { ban: mine, rows: null, failed: false };
  function done(res) {
    if (mine !== ban) return;
    var ok = res && res.ok;
    clean = { ban: mine, rows: ok ? res.rows || [] : clean.rows, failed: !ok };
    if (curOv === 'clean') renderOverlay();
  }
  api.boardCleaning(mine).then(done, function () { done(null); });
}
function renderCleanOv(body) {
  var rows = clean.rows || [];
  $('ov-title').textContent = '청소 구역';
  $('ov-badge').hidden = false;
  $('ov-badge').textContent = ban + '반';
  var empty = clean.rows ? '아직 등록된 청소 구역이 없어요' : clean.failed ? '청소 구역을 불러오지 못했습니다' : '불러오는 중입니다';
  var sig = 'clean' + ovBig + ban + JSON.stringify(rows) + empty;
  if (sig === ovSig) return;
  ovSig = sig;
  clearEl(body);
  if (!rows.length) { body.appendChild(emptyBox(empty)); return; }
  // 7줄부터 두 칸(왼쪽 위에서 아래로)
  var cols = rows.length > 6 ? 2 : 1, per = Math.ceil(rows.length / cols);
  var list = makeEl('ul', 'cln-list' + (cols === 1 ? ' one' : ''));
  list.style.gridTemplateRows = 'repeat(' + per + ',minmax(min-content,1fr))';
  rows.forEach(function (r) {
    var li = makeEl('li');
    li.appendChild(makeEl('span', 'cln-area', r.area));
    li.appendChild(makeEl('span', 'cln-who', r.who));
    list.appendChild(li);
  });
  body.appendChild(list);
  // 한 화면에 들어가는 가장 큰 글씨 (줄 수에 맞춰)
  var size = Math.min(54, Math.max(30, Math.floor(list.clientHeight / per * 0.56)));
  list.style.fontSize = size + 'px';
  while (size > 26 && (list.scrollHeight > list.clientHeight + 1 || list.scrollWidth > list.clientWidth + 1)) list.style.fontSize = (size -= 2) + 'px';
}

function openOverlay(kind, key) {
  closeTimetable();
  closeCal();
  curOv = kind;
  ovSig = '';
  ovSel = ''; ovFull = false;
  ovBig = kind === 'closing' || kind === 'clean';   // 처음 크기: 진학 · 공지는 작게, 종례 · 청소는 크게
  smallKey = '';
  $('ov-body').removeAttribute('data-top');
  clDay = ''; clCache = {};
  selKey = key || '';
  uDay = kind === 'univ' ? key || '' : ''; uId = '';
  ovBack = [];
  clearEl($('ov-body'));
  $('overlay').classList.add('open');
  if (kind === 'clean') loadCleaning();
  renderOverlay();
  armClose();
  $('close-btn').focus();
}
function closeOverlay() {
  ovBack = [];
  closeCal();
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
  if (preview) fitStage();   // 미리보기 자리(--pv-*)도 body 에 적어 둠
  var c = /^y5-(\w+)$/.exec(theme);
  if (c && PRESETS[c[1]]) setColour(PRESETS[c[1]]);
  setTimeout(function () { paintTt(); paintWin(); placeButtons(); }, 0);
}

// 테마 고르기: 이 기기에만 기억하고 서버 설정보다 먼저 씁니다. 교사 화면의 미리보기는 서버 설정 그대로.
var THEME_KEY = 'eum-board-theme', lastRaw = null, thumbs = null, themeTimer = null;
function savedTheme() {
  if (preview) return '';
  try {
    var t = localStorage.getItem(THEME_KEY) || '', c = /^y5-(\w+)$/.exec(t);
    return THEME_ID.test(t) && (!c || Object.hasOwn(PRESETS, c[1])) ? t : '';
  } catch (e) { return ''; }
}
function wantTheme(raw) { return savedTheme() || (THEME_ID.test(raw.theme) ? raw.theme : 'v5'); }
function pickTheme(id) {
  try { if (id) localStorage.setItem(THEME_KEY, id); else localStorage.removeItem(THEME_KEY); }
  catch (e) { setState('이 기기에 테마를 저장하지 못했습니다.'); return; }
  if (lastRaw) draw(lastRaw);
  drawThemes();
}
function drawThemes() {
  var now = lastRaw ? wantTheme(lastRaw) : theme, base = now.split('-')[0];
  clearEl($('theme-grid')); clearEl($('theme-colors'));
  THEMES.forEach(function (t) {
    var b = makeEl('button', t[0] === base ? 'on' : ''), src = thumbs && thumbs[t[0]], pic = makeEl(src ? 'img' : 'i');
    if (src) { pic.src = src; pic.alt = ''; }
    b.type = 'button';
    b.setAttribute('aria-pressed', String(t[0] === base));
    b.appendChild(pic);
    b.appendChild(makeEl('span', '', t[1]));
    b.addEventListener('click', function () { pickTheme(t[0] !== 'y5' ? t[0] : base === 'y5' ? now : 'y5-sky'); });
    $('theme-grid').appendChild(b);
  });
  $('theme-colors').hidden = base !== 'y5';
  Object.keys(COLOR_NAMES).forEach(function (id) {
    var on = now === 'y5-' + id, b = makeEl('button', on ? 'on' : ''), dot = makeEl('i');
    b.type = 'button';
    b.setAttribute('aria-pressed', String(on));
    dot.style.background = PRESETS[id];
    b.appendChild(dot);
    b.appendChild(makeEl('span', '', COLOR_NAMES[id]));
    b.addEventListener('click', function () { pickTheme('y5-' + id); });
    $('theme-colors').appendChild(b);
  });
  $('theme-reset').hidden = !savedTheme();
  clearTimeout(themeTimer);
  themeTimer = setTimeout(closeThemes, 60000);
}
function closeThemes() { clearTimeout(themeTimer); $('theme-panel').hidden = true; }
$('theme-btn').addEventListener('click', function () {
  if (!$('theme-panel').hidden) { closeThemes(); return; }
  $('theme-panel').hidden = false;
  drawThemes();
  if (!thumbs) {
    fetch('themes/thumbs.json?v=1').then(function (r) { return r.json(); })
      .then(function (t) { thumbs = t; if (!$('theme-panel').hidden) drawThemes(); }, function () {});
  }
});
$('theme-close').addEventListener('click', closeThemes);
$('theme-reset').addEventListener('click', function () { pickTheme(''); });
document.addEventListener('pointerdown', function (e) {
  if (!$('theme-panel').hidden && !e.target.closest('#theme-panel, #theme-btn')) closeThemes();
});

// 선과 모서리는 종례사항 칸을 그대로 따라갑니다.
function frameLike(el) {
  var box = document.querySelector('.card.closing');
  if (!box) return;
  var cs = getComputedStyle(box);
  ['Top', 'Left', 'Right', 'Bottom'].forEach(function (side) {
    var from = side === 'Top' ? 'Top' : 'Left', w = cs['border' + from + 'Width'];
    el.style['border' + side] = parseFloat(w) ? w + ' ' + cs['border' + from + 'Style'] + ' ' + cs['border' + from + 'Color'] : '';
  });
  el.style.borderRadius = cs.borderTopLeftRadius;
}
// 아래 버튼: 폭 = 급식 칸 - 10, 버튼 사이 틈(20)의 한가운데 = 종례 | 급식 세로선. 청소 구역은 수능 버튼 왼쪽(종례 칸 아래).
// 구분선은 버튼의 ::before 가 그립니다(버튼 자리와 따로). 색 · 굵기는 급식 칸의 위선 · 왼쪽 선 그대로.
function placeButtons() {
  var st = $('stage'), meal = document.querySelector('.card.meal');
  if (!meal || !meal.offsetWidth) return;
  var sr = st.getBoundingClientRect(), s = sr.width / st.offsetWidth, r = meal.getBoundingClientRect(), cs = getComputedStyle(meal);
  var line = function (side) {
    return cs['border' + side + 'Width'] + ' ' + cs['border' + side + 'Style'] + ' ' + cs['border' + side + 'Color'];
  };
  var left = (r.left - sr.left) / s, w = r.width / s, gap = 10;
  [['tt-btn', left + gap], ['exam-btn', left - w], ['clean-btn', left - w * 2]].forEach(function (pair) {
    var b = $(pair[0]);
    b.style.left = pair[1] + 'px';
    b.style.right = 'auto';
    b.style.width = (w - gap) + 'px';
    b.style.setProperty('--ln-y', ((r.bottom - sr.top) / s - b.offsetTop + 10) + 'px');
    b.style.setProperty('--ln-top', line('Top'));
    b.style.setProperty('--ln-left', line('Left'));
  });
  // 상담 신청: 공지사항 칸 아래 (위 선만)
  var note = document.querySelector('.card[data-ov="notice"]').getBoundingClientRect(), cb = $('cs-btn');
  cb.style.left = ((note.left - sr.left) / s) + 'px';
  cb.style.width = (note.width / s) + 'px';
  cb.style.setProperty('--ln-y', ((r.bottom - sr.top) / s - cb.offsetTop + 10) + 'px');
  cb.style.setProperty('--ln-top', line('Top'));
}
if (window.ResizeObserver) {
  var btnWatch = new ResizeObserver(placeButtons);
  ['.card.meal', '.card.closing', '.card[data-ov="notice"]'].forEach(function (q) { var el = document.querySelector(q); if (el) btnWatch.observe(el); });
}
window.addEventListener('resize', function () { setTimeout(placeButtons, 50); });

// 시간표 카드 안에 테마 배경을 한 벌 더 그려, 화면의 배경과 이어져 보이게 합니다.
function paintTt() {
  var p = $('tt-panel'), src = document.querySelector('#themeRoot .bg'), old = p.querySelector('.tt-bg');
  if (old) old.remove();
  if (p.hidden || !src || !p.offsetWidth) return;
  var d = src.cloneNode(true), a = src.getBoundingClientRect(), b = p.getBoundingClientRect(), s = b.width / p.offsetWidth;
  d.classList.add('tt-bg');
  d.style.left = ((a.left - b.left) / s - p.clientLeft) + 'px';
  d.style.top = ((a.top - b.top) / s - p.clientTop) + 'px';
  d.style.width = (a.width / s) + 'px';
  d.style.height = (a.height / s) + 'px';
  p.insertBefore(d, p.firstChild);
  frameLike(p);
}
if (window.ResizeObserver) new ResizeObserver(paintTt).observe($('tt-panel'));
window.addEventListener('resize', function () { setTimeout(paintTt, 50); });

// 청소 구역 · 종례 · 공지 창에도 같은 배경을 깝니다. 자리나 테마가 바뀐 때만 다시 그립니다.
function paintWin() {
  var ov = $('overlay'), p = ov.querySelector('.overlay'), src = document.querySelector('#themeRoot .bg'), old = p.querySelector('.tt-bg');
  if (!ov.classList.contains('themed') || !src || !p.offsetWidth) { if (old) old.remove(); return; }
  var a = src.getBoundingClientRect(), b = p.getBoundingClientRect(), s = b.width / p.offsetWidth;
  var box = [(a.left - b.left) / s - p.clientLeft, (a.top - b.top) / s - p.clientTop, a.width / s, a.height / s].map(Math.round);
  var key = box.join() + $('themeRoot').getAttribute('data-theme');
  if (old && old.getAttribute('data-key') === key) return;
  if (old) old.remove();
  var d = src.cloneNode(true);
  d.classList.add('tt-bg');
  d.setAttribute('data-key', key);
  d.style.left = box[0] + 'px'; d.style.top = box[1] + 'px'; d.style.width = box[2] + 'px'; d.style.height = box[3] + 'px';
  p.insertBefore(d, p.firstChild);
}
if (window.ResizeObserver) new ResizeObserver(paintWin).observe(document.querySelector('#overlay .overlay'));
window.addEventListener('resize', function () { setTimeout(paintWin, 50); });

// 1920x1080 기준으로 그린 화면을 창 크기에 맞춰 줄이거나 키웁니다.
function fitStage() {
  var w = window.innerWidth || 1920, h = window.innerHeight || 1080;
  var s = Math.min(w / 1920, h / 1080);
  var st = $('stage').style;
  if (preview) {   // 폰을 세워도 늘이지 않고 16:9 그대로 가운데
    var x = (w - 1920 * s) / 2, y = (h - 1080 * s) / 2, bs = document.body.style;
    st.width = '1920px'; st.height = '1080px';
    st.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + s + ')';
    bs.setProperty('--pv-x', x + 'px'); bs.setProperty('--pv-y', y + 'px');
    bs.setProperty('--pv-w', 1920 * s + 'px'); bs.setProperty('--pv-h', 1080 * s + 'px');
    return;
  }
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
  var clock = $('clock-col');   // 수능 시간표가 없는 때는 눌러도 아무 창도 안 뜸
  clock.setAttribute('aria-label', off ? '시계' : '수능 시간표 보기');
  if (off) { clock.removeAttribute('role'); clock.removeAttribute('tabindex'); }
  else { clock.setAttribute('role', 'button'); clock.setAttribute('tabindex', '0'); }
  if (off) renderCheerPill(today); else renderCsatPill(now, st);
  // 날짜가 바뀌면 '새 글' 표시도 다시
  if (ymd !== lastDay) { lastDay = ymd; renderSchedule(); if (data) { renderCards(); renderOverlay(); } }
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
  loadClasses().then(drawPickBans);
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
  lastRaw = raw;
  var want = wantTheme(raw);
  if (want !== theme) {
    // 디자인이 바뀌었으면 그림 파일을 먼저 받고 그립니다.
    var seq = ++themeSeq;
    fetch('themes/' + want.split('-')[0] + '.html?v=' + THEME_VER)
      .then(function (r) { if (!r.ok) throw new Error('theme'); return r.text(); })
      .then(function (text) { if (seq !== themeSeq) return; useTheme(want, text); lastSig = null; show(raw); },
        function () { if (seq !== themeSeq) return; ver = null; show(raw); });
    return;
  }
  themeSeq++;   // 받던 다른 테마는 버림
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

// 켜짐 · 전체화면 알림(103). 전체화면 = 화면이 보이고 (전체 화면 · F11 · 창이 화면을 꽉 채움)
var checkOff = 0, sentFull = false, sentAt = 0, checkSoon = null, cameBack = false;
function isFull() {
  if (document.visibilityState !== 'visible') return false;
  if (document.fullscreenElement) return true;
  if (window.matchMedia && matchMedia('(display-mode: fullscreen)').matches) return true;
  return window.innerWidth >= screen.width - 1 && window.innerHeight >= screen.height - 1;
}
// 알리면서 받기. 받는 모양은 eum_board 와 같게. 함수가 없거나 실패하면 예전 함수로 (미리보기는 늘 예전 함수)
function fetchBoard(mine) {
  if (preview || Date.now() < checkOff) return api.board(mine, ver);
  sentFull = isFull();
  sentAt = Date.now();
  return api.boardCheck(mine, ver, sentFull).then(function (res) {
    if (res && res.same) return res;
    if (res && res.data) return res.data;
    throw new Error('check');
  }).catch(function (err) {
    if (err && err.status === 404) checkOff = Date.now() + 600000;   // 아직 DB 에 없음: 10분 뒤 다시
    return api.board(mine, ver);
  });
}
// 전체화면이 바뀌거나 다시 보이면 2초 뒤 한 번 (잇따른 신호는 하나로)
function reportSoon(e) {
  if (preview) return;
  if (e.type === 'visibilitychange' && document.visibilityState === 'visible') cameBack = true;
  clearTimeout(checkSoon);
  checkSoon = setTimeout(function () {
    var back = cameBack && Date.now() - sentAt > 10000;
    cameBack = false;
    if (pollTimer && (back || isFull() !== sentFull)) load();
  }, 2000);
}
document.addEventListener('visibilitychange', reportSoon);
document.addEventListener('fullscreenchange', reportSoon);
window.addEventListener('resize', reportSoon);

function load() {
  var mine = ban;
  if (!mine) return;
  if (curOv === 'clean') loadCleaning();
  fetchBoard(mine).then(function (res) {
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
  if (!preview) pollTimer = setInterval(load, 60000);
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
clickable($('clock-col'), function () { if (document.body.getAttribute('data-off') !== '1') openOverlay('time'); });
// 위 D-day 가 선생님이 올린 항목이면 세부 창
$('csatBox').addEventListener('click', function (e) {
  if (hasDetail(headItem)) { e.stopPropagation(); openOverlay('jinhak', headItem.id); }
  else if (grade() !== 1) { e.stopPropagation(); openSchedule('adm'); }
});
$('schoolBox').addEventListener('click', function (e) { e.stopPropagation(); openSchedule('school'); });
// 줄(이름 · 빈 곳)을 누르면 그 줄의 일정만, 위쪽 · 시간표를 누르면 전체 일정
clickable($('exam-panel'), function () { openSchedule(''); });
[$('tiles-school'), $('tiles-exam'), $('more-school').parentNode, $('more-exam').parentNode].forEach(function (n) {
  n.addEventListener('click', function (e) {
    e.stopPropagation();
    var kind = n.getAttribute('data-kind') || '';
    openSchedule(kind, n === $('more-exam').parentNode ? moreKey : undefined);
  });
});
Array.prototype.forEach.call(document.querySelectorAll('[data-ov]'), function (n) {
  clickable(n, function () {
    var key = tapKey;
    tapKey = '';
    openOverlay(n.getAttribute('data-ov'));
    if (key && curOv === 'closing') { ovSel = key; ovSig = ''; clearEl($('ov-body')); renderOverlay(); }
  });
});
$('close-btn').addEventListener('click', stepClose);
$('ov-all').addEventListener('click', openAllAdm);
$('clean-btn').addEventListener('click', function () { openOverlay('clean'); });
if (document.fullscreenEnabled) {
  $('screen-btn').hidden = false;
  $('screen-btn').addEventListener('click', function () {
    var p = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
    if (p && p.catch) p.catch(function () {});
  });
  document.addEventListener('fullscreenchange', function () {
    // 동영상만 크게 볼 때는 칠판 버튼 글씨를 바꾸지 않습니다.
    $('screen-btn').textContent = document.fullscreenElement === document.documentElement ? '전체 화면 끄기' : '전체 화면';
  });
}
$('ov-size').addEventListener('click', toggleBig);
$('ov-list-back').addEventListener('click', backToList);
$('day-prev').addEventListener('click', function () { moveClosing(-1); });
$('day-next').addEventListener('click', function () { moveClosing(1); });
$('day-today').addEventListener('click', function () { moveClosing(0); });
$('day-pick').addEventListener('click', toggleCal);
// 창 바깥을 누르면 닫습니다. 창 안에서 밀기 시작해 밖에서 뗀 것은 닫지 않습니다.
var downOutside = false;
$('overlay').addEventListener('pointerdown', function (e) { downOutside = e.target === e.currentTarget; });
$('overlay').addEventListener('click', function (e) { if (downOutside && e.target === e.currentTarget) stepClose(); });
$('tt-btn').addEventListener('click', function () { if (ttOpen && !cs) closeTimetable(); else openTimetable(); });
$('cs-btn').addEventListener('click', function () { if (cs) closeTimetable(); else openCounsel(); });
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
function drawPickBans(count) {
  $('pickBans').textContent = '';
  Array.from({ length: count }, function (_, i) { return i + 1; }).forEach(function (n) {
    var b = makeEl('button', '', n + '반');
    b.type = 'button';
    b.addEventListener('click', function () {
      try { localStorage.setItem(BAN_KEY, String(n)); } catch (e) { /* 저장 못 해도 화면은 엽니다 */ }
      startBoard(n);
      showBanChange(n);
    });
    $('pickBans').appendChild(b);
  });
}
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

document.body.classList.add(preview ? 'preview' : 'live');
useTheme($('themeRoot').getAttribute('data-theme'));
buildClock();
fitStage();
tick();
setInterval(tick, preview ? 10000 : 200);

var first = parseBanParam(new URLSearchParams(location.search).get('ban'));
var saved = first ? 0 : savedBan();
if (first) startBoard(first);
else if (saved) { startBoard(saved); showBanChange(saved); }
else showPick('');

// 폰의 미리보기: 교사 화면에서 이 페이지로 바로 옴. [닫기] · 뒤로 버튼으로 돌아감
if (preview && window.top === window) {
  $('pv-bar').hidden = false;
  $('pv-wide').hidden = !(document.fullscreenEnabled && screen.orientation && screen.orientation.lock);
  $('pv-close').addEventListener('click', function () {
    if (history.length > 1) history.back(); else location.href = '../../eum/index.html' + (isDemo ? '?demo' : '');
  });
  $('pv-wide').addEventListener('click', function () {
    document.documentElement.requestFullscreen()
      .then(function () { return screen.orientation.lock('landscape'); })
      .catch(function () { setState('폰을 가로로 눕혀 주세요.'); });
  });
}

// 수능 시험장 모드: 새 주소로 넘어가지 않고 칠판 위에 덮어 띄웁니다(전체 화면이 풀리지 않게).
var examFrame = null;
$('exam-btn').addEventListener('click', function () {
  if (examFrame) return;   // 교사 화면의 미리보기에서도 열림
  examFrame = makeEl('iframe');
  examFrame.id = 'examFrame';
  examFrame.title = '수능 시험장 모드';
  examFrame.allow = 'fullscreen; screen-wake-lock';
  examFrame.src = 'suneung/';
  document.body.appendChild(examFrame);
  fitExam();
});
// 미리보기에서는 교실 칠판(1920×1080)에서 보이는 그대로를 줄여 한 화면에 (폰 크기로 다시 늘어놓지 않음)
var examBack = null;
function fitExam() {
  if (!preview || !examFrame) return;
  var w = window.innerWidth, h = window.innerHeight, s = Math.min(w / 1920, h / 1080), top = (h - 1080 * s) / 2, st = examFrame.style;
  st.width = '1920px'; st.height = '1080px';
  st.left = (w - 1920 * s) / 2 + 'px'; st.top = top + 'px'; st.right = st.bottom = 'auto';
  st.transformOrigin = '0 0'; st.transform = 'scale(' + s + ')';
  st.boxShadow = '0 0 0 9000px #1e1812';
  // 폰을 세우면 화면 속 버튼이 너무 작아 아래 빈 곳에 큰 버튼을 하나 더 둠
  if (!examBack) {
    examBack = makeEl('button');
    examBack.type = 'button';
    examBack.textContent = '칠판으로 돌아가기';
    examBack.style.cssText = 'position:fixed;z-index:201;left:50%;transform:translateX(-50%);min-height:44px;padding:0 20px;border:0;border-radius:8px;background:#fff;color:#3a2f25;font:700 16px Pretendard,sans-serif;white-space:nowrap';
    examBack.addEventListener('click', closeExam);
    document.body.appendChild(examBack);
  }
  examBack.style.top = (top + 1080 * s + 20) + 'px';
  examBack.hidden = top < 70;
}
function closeExam() {
  if (examFrame) examFrame.remove();
  if (examBack) examBack.remove();
  examFrame = examBack = null;
}
window.addEventListener('resize', fitExam);
window.addEventListener('message', function (e) {
  if (!examFrame || e.origin !== location.origin || e.source !== examFrame.contentWindow || e.data !== 'suneung-close') return;
  closeExam();
});

// 화면 켜짐 유지: 칠판이 보이는 동안 화면이 저절로 꺼지지 않게 (전체 화면 포함)
var wake = null, waking = false;
function keepAwake() {
  if (!navigator.wakeLock || waking || document.visibilityState !== 'visible' || (wake && !wake.released)) return;
  waking = true;
  navigator.wakeLock.request('screen')
    .then(function (w) { wake = w; }, function () {})
    .then(function () { waking = false; });
}
['visibilitychange', 'fullscreenchange', 'click'].forEach(function (ev) { document.addEventListener(ev, keepAwake); });
keepAwake();
