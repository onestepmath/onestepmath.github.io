// 담임 · 진학이 같이 쓰는 모양: 누르면 펼쳐지는 목록 줄 + 쓰던 글을 지키는 쓰기 창
import { esc } from '../../js/grade.js';

// body · acts 는 이미 esc 를 거친 HTML
export const xrow = ({ id, title, sub, when, badge, hot, body, acts }) => `<li data-id="${esc(id)}"><details class="xr"><summary><span class="rw">${when === undefined ? '' : `<em class="xr-when${when.startsWith('~') ? ' tl' : ''}">${esc(when.replace(/^~/, ''))}</em>`}<span><b>${esc(title)}</b>${sub ? `<i>${esc(sub)}</i>` : ''}</span>${badge
  ? `<b class="dd${hot ? ' hot' : ''}">${esc(badge)}</b>` : ''}</span></summary><div class="xr-in">${body || ''}${acts ? `<div class="row-acts">${acts}</div>` : ''}</div></details></li>`;
// 다시 그려도 펼쳐 둔 줄은 그대로
export function fillRows(ul, html) {
  const open = new Set([...ul.querySelectorAll('.xr[open]')].map((d) => d.closest('li').dataset.id));
  ul.innerHTML = html;
  for (const d of ul.querySelectorAll('.xr')) d.open = open.has(d.closest('li').dataset.id);
}

// 쓰기 창. f: { state(): 지금 내용(글자), editing(), draft(): 쓰던 새 글이 있는지, reset(), toast }
// 닫을 때 - 고치던 글: 바뀌었으면 물어봄 / 새 글: 남겨 둠 / 다시 올리기: 안 바꿨으면 비움
const forms = [];
let leaving = false;
export function guardForm(dlg, f) {
  let base = '', copy = false;
  forms.push(f);
  dlg.addEventListener('close', () => {
    if (f.editing()) {
      if (f.state() !== base && !confirm('저장하지 않은 내용이 있습니다. 버리고 닫을까요?')) { dlg.showModal(); return; }
      f.reset();
    } else if (copy && f.state() === base) f.reset();
    else if (f.draft()) f.toast('쓰던 글은 남아 있습니다. 다시 열면 이어서 쓸 수 있습니다.');
    copy = false;
  });
  return { open(isCopy) { copy = !!isCopy; base = f.state(); if (!dlg.open) dlg.showModal(); } };
}
export const drafts = () => forms.filter((f) => f.draft()).length;
export const allowLeave = () => { leaving = true; };   // 이미 물어보고 떠날 때
window.addEventListener('beforeunload', (e) => { if (!leaving && drafts()) { e.preventDefault(); e.returnValue = ''; } });
window.addEventListener('pageshow', () => { leaving = false; });
