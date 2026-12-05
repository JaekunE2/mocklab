/* 모의고사랩 라이브러리 — 공식 + 커뮤니티 모의고사를 한곳에서 (홈 · 모의고사 라이브러리 exams.html · 공식 모의고사 상세 exam/<시험>-<회차>.html)
 *  - 공식 카드는 빌드가 정적으로 그린다(tools/library_pages.py, 검색 엔진용 링크). 이 스크립트는 거르기·정렬·내 기록·응시 통계를 덧붙이고,
 *    계정 서버(/api)가 있으면 커뮤니티 카드·레일(이번 주 인기·새로 올라온·내 방)·공식 순위표를 붙인다.
 *  - 계정 서버가 없으면(정적 배포·로컬 정적 서버) 공식 모의고사만 보이고, 개발 빌드에서는 '커뮤니티는 준비 중' 안내를 보여 준다.
 *    배포 빌드에 백엔드가 없으면(config "backend": false) 커뮤니티 흔적을 아예 보이지 않는다(data.backend=false).
 *  - 이어서 풀기: localStorage의 풀던 시험(TEPS mocklab-teps-run-*, 범용 mocklab-exam-<시험>-run-*)과 최근 결과를 카드로.
 *  공개 API: window.MocklabLibrary { data, root, continueItems(), localRuns(), cardHTML(), communityCardHTML() }
 *  모든 이용자 글(제목·닉네임·태그)은 escape해서 그린다. */
(function () {
  "use strict";
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k)) || null; } catch (e) { return null; } };
  const keys = () => { try { return Object.keys(localStorage); } catch (e) { return []; } };
  const SCRIPT = document.currentScript;
  const ROOT = SCRIPT && SCRIPT.src ? SCRIPT.src.replace(/assets\/library\.js(\?.*)?$/, "") : new URL("./", location.href).href;
  const DATA = (() => { try { return JSON.parse($("#lb-data").textContent); } catch (e) { return { backend: false, official: [], cats: [] }; } })();
  const OFF = DATA.official || [];   // 이 페이지에 그린 카드의 회차만 [ia-nav] — 전체는 allOfficial()
  /* [ia-nav] 전체 공식 회차: data/library/official.json을 필요할 때 한 번만 받는다(라이브러리 더 보기·찾기, 이어서 풀기 제목·최근 결과) */
  let ALLP = null;
  const BYKEY = Object.fromEntries(OFF.map((x) => [x.key, x]));
  function allOfficial() {
    if (!DATA.all) return Promise.resolve(OFF);
    if (!ALLP) ALLP = fetch(ROOT + DATA.all).then((r) => (r.ok ? r.json() : { items: [] })).then((d) => {
      for (const x of d.items || []) if (!BYKEY[x.key]) BYKEY[x.key] = x;
      return d.items || [];
    }).catch(() => OFF);
    return ALLP;
  }
  const known = () => Object.values(BYKEY);
  const seriesName = (e) => (DATA.series && DATA.series[e] && DATA.series[e].name) || e;
  const CAT = { lang: "어학", history: "한국사", abroad: "유학" /* [eju] */, cert: "자격증", etc: "기타", dev: "개발용" };
  const DIFF = { 1: "쉬움", 2: "보통", 3: "어려움" };
  const S = (d, cls) => `<svg class="${cls || "lb-ic"}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const IC = {
    check: S('<path d="M3.5 8.5l3 3 6-7"/>'),
    items: S('<path d="M5.5 4.5h7M5.5 8h7M5.5 11.5h7"/><circle cx="3" cy="4.5" r=".6"/><circle cx="3" cy="8" r=".6"/><circle cx="3" cy="11.5" r=".6"/>'),
    clock: S('<circle cx="8" cy="8" r="5.8"/><path d="M8 4.8V8l2.2 1.4"/>'),
    users: S('<circle cx="6" cy="5.5" r="2.3"/><path d="M2 13c.4-2.2 2-3.4 4-3.4s3.6 1.2 4 3.4"/><path d="M10.5 3.4a2.2 2.2 0 0 1 0 4.2M12 9.8c1.1.4 1.8 1.4 2 3.2"/>'),
    heart: S('<path d="M8 13.2S2.5 10 2.5 6.2A2.8 2.8 0 0 1 8 4.9a2.8 2.8 0 0 1 5.5 1.3C13.5 10 8 13.2 8 13.2z"/>'),
    star: S('<path d="M8 2.2l1.8 3.7 4 .6-2.9 2.8.7 4L8 11.4l-3.6 1.9.7-4L2.2 6.5l4-.6z"/>'),
    go: S('<path d="M3 8h10M9 4l4 4-4 4"/>'),
    play: S('<path d="M5 3.5v9l7.5-4.5z"/>'),
    resume: S('<path d="M8 2.5a5.5 5.5 0 1 1-5.2 3.7"/><path d="M2.5 2.8v3.4h3.4"/>'),
    result: S('<path d="M3 13V9M8 13V5M13 13V7"/>'),
    room: S('<path d="M2.5 7.2L8 3l5.5 4.2V13h-11z"/><path d="M6.5 13V9.5h3V13"/>'),
    spark: S('<path d="M8 2v3M8 11v3M2 8h3M11 8h3M4 4l2 2M10 10l2 2M12 4l-2 2M6 10l-2 2"/>'),
    verified: '<svg class="lb-ic lb-verified" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M8 1.2l1.7 1.3 2.1-.2.6 2 1.8 1.1-.7 2 .7 2-1.8 1.1-.6 2-2.1-.2L8 14.8l-1.7-1.3-2.1.2-.6-2-1.8-1.1.7-2-.7-2 1.8-1.1.6-2 2.1.2z"/><path d="M5.4 8.2l1.8 1.8 3.4-3.6" fill="none" stroke="var(--lab-paper)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  };
  const COLORS = ["#1F3A68", "#2E6B5A", "#8A3D52", "#8A6630", "#3D5A8A", "#6B4E9B", "#2B7A4C", "#B8412A"];
  const avColor = (i) => (window.MocklabAccount && MocklabAccount.color ? MocklabAccount.color(i) : COLORS[(+i || 0) % COLORS.length]);
  const fmtDate = (t) => { if (!t) return ""; const d = new Date(typeof t === "number" ? (t < 1e12 ? t * 1000 : t) : t); return isNaN(d) ? "" : `${d.getMonth() + 1}월 ${d.getDate()}일`; };
  const mmss = (s) => { s = Math.max(0, Math.round(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
  const href = (p) => ROOT + p;
  const A = () => window.MocklabAccount;

  /* ---------------------------------------------------------------- 내 기록 (이 브라우저) */
  function localRuns(it) {
    const h = (read(it.history) || {}).history;
    if (!Array.isArray(h)) return [];
    if (it.adapter === "teps") return h.filter((x) => x && x.id === it.test).map((x) => ({ at: x.at, score: +x.total || 0, max: 600 }));
    if (it.adapter === "hanyang") return h.filter(Boolean).map((x) => ({ at: x.attemptId || Date.parse(x.gradedAt) || 0, score: +x.score || 0, max: 100, label: x.setName || (x.set ? `제${x.set}회` : "") }));
    return h.filter((x) => x && x.id === it.test && x.mode !== "practice").map((x) => ({ at: x.at, score: +x.total || 0, max: +x.max || it.max || 100 }));
  }
  function mineText(it) {
    const r = localRuns(it);
    if (!r.length) return "";
    const best = r.reduce((a, b) => (b.score / (b.max || 1) > a.score / (a.max || 1) ? b : a));
    return `내 최고 <b>${best.score}</b>${it.adapter === "teps" ? "" : "점"} · ${r.length}번`;
  }

  /* 이어서 풀기: 풀던 시험(진행 중) 먼저, 남는 자리에 최근 결과 */
  function continueItems(limit) {
    limit = limit || 4;
    const out = [], now = Date.now();
    const byKey = BYKEY;
    for (const k of keys()) {
      let m = /^mocklab-teps-run-([a-z0-9]+)$/.exec(k);
      if (m) {
        const r = read(k); if (!r || !r.phase || r.phase === "intro" || r.phase === "done") continue;
        const it = byKey["teps/" + m[1]];
        const n = Object.values(r.ans || {}).reduce((a, s) => a + Object.keys(s || {}).length, 0);
        const left = r.phase === "rc" && r.rcEnd ? (r.rcEnd - now) / 1000 : null;
        out.push({ kind: "run", at: r.startedAt || 0, title: it ? it.title : `${seriesName("teps")} ${m[1]}`, src: "official", url: href(`teps/test.html?t=${m[1]}`),
          sub: r.phase === "listening" ? "청해 도중에 멈췄어요" : r.phase === "break" ? "청해를 마쳤어요 · 65분 블록 전" : left > 0 ? `65분 블록 · ${mmss(left)} 남음` : "시간이 끝났어요 · 열면 채점돼요",
          done: n, total: it ? it.items : 135 });
        continue;
      }
      m = /^mocklab-exam-([a-z0-9-]+)-run-([a-z0-9-]+)$/.exec(k);
      if (m) {
        const r = read(k); if (!r || r.phase !== "run") continue;
        const [, e, t] = m;
        const it = byKey[e + "/" + t];
        const n = Object.values(r.ans || {}).reduce((a, s) => a + Object.keys(s || {}).length, 0);
        const url = e === "community" ? `exam/run.html?src=community&id=${t}` : e === "practice" ? `exam/run.html?e=practice&t=${t}` : e === "my" ? `exam/run.html?src=user&t=${t}` : `exam/run.html?e=${e}&t=${t}`;
        const left = r.end ? (r.end - now) / 1000 : null;
        out.push({ kind: "run", at: r.startedAt || 0, title: r.title || (it ? it.title : e === "community" ? "커뮤니티 모의고사" : e === "practice" ? "맞춤 모의고사" : e === "my" ? "나만의 모의고사" : `${e} ${t}`),
          src: e === "community" ? "community" : e === "practice" ? "practice" : "official", url: href(url),
          sub: left == null ? "시간 제한 없음" : left > 0 ? `${mmss(left)} 남음` : "시간이 끝났어요 · 열면 채점돼요", done: n, total: r.total || (it ? it.items : 0) });
      }
    }
    out.sort((a, b) => b.at - a.at);
    if (out.length < limit) {
      const recent = [];
      for (const it of known()) for (const r of localRuns(it)) recent.push({ kind: "result", at: r.at, title: it.title, src: "official", url: href(it.detail), score: r.score, max: r.max, again: href(it.play) });
      const pr = (read("mocklab-exam-practice-v1") || {}).history;
      if (Array.isArray(pr) && pr.length) { const r = pr[pr.length - 1]; recent.push({ kind: "result", at: r.at, title: r.title || "맞춤 모의고사", src: "practice", url: href("practice/"), score: r.total, max: r.max, again: href("practice/") }); }
      const cm = (read("mocklab-exam-community-v1") || {}).history;
      if (Array.isArray(cm) && cm.length) { const r = cm[cm.length - 1]; recent.push({ kind: "result", at: r.at, title: r.title || "커뮤니티 모의고사", src: "community", url: href(`community/exam.html?id=${encodeURIComponent(r.id)}`), score: r.total, max: r.max, again: href(`exam/run.html?src=community&id=${encodeURIComponent(r.id)}`) }); }
      recent.sort((a, b) => b.at - a.at);
      const seen = new Set(out.map((x) => x.title));
      for (const r of recent) { if (out.length >= limit) break; if (seen.has(r.title)) continue; seen.add(r.title); out.push(r); }
    }
    return out.slice(0, limit);
  }
  function contHTML(c) {
    const chip = c.src === "community" ? `<span class="lb-chip c">커뮤니티</span>` : c.src === "practice" ? `<span class="lb-chip">맞춤</span>` : `<span class="lb-chip off">${IC.check}공식</span>`;
    if (c.kind === "run") {
      const pct = c.total ? Math.min(100, Math.round((c.done / c.total) * 100)) : 0;
      return `<a class="lb-cont is-run" href="${esc(c.url)}"><span class="lb-cont-k">${IC.resume}이어서 풀기</span>${chip}<b class="t">${esc(c.title)}</b>
        <span class="s">${esc(c.sub)}</span><span class="lb-prog" aria-label="${c.done}문항 마킹"><i style="width:${pct}%"></i></span><span class="s2">${c.done}${c.total ? "/" + c.total : ""}문항 마킹</span></a>`;
    }
    const pct = c.max ? Math.round((c.score / c.max) * 100) : 0;
    return `<a class="lb-cont" href="${esc(c.url)}"><span class="lb-cont-k">${IC.result}최근 결과 · ${esc(fmtDate(c.at))}</span>${chip}<b class="t">${esc(c.title)}</b>
      <span class="s"><b>${esc(c.score)}</b>${c.max ? " / " + esc(c.max) : ""}점 · 정답률 약 ${pct}%</span><span class="lb-prog done"><i style="width:${pct}%"></i></span><span class="s2">다시 풀거나 해설 보기</span></a>`;
  }

  /* ---------------------------------------------------------------- 카드 */
  function communityCardHTML(e) {
    const mins = e.minutes ? `<span>${IC.clock}<b>${e.minutes}</b>분</span>` : `<span>시간 제한 없음</span>`;
    const tags = (e.tags || []).slice(0, 3).map((t) => `<span>#${esc(t)}</span>`).join("");
    const nick = (e.creator && e.creator.nickname) || "알 수 없음";
    return `<a class="lb-card is-community" href="${href("community/exam.html?id=" + encodeURIComponent(e.id))}" data-src="community" data-id="${esc(e.id)}" data-at="${+(e.published_at || e.created_at) || 0}">
      <div class="lb-chips"><span class="lb-chip c">커뮤니티</span><span class="lb-chip">${esc(CAT[e.category] || "기타")}</span><span class="lb-chip lv${+e.difficulty || 2}">${esc(DIFF[e.difficulty] || "보통")}</span>${e.visibility === "unlisted" ? `<span class="lb-chip gray">링크 공개</span>` : ""}</div>
      <h3>${esc(e.title)}</h3>
      ${e.description ? `<p class="lb-desc">${esc(e.description)}</p>` : `<p class="lb-desc lb-desc-none">소개가 아직 없어요.</p>`}
      <div class="lb-meta"><span>${IC.items}<b>${+e.item_count || 0}</b>문항</span>${mins}${tags}</div>
      <div class="lb-by"><span class="lb-av" style="--av:${avColor(e.creator && e.creator.color)}" aria-hidden="true">${esc(nick.slice(0, 1))}</span><b title="${esc(nick)}">${esc(nick)}</b><span>${esc(fmtDate(e.published_at || e.created_at))}</span></div>
      <div class="lb-stats"><span>${IC.users}응시자 <b>${+e.plays || 0}</b></span><span>평균 <b>${e.avg_pct == null ? "–" : Math.round(e.avg_pct) + "%"}</b></span><span>${IC.heart}<b>${+e.likes || 0}</b></span><span>${IC.star}<b>${e.rating == null ? "–" : e.rating}</b></span></div>
    </a>`;
  }
  function officialCardHTML(it) {   // tools/library_pages.py card()와 같은 모양 (레일·홈에서 다시 그릴 때)
    const tags = (it.tags || []).slice(0, 3).map((t) => `<span>#${esc(t)}</span>`).join("");
    return `<a class="lb-card is-official" href="${href(it.detail)}" data-src="official" data-key="${esc(it.key)}" data-exam="${esc(it.exam)}" data-cat="${esc(it.category)}" data-diff="${+it.difficulty || 2}" data-items="${+it.items || 0}" data-min="${+it.minutes || 0}" data-date="${esc(it.published || "")}">
      <div class="lb-chips"><span class="lb-chip off">${IC.check}공식</span><span class="lb-chip">${esc(CAT[it.category] || "기타")}</span><span class="lb-chip lv${it.difficulty}">${esc(DIFF[it.difficulty] || "보통")}</span></div>
      <h3>${esc(it.title)}</h3>${it.desc ? `\n      <p class="lb-desc">${esc(it.desc)}</p>` : ""}
      <div class="lb-meta"><span>${IC.items}<b>${it.items}</b>문항</span>${it.minutes ? `<span>${IC.clock}<b>${it.minutes}</b>분</span>` : "<span>시간 제한 없음</span>"}${tags}</div>
      <div class="lb-by"><span class="lb-av off" aria-hidden="true">랩</span><b>모의고사랩</b>${IC.verified}<span>운영자 제작·검수</span></div>
      <div class="lb-stats"><span>${IC.users}응시자 <b data-stat="plays">–</b></span><span>평균 <b data-stat="avg">–</b></span><span class="lb-mine" data-mine="${esc(it.key)}"></span></div>
    </a>`;
  }
  const skel = (n) => Array.from({ length: n }, () => `<div class="lb-card lb-skel" aria-hidden="true"><i class="w40"></i><i class="w90 h"></i><i class="w70"></i><i class="w50"></i><i class="w80"></i></div>`).join("");

  function fillMine(root) {
    $$("[data-mine]", root).forEach((el) => { const it = BYKEY[el.dataset.mine]; el.innerHTML = it ? mineText(it) : ""; });
  }
  let STATS = null;
  async function officialStats() {
    if (STATS) return STATS;
    try { STATS = (await A().api("official/stats")).exams || {}; } catch (e) { STATS = {}; }
    return STATS;
  }
  function fillStats(root, st) {
    $$("[data-key]", root).forEach((card) => {
      const s = st[card.dataset.key] || null;
      const p = $('[data-stat="plays"]', card), a = $('[data-stat="avg"]', card);
      if (p) p.textContent = s ? (s.plays || 0).toLocaleString("ko-KR") : "0";
      if (a) a.textContent = s && s.avg_pct != null ? Math.round(s.avg_pct) + "%" : "–";
    });
  }

  /* ---------------------------------------------------------------- 계정 서버 확인 */
  async function backend() {
    const acc = A();
    if (!acc || !DATA.backend) return { available: false, user: null };
    try { return await acc.ready; } catch (e) { return { available: false, user: null }; }
  }

  /* ---------------------------------------------------------------- 라이브러리 화면 [ia-nav]
   * 기본(묶음 보기): 과목 → 시험 → 회차. 빌드가 시험마다 처음 4개만 정적으로 그리고, '더 보기'는 전체 목록 JSON(data/library/official.json)을 그때 받아 12개씩.
   * 찾기(한 줄 목록): 검색어·필터·태그·최신/평점 정렬·커뮤니티만 보기 → 전체 목록 JSON에서 걸러 24개씩 + 커뮤니티(서버, 24개씩).
   * 과목 칩(가로로 넘김): 두 보기 모두에서 그 과목만. 휴대폰에서 필터는 아래에서 올라오는 시트. */
  const PAGE = 24, GROUP_STEP = 12;
  const FILTER_KEYS = ["subj", "src", "q", "cat", "diff", "size", "time", "tag", "exam"];
  async function library(app) {
    const f = $("#lb-f"), grid = $("#lb-grid"), more = $("#lb-more"), empty = $("#lb-empty"), rails = $("#lb-rails");
    const groupsSec = $("#lb-groups-sec"), flat = $("#lb-flat"), fp = $("#lb-fp"), sheetBg = $("#lb-sheet-bg");
    const qs = new URLSearchParams(location.search);
    const st = { subj: qs.get("subject") || "", src: qs.get("src") || "", q: qs.get("q") || "", cat: qs.get("cat") || qs.get("category") || "", diff: qs.get("diff") || "",
      size: qs.get("size") || "", time: qs.get("time") || "", sort: qs.get("sort") || "popular", tag: qs.get("tag") || "", exam: qs.get("exam") || "" };
    let shownOff = PAGE, cmPage = 1, cmMore = false;
    fillMine(app);
    f.q.value = st.q; f.cat.value = st.cat; f.diff.value = st.diff; f.size.value = st.size; f.time.value = st.time;
    const cm = { on: false, user: null };
    const bk = await backend();
    cm.on = !!bk.available; cm.user = bk.user;
    if (cm.on) $$(".lb-cm-only").forEach((el) => (el.hidden = false));
    else if (st.src === "community" || st.sort === "top") { st.src = st.src === "community" ? "" : st.src; st.sort = st.sort === "top" ? "popular" : st.sort; }
    if (!cm.on && DATA.backend) rails.innerHTML = `<div class="lb-cm-off">${IC.users}<div><b>커뮤니티는 준비 중이에요</b><span>이용자가 만들어 공개한 모의고사는 계정 서버가 열리면 이곳에 공식 모의고사와 함께 보여요. 지금은 공식 모의고사를 모두 풀 수 있어요.</span></div></div>`;
    const range = (v) => { const [a, b] = (v || "").split("-").map((x) => +x || 0); return [a, b]; };
    const searching = () => !!(st.q || st.cat || st.diff || st.size || st.time || st.tag || st.exam || st.src === "community" || st.sort !== "popular");
    const nFilters = () => ["cat", "diff", "size", "time"].filter((k) => st[k]).length + (st.tag ? 1 : 0);
    const syncUI = () => {
      $$("[data-src]", f).forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.src === st.src)));
      $$("[data-sort]", f).forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.sort === st.sort)));
      $$("[data-subj]", $("#lb-schips")).forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.subj === st.subj)));
      const n = nFilters();
      const nf = $("#lb-nf"); nf.hidden = !n; nf.textContent = n || "";
      const p = new URLSearchParams();
      for (const k of FILTER_KEYS) if (st[k]) p.set(k === "subj" ? "subject" : k, st[k]);
      if (st.sort !== "popular") p.set("sort", st.sort);
      history.replaceState(null, "", location.pathname + (p.toString() ? "?" + p : "") + location.hash);
    };
    const subjOf = (it) => (it.subj || (DATA.series && DATA.series[it.exam] && DATA.series[it.exam].subj) || "");
    const offMatch = (it) => {
      if (st.src === "community" || st.tag) return false;    // 태그는 커뮤니티 태그
      if (st.subj && subjOf(it) !== st.subj) return false;
      if (st.exam && it.exam !== st.exam) return false;
      if (st.cat && it.category !== st.cat) return false;
      if (st.diff && String(it.difficulty) !== st.diff) return false;
      if (st.size) { const [a, b] = range(st.size); const n = +it.items; if ((a && n < a) || (b && n > b)) return false; }
      if (st.time) { const [a, b] = range(st.time); const n = +it.minutes; if (!n || (a && n < a) || (b && n > b)) return false; }
      if (st.q) {
        const t = [it.title, it.exam_name, it.desc || "", (it.tags || []).join(" "), CAT[it.category] || "", "공식 모의고사랩", subjName(subjOf(it))].join(" ").toLowerCase();
        const cho = window.MocklabNav && MocklabNav.cho;
        const words = st.q.toLowerCase().split(/\s+/).filter(Boolean);
        if (!words.every((w) => t.includes(w) || (cho && /^[ㄱ-ㅎ]+$/.test(w) && cho(t).replace(/\s/g, "").includes(w)))) return false;
      }
      return true;
    };
    const subjName = (id) => ((DATA.subjects || []).find((x) => x.id === id) || {}).name || "";
    const cmParams = (page, limit) => {
      const p = new URLSearchParams({ sort: st.sort, page: String(page), limit: String(limit || PAGE) });
      if (st.q) p.set("q", st.q);
      if (st.cat) p.set("category", st.cat);
      if (st.diff) p.set("difficulty", st.diff);
      if (st.tag) p.set("tag", st.tag);
      if (st.size) { const [a, b] = range(st.size); if (a) p.set("min_items", a); if (b) p.set("max_items", b); }
      if (st.time) { const [a, b] = range(st.time); if (a) p.set("min_minutes", a); if (b) p.set("max_minutes", b); }
      return p;
    };
    const order = (list) => {
      const idx = new Map(list.map((x, i) => [x.key, i]));
      if (st.sort === "new") return list.slice().sort((a, b) => (b.published || "").localeCompare(a.published || "") || idx.get(b.key) - idx.get(a.key));
      const plays = (x) => +((STATS && STATS[x.key] && STATS[x.key].plays) || 0);
      return list.slice().sort((a, b) => plays(b) - plays(a) || idx.get(a.key) - idx.get(b.key));
    };
    let seq = 0, offList = [];
    async function load(append) {
      const my = ++seq;
      syncUI();
      const find = searching();
      // 묶음 보기: 과목 칩만 반영(다른 과목 숨김), 레일은 과목을 고르지 않았을 때만
      groupsSec.hidden = find;
      $$(".lb-subj", groupsSec).forEach((sec) => (sec.hidden = !!st.subj && sec.dataset.subj !== st.subj));
      if (!find && st.subj) { const sec = $(`.lb-subj.is-shut[data-subj="${CSS.escape(st.subj)}"]`, groupsSec); if (sec) expandSubject(sec); }
      rails.hidden = find || !!st.subj;
      const showFlat = find || cm.on;
      flat.hidden = !showFlat;
      $("#lb-all-h").textContent = find ? "찾은 모의고사" : "커뮤니티 모의고사";
      if (!showFlat) return;
      // 공식: 찾기 보기에서만(묶음 보기의 공식은 위 묶음에 있다)
      if (!append) { shownOff = PAGE; cmPage = 1; }
      if (find && st.src !== "community") {
        if (!append) grid.innerHTML = skel(3);
        const all = await allOfficial();
        if (my !== seq) return;
        offList = order(all.filter(offMatch));
      } else offList = [];
      let cmList = [];
      const wantCm = cm.on && st.src !== "official" && (!append || shownOff >= offList.length);
      if (wantCm) {
        if (!append) grid.insertAdjacentHTML("beforeend", skel(2));
        try {
          const d = await A().api("community/exams?" + cmParams(cmPage));
          if (my !== seq) return;
          cmList = d.exams || []; cmMore = !!d.more;
          if (!append && d.tags) $("#lb-tags").innerHTML = d.tags.slice(0, 12).map((t) => `<button type="button" class="lb-tag" data-tag="${esc(t.tag)}" aria-pressed="${st.tag === t.tag}">#${esc(t.tag)}<small>${t.n}</small></button>`).join("");
        } catch (e) {
          if (my !== seq) return;
          more.innerHTML = `<p class="lb-err">커뮤니티 모의고사를 불러오지 못했어요. ${esc(e.message)} <button type="button" class="pf-btn" data-retry>다시 시도</button></p>`;
        }
      } else if (!append) cmMore = false;
      $$(".lb-skel", grid).forEach((x) => x.remove());
      if (!append) {
        grid.innerHTML = offList.slice(0, shownOff).map(officialCardHTML).join("") + cmList.map(communityCardHTML).join("");
      } else {
        const offNow = $$(".lb-card.is-official", grid).length;
        grid.insertAdjacentHTML("beforeend", offList.slice(offNow, shownOff).map(officialCardHTML).join("") + cmList.map(communityCardHTML).join(""));
      }
      fillMine(grid); if (STATS) fillStats(grid, STATS);
      const nOff = offList.length, nCm = $$(".lb-card.is-community", grid).length;
      const hasMore = shownOff < nOff || cmMore;
      if (hasMore) more.innerHTML = `<button type="button" class="pf-btn ghost" data-more>더 보기 <small>${shownOff < nOff ? `${Math.min(PAGE, nOff - shownOff)}개` : ""}</small></button>`;
      else if (!more.querySelector(".lb-err")) more.innerHTML = "";
      $("#lb-count").textContent = cm.on ? (find && st.src !== "community" ? `공식 ${nOff}개 · 커뮤니티 ${nCm}${cmMore ? "개+" : "개"}` : `커뮤니티 ${nCm}${cmMore ? "개+" : "개"}`) : `공식 ${nOff}개`;
      const fpn = $("#lb-fp-n"); if (fpn) fpn.textContent = find ? `${nOff + nCm}${cmMore ? "+" : ""}개 보기` : "보기";
      empty.hidden = nOff + nCm > 0 || !!more.querySelector(".lb-err");
      if (!empty.hidden) $("#lb-empty-s").textContent = cm.on ? "검색어나 필터를 바꿔 보세요. 원하는 시험이 없다면 직접 만들어 공개할 수도 있어요." : "검색어나 필터를 바꿔 보세요.";
    }
    // 묶음 보기: 접혀 있던 과목 펼치기(시험 종류마다 회차 4개 + 더 보기)
    async function expandSubject(sec) {
      if (!sec.classList.contains("is-shut")) return;
      sec.classList.remove("is-shut");
      const b = $(".lb-gopen", sec); if (b) b.remove();
      const body = $(".lb-subj-body", sec);
      const sj = (DATA.subjects || []).find((x) => x.id === sec.dataset.subj);
      if (!sj || !body) return;
      body.innerHTML = skel(2);
      const all = await allOfficial();
      const multi = sj.series.length > 1;
      body.innerHTML = sj.series.map((x) => {
        const ts = all.filter((t) => t.exam === x.id).sort((a, b2) => (b2.published || "").localeCompare(a.published || ""));
        if (!ts.length) return "";
        return `<div class="lb-series" data-exam="${esc(x.id)}">${multi ? `<div class="lb-series-h"><h3>${esc(x.name)}</h3><span>${ts.length}개</span></div>` : ""}<div class="lb-grid">${ts.slice(0, 4).map(officialCardHTML).join("")}</div>`
          + (ts.length > 4 ? `<button type="button" class="lb-gmore" data-exam="${esc(x.id)}" aria-expanded="false">${esc(multi ? x.name : sj.name)} 회차 <b>${ts.length - 4}</b>개 더 보기</button>` : "") + `</div>`;
      }).join("");
      fillMine(body); if (STATS) fillStats(body, STATS);
    }
    // 묶음 보기 '회차 더 보기'
    async function groupMore(btn) {
      const ex = btn.dataset.exam, box = btn.closest(".lb-series").querySelector(".lb-grid");
      btn.disabled = true;
      const all = (await allOfficial()).filter((x) => x.exam === ex);
      const sorted = all.slice().sort((a, b) => (b.published || "").localeCompare(a.published || "") || all.indexOf(b) - all.indexOf(a));
      const have = new Set($$(".lb-card", box).map((c) => c.dataset.key));
      const next = sorted.filter((x) => !have.has(x.key)).slice(0, GROUP_STEP);
      box.insertAdjacentHTML("beforeend", next.map(officialCardHTML).join(""));
      fillMine(box); if (STATS) fillStats(box, STATS);
      const left = sorted.length - have.size - next.length;
      btn.disabled = false;
      btn.closest(".lb-series").classList.remove("is-shut");
      if (left > 0) { btn.querySelector("b").textContent = left; btn.setAttribute("aria-expanded", "true"); }
      else btn.remove();
      const first = box.children[have.size]; if (first) first.focus({ preventScroll: true });
    }
    let timer = 0;
    f.addEventListener("input", (ev) => {
      if (ev.target.name === "q") { clearTimeout(timer); timer = setTimeout(() => { st.q = f.q.value.trim(); load(); }, 250); return; }
      if (["cat", "diff", "size", "time"].includes(ev.target.name)) { st[ev.target.name] = ev.target.value; load(); }
    });
    f.addEventListener("submit", (ev) => { ev.preventDefault(); clearTimeout(timer); st.q = f.q.value.trim(); load(); f.q.blur(); });
    const reset = () => { Object.assign(st, { q: "", cat: "", diff: "", size: "", time: "", tag: "", src: "", exam: "", sort: "popular" }); f.reset(); load(); };
    const sheetMode = () => matchMedia("(max-width:640px)").matches;
    const openFP = (open) => {
      fp.hidden = !open; $("#lb-ft").setAttribute("aria-expanded", String(open));
      const sh = open && sheetMode();
      fp.classList.toggle("sheet", sh); sheetBg.hidden = !sh;
      if (sh) { fp.setAttribute("role", "dialog"); fp.setAttribute("aria-modal", "true"); } else { fp.setAttribute("role", "group"); fp.removeAttribute("aria-modal"); }
      document.documentElement.classList.toggle("lab-sheet-open", sh);
      if (sh) (fp.querySelector("select") || fp).focus();
    };
    sheetBg.addEventListener("click", () => openFP(false));
    fp.addEventListener("keydown", (e) => { if (e.key === "Escape") { openFP(false); $("#lb-ft").focus(); } });
    app.addEventListener("click", (ev) => {
      const t = ev.target.closest("button"); if (!t) return;
      if (t.dataset.src !== undefined && t.closest(".lb-seg")) { st.src = t.dataset.src; load(); }
      else if (t.dataset.sort) { st.sort = t.dataset.sort; load(); }
      else if (t.dataset.subj !== undefined && t.closest("#lb-schips")) { st.subj = t.dataset.subj; st.exam = ""; load(); t.scrollIntoView({ block: "nearest", inline: "nearest" }); }
      else if (t.dataset.tag !== undefined) { st.tag = st.tag === t.dataset.tag ? "" : t.dataset.tag; $$("[data-tag]", f).forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.tag === st.tag))); load(); }
      else if (t.id === "lb-ft") openFP(fp.hidden);
      else if (t.hasAttribute("data-fp-close")) { openFP(false); if (sheetMode()) flat.scrollIntoView({ block: "start" }); }
      else if (t.id === "lb-reset" || t.hasAttribute("data-reset")) reset();
      else if (t.hasAttribute("data-more")) { if (shownOff < offList.length) { shownOff += PAGE; load(true); } else { cmPage++; load(true); } }
      else if (t.hasAttribute("data-retry")) { more.innerHTML = ""; load(); }
      else if (t.classList.contains("lb-gmore")) groupMore(t);
      else if (t.classList.contains("lb-gopen")) expandSubject(t.closest(".lb-subj"));
    });
    if ((st.cat || st.diff || st.size || st.time) && !sheetMode()) openFP(true);
    if (cm.on) {
      officialStats().then((s) => { fillStats(app, s); if (st.sort === "popular" && searching()) load(); });
      drawRails(rails, cm.user);
      countCommunity();
    }
    // 과목 칩 줄: 고른 칩이 보이게
    const on = $(`#lb-schips [data-subj="${CSS.escape(st.subj)}"]`); if (on && st.subj) on.scrollIntoView({ block: "nearest", inline: "center" });
    await load();
    async function countCommunity() {
      // 전체 개수 API가 없어서 50개씩 세어 본다(최대 200)
      let n = 0;
      for (let p = 1; p <= 4; p++) {
        try { const d = await A().api(`community/exams?limit=50&page=${p}`); n += (d.exams || []).length; if (!d.more) { $("#lb-cm-count").textContent = String(n); return; } } catch (e) { return; }
      }
      $("#lb-cm-count").textContent = n + "+";
    }
  }

  /* 레일: 이번 주 인기(공식+커뮤니티) · 새로 올라온 · 내 방 */
  async function drawRails(box, user) {
    box.innerHTML = `<section class="lb-rail-sec"><div class="pf-sec-h"><h2>이번 주 인기</h2><span>최근 7일 완료 수</span></div><div class="lb-rail">${skel(3)}</div></section>`;
    const api = A().api;
    const [wk, nw, st, rooms] = await Promise.all([
      api("community/exams?sort=week&limit=8").catch(() => ({ exams: [] })),
      api("community/exams?sort=new&limit=8").catch(() => ({ exams: [] })),
      officialStats(),
      user ? api("me/rooms").catch(() => ({ rooms: [] })) : Promise.resolve(null),
    ]);
    const hot = [...(await allOfficial()).filter((x) => x.scoring !== undefined).map((x) => ({ o: x, w: (st[x.key] && st[x.key].week) || 0, p: (st[x.key] && st[x.key].plays) || 0 })),
      ...(wk.exams || []).map((e) => ({ c: e, w: +e.week || 0, p: +e.plays || 0 }))].sort((a, b) => b.w - a.w || b.p - a.p).slice(0, 8);
    let h = "";
    if (hot.length) h += `<section class="lb-rail-sec" aria-labelledby="lb-r1"><div class="pf-sec-h"><h2 id="lb-r1">이번 주 인기</h2><span>공식 + 커뮤니티 · 최근 7일 완료 수</span></div>
      <div class="lb-rail" tabindex="0" aria-label="이번 주 인기 모의고사">${hot.map((x, i) => `<div class="lb-rank"><span class="lb-rank-n" aria-hidden="true">${i + 1}</span>${x.o ? officialCardHTML(x.o) : communityCardHTML(x.c)}</div>`).join("")}</div></section>`;
    if ((nw.exams || []).length) h += `<section class="lb-rail-sec" aria-labelledby="lb-r2"><div class="pf-sec-h"><h2 id="lb-r2">새로 올라온</h2><span>이용자가 만든 최신 모의고사</span></div>
      <div class="lb-rail" tabindex="0" aria-label="새로 올라온 모의고사">${nw.exams.map(communityCardHTML).join("")}</div></section>`;
    if (rooms) {
      const rs = rooms.rooms || [];
      h += `<section class="lb-rail-sec" aria-labelledby="lb-r3"><div class="pf-sec-h"><h2 id="lb-r3">내 방</h2><span><a href="${href("community/rooms.html")}">방 전체</a></span></div>
        <div class="lb-rail lb-rail-rooms" tabindex="0" aria-label="내 방">${rs.map((r) => `<a class="lb-rail-room" href="${href("community/room.html?id=" + encodeURIComponent(r.id))}">${IC.room}<b>${esc(r.name)}</b><span class="s">${r.role === "owner" ? "방장" : "멤버"} · 멤버 ${+r.member_count || 0}명</span></a>`).join("")}
        <a class="lb-rail-room add" href="${href("community/rooms.html#new")}">${IC.room}<b>${rs.length ? "방 만들기·들어가기" : "아직 들어간 방이 없어요"}</b><span class="s">스터디끼리 시험을 모아 함께 풀어요</span></a></div></section>`;
    }
    box.innerHTML = h;
    fillMine(box); fillStats(box, st);
  }

  /* ---------------------------------------------------------------- 홈 */
  async function home() {
    const cont = $("#home-continue");
    if (cont) {
      const draw = () => { const list = continueItems(4); if (list.length) { cont.querySelector(".lb-conts").innerHTML = list.map(contHTML).join(""); cont.hidden = false; } };
      draw();
      if (hasLocal()) allOfficial().then(draw);   // [ia-nav] 전체 회차 제목·최근 결과
    }
    const pop = $("#home-popular");
    if (pop) fillMine(pop);
    recommend();
    const bk = await backend();
    if (!bk.available) {
      const off = $("#home-cm-off");
      if (off && DATA.backend) off.hidden = false;
      return;
    }
    if (pop) {
      officialStats().then((s) => fillStats(pop, s));
      pop.insertAdjacentHTML("beforeend", skel(2));
      try {
        const d = await A().api("community/exams?sort=week&limit=6");
        $$(".lb-skel", pop).forEach((x) => x.remove());
        pop.insertAdjacentHTML("beforeend", (d.exams || []).slice(0, 6).map(communityCardHTML).join(""));
      } catch (e) { $$(".lb-skel", pop).forEach((x) => x.remove()); }
    }
  }
  // [ia-nav] 이 브라우저에 시험 기록(풀던 시험·결과)이 하나라도 있나
  function hasLocal() { return keys().some((k) => /^mocklab-(teps|exam-[a-z0-9-]+)-run-|^mocklab-(teps|exam-[a-z0-9-]+)-v1$|^hy-grad-eng/.test(k)); }
  /* 맞춤 추천: 풀이 기록이 있으면 맞춤 모의고사(practice.js)의 유형별 추정 정답률로 약점 3개 */
  function recommend() {
    const box = $("#home-rec");
    if (!box) return;
    const has = ["mocklab-teps-v1", "hy-grad-eng-mock-v1", "mocklab-exam-practice-v1"].some((k) => { const h = (read(k) || {}).history; return Array.isArray(h) && h.length; });
    if (!has) return;
    const go = () => window.MocklabPractice.getStats().then((s) => {
      const weak = (s.tags || []).filter((t) => t.n >= 3).sort((a, b) => a.est - b.est).slice(0, 3);
      if (!weak.length) return;
      const q = s.queue || {};
      box.innerHTML = `<div class="lb-rec-h"><span class="lb-chip c">${IC.spark}내 기록으로 추천</span><b>약점 유형부터 짧게 풀어요</b></div>
        <ul class="lb-rec-l">${weak.map((t) => { const p = Math.round(t.est * 100); return `<li><span>${esc(t.name)}</span><i style="--w:${p}%"></i><b>${p}%</b></li>`; }).join("")}</ul>
        <p class="lb-rec-s">${q.due ? `복습할 오답 <b>${q.due}</b>문항 · ` : ""}추정 정답률이 낮은 유형 위주로 10문항 안팎을 바로 만들어요.</p>
        <a class="pf-btn" href="${href("practice/")}">${IC.play}약점 집중 시작</a>`;
      box.classList.add("on");
    }).catch(() => {});
    if (window.MocklabPractice) return go();
    const s = document.createElement("script");
    s.src = href("assets/practice.js");
    s.onload = go;
    document.body.appendChild(s);
  }

  /* ---------------------------------------------------------------- 공식 모의고사 상세 */
  async function detail(app) {
    let it = BYKEY[app.dataset.key];
    if (!it) { await allOfficial(); it = BYKEY[app.dataset.key]; }   // [ia-nav]
    if (!it) return;
    const runs = localRuns(it).sort((a, b) => b.at - a.at);
    if (runs.length) {
      const best = runs.reduce((a, b) => (b.score / (b.max || 1) > a.score / (a.max || 1) ? b : a));
      $("#lb-best").textContent = best.score + (it.adapter === "teps" ? "" : "점");
      $("#lb-runs").textContent = runs.length + "번";
      $("#lb-hist-note").textContent = "이 브라우저에서 푼 기록";
      $("#lb-hist").innerHTML = runs.slice(0, 5).map((r) => `<li><span>${esc(fmtDate(r.at))}${r.label ? " · " + esc(r.label) : ""}</span><b>${r.score}<small> / ${r.max}</small></b></li>`).join("");
    }
    // 풀던 시험이 있으면 실전 단추를 '이어서 풀기'로
    const c = continueItems(8).find((x) => x.kind === "run" && x.title === it.title);
    if (c) { const b = $("#lb-play"); b.innerHTML = IC.resume + "이어서 풀기"; b.insertAdjacentHTML("afterend", `<span class="lb-resume-s">${esc(c.sub)}</span>`); }
    ctaBar(app);
    const bk = await backend();
    if (!bk.available) {
      const p = $("#lb-board-p");
      if (p) p.innerHTML = `<h3>순위표</h3><p class="cm-hint">계정 서버가 열리면 로그인한 응시자의 최고 기록 순위표가 여기 보여요.</p>`;
      return;
    }
    try {
      const x = (await officialStats())[it.key];
      $('.cm-big [data-stat="plays"]', app).textContent = x ? (x.plays || 0).toLocaleString("ko-KR") : "0";
      $('.cm-big [data-stat="avg"]', app).textContent = x && x.avg_pct != null ? Math.round(x.avg_pct) + "%" : "–";
    } catch (e) { /* 표시만 */ }
    const el = $("#lb-board");
    if (!el) return;
    try {
      const d = await A().api("official/leaderboard?id=" + encodeURIComponent(it.key));
      el.innerHTML = d.board.length ? `<table class="cm-board"><thead><tr><th>#</th><th>닉네임</th><th>정답률</th><th>시간</th></tr></thead><tbody>${d.board.map((r) =>
        `<tr class="${r.me ? "me" : ""}"><td class="n">${r.rank}</td><td class="nick">${esc(r.nickname)}</td><td class="n">${r.pct}%</td><td class="n">${mmss(r.secs)}</td></tr>`).join("")}</tbody></table>
        ${d.me ? `<p class="cm-hint">내 순위 ${d.me.rank}위 · ${d.me.pct}%</p>` : ""}`
        : `<p class="cm-hint">아직 기록이 없어요. ${bk.user ? "끝까지 풀면 첫 기록으로 올라가요." : `<button type="button" class="cm-linkbtn" data-login>로그인</button>하고 끝까지 풀면 순위표에 올라가요.`}</p>`;
    } catch (e) { el.innerHTML = `<p class="cm-hint">${esc(e.message)}</p>`; }
    app.addEventListener("click", (ev) => { if (ev.target.closest("[data-login]")) A().openLogin(); });
  }

  /* [ia-nav] 상세 페이지: 엄지가 닿는 아래 고정 단추(좁은 화면). 본문 위쪽 실전/연습 단추가 화면 밖일 때만 보인다. */
  function ctaBar(app) {
    const start = $(".lb-start", app);
    if (!start || $(".lb-ctabar")) return;
    const play = $("#lb-play", start), prac = [...start.querySelectorAll("a.cm-btn:not(.primary):not(.ghost)")][0];
    if (!play) return;
    const bar = document.createElement("div");
    bar.className = "lb-ctabar";
    bar.setAttribute("role", "region"); bar.setAttribute("aria-label", "바로 풀기");
    bar.innerHTML = `<a class="cm-btn primary" href="${esc(play.getAttribute("href"))}">${play.innerHTML}</a>${prac ? `<a class="cm-btn" href="${esc(prac.getAttribute("href"))}">연습</a>` : ""}`;
    document.body.appendChild(bar);
    if (!("IntersectionObserver" in window)) { bar.classList.add("on"); return; }
    let seen = true, nearEnd = false;
    const upd = () => bar.classList.toggle("on", !seen && !nearEnd);
    new IntersectionObserver((es) => { seen = es[0].isIntersecting || es[0].boundingClientRect.top > 0; upd(); }).observe(start);
    const foot = $(".lab-foot"); if (foot) new IntersectionObserver((es) => { nearEnd = es[0].isIntersecting; upd(); }).observe(foot);
  }

  window.MocklabLibrary = { data: DATA, root: ROOT, continueItems, localRuns, cardHTML: officialCardHTML, communityCardHTML, contHTML, allOfficial, hasLocal };
  const boot = () => {
    const lib = $('[data-lb="library"]'), det = $('[data-lb="detail"]');
    if (lib) library(lib);
    else if (det) detail(det);
    if ($("#home-continue") || $("#home-popular")) home();
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
