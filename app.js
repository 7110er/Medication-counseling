/* 疾病全人照護平台 v2.4 前端（GitHub Pages）
 * 定位：藥師／護理師對病人進行用藥指導，依病人情況辨識並修正不當用藥行為，留下紀錄。
 * 原則：前端不做授權判定、不暫存病人資料於瀏覽器儲存空間；所有資料經 Apps Script 後端驗證後回傳。
 * 不做交互作用檢查；「應避免」僅為面向層級靜態提示。
 */
(function () {
  'use strict';
  var S = { gen: 0, cfg: null, token: null, tokenExp: 0, boot: null, dirty: false, qcache: {}, cards: {}, tasks: null, last: {}, prefill: null };
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var esc = function (s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var codes = function (type) { return (S.boot && S.boot.codes[type]) || []; };
  var codeText = function (type, code) { var c = codes(type).filter(function (x) { return x.code === code; })[0]; return c ? c.text : code; };
  var MRN_RE = /^[A-Za-z0-9]{4,20}$/;
  var VERDICT_TEXT = { PASS: '通過', PARTIAL: '部分通過', FAIL: '未通過', NA: '無法評估' };
  var VERDICT_TAG = { PASS: 'ok', PARTIAL: '', FAIL: 'bad', NA: '' };

  /* ---------- 啟動與登入 ---------- */
  function start() {
    fetch('config.json', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (cfg) {
      S.cfg = cfg;
      if (cfg.appName) { $('#appName').textContent = cfg.appName; document.title = cfg.appName; }
      waitGsi(0);
      // v3.4 W55：同一台電腦 1 小時內開新分頁不必重新登入（只存 Google 簽發的登入憑證與到期時間，不存病人資料）
      try { localStorage.removeItem('hcp_tok'); } catch (e) { /* ignore */ } // v4.6 D10：登入憑證不存 localStorage
      // v4.6.3（Sean 2026-12-07 同意）：憑證存 sessionStorage，同一分頁重新整理免重登；關閉分頁即失效，新分頁須重新登入
      // v4.8 L-01：存平台工作階段（hs1.）；到期與否由後端判定（L-05），前端只在明顯過期時不送
      try { var tk = JSON.parse(sessionStorage.getItem('hcp_tok') || 'null');
        if (tk && tk.t && (/^hs1\./.test(tk.t) ? true : tk.exp > Date.now() + 120000)) { if (tk.ax) { S.ax = tk.ax; S.ix = tk.ix; } onCredential({ credential: tk.t, cached: true }); } } catch (e) { /* 無法使用儲存空間時照常登入 */ }
      try { if (sessionStorage.getItem('hcp_switch')) { sessionStorage.removeItem('hcp_switch'); setTimeout(function () { toast('已換人登入，前一位的未送出內容已清除', 'err'); }, 1500); } } catch (e) { /* ignore */ }
    }).catch(function () { showLoginMsg('無法讀取 config.json', 'err'); });
  }
  function waitGsi(n) {
    if (window.google && google.accounts && google.accounts.id) return initGsi();
    if (n > 100) return showLoginMsg('Google 登入元件載入失敗，請檢查網路後重新整理', 'err');
    setTimeout(function () { waitGsi(n + 1); }, 100);
  }
  function initGsi() {
    google.accounts.id.initialize({ client_id: S.cfg.clientId, callback: onCredential, auto_select: true, cancel_on_tap_outside: false });
    google.accounts.id.renderButton($('#gsiBtn'), { theme: 'outline', size: 'large', text: 'signin_with', locale: 'zh-TW' });
    google.accounts.id.prompt();
  }
  function onCredential(resp) {
    if (S.boot && S.token === resp.credential) return;
    if (S.boot && S.relogin) return v48Relogin(resp.credential); // v4.8 L-03：畫面保留的重新登入
    S.token = resp.credential;
    try {
      var p = JSON.parse(atob(S.token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      S.tokenExp = (p.exp || 0) * 1000;
    } catch (e) { S.tokenExp = Date.now() + 3000 * 1000; }
    if (!/^hs1\./.test(S.token)) { try { sessionStorage.setItem('hcp_tok', JSON.stringify({ t: S.token, exp: S.tokenExp })); } catch (e) { /* ignore */ } }
    var bc = null; try { bc = JSON.parse(localStorage.getItem('hcp_boot') || 'null'); } catch (e) { bc = null; }
    showLoginMsg(bc ? '驗證中…' : '驗證中…（第一次使用，正在載入藥品與疾病包資料）', 'info');
    api('bootstrap', { rev: bc && bc.rev }).then(function (b) {
      if (b.same && bc) { Object.keys(bc.c).forEach(function (k) { b[k] = bc.c[k]; }); }
      else { var keep = {}; ['packs', 'allPacks', 'codes', 'drugs', 'devices', 'packMisuse', 'devAttrs', 'devCtx', 'units', 'v33'].forEach(function (k) { keep[k] = b[k]; });
        try { localStorage.setItem('hcp_boot', JSON.stringify({ rev: b.rev, c: keep })); } catch (e) { try { localStorage.removeItem('hcp_boot'); } catch (e2) { /* ignore */ } } }
      S.boot = b;
      v47MonLoad(b.user); // v4.7 D-11：同分頁重新整理沿用 10 分鐘內之月報彙總；帳號或權限不同即清除
      S.drugIdx = {};
      (b.drugs || []).forEach(function (d) { S.drugIdx[d[0]] = d; });
      $('#login').classList.add('hidden');
      $('#tabs').classList.remove('hidden');
      $('#who').innerHTML = esc(b.user.name || b.user.email) + '<br>' + esc(b.user.role) + '｜' + esc(b.user.level) + ' <button type="button" class="linkbtn who-out" id="logout" title="共用電腦用完請按登出">登出</button>';
      S.email = b.user.email; S.idleMs = ((b.v48 && b.v48.idleMin) || 60) * 60000; v48Timer();
      $('#logout').addEventListener('click', function () {
        if ((S.dirty || (S.outbox && S.outbox.length) || (careOn() && window.HCP_CARE.busy())) && !window.__outOk) { ask((S.outbox && S.outbox.length ? '「待送出」還有 ' + S.outbox.length + ' 筆尚未存檔，登出會遺失；' : '') + '有未送出的紀錄，仍要登出？', '登出').then(function (y) { if (y) { window.__outOk = true; $('#logout').click(); } }); return; }
        try { localStorage.removeItem('hcp_tok'); sessionStorage.removeItem('hcp_tok'); sessionStorage.removeItem('hcp_mon'); sessionStorage.removeItem('hcp_switch'); } catch (e) { /* ignore */ }
        try { google.accounts.id.disableAutoSelect(); } catch (e) { /* ignore */ }
        $('#view').innerHTML = ''; S.draftNode = null; S.outbox = []; if (window.HCP_CARE) window.HCP_CARE.clear(); // v4.8 L-06：登出即清畫面上的病人資料
        S.dirty = false; location.hash = ''; location.reload();
      });
      if (b.settings.locked) toast('系統暫停寫入（管理者處理中）：仍可照常填寫，送出的紀錄會進入「待送出」，恢復後自動補送', 'err');
      obBar();
      route();
      if (!PERF.boot && window.performance) PERF.boot = performance.now();
      if (currentView() !== 'home') refreshTaskBadge(); // 首頁已一次取回待辦
    }).catch(function (e) { showLoginMsg(e.message, 'err'); S.token = null; try { localStorage.removeItem('hcp_tok'); sessionStorage.removeItem('hcp_tok'); sessionStorage.removeItem('hcp_mon'); } catch (e2) { /* ignore */ } });
  }
  function showLoginMsg(t, kind) { $('#loginMsg').innerHTML = '<div class="msg ' + (kind || 'info') + '">' + esc(t) + '</div>'; }
  function needRelogin(msg) {
    S.token = null;
    try { localStorage.removeItem('hcp_tok'); sessionStorage.removeItem('hcp_tok'); sessionStorage.removeItem('hcp_mon'); } catch (e) { /* ignore */ }
    if (S.boot) { // v4.8 L-03：不離開畫面，上方橫條重新登入
      S.relogin = true;
      $('#reloginMsg').textContent = (msg || '登入已逾時') + '：請重新登入，畫面與未送出內容都還在。';
      $('#relogin').classList.remove('hidden');
      try { if (window.google && !$('#reloginBtn').childNodes.length) google.accounts.id.renderButton($('#reloginBtn'), { theme: 'filled_blue', size: 'large', text: 'signin_with', locale: 'zh-TW' }); } catch (e) { /* ignore */ }
      $('#sessNote').classList.add('hidden');
      if (window.google) google.accounts.id.prompt();
      return;
    }
    $('#login').classList.remove('hidden');
    $('#tabs').classList.add('hidden');
    $('#view').classList.add('hidden');
    showLoginMsg(msg || '登入已逾時，請重新登入', 'err');
    if (window.google) google.accounts.id.prompt();
  }
  /** v4.8 L-03：重新登入。Email 相同 → 保留畫面續用；不同 → 清除未送出內容並重新載入（防共用電腦以他人身分送出） */
  function v48Relogin(cred) {
    S.token = cred;
    $('#reloginMsg').textContent = '驗證中…';
    api('session').then(function (d) {
      if (String(d.email).toLowerCase() === String(S.email).toLowerCase()) {
        S.relogin = false; $('#relogin').classList.add('hidden');
        toast('已重新登入，可繼續操作（未送出內容已保留）');
        obFlush();
        return;
      }
      S.dirty = false; window.__outOk = true; S.draftNode = null; S.outbox = []; if (window.HCP_CARE) window.HCP_CARE.clear(); $('#view').innerHTML = '';
      try { sessionStorage.setItem('hcp_switch', '1'); sessionStorage.removeItem('hcp_mon'); } catch (e) { /* ignore */ }
      location.hash = ''; location.reload();
    }).catch(function (e) { S.token = null; $('#reloginMsg').textContent = '重新登入失敗：' + e.message; });
  }
  /** v4.8：存工作階段；S.ax 絕對到期、S.ix 閒置到期（伺服器時間） */
  function v48SetSess(s) {
    if (!s) return;
    if (s.t) S.token = s.t;
    if (s.ax) S.ax = s.ax; if (s.ix) S.ix = s.ix;
    if (/^hs1\./.test(S.token || '')) { try { sessionStorage.setItem('hcp_tok', JSON.stringify({ t: S.token, ax: S.ax, ix: S.ix })); } catch (e) { /* ignore */ } }
  }
  function v48Now() { return Date.now() + (S.skew || 0); }
  /** L-04：到期前提醒；閒置前 5 分鐘提醒；有操作時續期（填表不呼叫後端也算活動） */
  function v48Timer() {
    if (S.sessTimer) return;
    ['pointerdown', 'keydown', 'input'].forEach(function (ev) { document.addEventListener(ev, function () { S.act = Date.now(); }, true); });
    S.act = Date.now(); S.lastPing = 0;
    S.sessTimer = setInterval(v48Tick, 30000);
  }
  function v48Tick() {
    if (!S.boot || S.relogin || !S.ax || !/^hs1\./.test(S.token || '')) return;
    var now = v48Now(), note = $('#sessNote'), idle = S.idleMs || 3600000, la = S.ix - idle;
    if (now > S.ix || now > S.ax) { needRelogin(now > S.ax ? '已達登入時限' : '閒置逾時'); return; }
    if (S.act > S.lastPing && now - la > 5 * 60000 && !S.pinging) { // 有操作且距上次後端活動 >5 分 → 續期
      S.pinging = true; S.lastPing = Date.now();
      api('ping').then(function () { S.pinging = false; }, function () { S.pinging = false; });
    }
    var t = '';
    if (S.ax - now < 10 * 60000) t = '將於 ' + new Date(S.ax - (S.skew || 0)).toTimeString().slice(0, 5) + ' 需重新登入（登入時限）';
    else if (S.ix - now < 5 * 60000) t = (Math.max(1, Math.round((S.ix - now) / 60000))) + ' 分鐘未操作將需重新登入，任一操作即可延長';
    note.textContent = t; note.classList.toggle('hidden', !t);
  }

  /* ---------- v3.4 W52 無障礙：label.f 與欄位關聯、必填可被程式判讀；W53 聚焦欄位不被底部送出列遮住 ---------- */
  var A11Y_N = 0;
  function a11y(root) {
    $$('label.f', root).forEach(function (l) {
      if (l.getAttribute('data-a11y')) return;
      var c = l.querySelector('input,select,textarea'), n = l.nextElementSibling;
      while (!c && n) { c = n.matches('input:not([type=hidden]),select,textarea') ? n : n.querySelector('input:not([type=hidden]),select,textarea'); n = c ? null : n.nextElementSibling; }
      if (!c) return;
      l.setAttribute('data-a11y', '1');
      if (!l.id) l.id = 'lb' + (++A11Y_N);
      var req = !!l.querySelector('.req') && !l.querySelector('.req.hidden');
      if (c.type === 'radio' || c.type === 'checkbox') {
        var g = c.closest('.chips,.seg3,.outs,.chiprow') || c.parentElement;
        if (!g.getAttribute('aria-labelledby') && !g.getAttribute('aria-label')) { g.setAttribute('role', g.getAttribute('role') || 'group'); g.setAttribute('aria-labelledby', l.id); }
        if (req) g.setAttribute('aria-required', 'true');
      } else {
        if (!c.id) c.id = 'fc' + (++A11Y_N);
        if (!c.labels || !c.labels.length) l.htmlFor = c.id;
        if (!c.getAttribute('aria-label') && !c.getAttribute('aria-labelledby') && (!c.labels || !c.labels.length)) c.setAttribute('aria-labelledby', l.id);
        if (req) c.setAttribute('aria-required', 'true');
      }
    });
  }
  var a11yT = null;
  // 節流（非防抖）：畫面持續變動時仍每 150 ms 補一次，避免永遠延後
  new MutationObserver(function () { if (a11yT) return; a11yT = setTimeout(function () { a11yT = null; a11y(document.body); }, 150); }).observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener('focusin', function (e) {
    var t = e.target, bar = document.querySelector('.sticky-submit');
    if (!bar || !t.getBoundingClientRect || !/^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(t.tagName) || bar.contains(t)) return;
    var r = t.getBoundingClientRect(), b = bar.getBoundingClientRect();
    if (r.bottom > b.top - 4) t.scrollIntoView({ block: 'center' });
  });

  /* ---------- v3.7 W50 網頁速度實測：LCP、CLS、INP（近似）、回訪可操作時間；只送數值與頁面名，不含病人或人員資料 ---------- */
  var PERF = { lcp: 0, cls: 0, inp: 0, boot: 0, sent: false };
  try {
    new PerformanceObserver(function (l) { l.getEntries().forEach(function (e) { PERF.lcp = Math.max(PERF.lcp, e.startTime); }); }).observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver(function (l) { l.getEntries().forEach(function (e) { if (!e.hadRecentInput) PERF.cls += e.value; }); }).observe({ type: 'layout-shift', buffered: true });
    new PerformanceObserver(function (l) { l.getEntries().forEach(function (e) { if (e.interactionId) PERF.inp = Math.max(PERF.inp, e.duration); }); }).observe({ type: 'event', buffered: true, durationThreshold: 40 });
  } catch (e) { /* 瀏覽器不支援時略過 */ }
  function perfSend() {
    if (PERF.sent || !S.token || !S.cfg || !PERF.lcp) return;
    PERF.sent = true;
    try {
      fetch(S.cfg.apiUrl, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'perf', idToken: S.token, payload: { view: currentView(), mobile: window.innerWidth < 720, lcp: Math.round(PERF.lcp), cls: Math.round(PERF.cls * 1000) / 1000, inp: Math.round(PERF.inp), boot: Math.round(PERF.boot) } }) }).catch(function () {});
    } catch (e) { /* ignore */ }
  }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') perfSend(); });
  setTimeout(perfSend, 120000);

  /* ---------- 後端呼叫 ---------- */
  function api(action, payload) {
    if (!S.token && S.boot) { needRelogin(); return Promise.reject(new Error('請先重新登入（畫面上方）')); } // v4.8：到期判定以後端為準（L-05）
    return fetch(S.cfg.apiUrl, {
      method: 'POST', redirect: 'follow', keepalive: action === 'care.save', // v5.7：萬一分頁被關掉，已送出的仍會寫入
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: action, idToken: S.token, payload: payload || {} })
    }).then(function (r) { return r.json(); }).then(function (j) {
      if (j.now) S.skew = j.now - Date.now();
      if (j.ok) { if (j.sess) v48SetSess(j.sess); $('#view').classList.remove('hidden'); return j.data; }
      if (j.status === 401) needRelogin(j.error && j.error.message);
      var err = new Error((j.error && j.error.message) || '發生錯誤');
      err.status = j.status; err.code = j.error && j.error.code;
      throw err;
    }, function () { var ne = new Error('網路連線失敗，請稍後再試'); ne.code = 'NET'; throw ne; });
  }

  /* v2.4 U3：畫面世代保護。route() 每次遞增 S.gen；非同步結果回來時若已換頁就丟棄（不 resolve），避免蓋掉新頁 */
  function vapi(action, payload) {
    var g = S.gen;
    return api(action, payload).then(function (d) {
      if (g !== S.gen) return new Promise(function () {});
      return d;
    }, function (e) {
      if (g !== S.gen) return new Promise(function () {});
      throw e;
    });
  }

  /** v3.4 W01：病人顯示「科別｜病房-床號｜末四碼」（完整病歷號需點擊，寫稽核） */
  function whoTxt(x) { var w = x.where || ('末四碼 ' + (x.last4 || '—')); if (S.boot && S.boot.v46 && S.boot.v46.on && w.indexOf('｜') < 0) w += '（未填科別）'; return esc(w); }
  function pidBtn(recId) { return recId ? '<button type="button" class="btn small ghost" data-pid="' + esc(recId) + '">顯示病歷號</button>' : ''; }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-pid]');
    if (!b) return;
    e.preventDefault(); b.disabled = true;
    api('pid', { recordId: b.getAttribute('data-pid') }).then(function (d) {
      var sp = document.createElement('span'); sp.className = 'pid'; sp.textContent = d.mrn || '未保存（舊紀錄）';
      b.replaceWith(sp);
    }).catch(function (er) { b.disabled = false; toast(er.message, 'err'); });
  });
  /** v3.4 W17：頁內確認（取代瀏覽器原生 confirm，不阻斷頁面與自動化） */
  function ask(text, okText, cancelText, focusOk) {
    return new Promise(function (res) {
      var bar = document.createElement('div');
      bar.className = 'askbar'; bar.setAttribute('role', 'alertdialog'); bar.setAttribute('aria-label', text);
      bar.innerHTML = '<span>' + esc(text) + '</span><button type="button" class="btn small" data-a="1">' + esc(okText || '確定') + '</button><button type="button" class="btn small ghost" data-a="0">' + esc(cancelText || '取消') + '</button>';
      document.body.appendChild(bar);
      bar.querySelector(focusOk ? '[data-a="1"]' : '[data-a="0"]').focus(); // v4.6 MC46-05：預設焦點在取消，避免觸發確認的同一個 Enter 直接放棄草稿
      bar.addEventListener('click', function (e) { var a = e.target.getAttribute('data-a'); if (a === null) return; bar.remove(); res(a === '1'); });
    });
  }

  function toast(text, kind) {
    var d = document.createElement('div');
    d.className = 'msg toast ' + (kind || 'ok');
    d.setAttribute('role', 'status');
    d.textContent = text;
    document.body.appendChild(d);
    setTimeout(function () { d.remove(); }, kind === 'err' ? 6000 : 3000);
  }

  /* ---------- 路由 ---------- */
  window.addEventListener('hashchange', route); // 未送出的新增紀錄保留在記憶體，切回分頁可續填
  window.addEventListener('beforeunload', function (e) { if (S.dirty || (S.outbox && S.outbox.length) || (careOn() && window.HCP_CARE.busy())) { e.preventDefault(); e.returnValue = ''; } });
  function careOn() { return !!(window.HCP_CARE && S.boot && S.boot.care && S.boot.care.on); } // v5.7 新版記錄頁
  function currentView() { return (location.hash || '#home').slice(1); }
  var draftNode = null;
  function go(v) { if (currentView() === v) route(); else location.hash = '#' + v; }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('nav.tabs a[data-v]');
    // v5.8：新版記錄頁開啟時，「記錄」分頁一律進新的一頁；舊畫面沒送出的草稿在新頁最上面提醒，可以打開送完
    if (a && a.getAttribute('data-v') === 'record' && careOn()) { e.preventDefault(); if (currentView() !== 'care') go('care'); return; }
    if (a && a.getAttribute('data-v') === currentView()) { e.preventDefault(); route(); } // 點目前分頁也重整
  });
  function route() {
    if (!S.boot) return;
    // v5.8：網址停在舊的記錄頁（書籤、上一頁）時，沒有要更正、也沒有草稿就帶到新的一頁
    if (currentView() === 'record' && careOn() && !S.prefill && !draftNode) { history.replaceState(null, '', '#care'); }
    S.gen++;
    var v = currentView();
    $$('nav.tabs a').forEach(function (a) { a.classList.toggle('on', a.getAttribute('data-v') === (v === 'care' ? 'record' : v)); });
    // v2.5 U12：有未送出的草稿時，「新增紀錄」分頁顯示提示點
    var ra = $('nav.tabs a[data-v=record]');
    if (ra) { ra.classList.toggle('draft', !!(draftNode && S.dirty) && v !== 'record'); ra.title = ra.classList.contains('draft') ? '有未送出的紀錄草稿' : ''; ra.setAttribute('aria-label', ra.classList.contains('draft') ? '記錄，有未送出草稿' : '記錄'); }
    document.body.classList.remove('dash-wide');
    var view = $('#view');
    if (draftNode && draftNode.parentNode) view.removeChild(draftNode);
    view.innerHTML = '';
    window.scrollTo(0, 0);
    if (v === 'home') return viewHome(view);
    if (v === 'record') return viewRecord(view);
    if (v === 'care') { if (careOn()) return window.HCP_CARE.view(view); location.hash = '#record'; return; }
    if (v === 'tasks') return viewTasks(view);
    if (v === 'history') return viewHistory(view);
    if (v === 'dashboard') return viewDashboard(view);
    location.hash = '#home';
  }

  /* ---------- 共用元件 ---------- */
  function chip(name, value, text, checked, type, extra) {
    return '<label class="chip' + (checked ? ' on' : '') + '"><input type="' + (type || 'checkbox') + '" name="' + esc(name) + '" value="' +
      esc(value) + '"' + (checked ? ' checked' : '') + (extra || '') + '>' + esc(text) + '</label>';
  }
  function syncChip(x) {
    if (!x.closest('.chip')) return;
    if (x.type === 'radio') $$('input[name="' + x.name + '"]', x.form || document).forEach(function (y) { if (y.closest('.chip')) y.closest('.chip').classList.toggle('on', y.checked); });
    else x.closest('.chip').classList.toggle('on', x.checked);
  }
  function bindChips(root) {
    root.addEventListener('change', function (e) { if (e.target.closest && e.target.closest('.chip')) syncChip(e.target); });
  }
  function setChecked(root, name, value, on) {
    var x = $('input[name="' + name + '"][value="' + value + '"]', root);
    if (x && x.checked !== on) { x.checked = on; syncChip(x); }
  }
  function vals(root, name) { return $$('input[name="' + name + '"]:checked', root).map(function (x) { return x.value; }); }
  function radio(root, n) { var x = $('input[name="' + n + '"]:checked', root); return x ? x.value : ''; }
  function modal(html, onclose) {
    var wrap = document.createElement('div');
    wrap.className = 'modal';
    wrap.setAttribute('role', 'dialog');
    wrap.innerHTML = '<div class="box"><div class="mbody">' + html + '</div><div class="actions-bar no-print"><button type="button" class="btn ghost" data-close>關閉</button></div></div>';
    document.body.appendChild(wrap);
    var close = function () { wrap.remove(); document.removeEventListener('keydown', onKey); if (onclose) { var f = onclose; onclose = null; f(); } };
    var onKey = function (e) { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    wrap.addEventListener('click', function (e) { if (e.target === wrap || e.target.hasAttribute('data-close')) close(); });
    return { body: $('.mbody', wrap), close: close, box: $('.box', wrap) };
  }
  function today() { var d = new Date(Date.now() + 8 * 3600 * 1000); return d.toISOString().slice(0, 10); }
  function ymdAdd(ymd, n) { var d = new Date(ymd + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  /* v2.5 U9：記住上次選的病人來源（代碼，不含病人資料）；瀏覽器不允許時只記在記憶體 */
  /* v3.2 病房：拆解規則與 PCNE 彙總（pcnWardParse_）相同，後端存檔前再拆一次並去床號 */
  function wardParse(v) {
    var s = String(v || '').replace(/[！-～]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); }).replace(/　/g, ' ').trim()
      .replace(/\s+/g, '').replace(/[\\|]/g, '/');
    if (!s) return { w: '', d: '' };
    var WR = /^(ICU\d?|\d{1,2}[A-Z]|\d{2})(-?\d{1,3})?$/, AL = { '急內': '急診內科', '急外': '急診外科', '急兒': '急診小兒科' };
    var dn = function (x) { x = String(x || '').replace(/\//g, ''); return AL[x] || x; };
    var wc = function (x) { var m = WR.exec(String(x || '').toUpperCase()); return m ? m[1] : ''; };
    var i = s.indexOf('/');
    if (i < 0) {
      var w0 = wc(s); if (w0) return { w: w0, d: '' };
      var m1 = /^(.*?[^0-9A-Za-z\-])((?:ICU\d?|\d{1,2}[A-Za-z])-?\d{1,3})$/.exec(s);
      return m1 ? { w: wc(m1[2]), d: dn(m1[1]) } : { w: '', d: dn(s) };
    }
    var a = s.slice(0, i), b = s.slice(i + 1), au = a.toUpperCase(), bu = b.replace(/\//g, '');
    var wa = wc(au); if (wa) return { w: wa, d: dn(b) };
    if (/^[0-9A-Z\-]{1,8}$/.test(au)) return { w: au, d: dn(b) };
    var wb = wc(bu); if (wb) return { w: wb, d: dn(a) };
    return { w: '', d: dn(s) };
  }
  var WARD_IN = { IPD: 1, DC: 1 }, WARD_OUT = { OPD: 1, ER: 1, PHC: 1 };
  function lastWard(v) {
    if (v !== undefined) { try { localStorage.setItem('hcp.lastWard', v); } catch (e) { /* ignore */ } return v; }
    try { return localStorage.getItem('hcp.lastWard') || ''; } catch (e) { return ''; }
  }
  function syncWard(f) {
    var src = f.source.value, box = $('#wardBox', f), inp = f.ward, u = (S.boot && S.boot.units) || { wards: [], depts: [] };
    box.classList.toggle('hidden', !src);
    var inpt = !!WARD_IN[src];
    var outp = !!WARD_OUT[src]; // v3.4 W12：門急診科別必填，藥師才找得到病人
    $('#wardLbl', f).textContent = inpt ? '病房' : outp ? '科別' : '科別（選填）';
    $('#wardReq', f).classList.toggle('hidden', !(inpt || outp));
    inp.placeholder = inpt ? '病房碼/科別，例：8B-29/肝膽腸胃科' : '例：心臟血管內科';
    var dd = v501Dd(src);
    if (dd) inp.removeAttribute('list'); else inp.setAttribute('list', 'wardList');
    if (dd) inp.placeholder = '輸入科名或部位（如：心臟、皮膚）搜尋，從清單選擇';
    $('#wardList', f).innerHTML = (inpt ? u.wards : u.depts).map(function (x) { return '<option value="' + esc(x) + '">'; }).join('');
    var p = wardParse(inp.value), h = $('#wardHint', f);
    if (!inp.value.trim()) h.textContent = inpt ? '床號只用來辨識病房，不會保存。科別可省略。' : '門急診不需病房碼。';
    else if (inpt) h.textContent = p.w ? '將記為：病房 ' + p.w + (p.d ? '｜科別 ' + p.d : '｜科別未填') : '無法辨識病房碼，將歸「未填病房碼」；請改為如 8B、ICU1、10A。';
    else if (dd && !v501Has(inp.value)) h.textContent = '「' + inp.value.trim() + '」不在科別清單，請從清單選擇';
    else h.textContent = '將記為：科別 ' + (p.d || p.w);
  }
  function lastSource(v) {
    if (v) { S.lastSource = v; try { localStorage.setItem('hcp.lastSource', v); } catch (e) { /* ignore */ } return v; }
    if (S.lastSource) return S.lastSource;
    try { return localStorage.getItem('hcp.lastSource') || ''; } catch (e) { return ''; }
  }
  function packName(code) {
    var p = (S.boot.allPacks || []).filter(function (x) { return x.code === code; })[0];
    return p ? p.name : code;
  }
  function packLive(code) { return S.boot.packs.some(function (p) { return p.code === code; }); }

  /* ---------- 藥品索引與搜尋 ---------- */
  // 索引列：[處置代碼, 商品名, 成分規格, ATC, 裝置類型, 商品名簡碼, 學名簡碼, 面向(未確認加?), 應避免面向]
  function drug(code) {
    var d = S.drugIdx[code];
    if (!d) return null;
    return { code: d[0], brand: d[1], ing: d[2], atc: d[3], device: d[4], bs: d[5], gs: d[6],
      packs: d[7] ? d[7].split(',') : [], avoid: d[8] ? d[8].split(',') : [], core: d[9] ? d[9].split(',') : [], ha: d[10] || '', ap: d[11] === 1 };
  }
  function searchDrugs(q, limit) {
    q = q.trim().toLowerCase();
    if (q.length < 2) return [];
    var out = [];
    S.injHidden = 0;
    (S.boot.drugs || []).forEach(function (d) {
      if (d[12] === 1) { var hq = (d[0] + ' ' + d[1] + ' ' + d[2] + ' ' + d[5] + ' ' + d[6]).toLowerCase(); if (hq.indexOf(q) >= 0) S.injHidden++; return; } // v4.9：針劑暫不納入搜尋
      var code = d[0].toLowerCase(), brand = d[1].toLowerCase(), ing = d[2].toLowerCase(), bs = d[5].toLowerCase(), gs = d[6].toLowerCase();
      var s = 0, al = code.split(/[;,\s]+/).concat(d[13] ? String(d[13]).toLowerCase().split(' ') : []); // v5.12：一品多碼的每個代碼都找得到
      if (al.indexOf(q) >= 0 || code === q || bs === q || gs === q) s = 100;
      else if (brand.indexOf(q) === 0) s = 80;
      else if (code.indexOf(q) === 0 || al.some(function (x) { return x && x.indexOf(q) === 0; }) || (bs && bs.indexOf(q) === 0) || (gs && gs.indexOf(q) === 0)) s = 70;
      else if (ing.indexOf(q) === 0) s = 60;
      else if (brand.indexOf(q) > 0) s = 40;
      else if (ing.indexOf(q) > 0) s = 30;
      if (s) out.push([s, d]);
    });
    out.sort(function (a, b) { return b[0] - a[0] || (a[1][1] < b[1][1] ? -1 : 1); });
    return out.slice(0, limit || 12).map(function (x) { return drug(x[1][0]); });
  }
  function deviceLabel(dev) {
    if (!dev) return '';
    var d = S.boot.devices[dev];
    if (d) return d.name + (d.draft ? '（草稿）' : '');
    if (/^DEV-/.test(dev)) return '特殊裝置（內容未上線）';
    return { ORAL: '口服', INJ: '注射（醫護人員給藥）', PROC: '院內處置（無居家操作）', 'ITEM-NOTE': '其他劑型' }[dev] || dev;
  }
  function drugRowHtml(d, btnText) {
    return '<div class="dres"><div class="dmain"><b>' + esc(d.brand) + '</b> <span class="note">' + esc(d.code) + '</span>' +
      '<div class="note">' + esc(d.ing) + '</div>' +
      '<div class="note">' + esc(deviceLabel(d.device)) + (d.atc ? '｜' + esc(d.atc) : '') + '</div></div>' +
      '<button type="button" class="btn small" data-pick="' + esc(d.code) + '">' + esc(btnText || '加入') + '</button></div>';
  }

  /* ---------- 藥品卡 ---------- */
  function loadCard(code) {
    verTick();
    var h = S.cards[code]; if (h && (!h.s1 || Date.now() - h._at < 600000)) return Promise.resolve(h);
    return api('drug', { code: code }).then(function (c) { c._at = Date.now(); S.cards[code] = c; if (c.s1 && Date.now() - (c.s1.chk || 0) > 600000) s1Tick(); return c; });
  }
  /* v5.12：上次讀工作表1 超過 10 分鐘，背景再讀一次；內容有變就把手上的卡片換新，開著的那張重畫 */
  function s1Tick() {
    if (S.s1At && Date.now() - S.s1At < 600000) return; S.s1At = Date.now();
    api('s1.sync', {}).then(function (r) { if (!r || !r.sha) return; Object.keys(S.cards).forEach(function (k) { var c = S.cards[k]; if (!c.s1) return; if (c.s1.sha === r.sha) c.s1.chk = r.chk; else delete S.cards[k]; }); if (S.s1w) S.s1w(); }).catch(function () { /* 沿用手上的內容 */ });
  }
  /* v5.12.1：網站換新版時自己換，不必請同仁重新整理。每 5 分鐘、切回分頁、開重點卡時各看一次；手上有沒存的內容就先等，存好才換 */
  function verBusy() {
    var e = document.activeElement; return !!(S.dirty || (S.outbox && S.outbox.length) || (careOn() && window.HCP_CARE.busy()) || document.querySelector('.modal,.ask') || (S.boot && !S.token) || (e && /^(INPUT|TEXTAREA)$/.test(e.tagName) && e.value));
  }
  function verTick() {
    if (S.newVer) return verSwap(); if (document.hidden || (S.verAt && Date.now() - S.verAt < 300000)) return; S.verAt = Date.now();
    fetch('index.html?_=' + S.verAt, { cache: 'no-store' }).then(function (r) { return r.ok ? r.text() : ''; }).then(function (t) { var m = /app\.js\?v=([\d.]+)/.exec(t); if (m && m[1] !== FRONT_VER) { S.newVer = m[1]; verSwap(); } }).catch(function () { /* 沒連上就下次再看 */ });
  }
  function verSwap() {
    var tried = ''; try { tried = sessionStorage.getItem('hcp_ver') || ''; } catch (e) { tried = S.newVer; }
    if (tried !== S.newVer && !verBusy()) { try { sessionStorage.setItem('hcp_ver', S.newVer); } catch (e) { return; } return verReload(); }
    var b = $('#verbar'); if (!b) { b = document.createElement('div'); b.id = 'verbar'; b.className = 'verbar no-print'; b.setAttribute('role', 'status'); document.body.appendChild(b); }
    b.textContent = tried === S.newVer ? '平台有新版，請按 Ctrl＋F5 換新。' : '平台有新版，這一筆存好後會自動換新。';
  }
  function verReload() { (window.__verReload || function () { location.reload(); })(); }
  setInterval(verTick, 20000); document.addEventListener('visibilitychange', verTick);
  function s1Watch(code, was, paint) { S.s1w = function () { if (S.cards[code]) return; loadCard(code).then(function (c) { var g = function (x) { return JSON.stringify(x && x.s1 && [x.s1.f, x.s1.st, x.s1.tg, x.s1.tip, x.s1.name]); }; if (g(c) !== g(was)) { was = c; paint(c, true); } }).catch(function () { /* 沿用 */ }); }; }
  var FIELD_LABEL = [['purpose', '作用'], ['how', '怎麼用'], ['missed', '忘記用'], ['ae', '常見副作用'], ['monitor', '需要監測'],
    ['seek', '何時停藥或就醫'], ['interact', '併用注意'], ['store', '保存'], ['redflags', '紅旗警訊'], ['misuse', '常見不當用藥行為與修正']];
  /* v5.11：重點卡逐項勾「講了」。pk＝{on:{項目:1}, last:{項目:日期}, say, sayLast}；沒有 pk 就是原本的卡片 */
  var RX_ITEM = [['purpose', '作用'], ['how', '怎麼用'], ['missed', '忘記用'], ['ae', '常見副作用'], ['monitor', '需要監測'], ['seek', '何時停藥或就醫'], ['interact', '併用注意'], ['store', '保存'], ['redflags', '紅旗警訊'], ['misuse', '常見不當用法'], ['note', '用藥注意事項'], ['device', '操作步驟']];
  function rxDay(d) { return d ? '<small>' + (d === 'NOW' ? '今天存過了' : '上次 ' + esc(d.slice(5).replace('-', '/'))) + '</small>' : ''; }
  function rxItems(c) { return RX_ITEM.filter(function (z) { return z[0] !== 'device' || c.deviceDetail; }); }
  function rxBtn(k, t, pk, cls) { return '<button type="button" class="' + cls + (pk.on[k] ? ' on' : '') + '" data-rx="' + k + '" aria-pressed="' + !!pk.on[k] + '"><i aria-hidden="true"></i><span>' + esc(t) + rxDay(pk.last[k]) + '</span></button>'; }
  /* v5.12：工作表1 的字。【台灣仿單】這類來源縮小；行首【監測】這類段名加粗；太長先給前面幾行，其餘點開 */
  var S1_SRC = /仿單|Lexi|Micromedex|UpToDate|DynaMed|ClinicalKey|MedlinePlus|整理|ISMP|Beers|STOPP|LactMed|指引|共識|食藥署|疾管署|CDC|FDA|沿用|AASM|KDIGO|ADA|GINA|GOLD/i;
  function s1Line(l) {
    var li = /^\s*(•|・|-|\d+[.、)])\s*/.test(l), hd = !li && /^[^。；]{1,22}[：:]\s*(【[^】]*】)?\s*$/.test(l), n = 0;
    var h = esc(l).replace(/^((?:剝半|磨粉|開膠囊|管灌)(?:[、／/](?:剝半|磨粉|開膠囊|管灌))*)[：:]\s*/, '<b>$1</b>　').replace(/【([^】]*)】/g, function (m, t, at) { return at === 0 && !S1_SRC.test(t) ? '<b>' + t + '</b>　' : S1_SRC.test(t) ? '<i class="s1s">' + t + '</i>' : m; });
    return '<p' + (li ? ' class="li"' : hd ? ' class="hd"' : '') + '>' + h + '</p>';
  }
  function s1Txt(t, full) {
    var L = String(t).split('\n').filter(function (l) { return l.trim(); }), n = 0, k = 0; if (!full && String(t).length > 420) for (; k < L.length; k++) { n += L[k].length; if (n > 300) { k++; break; } } else k = L.length;
    if (L.length - k < 2) k = L.length; var a = L.slice(0, k).map(s1Line).join(''), b = L.slice(k);
    return '<div class="s1t">' + a + (b.length ? '<details class="s1m"><summary>看全部，還有 ' + b.length + ' 行</summary>' + b.map(s1Line).join('') + '</details>' : '') + '</div>';
  }
  function s1Card(c, pk) {
    var s = c.s1, F = s.f, st = s.st || {}, old = function (k) { var x = (c.fields || {})[k]; return x ? '<div class="s1o"><span class="tag">平台原有內容</span><div class="pre">' + esc(x.text) + '</div></div>' : ''; };
    var blank = '<p class="note">工作表1 這一欄還沒寫。</p>', stop = '<p class="note">手冊團隊暫停顯示這一欄，請查台灣仿單或問藥劑科。</p>', off = function (k) { return (s.sh || []).indexOf(k) >= 0; }, body = function (k) { return st[k] ? s1Txt(st[k], 1) : off(k) ? stop : '<p class="note">工作表1 這一欄還沒寫，請查台灣仿單或問藥劑科。</p>'; };
    /* v5.14：一段一列，點開才看；沒寫的在標題就看得到 */
    var line = function (t, h, ks) { var no = ks.filter(function (k) { return !st[k]; }), w = !no.length ? '' : no.length < ks.length ? '' : no.some(off) ? '暫停顯示' : '還沒寫'; return '<details class="s1r"><summary><span>' + t + '</span>' + (w ? '<small>' + w + '</small>' : '') + '</summary>' + h + '</details>'; }, one = function (t, k) { return line(t, body(k), [k]); };
    var inj = c.device === 'INJ' || c.device === 'DEV-PEN', cmp = st.compat ? inj || !/^不適用/.test(st.compat) : inj;
    var rows = RX_ITEM.filter(function (z) { return z[0] !== 'device'; }).map(function (z) {
      var x = F[z[0]], h = '<div class="cf"><div class="cfh">' + (pk ? rxBtn(z[0], z[1], pk, 'rxh') : esc(z[1])) + '</div>';
      return h + (x && x.h ? '<p class="note">手冊團隊暫停顯示這一欄，請查台灣仿單或問藥劑科。</p>' : x ? (z[0] === 'purpose' && 'i' in x ? '<p class="s1i"><b>治什麼</b></p>' + s1Txt(x.i) + '<p class="s1i"><b>作用</b></p>' : '') + (x.t || z[0] !== 'purpose' ? s1Txt(x.t) : blank) + (z[0] === 'redflags' && x.p ? '<p class="note">其他要回診或聯絡醫師的情形，看「何時停藥或就醫」。</p>' : '') + (x.m ? '<details class="s1m"><summary>完整副作用（人員看）</summary>' + s1Txt(x.m).replace('class="s1t"', 'class="s1t in"') + '</details>' : '') : (z[0] === 'misuse' ? '<p class="note">工作表1 沒有寫這個藥的不當用法。</p>' : blank) + old(z[0])) + '</div>';
    }).join('');
    var top = '<p class="s1n"><b>工作表1</b>　' + esc(s.name) + '<small>' + esc(s.at) + ' 讀取' + (s.codes && s.codes !== c.code ? '，代碼 ' + esc(s.codes) : '') + '</small></p>' +
      (s.kept ? '<div class="msg warn">工作表1 這個品項目前是空白，先顯示 ' + esc(s.kept) + ' 的內容。</div>' : '') + (s.warn ? '<div class="msg warn">' + esc(s.warn) + '</div>' : '') + (s.late ? '<div class="msg warn">工作表1 沒有讀到新內容（' + esc(s.late) + '），以下是上一次的。</div>' : '');
    var staff = '<details class="staffbox" open><summary>人員核對要點（不給病人）</summary>' + (c.dataIssue ? '<div class="msg warn">藥品手冊資料疑義：' + esc(c.dataIssue) + '</div>' : '') +
      '<h3>用藥前先核對</h3>' + (s.tip && s.tip.length ? '<details class="s1r"><summary><span>特別提醒：' + s.tip.map(function (t) { return esc(t[0]); }).join('、') + '</span></summary>' + s.tip.map(function (t) { return s1Txt(t[1], 1); }).join('') + '</details>' : '') + one('禁忌', 'ci') + one('同成分與類似品', 'same') + one('腎肝功能劑量調整', 'adj') + line('懷孕、哺乳', '<div class="cfh">懷孕</div>' + (st.grade ? '<p class="note">分級：' + esc(st.grade) + '</p>' : '') + body('preg') + '<div class="cfh">哺乳</div>' + body('lact'), ['preg', 'lact']) + one('警語', 'warn') +
      '<h3>給藥與調配</h3>' + one('醫護用藥須知', 'nurse') + one('儲存條件', 'store') + (st.tube || c.device !== 'INJ' ? one('磨粉、剝半、管灌', 'tube') : '') + (cmp ? one('針劑相容性', 'compat') : '') + '<h3>醫療提示</h3>' + one('監測與注意事項', 'note') + '</details>';
    return { top: top, staff: staff, rows: rows };
  }
  function cardHtml(c, pk) {
    var fields = FIELD_LABEL.filter(function (f) { return c.fields[f[0]]; }).map(function (f) {
      var x = c.fields[f[0]];
      return '<div class="cf"><div class="cfh">' + (pk ? rxBtn(f[0], f[1], pk, 'rxh') : esc(f[1])) + (x.general ? ' <span class="tag v49gen" title="來源：' + esc(x.layer) + '">類別通則，尚未逐藥核對</span>' : ' <span class="note">（' + esc(x.layer) + '）</span>') +
        (x.draft ? ' <span class="tag">尚未審定，僅供參考</span>' : '') + '</div><div class="pre">' + esc(x.text) + '</div></div>';
    }).join('');
    var dv = c.deviceDetail;
    var dvHtml = dv ? '<div class="cf"><div class="cfh">' + (pk ? rxBtn('device', dv.name + ' 標準步驟', pk, 'rxh') : esc(dv.name) + ' 標準步驟') + (dv.draft ? ' <span class="tag">尚未審定，僅供參考</span>' : '') + '</div><ol>' +
      dv.steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>' +
      (c.diff && c.diff !== '無' ? '<div class="msg info">此品項與標準步驟差異：' + esc(c.diff) + '</div>' : '') + '</div>' : '';
    var packs = (c.packs || []).map(function (m) {
      return '<span class="tag' + (m.role === '應避免' ? ' bad' : '') + '"' + (m.condition ? ' title="' + esc(m.condition) + '"' : '') + '>' + esc(m.name) + '・' + esc(m.role) + (m.confirmed ? '' : '（未確認）') + '</span>';
    }).join(' ');
    var conds = (c.packs || []).filter(function (m) { return m.condition; }).map(function (m) { return '<li><b>' + esc(m.name) + '</b>：' + esc(m.condition) + '</li>'; }).join('');
    var avoid = (c.packs || []).filter(function (m) { return m.role === '應避免' && m.condition; }).map(function (m) { return '<p class="note">' + esc(m.name) + '應避免：' + esc(m.condition) + '</p>'; }).join('');
    // v2.5.1（裁決 S7）：上層類別（處置代碼類別、ATC7、ATC4、劑型）預設全部展開，另標示「非本品專屬」
    var own = { '品項': 1, '繼承品項': 1, '裝置類型': 1 };
    var staffOne = function (x) { return '<div class="cfh">' + esc(x.layer) + (x.draft ? ' <span class="tag">尚未審定</span>' : '') + '</div><div class="pre">' + esc(x.text) + '</div>'; };
    var upper = (c.staff || []).filter(function (x) { return !own[x.layer]; });
    var staff = (c.staff || []).filter(function (x) { return own[x.layer]; }).map(staffOne).join('') +
      (upper.length ? '<details class="upper" open><summary>上層類別要點（非本品專屬，' + upper.length + ' 則）</summary>' + upper.map(staffOne).join('') + '</details>' : '');
    // v4.9.1：品項層 AI 初稿（只給人員；尚未拆入病人欄位）
    var draftHtml = c.itemDraft ? '<div class="cfh">品項層初稿 <span class="tag">尚未拆入病人欄位</span></div><div class="pre">' + esc(c.itemDraft.text) + '</div>' +
      (c.itemDraft.src ? '<details class="upper"><summary>初稿來源與藥師判定</summary><div class="pre note">' + esc(c.itemDraft.src) + '</div></details>' : '') : '';
    var staffBox = (staff || conds || c.dataIssue || draftHtml) ? '<details class="staffbox" open><summary>人員核對要點（不給病人）</summary>' +
      (c.dataIssue ? '<div class="msg warn">藥品手冊資料疑義：' + esc(c.dataIssue) + '</div>' : '') + draftHtml + staff +
      (conds ? '<div class="cfh">面向對照條件</div><ul class="hint">' + conds + '</ul>' : '') + '</details>' : '';
    var s1 = c.s1 && !c.s1.err && !c.s1.none ? s1Card(c, pk) : null, s1no = c.s1 && !s1 ? '<div class="msg info">' + (c.s1.err ? esc(c.s1.err) + '，' : '工作表1 還沒有這個品項的內容，') + (fields ? '以下「作用、怎麼用」等是平台原有內容，僅供參考。' : '平台也沒有，請查台灣仿單或問藥劑科。') + '</div>' : '';
    /* v5.13：工作表1 沒有的品項也不再放平台原有要點，改成明講要去哪裡查 */
    if (s1no) staffBox = '<details class="staffbox" open><summary>人員核對要點（不給病人）</summary>' + (c.dataIssue ? '<div class="msg warn">藥品手冊資料疑義：' + esc(c.dataIssue) + '</div>' : '') + '<p>工作表1 ' + (c.s1.err ? '暫時讀不到' : '還沒有這個品項') + '。適應症、禁忌、劑量調整、懷孕哺乳、給藥、調配、磨粉、剝半、管灌與監測，請查台灣仿單或問藥劑科。</p></details>';
    var tb = c.teachback && !pk ? '<div class="msg info">回教問句：' + esc(c.teachback) + '</div>' : '';
    var pick = pk ? '<div class="rxp"><p><b>今天講了哪些？</b>講過的點一下，點幾項都可以。</p><div class="rxl">' + rxItems(c).map(function (z) { return rxBtn(z[0], z[0] === 'device' ? dv.name + '步驟' : z[1], pk, 'rxc'); }).join('') + '</div></div>' : '';
    var say = pk ? '<div class="rxp rxs"><p><b>請他用自己的話說一次</b>選填' + (pk.sayLast ? '，上次 ' + esc(pk.sayLast) : '') + '</p>' + (c.teachback ? '<p class="q">' + esc(c.teachback) + '</p>' : '') + '<div class="rxl">' + [['Y', '第一次就對'], ['P', '提醒後對'], ['N', '還不會']].map(function (z) { return '<button type="button" class="rxc' + (pk.say === z[0] ? ' on' : '') + '" data-rxs="' + z[0] + '" aria-pressed="' + (pk.say === z[0]) + '"><i aria-hidden="true"></i><span>' + z[1] + '</span></button>'; }).join('') + '</div></div>' : '';
    return '<h2>' + esc(c.brand) + ' <span class="note">' + esc(c.code) + '</span>' + (s1 ? (c.s1.tg || []).map(function (t) { return ' <span class="s1g' + (t === '防跌倒' ? ' f' : t === '高警訊' ? ' h' : '') + '">' + esc(t) + '</span>'; }).join('') : '') + '</h2><div class="note">' + esc(c.ing) + '｜' + esc(c.atc) + '</div>' +
      (packs ? '<div class="packs">' + packs + (s1 || s1no ? avoid : '') + '</div>' : '') +
      (!c.active ? '<div class="msg err">此品項已於藥品手冊停用</div>' : '') +
      (c.byStaff ? '<div class="msg info">本品由醫護人員給藥' + (s1 ? '，請說明給藥後注意事項。' : '：不顯示自行使用的用法、漏服、保存說明；請說明給藥後注意事項。') + '</div>' : '') + (s1 ? s1.top : s1no) + pick + (s1 ? s1.staff : staffBox) + tb +
      (s1 ? dvHtml + s1.rows : fields || dvHtml ? dvHtml + fields : s1no ? '' : '<div class="msg info">' + (c.injNameOnly ? '本品項內容尚未核對，請依藥師說明。' : '此品項尚無已審定內容。請依仿單與醫囑說明，並可於控制台補寫。') + '</div>') +
      (c.filtered && !s1 ? '<p class="note">已隱藏 ' + c.filtered + ' 句與本品途徑不符或屬審稿註記之類別文字（內容稽核分頁可查）。</p>' : '') +
      say + (s1 ? '<p class="note">內容由工作表1 自動帶入，文字照原樣顯示，不代表已簽核；只給人員看，不會印給病人。本平台不做交互作用檢查。</p>' : '<p class="note">內容依藥品類別（ATC）沿用；尚未審定的內容僅供人員參考，不會出現在病人版摘要。本平台不做交互作用檢查。</p>');
  }
  function showCard(code) {
    var m = modal('<div class="empty">載入用藥重點…</div>');
    loadCard(code).then(function (c) { m.body.innerHTML = cardHtml(c); s1Watch(code, c, function (k) { if (document.body.contains(m.body)) m.body.innerHTML = cardHtml(k); }); }).catch(function (e) { m.body.innerHTML = '<div class="msg err">' + esc(e.message) + '</div>'; });
  }

  /* ---------- 首頁（v2.4 U6：7 區塊，依「可不可用 → 馬上開始 → 有沒有漏 → 續上次 → 有沒有效 → 可不可信」排列） ---------- */
  function statusBar(b) {
    var h = b.health || { level: 'ok', problems: [], stats: {} };
    var st = h.stats || {};
    var ok = '藥品 ' + (st.drugs || 0) + ' 項（' + (st.liveCards || 0) + ' 項品項層已簽核）｜疾病包 ' + (st.packsLive || 0) + '／' + (st.packsTotal || 0) + ' 上線｜最後彙總 ' + (h.lastRun || '尚未執行');
    if (h.level === 'ok') return ''; // v2.5 U12：正常時不佔首頁上方，狀態移到頁尾
    return '<div class="statusbar ' + esc(h.level) + '" role="status">' + (h.level === 'ok' ? '<b>系統正常</b>　' + esc(ok) :
      h.problems.map(function (p) { return '<div><b>' + (p.level === 'bad' ? '無法使用' : '注意') + '</b>　' + esc(p.text) + (p.fix ? '<div class="note">修復：' + esc(p.fix) + '</div>' : '') + '</div>'; }).join('') +
      '<div class="note">' + esc(ok) + '</div>') + '</div>';
  }
  /* v5.17：工作表1 自動更新的狀況，只有管理者看得到。沒有換新時寫原因，確定是刻意刪減才按改用 */
  function s1Adm(b, top) {
    var s = b.health && b.health.s1; if (!s) return ''; var bad = !!(s.hold || s.kept.length || s.late); if (bad !== top) return ''; var K = { up: '換新', hold: '沿用上一版', keep: '單項沿用', ok: '恢復', acc: '管理者改用' };
    return '<details class="card s1adm"' + (bad ? ' open' : '') + '><summary><b>工作表1 自動更新</b>　' + (s.hold ? '沿用上一版' : s.kept.length ? s.kept.length + ' 列沿用上一版' : s.late ? '太久沒讀' : '正常') + '<span class="note">　最後讀到 ' + esc(s.chk || '還沒有') + '</span></summary>' +
      '<p>重點卡現在用的是 ' + esc(s.at || '—') + ' 換上的內容。程式每小時讀一次工作表1，只讀不寫，不用 AI。</p>' +
      (s.hold ? '<div class="msg warn"><b>沒有換新的原因</b>　' + esc(s.hold.m) + '<br>從 ' + esc(String(s.hold.t).slice(0, 16).replace('T', ' ')) + ' 開始，已經試了 ' + s.hold.n + ' 次。工作表1 補回後會自己恢復。</div>' : '') +
      (s.kept.length ? '<p><b>整列空白、沿用上一版的品項</b></p><ul>' + s.kept.slice(0, 60).map(function (x) { return '<li>' + esc(x[0]) + '　' + esc(x[1]) + '　<span class="note">' + esc(x[2]) + ' 的內容</span></li>'; }).join('') + '</ul>' + (s.kept.length > 60 ? '<p class="note">另有 ' + (s.kept.length - 60) + ' 列沒有列出。</p>' : '') : '') +
      (s.hold && s.hold.k !== 'read' || s.kept.length ? '<p><button type="button" class="btn ghost" id="s1acc">改用工作表1 現在的內容</button></p><p class="note">只有手冊團隊確定是刻意刪減或清空時才按；按了以後，空白的欄位會顯示「還沒寫」。</p>' : '') +
      '<p class="note">哪些情形會沿用上一版：讀不到、品項或有字的格少於上次的 ' + esc(s.min) + '%、任一欄少一半以上，整份不換；單一品項整列空白，只有那一項不換。' + (s.mail ? '沒有換新時會寄信給管理者。' : '通知只寫在這裡，沒有寄信；要寄信請在控制台「設定」填「管理者通知Email」。') + '</p>' +
      (s.his.length ? '<details class="s1m"><summary>最近 ' + s.his.length + ' 次變動</summary><ul>' + s.his.map(function (x) { return '<li>' + esc(x.t) + '　<b>' + esc(K[x.k] || x.k) + '</b>　' + esc(x.m) + '</li>'; }).join('') + '</ul></details>' : '') + '</details>';
  }
  function s1AdmBind(view) {
    var b = $('#s1acc', view); if (!b) return; b.addEventListener('click', function () {
      var s = S.boot.health.s1; ask('手冊團隊確定工作表1 是刻意刪減或清空嗎？按下後，重點卡會改用工作表1 現在的內容，空白的欄位會顯示「還沒寫」。', '確定改用', '先不要').then(function (y) {
        if (!y) return; b.disabled = true; api('s1.accept', { sig: s.sig, m: s.hold ? s.hold.m : '' }).then(function (r) { S.boot.health.s1 = r; S.boot.health.problems = S.boot.health.problems.filter(function (p) { return !/^工作表1 /.test(p.text); }); if (!S.boot.health.problems.length) S.boot.health.level = 'ok'; S.cards = {}; toast('已改用工作表1 現在的內容'); route(); }).catch(function (e) { b.disabled = false; toast(e.message || '沒有改成，請再試一次', 'err'); });
      });
    });
  }
  function taskItemHtml(kind, x) {
    var c = x.ctx || {};
    var bits = [];
    if (c.drugs && c.drugs.length) bits.push('藥品：' + c.drugs.join('、'));
    if (c.behaviors && c.behaviors.length) bits.push('上次發現：' + c.behaviors.join('、') + (c.intervention ? '（' + c.intervention + '）' : ''));
    if (c.teachback) bits.push('教回：' + c.teachback);
    return '<li><span class="' + (x.overdue ? 'overdue' : '') + '">' + esc(kind === 'fu' ? x.due : x.sent) + '</span>　' + (kind === 'fu' ? '追蹤' : '轉介') + '　' +
      esc(x.packName) + '　' + whoTxt(x) + (kind === 'ref' && x.days > 7 ? ' <span class="tag bad">超過 7 天</span>' : '') +
      (bits.length ? '<div class="note">' + esc(bits.join('｜')) + '</div>' : '') + '</li>';
  }
  function viewHome(view) {
    var b = S.boot;
    var st = (b.health && b.health.stats) || {};
    // v2.5 U12：首頁依「馬上開始 → 有沒有漏 → 續上次 → 有沒有被計入 → 可不可信」排列；系統正常時狀態只在頁尾
    var hh = b.health || { stats: {} };
    view.innerHTML = statusBar(b) + s1Adm(b, true) +
      '<div class="card hero"><label class="f" for="hq">輸入病歷號、藥名、成分、院內藥品代碼或疾病，按 Enter 開始</label>' +
      '<div class="inline"><input type="search" id="hq" autocomplete="off" spellcheck="false" placeholder="例：A1234567、Symbicort、metformin、糖尿病">' +
      (v46() ? '<button type="button" class="btn" id="hquick">快速記錄</button><button type="button" class="btn ghost" id="hfull">完整照護</button>' : '<button type="button" class="btn ghost" id="hfree">不選藥直接記錄</button>') + '</div>' +
      '<div id="hqres"></div><div id="hfreq" class="quick"></div></div>' +
      '<div class="card"><h2>今日要做</h2><div id="htasks" class="sk"><div class="skel"></div><div class="skel"></div></div></div>' +
      '<div class="card"><h2>近 7 日我照護的病人</h2><div id="hrecent" class="sk"><div class="skel"></div><div class="skel"></div></div></div>' +
      '<div class="card"><h2>本月我的成效</h2><div id="hmonth" class="sk"><div class="skel"></div></div></div>' + s1Adm(b, false) +
      '<div class="status note" id="hstatus">' + v46Upd(hh.lastRun) + '（已排除測試病歷號）' + (b.settings.showDrafts ? '｜<span class="tag">人員端顯示尚未審定內容</span>' : '') +
      '｜本平台不做交互作用檢查，個別處方審查請用醫令系統<span class="ver foot-ver">版本 後端 ' + esc(b.settings.version) + '／前端 ' + FRONT_VER + '</span></div>';
    s1AdmBind(view);
    var q = $('#hq');
    q.focus();
    if ($('#hfree')) $('#hfree').addEventListener('click', function () { startRecord({ entry: '面向' }); });
    if ($('#hquick')) { $('#hquick').addEventListener('click', function () { careOn() ? careGo({ full: false }) : v46Start('QUICK'); }); $('#hfull').addEventListener('click', function () { careOn() ? careGo({ full: true }) : v46Start('FULL'); }); }
    var run = function () {
      var v = q.value.trim(), out = $('#hqres');
      if (!v) { out.innerHTML = ''; return; }
      var html = '';
      if (MRN_RE.test(v) && /\d{4,}/.test(v)) {
        html += '<div class="group-label">病人</div><div class="dres"><div class="dmain"><b>病歷號 ' + esc(v) + '</b><div class="note">查詢會留存稽核紀錄</div></div>' +
          '<button type="button" class="btn small ghost" data-mrn-hist>查歷史</button><button type="button" class="btn small" data-mrn-new>新增紀錄</button></div>';
      }
      var ds = searchDrugs(v, 8);
      if (ds.length) html += '<div class="group-label">藥品</div>' + ds.map(function (d) { return drugRowHtml(d, '開始指導'); }).join('');
      var ps = b.packs.filter(function (p) { return (p.name + p.code).toLowerCase().indexOf(v.toLowerCase()) >= 0; }).slice(0, 4);
      if (ps.length) html += '<div class="group-label">照護面向</div>' + ps.map(function (p) {
        return '<div class="dres"><div class="dmain"><b>' + esc(p.name) + '</b><div class="note">照護面向</div></div><button type="button" class="btn small" data-pk="' + esc(p.code) + '">開始紀錄</button></div>';
      }).join('');
      out.innerHTML = html || emptySearchHtml(v);
    };
    q.addEventListener('input', run);
    q.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter') return;
      var first = $('#hqres button', view);
      if (first) first.click();
    });
    $('#hqres').addEventListener('click', function (e) {
      var t = e.target.closest('button');
      if (!t) return;
      var v = q.value.trim();
      if (t.hasAttribute('data-mrn-hist')) { S.histMrn = v; go('history'); }
      else if (careOn() && t.hasAttribute('data-mrn-new')) careGo({ mrn: v });
      else if (careOn() && t.getAttribute('data-pick')) careGo({ drugs: [t.getAttribute('data-pick')] });
      else if (t.hasAttribute('data-mrn-new')) startRecord({ mrn: v, entry: '病人' });
      else if (t.getAttribute('data-pick')) startRecord({ drugs: [t.getAttribute('data-pick')], entry: '藥' });
      else if (t.getAttribute('data-pk')) startRecord({ pack: t.getAttribute('data-pk'), entry: '面向' });
    });
    // v3.4 W60：回到首頁先用 2 分鐘內的上次資料立即顯示，背景再更新（不再停在灰框）
    var homeGen = S.gen, homeP = vapi('home').then(function (h) { S.homeCache = { at: Date.now(), h: h }; return h; });
    var useCache = S.homeCache && Date.now() - S.homeCache.at < 120000 ? Promise.resolve(S.homeCache.h) : homeP;
    if (useCache !== homeP) homeP.then(function () { if (S.gen === homeGen && currentView() === 'home') { S.homeCache.at = Date.now(); } });
    useCache.then(function (h) {
      var t = h.tasks || { followups: [], referrals: [] };
      S.tasks = t; setTaskBadge(t);
      var fx = h.behaviorsFixed || { found: 0, fixed: 0, checked: 0 };
      $('#hmonth').className = '';
      $('#hmonth').innerHTML = '<div class="kpis"><div><b>' + h.month.records + '</b><span>指導人次</span></div>' +
        '<div><b>' + fx.fixed + '</b><span>不當用藥行為已修正（本月發現 ' + fx.found + '）</span></div>' +
        '<div><b>' + (fx.checked ? Math.round(fx.fixed / fx.checked * 100) + '%' : '—') + '</b><span>追蹤改善率（' + fx.fixed + '／' + fx.checked + '）</span></div></div>' +
        '<div class="note">裝置技巧評估 ' + h.month.devices + ' 次，首次通過率 ' + (h.month.passRate === null ? '—' : h.month.passRate + '%') + '（' + h.month.judged + ' 次可判定）；已排除測試病歷號</div>' +
        '<div class="actions-bar"><a class="btn small ghost" href="#dashboard">看儀表板</a></div>';
      $('#hrecent').className = '';
      var hrec = v46() ? h.recent.filter(function (r) { return !r.test || S.v46test; }) : h.recent; // v4.6 MC46-03
      $('#hrecent').innerHTML = hrec.length ? hrec.map(function (r, i) {
        return '<div class="dres' + (i >= 5 ? ' more hidden' : '') + '"><div class="dmain"><b>' + whoTxt(r) + '</b>' + (r.res ? ' <span class="tag bad">殘存 ' + r.res + '</span>' : '') + (r.test ? ' <span class="tag">測試</span>' : '') + '　' + esc(r.packName) + ' <span class="note">' + esc(r.time) + '</span>' +
          (r.drugs.length ? '<div class="note">' + esc(r.drugs.map(function (d) { return d.brand; }).join('、')) + '</div>' : '') + '</div>' +
          '<button type="button" class="btn small ghost" data-sum="' + esc(r.recordId) + '">摘要</button>' +
          (r.drugs.length ? '<button type="button" class="btn small" data-again="' + esc(r.recordId) + '">同藥再指導</button>' : '') + '</div>';
      }).join('') + (hrec.length > 5 ? '<div class="actions-bar left"><button type="button" class="btn small ghost" id="hrecentMore">顯示全部 ' + hrec.length + ' 位</button></div>' : '') : '<div class="empty">近 7 日沒有紀錄</div>';
      if ($('#hrecentMore')) $('#hrecentMore').addEventListener('click', function () { $$('#hrecent .more').forEach(function (x) { x.classList.remove('hidden'); }); this.remove(); });
      $$('[data-sum]', $('#hrecent')).forEach(function (bt) {
        bt.addEventListener('click', function () { api('summary', { recordId: bt.getAttribute('data-sum') }).then(showSummary).catch(function (e) { toast(e.message, 'err'); }); });
      });
      $$('[data-again]', $('#hrecent')).forEach(function (bt) {
        bt.addEventListener('click', function () {
          var r = h.recent.filter(function (x) { return x.recordId === bt.getAttribute('data-again'); })[0];
          startRecord({ drugs: r.drugs.map(function (d) { return d.code; }).filter(function (c) { return S.drugIdx[c]; }), pack: packLive(r.pack) ? r.pack : '', entry: '藥' });
        });
      });
      $('#hfreq').className = '';
      $('#hfreq').innerHTML = (h.topDrugs.length || h.topPacks.length ? '<div class="group-label">我常用（近 30 日，一點即開始）</div>' : '') + (h.topDrugs.length ? '<div class="chips">' + h.topDrugs.slice(0, 6).map(function (d) {
        return '<button type="button" class="chip" data-fd="' + esc(d.code) + '">' + esc(d.brand) + ' <span class="note">' + d.n + '</span></button>';
      }).join('') + '</div>' : '') + (h.topPacks.length ? '<div class="chips">' + h.topPacks.map(function (p) {
        return '<button type="button" class="chip pk" data-fp="' + esc(p.code) + '">' + esc(p.name) + ' <span class="note">' + p.n + '</span></button>';
      }).join('') + '</div>' : '');
      $$('[data-fd]', $('#hfreq')).forEach(function (bt) { bt.addEventListener('click', function () { startRecord({ drugs: [bt.getAttribute('data-fd')], entry: '藥' }); }); });
      $$('[data-fp]', $('#hfreq')).forEach(function (bt) { bt.addEventListener('click', function () { startRecord({ pack: bt.getAttribute('data-fp'), entry: '面向' }); }); });
      var tf = v46() ? v46Fus(t).filter(function (f) { return f.mode !== 'VISIT'; }) : t.followups, tr = v46() ? v46Refs(t) : t.referrals; // v4.6 D07：首頁只列主動聯絡
      var nVisit = v46() ? v46Fus(t).filter(function (f) { return f.mode === 'VISIT'; }).length : 0;
      var items = tf.filter(function (f) { return f.due <= today(); }).map(function (f) { return taskItemHtml('fu', f); })
        .concat(tr.map(function (x) { return taskItemHtml('ref', x); }));
      var td0 = today(), wk0 = ymdAdd(td0, 7);
      var nOver = tf.filter(function (f) { return f.overdue || f.due < td0; }).length, nToday = tf.filter(function (f) { return !f.overdue && f.due === td0; }).length,
        nWeek = tf.filter(function (f) { return f.due > td0 && f.due <= wk0; }).length;
      $('#htasks').className = '';
      $('#htasks').innerHTML = '<a class="kpis tlink" href="#tasks"><div><b class="' + (nOver ? 'overdue' : '') + '">' + nOver + '</b><span>' + (v46() ? '主動聯絡逾期' : '逾期追蹤') + '</span></div><div><b>' + (nToday + tr.length) + '</b><span>' + (v46() ? '今天要聯絡＋待受理轉介' : '今天到期＋待受理轉介') + '</span></div>' +
        (v46() ? '<div><b>' + nVisit + '</b><span>等病人回診（不算逾期）</span></div></a>' : '<div><b>' + nWeek + '</b><span>7 天內到期</span></div></a>') + (items.length ? '<ul class="tl">' + items.slice(0, 5).join('') + '</ul>' +
        '<div class="actions-bar"><a class="btn small ghost" href="#tasks">全部待辦（' + items.length + '）</a></div>' : '<div class="empty">今日沒有到期待辦</div>');
    }).catch(function (e) {
      ['#htasks', '#hrecent', '#hmonth', '#hfreq'].forEach(function (id) { var el = $(id); if (el) { el.className = ''; el.innerHTML = '<div class="msg err">' + esc(e.message) + '</div>'; } });
    });
  }
  /** v2.4 U1：空結果說明（查無／資料未匯入） */
  function emptySearchHtml(v) {
    if (!(S.boot.drugs || []).length) return '<div class="msg err">藥品資料尚未匯入，藥品搜尋暫停。請通知管理者（首頁狀態條有修復步驟）。</div>';
    return '<div class="empty">查無「' + esc(v) + '」：請確認拼字、改用成分或院內藥品代碼；病歷號需 4 位以上數字。已停用品項不會出現。' + (S.injHidden ? '另有 ' + S.injHidden + ' 項注射劑符合，依藥劑科設定暫不納入搜尋（自行注射筆型不受影響）。' : '') + '</div>';
  }

  function startRecord(pre) {
    pre = pre || {};
    // v5.9：記錄只留一個入口，更正舊紀錄、非用藥問題也在新版記錄頁
    if (careOn() && !pre.__old) { careGo(carePre(pre)); return; }
    if (draftNode && S.dirty && !pre.__ok) { ask('目前有未送出的紀錄，是否放棄並開始新的紀錄？', '放棄並開始新的').then(function (yes) { if (yes) startRecord(Object.assign({}, pre || {}, { __ok: true })); else go('record'); }); return; }
    delete pre.__ok; delete pre.__old;
    draftNode = null; S.dirty = false;
    S.prefill = pre || {};
    go('record');
  }

  /* ---------- 新增紀錄 ---------- */
  function viewRecord(view) {
    if (draftNode) { view.appendChild(draftNode); return; }
    var b = S.boot;
    var pre = S.prefill || {};
    S.prefill = null;
    var groups = {};
    b.packs.forEach(function (p) { var g = b.v38 && p.code === 'OTHER' ? '其他' : p.cat; (groups[g] = groups[g] || []).push(p); });
    if (groups['其他']) { var go = groups['其他']; delete groups['其他']; groups['其他'] = go; } // v3.8 A07：非用藥問題置底
    var packOpts = '<option value="">請選擇</option>' + Object.keys(groups).filter(function (g) { return !b.v38 || groups[g].some(function (p) { return !v38IsMod(p.code); }); }).map(function (g) {
      return '<optgroup label="' + esc(g) + '">' + groups[g].map(function (p) {
        if (b.v38 && v38IsMod(p.code)) return ''; // v3.8 A03：主題模組另立欄
        return '<option value="' + esc(p.code) + '">' + esc(p.name) + (p.status === '過渡沿用' || p.status === '可記錄' ? (b.v38 ? '・複審中' : '・內容審查中') : '') + '</option>';
      }).join('') + '</optgroup>';
    }).join('');
    var opt = function (type) { return codes(type).map(function (c) { return '<option value="' + esc(c.code) + '">' + esc(c.text) + '</option>'; }).join(''); };
    var roleOpts = codes('職類').filter(function (c) { return c.code !== 'EXT'; }).map(function (c) { return '<option value="' + esc(c.code) + '">' + esc(c.text) + '</option>'; }).join('');
    var issueGroups = {};
    codes('發現問題').forEach(function (c) { (issueGroups[c.group] = issueGroups[c.group] || []).push(c); });
    var f = document.createElement('form');
    f.id = 'recForm';
    f.autocomplete = 'off';
    f.setAttribute('data-entry', pre.entry || '面向');
    f.innerHTML =
      '<div class="progress" id="prog" aria-label="填寫進度（點選跳到該段）"><span data-step="1" data-label="病人" role="button" tabindex="0">病人</span><span data-step="2" data-label="藥品與技巧" role="button" tabindex="0">藥品與技巧</span><span data-step="3" data-label="行為與後續" role="button" tabindex="0">行為與後續</span></div>' +
      '<div class="card" data-sec="1"><h2>病人</h2><div class="row two">' +
      '<div data-field="mrn"><label class="f">病歷號 <span class="req">*</span></label><div class="inline"><input type="text" name="mrn" maxlength="20" autocomplete="off" spellcheck="false">' +
      '<button type="button" class="btn small ghost" id="lastBtn" title="查詢此病人過去的指導結果（留存稽核）">上次指導</button></div><div id="lastNote"></div></div>' +
      '<div data-field="source"><label class="f">病人來源 <span class="req">*</span> <span class="auto hidden" id="srcAuto">沿用上次</span></label><select name="source"><option value="">請選擇</option>' + opt('病人來源') + '</select></div></div>' +
      // v3.2：病房（住院／出院前必填「病房碼/科別」；門急診選填科別）。拆解規則同 PCNE；床號不保存
      '<div data-field="ward" id="wardBox" class="hidden"><label class="f"><span id="wardLbl">病房</span> <span class="req" id="wardReq">*</span> <span class="auto hidden" id="wardAuto">沿用上次</span></label>' +
        '<input type="text" name="ward" maxlength="40" list="wardList" autocomplete="off" spellcheck="false"><datalist id="wardList"></datalist>' +
        '<div class="hint" id="wardHint"></div></div>' +
      (b.settings.branches.length ? '<label class="f">分院</label><select name="branch"><option value="">（本院）</option>' +
        b.settings.branches.map(function (x) { return '<option>' + esc(x) + '</option>'; }).join('') + '</select>' : '') +
      // v3.0 F-6／F-7：年齡（只存歲數）；≥65 歲才問長期用藥品項數；同病人待辦追蹤（回診時追問）
      '<div class="row two"><div data-field="age"><label class="f">年齡 <span class="req">*</span> <span class="auto hidden" id="ageAuto"></span></label><input type="number" name="age" min="0" max="120" inputmode="numeric" class="kv">' +
        '<div class="hint">只存歲數，不存生日；≥65 歲自動納入高齡照護，不需勾選。</div></div>' +
      '<div data-field="poly" id="polyBox" class="hidden"><label class="f">長期用藥品項數 <span class="req">*</span></label><div class="chips">' +
        codes('用藥品項數').map(function (c) { return chip('poly', c.code, c.text, false, 'radio'); }).join('') + '</div>' +
        '<div class="hint">以雲端藥歷或藥袋所見為準，含外院處方；不含短期用藥（如 7 天內抗生素、止痛藥）。</div></div></div>' +
      '<div id="visitBox"></div></div>' +

      '<div class="card" data-sec="2"><h2>本次指導的藥品</h2>' +
      '<input type="search" name="dq" aria-label="搜尋本次指導的藥品" placeholder="輸入藥名、成分、院內藥品代碼或簡碼（至少 2 字）" autocomplete="off" spellcheck="false">' +
      '<div id="dqres" class="dqres"></div><div id="drugList" class="druglist"><div class="note">未選藥品時可直接依面向題目紀錄</div></div>' +
      '<div id="avoidNote"></div><div id="v41Rules"></div></div>' +

      '<div class="card hidden" id="devCard" data-sec="2"><h2>裝置技巧評估</h2><div class="note">逐項觀察病人（或照顧者）實際操作：做到／沒做到／未評估。標 <b class="crit">關鍵</b> 者沒做到即判未通過。</div><div id="devList"></div></div>' +

      '<div class="card" data-sec="2"><h2>疾病別與建議說法</h2>' +
      '<div data-field="pack"><label class="f">本次主要疾病 <span class="req">*</span></label><select name="pack">' + packOpts + '</select></div>' +
      '<div id="packNote"></div><div id="packAlt"></div><div id="packMulti"></div><div id="v41Box"></div>' +
      '<details class="sub"><summary>同時照護的其他疾病</summary><div class="chips" id="packs2"></div></details>' +
      '<div class="row two"><div><label class="f">問題分類</label><select name="cat"><option value="">全部</option></select></div>' +
      '<div class="hidden" id="stageBox"><label class="f">照護階段</label><select name="stage"><option value="">全部</option></select></div>' +
      '<div><label class="f">搜尋題目</label><input type="search" name="qsearch" placeholder="關鍵字或病人說法（Enter 搜尋全部面向）"></div></div>' +
      '<div class="chips need" id="needChips" aria-label="依需求篩選"></div>' +
      '<div class="qlist" id="qlist"><div class="empty">請先選擇本次主要疾病</div></div><div class="note" id="qpickNote"></div>' +
      '<label class="f">病人提出的問題（可空白）</label><input type="text" name="question" maxlength="500">' +
      '<div data-field="response"><label class="f">醫療人員回應 <span class="req" id="respReq">*</span><span class="note" id="respHint"></span></label>' +
      '<div class="actions-bar left"><button type="button" class="btn small ghost hidden" id="cardFill">填入用藥重點</button></div>' +
      '<div id="respParts" class="rparts"></div><textarea name="response" maxlength="5000" rows="7"></textarea><div class="note" id="respCount">0 / 5000</div></div></div>' +

      '<div class="card" data-sec="3"><h2>不當用藥行為與介入</h2><div class="note">本次發現病人實際的錯誤用藥行為才勾選；未發現則略過。</div>' +
      '<div class="chips collapsed" id="behaviors">' + codes('不當用藥行為').map(function (c, i) { return chip('behaviors', c.code, c.text).replace('class="chip"', 'class="chip' + (i >= 6 ? ' more' : '') + '"'); }).join('') + '</div>' +
      (codes('不當用藥行為').length > 6 ? '<div class="actions-bar left"><button type="button" class="btn small ghost" id="behMore">其他不當用藥行為（' + (codes('不當用藥行為').length - 6) + '）</button></div>' : '') +
      '<div id="misuseHint"></div>' +
      '<div id="ivBox" class="hidden" data-field="intervention"><label class="f">介入結果 <span class="req">*</span></label><div class="chips">' +
      codes('介入結果').map(function (c) { return chip('intervention', c.code, c.text, false, 'radio'); }).join('') + '</div></div></div>' +

      '<div class="card" data-sec="3"><h2>結果與後續</h2><div id="packHint"></div>' +
      // v3.0 F-1／F-2：藥師本次完成（三態）
      '<div data-field="tasks" id="taskWrap" class="hidden"><label class="f">藥師本次完成</label><div class="hint">這次實際做完才點「已完成」；病人沒有用該類藥、或該項與病人無關點「不適用」；時間不夠沒做保持「沒做」。不適用不計入該項完成率的分母。</div><div class="outs" id="tasks"></div></div>' +
      // v3.0 F-3：逐項教回（無教回要點之面向沿用整筆等級）
      '<div data-field="teachback"><label class="f">教回（請病人用自己的話說一次） <span class="req" id="tbReq">*</span><span class="note" id="tbHint"></span></label>' +
        '<div class="hint">以補強前、病人第一次的回答為準：不經提示說出＝答對；經提示或漏一部分＝提示後答對；說錯或說不出＝未答對。病人無法溝通但照顧者在場，由照顧者回答並勾「照顧者在場」。</div>' +
        '<div class="outs" id="tbItems"></div>' +
        '<div id="tbWhole" class="hidden"><div class="chips">' + codes('教回結果').filter(function (c) { return c.code !== 'NA'; }).map(function (c) { return chip('firstTb', c.code, c.text, false, 'radio'); }).join('') + '</div></div>' +
        '<div class="toggle"><input type="checkbox" name="tbNA" id="tbNA"><label for="tbNA">病人與照顧者皆無法應答（意識、語言、年齡）</label></div>' +
        '<div id="tbxBox" class="hidden sub-q" data-field="tbExcept"><label class="f">高警訊藥品無法教回的理由 <span class="req">*</span></label><select name="tbExcept"><option value="">請選擇</option><option value="CG">照顧者代為教回</option><option value="LC">語言或認知障礙</option><option value="RUSH">急診或趕時間出院</option></select></div>' +
        '<div id="tbAfter" class="hidden sub-q"><label class="f">重新說明後的結果 <span class="req">*</span><span class="note">（首次未全部答對時，補強後再請病人說一次）</span></label><div class="chips">' +
        codes('教回結果').filter(function (c) { return c.code !== 'NA'; }).map(function (c) { return chip('teachback', c.code, c.text, false, 'radio'); }).join('') + '</div></div></div>' +
      '<div id="tbPrompts"></div>' +
      '<div data-field="actions"><label class="f">病人回家要做 <span class="req">*</span></label><div class="hint">只選這次有談到、病人也同意去做的，建議不超過 3 項。病人拒絕，或只是單一問題諮詢，選「本次不設定」。</div><div id="actions"><span class="note">請先選擇本次主要疾病</span></div></div>' +
      '<div class="toggle"><input type="checkbox" name="caregiver" id="cg"><label for="cg">照顧者在場</label></div><div class="hint">照顧者全程在場且一起接受指導才勾；只是陪同、未參與不勾。</div>' +
      '<div data-field="coverage" id="covWrap"><label class="f">本次另外完成</label><div class="chips" id="covBox"></div></div>' +
      (b.user && (supVisible() || isLearner()) ? '<div data-field="supervision"><label class="f">督導方式' + (isUgy() ? ' <span class="req">*</span>' : '') + ' <span class="note">（學員紀錄；預設沿用上次）</span></label><div class="chips">' +
        codes('督導方式').filter(function (c) { return !isUgy() || c.code !== 'IND'; }).map(function (c) { return chip('supervision', c.code, c.text, c.code === (S.lastSup && (!isUgy() || S.lastSup !== 'IND') ? S.lastSup : (isUgy() ? 'PRES' : 'IND')), 'radio'); }).join('') + '</div></div>' +
        (isLearner() ? '<div data-field="supervisor"><label class="f">督導教師' + (isUgy() ? ' <span class="req">*</span>' : '') + '</label><select name="supervisor"><option value="">' + (isUgy() ? '請選擇' : '（獨立執行可不填）') + '</option>' +
          (b.supervisors || []).map(function (x) { return '<option value="' + esc(x.pid) + '"' + (x.pid === S.lastSupT ? ' selected' : '') + '>' + esc(x.name) + (x.teacher ? '（臨床教師）' : '') + '</option>'; }).join('') + '</select></div>' : '') : '') +
      // v3.0 F-4：追蹤預設回診時追問
      '<div data-field="fu"><label class="f">追蹤 <span class="auto hidden" id="fuAuto">因發現不當用藥行為，已改為需追蹤</span></label><div class="chips" id="fuModes">' +
        chip('fuMode', 'VISIT', '回診時追問', false, 'radio') + chip('fuMode', 'TEL', '電話追蹤', false, 'radio') + chip('fuMode', 'NONE', '本次不追蹤', false, 'radio') + '</div>' +
        '<div class="hint">有設定「病人回家要做」或發現用藥問題，就保留「回診時追問」：同一病人下次回診建立紀錄時，系統會先跳出這幾題請您順便問。病人不會回本院才改電話或選理由。</div>' +
        '<input type="checkbox" name="needFu" id="nf" class="hidden" tabindex="-1" aria-hidden="true"></div>' +
      '<div class="row two" id="fuBox" style="display:none"><div><label class="f">幾天後追蹤</label><input type="number" name="fuDays" min="1" max="365" value="14"></div>' +
      '<div><label class="f">追蹤職類</label><select name="fuRole">' + roleOpts + '</select></div></div>' +
      '<div id="haBox" class="msg warn hidden" role="status"></div><div id="w06Box" class="msg info hidden" role="status"></div>' +
      '<div id="noFuBox" class="hidden" data-field="noFuReason"><label class="f">本次不追蹤的理由 <span class="req" id="noFuReq">*</span></label><select name="noFuReason"><option value="">請選擇</option>' + opt('未追蹤理由') + '</select></div>' +
      '<div class="note hidden" id="nextCheck"></div>' +
      '<div class="toggle"><input type="checkbox" name="needRef" id="nr"><label for="nr">建立轉介待辦</label></div><div class="hint">問題需要其他職類或醫師處理才建；已當場口頭告知醫師並處理完，不建轉介，記在「介入結果」。</div>' +
      '<div id="refBox" style="display:none" data-field="refRoles"><label class="f">轉介給（可多選）</label><div class="chips">' +
      codes('職類').map(function (c) { return chip('refRoles', c.code, c.text); }).join('') + '</div></div></div>' +
      '<details class="card opt" id="optWhole"><summary><h2>全人評估</h2><span class="opt-tag">選填</span><span class="opt-done hidden" id="wholeDone"></span>' +
        '<div class="opt-hint">多為勾選；勾了跨職類需求會自動建立轉介</div></summary><label class="f">發現問題（可複選）</label>' +
      Object.keys(issueGroups).map(function (g) {
        return '<div class="group-label">' + esc(g) + '</div><div class="chips">' + issueGroups[g].map(function (c) { return chip('issues', c.code, c.text); }).join('') + '</div>';
      }).join('') +
      '<label class="f">跨職類照護需求（可複選）</label><div class="chips">' +
      codes('職類').map(function (c) { return chip('needs', c.code, c.text); }).join('') + '</div>' +
      '<div id="kvBox" class="hidden"><label class="f" id="kvLabel"></label><div class="inline"><input type="number" name="keyValue" inputmode="decimal" class="kv"><span class="note" id="kvUnit"></span></div>' +
        '<div class="note">病人或家屬自述，選填；追蹤時再問一次可看出變化</div></div>' +
      '<label class="f">全人照護建議</label><textarea name="advice" maxlength="2000" rows="3"></textarea></details>' +

      '<details class="card opt" id="optFeedback"><summary><h2>病人回饋</h2><span class="opt-tag">選填</span><span class="opt-done hidden" id="fbDone"></span>' +
        '<div class="opt-hint">' + codes('滿意度題目').length + ' 題，點數字即可；可把畫面交給病人或家屬自己點</div></summary>' +
      '<div class="fb-intro">依今天的感受點選分數，沒有標準答案。<br>1 分＝完全沒有，10 分＝完全做到。</div>' +
      codes('滿意度題目').map(function (c, i) {
        var k = 's' + (i + 1);
        return '<fieldset class="scale10" data-k="' + k + '"><legend><span class="qn">' + (i + 1) + '</span>' + esc(c.text) +
          '<span class="picked" aria-live="polite"></span></legend><div class="opts">' +
          [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(function (n) {
            return '<label class="sc' + n + '"><input type="radio" name="' + k + '" value="' + n + '" aria-label="' + n + ' 分">' + n + '</label>';
          }).join('') + '</div><div class="ends"><span>1 完全沒有</span><span>10 完全做到</span></div></fieldset>';
      }).join('') +
      '<div class="note">再點一次已選的分數可取消。</div></details>' +

      '<div class="sticky-submit"><div id="formMsg" aria-live="polite"></div><div class="actions-bar">' +
      '<button type="button" class="btn ghost" id="resetBtn">清空重填</button>' +
      '<button type="submit" class="btn" id="submitBtn">送出紀錄</button></div></div>';
    view.appendChild(f);
    draftNode = f;
    f._drugs = [];
    f._dev = {};
    bindChips(f);
    f.addEventListener('input', function () { S.dirty = true; if (!f._t0) f._t0 = Date.now(); });
    f.addEventListener('change', function () { if (!f._t0) f._t0 = Date.now(); });
    f.addEventListener('change', function () { S.dirty = true; });
    f.response.addEventListener('input', function () { $('#respCount', f).textContent = f.response.value.length + ' / 5000'; });
    f.pack.addEventListener('change', function () { f.pack.dataset.auto = ''; onPackChange(f); });
    f.cat.addEventListener('change', function () { renderQuestions(f); });
    f.stage.addEventListener('change', function () { renderQuestions(f); });
    f.qsearch.addEventListener('input', function () { renderQuestions(f); });
    $('#needChips', f).addEventListener('click', function (e) { var b = e.target.closest('[data-need]'); if (!b) return; var n = b.getAttribute('data-need'); f._need = f._need === n ? '' : n; renderQuestions(f); });
    f.qsearch.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); crossSearch(f); } });
    f.dq.addEventListener('input', function () { renderDrugSearch(f); });
    f.dq.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); var first = $('#dqres [data-pick]', f); if (first) first.click(); }
    });
    $('#dqres', f).addEventListener('click', function (e) {
      var t = e.target.closest('[data-pick]');
      if (t) { addDrug(f, t.getAttribute('data-pick')); f.dq.value = ''; renderDrugSearch(f); f.dq.focus(); }
    });
    $('#drugList', f).addEventListener('click', function (e) {
      var t = e.target.closest('button');
      if (!t) return;
      if (t.getAttribute('data-rm')) removeDrug(f, t.getAttribute('data-rm'));
      if (t.getAttribute('data-card')) showCard(t.getAttribute('data-card'));
    });
    $('#lastBtn', f).addEventListener('click', function () { lookupLast(f); });
    $('#cardFill', f).addEventListener('click', function () { fillFromCards(f); });
    f.needFu.addEventListener('change', function () { $('#fuBox', f).style.display = f.needFu.checked ? '' : 'none'; updateNextCheck(f); });
    f.age.addEventListener('input', function () { $('#ageAuto', f).classList.add('hidden'); syncAge(f); });
    f.mrn.addEventListener('change', function () { visitLookup(f); });
    f.needRef.addEventListener('change', function () {
      $('#refBox', f).style.display = f.needRef.checked ? '' : 'none';
      if (f.needRef.checked) vals(f, 'needs').forEach(function (r) { setChecked(f, 'refRoles', r, true); });
    });
    // v2.5.2 十分量表：再點已選分數即取消；選填區顯示「已填 N 項」
    var paintScale = function (k) {
      var fs = $('fieldset[data-k="' + k + '"]', f); if (!fs) return;
      var v = radio(f, k);
      $$('input', fs).forEach(function (x) { x.parentNode.classList.toggle('on', x.checked); });
      $('.picked', fs).textContent = v ? '　' + v + ' 分' : '';
    };
    var paintOpt = function () {
      var w = vals(f, 'issues').length + vals(f, 'needs').length + (f.advice.value.trim() ? 1 : 0);
      var wd = $('#wholeDone', f); wd.textContent = '已填 ' + w + ' 項'; wd.classList.toggle('hidden', !w);
      var qs = $$('fieldset.scale10', f);
      var a = qs.filter(function (fs) { return radio(f, fs.getAttribute('data-k')); }).length;
      var fd = $('#fbDone', f); fd.textContent = '已答 ' + a + '／' + qs.length; fd.classList.toggle('hidden', !a);
    };
    $$('fieldset.scale10 label', f).forEach(function (lb) {
      lb.addEventListener('mousedown', function () { lb._was = lb.firstChild.checked; });
      lb.addEventListener('touchstart', function () { lb._was = lb.firstChild.checked; }, { passive: true });
      lb.addEventListener('click', function (e) {
        var x = lb.firstChild;
        if (e.target !== x && lb._was) { e.preventDefault(); x.checked = false; lb._was = false; paintScale(x.name); paintOpt(); S.dirty = true; }
      });
    });
    f.advice.addEventListener('input', paintOpt);
    f.addEventListener('change', function (e) {
      var n = e.target.name;
      if (n === 'coverage') e.target.dataset.touched = '1';
      if (n === 'firstTb' || n === 'tbNA' || /^tb_/.test(n || '')) { syncTb(f, true); haApply(f); }
      if (n === 'fuMode') setFuMode(f, e.target.value, true);
      if (n === 'rf' || /^l1_/.test(n || '')) syncV41(f);
      if (/^task_/.test(n || '')) { e.target.closest('.orow') && e.target.closest('.orow').classList.remove('autoset'); autoCoverage(f); }
      if (n === 'actions' || n === 'issues' || n === 'caregiver' || n === 'source') autoCoverage(f);
      if (n && /^s\d+$/.test(n)) paintScale(n);
      if (n === 'issues' || n === 'needs' || /^s\d+$/.test(n || '')) paintOpt();
      if (n === 'qpick') onQuestionPick(f);
      if (n === 'packs2') { updateAvoid(f); renderV41(f); }
      if (n === 'behaviors') {
        var any = vals(f, 'behaviors').length > 0;
        $('#ivBox', f).classList.toggle('hidden', !any);
        if (any && !f.needFu.checked) { setFuMode(f, 'VISIT'); $('#fuAuto', f).classList.remove('hidden'); }
      }
      if (n === 'actions' && e.target.value === 'NOACT' && e.target.checked) {
        $$('input[name="actions"]', f).forEach(function (x) { if (x.value !== 'NOACT' && x.checked) { x.checked = false; syncChip(x); } });
      } else if (n === 'actions' && e.target.checked) setChecked(f, 'actions', 'NOACT', false);
    });
    $('#resetBtn', f).addEventListener('click', function () {
      ask('確定清空所有欄位？', '清空').then(function (yes) { if (yes) { resetDraft(); route(); } });
    });
    f.addEventListener('submit', function (e) { e.preventDefault(); submitRecord(f); });
    f.addEventListener('change', function () { updateProgress(f); });
    f.addEventListener('input', function () { updateProgress(f); });
    // v2.5 U9：進度條可點選跳段；不當用藥行為先列 6 項；題目列與檢核表儲存格整列可點
    $$('#prog [data-step]', f).forEach(function (el) {
      var go2 = function () { var sec = $('[data-sec="' + el.getAttribute('data-step') + '"]:not(.hidden)', f); if (sec) sec.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
      el.addEventListener('click', go2);
      el.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go2(); } });
    });
    if ($('#behMore', f)) $('#behMore', f).addEventListener('click', function () { $('#behaviors', f).classList.remove('collapsed'); this.remove(); });
    $('#qlist', f).addEventListener('click', function (e) {
      if (e.target.closest('[data-qall]')) { f._qAll = true; renderQuestions(f); return; }
      if (e.target.closest('[data-xs]')) { crossSearch(f); return; }
      var qt = e.target.closest('.qtext');
      if (qt) { var cb = $('input[name=qpick]', qt.closest('.qitem')); if (cb) cb.click(); }
    });
    $('#devList', f).addEventListener('click', function (e) {
      var td = e.target.closest('table.ck td');
      if (!td || e.target.tagName === 'INPUT') return;
      var rb = $('input[type=radio]', td); if (rb && !rb.checked) rb.click();
    });
    $('#packMulti', f).addEventListener('click', function (e) {
      var b3 = e.target.closest('[data-multipack]');
      if (!b3) return;
      var pv = b3.getAttribute('data-multipack'), x = $('input[name="packs2"][value="' + pv + '"]', f);
      if (x) { x.checked = !x.checked; syncChip(x); updateAvoid(f); }
      renderPackMulti(f); S.dirty = true;
    });
    $('#packAlt', f).addEventListener('click', function (e) {
      var b2 = e.target.closest('[data-altpack]');
      if (!b2) return;
      f.pack.value = b2.getAttribute('data-altpack'); f.pack.dataset.auto = ''; onPackChange(f); updateProgress(f); S.dirty = true;
    });
    f.source.addEventListener('change', function () { $('#srcAuto', f).classList.add('hidden'); if (!WARD_IN[f.source.value] && !$('#wardAuto', f).classList.contains('hidden')) { f.ward.value = ''; $('#wardAuto', f).classList.add('hidden'); } syncWard(f); });
    f.ward.addEventListener('input', function () { $('#wardAuto', f).classList.add('hidden'); syncWard(f); });
    // 預先帶入
    if (pre.mrn) f.mrn.value = pre.mrn;
    var ls = lastSource();
    if (ls && $('option[value="' + ls + '"]', f.source)) { f.source.value = ls; $('#srcAuto', f).classList.remove('hidden'); }
    if (pre.source && $('option[value="' + pre.source + '"]', f.source)) { f.source.value = pre.source; $('#srcAuto', f).classList.add('hidden'); } // v3.7 W04 入口預帶
    var lw = lastWard(); if (lw && WARD_IN[f.source.value]) { f.ward.value = lw; $('#wardAuto', f).classList.remove('hidden'); }
    syncWard(f);
    if (pre.fix) { f.response.value = '更正紀錄 ' + pre.fix + '：'; f.response.dataset.auto = ''; f.setAttribute('data-fix', pre.fix); }
    if (pre.last) { S.lastMrn = pre.mrn; S.last = pre.last; showLastNote(f); }
    else { S.last = {}; S.lastMrn = ''; }
    if (pre.pack && packLive(pre.pack)) { f.pack.value = pre.pack; onPackChange(f); }
    (pre.drugs || []).forEach(function (c) { addDrug(f, c); });
    if (pre.drugs && pre.drugs.length && pre.mrn) lookupLast(f, true);
    if (pre.mrn) visitLookup(f);
    if (!f.pack.value) { setFuMode(f, 'NONE'); haApply(f); }
    if (S.boot.v38) v38Enhance(f, pre);
    updateRequired(f);
    updateProgress(f);
    setTimeout(function () { (pre.mrn ? f.source : f.mrn).focus(); }, 0);
  }

  /** v2.4 U5：三段進度（完成打勾、缺必填顯示紅點） */
  function updateProgress(f) {
    if (f._v38) v38Sync(f);
    var r = collect(f, { data: function () { return ''; } });
    w06Apply(f);
    var miss = localCheck(r);
    syncAutoTasks(f);
    var stepOf = f._v38 ? { mrn: 1, source: 1, ward: 1, age: 1, poly: 1, visit: 1, target: 1, devices: 2, pack: 3, modules: 3, response: 3, behEval: 4, behaviors: 4, stopReason: 4, behNote: 4, ivMethods: 4, accept: 4, screen: 4,
      teachback: 5, actions: 5, intervention: 4, refRoles: 5, xrole: 5, noFuReason: 5, tbExcept: 5, advice: 5 }
      : { mrn: 1, source: 1, ward: 1, age: 1, poly: 1, visit: 1, pack: 2, response: 2, devices: 2, teachback: 3, actions: 3, intervention: 3, refRoles: 3, noFuReason: 3, tbExcept: 3, advice: 3 };
    var last = f._v38 ? 5 : 3, bad = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    miss.forEach(function (m) { bad[stepOf[m.field] || last]++; });
    $$('#prog [data-step]', f).forEach(function (el) {
      var k = el.getAttribute('data-step');
      el.className = bad[k] ? 'todo' : 'done';
      el.title = bad[k] ? '尚缺 ' + bad[k] + ' 項必填' : '已完成';
      el.textContent = el.getAttribute('data-label') + (bad[k] ? ' ' + bad[k] : '');
    });
  }
  function resetDraft() { draftNode = null; S.dirty = false; S.last = {}; S.lastMrn = ''; }

  /* --- 藥品選取 --- */
  function renderDrugSearch(f) {
    var res = searchDrugs(f.dq.value, 10).filter(function (d) { return f._drugs.indexOf(d.code) < 0; });
    $('#dqres', f).innerHTML = f.dq.value.trim().length < 2 ? '' :
      (res.length ? res.map(function (d) { return drugRowHtml(d, '加入'); }).join('') : emptySearchHtml(f.dq.value.trim()));
  }
  function addDrug(f, code) {
    var d = drug(code);
    if (!d || f._drugs.indexOf(code) >= 0) return;
    if (f._drugs.length >= 20) { toast('一次最多 20 項藥品', 'err'); return; }
    f._drugs.push(code);
    S.dirty = true;
    // 主面向自動帶入：只採「已確認」之核心對照；否則用「用藥指導（自由記錄）」；使用者手選後不再覆蓋
    var confs = d.packs.filter(function (p) { return p.slice(-1) !== '?' && packLive(p) && !v38IsMod(p); });
    if (confs.length > 1) { renderDrugs(f); return; } // v4.7 D-08：一藥多面向只置頂、不自動選定（由照護者選）
    var conf = confs[0];
    var autoMed = f.pack.dataset.auto === '1' && f.pack.value === 'MED';
    if (!f.pack.value || (autoMed && conf)) {
      var target = conf || (packLive('MED') ? 'MED' : '');
      if (target) { f.pack.value = target; f.pack.dataset.auto = '1'; onPackChange(f); }
    }
    renderDrugs(f);
  }
  /** v2.5 U9（D6）：多疾病藥品列出其他已確認面向，一點切換，避免成效歸錯面向 */
  function renderPackAlt(f) {
    var cur = f.pack.value, seen = {}, alt = [];
    f._drugs.forEach(function (c) {
      var d = drug(c);
      if (d) d.packs.forEach(function (p) { if (p.slice(-1) !== '?' && p !== cur && !seen[p] && packLive(p)) { seen[p] = 1; alt.push(p); } });
    });
    $('#packAlt', f).innerHTML = alt.length ? '<div class="note">此藥也常見於（點選切換主要面向）：</div><div class="chips">' + alt.slice(0, 6).map(function (p) {
      return '<button type="button" class="chip" data-altpack="' + esc(p) + '">' + esc(packName(p)) + '</button>';
    }).join('') + '</div>' : '';
  }
  /** v2.8 D9：藥品對應多個已確認核心面向時自動展開，選填本次照護面向（寫入合併面向，計入該面向人次） */
  function renderPackMulti(f) {
    var box = $('#packMulti', f); if (!box) return;
    var cur = f.pack.value, sel = vals(f, 'packs2'), rows = [];
    f._drugs.forEach(function (c) {
      var d = drug(c); if (!d || d.core.length < 2) return;
      var opts = d.core.filter(function (p) { return p !== cur && packLive(p) && S.boot.allPacks.some(function (x) { return x.code === p; }); });
      if (opts.length) rows.push('<div class="pm"><span class="note">' + esc(d.brand) + ' 對應多個疾病面向，本次也照護（選填，計入面向人次）：</span><span class="chips">' +
        opts.map(function (p) { return '<button type="button" class="chip' + (sel.indexOf(p) >= 0 ? ' on' : '') + '" data-multipack="' + esc(p) + '" aria-pressed="' + (sel.indexOf(p) >= 0) + '">' + esc(packName(p)) + '</button>'; }).join('') + '</span></div>');
    });
    box.innerHTML = rows.join('');
  }
  function removeDrug(f, code) {
    f._drugs = f._drugs.filter(function (c) { return c !== code; });
    delete f._dev[code];
    renderDrugs(f);
  }
  function renderDrugs(f) {
    var list = $('#drugList', f);
    list.innerHTML = f._drugs.length ? f._drugs.map(function (c) {
      var d = drug(c), last = S.last[c];
      return '<div class="dsel"><div class="dmain"><b>' + esc(d.brand) + '</b> ' + (d.ha ? '<span class="tag bad" title="院內高警訊藥品（7000-02-00006）；人員提示，不顯示於病人摘要">! 高警訊｜' + esc(d.ha) + '</span> ' : '') + '<span class="note">' + esc(c) + '｜' + esc(deviceLabel(d.device)) + '</span>' +
        (last ? '<div class="lasttag ' + (last.verdict === 'PASS' ? 'ok' : last.verdict === 'FAIL' ? 'bad' : '') + '">上次教過 ' + esc(last.date) +
          (last.verdict ? '：' + esc(VERDICT_TEXT[last.verdict] || last.verdict) : '') +
          (last.failed && last.failed.length ? '；未做到：' + esc(last.failed.join('、')) : '') + '</div>' : '') + '</div>' +
        '<button type="button" class="btn small ghost" data-card="' + esc(c) + '">用藥重點</button>' +
        '<button type="button" class="btn small ghost" data-rm="' + esc(c) + '" aria-label="移除 ' + esc(d.brand) + '">移除</button></div>';
    }).join('') : '<div class="note">未選藥品時可直接依面向題目紀錄</div>';
    if (f._drugs.length >= 2) {
      var devs = {};
      f._drugs.forEach(function (c) { var d = drug(c); if (S.boot.devices[d.device]) devs[d.device] = 1; });
      if (Object.keys(devs).length) list.innerHTML += '<div class="msg info">多項裝置併用：送出後摘要會附上已簽核之「多品項使用順序」規則。</div>';
    }
    $('#cardFill', f).classList.toggle('hidden', !f._drugs.length);
    renderPackAlt(f); renderPackMulti(f);
    renderDevices(f);
    updateAvoid(f);
    updateMisuseHint(f);
    updateTeachback(f);
    haApply(f);
    updateRequired(f);
  }
  function updateTeachback(f) {
    var box = $('#tbPrompts', f);
    if (!f._drugs.length) { box.innerHTML = ''; return; }
    Promise.all(f._drugs.slice(0, 8).map(function (c) { return loadCard(c).catch(function () { return null; }); })).then(function (cards) {
      var qs = cards.filter(function (c) { return c && c.teachback; });
      box.innerHTML = qs.length ? '<div class="msg info"><b>建議回教問句</b>：請病人用自己的話回答<ul class="hint">' +
        qs.map(function (c) { return '<li>' + esc(c.brand) + '：' + esc(c.teachback) + '</li>'; }).join('') + '</ul></div>' : '';
    });
  }
  function updateAvoid(f) {
    renderV41Rules(f);
    var packs = [f.pack.value].concat(vals(f, 'packs2')).filter(String);
    var hits = [];
    f._drugs.forEach(function (c) {
      var d = drug(c);
      d.avoid.forEach(function (p) { if (packs.indexOf(p) >= 0) hits.push(d.brand + '（' + packName(p) + '）'); });
      if (S.cards[c]) (S.cards[c].packs || []).forEach(function (m) {
        if (m.role === '應避免' && packs.indexOf(m.pack) >= 0 && m.condition) hits.push('條件：' + m.condition);
      });
    });
    $('#avoidNote', f).innerHTML = hits.length ? '<div class="msg warn">面向提示：' + esc(hits.join('、')) +
      ' 屬該面向一般「應避免或需謹慎」之藥品類別。此為靜態提示，非交互作用或個別處方審查；是否需反映醫師請依臨床判斷，並可於「發現問題」登記。</div>' : '';
  }
  function updateMisuseHint(f) {
    var box = $('#misuseHint', f);
    var pm = (S.boot.packMisuse || {})[f.pack.value];
    if (!f._drugs.length && !pm) { box.innerHTML = ''; return; }
    Promise.all(f._drugs.slice(0, 6).map(function (c) { return loadCard(c).catch(function () { return null; }); })).then(function (cards) {
      var lines = [];
      if (pm) pm.lines.slice(0, 6).forEach(function (l) { lines.push([packName(f.pack.value), l, pm.draft]); });
      cards.forEach(function (c) {
        if (!c) return;
        var m = c.fields.misuse;
        if (m) m.text.split('\n').filter(String).slice(0, 4).forEach(function (l) { lines.push([c.brand, l, m.draft]); });
        if (c.deviceDetail) c.deviceDetail.misuse.slice(0, 3).forEach(function (l) { lines.push([c.brand, l, c.deviceDetail.draft]); });
      });
      box.innerHTML = lines.length ? '<details class="sub"><summary>這些藥常見的不當用藥行為（' + lines.length + '）</summary><ul class="hint">' + lines.map(function (x) {
        var p = x[1].split('｜');
        return '<li><b>' + esc(x[0]) + '</b>：' + esc(p[0]) + (p[1] ? '<div class="note">修正說法：' + esc(p[1]) + '</div>' : '') + (x[2] ? ' <span class="tag">草稿</span>' : '') + '</li>';
      }).join('') + '</ul></details>' : '';
    });
  }

  /* --- 裝置技巧評估 --- */
  /* v2.9：條件式檢核（與後端 condEval_／applicableItems_／verdictV29_ 同規則） */
  function condEval(cond, tags, ctx) {
    var s = String(cond || '').replace(/\s+/g, '');
    if (!s || s === 'ALL') return true;
    if (!/^[!A-Z_:&|0-9]+$/.test(s)) return false;
    var ok = true;
    var v = s.split('|').some(function (g) {
      return g.split('&').every(function (t) {
        var neg = t.charAt(0) === '!'; if (neg) t = t.slice(1);
        var m = t.match(/^([AC]):([A-Z_0-9]+)$/);
        if (!m) { ok = false; return false; }
        var x = m[1] === 'A' ? tags.indexOf(m[2]) >= 0 : ctx.indexOf(m[2]) >= 0;
        return neg ? !x : x;
      });
    });
    return ok && v;
  }
  function devAttr(c) {
    var a = (S.boot.devAttrs || {})[c];
    return a ? { tags: a[0] || [], self: a[1] || 'Y', status: a[2] || '預設', params: a[3] || '', model: a[4] || '' } : { tags: [], self: 'Y', status: '預設', params: '', model: '' };
  }
  function applicable(dv, c, ctx) {
    var at = devAttr(c);
    return dv.checklist.filter(function (k) {
      if ((k.state || '上線') !== '上線') return false;
      if (at.status === '待實物' && /A:/.test(k.cond || '')) return false;
      return condEval(k.cond || 'ALL', at.tags, ctx || []);
    });
  }
  function ctxUsed(dv) {
    var u = {};
    dv.checklist.forEach(function (k) { if ((k.state || '上線') === '上線') (String(k.cond || '').match(/C:[A-Z_0-9]+/g) || []).forEach(function (m) { u[m.slice(2)] = 1; }); });
    return (S.boot.devCtx || []).filter(function (x) { return u[x[0]]; });
  }
  function renderDevices(f) {
    var box = $('#devList', f);
    var all = f._drugs.filter(function (c) { return S.boot.devices[drug(c).device]; });
    var staffOnly = all.filter(function (c) { return devAttr(c).self === 'N'; });
    var items = all.filter(function (c) { return devAttr(c).self !== 'N'; });
    $('#devCard', f).classList.toggle('hidden', !all.length);
    items.forEach(function (c) { if (!f._dev[c]) f._dev[c] = { on: true, kind: S.last[c] ? 'REVIEW' : 'FIRST', methods: ['DEMO', 'RETURN'], results: {}, errors: [], aid: 'NONE', operator: 'SELF', verdict: '', ctx: [] }; });
    var row = function (k, v, nm) {
      return '<tr><td>' + (k.critical ? '<b class="crit">關鍵</b> ' : '') + esc(k.text) + '</td>' + ['Y', 'N', 'U'].map(function (x) {
        return '<td><input type="radio" aria-label="' + esc(k.text) + ' ' + { Y: '做到', N: '沒做到', U: '未評估' }[x] + '" name="' + nm(k.id) + '" value="' + x + '" data-k="ck" data-id="' + esc(k.id) + '"' + (v === x ? ' checked' : '') + '></td>';
      }).join('') + '</tr>';
    };
    box.innerHTML = staffOnly.map(function (c) {
      return '<div class="msg info">' + esc(drug(c).brand) + '：由醫事人員操作，不建立病人裝置評估。</div>';
    }).join('') + items.map(function (c) {
      var d = drug(c), dv = S.boot.devices[d.device], st = f._dev[c], at = devAttr(c);
      var nm = function (x) { return 'dv_' + c.replace(/[^A-Za-z0-9]/g, '_') + '_' + x; };
      var its = applicable(dv, c, st.ctx), core = its.filter(function (k) { return k.layer !== 'L3'; }), l3 = its.filter(function (k) { return k.layer === 'L3'; });
      var cu = ctxUsed(dv);
      var note = at.status === '核准' && at.params ? '<div class="msg info">品項規定：' + esc(at.params) + '</div>' :
        at.status === '待實物' ? '<div class="msg warn">型號待藥師看實物確認，本次只評通用題目。</div>' :
        '<div class="note">品項數值（秒數、次數、效期）依藥袋或仿單判定。</div>';
      return '<div class="dev" data-dev="' + esc(c) + '"><div class="devh"><b>' + esc(d.brand) + '</b>　' + esc(dv.name) +
        (dv.draft ? ' <span class="tag">檢核表尚未審定，僅供參考</span>' : '') +
        '<label class="toggle inline"><input type="checkbox" data-k="on"' + (st.on ? ' checked' : '') + '>本次評估</label>' +
        '<span class="verdict" data-v></span></div>' +
        '<div class="devb' + (st.on ? '' : ' hidden') + '">' + note +
        (cu.length ? '<label class="f">本次情境（有才勾）</label><div class="chips">' + cu.map(function (x) { return chip(nm('ctx'), x[0], x[1], st.ctx.indexOf(x[0]) >= 0, 'checkbox', ' data-k="ctx"'); }).join('') + '</div>' : '') +
        '<div class="chips">' + codes('指導性質').map(function (k) { return chip(nm('kind'), k.code, k.text, st.kind === k.code, 'radio', ' data-k="kind"'); }).join('') + '</div>' +
        '<div class="chips">' + codes('指導方式').map(function (k) { return chip(nm('m'), k.code, k.text, st.methods.indexOf(k.code) >= 0, 'checkbox', ' data-k="methods"'); }).join('') + '</div>' +
        '<table class="ck"><thead><tr><th>觀察項目</th><th>做到</th><th>沒做到</th><th>未評估</th></tr></thead><tbody>' +
        core.map(function (k) { return row(k, st.results[k.id] || 'U', nm); }).join('') + '</tbody></table>' +
        (l3.length ? '<table class="ck"><thead><tr><th>安全與回教（請病人說一次）</th><th>做到</th><th>沒做到</th><th>未評估</th></tr></thead><tbody>' +
          l3.map(function (k) { return row(k, st.results[k.id] || 'U', nm); }).join('') + '</tbody></table>' : '') +
        '<div class="actions-bar left"><button type="button" class="btn small ghost" data-allY>操作題全部做到</button></div>' +
        (dv.errors.length ? '<details class="sub"><summary>觀察到的常見錯誤</summary><div class="chips">' + dv.errors.map(function (e) {
          return chip(nm('e'), e.code, e.text, st.errors.indexOf(e.code) >= 0, 'checkbox', ' data-k="errors"');
        }).join('') + '</div></details>' : '') +
        '<div class="row two"><div><label class="f">輔具</label><div class="chips">' + codes('輔具').map(function (k) { return chip(nm('aid'), k.code, k.text, st.aid === k.code, 'radio', ' data-k="aid"'); }).join('') + '</div></div>' +
        '<div><label class="f">操作者</label><div class="chips">' + codes('操作者').map(function (k) { return chip(nm('op'), k.code, k.text, st.operator === k.code, 'radio', ' data-k="operator"'); }).join('') + '</div></div></div>' +
        '<label class="f">判定（依步驟自動算出；只能改為較差）</label><select data-k="down"><option value="">依檢核結果</option><option value="PARTIAL">下修為部分通過</option><option value="FAIL">下修為未通過</option></select>' +
        '</div></div>';
    }).join('');
    $$('.dev', box).forEach(function (el) {
      var c = el.getAttribute('data-dev'), st = f._dev[c];
      $('[data-k=down]', el).value = st.verdict;
      el.addEventListener('change', function (e) {
        var k = e.target.getAttribute('data-k');
        if (!k) return;
        if (k === 'ctx') {
          st.ctx = $$('[data-k=ctx]:checked', el).map(function (x) { return x.value; });
          var ok = {}; applicable(S.boot.devices[drug(c).device], c, st.ctx).forEach(function (x) { ok[x.id] = 1; });
          Object.keys(st.results).forEach(function (id) { if (!ok[id]) delete st.results[id]; });
          S.dirty = true; renderDevices(f); updateRequired(f); return;
        }
        if (k === 'on') { st.on = e.target.checked; $('.devb', el).classList.toggle('hidden', !st.on); }
        if (k === 'kind') st.kind = e.target.value;
        if (k === 'methods') st.methods = $$('[data-k=methods]:checked', el).map(function (x) { return x.value; });
        if (k === 'errors') st.errors = $$('[data-k=errors]:checked', el).map(function (x) { return x.value; });
        if (k === 'aid') st.aid = e.target.value;
        if (k === 'operator') st.operator = e.target.value;
        if (k === 'ck') st.results[e.target.getAttribute('data-id')] = e.target.value;
        if (k === 'down') st.verdict = e.target.value;
        showVerdict(f, c, el);
        updateRequired(f);
      });
      $('[data-allY]', el).addEventListener('click', function () {
        var core = {}; applicable(S.boot.devices[drug(c).device], c, st.ctx).forEach(function (k) { if (k.layer !== 'L3') core[k.id] = 1; });
        $$('input[data-k=ck][value=Y]', el).forEach(function (x) { var id = x.getAttribute('data-id'); if (core[id]) { x.checked = true; st.results[id] = 'Y'; } });
        S.dirty = true;
        showVerdict(f, c, el);
        updateRequired(f);
      });
      showVerdict(f, c, el);
    });
  }
  function calcVerdict(dv, st, c) {
    var its = applicable(dv, c, st.ctx || []);
    var core = its.filter(function (k) { return k.layer !== 'L3'; }), l3 = its.filter(function (k) { return k.layer === 'L3'; });
    var anyN = false, critN = false, allU = true, critAllY = true;
    core.forEach(function (k) {
      var v = st.results[k.id] || 'U';
      if (v !== 'U') allU = false;
      if (v === 'N') { anyN = true; if (k.critical) critN = true; }
      if (k.critical && v !== 'Y') critAllY = false;
    });
    var v = allU ? 'NA' : critN ? 'FAIL' : (!anyN && critAllY ? 'PASS' : 'PARTIAL');
    if (v === 'PASS' && l3.some(function (k) { return k.critical && st.results[k.id] === 'N'; })) v = 'PARTIAL';
    var rank = { PASS: 3, PARTIAL: 2, FAIL: 1 };
    if (st.verdict && rank[st.verdict] && rank[v] && rank[st.verdict] < rank[v]) v = st.verdict;
    return v;
  }
  function showVerdict(f, c, el) {
    var st = f._dev[c], dv = S.boot.devices[drug(c).device];
    var v = calcVerdict(dv, st, c);
    var badge = $('[data-v]', el);
    badge.className = 'verdict tag ' + (VERDICT_TAG[v] || '');
    badge.textContent = st.on ? VERDICT_TEXT[v] : '不評估';
  }
  function activeDevices(f) {
    return f._drugs.filter(function (c) { return f._dev[c] && f._dev[c].on && S.boot.devices[drug(c).device]; });
  }
  function updateRequired(f) {
    var hasDev = activeDevices(f).length > 0, hasDrug = f._drugs.length > 0;
    $('#tbReq', f).classList.toggle('hidden', hasDev);
    $('#tbHint', f).textContent = hasDev ? '（未選時依技巧評估最差結果自動帶入）' : '';
    $('#respReq', f).classList.toggle('hidden', hasDrug);
    $('#respHint', f).textContent = hasDrug ? '（空白時系統記錄「已依用藥重點說明」）' : '（勾選題目會自動填入，可修改）';
  }

  /* --- 上次指導 --- */
  function lookupLast(f, quiet) {
    var mrn = f.mrn.value.trim();
    if (!MRN_RE.test(mrn)) { if (!quiet) toast('請先輸入正確病歷號', 'err'); return; }
    $('#lastNote', f).innerHTML = '<div class="note">查詢中…</div>';
    api('history', { mrn: mrn }).then(function (h) {
      S.last = h.lastByDrug || {}; S.lastMrn = mrn;
      showLastNote(f, h);
      Object.keys(S.last).forEach(function (c) { if (f._dev[c] && f._dev[c].kind === 'FIRST') f._dev[c].kind = 'REVIEW'; });
      renderDrugs(f);
    }).catch(function (e) { $('#lastNote', f).innerHTML = '<div class="msg err">' + esc(e.message) + '</div>'; });
  }
  function showLastNote(f, h) {
    var keys = Object.keys(S.last);
    var box = $('#lastNote', f);
    if (!keys.length) { box.innerHTML = '<div class="note">' + (h && h.shown ? '過去 ' + h.shown + ' 筆紀錄，無裝置評估' : '無可檢視之過去紀錄') + '</div>'; return; }
    box.innerHTML = '<div class="note">過去指導過：</div><div class="chips">' + keys.map(function (c) {
      var x = S.last[c];
      return '<button type="button" class="chip" data-lastadd="' + esc(c) + '">' + esc(x.brand) + ' <span class="tag ' + (VERDICT_TAG[x.verdict] || '') + '">' + esc(VERDICT_TEXT[x.verdict] || '') + '</span></button>';
    }).join('') + '</div>';
    $$('[data-lastadd]', box).forEach(function (bt) { bt.addEventListener('click', function () { addDrug(f, bt.getAttribute('data-lastadd')); }); });
  }

  /* --- 回應帶入 --- */
  function fillFromCards(f) {
    Promise.all(f._drugs.map(function (c) { return loadCard(c).catch(function () { return null; }); })).then(function (cards) {
      var parts = cards.filter(Boolean).map(function (c) {
        var x = c.fields, lines = ['【' + c.brand + '】'];
        [['how', '怎麼用'], ['missed', '忘記用'], ['seek', '何時就醫']].forEach(function (k) { if (x[k[0]]) lines.push(k[1] + '：' + x[k[0]].text); });
        if (lines.length === 1) lines.push('依藥袋或醫師指示使用。');
        return lines.join('\n');
      });
      var text = parts.join('\n\n').slice(0, 5000);
      if (f.response.value && f.response.dataset.auto !== f.response.value && !f.__askCard) { ask('以用藥重點覆蓋目前內容？', '覆蓋').then(function (yes) { if (yes) { f.__askCard = true; fillFromCards(f); f.__askCard = false; } }); return; }
      f.response.value = text;
      f.response.dataset.auto = text;
      $('#respCount', f).textContent = text.length + ' / 5000';
      if (cards.some(function (c) { return c && Object.keys(c.fields).some(function (k) { return c.fields[k].draft; }); })) toast('含未簽核草稿內容，請核對後再說明', 'err');
    });
  }

  /* --- 面向與題目 --- */
  function isLearner() { var l = (S.boot.user || {}).learner; return l === 'PGY' || l === 'UGY'; }
  function isUgy() { return (S.boot.user || {}).learner === 'UGY'; }
  /* ---------- v3.0 表單輔助：藥師作業三態、逐項教回、追蹤方式、年齡、回診時追問 ---------- */
  var DIS_SET = { CAD: 1, AMI: 1, HF: 1, STROKE: 1, TBI: 1, DEMENTIA: 1, ASTHMA: 1, COPD: 1, AKD: 1, CKD: 1, DM: 1, HNC: 1, LUNGCA: 1, BREASTCA: 1, CRC: 1, TJR: 1, DDH: 1, NRDS: 1, PAIN: 1, INFECT: 1 };
  var AUTO_TASK = { ASTHMA: ['ASTHMA-A11', ['DEV-MDI', 'DEV-DPI', 'DEV-SMI']], COPD: ['COPD-A11', ['DEV-MDI', 'DEV-DPI', 'DEV-SMI']], DM: ['DM-A12', ['DEV-PEN']] };
  var PACK_NOTE = {
    CAD: '未使用降血脂藥時，「LDL-C 目標」那一項選不適用。回診時追問會問：有沒有自行停藥與原因、LDL-C 複檢。',
    AMI: '不在雙重抗血小板療程中，「療程期間說明」選不適用。回診時追問會問：有沒有自行中斷、是否因出血擔憂停藥、有無因心臟問題就醫。',
    HF: '回診時追問會問：近 7 天量體重幾天、有無因心衰竭急診或住院、調藥後是否已抽血。',
    STROKE: '非管灌、沒有吞嚥困難者，「劑型確認」選不適用。回診時追問會問：能否說出出血警訊、有無自行中斷、有無需就醫的出血。',
    TBI: '未使用抗癲癇藥者，停藥計畫選不適用；由照顧者回答教回時勾「照顧者在場」。',
    DEMENTIA: '未使用抗精神病藥、安眠藥或抗膽鹼藥者，藥物審查選不適用；教回多由照顧者回答。',
    ASTHMA: '有做吸入器技巧評估時，「技巧實測」自動標為已完成。回診時追問會問：吸入器複評、近 4 週症狀、緩解型用量。',
    COPD: '不吸菸者，戒菸評估選不適用；有做吸入器技巧評估時「技巧實測」自動完成。',
    AKD: '回診時追問會問：有無自行使用止痛藥或中草藥、是否已回診抽血。',
    CKD: '回診時追問會問：有無使用來路不明藥品、腎保護藥有無中斷。',
    DM: '未使用注射劑者，注射技巧選不適用；未使用 SGLT2 抑制劑者，生病暫停規則選不適用。有做筆針技巧評估時「注射技巧實測」自動完成。',
    HNC: '體重穩定、進食正常者，營養轉介選不適用；未使用鴉片類止痛藥者，相關衛教選不適用。',
    LUNGCA: '未使用口服標靶藥或未接受免疫治療者，對應項目選不適用。',
    BREASTCA: '未接受荷爾蒙治療者，長期服用衛教選不適用。',
    CRC: '未使用 Capecitabine 者，週期衛教選不適用；沒有造口者，病人行動不要選造口照護。',
    TJR: '未使用鴉片類止痛藥者，減量計畫選不適用。',
    DDH: '跨職類照護：藥師非主責，本面向指標不列入藥師績效。',
    NRDS: '不符 RSV 預防資格者，排程說明選不適用；教回由家長回答並勾「照顧者在場」。',
    PAIN: '未使用鴉片類止痛藥者，安全五要素選不適用。首次與追蹤時在「全人評估＞關鍵數值」各填一次疼痛分數（0–10）。',
    INFECT: '範圍：門診口服抗微生物藥品與出院帶藥（不含門診靜脈抗生素）。本面向內容為草案，待感染科藥師簽核。'
  };
  function v40() { return !!(S.boot && S.boot.v40 && S.boot.v40.on); }
  function v41() { return !!(S.boot && S.boot.v41 && S.boot.v41.on); }
  /** v4.1：教回要點版本——開關開啟且該面向有 TB4-* 時只用 v4，否則排除 v4 */
  function tbList(code) {
    var all = codes('教回要點').filter(function (c) { return c.pack === code; });
    var v4 = all.filter(function (c) { return /^TB4-/.test(c.code); });
    return v41() && v4.length ? v4 : all.filter(function (c) { return !/^TB4-/.test(c.code); });
  }
  function v41Opts(spec) { return spec.split('|').map(function (x) { var i = x.indexOf(':'); return [x.slice(0, i), x.slice(i + 1)]; }); }
  /** v4.1 C19／T1：急症分流、L1 問病人、L0 藥師查核、未解決問題 */
  function renderV41(f) {
    var box = $('#v41Box', f); if (!box) return;
    var code = f.pack.value, V = S.boot.v41;
    if (!v41() || !code) { box.innerHTML = ''; return; }
    var keep = {}; $$('#v41Box input:checked', f).forEach(function (x) { keep[x.name + '\u0001' + x.value] = 1; });
    var ck = function (n, v) { return !!keep[n + '\u0001' + v]; };
    var pk2 = vals(f, 'packs2').filter(function (c) { return c !== code; }); // v5.7：同時選多個病，每個病的危險徵兆都要問
    var rf = V.rf.filter(function (x) { return x[1] === 'ALL' || x[1] === code || pk2.indexOf(x[1]) >= 0; });
    var l1 = V.l1.filter(function (x) { return x[1] === 'ALL' || x[1] === code; });
    var l0 = V.l0.filter(function (x) { return x[1] === code; });
    var probs = ((f._visit && f._visit.problems) || []);
    box.innerHTML =
      '<div class="v41tri" data-field="triage"><label class="f">急症分流（先問，有任一項先處置）</label><div class="chips">' +
        rf.map(function (x) { return chip('rf', x[0], (pk2.indexOf(x[1]) >= 0 ? packName(x[1]) + '：' : '') + x[3] + '（' + V.rfAct[x[2]] + '）', ck('rf', x[0])); }).join('') + '</div>' +
        '<div id="v41TriMsg"></div></div>' +
      (l1.length ? '<div class="v41l1" data-field="assess"><label class="f">面向評估（問病人）</label>' + l1.map(function (x) {
        return '<div class="orow" role="radiogroup" aria-label="' + esc(x[2]) + '"><span class="otext">' + esc(x[2]) + '</span><span class="seg3">' +
          v41Opts(x[3]).map(function (o) { return chip('l1_' + x[0], o[0], o[1], ck('l1_' + x[0], o[0]), 'radio'); }).join('') + '</span></div>';
      }).join('') + '<div class="note" id="v41Gina"></div></div>' : '') +
      (l0.length ? '<details class="sub v41l0" open data-field="l0"><summary>藥師查病歷（不問病人）</summary>' + l0.map(function (x) {
        return '<div class="orow" role="radiogroup" aria-label="' + esc(x[2]) + '"><span class="otext">' + esc(x[2]) + ' <span class="note">' + esc(x[3]) + '</span></span><span class="seg3">' +
          ['OK', 'GAP', 'UNK', 'NA'].map(function (v) { return chip('l0_' + x[0], v, V.l0v[v], ck('l0_' + x[0], v), 'radio'); }).join('') + '</span></div>';
      }).join('') + '<div class="hint">選「有缺口」會建立問題並列入下次回診帶出；請依現況回饋醫師。</div></details>' : '') +
      (probs.length && !v50() ? '<div class="v41prob"><label class="f">此病人未解決的問題（' + probs.length + '）</label>' + probs.map(function (x) {
        return '<div class="orow"><span class="otext">' + esc(x.since) + '｜' + esc(packName(x.pack) || x.pack) + '｜' + esc(x.text) + '</span><span>' +
          '<button type="button" class="btn small ghost" data-prob="' + esc(x.id) + '" data-pst="RESOLVED">已解決</button> ' +
          '<button type="button" class="btn small ghost" data-prob="' + esc(x.id) + '" data-pst="NOTPROB">非問題</button></span></div>';
      }).join('') + '</div>' : '');
    syncV41(f);
    $$('[data-prob]', box).forEach(function (b) {
      b.addEventListener('click', function () {
        b.disabled = true;
        api('problem', { id: b.getAttribute('data-prob'), status: b.getAttribute('data-pst') }).then(function () {
          f._visit.problems = f._visit.problems.filter(function (x) { return x.id !== b.getAttribute('data-prob'); }); renderV41(f); toast('已更新問題狀態');
        }).catch(function (er) { b.disabled = false; toast(er.message, 'err'); });
      });
    });
  }
  function syncV41(f) {
    if (!v41()) return;
    var V = S.boot.v41, rank = { '119': 3, 'ED': 2, 'SAME': 1 }, act = '';
    vals(f, 'rf').forEach(function (c) { var x = V.rf.filter(function (y) { return y[0] === c; })[0]; if (x && (!act || rank[x[2]] > rank[act])) act = x[2]; });
    var m = $('#v41TriMsg', f);
    if (m) m.innerHTML = act ? '<div class="msg err"><b>' + esc(V.rfAct[act]) + '</b>：先依院內急症流程處置，不必等問卷完成。' +
      '<div class="actions-bar left"><button type="button" class="btn small" id="v41Abort">只記錄急症並結束</button><span class="note">或處置後繼續填寫，紅旗會隨本筆紀錄保存。</span></div></div>' : '';
    var ab = $('#v41Abort', f);
    if (ab) ab.addEventListener('click', function () { v41TriageOnly(f, ab); });
    if (f.pack.value === 'ASTHMA') {
      var a = ['L1-ASTHMA-1', 'L1-ASTHMA-2', 'L1-ASTHMA-3', 'L1-ASTHMA-4'].map(function (c) { return radio(f, 'l1_' + c); });
      var g = $('#v41Gina', f);
      if (g) g.textContent = a.every(function (v) { return v === 'Y' || v === 'N' || v === 'NA'; }) ?
        'GINA 症狀控制：' + (function (n) { return n === 0 ? '良好控制' : n <= 2 ? '部分控制' : '未控制'; })(a.filter(function (v) { return v === 'Y'; }).length) + '（AIR／MART 用量題選「用量未增加」時以其餘 3 題判讀）' : '';
    }
  }
  function v41Collect(f) {
    if (!v41()) return {};
    var V = S.boot.v41, code = f.pack.value, o = { v41: true, triage: { flags: vals(f, 'rf') }, assess: {}, l0: {} };
    V.l1.forEach(function (x) { if (x[1] === 'ALL' || x[1] === code) { var v = radio(f, 'l1_' + x[0]); if (v) o.assess[x[0]] = v; } });
    V.l0.forEach(function (x) { if (x[1] === code) { var v = radio(f, 'l0_' + x[0]); if (v) o.l0[x[0]] = v; } });
    o.ruleHits = (f._ruleHits || []).slice(); // v4.4 K05：當次畫面顯示之品項規則編號
    return o;
  }
  function v41TriageOnly(f, btn) {
    var miss = [];
    if (!MRN_RE.test(f.mrn.value.trim())) miss.push('病歷號'); if (!f.source.value) miss.push('病人來源'); if (!f.pack.value) miss.push('本次主要疾病');
    if (miss.length) return toast('只記錄急症仍需：' + miss.join('、'), 'err');
    btn.disabled = true; btn.textContent = '寫入中…';
    api('submit', { record: { v41: true, triageOnly: true, mrn: f.mrn.value.trim(), source: f.source.value, pack: f.pack.value, triage: { flags: vals(f, 'rf') } } }).then(function (res) {
      // 只記錄急症後清空表單，避免紅旗與病人資料帶到下一位
      toast('急症已記錄（' + res.triageId + '）：' + res.actionText + '；表單已清空');
      S.dirty = false; resetDraft(); route();
    }).catch(function (er) { btn.disabled = false; btn.textContent = '只記錄急症並結束'; toast(er.message, 'err'); });
  }
  /** v4.1 C18：品項規則人員提示（依 ATC 前綴；交互作用需雙方都在本次藥品） */
  function renderV41Rules(f) {
    var box = $('#v41Rules', f); if (!box) return;
    if (!v41()) { box.innerHTML = ''; f._ruleHits = []; return; }
    var atcs = f._drugs.map(function (c) { var d = drug(c); return d ? String(d.atc || '').toUpperCase() : ''; }).filter(String);
    var hit = function (list) { return list.some(function (p) { p = String(p).toUpperCase(); return atcs.some(function (a) { return a.indexOf(p) === 0; }); }); };
    var rows = (S.boot.v41.rules || []).filter(function (r) { return hit(r.atc) && (!r.atc2.length || hit(r.atc2)); });
    f._ruleHits = rows.map(function (r) { return r.id; });
    box.innerHTML = rows.length ? '<div class="msg info v41rules"><b>品項規則（人員提示，不印在病人摘要）</b><ul>' + rows.map(function (r) {
      return '<li><b>' + esc(r.type) + '｜' + esc(r.name) + '</b>：' + esc(r.text) + ' <span class="note">（' + esc(r.src) + (r.upd ? ' ' + esc(r.upd) : '') + (r.tw ? '' : '；台灣仿單未逐字核對') + '）</span></li>';
    }).join('') + '</ul></div>' : '';
  }
  function isPharmTask(code) { return /-A(1[1-9]|2\d)$/.test(code || ''); }
  function isDisPack(code) { return !!DIS_SET[code]; }
  function needNoFuReason(code) { return !!DIS_SET[code] && code !== 'DDH'; }
  function tbCodes(f) { return tbList(f.pack.value); }
  function tbFirst(f) {
    if (f.tbNA.checked) return 'NA';
    var tbs = tbCodes(f);
    if (!tbs.length) return radio(f, 'firstTb');
    var vs = tbs.map(function (c) { return radio(f, 'tb_' + c.code); });
    if (vs.some(function (v) { return !v; })) return '';
    if (v40()) { vs = vs.filter(function (v) { return v === 'Y' || v === 'P' || v === 'N'; }); if (!vs.length) return 'NA'; } // v4.0：NE／UA／NA 不計入首次教回
    return vs.every(function (v) { return v === 'Y'; }) ? 'FULL' : vs.every(function (v) { return v === 'N'; }) ? 'NONE' : 'PART';
  }
  function syncTb(f, changed) {
    var na = f.tbNA.checked, first = tbFirst(f), need = first === 'PART' || first === 'NONE';
    $('#tbItems', f).classList.toggle('dim', na); $('#tbWhole', f).classList.toggle('dim', na);
    var was = !$('#tbAfter', f).classList.contains('hidden');
    $('#tbAfter', f).classList.toggle('hidden', !need);
    if (!need || (changed && !was)) $$('input[name=teachback]', f).forEach(function (x) { if (x.checked) { x.checked = false; syncChip(x); } });
  }
  // v3.6 HA03／HA04／HA07：含啟用之院內高警訊藥品，或抗血小板併用口服抗凝血劑 → 預設電話追蹤
  function haState(f) {
    var ha = [], oac = false, ap = false;
    f._drugs.forEach(function (c) { var d = drug(c); if (!d) return; if (d.ha) ha.push(d.brand); if (d.ha === '抗凝血（口服）') oac = true; if (d.ap) ap = true; });
    return { ha: ha, combo: oac && ap, any: ha.length > 0 || (oac && ap) };
  }
  function haApply(f) {
    var st = haState(f), box = $('#haBox', f);
    if (!box) return;
    box.classList.toggle('hidden', !st.any);
    box.innerHTML = st.any ? '<b>' + (st.ha.length ? '含院內高警訊藥品（' + esc(st.ha.join('、')) + '）' : '') + (st.combo ? (st.ha.length ? '；' : '') + '抗血小板併用口服抗凝血劑（出血風險較高，建議追蹤）' : '') + '</b>：已預設電話追蹤 ' + ((S.boot.settings && S.boot.settings.haDays) || 7) + ' 天；改「本次不追蹤」須選理由。' : '';
    $$('#noFuBox option', f).forEach(function (o) { if (/^HA_/.test(o.value)) o.hidden = !st.any; });
    if (st.any && !f._fuTouched && (radio(f, 'fuMode') !== 'TEL' || !f._haDays)) { setFuMode(f, 'TEL'); f.fuDays.value = (S.boot.settings && S.boot.settings.haDays) || 7; f._haDays = true; }
    $('#tbxBox', f).classList.toggle('hidden', !(st.ha.length && (f.tbNA.checked || (v40() && tbFirst(f) === 'NA'))));
  }
  // v3.7 W06：教回未完全答對、設定回家要做、發現不當用藥行為、發現問題、首次指導的藥品 → 預設追蹤；改「本次不追蹤」須選理由
  var W06_TXT = { TB: '教回未完全答對', ACT: '已設定回家要做', BEH: '發現不當用藥行為', ISS: '發現問題', NEW: '首次指導的藥品' };
  function w06State(f) {
    var t = [], first = tbFirst(f);
    if (first === 'PART' || first === 'NONE') t.push('TB');
    if (vals(f, 'actions').some(function (c) { return c !== 'NOACT'; })) t.push('ACT');
    if (vals(f, 'behaviors').length) t.push('BEH');
    if (vals(f, 'issues').length) t.push('ISS');
    var seen = (f._visit && f._visit.seenDrugs) || [];
    if (f._drugs.length && MRN_RE.test(f.mrn.value.trim()) && f._visit && f._drugs.some(function (c) { return seen.indexOf(c) < 0; })) t.push('NEW');
    return t;
  }
  function w06Apply(f) {
    var box = $('#w06Box', f); if (!box) return;
    var t = w06State(f), ha = haState(f).any;
    box.classList.toggle('hidden', !t.length || ha);
    box.innerHTML = t.length && !ha ? '<b>本次有：' + esc(t.map(function (k) { return W06_TXT[k]; }).join('、')) + '</b>　建議追蹤；改「本次不追蹤」須選理由。' : '';
    if (t.length && !ha && !f._fuTouched && radio(f, 'fuMode') === 'NONE') setFuMode(f, f.source.value === 'TEL' ? 'TEL' : 'VISIT');
    f._w06 = t;
  }
  function setFuMode(f, mode, user) {
    if (user) f._fuTouched = true;
    var x = $('input[name=fuMode][value="' + mode + '"]', f); if (x && !x.checked) { x.checked = true; syncChip(x); }
    f.needFu.checked = mode !== 'NONE';
    $('#fuBox', f).style.display = mode === 'NONE' ? 'none' : '';
    $('#noFuBox', f).classList.toggle('hidden', mode !== 'NONE');
    $('#fuAuto', f).classList.add('hidden');
    updateNextCheck(f);
  }
  function syncAge(f) {
    var a = parseInt(f.age.value, 10), old = a >= 65;
    $('#polyBox', f).classList.toggle('hidden', !old);
    if (!old) $$('input[name=poly]', f).forEach(function (x) { if (x.checked) { x.checked = false; syncChip(x); } });
  }
  function syncAutoTasks(f) {
    var a = AUTO_TASK[f.pack.value]; if (!a) return;
    // v4.0 ENG-02：啟用 v4 結構時，本次每一個該類器具藥品都有實測才自動勾選
    var need = f._drugs.filter(function (c) { return a[1].indexOf(drug(c).device) >= 0; }), done = activeDevices(f);
    var has = v40() ? need.length > 0 && need.every(function (c) { return done.indexOf(c) >= 0; }) : done.some(function (c) { return a[1].indexOf(drug(c).device) >= 0; });
    var x = $('input[name="task_' + a[0] + '"][value="Y"]', f); if (!x) return;
    if (has && !x.checked) { x.checked = true; syncChip(x); x.closest('.orow').classList.add('autoset'); }
  }
  function visitLookup(f) {
    var mrn = f.mrn.value.trim(); f._visit = null; $('#visitBox', f).innerHTML = '';
    if (f._lastMrn !== undefined && f._lastMrn !== mrn) $$('#v41Box input[name=rf]:checked', f).forEach(function (x) { x.checked = false; syncChip(x); }); // v4.1：換病人清除紅旗
    f._lastMrn = mrn;
    if (!MRN_RE.test(mrn)) return;
    var g = f._vgen = (f._vgen || 0) + 1;
    api('visit', { mrn: mrn }).then(function (v) {
      if (g !== f._vgen || f.mrn.value.trim() !== mrn) return;
      f._visit = v;
      if (v.lastAge && f.age.value === '') {
        var yrs = Math.floor((Date.parse(today()) - Date.parse(v.lastAge.date)) / (365.25 * 864e5));
        if (yrs >= 0 && yrs <= 5) {
          f.age.value = v.lastAge.age + yrs; syncAge(f);
          $('#ageAuto', f).textContent = '依 ' + v.lastAge.date + ' 紀錄帶入，請確認'; $('#ageAuto', f).classList.remove('hidden');
          if (v.lastAge.poly && +f.age.value >= 65) setChecked(f, 'poly', v.lastAge.poly, true);
        }
      }
      renderVisit(f, v.pending || []); renderV41(f);
      if (f.pack.value) { renderTbItems(f, f.pack.value); syncTb(f); }
      updateProgress(f);
    }).catch(function () { /* 查詢失敗不影響填寫；追蹤仍可於待辦完成 */ });
  }
  function renderVisit(f, list) {
    var box = $('#visitBox', f);
    if (!list.length) { box.innerHTML = ''; return; }
    var resOpts = codes('追蹤結果').map(function (c) { return '<option value="' + esc(c.code) + '">' + esc(c.text) + '</option>'; }).join('');
    box.innerHTML = '<div class="visit" data-field="visit"><h3>回診時追問：此病人有 ' + list.length + ' 項追蹤尚未完成</h3><div class="hint">順便問完、選「追蹤結果」，送出時會一併完成；這次不問就保持「這次不問」。</div>' +
      list.map(function (v) {
        return '<details class="task" open><summary><b>' + esc(v.packName) + '</b>　' + (v.created ? '上次 ' + esc(v.created) + '　' : '') + '到期 ' + esc(v.due) +
          ' <span class="tag">' + (v.mode === 'VISIT' ? '回診時追問' : '電話追蹤') + '</span></summary>' +
          (v.actions.length ? '<div class="note">上次病人回家要做：' + esc(v.actions.join('、')) + '</div>' : '') +
          (v.outcomes.length ? outsHtml(v.outcomes, function (o) { return 'vo_' + v.id + '_' + o.code; }) : '') +
          (v.hasBehaviors ? '<label class="f">上次發現的不當用藥行為是否仍持續？</label><div class="chips">' + chip('vp_' + v.id, 'N', '已改善', false, 'radio') + chip('vp_' + v.id, 'Y', '仍持續', false, 'radio') + '</div>' : '') +
          (v.kv ? '<label class="f">' + esc(v.kv.label) + '（' + v.kv.min + '–' + v.kv.max + ' ' + esc(v.kv.unit) + '，選填）</label><input type="number" class="kv" name="vk_' + esc(v.id) + '" min="' + v.kv.min + '" max="' + v.kv.max + '" step="' + v.kv.step + '">' : '') +
          '<label class="f">追蹤結果</label><select name="vr_' + esc(v.id) + '"><option value="">這次不問</option>' + resOpts + '</select></details>';
      }).join('') + '</div>';
  }
  function collectFuDone(f) {
    var out = [];
    ((f._visit && f._visit.pending) || []).forEach(function (v) {
      var sel = f.querySelector('[name="vr_' + v.id + '"]'), res = sel ? sel.value : '';
      var yn = {}; v.outcomes.forEach(function (o) { var x = radio(f, 'vo_' + v.id + '_' + o.code); if (x) yn[o.code] = x; });
      var kvEl = f.querySelector('[name="vk_' + v.id + '"]'), persist = radio(f, 'vp_' + v.id) || '';
      if (res || Object.keys(yn).length || persist || (kvEl && kvEl.value)) out.push({ id: v.id, result: res, outcomesYN: yn, keyValue: kvEl ? kvEl.value.trim() : '', persist: persist, label: v.packName });
    });
    return out;
  }

  /** v2.7 本次涵蓋：依面向列出（共通＋本面向專屬），保留已勾選 */
  function renderCoverage(f) {
    var box = $('#covBox', f); if (!box) return;
    var keep = vals(f, 'coverage'), pk = f.pack.value;
    var list = codes('本次涵蓋').filter(function (c) { return (c.pack === 'ALL' || c.pack === pk) && c.code !== 'MEDREV' && c.code !== 'NEED' && c.code !== 'SDM' && (c.code !== 'DCREC' || f.source.value === 'DC' || f.source.value === 'IPD'); });
    box.innerHTML = list.map(function (c) { return chip('coverage', c.code, c.text, keep.indexOf(c.code) >= 0); }).join('');
    $('#covWrap', f).classList.toggle('hidden', !list.length);
  }
  /** 預勾：未手動改過才自動勾（MEDREV←交互作用盤點；DCREC←出院前；NEED←全人評估有勾問題或照顧者在場） */
  function autoCoverage(f) {
    var set = function (code, on) {
      var x = $('input[name=coverage][value="' + code + '"]', f); if (!x || x.dataset.touched) return;
      if (x.checked !== on) { x.checked = on; syncChip(x); }
    };
    var dcOk = f.source.value === 'DC' || f.source.value === 'IPD';
    if (dcOk !== !!$('input[name=coverage][value="DCREC"]', f)) renderCoverage(f);
    set('DCREC', f.source.value === 'DC');
  }
  function supVisible() { var lv = { L1: 1, L2: 2, L3: 3, L4: 4 }[S.boot.user.level] || 1; return lv <= (S.boot.settings.supLevel || 1); }
  function updateNextCheck(f) {
    var el = $('#nextCheck', f); if (!el) return;
    var outs = codes('結果項目').filter(function (c) { return c.pack === f.pack.value && !/反向/.test(c.group || ''); }).slice(0, 4);
    el.classList.toggle('hidden', !(f.needFu.checked && outs.length));
    el.innerHTML = '<b>追蹤時會確認：</b>' + outs.map(function (c) { return esc(c.text); }).join('；') + '（同時印在病人版摘要）';
  }

  function onPackChange(f) {
    var code = f.pack.value;
    var p = S.boot.packs.filter(function (x) { return x.code === code; })[0];
    f._qAll = false; f._need = ''; f._xs = null;
    renderPackAlt(f); renderPackMulti(f);
    $('#packNote', f).innerHTML = (f.pack.dataset.auto === '1' ? '<div class="note"><span class="auto">自動</span> 依藥品自動填入，可修改</div>' : '') +
      (p && p.status === '過渡沿用' ? '<div class="msg info">此項內容審查中：題目沿用舊版，回應請依現行指引自行確認。</div>' : '');
    var keep = vals(f, 'packs2');
    $('#packs2', f).innerHTML = S.boot.allPacks.filter(function (x) { return x.code !== code && packLive(x.code) && !v38IsMod(x.code); }) // v3.4 W25：只列已上線面向
      .map(function (x) { return chip('packs2', x.code, x.name, keep.indexOf(x.code) >= 0); }).join('');
    var keepA = vals(f, 'actions');
    // v3.0 F-1：病人回家要做（A01–A06、不設定）與藥師本次完成（A11 起，三態）分開
    var acts = codes('行動計畫').filter(function (c) { return (c.pack === code || c.pack === 'ALL') && !isPharmTask(c.code); });
    $('#actions', f).innerHTML = acts.length ? '<div class="chips">' + acts.map(function (c) { return chip('actions', c.code, c.code === 'NOACT' ? '本次不設定' : c.text, keepA.indexOf(c.code) >= 0); }).join('') + '</div>' : '<span class="note">無選項</span>';
    var keepT = {}; $$('#tasks input[type=radio]:checked', f).forEach(function (x) { keepT[x.name] = x.value; });
    var keepN = {}; $$('#tasks select', f).forEach(function (x) { keepN[x.name] = x.value; });
    var tasks = codes('行動計畫').filter(function (c) { return c.pack === code && isPharmTask(c.code); });
    $('#taskWrap', f).classList.toggle('hidden', !tasks.length);
    $('#tasks', f).innerHTML = tasks.map(function (c) {
      var n = 'task_' + c.code, v = keepT[n] || '';
      return '<div class="orow" role="radiogroup" aria-label="' + esc(c.text) + '"><span class="otext">' + esc(c.text) + '</span><span class="seg3">' +
        chip(n, 'Y', '已完成', v === 'Y', 'radio') + chip(n, 'NA', '不適用', v === 'NA', 'radio') + chip(n, '', '沒做', v === '', 'radio') + '</span>' +
        (v40() ? '<select name="taskna_' + esc(c.code) + '" aria-label="不適用理由" class="tasknaSel"><option value="">不適用理由</option>' + (S.boot.v40.na || []).map(function (x) { return '<option value="' + esc(x.code) + '"' + (keepN['taskna_' + c.code] === x.code ? ' selected' : '') + '>' + esc(x.text) + '</option>'; }).join('') + '</select>' : '') + '</div>';
    }).join('');
    // v3.0 F-3：逐項教回（v3.7 W45：上次未答對者排最前）
    var tbs = renderTbItems(f, code);
    $('#tbWhole', f).classList.toggle('hidden', !!tbs.length || !code);
    $('#packHint', f).innerHTML = code && PACK_NOTE[code] ? '<div class="msg info packnote"><b>' + esc(packName(code)) + '：</b>' + esc(PACK_NOTE[code]) + '</div>' : '';
    syncTb(f); syncAutoTasks(f); renderV41(f);
    if (!f._fuTouched) setFuMode(f, isDisPack(code) ? 'VISIT' : 'NONE');
    renderCoverage(f); autoCoverage(f);
    var kv = (S.boot.settings.kv || {})[code];
    $('#kvBox', f).classList.toggle('hidden', !kv);
    if (kv) {
      $('#kvLabel', f).textContent = kv.label + '（' + kv.min + '–' + kv.max + ' ' + kv.unit + '）';
      f.keyValue.min = kv.min; f.keyValue.max = kv.max; f.keyValue.step = kv.step; $('#kvUnit', f).textContent = kv.unit;
    } else f.keyValue.value = '';
    updateNextCheck(f);
    if (p) {
      f.fuDays.value = p.fuDays || 14;
      if (p.fuRole) f.fuRole.value = p.fuRole;
    }
    f._haDays = false; haApply(f); // v3.6：換面向後仍維持高警訊預設（面向預設天數之後套用）
    $('#noFuReq', f).classList.toggle('hidden', !needNoFuReason(code));
    updateAvoid(f);
    updateMisuseHint(f);
    if (f.stage) { f.stage.innerHTML = '<option value="">全部</option>'; $('#stageBox', f).classList.add('hidden'); } // v3.3.3 P4
    if (!code) { $('#qlist', f).innerHTML = '<div class="empty">請先選擇本次主要疾病</div>'; return; }
    $('#qlist', f).innerHTML = '<div class="empty">載入題目中…</div>';
    loadQuestions(code).then(function (qs) {
      if (f.pack.value !== code) return;
      var cats = {};
      qs.forEach(function (q) { cats[qKey(q)] = true; });
      f.cat.innerHTML = '<option value="">全部</option>' + Object.keys(cats).sort().map(function (k) {
        var label = k.indexOf('QX:') === 0 ? k.slice(3) : codeText('問題分類', k);
        return '<option value="' + esc(k) + '">' + esc(label) + '</option>';
      }).join('');
      // v3.3.3 P4：題目次分類屬 ERAS 照護階段者，顯示「照護階段」篩選（其他面向不顯示）
      var st = STAGES.filter(function (s) { return qs.some(function (q) { return q.sub === s; }); });
      f.stage.innerHTML = '<option value="">全部</option>' + st.map(function (s) { return '<option value="' + esc(s) + '">' + esc(s) + '</option>'; }).join('');
      $('#stageBox', f).classList.toggle('hidden', !st.length);
      renderQuestions(f);
    }).catch(function (e) { $('#qlist', f).innerHTML = '<div class="msg err">' + esc(e.message) + '</div>'; });
  }

  function renderTbItems(f, code) {
    var keepTb = {}; $$('#tbItems input[type=radio]:checked', f).forEach(function (x) { keepTb[x.name] = x.value; });
    var weak = ((f._visit && f._visit.tbWeak) || {})[code] || {};
    var rank = { N: 0, P: 1 };
    var tbs = tbList(code).map(function (c, i) { return [c, i]; })
      .sort(function (a, b) { var ra = rank[weak[a[0].code]], rb = rank[weak[b[0].code]]; ra = ra === undefined ? 9 : ra; rb = rb === undefined ? 9 : rb; return ra - rb || a[1] - b[1]; }).map(function (x) { return x[0]; });
    $('#tbItems', f).innerHTML = tbs.map(function (c) {
      var n = 'tb_' + c.code, v = keepTb[n] || '', w = weak[c.code];
      return '<div class="orow' + (w ? ' weak' : '') + '" role="radiogroup" aria-label="' + esc(c.text) + '"><span class="otext">' + esc(c.text) + (w ? ' <span class="tag bad">上次' + (w === 'N' ? '未答對' : '提示後答對') + '</span>' : '') + '</span><span class="seg3">' +
        chip(n, 'Y', '答對', v === 'Y', 'radio') + chip(n, 'P', '提示後答對', v === 'P', 'radio') + chip(n, 'N', '未答對', v === 'N', 'radio') +
        (v40() ? (S.boot.v40.tbExtra || []).map(function (x) { return chip(n, x[0], x[1], v === x[0], 'radio'); }).join('') : '') + '</span></div>';
    }).join('');
    return tbs;
  }
  function loadQuestions(code) {
    if (S.qcache[code]) return Promise.resolve(S.qcache[code]);
    return api('questions', { pack: code }).then(function (qs) { S.qcache[code] = qs; return qs; });
  }

  /* v3.3 B1／B3／B4／B6：逐題狀態、警訊置頂、跨面向搜尋與同義詞、需求篩選、先確認清單 */
  var NEED = [['USE', '用法與漏服'], ['SAFE', '副作用與安全'], ['STOP', '停藥與調整'], ['RED', '何時就醫'], ['LIFE', '生活與飲食'], ['CARE', '照顧與資源']];
  var PUB_TXT = { PENDING: ['待簽核', '已查證改寫、待主責藥師簽核：可參考，不自動帶入'], DRAFT: ['草稿', '未完成查證：可參考，不自動帶入'], STAFF: ['人員參考', '給醫療人員的專業內容，不給病人、不自動帶入'] };
  var PUB_RANK = { OK: 0, PENDING: 1, DRAFT: 2, STAFF: 3 };
  var STAGES = ['術前準備', '住院到手術當天', '術後住院期', '出院準備', '出院後 30 天'];
  function qKey(q) { return q.cat === 'QX' ? 'QX:' + (q.sub || q.legacyCat || '其他') : q.cat; }
  function needOf(q) {
    var o = {}, h = q.htags || [], qq = q.q || '';
    if (h.indexOf('MISS') >= 0 || /怎麼用|用法|使用方法|什麼時間|怎麼吃|怎麼擦|怎麼點|怎麼吸|怎麼打|忘記/.test(qq)) o.USE = 1;
    if (/副作用|過敏|不良反應|交互|一起(吃|用)|併用|不舒服/.test(qq)) o.SAFE = 1;
    if (h.indexOf('STOP') >= 0) o.STOP = 1;
    if ((q.tags || []).indexOf('REDFLAG') >= 0 || (q.rf || []).length || q.cat === 'Q4' || /立即就醫|119|急診|要就醫/.test(qq)) o.RED = 1;
    if (q.cat === 'Q3' || /飲食|吃什麼|運動|喝酒|生活|作息/.test(qq)) o.LIFE = 1;
    if (q.cat === 'Q5' || q.cat === 'Q6' || /照顧|家人|費用|回診|轉介|補助/.test(qq)) o.CARE = 1;
    return o;
  }
  function synExpand(kw) {
    var out = [kw];
    (((S.boot || {}).v33 || {}).syn || []).forEach(function (g) {
      if (g.some(function (w) { w = String(w).toLowerCase(); return w && (w.indexOf(kw) >= 0 || kw.indexOf(w) >= 0); }))
        g.forEach(function (w) { w = String(w).toLowerCase(); if (w && out.indexOf(w) < 0) out.push(w); });
    });
    return out;
  }
  function qById(f, id) {
    var a = (S.qcache[f.pack.value] || []).filter(function (q) { return q.id === id; })[0];
    return a || (S.qx || {})[id] || null;
  }
  function qItemHtml(q, picked, xpack) {
    var v = (S.boot || {}).v33 || {}, pt = PUB_TXT[q.pub];
    var chk = (q.htags || []).filter(function (t) { return (v.check || {})[t]; }).map(function (t) {
      return '<div class="qcheck"><b>回答前先確認（' + esc((v.htags || {})[t] || t) + '）</b><ul>' + v.check[t].map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>';
    }).join('');
    return '<div class="qitem' + (pt ? ' qpub-' + q.pub.toLowerCase() : '') + '"><input type="checkbox" name="qpick" value="' + esc(q.id) + '"' + (xpack ? ' data-xp="' + esc(xpack) + '"' : '') +
      (picked.indexOf(q.id) >= 0 ? ' checked' : '') + ' aria-label="選擇題目"><div class="q"><div class="qtext">' + esc(q.q) + '</div><div class="meta">' +
      (xpack ? '<span class="tag">' + esc(q.packName || xpack) + '</span> ' : '') +
      (pt ? '<span class="tag pub" title="' + esc(pt[1]) + '">' + esc(pt[0]) + '</span> ' : '') +
      ((q.tags || []).indexOf('REDFLAG') >= 0 || (q.rf || []).length ? ' <span class="tag bad">紅旗</span>' : '') +
      (q.att ? ' <button type="button" class="btn ghost small" data-att="' + esc(q.id) + '">附件</button>' : '') +
      '</div><details><summary>預覽回應</summary>' + (pt ? '<div class="msg warn small">' + esc(pt[1]) + (q.why ? '（' + esc(q.why) + '）' : '') + '</div>' : '') + chk +
      '<div>' + esc(q.a) + '</div><div class="note">題目編號 ' + esc(q.id) + '</div>' +
      ((q.rel || []).length ? '<div class="note">相關題目：' + q.rel.map(function (r) { return esc(r.id) + ' ' + esc(r.q); }).join('；') + '</div>' : '') +
      (q.staff ? '<div class="qstaff"><b>人員提示（不給病人）</b>\n' + esc(staffClean(q.staff)) + '</div>' : '') +
      (q.local ? '<div class="qlocal"><b>院內待補（尚無院內資料，請依本院現行做法）</b>\n' + esc(q.local) + '</div>' : '') +
      (q.cond ? '<details class="qcond"><summary>使用條件（審查紀錄）</summary><div>' + esc(q.cond) + '</div></details>' : '') + '</details></div></div>';
  }
  /** v3.4 W72：人員提示只留臨床重點；審查過程字樣（移到「使用條件（審查紀錄）」）不在提示主體顯示 */
  var PROC_RE = /健康識能改寫移出（人員用）[:：]?|^・?(依 ?W\d+[-A-Z0-9]*|複審\s*[a-z_]+.*未(採|採用)|gap_review|上線條件（|第\d輪 ?Sean)/;
  function staffClean(t) {
    return String(t || '').split('\n').map(function (l) { return l.replace(/^・?健康識能改寫移出（人員用）[:：]?\s*/, '・'); })
      .filter(function (l) { return l.trim() && l.trim() !== '・' && !/^・?(依 ?W\d+[-A-Z0-9]*[^：:]*[:：]?|複審\s*[a-z_]+|gap_review)/.test(l.trim()) && !/（gap_review）/.test(l); }).join('\n');
  }
  function renderQuestions(f) {
    var code = f.pack.value;
    var qs = S.qcache[code] || [];
    var stage = f.stage ? f.stage.value : '';
    var cat = f.cat.value, kw = f.qsearch.value.trim().toLowerCase(), need = f._need || '';
    var picked = vals(f, 'qpick');
    var terms = kw ? synExpand(kw) : [];
    var nb = $('#needChips', f);
    if (nb) nb.innerHTML = qs.length ? NEED.map(function (n) { return '<button type="button" class="chip' + (need === n[0] ? ' on' : '') + '" data-need="' + n[0] + '" aria-pressed="' + (need === n[0]) + '">' + esc(n[1]) + '</button>'; }).join('') : '';
    var list = qs.filter(function (q) {
      if (picked.indexOf(q.id) >= 0) return true;
      if (cat && qKey(q) !== cat) return false;
      if (stage && q.sub !== stage) return false;
      if (need && !needOf(q)[need]) return false;
      if (terms.length) { var t = (q.q + ' ' + (q.kw || '') + ' ' + q.a).toLowerCase(); if (!terms.some(function (w) { return t.indexOf(w) >= 0; })) return false; }
      return true;
    }).map(function (q, i) { return [q, i]; }).sort(function (a, b) { return (PUB_RANK[a[0].pub] || 0) - (PUB_RANK[b[0].pub] || 0) || a[1] - b[1]; }).map(function (x) { return x[0]; });
    // v2.5 U9：未篩選時先列 5 題（已勾選者永遠列出），其餘按「顯示全部」
    var total = list.length, limited = !cat && !stage && !kw && !need && !f._qAll && list.length > 5;
    if (limited) { var shown = 0; list = list.filter(function (q) { if (picked.indexOf(q.id) >= 0) return true; shown++; return shown <= 5; }); }
    var html = list.length ? list.map(function (q) { return qItemHtml(q, picked); }).join('') + (limited ? '<div class="qmore"><button type="button" class="btn small ghost" data-qall>顯示全部 ' + total + ' 題</button></div>' : '') :
      '<div class="empty">' + (qs.length ? '本面向沒有符合的題目' : '此面向為自由記錄，請直接填寫回應') + '</div>';
    // 跨面向：已勾選的他面向題目永遠列出；輸入 2 字以上可搜尋全部面向
    var xs = Object.keys(S.qx || {}).filter(function (id) { return picked.indexOf(id) >= 0 && S.qx[id].pack !== code; }).map(function (id) { return S.qx[id]; });
    if (f._xs && f._xs.kw === kw) f._xs.items.forEach(function (q) { if (q.pack !== code && !xs.some(function (x) { return x.id === q.id; })) xs.push(q); });
    if (xs.length) html += '<div class="qxhead">其他面向' + (f._xs && f._xs.kw === kw && kw ? '（搜尋「' + esc(kw) + '」）' : '') + '</div>' + xs.map(function (q) { return qItemHtml(q, picked, q.pack); }).join('');
    else if (f._xs && f._xs.kw === kw && kw) html += '<div class="empty">其他面向也沒有符合「' + esc(kw) + '」的題目</div>';
    if (kw.length >= 2 && !(f._xs && f._xs.kw === kw)) html += '<div class="qmore"><button type="button" class="btn small" data-xs>在全部面向搜尋「' + esc(kw) + '」</button></div>';
    html += v38ModQs(f, picked, kw);
    $('#qlist', f).innerHTML = html;
    $$('[data-att]', f).forEach(function (btn) { btn.addEventListener('click', function () { showAttachment(btn.getAttribute('data-att')); }); });
  }
  function crossSearch(f) {
    var kw = f.qsearch.value.trim().toLowerCase(); if (kw.length < 2) return;
    $('#qlist [data-xs]', f) && ($('#qlist [data-xs]', f).textContent = '搜尋中…');
    api('qsearch', { q: kw }).then(function (items) {
      S.qx = S.qx || {}; items.forEach(function (q) { if (!S.qx[q.id]) S.qx[q.id] = q; });
      f._xs = { kw: kw, items: items }; renderQuestions(f);
    }).catch(function (e) { toast(e.message || '搜尋失敗'); });
  }

  function onQuestionPick(f) {
    var picked = vals(f, 'qpick');
    var all = picked.map(function (id) { return qById(f, id); }).filter(Boolean);
    all.forEach(function (q) { if (f._v38 && q.pack && v38IsMod(q.pack)) setChecked(f, 'modules', q.pack, true); }); // v3.8 A03
    all.forEach(function (q) { if (q.pack && q.pack !== f.pack.value && $('input[name="packs2"][value="' + q.pack + '"]', f)) { setChecked(f, 'packs2', q.pack, true); updateAvoid(f); } });
    var ok = all.filter(function (q) { return !q.pub || q.pub === 'OK'; });
    var rfm = ((S.boot || {}).v33 || {}).rf || {}, tier = { '立即119': 1, '當天就醫': 2, '回診告知': 3 }, rfc = [];
    all.forEach(function (q) { (q.rf || []).forEach(function (c) { if (rfm[c] && rfc.indexOf(c) < 0) rfc.push(c); }); });
    rfc.sort(function (a, b) { return (tier[rfm[a].tier] || 9) - (tier[rfm[b].tier] || 9); });
    var head = rfc.length ? '【何時要立即求助】\n' + rfc.map(function (c) { return '・' + rfm[c].text; }).join('\n') : '';
    var text = head, skipped = 0, LIMIT = 5000;
    f._cut = f._cut || {}; Object.keys(f._cut).forEach(function (id) { if (picked.indexOf(id) < 0) delete f._cut[id]; });
    ok.forEach(function (q) { var p = '【' + q.q + '】\n' + keptLines(f, q).join('\n'), nt = text ? text + '\n\n' + p : p; if (nt.length <= LIMIT) text = nt; else skipped++; });
    if (f.response.value && f.response.dataset.auto !== f.response.value && !f.__askOk) { ask('以勾選題目的建議說法覆蓋目前內容？', '覆蓋').then(function (yes) { if (yes) { f.__askOk = true; onQuestionPick(f); f.__askOk = false; } }); return; }
    f.response.value = text;
    f.response.dataset.auto = f.response.value;
    var notes = [], nonOk = all.length - ok.length;
    if (nonOk) notes.push(nonOk + ' 題為待簽核、草稿或人員參考，未自動帶入；如需說明請自行摘要');
    if (skipped) notes.push('超過 5000 字，另 ' + skipped + ' 題未帶入；警訊已置頂保留，其餘請口頭說明或分次紀錄');
    if (rfc.length) notes.push('已置頂 ' + rfc.length + ' 則警訊（全站統一用語）');
    $('#qpickNote', f).textContent = notes.join('。');
    // v2.6：勾了紅旗題目 → 預勾本面向「警訊」行動計畫（可取消）
    if (all.some(function (q) { return (q.tags || []).indexOf('REDFLAG') >= 0 || (q.rf || []).length; })) {
      var rf = codes('行動計畫').filter(function (c) { return c.pack === f.pack.value && /(^|;)U-REDFLAG/.test(c.group || ''); })[0];
      if (rf && !vals(f, 'actions').length) { setChecked(f, 'actions', rf.code, true); setChecked(f, 'actions', 'NOACT', false); }
    }
    $('#respCount', f).textContent = f.response.value.length + ' / 5000';
    renderParts(f, ok);
  }
  /** v3.7 W16：自動填入的每一段可取消勾選（取代整段重打）；刪了哪些段落回饋給題目負責人 */
  function qLines(q) { return String(q.a || '').split('\n'); }
  function keptLines(f, q) { var cut = (f._cut || {})[q.id] || []; return qLines(q).filter(function (l, i) { return cut.indexOf(i) < 0; }); }
  function renderParts(f, ok) {
    var box = $('#respParts', f); if (!box) return;
    if (!ok.length) { box.innerHTML = ''; return; }
    box.innerHTML = '<details class="sub"' + (Object.keys(f._cut || {}).length ? ' open' : '') + '><summary>逐段保留或刪除（取消勾選＝不講這段）</summary>' + ok.map(function (q) {
      var cut = (f._cut || {})[q.id] || [];
      return '<div class="rpq"><div class="note">' + esc(q.q) + '</div>' + qLines(q).map(function (l, i) {
        return l.trim() ? '<label class="rpl"><input type="checkbox" data-pq="' + esc(q.id) + '" data-pi="' + i + '"' + (cut.indexOf(i) < 0 ? ' checked' : '') + '> ' + esc(l) + '</label>' : '';
      }).join('') + '</div>';
    }).join('') + '</details>';
    $$('input[data-pq]', box).forEach(function (x) {
      x.addEventListener('change', function (e) {
        e.stopPropagation();
        var id = x.getAttribute('data-pq'), i = +x.getAttribute('data-pi'), c = f._cut[id] = f._cut[id] || [];
        if (x.checked) f._cut[id] = c.filter(function (k) { return k !== i; }); else if (c.indexOf(i) < 0) c.push(i);
        if (!f._cut[id].length) delete f._cut[id];
        onQuestionPick(f); S.dirty = true;
      });
    });
  }
  function cutStr(f) {
    var c = f._cut || {}, picked = vals(f, 'qpick');
    return Object.keys(c).filter(function (id) { return c[id].length && picked.indexOf(id) >= 0; }).map(function (id) { return id + ':' + c[id].slice().sort(function (a, b) { return a - b; }).join(','); }).join(';');
  }

  function showAttachment(qid) {
    var m = modal('<div class="empty">載入附件中…</div>');
    api('attachment', { qid: qid, n: 1 }).then(function (a) {
      if (a.link && /^https:\/\//i.test(a.link)) m.body.innerHTML = '<a href="' + esc(a.link) + '" target="_blank" rel="noopener">開啟附件</a>';
      else if (!/^[A-Za-z0-9+/=\s]*$/.test(String(a.data || ''))) m.body.textContent = '附件格式不符，無法顯示'; // v4.8 L-01：插入 HTML 前驗證 base64
      else if (/^image\//.test(a.mime)) m.body.innerHTML = '<img alt="' + esc(a.name) + '" src="data:' + esc(a.mime) + ';base64,' + a.data + '">';
      else m.body.innerHTML = '<a download="' + esc(a.name) + '" href="data:' + esc(a.mime) + ';base64,' + a.data + '">下載 ' + esc(a.name) + '</a>';
    }).catch(function (e) { m.body.innerHTML = '<div class="msg err">' + esc(e.message) + '</div>'; });
  }

  function collect(f) { return Object.assign(v38Collect(f, collect0(f)), v41Collect(f)); }
  function collect0(f) {
    var resp = f.response.value.trim();
    var auto = f.response.dataset.auto;
    return {
      mrn: f.mrn.value.trim(), source: f.source.value, branch: f.branch ? f.branch.value : '', pack: f.pack.value,
      packs2: vals(f, 'packs2'), cat: f.cat.value.indexOf('QX:') === 0 ? 'QX' : f.cat.value, qids: vals(f, 'qpick'),
      question: f.question.value.trim(), response: resp, issues: vals(f, 'issues'), needs: vals(f, 'needs'),
      advice: f.advice.value.trim(), firstTeachback: tbFirst(f),
      teachback: (function () { var t1 = tbFirst(f); return t1 === 'FULL' || t1 === 'NA' ? t1 : radio(f, 'teachback'); })(),
      v30: true, v32: true, v34: true, ward: f.ward.value.trim(), age: f.age.value.trim(), poly: radio(f, 'poly') || '',
      tbItems: (function () { var o = {}; if (f.tbNA.checked) return o; tbCodes(f).forEach(function (c) { var v = radio(f, 'tb_' + c.code); if (v) o[c.code] = v; }); return o; })(),
      taskNa: (function () { var o = {}; if (!v40()) return o; $$('#tasks select', f).forEach(function (x) { if (x.value) o[x.name.slice(7)] = x.value; }); return o; })(),
      tasks: (function () { var o = {}; codes('行動計畫').filter(function (c) { return c.pack === f.pack.value && isPharmTask(c.code); }).forEach(function (c) { o[c.code] = radio(f, 'task_' + c.code) || 'N'; }); return o; })(),
      fuMode: (function () { var m = radio(f, 'fuMode'); return m === 'VISIT' || m === 'TEL' ? m : ''; })(), fuModeUi: radio(f, 'fuMode') || '',
      noFuReason: f.noFuReason.value, fuDone: collectFuDone(f), v36: true, v37: true, cutParts: cutStr(f), tbExcept: f.tbNA.checked || (v40() && tbFirst(f) === 'NA') ? f.tbExcept.value : '',
      coverage: vals(f, 'coverage'), supervisor: f.supervisor ? f.supervisor.value : '',
      actions: vals(f, 'actions'), caregiver: f.caregiver.checked,
      needFu: f.needFu.checked, fuDays: f.fuDays.value, fuRole: f.fuRole.value, needRef: f.needRef.checked,
      refRoles: vals(f, 'refRoles'), s1: radio(f, 's1'), s2: radio(f, 's2'), s3: radio(f, 's3'), satScale: 'V3_1-10',
      drugs: f._drugs.slice(),
      devices: activeDevices(f).map(function (c) {
        var st = f._dev[c];
        return { drug: c, kind: st.kind, methods: st.methods, results: st.results, errors: st.errors, aid: st.aid, operator: st.operator, verdict: st.verdict, ctx: st.ctx || [] };
      }),
      behaviors: vals(f, 'behaviors'), intervention: radio(f, 'intervention'),
      entry: f.getAttribute('data-entry') || '面向',
      autoEdited: cutStr(f) ? true : (auto ? auto.trim() !== resp : undefined),
      supervision: radio(f, 'supervision'), keyValue: f.keyValue ? f.keyValue.value.trim() : '',
      fillSec: f._t0 ? Math.round((Date.now() - f._t0) / 1000) : ''
    };
  }

  /** 回傳 [{field, text}]；field 對應表單 data-field，用於內嵌錯誤與進度條 */
  function localCheck(r) { return v38Check(r, localCheck0(r)); }
  function localCheck0(r) {
    var e = [];
    var add = function (field, text) { e.push({ field: field, text: text }); };
    if (!MRN_RE.test(r.mrn)) add('mrn', '病歷號（4–20 位英數字）');
    if (!r.source) add('source', '病人來源');
    if (WARD_IN[r.source] && !r.ward) add('ward', '病房（住院／出院前，例：8B-29/肝膽腸胃科）');
    else if (WARD_OUT[r.source] && !r.ward) add('ward', '科別（門診／急診，例：心臟血管內科）');
    else if (v501Dd(r.source) && !v501Has(r.ward)) add('ward', '科別（請從科別清單選擇）');
    var ag = parseInt(r.age, 10);
    if (r.age === '') add('age', '年齡'); else if (!(ag >= 0 && ag <= 120) || String(ag) !== r.age) add('age', '年齡（0–120 的整數）');
    if (ag >= 65 && !r.poly) add('poly', '長期用藥品項數（≥65 歲）');
    (r.fuDone || []).forEach(function (x) { if (!x.result) add('visit', '回診時追問「' + x.label + '」的追蹤結果'); });
    if (!r.pack) add('pack', '本次主要疾病');
    if (!r.response && !r.drugs.length) add('response', '醫療人員回應（或選擇藥品）');
    var nTb = Object.keys(r.tbItems || {}).length, needTb = tbList(r.pack).length;
    if (r.firstTeachback !== 'NA' && nTb && nTb < needTb) add('teachback', '教回（每一項都要選）');
    else if (!r.firstTeachback && !r.devices.length) add('teachback', needTb ? '教回（每一項都要選）' : '第一次教回結果');
    if ((r.firstTeachback === 'PART' || r.firstTeachback === 'NONE') && !r.teachback) add('teachback', '重新說明後的教回結果');
    if (isUgy() && r.supervision !== 'PRES' && r.supervision !== 'REV') add('supervision', '督導方式（教師在場或事後覆核）');
    if ((isUgy() || r.supervision === 'REV') && !r.supervisor) add('supervisor', '督導教師');
    if (!r.actions.length) add('actions', '病人回家要做（或選「本次不設定」）');
    if (!r.v38 && r.behaviors.length && !r.intervention) add('intervention', '介入結果');
    if (r.needRef && !r.refRoles.length) add('refRoles', '轉介職類');
    var hfm = $('#recForm'), hs = hfm && hfm._drugs ? haState(hfm) : { ha: [], any: false };
    if (r.fuModeUi === 'NONE' && (needNoFuReason(r.pack) || hs.any || (hfm && hfm._w06 && hfm._w06.length)) && !r.noFuReason) add('noFuReason', '本次不追蹤的理由');
    if (r.fuModeUi === 'NONE' && hs.any && r.noFuReason === 'HA_OTHER' && r.advice.length < 4) add('noFuReason', '不追蹤理由「其他」：請在全人照護建議（第 3 段下方「更多」）說明');
    if (hs.ha.length && r.firstTeachback === 'NA' && !r.tbExcept) add('tbExcept', '高警訊藥品無法教回的理由');
    r.devices.forEach(function (d) { if (!d.methods.length) add('devices', drug(d.drug).brand + ' 指導方式'); });
    if (v40()) Object.keys(r.tasks || {}).forEach(function (c) { if (r.tasks[c] === 'NA' && !(r.taskNa || {})[c]) add('actions', '藥師作業選「不適用」時請選理由'); });
    return e;
  }
  function showFieldErrors(f, miss) {
    $$('.ferr', f).forEach(function (x) { x.remove(); });
    $$('.haserr', f).forEach(function (x) { x.classList.remove('haserr'); });
    var first = null;
    miss.forEach(function (m) {
      var box = m.field === 'devices' ? $('#devCard', f) : $('[data-field="' + m.field + '"]', f);
      if (!box) return;
      box.classList.add('haserr');
      var d = document.createElement('div');
      d.className = 'ferr'; d.textContent = '請填寫：' + m.text;
      box.appendChild(d);
      if (!first) first = box;
    });
    if (first) { first.scrollIntoView({ behavior: 'smooth', block: 'center' }); var inp = $('input,select,textarea', first); if (inp) inp.focus({ preventScroll: true }); }
  }

  function submitRecord(f) {
    var r = collect(f);
    var miss = localCheck(r);
    var msg = $('#formMsg', f);
    showFieldErrors(f, miss);
    if (miss.length) { msg.innerHTML = '<div class="msg err">尚有 ' + miss.length + ' 項必填：' + esc(miss.map(function (m) { return m.text; }).join('、')) + '</div>'; return; }
    if (S.lastMrn && S.lastMrn !== r.mrn) { S.last = {}; } // 換病人時不沿用上次資料
    var btn = $('#submitBtn', f);
    btn.textContent = '寫入中…';
    // v2.4 U5：送出狀態條＋鎖定整張表單，伺服器回傳紀錄編號才解鎖
    var t0 = Date.now();
    f.classList.add('locked');
    var ctrls = $$('input,select,textarea,button', f).filter(function (x) { return !x.disabled; });
    ctrls.forEach(function (x) { x.disabled = true; });
    // v2.5 U11：寫入等待期間先列出本次行動計畫，藥師可先向病人說明；超過 10 秒提示網路較慢
    var actTexts = $$('input[name=actions]:checked', f).filter(function (x) { return x.value !== 'NOACT'; }).map(function (x) { return x.parentNode.textContent.trim(); });
    var preview = actTexts.length ? '<div class="msg ok preview"><b>可先向病人說明的行動計畫</b>（正式摘要存檔後產生）<ul>' + actTexts.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul></div>' : '';
    var tick = function () {
      var sec = Math.round((Date.now() - t0) / 1000);
      msg.innerHTML = '<div class="msg info submitting">已送出，寫入中（' + sec + ' 秒）…請勿關閉或重按' + (sec >= 10 ? '。網路較慢，仍在處理' : '') + '</div>' + preview;
    };
    tick();
    var timer = setInterval(tick, 1000);
    var unlock = function () { clearInterval(timer); f.classList.remove('locked'); ctrls.forEach(function (x) { x.disabled = false; }); };
    api('submit', { record: r }).then(function (res) {
      unlock();
      lastSource(r.source); if (WARD_IN[r.source]) { var wp = wardParse(r.ward); lastWard(wp.w ? wp.w + (wp.d ? '/' + wp.d : '') : ''); } // 不保存床號
      if (r.supervision) S.lastSup = r.supervision;
      if (r.supervisor) S.lastSupT = r.supervisor;
      resetDraft();
      var vs = (res.verdicts || []).map(function (v) { return drug(v.drug).brand + ' ' + (VERDICT_TEXT[v.verdict] || v.verdict); });
      // v4.7 D-07：重送時伺服器判定先前已寫入 → 不重寫
      toast(res.dup ? '這筆先前已存檔（紀錄編號 ' + res.recordId + '），本次重送未重複寫入；若有修改請用「建立更正紀錄」' : '已存檔（紀錄編號 ' + res.recordId + '）' + (vs.length ? '：' + vs.join('、') : ''));
      if (res.summary) showSummary(res.summary, res.recordId);
      go('home');
    }).catch(function (e) {
      unlock();
      // v5.5.2：非內容問題（暫停寫入、忙碌、斷線、伺服器錯誤、登入逾時）→ 排入「待送出」自動補送，藥師可直接接下一位（送出識別碼防重複）
      if (obRetryable(e)) { obAdd(r, f, e); resetDraft(); btn.textContent = '送出紀錄'; go('home'); return; }
      // v4.7 D-07：忙碌、連線中斷或伺服器錯誤可直接再送（送出識別碼防重複）；其餘為內容問題
      msg.innerHTML = e.code === 'BUSY' || e.code === 'NET' || e.code === 'SERVER' || (e.status >= 500) ?
        '<div class="msg err">系統忙碌或連線中斷，這筆尚未確認存檔；資料仍在畫面上，請再按一次送出（不會重複存檔）。</div>' :
        e.code === 'LOCKED' ? '<div class="msg err"><b>未存檔：系統暫停寫入（管理者處理中）</b>。這與您填寫的內容無關，<b>不需要修改任何欄位</b>。畫面內容已保留，請勿關閉此頁；稍後或接獲通知後再按一次「送出」即可（不會重複存檔）。</div>' :
        e.code === 'VALIDATION' || e.code === 'INPUT' ? '<div class="msg err"><b>未存檔：尚需補填</b>　' + esc(e.message) + '<br>補完後再按送出；已填內容都保留。</div>' :
        '<div class="msg err">未存檔：' + esc(e.message) + '（已填內容保留，可再按送出）</div>';
      btn.textContent = '送出紀錄';
    });
  }

  /* ---------- 病人版摘要 ---------- */
  function summaryHtml(s) {
    var drugs = (s.drugs || []).map(function (d) {
      return '<div class="sdrug"><h4>' + esc(d.brand) + '</h4>' +
        (d.steps && d.steps.length ? '<ol>' + d.steps.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ol>' : '') +
        (d.diff ? '<p>' + esc(d.diff) + '</p>' : '') +
        (d.how ? '<p><b>怎麼用：</b>' + esc(d.how) + '</p>' : '') +
        (d.store ? '<p><b>保存：</b>' + esc(d.store) + '</p>' : '') +
        (d.redflags && d.redflags.length ? '<div class="red">' + d.redflags.map(esc).join('\n') + '</div>' : '') + '</div>';
    }).join('');
    return '<div id="summary"><div class="sum-title">' + esc(s.hospital) + '　用藥與照護重點</div>' +
      '<div class="note">' + esc(s.date) + '｜' + esc(s.packName) + '｜' + esc(s.roleText) + '說明</div>' +
      (drugs ? '<h3>今天說明的藥品</h3>' + drugs : '') +
      (s.multiRules && s.multiRules.length ? '<h3>多種吸入或外用藥一起用時</h3><ul>' + s.multiRules.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>' : '') +
      (s.answers && s.answers.length ? '<h3>今天說明的內容</h3>' + s.answers.map(function (x) { return '<div class="sqa"><b>' + esc(x.q) + '</b><div class="pre">' + esc(x.a) + '</div></div>'; }).join('') :
        (s.topics.length ? '<h3>今天說明的內容</h3><ul>' + s.topics.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>' : '')) +
      (s.response ? '<h3>' + (s.answers && s.answers.length ? '補充說明' : (s.topics.length ? '說明' : '今天說明的內容')) + '</h3><div class="pre">' + esc(s.response) + '</div>' : '') +
      (s.actions.length ? '<h3>回家後我要做的事</h3><ul>' + s.actions.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>' : '') +
      (s.redflags ? '<h3>出現以下情況請立即就醫</h3><div class="red">' + esc(s.redflags) + '</div>' : '') +
      (s.fuDue ? '<h3>下次追蹤</h3><p>我們將在 ' + esc(s.fuDue) + ' 前後與您聯繫或於回診時確認' +
        (s.nextCheck && s.nextCheck.length ? '以下事項：</p><ul>' + s.nextCheck.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>' : '。</p>') : '') +
      '<p class="note">藥品劑量與次數請依藥袋或醫師指示。本摘要不含病歷號碼；如有疑問請洽原診療團隊或藥局。</p></div>';
  }
  function showSummary(s, recId) {
    var m = modal(summaryHtml(s) + '<p class="note no-print">發現錯誤？已送出的紀錄不能刪除，以保持紀錄可信；請在「病人照護主頁」為此病人新增一筆更正紀錄並於回應註明' + (recId ? '更正 ' + esc(recId) : '更正原紀錄編號') + '。</p>');
    var bar = $('.actions-bar', m.box);
    var p = document.createElement('button');
    p.type = 'button'; p.className = 'btn'; p.textContent = '列印病人版摘要';
    p.addEventListener('click', function () { $('#printArea').innerHTML = summaryHtml(s); window.print(); });
    bar.insertBefore(p, bar.firstChild);
  }

  /* ---------- 我的待辦 ---------- */
  function setTaskBadge(t) {
    var n = t.followups.filter(function (f) { return f.overdue || f.due <= today(); }).length + t.referrals.length + ((t.reviews || {}).mine || []).length;
    var b = $('#taskBadge');
    if (b) { b.textContent = n; b.classList.toggle('hidden', !n); }
  }
  function refreshTaskBadge() {
    api('tasks').then(function (t) { S.tasks = t; setTaskBadge(t); }).catch(function () {});
  }

  function viewTasks(view) {
    view.innerHTML = '<div class="card"><h2>待追蹤病人</h2><div class="sk"><div class="skel"></div><div class="skel"></div></div></div>';
    vapi('tasks').then(function (t) {
      S.tasks = t; setTaskBadge(t);
      var ctxHtml = function (c) {
        c = c || {};
        var rows = [];
        if (c.date) rows.push('上次紀錄 ' + c.date);
        if (c.drugs && c.drugs.length) rows.push('藥品：' + c.drugs.join('、'));
        if (c.behaviors && c.behaviors.length) rows.push('發現：' + c.behaviors.join('、') + (c.intervention ? ' → 介入：' + c.intervention : ''));
        if (c.teachback) rows.push('教回：' + c.teachback);
        return rows.length ? '<div class="ctx note">' + rows.map(esc).join('<br>') + '</div>' : '';
      };
      var resOpts = codes('追蹤結果').map(function (c) { return '<option value="' + esc(c.code) + '">' + esc(c.text) + '</option>'; }).join('');
      var refOpts = codes('轉介結果').map(function (c) { return '<option value="' + esc(c.code) + '">' + esc(c.text) + '</option>'; }).join('');
      // v2.5 U8：依到期分組；每筆一行摘要，點開才展開表單；完成後原地收合，不重載整頁
      var td = today(), wk = ymdAdd(td, 7);
      var grp = function (f) { if (v46() && f.mode === 'VISIT') return f.due < td ? 'vpast' : 'visit'; return (f.overdue || f.due < td) ? 'over' : f.due === td ? 'today' : f.due <= wk ? 'week' : 'later'; };
      var G = v46() ? [['over', '主動聯絡：逾期'], ['today', '主動聯絡：今天'], ['week', '主動聯絡：7 天內'], ['later', '主動聯絡：之後'], ['vpast', '等病人回診：已過預定回診日（不算逾期，回診建立紀錄時會跳出）'], ['visit', '等病人回診']]
        : [['over', '逾期'], ['today', '今天到期'], ['week', '7 天內到期'], ['later', '之後到期']];
      var total = (v46() ? v46Fus(t).length + v46Refs(t).length : t.followups.length + t.referrals.length), openAll = total <= 3;
      var fus = (v46() ? v46Fus(t) : t.followups).slice().sort(function (x, y) { return x.due < y.due ? -1 : x.due > y.due ? 1 : 0; });
      var fuItem = function (f) {
        return '<details class="task"' + (openAll ? ' open' : '') + '><summary><b>' + esc(f.packName) + '</b>　' + (f.v50 && f.v50.probs.length ? '<span class="tag bad">殘存 ' + f.v50.probs.length + '</span> ' : '') + whoTxt(f) + (f.test ? ' <span class="tag">測試</span>' : '') +
          '　<span class="' + (grp(f) === 'over' ? 'overdue' : '') + '">到期 ' + esc(f.due) + (grp(f) === 'over' ? '（逾期）' : '') + '</span>' +
          (f.mine ? ' <span class="tag ok">我建立</span>' : ' <span class="tag">' + esc(f.role) + '</span>') + (f.claim ? ' <span class="tag">' + esc(f.claim.who) + ' 處理中</span>' : '') + (f.nc ? ' <span class="tag bad">未接通 ' + f.nc + ' 次</span>' : '') + (f.mode === 'VISIT' ? ' <span class="tag">回診時追問</span>' : '') + (f.hasBehaviors ? ' <span class="tag bad">需確認行為</span>' : '') + '</summary>' +
          '<form data-fu="' + esc(f.id) + '" data-beh="' + (f.hasBehaviors ? '1' : '') + '" data-label="' + esc(f.packName + ' 末四碼 ' + f.last4) + '">' + ctxHtml(f.ctx) +
          '<div class="row two"><div><label class="f">追蹤結果</label><select name="result"><option value="">請選擇</option>' + resOpts + '</select></div>' +
          '<div><label class="f">說明</label><select name="noteCode"><option value="">（選填）</option>' + FU_NOTE.map(function (x) { return '<option value="' + x[0] + '">' + x[1] + '</option>'; }).join('') + '</select>' +
          '<input type="text" name="note" maxlength="1000" placeholder="補充（選「其他」時必填）" aria-label="說明補充"></div></div>' +
          (f.hasBehaviors ? '<label class="f">上次發現的不當用藥行為是否仍持續？ <span class="req">*</span></label><div class="chips">' +
            chip('persist', 'N', '已改善', false, 'radio') + chip('persist', 'Y', '仍持續', false, 'radio') + '</div>' +
            (S.boot.v38 ? '<label class="f">問題狀態 <span class="req">*</span> <span class="note">（PCNE：不明／已解決／部分解決／未解決）</span></label><select name="probStatus"><option value="">請選擇</option>' +
            Object.keys(V38_PROB).map(function (k) { return '<option value="' + k + '">' + V38_PROB[k] + '</option>'; }).join('') + '</select>' : '') : '') +
          (f.outcomes.length ? '<label class="f">結果項目 <span class="note">沒問到的保持「沒問」</span></label>' + outsHtml(f.outcomes, function (o) { return 'o_' + o.code; }) : '') +
          (f.kv ? '<label class="f">' + esc(f.kv.label) + '（' + f.kv.min + '–' + f.kv.max + ' ' + esc(f.kv.unit) + '，選填）</label><input type="number" name="keyValue" class="kv" min="' + f.kv.min + '" max="' + f.kv.max + '" step="' + f.kv.step + '" inputmode="decimal">' : '') +
          '<div class="actions-bar">' + pidBtn(f.recordId) + '<button type="button" class="btn small ghost" data-claim="' + esc(f.id) + '"' + (f.claim ? ' data-rel="1">釋出' : '>我來處理') + '</button><button type="button" class="btn small ghost" data-nc="' + esc(f.id) + '" title="今天聯絡不到：記 1 次，改天換時段再試；不同日累計 3 次自動結案為失聯，並排 7 天後再試 1 次">未接通</button><button type="button" class="btn small ghost" data-ho="' + esc(f.id) + '" title="這次無法完成：選原因與下次動作日，追蹤改到那天">交接／延後</button><button type="button" class="btn small ghost" data-redo="' + esc(f.pack) + '">再次指導</button><button class="btn small">完成追蹤</button></div>' +
          '<div class="hobox hidden" data-hobox="' + esc(f.id) + '"><div class="row two"><div><label class="f">交接原因 <span class="req">*</span></label><select name="hoReason"><option value="">請選擇</option>' +
          HANDOFF.map(function (x) { return '<option value="' + x[0] + '">' + x[1] + '</option>'; }).join('') + '</select></div>' +
          '<div><label class="f">下次動作日 <span class="req">*</span></label><input type="date" name="hoNext" min="' + ymdAdd(today(), 1) + '" max="' + ymdAdd(today(), 90) + '"></div></div>' +
          '<label class="f">補充（選「其他」必填）</label><input type="text" name="hoNote" maxlength="200">' +
          '<div class="actions-bar"><button type="button" class="btn small" data-hogo="' + esc(f.id) + '">送出交接</button></div></div></form></details>';
      };
      var fuHtml = G.map(function (g) {
        var items = fus.filter(function (f) { return grp(f) === g[0]; });
        return items.length ? '<div class="tgroup ' + g[0] + '"><h3>' + g[1] + '（<span data-gn>' + items.length + '</span>）</h3>' + items.map(fuItem).join('') + '</div>' : '';
      }).join('');
      var refs = (v46() ? v46Refs(t) : t.referrals).slice().sort(function (x, y) { return y.days - x.days; });
      var refHtml = refs.map(function (x) {
        return '<details class="task"' + (openAll ? ' open' : '') + '><summary><b>' + esc(x.packName) + '</b>　' + whoTxt(x) +
          '　發出 ' + esc(x.sent) + '（第 ' + esc(x.days) + ' 天）' + (x.days > 7 ? ' <span class="tag bad">超過 7 天</span>' : '') + '</summary>' +
          '<form data-ref="' + esc(x.id) + '" data-label="' + esc(x.packName + ' 末四碼 ' + x.last4) + '">' + ctxHtml(x.ctx) +
          '<div class="row two"><div><label class="f">處理結果</label><select name="result"><option value="">請選擇</option>' + refOpts + '</select></div>' +
          '<div><label class="f">說明</label><input type="text" name="note" maxlength="1000"></div></div>' +
          (v41() ? '<div><label class="f">原需求是否已解決 <span class="req">*</span></label><select name="solved"><option value="">請選擇</option><option value="Y">已解決</option><option value="N">未解決</option><option value="U">不明</option></select></div>' : '') +
          '<div class="actions-bar">' + (v41() && x.state === '待受理' ? '<button type="button" class="btn small ghost" data-racc="' + esc(x.id) + '">受理</button> ' : (v41() && x.state === '已受理' ? '<span class="tag">已受理</span> ' : '')) +
          '<button class="btn small">完成轉介</button></div></form></details>';
      }).join('');
      view.innerHTML = (v46() && v46Lv() >= 4 ? '<div class="note no-print v46testbar"><label><input type="checkbox" id="v46test"' + (S.v46test ? ' checked' : '') + '> 顯示測試病歷號（TEST0101–TEST0199）</label></div>' : '') +
        '<div class="card" id="fuCard"><h2>追蹤（<span id="fuN">' + fus.length + '</span>）</h2>' + (fus.length ? fuHtml : '<div class="empty">沒有待辦追蹤</div>') + '</div>' +
        '<div class="card" id="refCard"><h2>轉介給我的職類（<span id="refN">' + refs.length + '</span>）</h2>' + (refs.length ? refHtml : '<div class="empty">沒有待受理轉介</div>') + '</div>' +
        reviewHtml(t.reviews || {}, ctxHtml);
      bindChips(view);
      if ($('#v46test', view)) $('#v46test', view).addEventListener('change', function () { S.v46test = this.checked; route(); });
      if (S.focusFu) { var ff = $('form[data-fu="' + S.focusFu + '"]', view); S.focusFu = ''; if (ff) { var dd = ff.closest('details'); dd.open = true; setTimeout(function () { dd.scrollIntoView({ block: 'start' }); }, 0); } }
      $$('[data-ho]', view).forEach(function (b) {
        b.addEventListener('click', function () { var bx = $('[data-hobox="' + b.getAttribute('data-ho') + '"]', view); bx.classList.toggle('hidden'); if (!bx.classList.contains('hidden')) $('select', bx).focus(); });
      });
      $$('[data-hogo]', view).forEach(function (b) {
        b.addEventListener('click', function () {
          var bx = b.closest('.hobox'), rs = $('[name=hoReason]', bx).value, nx = $('[name=hoNext]', bx).value, nt = $('[name=hoNote]', bx).value.trim();
          if (!rs) return toast('請選交接原因', 'err');
          if (!nx) return toast('請選下次動作日', 'err');
          if (rs === 'OTHER' && nt.length < 2) return toast('選「其他」請簡述原因', 'err');
          b.disabled = true;
          api('handoff', { id: b.getAttribute('data-hogo'), reason: rs, next: nx, note: nt }).then(function (r) { toast('已交接，追蹤改到 ' + r.due); S.homeCache = null; route(); })
            .catch(function (er) { b.disabled = false; toast(er.message, 'err'); });
        });
      });
      $$('form[data-rv]', view).forEach(function (f) {
        f.addEventListener('submit', function (e) {
          e.preventDefault();
          var res = radio(f, 'rvres');
          if (!res) return toast('請選擇覆核結果', 'err');
          if (res === '需修正' && !f.fb.value.trim()) { f.fb.focus(); return toast('需修正時請寫回饋', 'err'); }
          var btn = f.querySelector('button'); btn.disabled = true; btn.textContent = '寫入中…';
          api('review', { id: f.getAttribute('data-rv'), result: res, feedback: f.fb.value.trim() }).then(function () {
            var d = f.closest('details.task'), ok = document.createElement('div');
            ok.className = 'task done'; ok.setAttribute('role', 'status'); ok.textContent = '✓ 已覆核：' + f.getAttribute('data-label') + '（' + res + '）';
            d.parentNode.replaceChild(ok, d);
            var n = $('#rvN'); if (n) n.textContent = Math.max(0, +n.textContent - 1);
          }).catch(function (er) { toast(er.message, 'err'); btn.disabled = false; btn.textContent = '送出覆核'; });
        });
      });
      $$('[data-redo]', view).forEach(function (bt) {
        bt.addEventListener('click', function () { var p = bt.getAttribute('data-redo'); startRecord({ pack: packLive(p) ? p : '', entry: '待辦' }); });
      });
      var done = function (f, kind) {
        var id = f.getAttribute(kind === 'fu' ? 'data-fu' : 'data-ref');
        var d = f.closest('details.task'), g = d.closest('.tgroup');
        var ok = document.createElement('div');
        ok.className = 'task done'; ok.setAttribute('role', 'status');
        ok.textContent = '✓ 已完成' + (kind === 'fu' ? '追蹤' : '轉介') + '：' + f.getAttribute('data-label');
        d.parentNode.replaceChild(ok, d);
        if (g) { var gn = $('[data-gn]', g); gn.textContent = Math.max(0, +gn.textContent - 1); }
        if (S.tasks) {
          if (kind === 'fu') S.tasks.followups = S.tasks.followups.filter(function (x) { return x.id !== id; });
          else S.tasks.referrals = S.tasks.referrals.filter(function (x) { return x.id !== id; });
          setTaskBadge(S.tasks);
          var n = kind === 'fu' ? S.tasks.followups.length : S.tasks.referrals.length;
          $(kind === 'fu' ? '#fuN' : '#refN').textContent = n;
          if (!n) { var em = document.createElement('div'); em.className = 'empty'; em.textContent = kind === 'fu' ? '沒有待辦追蹤' : '沒有待受理轉介'; $(kind === 'fu' ? '#fuCard' : '#refCard').appendChild(em); }
        }
      };
      $$('[data-claim]', view).forEach(function (b) {
        b.addEventListener('click', function () {
          b.disabled = true;
          api('claim', { id: b.getAttribute('data-claim'), release: !!b.getAttribute('data-rel') }).then(function () { route(); })
            .catch(function (er) { b.disabled = false; toast(er.message, 'err'); });
        });
      });
      $$('[data-nc]', view).forEach(function (b) { // v3.5 K24
        b.addEventListener('click', function () {
          b.disabled = true;
          api('nocontact', { id: b.getAttribute('data-nc') }).then(function (r) {
            toast(r.lost ? '已累計 ' + r.count + ' 次未接通，結案為失聯' + (r.retry ? '；已排 ' + r.retry.due + ' 再試 1 次' : '') : '已記錄未接通第 ' + r.count + ' 次，請改天換時段再試', 'ok');
            S.homeCache = null; route();
          }).catch(function (er) { b.disabled = false; toast(er.message, 'err'); });
        });
      });
      if (typeof v50FuEnhance === 'function') v50FuEnhance(view, t);
      $$('form[data-fu]', view).forEach(function (f) {
        f.addEventListener('submit', function (e) {
          e.preventDefault();
          if (!f.result.value) { f.result.classList.add('haserr'); f.result.focus(); return toast('請選擇追蹤結果', 'err'); }
          if (f.noteCode && f.noteCode.value === 'OTHER' && f.note.value.trim().length < 2) { f.note.focus(); return toast('說明選「其他」請簡述', 'err'); }
          var persist = radio(f, 'persist');
          if (f.getAttribute('data-beh') && persist && f.probStatus && !f.probStatus.value) { f.probStatus.focus(); return toast('請選問題狀態', 'err'); }
          if (f.getAttribute('data-beh') && !persist) {
            var pb = f.querySelector('input[name=persist]').closest('.chips');
            if (!f.querySelector('.ferr')) { var d = document.createElement('div'); d.className = 'ferr'; d.textContent = '請確認上次發現的不當用藥行為是否仍持續'; pb.parentNode.insertBefore(d, pb.nextSibling); }
            pb.scrollIntoView({ behavior: 'smooth', block: 'center' });
            return;
          }
          var v50d = typeof v50FuCollect === 'function' ? v50FuCollect(f) : null;
          if (v50d && v50d.miss) { var dx = f.querySelector('.v50fu'); if (dx) dx.scrollIntoView({ behavior: 'smooth', block: 'center' }); return toast('殘存問題尚有 ' + v50d.miss + ' 條未選處置（或未選理由）', 'err'); }
          var btn = f.querySelector('button:not([type=button])');
          btn.disabled = true; btn.textContent = '寫入中…';
          var yn = {};
          $$('.orow input[type=radio]:checked', f).forEach(function (x) { if (x.value) yn[x.name.slice(2)] = x.value; });
          api('followup', { id: f.getAttribute('data-fu'), result: f.result.value, outcomesYN: yn, note: f.note.value, noteCode: f.noteCode ? f.noteCode.value : '', persist: persist,
            probStatus: f.probStatus ? f.probStatus.value : '', v50: v50d ? { at: v50d.at, disp: v50d.disp } : undefined, v38: !!S.boot.v38, keyValue: f.keyValue ? f.keyValue.value.trim() : '' })
            .then(function () { done(f, 'fu'); })
            .catch(function (er) { toast(er.message, 'err'); btn.disabled = false; btn.textContent = '完成追蹤'; });
        });
      });
      $$('[data-racc]', view).forEach(function (b) {
        b.addEventListener('click', function () {
          b.disabled = true;
          api('refAccept', { id: b.getAttribute('data-racc') }).then(function () { b.outerHTML = '<span class="tag">已受理</span>'; toast('已受理'); })
            .catch(function (er) { b.disabled = false; toast(er.message, 'err'); });
        });
      });
      $$('form[data-ref]', view).forEach(function (f) {
        f.addEventListener('submit', function (e) {
          e.preventDefault();
          if (!f.result.value) return toast('請選擇處理結果', 'err');
          if (f.solved && !f.solved.value) return toast('請選擇原需求是否已解決', 'err');
          var btn = f.querySelector('button');
          btn.disabled = true; btn.textContent = '寫入中…';
          api('referral', { id: f.getAttribute('data-ref'), result: f.result.value, note: f.note.value, solved: f.solved ? f.solved.value : '' })
            .then(function () { done(f, 'ref'); })
            .catch(function (er) { toast(er.message, 'err'); btn.disabled = false; btn.textContent = '完成轉介'; });
        });
      });
    }).catch(function (e) { view.innerHTML = '<div class="msg err">' + esc(e.message) + '</div>'; });
  }

  /** v3.7 W10：結果項目一律「有／沒有／沒問」；反向（發生即為不良事件）者集中為一組，不再逐項標籤 */
  function outsHtml(list, nameOf) {
    var row = function (o) {
      var n = nameOf(o);
      return '<div class="orow' + (o.reverse ? ' rev' : '') + '" role="radiogroup" aria-label="' + esc(o.text) + '"><span class="otext">' + esc(o.text) + '</span><span class="seg3">' +
        (v46() ? chip(n, 'Y', o.reverse ? '有發生' : '是', false, 'radio') + chip(n, 'N', o.reverse ? '沒發生' : '否', false, 'radio') // v4.6 R09：避免「未…：沒有」雙重否定；儲存值不變
          : chip(n, 'Y', '有', false, 'radio') + chip(n, 'N', '沒有', false, 'radio')) + chip(n, '', '沒問', true, 'radio') + '</span></div>';
    };
    var pos = list.filter(function (o) { return !o.reverse; }), neg = list.filter(function (o) { return o.reverse; });
    return (pos.length ? '<div class="outs">' + pos.map(row).join('') + '</div>' : '') +
      (neg.length ? '<div class="group-label">' + (v46() ? '追蹤期間有沒有發生下列情形（有發生＝需要處理）' : '追蹤期間有沒有發生下列情形（選「有」＝需要處理）') + '</div><div class="outs negs">' + neg.map(row).join('') + '</div>' : '');
  }

  /* ---------- v3.8.0 第16輪：A03 主題模組、A08 簽核數、C01–C06 行為與介入、D01 五段、D02 指導對象、D03 轉介單一入口、E01–E05 全人快篩、F03 ---------- */
  var V38_PROB = { O0: '不明', O1: '已解決', O2: '部分解決', O3: '未解決' };
  var V38_BEHG = [['服藥量與時間', ['M01', 'M02', 'M03', 'M14']], ['用法與技術', ['M04']], ['來源與重複', ['M05', 'M06', 'M10']], ['保存與併用', ['M07', 'M09']],
    ['自我監測與求助', ['M08', 'M13']], ['其他', ['M11']]];
  var V38_ISSUE_ROLE = { P11: 'PHY', P12: 'OT', P13: 'PHY', P21: 'PSY', P24: 'PSY', P22: 'NUR', P31: 'SW', P32: 'SW', P33: 'DIET', P41: 'SW', P42: 'SW', P43: 'PSY', P51: 'CM', P52: 'CM' };
  function v38IsMod(code) { var v = S.boot && S.boot.v38; return !!(v && (v.modules || []).some(function (m) { return m.code === code; })); }
  function v38Move(node, parent, before) { if (node && parent) parent.insertBefore(node, before || null); return node; }
  function v38Card(sec, title, id) { var c = document.createElement('div'); c.className = 'card'; c.setAttribute('data-sec', sec); if (id) c.id = id; c.innerHTML = '<h2>' + esc(title) + '</h2>'; return c; }
  function v38Enhance(f, pre) {
    var V = S.boot.v38;
    f._v38 = true; f._modAuto = {};
    // D01 五段進度
    var prog = $('#prog', f);
    prog.innerHTML = [['1', '病人'], ['2', '藥品'], ['3', '衛教內容'], ['4', '發現與介入'], ['5', '結果與後續']].map(function (x) {
      return '<span data-step="' + x[0] + '" data-label="' + x[1] + '" role="button" tabindex="0">' + x[1] + '</span>'; }).join('');
    $$('[data-step]', prog).forEach(function (el) {
      var go2 = function () { var sec = $('[data-sec="' + el.getAttribute('data-step') + '"]:not(.hidden)', f); if (sec) sec.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
      el.addEventListener('click', go2);
      el.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go2(); } });
    });
    // D02 指導對象（病人卡）；照顧者在場由此推導
    var tg = document.createElement('div'); tg.setAttribute('data-field', 'target');
    tg.innerHTML = '<label class="f">本次指導對象 <span class="req">*</span></label><div class="chips">' +
      Object.keys(V.target).map(function (k) { return chip('target', k, V.target[k], k === 'PT', 'radio'); }).join('') + '</div><div class="hint">選照顧者時，教回由照顧者回答。</div>';
    v38Move(tg, $('[data-sec="1"]', f), $('#visitBox', f));
    var cgT = $('#cg', f).closest('.toggle'); cgT.classList.add('hidden'); if (cgT.nextElementSibling && cgT.nextElementSibling.classList.contains('hint')) cgT.nextElementSibling.classList.add('hidden');
    $$('[data-field="teachback"] .hint', f).forEach(function (h) { h.textContent = h.textContent.replace('病人無法溝通但照顧者在場，由照顧者回答並勾「照顧者在場」。', '指導對象選照顧者時，由照顧者回答。'); });
    // A03 主題模組＋A08 簽核數；A10 共病直接展開
    var packCard = f.pack.closest('.card'); packCard.setAttribute('data-sec', '3');
    var md = document.createElement('div'); md.setAttribute('data-field', 'modules');
    md.innerHTML = (V.modules.length ? '<label class="f">主題模組（可複選）<span class="note">特殊製劑、小兒科用藥、器官移植、術前術後、檢驗值等；依藥品自動勾，可修改</span></label><div class="chips" id="modChips">' +
      V.modules.map(function (m) { return chip('modules', m.code, m.name); }).join('') + '</div>' : '') + '<div class="note" id="signNote"></div><div id="apHfBox" class="msg warn hidden" role="status"></div>';
    v38Move(md, packCard, $('#packNote', f));
    var d2 = $('#packs2', f).closest('details'); if (d2) { d2.open = true; $('summary', d2).textContent = '同時照護的其他疾病（可複選）'; }
    if (pre && pre.pack && v38IsMod(pre.pack)) { setChecked(f, 'modules', pre.pack, true); f.pack.value = 'MED'; onPackChange(f); }
    // C01–C04 發現與介入
    var bc = $('#behaviors', f).closest('.card'); bc.setAttribute('data-sec', '4'); $('h2', bc).textContent = '發現與介入';
    var note0 = $('.note', bc); if (note0) note0.textContent = '先選本次是否評估過用藥行為；有發現才勾行為與介入。';
    var ev = document.createElement('div'); ev.setAttribute('data-field', 'behEval');
    ev.innerHTML = '<label class="f">本次用藥行為評估 <span class="req">*</span></label><div class="chips">' + chip('behEval', 'FOUND', '有發現', false, 'radio') + chip('behEval', 'NONE', '評估後未發現', false, 'radio') + chip('behEval', 'NA', '沒做', false, 'radio') + '</div>';
    v38Move(ev, bc, $('#behaviors', f));
    v38Move($('#misuseHint', f), bc, $('#behaviors', f)); // C06 提問引導放評估題下方
    var wrap = document.createElement('div'); wrap.id = 'behWrap'; wrap.className = 'hidden'; wrap.setAttribute('data-field', 'behaviors');
    var beh = $('#behaviors', f); beh.classList.remove('collapsed'); if ($('#behMore', f)) $('#behMore', f).remove();
    V38_BEHG.forEach(function (g) {
      var labs = g[1].map(function (c) { var x = $('input[name="behaviors"][value="' + c + '"]', beh); return x && x.closest('label'); }).filter(Boolean);
      if (!labs.length) return;
      var gl = document.createElement('div'); gl.className = 'group-label'; gl.textContent = g[0]; wrap.appendChild(gl);
      var ch = document.createElement('div'); ch.className = 'chips'; labs.forEach(function (l) { l.classList.remove('more'); ch.appendChild(l); }); wrap.appendChild(ch);
    });
    var m12 = $('input[name="behaviors"][value="M12"]', beh); if (m12) m12.closest('label').remove(); // C02 併入 M01＋停藥原因
    $$('label', beh).forEach(function (l) { var ch = document.createElement('div'); ch.className = 'chips'; ch.appendChild(l); wrap.appendChild(ch); }); // 未分組者（新代碼）
    beh.remove();
    wrap.insertAdjacentHTML('beforeend',
      '<div data-field="stopReason" id="srBox" class="hidden sub-q"><label class="f">自行停藥的原因 <span class="req">*</span></label><select name="stopReason"><option value="">請選擇</option>' +
        Object.keys(V.stopR).map(function (k) { return '<option value="' + k + '">' + esc(V.stopR[k]) + '</option>'; }).join('') + '</select></div>' +
      '<div data-field="behNote" id="bnBox" class="hidden sub-q"><label class="f">其他行為說明 <span class="req">*</span></label><input type="text" name="behNote" maxlength="200"></div>' +
      '<div id="bdBox" class="hidden"><label class="f">關聯藥品（選填）</label><div class="chips" id="behDrugs"></div></div>' +
      '<div data-field="ivMethods"><label class="f">介入方式（可複選） <span class="req">*</span></label><div class="chips">' + Object.keys(V.ivm).map(function (k) { return chip('ivMethods', k, V.ivm[k]); }).join('') + '</div></div>' +
      '<div data-field="accept"><label class="f">病人接受度 <span class="req">*</span></label><div class="chips">' + Object.keys(V.acc).map(function (k) { return chip('accept', k, V.acc[k], false, 'radio'); }).join('') + '</div>' +
        '<div class="hint">追蹤時再記錄問題是否解決（已解決／部分解決／未解決／不明）。</div></div>');
    v38Move(wrap, bc, $('#ivBox', f));
    $('#ivBox', f).classList.add('hidden'); $('#ivBox', f).removeAttribute('data-field');
    // E01–E05 全人快篩（取代選填摺疊）
    var ow = $('#optWhole', f), sc = v38Card('4', '全人快篩', 'scrCard');
    sc.insertAdjacentHTML('beforeend', '<div class="note">每題選「無／有／沒做」；選「有」再勾細項。<span id="scrReq" class="req hidden">本次必填（≥65 歲、住院、出院前或含高警訊藥品）</span></div><div data-field="screen" id="scrRows"></div>' +
      '<div id="siBox" class="msg err hidden" role="alert"><b>有自殺或自傷想法：</b>請當場評估安全、不讓病人獨處；提供 1925 安心專線（24 小時）；有立即危險撥 119。須在「跨職類需求與轉介」建立轉介（醫師、臨床心理師或社工師）。</div>' +
      '<details class="sub"><summary>其他需求（靈性、價值觀，選填）</summary><div class="chips" id="scrOther"></div><div class="hint">建議轉介社工師或臨床心理師。</div></details><div class="note" id="scrSug"></div>');
    var rows = $('#scrRows', sc);
    Object.keys(V.screen).forEach(function (k) {
      var row = document.createElement('div'); row.className = 'orow';
      row.innerHTML = '<span class="otext">' + esc(V.screen[k][0]) + '</span><span class="seg3">' + chip('scr_' + k, 'N', '無', false, 'radio') + chip('scr_' + k, 'Y', '有', false, 'radio') + chip('scr_' + k, 'U', '沒做', false, 'radio') + '</span>';
      rows.appendChild(row);
      var det = document.createElement('div'); det.className = 'chips hidden sub-q'; det.id = 'scrd_' + k;
      V.screen[k][1].forEach(function (c) { var x = $('input[name="issues"][value="' + c + '"]', ow); if (x) det.appendChild(x.closest('label')); });
      rows.appendChild(det);
    });
    ['P41', 'P42', 'P43'].forEach(function (c) { var x = $('input[name="issues"][value="' + c + '"]', ow); if (x) $('#scrOther', sc).appendChild(x.closest('label')); });
    var p53 = $('input[name="issues"][value="P53"]', ow); if (p53) p53.closest('label').remove();
    v38Move(sc, bc.parentNode, bc.nextSibling);
    // D01 結果與後續拆三卡；E04 關鍵數值移到回家要做與追蹤
    var oc = $('#taskWrap', f).closest('.card'); oc.setAttribute('data-sec', '5'); $('h2', oc).textContent = '教回';
    var c2 = v38Card('5', '回家要做與追蹤'), c3 = v38Card('5', '跨職類需求與轉介', 'xrCard');
    [$('[data-field="actions"]', oc), cgT, cgT.nextElementSibling, $('#covWrap', oc), $('[data-field="supervision"]', oc), $('[data-field="supervisor"]', oc), $('[data-field="fu"]', oc),
      $('#fuBox', oc), $('#haBox', oc), $('#w06Box', oc), $('#noFuBox', oc), $('#nextCheck', oc), $('#kvBox', ow)].forEach(function (n) { if (n) c2.appendChild(n); });
    var xr = document.createElement('div'); xr.setAttribute('data-field', 'xrole');
    xr.innerHTML = '<div class="hint">選職類後再選「當場已處理」或「建立轉介待辦」（需要對方接手才建轉介）。</div><div class="chips">' +
      codes('職類').filter(function (c) { return c.code !== 'EXT'; }).map(function (c) { return chip('xr', c.code, c.text); }).join('') + '</div><div id="xrRows"></div>';
    c3.appendChild(xr);
    var nrT = $('#nr', f).closest('.toggle'); [nrT, nrT.nextElementSibling, $('#refBox', f)].forEach(function (n) { if (n) { n.classList.add('hidden'); c3.appendChild(n); } });
    var adv = f.advice, advL = adv.previousElementSibling; if (advL && advL.tagName === 'LABEL') { advL.textContent = '其他照護建議（選填）'; c3.appendChild(advL); } c3.appendChild(adv);
    v38Move(c2, oc.parentNode, oc.nextSibling); v38Move(c3, oc.parentNode, c2.nextSibling);
    ow.classList.add('hidden');
    f.addEventListener('change', function (e) {
      var n = e.target.name || '';
      if (n === 'behEval') { $('#behWrap', f).classList.toggle('hidden', e.target.value !== 'FOUND'); if (e.target.value === 'FOUND' && !f.needFu.checked) { setFuMode(f, 'VISIT'); $('#fuAuto', f).classList.remove('hidden'); } }
      if (n === 'behaviors' || n === 'behEval') { var b = vals(f, 'behaviors'); $('#srBox', f).classList.toggle('hidden', b.indexOf('M01') < 0); $('#bnBox', f).classList.toggle('hidden', b.indexOf('M11') < 0); $('#ivBox', f).classList.add('hidden'); }
      if (n === 'modules' && e.target.checked && !f.pack.value) { f.pack.value = 'MED'; onPackChange(f); } // A05
      if (n === 'modules') renderQuestions(f);
      if (n === 'target') { f.caregiver.checked = e.target.value !== 'PT'; if (e.target.value !== 'PT' && f.tbExcept && !f.tbExcept.value) f.tbExcept.value = 'CG'; }
      if (/^scr_/.test(n)) { $('#scrd_' + n.slice(4), f).classList.toggle('hidden', e.target.value !== 'Y'); }
      if (n === 'xr') v38XrRows(f);
      if (n === 'issues' || /^scr_/.test(n)) v38Issues(f);
    });
  }
  function v38XrRows(f) {
    var keep = {}; $$('#xrRows input[type=radio]:checked', f).forEach(function (x) { keep[x.name] = x.value; });
    $('#xrRows', f).innerHTML = vals(f, 'xr').map(function (c) {
      var n = 'xr_' + c, v = keep[n] || '';
      return '<div class="orow"><span class="otext">' + esc(roleName(c)) + '</span><span class="seg3">' + chip(n, 'DONE', '當場已處理', v === 'DONE', 'radio') + chip(n, 'REF', '建立轉介待辦', v === 'REF', 'radio') + '</span></div>';
    }).join('');
  }
  function roleName(c) { var x = codes('職類').filter(function (y) { return y.code === c; })[0]; return x ? x.text : c; }
  function v38Issues(f) {
    var iss = v38IssueVals(f);
    $('#siBox', f).classList.toggle('hidden', iss.indexOf('P24') < 0);
    var sug = []; iss.forEach(function (c) { var r = V38_ISSUE_ROLE[c]; if (r && sug.indexOf(r) < 0 && vals(f, 'xr').indexOf(r) < 0) sug.push(r); });
    $('#scrSug', f).innerHTML = sug.length ? '建議轉介：' + sug.map(function (r) { return '<button type="button" class="btn small ghost" data-xradd="' + r + '">' + esc(roleName(r)) + '</button>'; }).join(' ') : '';
    $$('[data-xradd]', f).forEach(function (b) { b.onclick = function () { setChecked(f, 'xr', b.getAttribute('data-xradd'), true); v38XrRows(f); v38Issues(f); updateProgress(f); }; });
  }
  function v38IssueVals(f) {
    var V = S.boot.v38, out = [];
    vals(f, 'issues').forEach(function (c) {
      var dom = Object.keys(V.screen).filter(function (k) { return V.screen[k][1].indexOf(c) >= 0; })[0];
      if (!dom || radio(f, 'scr_' + dom) === 'Y') out.push(c);
    });
    return out;
  }
  function v38Sync(f) {
    var V = S.boot.v38;
    // A03 依藥品自動勾模組（每藥只自動一次，可取消）
    f._drugs.forEach(function (c) { var d = drug(c); if (!d) return; d.packs.forEach(function (pk) { if (v38IsMod(pk) && !f._modAuto[c + pk]) { f._modAuto[c + pk] = 1; setChecked(f, 'modules', pk, true); } }); });
    // C03 關聯藥品
    var bd = $('#behDrugs', f), keep = vals(f, 'behDrugs');
    if (bd && bd.getAttribute('data-k') !== f._drugs.join(',')) { bd.setAttribute('data-k', f._drugs.join(',')); bd.innerHTML = f._drugs.map(function (c) { var d = drug(c); return chip('behDrugs', c, d ? d.brand : c, keep.indexOf(c) >= 0); }).join(''); }
    if ($('#bdBox', f)) $('#bdBox', f).classList.toggle('hidden', !f._drugs.length);
    // A08 已簽 n／m
    var sg = V.sign[f.pack.value], p = S.boot.packs.filter(function (x) { return x.code === f.pack.value; })[0];
    $('#signNote', f).textContent = !sg || !p || p.status === '上線' || p.type === '自由記錄' ? '' : sg[1] ? '此面向題目已簽核 ' + sg[0] + '／' + sg[1] + ' 題；未簽核題只供參考、不自動帶入。' : '此面向題目已簽核 0／0 題（來源未完成查證）；題目只供參考、不自動帶入。';
    // F03 cilostazol＋心衰竭
    var hf = f.pack.value === 'HF' || vals(f, 'packs2').indexOf('HF') >= 0;
    var cil = f._drugs.filter(function (c) { var d = drug(c); return d && /^B01AC23/.test(d.atc); });
    $('#apHfBox', f).classList.toggle('hidden', !(hf && cil.length));
    $('#apHfBox', f).innerHTML = hf && cil.length ? '<b>cilostazol 與心衰竭：</b>仿單列心衰竭（任何嚴重度）為禁忌，請與處方醫師確認。' : '';
    // E02 必填提示
    var st = haState(f), ag = parseInt(f.age.value, 10);
    $('#scrReq', f).classList.toggle('hidden', !(ag >= 65 || f.source.value === 'IPD' || f.source.value === 'DC' || st.ha.length));
  }
  function v38Collect(f, r) {
    if (!f || !f._v38) return r;
    var V = S.boot.v38, ev = radio(f, 'behEval');
    r.v38 = true; r.modules = vals(f, 'modules'); r.behEval = ev;
    if (ev !== 'FOUND') r.behaviors = [];
    var b = r.behaviors;
    r.stopReason = b.indexOf('M01') >= 0 ? f.stopReason.value : ''; r.behNote = b.indexOf('M11') >= 0 ? f.behNote.value.trim() : '';
    r.behDrugs = b.length ? vals(f, 'behDrugs').filter(function (c) { return f._drugs.indexOf(c) >= 0; }) : [];
    r.ivMethods = b.length ? vals(f, 'ivMethods') : []; r.accept = b.length ? radio(f, 'accept') : '';
    r.intervention = !b.length ? '' : { A: 'ACC', P: 'PART', R: 'REFUSE' }[r.accept] || (r.ivMethods.indexOf('REFER') >= 0 ? 'REFER' : ''); // 舊欄由新欄推導
    r.target = radio(f, 'target'); r.caregiver = r.target !== '' && r.target !== 'PT';
    var xr = {}; vals(f, 'xr').forEach(function (c) { var v = radio(f, 'xr_' + c); if (v) xr[c] = v; });
    r.xrole = xr; r.needs = Object.keys(xr); r.refRoles = r.needs.filter(function (c) { return xr[c] === 'REF'; }); r.needRef = r.refRoles.length > 0;
    var scr = {}; Object.keys(V.screen).forEach(function (k) { var v = radio(f, 'scr_' + k); if (v) scr[k] = v; });
    r.screen = scr; r.issues = v38IssueVals(f);
    r._xrPending = vals(f, 'xr').filter(function (c) { return !xr[c]; });
    return r;
  }
  function v38Check(r, e) {
    if (!r.v38) return e;
    var add = function (field, text) { e.push({ field: field, text: text }); };
    var f = $('#recForm'), V = S.boot.v38;
    if (!r.behEval) add('behEval', '本次用藥行為評估');
    if (r.behEval === 'FOUND') {
      if (!r.behaviors.length) add('behaviors', '勾選發現的不當用藥行為');
      if (r.behaviors.indexOf('M01') >= 0 && !r.stopReason) add('stopReason', '自行停藥的原因');
      if (r.behaviors.indexOf('M11') >= 0 && r.behNote.length < 2) add('behNote', '其他行為說明');
      if (r.behaviors.length && !r.ivMethods.length) add('ivMethods', '介入方式');
      if (r.behaviors.length && !r.accept) add('accept', '病人接受度');
      if (r.ivMethods.indexOf('REFER') >= 0 && !r.needRef) add('xrole', '介入方式含建立轉介：請在跨職類需求與轉介選「建立轉介待辦」');
    }
    if (!r.target) add('target', '本次指導對象');
    if ((r._xrPending || []).length) add('xrole', '跨職類：' + r._xrPending.map(roleName).join('、') + ' 請選當場已處理或建立轉介');
    var st = f && f._drugs ? haState(f) : { ha: [] }, ag = parseInt(r.age, 10);
    var must = ag >= 65 || r.source === 'IPD' || r.source === 'DC' || st.ha.length;
    Object.keys(V.screen).forEach(function (k) {
      var v = r.screen[k];
      if (!v && must) add('screen', '全人快篩：' + V.screen[k][0]);
      if (v === 'Y' && !V.screen[k][1].some(function (c) { return r.issues.indexOf(c) >= 0; })) add('screen', '全人快篩「' + V.screen[k][0] + '」選有：請勾細項');
    });
    if (r.issues.indexOf('P24') >= 0 && !r.refRoles.some(function (x) { return (V.siRoles || []).indexOf(x) >= 0; })) add('xrole', '有自殺或自傷想法：須建立轉介（醫師、臨床心理師或社工師）');
    if (r.pack === 'OTHER' && r.drugs.length) add('pack', '有談到藥品請選「用藥指導」或疾病面向');
    if (f && f._drugs) {
      var aps = f._drugs.filter(function (c) { var d = drug(c); return d && d.ap; }), seen = (f._visit && f._visit.seenDrugs) || [];
      if (aps.length >= 2 && aps.some(function (c) { return seen.indexOf(c) < 0; }) && r.fuModeUi === 'NONE' && !r.noFuReason) add('noFuReason', '新開始雙重抗血小板：本次不追蹤的理由');
    }
    return e;
  }
  function v38ModQs(f, picked, kw) {
    if (!f._v38) return '';
    var terms = kw ? synExpand(kw) : [], html = '';
    vals(f, 'modules').forEach(function (m) {
      var qs = S.qcache[m];
      if (!qs) { loadQuestions(m).then(function (x) { S.qx = S.qx || {}; x.forEach(function (q) { q.pack = q.pack || m; if (!S.qx[q.id]) S.qx[q.id] = q; }); renderQuestions(f); }).catch(function () {}); html += '<div class="note">載入主題模組題目…</div>'; return; }
      var list = qs.filter(function (q) {
        if (picked.indexOf(q.id) >= 0) return false; // 已勾選者由「其他面向」區列出
        if (terms.length) { var t = (q.q + ' ' + (q.kw || '') + ' ' + q.a).toLowerCase(); if (!terms.some(function (w) { return t.indexOf(w) >= 0; })) return false; }
        return true;
      });
      var more = !f._qAll && !kw && list.length > 5;
      html += '<div class="qxhead">主題模組：' + esc(packName(m)) + '</div>' + (list.length ? (more ? list.slice(0, 5) : list).map(function (q) { return qItemHtml(q, picked, m); }).join('') +
        (more ? '<div class="qmore"><button type="button" class="btn small ghost" data-qall>顯示全部 ' + list.length + ' 題</button></div>' : '') : '<div class="empty">沒有符合的題目</div>');
    });
    return html;
  }
  var FU_NOTE = [['NOVISIT', '未回診'], ['NOANSWER', '電話未接'], ['BETTER', '已改善'], ['REFUSE', '病人拒絕'], ['TRANSFER', '轉他院'], ['OTHER', '其他']];
  var HANDOFF = [['WAIT_VISIT', '等病人回診'], ['WAIT_DR', '等醫師回覆'], ['WAIT_LAB', '等檢驗結果'], ['RESCHED', '病人要求改期'], ['OTHER', '其他']];
  /** v2.7 教師覆核待辦（督導教師）與學習者收到的回饋 */
  function reviewHtml(R, ctxHtml) {
    var mine = R.mine || [], got = R.asLearner || [];
    var h = '';
    if (mine.length || (S.boot.user || {}).learner === 'TCH') {
      h += '<div class="card" id="rvCard"><h2>學員紀錄待我覆核（<span id="rvN">' + mine.length + '</span>）</h2>' +
        (mine.length ? mine.map(function (x) {
          return '<details class="task"><summary><b>' + esc(x.learner || '學員') + '</b>　' + esc(x.packName) + '　' + esc(x.created) + '</summary>' +
            '<form data-rv="' + esc(x.id) + '" data-label="' + esc((x.learner || '學員') + ' ' + x.packName) + '">' + ctxHtml(x.ctx) +
            '<label class="f">覆核結果 <span class="req">*</span></label><div class="chips">' + chip('rvres', '同意', '同意', false, 'radio') + chip('rvres', '需修正', '需修正', false, 'radio') + '</div>' +
            '<label class="f">給學員的回饋 <span class="note">（需修正時必填；學員會在自己的待辦看到）</span></label><textarea name="fb" rows="3" maxlength="2000"></textarea>' +
            '<div class="actions-bar"><button class="btn small">送出覆核</button></div></form></details>';
        }).join('') : '<div class="empty">沒有待覆核紀錄</div>') + '</div>';
    }
    if (isLearner()) {
      h += '<div class="card"><h2>教師給我的回饋</h2>' + (got.length ? '<ul class="fb-list">' + got.map(function (x) {
        return '<li><b>' + esc(x.date) + '　' + esc(x.packName) + '</b>　' + esc(x.teacher) + '：<span class="tag ' + (x.result === '同意' ? 'ok' : 'bad') + '">' + esc(x.result) + '</span>' +
          (x.feedback ? '<div class="note">' + esc(x.feedback) + '</div>' : '') + '</li>';
      }).join('') + '</ul>' : '<div class="empty">尚無覆核回饋</div>') + '</div>';
    }
    return h;
  }

  /* ---------- v3.7 W03／W04 病人照護主頁（原「病人歷史」）：上方 4 格看現在停在哪一步，4 個入口直接接續 ---------- */
  function careBoxHtml(h) {
    var c = h.care;
    if (!c) return '';
    var li = function (a) { return a.length ? '<ul class="hint">' + a.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ul>' : '<div class="note">沒有</div>'; };
    var planHtml = c.plan ? '<div class="note">' + esc(c.plan.date) + '｜' + esc(c.plan.pack) + '</div>' + li(c.plan.items.map(esc)) : '<div class="note">沒有進行中的回家計畫</div>';
    var tbRows = [];
    if (c.lastTb) tbRows.push('最近一次教回（' + esc(c.lastTb.date) + '）：' + esc(c.lastTb.text));
    (c.tbWeak || []).forEach(function (x) { tbRows.push('<span class="tag bad">' + (x.v === 'N' ? '未答對' : '提示後答對') + '</span> ' + esc(x.text)); });
    Object.keys(h.lastByDrug || {}).forEach(function (k) { var x = h.lastByDrug[k]; tbRows.push(esc(x.brand) + ' 技巧 <span class="tag ' + (VERDICT_TAG[x.verdict] || '') + '">' + esc(VERDICT_TEXT[x.verdict] || x.verdict) + '</span>' + (x.failed && x.failed.length ? '：沒做到 ' + esc(x.failed.join('、')) : '') + '（' + esc(x.date) + '）'); });
    var open = [];
    (c.open.followups || []).forEach(function (f) {
      open.push('<span class="' + (f.overdue ? 'overdue' : '') + '">追蹤 ' + esc(f.due) + (f.overdue ? '（逾期）' : '') + '</span>　' + esc(f.packName) + '　' + (f.mode === 'TEL' ? '電話追蹤' : '回診時追問') +
        (f.claim ? ' <span class="tag">' + esc(f.claim.who) + ' 處理中</span>' : '') + (f.nc ? ' <span class="tag bad">未接通 ' + f.nc + ' 次</span>' : '') + (f.handoff ? '<div class="note">上次交接：' + esc(f.handoff) + '</div>' : ''));
    });
    (c.open.referrals || []).forEach(function (x) { open.push('轉介 ' + esc(x.role) + '（第 ' + x.days + ' 天）'); });
    return '<div class="card care"><h2>' + esc(h.where || ('末四碼 ' + h.last4)) + (h.test ? ' <span class="tag">測試</span>' : '') + '</h2>' +
      '<div class="care4">' +
      '<div class="c4 step-' + esc(c.step.k) + '"><div class="ck">目前在哪一步</div><div class="cv">' + esc(c.step.t) + '</div></div>' +
      '<div class="c4"><div class="ck">進行中的回家計畫</div>' + planHtml + '</div>' +
      '<div class="c4"><div class="ck">教回與技巧（哪項還沒教會）</div>' + li(tbRows) + '</div>' +
      '<div class="c4"><div class="ck">未結待辦</div>' + li(open) + '</div></div>' +
      '<div class="actions-bar left entry4">' +
      '<button type="button" class="btn" data-go="resume" title="帶入上次的藥品與疾病；上次沒教會的教回項目排在最前">接續上次</button>' +
      '<button type="button" class="btn ghost" data-go="visit" title="門診回診時開單：未完成的追蹤會在表單上方一起問">回診時追問</button>' +
      '<button type="button" class="btn ghost" data-go="dc" title="病人來源設為出院前，帶入上次藥品並預勾出院用藥整合">出院前用藥整合</button>' +
      '<button type="button" class="btn ghost" data-go="tel" title="有未結追蹤時直接開啟該追蹤；沒有則以電話／遠距開新紀錄">電話追蹤</button></div></div>';
  }
  function histItemHtml(it) {
    return '<div class="card"><div><b>' + esc(it.time) + '</b>　' + esc(it.pack) + '　' + esc(it.role) + (it.legacy ? ' <span class="tag">舊版紀錄</span>' : '') + '</div>' +
      (it.drugs && it.drugs.length ? '<div>藥品：' + esc(it.drugs.map(function (d) { return d.brand; }).join('、')) + '</div>' : '') +
      (it.devices && it.devices.length ? '<div class="note">技巧：' + it.devices.map(function (d) {
        return esc(d.brand) + ' <span class="tag ' + (VERDICT_TAG[d.verdict] || '') + '">' + esc(VERDICT_TEXT[d.verdict] || d.verdict) + '</span>';
      }).join('　') + '</div>' : '') +
      (it.behaviors && it.behaviors.length ? '<div class="loop"><span>發現：' + esc(it.behaviors.join('、')) + '</span><span>介入：' + esc(it.intervention || '—') + '</span><span>追蹤：' +
        esc(it.followup ? (it.followup.status === '完成' ? (it.followup.persist === 'N' ? '行為已改善' : it.followup.persist === 'Y' ? '行為仍持續' : '已完成') + (it.followup.done ? '（' + it.followup.done + '）' : '') : '待辦（到期 ' + it.followup.due + '）') : '未設定') + '</span></div>' : '') +
      (it.question ? '<div>' + esc(it.question) + '</div>' : '') +
      (it.issues.length ? '<div class="note">發現問題：' + esc(it.issues.join('、')) + '</div>' : '') +
      (it.teachback ? '<div class="note">教回：' + esc(it.teachback) + '</div>' : '') +
      (it.actions.length ? '<div class="note">回家要做：' + esc(it.actions.join('、')) + '</div>' : '') +
      (it.tasks && it.tasks.length ? '<div class="note">藥師本次完成：' + esc(it.tasks.join('、')) + '</div>' : '') +
      (it.eduDate ? '<div class="note">事後補登；實際指導日期 ' + esc(it.eduDate) + '</div>' : '') +
      (it.followup ? '<div class="note">追蹤：' + esc(it.followup.status) + '（到期 ' + esc(it.followup.due) + '）' + esc(it.followup.result) + '</div>' : '') +
      '<div class="actions-bar"><button type="button" class="btn ghost small" data-sum="' + esc(it.id) + '">病人版摘要</button>' +
      '<button type="button" class="btn ghost small" data-fix="' + esc(it.id) + '">建立更正紀錄</button>' +
      (it.drugs && it.drugs.length ? '<button type="button" class="btn small" data-redo="' + esc(it.id) + '">同藥複評</button>' : '') + '</div></div>';
  }
  function viewHistory(view) {
    view.innerHTML = '<div class="card"><h2>病人照護主頁</h2><form id="hf" autocomplete="off"><div class="row two"><div><label class="f">病歷號</label>' +
      '<input type="text" name="mrn" maxlength="20" spellcheck="false"></div><div style="align-self:end"><button class="btn">開啟</button></div></div></form>' +
      '<p class="note">任何一位藥師都可以從這裡接手；查詢會留存稽核紀錄。</p></div><div id="hres"></div>';
    var form = $('#hf');
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var mrn = form.mrn.value.trim();
      var out = $('#hres');
      if (!MRN_RE.test(mrn)) { out.innerHTML = '<div class="msg err">病歷號格式（4–20 位英數字）</div>'; return; }
      out.innerHTML = '<div class="sk"><div class="skel"></div><div class="skel"></div></div>';
      vapi('history', { mrn: mrn }).then(function (h) {
        var items = h.items || [], first = items.slice(0, 3), rest = items.slice(3);
        out.innerHTML = careBoxHtml(h) +
          '<div class="card"><h2>時間軸：顯示 ' + h.shown + ' 筆' + (h.total > h.shown ? '（另有 ' + (h.total - h.shown) + ' 筆無權限檢視）' : '') + '</h2>' +
          (h.care ? '' : '<div class="actions-bar left"><button type="button" class="btn" id="hnew">為此病人新增紀錄</button></div>') +
          (items.length ? first.map(histItemHtml).join('') + (rest.length ? '<details class="sub older"><summary>較早的紀錄（' + rest.length + ' 筆）</summary>' + rest.map(histItemHtml).join('') + '</details>' : '') : '<div class="empty">無可檢視紀錄</div>') + '</div>';
        var c = h.care, lastPack = c && c.last && packLive(c.last.pack) ? c.last.pack : '';
        var lastDrugs = c && c.last ? c.last.drugs.map(function (d) { return d.code; }).filter(function (x) { return S.drugIdx[x]; }) : [];
        var base = function (o) { return Object.assign({ mrn: mrn, last: h.lastByDrug || {} }, o); };
        $$('[data-go]', out).forEach(function (bt) {
          bt.addEventListener('click', function () {
            var g = bt.getAttribute('data-go');
            if (g === 'resume') startRecord(base({ drugs: lastDrugs, pack: lastPack, entry: '接續' }));
            else if (g === 'visit') startRecord(base({ source: 'OPD', pack: lastPack, entry: '回診' }));
            else if (g === 'dc') startRecord(base({ source: 'DC', drugs: lastDrugs, pack: lastPack, coverage: ['DCREC'], entry: '出院前' }));
            else if (g === 'tel') {
              var of = c && c.open.followups.length ? c.open.followups[0] : null;
              if (of) { S.focusFu = of.id; go('tasks'); } else startRecord(base({ source: 'TEL', pack: lastPack, entry: '電話' }));
            }
          });
        });
        if ($('#hnew')) $('#hnew').addEventListener('click', function () { startRecord(base({ entry: '病人' })); });
        $$('[data-sum]', out).forEach(function (b) {
          b.addEventListener('click', function () {
            api('summary', { recordId: b.getAttribute('data-sum') }).then(showSummary).catch(function (er) { toast(er.message, 'err'); });
          });
        });
        $$('[data-fix]', out).forEach(function (b) {
          b.addEventListener('click', function () {
            var it = items.filter(function (x) { return x.id === b.getAttribute('data-fix'); })[0];
            startRecord(base({ pack: packLive(it.packCode) ? it.packCode : '', entry: '病人', fix: it.id }));
          });
        });
        $$('[data-redo]', out).forEach(function (b) {
          b.addEventListener('click', function () {
            var it = items.filter(function (x) { return x.id === b.getAttribute('data-redo'); })[0];
            startRecord(base({ drugs: it.drugs.map(function (d) { return d.code; }).filter(function (x) { return S.drugIdx[x]; }), pack: packLive(it.packCode) ? it.packCode : '', entry: '病人' }));
          });
        });
      }).catch(function (er) { out.innerHTML = '<div class="msg err">' + esc(er.message) + '</div>'; });
    });
    if (S.histMrn) { form.mrn.value = S.histMrn; S.histMrn = ''; form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit')); }
    else form.mrn.focus();
  }

  /* ---------- 成效儀表板（v2.6：科／面向／本人／學員四視圖＋裝置與藥品） ---------- */
  function ymShift(ym, n) { var y = +ym.slice(0, 4), m = +ym.slice(5, 7) - 1 + n; y += Math.floor(m / 12); m = ((m % 12) + 12) % 12; return y + '-' + (m < 9 ? '0' : '') + (m + 1); }
  function m12Of(ym) { var a = []; for (var k = 11; k >= 0; k--) a.push(ymShift(ym, -k)); return a; }
  /** 12 個月趨勢：灰線、最後一點藍色、目標值灰虛線；缺值（樣本不足）斷線 */
  function spark(points, target, w) {
    w = w || 120; var h = 32;
    var vs = points.filter(function (p) { return p !== null; });
    if (vs.length < 2) return '<span class="note">—</span>';
    var n = points.length, d = '', last = null;
    // 縱軸依資料自動縮放（含目標值），上下各留 5 個百分點，限制在 0–100；避免 80–92% 的變化被壓成一直線
    var dom = vs.concat(target !== null && target !== undefined ? [target] : []);
    var lo = Math.max(0, Math.min.apply(null, dom) - 5), hi = Math.min(100, Math.max.apply(null, dom) + 5);
    if (hi - lo < 10) { var mid = (hi + lo) / 2; lo = Math.max(0, mid - 5); hi = Math.min(100, mid + 5); }
    var X = function (i) { return (i / (n - 1)) * (w - 6) + 3; }, Y = function (v) { return h - 3 - ((Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo || 1)) * (h - 6); };
    points.forEach(function (v, i) {
      if (v === null) return;
      d += (d && points[i - 1] !== null ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(v).toFixed(1); last = i;
    });
    var label = '近 12 個月（縱軸 ' + Math.round(lo) + '–' + Math.round(hi) + '%）：' + points.map(function (v) { return v === null ? '無' : v + '%'; }).join('、');
    return '<svg class="spark" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="' + esc(label) + '">' +
      (target !== null && target !== undefined ? '<line x1="0" x2="' + w + '" y1="' + Y(target).toFixed(1) + '" y2="' + Y(target).toFixed(1) + '" class="sp-target"/>' : '') +
      '<path d="' + d + '" class="sp-line"/>' + (last !== null ? '<circle cx="' + X(last).toFixed(1) + '" cy="' + Y(points[last]).toFixed(1) + '" r="2.6" class="sp-dot"/>' : '') + '</svg>';
  }
  /** 科內分布帶：四分位區間、中位數刻度、本人點 */
  function band(dist, own) {
    if (!dist) return '<span class="note">科內可比較人數不足（需 ≥3 位同仁分母 ≥5）</span>';
    var p = function (v) { return Math.max(0, Math.min(100, v)) + '%'; };
    return '<span class="band" role="img" aria-label="' + esc('科內中位數 ' + dist.median + '%，四分位 ' + dist.q1 + '–' + dist.q3 + '%（' + dist.n + ' 人）' + (own === null ? '' : '；本人 ' + own + '%')) + '">' +
      '<span class="iqr" style="left:' + p(dist.q1) + ';width:' + Math.max(1, dist.q3 - dist.q1) + '%"></span><span class="med" style="left:' + p(dist.median) + '"></span>' +
      (own === null ? '' : '<span class="me" style="left:' + p(own) + '"></span>') + '</span><span class="note">科內中位數 ' + dist.median + '%（' + dist.n + ' 人）</span>';
  }
  function pct(num, den) { return den ? Math.round(num / den * 1000) / 10 : null; }
  function deltaTxt(cur, prev) {
    if (!cur || !prev || cur.rate === null || prev.rate === null || cur.small || prev.small) return '';
    var d = Math.round((cur.rate - prev.rate) * 10) / 10;
    return '<span class="delta ' + (d > 0 ? 'up' : d < 0 ? 'down' : '') + '">' + (d > 0 ? '▲ ' : d < 0 ? '▼ ' : '＝ ') + Math.abs(d) + ' 個百分點</span>';
  }
  /** 結論卡：大數字＋一句話＋與上月差＋12 月趨勢 */
  function dcard(x, ym, sentence) {
    if (!x) return '';
    var cur = x.m[ym], prev = x.m[ymShift(ym, -1)];
    var big = !cur ? '—' : cur.small ? '<span class="small-n">人數太少</span>' : cur.rate === null ? (cur.num === null ? '—' : cur.num) : cur.rate + '%';
    var t = cur && cur.target !== null && cur.target !== undefined ? cur.target : null;
    return '<div class="dcard"><div class="dk">' + esc(x.name.replace(/^[^：]+：/, '')) + '</div><div class="big">' + big + '</div>' +
      '<div class="ds">' + (cur && cur.den !== null && cur.den !== undefined && cur.den !== '' && cur.rate !== null ? cur.num + '／' + cur.den + '　' : '') + esc(sentence || '') + '</div>' +
      '<div class="dfoot">' + deltaTxt(cur, prev) + spark(m12Of(ym).map(function (m) { var r = x.m[m]; return r && r.rate !== null && !r.small ? r.rate : null; }), t, 110) + '</div></div>';
  }
  /* ---------- v2.7：管制圖、改善看板、學習歷程、資料品質（數字一律讀後端彙總表，兩站同源） ---------- */
  /** v3.7 W40：首頁移出的「內容可不可以直接講給病人聽」改放資料品質頁 */
  function contentPanel() {
    var st = (S.boot.health && S.boot.health.stats) || {};
    return '<div class="card"><h2>內容可不可以直接講給病人聽</h2><div class="kpis"><div><b>' + (st.liveCards || 0) + '</b><span>支藥的用藥重點已由藥師審定</span></div>' +
      '<div><b>' + (st.sourcesVerified || 0) + '／' + (st.sources || 0) + '</b><span>引用來源已查證</span></div>' +
      '<div><b>' + (st.qLive || 0) + '／' + (st.questions || 0) + '</b><span>衛教題目已由本人審定、可自動填入（計數日 ' + esc(st.qAsOf || '—') + '）</span></div></div>' +
      '<div class="note">未經本人審定或審定後內容有改動的題目，只供人員參考，不會自動填入回應。</div></div>';
  }
  function kanbanHtml(d) {
    var cols = d.states;
    return '<div class="card"><h2>改善看板</h2><div class="note">每月彙總時，最近一個完整月份出現 SPC 特殊原因訊號的指標會自動建卡（同指標同月份只建一次）。' + (d.canEdit ? '可更新狀態、負責人、原因假設與 PDSA。' : '僅組長（L2）以上可編輯。') + '</div>' +
      '<div class="kanban">' + cols.map(function (st) {
        var cs = d.cards.filter(function (c) { return c.status === st; });
        return '<section class="kcol"><h3>' + esc(st) + '<span class="note">　' + cs.length + '</span></h3>' + (cs.length ? cs.map(function (c) {
          return '<details class="kcard ' + (c.read === '惡化' ? 'bad' : c.read === '改善' ? 'good' : '') + '"><summary><b>' + esc(c.name) + '</b><div class="note">' + esc(c.packName + '｜' + c.ym + '｜' + c.read + '｜' + c.sig) + '</div></summary>' +
            (d.canEdit ? '<form data-kb="' + esc(c.id) + '"><label class="f">狀態</label><select name="status">' + cols.map(function (s) { return '<option' + (s === c.status ? ' selected' : '') + '>' + esc(s) + '</option>'; }).join('') + '</select>' +
              '<label class="f">負責人</label><input name="owner" maxlength="100" value="' + esc(c.owner) + '"><label class="f">原因假設</label><textarea name="cause" maxlength="500" rows="2">' + esc(c.cause) + '</textarea>' +
              '<label class="f">PDSA</label><textarea name="pdsa" maxlength="500" rows="2">' + esc(c.pdsa) + '</textarea><button class="btn small" type="submit">儲存</button><span class="note">　更新 ' + esc(c.updated) + '</span></form>'
              : '<div class="note">負責人 ' + esc(c.owner || '—') + '<br>原因假設 ' + esc(c.cause || '—') + '<br>PDSA ' + esc(c.pdsa || '—') + '</div>') + '</details>';
        }).join('') : '<div class="note">—</div>') + '</section>';
      }).join('') + '</div></div>';
  }
  /* ---------- v2.8：區間篩選、病人來源切片、人次去重後之科總覽（D8–D13） ---------- */
  var SRC_TXT = { ALL: '全部來源', OPD: '門診', PHC: '藥師門診', IPD: '住院', ER: '急診', BR: '分院', COMM: '社區', HOME: '居家', TEL: '電話／遠距', DC: '出院前（住院）', UNK: '未填（舊系統）' };
  /* ================= v3.9.0 成效儀表板（v4.4：月監測五層／季檢討／分組比較／填寫完整度／疾病模組／資料效度／改善看板；舊版九分頁已移除） =================
   * 一次取回「儀表板_監測月報」長表，切換分頁、月份、維度不重抓（D07）。
   * 舊系統月份（< SPC階段切分月）不進月監測比較與季檢討（D04）；n < 門檻只顯示 n（D05）。
   * 監測前 3 個月不設目標、不亮燈：箭頭只表方向，不著色（裁決 1）。病房、科別依名稱排序，不排名（D15）。 */
  var M39 = { DIMS: [['PACK', '疾病面向'], ['WARD', '病房'], ['DEPT', '科別'], ['SRC', '病人來源']],
    DIMS44: [['ATC', '藥品 ATC（前 4 碼）'], ['L0', 'L0 查核項目'], ['DEV', '器具類型']],
    CEIL: { T1: 1, T2: 1, T3: 1, T4: 1, M2: 1 }, UNIT: { G3: ' 天', QS: ' 秒' },
    AUX: { QT: { code: 'QT', name: '測試病歷號排除筆數', type: 'count' }, QS: { code: 'QS', name: '填寫秒數中位數', type: 'median' },
      QS30: { code: 'QS30', name: '填寫 <30 秒比例', type: 'rate' }, L1A: { code: 'L1A', name: 'L1 異常回答率', type: 'rate' },
      QL: { code: 'QL', name: '事後補登筆數（v4.6 起）', type: 'count' }, QQ: { code: 'QQ', name: '快速記錄筆數（v4.6 起）', type: 'count' } },
    DIMS46: [['MODE', '記錄方式'], ['LATE', '記錄時點']] };
  function m39Index(d) {
    var I = {}, months = {}, keys = { PACK: {}, WARD: {}, DEPT: {}, SRC: {}, PERSON: {} }, dimCodes = {};
    d.rows.forEach(function (r) {
      I[r[0] + '|' + r[1] + '|' + r[2] + '|' + r[3]] = [r[4], r[5], r[6]];
      if (r[1] === 'ALL' && r[3] === 'N1') months[r[0]] = 1;
      if (r[1] !== 'ALL' && r[3] === 'N1') { var kd = keys[r[1]] = keys[r[1]] || {}; kd[r[2]] = (kd[r[2]] || 0) + r[4]; }
      (dimCodes[r[1]] = dimCodes[r[1]] || {})[r[3]] = 1;
    });
    var met = {}; d.metrics.forEach(function (m) { met[m[0]] = { code: m[0], name: m[1], grp: m[2], dir: m[3], type: m[4], num: m[5] || '', den: m[6] || '', ver: m[7] || '' }; });
    d.fields.forEach(function (f) { met[f[0]] = { code: f[0], name: f[1], grp: '填寫完整度', dir: 'up', type: 'rate', cond: f[2] }; });
    Object.keys(M39.AUX).forEach(function (c) { if (!met[c]) met[c] = M39.AUX[c]; });
    return { I: I, months: Object.keys(months).sort(), keys: keys, met: met, dimCodes: dimCodes };
  }
  /** 取值：多月合計（k＝有資料之月數；中位數跨月不合併） */
  function m39Get(X, ym, dim, key, code) {
    var ms = Array.isArray(ym) ? ym : [ym], n = 0, dd = 0, na = 0, k = 0;
    ms.forEach(function (m) { var v = X.I[m + '|' + dim + '|' + key + '|' + code]; if (v) { n += v[0]; dd += v[1]; na += v[2]; k++; } });
    return { n: n, d: dd, na: na, k: k };
  }
  /** 小分母規則：v4.4 起與桃e一致（K08）；舊版為單一門檻 */
  function m39Rule(D) { return D.small || D.minN || 10; }
  function m39RuleTxt(D) { return D.small ? '分母 <' + D.small.count + ' 只列件數；' + D.small.count + '–' + (D.small.ci - 1) + ' 附 95% 信賴區間（*），不做比較；≥' + D.small.ci + ' 列比率並比較' : 'n 未達 ' + D.minN + ' 只顯示 n'; }
  function m39Wilson(n, d) {
    var z = 1.96, p = n / d, den = 1 + z * z / d, c = (p + z * z / (2 * d)) / den, h = z * Math.sqrt(p * (1 - p) / d + z * z / (4 * d * d)) / den;
    return [Math.max(0, c - h) * 100, Math.min(1, c + h) * 100];
  }
  function m39Val(m, v, rule) {
    var obj = typeof rule === 'object', lo = obj ? rule.count : rule, hi = obj ? rule.ci : rule;
    if (m.type === 'count') return { ok: true, cmp: true, v: v.n, txt: String(v.n) };
    if (!v.d) return { ok: false, v: null, txt: '—' };
    if (m.type === 'median') {
      if (v.k > 1) return { ok: false, v: null, txt: '跨月不合併' };
      if (v.d < lo) return { ok: false, v: null, txt: 'n=' + v.d };
      return { ok: true, cmp: v.d >= hi, v: v.n, txt: (Math.round(v.n * 10) / 10) + (M39.UNIT[m.code] || '') };
    }
    if (v.d < lo) return { ok: false, v: null, txt: obj ? v.n + '／' + v.d : 'n=' + v.d };
    var p = v.n / v.d * 100, r = { ok: true, cmp: v.d >= hi, v: p, txt: (Math.round(p * 10) / 10) + '%' };
    if (!r.cmp) { var ci = m39Wilson(v.n, v.d); r.ci = ci; r.ciTxt = '95% CI ' + Math.round(ci[0]) + '–' + Math.round(ci[1]) + '%'; }
    return r;
  }
  function m39Delta(m, a, b) {
    if (!a.ok || !b.ok || !a.cmp || !b.cmp) return '';
    var dlt = a.v - b.v, u = m.type === 'count' ? '' : m.type === 'median' ? (M39.UNIT[m.code] || '') : ' 個百分點';
    if (Math.abs(dlt) < (m.type === 'count' ? 0.5 : 0.05)) return '<span class="d39">持平</span>';
    return '<span class="d39">' + (dlt > 0 ? '▲ ' : '▼ ') + (Math.round(Math.abs(dlt) * 10) / 10) + u + '</span>';
  }
  /** K04 天花板：比率 ≥ 門檻且分母 ≥ 最小 n（只標示，不評好壞） */
  function m39Ceil(D, m, v) { var c = D.ceiling; return !!(c && m && M39.CEIL[m.code] && v.d >= c.n && v.n / v.d * 100 >= c.pct); }
  function m39Quarter(ym) { return ym.slice(0, 4) + '-Q' + (Math.floor((+ym.slice(5, 7) - 1) / 3) + 1); }
  function m39QMonths(q) { var y = q.slice(0, 4), k = +q.slice(6); return [1, 2, 3].map(function (i) { var m = (k - 1) * 3 + i; return y + '-' + (m < 10 ? '0' : '') + m; }); }
  function m39QShift(q, n) { var y = +q.slice(0, 4), k = +q.slice(6) - 1 + n; y += Math.floor(k / 4); k = ((k % 4) + 4) % 4; return y + '-Q' + (k + 1); }
  function m39Name(D, dim, key) {
    if (dim === 'PACK') return D.packNames[key] || packName(key) || key;
    if (dim === 'SRC') return SRC_TXT[key] || key;
    if (dim === 'PERSON') return D.names[key] || key;
    var nm = (D.dimNames || {})[dim + '|' + key];
    if (dim === 'L0' && nm) return (D.packNames[(D.itemPack || {})[key]] || (D.itemPack || {})[key] || '') + '｜' + nm;
    return nm || key;
  }
  function m39Sort(D, dim, keys) {
    return keys.slice().sort(function (a, b) { return m39Name(D, dim, a).localeCompare(m39Name(D, dim, b), 'zh-Hant', { numeric: true }); });
  }
  /** 迷你折線（只畫可比較月份；缺值斷線） */
  function m39Spark(vals, w, h) {
    w = w || 120; h = h || 28;
    var ok = vals.filter(function (v) { return v !== null; });
    if (ok.length < 2) return '<svg class="spark" width="' + w + '" height="' + h + '" aria-hidden="true"></svg>';
    var lo = Math.min.apply(null, ok), hi = Math.max.apply(null, ok); if (hi - lo < 1e-9) { lo -= 1; hi += 1; }
    var x = function (i) { return 3 + i * (w - 6) / Math.max(vals.length - 1, 1); }, y = function (v) { return h - 3 - (v - lo) / (hi - lo) * (h - 6); };
    var p = '', last = null;
    vals.forEach(function (v, i) { if (v === null) { last = null; return; } p += (last === null ? 'M' : 'L') + x(i).toFixed(1) + ' ' + y(v).toFixed(1) + ' '; last = i; });
    var li = -1; vals.forEach(function (v, i) { if (v !== null) li = i; });
    return '<svg class="spark" width="' + w + '" height="' + h + '" aria-hidden="true"><path class="sp-line" d="' + p + '"/>' +
      '<circle class="sp-dot" r="2.6" cx="' + x(li).toFixed(1) + '" cy="' + y(vals[li]).toFixed(1) + '"/></svg>';
  }
  /** 熱圖儲存格：單一色相依比例深淺；分母 <5 虛線框只列件數；5–19 附信賴區間並標 * */
  function m39Cell(m, v, rule, attrs, extraCls) {
    var r = m39Val(m, v, rule), a = attrs || '', xc = extraCls ? ' ' + extraCls : '';
    if (!v.d && m.type !== 'count') return '<td class="h39 na' + xc + '"' + a + '>—</td>';
    if (!r.ok) return '<td class="h39 small' + xc + '"' + a + ' title="樣本不足：只列件數，不計算比率">' + esc(r.txt) + '</td>';
    if (m.type === 'median') return '<td class="h39' + xc + '"' + a + ' title="n=' + v.d + '">' + esc(r.txt) + '</td>';
    var al = m.type === 'count' ? 0.12 : Math.max(0.06, Math.min(0.85, r.v / 100 * 0.85));
    var dark = al > 0.5;
    return '<td class="h39' + (dark ? ' dk' : '') + (r.ci ? ' ci' : '') + xc + '"' + a + ' style="background:rgba(47,93,124,' + al.toFixed(2) + ')" title="' +
      esc(m.type === 'count' ? String(v.n) : v.n + '／' + v.d + (v.na ? '；未評估 ' + v.na : '') + (r.ciTxt ? '；' + r.ciTxt + '（分母 <20，不做比較）' : '')) + '">' + esc(r.txt) + (r.ci ? '<sup>*</sup>' : '') + '</td>';
  }
  /** 小倍數折線：組別（實線）對整體（虛線） */
  function m39Multi(months, vals, base, title, sub) {
    var w = 220, h = 92, padL = 30, padB = 16, padT = 6;
    var all = vals.concat(base).filter(function (v) { return v !== null; });
    var x = function (i) { return padL + i * (w - padL - 6) / Math.max(months.length - 1, 1); }, y = function (v) { return padT + (100 - v) / 100 * (h - padT - padB); };
    var path = function (arr) { var p = '', on = false; arr.forEach(function (v, i) { if (v === null) { on = false; return; } p += (on ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1) + ' '; on = true; }); return p; };
    var dots = vals.map(function (v, i) { return v === null ? '' : '<circle r="2.2" cx="' + x(i).toFixed(1) + '" cy="' + y(v).toFixed(1) + '"/>'; }).join('');
    return '<figure class="sm39"><figcaption><b>' + esc(title) + '</b><span>' + esc(sub || '') + '</span></figcaption><svg viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="' + esc(title) + '">' +
      [0, 50, 100].map(function (g) { return '<line class="g" x1="' + padL + '" x2="' + (w - 6) + '" y1="' + y(g) + '" y2="' + y(g) + '"/><text class="t" x="' + (padL - 4) + '" y="' + (y(g) + 3) + '">' + g + '</text>'; }).join('') +
      '<text class="t" x="' + padL + '" y="' + (h - 3) + '" text-anchor="start">' + esc(months[0].slice(2)) + '</text><text class="t" x="' + (w - 6) + '" y="' + (h - 3) + '">' + esc(months[months.length - 1].slice(2)) + '</text>' +
      '<path class="base" d="' + path(base) + '"/><path class="ln" d="' + path(vals) + '"/><g class="dt">' + dots + '</g>' + (all.length ? '' : '<text class="t" x="' + (w / 2) + '" y="' + (h / 2) + '" text-anchor="middle">樣本不足</text>') + '</svg></figure>';
  }
  /** 斜率圖：前期 → 本期，依名稱排序之標籤置右 */
  function m39Slope(items, labA, labB) {
    var ok = items.filter(function (it) { return it.a !== null && it.b !== null; });
    if (!ok.length) return '<div class="empty">兩期皆達樣本門檻之組別不足，無法繪製斜率圖。</div>';
    var h = Math.max(180, ok.length * 18 + 40), w = 560, xa = 150, xb = 330, y = function (v) { return 20 + (100 - v) / 100 * (h - 40); };
    var lines = ok.map(function (it) {
      var up = it.b - it.a;
      return '<g><line x1="' + xa + '" x2="' + xb + '" y1="' + y(it.a).toFixed(1) + '" y2="' + y(it.b).toFixed(1) + '" class="' + (Math.abs(up) < 0.05 ? 'fl' : '') + '"/>' +
        '<circle r="3" cx="' + xa + '" cy="' + y(it.a).toFixed(1) + '"/><circle r="3" cx="' + xb + '" cy="' + y(it.b).toFixed(1) + '"/>' +
        '<text x="' + (xb + 8) + '" y="' + (y(it.b) + 4).toFixed(1) + '">' + esc(it.name + ' ' + Math.round(it.b) + '%（' + (up >= 0 ? '+' : '') + (Math.round(up * 10) / 10) + '）') + '</text>' +
        '<text class="l" x="' + (xa - 8) + '" y="' + (y(it.a) + 4).toFixed(1) + '">' + Math.round(it.a) + '%</text></g>';
    }).join('');
    return '<svg class="slope39" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="前後期比較斜率圖"><text class="hd" x="' + xa + '" y="12" text-anchor="middle">' + esc(labA) + '</text><text class="hd" x="' + xb + '" y="12" text-anchor="middle">' + esc(labB) + '</text>' + lines + '</svg>';
  }

  function viewDashboard(view) {
    var on = S.boot.v39 && S.boot.v39.on;
    if (!on) { view.innerHTML = '<div class="card"><h2>成效儀表板</h2><div class="msg warn">成效儀表板未啟用（設定「新版儀表板」＝FALSE）。舊版九分頁已於 v4.4 移除。</div></div>'; return; }
    document.body.classList.add('dash-wide');
    view.innerHTML = '<div class="card no-print d39top"><h2>成效儀表板</h2><div class="seg" role="tablist" aria-label="儀表板分頁" id="d39tabs"></div>' +
      '<div class="note" id="d39foot" role="status" aria-live="polite"></div></div><div id="d39body"><div class="empty">載入中…</div></div>';
    var V = '';
    var fresh = S.mon && Date.now() - S.mon.at < 10 * 60 * 1000;
    (fresh ? Promise.resolve(S.mon.d) : vapi('dashMon', {})).then(function (d) {
      if (!d.ready) { $('#d39body').innerHTML = '<div class="msg warn">監測月報尚未建立（管理者執行 migrateV39 後產生）。</div>'; return; }
      if (!fresh) { S.mon = { at: Date.now(), d: d, X: m39Index(d) }; S.modD = null; v47MonSave(); }
      tabs(); paint();
    }).catch(function (e) { $('#d39body').innerHTML = '<div class="msg err">' + esc(e.message) + '</div>'; });

    function tabs() {
      var D = S.mon.d, T = [['MON', '月監測'], ['QTR', '季檢討'], ['GRP', '分組比較'], ['CMP', '填寫完整度']];
      if (D.v44) { T.push(['MOD', '疾病模組']); if (D.canValid) T.push(['VAL', '資料效度']); }
      T.push(['KB', '改善看板']);
      if (v46() && (v46Lv() <= 2 || S.d39 === 'MY')) T.unshift(['MY', '我的摘要']); // v4.6 D09：一般藥師預設看本人摘要，完整儀表板仍可切換
      V = S.d39 && T.some(function (t) { return t[0] === S.d39; }) ? S.d39 : (T[0][0] === 'MY' ? 'MY' : 'MON');
      $('#d39tabs').innerHTML = T.map(function (x) { return '<button type="button" role="tab" aria-selected="' + (V === x[0]) + '" data-d39="' + x[0] + '" class="' + (V === x[0] ? 'on' : '') + '">' + x[1] + '</button>'; }).join('');
      $$('[data-d39]', view).forEach(function (b) { b.addEventListener('click', function () {
        S.d39 = V = b.getAttribute('data-d39');
        $$('[data-d39]', view).forEach(function (x) { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b); }); paint();
      }); });
    }
    function paint() {
      if (!S.mon) return;
      var D = S.mon.d, X = S.mon.X, body = $('#d39body');
      var nowYm = today().slice(0, 7), lastFull = ymShift(nowYm, -1);
      var comp = X.months.filter(function (m) { return m >= D.cut; });
      $('#d39foot').innerHTML = v46Upd(D.lastRun) + (D.monRun && v46Lv() >= 4 ? '（月報計算 ' + esc(D.monRun.slice(0, 16).replace('T', ' ')) + '）' : '') + '｜已排除測試病歷號｜' + esc(D.cut) +
        ' 前為舊系統月份，可在全期檢視，不進月比較與季檢討｜' + esc(m39RuleTxt(D)) + '｜監測初期不設目標、不亮燈，箭頭只表示方向。';
      if (V === 'MY') return paintMy(body);
      if (V === 'MON') return paintMon(D, X, body, comp, nowYm, lastFull);
      if (V === 'QTR') return paintQtr(D, X, body, comp, nowYm);
      if (V === 'GRP') return paintGrp(D, X, body, comp);
      if (V === 'CMP') return paintCmp(D, X, body, comp);
      if (V === 'MOD') return paintMod(D, X, body, comp);
      if (V === 'VAL') return paintVal(D, X, body, comp);
      if (V === 'KB') return paintKb(body);
    }

    /* ---------- v4.6 D09 我的摘要（本人本月；與首頁同一來源） ---------- */
    function paintMy(body) {
      body.innerHTML = '<div class="empty">載入我的摘要…</div>';
      var hp = S.homeCache && Date.now() - S.homeCache.at < 120000 ? Promise.resolve(S.homeCache.h) : vapi('home').then(function (h) { S.homeCache = { at: Date.now(), h: h }; return h; });
      hp.then(function (h) {
        if (V !== 'MY') return;
        var fx = h.behaviorsFixed || { found: 0, fixed: 0, checked: 0 }, t = h.tasks || { followups: [], referrals: [] }, td = today();
        var tel = v46Fus(t).filter(function (f) { return f.mode !== 'VISIT'; }), vis = v46Fus(t).filter(function (f) { return f.mode === 'VISIT'; });
        body.innerHTML = '<div class="card"><h2>' + esc(td.slice(0, 7)) + ' 我的摘要</h2><div class="kpis v46sum">' +
          '<div><b>' + h.month.records + '</b><span>指導人次</span></div>' +
          '<div><b>' + fx.found + '</b><span>發現不當用藥行為</span></div>' +
          '<div><b>' + fx.fixed + '／' + fx.checked + '</b><span>追蹤確認已改善</span></div>' +
          '<div><b>' + (h.month.passRate === null ? '—' : h.month.passRate + '%') + '</b><span>器具首次通過（' + h.month.judged + ' 次可判定）</span></div>' +
          '<div><b class="' + (tel.some(function (f) { return f.due < td; }) ? 'overdue' : '') + '">' + tel.length + '</b><span>待主動聯絡</span></div>' +
          '<div><b>' + vis.length + '</b><span>等病人回診</span></div></div>' +
          '<p class="note">已排除測試病歷號。全院指標請看「月監測」；本頁只列本人紀錄。</p></div>';
      }).catch(function (e) { body.innerHTML = '<div class="msg err">' + esc(e.message) + '</div>'; });
    }

    /* ---------- 月監測（v4.4：五層） ---------- */
    function paintMon(D, X, body, comp, nowYm, lastFull) {
      var all = X.months; if (!all.length) { body.innerHTML = '<div class="empty">尚無資料</div>'; return; }
      var RL = m39Rule(D);
      var ym = S.d39Ym && all.indexOf(S.d39Ym) >= 0 ? S.d39Ym : (all.indexOf(lastFull) >= 0 ? lastFull : all[all.length - 1]);
      var i = all.indexOf(ym), legacy = ym < D.cut, prev = all[i - 1], prevOk = prev && prev >= D.cut && !legacy;
      var trend = comp.filter(function (m) { return m <= ym; }).slice(-12);
      var grp = {}, order = [];
      D.metrics.forEach(function (m) { if (!grp[m[2]]) { grp[m[2]] = []; order.push(m[2]); } grp[m[2]].push(X.met[m[0]]); });
      var head = '<div class="card"><div class="mnav"><button type="button" class="btn small ghost" id="mPrev"' + (i <= 0 ? ' disabled' : '') + ' aria-label="上個月">◀</button>' +
        '<b class="mym">' + esc(ym) + (ym === nowYm ? '（本月進行中）' : '') + '</b><button type="button" class="btn small ghost" id="mNext"' + (i >= all.length - 1 ? ' disabled' : '') + ' aria-label="下個月">▶</button>' +
        '<span class="note">與' + (prevOk ? ' ' + esc(prev) + ' 比較' : '前月不比較（舊系統月份或無資料）') + '；趨勢線為 ' + esc(trend[0] || '—') + ' 起可比較月份（分母 ≥' + (RL.ci || RL) + '）</span>' +
        '<button type="button" class="btn small ghost no-print" id="mPrint">列印／存 PDF</button></div>' +
        (legacy ? '<div class="msg warn">此為舊系統月份：資料欄位不完整，僅供參考，不與新版月份比較。</div>' : '') + '</div>';
      var firstOf = {}; order.forEach(function (g) { firstOf[g] = grp[g][0] && grp[g][0].code; });
      var cards = order.map(function (g) {
        var lay4 = /^④/.test(g);
        return '<section class="card mg39"><h3>' + esc(g) + '</h3>' + (lay4 && D.v44 ? '<p class="note">主指標為教回 v4 逐項首次答對率；整筆首次教回完全正確率降為參考' + (v46() ? '' : '（K02）') + '。</p>' : '') + '<div class="mrows">' + grp[g].map(function (m) {
          var v = m39Get(X, ym, 'ALL', 'ALL', m.code), r = m39Val(m, v, RL);
          var pv = prevOk ? m39Val(m, m39Get(X, prev, 'ALL', 'ALL', m.code), RL) : { ok: false };
          var sp = trend.map(function (t) { var q = m39Val(m, m39Get(X, t, 'ALL', 'ALL', m.code), RL); return q.ok && q.cmp ? q.v : null; });
          var sub = m.type === 'count' ? '' : m.type === 'median' ? (v.d ? 'n=' + v.d : '本月無適用紀錄') : (v.d ? v.n + '／' + v.d + (r.ciTxt ? '｜' + r.ciTxt : '') + (v.na ? '｜未評估 ' + v.na : '') : '本月無適用紀錄');
          var tags = (D.v44 && lay4 && m.code === firstOf[g] ? ' <span class="tag ok">主指標</span>' : '') + (m39Ceil(D, m, v) ? ' <span class="tag">天花板</span>' : '') + (m.ver && (!v46() || v46Lv() >= 4) ? ' <span class="note">' + esc(m.ver) + '</span>' : '');
          return '<div class="mrow' + (v46() && sub === '本月無適用紀錄' && !(D.v44 && lay4 && m.code === firstOf[g]) ? ' nodata' : '') + '" data-code="' + m.code + '"' + (m.num ? ' title="' + esc('分子：' + m.num + '；分母：' + m.den) + '"' : '') + '><div class="mn">' + esc(m.name) + tags + '</div><div class="mv">' + esc(r.txt) + (r.ci ? '<sup>*</sup>' : '') + '</div><div class="ms">' + esc(sub) + '</div>' +
            '<div class="md">' + m39Delta(m, r, pv) + '</div><div class="mk">' + m39Spark(sp) + '</div></div>';
        }).join('') + '</div></section>';
      }).join('');
      var ceil = '';
      if (D.ceiling && X.met.T1) {
        var cp = Object.keys(X.keys.PACK || {}).filter(function (k) { return m39Ceil(D, X.met.T1, m39Get(X, ym, 'PACK', k, 'T1')); });
        var ca = m39Ceil(D, X.met.T1, m39Get(X, ym, 'ALL', 'ALL', 'T1'));
        if (ca || cp.length) ceil = '<div class="msg warn">天花板警示（首次教回完全正確 ≥' + D.ceiling.pct + '% 且 n≥' + D.ceiling.n + '）：' + esc((ca ? ['全科'] : []).concat(m39Sort(D, 'PACK', cp).map(function (k) { return m39Name(D, 'PACK', k); })).join('、')) +
          '。此比率已無鑑別力，病人能力改看教回 v4 逐項首次答對率；只標示，不評好壞。</div>';
      }
      var cutYm = (D.switchDate || '').slice(0, 7);
      var kb = D.kanban.filter(function (k) { return k.ym === ym; });
      var kbH = '<section class="card"><h3>本月訊號（改善看板）</h3>' + (kb.length ? '<table class="t39"><thead><tr><th>面向</th><th>指標</th><th>訊號</th><th>判讀</th><th>狀態</th><th>負責人</th></tr></thead><tbody>' +
        kb.map(function (k) { return '<tr><td>' + esc(m39Name(D, 'PACK', k.pk)) + '</td><td>' + esc(k.name) + (cutYm && k.ym < cutYm ? ' <span class="tag">切換前</span>' : '') + '</td><td>' + esc(k.sig) + '</td><td>' + esc(k.read) + '</td><td>' + esc(k.status) + '</td><td>' + esc(k.owner) + '</td></tr>'; }).join('') +
        '</tbody></table><p class="note">狀態、負責人、PDSA 於「改善看板」分頁更新。</p>' : '<div class="note">本月無 SPC 訊號。</div>') + '</section>';
      var q1 = m39Get(X, ym, 'ALL', 'ALL', 'Q1').n;
      var dq = q1 ? '<div class="msg warn">本月有 ' + q1 + ' 個「單人單日 ≥40 筆」人日，可能為批次補登；趨勢判讀前請先至「' + (D.v44 && D.canValid ? '資料效度' : '填寫完整度') + '」確認。</div>' : '';
      var sumH = '';
      if (v46()) { // v4.6 MC46-26：首屏五數
        var sc = ['N2', 'B1', 'P1', X.met.T4 ? 'T4' : 'T1', 'F2'].filter(function (c) { return X.met[c]; });
        sumH = '<div class="card"><div class="kpis v46sum">' + sc.map(function (c) {
          var m = X.met[c], v = m39Get(X, ym, 'ALL', 'ALL', c), r = m39Val(m, v, RL);
          return '<div><b>' + esc(r.txt) + (r.ci ? '<sup>*</sup>' : '') + '</b><span>' + esc(m.name.replace(/（.*$/, '')) + '</span>' + (m.type === 'rate' && v.d ? '<span class="note">' + v.n + '／' + v.d + '</span>' : '') + '</div>';
        }).join('') + '</div></div>';
      }
      body.innerHTML = head + sumH + dq + ceil + cards + kbH;
      if (v46()) $$('section.mg39', body).forEach(function (sec) {
        var nd = $$('.mrow.nodata', sec); if (!nd.length) return;
        nd.forEach(function (r) { r.classList.add('hidden'); });
        var b = document.createElement('button'); b.type = 'button'; b.className = 'btn small ghost no-print';
        b.textContent = '本月無適用紀錄 ' + nd.length + ' 項（顯示）';
        b.addEventListener('click', function () { nd.forEach(function (r) { r.classList.remove('hidden'); }); b.remove(); });
        $('.mrows', sec).appendChild(b);
      });
      var go = function (m) { S.d39Ym = m; paint(); };
      $('#mPrev').addEventListener('click', function () { if (i > 0) go(all[i - 1]); });
      $('#mNext').addEventListener('click', function () { if (i < all.length - 1) go(all[i + 1]); });
      $('#mPrint').addEventListener('click', printNow);
      $$('.mrow', body).forEach(function (r) {
        var c = r.getAttribute('data-code'); if (!X.met[c] || X.met[c].type !== 'rate') return;
        r.addEventListener('click', function () { S.d39 = 'GRP'; S.d39Met = c; tabs(); paint(); }); r.title = (r.title ? r.title + '\n' : '') + '點選看分組比較';
      });
    }

    /* ---------- 季檢討（D02、D10；v4.4 加定義版本） ---------- */
    function paintQtr(D, X, body, comp, nowYm) {
      var RL = m39Rule(D), curQ = m39Quarter(nowYm), qs = {};
      comp.forEach(function (m) { qs[m39Quarter(m)] = 1; });
      var qList = Object.keys(qs).sort();
      if (!qList.length) { body.innerHTML = '<div class="empty">' + esc(D.cut) + ' 起尚無資料，季檢討自第一個新版季度開始。</div>'; return; }
      var defQ = qList.filter(function (q) { return q < curQ; }).pop() || qList[qList.length - 1];
      var q = S.d39Q && qList.indexOf(S.d39Q) >= 0 ? S.d39Q : defQ;
      var inQ = function (qq) { return m39QMonths(qq).filter(function (m) { return m >= D.cut && X.months.indexOf(m) >= 0; }); };
      var mA = inQ(q), pq = m39QShift(q, -1), yq = m39QShift(q, -4), mB = inQ(pq), mC = inQ(yq);
      var rows = D.metrics.filter(function (m) { return m[0] !== 'Q1'; }).map(function (mm) {
        var m = X.met[mm[0]], a = m39Val(m, m39Get(X, mA, 'ALL', 'ALL', m.code), RL), b = mB.length ? m39Val(m, m39Get(X, mB, 'ALL', 'ALL', m.code), RL) : { ok: false, txt: '—' },
          c = mC.length ? m39Val(m, m39Get(X, mC, 'ALL', 'ALL', m.code), RL) : { ok: false, txt: '—' };
        var read = !a.ok ? '樣本不足或無資料' : !a.cmp ? '分母未達比較門檻' : !b.ok || !b.cmp ? '上季無可比資料' : (function () {
          var dl = a.v - b.v; if (m.type === 'count') return '較上季' + (dl > 0 ? '增加 ' : dl < 0 ? '減少 ' : '持平') + (dl ? Math.abs(dl) : '');
          return Math.abs(dl) < 0.05 ? '與上季持平' : '較上季' + (dl > 0 ? '上升 ' : '下降 ') + (Math.round(Math.abs(dl) * 10) / 10) + ' 個百分點';
        })();
        return { m: m, a: a, b: b, c: c, read: read, grp: mm[2] };
      });
      var revs = D.reviews.filter(function (r) { return r.q === q; }), carry = D.reviews.filter(function (r) { return r.q < q && r.status !== '已完成'; });
      var revOf = function (code) { return revs.filter(function (r) { return r.code === code; })[0]; };
      var vcol = !!D.v44;
      var tb = '<table class="t39 qt"><thead><tr><th>' + (D.v44 ? '層' : '評鑑面向') + '</th><th>指標</th>' + (vcol ? '<th>定義版本</th>' : '') + '<th>' + esc(q) + '</th><th>上季 ' + esc(pq) + '</th><th>去年同季 ' + esc(yq) + '</th><th>自動判讀</th><th>檢討紀錄</th></tr></thead><tbody>' +
        rows.map(function (x) { var rv = revOf(x.m.code);
          return '<tr><td class="g">' + esc(x.grp) + '</td><td>' + esc(x.m.name) + '</td>' + (vcol ? '<td>' + esc(x.m.ver || '') + '</td>' : '') + '<td class="num">' + esc(x.a.txt) + (x.a.ci ? '*' : '') + '</td><td class="num">' + esc(x.b.txt) + '</td><td class="num">' + esc(x.c.txt) + '</td><td>' + esc(x.read) + '</td><td>' +
            (rv ? '<span class="tag">' + esc(rv.status) + '</span> ' + esc((rv.concl || rv.act).slice(0, 40)) : '') + (D.canReview ? ' <button type="button" class="btn small ghost" data-rv="' + x.m.code + '">' + (rv ? '修改' : '填寫') + '</button>' : '') + '</td></tr>'; }).join('') + '</tbody></table>';
      var overall = revOf('');
      var qsel = '<select id="qSel" aria-label="季別">' + qList.map(function (x) { return '<option' + (x === q ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select>';
      body.innerHTML = '<div class="card"><div class="mnav"><label class="f" for="qSel" style="margin:0">季別（曆季）</label>' + qsel +
        '<span class="note">本季納入 ' + mA.length + ' 個月' + (mA.length < 3 ? '（' + (q === curQ ? '本季進行中' : '含舊系統或無資料月份') + '）' : '') + '；上季 ' + mB.length + ' 個月；去年同季 ' + mC.length + ' 個月' + (vcol ? '；定義版本不同之指標不宜直接跨期比較' : '') + '</span>' +
        '<button type="button" class="btn small ghost no-print" id="qPrint">列印／存 PDF（A4）</button></div></div>' +
        (carry.length ? '<div class="card"><h3>前季延續項目（未完成）</h3><table class="t39"><thead><tr><th>季別</th><th>指標</th><th>改善措施</th><th>負責人</th><th>期限</th><th>狀態</th></tr></thead><tbody>' +
          carry.map(function (r) { return '<tr><td>' + esc(r.q) + '</td><td>' + esc(r.code ? (X.met[r.code] ? X.met[r.code].name : r.code) : '整體') + '</td><td>' + esc(r.act) + '</td><td>' + esc(r.owner) + '</td><td>' + esc(r.due) + '</td><td>' + esc(r.status) + '</td></tr>'; }).join('') + '</tbody></table></div>' : '') +
        '<div class="card"><h3>指標彙整</h3>' + tb + '<p class="note">自動判讀只描述變化方向與幅度，不判定好壞；臨床意義與原因由檢討會議填寫。* 為分母 5–19，附信賴區間，不做比較。</p></div>' +
        '<div class="card"><h3>整體檢討結論</h3>' + (overall ? '<p>' + esc(overall.concl) + '</p><p class="note">措施：' + esc(overall.act || '—') + '｜負責人：' + esc(overall.owner || '—') + '｜期限：' + esc(overall.due || '—') + '｜狀態：' + esc(overall.status) + '｜' + esc(overall.by) + ' ' + esc(overall.at.slice(0, 10)) + '</p>' : '<div class="note">尚未填寫。</div>') +
        (D.canReview ? '<button type="button" class="btn small" data-rv="">' + (overall ? '修改' : '填寫') + '整體結論</button>' : '') + '</div><div id="rvBox"></div>';
      $('#qSel').addEventListener('change', function () { S.d39Q = this.value; paint(); });
      $('#qPrint').addEventListener('click', printNow);
      $$('[data-rv]', body).forEach(function (b) { b.addEventListener('click', function () { form(b.getAttribute('data-rv')); }); });
      function form(code) {
        var rv = revOf(code) || {}, nm = code ? X.met[code].name : '整體';
        var box = $('#rvBox');
        box.innerHTML = '<div class="card"><h3>' + esc(q + '｜' + nm) + '</h3><label class="f" for="rvC">檢討結論</label><textarea id="rvC" maxlength="1000">' + esc(rv.concl || '') + '</textarea>' +
          '<label class="f" for="rvA">改善措施</label><textarea id="rvA" maxlength="1000">' + esc(rv.act || '') + '</textarea><div class="row three">' +
          '<div><label class="f" for="rvO">負責人（自行填寫）</label><input type="text" id="rvO" maxlength="40" value="' + esc(rv.owner || '') + '"></div>' +
          '<div><label class="f" for="rvD">期限</label><input type="text" id="rvD" placeholder="yyyy-mm-dd" value="' + esc(rv.due || '') + '"></div>' +
          '<div><label class="f" for="rvS">狀態</label><select id="rvS">' + ['進行中', '已完成', '延續'].map(function (s) { return '<option' + (s === (rv.status || '進行中') ? ' selected' : '') + '>' + s + '</option>'; }).join('') + '</select></div></div>' +
          '<div class="actions-bar left"><button type="button" class="btn" id="rvSave">儲存</button><button type="button" class="btn ghost" id="rvX">取消</button></div></div>';
        box.scrollIntoView({ behavior: 'smooth', block: 'start' });
        $('#rvX').addEventListener('click', function () { box.innerHTML = ''; });
        $('#rvSave').addEventListener('click', function () {
          var bt = this; bt.disabled = true;
          api('dashReview', { q: q, code: code, concl: $('#rvC').value, act: $('#rvA').value, owner: $('#rvO').value, due: $('#rvD').value.trim(), status: $('#rvS').value }).then(function () {
            toast('已儲存季檢討紀錄', 'ok'); S.mon = null; viewDashboard(view);
          }).catch(function (e) { bt.disabled = false; toast(e.message, 'err'); });
        });
      }
    }

    /* ---------- 分組比較（D13–D15；v4.4 加 ATC、L0 查核項目、器具類型） ---------- */
    function paintGrp(D, X, body, comp) {
      var RL = m39Rule(D), lo = RL.count || RL;
      var dims = M39.DIMS.concat(D.v44 ? M39.DIMS44 : [], D.v46 ? M39.DIMS46 : []);
      var dim = S.d39Dim && dims.some(function (x) { return x[0] === S.d39Dim; }) ? S.d39Dim : 'PACK';
      var have = X.dimCodes[dim] || {};
      var rates = D.metrics.filter(function (x) { return x[4] === 'rate' && have[x[0]]; });
      var def = dim === 'L0' ? 'G2' : dim === 'DEV' ? 'D1' : have.T4 ? 'T4' : 'T1';
      if (v46()) { // v4.6：預設指標須在可比較月份有分母，避免整表空白
        var hasD = function (c) { return comp.some(function (m) { return (m39Get(X, m, 'ALL', 'ALL', c).d || 0) > 0; }); };
        if (!hasD(def)) { var r1 = rates.filter(function (x) { return hasD(x[0]); })[0]; if (r1) def = r1[0]; }
      }
      var code = S.d39Met && have[S.d39Met] && X.met[S.d39Met] && X.met[S.d39Met].type === 'rate' && S.d39Met.indexOf('C_') !== 0 ? S.d39Met : (have[def] ? def : (rates[0] || [])[0]);
      var span = S.d39Span || 6, allM = !!S.d39All;
      var pool = allM ? X.months : comp, months = pool.slice(-span);
      var GNOTE = { WARD: '病房只計住院與出院前紀錄；「未填病房碼」單獨列出。依病房名稱排序，不做排名。', DEPT: '科別依 PCNE_單位清單標準名稱彙總；依名稱排序，不做排名。',
        ATC: '一筆紀錄含多個 ATC 類別時，各類別各計一次，類別間不可相加；只計 ' + esc(D.cut) + ' 起。', L0: '只計 v4.1 起有填該項之紀錄；缺口率＝有缺口／（符合＋有缺口），無法確認列未評估。',
        DEV: '每次器具評估一筆；通過率只計首次指導且有判定者。' };
      var ctl = '<div class="card"><div class="ctl39"><div class="seg" role="group" aria-label="比較維度">' + dims.map(function (x) { return '<button type="button" data-dim="' + x[0] + '" class="' + (dim === x[0] ? 'on' : '') + '">' + x[1] + '</button>'; }).join('') + '</div>' +
        '<select id="gMet" aria-label="指標">' + rates.map(function (x) { return '<option value="' + x[0] + '"' + (x[0] === code ? ' selected' : '') + '>' + esc(x[2].slice(0, 1) + '｜' + x[1]) + '</option>'; }).join('') + '</select><div class="seg" role="group" aria-label="期間">' +
        [[6, '近 6 月'], [12, '近 12 月']].map(function (x) { return '<button type="button" data-span="' + x[0] + '" class="' + (span === x[0] ? 'on' : '') + '">' + x[1] + '</button>'; }).join('') + '</div>' +
        '<label class="chkl"><input type="checkbox" id="gAll"' + (allM ? ' checked' : '') + '> 含舊系統月份</label></div>' +
        (GNOTE[dim] ? '<p class="note">' + GNOTE[dim] + '</p>' : '') + '</div>';
      if (!months.length || !code) { body.innerHTML = ctl + '<div class="empty">' + (!months.length ? '尚無可比較月份' : '此維度尚無比率型資料') + '</div>'; bindG(); return; }
      var m = X.met[code];
      var keys = m39Sort(D, dim, Object.keys(X.keys[dim] || {}).filter(function (k) { return months.some(function (ym) { return X.I[ym + '|' + dim + '|' + k + '|N1']; }); }));
      var hidden = 0;
      if (dim === 'ATC' && keys.length > 40) {
        var vol = function (k) { return m39Get(X, months, dim, k, 'N1').n; };
        var top = keys.slice().sort(function (a, b) { return vol(b) - vol(a); }).slice(0, 40);
        hidden = keys.length - 40; keys = keys.filter(function (k) { return top.indexOf(k) >= 0; });
      }
      var hm = '<div class="card"><h3>' + esc(m.name) + '｜' + esc(dims.filter(function (x) { return x[0] === dim; })[0][1]) + ' × 月份</h3><div class="hwrap"><table class="t39 hm"><thead><tr><th>組別</th>' + months.map(function (x) { return '<th>' + esc(x.slice(2)) + '</th>'; }).join('') + '<th>期間</th></tr></thead><tbody>' +
        '<tr class="tot"><th>全科</th>' + months.map(function (x) { return m39Cell(m, m39Get(X, x, 'ALL', 'ALL', code), RL); }).join('') + m39Cell(m, m39Get(X, months, 'ALL', 'ALL', code), RL) + '</tr>' +
        keys.map(function (k) { return '<tr><th>' + esc(m39Name(D, dim, k)) + '</th>' + months.map(function (x) { return m39Cell(m, m39Get(X, x, dim, k, code), RL); }).join('') + m39Cell(m, m39Get(X, months, dim, k, code), RL) + '</tr>'; }).join('') +
        '</tbody></table></div><p class="note">格內為比率；滑鼠停留看分子／分母。' + esc(m39RuleTxt(D)) + (hidden ? '。依筆數取前 40 類，另 ' + hidden + ' 類未列' : '') + '。</p></div>';
      var baseV = months.map(function (x) { var r = m39Val(m, m39Get(X, x, 'ALL', 'ALL', code), RL); return r.ok ? r.v : null; });
      var big = keys.filter(function (k) { return m39Get(X, months, dim, k, code).d >= lo; }), small = keys.filter(function (k) { return big.indexOf(k) < 0; });
      var sm = '<div class="card"><h3>各組趨勢（實線）對全科（虛線）</h3><div class="smg">' + big.map(function (k) {
        var tot = m39Get(X, months, dim, k, code);
        return m39Multi(months, months.map(function (x) { var r = m39Val(m, m39Get(X, x, dim, k, code), RL); return r.ok ? r.v : null; }), baseV, m39Name(D, dim, k), '期間 ' + tot.n + '／' + tot.d);
      }).join('') + '</div>' + (small.length ? '<p class="note">期間合計分母未達 ' + lo + ' 而未繪圖：' + esc(small.map(function (k) { return m39Name(D, dim, k) + '（n=' + m39Get(X, months, dim, k, code).d + '）'; }).join('、')) + '</p>' : '') + '</div>';
      var h = Math.max(1, Math.floor(months.length / 2)), mB = months.slice(-h), mA = months.slice(-2 * h, -h);
      var items = keys.map(function (k) { var a = m39Val(m, m39Get(X, mA, dim, k, code), RL), b = m39Val(m, m39Get(X, mB, dim, k, code), RL); return { name: m39Name(D, dim, k), a: a.ok && a.cmp ? a.v : null, b: b.ok && b.cmp ? b.v : null }; });
      var sl = '<div class="card"><h3>前期 → 本期</h3>' + (mA.length ? m39Slope(items, mA[0].slice(2) + '～' + mA[mA.length - 1].slice(2), mB[0].slice(2) + '～' + mB[mB.length - 1].slice(2)) : '<div class="empty">期間太短</div>') + '</div>';
      var um = (dim === 'DEPT' || dim === 'WARD') && D.unmapped && D.unmapped !== '（無）' ? '<div class="card"><details><summary>未對應標準名稱之原始值（請於 PCNE_單位清單補標準名稱）</summary><p class="note">' + esc(D.unmapped) + '</p></details></div>' : '';
      body.innerHTML = ctl + hm + sm + sl + um;
      bindG();
      function bindG() {
        $$('[data-dim]', body).forEach(function (b) { b.addEventListener('click', function () { S.d39Dim = b.getAttribute('data-dim'); paint(); }); });
        $$('[data-span]', body).forEach(function (b) { b.addEventListener('click', function () { S.d39Span = +b.getAttribute('data-span'); paint(); }); });
        if ($('#gMet')) $('#gMet').addEventListener('change', function () { S.d39Met = this.value; paint(); });
        $('#gAll').addEventListener('change', function () { S.d39All = this.checked; paint(); });
      }
    }

    /* ---------- 填寫完整度（D16；v4.4 加 v4.1 欄位） ---------- */
    function paintCmp(D, X, body, comp) {
      var RL = m39Rule(D);
      var dims = [['ALL', '整體']].concat(M39.DIMS.filter(function (x) { return x[0] !== 'SRC'; })).concat(Object.keys(X.keys.PERSON).length ? [['PERSON', D.level >= 4 ? '填寫者' : '本人']] : []);
      var dim = S.c39Dim && dims.some(function (x) { return x[0] === S.c39Dim; }) ? S.c39Dim : 'ALL';
      var months = (S.d39All ? X.months : comp).slice(-6);
      if (!months.length) { body.innerHTML = '<div class="empty">尚無可分析月份</div>'; return; }
      var F = D.fields.map(function (f) { return X.met[f[0]]; });
      var ctl = '<div class="card"><div class="ctl39"><div class="seg" role="group" aria-label="分析層級">' + dims.map(function (x) { return '<button type="button" data-cd="' + x[0] + '" class="' + (dim === x[0] ? 'on' : '') + '">' + x[1] + '</button>'; }).join('') + '</div>' +
        '<label class="chkl"><input type="checkbox" id="cAll"' + (S.d39All ? ' checked' : '') + '> 含舊系統月份</label></div>' +
        '<p class="note">完整度＝已填／適用筆數；只計該欄位適用之紀錄（適用條件見欄位說明）。選「沒做／無法回答／不明」者算已填（統計欄「未評估」），另列筆數，不視為缺漏。點格子看缺漏紀錄（紀錄編號、時間、病歷號末四碼）。</p></div>';
      var out = ctl;
      if (dim === 'ALL') {
        out += '<div class="card"><h3>欄位 × 月份</h3><div class="hwrap"><table class="t39 hm"><thead><tr><th>欄位（適用）</th>' + months.map(function (x) { return '<th>' + esc(x.slice(2)) + '</th>'; }).join('') + '<th>未評估</th></tr></thead><tbody>' +
          F.map(function (f) { var tot = m39Get(X, months, 'ALL', 'ALL', f.code);
            return '<tr><th>' + esc(f.name) + '<small>' + esc(f.cond) + '</small></th>' + months.map(function (x) { return m39Cell(f, m39Get(X, x, 'ALL', 'ALL', f.code), RL, ' data-miss="' + f.code + '|' + x + '|ALL|ALL"'); }).join('') +
              '<td class="num">' + (tot.na ? tot.na + '（' + Math.round(tot.na / Math.max(tot.d, 1) * 100) + '%）' : '—') + '</td></tr>'; }).join('') + '</tbody></table></div></div>';
      } else {
        var keys = m39Sort(D, dim, Object.keys(X.keys[dim]).filter(function (k) { return months.some(function (ym) { return X.I[ym + '|' + dim + '|' + k + '|N1']; }); }));
        var mLast = months.slice(-3);
        out += '<div class="card"><h3>' + esc(dims.filter(function (x) { return x[0] === dim; })[0][1]) + ' × 欄位（' + esc(mLast[0]) + '～' + esc(mLast[mLast.length - 1]) + '）</h3><div class="hwrap"><table class="t39 hm"><thead><tr><th>組別</th><th>筆數</th>' +
          F.map(function (f) { return '<th class="vt" title="' + esc(f.cond) + '">' + esc(f.name) + '</th>'; }).join('') + '</tr></thead><tbody>' +
          keys.map(function (k) { return '<tr><th>' + esc(m39Name(D, dim, k)) + '</th><td class="num">' + m39Get(X, mLast, dim, k, 'N1').n + '</td>' + F.map(function (f) {
            return m39Cell(f, m39Get(X, mLast, dim, k, f.code), RL, ' data-miss="' + f.code + '|' + mLast.join(',') + '|' + dim + '|' + esc(k) + '"'); }).join('') + '</tr>'; }).join('') +
          '</tbody></table></div><p class="note">依名稱排序，不做排名。</p></div>';
      }
      body.innerHTML = out + '<div id="cmBox"></div>';
      $$('[data-cd]', body).forEach(function (b) { b.addEventListener('click', function () { S.c39Dim = b.getAttribute('data-cd'); paint(); }); });
      $('#cAll').addEventListener('change', function () { S.d39All = this.checked; paint(); });
      $$('[data-miss]', body).forEach(function (td) { td.classList.add('clk'); td.addEventListener('click', function () {
        var p = td.getAttribute('data-miss').split('|'), yms = p[1].split(','), box = $('#cmBox'), f = X.met[p[0]];
        box.innerHTML = '<div class="card"><div class="empty">查詢缺漏紀錄…</div></div>';
        Promise.all(yms.map(function (ym) { return vapi('dashMissing', { field: p[0], ym: ym, dim: p[2], key: p[3] }); })).then(function (rs) {
          var it = [].concat.apply([], rs.map(function (r) { return r.items; }));
          box.innerHTML = '<div class="card"><h3>缺漏：' + esc(f.name) + '｜' + esc(p[2] === 'ALL' ? '整體' : m39Name(D, p[2], p[3])) + '｜' + esc(yms.join('、')) + '</h3>' +
            (it.length ? '<table class="t39"><thead><tr><th>紀錄編號</th><th>時間</th><th>病歷末四碼</th><th>面向</th>' + (D.level >= 4 ? '<th>填寫者</th>' : '') + '</tr></thead><tbody>' +
              it.map(function (x) { return '<tr><td>' + esc(x.id) + '</td><td>' + esc(x.time) + '</td><td>' + esc(x.last4) + '</td><td>' + esc(m39Name(D, 'PACK', x.pack)) + '</td>' + (D.level >= 4 ? '<td>' + esc(x.name) + '</td>' : '') + '</tr>'; }).join('') + '</tbody></table>' : '<div class="note">無缺漏紀錄（或非本人紀錄）。</div>') +
            (rs.some(function (r) { return r.capped; }) ? '<p class="note">每月最多列 200 筆。</p>' : '') + '</div>';
          box.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }).catch(function (e) { box.innerHTML = '<div class="msg err">' + esc(e.message) + '</div>'; });
      }); });
    }

    /* ---------- 疾病模組（v4.4 新；舊版疾病面向、高齡照護之高價值資料移入） ---------- */
    function paintMod(D, X, body, comp) {
      if (!S.modD) {
        body.innerHTML = '<div class="empty">載入疾病模組資料…</div>';
        vapi('dashModule', {}).then(function (m) { S.modD = m; if (V === 'MOD') paint(); }).catch(function (e) { body.innerHTML = '<div class="msg err">' + esc(e.message) + '</div>'; });
        return;
      }
      var RL = m39Rule(D), M = S.modD, span = S.modSpan || 3, months = comp.slice(-span);
      if (!months.length) { body.innerHTML = '<div class="empty">' + esc(D.cut) + ' 起尚無資料</div>'; return; }
      var packs = m39Sort(D, 'PACK', Object.keys(X.keys.PACK || {}).filter(function (k) { return months.some(function (ym) { return X.I[ym + '|PACK|' + k + '|N1']; }); }));
      var pk = S.modPack && (packs.indexOf(S.modPack) >= 0 || S.modPack === 'GERI') ? S.modPack : (packs[0] || 'GERI');
      var ctl = '<div class="card"><div class="ctl39"><label class="f" for="modPack" style="margin:0">疾病面向</label><select id="modPack">' +
        packs.map(function (k) { return '<option value="' + esc(k) + '"' + (k === pk ? ' selected' : '') + '>' + esc(m39Name(D, 'PACK', k)) + '</option>'; }).join('') +
        '<option value="GERI"' + (pk === 'GERI' ? ' selected' : '') + '>高齡照護（≥65 歲，跨面向）</option></select><div class="seg" role="group" aria-label="期間">' +
        [[3, '近 3 月'], [6, '近 6 月'], [12, '近 12 月']].map(function (x) { return '<button type="button" data-mspan="' + x[0] + '" class="' + (span === x[0] ? 'on' : '') + '">' + x[1] + '</button>'; }).join('') + '</div>' +
        '<span class="note">' + esc(months[0] + '～' + months[months.length - 1]) + '｜' + esc(m39RuleTxt(D)) + '</span></div></div>';
      var vTxt = function (m, v) { var r = m39Val(m, v, RL); return esc(r.txt) + (r.ci ? '<sup>*</sup>' : ''); };
      var nd = function (v) { return v.d ? v.n + '／' + v.d : '—'; };
      var legacy = function (codes, title, note) {
        var rs = codes.map(function (c) {
          var n = 0, d = 0; M.rows.forEach(function (r) { if (r[2] === c && r[1] === (pk === 'GERI' ? 'GERI' : pk) && months.indexOf(r[0]) >= 0) { n += r[3]; d += r[4]; } });
          return { c: c, v: { n: n, d: d, na: 0, k: 1 } };
        }).filter(function (x) { return M.defs[x.c]; });
        if (!rs.length) return '';
        return '<div class="card"><h3>' + esc(title) + '</h3><table class="t39"><thead><tr><th>指標</th><th>分子／分母</th><th>比率</th></tr></thead><tbody>' +
          rs.map(function (x) { return '<tr><td>' + esc(M.defs[x.c].replace(/^[^：]*：/, '')) + ' <span class="note">' + esc(x.c) + '</span></td><td class="num">' + nd(x.v) + '</td><td class="num">' + vTxt({ type: 'rate' }, x.v) + '</td></tr>'; }).join('') +
          '</tbody></table><p class="note">' + esc(note) + '</p></div>';
      };
      var drill = function (kind, code, val, label, n) { return n ? '<button type="button" class="lnk" data-mr="' + kind + '|' + code + '|' + val + '" title="看紀錄（末四碼）">' + n + '</button>' : '0'; };
      var html = ctl;
      if (pk === 'GERI') {
        var ge = Object.keys(M.defs).filter(function (c) { return /^GE-/.test(c); }).sort(function (a, b) { return a.localeCompare(b, 'en', { numeric: true }); });
        html += legacy(ge, '高齡照護（舊版「高齡照護」頁移入）', '沿用 v3 高齡指標定義，由面向月報讀取，不重算；年齡分層熱圖已停用。') || '<div class="empty">期間內無高齡指標資料</div>';
      } else {
        var P = function (c, ms) { return m39Get(X, ms || months, 'PACK', pk, c); };
        var n1 = P('N1').n, n2 = P('N2').n, tn = 0, tt = 0;
        M.rows.forEach(function (r) { if (r[1] === pk && r[2] === 'T1' && months.indexOf(r[0]) >= 0 && r[5]) { tn += r[3]; tt += r[5]; } });
        html += '<div class="card"><h2>' + esc(m39Name(D, 'PACK', pk)) + '</h2><div class="dcards three"><div class="dcard"><div class="dk">人次</div><div class="big">' + n2 + '</div><div class="ds">紀錄 ' + n1 + ' 筆</div></div>' +
          '<div class="dcard"><div class="dk">人次對每月目標</div><div class="big">' + (tt ? Math.round(tn / tt * 1000) / 10 + '%' : '—') + '</div><div class="ds">' + (tt ? tn + '／' + tt + '（舊版疾病面向頁移入）' : '未設每月目標') + '</div></div>' +
          '<div class="dcard"><div class="dk">急症分流</div><div class="big">' + P('Z1').n + '</div><div class="ds">119 ' + P('Z119').n + '｜急診 ' + P('ZED').n + '｜當日 ' + P('ZSAME').n + '｜只記急症 ' + P('ZAB').n + '</div></div></div></div>';
        var kc = ['R1V2', 'A5', 'A6', 'G2', 'RH', 'G1', 'G3', 'T4', 'D1', 'T1', 'F2', 'F4'].filter(function (c) { return X.met[c]; });
        html += '<div class="card"><h3>本面向重點指標</h3><table class="t39"><thead><tr><th>層</th><th>指標</th><th>分子／分母</th><th>值</th></tr></thead><tbody>' +
          kc.map(function (c) { var m = X.met[c], ms = m.type === 'median' ? months.slice(-1) : months, v = P(c, ms);
            return '<tr><td class="g">' + esc((m.grp || '').slice(0, 1)) + '</td><td>' + esc(m.name) + (m.type === 'median' ? ' <span class="note">（' + esc(ms[0]) + '）</span>' : '') + (m39Ceil(D, m, v) ? ' <span class="tag">天花板</span>' : '') + '</td><td class="num">' + (m.type === 'median' ? 'n=' + v.d : nd(v)) + '</td><td class="num">' + vTxt(m, v) + '</td></tr>'; }).join('') + '</tbody></table></div>';
        var l0 = (D.l0Pack || {})[pk] || [];
        if (l0.length) html += '<div class="card"><h3>藥師查核（L0）</h3><div class="hwrap"><table class="t39 hm"><thead><tr><th>項目</th><th>符合</th><th>有缺口</th><th>無法確認</th><th>不適用</th><th>缺口率</th></tr></thead><tbody>' +
          l0.map(function (c) { var g = m39Get(X, months, 'L0', c, 'G2'), x = m39Get(X, months, 'L0', c, 'L0X');
            return '<tr><th>' + esc((D.dimNames || {})['L0|' + c] || c) + '</th><td class="num">' + (g.d - g.n) + '</td><td class="num">' + drill('L0', c, 'GAP', '', g.n) + '</td><td class="num">' + drill('L0', c, 'UNK', '', g.na) + '</td><td class="num">' + x.n + '</td>' + m39Cell(X.met.G2, g, RL) + '</tr>'; }).join('') +
          '</tbody></table></div><p class="note">缺口率＝有缺口／（符合＋有缺口）；未填之項目不計。點數字看紀錄。</p></div>';
        var l1 = (D.l1Pack || {})[pk] || [];
        if (l1.length) html += '<div class="card"><h3>面向評估（L1，問病人）</h3><div class="hwrap"><table class="t39 hm"><thead><tr><th>題目</th><th>有答</th><th>異常回答</th><th>異常率</th></tr></thead><tbody>' +
          l1.map(function (c) { var g = m39Get(X, months, 'L1', c, 'L1A');
            return '<tr><th>' + esc((D.dimNames || {})['L1|' + c] || c) + '</th><td class="num">' + g.d + '</td><td class="num">' + drill('L1', c, 'ABN', '', g.n) + '</td>' + m39Cell(X.met.L1A, g, RL) + '</tr>'; }).join('') + '</tbody></table></div></div>';
        var tb = (D.tb4Pack || {})[pk] || [];
        if (tb.length) html += '<div class="card"><h3>教回 v4 逐項首次答對</h3><div class="hwrap"><table class="t39 hm"><thead><tr><th>要點</th><th>首次答對</th><th>未答對（部分／錯）</th><th>未評估</th><th>答對率</th></tr></thead><tbody>' +
          tb.map(function (c) { var g = m39Get(X, months, 'TB4', c, 'T4');
            return '<tr><th>' + esc((D.dimNames || {})['TB4|' + c] || c) + '</th><td class="num">' + g.n + '</td><td class="num">' + drill('TB4', c, 'NY', '', g.d - g.n) + '</td><td class="num">' + g.na + '</td>' + m39Cell(X.met.T4 || { code: 'T4', type: 'rate' }, g, RL) + '</tr>'; }).join('') + '</tbody></table></div></div>';
        var rf = Object.keys(X.keys.RF || {}).filter(function (k) { return (D.itemPack || {})[k] === pk && m39Get(X, months, 'RF', k, 'Z1').n; });
        if (rf.length) html += '<div class="card"><h3>紅旗事件（本面向專屬）</h3><table class="t39"><tbody>' + rf.map(function (k) { return '<tr><td>' + esc((D.dimNames || {})['RF|' + k] || k) + '</td><td class="num">' + m39Get(X, months, 'RF', k, 'Z1').n + '</td></tr>'; }).join('') + '</tbody></table></div>';
        html += legacy(['K1', 'K2', 'K3', 'K4', 'K5'].map(function (k) { return pk + '-' + k; }), '關鍵指標 K1–K5（舊版疾病面向頁移入）', '沿用 v3 定義，由面向月報讀取，不重算；K3、K4 為追蹤結果，分母常為 0；K5 為平衡指標，越低越好。');
      }
      body.innerHTML = html + '<div id="modBox"></div>';
      $('#modPack').addEventListener('change', function () { S.modPack = this.value; paint(); });
      $$('[data-mspan]', body).forEach(function (b) { b.addEventListener('click', function () { S.modSpan = +b.getAttribute('data-mspan'); paint(); }); });
      $$('[data-mr]', body).forEach(function (b) { b.addEventListener('click', function () {
        var p = b.getAttribute('data-mr').split('|'), box = $('#modBox');
        box.innerHTML = '<div class="card"><div class="empty">查詢紀錄…</div></div>';
        vapi('dashModRecs', { kind: p[0], code: p[1], val: p[2], yms: months }).then(function (r) {
          box.innerHTML = '<div class="card"><h3>' + esc(((D.dimNames || {})[p[0] + '|' + p[1]] || p[1]) + '｜' + months[0] + '～' + months[months.length - 1]) + '</h3>' +
            (r.items.length ? '<table class="t39"><thead><tr><th>紀錄編號</th><th>時間</th><th>病歷末四碼</th><th>回答</th>' + (D.level >= 4 ? '<th>填寫者</th>' : '') + '</tr></thead><tbody>' +
              r.items.map(function (x) { return '<tr><td>' + esc(x.id) + '</td><td>' + esc(x.time) + '</td><td>' + esc(x.last4) + '</td><td>' + esc(x.val) + '</td>' + (D.level >= 4 ? '<td>' + esc(x.name) + '</td>' : '') + '</tr>'; }).join('') + '</tbody></table>' : '<div class="note">無紀錄（非管理者只列本人紀錄）。</div>') +
            (r.capped ? '<p class="note">最多列 200 筆。</p>' : '') + '</div>';
          box.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }).catch(function (e) { box.innerHTML = '<div class="msg err">' + esc(e.message) + '</div>'; });
      }); });
    }

    /* ---------- 資料效度（v4.4 新；舊版資料品質頁移入） ---------- */
    function paintVal(D, X, body, comp) {
      var RL = m39Rule(D), months = comp.slice(-6);
      if (!months.length) { body.innerHTML = '<div class="empty">尚無可分析月份</div>'; return; }
      var hd = '<thead><tr><th>項目</th>' + months.map(function (x) { return '<th>' + esc(x.slice(2)) + '</th>'; }).join('') + '</tr></thead>';
      var rows = ['N1', 'QT', 'Q1', 'QL', 'QQ', 'QS', 'QS30', 'T1'].filter(function (c) { return X.met[c]; });
      var t1 = '<div class="card"><h3>紀錄效度 × 月份</h3><div class="hwrap"><table class="t39 hm">' + hd + '<tbody>' + rows.map(function (c) { var m = X.met[c];
        return '<tr><th>' + esc(c === 'T1' ? '首次教回完全正確（天花板偵測）' : m.name) + '</th>' + months.map(function (x) { var v = m39Get(X, x, 'ALL', 'ALL', c); return m39Cell(m, v, RL, '', m39Ceil(D, m, v) ? 'ceil' : ''); }).join('') + '</tr>'; }).join('') +
        '</tbody></table></div><p class="note">批次補登＝單人單日 ≥40 筆之人日；填寫秒數為系統計時，事後補登者偏短。粗框＝天花板（≥' + (D.ceiling || {}).pct + '% 且 n≥' + (D.ceiling || {}).n + '）。</p></div>';
      var pks = m39Sort(D, 'PACK', Object.keys(X.keys.PACK || {}).filter(function (k) { return m39Get(X, months, 'PACK', k, 'T1').d; }));
      var t2 = '<div class="card"><h3>首次教回天花板偵測：面向 × 月份</h3><div class="hwrap"><table class="t39 hm">' + hd + '<tbody>' + pks.map(function (k) {
        return '<tr><th>' + esc(m39Name(D, 'PACK', k)) + '</th>' + months.map(function (x) { var v = m39Get(X, x, 'PACK', k, 'T1'); return m39Cell(X.met.T1, v, RL, '', m39Ceil(D, X.met.T1, v) ? 'ceil' : ''); }).join('') + '</tr>'; }).join('') + '</tbody></table></div></div>';
      var vers = Object.keys(X.keys.VER || {}).sort();
      var t3 = '<div class="card"><h3>規則版本分布（v4.1 起紀錄）</h3>' + (vers.length ? '<div class="hwrap"><table class="t39">' + hd + '<tbody>' + vers.map(function (k) {
        return '<tr><th>' + esc(k) + '</th>' + months.map(function (x) { return '<td class="num">' + (m39Get(X, x, 'VER', k, 'N1').n || '') + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>' : '<div class="note">尚無 v4.1 紀錄。</div>') +
        '<p class="note">版本不同代表當時品項規則或題項不同；跨版本比較需註明。月報核對碼 ' + esc(D.checksum || '—') + '。</p></div>';
      body.innerHTML = t1 + t2 + t3 + contentPanel();
    }

    /* ---------- 改善看板（舊版分頁移入；SPC 訊號自動建卡） ---------- */
    function paintKb(body) {
      body.innerHTML = '<div class="empty">載入改善看板…</div>';
      var draw = function (d) {
        if (V !== 'KB') return;
        body.innerHTML = kanbanHtml(d);
        $$('[data-kb]', body).forEach(function (f) {
          f.addEventListener('submit', function (e) {
            e.preventDefault();
            var b = f.querySelector('button'); b.disabled = true;
            vapi('kanban', { id: f.getAttribute('data-kb'), status: f.status.value, owner: f.owner.value, cause: f.cause.value, pdsa: f.pdsa.value })
              .then(function (d2) { toast('已更新看板卡片'); if (S.mon) S.mon.at = 0; draw(d2); }, function (e2) { b.disabled = false; toast(e2.message, 'err'); });
          });
        });
      };
      vapi('kanban', {}).then(draw).catch(function (e) { body.innerHTML = '<div class="msg err">' + esc(e.message) + '</div>'; });
    }
    function printNow() { document.body.classList.add('print-dash'); window.print(); setTimeout(function () { document.body.classList.remove('print-dash'); }, 500); }
  }

  /* ================= v4.6.0 記錄介面重構（MC46；Sean 2026-12-06 D01–D12） =================
   * D01 快速記錄（預設，單一畫面）／完整照護（七步：指導前→開場→問病人→說明→教回→約定與追蹤→收尾）
   * 題目歸一：R01 漏服一題連動用藥行為評估；R02 吞嚥一題連動快篩與查核；R10–R13 用語；D06 未經查證規則不顯示
   * MC46-02 記錄時點；MC46-29 單選群組名稱。設定「v46記錄介面」＝FALSE 時回 v4.4 單頁表單。 */
  function v46() { return !!(S.boot && S.boot.v46 && S.boot.v46.on); }
  function v46Lv() { return { L1: 1, L2: 2, L3: 3, L4: 4 }[S.boot && S.boot.user && S.boot.user.level] || 1; }
  var V46_STEPS = [['1', '指導前'], ['2', '開場'], ['3', '問病人'], ['4', '說明'], ['5', '教回'], ['6', '約定與追蹤'], ['7', '收尾']];
  S.v46mode = 'QUICK';
  function v46Card(step, title, id) {
    var c = document.createElement('div'); c.className = 'card'; c.setAttribute('data-v46s', step); if (id) c.id = id;
    c.innerHTML = '<h2>' + esc(title) + '</h2>'; return c;
  }
  function v46Radio(f, name, value) {
    var x = $('input[name="' + name + '"][value="' + value + '"]', f); if (!x || x.checked) return;
    x.checked = true; syncChip(x); x.dispatchEvent(new Event('change', { bubbles: true }));
  }
  var __viewRecord46 = viewRecord;
  viewRecord = function (view) {
    __viewRecord46(view);
    var f = $('#recForm', view);
    if (f && v46() && f._v38 && !f._v46) { v46Enhance(f); updateProgress(f); }
  };
  function v46Enhance(f) {
    f._v46 = true; f.classList.add('v46');
    var mode = (S.prefill46 || S.v46mode) === 'FULL' ? 'FULL' : 'QUICK'; S.prefill46 = null;
    var top = document.createElement('div'); top.className = 'v46top';
    top.innerHTML = '<div class="v46mode" role="radiogroup" aria-label="記錄方式">' + chip('v46mode', 'QUICK', '快速記錄', mode === 'QUICK', 'radio') + chip('v46mode', 'FULL', '完整照護', mode === 'FULL', 'radio') +
      '<span class="note" id="v46modeNote"></span></div><div id="v46sug" class="hidden"></div>' +
      '<ol class="v46bar" id="v46bar" aria-label="完整照護步驟">' + V46_STEPS.map(function (s) {
        return '<li><button type="button" data-v46go="' + s[0] + '"><span class="n">' + s[0] + '</span><span class="t">' + s[1] + '</span><span class="m"></span></button></li>'; }).join('') + '</ol>';
    f.insertBefore(top, f.firstChild);
    $('#prog', f).classList.add('hidden');
    top.addEventListener('change', function (e) { // 切換方式不算填寫（不標未送出草稿）
      if (e.target.name !== 'v46mode') return;
      e.stopPropagation(); syncChip(e.target); S.v46mode = e.target.value; v46Mode(f, e.target.value);
    });
    // 既有區塊
    var sec1 = $('[data-sec="1"]', f), drugCard = f.dq.closest('.card'), devCard = $('#devCard', f), packCard = f.pack.closest('.card');
    var behCard = $('#behWrap', f).closest('.card'), scrCard = $('#scrCard', f), tbCard = $('#taskWrap', f).closest('.card');
    var fuCard = $('[data-field="fu"]', f).closest('.card'), xrCard = $('#xrCard', f), fbCard = $('#optFeedback', f);
    // B1 指導前：病人、藥品、本次重點、先看病歷
    var focus = v46Card('1', '本次重點');
    var mods = $('[data-field="modules"]', f), p2 = $('#packs2', f).closest('details');
    [$('[data-field="pack"]', packCard), $('#packNote', f), $('#packAlt', f), $('#packMulti', f), mods, p2].forEach(function (n) { if (n) focus.appendChild(n); });
    if (mods) mods.classList.add('v46full'); if (p2) p2.classList.add('v46full');
    focus.insertAdjacentHTML('beforeend', '<div id="v46Prob"></div><div id="v46L0" class="v46full"></div>');
    // B2 開場：指導對象、急症警訊
    var open = v46Card('2', '開場');
    var tg = $('[data-field="target"]', f); tg.classList.add('v46full'); open.appendChild(tg);
    open.insertAdjacentHTML('beforeend', '<div class="orow v46tri" data-field="v46tri"><span class="otext" id="v46triL">先問：有沒有急症警訊（喘、意識改變、胸痛、嚴重過敏、大出血、中風徵兆）？</span><span class="seg3">' +
      chip('v46tri', 'N', '沒有', false, 'radio') + chip('v46tri', 'Y', '有', false, 'radio') + '</span></div><div id="v46Tri" class="hidden"></div>');
    // B3 問病人
    var ask3 = v46Card('3', '問病人'); ask3.insertAdjacentHTML('beforeend', '<div id="v46L1"></div>');
    behCard.setAttribute('data-v46s', '3'); scrCard.setAttribute('data-v46s', '3'); scrCard.classList.add('v46full');
    $('h2', behCard).textContent = '用藥行為與介入';
    // B4 說明
    packCard.setAttribute('data-v46s', '4'); $('h2', packCard).textContent = '說明（勾選題目自動帶入回應）';
    var qIn = f.question; if (qIn) { qIn.classList.add('v46full'); var ql = qIn.previousElementSibling; if (ql && ql.tagName === 'LABEL') ql.classList.add('v46full'); }
    // B5 教回
    devCard.setAttribute('data-v46s', '5'); tbCard.setAttribute('data-v46s', '5'); $('#taskWrap', f).classList.add('v46full');
    // B6 約定與追蹤
    fuCard.setAttribute('data-v46s', '6'); var cov = $('#covWrap', f); if (cov) cov.classList.add('v46full');
    // B7 收尾
    xrCard.setAttribute('data-v46s', '7'); xrCard.classList.add('v46full'); fbCard.setAttribute('data-v46s', '7'); fbCard.classList.add('v46full');
    var at = v46Card('7', '記錄時點');
    var td = today();
    at.insertAdjacentHTML('beforeend', '<div class="orow" data-field="v46at" role="radiogroup" aria-labelledby="v46atL"><span class="otext" id="v46atL">這筆是指導當下記錄，還是事後補登？</span><span class="seg3">' +
      chip('v46at', 'NOW', '指導當下', true, 'radio') + chip('v46at', 'LATE', '事後補登', false, 'radio') + '</span></div>' +
      '<div id="v46dateBox" class="hidden sub-q" data-field="v46date"><label class="f" for="v46date">實際指導日期 <span class="req">*</span></label><input type="date" id="v46date" name="v46date" min="' + ymdAdd(td, -30) + '" max="' + td + '"></div>');
    sec1.setAttribute('data-v46s', '1'); drugCard.setAttribute('data-v46s', '1');
    // 依步驟重排
    var anchor = $('.sticky-submit', f);
    [sec1, drugCard, focus, open, ask3, behCard, scrCard, packCard, devCard, tbCard, fuCard, xrCard, fbCard, at].forEach(function (n) { f.insertBefore(n, anchor); });
    // 底部：上一步／下一步
    $('.actions-bar', anchor).insertAdjacentHTML('afterbegin', '<button type="button" class="btn ghost v46nav" id="v46prev">上一步</button><button type="button" class="btn ghost v46nav" id="v46next">下一步</button>');
    $('#v46prev', f).addEventListener('click', function () { v46Set(f, (f._v46s || 1) - 1); });
    $('#v46next', f).addEventListener('click', function () { v46Set(f, (f._v46s || 1) + 1); });
    $$('#v46bar [data-v46go]', f).forEach(function (b) { b.addEventListener('click', function () { v46Set(f, +b.getAttribute('data-v46go'), true); }); });
    // 用語（R08 教回、R11 快篩）
    var tbTxt = { FULL: '答對（不經提示完全說出）', PART: '提示後答對或部分正確', NONE: '未答對' };
    $$('#tbWhole .chip, #tbAfter .chip', f).forEach(function (l) { var x = $('input', l); if (x && tbTxt[x.value]) l.lastChild.nodeValue = tbTxt[x.value]; });
    var scTxt = { N: '沒有困難', Y: '有困難', U: '沒問' };
    $$('#scrRows .chip', scrCard).forEach(function (l) { var x = $('input', l); if (x && scTxt[x.value]) l.lastChild.nodeValue = scTxt[x.value]; });
    var sn = $('.note', scrCard); if (sn) sn.firstChild.nodeValue = '每題選「沒有困難／有困難／沒問」；選「有困難」再勾細項。';
    f.addEventListener('change', function (e) { v46OnChange(f, e); });
    v46Place(f);
    v46Mode(f, mode);
  }
  function v46Mode(f, mode) {
    f.classList.toggle('v46q', mode === 'QUICK'); f.classList.toggle('v46f', mode === 'FULL');
    $('#v46modeNote', f).textContent = mode === 'QUICK' ? '一頁完成：病人、藥品、說明、教回、用藥行為、追蹤；未出現的項目記為「沒做」。' : '依指導順序七步；可跳步、隨時可送出。';
    if (mode === 'FULL') v46Set(f, f._v46s || 1); else $$('[data-v46s]', f).forEach(function (c) { c.classList.remove('v46cur'); });
    v46Paint(f);
  }
  function v46Set(f, n, toErr) {
    n = Math.max(1, Math.min(7, n)); f._v46s = n;
    $$('[data-v46s]', f).forEach(function (c) { c.classList.toggle('v46cur', c.getAttribute('data-v46s') === String(n)); });
    $$('#v46bar [data-v46go]', f).forEach(function (b) { var on = b.getAttribute('data-v46go') === String(n); b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
    $('#v46prev', f).disabled = n <= 1; $('#v46next', f).classList.toggle('hidden', n >= 7);
    var t = $('#v46bar', f); if (t && f.classList.contains('v46f')) t.scrollIntoView({ block: 'nearest' });
    if (toErr) {
      var miss = localCheck(collect(f, { data: function () { return ''; } }));
      var m = miss.filter(function (x) { var b = v46Box(f, x.field); return b && b.closest('[data-v46s]') && b.closest('[data-v46s]').getAttribute('data-v46s') === String(n); })[0];
      if (m) { var b = v46Box(f, m.field); b.scrollIntoView({ behavior: 'smooth', block: 'center' }); var i = $('input,select,textarea', b); if (i) i.focus({ preventScroll: true }); }
    }
  }
  function v46Box(f, field) { return field === 'devices' ? $('#devCard', f) : $('[data-field="' + field + '"]', f); }
  /** renderV41 會以 innerHTML 重畫：先把節點搬回 #v41Box 保留勾選，畫完再搬到各步驟 */
  var __renderV41_46 = renderV41;
  renderV41 = function (f) {
    var box = f && $('#v41Box', f);
    if (f && f._v46 && box) ['.v41tri', '.v41l1', '.v41l0', '.v41prob'].forEach(function (s) { var n = $(s, f); if (n && n.parentNode !== box) box.appendChild(n); });
    __renderV41_46(f);
    if (f && f._v46) v46Place(f);
  };
  function v46Place(f) {
    var mv = function (sel, slot) { var n = $(sel, f), s = $(slot, f); if (n && s) s.appendChild(n); };
    mv('.v41tri', '#v46Tri'); mv('.v41l1', '#v46L1'); mv('.v41l0', '#v46L0'); mv('.v41prob', '#v46Prob');
    var tl = $('.v41tri > label.f', f); if (tl) tl.textContent = '有哪一項？（有任一項先處置）';
    var l1l = $('.v41l1 > label.f', f); if (l1l) l1l.classList.add('hidden');
    var l0s = $('.v41l0 > summary', f); if (l0s) l0s.textContent = '先看病歷（藥師自己查，不問病人）';
    $$('.v41l1 .chip', f).forEach(function (l) { var t = l.lastChild; if (t && t.nodeType === 3) t.nodeValue = t.nodeValue.replace(/^(有)（[^）]*）$/, '$1'); }); // R10
    $$('.v41l1 .orow', f).forEach(function (r) { if (!$('input[name="l1_L1-ALL-ADH"]', r)) r.classList.add('v46full'); }); // 快速記錄只留漏服一題
    $$('.v41l0 .otext .note', f).forEach(function (n) { var o = n.parentNode; o.title = '依據：' + n.textContent; n.remove(); }); // R16
    $$('.v41l1 .orow, .v41l1 label.f', f).forEach(function (r) { var t = r.firstChild && r.firstChild.nodeType === 3 ? r.firstChild : null; if (t) t.nodeValue = t.nodeValue.replace(/（首次、轉銜或藥單變更時問）/, ''); });
    $$('.v41l1 .otext', f).forEach(function (o) { o.textContent = o.textContent.replace(/（首次、轉銜或藥單變更時問）/, ''); });
    $$('.v41l0 .orow, #tasks .orow', f).forEach(function (r) { if (/吞嚥/.test(r.textContent)) r.classList.add('v46swal'); });
    if (vals(f, 'rf').length) { v46Radio(f, 'v46tri', 'Y'); }
    v46Paint(f);
  }
  function v46OnChange(f, e) {
    var n = e.target.name || '', v = e.target.value;
    if (n === 'v46tri') {
      $('#v46Tri', f).classList.toggle('hidden', v !== 'Y');
      if (v === 'N') $$('input[name=rf]:checked', f).forEach(function (x) { x.checked = false; syncChip(x); x.dispatchEvent(new Event('change', { bubbles: true })); });
    }
    if (n === 'l1_L1-ALL-ADH') { // R01：漏服一題連動用藥行為評估
      var cur = radio(f, 'behEval');
      if (v === 'Y') v46Radio(f, 'behEval', 'FOUND');
      else if (v === 'N' && (!cur || cur === 'NA')) v46Radio(f, 'behEval', 'NONE');
      else if (v === 'U' && !cur) v46Radio(f, 'behEval', 'NA');
      if (v === 'Y') { var m01 = $('input[name="behaviors"][value="M01"]', f); if (m01 && !m01.checked) { m01.checked = true; syncChip(m01); m01.dispatchEvent(new Event('change', { bubbles: true })); } }
    }
    if (n === 'l1_L1-STROKE-1' && v === 'Y') { // R02：吞嚥一題連動快篩身體功能
      v46Radio(f, 'scr_PHY', 'Y');
      var p12 = $('input[name="issues"][value="P12"]', f); if (p12 && !p12.checked) { p12.checked = true; syncChip(p12); p12.dispatchEvent(new Event('change', { bubbles: true })); }
    }
    if (n === 'v46at') $('#v46dateBox', f).classList.toggle('hidden', v !== 'LATE');
  }
  function v46Paint(f) {
    if (!f || !f._v46) return;
    var swal = radio(f, 'l1_L1-STROKE-1') === 'Y';
    $$('.v46swal', f).forEach(function (r) { r.classList.toggle('hidden', !swal); });
    $$('#tasks .orow', f).forEach(function (r) { var na = $('input[value="NA"]', r); r.classList.toggle('na', !!(na && na.checked)); });
    var ev = $('[data-field="behEval"]', f), adh = radio(f, 'l1_L1-ALL-ADH');
    if (ev) { var h = $('.v46auto', ev); if (!h) { ev.insertAdjacentHTML('beforeend', '<div class="hint v46auto"></div>'); h = $('.v46auto', ev); } h.textContent = adh ? '已依「漏服或自行停藥」回答自動帶入，可修改。' : ''; }
    // 建議改完整照護
    var ag = parseInt(f.age.value, 10), hs = f._drugs ? haState(f) : { ha: [] }, why = [];
    if (ag >= 65) why.push('≥65 歲'); if (f.source.value === 'IPD' || f.source.value === 'DC') why.push('住院或出院前'); if (hs.ha.length) why.push('含高警訊藥品');
    var sg = $('#v46sug', f), q = f.classList.contains('v46q');
    sg.className = q && why.length ? 'msg info' : 'hidden';
    sg.innerHTML = q && why.length ? '此病人' + esc(why.join('、')) + '，建議改用完整照護。 <button type="button" class="btn small ghost" id="v46toFull">改用完整照護</button>' : '';
    var tf = $('#v46toFull', f); if (tf) tf.onclick = function () { v46Radio(f, 'v46mode', 'FULL'); };
    // 步驟缺項
    var miss = localCheck(collect(f, { data: function () { return ''; } })), bad = {};
    miss.forEach(function (m) { var b = v46Box(f, m.field), st = b && b.closest('[data-v46s]'); var k = st ? st.getAttribute('data-v46s') : '7'; bad[k] = (bad[k] || 0) + 1; });
    $$('#v46bar [data-v46go]', f).forEach(function (b) { var k = b.getAttribute('data-v46go'); b.classList.toggle('todo', !!bad[k]); $('.m', b).textContent = bad[k] ? '缺 ' + bad[k] : ''; });
    var rt = $('#v46roleTxt', f); if (rt && f.fuRole) { var ro = f.fuRole.options[f.fuRole.selectedIndex]; rt.textContent = ro ? ro.text : ''; } // 程式帶值時同步收合標題
    // MC46-29：群組名稱（外層含其他欄位者不加，避免取到內層標籤）
    $$('[data-field]', f).forEach(function (d) {
      if (d.getAttribute('role') || !$('input[type=radio],input[type=checkbox]', d) || $('[data-field]', d)) return;
      var lb = $('label.f', d); if (!lb) return;
      if (!lb.id) lb.id = 'lb46_' + d.getAttribute('data-field');
      d.setAttribute('role', $('input[type=radio]', d) ? 'radiogroup' : 'group'); d.setAttribute('aria-labelledby', lb.id);
    });
  }
  var __upd46 = updateProgress;
  updateProgress = function (f) { __upd46(f); if (f && f._v46) v46Paint(f); };
  var __sfe46 = showFieldErrors;
  showFieldErrors = function (f, miss) {
    if (f && f._v46 && f.classList.contains('v46f') && miss.length) { var b = v46Box(f, miss[0].field), st = b && b.closest('[data-v46s]'); if (st) v46Set(f, +st.getAttribute('data-v46s')); }
    __sfe46(f, miss);
  };
  var __collect46 = collect;
  collect = function (f) {
    var r = __collect46(f);
    if (!f || !f._v46) return r;
    r.v46 = true; r.recMode = f.classList.contains('v46q') ? 'QUICK' : 'FULL';
    r.recTime = radio(f, 'v46at') || 'NOW'; r.eduDate = r.recTime === 'LATE' && f.v46date ? f.v46date.value : '';
    if (r.recMode === 'QUICK' && r.v38 && r.screen) Object.keys(S.boot.v38.screen).forEach(function (k) { if (!r.screen[k]) r.screen[k] = 'U'; }); // 未出現＝未評估
    return r;
  };
  var __lc46 = localCheck;
  localCheck = function (r) {
    var e = __lc46(r);
    if (r.v46 && r.recTime === 'LATE' && !/^\d{4}-\d{2}-\d{2}$/.test(r.eduDate || '')) e.push({ field: 'v46date', text: '事後補登的實際指導日期' });
    return e;
  };
  /** D06：未經查證之品項規則不顯示於記錄畫面（規則編號仍隨紀錄保存，供資料效度追查） */
  var __rules46 = renderV41Rules;
  renderV41Rules = function (f) {
    __rules46(f);
    if (!f || !v46()) return;
    var box = $('#v41Rules', f), lis = box ? $$('li', box) : [];
    lis.forEach(function (li) { if (/未經查證/.test(li.textContent)) li.remove(); });
    if (box && lis.length && !$$('li', box).length) box.innerHTML = '';
  };
  /** 入口：首頁「快速記錄／完整照護」 */
  function carePre(p) {
    var o = {}, pk = p.pack || '', has = pk && window.HCP_CARE.has(pk);
    if (p.mrn) o.mrn = p.mrn; if (p.drugs && p.drugs.length) o.drugs = p.drugs.filter(function (c) { return S.drugIdx[c]; });
    if (p.source) o.src = p.source; if (p.fix) o.fix = p.fix; if (pk === 'OTHER') o.other = 1;
    if (has) o.pack = pk; else if (pk && pk !== 'OTHER') o.topic = packName(pk); // 特殊製劑、檢驗值等主題：先帶到題庫找核定過的回答
    return o;
  }
  function careGo(o) { window.HCP_CARE.start(o); go('care'); }
  function v46Start(mode) { S.v46mode = mode; S.prefill46 = mode; startRecord({ entry: '面向' }); }

  /* ---------- 待追蹤（D07 主動聯絡／等回診；MC46-03 測試病歷號；MC46-23 科別） ---------- */
  function v46Fus(t) { return (t.followups || []).filter(function (f) { return !f.test || S.v46test; }); }
  function v46Refs(t) { return (t.referrals || []).filter(function (x) { return !x.test || S.v46test; }); }
  var __badge46 = setTaskBadge;
  setTaskBadge = function (t) {
    if (!v46()) return __badge46(t);
    var td = today();
    var n = v46Fus(t).filter(function (f) { return f.mode !== 'VISIT' && (f.overdue || f.due <= td); }).length + v46Refs(t).length + ((t.reviews || {}).mine || []).length;
    var b = $('#taskBadge'); if (b) { b.textContent = n; b.classList.toggle('hidden', !n); }
    var a = $('nav.tabs a[data-v=tasks]'); if (a) a.setAttribute('aria-label', '待追蹤' + (n ? '，今天要處理 ' + n + ' 件' : ''));
  };

  /* ---------- 病人頁：近期病人一鍵開啟（MC46-25） ---------- */
  var __hist46 = viewHistory;
  viewHistory = function (view) {
    __hist46(view);
    if (!v46()) return;
    var c = $('.card', view); if (c) $('h2', c).textContent = '病人';
    var box = document.createElement('div'); box.className = 'card'; box.id = 'v46recent'; box.innerHTML = '<h2>近 7 日我照護的病人</h2><div class="note">載入中…</div>';
    view.insertBefore(box, $('#hres', view));
    var draw = function (h) {
      var rs = (h.recent || []).filter(function (r) { return !r.test || S.v46test; });
      box.innerHTML = '<h2>近 7 日我照護的病人</h2>' + (rs.length ? rs.slice(0, 10).map(function (r) {
        return '<div class="dres"><div class="dmain"><b>' + whoTxt(r) + '</b>' + (r.test ? ' <span class="tag">測試</span>' : '') + '　' + esc(r.packName) + ' <span class="note">' + esc(r.time) + '</span></div><button type="button" class="btn small" data-v46open="' + esc(r.recordId) + '">開啟</button></div>';
      }).join('') + '<p class="note">開啟時會調出完整病歷號並留存稽核紀錄。</p>' : '<div class="empty">近 7 日沒有紀錄</div>');
      $$('[data-v46open]', box).forEach(function (b) { b.addEventListener('click', function () {
        b.disabled = true;
        api('pid', { recordId: b.getAttribute('data-v46open') }).then(function (d) {
          if (!d.mrn) { b.disabled = false; toast('舊紀錄未保存完整病歷號，請手動輸入', 'err'); return; }
          var fm = $('#hf'); fm.mrn.value = d.mrn; fm.requestSubmit ? fm.requestSubmit() : fm.dispatchEvent(new Event('submit', { cancelable: true }));
          box.classList.add('hidden');
        }).catch(function (e) { b.disabled = false; toast(e.message, 'err'); });
      }); });
    };
    (S.homeCache && Date.now() - S.homeCache.at < 300000 ? Promise.resolve(S.homeCache.h) : vapi('home').then(function (h) { S.homeCache = { at: Date.now(), h: h }; return h; }))
      .then(draw).catch(function () { box.remove(); });
  };
  /* ---------- v4.7 D-02／D-03（Sean 2026-12-07 簽核）：藥師本次完成自動帶入改為條件式規則 ----------
   * 通則：只採本筆實際作答。教回答對／提示後答對／未答對＝已說明；L1 篩檢題答「有問題」不帶入；
   * L0「不適用」一律不帶入；行動型作業（轉介、回饋醫師、介入、處方、發卡）L0 只認「符合」；查核型 L0「符合」或「有缺口」。
   * 證據題未涵蓋作業全部核心要素者不建規則（改人工）：CAD-A12、AMI-A21、AMI-A22、COPD-A12、HNC-A11、HNC-A12、
   * LUNGCA-A11、BREASTCA-A11、BREASTCA-A12、INFECT-A11、DM-A22、CRC-A11。
   * 規則回傳 Y＝自動帶入；P＝待判定（證據已答完但條件不成立，送出前提醒一次，不代填）；''＝證據未答完。 */
  function v47Ans(f, item) {
    if (/^L1-/.test(item)) return radio(f, 'l1_' + item) || '';
    if (/^L0-/.test(item)) return radio(f, 'l0_' + item) || '';
    return radio(f, 'tb_' + item) || '';
  }
  function v47Done(item, v) {
    if (/^L1-/.test(item)) return !!v && v !== 'U';
    if (/^L0-/.test(item)) return !!v && v !== 'UNK';
    return v === 'Y' || v === 'P' || v === 'N';
  }
  var V47_WHY = {
    OTC: '病人有使用院外藥或保健品：完成交互作用篩檢後手動點「已完成」',
    NA: '查核項目答「不適用」：請判定本作業為「已完成」或「不適用」（需理由）',
    GAP: '查核有缺口：完成轉介、回饋醫師或介入後手動點「已完成」',
    NOOK: '查核項目無一「符合」：請判定本作業',
    SABA: '緩解藥用量過多：回報醫師後手動點「已完成」'
  };
  function v47L0(okSet, item) { return function (a) { var v = a[item]; return okSet.indexOf(v) >= 0 ? 'Y' : v === 'NA' ? 'P:NA' : 'P:GAP'; }; }
  function v47Multi(items) { return function (a) {
    var vs = items.map(function (it) { return a[it]; });
    if (vs.indexOf('GAP') >= 0) return 'P:GAP';
    return vs.indexOf('OK') >= 0 ? 'Y' : 'P:NOOK';
  }; }
  var v47Tb = function () { return 'Y'; };
  var v47Otc = function (a) { return a['L1-ALL-OTC'] === 'N' ? 'Y' : 'P:OTC'; };
  var V47_RULES = {
    'AMI-A11': [['TB4-AMI-1'], v47Tb], 'ASTHMA-A21': [['TB4-ASTHMA-1'], v47Tb], 'HNC-A13': [['TB4-HNC-2'], v47Tb],
    'LUNGCA-A13': [['TB4-LUNGCA-2'], v47Tb], 'PAIN-A21': [['TB4-PAIN-1'], v47Tb],
    'CAD-A13': [['L1-ALL-OTC'], v47Otc], 'AMI-A13': [['L1-ALL-OTC'], v47Otc], 'HF-A12': [['L1-ALL-OTC'], v47Otc],
    'AMI-A12': [['L0-AMI-1', 'L0-AMI-2', 'L0-AMI-3', 'L0-AMI-4'], v47Multi(['L0-AMI-1', 'L0-AMI-2', 'L0-AMI-3', 'L0-AMI-4'])],
    'DEMENTIA-A12': [['L0-DEMENTIA-1', 'L0-DEMENTIA-2'], v47Multi(['L0-DEMENTIA-1', 'L0-DEMENTIA-2'])],
    'HF-A11': [['L0-HF-2', 'TB4-HF-2'], v47L0(['OK', 'GAP'], 'L0-HF-2')],
    'STROKE-A21': [['L0-STROKE-4'], v47L0(['OK', 'GAP'], 'L0-STROKE-4')],
    'TBI-A11': [['L0-TBI-1'], v47L0(['OK', 'GAP'], 'L0-TBI-1')],
    'NRDS-A12': [['L0-NRDS-2'], v47L0(['OK', 'GAP'], 'L0-NRDS-2')],
    'INFECT-A13': [['L0-INFECT-2'], v47L0(['OK', 'GAP'], 'L0-INFECT-2')],
    'COPD-A21': [['L0-COPD-3'], v47L0(['OK'], 'L0-COPD-3')],
    'DM-A13': [['L0-DM-3'], v47L0(['OK'], 'L0-DM-3')],
    'LUNGCA-A12': [['L0-LUNGCA-2'], v47L0(['OK'], 'L0-LUNGCA-2')],
    'AKD-A12': [['L0-AKD-1', 'TB4-AKD-1'], v47L0(['OK'], 'L0-AKD-1')],
    'ASTHMA-A12': [['L1-ASTHMA-3'], function (a) { return a['L1-ASTHMA-3'] === 'Y' ? 'P:SABA' : 'Y'; }],
    'DM-A11': [['L1-DM-1', 'TB4-DM-1'], v47Tb],
    'INFECT-A12': [['L1-ALL-OTC', 'L0-INFECT-3'], function (a) {
      if (a['L1-ALL-OTC'] !== 'N') return 'P:OTC';
      return a['L0-INFECT-3'] === 'OK' || a['L0-INFECT-3'] === 'NA' ? 'Y' : 'P:GAP'; }]
  };
  /** 回傳 {s:'Y'|'P'|'', why} */
  function v47Eval(f, code) {
    var rule = V47_RULES[code]; if (!rule) return null;
    var a = {}, all = true;
    rule[0].forEach(function (it) { var v = v47Ans(f, it); a[it] = v; if (!v47Done(it, v)) all = false; });
    if (!all) return { s: '' };
    var r = rule[1](a);
    return r === 'Y' ? { s: 'Y' } : { s: 'P', why: V47_WHY[r.slice(2)] || '' };
  }
  function v46AutoTasks(f) {
    f._taskAuto = f._taskAuto || {}; f._taskTouch = f._taskTouch || {}; f._taskPend = {};
    $$('#tasks .orow', f).forEach(function (row) {
      var y = $('input[value="Y"]', row); if (!y) return;
      var code = y.name.slice(5), ev = v47Eval(f, code);
      if (!ev) { row.classList.remove('v47pend'); return; } // 無規則：維持人工（裝置實測自動完成另由 syncAutoTasks 處理，不動其標記）
      if (f._taskAuto[code] && !y.checked) { f._taskTouch[code] = 1; delete f._taskAuto[code]; } // 自動帶入後被人工改掉：之後不再覆蓋
      var none = $('input[value=""]', row), cur = radio(f, y.name) || '';
      if (!f._taskTouch[code]) {
        if (ev.s === 'Y' && !y.checked && (!cur || f._taskAuto[code])) { y.checked = true; syncChip(y); f._taskAuto[code] = 1; }
        else if (ev.s !== 'Y' && f._taskAuto[code] && y.checked) { y.checked = false; syncChip(y); if (none) { none.checked = true; syncChip(none); } delete f._taskAuto[code]; }
      }
      cur = radio(f, y.name) || '';
      var pend = ev.s === 'P' && !cur;
      if (pend) f._taskPend[code] = ev.why;
      row.classList.toggle('autoset', !!f._taskAuto[code]);
      row.classList.toggle('v47pend', pend);
      var tip = $('.v47why', row);
      if (pend && !tip) { row.insertAdjacentHTML('beforeend', '<div class="v47why note"></div>'); tip = $('.v47why', row); }
      if (tip) { tip.textContent = pend ? '待判定：' + ev.why : ''; tip.classList.toggle('hidden', !pend); }
      row.title = f._taskAuto[code] ? '依本筆已作答項目自動帶入：' + V47_RULES[code][0].join('、') + '（可改）' : '';
    });
  }
  var FRONT_VER = '5.17.0'; // v4.7 D-17：前端版本（前後端可分版更新）
  /* v4.7 D-08（MC46-14）：本次重點下拉最上方列出已選藥品對應之已確認疾病面向；一藥多面向全部置頂，不自動選定 */
  function v47PinPacks(f) {
    var sel = f && f.pack; if (!sel) return;
    var old = $('optgroup.v47pin', sel); if (old) old.remove();
    var seen = {}, list = [];
    (f._drugs || []).forEach(function (c) { var d = drug(c); if (!d) return;
      d.packs.forEach(function (p0) { var q = p0.slice(-1) === '?', p = q ? p0.slice(0, -1) : p0;
        if (seen[p] === undefined && packLive(p) && !v38IsMod(p)) { seen[p] = q; list.push(p); } else if (seen[p] === true && !q) seen[p] = false; }); });
    if (!list.length) return;
    list.sort(function (a, b) { return (seen[a] ? 1 : 0) - (seen[b] ? 1 : 0); }); // 已確認對照在前
    var g = document.createElement('optgroup'); g.className = 'v47pin'; g.label = '依本次藥品建議（請選一個）';
    list.forEach(function (p) { var o = document.createElement('option'); o.value = p; o.textContent = packName(p) + (seen[p] ? '・對照待確認' : ''); g.appendChild(o); });
    var cur = sel.value;
    sel.insertBefore(g, sel.options[1] ? sel.options[1].parentNode === sel ? sel.options[1] : sel.options[1].parentNode : null);
    if (cur) sel.value = cur;
  }
  var __rd47 = renderDrugs;
  renderDrugs = function (f) { __rd47(f); v47PinPacks(f); };
  /* v4.7 D-11：月報彙總（dashMon，與畫面所示相同之彙總列；不含逐筆或末四碼明細）存 sessionStorage 10 分鐘 */
  function v47MonKey(u) { return u ? [u.email, u.level, u.role, u.unit].join('|') : ''; }
  function v47MonSave() {
    try { if (S.mon && S.boot) sessionStorage.setItem('hcp_mon', JSON.stringify({ k: v47MonKey(S.boot.user), at: S.mon.at, d: S.mon.d })); } catch (e) { try { sessionStorage.removeItem('hcp_mon'); } catch (e2) { /* ignore */ } }
  }
  function v47MonLoad(u) {
    try {
      var mc = JSON.parse(sessionStorage.getItem('hcp_mon') || 'null');
      if (mc && mc.k === v47MonKey(u) && Date.now() - mc.at < 10 * 60 * 1000 && mc.d && mc.d.ready) S.mon = { at: mc.at, d: mc.d, X: m39Index(mc.d) };
      else sessionStorage.removeItem('hcp_mon');
    } catch (e) { /* ignore */ }
  }
  function v47Sid() {
    try { var a = new Uint8Array(12); crypto.getRandomValues(a); return 'S' + Array.prototype.map.call(a, function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); }
    catch (e) { return 'S' + Date.now().toString(36) + Math.random().toString(36).slice(2, 12); }
  }
  /** D-02①：送出時有待判定作業，提醒一次（不強制、不代填） */
  function v48Complete(f) { try { return !localCheck(collect(f, { data: function () { return ''; } })).length; } catch (x) { return false; } } // v4.8.1：必填未完成時先由必填檢核處理，不先跳提醒
  function v47PendCheck(f, e) {
    if (!f._v46 || f._pendWarned || !v48Complete(f)) return;
    v46AutoTasks(f);
    var codes = Object.keys(f._taskPend || {}); if (!codes.length) return;
    e.preventDefault(); e.stopImmediatePropagation();
    f._pendWarned = 1;
    var names = codes.map(function (c) { var o = $('#tasks input[name="task_' + c + '"]', f); var t = o && o.closest('.orow') && $('.otext', o.closest('.orow')); return t ? t.textContent : c; });
    ask('「藥師本次完成」有 ' + codes.length + ' 項待判定：' + names.join('；') + '。要先回去判定嗎？（直接送出會記為「沒做」）', '回去判定', '直接送出', true).then(function (back) {
      if (back) { var r0 = $('#tasks .v47pend', f); if (r0) { r0.scrollIntoView({ block: 'center' }); var i0 = $('input', r0); if (i0) i0.focus(); } return; }
      f.requestSubmit ? f.requestSubmit() : f.dispatchEvent(new Event('submit', { cancelable: true }));
    });
  }
  /* ---------- 用語與版面（R04、R06、R07、R12；MC46-18） ---------- */
  function v46Words(f) {
    $$('#tbItems .chip, #tasks .chip, [data-field="behEval"] .chip', f).forEach(function (l) {
      var t = l.lastChild; if (!t || t.nodeType !== 3) return;
      t.nodeValue = t.nodeValue.replace(/^本次未評估$/, '沒做').replace(/^本次未做$/, '沒做');
    });
    var th = $('#taskWrap .hint', f); if (th) th.textContent = th.textContent.replace('保持「本次未做」', '保持「沒做」');
    $$('#covBox .chip', f).forEach(function (l) { var t = l.lastChild; if (t && t.nodeType === 3 && /提供用藥紀錄/.test(t.nodeValue)) t.nodeValue = '給病人用藥清單（藥歷）'; });
  }
  var __enh46b = v46Enhance;
  v46Enhance = function (f) {
    __enh46b(f);
    // R12 三種「沒填」的定義
    $('.v46top', f).insertAdjacentHTML('beforeend', '<div class="note v46legend">選項用語：<b>沒做</b>＝時間不夠這次沒做；<b>不適用</b>＝與此病人無關；<b>無法回答</b>＝病人狀況無法回答。</div>');
    // R07 分類下拉收進「依分類篩選」，主要以搜尋與需求晶片找題
    var cat = f.cat && f.cat.closest('div'), stg = $('#stageBox', f);
    if (cat) { var d = document.createElement('details'); d.className = 'sub v46cat'; d.innerHTML = '<summary>依分類篩選</summary>'; cat.parentNode.insertBefore(d, cat); d.appendChild(cat); if (stg) d.appendChild(stg); }
    // R04 追蹤職類預設藥師並收合
    var fr = f.fuRole && f.fuRole.closest('div');
    if (fr) { var d2 = document.createElement('details'); d2.className = 'sub v46role'; d2.innerHTML = '<summary>追蹤職類：<span id="v46roleTxt"></span>（更改）</summary>'; fr.parentNode.insertBefore(d2, fr); d2.appendChild(fr);
      var st = function () { var o = f.fuRole.options[f.fuRole.selectedIndex]; $('#v46roleTxt', f).textContent = o ? o.text : ''; }; f.fuRole.addEventListener('change', st); st(); }
    f.addEventListener('change', function (e) { if (/^task_/.test(e.target.name || '') && e.isTrusted) { (f._taskTouch = f._taskTouch || {})[e.target.name.slice(5)] = 1; } });
    f.addEventListener('submit', function (e) { v47PendCheck(f, e); }, true); // v4.7 D-02①
  };
  var __paint46b = v46Paint;
  v46Paint = function (f) {
    if (!f || !f._v46) return;
    v46AutoTasks(f); v46Words(f);
    __paint46b(f);
  };
  var __col46b = collect;
  collect = function (f) {
    var r = __col46b(f);
    if (f && f._v46) r.taskAuto = Object.keys(f._taskAuto || {}).filter(function (c) { return r.tasks && r.tasks[c] === 'Y'; });
    if (f) { f._sid = f._sid || v47Sid(); r.sid = f._sid; } // v4.7 D-07：每張表單一個送出識別碼（清空重填或送出成功後換新表單）
    return r;
  };
  // MC46-18：記錄頁往下捲動時收起頁首
  // 頁首在記錄頁不固定（隨頁面捲走），分頁列固定於最上方；不以捲動事件切換，避免版面跳動
  window.addEventListener('hashchange', function () { document.body.classList.toggle('v46rec', v46() && currentView() === 'record'); });
  // MC46-27：L3 以上登入後背景先取月報，開儀表板不必等待
  var __route46 = route;
  route = function () {
    __route46();
    document.body.classList.toggle('v46rec', v46() && currentView() === 'record');
    if (!v46() || S.monPref || v46Lv() < 3 || currentView() === 'dashboard') return;
    S.monPref = true;
    setTimeout(function () { if (S.mon) return; api('dashMon', {}).then(function (d) { if (d.ready && !S.mon) { S.mon = { at: Date.now(), d: d, X: m39Index(d) }; v47MonSave(); } }).catch(function () { S.monPref = false; }); }, 4000);
  };
  /** MC46-21：更新時間只留時刻（耗時秒數僅 L4 可見） */
  function v46Upd(t) {
    if (!v46() || v46Lv() >= 4) return '資料更新至 ' + esc(t || '尚未彙總');
    var m = String(t || '').match(/(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/);
    return '資料更新：' + (m ? (m[1] === today() ? '今天 ' : m[1] + ' ') + m[2] : esc(t || '尚未彙總'));
  }
  /* ---------- v4.8.1 全人快篩第一期（Sean 2026-12-07 簽核 v4.8 藍圖 W-01～W-08、W-15；4_ 承接對照上半團隊修正版） ----------
   * 原則：線索只提示、點了才帶入（吞藥一題維持 v4.6 R02 既有自動帶入）；前次結果只顯示不預填；處理方式不代選；
   *       送出時提醒一次不強制；有自殺或自傷想法須建立轉介（既有強制規則不變）。 */
  function v481() { return v46() && !!(S.boot && S.boot.v481 && S.boot.v481.on); }
  function v481Dom(code) { var V = S.boot.v38.screen, k = Object.keys(V).filter(function (x) { return V[x][1].indexOf(code) >= 0; })[0]; return k || ''; }
  function v481Txt(code) { return codeText('發現問題', code); }
  /** W-01：必填原因（各條件分列；年齡未填不得預設為選填） */
  function v481Why(f) {
    var ag = f.age.value === '' ? null : parseInt(f.age.value, 10), src = f.source ? f.source.value : '', st = f._drugs ? haState(f) : { ha: [] }, w = [];
    if (ag !== null && ag >= 65) w.push(ag + ' 歲（≥65）');
    if (src === 'IPD') w.push('住院'); if (src === 'DC') w.push('出院前');
    if (st.ha.length) w.push('含高警訊藥品');
    if (w.length) return '本次必填：' + w.join('、') + '。';
    if (ag === null) return '年齡未填，無法判斷是否必填：請先填年齡。';
    return '本次選填，可略過（未滿 65 歲、非住院或出院前、無高警訊藥品）。';
  }
  /** W-02：由前面作答推得之線索（依 4_ 團隊修正版）；opts＝一鍵帶入之細項分流 */
  function v481Clues(f) {
    var C = { PHY: [], EMO: [], LIT: [], SUP: [], COORD: [] }, beh = vals(f, 'behaviors'), tg = radio(f, 'target');
    if (radio(f, 'l1_L1-STROKE-1') === 'Y') C.PHY.push({ k: 'swal', t: '開場：吞藥有困難（已帶入身體功能）。另檢視是否用可能加重吞嚥困難之藥品（抗膽鹼、精神科藥物），個別藥品請用安心桃選。' });
    if ($$('input[data-k="ck"][value="N"]:checked', f).length) C.PHY.push({ k: 'dev', t: '裝置步驟未做到：先判斷是做不到還是不知道。', opts: [['做不到（手部力量、吸氣力、視力）', 'P12'], ['不知道步驟', 'P23']] });
    if (beh.indexOf('M08') >= 0) C.PHY.push({ k: 'M08', t: '未依指示自我監測：先判斷原因。', opts: [['不會操作血糖機或血壓計', 'P12'], ['不知道要測', 'P23'], ['沒有設備或費用', 'P32']] });
    if (beh.indexOf('M03') >= 0) {
      C.EMO.push({ k: 'M03m', t: '漏服或服藥時間錯誤：若因常忘記，請在本列評估記憶。' });
      C.LIT.push({ k: 'M03', t: '漏服或服藥時間錯誤：依原因分流（常忘記請改評估「情緒與認知」）。', opts: [['擔心副作用或覺得不需要', 'P23'], ['費用或取藥困難', 'P32'], ['作息不配合', 'P33']] });
    }
    if (tg === 'CG' || tg === 'BOTH') {
      C.LIT.push({ k: 'cg', t: '指導對象含照顧者：本列改評估照顧者；照顧者非華語時使用其能理解之語言資源。' });
      C.SUP.push({ k: 'cg2', t: '指導對象含照顧者：請在下方記錄「實際給藥者」，追蹤電話找對人。' });
    }
    if (beh.indexOf('M09') >= 0) C.SUP.push({ k: 'M09', t: '與食物、飲料或酒精不當併用。', opts: [['生活習慣', 'P33']] });
    if (beh.indexOf('M05') >= 0) C.COORD.push({ k: 'M05', t: '重複用藥或多處取藥。', opts: [['照護協調困難', 'P52']] });
    if (beh.indexOf('M06') >= 0 || radio(f, 'l1_L1-ALL-OTC') === 'Y') C.COORD.push({ k: 'otc', t: '有院外藥、偏方或保健品：列入用藥清單、提醒回診帶全部藥品；交互作用請用安心桃選，本平台不判定。', opts: [['藥物問題', 'P13']] });
    var pl = radio(f, 'poly'); if (pl === '5-9' || pl === 'GE10') C.COORD.push({ k: 'poly', t: '長期用藥 ≥5 項（只作線索，不代表有問題）。' });
    var src = f.source ? f.source.value : ''; if (src === 'IPD' || src === 'DC') C.COORD.push({ k: 'tr', t: '住院／出院前轉銜（只作線索）；出入院藥單有落差、多處取藥或有院外藥時才選「照護協調困難」。' });
    return C;
  }
  /** 一鍵帶入：選該列「有困難」並勾細項；記錄線索來源 */
  function v481Pick(f, code, src) {
    var dom = v481Dom(code); if (!dom) return;
    v46Radio(f, 'scr_' + dom, 'Y');
    var x = $('input[name="issues"][value="' + code + '"]', f);
    if (x && !x.checked) { x.checked = true; syncChip(x); x.dispatchEvent(new Event('change', { bubbles: true })); }
    (f._scrClue = f._scrClue || {})[code] = src || 'clue';
    v481Paint(f);
  }
  function v481Enhance(f) {
    if (f._v481) return; f._v481 = true; f._scrClue = {}; f._scrPrev = {};
    var sc = $('#scrCard', f); if (!sc) return;
    var B = S.boot.v481;
    $('h2', sc).insertAdjacentHTML('afterend', '<div class="msg info v481why" id="v481why" role="status"></div>');
    var note = $('.note', sc); if (note) note.firstChild.nodeValue = '問病人的四列選「沒有困難／有困難／沒問」；照護協調為藥師判斷，選「沒有問題／有問題／沒評估」。選「有」再勾細項並決定處理方式。';
    Object.keys(S.boot.v38.screen).forEach(function (k) {
      var row = $('input[name="scr_' + k + '"]', sc); row = row && row.closest('.orow'); if (!row) return;
      row.insertAdjacentHTML('afterend', '<div class="v481clue hidden" id="v481c_' + k + '"></div><div class="v481prev hidden" id="v481p_' + k + '"></div>');
      var det = $('#scrd_' + k, f); if (det) det.insertAdjacentHTML('afterend', '<div class="v481plan" id="v481pl_' + k + '"></div>');
    });
    // W-03：照護協調改藥師判斷列
    var cr = $('input[name="scr_COORD"]', sc); cr = cr && cr.closest('.orow');
    if (cr) {
      $('.otext', cr).innerHTML = '<b>藥師判斷：照護協調</b><span class="hint">不問病人。出院帶藥與入院前用藥未核對、看 ≥2 家院所、多處取藥、有院外藥或保健品未列清單 → 有問題</span>';
      var lab = { N: '沒有問題', Y: '有問題', U: '沒評估' };
      $$('.chip', cr).forEach(function (l) { var x = $('input', l); if (x && lab[x.value]) l.lastChild.nodeValue = lab[x.value]; });
    }
    // 實際給藥者（4_ 指導對象列團隊修正）
    var sup = $('#v481c_SUP', f);
    if (sup) sup.insertAdjacentHTML('afterend', '<div class="v481giver" data-field="giver"><span class="note">實際給藥者（追蹤電話找誰）：</span><span class="chips">' +
      Object.keys(B.giver).map(function (g) { return chip('giver', g, B.giver[g], false, 'radio'); }).join('') + '</span></div>');
    // W-06：教回後回頭提示
    var tb = $('#taskWrap', f); tb = tb && tb.closest('.card');
    if (tb) tb.insertAdjacentHTML('beforeend', '<div class="msg warn hidden" id="v481tb" role="status"></div>');
    // W-07：約定與追蹤步驟收尾摘要
    var fu = $('[data-field="fu"]', f); fu = fu && fu.closest('.card');
    if (fu) $('h2', fu).insertAdjacentHTML('afterend', '<div class="msg hidden" id="v481sum" role="status"></div>');
    f.addEventListener('click', function (e) {
      var b = e.target.closest('[data-v481pick]'); if (b) { v481Pick(f, b.getAttribute('data-v481pick'), b.getAttribute('data-src') || 'clue'); return; }
      var t = e.target.closest('[data-v481tb]');
      if (t) { var c = t.getAttribute('data-v481tb'); if (c === 'no') f._tbDismiss = 1; else v481Pick(f, c, 'tb'); v481Paint(f); return; }
      if (e.target.closest('#v481go')) { v46Set(f, 3); var s3 = $('#scrCard', f); if (s3) s3.scrollIntoView({ block: 'start' }); }
    });
    f.addEventListener('change', function (e) {
      var n = e.target.name || '';
      if (/^scrpa_/.test(n)) v481OnPlan(f, n.slice(6), e.target.value);
      if (/^scrprev_/.test(n)) f._scrPrev[n.slice(8)] = e.target.value;
      v481Paint(f);
    });
    f.addEventListener('submit', function (e) { v481SubmitCheck(f, e); }, true);
  }
  /** W-05：選「安排追蹤」帶入電話追蹤（出院前 2 個工作日、其餘 7 天）與藥師；選「轉介」帶入現有建議職類 */
  function v481OnPlan(f, code, a) {
    if (a === 'FU') {
      v46Radio(f, 'fuMode', 'TEL');
      var dc = f.source && f.source.value === 'DC', d = 7;
      if (dc) { var t = new Date(), k = 0; d = 0; while (k < 2) { d++; t.setDate(t.getDate() + 1); if (t.getDay() !== 0 && t.getDay() !== 6) k++; } }
      if (f.fuDays) { f.fuDays.value = d; f.fuDays.dispatchEvent(new Event('change', { bubbles: true })); }
      if (f.fuRole && $('option[value="PHA"]', f.fuRole)) { f.fuRole.value = 'PHA'; f.fuRole.dispatchEvent(new Event('change', { bubbles: true })); }
      toast('已設定電話追蹤 ' + d + ' 天（' + (dc ? '出院後 2 個工作日內' : '7 天') + '）、藥師；可在「約定與追蹤」修改');
    }
    if (a === 'REF') { var r = V38_ISSUE_ROLE[code]; if (r) { setChecked(f, 'xr', r, true); v38XrRows(f); v38Issues(f); updateProgress(f); } }
  }
  function v481Issues(f) { return v38IssueVals(f).filter(function (c) { return !!v481Dom(c); }); }
  function v481Missing(f) { return v481Issues(f).filter(function (c) { if (c === 'P24') return false; var a = radio(f, 'scrpa_' + c); return !a || (a === 'NONE' && !radio(f, 'scrpw_' + c)); }); }
  function v481Paint(f) {
    if (!f || !f._v481) return;
    var B = S.boot.v481, why = $('#v481why', f); if (why) why.textContent = v481Why(f);
    var C = v481Clues(f), prev = (f._visit && f._visit.prevScr) || null;
    Object.keys(C).forEach(function (k) {
      var box = $('#v481c_' + k, f); if (!box) return;
      var ch = C[k].map(function (c) {
        return '<div class="v481c"><span class="v481tag">線索</span>' + esc(c.t) + (c.opts ? ' ' + c.opts.map(function (o) {
          return '<button type="button" class="btn small ghost" data-v481pick="' + esc(o[1]) + '">' + esc(o[0]) + '→' + esc(v481Txt(o[1])) + '</button>'; }).join(' ') : '') + '</div>';
      }).join('');
      if (box._h !== ch) { box._h = ch; box.innerHTML = ch; }
      box.classList.toggle('hidden', !C[k].length);
      var pb = $('#v481p_' + k, f), items = prev ? prev.items.filter(function (c) { return v481Dom(c) === k; }) : [];
      if (pb) {
        if (items.length && pb.getAttribute('data-for') !== prev.date + items.join()) {
          pb.setAttribute('data-for', prev.date + items.join());
          pb.innerHTML = items.map(function (c) { return '<div class="v481pv">上次 ' + esc(prev.date.slice(5)) + '：' + esc(v481Txt(c)) + ' <span class="chips">' +
            chip('scrprev_' + c, 'STILL', B.prev.STILL, f._scrPrev[c] === 'STILL', 'radio') + chip('scrprev_' + c, 'BETTER', B.prev.BETTER, f._scrPrev[c] === 'BETTER', 'radio') + '</span></div>'; }).join('');
        }
        pb.classList.toggle('hidden', !items.length);
      }
      // W-05：每個勾選細項之處理方式
      var pl = $('#v481pl_' + k, f); if (!pl) return;
      var iss = v481Issues(f).filter(function (c) { return v481Dom(c) === k; });
      // 結構只在細項組合改變時重建（避免點選時重繪使 change 事件失落）；狀態以 class 切換
      var key = iss.join(',');
      if (pl._h !== key) {
        pl._h = key;
        pl.innerHTML = iss.map(function (c) {
          if (c === 'P24') return '<div class="v481pr"><b>' + esc(v481Txt(c)) + '</b>：處理方式固定為「轉介」，須在「跨職類需求與轉介」建立轉介（醫師、臨床心理師或社工師）。</div>';
          var a = radio(f, 'scrpa_' + c), w = radio(f, 'scrpw_' + c);
          return '<div class="v481pr" data-field="scrpa_' + esc(c) + '" data-c="' + esc(c) + '"><b>' + esc(v481Txt(c)) + '</b> 這次怎麼處理：<span class="chips">' +
            Object.keys(B.plan).map(function (p) { return chip('scrpa_' + c, p, B.plan[p], a === p, 'radio'); }).join('') + '</span>' +
            '<div class="chips v481w hidden">理由：' + Object.keys(B.why).map(function (p) { return chip('scrpw_' + c, p, B.why[p], w === p, 'radio'); }).join('') + '</div></div>';
        }).join('');
      }
      $$('.v481pr[data-c]', pl).forEach(function (row) {
        var c = row.getAttribute('data-c'), a = radio(f, 'scrpa_' + c);
        row.classList.toggle('v481need', !a || (a === 'NONE' && !radio(f, 'scrpw_' + c)));
        $('.v481w', row).classList.toggle('hidden', a !== 'NONE');
      });
    });
    // W-06：教回未答對 ≥1 或提示後答對 ≥2，而理解列非「有困難」
    var tbv = $$('input[name^="tb_"]:checked', f).map(function (x) { return x.value; }), nN = tbv.filter(function (v) { return v === 'N'; }).length, nP = tbv.filter(function (v) { return v === 'P'; }).length;
    var tbb = $('#v481tb', f), showTb = (nN >= 1 || nP >= 2) && radio(f, 'scr_LIT') !== 'Y' && !f._tbDismiss;
    if (tbb) {
      tbb.innerHTML = showTb ? '教回結果（未答對 ' + nN + '、提示後答對 ' + nP + '）顯示理解可能有困難，要更新全人快篩「理解與健康識能」嗎？ ' +
        '<button type="button" class="btn small ghost" data-v481tb="P22">聽不懂或記不住→' + esc(v481Txt('P22')) + '</button> <button type="button" class="btn small ghost" data-v481tb="P23">觀念錯誤→' + esc(v481Txt('P23')) + '</button> <button type="button" class="btn small ghost" data-v481tb="no">不需要</button>' : '';
      tbb.classList.toggle('hidden', !showTb);
    }
    // W-07：收尾摘要
    var sum = $('#v481sum', f), all = v481Issues(f), miss = v481Missing(f);
    if (sum) {
      sum.innerHTML = all.length ? '全人快篩發現 ' + all.length + ' 項' + (miss.length ? '，尚未決定處理方式 ' + miss.length + ' 項：' + esc(miss.map(v481Txt).join('、')) + ' <button type="button" class="btn small ghost" id="v481go">回到快篩</button>' : '，皆已決定處理方式。') : '';
      sum.className = 'msg ' + (miss.length ? 'warn' : 'info') + (all.length ? '' : ' hidden');
    }
  }
  /** W-15 線索名稱（快速記錄送出前提示用） */
  function v481ClueNames(f) {
    var C = v481Clues(f), n = [];
    Object.keys(C).forEach(function (k) { C[k].forEach(function (c) { var t = { swal: '吞藥困難', dev: '裝置步驟未做到', M08: '未自我監測', M03: '漏服', M03m: '', cg: '照顧者指導', cg2: '', M09: '食物或酒精併用', M05: '多處取藥', otc: '院外藥或保健品', poly: '用藥 ≥5 項', tr: '住院或出院前' }[c.k]; if (t && n.indexOf(t) < 0) n.push(t); }); });
    return n;
  }
  /** W-07 送出時提醒一次未決定處理方式；W-15 快速記錄有線索時提示可改用完整照護（皆不強制） */
  function v481SubmitCheck(f, e) {
    if (!f._v481 || !v48Complete(f)) return;
    var quick = f.classList.contains('v46q');
    if (quick && !f._clueWarned) {
      var nm = v481ClueNames(f); if (!nm.length) return;
      e.preventDefault(); e.stopImmediatePropagation(); f._clueWarned = 1;
      ask('有 ' + nm.length + ' 個全人線索（' + nm.join('、') + '），可改用完整照護做全人快篩。', '改用完整照護', '直接送出', true).then(function (y) {
        if (y) { var r = $('input[name=v46mode][value=FULL]', f); if (r) { r.checked = true; syncChip(r); } v46Mode(f, 'FULL'); v46Set(f, 3); var s3 = $('#scrCard', f); if (s3) s3.scrollIntoView({ block: 'start' }); return; }
        f.requestSubmit ? f.requestSubmit() : f.dispatchEvent(new Event('submit', { cancelable: true }));
      });
      return;
    }
    if (quick || f._scrWarned) return;
    var miss = v481Missing(f); if (!miss.length) return;
    e.preventDefault(); e.stopImmediatePropagation(); f._scrWarned = 1;
    ask('全人快篩有 ' + miss.length + ' 項發現尚未決定處理方式：' + miss.map(v481Txt).join('、') + '。要先回去決定嗎？', '回去決定', '直接送出', true).then(function (back) {
      if (back) { v46Set(f, 3); var p = $('.v481need', f); if (p) { p.scrollIntoView({ block: 'center' }); var i = $('input', p); if (i) i.focus(); } return; }
      f.requestSubmit ? f.requestSubmit() : f.dispatchEvent(new Event('submit', { cancelable: true }));
    });
  }
  var __enh481 = v46Enhance;
  v46Enhance = function (f) { __enh481(f); if (v481()) { v481Enhance(f); v481Paint(f); } };
  var __upd481 = updateProgress;
  updateProgress = function (f) { __upd481(f); if (f && f._v481) v481Paint(f); };
  var __col481 = collect;
  collect = function (f) {
    var r = __col481(f);
    if (f && f._v481) {
      r.v481 = true;
      var plan = {}; v481Issues(f).forEach(function (c) { var a = c === 'P24' ? 'REF' : radio(f, 'scrpa_' + c); if (a) plan[c] = { a: a, why: radio(f, 'scrpw_' + c) }; });
      r.scrPlan = plan;
      r.scrClue = Object.keys(f._scrClue || {}).filter(function (c) { return (r.issues || []).indexOf(c) >= 0; });
      r.scrPrev = {}; Object.keys(f._scrPrev || {}).forEach(function (c) { if (f._scrPrev[c]) r.scrPrev[c] = f._scrPrev[c]; });
      r.giver = radio(f, 'giver');
    }
    return r;
  };
  /* ---------- v5.0 連貫性照護（C-01～C-14；Sean 2026-12-08 Q-01～Q-08） ---------- */
  function v50() { return !!(S.boot && S.boot.v50 && S.boot.v50.on); }
  var V50_PHI = /[A-Za-z][12]\d{8}|09\d{2}-?\d{3}-?\d{3}|\d{7,}/;
  var V50_NEXT = { TB: '再請病人教回此項', DEV: '再評估裝置操作', BEH: '確認此行為是否改善', DRP: '確認問題是否解決', SCR: '確認是否改善', FU: '確認追蹤問題是否改善', MAN: '依說明處理' };
  function v50Opt(arr, sel, blank) { return (blank ? '<option value="">' + esc(blank) + '</option>' : '') + arr.map(function (x) { return '<option value="' + esc(x[0]) + '"' + (x[0] === sel ? ' selected' : '') + '>' + esc(x[1]) + '</option>'; }).join(''); }
  function v50SrcText(s) { var m = (S.boot.v50.src || []).filter(function (x) { return x[0] === s; })[0]; return m ? m[1] : s; }
  function v50Help() {
    modal('<h2>交班三件事・接手三件事</h2><h3>結案三件事</h3><ol><li>看「交班確認」系統列出的殘存問題，當場已處理好的勾「已當場解決」；可改「下次要做」。</li>' +
      '<li>系統沒列到的，手寫一條（先選類別，60 字內）；需要的話留一句話給下一位（選填）。</li><li>按「已確認以上交班內容」或「本次無殘存問題」，再送出。</li></ol>' +
      '<h3>接手三件事</h3><ol><li>輸入病歷號，先看最上方「接手摘要」：上次誰、留言、殘存問題、下次要做。</li>' +
      '<li>照殘存問題做：教回未過的項目會排最前；裝置未過按「加入此藥評估裝置」；行為問題問是否仍持續。</li>' +
      '<li>送出前每條選處置（已解決／仍存在／拒絕／已轉介／非問題／本次未處理＋理由），可一鍵「未選者全部續留」。標「久未解決」者請考慮轉臨床藥師或醫師。</li></ol>' +
      '<p class="note">電話追蹤結案時，同一病人的殘存問題也要逐條處置。</p><div class="actions-bar"><button type="button" class="btn" data-close>知道了</button></div>');
  }
  function v50DispRow(x, M, pre) {
    pre = pre || 'v50';
    return '<div class="orow v50d" data-id="' + esc(x.id) + '" data-src="' + esc(x.src) + '" data-code="' + esc(x.code) + '"><span class="otext"><span class="tag">' + esc(x.srcText) + '</span> ' + esc(x.text) +
      (x.long ? ' <span class="tag bad">久未解決，建議轉臨床藥師或醫師</span>' : '') + (x.backfill ? ' <span class="tag">回填</span>' : '') +
      (x.src === 'BEH' ? '<div class="note">仍持續→選「仍存在」；已改善→選「已解決」</div>' : '') + (x.src === 'TB' ? '<div class="note v50tbok hidden">本次教回此項已答對，可選「已解決」</div>' : '') + '</span>' +
      '<span><select name="' + pre + 'd_' + esc(x.id) + '" aria-label="處置">' + v50Opt(M.st, '', '選擇處置') + '</select> ' +
      '<select name="' + pre + 'w_' + esc(x.id) + '" class="hidden" aria-label="未處理理由">' + v50Opt(M.skip, '', '未處理理由') + '</select>' +
      '<input type="text" class="hidden v50nx" data-v50dn="' + esc(x.id) + '" maxlength="60" value="' + esc(x.next || '') + '" aria-label="下次要做"></span></div>';
  }
  function v50DispSync(root, pre) {
    pre = pre || 'v50';
    $$('select[name^="' + pre + 'd_"]', root).forEach(function (s) {
      var id = s.name.slice(pre.length + 2), w = $('select[name="' + pre + 'w_' + id + '"]', root), n = $('[data-v50dn="' + id + '"]', root);
      if (w) w.classList.toggle('hidden', s.value !== 'SKIP'); if (n) n.classList.toggle('hidden', !(s.value === 'KEEP' || s.value === 'SKIP'));
    });
  }
  function v50DispRead(root, pre) {
    pre = pre || 'v50'; var disp = {}, miss = 0;
    $$('select[name^="' + pre + 'd_"]', root).forEach(function (s) {
      var id = s.name.slice(pre.length + 2), w = $('select[name="' + pre + 'w_' + id + '"]', root), n = $('[data-v50dn="' + id + '"]', root);
      if (!s.value || (s.value === 'SKIP' && !(w && w.value))) { miss++; if (!s.value) return; }
      disp[id] = { st: s.value, why: s.value === 'SKIP' && w ? w.value : '', next: n && (s.value === 'KEEP' || s.value === 'SKIP') ? n.value.trim() : '' };
    });
    return { disp: disp, miss: miss };
  }
  /** 由本次表單推導殘存問題候選（送出後以伺服器推導為準） */
  function v50Cands(f, r) {
    var out = [], scr = {}, V38 = S.boot.v38 && S.boot.v38.screen || {};
    Object.keys(V38).forEach(function (k) { (V38[k][1] || []).forEach(function (c) { scr[c] = 1; }); });
    Object.keys(r.tbItems || {}).forEach(function (c) { var v = r.tbItems[c]; if (v === 'N' || v === 'P') out.push({ key: 'TB|' + c, src: 'TB', text: codeText('教回要點', c) + '（' + (v === 'N' ? '未答對' : '提示後答對') + '）' }); });
    (r.behaviors || []).forEach(function (c) { out.push({ key: 'BEH|' + c, src: 'BEH', text: codeText('不當用藥行為', c) }); });
    (r.issues || []).forEach(function (c) {
      if (c === 'P24') return;
      if (scr[c]) { var a = (r.scrPlan || {})[c]; if (a && a.a === 'DONE') return; out.push({ key: 'SCR|' + c, src: 'SCR', text: codeText('發現問題', c) }); }
      else out.push({ key: 'DRP|' + c, src: 'DRP', text: codeText('發現問題', c) });
    });
    (r.devices || []).forEach(function (d) { if (d.verdict === 'FAIL' || d.verdict === 'PARTIAL') out.push({ key: 'DEV|' + d.drug, src: 'DEV', text: (drug(d.drug) || { brand: d.drug }).brand + ' 裝置操作' + (d.verdict === 'FAIL' ? '未通過' : '部分通過') }); });
    var seen = {}; return out.filter(function (x) { if (seen[x.key]) return false; seen[x.key] = 1; return true; });
  }
  function v50Enhance(f) {
    f._v50 = { now: {}, nx: {}, sig: null, vis: undefined, man: 0 };
    var sec1 = $('[data-sec="1"]', f);
    if (sec1) sec1.insertAdjacentHTML('beforeend', '<div id="v50Card"></div>');
    var c = document.createElement('div'); c.className = 'card v50close'; c.id = 'v50Close'; c.setAttribute('data-v46s', '7');
    c.innerHTML = '<h2>交班確認 <button type="button" class="btn small ghost" data-v50help>交班三件事</button></h2><div data-field="v50disp" id="v50Disp"></div>' +
      '<div class="v50sec"><label class="f">本次留給下一位的殘存問題 <span class="note">（系統依本次填寫自動列出；當場已處理者請勾「已當場解決」；「下次要做」可修改）</span></label><div id="v50Cand"></div>' +
      '<div id="v50Man"></div><button type="button" class="btn small ghost" id="v50AddMan">＋手寫一條（先選類別，60 字內）</button></div>' +
      '<div class="v50sec"><label class="f" for="v50sum">給下一位的一句話 <span class="note">（選填，100 字內；勿寫身分證字號、電話、病歷號）</span></label><input type="text" id="v50sum" name="v50sum" maxlength="100"></div>' +
      '<div class="v50sec" data-field="v50ok"><div class="chips" id="v50OkBox"></div></div>';
    f.insertBefore(c, $('.sticky-submit', f));
    $('#v50AddMan', f).addEventListener('click', function () { if ($$('#v50Man .v50m', f).length >= 3) return toast('手寫最多 3 條', 'err'); v50AddMan(f); });
    f.addEventListener('click', function (e) {
      if (e.target.closest('[data-v50help]')) { v50Help(); return; }
      var b = e.target.closest('[data-v50all]');
      if (b) { $$('#v50Disp select[name^="v50d_"]', f).forEach(function (s) { if (!s.value) s.value = 'KEEP'; }); updateProgress(f); return; }
      var d = e.target.closest('[data-v50dev]');
      if (d) { var code = d.getAttribute('data-v50dev'); if (f._drugs.indexOf(code) < 0) addDrug(f, code); d.disabled = true; d.textContent = '已加入，請於裝置評估操作'; updateProgress(f); var dc = $('#devCard', f); if (dc) dc.scrollIntoView({ block: 'center' }); }
    });
    v50Paint(f);
  }
  function v50AddMan(f) {
    var i = f._v50.man++, M = S.boot.v50;
    $('#v50Man', f).insertAdjacentHTML('beforeend', '<div class="orow v50m"><select name="v50mc_' + i + '">' + v50Opt(M.mancat, '', '類別') + '</select>' +
      '<input type="text" name="v50mt_' + i + '" maxlength="60" placeholder="說明（60 字內）"><button type="button" class="btn small ghost" data-v50rm="' + i + '">移除</button></div>');
    var rm = $('[data-v50rm="' + i + '"]', f);
    rm.addEventListener('click', function () { rm.closest('.v50m').remove(); updateProgress(f); });
    updateProgress(f);
  }
  function v50Paint(f) {
    if (!f._v50) return;
    var V = f._visit && f._visit.v50, M = S.boot.v50;
    if (f._v50.vis !== V) {
      f._v50.vis = V;
      var card = $('#v50Card', f), dispBox = $('#v50Disp', f);
      if (!V || (!V.last && !(V.problems || []).length)) { card.innerHTML = ''; dispBox.innerHTML = ''; }
      else {
        var P = V.problems || [];
        card.innerHTML = '<div class="v50card"><div class="v50h">接手摘要' + (V.last ? '　上次 ' + esc(V.last.date) + '｜' + esc(V.last.packName) + (V.last.by ? '｜記錄者 ' + esc(V.last.by) : '') : '') +
          ' <button type="button" class="btn small ghost" data-v50help>接手三件事</button></div>' +
          (V.summary ? '<div class="v50say">上次留言（' + esc(V.summary.date) + (V.summary.by ? '，' + esc(V.summary.by) : '') + '）：' + esc(V.summary.text) + '</div>' : '') +
          (P.length ? '<div class="v50cnt">殘存問題 ' + P.length + ' 條（送出前須逐條處置，見「交班確認」）</div><ol class="v50list">' + P.map(function (x) {
            return '<li><span class="tag">' + esc(x.srcText) + '</span> ' + esc(x.text) + (x.long ? ' <span class="tag bad">久未解決</span>' : '') + (x.backfill ? ' <span class="tag">回填</span>' : '') +
              '<div class="note">' + esc(x.packName) + '｜發現 ' + esc(x.since) + (x.keep ? '｜續留 ' + x.keep + ' 次' : '') + (x.next ? '｜下次要做：' + esc(x.next) : '') + '</div>' +
              (x.src === 'DEV' && x.drug && drug(x.drug) ? '<button type="button" class="btn small ghost" data-v50dev="' + esc(x.drug) + '">加入此藥評估裝置</button>' : '') + '</li>';
          }).join('') + '</ol>' : '<div class="note">無殘存問題</div>') +
          (V.last && V.last.plan && V.last.plan.length ? '<div class="note">上次病人回家要做：' + esc(V.last.plan.join('、')) + '</div>' : '') +
          (V.refs && V.refs.length ? '<div class="note">待受理轉介：' + esc(V.refs.join('、')) + '</div>' : '') + '</div>';
        dispBox.innerHTML = P.length ? '<label class="f">此病人既有殘存問題（' + P.length + '）<span class="req">*</span> <span class="note">每條必選處置</span> ' +
          '<button type="button" class="btn small ghost" data-v50all="1">未選者全部續留</button></label>' + P.map(function (x) { return v50DispRow(x, M); }).join('') : '';
      }
    }
    v50DispSync($('#v50Disp', f));
    $$('#v50Disp .v50d[data-src="TB"]', f).forEach(function (row) { var h = $('.v50tbok', row); if (h) h.classList.toggle('hidden', radio(f, 'tb_' + row.getAttribute('data-code')) !== 'Y'); });
    var cands = f._v50.cands || [], nMan = $$('#v50Man .v50m', f).length;
    var sig = cands.map(function (x) { return x.key; }).join(',') + '#' + nMan;
    if (sig !== f._v50.sig) {
      f._v50.sig = sig;
      $('#v50Cand', f).innerHTML = cands.length ? cands.map(function (x) {
        return '<div class="orow"><span class="otext"><span class="tag">' + esc(v50SrcText(x.src)) + '</span> ' + esc(x.text) +
          '<div><label class="note">下次要做 <input type="text" class="v50nx" data-v50nx="' + esc(x.key) + '" maxlength="60" value="' + esc(f._v50.nx[x.key] || V50_NEXT[x.src] || '') + '"></label></div></span>' +
          chip('v50now', x.key, '已當場解決', !!f._v50.now[x.key]) + '</div>';
      }).join('') : '<div class="note">本次填寫未產生殘存問題（教回皆答對、無行為問題、快篩已處理、裝置通過）。</div>';
      var none = !cands.length && !nMan;
      $('#v50OkBox', f).innerHTML = chip('v50ok', 'Y', none ? '本次無殘存問題（交班確認）' : '已確認以上交班內容', false);
    }
  }
  function v50Collect(f, r) {
    if (!v50() || !f || !f._v50) return r;
    var cands = v50Cands(f, r); f._v50.cands = cands;
    var now = {}; $$('input[name=v50now]:checked', f).forEach(function (x) { now[x.value] = 1; }); f._v50.now = now;
    var nx = {}; $$('[data-v50nx]', f).forEach(function (x) { nx[x.getAttribute('data-v50nx')] = x.value.trim(); }); Object.keys(nx).forEach(function (k) { f._v50.nx[k] = nx[k]; });
    var nextFor = {}; cands.forEach(function (x) { var t = f._v50.nx[x.key]; if (t && t !== V50_NEXT[x.src]) nextFor[x.key] = t; });
    var dr = v50DispRead($('#v50Disp', f) || f);
    var man = $$('#v50Man .v50m', f).map(function (d) { return { cat: $('select', d).value, text: $('input', d).value.trim() }; });
    var V = f._visit && f._visit.v50;
    r.handoff = { v: 1, visitAt: V ? V.at : '', confirmed: !!$('input[name=v50ok]:checked', f), summary: $('#v50sum', f) ? $('#v50sum', f).value.trim() : '',
      resolvedNow: cands.map(function (x) { return x.key; }).filter(function (k) { return now[k]; }), manual: man, disp: dr.disp, nextFor: nextFor,
      _miss: dr.miss, _loaded: !!V };
    return r;
  }
  function v50Check(r, e) {
    var h = r.handoff; if (!v50() || !h) return e;
    var add = function (field, text) { e.push({ field: field, text: text }); };
    if (MRN_RE.test(r.mrn) && !h._loaded) add('v50disp', '殘存問題尚未載入（請確認病歷號後稍候）');
    if (h._miss) add('v50disp', '殘存問題處置（' + h._miss + ' 條未選或未選理由）');
    if (h.manual.some(function (m) { return !m.cat || !m.text; })) add('v50ok', '手寫殘存問題（類別與說明皆需填）');
    var texts = [h.summary].concat(h.manual.map(function (m) { return m.text; })).concat(Object.keys(h.nextFor).map(function (k) { return h.nextFor[k]; }))
      .concat(Object.keys(h.disp).map(function (k) { return h.disp[k].next || ''; }));
    if (texts.some(function (t) { return V50_PHI.test(t); })) add('v50ok', '交班文字請勿含身分證字號、電話或病歷號');
    if (!h.confirmed) add('v50ok', '交班確認');
    return e;
  }
  /* C-10 電話追蹤結案：逐條處置 */
  function v50FuEnhance(view, t) {
    if (!v50()) return;
    var M = S.boot.v50, byId = {}; (t.followups || []).forEach(function (f) { byId[f.id] = f; });
    $$('form[data-fu]', view).forEach(function (form) {
      var fu = byId[form.getAttribute('data-fu')]; if (!fu || !fu.v50 || !fu.v50.probs.length) return;
      var pre = 'v50f' + form.getAttribute('data-fu').replace(/[^A-Za-z0-9]/g, '') + '_';
      form._v50 = { at: fu.v50.at, pre: pre };
      var box = document.createElement('div'); box.className = 'v50fu';
      box.innerHTML = '<label class="f">此病人殘存問題（' + fu.v50.probs.length + '）<span class="req">*</span> <span class="note">結案前每條選處置</span> ' +
        '<button type="button" class="btn small ghost" data-v50fall>未選者全部續留</button></label>' + fu.v50.probs.map(function (x) { return v50DispRow(x, M, pre); }).join('');
      var btn = form.querySelector('button:not([type=button])'); var host = btn ? btn.closest('.actions-bar') || btn : null;
      if (host && host.parentNode) host.parentNode.insertBefore(box, host); else form.appendChild(box);
      box.addEventListener('change', function () { v50DispSync(box, pre); });
      $('[data-v50fall]', box).addEventListener('click', function () { $$('select[name^="' + pre + 'd_"]', box).forEach(function (s) { if (!s.value) s.value = 'KEEP'; }); v50DispSync(box, pre); });
    });
  }
  function v50FuCollect(form) {
    if (!form._v50) return null;
    var r = v50DispRead(form, form._v50.pre);
    return { at: form._v50.at, disp: r.disp, miss: r.miss };
  }
  /* C-11 病人頁：殘存問題完整清單與歷程 */
  var __cb50 = careBoxHtml;
  careBoxHtml = function (h) {
    var base = __cb50(h);
    if (!v50() || !h || !h.v50) return base;
    var ST = {}; (S.boot.v50.st || []).forEach(function (x) { ST[x[0]] = x[1]; }); ST.OPEN = '未解決';
    var rows = h.v50.map(function (x) {
      return '<tr><td>' + esc(x.since) + '</td><td>' + esc(x.srcText) + '</td><td>' + esc(x.text) + (x.long ? ' <span class="tag bad">久未解決</span>' : '') + (x.backfill ? ' <span class="tag">回填</span>' : '') + '</td>' +
        '<td><span class="tag' + (x.status === 'OPEN' ? ' bad' : ' ok') + '">' + esc(ST[x.status] || x.status) + '</span></td><td>' + (x.keep || 0) + '</td><td>' + esc(x.upd) + '</td><td class="note">' + esc(x.next) + '</td></tr>';
    }).join('');
    return base + '<div class="card"><h2>殘存問題與歷程（' + h.v50.filter(function (x) { return x.status === 'OPEN'; }).length + ' 條未解決）</h2>' +
      (rows ? '<div class="v50tw"><table class="t39"><thead><tr><th>發現</th><th>來源</th><th>問題</th><th>狀態</th><th>續留</th><th>最後更新</th><th>下次要做</th></tr></thead><tbody>' + rows + '</tbody></table></div>' : '<div class="empty">沒有殘存問題</div>') + '</div>';
  };
  /* C-09／C-13 儀表板：連貫性指標與久未解決清單 */
  var __vd50 = viewDashboard;
  viewDashboard = function (view) {
    __vd50(view);
    if (!v50() || (S.boot.user && S.boot.user.learner === 'UGY')) return;
    view.insertAdjacentHTML('beforeend', '<div class="card" id="v50dash"><h2>連貫性照護</h2><div class="empty">載入中…</div></div>');
    api('v50dash', {}).then(function (d) {
      var box = $('#v50dash'); if (!box || !d.on) return;
      var pct = function (n, m) { return m ? Math.round(n / m * 1000) / 10 + '%' : '—'; };
      box.innerHTML = '<h2>連貫性照護 <span class="note">（' + esc(d.asOf) + '，排除測試病歷號）</span></h2><div class="v50tw"><table class="t39"><thead><tr><th>指標</th><th>值</th><th>分子／分母</th><th>定義</th></tr></thead><tbody>' +
        d.m.map(function (x) {
          var v = x.den !== undefined ? pct(x.num, x.den) : (x.val === null || x.val === undefined ? '—' : x.val + (x.n !== undefined ? ' 天' : ''));
          return '<tr><td>' + esc(x.k) + '</td><td><b>' + esc(String(v)) + '</b></td><td>' + (x.den !== undefined ? x.num + '／' + x.den : (x.n !== undefined ? 'n=' + x.n : '')) + '</td><td class="note">' + esc(x.note) + '</td></tr>';
        }).join('') + '</tbody></table></div>' +
        (d.long ? '<h3>久未解決（' + d.long.length + '）<span class="note">續留 ≥' + S.boot.v50.longKeep + ' 次或 OPEN ≥' + S.boot.v50.longDays + ' 天；只顯示末四碼</span></h3>' +
          (d.long.length ? '<div class="v50tw"><table class="t39"><thead><tr><th>末四碼</th><th>面向</th><th>來源</th><th>問題</th><th>天數</th><th>續留</th></tr></thead><tbody>' + d.long.map(function (x) {
            return '<tr><td>' + esc(x.last4) + '</td><td>' + esc(x.packName) + '</td><td>' + esc(x.srcText) + '</td><td>' + esc(x.text) + '</td><td>' + x.days + '</td><td>' + x.keep + '</td></tr>'; }).join('') + '</tbody></table></div>' : '<div class="empty">目前沒有</div>') : '');
    }).catch(function (e) { var box = $('#v50dash'); if (box) box.innerHTML = '<h2>連貫性照護</h2><div class="msg err">' + esc(e.message) + '</div>'; });
  };
  var __col50 = collect;
  collect = function (f) { return v50Collect(f, __col50(f)); };
  var __lc50 = localCheck;
  localCheck = function (r) { return v50Check(r, __lc50(r)); };
  var __upd50 = updateProgress;
  updateProgress = function (f) { __upd50(f); if (f && f._v50) { v50Paint(f); } };
  var __vr50 = viewRecord;
  viewRecord = function (view) {
    __vr50(view);
    var f = $('#recForm', view);
    if (f && v50() && !f._v50) { v50Enhance(f); updateProgress(f); }
  };
  /* ---------- v4.9.3：藥師門診、科別可搜尋下拉清單（門診／藥師門診必選清單內科別；急診不強制） ---------- */
  function v501Dd(src) { var V = S.boot && S.boot.v501; return !!(V && V.on && V.listSrc.indexOf(src) >= 0); }
  function v501Norm(s) { return String(s || '').replace(/[！-～]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); }).replace(/[\s　]+/g, ''); }
  function v501Has(v) { var n = v501Norm(v); return !!n && (S.boot.v501.depts || []).some(function (g) { return g[1].some(function (d) { return v501Norm(d) === n; }); }); }
  function v501Attach(f) {
    var inp = f.ward; if (!inp || inp._v501) return; inp._v501 = true;
    var box = document.createElement('div'); box.className = 'v501dd hidden'; box.setAttribute('role', 'listbox'); box.id = 'v501dd';
    inp.parentNode.insertBefore(box, inp.nextSibling);
    inp.setAttribute('role', 'combobox'); inp.setAttribute('aria-controls', 'v501dd'); inp.setAttribute('aria-expanded', 'false'); inp.setAttribute('aria-autocomplete', 'list');
    var act = -1;
    var opts = function () { return $$('.v501o', box); };
    var paint = function () {
      if (!v501Dd(f.source.value)) { box.classList.add('hidden'); inp.setAttribute('aria-expanded', 'false'); return; }
      var q = v501Norm(inp.value), exact = v501Has(inp.value);
      var html = (S.boot.v501.depts || []).map(function (g) {
        var gm = !q || exact || v501Norm(g[0]).indexOf(q) >= 0;
        var L = g[1].filter(function (d) { return gm || v501Norm(d).indexOf(q) >= 0; });
        return L.length ? '<div class="v501g">' + esc(g[0]) + '</div>' + L.map(function (d) { return '<div class="v501o" role="option" data-v="' + esc(d) + '">' + esc(d) + '</div>'; }).join('') : '';
      }).join('');
      box.innerHTML = html || '<div class="v501g">查無科別，請改關鍵字（例：心臟、皮膚、兒童）</div>';
      act = -1; box.classList.remove('hidden'); inp.setAttribute('aria-expanded', 'true');
    };
    var pick = function (d) { inp.value = d; box.classList.add('hidden'); inp.setAttribute('aria-expanded', 'false'); inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true })); };
    inp.addEventListener('focus', paint);
    inp.addEventListener('input', function (e) { if (e.isTrusted !== false) paint(); });
    inp.addEventListener('keydown', function (e) {
      if (box.classList.contains('hidden')) { if (e.key === 'ArrowDown') paint(); return; }
      var O = opts(); if (!O.length) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); act = (act + (e.key === 'ArrowDown' ? 1 : -1) + O.length) % O.length; O.forEach(function (o, i) { o.classList.toggle('on', i === act); }); O[act].scrollIntoView({ block: 'nearest' }); }
      else if (e.key === 'Enter') { e.preventDefault(); pick((O[act >= 0 ? act : 0]).getAttribute('data-v')); }
      else if (e.key === 'Escape') { box.classList.add('hidden'); inp.setAttribute('aria-expanded', 'false'); }
    });
    box.addEventListener('mousedown', function (e) { var o = e.target.closest('.v501o'); if (o) { e.preventDefault(); pick(o.getAttribute('data-v')); } });
    inp.addEventListener('blur', function () { setTimeout(function () { box.classList.add('hidden'); inp.setAttribute('aria-expanded', 'false'); }, 150); });
  }
  var __vr501 = viewRecord;
  viewRecord = function (view) { __vr501(view); var f = $('#recForm', view); if (f && S.boot.v501 && S.boot.v501.on) v501Attach(f); };
  /* ---------- v5.1：病人優先、用藥安全五項、用藥整合核對、逐藥六要素、病人用藥清單、追問防呆（施工建議書 v2 階段 1，Sean 2026-12-08 簽核） ---------- */
  function v51() { return !!(S.boot && S.boot.v51 && S.boot.v51.on); }
  var V51_PHI = /[A-Za-z][12]\d{8}|09\d{2}-?\d{3}-?\d{3}|\d{7,}/;
  function v51Chips(name, arr, type, sel) { return arr.map(function (x) { return chip(name, x[0], x[1], (sel || []).indexOf(x[0]) >= 0, type); }).join(''); }
  function v51Age(f) { return parseInt(f.age && f.age.value, 10); }
  function v51Must(f, c) { var x = f._v51d[c] || {}, d = drug(c); return x.st === 'NEW' || x.st === 'ADJ' || !!(d && d.ha); }
  function v51Enhance(f) {
    var B = S.boot.v51; f._v51d = {}; f._v51alg = 0;
    var a = document.createElement('div'); a.className = 'card v51'; a.id = 'v51Pri'; a.setAttribute('data-v46s', '2');
    a.innerHTML = '<h2>病人最在意的事</h2>' +
      '<div data-field="v51pri"><label class="f">今天最想弄清楚或最擔心的是？ <span class="req">*</span></label><div class="chips">' + v51Chips('v51pri', B.pri, 'radio') + '</div>' +
      '<input type="text" name="v51pritext" maxlength="20" placeholder="病人的話（選填，20 字內）"><div class="hint">先處理病人最在意的事；說明區題目依此優先。交班卡首行會顯示。</div></div>' +
      '<div data-field="v51con"><label class="f">用藥顧慮或障礙 <span class="req">*</span> <span class="note">（可複選；有則列入殘存問題）</span></label><div class="chips">' + v51Chips('v51con', B.con) + '</div></div>' +
      '<div data-field="v51lang"><label class="f">溝通需求 <span class="note">（選填）</span></label><div class="chips">' + v51Chips('v51lang', B.lang) + '</div></div>';
    var b = document.createElement('div'); b.className = 'card v51'; b.id = 'v51Safe'; b.setAttribute('data-v46s', '1');
    b.innerHTML = '<h2>用藥安全與整合核對</h2><div id="v51Last" class="note"></div>' +
      '<div data-field="v51alg"><label class="f">過敏與不耐受 <span class="req">*</span></label><div class="chips">' +
        chip('v51alg', 'NONE', '無已知過敏或不耐受', false, 'radio') + chip('v51alg', 'HAS', '有', false, 'radio') + chip('v51alg', 'UNK', '未能確認', false, 'radio') + '</div>' +
        '<div id="v51AlgList" class="hidden"></div><button type="button" class="btn small ghost hidden" id="v51AlgAdd">＋再一筆</button></div>' +
      '<div class="orow" data-field="v51renal"><span class="otext">腎功能：已依腎功能核對劑量 <span class="req">*</span><div class="note">公式依品項仿單（CrCl 或 eGFR）</div></span><span class="seg3">' +
        chip('v51renal', 'OK', '已核對', false, 'radio') + chip('v51renal', 'NA', '不需要（腎功能正常或無需調整）', false, 'radio') + chip('v51renal', 'NO', '未能核對', false, 'radio') + '</span></div>' +
      '<div class="orow" data-field="v51hep"><span class="otext">肝功能：已依肝功能核對劑量 <span class="note">（選填；觸發條件待定義）</span></span><span class="seg3">' +
        chip('v51hep', 'OK', '已核對', false, 'radio') + chip('v51hep', 'NA', '不需要', false, 'radio') + chip('v51hep', 'NO', '未能核對', false, 'radio') + '</span></div>' +
      '<div class="orow hidden" data-field="v51preg" id="v51PregBox"><span class="otext">懷孕／哺乳（12–55 歲） <span class="req">*</span><div class="note">致畸藥依品項仿單說明避孕方式與停藥後避孕期</div></span><span class="seg3">' +
        chip('v51preg', 'NO', '否', false, 'radio') + chip('v51preg', 'PREG', '懷孕中', false, 'radio') + chip('v51preg', 'LACT', '哺乳中', false, 'radio') + chip('v51preg', 'PLAN', '計畫懷孕', false, 'radio') + chip('v51preg', 'NA', '不適用（男性等）', false, 'radio') + '</span></div>' +
      '<div class="orow hidden" data-field="v51route" id="v51RouteBox"><span class="otext">吞嚥與給藥途徑 <span class="req">*</span></span><span class="seg3">' +
        chip('v51route', 'OK', '可整顆吞', false, 'radio') + chip('v51route', 'SWAL', '吞嚥困難', false, 'radio') + chip('v51route', 'TUBE', '管灌', false, 'radio') + chip('v51route', 'NA', '不適用（非口服）', false, 'radio') + '</span></div>' +
      '<div id="v51VacBox" data-field="v51vac" class="hidden"></div>' +
      '<div data-field="v51chk" id="v51ChkBox"><label class="f">重複用藥／交互作用查核 <span class="req">*</span> <span class="note">（本平台不做交互作用檢查；記錄醫令系統或健保雲端藥歷查核結果）</span></label><div class="chips">' +
        chip('v51chk', 'NONE', '已查，無', false, 'radio') + chip('v51chk', 'FOUND', '已查，有', false, 'radio') + chip('v51chk', 'NOT', '未查', false, 'radio') + '</div>' +
        '<div id="v51ChkSrc" class="hidden sub-q"><span class="note">查核來源：</span>' + chip('v51chksrc', 'HIS', 'HIS 醫令系統') + chip('v51chksrc', 'NHI', '健保雲端藥歷（跨院）') + '</div>' +
        '<div id="v51ChkNote" class="hidden sub-q"><input type="text" name="v51chknote" maxlength="40" placeholder="查有之說明（40 字內，列入殘存問題）"></div>' +
        '<div id="v51ChkWhy" class="hidden sub-q"><select name="v51chkwhy"><option value="">未查理由</option>' + B.chkWhy.map(function (x) { return '<option value="' + esc(x[0]) + '">' + esc(x[1]) + '</option>'; }).join('') + '</select></div></div>' +
      '<div data-field="v51comm" id="v51CommBox" class="hidden"><label class="f">多重用藥加強溝通 <span class="req">*</span> <span class="note">（長期用藥 ≥5 項，至少一項）</span></label><div class="chips">' + v51Chips('v51comm', B.comm) + '</div></div>' +
      '<div class="v51sec"><button type="button" class="btn small ghost" id="v51Print">列印給病人的用藥清單</button> <span class="note" id="v51PrintNote">依本次已加入藥品；不含病歷號</span></div>';
    var open2 = $('[data-v46s="2"]', f), drugCard = f.dq.closest('.card');
    f.insertBefore(a, open2 || drugCard.nextSibling);
    drugCard.parentNode.insertBefore(b, drugCard.nextSibling);
    $('#drugList', f).setAttribute('data-field', 'v51drug');
    f.addEventListener('change', function (e) {
      var n = e.target.name || '';
      if (!/^v51/.test(n)) return;
      if (n === 'v51con' && e.target.checked) { // 「無」互斥
        $$('input[name=v51con]', f).forEach(function (x) { if (x !== e.target && (e.target.value === 'NONE' || x.value === 'NONE') && x.checked) { x.checked = false; syncChip(x); } });
      }
      if (n === 'v51alg') v51AlgSync(f);
      if (/^v51(st|six|say)_/.test(n)) v51DrugRead(f);
      updateProgress(f);
    });
    f.addEventListener('click', function (e) {
      var t = e.target;
      if (t.id === 'v51AlgAdd') { v51AlgRow(f); return; }
      if (t.hasAttribute && t.hasAttribute('data-v51algrm')) { t.closest('.v51ar').remove(); updateProgress(f); return; }
      if (t.id === 'v51Print') { v51Print(f); return; }
      var one = t.closest && t.closest('[data-v51one]');
      if (one) { var c = one.getAttribute('data-v51one'); $$('input[name="v51six_' + c + '"]', f).forEach(function (x) { if (!x.checked) { x.checked = true; syncChip(x); } }); v51DrugRead(f); f._v51d[c].one = true; updateProgress(f); return; }
      var same = t.closest && t.closest('[data-v51same]');
      if (same) { var c2 = same.getAttribute('data-v51same'); var x2 = $('input[name="v51st_' + c2 + '"][value=CONT]', f); if (x2) { x2.checked = true; syncChip(x2); } v51DrugRead(f); f._v51d[c2].same = true; updateProgress(f); }
    });
  }
  function v51AlgRow(f) {
    var i = f._v51alg++, B = S.boot.v51;
    $('#v51AlgList', f).insertAdjacentHTML('beforeend', '<div class="orow v51ar"><input type="text" name="v51ad_' + i + '" maxlength="30" placeholder="藥品或成分">' +
      '<select name="v51at_' + i + '"><option value="">過敏或不耐受</option><option value="ALG">過敏</option><option value="INT">不耐受</option></select>' +
      '<select name="v51ax_' + i + '"><option value="">反應型態</option>' + B.rx.map(function (x) { return '<option value="' + esc(x[0]) + '">' + esc(x[1]) + '</option>'; }).join('') + '</select>' +
      '<input type="text" name="v51adt_' + i + '" maxlength="10" placeholder="發生年月（選填）"><button type="button" class="btn small ghost" data-v51algrm>移除</button></div>');
  }
  function v51AlgSync(f) {
    var has = radio(f, 'v51alg') === 'HAS';
    $('#v51AlgList', f).classList.toggle('hidden', !has); $('#v51AlgAdd', f).classList.toggle('hidden', !has);
    if (has && !$$('.v51ar', f).length) v51AlgRow(f);
  }
  function v51DrugRead(f) {
    (f._drugs || []).forEach(function (c) {
      var o = f._v51d[c] = f._v51d[c] || {};
      o.st = radio(f, 'v51st_' + c); o.six = vals(f, 'v51six_' + c); o.say = radio(f, 'v51say_' + c);
      if (o.six.length < 6) o.one = false; if (o.st !== 'CONT') o.same = false;
    });
  }
  function v51DrugRows(f) {
    if (!f._v51d) return;
    var B = S.boot.v51, last = S.last || {};
    $$('#drugList .dsel', f).forEach(function (row) {
      var btn = $('[data-rm]', row); if (!btn) return; var c = btn.getAttribute('data-rm'), o = f._v51d[c] = f._v51d[c] || {};
      if (row.nextElementSibling && row.nextElementSibling.classList.contains('v51d')) row.nextElementSibling.remove();
      var must = v51Must(f, c);
      row.insertAdjacentHTML('afterend', '<div class="v51d" data-code="' + esc(c) + '">' +
        '<div class="orow"><span class="otext">本次狀態 <span class="req">*</span></span><span class="seg3">' + B.dst.map(function (x) { return chip('v51st_' + c, x[0], x[1], o.st === x[0], 'radio'); }).join('') + '</span>' +
        (last[c] ? '<button type="button" class="btn small ghost" data-v51same="' + esc(c) + '">與上次相同（續用）</button>' : '') + '</div>' +
        '<div class="orow"><span class="otext">已說明' + (must ? ' <span class="req">*</span> <span class="note">新藥、調整或高警訊：六項皆需說明</span>' : ' <span class="note">（續用選填）</span>') + '</span><span class="chips">' +
          B.six.map(function (x) { return chip('v51six_' + c, x[0], x[1], (o.six || []).indexOf(x[0]) >= 0); }).join('') + '</span>' +
          '<button type="button" class="btn small ghost" data-v51one="' + esc(c) + '">六項皆已說明</button></div>' +
        '<div class="orow"><span class="otext">病人能說出用藥要點' + (must ? ' <span class="req">*</span>' : '') + ' <span class="note">（與「已說明」分開記錄）</span></span><span class="seg3">' +
          chip('v51say_' + c, 'Y', '答對', o.say === 'Y', 'radio') + chip('v51say_' + c, 'P', '提示後答對', o.say === 'P', 'radio') + chip('v51say_' + c, 'N', '未答對', o.say === 'N', 'radio') + chip('v51say_' + c, 'X', '未評估', o.say === 'X', 'radio') + '</span></div></div>');
    });
    var h = $('#respHint', f); if (h && f._drugs.length) h.textContent = '（空白時依勾選之六要素組成，例：已說明：藥名（名稱、用法…））';
  }
  function v51Sync(f) {
    if (!f._v51d) return;
    var B = S.boot.v51, age = v51Age(f), pk = f.pack.value, chronic = B.chronic.indexOf(pk) >= 0;
    $('#v51PregBox', f).classList.toggle('hidden', !(age >= 12 && age <= 55));
    $('#v51RouteBox', f).classList.toggle('hidden', !f._drugs.length);
    var vb = $('#v51VacBox', f), need = B.vac[pk] || [];
    if (vb._pk !== pk) {
      vb._pk = pk;
      vb.innerHTML = need.length ? '<label class="f">疫苗接種狀態 <span class="req">*</span> <span class="note">（建議接種；自費或依縣市補助，公費資格依疾管署現行規定）</span></label>' + need.map(function (k) {
        return '<div class="orow"><span class="otext">' + esc(B.vacName[k]) + '</span><span class="seg3">' + B.vst.map(function (x) { return chip('v51vac_' + k, x[0], x[1], false, 'radio'); }).join('') + '</span></div>'; }).join('') : '';
    }
    vb.classList.toggle('hidden', !need.length);
    var pb = $('#polyBox', f); if (pb) pb.classList.toggle('hidden', !(chronic || age >= 65));
    var pl = radio(f, 'poly'); $('#v51CommBox', f).classList.toggle('hidden', !(pl === '5-9' || pl === 'GE10'));
    var cs = radio(f, 'v51chk');
    $('#v51ChkSrc', f).classList.toggle('hidden', !(cs === 'NONE' || cs === 'FOUND')); $('#v51ChkNote', f).classList.toggle('hidden', cs !== 'FOUND'); $('#v51ChkWhy', f).classList.toggle('hidden', cs !== 'NOT');
    $('#v51ChkBox', f).classList.toggle('hidden', pk === 'OTHER');
  }
  function v51Collect(f, r) {
    if (!v51() || !f || !f._v51d) return r;
    v51DrugRead(f);
    var B = S.boot.v51, items = $$('.v51ar', f).map(function (d) {
      return { drug: $('input[name^=v51ad_]', d).value.trim(), type: $('select[name^=v51at_]', d).value, rx: $('select[name^=v51ax_]', d).value, date: $('input[name^=v51adt_]', d).value.trim() }; });
    var vac = {}; (B.vac[f.pack.value] || []).forEach(function (k) { vac[k] = radio(f, 'v51vac_' + k); });
    var dv = {}; (f._drugs || []).forEach(function (c) { var o = f._v51d[c] || {}; dv[c] = { st: o.st || '', six: o.six || [], say: o.say || '', one: !!o.one, same: !!o.same }; });
    r.v51 = { pri: { cat: radio(f, 'v51pri'), text: (f.v51pritext && f.v51pritext.value || '').trim() }, con: vals(f, 'v51con'), lang: vals(f, 'v51lang'),
      alg: { st: radio(f, 'v51alg'), items: radio(f, 'v51alg') === 'HAS' ? items : [] }, renal: radio(f, 'v51renal'), hep: radio(f, 'v51hep'),
      preg: radio(f, 'v51preg'), route: f._drugs.length ? radio(f, 'v51route') : '', vac: vac,
      chk: { st: radio(f, 'v51chk'), src: vals(f, 'v51chksrc'), why: f.v51chkwhy ? f.v51chkwhy.value : '', note: f.v51chknote ? f.v51chknote.value.trim() : '' },
      comm: vals(f, 'v51comm'), drugs: dv, print: !!f._v51print };
    return r;
  }
  function v51Check(r, e) {
    var v = r.v51; if (!v51() || !v) return e;
    var add = function (field, text) { e.push({ field: field, text: text }); }, B = S.boot.v51, age = parseInt(r.age, 10);
    if (!v.pri.cat) add('v51pri', '病人最在意的事');
    if (V51_PHI.test(v.pri.text)) add('v51pri', '病人最在意的事說明請勿含個資');
    if (!v.con.length) add('v51con', '用藥顧慮（無則選「無」）');
    if (!v.alg.st) add('v51alg', '過敏史');
    if (v.alg.st === 'HAS' && (!v.alg.items.length || v.alg.items.some(function (x) { return !x.drug || !x.type || !x.rx; }))) add('v51alg', '過敏或不耐受：藥品、類別與反應型態');
    if (v.alg.items.some(function (x) { return V51_PHI.test(x.drug + x.date); })) add('v51alg', '過敏欄請勿含個資');
    if (!v.renal) add('v51renal', '腎功能劑量核對');
    if (age >= 12 && age <= 55 && !v.preg) add('v51preg', '懷孕／哺乳（12–55 歲）');
    if (r.drugs.length && !v.route) add('v51route', '吞嚥與給藥途徑');
    Object.keys(v.vac).forEach(function (k) { if (!v.vac[k]) add('v51vac', '疫苗：' + B.vacName[k]); });
    if (r.pack !== 'OTHER') {
      if (!v.chk.st) add('v51chk', '重複用藥／交互作用查核');
      if ((v.chk.st === 'NONE' || v.chk.st === 'FOUND') && !v.chk.src.length) add('v51chk', '查核來源（HIS 或健保雲端藥歷）');
      if (v.chk.st === 'FOUND' && !v.chk.note) add('v51chk', '查有之說明');
      if (v.chk.st === 'NOT' && !v.chk.why) add('v51chk', '未查理由');
      if (V51_PHI.test(v.chk.note)) add('v51chk', '查有說明請勿含個資');
    }
    if (B.chronic.indexOf(r.pack) >= 0 && !r.poly) add('poly', '長期用藥品項數（慢性面向）');
    if ((r.poly === '5-9' || r.poly === 'GE10') && !v.comm.length) add('v51comm', '多重用藥加強溝通（至少一項）');
    var f = $('#recForm');
    r.drugs.forEach(function (c) {
      var x = v.drugs[c] || {}, d = drug(c), nm = d ? d.brand : c, must = x.st === 'NEW' || x.st === 'ADJ' || !!(d && d.ha);
      if (!x.st) add('v51drug', nm + '：本次狀態');
      if (must && x.six.length < 6) add('v51drug', nm + '：六要素需全部說明');
      if (must && !/^[YPN]$/.test(x.say)) add('v51drug', nm + '：病人能說出');
    });
    if (r.drugs.length && !r.response && !r.drugs.some(function (c) { return (v.drugs[c] || {}).six && v.drugs[c].six.length; })) add('response', '醫療人員回應，或至少勾選一項藥品六要素');
    var acts = (r.actions || []).filter(function (c) { return c && c !== 'NOACT' && !/-A(1[1-9]|2\d)$/.test(c); });
    if (acts.length > B.homeMax) add('actions', '病人回家要做每次最多 ' + B.homeMax + ' 項');
    if (r.fuMode === 'VISIT') {
      var tb = r.tbItems || {}, man = r.handoff && r.handoff.manual || [];
      var has = acts.length || (r.behaviors || []).length || (r.issues || []).length || Object.keys(tb).some(function (k) { return tb[k] === 'N' || tb[k] === 'P'; }) ||
        Object.keys(v.drugs).some(function (k) { return v.drugs[k].say === 'N' || v.drugs[k].say === 'P'; }) || v.chk.st === 'FOUND' || v.con.some(function (c) { return c !== 'NONE'; }) || man.length;
      if (!has) add('fu', '回診時追問需有追問內容；否則改選電話追蹤或本次不追蹤');
    }
    return e;
  }
  function v51Print(f) {
    if (!f._drugs.length) { toast('請先加入本次指導的藥品', 'err'); return; }
    var B = S.boot.v51;
    var m = modal('<h2>病人用藥清單</h2><p class="note">由藥師填寫用途與用法；列印內容不含病歷號與姓名。</p><div class="v50tw"><table class="t39"><thead><tr><th>藥品</th><th>用途</th><th>用法與時間</th><th>注意事項</th></tr></thead><tbody>' +
      f._drugs.map(function (c) { var d = drug(c) || { brand: c, ing: '' };
        return '<tr data-c="' + esc(c) + '"><td><b>' + esc(d.brand) + '</b><div class="note">' + esc(d.ing || '') + '</div></td><td><input type="text" maxlength="30"></td><td><input type="text" maxlength="40"></td><td><input type="text" maxlength="40"></td></tr>'; }).join('') +
      '</tbody></table></div><div class="actions-bar"><button type="button" class="btn" id="v51DoPrint">列印</button></div>');
    $('#v51DoPrint', m.body).addEventListener('click', function () {
      var rows = $$('tbody tr', m.body).map(function (tr) { var d = drug(tr.getAttribute('data-c')) || { brand: tr.getAttribute('data-c'), ing: '' }, ins = $$('input', tr).map(function (i) { return i.value.trim(); });
        return '<tr><td><b>' + esc(d.brand) + '</b><br><small>' + esc(d.ing || '') + '</small></td><td>' + esc(ins[0]) + '</td><td>' + esc(ins[1]) + '</td><td>' + esc(ins[2]) + '</td></tr>'; }).join('');
      if ($$('tbody input', m.body).some(function (i) { return V51_PHI.test(i.value); })) { toast('請勿輸入身分證字號、電話或病歷號', 'err'); return; }
      var html = '<!DOCTYPE html><html lang="zh-Hant-TW"><head><meta charset="utf-8"><title>用藥清單</title><style>body{font-family:sans-serif;font-size:14pt;margin:16mm}table{border-collapse:collapse;width:100%}td,th{border:1px solid #555;padding:6px;text-align:left;vertical-align:top}h1{font-size:18pt}.n{font-size:11pt}</style></head><body>' +
        '<h1>我的用藥清單</h1><p class="n">列印日期：' + esc(today()) + '　｜　以最新處方為準；處方變更後請丟棄舊清單</p><table><thead><tr><th>藥品</th><th>用途</th><th>用法與時間</th><th>注意事項</th></tr></thead><tbody>' + rows + '</tbody></table>' +
        '<p class="n">就醫、買成藥或保健品前，請出示此清單與藥袋。' + (B.contact ? '<br>用藥諮詢：' + esc(B.contact) : '') + '</p></body></html>';
      var ifr = document.createElement('iframe'); ifr.style.position = 'fixed'; ifr.style.width = '0'; ifr.style.height = '0'; ifr.style.border = '0'; document.body.appendChild(ifr);
      ifr.contentDocument.open(); ifr.contentDocument.write(html); ifr.contentDocument.close();
      setTimeout(function () { try { ifr.contentWindow.focus(); ifr.contentWindow.print(); } catch (e) { /* 列印失敗不影響紀錄 */ } setTimeout(function () { ifr.remove(); }, 1000); }, 200);
      f._v51print = true; $('#v51PrintNote', f).textContent = '已列印（' + today() + '）';
      $$('#covBox input[name=coverage]', f).forEach(function (x) { var l = x.closest('.chip'); if (l && /用藥清單|用藥紀錄/.test(l.textContent) && !x.checked) { x.checked = true; x.dataset.touched = '1'; syncChip(x); } });
      m.close(); updateProgress(f);
    });
  }
  function v51Handoff(f) {
    var V = f._visit && f._visit.v51, card = $('#v50Card .v50card', f);
    if (!card || !V || $('#v51h', card)) return;
    var parts = [];
    if (V.pri) parts.push('病人最在意：' + V.pri);
    if (V.con && V.con.length) parts.push('顧慮：' + V.con.join('、'));
    if (V.lang && V.lang.length) parts.push('溝通：' + V.lang.join('、'));
    if (V.alg) parts.push('過敏：' + V.alg);
    if (V.route) parts.push('給藥：' + V.route);
    if (V.preg) parts.push(V.preg);
    if (parts.length) card.insertAdjacentHTML('afterbegin', '<div class="v51h" id="v51h"><b>病人優先事項</b>（' + esc(V.date) + '）　' + esc(parts.join('｜')) + '</div>');
    var ls = $('#v51Last', f); if (ls && V.alg) ls.textContent = '上次紀錄過敏：' + V.alg + '（' + V.date + '），請再確認。';
  }
  var __cand51 = v50Cands;
  v50Cands = function (f, r) {
    var out = __cand51(f, r), v = r && r.v51; if (!v51() || !v) return out;
    var B = S.boot.v51, nm = function (arr, k) { var m = arr.filter(function (x) { return x[0] === k; })[0]; return m ? m[1] : k; };
    Object.keys(v.drugs || {}).forEach(function (c) { var s = v.drugs[c].say; if (s === 'N' || s === 'P') out.push({ key: 'DRUG|' + c, src: 'DRUG', text: ((drug(c) || {}).brand || c) + ' 用藥要點病人未能說出（' + (s === 'N' ? '未答對' : '提示後答對') + '）' }); });
    if (v.chk && v.chk.st === 'FOUND') out.push({ key: 'CHK|FOUND', src: 'CHK', text: '重複用藥或交互作用：' + (v.chk.note || '見紀錄') });
    (v.con || []).forEach(function (c) { if (c !== 'NONE') out.push({ key: 'CON|' + c, src: 'CON', text: '病人顧慮：' + nm(B.con, c) }); });
    if (v.renal === 'NO') out.push({ key: 'SAFE|RENAL', src: 'SAFE', text: '腎功能劑量未核對' });
    if (v.hep === 'NO') out.push({ key: 'SAFE|HEP', src: 'SAFE', text: '肝功能劑量未核對' });
    if (v.route === 'SWAL' || v.route === 'TUBE') out.push({ key: 'SAFE|ROUTE', src: 'SAFE', text: (v.route === 'TUBE' ? '管灌給藥' : '吞嚥困難') + '：依品項確認可否剝半磨粉（緩釋、腸溶不可）' });
    if (v.alg && v.alg.st === 'UNK') out.push({ key: 'SAFE|ALG', src: 'SAFE', text: '過敏史未能確認' });
    Object.keys(v.vac || {}).forEach(function (k) { if (v.vac[k] === 'ADV') out.push({ key: 'VAC|' + k, src: 'VAC', text: '建議接種：' + B.vacName[k] }); });
    return out;
  };
  V50_NEXT.DRUG = '再請病人說出用藥要點'; V50_NEXT.CHK = '確認處方是否已調整'; V50_NEXT.SAFE = '確認是否已處理'; V50_NEXT.CON = '確認顧慮是否解除'; V50_NEXT.VAC = '確認是否已接種';
  var __col51 = collect;
  collect = function (f) { var r = v51Collect(f, __col51(f)); return v51() && f && f._v50 ? v50Collect(f, r) : r; };
  var __lc51 = localCheck;
  localCheck = function (r) { return v51Check(r, __lc51(r)); };
  var __rd51 = renderDrugs;
  renderDrugs = function (f) { __rd51(f); if (v51() && f._v51d) { v51DrugRows(f); v51Sync(f); } };
  var __upd51 = updateProgress;
  updateProgress = function (f) { if (f && f._v51d) v51Sync(f); __upd51(f); if (f && f._v51d) v51Handoff(f); };
  var __vr51 = viewRecord;
  viewRecord = function (view) {
    __vr51(view);
    var f = $('#recForm', view);
    if (f && v51() && !f._v51d) { v51Enhance(f); v51DrugRows(f); if (f.classList.contains('v46f')) v46Set(f, f._v46s || 1); updateProgress(f); }
  };
  /* ---------- v5.2：快速記錄精簡（Sean 2026-12-08 15:36：Q-01 A、Q-02 A、Q-03 每季抽查、Q-04 A、Q-05 B 維持裝置自動展開） ---------- */
  function v52() { return !!(S.boot && S.boot.v52 && S.boot.v52.on) && v51(); }
  function v52Txt(arr, k) { var m = (arr || []).filter(function (x) { return x[0] === k; })[0]; return m ? m[1] : k; }
  function v52Enhance(f) {
    f._v52 = { same: '', tbOne: false, vis: undefined };
    var age = $('[data-field="age"]', f) || (f.age && f.age.closest('div'));
    var sx = document.createElement('div'); sx.setAttribute('data-field', 'v52sex'); sx.className = 'v52sex';
    sx.innerHTML = '<label class="f">性別 <span class="req">*</span> <span class="note">（男性不問懷孕哺乳）</span></label><div class="chips">' +
      chip('v52sex', 'M', '男', false, 'radio') + chip('v52sex', 'F', '女', false, 'radio') + chip('v52sex', 'U', '不提供', false, 'radio') + '</div>';
    if (age && age.parentNode) age.parentNode.insertBefore(sx, age.nextSibling); else $('[data-sec="1"]', f).appendChild(sx);
    var safe = $('#v51Safe', f);
    safe.insertAdjacentHTML('afterbegin', '<div id="v52Same" class="hidden"></div>');
    $('h2', safe).after ? $('h2', safe).after($('#v52Same', f)) : 0;
    var cb = $('#v51ChkBox .chips', f);
    cb.insertAdjacentHTML('afterend', '<div class="v52quick"><button type="button" class="btn small ghost" data-v52chk="NHI">已查無（健保雲端藥歷）</button> <button type="button" class="btn small ghost" data-v52chk="HIS">已查無（HIS）</button></div>');
    var tbCard = $('#taskWrap', f) && $('#taskWrap', f).closest('.card');
    $('#drugList', f).insertAdjacentHTML('beforebegin', '<div id="v52AllCont" class="hidden"><button type="button" class="btn small ghost" data-v52cont>全部續用（與上次相同）</button></div>');
    var pc = $('#qlist', f).closest('.card'); // 說明區
    if (pc) $('h2', pc).insertAdjacentHTML('beforeend', ' <button type="button" class="btn small ghost hidden" id="v52QToggle">展開說明題目</button>');
    var ok = $('#v50OkBox', f); if (ok) ok.closest('.v50sec').classList.add('v52hide');
    var lg = $('[data-field="v51lang"]', f); if (lg) { var dt = document.createElement('details'); dt.className = 'sub'; dt.innerHTML = '<summary>溝通需求（選填）</summary>'; lg.parentNode.insertBefore(dt, lg); dt.appendChild(lg); $('label.f', lg).classList.add('hidden'); }
    f.addEventListener('click', function (e) {
      var t = e.target, b;
      if ((b = t.closest('[data-v52same]'))) { v52ApplySame(f); return; }
      if (t.closest('[data-v52chkedit]')) { $('#v51ChkBox', f).classList.remove('v52chkc'); return; }
      if ((b = t.closest('[data-v52edit]'))) { $('#v51Safe', f).classList.remove('v52coll'); $('[data-field="v52sex"]', f).classList.remove('v52coll'); return; }
      if ((b = t.closest('[data-v52chk]'))) { $('#v51ChkBox', f).classList.add('v52chkc'); var nt = $('#v52ChkNote', f); if (!nt) { $('#v51ChkBox .v52quick', f).insertAdjacentHTML('afterend', '<div class="note" id="v52ChkNote"></div>'); nt = $('#v52ChkNote', f); } nt.innerHTML = '已記錄：已查無（' + (b.getAttribute('data-v52chk') === 'NHI' ? '健保雲端藥歷' : 'HIS') + '） <button type="button" class="btn small ghost" data-v52chkedit>修改</button>'; v52Radio(f, 'v51chk', 'NONE'); var src = b.getAttribute('data-v52chk'); $$('input[name=v51chksrc]', f).forEach(function (x) { if (x.checked !== (x.value === src)) { x.checked = x.value === src; syncChip(x); } }); updateProgress(f); return; }
      if (t.closest('[data-v52cont]')) { (f._drugs || []).forEach(function (c) { var o = f._v51d[c] = f._v51d[c] || {}; var d = drug(c); if (!(d && d.ha)) { o.st = 'CONT'; o.same = true; } }); v51DrugRows(f); updateProgress(f); return; }
      if (t.id === 'v52QToggle') { pc.classList.toggle('v52qopen'); t.textContent = pc.classList.contains('v52qopen') ? '收合說明題目' : '展開說明題目'; return; }
      var ex = t.closest('[data-v52ex]'); if (ex) { var row = ex.closest('.v51d'); row.classList.toggle('v52open'); ex.textContent = row.classList.contains('v52open') ? '收合' : '展開六要素'; }
    });
    f.addEventListener('change', function (e) { if (/^v51st_/.test(e.target.name || '')) { v51DrugRead(f); v51DrugRows(f); } });
    // S-06：送出即確認交班
    var sb = $('#submitBtn', f);
    sb.addEventListener('click', function () { var x = $('input[name=v50ok]', f); if (x && !x.checked) { x.checked = true; syncChip(x); } }, true);
  }
  function v52Radio(f, name, value) { var x = $('input[name="' + name + '"][value="' + value + '"]', f); if (x && !x.checked) { x.checked = true; syncChip(x); x.dispatchEvent(new Event('change', { bubbles: true })); } }
  function v52SameHtml(f, L) {
    var B = S.boot.v51, src = (codes('病人來源').filter(function (c) { return c.code === L.source; })[0] || {}).text || L.source;
    var algT = L.alg === 'NONE' ? '無已知過敏' : L.algItems.map(function (x) { return x.drug + '（' + (x.type === 'INT' ? '不耐受' : '過敏') + '：' + v52Txt(B.rx, x.rx) + '）'; }).join('、');
    var R3 = { OK: '已核對', NA: '不需要', NO: '未能核對' };
    var parts = ['來源 ' + src, '科別 ' + (L.ward || '—'), '年齡 ' + (L.age || '—'), '性別 ' + ({ M: '男', F: '女', U: '不提供' }[L.sex] || '—'), '品項數 ' + ((codes('用藥品項數').filter(function (c) { return c.code === L.poly; })[0] || {}).text || '—'),
      '過敏 ' + algT, '腎 ' + (R3[L.renal] || '—'), '肝 ' + (R3[L.hep] || '未填'), '懷孕哺乳 ' + ({ NO: '否', PREG: '懷孕中', LACT: '哺乳中', PLAN: '計畫懷孕', NA: '不適用' }[L.preg] || '—'),
      '給藥 ' + ({ OK: '可整顆吞', SWAL: '吞嚥困難', TUBE: '管灌', NA: '不適用' }[L.route] || '—')];
    return '<div class="v52same"><b>上次（' + esc(L.date) + '，' + L.days + ' 天前）</b>　' + esc(parts.join('｜')) +
      '<div class="actions-bar left">' + (L.ok ? '<button type="button" class="btn small" data-v52same>確認沿用</button> ' : '<span class="note">' + (L.alg === 'UNK' ? '上次過敏未能確認，不提供一鍵沿用' : '超過 ' + S.boot.v52.days + ' 天，不提供一鍵沿用') + '</span> ') +
      '<button type="button" class="btn small ghost" data-v52edit>修改（逐項）</button></div>' +
      (L.ok && L.alg === 'HAS' ? '<div class="note">過敏為「有」：確認沿用後，過敏須逐筆勾「已與病人確認」。</div>' : '') + '</div>';
  }
  function v52ApplySame(f) {
    var L = f._visit && f._visit.v52; if (!L || !L.ok) return;
    if (L.source && f.source.value !== L.source) { f.source.value = L.source; f.source.dispatchEvent(new Event('change', { bubbles: true })); }
    if (L.ward && !f.ward.value) { f.ward.value = L.ward; f.ward.dispatchEvent(new Event('change', { bubbles: true })); }
    if (L.age && !f.age.value) { f.age.value = L.age; f.age.dispatchEvent(new Event('input', { bubbles: true })); f.age.dispatchEvent(new Event('change', { bubbles: true })); }
    if (L.sex) v52Radio(f, 'v52sex', L.sex);
    if (L.poly) v52Radio(f, 'poly', L.poly);
    if (L.renal) v52Radio(f, 'v51renal', L.renal); if (L.hep) v52Radio(f, 'v51hep', L.hep);
    if (L.preg) v52Radio(f, 'v51preg', L.preg); if (L.route && f._drugs.length) v52Radio(f, 'v51route', L.route);
    if (L.alg === 'NONE') v52Radio(f, 'v51alg', 'NONE');
    else if (L.alg === 'HAS') {
      v52Radio(f, 'v51alg', 'HAS'); $('#v51AlgList', f).innerHTML = ''; f._v51alg = 0;
      L.algItems.forEach(function (x) {
        v51AlgRow(f); var i = f._v51alg - 1, row = $$('.v51ar', f).slice(-1)[0];
        row.querySelector('[name=v51ad_' + i + ']').value = x.drug; row.querySelector('[name=v51at_' + i + ']').value = x.type; row.querySelector('[name=v51ax_' + i + ']').value = x.rx; row.querySelector('[name=v51adt_' + i + ']').value = x.date;
        row.insertAdjacentHTML('beforeend', '<label class="chip v52cf"><input type="checkbox" name="v52algok" value="' + i + '">已與病人確認</label>');
      });
      $('#v51AlgList', f).classList.remove('hidden'); $('#v51AlgAdd', f).classList.remove('hidden');
    }
    f._v52.same = L.rec;
    $('#v51Safe', f).classList.add('v52coll'); $('[data-field="v52sex"]', f).classList.add('v52coll');
    $('#v52Same', f).insertAdjacentHTML('beforeend', '<div class="msg ok">已沿用上次安全項；按「修改（逐項）」可展開。</div>');
    var b = $('[data-v52same]', f); if (b) b.disabled = true;
    S.dirty = true; updateProgress(f);
  }
  function v52Sync(f) {
    if (!f._v52) return;
    var L = f._visit && f._visit.v52, box = $('#v52Same', f);
    if (f._v52.vis !== L) { f._v52.vis = L; f._v52.same = ''; $('#v51Safe', f).classList.remove('v52coll'); box.innerHTML = L ? v52SameHtml(f, L) : ''; box.classList.toggle('hidden', !L); }
    var sex = radio(f, 'v52sex'), age = v51Age(f);
    $('#v51PregBox', f).classList.toggle('hidden', !(age >= 12 && age <= 55 && sex !== 'M'));
    $('#v52AllCont', f).classList.toggle('hidden', (f._drugs || []).length < 2);
    var pc = $('#qlist', f).closest('.card'), anySix = (f._drugs || []).length > 0; // 有藥品時回應由六要素組字或手寫，題庫收合
    var quick = !f.classList.contains('v46f');
    pc.classList.toggle('v52qc', quick && anySix); $('#v52QToggle', f).classList.toggle('hidden', !(quick && anySix));
    // 合併鈕文字
    var sb = $('#submitBtn', f); if (sb && !f.classList.contains('locked')) { var n = (f._v50 && f._v50.cands || []).length + $$('#v50Man .v50m', f).length; sb.textContent = '確認交班並送出' + (n ? '（殘存 ' + n + ' 條）' : ''); }
  }
  function v52Rows(f) { // S-04：續用且非高警訊者收合
    $$('.v51d', f).forEach(function (row) {
      var c = row.getAttribute('data-code'), o = f._v51d[c] || {}, d = drug(c), coll = o.st === 'CONT' && !(d && d.ha);
      row.classList.toggle('v52cont', coll);
      if (coll && !$('[data-v52ex]', row)) $('.orow', row).insertAdjacentHTML('beforeend', '<button type="button" class="btn small ghost" data-v52ex>展開六要素</button>');
    });
  }
  var __col52 = collect;
  collect = function (f) { var r = __col52(f); if (v52() && f && f._v52) { r.v52 = { sex: radio(f, 'v52sex'), same: f._v52.same || '', tbOne: !!f._v52.tbOne }; if (r.v52.sex === 'M' && r.v51 && !r.v51.preg) r.v51.preg = 'NA'; } return r; };
  var __lc52 = localCheck;
  localCheck = function (r) {
    var e = __lc52(r); if (!v52() || !r.v52) return e;
    if (r.v52.sex === 'M') e = e.filter(function (x) { return x.field !== 'v51preg'; });
    if (!r.v52.sex) e.push({ field: 'v52sex', text: '性別' });
    var f = $('#recForm'); if (f) { var cf = $$('input[name=v52algok]', f); if (cf.length && cf.some(function (x) { return !x.checked; })) e.push({ field: 'v51alg', text: '沿用之過敏紀錄須逐筆勾「已與病人確認」' }); }
    return e;
  };
  var __rows52 = v51DrugRows;
  v51DrugRows = function (f) { __rows52(f); if (v52() && f._v52) v52Rows(f); };
  var __upd52 = updateProgress;
  updateProgress = function (f) { __upd52(f); if (v52() && f && f._v52) v52Sync(f); };
  var __vr52 = viewRecord;
  viewRecord = function (view) { __vr52(view); var f = $('#recForm', view); if (f && v52() && f._v51d && !f._v52) { v52Enhance(f); updateProgress(f); } };
  /* ---------- v5.4：快速記錄大幅精簡（Sean 2026-12-14 11:50：Q-01～Q-10 全 A）
     必填只留：病歷號、本次內容（藥品或主題）、病人聽懂了嗎；其餘預設、沿用上次或出現問題才填；
     安全五項、病人最在意的事、開場、問病人在快速記錄不顯示（完整照護不變）。 ---------- */
  var V54_SCN = [['COUNTER', '發藥窗口', 'OPD'], ['BED', '床邊與出院', 'IPD'], ['CONSULT', '藥物諮詢', 'OPD'], ['TEL', '電話', 'TEL']];
  var V54_TB = [['FULL', '聽懂了'], ['PART', '部分聽懂'], ['NONE', '沒聽懂'], ['NA', '無法評估']];
  function v54() { return !!(S.boot && S.boot.v54 && S.boot.v54.on) && v52(); }
  function v54Key(k) { return 'v54' + k + ':' + ((S.boot && S.boot.user && S.boot.user.email) || ''); }
  function v54Get(k) { try { return localStorage.getItem(v54Key(k)) || ''; } catch (e) { return ''; } }
  function v54Put(k, v) { try { localStorage.setItem(v54Key(k), v); } catch (e) { /* 本機儲存不可用時不記 */ } }
  function v54Q(f) { return !!(f && f._v54 && f.classList.contains('v46q')); }
  function v54Enhance(f) {
    f._v54 = { scene: v54Get('scene') || 'COUNTER', tb: '', more: false, vis: undefined, autoSrc: true };
    f.classList.add('v54');
    var top = $('.v46top', f);
    top.insertAdjacentHTML('beforeend', '<div class="v54scn" data-field="v54scn" role="radiogroup" aria-label="情境"><span class="otext">情境</span>' +
      V54_SCN.map(function (s) { return chip('v54scn', s[0], s[1], s[0] === f._v54.scene, 'radio'); }).join('') + '<span class="note">（記住上次選擇）</span></div>');
    // 病人卡：病歷號以外收合，顯示沿用摘要
    var sec1 = $('[data-sec="1"]', f);
    ['source', 'ward', 'age', 'v52sex', 'poly'].forEach(function (k) { var x = $('[data-field="' + k + '"]', sec1); if (x) x.classList.add('v54opt'); });
    var mrnBox = $('[data-field="mrn"]', sec1);
    mrnBox.insertAdjacentHTML('afterend', '<div class="v54pt" id="v54Pt"><span id="v54PtTxt" class="note"></span> <button type="button" class="btn small ghost" id="v54PtEdit">修改病人資料（選填）</button></div>');
    // 本次內容（主題）
    var focus = f.pack.closest('.card'); focus.classList.add('v54keep');
    var h2 = $('h2', focus); if (h2) h2.setAttribute('data-v54t', h2.textContent);
    // 聽懂了嗎
    var tbc = document.createElement('div'); tbc.className = 'card v54keep v54tbc'; tbc.setAttribute('data-field', 'v54tb');
    tbc.innerHTML = '<h2>病人聽懂了嗎 <span class="req">*</span></h2><div class="chips seg4" role="radiogroup" aria-label="病人聽懂了嗎">' +
      V54_TB.map(function (x) { return chip('v54tb', x[0], x[1], false, 'radio'); }).join('') + '</div>' +
      '<div class="note" id="v54TbNote">「部分聽懂」「沒聽懂」會自動留給下一位並設回診順問。</div><div id="v54TbEx" class="hidden"></div>' +
      '<div class="v54chk" data-field="v54chk"><span class="otext">調劑時已核對（選填）</span>' + chip('v54chk', 'ALG', '過敏') + chip('v54chk', 'RENAL', '腎肝劑量') + chip('v54chk', 'DUP', '重複用藥') + '</div>' +
      '<div id="v54Res" class="note hidden"></div><div id="v54Fu" class="note hidden"></div>' +
      '<button type="button" class="btn small ghost" id="v54More" aria-expanded="false">更多（選填）：用藥行為、回家要做與追蹤、逐項教回、說明、記錄時點、交班</button>';
    focus.after(tbc);
    // 標記保留卡：病人、藥品、主題、聽懂了嗎、裝置（有裝置藥品時自動出現）
    sec1.classList.add('v54keep'); f.dq.closest('.card').classList.add('v54keep'); var dev = $('#devCard', f); if (dev) dev.classList.add('v54keep');
    // 更多：用藥行為、教回逐項、說明、回家要做與追蹤、記錄時點、交班
    [$('#behWrap', f), $('#taskWrap', f), $('#qlist', f), $('[data-field="fu"]', f), $('[data-field="v46at"]', f), $('#v50Close', f)].forEach(function (x) { var c = x && (x.id === 'v50Close' ? x : x.closest('.card')); if (c) c.classList.add('v54more'); });
    // 底部一鍵
    var sb = $('#submitBtn', f);
    sb.insertAdjacentHTML('beforebegin', '<button type="button" class="btn v54go" id="v54Go">聽懂了，送出</button>');
    $('#v54Go', f).addEventListener('click', function () { v52Radio(f, 'v54tb', 'FULL'); sb.click(); });
    f.addEventListener('change', function (e) {
      var n = e.target.name || '';
      if (n === 'v54scn') { syncChip(e.target); f._v54.scene = e.target.value; v54Put('scene', e.target.value); v54Scene(f, true); updateProgress(f); }
      else if (n === 'v54tb') { syncChip(e.target); f._v54.tb = e.target.value; updateProgress(f); }
      else if (n === 'v54chk') syncChip(e.target);
      else if (n === 'source' && e.isTrusted) f._v54.autoSrc = false;
    });
    f.addEventListener('click', function (e) {
      if (e.target.id === 'v54PtEdit') { sec1.classList.toggle('v54ptopen'); e.target.textContent = sec1.classList.contains('v54ptopen') ? '收合病人資料' : '修改病人資料（選填）'; }
      if (e.target.id === 'v54More') { f._v54.more = !f._v54.more; f.classList.toggle('v54open', f._v54.more); e.target.setAttribute('aria-expanded', f._v54.more ? 'true' : 'false'); }
    });
    v54Scene(f, false);
  }
  function v54Scene(f, user) {
    var s = V54_SCN.filter(function (x) { return x[0] === f._v54.scene; })[0] || V54_SCN[0];
    if (f._v54.autoSrc && f.source.value !== s[2] && $('option[value="' + s[2] + '"]', f.source)) { f.source.value = s[2]; f.source.dispatchEvent(new Event('change', { bubbles: true })); }
    if (!f.ward.value) { var w = v54Get('ward' + s[2]); if (w) { f.ward.value = w; f.ward.dispatchEvent(new Event('change', { bubbles: true })); } }
    var h2 = $('h2[data-v54t]', f); if (h2) h2.textContent = f._v54.scene === 'CONSULT' || f._v54.scene === 'TEL' ? '本次主題（只諮詢、沒有藥品時選這裡）' : '本次主題（選了藥品會自動帶入，可改）';
  }
  function v54Carry(f) { // N-06／N-07：沿用此病人上次的年齡（依日期推算）、性別、品項數、科別或病房
    var L = f._visit && (f._visit.v54 || f._visit.v52); if (f._v54.vis === L) return; f._v54.vis = L; if (!L) return;
    if (L.age && !f.age.value) { var yrs = L.date ? Math.floor((Date.now() - Date.parse(L.date + 'T00:00:00+08:00')) / 31557600000) : 0; f.age.value = String((+L.age || 0) + Math.max(0, yrs)); f.age.dispatchEvent(new Event('input', { bubbles: true })); f.age.dispatchEvent(new Event('change', { bubbles: true })); }
    if (L.sex && !radio(f, 'v52sex')) v52Radio(f, 'v52sex', L.sex);
    if (L.poly && !radio(f, 'poly')) v52Radio(f, 'poly', L.poly);
    if (L.ward && !f.ward.value && (!L.source || L.source === f.source.value)) { f.ward.value = L.ward; f.ward.dispatchEvent(new Event('change', { bubbles: true })); }
  }
  function v54Sync(f) {
    if (!f._v54) return;
    var q = v54Q(f); f.classList.toggle('v54q', q); if (!q) return;
    v54Carry(f);
    var src = (codes('病人來源').filter(function (c) { return c.code === f.source.value; })[0] || {}).text || '未選來源', sx = { M: '男', F: '女', U: '不提供' }[radio(f, 'v52sex')] || '';
    var pl = (codes('用藥品項數').filter(function (c) { return c.code === radio(f, 'poly'); })[0] || {}).text || '';
    $('#v54PtTxt', f).textContent = [src, f.ward.value, f.age.value ? f.age.value + ' 歲' : '', sx, pl ? '長期用藥 ' + pl : ''].filter(String).join('｜') + (f._visit && (f._visit.v54 || f._visit.v52) ? '（沿用上次）' : '');
    // 殘存問題與自動追蹤提示
    var nOpen = f._v50 && f._v50.vis && f._v50.vis.problems ? f._v50.vis.problems.length : 0, res = $('#v54Res', f);
    res.classList.toggle('hidden', !nOpen); res.textContent = nOpen ? '上次留下 ' + nOpen + ' 條問題，未處置者預設「續留」；要改成已解決等請按「更多」。' : '';
    var hs = f._drugs ? haState(f) : { any: false }, tb = f._v54.tb, why = [];
    if (tb === 'PART' || tb === 'NONE') why.push(tb === 'NONE' ? '沒聽懂' : '部分聽懂'); if (hs.any) why.push('高警訊藥品或抗栓併用');
    if (vals(f, 'behaviors').length) why.push('發現用藥行為問題');
    var fu = $('#v54Fu', f); fu.classList.toggle('hidden', !why.length || f._fuTouched);
    fu.textContent = why.length ? '將自動設' + (f._v54.scene === 'TEL' ? '電話追蹤' : '回診順問') + '（' + why.join('、') + '）；不需要請在「更多＞回家要做與追蹤」選本次不追蹤並選理由。' : '';
    var ex = $('#v54TbEx', f); // 高警訊且無法評估：仍須教回例外理由（v3.6）
    var needEx = tb === 'NA' && hs.ha && hs.ha.length;
    ex.classList.toggle('hidden', !needEx); if (needEx && f.tbExcept && !ex.contains(f.tbExcept)) { ex.innerHTML = '<label class="f">含高警訊藥品且無法評估：請選理由 <span class="req">*</span></label>'; ex.appendChild(f.tbExcept); }
    var go = $('#v54Go', f); if (go) go.classList.toggle('hidden', !!tb && tb !== 'FULL');
    f._clueWarned = 1; // 快速記錄不再於送出前跳出全人線索詢問，改為卡內提示（不擋）
    var cn = typeof v481ClueNames === 'function' && f._v481 ? v481ClueNames(f) : [], cl = $('#v54Clue', f);
    if (!cl) { $('#v54Fu', f).insertAdjacentHTML('afterend', '<div id="v54Clue" class="note hidden"></div>'); cl = $('#v54Clue', f); }
    cl.classList.toggle('hidden', !cn.length); cl.textContent = cn.length ? '全人線索：' + cn.join('、') + '。需要時可改用「完整照護」做全人快篩（不影響本次送出）。' : '';
  }
  var __col54 = collect;
  collect = function (f) {
    var r = __col54(f);
    if (!(v54() && f && f._v54 && v54Q(f))) return r;
    r.v54 = { scene: f._v54.scene, chk: vals(f, 'v54chk') };
    var tb = f._v54.tb || radio(f, 'v54tb');
    if (tb && !Object.keys(r.tbItems || {}).length) { r.firstTeachback = tb; r.teachback = tb; }
    if (!f._fuTouched) { r.needFu = false; r.fuMode = ''; r.fuModeUi = ''; r.noFuReason = ''; }
    r.devices = (r.devices || []).filter(function (d) { return d.verdict || Object.keys(d.results || {}).length; });
    if (r.recTime !== 'LATE') r.recTime = 'NOW';
    if (f.ward.value) v54Put('ward' + f.source.value, f.ward.value);
    return r;
  };
  var V54_KEEP = { mrn: 1, source: 1, supervision: 1, supervisor: 1, intervention: 1, refRoles: 1, v46date: 1, visit: 1, stopReason: 1, behNote: 1, behDrugs: 1 };
  var __lc54 = localCheck;
  localCheck = function (r) {
    var e = __lc54(r); if (!r.v54) return e;
    e = e.filter(function (x) {
      if (V54_KEEP[x.field]) return true;
      if (x.field === 'behEval' || x.field === 'behaviors') return (r.behaviors || []).length > 0;
      if (x.field === 'v51alg') return !!(r.v51 && r.v51.alg && r.v51.alg.st === 'HAS');
      if (x.field === 'noFuReason') return r.fuModeUi === 'NONE';
      if (x.field === 'tbExcept') return true;
      return false;
    });
    if (!(r.drugs || []).length && !r.pack) e.push({ field: 'pack', text: '本次內容（選藥品，或只諮詢時選主題）' });
    if (!r.firstTeachback && !r.teachback) e.push({ field: 'v54tb', text: '病人聽懂了嗎' });
    var hfm = $('#recForm'), hs = hfm && hfm._drugs ? haState(hfm) : { ha: [] };
    if (r.firstTeachback === 'NA' && hs.ha && hs.ha.length && !r.tbExcept) e.push({ field: 'v54tb', text: '含高警訊藥品且無法評估：教回例外理由' });
    return e;
  };
  var __upd54 = updateProgress;
  updateProgress = function (f) { __upd54(f); if (v54() && f && f._v54) v54Sync(f); };
  var __mode54 = v46Mode;
  v46Mode = function (f, mode) { __mode54(f, mode); if (f && f._v54) { if (mode === 'FULL') f._clueWarned = 0; updateProgress(f); } };
  var __vr54 = viewRecord;
  viewRecord = function (view) { __vr54(view); var f = $('#recForm', view); if (f && v54() && f._v52 && !f._v54) { v54Enhance(f); updateProgress(f); } };

  /* ---------- v5.5：完整照護精準化（Sean 2026-12-14 13:43：F-01～F-11 全 A）
   * 常駐必填：病歷號、主要疾病、每藥本次狀態、重複交互查核、用藥行為評估、教回；其餘條件必填（新藥／調整、疾病、追蹤）或預設。
   * 疾病別刪除項（S.boot.v55.off）不顯示；追蹤未手動設定時由後端依規則自動判定；殘存問題預設續留。
   * D-09：快速記錄遇新藥高警訊、出院前、長期用藥 ≥10 項、上次教回未過，提示改用完整照護（不強制）。 */
  function v55() { return !!(S.boot && S.boot.v55 && S.boot.v55.on) && v52(); }
  function v55F(f) { return !!(f && f._v52 && f.classList.contains('v46') && !f.classList.contains('v46q')); }
  function v55NA(f) { return Object.keys(f._v51d || {}).some(function (c) { var x = f._v51d[c]; return x && (x.st === 'NEW' || x.st === 'ADJ') && (f._drugs || []).indexOf(c) >= 0; }); }
  function v55In(list, v) { return (list || []).indexOf(v) >= 0; }
  function v55Trig(f, r) {
    var tb = r.tbItems || {}, hs = f && f._drugs ? haState(f) : { any: false };
    return r.firstTeachback === 'PART' || r.firstTeachback === 'NONE' || Object.keys(tb).some(function (k) { return tb[k] === 'N' || tb[k] === 'P'; }) ||
      (r.behaviors || []).length > 0 || (r.issues || []).length > 0 || !!hs.any || (r.devices || []).some(function (d) { return d.verdict === 'FAIL' || d.verdict === 'PARTIAL'; });
  }
  function v55Hide(el, on) { if (el) el.classList.toggle('v55hide', !!on); }
  function v55Style() {
    if (document.getElementById('v55css')) return;
    var B = S.boot.v55, sel = [];
    (B.off || []).forEach(function (c) { ['l0_', 'l1_', 'task_'].forEach(function (p) { sel.push('form.v55f .orow:has(input[name="' + p + c + '"])'); }); });
    sel.push('form.v55f .v51d .orow:has(input[name^="v51say_"])');
    var st = document.createElement('style'); st.id = 'v55css'; st.textContent = sel.join(',\n') + ' { display: none !important; }'; document.head.appendChild(st);
  }
  function v55Sync(f) {
    v55Style();
    var B = S.boot.v55, full = v55F(f), pack = f.pack ? f.pack.value : '';
    f.classList.toggle('v55f', full);
    if (!full) return v55QuickHint(f);
    if (f._v54 && typeof v54Carry === 'function') v54Carry(f);
    (B.off || []).forEach(function (c) { ['l0_', 'l1_', 'task_'].forEach(function (p) { var x = $('input[name="' + p + c + '"]', f); if (x) { var row = x.closest('.orow'); if (row) row.classList.add('v55off'); } }); });
    v55Hide($('#kvBox', f), v55In(B.kvOff, pack));
    var na = v55NA(f), age = parseInt(f.age.value, 10);
    f.classList.toggle('v55na', na); f.classList.toggle('v55renal', na || v55In(B.renal, pack));
    v55Hide($('#v51PregBox', f), !(na && age >= 12 && age <= 55));
    v55Hide($('#v51RouteBox', f), !v55In(B.swallow, pack));
    v55Hide($('#v51VacBox', f), !v55In(B.vac, pack));
    v55Hide($('[data-field="v51hep"]', f), true);
    v55Hide($('[data-field="v52sex"]', f), true);
    $$('input[name^="v51say_"]', f).forEach(function (x) { var row = x.closest('.orow'); if (row) row.classList.add('v55off'); });
    var fb = $('#v55Fu', f), fuCard = $('[data-field="fu"]', f);
    if (!fb && fuCard) { fuCard.insertAdjacentHTML('afterbegin', '<div id="v55Fu" class="note"></div>'); fb = $('#v55Fu', f); }
    if (fb) { fb.classList.toggle('hidden', !!f._fuTouched); fb.textContent = '尚未手動設定追蹤：送出時依規則自動判定（教回未過、用藥行為或問題、高警訊或抗栓併用、裝置未通過 → 回診順問；都沒有 → 本次不追蹤）。要自己設定請直接點選下方追蹤方式。'; }
  }
  function v55QuickHint(f) {
    if (!f._v54) return;
    var box = $('#v55Hint', f), tbc = $('.v54tbc', f);
    if (!box && tbc) { tbc.insertAdjacentHTML('beforeend', '<div id="v55Hint" class="msg info hidden"></div>'); box = $('#v55Hint', f); }
    if (!box) return;
    var why = [], hs = f._drugs ? haState(f) : { ha: [] };
    if ((hs.ha || []).some(function (c) { var x = (f._v51d || {})[c]; return x && x.st === 'NEW'; })) why.push('新開立高警訊藥品');
    if (f.source && f.source.value === 'DC') why.push('出院前');
    if (radio(f, 'poly') === 'GE10') why.push('長期用藥 ≥10 項');
    var vis = f._visit || {}; if ((vis.problems || []).some(function (p) { return /^TB/.test(p.src || p.key || '') || /聽懂|教回/.test(p.text || ''); })) why.push('上次教回未過');
    box.classList.toggle('hidden', !why.length);
    box.textContent = why.length ? '建議改用「完整照護」（' + why.join('、') + '）：可逐項教回並留下疾病別評估；不改也可送出。' : '';
  }
  var __col55 = collect;
  collect = function (f) {
    var r = __col55(f);
    if (!(v55() && f && v55F(f))) return r;
    r.v55 = { fuAuto: !f._fuTouched };
    if (!f._fuTouched) { r.needFu = false; r.fuMode = ''; r.fuModeUi = ''; r.noFuReason = ''; }
    if (r.v52) r.v52.sex = r.v52.sex || '';
    if (r.v51 && r.v51.drugs) Object.keys(r.v51.drugs).forEach(function (c) { if (r.v51.drugs[c]) r.v51.drugs[c].say = r.v51.drugs[c].say || ''; });
    (S.boot.v55.off || []).forEach(function (c) { if (r.tasks) delete r.tasks[c]; if (r.l0) delete r.l0[c]; if (r.assess) delete r.assess[c]; });
    if (v55In(S.boot.v55.kvOff, r.pack)) r.keyValue = '';
    return r;
  };
  var __lc55 = localCheck;
  localCheck = function (r) {
    var e = __lc55(r); if (!r.v55) return e;
    var f = $('#recForm'), B = S.boot.v55, na = f ? v55NA(f) : true, trig = v55Trig(f, r), fuSet = !r.v55.fuAuto;
    return e.filter(function (x) {
      var t = x.text || '';
      if (x.field === 'v51pri' || x.field === 'v51con' || x.field === 'v52sex' || x.field === 'response' || x.field === 'v50disp') return false;
      if (t === '過敏史') return na;
      if (t === '腎功能劑量核對') return na || v55In(B.renal, r.pack);
      if (/^懷孕／哺乳/.test(t)) return na;
      if (t === '吞嚥與給藥途徑') return v55In(B.swallow, r.pack);
      if (/^疫苗：/.test(t) || /：病人能說出$/.test(t) || (x.field === 'screen' && /^全人快篩：/.test(t))) return false;
      if (x.field === 'actions' && /^病人回家要做（或/.test(t)) return false;
      if (x.field === 'fu' && !fuSet) return false;
      if (x.field === 'ward' && /^(科別（門診|病房（住院)/.test(t)) return fuSet ? r.needFu !== false && r.fuModeUi !== 'NONE' : trig;
      return true;
    });
  };
  var __upd55 = updateProgress;
  updateProgress = function (f) { __upd55(f); if (v55() && f && f._v52) v55Sync(f); };
  var __mode55 = v46Mode;
  v46Mode = function (f, mode) { __mode55(f, mode); if (v55() && f && f._v52) updateProgress(f); };

  /* ---------- v5.5：成效儀表板五頁（D-01～D-14；Sean 2026-12-14 13:51 全 A）
   * 資料：dashHce（平台「儀表板_全人用藥教育」，與桃e 同一份 HceCore 計算）；件數＝分子、加權件數＝分母。
   * 頁：本月｜本季｜分析｜疾病｜我的｜改善看板（我的、改善看板、季檢討紀錄、高齡照護沿用既有畫面）。
   * 小分母：<5 只列件數；5–19 附 95% CI（Wilson）；≥20 列比率。 */
  var __vd55 = viewDashboard;
  var D55_SRC = { OPD: '門診', PHC: '藥師門診', IPD: '住院', DC: '出院前', ER: '急診', TEL: '電話／遠距', BR: '分院', COMM: '社區', HOME: '居家', UNK: '未填' };
  var D55_SCN = { COUNTER: '發藥窗口', BED: '病房給藥', CONSULT: '諮詢室', TEL: '電話' };
  var D55_TRIG = { TB: '教回未過', BEH: '用藥行為', ISS: '發現問題', HA: '高警訊', AP_OAC: '抗栓併用', DEV: '裝置未過', '無觸發': '無觸發（不追蹤）' };
  var D55_THEMES = [
    ['交付前主動指導並確認瞭解（評量 1）', [['E-04Q', '首次教回聽懂率（整筆）'], ['E-04', '教回逐項首次答對率（完整照護）'], ['E-14Q', '新藥指導（件）', 'n'], ['E-14', '新藥／調整六要素完整說明（件）', 'x']]],
    ['修正不當用藥行為並留紀錄（目的 3）', [['E-06', '新發現用藥問題（件）', 'n'], ['B2', '不當用藥行為發現率'], ['B3', '介入接受率'], ['E-08', '問題確認解決率']]],
    ['後續追蹤評估與統計檢討（評量 2、3）', [['E-09', '追蹤到期完成率'], ['F3', '電話追蹤 7 日內完成率'], ['E-24', '自動追蹤觸發（件）', 'auto']]],
    ['多重用藥加強溝通（評量 4）', [['E-12M', '多重用藥病人加強溝通率（完整照護）'], ['M2', '多重用藥者首次聽懂率'], ['E-12P', '列印用藥清單（件）', 'n']]],
    ['長期用藥監測：重複用藥與交互作用（目的 1）', [['E-13', '重複用藥／交互作用查核（件）', 'x'], ['E-13F', '查有重複或交互作用（件）', 'n'], ['E-23', '快速記錄調劑時核對重複用藥記錄率（選填）']]],
    ['多元諮詢管道', [['E-15', '病人來源組成', 'src'], ['E-22', '情境組成', 'scn']]]
  ];
  function d55Wilson(x, n) { if (!n) return null; var z = 1.96, p = x / n, d = 1 + z * z / n, c = (p + z * z / (2 * n)) / d, h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d; return [Math.max(0, c - h), Math.min(1, c + h)]; }
  function d55Pct(v) { return Math.round(v * 1000) / 10 + '%'; }
  function d55Rate(o) {
    if (!o || !o.d) return '<span class="note">無資料</span>';
    if (o.d < 5) return o.n + '／' + o.d + ' <span class="note">（分母 &lt;5 不算比率）</span>';
    var r = d55Pct(o.n / o.d), ci = o.d < 20 ? d55Wilson(o.n, o.d) : null;
    return '<b>' + r + '</b> <span class="note">' + o.n + '／' + o.d + (ci ? '；95% CI ' + d55Pct(ci[0]) + '–' + d55Pct(ci[1]) : '') + '</span>';
  }
  function d55Idx(d) {
    var M = {}, months = {};
    d.rows.forEach(function (r) {
      var ym = r[0], dim = r[1], k = r[2]; if (!/^\d{4}-\d{2}$/.test(ym) && ym !== '核對') return;
      ((M[dim] = M[dim] || {})[k] = M[dim][k] || {})[ym] = [r[3], r[4] === '' ? 0 : r[4]];
      if (dim === '指標' && k === 'E-00' && ym > '1900-01') months[ym] = 1;
    });
    return { M: M, months: Object.keys(months).sort() };
  }
  function d55V(X, dim, key, yms) { var o = { n: 0, d: 0 }, z = X.M[dim] && X.M[dim][key]; if (!z) return o; yms.forEach(function (y) { var a = z[y]; if (a) { o.n += a[0]; o.d += a[1]; } }); return o; }
  function d55Sub(X, dim, prefix, yms) { var out = {}, z = X.M[dim] || {}; Object.keys(z).forEach(function (k) { if (k.indexOf(prefix) !== 0) return; var o = d55V(X, dim, k, yms); if (o.n || o.d) out[k.slice(prefix.length)] = o; }); return out; }
  function d55Q(ym) { return ym.slice(0, 4) + 'Q' + Math.ceil(+ym.slice(5, 7) / 3); }
  function d55QMonths(q) { var y = q.slice(0, 4), k = +q.slice(5); return [1, 2, 3].map(function (i) { return y + '-' + ('0' + ((k - 1) * 3 + i)).slice(-2); }); }
  function d55Shift(ym, n) { var y = +ym.slice(0, 4), m = +ym.slice(5, 7) - 1 + n; y += Math.floor(m / 12); m = ((m % 12) + 12) % 12; return y + '-' + ('0' + (m + 1)).slice(-2); }
  function d55Names(X) { var o = {}; Object.keys(X.M['名稱'] || {}).forEach(function (k) { var p = k.split('｜'); if (p.length >= 3) o[p[1]] = p.slice(2).join('｜'); }); return o; }
  function d55Card(title, sub, body, id) { return '<section class="card d55c"' + (id ? ' id="' + id + '"' : '') + '><h3>' + esc(title) + (sub ? ' <span class="note">' + esc(sub) + '</span>' : '') + '</h3>' + body + '</section>'; }
  function d55Line(X, key, months, label) {
    var pts = months.map(function (m) { return d55V(X, '指標', key, [m]).n; }); if (!pts.length) return '';
    var W = 640, H = 150, P = 28, mx = Math.max.apply(null, pts.concat([1])), sx = function (i) { return P + i * (W - 2 * P) / Math.max(1, pts.length - 1); }, sy = function (v) { return H - P - v / mx * (H - 2 * P); };
    var s = pts.slice().sort(function (a, b) { return a - b; }), med = s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
    var path = pts.map(function (v, i) { return (i ? 'L' : 'M') + sx(i).toFixed(1) + ' ' + sy(v).toFixed(1); }).join(' ');
    return '<svg class="d55svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(label) + '"><line x1="' + P + '" x2="' + (W - P) + '" y1="' + sy(med) + '" y2="' + sy(med) + '" class="d55med"/>' +
      '<path d="' + path + '" class="d55ln"/>' + pts.map(function (v, i) { return '<circle cx="' + sx(i) + '" cy="' + sy(v) + '" r="3"><title>' + months[i] + '：' + v + '</title></circle>'; }).join('') +
      '<text x="' + P + '" y="14" class="d55ax">' + esc(months[0]) + '</text><text x="' + (W - P) + '" y="14" text-anchor="end" class="d55ax">' + esc(months[months.length - 1]) + '</text>' +
      '<text x="' + (W - P) + '" y="' + (sy(med) - 4) + '" text-anchor="end" class="d55ax">中位數 ' + med + '</text></svg>';
  }
  function d55Bars(obj, lab, max) {
    var ks = Object.keys(obj).sort(function (a, b) { return obj[b] - obj[a]; }).slice(0, max || 12), mx = Math.max.apply(null, ks.map(function (k) { return obj[k]; }).concat([1]));
    return ks.length ? '<div class="d55bars">' + ks.map(function (k) { return '<div class="d55br"><span>' + esc(lab(k)) + '</span><i style="width:' + Math.round(obj[k] / mx * 100) + '%"></i><b>' + obj[k] + '</b></div>'; }).join('') + '</div>' : '<div class="note">無資料</div>';
  }
  function d55Val(X, code, yms, kind) {
    if (code === 'E-12M') { var a = d55V(X, '指標×族群', 'E-12｜<65｜多重', yms), b = d55V(X, '指標×族群', 'E-12｜65+｜多重', yms); return d55Rate({ n: a.n + b.n, d: a.d + b.d }); }
    if (kind === 'n') return d55V(X, '指標', code, yms).n + ' 件';
    if (kind === 'x') { var o = d55V(X, '指標', code, yms); return o.n + ' 件' + (o.d ? ' <span class="note">（分母 ' + o.d + '；完整照護必填，僅作佐證）</span>' : ''); }
    if (kind === 'src' || kind === 'scn' || kind === 'auto') {
      var sub = kind === 'src' ? d55Sub(X, '指標×來源', 'E-01｜', yms) : kind === 'scn' ? d55Sub(X, '指標×情境', 'E-22｜', yms) : d55Sub(X, '指標×自動追蹤', 'E-24｜', yms), t = 0;
      Object.keys(sub).forEach(function (k) { t += sub[k].n; }); if (!t) return '<span class="note">無資料</span>';
      var L = kind === 'src' ? D55_SRC : kind === 'scn' ? D55_SCN : D55_TRIG;
      return Object.keys(sub).sort(function (x, y) { return sub[y].n - sub[x].n; }).map(function (k) { return esc(L[k] || k) + ' ' + (kind === 'auto' ? sub[k].n + ' 件' : Math.round(sub[k].n / t * 100) + '%'); }).join('、');
    }
    return d55Rate(d55V(X, '指標', code, yms));
  }
  function d55Quality(X, yms) {
    var it = [['E-20｜NOAGE', '缺年齡', 0.2], ['E-20｜NODEPT', '門診缺科別', 0.2], ['E-20｜NOWARD', '住院缺病房', 0.2], ['E-20｜LATE', '事後補登', 0.3], ['E-20｜QUICK', '快速記錄', 2]];
    var h = it.map(function (z) { var o = d55V(X, '指標×可信度', z[0], yms); if (!o.d) return ''; var r = o.n / o.d; return '<span class="d55q' + (o.d >= 20 && r > z[2] ? ' warn' : '') + '">' + z[1] + ' ' + d55Pct(r) + '</span>'; }).join('');
    var f = d55V(X, '指標', 'E-25', yms); if (f.d) h += '<span class="d55q">完整照護 ' + d55Pct(f.n / f.d) + '（' + f.n + ' 筆）</span>';
    return '<div class="d55qual" role="status">資料品質：' + (h || '<span class="note">無資料</span>') + '</div>';
  }
  function d55Twin(d) { var t = d.twin; if (!t || t.state === '一致') return ''; return '<div class="msg warn">兩站核對：' + esc(t.state) + (t.twin ? '（本站 ' + esc(t.mine) + '｜桃e ' + esc(t.twin) + '）' : '') + '。兩站最後彙總時間不同時可能暫時不一致；持續不一致請通知管理者。</div>'; }
  function d55Check(d) { var r = d.rows.filter(function (x) { return x[0] === '核對'; })[0]; return r ? '<span class="note">核對碼：' + esc(r[2]) + (d.twin ? '｜桃e：' + esc(d.twin.state) : '') + '</span>' : ''; }

  function d55Month(view, d, X) {
    var now = today().slice(0, 7), ms = X.months.filter(function (m) { return m <= now; }), ym = S.d55m && ms.indexOf(S.d55m) >= 0 ? S.d55m : ms[ms.length - 1];
    if (!ym) { view.innerHTML = '<div class="empty">尚無資料</div>'; return; }
    var y1 = [ym], pm = d55Shift(ym, -1), part = ym === now;
    var e1 = d55V(X, '指標', 'E-01', y1), e4 = d55V(X, '指標', 'E-04Q', y1), e6 = d55V(X, '指標', 'E-06', y1), e9 = d55V(X, '指標', 'E-09', y1);
    var tile = function (t, v, f) { return '<div class="d55t"><small>' + esc(t) + '</small><div class="v">' + v + '</div><div class="note">' + f + '</div></div>'; };
    var snap = function (k) { var z = X.M['快照'] && X.M['快照'][k]; if (!z) return 0; var ks = Object.keys(z).sort(); return z[ks[ks.length - 1]][0]; };
    var todo = [], tgtRows = [];
    if (snap('E-09｜到期未完成')) todo.push(['到期未完成追蹤 ' + snap('E-09｜到期未完成') + ' 件', '到「待追蹤」補追蹤']);
    if (snap('E-07｜久未解決')) todo.push(['久未解決問題 ' + snap('E-07｜久未解決') + ' 件（續留 ≥3 次或 >30 天）', '接手時優先處理或回饋醫師']);
    if (e4.d >= 20 && e4.n / e4.d < 0.7) todo.push(['首次教回聽懂率 ' + d55Pct(e4.n / e4.d) + '（低於 70%）', '本月衛教加強教回']);
    var na = d55V(X, '指標×可信度', 'E-20｜NOAGE', y1); if (na.d >= 20 && na.n / na.d > 0.2) todo.push(['缺年齡 ' + d55Pct(na.n / na.d), '高齡與多重用藥指標僅供參考']);
    Object.keys(d.packs).forEach(function (pk) { var p = d.packs[pk]; if (!p.tgt || p.type !== '疾病面向' || !p.pharm) return; var a = d55V(X, '指標×面向', 'E-01｜' + pk, y1).n; tgtRows.push([pk, p.name, a, p.tgt]); if (!part && a < p.tgt * 0.5) todo.push([p.name + '：' + a + '／目標 ' + p.tgt + ' 人次（未達一半）', '確認是否有服務但未登錄']); });
    var flow = [['指導人次', e1.n], ['新發現用藥問題', e6.n], ['本月確認解決', d55V(X, '指標', 'E-08', y1).n], ['追蹤到期', e9.d], ['已完成', e9.n]];
    var st = ['0-7', '8-30', '31+'].map(function (k) { return '<span class="d55q">未結 ' + k + ' 天：' + snap('E-07｜' + k) + '</span>'; }).join('') +
      '<span class="d55q">7 天內到期：' + snap('E-09｜7天內到期') + '</span><span class="d55q">未接通 2 次：' + snap('E-09｜未接通2次') + '</span>';
    view.innerHTML = '<div class="card no-print d55ctl"><label>月份 <select id="d55m">' + ms.slice().reverse().map(function (m) { return '<option value="' + m + '"' + (m === ym ? ' selected' : '') + '>' + m + (m === now ? '（進行中）' : '') + '</option>'; }).join('') + '</select></label> ' + d55Check(d) + '</div>' +
      d55Twin(d) + (part ? '<div class="msg info">進行中月份：數字截至 ' + esc(String(d.at || '最後彙總').slice(0, 16).replace('T', ' ')) + '，不與前月比較。</div>' : '') + d55Quality(X, y1) +
      '<div class="d55tiles">' + tile('指導人次', String(e1.n), part ? '進行中' : '上月 ' + d55V(X, '指標', 'E-01', [pm]).n) + tile('首次教回聽懂率', e4.d ? (e4.d < 5 ? e4.n + '／' + e4.d : d55Pct(e4.n / e4.d)) : '—', e4.d ? e4.n + '／' + e4.d + ' 筆' : '無資料') +
        tile('新發現用藥問題', e6.n + ' 件', '不含回填') + tile('追蹤到期完成率', e9.d ? (e9.d < 5 ? e9.n + '／' + e9.d : d55Pct(e9.n / e9.d)) : '—', e9.d ? e9.n + '／' + e9.d + ' 件到期' : '本月無到期') + '</div>' +
      d55Card('本月要處理的事', ym, todo.length ? '<ol class="d55todo">' + todo.slice(0, 6).map(function (t) { return '<li><b>' + esc(t[0]) + '</b><span class="note">→ ' + esc(t[1]) + '</span></li>'; }).join('') + '</ol>' : '<div class="msg ok">沒有需要處理的警示</div>') +
      d55Card('照護流程', '指導→發現問題→解決→追蹤', '<div class="d55flow">' + flow.map(function (f) { return '<div><b>' + f[1] + '</b><small>' + esc(f[0]) + '</small></div>'; }).join('<span>→</span>') + '</div>') +
      d55Card('待辦存量', '彙總當下（不隨月份切換）', '<div class="d55qual">' + st + '</div>') +
      d55Card('指導人次逐月', '近 24 個月；虛線＝中位數', d55Line(X, 'E-01', X.months.filter(function (m) { return m <= ym; }).slice(-24), '指導人次逐月')) +
      d55Card('疾病面向人次對每月目標', ym, tgtRows.length ? '<table class="t39"><thead><tr><th>疾病</th><th>本月人次</th><th>每月目標</th><th>達成</th></tr></thead><tbody>' + tgtRows.sort(function (a, b) { return a[2] / a[3] - b[2] / b[3]; }).map(function (r) { return '<tr><td>' + esc(r[1]) + '</td><td>' + r[2] + '</td><td>' + r[3] + '</td><td>' + d55Pct(r[2] / r[3]) + '</td></tr>'; }).join('') + '</tbody></table>' : '<div class="note">未設定每月目標</div>');
    $('#d55m', view).addEventListener('change', function (e) { S.d55m = e.target.value; d55Month(view, d, X); });
  }
  function d55Quarter(view, d, X, old) {
    var now = today().slice(0, 7), qs = {}; X.months.forEach(function (m) { qs[d55Q(m)] = 1; }); var ql = Object.keys(qs).sort(), cq = d55Q(now);
    var q = S.d55q && ql.indexOf(S.d55q) >= 0 ? S.d55q : (ql.filter(function (x) { return x < cq; }).pop() || ql[ql.length - 1]);
    if (!q) { view.innerHTML = '<div class="empty">尚無資料</div>'; return; }
    var pq = ql[ql.indexOf(q) - 1], Y = d55QMonths(q), P = pq ? d55QMonths(pq) : null, nm = d55Names(X);
    var rows = ''; D55_THEMES.forEach(function (th) { th[1].forEach(function (z, i) { rows += '<tr' + (i ? '' : ' class="d55th1"') + '><td>' + (i ? '' : esc(th[0])) + '</td><td>' + esc(z[1]) + '</td><td>' + d55Val(X, z[0], Y, z[2]) + '</td><td>' + (P ? d55Val(X, z[0], P, z[2]) : '—') + '</td></tr>'; }); });
    var items = d55Sub(X, '指標×教回', 'E-04｜', Y), low = Object.keys(items).filter(function (k) { return items[k].d >= 5; }).sort(function (a, b) { return items[a].n / items[a].d - items[b].n / items[b].d; }).slice(0, 8);
    var dev = d55Sub(X, '指標×裝置', 'E-05｜', Y), dl = Object.keys(dev).sort(function (a, b) { return dev[b].d - dev[a].d; }).slice(0, 8);
    var res = d55Sub(X, '指標×殘存', 'E-10｜', Y), RN = { KEEP: '仍存在（續留）', RESOLVED: '已解決', REFERRED: '已轉介', DECLINED: '病人拒絕', NOTPROB: '確認非問題', SKIP: '本次未處理' }, rc = {}; Object.keys(res).forEach(function (k) { rc[k] = res[k].n; });
    var focus = [];
    low.slice(0, 3).forEach(function (k) { if (items[k].d >= 20) focus.push('教回項目「' + (nm[k] || k) + '」首次答對 ' + d55Pct(items[k].n / items[k].d)); });
    var e8a = d55V(X, '指標', 'E-08', Y), e8b = P ? d55V(X, '指標', 'E-08', P) : null; if (e8b && e8a.d >= 20 && e8b.d >= 20 && e8a.n / e8a.d < e8b.n / e8b.d - 0.1) focus.push('問題確認解決率由 ' + d55Pct(e8b.n / e8b.d) + ' 降到 ' + d55Pct(e8a.n / e8a.d));
    var g = d55V(X, '指標×族群', 'E-12｜65+｜多重', Y); if (g.d >= 20 && g.n / g.d < 0.7) focus.push('65 歲以上多重用藥病人加強溝通 ' + d55Pct(g.n / g.d));
    var f25 = d55V(X, '指標', 'E-25', Y); if (f25.d >= 20 && f25.n / f25.d < 0.05) focus.push('完整照護僅 ' + d55Pct(f25.n / f25.d) + '：疾病別指標分母不足');
    view.innerHTML = '<div class="card no-print d55ctl"><label>季 <select id="d55q">' + ql.slice().reverse().map(function (x) { return '<option' + (x === q ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select></label> <button type="button" class="btn small ghost" id="d55print">列印評鑑佐證</button> ' + d55Check(d) + '</div>' +
      (q === cq ? '<div class="msg info">本季進行中，與上季比較僅供參考。</div>' : '') + d55Quality(X, Y) +
      d55Card('本季重點', q + (pq ? '｜對照 ' + pq : ''), focus.length ? '<ul>' + focus.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>' : '<div class="msg ok">本季沒有觸發檢討規則</div>') +
      d55Card('評鑑主題：本季佐證', '依病人用藥教育評鑑要求對位；條號待補【未經查證】', '<table class="t39 d55acc"><thead><tr><th>評鑑主題</th><th>指標</th><th>本季</th><th>上季</th></tr></thead><tbody>' + rows + '</tbody></table>', 'd55acc') +
      d55Card('病人理解：首次答對最低的教回項目', '分母 ≥5 才列', low.length ? '<table class="t39"><thead><tr><th>教回項目</th><th>首次答對</th></tr></thead><tbody>' + low.map(function (k) { return '<tr><td>' + esc(nm[k] || k) + '</td><td>' + d55Rate(items[k]) + '</td></tr>'; }).join('') + '</tbody></table>' : '<div class="note">本季逐項教回不足（逐項教回只在完整照護）</div>') +
      d55Card('裝置首次指導通過率', '', dl.length ? '<table class="t39"><tbody>' + dl.map(function (k) { return '<tr><td>' + esc(k) + '</td><td>' + d55Rate(dev[k]) + '</td></tr>'; }).join('') + '</tbody></table>' : '<div class="note">無資料</div>') +
      d55Card('連貫照護', '接手時殘存問題處置；跨藥師接手', d55Bars(rc, function (k) { return RN[k] || k; }) + '<div class="note">跨藥師接手比例：' + d55Rate(d55V(X, '指標', 'E-11', Y)) + '</div>') +
      d55Card('季檢討紀錄（決議與 PDSA）', '', '<button type="button" class="btn small" id="d55qtrOld">開啟季檢討紀錄與連貫性照護明細</button><div id="d55old"></div>');
    $('#d55q', view).addEventListener('change', function (e) { S.d55q = e.target.value; d55Quarter(view, d, X, old); });
    $('#d55print', view).addEventListener('click', function () { document.body.classList.add('d55printacc'); window.print(); setTimeout(function () { document.body.classList.remove('d55printacc'); }, 500); });
    $('#d55qtrOld', view).addEventListener('click', function () { S.d39 = 'QTR'; old($('#d55old', view)); });
  }
  function d55Analysis(view, d, X) {
    var ms = X.months, to = S.d55to && ms.indexOf(S.d55to) >= 0 ? S.d55to : ms[ms.length - 1], fr = S.d55fr && ms.indexOf(S.d55fr) >= 0 ? S.d55fr : ms[Math.max(0, ms.length - 12)];
    var Y = ms.filter(function (m) { return m >= fr && m <= to; });
    var codes = Object.keys(X.M['指標'] || {}).sort();
    var NAME = { 'E-00': '紀錄筆數', 'E-01': '指導人次', 'E-02': '完整紀錄率（舊，已停用）', 'E-03': '藥師查核缺口率', 'E-04': '教回逐項首次答對率', 'E-04Q': '首次教回聽懂率', 'E-05': '裝置首次通過率', 'E-06': '新發現用藥問題', 'E-08': '問題確認解決率', 'E-09': '追蹤到期完成率', 'E-11': '跨藥師接手比例', 'E-12P': '列印用藥清單', 'E-13': '重複交互查核（完整照護）', 'E-13F': '查有重複或交互', 'E-14': '新藥六要素完整說明', 'E-14Q': '新藥件數', 'E-18D': '住院人次', 'E-18N': '住院人次有病房碼', 'E-21': '急症分流', 'E-23': '調劑時核對重複用藥', 'E-25': '完整照護占比', B2: '不當用藥行為發現率', B3: '介入接受率', M2: '多重用藥者首次聽懂率', F3: '電話追蹤 7 日內完成率' };
    var tb = '<table class="t39" id="d55all"><thead><tr><th>代碼</th><th>指標</th><th>分子</th><th>分母</th><th>比率</th></tr></thead><tbody>' + codes.map(function (c) { var o = d55V(X, '指標', c, Y); return '<tr><td>' + esc(c) + '</td><td>' + esc(NAME[c] || c) + '</td><td>' + o.n + '</td><td>' + (o.d || '') + '</td><td>' + (o.d ? d55Rate(o) : '') + '</td></tr>'; }).join('') + '</tbody></table>';
    var GK = [['E-01', '指導人次', '指標×面向'], ['E-04Q', '首次教回聽懂率', '指標×面向'], ['E-04', '教回逐項首次答對率', '指標×面向'], ['E-08', '問題確認解決率', '指標×面向'], ['E-25', '完整照護占比', '指標×面向']];
    var gk = S.d55g || 'E-04Q', dims = [['面向', '指標×面向', gk + '｜'], ['病人來源', '指標×來源', 'E-01｜'], ['病房', '指標×病房', 'E-01｜'], ['科別', '指標×科別', 'E-01｜'], ['情境', '指標×情境', 'E-22｜']];
    var grp = dims.map(function (z) { var s = d55Sub(X, z[1], z[2], Y), ks = Object.keys(s).sort(function (a, b) { return (s[b].d || s[b].n) - (s[a].d || s[a].n); }).slice(0, 15); if (!ks.length) return ''; var rate = z[0] === '面向' && gk !== 'E-01';
      return '<h4>' + esc(z[0]) + (rate ? '' : '（人次）') + '</h4><table class="t39"><tbody>' + ks.map(function (k) { return '<tr><td>' + esc(z[0] === '面向' ? (d.packs[k] && d.packs[k].name || k) : z[0] === '病人來源' ? (D55_SRC[k] || k) : z[0] === '情境' ? (D55_SCN[k] || k) : k) + '</td><td>' + (rate ? d55Rate(s[k]) : s[k].n) + '</td></tr>'; }).join('') + '</tbody></table>'; }).join('');
    var opt = function (id, v) { return '<select id="' + id + '">' + ms.map(function (m) { return '<option' + (m === v ? ' selected' : '') + '>' + m + '</option>'; }).join('') + '</select>'; };
    view.innerHTML = '<div class="card no-print d55ctl"><label>起 ' + opt('d55fr', fr) + '</label> <label>迄 ' + opt('d55to', to) + '</label> <button type="button" class="btn small ghost" id="d55csv">匯出 CSV</button></div>' + d55Quality(X, Y) +
      d55Card('指導人次長期趨勢', '全部月份', d55Line(X, 'E-01', ms, '指導人次全期')) +
      d55Card('分組比較', fr + '～' + to, '<label>指標 <select id="d55g">' + GK.map(function (g) { return '<option value="' + g[0] + '"' + (g[0] === gk ? ' selected' : '') + '>' + g[1] + '</option>'; }).join('') + '</select></label>' + (grp || '<div class="note">無資料</div>')) +
      d55Card('完整指標表', fr + '～' + to + '（分子／分母加總）', tb);
    ['d55fr', 'd55to', 'd55g'].forEach(function (id) { $('#' + id, view).addEventListener('change', function (e) { S[id.replace('d55', 'd55')] = e.target.value; if (id === 'd55g') S.d55g = e.target.value; else S[id] = e.target.value; d55Analysis(view, d, X); }); });
    $('#d55csv', view).addEventListener('click', function () {
      var lines = [['代碼', '指標', '分子', '分母', '期間']].concat(codes.map(function (c) { var o = d55V(X, '指標', c, Y); return [c, NAME[c] || c, o.n, o.d || '', fr + '~' + to]; }));
      var blob = new Blob(['﻿' + lines.map(function (r) { return r.map(function (x) { return '"' + String(x).replace(/"/g, '""') + '"'; }).join(','); }).join('\n')], { type: 'text/csv' });
      var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = '全人用藥教育指標_' + fr + '_' + to + '.csv'; a.click();
    });
  }
  function d55Disease(view, d, X, old) {
    var pk0 = Object.keys(d.packs).filter(function (k) { return d.packs[k].type === '疾病面向' && /上線|可記錄/.test(d.packs[k].status || ''); }).sort(function (a, b) { return (d.packs[a].order || 999) - (d.packs[b].order || 999); });
    var pk = S.d55p && pk0.indexOf(S.d55p) >= 0 ? S.d55p : pk0[0]; if (!pk) { view.innerHTML = '<div class="empty">無疾病面向</div>'; return; }
    var p = d.packs[pk], now = today().slice(0, 7), qs = {}; X.months.forEach(function (m) { qs[d55Q(m)] = 1; }); var ql = Object.keys(qs).sort().slice(-8), q = ql.filter(function (x) { return x < d55Q(now); }).pop() || ql[ql.length - 1];
    var Y = q ? d55QMonths(q) : [], k3 = pk === 'PAIN' ? 'K4' : 'K3';
    var main = [['病人能力：逐項教回首次答對', '指標×面向', 'E-04｜' + pk], ['過程：K1 藥師關鍵任務', '指標×疾病', 'K1｜' + pk], ['結果：' + k3 + (pk === 'PAIN' ? ' 疼痛改善 ≥2 分' : ' 追蹤結果'), '指標×疾病', k3 + '｜' + pk]];
    var trend = function (dim, key) { return ql.map(function (x) { var o = d55V(X, dim, key, d55QMonths(x)); return o.d ? (o.d < 5 ? o.n + '/' + o.d : d55Pct(o.n / o.d)) : '—'; }); };
    view.innerHTML = '<div class="card no-print d55ctl"><label>疾病 <select id="d55p">' + pk0.map(function (k) { return '<option value="' + k + '"' + (k === pk ? ' selected' : '') + '>' + esc(d.packs[k].name) + '</option>'; }).join('') + '</select></label> <span class="note">' + (q || '') + '｜' + (p.per === '季' ? '低量面向：以季或累計判讀' : '月面向') + (p.pharm === false ? '｜跨職類照護，不列藥師績效' : '') + '</span></div>' +
      '<div class="d55tiles">' + main.map(function (m) { var o = d55V(X, m[1], m[2], Y); return '<div class="d55t"><small>' + esc(m[0]) + '</small><div class="v">' + (o.d ? (o.d < 5 ? o.n + '／' + o.d : d55Pct(o.n / o.d)) : '—') + '</div><div class="note">' + (o.d ? o.n + '／' + o.d : '本季無資料') + '</div></div>'; }).join('') + '</div>' +
      d55Card('近 8 季', '分母 <5 顯示分子／分母', '<table class="t39"><thead><tr><th>指標</th>' + ql.map(function (x) { return '<th>' + x + '</th>'; }).join('') + '</tr></thead><tbody>' +
        [['指導人次', null]].concat(main.map(function (m) { return [m[0], m]; })).concat([['完整照護占比', ['', '指標×面向', 'E-25｜' + pk]], ['查核缺口率（越低越好）', ['', '指標×面向', 'E-03｜' + pk]], ['問題確認解決率', ['', '指標×面向', 'E-08｜' + pk]]]).map(function (r) {
          var vals = r[1] ? trend(r[1][1], r[1][2]) : ql.map(function (x) { return d55V(X, '指標×面向', 'E-01｜' + pk, d55QMonths(x)).n; });
          return '<tr><td>' + esc(r[0]) + '</td>' + vals.map(function (v) { return '<td>' + v + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>' +
        '<div class="note">每月目標人次：' + (p.tgt || '未設定') + '。K1／K3 由照護平台面向月報計算（定義見指標定義分頁）；逐項教回與 K1 只來自完整照護。</div>') +
      d55Card('高齡照護與疾病模組明細', '沿用既有畫面', '<button type="button" class="btn small" id="d55modOld">開啟</button><div id="d55old"></div>');
    $('#d55p', view).addEventListener('change', function (e) { S.d55p = e.target.value; d55Disease(view, d, X, old); });
    $('#d55modOld', view).addEventListener('click', function () { S.d39 = 'MOD'; old($('#d55old', view)); });
  }
  viewDashboard = function (view) {
    var on = S.boot.v55 && S.boot.v55.on && S.boot.v39 && S.boot.v39.on;
    if (!on) return __vd55(view);
    document.body.classList.add('dash-wide');
    var T = [['MON', '本月'], ['QTR', '本季'], ['ANA', '分析'], ['DIS', '疾病'], ['MY', '我的'], ['KB', '改善看板']];
    if (S.boot.user && S.boot.user.learner === 'UGY') T = [['MY', '我的']];
    var V = S.d55v && T.some(function (t) { return t[0] === S.d55v; }) ? S.d55v : (v46Lv() <= 2 ? 'MY' : 'MON');
    view.innerHTML = '<div class="card no-print d55top"><h2>成效儀表板 <span class="note">全人用藥教育（與桃e 同一定義）</span></h2><div class="seg" role="tablist" aria-label="儀表板分頁" id="d55tabs">' +
      T.map(function (x) { return '<button type="button" role="tab" data-d55="' + x[0] + '" aria-selected="' + (V === x[0]) + '" class="' + (V === x[0] ? 'on' : '') + '">' + x[1] + '</button>'; }).join('') + '</div><div class="note" id="d55foot"></div></div><div id="d55body"><div class="empty">載入中…</div></div>';
    var body = $('#d55body', view);
    var old = function (box) { var w = document.createElement('div'); w.className = 'd55old'; box.innerHTML = ''; box.appendChild(w); __vd55(w); };
    var paint = function (d, X) {
      $('#d55foot', view).textContent = '最後彙總 ' + String(d.at || '—').slice(0, 16).replace('T', ' ') + '｜已排除測試病歷號｜件數＝分子、分母另列；分母 <5 不算比率，5–19 附 95% CI。';
      if (V === 'MY') { S.d39 = 'MY'; return old(body); }
      if (V === 'KB') { S.d39 = 'KB'; return old(body); }
      if (V === 'MON') return d55Month(body, d, X);
      if (V === 'QTR') return d55Quarter(body, d, X, old);
      if (V === 'ANA') return d55Analysis(body, d, X);
      if (V === 'DIS') return d55Disease(body, d, X, old);
    };
    var load = function () {
      if (V === 'MY' || V === 'KB') return paint({}, null);
      var fresh = S.hce && Date.now() - S.hce.at < 10 * 60 * 1000;
      (fresh ? Promise.resolve(S.hce) : vapi('dashHce', {}).then(function (d) { if (d.ready) S.hce = { at: Date.now(), d: d, X: d55Idx(d) }; return d.ready ? S.hce : null; })).then(function (h) {
        if (!h) { body.innerHTML = '<div class="msg warn">全人用藥教育彙總尚未建立（管理者執行 migrateV55 與 buildHceNow 後產生）。</div>'; return; }
        paint(h.d, h.X);
      }).catch(function (e) { body.innerHTML = '<div class="msg err">' + esc(e.message) + '</div>'; });
    };
    $$('[data-d55]', view).forEach(function (b) { b.addEventListener('click', function () { V = S.d55v = b.getAttribute('data-d55'); $$('[data-d55]', view).forEach(function (x) { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b); }); body.innerHTML = '<div class="empty">載入中…</div>'; load(); }); });
    load();
  };

  /* ---------- v5.5.2：待送出（Outbox）——同仁永不因系統端問題失去或卡住紀錄 ----------
   * 只存在本分頁記憶體（不寫入本機儲存，避免病人資料留在共用電腦）；每 60 秒、恢復連線、重新登入後自動補送。
   * 同一筆沿用原送出識別碼，伺服器判定已寫入者不重寫。內容問題（欄位檢核）不排入，留在表單請藥師補填。 */
  S.outbox = [];
  var OB_RETRY = { LOCKED: 1, BUSY: 1, NET: 1, SERVER: 1, AUTH: 1, CHAIN: 1 };
  function obRetryable(e) { return !!(e && (OB_RETRY[e.code] || e.status >= 500 || e.status === 401 || e.status === 423)); }
  function obWhy(e) { return e.code === 'LOCKED' ? '系統暫停寫入' : e.code === 'BUSY' ? '系統忙碌' : e.code === 'NET' ? '網路中斷' : (e.code === 'AUTH' || e.status === 401) ? '登入逾時' : '伺服器暫時錯誤'; }
  function obAdd(r, f, e) {
    var tail = String(r.mrn || '').slice(-4);
    S.outbox.push({ r: r, f: f, at: Date.now(), tries: 1, why: obWhy(e), tail: tail, err: '' });
    toast('這筆已排入「待送出」（' + obWhy(e) + '）：不需修改任何欄位，系統會自動補送；請勿關閉此分頁。可直接接下一位病人。', 'err');
    obBar(); obArm();
  }
  var obTimer = null, obBusy = false;
  function obArm() { if (!obTimer) obTimer = setInterval(obFlush, 60000); }
  function obFlush() {
    if (obBusy || !S.outbox.length || !S.token) return;
    var item = S.outbox.filter(function (x) { return !x.err; })[0]; // v5.7：需修正的那筆不擋後面的
    if (!item) return;
    obBusy = true;
    var out = function () { S.outbox = S.outbox.filter(function (x) { return x !== item; }); };
    api(item.care ? 'care.save' : 'submit', item.care || { record: item.r }).then(function (res) {
      out(); obBusy = false;
      if (item.care) window.HCP_CARE.saved(item, res);
      else toast('「待送出」已補送成功（末四碼 ' + item.tail + '，紀錄編號 ' + res.recordId + '）' + (res.dup ? '：先前已存檔，未重複寫入' : ''));
      obBar(); if (S.outbox.length) setTimeout(obFlush, 300); else { clearInterval(obTimer); obTimer = null; }
    }, function (e) {
      obBusy = false; item.tries++;
      if (!obRetryable(e)) { item.err = e.message || '內容需修正'; item.why = '需修正'; }
      else { item.why = obWhy(e); if (item.care && item.tries < 6) setTimeout(obFlush, item.tries * 4000); }
      if (item.care) window.HCP_CARE.failed(item);
      obBar(); if (item.err && S.outbox.some(function (x) { return !x.err; })) setTimeout(obFlush, 300);
    });
  }
  /** v5.7：新版記錄頁的存檔。先收下，背景送出；同一識別碼不會重複寫入 */
  function obCare(payload, snap) {
    var it = { care: payload, snap: snap, at: Date.now(), tries: 0, why: '存檔中', tail: String(payload.mrn).slice(-4), err: '' };
    S.outbox.push(it); obBar(); obArm(); obFlush(); return it;
  }
  function obBar() {
    var bar = $('#obBar');
    if (!bar) { bar = document.createElement('div'); bar.id = 'obBar'; bar.className = 'obbar hidden'; bar.setAttribute('role', 'status'); var v = $('#view'); if (v && v.parentNode) v.parentNode.insertBefore(bar, v); else document.body.appendChild(bar); }
    if (!S.outbox.length) { bar.classList.add('hidden'); bar.innerHTML = ''; return; }
    bar.classList.remove('hidden');
    bar.innerHTML = (S.outbox.every(function (x) { return x.care && !x.err && x.tries < 2; }) ? '<b>存檔中 ' + S.outbox.length + ' 筆</b>（可以先照顧下一位；全部存好前請勿關閉此分頁） ' : '<b>待送出 ' + S.outbox.length + ' 筆</b>（系統會自動補送，請勿關閉此分頁） ') +
      '<button type="button" class="btn small" id="obNow">立即重送</button>' +
      '<ul>' + S.outbox.map(function (x, i) { return '<li>末四碼 ' + esc(x.tail) + '｜' + new Date(x.at).toTimeString().slice(0, 5) + '｜' + esc(x.why) + (x.err ? '：' + esc(x.err) + ' <button type="button" class="btn small ghost" data-obfix="' + i + '">' + (x.care ? '打開來改' : '放回表單修正') + '</button>' : '') + '</li>'; }).join('') + '</ul>';
    $('#obNow', bar).addEventListener('click', function () { S.outbox.forEach(function (x) { if (x.err) { x.err = ''; } }); obFlush(); });
    $$('[data-obfix]', bar).forEach(function (b) { b.addEventListener('click', function () {
      var i = +b.getAttribute('data-obfix'), x = S.outbox[i]; if (!x) return;
      if (x.care) { if (window.HCP_CARE.busy()) { toast('先完成或清除目前這位，再打開來改', 'err'); return; } S.outbox.splice(i, 1); obBar(); window.HCP_CARE.reopen(x); go('care'); return; }
      if (draftNode && S.dirty) { toast('目前表單有未送出內容，請先送出或清除後再放回', 'err'); return; }
      S.outbox.splice(i, 1); obBar(); draftNode = x.f; S.dirty = true; go('record');
    }); });
  }
  window.addEventListener('online', function () { setTimeout(obFlush, 2000); });
  window.HCP = { S: S, esc: esc, api: api, toast: toast, ask: ask, modal: modal, go: go, drug: drug, searchDrugs: searchDrugs, MRN_RE: MRN_RE, today: today, ymdAdd: ymdAdd, packName: packName, packLive: packLive, obCare: obCare, lastSource: lastSource, currentView: currentView,
    old: function (mode, o) { S.v46mode = mode; S.prefill46 = mode; startRecord(Object.assign({ entry: '面向' }, o || {}, { __old: true })); },
    oldDraft: function () { return !!(draftNode && S.dirty); }, openDraft: function () { go('record'); }, dropDraft: function () { draftNode = null; S.dirty = false; route(); },
    showCard: showCard, cardHtml: cardHtml, rxItem: RX_ITEM, loadCard: loadCard, s1Watch: s1Watch, card: function (c) { return S.cards[c]; }, NEED: NEED, needOf: needOf, loadQuestions: loadQuestions, showAttachment: showAttachment,
    qCheck: function (q) { var v = (S.boot || {}).v33 || {}; return (q.htags || []).filter(function (t) { return (v.check || {})[t]; }).map(function (t) { return [(v.htags || {})[t] || t, v.check[t]]; }); },
    /** 常見錯誤用法：[哪個病或哪顆藥, 錯在哪, 修正說法, 還沒審定] */
    misuse: function (pk, drugs) { return Promise.all((drugs || []).slice(0, 6).map(function (c) { return loadCard(c).catch(function () { return null; }); })).then(function (cards) {
      var L = [], add = function (n, l, d) { var p = String(l).split('｜'); if (p[0]) L.push([n, p[0], p[1] || '', !!d]); }, pm = (S.boot.packMisuse || {})[pk]; if (pm) pm.lines.slice(0, 5).forEach(function (l) { add(packName(pk), l, pm.draft); });
      cards.forEach(function (c) { if (!c) return; var m = c.fields && c.fields.misuse; if (m) m.text.split('\n').filter(String).slice(0, 3).forEach(function (l) { add(c.brand, l, m.draft); }); if (c.deviceDetail) (c.deviceDetail.misuse || []).slice(0, 3).forEach(function (l) { add(c.brand, l, c.deviceDetail.draft); }); }); return L; }); },
    devVerdict: function (c, r) { var d = drug(c), dv = d && (S.boot.devices || {})[d.device]; return dv ? calcVerdict(dv, { results: r, ctx: [] }, c) : 'NA'; }, devErrors: function (c) { var d = drug(c), dv = d && (S.boot.devices || {})[d.device]; return dv && dv.errors || []; },
    /** 病人自己操作的裝置：適用的步驟（和後端同一套規則）；沒有裝置、未上線或由醫事人員操作就回空的 */
    devSteps: function (c) { var d = drug(c), dv = d && d.device && (S.boot.devices || {})[d.device]; if (!dv || !dv.checklist || devAttr(c).self === 'N') return []; return applicable(dv, c, []).map(function (k) { return { id: k.id, text: k.text, critical: !!k.critical }; }); } }; // v5.7 給 care.js 用
  start();
})();
