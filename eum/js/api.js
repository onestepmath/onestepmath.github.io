// 이음 데이터 계층: Supabase(실제) 또는 데모(localStorage). 두 쪽은 같은 함수 목록.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../../js/config.js?v=32';

const demoByUrl = (() => { const q = new URLSearchParams(location.search).get('demo'); return q !== null && q !== '0'; })();
export const isDemo = !SUPABASE_URL || !SUPABASE_ANON_KEY || demoByUrl;

// 이름 → 로그인 이메일 (js/api.js loginEmail, SQL colleague_email 과 같게)
export function loginEmail(id) {
  const v = String(id || '').trim();
  if (v.includes('@')) return v;
  const n = v.replace(/\s/g, '').toLowerCase();
  return 'c' + [...new TextEncoder().encode(n)].map((b) => b.toString(16).padStart(2, '0')).join('') + '@t.mathquiz.app';
}

const BAD_LOGIN = '이름이나 비밀번호가 맞지 않아요. 가입 신청을 했다면 승인 뒤에 로그인할 수 있어요.';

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
const email = async () => (await (await client()).auth.getSession()).data.session?.user?.email?.toLowerCase() || null;

const supabaseApi = {
  // 로그인 안 함: null / 이음 교사 아님: { email, staff: null }
  async me() {
    const e = await email();
    if (!e) return null;
    if (!(await rpc('eum_role'))) return { email: e, staff: null };
    const staff = ok(await (await client()).from('eum_staff').select('email,name,role,ban,active').eq('email', e).maybeSingle());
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
    return ok(await (await client()).from('eum_staff').select('email,name,role,ban,active').order('added_at'));
  },
  async setRole(e, role, ban) { await rpc('eum_set_role', { p_email: e, p_role: role, p_ban: ban }); },
  async setActive(e, on) { await rpc('eum_set_active', { p_email: e, p_on: on }); },
  async resetPw(e, pw) { await rpc('eum_reset_pw', { p_email: e, p_pw: pw }); },
  async remove(e) { await rpc('eum_remove', { p_email: e }); },
};

// ===================== 데모 (이 브라우저에만 저장) =====================
const KEY = 'eum-demo-v1';
const SEED_PW = 'demo1234';   // 데모 계정 암호 (가짜 데이터)
async function hash(pw) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('eum-demo:' + pw));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
async function load() {
  try { const db = JSON.parse(localStorage.getItem(KEY)); if (db?.staff) return db; } catch { /* 새로 만듦 */ }
  const h = await hash(SEED_PW);
  const staff = [['관리자', '관리자', null], ['김부장', '부장', null], ['이담임', '담임', 3], ['박선생', '교사', null]]
    .map(([name, role, ban]) => ({ email: loginEmail(name), name, role, ban, active: true, math: name === '관리자' }));
  const db = {
    staff, me: null,
    users: Object.fromEntries(staff.map((s) => [s.email, h])),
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

const demoApi = {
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
    t.role = role; t.ban = banOf(role, ban); save(db);
  },
  async setActive(e, on) {
    const db = await load(), { me, t } = need(db, e);
    if (t === me) throw new Error('본인 계정은 중지할 수 없어요.');
    t.active = on; save(db);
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
  async resetDemo() { localStorage.removeItem(KEY); },
};

export const api = isDemo ? demoApi : supabaseApi;
