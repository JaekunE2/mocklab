/* 모의고사랩 단어 사전: 우클릭(데스크톱)·길게 누르기(터치)로 영어 단어 뜻을 띄운다.
 *
 *   <script src="/assets/lookup.js" data-gloss="data/gloss.json" data-root="main" defer></script>
 *
 * - data-gloss: 사전 JSON 경로(페이지 기준 상대경로) { "word": ["품사", "뜻", "형태(선택)"], ... } (키는 소문자)
 * - data-root : 사전이 작동할 영역 선택자 (기본 "main"). [data-lk-off] 안은 제외.
 * - data-dict : 사전 페이지 주소(선택, 기본 <사이트 루트>/teps/dict.html). 팝업의 '사전에서 보기' 링크.
 * - 조회마다 window에 "mocklab:lookup" 이벤트 {word, found, key, phrase}를 쏘고, 최근 조회를 localStorage
 *   "mocklab-dict-v1".recent에 남긴다.
 * - 팝업의 '내 단어장' 단추 → localStorage "mocklab-voca-v1".my (VOCA '내 단어장' 덱). 바뀌면 "mocklab:mydeck" 이벤트.
 * - window.MocklabLookup = { lookup(word), close(), ready, resolve(word), phrase(text), lemmaCandidates(word), has(key), entry(key) }
 * - window.MocklabMyDeck  = { list(), has(w), add(item), remove(w) }
 * - 사전을 못 읽으면 아무것도 하지 않는다(브라우저 기본 메뉴 그대로).
 * - [dict-online] 우리 사전에 없으면 assets/dict-online.js가 인터넷 사전에서 찾아 팝업에 붙이고, 있어도 '인터넷 사전에서 보기' 단추(새 탭)를 둔다.
 */
(function () {
  "use strict";

  const me = document.currentScript;
  const GLOSS_URL = (me && me.dataset.gloss) || "data/gloss.json";
  const ROOT_SEL = (me && me.dataset.root) || "main";
  const SITE_ROOT = (() => { try { return new URL("../", me.src).href; } catch (e) { return "/"; } })();
  const DICT_URL = (me && me.dataset.dict) || SITE_ROOT + "teps/dict.html";
  const VOCA_KEY = "mocklab-voca-v1", DICT_KEY = "mocklab-dict-v1";

  const WORD_CH = /[A-Za-zÀ-ÿ'’\-]/;
  const WORD_RE = /[A-Za-zÀ-ÿ]+(?:['’\-][A-Za-zÀ-ÿ]+)*/g;
  const PRESS_MS = 450, PRESS_SLOP = 10, MAX_PHRASE_WORDS = 6;

  let G = null;          // 사전 (로드 전·실패 시 null → 모듈 비활성)
  let pop = null;        // 팝업 엘리먼트
  let lastTouchHit = 0;  // 길게 누르기로 띄운 시각 (뒤따르는 contextmenu·click 무시용)

  /* ---------- 사전 로드 ----------
     사전(약 500KB)은 첫 화면을 그리는 데 필요 없으므로, 페이지 로드가 끝나고 브라우저가 한가할 때 받는다.
     그 전에 사용자가 화면을 누르거나 키를 치면 바로 받기 시작한다. data-eager가 있으면 바로 받는다(사전 페이지). */
  let startLoad;
  const kick = new Promise(res => { startLoad = res; });
  const begin = () => startLoad();
  if (me && me.hasAttribute("data-eager")) begin();
  ["pointerdown", "touchstart", "keydown"].forEach(t => document.addEventListener(t, begin, { once: true, passive: true, capture: true }));
  const idle = () => (window.requestIdleCallback ? requestIdleCallback(begin, { timeout: 1500 }) : setTimeout(begin, 300));
  if (document.readyState === "complete") idle(); else window.addEventListener("load", idle, { once: true });
  const ready = (async () => {
    await kick;
    try {
      const url = new URL(GLOSS_URL, document.baseURI).href;
      const r = await fetch(url, { cache: "force-cache" });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const data = await r.json();
      if (!data || typeof data !== "object") throw new Error("bad gloss");
      G = data;
      return true;
    } catch (e) {
      console.warn("[lookup] 사전을 불러오지 못해 비활성화합니다:", e);
      return false;
    }
  })();

  /* ---------- 스타일 (사이트 토큰 우선, 없으면 자체 기본값) ---------- */
  function injectStyle() {
    if (document.getElementById("lk-style")) return;
    const css = `
.lk-pop{--lk-paper:var(--lab-paper,#fff);--lk-ink:var(--lab-ink,#1B2230);--lk-muted:var(--lab-muted,#5E6573);
  --lk-rule:var(--lab-rule,#DADCD6);--lk-accent:var(--lab-accent,#1F3A68);--lk-accent-soft:var(--lab-accent-soft,#E6ECF5);
  --lk-serif:var(--lab-serif,"Source Serif 4",Georgia,serif);--lk-sans:var(--lab-sans,system-ui,"Malgun Gothic",sans-serif);
  position:fixed;z-index:2147483000;box-sizing:border-box;width:min(320px,calc(100vw - 24px));max-height:min(60vh,440px);overflow:auto;
  background:var(--lk-paper);color:var(--lk-ink);border:1px solid var(--lk-rule);border-radius:8px;
  box-shadow:0 10px 30px rgba(0,0,0,.18);padding:12px 14px;display:grid;gap:6px;font-family:var(--lk-sans);
  text-align:left;-webkit-user-select:text;user-select:text}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]) .lk-pop{--lk-paper:var(--lab-paper,#1B1F27);--lk-ink:var(--lab-ink,#E5E7EB);
  --lk-muted:var(--lab-muted,#9BA2AE);--lk-rule:var(--lab-rule,#2F3541);--lk-accent:var(--lab-accent,#9DB8E6);--lk-accent-soft:var(--lab-accent-soft,#233047)}}
:root[data-theme="dark"] .lk-pop{--lk-paper:var(--lab-paper,#1B1F27);--lk-ink:var(--lab-ink,#E5E7EB);
  --lk-muted:var(--lab-muted,#9BA2AE);--lk-rule:var(--lab-rule,#2F3541);--lk-accent:var(--lab-accent,#9DB8E6);--lk-accent-soft:var(--lab-accent-soft,#233047)}
.lk-pop[hidden]{display:none}
.lk-head{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;padding-right:24px}
.lk-word{font-family:var(--lk-serif);font-size:20px;font-weight:600;line-height:1.2}
.lk-pos{font-size:11.5px;font-weight:700;color:var(--lk-accent);background:var(--lk-accent-soft);border-radius:3px;padding:1px 6px;white-space:nowrap}
.lk-mean{font-size:14.5px;line-height:1.55}
.lk-form{font-size:12.5px;line-height:1.5;color:var(--lk-muted)}
.lk-form b{color:var(--lk-ink);font-weight:500}
.lk-item{display:grid;gap:1px;padding-top:6px;border-top:1px solid var(--lk-rule)}
.lk-item .lk-word{font-size:16px}
.lk-close{position:absolute;top:6px;right:6px;width:28px;height:28px;border:0;background:none;color:var(--lk-muted);
  cursor:pointer;font-size:18px;line-height:1;border-radius:4px;font-family:inherit}
.lk-close:hover{background:var(--lk-accent-soft);color:var(--lk-ink)}
.lk-close:focus-visible,.lk-act:focus-visible{outline:2px solid var(--lk-accent);outline-offset:1px}
.lk-acts{display:flex;flex-wrap:wrap;gap:6px;padding-top:6px;margin-top:2px;border-top:1px dashed var(--lk-rule)}
.lk-act{display:inline-flex;align-items:center;gap:4px;min-height:30px;padding:0 10px;border-radius:999px;border:1px solid var(--lk-rule);
  background:none;color:var(--lk-ink);font:600 12.5px var(--lk-sans);cursor:pointer;text-decoration:none}
.lk-act:hover{border-color:var(--lk-accent);color:var(--lk-accent)}
.lk-act.on{background:var(--lk-accent-soft);border-color:transparent;color:var(--lk-accent)}
@media (pointer:coarse){.lk-act{min-height:40px;padding:0 14px;font-size:13.5px}}
.lk-pop.lk-sheet{left:0!important;right:0;top:auto!important;bottom:0;width:100%;max-height:50vh;border-radius:14px 14px 0 0;
  border-width:1px 0 0;padding:16px 18px calc(16px + env(safe-area-inset-bottom));box-shadow:0 -8px 28px rgba(0,0,0,.2)}
.lk-sheet::before{content:"";justify-self:center;width:36px;height:4px;border-radius:2px;background:var(--lk-rule);margin:-6px 0 2px}
.lk-nocallout,.lk-nocallout *{-webkit-touch-callout:none}
.lk-selchip{position:fixed;z-index:2147483000;min-height:40px;padding:0 16px;border-radius:999px;border:0;background:var(--lk-ink,#151A24);color:var(--lk-paper,#fff);
  font:600 14px system-ui,-apple-system,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;box-shadow:0 8px 24px -6px rgba(0,0,0,.35);cursor:pointer}
.lk-selchip[hidden]{display:none}`;
    const st = document.createElement("style");
    st.id = "lk-style";
    st.className = "lk-style";
    st.textContent = css;
    document.head.appendChild(st);
  }

  /* ---------- 좌표 → 단어 ---------- */
  function caretAt(x, y) {
    if (document.caretPositionFromPoint) {
      const p = document.caretPositionFromPoint(x, y);
      return p ? { node: p.offsetNode, off: p.offset } : null;
    }
    if (document.caretRangeFromPoint) {
      const r = document.caretRangeFromPoint(x, y);
      return r ? { node: r.startContainer, off: r.startOffset } : null;
    }
    return null;
  }

  // 범위의 사각형 중 하나라도 점을 포함하는가 (pad: 여유 픽셀)
  function rangeHas(range, x, y, pad) {
    for (const b of range.getClientRects()) {
      if (x >= b.left - pad && x <= b.right + pad && y >= b.top - pad && y <= b.bottom + pad) return true;
    }
    return false;
  }

  function trimWord(w) { return w.replace(/^['’\-]+|['’\-]+$/g, ""); }

  // 1차: 캐럿 위치로 단어 찾기. 실제로 단어 위를 눌렀는지 사각형으로 확인한다
  // (줄 끝 여백을 눌렀을 때 마지막 단어가 잡히는 것 방지).
  function wordAt(x, y) {
    const c = caretAt(x, y);
    if (!c || !c.node || c.node.nodeType !== 3) return null;
    const t = c.node.textContent;
    let a = c.off, b = c.off;
    if (a > 0 && !WORD_CH.test(t[a] || "") && WORD_CH.test(t[a - 1])) { a--; b--; }
    while (a > 0 && WORD_CH.test(t[a - 1])) a--;
    while (b < t.length && WORD_CH.test(t[b])) b++;
    const raw = t.slice(a, b), w = trimWord(raw);
    if (!/[A-Za-z]/.test(w)) return null;
    const s = a + raw.indexOf(w);
    const r = document.createRange();
    r.setStart(c.node, s); r.setEnd(c.node, s + w.length);
    return rangeHas(r, x, y, 2) ? { w, node: c.node } : null;
  }

  // 2차: 요소 안 텍스트를 훑어 좌표가 들어가는 단어 찾기 (<button> 안처럼 캐럿이 안 잡히는 곳)
  function wordByRects(el, x, y) {
    if (!el) return null;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = walker.nextNode())) {
      const t = n.textContent;
      if (!/[A-Za-z]/.test(t)) continue;
      WORD_RE.lastIndex = 0;
      let m;
      while ((m = WORD_RE.exec(t))) {
        const r = document.createRange();
        r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length);
        if (rangeHas(r, x, y, 1)) return /[A-Za-z]/.test(m[0]) ? { w: m[0], node: n } : null;
      }
    }
    return null;
  }

  function hitWord(target, x, y) {
    let hit = wordAt(x, y);
    if (!hit || !target.contains(hit.node)) hit = wordByRects(target, x, y);
    return hit;
  }

  // 선택 영역(≤ 6단어)이 누른 점을 포함하면 그 구절
  function selectedPhrase(x, y) {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
    const text = sel.toString().replace(/\s+/g, " ").trim();
    if (!text || !/[A-Za-z]/.test(text)) return null;
    const words = text.match(WORD_RE) || [];
    if (!words.length || words.length > MAX_PHRASE_WORDS) return null;
    if (!rangeHas(sel.getRangeAt(0), x, y, 2)) return null;
    return text.replace(/^[^A-Za-zÀ-ÿ]+|[^A-Za-zÀ-ÿ']+$/g, "").replace(/’/g, "'");
  }

  // 누른 단어가 들어 있는 문장(내 단어장 예문으로 쓴다). 우리 사이트의 콘텐츠 문장만 대상.
  function sentenceAround(node, term) {
    try {
      let el = node && (node.nodeType === 3 ? node.parentElement : node);
      while (el && el !== document.body && /^(B|I|EM|STRONG|SPAN|MARK|U|A|SMALL|SUB|SUP|LABEL)$/.test(el.tagName)) el = el.parentElement;
      if (!el) return "";
      const text = (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
      if (!text || /[가-힣]/.test(text) && !/[A-Za-z]{3,}/.test(text)) return "";
      const parts = text.match(/[^.!?]+[.!?]*["”’)]?/g) || [text];
      const low = term.toLowerCase();
      const s = parts.find((p) => p.toLowerCase().includes(low));
      const out = (s || "").trim();
      if (!out || /[가-힣]/.test(out) || out.length > 260) return "";
      const n = (out.match(/[A-Za-z']+/g) || []).length;
      return n >= 4 ? out : "";
    } catch (e) { return ""; }
  }

  /* ---------- 단어 → 사전 항목 ---------- */
  const has = k => !!G && Object.prototype.hasOwnProperty.call(G, k) && Array.isArray(G[k]);

  /* 불규칙 활용표 — tools/teps_gloss.py가 이 블록(LEMMA-TABLES)을 그대로 읽어 같은 규칙으로 사전 적중률을 잰다.
     verbs: "기본형 과거 과거분사" (여럿이면 /), nouns: "단수 복수", adj: "원급 비교급 최상급" */
  /*LEMMA-TABLES-START*/const LT = {
"verbs": "arise arose arisen|awake awoke awoken|be was/were been|bear bore borne/born|beat beat beaten|become became become|begin began begun|bend bent bent|bet bet bet|bind bound bound|bite bit bitten|bleed bled bled|blow blew blown|break broke broken|breed bred bred|bring brought brought|broadcast broadcast broadcast|build built built|burn burnt burnt|burst burst burst|buy bought bought|cast cast cast|catch caught caught|choose chose chosen|cling clung clung|come came come|cost cost cost|creep crept crept|cut cut cut|deal dealt dealt|dig dug dug|do did done|draw drew drawn|dream dreamt dreamt|drink drank drunk|drive drove driven|dwell dwelt dwelt|eat ate eaten|fall fell fallen|feed fed fed|feel felt felt|fight fought fought|find found found|flee fled fled|fling flung flung|fly flew flown|forbid forbade forbidden|forecast forecast forecast|foresee foresaw foreseen|foretell foretold foretold|forget forgot forgotten|forgive forgave forgiven|freeze froze frozen|get got gotten/got|give gave given|go went gone|grind ground ground|grow grew grown|hang hung hung|have had had|hear heard heard|hide hid hidden|hit hit hit|hold held held|hurt hurt hurt|keep kept kept|kneel knelt knelt|know knew known|lay laid laid|lead led led|lean leant leant|leap leapt leapt|learn learnt learnt|leave left left|lend lent lent|let let let|lie lay lain|light lit lit|lose lost lost|make made made|mean meant meant|meet met met|mislead misled misled|mistake mistook mistaken|misunderstand misunderstood misunderstood|outdo outdid outdone|outgrow outgrew outgrown|overcome overcame overcome|overhear overheard overheard|override overrode overridden|oversee oversaw overseen|oversleep overslept overslept|overtake overtook overtaken|overthrow overthrew overthrown|pay paid paid|prove proved proven|put put put|quit quit quit|read read read|rebuild rebuilt rebuilt|redo redid redone|rewrite rewrote rewritten|rid rid rid|ride rode ridden|ring rang rung|rise rose risen|run ran run|say said said|see saw seen|seek sought sought|sell sold sold|send sent sent|set set set|sew sewed sewn|shake shook shaken|shed shed shed|shine shone shone|shoot shot shot|show showed shown|shrink shrank shrunk|shut shut shut|sing sang sung|sink sank sunk|sit sat sat|sleep slept slept|slide slid slid|smell smelt smelt|sow sowed sown|speak spoke spoken|speed sped sped|spell spelt spelt|spend spent spent|spill spilt spilt|spin spun spun|spit spat spat|split split split|spoil spoilt spoilt|spread spread spread|spring sprang sprung|stand stood stood|steal stole stolen|stick stuck stuck|sting stung stung|stink stank stunk|stride strode stridden|strike struck struck/stricken|string strung strung|strive strove striven|swear swore sworn|sweep swept swept|swell swelled swollen|swim swam swum|swing swung swung|take took taken|teach taught taught|tear tore torn|tell told told|think thought thought|throw threw thrown|thrust thrust thrust|tread trod trodden|undergo underwent undergone|understand understood understood|undertake undertook undertaken|undo undid undone|uphold upheld upheld|upset upset upset|wake woke woken|wear wore worn|weave wove woven|weep wept wept|win won won|wind wound wound|withdraw withdrew withdrawn|withhold withheld withheld|withstand withstood withstood|wring wrung wrung|write wrote written",
"nouns": "child children|man men|woman women|person people|foot feet|tooth teeth|goose geese|mouse mice|ox oxen|analysis analyses|basis bases|crisis crises|diagnosis diagnoses|hypothesis hypotheses|thesis theses|emphasis emphases|synthesis syntheses|parenthesis parentheses|axis axes|oasis oases|criterion criteria|phenomenon phenomena|datum data|medium media|curriculum curricula|bacterium bacteria|stratum strata|memorandum memoranda|stimulus stimuli|nucleus nuclei|fungus fungi|cactus cacti|radius radii|syllabus syllabi|focus foci|index indices|matrix matrices|appendix appendices|vertex vertices|formula formulae|alga algae|larva larvae|antenna antennae|vertebra vertebrae|life lives|wife wives|knife knives|leaf leaves|half halves|self selves|shelf shelves|wolf wolves|thief thieves|calf calves|loaf loaves",
"adj": "good better best|well better best|bad worse worst|ill worse worst|far further/farther furthest/farthest|little less least|many more most|much more most|old elder eldest",
"contr": "can't can|won't will|shan't shall|ain't be|i'm be|let's let"
};/*LEMMA-TABLES-END*/

  // 활용형 → [기본형, 설명]
  const IRREG = (() => {
    const m = new Map(), put = (f, b, note) => { if (f === b) return; if (!m.has(f)) m.set(f, []); m.get(f).push([b, note]); };
    LT.verbs.split("|").forEach(row => {
      const [b, p, pp] = row.split(" ");
      p.split("/").forEach(f => put(f, b, (pp.split("/").includes(f) ? `${b}의 과거·과거분사` : `${b}의 과거형`)));
      pp.split("/").forEach(f => { if (!p.split("/").includes(f)) put(f, b, `${b}의 과거분사`); });
    });
    ["am", "is", "are", "being"].forEach(f => put(f, "be", "be의 현재형"));
    LT.nouns.split("|").forEach(row => { const [s, p] = row.split(" "); put(p, s, `${s}의 복수형`); });
    LT.adj.split("|").forEach(row => {
      const [b, c, s] = row.split(" ");
      c.split("/").forEach(f => put(f, b, `${b}의 비교급`));
      s.split("/").forEach(f => put(f, b, `${b}의 최상급`));
    });
    LT.contr.split("|").forEach(row => { const [f, b] = row.split(" "); put(f, b, "축약형"); });
    return m;
  })();

  const PREFIX = [["un", "반대·부정"], ["non", "부정"], ["dis", "반대·부정"], ["mis", "잘못"], ["re", "다시"], ["pre", "미리"],
    ["over", "지나치게"], ["under", "덜·아래"], ["out", "능가·밖"], ["co", "함께"], ["inter", "서로·사이"], ["counter", "반대"],
    ["anti", "반대"], ["semi", "반"], ["sub", "아래·하위"], ["super", "초월"], ["multi", "여러"], ["post", "이후"], ["im", "부정"], ["in", "부정"], ["il", "부정"], ["ir", "부정"]];
  const NOTE = {
    s: "복수형 또는 3인칭 단수", ves: "복수형", ed: "과거·과거분사", ing: "-ing형(현재분사·동명사)",
    er: "비교급 또는 ‘~하는 사람·것’", est: "최상급", ly: "부사(-ly) — 형용사 뜻에 ‘~하게’를 붙여 새기세요",
    ness: "명사(-ness) — 형용사 뜻에 ‘~함’을 붙여 새기세요", brit: "영국식 철자", contr: "축약형"
  };

  /* 기본형 추정 후보 [후보, 설명] — 사전에 있는지는 보지 않는다(순서가 우선순위) */
  function lemmaCandidates(w) {
    const out = [], add = (s, note) => { if (s && s.length > 1 && s !== w && !out.some(o => o[0] === s)) out.push([s, note]); };
    const undouble = s => (/([b-df-hj-np-tv-z])\1$/.test(s) ? s.slice(0, -1) : null);
    const stems = s => (s.length <= 2 ? [s + "e", s] : [s, s + "e"]).concat(undouble(s) || []);
    (IRREG.get(w) || []).forEach(([b, n]) => add(b, n));
    // 축약형: doesn't → does, they'll → they
    let m;
    if ((m = /^(.+)n't$/.exec(w))) add(m[1], NOTE.contr);
    if ((m = /^(.+)'(ll|re|ve|d|m)$/.exec(w))) add(m[1], NOTE.contr);
    // 복수·3인칭
    if (w.endsWith("ies") && w.length > 4) add(w.slice(0, -3) + "y", NOTE.s);
    if (w.endsWith("ves")) { add(w.slice(0, -3) + "f", NOTE.ves); add(w.slice(0, -3) + "fe", NOTE.ves); }
    if (/(s|x|z|ch|sh|o)es$/.test(w)) add(w.slice(0, -2), NOTE.s);
    if (/(zz|ss)es$/.test(w)) add(w.slice(0, -3), NOTE.s);                     // quizzes → quiz
    if (w.endsWith("s") && !/(ss|us|is)$/.test(w)) add(w.slice(0, -1), NOTE.s);
    if (w.endsWith("es")) add(w.slice(0, -2), NOTE.s);
    // 과거·과거분사
    if (w.endsWith("ied") && w.length > 4) add(w.slice(0, -3) + "y", NOTE.ed);
    if (w.endsWith("cked")) add(w.slice(0, -3), NOTE.ed);           // panicked → panic
    if (w.endsWith("ed")) { add(w.slice(0, -1), NOTE.ed); const s = w.slice(0, -2); add(s, NOTE.ed); add(undouble(s), NOTE.ed); }
    // -ing
    if (w.endsWith("ying") && w.length >= 5) add(w.slice(0, -4) + "ie", NOTE.ing);   // lying → lie
    if (w.endsWith("cking")) add(w.slice(0, -4), NOTE.ing);                     // panicking → panic
    if (w.endsWith("ing") && w.length > 4) { const s = w.slice(0, -3); stems(s).forEach(x => add(x, NOTE.ing)); }
    // 비교급·최상급
    if (w.endsWith("iest")) add(w.slice(0, -4) + "y", NOTE.est);
    if (w.endsWith("ier")) add(w.slice(0, -3) + "y", NOTE.er);
    if (w.endsWith("est") && w.length > 4) stems(w.slice(0, -3)).forEach(x => add(x, NOTE.est));
    if (w.endsWith("er") && w.length > 3) stems(w.slice(0, -2)).forEach(x => add(x, NOTE.er));
    // 부사 -ly → 형용사
    if (w.endsWith("ly") && w.length > 4) {
      if (w.endsWith("ily")) add(w.slice(0, -3) + "y", NOTE.ly);              // happily → happy
      if (w.endsWith("ically")) add(w.slice(0, -4), NOTE.ly);                // basically → basic
      if (w.endsWith("lly")) add(w.slice(0, -1), NOTE.ly);                   // fully → full, finally → final
      if (/[bpdgtkz]ly$/.test(w) || w.endsWith("bly") || w.endsWith("ply")) add(w.slice(0, -1) + "e", NOTE.ly); // gently → gentle, simply → simple
      if (w.endsWith("uly")) add(w.slice(0, -2) + "e", NOTE.ly);             // truly → true
      add(w.slice(0, -2), NOTE.ly);                                          // quickly → quick
    }
    // 명사 -ness → 형용사
    if (w.endsWith("iness") && w.length > 6) add(w.slice(0, -5) + "y", NOTE.ness);
    if (w.endsWith("ness") && w.length > 5) add(w.slice(0, -4), NOTE.ness);
    // 영국식 철자
    if (/is(e|es|ed|ing|ation|ations)$/.test(w)) add(w.replace(/is(e|es|ed|ing|ation|ations)$/, "iz$1"), NOTE.brit);
    if (/is(es|ed|ing)$/.test(w)) add(w.replace(/is(es|ed|ing)$/, "ize"), NOTE.brit);   // organised → organize
    if (/our(s|ed|ing|ful|able)?$/.test(w) && w.length > 5) add(w.replace(/our(s|ed|ing|ful|able)?$/, "or$1"), NOTE.brit);
    if (/[^aeiou]re(s|d)?$/.test(w) && w.length > 4) add(w.replace(/re(s|d)?$/, "er$1"), NOTE.brit);
    if (/ence$/.test(w)) add(w.replace(/ence$/, "ense"), NOTE.brit);       // defence → defense
    if (/ll(ed|ing|er)$/.test(w)) add(w.replace(/ll(ed|ing|er)$/, "l$1"), NOTE.brit); // travelled → traveled
    return out;
  }

  function prefixCandidates(w) {
    const out = [];
    for (const [p, note] of PREFIX) {
      if (w.startsWith(p) && w.length - p.length >= 4) out.push([w.slice(p.length), `접두사 ${p}-(${note}) + `]);
    }
    return out;
  }

  /* 기본형 찾기: 1단계 후보 → 2단계(후보의 후보: unsurprisingly → surprisingly → surprising) → 접두사 */
  function lemmaOf(w) {
    const c1 = lemmaCandidates(w);
    for (const [c, n] of c1) if (has(c)) return { key: c, notes: [n] };
    for (const [c, n] of c1) {
      for (const [c2, n2] of lemmaCandidates(c)) if (has(c2)) return { key: c2, notes: [n, `${c} → ${c2}: ${n2}`] };
    }
    for (const [stem, pn] of prefixCandidates(w)) {
      if (has(stem)) return { key: stem, notes: [pn + stem + " (추정)"] };
      for (const [c, n] of lemmaCandidates(stem)) if (has(c)) return { key: c, notes: [pn + stem + " (추정)", `${stem} → ${c}: ${n}`] };
    }
    return null;
  }

  /* 반환: {word, key, e, notes[], lemma?} | {word, parts:[...]} | {word, notFound:true}
     순서: 그대로 → 소유격 's → 하이픈 통째 → 하이픈 조각 → 기본형 추정 → 없음 */
  function resolve(raw) {
    const word = trimWord(String(raw).replace(/’/g, "'"));
    const w = word.toLowerCase();
    if (has(w)) {
      const notes = [];
      const irr = IRREG.get(w);
      if (irr && !G[w][2]) irr.forEach(([b, n]) => { if (has(b) && !/축약/.test(n)) notes.push(n + "이기도 함"); });
      return { word, key: w, e: G[w], notes };
    }

    let base = w, poss = false;
    if (/'s$/.test(w)) { base = w.slice(0, -2); poss = true; }
    else if (/s'$/.test(String(raw).toLowerCase().replace(/’/g, "'"))) { poss = true; }
    const possNote = poss ? ["소유격 ’s가 붙은 형태"] : [];
    if (poss && has(base)) return { word, key: base, e: G[base], notes: possNote };

    if (base.includes("-")) {
      for (const k of [base.replace(/-/g, ""), base.replace(/-/g, " ")]) {
        if (has(k)) return { word, key: k, e: G[k], notes: possNote };
      }
      const parts = base.split("-").filter(Boolean).map(p => {
        if (has(p)) return { word: p, key: p, e: G[p], notes: [] };
        const l = lemmaOf(p);
        return l ? { word: p, key: l.key, e: G[l.key], notes: l.notes, lemma: true } : { word: p, notFound: true };
      });
      if (parts.some(p => !p.notFound)) return { word, parts };
    }

    const l = lemmaOf(base);
    if (l) return { word, key: l.key, e: G[l.key], notes: possNote.concat(l.notes), lemma: true };
    return { word, notFound: true };
  }

  /* ---------- 구절: 단어장 표현(사전의 여러 단어 표제어)과 맞추기 ----------
     선택한 구절의 각 단어를 기본형 후보로 넓히고, 표제어의 단어들이 순서대로(사이에 3단어까지 끼어도) 나오면 맞는 것으로 본다.
     someone·something·one's·oneself·~·a·b 같은 자리 표시는 건너뛴다. */
  const PH_SKIP = new Set(["someone", "somebody", "something", "sb", "sth", "one's", "someone's", "somebody's", "oneself", "~", "a", "b", "-ing", "one"]);
  let phraseIdx = null;
  function phraseIndex() {
    if (phraseIdx) return phraseIdx;
    phraseIdx = [];
    for (const k in G) {
      if (!k.includes(" ")) continue;
      const toks = k.replace(/[’]/g, "'").split(/\s+/).map(t => t.replace(/[^a-z'\-~]/g, "")).filter(t => t && !PH_SKIP.has(t));
      if (toks.length >= 2) phraseIdx.push({ k, toks });
    }
    return phraseIdx;
  }
  function tokenForms(t) {
    const s = new Set([t]);
    lemmaCandidates(t).forEach(([c]) => s.add(c));
    return s;
  }
  function phrase(text) {
    if (!G) return null;
    const norm = String(text).toLowerCase().replace(/[’]/g, "'").replace(/\s+/g, " ").trim();
    if (has(norm)) return { key: norm, exact: true };
    const words = norm.match(/[a-z]+(?:['\-][a-z]+)*/g) || [];
    if (words.length < 2) return null;
    const forms = words.map(tokenForms);
    let best = null;
    for (const p of phraseIndex()) {
      if (p.toks.length > words.length) continue;
      // 첫 단어 자리마다 탐욕적으로 맞춰 본다
      for (let s = 0; s < words.length; s++) {
        if (!forms[s].has(p.toks[0])) continue;
        let i = s, ok = true, gaps = 0;
        for (let k = 1; k < p.toks.length; k++) {
          let j = i + 1;
          while (j < words.length && j - i - 1 <= 3 && !forms[j].has(p.toks[k])) j++;
          if (j >= words.length || j - i - 1 > 3) { ok = false; break; }
          gaps += j - i - 1; i = j;
        }
        if (!ok) continue;
        const score = p.toks.length * 10 - gaps - (words.length - p.toks.length - gaps) * 0.5;
        if (!best || score > best.score) best = { key: p.k, score, exact: false };
        break;
      }
    }
    return best ? { key: best.key, exact: false } : null;
  }

  /* ---------- 최근 조회 · 내 단어장 (localStorage) ---------- */
  function readJSON(k) { try { const v = JSON.parse(localStorage.getItem(k)); return v && typeof v === "object" && !Array.isArray(v) ? v : null; } catch (e) { return null; } }
  function writeJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function noteRecent(term, key, found) {
    const d = readJSON(DICT_KEY) || { v: 1, recent: [] };
    if (!Array.isArray(d.recent)) d.recent = [];
    const w = String(term).trim().toLowerCase();
    d.recent = d.recent.filter(x => x && x.w !== w);
    d.recent.unshift({ w, key: key || null, found: !!found, at: Date.now() });
    d.recent = d.recent.slice(0, 100);
    writeJSON(DICT_KEY, d);
  }
  const MY = {
    _get() {
      const s = readJSON(VOCA_KEY) || {};
      const my = s.my && typeof s.my === "object" && Array.isArray(s.my.items) ? s.my : { rev: 0, seq: 0, items: [] };
      return { s, my };
    },
    _put(s, my) {
      my.rev = Math.max((my.rev || 0) + 1, Date.now());
      s.my = my;
      const ok = writeJSON(VOCA_KEY, s);
      try { window.dispatchEvent(new CustomEvent("mocklab:mydeck", { detail: { my } })); } catch (e) {}
      return ok;
    },
    list() { return this._get().my.items.slice(); },
    has(w) { const k = String(w || "").trim().toLowerCase(); return this._get().my.items.some(x => x.w.toLowerCase() === k); },
    /** item: {w, pos, ko, form?, ex?, ex_ko?, src?} → 새로 담았으면 true */
    add(item) {
      if (!item || !item.w || !item.ko) return false;
      const { s, my } = this._get();
      const k = item.w.trim().toLowerCase();
      if (my.items.some(x => x.w.toLowerCase() === k)) return false;
      my.seq = Math.max(my.seq || 0, ...my.items.map(x => x.id + 1), 0);
      const it = { id: my.seq++, w: item.w.trim(), pos: item.pos || "", ko: item.ko, at: Date.now(), src: item.src || "lookup" };
      ["form", "ex", "ex_ko"].forEach(f => { if (item[f]) it[f] = String(item[f]).slice(0, 300); });
      my.items.push(it);
      return this._put(s, my);
    },
    remove(w) {
      const { s, my } = this._get();
      const k = String(w || "").trim().toLowerCase();
      const n = my.items.length;
      my.items = my.items.filter(x => x.w.toLowerCase() !== k);
      return n !== my.items.length ? this._put(s, my) : false;
    }
  };
  window.MocklabMyDeck = MY;

  /* ---------- 팝업 ---------- */
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function ensurePop() {
    if (pop) return pop;
    injectStyle();
    pop = el("div", "lk-pop");
    pop.id = "lk-pop";
    pop.hidden = true;
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-live", "polite");
    pop.setAttribute("aria-label", "단어 뜻");
    // 팝업의 단추를 눌러도 시험 화면의 포커스를 빼앗지 않는다
    pop.addEventListener("mousedown", ev => { if (!ev.target.closest(".lk-close, .lk-act")) return; ev.preventDefault(); });
    pop.addEventListener("click", ev => {
      if (ev.target.closest(".lk-close")) { close(); return; }
      const b = ev.target.closest("button.lk-act[data-my]");
      if (b) toggleMy(b);
    });
    document.body.appendChild(pop);
    return pop;
  }

  // 한 항목(단어 결과)을 그린다. compact=구절 속 개별 단어
  function renderEntry(box, r, compact) {
    const wrap = compact ? el("div", "lk-item") : box;
    const head = el("div", "lk-head");
    head.appendChild(el("span", "lk-word", r.word));
    if (r.e && r.e[0]) head.appendChild(el("span", "lk-pos", r.e[0]));
    if (r.parts) head.appendChild(el("span", "lk-pos", "합성어"));
    wrap.appendChild(head);
    if (r.e) {
      wrap.appendChild(el("div", "lk-mean", r.e[1] || ""));
      const forms = [];
      if (r.lemma) forms.push(r.key + " (기본형으로 찾음)");
      if (r.e[2]) forms.push(r.e[2]);
      forms.push(...(r.notes || []));
      if (forms.length) {
        const f = el("div", "lk-form", "형태: ");
        f.appendChild(el("b", null, forms.join(" · ")));
        wrap.appendChild(f);
      }
    } else if (r.parts) {
      r.parts.forEach(p => {
        const f = el("div", "lk-form");
        f.appendChild(el("b", null, p.word));
        if (p.notFound) f.appendChild(document.createTextNode(" 사전에 없는 단어예요"));
        else f.appendChild(document.createTextNode(` (${p.e[0] || ""}) ${p.e[1] || ""}` + (p.lemma ? ` · ${p.key} (기본형으로 찾음)` : "")));
        wrap.appendChild(f);
      });
    } else {
      wrap.appendChild(el("div", "lk-form", "사전에 없는 단어예요"));
    }
    if (compact) box.appendChild(wrap);
  }

  let current = null;    // 팝업에 떠 있는 항목 {w, pos, ko, form, ex}
  function myBtnState(b) {
    const on = current && MY.has(current.w);
    b.classList.toggle("on", !!on);
    b.setAttribute("aria-pressed", on ? "true" : "false");
    b.textContent = on ? "✓ 내 단어장에 있음" : "+ 내 단어장에 추가";
    b.title = on ? "다시 누르면 내 단어장에서 빼요" : "VOCA ‘내 단어장’에 담아 카드·퀴즈로 복습해요";
  }
  function toggleMy(b) {
    if (!current) return;
    if (MY.has(current.w)) MY.remove(current.w);
    else MY.add(Object.assign({ src: location.pathname.split("/").slice(-2).join("/") }, current));
    myBtnState(b);
  }
  function actions(p, key, e, ex) {
    current = key && e ? { w: key, pos: e[0] || "", ko: e[1] || "", form: e[2] || "", ex: ex || "" } : null;
    const row = el("div", "lk-acts");
    if (current) {
      const b = el("button", "lk-act");
      b.type = "button"; b.dataset.my = "1";
      row.appendChild(b);
      myBtnState(b);
    }
    const q = key || (p.dataset.term || "");
    if (q && !/\/dict\.html$/.test(location.pathname)) {
      const a = el("a", "lk-act", "사전에서 보기");
      a.href = DICT_URL + "#q=" + encodeURIComponent(q);
      row.appendChild(a);
    }
    if (row.children.length) p.appendChild(row);
  }

  /* [dict-online] 인터넷 사전 조각(dict-online.js)을 늦게 불러와 팝업에 붙인다 */
  let onlineP = null;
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
  // term: 인터넷 사전에서 찾을 말, auto: 우리 사전에 없어 바로 조회할지(있으면 '인터넷 뜻 보기' 단추만)
  function attachOnline(p, term, auto, x, y) {
    if (!term || !/[A-Za-z]/.test(term)) return;
    let row = p.querySelector(".lk-acts");
    if (!row) { row = el("div", "lk-acts"); p.appendChild(row); }
    loadOnline().then(O => {
      if (!O || !row.isConnected || p.hidden) return;
      O.mount(p, { lang: "en", term, auto, before: row, row, actClass: "lk-act", onChange: () => place(x, y) });
      place(x, y);
    }, () => { /* 인터넷 사전 조각을 못 받아도 우리 사전 결과는 그대로 */ });
  }
  /* [/dict-online] */

  // term(단어 또는 구절)을 찾아 팝업에 띄우고 결과를 돌려준다. node: 누른 자리의 글 노드(예문 추출용, 선택)
  function show(term, x, y, node) {
    const p = ensurePop();
    try { if (window.MocklabOnline && window.MocklabOnline.closePop) window.MocklabOnline.closePop(); } catch (e) { /* 무시 */ }
    p.textContent = "";
    p.dataset.term = term;
    const btn = el("button", "lk-close", "×");
    btn.type = "button";
    btn.setAttribute("aria-label", "닫기");
    p.appendChild(btn);

    const words = term.match(WORD_RE) || [];
    let found = false, key = null, phraseHit = false, entry = null, onTerm = term, onAuto = false;
    if (words.length > 1) {
      phraseHit = true;
      const ph = phrase(term);
      if (ph) {
        const r = { word: ph.exact ? term : ph.key, key: ph.key, e: G[ph.key], notes: ph.exact ? [] : [`선택한 “${term}”에 들어 있는 표현`] };
        renderEntry(p, r, false);
        found = true; key = ph.key; entry = G[ph.key]; onTerm = ph.key;
      } else {
        const head = el("div", "lk-head");
        head.appendChild(el("span", "lk-word", term));
        head.appendChild(el("span", "lk-pos", "구절"));
        p.appendChild(head);
        p.appendChild(el("div", "lk-form", "구절 전체는 사전에 없어 단어별 뜻을 보여드려요."));
        onAuto = true;
        words.forEach(w => {
          const r = resolve(w);
          if (!r.notFound) found = true;
          renderEntry(p, r, true);
        });
      }
    } else {
      const r = resolve(words[0] || term);
      renderEntry(p, r, false);
      found = !r.notFound;
      key = r.key || null;
      entry = r.e || null;
      onTerm = r.key || r.word || words[0] || term;
      onAuto = !!r.notFound;
    }
    actions(p, key, entry, node ? sentenceAround(node, words.length > 1 ? term : (words[0] || term)) : "");
    attachOnline(p, onTerm, onAuto, x, y);   // [dict-online]

    p.hidden = false;
    place(x, y);
    noteRecent(term, key, found);
    try {
      window.dispatchEvent(new CustomEvent("mocklab:lookup", { detail: { word: term, found, key, phrase: phraseHit } }));
    } catch (e) { /* 무시 */ }
    return { word: term, found, key, phrase: phraseHit };
  }

  // 좁은 화면은 하단 시트, 넓으면 포인터 옆에 두고 화면 안으로 맞춘다
  function place(x, y) {
    const vw = window.innerWidth, vh = window.innerHeight;
    if (vw < 600) {
      pop.classList.add("lk-sheet");
      pop.style.left = pop.style.top = "";
      return;
    }
    pop.classList.remove("lk-sheet");
    if (x == null || y == null) { x = vw / 2 - 160; y = vh * 0.25; }
    const r = pop.getBoundingClientRect();
    let left = x + 12, top = y + 14;
    if (left + r.width > vw - 12) left = Math.max(12, vw - r.width - 12);
    if (top + r.height > vh - 12) top = Math.max(12, y - r.height - 14);
    pop.style.left = left + "px";
    pop.style.top = top + "px";
  }

  function close() {
    if (pop && !pop.hidden) pop.hidden = true;
  }

  /* ---------- 대상 판별 ---------- */
  function targetEl(t) {
    if (!t) return null;
    if (t.nodeType === 3) t = t.parentElement;
    if (!t || !t.closest) return null;
    if (pop && pop.contains(t)) return null;
    if (t.closest("input, textarea, select, [contenteditable=''], [contenteditable='true'], [data-lk-off]")) return null;
    return t.closest(ROOT_SEL) ? t : null;
  }

  // 좌표에서 조회할 말(선택 구절 또는 단어)을 결정 → {term, node}
  function termAt(target, x, y) {
    const ph = selectedPhrase(x, y);
    if (ph) { const s = window.getSelection(); return { term: ph, node: s && s.anchorNode }; }
    const hit = hitWord(target, x, y);
    return hit ? { term: hit.w, node: hit.node } : null;
  }

  /* ---------- 데스크톱: 우클릭 ---------- */
  // 단어 위 오른쪽 버튼 mousedown은 기본 동작을 막아 시험 화면의 포커스(입력칸 등)를 지킨다
  document.addEventListener("mousedown", ev => {
    if (!G || ev.button !== 2) return;
    const t = targetEl(ev.target);
    if (t && termAt(t, ev.clientX, ev.clientY)) ev.preventDefault();
  });
  document.addEventListener("contextmenu", ev => {
    if (!G) return;
    // 길게 누르기로 이미 띄웠으면 뒤따르는 기본 메뉴만 막는다
    if (Date.now() - lastTouchHit < 1500) { ev.preventDefault(); return; }
    const t = targetEl(ev.target);
    if (!t) return;
    const hit = termAt(t, ev.clientX, ev.clientY);
    if (!hit) return; // 한글·빈 곳 → 기본 메뉴
    ev.preventDefault();
    show(hit.term, ev.clientX, ev.clientY, hit.node);
  });

  /* ---------- 터치: 길게 누르기 ---------- */
  let press = null; // {x, y, t, timer, root}
  function cancelPress() {
    if (!press) return;
    clearTimeout(press.timer);
    if (press.root) press.root.classList.remove("lk-nocallout");
    press = null;
  }
  document.addEventListener("touchstart", ev => {
    cancelPress();
    if (!G || ev.touches.length !== 1) return;
    const tp = ev.touches[0];
    const t = targetEl(ev.target);
    if (!t) return;
    const x = tp.clientX, y = tp.clientY;
    // 손가락 아래가 영어 단어일 때만 iOS 기본 콜아웃을 끈다
    const root = t.closest(ROOT_SEL);
    const preview = termAt(t, x, y);
    if (preview && root) root.classList.add("lk-nocallout");
    press = {
      x, y, t, root,
      timer: setTimeout(() => {
        if (!press) return;
        const hit = termAt(press.t, press.x, press.y);
        if (hit) {
          lastTouchHit = Date.now();
          show(hit.term, press.x, press.y, hit.node);
        }
      }, PRESS_MS),
    };
  }, { passive: true });
  document.addEventListener("touchmove", ev => {
    if (!press) return;
    const tp = ev.touches[0];
    if (!tp || Math.hypot(tp.clientX - press.x, tp.clientY - press.y) > PRESS_SLOP) cancelPress();
  }, { passive: true });
  document.addEventListener("touchend", ev => {
    // 길게 눌러 띄운 직후의 합성 click(버튼 선택 등)을 막는다
    if (Date.now() - lastTouchHit < 1500 && ev.cancelable) ev.preventDefault();
    cancelPress();
  });
  document.addEventListener("touchcancel", cancelPress, { passive: true });
  // 길게 눌러 띄운 직후에는 브라우저의 단어 선택도 막는다
  document.addEventListener("selectstart", ev => {
    if (Date.now() - lastTouchHit < 800) ev.preventDefault();
  });

  /* ---------- 터치: 구절을 선택하면 '뜻 보기' 단추(우클릭 대신) ---------- */
  if (window.matchMedia && matchMedia("(pointer:coarse)").matches) {
    let chip = null, selTimer = 0, picked = null;
    const hideChip = () => { if (chip) chip.hidden = true; picked = null; };
    document.addEventListener("selectionchange", () => {
      clearTimeout(selTimer);
      selTimer = setTimeout(() => {
        const sel = window.getSelection();
        if (!G || !sel || sel.isCollapsed || !sel.rangeCount) return hideChip();
        const text = sel.toString().replace(/\s+/g, " ").trim();
        const words = text.match(WORD_RE) || [];
        if (words.length < 2 || words.length > MAX_PHRASE_WORDS || /[가-힣]/.test(text)) return hideChip();
        if (!targetEl(sel.anchorNode) || !targetEl(sel.focusNode)) return hideChip();
        const r = sel.getRangeAt(0).getBoundingClientRect();
        if (!r.width && !r.height) return hideChip();
        if (!chip) {
          injectStyle();
          chip = document.createElement("button");
          chip.type = "button"; chip.className = "lk-selchip"; chip.textContent = "뜻 보기";
          chip.addEventListener("pointerdown", (e) => e.preventDefault());   // 선택이 풀리지 않게
          chip.addEventListener("click", () => {
            const pk = picked; hideChip();
            if (pk) { lastTouchHit = Date.now(); show(pk.term, pk.x, pk.y, pk.node); }
          });
          document.body.appendChild(chip);
        }
        picked = { term: text.replace(/^[^A-Za-zÀ-ÿ]+|[^A-Za-zÀ-ÿ']+$/g, "").replace(/’/g, "'"), x: r.left + r.width / 2, y: r.bottom, node: sel.anchorNode };
        chip.hidden = false;
        const w = chip.offsetWidth || 90, h = chip.offsetHeight || 40;
        const below = r.bottom + 14 + h < window.innerHeight - 70;
        chip.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + "px";
        chip.style.top = (below ? r.bottom + 14 : Math.max(8, r.top - h - 14)) + "px";
      }, 380);
    });
    document.addEventListener("scroll", () => { if (chip && !chip.hidden) hideChip(); }, { capture: true, passive: true });
  }

  /* ---------- 닫기: 바깥 누르기·Esc·스크롤·크기 변경 ---------- */
  document.addEventListener("pointerdown", ev => {
    if (pop && !pop.hidden && !pop.contains(ev.target)) close();
  }, true);
  document.addEventListener("keydown", ev => { if (ev.key === "Escape") close(); });
  document.addEventListener("scroll", ev => {
    if (pop && !pop.hidden && !(ev.target instanceof Node && pop.contains(ev.target))) close();
  }, { capture: true, passive: true });
  window.addEventListener("resize", close, { passive: true });

  /* ---------- 공개 API ---------- */
  window.MocklabLookup = {
    lookup(word, x, y) {
      if (!G || !word || !/[A-Za-z]/.test(word)) return null;
      return show(String(word).trim(), x, y);
    },
    close,
    ready,
    resolve: (w) => (G ? resolve(w) : null),
    phrase: (t) => (G ? phrase(t) : null),
    lemmaCandidates,
    has,
    entry: (k) => (has(k) ? G[k] : null),
    keys: () => (G ? Object.keys(G) : []),
  };

  /* [kh-gloss] 한국어 용어 모드: 이 페이지에 [data-gloss-ko] 영역이나 한국어 덱(VOCA의 한국사 카드, html[data-vc-lang=ko])이 보이면 lookup-ko.js를 늦게 불러온다.
     영어 단어는 계속 이 파일이, 한글·한자 용어는 lookup-ko.js가 맡는다(서로 다른 글자만 잡으므로 겹치지 않음). */
  function needKo() {
    if (window.MocklabKo || document.getElementById("lk-ko-js") || !document.querySelector("[data-gloss-ko], html[data-vc-lang='ko']")) return;
    const s = document.createElement("script");
    s.id = "lk-ko-js"; s.async = true;
    s.src = SITE_ROOT + "assets/lookup-ko.js";
    s.dataset.root = ROOT_SEL;
    document.head.appendChild(s);
  }
  kick.then(needKo);
  document.addEventListener("pointerdown", needKo, { capture: true, passive: true });
  window.addEventListener("hashchange", () => setTimeout(needKo, 300));
  /* [/kh-gloss] */
  /* [eju-gloss] 일본어 사전 모드: 일본어 덱(VOCA의 EJU 카드, html[data-vc-lang=ja])이 보이면 lookup-ja.js(EJU 일본어 사전)를 늦게 불러온다 */
  function needJa() {
    if (window.MocklabJa || document.getElementById("lk-ja-js") || !document.querySelector("html[data-vc-lang='ja']")) return;
    const s = document.createElement("script");
    s.id = "lk-ja-js"; s.async = true;
    s.src = SITE_ROOT + "assets/lookup-ja.js";
    s.dataset.root = ROOT_SEL;
    document.head.appendChild(s);
  }
  kick.then(needJa);
  document.addEventListener("pointerdown", needJa, { capture: true, passive: true });
  window.addEventListener("hashchange", () => setTimeout(needJa, 300));
  /* [/eju-gloss] */
})();
