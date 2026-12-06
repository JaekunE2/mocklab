/* [open-beta] 공개 사이트 "의견 보내기" — 로그인 없이 보내는 의견 창
 *   <script src="assets/feedback.js" data-api="https://mocklab.pages.dev/api/feedback" defer></script>
 *   build.py가 config.json "feedback_api"가 있을 때만 꼬리말에 넣는다(공개 배포본). 로컬·개발 빌드에는 없다.
 * 받는 쪽: Cloudflare Pages Function(deploy/cf/functions/api/feedback.js) → D1 → GX10이 베타 의견함으로 옮김(deploy/cf/feedback_pull.py)
 * 비공개 베타(8447)는 자기 의견 창(window.MLBeta)이 있으므로 그때는 아무것도 하지 않는다.
 */
(function () {
  "use strict";
  var me = document.currentScript;
  var API = me && me.getAttribute("data-api");
  if (!API || window.MLFeedback) return;
  var CATS = ["버그", "개선", "콘텐츠 오류", "기타"];
  var MAX_IMG = 1024 * 1024;
  var CSS = [
    ".mlf-fab{position:fixed;right:max(16px,env(safe-area-inset-right,0px));bottom:calc(16px + env(safe-area-inset-bottom,0px));z-index:44;display:inline-flex;align-items:center;gap:6px;min-height:44px;padding:0 16px 0 13px;border-radius:999px;border:1px solid var(--lab-rule-strong,#CBCDC4);background:var(--lab-paper,#fff);color:var(--lab-ink,#151A24);font:600 14px var(--lab-sans,system-ui,sans-serif);cursor:pointer;box-shadow:var(--lab-shadow-float,0 8px 24px rgba(0,0,0,.18))}",
    ".mlf-fab svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round;flex:none}",
    ".mlf-fab:hover{border-color:var(--lab-ink,#151A24)}.mlf-fab:focus-visible{outline:2px solid var(--lab-accent,#1F3A68);outline-offset:2px}",
    "@media (max-width:760px){.mlf-fab{padding:0;width:48px;height:48px;justify-content:center}.mlf-fab span{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}body:has(.lab-tabbar) .mlf-fab{bottom:calc(55px + 12px + env(safe-area-inset-bottom,0px))}html.kb-open .mlf-fab{display:none}}",
    "@media (max-width:899px){body:has(.tp-side) .mlf-fab{bottom:calc(84px + 12px + env(safe-area-inset-bottom,0px))}}",
    "body.ag-body .mlf-fab{display:none}@media print{.mlf-fab{display:none!important}}",
    ".mlf-bg{position:fixed;inset:0;z-index:80;background:rgba(10,12,16,.45);display:flex;align-items:flex-end;justify-content:center}@media (min-width:600px){.mlf-bg{align-items:center;padding:16px}}",
    ".mlf-dlg{width:min(520px,100%);max-height:calc(100dvh - 24px);overflow:auto;background:var(--lab-paper,#fff);color:var(--lab-ink,#151A24);border-radius:16px 16px 0 0;padding:20px 20px calc(18px + env(safe-area-inset-bottom,0px));font:15px/1.55 var(--lab-sans,system-ui,sans-serif);box-sizing:border-box}@media (min-width:600px){.mlf-dlg{border-radius:16px}}",
    ".mlf-dlg h2{margin:0 0 4px;font-size:18px;letter-spacing:-.02em}.mlf-dlg p{margin:0 0 10px}.mlf-mut{color:var(--lab-muted,#5A6170);font-size:13.5px}",
    ".mlf-cats{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0}.mlf-cats label{display:inline-flex;align-items:center;min-height:40px;padding:0 14px;border-radius:999px;border:1px solid var(--lab-rule-strong,#CBCDC4);cursor:pointer;font-size:14px}",
    ".mlf-cats input{position:absolute;opacity:0;width:1px;height:1px}.mlf-cats label:has(input:checked){background:var(--lab-ink,#151A24);color:var(--lab-ground,#F4F4EF);border-color:var(--lab-ink,#151A24);font-weight:700}.mlf-cats label:has(input:focus-visible){outline:2px solid var(--lab-accent,#1F3A68);outline-offset:2px}",
    ".mlf-dlg textarea{width:100%;min-height:120px;box-sizing:border-box;padding:10px 12px;border:1px solid var(--lab-rule-strong,#CBCDC4);border-radius:10px;background:var(--lab-ground,#F4F4EF);color:inherit;font:16px/1.5 var(--lab-sans,system-ui,sans-serif);resize:vertical}",
    ".mlf-file{margin:10px 0;font-size:14px}.mlf-file input{font-size:14px;max-width:100%}.mlf-hp{position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden}",
    ".mlf-acts{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:12px}.mlf-acts button{min-height:44px;padding:0 18px;border-radius:10px;border:1px solid var(--lab-ink,#151A24);background:var(--lab-ink,#151A24);color:var(--lab-ground,#F4F4EF);font:600 15px var(--lab-sans,system-ui,sans-serif);cursor:pointer}.mlf-acts button.x{background:transparent;color:var(--lab-ink,#151A24);border-color:var(--lab-rule-strong,#CBCDC4)}",
    ".mlf-msg{min-height:1.4em;font-size:14px;margin-top:8px}.mlf-msg.err{color:var(--lab-warn,#B8412A)}.mlf-msg.ok{color:var(--lab-ok,#2B7A4C)}"
  ].join("\n");
  var ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v9a1.5 1.5 0 0 1-1.5 1.5H9l-4.2 3.5A.5.5 0 0 1 4 19.1z"/><path d="M8 9h8M8 12h5"/></svg>';
  function el(tag, attrs, html) { var e = document.createElement(tag); for (var k in attrs || {}) e.setAttribute(k, attrs[k]); if (html != null) e.innerHTML = html; return e; }
  var bg = null, lastFocus = null, opened = 0;
  function close() { if (!bg) return; bg.remove(); bg = null; document.removeEventListener("keydown", onKey); if (lastFocus) try { lastFocus.focus(); } catch (e) {} }
  function onKey(e) { if (e.key === "Escape") close(); }
  function open(preset) {
    if (bg) return;
    lastFocus = document.activeElement; opened = Date.now();
    bg = el("div", { "class": "mlf-bg" });
    var cats = CATS.map(function (c, i) { return '<label><input type="radio" name="mlf-cat" value="' + c + '"' + ((preset && preset.category === c) || (!preset && i === 0) ? " checked" : "") + "><span>" + c + "</span></label>"; }).join("");
    bg.innerHTML = '<div class="mlf-dlg" role="dialog" aria-modal="true" aria-labelledby="mlf-t">' +
      '<h2 id="mlf-t">의견 보내기</h2><p class="mlf-mut">오픈 베타예요. 틀린 문항, 불편한 점, 바라는 기능을 알려 주세요. 로그인은 필요 없어요.</p>' +
      '<div class="mlf-cats" role="radiogroup" aria-label="종류">' + cats + "</div>" +
      '<label for="mlf-text" class="mlf-mut">내용</label><textarea id="mlf-text" maxlength="4000" placeholder="어느 화면에서 무엇을 했더니 어떻게 됐는지 적어 주시면 빨리 고칠 수 있어요. (이름·연락처 같은 개인정보는 적지 마세요)"></textarea>' +
      '<div class="mlf-hp" aria-hidden="true"><label>웹사이트<input id="mlf-hp" tabindex="-1" autocomplete="off"></label></div>' +
      '<div class="mlf-file"><label for="mlf-img" class="mlf-mut">화면 캡처 (선택, 그림 1MB까지)</label><br><input type="file" id="mlf-img" accept="image/png,image/jpeg,image/webp,image/gif"></div>' +
      '<p class="mlf-mut">지금 페이지 주소, 화면 크기, 브라우저 정보가 함께 전송돼요. 답장이 필요하면 <a href="' + (document.querySelector('a[href$="contact.html"]') || { getAttribute: function () { return "contact.html"; } }).getAttribute("href") + '">문의</a>를 이용해 주세요.</p>' +
      '<div class="mlf-acts"><button type="button" id="mlf-send">보내기</button><button type="button" class="x" id="mlf-close">닫기</button></div>' +
      '<p class="mlf-msg" id="mlf-msg" role="status"></p></div>';
    document.body.appendChild(bg);
    bg.addEventListener("click", function (e) { if (e.target === bg) close(); });
    document.addEventListener("keydown", onKey);
    var $ = function (id) { return document.getElementById(id); };
    $("mlf-close").onclick = close;
    if (preset && preset.message) $("mlf-text").value = preset.message;
    $("mlf-text").focus();
    $("mlf-send").onclick = function () {
      var msg = $("mlf-msg"), text = $("mlf-text").value.trim(), f = $("mlf-img").files[0];
      var cat = (bg.querySelector('input[name="mlf-cat"]:checked') || {}).value || "기타";
      if (text.length < 2) { msg.className = "mlf-msg err"; msg.textContent = "내용을 적어 주세요."; return; }
      if (f && f.size > MAX_IMG) { msg.className = "mlf-msg err"; msg.textContent = "그림이 1MB보다 커요. 더 작게 캡처해 주세요."; return; }
      var body = { category: cat, message: text, hp: $("mlf-hp").value, dt: Date.now() - opened,
        context: { url: location.href.slice(0, 300), viewport: innerWidth + "x" + innerHeight + "@" + (window.devicePixelRatio || 1), ua: navigator.userAgent } };
      $("mlf-send").disabled = true; msg.className = "mlf-msg"; msg.textContent = "보내는 중…";
      var go = function () {
        fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
          .then(function (r) { return r.json().catch(function () { return { ok: false, error: "서버 응답 " + r.status }; }); })
          .then(function (d) {
            if (!d.ok) throw new Error(d.error || "실패");
            msg.className = "mlf-msg ok"; msg.textContent = "보냈어요 (접수 번호 " + d.id + "). 고마워요!";
            $("mlf-text").value = ""; $("mlf-img").value = "";
          })
          .catch(function (e) { msg.className = "mlf-msg err"; msg.textContent = "보내지 못했어요: " + e.message; })
          .then(function () { var b = $("mlf-send"); if (b) b.disabled = false; });
      };
      if (f) {
        var rd = new FileReader();
        rd.onload = function () { body.image = { name: f.name, type: f.type, data: String(rd.result) }; go(); };
        rd.onerror = function () { msg.className = "mlf-msg err"; msg.textContent = "그림을 읽지 못했어요."; $("mlf-send").disabled = false; };
        rd.readAsDataURL(f);
      } else go();
    };
  }
  window.MLFeedback = { open: open, close: close };
  function mount() {
    if (window.MLBeta || document.querySelector(".mlb-fab, .mlf-fab")) return;   // 비공개 베타는 자기 의견 창을 쓴다
    document.head.appendChild(el("style", { id: "mlf-css" }, CSS));
    var fab = el("button", { "class": "mlf-fab", type: "button", "aria-label": "의견 보내기" }, ICON + "<span>의견 보내기</span>");
    fab.onclick = function () { open(); };
    document.body.appendChild(fab);
  }
  // 베타 스크립트가 늦게 붙는 경우를 기다렸다가 판단
  var go = function () { setTimeout(mount, 0); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", go, { once: true }); else go();
})();
