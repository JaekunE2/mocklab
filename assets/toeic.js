/* 모의고사랩 TOEIC L&R 플러그인 — 범용 실행기(exam-core.js) + eju.js(듣기 연속 재생) 위에 얹는다.
   - 채점 규칙 toeic : 영역(LC·RC)별 맞힌 개수 → 5–495 추정 점수(비공식) → 합계 10–990, ± 오차 범위 표시
   - 환산 근거: ETS는 회차마다 난이도를 맞춰(equating) 환산하고 환산표를 공개하지 않는다. 아래 표는 널리 알려진 '대략의 곡선'을 따라 맞힌 개수 → 점수를 선형 보간한 값이라
     실제 점수와 ±30~60점 차이가 날 수 있다(결과 화면에 그대로 적는다).
   형식 설명: content/exams/ITEM_SCHEMA.md · 공식 형식 출처: content/toeic/SOURCES.md */
(function (root, factory) {
  const core = factory();
  if (typeof module === "object" && module.exports) module.exports = core;
  else root.ToeicScore = core;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  // [맞힌 개수, 추정 점수] 앵커 — 사이는 선형 보간, 점수는 5점 단위로 반올림
  const LC = [[0, 5], [5, 15], [10, 30], [20, 80], [30, 130], [40, 190], [50, 250], [60, 310], [70, 375], [80, 430], [90, 475], [95, 490], [100, 495]];
  const RC = [[0, 5], [5, 10], [10, 20], [20, 60], [30, 100], [40, 150], [50, 210], [60, 270], [70, 335], [80, 395], [90, 455], [95, 480], [100, 495]];
  const TABLE = { LC, RC };
  const BAND = 40;   // 영역별 ± (비공식 추정의 불확실성)
  function conv(sec, c, n) {
    const t = TABLE[sec] || LC;
    const x = n && n !== 100 ? (c / n) * 100 : c;   // 문항 수가 100이 아니면 비율로 환산
    for (let i = 1; i < t.length; i++) {
      if (x <= t[i][0]) {
        const [x0, y0] = t[i - 1], [x1, y1] = t[i];
        return Math.max(5, Math.min(495, Math.round((y0 + ((x - x0) * (y1 - y0)) / (x1 - x0)) / 5) * 5));
      }
    }
    return 495;
  }
  function estimate(raw) {   // raw {LC:{c,n}, RC:{c,n}}
    const out = { est: {}, lo: {}, hi: {} };
    let tot = 0, lo = 0, hi = 0;
    for (const k of ["LC", "RC"]) {
      const r = raw[k] || { c: 0, n: 100 };
      const v = conv(k, r.c, r.n);
      out.est[k] = v; out.lo[k] = Math.max(5, v - BAND); out.hi[k] = Math.min(495, v + BAND);
      tot += v; lo += out.lo[k]; hi += out.hi[k];
    }
    out.total = tot; out.totalLo = lo; out.totalHi = hi;
    return out;
  }
  // 목표 총점 → 필요한 영역별 정답 수(LC·RC 같은 비율로 맞춘 대략값)
  function needFor(sec, score) { for (let c = 0; c <= 100; c++) if (conv(sec, c, 100) >= score) return c; return null; }
  return { LC, RC, BAND, conv, estimate, needFor };
});

(function () {
  "use strict";
  if (typeof window === "undefined") return;
  const C = window.ExamCore;
  if (!C || C.__toeic) return;
  C.__toeic = 1;
  const esc = C.esc, TS = window.ToeicScore;

  C.defineScoring("toeic", (ctx, rule) => {
    const r = C.scoring["per-item"](ctx, rule);
    const raw = {};
    for (const s of ctx.sections) {
      const c = s.items.filter((it) => ctx.isCorrect(it, (ctx.ans[s.id] || {})[it.n])).length;
      raw[s.id] = { c, n: s.items.length };
    }
    const e = TS.estimate(raw);
    r.extra = { raw, est: e.est, lo: e.lo, hi: e.hi, estTotal: e.total, estLo: e.totalLo, estHi: e.totalHi };
    r.grade = { label: `추정 ${e.total}점`, sub: `${e.totalLo}–${e.totalHi} · 비공식 (10–990)` };
    r.pass = null;
    return r;
  });

  function resultPanel(res) {
    const ex = res && res.extra;
    if (!ex || !ex.est) return;
    const old = document.getElementById("to-est"); if (old) old.remove();
    const rows = [["LC", "Listening", "듣기"], ["RC", "Reading", "읽기"]].map(([k, en, ko]) => {
      const r = ex.raw[k] || { c: 0, n: 100 };
      return `<tr><th>${en}<small>${ko}</small></th><td>${r.c} / ${r.n}</td><td><b>${ex.est[k]}</b> <small>(${ex.lo[k]}–${ex.hi[k]})</small> / 495</td></tr>`;
    }).join("");
    const html = `<section class="to-est" id="to-est" aria-labelledby="to-est-h"><h3 id="to-est-h">TOEIC 추정 점수 <span class="to-unoff">비공식</span></h3>
      <p class="to-total"><b>${ex.estTotal}</b><span> / 990</span><small>추정 범위 ${ex.estLo}–${ex.estHi}</small></p>
      <div class="to-tw"><table><thead><tr><th>영역</th><th>맞힌 문항</th><th>추정 점수(범위)</th></tr></thead><tbody>${rows}</tbody></table></div>
      <p class="tp-note">실제 TOEIC 점수(10–990)는 맞힌 개수를 시험 회차마다 난이도에 맞춰 환산한 값이고, 환산표는 공개되지 않아요. 여기 점수는 맞힌 개수를 <b>대략의 환산 곡선</b>에 대 본 <b>비공식 추정</b>이라 실제와 수십 점 차이가 날 수 있어요. 추정 범위는 영역마다 ±${TS.BAND}점으로 잡았어요. 틀려도 감점이 없으니 모르는 문항도 답을 표시하는 게 유리해요.</p></section>`;
    const anchor = document.querySelector(".tp-result .tp-secs");
    if (anchor) anchor.insertAdjacentHTML("afterend", html);
  }

  window.addEventListener("mocklab:exam-render", (ev) => {
    const d = ev.detail || {};
    if (!d.X || d.X.exam !== "toeic") return;
    document.documentElement.classList.add("ex-toeic");
    if (d.view === "result") resultPanel(d.res);
  });
  C.toeic = { resultPanel };
})();
