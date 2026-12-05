/* 모의고사랩 결과 화면 보강 — TEPS 실행기(teps.js)와 범용 실행기(exam-core.js)가 같이 쓴다
 *  - panelHTML(): 영역별 정답률 막대(지난 풀이 눈금) + 영역별 걸린 시간 + 시간 배분 막대 + 총 시간·문항당 평균
 *  - shareBtn(data): '결과 카드' 단추. 누르면 1080×1350 이미지(canvas)를 만들어 공유(Web Share, 파일) · 이미지 저장 · 링크 복사
 *    카드에는 점수·영역 막대·날짜만 들어가고 문항·답은 들어가지 않는다(저작권·스포일러). 이미지는 이 기기에서만 만든다(서버로 보내지 않음).
 *  공개 API: window.MocklabResult { panelHTML, shareBtn, open, draw } */
(function () {
  "use strict";
  const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  const hms = (ms) => {
    const s = Math.max(0, Math.round((ms || 0) / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
    return h ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${m}:${String(r).padStart(2, "0")}`;
  };
  const SEC_C = { L: "var(--lab-sec-l)", V: "var(--lab-sec-v)", G: "var(--lab-sec-g)", R: "var(--lab-sec-r)" };
  const ICON = '<svg class="tp-ic" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.5v8M5 5.5l3-3 3 3"/><path d="M4.5 8.5H3.5v5h9v-5h-1"/></svg>';

  /* secs: [{id, name, c(정답 수), n(문항 수), s(점수), max, color('L'|'V'|… 또는 CSS 색), ms(걸린 시간)}], prev: {id: 정답률 0–1}, deltaScore */
  function panelHTML(o) {
    const secs = (o.secs || []).filter((s) => s.n);
    if (!secs.length) return "";
    const tot = secs.reduce((a, s) => a + (s.ms || 0), 0);
    const items = secs.reduce((a, s) => a + s.n, 0);
    const rows = secs.map((s) => {
      const p = s.n ? Math.round((s.c / s.n) * 100) : 0;
      const pv = o.prev && o.prev[s.id] != null ? Math.round(o.prev[s.id] * 100) : null;
      const col = SEC_C[s.color] || s.color || "var(--lab-accent)";
      return `<div class="rx-row" style="--c:${col}"><span class="rx-n">${esc(s.name)}</span>
        <span class="rx-bar" role="img" aria-label="${esc(s.name)} 정답률 ${p}%${pv != null ? `, 지난 풀이 ${pv}%` : ""}"><i style="width:${p}%"></i>${pv != null ? `<em style="left:${pv}%"></em>` : ""}</span>
        <b>${p}%</b><span class="rx-t">${s.ms ? hms(s.ms) : "–"}</span></div>`;
    }).join("");
    const share = tot ? `<div class="rx-time" aria-hidden="true">${secs.filter((s) => s.ms).map((s) => `<i style="flex:${Math.max(1, Math.round(s.ms / 1000))};background:${SEC_C[s.color] || s.color || "var(--lab-accent)"}" title="${esc(s.name)} ${hms(s.ms)}"></i>`).join("")}</div>` : "";
    const d = o.deltaScore;
    return `<section class="rx-panel" aria-labelledby="rx-h"><h3 id="rx-h">영역별 분석 <small>정답률${o.prev ? " · 눈금은 지난 풀이" : ""} · 걸린 시간</small></h3>
      <div class="rx-head" aria-hidden="true"><span></span><span></span><span>정답률</span><span>시간</span></div>
      <div class="rx-rows">${rows}</div>${share}
      <p class="rx-sum">${tot ? `총 걸린 시간 <b>${hms(tot)}</b> · 문항당 평균 <b>${Math.round(tot / 1000 / items)}</b>초` : "걸린 시간은 이번 버전부터 새로 시작한 풀이에 기록돼요"}${d != null && d !== 0 ? ` · 지난 풀이보다 <b class="${d > 0 ? "up" : "down"}">${d > 0 ? "+" : ""}${d}</b>점` : ""}</p></section>`;
  }

  function shareBtn(data) {
    return `<button type="button" class="tp-btn" data-share="${esc(JSON.stringify(data))}">${ICON}결과 카드</button>`;
  }

  /* ---------- 카드 그리기 (1080×1350, 밝은 바탕 고정) ---------- */
  const FONT = '"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",system-ui,sans-serif';
  const MONO = '"IBM Plex Mono",ui-monospace,Consolas,monospace';
  const SECHEX = { L: "#3D5A8A", V: "#8A6630", G: "#2E6B5A", R: "#8A3D52" };
  function wrap(ctx, text, maxW, maxLines) {
    const out = []; let line = "";
    for (const ch of String(text)) {
      const t = line + ch;
      if (ctx.measureText(t).width > maxW && line) { out.push(line); line = ch.trim() ? ch : ""; if (out.length === maxLines) break; } else line = t;
    }
    if (out.length < maxLines && line) out.push(line);
    if (out.length === maxLines && ctx.measureText(out[maxLines - 1]).width > maxW - 30) out[maxLines - 1] = out[maxLines - 1].slice(0, -2) + "…";
    return out;
  }
  function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function draw(d) {
    const W = 1080, H = 1350, c = document.createElement("canvas");
    c.width = W; c.height = H;
    const x = c.getContext("2d");
    x.fillStyle = "#F4F4EF"; x.fillRect(0, 0, W, H);
    x.fillStyle = "#FFFFFF"; rr(x, 60, 60, W - 120, H - 120, 36); x.fill();
    x.strokeStyle = "#E1E2DB"; x.lineWidth = 2; x.stroke();
    // 브랜드: OMR 점 6개 + 이름
    const dots = [1, 0, 0, 0, 1, 0];
    dots.forEach((on, i) => { const cx = 128 + (i % 3) * 22, cy = 128 + Math.floor(i / 3) * 22; x.beginPath(); x.arc(cx, cy, 8, 0, Math.PI * 2); if (on) { x.fillStyle = "#151A24"; x.fill(); } else { x.strokeStyle = "#B0435A"; x.lineWidth = 3; x.stroke(); } });
    x.fillStyle = "#151A24"; x.font = `700 38px ${FONT}`; x.textBaseline = "middle"; x.fillText("모의고사랩", 200, 140);
    x.fillStyle = "#5A6170"; x.font = `500 28px ${FONT}`; x.textAlign = "right"; x.fillText(d.mode || "실전 모드 결과", W - 120, 140); x.textAlign = "left";
    // 제목
    x.textBaseline = "alphabetic"; x.fillStyle = "#151A24"; x.font = `700 54px ${FONT}`;
    const tl = wrap(x, d.title || "모의고사", W - 240, 2);
    tl.forEach((l, i) => x.fillText(l, 120, 270 + i * 70));
    let y = 270 + tl.length * 70 + 40;
    // 점수
    x.font = `600 210px ${MONO}`; const sc = String(d.score);
    x.fillText(sc, 112, y + 170);
    const sw = x.measureText(sc).width;
    x.fillStyle = "#5A6170"; x.font = `500 52px ${FONT}`; x.fillText(`/ ${d.max}${d.unit || "점"}`, 130 + sw, y + 170);
    if (d.grade) {
      x.font = `700 40px ${FONT}`; const gw = x.measureText(d.grade).width + 56;
      x.fillStyle = d.fail ? "#FBE8E2" : "#E7EDF6"; rr(x, 120, y + 210, gw, 70, 35); x.fill();
      x.fillStyle = d.fail ? "#B8412A" : "#1F3A68"; x.fillText(d.grade, 148, y + 260);
      if (d.gradeSub) { x.fillStyle = "#5A6170"; x.font = `500 30px ${FONT}`; x.fillText(d.gradeSub, 148 + gw, y + 258); }
      y += 90;
    }
    y += 260;
    // 영역 막대
    const secs = (d.secs || []).slice(0, 6);
    x.strokeStyle = "#E1E2DB"; x.lineWidth = 2; x.beginPath(); x.moveTo(120, y - 30); x.lineTo(W - 120, y - 30); x.stroke();
    const rowH = Math.min(96, (H - 260 - y) / Math.max(1, secs.length));
    secs.forEach((s, i) => {
      const yy = y + i * rowH + 30;
      x.fillStyle = "#151A24"; x.font = `600 34px ${FONT}`; x.fillText(String(s.name).slice(0, 12), 120, yy + 12);
      const bx = 400, bw = W - 120 - bx - 170, p = s.max ? Math.max(0, Math.min(1, s.s / s.max)) : (s.n ? s.c / s.n : 0);
      x.fillStyle = "#ECECE6"; rr(x, bx, yy - 12, bw, 26, 13); x.fill();
      x.fillStyle = SECHEX[s.color] || "#1F3A68"; if (p > 0) { rr(x, bx, yy - 12, Math.max(26, bw * p), 26, 13); x.fill(); }
      x.fillStyle = "#151A24"; x.font = `600 32px ${MONO}`; x.textAlign = "right"; x.fillText(s.max ? `${s.s}/${s.max}` : `${s.c}/${s.n}`, W - 120, yy + 12); x.textAlign = "left";
    });
    // 바닥글
    x.fillStyle = "#5A6170"; x.font = `500 28px ${FONT}`;
    x.fillText([d.date, d.time ? `걸린 시간 ${d.time}` : ""].filter(Boolean).join(" · "), 120, H - 130);
    x.textAlign = "right"; x.fillStyle = "#676C77"; x.font = `500 26px ${MONO}`; x.fillText((d.site || location.host || "").replace(/^https?:\/\//, "").replace(/\/$/, ""), W - 120, H - 130); x.textAlign = "left";
    return c;
  }

  let sheet = null;
  function close() { if (sheet) { sheet.remove(); sheet = null; document.removeEventListener("keydown", onKey); } }
  function onKey(e) { if (e.key === "Escape") close(); }
  function open(d) {
    close();
    const c = draw(d);
    const url = c.toDataURL("image/png");
    const name = `mocklab-${String(d.title || "result").replace(/[^\w가-힣-]+/g, "-").slice(0, 40)}.png`;
    sheet = document.createElement("div");
    sheet.className = "rx-sheet-bg";
    sheet.innerHTML = `<div class="rx-sheet" role="dialog" aria-modal="true" aria-labelledby="rx-st">
      <div class="rx-sheet-h"><h2 id="rx-st">결과 카드</h2><button type="button" class="rx-x" data-x aria-label="닫기"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg></button></div>
      <img class="rx-img" src="${url}" alt="${esc(d.title)} 결과 ${esc(d.score)} / ${esc(d.max)}" width="1080" height="1350">
      <p class="rx-note">점수와 영역별 막대만 담겨요. 문항·답은 들어가지 않고, 이미지는 이 기기에서만 만들어요.</p>
      <div class="rx-acts"><button type="button" class="tp-btn primary" data-go="share" hidden>공유하기</button><a class="tp-btn" href="${url}" download="${esc(name)}">이미지 저장</a><button type="button" class="tp-btn" data-go="copy">결과 링크 복사</button></div></div>`;
    document.body.appendChild(sheet);
    document.addEventListener("keydown", onKey);
    const shareB = sheet.querySelector('[data-go="share"]');
    c.toBlob((blob) => {
      if (!blob || !sheet) return;
      const file = new File([blob], name, { type: "image/png" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        shareB.hidden = false;
        shareB.onclick = () => navigator.share({ files: [file], title: d.title, text: `${d.title} ${d.score}/${d.max}` }).catch(() => {});
      }
    }, "image/png");
    sheet.addEventListener("click", (e) => {
      if (e.target === sheet || e.target.closest("[data-x]")) return close();
      if (e.target.closest('[data-go="copy"]')) {
        const link = d.link || location.href;
        const done = () => window.MocklabApp && MocklabApp.toast ? MocklabApp.toast("링크를 복사했어요.") : 0;
        (navigator.clipboard ? navigator.clipboard.writeText(link) : Promise.reject()).then(done).catch(() => { window.prompt("이 주소를 복사하세요", link); });
      }
    });
    sheet.querySelector("[data-x]").focus();
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-share]");
    if (!b) return;
    try { open(JSON.parse(b.dataset.share)); } catch (err) { console.warn(err); }
  });

  window.MocklabResult = { panelHTML, shareBtn, open, draw, hms };
})();
