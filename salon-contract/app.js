/* 미용실 업무위탁계약서(범용) — 전자서명 페이지 앱
   - 매장(갑) 정보 설정 카드 ⇄ 계약서 본문 빈칸 ⇄ 乙 입력폼 3곳 양방향 실시간 동기화
   - 본문 빈칸을 직접 눌러 타이핑(인라인 입력), 날짜 칸은 눌러서 달력 선택
   - 확인인(사전 협의) 서명 + 甲 대표자 서명(선택) + 최종 서명
   - 읽기 전용 A4 PDF 생성(로컬 번들 jsPDF + html2canvas, 외부 요청 없음)
   - 개인정보 서버 저장 없음 / 매장 전용 링크는 URL 파라미터만 사용
*/
(function () {
  'use strict';

  var D = window.HAIR_CONTRACT;

  /* ---------------- 유틸 ---------------- */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
  function $(id) { return document.getElementById(id); }
  function all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function zeropad(n) { return n < 10 ? '0' + n : '' + n; }
  function digitsOf(s) { return String(s == null ? '' : s).replace(/[^0-9]/g, ''); }
  function fmtMoney(v) {
    var d = digitsOf(v);
    return d ? d.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : '';
  }
  function isoOk(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s || '') ? s : ''; }
  /* '2026-12-01' / '2026.12.1' / '20261201' → '2026-12-01' */
  function iso(s) {
    var m = /(\d{4})\D?(\d{1,2})\D?(\d{1,2})/.exec(String(s || ''));
    if (!m) return '';
    return m[1] + '-' + zeropad(parseInt(m[2], 10)) + '-' + zeropad(parseInt(m[3], 10));
  }
  function dLong(s) {
    if (!isoOk(s)) return '';
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    return m[1] + '년 ' + parseInt(m[2], 10) + '월 ' + parseInt(m[3], 10) + '일';
  }
  function dShort(s) {
    if (!isoOk(s)) return '';
    return s.replace(/-/g, '.');
  }
  function addYear(s) {
    if (!isoOk(s)) return '';
    var y = parseInt(s.slice(0, 4), 10) + 1;
    return y + s.slice(4);
  }
  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + zeropad(d.getMonth() + 1) + '-' + zeropad(d.getDate());
  }
  function norm(s) {
    return String(s == null ? '' : s).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function nowStamp() {
    var d = new Date();
    return d.getFullYear() + '-' + zeropad(d.getMonth() + 1) + '-' + zeropad(d.getDate()) + ' ' +
      zeropad(d.getHours()) + ':' + zeropad(d.getMinutes()) + ':' + zeropad(d.getSeconds()) + ' (KST)';
  }
  function safeFileName(s) {
    return String(s == null ? '' : s).replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);
  }

  /* ---------------- 상태 ---------------- */
  var S = {
    shop: '', ceo: '', addr: '',
    ps: '', pe: '', cd: '',
    payOn: false, pay: '', pm: '6',
    payday: '10',
    name: '', birth: '', phone: '', baddr: ''
  };
  /* 급여일(정산 지급일)은 1~31 사이 숫자만. 빈 값이면 기본 10일 */
  function clampPayday(v) {
    var d = digitsOf(v).slice(0, 2);
    if (!d) return '';
    var n = parseInt(d, 10);
    if (!n || n < 1) return '1';
    if (n > 31) return '31';
    return String(n);
  }
  var DATE_KEYS = { ps: 1, pe: 1, cd: 1, birth: 1 };
  var MAXLEN = { shop: 40, ceo: 24, addr: 90, name: 24, phone: 20, baddr: 90 };

  function displayOf(k) {
    if (k === 'cd') return dLong(S.cd || S.ps);
    if (DATE_KEYS[k]) return dLong(S[k]);
    if (k === 'pay') return S.pay ? fmtMoney(S.pay) + '원' : '';
    if (k === 'pm') return S.pm || '';
    if (k === 'payday') return S.payday || '';
    return S[k] || '';
  }
  function inputValueOf(k) {
    if (k === 'payOn') return S.payOn ? '1' : '0';
    if (DATE_KEYS[k]) return S[k] || '';
    if (k === 'pay') return fmtMoney(S.pay);
    if (k === 'payday') return S.payday || '';
    return S[k] || '';
  }

  /* ---------------- 빈칸 요소 만들기 ---------------- */
  function fill(key, ph, extra) {
    return '<span class="fill-inl' + (extra ? ' ' + extra : '') + '" data-fill="' + key + '"' +
      ' data-ph="' + esc(ph) + '" contenteditable="true" spellcheck="false" role="textbox"' +
      ' aria-label="' + esc(ph) + '"></span>';
  }
  function fillDate(key, ph) {
    return '<span class="fill-date" data-date="' + key + '">' +
      '<span class="dv" data-fill="' + key + '" data-ph="' + esc(ph) + '"></span>' +
      '<input type="date" data-bind="' + key + '" aria-label="' + esc(ph) + '" tabindex="-1">' +
      '</span>';
  }
  function tok(s) {
    return esc(s)
      .replace(/\{\{SHOP\}\}/g, fill('shop', '매장명'))
      .replace(/\{\{CEO\}\}/g, fill('ceo', '대표자명'))
      .replace(/\{\{ADDR\}\}/g, fill('addr', '매장 주소'))
      .replace(/\{\{NAME\}\}/g, fill('name', '성명'))
      .replace(/\{\{PS\}\}/g, fillDate('ps', '시작일'))
      .replace(/\{\{PE\}\}/g, fillDate('pe', '종료일'))
      .replace(/\{\{PAYDAY\}\}/g, fill('payday', '10', 'fill-num'));
  }

  /* ---------------- 계약서 렌더링 ---------------- */
  var docEl = $('doc');

  function artHtml(a) {
    var h = '<section class="art" data-art="' + esc(a.no) + '">' +
      '<h2 class="art-h"><span class="art-no">[제' + esc(a.no) + '조]</span> ' + esc(a.title) + '</h2><div class="items">';
    a.items.forEach(function (it) {
      var cls = 'item' + (it.sub ? ' sub' : '') + (it.n ? '' : ' plain');
      h += '<p class="' + cls + '">' +
        (it.n ? '<span class="n">' + esc(it.n) + '</span>' : '') +
        '<span class="t">' + tok(it.t) + '</span></p>';
    });
    return h + '</div></section>';
  }

  function renderDoc() {
    var P = D.preamble;
    var h = '';
    h += '<h1 class="doc-title">업무위탁계약서</h1>';
    h += '<p class="lead clause">' + tok(P.lead) + '</p>';
    h += '<p class="clause">' + esc(P.intro) + '</p>';
    h += '<p class="next">&lt;다음&gt;</p>';
    h += '<p class="clause">' + esc(P.body) + '</p>';

    /* 사전 협의 확인인 (서명 1) */
    h += '<div class="confirm-line">' +
      '<div class="cl-top"><b>확인인 : " 乙 "</b><span class="muted">(서명) — 아래 칸에 손가락으로 서명해 주세요</span></div>' +
      '<div class="pad-box" data-padbox="1">' +
      '<canvas id="pad1" aria-label="확인인 서명"></canvas>' +
      '<div class="pad-ph">서명</div>' +
      '</div>' +
      '<div class="pad-foot"><span class="cap">위 &lt;다음&gt; 조항의 내용을 확인하였습니다.</span>' +
      '<span class="pad-msg" data-msg="1">서명해 주세요.</span>' +
      '<button type="button" class="clr" data-clr="1">지우기</button></div>' +
      '</div>';

    D.articles.forEach(function (a) { h += artHtml(a); });

    h += '<div class="sign-block">';
    h += '<p class="closing clause">' + esc(D.closing) + '</p>';
    h += '<div class="date-line">' + fillDate('cd', '계약 작성일') + '</div>';
    h += '<div class="pay-line' + (S.payOn ? '' : ' off') + '" id="payLine">' +
      '<span class="pay-label">기본급여</span> : ' +
      fill('pay', '금액', 'fill-line') +
      ' <span class="pay-period">(적용기간 ' + fill('pm', '6', 'fill-num') + '개월)</span>' +
      '<span class="pay-off-note">사용 안 함</span>' +
      '</div>';

    /* 甲 / 乙 표 */
    h += '<div class="party-grid">' +
      '<div class="party"><h3>甲 (위탁자)</h3><table>' +
      '<tr><th>상호</th><td>' + fill('shop', '매장명', 'fill-cell') + '</td></tr>' +
      '<tr><th>대표자</th><td>' + fill('ceo', '대표자명', 'fill-cell') + '</td></tr>' +
      '<tr><th>소재지</th><td>' + fill('addr', '주소', 'fill-cell') + '</td></tr>' +
      '<tr class="sig-row"><th>서명</th><td><div class="party-pad">' +
      '<div class="pad-box party-pad-box" data-padbox="3">' +
      '<canvas id="pad3" aria-label="갑 대표자 서명"></canvas>' +
      '<div class="pad-ph">서명 (선택)</div></div>' +
      '<div class="pad-foot"><span class="cap">선택 사항 · 비어 있어도 저장됩니다.</span>' +
      '<button type="button" class="clr" data-clr="3">지우기</button></div>' +
      '</div></td></tr>' +
      '</table></div>' +
      '<div class="party"><h3>乙 (수탁자)</h3><table>' +
      '<tr><th>성명</th><td>' + fill('name', '성명', 'fill-cell') + '</td></tr>' +
      '<tr><th>서명</th><td><div class="sig-preview" data-sig="2"><img id="sigPreview2" alt="을 서명"></div></td></tr>' +
      '<tr><th>생년월일</th><td>' + fillDate('birth', '생년월일') + '</td></tr>' +
      '<tr><th>연락처</th><td>' + fill('phone', '010-0000-0000', 'fill-cell') + '</td></tr>' +
      '<tr><th>주소</th><td>' + fill('baddr', '주소', 'fill-cell') + '</td></tr>' +
      '</table></div>' +
      '</div>' +
      '</div>';

    docEl.innerHTML = h;
  }
  renderDoc();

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
    ctx.lineWidth = 2.3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#111318';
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
    var msg = this.box.parentNode.querySelector('.pad-msg');
    if (msg) msg.classList.remove('on');
    if (this.onChange) this.onChange();
  };
  Pad.prototype.bind = function () {
    var self = this;
    var cv = this.cv;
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
    function end() {
      self.drawing = false;
      if (self.onChange) self.onChange();
    }
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);
    cv.addEventListener('pointerleave', function (e) {
      if (self.drawing && e.pointerType === 'mouse') end();
    });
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
    this.onChange && this.onChange();
  };
  Pad.prototype.dataUrl = function () {
    return this.dirty ? this.cv.toDataURL('image/png') : '';
  };

  var pad1 = new Pad($('pad1'));
  var pad2 = new Pad($('pad2'));
  var pad3 = new Pad($('pad3'));

  var resizeTimer = null;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { pad1.resize(); pad2.resize(); pad3.resize(); }, 220);
  });

  /* ---------------- 동기화 ---------------- */
  function markPlaceholders() {
    all('[data-fill][contenteditable]').forEach(function (n) {
      var empty = !norm(n.textContent);
      if (empty !== n.classList.contains('is-empty')) n.classList.toggle('is-empty', empty);
    });
  }

  function renderViews(skip) {
    all('[data-fill]').forEach(function (n) {
      if (n === skip) return;
      var v = displayOf(n.getAttribute('data-fill'));
      if (n.textContent !== v) n.textContent = v;
    });
    all('[data-bind]').forEach(function (n) {
      if (n === skip) return;
      var v = inputValueOf(n.getAttribute('data-bind'));
      if (n.value !== v) n.value = v;
    });
    markPlaceholders();
    updateMeta();
  }

  var tbPeriod = $('tbPeriod'), shopLine = $('shopLine'), cfgSum = $('cfgSum'), cfgBanner = $('cfgBanner');

  function updateMeta() {
    var per = (S.ps && S.pe) ? dShort(S.ps) + ' ~ ' + dShort(S.pe) : '';
    tbPeriod.textContent = per || '계약기간 미설정';
    if (shopLine) {
      shopLine.textContent = S.shop ? S.shop : '';
      shopLine.style.display = S.shop ? '' : 'none';
    }
    if (cfgSum) cfgSum.textContent = (S.shop || '매장명 미입력') + ' · ' + (per || '기간 미설정');
    var pl = $('payLine');
    if (pl) pl.classList.toggle('off', !S.payOn);
    var pr = $('payRow');
    if (pr) pr.classList.toggle('on', !!S.payOn);
  }

  /* ---------------- 인라인(본문) 입력 ---------------- */
  var FIELD_LABEL = {
    shop: '매장명', ceo: '대표자명', addr: '매장 소재지', name: '을 성명',
    phone: '연락처', baddr: '을 주소', pay: '기본급여', pm: '적용기간',
    payday: '정산 지급일(급여일)'
  };

  function onInlineInput(el) {
    var k = el.getAttribute('data-fill');
    if (k === 'pay') {
      S.pay = digitsOf(el.textContent).slice(0, 15);
      if (S.pay) S.payOn = true;
    } else if (k === 'pm') {
      S.pm = digitsOf(el.textContent).slice(0, 3);
    } else if (k === 'payday') {
      S.payday = digitsOf(el.textContent).slice(0, 2);
    } else if (!DATE_KEYS[k]) {
      var v = norm(el.textContent);
      if (MAXLEN[k] && v.length > MAXLEN[k]) v = v.slice(0, MAXLEN[k]);
      S[k] = v;
    }
    renderViews(el);
  }

  function onInlineBlur(el) {
    var k = el.getAttribute('data-fill');
    if (k === 'pay') {
      el.textContent = displayOf('pay');
      if (S.pay) S.payOn = true;
    } else if (k === 'pm') {
      if (!S.pm) S.pm = '6';
      S.pm = String(Math.min(120, Math.max(1, parseInt(S.pm, 10) || 6)));
      el.textContent = S.pm;
    } else if (k === 'payday') {
      S.payday = clampPayday(S.payday) || '10';
      el.textContent = S.payday;
    } else if (!DATE_KEYS[k]) {
      S[k] = norm(el.textContent);
      if (el.textContent !== S[k]) el.textContent = S[k];
    }
    el.classList.remove('editing');
    renderViews(el);
  }

  docEl.addEventListener('input', function (e) {
    var t = e.target;
    if (t && t.getAttribute && t.getAttribute('data-fill') && t.isContentEditable) onInlineInput(t);
  });
  docEl.addEventListener('focusin', function (e) {
    var t = e.target;
    if (t && t.getAttribute && t.getAttribute('data-fill') && t.isContentEditable) t.classList.add('editing');
  });
  docEl.addEventListener('focusout', function (e) {
    var t = e.target;
    if (t && t.getAttribute && t.getAttribute('data-fill') && t.isContentEditable) onInlineBlur(t);
  });
  docEl.addEventListener('keydown', function (e) {
    var t = e.target;
    if (!t || !t.getAttribute || !t.getAttribute('data-fill')) return;
    if (e.key === 'Enter') { e.preventDefault(); t.blur(); }
  });
  /* 모바일에서 빈칸을 누르면 커서가 바로 들어가도록 */
  docEl.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.getAttribute) return;
    if (t.getAttribute('data-fill') && t.isContentEditable && document.activeElement !== t) t.focus();
  });

  /* ---------------- 입력폼 ↔ 상태 ---------------- */
  function formatMoneyInput(el) {
    var caret = el.selectionStart == null ? el.value.length : el.selectionStart;
    var kept = digitsOf(el.value.slice(0, caret)).length;
    var pretty = fmtMoney(S.pay);
    if (pretty !== el.value) {
      el.value = pretty;
      var pos = 0;
      if (kept > 0) {
        var seen = 0;
        for (var i = 0; i < pretty.length; i++) {
          if (/[0-9]/.test(pretty.charAt(i))) seen++;
          if (seen >= kept) { pos = i + 1; break; }
        }
      }
      try { el.setSelectionRange(pos, pos); } catch (err) {}
    }
  }

  function onBindInput(el) {
    var k = el.getAttribute('data-bind');
    if (k === 'payOn') {
      S.payOn = el.value === '1';
    } else if (k === 'pay') {
      S.pay = digitsOf(el.value).slice(0, 15);
      if (S.pay) S.payOn = true;
      formatMoneyInput(el);
    } else if (k === 'pm') {
      S.pm = digitsOf(el.value).slice(0, 3);
    } else if (k === 'payday') {
      S.payday = digitsOf(el.value).slice(0, 2);
    } else if (DATE_KEYS[k]) {
      S[k] = isoOk(el.value) ? el.value : '';
      if (k === 'ps' && S.ps && (!S.pe || S.pe <= S.ps)) S.pe = addYear(S.ps);
    } else {
      var v = String(el.value);
      if (MAXLEN[k] && v.length > MAXLEN[k]) v = v.slice(0, MAXLEN[k]);
      S[k] = v;
    }
    el.closest('.field') && el.closest('.field').classList.remove('bad');
    renderViews(el);
  }

  function bindEvents() {
    ['input', 'change'].forEach(function (ev) {
      document.addEventListener(ev, function (e) {
        var t = e.target;
        if (t && t.getAttribute && t.getAttribute('data-bind')) onBindInput(t);
      });
    });
    document.addEventListener('focusin', function (e) {
      var t = e.target;
      if (t && t.closest) {
        var f = t.closest('.field');
        if (f) f.classList.remove('bad');
      }
    });
  }
  bindEvents();

  /* 급여일 칸은 포커스를 벗어나면 1~31 범위로 정리하고, 빈 값은 기본 10일로 되돌린다 */
  document.addEventListener('focusout', function (e) {
    var t = e.target;
    if (!t || !t.getAttribute || t.getAttribute('data-bind') !== 'payday') return;
    S.payday = clampPayday(S.payday) || '10';
    renderViews();
  });

  /* ---------------- 매장(갑) 설정 카드 ---------------- */
  var cfgCard = $('cfgCard'), cfgHead = $('cfgHead'), cfgBody = $('cfgBody');

  function setCfg(open) {
    cfgCard.classList.toggle('open', !!open);
    cfgHead.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
  cfgHead.addEventListener('click', function () { setCfg(!cfgCard.classList.contains('open')); });
  cfgHead.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setCfg(!cfgCard.classList.contains('open')); }
  });

  var btnQuick = $('btnQuick');
  if (btnQuick) btnQuick.addEventListener('click', function () {
    if (!S.ps) S.ps = todayISO();
    if (!S.pe || S.pe <= S.ps) S.pe = addYear(S.ps);
    renderViews();
  });

  /* ---------------- 매장 전용 링크 ---------------- */
  function baseUrl() {
    var p = location.pathname.replace(/index\.html?$/i, '');
    return location.origin + p;
  }
  function buildLink() {
    var q = new URLSearchParams();
    if (S.shop) q.set('shop', S.shop);
    if (S.ceo) q.set('ceo', S.ceo);
    if (S.addr) q.set('addr', S.addr);
    if (S.ps) q.set('ps', S.ps);
    if (S.pe) q.set('pe', S.pe);
    if (S.cd) q.set('cd', S.cd);
    if (S.payOn) {
      q.set('payon', '1');
      if (S.pay) q.set('pay', S.pay);
      if (S.pm && S.pm !== '6') q.set('pm', S.pm);
    }
    q.set('payday', S.payday || '10');
    var s = q.toString();
    return baseUrl() + (s ? '?' + s : '');
  }

  var linkOut = $('linkOut'), linkInput = $('linkInput'), copyMsg = $('copyMsg');

  function say(msg, ok) {
    copyMsg.textContent = msg;
    copyMsg.className = 'copy-msg' + (ok ? ' ok' : ' bad');
  }

  function copyLink() {
    var bad = null;
    if (!S.shop) bad = $('sShop');
    else if (!S.ps) bad = $('sPs');
    else if (!S.pe) bad = $('sPe');
    if (bad) {
      var f = bad.closest('.field');
      if (f) f.classList.add('bad');
      setCfg(true);
      say('매장명과 계약기간을 먼저 입력해 주세요.', false);
      bad.focus();
      return;
    }
    var url = buildLink();
    linkInput.value = url;
    linkOut.classList.add('on');
    var done = function (ok) {
      if (ok) say('링크를 복사했습니다. 카카오톡으로 디자이너에게 보내 주세요.', true);
      else say('아래 링크를 길게 눌러 복사해 주세요.', false);
    };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(function () { done(true); }, function () { fallback(); });
        return;
      }
    } catch (e) {}
    fallback();

    function fallback() {
      try {
        linkInput.focus();
        linkInput.select();
        linkInput.setSelectionRange(0, url.length);
        var ok = document.execCommand('copy');
        done(!!ok);
      } catch (e) { done(false); }
    }
  }
  $('btnLink').addEventListener('click', copyLink);
  $('btnCopyAgain').addEventListener('click', copyLink);
  $('btnOpenLink').addEventListener('click', function () {
    if (S.shop && S.ps && S.pe) window.open(buildLink(), '_blank');
  });

  /* ---------------- URL 파라미터로 매장 정보 채우기 ---------------- */
  function applyParams() {
    var q = new URLSearchParams((location.search || '').replace(/^\?/, ''));
    if (!q.toString() && location.hash.indexOf('=') > -1) q = new URLSearchParams(location.hash.slice(1));
    var has = false;
    ['shop', 'ceo', 'addr'].forEach(function (k) {
      var v = q.get(k);
      if (v) { S[k] = norm(v); has = true; }
    });
    if (q.get('ps')) { S.ps = iso(q.get('ps')); has = true; }
    if (q.get('pe')) { S.pe = iso(q.get('pe')); has = true; }
    if (q.get('cd')) { S.cd = iso(q.get('cd')); }
    if (q.get('payon') === '1') { S.payOn = true; has = true; }
    if (q.get('pay')) { S.pay = digitsOf(q.get('pay')); S.payOn = true; has = true; }
    if (q.get('pm')) S.pm = digitsOf(q.get('pm')) || '6';
    var pd = q.get('payday') || q.get('pday');
    if (pd) { S.payday = clampPayday(pd) || '10'; has = true; }
    return has;
  }

  var fromLink = applyParams();
  renderViews();
  setCfg(!fromLink);

  if (fromLink) {
    cfgBanner.className = 'notice-bar ok';
    cfgBanner.innerHTML = '<b>' + esc(S.shop || '매장') + '</b> 정보가 링크에서 자동으로 채워졌습니다. ' +
      '내용이 다르면 계약서의 빈칸을 직접 눌러 고칠 수 있습니다.';
  } else {
    cfgBanner.className = 'notice-bar';
    cfgBanner.innerHTML = '계약서 본문의 <b>빈칸을 그대로 눌러</b> 매장명·대표자·주소·계약기간을 입력할 수 있습니다. ' +
      '입력 후 <b>매장 전용 링크</b>를 복사해 디자이너에게 보내면, 디자이너는 인적사항과 서명만 하면 됩니다.';
  }

  /* ---------------- 乙 표 서명 미리보기 ---------------- */
  function syncSigPreview() {
    var prev = $('sigPreview2');
    if (prev) prev.src = pad2.dataUrl() || '';
    var sp = document.querySelector('[data-sig="2"]');
    if (sp) sp.classList.toggle('has-sig', pad2.dirty);
  }
  pad2.onChange = syncSigPreview;
  syncSigPreview();

  /* ---------------- 검증 ---------------- */
  var f = {
    name: $('fName'), birth: $('fBirth'), phone: $('fPhone'), addr: $('fAddr')
  };

  function fieldErr(key, msg) {
    var wrap = f[key].closest('.field');
    wrap.classList.add('bad');
    var e = wrap.querySelector('.err');
    if (e && msg) e.textContent = msg;
    return wrap;
  }
  function validate() {
    var bad = [];
    all('.field.bad').forEach(function (el) { el.classList.remove('bad'); });
    all('.pad-msg.on').forEach(function (el) { el.classList.remove('on'); });
    if (!S.name.trim()) bad.push(fieldErr('name', '성명을 입력해 주세요.'));
    if (!S.birth) bad.push(fieldErr('birth', '생년월일을 선택해 주세요.'));
    var digits = S.phone.replace(/[^0-9]/g, '');
    if (!S.phone.trim()) bad.push(fieldErr('phone', '연락처를 입력해 주세요.'));
    else if (digits.length < 9) bad.push(fieldErr('phone', '연락처를 정확히 입력해 주세요.'));
    if (!S.baddr.trim()) bad.push(fieldErr('addr', '주소를 입력해 주세요.'));
    if (!pad1.dirty) {
      bad.push(document.querySelector('[data-padbox="1"]'));
      var m1 = document.querySelector('[data-msg="1"]');
      if (m1) m1.classList.add('on');
    }
    if (!pad2.dirty) {
      bad.push($('pad2').parentNode);
      var m2 = document.querySelector('[data-msg="2"]');
      if (m2) m2.classList.add('on');
    }
    return bad;
  }
  function flash(el) {
    if (!el) return;
    el.style.transition = 'box-shadow .2s';
    el.style.boxShadow = '0 0 0 3px rgba(214,74,74,.35)';
    setTimeout(function () { el.style.boxShadow = ''; }, 1400);
  }

  /* ---------------- PDF 생성 ---------------- */
  var holder = $('pdfHolder');
  var PAGE_W = 794, PAGE_H = 1123;
  var busy = false;

  function pdfValueOf(k) {
    if (k === 'cd') return dLong(S.cd || S.ps);
    if (DATE_KEYS[k]) return dLong(S[k]);
    if (k === 'pay') return S.pay ? fmtMoney(S.pay) + '원' : '';
    if (k === 'pm') return S.pm || '';
    if (k === 'payday') return S.payday || '10';
    return norm(S[k]);
  }

  function createPage() {
    var p = document.createElement('div');
    p.className = 'pdf-page';
    p.style.width = PAGE_W + 'px';
    p.style.height = PAGE_H + 'px';
    var headR = [S.shop, (S.ps && S.pe) ? dShort(S.ps) + ' ~ ' + dShort(S.pe) : ''].filter(Boolean).join(' · ');
    p.innerHTML =
      '<div class="pdf-head"><span class="h-l">업무위탁계약서</span>' +
      '<span class="h-r">' + esc(headR) + '</span></div>' +
      '<div class="pdf-content"></div>' +
      '<div class="pdf-foot"><span class="f-l">乙 <span class="ff-name"></span></span>' +
      '<span class="f-r"><span class="pf-num"></span></span></div>';
    holder.appendChild(p);
    return p;
  }

  function buildDocClone(sig1, sig2, sig3, stamp) {
    var clone = docEl.cloneNode(true);
    clone.removeAttribute('id');
    clone.classList.add('pdfdoc');
    all('[id]', clone).forEach(function (n) { n.removeAttribute('id'); });

    /* 날짜 선택용 투명 인풋 제거 */
    all('.fill-date input', clone).forEach(function (n) { n.remove(); });

    /* 빈칸 → 정식 문서 텍스트 (입력 테두리·점선 없이) */
    all('[data-fill]', clone).forEach(function (n) {
      var v = pdfValueOf(n.getAttribute('data-fill'));
      n.removeAttribute('contenteditable');
      n.removeAttribute('data-ph');
      n.removeAttribute('role');
      n.removeAttribute('aria-label');
      n.classList.remove('is-empty', 'editing');
      n.textContent = v || ' ';
      if (!v) {
        var pd = n.closest ? n.closest('.fill-date') : null;
        if (pd) pd.classList.add('blank'); else n.classList.add('blank');
      }
    });

    /* 기본급여 사용 안 함 → 인쇄에서 제외 */
    var payLine = clone.querySelector('#payLine') || clone.querySelector('.pay-line');
    if (payLine && !S.payOn) payLine.parentNode.removeChild(payLine);

    /* 확인인 패드 → 서명 이미지 */
    var padInline = clone.querySelector('[data-padbox="1"]');
    if (padInline) {
      var wrap = document.createElement('span');
      wrap.className = 'sig-img';
      var img = document.createElement('img');
      img.src = sig1;
      img.alt = '확인인 서명';
      wrap.appendChild(img);
      padInline.parentNode.replaceChild(wrap, padInline);
    }
    /* 甲 대표자 서명(선택) */
    var padA = clone.querySelector('[data-padbox="3"]');
    if (padA) {
      var aHost = padA.parentNode;
      var aBox = document.createElement('div');
      if (sig3) {
        aBox.className = 'sig-preview has-sig';
        var imA = document.createElement('img');
        imA.src = sig3;
        imA.alt = '갑 대표자 서명';
        aBox.appendChild(imA);
      } else {
        aBox.className = 'sig-preview sig-empty';
        aBox.textContent = '(서명)';
      }
      aHost.parentNode.replaceChild(aBox, aHost);
    }

    var muted = clone.querySelector('.confirm-line .cl-top .muted');
    if (muted) muted.textContent = '(서명)';
    all('.clr, .pad-ph, .pad-foot .cap', clone).forEach(function (n) { n.remove(); });
    var pf = clone.querySelector('.pad-foot');
    if (pf) pf.remove();

    /* 乙 표 서명 */
    var sigCell = clone.querySelector('[data-sig="2"]');
    if (sigCell) {
      sigCell.innerHTML = '';
      sigCell.classList.add('has-sig');
      var im2 = document.createElement('img');
      im2.src = sig2;
      im2.alt = '을 서명';
      sigCell.appendChild(im2);
    }

    /* 서명 완료 안내 */
    var note = document.createElement('div');
    note.className = 'footer-note';
    note.innerHTML =
      '<b>전자서명 확인</b> · 본 계약서는 "乙"이 모바일 전자서명(자필 서명 이미지)으로 체결한 문서이며, ' +
      '서명 완료 후 내용은 수정할 수 없습니다.<br>' +
      '서명 완료 일시 : ' + esc(stamp) + '<br>' +
      (S.shop ? '甲 : ' + esc(S.shop) + (S.ceo ? ' (대표 ' + esc(S.ceo) + ')' : '') + '<br>' : '') +
      '계약기간 : ' + esc((S.ps && S.pe) ? dLong(S.ps) + ' ~ ' + dLong(S.pe) : '-');
    var sb = clone.querySelector('.sign-block');
    if (sb) sb.appendChild(note); else clone.appendChild(note);
    return clone;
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

  function splitBlock(b) {
    var kids = Array.prototype.slice.call(b.children);
    if (kids.length < 2) return [b];
    var out = [];
    kids.forEach(function (k) { out.push(k); });
    return out;
  }

  function unitsOf(src) {
    var out = [];
    Array.prototype.forEach.call(src.children, function (ch) {
      if (ch.classList && ch.classList.contains('art')) {
        var h = ch.querySelector('.art-h');
        var items = ch.querySelectorAll('.items > .item');
        if (h && items.length) {
          h.classList.add('keep-next');
          out.push(h);
          Array.prototype.forEach.call(items, function (it) { out.push(it); });
        } else {
          out.push(ch);
        }
      } else {
        out.push(ch);
      }
    });
    return out;
  }

  function layout(src) {
    holder.innerHTML = '';
    var pages = [];
    var page = createPage();
    pages.push(page);
    var content = page.querySelector('.pdf-content');
    var queue = unitsOf(src);
    var guard = 0;
    var overPage = function () { return content.scrollHeight - content.clientHeight > 2; };
    var nextPage = function () {
      page = createPage();
      pages.push(page);
      content = page.querySelector('.pdf-content');
    };

    while (queue.length && guard++ < 5000) {
      var b = queue.shift();
      content.appendChild(b);
      if (overPage()) {
        content.removeChild(b);
        if (content.children.length === 0) {
          var parts = splitBlock(b);
          if (parts.length > 1) { queue = parts.concat(queue); continue; }
          content.appendChild(b);
          nextPage();
          continue;
        }
        nextPage();
        content.appendChild(b);
        if (overPage() && content.children.length === 1) {
          content.removeChild(b);
          var parts2 = splitBlock(b);
          if (parts2.length > 1) { queue = parts2.concat(queue); continue; }
          content.appendChild(b);
        }
        continue;
      }
      if (b.classList && b.classList.contains('keep-next') && queue.length) {
        var n = queue[0];
        content.appendChild(n);
        if (overPage()) {
          content.removeChild(n);
          content.removeChild(b);
          if (content.children.length === 0) {
            content.appendChild(b);
            content.appendChild(n);
            queue.shift();
            nextPage();
            continue;
          }
          nextPage();
          content.appendChild(b);
          content.appendChild(n);
        }
        queue.shift();
      }
    }
    return pages;
  }

  function setProgress(cur, total, text) {
    var pr = $('progress');
    pr.classList.add('on');
    pr.querySelector('.pt').textContent = text || ('PDF 생성 중… ' + cur + ' / ' + total + ' 페이지');
    pr.querySelector('.bar i').style.width = Math.round(cur / total * 100) + '%';
  }

  var last = { url: '', name: '' };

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

  function showError(msg) {
    var box = $('errBox');
    box.textContent = msg;
    box.style.display = 'block';
  }

  function missingStore() {
    return !S.shop || !S.ceo || !S.addr || !S.ps || !S.pe;
  }

  async function generate() {
    if (busy) return;
    var bad = validate();
    if (bad.length) {
      flash(bad[0]);
      if (bad[0].scrollIntoView) bad[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (missingStore()) {
      var ok = window.confirm('매장(갑) 정보가 일부 비어 있습니다.\\n비어 있는 칸은 계약서에 빈칸으로 인쇄됩니다.\\n그대로 진행할까요?');
      if (!ok) { setCfg(true); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    }
    if (!window.jspdf || !window.html2canvas) {
      showError('PDF 생성 모듈을 불러오지 못했습니다. 페이지를 새로고침한 뒤 다시 시도해 주세요.');
      return;
    }
    $('errBox').style.display = 'none';
    busy = true;
    var btn = $('btnSubmit');
    btn.disabled = true;
    var sig1, sig2, sig3, stamp;
    try {
      window.__stage = 'collect';
      sig1 = pad1.dataUrl();
      sig2 = pad2.dataUrl();
      sig3 = pad3.dataUrl();
      stamp = nowStamp();
      window.__stage = 'preload';
      await Promise.all([loadImage(sig1), loadImage(sig2), loadImage(sig3)]);
      window.__stage = 'clone';
      var clone = buildDocClone(sig1, sig2, sig3, stamp);
      window.__stage = 'layout';
      var pages = layout(clone);
      window.__stage = 'layout-done:' + pages.length;
      var total = pages.length;
      pages.forEach(function (p, i) {
        p.querySelector('.pf-num').textContent = (i + 1) + ' / ' + total;
        p.querySelector('.ff-name').textContent = norm(S.name);
      });
      setProgress(0, total, 'PDF 준비 중…');

      var jsPDF = window.jspdf.jsPDF;
      var pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
      pdf.setProperties({
        title: (S.shop ? S.shop + ' ' : '') + '업무위탁계약서 - ' + norm(S.name),
        subject: '미용실 업무위탁계약서 (전자서명본)',
        author: S.shop || '업무위탁계약서',
        creator: '헤엄(@hair_eom) 업무위탁계약서 전자서명'
      });

      for (var i = 0; i < total; i++) {
        window.__stage = 'render:' + (i + 1);
        setProgress(i, total, 'PDF 생성 중… ' + (i + 1) + ' / ' + total + ' 페이지');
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
      setProgress(total, total, 'PDF 저장 중…');

      var blob = pdf.output('blob');
      if (last.url) { try { URL.revokeObjectURL(last.url); } catch (e) {} }
      last.url = URL.createObjectURL(blob);
      last.name = (S.shop ? safeFileName(S.shop) + '_' : '') + '업무위탁계약서_' + (safeFileName(S.name) || '서명자') + '.pdf';

      triggerDownload();

      $('doneStamp').textContent = '서명 완료 일시 : ' + stamp;
      $('doneFile').textContent = last.name + ' · ' + total + '페이지';
      var dc = $('doneCard');
      dc.classList.add('on');
      dc.scrollIntoView({ behavior: 'smooth', block: 'center' });
      $('progress').classList.remove('on');
    } catch (err) {
      window.__lastErr = String((err && err.stack) || err);
      console.error(err);
      $('progress').classList.remove('on');
      showError('PDF 생성 중 문제가 발생했습니다. (' + (window.__stage || '') + ') ' +
        (err && err.message ? err.message : '') +
        ' — 페이지를 새로고침한 뒤 다시 시도하시거나, 아래 "인쇄로 저장"을 이용해 주세요.');
    } finally {
      busy = false;
      btn.disabled = false;
      holder.innerHTML = '';
    }
  }

  $('btnSubmit').addEventListener('click', generate);
  window.__gen = generate;
  $('btnResave').addEventListener('click', triggerDownload);
  $('btnOpen').addEventListener('click', function () {
    if (last.url) window.open(last.url, '_blank');
  });
  $('btnPrint').addEventListener('click', function () { window.print(); });

  /* 지우기 버튼 */
  var padMap = { '1': pad1, '2': pad2, '3': pad3 };
  all('[data-clr]').forEach(function (b) {
    b.addEventListener('click', function () {
      var n = b.getAttribute('data-clr');
      if (padMap[n]) padMap[n].clear();
    });
  });

  /* 카톡 인앱 감지 */
  if (/KAKAOTALK/i.test(navigator.userAgent)) document.body.classList.add('inapp');

  /* 테스트/디버그용 */
  window.__state = S;
})();
