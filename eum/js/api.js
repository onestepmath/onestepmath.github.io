// 이음 데이터 계층: Supabase(실제) 또는 데모(localStorage). 두 쪽은 같은 함수 목록.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../../js/config.js?v=33';
import { offName } from './holidays.js?v=1';

const demoByUrl = (() => { const q = new URLSearchParams(location.search).get('demo'); return q !== null && q !== '0'; })();
export const isDemo = !SUPABASE_URL || !SUPABASE_ANON_KEY || demoByUrl;

import { easyPinReason } from '../../js/grade.js';
import { EVENT_CATS, ADM_CATS, cleanLine, cleanText, parseLink, parseFormLink, isFormEditLink, FORM_LINK_MSG, dayCount, schoolYear, eventKey } from './schedule.js?v=5';

// 이름 → 로그인 이메일 (js/api.js loginEmail, SQL colleague_email 과 같게)
export function loginEmail(id) {
  const v = String(id || '').trim();
  if (v.includes('@')) return v;
  const n = v.replace(/\s/g, '').toLowerCase();
  return 'c' + [...new TextEncoder().encode(n)].map((b) => b.toString(16).padStart(2, '0')).join('') + '@t.mathquiz.app';
}

// 반 수 (1~20, 기본 10). 화면은 loadClasses() 뒤에 classCount 를 씁니다
export let classCount = 10;
export async function loadClasses() {
  try { classCount = (await api.classes()) || 10; } catch { /* 못 읽으면 지금 값 */ }
  return classCount;
}
const BAD_CLASSES = '반 수는 1~20 사이로 골라 주세요.';

const BAD_LOGIN = '이름이나 비밀번호가 맞지 않아요. 가입 신청을 했다면 승인 뒤에 로그인할 수 있어요.';

export const STU_CONSENT_VER = 1;   // 이음 학생 동의 안내문 판
const OTHER_BAN = '다른 반에 이미 올라 있는 학번이 있어요. 부장 선생님께 알려 주세요.';

async function anonRpc(name, args) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  if (!res.ok) throw Object.assign(new Error('불러오지 못했어요.'), { status: res.status });
  return res.json();
}

// 공지 사진 주소: 저장소 경로(086) 또는 데모의 data URL 만 통과, 나머지는 ''
const NOTICE_BUCKET = 'eum-notices';
const IMG_PATH = /^(a|\d|1\d|20)\/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.jpg$/;
const IMG_DATA = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/;
export function noticeImage(v) {
  const s = String(v || '');
  if (isDemo) return IMG_DATA.test(s) ? s : '';
  return IMG_PATH.test(s) ? `${SUPABASE_URL}/storage/v1/object/public/${NOTICE_BUCKET}/${s}` : '';
}
const dataUrl = (blob) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(r.result);
  r.onerror = () => reject(new Error('사진을 읽지 못했어요.'));
  r.readAsDataURL(blob);
});

// 사진을 남겨 두는 마지막 날 (SQL eum_photo_until 과 같게). '0' = 끝나는 날까지(공지)
export function photoUntil(end, keep) {
  const [y, m, d] = end.split('-').map(Number);
  const iso = (t) => new Date(t).toISOString().slice(0, 10);
  const months = { '1m': 1, '3m': 3 }[keep];
  if (keep === '0') return end;
  if (months) return iso(Date.UTC(y, m - 1 + months, Math.min(d, new Date(Date.UTC(y, m + months, 0)).getUTCDate())));
  if (keep === 'year') return iso(Date.UTC(m > 2 ? y + 1 : y, 2, 0));
  return iso(Date.UTC(y, m - 1, d + 7));
}

// ===================== Supabase =====================
let sb;
async function client() {
  if (!sb) {
    // 저장 키를 따로 정하지 않음 → 수학앱 교무실과 같은 로그인 세션
    const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
    sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  }
  return sb;
}
function ok({ data, error }) {
  if (error) throw new Error(error.message);
  return data;
}
const rpc = async (name, args) => ok(await (await client()).rpc(name, args));
// 학생용 함수는 실패를 {"error": "..."} 로 돌려줌
async function stu(name, args) {
  const res = await rpc(name, args);
  if (res?.error) throw Object.assign(new Error(res.error), { server: true });
  return res;
}
const email = async () => (await (await client()).auth.getSession()).data.session?.user?.email?.toLowerCase() || null;

// 사진 파일 올리기 · 지우기 (eum-notices 저장소)
const bucket = async () => (await client()).storage.from(NOTICE_BUCKET);
async function upload(folder, blob) {
  const path = `${folder}/${crypto.randomUUID()}.jpg`;
  ok(await (await bucket()).upload(path, blob, { contentType: 'image/jpeg', cacheControl: '86400' }));
  return path;
}
async function dropFiles(paths) {
  const list = (paths || []).filter(Boolean);
  if (list.length) await (await bucket()).remove(list);   // 못 지워도 글 저장은 그대로
}
// 표 저장: 새 사진을 먼저 올리고, 저장 뒤 안 쓰게 된 파일 · 저장 못 한 줄의 새 파일을 지움
async function sheetSave(folder, rows, run) {
  const up = new Map();
  try {
    const send = [];
    for (const { photo, ...r } of rows) {
      if (photo) { r.image = await upload(folder, photo); up.set(r.key, r.image); } else if (photo === null) r.image = '';
      send.push(r);
    }
    const res = await run(send);
    await dropFiles([...(res.drop || []), ...(res.conflicts || []).map((c) => up.get(c.key))]);
    return res;
  } catch (e) {
    // 연결이 끊긴 경우는 저장됐을 수도 있어 올린 파일을 남김 (깨진 그림이 생기지 않게)
    if (!/fetch|network/i.test(e.message)) await dropFiles([...up.values()]);
    throw e;
  }
}

const supabaseApi = {
  // 반 수는 로그인 전 화면(교사 가입 · 칠판)에서도 읽음
  async classes() { return await anonRpc('eum_classes', {}); },
  async setClasses(n) { await rpc('eum_set_classes', { p_count: n }); },
  // 반 수를 n 으로 줄이면 숨는 학생 수 (부장 · 관리자)
  async hiddenStudents(n) {
    const { count, error } = await (await client()).from('eum_roster').select('student_no', { count: 'exact', head: true }).gt('ban', n);
    if (error) throw new Error(error.message);
    return count || 0;
  },
  // 로그인 안 함: null / 이음 교사 아님: { email, staff: null }
  async me() {
    const e = await email();
    if (!e) return null;
    if (!(await rpc('eum_role'))) return { email: e, staff: null };
    const staff = ok(await (await client()).from('eum_staff').select('email,name,role,ban,active,jinhak').eq('email', e).maybeSingle());
    return { email: e, staff };
  },
  async signIn(id, password) {
    const { error } = await (await client()).auth.signInWithPassword({ email: loginEmail(id), password });
    if (error) throw new Error(/invalid login/i.test(error.message) ? BAD_LOGIN : error.message);
  },
  async signOut() { await (await client()).auth.signOut({ scope: 'local' }); },
  async signup(name, ban, pw) {
    const res = await rpc('eum_signup', { p_name: name, p_ban: ban, p_pw: pw });
    if (res?.error) throw new Error(res.error);
  },
  async changePassword(pw) { ok(await (await client()).auth.updateUser({ password: pw })); },
  async listSignups() { return await rpc('eum_list_signups'); },
  async approve(e, role, ban) { await rpc('eum_approve', { p_email: e, p_role: role, p_ban: ban }); },
  async reject(e) { await rpc('eum_reject', { p_email: e }); },
  async listStaff() {
    return ok(await (await client()).from('eum_staff').select('email,name,role,ban,active,jinhak').order('added_at'));
  },
  async setRole(e, role, ban) { await rpc('eum_set_role', { p_email: e, p_role: role, p_ban: ban }); },
  async setActive(e, on) { await rpc('eum_set_active', { p_email: e, p_on: on }); },
  async setJinhak(e, on) { await rpc('eum_set_jinhak', { p_email: e, p_on: on }); },
  async resetPw(e, pw) { await rpc('eum_reset_pw', { p_email: e, p_pw: pw }); },
  async remove(e) { await rpc('eum_remove', { p_email: e }); },
  // 학생 (로그인 없이)
  async studentLogin(no, name, pin) { return stu('eum_student_login', { p_no: no, p_name: name, p_pin: pin }); },
  async studentSignup(no, name, pin, ver) { return stu('eum_student_signup', { p_no: no, p_name: name, p_pin: pin, p_consent_ver: ver }); },
  async studentHome(no, name, pin) { return stu('eum_student_home', { p_no: no, p_name: name, p_pin: pin }); },
  async studentConsent(no, name, pin, ver) { return stu('eum_student_consent', { p_no: no, p_name: name, p_pin: pin, p_ver: ver }); },
  // 학생 명단 (표 권한은 078 RLS: 부장 · 관리자는 모든 반, 담임은 자기 반)
  async listRoster(ban) {
    return ok(await (await client()).from('eum_roster').select('student_no,student_name,ban,joined_at').eq('ban', ban).order('student_no'));
  },
  async saveRoster(rows) {
    const { error } = await (await client()).from('eum_roster').upsert(rows, { onConflict: 'student_no' });
    if (error) throw new Error(/row-level security/i.test(error.message) ? OTHER_BAN : error.message);
  },
  async removeRoster(no) { ok(await (await client()).from('eum_roster').delete().eq('student_no', no)); },
  // 가입한 학생 수 (부장 · 관리자 = 모든 반. 수만 받음)
  async joinedCount() {
    const res = await (await client()).from('eum_roster').select('student_no', { count: 'exact', head: true }).lte('ban', classCount).not('joined_at', 'is', null);
    ok(res);
    return res.count || 0;
  },
  // 학생 가입 받기 (100): 관리자 · 부장 · 담임. 닫히는 시각(닫혀 있으면 null)
  async studentSignupWindow() { return await rpc('eum_student_signup_window'); },
  async setStudentSignup(open) { return await rpc('eum_set_student_signup', { p_open: open }); },
  async studentResetPin(no) { await rpc('eum_student_reset_pin', { p_no: no }); },
  // ── 외부활동 출석부 (102) ──
  async attBans(day) { return rpc('eum_att_bans', { p_day: day }); },
  async attGet(day, ban) { return rpc('eum_att_get', { p_day: day, p_ban: ban }); },
  async attMark(day, no, slot, val) { await rpc('eum_att_mark', { p_day: day, p_no: no, p_slot: slot, p_val: val }); },
  async attNote(day, no, note) { await rpc('eum_att_note', { p_day: day, p_no: no, p_note: note }); },
  async attClose(day, ban, slot) { await rpc('eum_att_close', { p_day: day, p_ban: ban, p_slot: slot }); },
  async attReopen(day, ban, slot) { await rpc('eum_att_reopen', { p_day: day, p_ban: ban, p_slot: slot }); },
  async attFill(day, ban, slot) { return rpc('eum_att_fill', { p_day: day, p_ban: ban, p_slot: slot }); },
  async attSummary(day) { return rpc('eum_att_summary', { p_day: day }); },
  async attProxyList(ban) { return rpc('eum_att_proxy_list', { p_ban: ban }); },
  async attProxyAdd(ban, teacher, from, to) { await rpc('eum_att_proxy_add', { p_ban: ban, p_email: teacher, p_from: from, p_to: to }); },
  async attProxyRemove(id) { await rpc('eum_att_proxy_remove', { p_id: id }); },
  // ── 상담 예약 (106) ──
  async counselList(ban) { return rpc('eum_counsel_list', { p_ban: ban }); },
  async counselOpen(ban, o) { return rpc('eum_counsel_open', { p_ban: ban, p_from: o.from || null, p_to: o.to || null, p_dows: o.dows, p_start: o.start, p_end: o.end, p_minutes: o.minutes }); },
  async counselAssign(id, no, move) { await rpc('eum_counsel_assign', { p_id: id, p_no: no, p_move: move }); },
  async counselRelease(id, no) { await rpc('eum_counsel_release', { p_id: id, p_no: no }); },
  async counselRemove(id) { await rpc('eum_counsel_remove', { p_id: id }); },
  async counselClear(ban, from, to) { return rpc('eum_counsel_clear', { p_ban: ban, p_from: from, p_to: to }); },
  async counselToday() { return rpc('eum_counsel_today'); },
  async studentCounsel(no, name, pin) { return stu('eum_student_counsel', { p_no: no, p_name: name, p_pin: pin }); },
  async studentCounselBook(no, name, pin, id) { return stu('eum_student_counsel_book', { p_no: no, p_name: name, p_pin: pin, p_id: id }); },
  async studentCounselCancel(no, name, pin) { return stu('eum_student_counsel_cancel', { p_no: no, p_name: name, p_pin: pin }); },
  // 동아리 희망 조사 · 배정 (108)
  async clubGet() { return rpc('eum_club_get'); },
  async clubPickFor(o) { await rpc('eum_club_pick_for', { p_survey: o.survey, p_no: o.no, p_from: o.from, p_from_wish: o.fromWish, p_picks: o.picks, p_wish: o.wish }); },
  async clubSurveySave(o) { await rpc('eum_club_survey_save', { p_id: o.id || null, p_base: o.base ?? null, p_title: o.title, p_fields: o.fields, p_picks: o.picks, p_due: o.due || null }); },
  async clubState(id, base, state) { await rpc('eum_club_state', { p_id: id, p_base: base, p_state: state }); },
  async clubSurveyDelete(id) { await rpc('eum_club_survey_delete', { p_id: id }); },
  async clubSave(survey, base, c) { await rpc('eum_club_save', { p_survey: survey, p_base: base, p_id: c.id || null, p_name: c.name, p_field: c.field, p_cap: c.cap || null, p_teacher: c.teacher, p_place: c.place }); },
  async clubRemove(id, base) { await rpc('eum_club_remove', { p_id: id, p_base: base }); },
  async clubAssignSave(survey, base, members) { await rpc('eum_club_assign_save', { p_survey: survey, p_base: base, p_members: members }); },
  async clubMove(no, club, from) { await rpc('eum_club_move', { p_no: no, p_club: club, p_from: from }); },
  async clubImport(o) { return rpc('eum_club_import', { p_survey: o.survey, p_base: o.base, p_title: o.title, p_fields: o.fields, p_picks: o.picks, p_rows: o.rows, p_replace: o.replace, p_add: o.add }); },
  async rosterImport(rows) { return rpc('eum_club_roster_import', { p_rows: rows }); },
  async studentClub(no, name, pin) { return stu('eum_student_club', { p_no: no, p_name: name, p_pin: pin }); },
  async studentClubPick(no, name, pin, survey, picks, wish) { return stu('eum_student_club_pick', { p_no: no, p_name: name, p_pin: pin, p_survey: survey, p_picks: picks, p_wish: wish }); },
  // 칠판(로그인 없음): 빈 시간 보기 · 학번으로 신청
  async boardCounsel(ban) { return anonRpc('eum_board_counsel', { p_ban: ban }); },
  async boardCounselBook(ban, no, id) { return anonRpc('eum_board_counsel_book', { p_ban: ban, p_no: no, p_id: id }); },
  // ── 전자칠판 (081) ──
  // 칠판(로그인 없음): 교사 로그인과 섞이지 않게 anon 키로만 부름
  async board(ban, ver) { return anonRpc('eum_board', { p_ban: ban, p_ver: ver || null }); },
  // 칠판이 켜짐 · 전체화면을 알리고, 바뀐 때만 자료를 받음 (103). { same } 또는 { sig, data }
  async boardCheck(ban, sig, full) { return anonRpc('eum_board_check', { p_ban: ban, p_sig: sig || null, p_full: !!full }); },
  // 교사 화면: 반마다 마지막 신호. 아직 DB 에 없으면 null → 줄을 숨김
  async boardStates() {
    try { return await rpc('eum_board_states'); } catch (e) { if (/eum_board_states|schema cache/i.test(e.message)) return null; throw e; }
  },
  async boardTt(ban, num) { return anonRpc('eum_board_tt', { p_ban: ban, p_num: num }); },
  async boardClosing(ban, date) { return anonRpc('eum_board_closing', { p_ban: ban, p_date: date }); },
  // 청소 구역 (090)
  async boardCleaning(ban) { return anonRpc('eum_board_cleaning', { p_ban: ban }); },
  async sheetCleaning(ban) { return await rpc('eum_sheet_cleaning', { p_ban: ban }); },
  async saveCleaningSheet(ban, rows) { return await rpc('eum_save_cleaning', { p_ban: ban, p_rows: rows }); },
  async sheetNotices(ban, kind) { return await rpc('eum_sheet_notices', { p_ban: ban, p_kind: kind }); },
  async saveNoticeSheet(ban, kind, rows) { return sheetSave(ban, rows, (send) => rpc('eum_save_notices', { p_ban: ban, p_kind: kind, p_rows: send })); },
  async saveEventSheet(rows) { return await rpc('eum_save_events', { p_rows: rows }); },
  async saveAdmissionSheet(rows) { return sheetSave('a', rows, (send) => rpc('eum_save_admissions', { p_rows: send })); },
  async itemImages() { return await rpc('eum_item_images'); },
  async setItemImage(type, id, ban, photo, keep) {
    const image = photo ? await upload(ban, photo) : photo === null ? '' : null;
    try {
      await dropFiles(await rpc('eum_set_item_image', { p_type: type, p_id: id, p_image: image, p_keep: keep }));
    } catch (e) { if (image) await dropFiles([image]); throw e; }
  },
  async expireImages() { await dropFiles(await rpc('eum_expire_images')); },
  async sendVideo(v) { await rpc('eum_send_video', { p_ban: v.ban, p_mode: v.mode, p_video_id: v.id, p_start: v.start, p_title: v.title }); },
  async listVideos() { return await rpc('eum_list_videos'); },
  async stopVideo(key) { await rpc('eum_stop_video', { p_key: key }); },
  async boardSettings() { return await rpc('eum_board_settings'); },
  async setTheme(ban, theme) { await rpc('eum_set_theme', { p_ban: ban, p_theme: theme }); },
  async setGrade(grade) { await rpc('eum_set_grade', { p_grade: grade }); },
  async listTimetables() { return await rpc('eum_list_timetables'); },
  async saveTimetables(students) { return await rpc('eum_save_timetables', { p_students: students }); },
  // ── 일정 · 입시 안내 (082) ──
  async listEvents() { return await rpc('eum_list_events'); },
  async saveEvent(e) { await rpc('eum_save_event', { p_id: e.id || null, p_date: e.date || null, p_end: e.end || null, p_ban: e.ban, p_cat: e.category, p_text: e.text }); },
  async deleteEvent(id) { await rpc('eum_delete_event', { p_id: id }); },
  async addEvents(items) { return await rpc('eum_add_events', { p_items: items }); },
  async listAdmissions() { return await rpc('eum_list_admissions'); },
  // ── 지원 현황 (097 · 099). 아직 DB 에 없으면 null → 화면에서 숨김 ──
  async applyList() {
    try { return await rpc('eum_apply_list'); } catch (e) { if (/eum_apply_list|schema cache/i.test(e.message)) return null; throw e; }
  },
  async applySave(rows) { return await rpc('eum_apply_save', { p_rows: rows.map(appOnly) }); },
  async applyClear() { return await rpc('eum_apply_clear'); },
  async saveAdmission(a) { await rpc('eum_save_admission', { p: a }); },
  async deleteAdmission(id, image) { await rpc('eum_delete_admission', { p_id: id }); await dropFiles([image]); },
  async addAdmissions(items) { return await rpc('eum_add_admissions', { p_items: items }); },
  async addAdmissionDefaults() { return await rpc('eum_add_admission_defaults'); },
  async studentSchedule(no, name, pin) { return stu('eum_student_schedule', { p_no: no, p_name: name, p_pin: pin }); },
  // ── 신청 받기 · 설문지 (083) ──
  async listRecruits() { return await rpc('eum_list_recruits'); },
  async saveRecruit(r) { return await rpc('eum_save_recruit', { p: r }); },
  async closeRecruit(id, closed) { await rpc('eum_close_recruit', { p_id: id, p_closed: closed }); },
  async deleteRecruit(id, image) { await rpc('eum_delete_recruit', { p_id: id }); await dropFiles([image]); },
  async listForms() { return await rpc('eum_list_forms'); },
  async saveForm(f) { return await rpc('eum_save_form', { p: f }); },
  async deleteForm(id, image) { await rpc('eum_delete_form', { p_id: id }); await dropFiles([image]); },
  async studentForms(no, name, pin) { return stu('eum_student_forms', { p_no: no, p_name: name, p_pin: pin }); },
  // 신청 · 취소: 정원 · 마감 같은 거절은 {ok:false, message, full, closed} 그대로 돌려줌
  async studentApply(no, name, pin, id, choice, answer) { return stu('eum_student_apply', { p_no: no, p_name: name, p_pin: pin, p_id: id, p_choice: choice, p_answer: answer }); },
  async studentCancel(no, name, pin, id) { return stu('eum_student_cancel', { p_no: no, p_name: name, p_pin: pin, p_id: id }); },
  // ── 오늘의 할 일 (094: 마감일 · 받는 사람 · 완료 확인) ──
  async listTodos() { return await rpc('eum_todo_list'); },
  async doneTodos() { return await rpc('eum_todo_done_list'); },
  async addTodo(t) { return await rpc('eum_todo_add', { p_text: t.text, p_id: t.id, p_due: t.due, p_to: t.to, p_track: t.track }); },
  async setTodoDone(no, done) { await rpc('eum_todo_check', { p_no: no, p_done: done }); },
  async deleteTodo(no) { await rpc('eum_todo_delete', { p_no: no }); },
  async todoStatus(no) { return await rpc('eum_todo_status', { p_no: no }); },
  async listEvening() { return await rpc('eum_evening_list'); },
  async saveEvening(days, slots, kind, memo) { await rpc('eum_evening_save', { p_days: days, p_slots: slots, p_kind: kind, p_memo: memo }); },
  async listMyTt() { return await rpc('eum_my_tt_list'); },
  async saveMyTt(dow, period, subject, room) { await rpc('eum_my_tt_save', { p_dow: dow, p_period: period, p_subject: subject, p_room: room }); },
};

// 2028 대입 기본 일정 (데모용. 실제 목록은 082 의 eum_add_admission_defaults 와 같게)
// [날짜, 끝나는 날, 제목, 내용, 예정]
const ADM_DEFAULTS = [
  ['2027-03-24', '', '3월 학력평가', '고3 첫 전국연합학력평가', true],
  ['2027-05-11', '', '5월 학력평가', '전국연합학력평가', true],
  ['2027-05-31', '', '수시 모집요강 발표', '대학별 누리집에서 확인\n전형 · 최저 기준 · 제출 서류 살펴보기', true],
  ['2027-06-03', '', '6월 모의평가', '평가원 시행', true],
  ['2027-07-08', '', '7월 학력평가', '전국연합학력평가', true],
  ['2027-08-25', '', '9월 모의평가', '평가원 시행 · 올해는 8월 예정', true],
  ['2027-08-31', '', '학생부 작성 기준일', '수시에 반영되는 학생부 마감', true],
  ['2027-09-20', '2027-09-23', '수시 원서접수', '대학마다 이 가운데 3일 이상\n대학별 마감 시각 꼭 확인', false],
  ['2027-09-24', '2027-12-20', '수시 전형 기간', '면접 · 논술 · 실기\n대학별 날짜가 겹치는지 확인', false],
  ['2027-10-19', '', '10월 학력평가', '전국연합학력평가', true],
  ['2027-11-18', '', '수능', '08:10까지 입실\n통합사회 · 통합과학 모두 응시', false],
  ['2027-12-10', '', '수능 성적 통지', '수시 최저 기준 충족 확인', false],
  ['2027-12-21', '', '수시 합격자 발표', '대학별 발표일이 다름', false],
  ['2027-12-22', '2027-12-24', '수시 합격자 등록', '등록 기간 3일', false],
  ['2027-12-26', '2027-12-30', '수시 충원 발표', '마지막 날 18시까지\n등록 12월 31일까지', false],
  ['2028-01-03', '2028-01-06', '정시 원서접수', '대학마다 이 가운데 3일 이상', false],
  ['2028-02-10', '', '정시 합격자 발표', '등록 2월 11일 ~ 14일', false],
];
const admFrom = ([date, end, title, text, tentative], me) => ({
  id: crypto.randomUUID(), category: '일정', title, text, date, end, tentative, link: '', author: me.name, owner: me.email, at: Date.now(),
});
const noTitleSpace = (x) => x.title.replace(/\s+/g, '') + '|' + x.date;

// SQL eum_check_event 와 같은 검사
function checkEvent(db, x) {
  if (!inRange(db, x.ban)) throw new Error('대상 반을 다시 선택해 주세요.');
  if (!canEdit(db, x.ban)) throw new Error('이 대상의 일정을 넣을 권한이 없습니다.');
  if (!EVENT_CATS.includes(x.category)) throw new Error('분류를 다시 선택해 주세요.');
  if (!x.date) throw new Error('날짜를 올바르게 입력해 주세요.');
  if (x.end < x.date) throw new Error('끝나는 날은 시작일보다 빠를 수 없습니다.');
  if (dayCount(x.date, x.end) > 100) throw new Error('기간은 100일 이하로 넣어 주세요.');
  if (x.text.length < 1 || x.text.length > 100) throw new Error('내용은 1자 이상 100자 이하로 입력해 주세요.');
}
// SQL eum_admission_row 와 같은 검사
function admissionRow(a) {
  const x = { category: a.category, title: cleanLine(a.title), text: cleanText(a.text), date: a.date || '', end: a.end || '', tentative: !!a.tentative, link: String(a.link || '').trim() };
  if (!ADM_CATS.includes(x.category)) throw new Error('분류를 다시 선택해 주세요.');
  if (x.title.length < 1 || x.title.length > 60) throw new Error('제목은 1자 이상 60자 이하로 입력해 주세요.');
  if (x.text.length > 1000) throw new Error('내용은 1000자 이하로 입력해 주세요.');
  if (x.end && (!x.date || x.end < x.date)) throw new Error('끝나는 날은 날짜와 같거나 뒤여야 합니다.');
  if (x.end && dayCount(x.date, x.end) > 200) throw new Error('기간은 200일 이하로 넣어 주세요.');
  if (x.end === x.date) x.end = '';
  if (x.link && !parseLink(x.link)) throw new Error('링크는 http:// 또는 https:// 로 시작하는 주소만 넣을 수 있습니다.');
  return x;
}
// 진학 안내를 쓰고 고치는 사람: 관리자 · 부장 · 진학 담당 (담당끼리는 서로의 글도)
const canAddAdm = (me) => ['관리자', '부장'].includes(me.role) || !!me.jinhak;
const byStart = (a, b) => a.date.localeCompare(b.date) || a.at - b.at;
const newest = (a, b) => b.at - a.at;

// SQL 083 과 같은 도우미
const GONE = '이미 삭제되었거나 찾을 수 없습니다. 새로고침해 주세요.';
const kstStamp = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 16).replace('T', ' ');
const targetsOf = (db) => Array.from({ length: classesOf(db) + 1 }, (_, b) => b).filter((b) => canEdit(db, b));
const canEditOwn = (db, me, x) => canEdit(db, x.ban) && (['관리자', '부장'].includes(me.role) || x.owner === me.email);
const isOwnApply = (a, no, name) => a.sid === no && noSpace(a.name).toLowerCase() === noSpace(name).toLowerCase();
function stuMe(db, no, name, pin) {
  const v = verify(db, no, name, pin);
  if (v.status !== 'ok') deny('처음 화면에서 비밀번호를 먼저 정해 주세요.');
  return v.r;
}
function recruitOptions(list) {
  const out = [];
  for (const o of list || []) {
    const name = cleanLine(o.name), cap = String(o.cap ?? '').trim();
    if (!name && !cap) continue;
    if (!name) throw new Error('정원만 적은 줄이 있습니다. 항목 이름을 넣어 주세요.');
    if (name.length > 40) throw new Error('항목 이름은 40자 이하로 입력해 주세요.');
    if (out.some((v) => v.name === name)) throw new Error('같은 이름의 항목이 두 번 있습니다.');
    if (cap && !/^\d{1,3}$/.test(cap)) throw new Error('정원은 1~999 숫자로 넣거나 비워 주세요.');
    out.push({ name, cap: Number(cap || 0) });
  }
  if (!out.length) throw new Error('선택 항목을 하나 이상 넣어 주세요.');
  if (out.length > 30) throw new Error('선택 항목은 30개까지입니다.');
  return out;
}
// 모집 · 설문지 가짜 자료 (없으면 채움)
async function loadSignups() {
  const db = await loadBoard();
  if (db.recruits) return db;
  const after = (n) => new Date(Date.parse(kstDay()) + n * 86400000).toISOString().slice(0, 10);
  const boss = db.staff[0], dam = db.staff.find((s) => s.role === '담임') || boss, at = Date.now();
  const rc = (i, who, x) => ({ id: crypto.randomUUID(), text: '', question: '', closed: false, date: '', ban: 0, ...x, author: who.name, owner: who.email, at: at - i });
  const a = rc(1, boss, { title: '(예시) 면접 프로그램', text: '(예시) 방과 후 2시간 합니다.', date: after(10), question: '희망 학과', options: [{ name: 'A조 (월)', cap: 5 }, { name: 'B조 (수)', cap: 2 }] });
  const b = rc(2, dam, { title: '(예시) 3반 상담 신청', ban: 3, date: after(6), options: [{ name: '점심시간', cap: 0 }, { name: '방과 후', cap: 8 }] });
  const ap = (rid, sid, name, choice, answer) => ({ rid, sid, name, ban: +sid.slice(1, 3), choice, answer, at: kstStamp() });
  db.recruits = [a, b];
  db.applies = [
    ap(a.id, '10113', '정하늘', 'B조 (수)', '(예시) 교육학과'), ap(a.id, '10301', '배지훈', 'B조 (수)', '=컴퓨터학과'), ap(a.id, '10313', '한다온', 'A조 (월)', '(예시) 간호학과'),
    ap(b.id, '10313', '한다온', '방과 후', ''),
  ];
  db.forms = [
    { id: crypto.randomUUID(), title: '(예시) 상담 희망 조사', link: 'https://forms.gle/example', text: '(예시) 1분이면 됩니다.', date: after(5), ban: 0, author: boss.name, owner: boss.email, at },
    { id: crypto.randomUUID(), title: '(예시) 3반 체험 활동 동의', link: 'https://docs.google.com/forms/d/e/example/viewform', text: '', date: after(-3), ban: 3, author: dam.name, owner: dam.email, at: at - 1 },
  ];
  save(db);
  return db;
}

// ===================== 데모 (이 브라우저에만 저장) =====================
const KEY = 'eum-demo-v4';
const SEED_PW = 'demo1234';   // 데모 계정 암호 (가짜 데이터)
async function hash(pw) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('eum-demo:' + pw));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
async function load() {
  try { const db = JSON.parse(localStorage.getItem(KEY)); if (db?.staff && db.roster) return db; } catch { /* 새로 만듦 */ }
  const h = await hash(SEED_PW);
  const staff = [['관리자', '관리자', null], ['김부장', '부장', null], ['이담임', '담임', 3], ['정담임', '담임', 5], ['박선생', '교사', null]]
    .map(([name, role, ban]) => ({ email: loginEmail(name), name, role, ban, active: true, jinhak: name === '박선생', math: name === '관리자' }));
  const db = {
    staff, me: null,
    users: Object.fromEntries(staff.map((s) => [s.email, h])),
    // 가짜 학생. 10101 · 10301 은 이음에 가입한 학생(비밀번호 3847)
    roster: [['10101', '김민준'], ['10113', '정하늘'], ['10114', '학생A'], ['10301', '배지훈'], ['10313', '한다온'], ['10314', '학생B']]
      .map(([student_no, student_name]) => ({ student_no, student_name, ban: +student_no.slice(1, 3), joined_at: ['10101', '10301'].includes(student_no) ? new Date().toISOString() : null })),
    accounts: { 10101: { pin: '3847' }, 10301: { pin: '3847' } },   // 이음 학생 비밀번호 (수학앱과 따로)
    tries: [],
    signups: [['최선생', 5], ['정선생', null]].map(([name, ban]) => ({ email: loginEmail(name), name, ban, hash: h, had_account: false, created_at: new Date().toISOString() })),
  };
  save(db);
  return db;
}
function save(db) { localStorage.setItem(KEY, JSON.stringify(db)); }

// SQL 과 같은 규칙
function need(db, target) {
  const me = db.staff.find((s) => s.email === db.me && s.active);
  if (!me || !['관리자', '부장'].includes(me.role)) throw new Error('부장만 할 수 있어요.');
  if (target === undefined) return { me };
  const t = db.staff.find((s) => s.email === target);
  if (!t) throw new Error('교사를 찾지 못했어요. 새로고침해 주세요.');
  if (t.role === '관리자' && me.role !== '관리자') throw new Error('관리자 계정은 관리자만 바꿀 수 있어요.');
  return { me, t };
}
function checkRole(me, role, ban) {
  if (!['관리자', '부장', '담임', '교사'].includes(role)) throw new Error('역할을 다시 골라 주세요.');
  if (role === '관리자' && me.role !== '관리자') throw new Error('관리자는 관리자만 정할 수 있어요.');
  if (role === '담임' && !ban) throw new Error('담임은 담당 반을 골라 주세요.');
}
const banOf = (role, ban) => (['담임', '관리자'].includes(role) ? ban : null);
const noSpace = (s) => String(s || '').replace(/\s/g, '');
function needSignupRole(db) {
  const me = db.staff.find((s) => s.email === db.me && s.active);
  if (!me || !['관리자', '부장', '담임'].includes(me.role)) throw new Error('부장 · 담임 선생님만 바꿀 수 있어요.');
}
function canEdit(db, ban) {
  const me = db.staff.find((s) => s.email === db.me && s.active);
  return !!me && (['관리자', '부장'].includes(me.role) || (me.role === '담임' && me.ban === ban && ban <= classesOf(db)));
}
const classesOf = (db) => db.classes || 10;
const isHeadMe = (db) => db.staff.some((s) => s.email === db.me && s.active && ['관리자', '부장'].includes(s.role));
const inRange = (db, ban, from = 0) => ban >= from && ban <= classesOf(db);
function checkBan(db, ban, msg = '대상 반을 다시 선택해 주세요.') { if (!inRange(db, ban)) throw new Error(msg); }
const deny = (msg) => { throw Object.assign(new Error(msg), { server: true }); };
const TOO_MANY = '여러 번 틀려서 잠시 막혔어요. 10분 뒤에 다시 해 주세요.';
const STU_FAIL = '학번 · 이름 · 비밀번호를 확인해 주세요. 여러 번 틀리면 잠깐 잠겨요.';
const inRoster = (db, no, name) => db.roster.find((r) => r.student_no === no && noSpace(r.student_name) === noSpace(name));
// 가입 받기: 교사가 한 번도 정하지 않았으면 열림으로 봄
const signupUntil = (db) => (db.signupUntil === undefined ? new Date(Date.now() + 864e5).toISOString()
  : db.signupUntil && Date.parse(db.signupUntil) > Date.now() ? db.signupUntil : null);
const CLOSED = '지금은 새로 가입할 수 없어요. 처음이면 담임 선생님께 말씀해 주세요. (학번을 잘못 넣지 않았는지도 확인해 주세요)';
function verify(db, no, name, pin) {
  const r = inRoster(db, no, name), a = db.accounts[no];
  if (!a) {
    if (!signupUntil(db)) deny(CLOSED);
    if (!r && db.roster.some((x) => x.student_no === no)) deny(STU_FAIL);
    return { r, status: 'new' };
  }
  if (!r) deny(STU_FAIL);
  if (a.pin == null) return { r, status: 'new' };
  if (a.locked > Date.now()) deny('비밀번호를 여러 번 틀려서 잠겼어요. 10분 뒤에 다시 하거나 담임 선생님께 초기화를 부탁해 주세요.');
  if (a.pin !== pin) {
    a.fail = (a.fail || 0) + 1;
    if (a.fail % 5 === 0) a.locked = Date.now() + (a.fail >= 10 ? 36e5 : 6e5);
    save(db); deny(STU_FAIL);
  }
  a.fail = 0; a.locked = 0; save(db);
  return { r, status: 'ok' };
}

// 칠판 데모 자료: 없으면 가짜 공지 · 시간표를 채움
const kstDay = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
const themeOf = (db, ban) => (ban && db.settings['theme:' + ban]) || db.settings.theme || 'v5';
// 일정 · 입시 가짜 자료 (오늘을 기준으로)
function seedSchedule(db) {
  const today = kstDay();
  const after = (n) => new Date(Date.parse(today) + n * 86400000).toISOString().slice(0, 10);
  const boss = db.staff[0];
  let at = Date.now() - 1000;
  const ev = (date, end, ban, category, text) => ({ id: crypto.randomUUID(), date, end: end || date, ban, category, text, author: boss.name, at: at++ });
  db.events = [
    ev(after(4), '', 0, '행사', '(예시) 진로 특강'), ev(after(7), '', 0, '학사', '(예시) 겨울 방학식'), ev(after(12), '', 3, '기타', '(예시) 3반 상담 주간 시작'),
    ev(after(40), '', 0, '학사', '(예시) 개학식'), ev(after(68), '', 0, '학사', '(예시) 입학식'),
    ev(after(124), after(128), 0, '시험', '(예시) 1학기 중간고사'), ev(after(190), after(194), 0, '시험', '(예시) 1학기 기말고사'),
  ];
  // 모의 · 학력평가는 남겨 두어 '기본 일정 넣기'를 눌러 볼 수 있게
  db.admissions = ADM_DEFAULTS.filter((d) => !/평가$/.test(d[2]) || d[2] === '6월 모의평가').map((d) => admFrom(d, boss));
  const jh = (category, title, date, end, text, link = '') => db.admissions.push({ id: crypto.randomUUID(), category, title, text, date, end, tentative: false, link, author: boss.name, owner: boss.email, at: Date.now() });
  jh('신청', '(예시) 면접 특강 신청', after(3), '', '(예시) 방과 후 2시간씩 3회입니다.\n담임 선생님께 신청서를 내 주세요.');
  jh('신청', '(예시) 추천전형 신청', after(-2), after(7), '(예시) 진학실에서 신청서를 받아 작성합니다.');
  jh('신청', '(예시) 모의논술 신청', after(5), after(12), '(예시) 대학 입학처 누리집에서 직접 신청합니다.\n접수 첫날 마감될 수 있습니다.', 'https://admission.skku.edu');
  // 같은 날 여러 대학 (칠판에는 한 칸으로 묶임)
  for (const [kind, names] of [['1단계 합격자 발표', '충남대 건국대 아주대 단국대 인하대 숭실대 세종대 한밭대'], ['논술고사', '가톨릭대 홍익대'], ['면접', '공주대 목원대']]) {
    for (const n of names.split(' ')) jh('대학별', `(예시) ${n} ${kind}`, after(6), '', '(예시) 입학처 누리집에서 확인합니다.');
  }
  jh('대학별', '(예시) 충남대 면접 [학생부종합]', after(0), '', '(예시) 입실 시각은 수험표에서 확인합니다.');
  jh('대학별', '(예시) 건국대 1단계 합격자 발표', after(0), '', '(예시) 입학처 누리집에서 확인합니다.');
  jh('대학별', '(예시) 한밭대 최초 합격자 발표', after(3), '', '');
  jh('대학별', '(예시) 충남대 논술고사', after(-9), '', '');
  jh('대학별', '(예시) 건국대 논술고사', after(20), '', '(예시) 고사장 · 입실 시각은 수험표에서 확인합니다.');
  db.admissions.push({ id: crypto.randomUUID(), category: '설명회', title: '(예시) 학부모 대입 설명회', text: '(예시) 시청각실에서 합니다.', date: after(15), end: '', tentative: false, link: 'https://www.adiga.kr', author: boss.name, owner: boss.email, at: Date.now() });
}
// 서버로 보내는 것은 이 두 가지뿐 (학생 정보는 보내지 않음)
const appOnly = ({ ban, univ, track }) => ({ ban, univ, track });
// 데모 지원 현황 (가짜)
const DEMO_APPS = [[3, '충남대학교', '학생부종합'], [5, '충남대', '학생부종합'], [5, '건국대', '논술우수자'], [1, '한밭대학교', '학생부교과'], [2, '우송대학교', '일반']].map(([ban, univ, track]) => ({ ban, univ, track }));

// 대학별은 한도를 따로 (다른 대입 항목을 밀어내지 않게, 096 과 같게)
const under150 = () => { const n = [0, 0]; return (x) => ++n[+(x.category === '대학별')] <= 150; };
async function loadBoard() {
  const db = await load();
  if (!db.events) { seedSchedule(db); save(db); }
  if (!db.cleaning) {
    db.cleaning = [['교실 앞 · 칠판', '1, 5, 12번'], ['교실 뒤', '2, 7번'], ['교실 바닥 (창가)', '3, 8번'], ['교실 바닥 (복도쪽)', '4, 9번'], ['창틀 · 창문', '6, 10번'],
      ['앞 복도', '11, 14번'], ['뒤 복도', '13, 15번'], ['계단', '16, 17, 18번'], ['분리수거', '19, 20번'], ['쓰레기 비우기', '21번'], ['특별실', '22, 23, 24번'], ['책상 줄 맞추기', '25, 26번']]
      .map(([area, who], i) => ({ id: `demo-clean-${i}`, ban: 3, area, who }));
    save(db);
  }
  if (db.notices) return db;
  const today = kstDay();
  const after = (n) => new Date(Date.parse(today) + n * 86400000).toISOString().slice(0, 10);
  const note = (ban, kind, text, from = 0, to = 0) => ({ id: crypto.randomUUID(), ban, kind, text, start: after(from), end: after(to), author: '관리자' });
  const subjects = ['확률과 통계 / 김교사(3-1)', '영어 독해 / 이교사(3-2)', '문학 / 박교사(3-3)', '미적분 / 최교사(수학실)', '체육 / 정교사(체육관)', '자율 / 담임(3-3)', '진로 / 윤교사(3-3)'];
  Object.assign(db, {
    notices: [note(0, '공지', '겨울방학 안전 교육 | 강당에서 2교시에 합니다', -6, 6), note(0, '공지', '도서관 책 반납 기한 안내', -3, 11), note(3, '공지', '3반 사물함 정리', -4, 4),
      note(0, '공지', '면접 프로그램 신청 안내 | (예시) 방과 후 2시간, 신청은 이음 앱에서', 0, 14),
      note(0, '종례', '교실 창문 닫고 가기'), note(0, '종례', '에어컨 · 전등 끄기'), note(3, '종례', '청소 당번은 남아 주세요')],
    videos: [], settings: {},
    timetables: [[3, 30], [5, 28]].flatMap(([b, count]) => Array.from({ length: count }, (_, i) => ({ b, n: i + 1, t: i ? '' : '파란색 부분도 수업합니다',
      d: [0, 1, 2, 3, 4].map((day) => subjects.map((_, p) => (p === 6 && day === 4 ? '' : subjects[(p + day + i + b - 3) % 7] + (p === 1 && day === 3 ? ' [파랑]' : '')))) }))),
  });
  save(db);
  return db;
}
function staffMe(db) {
  const me = db.staff.find((s) => s.email === db.me && s.active);
  if (!me) throw new Error('이음 교사만 할 수 있어요.');
  return me;
}

// 할 일 데모 (SQL 094 와 같은 규칙)
const todoTo = (to, role) => to === '전체' || (to === '학년부' && ['관리자', '부장', '담임'].includes(role));
const todoPeople = (db, t) => db.staff.filter((s) => s.active && s.email !== t.owner && todoTo(t.to, s.role));
async function loadTodos() {
  const db = await load();
  if (!db.me || !db.staff.some((s) => s.email === db.me && s.active)) throw new Error('이음 교사만 할 수 있어요.');
  let changed = false;
  if (!db.todos) {
    // 다른 데모 자료를 만드는 저장과 겹쳐 다시 만들어져도 같은 번호가 되게 정해 둠
    db.todos = db.staff.map((s, i) => ({ owner: s.email, id: `demo-todo-${i}`, text: '(예시) 상담 일지 정리', done: false }));
    const boss = db.staff[1];
    db.todos.push({ owner: boss.email, id: 'demo-todo-share', text: '(예시) 생활기록부 1차 점검', due: new Date(Date.parse(kstDay()) + 3 * 86400000).toISOString().slice(0, 10), to: '학년부', track: true, done: false });
    changed = true;
  }
  // 084 때의 데모 자료: 번호 · '나' · 날짜 없음
  for (const t of db.todos) {
    if (t.no) continue;
    db.todoNo = (db.todoNo || 0) + 1;
    Object.assign(t, { no: db.todoNo, due: t.due || null, to: t.to || '나', track: !!t.track, checks: t.checks || [] });
    changed = true;
  }
  if (changed) save(db);
  return db;
}

// 데모: 고친 시각(겹침 확인), 저장 공간 넘침 안내
let tick = 0;
const stamp = () => Date.now() * 100 + (++tick % 100);
function saveSheet(db) {
  try { save(db); } catch { throw new Error('데모 저장 공간이 모자라요. 사진 있는 글을 지우고 다시 해 주세요.'); }
}
// 표의 한 줄: 겹침이면 null, 지웠으면 'gone', 아니면 고칠 줄(새 줄은 undefined 를 담은 {})
// 담임은 '전체' 종례도 올림 (095 eum_can_post_notice 와 같게)
function canPost(db, ban, kind) {
  const me = db.staff.find((s) => s.email === db.me && s.active);
  return canEdit(db, ban) || (!!me && ban === 0 && kind === '종례' && me.role === '담임' && me.ban >= 1 && me.ban <= classesOf(db));
}
function sheetTarget(list, x, conflicts) {
  if (!x.id) return { old: null };
  const old = list.find((v) => v.id === x.id);
  if (!old) { if (!x.del) conflicts.push({ key: x.key, gone: true }); return null; }
  if (String(old.u || 0) !== x.ver) { conflicts.push({ key: x.key, gone: false }); return null; }
  return { old };
}

// 출석부 데모 (SQL 102 와 같은 규칙)
const DEMO_NAMES = '김하늘 이도윤 박서연 최민준 정지우 강예은 조현우 윤서아 장우진 임수빈 한지호 오채원 서준혁 신다은 권태윤 황보예린 안시우 송하린 류건우 홍지민 전유나 고은찬 문소율 양재현 손아린 배도현 백나연 허승민 남궁가온누리 유은서'.split(' ');
const attShut = (db, day, ban, slot) => db.attClose.some((c) => c.day === day && c.ban === ban && c.slot === slot);
function seedAttend(db) {
  if (db.att) return false;
  db.att = []; db.attProxy = []; db.attClose = [];
  for (const ban of [1, 2, 3, 5]) {
    for (let n = 1; n <= (ban === 3 || ban === 5 ? 30 : 14); n++) {
      const no = `1${String(ban).padStart(2, '0')}${String(n).padStart(2, '0')}`;
      if (!db.roster.some((r) => r.student_no === no)) db.roster.push({ student_no: no, student_name: DEMO_NAMES[n - 1], ban, joined_at: null });
    }
  }
  demoToday(db);
  return true;
}
// 오늘 외부활동 출석 예시 (1반 14명 · 5반 일부)
function demoToday(db) {
  const today = kstDay(), put = (no, am, pm, note = '') => db.att.push({ day: today, no, am, pm, note });
  for (let n = 1; n <= 14; n++) {
    const no = String(n).padStart(2, '0');
    put('101' + no, n === 4 ? 'x' : 'o', '', n === 4 ? '(예시) 병원 진료' : '');
    if (n <= 9 && n !== 7) put('105' + no, n === 2 || n === 5 ? 'x' : 'o', '', n === 5 ? '(예시) 가정 사정' : '');
  }
  put('10512', '', '', '(예시) 늦게 옴');
}
async function loadAtt() {
  const db = await load(), me = staffMe(db);
  if (seedAttend(db)) save(db);
  db.attClose ||= [];
  return { db, me };
}
function attCan(db, ban, day) {
  if (!inRange(db, ban, 1) || !day) return false;
  const me = staffMe(db), t = kstDay();
  return canEdit(db, ban) || (me.role === '담임' && db.attProxy.some((x) => x.ban === ban && x.email === me.email
    && x.from <= day && day <= x.to && x.from <= t && t <= x.to));
}
function attRow(db, day, r) {
  const a = db.att.find((x) => x.day === day && x.no === r.student_no);
  return { no: r.student_no, name: r.student_name, am: a?.am || '', pm: a?.pm || '', note: a?.note || '' };
}
function attPut(db, day, no, patch) {
  const r = db.roster.find((x) => x.student_no === no);
  if (!attCan(db, r?.ban, day)) throw new Error('이 반의 그 날짜 출석은 체크할 수 없어요.');
  let a = db.att.find((x) => x.day === day && x.no === no);
  const am = attShut(db, day, r.ban, 'am'), pm = attShut(db, day, r.ban, 'pm');
  if (('am' in patch && am) || ('pm' in patch && pm)) throw new Error('마감된 칸이에요. [마감 풀기] 뒤에 바꿀 수 있어요.');
  if ('note' in patch && patch.note !== (a?.note || '') && ((am && pm) || ((am || pm) && a?.note))) throw new Error('마감돼서 적힌 사유는 바꿀 수 없어요.');
  if (!a) db.att.push(a = { day, no, am: '', pm: '', note: '' });
  Object.assign(a, patch); save(db);
}
const byNo = (a, b) => a.student_no.localeCompare(b.student_no);

// 상담 예약 데모 (SQL 106 과 같은 규칙)
const kstNow = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 16).replace('T', ' ');
const minOf = (t) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
const timeOf = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const cnsAhead = (s) => `${s.day} ${timeOf(s.start)}` > kstNow();
const cnsOrder = (a, b) => a.day.localeCompare(b.day) || a.start - b.start;
const cnsOut = (s) => ({ id: s.id, day: s.day, time: timeOf(s.start), minutes: s.minutes });
const cnsAdd = (db, ban, day, start, minutes, no = null) => db.counsel.push({ id: (db.counselNo = (db.counselNo || 0) + 1), ban, day, start, minutes, no, byTeacher: false });
// 상담 자동 공지 (SQL eum_counsel_notice 와 같게): 반마다 하나, 남은 시간이 없으면 지움
function cnsNotice(db, ban, fresh) {
  const old = db.notices.find((n) => n.ban === ban && n.auto === 'counsel');
  if (!old && !fresh) return;
  db.notices = db.notices.filter((n) => n !== old);
  const days = db.counsel.filter((s) => s.ban === ban && !s.no && cnsAhead(s)).map((s) => s.day).sort();
  if (!days.length) return;
  const from = days[0], to = days[days.length - 1], md = (d) => `${+d.slice(5, 7)}/${+d.slice(8)}`;
  const me = db.staff.find((s) => s.email === db.me);
  db.notices.push({ id: crypto.randomUUID(), ban, kind: '공지', text: `상담 신청 받아요 | ${md(from)}${to > from ? '~' + md(to) : ''} · 칠판의 [상담 신청] 또는 이음 앱에서`,
    start: fresh ? kstDay() : old.start < to ? old.start : to, end: to, author: me?.name || '', owner: me?.email || '', auto: 'counsel', u: stamp() });
}
function seedCounsel(db) {
  if (db.counsel) return false;
  db.counsel = [];
  const days = [kstDay()];
  for (let d = kstDay(); days.length < 5;) {
    d = new Date(Date.parse(d) + 86400000).toISOString().slice(0, 10);
    if (new Date(d).getUTCDay() % 6) days.push(d);
  }
  for (const ban of [1, 3]) days.forEach((day) => [960, 980, 1000].forEach((m) => cnsAdd(db, ban, day, m, 20)));
  // 가짜 예약: 10101 · 10301 은 직접 신청해 볼 수 있게 비워 둠
  const book = (ban, i, m, no) => { db.counsel.find((s) => s.ban === ban && s.day === days[i] && s.start === m).no = no; };
  book(3, 0, 960, '10313'); book(3, 1, 980, '10314'); book(1, 1, 960, '10113');
  for (const ban of [1, 3]) cnsNotice(db, ban, true);
  return true;
}
async function loadCounselDemo() {
  const db = await loadBoard();
  const fresh = seedCounsel(db);
  // 명단에서 빠진 학생의 예약은 비움 (서버의 명단 트리거와 같게)
  for (const s of db.counsel) if (s.no && !db.roster.some((r) => r.student_no === s.no && (r.ban === s.ban || !cnsAhead(s)))) { s.no = null; s.byTeacher = false; }
  if (fresh) save(db);
  return db;
}
function cnsCan(db, ban) {
  const me = db.staff.find((s) => s.email === db.me && s.active);
  return !!me && ['관리자', '부장', '담임'].includes(me.role) && inRange(db, ban, 1) && canEdit(db, ban);
}
async function cnsTeacher(id, msg = '이 상담 시간은 바꿀 수 없어요. 새로고침해 주세요.') {
  const db = await loadCounselDemo(), s = db.counsel.find((x) => x.id === id);
  if (!s || !cnsCan(db, s.ban)) throw new Error(msg);
  return { db, s };
}
async function cnsStudent(no, name, pin) {
  const db = await loadCounselDemo(), r = stuMe(db, no, name, pin);
  const ban = inRange(db, r.ban, 1) ? r.ban : null;
  const mine = () => db.counsel.filter((s) => s.no === no && cnsAhead(s)).sort(cnsOrder);
  return { db, ban, mine };
}
const cnsFree = (list) => list.forEach((s) => { s.no = null; s.byTeacher = false; });

// 동아리 희망 조사 · 배정 데모 (SQL 108 과 같은 규칙)
const CLUB_FIELDS = ['공학', '의생명', '자연과학', '인문', '사회', '교육', '예술', '체육'];
const CLUB_STALE = '그 사이에 바뀌었어요. 새로고침해 주세요.';
const clubStudents = (db) => db.roster.filter((r) => r.ban <= classesOf(db)).sort(byNo);
function seedClub(db) {
  if (db.club) return false;
  if (seedAttend(db)) db.attClose ||= [];
  const c = db.club = { no: 0, survey: null, picks: {}, clubs: [], members: {} };
  const maker = db.staff.find((x) => x.role === '담임' && x.active)?.email || db.me;
  c.survey = { id: ++c.no, title: '2027 동아리 희망 조사', fields: [...CLUB_FIELDS], picks: 3, due: new Date(Date.parse(kstDay()) + 7 * 86400000).toISOString().slice(0, 10), state: 'open', rev: 0,
    created_by: maker, updated_by: maker, updated_at: new Date().toISOString() };
  const first = [0, 0, 1, 0, 2, 4, 1, 0, 3, 6, 5, 1, 7, 2, 0, 4, 6];
  const wishes = ['', '', '실험을 많이 하고 싶어요', '', '발표와 토론', '', '만들기', ''];
  clubStudents(db).forEach((r, i) => {
    if (['10101', '10113', '10114'].includes(r.student_no) || i % 11 === 7) return;
    const a = first[(i * 7 + r.ban) % first.length];
    c.picks[r.student_no] = { name: r.student_name, picks: [a, (a + 1 + i % 3) % 8, (a + 4 + i % 4) % 8].map((k) => CLUB_FIELDS[k]), wish: wishes[i % wishes.length], source: 'app' };
  });
  return true;
}
async function loadClub() {
  const db = await loadBoard();
  let changed = seedClub(db);
  // 명단에서 빠지거나 이름이 바뀐 학생의 희망 · 배정은 지움 (서버의 명단 트리거와 같게)
  const names = new Map(db.roster.map((r) => [r.student_no, noSpace(r.student_name)]));
  for (const [no, p] of Object.entries(db.club.picks)) if (names.get(no) !== noSpace(p.name)) { delete db.club.picks[no]; delete db.club.members[no]; changed = true; }
  for (const no of Object.keys(db.club.members)) if (!names.has(no)) { delete db.club.members[no]; changed = true; }
  if (changed) save(db);
  return db;
}
// 담임 · 부장 · 관리자 (SQL eum_club_can)
function clubMe(db, msg = '담임 · 부장 선생님만 할 수 있어요.') {
  const me = staffMe(db);
  if (!['관리자', '부장', '담임'].includes(me.role)) throw new Error(msg);
  return me;
}
async function clubStaff() {
  const db = await loadClub();
  return { db, me: clubMe(db), c: db.club, s: db.club.survey };
}
const clubTouch = (db, me) => Object.assign(db.club.survey, { rev: db.club.survey.rev + 1, updated_by: me.email, updated_at: new Date().toISOString() });
const clubCount = (db, id, except) => clubStudents(db).filter((r) => r.student_no !== except && db.club.members[r.student_no]?.club === id).length;
function clubPickProblem(s, picks, wish) {
  if (picks?.length !== s.picks) return `${s.picks}지망까지 모두 골라 주세요.`;
  if (picks.some((f) => !s.fields.includes(f))) return '분야를 다시 골라 주세요. 새로고침해 주세요.';
  if (new Set(picks).size !== picks.length) return '같은 분야는 한 번만 골라 주세요.';
  if (String(wish || '').trim().length > 100) return '하고 싶은 활동은 100자까지예요.';
  return null;
}

const demoApi = {
  async counselList(ban) {
    const db = await loadCounselDemo();
    if (!cnsCan(db, ban)) throw new Error('이 반의 상담은 볼 수 없어요.');
    return {
      now: kstNow(),
      slots: db.counsel.filter((s) => s.ban === ban && s.day >= kstDay()).sort(cnsOrder)
        .map((s) => ({ ...cnsOut(s), no: s.no, name: db.roster.find((r) => r.student_no === s.no)?.student_name || null, by_teacher: s.byTeacher })),
      students: db.roster.filter((r) => r.ban === ban).sort(byNo).map((r) => ({ no: r.student_no, name: r.student_name })),
    };
  },
  async counselOpen(ban, o) {
    const db = await loadCounselDemo(), time = /^([01]\d|2[0-3]):[0-5]\d$/;
    if (!cnsCan(db, ban)) throw new Error('이 반의 상담 시간은 열 수 없어요.');
    if (!o.from || !o.to || o.from > o.to) throw new Error('시작일과 끝나는 날을 확인해 주세요.');
    if (o.from < kstDay()) throw new Error('오늘부터 열 수 있어요.');
    if (Date.parse(o.to) - Date.parse(o.from) > 92 * 86400000) throw new Error('한 번에 석 달까지 열 수 있어요.');
    if (!o.dows.length) throw new Error('요일을 골라 주세요.');
    if (!time.test(o.start) || !time.test(o.end)) throw new Error('시작 시각과 끝 시각을 넣어 주세요.');
    if (!Number.isInteger(o.minutes) || o.minutes < 5 || o.minutes > 120) throw new Error('한 명당 시간은 5~120분이에요.');
    const a = minOf(o.start), z = minOf(o.end);
    if (a + o.minutes > z) throw new Error('시작 · 끝 시각 사이에 한 명이 들어갈 수 없어요.');
    let n = 0;
    for (let d = o.from; d <= o.to; d = new Date(Date.parse(d) + 86400000).toISOString().slice(0, 10)) {
      if (!o.dows.includes(new Date(d).getUTCDay())) continue;
      for (let t = a; t + o.minutes <= z; t += o.minutes) {
        if (!cnsAhead({ day: d, start: t }) || db.counsel.some((s) => s.ban === ban && s.day === d && s.start < t + o.minutes && t < s.start + s.minutes)) continue;
        cnsAdd(db, ban, d, t, o.minutes);
        if (++n > 600) throw new Error('한 번에 600칸까지 열 수 있어요. 기간을 나눠 주세요.');
      }
    }
    cnsNotice(db, ban, true);
    save(db);
    return n;
  },
  async counselAssign(id, no, move) {
    const { db, s } = await cnsTeacher(id);
    if (s.no) throw new Error('이미 예약된 시간이에요. 새로고침해 주세요.');
    if (!cnsAhead(s)) throw new Error('지난 시간이에요.');
    if (!db.roster.some((r) => r.student_no === no && r.ban === s.ban)) throw new Error('우리 반 학생을 골라 주세요.');
    const old = db.counsel.filter((x) => x.no === no && cnsAhead(x));
    if (old.length && !move) throw new Error('이 학생은 이미 예약이 있어요. 새로고침해 주세요.');
    cnsFree(old);
    s.no = no; s.byTeacher = true; save(db);
  },
  async counselRelease(id, no) {
    const { db, s } = await cnsTeacher(id);
    if (s.no !== no) throw new Error('그 사이에 예약이 바뀌었어요. 새로고침해 주세요.');
    cnsFree([s]); save(db);
  },
  async counselRemove(id) {
    const { db, s } = await cnsTeacher(id, '이 상담 시간은 지울 수 없어요. 새로고침해 주세요.');
    if (s.no) throw new Error('그 사이에 예약된 시간이에요. 새로고침해 주세요.');
    db.counsel = db.counsel.filter((x) => x !== s); cnsNotice(db, s.ban, false); save(db);
  },
  async counselClear(ban, from, to) {
    const db = await loadCounselDemo();
    if (!cnsCan(db, ban)) throw new Error('이 반의 상담 시간은 지울 수 없어요.');
    if (!from || !to || from > to) throw new Error('시작일과 끝나는 날을 확인해 주세요.');
    const gone = (s) => s.ban === ban && !s.no && s.day >= kstDay() && s.day >= from && s.day <= to;
    const n = db.counsel.filter(gone).length;
    db.counsel = db.counsel.filter((s) => !gone(s)); cnsNotice(db, ban, false); save(db);
    return n;
  },
  async counselToday() {
    const db = await loadCounselDemo(), me = staffMe(db);
    if (!cnsCan(db, me.ban)) return [];
    return db.counsel.filter((s) => s.ban === me.ban && s.day === kstDay() && s.no).sort(cnsOrder)
      .map((s) => ({ time: timeOf(s.start), no: s.no, name: db.roster.find((r) => r.student_no === s.no)?.student_name || '' }));
  },
  async studentCounsel(no, name, pin) {
    const { db, ban, mine } = await cnsStudent(no, name, pin), m = mine().find((s) => s.ban === ban);
    return {
      slots: db.counsel.filter((s) => s.ban === ban && !s.no && cnsAhead(s)).sort(cnsOrder).map(cnsOut),
      mine: m ? { ...cnsOut(m), by_teacher: m.byTeacher } : null,
    };
  },
  async studentCounselBook(no, name, pin, id) {
    const { db, ban, mine } = await cnsStudent(no, name, pin);
    const no_ = (message) => ({ ok: false, message });
    if (!ban) return no_('지금은 신청할 수 없어요.');
    if (mine().some((s) => s.byTeacher)) return no_('선생님이 정한 시간이 있어요. 바꾸려면 담임 선생님께 말씀해 주세요.');
    const s = db.counsel.find((x) => x.id === id && x.ban === ban);
    if (!s || !cnsAhead(s)) return no_('신청할 수 없는 시간이에요. 다른 시간을 골라 주세요.');
    if (s.no === no) return { ok: true };
    if (s.no) return no_('방금 다른 친구가 신청했어요. 다른 시간을 골라 주세요.');
    cnsFree(mine());
    s.no = no; save(db);
    return { ok: true };
  },
  async studentCounselCancel(no, name, pin) {
    const { db, mine } = await cnsStudent(no, name, pin);
    if (mine().some((s) => s.byTeacher)) return { ok: false, message: '선생님이 정한 시간은 취소할 수 없어요. 담임 선생님께 말씀해 주세요.' };
    cnsFree(mine()); save(db);
    return { ok: true };
  },
  async boardCounsel(ban) {
    const db = await loadCounselDemo();
    if (!inRange(db, ban, 1)) return { ok: false, message: '지금 쓰지 않는 반이에요. 반을 다시 골라 주세요.' };
    return { ok: true, slots: db.counsel.filter((s) => s.ban === ban && !s.no && cnsAhead(s)).sort(cnsOrder).map(cnsOut) };
  },
  async boardCounselBook(ban, no, id) {
    const db = await loadCounselDemo(), no_ = (message, retry) => ({ ok: false, message, ...(retry ? { retry } : {}) });
    if (!inRange(db, ban, 1)) return no_('지금 쓰지 않는 반이에요. 반을 다시 골라 주세요.');
    if (!db.roster.some((r) => r.student_no === no && r.ban === ban)) return no_('우리 반 학번이 아니에요. 학번 5자리를 확인해 주세요.');
    const s = db.counsel.find((x) => x.id === id && x.ban === ban);
    if (!s || !cnsAhead(s)) return no_('신청할 수 없는 시간이에요. 다른 시간을 골라 주세요.', true);
    if (s.no) return no_('방금 다른 친구가 신청했어요. 다른 시간을 골라 주세요.', true);
    if (db.counsel.some((s) => s.no === no && cnsAhead(s))) return no_('이미 신청한 상담이 있어요. 확인 · 변경은 이음 앱이나 담임 선생님께');
    s.no = no; s.byTeacher = false; save(db);
    return { ok: true };
  },
  async attBans(day) {
    const { db, me } = await loadAtt(), t = kstDay();
    if (!['관리자', '부장', '담임'].includes(me.role)) throw new Error('담임 · 부장 선생님만 볼 수 있어요.');
    return { bans: Array.from({ length: classesOf(db) }, (_, i) => i + 1).filter((b) => attCan(db, b, day)),
      proxies: me.role === '담임' ? db.attProxy.filter((x) => x.email === me.email && x.from <= t && t <= x.to).map(({ ban, from, to }) => ({ ban, from, to })) : [] };
  },
  async attGet(day, ban) {
    const { db } = await loadAtt();
    if (!attCan(db, ban, day)) throw new Error('이 반의 그 날짜 출석은 볼 수 없어요.');
    return { rows: db.roster.filter((r) => r.ban === ban).sort(byNo).map((r) => attRow(db, day, r)), closed: { am: attShut(db, day, ban, 'am'), pm: attShut(db, day, ban, 'pm') } };
  },
  async attMark(day, no, slot, val) { const { db } = await loadAtt(); attPut(db, day, no, { [slot]: val }); },
  async attNote(day, no, note) { const { db } = await loadAtt(); attPut(db, day, no, { note: cleanLine(note) }); },
  async attFill(day, ban, slot) {
    const { db } = await loadAtt();
    if (!attCan(db, ban, day)) throw new Error('이 반의 그 날짜 출석은 체크할 수 없어요.');
    if (attShut(db, day, ban, slot)) throw new Error('마감된 칸이에요. [마감 풀기] 뒤에 바꿀 수 있어요.');
    const left = db.roster.filter((r) => r.ban === ban && !attRow(db, day, r)[slot]);
    for (const r of left) attPut(db, day, r.student_no, { [slot]: 'x' });
    return left.length;
  },
  async attClose(day, ban, slot) {
    const { db } = await loadAtt();
    if (!attCan(db, ban, day)) throw new Error('이 반의 그 날짜 출석은 마감할 수 없어요.');
    const mine = db.roster.filter((r) => r.ban === ban), left = mine.filter((r) => !attRow(db, day, r)[slot]).length;
    if (!mine.length) throw new Error('명단이 없어요.');
    if (left) throw new Error(`남은 ${left}명을 먼저 확인해 주세요`);
    if (!attShut(db, day, ban, slot)) db.attClose.push({ day, ban, slot });
    save(db);
  },
  async attReopen(day, ban, slot) {
    const { db } = await loadAtt();
    if (!attCan(db, ban, day)) throw new Error('이 반의 그 날짜 출석은 바꿀 수 없어요.');
    db.attClose = db.attClose.filter((c) => !(c.day === day && c.ban === ban && c.slot === slot)); save(db);
  },
  async attSummary(day) {
    const { db, me } = await loadAtt();
    if (!['관리자', '부장'].includes(me.role)) throw new Error('부장 선생님만 볼 수 있어요.');
    return { rows: db.roster.filter((r) => r.ban <= classesOf(db)).sort((a, b) => a.ban - b.ban || byNo(a, b)).map((r) => ({ ban: r.ban, ...attRow(db, day, r) })),
      closed: db.attClose.filter((c) => c.day === day).map(({ ban, slot }) => ({ ban, slot })) };
  },
  async attProxyList(ban) {
    const { db } = await loadAtt();
    if (!inRange(db, ban, 1) || !isHeadMe(db)) throw new Error('대리 지정은 부장 선생님만 할 수 있어요.');
    return {
      teachers: db.staff.filter((s) => s.active && s.role === '담임' && s.ban <= classesOf(db) && s.ban !== ban).map(({ email, name, ban: b }) => ({ email, name, ban: b })),
      list: db.attProxy.filter((x) => x.ban === ban && x.to >= kstDay()).sort((a, b) => a.from.localeCompare(b.from))
        .map((x) => ({ id: x.id, name: db.staff.find((s) => s.email === x.email)?.name, from: x.from, to: x.to })).filter((x) => x.name),
    };
  },
  async attProxyAdd(ban, teacher, from, to) {
    const { db } = await loadAtt();
    if (!inRange(db, ban, 1) || !isHeadMe(db)) throw new Error('대리 지정은 부장 선생님만 할 수 있어요.');
    if (!db.staff.some((s) => s.email === teacher && s.active && s.role === '담임' && s.ban !== ban)) throw new Error('다른 반 담임 선생님을 골라 주세요.');
    if (!from || !to || from > to) throw new Error('시작일과 끝나는 날을 확인해 주세요.');
    if (to < kstDay()) throw new Error('끝나는 날이 이미 지났어요.');
    if (Date.parse(to) - Date.parse(from) > 60 * 86400000) throw new Error('한 번에 61일까지 맡길 수 있어요.');
    db.attProxy = db.attProxy.filter((x) => !(x.ban === ban && x.email === teacher && x.from === from && x.to === to));
    db.attProxy.push({ id: stamp(), ban, email: teacher, from, to }); save(db);
  },
  async attProxyRemove(id) {
    const { db } = await loadAtt(), x = db.attProxy.find((v) => v.id === id);
    if (!x || !isHeadMe(db)) throw new Error('이 대리 지정은 취소할 수 없어요.');
    db.attProxy = db.attProxy.filter((v) => v !== x); save(db);
  },
  async classes() { return classesOf(await load()); },
  async setClasses(n) {
    const db = await load(), me = staffMe(db);
    if (me.role !== '관리자') throw new Error('반 수는 관리자만 바꿀 수 있어요.');
    if (!(Number.isInteger(n) && n >= 1 && n <= 20)) throw new Error(BAD_CLASSES);
    db.classes = n; save(db);
  },
  async hiddenStudents(n) { const db = await load(); return db.roster.filter((r) => r.ban > n).length; },
  async me() {
    const db = await load();
    if (!db.me) return null;
    const s = db.staff.find((x) => x.email === db.me && x.active);
    return { email: db.me, staff: s ? { ...s } : null };
  },
  async signIn(id, password) {
    const db = await load(), e = loginEmail(id);
    if (!db.users[e] || db.users[e] !== (await hash(password))) throw new Error(BAD_LOGIN);
    db.me = e; save(db);
  },
  async signOut() { const db = await load(); db.me = null; save(db); },
  async signup(name, ban, pw) {
    const db = await load(), n = String(name).replace(/\s/g, ''), e = loginEmail(n), h = await hash(pw);
    if (n.length < 1 || n.length > 10 || n.includes('@')) throw new Error('이름은 1~10글자로 넣어 주세요. @는 넣을 수 없어요.');
    if (ban && !inRange(db, ban, 1)) throw new Error('담당 반을 다시 골라 주세요.');
    if (db.signups.length >= 30) throw new Error('승인을 기다리는 신청이 너무 많아요. 부장 선생님께 알려 주세요.');
    const bad = db.users[e] ? db.users[e] !== h : pw.length < 8;
    if (bad || db.staff.some((s) => s.email === e) || db.signups.some((s) => s.email === e)) {
      throw new Error('신청하지 못했어요. 처음이면 암호는 8자 이상, 수학 한 걸음에서 쓰는 이름이면 그 암호를 넣어 주세요. 이미 신청했다면 승인을 기다려 주세요.');
    }
    db.signups.push({ email: e, name: n, ban, hash: h, had_account: !!db.users[e], created_at: new Date().toISOString() });
    save(db);
  },
  async changePassword(pw) { const db = await load(); db.users[db.me] = await hash(pw); save(db); },
  async listSignups() { const db = await load(); need(db); return db.signups.map(({ hash: _, ...s }) => s); },
  async approve(e, role, ban) {
    const db = await load(), { me } = need(db);
    checkRole(me, role, ban);
    if (ban && !inRange(db, ban, 1)) throw new Error('담당 반을 다시 골라 주세요.');
    const s = db.signups.find((x) => x.email === e);
    if (!s) throw new Error('이미 처리된 신청이에요. 새로고침해 주세요.');
    db.users[e] ||= s.hash;
    db.staff.push({ email: e, name: s.name, role, ban: banOf(role, ban), active: true });
    db.signups = db.signups.filter((x) => x.email !== e);
    save(db);
  },
  async reject(e) { const db = await load(); need(db); db.signups = db.signups.filter((x) => x.email !== e); save(db); },
  async listStaff() { const db = await load(); return db.staff.map((s) => ({ ...s })); },
  async setRole(e, role, ban) {
    const db = await load(), { me, t } = need(db, e);
    checkRole(me, role, ban);
    if (t === me && me.role === '관리자' && role !== '관리자') throw new Error('본인의 관리자 권한은 뺄 수 없어요.');
    if (ban && ban !== t.ban && !inRange(db, ban, 1)) throw new Error('담당 반을 다시 골라 주세요.');
    t.role = role; t.ban = banOf(role, ban); save(db);
  },
  async setActive(e, on) {
    const db = await load(), { me, t } = need(db, e);
    if (t === me) throw new Error('본인 계정은 중지할 수 없어요.');
    t.active = on; save(db);
  },
  async setJinhak(e, on) {
    const db = await load(), { me, t } = need(db, e);
    t.jinhak = !!on; save(db);
  },
  async resetPw(e, pw) {
    const db = await load(), { me, t } = need(db, e);
    if (t === me) throw new Error("본인 암호는 '암호 바꾸기'에서 바꿔 주세요.");
    if (t.math) throw new Error('수학 한 걸음 교사 계정의 암호는 여기서 바꿀 수 없어요.');
    if (pw.length < 8) throw new Error('암호는 8자 이상 100자 이하로 정해 주세요.');
    db.users[e] = await hash(pw); save(db);
  },
  async remove(e) {
    const db = await load(), { me, t } = need(db, e);
    if (t === me) throw new Error('본인 계정은 삭제할 수 없어요.');
    db.staff = db.staff.filter((x) => x !== t);
    if (!t.math) delete db.users[e];
    save(db);
  },
  async studentLogin(no, name, pin) {
    const db = await load();
    return { status: verify(db, no, name, pin).status };
  },
  async studentSignup(no, name, pin, ver) {
    const db = await load();
    db.tries = db.tries.filter((t) => t.at > Date.now() - 6e5);
    if (db.tries.filter((t) => t.no === no).length >= 5 || db.tries.length >= 200) deny(TOO_MANY);
    const fail = (msg) => { db.tries.push({ no, at: Date.now() }); save(db); deny(msg); };
    const a = db.accounts[no];
    if (a && a.pin != null) fail('이미 가입한 학번이에요. 로그인해 주세요. 내가 가입한 게 아니면 담임 선생님께 말씀해 주세요.');
    if (!a && !signupUntil(db)) deny('지금은 새로 가입할 수 없어요. 처음이면 담임 선생님께 말씀해 주세요.');
    let r = db.roster.find((x) => x.student_no === no);
    if ((r && noSpace(r.student_name) !== noSpace(name)) || (a && !r)) fail('명단의 이름과 달라요. 학번 · 이름을 확인하고, 맞으면 담임 선생님께 말씀해 주세요.');
    const why = easyPinReason(pin, no);
    if (why) deny(why);
    if (!r) {
      const ban = /^\d{5}$/.test(no) ? +no.slice(1, 3) : 0;
      if (!inRange(db, ban, 1)) fail('학번을 확인해 주세요. (5자리, 예: 30101)');
      if (db.roster.filter((x) => x.ban === ban).length >= 60) deny('이 반 명단이 가득 찼어요. 담임 선생님께 말씀해 주세요.');
      r = { student_no: no, student_name: name.trim(), ban, joined_at: null };
      db.roster.push(r);
    }
    db.accounts[no] = { pin };
    r.consent_ver = ver; r.consent_at = r.joined_at = new Date().toISOString();
    db.tries = db.tries.filter((t) => t.no !== no);
    save(db);
    return { status: 'ok' };
  },
  async studentSignupWindow() { const db = await load(); needSignupRole(db); return signupUntil(db); },
  async setStudentSignup(open) {
    const db = await load(); needSignupRole(db);
    db.signupUntil = open ? new Date(Date.now() + 864e5).toISOString() : null;
    save(db);
    return db.signupUntil;
  },
  async studentHome(no, name, pin) {
    const db = await load(), v = verify(db, no, name, pin);
    if (v.status !== 'ok') deny('처음 화면에서 비밀번호를 먼저 정해 주세요.');
    return { name: v.r.student_name, ban: v.r.ban, consent_ver: v.r.consent_ver || 0 };
  },
  async studentConsent(no, name, pin, ver) {
    const db = await load(), v = verify(db, no, name, pin);
    if (v.status !== 'ok') deny('처음 화면에서 비밀번호를 먼저 정해 주세요.');
    v.r.consent_ver = ver; v.r.consent_at = new Date().toISOString(); v.r.joined_at ||= v.r.consent_at;
    save(db);
    return { ok: true };
  },
  async listRoster(ban) {
    const db = await load();
    return canEdit(db, ban) ? db.roster.filter((r) => r.ban === ban).map((r) => ({ ...r })).sort((a, b) => a.student_no.localeCompare(b.student_no)) : [];
  },
  async joinedCount() {
    const db = await load();
    return db.roster.filter((r) => r.joined_at && r.ban <= classesOf(db) && canEdit(db, r.ban)).length;
  },
  async saveRoster(rows) {
    const db = await load();
    for (const x of rows) {
      const old = db.roster.find((r) => r.student_no === x.student_no);
      if (!canEdit(db, x.ban) || (old && !canEdit(db, old.ban))) throw new Error(OTHER_BAN);
      if (!old) db.roster.push({ ...x, joined_at: null });
      else {
        if (noSpace(old.student_name) !== noSpace(x.student_name)) {
          old.joined_at = null; old.consent_ver = null; old.consent_at = null;
          delete db.accounts[x.student_no];
        }
        Object.assign(old, x);
      }
    }
    save(db);
  },
  async removeRoster(no) {
    const db = await load();
    db.roster = db.roster.filter((r) => r.student_no !== no || !canEdit(db, r.ban));
    if (!db.roster.some((r) => r.student_no === no)) delete db.accounts[no];
    save(db);
  },
  async studentResetPin(no) {
    const db = await load(), r = db.roster.find((x) => x.student_no === no), a = db.accounts[no];
    if (!r || !canEdit(db, r.ban)) throw new Error('이 학생의 비밀번호를 초기화할 수 없어요.');
    if (!a || a.pin == null) throw new Error('아직 비밀번호를 만들지 않은 학생이에요.');
    a.pin = null; a.fail = 0; a.locked = 0; r.joined_at = null;
    db.tries = db.tries.filter((t) => t.no !== no);
    save(db);
  },
  // ── 전자칠판 (081 과 같은 규칙) ──
  async board(ban, ver) {
    const db = await loadCounselDemo();
    if (!inRange(db, ban, 1)) return { ok: false, badBan: true, message: '지금 쓰지 않는 반이에요. 반을 다시 골라 주세요.' };
    const today = kstDay();
    const order = (a, b) => (a.ban !== 0) - (b.ban !== 0) || a.start.localeCompare(b.start) || (a.pos || 0) - (b.pos || 0);
    const pick = (kind) => db.notices.filter((n) => n.kind === kind && (n.ban === 0 || n.ban === ban) && n.start <= today && today <= n.end)
      .sort(order).map((n) => ({ t: n.text, c: n.ban ? 1 : 0, ...(n.image ? { img: n.image } : {}), ...(kind === '공지' ? { s: n.start, e: n.end } : {}) }));
    const v = db.videos.filter((x) => x.day === today && (x.ban === 0 || x.ban === ban)).sort((a, b) => b.ban - a.ban)[0];
    const tt = db.timetables.filter((t) => t.b === ban).sort((a, b) => a.n - b.n);
    const out = {
      ok: true, today, notice: pick('공지'), closing: pick('종례'),
      school: db.events.filter((x) => (x.ban === 0 || x.ban === ban) && x.end >= today).sort(byStart).slice(0, 150)
        .map((x) => ({ d: x.date, e: x.end > x.date ? x.end : '', t: x.text, cat: x.category })),
      adm: db.admissions.filter((x) => x.date && (x.end || x.date) >= new Date(Date.parse(today) - 400 * 86400000).toISOString().slice(0, 10))
        .filter((x) => !['신청', '설명회', '기타', '대학별'].includes(x.category) || (x.end || x.date) >= today)
        .sort(byStart).filter(under150()).map((x) => ({ d: x.date, e: x.end, t: x.title, cat: x.category, q: x.tentative ? 1 : 0, id: x.id,
          ...(x.text ? { b: x.text } : {}), ...(x.link ? { l: x.link } : {}), ...(x.image ? { img: x.image } : {}) })),
      video: v ? { id: v.id, title: v.title, mode: v.mode, key: v.key, start: v.start } : null,
      theme: themeOf(db, ban), grade: db.settings.grade || 3, nums: tt.map((t) => t.n), ttv: await hash(JSON.stringify(tt)),
    };
    const now = await hash(JSON.stringify(out));
    return now === ver ? { same: true } : { ...out, ver: now };
  },
  async boardCheck(ban, sig, full) {
    const data = await demoApi.board(ban, sig);
    const db = await loadBoard();
    if (inRange(db, ban, 1)) {
      const at = new Date().toISOString();
      db.boardSeen = { ...db.boardSeen, [ban]: { seen_at: at, full_at: full ? at : db.boardSeen?.[ban]?.full_at || null } };
      save(db);
    }
    return data.same ? data : { sig: data.ver || null, data };
  },
  // 데모: 반마다 다른 상태로 보이게. 데모 칠판을 열면 그 반은 실제 신호로 바뀜
  async boardStates() {
    const db = await loadBoard();
    if (!db.staff.some((s) => s.email === db.me && s.active)) throw new Error('이음 선생님만 볼 수 있어요.');
    const now = Date.now(), ago = (min) => new Date(now - min * 60000).toISOString();
    return {
      now: ago(0),
      bans: Array.from({ length: classesOf(db) }, (_, i) => {
        const ban = i + 1;
        const made = ban === 4 ? { seen_at: ago(0), full_at: ago(50) } : ban === 6 ? { seen_at: ago(95), full_at: ago(95) }
          : ban === 10 ? { seen_at: null, full_at: null } : { seen_at: ago(0), full_at: ago(0) };
        return { ban, ...(db.boardSeen?.[ban] || made) };
      }),
    };
  },
  async boardClosing(ban, date) {
    const db = await loadBoard(), today = kstDay();
    if (!inRange(db, ban, 1)) return { ok: false, badBan: true };
    const from = new Date(Date.parse(today) - 365 * 86400000).toISOString().slice(0, 10);
    const rows = date >= from && date <= today
      ? db.notices.filter((n) => n.kind === '종례' && (n.ban === 0 || n.ban === ban) && n.start <= date && date <= n.end)
        .sort((a, b) => (a.ban !== 0) - (b.ban !== 0) || a.start.localeCompare(b.start) || (a.pos || 0) - (b.pos || 0)).map((n) => ({ t: n.text, c: n.ban ? 1 : 0, ...(n.image ? { img: n.image } : {}) }))
      : [];
    return { ok: true, date, closing: rows };
  },
  // ── 청소 구역 (090 과 같은 규칙) ──
  async boardCleaning(ban) {
    const db = await loadBoard();
    if (!inRange(db, ban, 1)) return { ok: false, badBan: true, message: '지금 쓰지 않는 반이에요. 반을 다시 골라 주세요.' };
    return { ok: true, rows: db.cleaning.filter((c) => c.ban === ban).map((c) => ({ area: c.area, who: c.who })) };
  },
  async sheetCleaning(ban) {
    const db = await loadBoard(); staffMe(db);
    if (!inRange(db, ban, 1)) throw new Error('대상 반을 다시 선택해 주세요.');
    return { canEdit: canEdit(db, ban), items: db.cleaning.filter((c) => c.ban === ban).map((c) => ({ id: c.id, ver: String(c.u || 0), area: c.area, who: c.who })) };
  },
  async saveCleaningSheet(ban, rows) {
    const db = await loadBoard(), conflicts = []; staffMe(db);
    if (!inRange(db, ban, 1)) throw new Error('대상 반을 다시 선택해 주세요.');
    if (!canEdit(db, ban)) throw new Error('이 반의 청소 구역을 고칠 권한이 없습니다.');
    let saved = 0, added = 0;
    for (const x of rows) {
      const t = sheetTarget(db.cleaning.filter((c) => c.ban === ban), x, conflicts);
      if (!t) continue;
      if (x.del) { db.cleaning = db.cleaning.filter((c) => c !== t.old); saved++; continue; }
      const area = String(x.area || '').trim(), who = String(x.who || '').trim();
      if (!area || area.length > 30) throw new Error('구역은 1~30자로 적어 주세요.');
      if (who.length > 60) throw new Error('담당은 60자까지예요.');
      if (t.old) Object.assign(t.old, { area, who, u: stamp() });
      else { db.cleaning.push({ id: crypto.randomUUID(), ban, area, who, u: stamp() }); added++; }
      saved++;
    }
    if (added && db.cleaning.filter((c) => c.ban === ban).length > 30) throw new Error('청소 구역은 한 반에 30줄까지예요.');
    saveSheet(db);
    return { saved, conflicts };
  },
  async boardTt(ban, num) {
    const db = await loadBoard(), mine = inRange(db, ban, 1) && db.timetables.find((t) => t.b === ban && t.n === num);
    if (!mine) return { ok: false };
    const note = mine.t || [...db.timetables].filter((t) => t.b === ban && t.t).sort((a, b) => b.n - a.n)[0]?.t || '';
    return { ok: true, n: num, d: mine.d, t: note };
  },
  async sheetNotices(ban, kind) {
    const db = await loadCounselDemo(), me = staffMe(db), today = kstDay();
    checkBan(db, ban);
    if (!['관리자', '부장'].includes(me.role) && ban !== 0 && ban !== me.ban) throw new Error('이 반의 안내는 볼 수 없어요.');
    const from = new Date(Date.parse(today) - 60 * 86400000).toISOString().slice(0, 10);
    const items = db.notices.filter((n) => n.ban === ban && n.kind === kind && n.end >= from)
      .sort((a, b) => b.start.localeCompare(a.start) || (a.pos || 0) - (b.pos || 0))
      .map((n) => ({ id: n.id, ver: String(n.u || 0), text: n.text, author: n.author, image: n.image || '', keep: n.keep || '1w', start: n.start, end: n.end,
        canEdit: canEdit(db, ban) || (canPost(db, ban, kind) && n.owner === me.email) }));
    return { today, canEdit: canPost(db, ban, kind), items };
  },
  async saveNoticeSheet(ban, kind, rows) {
    const db = await loadBoard(), me = staffMe(db), conflicts = [];
    checkBan(db, ban);
    if (!canPost(db, ban, kind)) throw new Error('이 대상에는 안내를 등록할 권한이 없습니다.');
    const all = canEdit(db, ban);
    // 남의 전체 종례가 한 줄이라도 있으면 아무것도 저장하지 않음 (서버와 같게)
    if (!all && rows.some((x) => x.id && db.notices.some((n) => n.id === x.id && n.ban === ban && n.kind === kind && n.owner !== me.email))) {
      throw new Error('다른 선생님이 올린 전체 종례는 고칠 수 없어요.');
    }
    let saved = 0;
    for (const x of rows) {
      const t = sheetTarget(db.notices.filter((n) => n.ban === ban && n.kind === kind), x, conflicts);
      if (!t) continue;
      if (x.del) { db.notices = db.notices.filter((n) => n !== t.old); saved++; continue; }
      const text = String(x.text || '').trim();
      if (!x.start || !x.end) throw new Error('날짜를 올바르게 입력해 주세요.');
      if (x.end < x.start) throw new Error('끝나는 날은 시작일보다 빠를 수 없습니다.');
      if (text.length < 1 || text.length > 500) throw new Error('안내 내용은 1자 이상 500자 이하로 입력해 주세요.');
      const next = { text, start: x.start, end: x.end, keep: x.keep || '1w', u: stamp() };
      if (x.photo !== undefined) next.image = x.photo ? await dataUrl(x.photo) : '';
      if (t.old) {
        if (t.old.auto && (t.old.text !== next.text || t.old.start !== next.start || t.old.end !== next.end || (next.image && next.image !== t.old.image))) next.auto = '';   // 고치면 선생님 글
        Object.assign(t.old, next);
      } else {
        const pos = Math.max(0, ...db.notices.filter((n) => n.ban === ban && n.kind === kind && n.start === x.start).map((n) => n.pos || 0)) + 1;
        db.notices.push({ id: crypto.randomUUID(), ban, kind, author: me.name, owner: me.email, image: '', pos, ...next });
      }
      saved++;
    }
    saveSheet(db);
    return { saved, conflicts };
  },
  async sendVideo(v) {
    const db = await loadBoard(), me = staffMe(db);
    checkBan(db, v.ban);
    if (!canEdit(db, v.ban)) throw new Error('이 대상에는 영상을 보낼 권한이 없습니다.');
    if (!/^[A-Za-z0-9_-]{11}$/.test(v.id)) throw new Error('유튜브 영상 주소를 확인해 주세요.');
    if (v.title.length > 60) throw new Error('제목은 60자 이하로 입력해 주세요.');
    db.videos = db.videos.filter((x) => x.ban !== v.ban);
    db.videos.push({ ban: v.ban, mode: v.mode === 'show' ? 'show' : 'link', id: v.id, start: v.start, title: v.title, day: kstDay(), author: me.name, key: crypto.randomUUID() });
    save(db);
  },
  async listVideos() {
    const db = await loadBoard(), me = staffMe(db), head = ['관리자', '부장'].includes(me.role);
    return db.videos.filter((x) => x.day === kstDay() && inRange(db, x.ban) && (head || x.ban === 0 || x.ban === me.ban))
      .sort((a, b) => a.ban - b.ban).map((x) => ({ ...x, canStop: canEdit(db, x.ban) }));
  },
  async stopVideo(key) {
    const db = await loadBoard(); staffMe(db);
    const v = db.videos.find((x) => x.key === key);
    if (!v) throw new Error('이미 끝났거나 바뀐 영상입니다. 새로고침해 주세요.');
    if (!canEdit(db, v.ban)) throw new Error('이 영상을 끝낼 권한이 없습니다.');
    db.videos = db.videos.filter((x) => x !== v); save(db);
  },
  async boardSettings() {
    const db = await loadBoard(); staffMe(db);
    return { grade: db.settings.grade || 3, classes: classesOf(db), current: Array.from({ length: classesOf(db) + 1 }, (_, b) => themeOf(db, b)) };
  },
  async setTheme(ban, theme) {
    const db = await loadBoard(); staffMe(db);
    checkBan(db, ban);
    if (!canEdit(db, ban)) throw new Error('이 대상의 디자인을 바꿀 권한이 없습니다.');
    if (!/^(v[1-6]|y[1-4]|y5-(sky|cream|mint|lavender|pink|navy|forest|charcoal))$/.test(theme)) throw new Error('디자인을 다시 골라 주세요.');
    if (ban === 0) for (const k of Object.keys(db.settings)) if (k.startsWith('theme:') && inRange(db, +k.slice(6))) delete db.settings[k];
    db.settings[ban ? 'theme:' + ban : 'theme'] = theme; save(db);
  },
  async setGrade(grade) {
    const db = await loadBoard(), me = staffMe(db);
    if (!['관리자', '부장'].includes(me.role)) throw new Error('부장이나 관리자만 바꿀 수 있습니다.');
    if (![1, 2, 3].includes(grade)) throw new Error('학년을 다시 골라 주세요.');
    db.settings.grade = grade; save(db);
  },
  async listTimetables() {
    const db = await loadBoard(); staffMe(db);
    return Array.from({ length: classesOf(db) }, (_, i) => i + 1).filter((b) => canEdit(db, b))
      .map((ban) => ({ ban, nums: db.timetables.filter((t) => t.b === ban).map((t) => t.n).sort((a, b) => a - b) }));
  },
  async saveTimetables(list) {
    const db = await loadBoard(); staffMe(db);
    if (!list.length) throw new Error('넣을 시간표가 없습니다.');
    const bans = [...new Set(list.map((x) => x.b))].sort((a, b) => a - b), seen = new Set();
    for (const x of list) {
      if (!inRange(db, x.b, 1)) throw new Error(`반을 골라 주세요. (1~${classesOf(db)})`);
      if (!canEdit(db, x.b)) throw new Error(x.b + '반은 올릴 수 없습니다. 담임은 자기 반만 올립니다.');
      if (!(x.n >= 1 && x.n <= 60)) throw new Error('번호를 1~60 숫자로 적어 주세요.');
      if (seen.has(x.b + '-' + x.n)) throw new Error(x.b + '반 ' + x.n + '번 표가 두 개 있습니다.');
      seen.add(x.b + '-' + x.n);
    }
    const res = { bans: bans.map((ban) => ({ ban, count: list.filter((x) => x.b === ban).length, before: db.timetables.filter((t) => t.b === ban).length })) };
    db.timetables = db.timetables.filter((t) => !bans.includes(t.b)).concat(list.map(({ b, n, t, d }) => ({ b, n, t, d })));
    save(db);
    return res;
  },
  // ── 일정 · 입시 안내 (082 와 같은 규칙) ──
  async listEvents() {
    const db = await loadBoard(); staffMe(db);
    const today = kstDay(), from = (schoolYear(today) - 1) + '-03-01';
    return { today, events: db.events.filter((x) => x.end >= from && inRange(db, x.ban)).sort(byStart).map(({ at, u, ...x }) => ({ ...x, ver: String(u || 0), canEdit: canEdit(db, x.ban) })) };
  },
  async saveEvent(e) {
    const db = await loadBoard(), me = staffMe(db);
    const x = { date: e.date, end: e.end || e.date, ban: e.ban, category: e.category, text: cleanLine(e.text) };
    checkEvent(db, x);
    if (!e.id) db.events.push({ id: crypto.randomUUID(), ...x, author: me.name, at: Date.now() });
    else {
      const old = db.events.find((v) => v.id === e.id);
      if (!old) throw new Error('이미 삭제되었거나 찾을 수 없습니다. 새로고침해 주세요.');
      if (!canEdit(db, old.ban)) throw new Error('이 일정을 고칠 권한이 없습니다.');
      Object.assign(old, x, { u: stamp() });
    }
    save(db);
  },
  async deleteEvent(id) {
    const db = await loadBoard(); staffMe(db);
    const x = db.events.find((v) => v.id === id);
    if (!x) throw new Error('이미 삭제되었거나 찾을 수 없습니다. 새로고침해 주세요.');
    if (!canEdit(db, x.ban)) throw new Error('이 일정을 삭제할 권한이 없습니다.');
    db.events = db.events.filter((v) => v !== x); save(db);
  },
  async addEvents(items) {
    const db = await loadBoard(), me = staffMe(db);
    if (!items.length) throw new Error('일정을 한 줄에 하나씩 적어 주세요.');
    if (items.length > 100) throw new Error('한 번에 100줄까지 넣을 수 있습니다. 나눠서 넣어 주세요.');
    let added = 0;
    for (const x of items) {
      checkEvent(db, x);
      if (db.events.some((v) => eventKey(v) === eventKey(x))) continue;
      db.events.push({ id: crypto.randomUUID(), ...x, author: me.name, at: Date.now() + added });
      added++;
    }
    save(db);
    return { added, skipped: items.length - added };
  },
  async saveEventSheet(rows) {
    const db = await loadBoard(), me = staffMe(db), conflicts = [];
    let saved = 0;
    for (const x of rows) {
      const t = sheetTarget(db.events, x, conflicts);
      if (!t) continue;
      if (t.old && !canEdit(db, t.old.ban)) throw new Error('이 일정을 고칠 권한이 없습니다.');
      if (x.del) { db.events = db.events.filter((v) => v !== t.old); saved++; continue; }
      const v = { date: x.date, end: x.end || x.date, ban: x.ban, category: x.category, text: cleanLine(x.text) };
      checkEvent(db, v);
      if (t.old) Object.assign(t.old, v, { u: stamp() });
      else db.events.push({ id: crypto.randomUUID(), ...v, author: me.name, at: Date.now() + saved, u: stamp() });
      saved++;
    }
    saveSheet(db);
    return { saved, conflicts };
  },
  async applyList() {
    const db = await loadBoard(), me = staffMe(db);
    if ((db.appsSeed || 0) < 4) { db.apps = DEMO_APPS; db.appsSeed = 4; db.appsAt = kstDay(); save(db); }
    const all = canAddAdm(me);   // 부장 · 관리자 · 진학 담당은 모든 반, 나머지는 자기 반만
    return { grade: db.settings.grade || 3, canManage: all, at: db.appsAt || '', items: db.apps.filter((a) => all || a.ban === me.ban).map((a) => ({ ...a })) };
  },
  async applySave(rows) {
    const db = await loadBoard(), me = staffMe(db);
    if (!canAddAdm(me)) throw new Error('진학 담당 · 부장 선생님만 할 수 있습니다.');
    if (!rows.length || rows.length > 5000 || rows.some((a) => !cleanLine(a.univ) || !(a.ban >= 1 && a.ban <= 20))) throw new Error('반 · 대학 이름을 확인해 주세요.');
    db.apps = rows.map(appOnly); db.appsSeed = 4; db.appsAt = kstDay(); save(db);
    return { saved: db.apps.length };
  },
  async applyClear() {
    const db = await loadBoard(), me = staffMe(db);
    if (!canAddAdm(me)) throw new Error('진학 담당 · 부장 선생님만 할 수 있습니다.');
    const n = (db.apps || []).length;
    db.apps = []; db.appsSeed = 4; save(db);
    return n;
  },
  async saveAdmissionSheet(rows) {
    const db = await loadBoard(), me = staffMe(db), conflicts = [];
    if (!canAddAdm(me)) throw new Error('진학 담당 · 부장 선생님만 할 수 있습니다.');
    let saved = 0;
    for (const x of rows) {
      const t = sheetTarget(db.admissions, x, conflicts);
      if (!t) continue;
      if (t.old && !canAddAdm(me)) throw new Error('진학 담당 · 부장 선생님만 고칠 수 있습니다.');
      if (x.del) { db.admissions = db.admissions.filter((v) => v !== t.old); saved++; continue; }
      const v = { ...admissionRow(x), keep: x.keep || '1w', u: stamp() };
      if (x.photo !== undefined) v.image = x.photo ? await dataUrl(x.photo) : '';
      if (t.old) Object.assign(t.old, v);
      else db.admissions.push({ id: crypto.randomUUID(), image: '', ...v, author: me.name, owner: me.email, at: Date.now() - saved });
      saved++;
    }
    saveSheet(db);
    return { saved, conflicts };
  },
  async itemImages() {
    const db = await loadSignups(); staffMe(db);
    const pick = (list) => Object.fromEntries(list.filter((x) => x.image).map((x) => [x.id, { image: x.image, keep: x.keep || '1w' }]));
    return { recruits: pick(db.recruits), forms: pick(db.forms) };
  },
  async setItemImage(type, id, ban, photo, keep) {
    const db = await loadSignups(), me = staffMe(db);
    const x = (type === 'recruit' ? db.recruits : db.forms).find((v) => v.id === id);
    if (!x) throw new Error(GONE);
    if (!canEditOwn(db, me, x)) throw new Error('내가 만든 우리 반 항목만 고칠 수 있습니다.');
    if (photo !== undefined) x.image = photo ? await dataUrl(photo) : '';
    if (keep) x.keep = keep;
    saveSheet(db);
  },
  async expireImages() {
    const db = await loadSignups(), me = staffMe(db), today = kstDay();
    let n = 0;
    const clear = (x, end, keep, can) => { if (x.image && end && can && today > photoUntil(end, keep)) { x.image = ''; n++; } };
    for (const x of db.notices) clear(x, x.end, x.kind === '공지' ? '0' : x.keep, canEdit(db, x.ban));
    for (const x of db.admissions) clear(x, x.end || x.date, x.keep, canAddAdm(me));
    for (const x of db.recruits) clear(x, x.date, x.keep, canEditOwn(db, me, x));
    for (const x of db.forms) clear(x, x.date, x.keep, canEditOwn(db, me, x));
    if (n) save(db);
  },
  async listAdmissions() {
    const db = await loadBoard(), me = staffMe(db);
    return {
      today: kstDay(), canAdd: canAddAdm(me), canDefaults: ['관리자', '부장'].includes(me.role),
      items: [...db.admissions].sort(newest).map(({ owner, at, u, ...x }) => ({ image: '', keep: '1w', ...x, ver: String(u || 0), canEdit: canAddAdm(me) })),
    };
  },
  async saveAdmission(a) {
    const db = await loadBoard(), me = staffMe(db);
    if (!canAddAdm(me)) throw new Error('진학 담당 · 부장 선생님만 할 수 있습니다.');
    const x = admissionRow(a);
    if (!a.id) db.admissions.push({ id: crypto.randomUUID(), ...x, author: me.name, owner: me.email, at: Date.now() });
    else {
      const old = db.admissions.find((v) => v.id === a.id);
      if (!old) throw new Error('이미 삭제되었거나 찾을 수 없습니다. 새로고침해 주세요.');
      if (!canAddAdm(me)) throw new Error('진학 담당 · 부장 선생님만 고칠 수 있습니다.');
      Object.assign(old, x);
    }
    save(db);
  },
  async deleteAdmission(id) {
    const db = await loadBoard(), me = staffMe(db);
    const x = db.admissions.find((v) => v.id === id);
    if (!x) throw new Error('이미 삭제되었거나 찾을 수 없습니다. 새로고침해 주세요.');
    if (!canAddAdm(me)) throw new Error('진학 담당 · 부장 선생님만 삭제할 수 있습니다.');
    db.admissions = db.admissions.filter((v) => v !== x); save(db);
  },
  async addAdmissions(items) {
    const db = await loadBoard(), me = staffMe(db);
    if (!canAddAdm(me)) throw new Error('진학 담당 · 부장 선생님만 할 수 있습니다.');
    if (!items.length) throw new Error('넣을 일정이 없습니다.');
    if (items.length > 300) throw new Error('한 번에 300줄까지 넣을 수 있습니다. 파일을 나눠 주세요.');
    const rows = items.map(admissionRow), seen = new Set(db.admissions.map(noTitleSpace));
    let added = 0;
    for (const x of rows) {
      if (!x.date) throw new Error('시작일 칸이 비어 있습니다.');
      if (seen.has(noTitleSpace(x))) continue;
      seen.add(noTitleSpace(x));
      db.admissions.push({ id: crypto.randomUUID(), ...x, author: me.name, owner: me.email, at: Date.now() + added });
      added++;
    }
    save(db);
    return { added, skipped: rows.length - added };
  },
  async addAdmissionDefaults() {
    const db = await loadBoard(), me = staffMe(db);
    if (!['관리자', '부장'].includes(me.role)) throw new Error('부장이나 관리자만 할 수 있습니다.');
    const flat = (s) => s.replace(/\s+/g, '');
    const add = ADM_DEFAULTS.filter((d) => !db.admissions.some((x) => flat(x.title) === flat(d[2]) && x.date && Math.abs(dayCount(x.date, d[0])) <= 60));
    db.admissions.push(...add.map((d) => admFrom(d, me)));
    save(db);
    return { added: add.length, skipped: ADM_DEFAULTS.length - add.length };
  },
  async studentSchedule(no, name, pin) {
    const db = await loadBoard(), v = verify(db, no, name, pin);
    if (v.status !== 'ok') deny('처음 화면에서 비밀번호를 먼저 정해 주세요.');
    const today = kstDay(), from = schoolYear(today) + '-03-01';
    return {
      today,
      events: db.events.filter((x) => (x.ban === 0 || x.ban === v.r.ban) && inRange(db, x.ban) && x.end >= from).sort(byStart)
        .map(({ date, end, ban, category, text }) => ({ date, end, ban, category, text })),
      admissions: [...db.admissions].sort(newest).map(({ id, owner, author, at, u, keep, ...x }) => x),
    };
  },
  // ── 신청 받기 · 설문지 (083 과 같은 규칙) ──
  async listRecruits() {
    const db = await loadSignups(), me = staffMe(db), head = ['관리자', '부장'].includes(me.role);
    const scope = head ? 0 : me.role === '담임' && me.ban && me.ban <= classesOf(db) ? me.ban : -1;
    const items = db.recruits.filter((r) => inRange(db, r.ban)).filter((r) => scope <= 0 || r.ban === 0 || r.ban === scope).sort(newest).map((r) => {
      const all = db.applies.filter((a) => a.rid === r.id), seen = all.filter((a) => scope === 0 || a.ban === scope);
      const order = (c) => r.options.findIndex((o) => o.name === c);
      return {
        id: r.id, title: r.title, text: r.text, date: r.date, ban: r.ban, question: r.question, closed: r.closed, author: r.author,
        canEdit: canEditOwn(db, me, r), total: all.length,
        options: r.options.map((o) => ({ ...o, count: all.filter((a) => a.choice === o.name).length, seen: seen.filter((a) => a.choice === o.name).length })),
        people: seen.sort((a, b) => order(a.choice) - order(b.choice) || a.ban - b.ban || a.sid.localeCompare(b.sid))
          .map(({ sid, name, ban, choice, answer, at }) => ({ sid, name, ban, choice, answer, at })),
      };
    });
    return { today: kstDay(), scope, targets: targetsOf(db), items };
  },
  async saveRecruit(p) {
    const db = await loadSignups(), me = staffMe(db);
    checkBan(db, p.ban);
    if (!canEdit(db, p.ban)) throw new Error('부장은 모두, 담임은 자기 반만 만들 수 있습니다.');
    const x = { title: cleanLine(p.title), text: cleanText(p.text), question: cleanLine(p.question), date: p.date || '', ban: p.ban, options: recruitOptions(p.options) };
    if (x.title.length < 1 || x.title.length > 60) throw new Error('제목은 1자 이상 60자 이하로 입력해 주세요.');
    if (x.text.length > 300) throw new Error('설명은 300자 이하로 입력해 주세요.');
    if (x.question.length > 40) throw new Error('질문은 40자 이하로 입력해 주세요.');
    const id = p.id || crypto.randomUUID();
    if (!p.id) db.recruits.push({ id, ...x, closed: false, author: me.name, owner: me.email, at: Date.now() });
    else {
      const old = db.recruits.find((v) => v.id === p.id);
      if (!old) throw new Error(GONE);
      if (!canEditOwn(db, me, old)) throw new Error('내가 만든 우리 반 모집만 고칠 수 있습니다.');
      const mine = db.applies.filter((a) => a.rid === old.id);
      if (x.ban && mine.some((a) => a.ban !== x.ban)) throw new Error('다른 반 학생이 이미 신청해 대상을 바꿀 수 없습니다.');
      for (const o of old.options) {
        const n = mine.filter((a) => a.choice === o.name).length, next = x.options.find((v) => v.name === o.name);
        if (!n) continue;
        if (!next) throw new Error(`신청자가 있는 항목(${o.name})은 지우거나 이름을 바꿀 수 없습니다.`);
        if (next.cap && next.cap < n) throw new Error(`${o.name}: 이미 ${n}명이 신청해 정원을 그보다 줄일 수 없습니다.`);
      }
      Object.assign(old, x);
    }
    save(db);
    return id;
  },
  async closeRecruit(id, closed) {
    const db = await loadSignups(), me = staffMe(db), x = db.recruits.find((v) => v.id === id);
    if (!x) throw new Error(GONE);
    if (!canEditOwn(db, me, x)) throw new Error('내가 만든 우리 반 모집만 마감할 수 있습니다.');
    x.closed = !!closed; save(db);
  },
  async deleteRecruit(id) {
    const db = await loadSignups(), me = staffMe(db), x = db.recruits.find((v) => v.id === id);
    if (!x) throw new Error(GONE);
    if (!canEditOwn(db, me, x)) throw new Error('내가 만든 우리 반 모집만 삭제할 수 있습니다.');
    db.recruits = db.recruits.filter((v) => v !== x); db.applies = db.applies.filter((a) => a.rid !== id); save(db);
  },
  async listForms() {
    const db = await loadSignups(), me = staffMe(db);
    return { today: kstDay(), targets: targetsOf(db), items: db.forms.filter((f) => inRange(db, f.ban)).sort(newest).map(({ owner, at, ...x }) => ({ ...x, canEdit: canEditOwn(db, me, { ban: x.ban, owner }) })) };
  },
  async saveForm(p) {
    const db = await loadSignups(), me = staffMe(db);
    checkBan(db, p.ban);
    if (!canEdit(db, p.ban)) throw new Error('부장은 모두, 담임은 자기 반만 올릴 수 있습니다.');
    const x = { title: cleanLine(p.title), link: String(p.link || '').trim(), text: cleanText(p.text), date: p.date || '', ban: p.ban };
    if (x.title.length < 1 || x.title.length > 60) throw new Error('제목은 1자 이상 60자 이하로 입력해 주세요.');
    if (!parseFormLink(x.link)) throw new Error(FORM_LINK_MSG);
    if (isFormEditLink(x.link)) throw new Error('설문지를 고치는 주소입니다. 설문지의 보내기에서 링크를 복사해 넣어 주세요.');
    if (x.text.length > 300) throw new Error('설명은 300자 이하로 입력해 주세요.');
    const id = p.id || crypto.randomUUID();
    if (!p.id) db.forms.push({ id, ...x, author: me.name, owner: me.email, at: Date.now() });
    else {
      const old = db.forms.find((v) => v.id === p.id);
      if (!old) throw new Error(GONE);
      if (!canEditOwn(db, me, old)) throw new Error('내가 올린 우리 반 항목만 고칠 수 있습니다.');
      Object.assign(old, x);
    }
    save(db);
    return id;
  },
  async deleteForm(id) {
    const db = await loadSignups(), me = staffMe(db), x = db.forms.find((v) => v.id === id);
    if (!x) throw new Error(GONE);
    if (!canEditOwn(db, me, x)) throw new Error('내가 올린 우리 반 항목만 삭제할 수 있습니다.');
    db.forms = db.forms.filter((v) => v !== x); save(db);
  },
  async studentForms(no, name, pin) {
    const db = await loadSignups(), me = stuMe(db, no, name, pin), today = kstDay();
    const recruits = db.recruits.filter((r) => (r.ban === 0 || r.ban === me.ban) && inRange(db, r.ban)).sort(newest).map((r) => {
      const all = db.applies.filter((a) => a.rid === r.id), own = all.find((a) => isOwnApply(a, no, name));
      const open = !r.closed && !(r.date && r.date < today);
      if (!open && !own) return null;
      return {
        id: r.id, title: r.title, text: r.text, date: r.date, ban: r.ban, question: r.question, open, image: r.image || '',
        mine: own ? { choice: own.choice, answer: own.answer } : null,
        options: r.options.map((o) => ({ ...o, left: o.cap ? Math.max(0, o.cap - all.filter((a) => a.choice === o.name).length) : null })),
      };
    }).filter(Boolean);
    const forms = db.forms.filter((f) => (f.ban === 0 || f.ban === me.ban) && inRange(db, f.ban)).sort(newest).map(({ title, link, text, date, ban, image }) => ({ title, link, text, date, ban, image: image || '' }));
    return { today, recruits, forms };
  },
  async studentApply(no, name, pin, id, choice, answer) {
    const db = await loadSignups(), me = stuMe(db, no, name, pin);
    if (!me.consent_ver) deny('동의해야 쓸 수 있어요.');
    const no_ = (message, extra) => ({ ok: false, message, ...extra });
    let reply = cleanLine(answer);
    if (reply.length > 100) return no_('답은 100자 이하로 입력해 주세요.');
    const r = db.recruits.find((v) => v.id === id);
    if (!r || (r.ban !== 0 && r.ban !== me.ban) || !inRange(db, r.ban)) return no_('없어진 모집입니다. 새로고침해 주세요.', { closed: true });
    if (r.closed || (r.date && r.date < kstDay())) return no_('마감된 모집입니다.', { closed: true });
    const o = r.options.find((v) => v.name === choice);
    if (!o) return no_('항목을 골라 주세요.');
    if (r.question && !reply) return no_('질문에 답해 주세요.');
    if (!r.question) reply = '';
    const own = db.applies.find((a) => a.rid === id && isOwnApply(a, no, name));
    if (o.cap && own?.choice !== o.name && db.applies.filter((a) => a.rid === id && a.choice === o.name).length >= o.cap) {
      return no_('정원이 찼습니다. 다른 항목을 골라 주세요.', { full: true });
    }
    const row = { rid: id, sid: no, name: me.student_name, ban: me.ban, choice: o.name, answer: reply, at: kstStamp() };
    if (own) Object.assign(own, row); else db.applies.push(row);
    save(db);
    return { ok: true, changed: !!own };
  },
  async studentCancel(no, name, pin, id) {
    const db = await loadSignups(), me = stuMe(db, no, name, pin), r = db.recruits.find((v) => v.id === id);
    if (!r || (r.ban !== 0 && r.ban !== me.ban) || !inRange(db, r.ban)) return { ok: false, closed: true, message: '없어진 모집입니다. 새로고침해 주세요.' };
    if (r.closed || (r.date && r.date < kstDay())) return { ok: false, closed: true, message: '마감된 모집입니다.' };
    db.applies = db.applies.filter((a) => !(a.rid === id && isOwnApply(a, no, name))); save(db);
    return { ok: true };
  },
  // ── 방과후 일정 (101 과 같은 규칙: 본인 것만) ──
  async listEvening() {
    const db = await loadBoard(), me = staffMe(db);
    db.evening ||= [];
    db.eveningSeeded ||= [];
    if (!db.eveningSeeded.includes(me.email)) {
      // 예시: 오늘부터의 평일 몇 칸 + 쉬는 날 하루
      const week = [];
      for (let d = kstDay(); week.length < 10; d = new Date(Date.parse(d) + 86400000).toISOString().slice(0, 10)) {
        if (new Date(Date.parse(d)).getUTCDay() % 6 && !offName(d, [])) week.push(d);
      }
      for (const [i, list, kind, memo] of [[0, [1, 2], '방과후', '(예시) 2학년 보충'], [1, [1, 2, 3], '초근', ''], [3, [3], '출장', '(예시) 교육청'], [4, [1], '기타', '']]) {
        for (const slot of list) db.evening.push({ owner: me.email, day: week[i], slot, kind, memo });
      }
      if (!db.events.some((x) => x.id === 'demo-off')) db.events.push({ id: 'demo-off', date: week[6], end: week[6], ban: 0, category: '학사', text: '(예시) 재량휴업일', author: me.name, at: Date.now() });
      db.eveningSeeded.push(me.email);
      save(db);
    }
    return db.evening.filter((x) => x.owner === me.email).map(({ owner, ...x }) => x);
  },
  async saveEvening(days, slots, kind, memo) {
    const db = await loadBoard(), me = staffMe(db), note = cleanLine(memo);
    if (!days.length || days.length > 62) throw new Error('날짜는 한 번에 62일까지 고를 수 있어요.');
    if (!slots.length || slots.some((s) => ![1, 2, 3].includes(s))) throw new Error('타임을 골라 주세요.');
    if (kind && !['방과후', '초근', '출장', '기타'].includes(kind)) throw new Error('종류를 골라 주세요.');
    if (note.length > 30) throw new Error('메모는 30자까지 적을 수 있어요.');
    db.evening = (db.evening || []).filter((x) => !(x.owner === me.email && days.includes(x.day) && slots.includes(x.slot)));
    if (kind) for (const day of days) for (const slot of slots) db.evening.push({ owner: me.email, day, slot, kind, memo: note });
    save(db);
  },
  // ── 내 시간표 (098 과 같은 규칙: 본인 것만) ──
  async listMyTt() {
    const db = await load(), me = staffMe(db);
    return (db.myTt || []).filter((x) => x.owner === me.email).map(({ owner, ...x }) => x).sort((a, b) => a.dow - b.dow || a.period - b.period);
  },
  async saveMyTt(dow, period, subject, room) {
    const db = await load(), me = staffMe(db), s = cleanLine(subject), r = cleanLine(room);
    if (s.length > 20 || r.length > 20) throw new Error('20자 안으로 적어 주세요.');
    db.myTt = (db.myTt || []).filter((x) => !(x.owner === me.email && x.dow === dow && x.period === period));
    if (s) db.myTt.push({ owner: me.email, dow, period, subject: s, room: r });
    save(db);
  },
  async listTodos() {
    const db = await loadTodos(), me = staffMe(db), old = new Date(Date.parse(kstDay()) - 60 * 86400000).toISOString().slice(0, 10);
    const out = [];
    for (const t of db.todos) {
      const mine = t.owner === me.email, by = db.staff.find((s) => s.email === t.owner && s.active);
      if (!by) continue;
      if (mine ? t.done && (t.to === '나' || (t.due && t.due < old)) : !todoTo(t.to, me.role) || t.checks.includes(me.email)) continue;
      const people = mine && t.track ? todoPeople(db, t) : null;
      out.push({ no: t.no, id: t.id, text: t.text, due: t.due, to: t.to, track: t.track, mine, by: by.name, done: mine && !!t.done,
        n: people && people.filter((s) => t.checks.includes(s.email)).length, m: people && people.length });
    }
    return out.sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999') || a.no - b.no);
  },
  async addTodo({ text, id, due, to, track }) {
    const db = await loadTodos(), value = cleanLine(text);
    if (!value) throw new Error('할 일을 써 주세요.');
    if (value.length > 100) throw new Error('할 일은 100자까지 쓸 수 있습니다.');
    if (!due) throw new Error('날짜를 골라 주세요.');
    if (!['나', '학년부', '전체'].includes(to)) throw new Error('받는 사람을 다시 골라 주세요.');
    const mine = db.todos.filter((t) => t.owner === db.me), same = mine.find((t) => t.id === id);
    if (same) return { no: same.no, id };
    if (mine.filter((t) => !t.done).length >= 100) throw new Error('남은 할 일은 100개까지입니다. 끝낸 것을 체크해 주세요.');
    db.todoNo = (db.todoNo || 0) + 1;
    db.todos.push({ no: db.todoNo, owner: db.me, id, text: value, due, to, track: to !== '나' && !!track, done: false, checks: [] }); save(db);
    return { no: db.todoNo, id };
  },
  async doneTodos() {
    const db = await loadTodos(), me = staffMe(db), from = new Date(Date.parse(kstDay()) - 6 * 86400000).toISOString().slice(0, 10);
    const out = [];
    for (const t of db.todos) {
      const mine = t.owner === me.email, by = db.staff.find((s) => s.email === t.owner && s.active);
      const at = mine ? t.done && t.doneAt : todoTo(t.to, me.role) && t.checks.includes(me.email) && t.checkedAt?.[me.email];
      if (!by || !at || at < from) continue;
      out.push({ no: t.no, id: t.id, text: t.text, due: t.due, to: t.to, track: t.track, mine, by: by.name, done: true, doneAt: at, n: null, m: null });
    }
    return out.sort((a, b) => b.doneAt.localeCompare(a.doneAt) || b.no - a.no);
  },
  async setTodoDone(no, done) {
    const db = await loadTodos(), me = staffMe(db), t = db.todos.find((x) => x.no === no);
    if (!t || (t.owner !== me.email && !todoTo(t.to, me.role))) throw new Error('없어진 할 일입니다.');
    if (t.owner === me.email) { t.done = done !== false; t.doneAt = kstDay(); }
    else {
      t.checks = t.checks.filter((e) => e !== me.email);
      if (done !== false) { t.checks.push(me.email); (t.checkedAt ||= {})[me.email] = kstDay(); }
    }
    save(db);
  },
  async deleteTodo(no) {
    const db = await loadTodos(), t = db.todos.find((x) => x.no === no && x.owner === db.me);
    if (!t) throw new Error('올린 사람만 지울 수 있어요. 새로고침해 주세요.');
    db.todos = db.todos.filter((x) => x !== t); save(db);
  },
  async todoStatus(no) {
    const db = await loadTodos(), t = db.todos.find((x) => x.no === no && x.owner === db.me && x.track);
    if (!t) throw new Error('완료 확인을 볼 수 없는 할 일입니다.');
    return todoPeople(db, t).map((s) => ({ name: s.name, done: t.checks.includes(s.email) })).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  },
  async clubGet() {
    const db = await loadClub(), me = clubMe(db, '담임 · 부장 선생님만 볼 수 있어요.'), c = db.club, s = c.survey;
    const survey = s && {
      id: s.id, title: s.title, fields: [...s.fields], picks: s.picks, due: s.due, state: s.state, rev: s.rev,
      can_delete: isHeadMe(db) || s.created_by === me.email,
      updated_name: db.staff.find((x) => x.email === s.updated_by)?.name || '', updated_at: s.updated_at || null,
    };
    return {
      today: kstDay(),
      classes: classesOf(db),
      joined: clubStudents(db).filter((r) => r.joined_at).length,
      survey: survey || null,
      students: clubStudents(db).map((r) => {
        const p = c.picks[r.student_no], m = c.members[r.student_no];
        return { no: r.student_no, name: r.student_name, ban: r.ban, picks: p ? [...p.picks] : [], wish: p?.wish || '', source: p?.source || null,
          club: m ? m.club : null, fixed: !!m?.fixed };
      }),
      clubs: s ? [...c.clubs].sort((a, b) => a.name.localeCompare(b.name, 'ko')).map((k) => ({ ...k, count: clubCount(db, k.id) })) : [],
    };
  },
  async clubPickFor({ survey, no, from, fromWish, picks, wish }) {
    const db = await loadClub();
    clubMe(db);
    const s = db.club.survey, r = clubStudents(db).find((x) => x.student_no === no);
    if (!r) throw new Error('명단에 없는 학생이에요. 새로고침해 주세요.');
    if (!s) throw new Error('조사가 없어요. 새로고침해 주세요.');
    const was = db.club.picks[no];
    if (s.id !== survey || JSON.stringify(was?.picks || []) !== JSON.stringify(from) || (was?.wish || '') !== fromWish) throw new Error(CLUB_STALE);
    if (s.state === 'done') throw new Error('이미 확정한 조사예요. 새로고침해 주세요.');
    const why = clubPickProblem(s, picks, wish);
    if (why) throw new Error(why);
    db.club.picks[no] = { name: r.student_name, picks: [...picks], wish: String(wish || '').trim(), source: 'teacher' };
    if (s.state === 'closed') s.rev++;
    save(db);
  },
  async clubSurveySave(o) {
    const { db, me, c, s } = await clubStaff();
    const title = String(o.title || '').trim(), fields = (o.fields || []).map((f) => String(f).trim()).filter(Boolean), picks = o.picks, due = o.due;
    if (!title || title.length > 40) throw new Error('제목을 40자 안으로 넣어 주세요.');
    if (fields.length < 2 || fields.length > 20) throw new Error('분야는 2~20개로 넣어 주세요.');
    if (fields.some((f) => f.length > 20)) throw new Error('분야 이름은 20자까지예요.');
    if (new Set(fields).size !== fields.length) throw new Error('같은 분야가 두 번 있어요.');
    if (![1, 2, 3].includes(picks)) throw new Error('지망 수는 1~3이에요.');
    if (picks > fields.length) throw new Error('분야가 지망 수보다 적어요.');
    if (!due) throw new Error('마감일을 골라 주세요.');
    if (!o.id) {
      if (s) throw new Error('지금 조사를 지운 뒤에 새로 시작할 수 있어요.');
      if (due < kstDay()) throw new Error('마감일은 오늘부터 고를 수 있어요.');
      c.survey = { id: ++c.no, title, fields, picks, due, state: 'open', rev: 0, created_by: me.email, updated_by: me.email, updated_at: new Date().toISOString() };
      c.picks = {}; c.clubs = []; c.members = {};
    } else {
      if (s?.id !== o.id) throw new Error('없어진 조사예요. 새로고침해 주세요.');
      if (s.rev !== o.base) throw new Error(CLUB_STALE);
      if (s.state === 'done') throw new Error('확정을 취소한 뒤에 고칠 수 있어요.');
      if (due !== s.due && due < kstDay()) throw new Error('마감일은 오늘부터 고를 수 있어요.');
      const chosen = [...new Set(Object.values(c.picks).flatMap((p) => p.picks))].filter((f) => !fields.includes(f));
      if (chosen.length) throw new Error(`학생이 이미 고른 분야는 뺄 수 없어요: ${chosen.join(', ')}`);
      const used = [...new Set(c.clubs.map((k) => k.field))].filter((f) => !fields.includes(f));
      if (used.length) throw new Error(`동아리가 쓰는 분야는 뺄 수 없어요: ${used.join(', ')}`);
      if (Object.values(c.picks).some((p) => p.picks.length > picks)) throw new Error('이미 낸 학생이 있어 지망 수를 줄일 수 없어요.');
      Object.assign(s, { title, fields, picks, due });
      clubTouch(db, me);
    }
    save(db);
  },
  async clubState(id, base, state) {
    const { db, me, s } = await clubStaff();
    if (s?.id !== id || s.rev !== base || !['open>closed', 'closed>open', 'closed>done', 'done>closed'].includes(s.state + '>' + state)) throw new Error(CLUB_STALE);
    if (state === 'open' && s.due < kstDay()) throw new Error('마감일을 오늘 이후로 고친 뒤에 다시 받을 수 있어요.');
    if (state === 'done' && db.club.clubs.some((c) => c.cap < clubStudents(db).filter((r) => db.club.members[r.student_no]?.club === c.id).length)) throw new Error('정원을 넘은 동아리가 있어요. 정원을 늘리거나 학생을 옮겨 주세요.');
    s.state = state; clubTouch(db, me); save(db);
  },
  async clubSurveyDelete(id) {
    const { db, me, c, s } = await clubStaff();
    if (!isHeadMe(db) && s?.id === id && s.created_by !== me.email) throw new Error('조사를 만든 선생님과 부장 선생님만 지울 수 있어요.');
    if (s?.id !== id) throw new Error('없어진 조사예요. 새로고침해 주세요.');
    c.survey = null; c.picks = {}; c.clubs = []; c.members = {}; save(db);
  },
  async clubSave(survey, base, x) {
    const { db, me, c, s } = await clubStaff();
    const name = String(x.name || '').trim(), teacher = String(x.teacher || '').trim(), place = String(x.place || '').trim(), cap = x.cap;
    if (s?.id !== survey || s.state !== 'closed') throw new Error('동아리는 마감한 뒤(확정 전)에 고칠 수 있어요. 새로고침해 주세요.');
    if (s.rev !== base) throw new Error(CLUB_STALE);
    if (!name || name.length > 30) throw new Error('동아리 이름을 30자 안으로 넣어 주세요.');
    if (!s.fields.includes(x.field)) throw new Error('분야를 골라 주세요.');
    if (!Number.isInteger(cap) || cap < 1 || cap > 100) throw new Error('정원은 1~100명이에요.');
    if (teacher.length > 20) throw new Error('담당 선생님은 20자까지예요.');
    if (place.length > 30) throw new Error('장소는 30자까지예요.');
    if (c.clubs.some((k) => k.name === name && k.id !== x.id)) throw new Error('같은 이름의 동아리가 있어요.');
    if (!x.id) {
      if (c.clubs.length >= 100) throw new Error('동아리는 100개까지 만들 수 있어요.');
      c.clubs.push({ id: ++c.no, name, field: x.field, cap, teacher, place });
    } else {
      const k = c.clubs.find((v) => v.id === x.id);
      if (!k) throw new Error('없어진 동아리예요. 새로고침해 주세요.');
      const n = clubCount(db, k.id);
      if (cap < n) throw new Error(`이미 배정된 학생이 ${n}명이에요. 정원을 그보다 작게 할 수 없어요.`);
      Object.assign(k, { name, field: x.field, cap, teacher, place });
    }
    clubTouch(db, me); save(db);
  },
  async clubRemove(id, base) {
    const { db, me, c, s } = await clubStaff();
    if (s?.state !== 'closed') throw new Error('동아리는 마감한 뒤(확정 전)에 지울 수 있어요. 새로고침해 주세요.');
    if (s.rev !== base) throw new Error(CLUB_STALE);
    if (!c.clubs.some((k) => k.id === id)) throw new Error('없어진 동아리예요. 새로고침해 주세요.');
    c.clubs = c.clubs.filter((k) => k.id !== id);
    for (const [no, m] of Object.entries(c.members)) if (m.club === id) delete c.members[no];
    clubTouch(db, me); save(db);
  },
  async clubAssignSave(survey, base, members) {
    const { db, me, c, s } = await clubStaff();
    if (s?.id !== survey || s.state !== 'closed' || s.rev !== base) throw new Error(CLUB_STALE);
    const active = new Set(clubStudents(db).map((r) => r.student_no)), nos = new Set(members.map((m) => m.no));
    if (nos.size !== members.length) throw new Error('한 학생이 두 번 들어 있어요.');
    if (members.some((m) => !active.has(m.no) || !c.clubs.some((k) => k.id === m.club))) throw new Error(CLUB_STALE);
    if (c.clubs.some((k) => members.filter((m) => m.club === k.id).length > k.cap)) throw new Error('정원을 넘는 동아리가 있어요. 새로고침해 주세요.');
    const fixed = Object.entries(c.members).filter(([no, m]) => m.fixed && active.has(no));
    if (fixed.some(([no, m]) => !members.some((x) => x.no === no && x.club === m.club))) throw new Error(CLUB_STALE);
    const keep = new Set(fixed.map(([no]) => no));
    c.members = Object.fromEntries(members.map((m) => [m.no, { club: m.club, fixed: keep.has(m.no) }]));
    clubTouch(db, me); save(db);
  },
  async clubMove(no, club, from) {
    const { db, me, c, s } = await clubStaff();
    if (s?.state !== 'closed') throw new Error('배정은 마감한 뒤(확정 전)에 고칠 수 있어요. 새로고침해 주세요.');
    if (!clubStudents(db).some((r) => r.student_no === no)) throw new Error('명단에 없는 학생이에요. 새로고침해 주세요.');
    if ((c.members[no]?.club ?? null) !== from) throw new Error(CLUB_STALE);
    if (club == null) delete c.members[no];
    else {
      const k = c.clubs.find((v) => v.id === club);
      if (!k) throw new Error('없어진 동아리예요. 새로고침해 주세요.');
      if (clubCount(db, club, no) >= k.cap) throw new Error('정원이 찼어요. 정원을 먼저 늘려 주세요.');
      c.members[no] = { club, fixed: true };
    }
    clubTouch(db, me); save(db);
  },
  async clubImport(o) {
    const { db, me, c, s } = await clubStaff();
    const list = o.rows;
    if (!Array.isArray(list) || !list.length || list.length > 1000) throw new Error('한 번에 1~1000줄까지 넣을 수 있어요.');
    let v = s;
    if (o.survey == null) {
      if (s) throw new Error('그 사이에 조사가 생겼어요. 새로고침해 주세요.');
      const title = String(o.title || '').trim(), fields = (o.fields || []).map((f) => String(f).trim()).filter(Boolean);
      if (!title || title.length > 40) throw new Error('제목을 40자 안으로 넣어 주세요.');
      if (fields.length < 2 || fields.length > 20) throw new Error('분야는 2~20개로 넣어 주세요.');
      if (fields.some((f) => [...f].length > 20)) throw new Error('분야 이름은 20자까지예요.');
      if (new Set(fields).size !== fields.length) throw new Error('같은 분야가 두 번 있어요.');
      if (![1, 2, 3].includes(o.picks) || o.picks > fields.length) throw new Error('지망 수는 1~3이에요.');
      v = { id: c.no + 1, title, fields, picks: o.picks, due: kstDay(), state: 'closed', rev: 0, created_by: me.email };
    } else {
      if (s?.id !== o.survey || s.rev !== o.base) throw new Error(CLUB_STALE);
      if (s.state === 'done') throw new Error('확정을 취소한 뒤에 올릴 수 있어요.');
    }
    // 하나라도 어긋나면 저장하지 않음 (서버는 전체 취소)
    const names = new Map(db.roster.map((r) => [r.student_no, r])), seen = new Set(), add = [], put = {};
    const out = { added: 0, replaced: 0, skipped: 0, roster_added: 0 };
    for (const e of list) {
      const no = String(e.no || ''), name = String(e.name || '').trim(), r = names.get(no);
      if (!/^\d{5}$/.test(no)) throw new Error(`학번 모양이 아니에요: ${no}`);
      if (seen.has(no)) throw new Error(`같은 학번이 두 번 있어요: ${no}`);
      seen.add(no);
      if (r) {
        if (noSpace(r.student_name) !== noSpace(name)) throw new Error(`명단의 이름과 달라요: ${no}`);
        if (r.ban > classesOf(db)) throw new Error(`쓰지 않는 반이에요: ${no}`);
      } else {
        if (!o.add) throw new Error(`명단에 없어요: ${no}`);
        const ban = +no.slice(1, 3);
        if (!inRange(db, ban, 1)) throw new Error(`쓰지 않는 반이에요: ${no}`);
        if (!name || [...name].length > 20) throw new Error(`이름은 1~20자예요: ${no}`);
        add.push({ student_no: no, student_name: name, ban, joined_at: null });
      }
      const picks = (e.picks || []).map((f) => String(f).trim()).filter(Boolean), wish = String(e.wish || '').trim();
      if (!picks.length || picks.length > v.picks || new Set(picks).size !== picks.length) throw new Error(`지망이 비었거나 겹쳐요: ${no}`);
      if (picks.some((f) => !v.fields.includes(f))) throw new Error(`조사에 없는 분야가 있어요: ${no}`);
      if ([...wish].length > 100) throw new Error(`하고 싶은 활동은 100자까지예요: ${no}`);
      const old = o.survey != null ? c.picks[no] : null;
      if (old && !o.replace) { out.skipped++; continue; }
      if (o.replace && (JSON.stringify(old?.picks || []) !== JSON.stringify(e.from || []) || (old?.wish || '') !== (e.from_wish || ''))) throw new Error(CLUB_STALE);
      if (old) out.replaced++; else out.added++;
      put[no] = { name: r ? r.student_name : name, picks, wish, source: 'form' };
    }
    if (o.survey == null) { c.no++; c.survey = v; c.picks = {}; c.clubs = []; c.members = {}; }
    db.roster.push(...add);
    out.roster_added = add.length;
    Object.assign(c.picks, put);
    clubTouch(db, me); save(db);
    return out;
  },
  async rosterImport(rows) {
    const db = await loadClub();
    clubMe(db);
    if (!Array.isArray(rows) || !rows.length || rows.length > 1000) throw new Error('한 번에 1~1000줄까지 넣을 수 있어요.');
    const add = new Map(), differ = [];
    let same = 0;
    for (const e of rows) {
      const no = String(e.no || ''), name = String(e.name || '').trim(), ban = +no.slice(1, 3);
      if (!/^\d{5}$/.test(no)) throw new Error(`학번 모양이 아니에요: ${no}`);
      if (!name || [...name].length > 20) throw new Error(`이름은 1~20자예요: ${no}`);
      if (!inRange(db, ban, 1)) throw new Error(`쓰지 않는 반이에요: ${no}`);
      if (!canEdit(db, ban)) throw new Error(`담당 반 학생만 넣을 수 있어요: ${no}`);
      const old = db.roster.find((r) => r.student_no === no) || add.get(no);
      if (!old) add.set(no, { student_no: no, student_name: name, ban, joined_at: null });
      else if (noSpace(old.student_name) === noSpace(name)) same++;
      else differ.push({ no, name, old: canEdit(db, old.ban) ? old.student_name : '' });
    }
    db.roster.push(...add.values());
    save(db);
    return { added: add.size, same, differ };
  },
  async studentClub(no, name, pin) {
    const db = await loadClub(), r = stuMe(db, no, name, pin), c = db.club, s = c.survey;
    if (!s || !r || r.ban > classesOf(db)) return { survey: null, mine: null, club: null };
    const open = s.state === 'open' && kstDay() <= s.due, p = c.picks[no], m = c.members[no];
    const k = s.state === 'done' && m && c.clubs.find((v) => v.id === m.club);
    return {
      survey: { id: s.id, title: s.title, due: s.due, state: s.state, open, ...(open ? { fields: [...s.fields], picks: s.picks } : {}) },
      mine: p ? { picks: [...p.picks], wish: p.wish } : null,
      club: k ? { name: k.name, field: k.field, teacher: k.teacher, place: k.place } : null,
    };
  },
  async studentClubPick(no, name, pin, survey, picks, wish) {
    const db = await loadClub(), r = stuMe(db, no, name, pin), s = db.club.survey;
    if (!r || r.ban > classesOf(db)) return { ok: false, message: '지금은 낼 수 없어요.' };
    if (s?.id !== survey || s.state !== 'open' || kstDay() > s.due) return { ok: false, message: '지금은 받지 않아요. 새로고침해 주세요.' };
    const why = clubPickProblem(s, picks, wish);
    if (why) return { ok: false, message: why };
    db.club.picks[no] = { name: r.student_name, picks: [...picks], wish: String(wish || '').trim(), source: 'app' };
    save(db);
    return { ok: true };
  },
  async resetDemo() { localStorage.removeItem(KEY); },
  // 데모만: 부장 탭 출석 칸이 뜨는 날(on) · 평소(off) 만들기
  async demoAttend(on) {
    const db = await load(), today = kstDay();
    seedAttend(db);
    db.att = db.att.filter((a) => a.day !== today);
    db.attClose = (db.attClose || []).filter((c) => c.day !== today);
    if (on) demoToday(db);
    save(db);
  },
};

export const api = isDemo ? demoApi : supabaseApi;
