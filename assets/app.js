/* 색담 업무위탁계약서 — 전자서명 페이지 앱
   - 계약서 전문 렌더링 / 乙 성명 실시간 반영
   - 확인인(사전 협의) 서명 패드 + 최종 서명 패드
   - 읽기 전용 A4 PDF 생성(로컬 번들 jsPDF + html2canvas, 외부 요청 없음)
*/
(function () {
  'use strict';

  var C = window.SAEKDAM_CONTRACT;
  var CFG = window.CONTRACT_CONFIG || {};
  var PS = CFG.periodStart || '2026년 11월 25일';
  var PE = CFG.periodEnd || '2027년 11월 25일';
  var COMPANY = CFG.company || '색담(신당점)';
  /* 계약 체결일(계약서 하단 계약일) = 계약기간 시작일 고정값. 서명자가 수정할 수 없다. */
  var CONTRACT_DATE = CFG.contractDate || PS;

  /* ---------------- 유틸 ---------------- */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function fmt(s) {
    return esc(s)
      .replace(/\{\{PS\}\}/g, esc(PS))
      .replace(/\{\{PE\}\}/g, esc(PE))
      .replace(/\{\{NAME\}\}/g, '<span class="fill-name" data-fill="name"></span>');
  }
  function zeropad(n) { return n < 10 ? '0' + n : '' + n; }
  function shortDate(str) {
    var m = /(\d{4})\D+(\d{1,2})\D+(\d{1,2})/.exec(String(str || ''));
    return m ? m[1] + '.' + zeropad(parseInt(m[2], 10)) + '.' + zeropad(parseInt(m[3], 10)) : String(str || '');
  }
  function nowStamp() {
    var d = new Date();
    return d.getFullYear() + '-' + zeropad(d.getMonth() + 1) + '-' + zeropad(d.getDate()) + ' ' +
      zeropad(d.getHours()) + ':' + zeropad(d.getMinutes()) + ':' + zeropad(d.getSeconds()) + ' (KST)';
  }
  function safeFileName(s) {
    return String(s).replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, '').slice(0, 20) || '서명자';
  }
  /* 금액: 숫자만 추출 + 천 단위 콤마 */
  function digitsOf(s) { return String(s == null ? '' : s).replace(/[^0-9]/g, ''); }
  function fmtMoney(v) {
    var d = digitsOf(v);
    return d ? d.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : '';
  }

  /* ---------------- 계약서 렌더링 ---------------- */
  var docEl = document.getElementById('doc');

  function artHtml(a) {
    var h = '<section class="art" data-art="' + esc(a.no) + '">' +
      '<h2 class="art-h"><span class="art-no">[제' + esc(a.no) + '조]</span> ' + esc(a.title) + '</h2><div class="items">';
    a.items.forEach(function (it) {
      var cls = 'item' + (it.sub ? ' sub' : '') + (it.n ? '' : ' plain');
      h += '<p class="' + cls + '">' +
        (it.n ? '<span class="n">' + esc(it.n) + '</span>' : '') +
        '<span class="t">' + fmt(it.t) + '</span></p>';
    });
    return h + '</div></section>';
  }

  function renderDoc() {
    var P = C.preamble;
    var h = '';
    h += '<h1 class="doc-title">업무위탁계약서</h1>';
    h += '<p class="lead clause">' + fmt(P.lead) + '</p>';
    h += '<p class="clause">' + esc(P.intro) + '</p>';
    h += '<p class="next">' + esc(P.next) + '</p>';
    h += '<p class="clause">' + esc(P.body) + '</p>';

    /* 사전 협의 확인인 (서명 1) */
    h += '<div class="confirm-line" data-keep="">' +
      '<div class="cl-top"><b>확인인 : " 乙 "</b><span class="muted">(서명) — 아래 칸에 손가락으로 서명해 주세요</span></div>' +
      '<div class="pad-box" data-padbox="1">' +
      '<canvas id="pad1" aria-label="확인인 서명"></canvas>' +
      '<div class="pad-ph">서명</div>' +
      '</div>' +
      '<div class="pad-foot"><span class="cap">위 &lt;다음&gt; 조항의 내용을 확인하였습니다.</span>' +
      '<span class="pad-msg" data-msg="1">서명해 주세요.</span>' +
      '<button type="button" class="clr" data-clr="1">지우기</button></div>' +
      '</div>';

    C.articles.forEach(function (a) { h += artHtml(a); });

    h += '<div class="sign-block">';
    h += '<p class="closing clause">' + esc(C.closing) + '</p>';
    h += '<div class="date-line">' + esc(CONTRACT_DATE) + '</div>';
    /* 기본급여 (적용기간 6개월) */
    h += '<div class="pay-line"><span class="pay-label">기본급여</span> : ' +
      '<span class="fill-line" data-fill="pay"></span> ' +
      '<span class="pay-period">(적용기간 6개월)</span></div>';

    /* 甲 / 乙 표 */
    h += '<div class="party-grid">' +
      '<div class="party"><h3>甲 (위탁자)</h3><table>' +
      '<tr><th>상호</th><td>' + esc(COMPANY) + '</td></tr>' +
      '<tr><th>대표자</th><td>' + esc(C.partyA.ceo) + '</td></tr>' +
      '<tr><th>소재지</th><td>' + esc(C.partyA.address) + '</td></tr>' +
      '<tr class="sig-row"><th>서명</th><td><div class="party-pad">' +
        '<div class="pad-box party-pad-box" data-padbox="3">' +
        '<canvas id="pad3" aria-label="갑 대표자 서명"></canvas>' +
        '<div class="pad-ph">서명 (선택)</div></div>' +
        '<div class="pad-foot"><span class="cap">선택 사항 · 비어 있어도 저장됩니다.</span>' +
        '<button type="button" class="clr" data-clr="3">지우기</button></div>' +
      '</div></td></tr>' +
      '</table></div>' +
      '<div class="party"><h3>乙 (수탁자)</h3><table>' +
      '<tr><th>성명</th><td><span data-fill="name"></span></td></tr>' +
      '<tr><th>서명</th><td><div class="sig-preview" data-sig="2"><img id="sigPreview2" alt="을 서명"></div></td></tr>' +
      '<tr><th>생년월일</th><td><span data-fill="birth"></span></td></tr>' +
      '<tr><th>연락처</th><td><span data-fill="phone"></span></td></tr>' +
      '<tr><th>주소</th><td><span data-fill="addr"></span></td></tr>' +
      '</table></div>' +
      '</div>' +
      '</div>';

    docEl.innerHTML = h;
  }
  renderDoc();

  /* 계약일 고정 표시(수정 불가) */
  document.querySelectorAll('.fv-date').forEach(function (n) { n.textContent = CONTRACT_DATE; });
  document.querySelectorAll('.fv-period').forEach(function (n) { n.textContent = shortDate(PS); });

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
    /* 터치 기본 동작 차단(스크롤과 서명 충돌 방지) */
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

  var pad1 = new Pad(document.getElementById('pad1'));
  var pad2 = new Pad(document.getElementById('pad2'));
  var pad3 = new Pad(document.getElementById('pad3'));

  var resizeTimer = null;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { pad1.resize(); pad2.resize(); pad3.resize(); }, 220);
  });

  /* ---------------- 입력 ↔ 본문 실시간 연동 ---------------- */
  var f = {
    name: document.getElementById('fName'),
    birth: document.getElementById('fBirth'),
    phone: document.getElementById('fPhone'),
    addr: document.getElementById('fAddr'),
    pay: document.getElementById('fPay')
  };

  function fmtBirth(v) {
    if (!v) return '';
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
    if (!m) return v;
    return m[1] + '년 ' + parseInt(m[2], 10) + '월 ' + parseInt(m[3], 10) + '일';
  }
  function sync() {
    var vals = {
      name: f.name.value.trim(),
      birth: fmtBirth(f.birth.value),
      phone: f.phone.value.trim(),
      addr: f.addr.value.trim(),
      pay: f.pay.value ? fmtMoney(f.pay.value) + '원' : ''
    };
    Object.keys(vals).forEach(function (k) {
      var nodes = docEl.querySelectorAll('[data-fill="' + k + '"]');
      for (var i = 0; i < nodes.length; i++) nodes[i].textContent = vals[k];
    });
    var prev = document.getElementById('sigPreview2');
    if (prev) prev.src = pad2.dataUrl() || '';
    var sp = document.querySelector('[data-sig="2"]');
    if (sp) {
      if (pad2.dirty) sp.classList.add('has-sig'); else sp.classList.remove('has-sig');
    }
  }
  /* 기본급여 입력: 숫자만 허용 + 천 단위 콤마 자동 포맷 (모바일 숫자 키패드) */
  (function bindPayInput() {
    var el = f.pay;
    if (!el) return;
    el.addEventListener('input', function () {
      var caret = el.selectionStart == null ? el.value.length : el.selectionStart;
      var kept = digitsOf(el.value.slice(0, caret)).length;
      var digits = digitsOf(el.value).slice(0, 15);
      if (kept > digits.length) kept = digits.length;
      var pretty = fmtMoney(digits);
      if (pretty !== el.value) el.value = pretty;
      var pos = 0;
      if (kept > 0) {
        var seen = 0;
        for (var i = 0; i < pretty.length; i++) {
          if (/[0-9]/.test(pretty.charAt(i))) seen++;
          if (seen >= kept) { pos = i + 1; break; }
        }
      }
      try { el.setSelectionRange(pos, pos); } catch (e) {}
    });
    el.addEventListener('blur', function () {
      var pretty = fmtMoney(el.value);
      if (pretty !== el.value) el.value = pretty;
    });
  })();

  Object.keys(f).forEach(function (k) {
    f[k].addEventListener('input', function () {
      f[k].closest('.field') && f[k].closest('.field').classList.remove('bad');
      sync();
    });
    f[k].addEventListener('change', sync);
  });
  pad2.onChange = sync;

  sync();

  /* ---------------- 검증 ---------------- */
  function fieldErr(key, msg) {
    var wrap = f[key].closest('.field');
    wrap.classList.add('bad');
    var e = wrap.querySelector('.err');
    if (e && msg) e.textContent = msg;
    return wrap;
  }
  function validate() {
    var bad = [];
    document.querySelectorAll('.field.bad').forEach(function (el) { el.classList.remove('bad'); });
    document.querySelectorAll('.pad-msg.on').forEach(function (el) { el.classList.remove('on'); });
    if (!f.name.value.trim()) bad.push(fieldErr('name', '성명을 입력해 주세요.'));
    if (!f.birth.value) bad.push(fieldErr('birth', '생년월일을 선택해 주세요.'));
    var digits = f.phone.value.replace(/[^0-9]/g, '');
    if (!f.phone.value.trim()) bad.push(fieldErr('phone', '연락처를 입력해 주세요.'));
    else if (digits.length < 9) bad.push(fieldErr('phone', '연락처를 정확히 입력해 주세요.'));
    if (!f.addr.value.trim()) bad.push(fieldErr('addr', '주소를 입력해 주세요.'));
    if (!pad1.dirty) {
      bad.push(document.querySelector('[data-padbox="1"]'));
      var m1 = document.querySelector('[data-msg="1"]');
      if (m1) m1.classList.add('on');
    }
    if (!pad2.dirty) {
      bad.push(document.getElementById('pad2').parentNode);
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
  var holder = document.getElementById('pdfHolder');
  var PAGE_W = 794, PAGE_H = 1123, PAD_X = 56, HEAD = 54, FOOT = 46;
  var busy = false;

  function createPage() {
    var p = document.createElement('div');
    p.className = 'pdf-page';
    p.style.width = PAGE_W + 'px';
    p.style.height = PAGE_H + 'px';
    p.innerHTML =
      '<div class="pdf-head"><span class="h-l">업무위탁계약서</span>' +
      '<span class="h-r">' + esc(COMPANY) + ' · ' + esc(PS) + ' ~ ' + esc(PE) + '</span></div>' +
      '<div class="pdf-content"></div>' +
      '<div class="pdf-foot"><span class="f-l">乙 <span class="ff-name"></span></span>' +
      '<span class="f-r"><span class="pf-num"></span></span></div>';
    holder.appendChild(p);
    return p;
  }

  function buildDocClone(info, sig1, sig2, sig3, stamp) {
    var clone = docEl.cloneNode(true);
    clone.removeAttribute('id');
    clone.classList.add('pdfdoc');
    clone.querySelectorAll('[id]').forEach(function (n) { n.removeAttribute('id'); });

    /* 실시간 반영값 확정 */
    var fills = {
      name: info.name, birth: info.birth, phone: info.phone, addr: info.addr, pay: info.pay
    };
    clone.querySelectorAll('[data-fill]').forEach(function (n) {
      n.textContent = fills[n.getAttribute('data-fill')] || '';
      if (!n.textContent) n.textContent = ' ';
    });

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
    /* 甲 대표자 서명(선택) — 있으면 서명 이미지, 없으면 (서명) 표기 유지 */
    var padA = clone.querySelector('[data-padbox="3"]');
    if (padA) {
      var aHost = padA.parentNode; /* .party-pad */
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

    /* 화면용 안내 문구는 인쇄물에서 제거 */
    var muted = clone.querySelector('.confirm-line .cl-top .muted');
    if (muted) muted.textContent = '(서명)';
    /* 지우기 버튼/안내문 제거 */
    clone.querySelectorAll('.clr, .pad-ph, .pad-foot .cap').forEach(function (n) { n.remove(); });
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
      '계약기간 : ' + esc(PS) + ' ~ ' + esc(PE);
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

  /* 조문을 제목 + 각 항 단위로 펼져 페이지를 더 촘촘하게 채운다 */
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
          /* 한 장을 넘는 단일 블록 — 나눌 수 있으면 나누고, 아니면 그대로 둔다 */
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
      /* 제목은 다음 항과 함께 있어야 함 */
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
    var pr = document.getElementById('progress');
    pr.classList.add('on');
    pr.querySelector('.pt').textContent = text || ('PDF 생성 중… ' + cur + ' / ' + total + ' 페이지');
    pr.querySelector('.bar i').style.width = Math.round(cur / total * 100) + '%';
  }

  function collect() {
    return {
      name: f.name.value.trim(),
      birth: f.birth.value ? fmtBirth(f.birth.value) : '',
      birthRaw: f.birth.value,
      phone: f.phone.value.trim(),
      addr: f.addr.value.trim(),
      pay: f.pay.value ? fmtMoney(f.pay.value) + '원' : '',
      stamp: nowStamp()
    };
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
    var box = document.getElementById('errBox');
    box.textContent = msg;
    box.style.display = 'block';
  }

  async function generate() {
    if (busy) return;
    var bad = validate();
    if (bad.length) {
      flash(bad[0]);
      if (bad[0].scrollIntoView) bad[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (!window.jspdf || !window.html2canvas) {
      showError('PDF 생성 모듈을 불러오지 못했습니다. 페이지를 새로고침한 뒤 다시 시도해 주세요.');
      return;
    }
    document.getElementById('errBox').style.display = 'none';
    busy = true;
    var btn = document.getElementById('btnSubmit');
    btn.disabled = true;
    var info, sig1, sig2, sig3;
    try {
      window.__stage = 'collect';
      info = collect();
      sig1 = pad1.dataUrl();
      sig2 = pad2.dataUrl();
      sig3 = pad3.dataUrl();
      window.__stage = 'preload';
      await Promise.all([loadImage(sig1), loadImage(sig2), loadImage(sig3)]);
      window.__stage = 'clone';
      var clone = buildDocClone(info, sig1, sig2, sig3, info.stamp);
      window.__stage = 'layout';
      var pages = layout(clone);
      window.__stage = 'layout-done:' + pages.length;
      var total = pages.length;
      pages.forEach(function (p, i) {
        p.querySelector('.pf-num').textContent = (i + 1) + ' / ' + total;
        p.querySelector('.ff-name').textContent = info.name;
      });
      setProgress(0, total, 'PDF 준비 중…');

      var jsPDF = window.jspdf.jsPDF;
      var pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
      pdf.setProperties({
        title: '색담 업무위탁계약서 - ' + info.name,
        subject: '업무위탁계약서 (전자서명본)',
        author: COMPANY,
        creator: '색담 업무위탁계약서 전자서명'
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
      last.name = '색담_업무위탁계약서_' + safeFileName(info.name) + '.pdf';

      triggerDownload();

      /* 완료 화면 */
      document.getElementById('doneStamp').textContent = '서명 완료 일시 : ' + info.stamp;
      document.getElementById('doneFile').textContent = last.name + ' · ' + total + '페이지';
      var dc = document.getElementById('doneCard');
      dc.classList.add('on');
      dc.scrollIntoView({ behavior: 'smooth', block: 'center' });
      document.getElementById('progress').classList.remove('on');
    } catch (err) {
      window.__lastErr = String((err && err.stack) || err);
      console.error(err);
      document.getElementById('progress').classList.remove('on');
      showError('PDF 생성 중 문제가 발생했습니다. (' + (window.__stage || '') + ') ' +
        (err && err.message ? err.message : '') +
        ' — 페이지를 새로고침한 뒤 다시 시도하시거나, 아래 "인쇄로 저장"을 이용해 주세요.');
    } finally {
      busy = false;
      btn.disabled = false;
      holder.innerHTML = '';
    }
  }

  document.getElementById('btnSubmit').addEventListener('click', generate);
  window.__gen = generate;
  document.getElementById('btnResave').addEventListener('click', triggerDownload);
  document.getElementById('btnOpen').addEventListener('click', function () {
    if (last.url) window.open(last.url, '_blank');
  });
  document.getElementById('btnPrint').addEventListener('click', function () { window.print(); });

  var padMap = { '1': pad1, '2': pad2, '3': pad3 };
  document.querySelectorAll('[data-clr]').forEach(function (b) {
    b.addEventListener('click', function () {
      var n = b.getAttribute('data-clr');
      if (padMap[n]) padMap[n].clear();
    });
  });

  /* 카톡 인앱 감지 */
  if (/KAKAOTALK/i.test(navigator.userAgent)) document.body.classList.add('inapp');
})();
