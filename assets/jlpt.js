/* 모의고사랩 JLPT(日本語能力試験) 플러그인 — 범용 실행기(exam-core.js) + eju.js(듣기 연속 재생·일본어 문제지·사전 팝업) 위에 얹는다.
   - 문항 유형 star : 文の組み立て(★) — 빈칸 4개 중 ★ 자리에 들어갈 조각 고르기, 해설에 완성 문장
   - 표시 규칙      : 문제문·지문의 [[밑줄]] → <u>, {{50}} → 번호 빈칸 상자 (문항 데이터는 글 그대로)
   - 채점 규칙 jlpt : 득점 구분(言語知識·読解·聴解 각 0–60)별 비공식 비례 환산 + 공식 합격 기준(총점·구분별 기준점 19) 판정
                      + [jlpt-score] 찍기 보정 추정(extra.adj·adjTotal·adjPass — 기존 est·estTotal·pass는 그대로)
   - [review-tools] 선택지 지우기·문항별 시간(코치)·틀린 이유를 범용 실행기(ExamCore.defineReview)에 JLPT 설정으로 켠다
   형식 설명: content/exams/ITEM_SCHEMA.md 'JLPT 확장' 절 · 공식 형식 출처: content/jlpt/SOURCES.md */

/* ======================================================================
   [jlpt-score] 순수부 JlptScore — 점수 계산기(jlpt/score.html)·학습 플랜·매일 JLPT·실행기 공용. ExamCore 없이도 쓴다(node 점검 포함).
   - 찍기 보정 추정(비공식): 구분 정답률 r, 찍어서 맞힐 몫 g(4지 1/4, 即時応答 3지 1/3의 평균)
       x = max(0, (r − g) / (1 − g)) → 구분 점수 = round(60 · x^0.9)
     단순 비례(정답률 × 60)는 4지를 모두 찍어도 15/60이 나와 기준점 19에 거의 닿는다 → 보정 추정을 함께 보여 준다.
     실제 JLPT 점수는 항목반응이론으로 맞춘 척도 점수(尺度得点)라 어느 쪽도 공식 환산이 아니다.
   - 역산: 목표 총점 → 구분별 최소 정답 수(보정 추정 기준, 기준점 19 이상 포함)
   - 목표·시험일: localStorage "mocklab-jlpt-goal-v1" = {level:"N1"|"N2", score, date:"YYYY-MM-DD", at}
   - 대문별 목표 시간(우리 기준): 레슨 jlpt-plan-session1 「1교시 시간 예산」 표와 같은 값(tmp/jlpt_features/check_review_jlpt.py가 비교)
   ====================================================================== */
(function (root, factory) {
  const core = factory();
  if (typeof module === "object" && module.exports) module.exports = core;
  else root.JlptScore = core;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const DIVS = [
    { id: "V", name: "言語知識（文字・語彙・文法）", short: "言語知識", ko: "언어지식", max: 60 },
    { id: "R", name: "読解", short: "読解", ko: "독해", max: 60 },
    { id: "L", name: "聴解", short: "聴解", ko: "청해", max: 60 },
  ];
  // 문항 수·선택지 수는 이 사이트 모의고사(공식 小問数 目安)와 같다. g = 찍기 정답 기대 비율
  const LEVELS = {
    N1: { id: "N1", exam: "jlptn1", pass: 100, min: 19, minutes: { A: 110, L: 55 }, n: { V: 45, R: 26, L: 30 },
      g: { V: 0.25, R: 0.25, L: (19 / 4 + 11 / 3) / 30 }, presets: [[100, "합격점"], [120, "여유 합격"], [140, "고득점"]] },
    N2: { id: "N2", exam: "jlptn2", pass: 90, min: 19, minutes: { A: 105, L: 50 }, n: { V: 54, R: 21, L: 32 },
      g: { V: 0.25, R: 0.25, L: (20 / 4 + 12 / 3) / 32 }, presets: [[90, "합격점"], [110, "여유 합격"], [130, "고득점"]] },
  };
  // 2026년 시험일 (jlpt.jp FAQ, content/jlpt/SOURCES.md 5절). 그 뒤 일정은 확인 전이라 적지 않는다
  const DATES = [{ date: "2026-07-05", label: "2026년 제1회 (7월 5일)" }, { date: "2026-12-06", label: "2026년 제2회 (12월 6일)" },
    { date: "2027-07-04", label: "2027년 제1회 (7월 4일 예정)" }, { date: "2027-12-05", label: "2027년 제2회 (12월 5일 예정)" }];   // 매년 7·12월 첫째 일요일 — 공식 발표 뒤 확인
  const GOAL_KEY = "mocklab-jlpt-goal-v1";
  const POW = 0.9;

  /* ---------- 점수 ---------- */
  const linear = (c, n, max) => (n ? Math.round((c / n) * (max || 60)) : 0);
  function adjust(c, n, g, max) {
    if (!n) return 0;
    g = g == null ? 0.25 : g;
    const r = Math.max(0, Math.min(1, c / n));
    const x = Math.max(0, (r - g) / (1 - g));
    return Math.round((max || 60) * Math.pow(x, POW));
  }
  // 문항 목록 → 찍기 몫 g (선택지 수 k의 1/k 평균)
  function chanceOf(items) {
    if (!items.length) return 0.25;
    return items.reduce((a, it) => a + 1 / Math.max(2, ((it.options || []).length || 4)), 0) / items.length;
  }
  // 공식 합격 기준: 총점 ≥ pass 그리고 모든 구분 ≥ min
  function judge(sc, pass, min) {
    const total = DIVS.reduce((a, d) => a + (sc[d.id] || 0), 0);
    const low = DIVS.filter((d) => (sc[d.id] || 0) < min).map((d) => d.id);
    return { total, low, pass: total >= pass && !low.length, short: Math.max(0, pass - total) };
  }
  // counts {V,R,L} → {lin:{…}, adj:{…}, linJ, adjJ}
  function evaluate(level, counts, ns) {
    const L = LEVELS[level] || LEVELS.N2;
    ns = Object.assign({}, L.n, ns || {});
    const lin = {}, adj = {};
    for (const d of DIVS) {
      const n = ns[d.id], c = Math.max(0, Math.min(n, Math.round(+counts[d.id] || 0)));
      lin[d.id] = linear(c, n); adj[d.id] = adjust(c, n, L.g[d.id]);
    }
    return { lin, adj, linJ: judge(lin, L.pass, L.min), adjJ: judge(adj, L.pass, L.min), ns };
  }
  // 보정 추정으로 구분 점수 s 이상이 되는 최소 정답 수
  function needFor(level, div, s, n) {
    const L = LEVELS[level] || LEVELS.N2;
    n = n || L.n[div];
    for (let c = 0; c <= n; c++) if (adjust(c, n, L.g[div]) >= s) return c;
    return null;
  }

  /* ---------- 역산: 목표 총점 → 구분별 최소 정답 수 (보정 추정 기준) ----------
     모든 구분은 기준점(min)을 넘겨야 하므로 바닥 = needFor(min). 그 위에서 free 구분을 같은 정답률로 올리고, 목표를 넘으면 덜어 낸다 */
  function fill(level, T, fixed, free, ns) {
    const L = LEVELS[level];
    const ids = DIVS.map((d) => d.id);
    const floor = Object.fromEntries(ids.map((id) => [id, needFor(level, id, L.min, ns[id])]));
    const score = (cs) => ids.reduce((a, id) => a + adjust(cs[id], ns[id], L.g[id]), 0);
    for (let k = 0; k <= 1000; k++) {
      const cs = {};
      for (const id of ids) cs[id] = Math.max(floor[id], fixed[id] != null && !free.includes(id) ? fixed[id] : 0);
      for (const id of free) cs[id] = Math.max(floor[id], Math.min(ns[id], Math.ceil((k / 1000) * ns[id] - 1e-9)));
      if (score(cs) >= T) {
        for (const pool of [free, ids.filter((x) => !free.includes(x))]) {
          for (;;) {
            const cand = pool.filter((id) => cs[id] > floor[id] && score(Object.assign({}, cs, { [id]: cs[id] - 1 })) >= T)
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
  // 목표 T(0–180) → [{id, label, desc, cs:{V,R,L}, adj:{…}, total, correct}]
  function combos(level, T, ns) {
    const L = LEVELS[level] || LEVELS.N2;
    ns = Object.assign({}, L.n, ns || {});
    T = Math.max(L.pass, Math.min(180, Math.round(+T || 0)));
    const ids = DIVS.map((d) => d.id), out = [];
    const add = (id, label, desc, cs) => {
      if (!cs || out.some((o) => ids.every((x) => o.cs[x] === cs[x]))) return;
      const adj = Object.fromEntries(ids.map((x) => [x, adjust(cs[x], ns[x], L.g[x])]));
      out.push({ id, label, desc, cs, adj, total: ids.reduce((a, x) => a + adj[x], 0), correct: ids.reduce((a, x) => a + cs[x], 0) });
    };
    const bal = fill(L.id, T, {}, ids, ns);
    add("even", "고르게", "세 구분의 정답률이 비슷한 경우", bal);
    if (bal) {
      const p = Math.max(...ids.map((x) => bal[x] / ns[x]));
      const at = (x, d) => Math.min(ns[x], Math.max(0, Math.round((p + d) * ns[x])));
      add("vr", "言語知識·読解 강세", "글로 푸는 두 구분을 더 맞히고 聴解 부담을 줄이는 경우", fill(L.id, T, { V: at("V", 0.12), R: at("R", 0.12) }, ["L"], ns));
      add("l", "聴解 강세", "聴解를 더 맞히고 言語知識·読解 부담을 줄이는 경우", fill(L.id, T, { L: at("L", 0.12) }, ["V", "R"], ns));
    }
    return out;
  }
  // 한 구분만 더 맞혀서 보정 추정 총점을 goal까지(그리고 기준점까지) 올리려면 몇 문항 더 (불가능하면 null)
  function moreToReach(level, counts, goal, ns) {
    const L = LEVELS[level] || LEVELS.N2;
    ns = Object.assign({}, L.n, ns || {});
    const out = {};
    for (const d of DIVS) {
      out[d.id] = null;
      for (let c = counts[d.id]; c <= ns[d.id]; c++) {
        const e = evaluate(L.id, Object.assign({}, counts, { [d.id]: c }), ns);
        if (e.adjJ.total >= goal && !e.adjJ.low.length) { out[d.id] = c - counts[d.id]; break; }
      }
    }
    return out;
  }

  /* ---------- 목표·시험일 ---------- */
  const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || "");
  function getGoal() {
    try {
      const g = JSON.parse(localStorage.getItem(GOAL_KEY));
      if (!g || !LEVELS[g.level] || !(g.score >= 1 && g.score <= 180)) return null;
      return { level: g.level, score: Math.round(g.score), date: isDate(g.date) ? g.date : "", at: +g.at || 0 };
    } catch (e) { return null; }
  }
  function setGoal(level, score, date) {
    if (!LEVELS[level]) return null;
    const g = { level, score: Math.max(1, Math.min(180, Math.round(+score || 0))), date: isDate(date) ? date : "", at: Date.now() };
    try { localStorage.setItem(GOAL_KEY, JSON.stringify(g)); } catch (e) { return null; }
    return g;
  }
  function clearGoal() { try { localStorage.removeItem(GOAL_KEY); } catch (e) {} }
  const ymd = (t) => { const d = new Date(t); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  function dday(date, now) {
    if (!isDate(date)) return null;
    const [y, m, d] = date.split("-").map(Number);
    const n = new Date(now || Date.now());
    return Math.round((new Date(y, m - 1, d) - new Date(n.getFullYear(), n.getMonth(), n.getDate())) / 86400e3);
  }
  const ddayText = (k) => (k == null ? "" : k > 0 ? `D-${k}` : k === 0 ? "D-day" : `시험일 ${-k}일 지남`);
  const nextDate = (now) => { const t = ymd(now || Date.now()); return DATES.find((x) => x.date >= t) || null; };

  /* ---------- 대문별 목표 시간(우리 기준) ----------
     레슨 jlpt-plan-session1 「1교시 시간 예산」 표: 숫자 = 문항당 초, [분, 문항 수] = 大問 전체 분(문항당 = 분×60/문항 수)
     聴解는 음성에 맞춰 진행하므로 목표 시간이 없다(코치 끔) */
  const PACE = {
    N1: { "漢字読み": 15, "文脈規定": 25, "言い換え類義": 20, "用法": 35, "文法形式の判断": 35, "文の組み立て": 60, "文章の文法": [5, 5],
      "内容理解（短文）": [10, 4], "内容理解（中文）": [21, 9], "内容理解（長文）": [11, 4], "統合理解": [8, 3], "主張理解（長文）": [11, 4], "情報検索": [7, 2] },
    N2: { "漢字読み": 15, "表記": 15, "語形成": 15, "文脈規定": 20, "言い換え類義": 20, "用法": 30, "文法形式の判断": 30, "文の組み立て": 60, "文章の文法": [5, 5],
      "内容理解（短文）": [12, 5], "内容理解（中文）": [18, 9], "統合理解": [7, 2], "主張理解（長文）": [10, 3], "情報検索": [7, 2] },
  };
  const PACE_LESSON = "jlpt-plan-session1";
  function paceOf(level, tag) {
    const v = (PACE[level] || {})[tag];
    return v == null ? 0 : Array.isArray(v) ? (v[0] * 60) / v[1] : v;
  }
  // 문항의 레벨: 시험 id(jlptn1)·문항 출처(src "jlptn1/r1/A/3")
  const levelOfItem = (it, X) => {
    const s = String((it && it.src) || (X && X.exam) || "");
    return /^jlptn1/.test(s) ? "N1" : /^jlptn2/.test(s) ? "N2" : (X && X.scoring && LEVELS[X.scoring.level] ? X.scoring.level : "");
  };

  /* ---------- 틀린 이유(오답 원인 태그) ---------- */
  const MOJI = ["漢字読み", "表記", "語形成", "文脈規定", "言い換え類義", "用法"], BUNPO = ["文法形式の判断", "文の組み立て", "文章の文法"];
  const GROUPS = [{ id: "moji", name: "文字・語彙" }, { id: "bunpo", name: "文法" }, { id: "R", name: "読解" }, { id: "L", name: "聴解" }];
  function groupOf(it) {
    const t = String((it && it.tag) || "");
    if (MOJI.includes(t)) return "moji";
    if (BUNPO.includes(t)) return "bunpo";
    if (it && it.div === "L") return "L";
    if (it && it.div === "R") return "R";
    return it && it.div === "V" ? "moji" : it && /^聴解|即時|課題|ポイント|概要/.test(t) ? "L" : "R";
  }
  const CAUSES = [
    { id: "kanji", label: "한자 읽기 모름", groups: "moji", tip: "틀린 한자어를 카드에 모아 읽기부터 소리 내어 확인해요." },
    { id: "vocab", label: "어휘 뜻 모름", groups: "moji bunpo R L", tip: "모르는 낱말은 사전에서 찾아 어휘 카드 복습함에 넣어 두세요." },
    { id: "form", label: "문형 접속·뜻 착각", groups: "bunpo", tip: "빈칸 앞 형태(명사·보통형·て형)부터 확인해요." },
    { id: "keigo", label: "경어·주어 방향", groups: "bunpo L", tip: "누가 하는 행동인지부터 정해요." },
    { id: "evidence", label: "지문 근거 못 찾음", groups: "R", tip: "질문을 먼저 읽고 근거 문장에 표시해 보세요." },
    { id: "hear", label: "못 알아들음", groups: "L", tip: "잘 안 들린 구간을 받아쓰며 다시 들어 보세요." },
    { id: "trap", label: "선택지 함정(과장·반대)", groups: "moji bunpo R L", tip: "오답 선택지가 왜 틀렸는지 한 줄로 적어 보세요." },
    { id: "time", label: "시간 부족", groups: "moji bunpo R", tip: "大問별 목표 시각을 정해 두고 풀어요." },
    { id: "guess", label: "찍음", groups: "moji bunpo R L", tip: "찍은 문항은 정답이어도 다시 풀어 보세요." },
    { id: "slip", label: "실수", groups: "moji bunpo R L", tip: "무엇을 놓쳤는지 메모해 두고 다음 풀이에서 확인해 보세요." },
  ];
  // 원인별 추천 레슨(content/jlpt/lessons id — 점검 스크립트가 모두 있는지 확인). slip은 레슨 대신 습관 안내
  const CAUSE_LESSONS = {
    moji: { kanji: ["jlpt-kanji-reading", "jlpt-kanji-onyomi-ko", "jlpt-kanji-kun"], vocab: ["jlpt-bunmyaku-kango", "jlpt-bunmyaku-wago", "jlpt-iikae"],
      trap: ["jlpt-youhou", "jlpt-iikae-phrase"], time: ["jlpt-plan-session1", "jlpt-wt-vocab"], guess: ["jlpt-wt-vocab", "jlpt-fukugo"] },
    bunpo: { vocab: ["jlpt-grammar-connect"], form: ["jlpt-grammar-connect", "jlpt-grammar-traps", "jlpt-star-order"], keigo: ["jlpt-keigo-voice"],
      trap: ["jlpt-grammar-traps", "jlpt-bunsho"], time: ["jlpt-plan-session1"], guess: ["jlpt-star-order", "jlpt-bunsho-end"] },
    R: { vocab: ["jlpt-r-signals"], evidence: ["jlpt-r-questions", "jlpt-r-mid-underline", "jlpt-r-signals"], trap: ["jlpt-r-claim", "jlpt-r-integrated", "jlpt-r-info"],
      time: ["jlpt-reading-time", "jlpt-plan-session1", "jlpt-wt-reading"], guess: ["jlpt-r-questions"] },
    L: { hear: ["jlpt-listening-dictation"], vocab: ["jlpt-listening-dictation"], keigo: ["jlpt-keigo-voice", "jlpt-listening-strategy"], trap: ["jlpt-listening-strategy"], guess: ["jlpt-listening-strategy"] },
  };

  return { DIVS, LEVELS, DATES, GOAL_KEY, POW, linear, adjust, chanceOf, judge, evaluate, needFor, combos, moreToReach,
    getGoal, setGoal, clearGoal, ymd, dday, ddayText, nextDate, PACE, PACE_LESSON, paceOf, levelOfItem, GROUPS, groupOf, CAUSES, CAUSE_LESSONS };
});

(function () {
  "use strict";
  if (typeof window === "undefined") return;
  const C = window.ExamCore;
  if (!C || C.__jlpt) return;
  C.__jlpt = 1;
  const esc = C.esc;

  /* ---------- 표시 규칙: [[밑줄]] · {{번호}} · {漢字|かんじ} 후리가나 ----------
     [furigana] {한자|히라가나} → <ruby>. 한자·히라가나만 받으므로(꺾쇠·따옴표·& 불가) 이스케이프한 HTML에 덧씌워도 안전.
     JLPT 문제지에서만 그린다(EJU·맞춤 일본어 문제지는 그대로). 근거: tmp/jlpt_real/FURIGANA_N2.md */
  const RUBY = /\{([㐀-鿿豈-﫿々〆ヶ]{1,12})\|([ぁ-ゖー]{1,24})\}/g;
  const unruby = (s) => String(s == null ? "" : s).replace(RUBY, "$1");
  const mark = (html) => String(html)
    .replace(RUBY, '<ruby class="jl-rb">$1<rp>(</rp><rt>$2</rt><rp>)</rp></ruby>')
    .replace(/\[\[(.+?)\]\]/g, '<u class="jl-u">$1</u>')
    .replace(/\{\{(\d{1,3})\}\}/g, '<span class="jl-box" aria-label="빈칸 $1">$1</span>');
  const markText = (s) => mark(esc(s || ""));
  const HAS = /\[\[|\{\{\d|\{[㐀-鿿豈-﫿々〆ヶ]{1,12}\|[ぁ-ゖー]{1,24}\}/;
  function decorate(root, jl) {
    const sel = "#app .tp-stem, #app .tp-doc, #app .tp-opt span, #app .tp-passage, #app .tp-script, #app .ex-src-text, #app .ex-src-title, #app .ex-src-sub, #app .ex-src-note"
      + (jl ? ", #app .tp-dir, #app .ex-src-table td, #app .ex-src-table th, #app .tp-exp" : "");   // [furigana] 聴解 지시문·情報検索 표·해설
    (root || document).querySelectorAll(sel).forEach((el) => {
      if (el.dataset.jl || !HAS.test(el.innerHTML)) return;
      if (el.closest("[data-jl]") && el.closest("[data-jl]") !== el) return;   // 바깥 칸(.tp-exp 등)에서 이미 그림
      el.innerHTML = mark(jl ? el.innerHTML : unruby(el.innerHTML)); el.dataset.jl = "1";
      // [furigana] .tp-dir는 flex(라벨 b + 글) — 루비마다 flex 칸이 되지 않게 라벨 뒤 글을 한 칸으로 묶는다
      if (el.classList.contains("tp-dir") && !el.querySelector(":scope > .jl-dirt")) {
        const span = document.createElement("span"); span.className = "jl-dirt";
        [...el.childNodes].filter((n) => !(n.nodeType === 1 && n.tagName === "B")).forEach((n) => span.appendChild(n));
        el.appendChild(span);
      }
    });
  }

  /* ---------- star: 文の組み立て ---------- */
  const SLOT = '<span class="jl-slot" aria-hidden="true"></span>';
  function starLine(it, fill) {
    const slots = [0, 1, 2, 3].map((i) => {
      const star = i === it.star;
      const txt = fill ? `<span class="jl-fill">${markText(it.options[it.order[i]])}</span>` : SLOT;
      return `<span class="jl-blank${star ? " star" : ""}">${txt}${star ? '<b class="jl-star" aria-label="별표 자리">★</b>' : ""}</span>`;
    }).join("");
    return `${markText(it.before)}${slots}${markText(it.after)}`;
  }
  C.defineType("star", {
    render(c) {
      const it = c.it;
      const stem = `<div class="tp-stem jl-sstem"><span class="tp-num">${esc(it.no != null ? it.no : it.n)}.</span><span class="jl-sline" lang="ja">${starLine(it, false)}</span></div>`;
      return { stem, opts: (it.options || []).map(esc) };
    },
    exp(it, picked, c) {
      const L = c.letters || "1234";
      const v = picked === undefined ? '<span class="bad">미응답</span>' : picked === it.a ? '<span class="ok">정답</span>' : `<span class="bad">오답 (${L[picked]})</span>`;
      const seq = it.order.map((k) => L[k]).join(" → ");
      return `<div class="tp-exp jl-exp">${v}<b>정답 (${L[it.a]})</b> — 올바른 순서 ${seq} (★는 ${it.star + 1}번째 칸)
        <p class="jl-done" lang="ja">${starLine(it, true)}</p>${esc(it.e || "")}</div>`;
    },
  });

  /* ---------- 채점: jlpt ---------- */
  // 득점 구분별 정답률 × 60 (비공식) → 공식 합격 기준(총점 pass 이상 + 각 구분 min 이상)
  function judge(est, rule) {
    const divs = rule.divs || [];
    const total = divs.reduce((a, d) => a + (est[d.id] || 0), 0);
    const low = divs.filter((d) => (est[d.id] || 0) < (rule.min == null ? 19 : rule.min)).map((d) => d.id);
    const pass = total >= rule.pass && !low.length;
    return { total, pass, low, short: Math.max(0, rule.pass - total) };
  }
  C.defineScoring("jlpt", (ctx, rule) => {
    const r = C.scoring["per-item"](ctx, rule);
    const raw = {};
    for (const d of rule.divs || []) raw[d.id] = { c: 0, n: 0 };
    for (const s of ctx.sections) for (const it of s.items) {
      const d = raw[it.div]; if (!d) continue;
      d.n++;
      if (ctx.isCorrect(it, (ctx.ans[s.id] || {})[it.n])) d.c++;
    }
    const est = {};
    for (const d of rule.divs || []) { const x = raw[d.id]; est[d.id] = x.n ? Math.round((x.c / x.n) * (d.max || 60)) : 0; }
    const j = judge(est, rule);
    r.extra = { raw, est, estTotal: j.total, estMax: (rule.divs || []).reduce((a, d) => a + (d.max || 60), 0), low: j.low, level: rule.level || "" };
    /* [jlpt-score] 찍기 보정 추정(덧붙임 — 기존 est·estTotal·pass·grade는 그대로) */
    const A = adjOf(ctx.sections.flatMap((s) => s.items), raw, rule);
    Object.assign(r.extra, { adj: A.adj, adjTotal: A.total, adjPass: A.pass, adjLow: A.low });
    /* [/jlpt-score] */
    r.pass = j.pass;
    r.grade = { label: j.pass ? "합격 추정" : "불합격 추정", sub: `추정 ${j.total}/180 · 비공식` };
    return r;
  });

  /* [jlpt-score] 찍기 보정 추정 — 구분별 찍기 몫은 그 구분 문항의 선택지 수로(即時応答 3지) */
  function adjOf(items, raw, rule) {
    const adj = {};
    for (const d of rule.divs || []) {
      const x = raw[d.id] || { c: 0, n: 0 };
      adj[d.id] = JS.adjust(x.c, x.n, JS.chanceOf(items.filter((it) => it.div === d.id)), d.max || 60);
    }
    const j = judge(adj, rule);
    return { adj, total: j.total, pass: j.pass, low: j.low };
  }
  const JS = window.JlptScore;

  function resultPanel(res, X) {
    if (!res || !res.extra || !res.extra.est || !X || !X.scoring || X.scoring.type !== "jlpt") return;
    const rule = X.scoring, ex = res.extra, min = rule.min == null ? 19 : rule.min;
    const old = document.getElementById("jl-est"); if (old) old.remove();
    // [jlpt-score] 예전 기록(adj 없음)은 지금 문제지로 다시 계산
    const A = ex.adj ? { adj: ex.adj, total: ex.adjTotal, pass: ex.adjPass, low: ex.adjLow || [] }
      : adjOf((X.sections || []).flatMap((s) => (s.parts || []).flatMap((p) => (p.items || []).concat(...(p.sets || []).map((st) => st.items || [])))), ex.raw || {}, rule);
    const rows = (rule.divs || []).map((d) => {
      const r = ex.raw[d.id] || { c: 0, n: 0 }, v = ex.est[d.id] || 0, ok = v >= min, w = A.adj[d.id] || 0, wok = w >= min;
      return `<tr><th>${esc(d.name)}</th><td>${r.c} / ${r.n}<small> 문항</small></td><td><b>${v}</b> / ${d.max || 60}<small class="${ok ? "ok" : "bad"}">${ok ? "통과" : `${min} 미만`}</small></td>
        <td data-adj="${d.id}"><b>${w}</b> / ${d.max || 60}<small class="${wok ? "ok" : "bad"}">${wok ? "통과" : `${min} 미만`}</small></td></tr>`;
    }).join("");
    const totOk = ex.estTotal >= rule.pass, adjOk = A.total >= rule.pass;
    const why = res.pass ? `총점 ${rule.pass}점 이상, 세 구분 모두 기준점 ${min}점 이상이에요.`
      : [!totOk ? `총점이 합격점 ${rule.pass}점보다 ${rule.pass - ex.estTotal}점 모자라요` : "", ex.low.length ? `${ex.low.map((id) => ((rule.divs || []).find((d) => d.id === id) || {}).short || id).join("·")}이 기준점 ${min}점에 못 미쳐요${totOk ? " — 총점이 넘어도 한 구분이라도 기준점 미만이면 불합격이에요" : ""}` : ""].filter(Boolean).join(". ") + ".";
    const adjWhy = A.pass ? "찍기 보정 추정으로도 합격 기준을 넘어요." : `찍기 보정 추정으로는 ${[!adjOk ? `총점이 ${rule.pass - A.total}점 모자라요` : "", A.low.length ? `${A.low.map((id) => ((rule.divs || []).find((d) => d.id === id) || {}).short || id).join("·")}이 기준점 미만이에요` : ""].filter(Boolean).join(", ")}${res.pass ? " — 단순 비례로는 합격이지만, 찍어서 맞힌 몫을 빼면 아슬아슬해요" : ""}.`;
    // 목표(점수 계산기에서 정한 같은 레벨 목표)까지
    const g = JS.getGoal();
    const goal = g && g.level === rule.level ? `<p class="jl-goal" data-jl-goal>목표 <b>${g.score}</b>점${g.date ? ` (${esc(JS.ddayText(JS.dday(g.date)))})` : ""}까지 찍기 보정 추정 기준 ${g.score > A.total ? `<b class="bad">${g.score - A.total}</b>점 남았어요` : "<b class=\"ok\">도달</b>했어요"}. <a href="../jlpt/score.html#goal">구분별 필요한 정답 수 보기</a></p>`
      : `<p class="jl-goal"><a href="../jlpt/score.html">점수 계산기</a>에서 목표 점수를 정하면 구분별로 몇 문항을 더 맞혀야 하는지 알려 드려요.</p>`;
    const html = `<section class="jl-est" id="jl-est" aria-labelledby="jl-est-h"><h3 id="jl-est-h">득점 구분별 추정 점수 <span class="jl-unoff">비공식</span></h3>
      <p class="jl-verdict ${res.pass ? "ok" : "bad"}"><b>${esc(rule.level || "")} ${res.pass ? "합격 추정" : "불합격 추정"}</b> · 추정 총점 <b>${ex.estTotal}</b> / 180 (합격점 ${rule.pass})<br><span>${esc(why)}</span></p>
      <p class="jl-verdict jl-adjv ${A.pass ? "ok" : "bad"}" data-adj-pass="${A.pass ? 1 : 0}"><b>찍기 보정 추정 ${A.total}</b> / 180<br><span>${esc(adjWhy)}</span></p>
      <div class="jl-tw"><table><thead><tr><th>득점 구분</th><th>원점수</th><th>단순 비례<small>정답률 × 60</small></th><th>찍기 보정<small>추정</small></th></tr><tr class="jl-sub"><th colspan="4">작은 글씨 = 기준점 19 통과 여부(총점 줄은 합격점)</th></tr></thead><tbody>${rows}</tbody>
      <tfoot><tr><th>총점</th><td>${res.total} / ${res.max}</td><td><b>${ex.estTotal}</b> / 180<small class="${totOk ? "ok" : "bad"}">${totOk ? "합격점 이상" : `${rule.pass} 미만`}</small></td><td data-adj="T"><b>${A.total}</b> / 180<small class="${adjOk ? "ok" : "bad"}">${adjOk ? "합격점 이상" : `${rule.pass} 미만`}</small></td></tr></tfoot></table></div>
      ${goal}
      <p class="tp-note">JLPT 실제 점수는 문항별 배점의 합이 아니라 항목반응이론으로 맞춘 <b>척도 점수</b>예요(jlpt.jp). 여기 두 점수는 모두 <b>비공식 추정</b>이에요. 단순 비례는 구분별 정답률을 0–60에 그대로 옮긴 값이라 4지선다를 모두 찍어도 15점 안팎이 나와요. 찍기 보정은 찍어서 맞힐 몫(4지 25%, 即時応答 33%)을 빼고 환산한 값이라 낮은 점수대에서 더 보수적이에요. 합격 기준(총점 ${rule.pass}점 이상 + 각 구분 ${min}점 이상)은 공식 기준이에요.</p></section>`;
    const anchor = document.querySelector(".tp-result .tp-secs");
    if (anchor) anchor.insertAdjacentHTML("afterend", html);
  }
  /* [/jlpt-score] */

  window.addEventListener("mocklab:exam-render", (ev) => {
    const d = ev.detail || {};
    if (!d.X || d.X.lang !== "ja") return;   // 일본어 문제지(JLPT·EJU·맞춤)만 — 표시 규칙이 없는 글은 그대로
    const jl = /^jlpt/.test(d.X.exam || "") || (d.X.sections || []).some((s) => (s.parts || []).some((p) => (p.items || []).concat(...(p.sets || []).map((x) => x.items || [])).some((it) => /^jlpt/.test(it.src || ""))));
    document.documentElement.classList.toggle("ex-jlpt", jl);   // 좁은 화면 탭·자료 표 보정(jlpt.css)
    decorate(d.app || document, jl);
    if (d.view === "result") resultPanel(d.res, d.X);
  });

  /* [review-tools] 범용 실행기의 선택지 지우기·문항별 시간·틀린 이유를 JLPT에서 켠다(옵트인 — 다른 시험은 그대로)
     지우기: 선택지가 글로 보일 때(聴解는 問題1·2·統合 마지막 번, 연습의 '선택지를 글로도 보기')
     시간: 言語知識・読解만. 목표는 '우리 기준'(레슨 jlpt-plan-session1 표). 聴解는 음성에 맞춰 진행하므로 끔 */
  const isJlptX = (X, E) => /^jlpt/.test((X && X.exam) || E || "") || (E === "practice" && X && (X.sections || []).length > 0
    && X.sections.every((s) => (s.parts || []).every((p) => (p.items || []).concat(...(p.sets || []).map((st) => st.items || [])).every((it) => /^jlpt/.test(it.src || "")))));
  if (C.defineReview) C.defineReview({
    id: "jlpt",
    match: isJlptX,
    strike: true,
    pace: (it, X) => (it.type === "audio-mcq" || it.audio ? 0 : JS.paceOf(JS.levelOfItem(it, X), it.tag)),
    paceKey: "mocklab-jlpt-pace-v1",
    paceName: "우리 기준",
    paceLink: { href: "../jlpt/lessons.html#/l/" + JS.PACE_LESSON, label: "1교시 시간 예산 레슨" },
    groups: JS.GROUPS, group: (it) => JS.groupOf(it), causes: JS.CAUSES, lessons: JS.CAUSE_LESSONS,
    whyKey: "mocklab-jlpt-why-v1",
    lessonIndex: "../jlpt/data/lessons-index.json",
    lessonHref: (id) => "../jlpt/lessons.html#/l/" + id,
    listenNote: "聴解는 음성에 맞춰 진행되므로 목표 시간과 비교하지 않아요.",
  });
  /* [/review-tools] */

  C.jlpt = { judge, mark, unruby, starLine, adjOf };   // judge: 점검(합격 경계)용
})();
