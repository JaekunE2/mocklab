/* 모의고사랩 EJU(日本留学試験) 플러그인 — 범용 실행기(exam-core.js) 위에 얹는다. 과목 무관하게 쓸 수 있게 이름은 유형으로 둔다.
   - 문항 유형 digits : 数学 마크시트 숫자 기입(解答記号 A–Z, 기호 하나 = ㊀(−)·⓪–⑨ 중 하나), 묶음(groups)별 배점·부분 점수
   - 문항 유형 essay  : 記述(테마 2개 중 1개, 원고지 가로쓰기, 글자 수), 채점 후 공식 채점 수준 + 체크리스트 + 예시 답안 + 자기 채점(0–50)
   - 영역 flow:"audio": 聴読解・聴解처럼 음성을 순서대로 한 번만 이어서 재생(실전), 끝나면 잠시 뒤 자동 제출
   - 채점 규칙 estimate-eju : 원점수 + 영역별 비공식 비례 환산(0–200) — EJU 실제 점수는 등화된 척도 점수라 원점수로 계산할 수 없음
   - $…$ 수식은 KaTeX(cdnjs)로, 일본어 문제지에는 lang="ja"·일본어 글꼴
   형식 설명: content/exams/ITEM_SCHEMA.md 'EJU 확장' 절 · 공식 형식 출처: content/eju/SOURCES.md */
(function () {
  "use strict";
  const C = window.ExamCore;
  if (!C || C.__eju) return;
  C.__eju = 1;
  const esc = C.esc, attr = C.attr;
  const SYMS = ["-", "0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];
  // [eju-ui] SYM_LABEL은 안내 글용 — 마크 칸 안에는 맨 글자(−, 0–9)를 써서 원이 두 겹으로 보이지 않게
  const SYM_LABEL = { "-": "㊀", 0: "⓪", 1: "①", 2: "②", 3: "③", 4: "④", 5: "⑤", 6: "⑥", 7: "⑦", 8: "⑧", 9: "⑨" };
  const shown = (v) => (v === "-" ? "−" : v);
  const api = () => C.active;

  /* ---------- 수식: $…$ → KaTeX (없으면 글자 그대로) ---------- */
  const KATEX = "https://cdnjs.cloudflare.com/ajax/libs/KaTeX/0.16.11/";
  let katexP = null;
  function loadKatex() {
    if (window.katex) return Promise.resolve(window.katex);
    if (katexP) return katexP;
    katexP = new Promise((ok, no) => {
      const l = document.createElement("link"); l.rel = "stylesheet"; l.href = KATEX + "katex.min.css"; l.crossOrigin = "anonymous"; document.head.appendChild(l);
      const s = document.createElement("script"); s.src = KATEX + "katex.min.js"; s.crossOrigin = "anonymous";
      s.onload = () => ok(window.katex); s.onerror = () => { katexP = null; no(new Error("katex")); };
      document.head.appendChild(s);
    });
    return katexP;
  }
  const texOf = (t) => t.replace(/\\bx\{([A-Z]+)\}/g, (m, g) => `\\boxed{\\mathsf{${g}}}`);
  function typeset(root) {
    const els = (root || document).querySelectorAll(".eju-tex:not([data-done])");
    if (!els.length) return;
    loadKatex().then((K) => {
      els.forEach((el) => {
        if (el.dataset.done) return;
        try { K.render(texOf(el.dataset.tex), el, { throwOnError: false, displayMode: el.classList.contains("d"), output: "html", strict: false }); el.dataset.done = "1"; el.classList.add("ok"); } catch (e) {}
      });
    }).catch(() => {});
  }
  // 글 + $수식$ + [AB](글 속 빈칸) → HTML
  function richHTML(text) {
    const out = [];
    const re = /\$\$([\s\S]+?)\$\$|\$([^$]+)\$/g;
    let last = 0, m;
    const plain = (s) => esc(s).replace(/\[([A-Z]{1,4})\]/g, '<span class="eju-bx" aria-label="빈칸 $1">$1</span>').replace(/\n/g, "<br>");
    let dropLead = false;
    while ((m = re.exec(text))) {
      const tex = m[1] || m[2], disp = !!m[1];
      let pre = text.slice(last, m.index);
      if (dropLead) pre = pre.replace(/^\n/, "");
      if (disp) pre = pre.replace(/\n$/, "");   // 줄 수식 앞뒤 줄바꿈은 수식 블록이 대신한다
      out.push(plain(pre));
      dropLead = disp;
      const fb = esc(tex).replace(/\\bx\{([A-Z]+)\}/g, "[$1]");
      out.push(`<span class="eju-tex${disp ? " d" : ""}" data-tex="${attr(tex)}">${fb}</span>`);
      last = re.lastIndex;
    }
    out.push(plain(dropLead ? text.slice(last).replace(/^\n/, "") : text.slice(last)));
    return out.join("");
  }

  /* ---------- digits: 수학 마크시트 숫자 기입 ---------- */
  const lettersOf = (it) => Object.keys(it.blanks || {});
  const groupsOf = (it) => (it.groups && it.groups.length ? it.groups : lettersOf(it).map((L) => [L, 1]));
  const valOf = (p, L) => (p && typeof p === "object" ? p[L] : undefined);
  const groupOk = (it, p, g) => g.split("").every((L) => valOf(p, L) === it.blanks[L]);
  const digitsPoints = (it, p) => {
    let got = 0, max = 0;
    for (const [g, pt] of groupsOf(it)) { max += +pt; if (groupOk(it, p, g)) got += +pt; }
    return { got, max };
  };
  function sheetHTML(sec, it, p, o) {
    const rows = lettersOf(it).map((L) => {
      const v = valOf(p, L), ok = o.reveal && v === it.blanks[L];
      const bubs = SYMS.map((s) => {
        let cls = "eju-bub";
        if (v === s) cls += " on";
        if (o.reveal && s === it.blanks[L] && v !== s) cls += " ans";
        return `<button type="button" class="${cls}" data-dg="${sec}:${it.n}:${L}:${s}" aria-pressed="${v === s}" aria-label="${L} ${s === "-" ? "마이너스" : s}"${o.lock ? " disabled" : ""}>${s === "-" ? "−" : s}</button>`;
      }).join("");
      return `<div class="eju-row${o.reveal ? (ok ? " ok" : " bad") : ""}" data-dgrow="${sec}:${it.n}:${L}"${o.lock ? "" : ' tabindex="0"'}><b class="eju-L">${L}</b><span class="eju-bubs" role="group" aria-label="${L} 마킹">${bubs}</span></div>`;
    }).join("");
    const filled = lettersOf(it).filter((L) => valOf(p, L) != null).length;
    return `<div class="eju-sheet" data-dgsheet="${sec}:${it.n}"><div class="eju-sheet-h"><b>解答欄</b><span>${filled}/${lettersOf(it).length} 마킹 · 기호 하나에 ㊀(−) 또는 ⓪–⑨ 하나</span></div>${rows}</div>`;
  }
  C.defineType("digits", {
    render(c) {
      const it = c.it, p = c.picked;
      const lock = c.reveal || c.mode === "review" || !(api() && api().editable(c.sec, it.n));
      const pts = digitsPoints(it, undefined).max;
      const stem = `<div class="tp-stem eju-mstem"><span class="tp-num eju-qno">${esc(it.label || it.no || it.n)}</span><div class="eju-mbody" lang="ja">${richHTML(it.body || "")}<span class="ex-pts">[${pts}점]</span></div></div>`;
      return { stem, opts: [], body: sheetHTML(c.sec, it, p, { reveal: c.reveal, lock }) };
    },
    isCorrect: (it, p) => groupsOf(it).every(([g]) => groupOk(it, p, g)),
    points: digitsPoints,
    optionCount: () => 0,
    omrRow(o) {
      const it = o.it, p = o.p;
      const chips = lettersOf(it).map((L) => {
        const v = valOf(p, L);
        const cls = o.reveal ? (v === it.blanks[L] ? "ok" : "bad") : v != null ? "on" : "";
        return `<i class="${cls}">${L}<b>${v != null ? shown(v) : "·"}</b></i>`;
      }).join("");
      const pt = o.reveal ? digitsPoints(it, p) : null;
      return `<div class="tp-orow eju-orow${o.reveal && pt.got < pt.max ? " r-bad" : ""}${o.now ? " now" : ""}" data-orow="${o.sec}:${it.n}"><button class="tp-onum" data-goto="${o.sec}:${it.n}" aria-label="${esc(it.no || it.n)}">${esc(it.no || it.n)}</button><span class="eju-ochips">${chips}</span>${pt ? `<em>${pt.got}/${pt.max}</em>` : ""}</div>`;
    },
    exp(it, p, c) {
      const pt = digitsPoints(it, p);
      const v = p == null ? '<span class="bad">미응답</span>' : pt.got === pt.max ? '<span class="ok">모두 정답</span>' : `<span class="bad">${pt.got}/${pt.max}점</span>`;
      const gs = groupsOf(it).map(([g, pt2]) => {
        const ok = groupOk(it, p, g), mine = g.split("").map((L) => (valOf(p, L) != null ? shown(valOf(p, L)) : "□")).join("");
        return `<li class="${ok ? "ok" : "bad"}"><b>${g}</b><span>${g.split("").map((L) => shown(it.blanks[L])).join("")}</span><small>${pt2}점${ok ? "" : ` · 내 답 ${esc(mine)}`}</small></li>`;
      }).join("");
      return `<div class="tp-exp eju-exp">${v}<b>정답 (묶음별 배점)</b><ul class="eju-groups">${gs}</ul>${it.e ? `<div class="eju-sol">${esc(it.e)}</div>` : ""}</div>`;
    },
  });
  // 마킹: 같은 칸을 다시 누르면 지움, 키보드(− 0–9 Backspace)로도
  function mark(sec, n, L, s) {
    const A = api(); if (!A || !A.editable(sec, +n)) return;
    const cur = Object.assign({}, A.get(sec, +n) || {});
    if (cur[L] === s) delete cur[L]; else cur[L] = s;
    A.set(sec, +n, Object.keys(cur).length ? cur : null);
    const row = document.querySelector(`[data-dgrow="${sec}:${n}:${L}"]`);
    if (row) row.focus({ preventScroll: true });
  }

  /* ---------- essay: 記述 ---------- */
  // 공식 채점 수준 (JASSO「記述問題の採点基準」 https://www.jasso.go.jp/ryugaku/eju/about/score/writing.html)
  const RUBRIC = [
    ["S", "50", "課題に沿って、書き手の主張が、説得力のある根拠とともに明確に述べられている。かつ、効果的な構成と洗練された表現が認められる。"],
    ["A", "45 · 40", "課題に沿って、書き手の主張が、妥当な根拠とともに明確に述べられている。かつ、効果的な構成と適切な表現が認められる。"],
    ["B", "35 · 30", "課題にほぼ沿って、書き手の主張が、おおむね妥当な根拠とともに述べられている。かつ、妥当な構成を持ち、表現に情報伝達上の支障が認められない。"],
    ["C", "25 · 20", "課題を無視せず、書き手の主張が、根拠とともに述べられている。しかし、その根拠の妥当性、構成、表現などに不適切な点が認められる。"],
    ["D", "10", "書き手の主張や構成が認められない。あるいは、主張や構成が認められても、課題との関連性が薄い。また、表現にかなり不適切な点が認められる。"],
    ["NA", "0", "採点がなされるための条件を満たさない。"],
  ];
  const SELF = [50, 45, 40, 35, 30, 25, 20, 10, 0];
  const lenOf = (t) => String(t || "").replace(/\r?\n/g, "").length;
  const essayOf = (p) => (p && typeof p === "object" ? p : {});
  // 원고지(가로 20칸) 미리보기: 단락 첫 칸 비우기, 행 첫 칸에 오는 句読点·닫는 괄호는 앞 행 끝 칸에 함께(일반적 관례)
  const NOHEAD = "、。，．）」』】〕？！ー…";
  function genkouHTML(text, cols) {
    cols = cols || 20;
    const lines = [];
    for (const para of String(text || "").split(/\r?\n/)) {
      if (!para.trim()) continue;
      let cells = Array.from(para.replace(/^[ 　]*/, ""));
      cells.unshift("");   // 단락 첫 칸 비움
      let row = [];
      for (let i = 0; i < cells.length; i++) {
        const ch = cells[i];
        if (row.length === cols) {
          if (NOHEAD.includes(ch)) { row[cols - 1] += ch; continue; }
          lines.push(row); row = [];
        }
        row.push(ch);
      }
      if (row.length) lines.push(row);
    }
    const n = lines.length * cols;
    return `<div class="eju-gk" style="--cols:${cols}" aria-label="원고지 미리보기 ${lines.length}행">${lines.map((r) => `<div>${Array.from({ length: cols }, (_, i) => `<span>${esc(r[i] || "")}</span>`).join("")}</div>`).join("")}</div><p class="eju-gk-n">원고지 ${lines.length}행 (${n}칸) · 가로 ${cols}칸 미리보기</p>`;
  }
  function themesHTML(sec, it, p, lock) {
    return `<ol class="eju-themes">${(it.themes || []).map((t, i) => `<li class="${p.t === i ? "on" : ""}"><button type="button" class="eju-theme" data-es="${sec}:${it.n}:${i}" aria-pressed="${p.t === i}"${lock ? " disabled" : ""}><span class="eju-tno">${i + 1}</span><b lang="ja">${esc(t.title || "")}</b><span class="eju-pick">${p.t === i ? "이 테마로 써요" : "이 테마 고르기"}</span></button><div class="eju-prompt" lang="ja">${esc(t.prompt || "").replace(/\n/g, "<br>")}</div></li>`).join("")}</ol>`;
  }
  C.defineType("essay", {
    scored: false,
    optionCount: () => 0,
    isCorrect: () => false,
    render(c) {
      const it = c.it, p = essayOf(c.picked);
      const lock = c.mode === "review" || c.reveal || !(api() && api().editable(c.sec, it.n));
      const [lo, hi] = it.chars || [400, 500];
      const n = lenOf(p.text);
      const stem = `<div class="tp-stem eju-wstem"><span class="tp-num eju-qno">${esc(it.no || "記述")}</span><div lang="ja"><p class="eju-wdir">${esc(it.directions || `次の二つのテーマのうち、どちらか一つを選んで、${lo}〜${hi}字程度で書いてください（句読点を含む）。`)}</p></div></div>` + themesHTML(c.sec, it, p, lock);
      let body;
      if (!lock) {
        body = `<div class="eju-write"><textarea class="eju-ta" data-es-text="${c.sec}:${it.n}" lang="ja" rows="12" spellcheck="false" placeholder="${p.t == null ? "먼저 위에서 테마를 고르세요. " : ""}일본어로 쓰세요. 단락을 바꿀 때만 줄을 바꿔요.">${esc(p.text || "")}</textarea>
          <div class="eju-cc"><b data-es-n>${n}</b>자 <span class="eju-cc-r${n >= lo && n <= hi ? " in" : n > hi ? " over" : ""}" data-es-r>${lo}–${hi}자 정도</span><button type="button" class="tp-btn sm ghost" data-es-gk="${c.sec}:${it.n}">원고지로 보기</button></div>
          <div class="eju-gkbox" data-es-gkbox hidden></div></div>`;
      } else {
        body = `<div class="eju-write done"><div class="eju-cc"><b>${n}</b>자${p.t != null ? ` · 테마 ${p.t + 1}` : " · 테마 미선택"}</div>${p.text ? genkouHTML(p.text) : '<p class="tp-hint">쓴 글이 없어요.</p>'}</div>`;
      }
      return { stem, opts: [], body };
    },
    omrRow(o) {
      const p = essayOf(o.p), n = lenOf(p.text);
      const st = o.reveal ? (p.self != null ? `자기 채점 ${p.self}` : "자기 채점 전") : p.t != null ? `테마 ${p.t + 1}` : "테마 미선택";
      return `<div class="tp-orow eju-orow eju-ow" data-orow="${o.sec}:${o.it.n}"><button class="tp-onum" data-goto="${o.sec}:${o.it.n}">${esc(o.it.no || "記述")}</button><span class="eju-ochips"><i class="${p.t != null ? "on" : ""}">${st}</i><i class="${n ? "on" : ""}">${n}자</i></span></div>`;
    },
    exp(it, picked, c) {
      const p = essayOf(picked);
      const rub = `<table class="eju-rub"><caption>공식 채점 수준 <a href="https://www.jasso.go.jp/ryugaku/eju/about/score/writing.html" target="_blank" rel="noopener">JASSO 記述問題の採点基準</a></caption><thead><tr><th>수준</th><th>점수</th><th>기준(원문)</th></tr></thead><tbody>${RUBRIC.map((r) => `<tr><th>${r[0]}</th><td>${r[1]}</td><td lang="ja">${esc(r[2])}</td></tr>`).join("")}</tbody></table>`;
      const chk = (it.checklist_ko || []).map((x, i) => `<li><label><input type="checkbox" data-es-chk="${i}"> <span>${esc(x)}</span></label></li>`).join("");
      const samples = (it.samples || []).map((s) => `<details class="eju-sample"><summary>테마 ${s.theme + 1} 예시 답안 · ${esc(s.level)} 수준 (${s.score}점 상당) · ${lenOf(s.text)}자</summary><div class="eju-stext" lang="ja">${esc(s.text).replace(/\n/g, "<br>")}</div><p class="eju-scom">${esc(s.comment_ko || "")}</p></details>`).join("");
      const rules = (it.genkou_rules_ko || []).length ? `<details class="eju-sample"><summary>원고지 쓰는 법</summary><ul class="eju-rules">${it.genkou_rules_ko.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></details>` : "";
      const outl = (it.themes || []).map((t, i) => (t.outline_ko ? `<details class="eju-sample"><summary>테마 ${i + 1} 구성 예시</summary><p class="eju-scom">${esc(t.outline_ko)}</p></details>` : "")).join("");
      const canSelf = c && (c.mode === "review" || c.mode === "practice");
      const self = canSelf ? `<div class="eju-self" data-es-self="${c.sec}:${it.n}"><b>자기 채점</b><span class="tp-hint">위 기준과 체크리스트로 내 글의 수준을 골라 보세요. 결과의 記述 점수에 들어가요(비공식).</span><div class="eju-self-b">${SELF.map((v) => `<button type="button" class="tp-btn sm${p.self === v ? " primary" : ""}" data-es-score="${c.sec}:${it.n}:${v}" aria-pressed="${p.self === v}">${v}</button>`).join("")}</div>${p.self != null ? `<p class="eju-self-v">내 자기 채점: <b>${p.self}</b> / 50</p>` : ""}</div>` : "";
      return `<div class="tp-exp eju-exp eju-wexp"><b>記述은 자동 채점하지 않아요</b> — 실제 시험은 채점 기준에 따라 0–50점(0·10·20·25·30·35·40·45·50)으로 매겨요.
        ${rub}${chk ? `<h4 class="eju-h4">스스로 점검하기</h4><ul class="eju-chk">${chk}</ul>` : ""}${self}
        <h4 class="eju-h4">예시 답안·구성</h4>${samples}${outl}${rules}
        <p class="tp-hint eju-hook" data-essay-agent hidden></p></div>`;   /* [eju-agent] 나중에 Agent 첨삭(크레딧) 단추 자리 — 지금은 숨김 */
    },
  });
  // 자기 채점 저장: 연습은 답 객체에, 실전 결과는 풀이 기록(history)의 secs.W와 essay에
  function saveSelf(sec, n, v) {
    const A = api(); if (!A) return;
    if (A.mode === "practice") {
      const p = Object.assign({}, essayOf(A.get(sec, n)), { self: v });
      const pr = A.prac(); if (pr) { pr.ans[sec] = pr.ans[sec] || {}; pr.ans[sec][n] = p; A.save(); }
      A.refresh(sec, n);
      return;
    }
    const run = A.run(); if (!run || !run.result) return;
    const res = run.result;
    res.ans[sec] = res.ans[sec] || {};
    res.ans[sec][n] = Object.assign({}, essayOf(res.ans[sec][n]), { self: v });
    res.secs[sec] = Object.assign({}, res.secs[sec] || {}, { s: v, max: 50, c: 0, n: 0, self: true });
    if (res.extra) res.extra.essay = v;
    A.save();
    const hist = C.load(A.histKey);
    if (hist && Array.isArray(hist.history)) {
      const h = hist.history.find((x) => x.at === res.at && x.id === res.id);
      if (h) { h.secs = res.secs; h.ans = res.ans; h.extra = res.extra; h.essay = v; C.store(A.histKey, hist); }
    }
    A.refresh(sec, n);
    resultPanel(res);
  }

  /* ---------- 추정 환산 (비공식) ---------- */
  C.defineScoring("estimate-eju", (ctx, rule) => {
    const r = C.scoring["per-item"](ctx, rule);
    const est = {};
    let tot = 0, mx = 0;
    for (const s of rule.scaled || []) {
      const x = r.secs[s.sec];
      if (!x) continue;   // [choose-sections] 고르지 않은 영역(理科 3과목 중 2과목)은 환산에서 뺀다
      const v = x && x.max ? Math.round((x.s / x.max) * s.max) : 0;
      est[s.sec] = { v, max: s.max, name: s.name || s.sec };
      tot += v; mx += s.max;
    }
    for (const w of rule.essay || []) {   // 記述: 자기 채점 전에는 0/50으로 두고 결과에서 고름
      r.secs[w] = Object.assign({ c: 0, n: 0, s: 0, max: 50 }, { self: true });
    }
    r.extra = { est, estTotal: tot, estMax: mx, essay: null };
    r.grade = { label: `추정 ${tot}`, sub: `/${mx} · 비공식 환산` };
    return r;
  });
  function resultPanel(res) {
    const A = api(); if (!A || !res || !res.extra || !res.extra.est) return;
    const X = A.X;
    const old = document.getElementById("eju-est"); if (old) old.remove();
    const rows = X.sections.map((s) => {
      const r = res.secs[s.id] || {}, e = res.extra.est[s.id];
      if (r.self) return `<tr><th>${esc(s.name)}</th><td>${res.extra.essay != null ? `<b>${res.extra.essay}</b> / 50` : '<a href="#" data-eju-goself="' + s.id + '">자기 채점하기</a>'}</td><td>—</td><td>0–50 (채점 기준)</td></tr>`;
      return `<tr><th>${esc(s.name)}</th><td><b>${r.s}</b> / ${r.max}${r.max !== r.n ? `<small> · ${r.c}/${r.n}문항</small>` : ""}</td><td>${e ? `<b>${e.v}</b> / ${e.max}` : "—"}</td><td>${e ? `0–${e.max} (척도 점수)` : ""}</td></tr>`;
    }).join("");
    const html = `<section class="eju-est" id="eju-est" aria-labelledby="eju-est-h"><h3 id="eju-est-h">원점수와 추정 환산 점수 <span class="eju-unoff">비공식</span></h3>
      <div class="eju-tw"><table><thead><tr><th>영역</th><th>원점수</th><th>추정 환산</th><th>실제 점수 범위</th></tr></thead><tbody>${rows}</tbody>
      <tfoot><tr><th>합계</th><td>${res.total} / ${res.max}</td><td><b>${res.extra.estTotal}</b> / ${res.extra.estMax}</td><td>${X.scoring && X.scoring.range ? esc(X.scoring.range) : ""}</td></tr></tfoot></table></div>
      <p class="tp-note">EJU 실제 점수는 원점수가 아니라, 회차마다 다른 문제의 난이도를 항목반응이론으로 맞춘(등화) <b>척도 점수</b>예요(JASSO 「得点等化」). 여기 추정 환산은 정답률을 0–${(Object.values(res.extra.est)[0] || {}).max || 200} 범위에 그대로 옮긴 참고값이라 실제 점수와 다를 수 있어요. 점수만 나오고, 필요한 점수는 대학마다 달라요.</p></section>`;
    const anchor = document.querySelector(".tp-result .tp-secs");
    if (anchor) anchor.insertAdjacentHTML("afterend", html);
    // 記述 카드: 0/50 대신 자기 채점 상태
    X.sections.forEach((s) => {
      const r = res.secs[s.id]; if (!r || !r.self) return;
      const card = [...document.querySelectorAll(".tp-sec-card")].find((c) => c.querySelector(".name") && c.querySelector(".name").textContent === s.name);
      if (!card) return;
      card.classList.add("eju-wcard");
      const b = card.querySelector("b"); if (b) b.innerHTML = res.extra.essay != null ? `${res.extra.essay}<small> / 50</small>` : `—<small> / 50</small>`;
      const sub = card.querySelector(".sub"); if (sub) sub.textContent = res.extra.essay != null ? "자기 채점(비공식)" : "해설에서 자기 채점";
      const bar = card.querySelector(".tp-bar i"); if (bar) bar.style.width = (res.extra.essay != null ? res.extra.essay / 50 : 0) * 100 + "%";
    });
  }

  /* ---------- 듣기 연속 재생 (영역 flow:"audio", 실전 모드) ---------- */
  const audio = new Audio();
  let flowT = null, graceT = null;
  function clipsOf(A, s) {
    const out = [];
    for (const p of s.parts) {
      if (p.intro_audio) out.push({ src: p.intro_audio, dur: +p.intro_dur || 0, nums: [], label: p.label || "" });
      for (const it of p.items || []) if (it.audio) out.push({ src: it.audio, dur: +it.audio_dur || 0, nums: [it.n], label: String(it.no || it.n) });
      for (const st of p.sets || []) if (st.audio) out.push({ src: st.audio, dur: +st.audio_dur || 0, nums: st.items.map((x) => x.n), label: st.items.map((x) => x.no || x.n).join("·") });
    }
    return out;
  }
  const flowSec = (A) => A && A.X && A.X.sections.find((s) => s.flow === "audio" && s.id === A.tab);
  function flowState(A) { const run = A.run(); run.flow = run.flow || {}; const f = run.flow[A.tab] || (run.flow[A.tab] = { i: 0, cur: -1, done: false }); return f; }
  function flowBar(A, s) {
    const f = flowState(A), list = clipsOf(A, s);
    const total = list.reduce((a, c) => a + c.dur, 0) || 1;
    const before = list.slice(0, Math.max(0, f.cur >= 0 ? f.cur : f.i)).reduce((a, c) => a + c.dur, 0);
    const playing = !audio.paused && audio.dataset.sec === s.id;
    let st, btn;
    if (f.done) { st = "음성이 모두 끝났어요"; btn = `<button type="button" class="tp-btn primary sm" data-eju-flow="submit">지금 제출하고 채점</button>`; }
    else if (playing) { const c = list[f.cur]; st = `재생 중 · ${esc(c ? c.label : "")}${c && c.nums.length ? "번" : ""}`; btn = `<button type="button" class="tp-btn ghost sm" data-eju-flow="stuck" title="소리가 멈췄을 때만">소리가 안 나요</button>`; }
    else if (f.cur >= 0 || f.i > 0) { const nx = list[f.cur >= 0 ? f.cur + 1 : f.i]; st = `멈춤 · 다음 ${esc(nx ? nx.label : "")}${nx && nx.nums.length ? "번" : ""}부터`; btn = `<button type="button" class="tp-btn primary sm" data-eju-flow="resume">이어서 듣기</button>`; }
    else { st = `음성 ${list.length}개 · 약 ${Math.round(total / 60)}분`; btn = `<button type="button" class="tp-btn primary sm" data-eju-flow="start">듣기 시작</button>`; }
    return `<div class="eju-flow" id="eju-flow" data-sec="${s.id}" aria-live="polite"><div class="eju-flow-h"><b>${esc(s.name)}</b><span id="eju-flow-st">${st}</span>${btn}</div>
      <div class="tp-progress eju-flow-p" aria-hidden="true"><i id="eju-flow-bar" style="width:${(before / total) * 100}%"></i></div>
      <p class="eju-flow-n">실제 시험처럼 음성은 <b>한 번만</b>, 순서대로 이어서 나와요. 멈추거나 되돌릴 수 없고, 중간에 끊긴 문항은 다시 들을 수 없어요. ${A.X.flow_end_note ? esc(A.X.flow_end_note) : ""}</p></div>`;
  }
  function drawFlow(A) {
    const s = flowSec(A), paper = document.getElementById("paper");
    if (!s || !paper || A.mode !== "exam" || !A.run() || A.run().phase !== "run") return;
    paper.classList.add("eju-flowing");
    const old = document.getElementById("eju-flow"); if (old) old.remove();
    paper.insertAdjacentHTML("afterbegin", flowBar(A, s));
    markNow(A, s);
  }
  function markNow(A, s) {
    const f = flowState(A), list = clipsOf(A, s), c = list[f.cur];
    document.querySelectorAll(".tp-q.eju-now").forEach((x) => x.classList.remove("eju-now"));
    if (c && !audio.paused) c.nums.forEach((n) => { const q = document.getElementById(`q-${s.id}-${n}`); if (q) q.classList.add("eju-now"); });
  }
  function playFrom(A, s, i) {
    const f = flowState(A), list = clipsOf(A, s);
    clearTimeout(flowT);
    if (i >= list.length) { f.done = true; f.cur = -1; A.save(); audio.pause(); drawFlow(A); startGrace(A); return; }
    f.cur = i; f.i = i + 1; A.save();
    const c = list[i];
    audio.dataset.sec = s.id;
    audio.src = A.base + c.src;
    audio.onended = () => {
      if (window.MocklabApp && window.MocklabApp.cacheAfterPlay) window.MocklabApp.cacheAfterPlay(audio.currentSrc);
      flowT = setTimeout(() => { const B = api(); if (B && B.run() && B.run().phase === "run") playFrom(B, s, i + 1); }, 700);
    };
    const total = list.reduce((a, x) => a + x.dur, 0) || 1, before = list.slice(0, i).reduce((a, x) => a + x.dur, 0);
    audio.ontimeupdate = () => { const b = document.getElementById("eju-flow-bar"); if (b) b.style.width = Math.min(100, ((before + audio.currentTime) / total) * 100) + "%"; };
    audio.play().catch(() => {});
    drawFlow(A);
    if (c.nums.length) { const q = document.getElementById(`q-${s.id}-${c.nums[0]}`); if (q && !q.contains(document.activeElement)) q.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }
  }
  function startGrace(A) {
    clearInterval(graceT);
    let left = +(A.X.flow_grace == null ? 20 : A.X.flow_grace);
    const tick = () => {
      const st = document.getElementById("eju-flow-st");
      if (st) st.textContent = `음성이 끝났어요 · ${left}초 뒤 자동 제출 (${A.X.flow_grace_text || "실제 시험은 聴解 음성이 끝나면 日本語 시험이 끝나요"})`;   // [jlpt] 시험별 안내(flow_grace_text)
      if (left-- <= 0) { clearInterval(graceT); const B = api(); if (B) B.submit(); }
    };
    tick(); graceT = setInterval(tick, 1000);
  }

  /* ---------- 일본어 문제지: lang·글꼴 ---------- */
  function markJa(root) {
    (root || document).querySelectorAll("#paper .tp-stem, #paper .tp-doc, #paper .tp-passage, #paper .tp-opts, #paper .ex-src, #paper .tp-script, #paper .tp-dir").forEach((el) => { if (!el.closest(".tp-exp")) el.setAttribute("lang", "ja"); });
  }

  /* ---------- 이벤트 ---------- */
  window.addEventListener("mocklab:exam-render", (ev) => {
    const d = ev.detail || {}, A = api();
    if (d.X && d.X.lang === "ja") markJa();
    // 일본어 문제지: EJU 일본어 사전 팝업(lookup-ja.js) — 실전에서도 쓸 수 있고 결과에 '사전 사용 N회'
    if (d.X && d.X.lang === "ja" && !window.MocklabJa && !document.getElementById("lk-ja-run")) {
      const s = document.createElement("script"); s.id = "lk-ja-run"; s.src = "../assets/lookup-ja.js"; s.defer = true; s.dataset.root = "main";
      document.body.appendChild(s);
    }
    typeset(d.app || document);
    if (d.view === "run") drawFlow(A);
    else if (d.view !== "item") { audio.pause(); clearTimeout(flowT); clearInterval(graceT); }
    if (d.view === "result") resultPanel(d.res);
    if (d.view === "item" && A && A.mode === "exam" && A.run() && A.run().phase === "run") markNow(A, flowSec(A) || { id: "" , parts: [] });
  });
  document.addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-dg],[data-es],[data-es-score],[data-es-gk],[data-eju-flow],[data-eju-goself]");
    if (!b) return;
    const A = api(); if (!A) return;
    if (b.dataset.dg) { const [s, n, L, v] = b.dataset.dg.split(":"); mark(s, n, L, v); return; }
    if (b.dataset.es) {
      const [s, n, t] = b.dataset.es.split(":");
      if (!A.editable(s, +n)) return;
      const ta = document.querySelector(`[data-es-text="${s}:${n}"]`);   // 아직 저장 전(입력 직후)인 글도 함께
      const p = Object.assign({}, essayOf(A.get(s, +n)), { t: +t }, ta ? { text: ta.value } : {});
      A.set(s, +n, p);
      return;
    }
    if (b.dataset.esScore) { const [s, n, v] = b.dataset.esScore.split(":"); saveSelf(s, +n, +v); return; }
    if (b.dataset.esGk) {
      const box = b.closest(".eju-write").querySelector("[data-es-gkbox]"), ta = b.closest(".eju-write").querySelector("textarea");
      if (!box) return;
      box.hidden = !box.hidden; b.textContent = box.hidden ? "원고지로 보기" : "원고지 닫기";
      if (!box.hidden) box.innerHTML = genkouHTML(ta ? ta.value : "");
      return;
    }
    if (b.dataset.ejuGoself) { ev.preventDefault(); const t = document.querySelector(`[data-rtab="${b.dataset.ejuGoself}"]`); if (t) t.click(); setTimeout(() => { const x = document.querySelector(".eju-self"); if (x) x.scrollIntoView({ block: "center" }); }, 50); return; }
    if (b.dataset.ejuFlow) {
      const s = flowSec(A); if (!s) return;
      const f = flowState(A), act = b.dataset.ejuFlow;
      if (act === "start") playFrom(A, s, 0);
      else if (act === "resume") playFrom(A, s, f.cur >= 0 ? f.cur + 1 : f.i);   // 끊긴 문항은 다시 듣지 않음
      else if (act === "stuck") audio.play().catch(() => {});
      else if (act === "submit") { clearInterval(graceT); A.submit(); }
    }
  });
  // 서술형 입력: 다시 그리지 않고 저장(포커스 유지)
  let taT = null;
  document.addEventListener("input", (ev) => {
    const ta = ev.target.closest && ev.target.closest("[data-es-text]");
    if (!ta) return;
    const A = api(); if (!A) return;
    const [s, n] = ta.dataset.esText.split(":");
    const it = (A.find(s, +n) || {}).it || {};
    const [lo, hi] = it.chars || [400, 500];
    const v = ta.value, k = lenOf(v), w = ta.closest(".eju-write");
    const nb = w.querySelector("[data-es-n]"); if (nb) nb.textContent = k;
    const rb = w.querySelector("[data-es-r]"); if (rb) rb.className = "eju-cc-r" + (k >= lo && k <= hi ? " in" : k > hi ? " over" : "");
    const gk = w.querySelector("[data-es-gkbox]"); if (gk && !gk.hidden) gk.innerHTML = genkouHTML(v);
    clearTimeout(taT);
    taT = setTimeout(() => {
      const p = Object.assign({}, essayOf(A.get(s, +n)), { text: v });
      if (!v && p.t == null) A.set(s, +n, null, { silent: true }); else A.set(s, +n, p, { silent: true });
      const ro = document.querySelector(`[data-orow="${s}:${n}"] .eju-ochips i:last-child`); if (ro) { ro.textContent = k + "자"; ro.className = k ? "on" : ""; }
    }, 250);
  });
  // 숫자 마킹 키보드: 줄에 포커스가 있을 때 − 0–9 · Backspace/Delete 지움 · 위아래 화살표로 줄 이동
  document.addEventListener("keydown", (ev) => {
    const row = ev.target.closest && ev.target.closest("[data-dgrow]");
    if (!row || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const [s, n, L] = row.dataset.dgrow.split(":");
    const A = api(); if (!A) return;
    let k = ev.key === "−" || ev.key === "Subtract" ? "-" : ev.key;
    if (SYMS.includes(k)) {
      ev.preventDefault();
      const cur = Object.assign({}, A.get(s, +n) || {}); cur[L] = k;
      if (A.set(s, +n, cur)) { const rows = [...document.querySelectorAll(`[data-dgrow^="${s}:${n}:"]`)]; const i = rows.findIndex((r) => r.dataset.dgrow === `${s}:${n}:${L}`); const nx = rows[i + 1] || rows[i]; if (nx) nx.focus(); }
    } else if (k === "Backspace" || k === "Delete") {
      ev.preventDefault();
      const cur = Object.assign({}, A.get(s, +n) || {}); delete cur[L];
      A.set(s, +n, Object.keys(cur).length ? cur : null);
      const r2 = document.querySelector(`[data-dgrow="${s}:${n}:${L}"]`); if (r2) r2.focus();
    } else if (k === "ArrowDown" || k === "ArrowUp") {
      const rows = [...document.querySelectorAll(`[data-dgrow^="${s}:${n}:"]`)];
      const i = rows.indexOf(row), nx = rows[i + (k === "ArrowDown" ? 1 : -1)];
      if (nx) { ev.preventDefault(); nx.focus(); }
    }
  });
  window.addEventListener("pagehide", () => { try { audio.pause(); } catch (e) {} });

  C.eju = { richHTML, typeset, genkouHTML, lenOf, RUBRIC, digitsPoints, clipsOf, audio };   // audio: 점검(재생 순서·속도)용
})();
