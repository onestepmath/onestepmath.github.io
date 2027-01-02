// 담임 > 학생 > 명단 엑셀로 넣기 (108): 새 학번만 더함. 바꾸거나 지우지 않고, 학생 계정은 만들지 않음. 파일은 브라우저에서만 읽음
import { api, classCount } from './api.js?v=34';
import { toast } from './nav.js?v=40';
import { buildXlsx } from './xlsx.js?v=8';
import { readTable, guessColumns, checkRoster } from './import.js?v=1';
import { esc } from '../../js/grade.js';

const $ = (id) => document.getElementById(id);
let who = () => null, done = () => {}, seq = 0, pending = null, busy = false;

export function clearRosterImport() {
  seq++; pending = null;
  $('ro-file').value = '';
  $('ro-xpre').innerHTML = '';
}

function template() {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([buildXlsx([{ name: '학생 명단', head: 3, widths: [16, 20], colStyle: 9, rows: [
    [['학생 명단 양식', 1]], [['학번 5자리와 이름을 한 줄에 하나씩 적어요.', 2]], [['학번', 3], ['이름', 3]]] }])],
    { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  a.download = '학생명단_양식.xlsx';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

async function preview(file) {
  const me = who(), g = ++seq;
  pending = null;
  if (!me || !file) return void ($('ro-xpre').innerHTML = '');
  $('ro-xpre').innerHTML = '<p class="muted small">읽는 중…</p>';
  try {
    const table = await readTable(file);
    const canBan = (b) => me.role !== '담임' || b === me.ban;
    const bans = Array.from({ length: classCount }, (_, i) => i + 1).filter(canBan);
    const now = (await Promise.all(bans.map((b) => api.listRoster(b)))).flat();
    if (g !== seq) return;
    const r = checkRoster(table, guessColumns(table.head), { names: new Map(now.map((x) => [x.student_no, x.student_name])), classes: classCount, canBan });
    if (r.fatal) return void ($('ro-xpre').innerHTML = `<p class="cb-note">${esc(r.fatal)}</p>`);
    const over = r.add.length > 1000;
    pending = over ? null : r.add;
    const list = (title, lines) => `<p class="cb-sub">${title}</p><ul class="cb-bad">${lines.slice(0, 100).map((t) => `<li>${t}</li>`).join('')}${lines.length > 100 ? `<li>그 밖 ${lines.length - 100}줄</li>` : ''}</ul>`;
    $('ro-xpre').innerHTML = `${table.sheetNote ? `<p class="cb-note">${esc(table.sheetNote)}</p>` : ''}<p class="cb-sum">새로 넣을 학생 <b>${r.add.length}</b>명${r.same ? ` · 이미 있음 ${r.same}명` : ''}</p>
      ${r.differ.length ? list(`이름이 다른 ${r.differ.length}명 (바꾸지 않아요)`, r.differ.map((x) => `${esc(x.no)} · 명단 ${esc(x.old)} / 파일 ${esc(x.name)}`)) : ''}
      ${r.problems.map((p) => list(`${p.reason} ${p.lines.length}줄`, p.lines.map((l) => `${l.line}줄 · ${esc(l.text)}`))).join('')}
      ${r.add.length && !over ? list('넣을 학생', r.add.map((x) => `${esc(x.no)} ${esc(x.name)}`)) : ''}
      ${over ? '<p class="cb-note">한 번에 1000명까지예요. 파일을 나눠 주세요.</p>' : ''}
      <button type="button" class="primary wide" id="ro-xsave"${pending?.length ? '' : ' disabled'}>${r.add.length}명 저장</button>`;
  } catch (e) {
    if (g === seq) $('ro-xpre').innerHTML = `<p class="cb-note">${esc(e.friendly || /[가-힣]/.test(e.message) ? e.message : '파일을 읽지 못했어요.')}</p>`;
  }
}

async function save() {
  if (busy || !pending?.length) return;
  busy = true;
  $('ro-xsave').disabled = true;
  try {
    const out = await api.rosterImport(pending);
    clearRosterImport();
    if (out.differ.length) $('ro-xpre').innerHTML = `<p class="cb-note">그 사이 이름이 다르게 들어온 학번은 바꾸지 않았어요: ${out.differ.map((x) => esc(x.no)).join(', ')}</p>`;
    toast(`${out.added}명을 명단에 넣었어요.`);
    done();
  } catch (e) { toast(e.message); if ($('ro-xsave')) $('ro-xsave').disabled = false; }
  busy = false;
}

export function initRosterImport({ me, saved }) {
  who = me; done = saved;
  $('ro-form').addEventListener('click', template);
  $('ro-file').addEventListener('change', (e) => preview(e.target.files[0]));
  $('ro-xpre').addEventListener('click', (e) => { if (e.target.closest('#ro-xsave')) save(); });
}
