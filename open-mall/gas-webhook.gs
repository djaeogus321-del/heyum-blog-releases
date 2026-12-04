/**
 * 헤엄 오픈마켓 · 비회원 계좌이체 주문 → Google 스프레드시트 자동 기록
 * ------------------------------------------------------------------
 * 1. 주문을 쌓을 스프레드시트를 새로 만들고, 메뉴 [확장 프로그램] > [Apps Script] 를 엽니다.
 * 2. 이 파일 내용 전체를 그대로 붙여넣고 저장(Ctrl+S)합니다.
 * 3. [배포] > [새 배포] > 유형 '웹 앱'
 *      · 실행 계정 : 나
 *      · 액세스 권한 : 모든 사용자
 *    → 배포 후 나오는 웹 앱 URL(https://script.google.com/macros/s/..../exec)을 복사합니다.
 * 4. open-mall/index.html 안의 CONFIG.webhookUrl 에 그 URL을 붙여넣으면 끝.
 *    (비워 두면 프로토타입 모드 — 시트로 보내지 않고 브라우저에만 저장)
 *
 * · 주문 1건 = 시트 1행. 첫 실행 때 '주문' 시트와 머리글이 자동으로 만들어집니다.
 * · index.html 은 no-cors + text/plain 으로 JSON 을 POST 하므로, 응답은 읽지 않습니다.
 *   (그래서 '전송 시도 완료'까지만 확인되고 실제 행 추가는 시트에서 눈으로 봐야 합니다.)
 */

/** 시트 이름 (필요하면 바꾸세요) */
var SHEET_NAME = '주문';

/** 머리글 순서 — 바꾸면 기존 시트와 어긋나니 처음 만들 때만 수정하세요 */
var HEADERS = [
  '접수시각', '주문번호', '상태', '받는 분', '휴대폰', '배송주소', '이메일',
  '입금자명', '현금영수증', '증빙번호', '배송메모', '개인통관고유부호', '해외배송동의',
  '상품', '수량', '옵션', '상품금액', '배송비', '입금액'
];

/**
 * 주문 접수 엔드포인트
 * index.html 이 보내는 JSON 예시:
 * { orderNo, createdAt, name, phone, email, address, depositor,
 *   cashReceipt:{type,number}, memo, items:[{name,option,qty,price,lineTotal,type}],
 *   itemsTotal, shipping, total, account, accountHolder, status, sent }
 */
function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);

    var payload = parseBody_(e);
    if (!payload || !payload.orderNo) {
      return json_({ ok: false, error: '주문번호가 없습니다.' });
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sh = getSheet_(ss);

    var names = (payload.items || []).map(function (it) { return it.name; }).join(' / ');
    var qtys  = (payload.items || []).map(function (it) { return it.qty; }).join(' / ');
    var opts  = (payload.items || []).map(function (it) {
      return (it.option || '') + (it.type === 'digital' ? ' (디지털)' : '');
    }).join(' / ');

    var cashType = (payload.cashReceipt && payload.cashReceipt.type) || 'none';
    var cashLabel = cashType === 'person' ? '개인(휴대폰)'
                  : cashType === 'biz' ? '사업자(지출증빙)' : '미신청';

    sh.appendRow([
      new Date(),
      payload.orderNo,
      payload.status || '입금대기',
      payload.name || '',
      payload.phone || '',
      payload.address || '',
      payload.email || '',
      payload.depositor || '',
      cashLabel,
      (payload.cashReceipt && payload.cashReceipt.number) || '',
      payload.memo || '',
      payload.customsId || '',
      payload.overseasAgree ? '동의' : '',
      names,
      qtys,
      opts,
      payload.itemsTotal || 0,
      payload.shipping || 0,
      payload.total || 0
    ]);

    // 같은 주문번호가 두 번 찍히지 않도록 방지(재전송 대비)
    dedupeByOrderNo_(sh);

    return json_({ ok: true, orderNo: payload.orderNo });
  } catch (err) {
    console.error(err);
    return json_({ ok: false, error: String(err) });
  } finally {
    try { lock.releaseLock(); } catch (ignore) {}
  }
}

/** 브라우저에서 주소를 열었을 때 동작 확인용 */
function doGet() {
  return json_({ ok: true, service: 'heyum-open-mall-orders', time: new Date().toISOString() });
}

/** 시트를 처음 만들 때 한 번 실행해도 됩니다(자동 생성되므로 필수는 아님) */
function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  getSheet_(ss);
  SpreadsheetApp.getActive().toast('주문 시트 준비 완료');
}

/* ------------------------- 내부 함수 ------------------------- */

function parseBody_(e) {
  if (!e || !e.postData) return null;
  var raw = e.postData.contents || '';
  try {
    return JSON.parse(raw);
  } catch (err) {
    // 혹시 form 인코딩으로 들어온 경우
    if (e.parameter && e.parameter.payload) {
      try { return JSON.parse(e.parameter.payload); } catch (e2) {}
    }
    return null;
  }
}

function getSheet_(ss) {
  var sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) sh = ss.insertSheet(SHEET_NAME);
  if (sh.getLastRow() === 0) {
    sh.appendRow(HEADERS);
    sh.getRange(1, 1, 1, HEADERS.length)
      .setFontWeight('bold')
      .setBackground('#e8f1ed')
      .setVerticalAlignment('middle');
    sh.setFrozenRows(1);
    sh.setColumnWidth(1, 150);  // 접수시각
    sh.setColumnWidth(2, 150);  // 주문번호
    sh.setColumnWidth(12, 170); // 개인통관고유부호
    sh.setColumnWidth(14, 260); // 상품
  }
  return sh;
}

function dedupeByOrderNo_(sh) {
  var last = sh.getLastRow();
  if (last < 3) return;
  var seen = {};
  var dupRows = [];
  var values = sh.getRange(2, 2, last - 1, 1).getValues(); // B열 주문번호
  for (var i = values.length - 1; i >= 0; i--) {
    var no = String(values[i][0] || '');
    if (!no) continue;
    if (seen[no]) dupRows.push(i + 2);
    else seen[no] = true;
  }
  dupRows.sort(function (a, b) { return b - a; }).forEach(function (r) { sh.deleteRow(r); });
}

function json_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
