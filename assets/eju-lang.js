/* EJU 페이지 일본어 표시 [eju-ui] — 글 속 일본어(가나·한자 덩어리)에 lang="ja"를 붙인다.
 * 한국어 글꼴로 그리면 한자 자형이 섞이고(解는 한국 자형, 読는 일본 글꼴) 줄바꿈 규칙도 달라서,
 * eju.css의 :lang(ja) 규칙(일본어 글꼴·line-break:strict·auto-phrase)이 적용되게 한다.
 *   <script src="../assets/eju-lang.js" data-root="#ls-app" defer></script>  — 루트 안을 지금·이후 바뀔 때마다(MutationObserver)
 * 한국어가 아닌 lang이 붙은 요소 안, 입력칸·코드·스크립트·KaTeX는 건드리지 않는다. 낱말 하나가 두 span으로 갈리지 않으므로 lookup-ja 팝업과 함께 써도 된다.
 */
(function () {
  "use strict";
  const me = document.currentScript;
  const sel = (me && me.dataset.root) || "main";
  const C = "\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\u3005\u3006\uff66-\uff9f";
  const RUN = new RegExp("[" + C + "\u300c\u300e\uff08][" + C + "\u30fb\u3001\u3002\u300c-\u300f\uff08\uff09\u301c0-9\uff10-\uff19]*", "g");
  const TEST = new RegExp("[" + C + "]");
  const SKIP = "textarea,input,select,script,style,code,pre,.katex,svg,[contenteditable]";

  function wrapText(n) {
    const t = n.nodeValue;
    if (!TEST.test(t)) return;
    const p = n.parentElement;
    if (!p || p.closest(SKIP)) return;
    const L = p.closest("[lang]");
    if (L && L.lang && !/^ko(-|$)/i.test(L.lang)) return;   // 이미 다른 언어로 표시된 곳(lang="ja"·"en")은 그대로
    RUN.lastIndex = 0;
    const f = document.createDocumentFragment();
    let last = 0, m;
    while ((m = RUN.exec(t))) {
      if (m.index > last) f.appendChild(document.createTextNode(t.slice(last, m.index)));
      const s = document.createElement("span");
      s.lang = "ja"; s.textContent = m[0];
      f.appendChild(s);
      last = m.index + m[0].length;
    }
    if (!last) return;
    if (last < t.length) f.appendChild(document.createTextNode(t.slice(last)));
    p.replaceChild(f, n);
  }
  function scan(root) {
    if (!root) return;
    if (root.nodeType === 3) { wrapText(root); return; }
    if (root.nodeType !== 1 || root.closest(SKIP) || root.lang === "ja") return;
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const list = [];
    let n;
    while ((n = w.nextNode())) list.push(n);
    list.forEach(wrapText);
  }
  function start() {
    document.querySelectorAll(sel).forEach((root) => {
      scan(root);
      new MutationObserver((ms) => {
        for (const m of ms) m.addedNodes.forEach(scan);
      }).observe(root, { childList: true, subtree: true });
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
