/* =========================================================
   동연 AI 오피스 · 미로 비서실
   오프라인 정적 앱 · localStorage 저장
   ========================================================= */
(function () {
  'use strict';

  var KEY = 'dongyeon-ai-office-v1';
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  var WEEK = ['일', '월', '화', '수', '목', '금', '토'];

  var ROOMS = {
    meeting: {
      name: '대회의실',
      icon: '🏛️',
      desc: '회의 안건과 결정 사항을 모으는 방이에요.',
      placeholder: '회의 안건, 결정 사항, 다음 회의 때 논의할 것을 적어 두세요.',
      seeds: ['정기 회의는 매주 화요일 오전 10시. 안건은 회의 전까지 이 방에 모아 두면 좋아요.']
    },
    command: {
      name: '미로 지휘실',
      icon: '🧭',
      desc: '동연님의 지시와 아이디어가 모이는 본부의 심장이에요.',
      placeholder: '지시사항이나 아이디어를 남겨 주세요. 순서대로 정리해 둘게요.',
      seeds: ['동연님의 지시와 아이디어를 이 방에 남겨 주세요. 제가 순서대로 정리할게요. 🧭']
    },
    lounge: {
      name: '핫딜 & 수다 라운지',
      icon: '☕',
      desc: '쉬어 가며 수다 떠는 곳. 핫딜 소식도 여기서 모여요.',
      placeholder: '핫딜 링크, 사고 싶은 것, 가벼운 잡담을 남겨 보세요.',
      seeds: ['쉬는 시간에 핫딜 링크나 잡담을 남겨 보세요. 커피는 각자 ☕']
    }
  };

  var ZONES = {
    meeting: { x: [8, 27], y: [17, 72] },
    command: { x: [36, 66], y: [18, 80] },
    lounge: { x: [75, 93], y: [17, 80] }
  };

  var BOT_DEFS = [
    { room: 'meeting', c: ['#8fc7f1', '#5b9ed6'] },
    { room: 'meeting', c: ['#f7bcd0', '#e58fae'] },
    { room: 'meeting', c: ['#a9dcc0', '#78c39b'] },
    { room: 'command', c: ['#c4b0f2', '#9d85dc'] },
    { room: 'command', c: ['#ffd79a', '#efb35b'] },
    { room: 'command', c: ['#f4a894', '#dd8168'] },
    { room: 'command', c: ['#9ddbe4', '#6cbfcc'] },
    { room: 'command', c: ['#e6b0ea', '#c885d2'] },
    { room: 'command', c: ['#b9c9f2', '#90a5dc'] },
    { room: 'command', c: ['#8fd7c1', '#5fb9a0'] },
    { room: 'lounge', c: ['#f2c6a8', '#dfa07f'] },
    { room: 'lounge', c: ['#d0bdf2', '#ad95e2'] },
    { room: 'lounge', c: ['#f6b6b6', '#e08b8b'] },
    { room: 'lounge', c: ['#a8d3f2', '#7fb2dd'] }
  ];

  var QUIPS = {
    meeting: ['회의 자료 정리 중이에요!', '안건은 제가 받아 둘게요.', '회의는 30분이면 충분해요.'],
    command: ['지시를 기다리고 있어요, 동연님!', '오늘 할 일 정리해 뒀어요.', '보고서 초안 만들고 있어요.'],
    lounge: ['커피 한 잔 하실래요?', '오늘 핫딜 떴어요!', '잠깐 쉬어 가요~']
  };

  var AI_DEFAULTS = [
    { id: 'chat', icon: '💬', label: '대화 요청', value: 24, max: 60, unit: '회', step: 1 },
    { id: 'image', icon: '🖼️', label: '이미지 생성', value: 3, max: 20, unit: '장', step: 1 },
    { id: 'credit', icon: '✨', label: '크레딧 사용', value: 360, max: 1000, unit: '크레딧', step: 20 }
  ];

  var state = null;
  var currentRoom = 'meeting';
  var toastTimer = null;
  var botEls = [];
  var mapSize = { w: 1, h: 1 };
  var lastT = 0;
  var rafId = null;

  /* ---------------- helpers ---------------- */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function uid() { return Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function todayKey(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function monthKey(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1);
  }
  function fmtClock(d) {
    var h = d.getHours();
    var ampm = h < 12 ? '오전' : '오후';
    var hh = h % 12 || 12;
    return ampm + ' ' + hh + ':' + pad(d.getMinutes());
  }
  function ago(ts) {
    var diff = Date.now() - ts;
    if (diff < 0) diff = 0;
    if (diff < 60e3) return '방금 전';
    if (diff < 3600e3) return Math.floor(diff / 60e3) + '분 전';
    if (diff < 86400e3) return Math.floor(diff / 3600e3) + '시간 전';
    if (diff < 604800e3) return Math.floor(diff / 86400e3) + '일 전';
    var d = new Date(ts);
    return (d.getMonth() + 1) + '월 ' + d.getDate() + '일';
  }
  function greeting() {
    var h = new Date().getHours();
    if (h < 4) return '늦은 밤에도 열일 중이시네요, 동연님 🌙';
    if (h < 11) return '좋은 아침이에요, 동연님 🌤️';
    if (h < 17) return '좋은 오후예요, 동연님 ☀️';
    if (h < 22) return '좋은 저녁이에요, 동연님 🌆';
    return '편안한 밤 보내세요, 동연님 🌙';
  }
  function clamp(n, min, max) { return Math.max(min, Math.min(max, n)); }

  function toast(msg) {
    var el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2200);
  }

  /* ---------------- state ---------------- */
  function defaultState() {
    var now = Date.now();
    var i;
    var rooms = {};
    Object.keys(ROOMS).forEach(function (k) {
      rooms[k] = {
        memos: ROOMS[k].seeds.map(function (t) {
          return { id: uid(), text: t, at: now - 1000 * 60 * 60 * 3 };
        })
      };
    });
    var items = AI_DEFAULTS.map(function (d) { return Object.assign({}, d); });
    var todos = [
      { id: uid(), text: '아침 루틴 체크', done: true, at: now - 8000e3 },
      { id: uid(), text: '대회의실 안건 정리하기', done: false, at: now - 7000e3 },
      { id: uid(), text: '핫딜 링크 확인하기', done: false, at: now - 6000e3 }
    ];
    var links = [
      { id: uid(), name: '네이버페이', url: 'https://pay.naver.com' },
      { id: uid(), name: '쿠팡', url: 'https://www.coupang.com' }
    ];
    return {
      theme: 'clay',
      motion: !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches),
      rooms: rooms,
      todos: todos,
      links: links,
      events: {},
      ai: { items: items },
      aiMemos: [],
      chats: { meeting: { a1: [], a2: [], a3: [] }, command: { a1: [], a2: [], a3: [] }, lounge: { a1: [], a2: [], a3: [] } },
      chatTargets: { meeting: 'a1', command: 'a1', lounge: 'a1' },
      debate: null,
      adopted: [],
      lotto: [],
      stock: { fx: STOCK_FX_DEFAULT, cash: { krw: 0, usd: 0 }, meta: null, edited: false, holdings: [] },
      activity: [
        { icon: '🏛️', text: '대회의실에 새 메모가 등록됐어요.', ts: now - 1000 * 60 * 42, read: false },
        { icon: '✨', text: '오늘의 AI 사용량을 확인해 보세요.', ts: now - 1000 * 60 * 130, read: false }
      ],
      lastRead: 0,
      currentRoom: 'meeting',
      viewMonth: monthKey(),
      selectedDate: todayKey()
    };
  }

  function normalize(raw) {
    var base = defaultState();
    if (!raw || typeof raw !== 'object') return base;
    var s = Object.assign({}, base, raw);

    s.theme = raw.theme === 'basic' ? 'basic' : 'clay';
    s.motion = raw.motion !== false;

    var rooms = {};
    Object.keys(ROOMS).forEach(function (k) {
      var r = raw.rooms && raw.rooms[k];
      var memos = r && Array.isArray(r.memos) ? r.memos : [];
      rooms[k] = {
        memos: memos.filter(function (m) { return m && typeof m.text === 'string'; }).map(function (m) {
          return { id: m.id || uid(), text: m.text, at: Number(m.at) || Date.now() };
        })
      };
    });
    s.rooms = rooms;

    s.todos = (Array.isArray(raw.todos) ? raw.todos : []).filter(function (t) {
      return t && typeof t.text === 'string';
    }).map(function (t) {
      return { id: t.id || uid(), text: t.text, done: !!t.done, at: Number(t.at) || Date.now() };
    });

    s.links = (Array.isArray(raw.links) ? raw.links : base.links).filter(function (l) {
      return l && typeof l.name === 'string' && typeof l.url === 'string';
    }).map(function (l) {
      return { id: l.id || uid(), name: l.name, url: l.url };
    });

    s.events = (raw.events && typeof raw.events === 'object' && !Array.isArray(raw.events)) ? raw.events : {};

    var storedItems = raw.ai && Array.isArray(raw.ai.items) ? raw.ai.items : [];
    s.ai = {
      items: AI_DEFAULTS.map(function (def) {
        var found = null;
        storedItems.forEach(function (it) { if (it && it.id === def.id) found = it; });
        var out = Object.assign({}, def);
        if (found && Number.isFinite(Number(found.value))) {
          out.value = clamp(Number(found.value), 0, def.max);
        }
        return out;
      })
    };

    s.aiMemos = (Array.isArray(raw.aiMemos) ? raw.aiMemos : []).filter(function (m) {
      return m && typeof m.text === 'string';
    }).map(function (m) {
      return { id: m.id || uid(), text: m.text, at: Number(m.at) || Date.now() };
    });

    s.chats = {};
    s.chatTargets = {};
    var TARGET_IDS = ['a1', 'a2', 'a3'];
    // 예전 'miro / gemini' 대화는 비서 1·2의 스레드로 옮긴다.
    var TARGET_SRC = { a1: ['a1', 'miro'], a2: ['a2', 'gemini'], a3: ['a3'] };
    var TARGET_LEGACY = { miro: 'a1', gemini: 'a2' };
    Object.keys(ROOMS).forEach(function (k) {
      var src = raw.chats && raw.chats[k];
      // 이전 버전(배열)은 비서 1 대화로 옮겨 둔다.
      if (Array.isArray(src)) src = { a1: src };
      s.chats[k] = {};
      TARGET_IDS.forEach(function (t) {
        var arr = [];
        TARGET_SRC[t].forEach(function (keyName) {
          if (src && Array.isArray(src[keyName])) arr = arr.concat(src[keyName]);
        });
        arr.sort(function (a, b) { return (Number(a && a.at) || 0) - (Number(b && b.at) || 0); });
        s.chats[k][t] = arr.filter(function (m) {
          return m && (m.role === 'user' || m.role === 'model') && typeof m.text === 'string' && m.text;
        }).map(function (m) {
          return { id: m.id || uid(), role: m.role, text: m.text, who: typeof m.who === 'string' ? m.who : '', src: Number(m.src) || 0, at: Number(m.at) || Date.now() };
        }).slice(-80);
      });
      var ct = raw.chatTargets && raw.chatTargets[k];
      s.chatTargets[k] = TARGET_IDS.indexOf(ct) >= 0 ? ct : (TARGET_LEGACY[ct] || 'a1');
    });

    var deb = raw.debate;
    s.debate = null;
    if (deb && typeof deb === 'object' && typeof deb.agenda === 'string' && deb.answers && typeof deb.answers === 'object') {
      var answers = {};
      TARGET_IDS.forEach(function (t) {
        var a = null;
        TARGET_SRC[t].forEach(function (keyName) { if (!a && deb.answers[keyName]) a = deb.answers[keyName]; });
        if (!a || typeof a !== 'object') return;
        if (typeof a.text === 'string' && a.text) {
          answers[t] = { text: a.text, model: typeof a.model === 'string' ? a.model : '', provider: typeof a.provider === 'string' ? a.provider : '', src: Number(a.src) || 0, at: Number(a.at) || Date.now() };
        } else if (typeof a.error === 'string') {
          answers[t] = { error: a.error, model: typeof a.model === 'string' ? a.model : '', provider: typeof a.provider === 'string' ? a.provider : '', at: Number(a.at) || Date.now() };
        }
      });
      var kept = Object.keys(answers).length > 0;
      s.debate = kept ? { id: deb.id || uid(), agenda: deb.agenda, at: Number(deb.at) || Date.now(), answers: answers } : null;
    }

    s.adopted = (Array.isArray(raw.adopted) ? raw.adopted : []).map(function (x) {
      if (!x || typeof x.agenda !== 'string' || typeof x.text !== 'string' || typeof x.target !== 'string') return null;
      var target = TARGET_IDS.indexOf(x.target) >= 0 ? x.target : TARGET_LEGACY[x.target];
      if (!target) return null;
      return {
        id: x.id || uid(),
        debateId: x.debateId || '',
        agenda: x.agenda,
        target: target,
        text: x.text,
        model: typeof x.model === 'string' ? x.model : '',
        when: typeof x.when === 'string' ? x.when : '',
        at: Number(x.at) || Date.now()
      };
    }).filter(Boolean).slice(0, 10);

    s.lotto = (Array.isArray(raw.lotto) ? raw.lotto : []).filter(function (l) {
      return l && Array.isArray(l.numbers) && l.numbers.length === 6;
    }).slice(0, 20).map(function (l) {
      return { id: l.id || uid(), numbers: l.numbers.map(Number), at: Number(l.at) || Date.now() };
    });

    s.stock = normalizeStock(raw.stock);

    s.activity = (Array.isArray(raw.activity) ? raw.activity : base.activity).filter(function (a) {
      return a && typeof a.text === 'string';
    }).slice(0, 40);

    s.lastRead = Number.isFinite(Number(raw.lastRead)) ? Number(raw.lastRead) : 0;
    s.currentRoom = ROOMS[raw.currentRoom] ? raw.currentRoom : 'meeting';
    s.viewMonth = /^\d{4}-\d{2}$/.test(raw.viewMonth || '') ? raw.viewMonth : monthKey();
    s.selectedDate = /^\d{4}-\d{2}-\d{2}$/.test(raw.selectedDate || '') ? raw.selectedDate : todayKey();
    return s;
  }

  function load() {
    var raw = null;
    try {
      var txt = localStorage.getItem(KEY);
      if (txt) raw = JSON.parse(txt);
    } catch (e) { raw = null; }
    return normalize(raw);
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* private mode */ }
  }

  function logActivity(icon, text) {
    state.activity.unshift({ icon: icon, text: text, ts: Date.now(), read: false });
    if (state.activity.length > 40) state.activity.length = 40;
    save();
    renderBell();
  }

  /* ---------------- preferences ---------------- */
  function applyPrefs() {
    document.documentElement.setAttribute('data-theme', state.theme);
    document.documentElement.setAttribute('data-motion', state.motion ? 'on' : 'off');
    $$('[data-theme-btn]').forEach(function (b) {
      var on = b.getAttribute('data-theme-btn') === state.theme;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var mb = $('#motionBtn');
    mb.setAttribute('aria-pressed', state.motion ? 'true' : 'false');
    var mb2 = $('#motionBtn2');
    mb2.setAttribute('aria-pressed', state.motion ? 'true' : 'false');
    $$('.motion-label').forEach(function (el) {
      el.textContent = '움직임 ' + (state.motion ? 'ON' : 'OFF');
    });
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', state.theme === 'clay' ? '#fdf2ea' : '#f6efe3');
  }

  function toggleTheme(next) {
    state.theme = next === 'basic' ? 'basic' : 'clay';
    save();
    applyPrefs();
  }

  function toggleMotion() {
    state.motion = !state.motion;
    save();
    applyPrefs();
    if (state.motion) lastT = performance.now();
    toast('움직임을 ' + (state.motion ? '켰어요 ✨' : '껐어요'));
  }

  /* ---------------- clock / greeting ---------------- */
  function renderClock() {
    var now = new Date();
    var chip = $('#clockChip');
    if (chip) chip.textContent = '🕘 ' + fmtClock(now);
    var wd = $('#welcomeDate');
    if (wd) wd.textContent = (now.getMonth() + 1) + '월 ' + now.getDate() + '일 ' + WEEK[now.getDay()] + '요일';
    var t = $('#welcomeTitle');
    if (t) t.textContent = greeting();
    var dd = $('#dashDate');
    if (dd) dd.textContent = now.getFullYear() + '년 ' + (now.getMonth() + 1) + '월 ' + now.getDate() + '일 ' + WEEK[now.getDay()] + '요일';
  }

  /* ---------------- bots ---------------- */
  function botSVG(i, c1, c2) {
    return '<svg class="bot-svg" viewBox="0 0 64 74" xmlns="http://www.w3.org/2000/svg">' +
      '<defs><linearGradient id="botg' + i + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="' + c1 + '"/><stop offset="1" stop-color="' + c2 + '"/></linearGradient></defs>' +
      '<ellipse cx="32" cy="69" rx="14" ry="3.4" fill="rgba(70,45,25,.18)"/>' +
      '<g class="bot-runner">' +
      '<line x1="32" y1="15" x2="32" y2="7.5" stroke="' + c2 + '" stroke-width="2.6" stroke-linecap="round"/>' +
      '<circle cx="32" cy="6" r="3" fill="' + c1 + '"/>' +
      '<rect x="12" y="15" width="40" height="47" rx="19" fill="url(#botg' + i + ')"/>' +
      '<ellipse cx="22" cy="29.5" rx="6.4" ry="7" fill="#fffdfb"/>' +
      '<circle cx="23" cy="30.5" r="3" fill="#3a2f2a"/>' +
      '<ellipse cx="42" cy="29.5" rx="6.4" ry="7" fill="#fffdfb"/>' +
      '<circle cx="43" cy="30.5" r="3" fill="#3a2f2a"/>' +
      '<circle cx="16.5" cy="40.5" r="3.4" fill="rgba(255,110,120,.32)"/>' +
      '<circle cx="47.5" cy="40.5" r="3.4" fill="rgba(255,110,120,.32)"/>' +
      '<path d="M28 42.5 q4 4 8 0" fill="none" stroke="#5a4032" stroke-width="2" stroke-linecap="round" opacity=".85"/>' +
      '<ellipse cx="10" cy="45" rx="3.6" ry="5.6" fill="' + c2 + '"/>' +
      '<ellipse cx="54" cy="45" rx="3.6" ry="5.6" fill="' + c2 + '"/>' +
      '</g></svg>';
  }

  function buildBots() {
    var wrap = $('#bots');
    if (!wrap) return;
    wrap.innerHTML = '';
    botEls = BOT_DEFS.map(function (def, i) {
      var z = ZONES[def.room];
      var el = document.createElement('div');
      el.className = 'bot';
      el.setAttribute('role', 'img');
      el.setAttribute('aria-label', '오피스 봇');
      el.innerHTML = botSVG(i, def.c[0], def.c[1]);
      var runner = el.querySelector('.bot-runner');
      if (runner) runner.style.animationDelay = (-Math.random() * 2.4).toFixed(2) + 's';
      wrap.appendChild(el);

      var b = {
        el: el,
        room: def.room,
        x: (z.x[0] + Math.random() * (z.x[1] - z.x[0])) / 100,
        y: (z.y[0] + Math.random() * (z.y[1] - z.y[0])) / 100,
        vx: (Math.random() < 0.5 ? -1 : 1) * (0.012 + Math.random() * 0.018),
        vy: (Math.random() < 0.5 ? -1 : 1) * (0.008 + Math.random() * 0.014),
        minX: z.x[0] / 100, maxX: z.x[1] / 100,
        minY: z.y[0] / 100, maxY: z.y[1] / 100,
        bubbleEl: null,
        hideTimer: null
      };
      el.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var list = QUIPS[b.room] || ['안녕하세요!'];
        var text = list[Math.floor(Math.random() * list.length)];
        if (!b.bubbleEl) {
          b.bubbleEl = document.createElement('div');
          b.bubbleEl.className = 'bubble';
          el.appendChild(b.bubbleEl);
        }
        b.bubbleEl.textContent = text;
        b.bubbleEl.classList.add('show');
        clearTimeout(b.hideTimer);
        b.hideTimer = setTimeout(function () { b.bubbleEl.classList.remove('show'); }, 3200);
      });
      return b;
    });
    measureMap();
    paintBots();
  }

  function measureMap() {
    var map = $('#map');
    if (!map) return;
    var r = map.getBoundingClientRect();
    if (r.width > 0) {
      mapSize.w = r.width;
      mapSize.h = r.height;
    }
  }

  function paintBots() {
    botEls.forEach(function (b) {
      b.el.style.transform = 'translate(-50%, -50%) translate(' +
        (b.x * mapSize.w).toFixed(1) + 'px,' + (b.y * mapSize.h).toFixed(1) + 'px)';
      b.el.style.zIndex = String(1 + Math.round(b.y * 4));
    });
  }

  function startBots() {
    if (rafId) return;
    lastT = performance.now();
    var loop = function (t) {
      var dt = Math.min(0.05, (t - lastT) / 1000);
      lastT = t;
      if (state.motion && !document.hidden) {
        var changed = false;
        botEls.forEach(function (b) {
          b.x += b.vx * dt;
          b.y += b.vy * dt;
          if (b.x < b.minX) { b.x = b.minX; b.vx = Math.abs(b.vx); }
          if (b.x > b.maxX) { b.x = b.maxX; b.vx = -Math.abs(b.vx); }
          if (b.y < b.minY) { b.y = b.minY; b.vy = Math.abs(b.vy); }
          if (b.y > b.maxY) { b.y = b.maxY; b.vy = -Math.abs(b.vy); }
          if (Math.random() < 0.22 * dt) {
            b.vx = (b.vx > 0 ? 1 : -1) * (0.01 + Math.random() * 0.02);
            b.vy = (b.vy > 0 ? 1 : -1) * (0.007 + Math.random() * 0.015);
          }
          changed = true;
        });
        if (changed) paintBots();
      }
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
  }

  /* ---------------- tabs / rooms ---------------- */
  function goTab(name) {
    $$('.tab-btn').forEach(function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-tab') === name);
      b.setAttribute('aria-current', b.getAttribute('data-tab') === name ? 'page' : 'false');
    });
    $$('.panel').forEach(function (p) {
      p.classList.toggle('is-active', p.getAttribute('data-panel') === name);
    });
    closeBell();
    window.scrollTo({ top: 0, behavior: 'auto' });
    if (name === 'chat') tgEnterTab();
    if (name === 'stock') renderStock();
  }

  function goRoom(key) {
    if (!ROOMS[key]) return;
    currentRoom = key;
    state.currentRoom = key;
    save();
    renderRoomPanel();
    goTab('rooms');
  }

  function renderRoomPanel() {
    var room = ROOMS[currentRoom];
    $('#roomIcon').textContent = room.icon;
    $('#roomName').textContent = room.name;
    $('#roomDesc').textContent = room.desc;
    $('#memoLabel').textContent = '새 메모 · ' + room.name;
    $('#memoInput').placeholder = room.placeholder;

    $$('#roomTabs button').forEach(function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-room') === currentRoom);
    });

    var debateCard = $('#debateCard');
    if (debateCard) debateCard.hidden = currentRoom !== 'meeting';
    renderChat();
    renderDebate();

    var memos = state.rooms[currentRoom].memos;
    $('#roomMemoCount').textContent = memos.length;
    $('#memoCountPill').textContent = memos.length;
    $('#clearMemos').hidden = memos.length === 0;

    var list = $('#memoList');
    if (!memos.length) {
      list.innerHTML = '<div class="empty-state"><b>아직 메모가 없어요</b>' + esc(room.name) + '의 첫 메모를 남겨 보세요.</div>';
      return;
    }
    list.innerHTML = memos.map(function (m) {
      return '<div class="memo-item">' +
        '<div class="memo-body"><p>' + esc(m.text) + '</p>' +
        '<span class="memo-time">' + esc(ago(m.at)) + '</span></div>' +
        '<button type="button" class="del" data-del-memo="' + esc(m.id) + '" aria-label="메모 삭제">✕</button>' +
        '</div>';
    }).join('');
  }

  function renderRoomCards() {
    var wrap = $('#roomCards');
    var html = Object.keys(ROOMS).map(function (k) {
      var room = ROOMS[k];
      var memos = state.rooms[k].memos;
      var latest = memos[0];
      var text = latest ? latest.text : '아직 메모가 없어요. 첫 메모를 남겨 보세요.';
      return '<button type="button" class="room-card" data-room="' + k + '" aria-label="' + esc(room.name) + ' 입장">' +
        '<span class="icon" aria-hidden="true">' + room.icon + '</span>' +
        '<span class="rc-body"><span class="rc-title">' + esc(room.name) + '</span><span class="rc-desc">' + esc(text) + '</span></span>' +
        '<span class="go">입장 →</span>' +
        '</button>';
    }).join('');
    wrap.innerHTML = html;
    $('#botCount').textContent = BOT_DEFS.length;
    $('#roomNote').textContent = '방 3곳 · 봇 ' + BOT_DEFS.length + '명 근무 중';
  }

  /* ---------------- memos ---------------- */
  function addMemo(text) {
    text = String(text || '').trim();
    if (!text) { toast('메모 내용을 적어 주세요 ✍️'); return false; }
    var room = ROOMS[currentRoom];
    state.rooms[currentRoom].memos.unshift({ id: uid(), text: text, at: Date.now() });
    save();
    renderRoomPanel();
    renderRoomCards();
    logActivity(room.icon, '[' + room.name + '] 새 메모가 등록됐어요.');
    toast('메모를 저장했어요 ✍️');
    return true;
  }

  function deleteMemo(id) {
    var memos = state.rooms[currentRoom].memos;
    var before = memos.length;
    state.rooms[currentRoom].memos = memos.filter(function (m) { return m.id !== id; });
    if (state.rooms[currentRoom].memos.length === before) return;
    save();
    renderRoomPanel();
    renderRoomCards();
    toast('메모를 삭제했어요');
  }

  /* ---------------- dashboard ---------------- */
  function renderTodos() {
    var list = $('#todoList');
    var todos = state.todos;
    var done = todos.filter(function (t) { return t.done; }).length;
    $('#todoCount').textContent = done + ' / ' + todos.length;
    $('#todoBar').style.width = (todos.length ? Math.round(done / todos.length * 100) : 0) + '%';

    if (!todos.length) {
      list.innerHTML = '<li class="empty-state"><b>오늘 할 일이 비어 있어요</b>첫 할 일을 추가해 보세요.</li>';
      return;
    }
    list.innerHTML = todos.map(function (t) {
      return '<li class="todo-item' + (t.done ? ' done' : '') + '">' +
        '<input type="checkbox" data-todo-toggle="' + esc(t.id) + '"' + (t.done ? ' checked' : '') +
        ' aria-label="' + esc(t.text) + ' 완료">' +
        '<span class="todo-text">' + esc(t.text) + '</span>' +
        '<button type="button" class="del" data-del-todo="' + esc(t.id) + '" aria-label="할 일 삭제">✕</button>' +
        '</li>';
    }).join('');
  }

  function addTodo(text) {
    text = String(text || '').trim();
    if (!text) return false;
    state.todos.push({ id: uid(), text: text, done: false, at: Date.now() });
    save();
    renderTodos();
    toast('할 일을 추가했어요');
    return true;
  }

  function toggleTodo(id) {
    var t = state.todos.filter(function (x) { return x.id === id; })[0];
    if (!t) return;
    t.done = !t.done;
    save();
    renderTodos();
    if (t.done) {
      logActivity('✅', '할 일을 완료했어요: ' + t.text);
      toast('완료! 🎉');
    }
  }

  function renderLinks() {
    var list = $('#linkList');
    $('#linkCount').textContent = state.links.length;
    if (!state.links.length) {
      list.innerHTML = '<li class="empty-state"><b>링크가 없어요</b>자주 쓰는 사이트를 추가해 보세요.</li>';
      return;
    }
    list.innerHTML = state.links.map(function (l) {
      var host = '';
      try { host = new URL(l.url).hostname.replace(/^www\./, ''); } catch (e) { host = l.url; }
      return '<li class="link-item">' +
        '<span class="link-avatar" aria-hidden="true">' + esc(l.name.slice(0, 1)) + '</span>' +
        '<span class="link-main"><a href="' + esc(l.url) + '" target="_blank" rel="noopener noreferrer">' + esc(l.name) + '</a>' +
        '<span class="link-host">' + esc(host) + '</span></span>' +
        '<a class="link-open" href="' + esc(l.url) + '" target="_blank" rel="noopener noreferrer" aria-label="' + esc(l.name) + ' 열기">↗</a>' +
        '<button type="button" class="del" data-del-link="' + esc(l.id) + '" aria-label="링크 삭제">✕</button>' +
        '</li>';
    }).join('');
  }

  function normalizeUrl(u) {
    u = String(u || '').trim();
    if (!u) return '';
    if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
    try {
      var parsed = new URL(u);
      if (!parsed.hostname || parsed.hostname.indexOf('.') < 0) return '';
      return parsed.href;
    } catch (e) { return ''; }
  }

  function addLink(name, url) {
    name = String(name || '').trim();
    if (!name) { toast('이름을 적어 주세요'); return false; }
    var full = normalizeUrl(url);
    if (!full) { toast('주소를 확인해 주세요'); return false; }
    state.links.push({ id: uid(), name: name, url: full });
    save();
    renderLinks();
    logActivity('🔖', '자주 가는 링크에 "' + name + '"을(를) 추가했어요.');
    toast('링크를 추가했어요');
    return true;
  }

  /* ---------------- calendar ---------------- */
  function renderCalendar() {
    var parts = state.viewMonth.split('-');
    var y = Number(parts[0]);
    var m = Number(parts[1]);
    var first = new Date(y, m - 1, 1);
    var startDow = first.getDay();
    var days = new Date(y, m, 0).getDate();
    var today = todayKey();

    $('#calTitle').textContent = y + '년 ' + m + '월';

    var html = '';
    for (var i = 0; i < startDow; i++) html += '<span class="cal-day blank" aria-hidden="true"></span>';
    for (var d = 1; d <= days; d++) {
      var key = y + '-' + pad(m) + '-' + pad(d);
      var evs = state.events[key] || [];
      var cls = 'cal-day';
      if (key === today) cls += ' today';
      if (key === state.selectedDate) cls += ' selected';
      var dots = evs.length ? '<span class="dots" aria-hidden="true">' +
        new Array(Math.min(evs.length, 3) + 1).join('<i></i>') + '</span>' : '';
      html += '<button type="button" class="' + cls + '" data-date="' + key + '" ' +
        'aria-label="' + (m + '월 ' + d + '일, 일정 ' + evs.length + '개') + (key === state.selectedDate ? ', 선택됨' : '') + '">' +
        '<span class="num">' + d + '</span>' + dots + '</button>';
    }
    $('#calGrid').innerHTML = html;
    renderDay();
  }

  function renderDay() {
    var parts = state.selectedDate.split('-');
    var y = Number(parts[0]);
    var m = Number(parts[1]);
    var d = Number(parts[2]);
    var dow = new Date(y, m - 1, d).getDay();
    $('#dayTitle').textContent = m + '월 ' + d + '일 (' + WEEK[dow] + ')';

    var evs = state.events[state.selectedDate] || [];
    $('#dayCount').textContent = evs.length;
    var list = $('#eventList');
    if (!evs.length) {
      list.innerHTML = '<li class="empty-state"><b>이날 일정이 없어요</b>아래에 일정이나 메모를 추가해 보세요.</li>';
      return;
    }
    list.innerHTML = evs.map(function (e) {
      return '<li class="event-item"><span class="bullet" aria-hidden="true"></span>' +
        '<div><p>' + esc(e.text) + '</p><time>' + esc(ago(e.at)) + '</time></div>' +
        '<button type="button" class="del" data-del-event="' + esc(e.id) + '" aria-label="일정 삭제">✕</button></li>';
    }).join('');
  }

  function addEvent(text) {
    text = String(text || '').trim();
    if (!text) return false;
    var key = state.selectedDate;
    if (!state.events[key]) state.events[key] = [];
    state.events[key].push({ id: uid(), text: text, at: Date.now() });
    save();
    renderCalendar();
    var p = key.split('-');
    logActivity('📅', (Number(p[1])) + '월 ' + (Number(p[2])) + '일에 일정을 추가했어요.');
    toast('일정을 추가했어요');
    return true;
  }

  function shiftMonth(delta) {
    var parts = state.viewMonth.split('-');
    var d = new Date(Number(parts[0]), Number(parts[1]) - 1 + delta, 1);
    state.viewMonth = monthKey(d);
    if (state.selectedDate.slice(0, 7) !== state.viewMonth) {
      state.selectedDate = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-01';
    }
    save();
    renderCalendar();
  }

  function goToday() {
    var now = new Date();
    state.viewMonth = monthKey(now);
    state.selectedDate = todayKey(now);
    save();
    renderCalendar();
  }

  /* ---------------- AI quota ---------------- */
  function renderAI() {
    var wrap = $('#gauges');
    wrap.innerHTML = state.ai.items.map(function (it) {
      var pct = clamp(Math.round(it.value / it.max * 100), 0, 100);
      return '<div class="gauge">' +
        '<div class="gauge-top"><span aria-hidden="true">' + it.icon + '</span>' + esc(it.label) +
        '<span class="value">' + it.value + ' / ' + it.max + ' ' + esc(it.unit) + '</span></div>' +
        '<div class="gauge-bar" role="progressbar" aria-valuemin="0" aria-valuemax="' + it.max +
        '" aria-valuenow="' + it.value + '" aria-label="' + esc(it.label) + '"><i style="width:' + pct + '%"></i></div>' +
        '<div class="gauge-ctrl"><span class="gauge-unit">' + pct + '% 사용</span>' +
        '<button type="button" data-ai-id="' + it.id + '" data-delta="-1" aria-label="' + esc(it.label) + ' 줄이기"' +
        (it.value <= 0 ? ' disabled' : '') + '>－</button>' +
        '<button type="button" data-ai-id="' + it.id + '" data-delta="1" aria-label="' + esc(it.label) + ' 늘리기"' +
        (it.value >= it.max ? ' disabled' : '') + '>＋</button>' +
        '</div></div>';
    }).join('');

    var memos = state.aiMemos;
    $('#aiMemoCount').textContent = memos.length;
    var list = $('#aiMemos');
    if (!memos.length) {
      list.innerHTML = '<li class="empty-state"><b>사용 메모가 없어요</b>오늘 쓴 양이나 아낄 계획을 적어 보세요.</li>';
    } else {
      list.innerHTML = memos.map(function (m) {
        return '<li class="memo-item"><div class="memo-body"><p>' + esc(m.text) + '</p>' +
          '<span class="memo-time">' + esc(ago(m.at)) + '</span></div>' +
          '<button type="button" class="del" data-del-ai="' + esc(m.id) + '" aria-label="메모 삭제">✕</button></li>';
      }).join('');
    }
  }

  function adjustAI(id, delta) {
    var item = null;
    state.ai.items.forEach(function (it) { if (it.id === id) item = it; });
    if (!item) return;
    var next = clamp(item.value + delta * item.step, 0, item.max);
    if (next === item.value) return;
    item.value = next;
    save();
    renderAI();
  }

  function resetAI() {
    state.ai.items = AI_DEFAULTS.map(function (d) { return Object.assign({}, d); });
    save();
    renderAI();
    toast('사용량을 기본값으로 되돌렸어요');
  }

  /* ---------------- lotto ---------------- */
  function ballClass(n) {
    if (n <= 10) return 'r1';
    if (n <= 20) return 'r2';
    if (n <= 30) return 'r3';
    if (n <= 40) return 'r4';
    return 'r5';
  }

  function drawLotto() {
    var picked = [];
    while (picked.length < 6) {
      var n = 1 + Math.floor(Math.random() * 45);
      if (picked.indexOf(n) < 0) picked.push(n);
    }
    picked.sort(function (a, b) { return a - b; });

    $('#lottoBalls').innerHTML = picked.map(function (n, i) {
      return '<span class="ball ' + ballClass(n) + '" style="animation-delay:' + (i * 55) + 'ms">' + n + '</span>';
    }).join('');

    state.lotto.unshift({ id: uid(), numbers: picked, at: Date.now() });
    if (state.lotto.length > 20) state.lotto.length = 20;
    save();
    renderLottoList();
    logActivity('🎯', '로또 번호 6개를 뽑았어요: ' + picked.join(', '));
    toast('번호 6개를 뽑아 저장했어요 🎲');
  }

  function renderLottoList() {
    var list = $('#lottoList');
    $('#lottoCount').textContent = state.lotto.length;
    if (!state.lotto.length) {
      list.innerHTML = '<li class="empty-state"><b>저장한 번호가 없어요</b>위에서 번호를 뽑아 보세요.</li>';
      return;
    }
    list.innerHTML = state.lotto.map(function (l) {
      var d = new Date(l.at);
      var label = (d.getMonth() + 1) + '/' + d.getDate() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
      return '<li class="lotto-row"><span class="date">' + label + '</span>' +
        '<span class="mini-balls">' + l.numbers.map(function (n) {
          return '<span class="mini-ball ' + ballClass(n) + '">' + n + '</span>';
        }).join('') + '</span>' +
        '<button type="button" class="del" data-del-lotto="' + esc(l.id) + '" aria-label="저장한 번호 삭제">✕</button></li>';
    }).join('');
  }

  /* ---------------- 주식 포트폴리오 (📈 주식) ---------------- */
  /* 보유 종목은 이 브라우저(localStorage)에만 저장하고, 공개 저장소에는 암호화 파일(data/portfolio.enc.json)만 둔다. */
  var STOCK_FX_DEFAULT = 1380;
  var STOCK_MAX = 200;
  var STOCK_FILE = 'data/portfolio.enc.json';
  var STOCK_PALETTE = ['#d97c5e', '#e0a95f', '#b9a04f', '#7fb98f', '#63a8c0', '#8b8fd6', '#bd8ac4', '#a99a8b'];
  var STOCK_SECTORS = ['게임', '미디어·콘텐츠', 'VFX·미디어', '반도체·AI', '인터넷·플랫폼', '소프트웨어', '자동차·모빌리티', '디스플레이', '우주·모빌리티', '전력망·원자력', '바이오', 'ETF·S&P500', 'ETF·나스닥100', 'ETF·반도체', 'ETF·배당커버드콜', '기타'];
  var STOCK_REF = [
    { key: 'sp500', name: 'S&P500', icon: '🇺🇸', pc: 40, desc: '미국 대형주 500곳 · 30년 복리의 기본 축' },
    { key: 'nasdaq100', name: '나스닥100', icon: '💻', pc: 25, desc: '기술·플랫폼 성장주 · 변동성 큰 대신 성장 기대' },
    { key: 'ai', name: 'AI·반도체', icon: '🤖', pc: 15, desc: 'AI 인프라와 반도체 · 사이클이 큰 대신 탄력' },
    { key: 'power', name: '전력망·원자력', icon: '⚡', pc: 10, desc: '전력 수요와 원전 재개 · 방어와 성장의 중간' },
    { key: 'bio', name: '바이오', icon: '🧬', pc: 10, desc: '헬스케어·바이오 · 경기와 덜 움직이는 분산 축' }
  ];
  /* 참고 배분에 대략 맞춰 보기 위한 분류 연결 (정확한 분류가 아니라 큰 흐름만 본다) */
  var STOCK_REF_OF = {
    'ETF·S&P500': 'sp500',
    'ETF·나스닥100': 'nasdaq100',
    'ETF·배당커버드콜': 'nasdaq100',
    '소프트웨어': 'nasdaq100',
    'ETF·반도체': 'ai',
    '반도체·AI': 'ai',
    '전력망·원자력': 'power',
    '바이오': 'bio'
  };
  var STOCK_SAMPLE = [
    { market: 'kr', name: '예시전자', ticker: '000000', sector: '기타', qty: 30, avg: 68000, price: 74500 },
    { market: 'kr', name: '예시게임', ticker: '000001', sector: '게임', qty: 20, avg: 15000, price: 12300 },
    { market: 'us', name: 'Example Index ETF', ticker: 'EXMPL', sector: 'ETF·S&P500', qty: 12, avg: 118.5, price: 176.4 },
    { market: 'us', name: 'Example Bio', ticker: 'EXBIO', sector: '바이오', qty: 8, avg: 42, price: 38.5 }
  ];

  var stockDemo = false;
  var stockEditId = null;
  var stockFxTimer = null;
  var STOCK_BASE = { loaded: false, busy: false, payload: null, error: '' };

  function stockNum(v) {
    var n = Number(String(v == null ? '' : v).replace(/[,\s₩$원]/g, ''));
    return isFinite(n) ? n : 0;
  }

  function normalizeStock(raw) {
    var out = { fx: STOCK_FX_DEFAULT, cash: { krw: 0, usd: 0 }, meta: null, edited: false, holdings: [] };
    if (!raw || typeof raw !== 'object') return out;
    var fx = Number(raw.fx);
    if (isFinite(fx) && fx > 0) out.fx = Math.min(100000, fx);
    if (raw.cash && typeof raw.cash === 'object') {
      out.cash = { krw: Math.max(0, stockNum(raw.cash.krw)), usd: Math.max(0, stockNum(raw.cash.usd)) };
    }
    if (raw.meta && typeof raw.meta === 'object') {
      out.meta = {
        asOf: typeof raw.meta.asOf === 'string' ? raw.meta.asOf.slice(0, 20) : '',
        source: typeof raw.meta.source === 'string' ? raw.meta.source.slice(0, 40) : '',
        valueKrw: Number(raw.meta.valueKrw) || 0,
        pnlKrw: Number(raw.meta.pnlKrw) || 0,
        retPct: Number(raw.meta.retPct) || 0
      };
    }
    out.edited = !!raw.edited;
    var arr = Array.isArray(raw.holdings) ? raw.holdings : [];
    out.holdings = arr.filter(function (h) {
      return h && typeof h === 'object' && typeof h.name === 'string' && h.name.trim();
    }).map(function (h) {
      return {
        id: typeof h.id === 'string' && h.id ? h.id : uid(),
        market: h.market === 'us' ? 'us' : 'kr',
        name: h.name.trim().slice(0, 40),
        ticker: typeof h.ticker === 'string' ? h.ticker.trim().slice(0, 12) : '',
        sector: typeof h.sector === 'string' && h.sector.trim() ? h.sector.trim().slice(0, 20) : '기타',
        qty: Math.max(0, stockNum(h.qty)),
        avg: Math.max(0, stockNum(h.avg)),
        price: Math.max(0, stockNum(h.price)),
        at: Number(h.at) || Date.now()
      };
    }).slice(0, STOCK_MAX);
    return out;
  }

  function stockPayloadToState(payload) {
    var p = payload && typeof payload === 'object' ? payload : {};
    var snap = (p.snapshot && typeof p.snapshot === 'object') ? p.snapshot : {};
    var out = normalizeStock({
      fx: p.fx,
      cash: p.cash,
      meta: { asOf: p.asOf, source: p.source, valueKrw: snap.valueKrw, pnlKrw: snap.pnlKrw, retPct: snap.retPct },
      holdings: p.holdings
    });
    out.edited = false;
    return out;
  }

  function stockHoldings() {
    return (state && state.stock && Array.isArray(state.stock.holdings)) ? state.stock.holdings : [];
  }
  function stockCash() {
    var c = (state && state.stock && state.stock.cash) || {};
    return { krw: Math.max(0, stockNum(c.krw)), usd: Math.max(0, stockNum(c.usd)) };
  }
  function stockFx() {
    var v = Number(state && state.stock && state.stock.fx);
    return isFinite(v) && v > 0 ? v : STOCK_FX_DEFAULT;
  }
  function stockMul(h) { return h.market === 'us' ? stockFx() : 1; }
  function stockCostWon(h) { return h.qty * h.avg * stockMul(h); }
  function stockValueWon(h) { return h.qty * h.price * stockMul(h); }

  function stockRows() {
    if (!stockDemo) return stockHoldings();
    return STOCK_SAMPLE.map(function (h, i) {
      return {
        id: 'demo-' + i, market: h.market, name: h.name, ticker: h.ticker, sector: h.sector,
        qty: h.qty, avg: h.avg, price: h.price, at: 0, demo: true
      };
    });
  }

  function stockTotals(rows) {
    var cost = 0, value = 0, us = 0, kr = 0;
    (rows || []).forEach(function (h) {
      cost += stockCostWon(h);
      value += stockValueWon(h);
      if (h.market === 'us') us++; else kr++;
    });
    var pnl = value - cost;
    return { cost: cost, value: value, pnl: pnl, ret: cost > 0 ? (pnl / cost * 100) : 0, us: us, kr: kr, count: (rows || []).length };
  }

  function stockGroups(rows, keyFn) {
    var map = {}, order = [];
    (rows || []).forEach(function (h) {
      var k = keyFn(h) || '기타';
      if (!map[k]) { map[k] = { name: k, value: 0, cost: 0, n: 0 }; order.push(k); }
      map[k].value += stockValueWon(h);
      map[k].cost += stockCostWon(h);
      map[k].n += 1;
    });
    return order.map(function (k) { return map[k]; }).sort(function (a, b) { return b.value - a.value; });
  }

  function stockHue(i) {
    return 'hsl(' + Math.round((i * 137.5 + 14) % 360) + ', 46%, 58%)';
  }

  function fmtWon(n) {
    var v = Math.round(Number(n) || 0);
    return (v < 0 ? '-₩' : '₩') + Math.abs(v).toLocaleString('ko-KR');
  }
  function fmtUsd(n) {
    var v = Number(n) || 0;
    return '$' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function fmtNum(n, d) {
    var v = Number(n) || 0;
    return v.toLocaleString('ko-KR', { minimumFractionDigits: 0, maximumFractionDigits: d == null ? 2 : d });
  }
  function fmtPct(n) {
    var v = Number(n) || 0;
    return (v > 0 ? '+' : '') + v.toFixed(2) + '%';
  }
  function fmtPrice(market, n) {
    return market === 'us' ? fmtUsd(n) : '₩' + fmtNum(n, 2);
  }
  function stockDirClass(n) { return n > 0 ? 'st-up' : (n < 0 ? 'st-down' : 'st-flat'); }

  function stockKpi(icon, label, value, sub, cls) {
    return '<div class="stock-kpi ' + (cls || '') + '">' +
      '<p class="k-label"><span aria-hidden="true">' + icon + '</span>' + label + '</p>' +
      '<p class="k-value">' + value + '</p>' +
      '<p class="k-sub">' + sub + '</p></div>';
  }

  function stockAllocRender(barEl, legendEl, groups, total, subFn, colorFn) {
    if (!barEl || !legendEl) return;
    if (!groups.length) {
      barEl.innerHTML = '';
      legendEl.innerHTML = '<li class="alloc-empty">종목을 추가하면 비중이 보여요.</li>';
      return;
    }
    var color = colorFn || function (i) { return STOCK_PALETTE[i % STOCK_PALETTE.length]; };
    barEl.innerHTML = groups.map(function (g, i) {
      var pc = total > 0 ? g.value / total * 100 : 0;
      return '<i style="width:' + pc.toFixed(2) + '%;background:' + color(i) + '" title="' + esc(g.name) + ' ' + pc.toFixed(1) + '%"></i>';
    }).join('');
    legendEl.innerHTML = groups.map(function (g, i) {
      var pc = total > 0 ? g.value / total * 100 : 0;
      var sub = subFn ? subFn(g) : '';
      return '<li><span class="dot" style="background:' + color(i) + '"></span>' +
        '<span class="nm">' + esc(g.name) + (sub ? ' <em>' + esc(sub) + '</em>' : '') + '</span>' +
        '<span class="pc">' + pc.toFixed(1) + '%</span>' +
        '<span class="vl">' + fmtWon(g.value) + '</span></li>';
    }).join('');
  }

  function stockBaseStatusText() {
    if (STOCK_BASE.busy) return '암호화 파일을 여는 중…';
    if (STOCK_BASE.error === 'none') return '저장소에 data/portfolio.enc.json 이 아직 없어요. 내려받기로 만든 파일을 data/ 폴더에 올리면 다음에 자동으로 불러와요.';
    if (STOCK_BASE.error === 'decrypt') return '⚠️ 암호화 파일을 열지 못했어요. 지금 오피스 비밀번호가 그 파일을 만든 비밀번호와 같은지 확인해 주세요.';
    if (!STOCK_BASE.loaded) return '아직 암호화 파일을 읽지 않았어요.';
    var m = (state.stock && state.stock.meta) || {};
    var bits = [];
    if (m.asOf) bits.push('기준일 ' + m.asOf);
    if (m.source) bits.push(m.source + ' 스냅샷');
    var s = '🔓 data/portfolio.enc.json 을 오피스 비밀번호로 열었어요' + (bits.length ? ' · ' + bits.join(' · ') : '');
    if (state.stock.edited) s += ' · 내 수정 사항은 이 브라우저에 저장돼 있어요';
    if (m.valueKrw) {
      s += '\n스냅샷 기준 총 평가 ' + fmtWon(m.valueKrw) + ' · 손익 ' + (m.pnlKrw > 0 ? '+' : '') + fmtWon(m.pnlKrw) +
        ' (' + fmtPct(m.retPct) + ') — 지금 계산은 아래 요약 카드를 봐 주세요.';
    }
    return s;
  }

  function renderStock() {
    if (!$('#stockSummary')) return;
    var rows = stockRows();
    var t = stockTotals(rows);
    var fx = stockFx();
    var upCls = stockDirClass(t.pnl);
    var cash = stockCash();

    var dbtn = $('#stockDemoBtn');
    if (dbtn) {
      dbtn.setAttribute('aria-pressed', stockDemo ? 'true' : 'false');
      dbtn.textContent = stockDemo ? '🙈 예시 닫기' : '👀 예시 보기';
      dbtn.classList.toggle('is-on', stockDemo);
    }

    var fxInp = $('#stockFx');
    if (fxInp && document.activeElement !== fxInp) fxInp.value = String(fx);

    var cnt = $('#stockCount');
    if (cnt) cnt.textContent = stockDemo ? rows.length + ' · 예시' : String(rows.length);
    var wcnt = $('#stockWeightCount');
    if (wcnt) wcnt.textContent = String(rows.length);

    var sub = rows.length ? '국내 ' + t.kr + ' · 미국 ' + t.us + '종목' : '아래에서 종목을 추가해 보세요';
    $('#stockSummary').innerHTML =
      (stockDemo ? '<p class="stock-demo-note">🧪 예시 화면이에요. 내 종목과 금액은 그대로 있고, 아래 숫자만 예시로 바뀌어 보여요.</p>' : '') +
      stockKpi('💰', '총 매입금액', fmtWon(t.cost), sub, '') +
      stockKpi('📊', '총 평가금액', fmtWon(t.value), t.us ? '환율 $1 = ' + fmtNum(fx, 2) + '원 적용' : '입력한 현재가 기준', '') +
      stockKpi('📈', '총 평가손익', (t.pnl > 0 ? '+' : '') + fmtWon(t.pnl), rows.length ? '평가금액 − 매입금액' : '—', upCls) +
      stockKpi('🎯', '수익률', rows.length ? fmtPct(t.ret) : '0.00%', t.cost > 0 ? '매입금액 대비' : '—', upCls);

    var cashEl = $('#stockCash');
    if (cashEl) {
      if (!cash.krw && !cash.usd) {
        cashEl.hidden = true;
        cashEl.innerHTML = '';
      } else {
        cashEl.hidden = false;
        var usdKrw = cash.usd * fx;
        cashEl.innerHTML =
          '<div class="cash-item"><span class="ci-label">💵 예수금 · 원화</span><b>' + fmtWon(cash.krw) + '</b></div>' +
          '<div class="cash-item"><span class="ci-label">💵 예수금 · 달러</span><b>' + fmtUsd(cash.usd) + '</b><em>≈ ' + fmtWon(usdKrw) + '</em></div>' +
          '<div class="cash-item total"><span class="ci-label">🏦 총 자산 (주식 + 예수금)</span><b>' + fmtWon(t.value + cash.krw + usdKrw) + '</b><em>주식 ' + fmtWon(t.value) + '</em></div>';
      }
    }

    var wrap = $('#stockTableWrap');
    if (!rows.length) {
      wrap.innerHTML = '<div class="empty-state"><b>아직 보유 종목이 없어요</b>' +
        '아래에서 국내·미국 종목을 추가하거나 <b>예시 보기</b>로 화면을 먼저 둘러보세요. 보유 종목과 금액은 이 브라우저 밖으로 나가지 않아요.</div>';
    } else {
      var sorted = rows.slice().sort(function (a, b) { return stockValueWon(b) - stockValueWon(a); });
      var head = '<table class="stock-table"><thead><tr>' +
        '<th>종목</th><th>수량</th><th>평단가</th><th>현재가</th><th>평가금액</th><th>평가손익</th><th>수익률</th><th aria-label="관리"></th>' +
        '</tr></thead><tbody>';
      var body = sorted.map(function (h) {
        var vw = stockValueWon(h);
        var cw = stockCostWon(h);
        var pnl = vw - cw;
        var ret = cw > 0 ? (pnl / cw * 100) : 0;
        var cls = stockDirClass(pnl);
        var act = h.demo
          ? '<span class="st-demo-tag">예시</span>'
          : '<button type="button" class="icon-mini" data-stock-edit="' + esc(h.id) + '" aria-label="' + esc(h.name) + ' 수정">✏️</button>' +
            '<button type="button" class="del" data-stock-del="' + esc(h.id) + '" aria-label="' + esc(h.name) + ' 삭제">✕</button>';
        return '<tr>' +
          '<td class="st-cell-name">' +
            '<span class="st-name">' + esc(h.name) + '</span>' +
            (h.ticker ? '<span class="st-ticker">' + esc(h.ticker) + '</span>' : '') +
            '<span class="st-mkt ' + (h.market === 'us' ? 'us' : 'kr') + '">' + (h.market === 'us' ? 'US' : 'KR') + '</span>' +
            (h.sector ? '<span class="st-sector">' + esc(h.sector) + '</span>' : '') +
          '</td>' +
          '<td>' + fmtNum(h.qty, h.market === 'us' ? 4 : 2) + '</td>' +
          '<td>' + fmtPrice(h.market, h.avg) + '</td>' +
          '<td>' + fmtPrice(h.market, h.price) + '</td>' +
          '<td>' + fmtWon(vw) + '</td>' +
          '<td class="' + cls + '">' + (pnl > 0 ? '+' : '') + fmtWon(pnl) + '</td>' +
          '<td class="' + cls + '">' + fmtPct(ret) + '</td>' +
          '<td class="st-actions">' + act + '</td>' +
        '</tr>';
      }).join('');
      wrap.innerHTML = head + body + '</tbody></table>';
    }

    var holdGroups = rows.map(function (h) {
      return { name: h.name, value: stockValueWon(h), ticker: h.ticker, n: 1 };
    }).sort(function (a, b) { return b.value - a.value; });
    stockAllocRender($('#stockAllocBar'), $('#stockAllocLegend'), holdGroups, t.value,
      function (g) { return g.ticker || ''; }, stockHue);

    var geoGroups = stockGroups(rows, function (h) { return h.market === 'us' ? '해외 (미국)' : '국내'; });
    stockAllocRender($('#stockGeoBar'), $('#stockGeoLegend'), geoGroups, t.value,
      function (g) { return g.n + '종목'; });

    var secGroups = stockGroups(rows, function (h) { return h.sector || '기타'; });
    stockAllocRender($('#stockSectorBar'), $('#stockSectorLegend'), secGroups, t.value,
      function (g) { return g.n + '종목'; });
    var secPill = $('#stockSectorPill');
    if (secPill) secPill.textContent = String(secGroups.length);
    var geoPill = $('#stockGeoPill');
    if (geoPill) geoPill.textContent = geoGroups.length ? geoGroups.length + '구분' : '0';

    var refBar = $('#stockRefBar');
    if (refBar) {
      refBar.innerHTML = STOCK_REF.map(function (r, i) {
        return '<i style="width:' + r.pc + '%;background:' + STOCK_PALETTE[i % STOCK_PALETTE.length] + '" title="' + esc(r.name) + ' ' + r.pc + '%"></i>';
      }).join('');
    }
    var refCur = {};
    var refOutside = 0;
    rows.forEach(function (h) {
      var k = STOCK_REF_OF[h.sector];
      if (k) refCur[k] = (refCur[k] || 0) + stockValueWon(h);
      else refOutside += stockValueWon(h);
    });
    var refList = $('#stockRefList');
    if (refList) {
      var rowsHtml = STOCK_REF.map(function (r, i) {
        var amount = t.value > 0 ? fmtWon(t.value * r.pc / 100) : '—';
        var curPc = t.value > 0 ? ((refCur[r.key] || 0) / t.value * 100) : 0;
        return '<li><span class="dot" style="background:' + STOCK_PALETTE[i % STOCK_PALETTE.length] + '"></span>' +
          '<span class="ref-name"><b>' + r.icon + ' ' + r.name + '</b><em>' + r.desc + '</em></span>' +
          '<span class="ref-pc">참고 ' + r.pc + '%</span>' +
          '<span class="ref-cur">지금 ' + curPc.toFixed(1) + '%</span>' +
          '<span class="ref-amt">' + amount + '</span></li>';
      }).join('');
      if (refOutside > 0) {
        rowsHtml += '<li class="outside"><span class="dot"></span>' +
          '<span class="ref-name"><b>📦 참고 배분 밖</b><em>게임·미디어/VFX·자동차·디스플레이·국내 플랫폼처럼 참고 항목에 없는 종목</em></span>' +
          '<span class="ref-pc">참고 0%</span>' +
          '<span class="ref-cur">지금 ' + (refOutside / t.value * 100).toFixed(1) + '%</span>' +
          '<span class="ref-amt">' + fmtWon(refOutside) + '</span></li>';
      }
      refList.innerHTML = rowsHtml;
    }
    var refTotal = $('#stockRefTotal');
    if (refTotal) refTotal.textContent = fmtWon(t.value);
    var refPill = $('#stockRefPill');
    if (refPill) refPill.textContent = t.value > 0 ? '총 평가금액 기준' : '참고용';

    var encPill = $('#stockEncPill');
    if (encPill) {
      var n = stockHoldings().length;
      encPill.textContent = n ? '보유 종목 ' + n + '개' : '보유 종목 0개';
      encPill.classList.toggle('is-on', n > 0);
    }
    var baseEl = $('#stockBaseStatus');
    if (baseEl) baseEl.textContent = stockBaseStatusText();

    var rsBtn = $('#stockRestore');
    if (rsBtn) rsBtn.disabled = !STOCK_BASE.loaded;
  }

  function stockSetMarketUI() {
    var sel = $('#stockMarket');
    if (!sel) return;
    var us = sel.value === 'us';
    var cur = $('#stockFormCur');
    if (cur) cur.textContent = us ? '입력 단위 · 달러($)' : '입력 단위 · 원(₩)';
    $('#stockAvg').placeholder = us ? '118.5' : '68000';
    $('#stockPrice').placeholder = us ? '176.4' : '74500';
    $('#stockName').placeholder = us ? 'NVIDIA' : '삼성전자';
    $('#stockTicker').placeholder = us ? 'NVDA' : '005930';
  }

  function stockResetForm() {
    stockEditId = null;
    var f = $('#stockForm');
    if (f) f.reset();
    var t = $('#stockFormTitle');
    if (t) t.textContent = '➕ 종목 추가';
    var b = $('#stockSaveBtn');
    if (b) b.textContent = '추가하기';
    var c = $('#stockCancel');
    if (c) c.hidden = true;
    var sec = $('#stockSector');
    if (sec) sec.value = '기타';
    stockSetMarketUI();
  }

  function stockStartEdit(id) {
    if (stockDemo) { toast('예시 화면에서는 수정할 수 없어요. 예시를 닫고 내 종목을 고쳐 주세요'); return; }
    var h = null;
    stockHoldings().forEach(function (x) { if (x.id === id) h = x; });
    if (!h) return;
    stockEditId = id;
    $('#stockMarket').value = h.market;
    stockSetMarketUI();
    $('#stockName').value = h.name;
    $('#stockTicker').value = h.ticker || '';
    $('#stockSector').value = STOCK_SECTORS.indexOf(h.sector) >= 0 ? h.sector : '기타';
    $('#stockQty').value = String(h.qty);
    $('#stockAvg').value = String(h.avg);
    $('#stockPrice').value = String(h.price);
    var t = $('#stockFormTitle');
    if (t) t.textContent = '✏️ 종목 수정 · ' + h.name;
    var b = $('#stockSaveBtn');
    if (b) b.textContent = '수정 저장';
    var c = $('#stockCancel');
    if (c) c.hidden = false;
    var form = $('#stockForm');
    if (form && form.scrollIntoView) form.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(function () { var n = $('#stockName'); if (n) n.focus(); }, 120);
  }

  function stockSubmit(ev) {
    if (ev) ev.preventDefault();
    if (stockDemo) { toast('예시를 닫고 내 종목으로 추가해 주세요'); return; }
    var name = String($('#stockName').value || '').trim();
    if (!name) { toast('종목명을 넣어 주세요'); $('#stockName').focus(); return; }
    var qty = stockNum($('#stockQty').value);
    if (!(qty > 0)) { toast('수량을 0보다 크게 넣어 주세요'); $('#stockQty').focus(); return; }
    var market = $('#stockMarket').value === 'us' ? 'us' : 'kr';
    var ticker = String($('#stockTicker').value || '').trim().toUpperCase().slice(0, 12);
    var sector = $('#stockSector') ? String($('#stockSector').value || '기타') : '기타';
    var avg = stockNum($('#stockAvg').value);
    var price = stockNum($('#stockPrice').value);
    var rec = { market: market, name: name.slice(0, 40), ticker: ticker, sector: sector, qty: qty, avg: Math.max(0, avg), price: Math.max(0, price) };
    if (stockEditId) {
      var done = false;
      state.stock.holdings.forEach(function (h) {
        if (h.id !== stockEditId) return;
        h.market = rec.market; h.name = rec.name; h.ticker = rec.ticker; h.sector = rec.sector;
        h.qty = rec.qty; h.avg = rec.avg; h.price = rec.price; h.at = Date.now();
        done = true;
      });
      if (!done) { toast('수정할 종목을 찾지 못했어요'); stockResetForm(); return; }
      state.stock.edited = true;
      save();
      stockResetForm();
      renderStock();
      toast(rec.name + ' 종목을 수정했어요 ✏️');
      return;
    }
    rec.id = uid();
    rec.at = Date.now();
    state.stock.holdings.unshift(rec);
    if (state.stock.holdings.length > STOCK_MAX) state.stock.holdings.length = STOCK_MAX;
    state.stock.edited = true;
    save();
    stockResetForm();
    renderStock();
    toast(rec.name + ' 종목을 추가했어요 📈');
  }

  function stockDelete(id) {
    if (stockDemo) { toast('예시 화면에서는 삭제할 수 없어요'); return; }
    var name = '';
    state.stock.holdings = stockHoldings().filter(function (h) {
      if (h.id === id) { name = h.name; return false; }
      return true;
    });
    if (stockEditId === id) stockResetForm();
    state.stock.edited = true;
    save();
    renderStock();
    toast(name ? name + ' 종목을 지웠어요' : '종목을 지웠어요');
  }

  function stockSetFx(value) {
    var v = stockNum(value);
    if (!(v > 0)) return;
    state.stock.fx = Math.min(100000, v);
    state.stock.edited = true;
    save();
    renderStock();
  }

  function stockToolsMsg(text, isErr) {
    var el = $('#stockToolsMsg');
    if (!el) return;
    el.hidden = !text;
    el.textContent = text || '';
    el.classList.toggle('is-err', !!isErr);
  }

  function stockBaseNote(ok, msg) {
    if (!ok) toast(msg);
    return ok;
  }

  function stockLoadBase(silent) {
    if (STOCK_BASE.busy) return Promise.resolve(false);
    if (!hasWebCrypto() || !LOCK.pass) { renderStock(); return Promise.resolve(false); }
    STOCK_BASE.busy = true;
    if (!silent) renderStock();
    return fetch(STOCK_FILE, { cache: 'no-store' }).then(function (res) {
      if (!res.ok) {
        STOCK_BASE.error = 'none';
        return false;
      }
      return res.json().then(function (obj) {
        if (obj && obj.salt && obj.iv && obj.ct) return aesDecrypt(obj, LOCK.pass);
        return obj;
      }).then(function (payload) {
        STOCK_BASE.loaded = true;
        STOCK_BASE.payload = payload || null;
        STOCK_BASE.error = '';
        if (!stockHoldings().length && !state.stock.edited) {
          state.stock = stockPayloadToState(payload);
          save();
          if (!silent) toast('암호화된 기본 포트폴리오를 불러왔어요 📈');
        }
        return true;
      });
    }).catch(function () {
      STOCK_BASE.error = 'decrypt';
      return false;
    }).then(function (ok) {
      STOCK_BASE.busy = false;
      renderStock();
      return ok;
    });
  }

  function stockRestoreBase() {
    if (!STOCK_BASE.loaded || !STOCK_BASE.payload) {
      stockLoadBase(false).then(function (ok) {
        if (ok) stockRestoreBase();
        else toast('먼저 data/portfolio.enc.json 을 읽을 수 있어야 해요');
      });
      return;
    }
    var base = stockPayloadToState(STOCK_BASE.payload);
    if (!base.holdings.length) { toast('암호화 파일에 종목이 없어요'); return; }
    if (!window.confirm('지금 화면의 종목 ' + stockHoldings().length + '개를 처음 암호화 데이터(' + base.holdings.length + '개)로 되돌릴까요? 내가 추가·수정한 내용은 사라져요.')) return;
    state.stock = base;
    stockDemo = false;
    stockResetForm();
    save();
    renderStock();
    toast('처음 암호화 데이터로 되돌렸어요 ↩️');
  }

  async function stockExportEnc() {
    var list = stockHoldings();
    if (!list.length) { toast('내보낼 종목이 없어요. 먼저 종목을 추가해 주세요'); return; }
    if (!LOCK.pass) { toast('오피스를 잠금 해제한 뒤 다시 시도해 주세요'); return; }
    if (!hasWebCrypto()) { toast('이 브라우저에서는 암호화를 쓸 수 없어요'); return; }
    var btn = $('#stockExport');
    if (btn) btn.disabled = true;
    try {
      var m = state.stock.meta || {};
      var payload = {
        v: 1, kind: 'ai-office-portfolio', savedAt: new Date().toISOString(),
        asOf: m.asOf || '', source: m.source || '',
        fx: stockFx(), cash: stockCash(),
        snapshot: m.valueKrw ? { valueKrw: m.valueKrw, pnlKrw: m.pnlKrw, retPct: m.retPct } : undefined,
        holdings: list
      };
      var enc = await aesEncrypt(payload, LOCK.pass);
      var blob = new Blob([JSON.stringify(enc, null, 2) + '\n'], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'portfolio.enc.json';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(url); if (a.parentNode) a.parentNode.removeChild(a); }, 1500);
      stockToolsMsg('내려받은 portfolio.enc.json 을 저장소 data/ 폴더에 올리면 다른 기기에서도 열려요. 비밀번호는 지금 오피스 비밀번호와 같아요.');
      toast('암호화 파일을 내려받았어요 🔐');
    } catch (e) {
      stockToolsMsg('암호화하지 못했어요. 최신 Chrome·Edge·Safari에서 다시 시도해 주세요.', true);
      toast('암호화하지 못했어요');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function stockImportEnc() {
    if (!LOCK.pass) { toast('오피스를 잠금 해제한 뒤 다시 시도해 주세요'); return; }
    if (!hasWebCrypto()) { toast('이 브라우저에서는 복호화를 쓸 수 없어요'); return; }
    var btn = $('#stockImport');
    if (btn) btn.disabled = true;
    try {
      var res = await fetch(STOCK_FILE, { cache: 'no-store' });
      if (!res.ok) {
        stockToolsMsg('저장소에 data/portfolio.enc.json 이 아직 없어요. 내려받기로 만든 파일을 data/ 폴더에 올린 뒤 다시 눌러 주세요.', true);
        toast('암호화 파일이 아직 없어요');
        return;
      }
      var obj = await res.json();
      var payload = null;
      if (obj && obj.salt && obj.iv && obj.ct) {
        try {
          payload = await aesDecrypt(obj, LOCK.pass);
        } catch (e) {
          stockToolsMsg('파일은 읽었지만 복호화하지 못했어요. 지금 오피스 비밀번호가 그 파일을 만든 비밀번호와 같은지 확인해 주세요.', true);
          toast('복호화하지 못했어요');
          return;
        }
      } else {
        payload = obj;
      }
      var incoming = stockPayloadToState(payload);
      if (!incoming.holdings.length) {
        stockToolsMsg('파일 안에 보유 종목이 없어요.', true);
        toast('불러올 종목이 없어요');
        return;
      }
      var cur = stockHoldings().length;
      if (cur && !window.confirm('지금 이 브라우저의 종목 ' + cur + '개를 파일의 ' + incoming.holdings.length + '개로 바꿀까요?')) return;
      state.stock = incoming;
      STOCK_BASE.loaded = true;
      STOCK_BASE.payload = payload;
      STOCK_BASE.error = '';
      stockDemo = false;
      stockResetForm();
      save();
      renderStock();
      stockToolsMsg('암호화 파일에서 종목 ' + incoming.holdings.length + '개를 불러왔어요. 환율은 $1 = ' + fmtNum(incoming.fx, 2) + '원으로 맞췄어요.');
      toast('암호화 파일을 불러왔어요 🔓');
    } catch (e) {
      stockToolsMsg('파일을 읽지 못했어요. data/portfolio.enc.json 형식을 확인해 주세요.', true);
      toast('파일을 읽지 못했어요');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  function stockAskMiro() {
    var list = stockHoldings();
    var t = stockTotals(list);
    var sec = stockGroups(list, function (h) { return h.sector || '기타'; }).slice(0, 3)
      .map(function (g) { return g.name + ' ' + (t.value > 0 ? (g.value / t.value * 100).toFixed(0) : 0) + '%'; }).join(' · ');
    goTab('rooms');
    var ta = $('#chatInput');
    if (ta) {
      ta.value = list.length
        ? '내 주식 포트폴리오를 점검해 줘. 30년 장기 참고 배분(S&P500 40% · 나스닥100 25% · AI·반도체 15% · 전력망·원자력 10% · 바이오 10%)과 비교해서 어디가 치우쳐 있는지, 지금 비중(' + sec + ')을 줄이려면 어떤 순서로 팔고 사면 좋을지, 세금·수수료·환율에서 확인할 점을 짚어 줘.'
        : '주식 포트폴리오를 처음 만들려고 해. 30년 장기로 S&P500·나스닥100·AI·전력망·바이오 배분을 참고할 때 무엇부터 시작하면 좋을지 알려 줘.';
      autoGrow(ta);
      if (assistAvailable(chatTarget())) ta.focus();
    }
    if (!hasAnyKey()) {
      toast('질문은 채워 뒀어요. Gemini 키를 연결하면 바로 보낼 수 있어요 ✦');
      setTimeout(openSettings, 400);
      return;
    }
    toast('비서에게 물어볼 내용을 채웠어요 ✦');
  }

  function stockPromptLine() {
    var list = stockHoldings();
    if (!list.length) return '';
    var t = stockTotals(list);
    var fx = stockFx();
    var cash = stockCash();
    var top = list.slice().sort(function (a, b) { return stockValueWon(b) - stockValueWon(a); }).slice(0, 5)
      .map(function (h) {
        var w = t.value > 0 ? (stockValueWon(h) / t.value * 100) : 0;
        return (h.name || h.ticker || '종목') + ' ' + w.toFixed(1) + '%';
      }).join(', ');
    var secTop = stockGroups(list, function (h) { return h.sector || '기타'; }).slice(0, 4)
      .map(function (g) {
        var w = t.value > 0 ? (g.value / t.value * 100) : 0;
        return g.name + ' ' + w.toFixed(1) + '%';
      }).join(', ');
    var geo = stockGroups(list, function (h) { return h.market === 'us' ? '해외' : '국내'; })
      .map(function (g) {
        var w = t.value > 0 ? (g.value / t.value * 100) : 0;
        return g.name + ' ' + w.toFixed(1) + '%';
      }).join(' / ');
    var m = (state.stock && state.stock.meta) || {};
    return '- 참고: 동연님의 주식 포트폴리오(동연님 브라우저에 저장된 값' + (m.asOf ? ', ' + m.asOf + ' 기준' : '') +
      ') — 종목 ' + list.length + '개, 총 매입 ' + fmtWon(t.cost) +
      ', 총 평가 ' + fmtWon(t.value) + ', 평가손익 ' + (t.pnl > 0 ? '+' : '') + fmtWon(t.pnl) + ' (' + fmtPct(t.ret) + ')' +
      ', 국내/해외 ' + geo + ', 섹터 상위 ' + secTop + ', 주요 종목 ' + top +
      ', 예수금 원화 ' + fmtWon(cash.krw) + ' · 달러 ' + fmtUsd(cash.usd) +
      ', 미국주식 환율 $1 = ' + fmtNum(fx, 2) + '원 기준.' +
      ' 질문이 포트폴리오와 무관하면 굳이 꺼내지 말고, 금액은 통째로 나열하지 말고 필요한 만큼만 요약해 언급합니다.';
  }

  function stockPromptLines() {
    var line = stockPromptLine();
    return line ? [line] : [];
  }

  /* ---------------- AI 비서 (Gemini 무료 티어 · 키는 이 브라우저 localStorage에만) ---------------- */
  var AKEY = 'dongyeon-ai-office-gemini-assistants-v1';
  var LEGACY_AKEY = 'dongyeon-ai-office-ai-keys-v1';
  var LEGACY_GKEY = 'dongyeon-ai-office-gemini-v1';

  var GEMINI_API = 'https://generativelanguage.googleapis.com/v1beta/models/';
  var CHAT_MAX_TOKENS = 8192;
  var DEBATE_MAX_TOKENS = 4096;

  var MODEL_OPTIONS = [
    { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite · 무료 · 가장 빠름' },
    { id: 'gemini-3.6-flash', label: 'Gemini 3.6 Flash · 무료 · 균형' },
    { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash · 무료 · 가장 똑똑' },
    { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen · 무료 · 최신' },
    { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash · 무료 · 안정판' },
    { id: 'gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash-Lite · 무료 · 가볍게' }
  ];

  var ASSISTANTS = [
    {
      id: 'a1', no: 1, name: '비서 1', role: '분석형', icon: '📊',
      defaultModel: 'gemini-3.5-flash-lite', temp: 0.4,
      desc: '데이터와 논리로 장단점을 비교해요.',
      style: '근거와 숫자를 먼저 세우고 장단점을 나란히 비교한 뒤 결론을 냅니다.',
      view: '데이터와 논리, 장단점·근거 비교'
    },
    {
      id: 'a2', no: 2, name: '비서 2', role: '실행형', icon: '⚡',
      defaultModel: 'gemini-3.6-flash', temp: 0.6,
      desc: '일정·비용·현실성을 따져 실행 계획을 세워요.',
      style: '결론을 먼저 말하고 단계별 실행 계획과 지금 할 첫 행동으로 정리합니다.',
      view: '실행 계획과 현실성, 비용·일정'
    },
    {
      id: 'a3', no: 3, name: '비서 3', role: '창의·정리형', icon: '🎨',
      defaultModel: 'gemini-3.8-flash', temp: 0.9,
      desc: '새로운 관점과 대안을 내고 핵심을 정리해요.',
      style: '틀을 깨는 대안을 2~3개 제시하고 마지막에 핵심만 짧게 정리합니다.',
      view: '창의적 대안과 발상, 핵심 정리'
    }
  ];
  var ASSIST_IDS = ASSISTANTS.map(function (a) { return a.id; });

  var GEMINI_ROOM_CONTEXT = {
    meeting: '이 방은 회의실입니다. 회의 안건 정리, 결정 사항 요약, 회의 진행을 돕습니다. 대화가 길어지면 [안건] [결정] [할 일]로 나눠 정리해 주세요.',
    command: '이 방은 지휘실입니다. 동연님의 지시를 받아 업무를 정리하고 실행 계획을 세웁니다. 지시를 받으면 ① 한 줄 요약 ② 단계별 계획 ③ 지금 바로 할 첫 행동 순서로 답해 주세요.',
    lounge: '이 방은 라운지입니다. 가볍고 편한 말투로 잡담하고, 핫딜·쇼핑·취미 이야기를 실용적으로 도와줍니다. 가격이나 재고처럼 확인이 필요한 정보는 단정하지 말고 확인 방법을 알려 주세요.'
  };

  var CHAT_SUGGESTS = {
    meeting: ['회의 안건 3개만 정리해 줘', '결정 사항을 한 줄씩 요약해 줘', '회의 끝나고 할 일을 뽑아 줘'],
    command: ['오늘 업무 우선순위 정해 줘', '이번 주 계획을 세워 줘', '이 지시를 체크리스트로 바꿔 줘'],
    lounge: ['오늘 핫딜 고르는 팁 알려 줘', '주말에 뭐 하면 좋을까?', '기분 전환되는 이야기 해 줘']
  };

  var acfg = (function () {
    var o = { gemini: { key: '' } };
    ASSISTANTS.forEach(function (a) { o[a.id] = { key: '', model: a.defaultModel, custom: '' }; });
    return o;
  })();
  var chatBusy = false;
  var debateBusy = false;
  var debatePending = {};
  var lastFocusEl = null;

  function assistById(id) {
    for (var i = 0; i < ASSISTANTS.length; i++) if (ASSISTANTS[i].id === id) return ASSISTANTS[i];
    return null;
  }
  function commonKey() { return String((acfg.gemini && acfg.gemini.key) || '').trim(); }
  function assistOwnKey(id) { return String(((acfg[id] || {}).key) || '').trim(); }
  function assistKey(id) { return assistOwnKey(id) || commonKey(); }
  function assistModel(id) {
    var c = acfg[id] || {};
    var m = c.model === '__custom' ? c.custom : c.model;
    m = String(m || '').trim();
    return m || (assistById(id) || ASSISTANTS[0]).defaultModel;
  }
  function assistAvailable(id) { return !!assistKey(id); }
  function availableAssistants() {
    return ASSISTANTS.filter(function (a) { return assistAvailable(a.id); });
  }
  function hasAnyKey() { return !!commonKey() || availableAssistants().length > 0; }

  function blankConfig() {
    var o = { gemini: { key: '' } };
    ASSISTANTS.forEach(function (a) { o[a.id] = { key: '', model: a.defaultModel, custom: '' }; });
    return o;
  }

  function loadAI() {
    var raw = null;
    try { raw = JSON.parse(localStorage.getItem(AKEY) || 'null'); } catch (e) { raw = null; }
    if (!raw) {
      var old = null;
      try { old = JSON.parse(localStorage.getItem(LEGACY_AKEY) || 'null'); } catch (e) { old = null; }
      if (!old) {
        try {
          var g = JSON.parse(localStorage.getItem(LEGACY_GKEY) || 'null');
          if (g && g.key) old = { gemini: g };
        } catch (e) { old = null; }
      }
      if (old && typeof old === 'object') {
        var oldGemini = old.gemini && typeof old.gemini === 'object' ? old.gemini : {};
        raw = { gemini: { key: typeof oldGemini.key === 'string' ? oldGemini.key : '' } };
        ASSISTANTS.forEach(function (a) {
          raw[a.id] = { key: '', model: a.defaultModel, custom: '' };
        });
        if (typeof oldGemini.model === 'string' && oldGemini.model) {
          raw.a1.model = oldGemini.model;
          raw.a1.custom = typeof oldGemini.custom === 'string' ? oldGemini.custom : '';
        }
      }
    }
    acfg = blankConfig();
    if (!raw || typeof raw !== 'object') return;
    if (raw.gemini && typeof raw.gemini.key === 'string') acfg.gemini.key = raw.gemini.key;
    else if (typeof raw.gemini === 'string') acfg.gemini.key = raw.gemini;
    ASSISTANTS.forEach(function (a) {
      var src = raw[a.id] && typeof raw[a.id] === 'object' ? raw[a.id] : null;
      if (!src) return;
      acfg[a.id] = {
        key: typeof src.key === 'string' ? src.key : '',
        model: typeof src.model === 'string' && src.model ? src.model : a.defaultModel,
        custom: typeof src.custom === 'string' ? src.custom : ''
      };
    });
  }

  function saveAI() {
    try { localStorage.setItem(AKEY, JSON.stringify(acfg)); return true; } catch (e) { return false; }
  }

  function maskKey(k) {
    k = String(k || '');
    if (k.length <= 8) return '••••••';
    return k.slice(0, 4) + '••••••' + k.slice(-4);
  }

  function personaFor(id) {
    var a = assistById(id) || ASSISTANTS[0];
    return '당신은 동연님의 1인 AI 오피스에서 함께 일하는 ' + a.name + '(' + a.role + ')입니다. ' + a.desc;
  }

  function dateLine() {
    var now = new Date();
    return now.getFullYear() + '년 ' + (now.getMonth() + 1) + '월 ' + now.getDate() + '일 ' + WEEK[now.getDay()] + '요일';
  }

  function baseRules() {
    return [
      '- 항상 한국어 존댓말로 친절하고 자연스럽게 답합니다.',
      '- 결론을 먼저 쓰고, 필요한 근거와 다음 행동을 이어서 정리합니다.',
      '- 질문이 복잡하거나 설명을 요청하면 충분히 자세히 씁니다. 중간에 끊지 말고 끝까지 마무리합니다.',
      '- 모르면 모른다고 말하고, 추측이면 추측이라고 밝힙니다. 없는 사실을 지어내지 않습니다.',
      '- 과한 이모지와 장식은 피하고, 목록은 꼭 필요할 때만 씁니다.',
      '- 오늘은 ' + dateLine() + '입니다. (Asia/Seoul)'
    ];
  }

  function aiSystemPrompt(id, roomKey) {
    var room = ROOMS[roomKey] || ROOMS.meeting;
    var a = assistById(id) || ASSISTANTS[0];
    return [personaFor(id)]
      .concat(baseRules())
      .concat([
        '- 말투와 사고 방식: ' + a.style,
        '- 현재 방: ' + room.name + ' — ' + room.desc,
        GEMINI_ROOM_CONTEXT[roomKey] || GEMINI_ROOM_CONTEXT.meeting
      ])
      .concat(stockPromptLines())
      .join('\n');
  }

  function debateSystemPrompt(id) {
    var a = assistById(id) || ASSISTANTS[0];
    return [personaFor(id)]
      .concat(baseRules())
      .concat([
        '- 지금은 대회의실의 안건 토론입니다. 동료 비서들과 같은 안건에 각자 의견을 냅니다.',
        '- 다른 비서의 의견은 보지 못하므로 내 관점만 분명히 밝힙니다.',
        '- 관점: ' + a.view,
        '- 번호 목록으로 핵심 제안 2~3개, 그 이유, 예상 리스크 한 줄을 적습니다.',
        '- 마지막 줄에 이 안을 밀어붙일지 말지 한 문장으로 결론을 적습니다.',
        '- 필요한 근거는 덧붙여도 좋습니다. 길어져도 중간에 자르지 말고 끝까지 정리합니다.'
      ])
      .concat(stockPromptLines())
      .join('\n');
  }

  function extractGemini(data) {
    var cand = data && data.candidates && data.candidates[0];
    if (!cand) return '';
    var parts = (cand.content && cand.content.parts) || [];
    var out = [];
    parts.forEach(function (p) {
      if (p && !p.thought && typeof p.text === 'string') out.push(p.text);
    });
    return out.join('\n').trim();
  }

  function apiErrorText(status, data) {
    var apiMsg = '';
    var reason = '';
    try { apiMsg = data.error.message || ''; } catch (e) { apiMsg = ''; }
    try { reason = data.error.details[0].reason || ''; } catch (e) { reason = ''; }
    if (status === 400 && /API_KEY_INVALID|API key not valid/i.test(reason + ' ' + apiMsg)) {
      return 'Gemini API 키가 올바르지 않아요. AI 설정에서 키를 다시 확인해 주세요.';
    }
    if (status === 400 && /API key expired/i.test(apiMsg)) {
      return 'Gemini API 키가 만료됐어요. AI Studio에서 새 키를 발급해 주세요.';
    }
    if (status === 400) return '요청을 처리하지 못했어요.' + (apiMsg ? ' (' + apiMsg + ')' : '');
    if (status === 401 || status === 403) return 'Gemini 키로 이 요청이 거부됐어요. 키 사용 설정과 지역 제한을 확인해 주세요.';
    if (status === 404) return '이 모델을 찾을 수 없어요. AI 설정에서 비서의 모델을 다른 것으로 골라 주세요.';
    if (status === 429) return 'Gemini 무료 한도를 넘었어요. 잠시 뒤 다시 시도하거나, 다른 키를 비서에게 넣어 주세요.';
    if (status >= 500) return 'Gemini 서버가 잠시 바쁜 것 같아요. 조금 뒤 다시 시도해 주세요.';
    return 'Gemini 요청이 실패했어요. (HTTP ' + status + ')' + (apiMsg ? ' ' + apiMsg : '');
  }

  async function callGemini(key, model, system, turns, opts) {
    opts = opts || {};
    if (!key) throw new Error('Gemini 키를 먼저 연결해 주세요.');
    var limit = opts.maxTokens || CHAT_MAX_TOKENS;
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, 90000);
    var res;
    var data = null;
    try {
      res = await fetch(GEMINI_API + encodeURIComponent(model) + ':generateContent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: turns.map(function (t) {
            return { role: t.role === 'assistant' ? 'model' : 'user', parts: [{ text: t.text }] };
          }),
          generationConfig: {
            maxOutputTokens: limit,
            temperature: typeof opts.temperature === 'number' ? opts.temperature : 0.7
          }
        }),
        signal: ctrl.signal
      });
      data = await res.json().catch(function () { return null; });
    } catch (err) {
      clearTimeout(timer);
      if (err && err.name === 'AbortError') throw new Error('응답이 너무 늦어 취소했어요. 다시 시도해 주세요.');
      throw new Error('네트워크에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.');
    }
    clearTimeout(timer);
    if (!res.ok) throw new Error(apiErrorText(res.status, data));
    var text = extractGemini(data);
    if (!text) {
      var blocked = false;
      try { blocked = !!(data.candidates[0].finishReason === 'SAFETY' || data.promptFeedback.blockReason); } catch (e) { blocked = false; }
      if (blocked) throw new Error('이 내용은 Gemini 안전 정책에 따라 답변을 만들지 못했어요. 표현을 바꿔 보세요.');
      throw new Error('Gemini가 빈 답변을 보냈어요. 모델을 바꾸거나 다시 시도해 주세요.');
    }
    var finish = '';
    try { finish = data.candidates[0].finishReason || ''; } catch (e) { finish = ''; }
    if (finish === 'MAX_TOKENS') {
      text += '\n\n…(출력 한도에 닿아 답이 여기서 끊겼어요. “이어서”라고 말해 주시면 이어서 답할게요.)';
    }
    return text;
  }

  function richText(s) {
    return esc(s)
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/`([^`]+)`/g, '<code>$1</code>');
  }

  function fmtChatTime(ts) {
    var d = new Date(ts);
    var h = d.getHours();
    var ampm = h < 12 ? '오전' : '오후';
    var hh = h % 12 || 12;
    return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + ampm + ' ' + hh + ':' + pad(d.getMinutes());
  }

  /* ---------------- chat (방별 · 비서별 1:1) ---------------- */
  function chatTarget() {
    var t = state.chatTargets && state.chatTargets[currentRoom];
    return ASSIST_IDS.indexOf(t) >= 0 ? t : 'a1';
  }

  function chatMessages(room, target) {
    if (!state.chats[room]) state.chats[room] = { a1: [], a2: [], a3: [] };
    if (!Array.isArray(state.chats[room][target])) state.chats[room][target] = [];
    return state.chats[room][target];
  }

  function chatMsgHTML(m) {
    var isUser = m.role === 'user';
    return '<div class="chat-msg ' + (isUser ? 'user' : 'model') + '">' +
      (isUser ? '' : '<span class="who">' + esc(m.who || 'AI') + '</span>' +
        (m.src ? '<span class="chat-src">🎮 거상 DB ' + m.src + '건 참고</span>' : '')) +
      '<div class="chat-bubble">' + richText(m.text) + '</div>' +
      '<span class="chat-time">' + esc(fmtChatTime(m.at)) + '</span>' +
      '</div>';
  }

  function renderChat() {
    var log = $('#chatLog');
    if (!log) return;
    var room = ROOMS[currentRoom];
    var target = chatTarget();
    var meta = assistById(target) || ASSISTANTS[0];
    var ready = assistAvailable(target);
    var msgs = chatMessages(currentRoom, target);

    var title = $('#chatTitle');
    if (title) title.textContent = meta.name + '와 대화';
    var sub = $('#geminiSub');
    if (sub) {
      sub.textContent = ready
        ? room.name + ' 맥락 · ' + meta.role + ' · ' + assistModel(target)
        : room.name + ' · ' + meta.name + ' 연결 전';
    }

    $$('#chatChannels button').forEach(function (b) {
      var t = b.getAttribute('data-target');
      b.classList.toggle('is-active', t === target);
      b.classList.toggle('is-off', !assistAvailable(t));
      b.setAttribute('aria-pressed', t === target ? 'true' : 'false');
    });

    var setup = $('#chatSetup');
    if (setup) setup.hidden = ready;
    var setupTitle = $('#chatSetupTitle');
    if (setupTitle) {
      setupTitle.textContent = 'Gemini 키를 연결하면 비서 1·2·3과 바로 대화할 수 있어요.';
    }
    var form = $('#chatForm');
    if (form) form.hidden = !ready;
    var fine = $('.chat-fine');
    if (fine) fine.hidden = !ready;

    var input = $('#chatInput');
    if (input) input.placeholder = meta.name + '에게 물어보기 (' + room.name + ')';

    if (!msgs.length) {
      if (!ready) { log.innerHTML = ''; return; }
      var suggests = CHAT_SUGGESTS[currentRoom] || [];
      log.innerHTML = '<div class="chat-empty">' +
        '<b>' + meta.icon + ' ' + esc(room.name) + '에서 ' + esc(meta.name) + '(' + esc(meta.role) + ')에게 무엇이든 물어보세요</b>' +
        '<p>' + esc(meta.desc) + ' 이 방의 맥락에 맞춰 답해 드려요.</p>' +
        (suggests.length ? '<div class="chat-suggests">' + suggests.map(function (s) {
          return '<button type="button" data-suggest="' + esc(s) + '">' + esc(s) + '</button>';
        }).join('') + '</div>' : '') +
        '</div>';
    } else {
      log.innerHTML = msgs.map(chatMsgHTML).join('');
    }
    log.scrollTop = log.scrollHeight;
  }

  function showTyping(on) {
    var log = $('#chatLog');
    if (!log) return;
    var el = $('#chatTyping');
    if (!on) { if (el && el.parentNode) el.parentNode.removeChild(el); return; }
    if (el) el.parentNode.removeChild(el);
    el = document.createElement('div');
    el.id = 'chatTyping';
    el.className = 'chat-msg model typing';
    el.innerHTML = '<span class="who">' + esc((assistById(chatTarget()) || ASSISTANTS[0]).name) + '</span>' +
      '<div class="chat-bubble"><i class="dot"></i><i class="dot"></i><i class="dot"></i></div>';
    log.appendChild(el);
    log.scrollTop = log.scrollHeight;
  }

  function showChatError(msg) {
    var log = $('#chatLog');
    if (!log) return;
    var el = document.createElement('div');
    el.className = 'chat-error';
    el.textContent = msg;
    log.appendChild(el);
    log.scrollTop = log.scrollHeight;
  }

  function setChatBusy(on) {
    var btn = $('#chatSend');
    if (btn) { btn.disabled = on; btn.textContent = on ? '응답 중…' : '보내기'; }
  }

  function autoGrow(el) {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 132) + 'px';
  }

  function pushChat(room, target, role, text, who, src) {
    var list = chatMessages(room, target);
    list.push({ id: uid(), role: role, text: text, who: who || '', src: src || 0, at: Date.now() });
    if (list.length > 80) list.splice(0, list.length - 80);
    save();
  }

  async function sendChat() {
    if (chatBusy) return;
    var ta = $('#chatInput');
    if (!ta) return;
    var text = String(ta.value || '').trim();
    if (!text) { ta.focus(); return; }
    var target = chatTarget();
    if (!assistAvailable(target)) { openSettings(); toast('먼저 Gemini 키를 연결해 주세요 🔑'); return; }
    var meta = assistById(target) || ASSISTANTS[0];

    var room = currentRoom;
    pushChat(room, target, 'user', text);
    ta.value = '';
    autoGrow(ta);
    chatBusy = true;
    setChatBusy(true);
    renderChat();
    showTyping(true);

    try {
      var gs = gsContext(text);
      var system = aiSystemPrompt(target, room) + (gs ? '\n\n' + gs.text : '');
      var turns = chatMessages(room, target).slice(-20).filter(function (m) { return m.text; }).map(function (m) {
        return { role: m.role === 'model' ? 'assistant' : 'user', text: m.text };
      });
      var reply = await callGemini(assistKey(target), assistModel(target), system, turns, {
        maxTokens: CHAT_MAX_TOKENS,
        temperature: meta.temp
      });
      showTyping(false);
      pushChat(room, target, 'model', reply, meta.name, gs ? gs.count : 0);
      bumpChatUsage();
      if (currentRoom === room && chatTarget() === target) renderChat();
    } catch (err) {
      showTyping(false);
      var msg = (err && err.message) || 'AI 요청이 실패했어요.';
      if (currentRoom === room && chatTarget() === target) showChatError(msg); else toast(msg);
    } finally {
      chatBusy = false;
      setChatBusy(false);
    }
  }

  function clearChat() {
    var room = ROOMS[currentRoom];
    var target = chatTarget();
    var meta = assistById(target) || ASSISTANTS[0];
    var list = chatMessages(currentRoom, target);
    if (!list.length) { toast('지울 대화가 없어요'); return; }
    if (!window.confirm(room.name + '의 ' + meta.name + ' 대화를 모두 지울까요?')) return;
    state.chats[currentRoom][target] = [];
    save();
    renderChat();
    toast('대화를 지웠어요');
  }

  function bumpChatUsage() {
    var item = null;
    state.ai.items.forEach(function (it) { if (it.id === 'chat') item = it; });
    if (!item) return;
    if (item.value < item.max) item.value = Math.min(item.max, item.value + item.step);
    save();
    renderAI();
    if (item.value >= item.max) toast('오늘 대화 요청 기록이 ' + item.max + '회를 채웠어요');
  }

  /* ---------------- 대회의실 안건 토론 ---------------- */
  function setDebateBusy(on) {
    var btn = $('#debateRun');
    if (btn) { btn.disabled = on; btn.textContent = on ? '토론 중…' : '⚔️ 안건 토론 시작'; }
  }

  async function runDebate() {
    if (debateBusy) return;
    var ta = $('#debateInput');
    var agenda = String((ta && ta.value) || '').trim();
    if (!agenda) { if (ta) ta.focus(); toast('토론할 안건을 먼저 적어 주세요'); return; }
    var avail = availableAssistants();
    if (!avail.length) { openSettings(); toast('먼저 Gemini 키를 연결해 주세요 🔑'); return; }

    debateBusy = true;
    debatePending = {};
    state.debate = { id: uid(), agenda: agenda, at: Date.now(), answers: {} };
    avail.forEach(function (a) { debatePending[a.id] = true; });
    save();
    renderDebate();
    setDebateBusy(true);

    var jobs = avail.map(function (a) {
      var turns = [{ role: 'user', text: '안건: ' + agenda }];
      var gs = gsContext(agenda);
      var sys = debateSystemPrompt(a.id) + (gs ? '\n\n' + gs.text : '');
      return callGemini(assistKey(a.id), assistModel(a.id), sys, turns, {
        maxTokens: DEBATE_MAX_TOKENS, temperature: a.temp
      }).then(function (text) {
        state.debate.answers[a.id] = { text: text, model: assistModel(a.id), provider: 'gemini', at: Date.now(), src: gs ? gs.count : 0 };
        debatePending[a.id] = false;
        save();
        bumpChatUsage();
        renderDebate();
      }).catch(function (err) {
        state.debate.answers[a.id] = { error: (err && err.message) || '답변을 받지 못했어요.', model: assistModel(a.id), provider: 'gemini', at: Date.now() };
        debatePending[a.id] = false;
        save();
        renderDebate();
      });
    });

    await Promise.all(jobs);
    debateBusy = false;
    setDebateBusy(false);
    renderDebate();
    toast(avail.length > 1 ? avail.length + '명 비서의 의견을 모았어요 ⚔️' : '비서 의견을 받았어요 ⚔️');
  }

  function debateCardHTML(a, d, ready) {
    if (!ready) {
      return '<article class="answer-card is-off">' +
        '<header><span class="ai-chip">' + a.icon + '</span><div><b>' + esc(a.name) + ' <span class="answer-role">' + esc(a.role) + '</span></b><small>미연결</small></div></header>' +
        '<p class="answer-off">Gemini 키를 연결하면 ' + esc(a.name) + '의 의견도 들을 수 있어요.</p>' +
        '<footer><button type="button" class="btn ghost small" data-open-settings="' + a.id + '">⚙️ 키 설정</button></footer>' +
        '</article>';
    }
    var ans = d.answers && d.answers[a.id];
    var head = '<header><span class="ai-chip">' + a.icon + '</span><div><b>' + esc(a.name) + ' <span class="answer-role">' + esc(a.role) + '</span></b><small>' + esc(assistModel(a.id)) + (ans && ans.src ? ' · 🎮 거상 DB ' + ans.src + '건 참고' : '') + '</small></div></header>';
    if (debatePending[a.id]) {
      return '<article class="answer-card is-pending">' + head +
        '<div class="answer-body pending"><i class="dot"></i><i class="dot"></i><i class="dot"></i><span>의견을 정리하고 있어요</span></div>' +
        '</article>';
    }
    if (!ans) {
      return '<article class="answer-card">' + head +
        '<p class="answer-off">이번 토론에는 참여하지 않았어요.</p></article>';
    }
    if (ans.error) {
      return '<article class="answer-card is-error">' + head +
        '<p class="answer-off">' + esc(ans.error) + '</p>' +
        '<footer><button type="button" class="btn ghost small" data-open-settings="' + a.id + '">⚙️ 설정 확인</button></footer>' +
        '</article>';
    }
    var adopted = state.adopted.some(function (x) { return x.debateId === d.id && x.target === a.id; });
    return '<article class="answer-card">' + head +
      '<div class="answer-body" tabindex="0" aria-label="' + esc(a.name) + ' 의견">' + richText(ans.text) + '</div>' +
      '<footer class="answer-actions">' +
      '<button type="button" class="adopt-btn' + (adopted ? ' is-done' : '') + '" data-adopt="' + a.id + '"' +
      (adopted ? ' disabled' : '') + '>🏆 ' + (adopted ? '채택됨' : '최고의 안 채택') + '</button>' +
      '<button type="button" class="btn ghost small copy-btn" data-copy-answer="' + a.id + '">📋 복사</button>' +
      '</footer>' +
      '</article>';
  }

  function renderDebate() {
    var wrap = $('#debateAnswers');
    if (!wrap) return;
    var availCount = availableAssistants().length;
    var pill = $('#debateReady');
    if (pill) {
      pill.textContent = availCount + ' / 3 연결';
      pill.classList.toggle('is-on', availCount > 0);
    }
    var d = state.debate;
    if (!d) {
      wrap.innerHTML = '<div class="debate-empty"><b>아직 토론한 안건이 없어요</b>' +
        (availCount ? '안건을 적고 [안건 토론 시작]을 눌러 보세요.' : 'Gemini 키를 연결하면 비서 1·2·3의 의견을 한 번에 모을 수 있어요.') +
        '</div>';
      renderAdopted();
      return;
    }
    wrap.innerHTML = ASSISTANTS.map(function (a) {
      return debateCardHTML(a, d, assistAvailable(a.id));
    }).join('');
    renderAdopted();
  }

  function adoptedToText(it) {
    var meta = assistById(it.target) || { name: it.target, role: '' };
    return '[대회의실 · 최종 채택안]\n' +
      '안건: ' + it.agenda + '\n' +
      '채택: ' + meta.name + (meta.role ? '(' + meta.role + ')' : '') + ' (' + (it.model || '') + ')\n' +
      '일시: ' + it.when + '\n\n' +
      it.text + '\n\n' +
      '— 동연 AI 오피스에서 복사';
  }

  function adoptedWhen(ts) {
    var d = new Date(ts);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' +
      pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function renderAdopted() {
    var list = $('#adoptedList');
    var box = $('#adoptedBox');
    if (!list || !box) return;
    var items = state.adopted.slice(0, 5);
    box.hidden = !items.length;
    if (!items.length) { list.innerHTML = ''; return; }
    list.innerHTML = items.map(function (it, i) {
      var meta = assistById(it.target) || { name: it.target, icon: '✦' };
      return '<article class="adopted-item' + (i === 0 ? ' main' : '') + '">' +
        '<div class="adopted-top">' +
        '<span class="adopted-badge">' + meta.icon + ' ' + esc(meta.name) + ' · ' + esc(it.model || '') + '</span>' +
        '<span class="adopted-time">' + esc(it.when) + '</span>' +
        '<button type="button" class="btn ghost small" data-copy-adopted="' + esc(it.id) + '">📋 복사</button>' +
        '<button type="button" class="del" data-del-adopted="' + esc(it.id) + '" aria-label="채택 기록 삭제">✕</button>' +
        '</div>' +
        '<p class="adopted-agenda">안건: ' + esc(it.agenda) + '</p>' +
        '<div class="adopted-text" tabindex="0">' + richText(it.text) + '</div>' +
        '</article>';
    }).join('');
  }

  function adoptAnswer(target) {
    var d = state.debate;
    if (!d || !d.answers || !d.answers[target] || d.answers[target].error) return;
    var a = d.answers[target];
    var meta = assistById(target) || { name: target };
    if (state.adopted.some(function (x) { return x.debateId === d.id && x.target === target; })) {
      toast('이미 채택한 안이에요');
      return;
    }
    state.adopted.unshift({
      id: uid(),
      debateId: d.id,
      agenda: d.agenda,
      target: target,
      text: a.text,
      model: a.model || '',
      when: adoptedWhen(Date.now()),
      at: Date.now()
    });
    if (state.adopted.length > 10) state.adopted.length = 10;
    save();
    renderDebate();
    toast(meta.name + '의 안을 최고의 안으로 채택했어요 🏆');
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (e) { /* fall through */ }
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }

  async function copyAnswer(target) {
    var d = state.debate;
    var a = d && d.answers && d.answers[target];
    if (!a || a.error || !a.text) { toast('복사할 답변이 없어요'); return; }
    var meta = assistById(target) || { name: target };
    var text = '[대회의실 · ' + meta.name + ' 의견]\n' +
      '안건: ' + d.agenda + '\n' +
      '모델: ' + (a.model || '') + '\n\n' + a.text;
    var ok = await copyText(text);
    toast(ok ? meta.name + '의 의견을 복사했어요 📋' : '복사하지 못했어요. 내용을 길게 눌러 복사해 주세요');
  }

  async function copyAdopted(id) {
    var it = null;
    state.adopted.forEach(function (x) { if (x.id === id) it = x; });
    if (!it) return;
    var ok = await copyText(adoptedToText(it));
    toast(ok ? '복사했어요. 피클 앱에 붙여 넣어 보세요 📋' : '복사하지 못했어요. 내용을 길게 눌러 복사해 주세요');
  }

  async function copyLatestAdopted() {
    if (!state.adopted.length) { toast('채택된 안건이 없어요'); return; }
    var ok = await copyText(adoptedToText(state.adopted[0]));
    toast(ok ? '가장 최근 채택안을 복사했어요 📋' : '복사하지 못했어요. 내용을 길게 눌러 복사해 주세요');
  }

  /* ---------------- 설정 모달 ---------------- */
  function modelOptionsHTML(selected) {
    return MODEL_OPTIONS.map(function (m) {
      return '<option value="' + esc(m.id) + '"' + (m.id === selected ? ' selected' : '') + '>' + esc(m.label) + '</option>';
    }).join('') +
      '<option value="__custom"' + (selected === '__custom' ? ' selected' : '') + '>직접 입력</option>';
  }

  function buildAssistSettings() {
    var wrap = $('#assistSettings');
    if (!wrap) return;
    wrap.innerHTML = ASSISTANTS.map(function (a) {
      return '<section class="assist-block" data-assist="' + a.id + '">' +
        '<header class="assist-head">' +
        '<span class="assist-mark" aria-hidden="true">' + a.icon + '</span>' +
        '<div class="assist-head-copy"><b>' + esc(a.name) + ' <span class="assist-role">' + esc(a.role) + '</span></b>' +
        '<small>' + esc(a.desc) + '</small></div>' +
        '<span class="assist-state" data-assist-state="' + a.id + '">확인 중</span>' +
        '</header>' +
        '<label class="form-label" for="' + a.id + 'Model">모델</label>' +
        '<select id="' + a.id + 'Model" data-model="' + a.id + '">' + modelOptionsHTML(a.defaultModel) + '</select>' +
        '<input type="text" id="' + a.id + 'ModelCustom" placeholder="모델 ID 직접 입력 (예: gemini-3.6-flash)" autocomplete="off" spellcheck="false" hidden>' +
        '<label class="form-label" for="' + a.id + 'Key">전용 Gemini 키 <span class="opt">선택</span></label>' +
        '<div class="key-row">' +
        '<input type="password" id="' + a.id + 'Key" placeholder="비워 두면 공통 키를 써요" autocomplete="off" spellcheck="false">' +
        '<button type="button" class="btn ghost small key-toggle" data-toggle="' + a.id + 'Key" aria-pressed="false" aria-label="' + esc(a.name) + ' 키 보기">👁 보기</button>' +
        '</div>' +
        '<div class="prov-actions">' +
        '<button type="button" class="btn ghost small" data-test="' + a.id + '">' + esc(a.name) + '로 연결 테스트</button>' +
        '</div>' +
        '<p class="test-result" id="' + a.id + 'TestResult" hidden></p>' +
        '</section>';
    }).join('');
  }

  function resetToggle(id) {
    var b = document.querySelector('[data-toggle="' + id + '"]');
    if (b) { b.setAttribute('aria-pressed', 'false'); b.textContent = '👁 보기'; }
  }

  function fillSettings() {
    var common = $('#geminiKey');
    if (common) { common.value = commonKey(); common.type = 'password'; }
    resetToggle('geminiKey');
    var gres = $('#geminiTestResult');
    if (gres) { gres.hidden = true; gres.textContent = ''; gres.className = 'test-result'; }

    ASSISTANTS.forEach(function (a) {
      var cfg = acfg[a.id] || {};
      var keyEl = $('#' + a.id + 'Key');
      if (keyEl) { keyEl.value = cfg.key || ''; keyEl.type = 'password'; }
      resetToggle(a.id + 'Key');
      var known = MODEL_OPTIONS.some(function (m) { return m.id === cfg.model; });
      var sel = $('#' + a.id + 'Model');
      if (sel) sel.value = known ? cfg.model : '__custom';
      var custom = $('#' + a.id + 'ModelCustom');
      if (custom) {
        custom.hidden = known;
        custom.value = known ? '' : (cfg.custom || cfg.model || '');
      }
      var res = $('#' + a.id + 'TestResult');
      if (res) { res.hidden = true; res.textContent = ''; res.className = 'test-result'; }
    });
    renderAssistStates();
  }

  function formModel(id) {
    var sel = $('#' + id + 'Model');
    var custom = $('#' + id + 'ModelCustom');
    if (!sel) return '';
    if (sel.value === '__custom') return String((custom && custom.value) || '').trim();
    return sel.value;
  }

  function renderAssistStates() {
    var common = String((($('#geminiKey') || {}).value) || '').trim();
    ASSISTANTS.forEach(function (a) {
      var el = document.querySelector('[data-assist-state="' + a.id + '"]');
      if (!el) return;
      var own = String((($('#' + a.id + 'Key') || {}).value) || '').trim();
      el.classList.remove('is-own', 'is-common', 'is-none');
      if (own) { el.classList.add('is-own'); el.textContent = '전용 키'; }
      else if (common) { el.classList.add('is-common'); el.textContent = '공통 키'; }
      else { el.classList.add('is-none'); el.textContent = '키 없음'; }
    });
  }

  function renderCommonStatus() {
    var box = $('#geminiStatusBox');
    if (!box) return;
    var txt = box.querySelector('[data-status-text]');
    var has = !!commonKey();
    box.classList.toggle('is-on', has);
    if (txt) txt.textContent = has ? ('공통 Gemini 키 등록됨 · ' + maskKey(commonKey())) : '공통 Gemini 키가 아직 없어요';
  }

  function renderAssistSummary() {
    var ul = $('#assistSummary');
    if (!ul) return;
    ul.innerHTML = ASSISTANTS.map(function (a) {
      var ready = assistAvailable(a.id);
      var own = !!assistOwnKey(a.id);
      return '<li class="' + (ready ? 'is-on' : '') + '">' +
        '<span class="as-icon" aria-hidden="true">' + a.icon + '</span>' +
        '<b>' + esc(a.name) + '</b><span class="as-role">' + esc(a.role) + '</span>' +
        '<span class="as-model">' + (ready ? esc(assistModel(a.id)) + (own ? ' · 전용 키' : '') : '미연결') + '</span>' +
        '</li>';
    }).join('');
  }

  function renderAIStatus() {
    var any = hasAnyKey();
    var n = availableAssistants().length;
    var dot = $('#aiDot');
    if (dot) dot.hidden = !any;
    var btn = $('#aiBtn');
    if (btn) btn.classList.toggle('is-on', any);

    var pill = $('#aiPill');
    if (pill) {
      pill.textContent = any ? n + ' / 3 연결' : '키 없음';
      pill.classList.toggle('is-on', any);
    }
    var txt = $('#aiConnectText');
    if (txt) {
      txt.textContent = (any ? 'Gemini가 연결돼 있어요. ' : '') +
        'Gemini 무료 키 하나를 등록하면 비서 1·2·3이 회의실에서 대화하고 안건 토론을 열 수 있어요. 성공한 호출은 위의 \'대화 요청\' 카운터에 자동으로 +1 됩니다.';
    }
    var lbl = $('#aiModelLabel');
    if (lbl) {
      lbl.textContent = any
        ? '비서 1: ' + (assistAvailable('a1') ? assistModel('a1') : '미연결') +
          ' · 비서 2: ' + (assistAvailable('a2') ? assistModel('a2') : '미연결') +
          ' · 비서 3: ' + (assistAvailable('a3') ? assistModel('a3') : '미연결')
        : '비서 1·2·3: 미연결';
    }
    renderAssistSummary();
    renderCommonStatus();
  }

  function openSettings(focusSel) {
    var modal = $('#aiModal');
    if (!modal || !modal.hidden) return;
    lastFocusEl = document.activeElement;
    fillSettings();
    renderAIStatus();
    modal.hidden = false;
    setTimeout(function () {
      var el = $(focusSel || '#geminiKey');
      if (el && !modal.hidden) el.focus();
    }, 60);
  }

  function closeAI() {
    var modal = $('#aiModal');
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    if (lastFocusEl && typeof lastFocusEl.focus === 'function') {
      try { lastFocusEl.focus(); } catch (e) { /* ignore */ }
    }
  }

  function toggleKeyVisibility(btn) {
    var id = btn.getAttribute('data-toggle');
    var inp = document.getElementById(id);
    if (!inp) return;
    var show = inp.type === 'password';
    inp.type = show ? 'text' : 'password';
    btn.setAttribute('aria-pressed', show ? 'true' : 'false');
    btn.textContent = show ? '🙈 숨기기' : '👁 보기';
  }

  function saveAISettings() {
    var next = { gemini: { key: String((($('#geminiKey') || {}).value) || '').trim() } };
    var missing = '';
    ASSISTANTS.forEach(function (a) {
      var key = String((($('#' + a.id + 'Key') || {}).value) || '').trim();
      var model = formModel(a.id);
      if (!model && !missing) missing = a.name;
      next[a.id] = {
        key: key,
        model: model || a.defaultModel,
        custom: ((($('#' + a.id + 'Model') || {}).value) === '__custom' ? model : '')
      };
    });
    if (missing) { toast(missing + ' 모델을 골라 주세요'); return; }
    var hadAny = hasAnyKey();
    acfg = next;
    if (!saveAI()) { toast('이 브라우저에 저장하지 못했어요 (시크릿 모드일 수 있어요)'); return; }
    renderAIStatus();
    renderChat();
    renderDebate();
    closeAI();
    if (!hadAny && hasAnyKey()) toast('Gemini 연결 완료 ✦ 비서 1·2·3이 움직여요');
    else toast(hasAnyKey() ? 'AI 설정을 저장했어요 ✦' : '키를 모두 비웠어요');
  }

  function deleteKey(p) {
    if (p === 'gemini') {
      if (!commonKey()) { toast('공통 키가 없어요'); return; }
      if (!window.confirm('공통 Gemini API 키를 이 브라우저에서 삭제할까요? 비서별 전용 키와 대화 내역은 그대로 남아요.')) return;
      acfg.gemini.key = '';
    } else {
      var a = assistById(p);
      if (!a) return;
      if (!assistOwnKey(p)) { toast(a.name + ' 전용 키가 없어요'); return; }
      if (!window.confirm(a.name + ' 전용 키를 삭제할까요? 공통 키가 있으면 계속 공통 키를 써요.')) return;
      acfg[p].key = '';
    }
    saveAI();
    fillSettings();
    renderAIStatus();
    renderChat();
    renderDebate();
    toast('키를 삭제했어요');
  }

  function showTest(p, ok, msg) {
    var out = $('#' + p + 'TestResult');
    if (!out) return;
    out.hidden = false;
    out.textContent = msg;
    out.className = 'test-result' + (ok === true ? ' ok' : ok === false ? ' err' : '');
  }

  async function testConnection(p) {
    var isAssist = ASSIST_IDS.indexOf(p) >= 0;
    var id = isAssist ? p : 'a1';
    var a = assistById(id) || ASSISTANTS[0];
    var formKey = String((($('#' + (isAssist ? id + 'Key' : 'geminiKey')) || {}).value) || '').trim();
    var key = isAssist ? (formKey || String((($('#geminiKey') || {}).value) || '').trim()) : formKey;
    var model = formModel(id);
    var btn = document.querySelector('[data-test="' + p + '"]');
    if (!key) { showTest(p, false, 'Gemini API 키를 먼저 입력해 주세요.' + (isAssist ? ' 전용 키를 비우면 공통 키를 씁니다.' : '')); return; }
    if (!model) { showTest(p, false, '모델을 고르거나 모델 ID를 입력해 주세요.'); return; }
    if (btn) { btn.disabled = true; btn.textContent = '확인 중…'; }
    showTest(p, null, '연결을 확인하고 있어요…');
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, 30000);
    try {
      var res = await fetch(GEMINI_API + encodeURIComponent(model), {
        headers: { 'x-goog-api-key': key },
        signal: ctrl.signal
      });
      var data = await res.json().catch(function () { return null; });
      clearTimeout(timer);
      if (!res.ok) {
        showTest(p, false, apiErrorText(res.status, data));
      } else {
        var name = (data && data.displayName) || model;
        showTest(p, true, '연결 성공! ' + a.name + '은(는) ' + name + ' 모델을 쓸 수 있어요. 저장하면 바로 대화할 수 있어요.');
      }
    } catch (err) {
      clearTimeout(timer);
      showTest(p, false, err && err.name === 'AbortError'
        ? '응답이 없어요. 잠시 뒤 다시 시도해 주세요.'
        : '네트워크에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.');
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = isAssist ? a.name + '로 연결 테스트' : '공통 키 테스트'; }
    }
  }

  /* ---------------- 거상 DB (data/gersang_*.json) ---------------- */
  var GS = {
    ready: false, loading: false, error: '', meta: null,
    monsters: [], items: [], skills: null, maps: [], tables: null,
    formulas: [], index: [], promise: null
  };
  var gsType = 'all';
  var gsLastQ = '';
  var GS_FILES = [
    'gersang_meta.json', 'gersang_monsters.json', 'gersang_items.json',
    'gersang_skills.json', 'gersang_maps.json', 'gersang_tables.json'
  ];
  var GSTYPE_LABEL = { m: '몬스터', i: '아이템', s: '스킬', p: '맵', t: '확률표', f: '공식' };
  var GSTYPE_ICON = { m: '🐲', i: '📦', s: '✨', p: '🗺️', t: '🎲', f: '🧮' };

  function gsNum(n) {
    if (n === null || n === undefined || n === '') return '';
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function gsPct(v) {
    if (v === null || v === undefined) return '확인 필요';
    var p = Number(v);
    if (!isFinite(p)) return '확인 필요';
    if (p >= 1) return (Math.round(p * 10000) / 10000) + '%';
    if (p >= 0.01) return (Math.round(p * 10000) / 10000) + '%';
    return (Math.round(p * 1000000) / 1000000) + '%';
  }
  function gsRawPct(raw) {
    if (raw === null || raw === undefined) return '';
    return gsPct(Number(raw) / 1000);
  }

  function gsBuild(meta, mon, items, skills, maps, tables) {
    GS.meta = meta || null;
    GS.monsters = (mon.r || []).map(function (row) { return gsObj(mon.c, row); });
    GS.items = (items.r || []).map(function (row) { return gsObj(items.c, row); });
    GS.itemBases = items.bases || {};
    GS.skills = skills;
    GS.maps = (maps.r || []).map(function (row) { return gsObj(maps.c, row); });
    GS.tables = tables;

    var idx = [];
    GS.monsters.forEach(function (m) {
      if (!m.n) return;
      idx.push({ t: 'm', n: m.n, c: m.c, o: m, s: String(m.n).toLowerCase() });
    });
    GS.items.forEach(function (m) {
      if (!m.n) return;
      idx.push({ t: 'i', n: m.n, c: m.c, o: m, s: String(m.n).toLowerCase() });
    });
    ((skills && skills.skills) || []).forEach(function (s) {
      if (!s.n) return;
      idx.push({ t: 's', n: s.n, o: s, s: String(s.n).toLowerCase() });
    });
    ((skills && skills.monsterSkills) || []).forEach(function (s) {
      if (!s.n) return;
      idx.push({ t: 's', n: s.n, o: s, s: String(s.n).toLowerCase(), mon: 1 });
    });
    GS.maps.forEach(function (m) {
      if (!m.n) return;
      idx.push({ t: 'p', n: m.n, o: m, s: String(m.n).toLowerCase() });
    });
    ((tables && tables.enh) || []).forEach(function (b) {
      b.enh = 1;
      var title = String(b.t || '').replace(/\s*\(원본 표[^)]*\)/, '').replace(/^\d+\.\s*/, '').trim();
      idx.push({ t: 't', n: title, o: b, s: title.toLowerCase() });
    });
    ((tables && tables.other) || []).forEach(function (b) {
      idx.push({ t: 't', n: b.t, o: b, s: String(b.t || '').toLowerCase() });
    });
    ((skills && skills.damageFormulas) || []).forEach(function (f) {
      if (!f.fn) return;
      idx.push({ t: 'f', n: f.fn, o: f, s: String(f.fn).toLowerCase() });
    });
    ((skills && skills.extraFormulas) || []).forEach(function (f) {
      if (!f.fn) return;
      idx.push({ t: 'f', n: f.fn, o: f, s: String(f.fn).toLowerCase() });
    });
    GS.index = idx;
  }

  function gsObj(cols, row) {
    var o = {};
    for (var i = 0; i < cols.length; i++) {
      if (row[i] !== null && row[i] !== undefined) o[cols[i]] = row[i];
    }
    return o;
  }

  function gsLoad() {
    if (GS.promise) return GS.promise;
    GS.loading = true;
    gsRenderStatus();
    GS.promise = Promise.all(GS_FILES.map(function (f) {
      return fetch('data/' + f, { cache: 'no-cache' }).then(function (r) {
        if (!r.ok) throw new Error(f + ' · HTTP ' + r.status);
        return r.json();
      });
    })).then(function (arr) {
      gsBuild(arr[0], arr[1], arr[2], arr[3], arr[4], arr[5]);
      GS.loading = false;
      GS.ready = true;
      gsRenderStatus();
      gsRender(gsLastQ || '');
      return GS;
    }).catch(function (err) {
      GS.loading = false;
      GS.error = (err && err.message) || '불러오지 못했어요';
      gsRenderStatus();
      return GS;
    });
    return GS.promise;
  }

  function gsRenderStatus() {
    var pill = $('#gsReady');
    if (!pill) return;
    pill.classList.remove('is-on');
    if (GS.ready) {
      var c = (GS.meta && GS.meta.counts) || {};
      pill.classList.add('is-on');
      pill.textContent = '거상 DB 준비됨 · 몬스터 ' + gsNum(c.monsters || GS.monsters.length) +
        ' · 아이템 ' + gsNum(c.items || GS.items.length) + ' · 스킬 ' + gsNum(c.skills || 0);
    } else if (GS.error) {
      pill.textContent = '거상 DB 불러오기 실패';
    } else {
      pill.textContent = '거상 DB 불러오는 중…';
    }
  }

  function gsIntents(ql) {
    var it = {};
    if (/드랍|드롭|떨어|획득|얻|어디서|어디에|나오/.test(ql)) { it.m = 1; it.i = 1; }
    if (/체력|능력치|스탯|공격력|방어|경험|레벨|보스|마력|저항|속성|피통/.test(ql)) it.m = 1;
    if (/아이템|가격|설명|제작|분해|용도/.test(ql)) it.i = 1;
    if (/스킬|계수|데미지|마나|사거리|공식/.test(ql)) { it.s = 1; it.f = 1; }
    if (/맵|지역|출몰|층|사냥터/.test(ql)) { it.p = 1; it.m = 1; }
    if (/강화|확률|제작|조합|제련|연마|천장|보상|경품|발동/.test(ql)) it.t = 1;
    return it;
  }

  var GS_STOP = {
    '거상': 1, '게임': 1, '정보': 1, '알려줘': 1, '알려': 1, '보여줘': 1, '해줘': 1, '뭐': 1,
    '무엇': 1, '어디': 1, '어디서': 1, '높은': 1, '낮은': 1, '좋은': 1, '최고': 1, '좀': 1,
    '대해': 1, '관련': 1, '얼마': 1, '몇': 1, '어떤': 1, '인가요': 1, '인지': 1, '궁금': 1,
    '표': 1, '그리고': 1, '하면': 1, '있어': 1, '있나': 1, '인가': 1, '주세요': 1, '인데': 1
  };
  var GS_TYPEWORD = { '몬스터': 1, '아이템': 1, '스킬': 1, '맵': 1, '보스': 1, '확률표': 1, '공식': 1, '몹': 1 };

  function gsTokens(ql) {
    var all = ql.split(/[^0-9a-z가-힣]+/).filter(function (t) {
      return t.length >= 2 && !GS_STOP[t];
    });
    var content = all.filter(function (t) { return !GS_TYPEWORD[t]; });
    return content.length ? content : all;
  }

  function gsSearch(q, limit) {
    var ql = String(q || '').toLowerCase().trim();
    if (!ql || !GS.ready) return [];
    var tokens = gsTokens(ql);
    var intents = gsIntents(ql);
    var named = [];
    var partial = [];
    var seen = {};
    GS.index.forEach(function (e) {
      var name = e.s;
      if (!name) return;
      var score = 0;
      var isNamed = false;
      if (ql === name) {
        score = 1000;
        isNamed = true;
      } else if (name.length >= 2 && ql.indexOf(name) >= 0) {
        score = 620 + Math.min(name.length, 14) * 4;
        isNamed = true;
      } else if (ql.length >= 2 && name.indexOf(ql) >= 0) {
        score = 560 + Math.min(ql.length, 12) * 6;
        isNamed = true;
        if (name.indexOf(ql) === 0) score += 30;
      } else {
        var hit = 0;
        tokens.forEach(function (tk) {
          var at = name.indexOf(tk);
          if (at >= 0) {
            hit += tk.length >= 3 ? 90 : 44;
            if (at === 0) hit += 40;
          }
        });
        if (hit) score = 180 + hit;
      }
      if (!score && e.c !== undefined && /^[0-9]+$/.test(ql) && String(e.c) === ql) { score = 480; isNamed = true; }
      if (!score) return;
      var base = score;
      if (intents[e.t]) score += 80;
      if (e.t === 'f') score -= 60;
      if (e.t === 't' && !intents.t) score -= 40;
      if (e.t === 'p' && isNamed) score += 25;
      if (e.t === 'm') {
        var st = e.o && e.o.st;
        if (st === '구버전·중복 추정' || st === '다른 콘텐츠용' || st === '확인 불가') score -= 35;
      }
      var gate = base;
      if (!isNamed && (e.t === 't' || e.t === 'f') && intents[e.t]) gate += 100;
      if (!isNamed && gate < 300) return;
      if (base < 200) return;
      var key = e.t + '|' + e.n + '|' + (e.c === undefined ? '' : e.c);
      if (seen[key]) return;
      seen[key] = 1;
      (isNamed ? named : partial).push({ e: e, score: score });
    });
    var out = named.length ? named : partial;
    out.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return 0;
    });
    return out.slice(0, limit || 24).map(function (x) { return x.e; });
  }

  /* -- 사람이 읽는 요약 (검색 결과 카드 · 프롬프트 공용) -- */
  function gsSkills(list) {
    return (list || []).filter(function (s) {
      var n = String((s && s[0]) || '');
      return n && !/몬스터 기술일 경우|확인 필요|^\d+$/.test(n);
    });
  }

  function gsMonsterFacts(m) {
    var f = [];
    if (m.k) f.push(m.k);
    if (m.b) f.push('보스');
    var where = [];
    if (m.co) where.push(m.co);
    if (m.r) where.push(m.r);
    if (m.sp && m.sp !== m.r && m.sp.indexOf(m.r || '\u0000') !== 0) where.push(m.sp);
    if (where.length) f.push(where.join(' '));
    if (m.e !== undefined) f.push('필요레벨 ' + m.e);
    if (m.hp !== undefined) f.push('체력 ' + gsNum(m.hp));
    if (m.mp) f.push('마력 ' + gsNum(m.mp));
    if (m.xp) f.push('경험치 ' + gsNum(m.xp));
    if (m.at1 !== undefined) f.push('공격 ' + gsNum(m.at1) + (m.at2 ? '~' + gsNum(m.at2) : ''));
    if (m.df !== undefined) f.push('방어 ' + gsNum(m.df));
    if (m.rh !== undefined) f.push('타격저항 ' + m.rh);
    if (m.rm !== undefined) f.push('마법저항 ' + m.rm);
    if (m.el) f.push('속성 ' + m.el);
    if (m.str !== undefined) f.push('힘 ' + m.str + ' · 민첩 ' + (m.dex === undefined ? '-' : m.dex) + ' · 생명 ' + (m.vit === undefined ? '-' : m.vit) + ' · 지력 ' + (m.int === undefined ? '-' : m.int));
    if (m.st) f.push('출현 ' + m.st);
    return f;
  }

  function gsItemFacts(it) {
    var f = [];
    if (it.k) f.push(it.k + (it.s ? ' > ' + it.s : ''));
    if (it.pr !== undefined && it.pr !== null) f.push('가격 ' + gsNum(it.pr));
    if (it.dn) f.push('드랍 몬스터 ' + gsNum(it.dn) + '종');
    if (it.mr) f.push('최고 드랍률 ' + gsPct(it.mr));
    if (it.sc) f.push('획득처 ' + gsNum(it.sc) + '곳');
    return f;
  }

  function gsSourceText(s, bases) {
    if (!s) return '';
    var kind = s[0] || '획득';
    var who = s[1] || '';
    var region = s[2] || '';
    var pctTxt = s[3] !== null && s[3] !== undefined ? gsPct(s[3]) : (s[5] !== null && s[5] !== undefined ? '원값 ' + s[5] : '확인 필요');
    var qty = s[4] ? ' x' + s[4] : '';
    var head = kind === '몬스터 드랍' ? '' : kind + ' ';
    return head + who + (region ? ' (' + region + ')' : '') + ' · ' + pctTxt + qty;
  }

  function gsMonsterText(m) {
    var lines = [];
    lines.push('[몬스터] ' + m.n + (m.c ? ' (' + m.c + ')' : '') + ' — ' + gsMonsterFacts(m).join(' · '));
    if (m.dr && m.dr.length) {
      var drops = m.dr.slice(0, 10).map(function (d) {
        return d[0] + ' ' + gsRawPct(d[2]);
      });
      lines.push('  드랍 ' + m.dr.length + '종: ' + drops.join(', '));
    } else if (m.dg && m.dg.length) {
      lines.push('  도감 드랍(확률 없음): ' + m.dg.join(', '));
    }
    var skList = gsSkills(m.sk);
    if (skList.length) {
      var sk = skList.slice(0, 8).map(function (s) { return s[0] + (s[1] ? '(' + s[1] + ')' : ''); });
      lines.push('  사용 스킬: ' + sk.join(', '));
    }
    if (m.ref) lines.push('  참조: ' + m.ref);
    return lines.join('\n');
  }

  function gsItemText(it) {
    var lines = [];
    lines.push('[아이템] ' + it.n + (it.c !== undefined ? ' (코드 ' + it.c + ')' : '') + ' — ' + gsItemFacts(it).join(' · '));
    if (it.d) lines.push('  설명: ' + it.d);
    if (it.sr && it.sr.length) {
      var mon = it.sr.filter(function (s) { return s[0] === '몬스터 드랍'; }).slice(0, 6).map(function (s) { return gsSourceText(s); });
      var etc = it.sr.filter(function (s) { return s[0] !== '몬스터 드랍'; }).slice(0, 4).map(function (s) { return gsSourceText(s); });
      if (mon.length) lines.push('  몬스터 드랍: ' + mon.join(', '));
      if (etc.length) lines.push('  그 외 획득: ' + etc.join(' / '));
      if (it.sc > mon.length + etc.length) lines.push('  (그 밖에 ' + (it.sc - mon.length - etc.length) + '곳 더 있음)');
    } else if (it.ob) {
      lines.push('  획득 경로: ' + it.ob);
    }
    if (it.cr) lines.push('  제작/구매: ' + it.cr);
    return lines.join('\n');
  }

  function gsSkillText(s) {
    var f = [];
    if (s.u) f.push('사용 ' + s.u);
    if (s.mp !== undefined) f.push('마나 ' + s.mp);
    if (s.rng !== undefined) f.push('사거리 ' + s.rng);
    if (s.tgt) f.push('대상 ' + s.tgt);
    if (s.at !== undefined && s.at !== null) f.push('공격력 계수 ' + s.at);
    if (s.lvk !== undefined && s.lvk !== null) f.push('레벨 계수 ' + s.lvk);
    if (s.fix) f.push('고정값 ' + s.fix);
    var lines = ['[스킬] ' + s.n + (s.id ? ' (' + s.id + ')' : '') + (s.kind ? ' · ' + s.kind : '') + ' — ' + f.join(' · ')];
    if (s.f) lines.push('  공식: ' + s.f);
    if (s.add) lines.push('  추가: ' + s.add);
    return lines.join('\n');
  }

  function gsMapText(m) {
    var f = [];
    if (m.no !== undefined) f.push('번호 ' + m.no);
    if (m.k) f.push(m.k);
    if (m.battle) f.push('전투 ' + m.battle);
    if (m.mon) f.push('도감 몬스터 ' + m.mon + '종');
    if (m.w) f.push('날씨 ' + m.w);
    return '[맵] ' + m.n + ' — ' + f.join(' · ');
  }

  function gsTableText(b) {
    var lines = [];
    if (b.enh) {
      lines.push('[확률표] ' + String(b.t).replace(/\s*\(원본 표[^)]*\)/, '').replace(/^\d+\.\s*/, '') + ' (표 ' + b.n + '줄)');
      if (b.notes && b.notes.length) lines.push('  안내: ' + b.notes.slice(0, 3).join(' / '));
      if (b.h && b.h.length) {
        lines.push('  열: ' + b.h.slice(0, 14).join(' | '));
        (b.rows || []).slice(0, 6).forEach(function (r) {
          lines.push('   ' + r.slice(0, 14).join(' | '));
        });
        if (b.n > 6) lines.push('   … (' + (b.n - 6) + '줄 더)');
      }
    } else {
      lines.push('[확률표] ' + b.t + ' (표 ' + (b.rows || []).length + '줄 · 기준 ' + (b.basis || '표기 없음') + ')');
      (b.rows || []).slice(0, 8).forEach(function (r) {
        lines.push('   ' + [r[1], r[0], r[4] !== null ? gsPct(r[4]) : ''].filter(Boolean).join(' · '));
      });
      if ((b.rows || []).length > 8) lines.push('   … (' + (b.rows.length - 8) + '줄 더)');
    }
    return lines.join('\n');
  }

  function gsFormulaText(o) {
    var lines = ['[공식] ' + o.fn + (o.d ? ' — ' + o.d : '')];
    if (o.f) lines.push('  ' + o.f);
    if (o.raw) lines.push('  원문: ' + o.raw);
    return lines.join('\n');
  }

  function gsEntryText(e) {
    if (e.t === 'm') return gsMonsterText(e.o);
    if (e.t === 'i') return gsItemText(e.o);
    if (e.t === 's') return gsSkillText(e.o);
    if (e.t === 'p') return gsMapText(e.o);
    if (e.t === 't') return gsTableText(e.o);
    if (e.t === 'f') return gsFormulaText(e.o);
    return '';
  }

  function gsContext(q) {
    if (!GS.ready) return null;
    var ql = String(q || '').toLowerCase();
    var hits = gsSearch(q, 6);
    if (!hits.length) {
      if (!/거상|몬스터|아이템|스킬|드랍|강화|확률|맵|보스/.test(ql)) return null;
      var c0 = (GS.meta && GS.meta.counts) || {};
      return {
        count: 0,
        text: '[거상 DB] 질문과 맞는 항목을 찾지 못했다. DB 범위: 몬스터 ' + gsNum(c0.monsters) +
          ' · 아이템 ' + gsNum(c0.items) + ' · 스킬 ' + gsNum(c0.skills) + ' · 맵 ' + gsNum(c0.maps) +
          ' · 확률표 ' + ((c0.enhTables || 0) + (c0.otherTables || 0)) + '개. DB에 없는 내용은 지어내지 말고 "거상 DB에서 찾지 못했다"고 밝힌다.'
      };
    }
    var head = '[거상 DB · 2026-11-23 기준 클라이언트 원본 데이터]\n' +
      '아래 자료는 게임 데이터에서 추출한 실제 수치다. 질문과 관련된 항목이면 이 수치를 근거로 답하고, 숫자·확률·이름은 자료 그대로 인용한다. 자료에 없는 내용은 추측하지 말고 "DB에 없다"고 밝힌다.\n';
    var body = '';
    var used = 0;
    var seenName = {};
    for (var i = 0; i < hits.length; i++) {
      if (seenName[hits[i].t + '|' + hits[i].n]) continue;
      var t = gsEntryText(hits[i]);
      if (!t) continue;
      if (body.length + t.length > 4200) break;
      seenName[hits[i].t + '|' + hits[i].n] = 1;
      body += (body ? '\n' : '') + t;
      used++;
    }
    if (!body) return null;
    return { count: used, text: head + body };
  }

  /* ---------------- 거상 검색 UI ---------------- */
  function gsStatChips(list) {
    return list.map(function (x) { return '<span class="gs-stat">' + x + '</span>'; }).join('');
  }

  function gsCardHTML(e) {
    var o = e.o;
    var head = '<div class="gs-item-head"><div>' +
      '<span class="gs-type ' + e.t + '">' + GSTYPE_ICON[e.t] + ' ' + GSTYPE_LABEL[e.t] + '</span> ' +
      '<span class="gs-name">' + esc(e.n) + '</span>' +
      (o.c !== undefined && o.c !== null ? ' <span class="gs-sub">코드 ' + esc(o.c) + '</span>' : '') +
      '</div></div>';
    var body = '';

    if (e.t === 'm') {
      body += '<div class="gs-stats">' + gsStatChips(gsMonsterFacts(o)) + '</div>';
      if (o.dr && o.dr.length) {
        body += '<div class="gs-block"><h4>드랍 ' + o.dr.length + '종</h4><ul class="gs-list">' +
          o.dr.slice(0, 12).map(function (d) {
            return '<li>' + esc(d[0]) + '<i>' + gsRawPct(d[2]) + '</i></li>';
          }).join('') + '</ul></div>';
      } else if (o.dg && o.dg.length) {
        body += '<div class="gs-block"><h4>도감 드랍 (확률 없음)</h4><ul class="gs-list">' +
          o.dg.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') + '</ul></div>';
      }
      var skList = gsSkills(o.sk);
      if (skList.length) {
        body += '<div class="gs-block"><h4>사용 스킬</h4><ul class="gs-list">' +
          skList.slice(0, 12).map(function (s) { return '<li>' + esc(s[0]) + '</li>'; }).join('') + '</ul></div>';
      }
    } else if (e.t === 'i') {
      body += '<div class="gs-stats">' + gsStatChips(gsItemFacts(o)) + '</div>';
      if (o.d) body += '<p class="gs-note">' + esc(o.d) + '</p>';
      if (o.sr && o.sr.length) {
        body += '<div class="gs-block"><h4>획득처 (상위 ' + o.sr.length + '곳' + (o.sc > o.sr.length ? ' / 총 ' + o.sc + '곳' : '') + ')</h4><ul class="gs-list">' +
          o.sr.map(function (s) { return '<li>' + esc(gsSourceText(s)) + '</li>'; }).join('') + '</ul></div>';
      } else if (o.ob) {
        body += '<div class="gs-block"><h4>획득 경로</h4><p class="gs-note">' + esc(o.ob) + '</p></div>';
      }
      if (o.cr) body += '<div class="gs-block"><h4>제작·구매</h4><p class="gs-note">' + esc(o.cr) + '</p></div>';
    } else if (e.t === 's') {
      var facts = [];
      if (o.u) facts.push('사용 ' + o.u);
      if (o.mp !== undefined) facts.push('마나 ' + o.mp);
      if (o.rng !== undefined) facts.push('사거리 ' + o.rng);
      if (o.at !== undefined && o.at !== null) facts.push('공격력 계수 ' + o.at);
      if (o.lvk !== undefined && o.lvk !== null) facts.push('레벨 계수 ' + o.lvk);
      body += '<div class="gs-stats">' + gsStatChips(facts) + '</div>';
      if (o.f) body += '<div class="gs-block"><h4>공식</h4><p class="gs-note">' + esc(o.f) + '</p></div>';
    } else if (e.t === 'p') {
      body += '<div class="gs-stats">' + gsStatChips([
        o.k || '', o.battle ? '전투 ' + o.battle : '',
        o.mon ? '도감 몬스터 ' + o.mon + '종' : '', o.w ? '날씨 ' + o.w : ''
      ].filter(Boolean)) + '</div>';
    } else if (e.t === 't') {
      body += gsTableHTML(o);
    } else if (e.t === 'f') {
      body += '<p class="gs-note">' + esc(o.f || '') + '</p>';
    }

    var ask = gsAskText(e);
    body += '<div class="gs-actions">' +
      '<button type="button" class="btn ghost small" data-gs-ask="' + esc(ask) + '">✦ 비서에게 묻기</button>' +
      '<button type="button" class="btn ghost small" data-gs-copy="' + esc(gsKey(e)) + '">📋 복사</button>' +
      '</div>';
    return '<article class="gs-item">' + head + body + '</article>';
  }

  function gsTableHTML(b) {
    if (!b.enh) {
      var rows = (b.rows || []).slice(0, 60).map(function (r) {
        return '<tr><td>' + esc(r[1] || '') + '</td><td>' + esc(r[0] || '') + '</td><td>' +
          (r[4] !== null && r[4] !== undefined ? gsPct(r[4]) : '') + '</td></tr>';
      }).join('');
      return '<p class="gs-note">기준: ' + esc(b.basis || '표기 없음') + ' · ' + (b.rows || []).length + '줄</p>' +
        '<div class="gs-table-wrap"><table class="gs-table"><thead><tr><th>아이템</th><th>구분</th><th>확률</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
    }
    var head = (b.h || []).slice(0, 12).map(function (h) { return '<th>' + esc(h) + '</th>'; }).join('');
    var body = (b.rows || []).slice(0, 80).map(function (r) {
      return '<tr>' + r.slice(0, 12).map(function (c) { return '<td>' + esc(c === null || c === undefined ? '' : c) + '</td>'; }).join('') + '</tr>';
    }).join('');
    return (b.notes && b.notes.length ? '<p class="gs-note">' + esc(b.notes.join(' · ')) + '</p>' : '') +
      '<div class="gs-table-wrap"><table class="gs-table"><thead><tr>' + head + '</tr></thead><tbody>' + body + '</tbody></table></div>' +
      (b.n > 80 ? '<p class="gs-note">… ' + (b.n - 80) + '줄 더 있어요.</p>' : '');
  }

  function gsKey(e) {
    return e.t + '|' + e.n + '|' + (e.c === undefined || e.c === null ? '' : e.c);
  }

  function gsAskText(e) {
    if (e.t === 'm') return e.n + ' 드랍이랑 능력치 알려줘';
    if (e.t === 'i') return e.n + ' 어디서 나와?';
    if (e.t === 's') return e.n + ' 스킬 계수 알려줘';
    if (e.t === 'p') return e.n + ' 맵 정보 알려줘';
    if (e.t === 't') return e.n + ' 표 알려줘';
    return e.n + ' 공식 알려줘';
  }

  function gsRender(q) {
    var box = $('#gsResults');
    if (!box) return;
    gsLastQ = q;
    if (!GS.ready) {
      box.innerHTML = '<div class="gs-empty">' + (GS.error
        ? '거상 DB를 불러오지 못했어요. (' + esc(GS.error) + ')'
        : '거상 DB를 불러오는 중이에요…') + '</div>';
      return;
    }
    if (!String(q || '').trim()) {
      var c = (GS.meta && GS.meta.counts) || {};
      box.innerHTML = '<div class="gs-empty"><b>무엇이든 찾아보세요</b>' +
        '몬스터 ' + gsNum(c.monsters) + '종 · 아이템 ' + gsNum(c.items) + '종 · 스킬 ' + gsNum(c.skills) +
        '개 · 맵 ' + gsNum(c.maps) + '개 · 드랍·강화 확률표 ' + ((c.enhTables || 0) + (c.otherTables || 0)) + '개를 담았어요.<br>' +
        '이름 일부만 넣어도 찾아요. 예: 도철, 하급정수, 만월도끼춤</div>';
      return;
    }
    var hits = gsSearch(q, 40);
    if (gsType !== 'all') hits = hits.filter(function (e) { return e.t === gsType; });
    if (!hits.length) {
      box.innerHTML = '<div class="gs-empty"><b>"' + esc(q) + '" 에 맞는 항목이 없어요</b>' +
        '이름을 조금 줄이거나 다른 종류로 찾아보세요.</div>';
      return;
    }
    GS.lastHits = {};
    hits.forEach(function (e) { GS.lastHits[gsKey(e)] = e; });
    box.innerHTML = hits.slice(0, 12).map(gsCardHTML).join('') +
      (hits.length > 12 ? '<p class="gs-note">상위 12개만 보여줘요. 검색어를 좁혀 보세요.</p>' : '');
  }

  function gsAsk(text) {
    goTab('rooms');
    var ta = $('#chatInput');
    if (ta) {
      ta.value = text;
      autoGrow(ta);
      if (assistAvailable(chatTarget())) ta.focus();
    }
    if (!hasAnyKey()) {
      toast('질문은 채워 뒀어요. Gemini 키를 연결하면 바로 보낼 수 있어요 ✦');
      setTimeout(openSettings, 400);
      return;
    }
    toast('비서에게 물어볼 내용을 채웠어요 ✦');
  }

  /* ---------------- 접속 잠금 · 비밀번호 ---------------- */
  var LOCK = { cfg: null, temp: false, unlocked: false, pass: '', busy: false };
  var LOCK_KEY_SESSION = 'ai_office_unlock_session';
  var LOCK_KEY_REMEMBER = 'ai_office_unlock_remember';
  var LOCK_ITER = 150000;
  var APP_STARTED = false;

  function hasWebCrypto() {
    return !!(window.crypto && window.crypto.subtle && window.TextEncoder && window.TextDecoder);
  }
  function strBytes(s) { return new TextEncoder().encode(String(s)); }
  function b64FromBuf(buf) {
    var u = new Uint8Array(buf), out = '', CH = 0x8000;
    for (var i = 0; i < u.length; i += CH) {
      out += String.fromCharCode.apply(null, u.subarray(i, Math.min(i + CH, u.length)));
    }
    return btoa(out);
  }
  function bufFromB64(s) {
    var bin = atob(String(s || '').replace(/\s+/g, ''));
    var u = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return u;
  }
  async function pbkdf2Bits(pass, salt, iter) {
    var base = await crypto.subtle.importKey('raw', strBytes(pass), 'PBKDF2', false, ['deriveBits']);
    var bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt: salt, iterations: iter, hash: 'SHA-256' }, base, 256);
    return new Uint8Array(bits);
  }
  async function pbkdf2Key(pass, salt, iter) {
    var base = await crypto.subtle.importKey('raw', strBytes(pass), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: salt, iterations: iter, hash: 'SHA-256' },
      base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }

  function lockReadConfig() {
    var m = document.querySelector('meta[name="ai-office-lock"]');
    var raw = m ? String(m.getAttribute('content') || '').trim() : '';
    if (!raw) return null;
    var parts = raw.split(':');
    if (parts.length !== 4) return { broken: true };
    var iter = parseInt(parts[1], 10);
    if (!(iter > 0) || !parts[2] || !parts[3]) return { broken: true };
    return { temp: /-TEMP$/.test(parts[0]), iter: iter, salt: parts[2], hash: parts[3], broken: false };
  }

  async function verifyPass(pass) {
    if (!LOCK.cfg || LOCK.cfg.broken || !hasWebCrypto()) return false;
    try {
      var bits = await pbkdf2Bits(pass, bufFromB64(LOCK.cfg.salt), LOCK.cfg.iter);
      var want = bufFromB64(LOCK.cfg.hash);
      if (bits.length !== want.length) return false;
      var diff = 0;
      for (var i = 0; i < bits.length; i++) diff |= bits[i] ^ want[i];
      return diff === 0;
    } catch (e) { return false; }
  }

  function lockError(msg) {
    var el = $('#lockErr');
    if (!el) return;
    if (!msg) { el.hidden = true; el.textContent = ''; return; }
    el.hidden = false;
    el.textContent = msg;
  }
  function setLockBusy(on, label) {
    var btn = $('#lockBtn');
    if (btn) { btn.disabled = on; btn.textContent = on ? (label || '확인 중…') : '오피스 열기'; }
  }
  function showLockScreen() {
    var lock = $('#lockScreen');
    if (lock) lock.hidden = false;
    var root = $('#appRoot');
    if (root) root.hidden = true;
    document.body.classList.add('is-locked');
    setTimeout(function () { var inp = $('#lockPass'); if (inp) inp.focus(); }, 80);
  }
  function clearUnlockStore() {
    try { sessionStorage.removeItem(LOCK_KEY_SESSION); } catch (e) { /* ignore */ }
    try { localStorage.removeItem(LOCK_KEY_REMEMBER); } catch (e) { /* ignore */ }
  }

  function bindLock() {
    var form = $('#lockForm');
    if (form) form.addEventListener('submit', submitLock);
    var show = $('#lockShow');
    if (show) show.addEventListener('click', function () {
      var inp = $('#lockPass');
      if (!inp) return;
      var vis = inp.type === 'password';
      inp.type = vis ? 'text' : 'password';
      show.setAttribute('aria-pressed', vis ? 'true' : 'false');
      show.textContent = vis ? '🙈 숨기기' : '👁 보기';
      inp.focus();
    });
  }

  async function submitLock(ev) {
    if (ev) ev.preventDefault();
    if (LOCK.busy) return;
    var inp = $('#lockPass');
    var pass = String((inp && inp.value) || '').trim();
    if (!pass) { lockError('비밀번호를 입력해 주세요.'); if (inp) inp.focus(); return; }
    if (!LOCK.cfg || LOCK.cfg.broken) { lockError('잠금 설정을 읽지 못했어요. index.html의 잠금 설정을 확인해 주세요.'); return; }
    if (!hasWebCrypto()) { lockError('이 브라우저에서는 암호화 기능을 쓸 수 없어요. 최신 Chrome·Edge·Safari로 열어 주세요.'); return; }
    LOCK.busy = true;
    setLockBusy(true, '확인 중…');
    lockError('');
    var ok = await verifyPass(pass);
    LOCK.busy = false;
    setLockBusy(false);
    if (!ok) {
      lockError('비밀번호가 맞지 않아요. 다시 입력해 주세요.');
      if (inp) { inp.select(); inp.focus(); }
      return;
    }
    LOCK.pass = pass;
    try { sessionStorage.setItem(LOCK_KEY_SESSION, pass); } catch (e) { /* ignore */ }
    var remember = $('#lockRemember');
    if (remember && remember.checked) {
      try { localStorage.setItem(LOCK_KEY_REMEMBER, pass); } catch (e) { /* ignore */ }
    } else {
      try { localStorage.removeItem(LOCK_KEY_REMEMBER); } catch (e) { /* ignore */ }
    }
    if (inp) inp.value = '';
    enterApp();
  }

  function startLock() {
    LOCK.cfg = lockReadConfig();
    var tempNote = $('#lockTemp');
    if (tempNote) tempNote.hidden = !(LOCK.cfg && LOCK.cfg.temp);
    if (!LOCK.cfg) {
      toast('잠금 설정을 찾지 못해 잠금 없이 열었어요');
      enterApp();
      return;
    }
    if (LOCK.cfg.broken) {
      showLockScreen();
      lockError('잠금 설정 형식이 올바르지 않아요. 저장소의 index.html을 확인해 주세요.');
      return;
    }
    var stored = '';
    try { stored = sessionStorage.getItem(LOCK_KEY_SESSION) || ''; } catch (e) { /* ignore */ }
    if (!stored) { try { stored = localStorage.getItem(LOCK_KEY_REMEMBER) || ''; } catch (e) { /* ignore */ } }
    if (!stored) { showLockScreen(); return; }
    showLockScreen();
    setLockBusy(true, '확인 중…');
    verifyPass(stored).then(function (ok) {
      setLockBusy(false);
      if (ok) {
        LOCK.pass = stored;
        try { sessionStorage.setItem(LOCK_KEY_SESSION, stored); } catch (e) { /* ignore */ }
        enterApp();
      } else {
        clearUnlockStore();
        lockError('저장된 비밀번호가 맞지 않아요. 다시 입력해 주세요.');
      }
    });
  }

  function lockNow() {
    if (!LOCK.cfg || LOCK.cfg.broken) { toast('잠금 설정이 없어 잠글 수 없어요'); return; }
    LOCK.pass = '';
    LOCK.unlocked = false;
    clearUnlockStore();
    tgReset(true);
    var inp = $('#lockPass');
    if (inp) inp.value = '';
    var rem = $('#lockRemember');
    if (rem) rem.checked = false;
    lockError('');
    showLockScreen();
  }

  function enterApp() {
    LOCK.unlocked = true;
    var lock = $('#lockScreen');
    if (lock) lock.hidden = true;
    document.body.classList.remove('is-locked');
    var root = $('#appRoot');
    if (root) root.hidden = false;
    if (APP_STARTED) {
      renderTg();
      renderStock();
      stockLoadBase(true);
      return;
    }
    APP_STARTED = true;
    currentRoom = state.currentRoom;
    buildAssistSettings();
    renderAll();
    buildBots();
    startBots();
    setInterval(renderClock, 15000);
    setTimeout(gsLoad, 200);
    renderTg();
    setTimeout(function () { stockLoadBase(true); }, 400);

    var map = $('#map');
    if (map && typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(function () { measureMap(); paintBots(); }).observe(map);
    }
    window.addEventListener('load', function () { measureMap(); paintBots(); });
  }

  /* ---- 암호화 (PBKDF2-SHA256 · AES-256-GCM, 이 브라우저에서만) ---- */
  var CRYPTO_ITER = 150000;

  async function aesEncrypt(payload, pass) {
    var salt = crypto.getRandomValues(new Uint8Array(16));
    var iv = crypto.getRandomValues(new Uint8Array(12));
    var key = await pbkdf2Key(pass, salt, CRYPTO_ITER);
    var ct = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: iv, tagLength: 128 }, key, strBytes(JSON.stringify(payload)));
    return {
      v: 1, alg: 'PBKDF2-AES-256-GCM', iter: CRYPTO_ITER,
      salt: b64FromBuf(salt), iv: b64FromBuf(iv), ct: b64FromBuf(ct)
    };
  }

  async function aesDecrypt(obj, pass) {
    if (!obj || typeof obj !== 'object' || !obj.salt || !obj.iv || !obj.ct) throw new Error('암호문 형식이 아니에요.');
    var iter = Number(obj.iter) || CRYPTO_ITER;
    var key = await pbkdf2Key(pass, bufFromB64(obj.salt), iter);
    var buf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: bufFromB64(obj.iv), tagLength: 128 }, key, bufFromB64(obj.ct));
    return JSON.parse(new TextDecoder().decode(buf));
  }

  /* ---------------- 텔레그램 채팅 (💬 미로 채팅) ---------------- */
  var TG_CONFIG_URL = 'data/telegram-config.enc.json';
  var TG_HISTORY_URL = 'data/telegram-history.enc.json';
  var TG_KEY_MSGS = 'ai_office_tg_messages_v1';
  var TG_KEY_SESSION = 'ai_office_tg_session';
  var TG_POLL_MS = 30000;
  var TG_STORE_MAX = 400;
  var TG = {
    unlocked: false, pass: '', cfg: null, opening: false, sending: false,
    msgs: [], histBusy: false, timer: null
  };

  function tgId(dir, at, text) {
    return String(dir || 'out') + '-' + String(at || '') + '-' + String(text || '').slice(0, 40);
  }

  function tgLoadMsgs() {
    var raw = '';
    try { raw = localStorage.getItem(TG_KEY_MSGS) || ''; } catch (e) { raw = ''; }
    var arr = [];
    if (raw) { try { arr = JSON.parse(raw); } catch (e) { arr = []; } }
    if (!Array.isArray(arr)) arr = [];
    TG.msgs = arr.filter(function (m) { return m && typeof m.text === 'string'; }).map(function (m) {
      return {
        id: m.id ? String(m.id) : tgId(m.dir, m.at, m.text),
        dir: m.dir === 'in' ? 'in' : 'out',
        text: String(m.text),
        who: typeof m.who === 'string' ? m.who : '',
        at: Number(m.at) || 0
      };
    }).sort(function (a, b) { return a.at - b.at; });
  }

  function tgSaveMsgs() {
    TG.msgs = TG.msgs.slice(-TG_STORE_MAX);
    try { localStorage.setItem(TG_KEY_MSGS, JSON.stringify(TG.msgs)); } catch (e) { /* ignore */ }
  }

  function tgAdd(msg) {
    var id = msg.id || tgId(msg.dir, msg.at || Date.now(), msg.text);
    for (var i = 0; i < TG.msgs.length; i++) if (TG.msgs[i].id === id) return false;
    TG.msgs.push({
      id: id, dir: msg.dir === 'in' ? 'in' : 'out',
      text: String(msg.text || ''), who: String(msg.who || ''),
      at: Number(msg.at) || Date.now()
    });
    TG.msgs.sort(function (a, b) { return a.at - b.at; });
    return true;
  }

  function tgMerge(list) {
    var changed = false;
    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      if (!m || typeof m.text !== 'string' || !String(m.text).trim()) continue;
      if (tgAdd({ id: m.id, dir: m.dir, text: m.text, who: m.who, at: m.at })) changed = true;
    }
    if (changed) tgSaveMsgs();
    return changed;
  }

  function tgMsgHTML(m) {
    var mine = m.dir === 'out';
    return '<div class="chat-msg ' + (mine ? 'user' : 'model') + '">' +
      (mine ? '' : '<span class="who">' + esc(m.who || '미로') + '</span>') +
      '<div class="chat-bubble">' + richText(m.text) + '</div>' +
      '<span class="chat-time">' + esc(fmtChatTime(m.at)) + (mine ? ' · 전송됨' : '') + '</span>' +
      '</div>';
  }

  function renderTgLog() {
    var log = $('#tgLog');
    if (!log) return;
    if (!TG.msgs.length) {
      log.innerHTML = '<div class="chat-empty"><b>💬 미로에게 바로 말 걸기</b>' +
        '<p>여기서 보낸 메시지는 텔레그램 ‘미로 비서실’로 가고, 미로가 최대 5분 안에 확인해 답장해요. 예: “내일 서울 날씨 알려줘”</p></div>';
      return;
    }
    log.innerHTML = TG.msgs.map(tgMsgHTML).join('');
    log.scrollTop = log.scrollHeight;
  }

  function renderTg() {
    var gate = $('#tgGate');
    var chat = $('#tgChat');
    if (gate) gate.hidden = TG.unlocked;
    if (chat) chat.hidden = !TG.unlocked;
    var chip = $('.tg-lock-chip');
    if (chip) chip.textContent = TG.unlocked ? '🔓 열림' : '🔒 비밀번호 잠금';
    if (!TG.unlocked) return;
    renderTgLog();
  }

  function tgGateError(msg) {
    var el = $('#tgGateErr');
    if (!el) return;
    if (!msg) { el.hidden = true; el.textContent = ''; return; }
    el.hidden = false;
    el.textContent = msg;
  }

  function setTgOpening(on) {
    TG.opening = on;
    var b = $('#tgOpen');
    if (b) { b.disabled = on; b.textContent = on ? '여는 중…' : '채팅 열기'; }
  }
  function setTgSending(on) {
    TG.sending = on;
    var b = $('#tgSendBtn');
    if (b) { b.disabled = on; b.textContent = on ? '보내는 중…' : '보내기'; }
  }

  async function tgReadConfig(pass) {
    var res = await fetch(TG_CONFIG_URL + '?t=' + Date.now(), { cache: 'no-store' });
    if (!res.ok) {
      throw new Error('채팅 설정을 불러오지 못했어요. (HTTP ' + res.status + ')' +
        (res.status === 404 ? ' data/telegram-config.enc.json 파일을 확인해 주세요.' : ''));
    }
    var obj = await res.json();
    var cfg = await aesDecrypt(obj, pass);
    if (!cfg || !cfg.bot_token || !cfg.chat_id) throw new Error('채팅 설정 내용이 비어 있어요.');
    return cfg;
  }

  function tgErrorText(e) {
    if (e && e.name === 'OperationError') return '비밀번호가 맞지 않아요. 다시 입력해 주세요.';
    return (e && e.message) || '채팅을 열지 못했어요.';
  }

  async function tgOpenWith(pass, silent) {
    if (TG.opening) return false;
    setTgOpening(true);
    tgGateError('');
    try {
      var cfg = await tgReadConfig(pass);
      TG.pass = pass;
      TG.cfg = cfg;
      TG.unlocked = true;
      try { sessionStorage.setItem(TG_KEY_SESSION, pass); } catch (e) { /* ignore */ }
      var inp = $('#tgPass');
      if (inp) inp.value = '';
      renderTg();
      tgStartPoll();
      tgLoadHistory();
      if (!silent) toast('미로 채팅을 열었어요 💬');
      return true;
    } catch (e) {
      TG.unlocked = false;
      TG.cfg = null;
      try { sessionStorage.removeItem(TG_KEY_SESSION); } catch (e2) { /* ignore */ }
      renderTg();
      tgGateError(tgErrorText(e));
      if (!silent) {
        var field = $('#tgPass');
        if (field) { field.select(); field.focus(); }
      }
      return false;
    } finally {
      setTgOpening(false);
    }
  }

  async function submitTgGate(ev) {
    if (ev) ev.preventDefault();
    if (TG.opening) return;
    var inp = $('#tgPass');
    var pass = String((inp && inp.value) || '').trim();
    if (!pass) { tgGateError('비밀번호를 입력해 주세요.'); if (inp) inp.focus(); return; }
    await tgOpenWith(pass);
  }

  function tgReset(silent) {
    TG.unlocked = false;
    TG.pass = '';
    TG.cfg = null;
    try { sessionStorage.removeItem(TG_KEY_SESSION); } catch (e) { /* ignore */ }
    stopTgPoll();
    var inp = $('#tgPass');
    if (inp) { inp.value = ''; inp.type = 'password'; }
    var show = $('#tgShow');
    if (show) { show.setAttribute('aria-pressed', 'false'); show.textContent = '👁 보기'; }
    tgGateError('');
    renderTg();
    if (!silent) toast('미로 채팅을 잠갔어요 🔒');
  }

  function tgLock() { tgReset(false); }

  async function tgSend() {
    if (!TG.unlocked || !TG.cfg) { toast('먼저 비밀번호로 채팅을 열어 주세요'); return; }
    if (TG.sending) return;
    var ta = $('#tgInput');
    var text = String((ta && ta.value) || '').trim();
    if (!text) { toast('보낼 내용을 적어 주세요'); if (ta) ta.focus(); return; }
    setTgSending(true);
    try {
      var res = await fetch('https://api.telegram.org/bot' + TG.cfg.bot_token + '/sendMessage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: TG.cfg.chat_id, text: '[웹오피스] ' + text })
      });
      var j = null;
      try { j = await res.json(); } catch (e) { j = null; }
      if (!res.ok || !j || j.ok !== true) throw new Error(tgApiError(res, j));
      var at = Date.now();
      if (j.result && j.result.date) at = Number(j.result.date) * 1000;
      tgAdd({ dir: 'out', text: text, who: '나', at: at });
      tgSaveMsgs();
      if (ta) { ta.value = ''; autoGrow(ta); }
      renderTgLog();
      toast('미로 비서실로 보냈어요 💬');
    } catch (e) {
      var msg = (e && e.message) || '';
      if (e && e.name === 'TypeError') msg = '텔레그램에 연결하지 못했어요. 인터넷 연결과 봇 토큰을 확인해 주세요';
      toast(msg || '전송하지 못했어요. 인터넷 연결을 확인해 주세요');
    } finally {
      setTgSending(false);
    }
  }

  function tgApiError(res, j) {
    var d = (j && j.description) || '';
    if (res.status === 401 || res.status === 404) return '봇 토큰이 올바르지 않아요. 설정 파일을 다시 만들어 주세요.';
    if (res.status === 400 && /chat not found/i.test(d)) return '텔레그램 방을 찾지 못했어요. chat_id를 확인해 주세요.';
    if (res.status === 403) return '봇이 이 방에 메시지를 보낼 권한이 없어요. (' + (d || '403') + ')';
    if (res.status === 429) return '텔레그램이 잠시 제한했어요. 조금 뒤에 다시 보내 주세요.';
    return '전송이 실패했어요. (HTTP ' + res.status + (d ? ' · ' + d : '') + ')';
  }

  async function tgLoadHistory() {
    if (!TG.unlocked || TG.histBusy) return;
    TG.histBusy = true;
    try {
      var res = await fetch(TG_HISTORY_URL + '?t=' + Date.now(), { cache: 'no-store' });
      if (res.status === 404) return;
      if (!res.ok) throw new Error('HTTP ' + res.status);
      var obj = await res.json();
      var arr = await aesDecrypt(obj, TG.pass);
      if (!Array.isArray(arr)) return;
      if (tgMerge(arr)) renderTgLog();
    } catch (e) {
      /* 기록 파일이 아직 없거나 비어 있으면 조용히 넘어감 */
    } finally {
      TG.histBusy = false;
    }
  }

  function tgStartPoll() {
    stopTgPoll();
    TG.timer = setInterval(function () {
      if (!document.hidden) tgLoadHistory();
    }, TG_POLL_MS);
  }
  function stopTgPoll() {
    if (TG.timer) { clearInterval(TG.timer); TG.timer = null; }
  }

  function tgEnterTab() {
    renderTg();
    if (TG.unlocked) { tgLoadHistory(); return; }
    var stored = '';
    try { stored = sessionStorage.getItem(TG_KEY_SESSION) || ''; } catch (e) { stored = ''; }
    if (stored) tgOpenWith(stored, true);
  }

  /* ---------------- notifications ---------------- */
  function updateBellBadge() {
    var unread = state.activity.filter(function (a) { return a.ts > state.lastRead; }).length;
    var badge = $('#bellCount');
    if (unread > 0) {
      badge.hidden = false;
      badge.textContent = unread > 9 ? '9+' : String(unread);
    } else {
      badge.hidden = true;
    }
  }

  function renderBell() {
    updateBellBadge();

    var list = $('#bellList');
    if (!state.activity.length) {
      list.innerHTML = '<li class="empty-state">새 알림이 없어요</li>';
      return;
    }
    list.innerHTML = state.activity.slice(0, 20).map(function (a) {
      var fresh = a.ts > state.lastRead;
      return '<li class="pop-item' + (fresh ? ' fresh' : '') + '">' +
        '<span class="ico" aria-hidden="true">' + a.icon + '</span>' +
        '<span class="txt">' + esc(a.text) + '<time>' + esc(ago(a.ts)) + '</time></span></li>';
    }).join('');
  }

  function openBell() {
    renderBell();
    var pop = $('#bellPop');
    pop.hidden = false;
    $('#bellBtn').setAttribute('aria-expanded', 'true');
    state.lastRead = Date.now();
    save();
    updateBellBadge();
  }

  function closeBell() {
    var pop = $('#bellPop');
    if (!pop || pop.hidden) return;
    pop.hidden = true;
    var btn = $('#bellBtn');
    if (btn) btn.setAttribute('aria-expanded', 'false');
  }

  function toggleBell() {
    var pop = $('#bellPop');
    if (pop.hidden) openBell(); else closeBell();
  }

  /* ---------------- master render ---------------- */
  function renderAll() {
    applyPrefs();
    renderClock();
    renderRoomCards();
    renderRoomPanel();
    renderTodos();
    renderLinks();
    renderCalendar();
    renderAI();
    renderAIStatus();
    renderChat();
    renderDebate();
    renderLottoList();
    renderStock();
    renderBell();
    gsRenderStatus();
    gsRender('');
    renderTg();
  }

  /* ---------------- events ---------------- */
  function bind() {
    $('#tabs').addEventListener('click', function (e) {
      var b = e.target.closest('.tab-btn');
      if (b) goTab(b.getAttribute('data-tab'));
    });

    // 오피스 잠그기
    var lockBtn = $('#lockNowBtn');
    if (lockBtn) lockBtn.addEventListener('click', lockNow);

    // 미로 채팅
    var tgForm = $('#tgForm');
    if (tgForm) tgForm.addEventListener('submit', submitTgGate);
    var tgShowBtn = $('#tgShow');
    if (tgShowBtn) tgShowBtn.addEventListener('click', function () {
      var inp = $('#tgPass');
      if (!inp) return;
      var vis = inp.type === 'password';
      inp.type = vis ? 'text' : 'password';
      tgShowBtn.setAttribute('aria-pressed', vis ? 'true' : 'false');
      tgShowBtn.textContent = vis ? '🙈 숨기기' : '👁 보기';
      inp.focus();
    });
    var tgLockBtn = $('#tgLock');
    if (tgLockBtn) tgLockBtn.addEventListener('click', tgLock);
    var tgRefreshBtn = $('#tgRefresh');
    if (tgRefreshBtn) tgRefreshBtn.addEventListener('click', function () {
      tgLoadHistory();
      renderTgLog();
      toast('최근 대화를 다시 불러왔어요');
    });
    var tgSendForm = $('#tgSendForm');
    if (tgSendForm) tgSendForm.addEventListener('submit', function (e) { e.preventDefault(); tgSend(); });
    var tgInput = $('#tgInput');
    if (tgInput) {
      tgInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !e.repeat) {
          e.preventDefault();
          tgSend();
        }
      });
      tgInput.addEventListener('input', function () { autoGrow(this); });
    }

    // theme
    document.addEventListener('click', function (e) {
      var tb = e.target.closest('[data-theme-btn]');
      if (tb) toggleTheme(tb.getAttribute('data-theme-btn'));
    });

    // motion
    $('#motionBtn').addEventListener('click', toggleMotion);
    $('#motionBtn2').addEventListener('click', toggleMotion);

    // rooms entry
    document.addEventListener('click', function (e) {
      var rc = e.target.closest('[data-room]');
      if (rc && !rc.closest('#roomTabs')) goRoom(rc.getAttribute('data-room'));
    });
    $('#roomTabs').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-room]');
      if (!b) return;
      currentRoom = b.getAttribute('data-room');
      state.currentRoom = currentRoom;
      save();
      renderRoomPanel();
    });

    // memo form
    $('#memoForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var ta = $('#memoInput');
      if (addMemo(ta.value)) ta.value = '';
    });
    $('#memoInput').addEventListener('keydown', function (e) {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        $('#memoForm').dispatchEvent(new Event('submit', { cancelable: true }));
      }
    });
    $('#clearMemos').addEventListener('click', function () {
      if (!state.rooms[currentRoom].memos.length) return;
      if (!window.confirm(ROOMS[currentRoom].name + '의 메모를 모두 지울까요?')) return;
      state.rooms[currentRoom].memos = [];
      save();
      renderRoomPanel();
      renderRoomCards();
      toast('메모를 모두 지웠어요');
    });

    // memo delete (event delegation)
    document.addEventListener('click', function (e) {
      var del = e.target.closest('[data-del-memo]');
      if (del) { deleteMemo(del.getAttribute('data-del-memo')); return; }
    });

    // todos
    $('#todoForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var input = $('#todoInput');
      if (addTodo(input.value)) input.value = '';
    });
    $('#todoList').addEventListener('change', function (e) {
      var cb = e.target.closest('[data-todo-toggle]');
      if (cb) toggleTodo(cb.getAttribute('data-todo-toggle'));
    });
    document.addEventListener('click', function (e) {
      var del = e.target.closest('[data-del-todo]');
      if (!del) return;
      var id = del.getAttribute('data-del-todo');
      state.todos = state.todos.filter(function (t) { return t.id !== id; });
      save();
      renderTodos();
      toast('할 일을 삭제했어요');
    });

    // links
    $('#linkForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var name = $('#linkName'), url = $('#linkUrl');
      if (addLink(name.value, url.value)) { name.value = ''; url.value = ''; name.focus(); }
    });
    document.addEventListener('click', function (e) {
      var del = e.target.closest('[data-del-link]');
      if (!del) return;
      var id = del.getAttribute('data-del-link');
      state.links = state.links.filter(function (l) { return l.id !== id; });
      save();
      renderLinks();
      toast('링크를 삭제했어요');
    });

    // calendar
    $('#calPrev').addEventListener('click', function () { shiftMonth(-1); });
    $('#calNext').addEventListener('click', function () { shiftMonth(1); });
    $('#calToday').addEventListener('click', goToday);
    $('#calGrid').addEventListener('click', function (e) {
      var cell = e.target.closest('[data-date]');
      if (!cell) return;
      state.selectedDate = cell.getAttribute('data-date');
      save();
      renderCalendar();
    });
    $('#eventForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var input = $('#eventInput');
      if (addEvent(input.value)) input.value = '';
    });
    document.addEventListener('click', function (e) {
      var del = e.target.closest('[data-del-event]');
      if (!del) return;
      var id = del.getAttribute('data-del-event');
      var key = state.selectedDate;
      if (!state.events[key]) return;
      state.events[key] = state.events[key].filter(function (x) { return x.id !== id; });
      if (!state.events[key].length) delete state.events[key];
      save();
      renderCalendar();
      toast('일정을 삭제했어요');
    });

    // AI
    $('#gauges').addEventListener('click', function (e) {
      var b = e.target.closest('[data-ai-id]');
      if (!b) return;
      adjustAI(b.getAttribute('data-ai-id'), Number(b.getAttribute('data-delta')));
    });
    $('#aiReset').addEventListener('click', resetAI);
    $('#aiMemoForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var ta = $('#aiMemoInput');
      var text = ta.value.trim();
      if (!text) { toast('메모 내용을 적어 주세요'); return; }
      state.aiMemos.unshift({ id: uid(), text: text, at: Date.now() });
      save();
      ta.value = '';
      renderAI();
      toast('사용 메모를 기록했어요');
    });
    document.addEventListener('click', function (e) {
      var del = e.target.closest('[data-del-ai]');
      if (!del) return;
      var id = del.getAttribute('data-del-ai');
      state.aiMemos = state.aiMemos.filter(function (m) { return m.id !== id; });
      save();
      renderAI();
      toast('메모를 삭제했어요');
    });

    // lotto
    $('#genBtn').addEventListener('click', drawLotto);    document.addEventListener('click', function (e) {
      var del = e.target.closest('[data-del-lotto]');
      if (!del) return;
      var id = del.getAttribute('data-del-lotto');
      state.lotto = state.lotto.filter(function (l) { return l.id !== id; });
      save();
      renderLottoList();
      toast('저장한 번호를 삭제했어요');
    });

    // AI 설정 · 1:1 채팅 · 안건 토론
    var aiBtn = $('#aiBtn');
    if (aiBtn) aiBtn.addEventListener('click', openSettings);
    ['#geminiSettingsBtn', '#chatSetupBtn', '#aiSettingsBtn'].forEach(function (sel) {
      var el = $(sel);
      if (el) el.addEventListener('click', openSettings);
    });
    $('#aiClose').addEventListener('click', closeAI);
    $('#aiCloseFooter').addEventListener('click', closeAI);
    $('#aiModal').addEventListener('click', function (e) {
      if (e.target.closest('[data-close-ai]')) { closeAI(); return; }
      var tog = e.target.closest('[data-toggle]');
      if (tog) { toggleKeyVisibility(tog); return; }
      var del = e.target.closest('[data-delete]');
      if (del) { deleteKey(del.getAttribute('data-delete')); return; }
      var test = e.target.closest('[data-test]');
      if (test) { testConnection(test.getAttribute('data-test')); return; }
    });
    $('#aiModal').addEventListener('input', function (e) {
      if (e.target.id === 'geminiKey' || /^a[123]Key$/.test(e.target.id)) renderAssistStates();
    });
    $('#aiModal').addEventListener('change', function (e) {
      var sel = e.target.closest('select[data-model]');
      if (!sel) return;
      var id = sel.getAttribute('data-model');
      var custom = $('#' + id + 'ModelCustom');
      if (!custom) return;
      custom.hidden = sel.value !== '__custom';
      if (!custom.hidden) custom.focus();
    });
    $('#aiSave').addEventListener('click', saveAISettings);

    $('#chatChannels').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-target]');
      if (!b) return;
      var t = b.getAttribute('data-target');
      state.chatTargets[currentRoom] = t;
      save();
      renderChat();
    });
    $('#chatForm').addEventListener('submit', function (e) {
      e.preventDefault();
      sendChat();
    });
    $('#chatInput').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !e.repeat) {
        e.preventDefault();
        sendChat();
      }
    });
    $('#chatInput').addEventListener('input', function () { autoGrow(this); });
    $('#geminiClear').addEventListener('click', clearChat);
    $('#chatLog').addEventListener('click', function (e) {
      var s = e.target.closest('[data-suggest]');
      if (!s) return;
      var ta = $('#chatInput');
      if (!ta) return;
      ta.value = s.getAttribute('data-suggest') || '';
      autoGrow(ta);
      ta.focus();
    });

    $('#debateForm').addEventListener('submit', function (e) {
      e.preventDefault();
      runDebate();
    });
    $('#debateInput').addEventListener('keydown', function (e) {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        runDebate();
      }
    });
    $('#debateAnswers').addEventListener('click', function (e) {
      var adopt = e.target.closest('[data-adopt]');
      if (adopt) { adoptAnswer(adopt.getAttribute('data-adopt')); return; }
      var copy = e.target.closest('[data-copy-answer]');
      if (copy) { copyAnswer(copy.getAttribute('data-copy-answer')); return; }
      var open = e.target.closest('[data-open-settings]');
      if (open) openSettings();
    });
    $('#adoptedCopy').addEventListener('click', copyLatestAdopted);
    $('#adoptedList').addEventListener('click', function (e) {
      var cp = e.target.closest('[data-copy-adopted]');
      if (cp) { copyAdopted(cp.getAttribute('data-copy-adopted')); return; }
      var del = e.target.closest('[data-del-adopted]');
      if (!del) return;
      var id = del.getAttribute('data-del-adopted');
      state.adopted = state.adopted.filter(function (x) { return x.id !== id; });
      save();
      renderDebate();
      toast('채택 기록을 지웠어요');
    });

    // 거상 DB 검색
    var gsForm = $('#gsForm');
    if (gsForm) {
      gsForm.addEventListener('submit', function (e) {
        e.preventDefault();
        var q = $('#gsQuery');
        gsRender(q ? q.value : '');
      });
      var gsq = $('#gsQuery');
      var gsTimer = null;
      gsq.addEventListener('input', function () {
        clearTimeout(gsTimer);
        gsTimer = setTimeout(function () { gsRender(gsq.value); }, 180);
      });
    }
    var gsFilters = $('#gsFilters');
    if (gsFilters) {
      gsFilters.addEventListener('click', function (e) {
        var b = e.target.closest('button[data-gs-type]');
        if (!b) return;
        gsType = b.getAttribute('data-gs-type');
        $$('#gsFilters button').forEach(function (x) {
          x.classList.toggle('is-active', x === b);
        });
        gsRender(gsLastQ);
      });
    }
    var gsChips = $('#gsChips');
    if (gsChips) {
      gsChips.addEventListener('click', function (e) {
        var b = e.target.closest('button[data-gs-q]');
        if (!b) return;
        var q = $('#gsQuery');
        if (q) q.value = b.getAttribute('data-gs-q');
        gsRender(b.getAttribute('data-gs-q'));
      });
    }
    var gsResults = $('#gsResults');
    if (gsResults) {
      gsResults.addEventListener('click', function (e) {
        var ask = e.target.closest('[data-gs-ask]');
        if (ask) { gsAsk(ask.getAttribute('data-gs-ask')); return; }
        var cp = e.target.closest('[data-gs-copy]');
        if (cp) {
          var key = cp.getAttribute('data-gs-copy');
          var entry = GS.lastHits && GS.lastHits[key];
          if (!entry) { toast('복사할 내용을 찾지 못했어요'); return; }
          copyText(gsEntryText(entry)).then(function (ok) {
            toast(ok ? '거상 DB 내용을 복사했어요 📋' : '복사하지 못했어요. 길게 눌러 복사해 주세요');
          });
        }
      });
    }

    // 주식 포트폴리오
    var stockForm = $('#stockForm');
    if (stockForm) {
      stockForm.addEventListener('submit', stockSubmit);
      var mk = $('#stockMarket');
      if (mk) mk.addEventListener('change', stockSetMarketUI);
      var sc = $('#stockCancel');
      if (sc) sc.addEventListener('click', function () { stockResetForm(); toast('수정을 취소했어요'); });
    }
    var stockTable = $('#stockTableWrap');
    if (stockTable) {
      stockTable.addEventListener('click', function (e) {
        var ed = e.target.closest('[data-stock-edit]');
        if (ed) { stockStartEdit(ed.getAttribute('data-stock-edit')); return; }
        var del = e.target.closest('[data-stock-del]');
        if (del) stockDelete(del.getAttribute('data-stock-del'));
      });
    }
    var stockFxInp = $('#stockFx');
    if (stockFxInp) {
      var applyFx = function () {
        clearTimeout(stockFxTimer);
        stockFxTimer = setTimeout(function () { stockSetFx(stockFxInp.value); }, 500);
      };
      stockFxInp.addEventListener('input', applyFx);
      stockFxInp.addEventListener('change', function () { clearTimeout(stockFxTimer); stockSetFx(stockFxInp.value); });
    }
    var demoBtn = $('#stockDemoBtn');
    if (demoBtn) demoBtn.addEventListener('click', function () {
      stockDemo = !stockDemo;
      renderStock();
      toast(stockDemo ? '예시 화면을 켰어요. 내 종목은 그대로예요 🧪' : '예시 화면을 닫았어요');
    });
    var stExport = $('#stockExport');
    if (stExport) stExport.addEventListener('click', stockExportEnc);
    var stImport = $('#stockImport');
    if (stImport) stImport.addEventListener('click', stockImportEnc);
    var stRestore = $('#stockRestore');
    if (stRestore) stRestore.addEventListener('click', stockRestoreBase);
    var stAsk = $('#stockAsk');
    if (stAsk) stAsk.addEventListener('click', stockAskMiro);

    // bell
    $('#bellBtn').addEventListener('click', function (e) {
      e.stopPropagation();
      toggleBell();
    });
    $('#bellPop').addEventListener('click', function (e) { e.stopPropagation(); });
    $('#bellClear').addEventListener('click', function () {
      state.lastRead = Date.now();
      save();
      renderBell();
      closeBell();
      toast('알림을 모두 읽음으로 표시했어요');
    });
    document.addEventListener('click', function (e) {
      if (!e.target.closest('#bellPop') && !e.target.closest('#bellBtn')) closeBell();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { closeBell(); closeAI(); }
    });

    // reset
    $('#resetAll').addEventListener('click', function () {
      if (!window.confirm('모든 메모와 설정을 처음 상태로 되돌릴까요? 되돌릴 수 없어요.')) return;
      state = defaultState();
      currentRoom = 'meeting';
      if (STOCK_BASE.loaded && STOCK_BASE.payload) state.stock = stockPayloadToState(STOCK_BASE.payload);
      localStorage.removeItem(KEY);
      save();
      renderAll();
      buildBots();
      goTab('map');
      toast('처음 상태로 되돌렸어요');
    });

    // resize
    var rt = null;
    window.addEventListener('resize', function () {
      clearTimeout(rt);
      rt = setTimeout(function () {
        measureMap();
        paintBots();
      }, 120);
    });
    window.addEventListener('orientationchange', function () {
      setTimeout(function () { measureMap(); paintBots(); }, 300);
    });
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) lastT = performance.now();
    });
  }

  /* ---------------- init ---------------- */
  function init() {
    loadAI();
    tgLoadMsgs();
    state = load();
    applyPrefs();
    bindLock();
    bind();
    startLock();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
