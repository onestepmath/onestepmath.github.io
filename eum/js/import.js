// 엑셀(.xlsx) · CSV 파일을 브라우저 안에서만 읽어 표로 만들고, 동아리 설문 결과 · 학생 명단의 열을 찾아 검사함 (108)
// 파일은 어디에도 보내지 않음. 화면과 떨어진 순수 함수라 node 로도 시험할 수 있음
import { readXlsxSheets, xlsxFileProblem } from './xlsx.js?v=8';

const MAX_ROWS = 3000;
const noSpace = (v) => String(v ?? '').replace(/\s/g, '');
const two = (n) => String(n).padStart(2, '0');

// RFC 4180: 따옴표 안의 쉼표 · 줄바꿈 · "" 처리
export function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  const s = String(text).replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.map((cells, i) => ({ line: i + 1, cells })).filter((r) => r.cells.some((v) => v.trim()));
}

// readXlsxSheets 의 pick: 첫 시트를 글자 표로. 날짜 칸은 'YYYY-MM-DD hh:mm:ss'
export function tablePick(rows, styles, from1904) {
  const out = [];
  for (const r of rows) {
    const cells = Array.from({ length: r.cells.length }, (_, i) => {
      const c = r.cells[i];
      if (!c) return '';
      if (typeof c.value !== 'number' || !styles[c.style]) return String(c.value);
      const d = new Date(Date.UTC(1899, 11, 30) + Math.round((c.value + (from1904 ? 1462 : 0)) * 86400) * 1000);
      return `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())}`;
    });
    if (cells.some((v) => v.trim())) out.push({ line: r.n, cells });
  }
  return out.length ? out : null;
}

// 첫 줄 = '학번' 칸이 있는 줄(양식의 제목 · 설명 줄은 건너뜀), 없으면 맨 첫 줄
export function splitTable(rows) {
  let at = rows.findIndex((r) => r.cells.filter((v) => v.trim()).length > 1 && r.cells.some((v) => noSpace(v).includes('학번')));
  if (at < 0) at = 0;
  const head = (rows[at]?.cells || []).map((v) => v.trim()), body = rows.slice(at + 1);
  if (!body.length) throw new Error('제목 줄 아래에 내용이 없어요.');
  if (body.length > MAX_ROWS) throw new Error(`줄이 너무 많아요 (${MAX_ROWS}줄까지).`);
  const width = Math.max(head.length, ...body.map((r) => r.cells.length));
  return { head: Array.from({ length: width }, (_, i) => head[i] || ''), body };
}

export async function readTable(file) {
  const csv = /\.csv$/i.test(file.name);
  const why = csv ? (file.size > 5 * 1048576 ? '파일이 너무 커요 (5MB까지).' : '') : xlsxFileProblem(file);
  if (why) throw new Error(why);
  const buffer = await file.arrayBuffer();
  if (csv) {
    let text;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(buffer); }
    catch { text = new TextDecoder('euc-kr').decode(buffer); }   // 엑셀에서 'CSV(쉼표로 분리)'로 저장한 파일
    return splitTable(parseCsv(text));
  }
  // 보이는 시트를 모두 받아(빈 것도) 개수를 알고, 내용이 있는 첫 시트만 씀
  const found = await readXlsxSheets(buffer, (r, s, f) => tablePick(r, s, f) || [], '파일에 내용이 없어요.', true);
  return firstSheet(found);
}
export function firstSheet(found) {
  const at = found.findIndex((x) => x.rows.length);
  if (at < 0) throw new Error('파일에 내용이 없어요.');
  const table = splitTable(found[at].rows);
  if (found.length > 1) table.sheetNote = `${at ? '' : '첫 '}시트 '${found[at].name}'만 읽었어요.`;
  return table;
}

// 제목 줄에서 열 짐작 (-1 = 없음). 한 열은 한 번만
export function guessColumns(head) {
  const used = new Set();
  const take = (test) => {
    const i = head.findIndex((h, k) => !used.has(k) && test(noSpace(h)));
    if (i >= 0) used.add(i);
    return i;
  };
  const time = take((h) => /타임스탬프|timestamp|제출시/i.test(h));
  const no = take((h) => h.includes('학번'));
  const name = take((h) => /이름|성명/.test(h) && !h.includes('동아리'));
  const picks = [1, 2, 3].map((k) => take((h) => new RegExp(`(^|\\D)${k}(지망|순위)`).test(h)));
  const wish = take((h) => /하고싶은|활동/.test(h));
  if (picks.every((i) => i < 0)) picks[0] = take((h) => /희망|분야/.test(h));
  return { time, no, name, picks, wish };
}

export function studentNo(v) {
  const s = noSpace(v).replace(/\.0+$/, '');
  return /^\d{5}$/.test(s) ? s : null;
}
export const banOfNo = (no) => Number(no.slice(1, 3));

// '2027. 1. 2 오후 3:04:05' · '2027-01-02 15:04' · '1/2/2027 3:04 PM' → 비교할 수 있는 수 (못 읽으면 null)
export function readTime(v) {
  const s = String(v || '');
  let y, m, d, rest, hit = /(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})[일.]?(.*)/.exec(s);
  if (hit) [, y, m, d, rest] = hit;
  else if ((hit = /(\d{1,2})\/(\d{1,2})\/(\d{4})(.*)/.exec(s))) [, m, d, y, rest] = hit;
  else return null;
  const t = /(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(rest);
  let h = t ? +t[1] : 0;
  if (/오후|PM/i.test(rest) && h < 12) h += 12;
  if (/오전|AM/i.test(rest) && h === 12) h = 0;
  return Date.UTC(+y, m - 1, +d, h, t ? +t[2] : 0, t ? +(t[3] || 0) : 0);
}

const REASONS = ['학번 모양 아님', '이름이 비었거나 너무 김', '명단의 이름과 다름', '명단에 없음', '지망이 비었거나 겹침', '분야를 맞추지 않음', '쓰지 않는 반', '우리 반이 아님', '학번이 두 번 나옴'];
function problemBox() {
  const map = new Map();
  return {
    add(reason, line, text) { (map.get(reason) || map.set(reason, []).get(reason)).push({ line, text }); },
    list: () => REASONS.filter((r) => map.has(r)).map((reason) => ({ reason, lines: map.get(reason).sort((a, b) => a.line - b.line) })),
  };
}
const cellOf = (row, i) => (i >= 0 ? String(row.cells[i] ?? '').trim() : '');
const cleanName = (v) => String(v).replace(/\s+/g, ' ').trim();
// 지망 칸: 줄바꿈 · 겹친 빈칸은 빈칸 하나로, '없음' 같은 말은 빈칸으로
const NONE = new Set(['없음', '-', 'x', '해당없음']);
const pickText = (v) => { const t = cleanName(v); return NONE.has(noSpace(t).toLowerCase()) ? '' : t; };
export const AS_BLANK = '__blank__';   // 분야 맞추기의 '빈칸으로 보기'
// 명단에 없는 학번인데 이름이 다른 줄이 있으면 그 학번들
function twoNames(list) {
  const first = new Map(), bad = new Set();
  for (const x of list) {
    const n = noSpace(x.name);
    if (!first.has(x.no)) first.set(x.no, n);
    else if (first.get(x.no) !== n) bad.add(x.no);
  }
  return bad;
}

// 설문 결과 검사. cols = guessColumns 모양, ctx = { names: Map(학번→명단 이름), classes, have: Set(이미 희망이 있는 학번),
//   fields(조사가 있으면 그 분야, 새로 만들면 null), picks(조사의 지망 수), fieldMap: {파일의 글: 분야 | '' | AS_BLANK}, replace, add,
//   now: Map(학번→{picks, wish}) 미리보기 때 본 희망 → rows 의 from · from_wish }
export function checkSurvey(table, cols, ctx) {
  const box = problemBox();
  if (cols.no < 0 || cols.name < 0) return { fatal: "'학번'과 '이름' 열을 골라 주세요." };
  let pickCols = cols.picks.filter((i) => i >= 0);
  if (!pickCols.length) return { fatal: "'1지망' 열을 골라 주세요." };
  if (ctx.fields) pickCols = pickCols.slice(0, ctx.picks);
  // 1) 학번 · 이름 · 반을 먼저 보고, 2) 같은 학번은 마지막 줄만
  const last = new Map(), good = [];
  let dup = 0;
  table.body.forEach((row) => {
    const raw = cellOf(row, cols.no), name = cleanName(cellOf(row, cols.name)), no = studentNo(raw);
    const who = `${raw || '(학번 없음)'} ${name}`.trim();
    if (!no) return box.add('학번 모양 아님', row.line, who);
    const known = ctx.names.get(no), ban = banOfNo(no);
    if (known === undefined && (ban < 1 || ban > ctx.classes)) return box.add('쓰지 않는 반', row.line, who);
    if (known !== undefined && noSpace(known) !== noSpace(name)) return box.add('명단의 이름과 다름', row.line, `${who} (명단: ${known})`);
    if (!name || [...name].length > 20 && known === undefined) return box.add('이름이 비었거나 너무 김', row.line, who);
    good.push({ row, no, name, who, time: readTime(cellOf(row, cols.time)) ?? -Infinity, known: known !== undefined });
  });
  const clash = twoNames(good.filter((x) => !x.known));
  for (const x of good) {
    if (clash.has(x.no)) { box.add('학번이 두 번 나옴', x.row.line, x.who); continue; }
    const old = last.get(x.no);
    if (old) dup++;
    if (!old || x.time >= old.time) last.set(x.no, x);
  }
  const kept = [...last.values()].map((x) => ({ ...x, raw: pickCols.map((i) => pickText(cellOf(x.row, i))).filter(Boolean) }));
  // 분야
  const values = [...new Set(kept.flatMap((x) => x.raw))];
  let fields = ctx.fields, picks = ctx.picks, unknown = [];
  if (!fields) {
    fields = values;
    const long = values.find((f) => [...f].length > 20);
    if (long) return { fatal: `분야 이름이 20자를 넘어요: ${long.slice(0, 30)}… 지망 열을 바르게 골랐는지 확인해 주세요.` };
    if (values.length < 2 || values.length > 20) return { fatal: `분야가 ${values.length}개예요. 2~20개여야 해요. 지망 열을 바르게 골랐는지 확인해 주세요.` };
    picks = Math.min(pickCols.length, fields.length);
  }
  const own = new Map(fields.map((f) => [cleanName(f), f]));
  if (ctx.fields) unknown = values.filter((f) => !own.has(f));
  const rows = [], newOnes = [];
  let have = 0, missing = 0, cut = 0;
  for (const x of kept) {
    const got = x.raw.map((f) => own.get(f) ?? (ctx.fieldMap?.[f] || null)).filter((f) => f !== AS_BLANK);
    if (!got.length) { box.add('지망이 비었거나 겹침', x.row.line, `${x.who} (지망 없음)`); continue; }
    if (got.includes(null)) { box.add('분야를 맞추지 않음', x.row.line, `${x.who} (${x.raw.join(', ')})`); continue; }
    if (new Set(got).size !== got.length) { box.add('지망이 비었거나 겹침', x.row.line, `${x.who} (${x.raw.join(', ')})`); continue; }
    if (!x.known) {
      missing++;
      if (!ctx.add) { box.add('명단에 없음', x.row.line, x.who); continue; }
    }
    if (ctx.have.has(x.no)) { have++; if (!ctx.replace) continue; }
    const wish = [...cellOf(x.row, cols.wish).replace(/\s+/g, ' ')];
    if (wish.length > 100) cut++;
    if (!x.known) newOnes.push({ no: x.no, name: x.name });
    const seen = ctx.now?.get(x.no);
    rows.push({ no: x.no, name: x.name, picks: got.slice(0, picks), wish: wish.slice(0, 100).join('').trim(), from: seen?.picks || [], from_wish: seen?.wish || '' });
  }
  return { rows, newOnes, fields, picks, unknown, dup, have, missing, cut, problems: box.list() };
}

// 명단 검사. ctx = { names: Map(학번→이름), classes, canBan(반) }
export function checkRoster(table, cols, ctx) {
  if (cols.no < 0 || cols.name < 0) return { fatal: "첫 줄에 '학번'과 '이름'이 있어야 해요. 양식을 내려받아 적어 주세요." };
  const box = problemBox(), seen = new Map(), add = [], differ = [];
  let same = 0;
  const good = [];
  for (const row of table.body) {
    const raw = cellOf(row, cols.no), name = cleanName(cellOf(row, cols.name)), no = studentNo(raw), who = `${raw || '(학번 없음)'} ${name}`.trim();
    if (!no) { box.add('학번 모양 아님', row.line, who); continue; }
    if (!name || [...name].length > 20) { box.add('이름이 비었거나 너무 김', row.line, who); continue; }
    const ban = banOfNo(no);
    if (ban < 1 || ban > ctx.classes) { box.add('쓰지 않는 반', row.line, who); continue; }
    if (!ctx.canBan(ban)) { box.add('우리 반이 아님', row.line, who); continue; }
    good.push({ row, no, name, who });
  }
  const clash = twoNames(good.filter((x) => !ctx.names.has(x.no)));
  for (const { row, no, name, who } of good) {
    if (clash.has(no)) { box.add('학번이 두 번 나옴', row.line, who); continue; }
    if (seen.has(no)) { if (noSpace(seen.get(no)) !== noSpace(name)) box.add('학번이 두 번 나옴', row.line, who); continue; }
    seen.set(no, name);
    const old = ctx.names.get(no);
    if (old === undefined) add.push({ no, name });
    else if (noSpace(old) === noSpace(name)) same++;
    else differ.push({ no, old, name });
  }
  return { add, same, differ, problems: box.list() };
}
