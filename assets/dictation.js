/* TEPS 청해 받아쓰기·쉐도잉 트레이너 (teps/dictation.html)
   데이터: teps/data/dictation.json (tools/teps_clips.py data) · 음성: teps/data/audio/clips/tN/<문항>_<k>.mp3
   - 모드: 빈칸 받아쓰기(어려운 내용어부터 결정적으로 빈칸) · 전체 받아쓰기(대소문자·문장부호·축약형·철자 한 글자 관대 채점)
           · 쉐도잉(듣기 → 길이에 비례한 따라 말하기 쉼 → 반복) · 연속 듣기(문항·파트·회차 재생 목록, 손 안 대고)
   - 배속 0.8–1.5, 반복 횟수, 단축키, 진도는 localStorage "mocklab-dictation-v1"(실패해도 화면은 동작)
   - 음성은 사용자가 누르기 전에는 절대 재생하지 않는다(자동 재생 없음). 대본·해석은 시도한 뒤에만 보인다. */
(() => {
  "use strict";
  const app = document.getElementById("dt-app");
  if (!app) return;
  const KEY = "mocklab-dictation-v1";
  const DATA = app.dataset.src || "data/dictation.json";
  const BASE = new URL(DATA, location.href);
  const RATES = [0.8, 0.9, 1, 1.1, 1.2, 1.5];
  const REPS = [1, 2, 3, 5];
  const GAPS = [1, 2, 3];
  const LEVELS = { easy: ["쉬움", 0.12, 1], mid: ["보통", 0.22, 1], hard: ["어려움", 0.38, 2] };
  const MODES = [["blank", "빈칸 받아쓰기"], ["full", "전체 받아쓰기"], ["shadow", "쉐도잉"], ["play", "연속 듣기"]];
  const PARTS = { 1: "한 문장 듣고 응답", 2: "짧은 대화", 3: "긴 대화", 4: "담화", 5: "긴 담화" };
  const ACC = { US: "미국", UK: "영국", AU: "호주" };
  const SCOPES = [["item", "이 문항"], ["part", "이 파트"], ["test", "이 회차"]];
  const TOK = /[A-Za-z0-9]+(?:['’][A-Za-z]+)*/g;   // tools/teps_clips.py TOK와 같아야 함
  const $ = (s, el = app) => el.querySelector(s);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const IC = {
    play: '<svg class="tp-ic" viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3v10l8-5z" fill="currentColor"/></svg>',
    stop: '<svg class="tp-ic" viewBox="0 0 16 16" aria-hidden="true"><rect x="4" y="4" width="8" height="8" rx="1" fill="currentColor"/></svg>',
    pause: '<svg class="tp-ic" viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3h2v10H5zM9 3h2v10H9z" fill="currentColor"/></svg>',
    prev: '<svg class="tp-ic" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 3h1.6v10H4zM13 3v10L6 8z" fill="currentColor"/></svg>',
    next: '<svg class="tp-ic" viewBox="0 0 16 16" aria-hidden="true"><path d="M10.4 3H12v10h-1.6zM3 3v10l7-5z" fill="currentColor"/></svg>',
    ok: '<svg class="tp-ic" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m3.5 8.5 3 3 6-7"/></svg>',
    mic: '<svg class="tp-ic" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="6" y="2" width="4" height="8" rx="2"/><path d="M3.5 8a4.5 4.5 0 0 0 9 0M8 12.5V14"/></svg>',
  };

  /* ---------------- 저장 ---------------- */
  const DEF = { tid: "t1", part: 1, item: "", mode: "blank", rate: 1, reps: 1, lv: "mid", gap: 1, scope: "part", loop: false, showText: false, hideWarn: {} };
  function load() {
    let s = null;
    try { s = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { s = null; }
    if (!s || typeof s !== "object") s = {};
    s.set = Object.assign({}, DEF, s.set && typeof s.set === "object" ? s.set : {});
    if (!s.seg || typeof s.seg !== "object") s.seg = {};
    return s;
  }
  const S = load();
  const ST = S.set;
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
  function rec(k, field, val, max = true) {
    const r = S.seg[k] || (S.seg[k] = {});
    r[field] = max && typeof val === "number" ? Math.max(r[field] || 0, val) : val;
    r.at = Date.now();
    save();
  }
  function taken(tid) {
    try {
      const t = JSON.parse(localStorage.getItem("mocklab-teps-v1") || "null");
      const h = t && Array.isArray(t.history) ? t.history : [];
      return h.some((x) => x && x.id === tid);
    } catch (e) { return false; }
  }

  /* ---------------- 채점 (관대한 비교) ---------------- */
  const ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
  const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
  function n2w(n) {
    if (n < 20) return ONES[n];
    if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? " " + ONES[n % 10] : "");
    if (n < 1000) return ONES[Math.floor(n / 100)] + " hundred" + (n % 100 ? " " + n2w(n % 100) : "");
    if (n >= 1100 && n < 2000 && n % 100) return n2w(Math.floor(n / 100)) + " " + n2w(n % 100);
    if (n < 1e6) return n2w(Math.floor(n / 1000)) + " thousand" + (n % 1000 ? " " + n2w(n % 1000) : "");
    return String(n);
  }
  const BRIT = { colour: "color", colours: "colors", favour: "favor", favourite: "favorite", honour: "honor", labour: "labor", neighbour: "neighbor",
    neighbours: "neighbors", behaviour: "behavior", centre: "center", centres: "centers", theatre: "theater", metre: "meter", metres: "meters",
    organise: "organize", organised: "organized", organising: "organizing", realise: "realize", realised: "realized", recognise: "recognize",
    apologise: "apologize", travelled: "traveled", travelling: "traveling", cancelled: "canceled", cancelling: "canceling", programme: "program",
    programmes: "programs", cheque: "check", grey: "gray", okay: "ok", catalogue: "catalog", analyse: "analyze", defence: "defense", licence: "license" };
  const CONTR = { "won't": ["will", "not"], "can't": ["can", "not"], cannot: ["can", "not"], "shan't": ["shall", "not"], "ain't": ["is", "not"], "let's": ["let", "us"] };
  const PRON_S = new Set("it he she that what there here who where how when why this everyone everything nobody nothing someone something".split(" "));
  function words(s) {
    s = String(s || "").replace(/[’‘`]/g, "'").toLowerCase()
      .replace(/(\d+):(\d\d)/g, (m, h, mm) => n2w(+h) + (mm === "00" ? "" : " " + (mm[0] === "0" ? "oh " + n2w(+mm) : n2w(+mm))))
      .replace(/\$(\d+)/g, "$1 dollars").replace(/(\d+)%/g, "$1 percent").replace(/(\d),(\d{3})/g, "$1$2")
      .replace(/\d+/g, (m) => " " + n2w(+m) + " ")
      .replace(/[^a-z' ]+/g, " ");
    const out = [];
    s.split(/\s+/).forEach((w) => {
      w = w.replace(/^'+|'+$/g, "");
      if (!w) return;
      if (CONTR[w]) { out.push(...CONTR[w]); return; }
      let m;
      if ((m = w.match(/^(.+)n't$/))) { out.push(m[1] === "ca" ? "can" : m[1] === "wo" ? "will" : m[1], "not"); return; }
      if ((m = w.match(/^(.+)'(re|ve|ll|m|d)$/))) { out.push(m[1], { re: "are", ve: "have", ll: "will", m: "am", d: "'d" }[m[2]]); return; }
      if ((m = w.match(/^(.+)'s$/)) && PRON_S.has(m[1])) { out.push(m[1], "'s"); return; }
      w = w.replace(/'/g, "");
      out.push(BRIT[w] || w);
    });
    return out;
  }
  const ALT = { "'s": ["is", "has"], "'d": ["would", "had"] };
  const eqW = (a, b) => a === b || (ALT[a] && ALT[a].includes(b)) || (ALT[b] && ALT[b].includes(a));
  function lev(a, b) {
    if (Math.abs(a.length - b.length) > 2) return 9;
    let p = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const c = [i];
      for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      p = c;
    }
    return p[b.length];
  }
  // 철자 한두 글자 차이(4글자 이상 1, 8글자 이상 2) = 반만 인정
  const near = (t, u) => t.length >= 4 && !ALT[t] && lev(t, u) <= (t.length >= 8 ? 2 : 1);
  const wscore = (t, u) => (eqW(t, u) ? 1 : near(t, u) ? 0.5 : 0);
  function diff(target, typed) {
    const T = words(target), U = words(typed), m = T.length, n = U.length;
    const D = Array.from({ length: m + 1 }, () => new Float32Array(n + 1));
    for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--) {
      const w = wscore(T[i], U[j]);
      D[i][j] = Math.max(D[i + 1][j], D[i][j + 1], w ? D[i + 1][j + 1] + w : 0);
    }
    const st = new Array(m).fill(0), got = new Array(m).fill(""), extra = [];
    let i = 0, j = 0;
    while (i < m && j < n) {
      const w = wscore(T[i], U[j]);
      if (w && Math.abs(D[i][j] - (D[i + 1][j + 1] + w)) < 1e-4) { st[i] = w; got[i] = U[j]; i++; j++; }
      else if (D[i + 1][j] >= D[i][j + 1]) i++;
      else { extra.push(U[j]); j++; }
    }
    while (j < n) extra.push(U[j++]);
    const sum = st.reduce((a, b) => a + b, 0);
    return { T, st, got, extra, score: m ? sum / Math.max(m, m + extra.length * 0.5) : 0 };
  }
  function blankOk(target, typed) {
    const T = words(target), U = words(typed);
    if (!U.length) return 0;
    if (T.length === U.length && T.every((t, k) => eqW(t, U[k]))) return 1;
    if (T.length === U.length && T.every((t, k) => wscore(t, U[k]) > 0)) return 0.5;
    return 0;
  }

  /* ---------------- 데이터 ---------------- */
  let D = null;
  const byTid = {};
  const tokens = (text) => { const out = []; let m; TOK.lastIndex = 0; while ((m = TOK.exec(text))) out.push([m.index, m.index + m[0].length, m[0]]); return out; };
  function blanksOf(seg) {
    const n = tokens(seg.text).length, [, r, mn] = LEVELS[ST.lv] || LEVELS.mid;
    const k = Math.min(seg.b.length, Math.max(mn, Math.round(n * r)));
    return seg.b.slice(0, k).sort((a, b) => a - b);
  }
  const tObj = () => byTid[ST.tid] || D.tests[0];
  const itemsOf = (tid, part) => (byTid[tid] || D.tests[0]).items.filter((x) => !part || x.part === part);
  const curItem = () => { const its = itemsOf(ST.tid, ST.part); return its.find((x) => x.id === ST.item) || its[0]; };
  const segKey = (seg) => `${ST.tid}/${seg.k}`;
  const srcOf = (seg) => new URL(seg.src, BASE).href;
  const nums = (it) => (it.ns.length > 1 ? `${it.ns[0]}–${it.ns[it.ns.length - 1]}번` : `${it.ns[0]}번`);

  /* ---------------- 오디오 (하나의 Audio, 누를 때만 재생) ---------------- */
  const AU = new Audio();
  AU.preload = "none";
  let runId = 0;            // 진행 중인 재생 흐름(쉐도잉·연속 듣기) 표지 — 바뀌면 멈춘다
  let waitT = 0, waitRes = null;
  const live = (id) => id === runId;
  function stopAll() {
    runId++;
    try { AU.pause(); } catch (e) {}
    clearTimeout(waitT); if (waitRes) { waitRes(false); waitRes = null; }
    app.querySelectorAll(".dt-play.playing").forEach((b) => { b.classList.remove("playing"); b.innerHTML = IC.play; b.setAttribute("aria-label", `구간 ${b.dataset.n} 듣기`); });
    app.querySelectorAll(".dt-seg.is-now").forEach((x) => x.classList.remove("is-now"));
    setBar(null);
    const pb = $("#dt-pl-go"); if (pb) { pb.innerHTML = IC.play + "재생"; pb.classList.remove("on"); }
  }
  function playOnce(seg, id) {
    return new Promise((res) => {
      if (!live(id)) return res(false);
      const src = srcOf(seg);
      const done = (ok) => { AU.onended = AU.onerror = AU.onpause = null; res(ok && live(id)); };
      if (AU.dataset.src !== src) { AU.dataset.src = src; AU.src = src; }
      else { try { AU.currentTime = 0; } catch (e) {} }
      AU.defaultPlaybackRate = ST.rate; AU.playbackRate = ST.rate;
      try { AU.preservesPitch = true; } catch (e) {}
      AU.onended = () => done(true);
      AU.onerror = () => { note("음성을 불러오지 못했어요. 연결을 확인한 뒤 다시 눌러 주세요."); done(false); };
      AU.onpause = () => { if (!AU.ended) done(false); };
      const p = AU.play();
      if (p && p.catch) p.catch(() => done(false));
    });
  }
  function wait(sec, id, label) {
    return new Promise((res) => {
      if (!live(id)) return res(false);
      waitRes = res;
      setBar(label || null, sec);
      waitT = setTimeout(() => { waitRes = null; setBar(null); res(live(id)); }, sec * 1000);
    });
  }
  function setBar(label, sec) {
    const b = $("#dt-wait");
    if (!b) return;
    if (!label) { b.hidden = true; return; }
    b.hidden = false;
    b.querySelector("span").textContent = label;
    const i = b.querySelector("i");
    i.style.transition = "none"; i.style.transform = "scaleX(1)";
    requestAnimationFrame(() => requestAnimationFrame(() => { i.style.transition = `transform ${sec}s linear`; i.style.transform = "scaleX(0)"; }));
  }
  // 따라 말하기 쉼: 클립 길이(배속 반영) × 1.1 + 0.6초
  const shadowGap = (seg) => Math.round(((seg.dur || 2) / ST.rate * 1.1 + 0.6) * 10) / 10;
  function mediaMeta(it, seg) {
    try {
      if (!("mediaSession" in navigator) || typeof MediaMetadata === "undefined") return;
      navigator.mediaSession.metadata = new MediaMetadata({ title: `${tObj().title} · ${nums(it)}`, artist: "모의고사랩 TEPS 청해", album: `Part ${it.part}` });
    } catch (e) {}
  }

  /* ---------------- 화면 ---------------- */
  let att = {};   // 이번 화면의 시도: k → {typed, blanks:[...], res, shown}
  let focusK = "";
  function note(msg) { const n = $("#dt-note"); if (n) { n.textContent = msg; n.hidden = !msg; } }

  function seg2(o, v, lab, extra = "") {
    return `<div class="dt-seg2" role="group" aria-label="${esc(lab)}">${o.map(([k, name]) => `<button type="button" data-${extra || "v"}="${esc(k)}" aria-pressed="${String(k) === String(v)}"${String(k) === String(v) ? ' class="on"' : ""}>${name}</button>`).join("")}</div>`;
  }
  function render() {
    stopAll();
    att = {};
    const t = tObj(), it = curItem();
    ST.item = it.id;
    save();
    const doneIn = (x) => x.segs.filter((s) => S.seg[`${t.id}/${s.k}`]).length;
    let h = `<div class="dt-pick">
      <div class="dt-row"><span class="dt-lab">회차</span>${seg2(D.tests.map((x) => [x.id, x.id.replace("t", "") + "회"]), t.id, "회차", "tid")}</div>
      <div class="dt-row"><span class="dt-lab">파트</span>${seg2([1, 2, 3, 4, 5].map((p) => [p, `Part ${p}`]), ST.part, "파트", "part")}</div>
      <div class="dt-row"><span class="dt-lab">모드</span>${seg2(MODES, ST.mode, "연습 방법", "mode")}</div>
      <div class="dt-row dt-opts">
        <label>배속 <select data-opt="rate">${RATES.map((r) => `<option value="${r}"${r === ST.rate ? " selected" : ""}>${r.toFixed(1)}×</option>`).join("")}</select></label>
        <label>구간 반복 <select data-opt="reps">${REPS.map((r) => `<option value="${r}"${r === ST.reps ? " selected" : ""}>${r}번</option>`).join("")}</select></label>
        ${ST.mode === "blank" ? `<label>빈칸 수 <select data-opt="lv">${Object.entries(LEVELS).map(([k, v]) => `<option value="${k}"${k === ST.lv ? " selected" : ""}>${v[0]}</option>`).join("")}</select></label>` : ""}
        ${ST.mode === "play" ? `<label>범위 <select data-opt="scope">${SCOPES.map(([k, n]) => `<option value="${k}"${k === ST.scope ? " selected" : ""}>${n}</option>`).join("")}</select></label>
          <label>구간 사이 쉼 <select data-opt="gap">${GAPS.map((g) => `<option value="${g}"${g === ST.gap ? " selected" : ""}>${g}초</option>`).join("")}</select></label>
          <label class="dt-chk"><input type="checkbox" data-opt="loop"${ST.loop ? " checked" : ""}> 끝나면 처음부터 다시</label>
          <label class="dt-chk"><input type="checkbox" data-opt="showText"${ST.showText ? " checked" : ""}> 대본 표시</label>` : ""}
      </div>
    </div>`;
    if (!taken(t.id) && !ST.hideWarn[t.id]) {
      h += `<div class="dt-warn" role="note"><p><b>${esc(t.id.replace("t", ""))}회는 아직 풀지 않은 회차예요.</b> 여기서 연습하면 대본을 미리 보게 돼서, 나중에 모의고사 점수가 실력보다 높게 나올 수 있어요. 먼저 풀어 보려면 <a href="test.html?t=${esc(t.id)}">${esc(t.id.replace("t", ""))}회 모의고사</a>로 가세요.</p><button type="button" class="tp-btn sm" data-x="hidewarn">알겠어요, 그래도 연습할게요</button></div>`;
    }
    h += `<ol class="dt-items" aria-label="문항 목록">${itemsOf(t.id, ST.part).map((x) => {
      const d = doneIn(x), n = x.segs.length;
      return `<li><button type="button" data-item="${esc(x.id)}" aria-label="${nums(x)}, ${n}구간 중 ${d}구간 연습함"${x.id === it.id ? ' aria-current="true" class="on"' : ""}><b>${nums(x)}</b><small>${d ? `${d}/${n}` : `${n}구간`}</small>${d === n ? `<i class="dt-done" role="img" aria-label="모두 연습함">${IC.ok}</i>` : ""}</button></li>`;
    }).join("")}</ol>`;
    h += `<p class="dt-note" id="dt-note" role="status" hidden></p>`;
    h += ST.mode === "play" ? playlistHTML(it) : itemHTML(it);
    h += `<div class="dt-wait" id="dt-wait" hidden aria-live="polite"><span></span><i></i></div>`;
    app.innerHTML = h;
    const strip = $(".dt-items"), on = strip && strip.querySelector(".on");
    if (on && strip.scrollWidth > strip.clientWidth) strip.scrollLeft = Math.max(0, on.offsetLeft - strip.offsetLeft - (strip.clientWidth - on.offsetWidth) / 2);
    updateStats();
  }
  function itemHTML(it) {
    const mode = ST.mode;
    const guide = { blank: "듣고 빈칸에 들어갈 단어를 적으세요. 칸에서 Enter를 누르면 다음 칸으로, 마지막 칸이면 채점해요.",
      full: "들리는 문장을 통째로 적으세요. 대소문자·문장부호는 보지 않고, 축약형(it's = it is)과 영국식 철자도 정답으로 인정해요. 한두 글자 틀린 단어는 반만 인정해요.",
      shadow: "‘쉐도잉 시작’을 누르면 한 구간씩 들려주고, 그보다 조금 길게 쉬어요. 쉬는 동안 소리 내어 따라 말하세요. 대본은 구간을 한 번 들으면 저절로 보여요." }[mode];
    let h = `<section class="dt-item" aria-labelledby="dt-ih">
      <header class="dt-ih"><div><div class="tp-eyebrow">${esc(tObj().title)} · Part ${it.part} ${esc(PARTS[it.part])}</div>
        <h2 id="dt-ih">${nums(it)} <small>${esc(it.type)} · ${esc(ACC[it.accent] || it.accent)} 발음 · ${it.segs.length}구간</small></h2>
        ${it.context ? `<p class="dt-ctx" lang="en">${esc(it.context)}</p>` : ""}</div>
        <div class="dt-ih-act">
          <button type="button" class="tp-btn sm" data-x="all">${IC.play}전체 듣기</button>
          ${mode === "shadow" ? `<button type="button" class="tp-btn sm primary" data-x="shadow">${IC.mic}쉐도잉 시작</button>` : ""}
        </div></header>
      <p class="tp-hint dt-guide">${guide}</p>
      <ol class="dt-segs">${it.segs.map((s, i) => segHTML(it, s, i)).join("")}</ol>
      <div class="dt-foot">${navBtns(it)}</div>
    </section>`;
    return h;
  }
  function navBtns(it) {
    const its = itemsOf(ST.tid, ST.part), i = its.indexOf(it);
    return `<button type="button" class="tp-btn ghost sm" data-x="prev"${i <= 0 && ST.part === 1 ? " disabled" : ""}>← 이전 문항</button>
      <button type="button" class="tp-btn sm" data-x="next">다음 문항 →</button>`;
  }
  function segHTML(it, s, i) {
    const a = att[s.k] || {}, r = S.seg[segKey(s)] || {};
    const best = ST.mode === "blank" ? r.bl : ST.mode === "full" ? r.fu : null;
    let h = `<li class="dt-seg${a.res || a.shown ? " is-done" : ""}" data-k="${esc(s.k)}">
      <div class="dt-seg-h"><button type="button" class="dt-play" data-x="play" data-n="${i + 1}" aria-label="구간 ${i + 1} 듣기">${IC.play}</button>
        <span class="dt-spk dt-spk-${esc(s.spk)}">${s.spk === "W" ? "여" : s.spk === "M" ? "남" : esc(s.spk)}</span>
        <span class="dt-no">${i + 1}/${it.segs.length}</span>
        ${best != null ? `<span class="dt-best">최고 ${Math.round(best * 100)}%</span>` : ST.mode === "shadow" && r.sh ? `<span class="dt-best">따라 말하기 ${r.sh}번</span>` : ""}</div>`;
    if (ST.mode === "blank") {
      const bl = blanksOf(s), tk = tokens(s.text);
      let p = 0, txt = "";
      bl.forEach((ti, bi) => {
        const [st, en, w] = tk[ti];
        txt += esc(s.text.slice(p, st));
        const v = (a.blanks || [])[bi] || "";
        const ok = a.res ? a.res.marks[bi] : null;
        txt += `<input class="dt-blank${ok === 1 ? " ok" : ok === 0.5 ? " near" : ok === 0 ? " bad" : ""}" data-bi="${bi}" value="${esc(v)}" style="--w:${Math.max(3, w.length) + 1}ch" aria-label="구간 ${i + 1}, 빈칸 ${bi + 1}" autocapitalize="off" autocomplete="off" autocorrect="off" spellcheck="false" lang="en"${a.res ? " readonly" : ""}>`;
        if (a.res && ok !== 1) txt += `<span class="dt-fix" lang="en">${esc(w)}</span>`;
        p = en;
      });
      txt += esc(s.text.slice(p));
      h += `<p class="dt-cloze" lang="en">${txt}</p>`;
      if (!a.res) h += `<div class="dt-act"><button type="button" class="tp-btn sm primary" data-x="check">채점</button><button type="button" class="tp-btn sm ghost" data-x="reveal">정답 보기</button></div>`;
    } else if (ST.mode === "full") {
      h += `<label class="lab-sr" for="dt-in-${esc(s.k)}">구간 ${i + 1} 받아쓰기</label>
        <textarea class="dt-in" id="dt-in-${esc(s.k)}" rows="2" lang="en" placeholder="들리는 대로 적어 보세요" autocapitalize="off" autocomplete="off" autocorrect="off" spellcheck="false"${a.res ? " readonly" : ""}>${esc(a.typed || "")}</textarea>`;
      if (!a.res) h += `<div class="dt-act"><button type="button" class="tp-btn sm primary" data-x="check">채점</button><button type="button" class="tp-btn sm ghost" data-x="reveal">정답 보기</button></div>`;
    } else if (!a.shown) {
      h += `<div class="dt-act"><button type="button" class="tp-btn sm ghost" data-x="reveal">대본 보기</button></div>`;
    }
    if (a.res || a.shown) h += resHTML(s, a);
    return h + `</li>`;
  }
  function resHTML(s, a) {
    let h = `<div class="dt-res" role="status">`;
    const R = a.res;
    if (R && R.kind === "blank") {
      const n = R.marks.length, sc = R.score;
      h += `<p class="dt-score"><b>${Math.round(sc * 100)}%</b> 빈칸 ${n}개 중 ${R.marks.filter((x) => x === 1).length}개 맞힘${R.marks.some((x) => x === 0.5) ? ` · 철자 거의 맞음 ${R.marks.filter((x) => x === 0.5).length}개` : ""}</p>`;
    } else if (R && R.kind === "full") {
      const d = R.d;
      h += `<p class="dt-score"><b>${Math.round(d.score * 100)}%</b> 단어 ${d.T.length}개 중 ${d.st.filter((x) => x === 1).length}개 맞힘${d.st.some((x) => x === 0.5) ? ` · 철자 거의 맞음 ${d.st.filter((x) => x === 0.5).length}개` : ""}${d.extra.length ? ` · 대본에 없는 단어 <s lang="en">${esc(d.extra.slice(0, 6).join(" "))}</s>` : ""}</p>`;
      h += `<p class="dt-diff" lang="en" aria-label="단어별 비교">${d.T.map((w, k) => d.st[k] === 1 ? `<span class="hit">${esc(w)}</span>` : d.st[k] === 0.5 ? `<span class="near" title="내가 쓴 말: ${esc(d.got[k])}">${esc(w)}<small>${esc(d.got[k])}</small></span>` : `<span class="miss">${esc(w)}</span>`).join(" ")}</p>`;
    }
    h += `<p class="dt-text" lang="en">${esc(s.text)}</p>`;
    if (s.ko) h += `<p class="dt-ko">${esc(s.ko)}</p>`;
    const gl = glossOf(s);
    if (gl) h += `<p class="dt-gl">${gl}</p>`;
    return h + `</div>`;
  }
  function glossOf(s) {
    const L = window.MocklabLookup;
    if (!L || !L.resolve) return "";
    const tk = tokens(s.text), out = [];
    for (const ti of s.b.slice(0, 3)) {
      const r = L.resolve(tk[ti][2]);
      if (r && r.e) out.push(`<span><b lang="en">${esc(tk[ti][2])}</b> ${esc(String(r.e[1] || "").split(/[;,]/)[0])}</span>`);
    }
    return out.join("");
  }
  function playlistHTML(it) {
    const q = queue();
    return `<section class="dt-pl" aria-labelledby="dt-plh">
      <header class="dt-ih"><div><div class="tp-eyebrow">${esc(tObj().title)} · ${ST.scope === "test" ? "청해 전체" : ST.scope === "part" ? `Part ${ST.part} ${esc(PARTS[ST.part])}` : nums(it)}</div>
        <h2 id="dt-plh">연속 듣기 <small>${q.length}구간 · 약 ${Math.max(1, Math.round(q.reduce((a, x) => a + (x.s.dur / ST.rate + ST.gap) * ST.reps, 0) / 60))}분</small></h2></div></header>
      <p class="tp-hint dt-guide">한 번 누르면 구간을 차례로 ${ST.reps > 1 ? `${ST.reps}번씩 ` : ""}이어 들려줘요. 화면을 보지 않고 들어도 돼요. 대본은 ‘대본 표시’를 켜야 보여요.</p>
      <div class="dt-pl-now" id="dt-pl-now"><p class="dt-pl-pos">재생 전</p><p class="dt-pl-txt" lang="en" hidden></p><p class="dt-pl-ko" hidden></p></div>
      <div class="dt-pl-ctl">
        <button type="button" class="tp-btn sm" data-x="plprev" aria-label="이전 구간">${IC.prev}</button>
        <button type="button" class="tp-btn primary" id="dt-pl-go" data-x="plgo">${IC.play}재생</button>
        <button type="button" class="tp-btn sm" data-x="plnext" aria-label="다음 구간">${IC.next}</button>
      </div>
      <div class="dt-pl-bar" aria-hidden="true"><i id="dt-pl-prog"></i></div>
    </section>`;
  }
  function queue() {
    const t = tObj(), it = curItem();
    const its = ST.scope === "item" ? [it] : ST.scope === "part" ? itemsOf(t.id, ST.part) : t.items;
    return its.flatMap((x) => x.segs.map((s) => ({ it: x, s })));
  }
  function updateStats() {
    const all = D.tests.reduce((a, t) => a + t.items.reduce((b, x) => b + x.segs.length, 0), 0);
    const done = Object.keys(S.seg).length;
    document.querySelectorAll("[data-dt-n]").forEach((el) => {
      const k = el.dataset.dtN;
      el.textContent = k === "segs" ? all.toLocaleString() : k === "done" ? done.toLocaleString() : k === "items" ? D.tests.reduce((a, t) => a + t.items.reduce((b, x) => b + x.ns.length, 0), 0) : k === "tests" ? D.tests.length : "";
    });
  }

  /* ---------------- 동작 ---------------- */
  const segOf = (k) => curItem().segs.find((s) => s.k === k);
  function rerenderSeg(k) {
    const it = curItem(), i = it.segs.findIndex((s) => s.k === k), li = app.querySelector(`.dt-seg[data-k="${CSS.escape(k)}"]`);
    if (!li || i < 0) return;
    li.outerHTML = segHTML(it, it.segs[i], i);
  }
  async function playSeg(k, btn) {
    const s = segOf(k);
    if (!s) return;
    if (btn && btn.classList.contains("playing")) { stopAll(); return; }
    stopAll();
    const id = runId;
    const b = btn || app.querySelector(`.dt-seg[data-k="${CSS.escape(k)}"] .dt-play`);
    if (b) { b.classList.add("playing"); b.innerHTML = IC.stop; b.setAttribute("aria-label", `구간 ${b.dataset.n} 멈춤`); }
    mediaMeta(curItem(), s);
    for (let r = 0; r < ST.reps; r++) {
      if (!(await playOnce(s, id))) break;
      if (r < ST.reps - 1 && !(await wait(0.7, id))) break;
    }
    if (live(id)) stopAll();
  }
  async function playAll() {
    stopAll();
    const id = runId, it = curItem();
    for (const s of it.segs) {
      const li = app.querySelector(`.dt-seg[data-k="${CSS.escape(s.k)}"]`);
      app.querySelectorAll(".dt-seg.is-now").forEach((x) => x.classList.remove("is-now"));
      if (li) li.classList.add("is-now");
      if (!(await playOnce(s, id))) break;
      if (!(await wait(0.6, id))) break;
    }
    if (live(id)) stopAll();
  }
  async function shadowRun(fromK) {
    stopAll();
    const id = runId, it = curItem();
    let i = Math.max(0, it.segs.findIndex((s) => s.k === fromK));
    for (; i < it.segs.length; i++) {
      const s = it.segs[i];
      const li = () => app.querySelector(`.dt-seg[data-k="${CSS.escape(s.k)}"]`);
      for (let r = 0; r < ST.reps; r++) {
        app.querySelectorAll(".dt-seg.is-now").forEach((x) => x.classList.remove("is-now"));
        if (li()) { li().classList.add("is-now"); li().scrollIntoView({ block: "nearest", behavior: "smooth" }); }
        if (!(await playOnce(s, id))) return;
        if (!(att[s.k] && att[s.k].shown)) { att[s.k] = Object.assign(att[s.k] || {}, { shown: true }); rerenderSeg(s.k); if (li()) li().classList.add("is-now"); }
        if (!(await wait(shadowGap(s), id, `따라 말하세요 (구간 ${i + 1}/${it.segs.length}${ST.reps > 1 ? ` · 반복 ${r + 1}/${ST.reps}` : ""})`))) return;
        const rr = S.seg[segKey(s)] || {};
        rec(segKey(s), "sh", (rr.sh || 0) + 1, false);
      }
      rerenderSeg(s.k);
    }
    if (live(id)) { stopAll(); note("쉐도잉을 한 번 끝냈어요. 배속을 올리거나 반복 횟수를 늘려 다시 해 보세요."); refreshList(); }
  }
  let plPos = 0;
  async function plRun() {
    const q = queue();
    if (!q.length) return;
    stopAll();
    const id = runId, go = $("#dt-pl-go");
    if (go) { go.innerHTML = IC.pause + "멈춤"; go.classList.add("on"); }
    if (plPos >= q.length) plPos = 0;
    while (live(id)) {
      const { it, s } = q[plPos];
      plShow(q, it, s);
      mediaMeta(it, s);
      for (let r = 0; r < ST.reps && live(id); r++) {
        if (!(await playOnce(s, id))) return;
        if (!(await wait(ST.gap, id))) return;
      }
      rec(`${ST.tid}/${s.k}`, "pl", 1);
      plPos++;
      if (plPos >= q.length) {
        if (!ST.loop) { plPos = 0; stopAll(); plShow(q, null, null, "끝까지 들었어요"); return; }
        plPos = 0;
      }
    }
  }
  function plShow(q, it, s, msg) {
    const box = $("#dt-pl-now");
    if (!box) return;
    box.querySelector(".dt-pl-pos").textContent = msg || `${nums(it)} · ${it.segs.indexOf(s) + 1}/${it.segs.length}구간 — 전체 ${plPos + 1}/${q.length}`;
    const tx = box.querySelector(".dt-pl-txt"), ko = box.querySelector(".dt-pl-ko");
    tx.hidden = ko.hidden = !(ST.showText && s);
    if (s) { tx.textContent = s.text; ko.textContent = s.ko || ""; }
    const pg = $("#dt-pl-prog");
    if (pg) pg.style.transform = `scaleX(${q.length ? (msg ? 1 : (plPos + 1) / q.length) : 0})`;
  }
  function check(k) {
    const s = segOf(k), li = app.querySelector(`.dt-seg[data-k="${CSS.escape(k)}"]`);
    if (!s || !li) return;
    const a = att[k] || (att[k] = {});
    if (ST.mode === "blank") {
      const ins = [...li.querySelectorAll(".dt-blank")];
      a.blanks = ins.map((x) => x.value);
      if (!a.blanks.some((v) => v.trim())) { if (ins[0]) ins[0].focus(); return; }
      const tk = tokens(s.text), bl = blanksOf(s);
      const marks = bl.map((ti, bi) => blankOk(tk[ti][2], a.blanks[bi]));
      a.res = { kind: "blank", marks, score: marks.reduce((x, y) => x + y, 0) / (marks.length || 1) };
      rec(segKey(s), "bl", a.res.score);
    } else {
      const ta = li.querySelector(".dt-in");
      a.typed = ta ? ta.value : "";
      if (!a.typed.trim()) { if (ta) ta.focus(); return; }
      a.res = { kind: "full", d: diff(s.text, a.typed) };
      rec(segKey(s), "fu", a.res.d.score);
    }
    stopAll();
    rerenderSeg(k);
    refreshList();
    focusNext(k);
  }
  function reveal(k) {
    const s = segOf(k);
    const li = app.querySelector(`.dt-seg[data-k="${CSS.escape(k)}"]`);
    const a = att[k] || (att[k] = {});
    if (li) { a.blanks = [...li.querySelectorAll(".dt-blank")].map((x) => x.value); const ta = li.querySelector(".dt-in"); if (ta) a.typed = ta.value; }
    a.shown = true;
    if (ST.mode === "blank" && !a.res) { const bl = blanksOf(s); a.res = { kind: "blank", marks: bl.map(() => 0), score: 0, gaveUp: true }; }
    rec(segKey(s), "seen", 1);
    rerenderSeg(k);
    refreshList();
  }
  function focusNext(k) {
    const it = curItem(), i = it.segs.findIndex((s) => s.k === k), nx = it.segs[i + 1];
    if (!nx) { note("마지막 구간이에요. ‘다음 문항’(단축키 N)으로 넘어가세요."); return; }
    focusSeg(nx.k);
  }
  function focusSeg(k) {
    focusK = k;
    const li = app.querySelector(`.dt-seg[data-k="${CSS.escape(k)}"]`);
    if (!li) return;
    const f = li.querySelector(".dt-blank:not([readonly]), .dt-in:not([readonly])") || li.querySelector(".dt-play");
    if (f) f.focus({ preventScroll: true });
    const r = li.getBoundingClientRect();
    if (r.bottom > innerHeight - 80 || r.top < 80) li.scrollIntoView({ block: "center", behavior: "smooth" });
  }
  function refreshList() {
    const t = tObj();
    app.querySelectorAll(".dt-items [data-item]").forEach((b) => {
      const x = t.items.find((y) => y.id === b.dataset.item);
      if (!x) return;
      const d = x.segs.filter((s) => S.seg[`${t.id}/${s.k}`]).length, n = x.segs.length;
      b.querySelector("small").textContent = d ? `${d}/${n}` : `${n}구간`;
      b.setAttribute("aria-label", `${nums(x)}, ${n}구간 중 ${d}구간 연습함`);
      if (d === n && !b.querySelector(".dt-done")) b.insertAdjacentHTML("beforeend", `<i class="dt-done" role="img" aria-label="모두 연습함">${IC.ok}</i>`);
    });
    updateStats();
  }
  function go(dir) {
    const t = tObj(), its = itemsOf(t.id, ST.part), i = its.indexOf(curItem());
    if (dir > 0 && i < its.length - 1) ST.item = its[i + 1].id;
    else if (dir > 0 && ST.part < 5) { ST.part++; ST.item = itemsOf(t.id, ST.part)[0].id; }
    else if (dir < 0 && i > 0) ST.item = its[i - 1].id;
    else if (dir < 0 && ST.part > 1) { ST.part--; const p = itemsOf(t.id, ST.part); ST.item = p[p.length - 1].id; }
    else return;
    plPos = 0;
    setHash(); render();
    const f = app.querySelector(".dt-item, .dt-pl");
    if (f) f.scrollIntoView({ block: "start", behavior: "smooth" });
  }
  function setHash() { try { history.replaceState(null, "", `#/${ST.tid}/${ST.item}`); } catch (e) {} }
  function readHash() {
    const m = location.hash.match(/^#\/(t\d)(?:\/(L\d\d|p[1-5]))?/);
    if (!m || !byTid[m[1]]) return;
    ST.tid = m[1];
    if (m[2] && m[2][0] === "p") { ST.part = +m[2][1]; ST.item = ""; }
    else if (m[2]) { const x = byTid[m[1]].items.find((y) => y.id === m[2]); if (x) { ST.part = x.part; ST.item = x.id; } }
  }

  app.addEventListener("click", (ev) => {
    const b = ev.target.closest("button");
    if (!b || !app.contains(b)) return;
    const li = b.closest(".dt-seg"), k = li && li.dataset.k;
    if (k) focusK = k;
    if (b.dataset.tid) { ST.tid = b.dataset.tid; ST.item = ""; plPos = 0; setHash(); return render(); }
    if (b.dataset.part) { ST.part = +b.dataset.part; ST.item = ""; plPos = 0; setHash(); return render(); }
    if (b.dataset.mode) { ST.mode = b.dataset.mode; return render(); }
    if (b.dataset.item) { ST.item = b.dataset.item; plPos = 0; setHash(); return render(); }
    const x = b.dataset.x;
    if (x === "play") playSeg(k, b);
    else if (x === "check") check(k);
    else if (x === "reveal") reveal(k);
    else if (x === "all") playAll();
    else if (x === "shadow") shadowRun(focusK && segOf(focusK) && !(att[focusK] && att[focusK].shown) ? focusK : curItem().segs[0].k);
    else if (x === "next") go(1);
    else if (x === "prev") go(-1);
    else if (x === "hidewarn") { ST.hideWarn[ST.tid] = true; save(); b.closest(".dt-warn").remove(); }
    else if (x === "plgo") { if (b.classList.contains("on")) stopAll(); else plRun(); }
    else if (x === "plnext" || x === "plprev") {
      const q = queue(), wasOn = $("#dt-pl-go") && $("#dt-pl-go").classList.contains("on");
      plPos = Math.min(q.length - 1, Math.max(0, plPos + (x === "plnext" ? 1 : -1)));
      stopAll();
      if (wasOn) plRun(); else plShow(q, q[plPos].it, q[plPos].s);
    }
  });
  app.addEventListener("change", (ev) => {
    const el = ev.target.closest("[data-opt]");
    if (!el) return;
    const o = el.dataset.opt;
    ST[o] = el.type === "checkbox" ? el.checked : ["rate", "reps", "gap"].includes(o) ? +el.value : el.value;
    save();
    if (o === "rate") { AU.playbackRate = ST.rate; AU.defaultPlaybackRate = ST.rate; return; }
    if (o === "showText") { const n = $("#dt-pl-now"); if (n) { n.querySelector(".dt-pl-txt").hidden = n.querySelector(".dt-pl-ko").hidden = !ST.showText || !n.querySelector(".dt-pl-txt").textContent; } return; }
    if (o === "loop") return;
    render();
  });
  app.addEventListener("focusin", (ev) => { const li = ev.target.closest(".dt-seg"); if (li) focusK = li.dataset.k; });

  /* ---------------- 단축키 ---------------- */
  let ctrlTap = false;
  document.addEventListener("keydown", (ev) => {
    if (!D) return;
    if (ev.key === "Control") { ctrlTap = !ev.repeat; return; }
    ctrlTap = false;
    const t = ev.target, typing = t && (t.matches("input:not([type=checkbox]), textarea, select") || t.isContentEditable);
    if (ev.altKey || ev.metaKey || (ev.ctrlKey && ev.key !== "Enter")) return;
    if (typing && app.contains(t) && (t.classList.contains("dt-blank") || t.classList.contains("dt-in"))) {
      if (ev.key === "Enter" && !ev.shiftKey && !ev.isComposing) {
        ev.preventDefault();
        const li = t.closest(".dt-seg");
        if (t.classList.contains("dt-blank")) {
          const ins = [...li.querySelectorAll(".dt-blank")], i = ins.indexOf(t);
          if (i < ins.length - 1 && !ev.ctrlKey) { ins[i + 1].focus(); return; }
        }
        check(li.dataset.k);
      }
      return;
    }
    if (typing) return;
    const k = focusK && segOf(focusK) ? focusK : (curItem().segs[0] || {}).k;
    const key = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
    if (ST.mode === "play") {
      if (key === " " || key === "Enter") { ev.preventDefault(); const b = $("#dt-pl-go"); if (b) b.click(); }
      else if (key === "ArrowRight") { ev.preventDefault(); app.querySelector('[data-x="plnext"]').click(); }
      else if (key === "ArrowLeft") { ev.preventDefault(); app.querySelector('[data-x="plprev"]').click(); }
      else if (key === "n") go(1); else if (key === "p") go(-1);
      else if (key === "-" || key === "=" || key === "+") speed(key === "-" ? -1 : 1);
      return;
    }
    if (key === " " || key === "r") { if (t && t.matches("button") && key === " " && !t.classList.contains("dt-play")) return; ev.preventDefault(); playSeg(k); }
    else if (key === "ArrowDown" || key === "j") { ev.preventDefault(); const it = curItem(), i = it.segs.findIndex((s) => s.k === k); if (it.segs[i + 1]) focusSeg(it.segs[i + 1].k); }
    else if (key === "ArrowUp" || key === "k") { ev.preventDefault(); const it = curItem(), i = it.segs.findIndex((s) => s.k === k); if (i > 0) focusSeg(it.segs[i - 1].k); }
    else if (key === "n") go(1);
    else if (key === "p") go(-1);
    else if (key === "a") playAll();
    else if (key === "s" && ST.mode === "shadow") shadowRun(k);
    else if (key === "-" || key === "=" || key === "+") speed(key === "-" ? -1 : 1);
    else if (key === "Escape") stopAll();
  });
  document.addEventListener("keyup", (ev) => {
    if (ev.key === "Control" && ctrlTap && D) {
      ctrlTap = false;
      if (ST.mode === "play") { const b = $("#dt-pl-go"); if (b) b.click(); return; }
      const li = document.activeElement && document.activeElement.closest && document.activeElement.closest(".dt-seg");
      playSeg(li ? li.dataset.k : focusK || curItem().segs[0].k);
    }
  });
  document.addEventListener("mousedown", () => { ctrlTap = false; }, true);
  function speed(dir) {
    const i = RATES.indexOf(ST.rate), j = Math.min(RATES.length - 1, Math.max(0, (i < 0 ? 2 : i) + dir));
    ST.rate = RATES[j]; save();
    AU.playbackRate = ST.rate; AU.defaultPlaybackRate = ST.rate;
    const sel = app.querySelector('[data-opt="rate"]'); if (sel) sel.value = String(ST.rate);
    note(`배속 ${ST.rate.toFixed(1)}×`);
  }

  /* ---------------- 시작 ---------------- */
  fetch(BASE.href, { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).then((d) => {
    if (!d || !Array.isArray(d.tests) || !d.tests.length) throw new Error("bad data");
    D = d;
    D.tests.forEach((t) => { byTid[t.id] = t; });
    if (!byTid[ST.tid]) ST.tid = D.tests[0].id;
    if (!RATES.includes(ST.rate)) ST.rate = 1;
    if (!REPS.includes(ST.reps)) ST.reps = 1;
    if (!MODES.some(([k]) => k === ST.mode)) ST.mode = "blank";
    if (!(ST.part >= 1 && ST.part <= 5)) ST.part = 1;
    readHash();
    render();
    window.addEventListener("hashchange", () => { readHash(); render(); });
    if (window.MocklabLookup && window.MocklabLookup.ready) window.MocklabLookup.ready.then(() => {});
  }).catch(() => { app.innerHTML = `<p class="tp-hint">받아쓰기 데이터를 불러오지 못했어요. 새로고침해 주세요.</p>`; });
  window.addEventListener("pagehide", stopAll);
})();
