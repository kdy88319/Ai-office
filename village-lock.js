/* 동연 AI 오피스 · 웹 마을 잠금 + 위쪽 단추 + 주식·거상 오버레이
   - 잠금은 기존 Ai-office 와 같은 방식(PBKDF2-SHA256 15만 회 + meta ai-office-lock)을 그대로 쓴다.
   - 열면 sessionStorage('ai_office_unlock_session') 에 비밀번호를 넣어 두므로,
     오버레이로 띄우는 기존 오피스(office.html)가 비밀번호를 다시 묻지 않는다(같은 탭·같은 출처).
   이 파일은 village.js 보다 먼저 읽혀 window.__officeUnlocked 를 세운다. */
(function () {
  'use strict';

  var LOCK_KEY_SESSION = 'ai_office_unlock_session';
  var LOCK_KEY_REMEMBER = 'ai_office_unlock_remember';
  var LOCK = { cfg: null, busy: false };

  window.__officeUnlocked = false;

  function $(id) { return document.getElementById(id); }
  function hasWebCrypto() {
    return !!(window.crypto && window.crypto.subtle && window.TextEncoder && window.TextDecoder);
  }
  function strBytes(s) { return new TextEncoder().encode(String(s)); }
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
    var el = $('lockErr'); if (!el) return;
    if (!msg) { el.hidden = true; el.textContent = ''; return; }
    el.hidden = false; el.textContent = msg;
  }
  function setBusy(on) {
    var btn = $('lockBtn'); if (btn) { btn.disabled = on; btn.textContent = on ? '확인 중…' : '마을 열기'; }
  }
  function rememberPass(pass) {
    try { sessionStorage.setItem(LOCK_KEY_SESSION, pass); } catch (e) { /* ignore */ }
    var rem = $('lockRemember');
    if (rem && rem.checked) { try { localStorage.setItem(LOCK_KEY_REMEMBER, pass); } catch (e) { /* ignore */ } }
  }
  function clearPass() {
    try { sessionStorage.removeItem(LOCK_KEY_SESSION); } catch (e) { /* ignore */ }
    try { localStorage.removeItem(LOCK_KEY_REMEMBER); } catch (e) { /* ignore */ }
  }

  function unlock(pass) {
    window.__officeUnlocked = true;
    if (pass) rememberPass(pass);
    var lock = $('lock'); if (lock) lock.hidden = true;
    document.body.classList.remove('is-locked');
    var inp = $('lockPass'); if (inp) inp.value = '';
    lockError('');
    // 마을 주민을 이제서야 불러온다 (잠금 전에는 빈 마을)
    try { if (typeof window.poll === 'function') window.poll(true); } catch (e) { /* ignore */ }
  }

  async function submit(ev) {
    if (ev) ev.preventDefault();
    if (LOCK.busy) return;
    var inp = $('lockPass');
    var pass = String((inp && inp.value) || '').trim();
    if (!pass) { lockError('비밀번호를 입력해 주세요.'); if (inp) inp.focus(); return; }
    if (!LOCK.cfg || LOCK.cfg.broken) { lockError('잠금 설정(meta ai-office-lock)을 읽지 못했어요.'); return; }
    if (!hasWebCrypto()) { lockError('이 브라우저에서는 암호 확인을 쓸 수 없어요. 최신 Chrome·Edge·Safari로 열어 주세요.'); return; }
    LOCK.busy = true; setBusy(true); lockError('');
    var ok = await verifyPass(pass);
    LOCK.busy = false; setBusy(false);
    if (!ok) {
      lockError('비밀번호가 맞지 않아요. 다시 입력해 주세요.');
      if (inp) { inp.select(); inp.focus(); }
      return;
    }
    unlock(pass);
  }

  function start() {
    LOCK.cfg = lockReadConfig();
    var form = $('lockForm'); if (form) form.addEventListener('submit', submit);
    var lock = $('lock');
    if (!LOCK.cfg) { // 잠금 설정이 없으면 그냥 연다
      if (lock) lock.hidden = true;
      document.body.classList.remove('is-locked');
      window.__officeUnlocked = true;
      return;
    }
    if (LOCK.cfg.broken) { lockError('잠금 설정 형식이 올바르지 않아요. 저장소의 index.html 을 확인해 주세요.'); return; }
    var stored = '';
    try { stored = sessionStorage.getItem(LOCK_KEY_SESSION) || ''; } catch (e) { /* ignore */ }
    if (!stored) { try { stored = localStorage.getItem(LOCK_KEY_REMEMBER) || ''; } catch (e) { /* ignore */ } }
    if (!stored) { setTimeout(function () { var i = $('lockPass'); if (i) i.focus(); }, 120); return; }
    setBusy(true);
    verifyPass(stored).then(function (ok) {
      setBusy(false);
      if (ok) unlock(stored);
      else { clearPass(); lockError('저장된 비밀번호가 맞지 않아요. 다시 입력해 주세요.'); var i = $('lockPass'); if (i) i.focus(); }
    });
  }

  /* ---------- 위쪽 단추: 주식 · 거상 DB · 미로 설정 · 잠그기 ---------- */
  function openOffice(tab) {
    var modal = $('omodal'), frame = $('omFrame'), title = $('omTitle'), sub = $('omSub');
    if (!modal || !frame) return;
    var info = {
      stock: { t: '📈 주식 포트폴리오', s: '오피스 비밀번호로 data/portfolio.enc.json 을 열어 보여 줍니다' },
      gersang: { t: '🐉 거상 DB', s: '몬스터·아이템·스킬·맵·확률표를 이름으로 찾습니다' }
    }[tab] || { t: '동연 AI 오피스', s: '' };
    if (title) title.textContent = info.t;
    if (sub) sub.textContent = info.s;
    frame.src = 'office.html?v=20261130-4&tab=' + encodeURIComponent(tab) + '&embed=1';
    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
  }
  function closeOffice() {
    var modal = $('omodal'), frame = $('omFrame');
    if (modal) { modal.classList.remove('open'); modal.setAttribute('aria-hidden', 'true'); }
    if (frame) frame.src = 'about:blank';
  }

  function bindBar() {
    var bar = $('obar'); if (!bar) return;
    bar.addEventListener('click', function (e) {
      var b = e.target.closest('[data-office]');
      if (b) { openOffice(b.dataset.office); return; }
      if (e.target.closest('#obLock')) { clearPass(); location.reload(); return; }
      if (e.target.closest('#obMiro')) {
        if (typeof window.openMiroSettings === 'function') window.openMiroSettings();
        else {
          var m = $('hud'); // 마을이 아직 안 떴으면 미로 설정 열 수 없다
          if (m) m.classList.add('open');
        }
      }
    });
    // 대화창(#panel)이 열리면 위쪽 단추 줄을 잠시 숨긴다 (대화창이 오른쪽을 다 덮어 단추를 가리므로)
    var panel = $('panel');
    if (panel && typeof MutationObserver !== 'undefined') {
      var syncPanel = function () { document.body.classList.toggle('panel-open', panel.classList.contains('open')); };
      new MutationObserver(syncPanel).observe(panel, { attributes: true, attributeFilter: ['class'] });
      syncPanel();
    }
    var close = $('omClose'); if (close) close.onclick = closeOffice;
    var modal = $('omodal');
    if (modal) modal.addEventListener('mousedown', function (e) { if (e.target === modal) closeOffice(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && modal && modal.classList.contains('open')) closeOffice(); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { start(); bindBar(); });
  else { start(); bindBar(); }

  window.__officeLock = { lockNow: function () { clearPass(); location.reload(); } };
})();
