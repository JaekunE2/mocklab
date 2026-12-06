/* 한국사 용어 사전 팝업 (lookup.js의 한국어 용어 모드)
 *   <script src="../assets/lookup-ko.js" data-root="main" defer></script>   (한국사 페이지만)
 *   영어 사전(lookup.js)이 있는 공용 페이지는 [data-gloss-ko] 요소가 보이면 lookup.js가 이 파일을 늦게 불러온다.
 * - 사전: <사이트 루트>/kh/data/glossary.json (tools/kh_glossary.py가 생성). 첫 화면 뒤 한가할 때 또는 첫 터치·키 입력 때 받는다.
 * - 우클릭(데스크톱)·길게 누르기(휴대폰): 누른 글자를 덮는 가장 긴 표제어(띄어쓰기 무시, 다른 이름·한자 포함)를 찾는다.
 *   조사는 표제어 밖이라 저절로 빠지고, 선택한 말·검색어는 조사(은/는/이/가/을/를/의/에/에서/와/과/으로/로 …)를 떼고 찾는다.
 *   두 글자 이하 표제어는 낱말 첫머리에서만 맞춘다(‘통일신라’ 안의 ‘신라’ 등 오인 방지).
 * - 조회마다 window "mocklab:lookup" {word, found, key, ko:true} (시험 실행기가 풀이 기록에 사전 사용 횟수로 남김),
 *   최근 조회 localStorage "mocklab-khdict-v1".recent.
 * - ‘+ 카드에 추가’: localStorage "mocklab-khdeck-v1" (VOCA의 ‘내 한국사 카드’ 덱 kh-my). 바뀌면 "mocklab:khdeck".
 * - window.MocklabKo = { ready, entries(), get(i), byTerm(t), resolve(q), search(q, o), chosung(s), find(text, at), show(i, x, y), close() }
 * - window.MocklabKhDeck = { list(), has(t), add(entry), remove(t) }
 * - [dict-online] 사전에 있는 용어에도 '인터넷 사전에서 보기' 단추, 선택한 말이 사전에 없으면 인터넷 사전 팝업(assets/dict-online.js)
 */
(function () {
  "use strict";
  if (window.MocklabKo) return;
  const me = document.currentScript;
  const SITE_ROOT = (() => { try { return new URL("../", me && me.src ? me.src : location.href).href; } catch (e) { return "/"; } })();
  const GLOSS_URL = (me && me.dataset.glossKo) || SITE_ROOT + "kh/data/glossary.json";
  const DICT_URL = (me && me.dataset.dict) || SITE_ROOT + "kh/dict.html";
  const ROOT_SEL = (me && me.dataset.root) || "main";
  const LAZY = !!(me && me.id === "lk-ko-js");   // lookup.js가 공용 페이지에서 늦게 불러온 경우
  const DECK_KEY = "mocklab-khdeck-v1", RECENT_KEY = "mocklab-khdict-v1";
  const PRESS_MS = 450, PRESS_SLOP = 10, WIN = 40;
  const KO_CH = /[가-힣㐀-鿿豈-﫿]/;            // 한글 음절·한자
  const KEY_CH = /[0-9A-Za-z가-힣㐀-鿿豈-﫿·]/;   // 표제어에 들어가는 글자(띄어쓰기는 무시)

  /* ---------- 정규화: 띄어쓰기·괄호 빼기, 이체자 → 정자 ---------- */
  const VARIANT = { "国": "國", "学": "學", "会": "會", "実": "實", "経": "經", "礼": "禮", "仏": "佛", "広": "廣", "観": "觀", "宝": "寶",
    "楽": "樂", "図": "圖", "軍": "軍", "伝": "傳", "辺": "邊", "総": "總", "竜": "龍", "龙": "龍", "庁": "廳", "台": "臺", "万": "萬", "与": "與",
    "来": "來", "旧": "舊", "条": "條", "将": "將", "独": "獨", "戦": "戰", "権": "權", "党": "黨", "団": "團", "県": "縣", "郷": "鄕", "郎": "郞",
    "敎": "教", "眞": "真", "靑": "青", "淸": "清", "內": "內" };
  function norm(s) {
    let o = "";
    for (const ch of String(s || "")) {
      if (/\s/.test(ch) || /[()\[\]『』「」《》〈〉“”‘’"'.,!?]/.test(ch)) continue;
      o += VARIANT[ch] || (ch === "・" || ch === "ㆍ" ? "·" : ch);
    }
    return o;
  }
  const JOSA = ["에서는", "으로는", "에서도", "에게서", "으로서", "으로써", "이라는", "이라고", "이었다", "였다", "에서", "으로", "에게", "까지", "부터", "이다",
    "이며", "이고", "라는", "와의", "과의", "에는", "에도", "로는", "은", "는", "이", "가", "을", "를", "의", "에", "와", "과", "로", "도", "만", "께"];

  /* ---------- 초성 ---------- */
  const CHO = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ";
  function chosung(s) {
    let o = "";
    for (const ch of String(s || "")) {
      const c = ch.charCodeAt(0);
      if (c >= 0xAC00 && c <= 0xD7A3) o += CHO[Math.floor((c - 0xAC00) / 588)];
      else if (/[ㄱ-ㅎ0-9A-Za-z]/.test(ch)) o += ch;
    }
    return o;
  }

  /* ---------- 사전 받기 ---------- */
  let D = null, KEYS = new Map(), MAXLEN = 2;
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
      if (!data || !Array.isArray(data.items)) throw new Error("bad glossary");
      D = data;
      index();
      return true;
    } catch (e) {
      console.warn("[lookup-ko] 한국사 용어 사전을 불러오지 못했어요:", e);
      return false;
    }
  })();
  function addKey(k, i, alt) {
    if (!k || k.length < 2) return;
    const a = KEYS.get(k);
    if (!a) KEYS.set(k, [i]);
    else if (!a.includes(i)) { if (alt) a.push(i); else a.unshift(i); }
    if (k.length > MAXLEN) MAXLEN = k.length;
  }
  function index() {
    D.items.forEach((x, i) => {
      x.i = i;
      x.cs = chosung(x.t);
      addKey(norm(x.t), i, false);
      (x.alt || []).forEach((a) => addKey(norm(a), i, true));
      if (x.h) addKey(norm(x.h), i, true);
    });
    MAXLEN = Math.min(MAXLEN, 24);
  }
  const get = (i) => (D && D.items[i]) || null;
  const eraName = (x) => (D && D.eras ? D.eras[x.e] : "") || "";
  const catName = (x) => (D && D.cats ? D.cats[x.c] : "") || "";

  /* ---------- 찾기 ---------- */
  // q(검색어·선택한 말) → 표제어 번호 목록. 그대로 → 조사 떼고 → (선택한 말이면) 안의 가장 긴 표제어
  function resolve(q) {
    if (!D) return [];
    const n = norm(q);
    if (!n) return [];
    if (KEYS.has(n)) return KEYS.get(n).slice();
    let s = n;
    for (let round = 0; round < 2; round++) {
      const j = JOSA.find((x) => s.length > x.length + 1 && s.endsWith(x));
      if (!j) break;
      s = s.slice(0, -j.length);
      if (KEYS.has(s)) return KEYS.get(s).slice();
    }
    return [];
  }
  // 글(text) 안의 at번째 글자를 덮는 가장 긴 표제어 → {ids, start, end, key} | null  (start·end는 text 기준)
  function find(text, at) {
    if (!D || at < 0 || at >= text.length || !KO_CH.test(text[at]) && !/[0-9·]/.test(text[at])) return null;
    // 띄어쓰기를 뺀 글과 원래 위치 표
    const chars = [], pos = [], bnd = [];
    let prevSpace = true;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (/\s/.test(ch)) { prevSpace = true; continue; }
      if (!KEY_CH.test(ch)) { chars.push("\u0000"); pos.push(i); bnd.push(true); prevSpace = true; continue; }
      chars.push(VARIANT[ch] || ch); pos.push(i); bnd.push(prevSpace); prevSpace = ch === "·";   // 가운뎃점 뒤도 낱말 첫머리(태조·광종)
    }
    let k = pos.indexOf(at);
    if (k < 0) return null;
    let best = null;
    for (let s = Math.max(0, k - MAXLEN + 1); s <= k; s++) {
      for (let len = Math.min(MAXLEN, chars.length - s); s + len > k && len >= 2; len--) {
        const key = chars.slice(s, s + len).join("");
        if (key.includes("\u0000") || !KEYS.has(key)) continue;
        if (len <= 2 && !bnd[s]) continue;                      // 짧은 표제어는 낱말 첫머리에서만
        if (!best || len > best.len || (len === best.len && s < best.s)) best = { s, len, key };
        break;                                                   // 이 시작점에서 가장 긴 것만
      }
    }
    if (!best) return null;
    return { ids: KEYS.get(best.key).slice(), start: pos[best.s], end: pos[best.s + best.len - 1] + 1, key: best.key };
  }
  // 사전 페이지 검색: 정확히 → 조사 뗀 것 → 앞부분 일치 → 포함 → 초성
  function search(q, o) {
    o = o || {};
    if (!D) return [];
    const lim = o.limit || 60, out = [], seen = new Set();
    const push = (i, how) => { if (!seen.has(i) && out.length < lim) { seen.add(i); out.push({ i, how }); } };
    const raw = String(q || "").trim();
    if (!raw) return [];
    resolve(raw).forEach((i) => push(i, "exact"));
    const n = norm(raw);
    const onlyCho = /^[ㄱ-ㅎ\s]+$/.test(raw);
    const items = D.items;
    if (!onlyCho && n) {
      items.forEach((x, i) => { if (norm(x.t).startsWith(n)) push(i, "prefix"); });
      items.forEach((x, i) => { if ((x.alt || []).some((a) => norm(a).startsWith(n)) || (x.h && norm(x.h).includes(n))) push(i, "alt"); });
      items.forEach((x, i) => { if (norm(x.t).includes(n)) push(i, "part"); });
      if (o.body) items.forEach((x, i) => { if (norm(x.d).includes(n) || (x.rel || []).some((r) => norm(r).includes(n))) push(i, "body"); });
    }
    const c = raw.replace(/\s+/g, "");
    if (/^[ㄱ-ㅎ]{2,}$/.test(c) || onlyCho) {
      items.forEach((x, i) => { if (x.cs.replace(/\s/g, "").startsWith(c)) push(i, "cho"); });
      items.forEach((x, i) => { if (x.cs.replace(/\s/g, "").includes(c)) push(i, "cho"); });
    }
    return out;
  }
  function byTerm(t) { const a = D ? KEYS.get(norm(t)) : null; return a ? a[0] : -1; }

  /* ---------- 내 한국사 카드 · 최근 조회 ---------- */
  function readJSON(k) { try { const v = JSON.parse(localStorage.getItem(k)); return v && typeof v === "object" && !Array.isArray(v) ? v : null; } catch (e) { return null; } }
  function writeJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  const DECK = {
    _get() { const s = readJSON(DECK_KEY) || {}; if (!Array.isArray(s.items)) s.items = []; s.v = 1; s.seq = s.seq || 0; return s; },
    _put(s) {
      s.rev = Math.max((s.rev || 0) + 1, Date.now());
      const ok = writeJSON(DECK_KEY, s);
      try { window.dispatchEvent(new CustomEvent("mocklab:khdeck", { detail: { items: s.items } })); } catch (e) {}
      return ok;
    },
    list() { return this._get().items.slice(); },
    has(t) { const k = norm(t); return this._get().items.some((x) => norm(x.w) === k); },
    /** x: 사전 항목 {t, c, e, y, d, pt} (또는 {w, pos, ko, year, cat}) → 새로 담았으면 true */
    add(x, src) {
      if (!x) return false;
      const w = x.t || x.w; if (!w) return false;
      const s = this._get();
      if (s.items.some((it) => norm(it.w) === norm(w))) return false;
      s.seq = Math.max(s.seq || 0, ...s.items.map((it) => (it.id || 0) + 1), 0);
      s.items.push({ id: s.seq++, w, pos: x.pos || (D && x.c != null ? D.cats[x.c] : "") || "", ko: x.ko || x.d || "", year: x.year || x.y || "",
        cat: x.cat || (D && x.e != null ? D.eras[x.e] : "") || "", tip: x.tip || x.pt || "", at: Date.now(), src: src || location.pathname.split("/").slice(-2).join("/") });
      return this._put(s);
    },
    remove(t) {
      const s = this._get(), k = norm(t), n = s.items.length;
      s.items = s.items.filter((it) => norm(it.w) !== k);
      return n !== s.items.length ? this._put(s) : false;
    }
  };
  window.MocklabKhDeck = DECK;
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
    if (document.getElementById("lkk-style")) return;
    const st = document.createElement("style");
    st.id = "lkk-style";
    st.textContent = `
.lkk-pop{--k-paper:var(--lab-paper,#fff);--k-ink:var(--lab-ink,#1B2230);--k-muted:var(--lab-muted,#5E6573);--k-rule:var(--lab-rule,#DADCD6);
  --k-accent:var(--lab-accent,#1F3A68);--k-soft:var(--lab-accent-soft,#E6ECF5);--k-warn:var(--lab-warn,#9A4B12);
  position:fixed;z-index:2147483001;box-sizing:border-box;width:min(340px,calc(100vw - 24px));max-height:min(64vh,480px);overflow:auto;
  background:var(--k-paper);color:var(--k-ink);border:1px solid var(--k-rule);border-radius:10px;box-shadow:0 10px 30px rgba(0,0,0,.18);
  padding:12px 14px;display:grid;gap:7px;font-family:var(--lab-sans,system-ui,"Malgun Gothic",sans-serif);text-align:left;-webkit-user-select:text;user-select:text}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]) .lkk-pop{--k-paper:var(--lab-paper,#1B1F27);--k-ink:var(--lab-ink,#E5E7EB);--k-muted:var(--lab-muted,#9BA2AE);
  --k-rule:var(--lab-rule,#2F3541);--k-accent:var(--lab-accent,#9DB8E6);--k-soft:var(--lab-accent-soft,#233047);--k-warn:#E8A06A}}
:root[data-theme="dark"] .lkk-pop{--k-paper:var(--lab-paper,#1B1F27);--k-ink:var(--lab-ink,#E5E7EB);--k-muted:var(--lab-muted,#9BA2AE);
  --k-rule:var(--lab-rule,#2F3541);--k-accent:var(--lab-accent,#9DB8E6);--k-soft:var(--lab-accent-soft,#233047);--k-warn:#E8A06A}
.lkk-pop[hidden]{display:none}
.lkk-head{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;padding-right:26px}
.lkk-t{font-family:var(--lab-serif,"Noto Serif KR",serif);font-size:20px;font-weight:700;line-height:1.25;word-break:keep-all}
.lkk-h{font-size:14px;color:var(--k-muted)}
.lkk-chips{display:flex;flex-wrap:wrap;gap:4px}
.lkk-chip{font-size:11.5px;font-weight:700;color:var(--k-accent);background:var(--k-soft);border-radius:4px;padding:2px 7px;white-space:nowrap}
.lkk-chip.y{color:var(--k-ink);background:none;border:1px solid var(--k-rule)}
.lkk-d{font-size:14.5px;line-height:1.6;margin:0;word-break:keep-all}
.lkk-fig{margin:0 0 8px;display:flex;flex-direction:column;align-items:flex-start;gap:3px}.lkk-fig img{display:block;max-width:100%;max-height:140px;width:auto;height:auto;border-radius:6px;border:1px solid var(--k-rule,rgba(0,0,0,.12));cursor:zoom-in;background:#fff}.lkk-fig figcaption{font-size:11.5px;color:var(--k-muted,#666)}
.lkk-row{font-size:13px;line-height:1.55;margin:0;word-break:keep-all}
.lkk-row b{display:inline-block;min-width:4.6em;font-size:11.5px;color:var(--k-muted);font-weight:700}
.lkk-row.conf b{color:var(--k-warn)}
.lkk-rel{display:flex;flex-wrap:wrap;gap:5px;align-items:center;font-size:12px;color:var(--k-muted)}
.lkk-rel button,.lkk-alts button{border:1px solid var(--k-rule);background:none;color:var(--k-ink);border-radius:999px;padding:3px 9px;font:600 12px inherit;cursor:pointer;min-height:28px}
.lkk-rel button:hover,.lkk-alts button:hover{border-color:var(--k-accent);color:var(--k-accent)}
.lkk-rel span.x{padding:3px 2px}
.lkk-alts{display:flex;flex-wrap:wrap;gap:5px;font-size:12px;color:var(--k-muted);align-items:center;padding-bottom:6px;border-bottom:1px dashed var(--k-rule)}
.lkk-close{position:absolute;top:6px;right:6px;width:30px;height:30px;border:0;background:none;color:var(--k-muted);cursor:pointer;font-size:19px;line-height:1;border-radius:5px;font-family:inherit}
.lkk-close:hover{background:var(--k-soft);color:var(--k-ink)}
.lkk-acts{display:flex;flex-wrap:wrap;gap:6px;padding-top:7px;border-top:1px dashed var(--k-rule)}
.lkk-act{display:inline-flex;align-items:center;gap:4px;min-height:32px;padding:0 11px;border-radius:999px;border:1px solid var(--k-rule);background:none;color:var(--k-ink);
  font:600 12.5px var(--lab-sans,system-ui,sans-serif);cursor:pointer;text-decoration:none}
.lkk-act:hover{border-color:var(--k-accent);color:var(--k-accent)}
.lkk-act.on{background:var(--k-soft);border-color:transparent;color:var(--k-accent)}
.lkk-pop :focus-visible{outline:2px solid var(--k-accent);outline-offset:1px}
@media (pointer:coarse){.lkk-act{min-height:42px;padding:0 15px;font-size:13.5px}.lkk-rel button,.lkk-alts button{min-height:36px;padding:4px 12px}}
.lkk-pop.lkk-sheet{left:0!important;right:0;top:auto!important;bottom:0;width:100%;max-height:58vh;border-radius:14px 14px 0 0;border-width:1px 0 0;
  padding:16px 18px calc(16px + env(safe-area-inset-bottom));box-shadow:0 -8px 28px rgba(0,0,0,.2)}
.lkk-sheet::before{content:"";justify-self:center;width:36px;height:4px;border-radius:2px;background:var(--k-rule);margin:-6px 0 2px}
.lkk-nocallout,.lkk-nocallout *{-webkit-touch-callout:none}
mark.lkk-hit{background:var(--lab-accent-soft,#E6ECF5);color:inherit;border-radius:2px}`;
    document.head.appendChild(st);
  }
  let pop = null, lastTouch = 0, cur = null, shownAt = 0;
  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function ensurePop() {
    if (pop) return pop;
    injectStyle();
    pop = el("div", "lkk-pop");
    pop.id = "lkk-pop"; pop.hidden = true;
    pop.setAttribute("role", "dialog"); pop.setAttribute("aria-live", "polite"); pop.setAttribute("aria-label", "한국사 용어 뜻");
    pop.addEventListener("mousedown", (ev) => { if (ev.target.closest("button")) ev.preventDefault(); });   // 시험 화면 포커스 지키기
    pop.addEventListener("click", (ev) => {
      if (ev.target.closest(".lkk-close")) { close(); return; }
      const g = ev.target.closest("button[data-go]");
      if (g) { render(+g.dataset.go, cur && cur.ids); return; }
      const b = ev.target.closest("button[data-card]");
      if (b && cur) { const x = get(cur.i); if (DECK.has(x.t)) DECK.remove(x.t); else DECK.add(x); cardBtn(b); }
    });
    document.body.appendChild(pop);
    return pop;
  }
  function cardBtn(b) {
    const x = cur && get(cur.i), on = !!(x && DECK.has(x.t));
    b.classList.toggle("on", on);
    b.setAttribute("aria-pressed", on ? "true" : "false");
    b.textContent = on ? "✓ 내 한국사 카드에 있음" : "+ 카드에 추가";
    b.title = on ? "다시 누르면 내 한국사 카드에서 빼요" : "암기 카드 ‘내 한국사 카드’에 담아 퀴즈로 복습해요";
  }
  function render(i, ids) {
    const p = ensurePop(), x = get(i);
    if (!x) return;
    cur = { i, ids: ids || [i] };
    p.textContent = "";
    const cb = el("button", "lkk-close", "×"); cb.type = "button"; cb.setAttribute("aria-label", "닫기"); p.appendChild(cb);
    if (cur.ids.length > 1) {
      const a = el("div", "lkk-alts"); a.appendChild(el("span", null, `같은 이름 ${cur.ids.length}개:`));
      cur.ids.forEach((j) => { const y = get(j); const b = el("button", null, `${y.t} · ${eraName(y)}`); b.type = "button"; b.dataset.go = j; if (j === i) b.setAttribute("aria-current", "true"); a.appendChild(b); });
      p.appendChild(a);
    }
    const h = el("div", "lkk-head"); h.appendChild(el("span", "lkk-t", x.t)); if (x.h) h.appendChild(el("span", "lkk-h", x.h)); p.appendChild(h);
    const c = el("div", "lkk-chips");
    c.appendChild(el("span", "lkk-chip", catName(x)));
    c.appendChild(el("span", "lkk-chip", eraName(x) + (x.p && x.p !== eraName(x) ? " · " + x.p : "")));
    if (x.y) c.appendChild(el("span", "lkk-chip y", x.y));
    p.appendChild(c);
    /* [kh-img] 문화유산 사진(작게, 누르면 크게 — app.js [img-zoom]) */
    if (x.img) {
      const f = el("figure", "lkk-fig"), im = document.createElement("img");
      im.src = SITE_ROOT + x.img.f; im.alt = x.img.alt || x.t; im.loading = "lazy"; im.decoding = "async";
      if (x.img.w) { im.width = x.img.w; im.height = x.img.h; }
      im.setAttribute("data-zoom", ""); im.tabIndex = 0; im.title = "눌러서 크게 보기"; im.dataset.cap = x.t; im.dataset.credit = x.img.cr || ""; im.dataset.href = x.img.u || "";
      f.appendChild(im); f.appendChild(el("figcaption", null, x.img.cr || "")); p.appendChild(f);
    }
    /* [/kh-img] */
    p.appendChild(el("p", "lkk-d", x.d));
    if (x.pt) { const r = el("p", "lkk-row pt"); r.appendChild(el("b", null, "출제 포인트")); r.appendChild(document.createTextNode(" " + x.pt)); p.appendChild(r); }
    if (x.conf) { const r = el("p", "lkk-row conf"); r.appendChild(el("b", null, "헷갈림 주의")); r.appendChild(document.createTextNode(" " + x.conf)); p.appendChild(r); }
    if (x.rel && x.rel.length) {
      const r = el("div", "lkk-rel"); r.appendChild(el("span", null, "관련어"));
      x.rel.forEach((t) => { const j = byTerm(t); if (j >= 0 && j !== i) { const b = el("button", null, t); b.type = "button"; b.dataset.go = j; r.appendChild(b); } else r.appendChild(el("span", "x", t)); });
      p.appendChild(r);
    }
    const acts = el("div", "lkk-acts");
    const b = el("button", "lkk-act"); b.type = "button"; b.dataset.card = "1"; acts.appendChild(b); cardBtn(b);
    if (!/\/kh\/dict\.html$/.test(location.pathname)) { const a = el("a", "lkk-act", "사전에서 보기"); a.href = DICT_URL + "#q=" + encodeURIComponent(x.t); acts.appendChild(a); }
    p.appendChild(acts);
    attachOnline(p, x.t, "ko", acts, "lkk-act");   // [dict-online]
  }
  function show(i, x, y, ids, raw) {
    if (!D || !get(i)) return null;
    try { if (window.MocklabLookup && window.MocklabLookup.close) window.MocklabLookup.close(); } catch (e) {}
    try { if (window.MocklabOnline && window.MocklabOnline.closePop) window.MocklabOnline.closePop(); } catch (e) {}
    lastX = x; lastY = y;
    render(i, ids);
    pop.hidden = false; shownAt = Date.now();
    place(x, y);
    const t = get(i).t;
    noteRecent(t);
    try { window.dispatchEvent(new CustomEvent("mocklab:lookup", { detail: { word: t, found: true, key: t, ko: true, raw: raw || t } })); } catch (e) {}
    return { word: t, found: true, key: t, ids: ids || [i] };
  }
  function place(x, y) {
    const vw = window.innerWidth, vh = window.innerHeight;
    if (vw < 600) { pop.classList.add("lkk-sheet"); pop.style.left = pop.style.top = ""; return; }
    pop.classList.remove("lkk-sheet");
    if (x == null || y == null) { x = vw / 2 - 170; y = vh * 0.22; }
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

  /* ---------- 좌표 → 용어 ---------- */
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
  // 누른 글자 (node, off). 캐럿이 안 잡히는 곳(<button> 등)은 글자 사각형을 훑는다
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
      if (!KO_CH.test(t)) { guard += t.length; continue; }
      for (let i = 0; i < t.length && guard < 4000; i++, guard++) if (KO_CH.test(t[i]) && charRectHas(n, i, x, y, 0)) return { node: n, off: i };
    }
    return null;
  }
  const BLOCK = /^(P|LI|TD|TH|DD|DT|H[1-6]|FIGCAPTION|BLOCKQUOTE|LABEL|BUTTON|DIV|SECTION|ARTICLE|PRE|SUMMARY|CAPTION)$/;
  // 누른 글자 둘레의 글(같은 덩어리 안, 앞뒤 WIN자) → find
  function termAtPoint(target, x, y) {
    const hit = charAt(target, x, y);
    if (!hit || !KO_CH.test(hit.node.textContent[hit.off] || "") && !/[0-9·]/.test(hit.node.textContent[hit.off] || "")) return null;
    let blk = hit.node.parentElement;
    while (blk && blk !== document.body && !BLOCK.test(blk.tagName)) blk = blk.parentElement;
    if (!blk) return null;
    const w = document.createTreeWalker(blk, NodeFilter.SHOW_TEXT);
    let text = "", at = -1, n;
    while ((n = w.nextNode())) {
      if (n === hit.node) at = text.length + hit.off;
      text += n.textContent;
      if (text.length > 6000) break;
    }
    if (at < 0) return null;
    const a = Math.max(0, at - WIN), b = Math.min(text.length, at + WIN);
    const r = find(text.slice(a, b), at - a);
    return r ? { ids: r.ids, term: text.slice(a + r.start, a + r.end) } : null;
  }
  function selected(x, y) {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
    const t = sel.toString().replace(/\s+/g, " ").trim();
    if (!t || t.length > 30 || !KO_CH.test(t)) return null;
    let inside = false;
    for (const b of sel.getRangeAt(0).getClientRects()) if (x >= b.left - 2 && x <= b.right + 2 && y >= b.top - 2 && y <= b.bottom + 2) inside = true;
    if (!inside) return null;
    let ids = resolve(t), best = 0;
    if (!ids.length) for (let k = 0; k < t.length; k++) { const r = find(t, k); if (r && r.end - r.start > best) { ids = r.ids; best = r.end - r.start; } }
    return ids.length ? { ids, term: t } : null;
  }
  function targetEl(t) {
    if (!t) return null;
    if (t.nodeType === 3) t = t.parentElement;
    if (!t || !t.closest) return null;
    if (pop && pop.contains(t)) return null;
    if (document.getElementById("lk-pop") && document.getElementById("lk-pop").contains(t)) return null;
    if (t.closest("input, textarea, select, [contenteditable=''], [contenteditable='true'], [data-lk-off], [lang='en']")) return null;
    if (LAZY && !t.closest("[data-gloss-ko]") && document.documentElement.dataset.vcLang !== "ko") return null;   // 공용 페이지: 한국사 화면에서만
    return t.closest(ROOT_SEL) || t.closest("[data-gloss-ko]") ? t : null;
  }
  function lookupAt(t, x, y) { return selected(x, y) || termAtPoint(t, x, y); }

  /* ---------- 데스크톱: 우클릭 ---------- */
  document.addEventListener("contextmenu", (ev) => {
    if (!D || ev.defaultPrevented) return;              // 영어 사전(lookup.js)이 먼저 띄웠으면 그대로
    if (Date.now() - lastTouch < 1500) { ev.preventDefault(); return; }
    const t = targetEl(ev.target);
    if (!t) return;
    const r = lookupAt(t, ev.clientX, ev.clientY);
    if (!r) {                                            // 용어가 아니면 브라우저 메뉴. 단, 선택한 말은 인터넷 사전에서 찾아 준다 [dict-online]
      const m = selMiss(ev.clientX, ev.clientY, KO_CH, 30);
      if (m) { ev.preventDefault(); showMiss(m, ev.clientX, ev.clientY, /[ぁ-ヿ]/.test(m) ? "ja" : /[A-Za-z]/.test(m) && !/[가-힣]/.test(m) ? "en" : "ko"); }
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
  function cancelPress() { if (!press) return; clearTimeout(press.timer); if (press.root) press.root.classList.remove("lkk-nocallout"); press = null; }
  document.addEventListener("touchstart", (ev) => {
    cancelPress();
    if (!D || ev.touches.length !== 1) return;
    const tp = ev.touches[0], t = targetEl(ev.target);
    if (!t) return;
    const x = tp.clientX, y = tp.clientY;
    const pre = termAtPoint(t, x, y);
    if (!pre) return;
    const root = t.closest(ROOT_SEL) || t.closest("[data-gloss-ko]");
    if (root) root.classList.add("lkk-nocallout");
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
  // 띄운 직후의 스크롤(우클릭·길게 누르기에 딸려 오는 브라우저·페이지 스크롤)은 무시
  document.addEventListener("scroll", (ev) => { if (pop && !pop.hidden && Date.now() - shownAt > 500 && !(ev.target instanceof Node && pop.contains(ev.target))) close(); }, { capture: true, passive: true });
  window.addEventListener("resize", close, { passive: true });

  window.MocklabKo = {
    ready, close, chosung, norm, resolve, find, search, byTerm, get,
    entries: () => (D ? D.items : []),
    meta: () => (D ? { eras: D.eras, cats: D.cats, slugs: D.slugs || [], n: D.items.length, v: D.v } : null),
    show(i, x, y) { return show(i, x, y); },
    lookup(q, x, y) { const ids = resolve(q); return ids.length ? show(ids[0], x, y, ids, q) : null; },
  };
})();
