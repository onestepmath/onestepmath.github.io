// 엑셀(.xlsx)을 브라우저에서 읽고 빈 양식을 만듭니다. 원본 학년부앱 Teacher.html 과 같은 코드.
// 학번 칸만 읽고 이름 칸은 읽지도 보내지도 않습니다.
const XLSX_PART_MAX = 8 * 1024 * 1024;   // 압축을 푼 조각 하나
const XLSX_BYTES_MAX = 5 * 1024 * 1024;
const TT_DAYS = ['월', '화', '수', '목', '금'];

function xlsxError(message) {
  var err = new Error(message);
  err.friendly = true;
  return err;
}

function inflatePart(bytes) {
  var reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  var chunks = [];
  var total = 0;
  function pump() {
    return reader.read().then(function (r) {
      if (r.done) return new Blob(chunks).text();
      total += r.value.length;
      if (total > XLSX_PART_MAX) {
        reader.cancel();
        throw xlsxError('파일 안의 내용이 너무 큽니다. 새 양식에 옮겨 적어 주세요.');
      }
      chunks.push(r.value);
      return pump();
    });
  }
  return pump();
}

// zip 목록을 읽어, 이름을 주면 그 파일의 글을 돌려주는 함수를 만듭니다.
function openZip(buffer) {
  var bytes = new Uint8Array(buffer);
  var view = new DataView(buffer);
  var end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw xlsxError('엑셀 파일(.xlsx)을 읽지 못했습니다. 엑셀에서 다시 저장해 올려 주세요.');
  var count = view.getUint16(end + 10, true);
  var at = view.getUint32(end + 16, true);
  var entries = {};
  var dec = new TextDecoder();
  for (var i = 0; i < count; i++) {
    var nameLen = view.getUint16(at + 28, true);
    entries[dec.decode(bytes.subarray(at + 46, at + 46 + nameLen))] = {
      method: view.getUint16(at + 10, true),
      size: view.getUint32(at + 20, true),
      local: view.getUint32(at + 42, true)
    };
    at += 46 + nameLen + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return function (name) {
    var e = entries[name];
    if (!e) return Promise.resolve('');
    var start = e.local + 30 + view.getUint16(e.local + 26, true) + view.getUint16(e.local + 28, true);
    var data = bytes.subarray(start, start + e.size);
    if (e.method === 0) return Promise.resolve(dec.decode(data));
    if (e.method === 8) return inflatePart(data);
    return Promise.reject(xlsxError('읽을 수 없는 방식으로 압축된 파일입니다. 엑셀에서 다시 저장해 주세요.'));
  };
}

function xmlTags(node, name) {
  return Array.prototype.slice.call(node.getElementsByTagNameNS('*', name));
}
function xmlDoc(text) { return new DOMParser().parseFromString(text, 'application/xml'); }
// 여러 조각으로 나뉜 글을 잇습니다. 읽는 법(윗주) 글은 뺍니다.
function richText(node) {
  return xmlTags(node, 't').filter(function (t) { return t.parentNode.localName !== 'rPh'; })
    .map(function (t) { return t.textContent; }).join('')
    .replace(/_x([0-9A-Fa-f]{4})_/g, function (m, h) { return String.fromCharCode(parseInt(h, 16)); });
}

// 모양 번호마다 '' (날짜 아님), 'ymd' (연도가 보이는 날짜), 'md' (월 · 일만 보이는 날짜)
function dateStyles(text) {
  if (!text) return [];
  var doc = xmlDoc(text);
  var codes = {};
  xmlTags(doc, 'numFmt').forEach(function (f) { codes[f.getAttribute('numFmtId')] = f.getAttribute('formatCode') || ''; });
  var box = xmlTags(doc, 'cellXfs')[0];
  if (!box) return [];
  return xmlTags(box, 'xf').map(function (xf) {
    var id = Number(xf.getAttribute('numFmtId') || 0);
    if (codes[id] !== undefined) {
      var code = codes[id].replace(/"[^"]*"|\[[^\]]*\]|\\.|_.|\*./g, '').toLowerCase();
      if (code.indexOf('d') < 0) return '';
      return code.indexOf('y') >= 0 ? 'ymd' : 'md';
    }
    if ([16, 28, 29, 51, 54, 58].indexOf(id) >= 0) return 'md';
    return [14, 15, 22, 27, 30, 31, 34, 35, 36, 50, 52, 53, 55, 56, 57].indexOf(id) >= 0 ? 'ymd' : '';
  });
}

// 엑셀 날짜 번호를 글자로. 월 · 일만 보이던 칸은 연도를 버리고 고른 기준 연도를 따릅니다.
function serialDate(n, kind, from1904) {
  var days = Math.floor(n) + (from1904 ? 1462 : 0);
  var d = new Date(Date.UTC(1899, 11, 30) + days * 86400000);
  if (kind === 'md') return (d.getUTCMonth() + 1) + '/' + d.getUTCDate();
  return d.getUTCFullYear() + '-' + (d.getUTCMonth() + 1) + '-' + d.getUTCDate();
}

// 한 시트를 [{ n, cells: [{ value(글자 또는 숫자), style }] }] 로
function sheetCells(doc, shared) {
  var lastRow = 0;
  return xmlTags(doc, 'row').map(function (row) {
    var n = Number(row.getAttribute('r')) || lastRow + 1;
    lastRow = n;
    var cells = [];
    var next = 0;
    xmlTags(row, 'c').forEach(function (c) {
      var letters = /^[A-Z]+/.exec(c.getAttribute('r') || '');
      var col = next;
      if (letters) {
        col = columnIndex(letters[0]);
      }
      next = col + 1;
      if (col > 200) return;
      var type = c.getAttribute('t') || 'n';
      var v = xmlTags(c, 'v')[0];
      var value = '';
      if (type === 'inlineStr') value = richText(c);
      else if (v && type === 's') value = shared[Number(v.textContent)] || '';
      else if (v && type === 'n') value = Number(v.textContent);
      else if (v) value = v.textContent;
      cells[col] = { value: value, style: Number(c.getAttribute('s') || 0), si: v && type === 's' ? Number(v.textContent) : undefined };
    });
    return { n: n, cells: cells };
  });
}

function columnIndex(letters) {
  var col = 0;
  for (var i = 0; i < letters.length; i++) col = col * 26 + letters.charCodeAt(i) - 64;
  return col - 1;
}

// 글자색이 파란 칸인지 알려 주는 함수. 칸 전체 색과 글자 일부 색을 봅니다. (테마 색은 못 읽습니다)
function blueCells(stylesText, sharedText) {
  function isBlueColor(box) {
    var color = box ? xmlTags(box, 'color')[0] : null;
    if (!color) return false;
    if (['4', '12', '30', '39', '48'].indexOf(color.getAttribute('indexed')) >= 0) return true;
    var m = /^(?:[0-9A-F]{2})?([0-9A-F]{2})([0-9A-F]{2})([0-9A-F]{2})$/i.exec(color.getAttribute('rgb') || '');
    if (!m) return false;
    var r = parseInt(m[1], 16), g = parseInt(m[2], 16), b = parseInt(m[3], 16);
    return b >= 130 && b - r >= 70 && b - g >= 50;
  }
  var byStyle = [];
  if (stylesText) {
    var doc = xmlDoc(stylesText);
    var box = xmlTags(doc, 'fonts')[0];
    var fonts = box ? xmlTags(box, 'font').map(isBlueColor) : [];
    var xfs = xmlTags(doc, 'cellXfs')[0];
    byStyle = xfs ? xmlTags(xfs, 'xf').map(function (xf) { return !!fonts[Number(xf.getAttribute('fontId') || 0)]; }) : [];
  }
  var byText = sharedText ? xmlTags(xmlDoc(sharedText), 'si').map(function (si) { return xmlTags(si, 'rPr').some(isBlueColor); }) : [];
  return function (cell) { return !!(byText[cell.si] || byStyle[cell.style]); };
}

// 올리기 전에 알 수 있는 문제. 없으면 ''
function xlsxFileProblem(file, max) {
  if (/\.xls$/i.test(file.name)) return '옛 엑셀(.xls) 파일입니다. 엑셀에서 "Excel 통합 문서(.xlsx)"로 저장해 올려 주세요.';
  max = max || XLSX_BYTES_MAX;
  if (file.size > max) return '파일이 너무 큽니다(' + max / 1048576 + 'MB까지). 새 양식에 옮겨 적어 주세요.';
  if (typeof DecompressionStream === 'undefined') return '이 브라우저는 엑셀 파일을 읽지 못합니다. 크롬이나 사파리를 최신으로 해 주세요.';
  return '';
}

// 제목 줄이 있는 시트를 읽어 [{ name, rows }]로. all이면 그런 시트를 모두, 아니면 첫 번째만
function readXlsxSheets(buffer, pick, missing, all) {
  var head = new Uint8Array(buffer, 0, Math.min(4, buffer.byteLength));
  if (head[0] === 0xD0 && head[1] === 0xCF) {
    throw xlsxError('옛 엑셀(.xls) 파일이거나 암호가 걸린 파일입니다. 엑셀에서 "다른 이름으로 저장" → "Excel 통합 문서(.xlsx)"로 저장해 올려 주세요.');
  }
  var notXlsx = '엑셀 파일(.xlsx)이 아닙니다. 받은 양식에 적어 올려 주세요.';
  if (head[0] !== 0x50 || head[1] !== 0x4B) throw xlsxError(notXlsx);
  var read = openZip(buffer);
  return Promise.all([read('xl/workbook.xml'), read('xl/_rels/workbook.xml.rels'), read('xl/sharedStrings.xml'), read('xl/styles.xml')]).then(function (parts) {
    if (!parts[0]) throw xlsxError(notXlsx);
    var book = xmlDoc(parts[0]);
    var pr = xmlTags(book, 'workbookPr')[0];
    var from1904 = !!pr && /^(1|true)$/.test(pr.getAttribute('date1904') || '');
    var targets = {};
    xmlTags(xmlDoc(parts[1]), 'Relationship').forEach(function (r) {
      var t = r.getAttribute('Target') || '';
      targets[r.getAttribute('Id')] = t.charAt(0) === '/' ? t.slice(1) : 'xl/' + t;
    });
    var shared = parts[2] ? xmlTags(xmlDoc(parts[2]), 'si').map(richText) : [];
    var styles = dateStyles(parts[3]);
    var sheets = xmlTags(book, 'sheet').filter(function (s) { return !s.getAttribute('state') || s.getAttribute('state') === 'visible'; });
    var found = [];
    var isBlue = all ? blueCells(parts[3], parts[2]) : null;
    function tryAt(i) {
      if (i >= sheets.length) {
        if (!found.length) throw xlsxError(missing);
        return found;
      }
      var id = sheets[i].getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
      return read(targets[id]).then(function (text) {
        var doc = text ? xmlDoc(text) : null;
        var rows = text ? pick(sheetCells(doc, shared), styles, from1904, { doc: doc, isBlue: isBlue }) : null;
        if (rows) found.push({ name: sheets[i].getAttribute('name') || '', rows: rows });
        return rows && !all ? found : tryAt(i + 1);
      });
    }
    return tryAt(0);
  });
}

// 학교 시간표와 같은 모양: 학생마다 표 하나, '교시' 칸 바로 위에 반 · 번호
function timetableTemplate(bans, count) {
  return buildXlsx(bans.map(function (b) {
    var rows = [
      [['학생 개인 시간표 올리기 양식', 1]],
      [['한 칸에 두 줄로 적습니다 (Alt+Enter). 첫 줄은 과목, 둘째 줄은 교사(교실). 학생 이름은 적지 않습니다.', 2]],
      []
    ];
    for (var n = 1; n <= count; n++) {
      rows.push([[b + '반 ' + n + '번', 7]]);
      rows.push(['교시'].concat(TT_DAYS).map(function (h) { return [h, 3]; }));
      for (var p = 1; p <= 7; p++) rows.push([[p, 6]].concat(TT_DAYS.map(function () { return ['', 5]; })));
      rows.push([]);
    }
    return { name: b + '반', widths: [11, 21, 21, 21, 21, 21], head: 2, rows: rows };
  }));
}

// 학번 칸의 글에서 반 · 번호를 찾습니다. { b, n, sure } (모르면 0)
// 30815 → 8반 15번. 자릿수가 다르면 뒤 네 자리로 어림하고 sure는 false (화면에서 확인)
function findStudentNo(text) {
  var s = String(text).replace(/\s+/g, ' ').trim();
  var m = /(?:^|\D)[1-3](\d{2})(\d{2})(?!\d)/.exec(s) || /(\d{1,2})\s*반\s*(\d{1,2})\s*번/.exec(s) ||
    /(?:^|[^\d-])[1-3]\s*-\s*(\d{1,2})\s*-\s*(\d{1,2})(?![\d-])/.exec(s);
  var sure = !!m;
  if (!m) m = /^[1-3](\d)(\d{2})$/.exec(s) || /^\d{2,}(\d{2})(\d{2})$/.exec(s);
  var b = m ? Number(m[1]) : 0;
  var n = m ? Number(m[2]) : 0;
  if (b >= 1 && b <= 30 && n >= 1 && n <= 60) return { b: b, n: n, sure: sure };
  var bm = /(\d{1,2})\s*반/.exec(s);
  var nm = /^0?(\d{1,2})\s*번?$/.exec(s);
  return { b: bm ? Number(bm[1]) : 0, n: nm && nm[1] >= 1 && nm[1] <= 60 ? Number(nm[1]) : 0, sure: true };
}

// 한 시트에서 '교시 | 월 화 수 목 금' 머리를 모두 찾아 표로 읽습니다. 하나도 없으면 null
function pickTimetable(rows, styles, from1904, ctx) {
  var byRow = {};
  var lastRow = 0;
  rows.forEach(function (r) { byRow[r.n] = r.cells; lastRow = Math.max(lastRow, r.n); });
  // 합친 칸은 왼쪽 위 칸의 값으로 읽습니다.
  var merged = {};
  xmlTags(ctx.doc, 'mergeCell').forEach(function (m) {
    var r = /^([A-Z]+)(\d+):([A-Z]+)(\d+)$/.exec(m.getAttribute('ref') || '');
    if (!r) return;
    var c1 = columnIndex(r[1]), c2 = columnIndex(r[3]), r1 = Number(r[2]), r2 = Number(r[4]);
    if ((c2 - c1 + 1) * (r2 - r1 + 1) > 60) return;
    for (var y = r1; y <= r2; y++) for (var x = c1; x <= c2; x++) merged[y + ',' + x] = [r1, c1];
  });
  function cellAt(r, c) { return (byRow[r] || [])[c] || null; }
  function textAt(r, c) {
    var cell = cellAt(r, c);
    return cell ? String(cell.value).trim() : '';
  }
  function label(r, c) { return textAt(r, c).replace(/\s+/g, ''); }

  var heads = [];
  rows.forEach(function (r) {
    for (var c = 0; c < r.cells.length; c++) {
      if (!/^(교시|교시[\/\\]요일|요일[\/\\]교시)$/.test(label(r.n, c))) continue;
      var days = [];
      for (var k = c + 1; k < r.cells.length && days.length < 5; k++) {
        var text = label(r.n, k);
        if (/교시/.test(text)) break;
        if (text.replace('요일', '') === TT_DAYS[days.length]) days.push(k);
      }
      if (days.length === 5) heads.push({ row: r.n, col: c, days: days, right: days[4] });
    }
  });
  if (!heads.length) return null;

  var out = [];
  heads.forEach(function (h) {
    // 아래쪽 다음 표의 학번 · 이름 줄(머리 바로 위) 앞까지가 이 표의 자리입니다.
    var stop = lastRow + 1;
    heads.forEach(function (o) { if (o.row > h.row && o.col <= h.right && o.right >= h.col) stop = Math.min(stop, o.row - 1); });
    var at = {};
    for (var r = h.row + 1; r < stop; r++) {
      var m = /^(\d{1,2})(교시)?$/.exec(label(r, h.col));
      if (m && !at[m[1]]) at[m[1]] = r;
      if (at[8]) break;
    }
    // 한 교시가 몇 줄인지: 1교시와 2교시 사이
    var span = at[1] && at[2] ? Math.min(Math.max(at[2] - at[1], 1), 4) : 1;
    var table = { row: h.row, note: '', b: 0, n: 0, sure: true, d: [], any: false };
    var end = h.row;
    h.days.forEach(function (c) {
      var list = [];
      for (var p = 1; p <= 7; p++) {
        var lines = [];
        var blue = false;
        var seen = {};
        for (var y = at[p]; at[p] && y < Math.min(at[p] + span, stop); y++) {
          end = Math.max(end, y);
          var from = merged[y + ',' + c] || [y, c];
          if (seen[from]) continue;
          seen[from] = true;
          var cell = cellAt(from[0], from[1]);
          if (!cell || cell.value === '') continue;
          lines.push(typeof cell.value === 'number' ? cell.value + ' (숫자)' : String(cell.value).trim());
          if (ctx.isBlue(cell)) blue = true;
        }
        var text = lines.filter(Boolean).join('\n').slice(0, 190);
        if (text) table.any = true;
        list.push(text && blue ? '[파랑]' + text : text);
      }
      table.d.push(list);
    });

    // 표 아래 안내 글: 8번 줄, 또는 7교시 바로 아래의 '~까지 수업 진행' 같은 줄
    var notes = [];
    var first = at[8] || end + 1;
    for (var q = first; q < stop && q < first + 6; q++) {
      var parts = [];
      for (var c2 = h.col; c2 <= h.right; c2++) {
        var v = textAt(q, c2);
        if (v && !(q === at[8] && c2 === h.col)) parts.push(v);
      }
      if (q === at[8] && parts.length > 1) { out.extra = true; break; }
      if (!parts.length && at[8] && q < at[8] + span) continue;
      if (parts.length !== 1 || !(q === at[8] || /수업|까지|진행|교시|부터/.test(parts[0]))) break;
      notes.push(parts[0]);
    }
    table.note = notes.join('\n').slice(0, 301);

    // 학번: '교시' 칸 바로 위. 비었으면 같은 열에서 두 줄 더 위까지. 옆의 이름 칸은 보지 않습니다.
    for (var u = h.row - 1; u >= 1 && u >= h.row - 3; u--) {
      var spot = merged[u + ',' + h.col] || [u, h.col];
      var id = spot[1] === h.col ? textAt(spot[0], spot[1]) : '';
      if (!id) continue;
      var no = findStudentNo(id);
      table.b = no.b;
      table.n = no.n;
      table.sure = no.sure;
      break;
    }
    if (table.any) out.push(table); else out.empty = (out.empty || 0) + 1;
  });
  return out;
}

function xmlText(v) {
  return String(v)
    .replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\uD800-\uDFFF]/g, ' ')
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|([^\uD800-\uDBFF]|^)[\uDC00-\uDFFF]/g, '$1 ')
    .replace(/_x(?=[0-9A-Fa-f]{4}_)/g, '_x005F_x')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function zipStore(files) {
  var table = [];
  var n, k, c;
  for (n = 0; n < 256; n++) {
    c = n;
    for (k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    table.push(c >>> 0);
  }
  function crc(bytes) {
    var v = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) v = table[(v ^ bytes[i]) & 255] ^ (v >>> 8);
    return (v ^ 0xFFFFFFFF) >>> 0;
  }
  var enc = new TextEncoder();
  var parts = [];
  var central = [];
  var offset = 0;
  var centralSize = 0;
  function head(size, fields) {
    var bytes = new Uint8Array(size);
    var view = new DataView(bytes.buffer);
    fields.forEach(function (f) {
      if (f[1] === 2) view.setUint16(f[0], f[2], true);
      else view.setUint32(f[0], f[2], true);
    });
    return bytes;
  }
  files.forEach(function (f) {
    var name = enc.encode(f[0]);
    var data = enc.encode(f[1]);
    var sum = crc(data);
    var local = head(30, [[0, 4, 0x04034b50], [4, 2, 20], [12, 2, 0x21], [14, 4, sum], [18, 4, data.length], [22, 4, data.length], [26, 2, name.length]]);
    var dir = head(46, [[0, 4, 0x02014b50], [4, 2, 20], [6, 2, 20], [14, 2, 0x21], [16, 4, sum], [20, 4, data.length], [24, 4, data.length], [28, 2, name.length], [42, 4, offset]]);
    parts.push(local, name, data);
    central.push(dir, name);
    offset += 30 + name.length + data.length;
    centralSize += 46 + name.length;
  });
  var end = head(22, [[0, 4, 0x06054b50], [8, 2, files.length], [10, 2, files.length], [12, 4, centralSize], [16, 4, offset]]);
  var all = parts.concat(central, [end]);
  var out = new Uint8Array(offset + centralSize + 22);
  var at = 0;
  all.forEach(function (p) { out.set(p, at); at += p.length; });
  return out;
}

// sheets: [{ name, widths, head(제목 줄 번호), rows: [[[값, 모양], ...]], colStyle(선택: 빈 칸의 모양) }]
// 모양: 1 제목, 2 설명, 3 머리, 4 글, 5 가운데 글, 6 숫자, 7 합계 글, 8 합계 숫자, 9 선 없는 글자 칸
function buildXlsx(sheets) {
  var NS = 'http://schemas.openxmlformats.org/';
  var XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  var MAIN = NS + 'spreadsheetml/2006/main';
  var REL = NS + 'officeDocument/2006/relationships';
  var TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
  function colName(i) { return String.fromCharCode(65 + i); }
  function xf(font, fill, border, align, text) {
    return '<xf numFmtId="' + (text ? 49 : 0) + '" fontId="' + font + '" fillId="' + fill + '" borderId="' + border + '" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"' +
      (text ? ' quotePrefix="1"' : '') + '><alignment vertical="center"' + (align ? ' horizontal="' + align + '"' : '') + (border ? ' wrapText="1"' : '') + '/></xf>';
  }
  function font(size, extra) { return '<font>' + (extra || '') + '<sz val="' + size + '"/><name val="맑은 고딕"/><family val="3"/><charset val="129"/></font>'; }
  function fill(rgb) { return '<fill><patternFill patternType="solid"><fgColor rgb="' + rgb + '"/><bgColor indexed="64"/></patternFill></fill>'; }
  var side = function (s) { return '<' + s + ' style="thin"><color rgb="FF9C8F7D"/></' + s + '>'; };
  var styles = XML + '<styleSheet xmlns="' + MAIN + '">' +
    '<fonts count="5">' + font(11) + font(16, '<b/>') + font(10, '<color rgb="FF6D5F50"/>') + font(11, '<b/><color rgb="FFFFFFFF"/>') + font(11, '<b/>') + '</fonts>' +
    '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' + fill('FF3A2F25') + fill('FFF1E9DC') + '</fills>' +
    '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>' + side('left') + side('right') + side('top') + side('bottom') + '<diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="10">' + xf(0, 0, 0) + xf(1, 0, 0) + xf(2, 0, 0) + xf(3, 2, 1, 'center') + xf(0, 0, 1, '', true) + xf(0, 0, 1, 'center', true) + xf(0, 0, 1, 'center') + xf(4, 3, 1, '', true) + xf(4, 3, 1, 'center') +
    '<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"><alignment vertical="center"/></xf></cellXfs>' +
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

  var files = [];
  var types = XML + '<Types xmlns="' + NS + 'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="' + TYPE + 'sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="' + TYPE + 'styles+xml"/>';
  var list = '';
  var names = '';
  var rels = XML + '<Relationships xmlns="' + NS + 'package/2006/relationships">';
  sheets.forEach(function (s, i) {
    var n = i + 1;
    types += '<Override PartName="/xl/worksheets/sheet' + n + '.xml" ContentType="' + TYPE + 'worksheet+xml"/>';
    list += '<sheet name="' + xmlText(s.name) + '" sheetId="' + n + '" r:id="rId' + n + '"/>';
    names += '<definedName name="_xlnm.Print_Titles" localSheetId="' + i + '">\'' + xmlText(s.name) + '\'!$' + s.head + ':$' + s.head + '</definedName>';
    rels += '<Relationship Id="rId' + n + '" Type="' + REL + '/worksheet" Target="worksheets/sheet' + n + '.xml"/>';
    var data = s.rows.map(function (row, r) {
      var height = r === 0 ? ' ht="26" customHeight="1"' : '';
      return '<row r="' + (r + 1) + '"' + height + '>' + row.map(function (cell, c) {
        var at = ' r="' + colName(c) + (r + 1) + '" s="' + cell[1] + '"';
        if (typeof cell[0] === 'number') return '<c' + at + '><v>' + cell[0] + '</v></c>';
        return '<c' + at + ' t="inlineStr"><is><t xml:space="preserve">' + xmlText(cell[0]) + '</t></is></c>';
      }).join('') + '</row>';
    }).join('');
    var last = colName(s.widths.length - 1);
    files.push(['xl/worksheets/sheet' + n + '.xml', XML + '<worksheet xmlns="' + MAIN + '">' +
      '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>' +
      '<sheetViews><sheetView workbookViewId="0"><pane ySplit="' + s.head + '" topLeftCell="A' + (s.head + 1) + '" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
      '<sheetFormatPr defaultRowHeight="18"/><cols>' + s.widths.map(function (w, c) {
        return '<col min="' + (c + 1) + '" max="' + (c + 1) + '" width="' + w + '" customWidth="1"' + (s.colStyle ? ' style="' + s.colStyle + '"' : '') + '/>';
      }).join('') + '</cols><sheetData>' + data + '</sheetData>' +
      '<mergeCells count="2"><mergeCell ref="A1:' + last + '1"/><mergeCell ref="A2:' + last + '2"/></mergeCells>' +
      '<pageMargins left="0.4" right="0.4" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>' +
      '<pageSetup paperSize="9" orientation="portrait" fitToWidth="1" fitToHeight="0"/></worksheet>']);
  });
  var n = sheets.length + 1;
  return zipStore([
    ['[Content_Types].xml', types + '</Types>'],
    ['_rels/.rels', XML + '<Relationships xmlns="' + NS + 'package/2006/relationships"><Relationship Id="rId1" Type="' + REL + '/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', XML + '<workbook xmlns="' + MAIN + '" xmlns:r="' + REL + '"><bookViews><workbookView/></bookViews><sheets>' + list + '</sheets><definedNames>' + names + '</definedNames></workbook>'],
    ['xl/_rels/workbook.xml.rels', rels + '<Relationship Id="rId' + n + '" Type="' + REL + '/styles" Target="styles.xml"/></Relationships>'],
    ['xl/styles.xml', styles]
  ].concat(files));
}

// ── 입시(수능) 일정 ──
// '시작일'과 '이름'이 있는 줄을 제목 줄로 보고, 그 아래를 읽습니다. 제목 줄이 없으면 null
function admissionPick(rows, styles, from1904) {
  var names = { date: ['시작', '날짜'], end: ['끝', '종료'], title: ['이름', '제목', '일정명'], tent: ['예정'], cat: ['분류'], text: ['내용'], link: ['링크'] };
  var limits = { date: 101, end: 101, title: 301, tent: 101, cat: 101, text: 1201, link: 601 };
  var keys = Object.keys(names);
  var cols = null;
  var out = [];
  var examples = 0;
  for (var i = 0; i < rows.length; i++) {
    var cells = rows[i].cells;
    if (!cols) {
      var found = {};
      keys.forEach(function (key) {
        for (var c = 0; c < cells.length; c++) {
          var label = cells[c] ? String(cells[c].value).replace(/\s+/g, '') : '';
          if (label.length <= 12 && names[key].some(function (name) { return label.indexOf(name) === 0; })) { found[key] = c; break; }
        }
      });
      if (found.date !== undefined && found.title !== undefined) cols = found;
      continue;
    }
    var item = { n: rows[i].n };
    var any = false;
    keys.forEach(function (key) {
      var cell = cols[key] === undefined ? null : cells[cols[key]];
      var value = cell ? cell.value : '';
      if (typeof value === 'number' && (key === 'date' || key === 'end')) {
        var kind = styles[cell.style] || '';
        if (kind || (value >= 40000 && value < 80000)) value = serialDate(value, kind || 'ymd', from1904);
        else if (key === 'end' && value >= 1 && value <= 31 && value === Math.floor(value)) value = String(value);
        else value = value + ' (숫자)';
      }
      item[key] = String(value).trim().slice(0, limits[key]);
      if (item[key]) any = true;
    });
    if (!any) continue;
    // 예시 줄은 몇 개만 남깁니다. 저장하지 않고 건너뜁니다.
    if (/^[(（]\s*예시/.test(item.title)) {
      if (examples >= 5) continue;
      examples++;
    }
    out.push(item);
    if (out.length - examples > 300) throw xlsxError('한 번에 300줄까지 넣을 수 있습니다. 파일을 나눠 주세요.');
  }
  return cols ? out : null;
}

function admissionTemplate() {
  var rows = [
    [['수능 · 대입 일정 올리기 양식', 1]],
    [['한 줄에 일정 하나. 시작일은 2027-09-20 또는 9/20처럼 적습니다. 하루짜리는 끝 날짜를 비웁니다.', 2]],
    [['시작일과 이름은 꼭 적습니다. 예정: 확정 전이면 "예정". 분류: 일정(전국 공통, 비워도 됨), 대학별(대학 발표 · 고사일, 한 전형만이면 이름 끝에 [학생부종합]), 신청, 설명회, 자료, 기타. (예시) 줄은 저장되지 않습니다.', 2]],
    ['시작일', '끝 날짜', '이름', '예정', '분류', '내용', '링크'].map(function (h) { return [h, 3]; }),
    [['2027-06-03', 5], ['', 5], ['(예시) 6월 모의평가', 4], ['예정', 5], ['일정', 5], ['평가원 시행', 4], ['', 4]],
    [['9/20', 5], ['9/23', 5], ['(예시) 수시 원서접수', 4], ['', 5], ['', 5], ['', 4], ['', 4]],
    [['11/13', 5], ['', 5], ['(예시) 충남대 1단계 합격자 발표', 4], ['', 5], ['대학별', 5], ['입학처 누리집에서 확인', 4], ['', 4]],
    [['11/20', 5], ['', 5], ['(예시) 건국대 논술고사', 4], ['', 5], ['대학별', 5], ['', 4], ['', 4]]
  ];
  return buildXlsx([{ name: '입시 일정', widths: [13, 13, 32, 7, 9, 34, 22], head: 4, rows: rows, colStyle: 9 }]);
}

// ── 종례 · 공지 한꺼번에 넣기 ──
// '날짜'와 '제목'이 있는 줄을 제목 줄로 보고 그 아래를 읽습니다. 날짜 칸의 글자 풀이는 화면(board-admin.js)에서
function noticePick(rows, styles, from1904) {
  var cols = null;
  var out = [];
  for (var i = 0; i < rows.length; i++) {
    var cells = rows[i].cells;
    if (!cols) {
      var found = {};
      for (var c = 0; c < cells.length; c++) {
        var label = cells[c] ? String(cells[c].value).replace(/\s+/g, '') : '';
        if (label.length > 12) continue;
        ['날짜', '제목', '내용'].forEach(function (name) { if (found[name] === undefined && label.indexOf(name) === 0) found[name] = c; });
      }
      if (found['날짜'] !== undefined && found['제목'] !== undefined) cols = found;
      continue;
    }
    var get = function (name) { return cols[name] === undefined ? null : cells[cols[name]]; };
    var day = get('날짜'), title = get('제목'), text = get('내용');
    var value = day ? day.value : '';
    var num = false;
    if (typeof value === 'number') {
      var kind = styles[day.style] || '';
      if (kind || (value >= 40000 && value < 80000)) value = serialDate(value, kind || 'ymd', from1904);
      else num = true;
    }
    var item = { n: rows[i].n, date: String(value).trim().slice(0, 60), num: num,
      title: String(title ? title.value : '').trim().slice(0, 600), text: String(text ? text.value : '').trim().slice(0, 600) };
    if (!item.date && !item.title && !item.text) continue;
    if (/^[(（]\s*예시/.test(item.title)) continue;
    out.push(item);
    if (out.length > 100) throw xlsxError('한 번에 100줄까지 넣을 수 있습니다. 파일을 나눠 주세요.');
  }
  return cols ? out : null;
}

function noticeTemplate(kind) {
  var rows = [
    [[kind + ' 한꺼번에 올리기 양식', 1]],
    [['한 줄에 하나. 날짜: 1/4, 1월 4일, 1.4 (기간은 1.4~1.6). (예시) 줄은 들어가지 않습니다.', 2]],
    ['날짜', '제목', '내용'].map(function (h) { return [h, 3]; }),
    [['1/4', 5], ['(예시) 개학식', 4], ['8시 30분까지 교실에 들어옵니다.', 4]]
  ];
  // 빈 칸도 '글자' 모양: 1.10 이 1.1 로 바뀌지 않게
  return buildXlsx([{ name: kind, widths: [18, 34, 62], head: 3, rows: rows, colStyle: 9 }]);
}

export { noticePick, noticeTemplate, buildXlsx, admissionPick, admissionTemplate, xlsxFileProblem, readXlsxSheets, pickTimetable, findStudentNo, timetableTemplate, XLSX_BYTES_MAX };
