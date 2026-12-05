/* 모의고사랩 TEPS 실행기 — 실전 모드(청해 → 65분 통합 블록)와 영역 연습 모드
   공용 부분(문항 유형·OMR·문제지·타이머·기록·사전 연동)은 exam-core.js(ExamCore)에 있고,
   여기에는 TEPS만의 것(청해 연속 재생, 65분 블록, 영역별 추정 점수·등급)만 둔다.
   데이터: teps/data/<tid>.json, 음성: teps/data/audio/<tid>/*.mp3 */
(function () {
  "use strict";
  const C = window.ExamCore;
  const { $, esc, load, store, fmt, IC, ROMAN, Sheet } = C;
  const LET = "abcd";
  const ORDER = ["L", "V", "G", "R"];
  const SEC = {
    L: { key: "listening", name: "청해", en: "Listening", max: 240 },
    V: { key: "vocabulary", name: "어휘", en: "Vocabulary", max: 60 },
    G: { key: "grammar", name: "문법", en: "Grammar", max: 60 },
    R: { key: "reading", name: "독해", en: "Reading", max: 240 },
  };
  const RC_SECONDS = 65 * 60;
  const DIRS = {
    V: { 1: "Choose the option that best completes each dialogue.", 2: "Choose the option that best completes each sentence." },
    G: { 1: "Choose the option that best completes each dialogue.", 2: "Choose the option that best completes each sentence.",
         3: "Identify the option that contains a grammatical error or is awkward." },
    R: { 1: "Read the passage and choose the option that best completes it.",
         2: "Read the passage and identify the option that does not belong.",
         3: "Read the passage and the question. Then choose the best answer.",
         4: "Read the passage and the questions. Then choose the best answer for each question." },
  };
  const TS = window.TepsScore;   // [teps-score] 점수 규칙·등급표는 assets/teps-score.js (점수 계산기와 공용)
  const BANDS = TS.BANDS;

  const qs = new URLSearchParams(location.search);
  const TID = (qs.get("t") || "t1").replace(/[^a-z0-9]/gi, "");
  const MODE = qs.get("mode") === "practice" ? "practice" : "exam";
  const BASE = "data/";
  const HIST_KEY = "mocklab-teps-v1";
  const RUN_KEY = "mocklab-teps-run-" + TID;
  const PRAC_KEY = "mocklab-teps-practice-" + TID;

  let T = null, MANI = { files: {} };
  let run = null;          // 실전 진행 상태
  let prac = null;         // 연습 상태
  let tab = ORDER.includes(qs.get("sec")) ? qs.get("sec") : (MODE === "practice" ? "L" : "V");
  /* [ui-length] 좁은 화면(≤760px)의 채점 결과는 '틀린 문항만'으로 시작(단추로 전체 보기) — 한 영역 40문항 해설이 화면 수십 개가 되던 것 */
  function narrowRV() { try { return matchMedia("(max-width:760px)").matches ? "wrong" : "all"; } catch (e) { return "all"; } }
  let tick = null, armed = false, reviewFilter = narrowRV();
  const lcAudio = new Audio();
  const clipAudio = new Audio();
  lcAudio.preload = "auto";

  const volHTML = () => `<label class="tp-vol">${IC.vol}<span class="lab-sr">음량</span><input type="range" id="vol" min="0" max="1" step="0.05" value="${lcAudio.volume}"></label>`;
  // 답안지 머리의 "마킹 수" — 실전 청해 중이면 청해, 65분 블록이면 어휘·문법·독해
  function answeredNow() {
    if (!run || MODE !== "exam") return null;
    const secs = run.phase === "listening" ? ["L"] : ["V", "G", "R"];
    return { d: secs.reduce((s, k) => s + Object.keys(run.ans[k]).length, 0), n: secs.reduce((s, k) => s + count(k), 0) };
  }
  const countHTML = () => { const a = answeredNow(); return a ? `<span class="tp-count" id="tp-count" title="마킹한 문항">${a.d}<small>/${a.n}</small></span>` : ""; };
  function updateCount() { const el = $("#tp-count"); const a = answeredNow(); if (el && a) el.innerHTML = `${a.d}<small>/${a.n}</small>`; }

  /* ---------- 데이터 ---------- */
  function itemsOf(sec) {
    const out = [];
    for (const p of T.sections[SEC[sec].key].parts) {
      for (const it of p.items || []) out.push({ part: p.part, it, set: null });
      for (const st of p.sets || []) for (const it of st.items) out.push({ part: p.part, it, set: st });
    }
    return out;
  }
  function count(sec) { return itemsOf(sec).length; }
  function playlist() {
    const list = [];
    for (const p of T.sections.listening.parts) {
      list.push({ kind: "dir", part: p.part, src: p.directions_audio, text: p.directions || "" });
      for (const it of p.items || []) list.push({ kind: "item", part: p.part, nums: [it.n], src: it.audio });
      for (const st of p.sets || []) list.push({ kind: "set", part: p.part, nums: st.items.map((x) => x.n), src: st.audio });
    }
    return list;
  }
  const dur = (src) => MANI.files[src] || 0;
  // TEPS 문항 → 공용 문항 유형
  const kindOf = (sec, it) => (sec === "L" ? "audio-mcq" : it.segments || it.sentences ? "error-spot" : "mcq");
  // 공용 OMR에 넘길 영역 목록
  const omrSecs = (secs) => (secs || ORDER).map((s) => ({ id: s, c: s, name: `${SEC[s].name} ${SEC[s].en}`, label: SEC[s].name, items: itemsOf(s).map((x) => x.it), nopt: () => 4 }));

  /* ---------- 점수 (비공식 추정) — 공용 채점 규칙 "estimate-teps" ---------- */
  function estimate(sec, ans) {
    return TS.scoreItems(sec, itemsOf(sec).map(({ it }) => ({ level: it.level, ok: ans[it.n] === it.a })));
  }
  C.defineScoring("estimate-teps", (ctx) => {
    const out = { secs: {}, total: 0, max: 600 };
    for (const s of ORDER) { out.secs[s] = estimate(s, ctx.ans[s]); out.total += out.secs[s].s; }
    const b = band(out.total);
    out.grade = { label: b[1], sub: b[2] };
    return out;
  });
  const band = (total) => BANDS.find((b) => total >= b[0]);

  /* ---------- 공통 렌더 (공용 코어 사용) ---------- */
  function metaHTML(it) {
    return `<div class="tp-meta"><span class="tp-chip">${esc(it.type || "")}</span><span>난이도 <span class="lvl" aria-label="${it.level || 1}/3">${"●".repeat(it.level || 1)}${"○".repeat(3 - (it.level || 1))}</span></span></div>`;
  }
  // 문항 하나. mode: "exam"(풀이), "review"(채점 후), "practice"
  function itemHTML(sec, part, it, set, ans, mode, checked) {
    let h = C.itemHTML({ sec, part, it, set, ans, mode, checked, kind: kindOf(sec, it), letters: LET, showText: prac && prac.showText, meta: metaHTML });
    /* [teps-review] 풀이 중: 선택지 지우기 단추 · 채점 후(또는 연습에서 확인 후) 틀린 문항: 틀린 이유 칩·메모 */
    if ((mode === "exam" || (mode === "practice" && !checked)) && strikeAllowed(sec, it.n)) h = addStrike(h, sec, it.n);
    else if ((mode === "review" || (mode === "practice" && checked)) && ans[it.n] !== it.a) h = h.slice(0, -6) + whyHTML(sec, it.n) + "</div>";
    /* [/teps-review] */
    return h;
  }
  function paperHTML(sec, ans, mode, checkedSet, filter) {
    return C.paperHTML({
      sec, parts: T.sections[SEC[sec].key].parts, ans, mode, filter,
      label: (p) => `Part ${ROMAN[p.part]}`,
      dir: (p) => (sec === "L" ? p.directions : DIRS[sec][p.part]),
      item: (p, it, st) => itemHTML(sec, p.part, it, st, ans, mode, checkedSet && checkedSet.has(sec + it.n)),
    });
  }
  function omrHTML(ans, opts) {
    return C.omrHTML(omrSecs(opts.secs), ans, Object.assign({ letters: LET }, opts));
  }

  /* ---------- 실전 모드 ---------- */
  function newRun() { return { phase: "intro", ans: { L: {}, V: {}, G: {}, R: {} }, lcIdx: 0, rcEnd: 0, startedAt: Date.now() }; }
  function saveRun() { store(RUN_KEY, run); }
  /* [result-extras] 영역별 걸린 시간(run.tt): 청해는 듣는 동안, 65분 블록은 보고 있는 탭(어휘·문법·독해)에 머문 시간. 창을 닫은 동안은 세지 않는다 */
  function trackTime(next) {
    if (!run) return;
    const now = Date.now();
    if (run.tabAt && run.ttSec) { const d = now - run.tabAt; if (d > 0 && d < 3 * 3600e3) { run.tt = run.tt || {}; run.tt[run.ttSec] = (run.tt[run.ttSec] || 0) + d; } }
    run.ttSec = next || null; run.tabAt = next ? now : 0;
  }
  document.addEventListener("visibilitychange", () => {
    if (!run || MODE !== "exam" || !["listening", "rc"].includes(run.phase)) return;
    if (document.hidden) { const t = run.ttSec; trackTime(null); run.ttSec = t; } else if (run.ttSec) run.tabAt = Date.now();
  });
  /* [/result-extras] */

  /* ====================================================================
     [teps-review] 오답 원인 태그 · 시간 관리 코치 · 선택지 지우기
     저장(모두 try/catch인 load/store):
       run.it  = {"V12": ms}   문항별 걸린 시간(실전). 65분 블록은 화면의 읽는 줄(위에서 35%)에 걸린 문항에 1초씩(5초마다 저장),
                               청해는 그 문항 음성이 나오는 동안(묶음 담화는 문항 수로 나눔). 창을 내리면 세지 않는다.
       run.sx  = {"V12": [1,3]} 지운 선택지(실전 진행 중에만, 제출하면 지움) · prac.sx 연습(정답 확인·초기화하면 지움)
       mocklab-teps-why-v1 = {v:1, items:{"t1/V/12": {c:["vocab"], m:"메모", at}}}  틀린 이유(회차/영역/번호 — 다시 풀어도 같은 키)
       mocklab-teps-pace-v1 = {on:false}  65분 블록 페이스 표시 끄기(기본 켬)
     목표 페이스(초/문항)는 content/teps/tags.json sections.*.pace와 같은 값(check_review.py가 비교) */
  const PACE = { V: 22, G: 26, R: 68 };
  const WHY_KEY = "mocklab-teps-why-v1", PACE_KEY = "mocklab-teps-pace-v1";
  const CAUSES = [
    { id: "hear", label: "못 알아들음", secs: "L", tip: "잘 안 들린 구간을 받아쓰며 연습해 보세요." },
    { id: "vocab", label: "모르는 단어·표현", secs: "LVGR", tip: "틀린 문항의 단어를 단어장에 모아 두고 반복해요." },
    { id: "gram", label: "문법·구문 헷갈림", secs: "GR", tip: "문장의 주어와 동사부터 찾아보세요." },
    { id: "trap", label: "함정에 걸림", secs: "LVGR", tip: "오답 선택지가 왜 틀렸는지 한 줄로 적어 보세요." },
    { id: "time", label: "시간 부족", secs: "VGR", tip: "65분을 영역별로 나눠 쓰는 연습을 해요." },
    { id: "guess", label: "찍음", secs: "LVGR", tip: "찍은 문항은 정답이어도 다시 풀어 보세요." },
    { id: "slip", label: "실수", secs: "LVGR", tip: "무엇을 놓쳤는지 메모해 두고 다음 풀이에서 확인해 보세요." },
  ];
  const CAUSE = Object.fromEntries(CAUSES.map((c) => [c.id, c]));
  // 원인별 추천 레슨(content/teps/lessons/lessons.json id — check_review.py가 모두 있는지 확인). slip은 레슨 대신 습관 안내
  const CAUSE_LESSONS = {
    L: { hear: ["l-dict", "l-p45-first"], vocab: ["l-adv-idiom", "l-adv-accent"], trap: ["l-traps", "l-p1-dissect"], guess: ["l-p3", "l-p45"] },
    V: { vocab: ["v-method", "v-cards-colloq"], trap: ["v-adv-nuance", "v-adv-form"], time: ["wt-v", "time-65"], guess: ["v-p1", "v-p2"] },
    G: { vocab: ["v-method"], gram: ["g-sva-parse", "g-parse-rel"], trap: ["g-p3-hints", "g-adv-p3"], time: ["wt-g12", "time-65"], guess: ["g-agree-tense", "g-mood-inv", "g-part-rel"] },
    R: { vocab: ["v-method", "v-adv-nuance"], gram: ["r-parse-long", "r-adv-connect"], trap: ["r-p34-traps", "r-adv-infer"], time: ["time-65", "wt-r-p1"], guess: ["r-p1", "r-p34"] },
  };
  const XIC = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>';
  const msTxt = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };

  /* ---------- 선택지 지우기 ---------- */
  const sxHost = () => (MODE === "practice" ? prac : run);
  function struck(sec, n) { const t = sxHost(); const v = t && t.sx && t.sx[sec + n]; return Array.isArray(v) ? v : []; }
  function strikeAllowed(sec, n) {
    if (MODE === "practice") return !!prac && !prac.checked.includes(sec + n) && (sec !== "L" || !!prac.showText);
    return !!run && run.phase === "rc" && sec !== "L";
  }
  function addStrike(h, sec, n) {
    const s = new Set(struck(sec, n));
    let k = 0;
    return h.replace(/<li><button class="tp-opt([^"]*)"/g, (m, cls) => {
      const i = k++;
      return `<li><button type="button" class="tr-x" data-tr data-strike="${sec}:${n}:${i}" tabindex="-1" aria-pressed="${s.has(i)}" aria-label="${n}번 (${LET[i]}) ${s.has(i) ? "줄 지우기" : "선택지에 줄 긋기"}" title="선택지에 줄 긋기 · 단축키 X">${XIC}</button><button class="tp-opt${cls}${s.has(i) ? " tr-struck" : ""}"`;
    });
  }
  function paintStrike(sec, n) {
    const s = new Set(struck(sec, n));
    document.querySelectorAll(`#q-${sec}-${n} [data-strike]`).forEach((b) => {
      const i = +b.dataset.strike.split(":")[2];
      b.setAttribute("aria-pressed", s.has(i));
      b.setAttribute("aria-label", `${n}번 (${LET[i]}) ${s.has(i) ? "줄 지우기" : "선택지에 줄 긋기"}`);
      const o = b.nextElementSibling; if (o && o.classList.contains("tp-opt")) o.classList.toggle("tr-struck", s.has(i));
    });
  }
  function setStrike(sec, n, i, on) {
    const t = sxHost(); if (!t) return;
    const cur = new Set(struck(sec, n));
    if (on === undefined) on = !cur.has(i);
    if (on === cur.has(i)) return;
    on ? cur.add(i) : cur.delete(i);
    t.sx = t.sx && typeof t.sx === "object" ? t.sx : {};
    if (cur.size) t.sx[sec + n] = [...cur].sort(); else delete t.sx[sec + n];
    if (!Object.keys(t.sx).length) delete t.sx;
    MODE === "practice" ? store(PRAC_KEY, prac) : saveRun();
    paintStrike(sec, n);
  }
  function toggleStrike(sec, n, i) { if (strikeAllowed(sec, n)) setStrike(sec, n, i); }
  // 길게 누르기(터치): 선택지의 글자 동그라미(a·b·c·d)에서만 — 영어 단어 위 길게 누르기는 사전이 쓴다
  let lp = null, lpEat = false;   // lpEat: 길게 눌러 지운 그 터치 — 뒤따르는 click·메뉴를 먹는다(다음 터치에서 풂)
  const optOf = (el) => { const o = el && el.closest && el.closest(".tp-opt"); if (!o || !o.dataset.pick) return null; const [s, n, i] = o.dataset.pick.split(":"); return strikeAllowed(s, +n) && o.previousElementSibling && o.previousElementSibling.matches("[data-strike]") ? { s, n: +n, i: +i } : null; };
  function lpCancel() { if (lp) clearTimeout(lp.timer); lp = null; }
  function bindStrikeGestures(app) {
    app.addEventListener("touchstart", (ev) => {
      lpCancel(); lpEat = false;
      const let_ = ev.target.closest && ev.target.closest(".tp-opt .let");
      const o = let_ && optOf(let_);
      if (!o || ev.touches.length !== 1) return;
      ev.stopPropagation();   // 사전 모듈(document)이 글자 'a'를 단어로 보고 뜻을 띄우지 않게
      const t = ev.touches[0];
      lp = { x: t.clientX, y: t.clientY, o, timer: setTimeout(() => { if (!lp) return; lp = null; lpEat = true; toggleStrike(o.s, o.n, o.i); if (navigator.vibrate) try { navigator.vibrate(12); } catch (e) {} }, 450) };
    }, { passive: true });
    app.addEventListener("touchmove", (ev) => { const t = ev.touches[0]; if (lp && (!t || Math.hypot(t.clientX - lp.x, t.clientY - lp.y) > 10)) lpCancel(); }, { passive: true });
    app.addEventListener("touchend", (ev) => { lpCancel(); if (lpEat && ev.cancelable) ev.preventDefault(); });   // 길게 누른 뒤 따라오는 click(답 고르기)을 막는다
    app.addEventListener("touchcancel", lpCancel, { passive: true });
    // 데스크톱 우클릭(글자 동그라미·지우기 단추) = 지우기. 안드로이드의 길게 누르기 메뉴도 여기서 막는다
    app.addEventListener("contextmenu", (ev) => {
      const t = ev.target.closest && ev.target.closest(".tp-opt .let, [data-strike]");
      if (!t) return;
      const o = t.matches("[data-strike]") ? (() => { const [s, n, i] = t.dataset.strike.split(":"); return strikeAllowed(s, +n) ? { s, n: +n, i: +i } : null; })() : optOf(t);
      if (!o) return;
      ev.preventDefault(); ev.stopPropagation();
      if (lp) { lpCancel(); lpEat = true; toggleStrike(o.s, o.n, o.i); return; }   // 메뉴가 타이머보다 먼저 온 경우
      if (lpEat) return;                                                         // 이미 길게 누르기로 지움
      toggleStrike(o.s, o.n, o.i);
    });
    app.addEventListener("click", (ev) => { if (lpEat && ev.target.closest && ev.target.closest(".tp-opt")) { lpEat = false; ev.preventDefault(); ev.stopPropagation(); } }, true);
  }

  /* ---------- 문항별 시간 ---------- */
  let coach = null, lcT0 = 0, lcCur = null;
  function addItemTime(key, ms) { if (!run || !(ms > 0)) return; run.it = run.it && typeof run.it === "object" ? run.it : {}; run.it[key] = Math.round((run.it[key] || 0) + ms); }
  // 청해: 지금 나오는 음성(문항·묶음)이 바뀔 때 앞 음성의 시간을 그 문항에 넣는다
  function lcFlush(next) {
    const now = Date.now();
    if (lcCur && lcCur.nums && lcT0) { const d = now - lcT0; if (d > 0 && d < 10 * 60e3) lcCur.nums.forEach((n) => addItemTime("L" + n, d / lcCur.nums.length)); }
    lcCur = next || null; lcT0 = next ? now : 0;
  }
  function activeItem() {
    const list = document.querySelectorAll("#paper .tp-q");
    if (!list.length) return null;
    const line = innerHeight * 0.35;
    let pick = list[list.length - 1];
    for (const q of list) if (q.getBoundingClientRect().bottom > line) { pick = q; break; }
    const m = /^q-([LVGR])-(\d+)$/.exec(pick.id);
    return m ? m[1] + m[2] : null;
  }
  function coachStart() {
    if (coach) return;
    let last = Date.now(), saved = last;
    coach = setInterval(() => {
      const now = Date.now(), d = now - last; last = now;
      if (!run || run.phase !== "rc") return coachStop();
      if (!document.hidden && d > 0 && d < 5000) { const k = activeItem(); if (k) addItemTime(k, d); }
      paintPace();
      if (now - saved > 5000) { saved = now; saveRun(); }
    }, 1000);
  }
  function coachStop() { if (coach) clearInterval(coach); coach = null; }

  /* ---------- 65분 블록 페이스 ---------- */
  const paceOn = () => { const p = load(PACE_KEY); return !(p && p.on === false); };
  function paceMargin() {   // 초: 남은 시간 − 남은 문항 × 목표 시간. +면 여유, −면 늦음
    let need = 0;
    for (const s of ["V", "G", "R"]) need += Math.max(0, count(s) - Object.keys(run.ans[s]).length) * PACE[s];
    return rcLeft() - need;
  }
  function paceInner() {
    const m = paceMargin(), a = Math.round(Math.abs(m) / 60);
    const [t, c] = a < 1 ? ["목표대로", ""] : m > 0 ? [`${a}분 여유`, "ok"] : [`${a}분 늦음`, a >= 3 ? "warn" : "late"];
    return `<span class="k">페이스</span><b class="${c}">${t}</b>`;
  }
  const PACE_TITLE = `남은 시간과 남은 문항을 푸는 데 필요한 목표 시간을 비교해요. 문항당 어휘 ${PACE.V}초, 문법 ${PACE.G}초, 독해 ${PACE.R}초로 계산하고, 답을 표시한 문항은 푼 것으로 봐요.`;
  const paceHTML = () => `<p class="tr-pace" id="tr-pace" data-tr title="${PACE_TITLE}" aria-live="off"${paceOn() ? "" : " hidden"}>${paceInner()}</p>`;
  const paceToggleHTML = () => `<label class="tr-pace-tg" data-tr><input type="checkbox" data-pace-toggle${paceOn() ? " checked" : ""}> 페이스 표시</label>`;
  function paintPace() { const el = document.getElementById("tr-pace"); if (el && !el.hidden && run && run.phase === "rc") el.innerHTML = paceInner(); }

  /* ---------- 틀린 이유 ---------- */
  function whyStore() {
    const w = load(WHY_KEY);
    return w && typeof w === "object" && w.items && typeof w.items === "object" ? w : { v: 1, items: {} };
  }
  const whyKey = (sec, n) => `${TID}/${sec}/${n}`;
  function whyOf(sec, n) {
    const e = whyStore().items[whyKey(sec, n)];
    return { c: e && Array.isArray(e.c) ? e.c.filter((x) => CAUSE[x]) : [], m: e && typeof e.m === "string" ? e.m : "" };
  }
  function whySet(sec, n, patch) {
    const w = whyStore(), k = whyKey(sec, n);
    const e = Object.assign(whyOf(sec, n), patch);
    if (!e.c.length && !e.m.trim()) delete w.items[k];
    else w.items[k] = { c: e.c, m: e.m.slice(0, 120), at: Date.now() };
    store(WHY_KEY, w);
  }
  function whyHTML(sec, n) {
    const e = whyOf(sec, n), on = new Set(e.c);
    const chips = CAUSES.filter((c) => c.secs.includes(sec)).map((c) => `<button type="button" class="tr-chip" data-why="${sec}:${n}:${c.id}" aria-pressed="${on.has(c.id)}">${c.label}</button>`).join("");
    return `<div class="tr-why" data-tr><span class="tr-why-k" id="trk-${sec}-${n}">틀린 이유 <small>여러 개 골라도 돼요</small></span><div class="tr-chips" role="group" aria-labelledby="trk-${sec}-${n}">${chips}</div>
      <input class="tr-memo" type="text" maxlength="80" data-why-memo="${sec}:${n}" value="${esc(e.m).replace(/"/g, "&quot;")}" placeholder="한 줄 메모 (선택)" aria-label="${n}번 메모" autocomplete="off" spellcheck="false"></div>`;
  }
  // 레슨 제목: teps/data/lessons-index.json (없거나 실패하면 레슨 목록 링크만)
  let LIDX = null;
  const lessonIdx = () => LIDX || (LIDX = fetch(BASE + "lessons-index.json").then((r) => (r.ok ? r.json() : null)).then((j) => Object.fromEntries(((j && j.lessons) || []).map((l) => [l.id, l.title]))).catch(() => ({})));
  let lessonTitles = null;
  function whySumInner(res) {
    const rows = [];
    let tagged = 0, wrongAll = 0;
    for (const s of ORDER) {
      const wrong = itemsOf(s).filter(({ it }) => (res.ans[s] || {})[it.n] !== it.a);
      if (!wrong.length) continue;
      wrongAll += wrong.length;
      const cnt = {}; let none = 0;
      for (const { it } of wrong) { const e = whyOf(s, it.n); if (!e.c.length) none++; else tagged++; e.c.forEach((c) => (cnt[c] = (cnt[c] || 0) + 1)); }
      const top = Object.entries(cnt).sort((a, b) => b[1] - a[1] || CAUSES.findIndex((c) => c.id === a[0]) - CAUSES.findIndex((c) => c.id === b[0]));
      rows.push({ s, n: wrong.length, none, top });
    }
    if (!wrongAll) return `<p class="ts-muted">틀린 문항이 없어요.</p>`;
    let h = tagged ? "" : `<p class="ts-muted">아래 해설에서 틀린 문항마다 이유를 고르면 영역별로 모아 볼 수 있고, 이유에 맞는 레슨을 추천해 드려요.</p>`;
    h += `<div class="tr-wrows">` + rows.map((r) => {
      const chips = r.top.map(([c, k]) => `<span class="tr-wc">${CAUSE[c].label} <b>${k}</b></span>`).join("") + (r.none ? `<span class="tr-wc none">아직 안 고름 <b>${r.none}</b></span>` : "");
      let rec = "";
      const lead = r.top.slice(0, 2).map(([c]) => c);
      if (lead.length) {
        const ids = [...new Set(lead.flatMap((c) => (CAUSE_LESSONS[r.s] || {})[c] || []))];
        const links = lessonTitles ? ids.filter((id) => lessonTitles[id]).slice(0, 3).map((id) => `<a href="lessons.html#/l/${id}">${esc(lessonTitles[id])}</a>`) : [];
        const tips = lead.filter((c) => !((CAUSE_LESSONS[r.s] || {})[c] || []).length).map((c) => esc(CAUSE[c].tip));
        if (links.length || tips.length) rec = `<p class="tr-rec"><span>추천</span>${links.join("")}${tips.map((t) => `<em>${t}</em>`).join("")}${!links.length && lessonTitles && !Object.keys(lessonTitles).length ? `<a href="lessons.html">레슨 목록</a>` : ""}</p>`;
      }
      return `<div class="tr-wrow" style="--c:var(--lab-sec-${r.s.toLowerCase()})"><div class="tr-wh"><b>${SEC[r.s].name}</b><small>틀린 문항 ${r.n}개</small></div><div class="tr-wcs">${chips}</div>${rec}</div>`;
    }).join("") + `</div>`;
    return h;
  }
  function whySumHTML(res) {
    if (!lessonTitles) lessonIdx().then((t) => { lessonTitles = t || {}; const el = document.getElementById("tr-why-sum"); if (el && run && run.result) el.innerHTML = whySumInner(run.result); });
    return `<section class="ts-panel tr-whysum" data-tr aria-labelledby="tr-why-h"><h3 id="tr-why-h">틀린 이유 <small>해설에서 고른 이유를 영역별로 모았어요 · 한 문항에 여러 이유를 고를 수 있어요</small></h3><div id="tr-why-sum">${whySumInner(res)}</div><p class="ts-muted tr-lnote">고른 이유와 메모는 이 브라우저에만 저장돼요.</p></section>`;
  }

  /* ---------- 결과: 시간 관리 ---------- */
  function coachHTML(res) {
    const it = res.it && typeof res.it === "object" ? res.it : {};
    const tot = (k) => +it[k] || 0;
    const rc = ["V", "G", "R"];
    const has = rc.some((s) => itemsOf(s).some((x) => tot(s + x.it.n) > 0));
    const head = `<h3 id="tr-coach-h">시간 관리 <small>문항당 목표: 어휘 ${PACE.V}초 · 문법 ${PACE.G}초 · 독해 ${PACE.R}초 · <a href="lessons.html#/l/time-65">65분 배분 레슨</a></small></h3>`;
    if (!has) return `<section class="ts-panel tr-coach" data-tr aria-labelledby="tr-coach-h">${head}<p class="ts-muted">문항별 시간은 이번 업데이트 이후 시작한 풀이부터 기록돼요.</p></section>`;
    const bar = (ms, tg, max) => `<span class="tr-tbar" aria-hidden="true"><i style="width:${Math.min(100, (ms / max) * 100).toFixed(1)}%"></i><em style="left:${Math.min(100, (tg / max) * 100).toFixed(1)}%"></em></span>`;
    const diff = (ms, tg) => { const d = ms - tg; return Math.abs(d) < 15000 ? `<span class="tr-d">목표와 비슷</span>` : d > 0 ? `<span class="tr-d over">+${msTxt(d)}</span>` : `<span class="tr-d under">−${msTxt(-d)}</span>`; };
    const rows = [];
    for (const s of rc) {
      const parts = T.sections[SEC[s].key].parts.map((p) => {
        const nums = itemsOf(s).filter((x) => x.part === p.part).map((x) => x.it.n);
        return { p: p.part, n: nums.length, ms: nums.reduce((a, n) => a + tot(s + n), 0), tg: nums.length * PACE[s] * 1000 };
      }).filter((x) => x.n);
      const sm = parts.reduce((a, x) => a + x.ms, 0), stg = parts.reduce((a, x) => a + x.tg, 0);
      rows.push(`<div class="tr-trow sec" style="--c:var(--lab-sec-${s.toLowerCase()})"><span class="tr-tn"><b>${SEC[s].name}</b> <small>${parts.reduce((a, x) => a + x.n, 0)}문항</small></span>${bar(sm, stg, Math.max(sm, stg) || 1)}<span class="tr-tv"><b>${msTxt(sm)}</b><small>/ ${msTxt(stg)}</small></span>${diff(sm, stg)}</div>`);
      for (const x of parts) rows.push(`<div class="tr-trow" style="--c:var(--lab-sec-${s.toLowerCase()})"><span class="tr-tn">Part ${ROMAN[x.p]} <small>${x.n}문항</small></span>${bar(x.ms, x.tg, Math.max(x.ms, x.tg) || 1)}<span class="tr-tv"><b>${msTxt(x.ms)}</b><small>/ ${msTxt(x.tg)}</small></span>${diff(x.ms, x.tg)}</div>`);
    }
    // 오래 걸린 문항: 지문 하나에 문항이 여럿이면(독해 Part IV) 묶어서 센다
    const ent = [];
    for (const s of rc) {
      const seen = new Set();
      for (const { it: q, set } of itemsOf(s)) {
        if (set) { if (seen.has(set)) continue; seen.add(set); }
        const g = set ? set.items : [q];
        const ms = g.reduce((a, x) => a + tot(s + x.n), 0);
        if (!ms) continue;
        const a = res.ans[s] || {};
        const st = g.map((x) => (a[x.n] === undefined ? "미응답" : a[x.n] === x.a ? "맞힘" : "틀림"));
        ent.push({ s, n: g[0].n, label: g.length > 1 ? `${g[0].n}–${g[g.length - 1].n}번 <small>같은 지문 · 합계</small>` : `${g[0].n}번`, ms, tg: g.length * PACE[s] * 1000, st });
      }
    }
    const slow = ent.sort((a, b) => b.ms / b.tg - a.ms / a.tg || b.ms - a.ms).slice(0, 5).filter((e) => e.ms > e.tg);
    const slowHTML = slow.length ? `<h4 class="tr-h4">목표 시간을 넘긴 문항 <small>많이 넘긴 순</small></h4><ol class="tr-slow">${slow.map((e) => `<li><button type="button" class="tr-go" data-goto="${e.s}:${e.n}" style="--c:var(--lab-sec-${e.s.toLowerCase()})"><span class="tr-sn">${SEC[e.s].name} ${e.label}</span><span class="tr-sv"><b>${msTxt(e.ms)}</b> <small>목표 ${msTxt(e.tg)} · ${(e.ms / e.tg).toFixed(1)}배</small></span><span class="tr-st">${e.st.map((x) => `<i class="${x === "맞힘" ? "ok" : "bad"}">${x}</i>`).join("")}</span></button></li>`).join("")}</ol>`
      : `<p class="ts-muted">목표 시간을 넘긴 문항이 없어요.</p>`;
    const lms = itemsOf("L").reduce((a, x) => a + tot("L" + x.it.n), 0);
    return `<section class="ts-panel tr-coach" data-tr aria-labelledby="tr-coach-h">${head}
      <div class="tr-thead" aria-hidden="true"><span></span><span>눈금: 목표 시간</span><span>걸린 시간 / 목표</span><span>차이(+ 초과)</span></div>
      <div class="tr-trows">${rows.join("")}</div>${slowHTML}
      <p class="ts-muted tr-lnote">청해는 음성에 맞춰 진행되므로 목표 시간과 비교하지 않아요${lms ? ` (음성 진행 ${msTxt(lms)})` : ""}. 65분 블록에서는 화면에 펼쳐 둔 문항에 머문 시간을 1초 단위로 기록해요.</p></section>`;
  }
  /* [/teps-review] */

  function examShell(mainHTML, sideHead, omr, actions = "") {
    $("#app").innerHTML = C.shellHTML(mainHTML, sideHead, omr, actions);
  }

  function renderIntro() {
    const total = playlist().reduce((s, e) => s + dur(e.src), 0);
    const resume = run && ["listening", "break", "rc"].includes(run.phase);
    const where = !resume ? "" : run.phase === "listening" ? "청해 도중에 멈춘 시험이 있어요" : run.phase === "break" ? "청해를 마친 시험이 있어요" : `65분 블록 진행 중 · ${fmt(rcLeft())} 남음`;
    $("#app").innerHTML = `<div class="tp-stage">
      <div class="tp-stage-part">실전 모드 · ${esc(T.title)}</div>
      <div class="tp-intro">
        <div class="tp-intro-main">
          <h2>시작하기 전에</h2>
          <ol class="tp-steps">
            <li><span class="k">1</span><b>청해</b><span>${count("L")}문항 · 음성 진행 · Part I–V</span><em>약 ${Math.round(total / 60) || 40}분<small>만점 240</small></em></li>
            <li><span class="k">2</span><b>어휘 · 문법 · 독해</b><span>${count("V") + count("G") + count("R")}문항 · 통합 · 순서 자유</span><em>65분<small>만점 360</small></em></li>
          </ol>
          <ul class="tp-rules">
            <li><span>청해 음성은 실제 시험처럼 <b>한 번만</b> 재생되고 멈출 수 없어요. 1–3부는 1회, 4–5부는 담화와 질문을 2회 들려주고 선택지는 1회 읽어 줘요.</span></li>
            <li><span>청해 시험지에는 선택지가 인쇄되지 않아요. 들으면서 화면의 마킹 칸이나 답안지에 바로 마킹하세요.</span></li>
            <li><span>청해가 끝나면 청해 답안은 고칠 수 없고, 어휘·문법·독해를 65분 안에 원하는 순서로 풀어요.</span></li>
            <li><span>청해 음성은 상업적 이용이 허용된 AI 합성 음성(Kokoro-82M)입니다.</span></li>
          </ul>
        </div>
        <div class="tp-ready">
          <h3>소리 확인</h3>
          <p class="tp-hint">시작 전에 음량을 맞춰 두세요. 시험 중에는 음성을 멈출 수 없어요.</p>
          <div class="tp-row"><button class="tp-btn" data-act="soundcheck">${IC.vol}소리 확인</button>${volHTML()}</div>
          ${resume ? `<p class="tp-resume">${where}</p>` : ""}
          <div class="tp-ready-go">${resume ? `<button class="tp-btn primary lg block" data-act="resume">이어서 풀기</button><button class="tp-btn block" data-act="restart">처음부터 다시</button>` : `<button class="tp-btn primary lg block" data-act="start">시험 시작</button>`}
            <a class="tp-btn ghost block" href="index.html">TEPS 홈</a></div>
        </div>
      </div>
    </div>`;
  }

  function startListening() {
    if (!run.lcIdx) runEvent("start");   // [community-hook]
    run.phase = "listening"; run.ttSec = null; trackTime("L"); saveRun();
    playLC(run.lcIdx || 0);
  }
  // [community-hook] 응시 시작·제출 알림 → account.js(백엔드가 있을 때만)가 서버 응시 토큰으로 '모의고사 완료' 포인트를 검증한다
  function runEvent(type, res) {
    const n = ORDER.reduce((s, k) => s + Object.keys(run.ans[k] || {}).length, 0);
    window.dispatchEvent(new CustomEvent("mocklab:run-" + type, { detail: { kind: "official", exam_id: "teps/" + TID, title: T.title, answered: n,
      total: res ? res.total : null, max: 600 } }));
  }
  // [/community-hook]

  const WAVE = Array.from({ length: 32 }, (_, i) => {
    const env = Math.sin(Math.PI * (i + 0.5) / 32);
    const h = (0.3 + 0.7 * env * (0.55 + 0.45 * Math.abs(Math.sin(i * 1.9)))).toFixed(2);
    return `<i style="--h:${h};--d:${(-((i * 0.137) % 1.1)).toFixed(2)}s"></i>`;
  }).join("");

  function lcStage(entry, idx, list) {
    const before = list.slice(0, idx).reduce((s, e) => s + dur(e.src), 0);
    const total = list.reduce((s, e) => s + dur(e.src), 0) || 1;
    const R = ROMAN[entry.part];
    const pnums = itemsOf("L").filter((x) => x.part === entry.part).map((x) => x.it.n);
    const range = pnums.length ? `${pnums[0]}–${pnums[pnums.length - 1]}번` : "";
    const num = entry.kind === "dir" ? `<div class="tp-stage-num dir"><small>Directions · 안내</small> Part ${R}</div>`
      : entry.nums.length > 1 ? `<div class="tp-stage-num multi"><small>Questions</small> ${entry.nums.join(" · ")}</div>`
      : `<div class="tp-stage-num"><small>Number</small> ${entry.nums[0]}</div>`;
    const mark = entry.nums ? `<div class="tp-mark" role="group" aria-label="지금 문항 마킹">${entry.nums.map((n) => {
      const p = run.ans.L[n];
      return `<div class="tp-mark-row"><span>${n}</span>${[0, 1, 2, 3].map((i) => `<button class="tp-bub${p === i ? " on" : ""}" data-pick="L:${n}:${i}" aria-label="청해 ${n}번 (${LET[i]})" aria-pressed="${p === i}">${LET[i]}</button>`).join("")}</div>`;
    }).join("")}<span class="tp-mark-cap">들으면서 바로 마킹하세요 · 답안지에 함께 표시돼요</span></div>` : "";
    let acc = 0; const ticks = [];
    list.forEach((e) => { if (e.kind === "dir") ticks.push({ part: e.part, at: acc / total }); acc += dur(e.src); });
    const track = `<div class="tp-track"><div class="tp-progress" aria-label="청해 진행"><i id="lcbar" style="width:${(before / total) * 100}%"></i>${ticks.filter((t) => t.at > 0).map((t) => `<span class="tick" style="left:${t.at * 100}%"></span>`).join("")}</div>
      <div class="tp-track-labels" aria-hidden="true">${ticks.map((t) => `<span class="${t.part === entry.part ? "cur" : ""}" style="left:${t.at * 100}%">${ROMAN[t.part]}</span>`).join("")}</div></div>`;
    const main = `<div class="tp-stage lc" aria-live="polite">
        <div class="tp-lc-top"><span class="tp-part-chip">PART ${R}</span><span class="tp-live">청해 Listening · ${range}</span></div>
        ${num}
        <div class="tp-wave on" id="wave" aria-hidden="true">${WAVE}</div>
        ${mark}
        ${track}
        <p class="tp-dir"><b>Part ${R}</b>${esc(T.sections.listening.parts.find((p) => p.part === entry.part).directions || "")}</p>
        <div class="tp-controls">${volHTML()}<button class="tp-btn ghost sm" data-act="replay-stuck" title="소리가 멈췄을 때만">소리가 안 나요</button></div>
      </div>`;
    const head = `<div class="tp-side-title">답안지<small>청해 진행 중</small></div>${countHTML()}<div class="tp-clock" id="clock">${fmt(total - before)}</div><p class="tp-side-sub">남은 청해 시간 · 문제지에는 선택지가 인쇄되지 않아요</p>`;
    examShell(main, head, omrHTML(run.ans, { locked: new Set(["V", "G", "R"]), now: { sec: "L", nums: entry.nums || [] } }));
    return { before, total };
  }

  function playLC(idx) {
    const list = playlist();
    if (idx >= list.length) return endListening();
    const entry = list[idx];
    lcFlush(entry.kind === "dir" ? null : entry);   // [teps-review] 청해 문항별 시간(앞 음성 몫을 넣고 저장)
    run.lcIdx = idx; saveRun();
    const { before, total } = lcStage(entry, idx, list);
    lcAudio.src = BASE + entry.src;
    lcAudio.onended = () => {
      // 끝까지 들은 음성은 오프라인용으로 저장(app.js, 서비스 워커가 있을 때만)
      if (window.MocklabApp && window.MocklabApp.cacheAfterPlay) window.MocklabApp.cacheAfterPlay(lcAudio.currentSrc);
      setTimeout(() => playLC(idx + 1), 300);
    };
    lcAudio.ontimeupdate = () => {
      const t = before + lcAudio.currentTime;
      const bar = $("#lcbar"); if (bar) bar.style.width = (t / total) * 100 + "%";
      const c = $("#clock"); if (c) c.textContent = fmt(total - t);
    };
    lcAudio.onerror = () => { const w = $("#wave"); if (w) w.classList.remove("on"); };
    lcAudio.play().catch(() => {
      const w = $("#wave"); if (w) w.classList.remove("on");
    });
  }

  function endListening() {
    lcAudio.pause();
    trackTime(null);   // [result-extras]
    lcFlush(null);     // [teps-review]
    run.phase = "break"; saveRun();
    $("#app").innerHTML = `<div class="tp-stage brk">
      <div class="tp-done-ic">${IC.check}</div>
      <div class="tp-stage-part">청해 종료</div>
      <h2>이제 어휘 · 문법 · 독해를 65분 동안 풉니다</h2>
      <p class="tp-hint" style="max-width:46ch">세 영역을 원하는 순서로 오가며 풀 수 있어요. 청해 답안은 더 이상 고칠 수 없습니다.</p>
      <div class="tp-row" style="justify-content:center"><button class="tp-btn primary lg" data-act="start-rc">65분 시작</button></div></div>`;
  }

  function startRC() {
    run.phase = "rc"; run.rcEnd = Date.now() + RC_SECONDS * 1000;
    if (!["V", "G", "R"].includes(tab)) tab = "V";
    trackTime(tab); saveRun();   // [result-extras]
    renderRC();
  }

  function rcLeft() { return Math.max(0, (run.rcEnd - Date.now()) / 1000); }

  function renderRC() {
    if (!["V", "G", "R"].includes(tab)) tab = "V";
    const tabs = `<div class="tp-toolbar"><div class="tp-tabs" role="tablist" aria-label="영역">${["V", "G", "R"].map((s) => {
      const d = Object.keys(run.ans[s]).length;
      return `<button class="tp-tab" role="tab" aria-selected="${tab === s}" data-tab="${s}" data-c="${s}">${SEC[s].name}<small>${d}/${count(s)}</small></button>`;
    }).join("")}</div></div>`;
    const main = tabs + `<div id="paper">${paperHTML(tab, run.ans[tab], "exam")}</div>`;
    const left = rcLeft();
    const head = `<div class="tp-side-title">답안지<small>어휘·문법·독해</small></div>${countHTML()}
      <div class="tp-clock${left < 300 ? " low" : ""}" id="clock">${fmt(left)}</div>
      ${paceHTML()}<p class="tp-side-sub">남은 시간 · 시간이 끝나면 자동 제출</p>`;
    examShell(main, head, omrHTML(run.ans, { locked: new Set(["L"]) }),
      `<button class="tp-btn primary block" data-act="submit" id="btn-submit">제출하고 채점</button>${paceToggleHTML()}`);
    if (tick) tick.stop();
    tick = C.countdown({ left: rcLeft, low: 300, onEnd: submit });
    coachStart();   // [teps-review] 문항별 시간·페이스
  }

  function unanswered() { return ORDER.reduce((s, k) => s + (count(k) - Object.keys(run.ans[k]).length), 0); }

  function submit() {
    if (tick) tick.stop();
    lcAudio.pause();
    trackTime(null);   // [result-extras]
    coachStop(); lcFlush(null); delete run.sx;   // [teps-review] 지운 선택지는 제출하면 지운다
    const sc = C.score({ type: "estimate-teps" }, { ans: run.ans });
    const res = { id: TID, title: T.title, at: Date.now(), secs: sc.secs, total: sc.total, ans: run.ans, tt: run.tt || {} };
    if (run.it && Object.keys(run.it).length) res.it = run.it;   // [teps-review] 문항별 시간(ms)
    C.pushHistory(HIST_KEY, Object.assign({ id: res.id, at: res.at, total: res.total, secs: res.secs, ans: res.ans, lookups: run.lookups || {}, tt: res.tt }, res.it ? { it: res.it } : {}));
    runEvent("submit", res);   // [community-hook]
    run.phase = "done"; run.result = res; saveRun();
    tab = "L"; reviewFilter = narrowRV(); Sheet.open = false;
    renderResult(res);
    window.scrollTo({ top: 0 });
  }

  /* [result-extras] 영역별 정답률·시간 분석과 결과 카드 (assets/result-extras.js) */
  function extrasHTML(res, prev) {
    const R = window.MocklabResult;
    if (!R) return "";
    const tt = res.tt || {};
    const pv = prev && prev.secs ? Object.fromEntries(ORDER.filter((s) => prev.secs[s] && prev.secs[s].n).map((s) => [s, prev.secs[s].c / prev.secs[s].n])) : null;
    return R.panelHTML({ secs: ORDER.map((s) => ({ id: s, name: SEC[s].name, c: res.secs[s].c, n: res.secs[s].n, s: res.secs[s].s, max: SEC[s].max, color: s, ms: tt[s] || 0 })),
      prev: pv && Object.keys(pv).length ? pv : null, deltaScore: prev ? res.total - prev.total : null });
  }
  function shareHTML(res, b) {
    const R = window.MocklabResult;
    if (!R) return "";
    const tt = Object.values(res.tt || {}).reduce((a, x) => a + x, 0);
    return R.shareBtn({ title: res.title, score: res.total, max: 600, unit: "점(추정)", grade: b[1], gradeSub: b[2], mode: "TEPS 실전 모의고사",
      secs: ORDER.map((s) => ({ name: SEC[s].name, s: res.secs[s].s, max: SEC[s].max, c: res.secs[s].c, n: res.secs[s].n, color: s })),
      date: new Date(res.at).toLocaleDateString("ko-KR"), time: tt >= 60000 ? R.hms(tt) : "", link: new URL(`../exam/teps-${TID}.html`, location.href).href, site: location.host });
  }
  /* [/result-extras] */
  /* [teps-score] 목표까지 부족분·세부 능력·공개 평균 비교 (assets/teps-score.js) */
  function reportHTML(res) {
    const rows = [];
    for (const s of ORDER) for (const { part, it } of itemsOf(s)) rows.push({ sec: s, part, type: it.type, ok: (res.ans[s] || {})[it.n] === it.a });
    return TS.reportHTML({ secs: res.secs, total: res.total, rows });
  }
  function renderResult(res) {
    const b = band(res.total);
    const hist = C.historyOf(HIST_KEY, TID);
    const prev = hist.length > 1 ? hist[hist.length - 2] : null;
    const cards = ORDER.map((s) => {
      const r = res.secs[s];
      return `<div class="tp-sec-card" data-c="${s}"><span class="name">${SEC[s].name} ${SEC[s].en}</span><b>${r.s}<small> / ${SEC[s].max}</small></b>
        <div class="tp-bar"><i style="width:${(r.s / SEC[s].max) * 100}%"></i></div><span class="sub">맞힌 문항 ${r.c}/${r.n}</span></div>`;
    }).join("");
    const cuts = [212, 268, 327, 387, 453, 526];
    const meter = `<div class="tp-meter" aria-hidden="true"><div class="tp-meter-bar"><i style="width:${(res.total / 600) * 100}%"></i>${cuts.map((c) => `<span class="cut" style="left:${c / 6}%"></span>`).join("")}</div>
      <div class="tp-meter-labels">${[0, ...cuts, 600].map((c) => `<span style="left:${c / 6}%">${c}</span>`).join("")}</div></div>`;
    const delta = prev ? `<span class="tp-delta">지난 풀이 ${prev.total} → 이번 <b class="${res.total >= prev.total ? "up" : "down"}">${res.total}</b></span>` : "";
    const reviewTabs = `<div class="tp-toolbar"><div class="tp-tabs" role="tablist" aria-label="영역별 해설">${ORDER.map((s) => `<button class="tp-tab" role="tab" aria-selected="${tab === s}" data-rtab="${s}" data-c="${s}">${SEC[s].name}<small>${res.secs[s].n - res.secs[s].c}개 틀림</small></button>`).join("")}</div>
      <button class="tp-filter" aria-pressed="${reviewFilter === "wrong"}" data-act="filter">틀린 문항만</button></div>`;
    $("#app").innerHTML = `<div class="tp-layout"><div class="tp-main">
      <section class="tp-paper tp-result">
        <div class="tp-stage-part">채점 결과 · ${esc(res.title)}</div>
        <div class="tp-score"><strong>${res.total}</strong><span class="of">/ 600 추정</span><span class="tp-grade">${b[1]}<small>${b[2]}</small></span>${delta}</div>
        ${meter}
        <div class="tp-secs">${cards}</div>
        <details class="lab-fold tp-res-more" data-fold="teps-result-detail" data-fold-wide><summary><b>자세한 분석</b><small>영역별 정답률·시간 · 파트·유형별 정답률</small></summary><div class="lab-fold-b">
        ${extrasHTML(res, prev)}
        ${reportHTML(res)}
        </div></details>
        ${coachHTML(res)}
        ${whySumHTML(res)}
        <p class="tp-note">점수는 맞힌 문항과 난이도로 계산한 <b>비공식 추정치</b>입니다. 실제 TEPS는 문항반응이론(IRT)으로 회차마다 환산하므로 실제 점수와 다를 수 있어요.</p>
        <div class="tp-row"><button class="tp-btn" data-act="restart">${IC.redo}다시 풀기</button>${shareHTML(res, b)}<a class="tp-btn ghost" href="index.html">TEPS 홈</a></div>
      </section>
      {{AD_RESULT}}
      ${reviewTabs}
      <div id="paper">${paperHTML(tab, res.ans[tab], "review", null, reviewFilter)}</div>
    </div>
    <aside class="tp-side${Sheet.open ? " open" : ""}" aria-label="정답표"><div class="tp-side-head"><div class="tp-side-title">정답표<small>채점 완료</small></div><div class="tp-side-score">${res.total}<small> / 600</small></div><p class="tp-side-sub">${b[1]} · ${b[2]}</p>${Sheet.toggleHTML()}</div>
      <div class="tp-side-body" id="tp-sheet-body"><div class="tp-side-actions"><div class="tp-legend"><span><i class="sw-ok"></i>초록 테두리 = 정답</span><span><i class="sw-bad"></i>분홍 줄 = 틀린 문항</span></div></div>
      <div class="tp-omr">${omrHTML(res.ans, { reveal: true })}</div></div></aside></div>`;
    const ad = document.getElementById("tp-ad-result");
    $("#app").innerHTML = $("#app").innerHTML.replace("{{AD_RESULT}}", ad ? ad.innerHTML : "");
    if (window.MockRequest) window.MockRequest.mountResult($("#app").querySelector(".tp-result"), "teps", TID);   // [mock-request] 다음 회차 / 모의고사 더 요청하기
  }

  /* ---------- 연습 모드 ---------- */
  function renderPractice() {
    const tools = tab === "L" ? `<label class="tp-tool"><input type="checkbox" id="showtext" ${prac.showText ? "checked" : ""}> 선택지를 글로도 보기 (실제 시험은 소리로만)</label>` : "";
    const tabs = `<div class="tp-toolbar"><div class="tp-tabs" role="tablist" aria-label="영역">${ORDER.map((s) => `<button class="tp-tab" role="tab" aria-selected="${tab === s}" data-tab="${s}" data-c="${s}">${SEC[s].name}<small>${count(s)}</small></button>`).join("")}</div>${tools}</div>`;
    const checked = new Set(prac.checked);
    const right = itemsOf(tab).filter(({ it }) => checked.has(tab + it.n) && prac.ans[tab][it.n] === it.a).length;
    const done = itemsOf(tab).filter(({ it }) => checked.has(tab + it.n)).length;
    examShell(tabs + `<div id="paper">${paperHTML(tab, prac.ans[tab], "practice", checked)}</div>`,
      `<div class="tp-side-title">연습<small>${SEC[tab].name} ${SEC[tab].en}</small></div><div class="tp-clock">${right}<small>/${done}</small></div>
       <p class="tp-side-sub">확인한 문항 중 맞힌 수${tab === "L" ? " · 청해는 듣기 버튼으로 몇 번이든 다시 들을 수 있어요" : ""}</p>`,
      omrHTML(prac.ans, { secs: [tab] }),
      `<button class="tp-btn sm" data-act="prac-reset">${IC.redo}이 영역 초기화</button>`);
  }

  /* ---------- 이벤트 ---------- */
  function setAnswer(sec, n, i) {
    const target = MODE === "practice" ? prac : run;
    if (MODE === "exam") {
      if (run.phase === "listening" && sec !== "L") return;
      if (run.phase === "rc" && sec === "L") return;
      if (!["listening", "rc"].includes(run.phase)) return;
    } else if (prac.checked.includes(sec + n)) return;
    const a = target.ans[sec];
    C.toggleAnswer(a, n, i);
    if (a[n] === i && struck(sec, n).includes(i)) setStrike(sec, n, i, false);   // [teps-review] 지운 선택지를 고르면 지운 표시를 푼다
    MODE === "practice" ? store(PRAC_KEY, prac) : saveRun();
    C.syncPick(sec, n, a[n]);
    if (MODE === "practice") { const c = document.querySelector(`[data-check="${sec}:${n}"]`); if (c) c.disabled = a[n] === undefined; }
    if (MODE === "exam" && run.phase === "rc") {
      const t = document.querySelector(`[data-tab="${sec}"] small`); if (t) t.textContent = `${Object.keys(a).length}/${count(sec)}`;
    }
    const oh = document.querySelector(`#omr .tp-omr-sec[data-c="${sec}"] h3 b`);
    if (oh) oh.textContent = `${Object.keys(a).length}/${count(sec)}`;
    updateCount();
    armed = false;
    const sb = $("#btn-submit"); if (sb) { sb.textContent = "제출하고 채점"; sb.classList.remove("armed"); }
  }

  document.addEventListener("click", (ev) => {
    const b = ev.target.closest("button,[data-act]");
    if (!b) return;
    /* [teps-review] */
    if (b.dataset.strike) { const [s, n, i] = b.dataset.strike.split(":"); toggleStrike(s, +n, +i); return; }
    if (b.dataset.why) {
      const [s, n, c] = b.dataset.why.split(":");
      const cur = new Set(whyOf(s, +n).c); cur.has(c) ? cur.delete(c) : cur.add(c);
      whySet(s, +n, { c: CAUSES.map((x) => x.id).filter((x) => cur.has(x)) });
      b.setAttribute("aria-pressed", cur.has(c));
      const sum = document.getElementById("tr-why-sum"); if (sum && run && run.result) sum.innerHTML = whySumInner(run.result);
      return;
    }
    /* [/teps-review] */
    if (b.dataset.pick) { const [s, n, i] = b.dataset.pick.split(":"); setAnswer(s, +n, +i); return; }
    if (b.dataset.play) { clipAudio.src = BASE + b.dataset.play; clipAudio.play().catch(() => {}); return; }
    if (b.dataset.check) {
      const [s, n] = b.dataset.check.split(":");
      if (!prac.checked.includes(s + n)) prac.checked.push(s + n);
      if (prac.sx) { delete prac.sx[s + n]; if (!Object.keys(prac.sx).length) delete prac.sx; }   // [teps-review]
      store(PRAC_KEY, prac);
      const box = document.getElementById(`q-${s}-${n}`);
      const found = itemsOf(s).find(({ it }) => it.n === +n);
      if (box && found) box.outerHTML = itemHTML(s, found.part, found.it, found.set, prac.ans[s], "practice", true);
      return;
    }
    if (b.dataset.goto) {
      const [s, n] = b.dataset.goto.split(":");
      if (Sheet.open && matchMedia("(max-width: 899px)").matches) Sheet.close();
      if (MODE === "exam" && run.phase === "rc" && s !== tab && s !== "L") { tab = s; trackTime(s); renderRC(); }
      else if (MODE === "practice" && s !== tab) { tab = s; renderPractice(); }
      else if (MODE === "exam" && run.phase === "done" && s !== tab) { tab = s; renderResult(run.result); }
      const el = document.getElementById(`q-${s}-${n}`); if (el) el.scrollIntoView({ block: "start", behavior: "smooth" });
      return;
    }
    if (b.dataset.tab) { tab = b.dataset.tab; if (MODE === "exam" && run.phase === "rc") trackTime(tab); MODE === "practice" ? renderPractice() : renderRC(); window.scrollTo({ top: 0 }); return; }
    if (b.dataset.rtab) { tab = b.dataset.rtab; renderResult(run.result); return; }
    const act = b.dataset.act;
    if (act === "soundcheck") { const first = playlist()[0]; clipAudio.src = BASE + first.src; clipAudio.currentTime = 0; clipAudio.play().catch(() => {}); setTimeout(() => clipAudio.pause(), 6000); }
    else if (act === "start") { clipAudio.pause(); run = newRun(); startListening(); }
    else if (act === "resume") { clipAudio.pause(); if (run.phase === "rc") { run.ttSec = null; if (!["V", "G", "R"].includes(tab)) tab = "V"; trackTime(tab); } run.phase === "listening" ? startListening() : run.phase === "break" ? endListening() : renderRC(); }
    else if (act === "restart") { lcAudio.pause(); coachStop(); lcFlush(null); run = newRun(); saveRun(); tab = "V"; renderIntro(); window.scrollTo({ top: 0 }); }
    else if (act === "replay-stuck") { lcAudio.play().catch(() => {}); }
    else if (act === "start-rc") startRC();
    else if (act === "submit") {
      const left = unanswered();
      if (left > 0 && !armed) { armed = true; b.textContent = `미응답 ${left}개 · 한 번 더 누르면 제출`; b.classList.add("armed"); return; }
      submit();
    }
    else if (act === "sheet") Sheet.toggle(b);
    else if (act === "filter") { reviewFilter = reviewFilter === "wrong" ? "all" : "wrong"; renderResult(run.result); }
    else if (act === "prac-reset") {
      prac.ans[tab] = {}; prac.checked = prac.checked.filter((k) => !k.startsWith(tab));
      if (prac.sx) { for (const k of Object.keys(prac.sx)) if (k.startsWith(tab)) delete prac.sx[k]; if (!Object.keys(prac.sx).length) delete prac.sx; }   // [teps-review]
      store(PRAC_KEY, prac); renderPractice();
    }
  });
  let memoT = 0;
  const memoSave = (el) => { const [s, n] = el.dataset.whyMemo.split(":"); whySet(s, +n, { m: el.value }); };
  document.addEventListener("input", (ev) => {
    if (ev.target.id === "vol") { lcAudio.volume = clipAudio.volume = +ev.target.value; }
    if (ev.target.dataset && ev.target.dataset.whyMemo) { const el = ev.target; clearTimeout(memoT); memoT = setTimeout(() => memoSave(el), 400); }   // [teps-review]
  });
  document.addEventListener("change", (ev) => {
    if (ev.target.id === "showtext") { prac.showText = ev.target.checked; store(PRAC_KEY, prac); renderPractice(); }
    /* [teps-review] */
    if (ev.target.dataset && ev.target.dataset.whyMemo) { clearTimeout(memoT); memoSave(ev.target); }
    if (ev.target.matches && ev.target.matches("[data-pace-toggle]")) {
      store(PACE_KEY, { on: ev.target.checked });
      const el = document.getElementById("tr-pace"); if (el) { el.hidden = !ev.target.checked; paintPace(); }
    }
  });
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && Sheet.open) Sheet.close();
    // [teps-review] 선택지에 초점이 있을 때 X = 지우기(고르기는 그대로 Enter·Space)
    if ((ev.key === "x" || ev.key === "X" || ev.code === "KeyX") && !ev.ctrlKey && !ev.metaKey && !ev.altKey && !ev.repeat) {
      const o = optOf(document.activeElement);
      if (o) { ev.preventDefault(); toggleStrike(o.s, o.n, o.i); }
    }
  });
  window.addEventListener("beforeunload", (e) => {
    if (MODE === "exam" && run && ["listening", "rc"].includes(run.phase)) { e.preventDefault(); e.returnValue = ""; }
  });

  // 우클릭 사전으로 찾아본 단어를 풀이 기록에 남긴다(약점 분석용)
  C.trackLookups(() => (MODE === "practice" ? prac : run), () => (MODE === "practice" ? store(PRAC_KEY, prac) : saveRun()));

  /* ---------- 시작 ---------- */
  bindStrikeGestures($("#app"));   // [teps-review]
  async function boot() {
    try {
      const [t, m] = await Promise.all([
        fetch(BASE + TID + ".json", { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }),
        fetch(BASE + "audio/" + TID + "/manifest.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : { files: {} })).catch(() => ({ files: {} })),
      ]);
      T = t; MANI = m;
    } catch (e) {
      $("#app").innerHTML = `<div class="tp-stage"><b>시험 데이터를 불러오지 못했어요.</b><p class="tp-hint">인터넷 연결을 확인하거나 잠시 후 다시 열어 주세요.</p></div>`;
      return;
    }
    document.title = `${T.title} · ${MODE === "exam" ? "실전" : "연습"} — 모의고사랩`;
    const h = $("#tp-title"); if (h) h.textContent = T.title + (MODE === "exam" ? " · 실전 모드" : " · 영역 연습");
    if (MODE === "practice") {
      prac = load(PRAC_KEY) || { ans: { L: {}, V: {}, G: {}, R: {} }, checked: [], showText: false };
      renderPractice();
      // 통합 오답(내 학습)에서 온 경우: &q=<번호>로 그 문항까지 내려간다
      const q = +qs.get("q");
      if (q) { const el = document.getElementById(`q-${tab}-${q}`); if (el) el.scrollIntoView({ block: "start" }); }
    } else {
      run = load(RUN_KEY) || newRun();
      if (run.phase === "done" && run.result) { tab = "L"; renderResult(run.result); }
      else if (run.phase === "rc" && rcLeft() > 0) renderIntro();
      else if (run.phase === "rc") submit();
      else renderIntro();
    }
  }
  boot();
})();
