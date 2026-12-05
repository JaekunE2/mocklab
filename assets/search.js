/* 모의고사랩 통합 검색 [ia-nav] — nav.js가 검색을 처음 열 때 받는다(머리말 검색 단추·탭 막대 '검색'·'/'·Ctrl+K). search.html에서는 화면 안에 바로 그린다.
 *  색인: search/index.json (tools/subjects.py search_entries — 과목·시험·회차·레슨·강의·카드 덱·페이지, [종류, 제목, 주소, 과목, 설명, 더 찾을 말])
 *  - 한글 초성 검색: "ㅎㄱㅅ" → 한국사. 낱말 앞부분·중간·초성·여러 낱말(모두 포함)·영문 순서 맞추기(오타 조금) 순으로 점수.
 *  - 영어 낱말을 치면 사전 조각 search/w/<첫 글자>.json만 받아 앞부분이 같은 단어를 보여 준다(→ 사전 페이지).
 *  - 계정 서버가 있으면 커뮤니티 모의고사도 서버 검색(community/exams?q=)으로 5개까지.
 *  - 최근 검색어 localStorage mocklab-search-v1, 최근 본 것은 nav.js(mocklab-recent-v1).
 *  공개 API: window.MocklabSearch { open(q, {inline}), close(), query(q) → 결과 배열(점검용), ready }
 */
(function () {
  "use strict";
  const NAV = window.MocklabNav || {};
  const me = document.currentScript;
  const ROOT = (me && me.dataset.root) || NAV.root || "./";
  const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const norm = (s) => String(s || "").normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();
  const CHO = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ";
  const cho = (s) => { let o = ""; for (const ch of s) { const c = ch.charCodeAt(0) - 0xac00; o += c >= 0 && c < 11172 ? CHO[Math.floor(c / 588)] : ch; } return o; };
  const LSK = "mocklab-search-v1";
  const ls = { get() { try { return JSON.parse(localStorage.getItem(LSK)) || []; } catch (_) { return []; } }, set(v) { try { localStorage.setItem(LSK, JSON.stringify(v)); } catch (_) {} } };
  const ORDER = ["s", "t", "x", "l", "v", "d", "w", "c", "p"];
  const NAMES = { s: "과목", x: "시험", t: "모의고사", l: "레슨", v: "강의", d: "카드", w: "사전", c: "커뮤니티", p: "페이지" };
  const BOOST = { s: 9, t: 6, x: 5, l: 3, v: 3, d: 4, w: 0, c: 1, p: 0 };
  const SV = (d) => `<svg viewBox="0 0 16 16" aria-hidden="true">${d}</svg>`;
  const IC = {
    s: SV('<path d="M2.5 7.5 8 3l5.5 4.5V13h-11z"/>'),
    x: SV('<rect x="3" y="2" width="10" height="12" rx="1.5"/><path d="M5.5 6h5M5.5 9h5"/>'),
    t: SV('<rect x="3" y="2" width="10" height="12" rx="1.5"/><circle cx="6" cy="6" r="1"/><circle cx="10" cy="6" r="1"/><circle cx="6" cy="10" r="1"/><path d="M9 10h2"/>'),
    l: SV('<path d="M2.5 3.5c1.8-.9 3.7-.8 5.5.4 1.8-1.2 3.7-1.3 5.5-.4v9c-1.8-.9-3.7-.8-5.5.4-1.8-1.2-3.7-1.3-5.5-.4z"/><path d="M8 3.9v9"/>'),
    v: SV('<rect x="2" y="3.5" width="12" height="8.5" rx="1.8"/><path d="M7 6v3.5l3-1.75z"/>'),
    d: SV('<rect x="2.5" y="4.5" width="8.5" height="9" rx="1.4"/><path d="M5 4.5V3.6c0-.6.5-1.1 1.1-1.1h6.3c.6 0 1.1.5 1.1 1.1v7.3c0 .6-.5 1.1-1.1 1.1H11"/>'),
    w: SV('<path d="M3 2.5h8.5a1.5 1.5 0 0 1 1.5 1.5v9.5H4.5A1.5 1.5 0 0 1 3 12z"/><path d="M6 5.5h4"/>'),
    c: SV('<circle cx="6" cy="5.5" r="2.3"/><path d="M2 13c.4-2.2 2-3.4 4-3.4s3.6 1.2 4 3.4"/><path d="M10.5 3.4a2.2 2.2 0 0 1 0 4.2M12 9.8c1.1.4 1.8 1.4 2 3.2"/>'),
    p: SV('<path d="M4 2.5h5.5L12.5 5.5v8H4z"/><path d="M9.5 2.5v3h3"/>'),
    clock: SV('<circle cx="8" cy="8" r="5.8"/><path d="M8 4.8V8l2.2 1.4"/>'),
    x2: SV('<path d="M4 4l8 8M12 4l-8 8"/>'),
    q: SV('<circle cx="7" cy="7" r="4.6"/><path d="M10.4 10.4l3.3 3.3"/>'),
  };

  let IDX = null, SUBJ = {}, loading = null, WORDS = {}, hasWords = false, dictBase = "teps/dict.html#q=";
  function load() {
    if (loading) return loading;
    loading = fetch(ROOT + "search/index.json").then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).then((d) => {
      SUBJ = d.subjects || {}; hasWords = !!d.words; dictBase = d.dict || dictBase;
      IDX = d.items.map((r) => {
        const [k, t, u, s, desc, x] = r;
        const n = norm(t);
        return { k, t, u, s, d: desc || "", n, c: cho(n).replace(/\s/g, ""), all: norm([t, desc, x, SUBJ[s] || "", NAMES[k]].join(" ")) };
      });
      IDX.forEach((e) => { e.ac = cho(e.all).replace(/\s/g, ""); });
      return IDX;
    });
    return loading;
  }
  API_ready();
  function API_ready() { (window.MocklabSearch = window.MocklabSearch || {}).ready = load().catch(() => null); }

  /* ---------------------------------------------------------------- 점수 */
  const isCho = (q) => /^[ㄱ-ㅎ\s]+$/.test(q);
  function subseq(q, t) {   // 영문 순서 맞추기(오타·빠진 글자 조금): 모든 글자가 순서대로 있으면 0..1
    let i = 0, gaps = 0, last = -1;
    for (let j = 0; j < t.length && i < q.length; j++) if (t[j] === q[i]) { if (last >= 0 && j - last > 1) gaps++; last = j; i++; }
    return i === q.length ? 1 / (1 + gaps) : 0;
  }
  function score(e, q, toks, qc) {
    let s = 0;
    if (qc) {
      const c = qc.replace(/\s/g, "");
      if (e.c.startsWith(c)) s = 75; else if (e.c.includes(c)) s = 60; else if (e.ac.includes(c)) s = 35;
    } else {
      if (e.n === q) s = 100;
      else if (e.n.startsWith(q)) s = 85;
      else if (e.n.includes(" " + q) || e.n.includes("(" + q)) s = 72;
      else if (e.n.includes(q)) s = 62;
      else if (toks.length > 1 && toks.every((w) => e.all.includes(w))) s = 48;
      else if (e.all.includes(q)) s = 40;
      else if (/[가-힣]/.test(q) && cho(q).length >= 2 && e.c.includes(cho(q).replace(/\s/g, "")) && q.length >= 2 && /[ㄱ-ㅎ]/.test(q)) s = 30;
      else if (q.length >= 3 && /^[a-z0-9 ]+$/.test(q)) { const f = subseq(q.replace(/\s/g, ""), e.n.replace(/\s/g, "")); if (f >= 0.34) s = 18 + f * 10; }
      // 한글+초성 섞임("한ㄱ") — 초성으로 바꿔 비교
      if (!s && /[ㄱ-ㅎ]/.test(q)) { const c = cho(q).replace(/\s/g, ""); if (e.c.includes(c)) s = 50; }
    }
    if (!s) return 0;
    const cur = NAV.subject ? NAV.subject() : "";
    return s + BOOST[e.k] + (cur && e.s === cur ? 6 : 0) - Math.min(8, e.t.length / 12);
  }
  function query(qv, kind) {
    const q = norm(qv);
    if (!IDX || !q) return [];
    const qc = isCho(q) ? q : "";
    const toks = q.split(" ").filter(Boolean);
    const out = [];
    for (const e of IDX) {
      if (kind && kind !== "all" && e.k !== kind) continue;
      const s = score(e, q, toks, qc);
      if (s > 0) out.push([s, e]);
    }
    out.sort((a, b) => b[0] - a[0]);
    return out.map((x) => x[1]);
  }

  /* ---------------------------------------------------------------- 영어 사전 조각 */
  function words(q) {
    if (!hasWords || !/^[a-z][a-z' -]{1,}$/.test(q)) return Promise.resolve([]);
    const c = q[0];
    if (!WORDS[c]) WORDS[c] = fetch(ROOT + "search/w/" + c + ".json").then((r) => (r.ok ? r.json() : [])).catch(() => []);
    return WORDS[c].then((rows) => {
      const out = [];
      let lo = 0, hi = rows.length;
      while (lo < hi) { const m = (lo + hi) >> 1; if (rows[m][0].toLowerCase() < q) lo = m + 1; else hi = m; }
      for (let i = lo; i < rows.length && out.length < 6; i++) {
        if (!rows[i][0].toLowerCase().startsWith(q)) break;
        out.push({ k: "w", t: rows[i][0], u: dictBase + encodeURIComponent(rows[i][0]), d: (rows[i][1] ? rows[i][1] + " · " : "") + rows[i][2], s: "" });
      }
      return out;
    });
  }
  /* ---------------------------------------------------------------- 커뮤니티(계정 서버) */
  let cmTimer = 0, cmSeq = 0;
  function community(q, cb) {
    clearTimeout(cmTimer);
    const A = window.MocklabAccount;
    if (!A || !A.ready || q.length < 2 || isCho(q)) return cb([]);
    const my = ++cmSeq;
    cmTimer = setTimeout(() => {
      A.ready.then((st) => {
        if (!st || !st.available) return cb([]);
        return A.api("community/exams?limit=5&q=" + encodeURIComponent(q)).then((d) => {
          if (my !== cmSeq) return;
          cb((d.exams || []).map((x) => ({ k: "c", t: x.title, u: "community/exam.html?id=" + encodeURIComponent(x.id), d: `${+x.item_count || 0}문항 · ${(x.creator && x.creator.nickname) || ""}`, s: "" })));
        });
      }).catch(() => cb([]));
    }, 280);
  }

  /* ---------------------------------------------------------------- 화면 */
  let box = null, input = null, list = null, kind = "all", inline = false, lastQ = "", extra = { w: [], c: [] }, pushed = false, expanded = {};
  function build(host) {
    const wrap = document.createElement("div");
    wrap.className = host ? "lab-sx inline" : "lab-sx-bg";
    wrap.innerHTML = `<div class="lab-sx" ${host ? "" : 'role="dialog" aria-modal="true"'} aria-label="통합 검색">
      <div class="lab-sx-top"><span class="lab-sx-ic">${IC.q}</span>
        <input class="lab-sx-in" type="search" enterkeyhint="search" autocomplete="off" spellcheck="false" placeholder="시험·레슨·강의·카드·영어 단어 (초성도 돼요: ㅎㄱㅅ)" aria-label="검색어" aria-controls="lab-sx-list" aria-autocomplete="list">
        ${host ? "" : `<button type="button" class="lab-sx-x" data-sx-close aria-label="검색 닫기"><span>닫기</span></button>`}</div>
      <div class="lab-sx-kinds" role="group" aria-label="종류">${["all", "t", "l", "v", "d", "w", "p"].map((k) => `<button type="button" data-k="${k}" aria-pressed="${k === "all"}">${k === "all" ? "전체" : NAMES[k]}<small></small></button>`).join("")}</div>
      <div class="lab-sx-list" id="lab-sx-list" role="listbox" aria-label="검색 결과"></div>
      <div class="lab-sx-foot" aria-hidden="true"><span><kbd>↑</kbd><kbd>↓</kbd> 이동</span><span><kbd>Enter</kbd> 열기</span><span><kbd>Esc</kbd> 닫기</span></div>
    </div>`;
    (host || document.body).appendChild(wrap);
    box = wrap; input = wrap.querySelector(".lab-sx-in"); list = wrap.querySelector(".lab-sx-list");
    input.addEventListener("input", () => run());
    input.addEventListener("keydown", onKey);
    wrap.addEventListener("click", (e) => {
      if (e.target === wrap || e.target.closest("[data-sx-close]")) return close();
      const k = e.target.closest("[data-k]");
      if (k) { kind = k.dataset.k; wrap.querySelectorAll("[data-k]").forEach((b) => b.setAttribute("aria-pressed", String(b === k))); run(); input.focus(); return; }
      const m = e.target.closest("[data-more]");
      if (m) { expanded[m.dataset.more] = true; run(); return; }
      const r = e.target.closest("[data-recent-q]");
      if (r) { input.value = r.dataset.recentQ; run(); input.focus(); return; }
      const d = e.target.closest("[data-del-q]");
      if (d) { ls.set(ls.get().filter((x) => x !== d.dataset.delQ)); run(); return; }
      const a = e.target.closest("a.lab-sx-r");
      if (a) { remember(input.value); if (!inline) { closeQuiet(); } }
    });
    if (!host) {
      wrap.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); close(); } });
      addEventListener("popstate", () => { if (pushed) { pushed = false; closeQuiet(); } });
    }
  }
  function remember(q) {
    q = norm(q);
    if (!q) return;
    ls.set([q, ...ls.get().filter((x) => x !== q)].slice(0, 8));
  }
  function hl(t, q) {
    const s = esc(t);
    if (!q || isCho(q)) return s;
    const i = norm(t).indexOf(q);
    if (i < 0 || norm(t).length !== t.length) return s;
    return esc(t.slice(0, i)) + "<mark>" + esc(t.slice(i, i + q.length)) + "</mark>" + esc(t.slice(i + q.length));
  }
  function rowHTML(e, q) {
    const sub = [e.s && SUBJ[e.s] ? SUBJ[e.s] : "", NAMES[e.k], e.d].filter(Boolean).join(" · ");
    return `<a class="lab-sx-r" role="option" href="${esc(/^https?:/.test(e.u) ? e.u : ROOT + e.u)}" data-k="${e.k}"><span class="lab-sx-ri k-${e.k}">${IC[e.k] || IC.p}</span><span class="lab-sx-rt"><b>${hl(e.t, q)}</b><small>${esc(sub)}</small></span></a>`;
  }
  function emptyHTML() {
    const rq = ls.get();
    const rv = (NAV.recent ? NAV.recent() : []).slice(0, 6);
    let h = "";
    if (rq.length) h += `<section class="lab-sx-g"><h3>최근 검색</h3><div class="lab-sx-chips">${rq.map((x) => `<span class="lab-sx-chip"><button type="button" data-recent-q="${esc(x)}">${esc(x)}</button><button type="button" class="d" data-del-q="${esc(x)}" aria-label="${esc(x)} 지우기">${IC.x2}</button></span>`).join("")}</div></section>`;
    if (rv.length) h += `<section class="lab-sx-g"><h3>최근 본 것</h3>${rv.map((x) => `<a class="lab-sx-r" role="option" href="${esc(x.u)}"><span class="lab-sx-ri k-${esc(x.k)}">${IC[x.k] || IC.clock}</span><span class="lab-sx-rt"><b>${esc(x.t)}</b><small>${esc([SUBJ[x.s] || "", NAMES[x.k] || ""].filter(Boolean).join(" · "))}</small></span></a>`).join("")}</section>`;
    const subs = Object.entries(SUBJ);
    if (subs.length) h += `<section class="lab-sx-g"><h3>과목 바로 가기</h3><div class="lab-sx-chips">${subs.map(([id, n]) => { const e = IDX && IDX.find((x) => x.k === "s" && x.s === id); return e ? `<a class="lab-sx-chip a" href="${esc(ROOT + e.u)}">${esc(n)}</a>` : ""; }).join("")}<a class="lab-sx-chip a" href="${ROOT}exams.html">모의고사 전체</a></div></section>`;
    return h || `<p class="lab-sx-none">검색어를 입력하세요.</p>`;
  }
  function counts(res) {
    const c = { all: res.length + extra.w.length + extra.c.length };
    for (const e of res) c[e.k] = (c[e.k] || 0) + 1;
    c.w = extra.w.length; c.t = (c.t || 0);
    box.querySelectorAll("[data-k]").forEach((b) => { const n = c[b.dataset.k]; const sm = b.querySelector("small"); if (sm) sm.textContent = lastQ && n ? n : ""; });
  }
  function draw() {
    const q = lastQ;
    if (!q) { list.innerHTML = IDX ? emptyHTML() : `<p class="lab-sx-none">불러오는 중…</p>`; counts([]); return; }
    let res = query(q, kind === "w" || kind === "c" ? "none" : kind);
    const all = kind === "all" ? query(q) : res;
    counts(all);
    if (kind === "w") res = extra.w;
    let h = "";
    if (kind === "all") {
      const groups = {};
      for (const e of res) (groups[e.k] = groups[e.k] || []).push(e);
      if (extra.w.length) groups.w = extra.w;
      if (extra.c.length) groups.c = extra.c;
      const best = res[0];
      if (best && (groups[best.k] || []).length) h += `<section class="lab-sx-g top"><h3>가장 잘 맞는 결과</h3>${rowHTML(best, q)}</section>`;
      for (const k of ORDER) {
        let g = groups[k];
        if (!g || !g.length) continue;
        if (best && k === best.k) g = g.filter((e) => e !== best);
        if (!g.length) continue;
        const lim = expanded[k] ? 40 : 4;
        h += `<section class="lab-sx-g"><h3>${NAMES[k]} <small>${g.length + (best && k === best.k ? 1 : 0)}</small></h3>${g.slice(0, lim).map((e) => rowHTML(e, q)).join("")}${g.length > lim ? `<button type="button" class="lab-sx-more" data-more="${k}">${NAMES[k]} ${g.length - lim}개 더 보기</button>` : ""}</section>`;
      }
    } else {
      const lim = expanded[kind] ? 200 : 30;
      h = res.slice(0, lim).map((e) => rowHTML(e, q)).join("") + (res.length > lim ? `<button type="button" class="lab-sx-more" data-more="${kind}">${res.length - lim}개 더 보기</button>` : "");
    }
    list.innerHTML = h || `<div class="lab-sx-none"><b>‘${esc(q)}’에 맞는 결과가 없어요</b><span>낱말을 줄이거나 초성(예: ㅌㅅ)으로 찾아보세요.</span><a href="${ROOT}exams.html?q=${encodeURIComponent(q)}">모의고사 라이브러리에서 찾기</a></div>`;
    active = -1;
  }
  let active = -1;
  function onKey(e) {
    const rows = [...list.querySelectorAll("a.lab-sx-r")];
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!rows.length) return;
      active = (active + (e.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length;
      rows.forEach((r, i) => r.classList.toggle("on", i === active));
      rows[active].scrollIntoView({ block: "nearest" });
      input.setAttribute("aria-activedescendant", "");
    } else if (e.key === "Enter") {
      const r = rows[active >= 0 ? active : 0];
      if (r && lastQ) { e.preventDefault(); remember(lastQ); location.href = r.href; if (!inline) closeQuiet(); }
    }
  }
  function run() {
    lastQ = norm(input.value);
    expanded = {};
    extra = { w: [], c: [] };
    draw();
    const q = lastQ;
    if (!q) return;
    words(q).then((w) => { if (q !== lastQ) return; extra.w = w; if (w.length) draw(); });
    community(q, (c) => { if (q !== lastQ) return; extra.c = c; if (c.length) draw(); });
    if (inline) { try { history.replaceState(null, "", location.pathname + (q ? "?q=" + encodeURIComponent(input.value.trim()) : "")); } catch (_) {} }
  }
  function open(qv, opts) {
    opts = opts || {};
    if (!box) { inline = !!opts.inline; build(opts.inline || null); }
    if (!inline) {
      box.hidden = false;
      document.documentElement.classList.add("lab-sx-open");
      if (!pushed) { try { history.pushState({ labSearch: 1 }, ""); pushed = true; } catch (_) {} }
    }
    if (qv != null) input.value = qv;
    input.focus({ preventScroll: true });
    if (!inline) input.select();
    load().then(() => run()).catch(() => { list.innerHTML = `<p class="lab-sx-none">검색 색인을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.</p>`; });
    return Promise.resolve();
  }
  function closeQuiet() {
    if (!box || inline) return;
    box.hidden = true;
    document.documentElement.classList.remove("lab-sx-open");
  }
  function close() {
    if (pushed) { pushed = false; try { history.back(); } catch (_) {} }
    closeQuiet();
  }
  Object.assign(window.MocklabSearch, { open, close, query: (q, k) => query(q, k), load });
})();
