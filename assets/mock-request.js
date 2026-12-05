/* 모의고사랩 — "다음 모의고사 / 모의고사 더 요청하기" (2026-12-05)
 *
 *  1) 결과 화면 카드: TEPS(teps.js가 MockRequest.mountResult 호출)·범용 실행기(exam-core의 mocklab:exam-render "result" 이벤트)
 *     아직 안 푼 회차가 있으면 그 회차로 가는 단추, 그 시험(레벨)의 모든 회차를 한 번 이상 제출했으면 "모의고사 더 요청하기"를 강조
 *  2) 챕터 허브: <p data-mreq-hub="jlptn2,jlptn1"> 안의 작은 링크 → 모두 푼 레벨이 있으면 그 레벨로 강조
 *  3) 요청 폼(request.html의 #mreq-form): 서버에 따라 보내는 곳이 다르다
 *     - api/status app "mocklab-agent" + beta  → POST api/beta/feedback (category "모의고사 요청") → tools/feedback_cli.py 에서 보임
 *     - app "mocklab-agent" (로컬 5192)         → 이 브라우저에 저장 + Agent 창에서 바로 만들기(요청 문구 미리 채움)
 *     - 정적 배포(app "static")·계정 서버       → config.json request_url(GitHub 저장소)이 있으면 이슈 작성 링크(미리 채움), 없으면 이 브라우저에만 저장
 *     어느 경우든 localStorage "mocklab-mreq-v1"에 남겨 "요청한 목록"을 보여 준다.
 *  회차 완료 여부는 기존 기록(mocklab-teps-v1, mocklab-exam-<시험>-v1 의 history[].id)을 읽기만 한다 — 저장 형식은 바꾸지 않는다.
 *  카드·허브 요소는 data-mreq 표식을 단다(골든 비교에서 제외).
 */
(function () {
  "use strict";
  if (window.MockRequest) return;
  const SCRIPT = document.currentScript;
  const ROOT = SCRIPT && SCRIPT.src ? new URL("..", SCRIPT.src).href : new URL("./", location.href).href;
  const REQ_KEY = "mocklab-mreq-v1";
  const MAX_MSG = 500, MAX_AREA = 60, MAX_OTHER = 40;
  const DIFFS = ["상관없음", "더 쉽게", "비슷하게", "더 어렵게"];
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const load = (k) => { try { return JSON.parse(localStorage.getItem(k)) || null; } catch (e) { return null; } };
  const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
  const url = (p) => new URL(p, ROOT).href;

  // CSS는 스크립트가 스스로 붙인다(결과 화면·허브·요청 페이지 어디서 불러도 같게)
  if (!document.querySelector('link[data-mreq-css]')) {
    const lk = document.createElement("link");
    lk.rel = "stylesheet"; lk.href = url("assets/mock-request.css"); lk.setAttribute("data-mreq-css", "");
    document.head.appendChild(lk);
  }

  /* ---------- 회차 목록(공식) · 풀이 기록 ---------- */
  let libP = null;
  function library() {
    if (!libP) libP = fetch(url("data/library/official.json"), { cache: "no-cache" }).then((r) => (r.ok ? r.json() : { items: [] })).then((d) => (d && d.items) || []).catch(() => []);
    return libP;
  }
  // 한 시험(레벨)의 회차와 완료 여부. adapter가 teps·generic인 것만(한양대처럼 회차 기록이 따로인 것은 제외)
  function progressOf(items, exam) {
    const rounds = items.filter((x) => x.exam === exam && x.category !== "dev" && (x.adapter === "teps" || x.adapter === "generic") && x.history);
    if (!rounds.length) return null;
    const hist = (load(rounds[0].history) || {}).history;
    const done = new Set((Array.isArray(hist) ? hist : []).filter((h) => h && (h.exam == null || h.exam === exam)).map((h) => h.id));
    const rs = rounds.map((x) => ({ test: x.test, title: x.title, short: shortTitle(x.title), play: x.play, done: done.has(x.test) }));
    const n = rs.filter((r) => r.done).length;
    return { exam, name: rounds[0].exam_name || exam, rounds: rs, done: n, total: rs.length, all: n === rs.length, tags: rounds[0].tags || [] };
  }
  const shortTitle = (t) => { const m = /제\s*\d+\s*회/.exec(t || ""); return m ? m[0].replace(/\s+/g, "") : t || ""; };
  const requestHref = (exam, from) => url("request.html?exam=" + encodeURIComponent(exam) + (from ? "&from=" + encodeURIComponent(from) : ""));

  /* ---------- 1) 결과 화면 카드 ---------- */
  function cardHTML(p, current) {
    if (p.all) {
      return `<div class="mreq-card all" data-mreq role="region" aria-label="모의고사 더 요청하기">
        <div class="mreq-top"><span class="mreq-k">모든 회차 완료</span><b>${esc(p.name)} ${p.total}회를 모두 풀었어요</b></div>
        <p class="mreq-p">새 회차가 더 필요하면 알려 주세요. 원하는 영역·난이도를 적어 주시면 다음 회차를 만들 때 반영해요.</p>
        <div class="mreq-acts"><a class="tp-btn primary" href="${esc(requestHref(p.exam, current))}" data-mreq-go>모의고사 더 요청하기</a></div></div>`;
    }
    const left = p.rounds.filter((r) => !r.done && r.test !== current);
    const next = left[0] || p.rounds.find((r) => !r.done);
    return `<div class="mreq-card" data-mreq role="region" aria-label="다음 모의고사">
      <div class="mreq-top"><span class="mreq-k">다음 모의고사</span><b>${esc(p.name)} ${p.done}/${p.total}회 풀었어요</b></div>
      <p class="mreq-p">아직 안 푼 회차: ${p.rounds.filter((r) => !r.done).map((r) => esc(r.short)).join(" · ")}</p>
      <div class="mreq-acts">${next ? `<a class="tp-btn" href="${esc(url(next.play))}" data-mreq-next="${esc(next.test)}">${esc(next.short)} 풀기</a>` : ""}<a class="mreq-more" href="${esc(requestHref(p.exam, current))}">모의고사 더 요청하기</a></div></div>`;
  }
  function mountResult(host, exam, current) {
    if (!host || !exam || !/^[a-z0-9-]+$/i.test(exam)) return;
    let slot = host.querySelector(":scope > [data-mreq]");
    if (!slot) { slot = document.createElement("div"); slot.setAttribute("data-mreq", ""); slot.hidden = true; host.appendChild(slot); }
    library().then((items) => {
      const p = progressOf(items, exam);
      if (!p || !slot.isConnected) return;
      slot.outerHTML = cardHTML(p, current);
    });
  }
  // 범용 실행기: 결과를 그릴 때마다(영역 탭 전환 포함) 카드를 다시 붙인다
  window.addEventListener("mocklab:exam-render", (ev) => {
    const d = ev.detail || {};
    if (d.view !== "result" || !d.app) return;
    mountResult(d.app.querySelector(".tp-result"), d.E, d.TID);
  });

  /* ---------- 2) 챕터 허브 링크 ---------- */
  function mountHubs() {
    const hubs = document.querySelectorAll("[data-mreq-hub]");
    if (!hubs.length) return;
    library().then((items) => {
      hubs.forEach((el) => {
        const ps = el.getAttribute("data-mreq-hub").split(",").map((x) => progressOf(items, x.trim())).filter(Boolean);
        if (!ps.length) return;
        const full = ps.filter((p) => p.all);
        const a = el.querySelector("a");
        if (!full.length || !a) return;
        el.classList.add("all");
        a.href = requestHref(full[0].exam);
        a.textContent = `${full.map((p) => p.name.replace(/\s*모의고사$/, "")).join("·")} 모든 회차를 다 풀었어요 → 모의고사 더 요청하기`;
      });
    });
  }

  /* ---------- 3) 요청 폼 ---------- */
  function requests() { const d = load(REQ_KEY); return d && Array.isArray(d.items) ? d.items : []; }
  function saveRequest(x) {
    const items = requests();
    items.unshift(x);
    store(REQ_KEY, { v: 1, items: items.slice(0, 50) });
  }
  let statusP = null;
  function serverMode() {
    if (!statusP) statusP = fetch(url("api/status"), { cache: "no-store", credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null)).catch(() => null)
      .then((st) => {
        if (st && st.app === "mocklab-agent") return st.beta ? "beta" : "local";
        if (st && st.app === "mocklab-api") return "online";
        return "static";
      });
    return statusP;
  }
  function composeText(r) {
    const lines = [`[모의고사 요청] ${r.exam_name}${r.exam && r.exam !== "other" ? ` (${r.exam})` : ""}`];
    if (r.progress) lines.push(`푼 회차: ${r.progress}`);
    lines.push(`영역: ${r.area || "상관없음"}`);
    lines.push(`난이도: ${r.diff || "상관없음"}`);
    if (r.msg) lines.push("하고 싶은 말:", r.msg);
    return lines.join("\n");
  }
  function agentPrompt(r) {
    return `${r.exam_name} 형식으로 새 모의고사를 만들어 줘.` + (r.area ? ` 영역: ${r.area}.` : "") + (r.diff && r.diff !== "상관없음" ? ` 난이도: ${r.diff}.` : "") + (r.msg ? ` 요청: ${r.msg}` : "");
  }
  function issueURL(base, r) {
    const b = String(base || "").replace(/\/+$/, "").replace(/\/issues(\/new)?$/, "");
    if (!/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/.test(b)) return "";
    const body = composeText(r) + "\n\n---\n모의고사랩 요청 폼에서 보냈어요. 이 이슈는 누구나 볼 수 있으니 이름·연락처 같은 개인정보는 적지 마세요.";
    return `${b}/issues/new?labels=mock-request&title=${encodeURIComponent(`[모의고사 요청] ${r.exam_name}`)}&body=${encodeURIComponent(body)}`;
  }

  function initForm(form) {
    const $ = (s) => form.querySelector(s);
    const qs = new URLSearchParams(location.search);
    const page = form.closest("[data-request-url]") || document.querySelector("[data-request-url]");
    const REQ_URL = page ? page.getAttribute("data-request-url") || "" : "";
    const sel = $("#mreq-exam"), other = $("#mreq-other"), otherRow = $("#mreq-other-row"), prog = $("#mreq-prog"),
      area = $("#mreq-area"), areaList = document.getElementById("mreq-area-list"), diff = $("#mreq-diff"),
      msg = $("#mreq-msg"), count = $("#mreq-count"), out = document.getElementById("mreq-out"), send = $("#mreq-send"),
      modeNote = document.getElementById("mreq-mode");
    area.maxLength = MAX_AREA; msg.maxLength = MAX_MSG; other.maxLength = MAX_OTHER;
    diff.innerHTML = DIFFS.map((d) => `<option>${esc(d)}</option>`).join("");
    let items = [], mode = "static";
    const progressNow = () => (sel.value && sel.value !== "other" ? progressOf(items, sel.value) : null);
    function refresh() {
      otherRow.hidden = sel.value !== "other";
      const p = progressNow();
      prog.innerHTML = p ? (p.all ? `<b>${p.total}회를 모두 풀었어요.</b> 다음 회차에 바라는 점을 적어 주세요.` : `${p.total}회 중 ${p.done}회 풀었어요` + (p.rounds.some((r) => !r.done) ? ` · 아직 안 푼 회차: ${p.rounds.filter((r) => !r.done).map((r) => `<a href="${esc(url(r.play))}">${esc(r.short)}</a>`).join(" · ")}` : "")) : "";
      prog.hidden = !p;
      areaList.innerHTML = (p ? p.tags : []).map((t) => `<option value="${esc(t)}"></option>`).join("");
    }
    msg.addEventListener("input", () => { count.textContent = `${msg.value.length} / ${MAX_MSG}`; });
    sel.addEventListener("change", refresh);

    function renderMode() {
      send.textContent = mode === "beta" ? "요청 보내기" : mode === "local" ? "요청 저장" : REQ_URL ? "GitHub에 요청 남기기" : "요청 저장";
      modeNote.innerHTML = mode === "beta" ? "요청은 운영자에게 의견(종류: 모의고사 요청)으로 전달돼요. 처리 상황은 <a href=\"/beta/feedback\">내 의견</a>에서 볼 수 있어요."
        : mode === "local" ? "로컬 실행이라 요청은 이 브라우저에 저장돼요. 지금 바로 만들고 싶으면 Agent 창을 쓰세요."
        : REQ_URL ? "GitHub 이슈 작성 화면이 새 탭으로 열려요(내용은 미리 채워져요). GitHub 계정이 필요하고, 이슈는 누구나 볼 수 있어요."
        : "지금은 요청을 받는 곳이 준비 중이라 이 브라우저에만 저장돼요. 급하면 <a href=\"" + esc(url("contact.html")) + "\">문의 페이지</a>로 알려 주세요.";
      form.setAttribute("data-mode", mode);
    }
    function current() {
      const p = progressNow();
      const isOther = sel.value === "other";
      const name = isOther ? other.value.trim().slice(0, MAX_OTHER) : (p ? p.name : (sel.selectedOptions[0] || {}).textContent || "");
      return { exam: sel.value, exam_name: name, area: area.value.trim().slice(0, MAX_AREA), diff: diff.value, msg: msg.value.trim().slice(0, MAX_MSG),
        progress: p ? `${p.done}/${p.total}` + (p.done ? ` (${p.rounds.filter((r) => r.done).map((r) => r.test).join(", ")})` : "") : "", from: (qs.get("from") || "").replace(/[^a-z0-9-]/gi, "") };
    }
    function done(r, via, ref, html) {
      saveRequest({ at: Date.now(), exam: r.exam, exam_name: r.exam_name, area: r.area, diff: r.diff, msg: r.msg, via, ref: ref || null });
      out.className = "mreq-out ok"; out.innerHTML = html; out.hidden = false;
      renderList();
    }
    function agentLink(r) {
      return mode === "beta" || mode === "local" || mode === "online" ? ` <a class="tp-btn sm" data-mreq-agent href="${esc(url("agent.html?ask=" + encodeURIComponent(agentPrompt(r))))}">Agent 창에서 바로 만들기</a>` : "";
    }
    form.addEventListener("submit", (ev) => {
      ev.preventDefault();
      const r = current();
      out.hidden = false; out.className = "mreq-out";
      if (!r.exam) { out.className = "mreq-out err"; out.textContent = "시험을 골라 주세요."; sel.focus(); return; }
      if (r.exam === "other" && r.exam_name.length < 2) { out.className = "mreq-out err"; out.textContent = "원하는 시험 이름을 적어 주세요."; other.focus(); return; }
      if (mode === "beta") {
        send.disabled = true; out.textContent = "보내는 중…";
        const body = { category: "모의고사 요청", message: composeText(r),
          context: { url: location.pathname + location.search, viewport: innerWidth + "x" + innerHeight + "@" + (window.devicePixelRatio || 1), ua: navigator.userAgent } };
        fetch(url("api/beta/feedback"), { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
          .then((x) => x.json().catch(() => ({ ok: false, error: "응답을 읽지 못했어요." })))
          .then((d) => {
            if (!d || !d.ok) throw new Error((d && d.error) || "보내지 못했어요.");
            done(r, "beta", "#" + d.feedback.id, `요청을 보냈어요 (#${esc(d.feedback.id)}). 처리 상황은 <a href="/beta/feedback">내 의견</a>에서 볼 수 있어요.` + agentLink(r));
            msg.value = ""; count.textContent = `0 / ${MAX_MSG}`;
          })
          .catch((e) => { out.className = "mreq-out err"; out.textContent = e.message || "보내지 못했어요. 잠시 뒤 다시 해 주세요."; })
          .finally(() => { send.disabled = false; });
        return;
      }
      if ((mode === "static" || mode === "online") && REQ_URL) {
        const u = issueURL(REQ_URL, r);
        if (u) {
          const w = window.open(u, "_blank", "noopener");
          done(r, "github", null, `GitHub 이슈 작성 화면을 열었어요. 거기서 <b>Submit new issue</b>를 눌러야 요청이 올라가요. ` +
            `<a href="${esc(u)}" target="_blank" rel="noopener" data-mreq-issue>${w ? "다시 열기" : "이슈 작성 화면 열기"}</a>` + agentLink(r));
          return;
        }
      }
      done(r, "local", null, (mode === "local" ? "이 브라우저에 요청을 저장했어요." : "이 브라우저에 요청을 저장했어요. 요청 받는 곳이 열리면 다시 보내 주세요.") + agentLink(r));
    });

    const listEl = document.getElementById("mreq-list");
    const VIA = { beta: "운영자에게 보냄", github: "GitHub 이슈 작성", local: "이 브라우저에 저장" };
    function renderList() {
      const xs = requests();
      listEl.innerHTML = xs.length ? xs.map((x) => `<li><div class="mreq-li-h"><b>${esc(x.exam_name)}</b><span>${esc(new Date(x.at).toLocaleDateString("ko-KR"))}</span><span class="mreq-via">${esc(VIA[x.via] || x.via)}${x.ref ? " " + esc(x.ref) : ""}</span></div>` +
        `<p>${esc([x.area && "영역 " + x.area, x.diff && x.diff !== "상관없음" && "난이도 " + x.diff].filter(Boolean).join(" · ") || "영역·난이도 상관없음")}${x.msg ? " — " + esc(x.msg.length > 80 ? x.msg.slice(0, 80) + "…" : x.msg) : ""}</p></li>`).join("")
        : '<li class="mreq-empty">아직 요청한 게 없어요.</li>';
      const clr = document.getElementById("mreq-clear");
      if (clr) clr.hidden = !xs.length;
    }
    const clr = document.getElementById("mreq-clear");
    if (clr) clr.addEventListener("click", () => { if (confirm("이 브라우저에 남은 요청 목록을 지울까요? (이미 보낸 요청은 그대로예요)")) { store(REQ_KEY, { v: 1, items: [] }); renderList(); } });
    renderList();

    Promise.all([library(), serverMode()]).then(([its, m]) => {
      items = its; mode = m;
      const seen = new Map();
      for (const x of its) if (x.category !== "dev" && (x.adapter === "teps" || x.adapter === "generic") && !seen.has(x.exam)) seen.set(x.exam, x.exam_name || x.exam);
      const want = (qs.get("exam") || "").replace(/[^a-z0-9-]/gi, "");
      sel.innerHTML = '<option value="">시험을 골라 주세요</option>' + [...seen].map(([id, n]) => {
        const p = progressOf(its, id);
        return `<option value="${esc(id)}">${esc(n)}${p && p.all ? " · 모두 풀었어요" : ""}</option>`;
      }).join("") + '<option value="other">다른 시험(직접 적기)</option>';
      if (want && (seen.has(want) || want === "other")) sel.value = want;
      if (!sel.value) { const full = [...seen.keys()].find((id) => (progressOf(its, id) || {}).all); if (full) sel.value = full; }
      refresh(); renderMode();
      form.removeAttribute("aria-busy");
    });
  }

  function boot() {
    mountHubs();
    const f = document.getElementById("mreq-form");
    if (f) initForm(f);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();

  window.MockRequest = { mountResult, progressOf, library, serverMode, issueURL, composeText, root: ROOT };
})();
