/* 모의고사랩 앱 층(모든 페이지, defer): 서비스 워커 등록·새 버전 알림·앱 설치 안내·키보드 대응·오프라인 저장.
 *  - ?nosw  : 서비스 워커를 끄고(등록 해제 + 캐시 삭제) 이 브라우저에서는 계속 끈 채로 둔다. ?sw=1 로 다시 켠다.
 *  - window.MocklabApp : 다른 스크립트·점검용 공개 API (ready, version(), saveOffline(), offlineState(), removeOffline(), toast(), storageInfo())
 */
(function () {
  "use strict";
  const me = document.currentScript;
  const ROOT = (me && me.dataset.root) || "./";
  const ROOT_URL = new URL(ROOT, location.href).href;
  const html = document.documentElement;
  const LS = {
    get(k) { try { return localStorage.getItem(k); } catch (_) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (_) {} },
    del(k) { try { localStorage.removeItem(k); } catch (_) {} },
  };
  const MEDIA = "mocklab-media";
  const MEDIA_BUDGET = 400 * 1024 * 1024;           // 음성 저장 상한(브라우저 할당량의 40%와 비교해 작은 쪽)
  const isApp = matchMedia("(display-mode: standalone)").matches || matchMedia("(display-mode: minimal-ui)").matches || navigator.standalone === true;
  const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const coarse = matchMedia("(pointer:coarse)").matches;
  if (isApp) html.classList.add("is-app");

  const API = window.MocklabApp = {
    root: ROOT, isApp, isIOS, swOff: false, registration: null,
    ready: null, toast, saveOffline, offlineState, removeOffline, storageInfo, clearMedia, version,
  };

  /* =================== 알림 띠 =================== */
  let toastEl = null, toastTimer = 0;
  function toast(msg, opts) {
    opts = opts || {};
    if (!toastEl) {
      toastEl = document.createElement("div");
      toastEl.className = "lab-toast";
      toastEl.setAttribute("role", "status");
      toastEl.setAttribute("aria-live", "polite");
      document.body.appendChild(toastEl);
    }
    clearTimeout(toastTimer);
    toastEl.hidden = false;
    toastEl.dataset.kind = opts.kind || "";
    toastEl.innerHTML = "";
    const span = document.createElement("span");
    span.textContent = msg;
    toastEl.appendChild(span);
    if (opts.action) {
      const b = document.createElement("button");
      b.type = "button"; b.textContent = opts.action; b.className = "go";
      b.addEventListener("click", () => { opts.onAction && opts.onAction(); });
      toastEl.appendChild(b);
    }
    const x = document.createElement("button");
    x.type = "button"; x.className = "x"; x.textContent = opts.action ? "나중에" : "닫기";
    x.addEventListener("click", () => { toastEl.hidden = true; opts.onClose && opts.onClose(); });
    toastEl.appendChild(x);
    if (!opts.sticky) toastTimer = setTimeout(() => { toastEl.hidden = true; }, opts.ms || 4500);
    return toastEl;
  }

  /* =================== 서비스 워커 =================== */
  const q = new URLSearchParams(location.search);
  if (q.has("sw")) LS.del("mocklab-nosw");
  if (q.has("nosw")) LS.set("mocklab-nosw", "1");
  API.swOff = LS.get("mocklab-nosw") === "1";
  const secure = window.isSecureContext;          // https 또는 내 컴퓨터(로컬 주소)
  let updateAsked = false;

  API.ready = new Promise((resolve) => {
    if (!("serviceWorker" in navigator) || !secure) return resolve(null);
    if (API.swOff) {
      unregisterAll().then((n) => {
        if (q.has("nosw")) onBody(() => toast(n ? "오프라인 기능을 껐어요(저장본도 지웠어요). 다시 켜려면 주소 끝에 ?sw=1" : "오프라인 기능이 꺼져 있어요. 다시 켜려면 주소 끝에 ?sw=1", { ms: 7000 }));
        resolve(null);
      });
      return;
    }
    const go = () => navigator.serviceWorker.register(ROOT + "sw.js", { scope: ROOT, updateViaCache: "none" }).then((reg) => {
      API.registration = reg;
      if (reg.waiting && navigator.serviceWorker.controller) showUpdate(reg);
      reg.addEventListener("updatefound", () => {
        const w = reg.installing;
        if (!w) return;
        w.addEventListener("statechange", () => { if (w.state === "installed" && navigator.serviceWorker.controller) showUpdate(reg); });
      });
      document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") reg.update().catch(() => {}); });
      resolve(reg);
    }).catch(() => resolve(null));
    // 페이지가 다 그려진 뒤 한가할 때 등록(미리 받기가 시험·단어 데이터 요청과 겹치지 않게)
    const later = () => setTimeout(() => (window.requestIdleCallback ? requestIdleCallback(go, { timeout: 4000 }) : go()), 1200);
    if (document.readyState === "complete") later(); else window.addEventListener("load", later, { once: true });
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (updateAsked) { updateAsked = false; location.reload(); } });
  });

  function showUpdate(reg) {
    onBody(() => toast("새 버전이 있어요", {
      action: "새로고침", sticky: true, kind: "update",
      onAction() {
        updateAsked = true;
        const w = reg.waiting;
        if (w) w.postMessage({ type: "SKIP_WAITING" }); else location.reload();
        setTimeout(() => { if (updateAsked) location.reload(); }, 3000);
      },
    }));
  }

  async function unregisterAll() {
    let n = 0;
    try {
      const regs = await navigator.serviceWorker.getRegistrations();
      for (const r of regs) { if (await r.unregister()) n++; }
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith("mocklab-")).map((k) => caches.delete(k)));
    } catch (_) {}
    return n;
  }

  function version() {
    return new Promise((resolve) => {
      const c = navigator.serviceWorker && navigator.serviceWorker.controller;
      if (!c) return resolve(null);
      const ch = new MessageChannel();
      ch.port1.onmessage = (e) => resolve(e.data && e.data.version);
      c.postMessage({ type: "VERSION" }, [ch.port2]);
      setTimeout(() => resolve(null), 2000);
    });
  }

  /* =================== 오프라인 저장(음성 등) =================== */
  const abs = (u) => new URL(u, location.href).href.split("#")[0];
  const isMedia = (u) => /\.(mp3|m4a|ogg|wav)(\?|$)/i.test(u);
  // 음성은 mocklab-media(서비스 워커가 Range 조각으로 답함), 나머지(HTML·JSON·그림)는 각자 캐시에
  function cacheFor(u) {
    if (isMedia(u)) return MEDIA;
    if (/\.json(\?|$)/i.test(u)) return "mocklab-data";
    if (/\.(png|jpe?g|webp|svg|gif)(\?|$)/i.test(u)) return "mocklab-assets";
    return "mocklab-pages";
  }
  function keyFor(u) { const x = new URL(abs(u)); return isMedia(u) || cacheFor(u) === "mocklab-pages" ? x.origin + x.pathname : x.href; }

  async function offlineState(urls) {
    if (!("caches" in window)) return { saved: 0, total: urls.length };
    let saved = 0;
    for (const u of urls) { if (await caches.match(keyFor(u), { cacheName: cacheFor(u) })) saved++; }
    return { saved, total: urls.length };
  }

  /** urls를 통째로(Range 없이) 받아 저장. onProgress(done, total, bytes). 음성 저장 상한을 넘으면 오래된 음성부터 지운다. */
  async function saveOffline(urls, onProgress) {
    if (!("caches" in window)) throw new Error("이 브라우저는 오프라인 저장을 지원하지 않아요");
    persist();
    let done = 0, bytes = 0;
    const list = [...new Set(urls)];
    const queue = list.slice();
    const worker = async () => {
      while (queue.length) {
        const u = queue.shift();
        const c = await caches.open(cacheFor(u));
        const key = keyFor(u);
        if (!(await c.match(key))) {
          const res = await fetch(abs(u), { cache: "no-store" });
          if (res.status !== 200) throw new Error("받지 못했어요: " + u + " (" + res.status + ")");
          const blob = await res.blob();
          bytes += blob.size;
          const h = new Headers(res.headers);
          h.set("x-saved-at", String(Date.now()));
          h.set("Content-Length", String(blob.size));
          await c.put(key, new Response(blob, { status: 200, statusText: "OK", headers: h }));
        }
        done++;
        onProgress && onProgress(done, list.length, bytes);
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    await enforceBudget(new Set(list.filter(isMedia).map(keyFor)));
    await tellSW();
    return { files: list.length, bytes };
  }

  // 끝까지 재생한 음성은 조용히 저장해 둔다(다음엔 오프라인·데이터 없이). 재생 중 다른 음성과 겹치지 않게 조금 뒤에, 하나씩.
  const playQ = [];
  let playBusy = false;
  API.cacheAfterPlay = function (u) {
    if (!u || /^blob:/.test(u) || API.swOff || !("caches" in window) || !isMedia(u)) return;
    playQ.push(u);
    setTimeout(drainPlayed, 2500);
  };
  async function drainPlayed() {
    if (playBusy) return;
    playBusy = true;
    try { while (playQ.length) { const u = playQ.shift(); try { await saveOffline([u]); } catch (_) {} } }
    finally { playBusy = false; }
  }

  async function removeOffline(urls) {
    for (const u of urls) { const c = await caches.open(cacheFor(u)); await c.delete(keyFor(u)); }
    await tellSW();
  }
  async function clearMedia() { await caches.delete(MEDIA); await tellSW(); }

  async function tellSW() {
    const c = navigator.serviceWorker && navigator.serviceWorker.controller;
    if (!c) return;
    await new Promise((resolve) => {
      const ch = new MessageChannel();
      ch.port1.onmessage = () => resolve();
      c.postMessage({ type: "MEDIA_CHANGED" }, [ch.port2]);
      setTimeout(resolve, 1500);
    });
  }

  async function mediaEntries() {
    const c = await caches.open(MEDIA);
    const out = [];
    for (const r of await c.keys()) {
      const res = await c.match(r);
      const size = +(res.headers.get("Content-Length") || 0) || (await res.clone().blob()).size;
      out.push({ url: r.url, size, at: +(res.headers.get("x-saved-at") || 0) });
    }
    return out;
  }
  async function enforceBudget(keep) {
    let budget = MEDIA_BUDGET;
    try { const est = await navigator.storage.estimate(); if (est.quota) budget = Math.min(budget, est.quota * 0.4); } catch (_) {}
    const items = (await mediaEntries()).sort((a, b) => a.at - b.at);
    let total = items.reduce((s, x) => s + x.size, 0);
    const c = await caches.open(MEDIA);
    for (const it of items) {
      if (total <= budget) break;
      if (keep && keep.has(it.url)) continue;
      await c.delete(it.url); total -= it.size;
    }
  }
  async function storageInfo() {
    const items = "caches" in window ? await mediaEntries() : [];
    let est = {};
    try { est = await navigator.storage.estimate(); } catch (_) {}
    let persisted = false;
    try { persisted = await navigator.storage.persisted(); } catch (_) {}
    return { mediaFiles: items.length, mediaBytes: items.reduce((s, x) => s + x.size, 0), usage: est.usage || 0, quota: est.quota || 0, persisted };
  }
  API.mediaEntries = mediaEntries;

  // 저장소가 브라우저 정리 대상이 되지 않게(설치 앱·오프라인 저장·첫 풀이 뒤). Chrome은 묻지 않고 판단, Firefox는 한 번 묻는다.
  function persist() {
    try {
      if (!navigator.storage || !navigator.storage.persist) return;
      navigator.storage.persisted().then((p) => { if (!p) navigator.storage.persist().then((ok) => LS.set("mocklab-persist", ok ? "1" : "0")); });
    } catch (_) {}
  }
  API.persist = persist;
  const hasHistory = () => { try { return Object.keys(localStorage).some((k) => /^(mocklab-|hy-grad-eng)/.test(k) && /history|"history"/.test(localStorage.getItem(k) || "")); } catch (_) { return false; } };
  if (isApp || (navigator.userAgentData && hasHistory() && LS.get("mocklab-persist") == null)) setTimeout(persist, 3000);

  /* =================== 앱으로 설치 =================== */
  let deferred = null;
  const DISMISS_KEY = "mocklab-install-dismissed";
  const dismissedRecently = () => { const t = +(LS.get(DISMISS_KEY) || 0); return t && Date.now() - t < 30 * 864e5; };
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e;
    renderInstall();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    LS.set("mocklab-installed", "1");
    renderInstall();
    persist();
    onBody(() => toast("앱으로 설치했어요. 홈 화면에서 바로 열 수 있어요."));
  });

  function renderInstall() {
    document.querySelectorAll("[data-install]").forEach((box) => {
      const canPrompt = !!deferred;
      const iosHint = isIOS && !isApp;
      const show = !isApp && (canPrompt || iosHint) && !(dismissedRecently() && box.dataset.install !== "always");
      box.classList.toggle("on", show);
      box.classList.add("lab-install");
      if (!show) { box.innerHTML = ""; return; }
      box.innerHTML = `<img class="lab-install-ic" src="${ROOT}assets/icon-192.png" alt="" width="44" height="44">
        <span class="lab-install-t"><b>앱으로 설치하기</b>홈 화면에서 바로 열리고, 한 번 연 시험·단어·레슨은 인터넷이 없어도 볼 수 있어요.</span>
        <span class="lab-install-go"><button type="button" class="x" data-x>닫기</button><button type="button" data-go>${canPrompt ? "앱으로 설치" : "설치 방법 보기"}</button></span>`;
      box.querySelector("[data-go]").addEventListener("click", installNow);
      box.querySelector("[data-x]").addEventListener("click", () => { LS.set(DISMISS_KEY, String(Date.now())); box.classList.remove("on"); box.innerHTML = ""; });
    });
  }
  API.install = installNow;
  async function installNow() {
    if (deferred) {
      const d = deferred; deferred = null;
      d.prompt();
      try { const r = await d.userChoice; if (r.outcome !== "accepted") deferred = null; } catch (_) {}
      renderInstall();
      return;
    }
    if (isIOS) iosSheet();
  }
  function iosSheet() {
    let bg = document.getElementById("lab-ios-sheet");
    if (!bg) {
      bg = document.createElement("div");
      bg.id = "lab-ios-sheet";
      bg.className = "lab-sheet-bg";
      bg.innerHTML = `<div class="lab-sheet" role="dialog" aria-modal="true" aria-labelledby="lab-ios-h">
        <h2 id="lab-ios-h">홈 화면에 추가하기</h2>
        <p>Safari에서 세 단계면 앱처럼 쓸 수 있어요.</p>
        <ol>
          <li>화면 아래(아이패드는 위)의 <b>공유</b> 버튼 <svg class="ios-share" viewBox="0 0 24 24" aria-label="공유 아이콘"><path d="M12 15V3M8 7l4-4 4 4"/><path d="M7 10H5.5A1.5 1.5 0 0 0 4 11.5v8A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5v-8A1.5 1.5 0 0 0 18.5 10H17"/></svg>을 누르세요.</li>
          <li>목록을 올려 <b>홈 화면에 추가</b>를 고르세요.</li>
          <li>오른쪽 위의 <b>추가</b>를 누르면 끝이에요.</li>
        </ol>
        <button type="button" data-close>알겠어요</button>
      </div>`;
      document.body.appendChild(bg);
      bg.addEventListener("click", (e) => { if (e.target === bg || e.target.closest("[data-close]")) bg.hidden = true; });
      document.addEventListener("keydown", (e) => { if (e.key === "Escape") bg.hidden = true; });
    }
    bg.hidden = false;
    const b = bg.querySelector("[data-close]"); b && b.focus();
  }
  API.iosSheet = iosSheet;

  /* =================== 설치 앱: 뒤로 가기 단추 =================== */
  function setupBack() {
    const b = document.querySelector(".lab-back");
    if (!b || !isApp) return;
    const atHome = new URL(location.href).pathname === new URL(ROOT_URL).pathname || /\/index\.html$/.test(location.pathname) && new URL("index.html", ROOT_URL).pathname === location.pathname;
    const hashView = location.hash && location.hash.length > 2;
    if (atHome && !hashView) return;
    b.hidden = false; b.classList.add("on");
    b.addEventListener("click", () => {
      const same = document.referrer && document.referrer.startsWith(location.origin);
      if (history.length > 1 && (same || location.hash)) { history.back(); return; }
      const crumbs = document.querySelectorAll(".tp-crumb a");
      location.href = crumbs.length ? crumbs[crumbs.length - 1].href : ROOT_URL;
    });
    window.addEventListener("hashchange", () => { /* 해시 화면(SPA) 사이 이동도 뒤로 가기로 돌아올 수 있다 */ });
  }

  /* =================== 화면 키보드 =================== */
  // 키보드가 올라오면: html.kb-open(탭 막대 숨김·머리말 고정 해제), --lab-vvh(보이는 높이), 입력칸이 보이게 스크롤.
  // 'lab:viewport' 이벤트로 게임(단어 비 등)이 자기 영역 크기를 다시 맞출 수 있다.
  const vv = window.visualViewport;
  const base = {};
  const textInput = (el) => el && (el.tagName === "TEXTAREA" || el.isContentEditable || (el.tagName === "INPUT" && !/^(checkbox|radio|range|button|submit|file|color|reset|image)$/i.test(el.type)));
  function onViewport() {
    const h = vv ? vv.height : innerHeight;
    const k = innerWidth > innerHeight ? "l" : "p";
    if (!base[k] || h > base[k]) base[k] = h;
    const focused = textInput(document.activeElement);
    const open = coarse && focused && h < base[k] * 0.8;
    html.style.setProperty("--lab-vvh", Math.round(h) + "px");
    if (open !== html.classList.contains("kb-open")) html.classList.toggle("kb-open", open);
    if (open) ensureVisible(document.activeElement);
    window.dispatchEvent(new CustomEvent("lab:viewport", { detail: { height: h, keyboard: open } }));
  }
  function ensureVisible(el) {
    if (!el || !el.getBoundingClientRect) return;
    const r = el.getBoundingClientRect();
    const top = vv ? vv.offsetTop : 0, bottom = top + (vv ? vv.height : innerHeight);
    const pad = 12;
    if (r.bottom > bottom - pad) window.scrollBy(0, r.bottom - bottom + pad);
    else if (r.top < top + pad) window.scrollBy(0, r.top - top - pad);
  }
  API.ensureVisible = ensureVisible;
  if (vv) vv.addEventListener("resize", onViewport); else window.addEventListener("resize", onViewport);
  document.addEventListener("focusin", (e) => { if (coarse && textInput(e.target)) { setTimeout(onViewport, 60); setTimeout(onViewport, 350); } });
  document.addEventListener("focusout", () => setTimeout(onViewport, 120));
  onViewport();

  /* =================== [nav-subject] → [ia-nav] ===================
   * 과목별 머리말·하위 메뉴·아래 탭 막대·과목 전환·통합 검색은 assets/nav.js(window.MocklabNav)로 옮겼다(2026-10-04, docs/IA.md).
   * 예전 이름 API.applyNav는 nav.js의 apply()를 부른다(다른 스크립트 호환). */
  function applyNav() { if (window.MocklabNav && window.MocklabNav.apply) window.MocklabNav.apply(); }
  API.applyNav = applyNav;
  /* [/nav-subject] */

  /* =================== [img-zoom] 그림 크게 보기 ===================
   * img[data-zoom](자료 사진·카드 사진 등)을 누르거나 Enter/Space → assets/img-zoom.js를 처음 한 번 불러와 라이트박스로 연다. */
  let zoomLoad = null;
  function openZoom(img) {
    if (window.MocklabZoom) { window.MocklabZoom.open(img); return; }
    zoomLoad = zoomLoad || new Promise((ok, no) => { const s = document.createElement("script"); s.src = ROOT + "assets/img-zoom.js"; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
    zoomLoad.then(() => window.MocklabZoom.open(img), () => { zoomLoad = null; window.open(img.dataset.full || img.src, "_blank", "noopener"); });
  }
  document.addEventListener("click", (e) => { const img = e.target.closest && e.target.closest("img[data-zoom]"); if (img) { e.preventDefault(); e.stopPropagation(); openZoom(img); } }, true);
  document.addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && e.target.matches && e.target.matches("img[data-zoom]")) { e.preventDefault(); e.stopPropagation(); openZoom(e.target); } }, true);
  API.zoom = openZoom;
  /* [/img-zoom] */

  /* =================== [ui-length] 긴 화면 줄이기 (2026-11-26) ===================
   * - details[data-fold="키"] : 펼침 상태를 기억한다(localStorage "mocklab-fold-v1", 막혀 있으면 기억만 안 함).
   *     data-fold-wide : 기억한 상태가 없으면 넓은 화면(≥900px)에서는 펼친 채로 시작(좁은 화면은 접힌 채).
   * - [data-lab-more="N"] : 자식 중 앞 N개만 보이고 나머지는 hidden + "더 보기 (+k)" 단추. 내용은 DOM에 그대로.
   *     data-lab-more-narrow : 좁은 화면(≤760px)에서만 접는다.
   * - 위로 가기 단추: 문서가 화면 3개보다 길고 2화면 넘게 내려갔을 때만(시험 실행기·Agent 창 제외). */
  const FOLD_KEY = "mocklab-fold-v1";
  const foldState = () => { try { return JSON.parse(LS.get(FOLD_KEY)) || {}; } catch (_) { return {}; } };
  function setupFolds(root) {
    const st = foldState();
    (root || document).querySelectorAll("details[data-fold]").forEach((d) => {
      if (d.dataset.foldOn) return;
      d.dataset.foldOn = "1";
      const k = d.dataset.fold;
      if (k in st) d.open = !!st[k];
      else if (d.hasAttribute("data-fold-wide") && matchMedia("(min-width:900px)").matches) d.open = true;
      d.addEventListener("toggle", () => { const s = foldState(); s[k] = d.open ? 1 : 0; LS.set(FOLD_KEY, JSON.stringify(s)); });
    });
  }
  function setupMore(root) {
    (root || document).querySelectorAll("[data-lab-more]").forEach((box) => {
      if (box.dataset.labMoreOn) return;
      if (box.hasAttribute("data-lab-more-narrow") && !matchMedia("(max-width:760px)").matches) { box.dataset.labMoreOn = "wide"; return; }
      const n = +box.dataset.labMore || 3, kids = [...box.children].filter((c) => !c.classList.contains("lab-more"));
      box.dataset.labMoreOn = "1";
      if (kids.length <= n + 1) return;   // 하나만 더 있으면 접지 않는다
      const rest = kids.slice(n);
      rest.forEach((c) => { c.hidden = true; c.dataset.labMoreHid = "1"; });
      const b = document.createElement("button");
      b.type = "button"; b.className = "lab-more"; b.setAttribute("aria-expanded", "false");
      const label = box.dataset.labMoreLabel || "더 보기";
      b.innerHTML = `<span>${label} <b>+${rest.length}</b></span><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4"/></svg>`;
      b.addEventListener("click", () => {
        const open = b.getAttribute("aria-expanded") !== "true";
        rest.forEach((c) => { c.hidden = !open; });
        b.setAttribute("aria-expanded", String(open));
        b.querySelector("span").innerHTML = open ? "접기" : `${label} <b>+${rest.length}</b>`;
      });
      // 목록(ul/ol) 안에는 li로 감싸서 넣는다
      if (/^(UL|OL)$/.test(box.tagName)) { const li = document.createElement("li"); li.className = "lab-more-li"; li.appendChild(b); box.appendChild(li); }
      else box.appendChild(b);
    });
  }
  let topBtn = null;
  function setupTop() {
    if (!document.querySelector(".lab-tabbar") || document.querySelector(".tp-side, .ag-app, [data-no-top]")) return;   // 둘러보는 페이지만(탭 막대가 있는 곳) — 시험 실행기·한양대 시험·Agent 창 제외
    topBtn = document.createElement("button");
    topBtn.type = "button"; topBtn.className = "lab-top"; topBtn.hidden = true;
    topBtn.setAttribute("aria-label", "맨 위로");
    topBtn.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 13V3M4 7l4-4 4 4"/></svg>';
    topBtn.addEventListener("click", () => { window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); });
    document.body.appendChild(topBtn);
    let raf = 0;
    const upd = () => {
      raf = 0;
      if (document.querySelector(".tp-side")) { topBtn.hidden = true; return; }   // 나중에 실행기로 바뀐 화면
      const H = document.documentElement.scrollHeight, vh = innerHeight;
      topBtn.hidden = !(H > vh * 3 && scrollY > vh * 2);
    };
    window.addEventListener("scroll", () => { if (!raf) raf = requestAnimationFrame(upd); }, { passive: true });
    upd();
  }
  /* 좁은 화면: 목록 페이지 아래의 '전체 목록' 색인(section.st-hub — 위의 대화형 목록과 같은 링크 모음)과 [data-lab-clamp]은
   * 제목만 남기고 접어 두고 "전체 목록 펼치기"로 연다(펼침 상태는 접기 상자와 같이 기억). 링크·글은 DOM에 그대로. */
  function setupClamp() {
    if (!matchMedia("(max-width:760px)").matches) return;
    const st = foldState();
    document.querySelectorAll("section.st-hub, [data-lab-clamp]").forEach((box, k) => {
      if (box.dataset.labClampOn || box.closest("details")) return;
      box.dataset.labClampOn = "1";
      if (box.scrollHeight < innerHeight * 0.9) return;
      const head = box.querySelector(":scope > .st-hub-h, :scope > h2, :scope > .tp-sec-h");
      const body = [...box.children].filter((c) => c !== head);
      if (!head || !body.length) return;
      const key = "clamp:" + location.pathname.replace(/\.html$/, "") + ":" + (box.getAttribute("aria-labelledby") || k);
      const b = document.createElement("button");
      b.type = "button"; b.className = "lab-more lab-clamp-btn";
      const set = (open) => {
        body.forEach((c) => { c.hidden = !open; });
        b.setAttribute("aria-expanded", String(open));
        b.innerHTML = `<span>${open ? "접기" : "전체 목록 펼치기"}</span><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4"/></svg>`;
      };
      b.addEventListener("click", () => {
        const open = b.getAttribute("aria-expanded") !== "true";
        set(open); const s2 = foldState(); s2[key] = open ? 1 : 0; LS.set(FOLD_KEY, JSON.stringify(s2));
        if (!open) box.scrollIntoView({ block: "nearest" });
      });
      box.classList.add("lab-clamp");
      box.appendChild(b);
      set(!!st[key]);
    });
  }
  API.fold = () => { setupFolds(); setupMore(); };   // 동적으로 그린 화면에서 다시 부르기
  function watchFolds() {   // 스크립트가 나중에 그린 화면(결과·목록)의 접기 상자도 같은 규칙으로
    if (!window.MutationObserver) return;
    let queued = false;
    new MutationObserver(() => {
      if (queued) return; queued = true;
      Promise.resolve().then(() => { queued = false; if (document.querySelector("details[data-fold]:not([data-fold-on]), [data-lab-more]:not([data-lab-more-on])")) API.fold(); });
    }).observe(document.body, { childList: true, subtree: true });
  }
  /* [/ui-length] */

  /* =================== 시작 =================== */
  function onBody(fn) { if (document.body) fn(); else document.addEventListener("DOMContentLoaded", fn, { once: true }); }
  onBody(() => { renderInstall(); setupBack(); applyNav(); setupFolds(); setupMore(); setupClamp(); setupTop(); watchFolds(); });   // applyNav: [nav-subject] · [ui-length]
})();
