/* GingerSummer – felles skript: meny og lokale lenker */
(function () {
  "use strict";

  // Mobilmeny
  var knapp = document.querySelector(".nav-meny-knapp");
  var lenker = document.getElementById("nav-lenker");
  if (knapp && lenker) {
    var lukk = function () {
      lenker.classList.remove("open");
      knapp.setAttribute("aria-expanded", "false");
    };
    knapp.addEventListener("click", function () {
      var open = lenker.classList.toggle("open");
      knapp.setAttribute("aria-expanded", String(open));
    });
    lenker.addEventListener("click", function (e) {
      if (e.target.closest("a")) lukk();
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && lenker.classList.contains("open")) {
        lukk();
        knapp.focus();
      }
    });
    document.addEventListener("click", function (e) {
      if (!e.target.closest(".nav")) lukk();
    });
  }

  // Når sida er opna som fil på maskina (file://), peik mappelenker til index.html
  if (location.protocol === "file:") {
    document.querySelectorAll("a[href]").forEach(function (a) {
      var h = a.getAttribute("href");
      if (/^(https?:|mailto:|tel:|#)/.test(h)) return;
      var delar = h.split("#");
      if (delar[0] === "" ) return;
      if (/\/$/.test(delar[0])) delar[0] += "index.html";
      a.setAttribute("href", delar.join("#"));
    });
  }
})();
