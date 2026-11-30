/* 동연 AI 오피스 · 에이전트빌리지 웹 어댑터 (village-web-adapter.js)
   깃허브 페이지(정적 호스팅)에는 server.py 가 없다. 마을 화면(village.js)이 부르는 /api/* 를
   이 파일이 브라우저 안에서 대신 처리한다.

   - 주민·대화·설정은 localStorage('ai_office_village_v1') 에 저장한다.
   - 미로 사령탑 + 제미나이 비서 5명: 키를 넣으면 브라우저가 구글 제미나이 API 를 직접 부른다.
   - 모델 목록은 내 키로 ListModels 를 직접 불러와 전부 보여 주고, 비서마다 따로 고를 수 있다.
   - 피클 우편함·클로드 세션·이웃 마을 같은 로컬 전용 기능은 없다(빈 값으로 답한다).

   village.js 는 '/api/...' 를 fetch 로 부르므로, 아래에서 window.fetch 를 감싸 가로챈다.
   (네트워크로 나가는 요청은 art/·office.html 같은 정적 파일뿐) */
(function () {
  'use strict';

  var STORE_KEY = 'ai_office_village_v1';
  var OFFICE_AI_KEY = 'dongyeon-ai-office-gemini-assistants-v1';   // 기존 오피스에 넣어 둔 Gemini 키
  var GEMINI_API = 'https://generativelanguage.googleapis.com/v1beta/models/';
  var GEMINI_LIST = 'https://generativelanguage.googleapis.com/v1beta/models';
  var CHAT_MAX = 4096;
  var DEFAULT_MODEL = 'gemini-2.5-flash';

  var BASE_MODELS = [
    { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash · 안정판 (추천)' },
    { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro · 가장 똑똑' },
    { id: 'gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash-Lite · 가장 가볍게' },
    { id: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash · 무료 넉넉' },
    { id: 'gemini-2.0-flash-lite', label: 'Gemini 2.0 Flash-Lite · 무료 넉넉' },
    { id: 'gemini-1.5-flash', label: 'Gemini 1.5 Flash · 구버전' },
    { id: 'gemini-1.5-pro', label: 'Gemini 1.5 Pro · 구버전' },
    { id: 'gemini-flash-latest', label: 'Gemini Flash 최신 (자동 연결)' },
    { id: 'gemini-pro-latest', label: 'Gemini Pro 최신 (자동 연결)' }
  ];

  var DEFAULTS = [
    { key: 'miro', kind: 'commander', engine: 'miro', title: '미로', skin: 's_01', pos: { x: 300, y: 110 }, model: '', temp: 0.4,
      role: '사령탑 · 피클과 마을을 잇는 창구',
      instruction: '사장님의 지시를 받아 할 일을 정리하고 다섯 비서에게 나눠 맡길 계획을 세운다. 비서들의 보고를 모아 피클에게 넘길 짧은 보고문을 쓴다. 스스로 돈·주문·결제를 하지 않는다.' },
    { key: 'b1', kind: 'assistant', engine: 'gemini', title: '비서 1', skin: 's_08', pos: { x: 150, y: 70 }, model: 'gemini-2.5-flash-lite', temp: 0.4,
      role: '담당 미정 (사장님이 정해 줄 자리)',
      instruction: '아직 담당 파트가 정해지지 않았다. 지시받은 일을 근거와 숫자로 정리하고, 장단점을 나란히 놓은 뒤 결론을 낸다. 모르면 모른다고 말한다.' },
    { key: 'b2', kind: 'assistant', engine: 'gemini', title: '비서 2', skin: 's_04', pos: { x: 400, y: 62 }, model: 'gemini-2.5-flash', temp: 0.6,
      role: '담당 미정 (사장님이 정해 줄 자리)',
      instruction: '아직 담당 파트가 정해지지 않았다. 결론을 먼저 말하고 단계별 실행 계획과 지금 바로 할 첫 행동으로 정리한다.' },
    { key: 'b3', kind: 'assistant', engine: 'gemini', title: '비서 3', skin: 's_05', pos: { x: 118, y: 210 }, model: 'gemini-2.5-flash', temp: 0.9,
      role: '담당 미정 (사장님이 정해 줄 자리)',
      instruction: '아직 담당 파트가 정해지지 않았다. 틀을 깨는 대안을 2~3개 내고 마지막에 핵심만 짧게 정리한다.' },
    { key: 'b4', kind: 'assistant', engine: 'gemini', title: '비서 4', skin: 's_07', pos: { x: 412, y: 212 }, model: 'gemini-2.5-flash', temp: 0.5,
      role: '담당 미정 (사장님이 정해 줄 자리)',
      instruction: '아직 담당 파트가 정해지지 않았다. 확인이 필요한 사실은 확인 방법과 함께 적고, 확인하지 않은 값을 사실처럼 쓰지 않는다.' },
    { key: 'b5', kind: 'assistant', engine: 'gemini', title: '비서 5', skin: 's_10', pos: { x: 332, y: 268 }, model: 'gemini-2.5-flash', temp: 0.7,
      role: '담당 미정 (사장님이 정해 줄 자리)',
      instruction: '아직 담당 파트가 정해지지 않았다. 긴 글을 짧게 줄이고, 사장님이 바로 쓸 수 있는 문장으로 다듬는다.' }
  ];

  var S = null;                 // 저장된 상태
  var WORK = {};                // id → true (지금 답 만드는 중)
  var GEN = {};                 // id → 세대 번호 (⚡ 지금 보내기)
  var QUEUE = {};               // id → 밀린 지시
  var RECEIPT = {};             // 주문 id → {ok, detail}
  var MODELS = { key: '', at: 0, list: [], source: 'static', error: '', live: 0, busy: false };
  var SCALES = null;

  /* ---------------- 저장소 ---------------- */
  function nid(key) { return 'native_miro_' + key; }
  function blank() {
    var st = { v: 1, residents: {}, chats: {}, settings: { key: '', model: DEFAULT_MODEL, temp: 0.7 }, hiddenIds: [] };
    DEFAULTS.forEach(function (d, i) {
      st.residents[nid(d.key)] = {
        id: nid(d.key), kind: d.kind, engine: d.engine, title: d.title, role: d.role,
        instruction: d.instruction, skin: d.skin, pos: { x: d.pos.x, y: d.pos.y, free: true },
        model: d.model, temp: d.temp, parent: d.kind === 'assistant' ? nid('miro') : '',
        created: Date.now() + i, archived: false, lastAt: 0
      };
    });
    return st;
  }
  function load() {
    if (S) return S;
    try {
      var raw = localStorage.getItem(STORE_KEY);
      S = raw ? JSON.parse(raw) : null;
    } catch (e) { S = null; }
    if (!S || !S.residents || !Object.keys(S.residents).length) S = blank();
    S.chats = S.chats || {}; S.settings = S.settings || { model: DEFAULT_MODEL, temp: 0.7 }; S.hiddenIds = S.hiddenIds || [];
    // 처음 만든 뒤 지워진 사령탑·비서가 있으면 다시 세운다
    var d = blank();
    Object.keys(d.residents).forEach(function (id) {
      if (!S.residents[id]) S.residents[id] = d.residents[id];
    });
    Object.keys(S.residents).forEach(function (id) {
      var r = S.residents[id];
      r.pos = r.pos && typeof r.pos.x === 'number' ? r.pos : d.residents[id].pos;
      if (typeof r.temp !== 'number') r.temp = 0.7;
      if (!r.skin) r.skin = d.residents[id].skin;
      if (r.kind === 'commander') r.parent = '';
    });
    return S;
  }
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(S)); } catch (e) { /* private mode */ }
  }
  function residents() {
    var st = load();
    return Object.keys(st.residents).map(function (k) { return st.residents[k]; })
      .filter(function (r) { return !r.archived; })
      .sort(function (a, b) { return (a.kind === 'commander' ? 0 : 1) - (b.kind === 'commander' ? 0 : 1) || (a.created || 0) - (b.created || 0); });
  }
  function get(id) { return load().residents[id] || null; }
  function commander() { return residents().filter(function (r) { return r.kind === 'commander'; })[0] || null; }
  function chatOf(id) { var st = load(); return st.chats[id] = st.chats[id] || []; }
  function push(id, who, text) {
    var list = chatOf(id);
    list.push({ who: who, text: String(text || ''), at: new Date().toISOString() });
    if (list.length > 200) list.splice(0, list.length - 200);
    var r = get(id); if (r) r.lastAt = Date.now();
    save();
  }

  /* ---------------- Gemini 키·모델 ---------------- */
  function officeKey() {
    try {
      var raw = JSON.parse(localStorage.getItem(OFFICE_AI_KEY) || 'null');
      return String((raw && raw.gemini && raw.gemini.key) || '').trim();
    } catch (e) { return ''; }
  }
  function keyNow() {
    var st = load();
    return String(st.settings.key || officeKey() || '').trim();
  }
  function mask(k) { k = String(k || ''); return k.length <= 8 ? (k ? '••••••' : '') : k.slice(0, 4) + '••••••' + k.slice(-4); }
  function modelLabel(mid, display) {
    var known = BASE_MODELS.filter(function (m) { return m.id === mid; })[0];
    if (known) return known.label;
    var d = String(display || '').trim();
    return d ? d + ' · ' + mid : mid;
  }
  function normModel(m) { return String(m || '').trim().slice(0, 80); }

  function apiErrorText(status, data) {
    var msg = '', reason = '';
    try { msg = ((data || {}).error || {}).message || ''; } catch (e) { msg = ''; }
    try { reason = (((data || {}).error || {}).details || [{}])[0].reason || ''; } catch (e) { reason = ''; }
    if (status === 400 && /API_KEY_INVALID|API key not valid/i.test(reason + ' ' + msg)) return 'Gemini API 키가 올바르지 않아요. 「⚙ 미로 설정」에서 키를 다시 확인해 주세요.';
    if (status === 400 && /API key expired/i.test(msg)) return 'Gemini API 키가 만료됐어요. AI Studio에서 새 키를 발급해 주세요.';
    if (status === 400) return '요청을 처리하지 못했어요.' + (msg ? ' (' + msg + ')' : '');
    if (status === 401 || status === 403) return 'Gemini 키로 이 요청이 거부됐어요. 키 사용 설정과 지역 제한을 확인해 주세요.';
    if (status === 404) return '이 모델을 찾을 수 없어요. 「⚙ 미로 설정」에서 모델을 다른 것으로 골라 주세요.';
    if (status === 429) return 'Gemini 무료 한도를 넘었어요. 잠시 뒤 다시 시도하거나 다른 키를 넣어 주세요.';
    if (status >= 500) return 'Gemini 서버가 잠시 바쁜 것 같아요. 조금 뒤 다시 시도해 주세요.';
    return 'Gemini 요청이 실패했어요. (HTTP ' + status + ')' + (msg ? ' ' + msg : '');
  }

  function mergeModels(live) {
    var out = [], seen = {};
    BASE_MODELS.forEach(function (m) { seen[m.id] = 1; out.push({ id: m.id, label: m.label }); });
    (live || []).forEach(function (m) {
      if (!m || !m.id || seen[m.id]) return;
      seen[m.id] = 1; out.push({ id: m.id, label: m.label || m.id });
    });
    return out;
  }

  async function fetchModels(key) {
    key = String(key || '').trim();
    if (!key) throw new Error('Gemini API 키가 아직 없어요. 「⚙ 미로 설정」에서 키를 먼저 넣어 주세요.');
    var out = [], seen = {}, token = '';
    for (var page = 0; page < 8; page++) {
      var url = GEMINI_LIST + '?pageSize=200' + (token ? '&pageToken=' + encodeURIComponent(token) : '');
      var res = await fetch(url, { headers: { 'x-goog-api-key': key } });
      var data = await res.json().catch(function () { return null; });
      if (!res.ok) throw new Error(apiErrorText(res.status, data));
      ((data && data.models) || []).forEach(function (m) {
        if (!m) return;
        var id = String(m.name || '').replace(/^models\//, '').trim();
        if (!id || seen[id]) return;
        var methods = m.supportedGenerationMethods;
        if (Array.isArray(methods) && methods.length && methods.indexOf('generateContent') < 0) return;
        if (/(embedding|aqa|image|tts)/i.test(id)) return;
        seen[id] = 1;
        out.push({ id: id, label: modelLabel(id, m.displayName), displayName: String(m.displayName || '') });
      });
      token = String((data && data.nextPageToken) || '');
      if (!token) break;
    }
    return out;
  }

  async function listModels(key, force) {
    key = String(key || '').trim();
    if (!key) return { models: mergeModels(), source: 'static', error: '', live: 0 };
    var now = Date.now();
    var ttl = MODELS.error ? 120000 : 600000;
    if (!force && MODELS.key === key && MODELS.source && now - MODELS.at < ttl) {
      return { models: MODELS.list, source: MODELS.source, error: MODELS.error, live: MODELS.live };
    }
    try {
      var live = await fetchModels(key);
      MODELS = { key: key, at: now, list: mergeModels(live), source: 'live', error: '', live: live.length };
      return { models: MODELS.list, source: 'live', error: '', live: live.length };
    } catch (e) {
      MODELS = { key: key, at: now, list: mergeModels(), source: 'static', error: String(e.message || e), live: 0 };
      return { models: MODELS.list, source: 'static', error: MODELS.error, live: 0 };
    }
  }

  /* ---------------- 제미나이 대화 ---------------- */
  function systemPrompt(r) {
    var boss = r.parent ? get(r.parent) : null;
    var d = new Date();
    var wd = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()];
    var today = d.getFullYear() + '년 ' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일';
    var L = [
      '당신은 김동연 님의 「동연 AI 오피스」 마을에 사는 AI ' + (r.kind === 'commander' ? '사령탑' : '비서') + ' 「' + r.title + '」입니다.',
      '- 엔진: 구글 제미나이 API · 마을 id: ' + r.id,
      '- 맡은 담당 파트: ' + (r.role || '아직 미정')
    ];
    if (r.instruction) L.push('- 지침(꼭 지킬 것): ' + r.instruction);
    if (r.kind === 'commander') {
      L.push('- 당신은 다섯 비서(비서 1~5)의 상관입니다. 사장님 지시를 받으면 (1) 한 줄 결론, (2) 비서별로 나눌 일, (3) 피클에게 넘길 보고 초안 순서로 정리합니다.');
      L.push('- 웹 마을에는 피클 우편함이 없습니다. 편지를 보냈다고 말하지 말고, 사장님이 복사해 옮길 수 있는 보고문을 써 줍니다.');
    } else if (boss) {
      L.push('- 상관: 「' + boss.title + '」 사령탑. 일이 끝나거나 막히면 [요약][한 일][다음] 세 줄로 정리합니다.');
    }
    L = L.concat([
      '- 항상 한국어 존댓말로 친절하고 자연스럽게 답합니다.',
      '- 결론을 먼저 쓰고, 필요한 근거와 다음 행동을 이어서 정리합니다.',
      '- 질문이 복잡하면 충분히 자세히 씁니다. 중간에 끊지 말고 끝까지 마무리합니다.',
      '- 모르면 모른다고 말하고, 추측이면 추측이라고 밝힙니다. 없는 사실을 지어내지 않습니다.',
      '- 과한 이모지와 장식은 피하고, 목록은 꼭 필요할 때만 씁니다.',
      '- 오늘은 ' + today + ' ' + wd + '요일입니다. (Asia/Seoul)',
      '',
      '이 마을은 웹 버전입니다. 당신에게는 대화만 있고, 파일 읽기·명령 실행·인터넷 접속 도구가 없습니다.',
      '그래서 확인하지 않은 가격·일정·재고·메일 내용을 사실처럼 쓰지 말고, 확인이 필요하면 확인 방법을 적습니다.',
      '돈·주문·취소·삭제·외부 발송처럼 되돌리기 어려운 일은 사장님 확인 없이 하겠다고 약속하지 않습니다.',
      '그런 일이 필요하면 답의 첫 줄을 「확인 필요: <무엇을>」으로 시작하세요. 마을에서 손을 들고 기다립니다.'
    ]);
    return L.join('\n');
  }

  function turnsOf(id, limit) {
    var list = chatOf(id).filter(function (m) {
      if (m.who === 'boss') return true;
      if (m.who === 'agent') return !/^⚠️\s*/.test(String(m.text || ''));
      return false;
    }).slice(-(limit || 12));
    while (list.length && list[0].who !== 'boss') list.shift();
    return list.map(function (m) {
      return { role: m.who === 'boss' ? 'user' : 'model', text: String(m.text || '').slice(0, 6000) };
    });
  }

  function extractText(data) {
    var cand = ((data || {}).candidates || [{}])[0] || {};
    var parts = (cand.content || {}).parts || [];
    var out = [];
    parts.forEach(function (p) { if (p && !p.thought && typeof p.text === 'string') out.push(p.text); });
    return out.join('\n').trim();
  }

  async function callGemini(key, model, system, turns, temp) {
    if (!key) throw new Error('Gemini API 키가 아직 없어요. 「⚙ 미로 설정」에서 키를 한 번 넣어 주세요.');
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, 90000);
    var res, data = null;
    try {
      res = await fetch(GEMINI_API + encodeURIComponent(model || DEFAULT_MODEL) + ':generateContent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: turns.map(function (t) { return { role: t.role, parts: [{ text: t.text }] }; }),
          generationConfig: { maxOutputTokens: CHAT_MAX, temperature: typeof temp === 'number' ? temp : 0.7 }
        }),
        signal: ctrl.signal
      });
      data = await res.json().catch(function () { return null; });
    } catch (err) {
      clearTimeout(timer);
      throw new Error(err && err.name === 'AbortError' ? '응답이 너무 늦어 취소했어요. 다시 시도해 주세요.' : '네트워크에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.');
    }
    clearTimeout(timer);
    if (!res.ok) throw new Error(apiErrorText(res.status, data));
    var cand = ((data || {}).candidates || [{}])[0] || {};
    var text = extractText(data);
    if (!text) {
      if (cand.finishReason === 'SAFETY' || ((data || {}).promptFeedback || {}).blockReason) {
        throw new Error('이 내용은 Gemini 안전 정책에 따라 답변을 만들지 못했어요. 표현을 바꿔 보세요.');
      }
      throw new Error('Gemini가 빈 답변을 보냈어요. 모델을 바꾸거나 다시 시도해 주세요.');
    }
    if (cand.finishReason === 'MAX_TOKENS') text += '\n\n…(출력 한도에 닿아 답이 여기서 끊겼어요. “이어서”라고 말해 주시면 이어서 답할게요.)';
    return text;
  }

  async function worker(id, gen) {
    while (true) {
      var rec = get(id) || {};
      var key = keyNow();
      var model = normModel(rec.model) || load().settings.model || DEFAULT_MODEL;
      if (!normModel(rec.model)) {
        // 비서가 모델을 비워 두면 「⚙ 미로 설정」의 기본 모델을 따른다
        model = normModel(load().settings.model) || DEFAULT_MODEL;
      }
      var temp = typeof rec.temp === 'number' ? rec.temp : load().settings.temp;
      var answer;
      try {
        answer = await callGemini(key, model, systemPrompt(rec), turnsOf(id), temp);
      } catch (e) {
        var msg = String(e.message || e);
        var base = normModel(load().settings.model) || DEFAULT_MODEL;
        if (/모델을 찾을 수 없어요/.test(msg) && model !== base) {
          try {
            answer = '⚠️ 이 비서에 잡혀 있는 \u2018' + model + '\u2019 모델을 이 키로는 쓸 수 없어서, 기본 모델 \u2018' + base + '\u2019 로 답했어요. 「⚙ 미로 설정」에서 모델을 다시 골라 주세요.\n\n' +
              await callGemini(key, base, systemPrompt(rec), turnsOf(id), temp);
          } catch (e2) { answer = '⚠️ ' + String(e2.message || e2); }
        } else {
          answer = '⚠️ ' + msg;
        }
      }
      if (GEN[id] !== gen) { if (WORK[id]) delete WORK[id]; return; }   // ⚡ 지금 보내기로 새 차례가 시작됨
      push(id, 'agent', answer);
      var q = QUEUE[id] || [];
      if (q.length) { q.shift(); gen = ++GEN[id]; WORK[id] = true; continue; }
      delete WORK[id];
      return;
    }
  }

  function enqueue(id, text, now) {
    if (WORK[id] && !now) { (QUEUE[id] = QUEUE[id] || []).push(text); return 'queued'; }
    if (WORK[id] && now) { QUEUE[id] = []; }
    GEN[id] = (GEN[id] || 0) + 1;
    WORK[id] = true;
    worker(id, GEN[id]);
    return 'started';
  }

  /* ---------------- 마을에 보내는 주민 목록 ---------------- */
  function agentsView() {
    var st = load();
    return residents().map(function (r) {
      var chat = chatOf(r.id);
      var last = null;
      for (var i = chat.length - 1; i >= 0; i--) { if (chat[i].who === 'agent') { last = chat[i]; break; } }
      var first = last ? String(last.text || '').split('\n')[0].trim() : '';
      var working = !!WORK[r.id];
      var need = '';
      if (!working && /^확인 필요:/.test(first)) need = first.replace(/^확인 필요:\s*/, '').trim();
      return {
        id: r.id, native: true, miro: true, kind: r.kind, engine: r.engine,
        inside: true, visiting: false, guest: false,
        pos: r.pos, parent: r.parent || null, parentSet: false, noTeam: true,
        title: r.title, cwd: '', model: r.model || '', effort: '',
        role: r.role || '', instruction: r.instruction || '', skin: r.skin || '',
        summary: first.slice(0, 120), statusCategory: '',
        needsAction: need,
        lastActivityAt: r.lastAt || r.created,
        turns: chat.filter(function (m) { return m.who === 'agent'; }).length,
        working: working, queued: (QUEUE[r.id] || []).length, tokens: null,
        speech: last ? String(last.text || '').slice(0, 400) : '',
        speechAt: last ? last.at : '',
        doing: working ? '제미나이에게 묻는 중…' : '',
        recent: chat.map(function (m) { return { who: m.who, text: m.text, at: m.at }; })
      };
    });
  }

  function miroView() {
    var st = load();
    var key = keyNow();
    return {
      ok: true, owner: '사장님',
      models: MODELS.list.length ? MODELS.list : mergeModels(),
      modelsSource: MODELS.source, modelsError: MODELS.error || '',
      defaultModel: DEFAULT_MODEL,
      settings: { model: normModel(st.settings.model) || DEFAULT_MODEL, temp: typeof st.settings.temp === 'number' ? st.settings.temp : 0.7, keySet: !!key, keyMask: mask(key) },
      residents: residents().map(function (r) {
        return { id: r.id, kind: r.kind, engine: r.engine, title: r.title, role: r.role, instruction: r.instruction, skin: r.skin, model: r.model, temp: r.temp, parent: r.parent };
      }),
      mailbox: { enabled: false, repo: '', unread: 0, error: '' },
      letters: []
    };
  }

  /* ---------------- 화면이 부르는 /api/* 처리 ---------------- */
  function json(obj, status) {
    return new Response(JSON.stringify(obj === undefined ? {} : obj), {
      status: status || 200, headers: { 'Content-Type': 'application/json; charset=utf-8' }
    });
  }
  function qs(path) {
    var i = path.indexOf('?');
    var o = {};
    if (i < 0) return o;
    path.slice(i + 1).split('&').forEach(function (kv) {
      if (!kv) return;
      var p = kv.split('=');
      o[decodeURIComponent(p[0])] = decodeURIComponent((p[1] || '').replace(/\+/g, ' '));
    });
    return o;
  }
  function body(init) {
    try { return JSON.parse((init && init.body) || '{}') || {}; } catch (e) { return {}; }
  }

  async function handle(path, init) {
    var isPost = String((init && init.method) || 'GET').toUpperCase() === 'POST';
    var p = path.split('?')[0].replace(/^\/+/, '');       // 'api/...'
    var q = qs(path);
    var locked = window.__officeUnlocked !== true;

    if (p === 'api/agents') {
      if (locked) return json({ agents: [], film: false, now: Date.now() / 1000, mail: { alive: false }, miro: { ok: true, keySet: false, mailbox: { enabled: false, unread: 0 }, residents: 0 }, usage: { tokens: null, plan: null, settings: {} } });
      return json({
        agents: agentsView(), film: false, now: Date.now() / 1000,
        mail: { alive: true, relayId: null },
        miro: { ok: true, keySet: !!keyNow(), model: normModel(load().settings.model) || DEFAULT_MODEL, mailbox: { enabled: false, repo: '', unread: 0 }, residents: residents().length },
        usage: { tokens: null, plan: null, settings: {} }
      });
    }
    if (p === 'api/art') {
      if (!SCALES) {
        fetch('art/scales.json').then(function (r) { return r.ok ? r.json() : {}; })
          .then(function (j) { SCALES = j || {}; }).catch(function () { SCALES = {}; });
        SCALES = SCALES || {};
      }
      return json({ cast: {}, characters: [], jobs: {}, scales: SCALES, bgVersion: 0, artist: '', ownerName: '사장님', backgrounds: [] });
    }
    if (p === 'api/history') {
      var id = q.id || '';
      var all = chatOf(id).map(function (m) { return { who: m.who, text: m.text, at: m.at }; });
      return json({ recent: all, more: false });
    }
    if (p === 'api/miro') {
      if (MODELS.list.length === 0) listModels(keyNow(), false);   // 처음엔 목록을 뒤에서 불러 둔다
      return json(miroView());
    }
    if (p === 'api/miro/models') {
      var keyIn = String(body(init).key || keyNow()).trim();
      if (!keyIn) {
        return json({ ok: true, models: mergeModels(), source: 'static', live: 0, keySet: false, defaultModel: DEFAULT_MODEL,
          error: 'Gemini API 키가 아직 없어요. 위 칸에 키를 넣고 다시 눌러 주세요.' });
      }
      var got = await listModels(keyIn, true);
      return json({ ok: got.source === 'live' || !!got.models.length, models: got.models, source: got.source, error: got.error || '', live: got.live || 0, keySet: !!keyNow(), defaultModel: DEFAULT_MODEL });
    }
    if (p === 'api/miro/test') {
      var b0 = body(init);
      var k0 = String(b0.key || keyNow()).trim();
      var model0 = normModel(b0.model) || normModel(load().settings.model) || DEFAULT_MODEL;
      if (!k0) return json({ ok: false, error: '키를 먼저 넣어 주세요.' });
      var got0 = await listModels(k0, true);
      var out0 = { ok: got0.source === 'live', model: model0, models: got0.models, source: got0.source, live: got0.live || 0 };
      if (got0.source !== 'live') { out0.error = got0.error || '모델 목록을 불러오지 못했어요.'; return json(out0); }
      var ids = got0.models.map(function (m) { return m.id; });
      if (model0 && ids.length && ids.indexOf(model0) < 0) out0.warning = '키는 살아 있어요. 다만 \u2018' + model0 + '\u2019 은(는) 이 키의 모델 목록에 없어요. 목록에서 다시 골라 주세요.';
      return json(out0);
    }
    if (p === 'api/miro/settings' && isPost) {
      var b1 = body(init), st = load();
      var oldKey = String(st.settings.key || '');
      if (typeof b1.key === 'string' && b1.key.trim()) { st.settings.key = b1.key.trim(); }
      if (b1.model) st.settings.model = normModel(b1.model) || DEFAULT_MODEL;
      if (typeof b1.temp === 'number') st.settings.temp = Math.max(0, Math.min(1.5, b1.temp));
      if (String(st.settings.key || '') !== oldKey) MODELS = { key: '', at: 0, list: [], source: 'static', error: '', live: 0 };
      var applied = 0;
      if (b1.applyAll && st.settings.model) {
        residents().forEach(function (r) { if (r.kind === 'assistant') { r.model = st.settings.model; applied++; } });
      }
      save();
      var out1 = { ok: true, model: st.settings.model, temp: st.settings.temp, keySet: !!keyNow(), keyMask: mask(keyNow()), applied: applied, warning: '' };
      var liveIds = MODELS.source === 'live' ? MODELS.list.map(function (m) { return m.id; }) : [];
      if (liveIds.length && st.settings.model && liveIds.indexOf(st.settings.model) < 0) {
        out1.warning = '\u2018' + st.settings.model + '\u2019 은(는) 이 키의 모델 목록에 없어요. 답이 안 되면 「🔄 목록」에서 있는 모델을 골라 주세요.';
      }
      return json(out1);
    }
    if (p === 'api/miro/resident' && isPost) {
      var b2 = body(init), r2 = get(String(b2.id || ''));
      if (!r2) return json({ error: '그런 주민이 없습니다' }, 400);
      if ('title' in b2) {
        var t = String(b2.title || '').replace(/\s+/g, ' ').trim().slice(0, 40);
        if (!t) return json({ error: '이름이 비었습니다' }, 400);
        r2.title = t;
      }
      if ('role' in b2) r2.role = String(b2.role || '').replace(/\s+/g, ' ').trim().slice(0, 80);
      if ('instruction' in b2) r2.instruction = String(b2.instruction || '').trim().slice(0, 4000);
      if ('model' in b2) r2.model = normModel(b2.model);
      if ('temp' in b2 && typeof b2.temp === 'number') r2.temp = Math.max(0, Math.min(1.5, b2.temp));
      save();
      return json({ ok: true, resident: { id: r2.id, title: r2.title, role: r2.role, instruction: r2.instruction, model: r2.model, temp: r2.temp } });
    }
    if (p === 'api/miro/report') {
      return json({ error: '웹 버전에서는 피클 우편함으로 바로 보낼 수 없어요. 「📋 대화 복사」로 옮겨 텔레그램 미로에게 붙여 주세요.' });
    }
    if (p === 'api/order' && isPost) {
      var b3 = body(init), to = String(b3.to || '');
      var rec = get(to);
      if (!rec) return json({ error: '그런 주민이 없습니다' }, 400);
      var text = String(b3.text || '').trim().slice(0, 12000);
      if (!text) return json({ error: '할 일이 비었습니다' }, 400);
      var oid = 'o' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      if (b3.kind === 'rename') {
        var nt = String(b3.title || '').replace(/\s+/g, ' ').trim().slice(0, 40);
        if (!nt) return json({ error: '이름이 비었습니다' }, 400);
        rec.title = nt; save();
        RECEIPT[oid] = { ok: true, detail: '이름을 바꿨습니다' };
        return json({ id: oid, alias: false, mail: { alive: true } });
      }
      if (b3.kind) { RECEIPT[oid] = { ok: true, detail: '전달됨' }; return json({ id: oid, mail: { alive: true } }); }
      push(to, 'boss', text);
      var detail = enqueue(to, text, b3.now === true);
      RECEIPT[oid] = { ok: true, detail: detail };
      return json({ id: oid, mail: { alive: true } });
    }
    if (p.indexOf('api/receipt/') === 0) {
      var rid = p.slice('api/receipt/'.length);
      return json(RECEIPT[rid] || { ok: true, detail: '전달됨' });
    }
    if (p === 'api/pos' && isPost) {
      var b4 = body(init), r4 = get(String(b4.id || ''));
      if (r4) {
        if (b4.free === false) r4.pos = null;
        else r4.pos = { x: Number(b4.x) || 0, y: Number(b4.y) || 0, free: b4.free !== false };
        save();
      }
      return json({ ok: true });
    }
    if (p === 'api/settings' && isPost) {
      var b5 = body(init);
      if (Array.isArray(b5.hiddenIds)) { load().hiddenIds = b5.hiddenIds; save(); }
      return json({ ok: true });
    }
    if (p === 'api/tree' && isPost) {
      var b6 = body(init), child = get(String(b6.child || ''));
      if (child) { child.parent = String(b6.parent || ''); save(); }
      return json({ ok: true });
    }
    if (p === 'api/member' || p === 'api/dismiss' || p === 'api/neighbor/act' || p === 'api/neighbor/share') return json({ ok: true });
    if (p === 'api/upload') return json({ error: '웹 버전에서는 파일을 붙일 수 없어요. 대화로 설명해 주세요.' }, 400);
    if (p === 'api/mailbox' || p.indexOf('api/mailbox/') === 0) return json({ enabled: false, letters: [], unread: 0 });
    if (p === 'api/neighbor') return json({ enabled: false, unread: 0, share: [], peers: [], items: [], letters: [] });
    if (p === 'api/talks') return json({ talks: [], now: Date.now() });
    if (p.indexOf('api/ilchon') === 0) return json({ error: '웹 버전에는 마을 홈피가 없어요', enabled: false, posts: [], mine: true });
    if (p === 'api/cs') return json({ enabled: false, items: [], unanswered: 0 });
    if (p === 'api/phone') return json({ error: '웹 버전은 주소만 알면 어디서나 열립니다.' });
    if (p === 'api/film' || p === 'api/brief' || p === 'api/roster') return json({ ok: true });
    if (p.indexOf('api/art/') === 0) return json({ ok: true });
    return json({ ok: true });
  }

  var rawFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    var path = url.replace(/^https?:\/\/[^/]+/i, '');
    if (/^\/?api\//.test(path)) {
      try { return Promise.resolve(handle(path, init || {})); }
      catch (e) { return Promise.resolve(json({ error: String((e && e.message) || e) }, 500)); }
    }
    return rawFetch(input, init);
  };

  // 화면에서 바로 쓸 수 있게 (디버깅·복구용)
  window.__villageWeb = {
    state: function () { return load(); },
    reset: function () { S = blank(); save(); MODELS = { key: '', at: 0, list: [], source: 'static', error: '', live: 0 }; return S; },
    addAssistant: function (title) {
      var st = load(), id = 'native_miro_u' + Math.random().toString(36).slice(2, 8);
      var c = commander();
      st.residents[id] = { id: id, kind: 'assistant', engine: 'gemini', title: title || '새 비서', role: '담당 미정', instruction: '결론부터 정리합니다.', skin: 's_02', pos: { x: 260, y: 180, free: true }, model: '', temp: 0.7, parent: c ? c.id : '', created: Date.now(), archived: false, lastAt: 0 };
      save(); return id;
    }
  };
})();
