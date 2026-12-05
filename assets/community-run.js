/* 커뮤니티 모의고사 실행 화면 보조 (exam/run.html?src=community&id=…가 불러옴)
 *  - 문제지 위에 '커뮤니티 모의고사 · 운영자 미확인' 안내
 *  - 채점 결과 화면 위에 띠: 이번 풀이가 포인트·순위표에 들어갔는지(account.js가 보내는 mocklab:attempt), 좋아요, 순위표·평점 링크 */
(function () {
  "use strict";
  // account.js(꼬리말 defer)보다 먼저 실행될 수 있어 DOMContentLoaded까지 기다린다
  if (!window.MocklabAccount && document.readyState === "loading") { document.addEventListener("DOMContentLoaded", start); return; }
  start();
  function start() {
  const q = new URLSearchParams(location.search);
  const id = (q.get("id") || q.get("t") || "").replace(/[^a-z0-9-]/g, "");
  const A = window.MocklabAccount;
  const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const app = document.getElementById("app");
  if (!app || !id) return;
  if (!document.querySelector('link[href$="community.css"]')) {
    const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "../assets/community.css"; document.head.appendChild(l);
  }
  const note = document.createElement("p");
  note.className = "cm-note";
  note.style.margin = "0 0 14px";
  note.innerHTML = `<b>커뮤니티 모의고사</b> · 이용자가 만든 문항이라 운영자가 정확성을 확인하지 않았어요. 틀린 문항은 <a href="../community/exam.html?id=${esc(id)}">모의고사 정보</a>에서 신고해 주세요.`;
  app.parentNode.insertBefore(note, app);
  const crumb = document.querySelector(".tp-crumb a");
  if (crumb) { crumb.href = "../exams.html?src=community"; crumb.textContent = "커뮤니티 모의고사"; }

  let last = null;
  function bar() {
    const res = document.querySelector(".tp-result");
    if (!res || res.querySelector(".cm-runbar")) return;
    const r = last && last.res;
    let msg;
    if (!A || !A.available) msg = "순위표·포인트는 계정 서버가 있는 사이트에서 쌓여요.";
    else if (!r) msg = last && last.why === "no_token" ? "이 풀이는 시작 기록이 없어 순위표에 들어가지 않아요. 다시 풀면 기록돼요." : "결과를 확인하는 중…";
    else if (r.guest) msg = "<b>로그인하지 않고 풀었어요.</b> 로그인하고 풀면 포인트가 쌓이고 순위표에 올라가요.";
    else if (!r.valid) msg = r.why === "too_fast" ? `너무 빨리 끝나 포인트·순위표에 들어가지 않았어요(최소 ${Math.ceil(r.need_seconds / 60)}분).` : r.why === "too_few_answers" ? "문항의 60% 이상에 답해야 완료로 인정돼요." : "이번 풀이는 인정되지 않았어요.";
    else msg = `<b>서버 채점 ${r.pct}%</b> · 순위표에 반영했어요${r.reward && r.reward.self ? ` · 완료 포인트 <b>+${r.reward.self}P</b>` : ""}${r.reward && r.reward.creator ? " · 만든 사람에게도 포인트가 갔어요" : ""}.`;
    const div = document.createElement("div");
    div.className = "cm-runbar";
    div.innerHTML = `<div class="top"><span class="cm-chip c">커뮤니티 모의고사</span><div class="cm-row">
        <a class="cm-btn sm" href="../community/exam.html?id=${esc(id)}#cm-board">순위표</a>
        <a class="cm-btn sm" href="../community/exam.html?id=${esc(id)}">별점·댓글</a>
        ${A && A.user ? `<button type="button" class="cm-btn sm" data-cm-like>♥ 좋아요</button>` : A && A.available ? `<button type="button" class="cm-btn sm primary" data-cm-login>로그인</button>` : ""}</div></div>
      <div class="msg" aria-live="polite">${msg}</div>`;
    res.insertBefore(div, res.firstChild);
  }
  function refresh() { const b = document.querySelector(".cm-runbar"); if (b) b.remove(); bar(); }
  new MutationObserver(bar).observe(app, { childList: true });
  window.addEventListener("mocklab:attempt", (ev) => { if (ev.detail && ev.detail.exam_id === id) { last = ev.detail; refresh(); } });
  document.addEventListener("click", async (ev) => {
    if (ev.target.closest("[data-cm-login]")) A.openLogin("로그인하고 다시 풀면 포인트가 쌓이고 순위표에 올라가요.");
    const lk = ev.target.closest("[data-cm-like]");
    if (lk) {
      try { const r = await A.api(`community/exams/${id}/like`, { json: { on: true } }); lk.setAttribute("aria-pressed", "true"); lk.textContent = `♥ ${r.likes}`; }
      catch (e) { A.toast(e.message); }
    }
  });
  }
})();
