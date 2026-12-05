/* 모의고사랩 학습 플랜 — TEPS(teps/plan.html) · [plan-cfg] JLPT N1·N2(jlpt/plan.html, <div id="pl-app" data-plan="jlpt">)
   시험별 값은 설정 객체로 분리: 계산부 TEPS_CFG·jlptCfg(level), 화면부 PLAN·TX·task/taskJlpt·autoDone/autoDoneJlpt
   JLPT 저장: mocklab-jlpt-plan-v1 (inputs에 level) · 목표는 mocklab-jlpt-goal-v1(점수 계산기)에서 읽기만
   (아래는 TEPS 기준 설명)
   1) 순수 계산부 MocklabPlanCore — 브라우저·node(점검) 공용. 날짜는 모두 "YYYY-MM-DD" 문자열(현지 날짜).
   2) 브라우저부: 입력 → 날짜별 체크리스트, localStorage 저장, 인쇄.
   기록(localStorage, 모든 접근 try/catch):
     mocklab-teps-plan-v1  {v:1, inputs:{date, target, minutes, weak:[]}, made, start, days:[{d, kind, k:[할 일 키]}], done:{키: 1|0}}
   읽기만: mocklab-lessons-v1(.done) · mocklab-voca-v1(.days[n].quizBest) · mocklab-teps-v1(.history) ·
           mocklab-exam-practice-v1(.history) · mocklab-teps-daily-v1(.days) · 목표 점수(아래 GOAL_KEYS, 다른 기능이 저장)
   할 일 키: lesson:<id> · voca:<n> · mock:<t1..t5> · mockrev:<t> · vrev:<날짜> · wrong:<날짜> · prac:<날짜>:<영역|W> · daily:<날짜> · final:<날짜> */
(function (root, factory) {
  const core = factory();
  if (typeof module === "object" && module.exports) module.exports = core;
  else root.MocklabPlanCore = core;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const MAX_DAYS = 120;          // 플랜은 시험 전 최대 120일(그보다 멀면 시험 120일 전부터 시작)
  const VOCA_MIN = 20;           // VOCA Day 하나(약 40단어) 분
  const MOCK_MIN = 105, MOCKREV_MIN = 30, DAILY_MIN = 8, REVIEW_VOCA_MIN = 15, REVIEW_WRONG_MIN = 20;
  // voca.json stages와 같아야 한다(tmp/plan_check가 비교)
  const STAGES = [{ name: "핵심", from: 1, to: 30 }, { name: "심화", from: 31, to: 60 }, { name: "실전", from: 61, to: 80 }];
  const TESTS = ["t1", "t2", "t3", "t4", "t5"];
  const SECS = ["L", "V", "G", "R"];

  /* ---------- 날짜 ---------- */
  const pad = (n) => String(n).padStart(2, "0");
  const fmt = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  const parse = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || "")); if (!m) return null; const d = new Date(+m[1], +m[2] - 1, +m[3], 12); return d.getMonth() === +m[2] - 1 ? d : null; };
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return fmt(d); };
  const diffDays = (a, b) => Math.round((parse(b) - parse(a)) / 86400000);   // b - a (일)

  /* ---------- 목표 점수 등급 ---------- */
  function tier(target) { target = +target || 327; return target >= 453 ? "high" : target >= 327 ? "mid" : "basic"; }

  /* ---------- 레슨 후보(우선순위 순) ----------
     단원 종류: start(시작) · 기본(청해①② 어휘 문법①② 독해①②) · wt(실전 풀이) · adv(심화)
     등급별: basic → 기본·실전 풀이, mid → + 약점 영역 심화, high → + 심화 전부 */
  function lessonCandidates(index, o) {
    const T = tier(o.target), weak = new Set(o.weak || []);
    const byId = {};
    for (const l of index.lessons) byId[l.id] = l;
    const units = index.units.map((u, i) => ({ u, i, kind: u.id === "start" ? "start" : /^wt-/.test(u.id) ? "wt" : /^adv-/.test(u.id) ? "adv" : "core" }));
    const secOf = (u) => (u.sec === "ALL" ? "ALL" : u.sec);
    const isWeak = (u, l) => weak.has(l.sec) || weak.has(secOf(u));
    const out = [];
    let ord = 0;
    for (const { u, i, kind } of units) for (const id of u.lessons) {
      const l = byId[id];
      if (!l) continue;
      const w = isWeak(u, l);
      if (kind === "adv" && !(T === "high" || (T === "mid" && w))) continue;
      if (kind === "adv" && id === "adv-550" && T !== "high") continue;
      const pri = kind === "start" ? 0 : kind === "core" ? (w ? 1 : 2) : kind === "wt" ? (w ? 3 : 4) : (w ? 5 : 6);
      out.push({ id, sec: l.sec, min: (+l.minutes || 8) + 4, pri, ord: ord++, title: l.title });
    }
    return out.sort((a, b) => a.pri - b.pri || a.ord - b.ord);
  }
  /* ---------- VOCA Day 후보(우선순위 순) — 일정에는 핵심 → 심화 → 실전 순서로 놓는다 ---------- */
  function vocaCandidates(o) {
    const T = tier(o.target), weakV = (o.weak || []).includes("V");
    const range = (s) => { const a = []; for (let d = s.from; d <= s.to; d++) a.push(d); return a; };
    const [core, adv, real] = STAGES.map(range);
    if (T === "high") return core.concat(adv, real);
    if (T === "mid") return core.concat(real, adv);
    return core.concat(real, weakV ? adv : []);
  }

  /* ---------- 플랜 만들기 ----------
     o: {today, date(시험일), target, minutes, weak:[L,V,G,R], done:{lesson:Set, voca:Set, mock:Set(푼 회차, 오래된 것부터 배열 tests 순)},
         takenOrder:[푼 회차 오래된 순]}
     index: lessons-index.json ({units, lessons})
     반환: {ok, error?, start, end, n, days:[{d, kind, k:[...], min}], dropped:{lessons, voca}, note} */
  function build(index, o, cfg) {
    cfg = cfg || TEPS_CFG;   // [plan-cfg] 시험별 설정(없으면 TEPS 그대로)
    const today = o.today, date = o.date;
    if (!parse(today)) return { ok: false, error: "today" };
    if (!parse(date)) return { ok: false, error: "date", msg: "시험일을 골라 주세요." };
    const left = diffDays(today, date);
    if (left < 0) return { ok: false, error: "past", msg: "시험일이 이미 지났어요. 다음 시험일을 넣어 주세요." };
    if (left === 0) return { ok: true, start: today, end: today, n: 0, days: [{ d: today, kind: "test", k: [], min: 0 }], dropped: { lessons: 0, voca: 0 }, note: "today" };
    const M = Math.max(20, Math.min(300, +o.minutes || 60));
    const N = Math.min(left, MAX_DAYS);
    const start = addDays(date, -N);            // N일: start … 시험 전날
    const done = o.done || {};
    const dn = (set, k) => !!(set && (set.has ? set.has(k) : set[k]));
    const days = [];
    for (let i = 0; i < N; i++) days.push({ d: addDays(start, i), kind: "study", k: [], min: 0 });
    const put = (i, key, min) => { days[i].k.push(key); days[i].min += min; };

    /* 1) 실전 모의고사: 남은 기간에 따라 0–5회. 첫 회는 진단(7일 이상이면 첫날), 마지막 회는 시험 이틀 전 */
    const k = cfg.mockCount(N);
    // 안 푼 회차를 순서대로, 모자라면 푼 회차를 오래된 것부터 다시(키 mock:t1:2 = 두 번째 풀이)
    const cnt = o.takenCount || {};
    const TS_ = cfg.tests;
    const order = TS_.filter((t) => !dn(done.mock, t)).map((t) => t)
      .concat((o.takenOrder || []).filter((t) => TS_.includes(t)).map((t) => t + ":" + ((+cnt[t] || 1) + 1)));
    for (const t of TS_) if (!order.some((x) => x.split(":")[0] === t)) order.push(t);
    // [plan-cfg] 회차가 모의고사 횟수보다 적으면(JLPT 레벨당 2회) 앞 회차부터 다시 풀기로 채운다
    for (let j = 0; order.length < k; j++) { const t = order[j].split(":")[0], c = order.filter((x) => x.split(":")[0] === t).length; order.push(t + ":" + ((+cnt[t] || 0) + c + 1)); }
    const last = N - 2;
    const mockAt = [];
    if (k === 1) mockAt.push(0);
    else for (let j = 0; j < k; j++) mockAt.push(Math.round((j * last) / (k - 1)));
    const mockDay = new Set();
    mockAt.forEach((i, j) => {
      if (mockDay.has(i)) return;
      mockDay.add(i);
      days[i].kind = "mock";
      put(i, "mock:" + order[j], cfg.mockMin);
    });
    /* 2) 마지막 날(시험 전날): 가볍게 */
    const finalI = N - 1;
    if (!mockDay.has(finalI)) {
      days[finalI].kind = "final";
      put(finalI, "final:" + days[finalI].d, 15);
      put(finalI, "vrev:" + days[finalI].d, REVIEW_VOCA_MIN);
    }
    /* 3) 복습의 날: 7일마다(10일 이상 남았을 때). 모의고사·마지막 날과 겹치면 하루 미룬다 */
    if (N >= 10) for (let i = 6; i < finalI; i += 7) {
      let j = i;
      while (j < finalI && days[j].kind !== "study") j++;
      if (j >= finalI) continue;
      days[j].kind = "review";
      put(j, "vrev:" + days[j].d, REVIEW_VOCA_MIN);
      put(j, "wrong:" + days[j].d, REVIEW_WRONG_MIN);
    }
    /* 4) 모의고사 다음 날: 오답 정리(그날이 시험 전날이면 VOCA 복습 대신) */
    mockAt.forEach((i, j) => {
      const n = i + 1;
      if (n < N && days[n].kind !== "mock" && !days[n].k.some((x) => x.startsWith("mockrev:"))) {
        // 시험 전날이면 VOCA 복습을, 복습의 날이면 '오답 다시 풀기'를 오답 정리로 바꾼다
        const drop = n === finalI ? ["vrev:", REVIEW_VOCA_MIN] : days[n].kind === "review" ? ["wrong:", REVIEW_WRONG_MIN] : null;
        if (drop) { const v = days[n].k.findIndex((x) => x.startsWith(drop[0])); if (v >= 0) { days[n].k.splice(v, 1); days[n].min -= drop[1]; } }
        put(n, "mockrev:" + order[j], cfg.mockrevMin);
      }
    });
    /* 5) 매일 TEPS: 모든 날 */
    for (let i = 0; i < N; i++) put(i, "daily:" + days[i].d, cfg.dailyMin);

    /* 6) 공부하는 날(study)에 레슨·VOCA·맞춤 연습. 남은 시간 = M - 이미 놓인 것 */
    // 이미 놓인 일(오답 정리 등)로 10분도 안 남는 날은 레슨·VOCA를 받지 않는다
    const SD = days.map((x, i) => i).filter((i) => days[i].kind === "study" && M - days[i].min >= 10);
    const avail = SD.map((i) => Math.max(0, M - days[i].min));
    const A = avail.reduce((a, b) => a + b, 0);
    const Lc = cfg.lessonCandidates(index, o).filter((l) => !dn(done.lesson, l.id));
    const Vc = cfg.vocaCandidates(o).filter((d) => !dn(done.voca, d));
    const VM = cfg.vocaMin;
    const needL = Lc.reduce((a, l) => a + l.min, 0), needV = Vc.length * VM;
    let budL, budV;
    if (needL + needV <= A * 0.85) { budL = needL; budV = needV; }
    else {
      budL = Math.min(needL, A * 0.42); budV = Math.min(needV, A * 0.43);
      // 한쪽이 남으면 다른 쪽으로
      const spare = A * 0.85 - budL - budV;
      if (spare > 0) { const addL = Math.min(spare, needL - budL); budL += addL; budV += Math.min(spare - addL, needV - budV); }
    }
    const pickL = [];
    let usedL = 0;
    // 우선순위 앞에서부터 예산까지(첫 레슨은 넘쳐도 하나는 넣는다). 공부하는 날이 없으면(시험이 코앞) 넣지 않는다
    if (SD.length) for (const l of Lc) { if (usedL + l.min > budL + 1e-9) { if (!pickL.length) { pickL.push(l); usedL += l.min; } break; } pickL.push(l); usedL += l.min; }
    const nV = SD.length ? Math.min(Vc.length, Math.floor(budV / VM + 1e-9)) : 0;
    const pickV = cfg.vocaSort ? Vc.slice(0, nV).sort(cfg.vocaSort) : Vc.slice(0, nV);
    pickL.sort((a, b) => a.ord - b.ord);
    // 레슨: 앞 80%(실전 감각을 위해 마지막 주는 비움, 공부하는 날이 5일 미만이면 전부) 날에 분량 비례로
    const wN = SD.length >= 5 ? Math.max(1, Math.ceil(SD.length * 0.8)) : SD.length;
    // 날마다 남은 시간에 비례해 나눈다: 항목의 누적 분량 위치(가운데)가 날짜의 누적 여유 시간 구간 중 어디에 드는지로
    const spread = (list, minOf, n, key) => {
      const cap = SD.slice(0, n).map((i, j) => Math.max(1, avail[j]));
      const capT = cap.reduce((x, y) => x + y, 0), tot = list.reduce((x, it) => x + minOf(it), 0) || 1;
      let cum = 0, j = 0, edge = cap[0];
      for (const it of list) {
        const mid = ((cum + minOf(it) / 2) / tot) * capT;
        while (j < n - 1 && mid > edge) { j++; edge += cap[j]; }
        put(SD[j], key(it), minOf(it)); cum += minOf(it);
      }
    };
    if (SD.length) {
      spread(pickL, (l) => l.min, wN, (l) => "lesson:" + l.id);
      // VOCA: 공부하는 날 전체에 고르게(하루 여러 Day도 가능)
      spread(pickV, () => VM, SD.length, (d) => "voca:" + d);
      // 맞춤 연습: 남는 시간이 10분 이상이면. 약점 영역을 돌아가며, 없으면 약점 집중
      const weak = (o.weak || []).filter((s) => cfg.secs.includes(s));
      let r = 0;
      SD.forEach((i) => {
        const free = M - days[i].min;
        if (free < 10) return;
        const s = weak.length ? weak[r++ % weak.length] : "W";
        put(i, "prac:" + days[i].d + ":" + s, Math.min(30, Math.floor(free / 5) * 5));
      });
    }
    days.push({ d: date, kind: "test", k: [], min: 0 });
    return {
      ok: true, start, end: date, n: N, days, M, tier: cfg.tier(o.target),
      dropped: { lessons: Lc.length - pickL.length, voca: Vc.length - pickV.length },
      mocks: mockAt.length, note: left > MAX_DAYS ? "far" : "",
    };
  }

  /* 밀린 일 다시 배치: 오늘 이전 날은 그대로 두고, 오늘부터는 끝낸 일을 빼고 새로 만든다 */
  function rebuild(index, o, oldDays, cfg) {
    const P = build(index, o, cfg);
    if (!P.ok || !oldDays) return P;
    const fut = P.days.filter((x) => x.d >= o.today);
    // 오늘부터 다시 놓인 일은 지난 날에서 뺀다(두 번 세지 않게)
    const moved = new Set(fut.flatMap((x) => x.k));
    const past = oldDays.filter((x) => x.d < o.today && x.kind !== "test").map((x) => Object.assign({}, x, { k: x.k.filter((k) => !moved.has(k)) }));
    P.days = past.concat(fut);
    return P;
  }

  /* 할 일 키 → 종류·날짜 */
  function parseKey(key) {
    const [t, a, b] = String(key).split(":");
    return { t, a, b };
  }

  /* ---------- [plan-cfg] 시험별 설정 ----------
     TEPS_CFG: 예전 값 그대로. jlptCfg(level): JLPT N1·N2 — 모의고사 r1·r2(모자라면 다시 풀기), 레벨별 레슨 거르기, 어휘 카드 덱(Day 30단어)·문형 덱 번갈아 */
  const TEPS_CFG = { id: "teps", tests: TESTS, secs: SECS, mockMin: MOCK_MIN, mockrevMin: MOCKREV_MIN, dailyMin: DAILY_MIN, vocaMin: VOCA_MIN,
    mockCount: (N) => (N >= 35 ? 5 : N >= 21 ? 4 : N >= 14 ? 3 : N >= 7 ? 2 : N >= 2 ? 1 : 0),
    tier, lessonCandidates, vocaCandidates, vocaSort: (a, b) => a - b };
  const JLPT_PASS = { N1: 100, N2: 90 };
  const JLPT_DECK = { N1: ["jlpt-n1", 21], N2: ["jlpt-n2", 20], G: ["jlpt-grammar", 10] };
  function jlptTier(level, target) { const p = JLPT_PASS[level] || 90; target = +target || p; return target >= p + 30 ? "high" : target >= p + 10 ? "mid" : "basic"; }
  // 레벨에 안 맞는 레슨은 빼고(N2: N1 전용 문형·長文, N1: N2 전용 大問 表記·語形成), N1의 N2 문형 레슨은 뒤로
  function jlptLessons(index, o, level) {
    const weak = new Set(o.weak || []), byId = {}, out = [];
    for (const l of index.lessons) byId[l.id] = l;
    const n1only = (id) => /-n1(-|$)/.test(id) || id === "jlpt-r-long";
    const n2only = (id) => id === "jlpt-hyoki" || id === "jlpt-gokeisei";
    let ord = 0;
    for (const u of index.units) for (const id of u.lessons) {
      const l = byId[id];
      if (!l) continue;
      if ((level === "N2" && n1only(id)) || (level === "N1" && n2only(id))) continue;
      const w = weak.has(l.sec) || weak.has(u.sec);
      const start = u.sec === "ALL" && /start/.test(u.id), wt = /-wt-/.test(id), n2g = level === "N1" && /-n2(-|$)/.test(id);
      const pri = start ? 0 : n2g ? 6 : wt ? (w ? 3 : 4) : w ? 1 : 2;
      out.push({ id, sec: l.sec, min: (+l.minutes || 8) + 4, pri, ord: ord++, title: l.title });
    }
    return out.sort((a, b) => a.pri - b.pri || a.ord - b.ord);
  }
  // 어휘 덱 Day와 문형 덱 Day를 번갈아(어휘 2 : 문형 1). 키 "<덱>/<Day>"
  function jlptVoca(o, level) {
    const [vd, vn] = JLPT_DECK[level] || JLPT_DECK.N2, [gd, gn] = JLPT_DECK.G;
    const nV = (o.vocaDays && +o.vocaDays[vd]) || vn, nG = (o.vocaDays && +o.vocaDays[gd]) || gn;
    const out = [];
    for (let i = 1, j = 1; i <= nV || j <= nG; i++) {
      if (i <= nV) out.push(vd + "/" + i);
      if (i % 2 === 0 && j <= nG) out.push(gd + "/" + j++);
      if (i > nV && j <= nG) out.push(gd + "/" + j++);
    }
    return out;
  }
  function jlptCfg(level) {
    level = level === "N1" ? "N1" : "N2";
    return { id: "jlpt", level, exam: level === "N1" ? "jlptn1" : "jlptn2", tests: ["r1", "r2"], secs: ["V", "R", "L"],
      mockMin: level === "N1" ? 165 : 155, mockrevMin: 40, dailyMin: 10, vocaMin: 20,
      mockCount: (N) => (N >= 45 ? 3 : N >= 14 ? 2 : N >= 3 ? 1 : 0),
      tier: (t) => jlptTier(level, t), lessonCandidates: (index, o) => jlptLessons(index, o, level), vocaCandidates: (o) => jlptVoca(o, level), vocaSort: null };
  }

  return { MAX_DAYS, VOCA_MIN, MOCK_MIN, STAGES, TESTS, SECS, fmt, parse, addDays, diffDays, tier, lessonCandidates, vocaCandidates, build, rebuild, parseKey,
    TEPS_CFG, jlptCfg, JLPT_PASS, JLPT_DECK, jlptLessons, jlptVoca };
});

/* ======================================================================
   브라우저부
   ====================================================================== */
(function () {
  "use strict";
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const PL = window.MocklabPlanCore;
  const SCRIPT = document.currentScript;
  const ROOT = SCRIPT && SCRIPT.src ? SCRIPT.src.replace(/assets\/plan\.js(\?.*)?$/, "") : new URL("/", location.href).href;
  // [plan-cfg] 어느 시험의 플랜인지: <div id="pl-app" data-plan="jlpt"> (없으면 TEPS)
  const PLAN = (document.getElementById("pl-app") || { dataset: {} }).dataset.plan === "jlpt" ? "jlpt" : "teps";
  const KEY = PLAN === "jlpt" ? "mocklab-jlpt-plan-v1" : "mocklab-teps-plan-v1";
  // 목표 점수: 점수 계산기·목표 점수(teps/score.html, teps-score.js)가 저장하는 {score, date, at}을 읽기만 한다. 없으면 이 화면의 입력
  // [plan-cfg] JLPT: jlpt/score.html(jlpt.js JlptScore)이 저장하는 {level, score, date, at}
  const GOAL_KEYS = PLAN === "jlpt" ? ["mocklab-jlpt-goal-v1"] : ["mocklab-teps-goal-v1"];
  const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k)) || null; } catch (e) { return null; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
  const SECN = PLAN === "jlpt" ? { V: "言語知識", R: "読解", L: "聴解", W: "약점 집중", ALL: "공통" } : { L: "청해", V: "어휘", G: "문법", R: "독해", W: "약점 집중", ALL: "공통" };
  const WD = ["일", "월", "화", "수", "목", "금", "토"];
  const today = () => PL.fmt(new Date());
  const href = (p) => ROOT + p;

  function readGoal() {
    for (const k of GOAL_KEYS) {
      const g = read(k);
      if (!g || typeof g !== "object") continue;
      const t = +(g.target != null ? g.target : g.score != null ? g.score : g.goal);
      if (PLAN === "jlpt") { if ((g.level === "N1" || g.level === "N2") && t > 0 && t <= 180) return { key: k, level: g.level, target: Math.round(t), date: /^\d{4}-\d{2}-\d{2}$/.test(g.date || "") ? g.date : "", at: +g.at || 0 }; continue; }   // [plan-cfg]
      if (t > 0 && t <= 600) return { key: k, target: Math.round(t), date: /^\d{4}-\d{2}-\d{2}$/.test(g.date || "") ? g.date : "", at: +g.at || 0 };
    }
    return null;
  }

  /* [plan-cfg] JLPT 자동 확인: 레슨(jlpt-*), 어휘·문형 카드 Day 퀴즈(decks[덱].days[n].quizBest), 모의고사(mocklab-exam-<레벨>-v1 실전 기록), 매일 JLPT */
  function autoDoneJlpt(level) {
    const ex = level === "N1" ? "jlptn1" : "jlptn2";
    const ls = read("mocklab-lessons-v1") || {}, vc = read("mocklab-voca-v1") || {}, tp = read(`mocklab-exam-${ex}-v1`) || {};
    const pr = read("mocklab-exam-practice-v1") || {}, dy = read(`mocklab-${ex}-daily-v1`) || {};
    const lesson = new Set(Object.keys(ls.done || {}));
    const voca = new Set();
    for (const dk in vc.decks || {}) { const D = vc.decks[dk]; for (const d in (D && D.days) || {}) { const r = D.days[d]; if (r && r.quizBest != null) voca.add(dk + "/" + d); } }
    const hist = Array.isArray(tp.history) ? tp.history : [];
    const takenAt = {}, takenCount = {};
    for (const h of hist) if (h && h.id && (h.mode == null || h.mode === "exam")) { takenAt[h.id] = Math.min(takenAt[h.id] || Infinity, +h.at || 0); takenCount[h.id] = (takenCount[h.id] || 0) + 1; }
    const mock = new Set(Object.keys(takenAt));
    const takenOrder = Object.keys(takenAt).sort((a, b) => takenAt[a] - takenAt[b]);
    const pracDays = new Set();
    for (const h of Array.isArray(pr.history) ? pr.history : []) if (h && h.at && !(h.practice && h.practice.mode === "daily")) pracDays.add(PL.fmt(new Date(h.at)));
    const daily = new Set(Object.keys(dy.days || {}).filter((k) => dy.days[k] && dy.days[k].done));
    return { lesson, voca, mock, takenOrder, takenCount, pracDays, daily };
  }
  /* 자동 확인: 다른 화면의 기록으로 끝낸 일 */
  function autoDone() {
    if (PLAN === "jlpt") return autoDoneJlpt((S && S.inputs && S.inputs.level) || "N2");   // [plan-cfg]
    const ls = read("mocklab-lessons-v1") || {}, vc = read("mocklab-voca-v1") || {}, tp = read("mocklab-teps-v1") || {};
    const pr = read("mocklab-exam-practice-v1") || {}, dy = read("mocklab-teps-daily-v1") || {};
    const lesson = new Set(Object.keys(ls.done || {}));
    const voca = new Set();
    for (const d in vc.days || {}) { const r = vc.days[d]; if (r && r.quizBest != null) voca.add(+d); }
    const hist = Array.isArray(tp.history) ? tp.history : [];
    const takenAt = {}, takenCount = {};
    for (const h of hist) if (h && h.id && h.ans && Object.values(h.ans).some((a) => a && Object.keys(a).length)) { takenAt[h.id] = Math.min(takenAt[h.id] || Infinity, +h.at || 0); takenCount[h.id] = (takenCount[h.id] || 0) + 1; }
    const mock = new Set(Object.keys(takenAt));
    const takenOrder = Object.keys(takenAt).sort((a, b) => takenAt[a] - takenAt[b]);
    const pracDays = new Set();
    for (const h of Array.isArray(pr.history) ? pr.history : []) if (h && h.at && !(h.practice && h.practice.mode === "daily")) pracDays.add(PL.fmt(new Date(h.at)));
    const daily = new Set(Object.keys(dy.days || {}).filter((k) => dy.days[k] && dy.days[k].done));
    return { lesson, voca, mock, takenOrder, takenCount, pracDays, daily };
  }
  function isAuto(key, A) {
    const { t, a, b } = PL.parseKey(key);
    if (t === "lesson") return A.lesson.has(a);
    if (t === "voca") return A.voca.has(PLAN === "jlpt" ? a : +a);   // [plan-cfg] JLPT 키는 "<덱>/<Day>"
    if (t === "mock") return (A.takenCount[a] || 0) >= (+b || 1);   // mock:t1:2 = 두 번째 풀이까지 했는지
    if (t === "daily") return A.daily.has(a);
    if (t === "prac") return A.pracDays.has(a);
    return false;
  }

  let INDEX = null, VDAYS = null;   // [plan-cfg] VDAYS: JLPT 카드 덱별 Day 수(teps/data/decks/index.json)
  const nextJDate = () => { const t = today(); const d = [["2026-07-05"], ["2026-12-06"]].find(([x]) => x >= t); return d ? d[0] : ""; };
  function loadIndex() {
    if (INDEX) return Promise.resolve(INDEX);
    if (PLAN === "jlpt" && !VDAYS) fetch(href("teps/data/decks/index.json"), { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).then((j) => { VDAYS = {}; for (const d of (j && j.decks) || (Array.isArray(j) ? j : [])) if (/^jlpt-/.test(d.id || "") && +d.days) VDAYS[d.id] = +d.days; }).catch(() => {});
    return fetch(href(PLAN === "jlpt" ? "jlpt/data/lessons-index.json" : "teps/data/lessons-index.json"), { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).then((j) => (INDEX = j));
  }
  const lessonById = () => { const m = {}; for (const l of INDEX.lessons) m[l.id] = l; return m; };
  const stageOf = (n) => PL.STAGES.find((s) => n >= s.from && n <= s.to) || PL.STAGES[0];

  /* [plan-cfg] JLPT 할 일 키 → 화면 */
  const JDECK = { "jlpt-n1": "N1 어휘", "jlpt-n2": "N2 어휘", "jlpt-grammar": "문형" };
  function taskJlpt(key, LB, M) {
    const { t, a, b } = PL.parseKey(key);
    const lv = (S && S.inputs && S.inputs.level) || "N2", ex = lv === "N1" ? "jlptn1" : "jlptn2", cfg = PL.jlptCfg(lv);
    if (t === "lesson") { const l = LB[a] || { title: a, sec: "ALL", minutes: 8 }; return { title: l.title, sub: `레슨 · ${SECN[l.sec] || ""}`, href: href(`jlpt/lessons.html#/l/${a}`), min: (+l.minutes || 8) + 4, sec: l.sec }; }
    if (t === "voca") { const [dk, d] = String(a).split("/"); return { title: `${JDECK[dk] || dk} Day ${d}`, sub: dk === "jlpt-grammar" ? "문형 카드 · 퀴즈까지" : "어휘 카드 · 퀴즈까지", href: href(`teps/voca.html#/k/${dk}/day/${d}`), min: cfg.vocaMin, sec: "V" }; }
    if (t === "mock") return { title: `${lv} 모의고사 제${a.slice(1)}회${b ? " 다시 풀기" : ""}`, sub: `${cfg.mockMin}분 · 言語知識・読解 ${lv === "N1" ? 110 : 105}분 + 聴解 ${lv === "N1" ? 55 : 50}분, 실전 모드로`, href: href(`exam/run.html?e=${ex}&t=${a}`), min: cfg.mockMin, sec: "ALL", big: true };
    if (t === "mockrev") return { title: `제${a.slice(1)}회 오답 정리`, sub: "채점 결과에서 틀린 이유 고르고 해설 읽기", href: href(`exam/run.html?e=${ex}&t=${a}`), min: cfg.mockrevMin, sec: "ALL" };
    if (t === "vrev") return { title: "카드 복습함", sub: "헷갈린 낱말·문형 다시 보기", href: href(`teps/voca.html#/k/jlpt-${lv.toLowerCase()}/review`), min: 15, sec: "V" };
    if (t === "wrong") return { title: "오답 다시 풀기", sub: "맞춤 모의고사 · 복습할 오답", href: href(`practice/?exam=${ex}`), min: 20, sec: "ALL" };
    if (t === "prac") return b === "W" ? { title: "맞춤 연습 · 약점 집중", sub: "약점 유형 위주 10문항", href: href(`practice/?exam=${ex}`), min: 0, sec: "ALL", flex: true }
      : { title: `맞춤 연습 · ${SECN[b]}`, sub: "약한 구분 미니 테스트", href: href(`practice/?exam=${ex}&sec=${b === "L" ? "L" : "A"}`), min: 0, sec: b, flex: true };
    if (t === "daily") return { title: "매일 JLPT 6문항", sub: "文字・語彙 1 · 文法 1 · ★ 1 · 読解 1 · 聴解 2", href: href(`jlpt/daily.html?level=${lv}`), min: cfg.dailyMin, sec: "ALL" };
    if (t === "final") return { title: "시험 전날 점검", sub: "1교시 시간 예산 레슨 다시 보기 · 수험표·신분증 확인", href: href("jlpt/lessons.html#/l/jlpt-plan-session1"), min: 15, sec: "ALL" };
    return { title: key, sub: "", href: "", min: 0, sec: "ALL" };
  }
  /* 할 일 키 → 화면 {title, sub, href, min, sec} */
  function task(key, LB, M) {
    if (PLAN === "jlpt") return taskJlpt(key, LB, M);   // [plan-cfg]
    const { t, a, b } = PL.parseKey(key);
    if (t === "lesson") { const l = LB[a] || { title: a, sec: "ALL", minutes: 8 }; return { title: l.title, sub: `레슨 · ${SECN[l.sec] || ""}`, href: href(`teps/lessons.html#/l/${a}`), min: (+l.minutes || 8) + 4, sec: l.sec }; }
    if (t === "voca") { const s = stageOf(+a); return { title: `VOCA Day ${a}`, sub: `단어 · ${s.name} 구간`, href: href(`teps/voca.html#/day/${a}`), min: PL.VOCA_MIN, sec: "V" }; }
    if (t === "mock") return { title: `실전 모의고사 제${a.slice(1)}회${b ? " 다시 풀기" : ""}`, sub: "105분 · 청해 40분 + 어휘·문법·독해 65분, 실전 모드로", href: href(`teps/test.html?t=${a}`), min: PL.MOCK_MIN, sec: "ALL", big: true };
    if (t === "mockrev") return { title: `제${a.slice(1)}회 오답 정리`, sub: "채점 결과에서 틀린 문항 해설 읽기", href: href(`teps/test.html?t=${a}`), min: 30, sec: "ALL" };
    if (t === "vrev") return { title: "VOCA 복습함", sub: "헷갈린 단어 다시 보기", href: href("teps/voca.html#/review"), min: 15, sec: "V" };
    if (t === "wrong") return { title: "오답 다시 풀기", sub: "맞춤 모의고사 · 복습할 오답", href: href("practice/?exam=teps"), min: 20, sec: "ALL" };
    if (t === "prac") return b === "W" ? { title: "맞춤 연습 · 약점 집중", sub: "약점 유형 위주 10문항", href: href("practice/?exam=teps"), min: 0, sec: "ALL", flex: true }
      : { title: `맞춤 연습 · ${SECN[b]} 파트별`, sub: "약한 영역 미니 테스트", href: href(`practice/?exam=teps&sec=${b}`), min: 0, sec: b, flex: true };
    if (t === "daily") return { title: "매일 TEPS 6문항", sub: "청해 2 · 어휘 1 · 문법 1 · 독해 2", href: href("teps/daily.html"), min: 8, sec: "ALL" };
    if (t === "final") return { title: "시험 전날 점검", sub: "65분 시간 배분 레슨 다시 보기 · 신분증·고사장 확인", href: href("teps/lessons.html#/l/time-65"), min: 15, sec: "ALL" };
    return { title: key, sub: "", href: "", min: 0, sec: "ALL" };
  }

  /* ---------- 저장 ---------- */
  function loadState() {
    const s = read(KEY);
    if (!s || s.v !== 1 || !Array.isArray(s.days)) return null;
    if (!s.done || typeof s.done !== "object") s.done = {};
    return s;
  }
  function saveState(s) { return write(KEY, s); }

  /* ---------- 화면 ---------- */
  const app = document.getElementById("pl-app");
  if (!app) return;
  let S = loadState();
  let flash = "";

  function inputsFromForm() {
    const f = app.querySelector("#pl-form");
    if (PLAN === "jlpt") {   // [plan-cfg]
      const lc = f.querySelector("[name=level]:checked"), level = lc ? lc.value : "N2", pass = PL.JLPT_PASS[level];
      const target = +f.querySelector("[name=target]").value;
      return { level, date: f.querySelector("[name=date]").value, target: target > 0 && target <= 180 ? Math.max(pass, Math.round(target)) : pass,
        minutes: +f.querySelector("[name=minutes]").value || 60, weak: [...f.querySelectorAll("[name=weak]:checked")].map((x) => x.value) };
    }
    const tsel = f.querySelector("[name=target]").value;
    const target = tsel === "custom" ? +f.querySelector("[name=target_custom]").value : +tsel;
    return {
      date: f.querySelector("[name=date]").value,
      target: target > 0 && target <= 600 ? Math.round(target) : 327,
      minutes: +f.querySelector("[name=minutes]").value || 60,
      weak: [...f.querySelectorAll("[name=weak]:checked")].map((x) => x.value),
    };
  }
  function generate(inputs, keepPast) {
    const A = PLAN === "jlpt" ? autoDoneJlpt(inputs.level) : autoDone();   // [plan-cfg] 바꾼 레벨 기준
    const done = { lesson: new Set(A.lesson), voca: new Set(A.voca), mock: new Set(A.mock) };
    // 직접 체크한 레슨·VOCA·모의고사도 끝낸 것으로
    if (S && keepPast) for (const k in S.done) if (S.done[k]) { const { t, a } = PL.parseKey(k); if (t === "lesson") done.lesson.add(a); if (t === "voca") done.voca.add(PLAN === "jlpt" ? a : +a); if (t === "mock" && !k.split(":")[2]) done.mock.add(a); }
    const o = Object.assign({ today: today(), done, takenOrder: A.takenOrder, takenCount: A.takenCount }, PLAN === "jlpt" ? { vocaDays: VDAYS } : {}, inputs);
    const cfg = PLAN === "jlpt" ? PL.jlptCfg(inputs.level) : undefined;   // [plan-cfg]
    const P = keepPast && S ? PL.rebuild(INDEX, o, S.days, cfg) : PL.build(INDEX, o, cfg);
    if (!P.ok) return P;
    S = { v: 1, inputs, made: Date.now(), start: P.days[0].d, days: P.days, done: (S && S.done) || {}, meta: { dropped: P.dropped, note: P.note, M: P.M, tier: P.tier, mocks: P.mocks, n: P.n } };
    saveState(S);
    return P;
  }

  /* [plan-cfg] JLPT 조건: 레벨 · 시험일(2026년 시험일 단추) · 목표 총점 · 하루 시간 · 약한 구분 */
  const JDATES = [["2026-07-05", "7월 5일(일)"], ["2026-12-06", "12월 6일(일)"]];
  function formJlpt(inp, goal) {
    const t = today(), lv = inp.level === "N1" ? "N1" : "N2", pass = PL.JLPT_PASS[lv];
    const mins = [[30, "30분"], [60, "1시간"], [90, "1시간 30분"], [120, "2시간"], [180, "3시간"]];
    const dates = JDATES.filter(([d]) => d >= t);
    return `<form id="pl-form" class="pl-form" novalidate>
      <fieldset class="pl-f pl-weak"><legend>레벨</legend>${["N1", "N2"].map((x) => `<label class="pl-chk"><input type="radio" name="level" value="${x}"${lv === x ? " checked" : ""}><span>${x}</span></label>`).join("")}</fieldset>
      <label class="pl-f"><span>시험일${dates.length ? ` <small>${dates.map(([d, l]) => `<button type="button" class="me-chip" data-jdate="${d}">${l}</button>`).join(" ")}</small>` : ""}</span><input type="date" name="date" value="${esc(inp.date || "")}" min="${t}" required></label>
      <label class="pl-f"><span>목표 총점 <small>${goal && goal.level === lv && goal.target === +inp.target ? "점수 계산기에서 가져옴" : `합격점 ${pass} · 최대 180`}</small></span>
        <input type="number" name="target" min="${pass}" max="180" step="1" inputmode="numeric" value="${esc(inp.target || pass)}" aria-label="목표 총점"></label>
      <label class="pl-f"><span>하루 공부 시간</span><select name="minutes">${mins.map(([v, l]) => `<option value="${v}"${+inp.minutes === v ? " selected" : ""}>${l}</option>`).join("")}</select></label>
      <fieldset class="pl-f pl-weak"><legend>약한 구분 <small>(고르지 않아도 돼요)</small></legend>
        ${["V", "R", "L"].map((s) => `<label class="pl-chk"><input type="checkbox" name="weak" value="${s}"${(inp.weak || []).includes(s) ? " checked" : ""}><span lang="ja">${SECN[s]}</span></label>`).join("")}</fieldset>
      <div class="pl-f pl-act"><button type="submit" class="pf-btn">${S ? "플랜 다시 만들기" : "플랜 만들기"}</button></div>
      <p class="pl-err" role="alert" id="pl-err" hidden></p>
    </form>`;
  }
  function formHTML(inp, goal) {
    if (PLAN === "jlpt") return formJlpt(inp, goal);   // [plan-cfg]
    const t = today();
    const targets = [[268, "268 · 3+급"], [327, "327 · 2급"], [387, "387 · 2+급"], [453, "453 · 1급"], [526, "526 · 1+급"]];
    const isStd = targets.some(([v]) => v === +inp.target);
    const mins = [[30, "30분"], [60, "1시간"], [90, "1시간 30분"], [120, "2시간"], [180, "3시간"]];
    return `<form id="pl-form" class="pl-form" novalidate>
      <label class="pl-f"><span>시험일</span><input type="date" name="date" value="${esc(inp.date || "")}" min="${t}" required></label>
      <label class="pl-f"><span>목표 점수${goal && goal.target === +inp.target ? ` <small>목표 점수 설정에서 가져옴</small>` : ""}</span>
        <select name="target">${targets.map(([v, l]) => `<option value="${v}"${+inp.target === v ? " selected" : ""}>${l}</option>`).join("")}<option value="custom"${isStd ? "" : " selected"}>직접 입력</option></select>
        <input type="number" name="target_custom" min="1" max="600" step="1" inputmode="numeric" placeholder="0–600" value="${isStd ? "" : esc(inp.target)}"${isStd ? " hidden" : ""} aria-label="목표 점수 직접 입력"></label>
      <label class="pl-f"><span>하루 공부 시간</span><select name="minutes">${mins.map(([v, l]) => `<option value="${v}"${+inp.minutes === v ? " selected" : ""}>${l}</option>`).join("")}</select></label>
      <fieldset class="pl-f pl-weak"><legend>약한 영역 <small>(고르지 않아도 돼요)</small></legend>
        ${["L", "V", "G", "R"].map((s) => `<label class="pl-chk"><input type="checkbox" name="weak" value="${s}"${(inp.weak || []).includes(s) ? " checked" : ""}><span>${SECN[s]}</span></label>`).join("")}</fieldset>
      <div class="pl-f pl-act"><button type="submit" class="pf-btn">${S ? "플랜 다시 만들기" : "플랜 만들기"}</button></div>
      <p class="pl-err" role="alert" id="pl-err" hidden></p>
    </form>`;
  }

  /* [plan-cfg] 화면 문구·주소: TEPS는 예전 그대로 */
  const TX = PLAN === "jlpt" ? {
    daily: () => `<a href="${esc(href(`jlpt/daily.html?level=${(S && S.inputs.level) || "N2"}`))}">매일 JLPT</a>`,
    voca: () => `<a href="${esc(href(`teps/voca.html#/k/jlpt-${((S && S.inputs.level) || "N2").toLowerCase()}`))}">어휘·문형 카드</a>`,
    vocaName: "카드 Day", weakName: "약한 구분", mocksMax: 3,
    testday: () => `오늘은 시험 당일이에요. 수험표와 신분증을 챙기고, 시작 전에 <a href="${esc(href("jlpt/lessons.html#/l/jlpt-plan-session1"))}">1교시 시간 예산</a>만 한 번 떠올려 보세요.`,
    target: () => `${esc(S.inputs.level || "")} ${esc(S.inputs.target)}`,
    tools: () => `체크 표시는 이 브라우저(localStorage)에만 저장돼요. 레슨, 어휘·문형 카드 Day(퀴즈까지), 모의고사(실전 모드), 매일 JLPT는 그 화면에서 끝내면 자동으로 체크되고, 맞춤 연습은 그날 맞춤 모의고사를 하나라도 풀면 체크돼요. 나머지는 직접 체크해 주세요. 시간 배분은 <a href="${esc(href("jlpt/lessons.html#/l/jlpt-plan-session1"))}">1교시 시간 예산</a> 레슨, 목표 점수는 <a href="${esc(href("jlpt/score.html"))}">점수 계산기</a>에서 정해요.`,
    intro: () => `시험일을 넣으면 시험 전날까지 날마다 할 일을 만들어요. JLPT 레슨(레벨에 맞는 것), 어휘 카드(N1 21일·N2 20일)와 문형 카드 10일, 레벨별 모의고사 2회(기간이 길면 다시 풀기까지) 가운데 기간과 목표 점수에 맞는 것을 골라, 매일 JLPT·복습의 날·맞춤 연습과 함께 하루 시간에 맞게 나눠요. 시험이 ${PL.MAX_DAYS}일 넘게 남았으면 시험 ${PL.MAX_DAYS}일 전부터 시작해요.`,
    goalChanged: (g) => g && (g.target !== +S.inputs.target || g.level !== S.inputs.level),
    goalText: (g) => `${g.level} ${g.target}`,
  } : {
    daily: () => `<a href="${esc(href("teps/daily.html"))}">매일 TEPS</a>`,
    voca: () => `<a href="${esc(href("teps/voca.html"))}">VOCA</a>`,
    vocaName: "VOCA Day", weakName: "약한 영역", mocksMax: 5,
    testday: () => `오늘은 시험 당일이에요. 신분증과 수험표를 챙기고, 시작 전에 <a href="${esc(href("teps/lessons.html#/l/time-65"))}">65분 시간 배분</a>만 한 번 떠올려 보세요.`,
    target: () => esc(S.inputs.target),
    tools: () => `체크 표시는 이 브라우저(localStorage)에만 저장돼요. 레슨, VOCA Day(퀴즈까지), 실전 모의고사, 매일 TEPS는 그 화면에서 끝내면 자동으로 체크되고, 맞춤 연습은 그날 맞춤 모의고사를 하나라도 풀면 체크돼요. 나머지는 직접 체크해 주세요. 일정 짜는 법은 <a href="${esc(href("teps/lessons.html#/l/plan"))}">점수대별 전략과 2주·4주 계획</a> 레슨에도 있어요.`,
    intro: () => `시험일을 넣으면 시험 전날까지 날마다 할 일을 만들어요. 레슨 54개, VOCA 80일(핵심 → 심화 → 실전), 실전 모의고사 5회 가운데 기간과 목표 점수에 맞는 것을 골라, 복습의 날·맞춤 연습과 함께 하루 시간에 맞게 나눠요. 시험이 ${PL.MAX_DAYS}일 넘게 남았으면 시험 ${PL.MAX_DAYS}일 전부터 시작해요.`,
    goalChanged: (g) => g && g.target !== +S.inputs.target,
    goalText: (g) => `${g.target}`,
  };
  function dayLabel(d) { const x = PL.parse(d); return `${x.getFullYear() !== new Date().getFullYear() ? x.getFullYear() + "년 " : ""}${x.getMonth() + 1}월 ${x.getDate()}일 (${WD[x.getDay()]})`; }
  const KIND = { mock: "실전", review: "복습의 날", final: "시험 전날", test: "시험 당일", study: "" };

  function planHTML() {
    const A = autoDone(), LB = lessonById(), t = today();
    const M = (S.meta && S.meta.M) || S.inputs.minutes;
    const isDone = (k) => (S.done[k] !== undefined ? !!S.done[k] : isAuto(k, A));
    const all = S.days.filter((x) => x.kind !== "test").flatMap((x) => x.k);
    const nDone = all.filter(isDone).length;
    const left = PL.diffDays(t, S.inputs.date);
    const overdue = S.days.filter((x) => x.d < t && x.kind !== "test").flatMap((x) => x.k).filter((k) => !isDone(k) && !/^(daily|prac|vrev|wrong|final):/.test(k));
    const m = S.meta || {};
    let h = "";
    // 요약
    h += `<section class="pl-sum" aria-label="요약">
      <div><span>시험까지</span><b>${left > 0 ? `D-${left}` : left === 0 ? "D-day" : "지남"}</b><em>${esc(dayLabel(S.inputs.date))}</em></div>
      <div><span>목표</span><b>${TX.target()}<small>점</small></b><em>하루 ${esc(M)}분${(S.inputs.weak || []).length ? ` · ${TX.weakName} ${S.inputs.weak.map((s) => SECN[s]).join("·")}` : ""}</em></div>
      <div><span>한 일</span><b data-sum-done>${nDone}<small>/${all.length}</small></b><em><span class="pl-bar"><i data-sum-bar style="width:${all.length ? Math.round((nDone / all.length) * 100) : 0}%"></i></span></em></div>
    </section>`;
    const notes = [];
    if (m.note === "far") notes.push(`시험이 ${PL.MAX_DAYS}일 넘게 남아서 플랜은 <b>${esc(dayLabel((S.days.find((x) => x.d >= t) || S.days[0]).d))}</b>부터 시작해요. 그 전에는 ${TX.daily()}와 ${TX.voca()}로 감을 유지해 보세요.`);
    if (m.n != null && m.n <= 2 && left > 0) notes.push("시험이 코앞이라 새 레슨·단어 대신 실전 감각과 복습 위주로 짰어요.");
    else if (m.dropped && (m.dropped.lessons || m.dropped.voca)) notes.push(`기간과 하루 시간에 맞추느라 ${[m.dropped.lessons ? `레슨 <b>${m.dropped.lessons}</b>개` : "", m.dropped.voca ? `${TX.vocaName} <b>${m.dropped.voca}</b>개` : ""].filter(Boolean).join("와 ")}는 넣지 못했어요. 하루 시간을 늘리면 더 들어가요.`);
    if (m.mocks < TX.mocksMax && left > 0) notes.push(m.mocks ? `남은 기간이 짧아 실전 모의고사는 ${m.mocks}회만 넣었어요.` : "남은 기간이 짧아 실전 모의고사는 넣지 않았어요.");
    const g = readGoal();
    if (TX.goalChanged(g)) notes.push(`목표 점수가 <b>${TX.goalText(g)}</b>점으로 바뀌었어요. <button type="button" class="me-chip" data-act="edit">조건 바꾸기</button>에서 플랜에 반영할 수 있어요.`);
    if (notes.length) h += `<ul class="pl-notes">${notes.map((x) => `<li>${x}</li>`).join("")}</ul>`;
    if (overdue.length) h += `<div class="pl-overdue"><p>지난 날짜에 못 한 일이 <b>${overdue.length}</b>개 있어요.</p><button type="button" class="me-chip" data-act="reflow">오늘부터 다시 배치</button></div>`;
    if (flash) { h += `<p class="pl-flash" role="status">${esc(flash)}</p>`; flash = ""; }
    // 오늘
    const td = S.days.find((x) => x.d === t);
    h += `<section class="pl-today" aria-labelledby="pl-today-h"><div class="pf-sec-h"><h2 id="pl-today-h">오늘 할 일</h2><span>${esc(dayLabel(t))}</span></div>`;
    const next = S.days.find((x) => x.d > t);
    if (!td) h += next ? `<p class="pf-hint">플랜은 ${esc(dayLabel(next.d))}에 ${S.days[0].d < t ? "이어져요" : "시작해요"}. 오늘은 ${TX.daily()} 한 세트를 풀어 보세요.</p>` : `<p class="pf-hint">시험일이 지났어요. 새 시험일로 플랜을 다시 만들어 주세요.</p>`;
    else if (td.kind === "test") h += `<p class="pl-testday">${TX.testday()}</p>`;
    else h += listHTML(td, LB, A, isDone, M, true);
    h += `</section>`;
    // 전체 일정(주 단위)
    h += `<section class="pf-sec pl-all"><div class="pf-sec-h"><h2>전체 일정</h2><span>${esc(dayLabel(S.days[0].d))} – ${esc(dayLabel(S.inputs.date))}</span></div>`;
    const weeks = [];
    S.days.forEach((x, i) => { const w = Math.floor(PL.diffDays(S.days[0].d, x.d) / 7); (weeks[w] = weeks[w] || []).push(x); });
    weeks.forEach((wk, w) => {
      if (!wk) return;
      const open = wk.some((x) => x.d >= t && PL.diffDays(t, x.d) < 14) || !wk.some((x) => x.d < t);
      const wkAll = wk.flatMap((x) => x.k), wkDone = wkAll.filter(isDone).length;
      h += `<details class="pl-week"${open ? " open" : ""}><summary><b>${w + 1}주차</b><span>${esc(dayLabel(wk[0].d))} – ${esc(dayLabel(wk[wk.length - 1].d))}</span><em>${wkDone}/${wkAll.length}</em></summary><ol class="pl-days">`;
      for (const x of wk) {
        h += `<li class="pl-day k-${x.kind}${x.d === t ? " is-today" : ""}${x.d < t ? " is-past" : ""}" data-day="${x.d}"><div class="pl-dh"><b>${esc(dayLabel(x.d))}</b>${KIND[x.kind] ? `<span class="pl-kind">${KIND[x.kind]}</span>` : ""}${x.d === t ? `<span class="pl-kind now">오늘</span>` : ""}</div>`;
        h += x.kind === "test" ? `<p class="pl-testday">시험 당일 · 신분증·수험표 챙기기</p>` : listHTML(x, LB, A, isDone, M, false);
        h += `</li>`;
      }
      h += `</ol></details>`;
    });
    h += `</section>`;
    h += `<section class="pf-sec pl-tools"><div class="pf-sec-h"><h2>플랜 관리</h2><span>이 브라우저에만 저장</span></div>
      <p class="pl-btns"><button type="button" class="pf-btn" data-act="print">인쇄하기</button><button type="button" class="me-chip" data-act="edit">조건 바꾸기</button><button type="button" class="me-chip" data-act="reset">플랜 지우기</button></p>
      <p class="pf-hint">${TX.tools()}</p></section>`;
    return h;
  }
  function listHTML(x, LB, A, isDone, M, big) {
    const tasks = x.k.map((k) => ({ k, T: task(k, LB, M) }));
    // 맞춤 연습(flex)은 남는 시간만큼
    const fixed = tasks.reduce((a, q) => a + (q.T.flex ? 0 : q.T.min), 0);
    for (const q of tasks) if (q.T.flex) q.T.min = Math.max(10, Math.min(30, Math.floor((M - fixed) / 5) * 5));
    const total = tasks.reduce((a, q) => a + q.T.min, 0);
    let h = `<ul class="pl-tasks${big ? " big" : ""}">`;
    for (const { k, T } of tasks) {
      const d = isDone(k), id = `c-${big ? "t" : "a"}-${k.replace(/[^a-z0-9]/gi, "-")}`;
      h += `<li class="pl-task${d ? " done" : ""}${T.big ? " mock" : ""}" data-sec="${esc(T.sec)}"><input type="checkbox" id="${id}" data-k="${esc(k)}"${d ? " checked" : ""}><label for="${id}" class="pl-box" aria-label="${esc(T.title)} 완료 표시"></label>
        <a class="pl-tt" href="${esc(T.href)}"><b>${esc(T.title)}</b><small>${esc(T.sub)}</small></a><span class="pl-min">${T.min}분</span></li>`;
    }
    h += `</ul>`;
    if (total > M * 1.25 && M) h += `<p class="pl-long">이날은 평소보다 길어요(약 ${total}분).</p>`;
    return h;
  }

  function render(showForm) {
    const goal = readGoal();
    const inp = Object.assign({}, (S && S.inputs) || (PLAN === "jlpt"   // [plan-cfg]
      ? { level: goal ? goal.level : "N2", date: (goal && goal.date) || nextJDate(), target: goal ? goal.target : PL.JLPT_PASS[goal ? goal.level : "N2"], minutes: 60, weak: [] }
      : { date: (goal && goal.date) || "", target: goal ? goal.target : 327, minutes: 60, weak: [] }));
    if (goal && S && goal.at > (S.made || 0)) { inp.target = goal.target; if (goal.date) inp.date = goal.date; if (goal.level) inp.level = goal.level; }   // 플랜 뒤에 목표를 새로 정했으면 그 값을 채워 둔다
    let h = "";
    if (!S || showForm) h += `<section class="pl-setup" aria-label="플랜 조건">${formHTML(inp, goal)}</section>`;
    if (S) h += `<div id="pl-plan">${planHTML()}</div>`;
    else h += `<p class="pf-hint">${TX.intro()}</p>`;
    app.innerHTML = h;
    const sel = app.querySelector("[name=target]");
    if (sel && sel.tagName === "SELECT") sel.addEventListener("change", () => { const c = app.querySelector("[name=target_custom]"); c.hidden = sel.value !== "custom"; if (!c.hidden) c.focus(); });
    const td = app.querySelector(".pl-day.is-today");
    return td;
  }

  app.addEventListener("submit", (ev) => {
    ev.preventDefault();
    const inp = inputsFromForm();
    const err = app.querySelector("#pl-err");
    const P = (() => { const t = today(); if (!PL.parse(inp.date)) return { ok: false, msg: "시험일을 골라 주세요." }; if (inp.date < t) return { ok: false, msg: "시험일이 이미 지났어요. 다음 시험일을 넣어 주세요." }; return generate(inp, !!S); })();
    if (!P.ok) { err.textContent = P.msg || "플랜을 만들지 못했어요."; err.hidden = false; return; }
    flash = P.note === "today" ? "오늘이 시험일이에요. 할 일 대신 당일 안내만 보여 드려요." : "플랜을 만들었어요.";
    render(false);
    const el = app.querySelector("#pl-today-h"); if (el) el.scrollIntoView({ block: "start" });
  });
  app.addEventListener("change", (ev) => {
    if (PLAN === "jlpt" && ev.target.matches && ev.target.matches("#pl-form [name=level]")) {   // [plan-cfg] 레벨을 바꾸면 목표 최소값(합격점)도
      const t = app.querySelector("#pl-form [name=target]"), p = PL.JLPT_PASS[ev.target.value];
      if (t) { t.min = p; if (!(+t.value >= p) || +t.value === PL.JLPT_PASS[ev.target.value === "N1" ? "N2" : "N1"]) t.value = p; }
      return;
    }
    const cb = ev.target.closest("input[data-k]");
    if (!cb || !S) return;
    const k = cb.dataset.k, A = autoDone();
    // 자동 확인과 같아지면 직접 표시를 지워 다시 자동으로
    if (cb.checked === isAuto(k, A)) delete S.done[k]; else S.done[k] = cb.checked ? 1 : 0;
    saveState(S);
    app.querySelectorAll(`input[data-k="${CSS.escape(k)}"]`).forEach((x) => { x.checked = cb.checked; x.closest(".pl-task").classList.toggle("done", cb.checked); });
    // 요약 숫자
    const ks = S.days.filter((x) => x.kind !== "test").flatMap((x) => x.k);
    const n = ks.filter((q) => (S.done[q] !== undefined ? !!S.done[q] : isAuto(q, A))).length;
    const sd = app.querySelector("[data-sum-done]"), sb = app.querySelector("[data-sum-bar]");
    if (sd) sd.innerHTML = `${n}<small>/${ks.length}</small>`;
    if (sb) sb.style.width = (ks.length ? Math.round((n / ks.length) * 100) : 0) + "%";
  });
  app.addEventListener("click", (ev) => {
    const jd = ev.target.closest("button[data-jdate]");   // [plan-cfg] JLPT 시험일 단추
    if (jd) { const f = app.querySelector("#pl-form [name=date]"); if (f) f.value = jd.dataset.jdate; return; }
    const b = ev.target.closest("button[data-act]");
    if (!b) return;
    const act = b.dataset.act;
    if (act === "print") window.print();
    else if (act === "edit") { render(true); const f = app.querySelector("#pl-form"); if (f) f.scrollIntoView({ block: "start" }); }
    else if (act === "reset") {
      if (b.dataset.armed !== "1") { b.dataset.armed = "1"; b.textContent = "한 번 더 누르면 지워져요"; return; }
      try { localStorage.removeItem(KEY); } catch (e) {}
      S = null; render(true);
    } else if (act === "reflow") {
      const P = generate(S.inputs, true);
      flash = P.ok ? "못 한 일을 오늘부터 다시 나눴어요." : P.msg || "다시 배치하지 못했어요.";
      render(false);
    }
  });

  // 인쇄할 때는 접힌 주도 모두 펼친다
  let closed = [];
  window.addEventListener("beforeprint", () => { closed = [...app.querySelectorAll("details.pl-week:not([open])")]; closed.forEach((d) => (d.open = true)); });
  window.addEventListener("afterprint", () => { closed.forEach((d) => (d.open = false)); closed = []; });

  app.innerHTML = `<p class="pf-hint">레슨 목록을 불러오는 중…</p>`;
  loadIndex().then(() => {
    // 저장된 플랜이 있으면 오늘 이후 일정은 최신 기록(자동 확인)과 그대로 둔다 — 다시 배치는 사용자가 누를 때만
    const td = render(!S);
    if (td && S) td.scrollIntoView({ block: "center" });
  }).catch(() => { app.innerHTML = `<div class="me-empty"><p>레슨 목록을 불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.</p></div>`; });
})();
