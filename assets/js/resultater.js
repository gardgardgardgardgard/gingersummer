/* GingerSummer Julecup – resultatside
   Hentar data frå Google Sheets (via Apps Script) og reknar ut tabellane.
   Legg til ?demo i adressa for å sjå sida med prøvedata. */
(function () {
  "use strict";

  var CFG = window.GS || {};
  var ENDPOINT = (CFG.endpoint || "").trim();
  var MAKS = CFG.maksLag || 15;
  var DEMO = new URLSearchParams(location.search).has("demo");
  var rot = document.querySelector("[data-resultat]");
  var oppdatert = document.querySelector("[data-oppdatert]");
  var oppdatertTekst = document.querySelector("[data-oppdatert-tekst]");
  var OPPDATER_MS = 4000;

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function tal(v) {
    if (v === "" || v == null) return null;
    var n = Number(v);
    return isNaN(n) ? null : n;
  }
  function spelt(k) { return tal(k.hol1) !== null && tal(k.hol2) !== null; }

  /* ── Utrekning ── */

  function tabell(gruppe, kampar) {
    var rad = {};
    var leggTil = function (namn) {
      if (namn && !rad[namn]) rad[namn] = { namn: namn, k: 0, s: 0, u: 0, t: 0, hv: 0, ht: 0, p: 0 };
    };
    (gruppe.lag || []).forEach(leggTil);
    kampar.forEach(function (k) { leggTil(k.lag1); leggTil(k.lag2); });
    kampar.forEach(function (k) {
      if (!spelt(k) || !rad[k.lag1] || !rad[k.lag2]) return;
      var a = rad[k.lag1], b = rad[k.lag2], h1 = tal(k.hol1), h2 = tal(k.hol2);
      a.k++; b.k++;
      a.hv += h1; a.ht += h2; b.hv += h2; b.ht += h1;
      if (h1 > h2) { a.s++; a.p += 3; b.t++; }
      else if (h2 > h1) { b.s++; b.p += 3; a.t++; }
      else { a.u++; b.u++; a.p++; b.p++; }
    });
    return Object.keys(rad).map(function (n) { return rad[n]; }).sort(samanlikn);
  }

  function samanlikn(a, b) {
    return (b.p - a.p) ||
      ((b.hv - b.ht) - (a.hv - a.ht)) ||
      (b.hv - a.hv) ||
      a.namn.localeCompare(b.namn, "nn");
  }

  function pluss(n) { return n > 0 ? "+" + n : String(n); }

  /* ── Teikning ── */

  function seksjon(tittel, innhald, klasse) {
    return '<section class="res-seksjon ' + (klasse || "") + '"><div class="wrap">' +
      '<h2 class="res-tittel">' + esc(tittel) + "</h2>" + innhald + "</div></section>";
  }

  function teiknTabell(gruppe, rader, kampar) {
    var spelte = kampar.filter(spelt).length;
    var h = '<article class="gruppekort">' +
      '<header class="gruppekort-hovud"><h3>Gruppe ' + esc(gruppe.gruppe) + "</h3>" +
      '<span>' + spelte + " av " + kampar.length + " kampar spelte</span></header>" +
      '<div class="tabell-rull"><table class="tabell">' +
      '<caption class="visuelt-skjult">Tabell for gruppe ' + esc(gruppe.gruppe) + "</caption>" +
      '<thead><tr><th scope="col" class="t-plass"><span class="visuelt-skjult">Plass</span></th>' +
      '<th scope="col" class="t-lag">Lag</th>' +
      '<th scope="col"><abbr title="Kampar">K</abbr></th>' +
      '<th scope="col"><abbr title="Sigrar">S</abbr></th>' +
      '<th scope="col"><abbr title="Uavgjort">U</abbr></th>' +
      '<th scope="col"><abbr title="Tap">T</abbr></th>' +
      '<th scope="col"><abbr title="Holdifferanse">+/−</abbr></th>' +
      '<th scope="col" class="t-poeng"><abbr title="Poeng">P</abbr></th></tr></thead><tbody>';
    rader.forEach(function (r, i) {
      var kl = i < 2 ? "vidare" : i === 2 ? "trear" : "";
      h += '<tr class="' + kl + '"><td class="t-plass">' + (i + 1) + "</td>" +
        '<th scope="row" class="t-lag">' + esc(r.namn) + "</th>" +
        "<td>" + r.k + "</td><td>" + r.s + "</td><td>" + r.u + "</td><td>" + r.t + "</td>" +
        "<td>" + pluss(r.hv - r.ht) + '</td><td class="t-poeng">' + r.p + "</td></tr>";
    });
    h += "</tbody></table></div>";

    if (kampar.length) {
      h += '<details class="kampar"><summary>Kampar i gruppe ' + esc(gruppe.gruppe) + "</summary><ul>";
      kampar.forEach(function (k) {
        var s = spelt(k), h1 = tal(k.hol1), h2 = tal(k.hol2);
        h += '<li class="' + (s ? "spelt" : "") + '">' +
          '<span class="' + (s && h1 > h2 ? "vinn" : "") + '">' + esc(k.lag1) + "</span>" +
          '<span class="kamp-res">' + (s ? h1 + "–" + h2 : "–") + "</span>" +
          '<span class="' + (s && h2 > h1 ? "vinn" : "") + '">' + esc(k.lag2) + "</span></li>";
      });
      h += "</ul></details>";
    }
    return h + "</article>";
  }

  function teiknTrearar(tredjar) {
    tredjar.sort(samanlikn);
    var h = '<div class="tabell-rull"><table class="tabell tabell--trear">' +
      '<caption class="visuelt-skjult">Rangering av lag på tredjeplass</caption>' +
      '<thead><tr><th scope="col" class="t-plass"><span class="visuelt-skjult">Plass</span></th>' +
      '<th scope="col" class="t-lag">Lag</th><th scope="col">Gruppe</th>' +
      '<th scope="col"><abbr title="Holdifferanse">+/−</abbr></th>' +
      '<th scope="col" class="t-poeng"><abbr title="Poeng">P</abbr></th></tr></thead><tbody>';
    tredjar.forEach(function (r, i) {
      h += '<tr class="' + (i < 2 ? "vidare" : "") + '"><td class="t-plass">' + (i + 1) + "</td>" +
        '<th scope="row" class="t-lag">' + esc(r.namn) + "</th><td>" + esc(r.gruppe) + "</td>" +
        "<td>" + pluss(r.hv - r.ht) + '</td><td class="t-poeng">' + r.p + "</td></tr>";
    });
    return h + "</tbody></table></div>" +
      '<p class="forklaring"><span class="merke merke--vidare"></span>Dei to beste treararane går vidare til kvartfinalen.</p>';
  }

  var RUNDAR = ["Kvartfinale", "Semifinale", "Bronsefinale", "Finale"];

  function teiknSluttspel(kampar) {
    var per = {};
    kampar.forEach(function (k) {
      var r = RUNDAR.filter(function (n) { return String(k.runde || "").toLowerCase().indexOf(n.toLowerCase()) === 0; })[0];
      if (!r) return;
      (per[r] = per[r] || []).push(k);
    });
    var h = '<div class="brakett-res">';
    RUNDAR.forEach(function (r) {
      var liste = per[r] || [];
      var ventar = { Kvartfinale: 4, Semifinale: 2, Bronsefinale: 1, Finale: 1 }[r];
      h += '<div class="b-runde b-' + r.toLowerCase() + '"><h3>' + r +
        '<span>' + (r === "Finale" ? "Best av fem hol" : "Best av tre hol") + "</span></h3>";
      for (var i = 0; i < ventar; i++) {
        var k = liste[i] || {};
        var s = spelt(k), h1 = tal(k.hol1), h2 = tal(k.hol2);
        h += '<div class="b-kamp' + (r === "Finale" ? " b-kamp--finale" : "") + '">' +
          '<div class="b-lag' + (s && h1 > h2 ? " vinn" : "") + '"><span>' + (k.lag1 ? esc(k.lag1) : "Ikkje klart") + "</span><b>" + (s ? h1 : "") + "</b></div>" +
          '<div class="b-lag' + (s && h2 > h1 ? " vinn" : "") + '"><span>' + (k.lag2 ? esc(k.lag2) : "Ikkje klart") + "</span><b>" + (s ? h2 : "") + "</b></div></div>";
      }
      h += "</div>";
    });
    return h + "</div>";
  }

  function teiknPameldte(lag) {
    var pa = lag.filter(function (l) { return l.status !== "venteliste"; });
    var vent = lag.filter(function (l) { return l.status === "venteliste"; });
    var h = '<p class="res-ingress">' + pa.length + " av " + MAKS + " lag er påmelde.</p>";
    if (pa.length) {
      h += '<ol class="lagliste">';
      pa.forEach(function (l) {
        h += "<li><b>" + esc(l.namn) + "</b><span>" + esc((l.spelarar || []).filter(Boolean).join(" og ")) + "</span></li>";
      });
      h += "</ol>";
    }
    if (vent.length) {
      h += '<h3 class="vente-tittel">Venteliste</h3><ol class="lagliste lagliste--vent">';
      vent.forEach(function (l) {
        h += "<li><b>" + esc(l.namn) + "</b><span>" + esc((l.spelarar || []).filter(Boolean).join(" og ")) + "</span></li>";
      });
      h += "</ol>";
    }
    return h;
  }

  function teikn(d) {
    if (d.maks) MAKS = d.maks;
    var grupper = (d.grupper || []).filter(function (g) { return g.lag && g.lag.length; });
    var kampar = d.kampar || [];
    var sluttspel = (d.sluttspel || []).filter(function (k) { return k.lag1 || k.lag2; });
    var html = "";

    if (!grupper.length && !(d.lag || []).length) {
      html = '<section class="res-seksjon"><div class="wrap tom">' +
        '<img src="../assets/brand/maskot.webp" alt="" width="530" height="900" />' +
        "<div><h2>Resultata kjem på turneringsdagen</h2>" +
        "<p>Her ser du gruppetabellar, kampar og sluttspel laurdag 19. desember. Påmeldinga opnar søndag 6. desember kl. 15.00.</p>" +
        '<a class="knapp" href="../#pamelding">Til påmeldinga</a></div></div></section>';
      rot.innerHTML = html;
      return;
    }

    if (sluttspel.length) {
      html += seksjon("Sluttspel", teiknSluttspel(sluttspel), "res-seksjon--furu");
    }

    if (grupper.length) {
      var tredjar = [];
      var g = '<div class="gruppe-rutenett">';
      grupper.forEach(function (gr) {
        var mine = kampar.filter(function (k) { return String(k.gruppe).toUpperCase() === String(gr.gruppe).toUpperCase(); });
        var rader = tabell(gr, mine);
        if (rader[2]) tredjar.push(Object.assign({ gruppe: gr.gruppe }, rader[2]));
        g += teiknTabell(gr, rader, mine);
      });
      g += "</div>" +
        '<p class="forklaring"><span class="merke merke--vidare"></span>Vidare til kvartfinale ' +
        '<span class="merke merke--trear"></span>Kan gå vidare som ein av dei to beste treararane</p>';
      html += seksjon("Gruppespel", g);
      if (tredjar.length > 1) html += seksjon("Beste treararar", teiknTrearar(tredjar), "res-seksjon--smal");
    }

    if ((d.lag || []).length) {
      html += seksjon(grupper.length ? "Alle lag" : "Påmelde lag", teiknPameldte(d.lag), "res-seksjon--krem2");
    }

    rot.innerHTML = html;
  }

  /* ── Henting ── */

  function visOppdatert(t) {
    if (!oppdatert) return;
    var dato = t ? new Date(t) : new Date();
    oppdatert.hidden = false;
    oppdatertTekst.textContent = "Sist oppdatert kl. " +
      dato.toLocaleTimeString("nb-NO", { hour: "2-digit", minute: "2-digit", hour12: false });
  }

  var timer = 0;
  function hent() {
    clearTimeout(timer);
    var p = DEMO ? Promise.resolve(demodata()) :
      fetch(ENDPOINT + "?type=data", { cache: "no-store" }).then(function (r) { return r.json(); });
    p.then(function (d) {
      if (!d || !d.ok) throw new Error("ugyldig svar");
      // Ikkje teikn om att viss brukaren har opna ei kampliste
      var opne = Array.prototype.map.call(rot.querySelectorAll("details[open] summary"), function (s) { return s.textContent; });
      teikn(d);
      var k = document.querySelector("[data-kunngjering]");
      if (k) {
        k.hidden = !d.kunngjering;
        k.querySelector("[data-kunngjering-tekst]").textContent = d.kunngjering || "";
      }
      rot.querySelectorAll("details summary").forEach(function (s) {
        if (opne.indexOf(s.textContent) > -1) s.parentElement.open = true;
      });
      rot.setAttribute("aria-busy", "false");
      visOppdatert(d.oppdatert);
    }).catch(function () {
      if (rot.getAttribute("aria-busy") === "true") {
        rot.innerHTML = '<section class="res-seksjon"><div class="wrap"><p class="res-ingress">Fekk ikkje henta resultata. Prøv å laste sida på nytt.</p></div></section>';
        rot.setAttribute("aria-busy", "false");
      }
    }).then(function () {
      if (!DEMO) timer = setTimeout(hent, OPPDATER_MS);
    });
  }

  if (!ENDPOINT && !DEMO) {
    teikn({ ok: true });
    rot.setAttribute("aria-busy", "false");
  } else {
    hent();
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden && !DEMO) hent();
    });
  }

  /* ── Prøvedata (?demo) ── */

  function demodata() {
    var namn = ["Bogey Boys", "Ingefærøl", "Slice Girls", "Putt Putt", "Fore Play", "Grøne Gutar",
      "Nissane", "Birdie Brødrene", "Sandkassa", "Pinnefjes", "Julebordet", "Rudolf & Co",
      "Shank You", "Mulligan", "Tee-Rex"];
    var lag = namn.map(function (n, i) {
      return { namn: n, spelarar: ["Spelar " + (i * 2 + 1), "Spelar " + (i * 2 + 2)], status: "pameldt" };
    });
    lag.push({ namn: "Ventelaget", spelarar: ["Ola", "Kari"], status: "venteliste" });
    var grupper = [
      { gruppe: "A", lag: namn.slice(0, 5) },
      { gruppe: "B", lag: namn.slice(5, 10) },
      { gruppe: "C", lag: namn.slice(10, 15) }
    ];
    var kampar = [];
    var res = [[2, 1], [0, 2], [1, 1], [3, 0], [1, 0], [2, 0], [0, 1], [1, 2], [2, 2], [1, 0]];
    grupper.forEach(function (g, gi) {
      var n = 0;
      for (var a = 0; a < 5; a++) for (var b = a + 1; b < 5; b++) {
        var r = res[(n + gi * 3) % res.length];
        var ferdig = gi < 2 || n < 6;
        kampar.push({ gruppe: g.gruppe, lag1: g.lag[a], lag2: g.lag[b], hol1: ferdig ? r[0] : "", hol2: ferdig ? r[1] : "" });
        n++;
      }
    });
    var sluttspel = [
      { runde: "Kvartfinale", lag1: "Bogey Boys", lag2: "Mulligan", hol1: 2, hol2: 1 },
      { runde: "Kvartfinale", lag1: "Nissane", lag2: "Putt Putt", hol1: 1, hol2: 2 },
      { runde: "Kvartfinale", lag1: "Shank You", lag2: "Grøne Gutar", hol1: "", hol2: "" },
      { runde: "Kvartfinale", lag1: "Ingefærøl", lag2: "Pinnefjes", hol1: "", hol2: "" }
    ];
    return { ok: true, oppdatert: new Date().toISOString(), lag: lag, grupper: grupper, kampar: kampar, sluttspel: sluttspel };
  }
})();
