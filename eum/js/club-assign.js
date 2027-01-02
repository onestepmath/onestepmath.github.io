// 동아리 자동 배정 (화면 · DB 와 떨어진 순수 함수, 데모 · 실제 공통)
// students: [{ no, picks: [분야…] 순서 = 지망, fixedClub: 손으로 넣은 동아리 id | null }], clubs: [{ id, field, cap }]
// → { members: [{ no, club, rank }] (rank 0 = 희망 밖), left: [no…] }
// 손으로 넣은 학생을 먼저 앉히고 1지망 전원 → 2지망 → 3지망. 단계 안 순서는 무작위(정원을 넘으면 추첨),
// 같은 분야의 동아리가 여럿이면 채운 비율(인원/정원)이 가장 낮은 곳. 정원은 넘지 않음.
export function assign({ students, clubs }, random = Math.random) {
  const shuffle = (list) => {
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
    return list;
  };
  const rooms = clubs.map((c) => ({ id: c.id, field: c.field, cap: c.cap, n: 0 }));
  const byId = new Map(rooms.map((c) => [c.id, c]));
  const seated = new Map();   // no → { no, club, rank }
  const seat = (s, club) => { club.n++; seated.set(s.no, { no: s.no, club: club.id, rank: s.picks.indexOf(club.field) + 1 }); };
  const waiting = [];
  for (const s of students) {
    const c = s.fixedClub == null ? null : byId.get(s.fixedClub);
    if (!c) waiting.push(s);
    else if (c.n < c.cap) seat(s, c);
  }
  const rounds = Math.max(0, ...waiting.map((s) => s.picks.length));
  for (let r = 0; r < rounds; r++) {
    for (const s of shuffle(waiting.filter((x) => !seated.has(x.no) && x.picks[r] != null))) {
      const open = shuffle(rooms.filter((c) => c.field === s.picks[r] && c.n < c.cap)).sort((a, b) => a.n / a.cap - b.n / b.cap);
      if (open.length) seat(s, open[0]);
    }
  }
  return { members: [...seated.values()], left: students.filter((s) => !seated.has(s.no)).map((s) => s.no) };
}
