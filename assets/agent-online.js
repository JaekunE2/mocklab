/* Agent 창 온라인 모드 — 계정 서버(Cloudflare Pages Functions /api)에서 열렸을 때 agent.js 대신 화면을 맡는다.
 *  agent.js가 api/status를 받아 app === "mocklab-api"이면 window.AgentOnline.boot(status)를 부른다. (로컬 모드는 그대로 agent.js)
 *  흐름: 로그인 → 자료(붙여넣기·TXT/MD·PDF/DOCX) + 요청 + 옵션 → [계획 작업] → 계획 카드(고치기) → [생성 작업, 포인트 차감]
 *        → 진행(작업 상태를 2초마다 확인: 대기 순서·단계·로그) → 완성(바로 풀기·게시하러 가기, 못 만든 문항·실패는 환불)
 *  강의 모드(위 '모의고사 | 강의' 전환, 주소 #lecture): 계획 없이 바로 [강의 작업] → 장면 수만큼 포인트 → 완성되면 초안 강의(community/lecture.html).
 *  만든 것은 '모두의 모의고사'에 기본 '공개'로 게시한다(결과 카드에서 바로 게시 또는 상세 화면에서 범위 바꾸기).
 *  생성은 서버의 Python 워커(tools/agent_server.py --worker)가 jobs 표에서 가져가 처리한다. 모든 글은 escape해서 그린다. */
(function () {
  "use strict";
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  const TYPES = { mcq5: "5지선다", mcq4: "4지선다", blank: "빈칸 채우기", error: "틀린 곳 찾기", passage: "지문 세트", source: "자료 제시형" };
  const STEPS = ["자료 분석", "출제 계획", "문항 작성", "검증", "완성"];
  const LSTEPS = ["자료 분석", "장면 구성", "원고 작성", "검사", "완성"];
  const AV = '<span class="ag-av" aria-hidden="true"><i class="on"></i><i></i><i></i><i class="on"></i></span>';
  const X = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>';

  function boot(status) {
    const root = $("#ag");
    if (!root) return;
    // [ia-nav] account.js(defer)가 아직 안 돌았으면(api/status가 먼저 오면) 기다렸다가 — 머리말 스크립트가 늘어 생긴 순서 경쟁 방지
    if (!window.MocklabAccount) {
      if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => boot(status), { once: true });
      else setTimeout(() => boot(status), 50);
      return;
    }
    const Acct = window.MocklabAccount;
    const S = { st: status, user: null, docs: [], balance: 0, polls: {}, costs: { base: 5, per_item: 1 }, maxItems: 40, mode: location.hash === "#lecture" ? "lecture" : "exam" };
    const api = (p, o) => Acct.api(p, o);
    const toast = (m) => Acct.toast(m);

    root.classList.add("ag-online");
    root.innerHTML = `<aside class="ag-side" id="ago-side" aria-label="Agent 창 메뉴">
        <div class="ag-side-top"><button class="ag-new" type="button" data-on="new"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10"/></svg>새 모의고사</button>
          <button class="ag-icon ag-side-close" type="button" data-on="side-close" aria-label="메뉴 닫기">${X}</button></div>
        <section class="ag-credit" aria-label="포인트"><div class="ag-credit-row"><span>포인트</span><b id="ago-bal">—</b></div>
          <button class="ag-attend" type="button" data-on="attend" id="ago-attend">출석 체크</button>
          <p class="ag-credit-note" id="ago-cost">시험 하나 = 기본 5 + 문항당 1 포인트. 못 만든 문항은 돌려받아요.</p></section>
        <section class="ag-side-sec"><h2>내가 만든 모의고사·강의</h2><ul class="ag-list" id="ago-exams"><li class="ag-empty">아직 없어요</li></ul></section>
        <section class="ag-side-sec"><h2>만들기 기록</h2><ul class="ag-list" id="ago-jobs"><li class="ag-empty">아직 없어요</li></ul></section>
        <p class="ag-engine">생성 서버 <span id="ago-worker">확인 중…</span></p>
      </aside>
      <div class="ag-scrim" data-on="side-close" hidden></div><details id="opt-types" hidden></details><!-- agent.js 문서 전체 처리기가 찾는 자리 -->
      <section class="ag-main" aria-labelledby="ago-title">
        <header class="ag-head"><button class="ag-icon ag-menu" type="button" data-on="side-open" aria-label="메뉴 열기"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11"/></svg></button>
          <div class="ag-head-t"><h1 id="ago-title">새 모의고사</h1></div><span class="ag-engine-chip">온라인 · 계정 포인트</span></header>
        <div class="ag-log" id="ago-log" role="log" aria-live="polite" tabindex="-1"></div>
        <form class="ag-composer" id="ago-form" autocomplete="off">
          <div class="ag-mode" role="group" aria-label="무엇을 만들까요"><button type="button" data-on="mode" data-mode="exam" aria-pressed="true">모의고사</button><button type="button" data-on="mode" data-mode="lecture" aria-pressed="false">강의</button></div>
          <div class="ag-opts ago-lec" role="group" aria-label="강의 옵션" hidden>
            <label class="ag-opt"><span>장면</span><select id="ago-scenes"></select></label>
            <label class="ag-opt"><span>수준</span><select id="ago-level"><option>기초</option><option>중급</option><option>심화</option></select></label>
            <span class="ag-opt ago-lcost" aria-live="polite"></span>
          </div>
          <div class="ag-opts ago-exm" role="group" aria-label="출제 옵션">
            <label class="ag-opt"><span>문항</span><select id="ago-count"><option value="">자동</option><option>5</option><option>10</option><option>15</option><option>20</option><option>30</option></select></label>
            <label class="ag-opt"><span>유형</span><select id="ago-type"><option value="">자동</option>${Object.entries(TYPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></label>
            <label class="ag-opt"><span>난이도</span><select id="ago-diff"><option value="">자동</option><option>쉬움</option><option>보통</option><option>어려움</option></select></label>
            <label class="ag-opt"><span>시간</span><select id="ago-min"><option value="">자동</option><option value="0">제한 없음</option><option value="10">10분</option><option value="20">20분</option><option value="30">30분</option><option value="60">60분</option></select></label>
            <label class="ag-opt"><span>과목</span><select id="ago-subject"><option value="">자동</option></select></label>
          </div>
          <p class="ag-fine ago-exm" id="ago-subj-note" hidden></p>
          <div class="ag-box"><div class="ag-atts" id="ago-atts" aria-label="첨부한 자료"></div>
            <label class="lab-sr" for="ago-input">요청</label>
            <textarea id="ago-input" rows="2" maxlength="4000" placeholder="예: 첨부한 한국사 노트로 10문항, 5지선다, 보통 난이도로 만들어 줘"></textarea>
            <div class="ag-box-foot">
              <button class="ag-icon" type="button" data-on="attach" aria-label="파일 첨부 (PDF·DOCX·TXT·MD)" title="파일 첨부"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13 7.5l-5 5a3.2 3.2 0 0 1-4.5-4.5l5.5-5.5a2.1 2.1 0 0 1 3 3L6.5 11a1 1 0 0 1-1.5-1.5L10 4.5"/></svg></button>
              <button class="ag-icon" type="button" data-on="paste" aria-label="글 붙여 넣기" title="글 붙여 넣기"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5.5 3H4a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V4a1 1 0 0 0-1-1h-1.5M6 2.5h4v2H6zM5.5 8h5M5.5 10.5h3.5"/></svg></button>
              <input type="file" id="ago-file" accept=".pdf,.docx,.txt,.md" multiple hidden>
              <span class="ag-hint" id="ago-hint">계획을 먼저 보여 드려요 (계획은 무료)</span>
              <button class="ag-send" type="submit" id="ago-send" aria-label="계획 세우기"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 13V3M3.5 7.5L8 3l4.5 4.5"/></svg></button>
            </div></div>
          <p class="ag-fine">자료와 요청은 계정 서버와 생성 서버(AI 엔진)로 보내져 시험·강의를 만드는 데만 쓰여요. 자료 안의 지시문은 따르지 않아요. 만든 내용은 틀릴 수 있어요.</p>
        </form>
      </section>`;
    const log = $("#ago-log"), input = $("#ago-input"), file = $("#ago-file");
    // 과목 목록은 모두의 모의고사와 같은 서버 목록. 토익처럼 안내가 있는 과목은 고르는 즉시 보여 준다
    let SUBJ = [];
    api("community/subjects").then((d) => {
      SUBJ = d.subjects || [];
      $("#ago-subject").insertAdjacentHTML("beforeend", SUBJ.map((x) => `<option value="${esc(x.id)}">${esc(x.label)}</option>`).join(""));
    }).catch(() => {});
    $("#ago-subject").addEventListener("change", () => {
      const x = SUBJ.find((y) => y.id === $("#ago-subject").value), n = $("#ago-subj-note");
      n.hidden = !(x && x.note); n.textContent = x && x.note ? x.note : "";
    });
    const side = $("#ago-side"), scrim = $(".ag-scrim", root);
    const sideOpen = (on) => { root.classList.toggle("side-open", on); scrim.hidden = !on; if (on) { const n = $(".ag-new", side); if (n) n.focus(); } };
    const scroll = () => { log.scrollTop = log.scrollHeight; };
    const bot = (html) => { const el = document.createElement("div"); el.className = "ag-msg bot"; el.innerHTML = `${AV}<div class="ag-body-col">${html}</div>`; log.appendChild(el); scroll(); return $(".ag-body-col", el); };
    const user = (text, docs) => { const el = document.createElement("div"); el.className = "ag-msg user"; el.innerHTML = `<div class="ag-bubble">${esc(text).replace(/\n/g, "<br>")}${docs.length ? `<div class="ag-msg-docs">${docs.map((d) => `<span>📎 ${esc(d)}</span>`).join("")}</div>` : ""}</div>`; log.appendChild(el); scroll(); };
    const setBal = (b) => { S.balance = b; $("#ago-bal").textContent = (+b || 0).toLocaleString("ko-KR") + "P"; $$(".ag-plan:not(.ag-ro)").forEach(planSum); if (S.mode === "lecture" && $("#ago-scenes").options.length) lecHint(); };

    function hello() {
      log.innerHTML = S.mode === "lecture" ? `<div class="ag-hello"><h2>무엇으로 강의를 만들까요?</h2>
        <p>배우고 싶은 주제를 적거나 노트·직접 쓴 글을 넣어 주세요. 생성 서버가 <b>슬라이드 장면과 내레이션 원고</b>, 확인 퀴즈까지 만들어요. 강의는 이 기기의 음성 합성으로 읽어 줘요(자막도 나와요).
        만든 강의는 <b>모두의 모의고사</b>에 기본 공개로 올릴 수 있고, 좋아요를 받으면 포인트가 쌓여요.</p>
        ${S.user ? "" : `<p class="ag-warnline">로그인해야 쓸 수 있어요. <button class="ag-btn sm primary" type="button" data-on="login">로그인</button></p>`}</div>`
      : `<div class="ag-hello"><h2>무엇으로 모의고사를 만들까요?</h2>
        <p>교재·노트·직접 쓴 글을 넣고 원하는 문항 수·유형·난이도를 적어 주세요. 먼저 <b>출제 계획</b>을 보여 드리고, 확인하면 생성 서버가 문항·정답·해설을 만들어요. 만든 시험은 바로 풀 수 있고, 겹침 검사를 통과하면 <b>모두의 모의고사</b>에 기본 공개로 게시해 다른 사람이 풀 때마다 포인트를 받아요.</p>
        ${S.user ? "" : `<p class="ag-warnline">로그인해야 쓸 수 있어요. <button class="ag-btn sm primary" type="button" data-on="login">로그인</button></p>`}</div>`;
    }

    function renderAtts() {
      $("#ago-atts").innerHTML = S.docs.map((d, i) => `<div class="ag-att${d.err ? " bad" : ""}"><span class="ic ${d.kind === "pdf" ? "pdf" : d.kind === "docx" ? "docx" : "text"}">${(d.kind || "txt").toUpperCase().slice(0, 4)}</span>
        <span class="nm"><b>${esc(d.name)}</b><small>${d.err ? esc(d.err) : d.uploading ? "올리는 중…" : d.chars ? d.chars.toLocaleString() + "자" : "생성할 때 글을 뽑아요"}</small></span>
        <button class="ag-icon" type="button" data-on="att-del" data-i="${i}" aria-label="${esc(d.name)} 빼기">${X}</button></div>`).join("");
    }
    async function uploadFile(f) {
      const d = { name: f.name, uploading: true };
      S.docs.push(d); renderAtts();
      try {
        if (f.size > 20 * 1024 * 1024) throw new Error("20MB보다 커요");
        const r = await api("agent/docs", { body: f, headers: { "X-Filename": encodeURIComponent(f.name), "Content-Type": "application/octet-stream" } });
        Object.assign(d, r.doc, { uploading: false });
      } catch (e) { d.uploading = false; d.err = e.message; }
      renderAtts();
    }
    async function uploadText(text, name) {
      const d = { name: name || "붙여 넣은 글", uploading: true };
      S.docs.push(d); renderAtts();
      try { const r = await api("agent/docs", { json: { text, name } }); Object.assign(d, r.doc, { uploading: false }); }
      catch (e) { d.uploading = false; d.err = e.message; }
      renderAtts();
    }

    function options() {
      const o = {};
      if ($("#ago-count").value) o.count = +$("#ago-count").value;
      if ($("#ago-type").value) o.types = [$("#ago-type").value];
      if ($("#ago-diff").value) o.difficulty = $("#ago-diff").value;
      if ($("#ago-min").value !== "") o.minutes = +$("#ago-min").value;
      if ($("#ago-subject").value) o.subject = $("#ago-subject").value;
      return o;
    }

    /* 작업 확인(폴링) */
    function poll(id, onUpdate) {
      clearTimeout(S.polls[id]);
      const tick = async () => {
        let j;
        try { j = (await api("agent/jobs/" + id)).job; } catch (e) { S.polls[id] = setTimeout(tick, 4000); return; }
        onUpdate(j);
        if (j.status === "queued" || j.status === "running") S.polls[id] = setTimeout(tick, 2000);
        else { delete S.polls[id]; refreshSide(); }
      };
      tick();
    }
    function waitLine(j) {
      if (j.status === "queued") return S.st.worker && !S.st.worker.online ? "생성 서버가 꺼져 있어 대기 중이에요. 서버가 켜지면 바로 시작해요." : `차례를 기다리는 중 (앞에 ${j.queue_position || 0}개)`;
      return "";
    }

    let lastReq = null;
    const L = () => S.costs.lecture || { enabled: false, base: 10, per_scene: 2, min: 4, max: 12, default: 8 };
    const lecCost = () => L().base + L().per_scene * (+$("#ago-scenes").value || L().default);
    function setMode(m) {
      S.mode = m === "lecture" ? "lecture" : "exam";
      $$('[data-on="mode"]', root).forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === S.mode)));
      $(".ago-lec", root).hidden = S.mode !== "lecture"; $(".ago-exm", root).hidden = S.mode === "lecture";
      input.placeholder = S.mode === "lecture" ? "예: 관계대명사 what과 that의 차이를 기초 수준으로 설명해 줘" : "예: 첨부한 한국사 노트로 10문항, 5지선다, 보통 난이도로 만들어 줘";
      $(".ag-new", root).lastChild.textContent = S.mode === "lecture" ? "새 강의" : "새 모의고사";
      lecHint();
      history.replaceState(null, "", location.pathname + location.search + (S.mode === "lecture" ? "#lecture" : ""));
      if (!$(".ag-msg", log)) { hello(); $("#ago-title").textContent = S.mode === "lecture" ? "새 강의" : "새 모의고사"; }
    }
    function lecHint() {
      const h = $("#ago-hint");
      if (S.mode !== "lecture") { h.textContent = "계획을 먼저 보여 드려요 (계획은 무료)"; $("#ago-send").setAttribute("aria-label", "계획 세우기"); return; }
      const c = lecCost();
      $(".ago-lcost", root).textContent = L().enabled ? `${c}P` : "아직 열리지 않았어요";
      h.textContent = !L().enabled ? "강의 만들기는 아직 열리지 않았어요" : S.user && c > S.balance ? `포인트가 모자라요 (${c}P 필요)` : `바로 만들어요 · ${c}P (못 만든 장면은 돌려받아요)`;
      $("#ago-send").setAttribute("aria-label", "강의 만들기");
    }
    async function sendLecture(text) {
      text = (text || "").trim();
      const docs = S.docs.filter((d) => d.id && !d.err);
      if (text.length < 4 && !docs.length) { toast("강의로 만들 주제를 적거나 자료를 넣어 주세요."); return; }
      if (S.docs.some((d) => d.uploading)) { toast("자료를 올리는 중이에요. 잠시만요."); return; }
      if (!L().enabled) { toast("강의 만들기는 아직 열리지 않았어요."); return; }
      if (lecCost() > S.balance) { toast(`포인트가 모자라요. ${lecCost()}P가 필요해요.`); return; }
      if ($(".ag-hello", log)) log.innerHTML = "";
      user(text || "(자료로 강의를 만들어 주세요)", docs.map((d) => d.name));
      const title = (text || docs[0].name).slice(0, 28);
      $("#ago-title").textContent = title;
      input.value = "";
      try {
        const r = await api("agent/jobs", { json: { kind: "lecture", request: text, options: { scenes: +$("#ago-scenes").value || L().default, level: $("#ago-level").value }, doc_ids: docs.map((d) => d.id) } });
        setBal(r.balance);
        jobCard(r.job.id, title, r.job.cost, "lecture");
        refreshSide();
      } catch (e) { bot(`<div class="ag-err">${esc(e.message)}</div>`); }
    }
    async function sendPlan(text) {
      if (!S.user) return Acct.openLogin("Agent 창을 쓰려면 로그인해 주세요.");
      if (S.mode === "lecture") return sendLecture(text);
      text = (text || "").trim();
      const docs = S.docs.filter((d) => d.id && !d.err);
      if (!text && !docs.length) { toast("만들고 싶은 모의고사를 적거나 자료를 넣어 주세요."); return; }
      if (S.docs.some((d) => d.uploading)) { toast("자료를 올리는 중이에요. 잠시만요."); return; }
      if ($(".ag-hello", log)) log.innerHTML = "";
      user(text || "(자료로 만들어 주세요)", docs.map((d) => d.name));
      $("#ago-title").textContent = (text || docs[0].name).slice(0, 28);
      input.value = "";
      lastReq = { request: text, options: options(), doc_ids: docs.map((d) => d.id) };
      const col = bot(`<div class="ag-bubble ag-status">출제 계획을 세우고 있어요…</div>`);
      try {
        const r = await api("agent/jobs", { json: { kind: "plan", ...lastReq } });
        poll(r.job.id, (j) => {
          const st = $(".ag-status", col);
          if (j.status === "queued" || j.status === "running") { if (st) st.textContent = j.status === "queued" ? waitLine(j) : "출제 계획을 세우고 있어요…"; return; }
          if (j.status === "done") { col.innerHTML = `<div class="ag-bubble">${esc(j.result.reply || "이렇게 만들어 볼까요? 고칠 곳이 있으면 고친 뒤 만들기를 눌러 주세요.")}</div>`; planCard(col, j.result.plan); }
          else col.innerHTML = `<div class="ag-err">${esc(j.error || "계획을 세우지 못했어요.")}</div>`;
          scroll();
        });
      } catch (e) { col.innerHTML = `<div class="ag-err">${esc(e.message)}</div>`; }
    }

    const typeSel = (t) => `<select data-k="type" aria-label="유형">${Object.entries(TYPES).map(([k, v]) => `<option value="${k}"${k === t ? " selected" : ""}>${v}</option>`).join("")}</select>`;
    const row = (s) => `<tr><td class="nm"><input data-k="name" value="${esc(s.name)}" aria-label="영역 이름" maxlength="30"></td><td class="ty">${typeSel(s.type)}</td>
      <td class="c"><input data-k="count" type="number" min="1" max="40" value="${+s.count || 1}" aria-label="문항 수"></td>
      <td class="tp"><input data-k="topics" value="${esc(s.topics || "")}" aria-label="다룰 주제" maxlength="200" placeholder="다룰 주제(비워도 돼요)"></td>
      <td class="x"><button class="ag-icon" type="button" data-on="row-del" aria-label="이 영역 빼기">${X}</button></td></tr>`;
    function planCard(col, plan) {
      const card = document.createElement("div");
      card.className = "ag-card ag-plan";
      card._plan = plan;
      card.innerHTML = `<div class="ag-card-h"><div><div class="k">BLUEPRINT · 출제 계획</div><h3>이 계획으로 만들까요?</h3></div></div>
        <div class="ag-plan-top"><label class="ag-field">시험 제목<input data-k="title" value="${esc(plan.title)}" maxlength="40"></label>
          <label class="ag-field">난이도<select data-k="difficulty">${["쉬움", "보통", "어려움"].map((d) => `<option${d === plan.difficulty ? " selected" : ""}>${d}</option>`).join("")}</select></label>
          <label class="ag-field">시간 제한(분, 0=없음)<input data-k="minutes" type="number" min="0" max="300" value="${+plan.minutes || 0}"></label></div>
        <table class="ag-plan-t"><thead><tr><th>영역</th><th>유형</th><th>문항</th><th>다룰 주제</th><th><span class="lab-sr">빼기</span></th></tr></thead><tbody>${plan.sections.map(row).join("")}</tbody></table>
        ${plan.notes ? `<p class="ag-muted">${esc(plan.notes)}</p>` : ""}
        <div class="ag-plan-foot"><div class="ag-row"><button class="ag-btn sm" type="button" data-on="row-add">+ 영역 추가</button><span class="ag-sum">합계 <b class="ps-n">0</b>문항 · 비용 <b class="ps-c">0</b>P · 잔액 <b class="ps-b">0</b>P</span></div>
          <button class="ag-btn primary" type="button" data-on="generate">이대로 만들기</button></div>`;
      col.appendChild(card);
      planSum(card);
    }
    function readPlan(card) {
      const g = (k) => $(`[data-k="${k}"]`, card);
      return { ...card._plan, title: g("title").value.trim() || "나만의 모의고사", difficulty: g("difficulty").value, minutes: Math.max(0, +g("minutes").value || 0),
        sections: $$("tbody tr", card).map((tr) => ({ name: $('[data-k="name"]', tr).value.trim() || TYPES[$('[data-k="type"]', tr).value], type: $('[data-k="type"]', tr).value,
          count: Math.max(1, Math.min(40, +$('[data-k="count"]', tr).value || 1)), topics: $('[data-k="topics"]', tr).value.trim() })) };
    }
    function planSum(card) {
      const p = readPlan(card);
      const n = p.sections.reduce((a, s) => a + s.count, 0), cost = S.costs.base + S.costs.per_item * n;
      $(".ps-n", card).textContent = n; $(".ps-c", card).textContent = cost; $(".ps-b", card).textContent = S.balance;
      const b = $('[data-on="generate"]', card);
      if (card.classList.contains("ag-ro")) return;
      b.disabled = !n || cost > S.balance || n > S.maxItems;
      b.textContent = n > S.maxItems ? `최대 ${S.maxItems}문항까지` : cost > S.balance ? "포인트가 모자라요" : `이대로 만들기 · ${cost}P`;
    }
    function lock(card) { card.classList.add("ag-ro", "old"); $$("input,select,button", card).forEach((x) => (x.disabled = true)); $$('[data-on="generate"],[data-on="row-add"],[data-on="row-del"]', card).forEach((x) => (x.hidden = true)); }

    async function generate(card) {
      const plan = readPlan(card);
      try {
        const r = await api("agent/jobs", { json: { kind: "generate", plan, ...(lastReq || { request: "", options: {}, doc_ids: [] }) } });
        lock(card); setBal(r.balance);
        jobCard(r.job.id, plan.title, r.job.cost);
        refreshSide();
      } catch (e) { toast(e.message); }
    }
    function jobCard(id, title, cost, kind) {
      const lec = kind === "lecture";
      const col = bot(`<div class="ag-bubble">‘${esc(title)}’${lec ? " 강의" : ""}를 만들고 있어요 (${cost}P). 이 창을 닫아도 서버에서 계속 만들어요. 다시 열면 왼쪽 '만들기 기록'에서 볼 수 있어요.</div>`);
      const card = document.createElement("div");
      card.className = "ag-card ag-job";
      card.dataset.job = id;
      card.innerHTML = `<ol class="ag-stepper">${(lec ? LSTEPS : STEPS).map((s) => `<li>${s}</li>`).join("")}</ol><p class="ag-muted ago-wait"></p><div class="ag-joblog" aria-live="polite"></div>`;
      col.appendChild(card);
      const steps = $$(".ag-stepper li", card), logEl = $(".ag-joblog", card);
      poll(id, (j) => {
        const pr = j.progress || {};
        const k = j.status === "done" ? 5 : pr.step || 0;
        steps.forEach((li, i) => { li.className = i < k ? "ok" : i === k ? (j.status === "failed" ? "bad" : j.status === "running" ? "on" : "") : ""; });
        $(".ago-wait", card).textContent = waitLine(j);
        logEl.textContent = (pr.log || []).join("\n");
        logEl.scrollTop = logEl.scrollHeight;
        if (j.status === "done") (j.kind === "lecture" || lec ? lectureCard : examCard)(col, j);
        if (j.status === "failed" || j.status === "canceled") { col.insertAdjacentHTML("beforeend", `<div class="ag-err">${esc(j.error || "작업이 멈췄어요.")}${j.refund ? ` · ${j.refund}P를 돌려받았어요.` : ""}</div>`); Acct.refresh().then((u) => u && setBal(u.balance)); }
        scroll();
      });
      return card;
    }
    /* 결과 카드의 '바로 공개' — 기본 공개, 직접 만들었다는 확인을 받는다(범위·소개·태그는 상세 화면에서) */
    const pubBox = (r, lec) => `<form class="ago-pub" data-id="${esc(r.exam_id)}" data-kind="${lec ? "lectures" : "exams"}">
        <label class="ago-pub-c"><input type="checkbox" name="attest" required> 내가 만들게 한 내용이고, 넣은 자료는 올릴 권리가 있어요 (<a href="terms.html" target="_blank" rel="noopener">약관</a>)</label>
        <div class="ag-row"><button class="ag-btn primary" type="submit">모두의 모의고사에 공개</button><a class="ag-btn" href="community/${lec ? "lecture" : "exam"}.html?id=${esc(r.exam_id)}">범위·소개 정하고 게시</a></div>
        <p class="ag-muted ago-pub-s">기본은 공개예요. 링크 공개·비공개는 '범위·소개 정하고 게시'에서 고를 수 있어요.</p></form>`;
    async function publishNow(f) {
      if (!f.attest.checked) { toast("직접 만들었다는 데 동의해 주세요."); return; }
      const b = $("button[type=submit]", f); b.disabled = true;
      try {
        const r = await api(`community/${f.dataset.kind}/${f.dataset.id}/publish`, { json: { attest: true, visibility: "public" } });
        f.innerHTML = `<p class="ag-ok">모두의 모의고사에 공개했어요. <a href="${esc(r.url)}">보러 가기</a></p>`;
        $$(".ag-vis", f.closest(".ag-card")).forEach((x) => { x.className = "ag-vis public"; x.textContent = "공개"; });
        refreshSide();
      } catch (e) {
        b.disabled = false;
        $(".ago-pub-s", f).innerHTML = `<b>${esc(e.message)}</b> ${e.code === "overlap_failed" ? "자료를 그대로 옮긴 부분이 많아요. 상세 화면에서 '내가 직접 쓴 글' 표시를 하거나 비공개로 게시할 수 있어요." : ""}`;
      }
    }
    function lectureCard(col, j) {
      const r = j.result || {};
      const card = document.createElement("div");
      card.className = "ag-card ag-exam";
      card.innerHTML = `<div class="ag-card-h"><div><div class="k">READY · 강의 초안(나만 보여요)</div><h3>${esc(r.title)}</h3></div><span class="ag-vis private">초안</span></div>
        <div class="ag-exam-meta"><span><b>${r.count}</b>장면${r.requested && r.count < r.requested ? ` (요청 ${r.requested})` : ""}</span><span>약 <b>${r.minutes || 1}</b>분</span>${r.refund ? `<span>못 만든 장면 <b>${r.refund}P</b> 환불</span>` : ""}
          <span>자료 겹침 ${r.overlap_ok == null ? "–" : r.overlap_ok ? "통과" : "<b>통과 못 함</b>"}</span></div>
        <div class="ag-row"><a class="ag-btn primary" href="community/lecture.html?id=${esc(r.exam_id)}">강의 보기</a></div>${pubBox(r, true)}`;
      col.appendChild(card);
      Acct.refresh().then((u) => u && setBal(u.balance));
    }
    function examCard(col, j) {
      const r = j.result || {};
      const card = document.createElement("div");
      card.className = "ag-card ag-exam";
      card.innerHTML = `<div class="ag-card-h"><div><div class="k">READY · 초안(나만 보여요)</div><h3>${esc(r.title)}</h3></div><span class="ag-vis private">초안</span></div>
        <div class="ag-exam-meta"><span><b>${r.count}</b>문항${r.requested && r.count < r.requested ? ` (요청 ${r.requested})` : ""}</span>${r.refund ? `<span>못 만든 문항 <b>${r.refund}P</b> 환불</span>` : ""}
          <span>자료 겹침 ${r.overlap_ok == null ? "–" : r.overlap_ok ? "통과" : "<b>통과 못 함</b>"}</span><span>공식 문항 겹침 ${r.official_ok ? "통과" : "<b>통과 못 함</b>"}</span></div>
        <div class="ag-row"><a class="ag-btn primary" href="exam/run.html?src=community&amp;id=${esc(r.exam_id)}">바로 풀기</a><a class="ag-btn" href="exam/run.html?src=community&amp;id=${esc(r.exam_id)}&amp;mode=practice">문항별 연습</a>
</div>${pubBox(r, false)}`;
      col.appendChild(card);
      Acct.refresh().then((u) => u && setBal(u.balance));
    }

    async function workerLine() {
      try { const st = await api("agent/status"); S.st = st; $("#ago-worker").textContent = st.worker.online ? `켜짐 · 대기 ${st.worker.queued}` : "꺼짐 · 켜지면 순서대로 만들어요"; }
      catch (e) { $("#ago-worker").textContent = "확인 못 함"; }
    }
    setInterval(() => { if (document.visibilityState === "visible") workerLine(); }, 30000);
    async function refreshSide() {
      workerLine();
      if (!S.user) return;
      try {
        const [e, j] = await Promise.all([api("me/exams"), api("agent/jobs")]);
        const xs = e.exams;
        $("#ago-exams").innerHTML = xs.length ? xs.slice(0, 30).map((x) => `<li><a class="ag-li" href="community/${x.kind === "lecture" ? "lecture" : "exam"}.html?id=${esc(x.id)}" title="${esc(x.title)}"><span class="t">${x.kind === "lecture" ? "▶ " : ""}${esc(x.title)}</span><small>${x.item_count}${x.kind === "lecture" ? "장면" : ""}</small><span class="ag-vis ${x.status === "draft" || x.visibility === "private" ? "private" : "public"}">${x.status === "draft" ? "초안" : x.visibility === "public" ? "공개" : x.visibility === "unlisted" ? "링크" : "비공개"}</span></a></li>`).join("") : `<li class="ag-empty">아직 없어요</li>`;
        const label = { queued: "대기", running: "만드는 중", done: "완료", failed: "실패", canceled: "취소" };
        $("#ago-jobs").innerHTML = j.jobs.length ? j.jobs.filter((x) => x.kind === "generate" || x.kind === "lecture").slice(0, 15).map((x) => { const tt = x.kind === "lecture" ? (x.input.options && x.input.options.title) || (x.input.request || "강의").slice(0, 28) : (x.input.plan || {}).title || "모의고사"; return `<li><button class="ag-li" type="button" data-on="job" data-id="${esc(x.id)}" data-kind="${esc(x.kind)}" data-title="${esc(tt)}" data-cost="${x.cost}"><span class="t">${x.kind === "lecture" ? "▶ " : ""}${esc(tt)}</span><small>${label[x.status] || x.status}</small></button></li>`; }).join("") || `<li class="ag-empty">아직 없어요</li>` : `<li class="ag-empty">아직 없어요</li>`;
      } catch (err) { /* 다음에 */ }
    }

    function pasteModal() {
      const m = document.createElement("div");
      m.className = "acct-sheet";
      m.innerHTML = `<div class="acct-sheet-card" role="dialog" aria-modal="true" aria-labelledby="ago-pt-t"><div class="acct-sheet-h"><h2 id="ago-pt-t">글 붙여 넣기</h2><button type="button" class="acct-x" data-x aria-label="닫기">${X}</button></div>
        <form class="acct-sheet-b"><label class="ag-field">이름<input name="name" maxlength="60" placeholder="예: 3단원 정리"></label><label class="ag-field">글<textarea name="text" rows="10" maxlength="400000"></textarea></label>
        <div class="ag-row" style="margin-top:10px"><button class="ag-btn primary" type="submit">첨부</button></div></form></div>`;
      document.body.appendChild(m);
      m.addEventListener("click", (ev) => { if (ev.target === m || ev.target.closest("[data-x]")) m.remove(); });
      m.querySelector("form").addEventListener("submit", (ev) => {
        ev.preventDefault();
        const t = ev.target.text.value;
        if (t.trim().length < 20) { toast("20자 이상 붙여 넣어 주세요."); return; }
        m.remove(); uploadText(t, ev.target.name.value.trim() || "붙여 넣은 글");
      });
      m.querySelector("textarea").focus();
    }

    root.addEventListener("click", async (ev) => {
      const b = ev.target.closest("[data-on]");
      if (!b) return;
      const on = b.dataset.on;
      if (on === "side-open") sideOpen(true);
      else if (on === "side-close") sideOpen(false);
      else if (on === "login") Acct.openLogin("Agent 창을 쓰려면 로그인해 주세요.");
      else if (on === "new") { S.docs = []; renderAtts(); hello(); $("#ago-title").textContent = S.mode === "lecture" ? "새 강의" : "새 모의고사"; sideOpen(false); input.focus(); }
      else if (on === "mode") { setMode(b.dataset.mode); input.focus(); }
      else if (on === "attach") { if (!S.user) return Acct.openLogin("자료를 올리려면 로그인해 주세요."); file.click(); }
      else if (on === "paste") { if (!S.user) return Acct.openLogin("자료를 올리려면 로그인해 주세요."); pasteModal(); }
      else if (on === "att-del") { S.docs.splice(+b.dataset.i, 1); renderAtts(); }
      else if (on === "attend") {
        try { const d = await api("me/attend", { json: {} }); setBal(d.balance); b.disabled = true; b.textContent = "오늘 출석 완료"; toast(d.added ? `출석 +${d.added}P` : "오늘은 이미 출석했어요"); } catch (e) { toast(e.message); }
      }
      else if (on === "row-add") { const card = b.closest(".ag-plan"); $("tbody", card).insertAdjacentHTML("beforeend", row({ name: "새 영역", type: "mcq5", count: 5, topics: "" })); planSum(card); }
      else if (on === "row-del") { const card = b.closest(".ag-plan"); if ($$("tbody tr", card).length > 1) { b.closest("tr").remove(); planSum(card); } else toast("영역은 하나 이상 있어야 해요."); }
      else if (on === "generate") { b.disabled = true; await generate(b.closest(".ag-plan")); }
      else if (on === "job") { sideOpen(false); if (!$(`.ag-job[data-job="${CSS.escape(b.dataset.id)}"]`)) { if ($(".ag-hello", log)) log.innerHTML = ""; jobCard(b.dataset.id, b.dataset.title, b.dataset.cost, b.dataset.kind); } }
    });
    root.addEventListener("input", (ev) => { const c = ev.target.closest(".ag-plan"); if (c) planSum(c); });
    root.addEventListener("change", (ev) => { const c = ev.target.closest(".ag-plan"); if (c) planSum(c); if (ev.target.id === "ago-scenes") lecHint(); });
    root.addEventListener("submit", (ev) => { const f = ev.target.closest(".ago-pub"); if (f) { ev.preventDefault(); publishNow(f); } });
    file.addEventListener("change", () => { [...file.files].forEach(uploadFile); file.value = ""; });
    $("#ago-form").addEventListener("submit", (ev) => { ev.preventDefault(); sendPlan(input.value); });
    input.addEventListener("keydown", (ev) => { if (ev.key === "Enter" && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); sendPlan(input.value); } });

    (async function init() {
      await Acct.ready;
      S.user = Acct.user;
      try {
        const st = await api("agent/status");
        S.st = st; S.costs = st.costs; S.maxItems = st.limits.max_items;
        const lc = st.costs.lecture;
        $("#ago-cost").textContent = `시험 하나 = 기본 ${st.costs.base} + 문항당 ${st.costs.per_item}P.${lc && lc.enabled ? ` 강의 하나 = 기본 ${lc.base} + 장면당 ${lc.per_scene}P.` : ""} 못 만든 문항·장면, 실패한 작업은 돌려받아요.${st.limits.pdf ? "" : " (이 서버는 PDF·DOCX를 받지 않아요 — 글을 붙여 넣어 주세요)"}`;
        $("#ago-worker").textContent = st.worker.online ? `켜짐 · 대기 ${st.worker.queued}` : "꺼짐 · 켜지면 순서대로 만들어요";
      } catch (e) { $("#ago-worker").textContent = "확인 못 함"; }
      if (S.user) {
        setBal(S.user.balance);
        const at = $("#ago-attend");
        if (S.user.attended_today) { at.disabled = true; at.textContent = "오늘 출석 완료"; }
      } else {
        $("#ago-bal").textContent = "로그인 필요";
        $("#ago-attend").hidden = true;
      }
      const lc = L();
      $("#ago-scenes").innerHTML = Array.from({ length: lc.max - lc.min + 1 }, (_, i) => lc.min + i).map((n) => `<option value="${n}"${n === lc.default ? " selected" : ""}>${n}</option>`).join("");
      if (!lc.enabled) $('[data-mode="lecture"]', root).title = "아직 열리지 않았어요";
      setMode(S.mode);
      hello();
      refreshSide();
      Acct.on("account", (d) => { if (!!d.user !== !!S.user) location.reload(); });
      Acct.on("points", (d) => setBal(d.balance));
    })();
  }

  window.AgentOnline = { boot };
})();
