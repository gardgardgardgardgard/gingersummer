/* GingerSummer Julecup – nedteljing, ledige plassar, påmelding, Vipps og snø */
(function () {
  "use strict";

  var CFG = window.GS || {};
  var ENDPOINT = (CFG.endpoint || "").trim();
  var param = new URLSearchParams(location.search);
  var FORHANDSVIS = param.has("forhandsvis");
  var roleg = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Tilstand – startar med config.js, blir overstyrt av svaret frå serveren
  var S = {
    opnar: Date.parse(CFG.opnar || "2026-12-06T15:00:00+01:00"),
    maks: CFG.maksLag || 15,
    pameldte: 0,
    stengt: false,
    pris: 700,
    vipps: null,
    kjend: false // har vi fått tal frå serveren?
  };

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var erOpen = function () { return FORHANDSVIS || Date.now() >= S.opnar; };
  var ledige = function () { return Math.max(0, S.maks - S.pameldte); };

  /* ── Nedteljing ── */

  var ned = $("[data-nedteljing]");
  var delar = {};
  ["d", "t", "m", "s"].forEach(function (k) { delar[k] = ned && $('[data-del="' + k + '"]', ned); });
  var srTekst = ned && $("[data-nedteljing-sr]", ned);
  var sistSr = 0, tikkId = 0;

  function to(n) { return n < 10 ? "0" + n : String(n); }
  function set(el, v) {
    if (!el || el.textContent === v) return;
    el.textContent = v;
    if (!roleg) { el.classList.remove("rull"); void el.offsetWidth; el.classList.add("rull"); }
  }

  function tikk() {
    clearTimeout(tikkId);
    var ms = S.opnar - Date.now();
    if (ms <= 0 || FORHANDSVIS) { opne(); return; }
    var sek = Math.floor(ms / 1000);
    var d = Math.floor(sek / 86400), t = Math.floor((sek % 86400) / 3600), m = Math.floor((sek % 3600) / 60);
    set(delar.d, to(d)); set(delar.t, to(t)); set(delar.m, to(m)); set(delar.s, to(sek % 60));
    if (srTekst && Date.now() - sistSr > 60000) {
      srTekst.textContent = d + " dagar, " + t + " timar og " + m + " minutt att";
      sistSr = Date.now();
    }
    tikkId = setTimeout(tikk, 1000 - (Date.now() % 1000) + 5);
  }

  /* ── Tilstandar i påmeldingsboksen ── */

  var boks = $(".pamelding-boks");
  var takkVist = false;
  function vis(tilstand) {
    if (!boks || takkVist) return;
    $$("[data-tilstand]", boks).forEach(function (el) {
      el.hidden = el.getAttribute("data-tilstand") !== tilstand;
    });
  }

  var opna = false;
  function opne() {
    if (!opna) {
      opna = true;
      hentStatus();
    }
    if (ned) ned.classList.add("er-open");
    oppdaterUI();
  }

  /* ── Ledige plassar ── */

  var prikkar = $(".plassar-prikkar");
  function lagPrikkar() {
    if (!prikkar || prikkar.children.length === S.maks) return;
    prikkar.innerHTML = "";
    for (var i = 0; i < S.maks; i++) prikkar.appendChild(document.createElement("span"));
  }

  function oppdaterUI() {
    var l = ledige();

    // Hero før opning
    var for_ = $("[data-ledige-for]");
    if (for_) for_.textContent = S.maks + " lag får plass, fyrst til mølla";

    // Hero etter opning
    var talEl = $("[data-ledige-tal]"), tekstEl = $("[data-ledige-tekst]");
    if (talEl) {
      talEl.textContent = String(l);
      tekstEl.textContent = l === 0 ? "ledige plassar. Meld på venteliste."
        : l === 1 ? "av " + S.maks + " plassar er ledig. Siste sjanse!"
        : "av " + S.maks + " plassar er ledige";
      talEl.parentElement.classList.toggle("fa-att", l > 0 && l <= 3);
    }

    // Prikkar i påmeldingsseksjonen
    lagPrikkar();
    $$("span", prikkar).forEach(function (p, i) { p.classList.toggle("teken", i < S.pameldte); });
    var plassTal = $("[data-plassar-tal]");
    if (plassTal) {
      plassTal.textContent = !S.kjend && !opna ? S.maks + " plassar"
        : l === 0 ? "Fullt. Nye lag kjem på venteliste."
        : l + " av " + S.maks + " plassar er ledige";
    }

    // Boksen
    if (S.stengt && !FORHANDSVIS) vis("stengt");
    else if (erOpen()) vis("open");
    else vis("last");

    var fulltMld = $("[data-fullt-melding]");
    if (fulltMld) fulltMld.hidden = !(S.kjend && l === 0);
    if (sendKnapp && !sendKnapp.disabled) {
      sendKnapp.textContent = S.kjend && l === 0 ? "Meld på venteliste" : "Meld på laget";
    }
    $$("[data-pris]").forEach(function (el) { el.textContent = S.pris; });
  }

  /* ── Kunngjering ── */

  function visKunngjering(tekst) {
    var k = $("[data-kunngjering]");
    if (!k) return;
    k.hidden = !tekst;
    $("[data-kunngjering-tekst]", k).textContent = tekst || "";
  }

  /* ── Status frå serveren ── */

  var statusId = 0;
  function hentStatus() {
    clearTimeout(statusId);
    if (!ENDPOINT) return;
    fetch(ENDPOINT + "?type=status", { cache: "no-store" })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (!d || !d.ok) return;
        var nyOpnar = Date.parse(d.opnar);
        var endraTid = !isNaN(nyOpnar) && nyOpnar !== S.opnar;
        if (!isNaN(nyOpnar)) S.opnar = nyOpnar;
        S.maks = d.maks || S.maks;
        S.pameldte = d.pameldte || 0;
        S.stengt = !!d.stengt;
        S.pris = d.pris || S.pris;
        S.vipps = d.vipps || null;
        S.kjend = true;
        visKunngjering(d.kunngjering);
        if (endraTid && !erOpen()) { opna = false; if (ned) ned.classList.remove("er-open"); tikk(); }
        oppdaterUI();
      })
      .catch(function () { /* sida fungerer utan */ })
      .then(function () {
        // Oftare oppdatering når påmeldinga er open, så folk ser at plassane går
        statusId = setTimeout(hentStatus, erOpen() ? 30000 : 300000);
      });
  }

  /* ── Skjema ── */

  var skjema = $(".skjema");
  var feilboks = skjema && $("[data-feil]", skjema);
  var sendKnapp = skjema && $(".skjema-send", skjema);

  var meldingar = {
    lagnamn: "Skriv inn eit lagnamn.",
    spelar1: "Skriv inn namnet på spelar 1.",
    spelar2: "Skriv inn namnet på spelar 2.",
    telefon: "Skriv inn eit mobilnummer vi kan nå dykk på.",
    epost: "Skriv inn ei gyldig e-postadresse."
  };

  function feltFeil(input, tekst) {
    var felt = input.closest(".felt");
    var p = $(".felt-feil", felt);
    if (tekst) {
      if (!p) {
        p = document.createElement("p");
        p.className = "felt-feil";
        p.id = input.id + "-feil";
        felt.appendChild(p);
      }
      p.textContent = tekst;
      input.setAttribute("aria-invalid", "true");
      input.setAttribute("aria-describedby", p.id);
    } else {
      if (p) p.remove();
      input.removeAttribute("aria-invalid");
      input.removeAttribute("aria-describedby");
    }
  }

  function sjekk(input) {
    if (!meldingar[input.name]) return true;
    var v = input.value.trim();
    var ok = v.length > 0;
    if (ok && input.name === "telefon") ok = v.replace(/[^\d]/g, "").length >= 8;
    if (ok && input.name === "epost") ok = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
    feltFeil(input, ok ? "" : meldingar[input.name]);
    return ok;
  }

  function visFeil(tekst) {
    feilboks.textContent = tekst;
    feilboks.hidden = !tekst;
  }

  if (skjema) {
    $$("input, textarea", skjema).forEach(function (el) {
      el.addEventListener("blur", function () { if (el.value) sjekk(el); });
      el.addEventListener("input", function () { if (el.getAttribute("aria-invalid") === "true") sjekk(el); });
    });

    skjema.addEventListener("submit", function (e) {
      e.preventDefault();
      visFeil("");

      var forste = null;
      $$("input[required]", skjema).forEach(function (el) { if (!sjekk(el) && !forste) forste = el; });
      if (forste) { forste.focus(); return; }

      if (!erOpen()) { visFeil("Påmeldinga er ikkje open enno."); return; }
      if (!ENDPOINT) { visFeil("Påmeldinga er ikkje kopla til lagring enno. Prøv igjen seinare."); return; }

      var data = {};
      new FormData(skjema).forEach(function (v, k) { data[k] = String(v).trim(); });

      sendKnapp.disabled = true;
      sendKnapp.setAttribute("aria-busy", "true");
      var opphavleg = sendKnapp.textContent;
      sendKnapp.textContent = "Sender påmeldinga …";

      fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(data)
      })
        .then(function (r) { return r.json(); })
        .then(function (svar) {
          if (!svar || !svar.ok) throw new Error((svar && svar.feil) || "Noko gjekk gale. Prøv igjen.");
          if (typeof svar.pameldte === "number") S.pameldte = svar.pameldte;
          if (svar.maks) S.maks = svar.maks;
          if (svar.pris) S.pris = svar.pris;
          S.kjend = true;
          visTakk(data.lagnamn, svar);
          oppdaterUI();
        })
        .catch(function (err) {
          visFeil(err && err.message && err.message !== "Failed to fetch"
            ? err.message
            : "Fekk ikkje kontakt med påmeldinga. Sjekk nettet og prøv igjen.");
        })
        .then(function () {
          sendKnapp.disabled = false;
          sendKnapp.removeAttribute("aria-busy");
          if (sendKnapp.textContent === "Sender påmeldinga …") sendKnapp.textContent = opphavleg;
        });
    });
  }

  /* ── Takk + Vipps ── */

  function visTakk(lagnamn, svar) {
    var tittel = $("[data-takk-tittel]"), tekst = $("[data-takk-tekst]");
    var betal = $("[data-betal]"), manglar = $("[data-betal-manglar]");

    if (svar.status === "venteliste") {
      tittel.textContent = "De står på venteliste";
      tekst.textContent = lagnamn + " er nummer " + svar.plass + " på ventelista. Vi tek kontakt om det losnar, og då betaler de.";
      betal.hidden = true;
      manglar.hidden = true;
    } else {
      tittel.textContent = lagnamn + " er påmeldt";
      tekst.textContent = "De har plass nummer " + svar.plass + " av " + S.maks + ". Plassen er sikra når startkontingenten er betalt.";
      var v = svar.vipps;
      if (v && v.nummer && v.lenke) {
        betal.hidden = false;
        manglar.hidden = true;
        $("[data-vipps-lenke]").href = v.lenke;
        $("[data-vipps-nummer]").textContent = v.nummer.replace(/(\d{3})(\d{2})(\d{3})/, "$1 $2 $3");
        $("[data-betal-lagnamn]").textContent = "«" + lagnamn + "»";
        teiknQr(v.lenke);
        var kopier = $("[data-kopier]");
        kopier.onclick = function () { kopierTekst(v.nummer, kopier); };
      } else {
        betal.hidden = true;
        manglar.hidden = false;
      }
    }

    vis("takk");
    takkVist = true;
    var wrap = $('[data-tilstand="takk"]');
    wrap.focus({ preventScroll: true });
    wrap.scrollIntoView({ behavior: roleg ? "auto" : "smooth", block: "start" });
  }

  function teiknQr(tekst) {
    var mal = $("[data-qr]");
    if (!mal) return;
    if (typeof window.qrcode !== "function") {
      // Biblioteket er lasta med defer; prøv igjen litt seinare
      setTimeout(function () { teiknQr(tekst); }, 200);
      return;
    }
    var q = window.qrcode(0, "M");
    q.addData(tekst);
    q.make();
    mal.innerHTML = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
  }

  function kopierTekst(tekst, knapp) {
    var ferdig = function () {
      var o = knapp.textContent;
      knapp.textContent = "Kopiert";
      knapp.classList.add("ok");
      setTimeout(function () { knapp.textContent = o; knapp.classList.remove("ok"); }, 1800);
    };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(tekst).then(ferdig, function () {});
    } else {
      var t = document.createElement("textarea");
      t.value = tekst;
      t.style.position = "fixed"; t.style.opacity = "0";
      document.body.appendChild(t);
      t.select();
      try { document.execCommand("copy"); ferdig(); } catch (e) { /* ignorer */ }
      t.remove();
    }
  }

  /* ── Start ── */

  oppdaterUI();
  if (erOpen()) opne(); else { tikk(); hentStatus(); }

  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) {
      if (erOpen()) opne(); else tikk();
      hentStatus();
    }
  });

  // Testvisning av takk-boksen: ?forhandsvis&takk
  if (FORHANDSVIS && param.has("takk")) {
    visTakk("Bogey Boys", {
      status: "pameldt", plass: 4,
      vipps: { nummer: "91234567", lenke: "https://qr.vipps.no/28/2/01/031/4791234567?v=1" }
    });
  }

  /* ── Snø i hero ── */

  var lerret = $(".hero-sno");
  if (lerret && !roleg && lerret.getContext) {
    var ctx = lerret.getContext("2d");
    var hero = lerret.parentElement;
    var flak = [];
    var B = 0, H = 0, kjorer = false, synleg = true, rid = 0;

    var nyttFlak = function (kvar) {
      var r = Math.random();
      return {
        x: Math.random() * B, y: kvar ? Math.random() * H : -6,
        r: .6 + r * 2, v: .25 + r * .7, a: .18 + r * .45,
        f: Math.random() * Math.PI * 2, s: .004 + Math.random() * .01
      };
    };
    var storleik = function () {
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      B = hero.clientWidth; H = hero.clientHeight;
      lerret.width = B * dpr; lerret.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var tal = Math.min(90, Math.round(B / 16));
      while (flak.length < tal) flak.push(nyttFlak(true));
      flak.length = tal;
    };
    var teikn = function () {
      ctx.clearRect(0, 0, B, H);
      for (var i = 0; i < flak.length; i++) {
        var p = flak[i];
        p.y += p.v; p.f += p.s; p.x += Math.sin(p.f) * .35;
        if (p.y > H + 6) { flak[i] = nyttFlak(false); continue; }
        ctx.beginPath();
        ctx.fillStyle = "rgba(255,249,239," + p.a + ")";
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      rid = requestAnimationFrame(teikn);
    };
    var start = function () {
      if (kjorer || !synleg || document.hidden) return;
      kjorer = true; rid = requestAnimationFrame(teikn);
    };
    var stopp = function () { kjorer = false; cancelAnimationFrame(rid); };

    storleik();
    var rt;
    window.addEventListener("resize", function () { clearTimeout(rt); rt = setTimeout(storleik, 150); });
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (e) { synleg = e[0].isIntersecting; synleg ? start() : stopp(); }).observe(hero);
    }
    document.addEventListener("visibilitychange", function () { document.hidden ? stopp() : start(); });
    start();
  }
})();
