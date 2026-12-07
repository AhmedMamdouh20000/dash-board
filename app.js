/* ══════════════════════════════════════════════
   مشاريعي: داشبورد المشاريع
   بياناتك على جهازك، مش على السيرفر
   ══════════════════════════════════════════════ */

(function () {
  'use strict';

  var PIN_KEY = 'mashari3i.pin.v1';
  var THEME_KEY = 'mashari3i.theme';
  var DATA_KEY = 'mashari3i.data.v1';
  var LOCK_AFTER_MS = 2 * 60 * 1000;
  var ITER = 120000;
  var MAX_IMPORT = 4 * 1024 * 1024;
  var WA_NUMBER = '16508702892';

  var DATA = null;
  var IS_DEMO = true;
  var pinBuf = '';
  var pinMode = 'unlock';
  var firstPin = '';
  var hiddenAt = 0;

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* ───────── أدوات ───────── */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  // رابط شات واتساب مع رسالة جاهزة باسم المشروع
  function chatHref(name) {
    var text = 'بخصوص مشروع «' + String(name || '').trim() + '»: عايز نكمل فيه.';
    return 'https://wa.me/' + WA_NUMBER + '?text=' + encodeURIComponent(text);
  }

  function safeUrl(u) {
    var s = String(u || '').trim();
    return /^https?:\/\//i.test(s) ? s : '';
  }
  function b64(buf) {
    return btoa(String.fromCharCode.apply(null, new Uint8Array(buf)));
  }
  function unb64(str) {
    return Uint8Array.from(atob(str), function (c) { return c.charCodeAt(0); });
  }
  async function hashPin(pin, salt) {
    var enc = new TextEncoder();
    var key = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']);
    var bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt: salt, iterations: ITER, hash: 'SHA-256' }, key, 256
    );
    return new Uint8Array(bits);
  }
  function toast(msg) {
    var el = $('#toast');
    el.textContent = msg;
    el.classList.add('on');
    clearTimeout(el._t);
    el._t = setTimeout(function () { el.classList.remove('on'); }, 3200);
  }

  /* ───────── القفل ───────── */
  function hasPin() {
    try { return !!localStorage.getItem(PIN_KEY); } catch (e) { return false; }
  }

  function setDots(n) {
    $$('#dots i').forEach(function (d, i) { d.classList.toggle('on', i < n); });
    $('#keyGo').classList.toggle('ready', n >= 4);
  }

  function lockUi(mode) {
    pinMode = mode;
    pinBuf = '';
    setDots(0);
    $('#lockMsg').textContent = '';
    $('#lock').hidden = false;
    $('#app').hidden = true;
    if (mode === 'create') {
      $('#lockTitle').textContent = 'اختار رمزك';
      $('#lockSub').textContent = '4 أرقام على الأقل. هيتخزن مشفّر على جهازك بس.';
    } else if (mode === 'confirm') {
      $('#lockTitle').textContent = 'أكد الرمز';
      $('#lockSub').textContent = 'اكتب نفس الرمز تاني.';
    } else {
      $('#lockTitle').textContent = 'مشاريعك';
      $('#lockSub').textContent = 'اكتب الرمز السري عشان تفتح.';
    }
  }

  async function submitPin() {
    var msg = $('#lockMsg');
    if (pinBuf.length < 4) {
      msg.textContent = 'الرمز 4 أرقام على الأقل.';
      return;
    }

    if (pinMode === 'create') {
      firstPin = pinBuf;
      lockUi('confirm');
      return;
    }

    if (pinMode === 'confirm') {
      if (pinBuf !== firstPin) {
        firstPin = '';
        msg.textContent = 'الرمزين مش زي بعض. جرّب تاني.';
        shakeDots();
        lockUi('create');
        return;
      }
      var salt = crypto.getRandomValues(new Uint8Array(16));
      var h = await hashPin(firstPin, salt);
      try {
        localStorage.setItem(PIN_KEY, JSON.stringify({ v: 1, it: ITER, s: b64(salt), h: b64(h) }));
      } catch (e) {
        msg.textContent = 'المتصفح مش قادر يحفظ. اتأكد إن الكوكيز مش مقفولة.';
        return;
      }
      firstPin = '';
      openApp();
      return;
    }

    var rec;
    try { rec = JSON.parse(localStorage.getItem(PIN_KEY)); } catch (e) { rec = null; }
    if (!rec || !rec.s || !rec.h) { lockUi('create'); return; }
    var calc = await hashPin(pinBuf, unb64(rec.s));
    if (b64(calc) === rec.h) {
      openApp();
    } else {
      pinBuf = '';
      setDots(0);
      msg.textContent = 'الرمز غلط.';
      shakeDots();
    }
  }

  function shakeDots() {
    var d = $('#dots');
    d.classList.remove('shake');
    void d.offsetWidth;
    d.classList.add('shake');
  }

  function pressKey(k) {
    if (k === 'del') {
      pinBuf = pinBuf.slice(0, -1);
      setDots(pinBuf.length);
      return;
    }
    if (k === 'go') { submitPin(); return; }
    if (pinBuf.length >= 6) return;
    pinBuf += k;
    setDots(pinBuf.length);
    if (pinBuf.length === 6) setTimeout(submitPin, 90);
  }

  function openApp() {
    $('#lock').hidden = true;
    $('#app').hidden = false;
    if (!DATA) loadData();
  }

  function lockNow() {
    if (!hasPin()) { lockUi('create'); return; }
    lockUi('unlock');
  }

  /* ───────── البيانات ───────── */
  function readLocal() {
    try {
      var raw = localStorage.getItem(DATA_KEY);
      if (!raw) return null;
      var obj = JSON.parse(raw);
      return valid(obj) ? obj : null;
    } catch (e) { return null; }
  }

  function valid(obj) {
    return !!obj && Array.isArray(obj.projects) && Array.isArray(obj.timeline);
  }

  async function loadData() {
    var local = readLocal();
    if (local) {
      DATA = local;
      IS_DEMO = false;
      renderAll();
      return;
    }
    try {
      var res = await fetch('sample.json?t=' + Date.now(), { cache: 'no-store' });
      if (!res.ok) throw new Error(res.status);
      DATA = await res.json();
      IS_DEMO = true;
    } catch (e) {
      DATA = { meta: {}, projects: [], timeline: [] };
      IS_DEMO = true;
    }
    renderAll();
  }

  /* استيراد / تصدير / مسح */
  function pickFile() { $('#fileInput').value = ''; $('#fileInput').click(); }

  function importFile(file) {
    if (!file) return;
    if (file.size > MAX_IMPORT) { toast('الملف كبير أوي'); return; }
    var reader = new FileReader();
    reader.onload = function () {
      var obj;
      try { obj = JSON.parse(String(reader.result)); } catch (e) { toast('الملف مش JSON سليم'); return; }
      if (!valid(obj)) { toast('الملف شكله مش ملف بيانات الداشبورد'); return; }
      try {
        localStorage.setItem(DATA_KEY, JSON.stringify(obj));
      } catch (e) {
        toast('مساحة المتصفح مش كفاية، امسح بيانات قديمة الأول');
        return;
      }
      DATA = obj;
      IS_DEMO = false;
      filter = 'all';
      renderAll();
      go('overview');
      toast('بياناتك اتحملت على جهازك');
    };
    reader.onerror = function () { toast('مش قادر أقرا الملف'); };
    reader.readAsText(file);
  }

  function exportData() {
    if (IS_DEMO) { toast('مفيش بيانات مستوردة تتصدّر'); return; }
    var d = new Date();
    var stamp = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    var blob = new Blob([JSON.stringify(DATA, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'mashari3i-backup-' + stamp + '.json';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    toast('النسخة الاحتياطية اتنزلت');
  }

  function clearData() {
    if (IS_DEMO) { toast('مفيش بيانات مستوردة تمسحها'); return; }
    if (!window.confirm('هتمسح بياناتك من الجهاز وترجع للبيانات التجريبية. خد نسخة احتياطية الأول لو محتاجها. تمام؟')) return;
    try { localStorage.removeItem(DATA_KEY); } catch (e) {}
    DATA = null;
    loadData();
    toast('اتمسحت، رجعنا للبيانات التجريبية');
  }

  /* ───────── الحالة ───────── */
  var STATUS = {
    active: { label: 'شغال', cls: 'active', order: 1 },
    waiting: { label: 'مستني منك', cls: 'waiting', order: 0 },
    done: { label: 'خلص', cls: 'done', order: 2 },
    paused: { label: 'متوقف', cls: 'paused', order: 3 }
  };
  function statusOf(p) { return STATUS[p.status] || STATUS.active; }
  function allProjects() { return (DATA && DATA.projects) || []; }

  function waitingItems() {
    var out = [];
    allProjects().forEach(function (p) {
      (p.waiting || []).forEach(function (t) { out.push({ project: p.name, id: p.id, text: t }); });
    });
    return out;
  }
  function doneCount() {
    var n = 0;
    allProjects().forEach(function (p) { n += (p.done || []).length; });
    return n;
  }

  /* ───────── العرض ───────── */
  function renderAll() {
    renderChrome();
    renderStats();
    renderNeed();
    renderFeed();
    renderMini();
    renderFilters();
    renderCards();
    renderChat();
    renderSchedule();
    renderMeta();
    renderDataPanel();
  }

  function renderChrome() {
    var h = new Date().getHours();
    var g = h < 12 ? 'صباح الخير' : h < 17 ? 'نهارك سعيد' : 'مساء الخير';
    var who = (DATA.meta && DATA.meta.owner_short) || '';
    $('#greet').textContent = who ? g + '، ' + who : g;
    $('#brandOwner').textContent = who || 'داشبورد';

    var now = new Date();
    var days = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
    var months = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
    $('#todayLine').textContent = days[now.getDay()] + '، ' + now.getDate() + ' ' + months[now.getMonth()] + ' ' + now.getFullYear();

    var m = DATA.meta || {};
    $('#sidebarFoot').innerHTML = IS_DEMO
      ? 'بيانات تجريبية<br>مفيش بيانات شخصية على السيرفر'
      : 'بياناتك: ' + esc(m.generated_label || 'على الجهاز') + '<br>المصدر: ' + esc(m.source || 'ملف استوردته');
    $('#demoBanner').hidden = !IS_DEMO;
  }

  function renderStats() {
    var ps = allProjects();
    var live = ps.filter(function (p) { return p.status === 'active'; }).length;
    var meta = DATA.meta || {};
    var cards = [
      { k: 'مشاريع', v: ps.length, s: live + ' شغالين دلوقتي' },
      { k: 'مستني منك', v: waitingItems().length, s: 'قرارات وحاجات واقفة', cls: 'is-red' },
      { k: 'شغل خلص', v: doneCount(), s: meta.days ? 'في ' + meta.days + ' يوم' : 'على مدار الشغل', cls: 'is-ok' },
      { k: 'رسالة بعتها', v: meta.messages || 0, s: meta.days ? 'على ' + meta.days + ' يوم' : '' }
    ];
    $('#stats').innerHTML = cards.map(function (c, i) {
      return '<div class="stat ' + (c.cls || '') + '" style="--i:' + i + '">' +
        '<span class="k">' + esc(c.k) + '</span>' +
        '<div class="v" data-count="' + c.v + '">0</div>' +
        '<span class="k" style="margin:6px 0 0">' + esc(c.s) + '</span>' +
        '</div>';
    }).join('');
    $('#stats').classList.add('stagger');
    countUp();
  }

  function countUp() {
    $$('#stats .v').forEach(function (el) {
      var target = parseInt(el.getAttribute('data-count'), 10) || 0;
      if (!target) { el.textContent = '0'; return; }
      var steps = Math.min(24, target);
      var i = 0;
      el.textContent = '0';
      var id = setInterval(function () {
        i++;
        var p = i / steps;
        el.textContent = Math.round(target * (1 - Math.pow(1 - p, 3)));
        if (i >= steps) { clearInterval(id); el.textContent = target; }
      }, 24);
    });
  }

  function renderNeed() {
    var items = waitingItems();
    $('#needCount').textContent = items.length + ' حاجة';
    $('#needList').innerHTML = items.slice(0, 7).map(function (it, i) {
      return '<li style="--i:' + i + '" data-open="' + esc(it.id) + '">' +
        '<span class="dot"></span>' +
        '<span class="txt">' + esc(it.text) + '</span>' +
        '<span class="who">' + esc(it.project) + '</span>' +
        '</li>';
    }).join('');
    if (!items.length) {
      $('#needList').innerHTML = '<li><span class="dot" style="opacity:.3"></span><span class="txt">مفيش حاجة مستنية منك دلوقتي.</span><span class="who"></span></li>';
    }
    $('#needList').classList.add('stagger');
    $$('#needList li[data-open]').forEach(function (li) {
      li.style.cursor = 'pointer';
      li.addEventListener('click', function () { openSheet(li.getAttribute('data-open')); });
    });
  }

  function shortDay(label) {
    var parts = String(label || '').split('،');
    return (parts[1] || parts[0] || '').trim();
  }

  function renderFeed() {
    var rows = [];
    (DATA.timeline || []).forEach(function (d) {
      (d.items || []).slice(-2).reverse().forEach(function (it) {
        rows.push({ day: shortDay(d.label), text: it.text });
      });
    });
    $('#feed').innerHTML = rows.slice(0, 7).map(function (r) {
      return '<li><span class="when">' + esc(r.day) + '</span><span>' + esc(r.text) + '</span></li>';
    }).join('') || '<li><span class="when"></span><span>لسه مفيش حركة مسجلة.</span></li>';
  }

  // الأشرطة: نرجّعها صفر، نثبّت الحالة الأولى، وبعدين نحرّكها
  // قراءة layout واحدة بس، ومفيش أي قراءة جوه الفريمات
  function fillBars(sel) {
    var els = $$(sel);
    if (!els.length) return;
    els.forEach(function (b) {
      b.style.transition = 'none';
      b.style.transform = 'scaleX(0)';
    });
    void els[0].offsetWidth;
    requestAnimationFrame(function () {
      els.forEach(function (b) {
        b.style.transition = '';
        var v = Number(b.getAttribute('data-w')) || 0;
        b.style.transform = 'scaleX(' + v / 100 + ')';
      });
    });
  }

  function renderMini() {
    var ps = allProjects().slice().sort(function (a, b) { return statusOf(a).order - statusOf(b).order; });
    $('#miniGrid').innerHTML = ps.map(function (p) {
      var st = statusOf(p);
      return '<button type="button" class="mini" data-open="' + esc(p.id) + '">' +
        '<span class="nm">' + esc(p.name) + '</span>' +
        '<span class="bar"><i data-w="' + (p.progress || 0) + '"></i></span>' +
        '<span class="foot"><span class="pct">' + (p.progress || 0) + '%</span>' +
        '<span class="badge ' + st.cls + '">' + st.label + '</span></span>' +
        '</button>';
    }).join('');
    fillBars('#miniGrid .bar i');
    $$('#miniGrid .mini').forEach(function (b) {
      b.addEventListener('click', function () { openSheet(b.getAttribute('data-open')); });
    });
  }

  var filter = 'all';
  function renderFilters() {
    var ps = allProjects();
    var defs = [
      { id: 'all', label: 'الكل', n: ps.length },
      { id: 'waiting', label: 'مستني منك', n: ps.filter(function (p) { return p.status === 'waiting'; }).length },
      { id: 'active', label: 'شغال', n: ps.filter(function (p) { return p.status === 'active'; }).length },
      { id: 'done', label: 'خلص', n: ps.filter(function (p) { return p.status === 'done'; }).length },
      { id: 'paused', label: 'متوقف', n: ps.filter(function (p) { return p.status === 'paused'; }).length }
    ];
    $('#filters').innerHTML = defs.map(function (d) {
      return '<button type="button" class="chip ' + (filter === d.id ? 'is-on' : '') + '" data-filter="' + d.id + '" role="tab">' +
        esc(d.label) + ' <span style="opacity:.6">' + d.n + '</span></button>';
    }).join('');
    $$('#filters .chip').forEach(function (c) {
      c.addEventListener('click', function () {
        filter = c.getAttribute('data-filter');
        renderFilters();
        renderCards();
      });
    });
  }

  function renderCards() {
    var ps = allProjects().filter(function (p) { return filter === 'all' || p.status === filter; });
    ps.sort(function (a, b) { return statusOf(a).order - statusOf(b).order; });
    $('#projectsEmpty').hidden = ps.length > 0;
    $('#projectCards').innerHTML = ps.map(function (p, i) {
      var st = statusOf(p);
      return '<div class="card" style="--i:' + i + '">' +
        '<button type="button" class="card-body" data-open="' + esc(p.id) + '">' +
          '<span class="card-top">' +
            '<span><span class="card-title">' + esc(p.name) + '</span>' +
            '<span class="card-sub" style="display:block">' + esc(p.sub || '') + '</span></span>' +
            '<span class="badge ' + st.cls + '">' + st.label + '</span>' +
          '</span>' +
          '<span class="card-prog"><span class="track"><i data-w="' + (p.progress || 0) + '"></i></span>' +
          '<span class="num">' + (p.progress || 0) + '%</span></span>' +
          '<span class="card-next"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-bolt"/></svg>' +
          '<span><b>الخطوة الجاية:</b> ' + esc(p.next || '') + '</span></span>' +
        '</button>' +
        '<a class="card-chat" href="' + esc(chatHref(p.name)) + '" target="_blank" rel="noopener noreferrer">' +
          '<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-wa"/></svg>' +
          '<span>شات المشروع على واتساب</span>' +
        '</a>' +
        '</div>';
    }).join('');
    $('#projectCards').classList.add('stagger');
    fillBars('#projectCards .track i');
    $$('#projectCards .card-body').forEach(function (b) {
      b.addEventListener('click', function () { openSheet(b.getAttribute('data-open')); });
    });
  }

  var KIND = { ask: 'طلبك', did: 'اتعمل', decision: 'قرار', info: 'كلام' };

  function renderChat() {
    var days = DATA.timeline || [];
    var meta = DATA.meta || {};
    var first = days.length ? shortDay(days[days.length - 1].label) : '';
    var last = days.length ? shortDay(days[0].label) : '';
    $('#chatMeta').textContent = meta.messages
      ? meta.messages + ' رسالة على ' + (meta.days || days.length) + ' يوم، من ' + first + ' لـ' + last + '.'
      : days.length + ' يوم مسجل.';
    drawDays($('#chatSearch').value || '');
  }

  function drawDays(q) {
    var days = DATA.timeline || [];
    var needle = q.trim();
    var shown = 0;
    var html = days.map(function (d) {
      var items = (d.items || []).filter(function (it) {
        if (!needle) return true;
        return (it.text + ' ' + (d.title || '') + ' ' + d.label).indexOf(needle) > -1;
      });
      if (!items.length) return '';
      shown += items.length;
      return '<article class="day">' +
        '<div class="day-head"><h3>' + esc(d.label) + '</h3><span>' + items.length + ' حاجة</span></div>' +
        '<p class="day-title">' + esc(d.title || '') + '</p>' +
        '<ul>' + items.map(function (it) {
          return '<li><span class="tag ' + esc(it.kind) + '">' + esc(KIND[it.kind] || '') + '</span>' +
            '<span>' + esc(it.text) + '</span></li>';
        }).join('') + '</ul>' +
        '</article>';
    }).join('');
    $('#days').innerHTML = html;
    $('#chatEmpty').hidden = shown > 0;
  }

  function renderMeta() {
    var m = DATA.meta || {};
    var rows = [
      ['حالة البيانات', IS_DEMO ? 'تجريبية' : 'بياناتك'],
      ['آخر تحديث', m.generated_label || '—'],
      ['المصدر', m.source || '—'],
      ['عدد الرسايل', m.messages ? String(m.messages) : '—'],
      ['الأيام', m.days ? String(m.days) : String((DATA.timeline || []).length)],
      ['الإصدار', m.version || '1.0']
    ];
    $('#metaList').innerHTML = rows.map(function (r) {
      return '<li><span>' + esc(r[0]) + '</span><span>' + esc(r[1]) + '</span></li>';
    }).join('');
  }

  function renderDataPanel() {
    var pill = $('#dataState');
    if (IS_DEMO) {
      pill.textContent = 'تجريبية';
      $('#dataNote').textContent = 'الصفحة دي بتيجي من غير أي بيانات شخصية. اللي شايفه دلوقتي بيانات تجريبية للعرض بس.';
      $('#dataHint').textContent = 'لما تستورد ملف بياناتك، بيتخزن في متصفح جهازك انت بس، ومش بيتبعت لأي سيرفر ولا بيظهر لأي حد تاني.';
      $('#exportBtn').disabled = true;
      $('#clearBtn').disabled = true;
    } else {
      pill.textContent = 'بياناتك';
      $('#dataNote').textContent = 'بياناتك محفوظة على الجهاز ده بس، ومش موجودة على السيرفر. لو مسحت بيانات المتصفح أو غيّرت الموبايل، استورد النسخة الاحتياطية تاني.';
      $('#dataHint').textContent = 'خد نسخة احتياطية من وقت للتاني، وحطها في مكان آمن.';
      $('#exportBtn').disabled = false;
      $('#clearBtn').disabled = false;
    }
  }

  /* ───────── شيت التفاصيل ───────── */
  function openSheet(id) {
    var p = allProjects().filter(function (x) { return x.id === id; })[0];
    if (!p) return;
    var st = statusOf(p);
    $('#sheetTitle').textContent = p.name;
    $('#sheetSub').textContent = (p.sub || '') + ' · ' + st.label + ' ' + (p.progress || 0) + '%';

    var h = '<div class="sec"><a class="sheet-chat" href="' + esc(chatHref(p.name)) + '" target="_blank" rel="noopener noreferrer">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-wa"/></svg>' +
      '<span>افتح شات «' + esc(p.name) + '» على واتساب</span></a></div>';
    if (p.summary) h += '<div class="sec"><p class="summary">' + esc(p.summary) + '</p></div>';
    if (p.next) h += '<div class="sec"><div class="next-box"><b>الخطوة الجاية</b>' + esc(p.next) + '</div></div>';
    h += sec('done', 'خلص', 'i-check', p.done);
    h += sec('doing', 'شغال دلوقتي', 'i-bolt', p.doing);
    h += sec('wait', 'مستني منك', 'i-clock', p.waiting);
    h += sec('qs', 'أسئلة مفتوحة', 'i-ask', p.questions);

    var links = (p.links || []).filter(function (l) { return safeUrl(l && l.url); });
    if (links.length) {
      h += '<div class="sec"><h3><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-link"/></svg> لينكات</h3>' +
        '<div class="links">' + links.map(function (l) {
          return '<a href="' + esc(safeUrl(l.url)) + '" target="_blank" rel="noopener noreferrer">' +
            '<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-link"/></svg>' + esc(l.label || l.url) + '</a>';
        }).join('') + '</div></div>';
    }

    $('#sheetBody').innerHTML = h;
    $('#sheetWrap').hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function sec(cls, title, icon, arr) {
    if (!arr || !arr.length) return '';
    return '<div class="sec ' + cls + '"><h3><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#' + icon + '"/></svg>' +
      esc(title) + ' <span class="n">' + arr.length + '</span></h3><ul>' +
      arr.map(function (t) {
        return '<li><span class="ic"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#' + icon + '"/></svg></span>' +
          '<span>' + esc(t) + '</span></li>';
      }).join('') + '</ul></div>';
  }

  function closeSheet() {
    $('#sheetWrap').hidden = true;
    document.body.style.overflow = '';
  }

  /* ───────── جدول الشغل ───────── */
  var AR_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  var AR_DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

  function isoOf(d) {
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  function arDay(d) { return AR_DAYS[d.getDay()]; }
  function arDate(d) { return arDay(d) + ' ' + d.getDate() + ' ' + AR_MONTHS[d.getMonth()]; }
  function clockText(t) {
    if (!t) return '';
    var bits = String(t).split(':');
    var hh = parseInt(bits[0], 10) || 0, mm = parseInt(bits[1] || '0', 10) || 0;
    var suffix = hh < 12 ? 'الصبح' : hh === 12 ? 'الضهر' : hh < 17 ? 'بعد الضهر' : 'بالليل';
    var h12 = hh % 12; if (!h12) h12 = 12;
    return h12 + (mm ? ':' + ('0' + mm).slice(-2) : '') + ' ' + suffix;
  }
  function clockShort(t) {
    if (!t) return '';
    var hh = parseInt(String(t).split(':')[0], 10) || 0;
    var h12 = hh % 12; if (!h12) h12 = 12;
    return String(h12);
  }
  function schedShift(s, kind) {
    var a = kind === 'evening' ? (s.evening || {}) : (s.default || {});
    return { start: a.start, end: a.end };
  }
  function schedKind(s, iso) {
    if ((s.off || []).indexOf(iso) > -1) return 'off';
    if ((s.evening_days || []).indexOf(iso) > -1) return 'evening';
    return 'work';
  }
  function schedLabel(kind) { return kind === 'off' ? 'إجازة' : kind === 'evening' ? 'مسائي' : 'شغل'; }
  function schedHours(s, kind) {
    if (kind === 'off') return '';
    var sh = schedShift(s, kind);
    if (!sh.start || !sh.end) return '';
    return clockShort(sh.start) + '–' + clockShort(sh.end);
  }
  function schedShortAr(s, kind) {
    if (kind === 'off') return '';
    var sh = schedShift(s, kind);
    if (!sh.start || !sh.end) return '';
    return clockShort(sh.start) + ' لـ' + clockShort(sh.end);
  }
  function schedFull(s, kind) {
    if (kind === 'off') return 'إجازة';
    var sh = schedShift(s, kind);
    if (!sh.start || !sh.end) return schedLabel(kind);
    return schedLabel(kind) + ' من ' + clockText(sh.start) + ' لـ' + clockText(sh.end);
  }

  function renderSchedule() {
    var grid = $('#schedGrid');
    if (!grid) return;
    var s = DATA.schedule || null;
    var card = $('#schedCard');
    var today = new Date();
    var todayIso = isoOf(today);

    if (!s || !s.month) {
      grid.innerHTML = '';
      $('#schedTitle').textContent = 'جدول الشغل';
      $('#schedPill').textContent = 'مفيش جدول';
      $('#schedToday').textContent = 'الجدول بييجي مع ملف بياناتك، وبيفضل على جهازك. استورده من الإعدادات وهو يظهر هنا.';
      $('#schedDetail').textContent = '';
      $('#schedNote').textContent = '';
      if (card) card.hidden = true;
      return;
    }
    if (card) card.hidden = false;

    var bits = String(s.month).split('-');
    var yy = parseInt(bits[0], 10), mm = parseInt(bits[1], 10) - 1;
    var lead = (new Date(yy, mm, 1).getDay() + 1) % 7;      // الأسبوع يبدأ بالسبت
    var lastDay = new Date(yy, mm + 1, 0).getDate();
    var cells = [];
    var i;
    for (i = lead; i > 0; i--) cells.push({ d: new Date(yy, mm, 1 - i), out: true });
    for (i = 1; i <= lastDay; i++) cells.push({ d: new Date(yy, mm, i), out: false });
    var tail = (7 - (cells.length % 7)) % 7;
    for (i = 1; i <= tail; i++) cells.push({ d: new Date(yy, mm, lastDay + i), out: true });

    var offCount = 0, evCount = 0;
    grid.innerHTML = cells.map(function (c) {
      var iso = isoOf(c.d);
      var listed = (s.off || []).indexOf(iso) > -1 || (s.evening_days || []).indexOf(iso) > -1;
      var kind = schedKind(s, iso);
      if (!c.out) { if (kind === 'off') offCount++; if (kind === 'evening') evCount++; }
      var cls = 'sday is-' + (c.out && !listed ? 'out' : kind);
      if (iso === todayIso) cls += ' is-today';
      var full = (c.out && !listed) ? '' : schedFull(s, kind);
      return '<button type="button" class="' + cls + '" data-iso="' + iso + '"' +
        (full ? ' aria-label="' + esc(arDate(c.d) + ': ' + full) + '"' : '') + '>' +
        '<span class="n">' + c.d.getDate() + '</span>' +
        ((c.out && !listed) ? '' : '<span class="k">' + schedLabel(kind) + '</span>') +
        ((!c.out && kind !== 'off') ? '<span class="h">' + schedHours(s, kind) + '</span>' : '') +
        '</button>';
    }).join('');

    var inMonth = todayIso.indexOf(s.month + '-') === 0;
    var tKind = schedKind(s, todayIso);
    var line = inMonth
      ? 'النهاردة ' + arDate(today) + ': ' + schedFull(s, tKind) + '.'
      : 'الجدول لشهر ' + AR_MONTHS[mm] + ' ' + yy + '.';

    var nextOff = null;
    var from = inMonth ? today.getDate() : 0;
    for (i = 1; i <= 45; i++) {
      var cand = new Date(yy, mm, from + i);
      if (cand.getMonth() !== mm) break;
      if (schedKind(s, isoOf(cand)) === 'off') { nextOff = cand; break; }
    }
    if (nextOff) line += ' أقرب إجازة: ' + arDate(nextOff) + '.';
    $('#schedToday').textContent = line;
    $('#schedTitle').textContent = 'جدول ' + AR_MONTHS[mm] + ' ' + yy;
    $('#schedPill').textContent = offCount + ' إجازة · ' + evCount + ' مسائي';
    $('#schedDetail').textContent = inMonth ? 'دوس على أي يوم في الشهر تشوف شيفته.' : '';
    $('#schedNote').textContent = s.note || 'الجدول بيفضل على جهازك، وبيتحدث لما تستورد ملف بيانات جديد.';

    $$('#schedGrid .sday').forEach(function (b) {
      b.addEventListener('click', function () {
        var pp = b.getAttribute('data-iso').split('-');
        var d = new Date(parseInt(pp[0], 10), parseInt(pp[1], 10) - 1, parseInt(pp[2], 10));
        $('#schedDetail').textContent = arDate(d) + ': ' + schedFull(s, schedKind(s, isoOf(d)));
      });
    });

    if (card) {
      var cmain, csub;
      if (inMonth) {
        cmain = tKind === 'off' ? 'إجازة النهاردة' : schedLabel(tKind) + ' ' + schedShortAr(s, tKind);
        csub = schedFull(s, tKind);
        if (nextOff) csub += ' · أقرب إجازة ' + arDay(nextOff) + ' ' + nextOff.getDate();
      } else {
        cmain = 'جدول ' + AR_MONTHS[mm];
        csub = offCount + ' إجازة و' + evCount + ' يوم مسائي في الشهر';
      }
      $('#schedCardMain').textContent = cmain;
      $('#schedCardSub').textContent = csub;
    }
  }

  /* ───────── التنقل ───────── */
  function go(view) {
    $$('.view').forEach(function (v) { v.hidden = v.getAttribute('data-view') !== view; });
    $$('.nav-btn, .tab').forEach(function (b) { b.classList.toggle('is-on', b.getAttribute('data-view') === view); });
    var v = $('#view-' + view);
    if (v) { v.style.animation = 'none'; void v.offsetWidth; v.style.animation = ''; }
    if (view === 'projects') fillBars('#projectCards .track i');
    if (view === 'overview') fillBars('#miniGrid .bar i');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ───────── الثيم ───────── */
  function toggleTheme(e) {
    var cur = document.documentElement.getAttribute('data-theme');
    var next = cur === 'light' ? 'dark' : 'light';
    var apply = function () {
      document.documentElement.setAttribute('data-theme', next);
      try { localStorage.setItem(THEME_KEY, next); } catch (err) {}
      var meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', next === 'light' ? '#f6f2ef' : '#0d0b0b');
    };
    if (document.startViewTransition && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      var x = e && e.clientX ? e.clientX : window.innerWidth - 60;
      var y = e && e.clientY ? e.clientY : 40;
      document.documentElement.style.setProperty('--vt-x', x + 'px');
      document.documentElement.style.setProperty('--vt-y', y + 'px');
      document.documentElement.style.setProperty('--vt-r', Math.hypot(window.innerWidth, window.innerHeight) + 'px');
      document.startViewTransition(apply);
    } else {
      apply();
    }
  }

  /* ───────── تشغيل ───────── */
  function boot() {
    $('#keypad').addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (b) pressKey(b.getAttribute('data-key'));
    });
    document.addEventListener('keydown', function (e) {
      if ($('#lock').hidden) return;
      if (/^[0-9]$/.test(e.key)) pressKey(e.key);
      else if (e.key === 'Backspace') pressKey('del');
      else if (e.key === 'Enter') pressKey('go');
    });

    $$('.nav-btn, .tab').forEach(function (b) {
      b.addEventListener('click', function () { go(b.getAttribute('data-view')); });
    });
    $$('[data-goto]').forEach(function (b) {
      b.addEventListener('click', function () { go(b.getAttribute('data-goto')); });
    });
    $$('[data-import]').forEach(function (b) { b.addEventListener('click', pickFile); });
    $('#fileInput').addEventListener('change', function (e) { importFile(e.target.files && e.target.files[0]); });
    $('#exportBtn').addEventListener('click', exportData);
    $('#clearBtn').addEventListener('click', clearData);

    $('#sheetClose').addEventListener('click', closeSheet);
    $('#sheetScrim').addEventListener('click', closeSheet);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { closeSheet(); closePin(); }
    });

    $('#chatSearch').addEventListener('input', function (e) { drawDays(e.target.value); });
    $('#themeBtn').addEventListener('click', toggleTheme);
    $('#schedBtn').addEventListener('click', function () { go('schedule'); });
    $('#lockBtn').addEventListener('click', function () { lockNow(); toast('اتقفل'); });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt > LOCK_AFTER_MS && !$('#app').hidden) lockNow();
    });

    $('#changePin').addEventListener('click', function () {
      $('#pinWrap').hidden = false;
      $('#pinMsg').textContent = '';
      $('#pinOld').value = $('#pinNew').value = $('#pinNew2').value = '';
    });
    $('#pinClose').addEventListener('click', closePin);
    $('#pinScrim').addEventListener('click', closePin);
    $('#pinSave').addEventListener('click', savePin);

    var deferred = null;
    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      deferred = e;
      $('#installBtn').hidden = false;
    });
    $('#installBtn').addEventListener('click', async function () {
      if (!deferred) { go('settings'); return; }
      deferred.prompt();
      try {
        var r = await deferred.userChoice;
        if (r && r.outcome === 'accepted') toast('اتثبتت على الشاشة الرئيسية');
      } catch (e) {}
      deferred = null;
      $('#installBtn').hidden = true;
    });
    window.addEventListener('appinstalled', function () {
      $('#installBtn').hidden = true;
      toast('التطبيق اتحفظ على جهازك');
    });

    if (hasPin()) lockUi('unlock');
    else lockUi('create');

    if ('serviceWorker' in navigator) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('sw.js').catch(function () {});
      });
    }
  }

  async function savePin() {
    var oldV = $('#pinOld').value.trim();
    var a = $('#pinNew').value.trim();
    var b = $('#pinNew2').value.trim();
    var msg = $('#pinMsg');
    msg.style.color = 'var(--red-soft)';
    if (!/^\d{4,6}$/.test(a)) { msg.textContent = 'الرمز الجديد 4 لـ6 أرقام.'; return; }
    if (a !== b) { msg.textContent = 'الرمزين الجديدين مش زي بعض.'; return; }
    var rec;
    try { rec = JSON.parse(localStorage.getItem(PIN_KEY)); } catch (e) { rec = null; }
    if (!rec) { msg.textContent = 'مفيش رمز محفوظ. اقفل وافتح التطبيق تاني.'; return; }
    var calc = await hashPin(oldV, unb64(rec.s));
    if (b64(calc) !== rec.h) { msg.textContent = 'الرمز الحالي غلط.'; return; }
    var salt = crypto.getRandomValues(new Uint8Array(16));
    var h = await hashPin(a, salt);
    localStorage.setItem(PIN_KEY, JSON.stringify({ v: 1, it: ITER, s: b64(salt), h: b64(h) }));
    msg.style.color = 'var(--ok)';
    msg.textContent = 'الرمز اتغير.';
    setTimeout(closePin, 900);
  }

  function closePin() { $('#pinWrap').hidden = true; }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
