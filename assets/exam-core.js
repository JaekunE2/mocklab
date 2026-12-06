/* 모의고사랩 공용 시험 코어 (과목 무관)
   - 화면 조각·아이콘, 저장(localStorage), 시간 표시
   - 문항 유형 부품(defineType): mcq · error-spot · audio-mcq · source-based (+ 세트 머리: passage-set)
   - 채점 규칙(defineScoring): per-item · pass-fail · grade-bands (TEPS는 estimate-teps를 teps.js에서 등록)
   - OMR 답안지 · 문제지/해설 목록 · 답안지 서랍 · 카운트다운 · 풀이 기록 · 우클릭 사전 연동
   - 범용 실행기 Runner: content/exams/ITEM_SCHEMA.md 형식의 시험을 그대로 실행 (exam/run.html)
   TEPS 실행기(teps.js)는 이 코어 위에 청해 연속 재생·65분 블록·추정 점수만 얹는다.
   주의: 여기 마크업(tp-* 클래스)을 바꾸면 TEPS 화면도 바뀐다 → 개발 점검 스크립트 teps_golden.py(README 참고)로 확인 */
(function (global) {
  "use strict";

  /* ---------- 기본 도구 ---------- */
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const attr = (s) => esc(s).replace(/"/g, "&quot;");
  const blank = (s) => esc(s).replace(/_{3,}/g, '<span class="tp-blank" aria-label="빈칸"></span>');
  const load = (k) => { try { return JSON.parse(localStorage.getItem(k)) || null; } catch (e) { return null; } };
  const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const fmt = (s) => { s = Math.max(0, Math.round(s)); return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0"); };
  const ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
  const svg = (d, extra = "") => `<svg class="tp-ic" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${extra}>${d}</svg>`;
  const IC = {
    play: svg('<path d="M5 3.5v9l7-4.5z" fill="currentColor" stroke="none"/>'),
    vol: svg('<path d="M2.5 6h2.5l3.5-3v10L5 10H2.5z"/><path d="M11 5.5a3.5 3.5 0 0 1 0 5M12.8 3.6a6 6 0 0 1 0 8.8"/>'),
    up: svg('<path d="M4 10l4-4 4 4"/>'),
    check: svg('<path d="M3.5 8.5l3 3 6-7"/>'),
    back: svg('<path d="M10 4L6 8l4 4"/>'),
    redo: svg('<path d="M3 8a5 5 0 1 0 1.5-3.5M3 2.5V5h2.5"/>'),
    next: svg('<path d="M6 4l4 4-4 4"/>'),
  };

  /* ---------- 문항 유형 부품 ----------
     def.render(ctx) → { stem, opts, hideText?, after? }
       ctx: { sec, part, it, set, picked, reveal, mode, showText, base }
       stem  : 선택지 앞에 놓일 HTML (번호·발문·자료)
       opts  : 선택지 HTML 배열 (이미 이스케이프된 것)
       after : 채점 후(reveal)에만 선택지 뒤에 붙는 HTML (예: 듣기 스크립트)
     def.isCorrect(it, picked) : 기본은 picked === it.a
     def.optionCount(it)       : OMR 칸 수 */
  const TYPES = Object.create(null);
  function defineType(name, def) {
    TYPES[name] = Object.assign({
      isCorrect: (it, p) => p === it.a,
      optionCount: (it) => (it.options || it.segments || it.sentences || []).length,
    }, def);
    return TYPES[name];
  }
  const typeDef = (name) => TYPES[name] || TYPES.mcq;
  const stemRow = (n, inner) => `<div class="tp-stem"><span class="tp-num">${n}.</span>${inner}</div>`;
  /* [plugin-hooks] 화면 번호: it.no(공식 해답 번호·"I 問1" 등)가 있으면 그것, 없으면 it.n (n은 시험 안에서 겹치지 않는 내부 번호) */
  const numOf = (it) => (it.no != null && it.no !== "" ? esc(it.no) : it.n);
  /* [/plugin-hooks] */
  const ptsHTML = (it) => (it.pts ? ` <span class="ex-pts">[${+it.pts}점]</span>` : "");
  const linesHTML = (lines) => `<div class="tp-lines">${lines.map((l) => `<div><b>${esc(l.spk)}:</b>${blank(l.text)}</div>`).join("")}</div>`;

  // 자료(사료 원문·사진·지도·연표 등): 출처 표기 필수
  function sourceHTML(src, base, reveal) {   // [kh-img] reveal: 채점 후·연습 확인 후 — 그림의 전체 출처(이름·링크)를 보여 줌
    if (!src) return "";
    const list = Array.isArray(src) ? src : [src];
    return list.map((s) => {
      let body = "";
      if (s.kind === "image" || s.src) {
        const url = /^(https?:)?\//.test(s.src || "") ? s.src : (base || "") + (s.src || "");
        body = `<img src="${attr(url)}" alt="${attr(s.alt || "자료 그림")}" loading="lazy"${s.width ? ` width="${+s.width}"` : ""}${s.height ? ` height="${+s.height}"` : ""}`
          /* [kh-img] 사진 자료: 눌러서 크게 보기(app.js → img-zoom.js). 풀이 중에는 답이 드러날 수 있는 이름·링크를 넣지 않는다 */
          + (s.zoom === false || /\.svg$/i.test(s.src || "") ? "" : ` decoding="async" data-zoom tabindex="0" title="눌러서 크게 보기" data-credit="${attr(reveal && s.reveal_credit ? s.reveal_credit : [s.credit, s.license].filter(Boolean).join(" · "))}"${reveal && s.href ? ` data-href="${attr(s.href)}"` : ""}`)
          + `>`;
        if (s.zoom !== false && !/\.svg$/i.test(s.src || "")) body = `<span class="ex-zoomwrap">${body}<span class="ex-zoomhint" aria-hidden="true">크게 보기</span></span>`;
        /* [/kh-img] */
      }
      /* [fidelity] heading: 안내문·チラシ 제목 · sub: 소제목(■…) · head: true면 표 첫 줄을 머리글(th)로 · box: true면 チラシ처럼 테두리 상자
         blocks: [{sub, text, rows, head, note}, …] — 한 상자 안에 소제목·글·표를 차례로 (情報検索의 안내문) */
      const blockHTML = (b) => (b.sub ? `<div class="ex-src-sub">${esc(b.sub)}</div>` : "")
        + (b.text ? `<blockquote class="ex-src-text">${blank(b.text)}</blockquote>` : "")
        + (b.rows ? `<table class="ex-src-table"><tbody>${b.rows.map((r, ri) => `<tr>${r.map((c) => (b.head && ri === 0 ? `<th scope="col">${esc(c)}</th>` : `<td>${esc(c)}</td>`)).join("")}</tr>`).join("")}</tbody></table>` : "")
        + (b.note ? `<div class="ex-src-note">${esc(b.note)}</div>` : "");
      if (s.heading) body += `<div class="ex-src-title">${esc(s.heading)}</div>`;
      body += blockHTML(s) + (s.blocks || []).map(blockHTML).join("");
      /* [/fidelity] */
      let cap = [s.caption ? esc(s.caption) : "", s.credit ? `<span class="ex-credit">출처: ${esc(s.credit)}${s.license ? ` · ${s.license_url ? `<a href="${attr(s.license_url)}" target="_blank" rel="noopener license">${esc(s.license)}</a>` : esc(s.license)}` : ""}</span>` : ""].filter(Boolean).join(" ");
      /* [kh-img] 채점 후: 그림 이름·원 출처 링크(이용 조건 표시) */
      if (reveal && (s.reveal_credit || s.href)) cap += `<span class="ex-credit ex-credit-full">${esc(s.reveal_credit || "")}${s.href ? ` <a href="${attr(s.href)}" target="_blank" rel="noopener">원본 보기</a>` : ""}</span>`;
      /* [/kh-img] */
      return `<figure class="ex-src${s.kind === "image" || s.src ? " img" : ""}${s.box ? " box" : ""}">${s.label ? `<span class="ex-src-label">${esc(s.label)}</span>` : ""}${body}${cap ? `<figcaption>${cap}</figcaption>` : ""}</figure>`;
    }).join("");
  }

  // 4·5지선다: 대화문 / 문장 빈칸 / 지문(+질문) / 질문만
  defineType("mcq", {
    render(c) {
      const it = c.it;
      let stem = "";
      if (it.dialogue) stem = stemRow(numOf(it), linesHTML(it.dialogue));
      else if (it.stem) stem = stemRow(numOf(it), `<span>${blank(it.stem)}${ptsHTML(it)}</span>`);
      else if (it.passage) {
        stem = stemRow(numOf(it), `<div class="tp-passage" style="flex:1">${blank(it.passage)}</div>`);
        if (it.source) stem += sourceHTML(it.source, c.base);   // [fidelity] 그래프·표·지도 등 자료(passage 뒤, 발문 앞)
        if (it.passage_after) stem += `<div class="tp-stem"><span class="tp-num"></span><div class="tp-passage" style="flex:1">${blank(it.passage_after)}</div></div>`;   // 자료 뒤 설명문
        if (it.question) stem += `<div class="tp-stem"><span class="tp-num"></span><span>${esc(it.question)}${ptsHTML(it)}</span></div>`;
      } else {
        if (it.question) stem = stemRow(numOf(it), `<span>${esc(it.question)}${ptsHTML(it)}</span>`);
        if (it.source) stem += sourceHTML(it.source, c.base);   // [fidelity] 발문 뒤에 그림·표
      }
      return { stem, opts: (it.options || []).map(esc) };
    },
  });
  // 틀린 곳 찾기 / 흐름에 맞지 않는 문장: 선택지가 곧 문장 조각
  defineType("error-spot", {
    render(c) {
      const it = c.it;
      if (it.sentences || it.lead) {
        return { stem: stemRow(it.n, `<span class="tp-passage" style="flex:1">${esc(it.lead || it.instruction || "")}</span>`), opts: (it.sentences || it.segments || []).map((s) => esc(typeof s === "string" ? s : s.text)) };
      }
      const ins = it.instruction ? esc(it.instruction) + ptsHTML(it)
        : it.kind === "dialogue" ? "Find the part that is grammatically incorrect." : "Find the sentence that is grammatically incorrect.";
      return { stem: stemRow(it.n, `<span>${ins}</span>`), opts: it.segments.map((s) => (typeof s === "string" ? esc(s) : (s.spk ? `<b>${esc(s.spk)}:</b> ` : "") + esc(s.text))) };
    },
  });
  // 듣기 문항: 재생 버튼 + (연습에서) 선택지 숨김 + 채점 후 스크립트
  function scriptHTML(it, set) {
    let h = '<div class="tp-script">';
    if (it.context) h += `<div class="ctx">${esc(it.context)}</div>`;
    if (it.prompt) h += it.prompt.map((l) => `<div><b>${esc(l.spk)}:</b> ${esc(l.text)}</div>`).join("");
    const talk = it.talk || (set && set.talk);
    if (talk) h += `<div>${esc(talk.text)}</div>`;
    if (it.transcript) h += `<div>${esc(it.transcript)}</div>`;
    if (it.question) h += `<div><b>Q:</b> ${esc(it.question)}</div>`;
    return h + "</div>";
  }
  defineType("audio-mcq", {
    render(c) {
      const it = c.it, set = c.set;
      const src = set ? set.audio : it.audio;
      let stem = `<div class="tp-stem"><span class="tp-num">${numOf(it)}.</span><span><button class="tp-btn sm" data-play="${esc(src)}">${IC.play}듣기</button>`;
      if (set) stem += `<span class="tp-setnote">${set.items.map((x) => x.n).join("·")}번 묶음 담화</span>`;
      stem += `</span></div>`;
      /* [plugin-hooks] 문제지에 인쇄되는 상황·질문(print)과 그림·표(source) — EJU 聴読解. printed: 선택지도 문제지에 인쇄(소리로만 아님) */
      if (it.print) stem += `<div class="tp-stem ex-print"><span class="tp-num"></span><span>${esc(it.print)}</span></div>`;
      if (it.source) stem += sourceHTML(it.source, c.base, c.reveal);
      const hide = !it.printed && ((c.mode === "practice" && !c.showText) || (c.mode === "exam" && !!c.audioOnly));
      return { stem, opts: it.options.map(esc), hideText: hide /* practice: X.audio_only */, after: scriptHTML(it, set) };
      /* [/plugin-hooks] */
    },
  });
  // 자료 제시형: 발문 → 자료(원문·그림·표, 출처) → 선택지
  defineType("source-based", {
    render(c) {
      const it = c.it;
      return { stem: stemRow(numOf(it), `<span>${esc(it.question || "")}${ptsHTML(it)}</span>`) + sourceHTML(it.source, c.base, c.reveal /* [kh-img] */), opts: (it.options || []).map(esc) };
    },
  });
  // 세트 머리(지문 세트·공유 자료): 한 번만 찍는다
  function setHeadHTML(st, base) {
    if (st.source) return sourceHTML(st.source, base);
    if (st.doc) return `<div class="tp-doc">${st.title ? `<div class="tp-doc-title">${esc(st.title)}</div>` : ""}${esc(st.doc)}</div>`;
    return "";
  }

  /* ---------- 문항·문제지 렌더 ---------- */
  function optsHTML(sec, it, opts, o) {
    // o: {picked, reveal, hideText, letters}
    const L = o.letters;
    const bare = o.hideText && !o.reveal;
    let h = `<ul class="tp-opts${bare ? " bare" : ""}">`;
    opts.forEach((t, i) => {
      let cls = "tp-opt";
      if (o.reveal) { if (i === it.a) cls += " is-ans"; else if (i === o.picked) cls += " is-wrong"; }
      const txt = bare ? "" : `<span>${t}</span>`;
      h += `<li><button class="${cls}" data-pick="${sec}:${it.n}:${i}" aria-pressed="${o.picked === i}"${o.reveal ? ' aria-disabled="true"' : ""}${bare ? ` aria-label="${it.n}번 (${L[i]})"` : ""}><span class="let">${L[i]}</span>${txt}</button></li>`;
    });
    return h + "</ul>";
  }
  function expHTML(it, picked, L) {
    const v = picked === undefined ? '<span class="bad">미응답</span>' : picked === it.a ? '<span class="ok">정답</span>' : `<span class="bad">오답 (${L[picked]})</span>`;
    return `<div class="tp-exp">${v}<b>정답 (${L[it.a]})</b> — ${esc(it.e || "")}</div>`;
  }
  // 문항 하나. ctx: {sec, part, it, set, ans, mode("exam"|"review"|"practice"), checked, kind, letters, showText, base, meta(it)}
  function itemHTML(c) {
    const it = c.it, picked = c.ans[it.n];
    const reveal = c.mode === "review" || (c.mode === "practice" && c.checked);
    const r = typeDef(c.kind).render(Object.assign({}, c, { picked, reveal }));
    let h = `<div class="tp-q" id="q-${c.sec}-${it.n}">` + r.stem;
    /* [plugin-hooks] 문항 유형이 답 칸을 직접 그리면(r.body: 숫자 마킹·서술형) 선택지 목록 대신 그것, 해설도 유형의 exp가 있으면 그것 */
    if (r.body != null) h += r.body;
    else h += optsHTML(c.sec, it, r.opts, { picked, reveal, hideText: r.hideText, letters: c.letters });
    if (reveal && r.after) h += r.after;
    const xp = typeDef(c.kind).exp;
    if (reveal) h += c.meta(it) + (xp ? xp(it, picked, c) : expHTML(it, picked, c.letters));
    /* [/plugin-hooks] */
    else if (c.mode === "practice") h += `<div class="tp-meta"><button class="tp-btn sm" data-check="${c.sec}:${it.n}"${picked === undefined ? " disabled" : ""}>${IC.check}정답 확인</button></div>`;
    return h + "</div>";
  }
  // 문제지(영역 하나). o: {sec, parts, ans, mode, filter, label(p), dir(p), item(p, it, st), base}
  function paperHTML(o) {
    let h = "";
    const seen = new Set();
    for (const p of o.parts) {
      let body = "";
      const each = (it, st) => {
        if (o.filter === "wrong" && o.ans[it.n] === it.a) return;
        if (st && !seen.has(st)) { seen.add(st); body += setHeadHTML(st, o.base); }
        body += o.item(p, it, st);
      };
      for (const it of p.items || []) each(it, null);
      for (const st of p.sets || []) for (const it of st.items) each(it, st);
      if (!body) continue;
      h += `<section class="tp-paper${o.mode !== "exam" && o.mode !== "practice" ? " tp-reveal" : ""}"><p class="tp-dir"><b>${o.label(p)}</b>${esc(o.dir(p) || "")}</p>${body}</section>`;
    }
    return h || '<p class="tp-hint">표시할 문항이 없습니다.</p>';
  }

  /* ---------- OMR 답안지 ----------
     secs: [{id, c(색 코드 L/V/G/R), name(머리 글), label(버튼 읽기용, 없으면 name), items:[it], nopt(it)}], ans: {secId: {n: i}}
     opts: {locked:Set, reveal, now:{sec, nums}, letters} */
  function omrHTML(secs, ans, opts) {
    const L = opts.letters;
    let h = "";
    for (const sec of secs) {
      const its = sec.items, a = ans[sec.id] || {};
      const locked = opts.locked && opts.locked.has(sec.id);
      const done = its.filter((it) => a[it.n] !== undefined).length;
      const half = Math.ceil(its.length / 2);
      let wide = 0;
      const row = (it) => {
        const p = a[it.n];
        /* [plugin-hooks] 유형이 답안지 줄을 직접 그림(숫자 마킹 등): sec.row(it, p, {reveal, locked, now}) → HTML 또는 null */
        if (sec.row) { const cr = sec.row(it, p, { reveal: !!opts.reveal, locked: !!(locked || opts.reveal), now: !!(opts.now && opts.now.sec === sec.id && opts.now.nums.includes(it.n)) }); if (cr != null) return cr; }
        /* [/plugin-hooks] */
        const k = sec.nopt ? sec.nopt(it) : 4;
        wide = Math.max(wide, k);
        let rc = "";
        if (opts.reveal) rc = p === it.a ? "" : " r-bad";
        if (opts.now && opts.now.sec === sec.id && opts.now.nums.includes(it.n)) rc += " now";
        return `<div class="tp-orow${rc}"><button class="tp-onum" data-goto="${sec.id}:${it.n}" aria-label="${sec.label || sec.name} ${numOf(it)}번">${numOf(it)}</button>` +
          Array.from({ length: k }, (_, i) => `<button class="tp-bub${p === i ? " on" : ""}${opts.reveal && i === it.a && p !== it.a ? " ans" : ""}" data-pick="${sec.id}:${it.n}:${i}" aria-label="${sec.label || sec.name} ${it.n}번 (${L[i]})" aria-pressed="${p === i}"${locked || opts.reveal ? " disabled" : ""}>${L[i]}</button>`).join("") + "</div>";
      };
      const grid = `<div>${its.slice(0, half).map(row).join("")}</div><div>${its.slice(half).map(row).join("")}</div>`;
      h += `<div class="tp-omr-sec${locked ? " locked" : ""}${wide > 4 ? " n" + wide : ""}" data-c="${sec.c}"><h3><span><i class="dot"></i>${sec.name}</span><b>${locked ? "잠김 · " : ""}${done}/${its.length}</b></h3>
        <div class="tp-omr-grid">${grid}</div></div>`;
    }
    return h;
  }

  /* ---------- 답 고르기 ---------- */
  function toggleAnswer(a, n, i) { if (a[n] === i) delete a[n]; else a[n] = i; }
  // 같은 문항의 모든 버튼(문제지 선택지·답안지 칸·청해 마킹 칸)을 맞춘다
  function syncPick(sec, n, val) {
    document.querySelectorAll(`[data-pick^="${sec}:${n}:"]`).forEach((b) => {
      const on = val === +b.dataset.pick.split(":")[2];
      b.setAttribute("aria-pressed", on);
      if (b.classList.contains("tp-bub")) b.classList.toggle("on", on);
    });
  }

  /* ---------- 답안지 서랍(모바일) + 화면 틀 ---------- */
  const Sheet = {
    open: false,
    toggleHTML() { return `<button class="tp-sheet-toggle" data-act="sheet" aria-expanded="${this.open}" aria-controls="tp-sheet-body"><span class="lbl">답안지</span>${IC.up}</button>`; },
    toggle(btn) {
      this.open = !this.open;
      const sd = btn.closest(".tp-side"); if (sd) sd.classList.toggle("open", this.open);
      btn.setAttribute("aria-expanded", this.open);
    },
    close() {
      this.open = false;
      const sd = $(".tp-side"); if (sd) sd.classList.remove("open");
      const tg = $(".tp-sheet-toggle"); if (tg) tg.setAttribute("aria-expanded", "false");
    },
  };
  function shellHTML(mainHTML, sideHead, omr, actions = "") {
    return `<div class="tp-layout"><div class="tp-main">${mainHTML}</div>
      <aside class="tp-side${Sheet.open ? " open" : ""}" aria-label="답안지"><div class="tp-side-head">${sideHead}${Sheet.toggleHTML()}</div>
      <div class="tp-side-body" id="tp-sheet-body"><div class="tp-side-actions">${actions}</div><div class="tp-omr" id="omr">${omr}</div></div></aside></div>`;
  }

  /* ---------- 타이머 ---------- */
  // left(): 남은 초. 1초마다 #clock 갱신, low초 미만이면 경고색, 0이면 onEnd
  function countdown(o) {
    const id = setInterval(() => {
      const s = o.left();
      const c = $(o.el || "#clock"); if (c) { c.textContent = fmt(s); c.classList.toggle("low", s < (o.low == null ? 300 : o.low)); }
      if (s <= 0) { clearInterval(id); o.onEnd(); }
    }, 1000);
    return { stop: () => clearInterval(id) };
  }

  /* ---------- 채점 규칙 ----------
     fn(ctx, rule) → { secs:{id:{c,n,s,max}}, total, max, grade?:{label,sub}, pass? }
     ctx: { sections:[{id, items}], ans, isCorrect(it,p) } */
  const SCORING = Object.create(null);
  function defineScoring(name, fn) { SCORING[name] = fn; }
  function score(rule, ctx) {
    const fn = SCORING[rule && rule.type] || SCORING["per-item"];
    return fn(ctx, rule || {});
  }
  function perItem(ctx, rule) {
    const out = { secs: {}, total: 0, max: 0 };
    for (const s of ctx.sections) {
      const r = { c: 0, n: s.items.length, s: 0, max: 0 };
      for (const it of s.items) {
        /* [plugin-hooks] ctx.skip(it): 채점하지 않는 문항(서술형 자기 채점) · ctx.points(it, p) → {got, max}: 부분 점수(숫자 마킹 묶음별 배점) */
        if (ctx.skip && ctx.skip(it)) { r.n--; continue; }
        const p = (ctx.ans[s.id] || {})[it.n];
        const ip = ctx.points ? ctx.points(it, p) : null;
        if (ip) { r.max += ip.max; r.s += ip.got; if (ctx.isCorrect(it, p)) r.c++; continue; }
        /* [/plugin-hooks] */
        const pts = +it.pts || +rule.default_pts || 1;
        r.max += pts;
        if (ctx.isCorrect(it, p)) { r.c++; r.s += pts; }
      }
      out.secs[s.id] = r; out.total += r.s; out.max += r.max;
    }
    return out;
  }
  defineScoring("per-item", perItem);
  defineScoring("pass-fail", (ctx, rule) => {
    const r = perItem(ctx, rule);
    r.pass = r.total >= +rule.pass;
    r.grade = { label: r.pass ? "합격" : "불합격", sub: `기준 ${rule.pass}점` };
    return r;
  });
  defineScoring("grade-bands", (ctx, rule) => {
    const r = perItem(ctx, rule);
    const bands = (rule.bands || []).slice().sort((a, b) => b.min - a.min);
    const b = bands.find((x) => r.total >= x.min);
    r.pass = !!b;
    r.grade = b ? { label: b.label, sub: b.sub || `${b.min}점 이상` } : { label: rule.fail_label || "등급 외", sub: bands.length ? `${bands[bands.length - 1].min}점 미만` : "" };
    return r;
  });

  /* ---------- 풀이 기록 ---------- */
  function pushHistory(key, entry) {
    const hist = load(key) || { history: [] };
    if (!Array.isArray(hist.history)) hist.history = [];
    hist.history.push(entry);
    store(key, hist);
    return hist;
  }
  const historyOf = (key, id) => ((load(key) || { history: [] }).history || []).filter((h) => id == null || h.id === id);
  // 문항별 결과(통합 오답·약점 유형 분석용): [{s, n, tag, ok, p, pts}]
  function itemResults(sections, ans, tagOf, isCorrect, skip) {
    const out = [];
    for (const s of sections) for (const it of s.items) {
      if (skip && skip(it)) continue;   // [plugin-hooks] 채점하지 않는 문항
      const p = (ans[s.id] || {})[it.n];
      out.push({ s: s.id, n: it.n, tag: tagOf(it) || "", ok: isCorrect(it, p), p: p === undefined ? null : p, pts: +it.pts || 1 });
    }
    return out;
  }

  /* ---------- [review-tools] 시험별 학습 도구 설정(옵트인) ----------
     시험 플러그인(jlpt.js 등)이 defineReview(cfg)로 등록하면, 범용 실행기에서 cfg.match(X, E)가 참인 시험만
     선택지 지우기 · 문항별 시간(코치) · 틀린 이유가 켜진다. 등록하지 않은 시험(EJU·한국사·한양대 등)은 화면·저장이 그대로.
     cfg: {id, match(X,E), strike:true|fn(it,sid,X), pace(it,X)→초(0=코치 안 함), paceKey, paceName, paceLink:{href,label},
           groups:[{id,name}], group(it)→id, causes:[{id,label,groups:"a b",tip}], lessons:{group:{cause:[레슨 id]}},
           whyKey, lessonIndex(레슨 색인 json 주소), lessonHref(id), listenNote} */
  const REVIEWS = [];
  function defineReview(cfg) { if (cfg && cfg.id && !REVIEWS.some((r) => r.id === cfg.id)) REVIEWS.push(cfg); return cfg; }

  /* ---------- 우클릭 사전 연동: 찾은 단어를 진행 중인 풀이에 남긴다 ---------- */
  function trackLookups(getTarget, save) {
    window.addEventListener("mocklab:lookup", (ev) => {
      const w = ev.detail && ev.detail.word; if (!w) return;
      const t = getTarget();
      if (!t) return;
      t.lookups = t.lookups || {};
      t.lookups[w.toLowerCase()] = (t.lookups[w.toLowerCase()] || 0) + 1;
      save();
    });
  }

  /* ======================================================================
     범용 실행기: exam/run.html?e=<시험>&t=<회차>[&mode=practice][&q=<번호>]
     데이터: exam/data/<시험>/<회차>.json (ITEM_SCHEMA.md)
     ====================================================================== */
  const Runner = {
    boot(opts) {
      opts = opts || {};
      const qs = new URLSearchParams(location.search);
      // 나만의 모의고사(Agent 창에서 만든 시험): ?src=user&t=<id> 또는 ?e=my&t=<id> → 에이전트 서버 /api/my-exams/<id>
      // [community-hook] 커뮤니티 모의고사: ?src=community&id=<id> (또는 ?e=community&t=<id>) → 백엔드 /api/community/data/<id>
      const COMMUNITY = qs.get("src") === "community" || qs.get("e") === "community";
      const E = qs.get("src") === "user" ? "my" : COMMUNITY ? "community" : (qs.get("e") || "").replace(/[^a-z0-9-]/gi, "");
      const USER_EXAM = E === "my";
      const TID = (qs.get("t") || qs.get("id") || "").replace(/[^a-z0-9-]/gi, "");   // [community-hook] id= 도 받음
      const MODE = qs.get("mode") === "practice" ? "practice" : "exam";
      const BASE = opts.dataBase || (opts.base || "data/") + E + "/";   // practice: 맞춤 모의고사는 사이트 루트 기준 경로(opts.dataBase)
      const HIST_KEY = `mocklab-exam-${E}-v1`, RUN_KEY = `mocklab-exam-${E}-run-${TID}`, PRAC_KEY = `mocklab-exam-${E}-practice-${TID}`;
      const app = $(opts.app || "#app");
      const narrowRV = () => { try { return matchMedia("(max-width:760px)").matches ? "wrong" : "all"; } catch (e) { return "all"; } };   // 모바일 해설은 틀린 문항부터(11-27 UI 길이)
      let X = null, run = null, prac = null, tab = null, tick = null, armed = false, reviewFilter = narrowRV();
      let OL = "abcd", BL = "abcd";
      /* [choose-sections] X.choose = {n, of:[영역 id], label}: 실전에서 of 가운데 n개만 골라 푼다(EJU 理科 3과목 중 2과목). 연습 모드는 모두.
         고른 영역은 run.pick에 남고, 그동안 X.sections는 고른 영역만(X._all = 전체) */
      let pickPending = [];
      const applyPick = (pick) => { if (!X || !X.choose) return; X._all = X._all || X.sections; X.sections = pick ? X._all.filter((s) => !X.choose.of.includes(s.id) || pick.includes(s.id)) : X._all; };
      function chooseHTML() {
        const c = X.choose, all = X._all || X.sections;
        const boxes = all.filter((s) => c.of.includes(s.id)).map((s) => `<label class="tp-choose-o"><input type="checkbox" data-choose="${attr(s.id)}"${pickPending.includes(s.id) ? " checked" : ""}> <span>${esc(s.name)}</span></label>`).join("");
        return `<fieldset class="tp-choose"><legend>${esc(c.label || "풀 영역")} ${c.n}개 고르기</legend>${boxes}<p class="tp-hint" data-choose-hint>${pickPending.length === c.n ? "준비됐어요" : `${c.n}개를 골라 주세요 (지금 ${pickPending.length}개)`}</p></fieldset>`;
      }
      /* [/choose-sections] */
      const clip = new Audio();
      /* practice> 맞춤 모의고사 확장(X.play_once): 실전 모드에서 듣기 음성은 한 번만 재생 */
      const markPlayed = () => {
        if (!X || !X.play_once || MODE !== "exam" || !run || !run.played) return;
        app.querySelectorAll("[data-play]").forEach((btn) => { if (run.played[btn.dataset.play]) { btn.disabled = true; btn.textContent = "들었어요"; } });
      };
      const playOnce = (b) => {
        if (!X || !X.play_once || MODE !== "exam" || !run || run.phase !== "run") return true;
        run.played = run.played || {};
        if (run.played[b.dataset.play]) return false;
        run.played[b.dataset.play] = 1; saveRun(); setTimeout(markPlayed, 0);
        return true;
      };
      /* <practice */

      const secById = (id) => X.sections.find((s) => s.id === id);
      const itemsOf = (s) => { const out = []; for (const p of s.parts) { for (const it of p.items || []) out.push(it); for (const st of p.sets || []) for (const it of st.items) out.push(it); } return out; };
      const kindOf = (it) => it.type || (it.segments || it.sentences ? "error-spot" : it.audio ? "audio-mcq" : it.source ? "source-based" : "mcq");
      const isCorrect = (it, p) => typeDef(kindOf(it)).isCorrect(it, p);
      const nopt = (it) => typeDef(kindOf(it)).optionCount(it);
      const tagOf = (it) => it.tag || "";
      /* [plugin-hooks] 유형별 배점(def.points)·채점 제외(def.scored === false)·답안지 줄(def.omrRow) */
      const pointsOf = (it, p) => { const d = typeDef(kindOf(it)); return d.points ? d.points(it, p) : null; };
      const unscored = (it) => typeDef(kindOf(it)).scored === false;
      const ptsOf = (it) => (unscored(it) ? 0 : (pointsOf(it, undefined) || { max: +it.pts || 1 }).max);
      const omrRow = (sid) => (it, p, o) => { const d = typeDef(kindOf(it)); return d.omrRow ? d.omrRow(Object.assign({ it, p, sec: sid }, o)) : null; };
      /* [/plugin-hooks] */
      const secList = () => X.sections.map((s) => ({ id: s.id, items: itemsOf(s) }));
      const omrSecs = (only) => X.sections.filter((s) => !only || only.includes(s.id)).map((s) => ({ id: s.id, c: (s.color || "l").toUpperCase(), name: esc(s.name + (s.en ? " " + s.en : "")), items: itemsOf(s), nopt, row: omrRow(s.id) }));
      const count = (s) => itemsOf(s).length;
      const answered = (st, s) => Object.keys(st.ans[s.id] || {}).length;
      const timed = () => X.timing && X.timing.mode !== "none";
      const seq = () => X.timing && X.timing.mode === "sequential";
      const secMinutes = (s) => +s.minutes || 0;
      // 음성 흐름 영역(flow:"audio")은 실제 시험처럼 음성이 끝날 때 끝난다: 제한 시간 = max(안내 시간, 음성 합계 + 클립 간격 + 유예 + 1분)
      const secLimit = (s) => {
        let m = secMinutes(s);
        if (s && s.flow === "audio") {
          let sec = +(X.flow_grace == null ? 20 : X.flow_grace), n = 0;
          for (const p of s.parts || []) {
            if (p.intro_audio) { sec += +p.intro_dur || 0; n++; }
            for (const it of p.items || []) if (it.audio) { sec += +it.audio_dur || 0; n++; }
            for (const st of p.sets || []) if (st.audio) { sec += +st.audio_dur || 0; n++; }
          }
          m = Math.max(m, Math.ceil((sec + n * 0.7) / 60) + 1);
        }
        return m;
      };
      const totalMinutes = () => (X.timing && +X.timing.minutes) || X.sections.reduce((a, s) => a + secMinutes(s), 0);
      const meta = (it) => `<div class="tp-meta"><span class="tp-chip">${esc(tagOf(it))}</span>${it.pts ? `<span>배점 ${+it.pts}점</span>` : ""}${it.level ? `<span>난이도 <span class="lvl" aria-label="${it.level}/3">${"●".repeat(it.level)}${"○".repeat(3 - it.level)}</span></span>` : ""}</div>`;
      const partLabel = (s, p, i) => esc(p.label || (s.parts.length > 1 || p.part ? "Part " + ROMAN[p.part || i + 1] : s.name));

      function paper(s, ans, mode, checked, filter) {
        const idx = new Map(s.parts.map((p, i) => [p, i]));
        return paperHTML({
          sec: s.id, parts: s.parts, ans, mode, filter, base: BASE,
          label: (p) => partLabel(s, p, idx.get(p)), dir: (p) => p.directions || "",
          item: (p, it, st) => itemOut({ sec: s.id, part: p.part, it, set: st, ans, mode, checked: checked && checked.has(s.id + ":" + it.n), kind: kindOf(it), letters: OL, showText: prac && prac.showText, audioOnly: X.audio_only /* practice */, base: BASE, meta }),
        });
      }

      /* 실전 */
      const newRun = () => ({ phase: "intro", ans: Object.fromEntries(X.sections.map((s) => [s.id, {}])), secIdx: 0, end: 0, startedAt: Date.now() });
      const saveRun = () => store(RUN_KEY, run);
      /* [result-extras] 영역별 걸린 시간: 지금 보고 있는 영역(탭)에 머문 시간을 run.tt[영역]에 더한다(창을 닫은 동안은 세지 않음) */
      const trackTime = (next) => {
        if (!run || run.phase !== "run") return;
        const now = Date.now();
        if (run.tabAt && run.ttSec) { const d = now - run.tabAt; if (d > 0 && d < 3 * 3600e3) { run.tt = run.tt || {}; run.tt[run.ttSec] = (run.tt[run.ttSec] || 0) + d; } }
        run.ttSec = next || null; run.tabAt = next ? now : 0;
      };
      document.addEventListener("visibilitychange", () => { if (!run || run.phase !== "run" || MODE !== "exam") return; if (document.hidden) { const t = run.ttSec; trackTime(null); run.ttSec = t; } else if (run.ttSec) { run.tabAt = Date.now(); } });
      /* [/result-extras] */
      const left = () => Math.max(0, (run.end - Date.now()) / 1000);

      function histHTML(list) {
        if (!list.length) return "";
        return `<div class="ex-hist"><h3>지난 풀이</h3><ol>${list.slice(-5).reverse().map((h) => `<li><span>${new Date(h.at).toLocaleDateString("ko-KR")}</span><b>${h.total}<small>/${h.max}</small></b>${h.grade ? `<em>${esc(h.grade.label)}</em>` : ""}</li>`).join("")}</ol></div>`;
      }
      function rulesHTML() {
        const r = X.scoring || {};
        const lines = [];
        if (!timed()) lines.push("시간 제한 없이 풀어요. 다 풀면 제출하고 채점하세요.");
        else if (seq()) lines.push(`영역마다 정해진 시간이 있어요. 다음 영역으로 넘어가면 앞 영역 답안은 <b>고칠 수 없어요</b>.`);
        else lines.push(`전체 <b>${totalMinutes()}분</b> 안에 영역을 오가며 원하는 순서로 풀어요. 시간이 끝나면 자동 제출돼요.`);
        lines.push("답은 문제지의 선택지나 오른쪽(모바일은 아래) 답안지에 마킹해요. 같은 칸을 다시 누르면 지워져요.");
        if (r.type === "grade-bands" && r.bands) lines.push(`채점은 문항별 배점의 합이고, 등급은 ${r.bands.slice().sort((a, b) => b.min - a.min).map((b) => `${esc(b.label)} ${b.min}점`).join(" · ")} 이상이에요.`);
        else if (r.type === "pass-fail") lines.push(`${r.pass}점 이상이면 합격이에요.`);
        if (X.notice) lines.push(esc(X.notice));
        return `<ul class="tp-rules">${lines.map((l) => `<li><span>${l}</span></li>`).join("")}</ul>`;
      }
      function renderIntro() {
        const resume = run && run.phase === "run";
        const steps = X.sections.map((s, i) => {
          const pts = itemsOf(s).reduce((a, it) => a + ptsOf(it), 0);   // [plugin-hooks] ptsOf
          return `<li><span class="k">${i + 1}</span><b>${esc(s.name)}</b><span>${count(s)}문항${s.desc ? " · " + esc(s.desc) : ""}</span><em>${secMinutes(s) ? secMinutes(s) + "분" : ""}<small>배점 ${pts}</small></em></li>`;
        }).join("");
        app.innerHTML = `<div class="tp-stage">
          <div class="tp-stage-part">실전 모드 · ${esc(X.title)}</div>
          <div class="tp-intro">
            <div class="tp-intro-main">
              <h2>시작하기 전에</h2>
              <ol class="tp-steps">${steps}</ol>
              ${rulesHTML()}
            </div>
            <div class="tp-ready">
              <h3>${timed() ? `제한 시간 ${totalMinutes()}분` : "시간 제한 없음"}</h3>
              <p class="tp-hint">${itemsOf({ parts: X.sections.flatMap((s) => s.parts) }).length}문항 · 만점 ${X.sections.reduce((a, s) => a + itemsOf(s).reduce((b, it) => b + ptsOf(it), 0), 0)}점</p>
              ${resume ? `<p class="tp-resume">풀던 시험이 있어요${timed() ? ` · ${fmt(left())} 남음` : ""}</p>` : ""}
              ${X.choose && !resume ? chooseHTML() : ""}
              <div class="tp-ready-go">${resume ? `<button class="tp-btn primary lg block" data-act="resume">이어서 풀기</button><button class="tp-btn block" data-act="restart">처음부터 다시</button>` : `<button class="tp-btn primary lg block" data-act="start"${X.choose && pickPending.length !== X.choose.n ? " disabled" : ""}>시험 시작</button>`}
                <a class="tp-btn block" href="?e=${E}&amp;t=${TID}&amp;mode=practice">문항별 연습</a>
                ${opts.home ? `<a class="tp-btn ghost block" href="${attr(opts.home)}">${esc(opts.homeLabel || "시험 목록")}</a>` : ""}</div>
              ${histHTML(historyOf(HIST_KEY, TID))}
            </div>
          </div>
        </div>`;
        fire("intro");   // [plugin-hooks]
      }
      function startRun() {
        run.phase = "run"; run.secIdx = 0;
        run.end = timed() ? Date.now() + (seq() ? secLimit(X.sections[0]) : totalMinutes()) * 60000 : 0;
        run.title = X.title; run.total = X.sections.reduce((a, s) => a + count(s), 0);   // 홈 '이어서 풀기' 카드용
        tab = X.sections[0].id; run.tt = {}; trackTime(tab);   // [result-extras]
        saveRun(); renderRun();
        runEvent("start");   // [community-hook]
      }
      // [community-hook] 응시 시작·제출 알림 → account.js가 서버 응시 토큰(포인트·순위표)에 쓴다. 나만의 모의고사(my)·브라우저 맞춤 시험은 보내지 않는다
      function runEvent(type, res) {
        if (USER_EXAM || opts.loadExam) return;
        const kind = COMMUNITY ? "community" : "official";
        const n = X.sections.reduce((a, s) => a + answered(run, s), 0);
        window.dispatchEvent(new CustomEvent("mocklab:run-" + type, { detail: { kind, exam_id: COMMUNITY ? TID : E + "/" + TID, title: X.title,
          ans: run.ans, answered: n, total: res ? res.total : null, max: res ? res.max : null } }));
      }
      // [/community-hook]
      function lockedSet() {
        if (!seq()) return new Set();
        return new Set(X.sections.filter((s, i) => i !== run.secIdx).map((s) => s.id));
      }
      function renderRun() {
        const cur = seq() ? [X.sections[run.secIdx].id] : X.sections.map((s) => s.id);
        if (!cur.includes(tab)) tab = cur[0];
        const tabs = cur.length > 1 ? `<div class="tp-toolbar"><div class="tp-tabs" role="tablist" aria-label="영역">${cur.map((id) => {
          const s = secById(id);
          return `<button class="tp-tab" role="tab" aria-selected="${tab === id}" data-tab="${id}" data-c="${(s.color || "l").toUpperCase()}">${esc(s.name)}<small>${answered(run, s)}/${count(s)}</small></button>`;
        }).join("")}</div></div>` : "";
        const s = secById(tab);
        const main = tabs + `<div id="paper">${paper(s, run.ans[s.id], "exam")}</div>`;
        const lastSeq = !seq() || run.secIdx === X.sections.length - 1;
        const d = X.sections.reduce((a, x) => a + answered(run, x), 0), n = X.sections.reduce((a, x) => a + count(x), 0);
        const head = `<div class="tp-side-title">답안지<small>${esc(seq() ? s.name : X.title)}</small></div><span class="tp-count" id="tp-count" title="마킹한 문항">${d}<small>/${n}</small></span>
          <div class="tp-clock${timed() && left() < 300 ? " low" : ""}" id="clock">${timed() ? fmt(left()) : "--:--"}</div>
          ${paceHTML() /* [review-tools] */}<p class="tp-side-sub">${timed() ? (seq() ? "이 영역 남은 시간 · 끝나면 다음 영역으로" : "남은 시간 · 시간이 끝나면 자동 제출") : "시간 제한 없음"}</p>`;
        app.innerHTML = shellHTML(main, head, omrHTML(omrSecs(), run.ans, { locked: lockedSet(), letters: BL }),
          lastSeq ? `<button class="tp-btn primary block" data-act="submit" id="btn-submit">제출하고 채점</button>`
            : `<button class="tp-btn primary block" data-act="next-sec" id="btn-next">다음 영역으로${IC.next}</button>`) + "";
        if (RV) { const ac = app.querySelector(".tp-side-actions"); if (ac) ac.insertAdjacentHTML("beforeend", paceToggleHTML()); coachStop(); coachStart(); }   // [review-tools]
        armed = false;
        markPlayed();   // practice
        if (tick) tick.stop();
        if (timed()) tick = countdown({ left, onEnd: () => (seq() && run.secIdx < X.sections.length - 1 ? nextSection() : submit()) });
        fire("run");   // [plugin-hooks]
      }
      function nextSection() {
        run.secIdx++;
        run.end = Date.now() + secLimit(X.sections[run.secIdx]) * 60000;
        tab = X.sections[run.secIdx].id; trackTime(tab); saveRun(); renderRun(); window.scrollTo({ top: 0 });
      }
      const unanswered = () => X.sections.reduce((a, s) => a + count(s) - answered(run, s), 0);

      function submit() {
        if (tick) tick.stop();
        trackTime(null);   // [result-extras]
        coachStop(); if (run) delete run.sx;   // [review-tools] 지운 선택지는 제출하면 지운다
        const sc = score(X.scoring, { sections: secList(), ans: run.ans, isCorrect, points: pointsOf, skip: unscored, X });   // [plugin-hooks] points·skip
        const res = { id: TID, exam: E, title: X.title, at: Date.now(), total: sc.total, max: sc.max, secs: sc.secs, grade: sc.grade || null, pass: sc.pass == null ? null : sc.pass, ans: run.ans,
          items: itemResults(secList(), run.ans, tagOf, isCorrect, unscored), lookups: run.lookups || {}, mode: "exam", tt: run.tt || {} };
        if (sc.extra) res.extra = sc.extra;   // [plugin-hooks] 채점 규칙이 덧붙인 것(예: EJU 추정 환산 점수)
        if (RV && run.it && Object.keys(run.it).length) res.it = run.it;   // [review-tools] 문항별 시간(ms)
        if (opts.decorateResult) opts.decorateResult(res, X);   // practice: 문항별 원래 id(src)·유형 id를 붙인다
        pushHistory(HIST_KEY, res);
        runEvent("submit", res);   // [community-hook]
        run.phase = "done"; run.result = res; saveRun();
        tab = X.sections[0].id; reviewFilter = narrowRV(); Sheet.open = false;
        renderResult(res); window.scrollTo({ top: 0 });
      }
      function tagsHTML(items) {
        const by = {};
        for (const r of items) { if (!r.tag) continue; const b = by[r.tag] || (by[r.tag] = { c: 0, n: 0 }); b.n++; if (r.ok) b.c++; }
        const rows = Object.entries(by).sort((a, b) => a[1].c / a[1].n - b[1].c / b[1].n);
        if (!rows.length) return "";
        return `<div class="ex-tags"><h3>유형별 정답률 <small>낮은 순</small></h3><ul>${rows.map(([t, b]) => `<li><span>${esc(t)}</span><div class="tp-bar"><i style="width:${Math.round((b.c / b.n) * 100)}%"></i></div><b>${b.c}/${b.n}</b></li>`).join("")}</ul></div>`;
      }
      /* [kh-gloss] 풀이 중 사전 사용(용어·단어 조회) — TEPS처럼 풀이 기록의 lookups에 남은 것을 결과에 작게 표시 */
      function lookupsHTML(res) {
        const lk = res.lookups || {}, ws = Object.keys(lk);
        if (!ws.length) return "";
        const n = ws.reduce((a, w) => a + (+lk[w] || 0), 0);
        return `<p class="tp-note ex-lk" data-lookups="${n}"><b>사전 사용 ${n}회</b> · ${ws.length}개 용어 (${ws.slice(0, 6).map(esc).join(", ")}${ws.length > 6 ? " …" : ""}) — 실제 시험에서는 사전을 쓸 수 없어요.</p>`;
      }
      /* [/kh-gloss] */
      /* [result-extras] 영역별 정답률·시간 분석과 결과 카드 (assets/result-extras.js가 있을 때만) */
      function extrasHTML(res, prev) {
        const R = window.MocklabResult;
        if (!R) return "";
        const tt = res.tt || {};
        const pv = prev && prev.secs ? Object.fromEntries(X.sections.filter((s) => prev.secs[s.id] && prev.secs[s.id].n).map((s) => [s.id, prev.secs[s.id].c / prev.secs[s.id].n])) : null;
        return R.panelHTML({ secs: X.sections.map((s) => ({ id: s.id, name: s.name, c: res.secs[s.id].c, n: res.secs[s.id].n, s: res.secs[s.id].s, max: res.secs[s.id].max, color: (s.color || "l").toUpperCase(), ms: tt[s.id] || 0 })),
          prev: pv && Object.keys(pv).length ? pv : null, deltaScore: prev ? +(res.total - prev.total).toFixed(1) : null });
      }
      function shareHTML(res) {
        const R = window.MocklabResult;
        if (!R || USER_EXAM) return "";
        const tt = Object.values(res.tt || {}).reduce((a, b) => a + b, 0);
        const link = COMMUNITY ? new URL(`../community/exam.html?id=${TID}`, location.href).href : opts.loadExam ? "" : new URL(`../exam/${E}-${TID}.html`, location.href).href;
        return R.shareBtn({ title: res.title, score: res.total, max: res.max, grade: res.grade ? res.grade.label : res.pass == null ? "" : res.pass ? "합격" : "불합격", fail: res.pass === false,
          secs: X.sections.map((s) => ({ name: s.name, s: res.secs[s.id].s, max: res.secs[s.id].max, c: res.secs[s.id].c, n: res.secs[s.id].n, color: (s.color || "l").toUpperCase() })),
          date: new Date(res.at).toLocaleDateString("ko-KR"), time: tt >= 60000 ? R.hms(tt) : "", link: link || location.origin + location.pathname.replace(/exam\/run\.html$/, ""), site: location.host });
      }
      /* [/result-extras] */
      function renderResult(res) {
        const hist = historyOf(HIST_KEY, TID);
        const prev = hist.length > 1 ? hist[hist.length - 2] : null;
        const cards = X.sections.map((s) => {
          const r = res.secs[s.id];
          return `<div class="tp-sec-card" data-c="${(s.color || "l").toUpperCase()}"><span class="name">${esc(s.name)}</span><b>${r.s}<small> / ${r.max}</small></b>
            <div class="tp-bar"><i style="width:${r.max ? (r.s / r.max) * 100 : 0}%"></i></div><span class="sub">맞힌 문항 ${r.c}/${r.n}</span></div>`;
        }).join("");
        const bands = ((X.scoring && X.scoring.bands) || []).map((b) => b.min).filter((m) => m > 0 && m < res.max).sort((a, b) => a - b);
        const meter = `<div class="tp-meter" aria-hidden="true"><div class="tp-meter-bar"><i style="width:${(res.total / res.max) * 100}%"></i>${bands.map((c) => `<span class="cut" style="left:${(c / res.max) * 100}%"></span>`).join("")}</div>
          <div class="tp-meter-labels">${[0, ...bands, res.max].map((c) => `<span style="left:${(c / res.max) * 100}%">${c}</span>`).join("")}</div></div>`;
        const delta = prev ? `<span class="tp-delta">지난 풀이 ${prev.total} → 이번 <b class="${res.total >= prev.total ? "up" : "down"}">${res.total}</b></span>` : "";
        const reviewTabs = `<div class="tp-toolbar"><div class="tp-tabs" role="tablist" aria-label="영역별 해설">${X.sections.length > 1 ? X.sections.map((s) => `<button class="tp-tab" role="tab" aria-selected="${tab === s.id}" data-rtab="${s.id}" data-c="${(s.color || "l").toUpperCase()}">${esc(s.name)}<small>${res.secs[s.id].n - res.secs[s.id].c}개 틀림</small></button>`).join("") : ""}</div>
          <button class="tp-filter" aria-pressed="${reviewFilter === "wrong"}" data-act="filter">틀린 문항만</button></div>`;
        const g = res.grade;
        const s = secById(tab) || X.sections[0];
        app.innerHTML = `<div class="tp-layout"><div class="tp-main">
          <section class="tp-paper tp-result">
            <div class="tp-stage-part">채점 결과 · ${esc(res.title)}</div>
            <div class="tp-score"><strong>${res.total}</strong><span class="of">/ ${res.max}점</span>${g ? `<span class="tp-grade${res.pass === false ? " fail" : ""}">${esc(g.label)}<small>${esc(g.sub || "")}</small></span>` : ""}${delta}</div>
            ${meter}
            <div class="tp-secs ex-secs-${Math.min(4, X.sections.length)}">${cards}</div>
            ${reviewPanels(res) /* [review-tools] — 시간 코치·틀린 이유는 접지 않음 */}
            <details class="lab-fold tp-res-more" data-fold="exam-result-detail" data-fold-wide><summary><b>자세한 분석</b><small>영역별 막대·시간 배분 · 유형별 정답률 · 찾아본 낱말</small></summary><div class="lab-fold-b">
            ${extrasHTML(res, prev)}
            ${tagsHTML(res.items || [])}
            ${lookupsHTML(res) /* [kh-gloss] */}
            </div></details>
            ${X.result_note ? `<p class="tp-note">${esc(X.result_note)}</p>` : ""}
            <div class="tp-row"><button class="tp-btn" data-act="restart">${IC.redo}다시 풀기</button><a class="tp-btn" href="?e=${E}&amp;t=${TID}&amp;mode=practice">문항별 연습</a>${shareHTML(res)}${opts.home ? `<a class="tp-btn ghost" href="${attr(opts.home)}">${esc(opts.homeLabel || "시험 목록")}</a>` : ""}</div>
          </section>
          ${reviewTabs}
          <div id="paper">${paper(s, res.ans[s.id], "review", null, reviewFilter)}</div>
        </div>
        <aside class="tp-side${Sheet.open ? " open" : ""}" aria-label="정답표"><div class="tp-side-head"><div class="tp-side-title">정답표<small>채점 완료</small></div><div class="tp-side-score">${res.total}<small> / ${res.max}</small></div><p class="tp-side-sub">${g ? esc(g.label) : ""}</p>${Sheet.toggleHTML()}</div>
          <div class="tp-side-body" id="tp-sheet-body"><div class="tp-side-actions"><div class="tp-legend"><span><i class="sw-ok"></i>초록 테두리 = 정답</span><span><i class="sw-bad"></i>분홍 줄 = 틀린 문항</span></div></div>
          <div class="tp-omr">${omrHTML(omrSecs(), res.ans, { reveal: true, letters: BL })}</div></div></aside></div>`;
        fire("result", { res });   // [plugin-hooks]
      }

      /* 연습 */
      function renderPractice() {
        const s = secById(tab) || X.sections[0];
        tab = s.id;
        const hasAudio = itemsOf(s).some((it) => kindOf(it) === "audio-mcq");
        const tools = hasAudio ? `<label class="tp-tool"><input type="checkbox" id="showtext" ${prac.showText ? "checked" : ""}> 선택지를 글로도 보기</label>` : "";
        const tabs = `<div class="tp-toolbar"><div class="tp-tabs" role="tablist" aria-label="영역">${X.sections.map((x) => `<button class="tp-tab" role="tab" aria-selected="${tab === x.id}" data-tab="${x.id}" data-c="${(x.color || "l").toUpperCase()}">${esc(x.name)}<small>${count(x)}</small></button>`).join("")}</div>${tools}</div>`;
        const checked = new Set(prac.checked);
        const its = itemsOf(s);
        const a = prac.ans[s.id] || (prac.ans[s.id] = {});
        const right = its.filter((it) => checked.has(s.id + ":" + it.n) && isCorrect(it, a[it.n])).length;
        const done = its.filter((it) => checked.has(s.id + ":" + it.n)).length;
        app.innerHTML = shellHTML(tabs + `<div id="paper">${paper(s, a, "practice", checked)}</div>`,
          `<div class="tp-side-title">연습<small>${esc(s.name)}</small></div><div class="tp-clock">${right}<small>/${done}</small></div>
           <p class="tp-side-sub">확인한 문항 중 맞힌 수</p>`,
          omrHTML(omrSecs([s.id]), prac.ans, { letters: BL }),
          `<button class="tp-btn sm" data-act="prac-reset">${IC.redo}이 영역 초기화</button>`);
        fire("practice");   // [plugin-hooks]
      }

      /* ====================================================================
         [review-tools] 선택지 지우기 · 문항별 시간(코치) · 틀린 이유 — RV(시험 설정)가 있을 때만. teps.js [teps-review]를 범용으로 옮긴 것
         저장(모두 try/catch인 load/store):
           run.it = {"A:12": ms}   문항별 걸린 시간(실전). 화면의 읽는 줄(위에서 35%)에 걸린 문항에 1초씩(5초마다 저장), 창을 내리면 세지 않음.
                                   cfg.pace(it)가 0인 문항(듣기 등)은 세지 않는다. 제출하면 결과(res.it)에 남는다(기록 형식에 덧붙임)
           run.sx = {"A:12": [1,3]} 지운 선택지(실전 진행 중에만, 제출하면 지움) · prac.sx 연습(정답 확인·초기화하면 지움)
           cfg.whyKey = {v:1, items:{"<문항 출처 src 또는 시험/회차/영역/번호>": {c:[원인], m:"메모", at}}}
           cfg.paceKey = {on:false}  페이스 표시 끄기(기본 켬) */
      let RV = null;
      const rk = (sid, n) => sid + ":" + n;
      const XIC = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>';
      const msTxt = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
      const rvHost = () => (MODE === "practice" ? prac : run);
      const rvSave = () => (MODE === "practice" ? store(PRAC_KEY, prac) : saveRun());
      /* 선택지 지우기 */
      function struck(sid, n) { const t = rvHost(); const v = t && t.sx && t.sx[rk(sid, n)]; return Array.isArray(v) ? v : []; }
      function strikeOK(sid, it) {
        if (!RV || !RV.strike || !it) return false;
        if (MODE === "practice") { if (!prac || prac.checked.includes(rk(sid, it.n))) return false; }
        else if (!run || run.phase !== "run" || lockedSet().has(sid)) return false;
        // 소리로만 나오는 선택지(글이 없음)는 지울 것이 없다 — audio-mcq의 hideText와 같은 규칙
        if (kindOf(it) === "audio-mcq" && !it.printed && (MODE === "practice" ? !(prac && prac.showText) : !!X.audio_only)) return false;
        return RV.strike === true || !!RV.strike(it, sid, X);
      }
      function addStrike(h, sid, n) {
        const s = new Set(struck(sid, n));
        let k = 0;
        return h.replace(/<li><button class="tp-opt([^"]*)"/g, (m, cls) => {
          const i = k++;
          return `<li><button type="button" class="tr-x" data-tr data-strike="${sid}:${n}:${i}" tabindex="-1" aria-pressed="${s.has(i)}" aria-label="${n}번 (${OL[i]}) ${s.has(i) ? "줄 지우기" : "선택지에 줄 긋기"}" title="선택지에 줄 긋기 · 단축키 X">${XIC}</button><button class="tp-opt${cls}${s.has(i) ? " tr-struck" : ""}"`;
        });
      }
      function paintStrike(sid, n) {
        const s = new Set(struck(sid, n));
        document.querySelectorAll(`[id="q-${sid}-${n}"] [data-strike]`).forEach((b) => {
          const i = +b.dataset.strike.split(":").pop();
          b.setAttribute("aria-pressed", s.has(i));
          b.setAttribute("aria-label", `${n}번 (${OL[i]}) ${s.has(i) ? "줄 지우기" : "선택지에 줄 긋기"}`);
          const o = b.nextElementSibling; if (o && o.classList.contains("tp-opt")) o.classList.toggle("tr-struck", s.has(i));
        });
      }
      function setStrike(sid, n, i, on) {
        const t = rvHost(); if (!t) return;
        const cur = new Set(struck(sid, n));
        if (on === undefined) on = !cur.has(i);
        if (on === cur.has(i)) return;
        on ? cur.add(i) : cur.delete(i);
        t.sx = t.sx && typeof t.sx === "object" ? t.sx : {};
        if (cur.size) t.sx[rk(sid, n)] = [...cur].sort(); else delete t.sx[rk(sid, n)];
        if (!Object.keys(t.sx).length) delete t.sx;
        rvSave();
        paintStrike(sid, n);
      }
      const splitKey = (v) => { const p = String(v).split(":"); const i = +p.pop(), n = +p.pop(); return { s: p.join(":"), n, i }; };
      function toggleStrike(sid, n, i) { const f = findItem(sid, n); if (f && strikeOK(sid, f.it)) setStrike(sid, n, i); }
      // 길게 누르기(터치): 선택지의 글자 동그라미에서만 — 낱말 위 길게 누르기는 사전이 쓴다
      let lp = null, lpEat = false;
      const optOf = (el) => { const o = el && el.closest && el.closest(".tp-opt"); if (!o || !o.dataset.pick || !o.previousElementSibling || !o.previousElementSibling.matches("[data-strike]")) return null; const k = splitKey(o.dataset.pick); const f = findItem(k.s, k.n); return f && strikeOK(k.s, f.it) ? k : null; };
      const lpCancel = () => { if (lp) clearTimeout(lp.timer); lp = null; };
      app.addEventListener("touchstart", (ev) => {
        lpCancel(); lpEat = false;
        if (!RV) return;
        const let_ = ev.target.closest && ev.target.closest(".tp-opt .let");
        const o = let_ && optOf(let_);
        if (!o || ev.touches.length !== 1) return;
        ev.stopPropagation();   // 사전 모듈(document)이 글자를 낱말로 보고 뜻을 띄우지 않게
        const t = ev.touches[0];
        lp = { x: t.clientX, y: t.clientY, o, timer: setTimeout(() => { if (!lp) return; lp = null; lpEat = true; toggleStrike(o.s, o.n, o.i); if (navigator.vibrate) try { navigator.vibrate(12); } catch (e) {} }, 450) };
      }, { passive: true });
      app.addEventListener("touchmove", (ev) => { const t = ev.touches[0]; if (lp && (!t || Math.hypot(t.clientX - lp.x, t.clientY - lp.y) > 10)) lpCancel(); }, { passive: true });
      app.addEventListener("touchend", (ev) => { lpCancel(); if (lpEat && ev.cancelable) ev.preventDefault(); });
      app.addEventListener("touchcancel", lpCancel, { passive: true });
      app.addEventListener("contextmenu", (ev) => {
        if (!RV) return;
        const t = ev.target.closest && ev.target.closest(".tp-opt .let, [data-strike]");
        if (!t) return;
        const o = t.matches("[data-strike]") ? (() => { const k = splitKey(t.dataset.strike); const f = findItem(k.s, k.n); return f && strikeOK(k.s, f.it) ? k : null; })() : optOf(t);
        if (!o) return;
        ev.preventDefault(); ev.stopPropagation();
        if (lp) { lpCancel(); lpEat = true; toggleStrike(o.s, o.n, o.i); return; }
        if (lpEat) return;
        toggleStrike(o.s, o.n, o.i);
      });
      app.addEventListener("click", (ev) => { if (lpEat && ev.target.closest && ev.target.closest(".tp-opt")) { lpEat = false; ev.preventDefault(); ev.stopPropagation(); } }, true);

      /* 문항별 시간 */
      const paceOf = (it) => (RV && RV.pace ? +RV.pace(it, X) || 0 : 0);
      const coachSec = (s) => !!(RV && s && s.flow !== "audio" && itemsOf(s).some((it) => paceOf(it) > 0));
      let coach = null;
      function addItemTime(key, ms) { if (!run || !(ms > 0)) return; run.it = run.it && typeof run.it === "object" ? run.it : {}; run.it[key] = Math.round((run.it[key] || 0) + ms); }
      function activeItem() {
        const list = app.querySelectorAll("#paper .tp-q");
        if (!list.length) return null;
        const line = innerHeight * 0.35;
        let pick = list[list.length - 1];
        for (const q of list) if (q.getBoundingClientRect().bottom > line) { pick = q; break; }
        const m = /^q-(.+)-(\d+)$/.exec(pick.id);
        if (!m) return null;
        const f = findItem(m[1], +m[2]);
        return f && paceOf(f.it) > 0 ? rk(m[1], +m[2]) : null;
      }
      function coachStart() {
        if (coach || !RV || MODE !== "exam" || !run || run.phase !== "run" || !coachSec(secById(tab))) return;
        let last = Date.now(), saved = last;
        coach = setInterval(() => {
          const now = Date.now(), d = now - last; last = now;
          if (!run || run.phase !== "run" || !coachSec(secById(tab))) return coachStop();
          if (!document.hidden && d > 0 && d < 5000) { const k = activeItem(); if (k) addItemTime(k, d); }
          paintPace();
          if (now - saved > 5000) { saved = now; saveRun(); }
        }, 1000);
      }
      function coachStop() { if (coach) clearInterval(coach); coach = null; }
      // 페이스: 지금 풀고 있는 시간 범위(순차 진행이면 이 영역, 아니면 전체)의 모든 문항에 목표가 있을 때만
      const paceScope = () => (seq() ? [X.sections[run.secIdx]] : X.sections);
      const paceOn = () => { const p = RV && RV.paceKey ? load(RV.paceKey) : null; return !(p && p.on === false); };
      const paceAble = () => !!(RV && MODE === "exam" && run && run.phase === "run" && timed() && paceScope().every((s) => s && itemsOf(s).length && itemsOf(s).every((it) => paceOf(it) > 0)));
      function paceMargin() {   // 초: 남은 시간 − 남은(답 안 한) 문항 × 목표. +면 여유, −면 늦음
        let need = 0;
        for (const s of paceScope()) { const a = run.ans[s.id] || {}; for (const it of itemsOf(s)) if (a[it.n] === undefined) need += paceOf(it); }
        return left() - need;
      }
      function paceInner() {
        const m = paceMargin(), a = Math.round(Math.abs(m) / 60);
        const [t, c] = a < 1 ? ["목표대로", ""] : m > 0 ? [`${a}분 여유`, "ok"] : [`${a}분 늦음`, a >= 3 ? "warn" : "late"];
        return `<span class="k">페이스</span><b class="${c}">${t}</b>`;
      }
      const paceHTML = () => (paceAble() ? `<p class="tr-pace" id="tr-pace" data-tr title="남은 시간과, 아직 답하지 않은 문항을 대문별 목표 시간(${esc(RV.paceName || "목표")})으로 푸는 데 드는 시간을 비교해요. 답을 표시한 문항은 푼 것으로 봐요." aria-live="off"${paceOn() ? "" : " hidden"}>${paceInner()}</p>` : "");
      const paceToggleHTML = () => (paceAble() ? `<label class="tr-pace-tg" data-tr><input type="checkbox" data-pace-toggle${paceOn() ? " checked" : ""}> 페이스 표시</label>` : "");
      function paintPace() { const el = document.getElementById("tr-pace"); if (el && !el.hidden && paceAble()) el.innerHTML = paceInner(); }

      /* 틀린 이유 */
      const causeOf = Object.create(null);
      const whyStore = () => { const w = RV && RV.whyKey ? load(RV.whyKey) : null; return w && typeof w === "object" && w.items && typeof w.items === "object" ? w : { v: 1, items: {} }; };
      const whyKeyOf = (sid, it) => it.src || `${E}/${TID}/${sid}/${it.n}`;
      function whyOf(sid, it) {
        const e = whyStore().items[whyKeyOf(sid, it)];
        return { c: e && Array.isArray(e.c) ? e.c.filter((x) => causeOf[x]) : [], m: e && typeof e.m === "string" ? e.m : "" };
      }
      function whySet(sid, it, patch) {
        const w = whyStore(), k = whyKeyOf(sid, it);
        const e = Object.assign(whyOf(sid, it), patch);
        if (!e.c.length && !e.m.trim()) delete w.items[k];
        else w.items[k] = { c: e.c, m: e.m.slice(0, 120), at: Date.now() };
        store(RV.whyKey, w);
      }
      const groupOfIt = (it) => (RV.group ? RV.group(it, X) : "");
      function whyHTML(sid, it) {
        const e = whyOf(sid, it), on = new Set(e.c), g = groupOfIt(it), n = it.n;
        const chips = (RV.causes || []).filter((c) => !c.groups || String(c.groups).split(/\s+/).includes(g)).map((c) => `<button type="button" class="tr-chip" data-why="${sid}:${n}:${c.id}" aria-pressed="${on.has(c.id)}">${esc(c.label)}</button>`).join("");
        return `<div class="tr-why" data-tr><span class="tr-why-k" id="trk-${sid}-${n}">틀린 이유 <small>여러 개 골라도 돼요</small></span><div class="tr-chips" role="group" aria-labelledby="trk-${sid}-${n}">${chips}</div>
          <input class="tr-memo" type="text" maxlength="80" data-why-memo="${sid}:${n}" value="${attr(e.m)}" placeholder="한 줄 메모 (선택)" aria-label="${n}번 메모" autocomplete="off" spellcheck="false"></div>`;
      }
      let LIDX = null, lessonTitles = null;
      const lessonIdx = () => LIDX || (LIDX = (RV.lessonIndex ? fetch(RV.lessonIndex).then((r) => (r.ok ? r.json() : null)) : Promise.resolve(null)).then((j) => Object.fromEntries(((j && j.lessons) || []).map((l) => [l.id, l.title]))).catch(() => ({})));
      function whySumInner(res) {
        const groups = RV.groups || [{ id: "", name: "" }];
        const by = Object.fromEntries(groups.map((g) => [g.id, { g, n: 0, none: 0, cnt: {} }]));
        let tagged = 0, wrongAll = 0;
        for (const s of X.sections) for (const it of itemsOf(s)) {
          if (unscored(it) || isCorrect(it, (res.ans[s.id] || {})[it.n])) continue;
          const b = by[groupOfIt(it)] || by[groups[0].id]; if (!b) continue;
          wrongAll++; b.n++;
          const e = whyOf(s.id, it);
          if (!e.c.length) b.none++; else tagged++;
          e.c.forEach((c) => (b.cnt[c] = (b.cnt[c] || 0) + 1));
        }
        if (!wrongAll) return `<p class="ts-muted">틀린 문항이 없어요.</p>`;
        const order = (RV.causes || []).map((c) => c.id);
        let h = tagged ? "" : `<p class="ts-muted">아래 해설에서 틀린 문항마다 이유를 고르면 묶음별로 모아 볼 수 있고, 이유에 맞는 레슨을 추천해 드려요.</p>`;
        h += `<div class="tr-wrows">` + groups.map((g) => by[g.id]).filter((b) => b.n).map((b) => {
          const top = Object.entries(b.cnt).sort((x, y) => y[1] - x[1] || order.indexOf(x[0]) - order.indexOf(y[0]));
          const chips = top.map(([c, k]) => `<span class="tr-wc">${esc(causeOf[c].label)} <b>${k}</b></span>`).join("") + (b.none ? `<span class="tr-wc none">아직 안 고름 <b>${b.none}</b></span>` : "");
          let rec = "";
          const lead = top.slice(0, 2).map(([c]) => c), L = (RV.lessons || {})[b.g.id] || {};
          if (lead.length) {
            const ids = [...new Set(lead.flatMap((c) => L[c] || []))];
            const links = lessonTitles ? ids.filter((id) => lessonTitles[id]).slice(0, 3).map((id) => `<a href="${attr(RV.lessonHref(id))}">${esc(lessonTitles[id])}</a>`) : [];
            const tips = lead.filter((c) => !(L[c] || []).length).map((c) => esc(causeOf[c].tip || ""));
            if (links.length || tips.length) rec = `<p class="tr-rec"><span>추천</span>${links.join("")}${tips.map((t) => `<em>${t}</em>`).join("")}</p>`;
          }
          return `<div class="tr-wrow" data-group="${attr(b.g.id)}" style="--c:var(--lab-ink)"><div class="tr-wh"><b>${esc(b.g.name)}</b><small>틀린 문항 ${b.n}개</small></div><div class="tr-wcs">${chips}</div>${rec}</div>`;
        }).join("") + `</div>`;
        return h;
      }
      function whySumHTML(res) {
        if (!RV || !RV.causes) return "";
        if (!lessonTitles) lessonIdx().then((t) => { lessonTitles = t || {}; const el = document.getElementById("tr-why-sum"); if (el && run && run.result) el.innerHTML = whySumInner(run.result); });
        return `<section class="ts-panel tr-whysum" data-tr aria-labelledby="tr-why-h"><h3 id="tr-why-h">틀린 이유 <small>해설에서 고른 이유를 묶음별로 모았어요 · 한 문항에 여러 이유를 고를 수 있어요</small></h3><div id="tr-why-sum">${whySumInner(res)}</div><p class="ts-muted tr-lnote">고른 이유와 메모는 이 브라우저에만 저장돼요.</p></section>`;
      }
      /* 결과: 시간 관리 */
      function coachHTML(res) {
        const secs = X.sections.filter(coachSec);
        if (!secs.length) return "";
        const it0 = res.it && typeof res.it === "object" ? res.it : {};
        const tot = (sid, n) => +it0[rk(sid, n)] || 0;
        const lk = RV.paceLink ? ` · <a href="${attr(RV.paceLink.href)}">${esc(RV.paceLink.label)}</a>` : "";
        const head = `<h3 id="tr-coach-h">시간 관리 <small>대문별 목표 시간은 ${esc(RV.paceName || "목표")}이에요(공식 배분이 아님)${lk}</small></h3>`;
        const has = secs.some((s) => itemsOf(s).some((it) => tot(s.id, it.n) > 0));
        if (!has) return `<section class="ts-panel tr-coach" data-tr aria-labelledby="tr-coach-h">${head}<p class="ts-muted">문항별 시간은 이번 업데이트 이후 실전 모드로 시작한 풀이부터 기록돼요.</p></section>`;
        const bar = (ms, tg, max) => `<span class="tr-tbar" aria-hidden="true"><i style="width:${Math.min(100, (ms / max) * 100).toFixed(1)}%"></i><em style="left:${Math.min(100, (tg / max) * 100).toFixed(1)}%"></em></span>`;
        const diff = (ms, tg) => { const d = ms - tg; return Math.abs(d) < 15000 ? `<span class="tr-d">목표와 비슷</span>` : d > 0 ? `<span class="tr-d over">+${msTxt(d)}</span>` : `<span class="tr-d under">−${msTxt(-d)}</span>`; };
        const rows = [], ent = [];
        for (const s of secs) {
          const idx = new Map(s.parts.map((p, i) => [p, i]));
          const parts = s.parts.map((p) => {
            const its = (p.items || []).concat(...(p.sets || []).map((st) => st.items)).filter((it) => paceOf(it) > 0);
            return { label: partLabel(s, p, idx.get(p)), n: its.length, ms: its.reduce((a, it) => a + tot(s.id, it.n), 0), tg: its.reduce((a, it) => a + paceOf(it) * 1000, 0) };
          }).filter((x) => x.n);
          const sm = parts.reduce((a, x) => a + x.ms, 0), stg = parts.reduce((a, x) => a + x.tg, 0);
          rows.push(`<div class="tr-trow sec" style="--c:var(--lab-sec-${esc((s.color || "l").toLowerCase())})"><span class="tr-tn"><b>${esc(s.name)}</b> <small>${parts.reduce((a, x) => a + x.n, 0)}문항</small></span>${bar(sm, stg, Math.max(sm, stg) || 1)}<span class="tr-tv"><b>${msTxt(sm)}</b><small>/ ${msTxt(stg)}</small></span>${diff(sm, stg)}</div>`);
          for (const x of parts) rows.push(`<div class="tr-trow" data-part style="--c:var(--lab-sec-${esc((s.color || "l").toLowerCase())})"><span class="tr-tn">${x.label} <small>${x.n}문항</small></span>${bar(x.ms, x.tg, Math.max(x.ms, x.tg) || 1)}<span class="tr-tv"><b>${msTxt(x.ms)}</b><small>/ ${msTxt(x.tg)}</small></span>${diff(x.ms, x.tg)}</div>`);
          // 오래 걸린 문항: 지문 하나에 문항이 여럿이면 묶어서
          for (const p of s.parts) {
            const groups = (p.items || []).map((it) => [it]).concat((p.sets || []).map((st) => st.items));
            for (const g0 of groups) {
              const g = g0.filter((it) => paceOf(it) > 0); if (!g.length) continue;
              const ms = g.reduce((a, it) => a + tot(s.id, it.n), 0); if (!ms) continue;
              const a = res.ans[s.id] || {};
              const st = g.map((it) => (a[it.n] === undefined ? "미응답" : isCorrect(it, a[it.n]) ? "맞힘" : "틀림"));
              ent.push({ s, n: g[0].n, label: g.length > 1 ? `${numOf(g[0])}–${numOf(g[g.length - 1])}번 <small>같은 지문 · 합계</small>` : `${numOf(g[0])}번`, ms, tg: g.reduce((x, it) => x + paceOf(it) * 1000, 0), st });
            }
          }
        }
        const slow = ent.sort((a, b) => b.ms / b.tg - a.ms / a.tg || b.ms - a.ms).slice(0, 5).filter((e) => e.ms > e.tg);
        const slowHTML = slow.length ? `<h4 class="tr-h4">목표 시간을 넘긴 문항 <small>많이 넘긴 순</small></h4><ol class="tr-slow">${slow.map((e) => `<li><button type="button" class="tr-go" data-goto="${attr(e.s.id)}:${e.n}" style="--c:var(--lab-sec-${esc((e.s.color || "l").toLowerCase())})"><span class="tr-sn">${e.label}</span><span class="tr-sv"><b>${msTxt(e.ms)}</b> <small>목표 ${msTxt(e.tg)} · ${(e.ms / e.tg).toFixed(1)}배</small></span><span class="tr-st">${e.st.map((x) => `<i class="${x === "맞힘" ? "ok" : "bad"}">${x}</i>`).join("")}</span></button></li>`).join("")}</ol>`
          : `<p class="ts-muted">목표 시간을 넘긴 문항이 없어요.</p>`;
        const off = X.sections.filter((s) => !coachSec(s)).map((s) => esc(s.name));
        return `<section class="ts-panel tr-coach" data-tr aria-labelledby="tr-coach-h">${head}
          <div class="tr-thead" aria-hidden="true"><span></span><span>눈금: 목표 시간</span><span>걸린 시간 / 목표</span><span>차이(+ 초과)</span></div>
          <div class="tr-trows">${rows.join("")}</div>${slowHTML}
          <p class="ts-muted tr-lnote">${off.length ? esc(RV.listenNote || `${off.join("·")}는 목표 시간과 비교하지 않아요.`) + " " : ""}화면에 펼쳐 둔 문항(위에서 35% 줄에 걸린 문항)에 머문 시간을 1초 단위로 기록해요.</p></section>`;
      }
      function reviewPanels(res) { return RV ? `<div class="ts-report tr-report">${coachHTML(res)}${whySumHTML(res)}</div>` : ""; }
      // 문항 하나 그리기: 풀이 중(답 고르기 가능)엔 지우기 단추, 정답을 본 뒤 틀린 문항엔 틀린 이유
      function itemOut(c) {
        const h = itemHTML(c);
        if (!RV) return h;
        const it = c.it, reveal = c.mode === "review" || (c.mode === "practice" && c.checked);
        if (!reveal) return strikeOK(c.sec, it) ? addStrike(h, c.sec, it.n) : h;
        if (RV.causes && !unscored(it) && !isCorrect(it, (c.ans || {})[it.n])) return h.slice(0, -6) + whyHTML(c.sec, it) + "</div>";
        return h;
      }
      /* [/review-tools] */

      /* 이벤트 */
      function setAnswer(sid, n, i) {
        const st = MODE === "practice" ? prac : run;
        if (MODE === "exam") {
          if (run.phase !== "run") return;
          if (lockedSet().has(sid)) return;
        } else if (prac.checked.includes(sid + ":" + n)) return;
        const a = st.ans[sid] || (st.ans[sid] = {});
        toggleAnswer(a, n, i);
        if (RV && a[n] === i && struck(sid, n).includes(i)) setStrike(sid, n, i, false);   // [review-tools] 지운 선택지를 고르면 지운 표시를 푼다
        MODE === "practice" ? store(PRAC_KEY, prac) : saveRun();
        syncPick(sid, n, a[n]);
        if (MODE === "practice") { const c = document.querySelector(`[data-check="${sid}:${n}"]`); if (c) c.disabled = a[n] === undefined; }
        const s = secById(sid);
        const t = document.querySelector(`[data-tab="${sid}"] small`); if (t && MODE === "exam") t.textContent = `${Object.keys(a).length}/${count(s)}`;
        const oh = [...document.querySelectorAll("#omr .tp-omr-sec")].find((el) => el.querySelector(`[data-pick^="${sid}:"]`));
        const ohb = oh && oh.querySelector("h3 b"); if (ohb) ohb.textContent = `${Object.keys(a).length}/${count(s)}`;
        if (MODE === "exam") {
          const ct = $("#tp-count"); if (ct) ct.innerHTML = `${X.sections.reduce((x, y) => x + answered(run, y), 0)}<small>/${X.sections.reduce((x, y) => x + count(y), 0)}</small>`;
        }
        armed = false;
        const sb = $("#btn-submit"); if (sb) { sb.textContent = "제출하고 채점"; sb.classList.remove("armed"); }
      }
      /* [plugin-hooks] 선택지 번호가 아닌 답(숫자 마킹 {A:"3"} · 서술형 {t, text})을 넣는 길 — 유형 부품(eju.js 등)이 ExamCore.active로 부른다 */
      function updateCounts(sid) {
        const s = secById(sid), a = (MODE === "practice" ? prac : run).ans[sid] || {};
        const t = document.querySelector(`[data-tab="${sid}"] small`); if (t && MODE === "exam") t.textContent = `${Object.keys(a).length}/${count(s)}`;
        const oh = [...document.querySelectorAll("#omr .tp-omr-sec")].find((el) => el.querySelector(`[data-pick^="${sid}:"],[data-orow^="${sid}:"],[data-goto^="${sid}:"]`));
        const ohb = oh && oh.querySelector("h3 b"); if (ohb) ohb.textContent = `${Object.keys(a).length}/${count(s)}`;
        if (MODE === "exam" && run) { const ct = $("#tp-count"); if (ct) ct.innerHTML = `${X.sections.reduce((x, y) => x + answered(run, y), 0)}<small>/${X.sections.reduce((x, y) => x + count(y), 0)}</small>`; }
      }
      function editable(sid, n) {
        if (MODE === "practice") return !!prac && !prac.checked.includes(sid + ":" + n);
        return !!run && run.phase === "run" && !lockedSet().has(sid);
      }
      function refreshItem(sid, n) {
        const f = findItem(sid, n), box = document.getElementById(`q-${sid}-${n}`);
        const st = MODE === "practice" ? prac : run;
        const mode = MODE === "practice" ? "practice" : run && run.phase === "done" ? "review" : "exam";
        const ans = ((mode === "review" ? run.result.ans : st.ans) || {})[sid] || {};
        if (f && box) box.outerHTML = itemOut({ sec: sid, part: f.p.part, it: f.it, set: f.st, ans, mode, checked: MODE === "practice" && prac.checked.includes(sid + ":" + n), kind: kindOf(f.it), letters: OL, showText: prac && prac.showText, audioOnly: X.audio_only, base: BASE, meta });
        const ro = document.querySelector(`[data-orow="${sid}:${n}"]`);
        if (ro && f) { const html = omrRow(sid)(f.it, ans[n], { reveal: mode === "review", locked: !editable(sid, n), now: false }); if (html) ro.outerHTML = html; }
        fire("item", { sec: sid, n });
      }
      function setValue(sid, n, val, o) {
        if (!editable(sid, n)) return false;
        const st = MODE === "practice" ? prac : run;
        const a = st.ans[sid] || (st.ans[sid] = {});
        if (val == null || val === "") delete a[n]; else a[n] = val;
        MODE === "practice" ? store(PRAC_KEY, prac) : saveRun();
        if (!(o && o.silent)) refreshItem(sid, n);
        if (MODE === "practice") { const c = document.querySelector(`[data-check="${sid}:${n}"]`); if (c) c.disabled = a[n] === undefined; }
        updateCounts(sid);
        armed = false;
        const sb = $("#btn-submit"); if (sb) { sb.textContent = "제출하고 채점"; sb.classList.remove("armed"); }
        return true;
      }
      function fire(view, extra) {
        global.ExamCore.active = api;
        window.dispatchEvent(new CustomEvent("mocklab:exam-render", { detail: Object.assign({ view, X, E, TID, mode: MODE, tab, app }, extra || {}) }));
      }
      const api = {
        get X() { return X; }, E, TID, mode: MODE, base: BASE,
        get tab() { return tab; }, run: () => run, prac: () => prac, save: () => (MODE === "practice" ? store(PRAC_KEY, prac) : saveRun()),
        get: (sid, n) => (((MODE === "practice" ? prac : run) || { ans: {} }).ans[sid] || {})[n],
        set: setValue, editable, refresh: refreshItem, find: findItem, kindOf, itemsOf, histKey: HIST_KEY,
        submit: () => { if (MODE === "exam" && run && run.phase === "run") submit(); },
        next: () => { if (MODE === "exam" && run && run.phase === "run" && seq() && run.secIdx < X.sections.length - 1) { nextSection(); return true; } return false; },   // [toeic] 음성이 끝나면 다음 영역으로(X.flow_next)
        seq: () => seq(), secIdx: () => (run ? run.secIdx : 0), left: () => (run && run.end ? left() : 0),
      };
      global.ExamCore.active = api;   // 첫 그리기 전에 유형 부품이 쓸 수 있게
      /* [/plugin-hooks] */
      function findItem(sid, n) { const s = secById(sid); if (!s) return null; for (const p of s.parts) { for (const it of p.items || []) if (it.n === n) return { p, it, st: null }; for (const st of p.sets || []) for (const it of st.items) if (it.n === n) return { p, it, st }; } return null; }

      app.addEventListener("click", (ev) => {
        const b = ev.target.closest("button,[data-act]");
        if (!b) return;
        /* [review-tools] */
        if (b.dataset.strike) { const k = splitKey(b.dataset.strike); toggleStrike(k.s, k.n, k.i); return; }
        if (b.dataset.why && RV) {
          const k = splitKey(b.dataset.why.replace(/:([^:]+)$/, ":0")), c = b.dataset.why.split(":").pop(), f = findItem(k.s, k.n);
          if (!f) return;
          const cur = new Set(whyOf(k.s, f.it).c); cur.has(c) ? cur.delete(c) : cur.add(c);
          whySet(k.s, f.it, { c: (RV.causes || []).map((x) => x.id).filter((x) => cur.has(x)) });
          b.setAttribute("aria-pressed", cur.has(c));
          const sum = document.getElementById("tr-why-sum"); if (sum && run && run.result) sum.innerHTML = whySumInner(run.result);
          return;
        }
        /* [/review-tools] */
        if (b.dataset.pick) { const [s, n, i] = b.dataset.pick.split(":"); setAnswer(s, +n, +i); return; }
        if (b.dataset.play) { if (!playOnce(b)) return; /* practice */ clip.src = BASE + b.dataset.play; clip.play().catch(() => {}); return; }
        if (b.dataset.check) {
          const [s, n] = b.dataset.check.split(":");
          if (!prac.checked.includes(s + ":" + n)) prac.checked.push(s + ":" + n);
          if (prac.sx) { delete prac.sx[s + ":" + n]; if (!Object.keys(prac.sx).length) delete prac.sx; }   // [review-tools]
          store(PRAC_KEY, prac);
          const box = document.getElementById(`q-${s}-${n}`), f = findItem(s, +n);
          if (box && f) box.outerHTML = itemOut({ sec: s, part: f.p.part, it: f.it, set: f.st, ans: prac.ans[s], mode: "practice", checked: true, kind: kindOf(f.it), letters: OL, showText: prac.showText, base: BASE, meta });
          fire("item", { sec: s, n: +n });   // [plugin-hooks]
          const its = itemsOf(secById(s)), ck = new Set(prac.checked), a = prac.ans[s] || {};
          const clock = document.querySelector(".tp-side .tp-clock");
          if (clock) clock.innerHTML = `${its.filter((it) => ck.has(s + ":" + it.n) && isCorrect(it, a[it.n])).length}<small>/${its.filter((it) => ck.has(s + ":" + it.n)).length}</small>`;
          return;
        }
        if (b.dataset.goto) {
          const [s, n] = b.dataset.goto.split(":");
          if (Sheet.open && matchMedia("(max-width: 899px)").matches) Sheet.close();
          if (s !== tab) {
            if (MODE === "practice") { tab = s; renderPractice(); }
            else if (run.phase === "run" && !lockedSet().has(s)) { tab = s; trackTime(s); renderRun(); }
            else if (run.phase === "done") { tab = s; renderResult(run.result); }
          }
          const el = document.getElementById(`q-${s}-${n}`); if (el) el.scrollIntoView({ block: "start", behavior: "smooth" });
          return;
        }
        if (b.dataset.tab) { tab = b.dataset.tab; if (MODE !== "practice") trackTime(tab); MODE === "practice" ? renderPractice() : renderRun(); window.scrollTo({ top: 0 }); return; }
        if (b.dataset.rtab) { tab = b.dataset.rtab; renderResult(run.result); return; }
        const act = b.dataset.act;
        if (act === "start") { if (X.choose) { if (pickPending.length !== X.choose.n) return; applyPick(pickPending); } run = newRun(); if (X.choose) run.pick = pickPending.slice(); startRun(); }   // [choose-sections]
        else if (act === "resume") { tab = seq() ? X.sections[run.secIdx].id : (tab || X.sections[0].id); run.ttSec = null; trackTime(tab); renderRun(); }
        else if (act === "restart") { coachStop(); /* [review-tools] */ applyPick(null); run = newRun(); saveRun(); renderIntro(); window.scrollTo({ top: 0 }); }
        else if (act === "next-sec") {
          if (!armed) { armed = true; b.textContent = "한 번 더 누르면 넘어가요 (이 영역은 잠겨요)"; b.classList.add("armed"); return; }
          nextSection();
        }
        else if (act === "submit") {
          const l = unanswered();
          if (l > 0 && !armed) { armed = true; b.textContent = `미응답 ${l}개 · 한 번 더 누르면 제출`; b.classList.add("armed"); return; }
          submit();
        }
        else if (act === "sheet") Sheet.toggle(b);
        else if (act === "filter") { reviewFilter = reviewFilter === "wrong" ? "all" : "wrong"; renderResult(run.result); }
        else if (act === "prac-reset") { prac.ans[tab] = {}; prac.checked = prac.checked.filter((k) => !k.startsWith(tab + ":"));
          if (prac.sx) { for (const k of Object.keys(prac.sx)) if (k.startsWith(tab + ":")) delete prac.sx[k]; if (!Object.keys(prac.sx).length) delete prac.sx; }   // [review-tools]
          store(PRAC_KEY, prac); renderPractice(); }
      });
      document.addEventListener("change", (ev) => {
        /* [choose-sections] */
        const cb = ev.target.closest && ev.target.closest("[data-choose]");
        if (cb && X && X.choose) {
          const id = cb.dataset.choose;
          pickPending = pickPending.filter((x) => x !== id);
          if (cb.checked) { pickPending.push(id); while (pickPending.length > X.choose.n) pickPending.shift(); }
          const order = (X._all || X.sections).map((s) => s.id); pickPending.sort((a, b) => order.indexOf(a) - order.indexOf(b));
          app.querySelectorAll("[data-choose]").forEach((x) => { x.checked = pickPending.includes(x.dataset.choose); });
          const st = app.querySelector('[data-act="start"]'); if (st) st.disabled = pickPending.length !== X.choose.n;
          const h = app.querySelector("[data-choose-hint]"); if (h) h.textContent = pickPending.length === X.choose.n ? "준비됐어요" : `${X.choose.n}개를 골라 주세요 (지금 ${pickPending.length}개)`;
          return;
        }
        /* [/choose-sections] */
        if (ev.target.id === "showtext" && prac) { prac.showText = ev.target.checked; store(PRAC_KEY, prac); renderPractice(); }
        /* [review-tools] */
        if (RV && ev.target.dataset && ev.target.dataset.whyMemo) { clearTimeout(memoT); memoSave(ev.target); }
        if (RV && ev.target.matches && ev.target.matches("[data-pace-toggle]")) {
          if (RV.paceKey) store(RV.paceKey, { on: ev.target.checked });
          const el = document.getElementById("tr-pace"); if (el) { el.hidden = !ev.target.checked; paintPace(); }
        }
        /* [/review-tools] */
      });
      /* [review-tools] 메모 저장(입력 멈추면) */
      let memoT = 0;
      const memoSave = (el) => { const k = splitKey(el.dataset.whyMemo + ":0"), f = findItem(k.s, k.n); if (f) whySet(k.s, f.it, { m: el.value }); };
      document.addEventListener("input", (ev) => { if (RV && ev.target.dataset && ev.target.dataset.whyMemo) { const el = ev.target; clearTimeout(memoT); memoT = setTimeout(() => memoSave(el), 400); } });
      /* [/review-tools] */
      document.addEventListener("keydown", (ev) => {
        if (ev.key === "Escape" && Sheet.open) Sheet.close();
        // [review-tools] 선택지에 초점이 있을 때 X = 지우기(고르기는 그대로 Enter·Space)
        if (RV && (ev.key === "x" || ev.key === "X" || ev.code === "KeyX") && !ev.ctrlKey && !ev.metaKey && !ev.altKey && !ev.repeat) {
          const o = optOf(document.activeElement);
          if (o) { ev.preventDefault(); toggleStrike(o.s, o.n, o.i); }
        }
      });
      window.addEventListener("beforeunload", (e) => { if (MODE === "exam" && run && run.phase === "run") { e.preventDefault(); e.returnValue = ""; } });
      trackLookups(() => (MODE === "practice" ? prac : run), () => (MODE === "practice" ? store(PRAC_KEY, prac) : saveRun()));

      (async function () {
        try {
          if (!E || !TID) throw new Error("no exam");
          if (opts.loadExam) X = await opts.loadExam(TID);   // practice: 맞춤 모의고사는 브라우저에 저장된 시험
          else {
          const r = await fetch(USER_EXAM ? (opts.userApi || "../api/my-exams/") + TID : COMMUNITY ? (opts.communityApi || "../api/community/data/") + TID : BASE + TID + ".json", { cache: "no-cache" });   // [community-hook]
          if (!r.ok) throw new Error(r.status);
          X = await r.json();
          }
        } catch (e) {
          app.innerHTML = `<div class="tp-stage"><b>시험 데이터를 불러오지 못했어요.</b><p class="tp-hint">${COMMUNITY ? "커뮤니티 모의고사는 계정 서버가 있는 사이트에서만 열려요. 지워졌거나 비공개로 바뀌었을 수도 있어요." : USER_EXAM ? "나만의 모의고사는 Agent 창 서버(<code>python tools/agent_server.py</code>)에서 열어야 해요. 서버를 켠 뒤 Agent 창에서 다시 열어 주세요." : esc(opts.missingHint || "주소가 맞는지 확인하거나 시험 목록에서 다시 골라 주세요.")}</p>${opts.home ? `<div class="tp-row"><a class="tp-btn" href="${attr(opts.home)}">${esc(opts.homeLabel || "시험 목록")}</a></div>` : ""}</div>`;
          return;
        }
        /* [review-tools] 이 시험에 켤 학습 도구 설정 */
        RV = REVIEWS.find((r) => { try { return !!r.match(X, E); } catch (e) { return false; } }) || null;
        if (RV) for (const c of RV.causes || []) causeOf[c.id] = c;
        OL = X.letters || (X.options_count === 5 ? "①②③④⑤" : "abcd");
        BL = X.omr_letters || (OL === "①②③④⑤" ? "12345" : OL);
        if (X.lang === "ko") document.documentElement.classList.add("ex-ko");
        if (X.lang === "ja") document.documentElement.classList.add("ex-ja");   // [plugin-hooks] 일본어 문제지(EJU): 일본어 글꼴·lang 속성은 eju.js
        /* [kh-gloss] 한국사 시험(kh·khb, 한국사 문항이 든 맞춤 모의고사): 용어 우클릭·길게 누르기 사전(lookup-ko.js). 실전에서도 쓸 수 있고 결과에 사용 횟수를 남긴다 */
        if (X.lang === "ko" && !window.MocklabKo && (/^khb?$/.test(E) || (E === "practice" && X.sections.some((s) => itemsOf(s).some((it) => /^khb?\//.test(it.src || "")))))) {
          const ks = document.createElement("script");
          ks.src = "../assets/lookup-ko.js"; ks.defer = true; ks.dataset.root = "main";
          document.body.appendChild(ks);
        }
        /* [/kh-gloss] */
        document.title = `${X.title} · ${MODE === "exam" ? "실전" : "연습"} — 모의고사랩`;
        const h = $("#tp-title"); if (h) h.textContent = X.title + (MODE === "exam" ? " · 실전 모드" : " · 문항별 연습");
        const cr = $("#ex-crumb"); if (cr && X.exam_name) cr.textContent = X.exam_name;
        tab = X.sections[0].id;
        if (MODE === "practice") {
          prac = load(PRAC_KEY) || { ans: {}, checked: [], showText: false };
          const q = +qs.get("q");
          if (q) { const s = X.sections.find((x) => itemsOf(x).some((it) => it.n === q)); if (s) tab = s.id; }
          renderPractice();
          if (q) { const el = document.getElementById(`q-${tab}-${q}`); if (el) el.scrollIntoView({ block: "start" }); }
        } else {
          run = load(RUN_KEY) || newRun();
          if (X.choose && run.pick) { applyPick(run.pick); tab = X.sections[0].id; }   // [choose-sections]
          if (run.phase === "done" && run.result) renderResult(run.result);
          else if (run.phase === "run" && timed() && left() <= 0) submit();
          else renderIntro();
        }
      })();
    },
  };

  global.ExamCore = {
    $, esc, attr, blank, load, store, fmt, svg, IC, ROMAN,
    defineType, typeDef, types: TYPES, sourceHTML, setHeadHTML, scriptHTML,
    optsHTML, expHTML, itemHTML, paperHTML, omrHTML, toggleAnswer, syncPick,
    Sheet, shellHTML, countdown,
    defineScoring, score, scoring: SCORING,
    pushHistory, historyOf, itemResults, trackLookups,
    defineReview, reviews: REVIEWS,   // [review-tools]
    Runner,
  };
})(window);
