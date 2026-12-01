/* Sommar 2026 – lysboks med tastatur og sveip */
(function () {
  "use strict";

  var lenker = Array.prototype.slice.call(document.querySelectorAll(".galleri .foto"));
  var boks = document.querySelector(".lysboks");
  if (!lenker.length || !boks || typeof boks.showModal !== "function") return;

  var bilete = boks.querySelector(".lysboks-bilete");
  var tal = boks.querySelector(".lysboks-tal");
  var roleg = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var no = 0;
  var opnar = null;

  function last(i) {
    var l = lenker[(i + lenker.length) % lenker.length];
    var im = new Image();
    im.src = l.href;
    return im;
  }

  function vis(i, retning) {
    no = (i + lenker.length) % lenker.length;
    var l = lenker[no];
    tal.textContent = (no + 1) + " / " + lenker.length;
    bilete.alt = l.querySelector("img").alt;

    // Vis miniatyren med ein gong, byt til stort bilete når det er lasta
    bilete.src = l.querySelector("img").currentSrc || l.querySelector("img").src;
    bilete.width = +l.dataset.w;
    bilete.height = +l.dataset.h;
    bilete.classList.add("lastar");
    var stor = new Image();
    stor.onload = function () {
      if (lenker[no] !== l) return;
      bilete.src = stor.src;
      bilete.classList.remove("lastar");
    };
    stor.src = l.href;

    if (retning && !roleg) {
      bilete.animate(
        [{ transform: "translateX(" + (retning * 40) + "px)", opacity: .4 }, { transform: "none", opacity: 1 }],
        { duration: 280, easing: "cubic-bezier(.2,.8,.2,1)" }
      );
    }
    last(no + 1);
    last(no - 1);
  }

  lenker.forEach(function (l, i) {
    l.addEventListener("click", function (e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      opnar = l;
      boks.showModal();
      document.documentElement.style.overflow = "hidden";
      vis(i, 0);
    });
  });

  boks.addEventListener("close", function () {
    document.documentElement.style.overflow = "";
    bilete.removeAttribute("src");
    if (opnar) opnar.focus();
  });

  boks.querySelector(".lysboks-lukk").addEventListener("click", function () { boks.close(); });
  boks.querySelector(".lysboks-forrige").addEventListener("click", function () { vis(no - 1, -1); });
  boks.querySelector(".lysboks-neste").addEventListener("click", function () { vis(no + 1, 1); });

  // Klikk utanfor biletet lukkar
  boks.addEventListener("click", function (e) {
    if (e.target === boks || e.target.classList.contains("lysboks-scene")) boks.close();
  });

  boks.addEventListener("keydown", function (e) {
    if (e.key === "ArrowRight") { e.preventDefault(); vis(no + 1, 1); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); vis(no - 1, -1); }
  });

  // Sveip
  var x0 = null, y0 = null, t0 = 0;
  var scene = boks.querySelector(".lysboks-scene");
  scene.addEventListener("pointerdown", function (e) {
    if (e.pointerType === "mouse") return;
    x0 = e.clientX; y0 = e.clientY; t0 = Date.now();
  });
  scene.addEventListener("pointerup", function (e) {
    if (x0 === null) return;
    var dx = e.clientX - x0, dy = e.clientY - y0;
    x0 = null;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.3 && Date.now() - t0 < 800) {
      dx < 0 ? vis(no + 1, 1) : vis(no - 1, -1);
    } else if (dy > 90 && Math.abs(dy) > Math.abs(dx) * 1.5) {
      boks.close();
    }
  });
  scene.addEventListener("pointercancel", function () { x0 = null; });
})();
