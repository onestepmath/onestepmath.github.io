// 더보기 > 내 시간표: 월~금 × 1~7교시. 칸을 누르면 적는 창. 본인만 보고 고침(098). 위젯이 같은 자료를 읽음.
import { api } from './api.js?v=16';
import { toast } from './nav.js?v=15';
import { esc } from '../../js/grade.js';

const $ = (id) => document.getElementById(id);
const DAYS = ['월', '화', '수', '목', '금'];
// 수학앱 교무실과 같은 시각 (8:40 ~ 16:30)
export const PERIODS = [['8:40', '9:30'], ['9:40', '10:30'], ['10:40', '11:30'], ['11:40', '12:30'], ['13:40', '14:30'], ['14:40', '15:30'], ['15:40', '16:30']];
let items = [], seq = 0, at = null;

const find = (dow, period) => items.find((x) => x.dow === dow && x.period === period);
function render() {
  const head = `<tr><th></th>${DAYS.map((d) => `<th scope="col">${d}</th>`).join('')}</tr>`;
  const rows = PERIODS.map(([from], i) => `<tr><th scope="row"><b>${i + 1}</b><small>${from}</small></th>${DAYS.map((d, j) => {
    const x = find(j + 1, i + 1);
    return `<td><button type="button" data-dow="${j + 1}" data-period="${i + 1}" aria-label="${d}요일 ${i + 1}교시">${x ? `<span>${esc(x.subject)}</span><small>${esc(x.room)}</small>` : ''}</button></td>`;
  }).join('')}</tr>`);
  $('mt-table').innerHTML = head + rows.join('');
}
async function load() {
  const s = ++seq;
  items = [];               // 다른 계정의 것이 잠깐이라도 보이지 않게
  render();
  $('mt-state').textContent = '불러오는 중...';
  try {
    const got = await api.listMyTt();
    if (s !== seq) return;
    items = got;
    $('mt-state').textContent = '';
    render();
  } catch (e) {
    if (s === seq) $('mt-state').textContent = '시간표를 불러오지 못했어요. ' + e.message;
  }
}
window.addEventListener('eum-page', (e) => { if (e.detail === 'mytt') load(); });
$('mt-table').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-dow]');
  if (!b || $('mt-state').textContent) return;
  at = { dow: +b.dataset.dow, period: +b.dataset.period };
  const x = find(at.dow, at.period);
  $('mt-head').textContent = `${DAYS[at.dow - 1]}요일 ${at.period}교시`;
  $('mt-subject').value = x?.subject ?? '';
  $('mt-room').value = x?.room ?? '';
  // 자주 쓰는 과목은 눌러서 고름
  const used = [...new Set(items.map((v) => v.subject + '\t' + v.room))].slice(0, 8);
  $('mt-used').replaceChildren(...used.map((v) => {
    const [subject, room] = v.split('\t'), c = document.createElement('button');
    c.type = 'button'; c.className = 'chip'; c.textContent = room ? `${subject} ${room}` : subject;
    c.addEventListener('click', () => { $('mt-subject').value = subject; $('mt-room').value = room; });
    return c;
  }));
  $('mt-del').classList.toggle('hidden', !x);
  $('dlg-mt').showModal();
});
async function put(subject, room) {
  const { dow, period } = at, btns = [$('mt-save'), $('mt-del')];
  btns.forEach((b) => (b.disabled = true));
  try {
    await api.saveMyTt(dow, period, subject, room);
    $('dlg-mt').close();
    await load();
  } catch (e) { toast(e.message || '저장하지 못했어요.'); }
  btns.forEach((b) => (b.disabled = false));
}
$('mt-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const subject = $('mt-subject').value.trim();
  if (!subject) return toast('과목을 적어 주세요.');
  put(subject, $('mt-room').value.trim());
});
$('mt-del').addEventListener('click', () => put('', ''));
$('mt-close').addEventListener('click', () => $('dlg-mt').close());
