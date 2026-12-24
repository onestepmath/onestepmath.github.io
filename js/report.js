// 세특 참고용 학생별 활동 요약 (CSV). 화면 · DB 없이 계산만 함 — 학생 이름은 받지도 쓰지도 않고 학번만
import { classPoints, kstDay, unitOf, timeEst, UNIT_TYPES } from './config.js?v=32';

export const ACTIVITY_HEAD = [
  '학번', '반', '수업반', '열심히 한 점',
  '푼 문제지 수', '단원 문제집 회 수', '단원 문제집', '푼 문제 수', '많이 푼 단원', '잘하는 유형', '보완할 유형',
  '다시 풀기 횟수', '틀렸던 문제 수', '다시 맞힌 문제 수', '다시 맞힌 유형', '비슷한 문제 풀이 수', '3일 뒤 복습 수', '해설 이해 표시 수',
  '유형별 연습 횟수', '유형별 연습 문제 수', '유형별 연습한 날 수', '많이 연습한 유형', '심화 도전 문제 수', '심화 맞힌 문제 수',
  '풀이 시간 흐름', '활동한 날 수', '마지막 활동일',
  '수업 참여 횟수', '수업 참여 점수 평균(10점)', '수업 중 화면 벗어난 횟수', '수업 중 풀이 쓴 문제 수',
  '관찰 칩', '관찰 메모', '수행평가 제출 수', '제출한 수행평가',
];

const day = (t) => { const d = new Date(Date.parse(t) + 9 * 3600e3); return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`; };
const byTime = (a, b) => Date.parse(a.t) - Date.parse(b.t);
const count = (keys) => { const m = new Map(); for (const k of keys) if (k) m.set(k, (m.get(k) || 0) + 1); return [...m].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]), 'ko')); };
const names = (list, n = 3) => list.slice(0, n).map(([k]) => k).join(', ');
const group = (rows) => { const m = new Map(); for (const r of rows) { if (!m.has(r.student_no)) m.set(r.student_no, []); m.get(r.student_no).push(r); } return m; };
// 과목 없이 유형 이름만으로 단원 찾기
const unitName = (cat) => { for (const s of Object.keys(UNIT_TYPES)) { const [u] = unitOf(s, cat); if (u && u !== '기타') return u; } return null; };

// data = api.activityData(), students = 뽑을 학생 [{student_no}], clsOf(학번) · groupsOf(학번) = 화면의 반 이름
export function activityRows({ students, data, problems, sets, clsOf, groupsOf }) {
  const prob = new Map(problems.map((p) => [p.id, p])), setById = new Map(sets.map((s) => [s.id, s]));
  const g = Object.fromEntries(['responses', 'attempts', 'practice', 'twins', 'classLog', 'notes', 'feedback', 'subs'].map((k) => [k, group(data[k] || [])]));
  const taskTitle = new Map((data.tasks || []).map((t) => [t.id, t.title]));
  return students.map(({ student_no: no }) => {
    const get = (k) => g[k].get(no) || [];
    const resp = get('responses').filter((r) => !r.carried), atts = get('attempts'), prac = get('practice'), twins = get('twins'), clog = get('classLog'), notes = get('notes'), subs = get('subs').filter((s) => s.complete);

    // 문제지 · 단원 문제집
    const tried = [...new Set(atts.map((a) => a.set_id))].map((id) => setById.get(id)).filter(Boolean);
    const paper = tried.filter((s) => !s.series_step), series = tried.filter((s) => s.series_step);
    const seriesText = count(series.map((s) => `${s.series_unit || '단원'} STEP ${s.series_step}`)).map(([k, n]) => `${k} ${n}회`).join(', ');
    const redo = atts.length - new Set(atts.map((a) => a.set_id)).size;

    // 문제 하나하나: 시간 순서
    const ev = [
      ...resp.map((r) => ({ pid: r.problem_id, ok: r.is_correct, t: r.created_at, sec: r.seconds, cat: r.category, diff: r.difficulty })),
      ...prac.map((r) => ({ pid: r.problem_id, ok: r.is_correct, t: r.created_at, sec: r.seconds })),
    ].sort(byTime);
    const first = new Map(), wrongAt = new Map(), fixed = new Set();
    for (const e of ev) {
      const p = prob.get(e.pid);
      e.cat ||= p?.category; e.diff ||= p?.difficulty || 2;
      if (!first.has(e.pid)) first.set(e.pid, e);
      if (!e.ok) { if (!wrongAt.has(e.pid)) wrongAt.set(e.pid, e); }
      else if (wrongAt.has(e.pid)) fixed.add(e.pid);
    }
    for (const t of twins) if ((t.is_correct || t.review_ok === true) && wrongAt.has(t.problem_id)) fixed.add(t.problem_id);
    const firsts = [...first.values()];

    // 유형: 문제마다 처음 낸 답으로, 3문제 이상 푼 유형만
    const cats = new Map();
    for (const e of firsts) { if (!e.cat) continue; const c = cats.get(e.cat) || { ok: 0, n: 0 }; c.n++; if (e.ok) c.ok++; cats.set(e.cat, c); }
    const rated = [...cats].filter(([, c]) => c.n >= 3).map(([k, c]) => [k, c.ok / c.n, c.n]);
    const strong = rated.filter((x) => x[1] >= 0.7).sort((a, b) => b[1] - a[1] || b[2] - a[2]);
    const weak = rated.filter((x) => x[1] < 0.6).sort((a, b) => a[1] - b[1] || b[2] - a[2]);

    // 유형별 연습 · 심화 도전
    const drill = prac.filter((t) => !t.src_set), chal = prac.filter((t) => t.src_set);
    const drillDays = new Set(drill.map((t) => kstDay(t.created_at))).size;
    const drillCats = count(drill.map((t) => prob.get(t.problem_id)?.category));
    const chalN = new Set(chal.map((t) => t.problem_id)).size, chalOk = new Set(chal.filter((t) => t.is_correct).map((t) => t.problem_id)).size;

    // 풀이 시간: 처음에 맞힌 문제의 (걸린 시간 ÷ 난이도별 예상 시간)을 앞 절반 · 뒤 절반으로 비교 (5초 이하는 뺌)
    const ratios = firsts.filter((e) => e.ok && e.sec > 5).sort(byTime).map((e) => Math.min(e.sec / (timeEst(e.diff)[0] || 60), 3));
    let trend = '';
    if (ratios.length >= 10) {
      const h = Math.floor(ratios.length / 2), avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
      const r = avg(ratios.slice(-h)) / avg(ratios.slice(0, h));
      trend = r < 0.85 ? '빨라짐' : r > 1.15 ? '느려짐' : '비슷함';
    }

    const times = [...atts.map((x) => x.created_at), ...prac.map((x) => x.created_at), ...twins.map((x) => x.created_at), ...twins.map((x) => x.review_at), ...clog.map((x) => x.live_at), ...subs.map((x) => x.submitted_at)].filter(Boolean);
    const days = new Set(times.map(kstDay)).size;
    const last = times.length ? times.reduce((a, b) => (Date.parse(b) > Date.parse(a) ? b : a)) : null;

    const points = clog.map((x) => classPoints(x, setById.get(x.set_id)?.problem_ids.length || 1).total);
    const away = clog.reduce((t, x) => t + (x.away_n || 0), 0), wrote = clog.reduce((t, x) => t + (x.wrote || 0), 0);
    const tags = count(notes.map((n) => n.tag));
    const memo = notes.filter((n) => (n.body || '').trim()).sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))
      .map((n) => `${day(n.created_at)} ${n.tag ? `[${n.tag}] ` : ''}${n.body.replace(/\s+/g, ' ').trim()}${n.ctx ? ` (${n.ctx})` : ''}`).join(' / ');
    const done = [...new Set(subs.map((s) => s.task_id))].map((id) => taskTitle.get(id)).filter(Boolean);
    const reviews = twins.filter((t) => t.review_at).length;

    const effort = [
      fixed.size ? `틀린 문제 ${fixed.size}개를 다시 맞힘` : '',
      redo ? `문제지 다시 풀기 ${redo}번` : '',
      drill.length ? `유형별 연습 ${drill.length}번(${drillDays}일)` : '',
      series.length ? `단원 문제집 ${series.length}회` : '',
      chalN ? `심화 ${chalN}문제 도전` : '',
      clog.length ? `수업 ${clog.length}번 참여${away ? '' : '(화면 이탈 없음)'}` : '',
      tags.length ? `관찰: ${tags.map(([t, c]) => `${t} ${c}번`).join(', ')}` : '',
      done.length ? `수행평가 ${done.length}개 제출` : '',
    ].filter(Boolean).join('; ');

    return [
      no, clsOf(no), groupsOf(no), effort,
      paper.length, series.length, seriesText, first.size, names(count(firsts.map((e) => unitName(e.cat)))), names(strong), names(weak),
      redo, wrongAt.size, fixed.size, names(count([...fixed].map((pid) => wrongAt.get(pid).cat))), twins.length, reviews, get('feedback').filter((f) => f.understood).length,
      drill.length, new Set(drill.map((t) => t.problem_id)).size, drillDays, names(drillCats), chalN, chalOk,
      trend, days, last ? day(last) : '',
      clog.length, points.length ? (points.reduce((a, b) => a + b, 0) / points.length).toFixed(1) : '', away, wrote,
      tags.map(([t, c]) => `${t} ${c}`).join(', '), memo, done.length, done.join(', '),
    ];
  });
}

// 엑셀용 CSV (BOM + CRLF). = + - @ 로 시작하는 칸은 앞에 ' 를 붙여 수식으로 읽히지 않게
export function toCsv(rows) {
  const cell = (v) => {
    let s = String(v ?? '').slice(0, 30000);
    if (/^[\s]*[=+\-@＝＋－＠]|^[\t\r\n]/.test(s)) s = "'" + s;
    return `"${s.replace(/"/g, '""')}"`;
  };
  return '\ufeff' + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
