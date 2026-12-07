/* 모의고사랩 계정 층 (모든 페이지, 꼬리말에서 defer) — 백엔드(/api, Cloudflare Pages Functions)가 있을 때만 켜진다.
 *  - 백엔드 확인: GET api/status 한 번. 정적 서버·백엔드 없는 배포는 빌드가 넣은 site/api/status({"app":"static"})를 받아 조용히 꺼진다
 *    (콘솔 오류 없음). 꺼졌다는 판단은 이 탭(sessionStorage)에 5분 동안 기억한다.
 *  - 머리말 계정 단추(로그인 / 머리글자 동그라미 + 포인트) → 메뉴(포인트·출석·내 학습·커뮤니티·방·로그아웃)
 *  - 로그인 시트: Google Identity Services(필요할 때만 스크립트를 불러옴), 카카오(서버에 KAKAO_REST_KEY가 있을 때만 — 인가 코드 방식이라
 *    /api/auth/kakao/start로 이동했다가 ?login=kakao[&bonus=N] / ?login=kakao_error&why=…를 달고 돌아온다), 개발용 로그인(서버가 dev_login일 때만)
 *  - 백엔드 없는 배포(GitHub Pages 등)에 config "backend_origin"이 있으면: 머리말에 '로그인' 링크만 — 같은 페이지의 계정 서버 사이트로 보낸다
 *  - 기록 동기화: 로그인 후 이 브라우저의 기록(풀이·VOCA·레슨·강의)을 한 번 올릴지 묻고, 이후 바뀐 것만 주고받는다
 *  - 응시 토큰: 실행기가 보내는 mocklab:run-start / mocklab:run-submit 이벤트를 받아 서버에 시작·제출을 알린다(포인트·순위표)
 *  공개 API: window.MocklabAccount  { ready, available, user, api(), openLogin(), logout(), refresh(), on(), toast() }
 *  서비스 워커는 /api/*를 저장하지 않는다(tools/sw_template.js). 쿠키는 HttpOnly라 이 스크립트도 읽지 못한다. */
(function () {
  "use strict";
  const me = document.currentScript;
  const ROOT = (me && me.dataset.root) || "./";
  const ORIGIN = ((me && me.dataset.backendOrigin) || "").replace(/\/+$/, "");   // 계정 서버가 있는 다른 사이트(정적 배포용)
  const API = new URL(ROOT + "api/", location.href).href;
  const ss = { get(k) { try { return sessionStorage.getItem(k); } catch (_) { return null; } }, set(k, v) { try { sessionStorage.setItem(k, v); } catch (_) {} } };
  const ls = {
    get(k) { try { return localStorage.getItem(k); } catch (_) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); return true; } catch (_) { return false; } },
    del(k) { try { localStorage.removeItem(k); } catch (_) {} },
    keys() { try { return Object.keys(localStorage); } catch (_) { return []; } },
  };
  const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  const fmtP = (n) => (+n || 0).toLocaleString("ko-KR") + "P";
  const COLORS = ["#1F3A68", "#2E6B5A", "#8A3D52", "#8A6630", "#3D5A8A", "#6B4E9B", "#2B7A4C", "#B8412A"];
  const listeners = {};
  let resolveReady;

  const Acct = window.MocklabAccount = {
    available: false, user: null, config: null, root: ROOT,
    ready: new Promise((r) => (resolveReady = r)),
    api, openLogin, logout, refresh, on, toast, attend, color: (i) => COLORS[(+i || 0) % COLORS.length],
  };

  function on(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); }
  function emit(ev, d) { (listeners[ev] || []).forEach((f) => { try { f(d); } catch (e) { console.warn(e); } }); window.dispatchEvent(new CustomEvent("mocklab:" + ev, { detail: d })); }
  function toast(msg, opts) { if (window.MocklabApp && window.MocklabApp.toast) window.MocklabApp.toast(msg, opts); }

  /* ---------- 기기 id (상한 계산용, 위조 가능 — 보안 수단 아님) ---------- */
  function deviceId() {
    let d = ls.get("mocklab-device");
    if (!d || !/^[a-z0-9-]{8,40}$/.test(d)) { d = "d" + Math.random().toString(36).slice(2, 12) + Date.now().toString(36); ls.set("mocklab-device", d); }
    return d;
  }

  /* ---------- API ---------- */
  async function api(path, opt) {
    opt = opt || {};
    const init = { method: opt.method || "GET", credentials: "same-origin", headers: { "X-Mocklab": "1", "X-Mocklab-Device": deviceId() } };
    if (opt.json !== undefined) { init.method = opt.method || "POST"; init.headers["Content-Type"] = "application/json"; init.body = JSON.stringify(opt.json); }
    else if (opt.body !== undefined) { init.method = opt.method || "POST"; init.body = opt.body; Object.assign(init.headers, opt.headers || {}); }
    let r;
    try { r = await fetch(API + path, init); } catch (e) { const err = new Error("서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요."); err.code = "network"; throw err; }
    let d = null;
    try { d = await r.json(); } catch (e) { d = null; }
    if (!r.ok || !d || d.ok === false) {
      const err = new Error((d && d.error) || `오류 ${r.status}`);
      err.status = r.status; err.code = d && d.code; err.data = d;
      if (r.status === 401 && Acct.user) { Acct.user = null; renderHeader(); }
      throw err;
    }
    return d;
  }

  /* ---------- 시작 ---------- */
  async function init() {
    const off = ss.get("mocklab-api-off");
    if (off && Date.now() - +off < 5 * 60 * 1000 && !/[?&]api=1/.test(location.search)) return done(false);
    let st = null;
    try {
      const r = await fetch(API + "status", { credentials: "same-origin", cache: "no-store" });
      if (r.ok) st = await r.json().catch(() => null);
    } catch (e) { st = null; }
    if (!st || st.app !== "mocklab-api") { ss.set("mocklab-api-off", String(Date.now())); return done(false); }
    Acct.available = true;
    Acct.user = st.user || null;
    await loadCSS();
    renderHeader();
    done(true);
    const back = loginReturn();
    if (Acct.user) afterLogin(back === "ok");
  }
  /* 카카오 로그인에서 돌아옴: ?login=kakao[&bonus=N] 또는 ?login=kakao_error&why=… → 알림 후 주소에서 지운다 */
  function loginReturn() {
    const q = new URLSearchParams(location.search);
    const v = q.get("login");
    if (!v || !/^kakao/.test(v)) return "";
    const bonus = +q.get("bonus") || 0, why = q.get("why") || "";
    ["login", "bonus", "why"].forEach((k) => q.delete(k));
    try { history.replaceState(history.state, "", location.pathname + (q.toString() ? "?" + q : "") + location.hash); } catch (e) {}
    if (v === "kakao" && Acct.user) {
      toast(bonus ? `반가워요, ${Acct.user.nickname}님! 첫 로그인 +${bonus}P` : `${Acct.user.nickname}님, 카카오로 로그인했어요.`);
      emit("account", { available: true, user: Acct.user, login: true });
      return "ok";
    }
    const MSG = { denied: "카카오 로그인을 취소했어요.", state: "로그인 시간이 지났거나 다른 창에서 시작했어요. 다시 시도해 주세요.", banned: "이용이 제한된 계정이에요.",
      rate: "로그인 시도가 너무 잦아요. 잠시 뒤 다시 해 주세요.", not_configured: "카카오 로그인이 아직 설정되지 않았어요." };
    setTimeout(() => toast(MSG[why] || "카카오 로그인에 실패했어요. 잠시 뒤 다시 해 주세요."), 300);
    return "error";
  }
  function done(av) {
    if (!av && ORIGIN && ORIGIN !== location.origin) remoteLogin();
    document.documentElement.classList.toggle("has-api", av);
    resolveReady({ available: av, user: Acct.user });
    emit("account", { available: av, user: Acct.user });
  }
  function loadCSS() {
    return new Promise((res) => {
      if (document.querySelector('link[data-acct-css]')) return res();
      const l = document.createElement("link");
      l.rel = "stylesheet"; l.href = ROOT + "assets/account.css"; l.dataset.acctCss = "1";
      l.onload = l.onerror = () => res();
      document.head.appendChild(l);
      setTimeout(res, 1500);
    });
  }

  async function refresh() {
    if (!Acct.available) return null;
    try { const d = await api("me"); Acct.user = d.user; } catch (e) { if (e.status === 401) Acct.user = null; }
    renderHeader();
    emit("account", { available: true, user: Acct.user });
    return Acct.user;
  }

  /* 정적 배포 + backend_origin: 로그인·포인트·모두의 모의고사는 계정 서버 사이트(같은 페이지)에서 */
  function remoteLogin() {
    const el = document.getElementById("lab-acct");
    if (!el) return;
    let rel = "";
    try {
      const base = new URL(ROOT, location.href).pathname;
      rel = location.pathname.startsWith(base) ? location.pathname.slice(base.length) : "";
    } catch (e) { rel = ""; }
    if (!/^[\w\-./%]*$/.test(rel)) rel = "";
    loadCSS().then(() => {
      el.hidden = false;
      document.documentElement.classList.add("has-acct");
      const host = ORIGIN.replace(/^https?:\/\//, "");
      el.innerHTML = `<a class="lab-acct-login" href="${esc(ORIGIN + "/" + rel + location.search)}" title="로그인·포인트·모두의 모의고사는 ${esc(host)}에서 열려요">로그인</a>`;
    });
  }

  /* ---------- 머리말 ---------- */
  const slot = () => document.getElementById("lab-acct");
  let menuOpen = false;
  function renderHeader() {
    const el = slot();
    if (!el) return;
    el.hidden = false;
    document.documentElement.classList.add("has-acct");
    const u = Acct.user;
    if (!u) {
      el.innerHTML = `<button type="button" class="lab-acct-login" data-acct="login">로그인</button>`;
      return;
    }
    el.innerHTML = `<button type="button" class="lab-acct-btn" data-acct="menu" aria-haspopup="menu" aria-expanded="false" aria-label="내 계정 메뉴 (${esc(u.nickname)}, ${fmtP(u.balance)})">
        <span class="lab-av" style="--av:${COLORS[u.color % COLORS.length]}" aria-hidden="true">${esc(u.initial)}</span><span class="lab-acct-pts">${fmtP(u.balance)}</span></button>
      <div class="lab-acct-menu" role="menu" hidden>
        <div class="lab-acct-who"><span class="lab-av lg" style="--av:${COLORS[u.color % COLORS.length]}" aria-hidden="true">${esc(u.initial)}</span>
          <div><b>${esc(u.nickname)}</b><small>${u.role === "admin" ? "관리자 · " : ""}${u.provider === "google" ? "Google 계정" : u.provider === "kakao" ? "카카오 계정" : u.provider === "dev" ? "개발용 계정" : esc(u.provider)}</small></div></div>
        <div class="lab-acct-bal"><span>내 포인트</span><b data-acct-bal>${fmtP(u.balance)}</b></div>
        <button type="button" role="menuitem" class="lab-acct-attend" data-acct="attend"${u.attended_today ? " disabled" : ""}>${u.attended_today ? "오늘 출석 완료" : "출석 체크 하기"}</button>
        <a role="menuitem" href="${ROOT}me.html#account">내 학습 · 포인트 내역</a>
        <a role="menuitem" href="${ROOT}community/index.html">모두의 모의고사</a>
        <a role="menuitem" href="${ROOT}community/index.html?tab=mine">내 모의고사·강의</a>
        <a role="menuitem" href="${ROOT}agent.html">Agent 창으로 만들기</a>
        <a role="menuitem" href="${ROOT}community/rooms.html">방</a>
        <a role="menuitem" href="${ROOT}points.html">포인트 안내</a>
        <a role="menuitem" href="${ROOT}account.html">계정 설정</a>
        ${u.role === "admin" ? `<a role="menuitem" href="${ROOT}community/admin.html">운영 관리</a>` : ""}
        <button type="button" role="menuitem" data-acct="logout">로그아웃</button>
      </div>`;
  }
  function setMenu(open) {
    const el = slot(); if (!el) return;
    const m = el.querySelector(".lab-acct-menu"), b = el.querySelector(".lab-acct-btn");
    if (!m || !b) return;
    menuOpen = open; m.hidden = !open; b.setAttribute("aria-expanded", String(open));
    if (open) { const f = m.querySelector("button:not([disabled]),a"); if (f) f.focus(); }
  }
  document.addEventListener("click", (ev) => {
    const t = ev.target.closest("[data-acct]");
    if (!t) { if (menuOpen && !ev.target.closest(".lab-acct-menu")) setMenu(false); return; }
    const act = t.dataset.acct;
    if (act === "login") openLogin();
    else if (act === "menu") setMenu(!menuOpen);
    else if (act === "logout") logout();
    else if (act === "attend") attend(t);
  });
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") { if (menuOpen) { setMenu(false); const b = document.querySelector(".lab-acct-btn"); if (b) b.focus(); } closeSheet(); }
  });

  async function attend(btn) {
    try {
      const d = await api("me/attend", { json: {} });
      if (Acct.user) { Acct.user.balance = d.balance; Acct.user.attended_today = true; }
      toast(d.added ? `출석 체크 +${d.added}P` : d.capped ? "이 네트워크에서 오늘 쌓을 수 있는 포인트를 다 썼어요." : "오늘은 이미 출석했어요.");
      renderHeader(); emit("points", { balance: d.balance });
    } catch (e) { toast(e.message); }
    void btn;
  }

  async function logout() {
    try { await api("auth/logout", { json: {} }); } catch (e) { /* 이미 끝난 세션 */ }
    Acct.user = null;
    renderHeader();
    emit("account", { available: true, user: null });
    toast("로그아웃했어요.");
  }

  /* ---------- 로그인 시트 ---------- */
  let sheet = null, lastFocus = null;
  function closeSheet() {
    if (!sheet || sheet.hidden) return;
    sheet.hidden = true;
    document.documentElement.classList.remove("acct-sheet-open");
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  async function openLogin(reason) {
    if (!Acct.available) { toast("지금은 로그인 서버에 연결할 수 없어요."); return; }
    lastFocus = document.activeElement;
    if (!Acct.config) { try { Acct.config = await api("auth/config"); } catch (e) { Acct.config = { google_client_id: "", dev_login: false }; } }
    const cfg = Acct.config;
    if (!sheet) {
      sheet = document.createElement("div");
      sheet.className = "acct-sheet";
      sheet.innerHTML = `<div class="acct-sheet-card" role="dialog" aria-modal="true" aria-labelledby="acct-sheet-t"><div class="acct-sheet-h"><h2 id="acct-sheet-t">로그인</h2>
        <button type="button" class="acct-x" data-sheet="close" aria-label="닫기"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg></button></div><div class="acct-sheet-b"></div></div>`;
      document.body.appendChild(sheet);
      sheet.addEventListener("click", (ev) => { if (ev.target === sheet || ev.target.closest('[data-sheet="close"]')) closeSheet(); });
      sheet.addEventListener("submit", devSubmit);
    }
    const b = sheet.querySelector(".acct-sheet-b");
    b.innerHTML = `${reason ? `<p class="acct-reason">${esc(reason)}</p>` : ""}
      <ul class="acct-why"><li>모의고사를 풀고 출석하면 <b>포인트</b>가 쌓여요</li><li>포인트로 <b>나만의 모의고사·강의</b>를 만들어 <b>모두의 모의고사</b>에 올리고, 다른 사람이 풀면 포인트를 받아요</li><li>풀이 기록이 <b>다른 기기</b>에서도 이어져요</li></ul>
      <div class="acct-providers">
        ${cfg.google_client_id ? `<div class="acct-google" id="acct-google"><span class="acct-loading">Google 로그인 단추를 불러오는 중…</span></div>` : `<p class="acct-off">Google 로그인은 아직 설정되지 않았어요.</p>`}
        ${cfg.kakao ? `<a class="acct-kakao" href="${esc(API + "auth/kakao/start?return=" + encodeURIComponent(location.pathname + location.search + location.hash))}"><svg viewBox="0 0 18 18" aria-hidden="true"><path d="M9 1.6C4.6 1.6 1 4.4 1 7.9c0 2.2 1.5 4.2 3.7 5.3l-.9 3.4c-.1.3.3.5.5.4l4.1-2.7h.6c4.4 0 8-2.8 8-6.4S13.4 1.6 9 1.6z"/></svg><span>카카오 로그인</span></a>` : ""}
        ${cfg.dev_login ? `<form class="acct-dev" data-dev><label for="acct-dev-name">개발용 로그인 <small>이 PC에서 띄운 개발 서버에서만</small></label><div><input id="acct-dev-name" name="name" value="tester" maxlength="30" autocomplete="off"><button type="submit">들어가기</button></div></form>` : ""}
      </div>
      <p class="acct-fine">로그인하지 않아도 모든 모의고사를 풀 수 있어요. 로그인하면 <a href="${ROOT}terms.html">이용약관</a>과 <a href="${ROOT}privacy.html">개인정보처리방침</a>에 동의한 것으로 봐요. Google에서는 이메일·이름·계정 번호만, 카카오에서는 닉네임·회원번호만 받아요.</p>
      <p class="acct-err" role="alert" hidden></p>`;
    sheet.hidden = false;
    document.documentElement.classList.add("acct-sheet-open");
    const f = sheet.querySelector("#acct-dev-name") || sheet.querySelector(".acct-x");
    if (f) f.focus();
    if (cfg.google_client_id) mountGoogle(cfg.google_client_id);
  }
  function sheetErr(msg) { const p = sheet && sheet.querySelector(".acct-err"); if (p) { p.hidden = !msg; p.textContent = msg || ""; } }

  let gisLoading = null;
  function loadGIS() {
    if (window.google && window.google.accounts && window.google.accounts.id) return Promise.resolve();
    if (gisLoading) return gisLoading;
    gisLoading = new Promise((res, rej) => {
      const s = document.createElement("script");
      s.src = "https://accounts.google.com/gsi/client"; s.async = true; s.defer = true;
      s.onload = () => res(); s.onerror = () => { gisLoading = null; rej(new Error("Google 로그인 스크립트를 불러오지 못했어요.")); };
      document.head.appendChild(s);
    });
    return gisLoading;
  }
  async function mountGoogle(clientId) {
    const box = sheet.querySelector("#acct-google");
    try {
      await loadGIS();
      window.google.accounts.id.initialize({ client_id: clientId, callback: onGoogle, ux_mode: "popup", auto_select: false, itp_support: true, use_fedcm_for_prompt: true });
      box.innerHTML = "";
      const th = document.documentElement.dataset.theme, dark = th ? th === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;   // 사이트 테마 선택을 따른다
      window.google.accounts.id.renderButton(box, { type: "standard", theme: dark ? "filled_black" : "outline", size: "large", text: "continue_with", shape: "pill", locale: "ko", width: Math.min(320, Math.max(200, box.clientWidth || 300)) });
    } catch (e) { box.innerHTML = `<p class="acct-off">${esc(e.message)}</p>`; }
  }
  async function onGoogle(resp) {
    sheetErr("");
    try { const d = await api("auth/google", { json: { credential: resp.credential } }); loggedIn(d); }
    catch (e) { sheetErr(e.message); }
  }
  async function devSubmit(ev) {
    if (!ev.target.matches("[data-dev]")) return;
    ev.preventDefault();
    sheetErr("");
    try { const d = await api("auth/dev", { json: { name: ev.target.elements.name.value } }); loggedIn(d); }
    catch (e) { sheetErr(e.message); }
  }
  function loggedIn(d) {
    Acct.user = d.user;
    closeSheet();
    renderHeader();
    toast(d.bonus ? `반가워요, ${d.user.nickname}님! 첫 로그인 +${d.bonus}P` : `${d.user.nickname}님, 로그인했어요.`);
    emit("account", { available: true, user: Acct.user, login: true });
    afterLogin(true);
  }

  /* ---------- 기록 동기화 ---------- */
  // 서버(backend/src/account.ts SYNC_KEY)와 같은 목록: 풀이 기록·VOCA·레슨·강의·사전·맞춤 연습 (진행 중 답안·설정·캐시는 빼고)
  const SYNC_KEY = /^(mocklab-(teps-v1|voca-v1|lessons-v1|lectures-v1|dict-v1|exam-[a-z0-9-]+-v1|practice-[a-z0-9-]+)|hy-grad-eng-mock-v1)$/;
  const hash = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); };
  const localKeys = () => ls.keys().filter((k) => SYNC_KEY.test(k) && (ls.get(k) || "").length > 2);
  const prefKey = () => `mocklab-sync-${Acct.user.id}`;
  const stateKey = () => `mocklab-sync-state-${Acct.user.id}`;

  function mergeVal(local, server) {
    let a, b;
    try { a = JSON.parse(local); b = JSON.parse(server); } catch (e) { return server; }
    const m = mergeObj(a, b);
    return JSON.stringify(m);
  }
  function histKey(h) { return [h.id, h.at, h.attemptId, h.gradedAt, h.set].map((x) => (x == null ? "" : String(x))).join("|"); }
  function mergeObj(a, b) {
    if (Array.isArray(a) && Array.isArray(b)) {
      if (a.every((x) => x && typeof x === "object") && b.every((x) => x && typeof x === "object")) {
        const seen = new Map();
        for (const x of [...b, ...a]) seen.set(histKey(x) || JSON.stringify(x), x);
        return [...seen.values()].sort((x, y) => (+x.at || +x.attemptId || 0) - (+y.at || +y.attemptId || 0));
      }
      return [...new Set([...b, ...a].map((x) => JSON.stringify(x)))].map((x) => JSON.parse(x));
    }
    if (a && b && typeof a === "object" && typeof b === "object") {
      const out = { ...b };
      for (const k of Object.keys(a)) out[k] = k in b ? mergeObj(a[k], b[k]) : a[k];
      return out;
    }
    if (typeof a === "number" && typeof b === "number") return Math.max(a, b);   // 진행 수치는 큰 쪽
    return a === undefined ? b : a;                                              // 그 밖에는 이 기기 값
  }

  async function afterLogin(fresh) {
    const u = Acct.user;
    if (!u) return;
    const pref = ls.get(prefKey());
    if (pref === "off") return;
    if (!pref) {
      const keys = localKeys();
      if (!keys.length) { ls.set(prefKey(), "on"); return sync(); }
      return askImport(keys, fresh);
    }
    setTimeout(sync, fresh ? 0 : 1200);
  }

  function askImport(keys) {
    const names = { "mocklab-teps-v1": "TEPS 풀이", "mocklab-voca-v1": "VOCA 진행", "mocklab-lessons-v1": "레슨 진행", "mocklab-lectures-v1": "강의 진행", "hy-grad-eng-mock-v1": "한양대 모의고사", "mocklab-dict-v1": "사전 기록" };
    const label = [...new Set(keys.map((k) => names[k] || (/^mocklab-exam-/.test(k) ? "모의고사 풀이" : /^mocklab-practice-/.test(k) ? "맞춤 연습" : "학습 기록")))].join(" · ");
    const box = document.createElement("div");
    box.className = "acct-import";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-labelledby", "acct-import-t");
    box.innerHTML = `<b id="acct-import-t">이 브라우저의 학습 기록을 계정에 올릴까요?</b><p>${esc(label)} — 올리면 다른 기기에서 로그인해도 이어서 볼 수 있어요. 올리지 않아도 이 브라우저에는 그대로 남아요.</p>
      <div><button type="button" class="go" data-imp="yes">올리기</button><button type="button" data-imp="later">나중에</button><button type="button" data-imp="no">이 브라우저는 안 올리기</button></div>`;
    document.body.appendChild(box);
    box.addEventListener("click", async (ev) => {
      const b = ev.target.closest("[data-imp]"); if (!b) return;
      const v = b.dataset.imp;
      box.remove();
      if (v === "later") return;
      if (v === "no") { ls.set(prefKey(), "off"); toast("이 브라우저의 기록은 올리지 않을게요. 계정 설정에서 바꿀 수 있어요."); return; }
      ls.set(prefKey(), "on");
      try {
        const items = {}; keys.forEach((k) => (items[k] = ls.get(k)));
        await api("sync", { json: { items, import: true } });
        const st = {}; keys.forEach((k) => (st[k] = hash(items[k])));
        ls.set(stateKey(), JSON.stringify(st));
        toast(`학습 기록 ${keys.length}개를 계정에 올렸어요.`);
        sync();
      } catch (e) { toast("기록을 올리지 못했어요: " + e.message); }
    });
  }

  let syncing = false;
  async function sync() {
    if (!Acct.user || syncing || ls.get(prefKey()) !== "on") return;
    syncing = true;
    try {
      const st = JSON.parse(ls.get(stateKey()) || "{}");
      const since = +(st.__pulled || 0);
      const d = await api("sync" + (since ? `?since=${since}` : ""));
      let pulled = 0;
      for (const [k, v] of Object.entries(d.items || {})) {
        if (!SYNC_KEY.test(k)) continue;
        const local = ls.get(k);
        const val = local && local !== v.value ? mergeVal(local, v.value) : v.value;
        if (val !== local) { ls.set(k, val); pulled++; }
        st[k] = hash(v.value);
      }
      const push = {};
      for (const k of localKeys()) { const v = ls.get(k); if (st[k] !== hash(v)) push[k] = v; }
      if (Object.keys(push).length) {
        await api("sync", { json: { items: push } });
        for (const k of Object.keys(push)) st[k] = hash(push[k]);
      }
      st.__pulled = d.now;
      ls.set(stateKey(), JSON.stringify(st));
      if (pulled) emit("synced", { pulled });
    } catch (e) { /* 다음에 다시 */ }
    finally { syncing = false; }
  }
  Acct.sync = sync;
  Acct.syncPref = (v) => { if (Acct.user) { if (v) ls.set(prefKey(), v); return ls.get(prefKey()); } return null; };
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden" && Acct.user) sync(); });

  /* ---------- 응시 토큰: 실행기 이벤트 → 서버 ---------- */
  const tokKey = (k, id) => `mocklab-attempt:${k}:${id}`;
  window.addEventListener("mocklab:run-start", async (ev) => {
    const d = ev.detail || {};
    await Acct.ready;
    if (!Acct.available || !d.kind || !d.exam_id || (d.kind === "official" && !Acct.user)) return;
    try {
      const r = await api("attempts", { json: { kind: d.kind, exam_id: d.exam_id } });
      ls.set(tokKey(d.kind, d.exam_id), JSON.stringify({ token: r.token, at: Date.now(), user: Acct.user ? Acct.user.id : null }));
    } catch (e) { /* 토큰 없이도 풀이는 계속 */ }
  });
  window.addEventListener("mocklab:run-submit", async (ev) => {
    const d = ev.detail || {};
    await Acct.ready;
    if (!Acct.available || !d.kind || !d.exam_id) return;
    const raw = ls.get(tokKey(d.kind, d.exam_id));
    if (!raw) { emit("attempt", { kind: d.kind, exam_id: d.exam_id, res: null, why: "no_token" }); return; }
    ls.del(tokKey(d.kind, d.exam_id));
    let t; try { t = JSON.parse(raw); } catch (e) { return; }
    try {
      const r = await api(`attempts/${encodeURIComponent(t.token)}/finish`, { json: { ans: d.ans || {}, answered: d.answered, score: d.total, max: d.max } });
      if (Acct.user && r.balance != null) { Acct.user.balance = r.balance; renderHeader(); }
      if (r.valid && r.reward && r.reward.self) toast(`모의고사 완료 +${r.reward.self}P`);
      else if (!r.valid && r.why === "too_fast") toast("너무 빨리 끝나서 이번 풀이는 포인트·순위에 들어가지 않아요.");
      else if (!r.valid && r.why === "too_few_answers") toast("문항의 60% 이상에 답해야 완료로 인정돼요.");
      else if (r.guest && d.kind === "community") toast("로그인하고 풀면 포인트가 쌓이고 순위표에 올라가요.", { action: "로그인", onAction: () => openLogin() });
      emit("attempt", { kind: d.kind, exam_id: d.exam_id, res: r });
      if (Acct.user) sync();
    } catch (e) { emit("attempt", { kind: d.kind, exam_id: d.exam_id, res: null, error: e.message }); }
  });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
