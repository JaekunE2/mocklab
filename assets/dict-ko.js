/* 한국사 용어 사전 페이지 (kh/dict.html)
 * - 데이터·찾기는 lookup-ko.js(window.MocklabKo): 표제어·다른 이름·한자·초성, 조사 떼기
 * - 거르기: 시대(e)·분류(c)·핵심만(lv 1) / 보기: 목록 · 연표 / 주소: #q=<말>&e=<시대 번호>&c=<분류 번호>&v=tl&core=1&body=1
 * - 카드에 추가: window.MocklabKhDeck (localStorage "mocklab-khdeck-v1" → VOCA ‘내 한국사 카드’ kh-my)
 * - 최근 찾은 용어: localStorage "mocklab-khdict-v1".recent (팝업·이 페이지 공용)
 */
(function () {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const form = $("#kd-form"), input = $("#kd-q"), list = $("#kd-list"), detail = $("#kd-detail"), filt = $("#kd-filters");
  if (!form || !list) return;
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const readJSON = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const K = () => window.MocklabKo, DK = () => window.MocklabKhDeck;
  /* [ui-length] 좁은 화면은 한 번에 24개(더 보기로 이어서) — 60개면 화면 20개 넘게 길어졌다 */
  const PAGE = (window.matchMedia && matchMedia("(max-width:760px)").matches) ? 24 : 60, ERA_C = ["var(--lab-sec-l)", "var(--lab-sec-v)", "var(--lab-sec-g)", "var(--lab-sec-g)", "var(--lab-sec-r)", "var(--lab-sec-r)", "var(--lab-omr)"];
  const F = { q: "", e: -1, c: -1, core: false, body: false, v: "list", n: PAGE, sel: -1 };
  let M = null;

  function readHash() {
    const h = new URLSearchParams(location.hash.replace(/^#/, ""));
    F.q = h.get("q") || "";
    F.e = h.has("e") ? +h.get("e") : -1; F.c = h.has("c") ? +h.get("c") : -1;
    F.core = h.get("core") === "1"; F.body = h.get("body") === "1"; F.v = h.get("v") === "tl" ? "tl" : "list";
  }
  function writeHash() {
    const h = new URLSearchParams();
    if (F.q) h.set("q", F.q);
    if (F.e >= 0) h.set("e", F.e);
    if (F.c >= 0) h.set("c", F.c);
    if (F.core) h.set("core", "1");
    if (F.body) h.set("body", "1");
    if (F.v === "tl") h.set("v", "tl");
    const s = h.toString();
    try { history.replaceState(null, "", s ? "#" + s : location.pathname + location.search); } catch (e) {}
  }

  /* ---------- 거르기 ---------- */
  function filtersHTML() {
    const n = (pred) => K().entries().filter(pred).length;
    const chip = (k, v, label, cnt, c) => `<button type="button" class="kd-chip" data-k="${k}" data-v="${v}" aria-pressed="${F[k] === v}"${c ? ` style="--c:${c}"` : ""}>${esc(label)}${cnt != null ? `<small>${cnt}</small>` : ""}</button>`;
    let h = `<div class="kd-frow" role="group" aria-label="시대">${chip("e", -1, "전체 시대", M.n)}${M.eras.map((x, i) => chip("e", i, x, n((y) => y.e === i), ERA_C[i])).join("")}</div>`;
    h += `<div class="kd-frow" role="group" aria-label="분류">${chip("c", -1, "전체 분류", null)}${M.cats.map((x, i) => chip("c", i, x, n((y) => y.c === i))).join("")}</div>`;
    h += `<div class="kd-frow kd-opts"><label class="kd-tog"><input type="checkbox" data-t="core"${F.core ? " checked" : ""}><span>핵심 용어만</span></label>`
      + `<label class="kd-tog"><input type="checkbox" data-t="body"${F.body ? " checked" : ""}><span>설명까지 찾기</span></label>`
      + `<span class="kd-view" role="group" aria-label="보기"><button type="button" data-view="list" aria-pressed="${F.v === "list"}">목록</button><button type="button" data-view="tl" aria-pressed="${F.v === "tl"}">연표</button></span></div>`;
    return h;
  }
  function bindFilters() {
    filt.innerHTML = filtersHTML();
    filt.querySelectorAll(".kd-chip").forEach((b) => b.addEventListener("click", () => { F[b.dataset.k] = +b.dataset.v; F.n = PAGE; refresh(); }));
    filt.querySelectorAll("input[data-t]").forEach((x) => x.addEventListener("change", () => { F[x.dataset.t] = x.checked; F.n = PAGE; refresh(); }));
    filt.querySelectorAll("[data-view]").forEach((b) => b.addEventListener("click", () => { F.v = b.dataset.view; F.n = PAGE; refresh(); }));
  }

  /* ---------- 결과 ---------- */
  function results() {
    const all = K().entries();
    let ids;
    if (F.q.trim()) ids = K().search(F.q, { limit: 400, body: F.body }).map((r) => r.i);
    else ids = all.map((x, i) => i);
    ids = ids.filter((i) => { const x = all[i]; return (F.e < 0 || x.e === F.e) && (F.c < 0 || x.c === F.c) && (!F.core || x.lv === 1); });
    if (F.v === "tl" || !F.q.trim()) ids.sort((a, b) => all[a].e - all[b].e || all[a].ys - all[b].ys || (all[a].t < all[b].t ? -1 : 1));
    return ids;
  }
  /* [kh-img] 문화유산 사진(glossary img: {f, w, h, alt, cr, u} — tools/kh_images.py가 빌드 때 붙임): 목록 작은 그림 · 자세히 큰 그림+출처 */
  const IMG_ROOT = (window.MocklabApp && window.MocklabApp.root) || "../";
  const thumb = (x) => (x.img ? `<img class="kd-thumb" src="${esc(IMG_ROOT + x.img.f)}" alt="" width="44" height="44" loading="lazy" decoding="async">` : "");
  const figHTML = (x) => (x.img ? `<figure class="kd-fig"><img src="${esc(IMG_ROOT + x.img.f)}" alt="${esc(x.img.alt || x.t)}"${x.img.w ? ` width="${+x.img.w}" height="${+x.img.h}"` : ""} loading="lazy" decoding="async" data-zoom tabindex="0" title="눌러서 크게 보기" data-cap="${esc(x.t)}" data-credit="${esc(x.img.cr || "")}" data-href="${esc(x.img.u || "")}"><figcaption>${esc(x.img.cr || "")}${x.img.u ? ` · <a href="${esc(x.img.u)}" target="_blank" rel="noopener">원 출처</a>` : ""} · <a href="credits.html">이미지 출처</a></figcaption></figure>` : "");
  /* [/kh-img] */
  const chips = (x) => `<span class="kd-c">${esc(M.cats[x.c])}</span><span class="kd-e" style="--c:${ERA_C[x.e]}">${esc(M.eras[x.e])}${x.p && x.p !== M.eras[x.e] ? " · " + esc(x.p) : ""}</span>`;
  function rowHTML(i) {
    const x = K().get(i);
    return `<li><button type="button" class="kd-row${F.sel === i ? " is-sel" : ""}${x.img ? " has-img" : ""}" data-i="${i}">${thumb(x) /* [kh-img] */}<span class="kd-row-h"><b>${esc(x.t)}</b>${x.h ? `<span class="kd-hj">${esc(x.h)}</span>` : ""}${x.y ? `<span class="kd-y">${esc(x.y)}</span>` : ""}</span>`
      + `<span class="kd-row-d">${esc(x.d)}</span><span class="kd-row-m">${chips(x)}${x.lv === 1 ? '<span class="kd-core">핵심</span>' : ""}${DK().has(x.t) ? '<span class="kd-in">카드에 있음</span>' : ""}</span></button></li>`;
  }
  /* [dict-online] 인터넷 사전: 우리 사전에 없으면 자동 조회, 있어도 '인터넷 사전에서 보기' 단추 */
  function onlineFor(host, term, auto) {
    const O = window.MocklabOnline;
    if (!O || !host || !term) return;
    const box = document.createElement("div");
    box.className = "dol dc-online";
    host.appendChild(box);
    O.mount(box, { lang: "ko", term, auto, delay: auto ? 700 : 0 });
  }
  function renderList() {
    const ids = results();
    let h = `<div class="kd-list-h"><h2>${F.q.trim() ? `‘${esc(F.q.trim())}’ 찾은 결과` : F.v === "tl" ? "연표로 보기" : "용어 목록"}</h2><span>${ids.length}개${F.v === "tl" ? " · 시대·연도 순" : F.q.trim() ? "" : " · 시대·연도 순"}</span></div>`;
    if (!ids.length) {
      h += `<div class="dc-card dc-none"><h2>찾는 용어가 없어요</h2><p class="tp-hint">띄어쓰기·조사를 빼거나 초성(예: ㄷㄷㅂ)으로 찾아보세요. ‘설명까지 찾기’를 켜면 설명 속 낱말로도 찾아요. 거르기(시대·분류)가 켜져 있는지도 확인해 주세요.</p></div>`;
      list.innerHTML = h;
      if (F.q.trim()) onlineFor(list.querySelector(".dc-none"), F.q.trim().replace(/\s+/g, " "), true);
      return;
    }
    const shown = ids.slice(0, F.n);
    if (F.v === "tl") {
      let lastE = -1;
      h += `<ol class="kd-tl">`;
      shown.forEach((i) => {
        const x = K().get(i);
        if (x.e !== lastE) { h += `<li class="kd-tl-era" style="--c:${ERA_C[x.e]}"><h3>${esc(M.eras[x.e])}</h3></li>`; lastE = x.e; }
        h += `<li class="kd-tl-it" style="--c:${ERA_C[x.e]}"><span class="kd-tl-y">${esc(x.y || "")}</span><button type="button" class="kd-tl-b" data-i="${i}"><b>${esc(x.t)}</b><small>${esc(M.cats[x.c])}</small><span>${esc(x.d)}</span></button></li>`;
      });
      h += `</ol>`;
    } else h += `<ul class="kd-rows">${shown.map(rowHTML).join("")}</ul>`;
    if (ids.length > F.n) h += `<div class="kd-more"><button type="button" class="tp-btn" data-more>${Math.min(PAGE, ids.length - F.n)}개 더 보기 <small>(${F.n}/${ids.length})</small></button></div>`;
    list.innerHTML = h;
    list.querySelectorAll("[data-i]").forEach((b) => b.addEventListener("click", () => openEntry(+b.dataset.i, true)));
    const mb = list.querySelector("[data-more]");
    if (mb) mb.addEventListener("click", () => { F.n += PAGE; renderList(); });
  }

  /* ---------- 항목 자세히 ---------- */
  function openEntry(i, scroll) {
    const x = K().get(i);
    if (!x) return;
    F.sel = i;
    noteRecent(x.t);
    const rel = (x.rel || []).map((t) => { const j = K().byTerm(t); return j >= 0 ? `<button type="button" class="dc-chip" data-go="${j}">${esc(t)}</button>` : `<span class="kd-norel">${esc(t)}</span>`; }).join("");
    const same = K().resolve(x.t).filter((j) => j !== i);
    const lessonOf = ["kh-three-kingdoms", "kh-goryeo-politics", "kh-joseon-early", "kh-joseon-politics", "kh-modern-reform", "kh-colonial", "kh-contemporary"][x.e];
    detail.innerHTML = `<article class="dc-card kd-card" aria-labelledby="kd-w">
      <div class="dc-head"><h2 class="dc-w" id="kd-w">${esc(x.t)}</h2>${x.h ? `<span class="kd-hj lg">${esc(x.h)}</span>` : ""}
        <button type="button" class="vc-mybtn kd-add" data-add aria-pressed="false"></button></div>
      <p class="kd-meta">${chips(x)}${x.y ? `<span class="kd-y">${esc(x.y)}</span>` : ""}${x.lv === 1 ? '<span class="kd-core">핵심</span>' : ""}</p>
      ${figHTML(x) /* [kh-img] */}
      ${x.alt && x.alt.length ? `<p class="dc-asked">다른 이름 <b>${x.alt.map(esc).join(" · ")}</b></p>` : ""}
      <p class="dc-ko kd-d">${esc(x.d)}</p>
      <div class="dc-sec"><h3>출제 포인트</h3><p class="kd-p">${esc(x.pt)}</p></div>
      ${x.conf ? `<div class="dc-sec kd-conf"><h3>자주 헷갈리는 것</h3><p class="kd-p">${esc(x.conf)}</p></div>` : ""}
      ${rel ? `<div class="dc-sec"><h3>관련어</h3><div class="dc-chips">${rel}</div></div>` : ""}
      ${same.length ? `<div class="dc-sec"><h3>같은 이름</h3><div class="dc-chips">${same.map((j) => `<button type="button" class="dc-chip" data-go="${j}">${esc(K().get(j).t)} · ${esc(M.eras[K().get(j).e])}</button>`).join("")}</div></div>` : ""}
      <div class="dc-sec"><h3>더 공부하기</h3><div class="dc-chips"><a class="dc-chip kd-a" href="lessons.html#/l/${lessonOf}">${esc(M.eras[x.e])} 레슨</a><a class="dc-chip kd-a" href="dict/${M.slugs[x.e]}.html#g-${encodeURIComponent(K().norm(x.t))}">${esc(M.eras[x.e])} 용어 목록</a><button type="button" class="dc-chip" data-tl="${x.e}">연표에서 보기</button></div></div>
    </article>`;
    onlineFor(detail.querySelector(".dc-card"), x.t, false);
    const b = detail.querySelector("[data-add]");
    addBtn(b, x);
    b.addEventListener("click", () => { if (DK().has(x.t)) DK().remove(x.t); else DK().add(x, "kh/dict.html"); addBtn(b, x); renderMy(); renderList(); });
    detail.querySelectorAll("[data-go]").forEach((g) => g.addEventListener("click", () => openEntry(+g.dataset.go, true)));
    const tl = detail.querySelector("[data-tl]");
    if (tl) tl.addEventListener("click", () => { F.v = "tl"; F.e = +tl.dataset.tl; F.q = ""; input.value = ""; F.n = 400; refresh(); });
    list.querySelectorAll(".kd-row.is-sel").forEach((r) => r.classList.remove("is-sel"));
    const r = list.querySelector(`.kd-row[data-i="${i}"]`); if (r) r.classList.add("is-sel");
    renderRecent();
    if (scroll) detail.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }
  function addBtn(b, x) {
    const on = DK().has(x.t);
    b.setAttribute("aria-pressed", String(on));
    b.classList.toggle("on", on);
    b.textContent = on ? "✓ 내 한국사 카드에 있음" : "+ 카드에 추가";
  }

  /* ---------- 최근 · 내 카드 ---------- */
  function noteRecent(t) {
    const d = readJSON("mocklab-khdict-v1") || { v: 1, recent: [] };
    if (!Array.isArray(d.recent)) d.recent = [];
    d.recent = d.recent.filter((x) => x && x.w !== t);
    d.recent.unshift({ w: t, at: Date.now() });
    d.recent = d.recent.slice(0, 60);
    try { localStorage.setItem("mocklab-khdict-v1", JSON.stringify(d)); } catch (e) {}
  }
  function renderRecent() {
    const box = $("#kd-recent"), clr = $("#kd-rclear");
    const d = readJSON("mocklab-khdict-v1") || {};
    const r = (Array.isArray(d.recent) ? d.recent : []).slice(0, 16);
    if (!r.length) { box.innerHTML = `<p class="tp-hint">아직 찾은 용어가 없어요.</p>`; clr.hidden = true; return; }
    clr.hidden = false;
    box.innerHTML = r.map((x) => `<button type="button" class="dc-chip" data-q="${esc(x.w)}">${esc(x.w)}</button>`).join("");
    box.querySelectorAll("[data-q]").forEach((b) => b.addEventListener("click", () => go(b.dataset.q)));
  }
  function renderMy() {
    const box = $("#kd-my"), items = DK().list();
    const n = document.querySelector('[data-kd-n="my"]'); if (n) n.textContent = items.length;
    if (!items.length) { box.innerHTML = `<li class="tp-hint">비어 있어요. 용어에서 ‘+ 카드에 추가’를 누르세요.</li>`; return; }
    box.innerHTML = items.slice().reverse().map((x) => `<li><button type="button" class="dc-wbtn" data-q="${esc(x.w)}">${esc(x.w)}</button><span>${esc(x.cat || "")}${x.year ? " · " + esc(x.year) : ""}</span><button type="button" class="dc-del" data-del="${esc(x.w)}" aria-label="${esc(x.w)} 빼기">×</button></li>`).join("");
    box.querySelectorAll("[data-q]").forEach((b) => b.addEventListener("click", () => go(b.dataset.q)));
    box.querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", () => { DK().remove(b.dataset.del); renderMy(); if (F.sel >= 0) openEntry(F.sel); renderList(); }));
  }

  /* ---------- 흐름 ---------- */
  function go(q) { input.value = q; F.q = q; F.n = PAGE; refresh(true); }
  function refresh(pickExact) {
    writeHash();
    bindFilters();
    renderList();
    if (pickExact && F.q.trim()) {
      const ex = K().resolve(F.q);
      if (ex.length) openEntry(ex[0], false);
      else { const r = results(); if (r.length === 1) openEntry(r[0], false); }
    }
  }
  form.addEventListener("submit", (ev) => { ev.preventDefault(); go(input.value.trim()); });
  let tmr = 0;
  input.addEventListener("input", () => { clearTimeout(tmr); tmr = setTimeout(() => { F.q = input.value; F.n = PAGE; writeHash(); renderList(); }, 160); });
  $("#kd-rclear").addEventListener("click", () => { try { localStorage.setItem("mocklab-khdict-v1", JSON.stringify({ v: 1, recent: [] })); } catch (e) {} renderRecent(); });
  window.addEventListener("mocklab:khdeck", () => { renderMy(); if (F.sel >= 0) { const b = detail.querySelector("[data-add]"); if (b) addBtn(b, K().get(F.sel)); } });
  window.addEventListener("hashchange", () => { readHash(); input.value = F.q; if (!F.q) { detail.innerHTML = ""; F.sel = -1; } refresh(true); });

  (function boot() {
    if (!K()) { setTimeout(boot, 50); return; }
    K().ready.then((ok) => {
      if (!ok) { filt.innerHTML = ""; list.innerHTML = `<div class="dc-card dc-none"><h2>사전을 불러오지 못했어요</h2><p class="tp-hint">새로고침해 보세요. 아래 시대별 용어 목록 페이지에서도 볼 수 있어요.</p></div>`; return; }
      M = K().meta();
      document.querySelector('[data-kd-n="all"]').textContent = M.n;
      document.querySelector('[data-kd-n="core"]').textContent = K().entries().filter((x) => x.lv === 1).length;
      readHash();
      input.value = F.q;
      refresh(true);
      renderRecent(); renderMy();
    });
  })();
})();
