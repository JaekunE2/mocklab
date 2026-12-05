/* TEPS 레슨: 목록(#/ — 학습 경로 · 영역별) · 읽기(#/l/<id>) — 데이터는 data/lessons.json
 * 기록은 이 브라우저의 localStorage("mocklab-lessons-v1")에만:
 *   {done:{id:ts}, read:{id:pct}, quiz:{id:{qi:choice}}, last:id, filter, view,
 *    blk:{id:{bi:ts}} (형식 블록 완료), drill:{"id:bi":{m:ts, best}} (드릴 숙달)}
 * 레슨 블록 형식(문제 먼저·1분 카드·단계별 힌트·함정 해부·패턴 드릴·문장 분석·받아쓰기·실전 풀이)은 content/lessons/SCHEMA.md
 */
(function () {
  "use strict";
  const KEY = "mocklab-lessons-v1";
  let SECS = { /* [kh-lessons] let: data.secs가 덮어씀 [/kh-lessons] */
    ALL: { name: "공통", en: "Strategy", c: "var(--lab-omr)" },
    L: { name: "청해", en: "Listening", c: "var(--lab-sec-l)" },
    V: { name: "어휘", en: "Vocabulary", c: "var(--lab-sec-v)" },
    G: { name: "문법", en: "Grammar", c: "var(--lab-sec-g)" },
    R: { name: "독해", en: "Reading", c: "var(--lab-sec-r)" },
  };
  let ORDER = ["ALL", "L", "V", "G", "R"];
  const LET = ["a", "b", "c", "d", "e"];
  const app = document.getElementById("ls-app");
  const bar = document.getElementById("ls-progress");
  const hero = document.querySelectorAll("[data-list-only]");
  /* [kh-lessons] 과목 설정(#ls-app data-*): 없으면 TEPS 그대로. 영역 이름·색·순서는 lessons.json의 "secs"·"order"로 덮어쓴다 */
  const CFG = Object.assign({ src: "data/lessons.json", crumb: "TEPS", exam: "teps", lectures: "data/lectures/index.json" }, app ? app.dataset : {});
  /* [/kh-lessons] */

  let L = [], UNITS = [], filter = "all", onlyTodo = false, CL = "en";
  let SRCNOTE = ""; // [kh-lessons] data.srcNote: 출처 안내 문구 덮어쓰기
  let VID = {};   // lesson_id → 영상 강의 {id, duration} (data/lectures/index.json, 없으면 비어 있음)
  let st = load();

  function load() {
    const blank = { done: {}, read: {}, quiz: {}, last: null, filter: "all", view: null, blk: {}, drill: {} };
    try {
      const v = JSON.parse(localStorage.getItem(KEY)) || {};
      return Object.assign(blank, v, { done: v.done || {}, read: v.read || {}, quiz: v.quiz || {}, blk: v.blk || {}, drill: v.drill || {} });
    } catch (e) { return blank; }
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} }

  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  // 인라인: **굵게**, __밑줄__, ____ 빈칸, ~~취소선~~
  const fmt = (s) => esc(s == null ? "" : s)
    .replace(/_{4,}/g, '<span class="ls-blank" aria-label="빈칸"></span>')
    .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
    .replace(/__(.+?)__/g, "<u>$1</u>")
    .replace(/~~(.+?)~~/g, "<s>$1</s>");
  const fmtNL = (s) => String(s == null ? "" : s).split("\n").map(fmt).join("<br>");
  const svg = (d) => `<svg class="tp-ic" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const IC = {
    check: svg('<path d="M3.5 8.5l3 3 6-7"/>'),
    left: svg('<path d="M10 4L6 8l4 4"/>'),
    right: svg('<path d="M6 4l4 4-4 4"/>'),
    ext: svg('<path d="M9 3h4v4M13 3L7.5 8.5M11 9.5V13H3V5h3.5"/>'),
    go: svg('<path d="M3 8h10M9 4l4 4-4 4"/>'),
    warn: svg('<path d="M8 2.5l6 11H2z"/><path d="M8 6.5v3M8 11.6v.1"/>'),
    bulb: svg('<path d="M5.5 10.5a4 4 0 1 1 5 0V12h-5z"/><path d="M6 14h4"/>'),
    play: '<svg class="tp-ic" viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3v10l8-5z" fill="currentColor"/></svg>',
    stop: '<svg class="tp-ic" viewBox="0 0 16 16" aria-hidden="true"><rect x="4" y="4" width="8" height="8" rx="1" fill="currentColor"/></svg>',
    redo: svg('<path d="M3 8a5 5 0 1 0 1.5-3.5M3 3v3h3"/>'),
    // 형식 아이콘
    problem: svg('<circle cx="8" cy="8" r="5.5"/><path d="M6.4 6.3a1.7 1.7 0 1 1 2.3 1.6c-.5.2-.7.6-.7 1.1M8 11.3v.1"/>'),
    cards: svg('<rect x="2.5" y="4" width="8" height="9" rx="1.5"/><path d="M5.5 2.5h6.5a1.5 1.5 0 0 1 1.5 1.5v7"/>'),
    hints: svg('<path d="M5.5 10.5a4 4 0 1 1 5 0V12h-5z"/><path d="M6 14h4"/>'),
    traps: svg('<circle cx="7" cy="7" r="4"/><path d="M10 10l3.5 3.5"/>'),
    drill: svg('<path d="M9 2L4 9h4l-1 5 5-7H8z"/>'),
    parse: svg('<path d="M2 12h3M6.5 12h3M11 12h3"/><path d="M3.5 12V8h9v4M8 8V4"/>'),
    dictation: svg('<path d="M3 6v4h2.5L9 13V3L5.5 6z"/><path d="M11.5 5.5a3.5 3.5 0 0 1 0 5"/>'),
    walk: svg('<path d="M3 13.5h3l1-3 2 3h4"/><circle cx="9.5" cy="3.5" r="1.4"/><path d="M6.5 8l2-2.2 2.2 1.6L12.5 6"/>'),
    clock: svg('<circle cx="8" cy="8" r="5.5"/><path d="M8 5v3.2l2 1.3"/>'),
    path: svg('<circle cx="4" cy="12" r="1.6"/><circle cx="12" cy="4" r="1.6"/><path d="M5.5 11.5C10 11 6 5 10.5 4.5"/>'),
    list: svg('<path d="M5.5 4h8M5.5 8h8M5.5 12h8M2.5 4h.1M2.5 8h.1M2.5 12h.1"/>'),
  };
  const FORMATS = { problem: "문제 먼저", cards: "1분 카드", hints: "단계별 힌트", traps: "함정 해부", drill: "패턴 드릴", parse: "문장 분석", dictation: "받아쓰기", walk: "실전 풀이" };
  const isInter = (b) => !!(b && FORMATS[b.t]);
  const lessonFormats = (l) => (l.body ? [...new Set(l.body.filter(isInter).map((b) => b.t))] : l.fmts || []);   // [ia-split] 색인에는 fmts
  const langA = (b) => { const g = (b && b.lang) || CL; return g ? ` lang="${esc(g)}"` : ""; };

  /* ---------- 목록 ---------- */
  function secCount(sec) { return L.filter((l) => sec === "all" || l.sec === sec).length; }
  function isDone(id) { return !!st.done[id]; }
  const byId = (id) => L.find((l) => l.id === id);

  function fmtBadges(l, max) {
    const f = lessonFormats(l);
    if (!f.length) return "";
    return `<span class="ls-fmts">${f.slice(0, max || 3).map((k) => `<span class="ls-fmt" title="${FORMATS[k]}">${IC[k]}${FORMATS[k]}</span>`).join("")}</span>`;
  }

  function renderList() {
    const fromLesson = document.body.dataset.lsView === "lesson";
    document.body.dataset.lsView = "list";
    if (fromLesson) window.scrollTo(0, 0);
    hero.forEach((el) => (el.hidden = false));
    bar.style.transform = "scaleX(0)";
    const total = L.length, done = L.filter((l) => isDone(l.id)).length;
    const mins = L.reduce((a, l) => a + (l.minutes || 0), 0);
    document.querySelectorAll("[data-ls-n]").forEach((el) => {
      const k = el.dataset.lsN;
      el.textContent = k === "lessons" ? total : k === "mins" ? mins : k === "done" ? done : el.textContent;
    });
    const view = UNITS.length && st.view !== "sec" ? "path" : "sec";
    const last = st.last && byId(st.last);
    const next = nextLesson();
    let h = "";
    h += `<div class="ls-top">`;
    // [ia-scale] 레슨이 많으면(60개 넘게) 점 대신 한 줄 막대
    h += total > 60 ? `<div class="ls-meter-bar" role="img" aria-label="레슨 ${total}개 중 ${done}개 완료"><i style="width:${Math.round((done / total) * 100)}%"></i><span>${done} / ${total}</span></div>`
      : `<div class="ls-meter" role="img" aria-label="레슨 ${total}개 중 ${done}개 완료">${L.map((l) => `<i class="${isDone(l.id) ? "on" : ""}" style="--c:${SECS[l.sec].c}"></i>`).join("")}</div>`;
    h += `<div class="ls-resume">`;
    if (last && !isDone(last.id)) h += `<a class="tp-btn primary" href="#/l/${last.id}">이어 읽기 · ${esc(last.title)}${IC.go}</a>`;
    else if (next) h += `<a class="tp-btn primary" href="#/l/${next.id}">${done ? "다음 레슨" : "첫 레슨 시작"} · ${esc(next.title)}${IC.go}</a>`;
    else h += `<span class="ls-alldone">${IC.check}모든 레슨을 끝냈어요</span>`;
    h += `</div></div>`;

    if (UNITS.length) {
      h += `<div class="ls-views" role="group" aria-label="보기 방식">`;
      h += `<button type="button" class="ls-view" data-view="path" aria-pressed="${view === "path"}">${IC.path}학습 경로</button>`;
      h += `<button type="button" class="ls-view" data-view="sec" aria-pressed="${view === "sec"}">${IC.list}영역별 목록</button>`;
      h += `</div>`;
    }
    // [ia-scale] 레슨이 많을 때: 찾기(제목·요약·초성)·형식·수준 거르기 → 한 줄 결과 목록. 학습 경로의 단원은 접고 펼친다.
    if (total > 12) h += findBar();
    h += `<div id="ls-body">${bodyHTML(view, total)}</div>`;
    app.innerHTML = h;
    bindFind(view, total);
    // [/ia-scale]
    app.querySelectorAll("[data-view]").forEach((b) => b.addEventListener("click", () => {
      st.view = b.dataset.view; save(); renderList();
    }));
    app.querySelectorAll("[data-filter]").forEach((b) => b.addEventListener("click", () => {
      filter = b.dataset.filter; st.filter = filter; save(); renderList();
    }));
    const todo = document.getElementById("ls-todo");
    if (todo) todo.addEventListener("change", () => { onlyTodo = todo.checked; renderList(); });
    if (view === "path") fillRecommend();
  }

  /* ---------- [ia-scale] 찾기·거르기 + 단원 접기 (2026-10-04, 레슨 수백 개 대비) ---------- */
  let findQ = "", findFmt = "", findLv = "";
  const unitOf = (id) => UNITS.find((u) => u.lessons.includes(id));
  const levelOf = (l) => { const u = unitOf(l.id); return u && (/^adv/.test(u.id) || /^심화/.test(u.title || "")) ? "adv" : "base"; };
  const finding = () => !!(findQ || findFmt || findLv);
  const choOf = (t) => (window.MocklabNav && MocklabNav.cho ? MocklabNav.cho(t) : t);
  function findBar() {
    const fm = [...new Set(L.flatMap(lessonFormats))];
    const lvs = UNITS.length ? [...new Set(L.map(levelOf))] : [];
    let h = `<div class="ls-find" role="search"><label class="ls-find-q"><span class="lab-sr">레슨 찾기</span>${IC.traps}<input type="search" id="ls-q" value="${esc(findQ)}" placeholder="레슨 찾기 (제목·내용·초성)" autocomplete="off" enterkeyhint="search"></label>`;
    h += `<div class="ls-find-c" role="group" aria-label="형식·수준">`;
    if (lvs.length > 1) h += [["base", "기본"], ["adv", "심화"]].map(([k, n]) => `<button type="button" class="ls-chip sm" data-lv="${k}" aria-pressed="${findLv === k}">${n}<small>${L.filter((l) => levelOf(l) === k).length}</small></button>`).join("");
    h += fm.map((k) => `<button type="button" class="ls-chip sm" data-fmt="${k}" aria-pressed="${findFmt === k}">${IC[k]}${FORMATS[k]}</button>`).join("");
    return h + `</div></div>`;
  }
  function bodyHTML(view, total) { return finding() ? renderFound() : view === "path" ? renderPath() : renderSecList(total); }
  function renderFound() {
    const q = (findQ || "").toLowerCase().trim(), words = q.split(/\s+/).filter(Boolean);
    const hit = L.map((l, i) => ({ l, i })).filter(({ l }) => {
      if (findFmt && !lessonFormats(l).includes(findFmt)) return false;
      if (findLv && levelOf(l) !== findLv) return false;
      if (!words.length) return true;
      const t = (l.title + " " + (l.summary || "") + " " + (l.tags || []).join(" ") + " " + ((unitOf(l.id) || {}).title || "")).toLowerCase();
      const c = choOf(t).replace(/\s/g, "");
      return words.every((w) => t.includes(w) || (/^[ㄱ-ㅎ]+$/.test(w) && c.includes(w)));
    });
    let h = `<div class="ls-found-h"><b>${hit.length}</b>개 레슨 <button type="button" class="ls-find-x" data-find-clear>조건 지우기</button></div>`;
    if (!hit.length) return h + `<p class="ls-empty">맞는 레슨이 없어요. 낱말을 줄이거나 초성으로 찾아보세요.</p>`;
    h += `<ol class="ls-cards">`;
    hit.forEach(({ l }) => {
      const d = isDone(l.id), pct = Math.round(st.read[l.id] || 0), u = unitOf(l.id);
      h += `<li><a class="ls-card${d ? " done" : ""}" href="#/l/${l.id}" data-id="${l.id}" style="--c:${SECS[l.sec].c}">`;
      h += `<span class="ls-no" style="color:var(--c)">${esc(SECS[l.sec].name)}</span>`;
      h += `<span class="ls-card-b"><span class="ls-card-t">${esc(l.title)}</span><span class="ls-card-s">${u ? esc(u.title) + " · " : ""}${esc(l.summary)}</span>${fmtBadges(l)}</span>`;
      h += `<span class="ls-card-m"><span class="ls-min">${l.minutes}분</span>${VID[l.id] ? '<span class="ls-vbadge" title="영상 강의 있음">영상</span>' : ""}${stateDot(l.id, d, pct)}</span></a></li>`;
    });
    return h + `</ol>`;
  }
  let findBound = false;
  function bindFind(view, total) {
    const body = document.getElementById("ls-body");
    const redraw = () => { body.innerHTML = bodyHTML(view, total); bindBody(); if (!finding() && view === "path") fillRecommend(); };
    const q = document.getElementById("ls-q");
    let t = 0;
    if (q) q.addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => { findQ = q.value; redraw(); }, 160); });
    app.querySelectorAll("[data-fmt],[data-lv]").forEach((b) => b.addEventListener("click", () => {
      if (b.dataset.fmt) findFmt = findFmt === b.dataset.fmt ? "" : b.dataset.fmt;
      else findLv = findLv === b.dataset.lv ? "" : b.dataset.lv;
      app.querySelectorAll("[data-fmt]").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.fmt === findFmt)));
      app.querySelectorAll("[data-lv]").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.lv === findLv)));
      redraw();
    }));
    if (!findBound) {
      findBound = true;
      app.addEventListener("click", (e) => {
        const c = e.target.closest("[data-find-clear]");
        if (c) { findQ = findFmt = findLv = ""; renderList(); return; }
        const tg = e.target.closest("[data-utg]");
        if (tg) {
          const li = tg.closest(".ls-unit"), open = tg.getAttribute("aria-expanded") !== "true";
          tg.setAttribute("aria-expanded", String(open)); li.classList.toggle("shut", !open); tg.querySelector(".ls-tg-t").textContent = open ? "접기" : "펼치기";
          st.uo = Object.assign({}, st.uo, { [tg.dataset.utg]: open ? 1 : 0 }); save();
          const ol = li.querySelector("ol.ls-nodes[data-lazy]");
          if (open && ol) { const u = UNITS.find((x) => x.id === ol.dataset.lazy); ol.innerHTML = nodesHTML(u.lessons.filter((x) => byId(x)), nextLesson()); ol.removeAttribute("data-lazy"); }
        }
      });
    }
  }
  function bindBody() {
    app.querySelectorAll("#ls-body [data-filter]").forEach((b) => b.addEventListener("click", () => { filter = b.dataset.filter; st.filter = filter; save(); renderList(); }));
    const todo = document.getElementById("ls-todo");
    if (todo) todo.addEventListener("change", () => { onlyTodo = todo.checked; renderList(); });
  }
  /* ---------- [/ia-scale] ---------- */

  function nextLesson() {
    // 경로 순서로 아직 안 끝낸 첫 레슨
    const seq = UNITS.length ? UNITS.flatMap((u) => u.lessons) : L.map((l) => l.id);
    const id = seq.find((x) => byId(x) && !isDone(x));
    return id ? byId(id) : L.find((l) => !isDone(l.id));
  }

  function renderSecList(total) {
    let h = `<div class="ls-filters" role="group" aria-label="영역 고르기">`;
    h += chip("all", "전체", total);
    ORDER.forEach((s) => { if (secCount(s)) h += chip(s, SECS[s].name, secCount(s)); });
    h += `<label class="ls-todo"><input type="checkbox" id="ls-todo"${onlyTodo ? " checked" : ""}> 안 읽은 것만</label>`;
    h += `</div>`;
    let shown = 0;
    ORDER.forEach((s) => {
      if (filter !== "all" && filter !== s) return;
      const items = L.map((l, i) => ({ l, i })).filter(({ l }) => l.sec === s && (!onlyTodo || !isDone(l.id)));
      if (!items.length) return;
      shown += items.length;
      const sd = items.filter(({ l }) => isDone(l.id)).length;
      h += `<section class="ls-group" style="--c:${SECS[s].c}" aria-labelledby="g-${s}">`;
      h += `<div class="ls-group-h"><h2 id="g-${s}"><i aria-hidden="true"></i>${SECS[s].name}<span class="en">${SECS[s].en}</span></h2><span>${sd}/${L.filter((l) => l.sec === s).length} 완료</span></div>`;
      h += `<ol class="ls-cards">`;
      items.forEach(({ l, i }) => {
        const d = isDone(l.id), pct = Math.round(st.read[l.id] || 0);
        h += `<li><a class="ls-card${d ? " done" : ""}" href="#/l/${l.id}" data-id="${l.id}">`;
        h += `<span class="ls-no">${String(i + 1).padStart(2, "0")}</span>`;
        h += `<span class="ls-card-b"><span class="ls-card-t">${esc(l.title)}</span><span class="ls-card-s">${esc(l.summary)}</span>${fmtBadges(l)}</span>`;
        h += `<span class="ls-card-m"><span class="ls-min">${l.minutes}분</span>${VID[l.id] ? '<span class="ls-vbadge" title="영상 강의 있음">영상</span>' : ""}`;
        h += stateDot(l.id, d, pct);
        h += `</span></a></li>`;
      });
      h += `</ol></section>`;
    });
    if (!shown) h += `<p class="ls-empty">${onlyTodo ? "이 영역은 모두 읽었어요." : "레슨이 없어요."}</p>`;
    return h;
  }
  function stateDot(id, d, pct) {
    return d ? `<span class="ls-state ok" aria-label="완료">${IC.check}<span class="lab-sr">완료</span></span>`
      : pct > 3 ? `<span class="ls-state part" style="--p:${pct}%" title="${pct}% 읽음"><span class="lab-sr">${pct}% 읽음</span></span>`
      : `<span class="ls-state" aria-hidden="true"></span>`;
  }
  function chip(k, label, n) {
    const c = k === "all" ? "var(--lab-ink)" : SECS[k].c;
    return `<button type="button" class="ls-chip" data-filter="${k}" aria-pressed="${filter === k}" style="--c:${c}">${label}<small>${n}</small></button>`;
  }

  /* ---------- 학습 경로: 단원 → 레슨 마디 ---------- */
  function nodesHTML(ids, nx) {   // [ia-scale] 학습 경로의 레슨 마디
    let h = "";
    ids.forEach((id) => {
      const l = byId(id), d = isDone(id), isNext = nx && nx.id === id, pct = Math.round(st.read[id] || 0);
      h += `<li><a class="ls-card ls-node${d ? " done" : ""}${isNext ? " next" : ""}" href="#/l/${id}" data-id="${id}" style="--c:${SECS[l.sec].c}">`;
      h += `<span class="ls-node-dot" aria-hidden="true">${d ? IC.check : ""}</span>`;
      h += `<span class="ls-card-b">${isNext ? '<span class="ls-node-next">다음 차례</span>' : ""}<span class="ls-card-t">${esc(l.title)}</span>${fmtBadges(l, 2)}</span>`;
      h += `<span class="ls-card-m"><span class="ls-min">${l.minutes}분</span>${VID[id] ? '<span class="ls-vbadge" title="영상 강의 있음">영상</span>' : ""}${!d && pct > 3 ? stateDot(id, false, pct) : ""}</span>`;
      h += `</a></li>`;
    });
    return h;
  }
  function renderPath() {
    const nx = nextLesson();
    let h = `<section class="ls-rec" id="ls-rec" aria-label="추천 레슨" aria-live="polite">${recHTML(null)}</section>`;
    h += `<ol class="ls-path">`;
    UNITS.forEach((u, ui) => {
      const ids = u.lessons.filter((x) => byId(x));
      const nd = ids.filter(isDone).length;
      const s = SECS[u.sec] || SECS.ALL;
      const state = nd === ids.length ? "done" : ids.some((x) => nx && x === nx.id) ? "now" : "";
      // [ia-scale] 단원 접기
      const fold = UNITS.length > 4, uo = (st.uo || {})[u.id];
      const open = !fold || (uo != null ? !!uo : state === "now" || (nd > 0 && nd < ids.length));
      h += `<li class="ls-unit ${state}${open ? "" : " shut"}" style="--c:${s.c}" aria-labelledby="u-${esc(u.id)}">`;
      h += `<div class="ls-unit-h"><span class="ls-unit-no" aria-hidden="true">${nd === ids.length ? IC.check : ui + 1}</span>`;
      h += `<div class="ls-unit-t"><h2 id="u-${esc(u.id)}"><span class="lab-sr">${ui + 1}단원 </span>${esc(u.title)}</h2>${u.desc ? `<p>${esc(u.desc)}</p>` : ""}</div>`;
      h += `<span class="ls-unit-c"><b>${nd}</b>/${ids.length}${fold ? `<button type="button" class="ls-unit-tg" data-utg="${esc(u.id)}" aria-expanded="${open}" aria-controls="un-${esc(u.id)}"><span class="lab-sr">${esc(u.title)} </span><span class="ls-tg-t">${open ? "접기" : "펼치기"}</span></button>` : ""}</span>`;
      h += `<i class="ls-unit-bar" aria-hidden="true"><i style="width:${ids.length ? Math.round((nd / ids.length) * 100) : 0}%"></i></i></div>`;
      // [ia-scale] 접힌 단원의 레슨 마디는 펼칠 때 그린다(레슨 수백 개여도 DOM이 가볍게)
      h += `<ol class="ls-nodes" id="un-${esc(u.id)}"${open ? "" : ` data-lazy="${esc(u.id)}"`}>${open ? nodesHTML(ids, nx) : ""}</ol></li>`;
    });
    h += `</ol>`;
    return h;
  }

  // 추천: 맞춤 모의고사 기록(window.MocklabPractice.getStats)의 약한 유형 → 그 유형의 레슨. 기록이 없으면 경로상 다음 레슨.
  function recHTML(weak) {
    const nx = nextLesson();
    let h = `<div class="ls-rec-h"><h2>지금 할 레슨</h2>`;
    if (weak && weak.length) h += `<span>맞춤 모의고사 기록에서 약한 유형 기준</span>`;
    else h += `<span>경로 순서대로 · 모의고사를 풀면 약한 유형에 맞춰 골라 드려요</span>`;
    h += `</div><ul class="ls-rec-list">`;
    const seen = new Set();
    let n = 0;
    (weak || []).forEach((t) => {
      if (n >= 3) return;
      const cand = L.filter((l) => (l.tags || []).includes(t.id) && !seen.has(l.id));
      const pick = cand.find((l) => !isDone(l.id)) || cand[0];
      if (!pick) return;
      seen.add(pick.id); n++;
      h += recItem(pick, `<span class="ls-rec-why">약한 유형 · <b>${esc(t.name)}</b> 추정 정답률 ${Math.round(t.est * 100)}%</span>`);
    });
    if (!n && nx) h += recItem(nx, `<span class="ls-rec-why">경로의 다음 레슨</span>`);
    if (!n && !nx) h += `<li class="ls-rec-empty">${IC.check}경로를 모두 마쳤어요. 맞춤 모의고사로 실력을 확인해 보세요.</li>`;
    return h + `</ul>`;
  }
  function recItem(l, why) {
    return `<li><a class="ls-rec-a" href="#/l/${l.id}" style="--c:${SECS[l.sec].c}"><span class="ls-rec-b">${why}<b class="ls-rec-t">${esc(l.title)}</b>${fmtBadges(l, 2)}</span>${IC.go}</a></li>`;
  }
  let statsP = null;
  function practiceStats() {
    if (statsP) return statsP;
    const has = (k) => { try { return !!localStorage.getItem(k); } catch (e) { return false; } };
    statsP = new Promise((res) => {
      if (window.MocklabPractice && window.MocklabPractice.getStats) return res(window.MocklabPractice);
      // 모의고사·맞춤 모의고사 기록이 있을 때만 practice.js를 불러온다(없으면 추천은 경로 순서)
      if (!has("mocklab-teps-v1") && !has("mocklab-exam-practice-v1") && !CFG.exam.split(",").some((x) => has(`mocklab-exam-${x}-v1`))) return res(null); // [kh-gloss] 범용 시험(한국사 등) 기록도
      const s = document.createElement("script");
      s.src = "../assets/practice.js"; s.async = true;
      s.onload = () => res(window.MocklabPractice || null);
      s.onerror = () => res(null);
      document.head.appendChild(s);
    }).then((P) => (P && P.getStats ? P.getStats() : null)).catch(() => null);
    return statsP;
  }
  function fillRecommend() {
    practiceStats().then((S) => {
      if (!S || !Array.isArray(S.tags)) return;
      const EXS = CFG.exam.split(","); // [kh-gloss] data-exam="kh,khb" — 여러 시험의 약한 유형
      const weak = S.tags.filter((t) => (EXS.includes(t.exam) || (!t.exam && CFG.exam === "teps")) && t.n >= 3 && t.est < 0.8).sort((a, b) => a.est - b.est);
      if (!weak.length) return;
      const box = document.getElementById("ls-rec");
      if (box) box.innerHTML = recHTML(weak);
    });
  }

  /* ---------- 읽기: 기본 블록 ---------- */
  function block(b, bi) {
    if (isInter(b)) return fblock(b, bi);
    switch (b.t) {
      case "h": return `<h2 class="ls-h">${fmt(b.x)}</h2>`;
      case "h3": return `<h3 class="ls-h3">${fmt(b.x)}</h3>`;
      case "p": return `<p>${fmt(b.x)}</p>`;
      case "ul": case "ol": return `<${b.t} class="ls-list">${b.items.map((x) => `<li>${fmt(x)}</li>`).join("")}</${b.t}>`;
      case "trap": case "tip": {
        const ic = b.t === "trap" ? IC.warn : IC.bulb;
        const title = b.title || (b.t === "trap" ? "함정" : "요령");
        let inner = b.x ? `<p>${fmt(b.x)}</p>` : "";
        if (b.items) inner += `<ul>${b.items.map((x) => `<li>${fmt(x)}</li>`).join("")}</ul>`;
        return `<aside class="ls-box ${b.t}"><div class="ls-box-h">${ic}<b>${fmt(title)}</b></div>${inner}</aside>`;
      }
      case "table":
        return `<div class="ls-table-wrap"><table class="ls-table"><thead><tr>${b.head.map((x) => `<th>${fmt(x)}</th>`).join("")}</tr></thead><tbody>${b.rows.map((r) => `<tr>${r.map((x, j) => `<td${j === 0 ? "" : ` data-label="${esc(b.head[j])}"`}>${fmt(x)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
      case "ex": {
        let h = `<figure class="ls-ex"><figcaption><span class="ls-ex-tag">${esc(b.label || "예제")}</span>${b.note ? `<span>${fmt(b.note)}</span>` : ""}</figcaption>`;
        if (b.lines) h += `<div class="ls-ex-lines" lang="en">${b.lines.map((x) => `<p>${fmt(x)}</p>`).join("")}</div>`;
        if (b.q) h += `<p class="ls-ex-q">${fmt(b.q)}</p>`;
        if (b.opts) h += `<ol class="ls-ex-opts" lang="en">${b.opts.map((o, i) => `<li><span class="let">${LET[i]}</span><span>${fmt(o)}</span></li>`).join("")}</ol>`;
        h += `<details class="ls-ex-ans"><summary>정답과 풀이 보기</summary><div>${b.a != null ? `<p><b class="ok">정답 (${LET[b.a]})</b></p>` : ""}<p>${fmt(b.e || "")}</p></div></details>`;
        return h + `</figure>`;
      }
      default: return "";
    }
  }

  /* ======================================================================
     형식 블록 (과목 중립 — content/lessons/SCHEMA.md)
     상태: 화면에만 있는 진행(FS[bi]) + 끝낸 블록(st.blk[레슨][bi])
     ====================================================================== */
  let CUR = null;          // 지금 읽는 레슨
  let FS = {};             // bi → 블록 진행 상태
  const blkDone = (bi) => !!(CUR && st.blk[CUR.id] && st.blk[CUR.id][bi]);
  function finishBlk(bi) {
    if (!CUR) return;
    const l = CUR;
    st.blk[l.id] = st.blk[l.id] || {};
    if (st.blk[l.id][bi]) return;
    st.blk[l.id][bi] = Date.now();
    // 확인 문제가 없는 레슨: 형식 블록을 모두 끝내면 완료
    const inter = (l.body || []).map((b, i) => (isInter(b) ? i : -1)).filter((i) => i >= 0);
    if (!(l.check && l.check.length) && inter.every((i) => st.blk[l.id][i]) && !st.done[l.id]) markDone(l, true);
    save();
    const tag = app.querySelector(`.lx[data-bi="${bi}"] .lx-done`);
    if (tag) tag.hidden = false;
    updateFmtProg();
  }
  function updateFmtProg() {
    const el = app.querySelector("[data-fmt-prog]");
    if (!el || !CUR) return;
    const inter = (CUR.body || []).map((b, i) => (isInter(b) ? i : -1)).filter((i) => i >= 0);
    const n = inter.filter((i) => blkDone(i)).length;
    el.textContent = `연습 ${n}/${inter.length}`;
    el.classList.toggle("all", n === inter.length);
  }
  const head = (b, bi, extra) => `<div class="lx-h"><span class="lx-tag">${IC[b.t]}${FORMATS[b.t]}</span>${b.title ? `<b class="lx-title">${fmt(b.title)}</b>` : ""}${extra || ""}<span class="lx-done"${blkDone(bi) ? "" : " hidden"}>${IC.check}끝냄</span></div>`;
  const linesHTML = (b) => (b.lines && b.lines.length ? `<div class="ls-ex-lines lx-lines"${langA(b)}>${b.lines.map((x) => `<p>${fmt(x)}</p>`).join("")}</div>` : "");
  const qHTML = (b) => (b.q ? `<p class="lx-q">${fmtNL(b.q)}</p>` : "");
  const btn = (x, label, cls, extra) => `<button type="button" class="lx-btn${cls ? " " + cls : ""}" data-x="${x}"${extra || ""}>${label}</button>`;

  function fblock(b, bi) {
    const R = { problem: rProblem, cards: rCards, hints: rHints, traps: rTraps, drill: rDrill, parse: rParse, dictation: rDict, walk: rWalk }[b.t];
    return `<section class="lx lx-${b.t}" data-bi="${bi}" aria-label="${FORMATS[b.t]}${b.title ? " · " + esc(b.title) : ""}">${R(b, bi)}</section>`;
  }
  function rerender(bi) {
    const el = app.querySelector(`.lx[data-bi="${bi}"]`);
    if (!el || !CUR) return;
    const b = CUR.body[bi];
    el.innerHTML = { problem: rProblem, cards: rCards, hints: rHints, traps: rTraps, drill: rDrill, parse: rParse, dictation: rDict, walk: rWalk }[b.t](b, bi);
  }
  function optsHTML(b, cls, state) {   // state(oi) → "" | " is-ans" | " is-wrong" | " is-off"
    return `<ol class="ls-q-opts lx-opts">${b.opts.map((o, oi) => {
      const s = state(oi);
      return `<li><button type="button" class="ls-opt lx-opt${s}" data-x="${cls}" data-oi="${oi}"${s ? ' aria-disabled="true"' : ""}><span class="let">${LET[oi]}</span><span${langA({ lang: b.optsLang || b.lang })}>${fmt(o)}</span></button></li>`;
    }).join("")}</ol>`;
  }

  /* --- 문제 먼저: 풀어 보고 → 전략을 한 단계씩 --- */
  function rProblem(b, bi) {
    const S = FS[bi] || (FS[bi] = { pick: null, step: 0 });
    let h = head(b, bi);
    if (b.lead) h += `<p class="lx-lead">${fmt(b.lead)}</p>`;
    h += linesHTML(b) + qHTML(b);
    const answered = S.pick !== null;
    h += optsHTML(b, "pick", (oi) => (!answered ? "" : oi === b.a ? " is-ans" : oi === S.pick ? " is-wrong" : " is-off"));
    if (!answered) {
      h += `<div class="lx-row"><span class="lx-hint-t">설명보다 문제가 먼저예요. 감으로라도 골라 보세요.</span>${btn("skip", "모르겠어요, 풀이 보기", "ghost")}</div>`;
      return h;
    }
    h += `<p class="lx-fb" role="status">${S.pick === b.a ? '<span class="ok">정답</span>어떻게 고를 수 있었는지 단계별로 확인해 봐요.' : S.pick < 0 ? `<span class="bad">풀이</span>정답은 (${LET[b.a]})예요. 단계별로 따라가 봐요.` : `<span class="bad">오답</span>정답은 (${LET[b.a]})예요. 어디서 갈렸는지 단계별로 짚어 봐요.`}</p>`;
    const steps = b.steps || [];
    h += `<ol class="lx-steps">`;
    steps.slice(0, S.step).forEach((s, i) => {
      h += `<li class="lx-step"><span class="lx-step-n">${i + 1}</span><div>${s.h ? `<b>${fmt(s.h)}</b>` : ""}<p>${fmt(s.x)}</p></div></li>`;
    });
    h += `</ol>`;
    if (S.step < steps.length) h += `<div class="lx-row">${btn("next", `다음 단계 <small>${S.step + 1}/${steps.length}</small>${IC.right}`, "primary")}</div>`;
    else if (b.e) h += `<div class="lx-sum"><b>정리</b><p>${fmt(b.e)}</p></div>`;
    return h;
  }
  function hProblem(b, bi, x, el) {
    const S = FS[bi];
    if (x === "pick" || x === "skip") {
      if (S.pick !== null) return;
      S.pick = x === "skip" ? -1 : +el.dataset.oi; S.step = 1;
    } else if (x === "next") S.step++;
    rerender(bi);
    if ((b.steps || []).length <= S.step) finishBlk(bi);
    focusIn(bi, x === "next" ? ".lx-step:last-child" : ".lx-fb");
  }

  /* --- 1분 카드: 넘겨 보는 카드 + 끝에 확인 --- */
  function rCards(b, bi) {
    const S = FS[bi] || (FS[bi] = { i: 0, pick: null });
    const cards = b.cards || [], n = cards.length + (b.check ? 1 : 0);
    let h = head(b, bi, `<span class="lx-count" data-cnt>${S.i + 1} / ${n}</span>`);
    h += `<div class="lx-deck" tabindex="0" aria-roledescription="카드 묶음" aria-label="${n}장 · 옆으로 넘기세요">`;
    cards.forEach((c, i) => {
      h += `<article class="lx-card" aria-label="${i + 1}번째 카드 / ${n}"><span class="lx-card-n">${i + 1}</span>`;
      if (c.h) h += `<h3>${fmt(c.h)}</h3>`;
      if (c.x) h += `<p>${fmt(c.x)}</p>`;
      if (c.ex) h += `<p class="lx-card-ex"${langA(b)}>${fmt(c.ex)}</p>`;
      if (c.ko) h += `<p class="lx-card-ko">${fmt(c.ko)}</p>`;
      if (c.tip) h += `<p class="lx-card-tip">${IC.bulb}<span>${fmt(c.tip)}</span></p>`;
      h += `</article>`;
    });
    if (b.check) h += `<article class="lx-card lx-card-q" aria-label="확인 문제"><span class="lx-card-n">확인</span><div data-cq>${rCardQ(b, S)}</div></article>`;
    h += `</div>`;
    h += `<div class="lx-deck-nav">${btn("prev", IC.left + '<span class="lab-sr">이전 카드</span>', "icon", S.i === 0 ? " disabled" : "")}<span class="lx-dots" aria-hidden="true">${Array.from({ length: n }, (_, i) => `<i class="${i === S.i ? "on" : ""}"></i>`).join("")}</span>${btn("next", IC.right + '<span class="lab-sr">다음 카드</span>', "icon", S.i >= n - 1 ? " disabled" : "")}</div>`;
    return h;
  }
  function rCardQ(b, S) {
    const q = b.check;
    let h = `<p class="lx-q">${fmtNL(q.q)}</p>`;
    h += optsHTML(q, "cq", (oi) => (S.pick === null ? "" : oi === q.a ? " is-ans" : oi === S.pick ? " is-wrong" : " is-off"));
    if (S.pick !== null) h += `<p class="lx-fb" role="status">${S.pick === q.a ? '<span class="ok">정답</span>' : `<span class="bad">오답</span><b>정답 (${LET[q.a]})</b> `}${fmt(q.e || "")}</p>`;
    return h;
  }
  function deckGo(bi, i) {
    const el = app.querySelector(`.lx[data-bi="${bi}"] .lx-deck`);
    if (!el) return;
    const cs = el.querySelectorAll(".lx-card");
    i = Math.max(0, Math.min(cs.length - 1, i));
    const reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ left: cs[i].offsetLeft - el.offsetLeft - el.clientLeft, behavior: reduce ? "auto" : "smooth" });
    setDeck(bi, i);
  }
  function setDeck(bi, i) {
    const S = FS[bi], root = app.querySelector(`.lx-cards[data-bi="${bi}"]`);
    if (!S || !root || !root.querySelector("[data-cnt]")) return;
    S.i = i;
    const n = root.querySelectorAll(".lx-card").length;
    root.querySelector("[data-cnt]").textContent = `${i + 1} / ${n}`;
    root.querySelectorAll(".lx-dots i").forEach((d, k) => d.classList.toggle("on", k === i));
    root.querySelector('[data-x="prev"]').disabled = i === 0;
    root.querySelector('[data-x="next"]').disabled = i >= n - 1;
    const b = CUR.body[bi];
    if (!b.check && i >= n - 1) finishBlk(bi);
  }
  function hCards(b, bi, x, el) {
    const S = FS[bi];
    if (x === "prev") deckGo(bi, S.i - 1);
    else if (x === "next") deckGo(bi, S.i + 1);
    else if (x === "cq" && S.pick === null) {
      S.pick = +el.dataset.oi;
      const box = app.querySelector(`.lx[data-bi="${bi}"] [data-cq]`);
      if (box) box.innerHTML = rCardQ(b, S);
      finishBlk(bi);
    }
  }
  // 손가락으로 넘긴 경우: 스크롤 위치로 현재 카드 계산
  let deckT = 0;
  function onDeckScroll(ev) {
    const d = ev.target;
    if (!d.classList || !d.classList.contains("lx-deck")) return;
    clearTimeout(deckT);
    deckT = setTimeout(() => {
      if (!d.isConnected) return;
      const bi = +d.closest(".lx").dataset.bi;
      const i = Math.round(d.scrollLeft / Math.max(1, d.clientWidth));
      if (FS[bi] && FS[bi].i !== i) setDeck(bi, i);
    }, 90);
  }

  /* --- 단계별 힌트: 힌트를 하나씩 → 그래도 막히면 풀이 --- */
  function rHints(b, bi) {
    const S = FS[bi] || (FS[bi] = { used: 0, wrong: [], solved: false, shown: false });
    const hs = b.hints || [];
    let h = head(b, bi);
    if (b.lead) h += `<p class="lx-lead">${fmt(b.lead)}</p>`;
    h += linesHTML(b) + qHTML(b);
    const end = S.solved || S.shown;
    if (b.opts) h += optsHTML(b, "pick", (oi) => (end && oi === b.a ? " is-ans" : S.wrong.includes(oi) ? " is-wrong" : end ? " is-off" : ""));
    if (S.wrong.length && !end) h += `<p class="lx-fb" role="status"><span class="bad">아니에요</span>다시 골라 보거나 힌트를 열어 보세요.</p>`;
    if (S.used) {
      h += `<ol class="lx-hints">`;
      hs.slice(0, S.used).forEach((x, i) => { h += `<li><span class="lx-hint-n">힌트 ${i + 1}</span><p>${fmt(x)}</p></li>`; });
      h += `</ol>`;
    }
    if (!end) {
      h += `<div class="lx-row">`;
      if (S.used < hs.length) h += btn("hint", `${IC.bulb}힌트 ${S.used + 1} 보기 <small>${S.used + 1}/${hs.length}</small>`, "");
      h += btn("show", "풀이 바로 보기", "ghost");
      h += `</div>`;
    } else {
      h += `<div class="lx-sum" role="status"><b>${S.solved ? `맞혔어요 · 힌트 ${S.used}개 사용` : `풀이 · 정답${b.a != null ? ` (${LET[b.a]})` : ""}`}</b><p>${fmt(b.solution || "")}</p></div>`;
    }
    return h;
  }
  function hHints(b, bi, x, el) {
    const S = FS[bi];
    if (S.solved || S.shown) return;
    if (x === "hint") S.used = Math.min((b.hints || []).length, S.used + 1);
    else if (x === "show") S.shown = true;
    else if (x === "pick") {
      const oi = +el.dataset.oi;
      if (oi === b.a) S.solved = true; else if (!S.wrong.includes(oi)) S.wrong.push(oi);
    }
    rerender(bi);
    if (S.solved || S.shown) { finishBlk(bi); focusIn(bi, ".lx-sum"); }
    else if (x === "hint") focusIn(bi, ".lx-hints li:last-child");
  }

  /* --- 함정 해부: 선택지를 하나씩 눌러 왜 틀렸는지 --- */
  function rTraps(b, bi) {
    const S = FS[bi] || (FS[bi] = { open: [] });
    const n = b.opts.length;
    let h = head(b, bi, `<span class="lx-count">${S.open.length}/${n} 해부</span>`);
    if (b.lead) h += `<p class="lx-lead">${fmt(b.lead)}</p>`;
    h += linesHTML(b) + qHTML(b);
    h += `<p class="lx-hint-t">선택지를 하나씩 눌러 보세요. 정답만이 아니라 오답이 왜 오답인지까지 확인해요.</p>`;
    h += `<ol class="lx-trap-list">`;
    b.opts.forEach((o, oi) => {
      const op = S.open.includes(oi), w = (b.why || [])[oi] || "";
      const k = typeof w === "object" ? w.k : oi === b.a ? "정답" : "";
      const xx = typeof w === "object" ? w.x : w;
      h += `<li class="${op ? "open" : ""}${op && oi === b.a ? " ans" : op ? " trap" : ""}">`;
      h += `<button type="button" class="lx-trap-o" data-x="open" data-oi="${oi}" aria-expanded="${op}"><span class="let">${LET[oi]}</span><span class="lx-trap-t"${langA(b)}>${fmt(o)}</span>${op ? `<span class="lx-trap-k">${esc(oi === b.a ? "정답" : k || "오답")}</span>` : `<span class="lx-trap-more" aria-hidden="true">+</span>`}</button>`;
      if (op) h += `<div class="lx-why">${fmt(xx)}</div>`;
      h += `</li>`;
    });
    h += `</ol>`;
    if (S.open.length === n && b.e) h += `<div class="lx-sum"><b>정리</b><p>${fmt(b.e)}</p></div>`;
    return h;
  }
  function hTraps(b, bi, x, el) {
    const S = FS[bi], oi = +el.dataset.oi;
    if (x !== "open") return;
    if (S.open.includes(oi)) S.open = S.open.filter((k) => k !== oi); else S.open.push(oi);
    const all = new Set(S.open).size === b.opts.length;
    rerender(bi);
    const f = app.querySelector(`.lx[data-bi="${bi}"] [data-oi="${oi}"]`);
    if (f) f.focus({ preventScroll: true });
    if (all) finishBlk(bi);
  }

  /* --- 실전 풀이: 모의고사 문항 하나를 처음부터 끝까지 (먼저 볼 것 → 시간 재며 풀기 → 단계별 풀이 → 선택지 하나씩 지우기 → 비슷한 문제) --- */
  const SECN = { L: "청해", V: "어휘", G: "문법", R: "독해", A: "言語知識·読解" }; // [jlpt-walk] A: JLPT 언어지식·독해 섹션(聴解는 L)
  const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  /* [jlpt-walk] src.e(시험 id)가 있으면 범용 실행기: ../exam/run.html?e=jlptn1&t=r1&mode=practice&q=7 (q로 그 문항까지 스크롤). 없으면 TEPS test.html */
  const walkHref = (r) => (r && r.e && r.t ? `../exam/run.html?e=${encodeURIComponent(r.e)}&t=${encodeURIComponent(r.t)}&mode=practice&q=${encodeURIComponent(r.n)}`
    : r && r.t ? `test.html?t=${encodeURIComponent(r.t)}&mode=practice&sec=${encodeURIComponent(r.sec)}&q=${encodeURIComponent(r.n)}` : "");
  let wkTimer = 0;
  function wkTick() {
    const els = app.querySelectorAll("[data-wk-clock]");
    if (!els.length) { clearInterval(wkTimer); wkTimer = 0; return; }
    els.forEach((el) => {
      const S = FS[+el.closest(".lx").dataset.bi];
      if (!S || !S.t0) return;
      const s = Math.round((Date.now() - S.t0) / 1000), tg = +el.dataset.target || 0;
      el.textContent = mmss(s);
      el.classList.toggle("over", !!tg && s > tg);
    });
  }
  function rWalk(b, bi) {
    const S = FS[bi] || (FS[bi] = { ph: 0, t0: 0, sec: 0, pick: null, step: 0, open: [], all: false, script: false, sp: null });
    const href = walkHref(b.src);
    let extra = "";
    if (b.target) extra += `<span class="lx-count">목표 ${b.target}초</span>`;
    let h = head(b, bi, extra);
    if (b.lead) h += `<p class="lx-lead">${fmt(b.lead)}</p>`;
    const audioBtn = b.audio ? btn("play", `${IC.play}문항 듣기`, "lx-play", "") : "";
    // 0) 먼저 볼 것
    if (S.ph === 0) {
      if (b.first && b.first.length) h += `<div class="lx-wk-first"><b>${b.audio ? "듣기 전에" : "읽기 전에"}</b><ol>${b.first.map((x) => `<li>${fmt(x)}</li>`).join("")}</ol></div>`;
      h += `<div class="lx-row">${btn("start", b.target ? `${IC.go}시간 재며 풀기` : `${IC.go}문항 풀기`, "primary")}<span class="lx-hint-t">${b.audio ? "실제 시험처럼 소리만 듣고 골라 보세요. 선택지도 소리로 나와요." : "실전처럼 한 번 읽고 바로 골라 보세요."}</span></div>`;
      return h;
    }
    // 1) 풀기
    const answered = S.ph >= 2;
    if (!answered && b.target) h += `<p class="lx-wk-clock-row">${IC.clock}<span>걸린 시간</span><b data-wk-clock data-target="${b.target}">${mmss(S.t0 ? Math.round((Date.now() - S.t0) / 1000) : 0)}</b></p>`;
    if (b.audio) h += `<div class="lx-row lx-wk-au">${audioBtn}${!answered && !S.script ? `${btn("script", "스크립트 보며 풀기", "ghost")}<span class="lx-hint-t">질문과 선택지도 소리로 나와요. 들을 수 없는 곳이면 스크립트로 풀어 보세요.</span>` : ""}</div>`;
    const showLines = !b.audio || S.script || answered;
    if (b.lines && b.lines.length) {
      if (showLines && b.fold && answered) h += `<details class="lx-wk-fold"><summary>지문 다시 보기</summary>${linesHTML(b)}</details>`;
      else if (showLines) h += linesHTML(b);
    }
    const blind = b.audio && !S.script && !answered;   // 청해: 실제 시험처럼 질문·선택지도 소리로만
    if (!blind) h += qHTML(b);
    if (!answered) {
      h += blind ? optsHTML({ opts: b.opts.map((_, i) => `선택지 (${LET[i]})`), optsLang: "ko" }, "pick", () => "") : optsHTML(b, "pick", () => "");
      h += `<div class="lx-row">${btn("skip", "모르겠어요, 풀이 보기", "ghost")}</div>`;
      return h;
    }
    // 2) 풀이: 결과 + 시간
    const ok = S.pick === b.a;
    h += optsHTML(b, "pick", (oi) => (oi === b.a ? " is-ans" : oi === S.pick ? " is-wrong" : " is-off"));
    let tm = "";
    if (b.target && S.pick >= 0) tm = ` · 걸린 시간 <b>${mmss(S.sec)}</b>${S.sec > b.target ? ` <span class="bad">목표 ${b.target}초 넘음</span>` : ` <span class="ok">목표 안</span>`}`;
    h += `<p class="lx-fb" role="status">${ok ? '<span class="ok">정답</span>' : S.pick < 0 ? '<span class="bad">풀이</span>' : '<span class="bad">오답</span>'}정답은 (${LET[b.a]})${tm}</p>`;
    const steps = b.steps || [];
    h += `<h3 class="lx-wk-h">풀이 순서</h3><ol class="lx-steps">`;
    steps.slice(0, S.step).forEach((s, i) => { h += `<li class="lx-step"><span class="lx-step-n">${i + 1}</span><div>${s.h ? `<b>${fmt(s.h)}</b>` : ""}<p>${fmt(s.x)}</p></div></li>`; });
    h += `</ol>`;
    if (S.step < steps.length) { h += `<div class="lx-row">${btn("next", `다음 단계 <small>${S.step + 1}/${steps.length}</small>${IC.right}`, "primary")}</div>`; return h; }
    // 3) 선택지 하나씩 지우기
    const n = b.opts.length;
    h += `<h3 class="lx-wk-h">선택지 하나씩 지우기 <small>${S.open.length}/${n}</small></h3><p class="lx-hint-t">오답마다 왜 지울 수 있는지, 어떤 함정인지 눌러서 확인해요.</p><ol class="lx-trap-list">`;
    b.opts.forEach((o, oi) => {
      const op = S.open.includes(oi), w = (b.why || [])[oi] || "";
      const k = typeof w === "object" ? w.k : "";
      const xx = typeof w === "object" ? w.x : w;
      const fine = typeof w === "object" && w.fine;   // 문법 Part 3·독해 Part 2: 오류가 없는 문장
      h += `<li class="${op ? "open" : ""}${op && oi === b.a ? " ans" : op && fine ? " fine" : op ? " trap" : ""}">`;
      h += `<button type="button" class="lx-trap-o" data-x="open" data-oi="${oi}" aria-expanded="${op}"><span class="let">${LET[oi]}</span><span class="lx-trap-t"${langA({ lang: b.optsLang || b.lang })}>${fmt(o)}</span>${op ? `<span class="lx-trap-k">${esc(oi === b.a ? "정답" : k || "오답")}</span>` : `<span class="lx-trap-more" aria-hidden="true">+</span>`}</button>`;
      if (op) h += `<div class="lx-why">${fmt(xx)}</div>`;
      h += `</li>`;
    });
    h += `</ol>`;
    if (!S.all) return h;
    // 4) 정리: 함정·시간·표현 + 문항 링크
    h += `<div class="lx-sum lx-wk-sum"><b>정리</b><dl>`;
    if (b.trap) h += `<dt>함정</dt><dd>${fmt(b.trap)}</dd>`;
    if (b.time) h += `<dt>시간</dt><dd>${fmt(b.time)}</dd>`;
    if (b.words && b.words.length) h += `<dt>표현</dt><dd><ul>${b.words.map((x) => `<li>${fmt(x)}</li>`).join("")}</ul></dd>`;
    h += `</dl>`;
    if (href) h += `<p class="lx-wk-go"><a href="${esc(href)}">${IC.go}<span>${esc(b.srcLabel || "모의고사에서 이 문항 다시 풀기")}</span></a></p>`;
    h += `</div>`;
    // 5) 비슷한 문제
    const q = b.similar;
    if (q) {
      h += `<div class="lx-wk-sim"><h3 class="lx-wk-h">비슷한 문제 <small>새로 만든 문항</small></h3>${q.lines && q.lines.length ? `<div class="ls-ex-lines lx-lines"${langA(b)}>${q.lines.map((x) => `<p>${fmt(x)}</p>`).join("")}</div>` : ""}${qHTML(q)}`;
      h += optsHTML(Object.assign({ lang: b.lang, optsLang: b.optsLang }, q), "sp", (oi) => (S.sp === null ? "" : oi === q.a ? " is-ans" : oi === S.sp ? " is-wrong" : " is-off"));
      if (S.sp !== null) h += `<p class="lx-fb" role="status">${S.sp === q.a ? '<span class="ok">정답</span>' : `<span class="bad">오답</span><b>정답 (${LET[q.a]})</b> `}${fmt(q.e || "")}</p>`;
      h += `</div>`;
    }
    return h;
  }
  function hWalk(b, bi, x, el) {
    const S = FS[bi];
    if (x === "play") {
      if (auBtn === el) { stopAudio(); return; }
      const me = el;
      playItem({ src: b.audio, text: (b.lines || []).join(" ") }, 1, b, () => { if (auBtn === me) { me.classList.remove("playing"); me.innerHTML = IC.play + "문항 듣기"; auBtn = null; } });
      auBtn = me; me.classList.add("playing"); me.innerHTML = IC.stop + "멈춤";
      return;
    }
    if (x === "start" && S.ph === 0) {
      S.ph = 1; S.t0 = Date.now();
      rerender(bi);
      if (b.target && !wkTimer) wkTimer = setInterval(wkTick, 1000);
      focusIn(bi, b.audio ? '[data-x="play"]' : ".lx-q, .lx-lines");
      return;
    }
    if (x === "script") { stopAudio(); S.script = true; rerender(bi); return; }
    if ((x === "pick" || x === "skip") && S.ph === 1) {
      stopAudio();
      S.pick = x === "skip" ? -1 : +el.dataset.oi;
      S.sec = Math.round((Date.now() - S.t0) / 1000);
      S.ph = 2; S.step = 1;
      rerender(bi); focusIn(bi, ".lx-fb");
    } else if (x === "next") {
      S.step++; rerender(bi); focusIn(bi, (b.steps || []).length <= S.step ? ".lx-wk-h:last-of-type" : ".lx-step:last-child");
    } else if (x === "open" && S.ph === 2) {
      const oi = +el.dataset.oi;
      if (S.open.includes(oi)) S.open = S.open.filter((k) => k !== oi); else S.open.push(oi);
      if (new Set(S.open).size === b.opts.length) S.all = true;
      rerender(bi);
      const f2 = app.querySelector(`.lx[data-bi="${bi}"] [data-oi="${oi}"][data-x="open"]`);
      if (f2) f2.focus({ preventScroll: true });
      if (S.all && !b.similar) finishBlk(bi);
    } else if (x === "sp" && S.sp === null) {
      S.sp = +el.dataset.oi;
      rerender(bi); finishBlk(bi); focusIn(bi, ".lx-wk-sim .lx-fb");
    }
  }

  /* --- 패턴 드릴: 한 규칙 빠르게 반복, 연속 N개 맞히면 숙달 --- */
  const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const dkey = (bi) => CUR.id + ":" + bi;
  function rDrill(b, bi) {
    const items = b.items || [], goal = Math.min(b.goal || 5, items.length);
    const S = FS[bi] || (FS[bi] = { q: shuffle(items.map((_, i) => i)), cur: null, streak: 0, right: 0, total: 0, pick: null, mastered: false, started: false });
    if (S.cur === null) S.cur = S.q.shift();
    const rec = st.drill[dkey(bi)];
    let h = head(b, bi, rec && rec.m ? `<span class="lx-count">최고 연속 ${rec.best}</span>` : "");
    if (b.rule) h += `<p class="lx-rule">${IC.bulb}<span>${fmt(b.rule)}</span></p>`;
    h += `<div class="lx-streak" role="img" aria-label="연속 정답 ${Math.min(S.streak, goal)} / 목표 ${goal}">${Array.from({ length: goal }, (_, i) => `<i class="${i < S.streak ? "on" : ""}"></i>`).join("")}<span>연속 <b>${Math.min(S.streak, goal)}</b> / ${goal}</span></div>`;
    if (S.mastered) {
      h += `<div class="lx-master" role="status"><b>${IC.check}숙달했어요</b><p>${S.total}문항 중 ${S.right}개 맞혔고, 연속 ${goal}개를 채웠어요. 내일 한 번 더 하면 오래 남아요.</p>${btn("again", IC.redo + "처음부터 다시", "")}</div>`;
      return h;
    }
    if (!S.started) {
      h += `<div class="lx-drill-start"><p>${items.length}문항 중에서 섞어서 나와요. 틀린 문항은 조금 뒤에 다시 나와요.</p>${btn("start", `드릴 시작 ${IC.go}`, "primary")}</div>`;
      return h;
    }
    const it = items[S.cur];
    h += `<div class="lx-drill-card" data-ii="${S.cur}">`;
    h += `<p class="lx-dq"${langA(b)}>${fmtNL(it.q)}</p>`;
    /* [kh-img] 사진 드릴: it.img = {f(사이트 맨 위 기준), w, h, ab(이름 없는 대체 글), alt, cr, u, name} — 답하기 전에는 이름·링크를 숨김 */
    if (it.img) {
      const R = (window.MocklabApp && window.MocklabApp.root) || "../", done = S.pick !== null;
      h += `<figure class="lx-ph"><img src="${esc(R + it.img.f)}" alt="${esc(done ? it.img.alt || it.img.ab : it.img.ab || "문화유산 사진")}"${it.img.w ? ` width="${+it.img.w}" height="${+it.img.h}"` : ""} decoding="async" data-zoom tabindex="0" title="눌러서 크게 보기" data-credit="${esc(it.img.cr || "")}"${done && it.img.u ? ` data-href="${esc(it.img.u)}"` : ""}>`
        + `<figcaption>${esc(it.img.cr || "")}${done && it.img.u ? ` · <a href="${esc(it.img.u)}" target="_blank" rel="noopener">원 출처</a>` : ""}</figcaption></figure>`;
    }
    /* [/kh-img] */
    h += `<div class="lx-dopts${(it.opts || []).length <= 2 ? " two" : ""}">${(it.opts || []).map((o, oi) => {
      const s = S.pick === null ? "" : oi === it.a ? " is-ans" : oi === S.pick ? " is-wrong" : " is-off";
      return `<button type="button" class="lx-dopt${s}" data-x="dpick" data-oi="${oi}"${S.pick !== null ? ' aria-disabled="true"' : ""}${langA({ lang: b.optsLang || b.lang })}>${fmt(o)}</button>`;
    }).join("")}</div>`;
    if (S.pick !== null) {
      h += `<p class="lx-fb" role="status">${S.pick === it.a ? '<span class="ok">정답</span>' : `<span class="bad">오답</span>`}${fmt(it.e || "")}</p>`;
      h += `<div class="lx-row">${btn("dnext", `다음 ${IC.right}`, "primary")}</div>`;
    }
    return h + `</div>`;
  }
  function hDrill(b, bi, x, el) {
    const S = FS[bi], items = b.items || [], goal = Math.min(b.goal || 5, items.length);
    if (x === "start") { S.started = true; rerender(bi); focusIn(bi, ".lx-dopt"); return; }
    if (x === "again") { delete FS[bi]; FS[bi] = null; rDrill(b, bi); FS[bi].started = true; rerender(bi); focusIn(bi, ".lx-dopt"); return; }
    if (x === "dpick" && S.pick === null) {
      S.pick = +el.dataset.oi; S.total++;
      const ok = S.pick === items[S.cur].a;
      if (ok) { S.streak++; S.right++; } else { S.streak = 0; S.q.splice(Math.min(2, S.q.length), 0, S.cur); }
      const rec = st.drill[dkey(bi)] || { best: 0 };
      rec.best = Math.max(rec.best || 0, Math.min(S.streak, goal));
      st.drill[dkey(bi)] = rec; save();
      rerender(bi); focusIn(bi, '[data-x="dnext"]');
      return;
    }
    if (x === "dnext") {
      if (S.streak >= goal) {
        S.mastered = true;
        const rec = st.drill[dkey(bi)] || { best: goal };
        rec.m = Date.now(); st.drill[dkey(bi)] = rec; save();
        rerender(bi); finishBlk(bi); focusIn(bi, ".lx-master");
        return;
      }
      if (!S.q.length) S.q = shuffle(items.map((_, i) => i).filter((i) => i !== S.cur));
      S.cur = S.q.shift(); S.pick = null;
      rerender(bi); focusIn(bi, ".lx-dopt");
    }
  }

  /* --- 문장 분석: 덩어리를 눌러 역할(주어·동사·수식어…) 보기 --- */
  const ROLES = { S: "주어", V: "동사", O: "목적어", C: "보어", M: "수식어", J: "연결어", X: "기타" };
  const roleName = (b, r) => (b.roles && b.roles[r]) || ROLES[r] || r;
  function rParse(b, bi) {
    const ck = b.chunks || [];
    const tap = ck.map((c, i) => (c[1] ? i : -1)).filter((i) => i >= 0);
    const S = FS[bi] || (FS[bi] = { open: [], found: !b.ask, msg: "" });
    const all = tap.every((i) => S.open.includes(i));
    let h = head(b, bi);
    if (b.lead) h += `<p class="lx-lead">${fmt(b.lead)}</p>`;
    if (!S.found) h += `<p class="lx-ask">${IC.traps}<span>먼저 이 문장의 <b>${esc(b.askLabel || "진짜 " + roleName(b, b.ask))}</b>를 눌러 찾아보세요.</span></p>`;
    h += `<p class="lx-sent"${langA(b)}>`;
    ck.forEach((c, i) => {
      if (!c[1]) { if (/^[.,;:!?]/.test(c[0])) h = h.replace(/ $/, ""); h += `<span class="lx-ck-plain">${fmt(c[0])}</span> `; return; }
      const op = S.open.includes(i);
      h += `<span class="lx-ck r-${esc(c[1])}${op ? " on" : ""}${c[0].length <= 5 ? " short" : ""}" role="button" tabindex="0" data-x="ck" data-ci="${i}" aria-pressed="${op}">${fmt(c[0])}<small class="lx-role" lang="ko">${op ? esc(roleName(b, c[1])) + (c[2] ? " · " + esc(c[2]) : "") : ""}</small></span> `;
    });
    h += `</p>`;
    if (S.msg) h += `<p class="lx-fb" role="status">${S.msg}</p>`;
    const used = [...new Set(ck.map((c) => c[1]).filter(Boolean))];
    h += `<div class="lx-legend" aria-label="역할 색">${used.map((r) => `<span class="r-${esc(r)}"><i></i>${esc(roleName(b, r))}</span>`).join("")}</div>`;
    h += `<div class="lx-row">${all ? btn("hide", "다시 가리기", "ghost") : btn("all", "구조 모두 보기", "")}</div>`;
    if (all) {
      if (b.ko) h += `<p class="lx-ko">${fmt(b.ko)}</p>`;
      if (b.x) h += `<div class="lx-sum"><b>핵심</b><p>${fmt(b.x)}</p></div>`;
    }
    return h;
  }
  function hParse(b, bi, x, el) {
    const S = FS[bi], ck = b.chunks || [];
    const tap = ck.map((c, i) => (c[1] ? i : -1)).filter((i) => i >= 0);
    if (x === "ck") {
      const ci = +el.dataset.ci, r = ck[ci][1];
      if (!S.found) {
        if (r === b.ask) { S.found = true; S.msg = `<span class="ok">찾았어요</span>${esc(ck[ci][0])} — 이 문장의 ${esc(roleName(b, r))}예요. 나머지도 눌러 보세요.`; }
        else S.msg = `<span class="bad">아니에요</span>이 덩어리는 <b>${esc(roleName(b, r))}</b>예요. 다시 찾아보세요.`;
        if (!S.open.includes(ci)) S.open.push(ci);
      } else {
        S.msg = "";
        if (S.open.includes(ci)) S.open = S.open.filter((k) => k !== ci); else S.open.push(ci);
      }
    } else if (x === "all") { S.open = tap.slice(); S.found = true; S.msg = ""; }
    else if (x === "hide") { S.open = []; S.msg = ""; }
    rerender(bi);
    if (x === "ck") { const f = app.querySelector(`.lx[data-bi="${bi}"] [data-ci="${el.dataset.ci}"]`); if (f) f.focus({ preventScroll: true }); }
    if (tap.every((i) => S.open.includes(i))) finishBlk(bi);
  }

  /* --- 받아쓰기·섀도잉: 실제 청해 음성 구간(또는 브라우저 TTS) --- */
  let AU = null, auStop = 0, auBtn = null, auTurn = 0;
  const BLOBS = {};
  function stopAudio() {
    auTurn++;
    if (AU) { AU.pause(); }
    cancelAnimationFrame(auStop);
    try { if (window.speechSynthesis) speechSynthesis.cancel(); } catch (e) {}
    if (auBtn) { auBtn.classList.remove("playing"); auBtn.innerHTML = IC.play + "듣기"; auBtn = null; }
  }
  function speak(text, rate, done) {
    if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") return false;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "en-US"; u.rate = rate < 1 ? 0.75 : 0.95;
    const v = speechSynthesis.getVoices().find((x) => /^en(-|_)US/i.test(x.lang)) || speechSynthesis.getVoices().find((x) => /^en/i.test(x.lang));
    if (v) u.voice = v;
    u.onend = u.onerror = done;
    speechSynthesis.speak(u);
    return true;
  }
  function playItem(it, rate, b, onEnd) {
    stopAudio();
    const fallback = () => { if (!speak(it.text, rate, onEnd)) { onEnd(); note(b, "이 브라우저에서는 소리를 낼 수 없어요. '문장 보기'로 확인해 주세요."); } };
    if (!it.src) return fallback();
    AU = AU || new Audio();
    AU.preload = "auto";
    const start = +it.start || 0, end = it.end ? +it.end : Infinity;
    const abs = new URL(it.src, location.href).href;
    const myTurn = ++auTurn;
    if (AU.dataset.src !== abs) { AU.dataset.src = abs; AU.src = BLOBS[abs] || abs; }
    AU.onerror = () => { AU.onerror = null; delete AU.dataset.src; if (myTurn === auTurn) { onEnd(); fallback(); } };
    AU.defaultPlaybackRate = rate; AU.playbackRate = rate;
    AU.muted = true;                                   // 구간 시작으로 옮겨질 때까지 앞부분("Number …")은 소리 없이
    let seekAt = 0;
    const seek = () => { try { AU.currentTime = start; } catch (e) {} seekAt = performance.now(); };
    if (AU.readyState >= 1) seek(); else AU.addEventListener("loadedmetadata", seek, { once: true });
    // play()는 누른 그 순간에 불러야 iOS Safari가 막지 않는다
    const p = AU.play();
    if (p && p.catch) p.catch(() => { if (myTurn === auTurn) { onEnd(); fallback(); } });
    const tick = () => {
      if (myTurn !== auTurn) return;
      const t = AU.currentTime;
      if (seekAt && t < start - 0.25 && performance.now() - seekAt > 450 && !BLOBS[abs]) {
        // 구간 이동이 안 됨(Range를 못 받는 서버): 파일을 통째로 받아 blob으로 다시 재생
        AU.pause();
        fetch(abs).then((r) => { if (!r.ok) throw new Error(r.status); return r.blob(); })
          .then((bl) => {
            BLOBS[abs] = URL.createObjectURL(bl);
            if (myTurn !== auTurn) { delete AU.dataset.src; return; }
            seekAt = 0; AU.src = BLOBS[abs]; AU.dataset.src = abs;
            AU.defaultPlaybackRate = rate; AU.playbackRate = rate;
            AU.addEventListener("loadedmetadata", seek, { once: true });
            const q = AU.play();
            if (q && q.catch) q.catch(() => { if (myTurn === auTurn) { onEnd(); fallback(); } });
            auStop = requestAnimationFrame(tick);
          })
          .catch(() => { if (myTurn === auTurn) { onEnd(); fallback(); } });
        return;
      }
      if (seekAt && t >= start - 0.05) AU.muted = false;
      if (seekAt && (AU.ended || t >= end || (AU.paused && t > start))) { AU.pause(); AU.muted = false; onEnd(); return; }
      auStop = requestAnimationFrame(tick);
    };
    auStop = requestAnimationFrame(tick);
  }
  function note(b, msg) { const el = app.querySelector(".lx-dictation .lx-note"); if (el) { el.textContent = msg; el.hidden = false; } }
  const norm = (s) => String(s).replace(/[’‘]/g, "'").toLowerCase().replace(/[^a-z0-9'\s-]/g, " ").replace(/-/g, " ").split(/\s+/).map((w) => w.replace(/^'+|'+$/g, "")).filter(Boolean);
  function diff(target, typed) {
    // LCS로 맞춘 단어 표시
    const T = norm(target), U = norm(typed);
    const m = T.length, n = U.length, D = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
    for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--) D[i][j] = T[i] === U[j] ? D[i + 1][j + 1] + 1 : Math.max(D[i + 1][j], D[i][j + 1]);
    const hit = new Array(m).fill(false), extra = [];
    let i = 0, j = 0;
    while (i < m && j < n) { if (T[i] === U[j]) { hit[i] = true; i++; j++; } else if (D[i + 1][j] >= D[i][j + 1]) i++; else { extra.push(U[j]); j++; } }
    while (j < n) extra.push(U[j++]);
    return { T, hit, extra, score: m ? hit.filter(Boolean).length / m : 0 };
  }
  function rDict(b, bi) {
    const items = b.items || [], shadow = b.mode === "shadow";
    const S = FS[bi] || (FS[bi] = { slow: false, res: {}, reps: {} });
    let h = head(b, bi, `<span class="lx-count">${Object.keys(S.res).length}/${items.length}</span>`);
    if (b.lead) h += `<p class="lx-lead">${fmt(b.lead)}</p>`;
    h += `<div class="lx-row lx-dict-opt"><button type="button" class="lx-btn${S.slow ? " on" : ""}" data-x="slow" aria-pressed="${S.slow}">느리게 0.75×</button><span class="lx-hint-t">${shadow ? "들은 뒤 문장을 보며 같은 박자로 따라 말해 보세요." : "한 번에 다 못 적어도 괜찮아요. 몇 번이든 다시 들으세요."}</span></div>`;
    h += `<p class="lx-note" hidden></p><ol class="lx-dict-list">`;
    items.forEach((it, ii) => {
      const r = S.res[ii];
      h += `<li class="lx-dict-i" data-ii="${ii}"><div class="lx-dict-ctl"><span class="lx-dict-no">${ii + 1}</span><button type="button" class="lx-btn lx-play" data-x="play" data-ii="${ii}">${IC.play}듣기</button>`;
      if (it.from) h += `<span class="lx-dict-src">${esc(it.from)}</span>`;
      h += `</div>`;
      if (!shadow) {
        h += `<label class="lab-sr" for="lx-in-${bi}-${ii}">${ii + 1}번 받아쓰기</label><textarea class="lx-in" id="lx-in-${bi}-${ii}" rows="2"${langA(b)} placeholder="들리는 대로 적어 보세요" autocapitalize="off" autocomplete="off" autocorrect="off" spellcheck="false">${r && r.typed ? esc(r.typed) : ""}</textarea>`;
        h += `<div class="lx-row">${btn("check", "채점", "primary", ` data-ii="${ii}"`)}${btn("reveal", "문장 보기", "ghost", ` data-ii="${ii}"`)}</div>`;
      } else {
        const reps = S.reps[ii] || 0;
        h += `<div class="lx-row">${btn("reveal", "문장 보기", "", ` data-ii="${ii}"`)}${btn("rep", `따라 말했어요 <small>${reps}/3</small>`, reps >= 3 ? "on" : "", ` data-ii="${ii}"`)}</div>`;
      }
      if (r) {
        h += `<div class="lx-dict-res" role="status">`;
        if (r.d) {
          h += `<p class="lx-dict-score"><b>${Math.round(r.d.score * 100)}%</b> 맞힘${r.d.extra.length ? ` · 더 적은 단어: <s>${esc(r.d.extra.slice(0, 6).join(" "))}</s>` : ""}</p>`;
          h += `<p class="lx-dict-diff"${langA(b)}>${r.d.T.map((w, k) => `<span class="${r.d.hit[k] ? "hit" : "miss"}">${esc(w)}</span>`).join(" ")}</p>`;
        }
        h += `<p class="lx-dict-text"${langA(b)}>${fmt(it.text)}</p>`;
        if (it.ko) h += `<p class="lx-dict-ko">${fmt(it.ko)}</p>`;
        if (it.tip) h += `<p class="lx-dict-tip">${IC.bulb}<span>${fmt(it.tip)}</span></p>`;
        h += `</div>`;
      }
      h += `</li>`;
    });
    h += `</ol>`;
    return h;
  }
  function hDict(b, bi, x, el) {
    const S = FS[bi], ii = +el.dataset.ii, it = (b.items || [])[ii], shadow = b.mode === "shadow";
    if (x === "slow") { S.slow = !S.slow; el.classList.toggle("on", S.slow); el.setAttribute("aria-pressed", S.slow); return; }
    if (x === "play") {
      if (auBtn === el) { stopAudio(); return; }
      const me = el;
      playItem(it, S.slow ? 0.75 : 1, b, () => { if (auBtn === me) { me.classList.remove("playing"); me.innerHTML = IC.play + "듣기"; auBtn = null; } });
      auBtn = me; me.classList.add("playing"); me.innerHTML = IC.stop + "멈춤";
      return;
    }
    const ta = app.querySelector(`#lx-in-${bi}-${ii}`);
    const typed = ta ? ta.value : "";
    if (x === "check") {
      if (!typed.trim()) { if (ta) ta.focus(); return; }
      S.res[ii] = { typed, d: diff(it.text, typed) };
    } else if (x === "reveal") S.res[ii] = Object.assign({ typed }, S.res[ii] || {});
    else if (x === "rep") { S.reps[ii] = Math.min(3, (S.reps[ii] || 0) + 1); S.res[ii] = S.res[ii] || { typed: "" }; }
    else return;
    stopAudio();
    rerender(bi);
    const f = app.querySelector(`.lx[data-bi="${bi}"] .lx-dict-i[data-ii="${ii}"] .lx-dict-res`);
    if (f && x !== "rep") f.scrollIntoView({ block: "nearest" });
    const items = b.items || [];
    const done = shadow ? items.every((_, k) => (S.reps[k] || 0) >= 3 || (S.res[k] && (S.reps[k] || 0) >= 1)) : items.every((_, k) => S.res[k]);
    if (done) finishBlk(bi);
  }

  function focusIn(bi, sel) {
    const el = app.querySelector(`.lx[data-bi="${bi}"] ${sel}`);
    if (!el) return;
    if (!el.matches("button,[tabindex],a,textarea,input")) el.setAttribute("tabindex", "-1");
    el.focus({ preventScroll: true });
    const r = el.getBoundingClientRect();
    if (r.bottom > innerHeight - 70 || r.top < 70) el.scrollIntoView({ block: "center", behavior: "smooth" });
  }

  const HANDLERS = { problem: hProblem, cards: hCards, hints: hHints, traps: hTraps, drill: hDrill, parse: hParse, dictation: hDict, walk: hWalk };
  function onBlockAct(ev) {
    const el = ev.target.closest("[data-x]");
    if (!el || !CUR) return;
    const root = el.closest(".lx");
    if (!root || !app.contains(root)) return;
    if (el.getAttribute("aria-disabled") === "true" || el.disabled) return;
    const bi = +root.dataset.bi, b = CUR.body[bi];
    if (!b || !HANDLERS[b.t]) return;
    HANDLERS[b.t](b, bi, el.dataset.x, el);
  }
  app.addEventListener("click", onBlockAct);
  app.addEventListener("keydown", (ev) => {
    if ((ev.key === "Enter" || ev.key === " ") && ev.target.matches && ev.target.matches('[role="button"][data-x]')) { ev.preventDefault(); onBlockAct(ev); }
    if ((ev.key === "ArrowRight" || ev.key === "ArrowLeft") && ev.target.classList && ev.target.classList.contains("lx-deck")) {
      ev.preventDefault();
      const bi = +ev.target.closest(".lx").dataset.bi;
      deckGo(bi, FS[bi].i + (ev.key === "ArrowRight" ? 1 : -1));
    }
  });
  app.addEventListener("scroll", onDeckScroll, true);

  /* ---------- 확인 문제 ---------- */
  function renderQuiz(l) {
    const ans = st.quiz[l.id] || {};
    let h = `<section class="ls-quiz" aria-labelledby="qh"><div class="ls-quiz-h"><h2 id="qh">확인 문제</h2><span>${(l.check || []).length}문항 · 고르면 바로 채점</span></div>`;
    (l.check || []).forEach((q, qi) => {
      const pick = ans[qi];
      const answered = pick != null;
      h += `<div class="ls-q" data-qi="${qi}"><p class="ls-q-stem"><span class="ls-q-no">Q${qi + 1}</span><span>${fmt(q.q)}</span></p><ol class="ls-q-opts">`;
      q.opts.forEach((o, oi) => {
        let cls = "";
        if (answered && oi === q.a) cls = " is-ans";
        else if (answered && oi === pick) cls = " is-wrong";
        h += `<li><button type="button" class="ls-opt${cls}" data-oi="${oi}"${answered ? ' aria-disabled="true"' : ""}><span class="let">${LET[oi]}</span><span>${fmt(o)}</span></button></li>`;
      });
      h += `</ol>`;
      if (answered) h += `<div class="ls-q-exp" role="status">${pick === q.a ? '<span class="ok">정답</span>' : `<span class="bad">오답</span><b>정답 (${LET[q.a]})</b> `}${fmt(q.e)}</div>`;
      h += `</div>`;
    });
    const n = (l.check || []).length, got = Object.keys(ans).length;
    if (n && got === n) {
      const right = (l.check || []).filter((q, i) => ans[i] === q.a).length;
      h += `<div class="ls-q-sum"><span>${right}/${n} 맞힘</span><button type="button" class="tp-btn sm ghost" data-act="retry">다시 풀기</button></div>`;
    }
    return h + `</section>`;
  }

  function bindQuiz(l) {
    const box = app.querySelector(".ls-quiz");
    if (!box) return;
    box.addEventListener("click", (ev) => {
      const r = ev.target.closest("[data-act=retry]");
      if (r) { delete st.quiz[l.id]; save(); box.outerHTML = renderQuiz(l); bindQuiz(l); return; }
      const b = ev.target.closest(".ls-opt");
      if (!b || b.getAttribute("aria-disabled") === "true") return;
      const qi = +b.closest(".ls-q").dataset.qi, oi = +b.dataset.oi;
      st.quiz[l.id] = st.quiz[l.id] || {};
      st.quiz[l.id][qi] = oi;
      if (Object.keys(st.quiz[l.id]).length === (l.check || []).length && !st.done[l.id]) markDone(l, true);
      save();
      const y = window.scrollY;
      box.outerHTML = renderQuiz(l); bindQuiz(l);
      window.scrollTo(0, y);
    });
  }

  function markDone(l, on) {
    if (on) st.done[l.id] = Date.now(); else delete st.done[l.id];
    save();
    const btn = app.querySelector("[data-act=done]");
    if (btn) setDoneBtn(btn, on);
  }
  function setDoneBtn(btn, on) {
    btn.setAttribute("aria-pressed", on ? "true" : "false");
    btn.innerHTML = on ? `${IC.check}완료한 레슨` : `${IC.check}이 레슨 완료로 표시`;
  }

  function renderLesson(id) {
    const i = L.findIndex((l) => l.id === id);
    if (i < 0) { location.hash = "#/"; return; }
    const l = L[i], s = SECS[l.sec];
    stopAudio();
    clearInterval(wkTimer); wkTimer = 0;
    CUR = l; FS = {};
    document.body.dataset.lsView = "lesson";
    hero.forEach((el) => (el.hidden = true));
    st.last = l.id; save();
    const prev = L[i - 1], next = L[i + 1];
    const fm = lessonFormats(l);
    let h = `<article class="ls-read" style="--c:${s.c}">`;
    h += `<nav class="tp-crumb" aria-label="위치"><a href="index.html">${esc(CFG.crumb)}</a><span aria-hidden="true">/</span><a href="#/">레슨</a><span aria-hidden="true">/</span><span>${s.name}</span></nav>`;
    h += `<header class="ls-read-h"><div class="ls-read-tags"><span class="ls-sec">${s.name}<small>${s.en}</small></span><span class="ls-min">${l.minutes}분</span><span class="ls-of">${i + 1} / ${L.length}</span>${fm.length ? `<span class="ls-fmt-prog" data-fmt-prog></span>` : ""}</div>`;
    h += `<h1 class="ls-title">${esc(l.title)}</h1><p class="ls-sum">${esc(l.summary)}</p>`;
    if (fm.length) h += `<p class="ls-fmts ls-read-fmts" aria-label="이 레슨의 연습 형식">${fm.map((k) => `<span class="ls-fmt">${IC[k]}${FORMATS[k]}</span>`).join("")}</p>`;
    const v = VID[l.id];
    if (v) h += `<a class="ls-watch" href="lectures.html#/v/${esc(v.id)}"><i aria-hidden="true"><svg class="tp-ic" viewBox="0 0 16 16" style="width:12px;height:12px"><path d="M5 3v10l8-5z" fill="currentColor"/></svg></i>영상으로 보기<small>${Math.max(1, Math.round(v.duration / 60))}분</small></a>`;
    h += `</header>`;
    if (CL === "en") h += `<p class="tp-hint lk-hint">영어 단어는 <b>우클릭</b>(모바일은 길게 누르기)하면 뜻이 나와요.</p>`; /* [kh-lessons] 영어 레슨만 [/kh-lessons] */
    h += `<div class="ls-body">${(l.body || []).map(block).join("")}</div>`;
    if (l.check && l.check.length) h += renderQuiz(l);
    if (l.practice && l.practice.length) {
      h += `<section class="ls-prac" aria-labelledby="ph"><h2 id="ph">이 레슨과 연결된 연습</h2><ul>`;
      l.practice.forEach((p) => { h += `<li><a href="${esc(p.href)}">${IC.go}<span><b>${esc(p.label)}</b>${p.note ? `<small>${esc(p.note)}</small>` : ""}</span></a></li>`; });
      h += `</ul></section>`;
    }
    h += `<div class="ls-done-row"><button type="button" class="tp-btn" data-act="done"></button></div>`;
    if (l.sources && l.sources.length) {
      h += `<section class="ls-src" aria-labelledby="sh"><h2 id="sh">참고한 강의·자료</h2><p class="tp-hint">${SRCNOTE ? esc(SRCNOTE) : "아래 강의·자료에서 공통으로 강조하는 전략을 모의고사랩이 자기 말로 다시 정리했어요. 예문과 확인 문제는 모두 새로 만든 것입니다. 링크는 새 창에서 열려요."}</p><ul>`;
      l.sources.forEach((x) => { h += `<li><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.title)}${IC.ext}</a><span>${esc(x.site)}</span></li>`; });
      h += `</ul></section>`;
    }
    h += `<nav class="ls-pn" aria-label="이전·다음 레슨">`;
    h += prev ? `<a class="ls-pn-a prev" href="#/l/${prev.id}">${IC.left}<span><small>이전 레슨</small>${esc(prev.title)}</span></a>` : `<span></span>`;
    h += next ? `<a class="ls-pn-a next" href="#/l/${next.id}"><span><small>다음 레슨</small>${esc(next.title)}</span>${IC.right}</a>` : `<a class="ls-pn-a next" href="#/"><span><small>끝</small>레슨 목록으로</span>${IC.right}</a>`;
    h += `</nav></article>`;
    app.innerHTML = h;
    setDoneBtn(app.querySelector("[data-act=done]"), isDone(l.id));
    app.querySelector("[data-act=done]").addEventListener("click", () => markDone(l, !isDone(l.id)));
    bindQuiz(l);
    updateFmtProg();
    window.scrollTo(0, 0);
    onScroll();
  }

  /* 읽은 정도: 본문 끝까지 내려간 비율 (최댓값만 저장) */
  let rafing = false;
  function onScroll() {
    if (rafing) return;
    rafing = true;
    requestAnimationFrame(() => {
      rafing = false;
      const art = app.querySelector(".ls-read");
      if (!art) return;
      const r = art.getBoundingClientRect();
      const span = Math.max(1, art.offsetHeight - window.innerHeight * 0.6);
      const pct = Math.min(100, Math.max(0, (-r.top + window.innerHeight * 0.4) / span * 100));
      bar.style.transform = `scaleX(${pct / 100})`;
      const id = st.last;
      if (id && pct > (st.read[id] || 0) + 2) { st.read[id] = Math.round(pct); save(); }
    });
  }
  window.addEventListener("scroll", onScroll, { passive: true });

  /* [ia-split] 레슨 본문은 열 때 받는다(색인 lessons-index.json + lessons/<id>.json). 색인이 없으면 예전처럼 lessons.json 전체 */
  let SPLIT = "";
  const bodyP = {};
  function openLesson(id) {
    const l = byId(id);
    if (!SPLIT || !l || l.body) return renderLesson(id);
    if (!bodyP[id]) {
      app.innerHTML = `<p class="tp-hint" aria-busy="true">레슨을 불러오는 중…</p>`;
      bodyP[id] = fetch(SPLIT + encodeURIComponent(id) + ".json").then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then((b) => Object.assign(l, b)).catch((e) => { delete bodyP[id]; throw e; });
    }
    bodyP[id].then(() => { const m = location.hash.match(/^#\/l\/([\w-]+)/); if (m && m[1] === id) renderLesson(id); })
      .catch(() => { app.innerHTML = `<p class="tp-hint">레슨을 불러오지 못했어요. 새로고침해 보세요.</p>`; });
  }
  /* [/ia-split] */
  function route() {
    const m = location.hash.match(/^#\/l\/([\w-]+)/);
    if (m) openLesson(m[1]);
    else { stopAudio(); CUR = null; renderList(); }
  }
  window.addEventListener("hashchange", () => { route(); });

  const vids = (CFG.lectures ? fetch(CFG.lectures, { cache: "no-cache" }) : Promise.resolve({ ok: false })) // [kh-lessons] data-lectures="" → 강의 없음
    .then((r) => (r.ok ? r.json() : { lectures: [] }))
    .then((d) => { (d.lectures || []).forEach((x) => { (x.lesson_ids && x.lesson_ids.length ? x.lesson_ids : [x.lesson_id]).forEach((id) => { if (id && !VID[id]) VID[id] = x; }); }); })
    .catch(() => {});
  // [ia-split] 목록 색인(본문 없음)을 먼저, 없으면 전체 파일
  const IDX = CFG.index || CFG.src.replace(/lessons\.json$/, "lessons-index.json");
  const getJSON = (u) => fetch(u, { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); });
  (IDX !== CFG.src ? getJSON(IDX).catch(() => getJSON(CFG.src)) : getJSON(CFG.src))
    .then((data) => {
      if (data.split) SPLIT = new URL(data.split, new URL(IDX, location.href)).href;   // [ia-split]
      /* [kh-lessons] */ if (data.secs) SECS = data.secs; if (data.order) ORDER = data.order; SRCNOTE = data.srcNote || ""; /* [/kh-lessons] */
      L = (data.lessons || data).filter((l) => SECS[l.sec]);
      CL = data.lang === undefined ? "en" : data.lang;
      UNITS = (data.units || []).filter((u) => (u.lessons || []).some((id) => byId(id)));
      filter = st.filter && (st.filter === "all" || SECS[st.filter]) ? st.filter : "all";
      return vids.then(route);
    })
    .catch(() => { app.innerHTML = `<p class="tp-hint">레슨을 불러오지 못했어요. 새로고침해 보세요.</p>`; });
})();
