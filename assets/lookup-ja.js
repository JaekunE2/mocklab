/* EJU 일본어 사전 팝업 (日本語 → 한국어) — lookup-ko.js(한국사 용어)와 같은 틀
 *   <script src="../assets/lookup-ja.js" data-root="main" defer></script>   (EJU 페이지·EJU 시험 실행기·VOCA 일본어 덱)
 * - 사전: <사이트 루트>/eju/data/glossary.json (tools/eju_glossary.py가 원본 content/eju/glossary/glossary.json에서 만듦)
 *   {items: [[표기, 읽기, 품사, 뜻, 카드 덱에 있음(1/0), 팁]], keys: {찾기 키: [항목 번호…]}} — 키 = 사전형 + 동사·형용사 활용 줄기(及ぼし·著しく…)
 * - 우클릭(데스크톱)·길게 누르기(휴대폰): 누른 글자를 덮는 가장 긴 키 → 사전형 표제어. 조사·조동사(て·た·ない·ます…)는 키 밖이라 저절로 빠진다.
 *   한 글자 키는 한자만(히라가나 한 글자는 잡지 않음). 선택한 말이 있으면 그 말로 먼저 찾는다.
 * - 조회마다 window "mocklab:lookup" {word, found, key, ja:true} (시험 실행기가 풀이 기록에 사전 사용 횟수로 남김), 최근 조회 localStorage "mocklab-jadict-v1".recent
 * - [dict-online] 사전에 있는 낱말에도 '인터넷 사전에서 보기' 단추, 선택한 말이 사전에 없으면 인터넷 사전 팝업(assets/dict-online.js)
 * - window.MocklabJa = { ready, items(), get(i), find(text, at), resolve(q), search(q, o), show(i, x, y), lookup(q, x, y), close() }
 */
(function () {
  "use strict";
  if (window.MocklabJa) return;
  const me = document.currentScript;
  const SITE_ROOT = (() => { try { return new URL("../", me && me.src ? me.src : location.href).href; } catch (e) { return "/"; } })();
  const GLOSS_URL = (me && me.dataset.glossJa) || SITE_ROOT + "eju/data/glossary.json";
  const DICT_URL = (me && me.dataset.dict) || SITE_ROOT + "eju/dict.html";
  const ROOT_SEL = (me && me.dataset.root) || "main";
  const LAZY = !!(me && me.id === "lk-ja-js");   // lookup.js가 VOCA 일본어 덱에서 늦게 불러온 경우
  const RECENT_KEY = "mocklab-jadict-v1";
  const PRESS_MS = 450, PRESS_SLOP = 10, WIN = 30;
  const JA_CH = /[ぁ-ゟァ-ヿ㐀-鿿々〆ヶ]/;
  const KANJI = /[㐀-鿿々〆ヶ]/;
  const KATA2HIRA = (s) => String(s || "").replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));

  /* ---------- 사전 받기 ---------- */
  let D = null, MAXLEN = 1;
  let startLoad;
  const kick = new Promise((res) => { startLoad = res; });
  const begin = () => startLoad();
  if (me && me.hasAttribute("data-eager")) begin();
  ["pointerdown", "touchstart", "keydown"].forEach((t) => document.addEventListener(t, begin, { once: true, passive: true, capture: true }));
  const idle = () => (window.requestIdleCallback ? requestIdleCallback(begin, { timeout: 1500 }) : setTimeout(begin, 300));
  if (document.readyState === "complete") idle(); else window.addEventListener("load", idle, { once: true });
  const ready = (async () => {
    await kick;
    try {
      const r = await fetch(new URL(GLOSS_URL, document.baseURI).href, { cache: "force-cache" });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const data = await r.json();
      if (!data || !Array.isArray(data.items) || !data.keys) throw new Error("bad glossary");
      D = data;
      for (const k in D.keys) if (k.length > MAXLEN) MAXLEN = k.length;
      MAXLEN = Math.min(MAXLEN, 16);
      return true;
    } catch (e) {
      console.warn("[lookup-ja] EJU 일본어 사전을 불러오지 못했어요:", e);
      return false;
    }
  })();
  const get = (i) => (D && D.items[i] ? { i, w: D.items[i][0], r: D.items[i][1], pos: D.items[i][2], ko: D.items[i][3], deck: !!D.items[i][4], tip: D.items[i][5] || "" } : null);
  const keyOk = (k) => k.length >= 2 || KANJI.test(k);

  /* ---------- 찾기 ---------- */
  // text 안 at번째 글자를 덮는 가장 긴 키 → {ids, start, end, key} | null
  function find(text, at) {
    if (!D || at < 0 || at >= text.length || !JA_CH.test(text[at])) return null;
    let best = null;
    for (let s = Math.max(0, at - MAXLEN + 1); s <= at; s++) {
      for (let len = Math.min(MAXLEN, text.length - s); s + len > at && len >= 1; len--) {
        const key = text.slice(s, s + len);
        if (!keyOk(key) || !D.keys[key]) continue;
        if (!best || len > best.len || (len === best.len && s < best.s)) best = { s, len, key };
        break;
      }
    }
    if (!best) return null;
    return { ids: D.keys[best.key].slice(), start: best.s, end: best.s + best.len, key: best.key };
  }
  // 검색어·선택한 말 → 항목 번호 목록: 그대로 → 〜 뗀 것 → 히라가나 읽기 → 안의 가장 긴 키
  function resolve(q) {
    if (!D) return [];
    const t = String(q || "").replace(/[\s〜～]/g, "");
    if (!t) return [];
    if (D.keys[t]) return D.keys[t].slice();
    const h = KATA2HIRA(t);
    const byR = [];
    D.items.forEach((x, i) => { if (x[1] === h) byR.push(i); });
    if (byR.length) return byR;
    let best = null;
    for (let k = 0; k < t.length; k++) { const r = find(t, k); if (r && (!best || r.end - r.start > best.end - best.start)) best = r; }
    return best ? best.ids : [];
  }
  // 사전 페이지 검색: 정확히 → 앞부분 → 읽기 앞부분 → 포함 → 뜻(한국어)
  function search(q, o) {
    o = o || {};
    if (!D) return [];
    const lim = o.limit || 80, out = [], seen = new Set();
    const push = (i, how) => { if (!seen.has(i) && out.length < lim) { seen.add(i); out.push({ i, how }); } };
    const raw = String(q || "").trim().replace(/[〜～]/g, "");
    if (!raw) return [];
    resolve(raw).forEach((i) => push(i, "exact"));
    const h = KATA2HIRA(raw), its = D.items;
    its.forEach((x, i) => { if (x[0].replace(/[〜～]/g, "").startsWith(raw)) push(i, "prefix"); });
    its.forEach((x, i) => { if (x[1] && x[1].replace(/[〜～]/g, "").startsWith(h)) push(i, "read"); });
    its.forEach((x, i) => { if (x[0].includes(raw)) push(i, "part"); });
    if (/[가-힣]/.test(raw)) its.forEach((x, i) => { if (x[3].includes(raw)) push(i, "ko"); });
    return out;
  }

  /* ---------- 최근 조회 ---------- */
  function readJSON(k) { try { const v = JSON.parse(localStorage.getItem(k)); return v && typeof v === "object" && !Array.isArray(v) ? v : null; } catch (e) { return null; } }
  function writeJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function noteRecent(t) {
    const d = readJSON(RECENT_KEY) || { v: 1, recent: [] };
    if (!Array.isArray(d.recent)) d.recent = [];
    d.recent = d.recent.filter((x) => x && x.w !== t);
    d.recent.unshift({ w: t, at: Date.now() });
    d.recent = d.recent.slice(0, 60);
    writeJSON(RECENT_KEY, d);
  }

  /* ---------- 팝업 ---------- */
  function injectStyle() {
    if (document.getElementById("lkj-style")) return;
    const st = document.createElement("style");
    st.id = "lkj-style";
    st.textContent = `
.lkj-pop{--k-paper:var(--lab-paper,#fff);--k-ink:var(--lab-ink,#1B2230);--k-muted:var(--lab-muted,#5E6573);--k-rule:var(--lab-rule,#DADCD6);
  --k-accent:var(--lab-accent,#1F3A68);--k-soft:var(--lab-accent-soft,#E6ECF5);
  position:fixed;z-index:2147483001;box-sizing:border-box;width:min(330px,calc(100vw - 24px));max-height:min(60vh,420px);overflow:auto;
  background:var(--k-paper);color:var(--k-ink);border:1px solid var(--k-rule);border-radius:10px;box-shadow:0 10px 30px rgba(0,0,0,.18);
  padding:12px 14px;display:grid;gap:7px;font-family:var(--lab-sans,system-ui,"Malgun Gothic",sans-serif);text-align:left;-webkit-user-select:text;user-select:text}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]) .lkj-pop{--k-paper:var(--lab-paper,#1B1F27);--k-ink:var(--lab-ink,#E5E7EB);--k-muted:var(--lab-muted,#9BA2AE);
  --k-rule:var(--lab-rule,#2F3541);--k-accent:var(--lab-accent,#9DB8E6);--k-soft:var(--lab-accent-soft,#233047)}}
:root[data-theme="dark"] .lkj-pop{--k-paper:var(--lab-paper,#1B1F27);--k-ink:var(--lab-ink,#E5E7EB);--k-muted:var(--lab-muted,#9BA2AE);
  --k-rule:var(--lab-rule,#2F3541);--k-accent:var(--lab-accent,#9DB8E6);--k-soft:var(--lab-accent-soft,#233047)}
.lkj-pop[hidden]{display:none}
.lkj-head{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;padding-right:26px}
.lkj-t{font-family:"Hiragino Sans","Yu Gothic UI","Yu Gothic","Meiryo","Noto Sans JP",sans-serif;font-size:22px;font-weight:700;line-height:1.25}
.lkj-r{font-family:"Hiragino Sans","Yu Gothic UI","Yu Gothic","Meiryo","Noto Sans JP",sans-serif;font-size:14.5px;color:var(--k-muted)}
.lkj-chips{display:flex;flex-wrap:wrap;gap:4px}
.lkj-chip{font-size:11.5px;font-weight:700;color:var(--k-accent);background:var(--k-soft);border-radius:4px;padding:2px 7px;white-space:nowrap}
.lkj-chip.f{color:var(--k-muted);background:none;border:1px solid var(--k-rule)}
.lkj-d{font-size:15px;line-height:1.6;margin:0;word-break:keep-all}
.lkj-tip{font-size:13px;line-height:1.55;margin:0;color:var(--k-muted);word-break:keep-all}
.lkj-form{font-size:12px;color:var(--k-muted);margin:0}
.lkj-alts{display:flex;flex-wrap:wrap;gap:5px;font-size:12px;color:var(--k-muted);align-items:center;padding-bottom:6px;border-bottom:1px dashed var(--k-rule)}
.lkj-alts button{border:1px solid var(--k-rule);background:none;color:var(--k-ink);border-radius:999px;padding:3px 9px;font:600 12px inherit;cursor:pointer;min-height:28px}
.lkj-close{position:absolute;top:6px;right:6px;width:30px;height:30px;border:0;background:none;color:var(--k-muted);cursor:pointer;font-size:19px;line-height:1;border-radius:5px;font-family:inherit}
.lkj-close:hover{background:var(--k-soft);color:var(--k-ink)}
.lkj-acts{display:flex;flex-wrap:wrap;gap:6px;padding-top:7px;border-top:1px dashed var(--k-rule)}
.lkj-act{display:inline-flex;align-items:center;gap:4px;min-height:32px;padding:0 11px;border-radius:999px;border:1px solid var(--k-rule);background:none;color:var(--k-ink);
  font:600 12.5px var(--lab-sans,system-ui,sans-serif);cursor:pointer;text-decoration:none}
.lkj-act:hover{border-color:var(--k-accent);color:var(--k-accent)}
.lkj-pop :focus-visible{outline:2px solid var(--k-accent);outline-offset:1px}
@media (pointer:coarse){.lkj-act{min-height:42px;padding:0 15px;font-size:13.5px}.lkj-alts button{min-height:36px;padding:4px 12px}}
.lkj-pop.lkj-sheet{left:0!important;right:0;top:auto!important;bottom:0;width:100%;max-height:56vh;border-radius:14px 14px 0 0;border-width:1px 0 0;
  padding:16px 18px calc(16px + env(safe-area-inset-bottom));box-shadow:0 -8px 28px rgba(0,0,0,.2)}
.lkj-sheet::before{content:"";justify-self:center;width:36px;height:4px;border-radius:2px;background:var(--k-rule);margin:-6px 0 2px}
.lkj-nocallout,.lkj-nocallout *{-webkit-touch-callout:none}`;
    document.head.appendChild(st);
  }
  let pop = null, lastTouch = 0, cur = null, shownAt = 0;
  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function ensurePop() {
    if (pop) return pop;
    injectStyle();
    pop = el("div", "lkj-pop");
    pop.id = "lkj-pop"; pop.hidden = true;
    pop.setAttribute("role", "dialog"); pop.setAttribute("aria-live", "polite"); pop.setAttribute("aria-label", "일본어 낱말 뜻");
    pop.addEventListener("mousedown", (ev) => { if (ev.target.closest("button")) ev.preventDefault(); });
    pop.addEventListener("click", (ev) => {
      if (ev.target.closest(".lkj-close")) { close(); return; }
      const g = ev.target.closest("button[data-go]");
      if (g) render(+g.dataset.go, cur && cur.ids, cur && cur.form);
    });
    document.body.appendChild(pop);
    return pop;
  }
  function render(i, ids, form) {
    const p = ensurePop(), x = get(i);
    if (!x) return;
    cur = { i, ids: ids || [i], form };
    p.textContent = "";
    const cb = el("button", "lkj-close", "×"); cb.type = "button"; cb.setAttribute("aria-label", "닫기"); p.appendChild(cb);
    if (cur.ids.length > 1) {
      const a = el("div", "lkj-alts"); a.appendChild(el("span", null, `뜻이 여럿 ${cur.ids.length}개:`));
      cur.ids.forEach((j) => { const y = get(j); const b = el("button", null, `${y.w}（${y.r}）`); b.type = "button"; b.dataset.go = j; b.lang = "ja"; if (j === i) b.setAttribute("aria-current", "true"); a.appendChild(b); });
      p.appendChild(a);
    }
    const h = el("div", "lkj-head");
    const t = el("span", "lkj-t", x.w); t.lang = "ja"; h.appendChild(t);
    if (x.r && x.r !== x.w) { const r = el("span", "lkj-r", x.r); r.lang = "ja"; h.appendChild(r); }
    p.appendChild(h);
    if (form && form !== x.w && form !== x.w.replace(/[〜～]/g, "")) { const f = el("p", "lkj-form"); f.appendChild(document.createTextNode("누른 말 ")); const s = el("span", null, form); s.lang = "ja"; f.appendChild(s); f.appendChild(document.createTextNode(" → 기본형")); p.appendChild(f); }
    const c = el("div", "lkj-chips");
    if (x.pos) c.appendChild(el("span", "lkj-chip", x.pos));
    if (x.deck) c.appendChild(el("span", "lkj-chip f", "EJU 카드에 있음"));
    p.appendChild(c);
    p.appendChild(el("p", "lkj-d", x.ko));
    if (x.tip) p.appendChild(el("p", "lkj-tip", x.tip));
    const acts = el("div", "lkj-acts");
    if (!/\/eju\/dict\.html$/.test(location.pathname)) { const a = el("a", "lkj-act", "사전에서 보기"); a.href = DICT_URL + "#q=" + encodeURIComponent(x.w); acts.appendChild(a); }
    if (x.deck) { const a = el("a", "lkj-act", "카드로 외우기"); a.href = SITE_ROOT + "teps/voca.html#/k/eju-ja"; acts.appendChild(a); }
    if (acts.childNodes.length) p.appendChild(acts);
    else p.appendChild(acts);
    attachOnline(p, x.w.replace(/[〜～]/g, ""), "ja", acts, "lkj-act");   // [dict-online]
  }
  function show(i, x, y, ids, raw) {
    if (!D || !get(i)) return null;
    try { if (window.MocklabLookup && window.MocklabLookup.close) window.MocklabLookup.close(); } catch (e) {}
    try { if (window.MocklabKo && window.MocklabKo.close) window.MocklabKo.close(); } catch (e) {}
    try { if (window.MocklabOnline && window.MocklabOnline.closePop) window.MocklabOnline.closePop(); } catch (e) {}
    lastX = x; lastY = y;
    render(i, ids, raw);
    pop.hidden = false; shownAt = Date.now();
    place(x, y);
    const w = get(i).w;
    noteRecent(w);
    try { window.dispatchEvent(new CustomEvent("mocklab:lookup", { detail: { word: w, found: true, key: w, ja: true, raw: raw || w } })); } catch (e) {}
    return { word: w, found: true, key: w, ids: ids || [i] };
  }
  function place(x, y) {
    const vw = window.innerWidth, vh = window.innerHeight;
    if (vw < 600) { pop.classList.add("lkj-sheet"); pop.style.left = pop.style.top = ""; return; }
    pop.classList.remove("lkj-sheet");
    if (x == null || y == null) { x = vw / 2 - 165; y = vh * 0.22; }
    const r = pop.getBoundingClientRect();
    let left = x + 12, top = y + 14;
    if (left + r.width > vw - 12) left = Math.max(12, vw - r.width - 12);
    if (top + r.height > vh - 12) top = Math.max(12, y - r.height - 14);
    pop.style.left = left + "px"; pop.style.top = top + "px";
  }
  function close() { if (pop && !pop.hidden) pop.hidden = true; }
  /* [dict-online] 인터넷 사전 조각(dict-online.js)을 늦게 불러온다: 우리 사전에 있어도 '인터넷 사전에서 보기', 선택한 말이 우리 사전에 없으면 인터넷 사전 팝업 */
  let onlineP = null, lastX = null, lastY = null;
  function loadOnline() {
    if (window.MocklabOnline) return Promise.resolve(window.MocklabOnline);
    if (!onlineP) onlineP = new Promise((res, rej) => {
      const s = document.createElement("script");
      s.id = "dol-js"; s.async = true; s.src = SITE_ROOT + "assets/dict-online.js";
      s.onload = () => res(window.MocklabOnline); s.onerror = () => { onlineP = null; rej(new Error("dict-online")); };
      document.head.appendChild(s);
    });
    return onlineP;
  }
  kick.then(() => { loadOnline().catch(() => {}); });
  function attachOnline(p, term, lang, row, cls) {
    loadOnline().then((O) => {
      if (!O || !row.isConnected || p.hidden) return;
      O.mount(p, { lang, term, auto: false, before: row, row, actClass: cls, onChange: () => place(lastX, lastY) });
      place(lastX, lastY);
    }, () => { /* 못 받아도 우리 사전 결과는 그대로 */ });
  }
  function selMiss(x, y, re, max) {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
    const t = sel.toString().replace(/\s+/g, " ").trim();
    if (!t || t.length > max || !re.test(t)) return null;
    for (const b of sel.getRangeAt(0).getClientRects()) if (x >= b.left - 2 && x <= b.right + 2 && y >= b.top - 2 && y <= b.bottom + 2) return t;
    return null;
  }
  function showMiss(t, x, y, lang) {
    close();
    loadOnline().then((O) => { if (O) O.popup(lang, t, x, y); }, () => {});
  }
  /* [/dict-online] */

  /* ---------- 좌표 → 낱말 ---------- */
  function caretAt(x, y) {
    if (document.caretPositionFromPoint) { const p = document.caretPositionFromPoint(x, y); return p ? { node: p.offsetNode, off: p.offset } : null; }
    if (document.caretRangeFromPoint) { const r = document.caretRangeFromPoint(x, y); return r ? { node: r.startContainer, off: r.startOffset } : null; }
    return null;
  }
  function charRectHas(node, i, x, y, pad) {
    const r = document.createRange();
    r.setStart(node, i); r.setEnd(node, i + 1);
    for (const b of r.getClientRects()) if (x >= b.left - pad && x <= b.right + pad && y >= b.top - pad && y <= b.bottom + pad) return true;
    return false;
  }
  function charAt(target, x, y) {
    const c = caretAt(x, y);
    if (c && c.node && c.node.nodeType === 3 && target.contains(c.node)) {
      const t = c.node.textContent;
      for (const o of [c.off, c.off - 1]) if (o >= 0 && o < t.length && charRectHas(c.node, o, x, y, 1)) return { node: c.node, off: o };
    }
    const w = document.createTreeWalker(target, NodeFilter.SHOW_TEXT);
    let n, guard = 0;
    while ((n = w.nextNode()) && guard < 4000) {
      const t = n.textContent;
      if (!JA_CH.test(t)) { guard += t.length; continue; }
      for (let i = 0; i < t.length && guard < 4000; i++, guard++) if (JA_CH.test(t[i]) && charRectHas(n, i, x, y, 0)) return { node: n, off: i };
    }
    return null;
  }
  const BLOCK = /^(P|LI|TD|TH|DD|DT|H[1-6]|FIGCAPTION|BLOCKQUOTE|LABEL|BUTTON|DIV|SECTION|ARTICLE|PRE|SUMMARY|CAPTION|SPAN)$/;
  function termAtPoint(target, x, y) {
    const hit = charAt(target, x, y);
    if (!hit || !JA_CH.test(hit.node.textContent[hit.off] || "")) return null;
    let blk = hit.node.parentElement;
    while (blk && blk !== document.body && !/^(P|LI|TD|TH|DD|DT|H[1-6]|FIGCAPTION|BLOCKQUOTE|LABEL|BUTTON|DIV|SECTION|ARTICLE|PRE|SUMMARY|CAPTION)$/.test(blk.tagName)) blk = blk.parentElement;
    if (!blk) return null;
    const w = document.createTreeWalker(blk, NodeFilter.SHOW_TEXT);
    let text = "", at = -1, n;
    while ((n = w.nextNode())) {
      if (n.parentElement && n.parentElement.closest("rt")) continue;   // 후리가나는 건너뜀
      if (n === hit.node) at = text.length + hit.off;
      text += n.textContent;
      if (text.length > 6000) break;
    }
    if (at < 0) return null;
    const a = Math.max(0, at - WIN), b = Math.min(text.length, at + WIN);
    const r = find(text.slice(a, b), at - a);
    return r ? { ids: r.ids, term: text.slice(a + r.start, a + r.end) } : null;
  }
  void BLOCK;
  function selected(x, y) {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
    const t = sel.toString().replace(/\s+/g, "").trim();
    if (!t || t.length > 24 || !JA_CH.test(t)) return null;
    let inside = false;
    for (const b of sel.getRangeAt(0).getClientRects()) if (x >= b.left - 2 && x <= b.right + 2 && y >= b.top - 2 && y <= b.bottom + 2) inside = true;
    if (!inside) return null;
    const ids = resolve(t);
    return ids.length ? { ids, term: t } : null;
  }
  function targetEl(t) {
    if (!t) return null;
    if (t.nodeType === 3) t = t.parentElement;
    if (!t || !t.closest) return null;
    if (pop && pop.contains(t)) return null;
    if (document.getElementById("lk-pop") && document.getElementById("lk-pop").contains(t)) return null;
    if (document.getElementById("lkk-pop") && document.getElementById("lkk-pop").contains(t)) return null;
    if (t.closest("input, textarea, select, [contenteditable=''], [contenteditable='true'], [data-lk-off], [lang='en'], .katex, .eju-sheet")) return null;
    if (LAZY && document.documentElement.dataset.vcLang !== "ja") return null;   // 공용 VOCA: 일본어 덱 화면에서만
    return t.closest(ROOT_SEL) ? t : null;
  }
  function lookupAt(t, x, y) { return selected(x, y) || termAtPoint(t, x, y); }

  /* ---------- 데스크톱: 우클릭 ---------- */
  document.addEventListener("contextmenu", (ev) => {
    if (!D || ev.defaultPrevented) return;
    if (Date.now() - lastTouch < 1500) { ev.preventDefault(); return; }
    const t = targetEl(ev.target);
    if (!t) return;
    const r = lookupAt(t, ev.clientX, ev.clientY);
    if (!r) {                                            // 선택한 말이 우리 사전에 없으면 인터넷 사전 [dict-online]
      const m = selMiss(ev.clientX, ev.clientY, JA_CH, 24);
      if (m) { ev.preventDefault(); showMiss(m, ev.clientX, ev.clientY, "ja"); }
      return;
    }
    ev.preventDefault();
    show(r.ids[0], ev.clientX, ev.clientY, r.ids, r.term);
  });
  document.addEventListener("mousedown", (ev) => {
    if (!D || ev.button !== 2) return;
    const t = targetEl(ev.target);
    if (t && termAtPoint(t, ev.clientX, ev.clientY)) ev.preventDefault();
  });

  /* ---------- 휴대폰: 길게 누르기 ---------- */
  let press = null;
  function cancelPress() { if (!press) return; clearTimeout(press.timer); if (press.root) press.root.classList.remove("lkj-nocallout"); press = null; }
  document.addEventListener("touchstart", (ev) => {
    cancelPress();
    if (!D || ev.touches.length !== 1) return;
    const tp = ev.touches[0], t = targetEl(ev.target);
    if (!t) return;
    const x = tp.clientX, y = tp.clientY;
    if (!termAtPoint(t, x, y)) return;
    const root = t.closest(ROOT_SEL);
    if (root) root.classList.add("lkj-nocallout");
    press = { x, y, t, root, timer: setTimeout(() => {
      if (!press) return;
      const r = termAtPoint(press.t, press.x, press.y);
      if (r) { lastTouch = Date.now(); try { window.getSelection().removeAllRanges(); } catch (e) {} show(r.ids[0], press.x, press.y, r.ids, r.term); }
    }, PRESS_MS) };
  }, { passive: true });
  document.addEventListener("touchmove", (ev) => {
    if (!press) return;
    const tp = ev.touches[0];
    if (!tp || Math.hypot(tp.clientX - press.x, tp.clientY - press.y) > PRESS_SLOP) cancelPress();
  }, { passive: true });
  document.addEventListener("touchend", (ev) => { if (Date.now() - lastTouch < 1500 && ev.cancelable) ev.preventDefault(); cancelPress(); });
  document.addEventListener("touchcancel", cancelPress, { passive: true });
  document.addEventListener("selectstart", (ev) => { if (Date.now() - lastTouch < 800) ev.preventDefault(); });

  /* ---------- 닫기 ---------- */
  document.addEventListener("pointerdown", (ev) => { if (pop && !pop.hidden && !pop.contains(ev.target)) close(); }, true);
  document.addEventListener("keydown", (ev) => { if (ev.key === "Escape") close(); });
  document.addEventListener("scroll", (ev) => { if (pop && !pop.hidden && Date.now() - shownAt > 500 && !(ev.target instanceof Node && pop.contains(ev.target))) close(); }, { capture: true, passive: true });
  window.addEventListener("resize", close, { passive: true });

  window.MocklabJa = {
    ready, close, find, resolve, search, get,
    items: () => (D ? D.items : []),
    show(i, x, y) { return show(i, x, y); },
    lookup(q, x, y) { const ids = resolve(q); return ids.length ? show(ids[0], x, y, ids, q) : null; },
  };
})();
