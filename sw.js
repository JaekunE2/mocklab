/* 모의고사랩 서비스 워커 — tools/build.py가 tools/sw_template.js에서 만든다(site/sw.js). 직접 고치지 말 것.
 *
 * 캐시
 *   mocklab-core-<버전>  앱 껍데기(CSS·JS·글꼴·아이콘·홈·offline.html) — 설치 때 미리 받음, 버전마다 새로
 *   mocklab-pages        HTML — 네트워크 우선, 안 되면 저장본, 그것도 없으면 offline.html
 *   mocklab-data         JSON(시험·단어·사전·레슨·강의 원고) — 저장본 먼저 주고 뒤에서 새로 받기(SWR).
 *                        새 버전이 배포된 뒤 처음 한 번은 네트워크 우선(옛 시험 데이터를 새 화면에 주지 않게)
 *   mocklab-assets       그 밖의 같은 출처 정적 파일(강의 그림 등) — SWR
 *   mocklab-img          한국사 사진(kh/images·exam/data/kh·khb/img) — 저장본 먼저, 최근 160장까지 ([kh-img])
 *   mocklab-media        음성 mp3 — 페이지가 "오프라인 저장"·끝까지 재생했을 때만 넣는다(app.js).
 *                        저장본이 있으면 Range 요청에 206 조각으로 답한다(되감기·건너뛰기 유지). 없으면 손대지 않는다.
 * 손대지 않는 것: GET이 아닌 요청, 다른 출처(광고·통계), /api/*, agent.html, ?nosw
 */
"use strict";
const VERSION = "c7272d1253";
const DEV = false;
const PRECACHE = ["./", "offline.html", "site.webmanifest", "assets/account.css", "assets/account.js", "assets/agent-online.js", "assets/app.js", "assets/apple-touch-icon.png", "assets/community-run.js", "assets/community.css", "assets/community.js", "assets/dict-ko.css", "assets/dict-ko.js", "assets/dict-online.js", "assets/dict.css", "assets/dict.js", "assets/dictation.css", "assets/dictation.js", "assets/eju-lang.js", "assets/eju.css", "assets/eju.js", "assets/exam-core.js", "assets/exam.css", "assets/favicon-32.png", "assets/favicon.svg", "assets/feedback.js", "assets/fonts/plex-mono-400.woff2", "assets/fonts/plex-mono-600.woff2", "assets/fonts/source-serif-4.woff2", "assets/icon-192.png", "assets/img-zoom.js", "assets/jlpt-calc.js", "assets/jlpt.css", "assets/jlpt.js", "assets/learn-hub.css", "assets/learn-hub.js", "assets/lecture-player.css", "assets/lecture-player.js", "assets/lessons.css", "assets/lessons.js", "assets/library.css", "assets/library.js", "assets/lookup-ja.js", "assets/lookup-ko.js", "assets/lookup.js", "assets/me.js", "assets/mobile.css", "assets/mock-request.css", "assets/mock-request.js", "assets/nav-ui.css", "assets/nav.js", "assets/plan.css", "assets/plan.js", "assets/platform.css", "assets/practice.css", "assets/practice.js", "assets/result-extras.js", "assets/search.js", "assets/site.css", "assets/static.css", "assets/teps-calc.js", "assets/teps-score.js", "assets/teps.css", "assets/teps.js", "assets/toeic.css", "assets/toeic.js", "assets/voca.css", "assets/voca.js"];
const CORE = "mocklab-core-" + VERSION;
const PAGES = "mocklab-pages", DATA = "mocklab-data", ASSETS = "mocklab-assets", MEDIA = "mocklab-media";
const BASE = new URL("./", self.location).href;           // sw.js가 있는 곳 = 사이트 맨 위
const OFFLINE = new URL("offline.html", BASE).href;
const MAX_PAGES = 150, MAX_ASSETS = 300;

/* ---------- 설치·활성화 ---------- */
self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CORE);
    await Promise.all(PRECACHE.map(async (p) => {
      const url = new URL(p, BASE).href;
      const res = await fetch(url, { cache: "reload" });
      if (!res.ok) throw new Error("precache " + p + " " + res.status);
      await c.put(url, await clean(res));
    }));
  })());
  // 새 버전은 기다린다(페이지의 "새로고침"을 누르면 SKIP_WAITING). 처음 설치는 기다릴 대상이 없어 바로 활성화된다.
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith("mocklab-core-") && k !== CORE).map((k) => caches.delete(k)));
    if (self.registration.navigationPreload) { try { await self.registration.navigationPreload.enable(); } catch (_) {} }
    await self.clients.claim();
    loadMediaSet();
  })());
});

self.addEventListener("message", (e) => {
  const d = e.data || {};
  if (d.type === "SKIP_WAITING") self.skipWaiting();
  else if (d.type === "VERSION") reply(e, { version: VERSION, dev: DEV });
  else if (d.type === "MEDIA_CHANGED") loadMediaSet().then(() => reply(e, { ok: true }));
  else if (d.type === "CLEAR") e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("mocklab-")).map((k) => caches.delete(k)))).then(() => reply(e, { ok: true })));
});
function reply(e, msg) { if (e.ports && e.ports[0]) e.ports[0].postMessage(msg); else if (e.source) e.source.postMessage(msg); }

/* ---------- 요청 나누기 ---------- */
let mediaSet = null;          // 저장된 mp3 주소들(서비스 워커가 다시 깨어나면 다시 읽는다)
function loadMediaSet() {
  return caches.open(MEDIA).then((c) => c.keys()).then((ks) => { mediaSet = new Set(ks.map((r) => r.url)); }).catch(() => { mediaSet = new Set(); });
}
loadMediaSet();

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (!url.href.startsWith(BASE)) return;
  const path = url.pathname;
  if (/\/agent(\.html)?$/.test(path) && req.mode === "navigate") {   // Agent 창: 저장하지 않고, 끊겼을 때만 오프라인 안내
    e.respondWith(fetch(req).catch(() => caches.match(OFFLINE, { cacheName: CORE }).then((r) => r || Response.error())));
    return;
  }
  if (/\/api\//.test(path) || /\/agent(\.html)?$/.test(path) || url.searchParams.has("nosw")) return;
  if (path.endsWith("/sw.js")) return;

  if (req.mode === "navigate" || (req.headers.get("accept") || "").includes("text/html") && !/\.\w+$/.test(path.replace(/\.html$/, ""))) {
    e.respondWith(page(e, url));
    return;
  }
  if (/\.(mp3|m4a|ogg|wav)$/i.test(path)) {
    const key = url.origin + url.pathname;
    const known = mediaSet ? mediaSet.has(key) : !self.navigator.onLine;
    if (known) e.respondWith(media(req, key));
    return;                     // 저장 안 된 음성은 브라우저가 직접(Range 그대로)
  }
  if (/\.json$/i.test(path)) { e.respondWith(swr(e, req, DATA, true)); return; }
  const core = new URL(path, url.origin).href;
  if (PRECACHE_SET.has(core)) { e.respondWith(DEV ? netFirst(req, CORE, core) : cacheFirst(req, CORE, core)); return; }
  if (/\/kh\/images\/[^/]+\.webp$|\/exam\/data\/khb?\/img\/[^/]+\.webp$/i.test(path)) { e.respondWith(imgFirst(req)); return; }   // [kh-img]
  if (/\.(css|js|woff2?|png|jpe?g|webp|gif|svg|ico|webmanifest)$/i.test(path)) { e.respondWith(swr(e, req, ASSETS, false)); return; }
});
/* [kh-img] 한국사 사진(파일 이름이 바뀌지 않는 공개 이미지): 저장본 먼저, 없으면 받아서 저장 — 최근 MAX_IMG장까지만(오래된 것부터 지움) */
const IMG = "mocklab-img", MAX_IMG = 160;
async function imgFirst(req) {
  const c = await caches.open(IMG);
  const hit = await c.match(req.url);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok && res.type === "basic") { await c.put(req.url, res.clone()); trim(IMG, MAX_IMG); }
  return res;
}
/* [/kh-img] */
const PRECACHE_SET = new Set(PRECACHE.map((p) => new URL(p, BASE).href));

/* ---------- HTML: 네트워크 우선 ---------- */
function pageKey(url) { return url.origin + url.pathname; }
function variants(url) {
  const p = url.pathname, o = url.origin, out = [p];
  if (p.endsWith("/")) out.push(p + "index.html");
  else if (p.endsWith("/index.html")) out.push(p.slice(0, -10));
  else if (p.endsWith(".html")) out.push(p.slice(0, -5));
  else out.push(p + ".html", p + "/", p + "/index.html");
  return out.map((x) => o + x);
}
async function cachedPage(url) {
  for (const k of variants(url)) {
    const hit = (await caches.match(k, { cacheName: PAGES, ignoreSearch: true })) || (await caches.match(k, { cacheName: CORE, ignoreSearch: true }));
    if (hit) return hit;
  }
  return null;
}
async function page(e, url) {
  const net = (async () => {
    const pre = e.preloadResponse ? await e.preloadResponse.catch(() => null) : null;
    const res = pre || await fetch(e.request);
    if (res && res.ok && res.type === "basic") {
      const copy = await clean(res.clone());
      e.waitUntil(caches.open(PAGES).then((c) => c.put(pageKey(url), copy)).then(() => trim(PAGES, MAX_PAGES)));
    }
    return res;
  })();
  // 느린 네트워크: 4초 넘으면 저장본을 먼저 보여 준다(네트워크는 뒤에서 계속 받아 저장)
  const slow = new Promise((r) => setTimeout(r, 4000)).then(() => cachedPage(url));
  try {
    const first = await Promise.race([net, slow.then((c) => c || net)]);
    if (first) return first;
  } catch (_) { /* 네트워크 실패 → 아래 */ }
  e.waitUntil(net.catch(() => {}));
  const hit = await cachedPage(url);
  if (hit) return hit;
  return (await caches.match(OFFLINE, { cacheName: CORE })) || new Response("오프라인입니다.", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

/* ---------- 정적 파일 ---------- */
async function cacheFirst(req, name, key) {
  const hit = await caches.match(key, { cacheName: name });
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok && res.type === "basic") { const c = await caches.open(name); c.put(key, res.clone()); }
  return res;
}
async function netFirst(req, name, key) {
  try {
    const res = await fetch(req, { cache: "no-cache" });
    if (res.ok && res.type === "basic") { const c = await caches.open(name); c.put(key, res.clone()); }
    return res;
  } catch (err) {
    const hit = await caches.match(key, { cacheName: name });
    if (hit) return hit;
    throw err;
  }
}
/* 저장본 먼저 + 뒤에서 새로 받기. versioned=true면 다른 버전 때 저장한 것은 한 번 네트워크 우선 */
async function swr(e, req, name, versioned) {
  const c = await caches.open(name);
  const key = req.url;
  const hit = await c.match(key, { ignoreVary: true });
  const fresh = fetch(req).then(async (res) => {
    if (res.ok && res.type === "basic") {
      const h = new Headers(res.headers); h.set("x-sw-ver", VERSION); h.set("x-sw-at", String(Date.now()));
      await c.put(key, new Response(await res.clone().blob(), { status: res.status, statusText: res.statusText, headers: h }));
      if (name === ASSETS) trim(ASSETS, MAX_ASSETS);
    }
    return res;
  });
  if (hit) {
    const old = versioned && hit.headers.get("x-sw-ver") !== VERSION;
    if (old && self.navigator.onLine) {
      try { return await Promise.race([fresh, new Promise((_, rej) => setTimeout(() => rej(new Error("slow")), 3500))]); }
      catch (_) { e.waitUntil(fresh.catch(() => {})); return hit; }
    }
    e.waitUntil(fresh.catch(() => {}));
    return hit;
  }
  try { return await fresh; }
  catch (err) {
    if (name === DATA) return new Response(JSON.stringify({ offline: true }), { status: 503, headers: { "Content-Type": "application/json" } });
    throw err;
  }
}

/* ---------- 음성: 저장본에서 Range 조각 ---------- */
async function media(req, key) {
  const hit = await caches.match(key, { cacheName: MEDIA });
  if (!hit) return fetch(req);
  const range = req.headers.get("range");
  if (!range) return hit;
  const blob = await hit.blob();
  const size = blob.size;
  const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  if (!m || (m[1] === "" && m[2] === "")) return new Response(blob, { status: 200, headers: { "Content-Type": hit.headers.get("Content-Type") || "audio/mpeg", "Content-Length": String(size), "Accept-Ranges": "bytes" } });
  let start, end;
  if (m[1] === "") { start = Math.max(0, size - Number(m[2])); end = size - 1; }
  else { start = Number(m[1]); end = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1); }
  if (start >= size || start > end) return new Response("", { status: 416, headers: { "Content-Range": "bytes */" + size } });
  return new Response(blob.slice(start, end + 1), {
    status: 206, statusText: "Partial Content",
    headers: { "Content-Type": hit.headers.get("Content-Type") || "audio/mpeg", "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1), "Accept-Ranges": "bytes" },
  });
}

/* ---------- 도움 ---------- */
// 리디렉트를 거친 응답은 이동 요청에 그대로 쓸 수 없다 → 본문만 새 응답으로
async function clean(res) {
  if (!res.redirected) return res;
  return new Response(await res.blob(), { status: res.status, statusText: res.statusText, headers: res.headers });
}
async function trim(name, max) {
  const c = await caches.open(name);
  const ks = await c.keys();
  for (let i = 0; i < ks.length - max; i++) await c.delete(ks[i]);
}
