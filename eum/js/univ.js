// 대학별 일정 제목 풀이와 지원 현황 맞추기. 칠판(board.js)과 교사 화면이 함께 씀.
// 제목 = "대학 이름 + 일정 종류", 한 전형만 해당하면 끝에 [전형]. 예: 충남대 1단계 합격자 발표 [학생부종합]
export const U_KINDS = [['1단계 합격자 발표', /\s*1\s*단계\s*합격자?\s*발표$/], ['최초 합격자 발표', /\s*최초\s*합격자?\s*발표$/],
  ['추가 합격 발표', /\s*(추가\s*합격자?|충원(\s*합격자?)?)\s*발표$/], ['논술고사', /\s*논술(\s*(고사|시험|전형))?$/], ['면접', /\s*면접(\s*(고사|시험|전형|평가))?$/]];
export const EXAMPLE = /^[(（]\s*예시\s*[)）]\s*/;
const TRACK = /\s*\[([^[\]]*)\]\s*$/;
// 못 나누면 '그 밖'에 제목 전체가 이름
export function univPart(title) {
  const m0 = TRACK.exec(title), track = m0 ? m0[1].trim() : '';
  const s = String(title).replace(TRACK, '').replace(EXAMPLE, '');
  for (const [kind, re] of U_KINDS) {
    const m = re.exec(s);
    if (m && m.index > 0) return { kind, name: s.slice(0, m.index), track };
  }
  return { kind: '그 밖', name: s, track };
}
// '충남대학교 [본교]' = '충남대'. 캠퍼스는 따로 떼어 둘 다 적혀 있고 서로 다를 때만 다른 곳으로
export function univKey(text) {
  let campus = '';
  const take = (_, c) => { const v = c.replace(/\s|캠퍼스|캠$/g, ''); if (v && !/^(본교|본|분교|제?[12])$/.test(v)) campus = v; return ' '; };
  const key = String(text).replace(EXAMPLE, '').replace(/[(（[]([^()（）[\]]*)[)）\]]/g, take).replace(/(\S+)\s*캠퍼스/g, take)
    .replace(/\s/g, '').replace(/^국립/, '').replace(/여자대학교|여자대학|여자대/g, '여대').replace(/교육대학교|교육대/g, '교대')
    .replace(/외국어대학교|외국어대/g, '외대').replace(/과학기술대학교|과학기술대/g, '과기대').replace(/대학교/g, '대').replace(/대학$/, '대');
  return { key, campus };
}
const flat = (s) => String(s || '').replace(/\s|전형/g, '');
// 그 일정(제목)이 그 지원 한 건({univ, track})에 해당하는가
export function applies(title, a) {
  const p = univPart(title), t = univKey(p.name), u = univKey(a.univ);
  if (!u.key || !t.key.startsWith(u.key)) return false;
  const campus = t.campus;
  if (campus && u.campus && campus !== u.campus) return false;
  return !flat(p.track) || flat(a.track).includes(flat(p.track));
}
// 지원 현황에는 있는데 일정이 하나도 없는 대학 이름
export function unmatched(apps, titles) {
  return [...new Set(apps.map((a) => a.univ))].filter((u) => !titles.some((t) => applies(t, { univ: u, track: univPart(t).track }))).sort((a, b) => a.localeCompare(b, 'ko'));
}

// 전자칠판의 지역 묶음: 수도권(서울 · 경기 · 인천) / 충청(대전 · 세종 · 충남 · 충북) / 그 외
export const U_REGIONS = ['수도권', '충청', '그 외'];
// 캠퍼스 표시가 본교 이름보다 먼저 (고려대(세종), 건국대 글로컬, 연세대(미래) …)
var FAR = /(원주|미래캠|[(（]\s*미래|\s미래|WISE|와이즈|경주|춘천|삼척|강릉)/i;
var CHUNG = /(세종캠|[(（]세종|\s세종|천안|아산|충주|글로컬|당진|서산|홍성|금산|제천)/;
var SEOUL = /^(가천|건국|서정|가톨릭대|강남|강서|경기|경인|경희|고려대|광운|국민|단국|대진|덕성|동국|동덕|루터|명지|삼육|상명|서강|서경|서울|성결|성공회|성균관|성신|세종|수원|숙명|숭실|신한|아신|아주|안양|연세|용인|을지|이화|인천|인하|장로회|중앙대|차의과|총신|추계|평택|한경|한국공학|한국산업기술|한국성서|한국예술|한국외|한국체|한국항공|항공대|한성|한세|한신|한양|협성|홍익|화성|KC|감리교|감신|칼빈)/;
var CC = /^(가톨릭꽃동네|건양|공주|극동|꽃동네|나사렛|남서울|대전|목원|배재|백석|서원|선문|세명|순천향|우송|유원|중부|청운|청주|충남|충북|침례|카이스트|KAIST|코리아텍|한국교원|교원대|한국과학기술원|한국교통|교통대|한국기술교육|한국침례|한남|한밭|한서|호서|U1|유원)/i;
export function regionOf(name) {
  var s = String(name).replace(EXAMPLE, '').trim(), n = s.replace(/^국립\s*/, '').replace(/\s+/g, '');
  if (FAR.test(s) || /^(가톨릭관동|가톨릭상지)/.test(n)) return '그 외';
  if (CHUNG.test(s)) return '충청';
  if (SEOUL.test(n)) return '수도권';
  return CC.test(n) ? '충청' : '그 외';
}
