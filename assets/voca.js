/* VOCA — 여러 단어장(덱) · 플래시카드 · 퀴즈 · 미니게임 · 복습(라이트너 SRS)
 *
 * 덱:     data/decks/index.json {decks:[{id, title, short, kind, url, words, days, ...}]}
 *         기본 덱 teps = data/voca.json (TEPS 80일, 핵심 30 + 심화 30 + 실전 20 — stages), 나머지는 data/decks/<id>.json,
 *         내 단어장 my = localStorage의 S.my.items(사전 팝업·사전 페이지·카드에서 담음)로 만든다.
 *         덱 데이터: {cats, days:[{day, ids, label?}], words:[{id, cat, w, pos, ko, ex, ex_ko, tip?, syn?, lv, …덱별 필드}]}
 *         kind: teps · academic(coll·fam) · spoken(situation·response) · confusable(pair·diff) · phrasal(particle) · my
 * 기록:   localStorage "mocklab-voca-v1"  (모든 접근은 try/catch)
 *         TEPS 덱 기록은 예전 그대로 맨 위(days·srs·today), 다른 덱은 S.decks[id] = {days, srs, today}.
 *         XP·레벨·배지·연속 학습·게임 최고 기록은 덱 공통. S.deck = 마지막으로 연 덱. S.my = {rev, seq, items}
 * 경로:   #/  (마지막 덱) · #/day/3 · #/day/3/list · #/day/3/quiz · #/review · #/review/quiz · #/game/<게임>  ← TEPS 덱
 *         #/k/<덱>/…  ← 다른 덱 (같은 하위 경로)
 * 성장:   XP·레벨·배지·오늘의 챌린지 (S.xp / S.badges / S.chal) — 모든 학습·퀴즈·게임 행동에 XP
 * 테스트: window.__VOCA_SPEED_MS 스피드 퀴즈 시간 · __VOCA_RAIN_MS 단어 비 낙하 시간 · __VOCA_CHALLENGE 오늘의 챌린지 게임 고정
 */
(function () {
  "use strict";

  const KEY = "mocklab-voca-v1";
  const app = document.getElementById("vc-app");
  if (!app) return;

  /* ---------------------------------------------------------------- 공통 도구 */
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const pad2 = (n) => String(n).padStart(2, "0");
  const ymd = (d) => d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  const today = () => ymd(new Date());
  const addDays = (s, n) => { const [y, m, d] = s.split("-").map(Number); return ymd(new Date(y, m - 1, d + n)); };
  const fmtClock = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return Math.floor(s / 60) + ":" + pad2(s % 60); };
  const fmtSec = (ms) => (Math.max(0, ms) / 1000).toFixed(1);
  const firstKo = (ko) => String(ko).split(";")[0].trim();
  const num = (n) => Number(n).toLocaleString("ko-KR");

  const ICON = {
    spk: '<path d="M3.5 7.5v5h3l4 3.5v-12l-4 3.5z"/><path d="M13.5 7.2a3.6 3.6 0 0 1 0 5.6M15.8 4.8a7 7 0 0 1 0 10.4"/>',
    left: '<path d="M12.5 4.5 7 10l5.5 5.5"/>',
    right: '<path d="M7.5 4.5 13 10l-5.5 5.5"/>',
    arrow: '<path d="M4 10h12M11 5l5 5-5 5"/>',
    flip: '<path d="M4 8a6 6 0 0 1 10.5-3.2L16 6.5M16 3v3.5h-3.5M16 12a6 6 0 0 1-10.5 3.2L4 13.5M4 17v-3.5h3.5"/>',
    check: '<path d="m4.5 10.5 3.5 3.5 7.5-8"/>',
    x: '<path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/>',
    list: '<path d="M7 5.5h9M7 10h9M7 14.5h9"/><circle cx="3.8" cy="5.5" r=".9"/><circle cx="3.8" cy="10" r=".9"/><circle cx="3.8" cy="14.5" r=".9"/>',
    cards: '<rect x="3" y="5" width="11" height="12" rx="2"/><path d="M7 3h8a2 2 0 0 1 2 2v10"/>',
    search: '<circle cx="9" cy="9" r="5"/><path d="m13 13 4 4"/>',
    bolt: '<path d="M11 2.5 4.5 11h5l-1 6.5L15 9h-5z"/>',
    grid: '<rect x="3" y="3" width="6" height="6" rx="1.5"/><rect x="11" y="3" width="6" height="6" rx="1.5"/><rect x="3" y="11" width="6" height="6" rx="1.5"/><rect x="11" y="11" width="6" height="6" rx="1.5"/>',
    clock: '<circle cx="10" cy="10" r="7"/><path d="M10 6v4l2.5 2"/>',
    repeat: '<path d="M4 9V8a3 3 0 0 1 3-3h9l-2.5-2.5M16 11v1a3 3 0 0 1-3 3H4l2.5 2.5"/>',
    shuffle: '<path d="M3 6h3c4 0 4 8 8 8h3M3 14h3c1.6 0 2.5-1.3 3.3-2.8M17 6h-3c-1.6 0-2.5 1.3-3.3 2.8M15 4l2 2-2 2M15 12l2 2-2 2"/>',
    play: '<path d="M7 4.5v11l9-5.5z"/>',
    box: '<path d="M3 7l7-3.5L17 7v6.5L10 17l-7-3.5z"/><path d="M3 7l7 3.5L17 7M10 10.5V17"/>',
    flame: '<path d="M10 17.5c3.2 0 5.5-2.2 5.5-5.2 0-3.8-3.3-5.3-3.8-9.3-2.2 1.4-3.3 3.6-3.1 5.8-1-.5-1.7-1.5-1.8-2.6-1.4 1.4-2.3 3.3-2.3 5.6 0 3.3 2.3 5.7 5.5 5.7z"/>',
    star: '<path d="m10 3 2.1 4.4 4.8.6-3.5 3.3.9 4.7L10 13.7 5.7 16l.9-4.7L3.1 8l4.8-.6z"/>',
    pen: '<path d="M13.2 3.8l3 3L7.3 15.7l-3.8.8.8-3.8z"/><path d="M11.4 5.6l3 3"/>',
    rain: '<path d="M6.2 12.5a3.3 3.3 0 0 1-.3-6.6 4.4 4.4 0 0 1 8.5 1A2.8 2.8 0 0 1 14 12.5z"/><path d="M7 15l-.8 2M10.5 15l-.8 2M14 15l-.8 2"/>',
    memory: '<rect x="2.5" y="4" width="7" height="12" rx="1.6"/><rect x="10.5" y="4" width="7" height="12" rx="1.6"/><path d="M12.6 8.3a1.4 1.4 0 1 1 2 1.3c-.5.3-.6.6-.6 1.1M14 12.6v.1"/>',
    heart: '<path d="M10 16.3s-6.2-3.7-6.2-8.2A3.3 3.3 0 0 1 10 6.3a3.3 3.3 0 0 1 6.2 1.8c0 4.5-6.2 8.2-6.2 8.2z"/>',
    target: '<circle cx="10" cy="10" r="7"/><circle cx="10" cy="10" r="3.8"/><circle cx="10" cy="10" r=".8"/>',
    medal: '<circle cx="10" cy="12.2" r="4.6"/><path d="M6.8 3.3l2 4.6M13.2 3.3l-2 4.6M6.4 3.3h7.2"/><path d="m10 10.2.7 1.3 1.4.2-1 1 .2 1.4-1.3-.7-1.3.7.2-1.4-1-1 1.4-.2z"/>',
    pause: '<path d="M7.5 5v10M12.5 5v10"/>',
    bulb: '<path d="M7.6 14.3h4.8M8.4 16.8h3.2M10 3.2a4.9 4.9 0 0 0-2.9 8.8c.5.4.8 1.2.8 1.9h4.2c0-.7.3-1.5.8-1.9A4.9 4.9 0 0 0 10 3.2z"/>',
    eye: '<path d="M2.5 10s2.8-5 7.5-5 7.5 5 7.5 5-2.8 5-7.5 5-7.5-5-7.5-5z"/><circle cx="10" cy="10" r="2.2"/>'
  };
  const ic = (n, cls) => `<svg class="vc-ic${cls ? " " + cls : ""}" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[n]}</svg>`;

  function ring(p, size, sw, inner, cls) {
    const r = (size - sw) / 2, c = 2 * Math.PI * r, v = Math.max(0, Math.min(1, p || 0));
    return `<div class="vc-ring ${cls || ""}" style="--sz:${size}px"><svg viewBox="0 0 ${size} ${size}" aria-hidden="true">` +
      `<circle class="trk" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${sw}"/>` +
      `<circle class="val" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${sw}" stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${c.toFixed(2)}" data-off="${(c * (1 - v)).toFixed(2)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>` +
      `</svg><div class="vc-ring-in">${inner || ""}</div></div>`;
  }
  function animateRings(root) {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      (root || app).querySelectorAll(".vc-ring .val[data-off]").forEach((c) => c.setAttribute("stroke-dashoffset", c.dataset.off));
    }));
  }

  /* ---------------------------------------------------------------- 표제어 찾기 (예문 빈칸·강조용)
     활용형(broke, ran, slipped)·대명사 자리(one's → my)·사이에 낀 말(pick you up)까지 찾는다. */
  const IRR = {
    be: ["am", "is", "are", "was", "were", "been", "being", "'m", "'s", "'re"],
    have: ["has", "had", "having", "'ve"], do: ["does", "did", "done", "doing"], go: ["goes", "went", "gone", "going"],
    break: ["broke", "broken"], run: ["ran", "running"], get: ["got", "gotten", "getting"], take: ["took", "taken"],
    make: ["made"], lose: ["lost"], meet: ["met"], come: ["came"], give: ["gave", "given"], see: ["saw", "seen"],
    keep: ["kept"], hold: ["held"], bring: ["brought"], buy: ["bought"], catch: ["caught"], fall: ["fell", "fallen"],
    feel: ["felt"], find: ["found"], leave: ["left"], pay: ["paid"], say: ["said"], sell: ["sold"], send: ["sent"],
    stand: ["stood"], tell: ["told"], think: ["thought"], throw: ["threw", "thrown"], wear: ["wore", "worn"],
    win: ["won"], write: ["wrote", "written"], speak: ["spoke", "spoken"], drive: ["drove", "driven"], eat: ["ate", "eaten"],
    fight: ["fought"], grow: ["grew", "grown"], hang: ["hung"], know: ["knew", "known"], lay: ["laid"], lead: ["led"],
    lie: ["lay", "lain", "lying"], light: ["lit"], mean: ["meant"], ride: ["rode", "ridden"], rise: ["rose", "risen"],
    seek: ["sought"], shake: ["shook", "shaken"], shoot: ["shot"], sit: ["sat"], sleep: ["slept"], spend: ["spent"],
    stick: ["stuck"], strike: ["struck"], swear: ["swore", "sworn"], sweep: ["swept"], teach: ["taught"], tear: ["tore", "torn"],
    wake: ["woke", "woken"], bear: ["bore", "borne", "born"], become: ["became"], begin: ["began", "begun"], bend: ["bent"],
    bite: ["bit", "bitten"], blow: ["blew", "blown"], build: ["built"], deal: ["dealt"], draw: ["drew", "drawn"], dig: ["dug"],
    forget: ["forgot", "forgotten"], freeze: ["froze", "frozen"], hide: ["hid", "hidden"], lend: ["lent"], fly: ["flew", "flown"],
    overcome: ["overcame"], undergo: ["underwent", "undergone"], withdraw: ["withdrew", "withdrawn"], arise: ["arose", "arisen"],
    feed: ["fed"], flee: ["fled"], forgive: ["forgave", "forgiven"], hear: ["heard"], sink: ["sank", "sunk"], sing: ["sang", "sung"],
    spin: ["spun"], steal: ["stole", "stolen"], swim: ["swam", "swum"], choose: ["chose", "chosen"], shrink: ["shrank", "shrunk"],
    wind: ["wound"], weave: ["wove", "woven"], tread: ["trod", "trodden"], foresee: ["foresaw", "foreseen"], bid: ["bade"],
    mistake: ["mistook", "mistaken"], oversee: ["oversaw", "overseen"], overtake: ["overtook", "overtaken"], uphold: ["upheld"],
    withhold: ["withheld"], undertake: ["undertook", "undertaken"], understand: ["understood"], misunderstand: ["misunderstood"],
    outgrow: ["outgrew", "outgrown"], spring: ["sprang", "sprung"], sting: ["stung"], swing: ["swung"], cling: ["clung"],
    slide: ["slid"], strive: ["strove", "striven"], dwell: ["dwelt"], burn: ["burnt"], spell: ["spelt"], leap: ["leapt"]
  };
  const POSS = "(?:my|your|his|her|its|our|their|one's|[a-z]+'s)";
  const OPTIONAL = new Set(["be", "a", "an", "the", "one's", "someone's", "somebody's", "someone", "somebody", "oneself", "their", "his", "her", "my", "your", "our"]);
  const ART = new Set(["a", "an", "the"]);
  const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  function tokPat(t) {
    if (t === "one's" || t === "someone's" || t === "somebody's" || /^(my|your|his|her|their|our)$/.test(t)) return POSS;
    if (t === "oneself") return "(?:myself|yourself|himself|herself|itself|ourselves|yourselves|themselves|oneself)";
    if (t === "it's") return "(?:it's|it is|is)";
    if (t === "someone" || t === "somebody" || t === "something") return "(?:[a-z'-]+(?:\\s+[a-z'-]+)?)";
    if (t === "a" || t === "an") return "(?:an?|the|this|that|my|your|his|her|its|our|their)";
    const forms = new Set([reEsc(t)]);
    if (/^[a-z]+$/.test(t) && t.length > 1) {
      const e = reEsc(t);
      forms.add(e + "(?:s|es|ed|d|ing|er|est|ly)");
      if (/e$/.test(t)) forms.add(reEsc(t.slice(0, -1)) + "(?:ing|ed|er|est|ion)");
      if (/[^aeiou]y$/.test(t)) forms.add(reEsc(t.slice(0, -1)) + "(?:ies|ied|ier|iest|ily)");
      if (/[aeiou][bdgklmnprt]$/.test(t)) forms.add(e + t.slice(-1) + "(?:ed|ing|er)");
      if (/ic$/.test(t)) forms.add(e + "(?:ally|ked|king)");
      if (/le$/.test(t)) forms.add(reEsc(t.slice(0, -1)) + "y");
      (IRR[t] || []).forEach((f) => forms.add(reEsc(f)));
      if (!IRR[t]) for (const k in IRR) {
        if (k.length >= 3 && t.length > k.length + 1 && t.endsWith(k)) IRR[k].forEach((f) => /^[a-z]/.test(f) && forms.add(reEsc(t.slice(0, -k.length) + f)));
      }
    }
    return "(?:" + [...forms].join("|") + ")";
  }
  const reCache = new Map();
  function buildRe(toks, g) {
    const key = toks.join(" ") + "|" + g;
    if (reCache.has(key)) return reCache.get(key);
    const gap = g ? "(?:\\s+[\\w'-]+,?){0," + g + "}\\s+" : "\\s+";
    let src = "";
    toks.forEach((t, i) => {
      const p = tokPat(t);
      if (i === 0) { src += ART.has(t) ? "(?:" + p + "\\s+)?" : p; return; }
      src += (i === 1 && ART.has(toks[0]) ? "" : gap) + p;
    });
    const re = new RegExp("(?<![\\w'])" + src + "(?![\\w])", "i");
    reCache.set(key, re);
    return re;
  }
  /** 예문 ex에서 표제어 w가 쓰인 구간 [start, end) — 못 찾으면 null */
  function findSpan(w, ex) {
    const norm = ex.replace(/[’‘]/g, "'");
    const toks = w.toLowerCase().replace(/[’‘]/g, "'").split(/\s+/).filter(Boolean);
    const tries = [toks];
    if (toks[0] === "be") tries.push(toks.slice(1));
    const core = toks.filter((t) => !OPTIONAL.has(t));
    if (core.length && core.length < toks.length) tries.push(core);
    for (const tk of tries) {
      if (!tk.length) continue;
      for (let g = 0; g <= 3; g++) {
        const m = buildRe(tk, g).exec(norm);
        if (m) return [m.index, m.index + m[0].length];
      }
    }
    return null;
  }
  const spanCache = new Map();
  const spanOf = (w) => { if (!spanCache.has(w.id)) spanCache.set(w.id, w.ex ? findSpan(w.w, w.ex) : null); return spanCache.get(w.id); }; // [kh-deck] ex 없는 항목
  function exHTML(w, mode) { // mode: "mark" 강조 | "blank" 빈칸 | "fill" 빈칸 자리에 정답
    const sp = spanOf(w);
    if (!sp) return esc(w.ex);
    const a = esc(w.ex.slice(0, sp[0])), m = esc(w.ex.slice(sp[0], sp[1])), b = esc(w.ex.slice(sp[1]));
    if (mode === "blank") return `${a}<span class="vc-blank" aria-label="빈칸"></span>${b}`;
    return `${a}<mark class="vc-mark${mode === "fill" ? " fill" : ""}">${m}</mark>${b}`;
  }

  /* ---------------------------------------------------------------- 발음 (브라우저 TTS) */
  const TTS = { ok: typeof window.speechSynthesis !== "undefined" && typeof window.SpeechSynthesisUtterance !== "undefined", voice: null, voices: 0 };
  function pickVoice() {
    try {
      const vs = window.speechSynthesis.getVoices() || [];
      TTS.voices = vs.length;
      const us = vs.filter((v) => /^en[-_]US/i.test(v.lang));
      TTS.voice = us.find((v) => /natural|google|samantha|aria|jenny|guy/i.test(v.name)) || us[0] || vs.find((v) => /^en/i.test(v.lang)) || null;
      const ja = vs.filter((v) => /^ja[-_]JP/i.test(v.lang) || /^ja$/i.test(v.lang));   // [eju-deck] 일본어 덱 발음
      TTS.ja = ja.find((v) => /natural|google|nanami|kyoko|haruka|ayumi/i.test(v.name)) || ja[0] || null;
    } catch (e) { TTS.voice = null; }
  }
  if (TTS.ok) {
    pickVoice();
    try { window.speechSynthesis.addEventListener("voiceschanged", pickVoice); } catch (e) { try { window.speechSynthesis.onvoiceschanged = pickVoice; } catch (e2) {} }
  }
  const canListen = () => TTS.ok && TTS.voices > 0 && !KO; // [kh-deck]
  function speak(text, btn, rate) {
    if (!TTS.ok) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = JA ? "ja-JP" : "en-US"; u.rate = rate || (JA ? 0.95 : 0.92);   // [eju-deck]
      if (JA) { if (TTS.ja) u.voice = TTS.ja; } else if (TTS.voice) u.voice = TTS.voice;
      if (btn) {
        app.querySelectorAll(".is-playing").forEach((b) => b.classList.remove("is-playing"));
        btn.classList.add("is-playing");
        u.onend = u.onerror = () => btn.classList.remove("is-playing");
      }
      window.speechSynthesis.speak(u);
    } catch (e) {}
  }
  const spkBtn = (text, label, cls) => TTS.ok && (!KO || (JA && TTS.ja)) // [kh-deck] 한국어 덱은 발음 단추 없음 · [eju-deck] 일본어 덱은 ja-JP 음성이 있을 때만
    ? `<button type="button" class="vc-spk${cls ? " " + cls : ""}" data-say="${esc(text)}" aria-label="${esc(label)}" title="${esc(label)}">${ic("spk")}</button>` : "";

  /* ---------------------------------------------------------------- 저장 */
  const fresh = () => ({
    v: 1, settings: { target: null }, streak: { last: null, count: 0 }, days: {}, srs: {},
    games: { speedBest: 0, matchBest: null, spellBest: 0, rainBest: 0, memoryBest: null, survivalBest: 0, survivalStreak: 0, pairBest: 0, replyBest: 0, plays: {} },
    history: [], today: { date: null, ids: [] }, active: [],
    xp: 0, xpDay: { date: null, n: 0 }, badges: {}, chal: { date: null, done: false, count: 0 },
    deck: "teps", decks: {}, my: { rev: 0, seq: 0, items: [] }
  });
  const freshDeck = () => ({ days: {}, srs: {}, today: { date: null, ids: [] } });
  function normDays(days) {
    for (const d in days) {
      const r = days[d];
      if (!r || typeof r !== "object") { delete days[d]; continue; }
      if (!Array.isArray(r.seen)) r.seen = [];
      if (!Array.isArray(r.known)) r.known = [];
      if (typeof r.quizBest !== "number") r.quizBest = null;
    }
  }
  function normDeck(x) {
    if (!x || typeof x !== "object" || Array.isArray(x)) return freshDeck();
    if (!x.days || typeof x.days !== "object" || Array.isArray(x.days)) x.days = {};
    if (!x.srs || typeof x.srs !== "object" || Array.isArray(x.srs)) x.srs = {};
    if (!x.today || !Array.isArray(x.today.ids)) x.today = { date: null, ids: [] };
    normDays(x.days);
    return x;
  }
  function normMy(m) {
    if (!m || typeof m !== "object" || !Array.isArray(m.items)) return { rev: 0, seq: 0, items: [] };
    m.items = m.items.filter((x) => x && typeof x.w === "string" && x.w && typeof x.ko === "string" && Number.isInteger(x.id));
    m.seq = Math.max(m.seq || 0, ...m.items.map((x) => x.id + 1), 0);
    if (typeof m.rev !== "number") m.rev = 0;
    return m;
  }
  function normalize(s) {
    const f = fresh();
    if (!s || typeof s !== "object" || Array.isArray(s)) return f;
    const hadXp = typeof s.xp === "number";
    for (const k in f) {
      const a = s[k], b = f[k];
      if (a == null || typeof a !== typeof b || Array.isArray(a) !== Array.isArray(b)) s[k] = b;
    }
    if (![20, 40, 60].includes(s.settings.target)) s.settings.target = null;
    if (!Array.isArray(s.today.ids)) s.today = f.today;
    const g = s.games;
    ["games", "xpDay", "chal"].forEach((k) => { for (const f2 in f[k]) if (!(f2 in s[k])) s[k][f2] = f[k][f2]; });
    ["speedBest", "spellBest", "rainBest", "survivalBest", "survivalStreak", "pairBest", "replyBest"].forEach((k) => { if (typeof g[k] !== "number" || !isFinite(g[k])) g[k] = 0; });
    if (g.matchBest != null && typeof g.matchBest !== "number") g.matchBest = null;
    if (g.memoryBest != null && !(g.memoryBest && typeof g.memoryBest.moves === "number" && typeof g.memoryBest.ms === "number")) g.memoryBest = null;
    if (!g.plays || typeof g.plays !== "object" || Array.isArray(g.plays)) g.plays = {};
    if (!isFinite(s.xp) || s.xp < 0) s.xp = 0;
    if (typeof s.xpDay.n !== "number") s.xpDay = f.xpDay;
    if (typeof s.chal.count !== "number") s.chal.count = 0;
    normDays(s.days);
    for (const id in s.decks) s.decks[id] = normDeck(s.decks[id]);
    s.my = normMy(s.my);
    if (typeof s.deck !== "string" || !/^[a-z0-9-]{1,40}$/.test(s.deck)) s.deck = "teps";
    // 예전 기록에서 옮겨 온 사용자: 지금까지 한 학습만큼 XP를 채워 준다
    if (!hadXp) {
      const seen = Object.values(s.days).reduce((a, r) => a + r.seen.length, 0);
      s.xp = seen * 2 + s.history.length * 12;
    }
    return s;
  }
  function load() { try { return normalize(JSON.parse(localStorage.getItem(KEY))); } catch (e) { return fresh(); } }
  /* 내 단어장은 사전 팝업(lookup.js)이 같은 키에 직접 쓴다 → 저장 전에 더 새 my(rev가 큰 것)가 있으면 그것을 따른다 */
  function adoptStoredMy() {
    try {
      const st = JSON.parse(localStorage.getItem(KEY));
      if (st && st.my && typeof st.my.rev === "number" && st.my.rev > (S.my.rev || 0)) { S.my = normMy(st.my); return true; }
    } catch (e) {}
    return false;
  }
  function save() {
    adoptStoredMy();
    if (D) checkBadges();
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {}
  }
  let S = load();
  /* 지금 덱의 기록: TEPS는 S 자체(예전 키 그대로), 다른 덱은 S.decks[id] */
  let DECK = "teps", DS = S;
  function deckStore(id) {
    if (id === "teps") return S;
    if (!S.decks[id]) S.decks[id] = freshDeck();
    return S.decks[id];
  }
  const H = (p) => (DECK === "teps" ? "#/" + (p || "") : "#/k/" + DECK + (p ? "/" + p : ""));

  /* ---------------------------------------------------------------- 데이터 */
  let D = null, WORDS = [], NDAYS = 0, KIND = "teps", PLAY_EXTRA = {};

  /* [kh-deck] 한국어 전용 덱(kind "history" 또는 lang "ko", 예: 한국사): 발음·듣기·예문 빈칸·영어 타이핑 게임(철자·단어 비)·내 단어장 담기 없음.
     퀴즈는 설명 고르기·항목 고르기·시기 고르기(year), 화면 문구의 '단어'는 '카드'/'개'로. 영어 덱 동작은 그대로. */
  let KO = false;
  /* [eju-deck] 일본어 카드 덱(kind "japanese"·lang "ja", 예: EJU): 한국어 덱 모드(KO)를 바탕으로 읽기(r)·일본어 예문·ja-JP 발음,
     퀴즈는 뜻 고르기·표현 고르기·읽기 고르기(reading) */
  let JA = false;
  const JA_TYPE_LABEL = { meaning: "뜻 고르기", word: "표현 고르기", reading: "읽기 고르기" };
  /* [/eju-deck] */
  const KO_GAMES = ["speed", "match", "memory", "survival"];
  const KO_TYPE_LABEL = { meaning: "설명 고르기", word: "항목 고르기", year: "시기 고르기", photo: "사진 보고 시대 고르기" /* [kh-img] */ };
  const typeLabel = (t) => (JA && JA_TYPE_LABEL[t]) || (KO && KO_TYPE_LABEL[t]) || TYPE_LABEL[t] || "";   // [eju-deck] JA
  const KO_GAME = {
    speed: { desc: "항목 이름을 보고 알맞은 설명을 고르세요. 3번 연속으로 맞힐 때마다 배수가 올라가요(최대 ×4). 틀리면 배수가 처음으로.", card: "항목을 보고 설명을 빠르게. 연속으로 맞히면 점수가 2배, 3배로." },
    match: { desc: "항목 카드 6장과 설명 카드 6장을 짝지어요. 하나씩 눌러서 맞추면 사라져요. 틀리면 2초가 더해져요.", card: "항목 6개와 설명 6개를 짝지어요. 최단 기록에 도전!" },
    memory: { desc: "뒤집힌 카드 12장 속에서 항목과 설명의 짝을 찾아요. 두 장씩 뒤집고, 적은 횟수로 끝낼수록 좋은 기록이에요.", card: "카드 12장을 두 장씩 뒤집어 항목과 설명의 짝 찾기." },
    survival: { desc: "하트 3개로 끝없이 이어지는 4지선다. 설명·항목·시기를 번갈아 묻고, 맞힐수록 어려운 항목이 나와요.", card: "하트 3개로 버티는 무한 4지선다. 갈수록 어려워져요." }
  };
  const gameTxt = (k, f) => (KO && KO_GAME[k] ? KO_GAME[k][f] : GAMES[k][f]);
  /** 화면 문구: 'N단어' → 'N개', '단어' → '카드' (단어장·덱 고르기 줄은 그대로) */
  const koText = (h) => (KO ? String(h).replace(/(<nav class="vc-decks"[\s\S]*?<\/nav>)|(\d[\d,]*)\s?단어(?!장)|단어(?!장)/g, (m, nav, n) => nav || (n ? n + "개" : "카드")) : h);
  const yearNum = (y) => { const m = /\d{2,4}/.exec(y || ""); return m ? +m[0] : null; };
  const yearOK = () => new Set(WORDS.filter((w) => w.year).map((w) => w.year)).size >= 4;
  /** 시기 보기: 같은 구분(인물이면 인물)·가까운 연도·같은 시대를 우선, 같은 표기는 하나만 */
  function yearDistractors(id, k) {
    const w = BY.get(id), y0 = yearNum(w.year), used = new Set([w.year]), sc = [], out = [];
    for (const x of WORDS) {
      if (x.id === id || !x.year) continue;
      const y = yearNum(x.year);
      let s = Math.random() * 2;
      if (x.pos === w.pos) s += 2;
      if (x.cat === w.cat) s += 1.5;
      if (y0 != null && y != null) s += Math.max(0, 6 - Math.abs(y - y0) / 60);
      sc.push([s, x]);
    }
    sc.sort((a, b) => b[0] - a[0]);
    for (const [, x] of sc) { if (used.has(x.year)) continue; used.add(x.year); out.push(x.id); if (out.length >= k) break; }
    return out;
  }
  function koPrompt(type, w, meta) {
    if (JA) {   // [eju-deck]
      if (type === "word") return `<p class="vc-ask">이 뜻에 맞는 표현은?</p><div class="vc-qko">${esc(w.ko)}</div>${meta ? `<div class="vc-meta">${catTag(w.cat)}${posChip(w.pos)}</div>` : ""}`;
      return `<p class="vc-ask">${type === "reading" ? "이 표현의 읽기는?" : "이 표현의 뜻은?"}</p><div class="vc-qword"><span class="w" lang="ja">${esc(w.w)}</span>${type === "meaning" && w.r && w.r !== w.w ? `<small class="vc-ruby" lang="ja">${esc(w.r)}</small>` : ""}</div>${meta ? wordMeta(w) : ""}`;
    }
    if (type === "word") return `<p class="vc-ask">이 설명에 맞는 항목은?</p><div class="vc-qko">${esc(w.ko)}</div>${meta ? `<div class="vc-meta">${catTag(w.cat)}${posChip(w.pos)}</div>` : ""}`;
    if (type === "photo" && w.img) return `<p class="vc-ask">사진 속 문화유산이 만들어진 시대는?</p>${khPhoto(w, { blind: true })}`; // [kh-img]
    const ask = type === "year" ? (w.pos === "인물" ? "이 인물이 활동한 시기는?" : "이 항목의 시기(연도)는?") : "이 항목의 설명은?";
    return `<p class="vc-ask">${ask}</p><div class="vc-qword"><span class="w">${esc(w.w)}</span></div>${meta ? wordMeta(w) : ""}`;
  }
  /* [/kh-deck] */
  /* [kh-img] 문화유산 카드 사진(img: {f 사이트 맨 위 기준 경로, w, h, alt, ab 이름 없는 대체 글, cr 출처 한 줄, u 원 출처 페이지}) — tools/kh_images.py가 덱 빌드 때 붙인다.
     카드 앞면 사진, ‘사진 보고 시대 고르기’ 퀴즈(photo: 보기는 시대 4개), 출처 줄. 누르면 크게 보기(app.js [img-zoom]) */
  const SITE_ROOT = (window.MocklabApp && window.MocklabApp.root) || (((document.querySelector('script[src*="assets/voca.js"]') || {}).src || "").replace(/assets\/voca\.js.*$/, "") || "../");
  function khPhoto(w, o) {
    const im = w.img; if (!im) return "";
    const blind = o && o.blind;
    return `<figure class="vc-ph${blind ? " blind" : ""}"><img src="${esc(SITE_ROOT + im.f)}" alt="${esc(blind ? im.ab || "문화유산 사진" : im.alt || w.w)}"${im.w ? ` width="${+im.w}" height="${+im.h}"` : ""} loading="lazy" decoding="async" data-zoom tabindex="0" title="눌러서 크게 보기" data-credit="${esc(im.cr || "")}"${blind ? "" : ` data-href="${esc(im.u || "")}" data-cap="${esc(w.w)}"`}></figure>`;
  }
  const khCredit = (w) => (w.img ? `<p class="vc-phcr">${esc(w.img.cr || "")}${w.img.u ? ` · <a href="${esc(w.img.u)}" target="_blank" rel="noopener">원 출처</a>` : ""} · <a href="${esc(SITE_ROOT)}kh/credits.html">이미지 출처 전체</a></p>` : "");
  /** 사진 퀴즈 보기: 정답 카드 + 다른 시대 카드 3장(이웃 시대 먼저) — 보기 글은 시대 이름 */
  function eraDistractors(id) {
    const w = BY.get(id), n = (D && D.cats || []).length, out = [], used = new Set([w.cat]);
    const order = Array.from({ length: n }, (_, c) => c).filter((c) => c !== w.cat).sort((a, b) => Math.abs(a - w.cat) - Math.abs(b - w.cat) + (Math.random() - 0.5) * 2.5);
    for (const c of order) { const x = WORDS.find((y) => y.cat === c); if (x && !used.has(c)) { used.add(c); out.push(x.id); } if (out.length >= 3) break; }
    return out;
  }
  /* [/kh-img] */
  const BY = new Map(), DAY_OF = new Map(), PAIR = new Map();
  const CAT_VAR = ["--lab-sec-l", "--lab-sec-v", "--lab-sec-r", "--lab-sec-g"];
  const catColor = (c) => `var(${CAT_VAR[c % 4]})`;
  const catName = (c) => (D && D.cats[c]) || "";
  const catShort = (c) => (KIND === "phrasal" || KO /* [kh-deck] 시대 이름 그대로 */ ? catName(c) : catName(c).split("·")[0]);
  const dayIds = (d) => (D.days[d - 1] ? D.days[d - 1].ids.filter((id) => BY.has(id)) : []);
  const dayLabel = (d) => (D.days[d - 1] && D.days[d - 1].label) || "";
  /* 학습 구간(핵심·심화·실전): voca.json stages, 없으면 core_days로 핵심·심화 두 구간 */
  function stageList() {
    if (Array.isArray(D.stages) && D.stages.length) return D.stages.filter((x) => x.from <= NDAYS).map((x) => ({ ...x, to: Math.min(x.to, NDAYS) }));
    const C = D.core_days || NDAYS;
    return C < NDAYS ? [{ name: "핵심", from: 1, to: C, desc: "여러 단어집에 공통으로 나오는 빈출어" }, { name: "심화", from: C + 1, to: NDAYS, desc: "고득점용 고급 어휘" }] : [{ name: "", from: 1, to: NDAYS }];
  }
  const stageOfDay = (d) => stageList().find((x) => d >= x.from && d <= x.to) || null;

  /* ---------------------------------------------------------------- 덱 목록·불러오기 */
  const MY_PER_DAY = 20;
  let DECKS = [{ id: "teps", title: "TEPS VOCA 80일", short: "TEPS 80일", kind: "teps", url: "voca.json" }];
  const deckMeta = (id) => DECKS.find((x) => x.id === id) || (id === "my" ? MY_META : null) || (id === "kh-my" ? KHMY_META : null); // [kh-my]
  const MY_META = { id: "my", title: "내 단어장", short: "내 단어장", kind: "my",
    description: "사전·문제 화면에서 우클릭(길게 누르기)해 담은 단어와, 카드에서 ‘내 단어장’에 담은 단어를 모아 같은 방식으로 외워요." };
  /* [kh-my] 내 한국사 카드: 한국사 용어 사전(팝업·kh/dict.html)의 ‘+ 카드에 추가’로 담은 용어 — localStorage "mocklab-khdeck-v1" (lookup-ko.js가 씀) */
  const KHMY_KEY = "mocklab-khdeck-v1", KH_ERAS = ["선사·고대", "고려", "조선 전기", "조선 후기", "근대", "일제강점기", "현대"];
  function khMyItems() { try { const v = JSON.parse(localStorage.getItem(KHMY_KEY)); return v && Array.isArray(v.items) ? v.items.filter((x) => x && x.w) : []; } catch (e) { return []; } }
  const KHMY_META = { id: "kh-my", title: "내 한국사 카드", short: "내 한국사 카드", kind: "history", lang: "ko", exams: ["kh"],
    description: "한국사 용어 사전과 한국사 화면의 용어 팝업에서 ‘+ 카드에 추가’로 담은 용어를 시대·연도와 함께 카드·퀴즈로 외워요.",
    get words() { return khMyItems().length; }, get days() { return Math.ceil(khMyItems().length / MY_PER_DAY); } };
  function khMyDeckData() {
    const words = khMyItems().map((x, k) => ({ id: typeof x.id === "number" ? x.id : k, cat: Math.max(0, KH_ERAS.indexOf(x.cat)), w: x.w, pos: x.pos || "",
      ko: x.ko || "", year: x.year || "", lv: 2, tip: x.tip || "" }));
    const days = [];
    for (let k = 0; k < words.length; k += MY_PER_DAY) days.push({ day: days.length + 1, ids: words.slice(k, k + MY_PER_DAY).map((w) => w.id) });
    return { id: "kh-my", kind: "history", lang: "ko", cats: KH_ERAS, days, words };
  }
  /* [/kh-my] */
  const deckCache = new Map();
  function myDeckData() {
    const items = S.my.items;
    const words = items.map((x) => ({ id: x.id, cat: 0, w: x.w, pos: x.pos || "", ko: x.ko, ex: x.ex || "", ex_ko: x.ex_ko || "",
      lv: x.lv || 2, tip: x.form || "", src: x.src || "" }));
    const days = [];
    for (let k = 0; k < words.length; k += MY_PER_DAY) days.push({ day: days.length + 1, ids: words.slice(k, k + MY_PER_DAY).map((w) => w.id) });
    return { id: "my", kind: "my", cats: ["내 단어"], days, words };
  }
  async function fetchDeck(id) {
    if (id === "my") return myDeckData();
    if (id === "kh-my") return khMyDeckData(); // [kh-my]
    if (deckCache.has(id)) return deckCache.get(id);
    const m = deckMeta(id);
    if (!m) throw new Error("no deck " + id);
    const r = await fetch(id === "teps" ? "data/voca.json" : "data/" + m.url, { cache: "no-cache" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const d = await r.json();
    if (!d || !Array.isArray(d.words) || !Array.isArray(d.days)) throw new Error("bad data");
    deckCache.set(id, d);
    return d;
  }
  function useDeck(id, data) {
    D = data; DECK = id; KIND = id === "teps" ? "teps" : (data.kind || "general");
    KO = KIND === "history" || data.lang === "ko"; // [kh-deck]
    JA = KIND === "japanese" || data.lang === "ja"; if (JA) KO = true; // [eju-deck] 일본어 덱은 한국어 덱 모드 위에
    if (KO) document.documentElement.dataset.vcLang = JA ? "ja" : "ko"; else delete document.documentElement.dataset.vcLang; // [kh-deck] [eju-deck]
    DS = deckStore(id);
    WORDS = D.words;
    BY.clear(); DAY_OF.clear(); PAIR.clear(); spanCache.clear();
    WORDS.forEach((w) => { BY.set(w.id, w); if (w.pair) { if (!PAIR.has(w.pair)) PAIR.set(w.pair, []); PAIR.get(w.pair).push(w.id); } });
    D.days.forEach((d, k) => d.ids.forEach((id2) => DAY_OF.set(id2, k + 1)));
    NDAYS = D.days.length;
    if (S.deck !== id) { S.deck = id; try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
    heroUpdate();
  }
  const isMy = () => DECK === "my";
  const deckTitle = () => (deckMeta(DECK) || {}).title || "VOCA";
  const deckShort = () => (DECK === "teps" ? "TEPS VOCA" : (deckMeta(DECK) || {}).short || "VOCA");
  /* 페이지 머리(정적 HTML, 기본은 TEPS 문구)를 지금 덱에 맞춘다 */
  const HERO0 = {};
  function heroUpdate() {
    const m = deckMeta(DECK) || {};
    const set = (k, v) => document.querySelectorAll(`[data-vc-hero="${k}"]`).forEach((el) => {
      if (!(k in HERO0)) HERO0[k] = el.innerHTML;
      if (v == null) el.innerHTML = HERO0[k]; else el.textContent = v;
    });
    const teps = DECK === "teps";
    set("eyebrow", teps ? null : isMy() ? "단어장 · 내가 모은 단어" : "단어장 · " + (m.exams || []).map((x) => ({ teps: "TEPS", hanyang: "대학원 영어", kh: "한국사능력검정" /* [kh-deck] */, ejuja: "EJU 日本語" /* [eju-deck] */, jlptn2: "JLPT N2", jlptn1: "JLPT N1" /* [jlpt-deck] */ })[x] || x).join(" · "));
    set("title", teps ? null : m.title || "");
    set("lede", teps ? null : m.description || "");
    const w0 = D.days[0] && BY.get(D.days[0].ids[0]);
    set("cardw", teps || !w0 ? null : w0.w);
    set("cardk", teps || !w0 ? null : isMy() ? "내 단어장" : catName(w0.cat) || m.short || "");
    document.querySelectorAll("[data-vc-n]").forEach((el) => {
      const k = el.dataset.vcN;
      el.textContent = k === "words" ? num(WORDS.length) : k === "days" ? NDAYS : k === "perday" ? Math.round(WORDS.length / Math.max(1, NDAYS))
        : k === "games" ? deckGameKeys().length : k === "qtypes" ? quizKinds().length : el.textContent;
    });
    // [kh-deck] 머리 통계의 '단어' 칸 이름
    document.querySelectorAll('[data-vc-n="words"]').forEach((el) => { const dt = el.previousElementSibling; if (dt && dt.tagName === "DT") dt.textContent = KO ? "카드" : "단어"; });
    document.documentElement.dataset.vcDeck = DECK;
  }

  /* ---------------------------------------------------------------- 학습 기록 */
  const dayRec = (d) => DS.days[d] || (DS.days[d] = { seen: [], known: [], quizBest: null });
  function markActive() {
    const t = today();
    if (S.streak.last !== t) {
      S.streak.count = S.streak.last === addDays(t, -1) ? (S.streak.count || 0) + 1 : 1;
      S.streak.last = t;
    }
    if (!S.active.includes(t)) { S.active.push(t); S.active = S.active.slice(-60); }
  }
  const streakNow = () => { const t = today(); return S.streak.last === t || S.streak.last === addDays(t, -1) ? S.streak.count : 0; };
  function noteSeen(id) {
    markActive();
    const t = today();
    if (DS.today.date !== t) DS.today = { date: t, ids: [] };
    if (!DS.today.ids.includes(id)) { DS.today.ids.push(id); gainXP(1); }
    const d = DAY_OF.get(id);
    if (d) { const r = dayRec(d); if (!r.seen.includes(id)) r.seen.push(id); }
  }
  const todayCount = () => (DS.today.date === today() ? DS.today.ids.length : 0);
  function dayStatus(d) {
    const r = DS.days[d], n = dayIds(d).length;
    if (!r || (!r.seen.length && r.quizBest == null)) return "new";
    const seen = r.seen.filter((id) => DAY_OF.get(id) === d).length;
    if (seen >= n && r.quizBest != null && r.quizBest >= 90) return "mastered";
    if (seen >= n) return "done";
    return "doing";
  }
  function currentDay() {
    for (let d = 1; d <= NDAYS; d++) { const s = dayStatus(d); if (s === "new" || s === "doing") return d; }
    for (let d = 1; d <= NDAYS; d++) if (dayStatus(d) !== "mastered") return d;
    return NDAYS;
  }
  const isKnown = (id) => { const d = DAY_OF.get(id); return !!(d && DS.days[d] && DS.days[d].known.includes(id)); };

  /* 라이트너 상자 1–5, 간격 0·1·3·7·14일 */
  const INTERVAL = [0, 0, 1, 3, 7, 14];
  function srsPut(id, box) { DS.srs[id] = { box, due: addDays(today(), INTERVAL[box]) }; }
  const srsWrong = (id) => srsPut(id, 1);
  function srsUp(id) { const e = DS.srs[id]; srsPut(id, Math.min(5, (e ? e.box : 2) + 1)); }
  function srsKnown(id) {
    const e = DS.srs[id];
    if (!e) srsPut(id, 3);                    // 처음 보고 바로 안다 → 3일 뒤 확인
    else if (e.due <= today()) srsUp(id);     // 복습할 때가 된 단어만 한 칸 올린다
  }
  const dueIds = () => { const t = today(); return Object.keys(DS.srs).map(Number).filter((id) => BY.has(id) && DS.srs[id].due <= t); };
  const masteredCount = () => Object.keys(DS.srs).filter((id) => BY.has(+id) && DS.srs[id].box >= 4).length;
  const boxCounts = () => { const c = [0, 0, 0, 0, 0, 0]; for (const id in DS.srs) if (BY.has(+id)) c[DS.srs[id].box]++; return c; };
  function addHistory(type, score, extra) {
    S.history.push(Object.assign({ at: Date.now(), type, score }, extra || {}));
    if (S.history.length > 300) S.history = S.history.slice(-300);
  }

  /* ---------------------------------------------------------------- 보기(선택지) 만들기
     같은 분야·비슷한 난이도·(빈칸이면) 같은 품사를 우선으로, 뜻·철자가 겹치지 않게 고른다. */
  function distractors(id, k, kind, pool) {
    const w = BY.get(id);
    const syn = new Set((w.syn || []).map((s) => s.toLowerCase()));
    const key = (x) => (kind === "ko" ? firstKo(x.ko) : kind === "reply" ? (x.response || "").toLowerCase() : x.w.toLowerCase());
    const used = new Set([key(w), w.ko]);
    const scored = [];
    for (const x of pool || WORDS) {
      if (x.id === id || syn.has(x.w.toLowerCase())) continue;
      if (kind === "reply" && !x.response) continue;
      let s = Math.random() * 2.2;
      if (x.cat === w.cat) s += 4;
      const dl = Math.abs(x.lv - w.lv); s += dl === 0 ? 1.5 : dl === 1 ? 0.5 : -2;
      if (x.pos === w.pos) s += kind === "cloze" ? 4 : 1.5;
      if (KO) { if (x.pos === w.pos) s += 2; if (Math.abs(x.cat - w.cat) === 1) s += 2; } // [kh-deck] 같은 구분·이웃 시대
      scored.push([s, x]);
    }
    scored.sort((a, b) => b[0] - a[0]);
    const out = [];
    for (const [, x] of scored) {
      const kx = key(x);
      if (used.has(kx) || used.has(x.ko)) continue;
      used.add(kx); used.add(x.ko); out.push(x.id);
      if (out.length >= k) break;
    }
    return out;
  }
  const TYPE_LABEL = { meaning: "뜻 고르기", word: "단어 고르기", cloze: "예문 빈칸", listen: "듣고 고르기", reply: "알맞은 응답", pair: "둘 중 고르기" };
  /** 이 덱의 퀴즈 유형 (구어 표현 → 알맞은 응답, 혼동 어휘 → 둘 중 고르기를 더 자주) */
  function quizKinds() {
    if (JA) return ["meaning", "word", "reading"]; // [eju-deck]
    if (KO) return yearOK() ? ["meaning", "word", "year"] : ["meaning", "word"]; // [kh-deck]
    let k = KIND === "spoken" ? ["meaning", "reply", "word", "reply", "cloze"]
      : KIND === "confusable" ? ["pair", "meaning", "pair", "word"]
      : ["meaning", "word", "cloze"];
    if (canListen() && KIND !== "confusable") k = k.concat("listen");
    return k;
  }
  function buildQuestions(ids, n, only) {
    const pick = shuffle(ids.slice()).slice(0, n);
    const kinds = only || quizKinds();
    const order = shuffle(pick.map((_, i) => kinds[i % kinds.length]));
    return pick.map((id, i) => {
      let type = order[i];
      const w = BY.get(id);
      if ((type === "cloze" || type === "pair") && !spanOf(w)) type = "meaning";
      if (type === "pair" && !(w.pair && (PAIR.get(w.pair) || []).length > 1)) type = "meaning";
      if (type === "reply" && !w.response) type = "meaning";
      if (KO && !JA && !only && w.img && !w.img.nq && Math.random() < 0.5) type = "photo"; // [kh-img] 사진이 있는 문화유산 카드는 절반쯤 사진 퀴즈로(nq: 초상·후대 판본·복제품처럼 사진의 시대가 카드 시대와 다를 수 있는 그림은 빼기)
      if (type === "photo") { const ed = w.img && !w.img.nq ? eraDistractors(id) : []; if (ed.length === 3) return { id, type, opts: shuffle([id].concat(ed)) }; type = "meaning"; } // [kh-img]
      if (type === "year") { const yd = w.year ? yearDistractors(id, 3) : []; if (yd.length === 3) return { id, type, opts: shuffle([id].concat(yd)) }; type = "meaning"; } // [kh-deck]
      if (type === "reading") { // [eju-deck] 읽기가 표기와 같으면(가나 표현) 뜻 고르기로, 보기 읽기는 서로 다르게
        if (!w.r || w.r === w.w) type = "meaning";
        else { const seenR = new Set([w.r]), rd = distractors(id, 8, "w").filter((x) => { const r = (BY.get(x) || {}).r; if (!r || seenR.has(r)) return false; seenR.add(r); return true; }).slice(0, 3); if (rd.length === 3) return { id, type, opts: shuffle([id].concat(rd)) }; type = "meaning"; }
      }
      if (type === "pair") return { id, type, opts: shuffle((PAIR.get(w.pair) || []).slice()) };
      const kind = type === "meaning" || type === "listen" ? "ko" : type === "cloze" ? "cloze" : type === "reply" ? "reply" : "w";
      return { id, type, opts: shuffle([id].concat(distractors(id, 3, kind))) };
    });
  }
  const optText = (type, o) => (type === "photo" ? catName(o.cat) /* [kh-img] */ : type === "year" ? o.year /* [kh-deck] */ : type === "reading" ? o.r /* [eju-deck] */ : type === "meaning" || type === "listen" ? o.ko : type === "reply" ? o.response : o.w);

  /* ---------------------------------------------------------------- 화면 전환 */
  let cleanups = [];
  let keyHandler = null;
  let viewGen = 0;
  const onCleanup = (fn) => cleanups.push(fn);
  function teardown() {
    cleanups.forEach((fn) => { try { fn(); } catch (e) {} });
    cleanups = []; keyHandler = null; viewGen++;
    if (TTS.ok) try { window.speechSynthesis.cancel(); } catch (e) {}
  }
  document.addEventListener("keydown", (e) => {
    if (!keyHandler || e.altKey || e.ctrlKey || e.metaKey) return;
    const t = e.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
    keyHandler(e);
  });
  const go = (h) => { if (location.hash === h) route(); else location.hash = h; };
  function setView(html, name) {
    document.body.dataset.vcView = name;
    app.innerHTML = koText(html); // [kh-deck]
    app.classList.remove("vc-enter"); void app.offsetWidth; app.classList.add("vc-enter");
    animateRings();
    /* [ui-length] 좁은 화면의 단어장 줄은 옆으로 넘기는 한 줄 — 지금 쓰는 단어장이 보이게 */
    const cur = app.querySelector(".vc-deck-row .vc-deck.is-cur");
    if (cur && cur.parentElement.scrollWidth > cur.parentElement.clientWidth + 4) cur.parentElement.scrollLeft = Math.max(0, cur.offsetLeft - cur.parentElement.offsetLeft - 8);
  }
  function focusTitle() {
    const h = app.querySelector("[data-focus]") || app.querySelector("h1, h2");
    if (h) { h.setAttribute("tabindex", "-1"); h.focus({ preventScroll: true }); }
  }
  let routeGen = 0, badgesSeeded = false;
  async function route() {
    teardown();
    const raw = location.hash.replace(/^#\/?/, "");
    const [path, query] = raw.split("?");
    let parts = path.split("/").filter(Boolean);
    // 덱: #/k/<덱>/… → 그 덱, 빈 주소 → 마지막 덱, 그 밖(#/day/3 등 예전 주소) → TEPS
    let want = "teps";
    if (parts[0] === "k" && parts[1]) { want = parts[1]; parts = parts.slice(2); }
    else if (!parts.length) want = S.deck || "teps";
    if (!deckMeta(want)) want = "teps";
    if (want !== DECK || !D || (want === "my") || (want === "kh-my" /* [kh-my] */)) {
      const gen = ++routeGen;
      if (!D) document.body.dataset.vcView = "loading";
      let data;
      try { data = await fetchDeck(want); }
      catch (e) {
        if (gen !== routeGen) return;
        if (want !== "teps") { S.deck = "teps"; history.replaceState(null, "", "#/"); route(); return; }
        app.innerHTML = `<div class="vc-finish"><h2>단어 데이터를 불러오지 못했어요</h2><p class="tp-hint">새로고침해 보세요. 문제가 계속되면 사이트 하단 연락처로 알려 주세요.</p></div>`;
        return;
      }
      if (gen !== routeGen) return;
      useDeck(want, data);
      if (!badgesSeeded) { badgesSeeded = true; checkBadges(true); try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
    }
    routeIn(parts, query);
  }
  function routeIn(parts, query) {
    const params = new URLSearchParams(query || "");
    const clampDay = (v) => Math.min(NDAYS, Math.max(1, parseInt(v, 10) || 1));
    window.scrollTo(0, 0);
    if (!WORDS.length) parts = [];                      // 빈 덱(내 단어장): 대시보드의 안내만
    if (parts[0] === "day") {
      const d = clampDay(parts[1]);
      if (parts[2] === "quiz") startDayQuiz(d);
      else renderStudy(d, parts[2] === "list" ? "list" : "card");
    } else if (parts[0] === "review") {
      if (parts[1] === "quiz") startReviewQuiz(); else renderReview();
    } else if (parts[0] === "game" && GAMES[parts[1]] && deckGameKeys().includes(parts[1])) {
      renderGameSetup(parts[1], params.get("scope"));
    } else {
      renderDash();
    }
    if (parts.length) focusTitle();
  }

  /* 버튼 위임: 발음 */
  app.addEventListener("click", (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (a && a.getAttribute("href") === location.hash) { e.preventDefault(); route(); return; }
    const b = e.target.closest("[data-say]");
    if (b) { e.preventDefault(); e.stopPropagation(); speak(b.dataset.say, b, b.dataset.rate ? +b.dataset.rate : 0); return; }
    const ma = e.target.closest("[data-my-add]");
    if (ma) {
      e.preventDefault(); e.stopPropagation();
      const w = BY.get(+ma.dataset.myAdd); if (!w) return;
      myToggle(w);
      const on = inMy(w.w);
      app.querySelectorAll(`[data-my-add="${w.id}"]`).forEach((x) => { x.classList.toggle("on", on); x.setAttribute("aria-pressed", on); x.innerHTML = on ? ic("check") + "내 단어장에 있음" : "+ 내 단어장"; });
      return;
    }
    const md = e.target.closest("[data-my-del]");
    if (md) {
      e.preventDefault(); e.stopPropagation();
      const w = BY.get(+md.dataset.myDel); if (!w) return;
      if (!confirm(`‘${w.w}’을(를) 내 단어장에서 뺄까요?`)) return;
      myToggle(w);
      route();
    }
  });
  /* 다른 곳(사전 팝업·다른 탭)에서 내 단어장이 바뀌면 */
  window.addEventListener("mocklab:mydeck", (e) => {
    if (e.detail && e.detail.from === "voca") return;
    if (adoptStoredMy() && isMy() && document.body.dataset.vcView === "home") route();
  });
  window.addEventListener("storage", (e) => { if (e.key === KEY && adoptStoredMy() && isMy() && document.body.dataset.vcView === "home") route(); });
  window.addEventListener("storage", (e) => { if (e.key === KHMY_KEY && DECK === "kh-my" && document.body.dataset.vcView === "home") route(); }); // [kh-my]

  /* ---------------------------------------------------------------- 공용 조각 */
  const lvDots = (lv) => `<span class="vc-lv" title="난이도 ${lv}/3" aria-label="난이도 ${lv}/3">${[1, 2, 3].map((i) => `<i${i <= lv ? ' class="on"' : ""}></i>`).join("")}</span>`;
  const catTag = (c) => `<span class="vc-cat" style="--c:${catColor(c)}">${esc(catShort(c))}</span>`;
  const posChip = (p) => `<span class="vc-pos">${esc(p)}</span>`;
  const crumb = (items) => `<nav class="tp-crumb" aria-label="위치"><a href="${H("")}">${esc(deckShort())}</a>${items.map((x) => `<span aria-hidden="true">/</span>${x}`).join("")}</nav>`;
  function wordMeta(w) { return `<div class="vc-meta">${catTag(w.cat)}${posChip(w.pos)}${lvDots(w.lv)}</div>`; }
  /* 내 단어장: 카드·목록에서 바로 담기 */
  const inMy = (w) => S.my.items.some((x) => x.w.toLowerCase() === w.toLowerCase());
  const myBtn = (w) => isMy() ? `<button type="button" class="vc-mybtn" data-my-del="${w.id}">${ic("x")}내 단어장에서 빼기</button>`
    : `<button type="button" class="vc-mybtn${inMy(w.w) ? " on" : ""}" data-my-add="${w.id}" aria-pressed="${inMy(w.w)}">${inMy(w.w) ? ic("check") + "내 단어장에 있음" : "+ 내 단어장"}</button>`;
  function myToggle(w) {
    adoptStoredMy();
    const k = w.w.toLowerCase();
    if (S.my.items.some((x) => x.w.toLowerCase() === k)) S.my.items = S.my.items.filter((x) => x.w.toLowerCase() !== k);
    else {
      const it = { id: S.my.seq++, w: w.w, pos: w.pos, ko: w.ko, at: Date.now(), src: DECK };
      if (w.ex) { it.ex = w.ex; it.ex_ko = w.ex_ko || ""; }
      S.my.items.push(it);
    }
    S.my.rev = Math.max((S.my.rev || 0) + 1, Date.now());
    save();
    try { window.dispatchEvent(new CustomEvent("mocklab:mydeck", { detail: { my: S.my, from: "voca" } })); } catch (e) {}
  }
  function detailHTML(w, opts) {
    const o = opts || {};
    const pairOthers = w.pair ? (PAIR.get(w.pair) || []).filter((id) => id !== w.id).map((id) => BY.get(id)) : [];
    return `<div class="vc-detail">
      ${KO && w.year ? `<p class="vc-year"><b>시기</b><span>${esc(w.year)}</span></p>` : ""}<!-- [kh-deck] -->
      ${JA && w.r ? `<p class="vc-year vc-read"><b>읽기</b><span lang="ja">${esc(w.r)}</span>${spkBtn(w.r.replace(/[〜～]/g, ""), "읽기 발음 듣기", "sm")}</p>` : ""}<!-- [eju-deck] -->
      ${o.head === false ? "" : `<div class="vc-detail-h"><span class="vc-dw">${esc(w.w)}</span>${posChip(w.pos)}${spkBtn(w.w, "단어 발음 듣기")}</div>`}
      ${w.situation ? `<p class="vc-sit">${esc(w.situation)}</p>` : ""}
      <p class="vc-dko">${esc(w.ko)}</p>
      ${w.ex ? `<div class="vc-ex"><p class="${JA ? "ja" : "en"}"${JA ? ' lang="ja"' : ""}>${JA ? esc(w.ex) /* [eju-deck] */ : exHTML(w, o.fill ? "fill" : "mark")}${spkBtn(w.ex, "예문 듣기", "sm")}</p>${w.ex_ko ? `<p class="ko">${esc(w.ex_ko)}</p>` : ""}</div>` : ""}
      ${w.response ? `<div class="vc-resp"><span class="k">응답 예</span><p class="en">${esc(w.response)}${spkBtn(w.response, "응답 듣기", "sm")}</p><p class="ko">${esc(w.response_ko || "")}</p></div>` : ""}
      ${w.diff ? `<div class="vc-diff"><span class="k">구별</span><p>${esc(w.diff)}</p>${pairOthers.length ? `<p class="vc-pairw">${pairOthers.map((x) => `<i><b>${esc(x.w)}</b> ${esc(firstKo(x.ko))}</i>`).join("")}</p>` : ""}</div>` : ""}
      ${w.coll && w.coll.length ? `<p class="vc-syn vc-coll"><span>연어</span>${w.coll.map((s) => `<i>${esc(s)}</i>`).join("")}</p>` : ""}
      ${w.fam ? `<p class="vc-syn vc-fam"><span>같은 계열</span><i>${esc(w.fam)}</i></p>` : ""}
      ${w.tip ? `<p class="vc-tip"><b>${isMy() ? "형태" : "TIP"}</b>${esc(w.tip)}</p>` : ""}
      ${w.syn && w.syn.length ? `<p class="vc-syn"><span>유의어</span>${w.syn.map((s) => `<i>${esc(s)}</i>`).join("")}</p>` : ""}
      ${KO && w.img ? khCredit(w) : ""}<!-- [kh-img] -->
      ${o.my === false || KO /* [kh-deck] 내 단어장은 영어 */ ? "" : `<p class="vc-myline">${myBtn(w)}</p>`}
    </div>`;
  }

  /* ================================================================ 대시보드 */
  function deckCount(m) {
    if (m.id === "my") return S.my.items.length ? `${num(S.my.items.length)}단어` : "비어 있음";
    if (m.lang === "ko" || m.kind === "history" || m.lang === "ja") return `${num(m.words || 0)}개 · ${m.days || 0}일`; // [kh-deck] [eju-deck]
    if (m.groups) return `${num(m.groups)}묶음 · ${m.days}일`;
    return `${num(m.words || 0)}단어 · ${m.days || 0}일`;
  }
  function deckSwitcher() {
    const list = DECKS.concat([MY_META]).concat(khMyItems().length || DECK === "kh-my" ? [KHMY_META] : []); // [kh-my]
    return `<nav class="vc-decks" aria-label="단어장 고르기">
      <div class="vc-decks-h"><h2>단어장</h2><span>${list.length}개 · 진행 기록은 단어장마다 따로</span><a class="vc-link" href="dict.html">${ic("search")}사전 찾기</a></div>
      <div class="vc-deck-row">${list.map((m) => {
        const st = m.id === "teps" ? S : S.decks[m.id];
        const total = m.id === "my" ? S.my.items.length : m.words || 0;
        const seen = st ? seenIn(st.days) : 0;
        const pct = total ? Math.min(100, Math.round((seen / total) * 100)) : 0;
        const cur = m.id === DECK;
        return `<a class="vc-deck k-${esc(m.kind)}${cur ? " is-cur" : ""}" href="#/k/${esc(m.id)}" data-deck="${esc(m.id)}"${cur ? ' aria-current="true"' : ""}>
          <b>${esc(m.short)}</b><small>${esc(deckCount(m))}</small><span class="bar" aria-hidden="true"><i style="width:${pct}%"></i></span>
          <span class="lab-sr">${pct}% 학습</span></a>`;
      }).join("")}</div>
    </nav>`;
  }
  function renderMyEmpty() {
    if (DECK === "kh-my") return setView(`${deckSwitcher()}
      <section class="vc-finish vc-myempty">
        <div class="tp-done-ic">${ic("box")}</div>
        <h2>내 한국사 카드가 비어 있어요</h2>
        <p class="tp-hint">한국사 모의고사·레슨·강의 화면에서 용어를 <b>우클릭</b>(휴대폰은 길게 누르기)하거나 한국사 용어 사전에서 <b>‘+ 카드에 추가’</b>를 누르면 여기에 모여요. 4개 이상 모이면 카드·퀴즈·게임·복습을 모두 쓸 수 있어요.</p>
        <div class="vc-cta center"><a class="tp-btn primary lg" href="../kh/dict.html">${ic("search")}한국사 용어 사전</a><a class="tp-btn lg" href="#/k/kh-core">핵심 연표·인물 카드로</a></div>
      </section>`, "home"); // [kh-my]
    setView(`${deckSwitcher()}
      <section class="vc-finish vc-myempty">
        <div class="tp-done-ic">${ic("box")}</div>
        <h2>내 단어장이 비어 있어요</h2>
        <p class="tp-hint">모의고사·레슨·단어장 화면에서 영어 단어를 <b>우클릭</b>(휴대폰은 길게 누르기)하면 뜻과 함께 <b>‘+ 내 단어장에 추가’</b> 단추가 나와요. 단어장 카드의 <b>+ 내 단어장</b>이나 사전 페이지에서도 담을 수 있어요. 4단어 이상 모이면 카드·퀴즈·게임·복습을 모두 쓸 수 있어요.</p>
        <div class="vc-cta center"><a class="tp-btn primary lg" href="dict.html">${ic("search")}사전에서 찾아 담기</a><a class="tp-btn lg" href="#/k/teps">TEPS 80일 단어장으로</a></div>
      </section>`, "home");
  }
  function renderDash() {
    if (!WORDS.length) return renderMyEmpty();
    const cur = currentDay();
    const curIds = dayIds(cur);
    const target = S.settings.target || curIds.length;
    const tc = todayCount();
    const st = streakNow();
    const due = dueIds().length;
    const mastered = masteredCount();
    const boxes = boxCounts();
    const t = today();
    const week = [];
    for (let i = 6; i >= 0; i--) { const d = addDays(t, -i); week.push({ d, on: S.active.includes(d), today: i === 0 }); }
    const wd = ["일", "월", "화", "수", "목", "금", "토"];
    const curRec = DS.days[cur];
    const curSeen = curRec ? curRec.seen.length : 0;
    const resumeLabel = curSeen ? `Day ${cur} 이어서 학습` : `Day ${cur} 시작하기`;
    const tgtOpts = [20, 40, 60];
    const counts = D.cats.map((_, c) => WORDS.filter((w) => w.cat === c).length);
    const chal = challengeToday();
    const nBadges = BADGES.filter((b) => S.badges[b.id]).length;

    const tiles = [];
    const STG = stageList();
    for (let d = 1; d <= NDAYS; d++) {
      const sg = STG.length > 1 ? STG.find((x) => x.from === d) : null;
      if (sg) {
        const k = STG.indexOf(sg), nDone = (() => { let n = 0; for (let x = sg.from; x <= sg.to; x++) if (dayStatus(x) === "done" || dayStatus(x) === "mastered") n++; return n; })();
        tiles.push(`<div class="vc-grid-h s${k}" id="vc-stage-${k + 1}"><b>${esc(sg.name)}</b><span class="rng">Day ${sg.from}–${sg.to}</span><span class="dsc">· ${esc(sg.desc || "")}</span><span class="cnt">${nDone}/${sg.to - sg.from + 1}</span></div>`);
      }
      const s = dayStatus(d), ids = dayIds(d), r = DS.days[d];
      const seen = r ? r.seen.filter((id) => DAY_OF.get(id) === d).length : 0;
      const pct = ids.length ? Math.round((seen / ids.length) * 100) : 0;
      const lab = { new: "시작 전", doing: "학습 중", done: "완료", mastered: "마스터" }[s];
      const dl = dayLabel(d);
      tiles.push(`<a class="vc-tile is-${s}${d === cur ? " is-cur" : ""}${dl ? " has-lab" : ""}" href="${H(`day/${d}`)}" aria-label="Day ${d}${dl ? " " + esc(dl) : ""}, ${ids.length}단어, ${lab}${r && r.quizBest != null ? ", 퀴즈 최고 " + r.quizBest + "점" : ""}">
        <span class="n">${pad2(d)}${dl ? `<em lang="en">${esc(dl)}</em>` : ""}</span>
        <span class="bar"><i style="width:${pct}%"></i></span>
        <span class="q">${s === "mastered" ? ic("check") : r && r.quizBest != null ? r.quizBest : ids.length + (KO ? "" : "w") /* [kh-deck] */}</span>
      </a>`);
    }

    const games = deckGameKeys();
    const showCats = D.cats.length > 1;
    const catHead = JA ? "분류" /* [eju-deck] */ : KO ? "시대" /* [kh-deck] */ : KIND === "phrasal" ? "불변화사" : KIND === "spoken" ? "상황" : KIND === "confusable" ? "헷갈리는 유형" : "분야";
    const NOTE1 = {
      teps: "단어 목록과 예문은 <b>모의고사랩이 직접 만든 것</b>입니다. TEPS에 자주 나오는 유형(구어 표현·연어·학술어)을 바탕으로 표제어를 고르고, 예문과 해설은 모두 새로 썼습니다. 시중 단어집의 목록이나 예문을 옮기지 않았습니다.",
      academic: "뜻·예문·연어·해설은 모두 <b>모의고사랩이 새로 쓴 것</b>입니다. 표제어는 학술 영어에서 널리 가르치는 어휘 범위(Academic Word List, New Academic Word List 등 공개 목록)를 참고해 직접 골랐고, 목록의 순서나 구성은 따르지 않았습니다.",
      history: "항목 선정과 설명·시기·TIP은 모두 <b>모의고사랩이 직접 쓴 것</b>입니다. 교과서·개설서에 실린 일반적인 사실을 기준으로 했고, 시중 문제집·요약집의 문장을 옮기지 않았습니다. 연도는 시험에서 흔히 쓰는 표기를 따랐어요.", // [kh-deck]
      japanese: "표제어 선정과 뜻·읽기·예문·번역·TIP은 모두 <b>모의고사랩이 직접 쓴 것</b>입니다. 시중 단어집·문제집의 목록이나 예문을 옮기지 않았어요. 발음은 기기에 일본어 음성(ja-JP)이 있을 때만 나와요.", // [eju-deck]
      my: "내 단어장은 직접 담은 단어로 만들어져요. 예문은 단어를 담은 화면(모의고사·레슨·단어장)의 문장이고, 사전에서 담은 단어는 예문 없이 뜻만 있을 수 있어요."
    }[KIND] || "표제어 선정, 뜻·예문·응답·해설은 모두 <b>모의고사랩이 직접 만든 것</b>입니다. 시중 단어집이나 사전의 목록·예문을 옮기지 않았습니다.";
    setView(`${deckSwitcher()}
    <section class="vc-top" aria-label="오늘의 학습">
      <article class="vc-today">
        <div class="vc-today-ring">${ring(tc / target, 132, 11, `<b>${tc}</b><small>/ ${target}</small>`, tc >= target ? "is-full" : "")}</div>
        <div class="vc-today-body">
          <div class="vc-kicker">오늘의 목표 · ${t.slice(5).replace("-", "월 ")}일</div>
          <h2 class="vc-today-h">${tc >= target ? "오늘 목표 달성!" : `오늘 ${Math.max(0, target - tc)}단어 남았어요`}</h2>
          <p class="tp-hint">오늘은 <b>Day ${cur}</b> 차례예요 · ${curIds.length}단어 중 ${curSeen}개 학습</p>
          <div class="vc-target" role="radiogroup" aria-label="하루 목표 단어 수">
            <span class="lbl">하루 목표</span>
            ${tgtOpts.map((n) => `<button type="button" role="radio" aria-checked="${target === n}" data-target="${n}">${n}</button>`).join("")}
            ${S.settings.target ? `<button type="button" class="reset" data-target="0" title="오늘 Day 단어 수로 되돌리기">Day 기준</button>` : ""}
          </div>
          <div class="vc-cta">
            <a class="tp-btn primary lg" href="${H(`day/${cur}`)}">${resumeLabel}${ic("arrow")}</a>
            ${curSeen ? `<a class="tp-btn lg" href="${H(`day/${cur}/quiz`)}">Day ${cur} 퀴즈</a>` : ""}
          </div>
        </div>
      </article>
      <div class="vc-stats">
        <div class="vc-stat">
          <span class="k">${ic("flame")}연속 학습</span>
          <b>${st}<small>일</small></b>
          <span class="vc-week" aria-label="최근 7일 학습 기록">${week.map((x) => `<i class="${x.on ? "on" : ""}${x.today ? " today" : ""}" title="${x.d}"><em>${wd[new Date(x.d + "T00:00").getDay()]}</em></i>`).join("")}</span>
        </div>
        <div class="vc-stat">
          <span class="k">${ic("star")}마스터한 단어</span>
          <b>${num(mastered)}<small>/ ${num(WORDS.length)}</small></b>
          <span class="vc-mini-bar"><i style="width:${(mastered / WORDS.length) * 100}%"></i></span>
          <span class="sub">복습 상자 4·5단계에 있는 단어</span>
        </div>
        <a class="vc-stat link${due ? " has-due" : ""}" href="${H(`review`)}">
          <span class="k">${ic("box")}복습할 단어</span>
          <b>${due}<small>개</small></b>
          <span class="vc-boxes" aria-hidden="true">${[1, 2, 3, 4, 5].map((b) => `<i style="--h:${Math.min(100, boxes[b] ? 18 + boxes[b] * 4 : 6)}%" title="${b}단계 ${boxes[b]}개"></i>`).join("")}</span>
          <span class="sub">${due ? "지금 복습하러 가기 →" : "오늘 복습은 끝났어요"}</span>
        </a>
      </div>
    </section>

    ${growHTML(chal)}

    <section class="tp-sec vc-plan" aria-labelledby="vc-plan-h">
      <div class="tp-sec-h"><h2 id="vc-plan-h">${isMy() ? "내 단어장 묶음" : NDAYS + "일 학습표"}</h2><span>${NDAYS} ${isMy() ? "sets" : "days"} · ${num(WORDS.length)} words</span></div>
      ${isMy() ? `<p class="tp-hint vc-plan-note">담은 순서대로 ${MY_PER_DAY}단어씩 묶었어요. 단어를 빼려면 목록에서 단어를 펼친 뒤 ‘내 단어장에서 빼기’를 누르세요.</p>` : ""}
      ${STG.length > 2 ? `<div class="vc-stagejump" role="group" aria-label="구간으로 이동">${STG.map((x, k) => `<button type="button" class="tp-btn sm" data-stage-jump="${k + 1}"${cur >= x.from && cur <= x.to ? ' aria-current="true"' : ""}><b>${esc(x.name)}</b> ${x.from}–${x.to}</button>`).join("")}</div>` : ""}
      <div class="vc-legend" aria-label="상태 범례">
        <span class="s-new">시작 전</span><span class="s-doing">학습 중</span><span class="s-done">카드 완료</span><span class="s-mastered">마스터 (퀴즈 90+)</span>
      </div>
      <div class="vc-grid">${tiles.join("")}</div>
    </section>

    ${showCats ? `<details class="tp-sec lab-fold" data-fold="voca-cats" data-fold-wide>
      <summary class="tp-sec-h"><h2 id="vc-cat-h">${catHead}</h2><span>${D.cats.length} categories</span></summary><div class="lab-fold-b">
      <div class="vc-cats${D.cats.length > 4 ? " many" : ""}">
        ${D.cats.map((c, i) => `<div class="vc-catcard" style="--c:${catColor(i)}"${KIND === "phrasal" && D.notes && D.notes[c] ? ` title="${esc(D.notes[c])}"` : ""}><b${KIND === "phrasal" ? ' lang="en"' : ""}>${esc(c)}</b><span>${num(counts[i])}${KIND === "confusable" ? "개" : "단어"}</span><i style="width:${(counts[i] / Math.max(...counts)) * 100}%"></i></div>`).join("")}
      </div>
    </div></details>` : ""}

    <section class="tp-sec" aria-labelledby="vc-game-h">
      <div class="tp-sec-h"><h2 id="vc-game-h">미니 게임</h2><span>${games.length} games</span></div>
      <div class="vc-games">${games.map((k) => {
        const G = GAMES[k], r = G.rec(), isCh = chal.g === k;
        return `<a class="vc-game${isCh && !chalDone() ? " is-ch" : ""}" href="${H(`game/${k}`)}" data-game="${k}">
          <span class="vc-game-ic ${k}">${ic(G.ic)}</span>
          <span class="vc-game-b"><b>${G.t}${isCh ? `<em class="vc-chtag${chalDone() ? " done" : ""}">${chalDone() ? "챌린지 완료" : "오늘의 챌린지"}</em>` : ""}</b><span>${gameTxt(k, "card") /* [kh-deck] */}</span></span>
          <span class="vc-game-rec"><small>${r ? r[0] : "기록"}</small>${r ? r[1] : "—"}</span>
        </a>`;
      }).join("")}</div>
    </section>

    <details class="tp-sec lab-fold" data-fold="voca-badges" data-fold-wide>
      <summary class="tp-sec-h"><h2 id="vc-badge-h">배지</h2><span>${nBadges} / ${BADGES.length}</span></summary><div class="lab-fold-b">
      <ul class="vc-badges">${BADGES.map((b) => {
        const got = S.badges[b.id];
        return `<li class="vc-bdg${got ? " on" : ""}" data-badge="${b.id}" title="${esc(b.d)}${got ? " · " + got.slice(5).replace("-", "월 ") + "일 획득" : ""}">
          <span class="vc-bdg-ic">${ic(b.ic)}</span><b>${esc(b.t)}</b><small>${got ? "획득" : esc(b.d)}</small></li>`;
      }).join("")}</ul>
    </div></details>

    <details class="tp-sec lab-fold" data-fold="voca-notes" data-fold-wide>
      <summary class="tp-sec-h"><h2 id="vc-note-h">알아 두세요</h2></summary><div class="lab-fold-b">
      <ul class="tp-notes">
        <li><span>${NOTE1}</span></li>
        ${KO /* [kh-deck] 발음 안내는 영어 덱만 */ ? "" : `<li><span>발음은 <b>브라우저에 들어 있는 음성 합성(TTS)</b>으로 재생합니다. 기기·브라우저마다 목소리가 다르고, 음성이 없는 환경에서는 발음 버튼과 ‘듣고 고르기’ 문제가 나오지 않습니다.</span></li>`}
        <li><span>학습 기록은 이 브라우저에만 저장됩니다. 다른 기기와는 이어지지 않아요. 단어장마다 진도·복습함이 따로 있고, XP·레벨·배지는 함께 쌓여요.</span></li>
      </ul>
      <p class="tp-hint vc-reset-line"><button type="button" class="vc-link" data-reset>이 단어장 학습 기록 초기화</button></p>
    </div></details>
    `, "home");

    app.querySelectorAll("[data-stage-jump]").forEach((b) => b.addEventListener("click", () => {
      const h = app.querySelector("#vc-stage-" + b.dataset.stageJump); if (!h) return;
      h.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
      const t = h.nextElementSibling; if (t && t.focus) t.focus({ preventScroll: true });
    }));
    app.querySelectorAll("[data-target]").forEach((b) => b.addEventListener("click", () => {
      const n = +b.dataset.target;
      S.settings.target = n || null; save(); renderDash();
      const again = app.querySelector(`[data-target="${n || curIds.length}"]`); if (again) again.focus();
    }));
    const rs = app.querySelector("[data-reset]");
    if (rs) rs.addEventListener("click", () => {
      if (!confirm(`‘${deckTitle()}’의 학습 기록(카드·퀴즈·복습함)을 지울까요?
XP·배지·게임 최고 기록과 다른 단어장은 그대로예요.`)) return;
      Object.assign(DS, freshDeck()); save(); renderDash();
    });
  }

  /* ================================================================ Day 학습 (카드 / 목록) */
  function dayHead(d, mode) {
    const ids = dayIds(d);
    const cc = D.cats.map((_, c) => ids.filter((id) => BY.get(id).cat === c).length);
    const r = DS.days[d];
    return `<div class="tp-runhead vc-head">
      <div>
        ${crumb([`<span>Day ${d}</span>`])}
        <h1 class="tp-h1" data-focus>Day ${d}${dayLabel(d) ? ` <span class="vc-dlab" lang="en">${esc(dayLabel(d))}</span>` : ""}<small>${ids.length}단어</small></h1>
        <div class="vc-daycats">${KIND === "teps" && stageList().length > 1 && stageOfDay(d) ? `<span class="stg">${esc(stageOfDay(d).name)}</span>` : ""}${cc.map((n, c) => n ? `<span style="--c:${catColor(c)}">${esc(catShort(c))} ${n}</span>` : "").join("")}${r && r.quizBest != null ? `<span class="best">퀴즈 최고 ${r.quizBest}</span>` : ""}</div>
        ${dayLabel(d) && D.notes && D.notes[dayLabel(d)] ? `<p class="vc-pnote">${ic("bulb")}<span>${esc(D.notes[dayLabel(d)])}</span></p>` : ""}
      </div>
      <div class="vc-head-actions">
        <div class="tp-tabs vc-modes" role="tablist" aria-label="보기 방식">
          <a class="tp-tab" role="tab" href="${H(`day/${d}`)}" aria-selected="${mode === "card"}">${ic("cards")}카드</a>
          <a class="tp-tab" role="tab" href="${H(`day/${d}/list`)}" aria-selected="${mode === "list"}">${ic("list")}목록</a>
        </div>
        <a class="tp-btn primary" href="${H(`day/${d}/quiz`)}">퀴즈 풀기${ic("arrow")}</a>
      </div>
    </div>`;
  }
  function dayNav(d) {
    return `<nav class="vc-daynav" aria-label="다른 Day">
      ${d > 1 ? `<a class="tp-btn ghost" href="${H(`day/${d - 1}`)}">${ic("left")}Day ${d - 1}</a>` : "<span></span>"}
      ${d < NDAYS ? `<a class="tp-btn ghost" href="${H(`day/${d + 1}`)}">Day ${d + 1}${ic("right")}</a>` : "<span></span>"}
    </nav>`;
  }

  function renderStudy(d, mode) {
    if (mode === "list") return renderList(d);
    const ids = dayIds(d);
    const r = DS.days[d];
    let order = ids.slice();
    let i = 0;
    if (r) { const k = order.findIndex((id) => !r.seen.includes(id)); i = k < 0 ? 0 : k; }
    let flipped = false;
    let done = false;

    setView(`${dayHead(d, "card")}
      <section class="vc-study" aria-label="플래시카드">
        <div class="vc-progress">
          <span class="vc-count" id="vc-count"></span>
          <div class="vc-pbar" id="vc-pbar" aria-hidden="true"></div>
          <button type="button" class="tp-btn sm ghost" id="vc-shuf" title="순서 섞기">${ic("shuffle")}<span class="lab-hide-sm">섞기</span></button>
        </div>
        <div id="vc-stage"></div>
        <p class="vc-keys" aria-hidden="true"><kbd>Space</kbd> 뒤집기 <kbd>←</kbd><kbd>→</kbd> 이동 <kbd>1</kbd> 알아요 <kbd>2</kbd> 헷갈려요</p>
      </section>
      ${dayNav(d)}`, "study");

    const stage = app.querySelector("#vc-stage");
    function stateOf(id) {
      if (isKnown(id)) return "known";
      const e = DS.srs[id]; if (e && e.box <= 2) return "unsure";
      return dayRec(d).seen.includes(id) ? "seen" : "new";
    }
    function drawProgress() {
      const known = order.filter((id) => stateOf(id) === "known").length;
      const uns = order.filter((id) => stateOf(id) === "unsure").length;
      app.querySelector("#vc-count").innerHTML = done ? `<b>완료</b>` : `<b>${i + 1}</b> / ${order.length}`;
      app.querySelector("#vc-pbar").innerHTML = order.map((id, k) => `<i class="s-${stateOf(id)}${k === i && !done ? " cur" : ""}"></i>`).join("");
      app.querySelector("#vc-count").setAttribute("aria-label", `${order.length}개 중 ${i + 1}번째, 알아요 ${known}, 헷갈려요 ${uns}`);
    }
    function drawCard(dir) {
      done = false;
      const w = BY.get(order[i]);
      const s = stateOf(w.id);
      flipped = false;
      stage.innerHTML = `
        <div class="vc-card${dir ? " in-" + dir : ""}" id="vc-card" data-id="${w.id}" style="--c:${catColor(w.cat)}">
          <div class="vc-card-in">
            <div class="vc-face front" role="button" tabindex="0" aria-label="${esc(w.w)} — 눌러서 뜻 보기">
              <div class="vc-face-top">${wordMeta(w)}${s === "known" ? '<span class="vc-state ok">알아요</span>' : s === "unsure" ? '<span class="vc-state bad">헷갈려요</span>' : ""}</div>
              ${KO && w.img ? khPhoto(w) : ""}<!-- [kh-img] -->
              <div class="vc-word"><span class="w"${JA ? ' lang="ja"' : ""}>${esc(w.w)}</span>${JA ? "" : spkBtn(w.w, "발음 듣기", "lg") /* [eju-deck] 일본어 발음은 뒷면 읽기 줄에서 */}</div>
              <div class="vc-face-foot">${ic("flip")}탭하거나 Space를 눌러 뜻 보기</div>
            </div>
            <div class="vc-face back" aria-hidden="true">
              <div class="vc-face-top">${wordMeta(w)}<span class="vc-backw"${JA ? ' lang="ja"' : ""}>${esc(w.w)}</span></div>
              ${detailHTML(w, { head: false })}
            </div>
          </div>
        </div>
        <div class="vc-actions">
          <button type="button" class="vc-nav" id="vc-prev" aria-label="이전 카드" ${i === 0 ? "disabled" : ""}>${ic("left")}</button>
          <button type="button" class="vc-mark-btn ok" id="vc-known"><span class="k">1</span>${ic("check")}알아요</button>
          <button type="button" class="vc-mark-btn bad" id="vc-unsure"><span class="k">2</span>${ic("repeat")}헷갈려요</button>
          <button type="button" class="vc-nav" id="vc-next" aria-label="다음 카드">${ic("right")}</button>
        </div>`;
      drawProgress();
      const card = stage.querySelector("#vc-card");
      card.querySelector(".front").addEventListener("click", (e) => { if (!e.target.closest("[data-say]")) flip(); });
      card.querySelector(".back").addEventListener("click", (e) => { if (!e.target.closest("[data-say], button, a" /* [kh-img] 출처 링크 */) && !getSelection().toString()) flip(); });
      card.querySelector(".front").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); flip(); } });
      stage.querySelector("#vc-prev").addEventListener("click", () => move(-1));
      stage.querySelector("#vc-next").addEventListener("click", () => move(1));
      stage.querySelector("#vc-known").addEventListener("click", () => mark(true));
      stage.querySelector("#vc-unsure").addEventListener("click", () => mark(false));
      swipe(card);
    }
    function flip() {
      const card = stage.querySelector("#vc-card"); if (!card) return;
      flipped = !flipped;
      card.classList.toggle("is-flipped", flipped);
      card.querySelector(".front").setAttribute("aria-hidden", flipped);
      card.querySelector(".back").setAttribute("aria-hidden", !flipped);
      if (flipped) { noteSeen(order[i]); save(); drawProgress(); }
    }
    function move(k) {
      if (done) { done = false; i = k < 0 ? order.length - 1 : 0; drawCard(k < 0 ? "prev" : "next"); return; }
      const j = i + k;
      if (j < 0) return;
      if (j >= order.length) return finish();
      i = j; drawCard(k < 0 ? "prev" : "next");
    }
    function mark(ok) {
      if (done) return;
      const id = order[i], rec = dayRec(d);
      noteSeen(id);
      if (ok) { if (!rec.known.includes(id)) rec.known.push(id); srsKnown(id); }
      else { rec.known = rec.known.filter((x) => x !== id); srsWrong(id); }
      save();
      const card = stage.querySelector("#vc-card");
      if (card) card.classList.add(ok ? "out-ok" : "out-bad");
      setTimeout(() => move(1), matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 200);
    }
    function finish() {
      done = true;
      const known = order.filter((id) => stateOf(id) === "known").length;
      const uns = order.filter((id) => stateOf(id) === "unsure");
      stage.innerHTML = koText(`<div class="vc-finish">
        <div class="tp-done-ic">${ic("check")}</div>
        <h2>Day ${d} 카드를 한 바퀴 돌았어요</h2>
        <p class="tp-hint">알아요 <b>${known}</b> · 헷갈려요 <b>${uns.length}</b> · 전체 ${order.length}단어. 헷갈린 단어는 복습함 1단계에 들어갔어요.</p>
        <div class="vc-cta center">
          <a class="tp-btn primary lg" href="${H(`day/${d}/quiz`)}">퀴즈로 확인하기${ic("arrow")}</a>
          ${uns.length ? `<button type="button" class="tp-btn lg" id="vc-again-uns">헷갈린 ${uns.length}개만 다시</button>` : ""}
          <button type="button" class="tp-btn lg ghost" id="vc-again">처음부터</button>
        </div>
      </div>`); // [kh-deck] koText
      drawProgress();
      const a = stage.querySelector("#vc-again");
      a.addEventListener("click", () => { order = ids.slice(); i = 0; drawCard(); });
      const u = stage.querySelector("#vc-again-uns");
      if (u) u.addEventListener("click", () => { order = uns; i = 0; drawCard(); });
      stage.querySelector(".tp-btn.primary").focus();
    }
    function swipe(el) {
      let x0 = null, y0 = 0;
      el.addEventListener("touchstart", (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
      el.addEventListener("touchend", (e) => {
        if (x0 == null) return;
        const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
        if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) { e.preventDefault(); move(dx < 0 ? 1 : -1); }
      });
    }
    app.querySelector("#vc-shuf").addEventListener("click", () => { order = shuffle(order.slice()); i = 0; drawCard(); });
    keyHandler = (e) => {
      const onBtn = e.target && e.target.closest && e.target.closest("button, a, summary");
      if (e.key === "ArrowRight") { e.preventDefault(); move(1); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); move(-1); }
      else if ((e.key === " " || e.key === "Spacebar") && !onBtn) { e.preventDefault(); if (!done) flip(); }
      else if (e.key === "1") mark(true);
      else if (e.key === "2") mark(false);
    };
    drawCard();
  }

  function renderList(d) {
    const ids = dayIds(d);
    let filter = "all", q = "";
    setView(`${dayHead(d, "list")}
      <section class="vc-listwrap" aria-label="단어 목록">
        <div class="vc-listbar">
          <label class="vc-search">${ic("search")}<span class="lab-sr">검색</span><input type="search" id="vc-q" placeholder="${KO ? "항목이나 설명으로 찾기" : "단어나 뜻으로 찾기"}" autocomplete="off"><!-- [kh-deck] --></label>
          <div class="vc-filters" role="group" aria-label="걸러 보기">
            <button type="button" class="tp-filter" data-f="all" aria-pressed="true">전체</button>
            <button type="button" class="tp-filter" data-f="unsure" aria-pressed="false">헷갈려요</button>
            <button type="button" class="tp-filter" data-f="known" aria-pressed="false">알아요</button>
            <button type="button" class="tp-filter" data-f="new" aria-pressed="false">안 본 단어</button>
          </div>
        </div>
        <p class="tp-hint" id="vc-lcount" aria-live="polite"></p>
        <div class="vc-list" id="vc-list"></div>
      </section>
      ${dayNav(d)}`, "list");
    const list = app.querySelector("#vc-list");
    const state = (id) => isKnown(id) ? "known" : (DS.srs[id] && DS.srs[id].box <= 2) ? "unsure" : dayRec(d).seen.includes(id) ? "seen" : "new";
    function draw() {
      const qq = q.trim().toLowerCase();
      const rows = ids.map((id) => BY.get(id)).filter((w) => {
        const s = state(w.id);
        if (filter === "unsure" && s !== "unsure") return false;
        if (filter === "known" && s !== "known") return false;
        if (filter === "new" && s !== "new") return false;
        return !qq || w.w.toLowerCase().includes(qq) || w.ko.includes(qq) || (w.syn || []).some((x) => x.toLowerCase().includes(qq))
          || (w.situation || "").includes(qq) || (w.pair || "").includes(qq) || (w.coll || []).some((x) => x.toLowerCase().includes(qq));
      });
      app.querySelector("#vc-lcount").textContent = koText(rows.length === ids.length ? `${ids.length}단어` : `${ids.length}단어 중 ${rows.length}개`); // [kh-deck]
      list.innerHTML = rows.length ? rows.map((w) => `
        <details class="vc-row" data-id="${w.id}">
          <summary>
            <span class="vc-dot s-${state(w.id)}" title="${{ known: "알아요", unsure: "헷갈려요", seen: "봤어요", new: "안 봤어요" }[state(w.id)]}"></span>
            <span class="vc-row-w"><b>${esc(w.w)}</b>${posChip(w.pos)}${KO && w.year ? `<span class="vc-yr">${esc(w.year)}</span>` : ""}</span>
            <span class="vc-row-ko">${esc(w.ko)}</span>
            <span class="vc-row-x">${lvDots(w.lv)}${spkBtn(w.w, w.w + " 발음 듣기", "sm")}</span>
          </summary>
          ${detailHTML(w, { head: false })}
        </details>`).join("") : `<p class="vc-empty">조건에 맞는 단어가 없어요.</p>`;
    }
    list.addEventListener("toggle", (e) => { if (e.target.open) { noteSeen(+e.target.dataset.id); save(); } }, true);
    app.querySelector("#vc-q").addEventListener("input", (e) => { q = e.target.value; draw(); });
    app.querySelectorAll("[data-f]").forEach((b) => b.addEventListener("click", () => {
      filter = b.dataset.f;
      app.querySelectorAll("[data-f]").forEach((x) => x.setAttribute("aria-pressed", x === b));
      draw();
    }));
    draw();
  }

  /* ================================================================ 퀴즈 엔진 */
  function runQuiz(cfg) {
    if (WORDS.length < 4) return renderEmpty(Object.assign({}, cfg, { emptyTitle: "단어가 4개 이상 있어야 퀴즈를 풀 수 있어요", emptyText: "사전이나 단어장 카드에서 단어를 더 담아 보세요." }));
    const qs = buildQuestions(cfg.ids, cfg.n, cfg.only);
    if (!qs.length) return renderEmpty(cfg);
    const t0 = performance.now(), xp0 = S.xp;
    let i = 0, answered = false;
    const results = [];
    setView(`
      <div class="vc-qhead">
        <div>${crumb(cfg.crumb)}<h1 class="vc-qtitle" data-focus>${esc(cfg.title)}</h1></div>
        <a class="tp-btn sm ghost" href="${cfg.back}" aria-label="그만두기">${ic("x")}<span class="lab-hide-sm">그만두기</span></a>
      </div>
      <div class="vc-qbar">
        <span class="vc-qnum" id="vc-qnum"></span>
        <div class="vc-omr" id="vc-omr" aria-hidden="true">${qs.map(() => "<i></i>").join("")}</div>
        <span class="vc-qtime" id="vc-qtime">0:00</span>
      </div>
      <div id="vc-q" data-lk-off></div>`, "quiz");
    const box = app.querySelector("#vc-q");
    const clock = app.querySelector("#vc-qtime");
    const tick = setInterval(() => { clock.textContent = fmtClock(performance.now() - t0); }, 500);
    onCleanup(() => clearInterval(tick));

    function draw() {
      answered = false;
      const q = qs[i], w = BY.get(q.id);
      app.querySelector("#vc-qnum").innerHTML = `<b>${i + 1}</b>/${qs.length}`;
      app.querySelectorAll("#vc-omr i").forEach((el, k) => el.classList.toggle("cur", k === i));
      const showKo = q.type === "meaning" || q.type === "listen";
      let prompt = "";
      if (q.type === "meaning") prompt = `<p class="vc-ask">이 단어의 뜻은?</p><div class="vc-qword"><span class="w">${esc(w.w)}</span>${spkBtn(w.w, "발음 듣기")}</div>${wordMeta(w)}`;
      else if (q.type === "word") prompt = `<p class="vc-ask">이 뜻에 맞는 단어는?</p><div class="vc-qko">${esc(w.ko)}</div><div class="vc-meta">${catTag(w.cat)}${posChip(w.pos)}</div>`;
      else if (q.type === "cloze") prompt = `<p class="vc-ask">빈칸에 알맞은 표현은?</p><p class="vc-qex" id="vc-qex">${exHTML(w, "blank")}</p>`;
      else if (q.type === "pair") prompt = `<p class="vc-ask">빈칸에 맞는 것은? <small>헷갈리는 짝</small></p><p class="vc-qex" id="vc-qex">${exHTML(w, "blank")}</p>${w.ex_ko ? `<p class="vc-qex-ko">${esc(w.ex_ko)}</p>` : ""}`;
      else if (q.type === "reply") prompt = `<p class="vc-ask">이 말에 가장 알맞은 응답은?</p><p class="vc-qline"><span class="spk">A</span><span>${esc(w.ex)}</span>${spkBtn(w.ex, "문장 듣기", "sm")}</p>`;
      else prompt = `<p class="vc-ask">들리는 단어의 뜻은?</p><button type="button" class="vc-listen" data-say="${esc(w.w)}" data-rate="0.85" aria-label="단어 다시 듣기">${ic("spk")}<span>다시 듣기</span></button>`;
      if (KO) prompt = koPrompt(q.type, w, true); // [kh-deck]
      box.innerHTML = `<article class="vc-qcard" data-id="${w.id}" data-type="${q.type}">
          <div class="vc-qtype"><span class="tp-chip">${typeLabel(q.type) /* [kh-deck] */}</span></div>
          <div class="vc-prompt">${prompt}</div>
          <ol class="vc-opts${showKo || KO /* [kh-deck] */ ? " ko" : " en"}${q.type === "reply" ? " reply" : ""}${q.type === "pair" ? " pair" : ""}">${q.opts.map((oid, k) => {
            const o = BY.get(oid);
            return `<li><button type="button" class="vc-opt" data-id="${oid}"><span class="let">${"abcd"[k]}</span><span class="txt">${esc(optText(q.type, o))}</span></button></li>`;
          }).join("")}</ol>
          <div class="vc-fb" id="vc-fb" aria-live="polite"></div>
        </article>`;
      box.querySelectorAll(".vc-opt").forEach((b) => b.addEventListener("click", () => answer(+b.dataset.id)));
      if (q.type === "listen") setTimeout(() => { const b = box.querySelector(".vc-listen"); if (b && qs[i] === q) speak(w.w, b, 0.85); }, 250);
    }
    function answer(oid) {
      if (answered) return;
      answered = true;
      const q = qs[i], w = BY.get(q.id), ok = oid === q.id;
      results.push({ id: q.id, ok, type: q.type });
      box.querySelectorAll(".vc-opt").forEach((b) => {
        b.setAttribute("aria-disabled", "true");
        const bid = +b.dataset.id;
        if (bid === q.id) b.classList.add("is-ans");
        else if (bid === oid) b.classList.add("is-wrong");
        else b.classList.add("is-dim");
      });
      app.querySelectorAll("#vc-omr i")[i].classList.add(ok ? "ok" : "bad");
      if (q.type === "cloze" || q.type === "pair") { const ex = box.querySelector("#vc-qex"); if (ex) ex.innerHTML = exHTML(w, "fill"); }
      if (cfg.onAnswer) cfg.onAnswer(q.id, ok);
      if (ok) gainXP(cfg.xpRight || 2);
      const last = i === qs.length - 1;
      box.querySelector("#vc-fb").innerHTML = `<div class="vc-fb-in ${ok ? "ok" : "bad"}">
          <div class="vc-fb-top"><span class="vc-verdict">${ok ? ic("check") + "정답" : ic("x") + "오답 · 복습함에 넣었어요"}</span>
          <button type="button" class="tp-btn primary" id="vc-next">${last ? "결과 보기" : "다음"}${ic("arrow")}</button></div>
          ${detailHTML(w, { fill: q.type === "cloze" || q.type === "pair" })}
        </div>`;
      const nb = box.querySelector("#vc-next");
      nb.addEventListener("click", next);
      nb.focus({ preventScroll: true });
      const fb = box.querySelector("#vc-fb");
      if (fb.getBoundingClientRect().top > innerHeight - 120) fb.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    }
    function next() {
      if (i < qs.length - 1) { i++; draw(); window.scrollTo({ top: 0 }); box.querySelector(".vc-opt").focus({ preventScroll: true }); }
      else finish();
    }
    function finish() {
      const ms = performance.now() - t0;
      const right = results.filter((r) => r.ok).length;
      const pct = Math.round((right / results.length) * 100);
      const wrong = results.filter((r) => !r.ok).map((r) => r.id);
      const info = cfg.onFinish ? cfg.onFinish({ right, total: results.length, pct, ms, wrong }) || {} : {};
      gainXP(10 + (pct === 100 ? 10 : 0));
      save();
      teardown();
      setView(`
        <div class="vc-qhead"><div>${crumb(cfg.crumb)}<h1 class="vc-qtitle" data-focus>${esc(cfg.title)} 결과</h1></div></div>
        <section class="vc-result">
          <div class="vc-result-top">
            ${ring(right / results.length, 168, 13, `<b>${pct}</b><small>점</small>`, pct >= 90 ? "is-full" : "")}
            <div class="vc-result-body">
              ${info.badge ? `<span class="vc-badge">${ic("star")}${esc(info.badge)}</span>` : ""}
              <h2>${pct === 100 ? "전부 맞혔어요!" : pct >= 90 ? "거의 완벽해요" : pct >= 70 ? "잘했어요" : "조금만 더 해 봐요"}</h2>
              <dl class="vc-rstats">
                <div><dt>맞힌 문제</dt><dd>${right}<small>/${results.length}</small></dd></div>
                <div><dt>걸린 시간</dt><dd>${fmtClock(ms)}</dd></div>
                ${info.best != null ? `<div><dt>최고 점수</dt><dd>${info.best}</dd></div>` : ""}
              </dl>
              <div class="vc-omr big" aria-label="문항별 결과">${results.map((r, k) => `<i class="${r.ok ? "ok" : "bad"}" title="${k + 1}번 ${r.ok ? "정답" : "오답"}"></i>`).join("")}</div>
              ${rewardLine(S.xp - xp0)}
            </div>
          </div>
          ${wrong.length ? `<div class="vc-wrong">
            <h3>틀린 단어 ${wrong.length}개 <span>복습함 1단계에 넣었어요</span></h3>
            <ul>${wrong.map((id) => { const w = BY.get(id); return `<li><b>${esc(w.w)}</b>${spkBtn(w.w, w.w + " 발음 듣기", "sm")}<span>${esc(w.ko)}</span></li>`; }).join("")}</ul>
          </div>` : ""}
          <div class="vc-cta">
            ${wrong.length ? `<button type="button" class="tp-btn primary lg" id="vc-retry-wrong">틀린 ${wrong.length}개 다시 풀기</button>` : ""}
            <button type="button" class="tp-btn lg${wrong.length ? "" : " primary"}" id="vc-retry">다시 풀기</button>
            ${(cfg.links || []).map((l) => `<a class="tp-btn lg ghost" href="${l[0]}">${esc(l[1])}</a>`).join("")}
          </div>
        </section>`, "result");
      const rw = app.querySelector("#vc-retry-wrong");
      if (rw) rw.addEventListener("click", () => runQuiz(Object.assign({}, cfg, { ids: wrong, n: wrong.length, title: cfg.title.replace(/ · 틀린 단어$/, "") + " · 틀린 단어", onFinish: null })));
      app.querySelector("#vc-retry").addEventListener("click", () => runQuiz(cfg));
      focusTitle();
    }
    keyHandler = (e) => {
      const k = e.key.toLowerCase();
      if (!answered) {
        const n = "1234".indexOf(k) >= 0 ? "1234".indexOf(k) : "abcd".indexOf(k);
        if (n >= 0) { const b = box.querySelectorAll(".vc-opt")[n]; if (b) { e.preventDefault(); b.click(); } }
        else if (k === "r" || k === "p") { const s = box.querySelector("[data-say]"); if (s) s.click(); }
      } else if ((k === "enter" || k === " ") && !(e.target && e.target.id === "vc-next")) { e.preventDefault(); next(); }
    };
    draw();
  }
  function renderEmpty(cfg) {
    setView(`<div class="vc-qhead"><div>${crumb(cfg.crumb)}<h1 class="vc-qtitle" data-focus>${esc(cfg.title)}</h1></div></div>
      <div class="vc-finish"><div class="tp-done-ic">${ic("check")}</div><h2>${esc(cfg.emptyTitle || "풀 문제가 없어요")}</h2><p class="tp-hint">${esc(cfg.emptyText || "")}</p>
      <div class="vc-cta center"><a class="tp-btn primary lg" href="${H(``)}">대시보드로</a></div></div>`, "quiz");
  }

  function startDayQuiz(d) {
    const ids = dayIds(d);
    runQuiz({
      title: `Day ${d} 퀴즈`, crumb: [`<a href="${H(`day/${d}`)}">Day ${d}</a>`, "<span>퀴즈</span>"], back: H(`day/${d}`),
      ids, n: Math.min(15, Math.max(10, ids.length), ids.length),
      onAnswer(id, ok) {
        markActive(); noteSeen(id);
        if (!ok) srsWrong(id); else if (DS.srs[id] && DS.srs[id].due <= today()) srsUp(id);
      },
      onFinish(r) {
        const rec = dayRec(d), prev = rec.quizBest;
        rec.quizBest = prev == null ? r.pct : Math.max(prev, r.pct);
        addHistory("quiz", r.pct, { day: d });
        return { best: rec.quizBest, badge: prev == null ? "첫 기록" : r.pct > prev ? "최고 점수 갱신" : "" };
      },
      links: [[H(`day/${d}`), `Day ${d} 카드`], d < NDAYS ? [H(`day/${d + 1}`), `Day ${d + 1}로`] : [H(""), "대시보드"]]
    });
  }

  /* ================================================================ 복습 (SRS) */
  function renderReview() {
    const due = dueIds();
    const boxes = boxCounts();
    const total = boxes.reduce((a, b) => a + b, 0);
    const t = today();
    const upcoming = Object.keys(DS.srs).filter((id) => BY.has(+id) && DS.srs[id].due > t).map((id) => DS.srs[id].due).sort();
    const max = Math.max(1, ...boxes);
    const lab = ["", "오늘", "1일 뒤", "3일 뒤", "7일 뒤", "14일 뒤"];
    const sample = due.slice(0, 40);
    setView(`
      <div class="tp-runhead vc-head"><div>${crumb(["<span>복습</span>"])}<h1 class="tp-h1" data-focus>복습함</h1>
        <p class="tp-hint">‘헷갈려요’를 누르거나 퀴즈에서 틀린 단어는 1단계로 들어가요. 맞히면 한 칸씩 올라가고, 틀리면 다시 1단계로.</p></div></div>
      <section class="vc-review-top">
        <div class="vc-due">
          ${ring(total ? 1 - due.length / total : 1, 140, 12, `<b>${due.length}</b><small>오늘 복습</small>`, due.length ? "" : "is-full")}
          <div>
            <h2>${due.length ? `오늘 복습할 단어 ${due.length}개` : total ? "오늘 복습 끝!" : "아직 복습함이 비어 있어요"}</h2>
            <p class="tp-hint">${due.length ? `한 번에 최대 20문제씩 풀어요.` : upcoming.length ? `다음 복습: ${upcoming[0].slice(5).replace("-", "월 ")}일 (${upcoming.filter((x) => x === upcoming[0]).length}개)` : "Day 카드에서 ‘헷갈려요’를 누르거나 퀴즈를 풀면 여기에 쌓여요."}</p>
            <div class="vc-cta">
              ${due.length ? `<a class="tp-btn primary lg" href="${H(`review/quiz`)}">복습 시작${ic("arrow")}</a>` : `<a class="tp-btn primary lg" href="${H(`day/${currentDay()}`)}">Day ${currentDay()} 학습하기</a>`}
              ${total >= 6 ? `<a class="tp-btn lg" href="${H(`game/match?scope=review`)}">복습함으로 짝맞추기</a>` : ""}
            </div>
          </div>
        </div>
        <ol class="vc-leitner" aria-label="복습 상자">
          ${[1, 2, 3, 4, 5].map((b) => `<li style="--h:${(boxes[b] / max) * 100}%"><span class="cnt">${boxes[b]}</span><span class="col"><i></i></span><b>${b}단계</b><small>${lab[b]}</small></li>`).join("")}
        </ol>
      </section>
      ${sample.length ? `<section class="tp-sec"><div class="tp-sec-h"><h2>오늘 복습할 단어</h2><span>${due.length} words</span></div>
        <div class="vc-chips">${sample.map((id) => { const w = BY.get(id); return `<span class="vc-wchip" title="${esc(w.ko)}"><i class="b${DS.srs[id].box}"></i>${esc(w.w)}<small>${esc(KO ? w.year || w.pos : firstKo(w.ko)) /* [kh-deck] */}</small></span>`; }).join("")}${due.length > sample.length ? `<span class="vc-wchip more">+${due.length - sample.length}</span>` : ""}</div></section>` : ""}
    `, "review");
  }
  function startReviewQuiz() {
    const due = dueIds();
    // 낮은 단계(자주 틀린 것)부터
    due.sort((a, b) => DS.srs[a].box - DS.srs[b].box || Math.random() - 0.5);
    const ids = due.slice(0, 20);
    runQuiz({
      title: "오늘의 복습", crumb: [`<a href="${H("review")}">복습</a>`, "<span>퀴즈</span>"], back: H("review"),
      ids, n: ids.length, emptyTitle: "오늘 복습할 단어가 없어요", emptyText: "Day를 학습하거나 퀴즈를 풀면 복습할 단어가 생겨요.",
      xpRight: 3,
      onAnswer(id, ok) { markActive(); if (ok) srsUp(id); else srsWrong(id); },
      onFinish(r) { addHistory("review", r.pct); const left = dueIds().length; return { badge: left ? `남은 복습 ${left}개` : "오늘 복습 완료" }; },
      links: [[H("review"), "복습함"], [H(""), "대시보드"]]
    });
  }

  /* ================================================================ 미니 게임 */
  function scopeIds(scope) {
    if (!scope) return [];
    if (scope === "review") {
      const ids = Object.keys(DS.srs).map(Number).filter((id) => BY.has(id));
      const weak = ids.filter((id) => DS.srs[id].box <= 3);
      return weak.length >= 6 ? weak : ids;
    }
    let m = /^d(\d+)$/.exec(scope);
    if (m) return dayIds(Math.min(NDAYS, Math.max(1, +m[1])));
    m = /^r(\d+)-(\d+)$/.exec(scope);
    if (m) {
      let a = Math.min(NDAYS, Math.max(1, +m[1])), b = Math.min(NDAYS, Math.max(1, +m[2]));
      if (a > b) [a, b] = [b, a];
      let out = []; for (let d = a; d <= b; d++) out = out.concat(dayIds(d));
      return out;
    }
    return [];
  }
  const scopeLabel = (s) => s === "review" ? "복습함" : /^d\d+$/.test(s) ? "Day " + s.slice(1) : /^r(\d+)-(\d+)$/.test(s) ? s.slice(1).replace("-", "–").replace(/^/, "Day ") : "";

  function renderGameSetup(kind, scope) {
    const cur = currentDay();
    const G = GAMES[kind], need = G.need;
    const revN = scopeIds("review").length;
    let mode = scope === "review" ? "review" : scope && scope[0] === "r" ? "range" : "day";
    const m1 = scope && /^d(\d+)$/.exec(scope), m2 = scope && /^r(\d+)-(\d+)$/.exec(scope);
    const dayOpts = (sel) => Array.from({ length: NDAYS }, (_, k) => `<option value="${k + 1}"${k + 1 === sel ? " selected" : ""}>Day ${k + 1}</option>`).join("");
    const rec = G.rec();
    const ch = challengeToday();
    setView(`
      <div class="tp-runhead vc-head"><div>${crumb([`<span>${G.t}</span>`])}<h1 class="tp-h1" data-focus>${G.t}</h1><p class="tp-hint">${gameTxt(kind, "desc") /* [kh-deck] */}</p></div>
        <span class="vc-recchip${rec ? "" : " none"}">${ic(G.recIc || "star")}${rec ? rec[0] + " " + rec[1] : "아직 기록 없음"}</span></div>
      ${ch.g === kind ? `<p class="vc-chline${chalDone() ? " is-done" : ""}">${ic("target")}<span><b>오늘의 챌린지</b> ${esc(ch.t)}${chalDone() ? " · 달성 완료" : ` · 달성하면 +${CHAL_XP} XP`}</span></p>` : ""}
      <section class="vc-setup">
        <h2 class="vc-setup-h">어떤 단어로 할까요?</h2>
        <div class="vc-scopes" role="radiogroup" aria-label="범위">
          <label class="vc-scope"><input type="radio" name="sc" value="day"${mode === "day" ? " checked" : ""}><span class="vc-scope-b"><b>Day 하나</b><select id="sc-d" aria-label="Day 선택">${dayOpts(m1 ? +m1[1] : cur)}</select></span></label>
          <label class="vc-scope"><input type="radio" name="sc" value="range"${mode === "range" ? " checked" : ""}><span class="vc-scope-b"><b>여러 Day</b><span class="vc-range"><select id="sc-a" aria-label="시작 Day">${dayOpts(m2 ? +m2[1] : 1)}</select><span>~</span><select id="sc-b" aria-label="끝 Day">${dayOpts(m2 ? +m2[2] : Math.max(1, cur))}</select></span></span></label>
          <label class="vc-scope${revN < need ? " is-off" : ""}"><input type="radio" name="sc" value="review"${mode === "review" ? " checked" : ""}${revN < need ? " disabled" : ""}><span class="vc-scope-b"><b>복습함</b><span class="tp-hint">${revN < need ? `단어가 ${need}개 이상 모이면 열려요 (지금 ${revN}개)` : `헷갈리는 단어 ${revN}개`}</span></span></label>
        </div>
        <div class="vc-cta"><button type="button" class="tp-btn primary lg" id="vc-start">${ic("play")}시작하기</button><span class="tp-hint" id="vc-scope-n"></span></div>
      </section>`, "setup");
    const val = () => {
      const m = (app.querySelector('input[name="sc"]:checked') || {}).value || "day";
      if (m === "review") return "review";
      if (m === "range") return "r" + app.querySelector("#sc-a").value + "-" + app.querySelector("#sc-b").value;
      return "d" + app.querySelector("#sc-d").value;
    };
    const upd = () => {
      const n = scopeIds(val()).length;
      app.querySelector("#vc-scope-n").textContent = koText(`${scopeLabel(val())} · ${n}단어`); // [kh-deck]
      app.querySelector("#vc-start").disabled = n < need;
    };
    app.querySelectorAll(".vc-scope select").forEach((s) => s.addEventListener("change", () => { s.closest(".vc-scope").querySelector("input").checked = true; upd(); }));
    app.querySelectorAll('input[name="sc"]').forEach((r) => r.addEventListener("change", upd));
    app.querySelector("#vc-start").addEventListener("click", () => {
      const sc = val();
      history.replaceState(null, "", H(`game/${kind}?scope=${sc}`));
      PLAY[kind](sc);
    });
    upd();
  }

  function gameHead(title, scope, kind) {
    return `<div class="vc-qhead"><div>${crumb([`<a href="${H(`game/${kind}?scope=${scope}`)}">${title}</a>`, `<span>${esc(scopeLabel(scope))}</span>`])}<h1 class="vc-qtitle" data-focus>${title}</h1></div>
      <a class="tp-btn sm ghost" href="${H(`game/${kind}?scope=${scope}`)}" aria-label="그만두기">${ic("x")}<span class="lab-hide-sm">그만두기</span></a></div>`;
  }

  /* 60초 스피드 퀴즈 */
  function playSpeed(scope) {
    teardown();
    const ids = scopeIds(scope);
    const DUR = Math.max(1000, +window.__VOCA_SPEED_MS || 60000), xp0 = S.xp;
    let score = 0, combo = 0, maxCombo = 0, right = 0, total = 0, over = false, lock = false;
    const missed = new Set();
    let bag = [];
    const nextId = () => { if (!bag.length) bag = shuffle(ids.slice()); return bag.pop(); };
    const mult = () => Math.min(4, 1 + Math.floor(combo / 3));
    setView(`${gameHead("60초 스피드 퀴즈", scope, "speed")}
      <section class="vc-speed" data-lk-off>
        <div class="vc-hud">
          <div class="vc-hud-time"><span id="sp-t">${Math.ceil(DUR / 1000)}</span><small>초</small></div>
          <div class="vc-hud-score"><small>점수</small><b id="sp-s">0</b></div>
          <div class="vc-hud-combo" id="sp-c"><small>콤보</small><b>×1</b></div>
        </div>
        <div class="vc-timebar"><i id="sp-bar"></i></div>
        <div id="sp-q"></div>
      </section>`, "game");
    const qEl = app.querySelector("#sp-q"), tEl = app.querySelector("#sp-t"), bar = app.querySelector("#sp-bar");
    const sEl = app.querySelector("#sp-s"), cEl = app.querySelector("#sp-c");
    const tEnd = performance.now() + DUR;
    const timer = setInterval(() => {
      const left = tEnd - performance.now();
      tEl.textContent = Math.max(0, Math.ceil(left / 1000));
      bar.style.transform = `scaleX(${Math.max(0, left / DUR)})`;
      app.querySelector(".vc-hud-time").classList.toggle("low", left < 10000);
      if (left <= 0) end();
    }, 100);
    onCleanup(() => clearInterval(timer));
    let cur = null;
    function draw() {
      cur = nextId();
      const w = BY.get(cur);
      const opts = shuffle([cur].concat(distractors(cur, 3, "ko")));
      qEl.innerHTML = `<div class="vc-sq" data-id="${cur}">
        <div class="vc-qword"><span class="w">${esc(w.w)}</span></div>${wordMeta(w)}
        <div class="vc-sopts">${opts.map((o, k) => `<button type="button" class="vc-sopt" data-id="${o}"><span class="let">${k + 1}</span><span class="txt">${esc(BY.get(o).ko)}</span></button>`).join("")}</div>
      </div>`;
      qEl.querySelectorAll(".vc-sopt").forEach((b) => b.addEventListener("click", () => pick(+b.dataset.id, b)));
      lock = false;
    }
    function pick(oid, btn) {
      if (lock || over) return;
      lock = true; total++;
      const ok = oid === cur;
      if (ok) {
        right++; combo++; maxCombo = Math.max(maxCombo, combo);
        const gain = 10 * mult();
        score += gain;
        btn.classList.add("is-ans");
        const pop = document.createElement("span"); pop.className = "vc-pop"; pop.textContent = "+" + gain; btn.appendChild(pop);
      } else {
        combo = 0; missed.add(cur);
        btn.classList.add("is-wrong");
        const a = qEl.querySelector(`.vc-sopt[data-id="${cur}"]`); if (a) a.classList.add("is-ans");
      }
      sEl.textContent = num(score);
      cEl.innerHTML = `<small>콤보</small><b>×${mult()}</b>`;
      cEl.classList.toggle("hot", mult() > 1);
      cEl.classList.remove("bump"); void cEl.offsetWidth; if (ok && combo % 3 === 0) cEl.classList.add("bump");
      setTimeout(() => { if (!over) draw(); }, ok ? 260 : 750);
    }
    function end() {
      if (over) return;
      over = true;
      clearInterval(timer);
      const prev = S.games.speedBest || 0;
      const isBest = score > prev;
      if (isBest) S.games.speedBest = score;
      missed.forEach((id) => srsWrong(id));
      addHistory("speed", score, { scope, right, total });
      const ch = finishGame("speed", { score, right, active: total > 0 }, total ? 5 + right * 2 + (isBest ? 10 : 0) : 0);
      teardown();
      setView(`${gameHead("60초 스피드 퀴즈", scope, "speed")}
        <section class="vc-result game">
          <div class="vc-result-top">
            ${ring(total ? right / total : 0, 168, 13, `<b>${num(score)}</b><small>점</small>`, isBest && score ? "is-full" : "")}
            <div class="vc-result-body">
              ${isBest && score ? `<span class="vc-badge">${ic("star")}최고 기록!</span>` : `<span class="vc-badge muted">최고 ${num(S.games.speedBest)}점</span>`}
              <h2>${score >= 300 ? "번개 같은 손!" : score >= 150 ? "좋은 리듬이에요" : "한 번 더?"}</h2>
              <dl class="vc-rstats">
                <div><dt>맞힌 문제</dt><dd>${right}<small>/${total}</small></dd></div>
                <div><dt>정확도</dt><dd>${total ? Math.round((right / total) * 100) : 0}<small>%</small></dd></div>
                <div><dt>최대 콤보</dt><dd>${maxCombo}</dd></div>
              </dl>
              ${rewardLine(S.xp - xp0, ch)}
            </div>
          </div>
          ${missed.size ? `<div class="vc-wrong"><h3>놓친 단어 ${missed.size}개 <span>복습함 1단계에 넣었어요</span></h3><ul>${[...missed].map((id) => { const w = BY.get(id); return `<li><b>${esc(w.w)}</b>${spkBtn(w.w, w.w + " 발음 듣기", "sm")}<span>${esc(w.ko)}</span></li>`; }).join("")}</ul></div>` : ""}
          <div class="vc-cta">
            <button type="button" class="tp-btn primary lg" id="vc-again">${ic("repeat")}다시 하기</button>
            <a class="tp-btn lg" href="${H(`game/speed?scope=${scope}`)}">범위 바꾸기</a>
            <a class="tp-btn lg ghost" href="${H(``)}">대시보드</a>
          </div>
        </section>`, "result");
      app.querySelector("#vc-again").addEventListener("click", () => playSpeed(scope));
      focusTitle();
    }
    keyHandler = (e) => {
      const n = "1234".indexOf(e.key);
      if (n >= 0) { const b = qEl.querySelectorAll(".vc-sopt")[n]; if (b) { e.preventDefault(); b.click(); } }
    };
    window.__vocaSpeedEnd = end;
    onCleanup(() => { if (window.__vocaSpeedEnd === end) delete window.__vocaSpeedEnd; });
    draw();
    const first = qEl.querySelector(".vc-sopt"); if (first) first.focus({ preventScroll: true });
  }

  /* 짝맞추기 */
  function playMatch(scope) {
    teardown();
    const all = shuffle(scopeIds(scope).slice());
    const pick = [], seenKo = new Set();
    for (const id of all) { const k = firstKo(BY.get(id).ko); if (seenKo.has(k)) continue; seenKo.add(k); pick.push(id); if (pick.length === 6) break; }
    const left = shuffle(pick.slice()), right = shuffle(pick.slice());
    const PEN = 2000, xp0 = S.xp;
    let t0 = 0, tick = null, sel = null, matched = 0, miss = 0, over = false;
    setView(`${gameHead("짝맞추기", scope, "match")}
      <section class="vc-match" data-lk-off>
        <div class="vc-hud">
          <div class="vc-hud-time"><span id="mt-t">0.0</span><small>초</small></div>
          <div class="vc-hud-score"><small>짝</small><b id="mt-n">0/${pick.length}</b></div>
          <div class="vc-hud-combo"><small>실수</small><b id="mt-m">0</b></div>
        </div>
        <p class="tp-hint vc-match-hint">${KO ? "항목을 누르고 알맞은 설명을 누르세요" : "단어를 누르고 알맞은 뜻을 누르세요"}. 순서는 상관없어요.</p><!-- [kh-deck] -->
        <div class="vc-board">
          <div class="vc-col" aria-label="단어">${left.map((id) => `<button type="button" class="vc-mcard en" data-side="L" data-id="${id}">${esc(BY.get(id).w)}</button>`).join("")}</div>
          <div class="vc-col" aria-label="뜻">${right.map((id) => `<button type="button" class="vc-mcard ko" data-side="R" data-id="${id}">${esc(BY.get(id).ko)}</button>`).join("")}</div>
        </div>
      </section>`, "game");
    const tEl = app.querySelector("#mt-t");
    const elapsed = () => (t0 ? performance.now() - t0 : 0) + miss * PEN;
    function start() { if (t0) return; t0 = performance.now(); tick = setInterval(() => { tEl.textContent = fmtSec(elapsed()); }, 100); }
    onCleanup(() => clearInterval(tick));
    app.querySelectorAll(".vc-mcard").forEach((b) => b.addEventListener("click", () => tap(b)));
    function tap(b) {
      if (over || b.classList.contains("is-done")) return;
      start();
      if (!sel) { sel = b; b.classList.add("is-sel"); b.setAttribute("aria-pressed", "true"); return; }
      if (sel === b) { b.classList.remove("is-sel"); b.removeAttribute("aria-pressed"); sel = null; return; }
      if (sel.dataset.side === b.dataset.side) { sel.classList.remove("is-sel"); sel.removeAttribute("aria-pressed"); sel = b; b.classList.add("is-sel"); b.setAttribute("aria-pressed", "true"); return; }
      const a = sel; sel = null;
      a.classList.remove("is-sel"); a.removeAttribute("aria-pressed");
      if (a.dataset.id === b.dataset.id) {
        [a, b].forEach((x) => { x.classList.add("is-ok"); x.disabled = true; setTimeout(() => x.classList.add("is-done"), 380); });
        matched++;
        app.querySelector("#mt-n").textContent = `${matched}/${pick.length}`;
        if (matched === pick.length) setTimeout(finish, 420);
      } else {
        miss++;
        app.querySelector("#mt-m").textContent = miss;
        tEl.textContent = fmtSec(elapsed());
        [a, b].forEach((x) => { x.classList.remove("is-bad"); void x.offsetWidth; x.classList.add("is-bad"); setTimeout(() => x.classList.remove("is-bad"), 500); });
        srsWrong(+(a.dataset.side === "L" ? a : b).dataset.id);
      }
    }
    function finish() {
      over = true; clearInterval(tick);
      const ms = elapsed();
      const prev = S.games.matchBest;
      const isBest = !prev || ms < prev;
      if (isBest) S.games.matchBest = Math.round(ms);
      addHistory("match", Math.round(ms), { scope, miss });
      pick.forEach((id) => noteSeen(id));
      const ch = finishGame("match", { ms, miss }, 12 + (miss === 0 ? 6 : 0) + (isBest ? 10 : 0));
      teardown();
      setView(`${gameHead("짝맞추기", scope, "match")}
        <section class="vc-result game">
          <div class="vc-result-top">
            ${ring(1, 168, 13, `<b>${fmtSec(ms)}</b><small>초</small>`, isBest ? "is-full" : "")}
            <div class="vc-result-body">
              ${isBest ? `<span class="vc-badge">${ic("star")}최단 기록!</span>` : `<span class="vc-badge muted">최단 ${fmtSec(S.games.matchBest)}초</span>`}
              <h2>${miss === 0 ? "실수 없이 완벽해요" : "6쌍 모두 맞췄어요"}</h2>
              <dl class="vc-rstats">
                <div><dt>기록</dt><dd>${fmtSec(ms)}<small>초</small></dd></div>
                <div><dt>실수</dt><dd>${miss}<small>번 (+${miss * 2}초)</small></dd></div>
              </dl>
              ${rewardLine(S.xp - xp0, ch)}
            </div>
          </div>
          <div class="vc-wrong pairs"><h3>이번 판 단어</h3><ul>${pick.map((id) => { const w = BY.get(id); return `<li><b>${esc(w.w)}</b>${spkBtn(w.w, w.w + " 발음 듣기", "sm")}<span>${esc(w.ko)}</span></li>`; }).join("")}</ul></div>
          <div class="vc-cta">
            <button type="button" class="tp-btn primary lg" id="vc-again">${ic("repeat")}다음 판</button>
            <a class="tp-btn lg" href="${H(`game/match?scope=${scope}`)}">범위 바꾸기</a>
            <a class="tp-btn lg ghost" href="${H(``)}">대시보드</a>
          </div>
        </section>`, "result");
      app.querySelector("#vc-again").addEventListener("click", () => playMatch(scope));
      focusTitle();
    }
  }

  /* ================================================================ 게임 목록 */
  const GAME_KEYS = ["speed", "match", "spell", "rain", "memory", "survival"];
  const GAMES = {
    speed: {
      t: "60초 스피드 퀴즈", short: "스피드", ic: "bolt", need: 4, recIc: "star",
      desc: "단어를 보고 뜻을 고르세요. 3번 연속으로 맞힐 때마다 배수가 올라가요(최대 ×4). 틀리면 배수가 처음으로.",
      card: "단어를 보고 뜻을 빠르게. 연속으로 맞히면 점수가 2배, 3배로.",
      rec: () => S.games.speedBest ? ["최고", num(S.games.speedBest)] : null
    },
    match: {
      t: "짝맞추기", short: "짝맞추기", ic: "grid", need: 6, recIc: "clock",
      desc: "단어 카드 6장과 뜻 카드 6장을 짝지어요. 하나씩 눌러서 맞추면 사라져요. 틀리면 2초가 더해져요.",
      card: "단어 6개와 뜻 6개를 짝지어요. 최단 기록에 도전!",
      rec: () => S.games.matchBest ? ["최단", fmtSec(S.games.matchBest) + "초"] : null
    },
    spell: {
      t: "철자 맞추기", short: "철자", ic: "pen", need: 4, recIc: "star",
      desc: "뜻과 예문을 보고 영어 철자를 직접 입력해요. 두 번까지 쓸 수 있고, 힌트를 쓰면 점수가 조금 깎여요. 10문제, 100점 만점.",
      card: "뜻과 예문을 보고 철자를 직접 써요. 손으로 쓴 단어가 오래 남아요.",
      rec: () => S.games.spellBest ? ["최고", S.games.spellBest + "점"] : null
    },
    rain: {
      t: "단어 비", short: "단어 비", ic: "rain", need: 6, recIc: "star",
      desc: "위에서 한국어 뜻이 떨어져요. 바닥에 닿기 전에 영어 단어를 입력하세요. 놓치면 하트가 하나씩 줄고, 맞힐수록 빨라져요.",
      card: "떨어지는 뜻을 보고 영어로 타이핑. 바닥에 닿기 전에!",
      rec: () => S.games.rainBest ? ["최고", num(S.games.rainBest)] : null
    },
    memory: {
      t: "기억력 카드", short: "기억력", ic: "memory", need: 6, recIc: "clock",
      desc: "뒤집힌 카드 12장 속에서 단어와 뜻의 짝을 찾아요. 두 장씩 뒤집고, 적은 횟수로 끝낼수록 좋은 기록이에요.",
      card: "카드 12장을 두 장씩 뒤집어 단어와 뜻의 짝 찾기.",
      rec: () => S.games.memoryBest ? ["최소", S.games.memoryBest.moves + "번"] : null
    },
    pair: {
      t: "둘 중 고르기", short: "둘 중", ic: "shuffle", need: 2, recIc: "star", kinds: ["confusable"],
      desc: "예문의 빈칸에 들어갈 말을 헷갈리는 짝 가운데서 골라요. 20문제, 고를 때마다 둘을 가르는 기준을 바로 보여 줘요.",
      card: "affect일까 effect일까? 예문 빈칸에 맞는 짝을 골라요.",
      rec: () => S.games.pairBest ? ["최고", S.games.pairBest + "점"] : null
    },
    reply: {
      t: "알맞은 응답 고르기", short: "응답", ic: "spk", need: 4, recIc: "star", kinds: ["spoken"],
      desc: "TEPS 청해 Part 1처럼, 한 줄을 듣고(읽고) 이어질 가장 자연스러운 응답을 골라요. 20문제.",
      card: "한 줄을 듣고 가장 자연스러운 응답 고르기 — 청해 Part 1 연습.",
      rec: () => S.games.replyBest ? ["최고", S.games.replyBest + "점"] : null
    },
    survival: {
      t: "서바이벌", short: "서바이벌", ic: "heart", need: 4, recIc: "flame",
      desc: "하트 3개로 끝없이 이어지는 4지선다. 맞힐수록 어려운 단어가 나와요. 몇 개까지 연속으로 맞힐 수 있을까요?",
      card: "하트 3개로 버티는 무한 4지선다. 갈수록 어려워져요.",
      rec: () => S.games.survivalBest ? ["최고", num(S.games.survivalBest)] : null
    }
  };

  /** 이 덱에서 쓸 수 있는 게임: 공통 6종 + 덱 전용(혼동 어휘 → 둘 중 고르기, 구어 표현 → 알맞은 응답) */
  function deckGameKeys() {
    if (KO) return KO_GAMES.slice(); // [kh-deck] 영어 타이핑 게임(철자·단어 비) 제외
    const extra = Object.keys(GAMES).filter((k) => GAMES[k].kinds && GAMES[k].kinds.includes(KIND));
    return extra.concat(GAME_KEYS);
  }
  /** 덱 전용 연습: 퀴즈 엔진으로 한 유형만 20문제 */
  function playDrill(kind, scope) {
    teardown();
    const G = GAMES[kind], type = kind === "pair" ? "pair" : "reply";
    const ids = scopeIds(scope).filter((id) => { const w = BY.get(id); return type === "pair" ? !!w.pair : !!w.response; });
    const bestKey = kind + "Best";
    runQuiz({
      title: G.t, crumb: [`<a href="${H(`game/${kind}?scope=${scope}`)}">${G.t}</a>`, `<span>${esc(scopeLabel(scope))}</span>`], back: H(`game/${kind}?scope=${scope}`),
      ids, n: Math.min(20, ids.length), only: [type], xpRight: 2,
      onAnswer(id, ok) { markActive(); noteSeen(id); if (!ok) srsWrong(id); else if (DS.srs[id] && DS.srs[id].due <= today()) srsUp(id); },
      onFinish(r) {
        const prev = S.games[bestKey] || 0;
        if (r.pct > prev) S.games[bestKey] = r.pct;
        addHistory(kind, r.pct, { scope, right: r.right, total: r.total });
        finishGame(kind, { score: r.pct, right: r.right }, 4);
        return { best: S.games[bestKey], badge: r.pct > prev ? "최고 기록" : "" };
      },
      links: [[H(`game/${kind}?scope=${scope}`), "범위 바꾸기"], [H(""), "대시보드"]]
    });
  }
  PLAY_EXTRA = { pair: (sc) => playDrill("pair", sc), reply: (sc) => playDrill("reply", sc) };

  /* ================================================================ 성장: XP · 레벨 · 배지 · 오늘의 챌린지 */
  const LV_NEED = (n) => 80 + 40 * n; // n레벨 → n+1레벨에 필요한 XP
  function lvInfo(xp) {
    let n = 1, rest = Math.max(0, Math.floor(xp || 0));
    while (rest >= LV_NEED(n)) { rest -= LV_NEED(n); n++; }
    return { n, cur: rest, need: LV_NEED(n) };
  }
  let toastBox = null;
  function celebrate(kind, title, sub, icon) {
    try {
      if (!toastBox || !toastBox.isConnected) {
        toastBox = document.createElement("div");
        toastBox.className = "vc-toasts";
        toastBox.setAttribute("role", "status");
        toastBox.setAttribute("aria-live", "polite");
        document.body.appendChild(toastBox);
      }
      const el = document.createElement("div");
      el.className = "vc-toast is-" + kind;
      el.innerHTML = `<span class="vc-toast-ic">${ic(icon || (kind === "lv" ? "star" : kind === "ch" ? "target" : "medal"))}</span><span class="vc-toast-b"><b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</span>`;
      toastBox.appendChild(el);
      while (toastBox.children.length > 3) toastBox.firstChild.remove();
      setTimeout(() => { el.classList.add("out"); setTimeout(() => el.remove(), 450); }, 3800);
    } catch (e) {}
  }
  function gainXP(n) {
    n = Math.round(n);
    if (!(n > 0)) return 0;
    const before = lvInfo(S.xp).n;
    S.xp += n;
    const t = today();
    if (S.xpDay.date !== t) S.xpDay = { date: t, n: 0 };
    S.xpDay.n += n;
    const after = lvInfo(S.xp).n;
    if (after > before) celebrate("lv", `레벨 ${after} 달성`, `누적 ${num(S.xp)} XP`);
    return n;
  }
  const xpToday = () => (S.xpDay.date === today() ? S.xpDay.n : 0);
  const seenIn = (days) => Object.values(days || {}).reduce((a, r) => a + (r.seen ? r.seen.length : 0), 0);
  const seenTotal = () => seenIn(S.days) + Object.values(S.decks).reduce((a, x) => a + seenIn(x.days), 0);   // 모든 덱
  const played = (k) => (S.games.plays[k] || 0) > 0 || (k === "speed" && S.games.speedBest > 0) || (k === "match" && !!S.games.matchBest);
  const BADGES = [
    { id: "day1", t: "첫 Day 완료", d: "Day 하나의 카드를 끝까지 보기", ic: "check",
      ok: () => { for (let d = 1; d <= NDAYS; d++) { const s = dayStatus(d); if (s === "done" || s === "mastered") return true; } return false; } },
    { id: "perfect", t: "퀴즈 만점", d: "Day 퀴즈에서 100점", ic: "star", ok: () => Object.values(DS.days).some((r) => r.quizBest === 100) },
    { id: "streak3", t: "3일 연속", d: "3일 연속으로 학습하기", ic: "flame", ok: () => streakNow() >= 3 },
    { id: "streak7", t: "7일 연속", d: "7일 연속으로 학습하기", ic: "flame", ok: () => streakNow() >= 7 },
    { id: "seen300", t: "300단어 학습", d: "카드·목록·퀴즈로 300단어 보기", ic: "cards", ok: () => seenTotal() >= 300 },
    { id: "master100", t: "100단어 마스터", d: "복습 상자 4단계 이상에 100단어", ic: "box", ok: () => masteredCount() >= 100 },
    { id: "chal", t: "첫 챌린지", d: "오늘의 챌린지 달성하기", ic: "target", ok: () => S.chal.count >= 1 },
    { id: "lv5", t: "레벨 5", d: "레벨 5 달성하기", ic: "medal", ok: () => lvInfo(S.xp).n >= 5 }
  ].concat(GAME_KEYS.map((k) => ({ id: "g-" + k, t: GAMES[k].short + " 첫 기록", d: GAMES[k].t + " 한 판 끝내기", ic: GAMES[k].ic, ok: () => played(k) })));
  const BADGE_XP = 20;
  function checkBadges(silent) {
    for (let loop = 0; loop < 3; loop++) {
      const got = BADGES.filter((b) => !S.badges[b.id] && b.ok());
      if (!got.length) return;
      got.forEach((b) => {
        S.badges[b.id] = today();
        if (!silent) { gainXP(BADGE_XP); celebrate("badge", "배지 획득 · " + b.t, `${b.d} · +${BADGE_XP} XP`, b.ic); }
      });
    }
  }

  /* 오늘의 챌린지: 날짜로 여섯 게임을 돌아가며 고른다 (이어지는 날은 겹치지 않는다) */
  const CHAL = [
    { g: "spell", t: "철자 맞추기에서 8문제 이상 맞히기", ok: (r) => r.right >= 8 },
    { g: "speed", t: "60초 스피드 퀴즈 200점 넘기기", ok: (r) => r.score >= 200 },
    { g: "memory", t: "기억력 카드를 18번 안에 끝내기", ok: (r) => r.moves <= 18 },
    { g: "survival", t: "서바이벌에서 12개 연속 맞히기", ok: (r) => r.maxStreak >= 12 },
    { g: "match", t: "짝맞추기를 20초 안에 끝내기", ok: (r) => r.ms <= 20000 },
    { g: "rain", t: "단어 비에서 12단어 막아내기", ok: (r) => r.right >= 12 }
  ];
  const CHAL_XP = 50;
  function challengeToday() {
    const forced = window.__VOCA_CHALLENGE && CHAL.find((c) => c.g === window.__VOCA_CHALLENGE);
    if (forced) return forced;
    const [y, m, d] = today().split("-").map(Number);
    const n = Math.round(Date.UTC(y, m - 1, d) / 86400000);
    return CHAL[((n * 5 + Math.floor(n / 6)) % 6 + 6) % 6];
  }
  const chalDone = () => S.chal.date === today() && !!S.chal.done && (!S.chal.g || S.chal.g === challengeToday().g);
  function challengeHit(kind, r) {
    const c = challengeToday();
    if (c.g !== kind || chalDone() || !c.ok(r)) return false;
    S.chal = { date: today(), done: true, g: c.g, count: (S.chal.count || 0) + 1 };
    gainXP(CHAL_XP);
    celebrate("ch", "오늘의 챌린지 달성", `${c.t} · +${CHAL_XP} XP`);
    return true;
  }
  /** 게임 한 판이 끝났을 때 공통 처리: 판 수·연속 학습·XP·챌린지·배지·저장 */
  function finishGame(kind, r, xp) {
    if (r.active !== false) {
      S.games.plays[kind] = (S.games.plays[kind] || 0) + 1;
      markActive();
    }
    gainXP(xp);
    const ch = r.active === false ? false : challengeHit(kind, r);
    save();
    return ch;
  }
  function rewardLine(xp, ch) {
    const L = lvInfo(S.xp);
    return `<p class="vc-reward">${xp > 0 ? `<span class="xp">+${num(xp)} XP</span>` : ""}<span class="lvl">레벨 ${L.n}<i style="--p:${((L.cur / L.need) * 100).toFixed(1)}%"></i>${L.cur}/${L.need}</span>${ch ? `<span class="ch">${ic("target")}오늘의 챌린지 달성</span>` : ""}</p>`;
  }
  function growHTML(chal) {
    const L = lvInfo(S.xp), G = GAMES[chal.g], done = chalDone();
    return `<section class="vc-grow" aria-label="레벨과 오늘의 챌린지">
      <article class="vc-level">
        <div class="vc-lvnum" aria-hidden="true"><small>LV</small><b>${L.n}</b></div>
        <div class="vc-lvbody">
          <div class="vc-lvrow"><b>레벨 ${L.n}</b><span>${num(S.xp)} XP</span></div>
          <div class="vc-xpbar" role="progressbar" aria-label="다음 레벨까지" aria-valuemin="0" aria-valuemax="${L.need}" aria-valuenow="${L.cur}"><i style="width:${(L.cur / L.need) * 100}%"></i></div>
          <span class="sub">다음 레벨까지 ${L.need - L.cur} XP${xpToday() ? ` · 오늘 <b>+${num(xpToday())}</b>` : ""}</span>
        </div>
      </article>
      <a class="vc-chal${done ? " is-done" : ""}" href="${KO && !deckGameKeys().includes(chal.g) ? "#/game/" + chal.g /* [kh-deck] 영어 게임 챌린지는 TEPS 덱에서 */ : H(`game/${chal.g}`)}" data-chal="${chal.g}">
        <span class="vc-chal-ic">${ic(done ? "check" : "target")}</span>
        <span class="vc-chal-b">
          <span class="k">오늘의 챌린지 · ${G.t}</span>
          <b>${esc(chal.t)}</b>
          <span class="sub">${done ? "달성 완료! 내일 새 챌린지가 열려요" : `달성하면 +${CHAL_XP} XP · 도전하러 가기 →`}</span>
        </span>
      </a>
    </section>`;
  }

  /* ================================================================ 새 게임 공통 */
  const PLAY = Object.assign({}, PLAY_EXTRA);
  /** 범위에서 뜻(첫 풀이)이 겹치지 않게 n개 고르기 */
  function uniqPick(ids, n, filt) {
    const out = [], seenKo = new Set();
    for (const id of shuffle(ids.slice())) {
      const w = BY.get(id);
      if (filt && !filt(w)) continue;
      const k = firstKo(w.ko);
      if (seenKo.has(k)) continue;
      seenKo.add(k); out.push(id);
      if (out.length === n) break;
    }
    return out;
  }
  /* 정답 비교: 대소문자·구두점(’ ~ . , ! ?)·하이픈 차이는 무시한다 */
  const normAns = (s) => String(s || "").toLowerCase().replace(/[’‘`´]/g, "'").replace(/[~'".,!?;:()]/g, "").replace(/[-_/]/g, " ").replace(/\s+/g, " ").trim();
  function sameAns(input, word) {
    const a = normAns(input), b = normAns(word);
    if (!a) return false;
    return a === b || (/-/.test(word) && a.replace(/ /g, "") === b.replace(/ /g, ""));
  }
  const isLetter = (c) => /[a-z0-9]/i.test(c);
  const hearts = (n) => `<span class="vc-hearts" aria-label="하트 ${n}개">${[0, 1, 2].map((k) => ic("heart", k < n ? "on" : "off")).join("")}</span>`;
  const wordList = (title, sub, ids, cls) => ids.length ? `<div class="vc-wrong${cls ? " " + cls : ""}"><h3>${title}${sub ? ` <span>${sub}</span>` : ""}</h3><ul>${ids.map((id) => { const w = BY.get(id); return `<li><b>${esc(w.w)}</b>${spkBtn(w.w, w.w + " 발음 듣기", "sm")}<span>${esc(w.ko)}</span></li>`; }).join("")}</ul></div>` : "";
  function gameResult(o) {
    const G = GAMES[o.kind];
    setView(`${gameHead(G.t, o.scope, o.kind)}
      <section class="vc-result game" data-kind="${o.kind}">
        <div class="vc-result-top">
          ${ring(o.p, 168, 13, `<b>${o.big}</b><small>${o.unit}</small>`, o.isBest ? "is-full" : "")}
          <div class="vc-result-body">
            ${o.isBest ? `<span class="vc-badge">${ic("star")}${o.bestLabel || "최고 기록!"}</span>` : `<span class="vc-badge muted">${o.bestTxt}</span>`}
            <h2>${o.h2}</h2>
            <dl class="vc-rstats">${o.stats.map(([dt, dd, sm]) => `<div><dt>${dt}</dt><dd>${dd}${sm ? `<small>${sm}</small>` : ""}</dd></div>`).join("")}</dl>
            ${rewardLine(S.xp - o.xp0, o.ch)}
          </div>
        </div>
        ${o.missed && o.missed.length ? wordList(`${o.missedTitle || "놓친 단어"} ${o.missed.length}개`, "복습함 1단계에 넣었어요", o.missed) : ""}
        ${o.words && o.words.length ? wordList(o.wordsTitle || "이번 판 단어", "", o.words, "pairs") : ""}
        <div class="vc-cta">
          <button type="button" class="tp-btn primary lg" id="vc-again">${ic("repeat")}${o.againLabel || "다시 하기"}</button>
          <a class="tp-btn lg" href="${H(`game/${o.kind}?scope=${o.scope}`)}">범위 바꾸기</a>
          <a class="tp-btn lg ghost" href="${H(``)}">대시보드</a>
        </div>
      </section>`, "result");
    app.querySelector("#vc-again").addEventListener("click", () => PLAY[o.kind](o.scope));
    focusTitle();
  }
  /** 화면이 바뀐 뒤 늦게 도착한 타이머가 다른 화면을 덮어쓰지 않게 */
  const isAlive = () => { const g = viewGen; return () => viewGen === g; };
  const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  function shakeEl(el) { if (!el) return; el.classList.remove("is-shake"); void el.offsetWidth; el.classList.add("is-shake"); }

  /* ================================================================ 철자 맞추기 */
  function playSpell(scope) {
    teardown();
    const xp0 = S.xp;
    // 예문 빈칸을 만들 수 있는 단어를 앞으로 (섞은 순서는 유지)
    const pool = shuffle(scopeIds(scope).slice()).sort((a, b) => (spanOf(BY.get(b)) ? 1 : 0) - (spanOf(BY.get(a)) ? 1 : 0));
    const qs = pool.slice(0, 10), N = qs.length;
    const results = [];
    let i = 0, score = 0, right = 0, tries = 0, cost = 0, done = false, rev = new Set(), spoke = false;
    // 화면 키보드가 올라오면 뜻·글자 칸·입력칸이 한 화면에 들어오게
    const fitSpell = (e) => {
      if (!(e.detail && e.detail.keyboard)) return;
      const pr = app.querySelector(".vc-spq .vc-qko"), inEl = app.querySelector("#sl-in");
      if (!pr || !inEl) return;
      const top = pr.getBoundingClientRect().top + window.scrollY - 10;
      const need = inEl.getBoundingClientRect().bottom - pr.getBoundingClientRect().top + 20;
      if (need <= e.detail.height) window.scrollTo(0, top);
      if (window.MocklabApp) window.MocklabApp.ensureVisible(inEl);
    };
    window.addEventListener("lab:viewport", fitSpell);
    cleanups.push(() => window.removeEventListener("lab:viewport", fitSpell));
    setView(`${gameHead(GAMES.spell.t, scope, "spell")}
      <section class="vc-spell" data-lk-off>
        <div class="vc-hud">
          <div><small>문제</small><b id="sl-i">1/${N}</b></div>
          <div><small>점수</small><b id="sl-s">0</b></div>
          <div><small>맞힌 단어</small><b id="sl-r">0</b></div>
        </div>
        <div class="vc-timebar"><i id="sl-bar" style="transform:scaleX(0)"></i></div>
        <div id="sl-q"></div>
      </section>`, "game");
    const box = app.querySelector("#sl-q");
    let w = null, letters = 0;
    const typedVal = () => { const el = box.querySelector("#sl-in"); return el ? el.value : ""; };
    function slots(showAll, cls, val) {
      const typed = normAns(val == null ? typedVal() : val).replace(/[^a-z0-9]/g, "");
      let k = 0;
      return w.w.split(/\s+/).filter(Boolean).map((part) => `<span class="sw">${[...part].map((c) => {
        if (!isLetter(c)) return `<i class="p">${esc(c)}</i>`;
        const idx = k++;
        if (showAll) return `<i class="sl ${cls}">${esc(c.toLowerCase())}</i>`;
        if (typed[idx]) return `<i class="sl f">${esc(typed[idx])}</i>`;
        if (rev.has(idx)) return `<i class="sl h">${esc(c.toLowerCase())}</i>`;
        return `<i class="sl"></i>`;
      }).join("")}</span>`).join("");
    }
    const letterAt = (idx) => { let k = 0; for (const c of w.w) { if (isLetter(c)) { if (k === idx) return c; k++; } } return ""; };
    function hud() {
      app.querySelector("#sl-i").textContent = `${Math.min(i + 1, N)}/${N}`;
      app.querySelector("#sl-s").textContent = score;
      app.querySelector("#sl-r").textContent = right;
      app.querySelector("#sl-bar").style.transform = `scaleX(${results.length / N})`;
    }
    function draw() {
      w = BY.get(qs[i]); tries = 0; cost = 0; done = false; rev = new Set(); spoke = false;
      letters = [...w.w].filter(isLetter).length;
      const sp = spanOf(w);
      const nWords = w.w.split(/\s+/).filter((x) => /[a-z]/i.test(x)).length;
      box.innerHTML = `<article class="vc-qcard vc-spq" data-id="${w.id}">
          <div class="vc-qtype"><span class="tp-chip">${nWords > 1 ? `${nWords}단어 표현` : `${letters}글자`}</span>${lvDots(w.lv)}</div>
          <div class="vc-prompt">
            <p class="vc-ask">이 뜻의 영어 표현을 쓰세요 ${posChip(w.pos)}</p>
            <div class="vc-qko">${esc(w.ko)}</div>
            ${sp ? `<div class="vc-spex"><p class="vc-qex">${exHTML(w, "blank")}</p><p class="ko">${esc(w.ex_ko)}</p></div>` : ""}
          </div>
          <div class="vc-slots" id="sl-slots" aria-hidden="true">${slots(false, "", "")}</div>
          <form class="vc-typein" id="sl-form" novalidate>
            <label class="lab-sr" for="sl-in">영어 철자 입력</label>
            <input id="sl-in" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done" placeholder="영어로 입력하고 Enter" aria-describedby="sl-msg">
            <button type="submit" class="tp-btn primary" id="sl-ok">확인</button>
          </form>
          <p class="vc-typemsg" id="sl-msg" aria-live="polite"></p>
          <div class="vc-hints" role="group" aria-label="힌트">
            <button type="button" class="vc-hint" id="sl-h1">${ic("bulb")}첫 글자<small>−2</small></button>
            <button type="button" class="vc-hint" id="sl-h2">${ic("eye")}한 글자 더<small>−3</small></button>
            ${TTS.ok ? `<button type="button" class="vc-hint" id="sl-h3" data-say="${esc(w.w)}" data-rate="0.8">${ic("spk")}발음 듣기<small>−2</small></button>` : ""}
            <button type="button" class="vc-hint ghost" id="sl-skip">모르겠어요</button>
          </div>
          <div class="vc-fb" id="vc-fb" aria-live="polite"></div>
        </article>`;
      const inp = box.querySelector("#sl-in");
      inp.addEventListener("input", () => { box.querySelector("#sl-slots").innerHTML = slots(); });
      box.querySelector("#sl-form").addEventListener("submit", (e) => { e.preventDefault(); submit(); });
      box.querySelector("#sl-h1").addEventListener("click", () => { if (done || rev.has(0)) return; rev.add(0); cost += 2; hintUpd(); });
      box.querySelector("#sl-h2").addEventListener("click", () => {
        if (done) return;
        const hidden = []; for (let k = 0; k < letters; k++) if (!rev.has(k)) hidden.push(k);
        if (hidden.length <= 1) return;
        rev.add(hidden.includes(0) ? 0 : hidden[Math.floor(Math.random() * hidden.length)]); cost += 3; hintUpd();
      });
      const h3 = box.querySelector("#sl-h3");
      if (h3) h3.addEventListener("click", () => { if (!spoke && !done) { spoke = true; cost += 2; hintUpd(); } });
      box.querySelector("#sl-skip").addEventListener("click", () => resolve(false));
      hintUpd();
      hud();
      inp.focus({ preventScroll: true });
    }
    function hintUpd() {
      if (!box.querySelector("#sl-slots")) return;
      box.querySelector("#sl-slots").innerHTML = slots();
      const hidden = letters - rev.size;
      box.querySelector("#sl-h1").disabled = done || rev.has(0);
      box.querySelector("#sl-h2").disabled = done || hidden <= 1;
      const h3 = box.querySelector("#sl-h3"); if (h3) h3.classList.toggle("used", spoke);
      if (!done) box.querySelector("#sl-ok").innerHTML = `확인 <small>+${Math.max(1, 10 - cost)}</small>`;
    }
    function submit() {
      if (done) return;
      const inp = box.querySelector("#sl-in"), msg = box.querySelector("#sl-msg");
      if (!normAns(inp.value)) { inp.focus(); return; }
      if (sameAns(inp.value, w.w)) return resolve(true);
      tries++;
      if (tries >= 2) return resolve(false);
      const typedN = normAns(inp.value).replace(/[^a-z0-9]/g, "").length;
      msg.className = "vc-typemsg bad";
      msg.textContent = `아직이에요. 한 번 더 써 보세요${typedN !== letters ? ` (글자 수 ${letters}개)` : ""}`;
      shakeEl(box.querySelector("#sl-form"));
      inp.select();
    }
    function resolve(ok) {
      if (done) return;
      done = true;
      const gain = ok ? Math.max(1, 10 - cost) : 0;
      score += gain; if (ok) right++;
      results.push({ id: w.id, ok, gain });
      noteSeen(w.id);
      if (ok) gainXP(cost === 0 ? 4 : 2); else srsWrong(w.id);
      const inp = box.querySelector("#sl-in");
      inp.disabled = true;
      box.querySelectorAll(".vc-hint, #sl-ok").forEach((b) => { b.disabled = true; });
      box.querySelector("#sl-slots").innerHTML = slots(true, ok ? "ok" : "bad");
      box.querySelector("#sl-msg").textContent = "";
      const ex = box.querySelector(".vc-spex .vc-qex"); if (ex) ex.innerHTML = exHTML(w, "fill");
      const last = i === N - 1;
      box.querySelector("#vc-fb").innerHTML = `<div class="vc-fb-in ${ok ? "ok" : "bad"}">
          <div class="vc-fb-top"><span class="vc-verdict">${ok ? `${ic("check")}정답 +${gain}점` : `${ic("x")}정답은 <b class="vc-ans">${esc(w.w)}</b> · 복습함에 넣었어요`}</span>
          <button type="button" class="tp-btn primary" id="vc-next">${last ? "결과 보기" : "다음"}${ic("arrow")}</button></div>
          ${detailHTML(w, { fill: true })}
        </div>`;
      hud();
      const nb = box.querySelector("#vc-next");
      nb.addEventListener("click", () => { if (i < N - 1) { i++; draw(); window.scrollTo({ top: 0 }); } else finish(); });
      nb.focus({ preventScroll: true });
      const fb = box.querySelector("#vc-fb");
      if (fb.getBoundingClientRect().top > innerHeight - 120) fb.scrollIntoView({ block: "nearest", behavior: reduceMotion() ? "auto" : "smooth" });
    }
    function finish() {
      const prev = S.games.spellBest || 0, isBest = score > prev;
      if (isBest) S.games.spellBest = score;
      const missed = results.filter((r) => !r.ok).map((r) => r.id);
      addHistory("spell", score, { scope, right, total: N });
      const ch = finishGame("spell", { score, right }, 8 + (isBest && score ? 10 : 0));
      teardown();
      gameResult({
        kind: "spell", scope, xp0, ch, p: N ? score / (N * 10) : 0, big: score, unit: "점", isBest: isBest && score > 0,
        bestTxt: `최고 ${S.games.spellBest}점`,
        h2: right === N ? "철자까지 완벽해요" : right >= N * 0.7 ? "손이 기억하기 시작했어요" : "쓰면서 외우면 오래가요",
        stats: [["맞힌 단어", right, "/" + N], ["힌트 없이", results.filter((r) => r.ok && r.gain === 10).length, "개"], ["최고 점수", S.games.spellBest]],
        missed, missedTitle: "못 쓴 단어"
      });
    }
    keyHandler = (e) => { if (e.key === "Enter" && done) { const nb = box.querySelector("#vc-next"); if (nb) { e.preventDefault(); nb.click(); } } };
    if (!N) return;
    draw();
  }
  PLAY.spell = playSpell;

  /* ================================================================ 단어 비 (낙하 타이핑) */
  function playRain(scope) {
    teardown();
    const xp0 = S.xp;
    const base = scopeIds(scope);
    const short = base.filter((id) => BY.get(id).w.length <= 16);
    const ids = short.length >= 8 ? short : base;
    const RM = reduceMotion(), alive = isAlive();
    const MAXDROP = 5;
    let fall = Math.max(1200, +window.__VOCA_RAIN_MS || 11000) * (RM ? 1.35 : 1);
    const minFall = Math.min(fall, 4200 * (RM ? 1.35 : 1));
    let spawnEvery = fall * 0.3;
    let lives = 3, score = 0, right = 0, stage = 1, over = false, paused = false, raf = 0, uid = 0;
    const drops = [], missed = [], caught = [];
    let bag = [];
    function nextId() {
      for (let k = 0; k < ids.length + 1; k++) {
        if (!bag.length) bag = shuffle(ids.slice());
        const id = bag.pop();
        const ko = firstKo(BY.get(id).ko);
        if (!drops.some((d) => d.id === id || firstKo(BY.get(d.id).ko) === ko)) return id;
      }
      return null;
    }
    setView(`${gameHead(GAMES.rain.t, scope, "rain")}
      <section class="vc-rain" data-lk-off>
        <div class="vc-hud">
          <div class="vc-hud-lives"><small>하트</small><b id="rn-l">${hearts(3)}</b></div>
          <div><small>점수</small><b id="rn-s">0</b></div>
          <div class="vc-hud-combo" id="rn-v"><small>속도</small><b>1단계</b></div>
        </div>
        <div class="vc-rainfield" id="rn-f" aria-label="떨어지는 뜻">
          <div class="vc-rain-pause" id="rn-p" hidden><div><b>잠시 멈췄어요</b><button type="button" class="tp-btn primary" id="rn-go">${ic("play")}계속하기</button></div></div>
        </div>
        <form class="vc-typein rain" id="rn-form" novalidate>
          <label class="lab-sr" for="rn-in">영어 단어 입력</label>
          <input id="rn-in" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="send" placeholder="뜻에 맞는 영어 단어를 입력">
          <button type="button" class="tp-btn" id="rn-pause" aria-label="일시정지">${ic("pause")}<span class="lab-hide-sm">멈춤</span></button>
        </form>
        <p class="vc-keys rain"><span>철자가 맞으면 바로 터져요</span><span><kbd>Esc</kbd> 일시정지</span></p>
      </section>`, "game");
    const field = app.querySelector("#rn-f"), inp = app.querySelector("#rn-in"), ov = app.querySelector("#rn-p");
    // 휴대폰 화면 키보드가 올라오면(app.js의 lab:viewport) 떨어지는 칸을 남은 높이에 맞추고 점수판부터 보이게 올린다
    const fitRain = (e) => {
      const kb = e.detail && e.detail.keyboard;
      if (!kb) { field.style.height = ""; return; }
      const hud = app.querySelector(".vc-rain .vc-hud"), form = app.querySelector("#rn-form");
      const avail = e.detail.height - hud.offsetHeight - form.offsetHeight - 30;
      field.style.height = Math.max(140, Math.min(460, Math.round(avail))) + "px";
      const top = hud.getBoundingClientRect().top + window.scrollY - 6;
      window.scrollTo(0, top);
    };
    window.addEventListener("lab:viewport", fitRain);
    cleanups.push(() => window.removeEventListener("lab:viewport", fitRain));
    const lEl = app.querySelector("#rn-l"), sEl = app.querySelector("#rn-s"), vEl = app.querySelector("#rn-v");
    function spawn() {
      const id = nextId();
      if (id == null) return;
      const w = BY.get(id);
      const nW = w.w.split(/\s+/).filter((x) => /[a-z]/i.test(x)).length;
      const nL = [...w.w].filter(isLetter).length;
      const el = document.createElement("div");
      el.className = "vc-drop";
      el.dataset.id = id;
      el.innerHTML = `<b>${esc(firstKo(w.ko))}</b><small>${esc(w.w.trim()[0].toLowerCase())}… · ${nW > 1 ? nW + "단어" : nL + "글자"}</small>`;
      field.appendChild(el);
      const W = field.clientWidth, ew = el.offsetWidth;
      let x = 0;
      for (let t = 0; t < 8; t++) {
        x = Math.random() * Math.max(0, W - ew);
        if (!drops.some((d) => d.y < 0.35 && Math.abs(d.x - x) < ew * 0.85)) break;
      }
      el.style.left = Math.round(x) + "px";
      const d = { k: ++uid, id, el, x, y: 0, h: el.offsetHeight };
      drops.push(d);
      place(d);
    }
    function place(d) {
      const H = field.clientHeight;
      const y = RM ? Math.floor(d.y * 12) / 12 : d.y;
      d.el.style.transform = `translateY(${Math.round(y * Math.max(0, H - d.h))}px)`;
      d.el.classList.toggle("is-low", d.y > 0.72);
    }
    let last = performance.now(), acc = spawnEvery * 0.85;
    function frame(now) {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(80, now - last); last = now;
      if (paused || over) return;
      acc += dt;
      if (!drops.length) acc = Math.max(acc, spawnEvery - 250);
      if (acc >= spawnEvery && drops.length < MAXDROP) { acc = 0; spawn(); }
      for (const d of drops.slice()) {
        d.y += dt / fall;
        if (d.y >= 1) { miss(d); if (over) return; } else place(d);
      }
    }
    function drop(d) { const k = drops.indexOf(d); if (k >= 0) drops.splice(k, 1); }
    function miss(d) {
      drop(d);
      const w = BY.get(d.id);
      missed.push(d.id);
      d.el.classList.add("is-miss");
      d.el.innerHTML += `<em>${esc(w.w)}</em>`;
      setTimeout(() => d.el.remove(), RM ? 900 : 1100);
      lives--;
      lEl.innerHTML = hearts(lives);
      shakeEl(lEl);
      field.classList.remove("is-hurt"); void field.offsetWidth; field.classList.add("is-hurt");
      if (lives <= 0) { over = true; setTimeout(() => { if (alive()) end(); }, 500); }
    }
    function hit(d) {
      drop(d);
      const gain = 10 + (stage - 1) * 2;
      score += gain; right++;
      caught.push(d.id);
      noteSeen(d.id);
      d.el.classList.add("is-hit");
      d.el.innerHTML = `<b>${esc(BY.get(d.id).w)}</b><small>+${gain}</small>`;
      setTimeout(() => d.el.remove(), RM ? 300 : 420);
      sEl.textContent = num(score);
      if (right % 6 === 0) {
        stage++;
        fall = Math.max(minFall, fall * 0.88);
        spawnEvery = Math.max(fall * 0.22, spawnEvery * 0.86);
        vEl.innerHTML = `<small>속도</small><b>${stage}단계</b>`;
        vEl.classList.add("hot");
        vEl.classList.remove("bump"); void vEl.offsetWidth; vEl.classList.add("bump");
      }
    }
    inp.addEventListener("input", () => {
      if (over || paused) return;
      const d = drops.find((x) => sameAns(inp.value, BY.get(x.id).w));
      if (d) { hit(d); inp.value = ""; }
    });
    app.querySelector("#rn-form").addEventListener("submit", (e) => {
      e.preventDefault();
      if (over || paused || !normAns(inp.value)) return;
      shakeEl(app.querySelector("#rn-form"));
      inp.select();
    });
    inp.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); paused ? resume() : pause(); } });
    function pause() {
      if (over || paused) return;
      paused = true; ov.hidden = false; field.classList.add("is-paused");
      app.querySelector("#rn-go").focus({ preventScroll: true });
    }
    function resume() {
      if (over || !paused) return;
      paused = false; ov.hidden = true; field.classList.remove("is-paused");
      last = performance.now();
      inp.focus({ preventScroll: true });
    }
    app.querySelector("#rn-pause").addEventListener("click", () => (paused ? resume() : pause()));
    app.querySelector("#rn-go").addEventListener("click", resume);
    const onVis = () => { if (document.hidden) pause(); };
    const onBlur = () => pause();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("blur", onBlur);
    onCleanup(() => { cancelAnimationFrame(raf); document.removeEventListener("visibilitychange", onVis); window.removeEventListener("blur", onBlur); });
    keyHandler = (e) => { if (e.key === "Escape") { e.preventDefault(); paused ? resume() : pause(); } };
    function end() {
      over = true;
      cancelAnimationFrame(raf);
      const uniqMissed = [...new Set(missed)];
      uniqMissed.forEach((id) => srsWrong(id));
      const prev = S.games.rainBest || 0, isBest = score > prev;
      if (isBest) S.games.rainBest = score;
      addHistory("rain", score, { scope, right, stage });
      const ch = finishGame("rain", { score, right }, 5 + right * 2 + (isBest && score ? 10 : 0));
      teardown();
      gameResult({
        kind: "rain", scope, xp0, ch, p: right + uniqMissed.length ? right / (right + uniqMissed.length) : 0, big: num(score), unit: "점", isBest: isBest && score > 0,
        bestTxt: `최고 ${num(S.games.rainBest)}점`,
        h2: right >= 30 ? "손가락이 날아다녀요" : right >= 12 ? "비를 잘 막아냈어요" : "다음 판엔 더 오래 버텨 봐요",
        stats: [["막은 단어", right, "개"], ["최고 속도", stage, "단계"], ["놓친 단어", uniqMissed.length, "개"]],
        missed: uniqMissed
      });
    }
    window.__vocaRainEnd = () => { if (!over) { over = true; end(); } };
    onCleanup(() => { delete window.__vocaRainEnd; });
    inp.focus({ preventScroll: true });
    raf = requestAnimationFrame(frame);
  }
  PLAY.rain = playRain;

  /* ================================================================ 기억력 카드 (뒤집기) */
  function playMemory(scope) {
    teardown();
    const xp0 = S.xp;
    const pick = uniqPick(scopeIds(scope), 6);
    const cards = shuffle(pick.flatMap((id) => [{ id, s: "w" }, { id, s: "k" }]));
    const WAIT = 950, alive = isAlive();
    let open = [], lock = false, moves = 0, found = 0, t0 = 0, tick = null, over = false;
    const seen = new Set(), confused = new Set();
    const faceText = (c) => (c.s === "w" ? BY.get(c.id).w : firstKo(BY.get(c.id).ko));
    setView(`${gameHead(GAMES.memory.t, scope, "memory")}
      <section class="vc-memory" data-lk-off>
        <div class="vc-hud">
          <div class="vc-hud-time"><span id="mm-t">0:00</span></div>
          <div><small>뒤집은 횟수</small><b id="mm-m">0</b></div>
          <div><small>찾은 짝</small><b id="mm-n">0/${pick.length}</b></div>
        </div>
        <p class="tp-hint vc-match-hint">카드를 두 장씩 뒤집어 ${KO ? "<b>항목</b>과 <b>설명</b>" : "<b>단어</b>와 <b>뜻</b>"}의 짝을 찾으세요.</p><!-- [kh-deck] -->
        <div class="vc-memgrid" role="group" aria-label="카드 ${cards.length}장">${cards.map((c, k) => `<button type="button" class="vc-mem ${c.s === "w" ? "is-w" : "is-k"}" data-k="${k}" data-id="${c.id}" data-side="${c.s}" aria-label="카드 ${k + 1}, 뒤집힌 상태">
            <span class="vc-mem-in"><span class="vc-mem-f back" aria-hidden="true"><i>${k + 1}</i></span><span class="vc-mem-f face" aria-hidden="true"><small>${c.s === "w" ? (KO ? "항목" : "단어") : (KO ? "설명" : "뜻")}</small><span>${esc(faceText(c))}</span></span></span>
          </button>`).join("")}</div>
      </section>`, "game");
    const tEl = app.querySelector("#mm-t");
    onCleanup(() => clearInterval(tick));
    const btns = [...app.querySelectorAll(".vc-mem")];
    btns.forEach((b) => b.addEventListener("click", () => flip(b)));
    function label(b, opened) {
      const c = cards[+b.dataset.k];
      b.setAttribute("aria-label", opened ? `${c.s === "w" ? "단어" : "뜻"}: ${faceText(c)}` : `카드 ${+b.dataset.k + 1}, 뒤집힌 상태`);
    }
    function flip(b) {
      if (over || lock || b.classList.contains("is-open") || b.classList.contains("is-ok")) return;
      if (!t0) { t0 = performance.now(); tick = setInterval(() => { tEl.textContent = fmtClock(performance.now() - t0); }, 250); }
      b.classList.add("is-open"); label(b, true);
      open.push(b);
      const key = b.dataset.id + b.dataset.side;
      if (open.length === 2) {
        moves++;
        app.querySelector("#mm-m").textContent = moves;
        const [a, c] = open; open = [];
        if (a.dataset.id === c.dataset.id) {
          [a, c].forEach((x) => { x.classList.add("is-ok"); x.setAttribute("aria-disabled", "true"); });
          found++;
          noteSeen(+a.dataset.id);
          app.querySelector("#mm-n").textContent = `${found}/${pick.length}`;
          if (found === pick.length) { over = true; clearInterval(tick); setTimeout(() => { if (alive()) finish(); }, reduceMotion() ? 150 : 650); }
        } else {
          // 먼저 뒤집은 카드의 짝을 이미 본 적이 있는데 놓쳤다 → 헷갈리는 단어
          const partner = a.dataset.id + (a.dataset.side === "w" ? "k" : "w");
          if (seen.has(partner)) confused.add(+a.dataset.id);
          lock = true;
          [a, c].forEach((x) => x.classList.add("is-bad"));
          setTimeout(() => { [a, c].forEach((x) => { x.classList.remove("is-open", "is-bad"); label(x, false); }); lock = false; }, WAIT);
        }
      }
      seen.add(key);
    }
    function finish() {
      const ms = t0 ? performance.now() - t0 : 0;
      const prev = S.games.memoryBest;
      const isBest = !prev || moves < prev.moves || (moves === prev.moves && ms < prev.ms);
      if (isBest) S.games.memoryBest = { moves, ms: Math.round(ms) };
      confused.forEach((id) => srsWrong(id));
      addHistory("memory", moves, { scope, ms: Math.round(ms) });
      const ch = finishGame("memory", { moves, ms }, 10 + (moves <= 12 ? 8 : moves <= 18 ? 4 : 0) + (isBest ? 10 : 0));
      teardown();
      gameResult({
        kind: "memory", scope, xp0, ch, p: Math.min(1, pick.length / Math.max(1, moves)), big: moves, unit: "번", isBest, bestLabel: "최소 횟수 기록!",
        bestTxt: `최소 ${S.games.memoryBest.moves}번`,
        h2: moves <= pick.length + 2 ? "사진 같은 기억력!" : moves <= 18 ? "기억력이 좋아요" : "짝을 모두 찾았어요",
        stats: [["뒤집은 횟수", moves, "번"], ["걸린 시간", fmtClock(ms)], ["헷갈린 짝", confused.size, "개"]],
        missed: [...confused], missedTitle: "헷갈린 단어",
        words: pick.filter((id) => !confused.has(id)), againLabel: "다음 판"
      });
    }
    window.__vocaMemoryWait = WAIT;
    keyHandler = (e) => {
      // 방향키로 카드 사이 이동
      const k = btns.indexOf(document.activeElement);
      if (k < 0) return;
      const cols = getComputedStyle(app.querySelector(".vc-memgrid")).gridTemplateColumns.split(" ").length || 4;
      const mv = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }[e.key];
      if (mv) { const t = btns[k + mv]; if (t) { e.preventDefault(); t.focus(); } }
    };
    if (btns[0]) btns[0].focus({ preventScroll: true });
  }
  PLAY.memory = playMemory;

  /* ================================================================ 서바이벌 */
  function playSurvival(scope) {
    teardown();
    const xp0 = S.xp;
    const ids = scopeIds(scope);
    let lives = 3, score = 0, streak = 0, maxStreak = 0, right = 0, total = 0, lock = false, over = false, cur = null, type = "meaning";
    const used = new Set(), missed = [];
    const stageOf = () => (right < 8 ? 1 : right < 20 ? 2 : 3);
    const STAGE = ["", "기본", "중급", "고급"], alive = isAlive();
    function nextId() {
      const lv = stageOf();
      let cand = ids.filter((id) => !used.has(id) && id !== cur);
      if (!cand.length) { used.clear(); cand = ids.filter((id) => id !== cur); }
      if (!cand.length) cand = ids.slice();
      const exact = cand.filter((id) => BY.get(id).lv === lv);
      const lower = cand.filter((id) => BY.get(id).lv < lv);
      const r = Math.random();
      const src = exact.length && r < 0.75 ? exact : lower.length && r < 0.92 ? lower : cand;
      return src[Math.floor(Math.random() * src.length)];
    }
    setView(`${gameHead(GAMES.survival.t, scope, "survival")}
      <section class="vc-survival" data-lk-off>
        <div class="vc-hud">
          <div class="vc-hud-lives"><small>하트</small><b id="sv-l">${hearts(3)}</b></div>
          <div><small>점수</small><b id="sv-s">0</b></div>
          <div class="vc-hud-combo" id="sv-c"><small>연속</small><b>0</b></div>
        </div>
        <div class="vc-timebar sv"><i id="sv-bar" style="transform:scaleX(0)"></i></div>
        <div id="sv-q"></div>
      </section>`, "game");
    const qEl = app.querySelector("#sv-q"), lEl = app.querySelector("#sv-l"), sEl = app.querySelector("#sv-s"), cEl = app.querySelector("#sv-c");
    function draw() {
      cur = nextId(); used.add(cur);
      const w = BY.get(cur), st = stageOf();
      const kinds = st === 1 ? ["meaning", "meaning", "word"] : st === 2 ? ["meaning", "word"] : ["meaning", "word", "cloze"];
      type = kinds[Math.floor(Math.random() * kinds.length)];
      if (KO && type === "cloze" && w.year && yearDistractors(cur, 3).length === 3) type = "year"; // [kh-deck] 고급 단계는 시기 고르기
      if (type === "cloze" && !spanOf(w)) type = "word";
      const kind = type === "meaning" ? "ko" : type === "cloze" ? "cloze" : "w";
      const opts = shuffle([cur].concat(type === "year" ? yearDistractors(cur, 3) : distractors(cur, 3, kind))); // [kh-deck] year
      const prompt = KO ? koPrompt(type, w, false) /* [kh-deck] */ : type === "meaning" ? `<p class="vc-ask">이 단어의 뜻은?</p><div class="vc-qword"><span class="w">${esc(w.w)}</span></div>`
        : type === "word" ? `<p class="vc-ask">이 뜻에 맞는 단어는?</p><div class="vc-qko">${esc(w.ko)}</div>`
        : `<p class="vc-ask">빈칸에 알맞은 표현은?</p><p class="vc-qex">${exHTML(w, "blank")}</p>`;
      const en = type !== "meaning" && !KO; // [kh-deck]
      qEl.innerHTML = `<div class="vc-sq vc-svq" data-id="${cur}" data-type="${type}">
        <div class="vc-svstage"><span>${lvDots(w.lv)}${STAGE[st]} 단계</span><span>${total + 1}번째 문제</span></div>
        ${prompt}
        <div class="vc-sopts${en ? " en" : ""}">${opts.map((o, k) => `<button type="button" class="vc-sopt" data-id="${o}"><span class="let">${k + 1}</span><span class="txt">${esc(type === "year" ? BY.get(o).year : type === "meaning" ? BY.get(o).ko : BY.get(o).w) /* [kh-deck] */}</span></button>`).join("")}</div>
      </div>`;
      qEl.querySelectorAll(".vc-sopt").forEach((b) => b.addEventListener("click", () => pick(+b.dataset.id, b)));
      app.querySelector("#sv-bar").style.transform = `scaleX(${Math.min(1, right / 20)})`;
      lock = false;
    }
    function pick(oid, btn) {
      if (lock || over) return;
      lock = true; total++;
      const w = BY.get(cur), ok = oid === cur;
      qEl.querySelectorAll(".vc-sopt").forEach((b) => b.setAttribute("aria-disabled", "true"));
      if (ok) {
        right++; streak++; maxStreak = Math.max(maxStreak, streak);
        const gain = 10 * w.lv + Math.min(20, Math.floor(streak / 5) * 5);
        score += gain;
        btn.classList.add("is-ans");
        const pop = document.createElement("span"); pop.className = "vc-pop"; pop.textContent = "+" + gain; btn.appendChild(pop);
        noteSeen(cur);
      } else {
        streak = 0; lives--; missed.push(cur);
        btn.classList.add("is-wrong");
        const a = qEl.querySelector(`.vc-sopt[data-id="${cur}"]`); if (a) a.classList.add("is-ans");
        lEl.innerHTML = hearts(lives);
        shakeEl(lEl);
      }
      sEl.textContent = num(score);
      cEl.innerHTML = `<small>연속</small><b>${streak}</b>`;
      cEl.classList.toggle("hot", streak >= 5);
      cEl.classList.remove("bump"); void cEl.offsetWidth; if (ok && streak % 5 === 0) cEl.classList.add("bump");
      setTimeout(() => { if (over || !alive()) return; if (lives <= 0) end(); else draw(); }, ok ? 420 : 1300);
    }
    function end() {
      if (over) return;
      over = true;
      const uniq = [...new Set(missed)];
      uniq.forEach((id) => srsWrong(id));
      const prev = S.games.survivalBest || 0, isBest = score > prev;
      if (isBest) S.games.survivalBest = score;
      if (maxStreak > (S.games.survivalStreak || 0)) S.games.survivalStreak = maxStreak;
      addHistory("survival", score, { scope, right, total, maxStreak });
      const ch = finishGame("survival", { score, right, maxStreak, active: total > 0 }, total ? 5 + right * 2 + (isBest && score ? 10 : 0) : 0);
      teardown();
      gameResult({
        kind: "survival", scope, xp0, ch, p: total ? right / total : 0, big: num(score), unit: "점", isBest: isBest && score > 0,
        bestTxt: `최고 ${num(S.games.survivalBest)}점`,
        h2: maxStreak >= 20 ? "흔들림 없는 실력!" : maxStreak >= 10 ? "끈질기게 버텼어요" : "하트를 아끼며 다시 도전!",
        stats: [["맞힌 문제", right, "/" + total], ["최장 연속", maxStreak, "개"], ["도달 단계", STAGE[stageOf()]]],
        missed: uniq, missedTitle: "틀린 단어"
      });
    }
    keyHandler = (e) => {
      const n = "1234".indexOf(e.key);
      if (n >= 0) { const b = qEl.querySelectorAll(".vc-sopt")[n]; if (b) { e.preventDefault(); b.click(); } }
    };
    window.__vocaSurvivalEnd = () => { lives = 0; end(); };
    onCleanup(() => { delete window.__vocaSurvivalEnd; });
    if (!ids.length) return;
    draw();
    const first = qEl.querySelector(".vc-sopt"); if (first) first.focus({ preventScroll: true });
  }
  PLAY.survival = playSurvival;
  PLAY.speed = (sc) => playSpeed(sc);
  PLAY.match = (sc) => playMatch(sc);


  /* ---------------------------------------------------------------- 시작 */
  async function boot() {
    if (location.hash.replace(/^#\/?/, "")) document.body.dataset.vcView = "loading";
    // 덱 목록 (없거나 못 읽으면 TEPS 덱만)
    try {
      const r = await fetch("data/decks/index.json", { cache: "no-cache" });
      if (r.ok) {
        const x = await r.json();
        if (x && Array.isArray(x.decks) && x.decks.some((d) => d.id === "teps")) DECKS = x.decks.filter((d) => d && /^[a-z0-9-]+$/.test(d.id) && d.id !== "my");
      }
    } catch (e) {}
    window.addEventListener("hashchange", route);
    await route();
  }
  boot();
})();
