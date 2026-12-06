/* 모의고사랩 "내 학습" — 이 브라우저(localStorage)의 기록을 시험 구분 없이 모아 보여 준다. 읽기만 한다.
   시험 목록과 기록 키는 build.py가 등록부(content/exams/registry.json)에서 넣어 준 #exam-registry를 쓴다.
   어댑터: teps(mocklab-teps-v1: ans만 저장 → 문항 데이터로 채점 재현) · hanyang(hy-grad-eng-mock-v1: items 포함)
          · generic(mocklab-exam-<시험>-v1: items 포함, 범용 실행기) */
(function () {
  "use strict";
  const app = document.getElementById("me-app");
  if (!app) return;
  const REG = (() => { try { return JSON.parse(document.getElementById("exam-registry").textContent); } catch (e) { return { exams: [] }; } })();
  // Agent 창에서 만든 "나만의 모의고사": 등록부에 없는 가상 시험. 기록 키 mocklab-exam-my-v1, 문항 데이터는 에이전트 서버 /api/my-exams/<id>
  if (!REG.exams.some((x) => x.id === "my")) REG.exams.push({ id: "my", name: "나만의 모의고사", full_name: "나만의 모의고사 (Agent 창)", category: "user", status: "live",
    url: "agent.html", runner: "generic", storage: { adapter: "generic", history: "mocklab-exam-my-v1" }, max: null, sections: [], tests: [], data_api: "api/my-exams/" });
  // [community-hook] 커뮤니티 모의고사: 기록 키 mocklab-exam-community-v1, 문항 데이터는 백엔드 /api/community/data/<id>
  if (!REG.exams.some((x) => x.id === "community")) REG.exams.push({ id: "community", name: "커뮤니티 모의고사", full_name: "커뮤니티 모의고사", category: "user", status: "live",
    url: "exams.html?src=community", runner: "generic", storage: { adapter: "generic", history: "mocklab-exam-community-v1" }, max: null, sections: [], tests: [], data_api: "api/community/data/" });
  /* practice> 맞춤 모의고사: 등록부에 없는 가상 시험(기록 키 mocklab-exam-practice-v1). 풀이 기록·점수 추이에만 넣고,
     유형·오답은 practice.js가 원래 문항 id(src)로 공식 기록과 합쳐 계산한다(아래 #me-mastery, 맞춤 모의고사 화면). */
  if (!REG.exams.some((x) => x.id === "practice")) REG.exams.push({ id: "practice", name: "맞춤 모의고사", full_name: "맞춤 모의고사", category: "user", status: "live",
    url: "practice/", runner: "generic", storage: { adapter: "generic", history: "mocklab-exam-practice-v1" }, max: null, sections: [], tests: [] });
  const NO_ITEMS = new Set(["practice"]);   // 약점 유형·오답 모아 보기에서 뺄 시험
  /* <practice */
  const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k)) || null; } catch (e) { return null; } };
  const day = (t) => { const d = new Date(t); return isNaN(d) ? "" : `${d.getMonth() + 1}.${String(d.getDate()).padStart(2, "0")}`; };
  const ymd = (d) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  const TEPS_SEC = { L: ["listening", "청해"], V: ["vocabulary", "어휘"], G: ["grammar", "문법"], R: ["reading", "독해"] };
  const dataCache = {};
  const getData = (url) => dataCache[url] || (dataCache[url] = fetch(url, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).catch(() => null));
  const clip = (s, n) => { s = String(s || "").replace(/_{3,}/g, "____").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1) + "…" : s; };

  /* ---------- 기록 모으기: 시험마다 풀이 목록을 같은 모양으로 ---------- */
  // attempt: {exam, test, testTitle, at, score, max, grade, items:[{sec, secName, n, tag, ok, picked}] | null, needs}
  function collect() {
    const out = [];
    for (const x of REG.exams) {
      const st = x.storage || {};
      const h = st.history && read(st.history);
      const list = h && Array.isArray(h.history) ? h.history : [];
      const title = (id, fallback) => ((x.tests || []).find((t) => t.id === id) || {}).title || fallback || id;
      for (const r of list) {
        if (!r || typeof r !== "object") continue;
        if (st.adapter === "teps") {
          const hasAns = r.ans && Object.values(r.ans).some((a) => a && Object.keys(a).length);
          out.push({ exam: x, test: r.id, testTitle: title(r.id), at: r.at, score: +r.total || 0, max: 600, grade: null, items: null, raw: r, needs: hasAns ? "teps" : null });
        } else if (st.adapter === "hanyang") {
          const items = Array.isArray(r.items) ? r.items.map((it) => ({ sec: "", secName: "", n: it.n, tag: it.tag || "", ok: !!it.correct, picked: it.picked })) : null;
          out.push({ exam: x, test: "set" + r.set, testTitle: r.setName || `제${r.set}회`, at: r.attemptId || Date.parse(r.gradedAt) || 0, score: +r.score || 0, max: 100, grade: r.score >= 60 ? "합격" : "불합격", items, raw: r });
        } else {
          const names = Object.fromEntries((x.sections || []).map((s) => [s.id, s.name]));
          const items = Array.isArray(r.items) ? r.items.map((it) => ({ sec: it.s, secName: names[it.s] || it.s, n: it.n, tag: it.tag || "", ok: !!it.ok, picked: it.p })) : null;
          out.push({ exam: x, test: r.id, testTitle: title(r.id, r.title), at: r.at, score: +r.total || 0, max: +r.max || x.max || 100, grade: r.grade && r.grade.label, items, raw: r });
        }
      }
    }
    return out.sort((a, b) => a.at - b.at);
  }
  // TEPS 기록은 답만 있으므로 문항 데이터로 맞고 틀림·유형을 다시 계산한다
  function tepsItems(t, ans) {
    const items = [];
    for (const k of Object.keys(TEPS_SEC)) {
      const sec = t.sections[TEPS_SEC[k][0]];
      if (!sec) continue;
      for (const p of sec.parts) {
        const each = (it) => { const pk = (ans[k] || {})[it.n]; items.push({ sec: k, secName: TEPS_SEC[k][1], n: it.n, tag: it.type || "", ok: pk === it.a, picked: pk, it }); };
        (p.items || []).forEach(each);
        (p.sets || []).forEach((s) => s.items.forEach(each));
      }
    }
    return items;
  }
  async function enrich(atts) {
    await Promise.all(atts.map(async (a) => {
      const t = (a.exam.tests || []).find((x) => x.id === a.test);
      const url = t && t.data ? t.data : a.exam.data_api && /^[a-z0-9-]+$/i.test(a.test || "") ? a.exam.data_api + a.test : null;
      if (!url) return;
      const d = await getData(url);
      if (!d) return;
      if (a.needs === "teps") a.items = tepsItems(d, a.raw.ans || {});
      else if (a.items) {
        const map = {};
        for (const s of d.sections || []) for (const p of s.parts || []) { (p.items || []).forEach((it) => (map[it.n] = it)); (p.sets || []).forEach((st) => st.items.forEach((it) => (map[it.n] = it))); }
        a.items.forEach((i) => { i.it = map[i.n]; });
      }
    }));
  }

  /* ---------- 화면 조각 ---------- */
  function spark(vals, max) {
    if (vals.length < 2) return "";
    const W = 132, H = 34, P = 3;
    const xs = vals.map((_, i) => P + (i * (W - 2 * P)) / (vals.length - 1));
    const ys = vals.map((v) => H - P - (Math.max(0, Math.min(max, v)) / max) * (H - 2 * P));
    const pts = xs.map((x, i) => `${x.toFixed(1)},${ys[i].toFixed(1)}`).join(" ");
    return `<svg class="me-spark" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="점수 추이: ${vals.join(", ")}"><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${xs[xs.length - 1].toFixed(1)}" cy="${ys[ys.length - 1].toFixed(1)}" r="3" fill="currentColor"/></svg>`;
  }
  function vocaStats() {
    const v = read("mocklab-voca-v1");
    if (!v) return null;
    let lv = 1, rest = Math.max(0, Math.floor(v.xp || 0));
    while (rest >= 80 + 40 * lv) { rest -= 80 + 40 * lv; lv++; }
    const t = new Date(), y = new Date(t.getFullYear(), t.getMonth(), t.getDate() - 1);
    const s = v.streak || {};
    const streak = s.last === ymd(t) || s.last === ymd(y) ? s.count || 0 : 0;
    let started = 0, mastered = 0;
    for (const d in v.days || {}) { const r = v.days[d]; if (r && ((r.seen && r.seen.length) || r.quizBest != null)) started++; }
    for (const k in v.srs || {}) if (v.srs[k] && v.srs[k].box >= 4) mastered++;
    return { lv, xp: Math.floor(v.xp || 0), cur: rest, need: 80 + 40 * lv, streak, started, mastered, badges: Object.keys(v.badges || {}).length };
  }
  const retryLink = (a, i) => {
    const x = a.exam;
    if (x.storage.adapter === "teps") return `teps/test.html?t=${encodeURIComponent(a.test)}&mode=practice&sec=${i.sec}&q=${i.n}`;
    if (x.storage.adapter === "hanyang") return "hanyang/index.html";
    return `exam/run.html?${x.id === "my" ? "src=user" : "e=" + encodeURIComponent(x.id)}&t=${encodeURIComponent(a.test)}&mode=practice&q=${i.n}`;
  };
  function snippet(i) {
    const it = i.it;
    if (!it) return "";
    /* [jlpt-me] JLPT: ★ 배열은 앞뒤 글, 듣기는 질문(q), [[밑줄]]·{{번호}} 표시 규칙은 벗김 */
    const unmark = (s) => String(s || "").replace(/\{([㐀-鿿豈-﫿々〆ヶ]{1,12})\|[ぁ-ゖー]{1,24}\}/g, "$1").replace(/\[\[(.+?)\]\]/g, "$1").replace(/\{\{(\d+)\}\}/g, "（$1）");   // [furigana] {漢字|かんじ}도 벗김
    if (it.type === "star") return clip(unmark(it.before + " ＿ ＿ ★ ＿ " + it.after), 90);
    if (it.q && !it.print) return clip(it.q, 90);
    if (it.stem && /\[\[|\{/.test(it.stem)) return clip(unmark(it.stem), 90);
    /* [/jlpt-me] */
    if (it.print || it.body || it.themes) return clip(it.print || it.question || it.body || "", 90);   // [eju] 聴読解(인쇄된 질문)·数学 본문
    if (i.sec === "L") return clip(it.question || (it.prompt && it.prompt[0] && it.prompt[0].text) || "청해 문항", 90);
    return clip(unmark(it.question || it.stem || (it.dialogue && it.dialogue.map((l) => l.text).join(" / ")) || it.passage || it.lead || it.instruction || (it.segments && it.segments.map((s) => (typeof s === "string" ? s : s.text)).join(" ")) || ""), 90);   // [furigana] unmark
  }

  /* ---------- 그리기 ---------- */
  let filter = "all";
  function render(atts, loading) {
    const tools = vocaStats();
    const lsn = read("mocklab-lessons-v1") || {}, lec = read("mocklab-lectures-v1") || {};
    const nLsn = Object.keys(lsn.done || {}).filter((k) => k.indexOf("kh-") !== 0).length, nLec = Object.keys(lec.done || {}).length;
    // [kh-me] 한국사: 암기 카드(kh-core 덱 복습함·학습한 Day)와 한국사 레슨(kh-*) 완료 수
    const nKhL = Object.keys(lsn.done || {}).filter((k) => k.indexOf("kh-") === 0).length;
    const khDeck = ((read("mocklab-voca-v1") || {}).decks || {})["kh-core"] || {};
    const nKhC = Object.keys(khDeck.srs || {}).filter((k) => khDeck.srs[k]).length;
    const khN = { k: ((REG.exams || []).find((x) => x.id === "kh") || { tests: [] }).tests.length, b: ((REG.exams || []).find((x) => x.id === "khb") || { tests: [] }).tests.length };
    const nKhD = Object.values(khDeck.days || {}).filter((r) => r && ((r.seen && r.seen.length) || r.quizBest != null)).length;
    // [kh-gloss] 한국사 영상 강의 완료 · 내 한국사 카드 · 용어 사전 조회
    const nKhV = Object.keys((read("mocklab-lectures-v1") || {}).done || {}).filter((k) => k.indexOf("kh-") === 0).length;
    const nKhMy = ((read("mocklab-khdeck-v1") || {}).items || []).length;
    const nKhLk = ((read("mocklab-khdict-v1") || {}).recent || []).length;
    // [/kh-me]
    // [eju-me] EJU: 일본어 카드(eju-ja 덱)·EJU 레슨(eju-*) 완료·사전 조회
    const ejuDeck = ((read("mocklab-voca-v1") || {}).decks || {})["eju-ja"] || {};
    const nEjC = Object.keys(ejuDeck.srs || {}).filter((k) => ejuDeck.srs[k]).length;
    const nEjD = Object.values(ejuDeck.days || {}).filter((r) => r && ((r.seen && r.seen.length) || r.quizBest != null)).length;
    const nEjL = Object.keys(lsn.done || {}).filter((k) => k.indexOf("eju-") === 0).length;
    const nEjLk = ((read("mocklab-jadict-v1") || {}).recent || []).length;
    const ejN = ["ejuja", "ejum1"].map((id) => ((REG.exams || []).find((x) => x.id === id) || { tests: [] }).tests.length);
    // [/eju-me]
    // [jlpt-me] JLPT: 어휘·문형 카드(jlpt-n2·jlpt-n1·jlpt-grammar)·JLPT 레슨(jlpt-*) 완료·강의
    const jlDecks = ((read("mocklab-voca-v1") || {}).decks || {});
    const nJlC = ["jlpt-n2", "jlpt-n1", "jlpt-grammar"].reduce((a, d) => a + Object.keys((jlDecks[d] || {}).srs || {}).filter((k) => jlDecks[d].srs[k]).length, 0);
    const nJlL = Object.keys(lsn.done || {}).filter((k) => k.indexOf("jlpt-") === 0).length;
    const nJlV = Object.keys((read("mocklab-lectures-v1") || {}).done || {}).filter((k) => k.indexOf("jlpt-") === 0).length;
    const jlN = ["jlptn2", "jlptn1"].map((id) => ((REG.exams || []).find((x) => x.id === id) || { tests: [] }).tests.length);
    // [/jlpt-me]
    // 시험별 최근 풀이 기준 오답(같은 회차는 가장 최근 풀이만)
    const latest = {};
    for (const a of atts) latest[a.exam.id + "/" + a.test] = a;
    const wrong = [];
    for (const a of Object.values(latest)) if (!NO_ITEMS.has(a.exam.id)) for (const i of a.items || []) if (!i.ok) wrong.push({ a, i });   // practice: 맞춤 모의고사 오답은 오답 대기열로
    const last = atts[atts.length - 1];

    let h = `<section class="me-tiles" aria-label="요약">
      <div><span>모의고사 풀이</span><b>${atts.length}<small>번</small></b><em>${new Set(atts.map((a) => a.exam.id)).size}개 시험</em></div>
      <div><span>마지막 풀이</span><b>${last ? day(last.at) : "—"}</b><em>${last ? esc(last.exam.name) : "아직 없어요"}</em></div>
      <div><span>쌓인 오답</span><b>${loading ? "…" : wrong.length}<small>문항</small></b><em>회차마다 최근 풀이 기준</em></div>
      <div><span>단어장</span><b>${tools ? "Lv." + tools.lv : "—"}</b><em>${tools ? (tools.streak ? `연속 ${tools.streak}일 · ` : "") + `${tools.xp.toLocaleString()} XP` : "기록 없음"}</em></div>
    </section>`;

    // 시험별 기록
    const byExam = REG.exams.map((x) => ({ x, list: atts.filter((a) => a.exam.id === x.id) })).filter((g) => g.list.length);
    h += `<section class="pf-sec"><div class="pf-sec-h"><h2>시험별 기록</h2><span>최근 5번</span></div>`;
    if (!byExam.length) {
      h += `<div class="me-empty"><p>아직 푼 모의고사가 없어요. 한 회를 풀고 나면 점수 추이와 약점이 여기에 모여요.</p><a class="pf-btn" href="exams.html">시험 고르기</a></div>`;
    } else {
      h += `<div class="me-exams">` + byExam.map(({ x, list }) => {
        const max = list[list.length - 1].max;
        const best = Math.max(...list.map((a) => a.score));
        const rows = list.slice(-5).reverse().map((a) => `<li><span class="d">${day(a.at)}</span><span class="t">${esc(a.testTitle)}</span><b>${a.score}<small>/${a.max}</small></b>${a.grade ? `<em>${esc(a.grade)}</em>` : ""}</li>`).join("");
        return `<article class="me-exam"><div class="me-exam-h"><div><h3><a href="${esc(x.url)}">${esc(x.full_name)}</a></h3><p>풀이 <b>${list.length}</b>번 · 최고 <b>${best}</b>점${x.storage.adapter === "teps" ? " (추정)" : ""}</p></div>${spark(list.slice(-12).map((a) => a.score), max)}</div><ol class="me-att">${rows}</ol></article>`;
      }).join("") + `</div>`;
    }
    h += `</section>`;

    // 약점 유형
    const tagMap = {};
    for (const a of atts) if (!NO_ITEMS.has(a.exam.id)) for (const i of a.items || []) {   // practice
      if (!i.tag) continue;
      const k = a.exam.id + "|" + i.tag;
      const b = tagMap[k] || (tagMap[k] = { exam: a.exam, tag: i.tag, c: 0, n: 0 });
      b.n++; if (i.ok) b.c++;
    }
    const weak = Object.values(tagMap).filter((b) => b.n >= 5).sort((p, q) => p.c / p.n - q.c / q.n || q.n - p.n).slice(0, 8);
    h += `<section class="pf-sec"><div class="pf-sec-h"><h2>약점 유형</h2><span>정답률 낮은 순 · 5문항 이상</span></div>`;
    if (loading) h += `<p class="pf-hint">문항 데이터를 불러오는 중…</p>`;
    else if (!weak.length) h += `<p class="pf-hint">유형별로 보려면 문항별 기록이 있는 풀이가 필요해요.</p>`;
    else h += `<ul class="me-weak">${weak.map((b) => { const p = Math.round((b.c / b.n) * 100); return `<li><span class="tag">${esc(b.tag)}<small>${esc(b.exam.name)}</small></span><span class="me-bar" aria-hidden="true"><i style="width:${p}%"></i></span><b>${p}%</b><em>${b.c}/${b.n}</em></li>`; }).join("")}</ul>`;
    h += `</section>`;

    // practice> 유형별 실력(맞춤 모의고사 추정치): practice.js가 채운다
    h += `<section class="pf-sec" id="me-mastery" hidden></section>`;
    // <practice
    // 통합 오답
    h += `<section class="pf-sec" id="wrong"><div class="pf-sec-h"><h2>오답 모아 보기</h2><span>모든 시험 · 유형별</span></div>`;
    if (loading) h += `<p class="pf-hint">문항 데이터를 불러오는 중…</p>`;
    else if (!wrong.length) h += `<p class="pf-hint">${atts.length ? "최근 풀이에 틀린 문항이 없어요." : "모의고사를 풀면 틀린 문항이 여기에 모여요."}</p>`;
    else {
      const exams = [...new Set(wrong.map((w) => w.a.exam.id))];
      if (!exams.includes(filter)) filter = "all";
      h += `<div class="me-chips" role="group" aria-label="시험 고르기"><button class="me-chip" data-f="all" aria-pressed="${filter === "all"}">전체 <b>${wrong.length}</b></button>${exams.map((id) => { const x = REG.exams.find((e) => e.id === id); return `<button class="me-chip" data-f="${esc(id)}" aria-pressed="${filter === id}">${esc(x.name)} <b>${wrong.filter((w) => w.a.exam.id === id).length}</b></button>`; }).join("")}</div>`;
      const shown = wrong.filter((w) => filter === "all" || w.a.exam.id === filter);
      const groups = {};
      for (const w of shown) { const k = w.a.exam.name + " · " + (w.i.tag || "기타"); (groups[k] = groups[k] || []).push(w); }
      /* [teps-review] TEPS 결과 화면에서 고른 틀린 이유·메모(mocklab-teps-why-v1, 키 "회차/영역/번호") */
      const WHY = (read("mocklab-teps-why-v1") || {}).items || {};
      const WHYL = { hear: "못 알아들음", vocab: "모르는 단어·표현", gram: "문법·구문 헷갈림", trap: "함정에 걸림", time: "시간 부족", guess: "찍음", slip: "실수" };
      const whyOf = (a, i) => { if (a.exam.storage.adapter !== "teps") return ""; const e = WHY[`${a.test}/${i.sec}/${i.n}`]; if (!e || typeof e !== "object") return "";
        const c = (Array.isArray(e.c) ? e.c : []).map((x) => WHYL[x]).filter(Boolean).join(" · "), m = typeof e.m === "string" ? e.m.trim() : "";
        return c || m ? `<span class="me-why">${esc(c)}${c && m ? " — " : ""}${m ? `<q>${esc(clip(m, 60))}</q>` : ""}</span>` : ""; };
      /* [/teps-review] */
      h += `<div class="me-wrong">` + Object.entries(groups).sort((p, q) => q[1].length - p[1].length).map(([k, ws], gi) => `<details${gi < 2 ? " open" : ""}><summary><span>${esc(k)}</span><b>${ws.length}</b></summary><ul>${ws.slice(0, 40).map(({ a, i }) =>
        `<li><span class="n">${esc(a.testTitle)} · ${i.secName ? esc(i.secName) + " " : ""}${i.it && i.it.no != null ? esc(i.it.no) /* [eju] 화면 번호 */ : i.n}번${i.picked == null ? " · 미응답" : ""}</span><span class="s">${esc(snippet(i)) || "&nbsp;"}${whyOf(a, i) /* [teps-review] */}</span><a href="${retryLink(a, i)}">${a.exam.storage.adapter === "hanyang" ? "오답 노트" : "다시 풀기"}</a></li>`).join("")}${ws.length > 40 ? `<li class="more">외 ${ws.length - 40}문항</li>` : ""}</ul></details>`).join("") + `</div>`;
      h += `<p class="pf-hint">회차마다 가장 최근 풀이의 틀린·미응답 문항이에요. '다시 풀기'는 그 문항의 연습 모드로 가요. 한양대 대학원 영어시험은 시험 페이지의 오답 노트에서 다시 풀 수 있어요.</p>`;
    }
    h += `</section>`;

    // 학습 도구
    h += `<section class="pf-sec"><div class="pf-sec-h"><h2>학습 도구</h2><span>TEPS</span></div><div class="me-tools">
      <a class="me-tool" href="teps/voca.html"><span>단어장 VOCA</span>${tools ? `<b>Lv.${tools.lv}</b><span class="me-bar" aria-hidden="true"><i style="width:${Math.round((tools.cur / tools.need) * 100)}%"></i></span><em>다음 레벨까지 ${tools.need - tools.cur} XP · 학습한 Day ${tools.started} · 마스터 ${tools.mastered}단어 · 배지 ${tools.badges}개</em>` : `<b>—</b><em>아직 학습 기록이 없어요</em>`}</a>
      <a class="me-tool" href="teps/lessons.html"><span>레슨</span><b>${nLsn}<small>개 완료</small></b><em>${nLsn ? "파트별 풀이 전략" : "아직 읽은 레슨이 없어요"}</em></a>
      <a class="me-tool" href="teps/lectures.html"><span>영상 강의</span><b>${nLec}<small>편 완료</small></b><em>${nLec ? "끝까지 본 강의" : "아직 다 본 강의가 없어요"}</em></a>
    </div></section>`;
    // [kh-me]
    h += `<section class="pf-sec"><div class="pf-sec-h"><h2>학습 도구</h2><span>한국사</span></div><div class="me-tools me-tools-kh">
      <a class="me-tool" href="teps/voca.html#/k/kh-core"><span>한국사 카드</span><b>${nKhC}<small>장 복습 중</small></b><em>${nKhD ? `학습한 Day ${nKhD}` : "아직 학습 기록이 없어요"}</em></a>
      <a class="me-tool" href="kh/lessons.html"><span>한국사 레슨</span><b>${nKhL}<small>개 완료</small></b><em>${nKhL ? "순서·사료·비교·문화유산" : "아직 읽은 레슨이 없어요"}</em></a>
      <a class="me-tool" href="kh/lectures.html"><span>한국사 영상 강의</span><b>${nKhV}<small>편 다 봄</small></b><em>${nKhV ? "선사·삼국·남북국" : "아직 본 강의가 없어요"}</em></a>
      <a class="me-tool" href="kh/dict.html"><span>한국사 용어 사전</span><b>${nKhMy}<small>개 카드에 담음</small></b><em>${nKhLk ? `최근 찾은 용어 ${nKhLk}개` : "용어를 우클릭·길게 눌러 찾아요"}</em></a>
      <a class="me-tool" href="kh/index.html"><span>한국사 모의고사</span><b>${khN.k + khN.b}<small>회분</small></b><em>심화 ${khN.k}회 · 기본 ${khN.b}회</em></a>
    </div></section>`;
    // [/kh-me]
    // [eju-me]
    h += `<section class="pf-sec"><div class="pf-sec-h"><h2>학습 도구</h2><span>EJU</span></div><div class="me-tools me-tools-kh">
      <a class="me-tool" href="teps/voca.html#/k/eju-ja"><span>EJU 일본어 카드</span><b>${nEjC}<small>장 복습 중</small></b><em>${nEjD ? `학습한 Day ${nEjD}` : "아직 학습 기록이 없어요"}</em></a>
      <a class="me-tool" href="eju/lessons.html"><span>EJU 레슨</span><b>${nEjL}<small>개 완료</small></b><em>${nEjL ? "점수 체계·読解·聴解·記述·数学" : "아직 읽은 레슨이 없어요"}</em></a>
      <a class="me-tool" href="eju/dict.html"><span>EJU 일본어 사전</span><b>${nEjLk}<small>개 최근 조회</small></b><em>일본어를 우클릭·길게 눌러 찾아요</em></a>
      <a class="me-tool" href="eju/index.html"><span>EJU 모의고사</span><b>${ejN[0] + ejN[1]}<small>회분</small></b><em>日本語 ${ejN[0]}회 · 数学 コース1 ${ejN[1]}회</em></a>
    </div></section>`;
    // [/eju-me]
    // [jlpt-me]
    h += `<section class="pf-sec"><div class="pf-sec-h"><h2>학습 도구</h2><span>JLPT</span></div><div class="me-tools me-tools-kh">
      <a class="me-tool" href="teps/voca.html#/k/jlpt-n2"><span>JLPT 어휘·문형 카드</span><b>${nJlC}<small>장 복습 중</small></b><em>N2 어휘 · N1 어휘 · 문형</em></a>
      <a class="me-tool" href="jlpt/lessons.html"><span>JLPT 레슨</span><b>${nJlL}<small>개 완료</small></b><em>${nJlL ? "합격 기준·문법·★ 배열·読解·聴解" : "아직 읽은 레슨이 없어요"}</em></a>
      <a class="me-tool" href="jlpt/lectures.html"><span>JLPT 영상 강의</span><b>${nJlV}<small>편 다 봄</small></b><em>${nJlV ? "구성·★ 배열·聴解·読解·문형" : "아직 본 강의가 없어요"}</em></a>
      <a class="me-tool" href="jlpt/index.html"><span>JLPT 모의고사</span><b>${jlN[0] + jlN[1]}<small>회분</small></b><em>N2 ${jlN[0]}회 · N1 ${jlN[1]}회</em></a>
    </div></section>`;
    // [/jlpt-me]
    app.innerHTML = h;
    if (window.MocklabPractice) window.MocklabPractice.mountMe(document.getElementById("me-mastery"));   // practice
  }

  let ATT = collect();
  render(ATT, ATT.some((a) => a.needs || (a.items && a.exam.storage.adapter !== "hanyang")));
  enrich(ATT).then(() => render(ATT, false));
  app.addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-f]");
    if (!b) return;
    filter = b.dataset.f;
    render(ATT, false);
  });
})();
