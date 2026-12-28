// 칠판의 QR 그림. 만들기는 vendor/qrcode.js (MIT, index.html 에서 먼저 읽음). http · https 링크만, 아니면 null → 주소를 글자로 보여 줍니다.
export function qrSvg(text) {
  const s = String(text || ''), lib = window.qrcode;
  if (!lib || !/^https?:\/\/\S+$/i.test(s)) return null;
  try {
    lib.stringToBytes = lib.stringToBytesFuncs['UTF-8'];
    const q = lib(0, 'M');   // 크기는 글 길이에 맞춰 저절로
    q.addData(s, 'Byte');
    q.make();
    return q.createSvgTag({ cellSize: 4, margin: 16, scalable: true });   // 흰 바탕 + 여백 4칸
  } catch { return null; }
}
