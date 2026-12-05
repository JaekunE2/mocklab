/* 모의고사랩 Agent 창 — 내 자료로 나만의 모의고사 만들기 (agent.html)
   서버: tools/agent_server.py 의 /api/* (같은 출처). 정적 서버로 열면 안내만 보여 준다.
   흐름: 자료 첨부(업로드·붙여넣기·끌어놓기) → 대화(SSE 스트리밍) → 출제 계획 카드(고치기) → 만들기(진행 단계, SSE)
        → 완성 카드(바로 풀기·미리보기·공개 설정·일부 문항 교체). 모델 출력은 모두 escape해서 그린다(HTML 주입 없음). */
(function () {
  "use strict";
  const API = "api/";
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  const ls = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };
  const TYPES = { mcq5: "5지선다", mcq4: "4지선다", blank: "빈칸 채우기", error: "틀린 곳 찾기", passage: "지문 세트", source: "자료 제시형" };
  const STEPS = ["자료 분석", "출제 계획", "문항 작성", "검증", "완성"];
  const KIND = { pdf: "PDF", docx: "DOCX", text: "TXT" };
  const MAX_MB = 20;
  const AV = '<span class="ag-av" aria-hidden="true"><i class="on"></i><i></i><i></i><i class="on"></i></span>';
  const IC = {
    x: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>',
    play: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3.5v9l7-4.5z"/></svg>',
  };

  const ui = { log: $("#ag-log"), form: $("#ag-form"), input: $("#ag-input"), send: $("#ag-send"), atts: $("#ag-atts"), file: $("#ag-file"),
    title: $("#ag-title"), docs: $("#ag-docs"), bal: $("#ag-bal"), attend: $("#ag-attend"), exams: $("#ag-exams"), convs: $("#ag-convs"),
    engine: $("#ag-engine"), chip: $("#ag-engine-chip"), modal: $("#ag-modal"), mt: $("#ag-modal-t"), mb: $("#ag-modal-b"), toast: $("#ag-toast"),
    drop: $("#ag-drop"), root: $("#ag"), side: $("#ag-side") };
  if (!ui.log) return;

  const S = { online: false, status: null, conv: null, pending: [], busy: false, balance: 0, exams: [], jobs: {}, lastFocus: null };

  /* ---------- 도구 ---------- */
  async function api(path, opt) {
    opt = opt || {};
    const init = { method: opt.method || "GET", headers: {} };
    if (opt.json !== undefined) { init.method = opt.method || "POST"; init.headers["Content-Type"] = "application/json"; init.body = JSON.stringify(opt.json); }
    const r = await fetch(API + path, init);
    let d = null;
    try { d = await r.json(); } catch (e) { throw new Error("서버 응답을 읽지 못했어요."); }
    if (!r.ok && !(d && "visibility" in d)) throw new Error((d && d.error) || `오류 ${r.status}`);
    return d;
  }
  function toast(msg) {
    ui.toast.textContent = msg; ui.toast.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => (ui.toast.hidden = true), 3200);
  }
  // 아주 작은 마크다운: escape 먼저, 그다음 **굵게**·"- 목록"·문단만
  function md(text) {
    const lines = esc(text).split(/\n/);
    let h = "", list = false, para = [];
    const flush = () => { if (para.length) { h += `<p>${para.join("<br>")}</p>`; para = []; } };
    for (const raw of lines) {
      const l = raw.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/`([^`]+)`/g, '<code>$1</code>');
      const m = l.match(/^\s*[-•*]\s+(.*)$/);
      if (m) { flush(); if (!list) { h += "<ul>"; list = true; } h += `<li>${m[1]}</li>`; continue; }
      if (list) { h += "</ul>"; list = false; }
      if (!l.trim()) flush(); else para.push(l);
    }
    flush(); if (list) h += "</ul>";
    return h;
  }
  const kb = (n) => (n > 1048576 ? (n / 1048576).toFixed(1) + "MB" : Math.max(1, Math.round(n / 1024)) + "KB");
  const scrollDown = (force) => { const L = ui.log; if (force || L.scrollHeight - L.scrollTop - L.clientHeight < 160) L.scrollTop = L.scrollHeight; };
  const setBalance = (b) => { if (b == null) return; S.balance = b; ui.bal.textContent = b; $$(".ag-bal-live").forEach((e) => (e.textContent = b)); refreshPlanCost(); };

  /* ---------- 서버 없음 안내 ---------- */
  function offline(reason) {
    S.online = false;
    ui.engine.textContent = "연결 안 됨";
    ui.log.innerHTML = `<div class="ag-notice" role="note">
      <h2>Agent 창은 에이전트 서버가 있어야 동작해요</h2>
      <p>이 페이지는 지금 일반 정적 서버로 열려 있어요. 자료를 받아 문항을 만드는 일은 이 PC에서 도는 <b>Agent 서버</b>가 맡아요. 아래 명령으로 서버를 켠 뒤, 서버가 알려 주는 주소로 다시 열어 주세요.</p>
      <pre>python tools/agent_server.py            # 기본 포트 5191
python tools/agent_server.py --port 5192   # 5191을 다른 서버가 쓰고 있으면</pre>
      <p>그다음 서버가 터미널에 알려 주는 주소의 <code>/agent.html</code>로 열면 돼요. 엔진은 Claude API(ANTHROPIC_API_KEY가 있을 때) 또는 GX10의 Ollama를 써요. 자세한 내용은 <code>docs/AGENT.md</code>.</p>
      ${reason ? `<p class="ag-muted">확인 결과: ${esc(reason)}</p>` : ""}
    </div>`;
    ui.input.disabled = true; ui.send.disabled = true;
    ui.input.placeholder = "Agent 서버를 켜면 쓸 수 있어요";
    $$("#ag-opts select, #ag-opts input, .ag-box-foot button, [data-act=attend], [data-act=new]").forEach((b) => (b.disabled = true));
  }

  /* ---------- 첫 화면 ---------- */
  function hello() {
    ui.log.innerHTML = `<div class="ag-hello">
      <h2>내 자료로 나만의 모의고사</h2>
      <p>교재·노트·정리본을 올리고 원하는 시험을 말해 주세요. 출제 계획을 먼저 보여 드리고, 확인하면 문항·정답·해설을 만들어 실전처럼 풀 수 있게 해 드려요.</p>
      <ol class="ag-steps">
        <li><i>01</i><b>자료 넣기</b>PDF·DOCX·TXT·MD 파일을 첨부하거나 글을 붙여 넣어요.</li>
        <li><i>02</i><b>계획 확인</b>영역·유형·문항 수가 담긴 출제 계획을 고칠 수 있어요.</li>
        <li><i>03</i><b>만들고 풀기</b>해설에는 자료의 어느 쪽에 근거가 있는지 적혀 있어요.</li>
      </ol>
      <div class="ag-ex" aria-label="예시 요청">
        <button type="button" data-ex="첨부한 자료로 10문항, 5지선다, 보통 난이도 모의고사를 만들어 줘">첨부한 자료로 10문항 5지선다</button>
        <button type="button" data-ex="첨부한 노트의 핵심 개념으로 빈칸 채우기 5문항과 틀린 곳 찾기 5문항을 만들어 줘">빈칸 5 + 틀린 곳 찾기 5</button>
        <button type="button" data-ex="이 글로 지문 세트 문제를 만들어 줘. 지문 하나에 3문항씩, 20분 제한">지문 세트 · 20분 제한</button>
      </div>
    </div>`;
  }

  /* ---------- 사이드바 ---------- */
  async function loadSide() {
    try {
      const [e, c] = await Promise.all([api("my-exams"), api("convs")]);
      S.exams = e.exams || [];
      ui.exams.innerHTML = S.exams.length ? S.exams.map((x) => `<li><button class="ag-li" type="button" data-exam="${esc(x.id)}" title="${esc(x.title)}"><span class="t">${esc(x.title)}</span><small>${x.count}</small><span class="ag-vis ${x.visibility === "public" ? "public" : "private"}">${x.visibility === "public" ? "공개" : "비공개"}</span></button></li>`).join("")
        : '<li class="ag-empty">아직 없어요</li>';
      const convs = c.convs || [];
      ui.convs.innerHTML = convs.length ? convs.slice(0, 40).map((v) => `<li><button class="ag-li${S.conv && S.conv.id === v.id ? " is-cur" : ""}" type="button" data-conv="${esc(v.id)}" title="${esc(v.title)}"><span class="t">${esc(v.title || "새 모의고사")}</span></button></li>`).join("")
        : '<li class="ag-empty">아직 없어요</li>';
    } catch (e) { /* 사이드바는 실패해도 본문은 쓴다 */ }
  }
  function sideOpen(on) {
    ui.root.classList.toggle("side-open", on);
    $(".ag-scrim").hidden = !on;
    if (on) $(".ag-new").focus();
  }

  /* ---------- 대화 ---------- */
  function setTitle(t) { ui.title.textContent = t || "새 모의고사"; }
  function renderDocs() {
    const docs = (S.conv && S.conv.docs) || [];
    ui.docs.innerHTML = docs.map((d) => `<span title="${esc(d.name)}">${esc(KIND[d.kind] || "자료")} · ${esc(d.name)}</span>`).join("");
  }
  async function openConv(id, quiet) {
    try {
      const d = await api("convs/" + encodeURIComponent(id));
      S.conv = d.conv;
      ls.set("mocklab-agent-conv", id);
      history.replaceState(null, "", "?c=" + encodeURIComponent(id));
      setTitle(S.conv.title); renderDocs();
      ui.log.innerHTML = "";
      if (!S.conv.messages.length) hello();
      const plans = S.conv.messages.filter((m) => m.kind === "plan");
      const lastPlan = plans[plans.length - 1];
      for (const m of S.conv.messages) {
        if (m.role === "user") addUser(m.text, m.docs);
        else if (m.kind === "plan") addPlan(m.data.plan, m === lastPlan && !hasJobAfter(m));
        else if (m.kind === "job") addJob(m.data);
        else if (m.kind === "exam") await addExam(m.data.exam_id, m.text);
        else if (m.text) addBot(m.text);
      }
      scrollDown(true);
      loadSide();
    } catch (e) {
      if (!quiet) toast(e.message);
      newChat();
    }
  }
  const hasJobAfter = (m) => { const ms = S.conv.messages, i = ms.indexOf(m); return ms.slice(i + 1).some((x) => x.kind === "job"); };
  function newChat() {
    S.conv = null; S.pending = []; renderAtts();
    history.replaceState(null, "", location.pathname);
    ls.set("mocklab-agent-conv", "");
    setTitle(""); ui.docs.innerHTML = ""; hello(); loadSide();
    sideOpen(false); ui.input.focus();
  }
  function clearHello() { const h = $(".ag-hello", ui.log); if (h) h.remove(); }
  function addUser(text, docs) {
    clearHello();
    const el = document.createElement("div");
    el.className = "ag-msg user";
    el.innerHTML = `<div class="ag-bubble">${md(text)}${docs && docs.length ? `<div class="ag-msg-docs">${docs.map((d) => `<span>📎 ${esc(d)}</span>`).join("")}</div>` : ""}</div>`;
    ui.log.appendChild(el); scrollDown(true);
    return el;
  }
  function botShell() {
    clearHello();
    const el = document.createElement("div");
    el.className = "ag-msg bot";
    el.innerHTML = `${AV}<div class="ag-body-col"></div>`;
    ui.log.appendChild(el);
    return $(".ag-body-col", el);
  }
  function addBot(text) { const col = botShell(); col.innerHTML = `<div class="ag-bubble">${md(text)}</div>`; return col; }
  function addErr(text) { const col = botShell(); col.innerHTML = `<div class="ag-err">${esc(text)}</div>`; scrollDown(true); return col; }

  // 옵션 칩
  function options() {
    const o = {};
    const c = $("#opt-count").value; if (c) o.count = +c;
    const t = $$("#opt-types input:checked").map((x) => x.value); if (t.length) o.types = t;
    const d = $("#opt-diff").value; if (d) o.difficulty = d;
    const m = $("#opt-min").value; if (m !== "") o.minutes = +m;
    return o;
  }
  function typesLabel() {
    const t = $$("#opt-types input:checked").map((x) => TYPES[x.value]);
    $("#opt-types-v").textContent = t.length ? (t.length > 2 ? `${t[0]} 외 ${t.length - 1}` : t.join(", ")) : "자동";
  }

  async function ensureConv() {
    if (S.conv) return S.conv;
    const d = await api("convs", { json: {} });
    S.conv = Object.assign(d.conv, { docs: [] });
    ls.set("mocklab-agent-conv", S.conv.id);
    history.replaceState(null, "", "?c=" + encodeURIComponent(S.conv.id));
    return S.conv;
  }

  async function sendChat(text) {
    if (S.busy || !S.online) return;
    const ready = S.pending.filter((a) => a.doc);
    if (S.pending.some((a) => a.uploading)) { toast("첨부 파일을 올리는 중이에요. 잠시만요."); return; }
    if (!text.trim()) { if (!ready.length) return; text = "첨부한 자료로 모의고사를 만들어 줘"; }
    S.busy = true; ui.send.disabled = true;
    try {
      await ensureConv();
      addUser(text, ready.map((a) => a.doc.name));
      const docIds = ready.map((a) => a.doc.id);
      S.conv.docs = (S.conv.docs || []).concat(ready.map((a) => a.doc)).filter((d, i, arr) => arr.findIndex((x) => x.id === d.id) === i);
      S.pending = S.pending.filter((a) => !a.doc); renderAtts(); renderDocs();
      ui.input.value = ""; autosize();
      const col = botShell();
      col.innerHTML = `<div class="ag-bubble"><span class="ag-caret"></span></div>`;
      const bubble = $(".ag-bubble", col);
      let acc = "", gotPlan = null, gen = null;
      const r = await fetch(API + "chat", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conv_id: S.conv.id, message: text, doc_ids: docIds, options: options() }) });
      if (!r.ok || !r.body) { let m = `오류 ${r.status}`; try { m = (await r.json()).error || m; } catch (e) {} throw new Error(m); }
      await readSSE(r.body, (ev, d) => {
        if (ev === "conv") { S.conv.title = d.title; setTitle(d.title); }
        else if (ev === "delta") { acc += d.text; bubble.innerHTML = md(acc) + '<span class="ag-caret"></span>'; scrollDown(); }
        else if (ev === "status") { bubble.innerHTML = md(acc); col.insertAdjacentHTML("beforeend", `<div class="ag-status" id="ag-st"><span class="ag-spin"></span>${esc(d.text)}</div>`); scrollDown(); }
        else if (ev === "plan") gotPlan = d;
        else if (ev === "generate") gen = d;
        else if (ev === "error") { col.insertAdjacentHTML("beforeend", `<div class="ag-err">${esc(d.text)}</div>`); }
      });
      bubble.innerHTML = acc.trim() ? md(acc) : "";
      if (!acc.trim()) bubble.remove();
      const st = $("#ag-st"); if (st) st.remove();
      if (gotPlan) { $$(".ag-plan:not(.ag-ro)").forEach(lockPlan); addPlan(gotPlan.plan, true, col); }
      if (gen) await startGenerate(gen.plan);
      loadSide();
    } catch (e) {
      addErr(e.message || "보내지 못했어요.");
    } finally {
      S.busy = false; ui.send.disabled = false; scrollDown(true);
    }
  }
  async function readSSE(body, on) {
    const rd = body.getReader(), dec = new TextDecoder();
    let buf = "";
    for (;;) {
      const { value, done } = await rd.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let k;
      while ((k = buf.indexOf("\n\n")) >= 0) {
        const block = buf.slice(0, k); buf = buf.slice(k + 2);
        let ev = "message", data = "";
        for (const line of block.split("\n")) {
          if (line.startsWith("event:")) ev = line.slice(6).trim();
          else if (line.startsWith("data:")) data += line.slice(5).trim();
        }
        let d = {}; try { d = JSON.parse(data || "{}"); } catch (e) {}
        on(ev, d);
      }
    }
  }

  /* ---------- 출제 계획 카드 ---------- */
  const typeSel = (v) => `<select data-k="type" aria-label="유형">${Object.entries(TYPES).map(([k, n]) => `<option value="${k}"${k === v ? " selected" : ""}>${n}</option>`).join("")}</select>`;
  function planRow(s) {
    return `<tr><td class="nm"><input data-k="name" value="${esc(s.name)}" aria-label="영역 이름" maxlength="30"></td><td class="ty">${typeSel(s.type)}</td>
      <td class="c"><input data-k="count" type="number" min="1" max="40" value="${+s.count || 1}" aria-label="문항 수"></td>
      <td class="tp"><input data-k="topics" value="${esc(s.topics || "")}" aria-label="다룰 주제" placeholder="다룰 주제(비워도 돼요)" maxlength="200"></td>
      <td class="x"><button class="ag-icon" type="button" data-act="row-del" aria-label="이 영역 빼기">${IC.x}</button></td></tr>`;
  }
  function addPlan(plan, editable, intoCol) {
    const col = intoCol || botShell();
    const card = document.createElement("div");
    card.className = "ag-card ag-plan" + (editable ? "" : " ag-ro old");
    card.innerHTML = `<div class="ag-card-h"><div><div class="k">BLUEPRINT · 출제 계획</div><h3>${editable ? "이 계획으로 만들까요?" : "이전 계획"}</h3></div></div>
      <div class="ag-plan-top">
        <label class="ag-field">시험 제목<input data-k="title" value="${esc(plan.title)}" maxlength="40"></label>
        <label class="ag-field">난이도<select data-k="difficulty">${["쉬움", "보통", "어려움"].map((d) => `<option${d === plan.difficulty ? " selected" : ""}>${d}</option>`).join("")}</select></label>
        <label class="ag-field">시간 제한(분, 0=없음)<input data-k="minutes" type="number" min="0" max="300" value="${+plan.minutes || 0}"></label>
      </div>
      <table class="ag-plan-t"><thead><tr><th>영역</th><th>유형</th><th>문항</th><th>다룰 주제</th><th><span class="lab-sr">빼기</span></th></tr></thead>
        <tbody>${plan.sections.map(planRow).join("")}</tbody></table>
      ${plan.notes ? `<p class="ag-muted">${esc(plan.notes)}</p>` : ""}
      <div class="ag-plan-foot"><div class="ag-row"><button class="ag-btn sm" type="button" data-act="row-add">+ 영역 추가</button>
        <span class="ag-sum">합계 <b class="ps-n">0</b>문항 · 비용 <b class="ps-c">0</b> 크레딧 · 잔액 <b class="ag-bal-live">${S.balance}</b></span></div>
        <button class="ag-btn primary" type="button" data-act="generate">이대로 만들기</button></div>`;
    card._lang = plan.language || "ko";
    col.appendChild(card);
    if (!editable) lockPlan(card);
    planSum(card);
    scrollDown(true);
    return card;
  }
  function lockPlan(card) {
    card.classList.add("ag-ro", "old");
    $$("input,select,button", card).forEach((x) => (x.disabled = true));
    const h = $("h3", card); if (h) h.textContent = "이전 계획";
    $$('[data-act="generate"], [data-act="row-add"], [data-act="row-del"]', card).forEach((x) => (x.hidden = true));
  }
  function readPlan(card) {
    const g = (k) => $(`[data-k="${k}"]`, card);
    return { title: g("title").value.trim() || "나만의 모의고사", difficulty: g("difficulty").value, minutes: Math.max(0, +g("minutes").value || 0), language: card._lang || "ko",
      sections: $$("tbody tr", card).map((tr) => ({ name: $('[data-k="name"]', tr).value.trim() || TYPES[$('[data-k="type"]', tr).value], type: $('[data-k="type"]', tr).value,
        count: Math.max(1, Math.min(40, +$('[data-k="count"]', tr).value || 1)), topics: $('[data-k="topics"]', tr).value.trim() })) };
  }
  function planSum(card) {
    const p = readPlan(card);
    const n = p.sections.reduce((a, s) => a + s.count, 0), cost = 5 + n;
    $(".ps-n", card).textContent = n; $(".ps-c", card).textContent = cost;
    const b = $('[data-act="generate"]', card);
    if (!card.classList.contains("ag-ro")) {
      const max = (S.status && S.status.limits.max_items) || 40;
      b.disabled = !n || cost > S.balance || n > max;
      b.textContent = n > max ? `최대 ${max}문항까지` : cost > S.balance ? "크레딧이 부족해요" : `이대로 만들기 · ${cost} 크레딧`;
    }
  }
  function refreshPlanCost() { $$(".ag-plan:not(.ag-ro)").forEach(planSum); }

  /* ---------- 만들기 (진행 단계) ---------- */
  async function startGenerate(plan, card) {
    try {
      if (card) {
        await api(`convs/${encodeURIComponent(S.conv.id)}/plan`, { json: { plan } });
      }
      const d = await api("generate", { json: { conv_id: S.conv.id, plan } });
      setBalance(d.balance);
      $$(".ag-plan:not(.ag-ro)").forEach(lockPlan);
      addJob({ job_id: d.job_id, cost: d.cost, title: plan.title, live: true });
    } catch (e) { addErr(e.message); }
  }
  function addJob(data) {
    const col = botShell();
    const card = document.createElement("div");
    card.className = "ag-card ag-job";
    card.innerHTML = `<div class="ag-card-h"><div><div class="k">GENERATING · ${esc(data.cost || "")} 크레딧</div><h3>${esc(data.title || "모의고사")} 만드는 중</h3></div><span class="ag-muted ag-elapsed"></span></div>
      <ol class="ag-stepper">${STEPS.map((s) => `<li>${s}</li>`).join("")}</ol>
      <div class="ag-joblog" aria-live="polite"></div>`;
    col.appendChild(card);
    const steps = $$(".ag-stepper li", card), logEl = $(".ag-joblog", card), h3 = $("h3", card), el = $(".ag-elapsed", card), kick = $(".k", card);
    const setStep = (k, bad) => steps.forEach((li, i) => { li.className = i < k ? "ok" : i === k ? (bad ? "bad" : "on") : ""; });
    const line = (t) => { logEl.textContent += (logEl.textContent ? "\n" : "") + t; logEl.scrollTop = logEl.scrollHeight; };
    const finish = (ev) => {
      if (ev.type === "done") { setStep(5); h3.textContent = `${data.title || "모의고사"} 완성`; kick.textContent = `DONE · ${data.cost || ""} 크레딧`; if (ev.balance != null) setBalance(ev.balance); }
      else { kick.textContent = "FAILED · 크레딧 환불"; const k = steps.findIndex((li) => li.className === "on"); setStep(Math.max(0, k), true); h3.textContent = "만들지 못했어요"; line("⚠ " + (ev.text || "오류")); if (ev.balance != null) setBalance(ev.balance);
        card.insertAdjacentHTML("beforeend", `<div class="ag-row"><span class="ag-muted">쓴 크레딧은 돌려 드렸어요.</span><button class="ag-btn sm" type="button" data-act="retry">같은 계획으로 다시 시도</button></div>`); }
    };
    if (data.live === false || (!data.live && data.status)) {        // 지난 작업: 결과만 표시
      if (data.status === "done") setStep(5); else if (data.final) finish(data.final); else { setStep(0, true); line("서버를 다시 켜서 이 작업은 중단됐어요."); }
      if (data.status === "done") { h3.textContent = `${data.title || "모의고사"} 완성`; kick.textContent = `DONE · ${data.cost || ""} 크레딧`; logEl.remove(); }
      return card;
    }
    const t0 = Date.now();
    const tick = setInterval(() => { const s = Math.round((Date.now() - t0) / 1000); el.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; }, 1000);
    setStep(0);
    const es = new EventSource(`${API}jobs/${encodeURIComponent(data.job_id)}/events`);
    let ended = false;
    es.addEventListener("step", (m) => { const d = JSON.parse(m.data); setStep(d.step); line(`▸ ${d.label}${d.detail ? " — " + d.detail : ""}`); scrollDown(); });
    es.addEventListener("log", (m) => line(JSON.parse(m.data).text));
    es.addEventListener("done", async (m) => { ended = true; es.close(); clearInterval(tick); const d = JSON.parse(m.data); finish(d);
      await addExam(d.exam.id, `‘${d.exam.title}’ ${d.exam.count}문항을 만들었어요.` + (d.exam.refund ? ` 못 만든 문항 몫 ${d.exam.refund} 크레딧은 돌려 드렸어요.` : ""), d.exam); loadSide(); scrollDown(true); });
    es.addEventListener("error", (m) => {
      if (m.data) { ended = true; es.close(); clearInterval(tick); finish(Object.assign({ type: "error" }, JSON.parse(m.data))); return; }
      if (!ended) { es.close(); clearInterval(tick); line("진행 상황 연결이 끊겼어요. 잠시 뒤 대화를 다시 열어 확인해 주세요."); }
    });
    card._plan = null;
    scrollDown(true);
    return card;
  }

  /* ---------- 완성 카드 ---------- */
  async function addExam(id, text, summary) {
    const col = botShell();
    if (text) col.innerHTML = `<div class="ag-bubble">${md(text)}</div>`;
    const card = document.createElement("div");
    card.className = "ag-card ag-exam"; card.dataset.exam = id;
    col.appendChild(card);
    try {
      const s = summary || (await api(`my-exams/${encodeURIComponent(id)}/summary`)).exam;
      fillExam(card, s);
    } catch (e) { card.innerHTML = `<p class="ag-muted">이 시험을 찾을 수 없어요(지웠을 수 있어요).</p>`; }
    return card;
  }
  function fillExam(card, s) {
    const ov = s.overlap;
    card.innerHTML = `<div class="ag-card-h"><div><div class="k">READY · 나만의 모의고사</div><h3>${esc(s.title)}</h3></div><span class="ag-vis ${s.visibility === "public" ? "public" : "private"}">${s.visibility === "public" ? "공개" : "비공개"}</span></div>
      <div class="ag-exam-meta"><span><b>${s.count}</b>문항</span><span>${s.minutes ? `<b>${s.minutes}</b>분 제한` : "시간 제한 없음"}</span>${s.docs && s.docs.length ? `<span>자료 ${esc(s.docs.join(", "))}</span>` : ""}${ov ? `<span>원본 겹침 <b>${Math.round(ov.ratio * 100)}%</b> · 최장 ${ov.longest_span}어절</span>` : ""}</div>
      <div class="ag-secs">${(s.sections || []).map((x) => `<span>${esc(x.name)}<b>${x.n}</b></span>`).join("")}</div>
      ${s.unchecked ? `<p class="ag-warnline">${s.unchecked}문항은 자동 검토를 마치지 못했어요. 미리보기에서 확인해 주세요.</p>` : ""}
      <div class="ag-row">
        <a class="ag-btn primary" href="${esc(s.run_url)}">${IC.play}바로 풀기</a>
        <a class="ag-btn" href="${esc(s.practice_url)}">문항별 연습</a>
        <button class="ag-btn" type="button" data-act="preview" data-id="${esc(s.id)}">미리보기</button>
        <button class="ag-btn" type="button" data-act="visibility" data-id="${esc(s.id)}">공개 설정</button>
        <button class="ag-btn" type="button" data-act="regen" data-id="${esc(s.id)}">다시 만들기(일부 문항 교체)</button>
      </div>`;
  }
  async function refreshExamCards(id) {
    try {
      const s = (await api(`my-exams/${encodeURIComponent(id)}/summary`)).exam;
      $$(`.ag-exam[data-exam="${CSS.escape(id)}"]`).forEach((c) => fillExam(c, s));
    } catch (e) {}
    loadSide();
  }

  /* ---------- 모달 ---------- */
  function openModal(title, html) {
    S.lastFocus = document.activeElement;
    ui.mt.textContent = title; ui.mb.innerHTML = html; ui.modal.hidden = false;
    document.body.style.overflow = "hidden";
    const f = $("button, input, a, select, textarea", ui.mb) || $(".ag-modal-h button", ui.modal); if (f) f.focus();
  }
  function closeModal() {
    ui.modal.hidden = true; document.body.style.overflow = "";
    if (S.lastFocus && S.lastFocus.focus) S.lastFocus.focus();
  }
  const L5 = "①②③④⑤";
  function itemHTML(it, set, checks, selectable) {
    const opts = it.options || (it.segments || []).map((s) => (typeof s === "string" ? s : s.text));
    const ck = checks && checks[it.n];
    const body = [it.question, it.stem, it.passage, it.instruction].filter(Boolean).map((t) => `<div class="ag-pq-q">${esc(t)}</div>`).join("");
    const src = it.source ? `<div class="ag-pq-doc">${esc(it.source.text || "")}<br><small class="ag-muted">출처: ${esc(it.source.credit || "")}</small></div>` : "";
    return `<div class="ag-pq" data-n="${it.n}"><div class="ag-pq-h"><b>${it.n}</b><span class="tag">${esc(it.tag || "")}</span>${it.level ? `<span>난이도 ${"●".repeat(it.level)}${"○".repeat(3 - it.level)}</span>` : ""}${ck === "unchecked" ? '<span class="ag-flag unchecked">검토 못 함</span>' : ck === "fixed" ? '<span class="ag-flag fixed">검토에서 고침</span>' : ""}
      ${selectable ? `<label class="chk"><input type="checkbox" data-pick-n="${it.n}">교체</label>` : ""}</div>
      ${body}${src}<ol>${opts.map((o, i) => `<li class="${i === it.a ? "ans" : ""}"><span>${L5[i]}</span>${esc(o)}</li>`).join("")}</ol>
      <div class="e"><b>정답 ${L5[it.a]}</b> — ${esc(it.e)}</div></div>`;
  }
  async function preview(id, selectable) {
    openModal(selectable ? "바꿀 문항 고르기" : "미리보기 (정답·해설 포함)", '<p class="ag-status"><span class="ag-spin"></span>불러오는 중…</p>');
    try {
      const x = await api("my-exams/" + encodeURIComponent(id));
      const checks = (x._agent && x._agent.checks) || {};
      let h = selectable ? `<p class="ag-explain">교체할 문항을 고르세요. 같은 영역·유형·근거 위치로 새 문항을 쓰고, 정답 위치는 그대로 둬요. <b>문항당 1 크레딧</b> (잔액 <b class="ag-bal-live">${S.balance}</b>).</p>`
        : `<p class="ag-explain">정답이 초록색으로 표시돼요. 풀기 전에 보면 연습 효과가 줄어요. 해설 끝 (근거: …)는 자료의 위치예요.</p>`;
      for (const s of x.sections) {
        h += `<h3 style="margin:6px 0 0;font-size:15px">${esc(s.name)}</h3>`;
        for (const p of s.parts) {
          for (const it of p.items || []) h += itemHTML(it, null, checks, selectable);
          for (const st of p.sets || []) {
            h += `<div class="ag-pq-doc"><b>${esc(st.title || "지문")}</b>\n${esc(st.doc || "")}</div>`;
            for (const it of st.items) h += itemHTML(it, st, checks, selectable);
          }
        }
      }
      if (selectable) h += `<div class="ag-sticky"><span class="ag-sum">고른 문항 <b id="rg-n">0</b>개 · <b id="rg-c">0</b> 크레딧</span><button class="ag-btn primary" type="button" data-act="regen-go" data-id="${esc(id)}" disabled>골라서 교체</button></div>`;
      ui.mb.innerHTML = h;
    } catch (e) { ui.mb.innerHTML = `<p class="ag-err">${esc(e.message)}</p>`; }
  }
  function visibilityModal(id) {
    const x = S.exams.find((e) => e.id === id) || {};
    const r = S.status && S.status.overlap_rule;
    openModal("공개 설정", `<p class="ag-explain">내 자료로 만든 시험은 <b>기본이 비공개</b>예요. 공개하면 나중에 다른 이용자도 풀 수 있게 돼요(지금은 이 PC에서만 쓰는 단계라 표시만 바뀌어요).
      교재·기출을 그대로 옮긴 시험을 공개하면 저작권 문제가 생길 수 있어서, 공개하기 전에 <b>원본과 겹치는 표현</b>을 검사해요:
      문항·선택지·해설에서 원본과 같은 ${r ? r.ngram : 8}어절 묶음이 ${r ? Math.round(r.max_ratio * 100) : 15}%를 넘거나, 원본을 ${r ? r.max_span : 25}어절 넘게 그대로 옮긴 곳이 있으면 공개할 수 없어요.</p>
      <div class="ag-vis-opts" role="radiogroup" aria-label="공개 여부">
        <label><input type="radio" name="vis" value="private"${x.visibility !== "public" ? " checked" : ""}><div><b>비공개</b><span>나만 볼 수 있어요.</span></div></label>
        <label><input type="radio" name="vis" value="public"${x.visibility === "public" ? " checked" : ""}><div><b>공개</b><span>겹침 검사를 통과해야 해요. 유료화 뒤에는 공개가 기본이고, 비공개는 유료 기능이 될 예정이에요.</span></div></label>
      </div>
      <label class="ag-row" style="font-size:13.5px;cursor:pointer"><input type="checkbox" id="vis-own"> 첨부한 자료는 <b>내가 직접 쓴 글</b>이에요 (지문 세트·자료 상자에 짧게 옮긴 원문은 검사에서 빼요)</label>
      <div id="vis-rep">${x.overlap ? reportHTML(x.overlap) : ""}</div>
      <div class="ag-row"><button class="ag-btn primary" type="button" data-act="vis-save" data-id="${esc(id)}">저장</button><button class="ag-btn" type="button" data-act="vis-check" data-id="${esc(id)}">겹침만 검사</button></div>
      <p class="ag-explain">[커뮤니티] 다른 이용자에게 공개하려면 겹침 검사를 통과한 뒤 <a href="${API}my-exams/${esc(id)}/export" download>커뮤니티용 JSON 내려받기</a> → 계정 서버가 있는 사이트의 <a href="community/upload.html">모의고사 올리기</a>에서 올려요. 계정 서버(온라인 모드)에서 Agent 창을 열면 바로 게시할 수 있어요.</p>`);   // [community-hook]
  }
  function reportHTML(rep) {
    if (!rep) return "";
    return `<div class="ag-report ${rep.ok ? "ok" : "bad"}"><b>${rep.ok ? "겹침 검사 통과" : "겹침 검사 통과 못 함"}</b>
      <span>원본과 겹치는 ${rep.ngram}어절 묶음 ${Math.round(rep.ratio * 100)}% (기준 ${Math.round(rep.max_ratio * 100)}% 이하) · 가장 길게 그대로 옮긴 곳 ${rep.longest_span}어절 (기준 ${rep.max_span}어절 이하)${rep.own_writing ? " · 직접 쓴 자료로 표시" : ""}</span>
      ${rep.reasons && rep.reasons.length ? `<ul>${rep.reasons.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>` : ""}
      ${rep.worst && rep.worst.excerpt && !rep.ok ? `<span class="ag-muted">예: “${esc(rep.worst.excerpt)}…”</span>` : ""}
      ${!rep.ok ? `<span class="ag-muted">겹친 문항을 '일부 문항 교체'로 바꾸거나, 자료를 직접 쓴 글이면 위 상자를 체크해 다시 검사하세요.</span>` : ""}</div>`;
  }
  function pasteModal() {
    openModal("글 붙여 넣기", `<p class="ag-explain">교재 내용, 노트, 직접 쓴 글을 붙여 넣으면 자료로 첨부돼요(20자 이상).</p>
      <label class="ag-field">이름<input type="text" id="pt-name" maxlength="60" placeholder="예: 3단원 정리"></label>
      <label class="ag-field">글<textarea id="pt-text" rows="10" maxlength="400000"></textarea></label>
      <div class="ag-row"><button class="ag-btn primary" type="button" data-act="paste-go">첨부하기</button></div>`);
  }

  /* ---------- 첨부 ---------- */
  function renderAtts() {
    ui.atts.innerHTML = S.pending.map((a, i) => {
      const k = a.doc ? a.doc.kind : (a.name.split(".").pop() || "").toLowerCase() === "pdf" ? "pdf" : /docx$/i.test(a.name) ? "docx" : "text";
      const sub = a.err ? esc(a.err) : a.uploading ? `올리는 중 ${a.pct || 0}%` : a.doc ? `${a.doc.pages_n}${a.doc.kind === "pdf" ? "쪽" : "덩이"} · ${a.doc.chars.toLocaleString()}자${a.doc.warnings && a.doc.warnings.length ? " · ⚠ " + esc(a.doc.warnings[0]) : ""}` : "";
      return `<div class="ag-att${a.err ? " bad" : ""}" title="${esc(a.doc ? a.doc.preview : a.name)}"><span class="ic ${k}">${KIND[k] || "TXT"}</span><span class="nm"><b>${esc(a.name)}</b><small>${sub}</small>${a.uploading ? `<span class="pg"><i style="width:${a.pct || 0}%"></i></span>` : ""}</span>
        <button class="ag-icon" type="button" data-act="att-del" data-i="${i}" aria-label="${esc(a.name)} 빼기">${IC.x}</button></div>`;
    }).join("");
  }
  function upload(file) {
    if (!S.online) return;
    const a = { name: file.name || "붙여 넣은 그림", uploading: true, pct: 0 };
    S.pending.push(a);
    const ext = (a.name.split(".").pop() || "").toLowerCase();
    if (!["pdf", "docx", "txt", "md"].includes(ext)) { a.uploading = false; a.err = "PDF·DOCX·TXT·MD만 올릴 수 있어요"; renderAtts(); return; }
    if (file.size > MAX_MB * 1048576) { a.uploading = false; a.err = `${kb(file.size)} — ${MAX_MB}MB까지만 돼요`; renderAtts(); return; }
    renderAtts();
    const x = new XMLHttpRequest();
    x.open("POST", API + "upload");
    x.setRequestHeader("X-Filename", encodeURIComponent(a.name));
    x.setRequestHeader("Content-Type", "application/octet-stream");
    x.upload.onprogress = (e) => { if (e.lengthComputable) { a.pct = Math.round((e.loaded / e.total) * 100); renderAtts(); } };
    x.onload = () => {
      a.uploading = false;
      let d = null; try { d = JSON.parse(x.responseText); } catch (e) {}
      if (x.status === 200 && d && d.ok) a.doc = d.doc; else a.err = (d && d.error) || `올리지 못했어요 (${x.status})`;
      renderAtts();
    };
    x.onerror = () => { a.uploading = false; a.err = "연결 오류로 올리지 못했어요"; renderAtts(); };
    x.send(file);
  }
  async function uploadText(text, name) {
    const a = { name: (name || "붙여 넣은 글") + ".txt", uploading: true, pct: 50 };
    S.pending.push(a); renderAtts();
    try { const d = await api("upload", { json: { text, name } }); a.doc = d.doc; a.name = d.doc.name; }
    catch (e) { a.err = e.message; }
    a.uploading = false; renderAtts();
  }

  /* ---------- 이벤트 ---------- */
  function autosize() { ui.input.style.height = "auto"; ui.input.style.height = Math.min(200, ui.input.scrollHeight) + "px"; }
  ui.input.addEventListener("input", autosize);
  ui.input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendChat(ui.input.value); }
  });
  ui.input.addEventListener("paste", (e) => {
    const cd = e.clipboardData; if (!cd) return;
    if (cd.files && cd.files.length) { e.preventDefault(); [...cd.files].forEach(upload); return; }
    const t = cd.getData("text/plain");
    if (t && t.length > 1500) { e.preventDefault(); uploadText(t, "붙여 넣은 글"); toast("긴 글은 자료로 첨부했어요."); }
  });
  ui.form.addEventListener("submit", (e) => { e.preventDefault(); sendChat(ui.input.value); });
  ui.file.addEventListener("change", () => { [...ui.file.files].forEach(upload); ui.file.value = ""; });
  $("#opt-types").addEventListener("change", typesLabel);
  document.addEventListener("click", (e) => { const d = $("#opt-types"); if (d.open && !d.contains(e.target)) d.open = false; });

  // 끌어다 놓기
  let dragN = 0;
  const main = $(".ag-main");
  main.addEventListener("dragenter", (e) => { if (!S.online || ![...(e.dataTransfer.types || [])].includes("Files")) return; e.preventDefault(); dragN++; ui.drop.hidden = false; });
  main.addEventListener("dragover", (e) => { if (S.online && [...(e.dataTransfer.types || [])].includes("Files")) e.preventDefault(); });
  main.addEventListener("dragleave", () => { dragN = Math.max(0, dragN - 1); if (!dragN) ui.drop.hidden = true; });
  main.addEventListener("drop", (e) => { e.preventDefault(); dragN = 0; ui.drop.hidden = true; if (S.online) [...(e.dataTransfer.files || [])].forEach(upload); });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { if (!ui.modal.hidden) closeModal(); else if (ui.root.classList.contains("side-open")) sideOpen(false); }
    if (e.key === "Tab" && !ui.modal.hidden) {         // 모달 안에서 포커스 돌리기
      const f = $$('button:not(:disabled), a[href], input:not(:disabled), select, textarea', ui.modal);
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    }
  });
  ui.modal.addEventListener("click", (e) => { if (e.target === ui.modal) closeModal(); });
  ui.modal.addEventListener("change", (e) => {
    if (e.target.matches("[data-pick-n]")) {
      e.target.closest(".ag-pq").classList.toggle("sel", e.target.checked);
      const n = $$("[data-pick-n]:checked", ui.modal).length;
      $("#rg-n").textContent = n; $("#rg-c").textContent = n;
      const b = $('[data-act="regen-go"]', ui.modal); b.disabled = !n || n > S.balance;
      b.textContent = n > S.balance ? "크레딧이 부족해요" : "골라서 교체";
    }
  });
  document.addEventListener("input", (e) => { const c = e.target.closest(".ag-plan"); if (c) planSum(c); });
  document.addEventListener("change", (e) => { const c = e.target.closest(".ag-plan"); if (c) planSum(c); });

  document.addEventListener("click", async (e) => {
    const ex = e.target.closest("[data-ex]");
    if (ex) { ui.input.value = ex.dataset.ex; autosize(); ui.input.focus(); return; }
    const cv = e.target.closest("[data-conv]");
    if (cv) { sideOpen(false); openConv(cv.dataset.conv); return; }
    const xb = e.target.closest("[data-exam]:not(.ag-exam)");
    if (xb) {
      sideOpen(false);
      const x = S.exams.find((v) => v.id === xb.dataset.exam);
      if (x && x.conv_id && (!S.conv || S.conv.id !== x.conv_id)) { await openConv(x.conv_id, true); const c = $(`.ag-exam[data-exam="${CSS.escape(x.id)}"]`); if (c) c.scrollIntoView({ block: "center" }); }
      else preview(xb.dataset.exam, false);
      return;
    }
    const b = e.target.closest("[data-act]");
    if (!b) return;
    const act = b.dataset.act;
    if (act === "new") newChat();
    else if (act === "side-open") sideOpen(true);
    else if (act === "side-close") sideOpen(false);
    else if (act === "attach") ui.file.click();
    else if (act === "paste-text") pasteModal();
    else if (act === "paste-go") {
      const t = $("#pt-text").value; if (t.trim().length < 20) { toast("20자 이상 붙여 넣어 주세요."); return; }
      closeModal(); uploadText(t, $("#pt-name").value.trim() || "붙여 넣은 글");
    }
    else if (act === "att-del") { S.pending.splice(+b.dataset.i, 1); renderAtts(); }
    else if (act === "modal-close") closeModal();
    else if (act === "attend") {
      try { const d = await api("account/attend", { json: {} }); setBalance(d.balance); ui.attend.disabled = true; ui.attend.textContent = "오늘 출석 완료"; toast(d.added ? `출석 +${d.added} 크레딧` : "오늘은 이미 출석했어요"); }
      catch (err) { toast(err.message); }
    }
    else if (act === "row-add") { const tb = $("tbody", b.closest(".ag-plan")); tb.insertAdjacentHTML("beforeend", planRow({ name: "새 영역", type: "mcq5", count: 5, topics: "" })); planSum(b.closest(".ag-plan")); $("tbody tr:last-child input", b.closest(".ag-plan")).focus(); }
    else if (act === "row-del") { const card = b.closest(".ag-plan"); if ($$("tbody tr", card).length > 1) { b.closest("tr").remove(); planSum(card); } else toast("영역은 하나 이상 있어야 해요."); }
    else if (act === "generate") { const card = b.closest(".ag-plan"); b.disabled = true; await startGenerate(readPlan(card), card); }
    else if (act === "retry") {
      b.disabled = true;
      try { const d = await api("convs/" + encodeURIComponent(S.conv.id)); if (d.conv.plan) await startGenerate(d.conv.plan); } catch (err) { addErr(err.message); }
    }
    else if (act === "preview") preview(b.dataset.id, false);
    else if (act === "regen") preview(b.dataset.id, true);
    else if (act === "regen-go") {
      const nums = $$("[data-pick-n]:checked", ui.modal).map((x) => +x.dataset.pickN);
      b.disabled = true;
      try {
        const d = await api(`my-exams/${encodeURIComponent(b.dataset.id)}/regenerate`, { json: { items: nums } });
        setBalance(d.balance); closeModal();
        const card = addRegenJob(d, b.dataset.id, nums);
        card.scrollIntoView({ block: "center" });
      } catch (err) { toast(err.message); b.disabled = false; }
    }
    else if (act === "visibility") { await loadSide(); visibilityModal(b.dataset.id); }
    else if (act === "vis-check" || act === "vis-save") {
      const id = b.dataset.id, own = $("#vis-own").checked;
      const vis = (($("input[name=vis]:checked", ui.modal) || {}).value) || "private";
      b.disabled = true;
      try {
        if (act === "vis-check") { const d = await api(`my-exams/${encodeURIComponent(id)}/overlap`, { json: { own_writing: own } }); $("#vis-rep").innerHTML = reportHTML(d.report); }
        else {
          const d = await api(`my-exams/${encodeURIComponent(id)}/visibility`, { json: { visibility: vis, own_writing: own } });
          if (d.report) $("#vis-rep").innerHTML = reportHTML(d.report);
          if (d.ok) { toast(vis === "public" ? "공개로 바꿨어요" : "비공개로 바꿨어요"); await refreshExamCards(id); if (vis === "private" || d.report.ok) setTimeout(closeModal, vis === "public" ? 900 : 0); }
          else toast(d.error || "공개할 수 없어요");
          refreshExamCards(id);
        }
      } catch (err) { toast(err.message); }
      b.disabled = false;
    }
  });
  function addRegenJob(d, id, nums) {
    const col = botShell();
    col.innerHTML = `<div class="ag-bubble">${md(`${nums.join(", ")}번 문항을 새로 쓰고 있어요 (${d.cost} 크레딧).`)}</div>`;
    const card = document.createElement("div");
    card.className = "ag-card ag-job";
    card.innerHTML = `<ol class="ag-stepper">${STEPS.map((s) => `<li>${s}</li>`).join("")}</ol><div class="ag-joblog" aria-live="polite"></div>`;
    col.appendChild(card);
    const steps = $$(".ag-stepper li", card), logEl = $(".ag-joblog", card);
    const setStep = (k, bad) => steps.forEach((li, i) => { li.className = i < k ? "ok" : i === k ? (bad ? "bad" : "on") : ""; });
    const line = (t) => { logEl.textContent += (logEl.textContent ? "\n" : "") + t; logEl.scrollTop = logEl.scrollHeight; };
    setStep(0);
    const es = new EventSource(`${API}jobs/${encodeURIComponent(d.job_id)}/events`);
    es.addEventListener("step", (m) => { const v = JSON.parse(m.data); setStep(v.step); line(`▸ ${v.label}${v.detail ? " — " + v.detail : ""}`); });
    es.addEventListener("log", (m) => line(JSON.parse(m.data).text));
    es.addEventListener("done", async (m) => { es.close(); const v = JSON.parse(m.data); setStep(5); setBalance(v.balance);
      line(`✓ ${(v.exam.replaced || []).join(", ") || "없음"}번 교체 완료`); await refreshExamCards(id); });
    es.addEventListener("error", (m) => { es.close(); if (m.data) { const v = JSON.parse(m.data); setStep(2, true); line("⚠ " + v.text); setBalance(v.balance); } });
    scrollDown(true);
    return card;
  }

  /* ---------- 시작 ---------- */
  (async function init() {
    /* [mock-request] request.html의 "Agent 창에서 바로 만들기": ?ask=<요청 문구>를 입력란에 미리 채운다(보내지는 않음) */
    const ask = (new URLSearchParams(location.search).get("ask") || "").slice(0, 4000);
    if (ask) { ui.input.value = ask; S.askPrefill = true; }
    typesLabel(); autosize();
    let st = null;
    try {
      const r = await fetch(API + "status", { cache: "no-store" });
      const t = await r.text();
      try { st = JSON.parse(t); } catch (e) { st = null; }
      // [community-hook] 계정 서버(Pages Functions)에서 열면 온라인 모드: agent-online.js가 화면을 맡는다(생성은 서버 워커)
      if (r.ok && st && st.app === "mocklab-api" && window.AgentOnline) return window.AgentOnline.boot(st);
      if (!r.ok || !st || st.app !== "mocklab-agent") return offline(r.ok ? "응답이 Agent 서버가 아니에요(정적 서버)" : `api/status → ${r.status}`);
    } catch (e) { return offline("서버에 연결하지 못했어요"); }
    S.online = true; S.status = st;
    ui.engine.textContent = st.engine.label;
    ui.chip.hidden = false; ui.chip.textContent = "엔진 · " + st.engine.label; ui.chip.title = `생성: ${st.engine.model} / 대화: ${st.engine.chat_model}`;
    setBalance(st.balance);
    if (st.attended_today) { ui.attend.disabled = true; ui.attend.textContent = "오늘 출석 완료"; }
    $("#ag-cost-note").textContent = `시험 하나 = 기본 ${st.costs.base} + 문항당 ${st.costs.per_item} 크레딧, 문항 교체는 문항당 ${st.costs.regen_per_item}. 지금은 연습용 크레딧이라 결제는 없어요.`;
    const q = new URLSearchParams(location.search).get("c") || ls.get("mocklab-agent-conv");
    await loadSide();
    if (q && /^[a-z0-9-]+$/.test(q) && !S.askPrefill) await openConv(q, true); else hello();   // [mock-request] ask가 있으면 새 대화로
  })();
})();
