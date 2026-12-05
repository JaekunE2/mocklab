/* 모의고사랩 맞춤 모의고사 (문항 은행 + 약점 집중 + 오답 다시 풀기 + 파트별 미니 테스트 + 10분 랜덤)
   1) 순수 계산부 MocklabPracticeCore — 브라우저·node(단위 테스트) 공용. 저장소는 read(key) 함수로만 읽는다.
   2) 브라우저부 window.MocklabPractice — 문항 은행(practice/data/itembank.json) 읽기, 시험 만들기(ITEM_SCHEMA 형식),
      범용 실행기(exam/run.html?e=practice&t=<id>) 연결, 맞춤 모의고사 화면(practice/), 내 학습 조각.
   기록(localStorage, 손님 우선 · 모두 JSON):
     mocklab-exam-practice-v1   범용 실행기가 쓰는 풀이 기록 {history:[{id, at, total, max, items:[{s,n,tag,ok,p,pts,src,tid}], practice:{v,mode,exam,focus}}]}
     mocklab-practice-tests-v1  만든 시험 본문 {v:1, tests:{<id>: {at, X}}} (최근 12개만)
   공식 기록(mocklab-teps-v1 · hy-grad-eng-mock-v1 · mocklab-exam-<시험>-v1)은 읽기만 한다. */
(function (root, factory) {
  const core = factory();
  if (typeof module === "object" && module.exports) module.exports = core;
  else root.MocklabPracticeCore = core;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const DAY = 86400000;
  const KEYS = { history: "mocklab-exam-practice-v1", tests: "mocklab-practice-tests-v1", teps: "mocklab-teps-v1", hanyang: "hy-grad-eng-mock-v1" };
  const DEF = { halfLifeDays: 30, priorK: 4, priorMean: 0.65, priorMeanK: 2, minN: 3, minPool: 3, weakTags: 3, weakShare: 0.7, listenPad: 12 };

  /* ---------- 문항 은행 색인 ---------- */
  function indexBank(bank) {
    const ix = {};
    bank.cols.forEach((c, i) => (ix[c] = i));
    const exams = {}, byId = {}, units = {}, tags = {}, hy = {};
    bank.exams.forEach((x, i) => { exams[x.id] = Object.assign({ order: i, secOrder: x.secs.map((s) => s.id) }, x); });
    bank.tags.forEach((t) => (tags[t.id] = t));
    const items = bank.items.map((r) => {
      const id = r[ix.id], p = id.split("/");
      const it = { id, ex: p[0], test: p[1], sec: p[2], n: +p[3], tag: r[ix.tag], part: r[ix.part], lv: r[ix.lv], a: r[ix.a], unit: r[ix.unit] || "", dur: +r[ix.dur] || 0, type: r[ix.type] || "" };
      byId[id] = it;
      const hk = `${it.ex}/${it.test}/${it.n}`;   // 회차 안 번호 → id (한양대처럼 번호가 회차 전체에서 겹치지 않는 시험용, 겹치면 앞의 것)
      if (!hy[hk]) hy[hk] = id;
      if (it.unit) (units[it.unit] = units[it.unit] || []).push(it);
      return it;
    });
    // 음성을 함께 쓰는 묶음(청해 Part V 등)은 쪼개지 않는다. 글 지문 묶음은 일부 문항만 골라도 된다.
    const atomic = {};
    for (const u in units) atomic[u] = units[u].some((it) => it.dur > 0);
    return { v: bank.v, exams, items, byId, units, atomic, tags, byKey: hy };
  }

  /* ---------- 기록 → 문항별 사건 {id, ok, at, via} ---------- */
  function collectEvents(B, read) {
    const ev = [];
    const push = (id, ok, at, via) => { if (id && B.byId[id]) ev.push({ id, ok: !!ok, at: +at || 0, via }); };
    const list = (k) => { const h = read(k); return h && Array.isArray(h.history) ? h.history : []; };
    // TEPS: 답만 저장 → 정답 위치로 다시 채점. 한 문항도 안 고른 영역은 응시하지 않은 것으로 본다.
    if (B.exams.teps) {
      const its = B.items.filter((it) => it.ex === "teps");
      for (const h of list(KEYS.teps)) {
        if (!h || !h.ans) continue;
        const done = new Set(Object.keys(h.ans).filter((s) => h.ans[s] && Object.keys(h.ans[s]).length));
        for (const it of its) if (it.test === h.id && done.has(it.sec)) push(it.id, h.ans[it.sec][it.n] === it.a, h.at, "official");
      }
    }
    // 한양대: 문항별 결과(items[{n, correct, picked}])
    if (B.exams.hanyang) {
      for (const h of list(KEYS.hanyang)) {
        if (!h || !Array.isArray(h.items) || !h.items.some((x) => x && x.picked != null)) continue;
        const at = h.attemptId || Date.parse(h.gradedAt) || 0;
        for (const x of h.items) push(B.byKey[`hanyang/s${h.set}/${x.n}`], x.correct, at, "official");
      }
    }
    // 범용 실행기 공식 시험(등록부 generic)
    for (const ex in B.exams) {
      if (B.exams[ex].fmt !== "generic") continue;
      for (const h of list(`mocklab-exam-${ex}-v1`)) for (const x of h.items || []) push(`${ex}/${h.id}/${x.s}/${x.n}`, x.ok, h.at, "official");
    }
    // 맞춤 모의고사
    for (const h of list(KEYS.history)) for (const x of h.items || []) push(x.src, x.ok, h.at, "practice");
    return ev.sort((a, b) => a.at - b.at);
  }

  /* ---------- 문항 상태: 틀리면 오답 대기열, 그 뒤 두 번 연속 맞히면 극복 ---------- */
  function itemStates(events) {
    const st = {};
    for (const e of events) {
      const s = st[e.id] || (st[e.id] = { seen: 0, wrong: 0, streak: 0, everWrong: false, lastAt: 0, lastOk: null });
      s.seen++; s.lastAt = e.at; s.lastOk = e.ok;
      if (!e.ok) { s.wrong++; s.everWrong = true; s.streak = 0; }
      else if (s.everWrong) s.streak++;
    }
    for (const id in st) {
      const s = st[id];
      s.status = !s.everWrong ? "ok" : s.streak >= 2 ? "overcome" : "queued";
      // 간격: 막 틀린 문항은 바로, 한 번 맞힌 문항은 하루 뒤에 다시
      s.due = s.status === "queued" ? (s.streak === 0 ? s.lastAt : s.lastAt + DAY) : null;
    }
    return st;
  }
  function queueSummary(B, states, now, ex) {
    const out = { due: 0, later: 0, overcome: 0, queued: 0 };
    for (const id in states) {
      if (ex && B.byId[id].ex !== ex) continue;
      const s = states[id];
      if (s.status === "overcome") out.overcome++;
      else if (s.status === "queued") { out.queued++; if (s.due <= now) out.due++; else out.later++; }
    }
    return out;
  }

  /* ---------- 유형별 실력: 최근 기록에 무게를 둔 베이즈 추정 ----------
     w = 0.5^(경과일/반감기). 시험 전체 정답률 m(사전 평균 0.65로 당김)을 사전값으로, 강도 k만큼 섞는다.
     est = (Σw·정답 + k·m) / (Σw + k)  → 기록이 적은 유형은 평균 쪽으로, 많을수록 실제 정답률로 */
  function tagStats(B, events, now, o) {
    o = Object.assign({}, DEF, o);
    const w = (at) => Math.pow(0.5, Math.max(0, now - at) / (o.halfLifeDays * DAY));
    const ex = {}, tg = {};
    for (const e of events) {
      const it = B.byId[e.id], ww = w(e.at);
      const X = ex[it.ex] || (ex[it.ex] = { wn: 0, wc: 0, n: 0 });
      X.wn += ww; X.n++; if (e.ok) X.wc += ww;
      const T = tg[it.tag] || (tg[it.tag] = { n: 0, c: 0, wn: 0, wc: 0, ev: [], seen: new Set() });
      T.n++; T.wn += ww; T.ev.push(e); T.seen.add(e.id);
      if (e.ok) { T.c++; T.wc += ww; }
    }
    const mean = {};
    for (const k in B.exams) { const X = ex[k] || { wn: 0, wc: 0 }; mean[k] = (X.wc + o.priorMean * o.priorMeanK) / (X.wn + o.priorMeanK); }
    const pool = {};
    for (const it of B.items) pool[it.tag] = (pool[it.tag] || 0) + 1;
    const acc = (l) => l.filter((e) => e.ok).length / l.length;
    const out = [];
    for (const id in B.tags) {
      const t = B.tags[id], T = tg[id] || { n: 0, c: 0, wn: 0, wc: 0, ev: [], seen: new Set() };
      const m = mean[t.ex] == null ? o.priorMean : mean[t.ex];
      const est = (T.wc + o.priorK * m) / (T.wn + o.priorK);
      // 추세: 최근 k문항 vs 그 앞 k문항 (k = 8, 기록이 적으면 절반씩)
      const k = Math.min(8, Math.floor(T.ev.length / 2));
      const recent = T.ev.slice(T.ev.length - k), prev = T.ev.slice(T.ev.length - 2 * k, T.ev.length - k);
      let trend = 0, delta = null;
      if (k >= 3) { delta = acc(recent) - acc(prev); trend = delta >= 0.1 ? 1 : delta <= -0.1 ? -1 : 0; }
      // 풀이(같은 시각)마다 정답률 → 작은 추이 선
      const byAt = {};
      for (const e of T.ev) { const b = byAt[e.at] || (byAt[e.at] = [0, 0]); b[1]++; if (e.ok) b[0]++; }
      const series = Object.keys(byAt).sort((a, b) => a - b).slice(-8).map((k) => Math.round((byAt[k][0] / byAt[k][1]) * 100));
      out.push({ id, ex: t.ex, sec: t.sec, name: t.name, n: T.n, c: T.c, raw: T.n ? T.c / T.n : null, est, prior: m, trend, delta, series,
        pool: pool[id] || 0, seen: T.seen.size, unseen: Math.max(0, (pool[id] || 0) - T.seen.size), lastAt: T.ev.length ? T.ev[T.ev.length - 1].at : 0 });
    }
    return out;
  }
  function weakTags(stats, ex, o) {
    o = Object.assign({}, DEF, o);
    return stats.filter((t) => (!ex || t.ex === ex) && t.n >= o.minN && t.pool >= o.minPool)
      .sort((a, b) => a.est - b.est || b.n - a.n).slice(0, o.weakTags);
  }
  // 약점 집중의 대상: 추정 75% 미만인 유형이 있으면 그것만, 없으면(모두 잘함) 상대적으로 가장 낮은 유형들
  function focusTags(stats, ex, o) {
    const w = weakTags(stats, ex, o), real = w.filter((t) => t.est < 0.75);
    return real.length ? real : w;
  }
  function level(t) {
    if (!t || t.n < DEF.minN) return { k: "none", label: "기록 부족" };
    if (t.est >= 0.85) return { k: "strong", label: "탄탄" };
    if (t.est >= 0.7) return { k: "fair", label: "보통" };
    if (t.est >= 0.5) return { k: "weak", label: "약점" };
    return { k: "focus", label: "집중 필요" };
  }

  /* ---------- 연속 연습일 ---------- */
  const ymd = (t) => { const d = new Date(t); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  function streak(times, now) {
    const days = new Set(times.map(ymd));
    const today = days.has(ymd(now));
    let n = 0, d = new Date(now);
    if (!today) d.setDate(d.getDate() - 1);
    while (days.has(ymd(d.getTime()))) { n++; d.setDate(d.getDate() - 1); }
    return { count: n, today };
  }

  /* ---------- 고르기 ---------- */
  function rngOf(seed) { // mulberry32
    let a = (seed >>> 0) || 1;
    return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function shuffle(list, rng) { const a = list.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  // 우선순위: 안 푼 문항 → 복습할 오답 → 맞혔던 문항(오래된 것부터)
  function byPriority(list, states, now, rng) {
    const rank = (it) => { const s = states[it.id]; if (!s) return 0; if (s.status === "queued") return s.due <= now ? 1 : 2; return 3; };
    return shuffle(list, rng).map((it, i) => ({ it, r: rank(it), t: (states[it.id] || {}).lastAt || 0, i }))
      .sort((a, b) => a.r - b.r || (a.r === 3 ? a.t - b.t : 0) || a.i - b.i).map((x) => x.it);
  }
  function secondsOf(B, its) {
    let s = 0;
    const seenUnit = new Set();
    for (const it of its) {
      const x = B.exams[it.ex], sec = x.secs.find((q) => q.id === it.sec) || {};
      if (it.dur > 0) {
        if (it.unit && B.atomic[it.unit]) { if (!seenUnit.has(it.unit)) { seenUnit.add(it.unit); s += it.dur; } s += DEF.listenPad; }
        else s += it.dur + DEF.listenPad;
      } else s += sec.pace || 60;
    }
    return s;
  }
  function Picker(B, need) {
    const chosen = [], has = new Set();
    return {
      chosen, has,
      left() { return need - chosen.length; },
      // 묶음(음성 공유)은 통째로. 넘치면(목표+1 초과) 건너뛴다. 하나도 없을 때는 넘쳐도 넣는다.
      add(it, slack = 1) {
        if (has.has(it.id)) return false;
        const grp = it.unit && B.atomic[it.unit] ? B.units[it.unit] : [it];
        if (grp.some((g) => has.has(g.id))) return false;
        if (chosen.length && chosen.length + grp.length > need + slack) return false;
        for (const g of grp) { chosen.push(g); has.add(g.id); }
        return true;
      },
      fill(list, count, slack) { const goal = chosen.length + count; for (const it of list) { if (chosen.length >= Math.min(goal, need)) break; this.add(it, slack); } },
    };
  }
  function sortOut(B, its) {
    return its.slice().sort((a, b) => {
      const xa = B.exams[a.ex], xb = B.exams[b.ex];
      return xa.order - xb.order || xa.secOrder.indexOf(a.sec) - xb.secOrder.indexOf(b.sec) || a.part - b.part ||
        (a.test < b.test ? -1 : a.test > b.test ? 1 : 0) || a.n - b.n;
    });
  }
  /* plan(mode, B, ctx, opts) → {ids, mode, exam, focus:[태그], title, why, seconds, minutes}
     ctx: {states, stats, now}  opts: {exam, n, sec, part, minutes, seed, scope:"exam"|"all"} */
  function plan(mode, B, ctx, opts) {
    opts = opts || {};
    const now = ctx.now || Date.now(), states = ctx.states || {}, stats = ctx.stats || [];
    const rng = rngOf(opts.seed == null ? now : opts.seed);
    const ex = opts.exam && B.exams[opts.exam] ? opts.exam : Object.keys(B.exams)[0];
    const X = B.exams[ex];
    // [daily-plan] 난이도 필터(opts.lv = 1·2·3, 0/없음 = 전체): 오답 다시 풀기에는 쓰지 않는다
    const lvOk = (it) => !+opts.lv || mode === "wrong" || it.lv === +opts.lv;
    const inEx = B.items.filter((it) => it.ex === ex && lvOk(it));
    const tagName = (id) => (B.tags[id] || {}).name || id;
    let n = Math.max(1, Math.min(60, +opts.n || 10)), focus = [], title = "", why = "";
    const P = Picker(B, n);
    if (mode === "weak") {
      const weak = focusTags(stats, ex);
      if (!weak.length) {
        // 기록이 없거나 적으면: 유형마다 고르게 한 문항씩(진단)
        const tagsOf = Object.values(B.tags).filter((t) => t.ex === ex).map((t) => t.id);
        const lists = shuffle(tagsOf, rng).map((t) => byPriority(inEx.filter((it) => it.tag === t), states, now, rng));
        for (let round = 0; P.left() > 0 && round < 50; round++) {
          let any = false;
          for (const l of lists) { if (P.left() <= 0) break; while (l.length) { const it = l.shift(); if (P.add(it, 0)) { any = true; break; } } }
          if (!any) break;
        }
        title = `진단 테스트 · ${X.name}`;
        why = "아직 유형별 기록이 적어서 모든 유형에서 고르게 뽑았어요. 풀고 나면 약점이 보여요.";
        mode = "diagnostic";
      } else {
        focus = weak.map((t) => t.id);
        const nWeak = Math.round(n * DEF.weakShare);
        const wsum = weak.reduce((a, t) => a + (1 - t.est), 0) || 1;
        let given = 0;
        weak.forEach((t, i) => {
          const share = i === weak.length - 1 ? nWeak - given : Math.max(1, Math.round((nWeak * (1 - t.est)) / wsum));
          given += share;
          P.fill(byPriority(inEx.filter((it) => it.tag === t.id), states, now, rng), Math.max(0, Math.min(share, nWeak - (P.chosen.length))));
        });
        if (P.chosen.length < nWeak) P.fill(byPriority(inEx.filter((it) => focus.includes(it.tag)), states, now, rng), nWeak - P.chosen.length);
        // 나머지(약 30%): 다른 유형의 복습할 오답 → 안 푼 문항
        const queued = inEx.filter((it) => (states[it.id] || {}).status === "queued").sort((a, b) => states[a.id].due - states[b.id].due || states[b.id].wrong - states[a.id].wrong);
        P.fill(queued, P.left());
        P.fill(shuffle(inEx.filter((it) => !states[it.id]), rng), P.left());
        P.fill(byPriority(inEx, states, now, rng), P.left());
        title = `약점 집중 · ${tagName(focus[0])}${focus.length > 1 ? ` 외 ${focus.length - 1}개 유형` : ""}`;
        why = `추정 정답률이 낮은 ${focus.map(tagName).join(" · ")} 위주로 ${Math.round(DEF.weakShare * 100)}%, 나머지는 복습할 오답과 안 푼 문항이에요.`;
      }
    } else if (mode === "wrong") {
      const pool = (opts.scope === "all" ? B.items : inEx).filter((it) => (states[it.id] || {}).status === "queued");
      const due = pool.filter((it) => states[it.id].due <= now).sort((a, b) => states[a.id].due - states[b.id].due || states[b.id].wrong - states[a.id].wrong);
      const later = pool.filter((it) => states[it.id].due > now).sort((a, b) => states[a.id].due - states[b.id].due);
      const all = opts.n === "all" || +opts.n === 0;
      if (all) n = pool.length;
      const Q = Picker(B, all ? 9999 : Math.max(1, n));   // 전부: 듣기 묶음의 짝 문항이 끼어도 대기열 문항은 모두
      const want = all ? 9999 : n;
      Q.fill(due, want, 2); Q.fill(later, want - Q.chosen.length, 2);
      P.chosen.push(...Q.chosen);
      title = `오답 다시 풀기 · ${P.chosen.length}문항`;
      why = "틀린 문항은 다시 맞힐 때까지 돌아와요. 이어서 두 번 맞히면 '극복'으로 넘어가요.";
    } else if (mode === "part") {
      const sec = opts.sec && X.secOrder.includes(opts.sec) ? opts.sec : X.secOrder[0];
      const part = +opts.part || 0;
      const pool = inEx.filter((it) => it.sec === sec && (!part || it.part === part));
      P.fill(byPriority(pool, states, now, rng), n);
      const sname = (X.secs.find((s) => s.id === sec) || {}).name || sec;
      title = `${X.name} ${sname}${part ? ` Part ${["", "I", "II", "III", "IV", "V"][part] || part}` : ""} 미니 테스트`;
      why = "실제 시험의 문항당 시간에 맞춰 제한 시간을 정했어요.";
      opts = Object.assign({}, opts, { sec, part });
    } else if (mode === "random") {
      const budget = (+opts.minutes || 10) * 60;
      const cands = shuffle(inEx, rng).map((it) => ({ it, k: (states[it.id] ? 1 : 0) + rng() * 0.8 })).sort((a, b) => a.k - b.k).map((x) => x.it);
      const R = Picker(B, 999);
      let used = 0;
      for (const it of cands) {
        const grp = it.unit && B.atomic[it.unit] ? B.units[it.unit] : [it];
        const t = secondsOf(B, grp);
        if (used + t > budget) continue;
        if (R.add(it, 999)) used += t;
        if (used >= budget - 15) break;
      }
      P.chosen.push(...R.chosen);
      n = P.chosen.length;
      title = `${opts.minutes || 10}분 랜덤 테스트 · ${X.name}`;
      why = "모든 영역에서 섞어 뽑았어요. 안 푼 문항이 먼저 나와요.";
    }
    const its = sortOut(B, P.chosen);
    const seconds = secondsOf(B, its);
    const minutes = mode === "wrong" ? 0 : mode === "random" ? (+opts.minutes || 10) : Math.max(1, Math.ceil(seconds / 60));
    const lvName = +opts.lv && mode !== "wrong" ? LV_NAME[+opts.lv] : "";
    if (lvName) { title += ` · ${lvName}`; why += ` 난이도 '${lvName}' 문항만 골랐어요.`; }
    return { ids: its.map((it) => it.id), mode, exam: mode === "wrong" && opts.scope === "all" ? "all" : ex, focus, title, why, seconds, minutes,
      sec: opts.sec || null, part: opts.part || null, lv: lvName ? +opts.lv : null };
  }
  const LV_NAME = ["", "기본", "중간", "고난도"];

  /* ---------- [daily-plan] 매일 TEPS: 날짜로 정해지는 짧은 세트 ----------
     공식 WEEKLY TEPS처럼 청해 2 · 어휘 1 · 문법 1 · 독해 2 = 6문항.
     스포일러 방지: 이미 푼 공식 회차의 영역(takenSections)에서 먼저 고르고, 모자란 영역만
     아직 안 푼 회차 가운데 순서가 가장 뒤인 회차에서 채운다(strict면 채우지 않고 비운다).
     같은 날짜·같은 기록이면 언제나 같은 세트(날짜 해시 시드). 최근 세트에 나온 문항(recent)은 되도록 뺀다. */
  const DAILY_MIX = [["L", 2], ["V", 1], ["G", 1], ["R", 2]];
  function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  // 공식 기록에서 한 문항이라도 답한 (회차/영역) → Set("t1/L")
  function takenSections(B, read, ex) {
    ex = ex || "teps";
    const out = new Set();
    const list = (k) => { const h = read(k); return h && Array.isArray(h.history) ? h.history : []; };
    if (ex === "teps") {
      for (const h of list(KEYS.teps)) if (h && h.ans) for (const s in h.ans) if (h.ans[s] && Object.keys(h.ans[s]).length) out.add(h.id + "/" + s);
    } else if (B.exams[ex] && B.exams[ex].fmt === "generic") {
      for (const h of list(`mocklab-exam-${ex}-v1`)) for (const x of h.items || []) if (x && x.p != null) out.add(h.id + "/" + x.s);
    }
    return out;
  }
  /* [daily-jlpt] 시험별 매일 세트 구성: 영역(sec) + 문항 유형(type, 문항 은행의 type 열) 칸. 여기 없는 시험(TEPS)은 아래 DAILY_MIX 규칙 그대로.
     JLPT 하루 6문항: 言語知識 3(文字・語彙 1 · 文法形式の判断 1 · ★ 1) · 読解 短文 1 · 聴解 即時応答 2.
     문항 풀이 작아(레벨당 모의고사 2회분) 금방 소진된다 → 새 문항(아직 매일 세트에 안 나온 것)을 먼저, 다 쓰면 가장 오래전에 낸 문항부터 다시(opts.used = {id: 마지막으로 낸 날}) */
  const JLPT_DAILY = [
    { k: "moji", sec: "A", n: 1, types: ["漢字読み", "表記", "語形成", "文脈規定", "言い換え類義", "用法"], name: "文字・語彙" },
    { k: "bunpo", sec: "A", n: 1, types: ["文法形式の判断"], name: "文法形式の判断" },
    { k: "star", sec: "A", n: 1, types: ["文の組み立て"], name: "★ 文の組み立て" },
    { k: "short", sec: "A", n: 1, types: ["内容理解（短文）"], name: "読解 短文" },
    { k: "resp", sec: "L", n: 2, types: ["即時応答"], name: "聴解 即時応答" },
  ];
  const DAILY_MIXES = { jlptn1: JLPT_DAILY, jlptn2: JLPT_DAILY };
  function dailyTyped(B, opts, mix) {
    const ex = opts.exam, day = String(opts.day || ""), X = B.exams[ex];
    const rng = rngOf(hashStr(ex + "|" + day));
    const taken = opts.taken || new Set(), used = opts.used || {};
    const order = X.tests.map((t) => t.id);
    const all = B.items.filter((it) => it.ex === ex);
    const chosen = [], missing = [], slots = [];
    let spoiler = 0;
    for (const sl of mix) {
      const secItems = all.filter((it) => it.sec === sl.sec && sl.types.includes(it.type));
      let pool = secItems.filter((it) => taken.has(it.test + "/" + sl.sec)), spoil = false;
      if (pool.length < sl.n && !opts.strict) {
        const untaken = order.filter((t) => !taken.has(t + "/" + sl.sec));
        const t = untaken[untaken.length - 1];
        if (t) { pool = pool.concat(secItems.filter((it) => it.test === t)); spoil = true; }
      }
      if (pool.length < sl.n) { missing.push(sl.k); continue; }
      const fresh = shuffle(pool.filter((it) => !used[it.id]), rng);
      const old = shuffle(pool.filter((it) => used[it.id]), rng).sort((a, b) => (used[a.id] < used[b.id] ? -1 : used[a.id] > used[b.id] ? 1 : 0));
      const got = fresh.concat(old).slice(0, sl.n);
      slots.push({ k: sl.k, name: sl.name, pool: pool.length, fresh: fresh.length, all: secItems.length, ids: got.map((it) => it.id) });
      if (spoil) spoiler += got.filter((it) => !taken.has(it.test + "/" + sl.sec)).length;
      chosen.push(...got);
    }
    const its = sortOut(B, chosen);
    return { ids: its.map((it) => it.id), day, spoiler, missing, from: [...new Set(its.map((it) => it.test))], slots };
  }
  function daily(B, opts) {
    opts = opts || {};
    const ex = opts.exam || "teps", day = String(opts.day || "");
    const X = B.exams[ex];
    if (X && (opts.mix || DAILY_MIXES[ex])) return dailyTyped(B, Object.assign({}, opts, { exam: ex, day }), opts.mix || DAILY_MIXES[ex]);   // [daily-jlpt]
    if (!X) return { ids: [], day, spoiler: 0, missing: DAILY_MIX.map((m) => m[0]), from: [] };
    const rng = rngOf(hashStr(ex + "|" + day));
    const taken = opts.taken || new Set(), recent = opts.recent || new Set();
    const order = X.tests.map((t) => t.id);
    const all = B.items.filter((it) => it.ex === ex);
    const chosen = [], missing = [];
    let spoiler = 0;
    for (const [sec, need] of DAILY_MIX) {
      const secItems = all.filter((it) => it.sec === sec);
      const tk = secItems.filter((it) => taken.has(it.test + "/" + sec));
      // 공식 회차에서 푼 영역이 있으면 그 안에서만. 없으면(strict 아님) 안 푼 회차 중 가장 뒤 회차 하나에서
      let pool = tk, spoil = false;
      if (pool.length < need && !opts.strict) {
        const untaken = order.filter((t) => !taken.has(t + "/" + sec));
        const t = untaken[untaken.length - 1];
        if (t) { pool = tk.concat(secItems.filter((it) => it.test === t)); spoil = true; }
      }
      if (pool.length < need) { missing.push(sec); continue; }
      // 최근 세트에 나온 문항은 뒤로(모자라면 다시 쓴다)
      const fresh = shuffle(pool.filter((it) => !recent.has(it.id)), rng), old = shuffle(pool.filter((it) => recent.has(it.id)), rng);
      const list = fresh.concat(old);
      const got = [];
      const take = (it) => { if (it && !got.includes(it) && got.length < need) got.push(it); };
      const unitOf = (it) => (it.unit ? pool.filter((x) => x.unit === it.unit).sort((a, b) => a.n - b.n) : [it]);
      if (sec === "L") {
        // 셋 중 하루는 Part V 담화 하나(2문항, 음성 공유), 나머지 날은 짧은 응답 1 + 긴 대화·담화 1
        const pair = rng() < 1 / 3 ? list.find((it) => it.unit && B.atomic[it.unit] && unitOf(it).length >= 2) : null;
        if (pair) unitOf(pair).slice(0, 2).forEach(take);
        else {
          const single = list.filter((it) => !(it.unit && B.atomic[it.unit]));
          take(single.find((it) => it.part <= 2));
          take(single.find((it) => it.part >= 3));
          single.forEach(take);
        }
      } else if (sec === "R") {
        // 이틀에 하루는 1지문 2문항(같은 지문), 나머지 날은 서로 다른 파트의 단독 문항 2개
        const pas = rng() < 0.5 ? list.find((it) => it.unit && !B.atomic[it.unit] && unitOf(it).length >= 2) : null;
        if (pas) unitOf(pas).slice(0, 2).forEach(take);
        else {
          const single = list.filter((it) => !it.unit);
          const a = single[0];
          take(a);
          take(single.find((it) => a && it.part !== a.part));
          single.forEach(take);
          list.forEach(take);
        }
      } else list.forEach(take);
      if (got.length < need) { missing.push(sec); continue; }
      if (spoil) spoiler += got.filter((it) => !taken.has(it.test + "/" + sec)).length;
      chosen.push(...got);
    }
    const its = sortOut(B, chosen);
    return { ids: its.map((it) => it.id), day, spoiler, missing, from: [...new Set(its.map((it) => it.test))] };
  }

  /* 추천: 기록 없음 → 진단, 바로 복습할 오답 5개 이상 → 오답, 그 밖 → 약점 집중 */
  function recommend(B, ctx, ex) {
    const now = ctx.now || Date.now();
    const q = queueSummary(B, ctx.states, now, ex);
    const weak = weakTags(ctx.stats, ex);
    if (q.due >= 5) return { mode: "wrong", label: "오답 다시 풀기", why: `지금 복습할 오답이 ${q.due}문항 있어요. 맞히면 대기열에서 빠져요.`, n: Math.min(20, q.due) };
    if (!weak.length) return { mode: "weak", label: "진단 테스트", why: "유형별 기록이 아직 적어요. 10문항으로 약점부터 찾아요.", n: 10 };
    const t = weak[0];
    return { mode: "weak", label: `약점 집중 · ${t.name}`, why: `${t.name}의 추정 정답률이 ${Math.round(t.est * 100)}%로 가장 낮아요.`, n: 10, tag: t.id };
  }

  return { DAY, KEYS, DEF, indexBank, collectEvents, itemStates, queueSummary, tagStats, weakTags, focusTags, level, streak, ymd, plan, recommend, secondsOf, rngOf,
    LV_NAME, DAILY_MIX, hashStr, takenSections, daily, DAILY_MIXES };   // [daily-plan] [daily-jlpt]
});

/* ======================================================================
   브라우저부: window.MocklabPractice
   ====================================================================== */
(function () {
  "use strict";
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const PC = window.MocklabPracticeCore;
  const SCRIPT = document.currentScript;
  const ROOT = SCRIPT && SCRIPT.src ? SCRIPT.src.replace(/assets\/practice\.js(\?.*)?$/, "") : new URL("/", location.href).href;
  const RECORDS_SCHEMA = "mocklab-practice-records/1";
  const KEEP_TESTS = 12;
  const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k)) || null; } catch (e) { return null; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
  const ROMAN = ["", "I", "II", "III", "IV", "V", "VI"];
  const SEC_NAME = { L: "청해", V: "어휘", G: "문법", R: "독해", GV: "문법·어휘", RD: "독해" };

  let bankP = null;
  function loadBank() {
    if (!bankP) bankP = fetch(ROOT + "practice/data/itembank.json", { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(PC.indexBank);
    return bankP;
  }
  const dataP = {};
  const getJSON = (path) => dataP[path] || (dataP[path] = fetch(ROOT + path, { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error(path + " " + r.status); return r.json(); }));

  /* ---------- 상태 계산(동기: 은행이 있으면) ---------- */
  function context(B, now) {
    now = now || Date.now();
    const events = PC.collectEvents(B, read);
    const states = PC.itemStates(events);
    const stats = PC.tagStats(B, events, now);
    return { now, events, states, stats };
  }
  function practiceHistory() { const h = read(PC.KEYS.history); return h && Array.isArray(h.history) ? h.history : []; }

  /* ---------- 문항 본문 → 범용 형식 ---------- */
  function tepsLookup(data) {
    const map = {};
    const keys = { L: "listening", V: "vocabulary", G: "grammar", R: "reading" };
    for (const s in keys) {
      const sec = data.sections[keys[s]];
      if (!sec) continue;
      for (const p of sec.parts) {
        for (const it of p.items || []) map[s + "/" + it.n] = { it, set: null };
        for (const st of p.sets || []) for (const it of st.items) map[s + "/" + it.n] = { it, set: st };
      }
    }
    return map;
  }
  const pick = (src, keys) => { const o = {}; for (const k of keys) if (src[k] !== undefined) o[k] = src[k]; return o; };
  function convertTeps(meta, raw) {
    const it = raw.it;
    const o = Object.assign({ a: it.a, e: it.e || "", level: it.level || undefined }, pick(it, ["options"]));
    if (meta.sec === "L") {
      Object.assign(o, { type: "audio-mcq" }, pick(it, ["context", "prompt", "talk", "question"]));
      if (it.audio) o.audio = "teps/data/" + it.audio;
    } else {
      Object.assign(o, pick(it, ["dialogue", "stem", "passage", "question", "kind", "segments", "lead", "sentences"]));
      o.type = it.segments || it.sentences ? "error-spot" : "mcq";
    }
    return o;
  }
  async function contentFor(B, ids) {
    const need = {};
    for (const id of ids) { const m = B.byId[id], t = B.exams[m.ex].tests.find((x) => x.id === m.test); (need[t.data] = need[t.data] || { t, ids: [] }).ids.push(id); }
    const out = {}, setsOf = {};
    await Promise.all(Object.values(need).map(async ({ t, ids: list }) => {
      const data = await getJSON(t.data);
      if (t.fmt === "teps") {
        const map = tepsLookup(data);
        for (const id of list) {
          const m = B.byId[id], raw = map[m.sec + "/" + m.n];
          if (!raw) continue;
          out[id] = convertTeps(m, raw);
          if (raw.set && m.sec === "L" && !out[id].audio) out[id].audio = "teps/data/" + raw.set.audio;   // 묶음 음성(실행기는 세트의 audio를 쓴다)
          if (raw.set && m.unit) setsOf[m.unit] = m.sec === "L" ? { audio: "teps/data/" + raw.set.audio, talk: raw.set.talk } : { title: raw.set.title || "", doc: raw.set.doc || "" };
        }
      } else if (t.fmt === "bank") {
        for (const id of list) {
          const m = B.byId[id], c = data.items[id];
          if (!c) continue;
          out[id] = Object.assign({ type: "mcq" }, c);
          if (m.unit && data.docs[m.unit]) setsOf[m.unit] = { doc: data.docs[m.unit] };
        }
      } else if (t.fmt === "generic") {
        for (const id of list) {
          const m = B.byId[id];
          for (const s of data.sections) if (s.id === m.sec) for (const p of s.parts) {
            for (const it of p.items || []) if (it.n === m.n) out[id] = Object.assign({}, it);
            for (const st of p.sets || []) for (const it of st.items) if (it.n === m.n) { out[id] = Object.assign({}, it); if (m.unit) setsOf[m.unit] = Object.assign({}, st, { items: undefined }); }
          }
          // [eju] 듣기 음성·그림 경로는 시험 데이터 폴더 기준 → 사이트 루트 기준으로 (맞춤 모의고사 실행기는 루트 기준)
          const o = out[id], dir = t.data.replace(/[^/]*$/, ""), rel = (u) => (u && !/^(https?:|\/)/.test(u) ? dir + u : u);
          if (o && o.audio) o.audio = rel(o.audio);
          if (m.unit && setsOf[m.unit] && setsOf[m.unit].audio && !setsOf[m.unit].__rel) { setsOf[m.unit].audio = rel(setsOf[m.unit].audio); setsOf[m.unit].__rel = 1; }   // [jlpt] 듣기 묶음(統合理解 질문1·2) 음성도 루트 기준
          if (o && o.source) o.source = (Array.isArray(o.source) ? o.source : [o.source]).map((x) => Object.assign({}, x, x.src ? { src: rel(x.src) } : {}));
        }
      }
    }));
    return { items: out, sets: setsOf };
  }

  /* ---------- 시험 만들기 (content/exams/ITEM_SCHEMA.md 형식) ---------- */
  function newId() { return "p-" + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36).padStart(2, "0"); }
  async function buildTest(B, P) {
    const C = await contentFor(B, P.ids);
    const ids = P.ids.filter((id) => C.items[id]);
    const multi = new Set(ids.map((id) => B.byId[id].ex)).size > 1;
    const sections = [], secIdx = {};
    let num = 0, audio = false;
    // 영역 → 파트 → (단독 문항, 묶음) 순서. 번호는 화면 순서대로 1부터.
    const groups = [];
    for (const id of ids) {
      const m = B.byId[id], X = B.exams[m.ex];
      const sid = multi ? `${m.ex}-${m.sec}` : m.sec;
      if (secIdx[sid] == null) {
        const sm = X.secs.find((s) => s.id === m.sec) || {};
        secIdx[sid] = sections.length;
        sections.push({ id: sid, name: (multi ? X.name + " " : "") + (sm.name || SEC_NAME[m.sec] || m.sec), color: sm.color || "g", parts: [], _p: {} });
      }
      const S = sections[secIdx[sid]];
      const pk = m.ex + "/" + m.part;
      let P2 = S._p[pk];
      if (!P2) {
        const dir = ((X.dirs || {})[m.sec] || {})[String(m.part)] || "";
        P2 = S._p[pk] = { label: X.fmt === "teps" ? `Part ${ROMAN[m.part] || m.part}` : (X.secs.find((s) => s.id === m.sec) || {}).name || m.sec, directions: dir, items: [], sets: [], _u: {} };
        S.parts.push(P2);
      }
      const it = Object.assign({}, C.items[id], { tag: (B.tags[m.tag] || {}).name || m.tag, src: id, tid: m.tag });
      if (it.type === "audio-mcq") audio = true;
      if (m.unit && C.sets[m.unit]) {
        let st = P2._u[m.unit];
        if (!st) { st = P2._u[m.unit] = Object.assign({}, C.sets[m.unit], { items: [] }); P2.sets.push(st); }
        st.items.push(it);
      } else P2.items.push(it);
      groups.push(it);
    }
    for (const S of sections) {
      for (const p of S.parts) { for (const it of p.items) it.n = ++num; for (const st of p.sets) for (const it of st.items) it.n = ++num; delete p._u; if (!p.sets.length) delete p.sets; }
      delete S._p;
    }
    const exams = [...new Set(ids.map((id) => B.byId[id].ex))];
    const notice = exams.map((e) => B.exams[e].notice).filter(Boolean);
    // [kh] 5지선다 시험(한국사 ①–⑤)이 섞이면 글자를 5개로, 모두 5지선다(한국어 시험)면 한국어 문제지
    //      한국사 기본(①–④)처럼 원 문자 글자를 쓰는 시험만이면 한국어 문제지·원 문자 4개
    const five = exams.filter((e) => (B.exams[e].letters || "abcd").length > 4);
    const ko = exams.filter((e) => /^①/.test(B.exams[e].letters || ""));
    const X = {
      schema: "mocklab-exam/1", id: newId(), exam: "practice", exam_name: "맞춤 모의고사", title: P.title,
      lang: ko.length && ko.length === exams.length ? "ko" : exams.every((e) => /^(eju|jlpt)/.test(e)) ? "ja" /* [eju] [jlpt] */ : "en",
      letters: five.length ? "①②③④⑤" : ko.length && ko.length === exams.length ? "①②③④" : exams.every((e) => (B.exams[e].letters || "") === "1234") ? "1234" /* [eju] */ : "abcd",   // [/kh]
      timing: P.minutes ? { mode: "total", minutes: P.minutes } : { mode: "none" },
      scoring: { type: "per-item" },
      notice: [P.why].concat(audio ? notice : []).filter(Boolean).join(" "),
      result_note: "결과는 맞춤 모의고사의 유형별 실력과 오답 대기열에 바로 반영돼요.",
      sections,
      // 맞춤 모의고사 전용(실행기 확장): 듣기는 시험 모드에서 한 번만 재생, 선택지는 소리로만
      play_once: audio, audio_only: audio,
      practice: { v: 1, mode: P.mode, exam: P.exam, focus: P.focus, ids, bank: B.v, made: Date.now(), sec: P.sec, part: P.part },
    };
    return X;
  }
  function saveTest(X) {
    const box = read(PC.KEYS.tests) || { v: 1, tests: {} };
    if (!box.tests || typeof box.tests !== "object") box.tests = {};
    box.tests[X.id] = { at: Date.now(), X };
    const ids = Object.keys(box.tests).sort((a, b) => box.tests[b].at - box.tests[a].at);
    for (const id of ids.slice(KEEP_TESTS)) {
      delete box.tests[id];
      try { localStorage.removeItem(`mocklab-exam-practice-run-${id}`); localStorage.removeItem(`mocklab-exam-practice-practice-${id}`); } catch (e) {}
    }
    if (!write(PC.KEYS.tests, box)) { // 저장 공간이 모자라면 오래된 시험을 더 지우고 다시
      for (const id of ids.slice(3)) delete box.tests[id];
      box.tests[X.id] = { at: Date.now(), X };
      write(PC.KEYS.tests, box);
    }
  }
  function storedTest(id) { const box = read(PC.KEYS.tests); return box && box.tests && box.tests[id] ? box.tests[id].X : null; }
  async function generate(mode, opts) {
    const B = await loadBank();
    const ctx = context(B);
    const P = PC.plan(mode, B, ctx, Object.assign({ seed: Date.now() }, opts));
    if (!P.ids.length) return null;
    const X = await buildTest(B, P);
    saveTest(X);
    return X;
  }
  const runUrl = (id) => ROOT + "exam/run.html?e=practice&t=" + encodeURIComponent(id);

  /* ---------- [daily-plan] 매일 TEPS (teps/daily.html) ----------
     기록 mocklab-teps-daily-v1 = {v:1, strict:bool, days:{"YYYY-MM-DD": {id, ids, at, n, spoiler, done, c, doneAt}}}
     세트는 그날 처음 열 때 한 번 만들어 맞춤 모의고사 보관함에 daily-YYYYMMDD로 저장(그날 안에는 바뀌지 않음).
     풀이: 범용 실행기의 '문항별 연습'(정답·해설 바로 보기)이 기본, 실전처럼 풀고 채점도 된다. 둘 다 끝나면 done. */
  const DAILY_KEY = "mocklab-teps-daily-v1";
  const DAILY_KEEP = 120;   // 날짜 기록은 최근 120일만
  /* [daily-jlpt] 시험별 매일 세트: 기록 키·세트 id·이름·화면 주소. TEPS는 예전 그대로(키·id 형식 유지) */
  const DAILY_EX = {
    teps: { key: DAILY_KEY, id: (day) => "daily-" + day.replace(/-/g, ""), name: "매일 TEPS", home: "teps/daily.html" },
    jlptn1: { key: "mocklab-jlptn1-daily-v1", id: (day) => "daily-jlptn1-" + day.replace(/-/g, ""), name: "매일 JLPT N1", home: "jlpt/daily.html?level=N1" },
    jlptn2: { key: "mocklab-jlptn2-daily-v1", id: (day) => "daily-jlptn2-" + day.replace(/-/g, ""), name: "매일 JLPT N2", home: "jlpt/daily.html?level=N2" },
  };
  const dcfg = (ex) => DAILY_EX[ex] || DAILY_EX.teps;
  const dailyExOfId = (id) => { const m = /^daily-(jlptn[12])-/.exec(id || ""); return m ? m[1] : "teps"; };
  const ymdOf = (d) => PC.ymd(d instanceof Date ? d.getTime() : d);
  const dailyId = (day, ex) => dcfg(ex).id(day);
  function dailyLog(ex) {
    const d = read(dcfg(ex).key);
    return d && d.days && typeof d.days === "object" ? d : { v: 1, strict: false, days: {} };
  }
  function saveDailyLog(log, ex) {
    const keys = Object.keys(log.days).sort();
    for (const k of keys.slice(0, Math.max(0, keys.length - DAILY_KEEP))) delete log.days[k];
    return write(dcfg(ex).key, log);
  }
  function dailyStreak(log, now) {
    const days = Object.keys(log.days).filter((k) => log.days[k] && log.days[k].done);
    return PC.streak(days.map((k) => new Date(k + "T12:00:00").getTime()), now || Date.now());
  }
  function dayKo(day) { const [, m, d] = day.split("-"); return `${+m}월 ${+d}일`; }
  function dailyTitle(day, ex) { return `${dcfg(ex).name} · ${dayKo(day)}`; }
  async function makeDaily(day, ex) {
    day = day || ymdOf(Date.now());
    ex = ex || "teps";
    if (ex !== "teps") return makeDailyTyped(day, ex);   // [daily-jlpt]
    const B = await loadBank();
    const id = dailyId(day);
    const have = storedTest(id);
    if (have) return have;
    const log = dailyLog();
    const recent = new Set();
    const t0 = new Date(day + "T12:00:00").getTime();
    for (const k in log.days) { const r = log.days[k], t = new Date(k + "T12:00:00").getTime(); if (k !== day && r && Array.isArray(r.ids) && t < t0 && t0 - t <= 30 * PC.DAY) r.ids.forEach((x) => recent.add(x)); }
    const P = PC.daily(B, { exam: "teps", day, taken: PC.takenSections(B, read, "teps"), strict: !!log.strict, recent });
    if (!P.ids.length) return { empty: true, P };
    const why = (P.spoiler ? `아직 안 푼 회차 문항이 ${P.spoiler}개 섞였어요. 실전 회차를 아끼려면 매일 TEPS 화면에서 '안 푼 회차 빼기'를 켜세요.` : "이미 푼 회차에서 고른 문항이에요.") + " '풀기 · 바로 채점'으로 열면 문항마다 정답과 해설을 바로 볼 수 있어요.";
    const X = await buildTest(B, { ids: P.ids, mode: "daily", exam: "teps", focus: [], title: dailyTitle(day), why, seconds: 0, minutes: 0, sec: null, part: null });
    X.id = id;
    X.practice.day = day; X.practice.spoiler = P.spoiler; X.practice.missing = P.missing;
    X.result_note = "매일 TEPS 결과도 맞춤 모의고사의 유형별 실력과 오답 대기열에 반영돼요.";
    saveTest(X);
    const L2 = dailyLog();
    L2.days[day] = Object.assign({}, L2.days[day] || {}, { id, ids: P.ids, at: Date.now(), n: P.ids.length, spoiler: P.spoiler, missing: P.missing });
    saveDailyLog(L2);
    return X;
  }
  /* [daily-jlpt] 문항 유형 칸으로 고르는 시험(JLPT)의 매일 세트. 지난 매일 세트에 나온 문항은 '마지막으로 낸 날'로 넘겨 새 문항부터 */
  async function makeDailyTyped(day, ex) {
    const B = await loadBank();
    if (!B.exams[ex]) return { empty: true, P: { missing: [], slots: [] } };
    const id = dailyId(day, ex);
    const have = storedTest(id);
    if (have) return have;
    const log = dailyLog(ex);
    const used = {};
    for (const k of Object.keys(log.days).sort()) { const r = log.days[k]; if (k < day && r && Array.isArray(r.ids)) r.ids.forEach((x) => (used[x] = k)); }
    const P = PC.daily(B, { exam: ex, day, taken: PC.takenSections(B, read, ex), strict: !!log.strict, used });
    if (!P.ids.length) return { empty: true, P };
    const cyc = P.slots.filter((s) => !s.fresh).map((s) => s.name);
    const why = (P.spoiler ? `아직 안 푼 회차 문항이 ${P.spoiler}개 섞였어요. 실전 회차를 아끼려면 매일 JLPT 화면에서 '안 푼 회차 빼기'를 켜세요.` : "이미 푼 회차에서 고른 문항이에요.")
      + (cyc.length ? ` ${cyc.join("·")}는 새 문항을 다 써서 예전에 낸 문항을 다시 냈어요.` : "") + " '풀기 · 바로 채점'으로 열면 문항마다 정답과 해설을 바로 볼 수 있어요.";
    const X = await buildTest(B, { ids: P.ids, mode: "daily", exam: ex, focus: [], title: dailyTitle(day, ex), why, seconds: 0, minutes: 0, sec: null, part: null });
    X.id = id;
    X.practice.day = day; X.practice.spoiler = P.spoiler; X.practice.missing = P.missing;
    X.practice.slots = P.slots.map((s) => ({ k: s.k, name: s.name, pool: s.pool, fresh: s.fresh, all: s.all, ids: s.ids }));
    X.result_note = `${dcfg(ex).name} 결과도 맞춤 모의고사의 유형별 실력과 오답 대기열에 반영돼요.`;
    saveTest(X);
    const L2 = dailyLog(ex);
    L2.days[day] = Object.assign({}, L2.days[day] || {}, { id, ids: P.ids, at: Date.now(), n: P.ids.length, spoiler: P.spoiler, missing: P.missing });
    saveDailyLog(L2, ex);
    return X;
  }
  // 실행기에서: 풀이가 끝나면(실전 채점 또는 연습에서 모든 문항 정답 확인) 그날을 완료로
  function recordDaily(X, items, via) {
    const day = X.practice && X.practice.day;
    if (!day) return;
    const ex = DAILY_EX[X.practice.exam] ? X.practice.exam : "teps";   // [daily-jlpt]
    const log = dailyLog(ex);
    const r = log.days[day] || (log.days[day] = { id: X.id, ids: X.practice.ids || [], n: items.length });
    if (r.done && via === "practice") return;
    r.done = true; r.doneAt = Date.now(); r.c = items.filter((x) => x.ok).length; r.n = items.length; r.via = via;
    saveDailyLog(log, ex);
  }
  function dailyPracticeHook(ev) {
    const d = ev.detail || {};
    if (d.E !== "practice" || d.mode !== "practice" || !d.X || !d.X.practice || d.X.practice.mode !== "daily") return;
    if (d.view !== "item" && d.view !== "practice") return;
    const api = window.ExamCore && window.ExamCore.active;
    if (!api || !api.prac) return;
    const prac = api.prac(), X = d.X, ck = new Set(prac.checked || []);
    const secs = X.sections.map((s) => ({ id: s.id, items: api.itemsOf(s) }));
    const total = secs.reduce((a, s) => a + s.items.length, 0);
    const done = secs.reduce((a, s) => a + s.items.filter((it) => ck.has(s.id + ":" + it.n)).length, 0);
    if (!total || done < total) return;
    const isOk = (it, p) => window.ExamCore.typeDef(api.kindOf(it)).isCorrect(it, p);
    const items = [];
    for (const s of secs) for (const it of s.items) { const p = (prac.ans[s.id] || {})[it.n]; items.push({ s: s.id, n: it.n, tag: it.tag || "", ok: isOk(it, p), p: p === undefined ? null : p, pts: 1, src: it.src, tid: it.tid }); }
    // 맞춤 모의고사 기록에도 한 번만(유형별 실력·오답 대기열)
    const h = read(PC.KEYS.history) || { history: [] };
    if (!Array.isArray(h.history)) h.history = [];
    if (!h.history.some((x) => x.id === X.id)) {
      const c = items.filter((x) => x.ok).length;
      h.history.push({ id: X.id, exam: "practice", title: X.title, at: Date.now(), total: c, max: items.length, items, mode: "practice",
        practice: Object.assign({}, X.practice, { ids: undefined }) });
      write(PC.KEYS.history, h);
    }
    recordDaily(X, items, "practice");
  }

  /* ---------- 범용 실행기 연결 (exam/run.html?e=practice&t=<id>) ---------- */
  function runnerOptions() {
    window.removeEventListener("mocklab:exam-render", dailyPracticeHook);
    window.addEventListener("mocklab:exam-render", dailyPracticeHook);   // [daily-plan]
    const tq = new URLSearchParams(location.search).get("t") || "";
    const daily = /^daily-/.test(tq), dx = dcfg(dailyExOfId(tq));   // [daily-jlpt]
    return {
      base: "data/", dataBase: ROOT, home: ROOT + (daily ? dx.home : "practice/"), homeLabel: daily ? dx.name : "맞춤 모의고사",
      loadExam(tid) { const X = storedTest(tid); if (!X) throw new Error("practice test not found"); return X; },
      missingHint: "맞춤 모의고사는 만든 브라우저에만 저장되고, 최근 12개까지만 남아요. 맞춤 모의고사에서 새로 만들어 주세요.",
      decorateResult(res, X) {
        const map = {};
        for (const s of X.sections) for (const p of s.parts) { for (const it of p.items || []) map[s.id + ":" + it.n] = it; for (const st of p.sets || []) for (const it of st.items) map[s.id + ":" + it.n] = it; }
        for (const r of res.items || []) { const it = map[r.s + ":" + r.n]; if (it) { r.src = it.src; r.tid = it.tid; } }
        res.practice = Object.assign({}, X.practice);
        delete res.practice.ids;
        if (X.practice && X.practice.mode === "daily") recordDaily(X, res.items || [], "exam");   // [daily-plan]
      },
    };
  }

  /* ---------- 공개 API (계정 동기화용: 모두 JSON) ---------- */
  async function getStats() {
    const B = await loadBank();
    const c = context(B);
    const hist = practiceHistory();
    return {
      schema: "mocklab-practice-stats/1", bank: B.v, at: c.now,
      tags: c.stats.map((t) => ({ id: t.id, exam: t.ex, sec: t.sec, name: t.name, n: t.n, correct: t.c, est: +t.est.toFixed(3), trend: t.trend, pool: t.pool, seen: t.seen })),
      queue: PC.queueSummary(B, c.states, c.now),
      streak: PC.streak(hist.map((h) => h.at), c.now),
      events: c.events.length, practice_attempts: hist.length,
    };
  }
  function exportRecords() {
    const box = read(PC.KEYS.tests) || { tests: {} };
    return {
      schema: RECORDS_SCHEMA, exported_at: new Date().toISOString(),
      history: practiceHistory(),                                        // 맞춤 모의고사 풀이(문항별 src 포함)
      tests: Object.fromEntries(Object.entries(box.tests || {}).map(([id, v]) => [id, { at: v.at, title: v.X.title, practice: v.X.practice }])),
      keys: { history: PC.KEYS.history, tests: PC.KEYS.tests },
    };
  }
  // 계정 동기화가 받아 온 기록을 합친다(같은 at·id는 한 번만). 반환: 새로 더한 수
  function importRecords(rec) {
    if (!rec || rec.schema !== RECORDS_SCHEMA || !Array.isArray(rec.history)) return 0;
    const h = read(PC.KEYS.history) || { history: [] };
    if (!Array.isArray(h.history)) h.history = [];
    const have = new Set(h.history.map((x) => x.id + "@" + x.at));
    let n = 0;
    for (const x of rec.history) if (x && x.id && x.at && !have.has(x.id + "@" + x.at)) { h.history.push(x); have.add(x.id + "@" + x.at); n++; }
    h.history.sort((a, b) => a.at - b.at);
    write(PC.KEYS.history, h);
    return n;
  }

  /* ======================================================================
     화면: 맞춤 모의고사 (practice/index.html의 #pr-app)
     ====================================================================== */
  const UI = { ex: null, n: { weak: 10, wrong: 10, part: 10 }, sec: null, part: 0, scope: "exam", lv: 0 };
  try { const qx = new URLSearchParams(location.search).get("exam"); if (qx) UI.ex = qx.toLowerCase(); } catch (e) {}   // [ia-nav] 과목 하위 메뉴 '맞춤 연습' → practice/?exam=<시험>
  try { const qs = new URLSearchParams(location.search).get("sec"); if (qs) UI.sec = qs.toUpperCase().replace(/[^A-Z]/g, ""); } catch (e) {}   // [daily-plan] 학습 플랜의 파트별 연습 → practice/?exam=teps&sec=L
  const pct = (x) => (x == null ? "—" : Math.round(x * 100) + "%");
  const day = (t) => { const d = new Date(t); return `${d.getMonth() + 1}.${String(d.getDate()).padStart(2, "0")}`; };
  const mm = (s) => (s < 60 ? `${Math.max(1, Math.round(s))}초` : `${Math.round(s / 60)}분`);
  const ICON = {
    target: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r=".9" fill="currentColor"/></svg>',
    redo: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 4v4h4"/></svg>',
    part: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><path d="M13 16.5h7"/></svg>',
    clock: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="7.5"/><path d="M12 9v4l2.5 2M9.5 3h5"/></svg>',
    go: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4"/></svg>',
    up: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 9.5V2.5M3 5.5l3-3 3 3"/></svg>',
    down: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 2.5v7M3 6.5l3 3 3-3"/></svg>',
  };
  function chips(name, vals, cur, label) {
    return `<div class="pr-seg" role="group" aria-label="${esc(label)}">${vals.map(([v, t]) => `<button type="button" class="pr-segb" data-set="${name}" data-v="${esc(v)}" aria-pressed="${String(v) === String(cur)}">${esc(t)}</button>`).join("")}</div>`;
  }
  function spark(vals) {
    if (!vals || vals.length < 2) return "";
    const W = 56, H = 18, P = 2;
    const xs = vals.map((_, i) => P + (i * (W - 2 * P)) / (vals.length - 1));
    const ys = vals.map((v) => H - P - (v / 100) * (H - 2 * P));
    return `<svg class="pr-spark" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"><polyline points="${xs.map((x, i) => x.toFixed(1) + "," + ys[i].toFixed(1)).join(" ")}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${xs[xs.length - 1].toFixed(1)}" cy="${ys[ys.length - 1].toFixed(1)}" r="2" fill="currentColor"/></svg>`;
  }
  function learnHTML(t, href) {
    const L = (t.learn || []).slice(0, 3);
    if (!L.length) return "";
    const k = { lesson: "레슨", lecture: "강의", voca: "VOCA", cards: "카드" /* [kh] 한국사 암기 카드 */, dict: "사전" /* [kh-gloss] 한국사 용어 사전 */ };
    return `<span class="pr-learn">${L.map((l) => `<a href="${esc(href(l.href))}"><small>${k[l.k] || ""}</small>${esc(l.t.replace(/^(청해|어휘|문법|독해) /, ""))}</a>`).join("")}</span>`;
  }
  function masteryHTML(B, c, ex, href, o) {
    o = o || {};
    const X = B.exams[ex];
    const stats = c.stats.filter((t) => t.ex === ex);
    const weakIds = new Set(PC.weakTags(c.stats, ex).filter((t) => t.est < 0.75).map((t) => t.id));   // 약점 표시는 추정 75% 미만만(상대적으로만 낮은 유형엔 안 붙임)
    let h = "";
    for (const s of X.secs) {
      const rows = stats.filter((t) => t.sec === s.id);
      if (!rows.length) continue;
      h += `<div class="pr-msec" data-c="${esc((s.color || "g").toUpperCase())}"><h3><i class="dot" aria-hidden="true"></i>${esc(s.name)}</h3><ul class="pr-mlist">`;
      h += rows.map((t) => {
        const lv = PC.level(t), bt = B.tags[t.id];
        const tr = t.trend > 0 ? `<span class="pr-tr up" title="최근 풀이가 그 전보다 ${Math.round(t.delta * 100)}%p 좋아짐">${ICON.up}</span>` : t.trend < 0 ? `<span class="pr-tr down" title="최근 풀이가 그 전보다 ${Math.round(-t.delta * 100)}%p 낮아짐">${ICON.down}</span>` : "";
        return `<li class="lv-${lv.k}${weakIds.has(t.id) ? " is-weak" : ""}">
          <span class="pr-mname"><b>${esc(t.name)}</b><small>${esc(bt.desc || "")}</small></span>
          <span class="pr-mbar" role="img" aria-label="${esc(t.name)} 추정 정답률 ${t.n ? pct(t.est) : "기록 없음"}"><i style="width:${t.n ? Math.round(t.est * 100) : 0}%"></i>${t.n ? `<em style="left:${Math.round(t.raw * 100)}%" title="실제 정답률 ${pct(t.raw)}"></em>` : ""}</span>
          <span class="pr-mval"><b>${t.n ? pct(t.est) : "—"}</b>${tr}</span>
          <span class="pr-mmeta"><span class="pr-lv">${esc(lv.label)}</span>${t.n ? `${t.c}/${t.n}` : `${t.pool}문항`}${spark(t.series)}</span>
          ${o.learn !== false && (weakIds.has(t.id) || lv.k === "focus") ? learnHTML(bt, href) : ""}
        </li>`;
      }).join("");
      h += `</ul></div>`;
    }
    return h;
  }

  function renderPage(app) {
    const href = (p) => ROOT + p;
    app.innerHTML = `<p class="pf-hint">문항 은행을 불러오는 중…</p>`;
    loadBank().then((B) => {
      const draw = () => {
        const c = context(B);
        const exams = Object.keys(B.exams);
        if (!UI.ex || !B.exams[UI.ex]) {
          const cnt = {};
          for (const e of c.events) { const x = B.byId[e.id].ex; cnt[x] = (cnt[x] || 0) + 1; }
          UI.ex = exams.slice().sort((a, b) => (cnt[b] || 0) - (cnt[a] || 0))[0];
        }
        const ex = UI.ex, X = B.exams[ex];
        if (!UI.sec || !X.secOrder.includes(UI.sec)) { UI.sec = X.secOrder.includes("G") ? "G" : X.secOrder[0]; UI.part = 0; }
        const hist = practiceHistory();
        const st = PC.streak(hist.map((h) => h.at), c.now);
        const todayN = hist.filter((h) => PC.ymd(h.at) === PC.ymd(c.now)).reduce((a, h) => a + (h.items || []).length, 0);
        const q = PC.queueSummary(B, c.states, c.now, ex), qAll = PC.queueSummary(B, c.states, c.now);
        const rec = PC.recommend(B, c, ex);
        const exEvents = c.events.filter((e) => B.byId[e.id].ex === ex).length;
        const weak = PC.focusTags(c.stats, ex);
        const parts = [...new Set(B.items.filter((it) => it.ex === ex && it.sec === UI.sec).map((it) => it.part))].sort((a, b) => a - b);
        if (UI.part && !parts.includes(UI.part)) UI.part = 0;
        // [daily-plan] 난이도 필터: 이 시험에 난이도가 둘 이상 있을 때만
        const lvs = [...new Set(B.items.filter((it) => it.ex === ex).map((it) => it.lv))].filter((v) => v >= 1 && v <= 3).sort();
        if (lvs.length < 2 || !lvs.includes(UI.lv)) UI.lv = 0;
        const lvCount = (v) => B.items.filter((it) => it.ex === ex && it.lv === v).length;
        const partPool = B.items.filter((it) => it.ex === ex && it.sec === UI.sec && (!UI.part || it.part === UI.part) && (!UI.lv || it.lv === UI.lv));
        const preview = PC.plan("part", B, c, { exam: ex, sec: UI.sec, part: UI.part, n: UI.n.part, seed: 1, lv: UI.lv });
        const qScope = UI.scope === "all" ? qAll : q;

        let h = "";
        if (exams.length > 1) h += `<div class="pr-exams" role="group" aria-label="시험 고르기">${exams.map((e) => `<button type="button" class="me-chip" data-ex="${esc(e)}" aria-pressed="${e === ex}">${esc(B.exams[e].name)}</button>`).join("")}</div>`;
        h += `<section class="pr-hero" aria-labelledby="pr-rec-h">
          <div class="pr-hero-b"><span class="pr-k">오늘의 추천 · ${esc(X.name)}</span><h2 id="pr-rec-h">${esc(rec.label)}</h2><p>${esc(rec.why)}</p></div>
          <button type="button" class="pf-btn pr-go" data-go="${esc(rec.mode)}" data-n="${rec.n}">바로 시작${ICON.go}</button>
        </section>`;
        h += `<section class="me-tiles pr-tiles" aria-label="요약">
          <div><span>연속 연습</span><b>${st.count}<small>일</small></b><em>${st.today ? "오늘도 했어요" : st.count ? "오늘 이어 가요" : "오늘 시작해요"}</em></div>
          <div><span>오늘 푼 문항</span><b>${todayN}<small>문항</small></b><em>맞춤 모의고사 기준</em></div>
          <div><span>복습할 오답</span><b>${q.due}<small>/${q.queued}</small></b><em>${q.later ? `${q.later}문항은 내일 이후` : "지금 다시 풀 문항"}</em></div>
          <div><span>극복한 문항</span><b>${q.overcome}<small>문항</small></b><em>틀린 뒤 두 번 연속 정답</em></div>
        </section>`;

        // [daily-plan] TEPS: 매일 TEPS · 학습 플랜 입구
        if (ex === "teps") h += `<p class="pr-links"><a href="${esc(href("teps/daily.html"))}">매일 TEPS 6문항</a><a href="${esc(href("teps/plan.html"))}">시험일까지 학습 플랜</a></p>`;
        // 모드 카드 4개
        h += `<div class="pf-sec-h pr-sec-h"><h2>골라서 풀기</h2><span>${esc(X.name)} · 문항 ${B.items.filter((it) => it.ex === ex).length}개에서</span></div>`;
        if (lvs.length > 1) h += `<div class="pr-lvrow"><span class="pr-lvk" id="pr-lv-k">난이도</span>${chips("lv", [[0, "전체"]].concat(lvs.map((v) => [v, `${PC.LV_NAME[v]} ${"●".repeat(v)}${"○".repeat(3 - v)} · ${lvCount(v)}문항`])), UI.lv, "난이도")}<span class="pr-note">약점 집중·파트별 미니 테스트·10분 랜덤 테스트에 적용돼요. 오답 다시 풀기는 그대로예요.</span></div>`;
        h += `<div class="pr-modes">`;
        h += `<article class="pr-mode"><div class="pr-mode-h"><span class="pr-ic">${ICON.target}</span><div><h3>약점 집중</h3><p>${weak.length ? `${weak.map((t) => esc(t.name)).join(" · ")} 위주 70% + 오답·새 문항 30%` : "기록이 적으면 모든 유형에서 고르게 뽑는 진단 테스트로 시작해요"}</p></div></div>
          ${chips("weak", [[10, "10문항"], [20, "20문항"]], UI.n.weak, "문항 수")}
          <button type="button" class="pf-btn" data-go="weak">시작${ICON.go}</button></article>`;
        h += `<article class="pr-mode"><div class="pr-mode-h"><span class="pr-ic">${ICON.redo}</span><div><h3>오답 다시 풀기</h3><p>모든 회차의 틀린 문항을 다시. 이어서 두 번 맞히면 극복이에요. 시간 제한 없음.</p></div></div>
          ${exams.length > 1 ? chips("scope", [["exam", X.name], ["all", "모든 시험"]], UI.scope, "범위") : ""}
          ${chips("wrong", [[10, "10문항"], [20, "20문항"], ["all", "전부"]], UI.n.wrong, "문항 수")}
          <p class="pr-note">지금 <b>${qScope.due}</b> · 내일 이후 <b>${qScope.later}</b> · 극복 <b>${qScope.overcome}</b></p>
          <button type="button" class="pf-btn" data-go="wrong"${qScope.queued ? "" : " disabled"}>${qScope.queued ? "시작" : "오답이 없어요"}${qScope.queued ? ICON.go : ""}</button></article>`;
        h += `<article class="pr-mode"><div class="pr-mode-h"><span class="pr-ic">${ICON.part}</span><div><h3>파트별 미니 테스트</h3><p>영역·파트를 골라 실제 문항당 시간으로 짧게.</p></div></div>
          ${chips("sec", X.secs.map((s) => [s.id, s.name]), UI.sec, "영역")}
          ${parts.length > 1 ? chips("part", [[0, "전체"]].concat(parts.map((p) => [p, X.fmt === "teps" ? "Part " + ROMAN[p] : (p === 1 ? "문법·어휘" : "독해")])), UI.part, "파트") : ""}
          ${chips("partn", [[5, "5"], [10, "10"], [15, "15"], [20, "20문항"]], UI.n.part, "문항 수")}
          <p class="pr-note">${partPool.length}문항 중 ${preview.ids.length}문항 · 제한 시간 약 <b>${preview.minutes}분</b></p>
          <button type="button" class="pf-btn" data-go="part">시작${ICON.go}</button></article>`;
        h += `<article class="pr-mode"><div class="pr-mode-h"><span class="pr-ic">${ICON.clock}</span><div><h3>10분 랜덤 테스트</h3><p>모든 영역에서 섞어 10분 분량. 안 푼 문항이 먼저 나와요.</p></div></div>
          <p class="pr-note">${X.fmt === "teps" ? "청해 문항은 음성을 한 번만 들을 수 있어요" : "문법·어휘와 독해가 섞여 나와요"}</p>
          <button type="button" class="pf-btn" data-go="random">시작${ICON.go}</button></article>`;
        h += `</div>`;

        // 유형별 실력
        h += `<section class="pf-sec" id="pr-mastery"><div class="pf-sec-h"><h2>유형별 실력</h2><span>추정 정답률 · 기록 ${exEvents}문항</span></div>`;
        h += exEvents ? "" : `<p class="pf-hint pr-empty">아직 ${esc(X.name)} 기록이 없어요. 공식 모의고사나 위의 진단 테스트를 풀면 유형마다 막대가 채워져요.</p>`;
        h += `<div class="pr-mastery">${masteryHTML(B, c, ex, href)}</div>`;
        h += `<p class="pf-hint pr-legend"><span><i class="pr-k-bar"></i>추정 정답률: 최근 풀이에 무게를 두고, 기록이 적으면 내 평균 쪽으로 당겨 계산해요.</span> <span><i class="pr-k-raw"></i>실제 정답률</span> 공식 모의고사와 맞춤 모의고사 기록을 모두 써요.</p></section>`;

        // 최근 맞춤 모의고사
        const recent = hist.slice(-8).reverse();
        h += `<section class="pf-sec"><div class="pf-sec-h"><h2>최근 맞춤 모의고사</h2><span>최근 8번</span></div>`;
        if (!recent.length) h += `<p class="pf-hint">아직 푼 맞춤 모의고사가 없어요.</p>`;
        else {
          const box = read(PC.KEYS.tests) || { tests: {} };
          h += `<ol class="me-att pr-att">${recent.map((r) => `<li><span class="d">${day(r.at)}</span><span class="t">${esc(r.title || "맞춤 모의고사")}</span><b>${r.total}<small>/${r.max}</small></b>${box.tests && box.tests[r.id] ? `<a href="${esc(runUrl(r.id))}">다시 보기</a>` : "<em>보관 끝</em>"}</li>`).join("")}</ol>`;
        }
        h += `</section>`;
        h += `<section class="pf-sec pr-data"><div class="pf-sec-h"><h2>기록</h2><span>이 브라우저</span></div>
          <p class="pf-hint">맞춤 모의고사 기록은 이 브라우저(localStorage)에만 있어요. 공식 모의고사 기록은 읽기만 하고 바꾸지 않아요. 만든 시험은 최근 ${KEEP_TESTS}개까지 보관해요.</p>
          <p><button type="button" class="me-chip" data-act="export">기록 내보내기 (JSON)</button></p></section>`;
        app.innerHTML = h;
      };
      draw();
      app.addEventListener("click", async (ev) => {
        const b = ev.target.closest("button");
        if (!b || b.disabled) return;
        if (b.dataset.ex) { UI.ex = b.dataset.ex; UI.sec = null; draw(); return; }
        if (b.dataset.set) {
          const k = b.dataset.set, v = b.dataset.v;
          if (k === "weak" || k === "wrong") UI.n[k] = v === "all" ? "all" : +v;
          else if (k === "partn") UI.n.part = +v;
          else if (k === "sec") { UI.sec = v; UI.part = 0; }
          else if (k === "part") UI.part = +v;
          else if (k === "scope") UI.scope = v;
          else if (k === "lv") UI.lv = +v;   // [daily-plan]
          draw(); return;
        }
        if (b.dataset.act === "export") {
          const blob = new Blob([JSON.stringify(exportRecords(), null, 1)], { type: "application/json" });
          const a = document.createElement("a");
          a.href = URL.createObjectURL(blob); a.download = `mocklab-practice-${PC.ymd(Date.now())}.json`;
          document.body.appendChild(a); a.click(); a.remove();
          setTimeout(() => URL.revokeObjectURL(a.href), 2000);
          return;
        }
        if (b.dataset.go) {
          const mode = b.dataset.go;
          const opts = { exam: UI.ex, lv: UI.lv };   // [daily-plan] lv: 난이도 필터(오답 다시 풀기에는 안 씀)
          if (mode === "weak") opts.n = b.dataset.n ? +b.dataset.n : UI.n.weak;
          if (mode === "wrong") { opts.n = b.dataset.n ? +b.dataset.n : UI.n.wrong; opts.scope = b.dataset.n ? "exam" : UI.scope; }
          if (mode === "part") Object.assign(opts, { sec: UI.sec, part: UI.part, n: UI.n.part });
          if (mode === "random") opts.minutes = 10;
          const label = b.innerHTML;
          b.disabled = true; b.textContent = "만드는 중…";
          try {
            const X = await generate(mode, opts);
            if (!X) { b.textContent = "고를 문항이 없어요"; return; }
            location.href = runUrl(X.id);
          } catch (e) {
            b.disabled = false; b.innerHTML = label;
            const n = document.createElement("p"); n.className = "pf-hint pr-err"; n.textContent = "시험을 만들지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.";
            b.after(n);
          }
        }
      });
    }).catch(() => {
      app.innerHTML = `<div class="me-empty"><p>문항 은행을 불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.</p></div>`;
    });
  }

  /* ---------- [daily-plan] 화면: 매일 TEPS (teps/daily.html의 #pr-daily) ---------- */
  function renderDaily(el) {
    const href = (p) => ROOT + p;
    const today = ymdOf(Date.now());
    let day = today;
    try { const q = new URLSearchParams(location.search).get("day"); if (q && /^\d{4}-\d{2}-\d{2}$/.test(q) && q <= today) day = q; } catch (e) {}
    const SECN = { L: "청해", V: "어휘", G: "문법", R: "독해" };
    const tname = (t) => "제" + String(t).replace(/\D/g, "") + "회";
    el.innerHTML = `<p class="pf-hint">오늘의 문항을 고르는 중…</p>`;
    const draw = async () => {
      const B = await loadBank();
      const log0 = dailyLog();
      const past = day !== today, kept = !!storedTest(dailyId(day));
      // 지난 날: 그날 연 적 없는 세트는 새로 만들지 않는다. 보관함에서 빠졌으면 다시 만들되 다를 수 있다고 알린다
      let X = past && !log0.days[day] ? { none: true } : await makeDaily(day);
      const rebuilt = past && !kept && !X.none;
      const log = dailyLog();
      const rec = log.days[day] || {};
      const st = dailyStreak(log, Date.now());
      const taken = PC.takenSections(B, read, "teps");
      const takenTests = B.exams.teps.tests.map((t) => ({ t: t.id, secs: ["L", "V", "G", "R"].filter((s) => taken.has(t.id + "/" + s)) })).filter((x) => x.secs.length);
      let h = "";
      h += `<section class="me-tiles pr-tiles dy-tiles" aria-label="기록">
        <div><span>연속 기록</span><b data-streak>${st.count}<small>일</small></b><em>${st.today ? "오늘도 풀었어요" : st.count ? "오늘 풀면 이어져요" : "오늘부터 시작해요"}</em></div>
        <div><span>최근 30일</span><b>${Object.keys(log.days).filter((k) => log.days[k].done && (Date.now() - new Date(k + "T12:00:00").getTime()) < 30 * PC.DAY).length}<small>일</small></b><em>다 푼 날</em></div>
        <div><span>${day === today ? "오늘" : esc(dayKo(day))}</span><b>${rec.done ? `${rec.c}<small>/${rec.n}</small>` : `0<small>/${(X && X.practice ? X.practice.ids.length : 0) || 6}</small>`}</b><em>${rec.done ? "다 풀었어요" : "아직 안 풀었어요"}</em></div>
      </section>`;
      if (X && X.none) {
        h += `<section class="pr-hero dy-hero"><div class="pr-hero-b"><span class="pr-k">${esc(dailyTitle(day))}</span><h2>이날은 세트를 열지 않았어요</h2>
          <p>매일 TEPS 세트는 그날 처음 열 때 만들어져요. 오늘 세트를 풀어 보세요.</p></div>
          <a class="pf-btn pr-go" href="?">오늘 세트로${ICON.go}</a></section>`;
      } else if (!X || X.empty) {
        const miss = X && X.P ? X.P.missing.map((s) => SECN[s]).join("·") : "";
        h += `<section class="pr-hero dy-hero"><div class="pr-hero-b"><span class="pr-k">${esc(dailyTitle(day))}</span><h2>${day === today ? "오늘" : "이날"} 낼 문항이 없어요</h2>
          <p>'안 푼 회차 빼기'를 켜 두어서, 실전 모의고사에서 아직 풀지 않은 영역(${esc(miss)})은 고를 수 없어요. 실전 모의고사를 한 회 풀거나 아래 설정을 끄세요.</p></div>
          <a class="pf-btn pr-go" href="${esc(href("teps/test.html?t=t1"))}">실전 모의고사 제1회 풀기${ICON.go}</a></section>`;
      } else {
        const ids = X.practice.ids || [];
        const rows = ids.map((id) => { const m = B.byId[id]; return m ? `<li data-c="${m.sec}"><b>${SECN[m.sec] || m.sec}</b><span>${esc(tname(m.test))} · Part ${ROMAN[m.part] || m.part}${m.lv ? ` · ${esc(PC.LV_NAME[m.lv])}` : ""}</span><small>${esc((B.tags[m.tag] || {}).name || "")}</small></li>` : ""; }).join("");
        const cnt = {};
        for (const id of ids) { const m = B.byId[id]; if (m) cnt[m.sec] = (cnt[m.sec] || 0) + 1; }
        const mix = PC.DAILY_MIX.filter(([s]) => cnt[s]).map(([s]) => `${SECN[s]} ${cnt[s]}`).join(" · ");
        const miss = (X.practice.missing || []).map((s) => SECN[s]);
        h += `<section class="pr-hero dy-hero" aria-labelledby="dy-h"><div class="pr-hero-b"><span class="pr-k">${esc(dailyTitle(day))} · ${esc(mix)}</span>
          <h2 id="dy-h">${rec.done ? `${rec.c}/${rec.n} 맞혔어요` : `오늘의 ${ids.length}문항`}</h2>
          <p>${rec.done ? "해설을 다시 보거나, 틀린 문항은 맞춤 모의고사의 오답 다시 풀기에서 이어서 풀어요." : "문항마다 '정답 확인'을 누르면 바로 정답과 해설이 나와요. 다 확인하면 오늘 기록이 채워져요."}</p></div>
          <div class="dy-go"><a class="pf-btn pr-go" href="${esc(runUrl(X.id))}&amp;mode=practice" data-daily-go>${rec.done ? "해설 다시 보기" : "풀기 · 바로 채점"}${ICON.go}</a>
          <a class="me-chip" href="${esc(runUrl(X.id))}">실전처럼 풀고 한꺼번에 채점</a></div></section>`;
        h += `<ol class="dy-items" aria-label="오늘의 문항">${rows}</ol>`;
        if (miss.length) h += `<p class="pf-hint dy-warn" data-missing="${miss.length}">'안 푼 회차 빼기'를 켜 두어서, 실전 모의고사에서 아직 풀지 않은 영역(${esc(miss.join("·"))})은 빼고 ${ids.length}문항만 냈어요.</p>`;
        if (rebuilt) h += `<p class="pf-hint" data-rebuilt>이날 세트는 보관함(최근 12개)에서 빠져서 다시 만들었어요. 그날 푼 문항과 다를 수 있어요.</p>`;
        h += X.practice.spoiler ? `<p class="pf-hint dy-warn" data-spoiler="${X.practice.spoiler}">아직 안 푼 회차 문항 <b>${X.practice.spoiler}</b>개가 섞였어요. 실전 회차를 아끼려면 아래 '안 푼 회차 빼기'를 켜세요. 오늘 세트를 아직 풀기 전이면 바로 바뀌고, 이미 풀기 시작했으면 내일 세트부터 적용돼요.</p>`
          : `<p class="pf-hint" data-spoiler="0">이미 푼 회차의 문항에서만 골랐어요. 아직 안 푼 회차는 실전용으로 남겨 둬요.</p>`;
      }
      // 설정 · 푼 회차
      h += `<section class="pf-sec dy-set"><div class="pf-sec-h"><h2>스포일러 방지</h2><span>이 브라우저 기록 기준</span></div>
        <label class="dy-toggle"><input type="checkbox" data-strict${log.strict ? " checked" : ""}> <span><b>안 푼 회차 빼기</b><small>켜면 실전 모의고사에서 이미 푼 회차의 그 영역 문항만 나와요. 끄면 모자란 영역을 아직 안 푼 회차 가운데 마지막 회차에서 채워요.</small></span></label>
        <p class="pf-hint">푼 회차: ${takenTests.length ? takenTests.map((x) => `${esc(tname(x.t))}(${x.secs.map((s) => SECN[s]).join("·")})`).join(", ") : "아직 없어요"}</p></section>`;
      // 지난 14일
      const days = [];
      for (let i = 13; i >= 0; i--) { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - i); days.push(ymdOf(d)); }
      h += `<section class="pf-sec"><div class="pf-sec-h"><h2>지난 14일</h2><span>점 하나가 하루</span></div><ol class="dy-cal">${days.map((k) => {
        const r = log.days[k] || {}, [, m, d] = k.split("-");
        const cls = r.done ? "done" : r.id ? "open" : "";
        const lab = `${+m}월 ${+d}일 ${r.done ? `${r.c}/${r.n} 맞힘` : r.id ? "열었지만 다 풀지 않음" : "풀지 않음"}`;
        return `<li class="${cls}${k === day ? " cur" : ""}"><a href="?day=${k}" aria-label="${esc(lab)}" title="${esc(lab)}"><i aria-hidden="true"></i><small>${+d}</small></a></li>`;
      }).join("")}</ol>
      <p class="pf-hint">지난 날짜를 누르면 그날 세트를 다시 볼 수 있어요. 맞춤 모의고사 보관함에는 최근 12개까지만 남아요. ${day !== today ? `<a href="?">오늘로 돌아가기</a>` : ""}</p></section>`;
      h += `<p class="pf-hint dy-more"><a href="${esc(href("teps/plan.html"))}">학습 플랜</a> · <a href="${esc(href("practice/?exam=teps"))}">맞춤 모의고사</a> · <a href="${esc(href("teps/voca.html"))}">VOCA</a></p>`;
      el.innerHTML = h;
    };
    el.addEventListener("change", async (ev) => {
      const cb = ev.target.closest("[data-strict]");
      if (!cb) return;
      const log = dailyLog();
      log.strict = cb.checked;
      // 오늘 세트를 아직 열지(풀지) 않았으면 새 설정으로 다시 만든다
      const r = log.days[day], id = dailyId(day);
      const prac = read(`mocklab-exam-practice-practice-${id}`), run = read(`mocklab-exam-practice-run-${id}`);
      const touched = (r && r.done) || (prac && prac.checked && prac.checked.length) || (run && run.phase && run.phase !== "intro");
      if (!touched) {
        delete log.days[day];
        const box = read(PC.KEYS.tests);
        if (box && box.tests && box.tests[id]) { delete box.tests[id]; write(PC.KEYS.tests, box); }
      }
      saveDailyLog(log);
      draw().catch(fail);
    });
    const fail = () => { el.innerHTML = `<div class="me-empty"><p>문항 은행을 불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.</p></div>`; };
    draw().catch(fail);
  }

  /* ---------- [daily-jlpt] 화면: 매일 JLPT (jlpt/daily.html의 #pr-daily-jlpt) ----------
     레벨(N1·N2)은 ?level= → 지난번 고른 레벨(mocklab-jlpt-daily-pref-v1) → 목표 점수의 레벨 → N2 */
  const JPREF_KEY = "mocklab-jlpt-daily-pref-v1";
  function renderDailyJlpt(el) {
    const href = (p) => ROOT + p;
    const today = ymdOf(Date.now());
    let day = today, level = "";
    try {
      const q = new URLSearchParams(location.search);
      const d = q.get("day"); if (d && /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= today) day = d;
      const l = (q.get("level") || "").toUpperCase(); if (l === "N1" || l === "N2") level = l;
    } catch (e) {}
    if (!level) { const p = read(JPREF_KEY), g = read("mocklab-jlpt-goal-v1"); level = p && /^N[12]$/.test(p.level) ? p.level : g && /^N[12]$/.test(g.level) ? g.level : "N2"; }
    const ex = level === "N1" ? "jlptn1" : "jlptn2";
    write(JPREF_KEY, { level });
    const tname = (t) => "제" + String(t).replace(/\D/g, "") + "회";
    const SLOT_C = { moji: "V", bunpo: "V", star: "V", short: "R", resp: "L" };
    el.innerHTML = `<p class="pf-hint">오늘의 문항을 고르는 중…</p>`;
    const draw = async () => {
      const B = await loadBank();
      const log0 = dailyLog(ex);
      const past = day !== today, kept = !!storedTest(dailyId(day, ex));
      let X = past && !log0.days[day] ? { none: true } : await makeDaily(day, ex);
      const rebuilt = past && !kept && !X.none;
      const log = dailyLog(ex), rec = log.days[day] || {}, st = dailyStreak(log, Date.now());
      const taken = PC.takenSections(B, read, ex);
      const SECN = Object.fromEntries((B.exams[ex] ? B.exams[ex].secs : []).map((s) => [s.id, s.name]));
      const takenTests = B.exams[ex] ? B.exams[ex].tests.map((t) => ({ t: t.id, secs: ["A", "L"].filter((s) => taken.has(t.id + "/" + s)) })).filter((x) => x.secs.length) : [];
      const q = (lv) => `?level=${lv}${day !== today ? `&amp;day=${day}` : ""}`;
      let h = `<div class="dy-lv" role="group" aria-label="레벨"><a href="${q("N1")}" aria-current="${level === "N1" ? "true" : "false"}" data-level="N1">N1</a><a href="${q("N2")}" aria-current="${level === "N2" ? "true" : "false"}" data-level="N2">N2</a></div>`;
      h += `<section class="me-tiles pr-tiles dy-tiles" aria-label="기록">
        <div><span>연속 기록</span><b data-streak>${st.count}<small>일</small></b><em>${st.today ? "오늘도 풀었어요" : st.count ? "오늘 풀면 이어져요" : "오늘부터 시작해요"}</em></div>
        <div><span>최근 30일</span><b>${Object.keys(log.days).filter((k) => log.days[k].done && (Date.now() - new Date(k + "T12:00:00").getTime()) < 30 * PC.DAY).length}<small>일</small></b><em>다 푼 날</em></div>
        <div><span>${day === today ? "오늘" : esc(dayKo(day))}</span><b>${rec.done ? `${rec.c}<small>/${rec.n}</small>` : `0<small>/${(X && X.practice ? X.practice.ids.length : 0) || 6}</small>`}</b><em>${rec.done ? "다 풀었어요" : "아직 안 풀었어요"}</em></div>
      </section>`;
      if (X && X.none) {
        h += `<section class="pr-hero dy-hero"><div class="pr-hero-b"><span class="pr-k">${esc(dailyTitle(day, ex))}</span><h2>이날은 세트를 열지 않았어요</h2>
          <p>매일 JLPT 세트는 그날 처음 열 때 만들어져요. 오늘 세트를 풀어 보세요.</p></div><a class="pf-btn pr-go" href="?level=${level}">오늘 세트로${ICON.go}</a></section>`;
      } else if (!X || X.empty) {
        h += `<section class="pr-hero dy-hero"><div class="pr-hero-b"><span class="pr-k">${esc(dailyTitle(day, ex))}</span><h2>${day === today ? "오늘" : "이날"} 낼 문항이 없어요</h2>
          <p>'안 푼 회차 빼기'를 켜 두어서, 모의고사에서 아직 풀지 않은 영역의 문항은 고를 수 없어요. ${level} 모의고사를 한 회 풀거나 아래 설정을 끄세요.</p></div>
          <a class="pf-btn pr-go" href="${esc(href(`exam/run.html?e=${ex}&t=r1`))}">${level} 모의고사 제1회 풀기${ICON.go}</a></section>`;
      } else {
        const ids = X.practice.ids || [], slots = X.practice.slots || [];
        const slotOf = (id) => slots.find((s) => (s.ids || []).includes(id)) || {};
        const rows = ids.map((id) => { const m = B.byId[id], sl = slotOf(id); return m ? `<li data-c="${SLOT_C[sl.k] || (m.sec === "L" ? "L" : "V")}" data-slot="${esc(sl.k || "")}"><b lang="ja">${esc(sl.name || m.type)}</b><span>${esc(tname(m.test))} · 問題${esc(m.part)}${m.lv ? ` · ${esc(PC.LV_NAME[m.lv])}` : ""}</span><small lang="ja">${esc((B.tags[m.tag] || {}).name || m.type || "")}</small></li>` : ""; }).join("");
        h += `<section class="pr-hero dy-hero" aria-labelledby="dy-h"><div class="pr-hero-b"><span class="pr-k">${esc(dailyTitle(day, ex))} · 言語知識 3 · 読解 1 · 聴解 2</span>
          <h2 id="dy-h">${rec.done ? `${rec.c}/${rec.n} 맞혔어요` : `오늘의 ${ids.length}문항`}</h2>
          <p>${rec.done ? "해설을 다시 보거나, 틀린 문항은 맞춤 모의고사의 오답 다시 풀기에서 이어서 풀어요." : "문항마다 '정답 확인'을 누르면 바로 정답과 해설이 나와요. 다 확인하면 오늘 기록이 채워져요."}</p></div>
          <div class="dy-go"><a class="pf-btn pr-go" href="${esc(runUrl(X.id))}&amp;mode=practice" data-daily-go>${rec.done ? "해설 다시 보기" : "풀기 · 바로 채점"}${ICON.go}</a>
          <a class="me-chip" href="${esc(runUrl(X.id))}">실전처럼 풀고 한꺼번에 채점</a></div></section>`;
        h += `<ol class="dy-items" aria-label="오늘의 문항">${rows}</ol>`;
        const miss = (X.practice.missing || []).map((k) => (PC.DAILY_MIXES[ex] || []).find((s) => s.k === k)).filter(Boolean).map((s) => s.name);
        if (miss.length) h += `<p class="pf-hint dy-warn" data-missing="${miss.length}">'안 푼 회차 빼기'를 켜 두어서 ${esc(miss.join("·"))}은 빼고 ${ids.length}문항만 냈어요.</p>`;
        if (rebuilt) h += `<p class="pf-hint" data-rebuilt>이날 세트는 보관함(최근 12개)에서 빠져서 다시 만들었어요. 그날 푼 문항과 다를 수 있어요.</p>`;
        h += X.practice.spoiler ? `<p class="pf-hint dy-warn" data-spoiler="${X.practice.spoiler}">아직 안 푼 회차 문항 <b>${X.practice.spoiler}</b>개가 섞였어요. 모의고사를 실전용으로 아끼려면 아래 '안 푼 회차 빼기'를 켜세요. 오늘 세트를 아직 풀기 전이면 바로 바뀌고, 이미 풀기 시작했으면 내일 세트부터 적용돼요.</p>`
          : `<p class="pf-hint" data-spoiler="0">이미 푼 회차의 문항에서만 골랐어요. 아직 안 푼 회차는 실전용으로 남겨 둬요.</p>`;
        // 문항 풀과 반복 주기
        if (slots.length) {
          const cyc = slots.filter((s) => !s.fresh);
          h += `<section class="pf-sec dy-pool" aria-labelledby="dy-pool-h"><div class="pf-sec-h"><h2 id="dy-pool-h">문항 풀과 반복 주기</h2><span>${level} · 모의고사 ${B.exams[ex].tests.length}회분</span></div>
            <ul class="dy-poolrows">${slots.map((s) => `<li data-pool="${esc(s.k)}"><b lang="ja">${esc(s.name)}</b><span>새 문항 <b>${Math.max(0, s.fresh - (s.ids || []).length)}</b> 남음 / 고를 수 있는 ${s.pool}문항${s.pool < s.all ? ` <small>(전체 ${s.all} · 안 푼 회차 제외)</small>` : ""}</span>${s.fresh ? "" : `<em>다시 나오는 중</em>`}</li>`).join("")}</ul>
            <p class="pf-hint" data-cycle="${cyc.length}">${level} 문항은 모의고사 ${B.exams[ex].tests.length}회분뿐이라 금방 한 바퀴 돌아요(★·短文은 하루 한 문항이면 약 열흘). 새 문항을 다 쓰면 가장 오래전에 낸 문항부터 다시 나와요. 다시 나온 문항은 답을 기억해서 맞히기 쉬우니, 해설의 근거를 스스로 설명할 수 있는지 확인하는 복습으로 쓰세요.${cyc.length ? ` 오늘은 <b lang="ja">${esc(cyc.map((s) => s.name).join("·"))}</b>이 다시 나온 문항이에요.` : ""}</p></section>`;
        }
      }
      h += `<section class="pf-sec dy-set"><div class="pf-sec-h"><h2>스포일러 방지</h2><span>이 브라우저 기록 기준</span></div>
        <label class="dy-toggle"><input type="checkbox" data-strict${log.strict ? " checked" : ""}> <span><b>안 푼 회차 빼기</b><small>켜면 ${level} 모의고사에서 이미 푼 회차·영역의 문항만 나와요. 끄면 모자란 영역을 아직 안 푼 회차 가운데 마지막 회차에서 채워요.</small></span></label>
        <p class="pf-hint">푼 회차: ${takenTests.length ? takenTests.map((x) => `${esc(tname(x.t))}(<span lang="ja">${x.secs.map((s) => esc(SECN[s] || s)).join("·")}</span>)`).join(", ") : "아직 없어요"}</p></section>`;
      const days = [];
      for (let i = 13; i >= 0; i--) { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - i); days.push(ymdOf(d)); }
      h += `<section class="pf-sec"><div class="pf-sec-h"><h2>지난 14일</h2><span>점 하나가 하루</span></div><ol class="dy-cal">${days.map((k) => {
        const r = log.days[k] || {}, [, m, d] = k.split("-");
        const cls = r.done ? "done" : r.id ? "open" : "";
        const lab = `${+m}월 ${+d}일 ${r.done ? `${r.c}/${r.n} 맞힘` : r.id ? "열었지만 다 풀지 않음" : "풀지 않음"}`;
        return `<li class="${cls}${k === day ? " cur" : ""}"><a href="?level=${level}&amp;day=${k}" aria-label="${esc(lab)}" title="${esc(lab)}"><i aria-hidden="true"></i><small>${+d}</small></a></li>`;
      }).join("")}</ol>
      <p class="pf-hint">지난 날짜를 누르면 그날 세트를 다시 볼 수 있어요. 맞춤 모의고사 보관함에는 최근 12개까지만 남아요. ${day !== today ? `<a href="?level=${level}">오늘로 돌아가기</a>` : ""}</p></section>`;
      h += `<p class="pf-hint dy-more"><a href="${esc(href("jlpt/plan.html"))}">학습 플랜</a> · <a href="${esc(href("jlpt/score.html"))}">점수 계산기</a> · <a href="${esc(href(`practice/?exam=${ex}`))}">맞춤 모의고사</a> · <a href="${esc(href(`teps/voca.html#/k/jlpt-${level.toLowerCase()}`))}">어휘 카드</a></p>`;
      el.innerHTML = h;
    };
    el.addEventListener("change", (ev) => {
      const cb = ev.target.closest("[data-strict]");
      if (!cb) return;
      const log = dailyLog(ex);
      log.strict = cb.checked;
      const r = log.days[day], id = dailyId(day, ex);
      const prac = read(`mocklab-exam-practice-practice-${id}`), run = read(`mocklab-exam-practice-run-${id}`);
      const touched = (r && r.done) || (prac && prac.checked && prac.checked.length) || (run && run.phase && run.phase !== "intro");
      if (!touched) {
        delete log.days[day];
        const box = read(PC.KEYS.tests);
        if (box && box.tests && box.tests[id]) { delete box.tests[id]; write(PC.KEYS.tests, box); }
      }
      saveDailyLog(log, ex);
      draw().catch(fail);
    });
    const fail = () => { el.innerHTML = `<div class="me-empty"><p>문항 은행을 불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.</p></div>`; };
    draw().catch(fail);
  }

  /* ---------- 내 학습(me.html) 조각: 유형별 실력 요약 ---------- */
  function mountMe(el) {
    if (!el) return;
    loadBank().then((B) => {
      const c = context(B);
      const href = (p) => ROOT + p;
      const weak = PC.weakTags(c.stats, null, { weakTags: 6 });
      const q = PC.queueSummary(B, c.states, c.now);
      let h = `<div class="pf-sec-h"><h2>유형별 실력</h2><span>맞춤 모의고사 · 추정 정답률 낮은 순</span></div>`;
      if (!weak.length) h += `<p class="pf-hint">유형별로 보려면 문항별 기록이 3문항 이상 있는 유형이 필요해요. <a href="${esc(href("practice/"))}">맞춤 모의고사</a>의 진단 테스트로 시작해 보세요.</p>`;
      else {
        h += `<ul class="me-weak pr-meweak">${weak.map((t) => { const p = Math.round(t.est * 100); return `<li><span class="tag">${esc(t.name)}<small>${esc(B.exams[t.ex].name)} · ${esc(PC.level(t).label)}</small></span><span class="me-bar" aria-hidden="true"><i style="width:${p}%"></i></span><b>${p}%</b><em>${t.c}/${t.n}</em></li>`; }).join("")}</ul>`;
        h += `<p class="pf-hint">복습할 오답 <b>${q.due}</b>문항 · 극복 <b>${q.overcome}</b>문항. 추정 정답률은 최근 기록에 무게를 두고 기록이 적은 유형은 평균 쪽으로 당겨 계산해요. <a href="${esc(href("practice/"))}">맞춤 모의고사로 약점 풀기</a></p>`;
      }
      el.innerHTML = h;
      el.hidden = false;
    }).catch(() => { el.hidden = true; });
  }

  window.MocklabPractice = { version: 1, root: ROOT, core: PC, loadBank, getStats, exportRecords, importRecords, generate, runnerOptions, renderPage, mountMe, storedTest,
    makeDaily, dailyLog, dailyStreak, DAILY_KEY, renderDaily, DAILY_EX, renderDailyJlpt };   // [daily-plan] [daily-jlpt]
  const app = document.getElementById("pr-app");
  if (app) renderPage(app);
  const dy = document.getElementById("pr-daily");   // [daily-plan]
  if (dy) renderDaily(dy);
  const dj = document.getElementById("pr-daily-jlpt");   // [daily-jlpt]
  if (dj) renderDailyJlpt(dj);
})();
