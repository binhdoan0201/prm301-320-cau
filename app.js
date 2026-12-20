/* Ôn thi PRM301 – ứng dụng trắc nghiệm chạy hoàn toàn trên trình duyệt.
   Không cần build. Dữ liệu nạp từ questions.js (window.QUIZ_DATA). */
(function () {
  'use strict';

  var view = document.getElementById('view');
  var DATA = window.QUIZ_DATA;
  if (!DATA || !Array.isArray(DATA.questions) || !DATA.questions.length) {
    view.innerHTML = '<div class="card">Không tải được dữ liệu câu hỏi (questions.js).</div>';
    return;
  }

  var LET = 'ABCDEFGH';
  var TOPICS = DATA.topics || {};
  var QS = DATA.questions.map(normQ);
  var BYID = new Map(QS.map(function (q) { return [q.id, q]; }));
  var N = QS.length;

  function normQ(q) {
    var o = Object.assign({}, q);
    if (!Array.isArray(o.ans)) o.ans = [o.ans];
    if (!o.type) o.type = o.ans.length > 1 ? 'multi' : 'single';
    if (o.type === 'truefalse' && (!o.opts || !o.opts.length)) o.opts = ['Đúng', 'Sai'];
    o.opts = o.opts || [];
    return o;
  }

  /* ---------- Tiện ích ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  // Escape trước, rồi mới đổi **x** thành <b>x</b>
  function fmt(s) { return esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>'); }
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function norm(s) {
    return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/đ/g, 'd').replace(/Đ/g, 'd').toLowerCase().replace(/\*\*/g, '');
  }
  function topicName(k) { return TOPICS[k] || k || ''; }
  function sameSet(a, b) {
    if (a.length !== b.length) return false;
    return a.every(function (x) { return b.indexOf(x) >= 0; });
  }
  function isCorrect(q, chosen) { return !!chosen && chosen.length > 0 && sameSet(chosen, q.ans); }
  function num(x) { return String(Math.round(x * 100) / 100).replace('.', ','); }
  function pct(a, b) { return b ? Math.round(a / b * 100) : 0; }
  function clock(sec) {
    sec = Math.max(0, Math.round(sec));
    var h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
    var mm = (h ? String(m).padStart(2, '0') : String(m)), ss = String(s).padStart(2, '0');
    return (h ? h + ':' : '') + mm + ':' + ss;
  }
  function dateStr(t) {
    var d = new Date(t);
    return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + ' ' +
      String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }
  function $(sel, root) { return (root || document).querySelector(sel); }

  /* ---------- Lưu trữ (an toàn khi localStorage bị chặn) ---------- */
  var KEY = 'quiz-prm301-v1';
  function defaults() {
    return {
      prog: {}, stars: [], history: [], exam: null, lastResult: null,
      settings: { shuffleQ: false, shuffleA: true, filter: 'all', topic: 'p1', lastId: null,
        exam: { scope: 'all', count: 80, time: 90, shuffleA: true } }
    };
  }
  function load() {
    var d = defaults();
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return d;
      var o = JSON.parse(raw) || {};
      var st = Object.assign({}, d.settings, o.settings || {});
      st.exam = Object.assign({}, d.settings.exam, (o.settings || {}).exam || {});
      return Object.assign(d, o, { settings: st });
    } catch (e) { return d; }
  }
  var S = load();
  var storageWarned = false;
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); }
    catch (e) {
      if (!storageWarned) { storageWarned = true; toast('Trình duyệt không cho lưu: tiến độ chỉ giữ đến khi đóng trang.'); }
    }
  }
  function isStar(id) { return S.stars.indexOf(id) >= 0; }
  function toggleStar(id) {
    var i = S.stars.indexOf(id);
    if (i >= 0) S.stars.splice(i, 1); else S.stars.push(id);
    save();
  }
  function record(id, chosen, ok) {
    var p = S.prog[id] || { n: 0 };
    p.n += 1; p.ok = ok; p.c = chosen; p.t = Date.now();
    S.prog[id] = p;
  }

  /* ---------- Hộp xác nhận + thông báo ---------- */
  var modal = $('#modal'), modalPrev = null, modalResolve = null;
  function confirmBox(title, msg, yes, no) {
    return new Promise(function (res) {
      modalPrev = document.activeElement;
      $('#modal-title').textContent = title;
      $('#modal-msg').textContent = msg;
      $('#modal-yes').textContent = yes || 'Đồng ý';
      $('#modal-no').textContent = no || 'Huỷ';
      modal.hidden = false;
      modalResolve = res;
      $('#modal-yes').focus();
    });
  }
  function closeModal(v) {
    if (modal.hidden) return;
    modal.hidden = true;
    var r = modalResolve; modalResolve = null;
    if (modalPrev && modalPrev.focus && document.contains(modalPrev)) modalPrev.focus();
    if (r) r(v);
  }
  $('#modal-yes').addEventListener('click', function () { closeModal(true); });
  $('#modal-no').addEventListener('click', function () { closeModal(false); });
  modal.addEventListener('click', function (e) { if (e.target === modal) closeModal(false); });
  modal.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { e.preventDefault(); closeModal(false); }
    if (e.key === 'Tab') { // giữ focus trong hộp
      var y = $('#modal-yes'), n = $('#modal-no');
      if (e.shiftKey && document.activeElement === n) { e.preventDefault(); y.focus(); }
      else if (!e.shiftKey && document.activeElement === y) { e.preventDefault(); n.focus(); }
    }
  });
  var toastEl = $('#toast'), toastT = 0;
  function toast(msg) {
    toastEl.textContent = msg; toastEl.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(function () { toastEl.hidden = true; }, 2600);
  }

  /* ---------- Thành phần dùng chung ---------- */
  function permFor(q, store, on) {
    if (!store[q.id]) {
      var idx = q.opts.map(function (_, i) { return i; });
      if (on && q.type !== 'truefalse') shuffle(idx);
      store[q.id] = idx;
    }
    return store[q.id];
  }
  function isShuffled(perm) { return perm.some(function (v, i) { return v !== i; }); }

  // o: { chosen: [...], reveal: bool, disabled: bool }
  function optsHTML(q, perm, o) {
    var chosen = o.chosen || [], sh = isShuffled(perm);
    var html = perm.map(function (orig, pos) {
      var cls = 'opt', isC = q.ans.indexOf(orig) >= 0, isSel = chosen.indexOf(orig) >= 0;
      if (o.reveal) { if (isC) cls += ' ok'; else if (isSel) cls += ' bad'; }
      else if (isSel) cls += ' sel';
      var mark = o.reveal ? (isC ? ' – đáp án đúng' : (isSel ? ' – bạn chọn, sai' : '')) : '';
      return '<button type="button" class="' + cls + '" data-o="' + orig + '"' +
        (o.disabled ? ' disabled' : '') + ' aria-pressed="' + isSel + '">' +
        '<span class="k">' + LET[pos] + '</span><span class="tx">' + fmt(q.opts[orig]) +
        '<span class="sr">' + mark + '</span></span>' +
        (o.reveal && sh ? '<span class="orig">gốc ' + LET[orig] + '</span>' : '') + '</button>';
    }).join('');
    return '<div class="opts' + (q.type === 'truefalse' ? ' tf' : '') + '" role="group" aria-label="Các phương án">' + html + '</div>';
  }
  function feedbackHTML(q, perm, chosen) {
    var ok = isCorrect(q, chosen), sh = isShuffled(perm);
    var right = q.ans.map(function (a) {
      return LET[perm.indexOf(a)] + (sh ? ' (gốc ' + LET[a] + ')' : '');
    }).join(', ');
    var h = '<div class="fb" role="status"><div class="verdict ' + (ok ? 'ok' : 'bad') + '">' +
      (ok ? 'Chính xác' : (chosen && chosen.length ? 'Chưa đúng' : 'Chưa trả lời')) + ' – đáp án là ' + right + '</div>';
    if (q.exp) h += '<p>' + fmt(q.exp) + '</p>';
    if (q.wrong) h += '<p><b>Loại trừ:</b> ' + fmt(q.wrong) + '</p>';
    if (q.tip) h += '<p class="tip">Mẹo: ' + fmt(q.tip) + '</p>';
    if (sh) h += '<p class="note">Lời giải ghi chữ cái theo thứ tự gốc (xem nhãn “gốc” ở mỗi phương án).</p>';
    if (q.ref) h += '<p class="sref">Xem ' + esc(q.ref) + ' · Mã ' + esc(q.key || q.id) + '</p>';
    return h + '</div>';
  }
  function metaHTML(q, label) {
    return '<span class="qnum">' + esc(label) + '</span><span class="tag">' + esc(topicName(q.topic)) + '</span>' +
      (q.level ? '<span class="tag">' + esc(q.level) + '</span>' : '') +
      (q.scenario ? '<span class="tag sc">Tình huống</span>' : '') +
      (q.type === 'multi' ? '<span class="tag">Chọn nhiều</span>' : '');
  }
  // Chia luyện tập thành 6 phần theo thứ tự câu 1–320: 5 phần × 50 câu, phần cuối là phần còn lại (70 câu) để ôn tập
  var PARTS = (function () {
    var out = [], size = 50, n = 6;
    for (var i = 0; i < n; i++) {
      var from = i * size, to = i === n - 1 ? QS.length : Math.min(QS.length, from + size);
      if (from >= to) break;
      out.push({ key: 'p' + (i + 1), name: 'Phần ' + (i + 1), from: from, to: to,
        ids: QS.slice(from, to).map(function (q) { return q.id; }) });
    }
    return out;
  })();
  var PART_OF = {};
  PARTS.forEach(function (pt) { pt.ids.forEach(function (id) { PART_OF[id] = pt.key; }); });
  function inScope(q, sc) {
    if (!sc || sc === 'all') return true;
    if (/^p\d+$/.test(sc)) return PART_OF[q.id] === sc;
    return q.topic === sc;
  }
  function partLabel(pt) {
    var d = pt.ids.filter(function (id) { return S.prog[id]; }).length;
    return pt.name + ' · câu ' + (pt.from + 1) + '–' + pt.to + (pt.key === PARTS[PARTS.length - 1].key ? ' (ôn tập)' : '') +
      ' · đã làm ' + d + '/' + pt.ids.length;
  }
  function scopeOptions(sel) { // luyện tập: theo phần (chính) hoặc theo chủ đề
    return '<option value="all"' + (sel === 'all' ? ' selected' : '') + '>Tất cả ' + N + ' câu</option>' +
      '<optgroup label="Theo phần">' + PARTS.map(function (pt) {
        return '<option value="' + pt.key + '"' + (sel === pt.key ? ' selected' : '') + '>' + esc(partLabel(pt)) + '</option>';
      }).join('') + '</optgroup><optgroup label="Theo chủ đề">' + topicOptions(sel, false) + '</optgroup>';
  }
  function topicOptions(sel, withAll) {
    var h = withAll ? '<option value="all"' + (sel === 'all' ? ' selected' : '') + '>Tất cả chủ đề</option>' : '';
    Object.keys(TOPICS).forEach(function (k) {
      var c = QS.filter(function (q) { return q.topic === k; }).length;
      h += '<option value="' + esc(k) + '"' + (sel === k ? ' selected' : '') + '>' + esc(TOPICS[k]) + ' (' + c + ')</option>';
    });
    return h;
  }
  function dotStatus(id) {
    var p = S.prog[id];
    return (p ? (p.ok ? ' ok' : ' bad') : '') + (isStar(id) ? ' st' : '');
  }
  function legendHTML() {
    return '<div class="legend"><span><i class="ok"></i>Đúng</span><span><i class="bad"></i>Sai</span>' +
      '<span><i></i>Chưa làm</span><span><i class="st"></i>Đánh dấu</span></div>';
  }

  /* ---------- Bàn phím ---------- */
  var keyHandler = null;
  document.addEventListener('keydown', function (e) {
    if (!modal.hidden || !keyHandler || e.ctrlKey || e.metaKey || e.altKey) return;
    var t = e.target, tag = t && t.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    var k = e.key, pos = -1;
    if (/^[a-dA-D]$/.test(k)) pos = k.toUpperCase().charCodeAt(0) - 65;
    else if (/^[1-4]$/.test(k)) pos = +k - 1;
    if (pos >= 0) { e.preventDefault(); keyHandler({ pick: pos }); }
    else if (k === 'ArrowLeft') { e.preventDefault(); keyHandler({ nav: -1 }); }
    else if (k === 'ArrowRight') { e.preventDefault(); keyHandler({ nav: 1 }); }
    else if (k === 'Enter' && tag !== 'BUTTON') { keyHandler({ enter: true }); }
  });

  /* ================= LUYỆN TẬP ================= */
  var P = { list: [], i: 0, perm: {}, done: {}, sel: {}, custom: null, dirty: true };

  function passFilter(id, f) {
    if (f === 'wrong') return !!S.prog[id] && !S.prog[id].ok;
    if (f === 'star') return isStar(id);
    if (f === 'new') return !S.prog[id];
    return true;
  }
  function buildList() {
    var st = S.settings, ids;
    if (st.filter === 'custom' && P.custom) ids = P.custom.slice();
    else {
      if (st.filter === 'custom') st.filter = 'all';
      ids = QS.filter(function (q) {
        return inScope(q, st.topic) && passFilter(q.id, st.filter);
      }).map(function (q) { return q.id; });
    }
    if (st.shuffleQ) shuffle(ids);
    P.list = ids;
    var i = ids.indexOf(st.lastId);
    P.i = i >= 0 && !st.shuffleQ ? i : 0;
    P.dirty = false;
  }

  var pendingJump = null; // câu cần mở khi chạm chấm ở tab Tiến độ
  function partCards(sel) {
    var cards = [{ key: 'all', name: 'Cả bộ', from: 0, to: N, ids: QS.map(function (q) { return q.id; }) }].concat(PARTS);
    return '<div class="parts" role="group" aria-label="Chọn phần luyện tập">' + cards.map(function (pt) {
      var c = pt.ids.filter(function (id) { return S.prog[id] && S.prog[id].ok; }).length;
      var last = pt.key === PARTS[PARTS.length - 1].key;
      return '<button type="button" class="part' + (sel === pt.key ? ' on' : '') + '" data-scope="' + pt.key + '" aria-pressed="' + (sel === pt.key) + '"' +
        (last ? ' title="Phần ôn tập"' : '') + '><b>' + esc(pt.name) + '</b><small>Câu ' + (pt.from + 1) + '–' + pt.to + '</small><small>' +
        c + '/' + pt.ids.length + ' đúng</small></button>';
    }).join('') + '</div>';
  }
  function renderPractice(jumpId) {
    var st = S.settings;
    if (jumpId != null && BYID.has(jumpId)) {
      if (P.dirty) buildList();
      if (P.list.indexOf(jumpId) < 0) { st.filter = 'all'; st.topic = 'all'; P.custom = null; buildList(); }
      P.i = P.list.indexOf(jumpId);
    } else if (P.dirty) buildList();

    var f = st.filter, isTopic = !!TOPICS[st.topic];
    view.innerHTML =
      '<div class="layout"><aside aria-label="Bảng câu">' +
      '<div class="panel"><h3>Bảng câu <small id="p-count"></small></h3><div class="dots" id="p-dots"></div>' + legendHTML() + '</div>' +
      '<div class="panel"><h3>Tiến độ phạm vi này</h3><div class="stats" id="p-stats"></div></div></aside>' +
      '<section>' + (f === 'custom' ? '' : partCards(isTopic ? '' : st.topic)) +
      '<div class="bar">' +
      '<label class="sr" for="p-filter">Lọc câu</label><select id="p-filter">' +
      [['all', 'Tất cả câu'], ['wrong', 'Câu làm sai'], ['star', 'Câu đã đánh dấu'], ['new', 'Câu chưa làm']]
        .concat(P.custom ? [['custom', 'Câu sai của đề vừa thi']] : [])
        .map(function (o) { return '<option value="' + o[0] + '"' + (f === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') +
      '</select>' +
      '<label class="sr" for="p-topic">Chủ đề</label><select id="p-topic"' + (f === 'custom' ? ' disabled' : '') + '>' +
      '<option value="all"' + (isTopic ? '' : ' selected') + '>Mọi chủ đề</option>' + topicOptions(st.topic, false) + '</select>' +
      '<button type="button" class="chip" id="p-sq" aria-pressed="' + !!st.shuffleQ + '">' + (st.shuffleQ ? '✓ ' : '') + 'Đảo thứ tự câu</button>' +
      '<button type="button" class="chip" id="p-sa" aria-pressed="' + !!st.shuffleA + '">' + (st.shuffleA ? '✓ ' : '') + 'Đảo đáp án</button>' +
      '</div><div class="card" id="p-card"></div></section></div>';

    view.querySelectorAll('.part[data-scope]').forEach(function (b) {
      b.addEventListener('click', function () {
        st.topic = b.getAttribute('data-scope'); st.lastId = null; P.dirty = true; save(); renderPractice();
      });
    });
    $('#p-filter').addEventListener('change', function (e) {
      st.filter = e.target.value; if (st.filter !== 'custom') P.custom = null;
      P.dirty = true; save(); renderPractice();
    });
    $('#p-topic').addEventListener('change', function (e) { st.topic = e.target.value; P.dirty = true; save(); renderPractice(); });
    $('#p-sq').addEventListener('click', function () {
      st.shuffleQ = !st.shuffleQ; save(); setChip(this, st.shuffleQ, 'Đảo thứ tự câu');
      var cur = P.list[P.i]; buildList(); P.i = Math.max(0, P.list.indexOf(cur)); drawPractice();
    });
    $('#p-sa').addEventListener('click', function () {
      st.shuffleA = !st.shuffleA; save(); setChip(this, st.shuffleA, 'Đảo đáp án'); P.perm = {}; drawPractice();
    });
    view.addEventListener('click', onPracticeDot);
    keyHandler = practiceKey;
    drawPractice();
  }
  function setChip(b, on, text) { b.setAttribute('aria-pressed', String(on)); b.textContent = (on ? '✓ ' : '') + text; }
  function onPracticeDot(e) {
    var b = e.target.closest && e.target.closest('.dot[data-i]');
    if (!b) return;
    P.i = +b.getAttribute('data-i'); drawPractice(true);
  }
  function drawDots() {
    var h = P.list.map(function (id, i) {
      return '<button type="button" class="dot' + dotStatus(id) + (i === P.i ? ' cur' : '') + '" data-i="' + i +
        '" aria-label="Câu ' + (i + 1) + '"' + (i === P.i ? ' aria-current="true"' : '') + '>' + (i + 1) + '</button>';
    }).join('');
    var el = $('#p-dots'); if (el) el.innerHTML = h;
    var c = $('#p-count'); if (c) c.textContent = P.list.length + ' câu · chạm để mở';
    var stt = $('#p-stats');
    if (stt) {
      var d = 0, ok = 0, st = 0;
      P.list.forEach(function (id) { if (S.prog[id]) { d++; if (S.prog[id].ok) ok++; } if (isStar(id)) st++; });
      stt.innerHTML = '<div class="stat"><b>' + d + '/' + P.list.length + '</b>đã làm</div>' +
        '<div class="stat"><b>' + pct(ok, d) + '%</b>đúng ở lần gần nhất</div>' +
        '<div class="stat"><b>' + (d - ok) + '</b>câu đang sai</div><div class="stat"><b>' + st + '</b>câu đánh dấu</div>';
    }
  }
  function drawPractice(scrollTop) {
    var card = $('#p-card');
    if (!card) return;
    drawDots();
    if (!P.list.length) {
      card.innerHTML = '<h2>Không có câu nào</h2><p class="muted">Bộ lọc hiện tại chưa có câu. Hãy chọn “Tất cả câu”, phần khác hoặc chủ đề khác.</p>';
      return;
    }
    if (P.i >= P.list.length) P.i = P.list.length - 1;
    var id = P.list[P.i], q = BYID.get(id), perm = permFor(q, P.perm, S.settings.shuffleA);
    var done = P.done[id], pend = P.sel[id] || [], star = isStar(id);
    S.settings.lastId = id; save();
    card.innerHTML =
      '<div class="qmeta">' + metaHTML(q, 'Câu ' + (P.i + 1)) + '<span class="qkey">' + esc(q.key || '') + '</span>' +
      '<button type="button" class="mkbtn" id="p-star" aria-pressed="' + star + '">' + (star ? '★ Đã đánh dấu' : '☆ Đánh dấu') + '</button></div>' +
      '<div class="qtext">' + fmt(q.q) + '</div>' +
      optsHTML(q, perm, { chosen: done || pend, reveal: !!done, disabled: !!done }) +
      (q.type === 'multi' && !done ? '<div class="row" style="margin-top:12px"><button type="button" class="btn pri" id="p-check"' +
        (pend.length ? '' : ' disabled') + '>Kiểm tra</button></div>' : '') +
      (done ? feedbackHTML(q, perm, done) : '') +
      '<div class="navrow"><button type="button" class="btn" id="p-prev"' + (P.i ? '' : ' disabled') + '>‹ Trước</button>' +
      '<span class="pos">' + (P.i + 1) + ' / ' + P.list.length + '</span><span class="grow"></span>' +
      '<button type="button" class="btn pri" id="p-next"' + (P.i < P.list.length - 1 ? '' : ' disabled') + '>Câu tiếp ›</button></div>' +
      '<p class="kbd">Phím tắt: A–D hoặc 1–4 để chọn · ← → để chuyển câu.</p>';

    card.querySelectorAll('.opt').forEach(function (b) {
      b.addEventListener('click', function () { practicePick(+b.getAttribute('data-o')); });
    });
    $('#p-star').addEventListener('click', function () { toggleStar(id); drawPractice(); $('#p-star').focus(); });
    $('#p-prev').addEventListener('click', function () { practiceNav(-1); });
    $('#p-next').addEventListener('click', function () { practiceNav(1); });
    var chk = $('#p-check'); if (chk) chk.addEventListener('click', practiceCheck);
    if (scrollTop) card.scrollIntoView({ block: 'start' });
  }
  function practicePick(orig) {
    var id = P.list[P.i], q = BYID.get(id);
    if (!q || P.done[id]) return;
    if (q.type === 'multi') {
      var s = P.sel[id] || (P.sel[id] = []), k = s.indexOf(orig);
      if (k >= 0) s.splice(k, 1); else s.push(orig);
      drawPractice();
      var b = $('#p-card .opt[data-o="' + orig + '"]'); if (b) b.focus();
      return;
    }
    commitPractice([orig]);
  }
  function practiceCheck() {
    var id = P.list[P.i];
    if ((P.sel[id] || []).length) commitPractice(P.sel[id].slice());
  }
  function commitPractice(chosen) {
    var id = P.list[P.i], q = BYID.get(id);
    P.done[id] = chosen;
    record(id, chosen, isCorrect(q, chosen)); save();
    drawPractice();
    var fb = $('#p-card .fb');
    if (fb && window.innerWidth < 960) fb.scrollIntoView({ block: 'nearest' }); // chỉ cuộn trên điện thoại
    var nx = $('#p-next'); if (nx && !nx.disabled) nx.focus();
  }
  function practiceNav(d) {
    var j = P.i + d;
    if (j < 0 || j >= P.list.length) return;
    P.i = j; drawPractice(true);
  }
  function practiceKey(k) {
    if (k.nav) return practiceNav(k.nav);
    var id = P.list[P.i], q = BYID.get(id);
    if (!q) return;
    if (k.enter) { if (q.type === 'multi') practiceCheck(); return; }
    var perm = permFor(q, P.perm, S.settings.shuffleA);
    if (k.pick < perm.length) practicePick(perm[k.pick]);
  }

  /* ================= THI THỬ ================= */
  var timerId = 0, examView = null; // examView: null | {mode:'result'|'review', wrongOnly}
  function clearTimer() { if (timerId) { clearInterval(timerId); timerId = 0; } }

  function renderExam() {
    var E = S.exam;
    if (E) {
      if (E.limit && Date.now() - E.start >= E.limit * 1000) { submitExam(true); return; }
      return drawExam();
    }
    if (examView && S.lastResult) return examView.mode === 'review' ? drawReview() : drawResult();
    drawSetup();
  }

  function chipGroup(name, items, val) {
    return '<div class="chips" role="radiogroup">' + items.map(function (it) {
      return '<label><input type="radio" name="' + name + '" value="' + it[0] + '"' + (String(val) === String(it[0]) ? ' checked' : '') +
        '><span>' + it[1] + '</span></label>';
    }).join('') + '</div>';
  }
  function drawSetup() {
    var ex = S.settings.exam, r = S.lastResult;
    view.innerHTML =
      (r ? '<div class="card"><div class="row"><div><b>Lần thi gần nhất:</b> ' + num(r.score) + '/10 · ' + r.correct + '/' + r.total +
        ' câu đúng</div><span class="spacer"></span><button type="button" class="btn" id="x-last">Xem lại kết quả</button></div></div>' : '') +
      '<div class="card setup"><div><h2>Tạo đề thi thử</h2><p class="muted" style="margin:0">Câu hỏi được rút ngẫu nhiên. ' +
      'Đáp án và giải thích hiện sau khi nộp bài. Đề thi thật gồm 80 câu.</p></div>' +
      '<div class="field"><span>Phạm vi</span><label class="sr" for="x-scope">Phạm vi</label><select id="x-scope">' +
      '<option value="all"' + (ex.scope === 'all' ? ' selected' : '') + '>Toàn bộ ' + N + ' câu</option>' + topicOptions(ex.scope, false) + '</select></div>' +
      '<div class="field"><span>Số câu</span>' + chipGroup('x-count', [[20, '20 câu'], [40, '40 câu'], [60, '60 câu'], [80, '80 câu · như đề thật'], [0, 'Tất cả']], ex.count) +
      '<small class="muted" id="x-note"></small></div>' +
      '<div class="field"><span>Thời gian</span>' + chipGroup('x-time', [[15, '15 phút'], [30, '30 phút'], [45, '45 phút'], [60, '60 phút'], [90, '90 phút'], [0, 'Không giới hạn']], ex.time) + '</div>' +
      '<label class="check"><input type="checkbox" id="x-sa"' + (ex.shuffleA ? ' checked' : '') + '> Đảo thứ tự đáp án A–D</label>' +
      '<div><button type="button" class="btn pri" id="x-start">Bắt đầu</button></div></div>';

    function pool() { var sc = $('#x-scope').value; return QS.filter(function (q) { return sc === 'all' || q.topic === sc; }); }
    function note() {
      var n = pool().length, c = +view.querySelector('input[name="x-count"]:checked').value;
      $('#x-note').textContent = c && c > n ? 'Phạm vi này chỉ có ' + n + ' câu – đề sẽ gồm ' + n + ' câu.' : '';
      $('#x-start').textContent = 'Bắt đầu – ' + (c ? Math.min(c, n) : n) + ' câu';
    }
    ['x-count', 'x-time'].forEach(function (n) { // giá trị đã lưu không còn trong danh sách → chọn mục đầu
      if (!view.querySelector('input[name="' + n + '"]:checked')) view.querySelector('input[name="' + n + '"]').checked = true;
    });
    note();
    view.querySelectorAll('input[name="x-count"]').forEach(function (i) { i.addEventListener('change', note); });
    $('#x-scope').addEventListener('change', note);
    var last = $('#x-last'); if (last) last.addEventListener('click', function () { examView = { mode: 'result' }; renderExam(); });
    $('#x-start').addEventListener('click', function () {
      ex.scope = $('#x-scope').value;
      ex.count = +view.querySelector('input[name="x-count"]:checked').value;
      ex.time = +view.querySelector('input[name="x-time"]:checked').value;
      ex.shuffleA = $('#x-sa').checked;
      var ids = shuffle(pool().map(function (q) { return q.id; }));
      if (ex.count) ids = ids.slice(0, ex.count);
      var perms = {};
      ids.forEach(function (id) { permFor(BYID.get(id), perms, ex.shuffleA); });
      S.exam = { ids: ids, perms: perms, ans: {}, start: Date.now(), limit: ex.time * 60, cur: 0, scope: ex.scope };
      save(); examView = null; renderExam(); window.scrollTo(0, 0);
    });
    keyHandler = null;
  }

  function drawExam() {
    view.innerHTML =
      '<div class="exambar"><span class="timer" id="x-timer" aria-live="off"></span>' +
      '<div class="bar" aria-hidden="true"><div id="x-bar"></div></div><span class="pos" id="x-done"></span>' +
      '<button type="button" class="btn dark" id="x-submit">Nộp bài</button></div>' +
      '<div class="layout"><aside aria-label="Bảng câu hỏi"><div class="panel"><h3>Bảng câu <small>chạm để chuyển</small></h3>' +
      '<div class="dots" id="x-dots"></div><div class="legend"><span><i style="background:var(--ink);border-color:var(--ink)"></i>Đã làm</span><span><i></i>Chưa làm</span></div>' +
      '<button type="button" class="link" id="x-quit">Huỷ bài thi</button></div></aside>' +
      '<section><div class="card" id="x-card"></div></section></div>';
    $('#x-submit').addEventListener('click', function () { submitExam(false); });
    $('#x-quit').addEventListener('click', function () {
      confirmBox('Huỷ bài thi?', 'Bài đang làm sẽ bị bỏ, không tính điểm.', 'Huỷ bài', 'Làm tiếp').then(function (y) {
        if (y) { S.exam = null; save(); clearTimer(); renderExam(); }
      });
    });
    view.addEventListener('click', onExamDot);
    keyHandler = examKey;
    drawExamQ();
    tick();
    clearTimer(); timerId = setInterval(tick, 1000);
  }
  function onExamDot(e) {
    var b = e.target.closest && e.target.closest('.dot[data-x]');
    if (b && S.exam) { S.exam.cur = +b.getAttribute('data-x'); save(); drawExamQ(true); }
  }
  function tick() {
    var E = S.exam, el = $('#x-timer');
    if (!E || !el) { clearTimer(); return; }
    var used = (Date.now() - E.start) / 1000;
    if (E.limit) {
      var left = E.limit - used;
      el.textContent = '⏱ ' + clock(left);
      el.classList.toggle('low', left <= 60);
      if (left <= 0) { clearTimer(); submitExam(true); }
    } else el.textContent = '⏱ ' + clock(used);
  }
  function drawExamQ(scroll) {
    var E = S.exam, card = $('#x-card');
    if (!E || !card) return;
    var n = E.ids.length, answered = Object.keys(E.ans).filter(function (k) { return E.ans[k] && E.ans[k].length; }).length;
    $('#x-done').textContent = 'Đã làm ' + answered + '/' + n;
    $('#x-bar').style.width = pct(answered, n) + '%';
    $('#x-dots').innerHTML = E.ids.map(function (id, i) {
      var a = E.ans[id] && E.ans[id].length;
      return '<button type="button" class="dot' + (a ? ' ans' : '') + (i === E.cur ? ' cur' : '') + '" data-x="' + i +
        '" aria-label="Câu ' + (i + 1) + (a ? ', đã làm' : ', chưa làm') + '">' + (i + 1) + '</button>';
    }).join('');
    var id = E.ids[E.cur], q = BYID.get(id), perm = E.perms[id];
    card.innerHTML =
      '<div class="qmeta">' + metaHTML(q, 'Câu ' + (E.cur + 1)) + '</div>' +
      '<div class="qtext">' + fmt(q.q) + '</div>' +
      optsHTML(q, perm, { chosen: E.ans[id] || [], reveal: false }) +
      '<div class="navrow"><button type="button" class="btn" id="x-prev"' + (E.cur ? '' : ' disabled') + '>‹ Trước</button>' +
      '<span class="pos">' + (E.cur + 1) + ' / ' + n + '</span><span class="grow"></span>' +
      (E.cur < n - 1 ? '<button type="button" class="btn pri" id="x-next">Câu tiếp ›</button>'
        : '<button type="button" class="btn pri" id="x-end">Nộp bài</button>') + '</div>';
    card.querySelectorAll('.opt').forEach(function (b) {
      b.addEventListener('click', function () { examPick(+b.getAttribute('data-o')); });
    });
    $('#x-prev').addEventListener('click', function () { examNav(-1); });
    var nx = $('#x-next'); if (nx) nx.addEventListener('click', function () { examNav(1); });
    var en = $('#x-end'); if (en) en.addEventListener('click', function () { submitExam(false); });
    if (scroll) card.scrollIntoView({ block: 'start' });
  }
  function examPick(orig) {
    var E = S.exam, id = E.ids[E.cur], q = BYID.get(id), cur = E.ans[id] || [];
    if (q.type === 'multi') {
      cur = cur.slice(); var k = cur.indexOf(orig);
      if (k >= 0) cur.splice(k, 1); else cur.push(orig);
    } else cur = (cur[0] === orig ? [] : [orig]);
    E.ans[id] = cur; save(); drawExamQ();
    var b = $('#x-card .opt[data-o="' + orig + '"]'); if (b) b.focus();
  }
  function examNav(d) {
    var E = S.exam, j = E.cur + d;
    if (j < 0 || j >= E.ids.length) return;
    E.cur = j; save(); drawExamQ(true);
  }
  function examKey(k) {
    var E = S.exam; if (!E) return;
    if (k.nav) return examNav(k.nav);
    if (k.pick != null) {
      var perm = E.perms[E.ids[E.cur]];
      if (k.pick < perm.length) examPick(perm[k.pick]);
    }
  }
  function submitExam(auto) {
    var E = S.exam; if (!E) return;
    var blank = E.ids.filter(function (id) { return !(E.ans[id] && E.ans[id].length); }).length;
    var go = auto || !blank ? Promise.resolve(true)
      : confirmBox('Nộp bài?', 'Bạn còn ' + blank + ' câu chưa làm. Câu bỏ trống tính là sai.', 'Nộp bài', 'Làm tiếp');
    go.then(function (y) {
      if (!y || !S.exam) return;
      clearTimer();
      var secs = Math.round((Date.now() - E.start) / 1000);
      if (E.limit) secs = Math.min(secs, E.limit);
      var byTopic = {}, correct = 0, items = E.ids.map(function (id) {
        var q = BYID.get(id), ch = E.ans[id] || [], ok = isCorrect(q, ch);
        if (ok) correct++;
        var t = byTopic[q.topic] || (byTopic[q.topic] = { c: 0, n: 0 });
        t.n++; if (ok) t.c++;
        if (ch.length) record(id, ch, ok);
        return { id: id, c: ch, p: E.perms[id], ok: ok };
      });
      var r = { date: Date.now(), total: E.ids.length, correct: correct, score: correct / E.ids.length * 10,
        secs: secs, scope: E.scope, byTopic: byTopic, items: items, auto: !!auto };
      S.lastResult = r;
      S.history.unshift({ date: r.date, total: r.total, correct: r.correct, score: r.score, secs: secs, scope: r.scope });
      S.history = S.history.slice(0, 8);
      S.exam = null; save();
      examView = { mode: 'result' };
      if (auto) toast('Hết giờ – bài đã được nộp tự động.');
      if (location.hash !== '#thi-thu') location.hash = '#thi-thu'; else renderExam();
      window.scrollTo(0, 0);
    });
  }
  function scopeName(s) { return s === 'all' ? 'Toàn bộ' : topicName(s); }
  function drawResult() {
    var r = S.lastResult, wrong = r.items.filter(function (it) { return !it.ok; }).length;
    view.innerHTML =
      '<div class="card"><h2>Kết quả' + (r.auto ? ' (nộp tự động khi hết giờ)' : '') + '</h2>' +
      '<div class="score"><div class="big">' + num(r.score) + '<small>/10</small></div><div class="stats">' +
      '<div class="stat"><b>' + r.correct + '/' + r.total + '</b>câu đúng</div>' +
      '<div class="stat"><b>' + wrong + '</b>câu sai/bỏ trống</div>' +
      '<div class="stat"><b>' + clock(r.secs) + '</b>thời gian làm</div>' +
      '<div class="stat"><b>' + esc(scopeName(r.scope)) + '</b>phạm vi</div></div></div>' +
      '<h3>Theo chủ đề</h3><div class="tbars">' +
      Object.keys(r.byTopic).map(function (k) {
        var t = r.byTopic[k];
        return '<div class="tb"><span>' + esc(topicName(k)) + '</span><div class="tr"><span style="width:' + pct(t.c, t.n) + '%"></span></div><b>' +
          t.c + '/' + t.n + '</b></div>';
      }).join('') + '</div>' +
      '<div class="row">' +
      '<button type="button" class="btn" id="r-wrong"' + (wrong ? '' : ' disabled') + '>Xem câu sai (' + wrong + ')</button>' +
      '<button type="button" class="btn" id="r-all">Xem tất cả</button>' +
      '<button type="button" class="btn dark" id="r-redo"' + (wrong ? '' : ' disabled') + '>Luyện lại câu sai</button>' +
      '<button type="button" class="btn pri" id="r-new">Làm đề mới</button></div></div>';
    $('#r-wrong').addEventListener('click', function () { examView = { mode: 'review', wrongOnly: true }; renderExam(); window.scrollTo(0, 0); });
    $('#r-all').addEventListener('click', function () { examView = { mode: 'review', wrongOnly: false }; renderExam(); window.scrollTo(0, 0); });
    $('#r-new').addEventListener('click', function () { examView = null; renderExam(); });
    $('#r-redo').addEventListener('click', function () {
      P.custom = r.items.filter(function (it) { return !it.ok; }).map(function (it) { return it.id; });
      S.settings.filter = 'custom'; P.dirty = true; P.done = {}; P.sel = {}; save();
      location.hash = '#luyen-tap';
    });
    keyHandler = null;
  }
  function drawReview() {
    var r = S.lastResult, wo = examView.wrongOnly;
    var items = r.items.map(function (it, i) { return { it: it, i: i }; }).filter(function (x) { return !wo || !x.it.ok; });
    view.innerHTML =
      '<div class="card"><div class="row"><h2 style="margin:0">' + (wo ? 'Các câu sai' : 'Toàn bộ bài làm') + ' (' + items.length + ')</h2>' +
      '<span class="spacer"></span><button type="button" class="btn" id="v-back">← Kết quả</button></div></div>' +
      items.map(function (x) {
        var q = BYID.get(x.it.id); if (!q) return '';
        return '<div class="card"><div class="qmeta">' + metaHTML(q, 'Câu ' + (x.i + 1)) + '</div>' +
          '<div class="qtext">' + fmt(q.q) + '</div>' +
          optsHTML(q, x.it.p, { chosen: x.it.c, reveal: true, disabled: true }) + feedbackHTML(q, x.it.p, x.it.c) + '</div>';
      }).join('') +
      '<div class="card"><button type="button" class="btn" id="v-back2">← Về kết quả</button></div>';
    function back() { examView = { mode: 'result' }; renderExam(); window.scrollTo(0, 0); }
    $('#v-back').addEventListener('click', back); $('#v-back2').addEventListener('click', back);
    keyHandler = null;
  }

  /* ================= TRA CỨU ================= */
  var IDX = QS.map(function (q) { return norm([q.key, q.q].concat(q.opts, [q.exp, q.wrong, q.tip]).join(' ')); });
  var SQ = { text: '', topic: 'all' };
  function renderSearch() {
    view.innerHTML =
      '<div class="card"><h2>Tra cứu</h2><p class="muted" style="margin:0 0 12px">Tìm theo từ khoá trong câu hỏi, phương án và lời giải – gõ không dấu cũng được.</p>' +
      '<div class="bar" style="margin:0">' +
      '<label class="sr" for="s-q">Từ khoá</label><input type="search" id="s-q" placeholder="vd: duong gang, EVM, sprint" style="flex:2 1 220px" autocomplete="off" value="' + esc(SQ.text) + '">' +
      '<label class="sr" for="s-t">Chủ đề</label><select id="s-t">' + topicOptions(SQ.topic, true) + '</select></div>' +
      '<p class="muted" id="s-info" aria-live="polite" style="margin:10px 0 0"></p></div><div id="s-res"></div>';
    var t = 0;
    $('#s-q').addEventListener('input', function (e) { SQ.text = e.target.value; clearTimeout(t); t = setTimeout(drawSearch, 150); });
    $('#s-t').addEventListener('change', function (e) { SQ.topic = e.target.value; drawSearch(); });
    keyHandler = null;
    drawSearch();
  }
  function drawSearch() {
    var terms = norm(SQ.text).split(/\s+/).filter(Boolean), out = $('#s-res');
    if (!out) return;
    var hits = [];
    QS.forEach(function (q, i) {
      if (SQ.topic !== 'all' && q.topic !== SQ.topic) return;
      if (terms.every(function (w) { return IDX[i].indexOf(w) >= 0; })) hits.push(q);
    });
    var LIM = 60, show = hits.slice(0, LIM);
    $('#s-info').textContent = (terms.length || SQ.topic !== 'all')
      ? 'Tìm thấy ' + hits.length + ' câu' + (hits.length > LIM ? ' – hiển thị ' + LIM + ' câu đầu, gõ thêm từ khoá để thu hẹp.' : '.')
      : 'Đang hiển thị ' + Math.min(LIM, hits.length) + '/' + hits.length + ' câu. Gõ từ khoá để lọc.';
    out.innerHTML = show.map(function (q) {
      var right = q.ans.map(function (a) { return LET[a] + '. ' + fmt(q.opts[a]); }).join('; ');
      return '<div class="card"><div class="qmeta">' + metaHTML(q, q.key || ('Câu ' + q.id)) + '</div>' +
        '<div class="qtext" style="font-size:17px">' + fmt(q.q) + '</div>' +
        '<p class="ansline">Đáp án: ' + right + '</p>' +
        (q.exp ? '<p>' + fmt(q.exp) + '</p>' : '') +
        '<details class="res"><summary>▸ Xem các phương án & mẹo</summary><ol type="A">' +
        q.opts.map(function (o, i) { return '<li' + (q.ans.indexOf(i) >= 0 ? ' class="ansline"' : '') + '>' + fmt(o) + '</li>'; }).join('') + '</ol>' +
        (q.wrong ? '<p><b>Loại trừ:</b> ' + fmt(q.wrong) + '</p>' : '') +
        (q.tip ? '<p><b>Mẹo nhớ:</b> ' + fmt(q.tip) + '</p>' : '') +
        (q.ref ? '<p class="muted">Nguồn: ' + esc(q.ref) + '</p>' : '') + '</details></div>';
    }).join('') || '<div class="card muted">Không tìm thấy câu nào.</div>';
  }

  /* ================= TIẾN ĐỘ ================= */
  function renderProgress() {
    var done = Object.keys(S.prog).filter(function (k) { return BYID.has(+k); });
    var ok = done.filter(function (k) { return S.prog[k].ok; }).length;
    var groups = Object.keys(TOPICS).map(function (k) {
      var qs = QS.filter(function (q) { return q.topic === k; });
      var d = qs.filter(function (q) { return S.prog[q.id]; }).length, c = qs.filter(function (q) { return S.prog[q.id] && S.prog[q.id].ok; }).length;
      return '<h3>' + esc(TOPICS[k]) + ' <small class="muted">· đã làm ' + d + '/' + qs.length + ' · đúng ' + c + '</small></h3><div class="dots">' +
        qs.map(function (q, i) {
          return '<button type="button" class="dot' + dotStatus(q.id) + '" data-j="' + q.id + '" aria-label="' + esc(q.key || q.id) +
            (S.prog[q.id] ? (S.prog[q.id].ok ? ', đúng' : ', sai') : ', chưa làm') + (isStar(q.id) ? ', đã đánh dấu' : '') + '">' + (i + 1) + '</button>';
        }).join('') + '</div>';
    }).join('');
    var partRows = PARTS.map(function (pt) {
      var d = pt.ids.filter(function (id) { return S.prog[id]; }).length, c = pt.ids.filter(function (id) { return S.prog[id] && S.prog[id].ok; }).length;
      return '<tr><td><a href="#luyen-tap" data-part="' + pt.key + '">' + esc(pt.name) + '</a></td><td>' + (pt.from + 1) + '–' + pt.to +
        '</td><td>' + d + '/' + pt.ids.length + '</td><td>' + c + '</td></tr>';
    }).join('');
    view.innerHTML =
      '<div class="card"><h2>Tiến độ</h2><div class="stats stats4">' +
      '<div class="stat"><b>' + done.length + '/' + N + '</b>câu đã làm</div>' +
      '<div class="stat"><b>' + pct(ok, done.length) + '%</b>tỉ lệ đúng</div>' +
      '<div class="stat"><b>' + (done.length - ok) + '</b>câu đang sai</div>' +
      '<div class="stat"><b>' + S.stars.length + '</b>câu đánh dấu</div></div>' +
      '<div class="pbar"><div style="width:' + pct(done.length, N) + '%"></div></div></div>' +
      '<div class="card"><h2>Theo phần luyện tập</h2><div class="tblwrap"><table class="tbl"><thead><tr><th>Phần</th><th>Câu</th><th>Đã làm</th><th>Đúng</th></tr></thead><tbody>' +
      partRows + '</tbody></table></div></div>' +
      '<div class="card"><h2>Bản đồ câu hỏi</h2><p class="muted" style="margin:0">Chạm vào một ô để mở câu đó ở chế độ luyện tập.</p>' + legendHTML() + groups + '</div>' +
      '<div class="card"><h2>Lịch sử thi thử</h2>' + (S.history.length
        ? '<div class="tblwrap"><table class="tbl"><thead><tr><th>Ngày</th><th>Phạm vi</th><th>Đúng</th><th>Điểm</th><th>Thời gian</th></tr></thead><tbody>' +
          S.history.map(function (h) {
            return '<tr><td>' + dateStr(h.date) + '</td><td>' + esc(scopeName(h.scope)) + '</td><td>' + h.correct + '/' + h.total +
              '</td><td><b>' + num(h.score) + '</b></td><td>' + clock(h.secs) + '</td></tr>';
          }).join('') + '</tbody></table></div>'
        : '<p class="muted">Chưa có lần thi nào.</p>') + '</div>' +
      '<div class="card"><h2>Dữ liệu</h2><p class="muted" style="margin:0 0 12px">Tiến độ chỉ lưu trên trình duyệt của máy này.</p>' +
      '<button type="button" class="btn danger" id="g-reset">Xoá toàn bộ tiến độ</button></div>';
    view.querySelectorAll('.dot[data-j]').forEach(function (b) {
      b.addEventListener('click', function () { pendingJump = +b.getAttribute('data-j'); location.hash = '#luyen-tap'; });
    });
    view.querySelectorAll('a[data-part]').forEach(function (a) {
      a.addEventListener('click', function () {
        S.settings.topic = a.getAttribute('data-part'); S.settings.filter = 'all'; S.settings.lastId = null;
        P.custom = null; P.dirty = true; save();
      });
    });
    $('#g-reset').addEventListener('click', function () {
      confirmBox('Xoá toàn bộ tiến độ?', 'Mọi câu đã làm, câu đánh dấu và lịch sử thi sẽ bị xoá. Không thể hoàn tác.', 'Xoá', 'Huỷ').then(function (y) {
        if (!y) return;
        S.prog = {}; S.stars = []; S.history = []; S.lastResult = null; S.exam = null;
        P.done = {}; P.sel = {}; P.custom = null; P.dirty = true; examView = null;
        save(); toast('Đã xoá tiến độ.'); renderProgress();
      });
    });
    keyHandler = null;
  }

  /* ---------- Điều hướng ---------- */
  var ROUTES = { 'luyen-tap': renderPractice, 'thi-thu': renderExam, 'tra-cuu': renderSearch, 'tien-do': renderProgress };
  function route() {
    clearTimer(); closeModal(false);
    var h = location.hash.replace(/^#/, '').split('/'), r = ROUTES[h[0]] ? h[0] : 'luyen-tap';
    if (r !== 'thi-thu') examView = null; // quay lại tab Thi thử thì về màn cài đặt
    document.querySelectorAll('nav.tabs a').forEach(function (a) {
      if (a.getAttribute('data-route') === r) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    var fresh = view.cloneNode(false); // bỏ các trình nghe sự kiện cũ
    view.parentNode.replaceChild(fresh, view); view = fresh;
    if (r === 'luyen-tap') { var j = pendingJump; pendingJump = null; renderPractice(j); }
    else ROUTES[r]();
    window.scrollTo(0, 0);
  }
  function setHeaderVar() {
    var hd = $('header.top');
    if (hd) document.documentElement.style.setProperty('--hh', hd.offsetHeight + 'px');
  }
  window.addEventListener('hashchange', route);
  window.addEventListener('resize', setHeaderVar);
  setHeaderVar();
  route();

  /* ---------- Chạy không cần mạng ---------- */
  // Bản gộp một file (window.QUIZ_SINGLE_FILE) không có sw.js đi kèm nên không đăng ký.
  if (!window.QUIZ_SINGLE_FILE && 'serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () { /* bỏ qua */ }); });
  }
})();
