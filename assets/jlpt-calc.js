/* 모의고사랩 JLPT 점수 계산기 · 합격 플래너 (jlpt/score.html) — 점수 규칙은 jlpt.js의 순수부(window.JlptScore)를 그대로 쓴다.
 *  입력값: localStorage "mocklab-jlpt-calc-v1" = {level, N1:{V,R,L}, N2:{V,R,L}} · 목표: JlptScore.setGoal(→ "mocklab-jlpt-goal-v1")
 *  읽기만: 모의고사 기록 "mocklab-exam-jlptn1-v1"·"mocklab-exam-jlptn2-v1"(.history[].extra.raw) */
(function () {
  "use strict";
  const JS = window.JlptScore;
  if (!JS) return;
  const { DIVS, LEVELS } = JS;
  const CALC_KEY = "mocklab-jlpt-calc-v1";
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const load = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const COL = { V: "v", R: "r", L: "l" };
  const DEF = { N1: { V: 27, R: 15, L: 18 }, N2: { V: 32, R: 13, L: 19 } };

  const saved = load(CALC_KEY) || {};
  const goal0 = JS.getGoal();
  const state = { level: LEVELS[saved.level] ? saved.level : goal0 ? goal0.level : "N2" };
  for (const lv of Object.keys(LEVELS)) state[lv] = Object.assign({}, DEF[lv], saved[lv] || {});
  for (const lv of Object.keys(LEVELS)) for (const d of DIVS) state[lv][d.id] = clamp(lv, d.id, state[lv][d.id]);
  try { const q = new URLSearchParams(location.search).get("level"); if (q && LEVELS[q.toUpperCase()]) state.level = q.toUpperCase(); } catch (e) {}

  function clamp(lv, id, v) { v = Math.round(+v); return isFinite(v) ? Math.max(0, Math.min(LEVELS[lv].n[id], v)) : 0; }
  const L = () => LEVELS[state.level];
  const counts = () => Object.assign({}, state[state.level]);
  const saveState = () => store(CALC_KEY, state);

  /* ---------- 입력 ---------- */
  function inputsHTML() {
    const lv = state.level;
    return DIVS.map((d) => `<div class="ts-field" style="--c:var(--lab-sec-${COL[d.id]})">
      <label for="in-${d.id}"><b lang="ja">${esc(d.short)}</b><span>${esc(d.ko)} · ${LEVELS[lv].n[d.id]}문항</span></label>
      <div class="ts-step"><button type="button" class="ts-stb" data-step="${d.id}:-1" aria-label="${esc(d.ko)} 1개 빼기">−</button>
        <input id="in-${d.id}" type="number" inputmode="numeric" min="0" max="${LEVELS[lv].n[d.id]}" step="1" value="${state[lv][d.id]}" data-div="${d.id}">
        <button type="button" class="ts-stb" data-step="${d.id}:1" aria-label="${esc(d.ko)} 1개 더하기">+</button></div>
      <span class="ts-of">/ ${LEVELS[lv].n[d.id]}</span></div>`).join("");
  }

  /* ---------- 결과 ---------- */
  function renderOut() {
    const lv = L(), e = JS.evaluate(lv.id, counts());
    const A = e.adjJ, S = e.linJ;
    const verdict = (j) => (j.pass ? `<em class="ok">합격 추정</em>` : `<em class="bad">불합격 추정</em>`);
    const divs = DIVS.map((d) => {
      const w = e.adj[d.id], v = e.lin[d.id], low = w < lv.min;
      return `<div class="jlc-div" style="--c:var(--lab-sec-${COL[d.id]})" data-div-out="${d.id}"><b lang="ja">${esc(d.short)}</b><span class="v"><span data-adj>${w}</span><small> / 60 · 단순 ${v}</small></span>
        <span class="jlc-meter" role="img" aria-label="${esc(d.ko)} 찍기 보정 ${w}점, 기준점 ${lv.min}"><i style="width:${(w / 60) * 100}%"></i><em style="left:${(lv.min / 60) * 100}%"></em></span>
        ${low ? `<span class="w" data-low="${d.id}">기준점 ${lv.min}점 미만 — 총점과 관계없이 불합격이에요 (기준점까지 ${Math.max(0, JS.needFor(lv.id, d.id, lv.min) - counts()[d.id])}문항 더)</span>` : ""}</div>`;
    }).join("");
    const lowNames = (j) => j.low.map((id) => DIVS.find((d) => d.id === id).short).join("·");
    let msg;
    if (A.pass) msg = `<p class="jlc-ok">찍기 보정 추정으로 총점 ${lv.pass}점 이상, 세 구분 모두 기준점 ${lv.min}점 이상이에요.</p>`;
    else {
      const why = [A.total < lv.pass ? `총점이 합격점 ${lv.pass}점보다 <b>${lv.pass - A.total}</b>점 모자라요` : "", A.low.length ? `<b lang="ja">${esc(lowNames(A))}</b>이 기준점 ${lv.min}점에 못 미쳐요${A.total >= lv.pass ? " — 총점이 넘어도 한 구분이라도 기준점 미만이면 불합격이에요" : ""}` : ""].filter(Boolean).join(". ");
      msg = `<p class="jlc-warn" data-warn>${why}.</p>`;
    }
    if (S.pass !== A.pass) msg += `<p class="ts-next">단순 비례(정답률 × 60)로는 ${S.pass ? "합격" : "불합격"} 추정이에요. ${S.pass ? "찍어서 맞힌 몫이 섞이면 실제보다 높게 보일 수 있어요." : ""}</p>`;
    // 목표·다음 단계
    const g = JS.getGoal();
    let next = "";
    const target = g && g.level === lv.id ? g.score : lv.pass;
    if (!(A.pass && A.total >= target)) {
      const m = JS.moreToReach(lv.id, counts(), target);
      const opts = DIVS.filter((d) => m[d.id] != null).map((d) => `<span lang="ja">${esc(d.short)}</span> +${m[d.id]}문항`);
      next = `<p class="ts-next" data-more>${g && g.level === lv.id ? `목표 <b>${target}</b>점${g.date ? ` (${esc(JS.ddayText(JS.dday(g.date)))})` : ""}` : `합격(${target}점·기준점 ${lv.min})`}까지 한 구분만 더 맞힌다면: ${opts.length ? opts.join(" · ") : "한 구분만 늘려서는 닿지 않아요. 여러 구분을 함께 올려야 해요"}</p>`;
    } else if (g && g.level === lv.id) next = `<p class="ts-next">목표 <b>${g.score}</b>점에 닿았어요.</p>`;
    $("#jlc-out").innerHTML = `<span class="ts-eb">${lv.id} 추정 총점 · 비공식</span>
      <div class="jlc-two"><div class="main"><span>찍기 보정 추정</span><b id="jlc-adj">${A.total}<small> / 180</small></b>${verdict(A)}</div>
        <div><span>단순 비례 (정답률 × 60)</span><b id="jlc-lin">${S.total}<small> / 180</small></b>${verdict(S)}</div></div>
      ${msg}<div class="jlc-divs">${divs}</div>${next}
      <p class="ts-range">빨간 눈금 = 기준점 ${lv.min}점. 합격점 ${lv.pass}점(총점 180점 만점).</p>`;
  }

  /* ---------- 내 모의고사 결과 ---------- */
  function lastResult() {
    const h = load(`mocklab-exam-${L().exam}-v1`);
    const list = (h && Array.isArray(h.history) ? h.history : []).filter((x) => x && x.extra && x.extra.raw && DIVS.every((d) => x.extra.raw[d.id] && x.extra.raw[d.id].n));
    return list.length ? list[list.length - 1] : null;
  }
  function renderLast() {
    const b = $("#jlc-last"), last = lastResult();
    b.hidden = !last;
    if (last) {
      const when = new Date(last.at).toLocaleDateString("ko-KR");
      b.querySelector("span").textContent = `내 모의고사 결과 넣기 (${(last.title || "").replace(/^JLPT /, "")} · ${when})`;
    }
  }

  /* ---------- 목표 ---------- */
  function renderGoalForm() {
    const lv = L(), g = JS.getGoal();
    $("#jlc-presets").innerHTML = lv.presets.map(([v, t]) => `<button type="button" class="ts-pre" data-preset="${v}" aria-pressed="false"><b>${v}</b><small>${esc(t)}</small></button>`).join("");
    $("#jlc-dates").innerHTML = JS.DATES.map((x) => `<button type="button" class="me-chip tp-btn sm ghost" data-date="${x.date}"${JS.dday(x.date) < 0 ? " disabled" : ""}>${esc(x.label)}${JS.dday(x.date) >= 0 ? ` · ${esc(JS.ddayText(JS.dday(x.date)))}` : " · 지남"}</button>`).join("");
    if (g && g.level === lv.id) { $("#goal-score").value = g.score; $("#goal-date").value = g.date || ""; }
    else { $("#goal-score").value = lv.pass; if (!$("#goal-date").value) { const n = JS.nextDate(); $("#goal-date").value = n ? n.date : ""; } }
    $("#goal-score").min = 1;
  }
  function renderGoal() {
    const lv = L(), g = JS.getGoal();
    const v = Math.round(+$("#goal-score").value || 0) || (g && g.level === lv.id ? g.score : lv.pass);
    $("#goal-state").innerHTML = g ? `저장된 목표 <b>${g.level} ${g.score}</b>점${g.date ? ` · 시험일 ${esc(g.date)} <span class="tp-chip">${esc(JS.ddayText(JS.dday(g.date)))}</span>` : ""}${g.level !== lv.id ? ` <small>(지금 보는 레벨은 ${lv.id})</small>` : ""}` : "아직 목표를 저장하지 않았어요.";
    for (const b of document.querySelectorAll("[data-preset]")) b.setAttribute("aria-pressed", String(+b.dataset.preset === v));
    const T = Math.max(lv.pass, Math.min(180, v));
    const cs = JS.combos(lv.id, T);
    const floor = Object.fromEntries(DIVS.map((d) => [d.id, JS.needFor(lv.id, d.id, lv.min)]));
    const head = `<thead><tr><th scope="col">조합</th>${DIVS.map((d) => `<th scope="col" lang="ja" style="--c:var(--lab-sec-${COL[d.id]})">${esc(d.short)}</th>`).join("")}<th scope="col">합계</th></tr></thead>`;
    const rows = cs.map((c) => `<tr data-combo="${c.id}"><th scope="row"><b>${esc(c.label)}</b><small>${esc(c.desc)}</small></th>${DIVS.map((d) =>
      `<td data-label="${esc(d.short)}"><b data-c="${d.id}">${c.cs[d.id]}</b><small>/${lv.n[d.id]}</small><small>${c.adj[d.id]}점</small></td>`).join("")}<td data-label="합계"><b>${c.correct}</b><small>문항</small><small>${c.total}점</small></td></tr>`).join("");
    $("#goal-combos").innerHTML = `<p class="ts-gt">${lv.id} 총점 <b>${T}</b>점(찍기 보정 추정)에 필요한 <b>최소</b> 정답 수${v < lv.pass ? ` <small>— 합격점 ${lv.pass}점보다 낮은 목표는 합격점으로 계산했어요</small>` : ""}</p>
      ${cs.length ? `<div class="tp-table-wrap"><table class="tp-table ts-ctable">${head}<tbody>${rows}</tbody></table></div>` : `<p class="ts-muted">이 목표는 만점에 가까워 조합을 만들 수 없어요.</p>`}
      <p class="jlc-floor" data-floor>기준점 ${lv.min}점만 넘기려 해도 구분마다 최소 ${DIVS.map((d) => `<span lang="ja">${esc(d.short)}</span> <b>${floor[d.id]}</b>/${lv.n[d.id]}`).join(" · ")}문항이 필요해요(찍기 보정 추정). 단순 비례로 계산하면 ${DIVS.map((d) => Math.ceil(((lv.min - 0.5) / 60) * lv.n[d.id] - 1e-9)).join(" · ")}문항이에요.</p>`;
  }

  /* ---------- 시작·이벤트 ---------- */
  function renderAll() {
    for (const b of document.querySelectorAll("[data-level]")) b.setAttribute("aria-pressed", String(b.dataset.level === state.level));
    $("#jlc-inputs").innerHTML = inputsHTML();
    $("#jlc-last-note").hidden = true;
    renderLast(); renderOut(); renderGoalForm(); renderGoal();
  }
  function setVal(id, v, fromInput) {
    state[state.level][id] = clamp(state.level, id, v);
    if (!fromInput) $(`#in-${id}`).value = state[state.level][id];
    saveState(); renderOut();
  }
  document.addEventListener("click", (ev) => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.level) { state.level = b.dataset.level; saveState(); renderAll(); return; }
    if (b.dataset.step) { const [id, d] = b.dataset.step.split(":"); setVal(id, state[state.level][id] + +d); return; }
    if (b.dataset.preset) { $("#goal-score").value = b.dataset.preset; renderGoal(); return; }
    if (b.dataset.date) { $("#goal-date").value = b.dataset.date; return; }
    if (b.id === "jlc-last") {
      const last = lastResult(); if (!last) return;
      for (const d of DIVS) state[state.level][d.id] = clamp(state.level, d.id, Math.round((last.extra.raw[d.id].c / last.extra.raw[d.id].n) * L().n[d.id]));
      saveState(); $("#jlc-inputs").innerHTML = inputsHTML(); renderOut();
      const note = $("#jlc-last-note");
      note.hidden = false;
      note.textContent = `${last.title || ""} 결과(${new Date(last.at).toLocaleDateString("ko-KR")})의 구분별 정답 수를 넣었어요.`;
      return;
    }
    if (b.id === "jlc-reset") { for (const d of DIVS) state[state.level][d.id] = 0; saveState(); $("#jlc-inputs").innerHTML = inputsHTML(); renderOut(); return; }
    if (b.id === "goal-save") {
      const v = Math.round(+$("#goal-score").value || 0), msg = $("#goal-msg");
      if (!(v >= 1 && v <= 180)) { msg.textContent = "목표 점수는 1–180 사이로 넣어 주세요."; return; }
      const g = JS.setGoal(state.level, Math.max(L().pass, v), $("#goal-date").value);
      msg.textContent = g ? `${g.level} 목표 ${g.score}점을 저장했어요. 모의고사 결과 화면과 학습 플랜에도 표시돼요.` : "이 브라우저에서는 저장할 수 없어요(사생활 보호 모드 등).";
      renderGoal(); renderOut(); return;
    }
    if (b.id === "goal-clear") { JS.clearGoal(); $("#goal-msg").textContent = "목표를 지웠어요."; renderGoal(); renderOut(); }
  });
  document.addEventListener("input", (ev) => {
    const t = ev.target;
    if (t.dataset && t.dataset.div) { if (t.value !== "") setVal(t.dataset.div, t.value, true); return; }
    if (t.id === "goal-score") renderGoal();
  });
  document.addEventListener("change", (ev) => {
    const t = ev.target;
    if (t.dataset && t.dataset.div) setVal(t.dataset.div, t.value === "" ? 0 : t.value);
  });
  renderAll();
})();
