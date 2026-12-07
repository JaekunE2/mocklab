/* 모의고사랩 커뮤니티 화면 — community/*.html · account.html · points.html · me.html(계정 절)
 *  페이지마다 <main id="cm-app" data-page="hub|exam|lecture|upload|rooms|room|admin|account|points|me">.
 *  hub = '모두의 모의고사'(community/index.html): 이용자가 만든 모의고사·강의를 공식 라이브러리와 따로 모은 곳(탭: 모의고사·강의·내 것).
 *  lecture = 이용자 강의(community/lecture.html): assets/lecture-player.js를 음성 합성 모드로 불러 끼운다.
 *  서버: account.js의 MocklabAccount.api() (같은 출처 /api, 쿠키 세션, X-Mocklab 머리글).
 *  백엔드가 없으면(정적 배포·로컬 정적 서버) 깨지지 않고 안내만 보여 준다. 모든 이용자 글은 escape해서 그린다. */
(function () {
  "use strict";
  const app = document.getElementById("cm-app");
  const A = window.MocklabAccount;
  if (!app || !A) return;
  const PAGE = app.dataset.page;
  const ROOT = A.root;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  const qs = new URLSearchParams(location.search);
  const CAT = { lang: "어학", history: "한국사", cert: "자격증", etc: "기타" };
  const DIFF = { 1: "쉬움", 2: "보통", 3: "어려움" };
  const VIS = { public: "공개", unlisted: "링크 공개", private: "비공개" };
  /* 과목 목록은 서버(community/subjects)가 준다 — 올리기·게시 폼·Agent 창·목록 거르기가 같은 목록을 쓴다 */
  let SUBJ = [];
  let SUBJC = null;   // 필요한 화면(허브·올리기·게시 폼)에서만 부른다 — 서버 없는 정적 배포·다른 쪽 페이지에서 쓸데없는 요청이 없게
  const loadSubjects = () => SUBJC || (SUBJC = Promise.resolve().then(() => A.api("community/subjects")).then((d) => { SUBJ = d.subjects || []; }).catch(() => {}));
  const subjectOptions = (val, all) => (all ? `<option value="">모든 과목</option>` : `<option value="">(고르지 않음)</option>`) +
    SUBJ.map((x) => `<option value="${esc(x.id)}"${val && (val === x.id || val === x.label) ? " selected" : ""}>${esc(x.label)}</option>`).join("");
  const subjectNote = (id) => { const x = SUBJ.find((y) => y.id === id || y.label === id); return x && x.note ? x.note : ""; };
  const subjectCategory = (id) => { const x = SUBJ.find((y) => y.id === id || y.label === id); return x ? x.category : ""; };
  const day = (t) => (t ? new Date(t * 1000).toLocaleDateString("ko-KR", { year: "numeric", month: "short", day: "numeric" }) : "");
  const ago = (t) => { const s = Date.now() / 1000 - t; return s < 60 ? "방금" : s < 3600 ? Math.floor(s / 60) + "분 전" : s < 86400 ? Math.floor(s / 3600) + "시간 전" : day(t); };
  const av = (o, cls) => `<span class="cm-av${cls ? " " + cls : ""}" style="--av:${A.color(o.color)}" aria-hidden="true">${esc((o.initial || o.nickname || "?").slice(0, 1))}</span>`;
  const P = (n) => (+n || 0).toLocaleString("ko-KR") + "P";
  const toast = (m, o) => A.toast(m, o);
  const api = (p, o) => A.api(p, o);
  const runUrl = (id, practice) => `${ROOT}exam/run.html?src=community&id=${encodeURIComponent(id)}${practice ? "&mode=practice" : ""}`;
  const examUrl = (id) => `${ROOT}community/exam.html?id=${encodeURIComponent(id)}`;
  const lectureUrl = (id) => `${ROOT}community/lecture.html?id=${encodeURIComponent(id)}`;
  const itemUrl = (e) => (e.kind === "lecture" ? lectureUrl(e.id) : examUrl(e.id));

  function offline() {
    app.innerHTML = `<div class="cm-eyebrow">모두의 모의고사</div><h1 class="cm-h1">${esc(document.title.split(" — ")[0])}</h1>
      <div class="cm-note"><b>계정 서버에 연결되지 않았어요.</b> 모두의 모의고사(이용자가 만든 모의고사·강의)·방·포인트는 계정 서버(API)가 있는 사이트에서 열려요.
      공식 모의고사는 서버 없이도 모두 풀 수 있어요.</div>
      <div class="cm-actions"><a class="cm-btn primary" href="${ROOT}exams.html">모의고사 라이브러리</a><a class="cm-btn" href="${ROOT}index.html">홈으로</a></div>`;
  }
  function needLogin(msg) {
    return `<div class="cm-note"><b>로그인이 필요해요.</b> ${esc(msg || "")} <button type="button" class="cm-btn sm primary" data-login>로그인</button></div>`;
  }
  app.addEventListener("click", (ev) => { const b = ev.target.closest("[data-login]"); if (b) A.openLogin(b.dataset.login || ""); });

  /* =========================================================== 모두의 모의고사 (허브) — 공식 라이브러리와 따로
   *  탭: 모의고사(kind=exam) · 강의(kind=lecture) · 내 것(초안 포함). 검색·분류·정렬은 주소(?tab=&q=&cat=&sort=&tag=)에 남긴다. */
  const LIB = `${ROOT}community/index.html`;
  const LECT_IC = '<svg class="lb-ic" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><rect x="1.8" y="3" width="12.4" height="8.4" rx="1.4"/><path d="M6.6 5.4v3.6l3-1.8z"/><path d="M5 13.6h6"/></svg>';
  function lectureCard(e) {
    const nick = (e.creator && e.creator.nickname) || "알 수 없음";
    const tags = (e.tags || []).slice(0, 3).map((x) => `<span>#${esc(x)}</span>`).join("");
    return `<a class="lb-card is-community is-lecture" href="${lectureUrl(e.id)}" data-src="community" data-id="${esc(e.id)}">
      <div class="lb-chips"><span class="lb-chip c">강의</span><span class="lb-chip">${esc(CAT[e.category] || "기타")}</span><span class="lb-chip lv${+e.difficulty || 1}">${esc(["", "기초", "중급", "심화"][+e.difficulty] || "기초")}</span>${e.visibility === "unlisted" ? `<span class="lb-chip gray">링크 공개</span>` : ""}</div>
      <h3>${esc(e.title)}</h3>
      ${e.description ? `<p class="lb-desc">${esc(e.description)}</p>` : `<p class="lb-desc lb-desc-none">소개가 아직 없어요.</p>`}
      <div class="lb-meta"><span>${LECT_IC}<b>${+e.item_count || 0}</b>장면</span><span>약 <b>${+e.minutes || 1}</b>분</span>${tags}</div>
      <div class="lb-by"><span class="lb-av" style="--av:${A.color(e.creator && e.creator.color)}" aria-hidden="true">${esc(nick.slice(0, 1))}</span><b title="${esc(nick)}">${esc(nick)}</b><span>${esc(day(e.published_at || e.created_at))}</span></div>
      <div class="lb-stats"><span>♥ <b>${+e.likes || 0}</b></span></div></a>`;
  }
  function examCard(e) {
    const nick = (e.creator && e.creator.nickname) || "알 수 없음";
    const tags = (e.tags || []).slice(0, 3).map((x) => `<span>#${esc(x)}</span>`).join("");
    return `<a class="lb-card is-community" href="${examUrl(e.id)}" data-src="community" data-id="${esc(e.id)}">
      <div class="lb-chips"><span class="lb-chip c">모의고사</span><span class="lb-chip">${esc(CAT[e.category] || "기타")}</span>${e.subject ? `<span class="lb-chip">${esc(e.subject)}</span>` : ""}<span class="lb-chip lv${+e.difficulty || 2}">${esc(DIFF[e.difficulty] || "보통")}</span>${e.visibility === "unlisted" ? `<span class="lb-chip gray">링크 공개</span>` : ""}</div>
      <h3>${esc(e.title)}</h3>
      ${e.description ? `<p class="lb-desc">${esc(e.description)}</p>` : `<p class="lb-desc lb-desc-none">소개가 아직 없어요.</p>`}
      <div class="lb-meta"><span><b>${+e.item_count || 0}</b>문항</span>${e.minutes ? `<span><b>${e.minutes}</b>분</span>` : "<span>시간 제한 없음</span>"}${tags}</div>
      <div class="lb-by"><span class="lb-av" style="--av:${A.color(e.creator && e.creator.color)}" aria-hidden="true">${esc(nick.slice(0, 1))}</span><b title="${esc(nick)}">${esc(nick)}</b><span>${esc(day(e.published_at || e.created_at))}</span></div>
      <div class="lb-stats"><span>응시자 <b>${+e.plays || 0}</b></span><span>평균 <b>${e.avg_pct == null ? "–" : Math.round(e.avg_pct) + "%"}</b></span><span>♥ <b>${+e.likes || 0}</b></span><span>★ <b>${e.rating == null ? "–" : e.rating}</b></span></div></a>`;
  }
  async function hub() {
    const st = { tab: ["exam", "lecture", "mine"].includes(qs.get("tab")) ? qs.get("tab") : "exam", q: qs.get("q") || "", cat: qs.get("cat") || qs.get("category") || "",
      sort: ["popular", "new", "top"].includes(qs.get("sort")) ? qs.get("sort") : "popular", tag: qs.get("tag") || "", subject: qs.get("subject") || "", page: 1 };
    await loadSubjects();
    app.innerHTML = `<div class="cm-hub-head"><div><div class="cm-eyebrow">이용자가 만든 모의고사·강의</div><h1 class="cm-h1">모두의 모의고사</h1>
        <p class="cm-lede">이용자가 포인트로 직접 만들어 공개한 <b>나만의 모의고사</b>와 <b>강의</b>를 모았어요. 운영자가 만든 <a href="${ROOT}exams.html">공식 모의고사</a>와는 따로 보여요.
        내가 만든 것을 다른 사람이 끝까지 풀거나 좋아요를 누르면 포인트가 쌓여요.</p></div>
        <div class="cm-actions cm-hub-make"><a class="cm-btn primary" href="${ROOT}agent.html">Agent 창으로 만들기</a><a class="cm-btn" href="${ROOT}community/upload.html">JSON으로 올리기</a><a class="cm-btn ghost" href="${ROOT}community/rooms.html">방</a></div></div>
      <div class="cm-tabs" role="tablist" aria-label="보기">${[["exam", "모의고사"], ["lecture", "강의"], ["mine", "내 것"]].map(([k, v]) => `<button type="button" role="tab" data-tab="${k}" aria-selected="${st.tab === k}">${v}</button>`).join("")}</div>
      <form class="cm-hub-tools" id="cm-hub-f" role="search"><input type="search" name="q" value="${esc(st.q)}" placeholder="제목·태그·만든 사람" aria-label="검색" enterkeyhint="search">
        <select name="cat" aria-label="분류"><option value="">모든 분류</option>${Object.entries(CAT).map(([k, v]) => `<option value="${k}"${st.cat === k ? " selected" : ""}>${v}</option>`).join("")}</select>
        <select name="subject" aria-label="과목">${subjectOptions(st.subject, true)}</select>
        <select name="sort" aria-label="정렬"><option value="popular">인기</option><option value="new">최신</option><option value="top">평점</option></select></form>
      <div class="cm-hub-tags" id="cm-hub-tags"></div>
      <div class="lb-grid" id="cm-hub-grid" aria-live="polite"></div><div id="cm-hub-more"></div>
      <p class="cm-hint" style="margin-top:20px">모두의 모의고사는 이용자가 만든 것으로, 운영자가 정확성을 확인하지 않아요. 틀린 내용·저작권 침해는 각 화면의 신고 단추로 알려 주세요.</p>`;
    const f = $("#cm-hub-f"), grid = $("#cm-hub-grid"), more = $("#cm-hub-more");
    f.sort.value = st.sort;
    let seq = 0;
    const sync = () => {
      $$("[data-tab]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === st.tab)));
      f.hidden = st.tab === "mine"; $("#cm-hub-tags").hidden = st.tab === "mine";
      $('option[value="top"]', f).hidden = st.tab === "lecture"; f.subject.hidden = st.tab === "lecture";
      if (st.tab === "lecture" && st.sort === "top") { st.sort = "popular"; f.sort.value = "popular"; }
      const p = new URLSearchParams();
      if (st.tab !== "exam") p.set("tab", st.tab);
      for (const k of ["q", "cat", "tag", "subject"]) if (st[k]) p.set(k, st[k]);
      if (st.sort !== "popular") p.set("sort", st.sort);
      history.replaceState(null, "", location.pathname + (p.toString() ? "?" + p : ""));
    };
    async function load(append) {
      const my = ++seq;
      sync();
      if (!append) { st.page = 1; grid.innerHTML = `<p class="cm-hint">불러오는 중…</p>`; more.innerHTML = ""; }
      if (st.tab === "mine") return mine(my);
      const p = new URLSearchParams({ sort: st.sort, page: String(st.page), limit: "24" });
      if (st.q) p.set("q", st.q); if (st.cat) p.set("category", st.cat); if (st.tag) p.set("tag", st.tag); if (st.subject) p.set("subject", st.subject);
      try {
        const d = await api((st.tab === "lecture" ? "community/lectures?" : "community/exams?") + p);
        if (my !== seq) return;
        const html = (d.exams || []).map(st.tab === "lecture" ? lectureCard : examCard).join("");
        if (append) grid.insertAdjacentHTML("beforeend", html); else grid.innerHTML = html || `<div class="cm-empty-big"><b>${st.q || st.cat || st.tag || st.subject ? "맞는 것이 없어요." : st.tab === "lecture" ? "아직 공개된 강의가 없어요." : "아직 공개된 모의고사가 없어요."}</b>
          <span>${st.q || st.cat || st.tag || st.subject ? "검색어나 분류를 바꿔 보세요. " : ""}포인트로 직접 만들어 첫 번째로 공개해 보세요.</span><a class="cm-btn primary sm" href="${ROOT}agent.html${st.tab === "lecture" ? "#lecture" : ""}">${st.tab === "lecture" ? "강의 만들기" : "모의고사 만들기"}</a></div>`;
        more.innerHTML = d.more ? `<button type="button" class="cm-btn" data-hub-more>더 보기</button>` : "";
        if (!append) $("#cm-hub-tags").innerHTML = (d.tags || []).slice(0, 14).map((x) => `<button type="button" class="lb-tag" data-tag="${esc(x.tag)}" aria-pressed="${st.tag === x.tag}">#${esc(x.tag)}<small>${x.n}</small></button>`).join("");
      } catch (e) { if (my === seq) grid.innerHTML = `<p class="cm-err">${esc(e.message)}</p>`; }
    }
    async function mine(my) {
      if (!A.user) { grid.innerHTML = needLogin("내가 만든 모의고사·강의(초안 포함)를 보려면 로그인해 주세요."); return; }
      try {
        const d = await api("me/exams");
        if (my !== seq) return;
        grid.innerHTML = d.exams.length ? `<ul class="cm-list cm-mine-list">${d.exams.map(mineLi).join("")}</ul>`
          : `<div class="cm-empty-big"><b>아직 만든 것이 없어요.</b><span>포인트로 Agent 창에서 모의고사나 강의를 만들면 초안이 여기 쌓여요. 게시하면 기본으로 모두에게 공개돼요.</span><a class="cm-btn primary sm" href="${ROOT}agent.html">만들러 가기</a></div>`;
      } catch (e) { grid.innerHTML = `<p class="cm-err">${esc(e.message)}</p>`; }
    }
    app.addEventListener("click", (ev) => {
      const tb = ev.target.closest("[data-tab]");
      if (tb) { st.tab = tb.dataset.tab; st.tag = ""; load(); return; }
      const tg = ev.target.closest("[data-tag]");
      if (tg) { st.tag = st.tag === tg.dataset.tag ? "" : tg.dataset.tag; load(); return; }
      if (ev.target.closest("[data-hub-more]")) { st.page++; load(true); }
    });
    let timer = 0;
    f.addEventListener("input", (ev) => { if (ev.target.name === "q") { clearTimeout(timer); timer = setTimeout(() => { st.q = f.q.value.trim(); load(); }, 250); } else { st[ev.target.name] = ev.target.value; load(); } });
    f.addEventListener("submit", (ev) => { ev.preventDefault(); st.q = f.q.value.trim(); load(); });
    A.on("account", () => { if (st.tab === "mine") load(); });
    load();
  }
  const mineLi = (e) => `<li><div class="t"><a href="${itemUrl(e)}">${e.kind === "lecture" ? `<span class="cm-chip gray">강의</span> ` : ""}${esc(e.title)}</a><div class="s">${e.status === "draft" ? "초안(나만 보임)" : VIS[e.visibility]}${e.status === "hidden" ? " · 숨김(검토 중)" : ""} · ${e.kind === "lecture" ? `${e.item_count}장면 · 약 ${e.minutes || 1}분` : `${e.item_count}문항 · 응시자 ${e.plays}`} · ♥ ${e.likes} · 받은 포인트 ${P(e.earned)}</div></div>${e.status === "draft" ? `<a class="cm-btn sm primary" href="${itemUrl(e)}">게시하기</a>` : ""}</li>`;

  /* =========================================================== 상세 */
  async function exam() {
    const id = (qs.get("id") || "").replace(/[^a-z0-9-]/g, "");
    if (!id) { app.innerHTML = `<p class="cm-err">모의고사 id가 없어요.</p>`; return; }
    let d;
    try { d = (await api("community/exams/" + id)).exam; if (d.kind === "lecture") { location.replace(lectureUrl(id)); return; } }
    catch (e) {
      app.innerHTML = `<div class="cm-crumb"><a href="${ROOT}exams.html">모의고사 라이브러리</a><span aria-hidden="true">/</span><a href="${LIB}">모두의 모의고사</a></div><h1 class="cm-h1">모의고사를 열 수 없어요</h1><div class="cm-note">${esc(e.message)}</div>
        ${e.status === 401 || (e.status === 404 && !A.user) ? needLogin("비공개·초안 모의고사는 만든 사람만 볼 수 있어요.") : ""}<a class="cm-btn" href="${LIB}">모두의 모의고사 보기</a>`;
      return;
    }
    document.title = `${d.title} — 모두의 모의고사 — 모의고사랩`;
    const draft = d.status === "draft";
    // 공식 모의고사 상세(exam/<시험>-<회차>.html, tools/library_pages.py)와 같은 틀: 칩 → 제목 → 만든 사람 → 실전/연습 → 소개 → 형식 → 통계·순위표
    app.innerHTML = `<nav class="cm-crumb" aria-label="위치"><a href="${LIB}">모두의 모의고사</a><span aria-hidden="true">/</span><span>${esc(d.title)}</span></nav>
      <div class="lb-chips lg"><span class="lb-chip c">모두의 모의고사 · 이용자 제작</span><span class="lb-chip">${esc(CAT[d.category] || "기타")}</span><span class="lb-chip lv${+d.difficulty || 2}">난이도 ${esc(DIFF[d.difficulty] || "보통")}</span>${d.visibility !== "public" ? `<span class="lb-chip gray">${VIS[d.visibility]}</span>` : ""}${draft ? `<span class="lb-chip warn">초안 · 나만 보여요</span>` : ""}${d.status === "hidden" ? `<span class="lb-chip warn">숨김(검토 중)</span>` : ""}${d.source === "agent" ? `<span class="lb-chip gray">Agent 창으로 만듦</span>` : ""}</div>
      <h1 class="cm-h1">${esc(d.title)}</h1>
      <div class="cm-by lb-by lg">${av(d.creator)}<b title="${esc(d.creator.nickname)}">${esc(d.creator.nickname)}</b><span>${draft ? "만든 날 " + day(d.created_at) : day(d.published_at) + " 공개"} · 운영자 미확인</span></div>
      <div class="cm-detail">
        <div>
          ${draft ? `<div id="cm-publish"></div>` : ""}
          <div class="cm-actions lb-start" style="margin-top:14px"><a class="cm-btn primary" href="${runUrl(id)}" id="cm-play"><svg class="lb-ic" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M5 3.5v9l7.5-4.5z"/></svg>실전으로 풀기</a><a class="cm-btn" href="${runUrl(id, true)}">문항별 연습</a>
            ${!d.mine && !draft ? `<button type="button" class="cm-btn" id="cm-like" aria-pressed="${!!d.liked}">♥ 좋아요 <span>${d.likes}</span></button>` : ""}
            ${!d.mine ? `<button type="button" class="cm-btn ghost" id="cm-report">신고</button>` : ""}
            ${A.user && !draft ? `<button type="button" class="cm-btn ghost" id="cm-addroom">방에 담기</button>` : ""}</div>
          ${d.description ? `<div class="cm-desc">${esc(d.description)}</div>` : ""}
          <div class="lb-meta lg" style="margin:8px 0 16px"><span><b>${d.item_count}</b>문항</span><span>${d.minutes ? `<b>${d.minutes}</b>분` : "시간 제한 없음"}</span><span>난이도 ${esc(DIFF[d.difficulty] || "보통")}</span>${d.tags.map((t) => `<a class="lb-tag" href="${LIB}?tag=${encodeURIComponent(t)}">#${esc(t)}</a>`).join("")}</div>
          <section class="cm-sec" aria-labelledby="cm-s-sample"><h2 id="cm-s-sample">첫 문항 미리 보기 <small>정답·해설은 풀고 나서</small></h2>${sampleHTML(d.sample)}</section>
          <div id="cm-owner"></div>
          <section class="cm-sec" aria-labelledby="cm-s-com"><h2 id="cm-s-com">댓글 <small id="cm-com-n">${d.comments}</small></h2><div id="cm-comments"></div></section>
          <p class="cm-hint" style="margin-top:24px">이 모의고사는 이용자가 만든 것으로, 운영자가 정확성을 확인하지 않았어요. 저작권 침해·잘못된 내용은 신고해 주세요(<a href="${ROOT}terms.html">이용약관</a>).</p>
        </div>
        <aside>
          <div class="cm-panel"><div class="cm-big"><div><span>응시자</span><b>${d.plays}</b></div><div><span>평균 정답률</span><b>${d.avg_pct == null ? "–" : d.avg_pct + "%"}</b></div><div><span>좋아요</span><b id="cm-likes-n">${d.likes}</b></div><div><span>평점</span><b id="cm-rating">${d.rating == null ? "–" : "★" + d.rating}</b></div></div>
            ${!d.mine && !draft ? `<h3>별점 주기</h3><div class="cm-stars" id="cm-stars" role="group" aria-label="별점">${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-star="${n}" aria-label="${n}점" class="${d.my_rating >= n ? "on" : ""}">★</button>`).join("")}</div><p class="cm-hint" style="font-size:12.5px;margin:4px 0 0">끝까지 푼 뒤에 줄 수 있어요.</p>` : ""}
            ${d.mine ? `<p class="cm-hint" style="margin:0">이 모의고사로 받은 포인트 <b>${P(d.earned)}</b></p>` : ""}</div>
          <div class="cm-panel"><h3>순위표 <small class="cm-hint">최고 정답률 · 닉네임만</small></h3><div id="cm-board"><p class="cm-hint">불러오는 중…</p></div></div>
        </aside>
      </div>`;
    if (draft && d.mine) { await loadSubjects(); publishForm(d); }
    if (d.mine && !draft) ownerTools(d);
    board(id); comments(id);
    const like = $("#cm-like");
    if (like) like.addEventListener("click", async () => {
      if (!A.user) return A.openLogin("좋아요를 누르려면 로그인해 주세요.");
      const on = like.getAttribute("aria-pressed") !== "true";
      try { const r = await api(`community/exams/${id}/like`, { json: { on } }); like.setAttribute("aria-pressed", String(r.liked)); like.querySelector("span").textContent = r.likes; $("#cm-likes-n").textContent = r.likes; }
      catch (e) { toast(e.message); }
    });
    const stars = $("#cm-stars");
    if (stars) stars.addEventListener("click", async (ev) => {
      const b = ev.target.closest("[data-star]"); if (!b) return;
      if (!A.user) return A.openLogin("별점을 주려면 로그인해 주세요.");
      try { const r = await api(`community/exams/${id}/rate`, { json: { stars: +b.dataset.star } }); $$("[data-star]", stars).forEach((x) => x.classList.toggle("on", +x.dataset.star <= r.stars)); $("#cm-rating").textContent = "★" + r.rating; toast("별점을 남겼어요."); }
      catch (e) { toast(e.message); }
    });
    const rep = $("#cm-report");
    if (rep) rep.addEventListener("click", () => reportDialog("exam", id));
    const ar = $("#cm-addroom");
    if (ar) ar.addEventListener("click", () => addToRoom(id));
  }

  function sampleHTML(s) {
    if (!s || !s.item) return `<p class="cm-hint">미리 볼 문항이 없어요.</p>`;
    const it = s.item, L = s.letters || "①②③④⑤";
    const opts = it.options || it.sentences || (it.segments || []).map((g) => (typeof g === "string" ? g : g.text)) || [];
    const stem = it.question || it.stem || it.instruction || "";
    const src = it.source ? (Array.isArray(it.source) ? it.source : [it.source]).map((o) => `<div class="doc">${esc(o.text || (o.rows || []).map((r) => r.join(" | ")).join("\n"))}${o.credit ? `\n— ${esc(o.credit)}` : ""}</div>`).join("") : "";
    return `<div class="cm-sample">${s.set && s.set.doc ? `<div class="doc">${esc(s.set.title ? s.set.title + "\n" : "")}${esc(s.set.doc)}</div>` : ""}${it.passage ? `<div class="doc">${esc(it.passage)}</div>` : ""}${src}
      ${(it.dialogue || []).map((x) => `<div><b>${esc(x.spk)}:</b> ${esc(x.text)}</div>`).join("")}<b>${it.n}.</b> ${esc(stem)}
      <ol>${opts.map((o, i) => `<li>${esc(L[i] || i + 1)} ${esc(o)}</li>`).join("")}</ol></div>`;
  }

  async function board(id) {
    const el = $("#cm-board");
    try {
      const d = await api(`community/exams/${id}/leaderboard`);
      el.innerHTML = d.board.length ? `<table class="cm-board"><thead><tr><th>#</th><th>닉네임</th><th>정답률</th><th>시간</th></tr></thead><tbody>${d.board.map((r) =>
        `<tr class="${r.me ? "me" : ""}"><td class="n">${r.rank}</td><td>${esc(r.nickname)}${r.creator ? ` <span class="cm-chip gray">만든 사람</span>` : ""}</td><td class="n">${r.pct}%</td><td class="n">${Math.floor(r.secs / 60)}:${String(r.secs % 60).padStart(2, "0")}</td></tr>`).join("")}</tbody></table>
        ${d.me ? `<p class="cm-hint">내 순위 ${d.me.rank}위 · ${d.me.pct}%</p>` : ""}` : `<p class="cm-hint">아직 기록이 없어요. 로그인하고 끝까지 풀면 올라가요.</p>`;
    } catch (e) { el.innerHTML = `<p class="cm-err">${esc(e.message)}</p>`; }
  }

  async function comments(id) {
    const el = $("#cm-comments");
    const draw = async () => {
      try {
        const d = await api(`community/exams/${id}/comments`);
        $("#cm-com-n").textContent = d.comments.length;
        el.innerHTML = (A.user ? `<form class="cm-form" id="cm-com-f" style="margin-bottom:8px"><label class="cm-field"><span>댓글 쓰기 <small>500자까지 · 욕설·광고·개인정보는 지워져요</small></span><textarea class="prose" name="body" maxlength="500" required></textarea></label><div><button class="cm-btn primary sm" type="submit">남기기</button></div></form>`
          : `<p class="cm-hint"><button type="button" class="cm-linkbtn" data-login="댓글을 쓰려면 로그인해 주세요.">로그인</button>하면 댓글을 쓸 수 있어요.</p>`) +
          `<ul class="cm-comments">${d.comments.map((m) => `<li><div class="head">${av(m)}<b>${esc(m.nickname)}</b>${m.by_creator ? `<span class="cm-chip gray">만든 사람</span>` : ""}<span>${ago(m.created_at)}</span>
            ${m.mine ? `<button type="button" class="cm-linkbtn" data-delc="${esc(m.id)}">지우기</button>` : A.user ? `<button type="button" class="cm-linkbtn" data-repc="${esc(m.id)}">신고</button>` : ""}</div><div class="body">${esc(m.body)}</div></li>`).join("")}</ul>`;
      } catch (e) { el.innerHTML = `<p class="cm-err">${esc(e.message)}</p>`; }
    };
    el.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      try { await api(`community/exams/${id}/comments`, { json: { body: ev.target.body.value } }); draw(); } catch (e) { toast(e.message); }
    });
    el.addEventListener("click", async (ev) => {
      const del = ev.target.closest("[data-delc]"), rp = ev.target.closest("[data-repc]");
      if (del) { try { await api(`community/comments/${del.dataset.delc}`, { method: "DELETE" }); draw(); } catch (e) { toast(e.message); } }
      if (rp) reportDialog("comment", rp.dataset.repc);
    });
    draw();
  }

  function reportDialog(type, id) {
    if (!A.user) return A.openLogin("신고하려면 로그인해 주세요.");
    const box = document.createElement("div");
    box.className = "acct-sheet";
    box.innerHTML = `<div class="acct-sheet-card" role="dialog" aria-modal="true" aria-labelledby="cm-rep-t"><div class="acct-sheet-h"><h2 id="cm-rep-t">신고하기</h2><button type="button" class="acct-x" data-x aria-label="닫기"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg></button></div>
      <form class="acct-sheet-b cm-form"><div class="cm-radio">${[["wrong", "정답·해설이 틀렸어요"], ["copyright", "저작권 침해(기출·교재를 그대로 옮김)"], ["abuse", "욕설·혐오·불쾌한 내용"], ["spam", "광고·도배"], ["privacy", "개인정보 노출"], ["other", "그 밖의 문제"]]
        .map(([k, v], i) => `<label><input type="radio" name="reason" value="${k}"${i ? "" : " checked"}><div><b>${v}</b></div></label>`).join("")}</div>
        <label class="cm-field"><span>자세히 <small>(선택, 500자)</small></span><textarea class="prose" name="detail" maxlength="500"></textarea></label>
        <p class="cm-hint" style="margin:0">신고가 3건 쌓이면 운영자가 검토할 때까지 숨겨져요. 허위 신고를 되풀이하면 이용이 제한될 수 있어요.</p>
        <div class="cm-row"><button class="cm-btn primary" type="submit">신고 보내기</button><button class="cm-btn" type="button" data-x>취소</button></div></form></div>`;
    document.body.appendChild(box);
    const close = () => box.remove();
    box.addEventListener("click", (ev) => { if (ev.target === box || ev.target.closest("[data-x]")) close(); });
    box.querySelector("form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const f = ev.target;
      try {
        const r = await api(type === "exam" ? `community/exams/${id}/report` : type === "room" ? `rooms/${id}/report` : `community/comments/${id}/report`, { json: { reason: f.reason.value, detail: f.detail.value } });
        close(); toast(r.already ? "이미 신고했어요." : r.hidden ? "신고했어요. 검토할 때까지 숨겨졌어요." : "신고했어요. 운영자가 확인할게요.");
      } catch (e) { toast(e.message); }
    });
    const first = box.querySelector("input"); if (first) first.focus();
  }

  async function addToRoom(examId) {
    try {
      const d = await api("me/rooms");
      const mine = d.rooms.filter((r) => r.role === "owner");
      if (!mine.length) { toast("내가 만든 방이 없어요. 방을 먼저 만들어 주세요.", { action: "방 만들기", onAction: () => (location.href = ROOT + "community/rooms.html#new") }); return; }
      const box = document.createElement("div");
      box.className = "acct-sheet";
      box.innerHTML = `<div class="acct-sheet-card" role="dialog" aria-modal="true" aria-labelledby="cm-ar-t"><div class="acct-sheet-h"><h2 id="cm-ar-t">방에 담기</h2><button type="button" class="acct-x" data-x aria-label="닫기"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg></button></div>
        <form class="acct-sheet-b cm-form"><label class="cm-field"><span>방</span><select name="room">${mine.map((r) => `<option value="${esc(r.id)}">${esc(r.name)}</option>`).join("")}</select></label>
        <label class="cm-field"><span>꼬리표 <small>(선택, 예: 이번 주 모의고사)</small></span><input name="label" maxlength="30"></label>
        <button class="cm-btn primary" type="submit">담기</button></form></div>`;
      document.body.appendChild(box);
      box.addEventListener("click", (ev) => { if (ev.target === box || ev.target.closest("[data-x]")) box.remove(); });
      box.querySelector("form").addEventListener("submit", async (ev) => {
        ev.preventDefault();
        try { await api(`rooms/${ev.target.room.value}/exams`, { json: { exam_id: examId, label: ev.target.label.value } }); box.remove(); toast("방에 담았어요."); }
        catch (e) { toast(e.message); }
      });
    } catch (e) { toast(e.message); }
  }

  /* 초안 게시 (Agent 창에서 만든 시험 · 겹침 검사 결과 보여 주기) */
  function overlapHTML(rep, title) {
    if (!rep) return "";
    return `<div class="cm-report"><b>${esc(title)}</b>: ${rep.ok ? "통과" : "통과 못 함"} · 겹침 ${(rep.ratio * 100).toFixed(1)}% · 가장 길게 같은 구간 ${rep.longest_span}어절${(rep.reasons || []).length ? `<ul>${rep.reasons.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>` : ""}</div>`;
  }
  function publishForm(d) {
    const el = $("#cm-publish");
    const ov = d.overlap || {};
    const lec = d.kind === "lecture";
    el.innerHTML = `<div class="cm-panel"><h3>모두의 모의고사에 게시하기</h3>
      <p class="cm-hint" style="margin-top:0">아직 초안이라 나만 볼 수 있어요. ${lec ? "공개하면 다른 사람이 이 강의를 볼 수 있고, 좋아요를 받을 때마다 포인트가 쌓여요." : "공개하면 다른 사람이 풀 수 있고, 다른 사람이 끝까지 풀 때마다 포인트를 받아요."} 기본은 <b>공개</b>예요.</p>
      ${d.source === "agent" ? `<div class="cm-note${ov.base && ov.base.ok ? " ok" : " warn"}">${overlapHTML(ov.base, "자료와의 겹침 검사")}${ov.own ? overlapHTML(ov.own, "‘자료는 내가 쓴 글’로 볼 때(지문·자료 상자 제외)") : ""}</div>` : ""}
      ${d.official ? `<div class="cm-note${d.official.ok ? " ok" : " warn"}">${overlapHTML(d.official, "공식 모의고사 문항과의 겹침")}</div>` : ""}
      <form class="cm-form" id="cm-pub-f">
        <label class="cm-field"><span>제목</span><input name="title" maxlength="80" value="${esc(d.title)}" required></label>
        <label class="cm-field"><span>소개 <small>(무엇을 다루는지, 누구에게 맞는지)</small></span><textarea class="prose" name="description" maxlength="1000">${esc(d.description || "")}</textarea></label>
        <div class="cm-two"><label class="cm-field"><span>분류</span><select name="category">${Object.entries(CAT).map(([k, v]) => `<option value="${k}"${d.category === k ? " selected" : ""}>${v}</option>`).join("")}</select></label>
          <label class="cm-field"><span>${lec ? "수준" : "난이도"}</span><select name="difficulty">${[1, 2, 3].map((n) => `<option value="${n}"${d.difficulty === n ? " selected" : ""}>${lec ? ["", "기초", "중급", "심화"][n] : DIFF[n]}</option>`).join("")}</select></label></div>
        ${lec ? "" : `<label class="cm-field"><span>과목 <small>(목록에서 과목별로 찾을 수 있어요)</small></span><select name="subject">${subjectOptions(d.subject)}</select></label><div class="cm-note warn" id="cm-pub-subj" hidden></div>`}
        <label class="cm-field"><span>태그 <small>(쉼표로, 8개까지)</small></span><input name="tags" maxlength="120" value="${esc(d.tags.join(", "))}" placeholder="예: 한국사, 조선후기, 근현대사"></label>
        <p class="cm-hint" style="margin:0">제목·소개·태그에는 전화번호·이메일 같은 개인정보나 욕설을 쓸 수 없어요.</p>
        <div class="cm-radio" role="radiogroup" aria-label="공개 범위">
          <label><input type="radio" name="visibility" value="public" checked><div><b>공개 (기본)</b><span>모두의 모의고사 목록·검색에 나와요.</span></div></label>
          <label><input type="radio" name="visibility" value="unlisted"><div><b>링크 공개</b><span>목록에는 안 나오고 주소를 아는 사람만 ${lec ? "봐요" : "풀어요"}.</span></div></label>
          <label><input type="radio" name="visibility" value="private"><div><b>비공개로 게시</b><span>나만 ${lec ? "봐요" : "풀어요"}. 포인트 50P (유료 플랜이 생기면 플랜 기능).</span></div></label>
        </div>
        ${d.source === "agent" ? `<label class="cm-check"><input type="checkbox" name="own_writing"><span>첨부한 자료는 <b>내가 직접 쓴 글</b>이에요 (${lec ? "자료와의 겹침 검사를 건너뛰어요" : "지문·자료 상자를 겹침 검사에서 빼요"}).</span></label>` : ""}
        <label class="cm-check"><input type="checkbox" name="attest" required><span>이 ${lec ? "강의" : "모의고사"}는 내가 직접 만들었거나 올릴 권리가 있고, 기출·교재 문장을 그대로 옮기지 않았어요. 다른 이용자가 이 사이트에서 풀 수 있게 하는 데 동의해요(<a href="${ROOT}terms.html">이용약관</a> 6조).</span></label>
        <div class="cm-errors" id="cm-pub-err" hidden></div>
        <div class="cm-row"><button class="cm-btn primary" type="submit">게시하기</button>${lec ? "" : `<a class="cm-btn" href="${runUrl(d.id)}">먼저 풀어 보기</a>`}</div>
      </form></div>`;
    const pf = $("#cm-pub-f");
    if (pf.subject) {
      const sj = () => { const n = subjectNote(pf.subject.value); const box = $("#cm-pub-subj"); box.hidden = !n; box.textContent = n; const c = subjectCategory(pf.subject.value); if (c) pf.category.value = c; };
      pf.subject.addEventListener("change", sj); if (pf.subject.value) sj();
    }
    $("#cm-pub-f").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const f = ev.target, err = $("#cm-pub-err");
      err.hidden = true;
      try {
        const r = await api(`community/exams/${d.id}/publish`, { json: { title: f.title.value, description: f.description.value, category: f.category.value, difficulty: +f.difficulty.value, subject: f.subject ? f.subject.value : undefined,
          tags: f.tags.value, visibility: f.visibility.value, own_writing: !!(f.own_writing && f.own_writing.checked), attest: f.attest.checked } });
        toast(r.visibility === "private" ? "비공개로 게시했어요." : "모두의 모의고사에 게시했어요!");
        setTimeout(() => location.reload(), 400);
      } catch (e) {
        err.hidden = false;
        const rep = e.data && e.data.report;
        const list = e.data && e.data.errors;
        err.innerHTML = esc(e.message) + (list ? `<ul>${list.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : "") + (rep ? overlapHTML(rep, "검사 결과") : "");
      }
    });
  }

  function ownerTools(d) {
    const what = d.kind === "lecture" ? "강의" : "모의고사";
    $("#cm-owner").innerHTML = `<section class="cm-sec" aria-labelledby="cm-s-own"><h2 id="cm-s-own">내 ${what} 관리</h2><form class="cm-form" id="cm-own-f">
      <label class="cm-field"><span>제목</span><input name="title" maxlength="80" value="${esc(d.title)}"></label>
      <label class="cm-field"><span>소개</span><textarea class="prose" name="description" maxlength="1000">${esc(d.description || "")}</textarea></label>
      <div class="cm-two"><label class="cm-field"><span>태그</span><input name="tags" value="${esc(d.tags.join(", "))}"></label>
      <label class="cm-field"><span>공개 범위</span><select name="visibility">${Object.entries(VIS).map(([k, v]) => `<option value="${k}"${d.visibility === k ? " selected" : ""}>${v}${k === "private" ? " (50P)" : ""}</option>`).join("")}</select></label></div>
      <div class="cm-row"><button class="cm-btn primary" type="submit">저장</button><button class="cm-btn danger" type="button" id="cm-del">${what} 지우기</button></div></form></section>`;
    $("#cm-own-f").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const f = ev.target;
      const body = { title: f.title.value, description: f.description.value, tags: f.tags.value };
      if (f.visibility.value !== d.visibility) body.visibility = f.visibility.value;
      try { await api(`community/exams/${d.id}`, { method: "PATCH", json: body }); toast("저장했어요."); setTimeout(() => location.reload(), 300); } catch (e) { toast(e.message); }
    });
    $("#cm-del").addEventListener("click", async (ev) => {
      const b = ev.currentTarget;
      if (!b.dataset.armed) { b.dataset.armed = "1"; b.textContent = "한 번 더 누르면 지워져요(되돌릴 수 없음)"; return; }
      try { await api(`community/exams/${d.id}`, { method: "DELETE" }); location.href = LIB + "?tab=mine"; } catch (e) { toast(e.message); }
    });
  }

  /* =========================================================== 올리기 */
  const EXAMPLE = { schema: "mocklab-exam/1", title: "조선 후기 문화 미니 모의고사", lang: "ko", letters: "①②③④⑤", omr_letters: "12345",
    timing: { mode: "total", minutes: 10 }, scoring: { type: "per-item", default_pts: 1 },
    sections: [{ id: "A", name: "기본 문항", color: "g", parts: [{ label: "5지선다", directions: "물음에 알맞은 답을 고르시오.", items: [
      { n: 1, tag: "조선 후기 문화", question: "다음 중 조선 후기 서민 문화에 해당하는 것은?", options: ["판소리", "향가", "경기체가", "가전체 문학", "고려가요"], a: 0, e: "판소리는 조선 후기 서민층의 성장과 함께 널리 퍼진 공연 예술이다." },
      { n: 2, tag: "자료 해석", type: "source-based", question: "자료의 밑줄 친 '이 기구'로 옳은 것은?", source: { kind: "text", text: "이 기구는 국경 지대의 군사 문제를 협의하기 위해 설치되었으나, 이후 국정 전반을 총괄하는 최고 기구가 되었다.", credit: "출제자 작성" },
        options: ["비변사", "의정부", "승정원", "홍문관", "사헌부"], a: 0, e: "비변사는 처음 국방 문제를 다루는 임시 기구였으나 임진왜란 뒤 최고 기구가 되었다." },
    ] }] }] };
  /* ---- CSV(엑셀) → 범용 시험 JSON. 첫 줄은 머리글(번호·유형·지문·문제·보기1~5·정답·해설, 선택: 묶음·공통지문). 정답은 1부터 */
  const CSV_HEAD = ["번호", "유형", "묶음", "공통지문", "지문", "문제", "보기1", "보기2", "보기3", "보기4", "보기5", "정답", "해설"];
  const CSV_ALIAS = { n: "번호", no: "번호", tag: "유형", type: "유형", set: "묶음", group: "묶음", doc: "공통지문", passage: "지문", question: "문제", q: "문제",
    answer: "정답", a: "정답", ans: "정답", explanation: "해설", e: "해설", "유형(tag)": "유형", "문제번호": "번호", "공통 지문": "공통지문", "묶음지문": "공통지문" };
  function csvRows(text) {
    const rows = []; let row = [], cur = "", q = false;
    text = String(text).replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
      else if (ch === '"' && !cur) q = true;
      else if (ch === "," || ch === "\t") { row.push(cur); cur = ""; }
      else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cur); rows.push(row); row = []; cur = ""; }
      else cur += ch;
    }
    if (q) throw new Error("따옴표(\")가 닫히지 않았어요. 칸 안에 큰따옴표를 쓰려면 \"\"처럼 두 번 써 주세요.");
    if (cur || row.length) { row.push(cur); rows.push(row); }
    return rows.filter((r) => r.some((x) => String(x).trim()));
  }
  function csvToExam(text, opt) {
    opt = opt || {};
    const rows = csvRows(text);
    if (rows.length < 2) throw new Error("CSV에 문항이 없어요. 첫 줄은 머리글, 둘째 줄부터 문항이에요.");
    const head = rows[0].map((h) => { const k = String(h).trim().replace(/\s+/g, ""); return CSV_ALIAS[k.toLowerCase()] || CSV_ALIAS[k] || k; });
    for (const need of ["문제", "정답", "해설"]) if (!head.includes(need)) throw new Error(`머리글에 '${need}' 칸이 없어요. 양식 파일의 첫 줄을 그대로 쓰세요(받은 머리글: ${rows[0].join(" | ").slice(0, 120)}).`);
    if (!head.includes("보기1") || !head.includes("보기2")) throw new Error("머리글에 '보기1', '보기2' …칸이 필요해요.");
    const idx = (k) => head.indexOf(k);
    const get = (r, k) => (idx(k) < 0 ? "" : String(r[idx(k)] == null ? "" : r[idx(k)]).trim());
    const LET = { "①": 1, "②": 2, "③": 3, "④": 4, "⑤": 5, a: 1, b: 2, c: 3, d: 4, e: 5, A: 1, B: 2, C: 3, D: 4, E: 5 };
    const items = []; let maxOpt = 0, prevSet = null; const parts = []; let curPart = null;
    if (rows.length - 1 > 150) throw new Error(`문항이 너무 많아요(${rows.length - 1}개). 한 번에 150문항까지 올릴 수 있어요.`);
    rows.slice(1).forEach((r, i) => {
      const line = i + 2;
      const opts = ["보기1", "보기2", "보기3", "보기4", "보기5"].map((k) => get(r, k)).filter(Boolean);
      const q = get(r, "문제"), passage = get(r, "지문");
      if (!q && !passage) throw new Error(`${line}행: '문제' 칸이 비었어요.`);
      if (opts.length < 2) throw new Error(`${line}행: 보기가 2개 이상 있어야 해요(지금 ${opts.length}개). 보기는 '보기1'부터 빈칸 없이 채워 주세요.`);
      const ra = get(r, "정답"); let a = LET[ra] || parseInt(ra, 10);
      if (!(a >= 1 && a <= opts.length)) throw new Error(`${line}행: 정답이 '${ra}'인데 1~${opts.length} 중 하나여야 해요(보기 개수 ${opts.length}개, 정답은 1부터 세요).`);
      const ex = get(r, "해설"); if (!ex) throw new Error(`${line}행: '해설'이 비었어요. 해설은 꼭 필요해요.`);
      const nraw = get(r, "번호"), n = nraw ? parseInt(nraw, 10) : i + 1;
      if (!Number.isInteger(n)) throw new Error(`${line}행: 번호가 숫자가 아니에요('${nraw}').`);
      maxOpt = Math.max(maxOpt, opts.length);
      const it = { n, tag: get(r, "유형") || "일반", options: opts, a: a - 1, e: ex };
      if (passage) { it.passage = passage; }
      if (q) it.question = q;
      const set = get(r, "묶음");
      if (set) {
        if (!curPart || !curPart.sets) { curPart = { label: "묶음 문항", sets: [] }; parts.push(curPart); prevSet = null; }
        if (!prevSet || prevSet.title !== set) { prevSet = { title: set, doc: get(r, "공통지문"), items: [] }; curPart.sets.push(prevSet); }
        else if (!prevSet.doc) prevSet.doc = get(r, "공통지문");
        prevSet.items.push(it);
      } else {
        if (!curPart || !curPart.items) { curPart = { label: "문항", items: [] }; parts.push(curPart); }
        prevSet = null; curPart.items.push(it);
      }
    });
    for (const p of parts) for (const st of p.sets || []) if (!st.doc) throw new Error(`묶음 '${st.title}'에 '공통지문'이 없어요. 묶음의 첫 문항 줄에 공통지문을 적어 주세요.`);
    const four = maxOpt <= 4;
    const mins = Math.max(0, Math.min(300, +opt.minutes || 0));
    return { schema: "mocklab-exam/1", title: opt.title || "내 모의고사", lang: opt.lang || "ko", letters: four ? "①②③④" : "①②③④⑤", omr_letters: four ? "1234" : "12345",
      timing: mins ? { mode: "total", minutes: mins } : { mode: "none" }, scoring: { type: "per-item", default_pts: 1 },
      sections: [{ id: "A", name: "문항", color: "g", parts }] };
  }
  const csvEsc = (v) => { v = String(v == null ? "" : v); return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const CSV_SAMPLE = [CSV_HEAD,
    [1, "어휘", "", "", "", "다음 빈칸에 들어갈 가장 알맞은 것은? The manager asked the staff to ____ the report by Friday.", "submit", "submitting", "submission", "submitted", "", 1, "to 뒤에는 동사원형이 온다. 'submit'이 정답이다."],
    [2, "독해", "", "", "공지: 도서관은 8월 한 달 동안 오후 6시에 문을 닫습니다.", "공지에 따르면 8월에 도서관은 몇 시에 닫는가?", "오후 5시", "오후 6시", "오후 7시", "오후 8시", "", 2, "공지의 '오후 6시에 문을 닫습니다'에 근거한다."],
    [3, "독해(묶음)", "묶음1", "To: 전 직원\n제목: 주차장 공사 안내\n다음 주 월요일부터 3일간 본관 주차장을 사용할 수 없습니다. 별관 주차장을 이용해 주세요.", "", "이 글의 목적은?", "공사 일정 안내", "채용 공고", "행사 초대", "사과문", "", 1, "주차장 공사와 대체 주차장을 안내하는 글이다."],
    [4, "독해(묶음)", "묶음1", "", "", "직원들이 이용해야 하는 곳은?", "본관 앞", "지하 2층", "별관 주차장", "정문 앞길", "", 3, "'별관 주차장을 이용해 주세요'라고 했다."]];
  const csvSampleText = () => "﻿" + CSV_SAMPLE.map((r) => r.map(csvEsc).join(",")).join("\r\n") + "\r\n";
  function download(name, text, type) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: type || "text/plain;charset=utf-8" }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  async function readFileText(file) {
    const buf = await file.arrayBuffer();
    try { return new TextDecoder("utf-8", { fatal: true }).decode(buf); }
    catch (e) { return new TextDecoder("euc-kr").decode(buf); }      // 한국어 엑셀의 기본 CSV 저장은 UTF-8이 아니라 CP949
  }
  async function upload() {
    await loadSubjects();
    app.innerHTML = `<div class="cm-crumb"><a href="${LIB}">모두의 모의고사</a><span aria-hidden="true">/</span><span>올리기</span></div>
      <h1 class="cm-h1">모의고사 올리기</h1>
      <p class="cm-lede">직접 만든 모의고사를 올리면 실전 모드·연습 모드·채점·해설이 바로 돼요. 엑셀로 쓴 <b>CSV</b>나 <b>JSON</b> 파일(또는 붙여 넣기)을 받아요. 대화로 만들고 싶으면 <a href="${ROOT}agent.html">Agent 창</a>을 쓰세요.</p>
      <div id="cm-up-login"></div>
      <details class="cm-note cm-guide" open><summary><b>올리는 방법 · 지원하는 문항</b></summary>
        <ol class="cm-steps">
          <li><b>양식 받기</b> — 엑셀(CSV) 양식 또는 JSON 예시를 내려받아요. <span class="cm-btnrow"><button type="button" class="cm-btn sm" id="cm-dl-csv">엑셀(CSV) 양식 받기</button><button type="button" class="cm-btn sm" id="cm-dl-json">JSON 예시 받기</button></span></li>
          <li><b>채우기</b> — 한 줄이 한 문항이에요. <code>보기1</code>~<code>보기5</code>(2개 이상), <code>정답</code>은 <b>1부터</b> 센 번호, <code>해설</code>은 꼭 적어요. 같은 지문을 여러 문항이 같이 쓰면 <code>묶음</code>(이름)과 <code>공통지문</code>을 적어요.</li>
          <li><b>올리기</b> — 파일을 고르거나 아래에 붙여 넣고 <b>형식 검사</b>로 먼저 확인한 뒤 올려요. 엑셀에서 저장할 때는 'CSV UTF-8(쉼표로 분리)'을 권해요(예전 'CSV' 형식도 읽어요).</li>
        </ol>
        <p><b>올릴 수 있는 것</b>: 객관식(4·5지선다), 지문(글·표)이 있는 문항과 지문 묶음, 자료 제시형(글·표 자료, 출처 필요), 틀린 곳 찾기. 한 번에 150문항·1MB까지.<br>
        <b>아직 안 되는 것</b>: <b>듣기(음성) 문항</b>과 <b>그림·사진 자료</b>(파일 저장이 아직 열리지 않았어요). 그래서 <b>토익(TOEIC)은 읽기(RC) 유형 — Part 5·6·7</b>만 올릴 수 있어요.<br>
        <b>쓰면 안 되는 것</b>: 기출·교재·남의 글을 그대로 옮긴 문항, 전화번호·이메일 같은 개인정보, 욕설·광고. 직접 만든 문항만 올려 주세요.</p>
      </details>
      <form class="cm-form" id="cm-up">
        <label class="cm-field"><span>시험 파일 <small>(.csv · .json, 1MB까지)</small></span><input type="file" name="file" accept=".csv,.json,.txt,text/csv,application/json"></label>
        <label class="cm-field"><span>또는 붙여 넣기 <small><button type="button" class="cm-linkbtn" id="cm-example">JSON 예시 넣기</button> · 엑셀에서 표를 복사해 붙여도 돼요(첫 줄은 머리글)</small></span><textarea name="json" spellcheck="false" placeholder='번호,유형,묶음,공통지문,지문,문제,보기1,보기2,보기3,보기4,보기5,정답,해설&#10;1,어휘,,,,"문제 글",가,나,다,라,,2,"해설 글"&#10;&#10;(JSON도 돼요: {"schema":"mocklab-exam/1","title":"…","sections":[…]})'></textarea></label>
        <div class="cm-two"><label class="cm-field"><span>제목 <small>(CSV는 필수)</small></span><input name="title" maxlength="80" placeholder="예: 토익 RC Part 5 미니 모의고사"></label>
          <label class="cm-field"><span>제한 시간 <small>(분, CSV만 · 비우면 없음)</small></span><input name="minutes" type="number" min="0" max="300" inputmode="numeric"></label></div>
        <div class="cm-row"><button type="button" class="cm-btn" id="cm-check">형식 검사</button><span class="cm-hint" id="cm-check-r" aria-live="polite"></span></div>
        <div class="cm-errors" id="cm-up-err" hidden role="alert"></div>
        <div class="cm-note warn" id="cm-up-warn" hidden></div>
        <label class="cm-field"><span>소개</span><textarea class="prose" name="description" maxlength="1000" placeholder="무엇을 다루는지, 누구에게 맞는지"></textarea></label>
        <div class="cm-two"><label class="cm-field"><span>과목</span><select name="subject">${subjectOptions("")}</select></label>
          <label class="cm-field"><span>분류</span><select name="category">${Object.entries(CAT).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></label></div>
        <div class="cm-note warn" id="cm-up-subj" hidden></div>
        <div class="cm-two"><label class="cm-field"><span>난이도</span><select name="difficulty"><option value="1">쉬움</option><option value="2" selected>보통</option><option value="3">어려움</option></select></label>
          <label class="cm-field"><span>태그 <small>(쉼표로, 8개까지)</small></span><input name="tags" maxlength="120"></label></div>
        <div class="cm-radio" role="radiogroup" aria-label="공개 범위">
          <label><input type="radio" name="visibility" value="public" checked><div><b>공개 (기본)</b><span>모두의 모의고사 목록·검색에 나와요.</span></div></label>
          <label><input type="radio" name="visibility" value="unlisted"><div><b>링크 공개</b><span>주소를 아는 사람만 풀어요.</span></div></label>
          <label><input type="radio" name="visibility" value="private"><div><b>비공개</b><span>나만 풀어요. 포인트 50P.</span></div></label>
        </div>
        <label class="cm-check"><input type="checkbox" name="attest"><span>이 모의고사는 <b>내가 직접 만들었거나 올릴 권리가 있어요.</b> 기출 문제·교재·다른 사람의 글을 그대로 옮기지 않았고, 다른 이용자가 이 사이트에서 풀 수 있게 하는 데 동의해요(<a href="${ROOT}terms.html">이용약관</a> 6조). 공식 모의고사(TEPS 등) 문항과 겹치면 자동으로 막혀요. 전화번호·이메일 같은 개인정보는 넣지 않았어요.</span></label>
        <div class="cm-row"><button class="cm-btn primary" type="submit">올리기</button></div>
      </form>`;
    if (!A.user) $("#cm-up-login").innerHTML = needLogin("모의고사를 올리려면 로그인해 주세요.");
    const f = $("#cm-up"), err = $("#cm-up-err"), warn = $("#cm-up-warn");
    let fileName = "";
    const setText = (t, name) => { f.json.value = t; if (name && !f.title.value) f.title.value = name.replace(/\.[^.]+$/, "").slice(0, 80); };
    f.file.addEventListener("change", async () => {
      const file = f.file.files[0]; if (!file) return;
      if (file.size > 1024 * 1024) { toast("파일이 1MB보다 커요. 문항을 나눠 올려 주세요."); f.file.value = ""; return; }
      try { fileName = file.name; setText(await readFileText(file), file.name); } catch (e) { toast("파일을 읽지 못했어요: " + e.message); }
    });
    $("#cm-example").addEventListener("click", () => { f.json.value = JSON.stringify(EXAMPLE, null, 1); });
    $("#cm-dl-json").addEventListener("click", () => download("mocklab-exam-example.json", JSON.stringify(EXAMPLE, null, 2), "application/json;charset=utf-8"));
    $("#cm-dl-csv").addEventListener("click", () => download("mocklab-exam-template.csv", csvSampleText(), "text/csv;charset=utf-8"));
    const syncSubject = () => {
      const n = subjectNote(f.subject.value), box = $("#cm-up-subj"); box.hidden = !n; box.textContent = n;
      const c = subjectCategory(f.subject.value); if (c) f.category.value = c;
    };
    f.subject.addEventListener("change", syncSubject);
    /** 입력 칸 → 시험 JSON. 'CSV'로 보이면 변환, 아니면 JSON으로 읽는다. 오류 글은 한국어로 위치까지 */
    const parse = () => {
      const t = f.json.value.trim();
      if (!t) throw new Error("올릴 내용이 비었어요. 파일을 고르거나 붙여 넣어 주세요.");
      if (t[0] === "{") {
        try { return JSON.parse(t); }
        catch (e) {
          const m = /position (\d+)/.exec(e.message); let where = "";
          if (m) { const pos = +m[1], line = t.slice(0, pos).split("\n").length; where = ` (약 ${line}번째 줄 근처 — 쉼표·따옴표·괄호가 빠지거나 남지 않았는지 보세요)`; }
          throw new Error("JSON 형식이 아니에요" + where + ". 어렵다면 CSV 양식을 쓰면 더 쉬워요.");
        }
      }
      if (t[0] === "[") throw new Error("JSON은 { 로 시작하는 시험 하나여야 해요(문항 목록 [ ]만으로는 안 돼요). 예시 파일을 참고하거나 CSV 양식을 쓰세요.");
      const title = f.title.value.trim() || (fileName || "").replace(/\.[^.]+$/, "");
      if (!title) throw new Error("CSV로 올릴 때는 위쪽 '제목' 칸을 채워 주세요.");
      return csvToExam(t, { title, minutes: f.minutes.value });
    };
    const showErr = (e) => {
      err.hidden = false;
      const list = e.data && e.data.errors;
      const rep = e.data && e.data.report;
      const hint = e.code === "invalid_exam" ? `<p class="cm-hint">번호는 문항마다 달라야 하고, 보기는 2개 이상(최대 5개), 정답(a)은 0부터 센 번호, 해설과 유형 이름은 꼭 있어야 해요. CSV 양식을 쓰면 이런 칸이 미리 나뉘어 있어요.</p>` : "";
      err.innerHTML = `<b>${esc(e.message)}</b>${list ? `<ul>${list.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}${hint}${rep ? overlapHTML(rep, "공식 문항 겹침") : ""}`;
    };
    const showWarn = (w) => { warn.hidden = !(w && w.length); warn.innerHTML = w && w.length ? `<b>확인해 주세요</b><ul>${w.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""; };
    const payload = () => ({ exam: parse(), title: f.title.value.trim() || undefined, subject: f.subject.value || undefined, description: f.description.value, tags: f.tags.value });
    $("#cm-check").addEventListener("click", async () => {
      err.hidden = true; showWarn(null); $("#cm-check-r").textContent = "";
      if (!A.user) return A.openLogin("형식 검사도 로그인한 뒤에 할 수 있어요.");
      try {
        const r = await api("community/exams?dry=1", { json: { ...payload(), visibility: f.visibility.value } });
        $("#cm-check-r").textContent = `통과 · ${r.items}문항 · 영역 ${r.sections.join(", ")} · 공식 문항 겹침 ${(r.official.ratio * 100).toFixed(1)}%`;
        showWarn(r.warnings);
      } catch (e) { showErr(e); }
    });
    f.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      err.hidden = true;
      if (!A.user) return A.openLogin("모의고사를 올리려면 로그인해 주세요.");
      if (!f.attest.checked) { showErr(new Error("맨 아래 권리 확인 칸에 동의해 주세요.")); return; }
      try {
        const r = await api("community/exams", { json: { ...payload(), category: f.category.value, difficulty: +f.difficulty.value, visibility: f.visibility.value, attest: true } });
        toast("올렸어요!");
        location.href = examUrl(r.id);
      } catch (e) { showErr(e); }
    });
  }

  /* =========================================================== 방 목록 */
  async function rooms() {
    app.innerHTML = `<div class="cm-crumb"><a href="${LIB}">모두의 모의고사</a><span aria-hidden="true">/</span><span>방</span></div>
      <h1 class="cm-h1">방</h1>
      <p class="cm-lede">스터디·반·동아리끼리 모의고사를 모아 두고 함께 푸는 곳이에요. 방장은 시험을 담고 "이번 주 모의고사" 같은 일정과 공지를 올려요. 멤버끼리 순위표를 봐요.</p>
      <div id="cm-mine"></div>
      <div class="cm-two" style="margin-top:20px">
        <section class="cm-panel" aria-labelledby="cm-join-t"><h3 id="cm-join-t">초대 코드로 들어가기</h3><form class="cm-row" id="cm-join"><input class="cm-field" style="flex:1;min-width:0;font:16px var(--lab-mono);padding:9px 11px;border:1px solid var(--lab-rule-strong);border-radius:var(--lab-r-sm);background:var(--lab-paper);color:var(--lab-ink);text-transform:uppercase" name="code" maxlength="12" placeholder="예: ABCD2345" aria-label="초대 코드"><button class="cm-btn primary" type="submit">들어가기</button></form></section>
        <section class="cm-panel" aria-labelledby="cm-new-t" id="new"><h3 id="cm-new-t">방 만들기</h3><form class="cm-form" id="cm-new">
          <label class="cm-field"><span>방 이름</span><input name="name" maxlength="40" required placeholder="예: 한국사 심화 스터디 3기"></label>
          <label class="cm-field"><span>소개 <small>(선택)</small></span><input name="description" maxlength="500"></label>
          <div class="cm-radio"><label><input type="radio" name="visibility" value="public" checked><div><b>공개 방</b><span>방 목록에 나오고 누구나 들어와요.</span></div></label><label><input type="radio" name="visibility" value="invite"><div><b>초대 코드 방</b><span>코드를 아는 사람만 들어와요.</span></div></label></div>
          <button class="cm-btn primary" type="submit">만들기</button></form></section>
      </div>
      <section class="cm-sec" aria-labelledby="cm-pub-t"><h2 id="cm-pub-t">공개 방</h2><input type="search" id="cm-rq" placeholder="방 이름 검색" aria-label="방 검색" style="width:100%;max-width:360px;font:16px var(--lab-sans);padding:9px 11px;border:1px solid var(--lab-rule-strong);border-radius:var(--lab-r-sm);background:var(--lab-paper);color:var(--lab-ink);margin-bottom:10px"><ul class="cm-list" id="cm-public"></ul></section>`;
    const roomLi = (r) => `<li><div class="t"><a href="${ROOT}community/room.html?id=${encodeURIComponent(r.id)}">${esc(r.name)}</a><div class="s">${r.visibility === "invite" ? "초대 코드 방 · " : ""}멤버 ${r.member_count}명 · 방장 ${esc(r.owner.nickname)}${r.role === "owner" ? " · 내가 방장" : ""}</div></div><a class="cm-btn sm" href="${ROOT}community/room.html?id=${encodeURIComponent(r.id)}">열기</a></li>`;
    const loadMine = async () => {
      if (!A.user) { $("#cm-mine").innerHTML = needLogin("방을 만들거나 들어가려면 로그인해 주세요."); return; }
      try { const d = await api("me/rooms"); $("#cm-mine").innerHTML = `<section class="cm-sec" aria-labelledby="cm-mine-t"><h2 id="cm-mine-t">내 방 <small>${d.rooms.length}</small></h2>${d.rooms.length ? `<ul class="cm-list">${d.rooms.map(roomLi).join("")}</ul>` : `<div class="cm-empty">아직 들어간 방이 없어요.</div>`}</section>`; }
      catch (e) { $("#cm-mine").innerHTML = `<p class="cm-err">${esc(e.message)}</p>`; }
    };
    const loadPub = async (q) => {
      try { const d = await api("rooms" + (q ? "?q=" + encodeURIComponent(q) : "")); $("#cm-public").innerHTML = d.rooms.map(roomLi).join("") || `<li class="cm-empty">공개 방이 아직 없어요.</li>`; }
      catch (e) { $("#cm-public").innerHTML = `<li class="cm-err">${esc(e.message)}</li>`; }
    };
    let t = 0;
    $("#cm-rq").addEventListener("input", (ev) => { clearTimeout(t); t = setTimeout(() => loadPub(ev.target.value.trim()), 250); });
    $("#cm-join").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      if (!A.user) return A.openLogin("방에 들어가려면 로그인해 주세요.");
      try { const r = await api("rooms/join", { json: { code: ev.target.code.value } }); location.href = `${ROOT}community/room.html?id=${r.id}`; } catch (e) { toast(e.message); }
    });
    $("#cm-new").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      if (!A.user) return A.openLogin("방을 만들려면 로그인해 주세요.");
      const f = ev.target;
      try { const r = await api("rooms", { json: { name: f.name.value, description: f.description.value, visibility: f.visibility.value } }); location.href = `${ROOT}community/room.html?id=${r.id}`; } catch (e) { toast(e.message); }
    });
    loadMine(); loadPub("");
  }

  /* =========================================================== 방 */
  async function room() {
    const id = (qs.get("id") || "").replace(/[^a-z0-9-]/g, "");
    const code = (qs.get("code") || "").replace(/[^A-Za-z0-9]/g, "");
    let d;
    try { d = await api(`rooms/${id}${code ? "?code=" + code : ""}`); }
    catch (e) { app.innerHTML = `<h1 class="cm-h1">방을 열 수 없어요</h1><div class="cm-note">${esc(e.message)}</div><a class="cm-btn" href="${ROOT}community/rooms.html">방 목록</a>`; return; }
    const r = d.room;
    document.title = `${r.name} — 방 — 모의고사랩`;
    if (r.locked) {
      app.innerHTML = `<div class="cm-crumb"><a href="${ROOT}community/rooms.html">방</a></div><h1 class="cm-h1">${esc(r.name)}</h1><div class="cm-note">초대 코드가 있어야 들어갈 수 있는 방이에요 (멤버 ${r.member_count}명).</div>
        ${A.user ? `<form class="cm-row" id="cm-code"><input name="code" maxlength="12" placeholder="초대 코드" aria-label="초대 코드" style="font:16px var(--lab-mono);padding:9px 11px;border:1px solid var(--lab-rule-strong);border-radius:var(--lab-r-sm);background:var(--lab-paper);color:var(--lab-ink)"><button class="cm-btn primary">들어가기</button></form>` : needLogin("방에 들어가려면 로그인해 주세요.")}`;
      const f = $("#cm-code");
      if (f) f.addEventListener("submit", async (ev) => { ev.preventDefault(); try { await api(`rooms/${id}/join`, { json: { code: ev.target.code.value } }); location.href = `${ROOT}community/room.html?id=${id}`; } catch (e) { toast(e.message); } });
      return;
    }
    const owner = d.owner;
    const sched = (e) => (e.starts_at || e.ends_at ? `${e.starts_at ? day(e.starts_at) : ""} ~ ${e.ends_at ? day(e.ends_at) : ""}` : "");
    app.innerHTML = `<div class="cm-crumb"><a href="${ROOT}community/rooms.html">방</a><span aria-hidden="true">/</span><span>${esc(r.name)}</span></div>
      <div class="cm-room-head"><div><h1 class="cm-h1">${esc(r.name)}</h1><div class="cm-by">${av(r.owner)}<b>${esc(r.owner.nickname)}</b><span>· 멤버 ${r.member_count}명 · ${r.visibility === "invite" ? "초대 코드 방" : "공개 방"}</span></div>${r.description ? `<p class="cm-lede" style="margin-top:8px">${esc(r.description)}</p>` : ""}</div>
        <div class="cm-row">${owner ? `<span class="cm-hint">초대 코드</span><span class="cm-code">${esc(r.invite_code)}</span><button class="cm-btn sm" type="button" id="cm-copy">링크 복사</button><button class="cm-btn sm ghost" type="button" id="cm-reset">코드 바꾸기</button>`
          : d.member ? `<button class="cm-btn sm" type="button" id="cm-leave">방 나가기</button>` : `<button class="cm-btn primary" type="button" id="cm-joinbtn">방에 들어가기</button>`}</div></div>
      ${r.notice ? `<div class="cm-note" style="margin-top:14px"><b>공지</b> ${esc(r.notice)}</div>` : ""}
      <div class="cm-detail" style="margin-top:12px"><div>
        <section class="cm-sec" aria-labelledby="cm-rx"><h2 id="cm-rx">모의고사 <small>${d.exams.length}</small></h2>
          ${d.exams.length ? `<ul class="cm-list">${d.exams.map((e) => `<li class="${e.now ? "now" : ""}"><div class="t"><a href="${examUrl(e.id)}">${esc(e.title)}</a><div class="s">${e.label ? `<b>${esc(e.label)}</b> · ` : ""}${sched(e) ? esc(sched(e)) + " · " : ""}${e.item_count}문항 · ${esc(e.creator.nickname)}</div></div>
            <div class="cm-row"><a class="cm-btn sm primary" href="${runUrl(e.id)}">풀기</a>${owner ? `<button class="cm-btn sm ghost" data-rmx="${esc(e.id)}">빼기</button>` : ""}</div></li>`).join("")}</ul>` : `<div class="cm-empty">아직 담긴 모의고사가 없어요.${owner ? " 아래에서 담아 보세요." : ""}</div>`}
          ${owner ? `<form class="cm-form cm-panel" id="cm-addx" style="margin-top:12px;max-width:none"><h3 style="margin:0">모의고사 담기</h3>
            <label class="cm-field"><span>모의고사 <small>(내 모의고사에서 고르거나, 커뮤니티 시험 주소·id를 넣어요)</small></span><select name="mine"><option value="">— 내 모의고사 —</option></select><input name="other" placeholder="예: community/exam.html?id=x… 또는 x…"></label>
            <div class="cm-two"><label class="cm-field"><span>꼬리표</span><input name="label" maxlength="30" placeholder="이번 주 모의고사"></label><label class="cm-field"><span>순서</span><input name="position" type="number" min="0" max="1000" value="0"></label></div>
            <div class="cm-two"><label class="cm-field"><span>시작일 <small>(선택)</small></span><input name="starts" type="date"></label><label class="cm-field"><span>마감일 <small>(선택)</small></span><input name="ends" type="date"></label></div>
            <div><button class="cm-btn primary" type="submit">담기</button></div></form>` : ""}
        </section>
        <section class="cm-sec" aria-labelledby="cm-rp"><h2 id="cm-rp">알림판</h2>
          ${owner ? `<form class="cm-form" id="cm-post" style="margin-bottom:8px"><label class="cm-field"><span>공지 쓰기</span><textarea class="prose" name="body" maxlength="1000" required></textarea></label><div class="cm-row"><label class="cm-check"><input type="checkbox" name="pinned"><span>맨 위에 고정</span></label><button class="cm-btn sm primary" type="submit">올리기</button></div></form>
            <details style="margin-bottom:10px"><summary class="cm-hint">방 정보 고치기</summary><form class="cm-form" id="cm-edit" style="margin-top:10px"><label class="cm-field"><span>방 이름</span><input name="name" value="${esc(r.name)}" maxlength="40"></label><label class="cm-field"><span>소개</span><input name="description" value="${esc(r.description)}" maxlength="500"></label><label class="cm-field"><span>상단 공지 한 줄</span><input name="notice" value="${esc(r.notice)}" maxlength="1000"></label><label class="cm-field"><span>공개</span><select name="visibility"><option value="public"${r.visibility === "public" ? " selected" : ""}>공개 방</option><option value="invite"${r.visibility === "invite" ? " selected" : ""}>초대 코드 방</option></select></label><div class="cm-row"><button class="cm-btn primary" type="submit">저장</button><button class="cm-btn danger" type="button" id="cm-rdel">방 지우기</button></div></form></details>` : ""}
          <ul class="cm-posts">${d.posts.map((p) => `<li class="${p.pinned ? "pin" : ""}">${esc(p.body)}<span class="s">${esc(p.nickname)} · ${ago(p.created_at)}${owner ? ` · <button class="cm-linkbtn" data-rmp="${esc(p.id)}">지우기</button>` : ""}</span></li>`).join("") || `<li class="cm-hint">아직 공지가 없어요.</li>`}</ul>
        </section></div>
        <aside><div class="cm-panel"><h3>멤버 순위표 <small class="cm-hint">방 시험 최고 정답률 평균</small></h3><div id="cm-rboard"><p class="cm-hint">불러오는 중…</p></div></div>
          <div class="cm-panel"><h3>멤버 <small class="cm-hint">${d.members.length}</small></h3><div class="cm-members">${d.members.map((m) => `<span>${av(m, "")}${esc(m.nickname)}${m.role === "owner" ? " · 방장" : ""}</span>`).join("")}</div></div>
          ${!owner && A.user ? `<button class="cm-linkbtn" type="button" id="cm-rrep">이 방 신고</button>` : ""}</aside></div>`;
    try {
      const b = await api(`rooms/${id}/leaderboard`);
      $("#cm-rboard").innerHTML = b.board.length ? `<table class="cm-board"><thead><tr><th>#</th><th>닉네임</th><th>푼 시험</th><th>평균</th></tr></thead><tbody>${b.board.map((x) => `<tr class="${x.me ? "me" : ""}"><td class="n">${x.rank}</td><td>${esc(x.nickname)}</td><td class="n">${x.done}</td><td class="n">${x.done ? x.avg_pct + "%" : "–"}</td></tr>`).join("")}</tbody></table>` : `<p class="cm-hint">아직 기록이 없어요.</p>`;
    } catch (e) { $("#cm-rboard").innerHTML = `<p class="cm-hint">${esc(e.message)}</p>`; }
    const on = (sel, ev, fn) => { const el = $(sel); if (el) el.addEventListener(ev, fn); };
    on("#cm-joinbtn", "click", async () => { if (!A.user) return A.openLogin("방에 들어가려면 로그인해 주세요."); try { await api(`rooms/${id}/join`, { json: { code } }); location.reload(); } catch (e) { toast(e.message); } });
    on("#cm-leave", "click", async () => { try { await api(`rooms/${id}/leave`, { json: {} }); location.reload(); } catch (e) { toast(e.message); } });
    on("#cm-copy", "click", async () => { const url = new URL(`${ROOT}community/room.html?id=${id}&code=${r.invite_code}`, location.href).href; try { await navigator.clipboard.writeText(url); toast("초대 링크를 복사했어요."); } catch (e) { toast(url); } });
    on("#cm-reset", "click", async () => { try { await api(`rooms/${id}`, { method: "PATCH", json: { reset_code: true } }); location.reload(); } catch (e) { toast(e.message); } });
    on("#cm-rrep", "click", () => reportDialog("room", id));
    on("#cm-post", "submit", async (ev) => { ev.preventDefault(); try { await api(`rooms/${id}/posts`, { json: { body: ev.target.body.value, pinned: ev.target.pinned.checked } }); location.reload(); } catch (e) { toast(e.message); } });
    on("#cm-edit", "submit", async (ev) => { ev.preventDefault(); const f = ev.target; try { await api(`rooms/${id}`, { method: "PATCH", json: { name: f.name.value, description: f.description.value, notice: f.notice.value, visibility: f.visibility.value } }); location.reload(); } catch (e) { toast(e.message); } });
    on("#cm-rdel", "click", async (ev) => { const b = ev.currentTarget; if (!b.dataset.armed) { b.dataset.armed = 1; b.textContent = "한 번 더 누르면 방이 지워져요"; return; } try { await api(`rooms/${id}`, { method: "DELETE" }); location.href = ROOT + "community/rooms.html"; } catch (e) { toast(e.message); } });
    app.addEventListener("click", async (ev) => {
      const x = ev.target.closest("[data-rmx]"), p = ev.target.closest("[data-rmp]");
      try {
        if (x) { await api(`rooms/${id}/exams/${x.dataset.rmx}`, { method: "DELETE" }); location.reload(); }
        if (p) { await api(`rooms/${id}/posts/${p.dataset.rmp}`, { method: "DELETE" }); location.reload(); }
      } catch (e) { toast(e.message); }
    });
    const ax = $("#cm-addx");
    if (ax) {
      try { const me = await api("me/exams"); ax.mine.insertAdjacentHTML("beforeend", me.exams.filter((e) => e.status === "active").map((e) => `<option value="${esc(e.id)}">${esc(e.title)} (${VIS[e.visibility]})</option>`).join("")); } catch (e) { /* 없음 */ }
      ax.addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const f = ev.target;
        const other = (f.other.value.match(/(?:id=)?(x[a-z0-9]{6,})/) || [])[1];
        const exam_id = f.mine.value || other;
        if (!exam_id) return toast("담을 모의고사를 골라 주세요.");
        const ts = (v, end) => (v ? Math.floor(new Date(v + (end ? "T23:59:59" : "T00:00:00")).getTime() / 1000) : null);
        try { await api(`rooms/${id}/exams`, { json: { exam_id, label: f.label.value, position: +f.position.value || 0, starts_at: ts(f.starts.value), ends_at: ts(f.ends.value, true) } }); location.reload(); }
        catch (e) { toast(e.message); }
      });
    }
  }

  /* =========================================================== 계정 설정 */
  async function account() {
    if (!A.user) { app.innerHTML = `<h1 class="cm-h1">계정 설정</h1>${needLogin("")}`; return; }
    const u = A.user;
    const pref = A.syncPref();
    app.innerHTML = `<div class="cm-eyebrow">내 계정</div><h1 class="cm-h1">계정 설정</h1>
      <section class="cm-sec" aria-labelledby="ac-p"><h2 id="ac-p">프로필</h2><form class="cm-form" id="ac-nick"><div class="cm-by">${av(u)}<b>${esc(u.nickname)}</b><span>· ${u.provider === "google" ? "Google" : u.provider === "kakao" ? "카카오" : esc(u.provider)} 로그인 · 가입 ${day(u.created_at)}</span></div>
        <label class="cm-field"><span>닉네임 <small>(한글·영문·숫자·_ 2–12자, 다른 사람에게 보이는 이름은 이것뿐이에요)</small></span><input name="nickname" value="${esc(u.nickname)}" maxlength="12" required></label><div><button class="cm-btn primary" type="submit">바꾸기</button></div></form></section>
      <section class="cm-sec" aria-labelledby="ac-s"><h2 id="ac-s">학습 기록 동기화</h2><p class="cm-hint">풀이 기록·VOCA·레슨·강의 진행을 계정에 저장해 다른 기기에서도 이어 봐요. 진행 중인 답안·설정은 올리지 않아요.</p>
        <div class="cm-radio"><label><input type="radio" name="sync" value="on"${pref === "on" ? " checked" : ""}><div><b>이 브라우저 기록을 동기화</b><span>바뀐 기록만 주고받아요.</span></div></label><label><input type="radio" name="sync" value="off"${pref !== "on" ? " checked" : ""}><div><b>이 브라우저는 동기화하지 않기</b><span>기록은 이 브라우저에만 남아요.</span></div></label></div>
        <div class="cm-row" style="margin-top:8px"><button class="cm-btn" type="button" id="ac-sync">지금 동기화</button><span class="cm-hint" id="ac-sync-r"></span></div></section>
      <section class="cm-sec" aria-labelledby="ac-e"><h2 id="ac-e">내 데이터 내려받기</h2><p class="cm-hint">계정 정보·포인트 원장·올린 모의고사·응시 기록·동기화한 기록·방·댓글을 JSON 파일 하나로 받아요.</p><a class="cm-btn" href="${ROOT}api/me/export" download>내 데이터 내려받기 (JSON)</a></section>
      <section class="cm-sec" aria-labelledby="ac-d"><h2 id="ac-d">탈퇴</h2><div class="cm-note warn">탈퇴하면 이메일·이름·닉네임과 로그인 정보, 동기화한 기록, 올린 모의고사·강의와 만든 방, 댓글·좋아요가 지워지고 되돌릴 수 없어요.${u.provider === "kakao" ? " 카카오 쪽 연결은 카카오톡 → 설정 → 카카오계정 → 연결된 서비스 관리에서 끊을 수 있어요." : ""} 포인트도 사라져요. 포인트 원장은 부정 이용 조사를 위해 사용자 번호만 남긴 채 1년 보관한 뒤 지워요(<a href="${ROOT}privacy.html">개인정보처리방침</a>). 이 브라우저에 저장된 기록은 그대로 남아요.</div>
        <form class="cm-form" id="ac-del"><label class="cm-field"><span>확인을 위해 <b>탈퇴</b>라고 입력해 주세요</span><input name="confirm" autocomplete="off"></label><div><button class="cm-btn danger" type="submit">계정 지우기</button></div></form></section>`;
    $("#ac-nick").addEventListener("submit", async (ev) => { ev.preventDefault(); try { await api("me", { method: "PATCH", json: { nickname: ev.target.nickname.value.trim() } }); await A.refresh(); toast("닉네임을 바꿨어요."); account(); } catch (e) { toast(e.message); } });
    app.addEventListener("change", (ev) => { if (ev.target.name === "sync") { A.syncPref(ev.target.value); if (ev.target.value === "on") A.sync(); toast(ev.target.value === "on" ? "동기화를 켰어요." : "이 브라우저의 동기화를 껐어요."); } });
    $("#ac-sync").addEventListener("click", async () => { A.syncPref("on"); await A.sync(); $("#ac-sync-r").textContent = "동기화했어요 · " + new Date().toLocaleTimeString("ko-KR"); });
    $("#ac-del").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      try { await api("me", { method: "DELETE", json: { confirm: ev.target.confirm.value.trim() } }); toast("탈퇴했어요. 그동안 고마웠어요."); setTimeout(() => (location.href = ROOT + "index.html"), 800); } catch (e) { toast(e.message); }
    });
  }

  /* =========================================================== 포인트 안내 (정적 표 + 내 포인트) */
  async function points() {
    const box = $("#cm-mypts");
    if (!box) return;
    if (!A.user) { box.innerHTML = `<div class="cm-note">로그인하면 내 포인트와 내역이 여기 보여요. <button type="button" class="cm-btn sm primary" data-login>로그인</button></div>`; return; }
    try { const d = await api("me/ledger?limit=5"); box.innerHTML = `<div class="cm-pts"><div><span>내 포인트</span><b>${P(d.balance)}</b></div><div><span>오늘 쌓은</span><b>${P(d.today)}</b></div><div><span>모은 합계</span><b>${P(d.earned)}</b></div><div><span>쓴 합계</span><b>${P(d.spent)}</b></div></div><a class="cm-btn sm" href="${ROOT}me.html#account">전체 내역</a>`; }
    catch (e) { box.innerHTML = `<p class="cm-err">${esc(e.message)}</p>`; }
  }

  /* =========================================================== 내 학습: 계정 절 */
  async function meSection() {
    const sec = app;
    if (!A.user) { sec.innerHTML = `<div class="cm-note"><b>로그인하면</b> 포인트·내가 올린 모의고사·방이 여기 보이고, 기록이 다른 기기에서도 이어져요. <button type="button" class="cm-btn sm primary" data-login>로그인</button></div>`; sec.hidden = false; return; }
    sec.hidden = false;
    sec.innerHTML = `<div class="pf-sec-h"><h2 id="me-acct-h">내 계정 · 포인트</h2><span><a href="${ROOT}account.html">계정 설정</a></span></div>
      <div id="me-pts"><p class="cm-hint">불러오는 중…</p></div>
      <div class="cm-two" style="margin-top:12px"><div><h3 style="font-size:15px;margin:8px 0">포인트 내역</h3><ul class="cm-ledger" id="me-ledger"></ul><div id="me-ledger-more"></div></div>
      <div><h3 style="font-size:15px;margin:8px 0">내가 만든 모의고사·강의 <small class="cm-hint"><a href="${LIB}?tab=mine">모두의 모의고사에서 보기</a></small></h3><ul class="cm-list" id="me-exams"></ul><h3 style="font-size:15px;margin:16px 0 8px">내 방</h3><ul class="cm-list" id="me-rooms"></ul></div></div>`;
    let before = 0;
    const led = async () => {
      try {
        const d = await api("me/ledger?limit=15" + (before ? "&before=" + before : ""));
        if (!before) $("#me-pts").innerHTML = `<div class="cm-pts"><div><span>내 포인트</span><b>${P(d.balance)}</b></div><div><span>오늘 쌓은</span><b>${P(d.today)}</b></div><div><span>모은 합계</span><b>${P(d.earned)}</b></div><div><span>쓴 합계</span><b>${P(d.spent)}</b></div></div>
          <div class="cm-row">${A.user.attended_today ? `<span class="cm-chip ok">오늘 출석 완료</span>` : `<button class="cm-btn sm primary" type="button" id="me-attend">출석 체크</button>`}<a class="cm-btn sm ghost" href="${ROOT}points.html">포인트 안내</a></div>`;
        $("#me-ledger").insertAdjacentHTML("beforeend", d.ledger.map((r) => `<li class="${r.reversed ? "rev" : ""}"><div class="m">${esc(r.memo || r.label)}<small>${esc(r.label)} · ${ago(r.created_at)}</small></div><span class="d ${r.delta > 0 ? "plus" : "minus"}">${r.delta > 0 ? "+" : "−"}${Math.abs(r.delta)}P</span></li>`).join("") || (before ? "" : `<li class="cm-hint">아직 내역이 없어요.</li>`));
        before = d.ledger.length ? d.ledger[d.ledger.length - 1].id : 0;
        $("#me-ledger-more").innerHTML = d.more ? `<button class="cm-btn sm" type="button" id="me-more">더 보기</button>` : "";
      } catch (e) { $("#me-pts").innerHTML = `<p class="cm-err">${esc(e.message)}</p>`; }
    };
    sec.addEventListener("click", async (ev) => {
      if (ev.target.closest("#me-more")) led();
      if (ev.target.closest("#me-attend")) { try { const r = await api("me/attend", { json: {} }); toast(r.added ? `출석 +${r.added}P` : "오늘은 이미 출석했어요."); await A.refresh(); before = 0; $("#me-ledger").innerHTML = ""; led(); } catch (e) { toast(e.message); } }
    });
    led();
    try {
      const x = await api("me/exams");
      $("#me-exams").innerHTML = x.exams.map(mineLi).join("")
        || `<li class="cm-hint">아직 없어요. <a href="${ROOT}community/upload.html">올리기</a> · <a href="${ROOT}agent.html">Agent 창</a></li>`;
      const r = await api("me/rooms");
      $("#me-rooms").innerHTML = r.rooms.map((m) => `<li><div class="t"><a href="${ROOT}community/room.html?id=${encodeURIComponent(m.id)}">${esc(m.name)}</a><div class="s">${m.role === "owner" ? "방장" : "멤버"} · 멤버 ${m.member_count}명</div></div></li>`).join("") || `<li class="cm-hint">들어간 방이 없어요. <a href="${ROOT}community/rooms.html">방 둘러보기</a></li>`;
    } catch (e) { /* 위에서 알림 */ }
  }

  /* =========================================================== 운영 관리 */
  async function admin() {
    if (!A.user || A.user.role !== "admin") { app.innerHTML = `<h1 class="cm-h1">운영 관리</h1><div class="cm-note">관리자만 볼 수 있어요.</div>`; return; }
    const draw = async () => {
      let s, r, a;
      try { [s, r, a] = await Promise.all([api("admin/stats"), api("admin/reports"), api("admin/audit")]); } catch (e) { app.innerHTML = `<p class="cm-err">${esc(e.message)}</p>`; return; }
      const btn = (kind, id, act, label, cls) => `<button class="cm-btn sm ${cls || ""}" data-mod="${kind}" data-id="${esc(id)}" data-act="${act}">${label}</button>`;
      app.innerHTML = `<div class="cm-eyebrow">운영</div><h1 class="cm-h1">운영 관리</h1>
        <div class="cm-pts"><div><span>활성 이용자</span><b>${s.users}</b></div><div><span>게시된 모의고사</span><b>${s.exams}</b></div><div><span>열린 신고</span><b>${s.open_reports}</b></div><div><span>진행 중 생성</span><b>${s.jobs_active}</b></div></div>
        <section class="cm-admin-sec"><h2>신고 <small class="cm-hint">${r.reports.length}건</small></h2><div class="cm-scroll"><table><thead><tr><th>대상</th><th>사유</th><th>신고자</th><th>내용</th><th></th></tr></thead><tbody>
          ${r.reports.map((x) => `<tr><td>${x.target_type === "exam" ? `<a href="${examUrl(x.target_id)}">${esc(x.target_id)}</a>` : esc(x.target_type + " " + x.target_id)}</td><td>${esc(x.reason)}</td><td>${esc(x.reporter || "")}</td><td>${esc(x.detail)}</td><td class="cm-row">${btn("report", x.id, "resolve", "처리됨")}${btn("report", x.id, "dismiss", "기각", "ghost")}</td></tr>`).join("") || `<tr><td colspan="5" class="cm-hint">열린 신고가 없어요.</td></tr>`}</tbody></table></div></section>
        <section class="cm-admin-sec"><h2>숨김·신고된 모의고사</h2><div class="cm-scroll"><table><tbody>${r.exams.map((e) => `<tr><td><a href="${examUrl(e.id)}">${esc(e.title)}</a><br><small class="cm-hint">${esc(e.nickname || "")} · 신고 ${e.reports_open} · ${esc(e.status)}</small></td><td class="cm-row">${btn("exams", e.id, "restore", "되돌리기")}${btn("exams", e.id, "hide", "숨기기", "ghost")}${btn("exams", e.id, "remove", "지우기", "danger")}</td></tr>`).join("") || `<tr><td class="cm-hint">없어요.</td></tr>`}</tbody></table></div></section>
        <section class="cm-admin-sec"><h2>숨김·신고된 댓글</h2><div class="cm-scroll"><table><tbody>${r.comments.map((m) => `<tr><td>${esc(m.body)}<br><small class="cm-hint">${esc(m.nickname || "")} · 신고 ${m.reports_open} · ${esc(m.status)}</small></td><td class="cm-row">${btn("comments", m.id, "restore", "되돌리기")}${btn("comments", m.id, "remove", "지우기", "danger")}</td></tr>`).join("") || `<tr><td class="cm-hint">없어요.</td></tr>`}</tbody></table></div></section>
        <section class="cm-admin-sec"><h2>이용자</h2><form class="cm-row" id="ad-uq"><input name="q" placeholder="닉네임·이메일·id" style="font:16px var(--lab-sans);padding:8px 10px;border:1px solid var(--lab-rule-strong);border-radius:var(--lab-r-sm);background:var(--lab-paper);color:var(--lab-ink)"><button class="cm-btn sm">찾기</button></form><div id="ad-users" class="cm-scroll"></div><div id="ad-ledger" class="cm-scroll"></div></section>
        <section class="cm-admin-sec"><h2>감사 기록 <small class="cm-hint">최근 200</small></h2><div class="cm-scroll"><table><tbody>${a.audit.slice(0, 60).map((x) => `<tr><td class="cm-hint">${ago(x.created_at)}</td><td>${esc(x.nickname || x.actor_id)}</td><td>${esc(x.action)}</td><td>${esc(x.target || "")}</td></tr>`).join("")}</tbody></table></div></section>`;
    };
    app.addEventListener("click", async (ev) => {
      const b = ev.target.closest("[data-mod]");
      if (b) {
        try {
          if (b.dataset.mod === "report") await api(`admin/reports/${b.dataset.id}`, { json: { action: b.dataset.act } });
          else if (b.dataset.mod === "user") await api(`admin/users/${b.dataset.id}`, { json: { action: b.dataset.act } });
          else if (b.dataset.mod === "ledger") { await api(`admin/ledger/${b.dataset.id}/reverse`, { json: { reason: "운영자 취소" } }); toast("취소했어요."); return showLedger(b.dataset.user); }
          else await api(`admin/${b.dataset.mod}/${b.dataset.id}`, { json: { action: b.dataset.act } });
          toast("처리했어요."); draw();
        } catch (e) { toast(e.message); }
      }
      const l = ev.target.closest("[data-uledger]");
      if (l) showLedger(l.dataset.uledger);
    });
    const showLedger = async (uid) => {
      try { const d = await api(`admin/users/${uid}/ledger`); $("#ad-ledger").innerHTML = `<table><tbody>${d.ledger.map((x) => `<tr><td>${x.id}</td><td>${esc(x.reason)}</td><td>${esc(x.memo || "")}</td><td class="n">${x.delta}</td><td>${x.reversed_by ? "취소됨" : x.reason === "reversal" ? "" : `<button class="cm-btn sm ghost" data-mod="ledger" data-id="${x.id}" data-user="${esc(uid)}">취소</button>`}</td></tr>`).join("")}</tbody></table>`; } catch (e) { toast(e.message); }
    };
    app.addEventListener("submit", async (ev) => {
      if (ev.target.id !== "ad-uq") return;
      ev.preventDefault();
      try { const d = await api("admin/users?q=" + encodeURIComponent(ev.target.q.value)); $("#ad-users").innerHTML = `<table><tbody>${d.users.map((u) => `<tr><td>${esc(u.nickname || "(탈퇴)")}<br><small class="cm-hint">${esc(u.email || "")} · ${esc(u.id)}</small></td><td>${esc(u.status)} · ${P(u.balance)}</td><td class="cm-row"><button class="cm-btn sm" data-uledger="${esc(u.id)}">원장</button>${u.status === "banned" ? `<button class="cm-btn sm" data-mod="user" data-id="${esc(u.id)}" data-act="unban">제한 풀기</button>` : `<button class="cm-btn sm danger" data-mod="user" data-id="${esc(u.id)}" data-act="ban">이용 제한</button>`}</td></tr>`).join("")}</tbody></table>`; } catch (e) { toast(e.message); }
    });
    draw();
  }

  /* =========================================================== 이용자 강의 (community/lecture.html) */
  async function lecture() {
    const id = (qs.get("id") || "").replace(/[^a-z0-9-]/g, "");
    if (!id) { app.innerHTML = `<p class="cm-err">강의 id가 없어요.</p>`; return; }
    let d;
    try { d = (await api("community/lectures/" + id)).exam; if (d.kind !== "lecture") { location.replace(examUrl(id)); return; } }
    catch (e) {
      app.innerHTML = `<div class="cm-crumb"><a href="${LIB}?tab=lecture">모두의 강의</a></div><h1 class="cm-h1">강의를 열 수 없어요</h1><div class="cm-note">${esc(e.message)}</div>
        ${e.status === 401 || (e.status === 404 && !A.user) ? needLogin("비공개·초안 강의는 만든 사람만 볼 수 있어요.") : ""}<a class="cm-btn" href="${LIB}?tab=lecture">모두의 강의 보기</a>`;
      return;
    }
    document.title = `${d.title} — 모두의 모의고사 강의 — 모의고사랩`;
    const draft = d.status === "draft";
    const out = (d.sample && d.sample.scenes) || [];
    app.innerHTML = `<nav class="cm-crumb" aria-label="위치"><a href="${LIB}?tab=lecture">모두의 모의고사 · 강의</a><span aria-hidden="true">/</span><span>${esc(d.title)}</span></nav>
      <div class="lb-chips lg"><span class="lb-chip c">강의 · 이용자 제작</span><span class="lb-chip">${esc(CAT[d.category] || "기타")}</span><span class="lb-chip">${esc(["", "기초", "중급", "심화"][+d.difficulty] || "기초")}</span>${d.visibility !== "public" ? `<span class="lb-chip gray">${VIS[d.visibility]}</span>` : ""}${draft ? `<span class="lb-chip warn">초안 · 나만 보여요</span>` : ""}${d.status === "hidden" ? `<span class="lb-chip warn">숨김(검토 중)</span>` : ""}${d.source === "agent" ? `<span class="lb-chip gray">Agent 창으로 만듦</span>` : ""}</div>
      <h1 class="cm-h1">${esc(d.title)}</h1>
      <div class="cm-by lb-by lg">${av(d.creator)}<b title="${esc(d.creator.nickname)}">${esc(d.creator.nickname)}</b><span>${draft ? "만든 날 " + day(d.created_at) : day(d.published_at) + " 공개"} · ${d.item_count}장면 · 약 ${d.minutes || 1}분 · 운영자 미확인</span></div>
      ${draft ? `<div id="cm-publish"></div>` : ""}
      <div class="cm-lec-stage"><div id="lp-app" data-subject="community" data-single="${esc(id)}" data-src-api="${ROOT}api/community/lectures/{id}/data"><p class="tp-hint">강의를 불러오는 중…</p></div></div>
      <div class="cm-actions" style="margin-top:12px">
        ${!d.mine && !draft ? `<button type="button" class="cm-btn" id="cm-like" aria-pressed="${!!d.liked}">♥ 좋아요 <span>${d.likes}</span></button>` : `<span class="cm-chip gray">♥ ${d.likes}</span>`}
        ${!d.mine ? `<button type="button" class="cm-btn ghost" id="cm-report">신고</button>` : ""}
        ${d.mine && !draft ? `<span class="cm-hint">이 강의로 받은 포인트 <b>${P(d.earned)}</b></span>` : ""}</div>
      ${d.description ? `<div class="cm-desc">${esc(d.description)}</div>` : ""}
      ${d.tags.length ? `<div class="lb-meta lg" style="margin:8px 0 16px">${d.tags.map((t) => `<a class="lb-tag" href="${LIB}?tab=lecture&amp;tag=${encodeURIComponent(t)}">#${esc(t)}</a>`).join("")}</div>` : ""}
      ${out.length ? `<section class="cm-sec" aria-labelledby="cm-s-out"><h2 id="cm-s-out">장면 <small>${out.length}개${d.sample.quiz ? ` · 퀴즈 ${d.sample.quiz}개` : ""}</small></h2><ol class="cm-outline">${out.map((x) => `<li>${esc(x)}</li>`).join("")}</ol></section>` : ""}
      <div id="cm-owner"></div>
      <section class="cm-sec" aria-labelledby="cm-s-com"><h2 id="cm-s-com">댓글 <small id="cm-com-n">${d.comments}</small></h2><div id="cm-comments"></div></section>
      <p class="cm-hint" style="margin-top:24px">이 강의는 이용자가 만든 것으로, 운영자가 정확성을 확인하지 않았어요. 내레이션은 이 기기의 음성 합성으로 읽어요. 저작권 침해·잘못된 내용은 신고해 주세요(<a href="${ROOT}terms.html">이용약관</a>).</p>`;
    // 플레이어는 #lp-app을 찾아 스스로 시작한다 → 자리를 만든 뒤에 스크립트를 붙인다
    const s = document.createElement("script");
    s.src = ROOT + "assets/lecture-player.js"; s.defer = true;
    document.body.appendChild(s);
    if (draft && d.mine) { await loadSubjects(); publishForm(d); }
    if (d.mine && !draft) ownerTools(d);
    comments(id);
    const like = $("#cm-like");
    if (like) like.addEventListener("click", async () => {
      if (!A.user) return A.openLogin("좋아요를 누르려면 로그인해 주세요.");
      const on = like.getAttribute("aria-pressed") !== "true";
      try { const r = await api(`community/lectures/${id}/like`, { json: { on } }); like.setAttribute("aria-pressed", String(r.liked)); like.querySelector("span").textContent = r.likes; }
      catch (e) { toast(e.message); }
    });
    const rep = $("#cm-report");
    if (rep) rep.addEventListener("click", () => reportDialog("exam", id));
  }

  const PAGES = { hub, exam, lecture, upload, rooms, room, account, points, me: meSection, admin };
  (async function () {
    const st = await A.ready;
    if (!st.available) { if (PAGE === "me" || PAGE === "points") { app.hidden = PAGE === "me"; if (PAGE === "points") { const b = $("#cm-mypts"); if (b) b.innerHTML = `<p class="cm-hint">포인트는 계정 서버가 있는 사이트에서 쌓여요.</p>`; } return; } return offline(); }
    let first = true;
    // 로그인·로그아웃하면 화면을 새로 그린다(이벤트 처리기가 겹치지 않게 페이지를 다시 읽음). 허브는 로그인과 무관
    A.on("account", (d) => { if (first || (d && d.login && /[?&]login=/.test(location.search))) return; if (PAGE === "points") points(); else if (PAGE !== "hub") location.reload(); });
    await (PAGES[PAGE] || (() => {}))();
    first = false;
  })();
})();
