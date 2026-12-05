/* 모의고사랩 TEPS 점수 규칙 (공용) — 실행기(teps.js)·점수 계산기(teps/score.html)·결과 화면이 같은 함수를 쓴다.
 *  - 비공식 추정 규칙: 영역 정답률(난이도 가중) r → x = max(0, (r − 0.2) / 0.8) → 영역 점수 = round(만점 × x^0.95)
 *    (4지선다 찍기 몫 20%를 빼고 만점에 맞춰 늘린 값. 실제 TEPS는 IRT로 회차마다 환산한다)
 *  - 역산: 목표 총점 → 영역별 최소 정답 수 조합 (고르게 / 청해·독해 중심 / 어휘·문법 강세)
 *  - 목표 점수·시험일: localStorage "mocklab-teps-goal-v1" = {score, date:"YYYY-MM-DD", at}
 *  - 결과 화면 보강: 목표까지 영역별 부족분, 세부 능력(유형 묶음별 정답률 → 3단계), 공개 평균과 비교
 *  공개 API: window.TepsScore */
(function () {
  "use strict";
  const ORDER = ["L", "V", "G", "R"];
  const SEC = {
    L: { key: "listening", name: "청해", en: "Listening", max: 240, n: 40 },
    V: { key: "vocabulary", name: "어휘", en: "Vocabulary", max: 60, n: 30 },
    G: { key: "grammar", name: "문법", en: "Grammar", max: 60, n: 30 },
    R: { key: "reading", name: "독해", en: "Reading", max: 240, n: 35 },
  };
  const LV_W = { 1: 0.85, 2: 1, 3: 1.15 };
  const BANDS = [[526, "1+급", "원어민 수준"], [453, "1급", "원어민에 가까움"], [387, "2+급", "상급"], [327, "2급", "중상급"],
                 [268, "3+급", "중급"], [212, "3급", "중하급"], [163, "4+급", "초급"], [111, "4급", "초급"], [55, "5+급", "기초"], [0, "5급", "기초"]];
  // 등급 구간 설명 — 모의고사랩이 쓴 문장(공식 성적표 문구가 아님)
  const BAND_TEXT = {
    "1+급": "전문적인 글과 빠른 대화도 막힘없이 이해하는 최상위 구간이에요. 실수만 줄이면 돼요.",
    "1급": "학업·업무에 쓰는 영어를 대부분 정확하게 이해해요. 낯선 주제의 긴 지문도 무리 없이 읽어요.",
    "2+급": "전공 공부나 일상 업무를 영어로 해낼 수 있어요. 미묘한 뉘앙스나 함정 선택지에서 가끔 흔들려요.",
    "2급": "익숙한 주제라면 대화와 글을 대체로 이해해요. 대학원 입학·졸업 기준으로 자주 쓰이는 점수대예요.",
    "3+급": "일상 대화와 쉬운 글은 이해하지만, 긴 지문이나 빠른 담화에서는 놓치는 부분이 많아요.",
    "3급": "짧고 익숙한 대화와 글은 이해해요. 내용이 길거나 복잡해지면 핵심을 잡기 어려워요.",
    "4+급": "기초 어휘와 기본 문형은 알지만, 실제 시험의 진행 속도를 따라가기에는 아직 버거운 단계예요.",
    "4급": "짧고 쉬운 문장 위주로 이해해요. 자주 나오는 단어와 기본 문법부터 다지면 점수가 빨리 올라요.",
    "5+급": "기초를 쌓는 단계예요. 자주 나오는 단어를 익히고 짧은 대화를 듣는 연습을 꾸준히 해 보세요.",
    "5급": "기초를 쌓는 단계예요. 자주 나오는 단어를 익히고 짧은 대화를 듣는 연습을 꾸준히 해 보세요.",
  };
  const GOAL_KEY = "mocklab-teps-goal-v1";
  const PRESETS = [327, 387, 453, 526];
  // 공개 평균: TEPS관리위원회 TEPS Analysis(2026-10-24 시행 회차, 2026-11-06 확인). 표준편차·분포는 공개되지 않아 백분위는 내지 않는다
  const PUBLIC_AVG = { date: "2026-10-24", total: 335, L: 132, V: 35, G: 37, R: 132, url: "https://www.teps.or.kr/InfoBoard/TepsAnalysis" };
  const CONVERT_URL = "https://www.teps.or.kr/InfoBoard/ConversionTable";

  const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

  /* ---------- 점수 ---------- */
  // r: 0–1 (난이도 가중 정답률)
  function fromRatio(sec, r) {
    const x = Math.max(0, (r - 0.2) / 0.8);
    return Math.round(SEC[sec].max * Math.pow(x, 0.95));
  }
  // 맞힌 개수만 아는 경우(계산기): 난이도를 모르므로 가중치 1로 본다
  function fromCounts(sec, c, n) {
    n = n || SEC[sec].n;
    c = Math.max(0, Math.min(n, Math.round(+c || 0)));
    return fromRatio(sec, c / n);
  }
  // 문항 목록 [{level, ok}] → {c, n, s} — 실행기 채점(estimate-teps)과 같은 계산
  function scoreItems(sec, list) {
    let got = 0, tot = 0, c = 0;
    for (const it of list) {
      const w = LV_W[it.level] || 1;
      tot += w;
      if (it.ok) { got += w; c++; }
    }
    return { c, n: list.length, s: tot ? fromRatio(sec, got / tot) : 0 };
  }
  const band = (total) => BANDS.find((b) => total >= b[0]);
  const nextBand = (total) => { const up = BANDS.filter((b) => b[0] > total); return up.length ? up[up.length - 1] : null; };
  // counts {L,V,G,R} → {secs:{L:{c,n,s}}, total, band}
  function fromCountsAll(counts, ns) {
    const out = { secs: {}, total: 0 };
    for (const s of ORDER) {
      const n = (ns && ns[s]) || SEC[s].n;
      const c = Math.max(0, Math.min(n, Math.round(+counts[s] || 0)));
      const sc = fromCounts(s, c, n);
      out.secs[s] = { c, n, s: sc };
      out.total += sc;
    }
    out.band = band(out.total);
    return out;
  }
  // 같은 개수를 맞혀도 어떤 문항(난이도)을 맞혔는지에 따라 달라지는 범위 — levels: 그 영역 문항들의 level 배열
  function rangeFor(sec, levels, c) {
    const lv = levels.slice().sort((a, b) => (LV_W[a] || 1) - (LV_W[b] || 1));
    c = Math.max(0, Math.min(lv.length, c));
    const mk = (ok) => lv.map((l, i) => ({ level: l, ok: ok(i) }));
    return { min: scoreItems(sec, mk((i) => i < c)).s, max: scoreItems(sec, mk((i) => i >= lv.length - c)).s };
  }

  /* ---------- 역산: 목표 총점 → 영역별 최소 정답 수 ---------- */
  const scoreOf = (cs, ns) => ORDER.reduce((a, s) => a + fromCounts(s, cs[s], ns[s]), 0);
  // fixed 영역은 정해진 개수, free 영역은 같은 정답률로 올리다가, 목표를 넘으면 정답률이 높은 영역부터 하나씩 덜어 낸다
  function fill(T, fixed, free, ns) {
    for (let k = 0; k <= 1000; k++) {
      const cs = Object.assign({}, fixed);
      for (const s of free) cs[s] = Math.min(ns[s], Math.ceil((k / 1000) * ns[s] - 1e-9));
      if (scoreOf(cs, ns) >= T) {
        // 먼저 free 영역에서, 그다음 fixed 영역에서 덜어 낸다 → 어느 영역에서 한 문항만 빼도 목표 아래로 떨어지는 조합(최소)
        // fixed 영역은 찍어서 맞힐 몫(20%) 아래로는 덜지 않는다 (그 아래는 점수가 0이라 의미가 없다)
        for (const [pool, floor] of [[free, () => 0], [ORDER.filter((s) => !free.includes(s)), (s) => Math.ceil(0.2 * ns[s])]]) {
          for (;;) {
            const cand = pool.filter((s) => cs[s] > floor(s) && scoreOf(Object.assign({}, cs, { [s]: cs[s] - 1 }), ns) >= T)
              .sort((a, b) => cs[b] / ns[b] - cs[a] / ns[a]);
            if (!cand.length) break;
            cs[cand[0]]--;
          }
        }
        return cs;
      }
    }
    return null;
  }
  // 목표 T(0–600) → [{id, label, desc, cs:{L,V,G,R}, secs, total, correct}]
  function combos(T, ns) {
    ns = Object.assign({}, ...ORDER.map((s) => ({ [s]: SEC[s].n })), ns || {});
    T = Math.max(0, Math.min(600, Math.round(+T || 0)));
    const out = [];
    const add = (id, label, desc, cs) => {
      if (!cs) return;
      if (out.some((o) => ORDER.every((s) => o.cs[s] === cs[s]))) return;
      const r = fromCountsAll(cs, ns);
      out.push({ id, label, desc, cs, secs: r.secs, total: r.total, correct: ORDER.reduce((a, s) => a + cs[s], 0) });
    };
    const bal = fill(T, {}, ORDER, ns);
    add("even", "고르게", "네 영역의 정답률이 비슷한 경우", bal);
    if (bal) {
      const p = Math.max(...ORDER.map((s) => bal[s] / ns[s]));
      const one = (s, d) => Math.max(Math.ceil(0.2 * ns[s]), Math.min(ns[s], Math.round((p + d) * ns[s])));
      const vg = (d) => ({ V: one("V", d), G: one("G", d) });
      add("lr", "청해·독해 중심", "어휘·문법을 조금 덜 맞히고 청해·독해로 채우는 경우", fill(T, vg(-0.15), ["L", "R"], ns));
      add("vg", "어휘·문법 강세", "어휘·문법을 더 맞히고 청해·독해 부담을 줄이는 경우", fill(T, vg(0.12), ["L", "R"], ns));
    }
    return out;
  }
  // 한 영역만 더 맞혀서 total을 goal까지 올리려면 몇 문항이 더 필요한가 (영역별, 불가능하면 null)
  function moreToReach(counts, goal, ns) {
    ns = Object.assign({}, ...ORDER.map((s) => ({ [s]: SEC[s].n })), ns || {});
    const out = {};
    for (const s of ORDER) {
      out[s] = null;
      for (let c = counts[s]; c <= ns[s]; c++) if (scoreOf(Object.assign({}, counts, { [s]: c }), ns) >= goal) { out[s] = c - counts[s]; break; }
    }
    return out;
  }

  /* ---------- 목표 점수 ---------- */
  function getGoal() {
    try {
      const g = JSON.parse(localStorage.getItem(GOAL_KEY));
      if (!g || !(g.score >= 1 && g.score <= 600)) return null;
      return { score: Math.round(g.score), date: /^\d{4}-\d{2}-\d{2}$/.test(g.date || "") ? g.date : "", at: g.at || 0 };
    } catch (e) { return null; }
  }
  function setGoal(score, date) {
    const g = { score: Math.max(1, Math.min(600, Math.round(+score || 0))), date: /^\d{4}-\d{2}-\d{2}$/.test(date || "") ? date : "", at: Date.now() };
    try { localStorage.setItem(GOAL_KEY, JSON.stringify(g)); } catch (e) { return null; }
    return g;
  }
  function clearGoal() { try { localStorage.removeItem(GOAL_KEY); } catch (e) {} }
  // 시험일까지 남은 날 (오늘 = 0, 지난 날짜는 음수)
  function dday(date, now) {
    if (!date) return null;
    const [y, m, d] = date.split("-").map(Number);
    const t = new Date(y, m - 1, d), n = new Date(now || Date.now());
    const today = new Date(n.getFullYear(), n.getMonth(), n.getDate());
    return Math.round((t - today) / 86400e3);
  }
  const ddayText = (k) => (k == null ? "" : k > 0 ? `D-${k}` : k === 0 ? "D-day" : `시험일 ${-k}일 지남`);

  /* ---------- 세부 능력 (유형 묶음) ---------- */
  // 문항(영역·파트·유형) → 묶음 id. 묶음 이름은 모의고사랩이 붙인 것
  const SKILLS = {
    L: [["conv", "짧은 대화 응답", "Part 1–2"], ["main", "주제·요지 파악"], ["detail", "세부 정보 듣기"], ["infer", "추론"]],
    V: [["spoken", "대화 속 표현", "Part 1"], ["written", "문장 속 어휘", "Part 2"]],
    G: [["dialog", "대화 속 문법", "Part 1"], ["sentence", "문장 속 문법", "Part 2"], ["error", "틀린 곳 찾기", "Part 3"]],
    R: [["logic", "빈칸·흐름", "Part 1–2"], ["main", "주제·요지 파악"], ["detail", "세부 내용 확인"], ["infer", "추론"]],
  };
  function skillOf(sec, part, type) {
    type = String(type || "");
    if (sec === "L") return part <= 2 ? "conv" : /주제/.test(type) ? "main" : /추론/.test(type) ? "infer" : "detail";
    if (sec === "V") return part === 1 ? "spoken" : "written";
    if (sec === "G") return part === 1 ? "dialog" : part === 2 ? "sentence" : "error";
    return part <= 2 ? "logic" : /주제/.test(type) ? "main" : /추론/.test(type) ? "infer" : "detail";
  }
  // 정답률 → 3단계 (모의고사랩 표시, 공식 성적표의 판정이 아님)
  const LEVELS = [[0.8, "strong", "강점"], [0.55, "mid", "보통"], [0, "weak", "보강 필요"]];
  const levelOf = (p) => LEVELS.find((l) => p >= l[0]);
  // rows: [{sec, part, type, ok}] → {L:[{id,name,sub,c,n,p,level}]}
  function skills(rows) {
    const out = {};
    for (const s of ORDER) {
      const acc = Object.fromEntries(SKILLS[s].map(([id, name, sub]) => [id, { id, name, sub: sub || "", c: 0, n: 0 }]));
      for (const r of rows) if (r.sec === s) { const b = acc[skillOf(s, r.part, r.type)]; b.n++; if (r.ok) b.c++; }
      out[s] = Object.values(acc).filter((b) => b.n).map((b) => { const p = b.c / b.n; const l = levelOf(p); return Object.assign(b, { p, level: l[1], levelName: l[2] }); });
    }
    return out;
  }

  /* ---------- 결과 화면 보강 ---------- */
  // o: {secs:{L:{c,n,s}}, total, rows:[{sec,part,type,ok}]}
  function goalHTML(o, goal) {
    if (!goal) {
      return `<section class="ts-panel ts-goalbox" aria-labelledby="ts-gh"><h3 id="ts-gh">목표 점수</h3>
        <p class="ts-muted">목표 점수를 정해 두면 여기에 영역별로 몇 문항을 더 맞혀야 하는지 보여 드려요.</p>
        <a class="tp-btn sm" href="score.html#goal">목표 점수 정하기</a></section>`;
    }
    const ns = Object.fromEntries(ORDER.map((s) => [s, o.secs[s].n]));
    const plan = combos(goal.score, ns)[0];
    const gap = goal.score - o.total;
    const dd = dday(goal.date);
    const head = gap > 0 ? `목표 <b>${goal.score}</b>점까지 <b class="down">${gap}</b>점 남았어요` : gap === 0 ? `목표 <b>${goal.score}</b>점을 달성했어요` : `목표 <b>${goal.score}</b>점보다 <b class="up">${-gap}</b>점 높아요`;
    const rows = ORDER.map((s) => {
      const me = o.secs[s], need = plan ? plan.cs[s] : me.n, more = Math.max(0, need - me.c);
      const p = Math.min(100, (me.c / me.n) * 100), q = (need / me.n) * 100;
      return `<div class="ts-grow" style="--c:var(--lab-sec-${s.toLowerCase()})"><span class="ts-gn">${SEC[s].name}</span>
        <span class="ts-gbar" role="img" aria-label="${SEC[s].name} ${me.c}문항 맞힘, 목표 기준 ${need}문항"><i style="width:${p}%"></i><em style="left:${q}%"></em></span>
        <span class="ts-gv">${me.c}<small>/${need}</small></span><span class="ts-gm ${more ? "" : "ok"}">${more ? `+${more}문항` : "충분"}</span></div>`;
    }).join("");
    const one = gap > 0 ? moreToReach(Object.fromEntries(ORDER.map((s) => [s, o.secs[s].c])), goal.score, ns) : null;
    const oneTxt = one ? ORDER.filter((s) => one[s] != null).map((s) => `${SEC[s].name} +${one[s]}`).join(" · ") : "";
    return `<section class="ts-panel ts-goalbox" aria-labelledby="ts-gh"><h3 id="ts-gh">목표까지 <small>${goal.date ? esc(ddayText(dd)) + " · " : ""}<a href="score.html#goal">바꾸기</a></small></h3>
      <p class="ts-gsum">${head}</p>
      <div class="ts-ghead" aria-hidden="true"><span></span><span>눈금 = 네 영역 정답률이 같을 때 필요한 정답 수</span><span>맞힘/필요</span><span></span></div>
      <div class="ts-grows">${rows}</div>
      ${oneTxt ? `<p class="ts-muted">한 영역의 정답 수만 늘려 목표에 도달하려면: ${oneTxt}문항${ORDER.some((s) => one[s] == null) ? " (표시되지 않은 영역은 그 영역만 늘려서는 목표에 닿지 않아요)" : ""}</p>` : ""}</section>`;
  }
  function skillsHTML(rows) {
    const sk = skills(rows);
    const col = ORDER.map((s) => `<div class="ts-skc" style="--c:var(--lab-sec-${s.toLowerCase()})"><h4>${SEC[s].name}</h4><ul>${sk[s].map((b) =>
      `<li><span class="ts-skn">${esc(b.name)}${b.n < 4 ? `<small>문항 ${b.n}개라 참고만</small>` : ""}</span><span class="ts-lv ${b.level}">${b.levelName}</span><span class="ts-skp">${b.c}/${b.n}</span></li>`).join("")}</ul></div>`).join("");
    return `<section class="ts-panel" aria-labelledby="ts-kh"><h3 id="ts-kh">세부 능력 <small>문항 유형별 정답률 · 80% 이상 강점, 55% 미만 보강 필요</small></h3>
      <div class="ts-skills">${col}</div></section>`;
  }
  function avgHTML(o) {
    const A = PUBLIC_AVG;
    const d = (x) => (x > 0 ? `<b class="up">+${x}</b>` : x < 0 ? `<b class="down">${x}</b>` : "<b>±0</b>");
    const cells = [["총점", o.total, A.total], ...ORDER.map((s) => [SEC[s].name, o.secs[s].s, A[s]])]
      .map(([n, me, av]) => `<div><span>${n}</span><span class="ts-avv">${av}</span>${d(me - av)}</div>`).join("");
    return `<section class="ts-panel" aria-labelledby="ts-ah"><h3 id="ts-ah">공개 평균과 비교 <small>참고 · 비공식</small></h3>
      <div class="ts-avg">${cells}</div>
      <p class="ts-foot">비교에 쓴 평균은 TEPS관리위원회가 공개한 ${A.date} 시행 시험의 응시자 평균 점수예요<sup>1</sup>. 공개 자료에 점수 분포가 없어 백분위(상위 몇 %)는 계산하지 않아요. 이 모의고사의 추정 점수와 실제 시험 점수는 같은 잣대가 아니니 대략적인 수준을 가늠하는 참고로만 봐 주세요.<br>
      <sup>1</sup> <a href="${A.url}" target="_blank" rel="noopener">teps.or.kr · TEPS Analysis</a></p></section>`;
  }
  function reportHTML(o) {
    return `<div class="ts-report">${goalHTML(o, getGoal())}${o.rows && o.rows.length ? skillsHTML(o.rows) : ""}${avgHTML(o)}</div>`;
  }

  window.TepsScore = {
    ORDER, SEC, LV_W, BANDS, BAND_TEXT, PRESETS, PUBLIC_AVG, CONVERT_URL, GOAL_KEY, SKILLS, LEVELS,
    fromRatio, fromCounts, fromCountsAll, scoreItems, rangeFor, band, nextBand,
    combos, moreToReach, getGoal, setGoal, clearGoal, dday, ddayText, skillOf, skills, reportHTML, goalHTML,
  };
})();
