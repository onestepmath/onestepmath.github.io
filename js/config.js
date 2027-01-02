// Supabase 프로젝트 정보를 입력하세요. (README.md의 "설치 방법" 참고)
// 비워 두거나 예시값 그대로 두면 '데모 모드'로 동작합니다 (브라우저에만 저장되는 가상 데이터).
export const SUPABASE_URL = 'https://liqfdljmcqelidxrbwnv.supabase.co';
export const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxpcWZkbGptY3FlbGlkeHJid252Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY1NDA0ODQsImV4cCI6MjExMjExNjQ4NH0.0O2btjOMUnaatmNpshNOkKi2jtDhukktqDXSxA-e2SY'; // anon public key (공개되어도 안전)

// 보충 필요로 표시할 기본 정답률 기준 (%)
export const DEFAULT_THRESHOLD = 60;

// 과목 목록 (문제지 과목 고르기 · 학생 화면 과목 필터 순서)
export const SUBJECTS = ['공통수학1', '공통수학2', '대수', '기하', '미적분Ⅰ', '미적분Ⅱ', '확률과 통계', '실용 통계'];
// 문제지 종류 (교사가 문제지를 만들 때 고름. 여기 없는 종류도 직접 적어 넣을 수 있음)
// 난이도: 별 개수 1~5 (★5 = 고난도: 학생 '내 기록' 정답률에서 빼고 따로 보여 줌). 대시보드에서 '★ N개까지'만 거르기
export const HARD_LEVEL = 5;
export const stars = (d) => '★'.repeat(d || 2);
// 성취도 (2026-12 사용자: 정답률 대신. 별 묶음마다 성취 × 비율 → 합침). ★1 : ★2~3 : ★4~5 = 3 : 5 : 2
// 묶음 성취 = 맞힌 수 ÷ (푼 수 + 낸 문제지의 심화 중 아직 안 푼 수) — 안 풀면 0, 도전해서 맞히면 오르기만 함
// 그 난이도 문제가 아예 없으면(푼 것도 · 남은 것도 없음) 그 묶음은 빼고 나머지 비율로 다시 나눔 (쉬운 유형은 높게 나와도 됨)
export const ACC_W = [0.3, 0.5, 0.2], ACC_NOTE = '별 비율 3:5:2';
export const ACC_NAMES = ['쉬운 문제 (★1)', '보통 문제 (★2~3)', '어려운 문제 (★4~5)'];
export const accBin = (d) => ((d || 2) <= 1 ? 0 : (d || 2) <= 3 ? 1 : 2);
export const newBins = () => [[0, 0, 0], [0, 0, 0], [0, 0, 0]];   // [맞힘, 푼 수, 안 푼 수]
export function addBin(x, d, ok, n, miss = 0) { x.b ||= newBins(); const e = x.b[accBin(d)]; e[0] += ok; e[1] += n; e[2] += miss; }
export function wAcc(b) {
  if (!b) return 0;
  let sw = 0, s = 0;
  b.forEach(([ok, n, miss = 0], k) => { const d = n + miss; if (d > 0) { sw += ACC_W[k]; s += (ACC_W[k] * ok) / d; } });
  return sw ? Math.round((100 * s) / sw) : 0;
}
// 학생에게 보여 줄 계산 내용: 묶음마다 맞힘 · 안 푼 수 · 성취 · 실제로 들어간 비율(%, 합 100)
export function wAccParts(b) {
  const out = (b || newBins()).map(([ok, n, miss = 0], k) => ({ k, ok, n, miss, d: n + miss, acc: n + miss ? Math.round((100 * ok) / (n + miss)) : null })).filter((x) => x.d > 0);
  const sw = out.reduce((t, x) => t + ACC_W[x.k], 0);
  out.forEach((x) => { x.raw = (100 * ACC_W[x.k]) / sw; x.w = Math.floor(x.raw); });   // 합이 100이 되게 (나머지가 큰 것부터 1씩)
  let left = 100 - out.reduce((t, x) => t + x.w, 0);
  [...out].sort((x, y) => (y.raw - y.w) - (x.raw - x.w)).forEach((x) => { if (left > 0) { x.w++; left--; } });
  return out;
}
export const KINDS = ['교과서', '학습지', '방과후', '실전 점검', '보충'];
// 방과후 문제지: 학생 메뉴 · 교사 목록 · 교실 화면에서 정규 수업과 따로
export const AFTER_KIND = '방과후';
// 문제지 순서 (2026-12 사용자: 차시가 섞여 보임): 종류(KINDS 순서, 새 종류는 뒤) → 과목 → 제목(숫자는 크기대로: 2차시 → 10차시)
export const setSort = (a, b) => {
  const ki = (s) => { const i = KINDS.indexOf(kindOf(s)); return i < 0 ? 99 : i; };
  const si = (s) => { const i = SUBJECTS.indexOf(s.subject || '확률과 통계'); return i < 0 ? 99 : i; };
  return ki(a) - ki(b) || kindOf(a).localeCompare(kindOf(b), 'ko') || si(a) - si(b)
    || (a.series_step && b.series_step ? (a.series_unit || '').localeCompare(b.series_unit || '', 'ko', { numeric: true }) || a.series_step - b.series_step || (a.series_no || 0) - (b.series_no || 0) : 0)
    || a.title.localeCompare(b.title, 'ko', { numeric: true });
};
// 057 단원 문제집 (058 이름: 단원마다 고정 문제지 STEP 1 ★1~3 · STEP 2 ★2~4 · STEP 3 ★3~5)
export const SERIES = [null, { name: 'STEP 1', stars: '★1~3' }, { name: 'STEP 2', stars: '★2~4' }, { name: 'STEP 3', stars: '★3~5' }];
export const SERIES_PASS = 70;
// 과목 → 단원 → 유형 (교육과정 순서, 유형별 연습 목록에 씀 — 2026-12 사용자: 과목이 늘면 유형이 너무 길게 나열됨)
// 여기에 없는 유형은 그 과목의 '기타' 단원으로. 과목이 없으면 단원 없이 유형만
export const UNIT_TYPES = {
  '대수': [
    ['Ⅰ. 지수와 로그', ['거듭제곱근', '지수법칙', '지수법칙의 활용', '지수의 정수 조건', '로그의 뜻과 성질', '로그의 조건과 식 변형', '상용로그의 활용']],
    ['Ⅱ. 지수함수와 로그함수', ['방정식과 함수의 관계', '지수·로그함수의 그래프와 이동', '그래프 위의 좌표·길이·넓이', '역함수와 직선 대칭', '지수·로그 방정식과 부등식', '치환하는 지수·로그 방정식과 부등식', '최대·최소와 대소 비교', '그래프의 교점과 실근', '절댓값을 포함한 함수']],
    ['Ⅲ. 삼각함수', ['일반각과 부채꼴', '삼각함수의 뜻과 관계식', '삼각함수의 각 변환', '삼각함수의 주기와 최대·최소', '삼각함수 그래프와 도형', '삼각방정식', '삼각부등식', '삼각방정식의 실근 개수와 합']],
    ['Ⅳ. 삼각함수의 활용', ['사인법칙과 코사인법칙', '삼각형과 사각형의 넓이', '삼각형과 원', '도형 복합 활용']],
    ['Ⅴ. 등차수열과 등비수열', ['수열의 뜻', '등차수열', '등차수열의 합', '등비수열', '등비수열의 합', '등차·등비수열의 조건 활용']],
    ['Ⅵ. 수열의 합, 수학적 귀납법', ['시그마와 거듭제곱의 합', '항이 지워지는 수열의 합', '합과 일반항의 관계', '수열과 함수의 관계', '수열의 귀납적 정의', '규칙이 반복되는 점화식', '역추적', '경우가 나뉘는 점화식', '수학적 귀납법']],
  ],
  '미적분Ⅰ': [
    ['Ⅰ. 함수의 극한과 연속', ['함수의 극한', '우극한과 좌극한', '함수의 극한에 대한 성질', '미정계수와 극한의 대소 관계', '극한으로 다항함수 정하기', '함수의 연속', '연속함수의 성질', '연속과 불연속 따지기']],
    ['Ⅱ. 미분', ['미분계수', '미분가능성과 연속성', '미분가능성 판정', '도함수', '다항함수의 미분법', '다항함수의 접선', '접선과 접하는 조건']],
    ['Ⅲ. 미분의 활용', ['평균값 정리', '함수의 증가와 감소', '함수의 극대와 극소', '함수의 그래프', '인수와 접함으로 식 세우기', '삼차함수의 개형과 비율', '사차함수의 개형과 비율', '차함수와 거리곱', '방정식과 부등식에의 활용', '실근의 개수', '절댓값과 합성함수의 그래프', '최대 · 최소와 부등식', '속도와 가속도']],
    ['Ⅳ. 적분', ['부정적분', '부정적분의 계산', '정적분', '정적분의 성질', '정적분으로 정의된 함수', '대칭성과 주기성의 정적분', '곡선과 넓이', '넓이와 비율관계', '수직선 위의 속도와 거리', '위치와 움직인 거리']],
  ],
  '미적분Ⅱ': [
    ['Ⅰ. 수열의 극한', ['수열의 극한', '수열의 극한값의 계산', '등비수열의 극한', '급수의 수렴과 발산', '등비급수', '등비급수의 도형 활용']],
    ['Ⅱ. 미분법', ['지수함수와 로그함수의 극한', '자연로그와 지수·로그함수의 극한', '지수함수와 로그함수의 미분', '삼각함수의 덧셈정리', '덧셈정리의 활용', '삼각함수의 극한', '사인함수와 코사인함수의 미분', '함수의 몫의 미분법', '합성함수의 미분법']],
    ['Ⅲ. 도함수의 활용', ['음함수와 역함수의 미분법', '매개변수로 나타낸 함수의 미분법', '접선의 방정식', '이계도함수와 곡선의 오목 · 볼록', '함수의 그래프의 개형', '함수의 최댓값과 최솟값', '방정식에의 활용', '부등식에의 활용', '평면 운동의 속도와 가속도']],
    ['Ⅳ. 적분법', ['여러 가지 함수의 부정적분과 정적분', '치환적분법과 부정적분', '정적분의 치환적분법', '부분적분법과 부정적분', '정적분의 부분적분법', '정적분과 급수의 합', '곡선으로 둘러싸인 도형의 넓이', '입체도형의 부피', '속도와 거리, 곡선의 길이']],
  ],
  '확률과 통계': [
    ['Ⅰ. 경우의 수', ['합의 법칙·곱의 법칙', '기준을 정해 경우 나누기', '여사건으로 세기', '순열과 조합의 관계', '이웃하는·이웃하지 않는 배열',
      '중복순열', '조건이 있는 중복순열', '같은 것이 있는 순열', '조건이 있는 같은 것이 있는 순열', '중복조합', '방정식의 정수해 (중복조합)',
      '이항정리 – 특정 항의 계수', '이항계수의 성질', '함수의 개수', '치역·합성 조건이 있는 함수', '최단 경로의 수']],
    ['Ⅱ. 확률', ['시행과 사건', '수학적 확률 (경우의 수 활용)', '통계적 확률', '확률의 덧셈정리', '여사건의 확률', '조건부확률', '확률의 곱셈정리',
      '사건의 독립과 종속', '독립시행의 확률', '조건이 있는 수학적 확률 (배열·함수·중복조합)', '표·비율로 주어진 조건부확률',
      '시행이 이어지는 조건부확률 (주머니·주사위)', '독립시행의 활용 (점수·점의 이동)']],
    ['Ⅲ. 확률분포', ['이산확률변수와 확률분포', '이산확률변수의 평균·분산', '확률분포 구하기 (공·주사위 시행)', '이항분포', '이항분포의 활용',
      '연속확률변수와 확률밀도함수', '정규분포의 성질', '정규분포와 표준화', '정규분포의 활용', '이항분포와 정규분포의 관계']],
    ['Ⅳ. 통계적 추정', ['표본평균의 분포', '표본평균의 활용 (이산 모집단)', '모평균의 추정', '모비율의 추정']],
  ],
  // 중학교 · 고1 도형 복습 (과목과 상관없이 유형별 연습에만 나옴. SUBJECTS 에는 넣지 않음)
  '도형 복습': [
    ['Ⅰ. 삼각형', ['직각삼각형의 길이', '이등변삼각형과 정삼각형', '합동과 닮음', '각의 이등분선과 중선', '삼각형의 외심·내심·무게중심', '넓이의 비']],
    ['Ⅱ. 원', ['원주각과 중심각', '원에 내접하는 사각형', '원에서 만나는 두 직선', '원의 접선']],
    ['Ⅲ. 좌표평면', ['좌표평면의 점과 직선', '좌표평면의 원과 직선']],
  ],
};
// 유형 → [단원, 단원 안 순서]
export function unitOf(subject, cat) {
  const us = UNIT_TYPES[subject];
  if (!us) return [null, 999];
  for (const [u, cs] of us) { const i = cs.indexOf(cat); if (i >= 0) return [u, i]; }
  return ['기타', 999];
}   // 최근 3회 처음 점수 평균 이 % 이상 + 시간 목표 안이면 다음 STEP 추천
export const SERIES_KIND = '단원 문제집';
export const seriesLabel = (s) => (s.series_step ? `${SERIES[s.series_step].name}${s.series_no ? ` · ${s.series_no}회` : ''}` : '');
// 종류가 비어 있는 옛 문제지: 제목으로 짐작
export const kindOf = (s) => s.kind || (/차시/.test(s.title) ? '학습지' : /보충/.test(s.title) ? '보충' : '실전 점검');

// 문제지 하나를 풀 수 있는 횟수 (처음 1번 + 다시 풀기 2번). SQL submit_attempt 와 같게
export const MAX_TRIES = 3;
// 052 개인정보 수집 · 이용 동의 안내문 판 — 안내문(index.html dlg-consent)을 고치면 1 올림 → 모든 학생이 다음 로그인 때 다시 동의
export const CONSENT_VER = 4;   // 2026-12 판 4: 펜 풀이 2주 보관, 틀린 문제 풀이는 해결할 때까지 (판 3: 맞힌 풀이를 이름 없이 수업 시간에 보여 줄 수 있음 · 판 2: 세특 참고 · 관찰 기록)
// 다시 풀기는 마지막으로 푼 날(한국 날짜)부터 이 날수 뒤부터 (SQL retry_days()와 같게)
export const RETRY_DAYS = 3;
// 한국 날짜 번호(1970-01-01부터 며칠째)
export const kstDay = (t) => Math.floor((new Date(t).getTime() + 9 * 3600e3) / 864e5);

// 풀이 시간 목표 등급 (9등급제 누적 비율, 1등급 4% … 8등급 96%). SQL grade_cuts() 와 같게
export const GRADE_CUTS = [0.04, 0.11, 0.23, 0.40, 0.60, 0.77, 0.89, 0.96];
export const DEFAULT_TARGET_GRADE = 2;   // 처음 목표 등급 (학생이 '내 기록'에서 바꿈, 기기에 기억)
export const TIME_MIN_TAKERS = 10;
// 예상 풀이 시간 (035, SQL time_est_base · time_est_weight 와 같게): ★마다 1~8등급 초(null = 맞히면 달성) × 문항 배수(time_factor)
export const TIME_EST_BASE = {
  1: [10, 15, 25, 40, 60, 80, 100, null], 2: [40, 60, 90, 120, 150, null, null, null], 3: [90, 135, 180, null, null, null, null, null],
  4: [180, 270, null, null, null, null, null, null], 5: [360, null, null, null, null, null, null, null] };
export const TIME_EST_WEIGHT = 10;   // (038부터 기준 계산에 안 씀)
export const timeEst = (diff, factor) => (TIME_EST_BASE[diff] || TIME_EST_BASE[2]).map((t) => (t == null ? null : Math.round(t * (factor ?? 1))));
// 등급별 기준 시간 = 예상 시간만 (038, SQL blend_targets 와 같게: 학생 기록으로 기준이 움직이지 않는 '고정된 자'). data · n 은 안 씀
export const blendTargets = (est) => {
  const t = [...est];
  for (let g = 6; g >= 0; g--) if (t[g] != null && t[g + 1] != null && t[g] > t[g + 1]) t[g] = t[g + 1];   // 높은 등급이 더 길지 않게
  return t;
};       // 기준 시간을 계산할 최소 응시 학생 수. SQL time_min_takers() 와 같게
// 문항 하나의 등급별 기준 시간 → 맞힌 문제의 시간 지수 (기준이 없으면(맞히기만 하면 달성) 1, 3배에서 자름)
export const timeRatio = (sec, target) => (target == null ? 1 : Math.min(sec / Math.max(target, 1), 3));

// 수업 참여 점수 (042, 2026-12 사용자와 의논: 10점, 정답은 안 넣음 — 성실히 하면 누구나 10점)
// x = live_seen 한 줄 { live_at, first_at, answered, wrote, away_n, pen }, n = 문항 수
// 제때 들어옴 2(5분 넘으면 1) · 문제 풀기 4(답한 비율) · 풀이 쓰기 2(풀이 쓴 비율, 펜 칸 없는 폰이면 문제 풀기 6) · 자리 지킴 2(벗어남 0번 2, 1~2번 1, 3번+ 0)
export const CLASS_LATE_MIN = 5;
export function classPoints(x, n) {
  n = Math.max(1, n || 1);
  const lateMin = (Date.parse(x.first_at) - Date.parse(x.live_at)) / 60e3;
  const answered = Math.min(x.answered || 0, n), ans = Math.min(x.solved ?? x.answered ?? 0, answered), wr = Math.min(x.wrote || 0, n), away = x.away_n || 0, pen = x.pen !== false;
  const parts = {
    join: lateMin > CLASS_LATE_MIN ? 1 : 2,
    solve: (ans / n) * (pen ? 4 : 6),
    write: pen ? (wr / n) * 2 : 0,
    seat: away === 0 ? 2 : away <= 2 ? 1 : 0,
  };
  const total = Math.round(parts.join + parts.solve + parts.write + parts.seat);
  const why = [];
  if (parts.join < 2) why.push(`${Math.round(lateMin)}분 늦게 들어왔어요`);
  if (ans < n) why.push(`답한 문제 ${ans}/${n}${ans < answered ? ' (빨리 찍은 답은 빼요)' : ''}`);
  if (pen && wr < n) why.push(`풀이 쓴 문제 ${wr}/${n}`);
  if (away) why.push(`화면을 ${away}번 벗어났어요`);
  return { total, parts, why };
}
