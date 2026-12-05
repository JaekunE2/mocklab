/* [img-zoom] 그림 크게 보기(라이트박스) — app.js가 img[data-zoom]을 처음 누를 때 불러온다(과목 무관).
 *  - 그림: data-full(큰 그림 주소, 없으면 src) · alt · data-credit(출처 한 줄) · data-href(출처 페이지, 있으면 링크)
 *  - 닫기: 닫기 단추·Esc·바깥 누르기. 두 번 누르기(더블 탭)로 2배 ↔ 맞춤. 휴대폰은 두 손가락 확대도 그대로 된다.
 *  - window.MocklabZoom.open(img) */
(function () {
  "use strict";
  if (window.MocklabZoom) return;
  const css = `
.mz-dlg{position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:0;border:0;background:rgba(10,10,12,.92);color:#f3f3f3;display:none}
.mz-dlg[open]{display:grid;grid-template-rows:auto 1fr auto}
.mz-dlg::backdrop{background:rgba(10,10,12,.92)}
.mz-top{display:flex;justify-content:flex-end;padding:max(10px,env(safe-area-inset-top)) 12px 6px}
.mz-x{appearance:none;border:1px solid rgba(255,255,255,.35);background:rgba(255,255,255,.08);color:#fff;border-radius:999px;min-width:44px;min-height:44px;padding:0 16px;font:600 14px/1 system-ui,sans-serif;cursor:pointer}
.mz-x:focus-visible{outline:2px solid #fff;outline-offset:2px}
.mz-stage{overflow:auto;display:grid;place-items:center;touch-action:pinch-zoom pan-x pan-y;-webkit-overflow-scrolling:touch;overscroll-behavior:contain}
.mz-stage img{display:block;max-width:calc(100vw - 24px);max-height:calc(100dvh - 140px);width:auto;height:auto;object-fit:contain;background:#fff;border-radius:4px;cursor:zoom-in;user-select:none}
.mz-stage.big{place-items:start}
.mz-stage.big img{max-width:none;max-height:none;width:calc(min(100vw,1200px) * 2);cursor:zoom-out}
.mz-cap{padding:8px 16px max(12px,env(safe-area-inset-bottom));font:13px/1.5 system-ui,sans-serif;text-align:center;color:#d6d6d6}
.mz-cap a{color:#fff;text-decoration:underline}
.mz-cap .mz-hint{display:block;color:#a8a8a8;font-size:12px;margin-top:2px}
body.mz-lock{overflow:hidden}`;
  let dlg, stage, pic, cap, last = null;
  function build() {
    const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
    dlg = document.createElement("dialog");
    dlg.className = "mz-dlg"; dlg.setAttribute("aria-label", "그림 크게 보기");
    dlg.innerHTML = `<div class="mz-top"><button type="button" class="mz-x" data-mz-close>닫기 ✕</button></div><div class="mz-stage"><img alt=""></div><p class="mz-cap"></p>`;
    document.body.appendChild(dlg);
    stage = dlg.querySelector(".mz-stage"); pic = stage.querySelector("img"); cap = dlg.querySelector(".mz-cap");
    dlg.addEventListener("click", (e) => {
      if (e.target.closest("[data-mz-close]") || e.target === stage || e.target === dlg) close();
    });
    pic.addEventListener("dblclick", toggle);
    let tap = 0;
    pic.addEventListener("touchend", (e) => { const t = Date.now(); if (t - tap < 300 && e.touches.length === 0) { e.preventDefault(); toggle(); tap = 0; } else tap = t; });
    dlg.addEventListener("cancel", (e) => { e.preventDefault(); close(); });
    dlg.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); close(); } });
  }
  function toggle() { stage.classList.toggle("big"); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]); }
  function open(img) {
    if (!dlg) build();
    last = img;
    stage.classList.remove("big");
    pic.src = img.dataset.full || img.currentSrc || img.src;
    pic.alt = img.alt || "";
    const cr = img.dataset.credit || "", href = img.dataset.href || "";
    cap.innerHTML = (img.dataset.cap ? `<span>${esc(img.dataset.cap)}</span>` : "") + (cr ? ` <span>${href ? `<a href="${esc(href)}" target="_blank" rel="noopener">${esc(cr)}</a>` : esc(cr)}</span>` : "") +
      `<span class="mz-hint">두 번 누르면 확대 · 바깥을 누르거나 Esc로 닫기</span>`;
    document.body.classList.add("mz-lock");
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
    dlg.querySelector(".mz-x").focus();
  }
  function close() {
    if (!dlg) return;
    if (dlg.close && dlg.open) dlg.close(); else dlg.removeAttribute("open");
    document.body.classList.remove("mz-lock");
    if (last && last.isConnected) { try { last.focus({ preventScroll: true }); } catch (_) {} }
  }
  window.MocklabZoom = { open, close };
})();
