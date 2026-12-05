/* 과목별 학습 허브(<base>/learn.html) [ia-nav]: 이 브라우저의 기록으로 단원별 진도·다음 레슨·본 강의·덱 진도를 표시한다.
 * 페이지는 tools/subjects.py learn_body()가 정적으로 그린다(단원은 <details>로 접힘). 기록: mocklab-lessons-v1 · mocklab-lectures-v1 · mocklab-voca-v1 */
(function () {
  "use strict";
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch (e) { return {}; } };
  const app = document.getElementById("lh-app");
  if (!app) return;
  const L = read("mocklab-lessons-v1"), V = read("mocklab-lectures-v1"), C = read("mocklab-voca-v1");
  const done = L.done || {}, readPct = L.read || {};
  let next = null, firstOpen = null;
  app.querySelectorAll(".lh-unit").forEach((u) => {
    const as = [...u.querySelectorAll("a[data-lid]")];
    let n = 0;
    as.forEach((a) => {
      const id = a.dataset.lid;
      if (done[id]) { n++; a.classList.add("done"); a.insertAdjacentHTML("beforeend", '<i class="lh-ok" aria-label="완료">✓</i>'); }
      else if (!next) next = a;
      if (!done[id] && readPct[id]) a.classList.add("started");
    });
    const pct = as.length ? Math.round((n / as.length) * 100) : 0;
    const bar = u.querySelector(".lh-u-bar i");
    if (bar) bar.style.width = pct + "%";
    const lab = u.querySelector("[data-unit-n]");
    if (lab) lab.textContent = n ? `${n}/${as.length}` : `${as.length}개`;
    if (n && n < as.length && !firstOpen) firstOpen = u;
    u.classList.toggle("full", n === as.length && n > 0);
  });
  const lastId = L.last && !done[L.last] ? L.last : null;
  const lastA = lastId && app.querySelector(`a[data-lid="${CSS.escape(lastId)}"]`);
  const target = lastA || next;
  const box = app.querySelector("[data-lh-next]");
  if (box && target) {
    const t = target.querySelector("span").textContent;
    box.innerHTML = `<a class="tp-btn primary" href="${target.getAttribute("href")}">${lastA ? "이어 읽기" : Object.keys(done).length ? "다음 레슨" : "첫 레슨 시작"} · ${t.replace(/[<>&]/g, "")}</a>`;
    box.hidden = false;
  }
  (firstOpen || (target && target.closest(".lh-unit")) || app.querySelector(".lh-unit")) && ((firstOpen || (target && target.closest(".lh-unit")) || app.querySelector(".lh-unit")).open = true);
  app.querySelectorAll("a[data-vid]").forEach((a) => { if ((V.done || {})[a.dataset.vid]) { a.classList.add("done"); a.insertAdjacentHTML("beforeend", '<i class="lh-ok" aria-label="다 봄">✓</i>'); } });
  app.querySelectorAll("a[data-deck]").forEach((a) => {
    const id = a.dataset.deck, d = id === "teps" ? C : (C.decks || {})[id];
    const days = d && d.days ? Object.keys(d.days).filter((k) => { const r = d.days[k]; return r && ((r.seen && r.seen.length) || r.quizBest != null); }).length : 0;
    if (days) a.insertAdjacentHTML("beforeend", `<em>${days}일 학습</em>`);
  });
})();
