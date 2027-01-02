// 더보기 > 대리 지정: 담임이 없을 때 다른 담임에게 그 반 출석을 맡김. 부장 · 관리자만 (모든 반)
import { api } from './api.js?v=33';
import { toast } from './nav.js?v=39';
import { esc } from '../../js/grade.js';

const $ = (id) => document.getElementById(id);
const today = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
const md = (d) => `${+d.slice(5, 7)}/${+d.slice(8)}`;
const button = () => document.querySelector('.more-list [data-page="proxy"]');
let me = null, ban = 0, seq = 0;

export function initProxy(staff) {
  if (me?.email !== staff.email) { seq++; ban = 0; }
  me = staff;
  button().classList.remove('hidden');
}
export function clearProxy() {
  seq++; me = null; ban = 0;
  button().classList.add('hidden');
  for (const id of ['px-ban', 'px-who', 'px-list']) $(id).innerHTML = '';
}

async function load() {
  if (!me) return;
  const g = ++seq;
  if (!$('px-from').value || $('px-from').value < today()) $('px-from').value = $('px-to').value = today();
  try {
    const { bans } = await api.attBans(today());
    if (g !== seq) return;
    if (!bans.includes(ban)) ban = bans.includes(me.ban) ? me.ban : bans[0] || 0;
    $('px-ban').innerHTML = bans.map((b) => `<option value="${b}"${b === ban ? ' selected' : ''}>${b}반</option>`).join('');
    $('px-ban').disabled = bans.length < 2;
    if (!ban) return;
    const { teachers, list } = await api.attProxyList(ban);
    if (g !== seq) return;
    const prev = $('px-who').value;
    $('px-who').innerHTML = '<option value="">담임 선생님 고르기</option>' + teachers.map((t) => `<option value="${esc(t.email)}">${esc(t.name)} (${t.ban}반)</option>`).join('');
    $('px-who').value = teachers.some((t) => t.email === prev) ? prev : '';
    $('px-list').innerHTML = list.map((p) => `<li data-id="${p.id}" data-name="${esc(p.name)}"><span><b>${esc(p.name)}</b> ${md(p.from)}${p.to !== p.from ? `~${md(p.to)}` : ''}</span><button type="button" class="danger">취소</button></li>`).join('')
      || '<li class="muted">지정한 선생님이 없어요.</li>';
  } catch (e) { if (g === seq) toast(e.message); }
}
window.addEventListener('eum-page', (e) => { if (e.detail === 'proxy') load(); });
$('px-ban').addEventListener('change', () => { ban = +$('px-ban').value; $('px-list').innerHTML = ''; $('px-who').value = ''; load(); });
$('px-from').addEventListener('change', () => { if ($('px-to').value < $('px-from').value) $('px-to').value = $('px-from').value; });
$('px-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const who = $('px-who').value, a = $('px-from').value, z = $('px-to').value;
  if (!who) return toast('대리할 담임 선생님을 골라 주세요.');
  if (!a || !z) return toast('시작일과 끝나는 날을 골라 주세요.');
  $('px-add').disabled = true;
  try {
    await api.attProxyAdd(ban, who, a, z);
    $('px-who').value = '';
    await load();
    toast('대리를 지정했어요.');
  } catch (x) { toast(x.message); }
  $('px-add').disabled = false;
});
$('px-list').addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const li = b.closest('li');
  if (!confirm(`${li.dataset.name} 선생님의 대리 지정을 취소할까요?`)) return;
  b.disabled = true;
  try { await api.attProxyRemove(+li.dataset.id); await load(); toast('취소했어요.'); }
  catch (x) { toast(x.message); b.disabled = false; }
});
