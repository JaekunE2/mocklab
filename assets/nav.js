/* 모의고사랩 정보 구조 층 [ia-nav] (모든 페이지, defer) — docs/IA.md
 *  - 과목(시험별 허브) 전환: 머리말의 과목 단추 → 시트(휴대폰: 아래에서 올라오는 시트, 넓은 화면: 단추 아래 상자)
 *  - 과목 하위 메뉴(개요·모의고사·학습·맞춤 연습)와 '학습' 주소를 지금 과목에 맞춤. 경로만으로 모르는 화면
 *    (공용 VOCA의 #/k/<덱>, exam/run.html?e=<시험>, practice/?exam=, 사전)은 여기서 바꾼다.
 *    공용 페이지(홈·라이브러리·내 학습)는 마지막으로 공부한 과목(localStorage mocklab-subject)의 학습 허브로 잇는다.
 *  - 통합 검색: [data-search-open]·'/'·Ctrl+K → assets/search.js를 처음 열 때만 받는다(검색 색인 search/index.json도 그때).
 *  - 최근 본 것: 시험 상세·과목 허브·학습 허브·레슨/강의(해시 화면 포함)를 localStorage mocklab-recent-v1에 20개까지.
 *  - 아래 탭 막대의 지금 탭을 다시 누르면 맨 위로.
 *  과목 표는 빌드가 tools/subjects.py nav_table()로 채운다(아래 null 자리).
 *  공개 API: window.MocklabNav { table, subject(), apply(), openSubjects(), openSearch(q), recent(), track(item) }
 */
(function () {
  "use strict";
  const T = {"g":[["lang","어학"],["history","한국사"],["abroad","유학"],["cert","자격증"]],"s":[{"id":"teps","n":"TEPS","f":"TEPS 서울대 영어능력시험","g":"lang","c":"l","hub":"teps/index.html","base":"teps","ex":["teps"],"dk":["teps","teps-spoken","confusables","phrasal-verbs","grad-academic"],"pr":"teps","t":5,"l":54,"v":14,"d":"청해 40 + 어휘·문법·독해 95문항, 105분 · 추정 점수","L":{"lessons":["레슨","teps/lessons.html","54"],"lectures":["강의","teps/lectures.html","14"],"cards":["VOCA","teps/voca.html","5덱"],"dict":["사전","teps/dict.html",""]},"live":true},{"id":"kh","n":"한국사","f":"한국사능력검정시험","g":"history","c":"r","hub":"kh/index.html","base":"kh","ex":["kh","khb"],"dk":["kh-core"],"pr":"kh","t":5,"l":22,"v":6,"d":"심화(1~3급)·기본(4~6급) 50문항 · 자료 제시형","L":{"lessons":["레슨","kh/lessons.html","22"],"lectures":["강의","kh/lectures.html","6"],"cards":["카드","teps/voca.html#/k/kh-core",""],"dict":["한국사 용어 사전","kh/dict.html",""]},"live":true},{"id":"grad","n":"대학원 영어","f":"한양대 대학원 영어시험(외국어시험)","g":"lang","c":"g","hub":"hanyang/index.html","base":"hanyang","ex":["hanyang"],"dk":["grad-academic","confusables"],"pr":"hanyang","t":10,"l":0,"v":0,"d":"30문항·60분·60점 합격 · 10회분","L":{"cards":["학술어휘","teps/voca.html#/k/grad-academic","2덱"],"dict":["사전","teps/dict.html",""]},"live":true},{"id":"jlpt","n":"JLPT","f":"JLPT 일본어능력시험(日本語能力試験) N1·N2","g":"lang","c":"v","hub":"jlpt/index.html","base":"jlpt","ex":["jlptn2","jlptn1"],"dk":["jlpt-n2","jlpt-n1","jlpt-grammar"],"pr":"jlptn2","t":4,"l":45,"v":5,"d":"N2·N1 실전 구성 · 聴解 연속 재생 · 구분별 기준점까지 따진 합격 판정","L":{"lessons":["레슨","jlpt/lessons.html","45"],"lectures":["강의","jlpt/lectures.html","5"],"cards":["카드","teps/voca.html#/k/jlpt-n2","3덱"],"dict":["일본어 사전","jlpt/dict.html",""]},"live":true},{"id":"eju","n":"EJU","f":"EJU 일본 유학 시험(日本留学試験)","g":"abroad","c":"v","hub":"eju/index.html","base":"eju","ex":["ejuja","ejum1","ejum2","ejusg","ejusci"],"dk":["eju-ja","eju-sg"],"pr":"ejuja","t":10,"l":9,"v":5,"d":"日本語·数学(コース1·2)·総合科目·理科 모의고사 · 원점수와 비공식 추정 환산","L":{"lessons":["레슨","eju/lessons.html","9"],"lectures":["강의","eju/lectures.html","5"],"cards":["카드","teps/voca.html#/k/eju-ja","2덱"],"dict":["EJU 일본어 사전","eju/dict.html",""]},"live":true}],"soon":[["TOEIC","lang","LC·RC 200문항 실전형 모의고사를 준비하고 있어요."]],"deck":{"teps":"teps","kh-core":"kh","grad-academic":"grad","jlpt-n2":"jlpt","eju-ja":"eju","teps-spoken":"teps","confusables":"teps","phrasal-verbs":"teps","jlpt-n1":"jlpt","jlpt-grammar":"jlpt","eju-sg":"eju"},"exam":{"teps":"teps","kh":"kh","khb":"kh","hanyang":"grad","jlptn2":"jlpt","jlptn1":"jlpt","ejuja":"eju","ejum1":"eju","ejum2":"eju","ejusg":"eju","ejusci":"eju"}} || { g: [], s: [], soon: [], deck: {}, exam: {} };
  const me = document.currentScript;
  const ROOT = (me && me.dataset.root) || "./";
  const LS = {
    get(k) { try { return localStorage.getItem(k); } catch (_) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (_) {} },
    json(k) { try { return JSON.parse(localStorage.getItem(k)) || null; } catch (_) { return null; } },
  };
  const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const BY = Object.fromEntries(T.s.map((s) => [s.id, s]));
  const q = new URLSearchParams(location.search);
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const path = location.pathname;
  const rootPath = new URL(ROOT, location.href).pathname;
  const rel = decodeURI(path.startsWith(rootPath) ? path.slice(rootPath.length) : path.replace(/^\//, ""));
  const SV = (d) => `<svg viewBox="0 0 16 16" aria-hidden="true">${d}</svg>`;
  const IC = {
    hub: SV('<path d="M2.5 7.5 8 3l5.5 4.5V13h-11z"/>'),
    exams: SV('<rect x="3" y="2" width="10" height="12" rx="1.5"/><circle cx="6" cy="6" r="1"/><circle cx="10" cy="6" r="1"/><circle cx="6" cy="10" r="1"/><path d="M9 10h2"/>'),
    learn: SV('<path d="M2.5 3.5c1.8-.9 3.7-.8 5.5.4 1.8-1.2 3.7-1.3 5.5-.4v9c-1.8-.9-3.7-.8-5.5.4-1.8-1.2-3.7-1.3-5.5-.4z"/><path d="M8 3.9v9"/>'),
    practice: SV('<circle cx="8" cy="8" r="5.5"/><circle cx="8" cy="8" r="2.5"/>'),
    x: SV('<path d="M4 4l8 8M12 4l-8 8"/>'),
    lessons: SV('<path d="M2.5 3.5c1.8-.9 3.7-.8 5.5.4 1.8-1.2 3.7-1.3 5.5-.4v9c-1.8-.9-3.7-.8-5.5.4-1.8-1.2-3.7-1.3-5.5-.4z"/><path d="M8 3.9v9"/>'),
    lectures: SV('<rect x="2" y="3.5" width="12" height="8.5" rx="1.8"/><path d="M7 6v3.5l3-1.75z"/><path d="M5.5 14h5"/>'),
    cards: SV('<rect x="2.5" y="4.5" width="8.5" height="9" rx="1.4"/><path d="M5 4.5V3.6c0-.6.5-1.1 1.1-1.1h6.3c.6 0 1.1.5 1.1 1.1v7.3c0 .6-.5 1.1-1.1 1.1H11"/>'),
    dict: SV('<path d="M3 2.5h8.5a1.5 1.5 0 0 1 1.5 1.5v9.5H4.5A1.5 1.5 0 0 1 3 12z"/><path d="M3 12a1.5 1.5 0 0 1 1.5-1.5H13M6 5.5h4"/>'),
  };
  const LEARN = [["lessons", "레슨"], ["lectures", "강의"], ["cards", "카드"], ["dict", "사전"]];

  /* ---------------------------------------------------------------- 지금 과목 */
  function lastSubject() { const l = LS.get("mocklab-subject"); return BY[l] ? l : ""; }
  function hashSubject(base) {
    const last = lastSubject();
    if (/(^|\/)teps\/voca(\.html)?$/.test(rel)) {
      const m = /^#\/k\/([\w-]+)/.exec(location.hash);
      if (!m) return "teps";
      if (last && BY[last].dk.includes(m[1])) return last;
      return T.deck[m[1]] || base;
    }
    if (/(^|\/)teps\/dict(\.html)?$/.test(rel)) return last && BY[last].L.dict ? last : base;
    if (/(^|\/)exam\/run(\.html)?$/.test(rel)) { const e = (q.get("e") || "").toLowerCase(); return T.exam[e] || base; }
    if (/^practice\//.test(rel)) { const e = (q.get("exam") || "").toLowerCase(); return T.exam[e] || ""; }
    return base;
  }
  function place(s) {
    if (!s) return ["", ""];
    if (/(^|\/)teps\/voca(\.html)?$/.test(rel) || /^teps\/voca\//.test(rel)) return ["learn", "cards"];
    if (/(^|\/)teps\/dict(\.html)?$/.test(rel)) return ["learn", "dict"];
    if (/^practice\//.test(rel)) return ["practice", ""];
    return null;   // 빌드가 그린 대로
  }
  const learnHref = (s) => ROOT + s.base + "/learn.html";

  function subnavHTML(s, pl) {
    const cur = (k) => (pl[0] === k ? ' aria-current="page"' : "");
    let h = `<nav class="lab-subnav" aria-label="${esc(s.n)} 메뉴" data-subject="${esc(s.id)}"><div class="lab-subnav-in">
      <a class="lab-subnav-t" href="${ROOT}${esc(s.hub)}"><i class="lab-dot c-${esc(s.c)}" aria-hidden="true"></i>${esc(s.n)}</a><div class="lab-subnav-l">
      <a href="${ROOT}${esc(s.hub)}" data-sn="hub"${cur("hub")}>개요</a>
      <a href="${ROOT}exams.html?subject=${esc(s.id)}" data-sn="exams"${cur("exams")}>모의고사<small>${s.t}</small></a>
      ${Object.keys(s.L).length ? `<a href="${learnHref(s)}" data-sn="learn"${cur("learn")}>학습</a>` : ""}
      ${s.pr ? `<a href="${ROOT}practice/?exam=${esc(s.pr)}" data-sn="practice"${cur("practice")}>맞춤 연습</a>` : ""}</div></div>`;
    const tools = LEARN.filter(([k]) => s.L[k]);
    if (pl[0] === "learn" && tools.length > 1) {
      h += `<div class="lab-subnav-2" aria-label="${esc(s.n)} 학습 도구">${tools.map(([k, name]) => { const t = s.L[k];
        return `<a href="${ROOT}${esc(t[1])}" data-sl="${k}"${k === pl[1] ? ' aria-current="page"' : ""}>${IC[k]}${esc(t[0] || name)}${t[2] ? `<small>${esc(t[2])}</small>` : ""}</a>`; }).join("")}</div>`;
    }
    return h + "</nav>";
  }

  let NOW = "";
  function apply() {
    const head = document.querySelector(".lab-nav[data-subject]");
    const base = head ? head.dataset.subject || "" : "";
    const subj = hashSubject(base);
    NOW = subj;
    if (subj) LS.set("mocklab-subject", subj);
    const s = BY[subj], target = s || BY[lastSubject()] || T.s[0];
    if (head) {
      head.dataset.subjectNow = subj;
      const btn = head.querySelector(".lab-subj");
      if (btn) {
        const n = btn.querySelector(".lab-subj-n"), dot = btn.querySelector(".lab-dot");
        const name = s ? s.n : "과목";
        if (n && n.textContent !== name) n.textContent = name;
        if (dot) dot.className = "lab-dot c-" + (s ? s.c : "none");
        btn.setAttribute("aria-label", s ? `과목: ${s.n} (바꾸기)` : "과목 고르기");
      }
      const L = head.querySelector('[data-nav="learn"]');
      if (L && target) L.setAttribute("href", learnHref(target));
    }
    const tab = document.querySelector('.lab-tabbar a[data-tab="learn"]');
    if (tab && target) tab.setAttribute("href", learnHref(target));
    // 하위 메뉴: 공용 화면(VOCA·사전·맞춤 연습)은 과목에 따라 다시 그린다. 시험 실행기에는 두지 않는다.
    const pl = place(s);
    const cur = document.querySelector(".lab-subnav");
    if (pl && !/(^|\/)exam\/run/.test(rel)) {
      if (s) {
        const html = subnavHTML(s, pl);
        if (cur) { if (cur.dataset.subject !== s.id || cur.dataset.client !== pl.join()) { cur.outerHTML = html; mark(pl); } }
        else if (head) { head.insertAdjacentHTML("afterend", html); mark(pl); }
      } else if (cur) cur.remove();
    }
    if (pl && pl[0] === "learn" && tab) {
      document.querySelectorAll(".lab-tabbar a[aria-current]").forEach((a) => a.removeAttribute("aria-current"));
      tab.setAttribute("aria-current", "page");
    }
  }
  function mark(pl) { const n = document.querySelector(".lab-subnav"); if (n) n.dataset.client = pl.join(); }

  /* ---------------------------------------------------------------- 시트(과목 전환) */
  let sheet = null, lastFocus = null;
  function closeSheet() {
    if (!sheet || sheet.hidden) return;
    sheet.hidden = true;
    document.documentElement.classList.remove("lab-sheet-open");
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  // 시트·검색 화면 스타일(assets/nav-ui.css)은 처음 열 때 받는다
  let cssP = null;
  function uiCSS() {
    if (!cssP) cssP = new Promise((res) => {
      if (document.querySelector("link[data-nav-ui]")) return res();
      const l = document.createElement("link");
      l.rel = "stylesheet"; l.href = ROOT + "assets/nav-ui.css"; l.dataset.navUi = "1";
      l.onload = l.onerror = () => res();
      document.head.appendChild(l);
      setTimeout(res, 2000);
    });
    return cssP;
  }
  function openSubjects(ev) {
    if (ev) ev.preventDefault();
    if (!cssP || !document.querySelector("link[data-nav-ui]")) { uiCSS().then(() => openSubjects()); return; }
    lastFocus = document.activeElement;
    if (!sheet) {
      sheet = document.createElement("div");
      sheet.className = "lab-ss-bg";
      sheet.addEventListener("click", (e) => { if (e.target === sheet || e.target.closest("[data-ss-close]")) closeSheet(); });
      sheet.addEventListener("keydown", (e) => { if (e.key === "Escape") closeSheet(); trap(e, sheet); });
      sheet.addEventListener("input", (e) => { if (e.target.matches(".lab-ss-q")) filterSubjects(e.target.value); });
      document.body.appendChild(sheet);
    }
    sheet.innerHTML = subjectsHTML();
    sheet.hidden = false;
    document.documentElement.classList.add("lab-sheet-open");
    position();
    const f = sheet.querySelector(".lab-ss-q") || sheet.querySelector("[aria-current]") || sheet.querySelector("a");
    f && f.focus({ preventScroll: true });
  }
  function position() {
    const box = sheet && sheet.querySelector(".lab-ss");
    const btn = document.querySelector(".lab-subj");
    if (!box) return;
    if (innerWidth > 760 && btn) {
      const r = btn.getBoundingClientRect();
      box.style.left = Math.max(12, Math.min(r.left, innerWidth - box.offsetWidth - 12)) + "px";
      box.style.top = (r.bottom + 8) + "px";
    } else { box.style.left = ""; box.style.top = ""; }
  }
  function subjectsHTML() {
    const recent = (LS.json("mocklab-subjects-seen") || []).filter((id) => BY[id]);
    const n = T.s.length;
    const row = (s) => `<li class="lab-ss-i" data-ss-text="${esc((s.n + " " + s.f + " " + s.d).toLowerCase())}">
        <a class="lab-ss-main" href="${ROOT}${esc(s.hub)}"${s.id === NOW ? ' aria-current="true"' : ""}><i class="lab-dot c-${esc(s.c)}" aria-hidden="true"></i><b>${esc(s.n)}</b><span>${esc(s.d)}</span></a>
        <span class="lab-ss-go"><a href="${ROOT}exams.html?subject=${esc(s.id)}">모의고사 <small>${s.t}</small></a>${Object.keys(s.L).length ? `<a href="${learnHref(s)}">학습${s.l ? ` <small>${s.l + s.v}</small>` : ""}</a>` : ""}${s.pr ? `<a href="${ROOT}practice/?exam=${esc(s.pr)}">맞춤</a>` : ""}</span></li>`;
    let h = `<div class="lab-ss" role="dialog" aria-modal="true" aria-labelledby="lab-ss-h"><div class="lab-ss-head"><h2 id="lab-ss-h">과목 고르기</h2><span>${n}과목${T.soon.length ? ` · 준비 중 ${T.soon.length}` : ""}</span>
      <button type="button" class="lab-ss-x" data-ss-close aria-label="닫기">${IC.x}</button></div>`;
    if (n > 6) h += `<input class="lab-ss-q" type="search" placeholder="과목 찾기 (예: 한국사, ㅌㅅ)" aria-label="과목 찾기" autocomplete="off">`;
    h += `<div class="lab-ss-body">`;
    if (recent.length > 1 && n > 4) h += `<section><h3>최근 공부한 과목</h3><ul>${recent.slice(0, 3).map((id) => row(BY[id])).join("")}</ul></section>`;
    for (const [gid, gname] of T.g) {
      const ss = T.s.filter((s) => s.g === gid), soon = T.soon.filter((x) => x[1] === gid);
      if (!ss.length && !soon.length) continue;
      h += `<section><h3>${esc(gname)}</h3><ul>${ss.map(row).join("")}${soon.map((x) => `<li class="lab-ss-i soon" data-ss-text="${esc(x[0].toLowerCase())}"><span class="lab-ss-main"><i class="lab-dot c-none" aria-hidden="true"></i><b>${esc(x[0])}</b><span>준비 중 · ${esc(x[2])}</span></span></li>`).join("")}</ul></section>`;
    }
    h += `<p class="lab-ss-empty" hidden>맞는 과목이 없어요.</p></div><a class="lab-ss-all" href="${ROOT}subjects.html">전체 과목 보기</a></div>`;
    return h;
  }
  function filterSubjects(v) {
    const w = norm(v);
    let any = false;
    sheet.querySelectorAll(".lab-ss-i").forEach((li) => {
      const t = li.dataset.ssText || "";
      const ok = !w || t.includes(w) || cho(t).includes(w);
      li.hidden = !ok; any = any || ok;
    });
    sheet.querySelectorAll(".lab-ss-body section").forEach((sec) => { sec.hidden = !sec.querySelector(".lab-ss-i:not([hidden])"); });
    sheet.querySelector(".lab-ss-empty").hidden = any;
  }
  function trap(e, box) {
    if (e.key !== "Tab") return;
    const f = [...box.querySelectorAll("a[href],button,input")].filter((x) => x.offsetParent !== null);
    if (!f.length) return;
    const a = f[0], z = f[f.length - 1];
    if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
    else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
  }
  // 초성: 한글 음절 → 첫소리 (과목 찾기·검색 공용)
  const CHO = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ";
  function cho(s) { let o = ""; for (const ch of s) { const c = ch.charCodeAt(0) - 0xac00; o += c >= 0 && c < 11172 ? CHO[Math.floor(c / 588)] : ch; } return o; }
  function norm(s) { return String(s || "").normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim(); }

  /* ---------------------------------------------------------------- 통합 검색 (assets/search.js를 처음 열 때 받는다) */
  let searchLoading = null;
  function openSearch(qv, opts) {
    lastFocus = document.activeElement;
    if (window.MocklabSearch && window.MocklabSearch.open) return uiCSS().then(() => window.MocklabSearch.open(qv, opts));
    if (!searchLoading) {
      searchLoading = new Promise((res, rej) => {
        const s = document.createElement("script");
        s.src = ROOT + "assets/search.js"; s.dataset.root = ROOT;
        s.onload = res; s.onerror = rej;
        document.head.appendChild(s);
      });
    }
    return Promise.all([searchLoading, uiCSS()]).then(() => window.MocklabSearch.open(qv, opts)).catch(() => { location.href = ROOT + "search.html" + (qv ? "?q=" + encodeURIComponent(qv) : ""); });
  }
  document.addEventListener("click", (e) => {
    const a = e.target.closest("[data-search-open]");
    if (a && !e.defaultPrevented && !e.metaKey && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); openSearch(""); return; }
    const b = e.target.closest("[data-subj-open]");
    if (b && !e.metaKey && !e.ctrlKey && !e.shiftKey) { openSubjects(e); return; }
    // 탭 막대: 지금 탭을 다시 누르면 맨 위로
    const t = e.target.closest(".lab-tabbar a[aria-current]");
    if (t && !t.hasAttribute("data-search-open") && scrollY > 40) { e.preventDefault(); scrollTo({ top: 0, behavior: reduce.matches ? "auto" : "smooth" }); }
  });
  document.addEventListener("keydown", (e) => {
    const typing = /^(input|textarea|select)$/i.test((e.target.tagName || "")) || e.target.isContentEditable;
    if ((e.key === "/" && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k")) {
      if (document.querySelector(".tp-test-run, body.tp-running")) return;   // 시험 실행 중에는 끈다
      e.preventDefault(); openSearch("");
    }
  });
  addEventListener("resize", () => { if (sheet && !sheet.hidden) position(); tabH(); });
  // 아래 탭 막대의 실제 높이(안전 영역 포함) → --lab-tabbar-h: 상세 고정 단추·떠 있는 단추(--lab-float-bottom)가 바로 위에 붙게
  function tabH() { const t = document.querySelector(".lab-tabbar"); const h = t && t.offsetHeight; if (h) document.documentElement.style.setProperty("--lab-tabbar-h", h + "px"); else document.documentElement.style.removeProperty("--lab-tabbar-h"); }

  /* ---------------------------------------------------------------- 최근 본 것 */
  const RKEY = "mocklab-recent-v1";
  function recent() { const r = LS.json(RKEY); return Array.isArray(r) ? r : []; }
  function track(item) {
    if (!item || !item.u || !item.t) return;
    const list = recent().filter((x) => x.u !== item.u);
    list.unshift(Object.assign({ at: Date.now() }, item));
    LS.set(RKEY, JSON.stringify(list.slice(0, 20)));
  }
  const cleanTitle = (t) => String(t || "").replace(/\s*[—|]\s*(모의고사랩|공식 모의고사).*$/, "").replace(/\s*—\s*모의고사랩$/, "").trim();
  function trackPage() {
    const h1 = document.querySelector("main h1, h1");
    const title = cleanTitle((h1 && h1.textContent) || document.title);
    let k = "";
    if (/^exam\/[a-z0-9]+-[a-z0-9-]+(\.html)?$/.test(rel) && !/run(\.html)?$/.test(rel)) k = "t";
    else if (/\/learn(\.html)?$/.test(rel)) k = "p";
    else if (/^(teps|kh)\/lessons\/[\w-]+(\.html)?$/.test(rel)) k = "l";
    else if (/^teps\/lectures\/[\w-]+(\.html)?$/.test(rel)) k = "v";
    else if (T.s.some((s) => rel === s.hub || rel === s.hub.replace(/index\.html$/, ""))) k = "s";
    if (k) track({ k, t: title, u: location.pathname + location.search, s: NOW });
  }
  function trackHash() {
    const m = /^#\/(l|v)\/([\w-]+)/.exec(location.hash);
    if (!m) return;
    setTimeout(() => {
      const h1 = document.querySelector("#ls-app h1, #lp-app h1, main h1");
      const t = h1 ? h1.textContent.trim() : "";
      if (t) track({ k: m[1], t, u: location.pathname + location.hash, s: NOW });
    }, 900);
  }
  function seenSubject() {
    if (!NOW) return;
    const r = (LS.json("mocklab-subjects-seen") || []).filter((x) => x !== NOW);
    r.unshift(NOW); LS.set("mocklab-subjects-seen", JSON.stringify(r.slice(0, 8)));
  }

  /* ---------------------------------------------------------------- 시작 */
  window.MocklabNav = { table: T, subject: () => NOW, apply, openSubjects, openSearch, recent, track, cho, norm, root: ROOT, closeSheet };
  const boot = () => {
    apply(); seenSubject(); trackPage(); trackHash(); tabH();
    // 홈 과목 카드: 최근 공부한 과목을 앞으로(처음 6개만 보인다)
    const hs = document.querySelector(".hs-grid");
    if (hs) (LS.json("mocklab-subjects-seen") || []).slice().reverse().forEach((id) => { const c = hs.querySelector(`.hs-card[data-subj="${id}"]`); if (c) hs.prepend(c); });
    if (/^search(\.html)?$/.test(rel)) openSearch(q.get("q") || "", { inline: document.getElementById("lab-search-page") });
  };
  addEventListener("hashchange", () => { apply(); trackHash(); });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
