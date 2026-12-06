/* ==========================================================
   시술 동의서 · 전자서명 (헤엄 무료 배포)
   - 서버 저장 없음. 모든 입력·서명은 브라우저 안에서만 처리.
   - PDF: 로컬 번들 jsPDF + html2canvas (외부 CDN 요청 없음)
   ========================================================== */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var all = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var norm = function (s) { return String(s == null ? '' : s).replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, ' ').trim(); };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ---------------- 날짜 ---------------- */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function dLong(iso) {
    if (!iso) return '';
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    if (!m) return iso;
    return m[1] + '년 ' + m[2] + '월 ' + m[3] + '일';
  }
  function stampNow() {
    var d = new Date();
    var w = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()];
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' +
      pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds()) + ' (' + w + ')';
  }

  /* ---------------- 상태 ---------------- */
  var DEFAULT_LIMIT = '예) 흑발→밝은 톤은 1회로 불가, 2~3회 단계적으로만 가능.';

  /* 3항 선택값에 따라 3·5·6항 본문이 바뀐다. 기본(선택 전·일반) = 일반 시술 문구. */
  var TEXTS = {
    normal: {
      s3: '본인(고객)은 담당 디자이너로부터 현재 모발·두피 상태 진단 결과와 희망 시술 시 예상되는 위험 요소 및 결과에 대해 사전에 충분한 설명을 들었으며, 이에 확인하고 동의하여 시술을 진행합니다.',
      s5: '본 시술은 시술 전 모발 상태와 예상 가능한 주의사항에 대해 충분한 설명을 듣고, 고객님의 확인 및 동의하에 진행하는 시술입니다. 시술 후 발생하는 AS는 매장 별도 규정에 따릅니다.',
      s6: '본인은 위 1~5항의 설명을 충분히 이해하였으며, 시술 전 설명과 본인의 확인·동의하에 시술을 진행하였음을 확인합니다. 시술 후 발생할 수 있는 컬·웨이브 불만족, 모발 손상, 두피 트러블 등의 A/S는 매장 별도 규정에 따르며, 단, 매장의 고의·중과실로 인한 손해와 신체 피해는 이에 포함되지 않습니다.'
    },
    requested: {
      s3: '본인(고객)은 담당 디자이너로부터 현재 모발·두피 상태 진단 결과와 희망 시술 시 예상되는 위험 요소 및 결과에 대해 사전에 충분한 설명을 들었습니다. 디자이너가 현재 모발 상태를 고려할 때 해당 시술이 어렵거나 손상 위험이 있어 권장하기 어렵다고 명확히 고지하였음에도, 본인은 이를 충분히 이해한 상태에서 본인의 의사로 시술 진행을 요청하였으며, 이에 따라 시술이 진행됨을 확인합니다.',
      s5: '본 시술은 디자이너가 권장하지 않았음에도 고객 요청으로 진행하는 시술입니다. 사전에 고지한 위험이 현실화된 경우 무료 재시술·환불 대상이 아닙니다. 일반 시술의 AS는 매장 별도 규정에 따릅니다.',
      s6: '본인은 위 1~5항의 설명을 충분히 이해하였으며, 디자이너의 권고와 다르게 본인의 의사로 시술을 요청·진행하였음을 확인합니다. 이에 따라 시술 이후 발생할 수 있는 컬·웨이브 불만족, 모발 손상, 두피 트러블 등 결과에 대하여, 권고와 다르게 진행한 범위 내에서는 디자이너 및 매장에 A/S·환불·손해배상을 요구하지 않는 것에 동의합니다. 단, 신체 피해와 매장의 고의·중과실은 제외합니다.'
    }
  };
  function reqTexts() { return S.req === 'requested' ? TEXTS.requested : TEXTS.normal; }

  var S = {
    shop: '', designer: '', date: todayISO(),
    customer: '', service: '', hair: '',
    c1_0: false, c1_1: false, c1_2: false, c1_3: false,
    allergy: '', memo: '',
    hope: '', expected: '', limit: DEFAULT_LIMIT, limitOk: false,
    req: '',            // 'requested' | 'normal' | ''
    fx_0: false, fx_1: false, fx_2: false, other: '',
    agree: false,
    p1: '', p2: '',     // 'agree' | 'disagree' | ''
    dName: '', cName: '',
    sdate: todayISO()
  };

  /* 매장명·디자이너만 기기에 기억 (고객 정보는 저장하지 않음) */
  var LS_KEY = 'heom_consent_store_v1';
  function loadStore() {
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (!raw) return;
      var o = JSON.parse(raw);
      if (o && typeof o.shop === 'string') S.shop = o.shop;
      if (o && typeof o.designer === 'string') S.designer = o.designer;
    } catch (e) {}
  }
  function saveStore() {
    try { localStorage.setItem(LS_KEY, JSON.stringify({ shop: S.shop, designer: S.designer })); } catch (e) {}
  }

  /* ---------------- URL 파라미터 ---------------- */
  function readParams() {
    var q = new URLSearchParams(location.search);
    var shop = q.get('shop'), des = q.get('designer');
    if (shop) S.shop = norm(shop).slice(0, 60);
    if (des) S.designer = norm(des).slice(0, 40);
  }

  /* ---------------- 입력 연결 ---------------- */
  function bindFill(el) {
    var k = el.getAttribute('data-k');
    if (S[k]) el.textContent = S[k];
    el.addEventListener('input', function () {
      var v = el.textContent.replace(/\u00a0/g, ' ');
      if (/^\s*$/.test(v)) { el.innerHTML = ''; v = ''; }
      S[k] = norm(v);
      updateBar();
    });
    el.addEventListener('blur', function () {
      var v = norm(el.textContent);
      el.textContent = v;
      S[k] = v;
      updateBar();
    });
    el.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); el.blur(); }
    });
    el.addEventListener('paste', function (e) {
      e.preventDefault();
      var t = (e.clipboardData || window.clipboardData).getData('text') || '';
      document.execCommand('insertText', false, t.replace(/\s*\n\s*/g, ' '));
    });
  }

  all('.fill').forEach(bindFill);

  /* 체크박스 / 라디오 */
  all('.cb').forEach(function (b) {
    if (b.classList.contains('xrow')) return;
    b.addEventListener('click', function () {
      var k = b.getAttribute('data-k');
      if (b.getAttribute('role') === 'radio') {
        var v = b.getAttribute('data-v');
        var on = b.getAttribute('aria-checked') === 'true';
        all('.cb[data-k="' + k + '"]').forEach(function (o) { o.setAttribute('aria-checked', 'false'); });
        if (!on) { b.setAttribute('aria-checked', 'true'); S[k] = v; } else { S[k] = ''; }
        if (k === 'req') applyReq();
      } else {
        var now = b.getAttribute('aria-pressed') !== 'true';
        b.setAttribute('aria-pressed', now ? 'true' : 'false');
        S[k] = now;
      }
      updateBar();
    });
  });

  /* 빈칸이 들어 있는 체크 항목(알레르기·기타): 사각형만 토글, 글자는 입력 */
  all('.bxbtn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var row = btn.closest('.cb');
      var k = row.getAttribute('data-k');
      var on = btn.getAttribute('aria-pressed') !== 'true';
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      row.classList.toggle('on', on);
      S[k] = on;
      updateBar();
    });
  });

  /* 정보 표·서명란 입력 */
  function bindVal(el, key, isDate) {
    if (isDate && S[key]) el.value = S[key];
    el.addEventListener('input', function () {
      S[key] = isDate ? el.value : norm(el.value).slice(0, 80);
      if (!isDate) el.value = S[key];
      updateBar();
    });
    el.addEventListener('blur', function () {
      if (!isDate) { el.value = norm(el.value).slice(0, 80); S[key] = el.value; }
      updateBar();
    });
  }
  bindVal($('iDate'), 'date', true);
  bindVal($('iSdate'), 'sdate', true);
  bindVal($('iDname'), 'dName', false);
  bindVal($('iCname'), 'cName', false);

  /* ---------------- 서명 패드 ---------------- */
  function Pad(canvas) {
    this.cv = canvas;
    this.box = canvas.parentNode;
    this.dirty = false;
    this.drawing = false;
    this.last = null;
    this.ctx = canvas.getContext('2d');
    this.bind();
    this.resize();
  }
  Pad.prototype.resize = function () {
    var cv = this.cv;
    var r = cv.getBoundingClientRect();
    if (!r.width) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 3);
    var snapshot = this.dirty ? cv.toDataURL() : null;
    cv.width = Math.round(r.width * dpr);
    cv.height = Math.round(r.height * dpr);
    var ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#14181c';
    if (snapshot) {
      var img = new Image();
      var w = r.width, h = r.height;
      img.onload = function () { ctx.drawImage(img, 0, 0, w, h); };
      img.src = snapshot;
    }
  };
  Pad.prototype.pos = function (e) {
    var r = this.cv.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  Pad.prototype.mark = function () {
    this.dirty = true;
    this.box.classList.add('dirty');
    updateBar();
  };
  Pad.prototype.bind = function () {
    var self = this, cv = this.cv;
    cv.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      self.drawing = true;
      self.mark();
      try { cv.setPointerCapture(e.pointerId); } catch (err) {}
      var p = self.pos(e);
      self.last = p;
      self.ctx.beginPath();
      self.ctx.moveTo(p.x, p.y);
      self.ctx.lineTo(p.x + 0.01, p.y + 0.01);
      self.ctx.stroke();
    });
    cv.addEventListener('pointermove', function (e) {
      if (!self.drawing) return;
      e.preventDefault();
      var p = self.pos(e);
      self.ctx.beginPath();
      self.ctx.moveTo(self.last.x, self.last.y);
      self.ctx.lineTo(p.x, p.y);
      self.ctx.stroke();
      self.last = p;
    });
    function end() { self.drawing = false; }
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);
    cv.addEventListener('pointerleave', function (e) { if (self.drawing && e.pointerType === 'mouse') end(); });
    cv.addEventListener('touchstart', function (e) { e.preventDefault(); }, { passive: false });
    cv.addEventListener('touchmove', function (e) { e.preventDefault(); }, { passive: false });
  };
  Pad.prototype.clear = function () {
    var cv = this.cv;
    this.ctx.save();
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, cv.width, cv.height);
    this.ctx.restore();
    this.dirty = false;
    this.box.classList.remove('dirty');
    updateBar();
  };
  Pad.prototype.dataUrl = function () { return this.dirty ? this.cv.toDataURL('image/png') : ''; };

  var padD = new Pad($('padD'));
  var padC = new Pad($('padC'));

  all('[data-clr]').forEach(function (b) {
    b.addEventListener('click', function () {
      var n = b.getAttribute('data-clr');
      if (n === 'D') padD.clear(); else padC.clear();
    });
  });

  var rzT = null;
  window.addEventListener('resize', function () {
    clearTimeout(rzT);
    rzT = setTimeout(function () { padD.resize(); padC.resize(); }, 220);
  });

  /* ---------------- 매장 설정 ---------------- */
  function syncSettingsUI() {
    $('iShop').value = S.shop;
    $('iDesigner').value = S.designer;
    var f = all('.fill').filter(function (e) { return e.getAttribute('data-k') === 'shop'; })[0];
    if (f) f.textContent = S.shop;
    var d = all('.fill').filter(function (e) { return e.getAttribute('data-k') === 'designer'; })[0];
    if (d) d.textContent = S.designer;
    var sum = [];
    if (S.shop) sum.push(S.shop);
    if (S.designer) sum.push(S.designer);
    $('cfgSum').textContent = sum.length ? sum.join(' · ') : '입력 전';
  }

  $('iShop').addEventListener('input', function () {
    S.shop = norm(this.value).slice(0, 60);
    var f = document.querySelector('.fill[data-k="shop"]');
    if (f) f.textContent = S.shop;
    syncSettingsUI(); saveStore();
  });
  $('iDesigner').addEventListener('input', function () {
    S.designer = norm(this.value).slice(0, 40);
    var f = document.querySelector('.fill[data-k="designer"]');
    if (f) f.textContent = S.designer;
    syncSettingsUI(); saveStore();
  });

  $('cfgHead').addEventListener('click', function () {
    var open = this.getAttribute('aria-expanded') === 'true';
    this.setAttribute('aria-expanded', open ? 'false' : 'true');
    $('cfgBody').hidden = open;
  });

  function shopLink() {
    var u = location.origin + location.pathname;
    var q = [];
    if (S.shop) q.push('shop=' + encodeURIComponent(S.shop));
    if (S.designer) q.push('designer=' + encodeURIComponent(S.designer));
    return q.length ? u + '?' + q.join('&') : u;
  }

  $('btnLink').addEventListener('click', function () {
    var url = shopLink();
    $('iLink').value = url;
    $('aLink').href = url;
    $('linkView').hidden = false;
    var done = function () {
      $('btnLink').textContent = '링크가 복사되었습니다 ✓';
      setTimeout(function () { $('btnLink').textContent = '우리 매장 전용 링크 복사'; }, 2200);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(done, function () { fallbackCopy(url); done(); });
    } else { fallbackCopy(url); done(); }
  });
  function fallbackCopy(text) {
    var t = document.createElement('textarea');
    t.value = text;
    t.setAttribute('readonly', '');
    t.style.position = 'fixed';
    t.style.left = '-9999px';
    document.body.appendChild(t);
    t.select();
    try { document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(t);
  }

  /* ---------------- 3항 선택에 따른 3·5·6항 문구 전환 ---------------- */
  var reqBody = { s3: $('p3Body'), s5: $('p5Body'), s6: $('p6Body') };
  function applyReq() {
    var t = reqTexts();
    Object.keys(reqBody).forEach(function (k) {
      if (reqBody[k]) reqBody[k].textContent = t[k];
    });
  }

  /* ---------------- 하단 상태 ---------------- */
  function updateBar() {
    var name = S.cName || S.customer || '';
    $('barName').textContent = name ? name.split('/')[0].trim() : '고객명 미입력';
    var st = $('barState');
    var ready = !!padC.dataUrl();
    if (ready && name) { st.textContent = '서명 완료 · PDF로 저장하세요'; st.classList.add('ok'); }
    else if (ready && !name) { st.textContent = '고객명을 입력해 주세요'; st.classList.remove('ok'); }
    else { st.textContent = '고객 서명을 받아 주세요'; st.classList.remove('ok'); }
  }

  /* ---------------- 인쇄·PDF 문서 만들기 ---------------- */
  function box(on) { return '<i class="bx' + (on ? ' on' : '') + '"></i>'; }
  function bl(v, cls) {
    return '<span class="d-bl ' + (cls || '') + '">' + (v ? esc(v) : '&nbsp;') + '</span>';
  }
  function ck(on, text) {
    return '<div class="d-ck">' + box(on) + '<span class="tx">' + text + '</span></div>';
  }

  function buildDoc(sigD, sigC, stamp) {
    var d = document.createElement('div');
    d.className = 'pdfdoc';

    var nameForFile = S.cName || S.customer;
    var D = S.date || '';

    var head = '';
    head += '<div class="d-title"><h1>시술 동의서</h1>' +
      '<p class="d-sub">Service Consent Form  ·  헤엄 버전</p></div>';
    head += '<p class="d-intro">시술 전 모발 이력과 예상 가능한 주의사항을 충분히 설명드렸으며, 고객님의 확인 및 동의하에 시술을 진행하기 위한 문서입니다.</p>';

    head += '<table class="d-tbl"><colgroup><col style="width:16%"><col style="width:34%"><col style="width:16%"><col style="width:34%"></colgroup><tbody>' +
      '<tr><th>매장명</th><td>' + esc(S.shop) + '</td><th>작성일자</th><td>' + esc(dLong(D)) + '</td></tr>' +
      '<tr><th>담당 디자이너</th><td>' + esc(S.designer || S.dName) + '</td><th>고객명 / 연락처</th><td>' + esc(S.customer) + '</td></tr>' +
      '<tr><th>시술 항목</th><td>' + esc(S.service) + '</td><th>모발·두피 상태</th><td>' + esc(S.hair) + '</td></tr>' +
      '</tbody></table>';

    var s1 = '<div class="d-sec">' +
      '<div class="d-h">1. 시술 전 상태 확인 <span class="who">(디자이너 체크)</span></div>' +
      ck(S.c1_0, '모발 손상 있음 (끊어짐·갈라짐·탄력 저하)') +
      ck(S.c1_1, '두피 트러블 있음 (발적·가려움·진물·상처)') +
      ck(S.c1_2, '알레르기 / 피부질환 있음: ' + bl(S.allergy, 'mid')) +
      ck(S.c1_3, '최근 2주 내 염색·펌·탈색 있음') +
      '<div class="d-line"><span class="lb2">상태 메모:</span> <span class="d-bl" style="min-width:74%">' + (S.memo ? esc(S.memo) : '&nbsp;') + '</span></div>' +
      '</div>';

    var s2 = '<div class="d-sec">' +
      '<div class="d-h">2. 시술 내용 확인</div>' +
      '<div class="d-line">희망 시술: ' + bl(S.hope, 'mid') + ' &nbsp; 예상 결과: ' + bl(S.expected, 'mid') + '</div>' +
      '<div class="d-line">한계: ' + bl(S.limit, 'long') + '</div>' +
      ck(S.limitOk, '한계 설명 확인함') +
      '</div>';

    var T = reqTexts();
    var s3 = '<div class="d-sec">' +
      '<div class="d-h">3. 사전 설명 및 고객 요청 확인</div>' +
      '<p class="d-p">' + esc(T.s3) + '</p>' +
      '<div class="d-line"><span class="lb2" style="font-weight:700">고객 요청 시술 확인:</span></div>' +
      ck(S.req === 'requested', '본 시술은 담당 디자이너가 권장하지 않음에도 고객의 요청으로 진행합니다.') +
      ck(S.req === 'normal', '일반 시술입니다.') +
      '</div>';

    var s4 = '<div class="d-sec">' +
      '<div class="d-h">4. 발생 가능한 부작용 안내 <span class="who">(해당 항목 체크)</span></div>' +
      ck(S.fx_0, '펌 / 매직: 컬·웨이브 손상 및 풀림, 모발 끊어짐·갈라짐·녹는 현상, 원하는 컬이 나오지 않는 경우') +
      ck(S.fx_1, '염색 / 탈색: 두피 트러블(발적, 가려움, 진물), 색 얼룩짐, 원하는 색상과 차이, 모발 손상') +
      ck(S.fx_2, '기타: ' + bl(S.other, 'mid')) +
      '</div>';

    var s5 = '<div class="d-sec">' +
      '<div class="d-h">5. AS 안내</div>' +
      '<p class="d-p">' + esc(T.s5) + '</p>' +
      '</div>';

    var s6 = '<div class="d-sec">' +
      '<div class="d-h">6. 동의 사항</div>' +
      '<p class="d-p">' + esc(T.s6) + '</p>' +
      ck(S.agree, '<b>위 1~6항의 안내를 모두 읽고 이해하였으며, 이에 동의합니다.</b> (고객 확인)') +
      '</div>';

    var s7 = '<div class="d-sec">' +
      '<div class="d-h">7. 개인정보 수집·이용 및 사진 촬영 동의 <span class="who">(선택)</span></div>' +
      '<div class="d-ck">' +
      '<span class="opts">' + box(S.p1 === 'agree') + '동의함</span>' +
      '<span class="opts" style="margin-left:8px">' + box(S.p1 === 'disagree') + '동의하지 않음</span>' +
      '<span class="tx" style="margin-left:6px">— 예약·시술 안내 및 AS 연락을 위해 이름·연락처를 수집·이용하는 것에 동의합니다. 보유 기간은 시술일로부터 1년이며, 고객 요청 시 삭제합니다.</span></div>' +
      '<div class="d-ck">' +
      '<span class="opts">' + box(S.p2 === 'agree') + '동의함</span>' +
      '<span class="opts" style="margin-left:8px">' + box(S.p2 === 'disagree') + '동의하지 않음</span>' +
      '<span class="tx" style="margin-left:6px">— 시술 전·후 사진 촬영 및 매장 포트폴리오 활용에 동의합니다. 얼굴이 식별되는 사진은 별도 동의 없이 사용하지 않습니다.</span></div>' +
      '</div>';

    var sigImg = function (src, alt) {
      return src ? '<img src="' + src + '" alt="' + alt + '">' : '<span class="sig-empty">(서명 없음)</span>';
    };

    var s8 = '<div class="d-sec">' +
      '<div class="d-h">8. 서명</div>' +
      '<table class="d-sig"><colgroup><col style="width:12%"><col style="width:38%"><col style="width:12%"><col style="width:38%"></colgroup><tbody>' +
      '<tr>' +
      '<th>디자이너</th>' +
      '<td class="sigcell"><span class="nm">성명: ' + esc(S.dName || S.designer) + '</span>' + sigImg(sigD, '디자이너 서명') + '</td>' +
      '<th>고객</th>' +
      '<td class="sigcell"><span class="nm">성명: ' + esc(S.cName || S.customer) + '</span>' + sigImg(sigC, '고객 서명') + '</td>' +
      '</tr>' +
      '<tr>' +
      '<th>날짜</th><td>' + esc(dLong(S.sdate)) + '</td>' +
      '<th>보관</th><td>2부 작성, 디자이너·고객 각 1부씩 보관</td>' +
      '</tr></tbody></table>' +
      '<p class="d-verify">✓ 고객 서명 완료 · ' + esc(stamp) + ' · 전자서명(자필)으로 확인함. 서명 후 내용은 수정할 수 없습니다.</p>' +
      '</div>';

    var foot = '<p class="d-note">※ 본 양식은 실무 안내용 서식이며 법률 자문이 아닙니다. 분쟁 시 1372 소비자상담센터·한국소비자원 또는 변호사 상담을 이용하세요. “어떠한 책임도 묻지 않는다”는 문구만으로 모든 책임이 면책되지 않으며, 특히 신체 피해는 별도로 판단됩니다.</p>';

    d.innerHTML = head + s1 + s2 + s3 + s4 + s5 + s6 + s7 + s8 + foot;
    d.setAttribute('data-name', nameForFile || '');
    return d;
  }

  /* ---------------- 페이지 나누기 ---------------- */
  var holder = $('pdfHolder');
  var PAGE_W = 794, PAGE_H = 1123;

  function createPage() {
    var p = document.createElement('div');
    p.className = 'pdf-page';
    p.style.width = PAGE_W + 'px';
    p.style.height = PAGE_H + 'px';
    p.innerHTML = '<div class="pdf-body"></div>' +
      '<div class="pdf-foot"><span class="pf-l"></span><span class="pf-r"></span></div>';
    holder.appendChild(p);
    return p;
  }

  function layout(src) {
    holder.innerHTML = '';
    var pages = [];
    var page = createPage();
    pages.push(page);
    var body = page.querySelector('.pdf-body');
    var queue = Array.prototype.slice.call(src.children);
    var guard = 0;

    function over() { return body.scrollHeight - body.clientHeight > 2; }
    function next() {
      page = createPage();
      pages.push(page);
      body = page.querySelector('.pdf-body');
    }

    while (queue.length && guard++ < 400) {
      var b = queue.shift();
      body.appendChild(b);
      if (over()) {
        body.removeChild(b);
        if (body.children.length === 0) { body.appendChild(b); next(); continue; }
        next();
        body.appendChild(b);
        if (over() && body.children.length === 1) { /* 한 덩어리가 한 쪽보다 큼: 그대로 둔다 */ }
      }
    }

    var left = [S.shop, (S.cName || S.customer)].filter(Boolean).join(' · ');
    pages.forEach(function (p, i) {
      p.querySelector('.pf-l').textContent = left ? left + ' · 시술 동의서' : '시술 동의서';
      p.querySelector('.pf-r').textContent = (i + 1) + ' / ' + pages.length;
    });
    return pages;
  }

  function loadImage(src) {
    return new Promise(function (res) {
      if (!src) return res(null);
      var im = new Image();
      im.onload = function () { res(im); };
      im.onerror = function () { res(null); };
      im.src = src;
    });
  }

  /* ---------------- PDF 생성 ---------------- */
  var last = { url: '', name: '' };
  var busy = false;

  function safeName(s) {
    return norm(s).replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);
  }

  function setProgress(done, total, text) {
    var p = $('prog');
    if (done === 0 && text) { p.hidden = false; $('progT').textContent = text; }
    if (text) $('progT').textContent = text;
    $('progB').style.width = (total ? Math.round(done / total * 100) : 0) + '%';
  }

  function showErr(msg) {
    var el = $('errBox');
    el.textContent = msg;
    el.hidden = false;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function validate() {
    var out = [];
    if (!padC.dataUrl()) out.push('고객 서명이 비어 있습니다. 8번 서명란에 고객 서명을 받아 주세요.');
    if (!S.cName && !S.customer) out.push('고객 성명을 입력해 주세요. (8번 서명란 또는 기본 정보)');
    return out;
  }

  async function generate() {
    if (busy) return;
    var bad = validate();
    if (bad.length) { showErr(bad[0]); return; }

    var soft = [];
    if (!S.agree) soft.push('6번 동의 사항의 “고객 확인”에 체크되어 있지 않습니다.');
    if (!S.req) soft.push('3번 고객 요청 시술 확인(권장하지 않음/일반 시술)이 선택되지 않았습니다.');
    if (!S.shop) soft.push('매장명이 비어 있습니다.');
    if (soft.length) {
      if (!window.confirm(soft.join('\n') + '\n\n그대로 진행할까요?')) return;
    }

    if (!window.jspdf || !window.html2canvas) {
      showErr('PDF 생성 모듈을 불러오지 못했습니다. 페이지를 새로고침한 뒤 다시 시도해 주세요. (인쇄로 저장은 그대로 사용할 수 있습니다.)');
      return;
    }

    busy = true;
    var btn = $('btnGen');
    btn.disabled = true;
    $('errBox').hidden = true;

    try {
      var sigD = padD.dataUrl(), sigC = padC.dataUrl();
      var stamp = stampNow();
      setProgress(0, 0, 'PDF 준비 중…');
      await new Promise(function (r) { requestAnimationFrame(r); });
      await Promise.all([loadImage(sigD), loadImage(sigC)]);

      var doc = buildDoc(sigD, sigC, stamp);
      var pages = layout(doc);

      var jsPDF = window.jspdf.jsPDF;
      var pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
      var nm = S.cName || S.customer || '';
      pdf.setProperties({
        title: (S.shop ? S.shop + ' ' : '') + '시술 동의서' + (nm ? ' - ' + nm : ''),
        subject: '시술 동의서 (전자서명본)',
        author: S.shop || '시술 동의서',
        creator: '헤엄(@hair_eom) 시술 동의서'
      });

      for (var i = 0; i < pages.length; i++) {
        setProgress(i, pages.length, 'PDF 생성 중… ' + (i + 1) + ' / ' + pages.length + '쪽');
        await new Promise(function (r) { setTimeout(r, 30); });
        var cv = await window.html2canvas(pages[i], {
          scale: 2, backgroundColor: '#ffffff', logging: false, useCORS: false,
          windowWidth: PAGE_W, windowHeight: PAGE_H
        });
        var data = cv.toDataURL('image/jpeg', 0.95);
        if (i > 0) pdf.addPage();
        pdf.addImage(data, 'JPEG', 0, 0, 210, 297);
        cv.width = 0; cv.height = 0;
      }
      setProgress(pages.length, pages.length, 'PDF 저장 중…');

      var blob = pdf.output('blob');
      if (last.url) { try { URL.revokeObjectURL(last.url); } catch (e) {} }
      last.url = URL.createObjectURL(blob);
      last.name = (S.shop ? safeName(S.shop) + '_' : '') + '시술동의서_' + (safeName(nm) || '고객') + '.pdf';

      triggerDownload();

      $('doneFile').textContent = last.name + ' · ' + pages.length + '쪽';
      $('doneStamp').textContent = '서명 완료 일시 : ' + stamp;
      var dc = $('doneCard');
      dc.hidden = false;
      dc.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch (err) {
      console.error(err);
      showErr('PDF 생성 중 문제가 발생했습니다. ' + (err && err.message ? err.message : '') +
        ' — 페이지를 새로고침 후 다시 시도하시거나, 완료 화면의 “인쇄로 저장”을 이용해 주세요.');
    } finally {
      busy = false;
      btn.disabled = false;
      $('prog').hidden = true;
      $('progB').style.width = '0%';
    }
  }

  function triggerDownload() {
    if (!last.url) return;
    var a = document.createElement('a');
    a.href = last.url;
    a.download = last.name;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { a.remove(); }, 4000);
  }

  $('btnGen').addEventListener('click', generate);
  $('btnResave').addEventListener('click', triggerDownload);
  $('btnOpen').addEventListener('click', function () {
    if (last.url) window.open(last.url, '_blank');
  });
  $('btnPrint').addEventListener('click', doPrint);

  /* ---------------- 인쇄로 저장 ---------------- */
  function doPrint() {
    if (!padC.dataUrl() && !window.confirm('고객 서명이 없습니다. 서명 없이 인쇄할까요?')) return;
    var doc = buildDoc(padD.dataUrl(), padC.dataUrl(), stampNow());
    var pages = layout(doc);
    var root = $('printRoot');
    root.innerHTML = '';
    pages.forEach(function (p) {
      p.style.width = '';
      p.style.height = '';
      root.appendChild(p);
    });
    /* 인쇄로 저장할 때 파일 이름이 문서 이름이 되도록 */
    var prevTitle = document.title;
    var nm = S.shop ? safeName(S.shop) + '_' : '';
    document.title = nm + '시술동의서_' + (safeName(S.cName || S.customer) || '고객');
    window.addEventListener('afterprint', function restore() {
      document.title = prevTitle;
      window.removeEventListener('afterprint', restore);
    });
    setTimeout(function () {
      window.print();
      setTimeout(function () { document.title = prevTitle; }, 1500);
    }, 60);
  }

  /* ---------------- 다음 고객 ---------------- */
  $('btnNext').addEventListener('click', function () {
    if (!window.confirm('이번 고객의 입력 내용과 서명을 모두 지우고 새로 시작할까요?\n(매장명·디자이너는 그대로 남습니다.)')) return;
    var keep = { shop: S.shop, designer: S.designer, date: todayISO(), sdate: todayISO(), limit: DEFAULT_LIMIT };
    Object.keys(S).forEach(function (k) {
      if (k === 'shop' || k === 'designer' || k === 'limit') return;
      if (typeof S[k] === 'boolean') S[k] = false;
      else if (k === 'date' || k === 'sdate') S[k] = todayISO();
      else S[k] = '';
    });
    S.limit = DEFAULT_LIMIT;
    S.date = keep.date; S.sdate = keep.sdate;

    all('.fill').forEach(function (el) {
      var k = el.getAttribute('data-k');
      el.textContent = S[k] || '';
    });
    all('.cb').forEach(function (b) {
      if (b.getAttribute('role') === 'radio') b.setAttribute('aria-checked', 'false');
      else if (b.classList.contains('xrow')) {
        b.classList.remove('on');
        var bb = b.querySelector('.bxbtn');
        if (bb) bb.setAttribute('aria-pressed', 'false');
      } else b.setAttribute('aria-pressed', 'false');
    });
    $('iDate').value = S.date;
    $('iSdate').value = S.sdate;
    $('iDname').value = '';
    $('iCname').value = '';
    applyReq();
    padD.clear(); padC.clear();
    $('doneCard').hidden = true;
    $('errBox').hidden = true;
    syncSettingsUI();
    updateBar();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  /* ---------------- 시작 ---------------- */
  function init() {
    if (/KAKAOTALK|KAKAOSTORY/i.test(navigator.userAgent)) document.body.classList.add('in-app');
    loadStore();
    readParams();
    syncSettingsUI();

    /* 서명란 이름이 비어 있으면 기본 정보 고객명을 따라간다 */
    var cc = all('.fill').filter(function (e) { return e.getAttribute('data-k') === 'customer'; })[0];
    if (cc) {
      cc.addEventListener('blur', function () {
        if (!S.cName && S.customer) {
          var guess = S.customer.split('/')[0].trim();
          if (guess && guess.length <= 20) { S.cName = guess; $('iCname').value = guess; }
        }
        updateBar();
      });
    }
    if (S.shop) {
      $('cfgHead').setAttribute('aria-expanded', 'true');
      $('cfgBody').hidden = false;
    }
    applyReq();
    updateBar();
    /* 패드 크기 확정 후 한 번 더 */
    setTimeout(function () { padD.resize(); padC.resize(); }, 120);
  }
  init();

  /* 테스트 훅 */
  window.__consent = { S: S, buildDoc: buildDoc, layout: layout, generate: generate, applyReq: applyReq, pads: { d: padD, c: padC } };
})();
