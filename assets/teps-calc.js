/* 모의고사랩 TEPS 점수 계산기 (teps/score.html) — 점수 규칙은 teps-score.js(TepsScore)를 그대로 쓴다.
 *  입력값은 이 브라우저에만 저장("mocklab-teps-calc-v1"), 목표 점수는 TepsScore.setGoal. */
(function () {
  "use strict";
  const TS = window.TepsScore;
  const { ORDER, SEC } = TS;
  const CALC_KEY = "mocklab-teps-calc-v1";
  const HIST_KEY = "mocklab-teps-v1";
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const load = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const DEFAULT = { L: 28, V: 20, G: 20, R: 24 };
  const TESTS = { t1: "제1회", t2: "제2회", t3: "제3회", t4: "제4회", t5: "제5회" };
  const levelsCache = {};

  let state = Object.assign({ test: "" }, DEFAULT, load(CALC_KEY) || {});
  for (const s of ORDER) state[s] = clamp(s, state[s]);
  if (!TESTS[state.test]) state.test = "";

  function clamp(s, v) { v = Math.round(+v); return isFinite(v) ? Math.max(0, Math.min(SEC[s].n, v)) : 0; }
  const counts = () => Object.fromEntries(ORDER.map((s) => [s, state[s]]));

  /* ---------- 입력 ---------- */
  function inputsHTML() {
    return ORDER.map((s) => `<div class="ts-field" style="--c:var(--lab-sec-${s.toLowerCase()})">
      <label for="in-${s}"><b>${SEC[s].name}</b><span><i class="ts-en">${SEC[s].en} · </i>${SEC[s].n}문항</span></label>
      <div class="ts-step"><button type="button" class="ts-stb" data-step="${s}:-1" aria-label="${SEC[s].name} 1개 빼기">−</button>
        <input id="in-${s}" type="number" inputmode="numeric" min="0" max="${SEC[s].n}" step="1" value="${state[s]}" data-sec="${s}">
        <button type="button" class="ts-stb" data-step="${s}:1" aria-label="${SEC[s].name} 1개 더하기">+</button></div>
      <span class="ts-of">/ ${SEC[s].n}</span></div>`).join("");
  }

  /* ---------- 결과 ---------- */
  async function levelsOf(tid) {
    if (levelsCache[tid]) return levelsCache[tid];
    const T = await fetch(`data/${tid}.json`).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
    const out = {};
    for (const s of ORDER) {
      out[s] = [];
      for (const p of T.sections[SEC[s].key].parts) {
        for (const it of p.items || []) out[s].push(it.level);
        for (const st of p.sets || []) for (const it of st.items) out[s].push(it.level);
      }
    }
    return (levelsCache[tid] = out);
  }

  function renderOut() {
    const r = TS.fromCountsAll(counts());
    const b = r.band, nb = TS.nextBand(r.total);
    const cards = ORDER.map((s) => `<div class="tp-sec-card" style="--c:var(--lab-sec-${s.toLowerCase()})"><span class="name">${SEC[s].name}</span><b data-out="${s}">${r.secs[s].s}<small> / ${SEC[s].max}</small></b>
      <div class="tp-bar"><i style="width:${(r.secs[s].s / SEC[s].max) * 100}%;background:var(--c)"></i></div></div>`).join("");
    let next = "";
    if (nb) {
      const m = TS.moreToReach(counts(), nb[0]);
      const opts = ORDER.filter((s) => m[s] != null).map((s) => `${SEC[s].name} ${m[s]}문항`);
      next = `<p class="ts-next">다음 등급 <b>${nb[1]}</b>(${nb[0]}점)까지 <b>${nb[0] - r.total}</b>점${opts.length ? ` · 한 영역의 정답 수만 늘린다면 ${opts.join(", ")}` : ""}</p>`;
    }
    const g = TS.getGoal();
    let goal = "";
    if (g) {
      const gap = g.score - r.total, dd = TS.dday(g.date);
      const dt = g.date ? ` (${esc(TS.ddayText(dd))})` : "";
      goal = `<p class="ts-next">${gap > 0 ? `목표 <b>${g.score}</b>점${dt}까지 <b class="down">${gap}</b>점 남았어요`
        : gap === 0 ? `목표 <b>${g.score}</b>점을 달성했어요` : `목표 <b>${g.score}</b>점보다 <b class="up">${-gap}</b>점 높아요`}</p>`;
    }
    $("#ts-out").innerHTML = `<div class="ts-total"><span class="ts-eb">추정 총점 · 비공식</span>
        <div class="tp-score"><strong id="ts-total">${r.total}</strong><span class="of">/ 600</span><span class="tp-grade" id="ts-band">${b[1]}<small>${b[2]}</small></span></div></div>
      <p class="ts-band-txt">${esc(TS.BAND_TEXT[b[1]] || "")}</p>
      <div class="ts-cards">${cards}</div>${next}${goal}<p class="ts-range" id="ts-range"></p>`;
    renderRange();
  }
  async function renderRange() {
    const el = $("#ts-range");
    if (!el) return;
    if (!state.test) { el.textContent = "회차를 고르면 해당 회차의 문항 난이도를 반영한 점수 범위를 보여 드려요."; return; }
    const tid = state.test;
    let lv;
    try { lv = await levelsOf(tid); } catch (e) { el.textContent = "회차 데이터를 불러오지 못했어요."; return; }
    if (tid !== state.test) return;
    let lo = 0, hi = 0;
    for (const s of ORDER) { const x = TS.rangeFor(s, lv[s], state[s]); lo += x.min; hi += x.max; }
    el.innerHTML = `${TESTS[tid]} 실전 모드에서는 어려운 문항을 맞힐수록 점수가 조금 더 올라가요. 입력한 정답 수로는 <b id="ts-lo">${lo}</b>–<b id="ts-hi">${hi}</b>점 사이로 추정돼요.`;
  }

  /* ---------- 목표 ---------- */
  function goalFormValue() { return Math.round(+$("#goal-score").value || 0); }
  function renderGoal() {
    const g = TS.getGoal();
    const v = goalFormValue() || (g && g.score) || 387;
    const st = $("#goal-state");
    st.innerHTML = g ? `저장된 목표 <b>${g.score}</b>점${g.date ? ` · 시험일 ${esc(g.date)} <span class="tp-chip">${esc(TS.ddayText(TS.dday(g.date)))}</span>` : ""}` : "아직 목표를 저장하지 않았어요.";
    for (const b of document.querySelectorAll("[data-preset]")) b.setAttribute("aria-pressed", String(+b.dataset.preset === v));
    const cs = TS.combos(v);
    const head = `<thead><tr><th scope="col">조합</th>${ORDER.map((s) => `<th scope="col" style="--c:var(--lab-sec-${s.toLowerCase()})">${SEC[s].name}</th>`).join("")}<th scope="col">합계</th></tr></thead>`;
    const rows = cs.map((c) => `<tr data-combo="${c.id}"><th scope="row"><b>${c.label}</b><small>${c.desc}</small></th>${ORDER.map((s) =>
      `<td data-label="${SEC[s].name}"><b data-c="${s}">${c.cs[s]}</b><small>/${SEC[s].n}</small><small>${c.secs[s].s}점</small></td>`).join("")}<td data-label="합계"><b>${c.correct}</b><small>문항</small><small>${c.total}점</small></td></tr>`).join("");
    $("#goal-combos").innerHTML = v > 0 && cs.length
      ? `<p class="ts-gt">${v}점에 필요한 <b>최소</b> 정답 수</p><div class="tp-table-wrap"><table class="tp-table ts-ctable">${head}<tbody>${rows}</tbody></table></div>`
      : "";
  }

  /* ---------- 시작 ---------- */
  function boot() {
    $("#ts-inputs").innerHTML = inputsHTML();
    const sel = $("#ts-test");
    sel.value = state.test;
    const g = TS.getGoal();
    if (g) { $("#goal-score").value = g.score; $("#goal-date").value = g.date || ""; }
    const hist = (load(HIST_KEY) || {}).history || [];
    const last = hist.length ? hist[hist.length - 1] : null;
    if (last && last.secs && ORDER.every((s) => last.secs[s] && last.secs[s].n === SEC[s].n)) {
      const b = $("#ts-last");
      b.hidden = false;
      b.dataset.last = JSON.stringify(Object.assign({ test: TESTS[last.id] ? last.id : "" }, ...ORDER.map((s) => ({ [s]: last.secs[s].c }))));
      b.querySelector("span").textContent = `최근 실전 결과 넣기 (${TESTS[last.id] || ""} ${last.total}점)`.replace("( ", "(");
    }
    renderOut();
    renderGoal();
  }
  function setVal(s, v, fromInput) {
    state[s] = clamp(s, v);
    if (!fromInput) $(`#in-${s}`).value = state[s];
    store(CALC_KEY, state);
    renderOut();
  }

  document.addEventListener("click", (ev) => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.step) { const [s, d] = b.dataset.step.split(":"); setVal(s, state[s] + +d); return; }
    if (b.dataset.preset) { $("#goal-score").value = b.dataset.preset; renderGoal(); return; }
    if (b.id === "ts-last") {
      const v = JSON.parse(b.dataset.last);
      for (const s of ORDER) { state[s] = clamp(s, v[s]); $(`#in-${s}`).value = state[s]; }
      state.test = v.test; $("#ts-test").value = v.test;
      store(CALC_KEY, state); renderOut(); return;
    }
    if (b.id === "ts-reset") { for (const s of ORDER) { state[s] = 0; $(`#in-${s}`).value = 0; } store(CALC_KEY, state); renderOut(); return; }
    if (b.id === "goal-save") {
      const v = goalFormValue();
      const msg = $("#goal-msg");
      if (!(v >= 1 && v <= 600)) { msg.textContent = "목표 점수는 1–600 사이로 넣어 주세요."; return; }
      const g = TS.setGoal(v, $("#goal-date").value);
      msg.textContent = g ? "목표를 저장했어요. 실전 모의고사 결과 화면에도 표시돼요." : "이 브라우저에서는 저장할 수 없어요(사생활 보호 모드 등).";
      renderGoal(); renderOut(); return;
    }
    if (b.id === "goal-clear") { TS.clearGoal(); $("#goal-msg").textContent = "목표를 지웠어요."; renderGoal(); renderOut(); }
  });
  document.addEventListener("input", (ev) => {
    const t = ev.target;
    if (t.dataset && t.dataset.sec) { if (t.value !== "") setVal(t.dataset.sec, t.value, true); return; }
    if (t.id === "goal-score") renderGoal();
  });
  document.addEventListener("change", (ev) => {
    const t = ev.target;
    if (t.dataset && t.dataset.sec) { setVal(t.dataset.sec, t.value === "" ? 0 : t.value); return; }
    if (t.id === "ts-test") { state.test = TESTS[t.value] ? t.value : ""; store(CALC_KEY, state); renderRange(); }
  });
  boot();
})();
