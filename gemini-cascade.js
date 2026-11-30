/* 동연 AI 오피스 · 제미나이 상위 모델 자동 폴백 (gemini-cascade.js)

   한 모델에 묶여 답이 멈추지 않도록, 상위 무료 모델부터 아래로 차례로 시도한다.
   (텔레그램 '후추' 봇의 Cloudflare Worker 폴백과 같은 방식)

   - 순서: gemini-4-hydrogen → 4-neon → 4-carbon → 4-argon → 3.8-flash → 3.7-flash
           → 3.6-flash → 3.5-flash → 3.5-flash-lite → 3-flash-preview → 3.1-flash-lite-preview
           → (그래도 안 되면) 3.1-pro-preview · 2.5-flash · 2.5-pro · 2.5-flash-lite · flash-latest · 2.0-flash · 2.0-flash-lite
   - 비서에 고른 모델이 있으면 그 모델을 먼저, 그다음 위 순서로 내려간다. model 이 'auto'면 바로 위 순서.
   - 한 모델이 12초 동안 아무 것도 보내지 않으면(timeout) 다음 모델로 넘어간다.
     답이 계속 흘러 들어오는 중에는 끊지 않으므로 긴 답변도 중간에 잘리지 않는다.
   - HTTP 404/408/429/5xx, 빈 답변, 안전정책 외 실패는 다음 모델로 계속.
     키가 틀린 경우(400 API_KEY_INVALID · 401 · 403)와 안전정책 차단은 바로 멈춘다.

   쓰는 법:
     window.GeminiCascade.call({
       key: 'AIza…', model: 'auto' | 'gemini-4-hydrogen',
       system: '시스템 지시문',
       contents: [{ role: 'user' | 'model', text: '…' }],   // 또는 { role, parts:[{text}] }
       temperature: 0.7, maxTokens: 4096,
       liveIds: ['gemini-4-hydrogen', …]   // (선택) 내 키로 확인한 모델 목록
     })  →  { text, model, tried: [{model, ok, kind, status, ms}], ms }

   돌려주는 model 은 실제로 답한 모델이다. 전부 실패하면 Error(.tried 에 기록) 를 던진다. */
(function (root) {
  'use strict';

  var API = 'https://generativelanguage.googleapis.com/v1beta/models/';
  var AUTO = 'auto';

  /* 상위 무료 모델 → 가벼운 모델 (이 순서를 지킨다) */
  var PRIORITY = [
    'gemini-4-hydrogen',
    'gemini-4-neon',
    'gemini-4-carbon',
    'gemini-4-argon',
    'gemini-3.8-flash',
    'gemini-3.7-flash',
    'gemini-3.6-flash',
    'gemini-3.5-flash',
    'gemini-3.5-flash-lite',
    'gemini-3-flash-preview',
    'gemini-3.1-flash-lite-preview'
  ];

  /* 위 목록이 다 막혔을 때의 여유 후보 */
  var SPARE = [
    'gemini-3.1-pro-preview',
    'gemini-2.5-flash',
    'gemini-2.5-pro',
    'gemini-2.5-flash-lite',
    'gemini-flash-latest',
    'gemini-2.0-flash',
    'gemini-2.0-flash-lite'
  ];

  var STALL_MS = 12000;         // 한 모델이 이만큼 조용하면 다음 모델로
  var MODEL_TOTAL_MS = 100000;  // 모델 하나가 답을 끝낼 때까지 기다릴 최대치
  var CASCADE_MS = 90000;       // 폴백 전체를 이 시간 안에 끝낸다
  var MAX_MODELS = 16;

  var SKIP_ID = /(image|imagen|tts|transcribe|lyria|embedding|aqa|nano-banana|computer-use|robotics|antigravity|deep-research|omni|veo)/i;

  function trimModel(m) {
    return String(m == null ? '' : m).replace(/^models\//, '').trim().slice(0, 80);
  }

  /* 목록에 없는 이름 하나를 정리 */
  function usableId(id) {
    var m = trimModel(id);
    if (!m || m === AUTO) return '';
    if (m.charAt(0) !== 'g') return '';
    if (SKIP_ID.test(m)) return '';
    return m;
  }

  /* 버전이 높을수록, 같은 버전이면 pro > flash > lite 순으로 앞에 */
  function rankOf(id) {
    var m = String(id || '');
    var ver = m.match(/(\d+)(?:\.(\d+))?/);
    var maj = ver ? Number(ver[1]) : 0;
    var min = ver && ver[2] ? Number(ver[2]) : 0;
    var tier = /lite/.test(m) ? 3 : (/(pro|max|preview)/.test(m) ? 1 : 2);
    return maj * 10000 + min * 100 + (10 - tier);
  }

  /* 시도할 모델 순서 만들기 */
  function buildChain(preferred, liveIds) {
    var out = [], seen = {};
    function add(id) {
      var m = usableId(id);
      if (!m) return;
      var k = m.toLowerCase();
      if (seen[k]) return;
      seen[k] = 1;
      out.push(m);
    }

    var first = trimModel(preferred);
    if (first && first !== AUTO) add(first);

    for (var i = 0; i < PRIORITY.length; i++) add(PRIORITY[i]);

    var extra = (liveIds || []).map(usableId).filter(Boolean);
    extra.sort(function (a, b) { return rankOf(b) - rankOf(a); });
    for (var j = 0; j < extra.length; j++) add(extra[j]);

    for (var k2 = 0; k2 < SPARE.length; k2++) add(SPARE[k2]);

    return out.slice(0, MAX_MODELS);
  }

  function nowMs() { return Date.now(); }

  function gemErr(kind, status, message, extra) {
    var e = new Error(message);
    e.isGeminiFallback = true;
    e.kind = kind;
    e.status = status || 0;
    if (extra) {
      if (extra.label) e.label = extra.label;
      if (extra.stop) e.stop = true;
    }
    return e;
  }

  /* 요청 본문 */
  function payloadOf(opts) {
    var turns = opts.contents || [];
    var contents = [];
    for (var i = 0; i < turns.length; i++) {
      var c = turns[i] || {};
      var parts;
      if (c.parts && c.parts.length) parts = c.parts;
      else parts = [{ text: String(c.text == null ? '' : c.text) }];
      var role = c.role === 'assistant' ? 'model' : (c.role || 'user');
      contents.push({ role: role, parts: parts });
    }
    var body = { contents: contents };
    var sys = String(opts.system == null ? '' : opts.system);
    if (sys) body.systemInstruction = { parts: [{ text: sys }] };
    body.generationConfig = {
      maxOutputTokens: Math.max(256, Math.min(8192, Number(opts.maxTokens) || 4096)),
      temperature: typeof opts.temperature === 'number' ? opts.temperature : 0.7
    };
    return body;
  }

  /* 응답 조각 하나를 acc 에 모은다 */
  function absorb(data, acc) {
    if (!data) return;
    if (data.error) {
      acc.error = data.error;
      return;
    }
    var pf = data.promptFeedback;
    if (pf && pf.blockReason) acc.block = String(pf.blockReason);
    var cands = data.candidates || [];
    var cand = cands[0];
    if (!cand) return;
    if (cand.finishReason) acc.finish = String(cand.finishReason);
    var parts = (cand.content && cand.content.parts) || [];
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      if (p && !p.thought && typeof p.text === 'string') acc.text += p.text;
    }
  }

  function handleLine(line, acc) {
    var s = String(line || '').replace(/\r$/, '');
    if (!s || s.charAt(0) === ':') return;
    if (s.indexOf('data:') === 0) s = s.slice(5);
    else return;
    s = s.trim();
    if (!s || s === '[DONE]') return;
    var data = null;
    try { data = JSON.parse(s); } catch (e) { return; }
    if (Array.isArray(data)) {
      for (var i = 0; i < data.length; i++) absorb(data[i], acc);
      return;
    }
    absorb(data, acc);
  }

  /* 쌓인 버퍼에서 완성된 줄만 처리하고 남은 조각을 돌려준다 */
  function feed(buf, acc) {
    var idx;
    while ((idx = buf.indexOf('\n')) >= 0) {
      handleLine(buf.slice(0, idx), acc);
      buf = buf.slice(idx + 1);
    }
    return buf;
  }

  function failFromHttp(status, data, raw) {
    var msg = '';
    var reason = '';
    try { msg = String(((data || {}).error || {}).message || ''); } catch (e) { msg = ''; }
    try { reason = String(((((data || {}).error || {}).details) || [{}])[0].reason || ''); } catch (e) { reason = ''; }
    if (!msg) msg = String(raw || '').slice(0, 200);
    var all = reason + ' ' + msg;

    if (/API_KEY_INVALID|API key not valid|API key expired|API key is invalid|invalid api key/i.test(all)) {
      return gemErr('key', status, 'Gemini API 키가 올바르지 않아요. 설정에서 키를 다시 확인해 주세요.', { stop: true, label: '키 오류' });
    }
    if (status === 401 || status === 403) {
      return gemErr('key', status, 'Gemini 키로 이 요청이 거부됐어요. 키 사용 설정과 지역 제한을 확인해 주세요.', { stop: true, label: '키 거부' });
    }
    if (status === 429) return gemErr('quota', status, 'Gemini 무료 한도를 넘었어요. 잠시 뒤 다시 시도해 주세요.', { label: '한도 초과(429)' });
    if (status === 404) return gemErr('missing', status, '이 키로는 쓸 수 없는 모델이에요.', { label: '모델 없음(404)' });
    if (status === 408) return gemErr('timeout', status, 'Gemini 응답이 너무 늦었어요.', { label: '응답 지연(408)' });
    if (status >= 500) return gemErr('busy', status, 'Gemini 서버가 잠시 바쁜 것 같아요. 조금 뒤 다시 시도해 주세요.', { label: '서버 혼잡(HTTP ' + status + ')' });
    if (status === 400) return gemErr('bad', status, 'Gemini가 이 요청을 받아 주지 않았어요.' + (msg ? ' (' + msg + ')' : ''), { label: '요청 거절(400)' });
    return gemErr('http', status, 'Gemini 요청이 실패했어요. (HTTP ' + status + ')' + (msg ? ' ' + msg : ''), { label: 'HTTP ' + status });
  }

  /* 모델 하나에 요청 (SSE 스트리밍 · 멈추면 12초에 끊고 다음 모델로) */
  async function once(key, model, body, opts) {
    opts = opts || {};
    var stallMs = Number(opts.stallMs) > 0 ? Number(opts.stallMs) : STALL_MS;
    var totalMs = Number(opts.modelTotalMs) > 0 ? Number(opts.modelTotalMs) : MODEL_TOTAL_MS;
    var doFetch = root.fetch || (typeof fetch !== 'undefined' ? fetch : null);
    if (!doFetch) throw gemErr('network', 0, '브라우저가 네트워크 요청을 지원하지 않아요.');

    var ctrl = new AbortController();
    var why = '';
    var stallTimer = null;
    var totalTimer = setTimeout(function () { why = why || 'total'; try { ctrl.abort(); } catch (e) {} }, totalMs);
    var acc = { text: '', finish: '', block: '', error: null };

    function arm() {
      if (stallTimer) clearTimeout(stallTimer);
      stallTimer = setTimeout(function () { why = why || 'stall'; try { ctrl.abort(); } catch (e) {} }, stallMs);
    }
    function stopTimers() {
      if (stallTimer) clearTimeout(stallTimer);
      clearTimeout(totalTimer);
    }

    arm();
    try {
      var url = API + encodeURIComponent(model) + ':streamGenerateContent?alt=sse';
      var res;
      try {
        res = await doFetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
          body: JSON.stringify(body),
          signal: ctrl.signal
        });
      } catch (err) {
        if (why === 'stall') throw gemErr('stall', 0, 'Gemini가 ' + Math.round(stallMs / 1000) + '초 동안 아무 답도 보내지 않았어요.', { label: '무응답(' + Math.round(stallMs / 1000) + '초)' });
        if (why === 'total') throw gemErr('timeout', 0, 'Gemini 응답이 너무 늦어 그만 기다렸어요.', { label: '응답 지연' });
        throw gemErr('network', 0, '네트워크에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.', { label: '네트워크 오류' });
      }

      if (!res.ok) {
        var raw = '';
        try { raw = await res.text(); } catch (e) { raw = ''; }
        var parsed = null;
        try { parsed = JSON.parse(raw); } catch (e) { parsed = null; }
        throw failFromHttp(res.status, parsed, raw);
      }

      arm();
      var Decoder = root.TextDecoder || (typeof TextDecoder !== 'undefined' ? TextDecoder : null);
      var canStream = res.body && typeof res.body.getReader === 'function' && Decoder;

      if (canStream) {
        var reader = res.body.getReader();
        var dec = new Decoder('utf-8');
        var buf = '';
        for (;;) {
          var chunk;
          try {
            chunk = await reader.read();
          } catch (err) {
            if (why === 'stall') throw gemErr('stall', 0, 'Gemini 답변이 ' + Math.round(stallMs / 1000) + '초 넘게 끊겼어요.', { label: '답변 끊김(' + Math.round(stallMs / 1000) + '초)' });
            if (why === 'total') throw gemErr('timeout', 0, 'Gemini 답변이 너무 길어 그만 기다렸어요.', { label: '응답 지연' });
            throw gemErr('network', 0, 'Gemini 답변을 받는 중에 연결이 끊겼어요.', { label: '연결 끊김' });
          }
          if (chunk.done) break;
          arm();
          buf += dec.decode(chunk.value, { stream: true });
          buf = feed(buf, acc);
          if (acc.error) { try { reader.cancel(); } catch (e) {} break; }
        }
        if (!acc.error) {
          buf += dec.decode();
          feed(buf + '\n', acc);
        }
      } else {
        var whole = await res.text();
        var t = String(whole || '').trim();
        if (t.charAt(0) === '[') {
          var arr = null;
          try { arr = JSON.parse(t); } catch (e) { arr = null; }
          if (Array.isArray(arr)) for (var i = 0; i < arr.length; i++) absorb(arr[i], acc);
          else absorb(null, acc);
        } else {
          feed(t + '\n', acc);
        }
      }
    } finally {
      stopTimers();
    }

    if (acc.error) {
      var code = Number(acc.error.code || 0);
      var e2 = failFromHttp(code, { error: acc.error }, '');
      // 스트리밍 도중 온 오류는 '한도 초과'처럼 이어서 다음 모델로 넘어갈 수 있게 둔다
      throw e2;
    }

    var text = String(acc.text || '').trim();
    if (!text) {
      if (acc.finish === 'SAFETY' || acc.block) {
        throw gemErr('blocked', 0, '이 내용은 Gemini 안전 정책에 따라 답변을 만들지 못했어요. 표현을 바꿔 보세요.', { stop: true, label: '안전 정책 차단' });
      }
      throw gemErr('empty', 0, 'Gemini가 빈 답변을 보냈어요.', { label: '빈 답변' });
    }
    if (acc.finish === 'MAX_TOKENS') {
      text += '\n\n…(출력 한도에 닿아 답이 여기서 끊겼어요. “이어서”라고 말해 주시면 이어서 답할게요.)';
    }
    return { text: text, finish: acc.finish };
  }

  function adviceOf(tried) {
    var c = {};
    for (var i = 0; i < tried.length; i++) c[tried[i].kind] = (c[tried[i].kind] || 0) + 1;
    if (c.key) return '키를 확인해 주세요.';
    if (c.quota) return '무료 한도(429)에 걸린 모델이 많아요. 1~2분 뒤 다시 시도하거나 다른 키를 넣어 주세요.';
    if (c.busy) return 'Gemini 쪽이 잠시 붐비는 것 같아요. 조금 뒤 다시 시도해 주세요.';
    if (c.stall || c.timeout) return '모델들이 제때 답하지 못했어요. 조금 뒤 다시 시도해 주세요.';
    return '조금 뒤 다시 시도해 주세요.';
  }

  function summarize(tried) {
    var out = [];
    for (var i = 0; i < tried.length; i++) {
      var t = tried[i];
      out.push(t.model + ' ' + (t.ok ? 'OK' : (t.label || t.kind || '실패')));
      if (out.length >= 16) break;
    }
    return out.join(' · ');
  }

  function log(tag, msg) {
    try {
      if (root.console && root.console.info) root.console.info('[gemini-fallback' + (tag ? ' ' + tag : '') + '] ' + msg);
    } catch (e) {}
  }

  async function call(opts) {
    opts = opts || {};
    var key = String(opts.key || '').trim();
    if (!key) {
      throw gemErr('nokey', 0, opts.noKeyMessage || 'Gemini API 키가 아직 없어요. 설정에서 키를 한 번 넣어 주세요.', { stop: true, label: '키 없음' });
    }
    var chain = buildChain(opts.model, opts.liveIds);
    if (!chain.length) throw gemErr('nomodel', 0, '시도할 모델이 없어요. 설정에서 모델을 골라 주세요.', { stop: true });

    var body = payloadOf(opts);
    var started = nowMs();
    var tried = [];
    var tag = opts.tag || '';

    for (var i = 0; i < chain.length; i++) {
      var model = chain[i];
      var spent = nowMs() - started;
      if (i > 0 && spent > (Number(opts.cascadeMs) > 0 ? Number(opts.cascadeMs) : CASCADE_MS)) {
        log(tag, '폴백 시간(' + Math.round(spent / 1000) + '초)을 넘겨 여기서 멈춥니다');
        break;
      }
      var t0 = nowMs();
      try {
        var r = await once(key, model, body, opts);
        var ms = nowMs() - t0;
        tried.push({ model: model, ok: true, kind: 'ok', status: 200, ms: ms });
        if (i > 0) log(tag, model + ' 로 답했습니다 (' + i + '번 실패 뒤 · ' + ms + 'ms) · 앞선 실패: ' + summarize(tried.slice(0, i)));
        else log(tag, model + ' 로 답했습니다 (' + ms + 'ms)');
        return { text: r.text, model: model, tried: tried, ms: nowMs() - started, finish: r.finish };
      } catch (e) {
        var ms2 = nowMs() - t0;
        var entry = {
          model: model,
          ok: false,
          kind: e.kind || 'error',
          status: e.status || 0,
          label: e.label || e.kind || '실패',
          message: String(e.message || e),
          ms: ms2
        };
        tried.push(entry);
        log(tag, model + ' 실패: ' + entry.label + ' (' + ms2 + 'ms)' + (entry.message ? ' — ' + entry.message : ''));
        if (e.stop) {
          var se = new Error(entry.message);
          se.tried = tried;
          se.kind = entry.kind;
          se.stop = true;
          throw se;
        }
      }
    }

    var last = tried.length ? tried[tried.length - 1] : null;
    var n = tried.length;
    var msg = n
      ? '상위 모델 ' + n + '개를 차례로 시도했지만 답을 받지 못했어요. ' + adviceOf(tried) + (last && last.kind === 'key' ? '' : '')
      : '쓸 수 있는 모델이 없어 답하지 못했어요.';
    var all = new Error(msg);
    all.tried = tried;
    all.kind = 'allfail';
    throw all;
  }

  root.GeminiCascade = {
    AUTO: AUTO,
    PRIORITY: PRIORITY,
    SPARE: SPARE,
    STALL_MS: STALL_MS,
    buildChain: buildChain,
    once: once,
    call: call,
    rankOf: rankOf,
    summarize: summarize
  };
})(typeof window !== 'undefined' ? window : this);
