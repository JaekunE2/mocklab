/* 영어 사전 페이지 (teps/dict.html)
 * - 뜻·기본형 추정·구절 맞추기는 lookup.js(window.MocklabLookup)를 그대로 쓴다.
 * - 단어장·예문 색인: data/dict/<첫 글자>.json {키: {d:[[덱, Day]], x:[[영문, 해석, 출처, 링크]]}} — 찾을 때 그 글자 파일만 받는다.
 * - 최근 찾은 단어: localStorage "mocklab-dict-v1".recent(lookup.js가 기록) + TEPS 풀이 기록의 lookups
 * - 내 단어장: window.MocklabMyDeck (localStorage "mocklab-voca-v1".my)
 * - 주소: dict.html#q=<단어>
 */
(function () {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const res = $("#dc-result"), form = $("#dc-form"), input = $("#dc-q"), sug = $("#dc-sug");
  if (!res || !form) return;
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const readJSON = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const L = () => window.MocklabLookup, MY = () => window.MocklabMyDeck;

  /* [dict-online] 우리 사전 결과 아래에 '인터넷 사전에서 보기' 단추(+ 없을 때는 인터넷 사전 뜻) */
  function onlineFor(term, auto) {
    const O = window.MocklabOnline, card = res.querySelector(".dc-card");
    if (!O || !card || !/[A-Za-z]/.test(term)) return;
    const host = document.createElement("div");
    host.className = "dol dc-online";
    card.appendChild(host);
    O.mount(host, { lang: "en", term, auto });
  }

  /* 덱 이름 */
  let DECKS = { teps: { short: "TEPS 80일", title: "TEPS VOCA 80일" } };
  fetch("data/decks/index.json").then((r) => (r.ok ? r.json() : null)).then((x) => {
    if (x && Array.isArray(x.decks)) x.decks.forEach((d) => { DECKS[d.id] = d; });
  }).catch(() => {});
  const deckHref = (id, n) => (id === "teps" ? `voca.html#/day/${n}` : `voca.html#/k/${encodeURIComponent(id)}/day/${n}`);

  /* 색인(첫 글자별) */
  const idxCache = new Map();
  function idxFor(key) {
    const c = /^[a-z]/.test(key) ? key[0] : "_";
    if (!idxCache.has(c)) idxCache.set(c, fetch(`data/dict/${c}.json`).then((r) => (r.ok ? r.json() : {})).catch(() => ({})));
    return idxCache.get(c).then((m) => m[key] || null);
  }

  /* 발음 */
  const canSpeak = typeof window.speechSynthesis !== "undefined" && typeof window.SpeechSynthesisUtterance !== "undefined";
  function speak(t) {
    if (!canSpeak) return;
    try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = "en-US"; u.rate = 0.92; speechSynthesis.speak(u); } catch (e) {}
  }
  const spk = (t, label) => canSpeak ? `<button type="button" class="vc-spk sm" data-say="${esc(t)}" aria-label="${esc(label)}" title="${esc(label)}"><svg class="vc-ic" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 7.5v5h3l4 3.5v-12l-4 3.5z"/><path d="M13.5 7.2a3.6 3.6 0 0 1 0 5.6M15.8 4.8a7 7 0 0 1 0 10.4"/></svg></button>` : "";

  /* ---------------- 검색 ---------------- */
  let sortedKeys = null;
  function keys() { if (!sortedKeys) sortedKeys = L().keys().sort(); return sortedKeys; }
  function prefix(q, n) {
    const ks = keys(), out = [];
    let lo = 0, hi = ks.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (ks[m] < q) lo = m + 1; else hi = m; }
    for (let i = lo; i < ks.length && out.length < n && ks[i].startsWith(q); i++) out.push(ks[i]);
    return out;
  }
  let current = null, gen = 0;
  async function search(raw, opts) {
    const o = opts || {};
    const q = String(raw || "").replace(/[’]/g, "'").replace(/\s+/g, " ").trim();
    hideSug();
    if (!q) { renderHome(); return; }
    if (!/[A-Za-z]/.test(q)) { res.innerHTML = `<div class="dc-card dc-none"><h2>영어로 찾아 주세요</h2><p class="tp-hint">이 사전은 영어 → 한국어 사전이에요. 한국어로 찾으려면 단어장 목록 화면의 검색을 써 보세요.</p></div>`; return; }
    const my = ++gen;
    const words = q.match(/[A-Za-z]+(?:['\-][A-Za-z]+)*/g) || [];
    let r = null, phrase = null;
    if (words.length > 1) {
      phrase = L().phrase(q);
      if (phrase) r = { word: q, key: phrase.key, e: L().entry(phrase.key), notes: phrase.exact ? [] : [`“${q}”에 들어 있는 표현`] };
    } else {
      r = L().resolve(words[0] || q);
    }
    if (!o.noHash) { try { history.replaceState(null, "", "#q=" + encodeURIComponent(q)); } catch (e) {} }
    if (!o.noRecord) record(q, r && r.key, !!(r && !r.notFound && (r.e || r.parts)));
    if (!r || r.notFound) { renderNone(q, words); return onlineFor(q, true); }
    if (r.parts) { renderParts(q, r); return onlineFor(q, false); }
    let info = await idxFor(r.key);
    // 활용형이 사전에 따로 있으면(analyzed) 단어장·예문은 기본형(analyze) 쪽에 있다
    if (!info && !/\s/.test(r.key)) {
      const base = L().lemmaCandidates(r.key).map((c) => c[0]).find((c) => L().has(c));
      if (base) { const bi = await idxFor(base); if (bi) { info = bi; r.baseOf = base; } }
    }
    if (my !== gen) return;
    render(q, r, info);
    onlineFor(r.key, false);
  }
  function record(term, key, found) {
    const d = readJSON("mocklab-dict-v1") || { v: 1, recent: [] };
    if (!Array.isArray(d.recent)) d.recent = [];
    const w = term.toLowerCase();
    d.recent = d.recent.filter((x) => x && x.w !== w);
    d.recent.unshift({ w, key: key || null, found, at: Date.now() });
    d.recent = d.recent.slice(0, 100);
    try { localStorage.setItem("mocklab-dict-v1", JSON.stringify(d)); } catch (e) {}
    renderRecent();
  }

  /* ---------------- 결과 ---------------- */
  function render(q, r, info) {
    const e = r.e, key = r.key;
    const forms = [];
    if (r.lemma) forms.push(`<b>${esc(key)}</b>의 활용형으로 찾았어요`);
    if (e[2]) forms.push(esc(e[2]));
    (r.notes || []).forEach((n) => forms.push(esc(n)));
    if (r.baseOf) forms.push(`아래 단어장·예문은 기본형 <button type="button" class="dc-wbtn" data-q="${esc(r.baseOf)}" lang="en">${esc(r.baseOf)}</button> 기준`);
    const decks = (info && info.d) || [];
    const ex = (info && info.x) || [];
    current = { w: key, pos: e[0] || "", ko: e[1] || "", form: e[2] || "", ex: ex[0] ? ex[0][0] : "", ex_ko: ex[0] ? ex[0][1] : "" };
    const inMy = MY() && MY().has(key);
    res.innerHTML = `<article class="dc-card" data-key="${esc(key)}">
      <div class="dc-head">
        <h2 class="dc-w" lang="en">${esc(key)}</h2>${e[0] ? `<span class="vc-pos">${esc(e[0])}</span>` : ""}${spk(key, "발음 듣기")}
        <button type="button" class="vc-mybtn${inMy ? " on" : ""}" id="dc-my-btn" aria-pressed="${inMy}">${inMy ? "✓ 내 단어장에 있음" : "+ 내 단어장"}</button>
      </div>
      ${q.toLowerCase() !== key ? `<p class="dc-asked">찾은 말: <b lang="en">${esc(q)}</b></p>` : ""}
      <p class="dc-ko">${esc(e[1] || "")}</p>
      ${forms.length ? `<p class="dc-forms"><span>형태</span>${forms.join(" · ")}</p>` : ""}
      ${decks.length ? `<div class="dc-sec"><h3>들어 있는 단어장</h3><ul class="dc-decks">${decks.map(([id, n]) => {
        const m = DECKS[id] || { short: id };
        return `<li><a href="${deckHref(id, n)}"><b>${esc(m.short || id)}</b> Day ${n}</a></li>`;
      }).join("")}</ul></div>` : ""}
      ${ex.length ? `<div class="dc-sec"><h3>예문 <small>이 사이트에 실린 문장</small></h3><ul class="dc-ex">${ex.map(([en, ko, src, href]) => `<li>
          <p class="en" lang="en">${markWord(en, q, key)}${spk(en, "예문 듣기")}</p>${ko ? `<p class="ko">${esc(ko)}</p>` : ""}
          <p class="src">${href ? `<a href="${esc(href)}">${esc(src)}</a>` : esc(src)}</p></li>`).join("")}</ul></div>` : ""}
      ${!decks.length && !ex.length ? `<p class="tp-hint">이 단어는 아직 사이트의 단어장·예문에 나오지 않아요.</p>` : ""}
    </article>`;
    bindCard();
  }
  function markWord(en, q, key) {
    const s = esc(en);
    const base = key.split(" ")[0].replace(/[^a-z']/g, "");
    if (!base || base.length < 2) return s;
    const stem = base.length > 4 ? base.slice(0, base.length - (/e$/.test(base) ? 1 : 0)) : base;
    try { return s.replace(new RegExp(`\\b(${stem.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[a-z']*)`, "i"), "<mark>$1</mark>"); } catch (e) { return s; }
  }
  function renderParts(q, r) {
    current = null;
    res.innerHTML = `<article class="dc-card"><div class="dc-head"><h2 class="dc-w" lang="en">${esc(q)}</h2><span class="vc-pos">합성어</span></div>
      <ul class="dc-parts">${r.parts.map((p) => p.notFound ? `<li><b lang="en">${esc(p.word)}</b> 사전에 없는 단어예요</li>`
        : `<li><button type="button" class="dc-wbtn" data-q="${esc(p.key)}" lang="en">${esc(p.word)}</button> <span class="vc-pos">${esc(p.e[0] || "")}</span> ${esc(p.e[1] || "")}${p.lemma ? ` <small>(${esc(p.key)})</small>` : ""}</li>`).join("")}</ul></article>`;
    bindCard();
  }
  function renderNone(q, words) {
    current = null;
    const near = words.length === 1 ? prefix(words[0].toLowerCase().slice(0, Math.max(2, words[0].length - 2)), 8) : [];
    const each = words.length > 1 ? words.map((w) => ({ w, r: L().resolve(w) })) : [];
    res.innerHTML = `<article class="dc-card dc-none"><h2>‘${esc(q)}’은(는) 사전에 없어요</h2>
      ${each.length ? `<p class="tp-hint">구절 전체는 없어 단어별 뜻을 보여드려요.</p><ul class="dc-parts">${each.map(({ w, r }) => r && !r.notFound && r.e
        ? `<li><button type="button" class="dc-wbtn" data-q="${esc(r.key)}" lang="en">${esc(w)}</button> <span class="vc-pos">${esc(r.e[0] || "")}</span> ${esc(r.e[1] || "")}</li>`
        : `<li><b lang="en">${esc(w)}</b> <small>사전에 없어요</small></li>`).join("")}</ul>` : ""}
      ${near.length ? `<p class="tp-hint">비슷한 철자:</p><div class="dc-chips">${near.map((k) => `<button type="button" class="dc-chip" data-q="${esc(k)}" lang="en">${esc(k)}</button>`).join("")}</div>` : ""}
    </article>`;
    bindCard();
  }
  function bindCard() {
    res.querySelectorAll("[data-q]").forEach((b) => b.addEventListener("click", () => { input.value = b.dataset.q; search(b.dataset.q); }));
    const mb = res.querySelector("#dc-my-btn");
    if (mb) mb.addEventListener("click", () => {
      if (!current || !MY()) return;
      if (MY().has(current.w)) MY().remove(current.w); else MY().add(Object.assign({ src: "dict" }, current));
      const on = MY().has(current.w);
      mb.classList.toggle("on", on); mb.setAttribute("aria-pressed", on); mb.textContent = on ? "✓ 내 단어장에 있음" : "+ 내 단어장";
      renderMy();
    });
  }
  function renderHome() {
    current = null;
    const pick = ["analyze", "take for granted", "affect", "went", "studies", "I'm swamped", "look up to", "nevertheless"];
    res.innerHTML = `<div class="dc-card dc-start"><h2>무엇을 찾을까요?</h2><p class="tp-hint">단어, 활용형, 여러 단어로 된 표현을 넣어 보세요.</p>
      <div class="dc-chips">${pick.map((k) => `<button type="button" class="dc-chip" data-q="${esc(k)}" lang="en">${esc(k)}</button>`).join("")}</div></div>`;
    bindCard();
  }

  /* ---------------- 추천(자동 완성) ---------------- */
  let sugIdx = -1;
  function hideSug() { sug.hidden = true; sug.innerHTML = ""; sugIdx = -1; input.setAttribute("aria-expanded", "false"); }
  function showSug() {
    const q = input.value.toLowerCase().replace(/[’]/g, "'").trim();
    if (!q || !L() || !L().keys().length) return hideSug();
    const list = prefix(q, 8);
    if (!list.length || (list.length === 1 && list[0] === q)) return hideSug();
    sug.innerHTML = list.map((k, i) => { const e = L().entry(k) || []; return `<li role="option" id="dc-s${i}" data-q="${esc(k)}"><b lang="en">${esc(k)}</b><span>${esc((e[1] || "").split(/[;,]/)[0])}</span></li>`; }).join("");
    sug.hidden = false; sugIdx = -1; input.setAttribute("aria-expanded", "true");
    sug.querySelectorAll("li").forEach((li) => li.addEventListener("mousedown", (ev) => { ev.preventDefault(); input.value = li.dataset.q; search(li.dataset.q); }));
  }
  input.addEventListener("input", showSug);
  input.addEventListener("keydown", (e) => {
    const items = [...sug.querySelectorAll("li")];
    if (!items.length || sug.hidden) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      sugIdx = (sugIdx + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
      items.forEach((li, i) => li.setAttribute("aria-selected", i === sugIdx));
      input.setAttribute("aria-activedescendant", items[sugIdx].id);
    } else if (e.key === "Enter" && sugIdx >= 0) {
      e.preventDefault(); input.value = items[sugIdx].dataset.q; search(input.value);
    } else if (e.key === "Escape") hideSug();
  });
  input.addEventListener("blur", () => setTimeout(hideSug, 150));
  form.addEventListener("submit", (e) => { e.preventDefault(); search(input.value); });

  /* ---------------- 최근 찾은 단어 · 내 단어장 ---------------- */
  function recentList() {
    const out = new Map();
    const d = readJSON("mocklab-dict-v1");
    ((d && d.recent) || []).forEach((x) => { if (x && x.w && !out.has(x.w)) out.set(x.w, x.at || 0); });
    // TEPS 풀이 기록에 남은 우클릭 조회
    const t = readJSON("mocklab-teps-v1");
    const hist = t && Array.isArray(t.history) ? t.history : Array.isArray(t) ? t : [];
    hist.slice(-10).reverse().forEach((h) => Object.keys((h && h.lookups) || {}).forEach((w) => { if (!out.has(w)) out.set(w, h.at || 0); }));
    return [...out.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30).map((x) => x[0]);
  }
  function renderRecent() {
    const box = $("#dc-recent"), list = recentList();
    $("#dc-rclear").hidden = !list.length;
    box.innerHTML = list.length ? list.map((w) => `<button type="button" class="dc-chip" data-q="${esc(w)}" lang="en">${esc(w)}</button>`).join("")
      : `<p class="tp-hint">아직 찾은 단어가 없어요.</p>`;
    box.querySelectorAll("[data-q]").forEach((b) => b.addEventListener("click", () => { input.value = b.dataset.q; search(b.dataset.q, { noRecord: false }); }));
  }
  $("#dc-rclear").addEventListener("click", () => {
    const d = readJSON("mocklab-dict-v1") || {};
    d.recent = [];
    try { localStorage.setItem("mocklab-dict-v1", JSON.stringify(d)); } catch (e) {}
    renderRecent();
  });
  function renderMy() {
    const box = $("#dc-my");
    const items = MY() ? MY().list() : [];
    box.innerHTML = items.length ? items.slice().reverse().map((x) => `<li><button type="button" class="dc-wbtn" data-q="${esc(x.w)}" lang="en">${esc(x.w)}</button><span>${esc((x.ko || "").split(/[;,]/)[0])}</span>
        <button type="button" class="dc-del" data-del="${esc(x.w)}" aria-label="${esc(x.w)} 빼기" title="빼기">×</button></li>`).join("")
      : `<li class="tp-hint">비어 있어요. 찾은 단어에서 ‘+ 내 단어장’을 누르세요.</li>`;
    box.querySelectorAll("[data-q]").forEach((b) => b.addEventListener("click", () => { input.value = b.dataset.q; search(b.dataset.q); }));
    box.querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", () => {
      MY().remove(b.dataset.del); renderMy();
      const mb = res.querySelector("#dc-my-btn");
      if (mb && current && current.w === b.dataset.del) { mb.classList.remove("on"); mb.setAttribute("aria-pressed", "false"); mb.textContent = "+ 내 단어장"; }
    }));
  }
  window.addEventListener("mocklab:mydeck", renderMy);
  window.addEventListener("storage", (e) => { if (e.key === "mocklab-voca-v1") renderMy(); if (e.key === "mocklab-dict-v1") renderRecent(); });
  // 결과 안 예문에서 우클릭으로 다른 단어를 찾으면 최근 목록 갱신
  window.addEventListener("mocklab:lookup", () => setTimeout(renderRecent, 0));
  res.addEventListener("click", (e) => { const b = e.target.closest("[data-say]"); if (b) { e.preventDefault(); speak(b.dataset.say); } });

  /* ---------------- 시작 ---------------- */
  const fromHash = () => { const m = /[#&]q=([^&]*)/.exec(location.hash); return m ? decodeURIComponent(m[1]) : ""; };
  window.addEventListener("hashchange", () => { const q = fromHash(); if (q && q !== input.value) { input.value = q; search(q, { noHash: true }); } });
  renderRecent(); renderMy();
  const ready = L() && L().ready;
  Promise.resolve(ready).then((ok) => {
    if (!ok) { res.innerHTML = `<div class="dc-card dc-none"><h2>사전을 불러오지 못했어요</h2><p class="tp-hint">새로고침해 보세요.</p></div>`; return; }
    const q = fromHash();
    if (q) { input.value = q; search(q, { noHash: true }); } else renderHome();
  });
})();
