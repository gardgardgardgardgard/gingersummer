/* Juleturneringen – live tabell, finalar og konferansier.
   På localhost blir alt lagra i nettlesaren, så ein trygt kan prøve seg fram.
   Legg til ?live lokalt for å bruke den ekte lagringa. */
(function () {
  "use strict";

  var M = window.GSMongo;
  var ENDPOINT = ((window.GS || {}).endpoint || "").trim();
  var LOKAL = (location.protocol === "file:" || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) &&
    !new URLSearchParams(location.search).has("live");
  var LAGER = "gs_mongo_lokal", KOPI = "gs_mongo_kopi", TOKEN = "gs_mongo_token";
  var OPPDATER_MS = 4000;
  var FINALAR = ["sf1", "sf2", "bf", "f"];

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function les(n) { try { return localStorage.getItem(n); } catch (e) { return null; } }
  function skriv(n, v) { try { if (v == null) localStorage.removeItem(n); else localStorage.setItem(n, v); } catch (e) { /* privat modus */ } }
  function lesJson(n) { try { return JSON.parse(les(n)); } catch (e) { return null; } }
  function namn(nr) { var l = M.lag(nr); return l ? l.namn : ""; }
  function medlemer(nr) { var l = M.lag(nr); return l ? l.medlemer : ""; }
  // Lagnamn med medlemene rett under
  function lagHtml(nr) { return '<span class="lagnavn">' + esc(namn(nr)) + '</span><span class="folk">' + esc(medlemer(nr)) + "</span>"; }
  function meter(v) { return String(v).replace(".", ",") + " m"; }
  function pluss(n) { return n > 0 ? "+" + n : n < 0 ? "−" + -n : "0"; }

  var data = null, signatur = "", s = null, feilmelding = "", versjon = 0;
  var dialog = $("[data-dialog]"), panel = $("[data-panel]"), login = $("[data-login]");
  var token = les(TOKEN) || "";

  /* ═════════════ Lagring ═════════════ */

  function hent() {
    if (LOKAL) return Promise.resolve(lesJson(LAGER) || {});
    return fetch(ENDPOINT + "?type=mongo", { cache: "no-store" })
      .then(function (r) { return r.json(); })
      .then(function (svar) {
        if (!svar.mongo) throw new Error("Lagringa er ikkje kopla til enno.");
        return svar.mongo;
      });
  }

  function send(body) {
    if (LOKAL) {
      var d = lesJson(LAGER) || {};
      if (body.handling === "mongo_nullstill") d = {};
      else if (body.v1 === "") delete d[body.nokkel];
      else d[body.nokkel] = { v1: body.v1, v2: body.v2, lag1: body.lag1, lag2: body.lag2 };
      skriv(LAGER, JSON.stringify(d));
      return Promise.resolve({ ok: true, mongo: d });
    }
    return fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(Object.assign({ token: token }, body))
    }).then(function (r) { return r.json(); })
      .catch(function () { throw new Error("Fekk ikkje kontakt med tenaren."); })
      .then(function (svar) {
        if (svar.utlogga) { token = ""; skriv(TOKEN, null); visLogin(svar.feil); }
        if (!svar.ok) throw new Error(svar.feil || "Noko gjekk gale.");
        return svar;
      });
  }

  // Éi lagring om gongen, i den rekkjefølgja konferansieren trykte.
  // Svaret er true når resultatet er lagra og false når det feila.
  var ko = Promise.resolve(), ventar = 0, feila = "";
  function lagre(body) {
    if (!ventar) feila = "";
    ventar++;
    versjon++;
    melding("Lagrar …");
    ko = ko.then(function () { return send(body); }).then(function (svar) {
      ventar--;
      versjon++;
      if (!ventar) {
        bruk(svar.mongo);
        melding(feila || "Lagra", !!feila);
      }
      return true;
    }, function (e) {
      ventar--;
      versjon++;
      feila = "Ikkje lagra: " + e.message;
      melding(feila, true);
      if (!ventar) oppdater();
      return false;
    });
    return ko;
  }

  function oppdater() {
    var v = versjon;
    return hent().then(function (d) {
      if (v !== versjon) return; // noko vart lagra imens; dette svaret er gammalt
      feilmelding = "";
      bruk(d);
    }, function (e) {
      feilmelding = /kopla til/.test(e.message) ? e.message : "Mista kontakten. Prøver igjen …";
      teiknStatus();
    });
  }

  function bruk(d) {
    var ny = JSON.stringify(d);
    if (data && ny === signatur) { teiknStatus(); return; }
    var forste = !data;
    data = d;
    signatur = ny;
    s = M.status(d);
    if (!LOKAL) skriv(KOPI, ny);
    var rolig = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!forste && !rolig && !dialog.open && !document.hidden && document.startViewTransition) {
      document.startViewTransition(teikn);
    } else teikn();
    synkPanel();
  }

  /* ═════════════ Offentleg side ═════════════ */

  // Linja under tittelen er synleg berre når noko er gale
  function teiknStatus() {
    var el = $("[data-status]");
    if (el.textContent !== feilmelding) el.textContent = feilmelding;
  }

  function teikn() {
    teiknStatus();
    teiknTabell();
    teiknFinalar();
    teiknKonkurransar();
    teiknKampar();
    // Når gruppespelet er ferdig, tek finalane plassen øvst og tabellen flyttar ned
    var scene = $("[data-scene]"), fin = $("#finalar"), tab = $("#tabell");
    var klar = !!(s && s.finalar);
    fin.hidden = !klar;
    if (klar && scene.firstElementChild !== fin) scene.insertBefore(fin, tab);
    if (!klar && scene.firstElementChild !== tab) scene.insertBefore(tab, fin);
    $("[data-tabell-tittel]").textContent = klar ? "Tabellen etter gruppespelet" : "Tabell";
  }

  function teiknTabell() {
    var rader = s ? s.tabell : M.LAG.map(function (l) { return { lag: l }; });
    var v = function (x) { return s ? x : "–"; };
    var h = '<table class="m-tabell"><thead><tr>' +
      '<th scope="col" class="plass"><span class="visuelt-skjult">Plass</span></th><th scope="col" class="lag">Lag</th>' +
      '<th scope="col"><abbr title="Kampar">K</abbr></th>' +
      '<th scope="col" class="brei"><abbr title="Sigrar">S</abbr></th>' +
      '<th scope="col" class="brei"><abbr title="Uavgjort">U</abbr></th>' +
      '<th scope="col" class="brei"><abbr title="Tap">T</abbr></th>' +
      '<th scope="col"><abbr title="Holdifferanse">+/−</abbr></th>' +
      '<th scope="col" class="brei"><abbr title="Bonuspoeng frå longest drive og closest to pin">Bonus</abbr></th>' +
      '<th scope="col" class="poeng">Poeng</th></tr></thead><tbody>';
    rader.forEach(function (r, i) {
      h += '<tr class="' + (i < M.VIDARE ? "vidare" : "ute") + (i === M.VIDARE ? " grense" : "") +
        '" style="view-transition-name:lag-' + r.lag.nr + '">' +
        '<td class="plass"><span>' + (i + 1) + '</span></td><th scope="row" class="lag">' +
        lagHtml(r.lag.nr) + "</th>" +
        "<td>" + v(r.k) + '</td><td class="brei">' + v(r.s) + '</td><td class="brei">' + v(r.u) + '</td><td class="brei">' + v(r.t) +
        "</td><td>" + (s ? pluss(r.hv - r.ht) : "–") + '</td><td class="brei">' + (s && r.bonus ? "+" + r.bonus : "–") +
        '</td><td class="poeng">' + v(r.p) + "</td></tr>";
    });
    $("[data-tabell]").innerHTML = h + "</tbody></table>";

    var m = "";
    if (s && s.finalar) m = "";
    else if (s && s.like.length) m = "Det står heilt likt mellom " + s.like[0].map(namn).join(" og ") + ". Omspel avgjer plasseringa.";
    else if (s && s.alleSpelte) m = "Semifinalane er klare når longest drive og closest to pin er avgjorde.";
    $("[data-tabell-merknad]").textContent = m;
  }

  function finaleKort(k, ventA, ventB, klasse) {
    function rad(nr, i, vent) {
      var vinn = k.vinnar && k.vinnar === nr;
      return '<li class="' + (vinn ? "vinn" : k.vinnar ? "tap" : nr ? "" : "vent") + '"><div>' + (nr ? lagHtml(nr) : esc(vent)) + "</div>" +
        "<b>" + (k.res ? k.res[i] : "") + (vinn ? '<span class="visuelt-skjult"> vinnar</span>' : "") + "</b></li>";
    }
    return '<article class="m-fk ' + klasse + '"><h3>' + k.namn + "</h3><ul>" + rad(k.lag1, 0, ventA) + rad(k.lag2, 1, ventB) + "</ul></article>";
  }

  function teiknFinalar() {
    if (!s || !s.finalar) { $("[data-finalar]").innerHTML = ""; return; }
    var h = "";
    if (s.f.vinnar) h += '<div class="m-vinnar"><p>Vinnarar</p><strong>' + esc(medlemer(s.f.vinnar)) + "</strong><p>" + esc(namn(s.f.vinnar)) + "</p></div>";
    h += '<div class="m-tre"><div class="m-semi">' + finaleKort(s.sf1, "", "", "sf") + finaleKort(s.sf2, "", "", "sf") + "</div>" +
      '<div class="m-siste">' + finaleKort(s.f, "Vinnar semifinale 1", "Vinnar semifinale 2", "finale") +
      finaleKort(s.bf, "Tapar semifinale 1", "Tapar semifinale 2", "bronse") + "</div></div>";
    $("[data-finalar]").innerHTML = h;
  }

  var KONK = [
    { type: "ld", namn: "Longest drive", maks: 500 },
    { type: "ctp", namn: "Closest to pin", maks: 200 }
  ];

  // To boksar under tabellen: kven som leier, og med kor mykje
  function teiknKonkurransar() {
    $("[data-konkurransar]").innerHTML = KONK.map(function (k) {
      var r = s ? s[k.type] : { liste: [] }, topp = r.liste[0];
      var h = '<article class="m-konk-kort' + (r.vinnar ? " avgjort" : "") + '"><h3>' + k.namn + "</h3>";
      if (!topp) return h + '<p class="tom">Ingen enno</p></article>';
      var forst = r.liste.filter(function (x) { return x.verdi === topp.verdi; });
      return h + "<strong>" + forst.map(function (x) { return esc(x.spelar.namn); }).join(" og ") + "</strong><b>" + meter(topp.verdi) + "</b>" +
        "<p>" + (r.leiar ? "+" + M.BONUS + " til " + esc(namn(r.leiar.lag)) : "Delt leiing, ingen bonus enno") + "</p></article>";
    }).join("");
  }

  function teiknKampar() {
    var res = function (k) { return data ? M.resultat(data, k.id, k.lag1, k.lag2) : null; };
    var h = "";
    for (var runde = 1; runde <= M.LAG.length - 1; runde++) {
      h += '<article class="m-runde"><h3>Runde ' + runde + "</h3><ul>";
      M.KAMPAR.filter(function (k) { return k.runde === runde; }).forEach(function (k) {
        var r = res(k);
        var side = function (nr, i) { return "<span" + (r && r[i] > r[1 - i] ? ' class="vinn"' : "") + ">" + esc(namn(nr)) + "</span>"; };
        h += "<li>" + side(k.lag1, 0) + "<b>" + (r ? r[0] + "–" + r[1] : "–") + "</b>" + side(k.lag2, 1) + "</li>";
      });
      h += "</ul></article>";
    }
    $("[data-kampar]").innerHTML = h;
  }

  /* Rolig snø bak tabellen. Står stille når sida er skjult eller snøen er rulla ut av syne. */
  function sno() {
    var c = $("[data-sno]"), g = c.getContext("2d");
    if (!g || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    var B = 0, H = 0, fnugg = [], synleg = true, sist = 0, gar = false;
    function mal() {
      var d = Math.min(window.devicePixelRatio || 1, 2);
      B = c.clientWidth; H = c.clientHeight;
      c.width = B * d; c.height = H * d;
      g.setTransform(d, 0, 0, d, 0, 0);
      var n = Math.min(320, Math.round(B * H / (B < 700 ? 1500 : 3000)));
      while (fnugg.length < n) fnugg.push({ x: Math.random(), y: Math.random(), r: .8 + Math.pow(Math.random(), 2.2) * 3.6, f: Math.random() * 6.3 });
      fnugg.length = n;
    }
    function steg(t) {
      if (!synleg || document.hidden) { gar = false; return; }
      var dt = Math.min(50, t - sist) / 1000;
      sist = t;
      g.clearRect(0, 0, B, H);
      fnugg.forEach(function (p) {
        p.y += dt * (8 + p.r * 9) / H;
        if (p.y > 1.01) { p.y = -.01; p.x = Math.random(); }
        g.globalAlpha = Math.min(.9, .3 + p.r * .17);
        g.beginPath();
        g.arc(p.x * B + Math.sin(t / 2600 + p.f) * 12, p.y * H, p.r, 0, 6.3);
        g.fill();
      });
      requestAnimationFrame(steg);
    }
    function start() { if (!gar && synleg && !document.hidden) { gar = true; sist = performance.now(); requestAnimationFrame(steg); } }
    function ny() { mal(); g.fillStyle = "#fff"; start(); }
    new ResizeObserver(ny).observe(c);
    new IntersectionObserver(function (e) { synleg = e[e.length - 1].isIntersecting; start(); }).observe(c);
    document.addEventListener("visibilitychange", start);
  }

  /* ═════════════ Konferansier ═════════════
     Panelet blir bygd éin gong og deretter oppdatert på plass, så ei
     oppdatering aldri viskar ut det konferansieren held på å skrive. */

  var utkast = {}; // gruppekampar som ikkje er lagra enno: { g1: [2, null] }

  function melding(t, feil) {
    var el = $("[data-lagring]");
    el.textContent = t;
    el.classList.toggle("feil", !!feil);
  }

  function visLogin(t) {
    panel.hidden = true;
    login.hidden = false;
    $("[data-login-feil]").textContent = t || "";
  }
  function visPanel() {
    login.hidden = true;
    if (!panel.firstChild) byggPanel();
    panel.hidden = false;
    synkPanel();
  }

  function byggPanel() {
    var h = '<nav class="k-faner" aria-label="Kva vil du føre?">' +
      '<button type="button" data-fane="kampar" aria-pressed="true">Kampar</button>' +
      '<button type="button" data-fane="ld" aria-pressed="false">Longest drive</button>' +
      '<button type="button" data-fane="ctp" aria-pressed="false">Closest to pin</button>' +
      '<button type="button" data-fane="finalar" aria-pressed="false">Finalar</button></nav>';

    h += '<div data-side="kampar"><p class="k-hjelp">Trykk kor mange hol kvart lag vann. Kampen blir lagra når begge laga har eit tal. Delte hol tel ikkje for nokon.</p>';
    M.KAMPAR.forEach(function (k, i) {
      if (i % 3 === 0) h += "<h3>Runde " + k.runde + "</h3>";
      h += '<div class="k-kamp" data-kamp="' + k.id + '"><p class="k-sim">Simulator ' + k.sim + "</p>";
      [k.lag1, k.lag2].forEach(function (nr, side) {
        h += '<div class="k-lag" role="group" aria-label="Vunne hol, ' + esc(namn(nr)) + '"><span>' + lagHtml(nr) + '</span><span class="k-val">';
        for (var n = 0; n <= M.HOL; n++) h += '<button type="button" data-side-nr="' + side + '" data-hol="' + n + '" aria-pressed="false">' + n + "</button>";
        h += "</span></div>";
      });
      h += '<button class="k-tekst" type="button" data-tom="' + k.id + '" hidden>Fjern resultatet</button></div>';
    });
    h += "</div>";

    KONK.forEach(function (k) {
      h += '<div data-side="' + k.type + '" hidden><p class="k-hjelp">' +
        (k.type === "ld" ? "Skriv lengda i meter for kvar spelar. Den som leier, gir laget 2 poeng." : "Skriv avstanden til holet i meter for kvar spelar. Den som er nærast, gir laget 2 poeng.") +
        ' Lat feltet stå tomt om spelaren ikkje har slått.</p><div class="k-spelarar">';
      M.SPELARAR.forEach(function (p) {
        h += "<label><span>" + esc(p.namn) + '</span><span class="k-mal"><input inputmode="decimal" autocomplete="off" data-mal="' + k.type + p.id + '" data-maks="' + k.maks + '" /> m</span></label>';
      });
      h += '</div><p class="k-status" data-konk-status="' + k.type + '"></p><button class="knapp" type="button" data-avgjer="' + k.type + '"></button></div>';
    });

    h += '<div data-side="finalar" hidden><p class="k-hjelp" data-finale-hjelp></p><div data-omspel></div>';
    FINALAR.forEach(function (id) {
      h += '<form class="k-finale" data-finale="' + id + '" novalidate><h3></h3>' +
        '<label><span data-n="0"></span><input inputmode="numeric" autocomplete="off" name="a" /></label>' +
        '<label><span data-n="1"></span><input inputmode="numeric" autocomplete="off" name="b" /></label>' +
        '<div class="k-rad"><button class="knapp" type="submit">Lagre</button>' +
        '<button class="k-tekst" type="button" data-tom="' + id + '" hidden>Fjern resultatet</button></div></form>';
    });
    h += '</div><div class="k-fare"><button class="k-tekst" type="button" data-nullstill>Slett alle resultata</button></div>';
    panel.innerHTML = h;
  }

  function settFelt(el, verdi, tving) {
    if (!tving && (el === document.activeElement || el.dataset.endra)) return;
    delete el.dataset.endra;
    el.value = verdi == null ? "" : String(verdi).replace(".", ",");
  }

  function synkPanel() {
    if (!panel.firstChild || !s) return;
    M.KAMPAR.forEach(function (k) {
      var boks = $('[data-kamp="' + k.id + '"]', panel);
      var r = M.resultat(data, k.id, k.lag1, k.lag2);
      var vis = utkast[k.id] || r || [null, null];
      $$("[data-hol]", boks).forEach(function (b) {
        b.setAttribute("aria-pressed", String(vis[+b.dataset.sideNr] === +b.dataset.hol));
      });
      boks.classList.toggle("ferdig", !!r);
      $("[data-tom]", boks).hidden = !r;
    });

    KONK.forEach(function (k) {
      var r = s[k.type];
      M.SPELARAR.forEach(function (p) {
        var el = $('[data-mal="' + k.type + p.id + '"]', panel), x = data[k.type + p.id];
        settFelt(el, x ? x.v1 : null);
        el.disabled = r.avgjort;
      });
      var l = r.liste[0];
      $('[data-konk-status="' + k.type + '"]', panel).textContent =
        r.vinnar ? r.vinnar.namn + " vann og gir laget 2 poeng." :
        r.avgjort ? "Avslutta utan vinnar." :
        r.delt ? "Delt leiing på " + meter(l.verdi) + ". Avgjer kven som vann før du avsluttar." :
        l ? l.spelar.namn + " leier med " + meter(l.verdi) + " og gir laget 2 poeng." : "Ingen målingar enno.";
      var b = $('[data-avgjer="' + k.type + '"]', panel);
      b.textContent = r.avgjort ? "Opne igjen" : r.liste.length ? "Avslutt konkurransen" : "Avslutt utan vinnar";
      b.classList.toggle("knapp--strek", r.avgjort || !r.liste.length);
      b.disabled = r.delt && !r.avgjort;
    });

    var att = M.KAMPAR.length - s.spelte, mangel = [];
    if (att) mangel.push(att + (att === 1 ? " gruppekamp" : " gruppekampar"));
    if (!s.ld.avgjort) mangel.push("longest drive");
    if (!s.ctp.avgjort) mangel.push("closest to pin");
    $("[data-finale-hjelp]", panel).textContent = s.finalar ?
      "Skriv kor mange hol kvart lag vann. Det må vere ein vinnar." :
      s.like.length ? "Lag står heilt likt. Spel om plassen og trykk på vinnaren." :
      "Finalane opnar når dette er ferdig: " + mangel.join(", ") + ".";
    $("[data-omspel]", panel).innerHTML = s.like.length ? '<div class="k-omspel"><h3>Kven vann omspelet?</h3>' + s.like[0].map(function (nr) {
      return '<button class="knapp" type="button" data-omspel-lag="' + nr + '" data-verdi="' + s.like[0].length + '">' + esc(namn(nr)) + "</button>";
    }).join("") + "</div>" : "";

    FINALAR.forEach(function (id) {
      var f = $('[data-finale="' + id + '"]', panel), k = s[id];
      f.hidden = !(k.lag1 && k.lag2);
      var lag = k.lag1 + "-" + k.lag2, nyeLag = f.dataset.lag !== lag;
      f.dataset.lag = lag;
      $("h3", f).textContent = k.namn;
      $('[data-n="0"]', f).innerHTML = lagHtml(k.lag1);
      $('[data-n="1"]', f).innerHTML = lagHtml(k.lag2);
      settFelt(f.a, k.res && k.res[0], nyeLag);
      settFelt(f.b, k.res && k.res[1], nyeLag);
      $("[data-tom]", f).hidden = !k.res;
    });
  }

  function lesTal(t) {
    t = t.trim().replace(",", ".");
    if (!t) return "";
    return /^\d+(\.\d+)?$/.test(t) ? Math.round(Number(t) * 100) / 100 : NaN;
  }

  panel.addEventListener("input", function (e) { e.target.dataset.endra = "1"; });

  panel.addEventListener("change", function (e) {
    var el = e.target, id = el.dataset.mal;
    if (!id) return;
    var v = lesTal(el.value), maks = +el.dataset.maks;
    var ugyldig = v !== "" && (isNaN(v) || v > maks || (/^ld/.test(id) && v <= 0));
    el.setAttribute("aria-invalid", String(ugyldig));
    if (ugyldig) { melding("Skriv eit tal i meter, maks " + maks + ".", true); return; }
    delete el.dataset.endra;
    lagre({ handling: "mongo_lagre", nokkel: id, v1: v }).then(function (ok) {
      if (!ok) { el.dataset.endra = "1"; el.value = String(v).replace(".", ","); el.setAttribute("aria-invalid", "true"); }
    });
  });

  panel.addEventListener("submit", function (e) {
    e.preventDefault();
    var f = e.target, id = f.dataset.finale, k = s[id];
    var a = lesTal(f.a.value), b = lesTal(f.b.value);
    var ok = function (x) { return x !== "" && x === Math.floor(x) && x <= 18; };
    if (!ok(a) || !ok(b)) { melding("Skriv vunne hol for begge laga (0–18).", true); return; }
    if (a === b) { melding("Finalekampar må ha ein vinnar.", true); return; }
    lagre({ handling: "mongo_lagre", nokkel: id, v1: a, v2: b, lag1: k.lag1, lag2: k.lag2 }).then(function (lagra) {
      if (lagra) { delete f.a.dataset.endra; delete f.b.dataset.endra; }
    });
  });

  var nullstillKlar = 0;
  panel.addEventListener("click", function (e) {
    var b = e.target.closest("button");
    if (!b) return;
    var d = b.dataset;
    if (d.fane) {
      $$("[data-fane]", panel).forEach(function (x) { x.setAttribute("aria-pressed", String(x === b)); });
      $$("[data-side]", panel).forEach(function (x) { x.hidden = x.dataset.side !== d.fane; });
      $(".k-kropp").scrollTop = 0;
    } else if (d.hol) {
      var id = b.closest("[data-kamp]").dataset.kamp;
      var k = M.KAMPAR.filter(function (x) { return x.id === id; })[0];
      var u = (utkast[id] || M.resultat(data || {}, id, k.lag1, k.lag2) || [null, null]).slice();
      var i = +d.sideNr, v = +d.hol;
      u[i] = v;
      if (u[1 - i] !== null) u[1 - i] = Math.min(u[1 - i], M.HOL - v); // aldri meir enn 3 hol til saman
      utkast[id] = u;
      synkPanel();
      if (u[0] === null || u[1] === null) return;
      lagre({ handling: "mongo_lagre", nokkel: id, v1: u[0], v2: u[1], lag1: k.lag1, lag2: k.lag2 }).then(function () {
        if (utkast[id] === u) { delete utkast[id]; synkPanel(); }
      });
    } else if (d.tom) {
      delete utkast[d.tom];
      var fin = b.closest("[data-finale]");
      if (fin) { delete fin.a.dataset.endra; delete fin.b.dataset.endra; }
      lagre({ handling: "mongo_lagre", nokkel: d.tom, v1: "" });
    } else if (d.avgjer) {
      lagre({ handling: "mongo_lagre", nokkel: d.avgjer + "x", v1: s[d.avgjer].avgjort ? "" : 1 });
    } else if (d.omspelLag) {
      lagre({ handling: "mongo_lagre", nokkel: "tb" + d.omspelLag, v1: +d.verdi });
    } else if ("nullstill" in d) {
      if (Date.now() - nullstillKlar > 5000) {
        nullstillKlar = Date.now();
        b.textContent = "Trykk ein gong til for å slette alt";
        setTimeout(function () { b.textContent = "Slett alle resultata"; }, 5000);
        return;
      }
      nullstillKlar = 0;
      b.textContent = "Slett alle resultata";
      utkast = {};
      $$("input", panel).forEach(function (x) { delete x.dataset.endra; });
      lagre({ handling: "mongo_nullstill" });
    }
  });

  login.addEventListener("submit", function (e) {
    e.preventDefault();
    var knapp = $("button", login);
    knapp.disabled = true;
    $("[data-login-feil]").textContent = "";
    send({ handling: "login", brukar: login.brukar.value, passord: login.passord.value }).then(function (svar) {
      token = svar.token;
      skriv(TOKEN, token);
      login.reset();
      melding("");
      visPanel();
    }).catch(function (err) { $("[data-login-feil]").textContent = err.message; })
      .then(function () { knapp.disabled = false; });
  });

  $("[data-opne]").addEventListener("click", function () {
    dialog.showModal();
    melding("");
    if (LOKAL || token) visPanel(); else visLogin();
  });
  $("[data-lukk]").addEventListener("click", function () { dialog.close(); });

  /* ═════════════ Start ═════════════ */

  $("[data-lokal]").hidden = !LOKAL;
  var kopi = LOKAL ? null : lesJson(KOPI);
  if (kopi) bruk(kopi); else teikn();
  oppdater();
  sno();
  setInterval(function () { if (!document.hidden && !ventar) oppdater(); }, OPPDATER_MS);
  document.addEventListener("visibilitychange", function () { if (!document.hidden && !ventar) oppdater(); });
  if (LOKAL) window.addEventListener("storage", function (e) { if (e.key === LAGER) oppdater(); });
})();
