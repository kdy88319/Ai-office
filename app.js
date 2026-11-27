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
      lotto: [],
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

    s.lotto = (Array.isArray(raw.lotto) ? raw.lotto : []).filter(function (l) {
      return l && Array.isArray(l.numbers) && l.numbers.length === 6;
    }).slice(0, 20).map(function (l) {
      return { id: l.id || uid(), numbers: l.numbers.map(Number), at: Number(l.at) || Date.now() };
    });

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
    renderLottoList();
    renderBell();
  }

  /* ---------------- events ---------------- */
  function bind() {
    $('#tabs').addEventListener('click', function (e) {
      var b = e.target.closest('.tab-btn');
      if (b) goTab(b.getAttribute('data-tab'));
    });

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
    $('#genBtn').addEventListener('click', drawLotto);
    document.addEventListener('click', function (e) {
      var del = e.target.closest('[data-del-lotto]');
      if (!del) return;
      var id = del.getAttribute('data-del-lotto');
      state.lotto = state.lotto.filter(function (l) { return l.id !== id; });
      save();
      renderLottoList();
      toast('저장한 번호를 삭제했어요');
    });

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
      if (e.key === 'Escape') closeBell();
    });

    // reset
    $('#resetAll').addEventListener('click', function () {
      if (!window.confirm('모든 메모와 설정을 처음 상태로 되돌릴까요? 되돌릴 수 없어요.')) return;
      state = defaultState();
      currentRoom = 'meeting';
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
    state = load();
    currentRoom = state.currentRoom;
    applyPrefs();
    renderAll();
    buildBots();
    startBots();
    bind();
    setInterval(renderClock, 15000);

    var map = $('#map');
    if (map && typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(function () {
        measureMap();
        paintBots();
      }).observe(map);
    }
    window.addEventListener('load', function () {
      measureMap();
      paintBots();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
