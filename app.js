/* ══════════════════════════════════════════════
   مشاريعي: داشبورد دوحا
   منطق الصفحة: القفل، العرض، والتنقل
   ══════════════════════════════════════════════ */

(function () {
  'use strict';

  var PIN_KEY = 'doha.pin.v1';
  var THEME_KEY = 'doha.theme';
  var LOCK_AFTER_MS = 2 * 60 * 1000;
  var ITER = 120000;

  var DATA = null;
  var pinBuf = '';
  var pinMode = 'unlock';      // unlock | create | confirm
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
    el._t = setTimeout(function () { el.classList.remove('on'); }, 2600);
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

    // unlock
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
  async function loadData() {
    try {
      var res = await fetch('data.json?t=' + Date.now(), { cache: 'no-store' });
      if (!res.ok) throw new Error(res.status);
      DATA = await res.json();
    } catch (e) {
      $('#stats').innerHTML = '<p class="empty">مش قادر أقرا data.json. اتأكد إن الملف مرفوع جنب index.html.</p>';
      return;
    }
    renderAll();
  }

  var STATUS = {
    active: { label: 'شغال', cls: 'active', order: 1 },
    waiting: { label: 'مستني منك', cls: 'waiting', order: 0 },
    done: { label: 'خلص', cls: 'done', order: 2 },
    paused: { label: 'متوقف', cls: 'paused', order: 3 }
  };

  function statusOf(p) { return STATUS[p.status] || STATUS.active; }

  function renderAll() {
    renderHeader();
    renderStats();
    renderNeed();
    renderFeed();
    renderMini();
    renderFilters();
    renderCards();
    renderChat();
    renderMeta();
    document.title = 'مشاريعي | دوحا';
  }

  function renderHeader() {
    var h = new Date().getHours();
    var g = h < 12 ? 'صباح الخير' : h < 17 ? 'نهارك سعيد' : 'مساء الخير';
    $('#greet').textContent = g + ' يا دوحا';
    var now = new Date();
    var days = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
    var months = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
    $('#todayLine').textContent = days[now.getDay()] + '، ' + now.getDate() + ' ' + months[now.getMonth()] + ' ' + now.getFullYear();
    if (DATA && DATA.meta) {
      $('#sidebarFoot').innerHTML = 'آخر تحديث: ' + esc(DATA.meta.generated_label || '') + '<br>المصدر: ' + esc(DATA.meta.source || '');
    }
  }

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

  function renderStats() {
    var ps = allProjects();
    var live = ps.filter(function (p) { return p.status === 'active'; }).length;
    var wait = waitingItems().length;
    var meta = DATA.meta || {};
    var cards = [
      { k: 'مشاريع', v: ps.length, s: live + ' شغالين دلوقتي' },
      { k: 'مستني منك', v: wait, s: 'قرارات وحاجات واقفة', cls: 'is-red' },
      { k: 'شغل خلص', v: doneCount(), s: 'في ' + (meta.days || 14) + ' يوم', cls: 'is-ok' },
      { k: 'رسالة بعتها', v: meta.messages || 0, s: 'على ' + (meta.days || 14) + ' يوم' }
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
      var start = performance.now();
      var dur = 700;
      function tick(t) {
        var p = Math.min(1, (t - start) / dur);
        var eased = 1 - Math.pow(1 - p, 3);
        el.textContent = Math.round(target * eased);
        if (p < 1) requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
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
    $('#needList').classList.add('stagger');
    $$('#needList li').forEach(function (li) {
      li.style.cursor = 'pointer';
      li.addEventListener('click', function () { openSheet(li.getAttribute('data-open')); });
    });
  }

  function shortDay(label) {
    var parts = String(label || '').split('،');
    return (parts[1] || parts[0] || '').trim();
  }

  function renderFeed() {
    // آخر حاجة حصلت: من كل يوم أحدث، مرتين بالكتير، عشان الفيد يبان متنوع
    var rows = [];
    (DATA.timeline || []).forEach(function (d) {
      d.items.slice(-2).reverse().forEach(function (it) {
        rows.push({ day: shortDay(d.label), kind: it.kind, text: it.text });
      });
    });
    $('#feed').innerHTML = rows.slice(0, 7).map(function (r) {
      return '<li><span class="when">' + esc(r.day) + '</span>' +
        '<span>' + esc(r.text) + '</span></li>';
    }).join('');
  }

  function renderMini() {
    var ps = allProjects().slice().sort(function (a, b) {
      return statusOf(a).order - statusOf(b).order;
    });
    $('#miniGrid').innerHTML = ps.map(function (p) {
      var st = statusOf(p);
      return '<button type="button" class="mini" data-open="' + esc(p.id) + '">' +
        '<span class="nm">' + esc(p.name) + '</span>' +
        '<span class="bar"><i data-w="' + p.progress + '"></i></span>' +
        '<span class="foot"><span class="pct">' + p.progress + '%</span>' +
        '<span class="badge ' + st.cls + '">' + st.label + '</span></span>' +
        '</button>';
    }).join('');
    requestAnimationFrame(function () {
      $$('#miniGrid .bar i').forEach(function (b) { b.style.width = b.getAttribute('data-w') + '%'; });
    });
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
      return '<button type="button" class="card" data-open="' + esc(p.id) + '" style="--i:' + i + '">' +
        '<span class="card-top">' +
          '<span><span class="card-title">' + esc(p.name) + '</span>' +
          '<span class="card-sub" style="display:block">' + esc(p.sub || '') + '</span></span>' +
          '<span class="badge ' + st.cls + '">' + st.label + '</span>' +
        '</span>' +
        '<span class="card-prog"><span class="track"><i data-w="' + p.progress + '"></i></span>' +
        '<span class="num">' + p.progress + '%</span></span>' +
        '<span class="card-next"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-bolt"/></svg>' +
        '<span><b>الخطوة الجاية:</b> ' + esc(p.next || '') + '</span></span>' +
        '</button>';
    }).join('');
    $('#projectCards').classList.add('stagger');
    requestAnimationFrame(function () {
      $$('#projectCards .track i').forEach(function (b) { b.style.width = b.getAttribute('data-w') + '%'; });
    });
    $$('#projectCards .card').forEach(function (b) {
      b.addEventListener('click', function () { openSheet(b.getAttribute('data-open')); });
    });
  }

  function renderChat() {
    var days = DATA.timeline || [];
    var meta = DATA.meta || {};
    $('#chatMeta').textContent = (meta.messages || 0) + ' رسالة بعتها على ' + (meta.days || days.length) +
      ' يوم، من ' + (days.length ? days[days.length - 1].label.split('،')[1].trim() : '') +
      ' لـ' + (days.length ? days[0].label.split('،')[1].trim() : '') + '.';
    drawDays('');
  }

  var KIND = { ask: 'طلبك', did: 'اتعمل', decision: 'قرار', info: 'كلام' };

  function drawDays(q) {
    var days = DATA.timeline || [];
    var needle = q.trim();
    var shown = 0;
    var html = days.map(function (d) {
      var items = d.items.filter(function (it) {
        if (!needle) return true;
        return (it.text + ' ' + d.title + ' ' + d.label).indexOf(needle) > -1;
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
      ['آخر تحديث للبيانات', m.generated_label || ''],
      ['المصدر', m.source || ''],
      ['عدد رسايلك', String(m.messages || '')],
      ['الأيام', String(m.days || '')],
      ['الإصدار', m.version || '1.0'],
      ['صاحب الداشبورد', m.owner || '']
    ];
    $('#metaList').innerHTML = rows.map(function (r) {
      return '<li><span>' + esc(r[0]) + '</span><span>' + esc(r[1]) + '</span></li>';
    }).join('');
  }

  /* ───────── شيت التفاصيل ───────── */
  function openSheet(id) {
    var p = allProjects().filter(function (x) { return x.id === id; })[0];
    if (!p) return;
    var st = statusOf(p);
    $('#sheetTitle').textContent = p.name;
    $('#sheetSub').textContent = (p.sub || '') + ' · ' + st.label + ' ' + p.progress + '%';

    var h = '';
    h += '<div class="sec"><p class="summary">' + esc(p.summary || '') + '</p></div>';
    if (p.next) {
      h += '<div class="sec"><div class="next-box"><b>الخطوة الجاية</b>' + esc(p.next) + '</div></div>';
    }
    h += sec('done', 'خلص', 'i-check', p.done);
    h += sec('doing', 'شغال دلوقتي', 'i-bolt', p.doing);
    h += sec('wait', 'مستني منك', 'i-clock', p.waiting);
    h += sec('qs', 'أسئلة مفتوحة', 'i-ask', p.questions);

    if (p.links && p.links.length) {
      h += '<div class="sec"><h3><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-link"/></svg> لينكات</h3>' +
        '<div class="links">' + p.links.map(function (l) {
          return '<a href="' + esc(l.url) + '" target="_blank" rel="noopener">' +
            '<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-link"/></svg>' + esc(l.label) + '</a>';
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

  /* ───────── التنقل ───────── */
  function go(view) {
    $$('.view').forEach(function (v) { v.hidden = v.getAttribute('data-view') !== view; });
    $$('.nav-btn, .tab').forEach(function (b) { b.classList.toggle('is-on', b.getAttribute('data-view') === view); });
    var v = $('#view-' + view);
    if (v) {
      v.style.animation = 'none';
      void v.offsetWidth;
      v.style.animation = '';
    }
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
    // كيبورد القفل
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

    // تنقل
    $$('.nav-btn, .tab').forEach(function (b) {
      b.addEventListener('click', function () { go(b.getAttribute('data-view')); });
    });
    $$('[data-goto]').forEach(function (b) {
      b.addEventListener('click', function () { go(b.getAttribute('data-goto')); });
    });

    // شيت
    $('#sheetClose').addEventListener('click', closeSheet);
    $('#sheetScrim').addEventListener('click', closeSheet);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { closeSheet(); closePin(); }
    });

    // بحث
    $('#chatSearch').addEventListener('input', function (e) { drawDays(e.target.value); });

    // ثيم
    $('#themeBtn').addEventListener('click', toggleTheme);

    // قفل
    $('#lockBtn').addEventListener('click', function () {
      lockNow();
      toast('اتقفل');
    });

    // قفل تلقائي بعد غياب
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        hiddenAt = Date.now();
      } else if (hiddenAt && Date.now() - hiddenAt > LOCK_AFTER_MS && !$('#app').hidden) {
        lockNow();
      }
    });

    // تغيير الرمز
    $('#changePin').addEventListener('click', function () {
      $('#pinWrap').hidden = false;
      $('#pinMsg').textContent = '';
      $('#pinOld').value = $('#pinNew').value = $('#pinNew2').value = '';
    });
    $('#pinClose').addEventListener('click', closePin);
    $('#pinScrim').addEventListener('click', closePin);
    $('#pinSave').addEventListener('click', savePin);

    // تثبيت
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

    // ستارت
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

  function closePin() {
    $('#pinWrap').hidden = true;
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
