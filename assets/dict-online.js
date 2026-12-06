/* 모의고사랩 인터넷 사전: 우리 사전에 없는 말을 인터넷 사전에서 찾아 우리 팝업 모양으로 보여 주고,
 * 우리 사전에 있어도 '인터넷 사전에서 보기' 버튼으로 바깥 사전(네이버·Jisho·위키낱말사전·우리말샘)을 새 탭으로 연다.
 *
 * 쓰는 쪽(lookup.js · lookup-ko.js · lookup-ja.js · 사전 페이지)이 늦게 불러온다. 직접 <script>로 넣어도 된다.
 *   window.MocklabOnline = { langOf, links, lookup, mount, popup, closePop, proxyUrl, ready }
 *
 * 출처(2026-12 확인, tmp/dict_online/NOTES.md)
 *   en  dictionaryapi.dev(CORS 열림, 위키낱말사전 기반) + ko.wiktionary(한국어 뜻, CORS 열림 · action API origin=*)
 *   ja  ko.wiktionary(한국어 뜻) + Jisho(영어 뜻·읽기·JLPT, CORS 없음 → 우리 서버 /api/dict 프록시, 설정 dict_api)
 *   ko  ko.wiktionary(한국어 항목)
 *   위키낱말사전 글은 CC BY-SA, Jisho는 JMdict(EDRDG, CC BY-SA 4.0) — 결과마다 출처·라이선스 줄과 원문 링크를 붙인다.
 * 프록시 주소: assets/dict-config.json {dict_api, same_origin} (build.py가 config.json에서 써 넣는다). 없으면 직접 호출 가능한 사전만 쓴다.
 * 캐시: localStorage "mocklab-dictonline-v1" (150개·약 300KB 상한, 있으면 14일 · 없음 1일). 실패는 캐시하지 않는다. */
(function () {
  "use strict";
  if (window.MocklabOnline) return;
  const me = document.currentScript;
  const SITE_ROOT = (() => { try { return new URL("../", me.src).href; } catch (e) { return new URL("./", document.baseURI).href; } })();
  const CK = "mocklab-dictonline-v1", CAP = 150, MAXCHARS = 300000, TTL = 14 * 864e5, NTTL = 864e5, TIMEOUT = 7000;
  const BY_SA = "https://creativecommons.org/licenses/by-sa/4.0/";

  /* ---------- 말 다듬기 · 언어 ---------- */
  function norm(t) {
    return String(t == null ? "" : t).normalize("NFC").replace(/\s+/g, " ").replace(/^[\s.,;:!?"'“”‘’()\[\]「」『』、。]+|[\s.,;:!?"'“”‘’()\[\]「」『』、。]+$/g, "").slice(0, 40);
  }
  function langOf(t) {
    if (/[぀-ヿ]/.test(t)) return "ja";
    if (/[가-힣㄰-㆏]/.test(t)) return "ko";
    if (/[一-鿿]/.test(t)) return "ja";
    return "en";
  }

  /* ---------- 바깥 사전 링크 ---------- */
  const enc = encodeURIComponent;
  function links(lang, term) {
    const q = norm(term);
    if (lang === "ja") return [
      { label: "인터넷 사전에서 보기", url: "https://ja.dict.naver.com/#/search?query=" + enc(q), primary: true },
      { label: "Jisho", url: "https://jisho.org/search/" + enc(q) }];
    if (lang === "ko") return [
      { label: "인터넷 사전에서 보기", url: "https://ko.dict.naver.com/#/search?query=" + enc(q), primary: true },
      { label: "우리말샘", url: "https://opendict.korean.go.kr/search/searchResult?focus_name=query&query=" + enc(q) }];
    return [
      { label: "인터넷 사전에서 보기", url: "https://en.dict.naver.com/#/search?query=" + enc(q), primary: true },
      { label: "위키낱말사전", url: "https://en.wiktionary.org/wiki/" + enc(q) }];
  }

  /* ---------- 설정(프록시 주소) ---------- */
  let cfgP = null;
  function config() {
    if (!cfgP) cfgP = fetch(SITE_ROOT + "assets/dict-config.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
    return cfgP;
  }
  async function proxyUrl() {
    const c = await config();
    if (c && typeof c.dict_api === "string" && /^https:\/\/[a-z0-9.-]+(:\d+)?\/.+/i.test(c.dict_api)) return c.dict_api;
    return c && c.same_origin ? SITE_ROOT + "api/dict" : "";
  }

  /* ---------- localStorage 캐시 ---------- */
  function cRead() { try { const v = JSON.parse(localStorage.getItem(CK)); if (v && v.i && typeof v.i === "object") return v; } catch (e) { /* 무시 */ } return { v: 1, i: {} }; }
  function cGet(k) {
    const e = cRead().i[k];
    if (!e || Date.now() - e.t > (e.d ? TTL : NTTL)) return undefined;
    return e.d || null;
  }
  function cPut(k, d) {
    const s = cRead();
    s.i[k] = { t: Date.now(), d: d || null };
    let ks = Object.keys(s.i).sort((a, b) => s.i[a].t - s.i[b].t);
    while (ks.length > CAP) delete s.i[ks.shift()];
    let txt = JSON.stringify(s);
    while (txt.length > MAXCHARS && ks.length > 1) { delete s.i[ks.shift()]; txt = JSON.stringify(s); }
    try { localStorage.setItem(CK, txt); } catch (e) { /* 가득 찼거나 막힘 */ }
  }

  /* ---------- 네트워크 ---------- */
  async function get(url) {
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), TIMEOUT);
    try { return await fetch(url, { signal: ac.signal, credentials: "omit", referrerPolicy: "no-referrer" }); }
    finally { clearTimeout(t); }
  }

  /* ---------- 위키낱말사전(ko) 글 → 뜻 ---------- */
  function cleanWiki(s) {
    s = s.replace(/<ref[^>]*>[\s\S]*?<\/ref>/g, "").replace(/<ref[^>]*\/>/g, "");
    for (let i = 0; i < 4; i++) s = s.replace(/\{\{[^{}]*\}\}/g, "");
    s = s.replace(/\[\[(?:분류|파일|File|Category):[^\]]*\]\]/gi, "").replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1");
    return s.replace(/'{2,}/g, "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
  }
  function langSection(text, name) {
    const m = new RegExp("^==\\s*" + name + "\\s*==\\s*$", "m").exec(text);
    if (!m) return null;
    const rest = text.slice(m.index + m[0].length), n = /^==[^=].*$/m.exec(rest);
    return n ? rest.slice(0, n.index) : rest;
  }
  function parseKoWikt(text, name, title) {
    const sec = langSection(text, name);
    if (!sec) return null;
    const entries = [];
    let cur = null;
    sec.split("\n").forEach((ln) => {
      const h = /^={3,6}\s*(.+?)\s*={3,6}\s*$/.exec(ln);
      if (h) { cur = { pos: cleanWiki(h[1]).slice(0, 20), senses: [] }; entries.push(cur); return; }
      const s = /^#(?![:*#])\s*(.+)$/.exec(ln);
      if (s && cur) { const d = cleanWiki(s[1]); if (d && d.length < 220 && cur.senses.length < 4) cur.senses.push(d); }
    });
    const ents = entries.filter((e) => e.senses.length).slice(0, 4);
    if (!ents.length) return null;
    let reading = "";
    const rm = /\{\{ja-(?:pron|verb|adj|noun|adv|suru|na-adj|i-adj)[^|}]*\|([぀-ヿ]+)/.exec(sec);
    if (rm) reading = rm[1];
    return { title, reading, phonetic: "", tags: [], entries: ents,
      sources: [{ name: "위키낱말사전(ko)", url: "https://ko.wiktionary.org/wiki/" + enc(title), license: "CC BY-SA", licenseUrl: BY_SA }] };
  }
  async function koWikt(titles, langName) {
    const ts = [...new Set(titles)].slice(0, 3);
    const url = "https://ko.wiktionary.org/w/api.php?action=query&prop=revisions&rvprop=content&rvslots=main&format=json&formatversion=2&redirects=1&origin=*&titles=" + enc(ts.join("|"));
    const r = await get(url);
    if (!r.ok) throw new Error("HTTP " + r.status);
    const j = await r.json();
    const pages = (j && j.query && j.query.pages) || [];
    for (const t of ts) {
      const p = pages.find((x) => x && x.title === t && !x.missing) || null;
      const txt = p && p.revisions && p.revisions[0] && p.revisions[0].slots && p.revisions[0].slots.main && p.revisions[0].slots.main.content;
      const res = txt && parseKoWikt(String(txt), langName, p.title);
      if (res) return res;
    }
    for (const p of pages) {   // 넘겨주기로 제목이 바뀐 경우
      const txt = p && !p.missing && p.revisions && p.revisions[0] && p.revisions[0].slots && p.revisions[0].slots.main && p.revisions[0].slots.main.content;
      const res = txt && parseKoWikt(String(txt), langName, p.title);
      if (res) return res;
    }
    return null;
  }

  /* ---------- dictionaryapi.dev (영어) ---------- */
  const POS_KO = { noun: "명사", verb: "동사", adjective: "형용사", adverb: "부사", pronoun: "대명사", preposition: "전치사", conjunction: "접속사",
    interjection: "감탄사", exclamation: "감탄사", determiner: "한정사", article: "관사", numeral: "수사", abbreviation: "약어", prefix: "접두사", suffix: "접미사" };
  async function dictApi(term) {
    const r = await get("https://api.dictionaryapi.dev/api/v2/entries/en/" + enc(term.toLowerCase()));
    if (r.status === 404) return null;
    if (!r.ok) throw new Error("HTTP " + r.status);
    const j = await r.json();
    if (!Array.isArray(j) || !j.length) return null;
    const d = j[0];
    const entries = [];
    j.forEach((x) => (x.meanings || []).forEach((m) => {
      const ss = (m.definitions || []).slice(0, 2).map((y) => String(y.definition || "").slice(0, 200)).filter(Boolean);
      if (ss.length && entries.length < 4) entries.push({ pos: POS_KO[m.partOfSpeech] || String(m.partOfSpeech || "").slice(0, 20), senses: ss, en: true });
    }));
    if (!entries.length) return null;
    const lic = (d.license && d.license.name) || "CC BY-SA 3.0";
    return { title: String(d.word || term), reading: "", phonetic: String(d.phonetic || ((d.phonetics || []).find((p) => p.text) || {}).text || "").slice(0, 60), tags: [], entries,
      sources: [{ name: "dictionaryapi.dev(위키낱말사전 기반)", url: ((d.sourceUrls || [])[0] || "https://en.wiktionary.org/wiki/" + enc(term)), license: lic, licenseUrl: (d.license && d.license.url) || BY_SA }] };
  }

  /* ---------- Jisho (우리 서버 프록시) ---------- */
  async function jisho(term) {
    const base = await proxyUrl();
    if (!base) { const e = new Error("no proxy"); e.noProxy = true; throw e; }
    const r = await get(base + "?lang=ja&q=" + enc(term));
    if (!r.ok) throw new Error("HTTP " + r.status);
    const j = await r.json();
    if (!j || j.ok !== true) throw new Error("proxy error");
    return j.found && j.result ? j.result : null;
  }

  /* ---------- 언어별 조회 ---------- */
  const settled = (ps) => Promise.allSettled(ps);
  const val = (s) => (s.status === "fulfilled" ? s.value : undefined);
  async function lookupEn(t) {
    const [a, b] = await settled([koWikt([t, t.toLowerCase()], "영어"), dictApi(t)]);
    const ko = val(a), da = val(b);
    if (ko === undefined && da === undefined) throw a.reason || b.reason;
    if (ko && da) { ko.phonetic = da.phonetic; ko.sources = ko.sources.concat(da.sources); return ko; }
    if (ko) return ko;
    if (da) return da;
    if (ko === undefined || da === undefined) throw (a.reason || b.reason);   // 한쪽이 실패했으면 '없음'으로 단정하지 않는다
    return null;
  }
  async function lookupJa(t) {
    const [a, b] = await settled([koWikt([t], "일본어"), jisho(t)]);
    const ko = val(a), js = val(b);
    if (ko === undefined && js === undefined) throw a.reason || b.reason;
    if (ko && js) {
      ko.reading = js.reading || ko.reading; ko.tags = js.tags || [];
      ko.sources = ko.sources.concat(js.sources || []);
      return ko;
    }
    if (ko) return ko;
    if (js) return js;
    if (ko === undefined || js === undefined) throw (a.reason || b.reason);
    return null;
  }
  async function lookupKo(t) { return koWikt([t], "한국어"); }

  const inflight = new Map();
  /* 조회 → Promise<{found, result}>; 네트워크·서버 실패는 reject(캐시 안 함) */
  function lookup(lang, term) {
    const t = norm(term);
    if (!t) return Promise.reject(new Error("empty"));
    lang = lang === "ja" || lang === "ko" ? lang : "en";
    const key = lang + "|" + t.toLowerCase();
    const hit = cGet(key);
    if (hit !== undefined) return Promise.resolve({ found: !!hit, result: hit, cached: true });
    if (inflight.has(key)) return inflight.get(key);
    const p = (async () => {
      if (navigator.onLine === false) throw new Error("offline");
      const res = await (lang === "ja" ? lookupJa(t) : lang === "ko" ? lookupKo(t) : lookupEn(t));
      cPut(key, res);
      return { found: !!res, result: res || null, cached: false };
    })();
    inflight.set(key, p);
    const done = () => inflight.delete(key);
    p.then(done, done);
    return p;
  }

  /* ---------- 스타일 ---------- */
  function injectStyle() {
    if (document.getElementById("dol-style")) return;
    const css = `
.dol{display:grid;gap:6px;color:inherit;text-align:left;font-family:var(--lab-sans,system-ui,"Malgun Gothic",sans-serif)}
.dol-body:empty{display:none}
.dc-online{margin-top:12px;max-width:640px}
.dol-res,.dol-msg{display:grid;gap:5px;padding:8px 10px;border-radius:8px;background:var(--lab-accent-soft,#E6ECF5);border:1px solid var(--lab-rule,#DADCD6)}
.dol-tag{font-size:11px;font-weight:700;color:var(--lab-accent,#1F3A68);letter-spacing:.02em}
.dol-head{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 8px}
.dol-w{font-family:var(--lab-serif,"Source Serif 4",Georgia,serif);font-size:17px;font-weight:600;line-height:1.25}
.dol-r,.dol-ph{font-size:13px;color:var(--lab-muted,#5E6573)}
.dol-chip{font-size:11px;font-weight:700;color:var(--lab-accent,#1F3A68);background:var(--lab-paper,#fff);border:1px solid var(--lab-rule,#DADCD6);border-radius:4px;padding:0 5px;white-space:nowrap}
.dol-ent{display:grid;gap:1px}
.dol-pos{font-size:11.5px;font-weight:700;color:var(--lab-accent,#1F3A68);justify-self:start}
.dol-sn{margin:0;padding:0 0 0 18px;font-size:14px;line-height:1.5}
.dol-sn li{margin:0}
.dol-sn.en{font-size:13px;color:var(--lab-muted,#5E6573)}
.dol-src{font-size:11px;line-height:1.5;color:var(--lab-muted,#5E6573)}
.dol-src a{color:inherit;text-decoration:underline}
.dol-msg{font-size:13px;line-height:1.5}
.dol-msg b{font-weight:600}
.dol-links{display:flex;flex-wrap:wrap;gap:6px}
.dol-act{display:inline-flex;align-items:center;gap:4px;min-height:30px;padding:0 10px;border-radius:999px;border:1px solid var(--lab-rule,#DADCD6);
  background:none;color:var(--lab-ink,#1B2230);font:600 12.5px var(--lab-sans,system-ui,"Malgun Gothic",sans-serif);cursor:pointer;text-decoration:none}
.dol-act:hover{border-color:var(--lab-accent,#1F3A68);color:var(--lab-accent,#1F3A68)}
.dol-act:focus-visible{outline:2px solid var(--lab-accent,#1F3A68);outline-offset:1px}
@media (pointer:coarse){.dol-act{min-height:40px;padding:0 14px;font-size:13.5px}}
.dol-pop{position:fixed;z-index:2147483000;box-sizing:border-box;width:min(320px,calc(100vw - 24px));max-height:min(60vh,440px);overflow:auto;
  background:var(--lab-paper,#fff);color:var(--lab-ink,#1B2230);border:1px solid var(--lab-rule,#DADCD6);border-radius:8px;
  box-shadow:0 10px 30px rgba(0,0,0,.18);padding:12px 14px;display:grid;gap:8px;font-family:var(--lab-sans,system-ui,"Malgun Gothic",sans-serif);text-align:left}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]) .dol-pop{--lab-paper:#1B1F27;--lab-ink:#E5E7EB;--lab-muted:#9BA2AE;--lab-rule:#2F3541;--lab-accent:#9DB8E6;--lab-accent-soft:#233047}}
.dol-pop[hidden]{display:none}
.dol-pop .dol-title{font-family:var(--lab-serif,"Source Serif 4",Georgia,serif);font-size:20px;font-weight:600;line-height:1.2;padding-right:24px}
.dol-pop .dol-close{position:absolute;top:6px;right:6px;width:28px;height:28px;border:0;background:none;color:var(--lab-muted,#5E6573);cursor:pointer;font-size:18px;line-height:1;border-radius:4px;font-family:inherit}
.dol-pop .dol-close:hover{background:var(--lab-accent-soft,#E6ECF5);color:var(--lab-ink,#1B2230)}
.dol-pop.dol-sheet{left:0!important;right:0;top:auto!important;bottom:0;width:100%;max-height:60vh;border-radius:14px 14px 0 0;border-width:1px 0 0;
  padding:16px 18px calc(16px + env(safe-area-inset-bottom));box-shadow:0 -8px 28px rgba(0,0,0,.2)}`;
    const st = document.createElement("style");
    st.id = "dol-style"; st.className = "dol-style";
    st.textContent = css;
    document.head.appendChild(st);
  }

  /* ---------- 그리기 ---------- */
  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function safeUrl(u) { return /^https:\/\//i.test(u) ? u : "#"; }
  function renderResult(box, res, lang) {
    box.textContent = "";
    const w = el("div", "dol-res");
    w.appendChild(el("div", "dol-tag", "인터넷 사전"));
    const h = el("div", "dol-head");
    const t = el("span", "dol-w", res.title); if (lang === "ja") t.lang = "ja"; else if (lang === "en") t.lang = "en";
    h.appendChild(t);
    if (res.reading && res.reading !== res.title) { const r = el("span", "dol-r", res.reading); r.lang = "ja"; h.appendChild(r); }
    if (res.phonetic) h.appendChild(el("span", "dol-ph", res.phonetic));
    (res.tags || []).slice(0, 3).forEach((x) => h.appendChild(el("span", "dol-chip", x)));
    w.appendChild(h);
    (res.entries || []).slice(0, 4).forEach((e) => {
      const d = el("div", "dol-ent");
      if (e.pos) d.appendChild(el("span", "dol-pos", e.pos));
      const ol = el("ol", "dol-sn" + (e.en ? " en" : ""));
      if (e.en) ol.lang = "en";
      (e.senses || []).slice(0, 4).forEach((s) => ol.appendChild(el("li", null, s)));
      d.appendChild(ol);
      w.appendChild(d);
    });
    const src = el("div", "dol-src");
    src.appendChild(document.createTextNode("출처: "));
    (res.sources || []).forEach((s, i) => {
      if (i) src.appendChild(document.createTextNode(" · "));
      const a = el("a", null, s.name); a.href = safeUrl(s.url); a.target = "_blank"; a.rel = "noopener noreferrer";
      src.appendChild(a);
      if (s.license) {
        src.appendChild(document.createTextNode(" ("));
        const l = el("a", null, s.license); l.href = safeUrl(s.licenseUrl || BY_SA); l.target = "_blank"; l.rel = "noopener noreferrer";
        src.appendChild(l); src.appendChild(document.createTextNode(")"));
      }
    });
    w.appendChild(src);
    box.appendChild(w);
  }
  function message(box, html, retry) {
    box.textContent = "";
    const m = el("div", "dol-msg");
    m.setAttribute("role", "status");
    html.forEach((x) => { m.appendChild(typeof x === "string" ? document.createTextNode(x) : x); });
    if (retry) { const b = el("button", "dol-act", "다시 시도"); b.type = "button"; b.addEventListener("click", retry); m.appendChild(b); }
    box.appendChild(m);
  }

  /* host 안에 인터넷 사전 조각을 붙인다.
     opts: { lang, term, auto(true면 바로 조회), delay(ms, 자동 조회를 늦춰 타자 중 조회를 줄임), before(결과 칸을 넣을 앞 노드), row(링크 단추를 넣을 줄, 없으면 새 줄), actClass(단추 class), onChange() } */
  function mount(host, opts) {
    injectStyle();
    const lang = opts.lang || langOf(opts.term), term = norm(opts.term);
    const box = el("div", "dol-body");
    box.setAttribute("aria-live", "polite");
    if (opts.before && opts.before.parentNode === host) host.insertBefore(box, opts.before); else host.appendChild(box);
    const ac = opts.actClass || "dol-act";
    let row = opts.row;
    if (!row) { row = el("div", "dol-links"); host.appendChild(row); }
    const changed = () => { try { if (opts.onChange) opts.onChange(); } catch (e) { /* 무시 */ } };
    let btn = null;
    function run() {
      message(box, ["인터넷 사전에서 찾는 중…"]); changed();
      lookup(lang, term).then((r) => {
        if (!box.isConnected) return;
        if (r.found) renderResult(box, r.result, lang);
        else message(box, ["인터넷 사전에서도 찾지 못했어요. 아래 ‘인터넷 사전에서 보기’로 직접 찾아보세요."]);
        if (btn) btn.hidden = true;
        changed();
      }, () => {
        if (!box.isConnected) return;
        message(box, [el("b", null, "인터넷 사전을 불러오지 못했어요."), " 연결을 확인하거나 아래 ‘인터넷 사전에서 보기’를 눌러 주세요."], run);
        changed();
      });
    }
    if (opts.auto) { if (opts.delay) setTimeout(() => { if (box.isConnected) run(); }, opts.delay); else run(); }
    else {
      btn = el("button", ac, "인터넷 뜻 보기"); btn.type = "button"; btn.title = "위키낱말사전 등 인터넷 사전의 뜻을 이 창에 가져와요";
      btn.addEventListener("click", run);
      row.appendChild(btn);
    }
    links(lang, term).forEach((l) => {
      const a = el("a", ac, l.label);
      a.href = l.url; a.target = "_blank"; a.rel = "noopener noreferrer";
      if (l.primary) a.dataset.dolPrimary = "1";
      a.title = l.primary ? "새 탭에서 인터넷 사전으로 열어요" : l.label + "에서 열어요";
      row.appendChild(a);
    });
    return { box, row, run };
  }

  /* ---------- 따로 뜨는 팝업(우리 사전에 없고 영어 팝업이 없는 곳: 일본어·한국어 선택 검색) ---------- */
  let pop = null, popX = 0, popY = 0, shownAt = 0;
  function place() {
    if (!pop || pop.hidden) return;
    const vw = window.innerWidth, vh = window.innerHeight;
    if (vw < 600) { pop.classList.add("dol-sheet"); pop.style.left = pop.style.top = ""; return; }
    pop.classList.remove("dol-sheet");
    let x = popX, y = popY;
    if (x == null || y == null) { x = vw / 2 - 160; y = vh * 0.22; }
    const r = pop.getBoundingClientRect();
    let left = x + 12, top = y + 14;
    if (left + r.width > vw - 12) left = Math.max(12, vw - r.width - 12);
    if (top + r.height > vh - 12) top = Math.max(12, y - r.height - 14);
    pop.style.left = left + "px"; pop.style.top = top + "px";
  }
  function closePop() { if (pop && !pop.hidden) pop.hidden = true; }
  function popup(lang, term, x, y) {
    injectStyle();
    const t = norm(term);
    if (!t) return null;
    ["MocklabLookup", "MocklabKo", "MocklabJa"].forEach((n) => { try { window[n] && window[n].close && window[n].close(); } catch (e) { /* 무시 */ } });
    if (!pop) {
      pop = el("div", "dol-pop"); pop.id = "dol-pop"; pop.hidden = true;
      pop.setAttribute("role", "dialog"); pop.setAttribute("aria-label", "인터넷 사전");
      pop.addEventListener("mousedown", (ev) => { if (ev.target.closest("button")) ev.preventDefault(); });
      pop.addEventListener("click", (ev) => { if (ev.target.closest(".dol-close")) closePop(); });
      document.body.appendChild(pop);
      document.addEventListener("pointerdown", (ev) => { if (pop && !pop.hidden && !pop.contains(ev.target)) closePop(); }, true);
      document.addEventListener("keydown", (ev) => { if (ev.key === "Escape") closePop(); });
      document.addEventListener("scroll", (ev) => { if (pop && !pop.hidden && Date.now() - shownAt > 500 && !(ev.target instanceof Node && pop.contains(ev.target))) closePop(); }, { capture: true, passive: true });
      window.addEventListener("resize", closePop, { passive: true });
    }
    pop.textContent = "";
    const cb = el("button", "dol-close", "×"); cb.type = "button"; cb.setAttribute("aria-label", "닫기"); pop.appendChild(cb);
    const ttl = el("div", "dol-title", t); if (lang === "ja") ttl.lang = "ja";
    pop.appendChild(ttl);
    pop.appendChild(el("div", "dol-src", "우리 사전에 없는 말이에요. 인터넷 사전에서 찾아볼게요."));
    const host = el("div", "dol");
    pop.appendChild(host);
    popX = x == null ? null : x; popY = y == null ? null : y;
    pop.hidden = false; shownAt = Date.now();
    mount(host, { lang, term: t, auto: true, onChange: place });
    place();
    try { window.dispatchEvent(new CustomEvent("mocklab:lookup", { detail: { word: t, found: false, key: null, online: true } })); } catch (e) { /* 무시 */ }
    return { word: t, found: false, online: true };
  }

  window.MocklabOnline = { langOf, norm, links, lookup, mount, popup, closePop, proxyUrl, ready: Promise.resolve(true), version: 1 };
})();
