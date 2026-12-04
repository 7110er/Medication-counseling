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
      try { var tk = JSON.parse(localStorage.getItem('hcp_tok') || 'null'); if (tk && tk.exp > Date.now() + 120000) onCredential({ credential: tk.t, cached: true }); } catch (e) { /* 無法使用儲存空間時照常登入 */ }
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
    S.token = resp.credential;
    try {
      var p = JSON.parse(atob(S.token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      S.tokenExp = (p.exp || 0) * 1000;
    } catch (e) { S.tokenExp = Date.now() + 3000 * 1000; }
    try { localStorage.setItem('hcp_tok', JSON.stringify({ t: S.token, exp: S.tokenExp })); } catch (e) { /* ignore */ }
    var bc = null; try { bc = JSON.parse(localStorage.getItem('hcp_boot') || 'null'); } catch (e) { bc = null; }
    showLoginMsg(bc ? '驗證中…' : '驗證中…（第一次使用，正在載入藥品與疾病包資料）', 'info');
    api('bootstrap', { rev: bc && bc.rev }).then(function (b) {
      if (b.same && bc) { Object.keys(bc.c).forEach(function (k) { b[k] = bc.c[k]; }); }
      else { var keep = {}; ['packs', 'allPacks', 'codes', 'drugs', 'devices', 'packMisuse', 'devAttrs', 'devCtx', 'units', 'v33'].forEach(function (k) { keep[k] = b[k]; });
        try { localStorage.setItem('hcp_boot', JSON.stringify({ rev: b.rev, c: keep })); } catch (e) { try { localStorage.removeItem('hcp_boot'); } catch (e2) { /* ignore */ } } }
      S.boot = b;
      S.drugIdx = {};
      (b.drugs || []).forEach(function (d) { S.drugIdx[d[0]] = d; });
      $('#login').classList.add('hidden');
      $('#tabs').classList.remove('hidden');
      $('#who').innerHTML = esc(b.user.name || b.user.email) + '<br>' + esc(b.user.role) + '｜' + esc(b.user.level) + ' <button type="button" class="linkbtn who-out" id="logout">登出</button>';
      $('#logout').addEventListener('click', function () {
        if (S.dirty && !window.__outOk) { ask('有未送出的紀錄，仍要登出？', '登出').then(function (y) { if (y) { window.__outOk = true; $('#logout').click(); } }); return; }
        try { localStorage.removeItem('hcp_tok'); } catch (e) { /* ignore */ }
        try { google.accounts.id.disableAutoSelect(); } catch (e) { /* ignore */ }
        S.dirty = false; location.hash = ''; location.reload();
      });
      if (b.settings.locked) toast('系統維護中：目前無法新增或修改紀錄', 'err');
      route();
      if (!PERF.boot && window.performance) PERF.boot = performance.now();
      if (currentView() !== 'home') refreshTaskBadge(); // 首頁已一次取回待辦
    }).catch(function (e) { showLoginMsg(e.message, 'err'); S.token = null; try { localStorage.removeItem('hcp_tok'); } catch (e2) { /* ignore */ } });
  }
  function showLoginMsg(t, kind) { $('#loginMsg').innerHTML = '<div class="msg ' + (kind || 'info') + '">' + esc(t) + '</div>'; }
  function needRelogin(msg) {
    S.token = null;
    try { localStorage.removeItem('hcp_tok'); } catch (e) { /* ignore */ }
    $('#login').classList.remove('hidden');
    $('#tabs').classList.add('hidden');
    $('#view').classList.add('hidden');
    showLoginMsg(msg || '登入已逾時，請重新登入（未送出資料已保留在本頁記憶體）', 'err');
    if (window.google) google.accounts.id.prompt();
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
    if (S.token && S.tokenExp && Date.now() > S.tokenExp - 30000) {
      needRelogin();
      return Promise.reject(new Error('登入已逾時，請重新登入'));
    }
    return fetch(S.cfg.apiUrl, {
      method: 'POST', redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: action, idToken: S.token, payload: payload || {} })
    }).then(function (r) { return r.json(); }).then(function (j) {
      if (j.ok) { $('#view').classList.remove('hidden'); return j.data; }
      if (j.status === 401) needRelogin(j.error && j.error.message);
      var err = new Error((j.error && j.error.message) || '發生錯誤');
      err.status = j.status;
      throw err;
    }, function () { throw new Error('網路連線失敗，請稍後再試'); });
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
  function whoTxt(x) { return esc(x.where || ('末四碼 ' + (x.last4 || '—'))); }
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
  function ask(text, okText) {
    return new Promise(function (res) {
      var bar = document.createElement('div');
      bar.className = 'askbar'; bar.setAttribute('role', 'alertdialog'); bar.setAttribute('aria-label', text);
      bar.innerHTML = '<span>' + esc(text) + '</span><button type="button" class="btn small" data-a="1">' + esc(okText || '確定') + '</button><button type="button" class="btn small ghost" data-a="0">取消</button>';
      document.body.appendChild(bar);
      bar.querySelector('[data-a="1"]').focus();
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
  window.addEventListener('beforeunload', function (e) { if (S.dirty) { e.preventDefault(); e.returnValue = ''; } });
  function currentView() { return (location.hash || '#home').slice(1); }
  var draftNode = null;
  function go(v) { if (currentView() === v) route(); else location.hash = '#' + v; }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('nav.tabs a[data-v]');
    if (a && a.getAttribute('data-v') === currentView()) { e.preventDefault(); route(); } // 點目前分頁也重整
  });
  function route() {
    if (!S.boot) return;
    S.gen++;
    var v = currentView();
    $$('nav.tabs a').forEach(function (a) { a.classList.toggle('on', a.getAttribute('data-v') === v); });
    // v2.5 U12：有未送出的草稿時，「新增紀錄」分頁顯示提示點
    var ra = $('nav.tabs a[data-v=record]');
    if (ra) { ra.classList.toggle('draft', !!(draftNode && S.dirty) && v !== 'record'); ra.title = ra.classList.contains('draft') ? '有未送出的紀錄草稿' : ''; }
    document.body.classList.remove('dash-wide');
    var view = $('#view');
    if (draftNode && draftNode.parentNode) view.removeChild(draftNode);
    view.innerHTML = '';
    window.scrollTo(0, 0);
    if (v === 'home') return viewHome(view);
    if (v === 'record') return viewRecord(view);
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
  function modal(html) {
    var wrap = document.createElement('div');
    wrap.className = 'modal';
    wrap.setAttribute('role', 'dialog');
    wrap.innerHTML = '<div class="box"><div class="mbody">' + html + '</div><div class="actions-bar no-print"><button type="button" class="btn ghost" data-close>關閉</button></div></div>';
    document.body.appendChild(wrap);
    var close = function () { wrap.remove(); document.removeEventListener('keydown', onKey); };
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
  var WARD_IN = { IPD: 1, DC: 1 }, WARD_OUT = { OPD: 1, ER: 1 };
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
    $('#wardList', f).innerHTML = (inpt ? u.wards : u.depts).map(function (x) { return '<option value="' + esc(x) + '">'; }).join('');
    var p = wardParse(inp.value), h = $('#wardHint', f);
    if (!inp.value.trim()) h.textContent = inpt ? '床號只用來辨識病房，不會保存。科別可省略。' : '門急診不需病房碼。';
    else if (inpt) h.textContent = p.w ? '將記為：病房 ' + p.w + (p.d ? '｜科別 ' + p.d : '｜科別未填') : '無法辨識病房碼，將歸「未填病房碼」；請改為如 8B、ICU1、10A。';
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
    (S.boot.drugs || []).forEach(function (d) {
      var code = d[0].toLowerCase(), brand = d[1].toLowerCase(), ing = d[2].toLowerCase(), bs = d[5].toLowerCase(), gs = d[6].toLowerCase();
      var s = 0;
      if (code === q || bs === q || gs === q) s = 100;
      else if (brand.indexOf(q) === 0) s = 80;
      else if (code.indexOf(q) === 0 || (bs && bs.indexOf(q) === 0) || (gs && gs.indexOf(q) === 0)) s = 70;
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
    if (S.cards[code]) return Promise.resolve(S.cards[code]);
    return api('drug', { code: code }).then(function (c) { S.cards[code] = c; return c; });
  }
  var FIELD_LABEL = [['purpose', '作用'], ['how', '怎麼用'], ['missed', '忘記用'], ['ae', '常見副作用'], ['monitor', '需要監測'],
    ['seek', '何時停藥或就醫'], ['interact', '併用注意'], ['store', '保存'], ['redflags', '紅旗警訊'], ['misuse', '常見不當用藥行為與修正']];
  function cardHtml(c) {
    var fields = FIELD_LABEL.filter(function (f) { return c.fields[f[0]]; }).map(function (f) {
      var x = c.fields[f[0]];
      return '<div class="cf"><div class="cfh">' + esc(f[1]) + ' <span class="note">（' + esc(x.layer) + '）</span>' +
        (x.draft ? ' <span class="tag">尚未審定，僅供參考</span>' : '') + '</div><div class="pre">' + esc(x.text) + '</div></div>';
    }).join('');
    var dv = c.deviceDetail;
    var dvHtml = dv ? '<div class="cf"><div class="cfh">' + esc(dv.name) + ' 標準步驟' + (dv.draft ? ' <span class="tag">尚未審定，僅供參考</span>' : '') + '</div><ol>' +
      dv.steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>' +
      (c.diff && c.diff !== '無' ? '<div class="msg info">此品項與標準步驟差異：' + esc(c.diff) + '</div>' : '') + '</div>' : '';
    var packs = (c.packs || []).map(function (m) {
      return '<span class="tag' + (m.role === '應避免' ? ' bad' : '') + '"' + (m.condition ? ' title="' + esc(m.condition) + '"' : '') + '>' + esc(m.name) + '・' + esc(m.role) + (m.confirmed ? '' : '（未確認）') + '</span>';
    }).join(' ');
    var conds = (c.packs || []).filter(function (m) { return m.condition; }).map(function (m) { return '<li><b>' + esc(m.name) + '</b>：' + esc(m.condition) + '</li>'; }).join('');
    // v2.5.1（裁決 S7）：上層類別（處置代碼類別、ATC7、ATC4、劑型）預設全部展開，另標示「非本品專屬」
    var own = { '品項': 1, '繼承品項': 1, '裝置類型': 1 };
    var staffOne = function (x) { return '<div class="cfh">' + esc(x.layer) + (x.draft ? ' <span class="tag">尚未審定</span>' : '') + '</div><div class="pre">' + esc(x.text) + '</div>'; };
    var upper = (c.staff || []).filter(function (x) { return !own[x.layer]; });
    var staff = (c.staff || []).filter(function (x) { return own[x.layer]; }).map(staffOne).join('') +
      (upper.length ? '<details class="upper" open><summary>上層類別要點（非本品專屬，' + upper.length + ' 則）</summary>' + upper.map(staffOne).join('') + '</details>' : '');
    var staffBox = (staff || conds || c.dataIssue) ? '<details class="staffbox" open><summary>人員核對要點（不給病人）</summary>' +
      (c.dataIssue ? '<div class="msg warn">藥品手冊資料疑義：' + esc(c.dataIssue) + '</div>' : '') + staff +
      (conds ? '<div class="cfh">面向對照條件</div><ul class="hint">' + conds + '</ul>' : '') + '</details>' : '';
    var tb = c.teachback ? '<div class="msg info">回教問句：' + esc(c.teachback) + '</div>' : '';
    return '<h2>' + esc(c.brand) + ' <span class="note">' + esc(c.code) + '</span></h2><div class="note">' + esc(c.ing) + '｜' + esc(c.atc) + '</div>' +
      (packs ? '<div class="packs">' + packs + '</div>' : '') +
      (!c.active ? '<div class="msg err">此品項已於藥品手冊停用</div>' : '') + staffBox + tb +
      (fields || dvHtml ? dvHtml + fields : '<div class="msg info">此品項尚無已審定內容。請依仿單與醫囑說明，並可於控制台補寫。</div>') +
      '<p class="note">內容依藥品類別（ATC）沿用；尚未審定的內容僅供人員參考，不會出現在病人版摘要。本平台不做交互作用檢查。</p>';
  }
  function showCard(code) {
    var m = modal('<div class="empty">載入用藥重點…</div>');
    loadCard(code).then(function (c) { m.body.innerHTML = cardHtml(c); }).catch(function (e) { m.body.innerHTML = '<div class="msg err">' + esc(e.message) + '</div>'; });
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
    view.innerHTML = statusBar(b) +
      '<div class="card hero"><label class="f" for="hq">輸入病歷號、藥名、成分、院內藥品代碼或疾病，按 Enter 開始</label>' +
      '<div class="inline"><input type="search" id="hq" autocomplete="off" spellcheck="false" placeholder="例：A1234567、Symbicort、metformin、糖尿病">' +
      '<button type="button" class="btn ghost" id="hfree">不選藥直接記錄</button></div>' +
      '<div id="hqres"></div><div id="hfreq" class="quick"></div></div>' +
      '<div class="card"><h2>今日要做</h2><div id="htasks" class="sk"><div class="skel"></div><div class="skel"></div></div></div>' +
      '<div class="card"><h2>近 7 日我照護的病人</h2><div id="hrecent" class="sk"><div class="skel"></div><div class="skel"></div></div></div>' +
      '<div class="card"><h2>本月我的成效</h2><div id="hmonth" class="sk"><div class="skel"></div></div></div>' +
      '<div class="status note" id="hstatus">資料更新至 ' + esc(hh.lastRun || '尚未彙總') + '（已排除測試病歷號）' + (b.settings.showDrafts ? '｜<span class="tag">人員端顯示尚未審定內容</span>' : '') +
      '｜本平台不做交互作用檢查，個別處方審查請用醫令系統<span class="ver">版本 ' + esc(b.settings.version) + '</span></div>';
    var q = $('#hq');
    q.focus();
    $('#hfree').addEventListener('click', function () { startRecord({ entry: '面向' }); });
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
      $('#hrecent').innerHTML = h.recent.length ? h.recent.map(function (r, i) {
        return '<div class="dres' + (i >= 5 ? ' more hidden' : '') + '"><div class="dmain"><b>' + whoTxt(r) + '</b>' + (r.test ? ' <span class="tag">測試</span>' : '') + '　' + esc(r.packName) + ' <span class="note">' + esc(r.time) + '</span>' +
          (r.drugs.length ? '<div class="note">' + esc(r.drugs.map(function (d) { return d.brand; }).join('、')) + '</div>' : '') + '</div>' +
          '<button type="button" class="btn small ghost" data-sum="' + esc(r.recordId) + '">摘要</button>' +
          (r.drugs.length ? '<button type="button" class="btn small" data-again="' + esc(r.recordId) + '">同藥再指導</button>' : '') + '</div>';
      }).join('') + (h.recent.length > 5 ? '<div class="actions-bar left"><button type="button" class="btn small ghost" id="hrecentMore">顯示全部 ' + h.recent.length + ' 位</button></div>' : '') : '<div class="empty">近 7 日沒有紀錄</div>';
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
      var items = t.followups.filter(function (f) { return f.due <= today(); }).map(function (f) { return taskItemHtml('fu', f); })
        .concat(t.referrals.map(function (x) { return taskItemHtml('ref', x); }));
      var td0 = today(), wk0 = ymdAdd(td0, 7);
      var nOver = t.followups.filter(function (f) { return f.overdue || f.due < td0; }).length, nToday = t.followups.filter(function (f) { return !f.overdue && f.due === td0; }).length,
        nWeek = t.followups.filter(function (f) { return f.due > td0 && f.due <= wk0; }).length;
      $('#htasks').className = '';
      $('#htasks').innerHTML = '<a class="kpis tlink" href="#tasks"><div><b class="' + (nOver ? 'overdue' : '') + '">' + nOver + '</b><span>逾期追蹤</span></div><div><b>' + (nToday + t.referrals.length) + '</b><span>今天到期＋待受理轉介</span></div>' +
        '<div><b>' + nWeek + '</b><span>7 天內到期</span></div></a>' + (items.length ? '<ul class="tl">' + items.slice(0, 5).join('') + '</ul>' +
        '<div class="actions-bar"><a class="btn small ghost" href="#tasks">全部待辦（' + items.length + '）</a></div>' : '<div class="empty">今日沒有到期待辦</div>');
    }).catch(function (e) {
      ['#htasks', '#hrecent', '#hmonth', '#hfreq'].forEach(function (id) { var el = $(id); if (el) { el.className = ''; el.innerHTML = '<div class="msg err">' + esc(e.message) + '</div>'; } });
    });
  }
  /** v2.4 U1：空結果說明（查無／資料未匯入） */
  function emptySearchHtml(v) {
    if (!(S.boot.drugs || []).length) return '<div class="msg err">藥品資料尚未匯入，藥品搜尋暫停。請通知管理者（首頁狀態條有修復步驟）。</div>';
    return '<div class="empty">查無「' + esc(v) + '」：請確認拼字、改用成分或院內藥品代碼；病歷號需 4 位以上數字。已停用品項不會出現。</div>';
  }

  function startRecord(pre) {
    pre = pre || {};
    if (draftNode && S.dirty && !pre.__ok) { ask('目前有未送出的紀錄，是否放棄並開始新的紀錄？', '放棄並開始新的').then(function (yes) { if (yes) startRecord(Object.assign({}, pre || {}, { __ok: true })); else go('record'); }); return; }
    if (pre) delete pre.__ok;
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
      '<div data-field="tasks" id="taskWrap" class="hidden"><label class="f">藥師本次完成</label><div class="hint">這次實際做完才點「已完成」；病人沒有用該類藥、或該項與病人無關點「不適用」；時間不夠沒做保持「本次未做」。不適用不計入該項完成率的分母。</div><div class="outs" id="tasks"></div></div>' +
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

      '<details class="card opt" id="optFeedback"><summary><h2>病人回饋與簽名</h2><span class="opt-tag">選填</span><span class="opt-done hidden" id="fbDone"></span>' +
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
      '<div class="note">再點一次已選的分數可取消。</div>' +
      '<label class="f">病人簽名</label><canvas class="sig" id="sig"></canvas>' +
      '<div class="actions-bar"><button type="button" class="btn ghost small" id="sigClear">清除簽名</button></div></details>' +

      '<div class="sticky-submit"><div id="formMsg" aria-live="polite"></div><div class="actions-bar">' +
      '<button type="button" class="btn ghost" id="resetBtn">清空重填</button>' +
      '<button type="submit" class="btn" id="submitBtn">送出紀錄</button></div></div>';
    view.appendChild(f);
    draftNode = f;
    f._drugs = [];
    f._dev = {};
    bindChips(f);
    var sig = setupSignature($('#sig', f));
    $('#optFeedback', f).addEventListener('toggle', function () { if (this.open) sig.fit(); });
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
      if (n === 'packs2') updateAvoid(f);
      if (n === 'behaviors') {
        var any = vals(f, 'behaviors').length > 0;
        $('#ivBox', f).classList.toggle('hidden', !any);
        if (any && !f.needFu.checked) { setFuMode(f, 'VISIT'); $('#fuAuto', f).classList.remove('hidden'); }
      }
      if (n === 'actions' && e.target.value === 'NOACT' && e.target.checked) {
        $$('input[name="actions"]', f).forEach(function (x) { if (x.value !== 'NOACT' && x.checked) { x.checked = false; syncChip(x); } });
      } else if (n === 'actions' && e.target.checked) setChecked(f, 'actions', 'NOACT', false);
    });
    $('#sigClear', f).addEventListener('click', sig.clear);
    $('#resetBtn', f).addEventListener('click', function () {
      ask('確定清空所有欄位？', '清空').then(function (yes) { if (yes) { resetDraft(); route(); } });
    });
    f.addEventListener('submit', function (e) { e.preventDefault(); submitRecord(f, sig); });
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
    var conf = d.packs.filter(function (p) { return p.slice(-1) !== '?' && packLive(p); })[0];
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
    var rf = V.rf.filter(function (x) { return x[1] === 'ALL' || x[1] === code; });
    var l1 = V.l1.filter(function (x) { return x[1] === 'ALL' || x[1] === code; });
    var l0 = V.l0.filter(function (x) { return x[1] === code; });
    var probs = ((f._visit && f._visit.problems) || []);
    box.innerHTML =
      '<div class="v41tri" data-field="triage"><label class="f">急症分流（先問，有任一項先處置）</label><div class="chips">' +
        rf.map(function (x) { return chip('rf', x[0], x[3] + '（' + V.rfAct[x[2]] + '）', ck('rf', x[0])); }).join('') + '</div>' +
        '<div id="v41TriMsg"></div></div>' +
      (l1.length ? '<div class="v41l1" data-field="assess"><label class="f">面向評估（問病人）</label>' + l1.map(function (x) {
        return '<div class="orow" role="radiogroup" aria-label="' + esc(x[2]) + '"><span class="otext">' + esc(x[2]) + '</span><span class="seg3">' +
          v41Opts(x[3]).map(function (o) { return chip('l1_' + x[0], o[0], o[1], ck('l1_' + x[0], o[0]), 'radio'); }).join('') + '</span></div>';
      }).join('') + '<div class="note" id="v41Gina"></div></div>' : '') +
      (l0.length ? '<details class="sub v41l0" open data-field="l0"><summary>藥師查病歷（不問病人）</summary>' + l0.map(function (x) {
        return '<div class="orow" role="radiogroup" aria-label="' + esc(x[2]) + '"><span class="otext">' + esc(x[2]) + ' <span class="note">' + esc(x[3]) + '</span></span><span class="seg3">' +
          ['OK', 'GAP', 'UNK', 'NA'].map(function (v) { return chip('l0_' + x[0], v, V.l0v[v], ck('l0_' + x[0], v), 'radio'); }).join('') + '</span></div>';
      }).join('') + '<div class="hint">選「有缺口」會建立問題並列入下次回診帶出；請依現況回饋醫師。</div></details>' : '') +
      (probs.length ? '<div class="v41prob"><label class="f">此病人未解決的問題（' + probs.length + '）</label>' + probs.map(function (x) {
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
    if (!v41()) { box.innerHTML = ''; return; }
    var atcs = f._drugs.map(function (c) { var d = drug(c); return d ? String(d.atc || '').toUpperCase() : ''; }).filter(String);
    var hit = function (list) { return list.some(function (p) { p = String(p).toUpperCase(); return atcs.some(function (a) { return a.indexOf(p) === 0; }); }); };
    var rows = (S.boot.v41.rules || []).filter(function (r) { return hit(r.atc) && (!r.atc2.length || hit(r.atc2)); });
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
        chip(n, 'Y', '已完成', v === 'Y', 'radio') + chip(n, 'NA', '不適用', v === 'NA', 'radio') + chip(n, '', '本次未做', v === '', 'radio') + '</span>' +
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
      if (a.link) m.body.innerHTML = '<a href="' + esc(a.link) + '" target="_blank" rel="noopener">開啟附件</a>';
      else if (/^image\//.test(a.mime)) m.body.innerHTML = '<img alt="' + esc(a.name) + '" src="data:' + esc(a.mime) + ';base64,' + a.data + '">';
      else m.body.innerHTML = '<a download="' + esc(a.name) + '" href="data:' + esc(a.mime) + ';base64,' + a.data + '">下載 ' + esc(a.name) + '</a>';
    }).catch(function (e) { m.body.innerHTML = '<div class="msg err">' + esc(e.message) + '</div>'; });
  }

  function setupSignature(cv) {
    var ctx = cv.getContext('2d'), drawing = false, used = false;
    var fit = function () {
      var r = cv.getBoundingClientRect();
      if (!r.width) return;
      var dpr = window.devicePixelRatio || 1;
      cv.width = Math.max(r.width, 300) * dpr;
      cv.height = 160 * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.strokeStyle = '#1f2a37';
      used = false;
    };
    setTimeout(fit, 0);
    var pos = function (e) { var r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    cv.addEventListener('pointerdown', function (e) { drawing = true; used = true; var p = pos(e); ctx.beginPath(); ctx.moveTo(p[0], p[1]); cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', function (e) { if (!drawing) return; var p = pos(e); ctx.lineTo(p[0], p[1]); ctx.stroke(); });
    cv.addEventListener('pointerup', function () { drawing = false; });
    return {
      fit: fit,
      clear: function () { ctx.clearRect(0, 0, cv.width, cv.height); used = false; },
      data: function () {
        if (!used) return '';
        var out = document.createElement('canvas');
        out.width = 600; out.height = Math.round(600 * cv.height / cv.width);
        var o = out.getContext('2d'); o.fillStyle = '#fff'; o.fillRect(0, 0, out.width, out.height);
        o.drawImage(cv, 0, 0, out.width, out.height);
        return out.toDataURL('image/jpeg', 0.8);
      }
    };
  }

  function collect(f, sig) { return Object.assign(v38Collect(f, collect0(f, sig)), v41Collect(f)); }
  function collect0(f, sig) {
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
      refRoles: vals(f, 'refRoles'), s1: radio(f, 's1'), s2: radio(f, 's2'), s3: radio(f, 's3'), satScale: 'V3_1-10', signature: sig.data(),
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
    if (!r.actions.length) add('actions', '行動計畫');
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

  function submitRecord(f, sig) {
    var r = collect(f, sig);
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
      toast('已存檔（紀錄編號 ' + res.recordId + '）' + (vs.length ? '：' + vs.join('、') : ''));
      showSummary(res.summary, res.recordId);
      go('home');
    }).catch(function (e) {
      unlock();
      msg.innerHTML = '<div class="msg err">未存檔：' + esc(e.message) + '（內容已保留，可修正後重送）</div>';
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
      var grp = function (f) { return (f.overdue || f.due < td) ? 'over' : f.due === td ? 'today' : f.due <= wk ? 'week' : 'later'; };
      var G = [['over', '逾期'], ['today', '今天到期'], ['week', '7 天內到期'], ['later', '之後到期']];
      var total = t.followups.length + t.referrals.length, openAll = total <= 3;
      var fus = t.followups.slice().sort(function (x, y) { return x.due < y.due ? -1 : x.due > y.due ? 1 : 0; });
      var fuItem = function (f) {
        return '<details class="task"' + (openAll ? ' open' : '') + '><summary><b>' + esc(f.packName) + '</b>　' + whoTxt(f) +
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
      var refs = t.referrals.slice().sort(function (x, y) { return y.days - x.days; });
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
      view.innerHTML =
        '<div class="card" id="fuCard"><h2>追蹤（<span id="fuN">' + t.followups.length + '</span>）</h2>' + (t.followups.length ? fuHtml : '<div class="empty">沒有待辦追蹤</div>') + '</div>' +
        '<div class="card" id="refCard"><h2>轉介給我的職類（<span id="refN">' + t.referrals.length + '</span>）</h2>' + (t.referrals.length ? refHtml : '<div class="empty">沒有待受理轉介</div>') + '</div>' +
        reviewHtml(t.reviews || {}, ctxHtml);
      bindChips(view);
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
          var btn = f.querySelector('button:not([type=button])');
          btn.disabled = true; btn.textContent = '寫入中…';
          var yn = {};
          $$('.orow input[type=radio]:checked', f).forEach(function (x) { if (x.value) yn[x.name.slice(2)] = x.value; });
          api('followup', { id: f.getAttribute('data-fu'), result: f.result.value, outcomesYN: yn, note: f.note.value, noteCode: f.noteCode ? f.noteCode.value : '', persist: persist,
            probStatus: f.probStatus ? f.probStatus.value : '', v38: !!S.boot.v38, keyValue: f.keyValue ? f.keyValue.value.trim() : '' })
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
        chip(n, 'Y', '有', false, 'radio') + chip(n, 'N', '沒有', false, 'radio') + chip(n, '', '沒問', true, 'radio') + '</span></div>';
    };
    var pos = list.filter(function (o) { return !o.reverse; }), neg = list.filter(function (o) { return o.reverse; });
    return (pos.length ? '<div class="outs">' + pos.map(row).join('') + '</div>' : '') +
      (neg.length ? '<div class="group-label">追蹤期間有沒有發生下列情形（選「有」＝需要處理）</div><div class="outs negs">' + neg.map(row).join('') + '</div>' : '');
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
    ev.innerHTML = '<label class="f">本次用藥行為評估 <span class="req">*</span></label><div class="chips">' + chip('behEval', 'FOUND', '有發現', false, 'radio') + chip('behEval', 'NONE', '評估後未發現', false, 'radio') + chip('behEval', 'NA', '本次未評估', false, 'radio') + '</div>';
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
    sc.insertAdjacentHTML('beforeend', '<div class="note">每題選「無／有／未評估」；選「有」再勾細項。<span id="scrReq" class="req hidden">本次必填（≥65 歲、住院、出院前或含高警訊藥品）</span></div><div data-field="screen" id="scrRows"></div>' +
      '<div id="siBox" class="msg err hidden" role="alert"><b>有自殺或自傷想法：</b>請當場評估安全、不讓病人獨處；提供 1925 安心專線（24 小時）；有立即危險撥 119。須在「跨職類需求與轉介」建立轉介（醫師、臨床心理師或社工師）。</div>' +
      '<details class="sub"><summary>其他需求（靈性、價值觀，選填）</summary><div class="chips" id="scrOther"></div><div class="hint">建議轉介社工師或臨床心理師。</div></details><div class="note" id="scrSug"></div>');
    var rows = $('#scrRows', sc);
    Object.keys(V.screen).forEach(function (k) {
      var row = document.createElement('div'); row.className = 'orow';
      row.innerHTML = '<span class="otext">' + esc(V.screen[k][0]) + '</span><span class="seg3">' + chip('scr_' + k, 'N', '無', false, 'radio') + chip('scr_' + k, 'Y', '有', false, 'radio') + chip('scr_' + k, 'U', '未評估', false, 'radio') + '</span>';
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
    return '<div class="card care"><h2>' + esc(h.where || ('末四碼 ' + h.last4)) + '</h2>' +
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
  /** 0–100% 橫條＋目標刻度 */
  function gapBar(rate, target, small) {
    if (rate === null || rate === undefined || rate === '' || small) return '<span aria-hidden="true"></span>';
    return '<span class="gap" aria-hidden="true"><span class="fill" style="width:' + Math.max(0, Math.min(100, rate)) + '%"></span>' +
      (target !== null && target !== undefined ? '<span class="tick" style="left:' + Math.max(0, Math.min(100, target)) + '%"></span>' : '') + '</span>';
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
  function byCodeOf(rows) {
    var by = {}, order = [];
    rows.forEach(function (r) { if (!by[r.code]) { by[r.code] = { code: r.code, name: r.name, type: r.type, m: {} }; order.push(r.code); } by[r.code].m[r.ym] = r; });
    return { by: by, order: order };
  }
  function rateTxt(r) {
    if (!r) return '<span class="note">本月無資料</span>';
    if (r.small) return '<span class="note">人數太少（' + r.den + ' 人），暫不算比率</span>';
    if (r.rate === null && r.median !== null && r.median !== undefined && r.median !== '') return '<b>中位數 ' + r.median + '</b><span class="note">　n＝' + r.den + '</span>';
    if (r.rate === null) return (r.num === null ? '—' : r.num) + (r.den !== null && r.den !== undefined && r.den !== '' ? '<span class="note">／' + r.den + '</span>' : '');
    return '<b>' + r.rate + '%</b><span class="note">　' + r.num + '／' + r.den + '</span>';
  }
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
  function defHtml(code, defs) {
    var d = (defs || {})[code];
    if (!d) return '<div class="note">指標代碼 ' + esc(code) + '</div>';
    var line = function (k, v) { return v ? '<div><b>' + k + '</b>　' + esc(v) + '</div>' : ''; };
    return '<div class="def">' + line('代碼', code) + line('分子', d.num) + line('分母', d.den || '該面向全部新版紀錄') + line('排除', d.exc) +
      line('資料來源', d.src) + line('外部對照', d.ext) + line('說明', d.note) + line('目標值來源', d.targetSrc) + '</div>';
  }
  /** v2.6.1 歷年彙總：含舊系統歸檔紀錄；比率以年度分子／分母加總計算 */
  function yearsTable(years, pk) {
    if (!years || !years.length) return '';
    var minN = S.boot.settings.minN || 10;
    var r = function (o) { return !o || !o.den ? '<td class="num">—</td>' : o.den < minN ? '<td class="num small-n" title="n＝' + o.den + '">n' + o.den + '</td>' :
      '<td class="num">' + (Math.round(o.num / o.den * 1000) / 10) + '%<span class="note">　' + o.num + '／' + o.den + '</span></td>'; };
    var hist = pk !== 'ALL' && !(S.boot.allPacks || []).some(function (x) { return x.code === pk; });
    return '<details class="card sub" open><summary><h2>歷年彙總（含舊系統歸檔紀錄）</h2></summary>' +
      '<div class="note">舊系統（2026-11 正式切換前）只有面向、問題分類、發現問題、跨職類需求、病人來源與滿意度；教回、追蹤等指標僅新版紀錄有值。滿意度三種量表題目不同，分欄呈現不混算。' + (hist ? '本面向已停用，僅保留歷史統計。' : '') + '</div>' +
      '<div class="tablewrap"><table class="t"><thead><tr><th>年</th><th>有紀錄月數</th><th>人次</th><th>問題發現率</th><th>跨職類需求提出率</th><th>教回完全（新版）</th><th>舊版滿意度 9–10 分</th><th>V2 滿意度 ≥4 分</th><th>V3 滿意度 9–10 分</th></tr></thead><tbody>' +
      years.slice().reverse().map(function (y) {
        return '<tr><td>' + esc(y.y) + '</td><td class="num">' + (y.months || 0) + '</td><td class="num">' + ((y.n || {}).num || 0) + '</td>' + r(y.issue) + r(y.needs) + r(y.tb) + r(y.satV1) + r(y.satV2) + r(y.satV3) + '</tr>';
      }).join('') + '</tbody></table></div></details>';
  }
  /** 指標列：依類型分組；每列可展開定義 */
  function indicatorList(rows, ym, defs, pk) {
    var B = byCodeOf(rows), m12 = m12Of(ym);
    var types = ['結果', '過程', '平衡', '結構'];
    var isSmall = function (c) { var cur = B.by[c].m[ym]; return !cur || cur.small; };
    var item = function (c) {
      var x = B.by[c], cur = x.m[ym], prev = x.m[ymShift(ym, -1)];
      var extra = cur && cur.rate !== null && cur.median !== null && cur.median !== undefined && cur.median !== '' ? '<span class="note">　中位數 ' + cur.median + (cur.mean !== null && cur.mean !== undefined && cur.mean !== '' ? '／平均 ' + cur.mean : '') + '</span>' : '';
      return '<details class="ind"><summary><span class="iname">' + esc(x.name) + '</span><span class="ival">' + rateTxt(cur) + extra + '</span>' +
        gapBar(cur && cur.rate, cur && cur.target, cur && cur.small) + '<span class="itr">' + deltaTxt(cur, prev) +
        spark(m12.map(function (m) { var r = x.m[m]; return r && r.rate !== null && !r.small ? r.rate : null; }), cur ? cur.target : null) + '</span></summary>' + defHtml(c, defs) + '</details>';
    };
    if (!B.order.length) {
      // v2.6.0：無資料時仍列出本面向已定義指標（含定義），讓使用者知道會追蹤什麼
      var dk = Object.keys(defs || {}).filter(function (c) { return pk && defs[c].pack === pk && defs[c].name; }).sort();
      return '<div class="empty">所選期間無資料</div>' + (dk.length ? '<div class="ilist">' + dk.map(function (c) {
        return '<details class="ind"><summary><span class="iname">' + esc(defs[c].name) + '</span><span class="ival"><span class="small-n">本期無資料</span></span></summary>' + defHtml(c, defs) + '</details>'; }).join('') + '</div>' : '');
    }
    var big = B.order.filter(function (c) { return !isSmall(c); }), small = B.order.filter(isSmall);
    var out = types.map(function (t) {
      var list = big.filter(function (c) { return B.by[c].type === t; });
      return list.length ? '<h3 class="itype">' + t + '指標</h3><div class="ilist">' + list.map(item).join('') + '</div>' : '';
    }).join('');
    return (out || '<div class="empty">本月所有指標樣本不足（分母低於 ' + S.boot.settings.minN + '）</div>') +
      (small.length ? '<details class="sub"><summary>樣本不足或本月無資料（' + small.length + '）</summary><div class="ilist">' + small.map(item).join('') + '</div></details>' : '');
  }
  function csvDownload(name, rows) {
    var q = function (v) { v = v === null || v === undefined ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var head = ['年月', '指標代碼', '指標名稱', '類型', '分子', '分母', '比率', '樣本不足', '目標值'];
    var body = rows.map(function (r) { return [r.ym, r.code, r.name, r.type, r.num, r.den, r.rate, r.small ? 'Y' : '', r.target].map(q).join(','); });
    var blob = new Blob(['﻿' + [head.join(',')].concat(body).join('\n')], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  /* ---------- v2.7：管制圖、改善看板、學習歷程、資料品質（數字一律讀後端彙總表，兩站同源） ---------- */
  var SPC_BASE_TXT = { r24: '近 24 個月', all: '全部月份', first24: '最初 24 個月' };
  function spcGroup(rows) {
    var by = {}, order = [];
    rows.forEach(function (r) { if (!by[r.code]) { by[r.code] = { code: r.code, name: r.name, type: r.type, dir: r.dir, pts: [] }; order.push(r.code); } by[r.code].pts.push(r); });
    order.forEach(function (c) { by[c].pts.sort(function (a, b) { return a.ym < b.ym ? -1 : 1; }); var l = by[c].pts[by[c].pts.length - 1]; by[c].st = l.st; by[c].cls = l.cls; });
    return { by: by, order: order };
  }
  function spcFmt(type, v) { return v === null || v === undefined ? '—' : type === 'u' ? String(Math.round(v * 10) / 10) : (Math.round(v * 1000) / 10) + '%'; }
  /** SPC 圖：每點界限（p 圖隨分母變動）、各階段中心線分開畫、訊號點紅色、當月未完空心 */
  function spcChart(s, months) {
    var P = s.pts.slice(-(months || 24)); if (!P.length) return '<div class="note">無資料</div>';
    var w = 640, h = 190, L = 44, R = 10, T = 10, B = 26;
    var vals = []; P.forEach(function (p) { [p.v, p.ucl, p.lcl, p.cl].forEach(function (v) { if (v !== null && v !== undefined) vals.push(v); }); });
    if (!vals.length) return '<div class="note">無可畫數值</div>';
    var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
    if (s.type === 'p') { lo = Math.max(0, lo - 0.03); hi = Math.min(1, hi + 0.03); } else { lo = Math.max(0, lo - 1); hi = hi + 1; }
    if (hi - lo < 1e-6) hi = lo + 1;
    var n = P.length, X = function (i) { return L + (n === 1 ? (w - L - R) / 2 : i / (n - 1) * (w - L - R)); }, Y = function (v) { return T + (1 - (v - lo) / (hi - lo)) * (h - T - B); };
    var path = function (key) { var d = ''; P.forEach(function (p, i) { var v = p[key]; if (v === null || v === undefined) { d += ' '; return; } d += (d && d.slice(-1) !== ' ' && P[i - 1] && P[i - 1].phase === p.phase ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(v).toFixed(1); }); return d.replace(/ +/g, ' ').trim(); };
    var g = '';
    [0, 0.5, 1].forEach(function (f) { var v = lo + (hi - lo) * f; g += '<line class="spc-grid" x1="' + L + '" x2="' + (w - R) + '" y1="' + Y(v).toFixed(1) + '" y2="' + Y(v).toFixed(1) + '"/><text class="spc-ax" x="' + (L - 4) + '" y="' + (Y(v) + 4).toFixed(1) + '" text-anchor="end">' + esc(spcFmt(s.type, v)) + '</text>'; });
    P.forEach(function (p, i) { if (i > 0 && P[i - 1].phase !== p.phase) g += '<line class="spc-cut" x1="' + ((X(i) + X(i - 1)) / 2).toFixed(1) + '" x2="' + ((X(i) + X(i - 1)) / 2).toFixed(1) + '" y1="' + T + '" y2="' + (h - B) + '"/><text class="spc-ax" x="' + ((X(i) + X(i - 1)) / 2 + 3).toFixed(1) + '" y="' + (T + 10) + '">' + esc(p.phase) + '</text>'; });
    g += '<path class="spc-cl" d="' + path('cl') + '"/><path class="spc-lim" d="' + path('ucl') + '"/><path class="spc-lim" d="' + path('lcl') + '"/><path class="spc-line" d="' + path('v') + '"/>';
    P.forEach(function (p, i) {
      if (p.v === null) return;
      var cls = p.sig ? 'sig' : p.part ? 'part' : '';
      g += '<circle class="spc-pt ' + cls + '" cx="' + X(i).toFixed(1) + '" cy="' + Y(p.v).toFixed(1) + '" r="3.2"><title>' + esc(p.ym + '　' + spcFmt(s.type, p.v) + (s.type === 'p' ? '（' + p.x + '／' + p.n + '）' : '') + (p.sig ? '　訊號：' + p.sig : '') + (p.part ? '　當月未完' : '')) + '</title></circle>';
    });
    var step = Math.max(1, Math.ceil(n / 8));
    P.forEach(function (p, i) { if (i % step === 0 || i === n - 1) g += '<text class="spc-ax" x="' + X(i).toFixed(1) + '" y="' + (h - 8) + '" text-anchor="middle">' + esc(p.ym.slice(2)) + '</text>'; });
    var last = P[n - 1];
    var label = s.name + '：' + P.map(function (p) { return p.ym + ' ' + spcFmt(s.type, p.v) + (p.sig ? '（訊號）' : ''); }).join('、');
    return '<svg class="spcsvg" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="' + esc(label) + '">' + g + '</svg>' +
      '<div class="note">中心線 ' + spcFmt(s.type, last.cl) + (last.from ? '（基線 ' + esc(last.from) + '～' + esc(last.to) + '，' + last.bn + ' 個月）' : '') + '；虛線＝管制上下限（3σ）；紅點＝特殊原因訊號；空心點＝當月未完（不納入界限）。</div>';
  }
  function spcPanel(rows, base, fixed) {
    var G = spcGroup(rows);
    if (!G.order.length) return '<div class="card"><h2>統計製程管制（SPC）</h2><div class="empty">尚無管制圖資料（請確認已執行彙總）</div></div>';
    var cls = { good: 'ok', bad: 'bad', neu: 'warn', stable: '', na: 'muted' };
    return '<div class="card"><h2>統計製程管制（SPC）</h2><div class="row two"><div>' + (fixed ? '<div class="note">基線：近 24 個月（面向層級固定）</div>' : '<label class="f" for="spcBase">基線</label><select id="spcBase">' +
      Object.keys(SPC_BASE_TXT).map(function (k) { return '<option value="' + k + '"' + (k === base ? ' selected' : '') + '>' + SPC_BASE_TXT[k] + '</option>'; }).join('') + '</select>') + '</div>' +
      '<div class="note">' + esc((S.boot.settings.spcCut || '2026-11') + ' 新平台上線為已知特殊原因：前後各自計算管制界限。p 圖＝比率、u 圖＝每月人次。') + '</div></div>' +
      '<div class="spcgrid">' + G.order.map(function (c) {
        var s = G.by[c];
        return '<details class="spc"' + (s.cls === 'bad' || s.cls === 'good' || s.cls === 'neu' ? ' open' : '') + '><summary><span class="iname">' + esc(s.name) + '</span><span class="spcst ' + (cls[s.cls] || '') + '">' + esc(s.st || '—') + '</span></summary>' + spcChart(s, 24) + '</details>';
      }).join('') + '</div></div>';
  }
  /** 19 疾病面向：當月人次 vs 每月目標（目標唯一來源＝疾病包登錄） */
  function targetMatrix(targets, packSummary, ym) {
    if (!targets || !targets.length) return '';
    var n = {}; (packSummary || []).forEach(function (p) { n[p.code] = p.n; });
    return '<div class="card"><h2>疾病面向每月目標（' + esc(ym) + '）</h2><div class="note">目標值由控制台設定；桃e 與本站讀同一份彙總，數字一致。</div>' +
      '<div class="tablewrap"><table class="t"><thead><tr><th>面向</th><th>當月人次</th><th>每月目標</th><th>達成</th><th>目標來源</th></tr></thead><tbody>' +
      targets.map(function (t) {
        var v = n[t.code] || 0, tg = t.target, r = tg ? Math.round(v / tg * 1000) / 10 : null;
        return '<tr><td>' + esc(t.name) + '</td><td class="num">' + v + '</td><td class="num">' + (tg || '<span class="note">未設定</span>') + '</td><td>' + (r === null ? '—' : gapBar(Math.min(100, r), 100) + ' ' + r + '%') + '</td><td class="note">' + esc(t.src || '') + '</td></tr>';
      }).join('') + '</tbody></table></div></div>';
  }
  function checksumLine(ins) { return ins && ins.checksum ? '<div class="note chk">月報核對碼 <code>' + esc(ins.checksum) + '</code>（桃e 顯示相同代碼即代表兩站數字同源一致）</div>' : ''; }
  /** 學習歷程（PGY／UGY）：自到職日累計 */
  function learnerPanel(rows, pid) {
    var mine = rows.filter(function (r) { return r.pid === pid; }).sort(function (a, b) { return a.ym < b.ym ? -1 : 1; });
    if (!mine.length) return '<div class="empty">尚無學習紀錄</div>';
    var who = mine[mine.length - 1], st = (who.start || '').slice(0, 7);
    var cum = mine.filter(function (r) { return !st || r.ym >= st; });
    var t = { n: 0, ep: 0, epO: 0, epI: 0, f1: 0, f1d: 0, f2: 0, f2d: 0, ind: 0, pres: 0, rev: 0, revPend: 0, revDone: 0, beh: 0 }, packs = {};
    cum.forEach(function (r) { Object.keys(t).forEach(function (k) { t[k] += r[k] || 0; }); r.packs.forEach(function (p) { if (p) packs[p] = 1; }); });
    var np = Object.keys(packs).length, isPgy = who.type === 'PGY', goal = 10;
    var r = function (a, b) { return b ? pct(a, b) + '%<span class="note">　' + a + '／' + b + '</span>' : '—'; };
    var sup = t.ind + t.pres + t.rev;
    return '<div class="dcards">' +
      '<div class="dcard"><div class="dk">門診病人衛教人次（EPA 3）' + (st ? '（' + esc(who.start.slice(0, 10)) + ' 起）' : '') + '</div><div class="big">' + t.epO + '</div>' +
      (isPgy ? '<div class="ds">參考門檻 ' + goal + ' 例：' + (t.epO >= goal ? '已達' : '尚差 ' + (goal - t.epO) + ' 例') + '（門檻待教學委員會簽核；人次＝同病人同日同面向計 1）</div>' + gapBar(Math.min(100, t.epO / goal * 100), 100) : '<div class="ds">UGY 僅計本人紀錄</div>') + '</div>' +
      '<div class="dcard"><div class="dk">住院／出院前衛教人次（EPA 5 佐證）</div><div class="big">' + t.epI + '</div><div class="ds">全部人次 ' + t.ep + '｜紀錄筆數 ' + t.n + '</div></div>' +
      '<div class="dcard"><div class="dk">首次教回完全理解</div><div class="big">' + (t.f1d ? pct(t.f1, t.f1d) + '%' : '—') + '</div><div class="ds">' + t.f1 + '／' + t.f1d + '　補強後最終 ' + r(t.f2, t.f2d) + '</div></div>' +
      '<div class="dcard"><div class="dk">涵蓋疾病面向</div><div class="big">' + np + '</div><div class="ds">' + esc(Object.keys(packs).join('、')) + '</div></div>' +
      '<div class="dcard"><div class="dk">督導方式</div><div class="big">' + (sup ? pct(t.ind, sup) + '%' : '—') + '</div><div class="ds">獨立 ' + t.ind + '／教師在場 ' + t.pres + '／事後覆核 ' + t.rev + '（獨立占比僅供信任等級參考，非判定）</div></div>' +
      '<div class="dcard"><div class="dk">教師覆核</div><div class="big">' + t.revDone + '／' + (t.revDone + t.revPend) + '</div><div class="ds">待覆核 ' + t.revPend + '</div></div>' +
      '<div class="dcard"><div class="dk">發現用藥不當行為</div><div class="big">' + t.beh + '</div><div class="ds">件數（病人層級）</div></div></div>' +
      '<div class="tablewrap"><table class="t"><thead><tr><th>月份</th><th>人次（門診／住院）</th><th>紀錄筆數</th><th>首次教回完全</th><th>最終教回完全</th><th>督導（獨立／在場／覆核）</th><th>覆核完成／待辦</th></tr></thead><tbody>' +
      mine.slice().reverse().map(function (x) { return '<tr><td>' + esc(x.ym) + '</td><td class="num">' + (x.ep || 0) + '（' + (x.epO || 0) + '／' + (x.epI || 0) + '）</td><td class="num">' + x.n + '</td><td>' + r(x.f1, x.f1d) + '</td><td>' + r(x.f2, x.f2d) + '</td><td>' + x.ind + '／' + x.pres + '／' + x.rev + '</td><td>' + x.revDone + '／' + x.revPend + '</td></tr>'; }).join('') +
      '</tbody></table></div>';
  }
  /** v3.7 W40：首頁移出的「內容可不可以直接講給病人聽」改放資料品質頁 */
  function contentPanel() {
    var st = (S.boot.health && S.boot.health.stats) || {};
    return '<div class="card"><h2>內容可不可以直接講給病人聽</h2><div class="kpis"><div><b>' + (st.liveCards || 0) + '</b><span>支藥的用藥重點已由藥師審定</span></div>' +
      '<div><b>' + (st.sourcesVerified || 0) + '／' + (st.sources || 0) + '</b><span>引用來源已查證</span></div>' +
      '<div><b>' + (st.qLive || 0) + '／' + (st.questions || 0) + '</b><span>衛教題目已由本人審定、可自動填入（計數日 ' + esc(st.qAsOf || '—') + '）</span></div></div>' +
      '<div class="note">未經本人審定或審定後內容有改動的題目，只供人員參考，不會自動填入回應。</div></div>';
  }
  function dqPanel(dq) {

    var ks = Object.keys(dq || {});
    if (!ks.length) return '<div class="card"><h2>資料品質</h2><div class="empty">尚無資料品質指標</div></div>';
    return '<div class="card"><h2>資料品質（近 3 個月，全部面向）</h2><div class="tablewrap"><table class="t"><thead><tr><th>指標</th><th>月份</th><th>值</th></tr></thead><tbody>' +
      ks.sort().map(function (k) { return dq[k].map(function (x, i) {
        var v = x.rate !== null ? x.rate + '%<span class="note">　' + x.num + '／' + x.den + '</span>' : x.median !== null ? '中位數 ' + x.median : (x.num === null ? '—' : x.num);
        return '<tr>' + (i === 0 ? '<td rowspan="' + dq[k].length + '" title="指標代碼 ' + esc(k) + '">' + esc(x.name || k) + '</td>' : '') + '<td>' + esc(x.ym) + '</td><td>' + v + '</td></tr>'; }).join(''); }).join('') +
      '</tbody></table></div></div>';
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
  function ymSeq(a, b) { var o = []; if (!a || !b || a > b) return o; var m = a; while (m <= b && o.length < 400) { o.push(m); m = ymShift(m, 1); } return o; }
  var QUICK = [['R3', '近 3 月'], ['R6', '近 6 月'], ['R12', '近 12 月'], ['R24', '近 24 月'], ['YTD', '本年度'], ['ALLT', '全期']];
  var SRC_TXT = { ALL: '全部來源', OPD: '門診', IPD: '住院', ER: '急診', BR: '分院', COMM: '社區', HOME: '居家', TEL: '電話／遠距', DC: '出院前（住院）', UNK: '未填（舊系統）' };
  /** 快選 → 起訖（皆含當月；當月為進行中，趨勢線以空心點標示樣本不足） */
  function quickRange(q, nowYm, minYm) {
    var lc = nowYm, n = { R3: 3, R6: 6, R12: 12, R24: 24 }[q];
    if (n) return { from: ymShift(lc, -(n - 1)), to: lc };
    if (q === 'YTD') return { from: nowYm.slice(0, 4) + '-01', to: nowYm };
    return { from: minYm || ymShift(nowYm, -23), to: nowYm };
  }
  /** 區間彙總：同代碼分子、分母相加（不是月比率平均） */
  function aggRange(x, months) {
    var o = { num: 0, den: 0, n: 0, hasDen: false, median: null };
    if (!x) return null;
    var isRate = false;
    months.forEach(function (m) { var r = x.m[m]; if (!r) return; o.n++; o.num += r.num || 0; if (r.rate !== null || r.small) isRate = true; if (r.den !== null && r.den !== undefined && r.den !== '') { o.den += r.den; o.hasDen = true; } if (r.median !== null && r.median !== undefined && r.median !== '') o.median = r.median; });
    if (!o.n) return null;
    if (!isRate) { o.hasDen = false; o.small = false; o.rate = null; if (o.median !== null) o.num = o.median; return o; } // 件數型（C0、C1、T1、B2）或中位數型（G6）：不計比率
    var minN = S.boot.settings.minN || 10;
    o.small = o.hasDen && o.den < minN;
    o.rate = o.hasDen && o.den && !o.small ? Math.round(o.num / o.den * 1000) / 10 : null;
    return o;
  }
  function deltaPP(cur, prev) {
    if (!cur || !prev || cur.rate === null || prev.rate === null) return '<span class="note">前一段期間沒有資料可比</span>';
    var d = Math.round((cur.rate - prev.rate) * 10) / 10;
    return '<span class="delta ' + (d > 0 ? 'up' : d < 0 ? 'down' : '') + '">' + (d > 0 ? '▲ ' : d < 0 ? '▼ ' : '＝ ') + Math.abs(d) + ' 個百分點</span><span class="note"> 對前一等長區間</span>';
  }
  function deltaN(cur, prev) {
    if (!prev) return '<span class="note">前期無資料</span>';
    var d = Math.round((cur - prev) / prev * 1000) / 10;
    return '<span class="delta ' + (d > 0 ? 'up' : d < 0 ? 'down' : '') + '">' + (d > 0 ? '▲ ' : d < 0 ? '▼ ' : '＝ ') + Math.abs(d) + '%</span><span class="note"> 對前期 ' + prev + '</span>';
  }
  /** 區間趨勢線（月為點）：比率或件數；分母不足之月為空心點不連線；切分月畫虛線 */
  function trendSvg(x, months, kind, cut, w) {
    w = w || 180; var h = 40, minN = S.boot.settings.minN || 10;
    var pts = months.map(function (m) { var r = x && x.m[m]; if (!r) return null; if (kind === 'n') return { m: m, v: r.num || 0 }; return r.den && r.den >= minN ? { m: m, v: r.num / r.den * 100 } : (r.den ? { m: m, v: r.num / r.den * 100, weak: true } : null); });
    var vs = pts.filter(Boolean).map(function (p) { return p.v; });
    if (vs.length < 2) return '<span class="note">資料不到兩個月，還看不出趨勢</span>';
    var lo = kind === 'n' ? 0 : Math.max(0, Math.min.apply(null, vs) - 5), hi = kind === 'n' ? Math.max.apply(null, vs) || 1 : Math.min(100, Math.max.apply(null, vs) + 5);
    if (hi - lo < 1e-9) hi = lo + 1;
    var n = months.length, X = function (i) { return n === 1 ? w / 2 : 3 + i / (n - 1) * (w - 6); }, Y = function (v) { return h - 4 - (v - lo) / (hi - lo) * (h - 8); };
    var d = '', prevOk = false, g = '';
    pts.forEach(function (p, i) {
      if (cut && months[i] === cut && i > 0) g += '<line class="tr-cut" x1="' + X(i - 0.5).toFixed(1) + '" x2="' + X(i - 0.5).toFixed(1) + '" y1="0" y2="' + h + '"/>';
      if (!p || p.weak) { prevOk = false; return; }
      d += (prevOk ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(p.v).toFixed(1); prevOk = true;
    });
    pts.forEach(function (p, i) { if (p) g += '<circle class="' + (p.weak ? 'tr-weak' : 'tr-dot') + '" cx="' + X(i).toFixed(1) + '" cy="' + Y(p.v).toFixed(1) + '" r="2.2"><title>' + esc(p.m + '：' + (kind === 'n' ? p.v : Math.round(p.v * 10) / 10 + '%') + (p.weak ? '（分母不足）' : '')) + '</title></circle>'; });
    var label = (kind === 'n' ? '逐月人次：' : '逐月比率：') + pts.map(function (p, i) { return months[i] + ' ' + (p ? (kind === 'n' ? p.v : Math.round(p.v * 10) / 10 + '%') : '無'); }).join('、');
    return '<svg class="trend" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="' + esc(label) + '">' + g + '<path class="tr-line" d="' + d + '"/></svg>';
  }
  /** KPI 卡（比率）：區間值、分子／分母、前期比較、逐月趨勢；分母不足時提示放寬 */
  function kpiCard(title, x, R, sentence, opts) {
    opts = opts || {};
    var cur = aggRange(x, R.months), prev = aggRange(x, R.prev);
    var big = !cur || (cur.hasDen && !cur.den) || (cur.rate === null && !cur.small) ? '<span class="empty-v">' + emptyTxt(opts.code || (x && x.code)) + '</span>' : cur.small ? '<span class="small-n">人數太少（' + cur.den + ' 人）</span>' : cur.rate + '%';
    var hint = cur && cur.small && cur.den > 0 ? '<div class="note">本區間分母不足 ' + (S.boot.settings.minN || 10) + '，<button type="button" class="linkbtn" data-widen="1">放寬為全期</button></div>' : '';
    return '<div class="dcard kcard2' + (opts.lowGood ? ' lowgood' : '') + '"><div class="dk">' + esc(title) + (opts.tag ? ' <span class="tag">' + esc(opts.tag) + '</span>' : '') + '</div><div class="big">' + big + '</div>' +
      '<div class="ds">' + (cur && cur.hasDen && cur.den ? cur.num + '／' + cur.den + '　' : '') + esc(sentence || '') + '</div>' + hint +
      '<div class="dfoot">' + (cur && !cur.small ? deltaPP(cur, prev) : '') + trendSvg(x, R.months, 'rate', R.cut) + '</div></div>';
  }
  /** 追蹤漏斗（O6）：應追蹤 → 已到期 → 完成 → 準時完成 */
  function funnelHtml(g, R) {
    var a = function (c, k) { var s = aggRange(g(c), R.months); return s ? s[k] : 0; };
    var st = [['應追蹤（需追蹤＝是）', a('O6', 'num')], ['已到期', a('C6', 'den')], ['已完成', a('C6', 'num')], ['到期後 7 日內完成', a('G5', 'num')]];
    var top = Math.max(1, st[0][1], st[1][1]);
    return '<div class="card"><h2>追蹤漏斗</h2><div class="note">結果指標（核心藥持續、警訊複述、未非計畫就醫）只來自已完成追蹤；卡在哪一關，結果就缺在哪裡。</div><div class="funnel">' +
      st.map(function (s, i) {
        var conv = i && st[i - 1][1] ? Math.round(s[1] / st[i - 1][1] * 100) + '%' : '';
        return '<div class="fstep"><span class="flabel">' + esc(s[0]) + '</span><span class="fbar"><span style="width:' + Math.max(2, s[1] / top * 100) + '%"></span></span><span class="fnum">' + s[1] + '</span><span class="note fconv">' + (conv ? '承接 ' + conv : '') + '</span></div>';
      }).join('') + '</div></div>';
  }
  function heatClass(p) { return p === null ? 'hn' : p >= 100 ? 'h4' : p >= 75 ? 'h3' : p >= 50 ? 'h2' : p >= 25 ? 'h1' : 'h0'; }
  /** 面向 × 月熱圖：面向人次 ÷ 每月目標（只畫疾病面向；季判讀面向另標） */
  function heatmapHtml(ps, R) {
    var dz = ps.filter(function (p) { return p.cls === '疾病' || p.cls === '跨職類'; });
    if (!dz.length) return '';
    var ms = R.months.slice(-24);
    return '<div class="card"><h2>疾病面向 × 月：目標達成</h2><div class="note">色階＝當月面向人次 ÷ 每月目標（0–24／25–49／50–74／75–99／≥100%）；斜線＝未設目標；' + esc(R.cut) + ' 前為舊系統（多數紀錄無疾病面向，不列入目標分母）。點面向名稱進入該面向。</div>' +
      '<div class="tablewrap"><table class="t heat"><thead><tr><th>面向</th>' + ms.map(function (m) { return '<th class="hm">' + esc(m.slice(2).replace('-', '/')) + '</th>'; }).join('') + '<th>區間達成</th></tr></thead><tbody>' +
      dz.map(function (p) {
        return '<tr><td><button type="button" class="linkbtn" data-goPack="' + esc(p.code) + '">' + esc(p.name) + '</button>' + (p.period === '季' ? '<span class="tag">季判讀</span>' : '') + (p.cls === '跨職類' ? '<span class="tag">跨職類</span>' : '') + '</td>' +
          ms.map(function (m) { var c = p.m[m] || {}, v = c.t1 !== undefined ? c.t1 : (c.n || 0), pc = p.target && m >= R.cut ? Math.round(v / p.target * 100) : null;
            return '<td class="hc ' + (m < R.cut ? 'old' : heatClass(pc)) + '" title="' + esc(m + '：' + v + ' 人次' + (p.target ? '／目標 ' + p.target : '')) + '">' + (m < R.cut ? '' : v || '') + '</td>'; }).join('') +
          '<td class="num">' + (p.tAch === null || p.tAch === undefined ? '<span class="note">未設目標</span>' : p.tAch + '%<span class="note">　' + p.tNum + '／' + p.tDen + '</span>') + '</td></tr>';
      }).join('') + '</tbody></table></div></div>';
  }
  /** 疾病小倍數：每面向主顯 3 項（D12），同一 0–100% 刻度 */
  function smallMultiples(ps, defs, R) {
    var dz = ps.filter(function (p) { return (p.cls === '疾病' || p.cls === '跨職類') && (p.n || Object.keys(p.k).length); });
    var none = ps.filter(function (p) { return (p.cls === '疾病' || p.cls === '跨職類') && !p.n && !Object.keys(p.k).length; });
    var mains = function (pk) { return Object.keys(defs || {}).filter(function (c) { return defs[c].pack === pk && defs[c].main; }).sort(); };
    return '<div class="card"><h2>疾病面向小倍數：主顯 3 項（過程／結果／安全平衡）</h2><div class="note">區間分子／分母合計；分母不足 ' + (S.boot.settings.minN || 10) + ' 顯示 n。標「監測」者為非藥師可控之結果，只供觀察不作績效。</div><div class="smgrid">' +
      dz.map(function (p) {
        var ks = mains(p.code);
        return '<section class="sm"><h3><button type="button" class="linkbtn" data-goPack="' + esc(p.code) + '">' + esc(p.name) + '</button></h3><div class="note">' + p.n + ' 人次' + (p.tAch !== null && p.tAch !== undefined ? '｜目標達成 ' + p.tAch + '%' : '') + (p.period === '季' ? '｜季判讀' : '') + '</div>' +
          (ks.length ? ks.map(function (c) {
            var k = p.k[c.split('-')[1]], d = defs[c], nm = d.name.replace(/^[^：]+：/, '');
            var v = !k ? '<span class="note">無資料</span>' : k.small ? '<span class="small-n">n' + k.den + '</span>' : k.rate + '%';
            return '<div class="smrow"><span class="smn">' + esc(nm) + (d.nature && d.nature !== '績效' ? ' <span class="tag">' + esc(d.nature) + '</span>' : '') + '</span><span class="smbar"><span style="width:' + (k && k.rate !== null ? k.rate : 0) + '%"></span></span><span class="smv">' + v + '</span></div>';
          }).join('') : '<div class="note">尚未設定主顯指標</div>') + '</section>';
      }).join('') + '</div>' + (none.length ? '<div class="note">本區間無紀錄：' + esc(none.map(function (p) { return p.name; }).join('、')) + '</div>' : '') + '</div>';
  }
  /** 服務線看板（D10）：不計入疾病 KPI 與目標 */
  function serviceLines(ps, R) {
    var sl = ps.filter(function (p) { return p.cls === '服務線' || p.cls === '歷史'; });
    if (!sl.length) return '<div class="card"><h2>非疾病別用藥服務（不計入疾病目標）</h2><div class="empty">本區間無此類紀錄</div></div>';
    return '<div class="card"><h2>非疾病別用藥服務（不計入疾病目標）</h2><div class="tablewrap"><table class="t"><thead><tr><th>服務</th><th>人次</th><th>紀錄筆數</th><th>對前一等長區間</th><th>逐月人次</th></tr></thead><tbody>' +
      sl.map(function (p) {
        var x = { m: {} }; Object.keys(p.m).forEach(function (m) { x.m[m] = { num: p.m[m].n || 0 }; });
        return '<tr' + (p.hist ? ' class="hist"' : '') + '><td><button type="button" class="linkbtn" data-goPack="' + esc(p.code) + '">' + esc(p.name) + '</button>' + (p.hist ? '<span class="tag">歷史</span>' : '') + '</td><td class="num">' + p.n + '</td><td class="num">' + p.rec + '</td><td>' + deltaN(p.n, p.nPrev) + '</td><td>' + trendSvg(x, R.months.slice(-24), 'n', R.cut, 160) + '</td></tr>';
      }).join('') + '</tbody></table></div></div>';
  }
  /** 全部指標（區間版）：依類型分組；分母不足收合；每列可展開定義 */
  function indicatorListRange(rows, R, defs, pk) {
    var B = byCodeOf(rows.filter(function (r) { return r.code !== 'U1'; }));
    if (!B.order.length) return indicatorList([], R.to, defs, pk);
    var types = ['結果', '過程', '平衡', '結構'];
    var item = function (c) {
      var x = B.by[c], cur = aggRange(x, R.months), prev = aggRange(x, R.prev), d = (defs || {})[c] || {};
      var val = !cur ? '<span class="note">本區間無資料</span>' : cur.small ? '<span class="note">' + cur.num + '／' + cur.den + ' 筆（不足 ' + (S.boot.settings.minN || 10) + ' 筆，不算比率）</span>' : cur.rate !== null ? '<b>' + cur.rate + '%</b><span class="note">　' + cur.num + '／' + cur.den + '</span>' :
        cur.median !== null && !cur.hasDen ? '<b>中位數 ' + cur.median + '</b><span class="note">（區間內最近月）</span>' : '<b>' + cur.num + '</b>';
      return '<details class="ind"><summary><span class="iname">' + esc(x.name) + (d.main ? ' <span class="tag main">主顯</span>' : '') + (d.nature && d.nature !== '績效' ? ' <span class="tag">' + esc(d.nature) + '</span>' : '') + '</span><span class="ival">' + val + '</span>' +
        gapBar(cur && cur.rate, null, cur && cur.small) + '<span class="itr">' + (cur && cur.rate !== null ? deltaPP(cur, prev) : '') + trendSvg(x, R.months.slice(-24), cur && cur.hasDen ? 'rate' : 'n', R.cut, 130) + '</span></summary>' + defHtml(c, defs) + (d.ver ? '<div class="note">' + esc(d.ver) + '</div>' : '') + '</details>';
    };
    var isSmall = function (c) { var a = aggRange(B.by[c], R.months); return !a || a.small; };
    var big = B.order.filter(function (c) { return !isSmall(c); }), small = B.order.filter(isSmall);
    var out = types.map(function (t) { var list = big.filter(function (c) { return B.by[c].type === t; }); return list.length ? '<h3 class="itype">' + t + '指標</h3><div class="ilist">' + list.map(item).join('') + '</div>' : ''; }).join('');
    var minN = S.boot.settings.minN || 10;
    return (out || '<div class="msg info">本區間每項指標的分母都少於 ' + minN + ' 筆，先不算比率；各項筆數列在下方。</div>') + (small.length ? '<details class="sub"' + (out ? '' : ' open') + '><summary>筆數不足 ' + minN + ' 或本區間無資料（' + small.length + ' 項）</summary><div class="ilist">' + small.map(item).join('') + '</div></details>' : '');
  }
  /** 病人來源分布（R4）：區間人次依來源；點選即切換來源篩選 */
  function sourceSplit(d) {
    var ss = d.srcSplit || {}, ks = Object.keys(ss).filter(function (k) { return ss[k] > 0; }).sort(function (a, b) { return ss[b] - ss[a]; });
    var tot = ks.reduce(function (a, k) { return a + ss[k]; }, 0);
    if (!tot) return '<div class="card"><h2>病人來源分布</h2><div class="empty">本區間無資料</div></div>';
    return '<div class="card"><h2>病人來源分布</h2><div class="note">區間人次依病人來源；點來源名稱即以該來源篩選全頁。</div><div class="srcbar" role="img" aria-label="' + esc(ks.map(function (k) { return (SRC_TXT[k] || k) + ' ' + ss[k]; }).join('、')) + '">' +
      ks.map(function (k, i) { return '<span class="sb' + (i % 4) + '" style="flex:' + ss[k] + '"></span>'; }).join('') + '</div><ul class="srclist">' +
      ks.map(function (k, i) { return '<li><span class="sw sb' + (i % 4) + '"></span><button type="button" class="linkbtn" data-src="' + esc(k) + '">' + esc(SRC_TXT[k] || k) + '</button> <b>' + ss[k] + '</b><span class="note">（' + Math.round(ss[k] / tot * 1000) / 10 + '%）</span></li>'; }).join('') + '</ul></div>';
  }
  /* ---------- v3.0 疾病專屬儀表板、高齡照護、空值用語 ---------- */
  var FU_BASED = /^(C6|C7|G1|G2|G3|G5|M3|GE-7)$|-K[345]$/;
  /** V-2：空值只有三種說法 */
  function emptyTxt(code) { return code && FU_BASED.test(code) ? '待追蹤回填' : '尚無紀錄'; }
  /** 每個疾病面向要回答的問題與專屬主圖（ladder＝依序之關鍵指標；device＝裝置步驟；pain＝前後分數配對） */
  var SIG = {
    CAD: { q: '抗血小板與降血脂藥有沒有持續服用？', type: 'ladder', steps: ['K1', 'K3', 'K4'] },
    AMI: { q: '雙重抗血小板療程是否說清楚並完成？', type: 'ladder', steps: ['K1', 'K2', 'K3'] },
    HF: { q: '病人會不會自我監測、生病時知不知道先暫停哪些藥？', type: 'ladder', steps: ['K1', 'K3', 'K4'] },
    STROKE: { q: '抗血栓藥衛教是否完整、出血是否被及早辨識？', type: 'ladder', steps: ['K1', 'K2', 'K3', 'K4'] },
    TBI: { q: '預防性抗癲癇藥有沒有停藥計畫？', type: 'ladder', steps: ['K1', 'K2', 'K4'] },
    DEMENTIA: { q: '照顧者能不能管理用藥、精神藥物有沒有定期檢討？', type: 'ladder', steps: ['K1', 'K2', 'K3'] },
    ASTHMA: { q: '吸入器用對了嗎？哪一個步驟最常做錯？', type: 'device' },
    COPD: { q: '每一支吸入器都實測過嗎？哪一個步驟最常做錯？', type: 'device' },
    AKD: { q: '腎毒性藥物有沒有盤點、生病暫停規則有沒有教會？', type: 'ladder', steps: ['K1', 'K3', 'K4'] },
    CKD: { q: '成藥與中草藥有沒有被問出來、腎保護藥有沒有持續？', type: 'ladder', steps: ['K1', 'K3', 'K4'] },
    DM: { q: '注射技巧對不對、低血糖有沒有減少？', type: 'device' },
    HNC: { q: '黏膜炎與疼痛有沒有處理、營養轉介有沒有完成？', type: 'ladder', steps: ['K2', 'K3', 'K4'] },
    LUNGCA: { q: '口服標靶藥有沒有按時吃、警訊出現有沒有聯繫？', type: 'ladder', steps: ['K1', 'K3', 'K4'] },
    BREASTCA: { q: '荷爾蒙治療能不能持續？', type: 'ladder', steps: ['K1', 'K3', 'K4'] },
    CRC: { q: '腹瀉會不會自我處理、Capecitabine 週期有沒有吃對？', type: 'ladder', steps: ['K2', 'K3', 'K4'] },
    TJR: { q: '預防血栓藥有沒有吃完、鴉片類有沒有減停？', type: 'ladder', steps: ['K1', 'K3', 'K4'] },
    DDH: { q: '照顧者會不會正確穿戴裝具？（跨職類監測）', type: 'ladder', steps: ['K2', 'K3', 'K4'] },
    NRDS: { q: '家長給藥有沒有給對？', type: 'ladder', steps: ['K1', 'K3', 'K4'] },
    PAIN: { q: '疼痛有沒有改善、鴉片類用得安不安全？', type: 'pain' },
    INFECT: { q: '抗微生物藥品療程有沒有吃完、有沒有自行停藥或留藥？', type: 'ladder', steps: ['K1', 'K3', 'K4'] }
  };
  function shortName(defs, c) { var d = (defs || {})[c]; return d ? d.name.replace(/^[^：]+：/, '') : c; }
  /** 主圖（階梯）：依序列出關鍵指標，標出缺口最大的一關 */
  function ladderHtml(pk, g, R, defs) {
    var sg = SIG[pk], minN = S.boot.settings.minN || 10;
    var st = (sg.steps || []).map(function (k) { var c = pk + '-' + k, a = aggRange(g(c), R.months); return { k: k, c: c, a: a, name: shortName(defs, c), fu: FU_BASED.test(c) }; })
      .filter(function (x) { return (defs || {})[x.c]; });
    var ok = st.filter(function (x) { return x.a && x.a.rate !== null; });
    var low = ok.slice().sort(function (a, b) { return a.a.rate - b.a.rate; })[0];
    var finding = low ? '缺口最大：' + low.name + '（' + low.a.rate + '%，' + low.a.num + '／' + low.a.den + '）' : '資料尚不足以判斷缺口：' + (st.some(function (x) { return x.fu; }) ? '追蹤時的結果需等回診時追問或電話追蹤回填。' : '本區間紀錄數不足 ' + minN + '。');
    return '<div class="finding">' + esc(finding) + '</div><div class="ladder">' + st.map(function (x, i) {
      var a = x.a, v = !a || (a.hasDen && !a.den) || (a.rate === null && !a.small) ? emptyTxt(x.c) : a.small ? '人數太少（' + a.den + ' 人）' : a.rate + '%';
      var w = a && a.rate !== null ? a.rate : 0;
      return '<div class="lstep' + (low && x.c === low.c ? ' gap' : '') + '"><span class="lno">' + (i + 1) + '</span><span class="lname">' + esc(x.name) + '<span class="note">' + (x.fu ? '追蹤時' : '本次指導') + '・' + x.k + '</span></span>' +
        '<span class="lbar"><span style="width:' + w + '%"></span></span><span class="lval">' + esc(v) + (a && a.rate !== null ? '<span class="note">　' + a.num + '／' + a.den + '</span>' : '') + '</span></div>';
    }).join('') + '</div>';
  }
  function deviceSigHtml(sd) {
    if (!sd || !sd.device || !sd.device.length) return '<div class="empty">本區間尚無裝置技巧評估紀錄</div>';
    var dv = sd.dev2 || {};
    var worst = null; sd.device.forEach(function (d) { d.items.forEach(function (it) { if (it.asked >= 5 && (!worst || it.fail / it.asked > worst.fail / worst.asked)) worst = it; }); });
    return '<div class="finding">' + esc(worst ? '最常做錯：' + worst.text + '（' + Math.round(worst.fail / worst.asked * 100) + '%，' + worst.fail + '／' + worst.asked + '）' : '各步驟評估次數未達 5 次，尚不判斷最常做錯的步驟') + '</div>' +
      sd.device.map(function (d) {
        return '<section class="devsig"><h3>' + esc(d.name) + '<span class="note">　評估 ' + d.n + ' 次，通過 ' + d.pass + '（' + (d.n ? Math.round(d.pass / d.n * 100) : 0) + '%）</span></h3>' +
          (d.items.length ? d.items.map(function (it) {
            var r = Math.round(it.fail / it.asked * 100);
            return '<div class="lstep"><span class="lname">' + (it.crit ? '<b class="crit">關鍵</b> ' : '') + esc(it.text) + '</span><span class="lbar bad"><span style="width:' + r + '%"></span></span><span class="lval">' + (it.asked >= 5 ? r + '%' : '樣本不足') + '<span class="note">　未做到 ' + it.fail + '／' + it.asked + '</span></span></div>';
          }).join('') : '<div class="note">無逐項結果</div>') + '</section>';
      }).join('') +
      '<div class="note">首評未通過後再評估：' + (dv.reassessed ? dv.reassessed + ' 人次，其中通過 ' + dv.improved + '（' + Math.round(dv.improved / dv.reassessed * 100) + '%）' : '本區間尚無複評') + '。列出未做到比率最高的 8 個步驟。</div>';
  }
  function painSigHtml(sd) {
    var p = sd && sd.pain;
    if (!p || !p.n) return '<div class="empty">待追蹤回填：需首次與追蹤時都填疼痛分數（0–10）才會配對</div>';
    var seg = function (n, cls, t) { return n ? '<span class="' + cls + '" style="flex:' + n + '" title="' + esc(t + ' ' + n) + '"></span>' : ''; };
    return '<div class="finding">' + esc('配對 ' + p.n + ' 人次：平均由 ' + p.before + ' 分降到 ' + p.after + ' 分；改善 ≥2 分 ' + p.drop2 + ' 人次（' + Math.round(p.drop2 / p.n * 100) + '%）') + '</div>' +
      '<div class="srcbar pain" role="img" aria-label="' + esc('改善 ≥2 分 ' + p.drop2 + '、變化小於 2 分 ' + p.same + '、變差 ' + p.worse) + '">' + seg(p.drop2, 'pg', '改善 ≥2 分') + seg(p.same, 'pm', '變化小於 2 分') + seg(p.worse, 'pb', '變差') + '</div>' +
      '<ul class="srclist"><li><span class="sw pg"></span>改善 ≥2 分 <b>' + p.drop2 + '</b></li><li><span class="sw pm"></span>變化小於 2 分 <b>' + p.same + '</b></li><li><span class="sw pb"></span>變差 <b>' + p.worse + '</b></li></ul>';
  }
  /** 高齡照護看板：≥65 歲由年齡自動納入 */
  function geriHtml(d, R) {
    var B = byCodeOf(d.rows), g = function (c) { return B.by[c]; };
    var a6 = aggRange(g('GE-6A'), R.months), b6 = aggRange(g('GE-6B'), R.months);
    var ref = function (a) { return a && a.rate !== null ? a.rate + '%' : a && a.small ? '人數太少（' + a.den + ' 人）' : '尚無紀錄'; };
    var cards = kpiCard('高齡（≥65 歲）人次占比', g('GE-1'), R, '≥65 歲人次／有年齡之人次', { code: 'GE-1' }) +
      kpiCard('多重用藥比例', g('GE-2'), R, '長期用藥 ≥5 項', { code: 'GE-2' }) +
      kpiCard('多重用藥者完整用藥盤點', g('GE-3'), R, '完成保健品、中草藥、成藥盤點', { code: 'GE-3' }) +
      kpiCard('應避免用藥提示處理', g('GE-4'), R, '提示後登記問題或轉介', { code: 'GE-4' }) +
      kpiCard('照顧者參與（≥75 歲）', g('GE-5'), R, '照顧者全程在場', { code: 'GE-5' }) +
      kpiCard('逐項教回首次答對（≥65 歲）', g('GE-6A'), R, '未滿 65 歲對照：' + ref(b6), { code: 'GE-6A' }) +
      kpiCard('追蹤時用藥問題已改善', g('GE-7'), R, '有不當用藥行為且已追蹤', { code: 'GE-7' });
    var bands = [['6574', '65–74 歲'], ['7584', '75–84 歲'], ['85', '85 歲以上']], polys = [['LT5', '<5 項'], ['5-9', '5–9 項'], ['GE10', '≥10 項'], ['UNK', '未確認']];
    var heat = '<div class="tablewrap"><table class="t heat geri"><thead><tr><th>年齡層＼品項數</th>' + polys.map(function (p) { return '<th>' + p[1] + '</th>'; }).join('') + '</tr></thead><tbody>' +
      bands.map(function (b) {
        return '<tr><th>' + b[1] + '</th>' + polys.map(function (p) {
          var a = aggRange(g('GEH-' + b[0] + '-' + p[0]), R.months);
          if (!a || !a.den) return '<td class="hc hn" title="無紀錄"></td>';
          var r = Math.round(a.num / a.den * 100);
          return '<td class="hc ' + (a.den < (S.boot.settings.minN || 10) ? 'few' : heatClass(Math.min(100, r * 2))) + '" title="' + esc(b[1] + '、' + p[1] + '：發現 ' + a.num + '／' + a.den + ' 人次') + '">' + (a.den < (S.boot.settings.minN || 10) ? 'n' + a.den : r + '%') + '</td>';
        }).join('') + '</tr>';
      }).join('') + '</tbody></table></div>';
    var beh = B.order.filter(function (c) { return /^GE-8-/.test(c); }).map(function (c) { var a = aggRange(g(c), R.months) || { num: 0 }; return { name: B.by[c].name.replace(/^[^：]+：/, ''), n: a.num }; })
      .filter(function (x) { return x.n; }).sort(function (a, b) { return b.n - a.n; });
    var top = beh.length ? beh[0].n : 1;
    return '<div class="card packhead"><h2>高齡照護（≥65 歲）</h2><div class="note">' + esc(R.from + '～' + R.to) + '｜由「年齡」欄自動納入，不由藥師勾選；年齡欄自 v3.0 上線起才有資料，舊紀錄不回溯。</div></div>' +
      '<div class="dcards">' + cards + '</div>' +
      '<div class="card"><h2>年齡層 × 長期用藥品項數：用藥問題發現率</h2><div class="note">格內＝發現問題或不當用藥行為之人次比率；色越深越高；分母不足 ' + (S.boot.settings.minN || 10) + ' 顯示 n。用於辨識多重用藥者是否需要更多溝通時間。</div>' + heat + '</div>' +
      '<div class="card"><h2>高齡者不當用藥行為類型</h2>' + (beh.length ? '<div class="ladder">' + beh.map(function (x) { return '<div class="lstep"><span class="lname">' + esc(x.name) + '</span><span class="lbar"><span style="width:' + Math.round(x.n / top * 100) + '%"></span></span><span class="lval">' + x.n + ' 件</span></div>'; }).join('') + '</div>' : '<div class="empty">尚無紀錄</div>') + '<div class="note">監測用，不作績效。</div></div>';
  }
  /* ================= v3.9.0 成效儀表板（月監測／季檢討／分組比較／填寫完整度／明細） =================
   * 一次取回「儀表板_監測月報」長表，切換分頁、月份、維度不重抓（D07）。
   * 舊系統月份（< SPC階段切分月）不進月監測比較與季檢討（D04）；n < 門檻只顯示 n（D05）。
   * 監測前 3 個月不設目標、不亮燈：箭頭只表方向，不著色（裁決 1）。病房、科別依名稱排序，不排名（D15）。 */
  var M39 = { DIMS: [['PACK', '疾病面向'], ['WARD', '病房'], ['DEPT', '科別'], ['SRC', '病人來源']] };
  function m39Index(d) {
    var I = {}, months = {}, keys = { PACK: {}, WARD: {}, DEPT: {}, SRC: {}, PERSON: {} };
    d.rows.forEach(function (r) {
      I[r[0] + '|' + r[1] + '|' + r[2] + '|' + r[3]] = [r[4], r[5], r[6]];
      if (r[1] === 'ALL' && r[3] === 'N1') months[r[0]] = 1;
      if (keys[r[1]] && r[3] === 'N1') keys[r[1]][r[2]] = (keys[r[1]][r[2]] || 0) + r[4];
    });
    var met = {}; d.metrics.forEach(function (m) { met[m[0]] = { code: m[0], name: m[1], grp: m[2], dir: m[3], type: m[4] }; });
    d.fields.forEach(function (f) { met[f[0]] = { code: f[0], name: f[1], grp: '填寫完整度', dir: 'up', type: 'rate', cond: f[2] }; });
    return { I: I, months: Object.keys(months).sort(), keys: keys, met: met };
  }
  /** 取值：多月合計 */
  function m39Get(X, ym, dim, key, code) {
    var ms = Array.isArray(ym) ? ym : [ym], n = 0, dd = 0, na = 0;
    ms.forEach(function (m) { var v = X.I[m + '|' + dim + '|' + key + '|' + code]; if (v) { n += v[0]; dd += v[1]; na += v[2]; } });
    return { n: n, d: dd, na: na };
  }
  function m39Val(m, v, minN) {
    if (m.type === 'count') return { ok: true, v: v.n, txt: String(v.n) };
    if (!v.d) return { ok: false, v: null, txt: '—' };
    if (v.d < minN) return { ok: false, v: null, txt: 'n=' + v.d };
    var p = v.n / v.d * 100;
    return { ok: true, v: p, txt: (Math.round(p * 10) / 10) + '%' };
  }
  function m39Delta(m, a, b) {
    if (!a.ok || !b.ok) return '';
    var dlt = a.v - b.v, u = m.type === 'count' ? '' : ' 個百分點';
    if (Math.abs(dlt) < (m.type === 'count' ? 0.5 : 0.05)) return '<span class="d39">持平</span>';
    var s = (dlt > 0 ? '▲ ' : '▼ ') + (Math.round(Math.abs(dlt) * 10) / 10) + u;
    return '<span class="d39">' + s + '</span>';
  }
  function m39Quarter(ym) { return ym.slice(0, 4) + '-Q' + (Math.floor((+ym.slice(5, 7) - 1) / 3) + 1); }
  function m39QMonths(q) { var y = q.slice(0, 4), k = +q.slice(6); return [1, 2, 3].map(function (i) { var m = (k - 1) * 3 + i; return y + '-' + (m < 10 ? '0' : '') + m; }); }
  function m39QShift(q, n) { var y = +q.slice(0, 4), k = +q.slice(6) - 1 + n; y += Math.floor(k / 4); k = ((k % 4) + 4) % 4; return y + '-Q' + (k + 1); }
  function m39Name(D, dim, key) {
    if (dim === 'PACK') return D.packNames[key] || packName(key) || key;
    if (dim === 'SRC') return SRC_TXT[key] || key;
    if (dim === 'PERSON') return D.names[key] || key;
    return key;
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
  /** 熱圖儲存格：單一色相依比例深淺；樣本不足以虛線框只示 n */
  function m39Cell(m, v, minN, attrs) {
    var r = m39Val(m, v, minN), a = attrs || '';
    if (!v.d && m.type !== 'count') return '<td class="h39 na"' + a + '>—</td>';
    if (!r.ok) return '<td class="h39 small"' + a + ' title="樣本不足，暫不計算比率">' + esc(r.txt) + '</td>';
    var al = m.type === 'count' ? 0.12 : Math.max(0.06, Math.min(0.85, r.v / 100 * 0.85));
    var dark = al > 0.5;
    return '<td class="h39' + (dark ? ' dk' : '') + '"' + a + ' style="background:rgba(47,93,124,' + al.toFixed(2) + ')" title="' + esc(v.n + '／' + v.d + (v.na ? '；未評估 ' + v.na : '')) + '">' + esc(r.txt) + '</td>';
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
    var on = S.boot.v39 && S.boot.v39.on, U = S.boot.user || {};
    if (!on || U.learner === 'UGY') return viewDashboardLegacy(view);
    document.body.classList.add('dash-wide');
    var T = [['MON', '月監測'], ['QTR', '季檢討'], ['GRP', '分組比較'], ['CMP', '填寫完整度'], ['DETAIL', '明細（舊版）']];
    var V = S.d39 && T.some(function (t) { return t[0] === S.d39; }) ? S.d39 : 'MON';
    view.innerHTML = '<div class="card no-print d39top"><h2>成效儀表板</h2><div class="seg" role="tablist" aria-label="儀表板分頁">' +
      T.map(function (x) { return '<button type="button" role="tab" aria-selected="' + (V === x[0]) + '" data-d39="' + x[0] + '" class="' + (V === x[0] ? 'on' : '') + '">' + x[1] + '</button>'; }).join('') +
      '</div><div class="note" id="d39foot" role="status" aria-live="polite"></div></div><div id="d39body"><div class="empty">載入中…</div></div>';
    $$('[data-d39]', view).forEach(function (b) { b.addEventListener('click', function () {
      S.d39 = b.getAttribute('data-d39');
      if (S.d39 === 'DETAIL' || V === 'DETAIL') { S.gen++; return viewDashboard(view); }
      V = S.d39; $$('[data-d39]', view).forEach(function (x) { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b); }); paint();
    }); });
    if (V === 'DETAIL') { var sub = $('#d39body'); sub.innerHTML = ''; $('#d39foot').textContent = '舊版明細：原九個分頁保留於此，供逐筆或特定面向深入檢視。'; return viewDashboardLegacy(sub); }
    var fresh = S.mon && Date.now() - S.mon.at < 10 * 60 * 1000;
    (fresh ? Promise.resolve(S.mon.d) : vapi('dashMon', {})).then(function (d) {
      if (!d.ready) { $('#d39body').innerHTML = '<div class="msg warn">監測月報尚未建立（管理者執行 migrateV39 後產生）。請改用「明細（舊版）」。</div>'; return; }
      if (!fresh) S.mon = { at: Date.now(), d: d, X: m39Index(d) };
      paint();
    }).catch(function (e) { $('#d39body').innerHTML = '<div class="msg err">' + esc(e.message) + '</div>'; });

    function paint() {
      if (!S.mon) return;
      var D = S.mon.d, X = S.mon.X, body = $('#d39body');
      var nowYm = today().slice(0, 7), lastFull = ymShift(nowYm, -1);
      var comp = X.months.filter(function (m) { return m >= D.cut; });
      $('#d39foot').innerHTML = '資料更新至 ' + esc(D.lastRun || '尚未彙總') + '｜已排除測試病歷號｜' + esc(D.cut) + ' 前為舊系統月份，可在全期檢視，不進月比較與季檢討｜n 未達 ' + D.minN + ' 只顯示 n｜監測初期不設目標、不亮燈，箭頭只表示方向。';
      if (V === 'MON') return paintMon(D, X, body, comp, nowYm, lastFull);
      if (V === 'QTR') return paintQtr(D, X, body, comp, nowYm);
      if (V === 'GRP') return paintGrp(D, X, body, comp);
      if (V === 'CMP') return paintCmp(D, X, body, comp);
    }

    /* ---------- 月監測（D01、D03、D05、D09、D11） ---------- */
    function paintMon(D, X, body, comp, nowYm, lastFull) {
      var all = X.months; if (!all.length) { body.innerHTML = '<div class="empty">尚無資料</div>'; return; }
      var ym = S.d39Ym && all.indexOf(S.d39Ym) >= 0 ? S.d39Ym : (all.indexOf(lastFull) >= 0 ? lastFull : all[all.length - 1]);
      var i = all.indexOf(ym), legacy = ym < D.cut, prev = all[i - 1], prevOk = prev && prev >= D.cut && !legacy;
      var trend = comp.filter(function (m) { return m <= ym; }).slice(-12);
      var grp = {}, order = [];
      D.metrics.forEach(function (m) { if (!grp[m[2]]) { grp[m[2]] = []; order.push(m[2]); } grp[m[2]].push(X.met[m[0]]); });
      var head = '<div class="card"><div class="mnav"><button type="button" class="btn small ghost" id="mPrev"' + (i <= 0 ? ' disabled' : '') + ' aria-label="上個月">◀</button>' +
        '<b class="mym">' + esc(ym) + (ym === nowYm ? '（本月進行中）' : '') + '</b><button type="button" class="btn small ghost" id="mNext"' + (i >= all.length - 1 ? ' disabled' : '') + ' aria-label="下個月">▶</button>' +
        '<span class="note">與' + (prevOk ? ' ' + esc(prev) + ' 比較' : '前月不比較（舊系統月份或無資料）') + '；趨勢線為 ' + esc(trend[0] || '—') + ' 起可比較月份</span>' +
        '<button type="button" class="btn small ghost no-print" id="mPrint">列印／存 PDF</button></div>' +
        (legacy ? '<div class="msg warn">此為舊系統月份：資料欄位不完整，僅供參考，不與新版月份比較。</div>' : '') + '</div>';
      var cards = order.map(function (g) {
        return '<section class="card mg39"><h3>' + esc(g) + '</h3><div class="mrows">' + grp[g].map(function (m) {
          var v = m39Get(X, ym, 'ALL', 'ALL', m.code), r = m39Val(m, v, D.minN);
          var pv = prevOk ? m39Val(m, m39Get(X, prev, 'ALL', 'ALL', m.code), D.minN) : { ok: false };
          var sp = trend.map(function (t) { var q = m39Val(m, m39Get(X, t, 'ALL', 'ALL', m.code), D.minN); return q.ok ? q.v : null; });
          var sub = m.type === 'count' ? '' : (v.d ? v.n + '／' + v.d + (v.na ? '｜未評估 ' + v.na : '') : '本月無適用紀錄');
          return '<div class="mrow" data-code="' + m.code + '"><div class="mn">' + esc(m.name) + '</div><div class="mv">' + esc(r.txt) + '</div><div class="ms">' + esc(sub) + '</div>' +
            '<div class="md">' + m39Delta(m, r, pv) + '</div><div class="mk">' + m39Spark(sp) + '</div></div>';
        }).join('') + '</div></section>';
      }).join('');
      var cutYm = (D.switchDate || '').slice(0, 7);
      var kb = D.kanban.filter(function (k) { return k.ym === ym; });
      var kbH = '<section class="card"><h3>本月訊號（改善看板）</h3>' + (kb.length ? '<table class="t39"><thead><tr><th>面向</th><th>指標</th><th>訊號</th><th>判讀</th><th>狀態</th><th>負責人</th></tr></thead><tbody>' +
        kb.map(function (k) { return '<tr><td>' + esc(m39Name(D, 'PACK', k.pk)) + '</td><td>' + esc(k.name) + (cutYm && k.ym < cutYm ? ' <span class="tag">切換前</span>' : '') + '</td><td>' + esc(k.sig) + '</td><td>' + esc(k.read) + '</td><td>' + esc(k.status) + '</td><td>' + esc(k.owner || '（未指派）') + '</td></tr>'; }).join('') +
        '</tbody></table>' : '<div class="note">本月無 SPC 訊號。</div>') + '</section>';
      var q1 = m39Get(X, ym, 'ALL', 'ALL', 'Q1').n;
      var dq = q1 ? '<div class="msg warn">本月有 ' + q1 + ' 個「單人單日 ≥40 筆」人日，可能為批次補登；趨勢判讀前請先至「填寫完整度」確認。</div>' : '';
      body.innerHTML = head + dq + cards + kbH;
      var go = function (m) { S.d39Ym = m; paint(); };
      $('#mPrev').addEventListener('click', function () { if (i > 0) go(all[i - 1]); });
      $('#mNext').addEventListener('click', function () { if (i < all.length - 1) go(all[i + 1]); });
      $('#mPrint').addEventListener('click', printNow);
      $$('.mrow', body).forEach(function (r) { r.addEventListener('click', function () { S.d39 = 'GRP'; S.d39Met = r.getAttribute('data-code'); viewDashboard(view); }); r.title = '點選看分組比較'; });
    }

    /* ---------- 季檢討（D02、D10） ---------- */
    function paintQtr(D, X, body, comp, nowYm) {
      var curQ = m39Quarter(nowYm), qs = {};
      comp.forEach(function (m) { qs[m39Quarter(m)] = 1; });
      var qList = Object.keys(qs).sort();
      if (!qList.length) { body.innerHTML = '<div class="empty">' + esc(D.cut) + ' 起尚無資料，季檢討自第一個新版季度開始。</div>'; return; }
      var defQ = qList.filter(function (q) { return q < curQ; }).pop() || qList[qList.length - 1];
      var q = S.d39Q && qList.indexOf(S.d39Q) >= 0 ? S.d39Q : defQ;
      var inQ = function (qq) { return m39QMonths(qq).filter(function (m) { return m >= D.cut && X.months.indexOf(m) >= 0; }); };
      var mA = inQ(q), pq = m39QShift(q, -1), yq = m39QShift(q, -4), mB = inQ(pq), mC = inQ(yq);
      var rows = D.metrics.filter(function (m) { return m[0] !== 'Q1'; }).map(function (mm) {
        var m = X.met[mm[0]], a = m39Val(m, m39Get(X, mA, 'ALL', 'ALL', m.code), D.minN), b = mB.length ? m39Val(m, m39Get(X, mB, 'ALL', 'ALL', m.code), D.minN) : { ok: false, txt: '—' },
          c = mC.length ? m39Val(m, m39Get(X, mC, 'ALL', 'ALL', m.code), D.minN) : { ok: false, txt: '—' };
        var read = !a.ok ? '樣本不足或無資料' : !b.ok ? '上季無可比資料' : (function () {
          var dl = a.v - b.v; if (m.type === 'count') return '較上季' + (dl > 0 ? '增加 ' : dl < 0 ? '減少 ' : '持平') + (dl ? Math.abs(dl) : '');
          return Math.abs(dl) < 0.05 ? '與上季持平' : '較上季' + (dl > 0 ? '上升 ' : '下降 ') + (Math.round(Math.abs(dl) * 10) / 10) + ' 個百分點';
        })();
        return { m: m, a: a, b: b, c: c, read: read, grp: mm[2] };
      });
      var revs = D.reviews.filter(function (r) { return r.q === q; }), carry = D.reviews.filter(function (r) { return r.q < q && r.status !== '已完成'; });
      var revOf = function (code) { return revs.filter(function (r) { return r.code === code; })[0]; };
      var tb = '<table class="t39 qt"><thead><tr><th>評鑑面向</th><th>指標</th><th>' + esc(q) + '</th><th>上季 ' + esc(pq) + '</th><th>去年同季 ' + esc(yq) + '</th><th>自動判讀</th><th>檢討紀錄</th></tr></thead><tbody>' +
        rows.map(function (x) { var rv = revOf(x.m.code);
          return '<tr><td class="g">' + esc(x.grp) + '</td><td>' + esc(x.m.name) + '</td><td class="num">' + esc(x.a.txt) + '</td><td class="num">' + esc(x.b.txt) + '</td><td class="num">' + esc(x.c.txt) + '</td><td>' + esc(x.read) + '</td><td>' +
            (rv ? '<span class="tag">' + esc(rv.status) + '</span> ' + esc((rv.concl || rv.act).slice(0, 40)) : '') + (D.canReview ? ' <button type="button" class="btn small ghost" data-rv="' + x.m.code + '">' + (rv ? '修改' : '填寫') + '</button>' : '') + '</td></tr>'; }).join('') + '</tbody></table>';
      var overall = revOf('');
      var qsel = '<select id="qSel" aria-label="季別">' + qList.map(function (x) { return '<option' + (x === q ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select>';
      body.innerHTML = '<div class="card"><div class="mnav"><label class="f" for="qSel" style="margin:0">季別（曆季）</label>' + qsel +
        '<span class="note">本季納入 ' + mA.length + ' 個月' + (mA.length < 3 ? '（' + (q === curQ ? '本季進行中' : '含舊系統或無資料月份') + '）' : '') + '；上季 ' + mB.length + ' 個月；去年同季 ' + mC.length + ' 個月</span>' +
        '<button type="button" class="btn small ghost no-print" id="qPrint">列印／存 PDF（A4）</button></div></div>' +
        (carry.length ? '<div class="card"><h3>前季延續項目（未完成）</h3><table class="t39"><thead><tr><th>季別</th><th>指標</th><th>改善措施</th><th>負責人</th><th>期限</th><th>狀態</th></tr></thead><tbody>' +
          carry.map(function (r) { return '<tr><td>' + esc(r.q) + '</td><td>' + esc(r.code ? (X.met[r.code] ? X.met[r.code].name : r.code) : '整體') + '</td><td>' + esc(r.act) + '</td><td>' + esc(r.owner) + '</td><td>' + esc(r.due) + '</td><td>' + esc(r.status) + '</td></tr>'; }).join('') + '</tbody></table></div>' : '') +
        '<div class="card"><h3>指標彙整</h3>' + tb + '<p class="note">自動判讀只描述變化方向與幅度，不判定好壞；臨床意義與原因由檢討會議填寫。</p></div>' +
        '<div class="card"><h3>整體檢討結論</h3>' + (overall ? '<p>' + esc(overall.concl) + '</p><p class="note">措施：' + esc(overall.act || '—') + '｜負責人：' + esc(overall.owner || '—') + '｜期限：' + esc(overall.due || '—') + '｜' + esc(overall.status) + '｜' + esc(overall.by) + ' ' + esc(overall.at.slice(0, 10)) + '</p>' : '<p class="note">尚未填寫。</p>') +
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

    /* ---------- 分組比較（D13–D15） ---------- */
    function paintGrp(D, X, body, comp) {
      var dim = S.d39Dim || 'PACK', code = S.d39Met && X.met[S.d39Met] && X.met[S.d39Met].type === 'rate' && S.d39Met.indexOf('C_') !== 0 ? S.d39Met : 'T1';
      var span = S.d39Span || 6, allM = !!S.d39All;
      var pool = allM ? X.months : comp, months = pool.slice(-span);
      var m = X.met[code];
      if (!months.length) { body.innerHTML = '<div class="empty">尚無可比較月份</div>'; return; }
      var keys = m39Sort(D, dim, Object.keys(X.keys[dim]).filter(function (k) { return months.some(function (ym) { return X.I[ym + '|' + dim + '|' + k + '|N1']; }); }));
      var opts = D.metrics.filter(function (x) { return x[4] === 'rate'; }).map(function (x) { return '<option value="' + x[0] + '"' + (x[0] === code ? ' selected' : '') + '>' + esc(x[2].slice(0, 1) + '｜' + x[1]) + '</option>'; }).join('');
      var ctl = '<div class="card"><div class="ctl39"><div class="seg" role="group" aria-label="比較維度">' + M39.DIMS.map(function (x) { return '<button type="button" data-dim="' + x[0] + '" class="' + (dim === x[0] ? 'on' : '') + '">' + x[1] + '</button>'; }).join('') + '</div>' +
        '<select id="gMet" aria-label="指標">' + opts + '</select><div class="seg" role="group" aria-label="期間">' + [[6, '近 6 月'], [12, '近 12 月']].map(function (x) { return '<button type="button" data-span="' + x[0] + '" class="' + (span === x[0] ? 'on' : '') + '">' + x[1] + '</button>'; }).join('') + '</div>' +
        '<label class="chkl"><input type="checkbox" id="gAll"' + (allM ? ' checked' : '') + '> 含舊系統月份</label></div>' +
        (dim === 'WARD' ? '<p class="note">病房只計住院與出院前紀錄；「未填病房碼」單獨列出。依病房名稱排序，不做排名。</p>' : dim === 'DEPT' ? '<p class="note">科別依 PCNE_單位清單標準名稱歸併；未對應者見下方清單。</p>' : '') + '</div>';
      // 熱圖
      var hm = '<div class="card"><h3>' + esc(m.name) + '｜' + esc(M39.DIMS.filter(function (x) { return x[0] === dim; })[0][1]) + ' × 月份</h3><div class="hwrap"><table class="t39 hm"><thead><tr><th>組別</th>' + months.map(function (x) { return '<th' + (x < D.cut ? ' class="old"' : '') + '>' + esc(x.slice(2)) + '</th>'; }).join('') + '<th>期間合計</th></tr></thead><tbody>' +
        '<tr class="tot"><th>全科</th>' + months.map(function (x) { return m39Cell(m, m39Get(X, x, 'ALL', 'ALL', code), D.minN); }).join('') + m39Cell(m, m39Get(X, months, 'ALL', 'ALL', code), D.minN) + '</tr>' +
        keys.map(function (k) { return '<tr><th>' + esc(m39Name(D, dim, k)) + '</th>' + months.map(function (x) { return m39Cell(m, m39Get(X, x, dim, k, code), D.minN); }).join('') + m39Cell(m, m39Get(X, months, dim, k, code), D.minN) + '</tr>'; }).join('') +
        '</tbody></table></div><p class="note">格內為比率；滑鼠停留看分子／分母。虛線格為未達 ' + D.minN + ' 筆，只顯示 n。</p></div>';
      // 小倍數
      var baseV = months.map(function (x) { var r = m39Val(m, m39Get(X, x, 'ALL', 'ALL', code), D.minN); return r.ok ? r.v : null; });
      var big = keys.filter(function (k) { return m39Get(X, months, dim, k, code).d >= D.minN; }), small = keys.filter(function (k) { return big.indexOf(k) < 0; });
      var sm = '<div class="card"><h3>各組趨勢（實線）對全科（虛線）</h3><div class="smg">' + big.map(function (k) {
        var tot = m39Get(X, months, dim, k, code);
        return m39Multi(months, months.map(function (x) { var r = m39Val(m, m39Get(X, x, dim, k, code), D.minN); return r.ok ? r.v : null; }), baseV, m39Name(D, dim, k), '期間 ' + tot.n + '／' + tot.d);
      }).join('') + '</div>' + (small.length ? '<p class="note">期間合計未達 ' + D.minN + ' 筆而未繪圖：' + esc(small.map(function (k) { return m39Name(D, dim, k) + '（n=' + m39Get(X, months, dim, k, code).d + '）'; }).join('、')) + '</p>' : '') + '</div>';
      // 斜率
      var h = Math.max(1, Math.floor(months.length / 2)), mB = months.slice(-h), mA = months.slice(-2 * h, -h);
      var items = keys.map(function (k) { var a = m39Val(m, m39Get(X, mA, dim, k, code), D.minN), b = m39Val(m, m39Get(X, mB, dim, k, code), D.minN); return { name: m39Name(D, dim, k), a: a.ok ? a.v : null, b: b.ok ? b.v : null }; });
      var sl = '<div class="card"><h3>前期 → 本期</h3>' + (mA.length ? m39Slope(items, mA[0].slice(2) + '～' + mA[mA.length - 1].slice(2), mB[0].slice(2) + '～' + mB[mB.length - 1].slice(2)) : '<div class="empty">期間太短</div>') + '</div>';
      var um = (dim === 'DEPT' || dim === 'WARD') && D.unmapped && D.unmapped !== '（無）' ? '<div class="card"><details><summary>未對應標準名稱之原始值（請於 PCNE_單位清單補標準名稱）</summary><p class="note">' + esc(D.unmapped) + '</p></details></div>' : '';
      body.innerHTML = ctl + hm + sm + sl + um;
      $$('[data-dim]', body).forEach(function (b) { b.addEventListener('click', function () { S.d39Dim = b.getAttribute('data-dim'); paint(); }); });
      $$('[data-span]', body).forEach(function (b) { b.addEventListener('click', function () { S.d39Span = +b.getAttribute('data-span'); paint(); }); });
      $('#gMet').addEventListener('change', function () { S.d39Met = this.value; paint(); });
      $('#gAll').addEventListener('change', function () { S.d39All = this.checked; paint(); });
    }

    /* ---------- 填寫完整度（D16） ---------- */
    function paintCmp(D, X, body, comp) {
      var dims = [['ALL', '整體']].concat(M39.DIMS.filter(function (x) { return x[0] !== 'SRC'; })).concat(Object.keys(X.keys.PERSON).length ? [['PERSON', D.level >= 4 ? '填寫者' : '本人']] : []);
      var dim = S.c39Dim && dims.some(function (x) { return x[0] === S.c39Dim; }) ? S.c39Dim : 'ALL';
      var months = (S.d39All ? X.months : comp).slice(-6);
      if (!months.length) { body.innerHTML = '<div class="empty">尚無可分析月份</div>'; return; }
      var F = D.fields.map(function (f) { return X.met[f[0]]; });
      var ctl = '<div class="card"><div class="ctl39"><div class="seg" role="group" aria-label="分析層級">' + dims.map(function (x) { return '<button type="button" data-cd="' + x[0] + '" class="' + (dim === x[0] ? 'on' : '') + '">' + x[1] + '</button>'; }).join('') + '</div>' +
        '<label class="chkl"><input type="checkbox" id="cAll"' + (S.d39All ? ' checked' : '') + '> 含舊系統月份</label></div>' +
        '<p class="note">完整度＝已填／適用筆數；只計該欄位適用之紀錄（適用條件見欄位說明）。選「未評估／不明」者算已填，另列筆數，不視為缺漏。點格子看缺漏紀錄（紀錄編號＋末四碼）。' + (dim === 'PERSON' ? '填寫者層級僅管理者與本人可見。' : '') + '</p></div>';
      var out = ctl;
      if (dim === 'ALL') {
        out += '<div class="card"><h3>欄位 × 月份</h3><div class="hwrap"><table class="t39 hm"><thead><tr><th>欄位（適用）</th>' + months.map(function (x) { return '<th>' + esc(x.slice(2)) + '</th>'; }).join('') + '<th>未評估</th></tr></thead><tbody>' +
          F.map(function (f) { var tot = m39Get(X, months, 'ALL', 'ALL', f.code);
            return '<tr><th>' + esc(f.name) + '<small>' + esc(f.cond) + '</small></th>' + months.map(function (x) { return m39Cell(f, m39Get(X, x, 'ALL', 'ALL', f.code), D.minN, ' data-miss="' + f.code + '|' + x + '|ALL|ALL"'); }).join('') + '<td class="num">' + (tot.na || '') + '</td></tr>'; }).join('') + '</tbody></table></div></div>';
      } else {
        var keys = m39Sort(D, dim, Object.keys(X.keys[dim]).filter(function (k) { return months.some(function (ym) { return X.I[ym + '|' + dim + '|' + k + '|N1']; }); }));
        var mLast = months.slice(-3);
        out += '<div class="card"><h3>' + esc(dims.filter(function (x) { return x[0] === dim; })[0][1]) + ' × 欄位（' + esc(mLast[0]) + '～' + esc(mLast[mLast.length - 1]) + '）</h3><div class="hwrap"><table class="t39 hm"><thead><tr><th>組別</th><th>筆數</th>' +
          F.map(function (f) { return '<th class="vt" title="' + esc(f.cond) + '">' + esc(f.name) + '</th>'; }).join('') + '</tr></thead><tbody>' +
          keys.map(function (k) { return '<tr><th>' + esc(m39Name(D, dim, k)) + '</th><td class="num">' + m39Get(X, mLast, dim, k, 'N1').n + '</td>' + F.map(function (f) {
            return m39Cell(f, m39Get(X, mLast, dim, k, f.code), D.minN, ' data-miss="' + f.code + '|' + mLast.join(',') + '|' + dim + '|' + esc(k) + '"'); }).join('') + '</tr>'; }).join('') +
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
              it.map(function (x) { return '<tr><td>' + esc(x.id) + '</td><td>' + esc(x.time) + '</td><td>' + esc(x.last4) + '</td><td>' + esc(m39Name(D, 'PACK', x.pack)) + '</td>' + (D.level >= 4 ? '<td>' + esc(x.name) + '</td>' : '') + '</tr>'; }).join('') + '</tbody></table>' : '<p class="note">無缺漏紀錄' + (D.level < 4 ? '（僅顯示本人紀錄）' : '') + '。</p>') +
            (rs.some(function (r) { return r.capped; }) ? '<p class="note">每月最多列 200 筆。</p>' : '') + '</div>';
          box.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }).catch(function (e) { box.innerHTML = '<div class="msg err">' + esc(e.message) + '</div>'; });
      }); });
    }
    function printNow() { document.body.classList.add('print-dash'); window.print(); setTimeout(function () { document.body.classList.remove('print-dash'); }, 500); }
  }

  /** v3.9：原儀表板保留為「明細（舊版）」；設定「新版儀表板」＝FALSE 時直接使用 */
  function viewDashboardLegacy(view) {
    var nowYm = today().slice(0, 7);
    var U = S.boot.user || {}, lvN = { L1: 1, L2: 2, L3: 3, L4: 4 }[U.level] || 1;
    var tabs = U.learner === 'UGY' ? [['LRN', '學習歷程']] : [['DEPT', '科總覽'], ['PACK', '疾病面向'], ['GERI', '高齡照護'], ['ME', '本人']]
      .concat(U.learner === 'PGY' || U.learner === 'TCH' || lvN >= 2 ? [['LRN', '學習歷程']] : [])
      .concat(lvN >= 2 ? [['TRAINEE', '同仁']] : []).concat([['KANBAN', '改善看板'], ['DQ', '資料品質'], ['DEV', '裝置與藥品']]);
    var V = S.dashView && tabs.some(function (t) { return t[0] === S.dashView; }) ? S.dashView : tabs[0][0];
    if (!S.dashQuick && !S.dashFrom) S.dashQuick = 'R12';
    view.innerHTML = '<div class="card no-print"><h2>成效儀表板</h2><div class="seg" role="tablist" aria-label="儀表板視圖">' +
      tabs.map(function (x) { return '<button type="button" role="tab" aria-selected="' + (V === x[0]) + '" data-view="' + x[0] + '" class="' + (V === x[0] ? 'on' : '') + '">' + x[1] + '</button>'; }).join('') +
      '</div><details class="dfilt"' + (window.innerWidth > 640 ? ' open' : '') + '><summary>篩選條件（區間、病人來源、項目）</summary><div class="filters"><div class="row three"><div><label class="f" for="dfrom">起始月份</label><select id="dfrom"></select></div><div><label class="f" for="dto">結束月份</label><select id="dto"></select></div>' +
      '<div><label class="f" for="dsrc">病人來源</label><select id="dsrc"><option value="ALL">全部來源</option></select></div></div>' +
      '<div class="seg quick" role="group" aria-label="快選區間">' + QUICK.map(function (q) { return '<button type="button" data-quick="' + q[0] + '" class="' + (S.dashQuick === q[0] ? 'on' : '') + '">' + q[1] + '</button>'; }).join('') + '</div>' +
      '<div id="dpWrap"><label class="f" for="dp" id="dpl">項目</label><select id="dp"></select></div></div></details>' +
      '<div class="actions-bar left"><button type="button" class="btn small ghost" id="dPrint">列印／存 PDF</button><button type="button" class="btn small ghost hidden" id="dCsv">下載 CSV</button></div>' +
      '<div class="note" id="dlast" role="status" aria-live="polite"></div></div><div id="dres"><div class="empty">載入中…</div></div>';
    var fillMonths = function (minYm) {
      var ms = [], m = nowYm, lo = minYm && minYm < ymShift(nowYm, -23) ? minYm : ymShift(nowYm, -23);
      while (m >= lo && ms.length < 240) { ms.push(m); m = ymShift(m, -1); }
      var opts = ms.map(function (x) { return '<option>' + x + '</option>'; }).join('');
      $('#dfrom').innerHTML = opts; $('#dto').innerHTML = opts;
      var r = S.dashQuick ? quickRange(S.dashQuick, nowYm, minYm) : { from: S.dashFrom, to: S.dashTo };
      if (r.from < lo) r.from = lo;
      $('#dfrom').value = r.from; $('#dto').value = r.to;
    };
    fillMonths(S.dashMinYm);
    var range = function () {
      var f = $('#dfrom').value, t = $('#dto').value;
      if (f > t) { var z = f; f = t; t = z; }
      var months = ymSeq(f, t), L = months.length;
      return { from: f, to: t, months: months, prev: ymSeq(ymShift(f, -L), ymShift(f, -1)), cut: S.boot.settings.spcCut || '2026-11', src: $('#dsrc').value || 'ALL' };
    };
    $$('[data-view]', view).forEach(function (b) { b.addEventListener('click', function () { S.dashView = b.getAttribute('data-view'); S.dashKey = ''; route(); }); });
    $$('[data-quick]', view).forEach(function (b) { b.addEventListener('click', function () {
      S.dashQuick = b.getAttribute('data-quick'); $$('[data-quick]', view).forEach(function (x) { x.classList.toggle('on', x === b); });
      var r = quickRange(S.dashQuick, nowYm, S.dashMinYm); $('#dfrom').value = r.from; $('#dto').value = r.to; load(); }); });
    ['#dfrom', '#dto'].forEach(function (s) { $(s).addEventListener('change', function () { S.dashQuick = ''; $$('[data-quick]', view).forEach(function (x) { x.classList.remove('on'); }); load(); }); });
    $('#dsrc').addEventListener('change', function () { S.dashSrc = this.value; load(); });
    $('#dPrint').addEventListener('click', function () {
      document.body.classList.add('print-dash');
      $$('details.ind, details.sub', $('#dres')).forEach(function (x) { x.open = true; });
      window.print();
      setTimeout(function () { document.body.classList.remove('print-dash'); }, 500);
    });
    var lastRows = [];
    $('#dCsv').addEventListener('click', function () { var R = range(); csvDownload('成效指標_' + (S.dashPack || 'ALL') + '_' + R.src + '_' + R.from + '_' + R.to + '.csv', lastRows); });
    var foot = function (d) {
      $('#dlast').innerHTML = '資料更新至 ' + esc(d.lastRun || '尚未彙總') + '，已排除測試病歷號。<details class="howcount"><summary>人次怎麼算</summary>疾病別人次＝同病人同日同疾病計 1；整體人次＝同病人同日計 1；紀錄筆數另列為工作量。卡片為區間內分子／分母合計，並與前一等長區間比較；人數少於 ' + S.boot.settings.minN + ' 人時暫不算比率。（規則版本 ' + esc(d.countRule || '—') + '）</details>';
      if (d.minYm && d.minYm !== S.dashMinYm) { S.dashMinYm = d.minYm; var f = $('#dfrom').value, t = $('#dto').value; fillMonths(d.minYm); if (!S.dashQuick) { $('#dfrom').value = f; $('#dto').value = t; } }
      if (d.sources) {
        var cur = S.dashSrc || 'ALL';
        $('#dsrc').innerHTML = ['ALL'].concat(d.sources).map(function (s) { return '<option value="' + esc(s) + '"' + (s === cur ? ' selected' : '') + '>' + esc(SRC_TXT[s] || s) + '</option>'; }).join('');
      }
    };
    var err = function (e) { $('#dres').innerHTML = '<div class="msg err">' + esc(e.message) + '</div>'; };
    var bindCommon = function () {
      $$('[data-goPack]', $('#dres')).forEach(function (b) { b.addEventListener('click', function () { S.dashView = 'PACK'; S.dashPack = b.getAttribute('data-goPack'); route(); }); });
      $$('[data-src]', $('#dres')).forEach(function (b) { b.addEventListener('click', function () { S.dashSrc = b.getAttribute('data-src'); $('#dsrc').value = S.dashSrc; load(); }); });
      $$('[data-widen]', $('#dres')).forEach(function (b) { b.addEventListener('click', function () { S.dashQuick = 'ALLT'; route(); }); });
      if ($('#spcBase')) $('#spcBase').addEventListener('change', function () { S.spcBase = this.value; load(); });
    };
    var load = function () {
      var R = range(), sel = $('#dp'), ym = R.to, from = R.from;
      S.dashFrom = R.from; S.dashTo = R.to;
      $('#dCsv').classList.toggle('hidden', !(V === 'DEPT' || V === 'PACK'));
      if (V === 'DEPT' || V === 'PACK') {
        $('#dpWrap').classList.toggle('hidden', V === 'DEPT');
        var pk = V === 'DEPT' ? 'ALL' : (sel.value && sel.value !== 'ALL' ? sel.value : (S.dashPack && S.dashPack !== 'ALL' ? S.dashPack : ''));
        var base = V === 'PACK' ? 'r24' : (S.spcBase || 'r24');
        Promise.all([vapi('dashboard', { pack: pk || 'ALL', from: R.from, to: R.to, src: R.src }), vapi('insight', { pack: pk || 'ALL', base: base }).catch(function () { return null; })]).then(function (dd) {
          var d = dd[0], ins = dd[1];
          if (V === 'PACK' && !pk) ins = null;
          var seen = {}, packs = (S.boot.packs || []).filter(function (p) { return p.code && !seen[p.code] && (seen[p.code] = 1); }).map(function (p) { return { code: p.code, name: p.name }; });
          d.packs.forEach(function (p) { if (p.code !== 'ALL' && !seen[p.code]) { seen[p.code] = 1; packs.push(p); } });
          if (V === 'PACK') {
            sel.innerHTML = packs.map(function (p) { return '<option value="' + esc(p.code) + '">' + esc(p.name) + '</option>'; }).join('');
            if (!pk) { if (!packs.length) { $('#dres').innerHTML = '<div class="empty">尚無面向資料</div>'; return; } S.dashPack = packs[0].code; sel.value = S.dashPack; return load(); }
            S.dashPack = pk; sel.value = pk;
          } else S.dashPack = 'ALL';
          foot(d); lastRows = d.rows.filter(function (r) { return r.ym >= R.from && r.ym <= R.to; });
          var B = byCodeOf(d.rows), g = function (c) { return B.by[c]; };
          var rangeTxt = R.from + '～' + R.to + '（' + R.months.length + ' 個月）｜' + (SRC_TXT[R.src] || R.src);
          var c1 = g('C1'), c0 = g('C0'), a1 = aggRange(c1, R.months) || { num: 0 }, p1 = aggRange(c1, R.prev), a0 = aggRange(c0, R.months) || { num: 0 };
          var uq = null; Object.keys(d.uniq || {}).forEach(function (k) { var u = d.uniq[k]; if (u.from === R.from && u.to === R.to) uq = u; });
          var nCard = function (title) {
            return '<div class="dcard kcard2"><div class="dk">' + esc(title) + '</div><div class="big">' + a1.num + '</div><div class="ds">' + (uq ? '不重複病人 ' + uq.patients + '　' : '<span class="note">不重複病人：快選區間提供</span>　') + '紀錄筆數 ' + a0.num + '</div>' +
              '<div class="dfoot">' + deltaN(a1.num, p1 ? p1.num : 0) + trendSvg(c1, R.months, 'n', R.cut) + '</div></div>';
          };
          var html = '<div class="print-head">' + esc(S.boot.settings.hospital || '') + '　' + esc(rangeTxt) + '（列印 ' + today() + '）</div>';
          if (V === 'DEPT') {
            var dz = (d.packSummary || []).filter(function (p) { return p.cls === '疾病' || p.cls === '跨職類'; });
            var tN = 0, tD = 0; dz.forEach(function (p) { if (p.tDen) { tN += p.tNum; tD += p.tDen; } });
            var tCard = '<div class="dcard kcard2"><div class="dk">疾病面向目標達成</div><div class="big">' + (tD ? Math.round(tN / tD * 1000) / 10 + '%' : '—') + '</div><div class="ds">' + (tD ? tN + '／' + tD + ' 人次（新平台月份；非疾病別用藥服務不計）' : '區間內無新平台月份或未設目標') + '</div></div>';
            // v3.0 V-1：首屏 9 項主顯；疾病面向與服務線人次分開
            var slN = (d.packSummary || []).filter(function (p) { return p.cls === '服務線'; }).reduce(function (a, p) { return a + p.n; }, 0);
            var dzN = dz.reduce(function (a, p) { return a + p.n; }, 0);
            var volCard = '<div class="dcard kcard2"><div class="dk">疾病面向人次</div><div class="big">' + dzN + '</div><div class="ds">非疾病別用藥服務（特殊製劑、小兒科用藥等）' + slN + '　整體 ' + a1.num + '　紀錄筆數 ' + a0.num + '</div>' +
              '<div class="dfoot">' + deltaN(a1.num, p1 ? p1.num : 0) + trendSvg(c1, R.months, 'n', R.cut) + '</div><div class="note">整體人次對前期；疾病面向含次面向與藥品唯一歸因</div></div>';
            html += '<div class="dcards kpi9">' + volCard + tCard +
              kpiCard('逐項教回首次答對', g('O3I'), R, '以項計；提示後答對不計入', { code: 'O3I' }) + kpiCard('用藥問題發現', g('M0'), R, '發現問題或不當用藥行為', { code: 'M0' }) +
              kpiCard('介入接受', g('M2'), R, '病人接受藥師修正建議', { code: 'M2' }) + kpiCard('追蹤時用藥問題已改善', g('M3'), R, '有不當用藥行為且已追蹤', { code: 'M3' }) +
              kpiCard('核心藥未自行中斷', g('G1'), R, '已完成追蹤者', { code: 'G1' }) + kpiCard('警訊複述', g('G2'), R, '已完成追蹤者', { code: 'G2' }) +
              kpiCard('追蹤完成', g('C6'), R, '到期之追蹤中已完成', { code: 'C6' }) + '</div>' +
              '<div class="row two dash2">' + funnelHtml(g, R) + sourceSplit(d) + '</div>' +
              heatmapHtml(d.packSummary || [], R) + smallMultiples(d.packSummary || [], d.defs, R) + serviceLines(d.packSummary || [], R);
          } else {
            var title = (sel.options[sel.selectedIndex] || {}).text || '', meta = (d.packs || []).filter(function (p) { return p.code === pk; })[0] || {};
            var t1 = g('T1'), tN2 = 0, tD2 = 0;
            if (t1) R.months.forEach(function (m) { var r = t1.m[m]; if (r && m >= R.cut && r.target) { tN2 += r.num || 0; tD2 += r.target; } });
            var kcodes = ['K1', 'K2', 'K3', 'K4', 'K5'].map(function (k) { return pk + '-' + k; }).filter(function (c) { return (d.defs || {})[c]; });
            var sg = SIG[pk];
            // v3.0：頁首三個共同數字＋該面向專屬主圖＋K1–K5（K5 平衡固定最右）＋追蹤漏斗＋本人層
            html += '<div class="card packhead"><h2>' + esc(title) + '</h2>' + (sg ? '<div class="pq">' + esc(sg.q) + '</div>' : '') + '<div class="note">' + esc(rangeTxt) + (meta.cls === '服務線' ? '｜非疾病別用藥服務：不計入疾病目標' : '') + (meta.period === '季' ? '｜低量面向：請以季或累計判讀，單月比率不具意義' : '') + (meta.pharm === false ? '｜跨職類照護：藥師非主責，以下不作藥師績效' : '') + '</div></div>' +
              '<div class="dcards three">' +
              '<div class="dcard kcard2"><div class="dk">人次對目標</div><div class="big">' + a1.num + '</div><div class="ds">' + (tD2 ? '目標達成 ' + Math.round(tN2 / tD2 * 1000) / 10 + '%（' + tN2 + '／' + tD2 + '，新平台月份）' : '未設每月目標') + '</div><div class="dfoot">' + deltaN(a1.num, p1 ? p1.num : 0) + trendSvg(c1, R.months, 'n', R.cut) + '</div></div>' +
              kpiCard('用藥問題發現', g('M0'), R, '發現問題或不當用藥行為', { code: 'M0' }) + kpiCard('追蹤完成', g('C6'), R, '到期之追蹤中已完成', { code: 'C6' }) + '</div>' +
              (sg ? '<div class="card sig"><h2>主圖：' + esc(sg.q) + '</h2><div id="sigBody">' + (sg.type === 'ladder' ? ladderHtml(pk, g, R, d.defs) : '<div class="empty">載入中…</div>') + '</div></div>' : '') +
              (kcodes.length ? '<div class="card"><h2>關鍵指標 K1–K5</h2><div class="note">K1、K2＝本次指導（藥師作業，不適用者不入分母）；K3、K4＝追蹤時病人狀況；K5＝平衡指標，越低越好。標「監測」者非藥師可控，只供觀察。</div><div class="dcards">' +
                kcodes.map(function (c) { var dd = d.defs[c]; return kpiCard(shortName(d.defs, c), g(c), R, dd.type, { code: c, tag: dd.nature !== '績效' ? dd.nature : (dd.main ? '主顯' : ''), lowGood: /K5$/.test(c) }); }).join('') + '</div></div>' : '') +
              funnelHtml(g, R);
            var mine = (d.person || []).filter(function (p) { return p.pack === pk && p.name === (S.boot.user || {}).name; });
            var my = mine.reduce(function (o, p) { o.ep += p.ep; o.n += p.n; o.due += p.due; o.done += p.done; return o; }, { ep: 0, n: 0, due: 0, done: 0 });
            html += '<div class="card"><h2>本人 × ' + esc(title) + '</h2>' + (my.n ? '<div class="ds">人次 <b>' + my.ep + '</b>（紀錄 ' + my.n + ' 筆）　追蹤到期 ' + my.due + '、已完成 ' + my.done + (my.due ? '（' + Math.round(my.done / my.due * 100) + '%）' : '') + '</div>' : '<div class="empty">所選區間本人在此面向尚無紀錄</div>') +
              '<div class="note">個人逐項教回、追蹤改善等完整指標見「本人」頁；不顯示他人姓名、不排名。</div></div>';
          }
          var people = {}; (d.person || []).forEach(function (p) { var k = p.name + '|' + p.pack; var o = people[k] = people[k] || { name: p.name, pack: p.packName || p.pack, n: 0, ep: 0, due: 0, done: 0 }; o.n += p.n; o.ep += p.ep; o.due += p.due; o.done += p.done; });
          var pl = Object.keys(people).map(function (k) { return people[k]; }).sort(function (a, b) { return a.name < b.name ? -1 : 1; });
          var ptable = d.level >= 2 && pl.length ? '<details class="card sub"><summary><h2>單位工作量（區間合計，依姓名排序，非排名）</h2></summary><div class="tablewrap"><table class="t"><thead><tr><th>人員</th><th>面向</th><th>人次</th><th>紀錄筆數</th><th>追蹤到期</th><th>追蹤完成</th></tr></thead><tbody>' +
            pl.map(function (p) { return '<tr><td>' + esc(p.name) + '</td><td>' + esc(p.pack) + '</td><td class="num">' + p.ep + '</td><td class="num">' + p.n + '</td><td class="num">' + p.due + '</td><td class="num">' + p.done + '</td></tr>'; }).join('') +
            '</tbody></table></div></details>' : '';
          $('#dres').innerHTML = html + (ins ? spcPanel(ins.spc, base, V === 'PACK') : '') + yearsTable(d.years, pk || 'ALL') +
            '<details class="card sub allind"><summary><h2>' + esc(V === 'DEPT' ? '科總覽' : (sel.options[sel.selectedIndex] || {}).text || '') + '：全部指標（' + esc(R.from + '～' + R.to) + '）</h2></summary>' + indicatorListRange(d.rows, R, d.defs, pk || 'ALL') + '</details>' + ptable;
          bindCommon();
          if (V === 'PACK' && SIG[pk] && SIG[pk].type !== 'ladder') vapi('signature', { pack: pk, from: R.from, to: R.to }).then(function (sd) {
            if (!$('#sigBody')) return; $('#sigBody').innerHTML = SIG[pk].type === 'device' ? deviceSigHtml(sd) : painSigHtml(sd);
          }).catch(function (e) { if ($('#sigBody')) $('#sigBody').innerHTML = '<div class="msg err">' + esc(e.message) + '</div>'; });
        }).catch(err);
      } else if (V === 'GERI') {
        $('#dpWrap').classList.add('hidden'); $('#dCsv').classList.remove('hidden');
        vapi('dashboard', { pack: 'GERI', from: R.from, to: R.to, src: R.src }).then(function (d) {
          foot(d); lastRows = d.rows.filter(function (r) { return r.ym >= R.from && r.ym <= R.to; });
          $('#dres').innerHTML = geriHtml(d, R) + '<details class="card sub allind"><summary><h2>高齡照護：全部指標</h2></summary>' + indicatorListRange(d.rows.filter(function (r) { return !/^GEH-/.test(r.code); }), R, d.defs, 'GERI') + '</details>';
          bindCommon();
        }).catch(err);
      } else if (V === 'LRN') {
        vapi('insight', { pack: 'ALL', base: 'r24' }).then(function (ins) {
          var ids = {}, people = [];
          ins.learners.forEach(function (r) { if (!ids[r.pid] && (r.type === 'PGY' || r.type === 'UGY' || r.self)) { ids[r.pid] = 1; people.push(r); } });
          $('#dpl').textContent = '學習者（可檢視者）';
          sel.innerHTML = people.map(function (p) { return '<option value="' + esc(p.pid) + '">' + esc(p.name + '｜' + (p.type === 'UGY' ? 'UGY 學生' : p.type === 'PGY' ? 'PGY 學員' : p.type) + (p.self ? '（本人）' : '')) + '</option>'; }).join('');
          $('#dpWrap').classList.toggle('hidden', people.length < 2);
          if (S.dashKey && ids[S.dashKey]) sel.value = S.dashKey;
          S.dashKey = sel.value;
          $('#dlast').textContent = '最後彙總：' + (ins.lastRun || '尚未執行') + '。學習歷程自授權名單「到職日」起累計（不受上方區間篩選）；人次＝同病人同日同面向計 1；PGY／UGY 只能看本人，臨床教師與管理者可看全部。';
          $('#dres').innerHTML = '<div class="card"><h2>學習歷程</h2>' + (people.length ? learnerPanel(ins.learners, sel.value) : '<div class="empty">尚無可檢視的學習者紀錄</div>') + '</div>';
        }).catch(err);
      } else if (V === 'KANBAN') {
        $('#dpWrap').classList.add('hidden');
        var drawK = function (d) {
          $('#dres').innerHTML = kanbanHtml(d);
          $$('[data-kb]', $('#dres')).forEach(function (f) {
            f.addEventListener('submit', function (e) {
              e.preventDefault();
              var b = f.querySelector('button'); b.disabled = true;
              vapi('kanban', { id: f.getAttribute('data-kb'), status: f.status.value, owner: f.owner.value, cause: f.cause.value, pdsa: f.pdsa.value })
                .then(function (d2) { toast('已更新看板卡片'); drawK(d2); }, function (e2) { b.disabled = false; toast(e2.message, 'err'); });
            });
          });
        };
        vapi('kanban', {}).then(drawK).catch(err);
      } else if (V === 'DQ') {
        $('#dpWrap').classList.add('hidden');
        vapi('insight', { pack: 'ALL', base: 'r24' }).then(function (ins) {
          $('#dlast').textContent = '最後彙總：' + (ins.lastRun || '尚未執行') + '。';
          $('#dres').innerHTML = contentPanel() + checksumLine(ins) + dqPanel(ins.dq);
        }).catch(err);
      } else if (V === 'ME' || V === 'TRAINEE') {
        vapi('dashboard', { pack: 'ALL', from: R.from, to: R.to, src: 'ALL' }).then(function (d) {
          foot(d);
          var people = d.people || [];
          if (V === 'TRAINEE') {
            $('#dpl').textContent = '同仁（可檢視者）';
            sel.innerHTML = people.map(function (p) { return '<option value="' + esc(p.pid) + '">' + esc(p.name + (p.self ? '（本人）' : '')) + '</option>'; }).join('');
            if (S.dashKey && people.some(function (p) { return p.pid === S.dashKey; })) sel.value = S.dashKey;
            S.dashKey = sel.value;
          } else $('#dpWrap').classList.add('hidden');
          var who = V === 'ME' ? people.filter(function (p) { return p.self; })[0] : people.filter(function (p) { return p.pid === sel.value; })[0];
          if (!who) { $('#dres').innerHTML = '<div class="empty">' + (V === 'ME' ? '所選區間尚無您的紀錄' : '沒有可檢視的同仁資料') + '</div>'; return; }
          var tot = {}; who.months.forEach(function (m) { Object.keys(m).forEach(function (k) { if (typeof m[k] === 'number') tot[k] = (tot[k] || 0) + m[k]; }); });
          var pkSet = {}; who.months.forEach(function (m) { (m.packs || []).forEach(function (p) { pkSet[p] = 1; }); });
          var epCard = '<div class="dcard"><div class="dk">PK-1 指導人次與疾病面向廣度</div><div class="big">' + (tot['人次'] || 0) + '</div><div class="ds">紀錄筆數 ' + (tot['件數'] || 0) + '（工作量）；指導過 <b>' + Object.keys(pkSet).length + '</b> 個疾病面向</div>' +
            '<div class="dfoot">' + (Object.keys(pkSet).length ? '<span class="note">' + esc(Object.keys(pkSet).map(packName).join('、')) + '</span>' : '') + '</div></div>';
          var cards = epCard + d.metrics.map(function (m) {
            var own = tot[m[3]] >= 1 ? pct(tot[m[2]] || 0, tot[m[3]]) : null, few = (tot[m[3]] || 0) < 5;
            var emp = /追蹤|裝置/.test(m[1]) ? '待追蹤回填' : '尚無紀錄';
            return '<div class="dcard"><div class="dk">' + esc((m[4] ? m[4] + ' ' : '') + m[1]) + '</div><div class="big">' + (own === null ? '<span class="empty-v">' + emp + '</span>' : few ? '<span class="small-n">人數太少（' + tot[m[3]] + ' 人）</span>' : own + '%') + '</div><div class="ds">區間 ' + (tot[m[2]] || 0) + '／' + (tot[m[3]] || 0) + '</div><div class="dfoot">' + band(d.dist[m[0]], few ? null : own) + '</div></div>';
          }).join('');
          var sup = function (m) { var a = m['督導_獨立'] || 0, b = m['督導_在場'] || 0, c = m['督導_覆核'] || 0, t = a + b + c; return { a: a, b: b, c: c, t: t }; };
          var months = R.months.map(function (m) { return who.months.filter(function (x) { return x.ym === m; })[0] || { ym: m }; });
          var trend = '<div class="tablewrap"><table class="t"><thead><tr><th>月份</th><th>人次</th><th>紀錄筆數</th><th>逐項教回答對</th><th>發現問題或不當行為</th><th>介入接受</th><th>追蹤準時</th><th>督導（獨立／在場／覆核）</th><th>填寫秒數中位數</th></tr></thead><tbody>' +
            months.filter(function (m) { return m['件數'] || m['追蹤到期數']; }).reverse().map(function (m) {
              var s2 = sup(m), r = function (a, b) { return b ? pct(a || 0, b) + '%<span class="note">　' + (a || 0) + '／' + b + '</span>' : '—'; };
              return '<tr><td>' + esc(m.ym) + '</td><td class="num">' + (m['人次'] || 0) + '</td><td class="num">' + (m['件數'] || 0) + '</td><td>' + r(m['逐項答對'], m['逐項分母']) + '</td><td>' + r(m['發現件數'], m['件數']) + '</td><td>' + r(m['介入接受'], m['介入分母']) +
                '</td><td>' + r(m['追蹤準時'], m['追蹤到期數']) + '</td><td>' + (s2.t ? '<span class="stack" role="img" aria-label="' + esc('獨立 ' + s2.a + '、在場 ' + s2.b + '、覆核 ' + s2.c) + '"><span class="s1" style="flex:' + s2.a + '"></span><span class="s2" style="flex:' + s2.b + '"></span><span class="s3" style="flex:' + s2.c + '"></span></span> ' + s2.a + '／' + s2.b + '／' + s2.c : '—') +
                '</td><td class="num">' + (m.secMed === null || m.secMed === undefined ? '—' : m.secMed) + '</td></tr>';
            }).join('') + '</tbody></table></div>';
          var st = sup(tot);
          $('#dres').innerHTML = '<div class="print-head">' + esc(S.boot.settings.hospital || '') + '　' + (V === 'ME' ? '藥師個人成效' : '學習護照：' + esc(who.name)) + '　' + esc(R.from) + '～' + esc(R.to) + '（列印 ' + today() + '）</div>' +
            '<div class="card"><h2>' + (V === 'ME' ? '我的成效' : esc(who.name)) + '（' + esc(R.from + '～' + R.to) + '）</h2><div class="note">藍點＝' + (V === 'ME' ? '本人' : '此同仁') + '；灰帶＝科內四分位區間；直線＝中位數。分布只含區間分母 ≥5 的同仁，不顯示姓名、不排名。</div>' +
            '<div class="dcards">' + cards + '</div><div class="note">自我檢核（只給本人參考）：單筆填寫時間中位數見下方逐月明細；單日紀錄 ≥40 筆的天數見「資料品質」。</div></div>' +
            (V === 'TRAINEE' ? '<div class="card"><h2>督導方式累計</h2><div class="ds">獨立 ' + st.a + '　教師在場 ' + st.b + '　教師事後覆核 ' + st.c +
              (st.t ? '　（獨立占 ' + pct(st.a, st.t) + '%，可作信任等級之參考，非判定）' : '　（尚無督導方式紀錄）') + '</div></div>' : '') +
            '<div class="card"><h2>逐月明細</h2>' + trend + '</div>';
        }).catch(err);
      } else {
        $('#dpWrap').classList.remove('hidden');
        var dim = S.dashDim || 'DEVICE';
        $('#dpl').innerHTML = '<select id="ddim" aria-label="維度">' + [['DEVICE', '裝置類型'], ['DRUG', '藥品'], ['ATC', '藥品類別（ATC 4 碼）']].map(function (x) { return '<option value="' + x[0] + '"' + (dim === x[0] ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select>';
        $('#ddim').addEventListener('change', function () { S.dashDim = this.value; S.dashKey = ''; load(); });
        S.dashKey = sel.value || S.dashKey || '';
        vapi('dashDrug', { dim: dim, key: S.dashKey, from: from, to: ym }).then(function (d) {
          if (!d.keys.length) { $('#dres').innerHTML = '<div class="empty">尚無技巧評估資料</div>'; sel.innerHTML = ''; return; }
          sel.innerHTML = d.keys.map(function (k) { return '<option value="' + esc(k.key) + '">' + esc(k.name || k.key) + '（' + k.n + ' 次）</option>'; }).join('');
          if (!d.key) { S.dashKey = d.keys[0].key; return load(); }
          sel.value = d.key;
          $('#dlast').textContent = '最後彙總：' + (d.lastRun || '尚未執行') + '。這裡每一筆是「一次技巧評估」（不是一位病人）；分母少於 ' + S.boot.settings.minN + ' 筆時不算比率，只列筆數。';
          $('#dres').innerHTML = '<div class="card"><h2>' + esc(sel.options[sel.selectedIndex].text) + '</h2>' + indicatorListRange(d.rows, R, {}) + '</div>';
        }).catch(err);
      }
    };
    $('#dp').addEventListener('change', function () { if (V === 'TRAINEE' || V === 'DEV' || V === 'LRN') S.dashKey = this.value; load(); });
    load();
  }

  start();
})();
