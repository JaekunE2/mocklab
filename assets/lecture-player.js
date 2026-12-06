/* 모의고사랩 영상 강의 플레이어 — 장면 스크립트(JSON) + 내레이션 음성 + 시간에 맞춰 움직이는 슬라이드 + 자막
 *
 *   <div id="lp-app" data-subject="teps" data-base="data/lectures/"
 *        data-lesson-href="lessons.html#/l/{id}" data-secs='{"L":{"name":"청해","c":"var(--lab-sec-l)"}}'
 *        data-order="ALL,L,V,G,R" data-crumb='[["TEPS","index.html"]]'></div>
 *
 * 경로: #/ 목록 · #/v/<id> 재생.
 * 단일 강의 페이지(정적 글 페이지에 끼워 넣기): data-single="<id>" data-page-href="{id}.html" — 해시를 쓰지 않고 그 강의만 띄운다. ?export=1#/v/<id> 는 화면만 띄우는 녹화 모드(window.LecturePlayer.renderAt).
 * 모든 화면 상태는 음성의 현재 시각 t 하나로 계산한다(render(t)) — 그래서 시크·배속·녹화가 같은 코드로 맞는다.
 * 기록은 localStorage("mocklab-lectures-v1")에만: {pos,max,done,quiz,cc,rate,last}
 * [user-lec] 이용자 강의(모두의 모의고사): data-src-api="…/api/community/lectures/{id}/data" data-single="<id>" — 음성 파일 없이
 *   원고를 서버에서 받아 시각을 글 길이로 계산(timeLecture)하고, 브라우저 음성 합성(Web Speech)으로 읽는 가짜 Audio(speechClock)를 쓴다.
 *   음성 합성이 없거나 '음성 끄기'면 자막만 시각대로 흐른다. 말이 예상보다 길면 화면 시각이 그 구간 끝에서 기다린다.
 */
(function () {
  "use strict";
  const KEY = "mocklab-lectures-v1";
  const app = document.getElementById("lp-app");
  if (!app) return;
  const DS = app.dataset;
  const BASE = DS.base || "data/lectures/";
  const SECS = safeJSON(DS.secs, {});
  const ORDER = (DS.order || "").split(",").filter(Boolean);
  const CRUMB = safeJSON(DS.crumb, []);
  const LESSON_HREF = DS.lessonHref || "";
  const PRACTICE_BASE = DS.practiceBase || "";
  const SINGLE = DS.single || "";            // 정적 강의 페이지: 이 강의만, 머리말·요약·연습은 페이지가 그린다
  const PAGE_HREF = DS.pageHref || "";
  const vHref = (id) => (PAGE_HREF ? PAGE_HREF.replace("{id}", id) : "#/v/" + id);
  const EXPORT = /[?&]export=1/.test(location.search);
  const TTS = !!DS.srcApi;                  // [user-lec]
  const W = 960, H = 540;                   // 무대 논리 크기(16:9)
  const RATES = [0.75, 1, 1.25, 1.5];
  const LET = /^(eju|jlpt)$/.test(DS.subject) /* [jlpt] */ ? ["1", "2", "3", "4", "5"] : ["a", "b", "c", "d", "e"];   // [eju-lec] EJU는 선택지 번호 1–4
  const reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches && !EXPORT;
  const D = { show: reduce ? 0.001 : 0.5, hl: reduce ? 0.001 : 0.6, mark: reduce ? 0.001 : 0.42, scene: reduce ? 0.001 : 0.45 };

  let INDEX = [], st = load(), cur = null;   // cur: 재생 중인 강의 상태
  const hero = document.querySelectorAll("[data-lp-list]");

  // 과정 순서: data-order의 영역 순서 → meta.order(작을수록 앞) → index.json 순서
  const secRank = (s) => { const i = ORDER.indexOf(s); return i < 0 ? ORDER.length : i; };
  const byOrder = (a, b) => secRank(a.sec) - secRank(b.sec) || (a.order ?? 999) - (b.order ?? 999) || a._i - b._i;
  // 짝 레슨: lesson_ids(여러 개)가 있으면 그것, 없으면 lesson_id 하나
  const lessonIds = (m) => (Array.isArray(m.lesson_ids) && m.lesson_ids.length ? m.lesson_ids : m.lesson_id ? [m.lesson_id] : []);
  function safeJSON(s, d) { try { return s ? JSON.parse(s) : d; } catch (e) { return d; } }
  function load() {
    try {
      const v = JSON.parse(localStorage.getItem(KEY)) || {};
      return { pos: v.pos || {}, max: v.max || {}, done: v.done || {}, quiz: v.quiz || {}, cc: v.cc !== false, rate: RATES.includes(v.rate) ? v.rate : 1, last: v.last || null, mute: !!v.mute };
    } catch (e) { return { pos: {}, max: {}, done: {}, quiz: {}, cc: true, rate: 1, last: null }; }
  }
  function save() { if (EXPORT) return; try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} }

  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  // 인라인: **굵게**, ~~취소~~, {id|강조 구간}, ____ 빈칸
  const fmt0 = (s) => esc(s)
    .replace(/\{([\w-]+)\|(.*?)\}/g, '<span class="lp-hl" data-hl="$1">$2</span>')
    .replace(/_{3,}/g, '<span class="lp-blank"><span class="lp-blank-in"></span></span>')
    .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
    .replace(/~~(.+?)~~/g, "<s>$1</s>");
  /* [eju-lec] EJU 강의: 글 속 일본어(가나·한자 덩어리)에 lang="ja" — 일본어 글꼴·자형으로 그리고, 사전 팝업(lookup-ja)이 찾게 */
  const JA_RUN = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\u3005\u3006\uff66-\uff9f\u300c\u300e\uff08][\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\u3005\u3006\uff66-\uff9f\u30fb\u3001\u3002\u300c-\u300f\uff08\uff09\u301c0-9\uff10-\uff19]*/g;
  const jaWrap = (h) => h.split(/(<[^>]+>)/).map((x) => (x[0] === "<" ? x : x.replace(JA_RUN, '<span lang="ja">$&</span>'))).join("");
  const fmt = /^(eju|jlpt)$/.test(DS.subject) /* [jlpt] */ ? (s) => jaWrap(fmt0(s)) : fmt0;
  /* [/eju-lec] */
  const plain = (s) => String(s).replace(/\{[\w-]+\|(.*?)\}/g, "$1").replace(/\*\*|~~/g, "");
  const clamp = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
  const ease = (x) => 1 - Math.pow(1 - x, 3);
  const mmss = (t) => { t = Math.max(0, Math.floor(t)); return Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0"); };
  const svg = (d, cls) => `<svg class="${cls || "tp-ic"}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const IC = {
    play: '<svg class="tp-ic" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 2.8v10.4L13 8z" fill="currentColor"/></svg>',
    pause: '<svg class="tp-ic" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 3h3v10H4zM9 3h3v10H9z" fill="currentColor"/></svg>',
    back: svg('<path d="M3 8a5 5 0 1 0 1.6-3.7"/><path d="M3 2.5v3h3"/>'),
    fwd: svg('<path d="M13 8a5 5 0 1 1-1.6-3.7"/><path d="M13 2.5v3h-3"/>'),
    cc: svg('<rect x="1.5" y="3" width="13" height="10" rx="2"/><path d="M7 6.6a2 2 0 1 0 0 2.8M12 6.6a2 2 0 1 0 0 2.8"/>'),
    full: svg('<path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10"/>'),
    unfull: svg('<path d="M6 2.5V6H2.5M13.5 6H10V2.5M10 13.5V10h3.5M2.5 10H6v3.5"/>'),
    check: svg('<path d="M3.5 8.5l3 3 6-7"/>'),
    go: svg('<path d="M3 8h10M9 4l4 4-4 4"/>'),
    doc: svg('<path d="M4 1.8h5.5L12.5 5v9.2H4z"/><path d="M9.3 1.8V5h3.2M6 8h4.5M6 10.5h4.5"/>'),
    warn: svg('<path d="M8 2.5l6 11H2z"/><path d="M8 6.5v3M8 11.6v.1"/>'),
    bulb: svg('<path d="M5.5 10.5a4 4 0 1 1 5 0V12h-5z"/><path d="M6 14h4"/>'),
    note: svg('<circle cx="8" cy="8" r="6"/><path d="M8 7.2V11M8 5v.1"/>'),
    left: svg('<path d="M10 4L6 8l4 4"/>'),
    restart: svg('<path d="M2.5 8a5.5 5.5 0 1 0 1.7-4"/><path d="M2.5 2.5V5H5"/>'),
    voice: svg('<path d="M2.5 6h2.5L8.5 3v10L5 10H2.5z"/><path d="M11 5.5a3.5 3.5 0 0 1 0 5M12.8 3.5a6 6 0 0 1 0 9"/>'),   // [user-lec]
    pin: svg('<path d="M8 14s4.5-4.2 4.5-7.5a4.5 4.5 0 0 0-9 0C3.5 9.8 8 14 8 14z"/><circle cx="8" cy="6.5" r="1.6"/>'),
  };
  const secOf = (k) => SECS[k] || { name: k, c: "var(--lab-accent)" };

  /* =================== 목록 =================== */
  const LF = { sec: "", lv: "", todo: "" };   // [ia-scale] 목록 거르기
  function renderList() {
    stopPlayer();
    document.body.dataset.lpView = "list";
    hero.forEach((el) => (el.hidden = false));
    const items = INDEX.slice();   // 이미 과정 순서(byOrder)로 정렬됨
    const done = items.filter((l) => st.done[l.id]).length;
    const mins = Math.round(items.reduce((a, l) => a + l.duration, 0) / 60);
    document.querySelectorAll("[data-lp-n]").forEach((el) => {
      const k = el.dataset.lpN; el.textContent = k === "n" ? items.length : k === "mins" ? mins : k === "done" ? done : el.textContent;
    });
    // [ia-scale] 강의가 많을 때(9편 이상): 영역·수준·안 본 것만 거르기, 13편 이상이면 영역별 머리글로 묶기
    let h = "";
    let list = items;
    if (items.length > 8) {
      const secs = [...new Set(items.map((l) => l.sec))], lvs = [...new Set(items.map((l) => l.level).filter(Boolean))];
      const chipB = (k, v, label, n) => `<button type="button" class="lp-fchip" data-lf="${k}" data-v="${esc(v)}" aria-pressed="${LF[k] === v}">${esc(label)}${n != null ? `<small>${n}</small>` : ""}</button>`;
      h += `<div class="lp-filter" role="group" aria-label="강의 거르기">${chipB("sec", "", "전체", items.length)}${secs.map((x) => chipB("sec", x, secOf(x).name, items.filter((l) => l.sec === x).length)).join("")}`
        + (lvs.length > 1 ? lvs.map((x) => chipB("lv", x, x, null)).join("") : "") + chipB("todo", "1", "안 본 것만", null) + `</div>`;
      list = items.filter((l) => (!LF.sec || l.sec === LF.sec) && (!LF.lv || l.level === LF.lv) && (!LF.todo || !st.done[l.id]));
    }
    const grouped = items.length > 12 && !LF.sec;
    let lastSec = null;
    h += `<ol class="lp-cards">`;
    if (!list.length && items.length) h += `<li class="lp-none">맞는 강의가 없어요.</li>`;
    list.forEach((l) => {
      if (grouped && l.sec !== lastSec) { lastSec = l.sec; h += `<li class="lp-group-h" style="--c:${secOf(l.sec).c}"><h2>${esc(secOf(l.sec).name)}</h2><span>${list.filter((x) => x.sec === l.sec).length}편</span></li>`; }
      // [/ia-scale]
      const s = secOf(l.sec), d = !!st.done[l.id];
      const pct = d ? 100 : Math.round(100 * Math.min(1, (st.max[l.id] || 0) / l.duration));
      h += `<li><a class="lp-card${d ? " done" : ""}" href="#/v/${esc(l.id)}" style="--c:${s.c}" data-id="${esc(l.id)}">`;
      h += `<span class="lp-poster" aria-hidden="true"><span class="lp-poster-k">${esc(s.name)}</span><span class="lp-poster-t">${esc(l.title)}</span>`;
      h += `<span class="lp-poster-play">${IC.play}</span><span class="lp-poster-d">${mmss(l.duration)}</span>`;
      h += `<span class="lp-poster-bar"><i style="width:${pct}%"></i></span></span>`;
      h += `<span class="lp-card-b"><span class="lp-card-tags"><span class="lp-sec">${esc(s.name)}</span><span class="lp-lv">${esc(l.level || "")}</span>`;
      h += d ? `<span class="lp-state ok">${IC.check}다 봄</span>` : pct > 2 ? `<span class="lp-state">${pct}% 시청</span>` : "";
      h += `</span><span class="lp-card-t">${esc(l.title)}</span><span class="lp-card-s">${esc(l.summary || "")}</span>`;
      h += `<span class="lp-card-m">장면 ${l.scenes.length}개 · ${Math.max(1, Math.round(l.duration / 60))}분</span></span></a></li>`;
    });
    h += `</ol>`;
    if (!items.length) h = `<p class="tp-hint">아직 공개된 영상 강의가 없어요.</p>`;
    app.innerHTML = h;
    app.querySelectorAll("[data-lf]").forEach((b) => b.addEventListener("click", () => {   // [ia-scale]
      const k = b.dataset.lf, v = b.dataset.v;
      LF[k] = k === "sec" ? v : LF[k] === v ? "" : v;
      renderList();
    }));
  }

  /* =================== 장면 그리기 =================== */
  function elHTML(e) {
    const en = e.lang === "en" ? ' lang="en"' : "";
    const it = (cls, inner, i, extra) => `<div class="lp-it ${cls || ""}" data-i="${i}"${extra || ""}>${inner}</div>`;
    switch (e.type) {
      case "title":
        return `<div class="lp-title-k">${esc(e.kicker || "")}</div><div class="lp-title-t">${fmt(e.text)}</div>${e.sub ? `<div class="lp-title-s">${fmt(e.sub)}</div>` : ""}<div class="lp-title-dots" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>`;
      case "heading":
        return `<h3 class="lp-h">${fmt(e.text)}</h3>${e.sub ? `<p class="lp-h-s">${fmt(e.sub)}</p>` : ""}`;
      case "bullets":
        return `<div class="lp-bl${e.ordered ? " ol" : ""}">${(e.items || []).map((x, i) => it("", `<span class="lp-bl-n">${e.ordered ? i + 1 : ""}</span><span>${fmt(typeof x === "string" ? x : x.text)}</span>`, i)).join("")}</div>`;
      case "sentence": {
        let h = e.label ? `<div class="lp-tag">${esc(e.label)}</div>` : "";
        h += `<div class="lp-lines"${en}>${(e.lines || []).map((x, i) => {
          const o = typeof x === "string" ? { text: x } : x;
          return it(o.spk ? "spk" : "", `${o.spk ? `<span class="lp-spk">${esc(o.spk)}</span>` : ""}<span class="lp-line">${fmt(o.text)}</span>`, i);
        }).join("")}</div>`;
        if (e.fill) h = h.replace(/<span class="lp-blank-in"><\/span>/, `<span class="lp-blank-in">${fmt(e.fill)}</span>`);
        if (e.tr) h += `<div class="lp-tr">${fmt(e.tr)}</div>`;
        return h;
      }
      case "options":
        return `<div class="lp-opts"${en}>${(e.items || []).map((x, i) => {
          const o = typeof x === "string" ? { text: x } : x;
          return it("lp-opt", `<span class="lp-let"><span class="l">${LET[i]}</span><span class="mk x">✕</span><span class="mk ok">○</span><span class="mk tri">△</span></span><span class="lp-opt-b"><span class="lp-opt-t">${fmt(o.text)}</span>${o.note ? `<span class="lp-opt-n" lang="ko">${fmt(o.note)}</span>` : ""}</span>`, i);
        }).join("")}</div>`;
      case "table":
        return `<table class="lp-tb"><thead><tr>${e.head.map((x) => `<th>${fmt(x)}</th>`).join("")}</tr></thead><tbody>${e.rows.map((r, i) => `<tr class="lp-it" data-i="${i}">${r.map((x) => `<td>${fmt(x)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
      case "compare":
        return `<div class="lp-cmp" style="--n:${e.cols.length}">${e.cols.map((c, i) => it(`lp-col ${c.tone || ""}`, `<div class="lp-col-h">${fmt(c.title)}</div><ul>${(c.items || []).map((x) => `<li>${fmt(x)}</li>`).join("")}</ul>`, i)).join("")}</div>`;
      case "timeline": {
        const ev = e.events || [], n = ev.length;
        const r = e.range || [0, n - 1];
        const pos = ev.map((x, i) => 100 * ((e.range ? x.at : i) - r[0]) / ((r[1] - r[0]) || 1));
        return `<div class="lp-tl"><div class="lp-tl-axis"></div>${ev.map((x, i) => {
          const p = pos[i], prev = i ? pos[i - 1] : p;
          return `<div class="lp-it lp-tl-ev ${i % 2 ? "dn" : "up"}${p > 82 ? " end" : p < 8 ? " start" : ""}" data-i="${i}" style="--p:${p}%;--pp:${prev}%">` +
            `<span class="lp-tl-seg"></span><span class="lp-tl-dot"></span><span class="lp-tl-lab"><b>${fmt(x.when || "")}</b>${fmt(x.label || "")}${x.note ? `<small>${fmt(x.note)}</small>` : ""}</span></div>`;
        }).join("")}</div>`;
      }
      case "chain":
        return `<div class="lp-chain">${(e.steps || []).map((x, i) => {
          const o = typeof x === "string" ? { text: x } : x;
          return it("lp-step", `${i ? '<span class="lp-arrow" aria-hidden="true"></span>' : ""}<div class="lp-step-b"><b>${fmt(o.text)}</b>${o.note ? `<small>${fmt(o.note)}</small>` : ""}</div>`, i);
        }).join("")}</div>`;
      case "bar": {
        const tot = e.total || (e.segments || []).reduce((a, s) => a + s.value, 0);
        return `<div class="lp-bar">${(e.segments || []).map((s, i) => {
          const w = 100 * s.value / tot;
          return it(`lp-bar-s tone-${s.tone || "accent"}${w < 7 ? " tiny" : ""}`, `<span class="lp-bar-f"></span><span class="lp-bar-l"><b>${esc(s.value)}${esc(e.unit || "")}</b>${esc(s.label)}</span>`, i, ` style="flex:${s.value} 1 0"`);
        }).join("")}</div><div class="lp-bar-scale"><span>합계 ${esc(tot)}${esc(e.unit || "")}</span></div>`;
      }
      case "stat":
        return `<div class="lp-stat" style="--n:${e.items.length}">${e.items.map((s, i) => it("", `<div class="lp-stat-v">${esc(s.value)}<small>${esc(s.unit || "")}</small></div><div class="lp-stat-l">${fmt(s.label || "")}</div>`, i)).join("")}</div>`;
      case "callout": {
        const ic = e.tone === "trap" ? IC.warn : e.tone === "tip" ? IC.bulb : IC.note;
        return `<div class="lp-call ${e.tone || "note"}"><div class="lp-call-h">${ic}<b>${fmt(e.title || "")}</b></div>${e.text ? `<p>${fmt(e.text)}</p>` : ""}</div>`;
      }
      case "image":
        return `<figure class="lp-fig${e.side ? " side" : ""}"${+e.h > 0 ? ` style="--lp-img-h:${+e.h}px"` : ""}><img src="${esc(imgSrc(e.src))}" alt="${esc(e.alt || "")}" loading="eager"><figcaption>${e.caption ? `<span>${fmt(e.caption)}</span>` : ""}${credit(e)}</figcaption></figure>`;
      case "map": {
        // [kh-lec] 비율 지정 개념도: 오른쪽 핀은 글을 왼쪽에, 가까운 핀끼리 같은 쪽이면 반대쪽으로(겹침 줄이기), p.side("l"|"r")로 지정 가능
        const placed = [];
        const sideOf = (p) => {
          if (!e.aspect) return "r";
          let sd = p.side === "l" || p.side === "r" ? p.side : (+p.x > 55 ? "l" : "r");
          if (!p.side && placed.some((q) => q.sd === sd && Math.abs(q.y - p.y) < 4.5 && Math.abs(q.x - p.x) < 30)) sd = sd === "l" ? "r" : "l";
          placed.push({ x: +p.x, y: +p.y, sd });
          return sd;
        };
        const pins = (e.pins || []).map((p, i) => `<div class="lp-it lp-pin${sideOf(p) === "l" ? " lp-pin-l" : ""}" data-i="${i}" style="left:${+p.x}%;top:${+p.y}%">${IC.pin}<span${+p.ly ? ` style="transform:translateY(${+p.ly}px)"` : ""}>${fmt(p.label || "")}</span></div>`).join("");
        const bg = e.src ? `<img src="${esc(imgSrc(e.src))}" alt="${esc(e.alt || "")}">` : `<div class="lp-map-ph" aria-hidden="true"><span>${esc(e.placeholder || "지도")}</span></div>`;
        const asp = e.src && /^\d+(\.\d+)?\/\d+(\.\d+)?$/.test(e.aspect || "") ? e.aspect.split("/").map(Number) : null;   // [kh-lec] 세로 개념도: 자르지 않고 비율대로(핀이 그림과 맞게)
        const boxSt = asp ? ` style="aspect-ratio:${asp[0]}/${asp[1]};width:min(100%,${Math.round(330 * asp[0] / asp[1])}px);max-height:none;margin:0 auto"` : "";
        return `<figure class="lp-fig lp-map${asp ? " lp-map-asp" : ""}"><div class="lp-map-box"${boxSt}>${bg}${pins}</div><figcaption>${e.caption ? `<span>${fmt(e.caption)}</span>` : ""}${credit(e)}</figcaption></figure>`;
      }
      case "quiz":
        return `<div class="lp-quiz${e.audio_only ? " audio-only" : ""}"><div class="lp-quiz-k">QUIZ</div><div class="lp-quiz-q"${e.lang === "en" && /[A-Za-z]{3}/.test(e.q) && !/[가-힣]/.test(e.q) ? ' lang="en"' : ""}>${fmt(e.q)}</div>` +
          `<div class="lp-quiz-o"${en}>${e.opts.map((o, i) => `<button type="button" class="lp-it lp-qo" data-i="${i}" data-qo="${i}"><span class="lp-let"><span class="l">${LET[i]}</span></span><span class="lp-qo-t">${fmt(o)}</span></button>`).join("")}</div>` +
          `<div class="lp-quiz-r" aria-live="polite"></div></div>`;
      case "marks": {   // [eju-lec] 마크시트: 기호(A, B, …)마다 ㊀⓪–⑨ 중 하나를 칠한다(항목 = 기호 한 줄)
        const sym = e.symbols || ["−", "0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];
        return `<div class="lp-mk">${e.label ? `<div class="lp-tag">${fmt(e.label)}</div>` : ""}${(e.rows || []).map((r, i) => it("lp-mk-row", `<b class="lp-mk-k">${esc(r.k)}</b>${sym.map((x) => `<span class="lp-mk-b${String(r.v) === x ? " on" : ""}">${esc(x)}</span>`).join("")}`, i, ` aria-label="${esc(r.k)}: ${esc(r.v)}"`)).join("")}</div>`;
      }
      default: return "";
    }
  }
  /* [kh-lec] 그림 src가 "img/…"처럼 짧으면 강의 데이터 폴더(BASE/<id>/) 기준 — 목록 페이지·정적 단일 강의 페이지 둘 다 맞게 */
  let IMG_BASE = "";
  function imgSrc(s) { return !s || /^(?:[a-z]+:|\/|\.\.?\/|data\/)/i.test(s) ? s : IMG_BASE + s; }
  /* [/kh-lec] */
  function credit(e) {
    const parts = [e.credit, e.license].filter(Boolean).map(esc).join(" · ");
    if (!parts) return "";
    return `<small class="lp-credit">${e.href ? `<a href="${esc(e.href)}" target="_blank" rel="noopener">${parts}</a>` : parts}</small>`;
  }

  function sceneHTML(sc, si) {
    const els = sc.els || [];
    let body;
    const head = els.filter((e) => e.type === "heading");
    const rest = els.filter((e) => e.type !== "heading");
    const box = (e) => `<div class="lp-el t-${e.type}" data-el="${esc(e.id)}">${elHTML(e)}</div>`;
    const layout = sc.layout || "stack";
    if (layout === "split" || (layout === "quiz" && rest.length > 1)) {
      body = head.map(box).join("") + `<div class="lp-cols"${sc.cols ? ` style="grid-template-columns:${esc(sc.cols.map((x) => `minmax(0,${+x}fr)`).join(" "))}"` : ""}><div class="lp-colL">${rest.slice(0, 1).map(box).join("")}</div><div class="lp-colR">${rest.slice(1).map(box).join("")}</div></div>`;
    } else body = els.map(box).join("");
    const dz = +sc.zoom > 0.5 && +sc.zoom < 1 ? ` style="--lp-zoom:${+sc.zoom}"` : "";   // [kh-lec] 글이 많은 장면: scene.zoom(0.6–1)으로 내용만 줄임
    return `<section class="lp-scene L-${layout}${dz ? " lp-zoomed" : ""}" data-si="${si}" aria-hidden="true"${dz}>${body}</section>`;
  }

  /* 장면마다 '시각 → 상태' 목록을 만든다 */
  function compile(lec, stage) {
    return lec.scenes.map((sc, si) => {
      const node = stage.querySelector(`.lp-scene[data-si="${si}"]`);
      const els = {};
      (sc.els || []).forEach((e) => {
        const n = node.querySelector(`[data-el="${CSS.escape(e.id)}"]`);
        els[e.id] = { e, n, items: [...n.querySelectorAll(".lp-it")], hl: {}, blank: n.querySelector(".lp-blank") };
        n.querySelectorAll("[data-hl]").forEach((s) => { els[e.id].hl[s.dataset.hl] = s; });
      });
      const T = [];                         // {n, prop, t, d, kind}
      const showT = {}, itemT = {};
      sc.say.forEach((seg) => {
        const cues = seg.cue ? (Array.isArray(seg.cue) ? seg.cue : [seg.cue]) : [];
        cues.forEach((c) => {
          const m = c.match(/^([\w-]+)(?:\.(\d+))?(?::(\w+)(?::([\w-]+))?)?(?:@([\d.]+))?$/);
          if (!m || !els[m[1]]) return;
          const E = els[m[1]], verb = m[3] || "show", t = seg.t0 + (m[5] ? +m[5] : 0) * (seg.t1 - seg.t0);
          if (m[2] != null && verb === "show") { const i = +m[2]; itemT[m[1] + "." + i] = Math.min(itemT[m[1] + "." + i] ?? 1e9, t); return; }
          if (verb === "show") { showT[m[1]] = Math.min(showT[m[1]] ?? 1e9, t); return; }
          if (verb === "hide") T.push({ n: E.n, prop: "--h", t, d: D.show });
          else if (verb === "hl" && E.hl[m[4]]) T.push({ n: E.hl[m[4]], prop: "--k", t, d: D.hl });
          else if ((verb === "x" || verb === "ok" || verb === "tri") && E.items[+m[4]]) T.push({ n: E.items[+m[4]], prop: "--" + verb, t, d: D.mark });
          else if (verb === "fill" && E.blank) T.push({ n: E.blank, prop: "--k", t, d: D.show });
          else if (verb === "reveal") T.push({ n: E.n, prop: "--r", t, d: D.show, kind: "reveal", id: m[1] });
          else if (verb === "focus") T.push({ n: E.n, prop: "--f", t, d: 1.2 });
        });
      });
      Object.keys(els).forEach((id) => {
        const E = els[id];
        T.push({ n: E.n, prop: "--k", t: showT[id] ?? sc.t0, d: D.show });
        E.items.forEach((itn, i) => T.push({ n: itn, prop: "--k", t: itemT[id + "." + i] ?? (showT[id] ?? sc.t0), d: D.show }));
      });
      Object.values(els).forEach((E) => Object.values(E.hl).forEach((s) => { if (!T.some((x) => x.n === s)) s.style.setProperty("--k", "0"); }));
      const gates = sc.say.filter((s) => s.wait).map((s) => ({ t: s.t1, q: s.wait, si }));
      return { sc, node, els, T, gates, last: {} };
    });
  }

  /* =================== 재생기 =================== */
  function stopPlayer() {
    if (!cur) return;
    try { cur.audio.pause(); } catch (e) {}
    cancelAnimationFrame(cur.raf);
    clearTimeout(cur.gateTimer);   // [lec-fix]
    persist(true);
    document.removeEventListener("keydown", cur.onKey);
    document.removeEventListener("fullscreenchange", cur.onFs);
    window.removeEventListener("pagehide", cur.onHide);
    cur.ro && cur.ro.disconnect();
    document.documentElement.classList.remove("lp-pfs-on");
    if (cur.audio.src.startsWith("blob:")) URL.revokeObjectURL(cur.audio.src);
    cur.audio.removeAttribute("src"); cur.audio.load();
    cur = null;
  }

  let openSeq = 0;   // [lec-fix] 빠르게 두 번 열면(해시 두 번 바뀜) 늦게 끝난 쪽만 플레이어를 만든다
  async function openLecture(id) {
    stopPlayer();
    const my = ++openSeq;
    const meta = INDEX.find((l) => l.id === id);
    if (!meta) { if (SINGLE) { app.innerHTML = `<p class="tp-hint">강의를 불러오지 못했어요.</p>`; return; } location.hash = "#/"; return; }
    document.body.dataset.lpView = "player";
    hero.forEach((el) => (el.hidden = true));
    app.innerHTML = `<p class="tp-hint">강의를 불러오는 중…</p>`;
    let lec;
    try {
      const r = await fetch(BASE + id + "/lecture.json", { cache: "no-cache" });
      if (!r.ok) throw new Error("HTTP " + r.status);
      lec = await r.json();
    } catch (e) { if (my === openSeq) app.innerHTML = `<p class="tp-hint">강의를 불러오지 못했어요. 새로고침해 보세요.</p>`; return; }
    if (my !== openSeq) return;                                      // [lec-fix] 그 사이 다른 강의를 열었음
    if (!SINGLE && !location.hash.startsWith("#/v/" + id)) return;   // 그 사이 다른 곳으로 이동
    buildPlayer(lec, meta);
  }

  function buildPlayer(lec, meta) {
    stopPlayer();   // [lec-fix] 이전 플레이어의 음성·키보드 처리기가 남아 같이 재생·토글되지 않게
    const m = lec.meta, s = secOf(m.sec), dur = lec.duration;
    IMG_BASE = BASE + m.id + "/";   // [kh-lec]
    st.last = m.id; save();
    const i = INDEX.findIndex((l) => l.id === m.id);
    const next = INDEX[i + 1];
    let h = `<article class="lp-view" style="--c:${s.c}">`;
    if (!SINGLE) h += `<nav class="tp-crumb" aria-label="위치">${CRUMB.map(([n, u]) => `<a href="${esc(u)}">${esc(n)}</a><span aria-hidden="true">/</span>`).join("")}<a href="#/">영상 강의</a><span aria-hidden="true">/</span><span>${esc(s.name)}</span></nav>`;
    if (!SINGLE) h += `<header class="lp-head"><div class="lp-card-tags"><span class="lp-sec">${esc(s.name)}</span><span class="lp-lv">${esc(m.level || "")}</span><span class="lp-dur">${mmss(dur)}</span></div><h1 class="lp-title">${esc(m.title)}</h1></header>`;
    h += `<div class="lp-player">`;
    h += `<div class="lp-video" data-cc="${st.cc ? "on" : "off"}">`;
    h += `<div class="lp-sw"><div class="lp-screen"><div class="lp-stage" style="width:${W}px;height:${H}px"><div class="lp-brand" aria-hidden="true"><span class="lab-brand-mark"><i class="on"></i><i></i><i></i><i></i><i class="on"></i><i></i></span>모의고사랩</div>${lec.scenes.map(sceneHTML).join("")}<div class="lp-gatebadge" aria-hidden="true"></div></div>`;
    h += `<button type="button" class="lp-big" data-act="big" aria-label="재생">${IC.play}<span class="lp-big-t"></span></button>`;
    h += `<div class="lp-end" hidden><div class="lp-end-in"><b>강의를 끝까지 봤어요</b><div class="lp-end-a">`;
    h += `<button type="button" class="tp-btn" data-act="restart">${IC.restart}처음부터</button>`;
    if (LESSON_HREF) lessonIds(m).forEach((lid, k, a) => { h += `<a class="tp-btn" href="${esc(LESSON_HREF.replace("{id}", lid))}">${IC.doc}텍스트 레슨${a.length > 1 ? " " + (k + 1) : ""}</a>`; });
    if (next) h += `<a class="tp-btn primary" href="${esc(vHref(next.id))}">다음 강의${IC.go}</a>`;
    h += `</div></div></div></div>`;
    h += `<div class="lp-cc empty" aria-live="off"><span class="lp-cc-t"></span></div></div>`;
    h += `<div class="lp-gate" hidden role="group" aria-label="퀴즈"></div>`;
    h += `<div class="lp-ctrl">`;
    h += `<div class="lp-seek" role="slider" tabindex="0" aria-label="재생 위치" aria-valuemin="0" aria-valuemax="${Math.round(dur)}" aria-valuenow="0"><div class="lp-seek-track"><i class="lp-seek-fill"></i>${lec.scenes.map((sc, k) => k ? `<i class="lp-mark" style="left:${100 * sc.t0 / dur}%"></i>` : "").join("")}<i class="lp-seek-knob"></i></div><span class="lp-seek-tip" hidden></span></div>`;
    h += `<div class="lp-ctrl-row">`;
    h += `<button type="button" class="lp-b lp-pp" data-act="pp" aria-label="재생">${IC.play}</button>`;
    h += `<button type="button" class="lp-b" data-act="back" aria-label="5초 뒤로">${IC.back}</button>`;
    h += `<button type="button" class="lp-b" data-act="fwd" aria-label="5초 앞으로">${IC.fwd}</button>`;
    h += `<span class="lp-time"><span class="lp-now">0:00</span> / ${mmss(dur)}</span>`;
    h += `<span class="lp-chap"></span>`;
    h += `<label class="lp-rate-l"><span class="lab-sr">재생 속도</span><select class="lp-rate">${RATES.map((r) => `<option value="${r}"${r === st.rate ? " selected" : ""}>${r}×</option>`).join("")}</select></label>`;
    if (TTS) h += `<button type="button" class="lp-b lp-voice" data-act="voice" aria-pressed="${!st.mute}" aria-label="음성 읽기" title="음성 읽기 켜기·끄기(끄면 자막만)">${IC.voice}</button>`;   // [user-lec]
    h += `<button type="button" class="lp-b" data-act="cc" aria-pressed="${st.cc}" aria-label="자막">${IC.cc}</button>`;
    h += `<button type="button" class="lp-b" data-act="fs" aria-label="전체 화면">${IC.full}</button>`;
    h += `</div></div></div>`;   // ctrl, video
    h += `<aside class="lp-side" aria-label="장면 목록"><div class="lp-side-h"><b>장면</b><span>${lec.scenes.length}개</span></div><ol class="lp-scenes">`;
    lec.scenes.forEach((sc, k) => { h += `<li><button type="button" data-seek="${sc.t0}" data-si="${k}"><span class="n">${String(k + 1).padStart(2, "0")}</span><span class="t">${esc(sc.title || sc.id)}</span><span class="d">${mmss(sc.t0)}</span></button></li>`; });
    h += `</ol></aside></div>`;   // player
    h += `<p class="lp-keys tp-hint"><kbd>Space</kbd> 재생·멈춤 · <kbd>←</kbd><kbd>→</kbd> 5초 · <kbd>J</kbd><kbd>L</kbd> 10초 · <kbd>C</kbd> 자막 · <kbd>F</kbd> 전체 화면 · ${DS.subject === "kh" ? "한국사 용어" : /^(eju|jlpt)$/.test(DS.subject) /* [jlpt] */ ? "일본어 낱말" : "영어 단어"}는 <b>우클릭</b>하면 뜻이 나와요.</p>`; // [kh-lec] 과목별 사전 안내 ([eju-lec] 일본어)
    h += `<div class="lp-below">`;
    h += `<div class="lp-done-row"><span class="lp-donestate"></span>`;
    if (LESSON_HREF) lessonIds(m).forEach((lid, k, a) => { h += `<a class="tp-btn" href="${esc(LESSON_HREF.replace("{id}", lid))}">${IC.doc}${a.length > 1 ? `텍스트 레슨 ${k + 1} 읽기` : "텍스트 레슨으로 읽기"}</a>`; });
    h += `</div>`;
    if (m.summary && !SINGLE) h += `<p class="lp-sum">${esc(m.summary)}</p>`;
    if (m.practice && m.practice.length && !SINGLE) {
      h += `<section class="lp-prac" aria-labelledby="lpph"><h2 id="lpph">이 강의와 연결된 연습</h2><ul>`;
      m.practice.forEach((p) => { h += `<li><a href="${esc(PRACTICE_BASE + p.href)}">${IC.go}<span><b>${esc(p.label)}</b>${p.note ? `<small>${esc(p.note)}</small>` : ""}</span></a></li>`; });
      h += `</ul></section>`;
    }
    if (TTS) h += `<p class="tp-hint lp-ai lp-tts-note">이용자가 만든 강의예요. 내레이션은 이 기기의 음성 합성으로 읽어요${window.speechSynthesis ? "" : " — 이 브라우저는 음성 합성을 지원하지 않아 <b>자막으로만</b>보여요"}. 운영자가 내용의 정확성을 확인하지 않아요.</p>`;   // [user-lec]
    if (!SINGLE) h += `<p class="tp-hint lp-ai">내레이션과 예문 음성은 AI 합성 음성(Supertonic)으로 만들었습니다. 예문과 퀴즈는 모의고사랩이 새로 쓴 것입니다.</p>`;
    h += SINGLE ? `</div>` : `</div><nav class="lp-pn"><a class="lp-pn-a" href="#/">${IC.left}<span><small>목록</small>영상 강의 전체</span></a>${next ? `<a class="lp-pn-a next" href="${esc(vHref(next.id))}"><span><small>다음 강의</small>${esc(next.title)}</span>${IC.go}</a>` : ""}</nav>`;
    h += `</article>`;
    app.innerHTML = h;
    if (!EXPORT && !SINGLE) window.scrollTo(0, 0);

    const Q = (sel) => app.querySelector(sel);
    const stage = Q(".lp-stage"), screen = Q(".lp-screen"), video = Q(".lp-video");
    const audio = TTS ? speechClock(lec) : new Audio();   // [user-lec]
    if (!TTS) {
      audio.preload = "metadata";      // 강의 음성(수 MB)은 재생을 누를 때 받는다 — 글만 읽는 방문(휴대폰 데이터)을 아끼려고
      audio.src = BASE + m.id + "/" + (lec.audio || "audio.mp3");
    }
    audio.playbackRate = st.rate;
    const C = cur = {
      lec, meta, dur, audio, stage, video, scenes: compile(lec, stage), si: -1, prevT: 0, gate: null, raf: 0, lastSave: 0,
      segs: lec.scenes.flatMap((sc, si) => sc.say.map((g) => ({ ...g, si }))),
      ui: {
        pp: Q(".lp-pp"), big: Q(".lp-big"), bigT: Q(".lp-big-t"), now: Q(".lp-now"), chap: Q(".lp-chap"), seek: Q(".lp-seek"), fill: Q(".lp-seek-fill"), knob: Q(".lp-seek-knob"),
        tip: Q(".lp-seek-tip"), cc: Q(".lp-cc-t"), gate: Q(".lp-gate"), end: Q(".lp-end"), side: [...app.querySelectorAll(".lp-scenes button")], done: Q(".lp-donestate"), badge: Q(".lp-gatebadge"),
      },
    };
    C.gates = C.scenes.flatMap((x) => x.gates);
    C.quizEls = {};
    C.scenes.forEach((S) => Object.values(S.els).forEach((E) => { if (E.e.type === "quiz") C.quizEls[E.e.id] = { ...E, si: S.sc }; }));
    Object.keys(C.quizEls).forEach((q) => paintQuiz(q));

    // 무대 크기 맞추기(16:9 논리 크기를 화면에 맞춰 배율)
    const fit = () => {
      const r = screen.getBoundingClientRect();
      const k = Math.min(r.width / W, r.height / H) || 0.1;
      stage.style.transform = `translate(${(r.width - W * k) / 2}px,${(r.height - H * k) / 2}px) scale(${k})`;
    };
    C.ro = new ResizeObserver(fit); C.ro.observe(screen); fit();

    // 이어 보기
    const resumeAt = st.pos[m.id] || 0;
    if (resumeAt > 3 && resumeAt < dur - 3) {
      C.ui.bigT.innerHTML = `${mmss(resumeAt)}부터 이어 보기`;
      C.ui.big.classList.add("resume");
      C.resume = resumeAt;
      C.ui.big.insertAdjacentHTML("afterend", `<button type="button" class="lp-fromstart" data-act="restart">${IC.restart}처음부터</button>`);
    } else C.ui.bigT.textContent = "강의 시작";
    seek(C.resume || 0, true);
    updateDone();
    if (!TTS) offlineButton(C, m);

    // 이벤트
    app.querySelector(".lp-player").addEventListener("click", onClick);
    Q(".lp-rate").addEventListener("change", (ev) => { st.rate = +ev.target.value; audio.playbackRate = st.rate; save(); });
    audio.addEventListener("play", () => { setPlaying(true); loop(); });
    audio.addEventListener("pause", () => { if (C.swapping) return; clearTimeout(C.gateTimer); C.seekT = posNow(C); setPlaying(false); persist(true); });
    audio.addEventListener("ended", () => {
      onEnded();
      if (!TTS && window.MocklabApp && window.MocklabApp.cacheAfterPlay) window.MocklabApp.cacheAfterPlay(audio.currentSrc);
    });
    audio.addEventListener("timeupdate", () => { if (audio.paused) return; tick(); });
    audio.addEventListener("error", () => { if (!C.blobbing) C.ui.bigT.textContent = "음성을 불러오지 못했어요"; });
    // 서버가 Range 요청을 지원하지 않으면(일부 로컬 서버) 시크가 안 된다 → 한 번 통째로 받아 Blob으로 재생
    audio.addEventListener("loadedmetadata", () => {
      const sk = audio.seekable;
      if (C.blobbing || (sk.length && sk.end(sk.length - 1) >= audio.duration - 0.5)) return;
      C.blobbing = true;
      fetch(audio.src).then((r) => r.blob()).then((b) => {
        if (cur !== C) return;
        // [lec-fix] 지금 위치에서 이어 간다. 예전엔 일시정지(또는 퀴즈 멈춤) 중에 Blob이 도착하면 마지막 '시크' 위치(처음·이어 보기 지점)로
        // 되돌아가, 다시 재생하면 이미 들은 내레이션을 또 들려줬다(Range 없는 로컬 서버에서 '갑자기 두 번 말함').
        const t = C.gate ? C.gate.t : audio.paused ? (C.seekT || 0) : audio.currentTime, again = !audio.paused && !C.gate;   // seekT: 시크·재생·멈춤 때마다 갱신
        C.swapping = true;
        audio.src = URL.createObjectURL(b);
        audio.addEventListener("loadedmetadata", () => { C.swapping = false; audio.currentTime = t; C.prevT = t; C.seekT = t; if (again) play(); }, { once: true });
      }).catch(() => {});
    });
    bindSeek();
    C.onKey = onKey; document.addEventListener("keydown", onKey);
    C.fit = fit;
    C.onFs = () => { const fs = !!(document.fullscreenElement || document.webkitFullscreenElement); if (!fs) { try { screen.orientation && screen.orientation.unlock && screen.orientation.unlock(); } catch (e) {} } video.classList.toggle("is-fs", fs); Q('[data-act="fs"]').innerHTML = fs ? IC.unfull : IC.full; Q('[data-act="fs"]').setAttribute("aria-label", fs ? "전체 화면 끝내기" : "전체 화면"); fit(); };
    document.addEventListener("fullscreenchange", C.onFs);
    C.onHide = () => persist(true); window.addEventListener("pagehide", C.onHide);
  }

  // 강의 하나(원고·음성·그림·이 페이지)를 오프라인으로 저장 — app.js(MocklabApp)와 서비스 워커가 있을 때만 보인다
  function offlineButton(C, m) {
    const A = window.MocklabApp;
    const row = app.querySelector(".lp-done-row");
    if (!A || A.swOff || !row || !("caches" in window) || !("serviceWorker" in navigator) || EXPORT) return;
    const au = BASE + m.id + "/" + (C.lec.audio || "audio.mp3");
    const urls = [BASE + m.id + "/lecture.json", au, BASE + "index.json", location.pathname,
      ...[...app.querySelectorAll(".lp-stage img")].map((i) => i.getAttribute("src")).filter(Boolean)];
    const box = document.createElement("span");
    box.className = "lab-offline lp-offline";
    box.innerHTML = `<button type="button" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14"/></svg><span>오프라인 저장</span></button>`;
    const btn = box.querySelector("button"), lab = btn.querySelector("span");
    const paint = (on) => { btn.setAttribute("aria-pressed", on ? "true" : "false"); lab.textContent = on ? "오프라인 저장됨" : "오프라인 저장"; btn.title = on ? "다시 누르면 저장한 음성을 지워요" : "인터넷 없이도 볼 수 있게 이 강의를 저장해요"; };
    box.hidden = true;
    row.appendChild(box);
    // 서비스 워커가 있어야 저장본으로 재생된다 → 등록된 경우에만 보인다
    Promise.resolve(A.ready).then((reg) => { if (!reg) return; box.hidden = false; return A.offlineState(urls).then((st) => paint(st.saved === st.total)); });
    btn.addEventListener("click", () => {
      if (btn.getAttribute("aria-pressed") === "true") { A.removeOffline([au]).then(() => { paint(false); A.toast("저장한 강의 음성을 지웠어요."); }); return; }
      btn.disabled = true;
      A.saveOffline(urls, (d, t) => { lab.textContent = `저장 중 ${d}/${t}`; })
        .then((r) => { paint(true); A.toast(`오프라인 저장 완료 · ${(r.bytes / 1048576).toFixed(1)}MB`); })
        .catch(() => { paint(false); A.toast("저장하지 못했어요. 인터넷 연결을 확인해 주세요."); })
        .then(() => { btn.disabled = false; });
    });
  }

  function setPlaying(on) {
    const C = cur; if (!C) return;
    C.ui.pp.innerHTML = on ? IC.pause : IC.play;
    C.ui.pp.setAttribute("aria-label", on ? "일시 정지" : "재생");
    C.video.classList.toggle("playing", on);
    if (on) { C.ui.big.hidden = true; const fs = app.querySelector(".lp-fromstart"); if (fs) fs.remove(); C.ui.end.hidden = true; }
  }

  function loop() {
    const C = cur; if (!C) return;
    cancelAnimationFrame(C.raf);
    const step = () => { if (!cur || cur !== C || C.audio.paused) return; tick(); C.raf = requestAnimationFrame(step); };
    C.raf = requestAnimationFrame(step);
  }

  function tick() {
    const C = cur; if (!C) return;
    let t = C.audio.currentTime;
    if (C.swapping) return;
    // 퀴즈 멈춤: 재생이 대기 지점을 지나가면 멈춘다(시크로 건너뛴 것은 막지 않음)
    // [lec-fix] 백그라운드 탭·화면 꺼짐에선 rAF가 멈추고 timeupdate(약 0.25초 간격)로만 와서 지점을 지나친 뒤에 멈추고 g.t로 되감았다
    //  → 다음 문장 첫마디가 퀴즈 뒤에 한 번 더 들렸다. 이제 ① 가까워지면 타이머로 제때 멈추고 ② 1초 넘게 지나쳤으면(화면이 꺼져 있던 동안 해설까지 이미 들음)
    //  되감지 않고 그대로 이어 간다(퀴즈는 화면 속 문제로 남는다).
    for (const g of C.gates) {
      if (C.prevT < g.t - 0.001 && t >= g.t - 0.02 && st.quiz[C.meta.id]?.[g.q] == null) {
        if (t - g.t > GATE_LATE) continue;
        C.audio.pause();
        if (t > g.t) C.audio.currentTime = g.t;
        t = g.t; C.seekT = t; openGate(g); break;
      }
    }
    C.prevT = t;
    if (!C.audio.paused) { C.seekT = t; armGate(C, t); }
    render(t);
    if (performance.now() - C.lastSave > 2000) { C.lastSave = performance.now(); persist(false); }
  }

  // [lec-fix] 다음 퀴즈 멈춤 지점이 1.5초(음성 시각) 안이면 타이머로 그 순간에 tick — 소리가 나는 탭은 브라우저가 타이머를 늦추지 않는다
  const GATE_LATE = 1.0;
  function armGate(C, t) {
    const rate = C.audio.playbackRate || 1;
    const g = C.gates.find((x) => x.t > t + 0.001 && st.quiz[C.meta.id]?.[x.q] == null);
    if (!g || g.t - t > 1.5) return;
    if (C.gateArmed === g && C.gateTimer) return;
    clearTimeout(C.gateTimer);
    C.gateArmed = g;
    C.gateTimer = setTimeout(() => { C.gateTimer = 0; if (cur === C && !C.audio.paused) tick(); }, Math.max(0, ((g.t - t) / rate) * 1000 - 8));
  }
  function posNow(C) { return C.audio.readyState && !C.swapping ? C.audio.currentTime : (C.seekT || 0); }

  function render(t, opts) {
    const C = cur; if (!C) return "";
    let si = 0;
    for (let k = 0; k < C.lec.scenes.length; k++) if (C.lec.scenes[k].t0 <= t + 1e-6) si = k;
    if (si !== C.si) {
      C.scenes.forEach((S, k) => { S.node.classList.toggle("on", k === si); S.node.setAttribute("aria-hidden", k === si ? "false" : "true"); });
      C.ui.side.forEach((b, k) => b.classList.toggle("cur", k === si));
      C.ui.chap.textContent = C.lec.scenes[si].title || "";
      C.si = si;
    }
    const S = C.scenes[si], sc = S.sc;
    const sk = ease(clamp((t - sc.t0) / D.scene));
    let sig = si + "|" + sk.toFixed(3);
    set(S.node, "--s", sk, S.last);
    for (const x of S.T) {
      const k = ease(clamp((t - x.t) / x.d));
      sig += k === 0 || k === 1 ? k : "~" + k.toFixed(3);
      set(x.n, x.prop, k, null);
      if (x.kind === "reveal") x.n.classList.toggle("revealed", k > 0);
    }
    // 자막: 지금 장면에서 마지막으로 시작한 구간 (끝나고 1.5초까지, 대기 구간은 계속)
    let cap = "";
    for (const g of sc.say) if (g.t0 <= t + 1e-6 && (t - g.t1 < 1.5 || g.wait)) cap = g.text; else if (g.t0 > t) break;
    if (cap !== C.cap) { C.cap = cap; C.ui.cc.innerHTML = cap ? fmt(cap).replace(/<span class="lp-hl"[^>]*>(.*?)<\/span>/g, "$1") : ""; C.ui.cc.parentNode.classList.toggle("empty", !cap); }
    sig += "|" + cap;
    // 시크 막대·시간
    const p = Math.min(1, t / C.dur);
    C.ui.fill.style.transform = `scaleX(${p})`;
    C.ui.knob.style.left = (p * 100) + "%";
    const now = mmss(t);
    if (C.ui.now.textContent !== now) { C.ui.now.textContent = now; C.ui.seek.setAttribute("aria-valuenow", Math.round(t)); C.ui.seek.setAttribute("aria-valuetext", `${now} / ${mmss(C.dur)}`); }
    if (opts && opts.badge != null) { C.ui.badge.textContent = opts.badge; C.ui.badge.classList.toggle("on", !!opts.badge); sig += "|b" + opts.badge; }
    return sig;
  }
  function set(n, prop, v, memo) {
    const s = v === 0 || v === 1 ? String(v) : v.toFixed(4);
    const key = "_lp" + prop;
    if (n[key] === s) return;
    n[key] = s; n.style.setProperty(prop, s);
  }

  function seek(t, silent) {
    const C = cur; if (!C) return;
    t = Math.max(0, Math.min(C.dur - 0.05, t));
    clearTimeout(C.gateTimer); C.gateTimer = 0;   // [lec-fix]
    try { C.audio.currentTime = t; } catch (e) {}
    C.prevT = t;
    C.seekT = t;
    closeGate();
    C.ui.end.hidden = true;
    render(t);
    if (!silent) persist(true, t);
  }
  const curT = () => (cur ? posNow(cur) : 0);   // [lec-fix] Blob 교체 중엔 currentTime이 0이라 seekT

  function persist(force, tt) {
    const C = cur; if (!C || EXPORT) return;
    const t = tt != null ? tt : curT();
    st.pos[C.meta.id] = Math.round(t * 10) / 10;
    st.max[C.meta.id] = Math.max(st.max[C.meta.id] || 0, Math.round(t));
    if (!st.done[C.meta.id] && t >= C.dur * 0.97) { st.done[C.meta.id] = Date.now(); updateDone(); }
    save();
  }
  function updateDone() {
    const C = cur; if (!C) return;
    const d = st.done[C.meta.id];
    C.ui.done.innerHTML = d ? `<span class="lp-state ok">${IC.check}끝까지 본 강의</span>` : `<span class="lp-state">끝까지 보면 완료로 기록돼요</span>`;
  }
  function onEnded() {
    const C = cur; if (!C) return;
    st.done[C.meta.id] = st.done[C.meta.id] || Date.now();
    st.pos[C.meta.id] = 0; st.max[C.meta.id] = Math.round(C.dur);
    save(); updateDone();
    C.ui.end.hidden = false;
    setPlaying(false);
  }

  function play() {
    const C = cur; if (!C) return;
    if (C.gate) return;
    if (C.audio.currentTime >= C.dur - 0.1) seek(0, true);
    C.audio.preload = "auto";
    const p = C.audio.play();
    if (p && p.catch) p.catch(() => {});
  }
  function toggle() { if (!cur) return; if (cur.gate) return; cur.audio.paused ? play() : cur.audio.pause(); }

  function onClick(ev) {
    const C = cur; if (!C) return;
    const b = ev.target.closest("[data-act],[data-seek],[data-qo],[data-gate]");
    if (!b) { if (ev.target.closest(".lp-screen") && !ev.target.closest(".lp-quiz")) toggle(); return; }
    if (b.dataset.seek != null) { seek(+b.dataset.seek + 0.001); if (C.audio.paused && !C.gate) play(); return; }
    if (b.dataset.qo != null) { const q = b.closest("[data-el]").dataset.el; answer(q, +b.dataset.qo); return; }
    if (b.dataset.gate != null) { if (b.dataset.gate === "skip") { closeGate(); play(); } else if (b.dataset.gate === "show") { C.ui.gate.classList.add("show-text"); } else answer(C.gate.q, +b.dataset.gate); return; }
    switch (b.dataset.act) {
      case "pp": toggle(); break;
      case "big": if (C.resume) { seek(C.resume, true); C.resume = 0; } play(); break;
      case "restart": st.quiz[C.meta.id] = {}; save(); Object.keys(C.quizEls).forEach(paintQuiz); C.resume = 0; seek(0); play(); break;
      case "back": seek(curT() - 5); break;
      case "fwd": seek(curT() + 5); break;
      case "voice": st.mute = !st.mute; save(); b.setAttribute("aria-pressed", String(!st.mute)); if (C.audio.setMute) C.audio.setMute(st.mute); break;   // [user-lec]
      case "cc": st.cc = !st.cc; save(); C.video.dataset.cc = st.cc ? "on" : "off"; b.setAttribute("aria-pressed", st.cc); break;
      case "fs": fullscreen(); break;
    }
  }

  // 전체 화면: 휴대폰 세로면 가로로 돌려 고정(지원하는 브라우저만). 요소 전체 화면이 없는 iPhone Safari는 화면 꽉 채우기로 대신한다
  function fullscreen() {
    const C = cur; if (!C) return;
    const v = C.video;
    if (v.classList.contains("is-pfs")) { pseudoFs(C, false); return; }
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      try { screen.orientation && screen.orientation.unlock && screen.orientation.unlock(); } catch (e) {}
      (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      return;
    }
    const portraitPhone = matchMedia("(orientation: portrait) and (max-width: 760px)").matches;
    const lock = () => { if (portraitPhone && screen.orientation && screen.orientation.lock) screen.orientation.lock("landscape").catch(() => {}); };
    if (v.requestFullscreen) v.requestFullscreen({ navigationUI: "hide" }).then(lock).catch(() => pseudoFs(C, true));
    else if (v.webkitRequestFullscreen) { v.webkitRequestFullscreen(); lock(); }
    else pseudoFs(C, true);
  }
  function pseudoFs(C, on) {
    C.video.classList.toggle("is-fs", on);
    C.video.classList.toggle("is-pfs", on);
    document.documentElement.classList.toggle("lp-pfs-on", on);
    const b = app.querySelector('[data-act="fs"]');
    if (b) { b.innerHTML = on ? IC.unfull : IC.full; b.setAttribute("aria-label", on ? "전체 화면 끝내기" : "전체 화면"); }
    C.fit && C.fit();
  }

  function onKey(ev) {
    const C = cur; if (!C) return;
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const tag = (ev.target.tagName || "").toLowerCase();
    if (tag === "input" || tag === "select" || tag === "textarea" || ev.target.isContentEditable) return;
    const k = ev.key;
    if (C.gate && /^[a-dA-D1-4]$/.test(k) && k.length === 1) {
      const i = /\d/.test(k) ? +k - 1 : "abcd".indexOf(k.toLowerCase());
      if (i < C.quizEls[C.gate.q].e.opts.length) { answer(C.gate.q, i); ev.preventDefault(); }
      return;
    }
    if (k === "Escape" && C.video.classList.contains("is-pfs")) { pseudoFs(C, false); return; }
    if (k === " " || k === "k" || k === "K") { if (tag === "button" && k === " " && !ev.target.closest(".lp-ctrl")) return; ev.preventDefault(); if (C.gate) return; if (!C.ui.big.hidden && C.resume) { seek(C.resume, true); C.resume = 0; } toggle(); }
    else if (k === "ArrowLeft") { ev.preventDefault(); seek(curT() - 5); }
    else if (k === "ArrowRight") { ev.preventDefault(); seek(curT() + 5); }
    else if (k === "j" || k === "J") seek(curT() - 10);
    else if (k === "l" || k === "L") seek(curT() + 10);
    else if (k === "f" || k === "F") fullscreen();
    else if (k === "c" || k === "C") app.querySelector('[data-act="cc"]').click();
    else if (k === "Home") { ev.preventDefault(); seek(0); }
    else if (k === "End") { ev.preventDefault(); seek(C.dur - 0.5); }
  }

  function bindSeek() {
    const C = cur, el = C.ui.seek, tr = el.querySelector(".lp-seek-track");
    const at = (x) => { const r = tr.getBoundingClientRect(); return clamp((x - r.left) / r.width) * C.dur; };
    let drag = false, wasPlaying = false;
    el.addEventListener("pointerdown", (ev) => { drag = true; wasPlaying = !C.audio.paused; C.audio.pause(); el.setPointerCapture(ev.pointerId); seek(at(ev.clientX), true); });
    el.addEventListener("pointermove", (ev) => {
      const t = at(ev.clientX);
      if (drag) seek(t, true);
      if (ev.pointerType === "mouse" || drag) {
        let si = 0; C.lec.scenes.forEach((sc, k) => { if (sc.t0 <= t) si = k; });
        C.ui.tip.hidden = false; C.ui.tip.textContent = `${mmss(t)} · ${C.lec.scenes[si].title || ""}`;
        const r = tr.getBoundingClientRect(); C.ui.tip.style.left = Math.max(60, Math.min(r.width - 60, ev.clientX - r.left)) + "px";
      }
    });
    const up = () => { if (!drag) return; drag = false; persist(true); if (wasPlaying && !C.gate) play(); };
    el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
    el.addEventListener("pointerleave", () => { if (!drag) C.ui.tip.hidden = true; });
  }

  /* ---------- 퀴즈 ---------- */
  function openGate(g) {
    const C = cur; if (!C) return;
    C.gate = g;
    const Qe = C.quizEls[g.q].e;
    let h = `<div class="lp-gate-h"><b>잠깐, 직접 풀어 보세요</b><span>답을 고르면 이어서 재생돼요 · 키보드 ${LET[0] === "1" ? "1–4" : "A–D"}</span></div><div class="lp-gate-o"${Qe.lang === "en" ? ' lang="en"' : ""}>`;
    Qe.opts.forEach((o, i) => { h += `<button type="button" data-gate="${i}"><span class="lp-let"><span class="l">${LET[i]}</span></span><span class="lp-gate-t">${fmt(o)}</span></button>`; });
    h += `</div><div class="lp-gate-f">${Qe.audio_only ? `<button type="button" class="tp-btn sm ghost" data-gate="show">선택지 글로 보기</button>` : ""}<button type="button" class="tp-btn sm ghost" data-gate="skip">건너뛰기</button></div>`;
    C.ui.gate.innerHTML = h;
    C.ui.gate.classList.toggle("audio-only", !!Qe.audio_only);
    C.ui.gate.hidden = false;
    C.video.classList.add("gated");
    // 첫 선택지가 아니라 패널에 포커스: Space를 눌러도 실수로 답이 골라지지 않게
    C.ui.gate.tabIndex = -1; if (!EXPORT) C.ui.gate.focus({ preventScroll: true });
  }
  function closeGate() {
    const C = cur; if (!C || !C.gate) return;
    C.gate = null; C.ui.gate.hidden = true; C.ui.gate.innerHTML = ""; C.video.classList.remove("gated");
  }
  function answer(q, i) {
    const C = cur; if (!C) return;
    const A = (st.quiz[C.meta.id] = st.quiz[C.meta.id] || {});
    if (A[q] != null) return;
    A[q] = i; save();
    paintQuiz(q);
    if (C.gate && C.gate.q === q) {
      const ok = i === C.quizEls[q].e.a;
      C.ui.gate.innerHTML = `<div class="lp-gate-h ${ok ? "ok" : "bad"}"><b>${ok ? "정답이에요!" : "아쉬워요 · 정답은 (" + LET[C.quizEls[q].e.a] + ")"}</b><span>이어서 해설이 나와요</span></div>`;
      setTimeout(() => { if (cur === C && C.gate && C.gate.q === q) { closeGate(); play(); } }, 1300);
    }
  }
  function paintQuiz(q) {
    const C = cur, E = C.quizEls[q]; if (!E) return;
    const pick = st.quiz[C.meta.id]?.[q];
    const box = E.n.querySelector(".lp-quiz"), r = E.n.querySelector(".lp-quiz-r");
    box.classList.toggle("answered", pick != null);
    E.n.querySelectorAll(".lp-qo").forEach((b, i) => {
      b.classList.toggle("is-pick", pick === i);
      b.classList.toggle("is-ans", i === E.e.a);
      b.setAttribute("aria-pressed", pick === i ? "true" : "false");
    });
    r.innerHTML = (pick == null ? `<span class="ok">정답 (${LET[E.e.a]})</span>` : `<span class="${pick === E.e.a ? "ok" : "bad"}">${pick === E.e.a ? "정답" : "오답 · 정답 (" + LET[E.e.a] + ")"}</span>`) +
      (E.e.e ? `<span class="lp-quiz-e">${fmt(E.e.e)}</span>` : "");
  }

  /* =================== 라우팅 =================== */
  function route() {
    const mm = location.hash.match(/^#\/v\/([\w-]+)/);
    if (SINGLE) openLecture(SINGLE);
    else if (mm) openLecture(mm[1]); else renderList();
  }
  if (!SINGLE) window.addEventListener("hashchange", route);

  // 녹화용 훅: ?export=1 — 오디오 없이 시각 t의 화면만 그린다
  window.LecturePlayer = {
    ready: null,
    get duration() { return cur ? cur.dur : 0; },
    get lecture() { return cur ? cur.lec : null; },
    gates() { return cur ? cur.gates.map((g) => g.t) : []; },
    renderAt(t, opts) { return render(t, opts || {}); },
    state() { return cur ? { t: curT(), si: cur.si, paused: cur.audio.paused, gate: cur.gate && cur.gate.q, cap: cur.cap, rate: cur.audio.playbackRate } : null; },
  };
  if (EXPORT) document.documentElement.classList.add("lp-export");

  /* =================== [user-lec] 이용자 강의: 시각 계산 + 음성 합성 시계 =================== */
  // 장면 시작 → 0.45초 → 구간1 → gap(0.28) → 구간2 … → hold(0.7) → 다음 장면 (lecture_tts.py와 같은 규칙, 구간 길이만 글 길이로 어림)
  function timeLecture(lec) {
    let t = 0;
    lec.scenes.forEach((sc) => {
      sc.say = sc.say || []; sc.els = sc.els || [];
      sc.t0 = t;
      let u = t + 0.45;
      sc.say.forEach((g) => {
        const txt = String(g.say || plain(g.text || ""));
        const cps = g.lang === "en" ? 14 : g.lang === "ja" ? 8 : 7;
        g.t0 = u; g.t1 = u + Math.max(1.2, txt.length / cps);
        u = g.t1 + (g.gap != null ? +g.gap : 0.28);
      });
      sc.t1 = (sc.say.length ? sc.say[sc.say.length - 1].t1 : t + 1.5) + (sc.hold != null ? +sc.hold : 0.7);
      t = sc.t1;
    });
    lec.duration = t;
    return lec;
  }
  // Audio 대신 쓰는 시계: play·pause·currentTime·playbackRate·paused·이벤트(play/pause/timeupdate/ended)만 흉내 낸다
  function speechClock(lec) {
    const segs = lec.scenes.flatMap((sc) => sc.say);
    const synth = window.speechSynthesis && window.SpeechSynthesisUtterance ? window.speechSynthesis : null;
    const L = {};
    let base = 0, wall = 0, paused = true, rate = 1, speaking = -1, holdTo = null, holdTimer = 0, iv = 0, mute = !!st.mute, voices = null;
    const fire = (ev) => (L[ev] || []).slice().forEach((f) => { try { f({ type: ev }); } catch (e) { console.warn(e); } });
    const segAt = (x) => segs.findIndex((g) => x >= g.t0 - 1e-3 && x < g.t1);
    const anchor = (x) => { base = x; wall = performance.now(); };
    function now() {
      if (paused) return base;
      let x = base + ((performance.now() - wall) / 1000) * rate;
      if (holdTo != null && x > holdTo) x = holdTo;
      return Math.min(x, lec.duration);
    }
    function pickVoice(lang) {
      if (!voices || !voices.length) voices = synth.getVoices() || [];
      const k = lang.slice(0, 2);
      return voices.find((v) => v.lang === lang && v.localService) || voices.find((v) => v.lang === lang) || voices.find((v) => (v.lang || "").slice(0, 2) === k) || null;
    }
    function stopSpeech() { speaking = -1; holdTo = null; clearTimeout(holdTimer); if (synth) { try { synth.cancel(); } catch (e) {} } }
    function release(i, g) {   // 말이 끝남: 일찍 끝났으면 구간 끝으로 건너뛰고, 붙잡고 있었으면 놓는다
      if (speaking !== i) return;
      clearTimeout(holdTimer);
      const x = now();
      holdTo = null;
      if (!paused) anchor(Math.max(x, g.t1 - 0.02));
    }
    function speak(i) {
      stopSpeech();
      speaking = i;
      if (!synth || mute) return;
      const g = segs[i];
      const u = new SpeechSynthesisUtterance(String(g.say || plain(g.text || "")));
      u.lang = g.lang === "en" ? "en-US" : g.lang === "ja" ? "ja-JP" : "ko-KR";
      const v = pickVoice(u.lang); if (v) u.voice = v;
      u.rate = rate;
      holdTo = g.t1 - 0.05;        // 말이 끝날 때까지 이 구간 끝(퀴즈 멈춤 지점) 바로 앞에서 기다린다
      u.onend = u.onerror = () => release(i, g);
      // onend가 오지 않는 브라우저 대비: 예상 길이의 2.5배 + 3초가 지나면 놓는다
      holdTimer = setTimeout(() => release(i, g), (((g.t1 - g.t0) * 2.5) / rate + 3) * 1000);
      try { synth.speak(u); } catch (e) { holdTo = null; }
    }
    function tick() {
      const x = now();
      if (x >= lec.duration - 1e-3) {
        stopSpeech(); anchor(lec.duration); paused = true; clearInterval(iv);
        fire("timeupdate"); fire("pause"); fire("ended");
        return;
      }
      const i = segAt(x);
      if (i >= 0 && i !== speaking) speak(i);
      fire("timeupdate");
    }
    if (synth && synth.addEventListener) synth.addEventListener("voiceschanged", () => { voices = null; });
    return {
      src: "", currentSrc: "", preload: "none", readyState: 4, duration: lec.duration,
      seekable: { length: 1, start: () => 0, end: () => lec.duration },
      get paused() { return paused; },
      get currentTime() { return now(); },
      set currentTime(x) { const was = !paused; stopSpeech(); anchor(Math.max(0, Math.min(lec.duration, +x || 0))); if (was) tick(); },
      get playbackRate() { return rate; },
      set playbackRate(r) { anchor(now()); rate = +r || 1; if (!paused && speaking >= 0) { const i = speaking; anchor(segs[i].t0); speak(i); } },
      play() {
        if (!paused) return Promise.resolve();
        const x = base >= lec.duration - 0.05 ? 0 : base;
        const i = segAt(x);
        anchor(i >= 0 ? segs[i].t0 : x);       // 구간 가운데서 다시 시작하면 그 구간을 처음부터 읽는다
        paused = false; speaking = -1;
        clearInterval(iv); iv = setInterval(tick, 80);
        fire("play"); tick();
        return Promise.resolve();
      },
      pause() { if (paused) return; anchor(now()); paused = true; clearInterval(iv); stopSpeech(); fire("pause"); },
      setMute(on) { mute = !!on; if (!paused) { const i = speaking; stopSpeech(); if (i >= 0) { anchor(segs[i].t0); speak(i); } } },
      addEventListener(ev, fn, opt) {
        const list = (L[ev] = L[ev] || []);
        if (opt && opt.once) { const w = (e) => { this.removeEventListener(ev, w); fn(e); }; list.push(w); } else list.push(fn);
      },
      removeEventListener(ev, fn) { L[ev] = (L[ev] || []).filter((f) => f !== fn); },
      removeAttribute() {}, load() {},
    };
  }
  if (TTS) {
    const qid = new URLSearchParams(location.search).get("id") || DS.single || "";
    window.LecturePlayer.ready = (/^[a-z0-9-]{2,40}$/.test(qid) ? fetch(DS.srcApi.replace("{id}", encodeURIComponent(qid)), { credentials: "same-origin", cache: "no-store" }) : Promise.reject(new Error("id")))
      .then((r) => r.json().then((d) => { if (!r.ok || !d || d.ok === false) throw new Error((d && d.error) || "HTTP " + r.status); return d; }))
      .then((d) => {
        const lec = timeLecture({ meta: Object.assign({}, d.meta, { id: qid }), scenes: d.scenes || [] });
        const m = lec.meta;
        INDEX = [{ id: qid, title: m.title, sec: m.sec || "ALL", level: m.level, summary: m.summary, duration: lec.duration, scenes: lec.scenes.map((s) => ({ id: s.id, title: s.title })), _i: 0 }];
        document.body.dataset.lpView = "player";
        buildPlayer(lec, INDEX[0]);
        return true;
      })
      .catch((e) => { app.innerHTML = `<p class="tp-hint">강의를 불러오지 못했어요. ${esc(e && e.message !== "id" ? e.message : "")}</p>`; return false; });
  } else   // [/user-lec]
  window.LecturePlayer.ready = fetch(BASE + "index.json", { cache: "no-cache" })
    .then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
    .then((d) => {
      INDEX = (d.lectures || []).map((l, i) => Object.assign({ _i: i }, l)).sort(byOrder);
      route();
      if (EXPORT) return new Promise((res) => { const w = () => (cur ? res(true) : setTimeout(w, 50)); w(); });
      return true;
    })
    .catch(() => { app.innerHTML = `<p class="tp-hint">영상 강의를 불러오지 못했어요. 새로고침해 보세요.</p>`; return false; });
})();
