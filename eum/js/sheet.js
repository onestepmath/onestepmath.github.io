// 이음 교사 화면 '표 입력' (종례 · 공지 · 일정 · 입시 안내가 함께 씀): 줄 입력 · Enter · Tab · 붙여넣기 · 사진 · 바뀐 줄만 저장
import { noticeImage } from './api.js?v=28';
import { esc } from '../../js/grade.js';
import { weekday, schoolYear } from './schedule.js?v=5';

export const today = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
export const addDays = (ymd, n) => new Date(Date.parse(ymd) + n * 86400000).toISOString().slice(0, 10);
export const dayLabel = (ymd) => { const [, m, d] = ymd.split('-').map(Number); return `${m}.${d} (${weekday(ymd)})`; };
export const KEEPS = [['1w', '1주일'], ['1m', '1개월'], ['3m', '3개월'], ['year', '학년 말']];
export const keepOptions = (now) => KEEPS.map(([v, l]) => `<option value="${v}"${v === now ? ' selected' : ''}>${l}</option>`).join('');

// ── 사진 1장: 브라우저에서 긴 변 1600px JPEG, 1MB 이하 ──
const PHOTO_SIDE = 1600, PHOTO_BYTES = 1000000;
export async function shrinkPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement('canvas');
    for (let side = PHOTO_SIDE; side >= 400; side = Math.round(side * 0.8)) {
      const k = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
      canvas.width = Math.max(1, Math.round(img.naturalWidth * k));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * k));
      const g = canvas.getContext('2d');
      g.fillStyle = '#fff';   // 투명한 그림은 흰 바탕
      g.fillRect(0, 0, canvas.width, canvas.height);
      g.drawImage(img, 0, 0, canvas.width, canvas.height);
      for (const q of [0.86, 0.75, 0.62]) {
        const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', q));
        if (blob && blob.size <= PHOTO_BYTES) return blob;
      }
    }
    throw new Error('too big');
  } finally { URL.revokeObjectURL(url); }
}
export const BAD_PHOTO = '이 사진은 읽지 못했어요. 다른 사진(JPG · PNG)을 골라 주세요.';
const imageFile = (list) => [...(list || [])].find((f) => f && /^image\//.test(f.type));
const CAMERA = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3.500L9 5.500h6L16.500 8H20v11H4z"/><circle cx="12" cy="13.500" r="3.500"/></svg>';

// ── 붙여넣기: 엑셀 · 구글 시트의 탭 구분 글 (여러 줄 칸은 따옴표) ──
export function parseTsv(text) {
  const s = String(text).replace(/\r\n?/g, '\n');
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (s[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === '\t') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  row.push(cell); rows.push(row);
  return rows.filter((r) => r.some((v) => v.trim()));
}
// '3/9', '3.9', '3월 9일', '2027-03-09(화)' → YYYY-MM-DD, 아니면 ''. 연도가 없으면 이번 학년도
export function looseDate(text) {
  const m = /^(?:(\d{4})\s*(?:[-./]|년)\s*)?(\d{1,2})\s*(?:[-./]|월)\s*(\d{1,2})\s*일?\.?(?:\s*\(?[월화수목금토일](?:요일)?\)?)?$/.exec(String(text).trim());
  if (!m) return '';
  const mo = +m[2], d = +m[3], sy = schoolYear(today()), y = m[1] ? +m[1] : mo >= 3 ? sy : sy + 1;
  if (mo < 1 || mo > 12 || d < 1 || d > new Date(Date.UTC(y, mo, 0)).getUTCDate()) return '';
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/*
 * opts: root, saveBtn, variant(css 이름), cols, photo('keep' | 'plain'), toast,
 *   blank(group) → 새 줄 값, isEmpty(data), validate(data, row) → 안내 글,
 *   layout(rows) → [{ key, head(html), canAdd, rows }], save(payload) → {conflicts}, reload() → load() 를 다시 부름,
 *   payload(row) → 저장할 값, onAction(action, group), dateFirst(글 칸에 '날짜 · 글'을 붙여 넣기)
 * col: { key, label, type: line|area|date|select|check|url, ph, max, options, skip(붙여넣을 값이 안 맞으면 건너뜀) }
 */
export function createSheet(opts) {
  const { root, saveBtn, toast } = opts;
  let rows = [], groups = [], seq = 0, selected = '', saving = false, busy = 0, gen = 0, pickKey = '';
  const phone = () => matchMedia('(max-width: 799px)').matches;
  const picker = document.createElement('input');
  picker.type = 'file'; picker.accept = 'image/*'; picker.hidden = true; picker.className = 'sh-file';
  root.after(picker);
  root.classList.add('sheet', 'sheet-' + opts.variant);

  const make = (data, extra = {}) => ({ key: 'r' + (++seq), id: '', ver: '', data, orig: JSON.stringify(data), image: '', photo: undefined, photoUrl: '', del: false, editable: true, note: '', ...extra });
  const hasPhoto = (r) => !!r.photo || (r.photo !== null && !!r.image);
  const isBlank = (r) => !r.id && !hasPhoto(r) && opts.isEmpty(r.data);
  const isDirty = (r) => (r.id ? r.del || r.photo !== undefined || JSON.stringify(r.data) !== r.orig : !isBlank(r));
  const count = () => rows.filter(isDirty).length;
  const byKey = (key) => rows.find((r) => r.key === key);
  const groupOf = (key) => groups.find((g) => g.rows.some((r) => r.key === key));
  const firstCol = () => opts.cols.find((c) => c.type === 'line' || c.type === 'area' || c.type === 'date');
  const textCol = () => opts.cols.find((c) => c.main) || firstCol();

  function updateCount() {
    const n = count();
    saveBtn.textContent = saving ? '저장하는 중...' : n ? `${opts.saveLabel || '저장'} · 바뀐 줄 ${n}개` : opts.saveLabel || '저장';
    saveBtn.disabled = saving || !n;
  }
  function addRow(group, data) {
    const r = make(data || opts.blank(group.key), { group: group.key });
    r.orig = '';
    rows.push(r); group.rows.push(r);
    return r;
  }
  function regroup() {
    groups = opts.layout(rows.slice());   // 묶음의 줄 목록은 rows 와 다른 배열이어야 새 줄이 두 번 안 들어감
    for (const g of groups) {
      if (!g.canAdd) continue;
      const last = g.rows[g.rows.length - 1];
      if (!last || !isBlank(last)) addRow(g);
    }
    const shown = new Set(groups.filter((g) => g.canAdd).flatMap((g) => g.rows.map((r) => r.key)));
    rows = rows.filter((r) => !isBlank(r) || shown.has(r.key));
    for (const g of groups) g.rows = g.rows.filter((r) => rows.includes(r));
  }

  function control(c, r) {
    const v = r.data[c.key], ro = r.editable && !r.del ? '' : c.type === 'select' || c.type === 'check' ? ' disabled' : ' readonly';
    const at = `data-col="${c.key}" aria-label="${esc(c.label)}"${ro}`;
    if (c.type === 'select') {
      const list = typeof c.options === 'function' ? c.options(r) : c.options;
      return `<select ${at}>${list.map(([val, l]) => `<option value="${esc(val)}"${String(val) === String(v) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
    }
    if (c.type === 'check') return `<input type="checkbox" ${at}${v ? ' checked' : ''}>`;
    if (c.type === 'date') return `<input type="date" ${at} value="${esc(v || '')}">`;
    const ph = r.editable && isBlank(r) && c.blankPh ? c.blankPh : r.editable && isBlank(r) && c === textCol() ? (phone() ? '쓰고 Enter' : '여기에 이어서 쓰기') : (r.editable && c.ph && !isBlank(r) ? c.ph : '');
    return `<textarea rows="1" ${at}${c.max ? ` maxlength="${c.max}"` : ''} placeholder="${esc(ph)}"${c.type === 'url' ? ' inputmode="url" spellcheck="false" autocapitalize="none"' : ''}>${esc(v || '')}</textarea>`;
  }
  function photoCell(r) {
    if (!opts.photo) return '';
    const src = r.photo ? r.photoUrl : r.photo === null ? '' : noticeImage(r.image);
    const can = r.editable && !r.del;
    if (!src) return `<div class="sh-photo">${can ? `<button type="button" class="sh-cam" tabindex="-1" data-pic aria-label="사진 넣기">${CAMERA}<span>사진</span></button>` : ''}</div>`;
    return `<div class="sh-photo has"><button type="button" class="sh-thumb" tabindex="-1" data-pic aria-label="사진 바꾸기"${can ? '' : ' disabled'}><img src="${esc(src)}" alt="넣은 사진"></button>${can
      ? `${opts.photo === 'keep' ? `<select data-col="keep" tabindex="-1" aria-label="사진 보관 기간" title="사진 보관 기간">${keepOptions(r.data.keep)}</select>` : ''}<button type="button" class="sh-nopic" tabindex="-1" data-nopic aria-label="사진 빼기">빼기</button>` : ''}</div>`;
  }
  function rowHtml(r, i) {
    const cls = ['sh-row', isDirty(r) ? 'dirty' : '', r.del ? 'del' : '', r.editable ? '' : 'ro', r.key === selected ? 'sel' : '', isBlank(r) ? 'blank' : '',
      r.data.detail || r.data.text ? 'filled' : '', hasPhoto(r) ? 'pic' : ''].filter(Boolean).join(' ');
    return `<div class="${cls}" data-key="${r.key}"><span class="sh-no">${i + 1}</span>
      ${opts.cols.map((c) => `<label class="sh-c sh-c-${c.key}${r.data[c.key] ? ' has' : ''}"><span class="sh-lb">${esc(c.label)}</span>${control(c, r)}</label>`).join('')}
      ${photoCell(r)}
      ${r.editable && !isBlank(r) ? `<button type="button" class="sh-x" tabindex="-1" data-x aria-label="${r.del ? '지우기 취소' : '이 줄 지우기'}">${r.del ? '되돌리기' : '×'}</button>` : '<span class="sh-x"></span>'}
      ${r.note ? `<p class="sh-note">${esc(r.note)}</p>` : ''}</div>`;
  }
  const grow = (el) => { if (el.tagName === 'TEXTAREA' && el.offsetParent) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 2 + 'px'; } };
  function render(focus) {
    const a = document.activeElement;
    const keep = focus || (a && root.contains(a) && a.dataset.col
      ? { key: a.closest('.sh-row').dataset.key, col: a.dataset.col, at: a.tagName === 'TEXTAREA' ? a.selectionStart : null } : null);
    regroup();
    const head = opts.cols.map((c) => `<span class="sh-c sh-c-${c.key}">${esc(c.head || c.label)}</span>`).join('');
    root.innerHTML = `<div class="sh-head" aria-hidden="true"><span class="sh-hg"></span><div class="sh-row"><span class="sh-no"></span>${head}${opts.photo ? '<span class="sh-photo">사진</span>' : ''}<span class="sh-x"></span></div></div>`
      + groups.map((g) => `<div class="sh-group${g.head ? '' : ' nohead'}" data-group="${esc(g.key)}">${g.head ? `<div class="sh-gh">${g.head}</div>` : ''}<div class="sh-rows">${g.rows.map(rowHtml).join('')}</div></div>`).join('');
    root.querySelectorAll('textarea').forEach(grow);
    updateCount();
    if (keep) focusCell(keep.key, keep.col, keep.at);
  }
  function focusCell(key, col, at) {
    const row = root.querySelector(`.sh-row[data-key="${key}"]`);
    if (!row) return;
    select(key);
    const el = row.querySelector(`[data-col="${col}"]`) || row.querySelector('[data-col]');
    if (!el) return;
    el.focus();
    grow(el);
    if (el.tagName === 'TEXTAREA') { const p = at ?? el.value.length; el.setSelectionRange(p, p); }
  }
  function select(key) {
    selected = key;
    root.querySelectorAll('.sh-row.sel').forEach((e) => e.classList.remove('sel'));
    const row = root.querySelector(`.sh-row[data-key="${key}"]`);
    if (row) { row.classList.add('sel'); row.querySelectorAll('textarea').forEach(grow); }
  }
  function mark(r) {
    const row = root.querySelector(`.sh-row[data-key="${r.key}"]`);
    if (!row) return;
    row.classList.toggle('dirty', isDirty(r));
    row.classList.toggle('blank', isBlank(r));
    const x = row.querySelector('.sh-x');
    if (r.editable && !isBlank(r) && x.tagName === 'SPAN') x.outerHTML = '<button type="button" class="sh-x" tabindex="-1" data-x aria-label="이 줄 지우기">×</button>';
    updateCount();
  }

  async function attach(r, file) {
    if (!r || !r.editable || r.del || !opts.photo || !file) return;
    const g = gen;
    busy++;
    try {
      const blob = await shrinkPhoto(file);
      if (g !== gen || !rows.includes(r)) return;
      if (r.photoUrl) URL.revokeObjectURL(r.photoUrl);
      r.photo = blob; r.photoUrl = URL.createObjectURL(blob);
      r.note = '';
      render();
    } catch { if (g === gen) toast(BAD_PHOTO); } finally { busy--; }
  }

  // 붙여 넣은 표를 지금 칸부터 채움. 첫 줄은 지금 줄, 다음 줄은 아래 빈 줄(없으면 새 줄) → 있던 글은 덮지 않음
  function pasteGrid(table, r, colKey) {
    let group = groupOf(r.key);
    const cols = opts.cols, start = Math.max(0, cols.findIndex((c) => c.key === colKey));
    // 왼쪽이 날짜, 오른쪽이 글인 시트를 그대로 붙인 경우
    const dated = opts.dateFirst && start === 0 && table.some((line) => line.length > 1 && looseDate(line[0]))
      && table.every((line) => line.length > 1 && (!line[0].trim() || looseDate(line[0])));
    let cur = r, date = '', n = 0;
    for (const line of table) {
      let cells = line;
      if (dated) {
        if (line[0].trim()) date = looseDate(line[0]);
        cells = line.slice(1);
      }
      const data = {};
      let i = start;
      for (const raw of cells) {
        let value;
        for (; i < cols.length; i++) {
          const c = cols[i], v = raw.trim();
          if (!v) { value = undefined; break; }
          if (c.type === 'date') value = looseDate(v);
          else if (c.type === 'select') { const list = typeof c.options === 'function' ? c.options(cur) : c.options; value = list.find(([val, l]) => l === v || String(val) === v)?.[0]; }
          else if (c.type === 'check') value = !/^(x|n|확정|아니오)$/i.test(v);
          else value = c.type === 'area' && c.multi ? v.slice(0, c.max || 9999) : v.replace(/\s*\n\s*/g, ' ').slice(0, c.max || 9999);
          if (value !== '' && value !== undefined) break;
          if (!c.skip) { value = undefined; break; }
          value = undefined;
        }
        if (i >= cols.length) break;
        if (value !== undefined) data[cols[i].key] = value;
        i++;
      }
      if (!Object.keys(data).length) continue;
      let target;
      if (dated && date) {
        group = null;
        target = rows.find((x) => x.group === date && isBlank(x)) || make(opts.blank(date), { group: date, orig: '' });
        if (!rows.includes(target)) rows.push(target);
        Object.assign(target.data, data);
        // 빈 줄은 늘 아래에 두므로, 채운 줄을 맨 뒤로 보내 순서를 지킴
        rows.splice(rows.indexOf(target), 1); rows.push(target);
        n++;
        continue;
      }
      if (n === 0 && r.editable && !r.del) target = r;
      else {
        const list = group.rows, after = list.slice(list.indexOf(cur) + 1);
        target = after.find(isBlank) || addRow(group);
      }
      Object.assign(target.data, data);
      cur = target;
      n++;
    }
    render({ key: cur.key, col: colKey });
    if (!rows.includes(cur)) updateCount();
    if (n > 1) toast(`${n}줄을 붙여 넣었어요. 확인하고 저장해 주세요.`);
  }

  root.addEventListener('input', (e) => {
    const el = e.target, row = el.closest('.sh-row'), r = row && byKey(row.dataset.key);
    if (!r || !el.dataset.col) return;
    let v = el.type === 'checkbox' ? el.checked : el.value;
    const c = opts.cols.find((x) => x.key === el.dataset.col);
    if (c && c.type !== 'date' && !c.multi && typeof v === 'string' && /\n/.test(v)) { v = v.replace(/\n+/g, ' '); el.value = v; }
    r.data[el.dataset.col] = v;
    r.note = '';
    grow(el);
    el.closest('.sh-c')?.classList.toggle('has', !!v);
    mark(r);
  });
  root.addEventListener('keydown', (e) => {
    const el = e.target;
    if (!el.dataset.col || (e.key !== 'Enter' && e.key !== 'Tab')) return;
    // 한글 조합 중의 Enter 는 글자를 끝내는 것. 두 번 처리하지 않음
    if (e.isComposing || e.keyCode === 229) return;
    const r = byKey(el.closest('.sh-row').dataset.key), g = r && groupOf(r.key);
    if (!g) return;
    const i = g.rows.indexOf(r);
    if (e.key === 'Enter') {
      const c = opts.cols.find((x) => x.key === el.dataset.col);
      if (e.shiftKey && c?.multi) return;
      e.preventDefault();
      let next = g.rows[i + 1];
      if (!next) {
        if (!g.canAdd || isBlank(r)) return;
        next = addRow(g);
      }
      render({ key: next.key, col: firstCol().key });
      return;
    }
    // 마지막 줄의 마지막 칸에서 Tab → 새 줄
    const cells = [...el.closest('.sh-row').querySelectorAll('.sh-c [data-col]')].filter((x) => x.offsetParent);
    if (!e.shiftKey && el === cells[cells.length - 1] && i === g.rows.length - 1 && g.canAdd && !isBlank(r)) {
      e.preventDefault();
      render({ key: addRow(g).key, col: firstCol().key });
    }
  });
  root.addEventListener('focusin', (e) => {
    const row = e.target.closest('.sh-row[data-key]');
    if (row && row.dataset.key !== selected) select(row.dataset.key);
  });
  root.addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]');
    if (act) return opts.onAction?.(act.dataset.act, act.closest('.sh-group')?.dataset.group || '', act);
    const row = e.target.closest('.sh-row[data-key]'), r = row && byKey(row.dataset.key);
    if (!r) return;
    if (e.target.closest('[data-x]')) {
      if (r.id) { r.del = !r.del; r.note = ''; } else rows.splice(rows.indexOf(r), 1);
      return render();
    }
    if (e.target.closest('[data-pic]')) { pickKey = r.key; select(r.key); picker.value = ''; return picker.click(); }
    if (e.target.closest('[data-nopic]')) {
      r.photo = r.image ? null : undefined;
      return render();
    }
    if (r.key !== selected) select(r.key);
  });
  picker.addEventListener('change', () => attach(byKey(pickKey), picker.files[0]));
  document.addEventListener('paste', (e) => {
    if (!root.offsetParent) return;
    const inside = root.contains(e.target);
    if (!inside && e.target !== document.body) return;
    const row = (inside && e.target.closest?.('.sh-row[data-key]')) || root.querySelector(`.sh-row[data-key="${selected}"]`);
    const r = row && byKey(row.dataset.key);
    if (!r || !e.clipboardData) return;
    const text = e.clipboardData.getData('text/plain'), col = e.target.dataset?.col;
    if (text.trim()) {   // 그림과 글자가 함께 있으면 글자 먼저
      if (col && col !== 'keep' && /[\t\n]/.test(text.replace(/[\r\n]+$/, '')) && r.editable && !r.del) {
        e.preventDefault();
        pasteGrid(parseTsv(text), r, col);
      }
      return;
    }
    const file = imageFile(e.clipboardData.files);
    if (file && opts.photo) { e.preventDefault(); attach(r, file); }
  });
  const withFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  root.addEventListener('dragover', (e) => { if (withFiles(e)) e.preventDefault(); });
  root.addEventListener('drop', (e) => {
    if (!withFiles(e)) return;
    e.preventDefault();
    const row = e.target.closest('.sh-row[data-key]');
    if (!row) return toast('사진은 넣을 줄 위에 놓아 주세요.');
    attach(byKey(row.dataset.key), imageFile(e.dataTransfer.files));
  });

  // items: [{ id, ver, data, image, editable, group }]. carry: 저장하지 못해 남길 내 줄
  function load(items, carry = []) {
    gen++;
    rows = items.map((x) => make(x.data, { id: x.id, ver: x.ver || '', image: x.image || '', editable: x.editable !== false, group: x.group || '' }));
    for (const m of carry) {
      const fresh = m.id && rows.find((r) => r.id === m.id);
      if (fresh) {
        const now = opts.describe ? opts.describe(fresh.data) : '';
        Object.assign(fresh, { data: m.data, photo: m.photo, photoUrl: m.photoUrl, del: m.del,
          note: `다른 선생님이 먼저 고친 줄이라 저장하지 않았어요. 지금 저장된 글: ${now || '(바뀜)'} · 한 번 더 저장하면 내 것으로 바꿉니다.` });
      } else if (!m.del) {
        rows.push({ ...m, id: '', ver: '', image: '', orig: '', note: '그사이 지워진 줄이에요. 저장하면 새로 넣습니다.' });
      }
    }
    render();
  }
  async function save() {
    if (saving) return;
    if (busy) return toast('사진을 준비하는 중이에요. 잠깐 뒤에 눌러 주세요.');
    const dirty = rows.filter(isDirty);
    if (!dirty.length) return;
    let bad = null;
    for (const r of dirty) {
      r.note = r.del ? '' : opts.validate(r.data, r) || '';
      bad ||= r.note ? r : null;
    }
    if (bad) { render({ key: bad.key, col: textCol().key }); return toast(bad.note); }
    const g = gen;
    saving = true; root.inert = true; updateCount();
    try {
      const res = await opts.save(dirty.map((r) => ({ key: r.key, id: r.id, ver: r.ver, del: r.del, ...(r.del ? {} : opts.payload(r)),
        ...(!r.del && r.photo !== undefined ? { photo: r.photo } : {}) })));
      if (g !== gen) return;
      const lost = new Set((res?.conflicts || []).map((c) => c.key));
      const carry = dirty.filter((r) => lost.has(r.key));
      const n = dirty.length - carry.length;
      toast(carry.length ? `${n}줄 저장, ${carry.length}줄은 다른 선생님이 먼저 고쳐 남겨 두었어요.` : `${n}줄을 저장했어요.${opts.savedNote || ''}`);
      const others = rows.filter((r) => !dirty.includes(r));
      rows = others.concat(carry); render();
      await opts.reload(carry);
    } catch (x) {
      if (g === gen) toast(x.message);
    } finally {
      saving = false; root.inert = false; updateCount();
    }
  }
  saveBtn.addEventListener('click', save);

  return {
    load, render, save, attach,
    dirty: count,
    rows: () => rows,
    add(group, data, photo) {
      const g = groups.find((x) => x.key === group);
      if (!g) return null;
      const last = g.rows[g.rows.length - 1];
      const r = last && isBlank(last) ? last : addRow(g);
      Object.assign(r.data, data);
      rows.splice(rows.indexOf(r), 1); rows.push(r);
      if (photo) { r.photo = photo; r.photoUrl = URL.createObjectURL(photo); }
      render();
      return r;
    },
    focusId(id) {
      const r = rows.find((x) => x.id === id);
      if (!r) return false;
      render({ key: r.key, col: textCol().key });
      root.querySelector(`.sh-row[data-key="${r.key}"]`)?.scrollIntoView({ block: 'center' });
      return true;
    },
    clear() { gen++; rows = []; groups = []; selected = ''; root.innerHTML = ''; root.inert = false; updateCount(); },
  };
}

// 저장 안 한 줄이 있으면 창을 닫기 전에 알림
const sheets = new Set();
export function watchSheet(sheet) { sheets.add(sheet); return sheet; }
export const unsaved = () => [...sheets].reduce((n, s) => n + s.dirty(), 0);
window.addEventListener('beforeunload', (e) => { if (unsaved()) { e.preventDefault(); e.returnValue = ''; } });

// 글 하나에 사진 1장 (신청 모집 · 설문지 만들기 칸)
export function photoField(box, toast) {
  box.innerHTML = `<span>사진 (선택 · 1장)</span><input type="file" accept="image/*" aria-label="사진 고르기">
    <div class="pf-box hidden"><img class="nt-thumb" alt="고른 사진"><label>보관 <select aria-label="사진 보관 기간">${keepOptions('1w')}</select></label><button type="button">사진 빼기</button></div>
    <p class="muted small">이름 · 얼굴 · 성적이 보이는 사진은 올리지 마세요(주소를 아는 사람은 볼 수 있어요). 사진은 마감 뒤 1주일이 지나면 지워집니다(사진마다 늘릴 수 있음).</p>`;
  const [input, img, keep, del] = ['input', 'img', 'select', 'button'].map((q) => box.querySelector(q));
  let photo, image = '', was = '1w', url = '', n = 0, busy = false;
  const draw = () => {
    const src = photo ? url : photo === null ? '' : noticeImage(image);
    if (src) img.src = src; else img.removeAttribute('src');
    box.querySelector('.pf-box').classList.toggle('hidden', !src);
  };
  const set = (path = '', k = '1w') => {
    n++; photo = undefined; image = path; was = keep.value = k; busy = false; input.value = '';
    if (url) URL.revokeObjectURL(url);
    url = ''; draw();
  };
  input.addEventListener('change', async () => {
    const file = input.files[0], seq = ++n;
    if (!file) return;
    busy = true;
    try {
      const blob = await shrinkPhoto(file);
      if (seq !== n) return;
      if (url) URL.revokeObjectURL(url);
      photo = blob; url = URL.createObjectURL(blob); draw();
    } catch { if (seq === n) toast(BAD_PHOTO); }
    if (seq === n) busy = false;
  });
  del.addEventListener('click', () => { n++; busy = false; photo = image ? null : undefined; input.value = ''; draw(); });
  img.addEventListener('error', () => box.querySelector('.pf-box').classList.add('hidden'));
  return {
    set,
    busy: () => busy,
    // 바뀐 게 없으면 null
    change: () => (photo !== undefined || (image && keep.value !== was) ? { photo, keep: keep.value } : null),
  };
}

// 표 밖에 놓은 파일을 브라우저가 열어 버리지 않게
for (const type of ['dragover', 'drop']) {
  document.addEventListener(type, (e) => { if ([...(e.dataTransfer?.types || [])].includes('Files') && !e.target.matches?.('input[type=file]')) e.preventDefault(); });
}
