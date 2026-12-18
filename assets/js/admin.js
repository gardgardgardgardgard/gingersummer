/* GingerSummer – admin
   Innlogging mot Google Apps Script (token i 6 timar), oversikt, påmeldingar,
   turneringsoppsett og innstillingar. ?demo gir ein lokal prøveversjon utan lagring. */
(function () {
  "use strict";

  var CFG = window.GS || {};
  var ENDPOINT = (CFG.endpoint || "").trim();
  var DEMO = new URLSearchParams(location.search).has("demo");
  var T = window.GSTurnering;
  var NOKKEL = "gs_admin_token";
  var TZ = "Europe/Oslo";
  var LIVE_MS = 4000; // kor ofte vi hentar ferske tal i bakgrunnen

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  var token = "";
  try { token = localStorage.getItem(NOKKEL) || ""; } catch (e) { /* privat modus */ }

  var data = null;
  var fane = (location.hash || "").replace("#", "") || "oversikt";
  var turnFane = "grupper";
  var filter = "alle";
  var sok = "";
  var utkast = { grupper: null, sluttspel: null };

  var innhald = $("[data-innhald]");

  /* ═════════════ Hjelparar ═════════════ */

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function kr(n) { return new Intl.NumberFormat("nb-NO").format(n) + " kr"; }
  function mobilFmt(m) {
    var d = String(m || "").replace(/[^\d]/g, "");
    if (d.length === 10 && d.indexOf("47") === 0) d = d.slice(2);
    return d.length === 8 ? d.replace(/(\d{3})(\d{2})(\d{3})/, "$1 $2 $3") : m;
  }
  function tid(iso) {
    if (!iso) return "";
    var d = new Date(iso);
    if (isNaN(d)) return iso;
    return d.toLocaleString("nb-NO", { timeZone: TZ, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });
  }
  // ISO → verdi for <input type="datetime-local"> i norsk tid
  function tilLokal(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return "";
    var p = {};
    new Intl.DateTimeFormat("en-GB", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false })
      .formatToParts(d).forEach(function (x) { p[x.type] = x.value; });
    return p.year + "-" + p.month + "-" + p.day + "T" + (p.hour === "24" ? "00" : p.hour) + ":" + p.minute;
  }
  // datetime-local (norsk tid) → ISO med rett tidssone (+01:00 eller +02:00)
  function fraLokal(v) {
    if (!v) return "";
    var forsok = ["+01:00", "+02:00"];
    for (var i = 0; i < forsok.length; i++) {
      var iso = v + ":00" + forsok[i];
      if (tilLokal(iso) === v) return iso;
    }
    return v + ":00+01:00";
  }

  function pameldte() { return (data.lag || []).filter(function (l) { return l.status === "pameldt"; }); }
  function lagNamn() { return pameldte().map(function (l) { return l.lagnamn; }); }
  function pris() { return Number(data.innstillingar && data.innstillingar.pris) || 700; }

  /* ═════════════ Toast og dialog ═════════════ */

  var toastId = 0;
  function toast(tekst, type) {
    var t = $("[data-toast]");
    t.textContent = tekst;
    t.className = "toast" + (type ? " toast--" + type : "");
    t.hidden = false;
    clearTimeout(toastId);
    toastId = setTimeout(function () { t.hidden = true; }, type === "feil" ? 5000 : 2200);
  }

  function bekreft(tittel, tekst, jaTekst) {
    var d = $("[data-dialog]");
    if (!d || typeof d.showModal !== "function") return Promise.resolve(window.confirm(tittel + "\n\n" + tekst));
    $("[data-dialog-tittel]", d).textContent = tittel;
    $("[data-dialog-tekst]", d).textContent = tekst;
    $("[data-dialog-ja]", d).textContent = jaTekst || "OK";
    d.returnValue = "";
    d.showModal();
    return new Promise(function (res) {
      d.addEventListener("close", function f() {
        d.removeEventListener("close", f);
        res(d.returnValue === "ja");
      });
    });
  }

  /* ═════════════ API ═════════════ */

  function api(handling, ekstra) {
    var body = Object.assign({ handling: handling, token: token }, ekstra || {});
    var p = DEMO ? demoApi(body) : !ENDPOINT
      ? Promise.reject(new Error("Lagringa er ikkje kopla til enno. Legg inn endpoint i assets/js/config.js."))
      : fetch(ENDPOINT, {
          method: "POST",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify(body)
        }).then(function (r) { return r.json(); });
    return p.then(function (svar) {
      if (svar && svar.utlogga) {
        loggUtLokalt();
        stoppLive();
        visLogin("Økta di gjekk ut. Logg inn på nytt.");
        throw new Error("utlogga");
      }
      if (!svar || !svar.ok) throw new Error((svar && svar.feil) || "Noko gjekk gale.");
      return svar;
    });
  }

  function feil(err) {
    if (err && err.message === "utlogga") return;
    toast(err && err.message && err.message !== "Failed to fetch" ? err.message : "Fekk ikkje kontakt med serveren.", "feil");
  }

  /* ═════════════ Innlogging ═════════════ */

  function visLogin(melding) {
    $('[data-vising="app"]').hidden = true;
    $('[data-vising="login"]').hidden = false;
    var f = $("[data-login-feil]");
    f.textContent = melding || "";
    f.hidden = !melding;
    var m = $("[data-login-merknad]");
    if (!ENDPOINT && !DEMO) {
      m.hidden = false;
      m.innerHTML = 'Lagringa er ikkje kopla til enno. Du kan prøve dashboardet i <a href="?demo">demomodus</a>.';
    }
    setTimeout(function () { $("#brukar").focus(); }, 50);
  }

  function visApp() {
    $('[data-vising="login"]').hidden = true;
    $('[data-vising="app"]').hidden = false;
    $("[data-demo-merke]").hidden = !DEMO;
  }

  function loggUtLokalt() {
    token = "";
    try { localStorage.removeItem(NOKKEL); } catch (e) { /* ignorer */ }
  }

  $("[data-login-skjema]").addEventListener("submit", function (e) {
    e.preventDefault();
    var knapp = $("button[type=submit]", e.target);
    var brukar = $("#brukar").value.trim(), passord = $("#passord").value;
    if (!brukar || !passord) { visLogin("Skriv inn brukarnamn og passord."); return; }
    knapp.disabled = true;
    knapp.textContent = "Loggar inn …";
    api("login", { brukar: brukar, passord: passord })
      .then(function (svar) {
        token = svar.token;
        try { localStorage.setItem(NOKKEL, token); } catch (e2) { /* ignorer */ }
        $("#passord").value = "";
        visApp();
        return last().then(liveTikk);
      })
      .catch(function (err) { visLogin(err.message === "Failed to fetch" ? "Fekk ikkje kontakt med serveren." : err.message); })
      .then(function () { knapp.disabled = false; knapp.textContent = "Logg inn"; });
  });

  $("[data-logg-ut]").addEventListener("click", function () {
    var t = token;
    loggUtLokalt();
    stoppLive();
    if (!DEMO) api("logg_ut", { token: t }).catch(function () {});
    data = null;
    visLogin("Du er logga ut.");
  });

  $("[data-oppdater]").addEventListener("click", function () {
    utkast = { grupper: null, sluttspel: null };
    last().then(function () { toast("Oppdatert"); });
  });

  /* ═════════════ Lasting og faner ═════════════ */

  function last() {
    return api("data").then(function (svar) { data = svar; teikn(); }).catch(feil);
  }

  /* ── Live-oppdatering i bakgrunnen ──
     Hentar ferske tal med jamne mellomrom, slik at kampresultat og
     tabellar dukkar opp med ein gong – utan at nokon treng å trykkje
     «Oppdater». Hoppar over sjølve teikninga medan nokon skriv i eit
     felt eller har eit redigeringspanel ope, så dei ikkje mistar det
     dei held på med. */
  var liveId = 0, liveKøyrer = false;

  function skrivNo() {
    var a = document.activeElement;
    if (a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA")) return true;
    return $$("details[open]", innhald).length > 0;
  }

  function liveTikk() {
    clearTimeout(liveId);
    liveId = setTimeout(function () {
      if (document.hidden || liveKøyrer || !token || !data) { liveTikk(); return; }
      liveKøyrer = true;
      api("data")
        .then(function (svar) {
          if (skrivNo()) return; // prøv igjen neste tikk i staden for å forstyrre
          if (JSON.stringify(svar) === JSON.stringify(data)) return;
          data = svar;
          teiknBehaldFokus();
        })
        .catch(function () { /* stille – prøver igjen neste tikk */ })
        .then(function () { liveKøyrer = false; liveTikk(); });
    }, LIVE_MS);
  }

  function stoppLive() { clearTimeout(liveId); liveId = 0; }

  document.addEventListener("visibilitychange", function () {
    if (!document.hidden && token) liveTikk();
  });

  $$("[data-fane]").forEach(function (b) {
    b.addEventListener("click", function () { byttFane(b.getAttribute("data-fane")); });
  });

  function byttFane(f) {
    fane = f;
    history.replaceState(null, "", (DEMO ? "?demo" : location.pathname) + "#" + f);
    teikn();
    window.scrollTo(0, 0);
  }

  function teikn() {
    if (!data) return;
    $$("[data-fane]").forEach(function (b) {
      if (b.getAttribute("data-fane") === fane) b.setAttribute("aria-current", "page");
      else b.removeAttribute("aria-current");
    });
    var v = { oversikt: visOversikt, lag: visLag, turnering: visTurnering, innstillingar: visInnstillingar }[fane] || visOversikt;
    innhald.innerHTML = v();
  }

  /* ═════════════ Oversikt ═════════════ */

  function pameldingStatus() {
    var s = data.status || {};
    var opnar = new Date(s.opnar);
    if (s.stengt) return { tekst: "Stengd", klasse: "raud" };
    if (Date.now() < opnar) {
      var dagar = Math.floor((opnar - Date.now()) / 86400000);
      return { tekst: "Opnar " + tid(s.opnar) + (dagar > 0 ? " (om " + dagar + " " + (dagar === 1 ? "dag" : "dagar") + ")" : ""), klasse: "gul" };
    }
    return { tekst: "Open", klasse: "gron" };
  }

  function visOversikt() {
    var s = data.status || {};
    var pa = pameldte();
    var betalte = pa.filter(function (l) { return l.betalt; });
    var ikkje = pa.filter(function (l) { return !l.betalt; });
    var vent = (data.lag || []).filter(function (l) { return l.status === "venteliste"; });
    var ps = pameldingStatus();

    var spelte = (data.kampar || []).filter(T.spelt).length;
    var slutt = (data.sluttspel || []).filter(T.spelt).length;

    var h = '<div class="side-hovud"><h1>Oversikt</h1>' +
      '<p class="status-merke status-merke--' + ps.klasse + '"><span></span>Påmeldinga: ' + esc(ps.tekst) + "</p></div>";

    h += '<div class="tal-rutenett">' +
      flis("Påmelde lag", pa.length + '<small> / ' + (s.maks || 15) + "</small>", "") +
      flis("Ledige plassar", String(s.ledige != null ? s.ledige : (s.maks || 15) - pa.length), (s.ledige === 0 ? "Fullt" : "")) +
      flis("Betalt", betalte.length + "<small> av " + pa.length + "</small>", kr(betalte.length * pris()) + " av " + kr(pa.length * pris())) +
      flis("Venteliste", String(vent.length), "") +
      "</div>";

    h += '<section class="kort"><div class="kort-hovud"><h2>Ikkje betalt</h2><span class="teljar">' + ikkje.length + "</span></div>";
    if (!ikkje.length) {
      h += '<p class="tom-tekst">' + (pa.length ? "Alle påmelde lag har betalt." : "Ingen påmelde lag enno.") + "</p>";
    } else {
      h += '<ul class="enkel-liste">';
      ikkje.forEach(function (l) {
        h += '<li data-id="' + esc(l.id) + '"><div><b>' + esc(l.lagnamn) + "</b><span>" + esc(l.spelar1) + " og " + esc(l.spelar2) +
          (l.mobil ? ' · <a href="tel:' + esc(l.mobil.replace(/\s/g, "")) + '">' + esc(mobilFmt(l.mobil)) + "</a>" : "") + "</span></div>" +
          brytar(l, "Betalt") + "</li>";
      });
      h += "</ul>" +
        '<button type="button" class="knapp knapp--liten knapp--strek" data-kopier-mobil="ikkje-betalt">Kopier mobilnummera</button>';
    }
    h += "</section>";

    h += '<section class="kort"><div class="kort-hovud"><h2>Turnering</h2></div>' +
      '<ul class="framdrift">' +
      "<li><span>Grupper</span><b>" + ((data.grupper || []).length ? (data.grupper || []).length + " grupper" : "Ikkje trekt") + "</b></li>" +
      "<li><span>Gruppekampar</span><b>" + spelte + " av " + (data.kampar || []).length + " spelte</b></li>" +
      "<li><span>Sluttspel</span><b>" + slutt + " av 8 kampar spelte</b></li>" +
      "</ul>" +
      '<button type="button" class="knapp knapp--liten" data-ga-fane="turnering">Til turneringa</button></section>';

    h += '<section class="kort snarvegar"><h2>Snarvegar</h2><div>' +
      (data.arkUrl ? '<a class="knapp knapp--liten knapp--strek" href="' + esc(data.arkUrl) + '" target="_blank" rel="noopener">Opne Google-arket</a>' : "") +
      '<a class="knapp knapp--liten knapp--strek" href="../" target="_blank" rel="noopener">Sjå nettsida</a>' +
      '<a class="knapp knapp--liten knapp--strek" href="../resultater/" target="_blank" rel="noopener">Sjå resultatsida</a>' +
      "</div></section>";
    return h;
  }

  function flis(namn, verdi, under) {
    return '<div class="flis"><span class="flis-namn">' + namn + '</span><span class="flis-verdi">' + verdi + "</span>" +
      (under ? '<span class="flis-under">' + esc(under) + "</span>" : "") + "</div>";
  }

  function brytar(l, tekst) {
    return '<label class="brytar"><input type="checkbox" data-felt="betalt"' + (l.betalt ? " checked" : "") + " />" +
      '<span class="brytar-spor" aria-hidden="true"></span><span class="brytar-tekst">' + tekst + "</span></label>";
  }

  /* ═════════════ Påmeldingar ═════════════ */

  function visLag() {
    var alle = data.lag || [];
    var pa = pameldte();
    var plass = {};
    pa.forEach(function (l, i) { plass[l.id] = i + 1; });
    var tel = {
      alle: alle.filter(function (l) { return l.status !== "trekt"; }).length,
      ikkje: pa.filter(function (l) { return !l.betalt; }).length,
      betalt: pa.filter(function (l) { return l.betalt; }).length,
      vent: alle.filter(function (l) { return l.status === "venteliste"; }).length,
      trekt: alle.filter(function (l) { return l.status === "trekt"; }).length
    };
    var q = sok.toLowerCase();
    var vis = alle.filter(function (l) {
      if (filter === "alle" && l.status === "trekt") return false;
      if (filter === "ikkje" && !(l.status === "pameldt" && !l.betalt)) return false;
      if (filter === "betalt" && !(l.status === "pameldt" && l.betalt)) return false;
      if (filter === "vent" && l.status !== "venteliste") return false;
      if (filter === "trekt" && l.status !== "trekt") return false;
      if (q && [l.lagnamn, l.spelar1, l.spelar2, l.mobil, l.epost].join(" ").toLowerCase().indexOf(q) < 0) return false;
      return true;
    });

    var h = '<div class="side-hovud"><h1>Påmeldingar</h1>' +
      '<button type="button" class="knapp knapp--liten" data-ny-lag-opne>Legg til lag</button></div>';

    h += '<div class="verktoy">' +
      '<div class="filter" role="group" aria-label="Filter">' +
      chip("alle", "Alle", tel.alle) + chip("ikkje", "Ikkje betalt", tel.ikkje) + chip("betalt", "Betalt", tel.betalt) +
      chip("vent", "Venteliste", tel.vent) + (tel.trekt ? chip("trekt", "Trekte", tel.trekt) : "") +
      "</div>" +
      '<input type="search" class="sok" placeholder="Søk etter lag, spelar eller nummer" value="' + esc(sok) + '" data-sok aria-label="Søk" />' +
      "</div>";

    h += nyttLagSkjema();

    if (!vis.length) {
      h += '<p class="tom-tekst kort">' + (alle.length ? "Ingen lag passar med filteret." : "Ingen har meldt seg på enno.") + "</p>";
    } else {
      h += '<div class="lagliste-admin">' + vis.map(function (l) { return lagKort(l, plass[l.id]); }).join("") + "</div>";
      var mobilar = vis.filter(function (l) { return l.mobil; });
      if (mobilar.length) {
        h += '<p class="liste-botn"><button type="button" class="tekst-knapp" data-kopier-mobil="vist">Kopier mobilnummera til dei ' + mobilar.length + " laga i lista</button></p>";
      }
    }
    return h;
  }

  function chip(id, namn, n) {
    return '<button type="button" class="chip" data-filter="' + id + '"' + (filter === id ? ' aria-pressed="true"' : ' aria-pressed="false"') + ">" +
      namn + " <span>" + n + "</span></button>";
  }

  function lagKort(l, plass) {
    var stTekst = { pameldt: "Påmeldt", venteliste: "Venteliste", trekt: "Trekt" }[l.status];
    var h = '<article class="lagkort lagkort--' + l.status + (l.betalt ? " er-betalt" : "") + '" data-id="' + esc(l.id) + '">' +
      '<header class="lagkort-hovud">' +
      (plass ? '<span class="lag-nr">' + plass + "</span>" : "") +
      "<h3>" + esc(l.lagnamn) + "</h3>" +
      '<span class="status-chip status-chip--' + l.status + '">' + stTekst + "</span></header>" +
      '<p class="lag-spelarar">' + esc(l.spelar1) + " og " + esc(l.spelar2) + "</p>" +
      '<p class="lag-kontakt">' +
      (l.mobil ? '<a href="tel:' + esc(String(l.mobil).replace(/\s/g, "")) + '">' + esc(mobilFmt(l.mobil)) + "</a>" : "") +
      (l.epost ? '<a href="mailto:' + esc(l.epost) + '">' + esc(l.epost) + "</a>" : "") +
      (l.tidspunkt ? "<span>" + esc(tid(l.tidspunkt)) + "</span>" : "") + "</p>" +
      (l.melding ? '<blockquote class="lag-melding">' + esc(l.melding) + "</blockquote>" : "") +
      '<div class="lag-kontroll">' + brytar(l, l.betalt ? "Betalt" : "Ikkje betalt") +
      '<label class="visuelt-skjult" for="st-' + esc(l.id) + '">Status</label>' +
      '<select id="st-' + esc(l.id) + '" data-felt="status">' +
      ["pameldt", "venteliste", "trekt"].map(function (s) {
        return '<option value="' + s + '"' + (l.status === s ? " selected" : "") + ">" + { pameldt: "Påmeldt", venteliste: "Venteliste", trekt: "Trekt" }[s] + "</option>";
      }).join("") + "</select></div>" +
      '<label class="visuelt-skjult" for="no-' + esc(l.id) + '">Notat</label>' +
      '<textarea id="no-' + esc(l.id) + '" class="lag-notat" data-felt="notat" rows="1" placeholder="Notat (berre synleg for admin)">' + esc(l.notat) + "</textarea>" +
      '<details class="rediger"><summary>Endre lagnamn, spelarar eller kontaktinfo</summary>' +
      '<form class="rediger-skjema" data-rediger>' +
      felt("lagnamn", "Lagnamn", l.lagnamn) + felt("spelar1", "Spelar 1", l.spelar1) + felt("spelar2", "Spelar 2", l.spelar2) +
      felt("mobil", "Mobil", l.mobil, "tel") + felt("epost", "E-post", l.epost, "email") +
      '<button class="knapp knapp--liten" type="submit">Lagre endringar</button></form></details>' +
      "</article>";
    return h;
  }

  function felt(namn, etikett, verdi, type) {
    var id = "f-" + namn + "-" + Math.random().toString(36).slice(2, 7);
    return '<div class="felt"><label for="' + id + '">' + etikett + '</label><input id="' + id + '" name="' + namn + '" type="' + (type || "text") + '" value="' + esc(verdi || "") + '" /></div>';
  }

  function nyttLagSkjema() {
    return '<details class="kort ny-lag" data-ny-lag><summary>Legg til lag manuelt</summary>' +
      '<form class="rediger-skjema" data-ny-lag-skjema>' +
      felt("lagnamn", "Lagnamn") + felt("spelar1", "Spelar 1") + felt("spelar2", "Spelar 2") +
      felt("mobil", "Mobil", "", "tel") + felt("epost", "E-post", "", "email") +
      '<div class="felt"><label for="ny-status">Status</label><select id="ny-status" name="status">' +
      '<option value="pameldt">Påmeldt</option><option value="venteliste">Venteliste</option></select></div>' +
      '<label class="brytar"><input type="checkbox" name="betalt" /><span class="brytar-spor" aria-hidden="true"></span><span class="brytar-tekst">Har betalt</span></label>' +
      '<button class="knapp knapp--liten" type="submit">Legg til laget</button></form></details>';
  }

  function finnLag(id) { return (data.lag || []).filter(function (l) { return l.id === id; })[0]; }

  function oppdaterLag(id, endringar, stille) {
    var l = finnLag(id);
    if (!l) return Promise.resolve();
    var gamal = Object.assign({}, l);
    Object.assign(l, endringar);
    teiknBehaldFokus();
    return api("lag_oppdater", { id: id, endringar: endringar })
      .then(function (svar) {
        if (svar.lag) Object.assign(l, svar.lag);
        if (!stille) toast(endringar.betalt === true ? l.lagnamn + " er markert som betalt" :
          endringar.betalt === false ? l.lagnamn + " er markert som ikkje betalt" : "Lagra");
        oppdaterStatusTal();
        teiknBehaldFokus();
      })
      .catch(function (err) { Object.assign(l, gamal); teiknBehaldFokus(); feil(err); });
  }

  function oppdaterStatusTal() {
    if (!data.status) return;
    var pa = pameldte().length;
    data.status.pameldte = pa;
    data.status.ledige = Math.max(0, (data.status.maks || 15) - pa);
  }

  // Teikn om att utan å miste plassen i lista eller fokus i eit tekstfelt
  function teiknBehaldFokus() {
    var a = document.activeElement;
    var id = a && a.id;
    var y = window.scrollY;
    teikn();
    window.scrollTo(0, y);
    if (id && document.getElementById(id) && a.tagName !== "SELECT" && a.type !== "checkbox") document.getElementById(id).focus();
  }

  /* ═════════════ Turnering ═════════════ */

  function visTurnering() {
    var h = '<div class="side-hovud"><h1>Turnering</h1></div>' +
      '<div class="segment" role="tablist">' +
      seg("grupper", "Grupper") + seg("kampar", "Gruppekampar") + seg("sluttspel", "Sluttspel") + "</div>";
    if (turnFane === "grupper") h += visGrupper();
    else if (turnFane === "kampar") h += visKampar();
    else h += visSluttspel();
    return h;
  }

  function seg(id, namn) {
    return '<button type="button" role="tab" data-tfane="' + id + '" aria-selected="' + (turnFane === id) + '">' + namn + "</button>";
  }

  function lagOpsjonar(valt, liste) {
    return '<option value="">Vel lag</option>' + liste.map(function (n) {
      return '<option value="' + esc(n) + '"' + (n === valt ? " selected" : "") + ">" + esc(n) + "</option>";
    }).join("");
  }

  function visGrupper() {
    var namn = lagNamn();
    if (!namn.length) return '<p class="tom-tekst kort">Ingen påmelde lag enno. Gruppene kan trekkjast når laga er påmelde.</p>';
    var antal = Math.max(3, Math.ceil(namn.length / 5));
    var bokstav = "ABCDEFGH".slice(0, antal).split("");
    var g = utkast.grupper || bokstav.map(function (b) {
      var finst = (data.grupper || []).filter(function (x) { return x.gruppe === b; })[0];
      return { gruppe: b, lag: finst ? finst.lag.slice() : [] };
    });
    utkast.grupper = g;

    var brukt = {};
    g.forEach(function (x) { x.lag.forEach(function (n) { if (n) brukt[n] = (brukt[n] || 0) + 1; }); });
    var utan = namn.filter(function (n) { return !brukt[n]; });

    var h = '<section class="kort"><div class="kort-hovud"><h2>Gruppetrekning</h2></div>' +
      '<p class="hjelp">Trekk tilfeldig, eller vel laga sjølv. Fem lag i kvar gruppe.</p>' +
      '<div class="knapperad"><button type="button" class="knapp knapp--liten" data-trekk>Trekk grupper tilfeldig</button></div></section>';

    h += '<div class="gruppe-redigering">';
    g.forEach(function (x, gi) {
      h += '<section class="kort gruppe-kort"><h2>Gruppe ' + x.gruppe + "</h2>";
      for (var i = 0; i < 5; i++) {
        var v = x.lag[i] || "";
        var dobbel = v && brukt[v] > 1;
        h += '<select class="' + (dobbel ? "dobbel" : "") + '" data-gruppe-plass="' + gi + "-" + i + '" aria-label="Gruppe ' + x.gruppe + ", plass " + (i + 1) + '">' +
          lagOpsjonar(v, namn) + "</select>";
      }
      h += "</section>";
    });
    h += "</div>";

    if (utan.length) h += '<p class="hjelp hjelp--merk">Ikkje plassert: ' + utan.map(esc).join(", ") + "</p>";
    if (Object.keys(brukt).some(function (n) { return brukt[n] > 1; })) h += '<p class="hjelp hjelp--feil">Eitt eller fleire lag står i fleire grupper.</p>';

    h += '<div class="lagre-rad"><button type="button" class="knapp" data-lagre-grupper>Lagre grupper</button></div>';
    return h;
  }

  function holVal(verdi, attr, etikett) {
    var v = T.tal(verdi);
    var h = '<select class="hol" ' + attr + ' aria-label="' + esc(etikett) + '"><option value=""' + (v === null ? " selected" : "") + ">–</option>";
    for (var i = 0; i <= 5; i++) h += '<option value="' + i + '"' + (v === i ? " selected" : "") + ">" + i + "</option>";
    return h + "</select>";
  }

  function visKampar() {
    var grupper = data.grupper || [];
    var kampar = data.kampar || [];
    if (!grupper.length) return '<p class="tom-tekst kort">Trekk eller lagre gruppene fyrst.</p>';

    var h = '<section class="kort"><div class="kort-hovud"><h2>Kampoppsett</h2>' +
      '<span class="teljar">' + kampar.filter(T.spelt).length + " / " + kampar.length + "</span></div>" +
      '<p class="hjelp">Skriv inn kor mange hol kvart lag vann. Resultatet blir lagra med ein gong og vist på resultatsida.</p>' +
      '<div class="knapperad"><button type="button" class="knapp knapp--liten' + (kampar.length ? " knapp--strek" : "") + '" data-lag-kampar>' +
      (kampar.length ? "Lag kampoppsettet på nytt" : "Lag kampoppsett frå gruppene") + "</button></div></section>";

    grupper.forEach(function (g) {
      var tab = T.tabell(g, kampar);
      h += '<section class="kort"><h2>Gruppe ' + esc(g.gruppe) + "</h2>" +
        '<table class="mini-tabell"><thead><tr><th></th><th class="v">Lag</th><th>K</th><th>+/−</th><th>P</th></tr></thead><tbody>' +
        tab.map(function (r, i) {
          return '<tr class="' + (i < 2 ? "vidare" : i === 2 ? "trear" : "") + '"><td>' + (i + 1) + '</td><td class="v">' + esc(r.namn) + "</td><td>" + r.k + "</td><td>" +
            (r.hv - r.ht > 0 ? "+" : "") + (r.hv - r.ht) + "</td><td><b>" + r.p + "</b></td></tr>";
        }).join("") + "</tbody></table>";
      var mine = kampar.filter(function (k) { return k.gruppe === g.gruppe; });
      if (mine.length) {
        h += '<ul class="kampliste">';
        mine.forEach(function (k) {
          var s = T.spelt(k), v = T.vinnar(k);
          h += '<li class="kamp' + (s ? " er-spelt" : "") + '" data-rad="' + k.rad + '">' +
            '<span class="kamp-lag' + (v === k.lag1 ? " vinn" : "") + '">' + esc(k.lag1) + "</span>" +
            holVal(k.hol1, 'data-hol="1"', "Hol vunne av " + k.lag1) +
            '<span class="kamp-mot" aria-hidden="true">–</span>' +
            holVal(k.hol2, 'data-hol="2"', "Hol vunne av " + k.lag2) +
            '<span class="kamp-lag kamp-lag--h' + (v === k.lag2 ? " vinn" : "") + '">' + esc(k.lag2) + "</span>" +
            '<span class="kamp-status" aria-hidden="true"></span></li>';
        });
        h += "</ul>";
      }
      h += "</section>";
    });
    return h;
  }

  var RUNDE_NAMN = ["Kvartfinale 1", "Kvartfinale 2", "Kvartfinale 3", "Kvartfinale 4", "Semifinale 1", "Semifinale 2", "Bronsefinale", "Finale"];

  function visSluttspel() {
    var namn = lagNamn();
    var rader = utkast.sluttspel || (data.sluttspel || []).map(function (r) {
      return { lag1: r.lag1, lag2: r.lag2, hol1: r.hol1, hol2: r.hol2 };
    });
    while (rader.length < 8) rader.push({ lag1: "", lag2: "", hol1: "", hol2: "" });
    utkast.sluttspel = rader;

    var h = '<section class="kort"><div class="kort-hovud"><h2>Sluttspel</h2></div>' +
      '<p class="hjelp">Kvartfinalane kan fyllast frå tabellane: gruppevinnarane, toarane og dei to beste treararane, seeda 1–8. ' +
      "Når du legg inn resultat, kan vinnarane sendast vidare automatisk. Kvartfinale, semifinale og bronsefinale er best av tre hol, og finalen er best av fem.</p>" +
      '<div class="knapperad">' +
      '<button type="button" class="knapp knapp--liten knapp--strek" data-fyll-kf>Fyll kvartfinalar frå tabellane</button>' +
      '<button type="button" class="knapp knapp--liten knapp--strek" data-fyll-vidare>Send vinnarar vidare</button>' +
      "</div></section>";

    h += '<div class="sluttspel-admin">';
    rader.forEach(function (r, i) {
      var v = T.vinnar(r);
      var alle = namn.slice();
      [r.lag1, r.lag2].forEach(function (n) { if (n && alle.indexOf(n) < 0) alle.push(n); });
      h += '<section class="kort sp-kamp' + (i === 7 ? " sp-kamp--finale" : "") + '" data-sp="' + i + '">' +
        "<h3>" + RUNDE_NAMN[i] + "</h3>" +
        '<div class="sp-rad' + (v && v === r.lag1 ? " vinn" : "") + '"><select data-sp-lag="1" aria-label="' + RUNDE_NAMN[i] + ', lag 1">' + lagOpsjonar(r.lag1, alle) + "</select>" +
        holVal(r.hol1, 'data-sp-hol="1"', RUNDE_NAMN[i] + ", hol lag 1") + "</div>" +
        '<div class="sp-rad' + (v && v === r.lag2 ? " vinn" : "") + '"><select data-sp-lag="2" aria-label="' + RUNDE_NAMN[i] + ', lag 2">' + lagOpsjonar(r.lag2, alle) + "</select>" +
        holVal(r.hol2, 'data-sp-hol="2"', RUNDE_NAMN[i] + ", hol lag 2") + "</div>" +
        "</section>";
    });
    h += "</div>" +
      '<div class="lagre-rad"><button type="button" class="knapp" data-lagre-sluttspel>Lagre sluttspel</button>' +
      '<span class="hjelp" data-sp-ulagra hidden>Du har endringar som ikkje er lagra.</span></div>';
    return h;
  }

  /* ═════════════ Innstillingar ═════════════ */

  function visInnstillingar() {
    var i = data.innstillingar || {};
    var stengt = /^(ja|yes|true|1)$/i.test(String(i.stengt || ""));
    return '<div class="side-hovud"><h1>Innstillingar</h1></div>' +
      '<form class="kort innst-skjema" data-innst>' +
      "<h2>Betaling</h2>" +
      ifelt("vipps_nummer", "Vipps-nummer", i.vipps_nummer, "tel", "Mobilnummeret som tek imot betalinga. Blir vist som QR-kode og Vipps-knapp etter påmelding.") +
      ifelt("pris", "Pris per lag (kr)", i.pris, "number") +
      ifelt("vipps_melding", "Tekst ved betaling", i.vipps_melding, "text") +
      "<h2>Påmelding</h2>" +
      ifelt("opnar", "Påmeldinga opnar", tilLokal(i.opnar), "datetime-local", "Norsk tid. Nedteljinga på nettsida følgjer denne.") +
      ifelt("maks_lag", "Tal på lag", i.maks_lag, "number") +
      '<label class="brytar"><input type="checkbox" name="stengt"' + (stengt ? " checked" : "") + ' /><span class="brytar-spor" aria-hidden="true"></span>' +
      '<span class="brytar-tekst">Steng påmeldinga</span></label>' +
      ifelt("varsle_epost", "Varsle på e-post", i.varsle_epost, "email", "Får ein e-post for kvar nye påmelding. La stå tomt for å slå av.") +
      "<h2>Nettsida</h2>" +
      '<div class="felt"><label for="i-kunngjering">Kunngjering</label>' +
      '<textarea id="i-kunngjering" name="kunngjering" rows="2" maxlength="200">' + esc(i.kunngjering || "") + "</textarea>" +
      '<p class="hjelp">Blir vist som ei oransje stripe øvst på framsida og resultatsida. La stå tomt for å skjule.</p></div>' +
      '<div class="lagre-rad"><button class="knapp" type="submit">Lagre innstillingar</button></div>' +
      "</form>";
  }

  function ifelt(namn, etikett, verdi, type, hjelp) {
    return '<div class="felt"><label for="i-' + namn + '">' + etikett + "</label>" +
      '<input id="i-' + namn + '" name="' + namn + '" type="' + type + '" value="' + esc(verdi == null ? "" : verdi) + '"' +
      (type === "number" ? ' inputmode="numeric" min="0"' : "") + " />" +
      (hjelp ? '<p class="hjelp">' + hjelp + "</p>" : "") + "</div>";
  }

  /* ═════════════ Hendingar (delegert) ═════════════ */

  innhald.addEventListener("click", function (e) {
    var b = e.target.closest("button, [data-ga-fane]");
    if (!b) return;

    if (b.hasAttribute("data-ga-fane")) { byttFane(b.getAttribute("data-ga-fane")); return; }
    if (b.hasAttribute("data-filter")) { filter = b.getAttribute("data-filter"); teikn(); return; }
    if (b.hasAttribute("data-tfane")) { turnFane = b.getAttribute("data-tfane"); teikn(); return; }

    if (b.hasAttribute("data-ny-lag-opne")) {
      var d = $("[data-ny-lag]");
      d.open = true;
      d.scrollIntoView({ behavior: "smooth", block: "start" });
      setTimeout(function () { $("input", d).focus(); }, 300);
      return;
    }

    if (b.hasAttribute("data-kopier-mobil")) {
      var kva = b.getAttribute("data-kopier-mobil");
      var liste = kva === "ikkje-betalt"
        ? pameldte().filter(function (l) { return !l.betalt; })
        : $$(".lagkort").map(function (k) { return finnLag(k.getAttribute("data-id")); });
      var nr = liste.filter(function (l) { return l && l.mobil; }).map(function (l) { return String(l.mobil).replace(/\s/g, ""); }).join(", ");
      kopier(nr).then(function () { toast(liste.length + " mobilnummer er kopierte"); });
      return;
    }

    if (b.hasAttribute("data-trekk")) {
      var finst = (data.grupper || []).length;
      var harResTrekk = (data.kampar || []).some(T.spelt);
      var spørjTrekk = harResTrekk
        ? bekreft("Trekke grupper på nytt?", "Det er alt lagra kampresultat i gruppespelet. Nye grupper vil ikkje stemme med kampoppsettet, og tabellane blir tomme til du lagar kampoppsettet på nytt òg (det slettar resultata).", "Trekk likevel")
        : finst ? bekreft("Trekke grupper på nytt?", "Dei noverande gruppene blir erstatta.", "Trekk på nytt") : Promise.resolve(true);
      spørjTrekk
        .then(function (ok) {
          if (!ok) return;
          b.disabled = true;
          return api("grupper_trekk").then(function (svar) {
            data = svar; utkast.grupper = null; teikn(); toast("Gruppene er trekte");
          });
        }).catch(feil).then(function () { b.disabled = false; });
      return;
    }

    if (b.hasAttribute("data-lagre-grupper")) {
      var dobbel = Object.create(null), har = false;
      utkast.grupper.forEach(function (g) { g.lag.forEach(function (n) { if (n) { if (dobbel[n]) har = true; dobbel[n] = 1; } }); });
      if (har) { toast("Eitt lag står i fleire grupper. Rett opp før du lagrar.", "feil"); return; }
      var harResLagre = (data.kampar || []).some(T.spelt);
      (harResLagre
        ? bekreft("Lagre endra grupper?", "Det er alt lagra kampresultat i gruppespelet. Viss gruppene ikkje lenger stemmer med kampoppsettet, blir tabellane feil til du lagar kampoppsettet på nytt (det slettar resultata).", "Lagre likevel")
        : Promise.resolve(true)
      ).then(function (ok) {
        if (!ok) return;
        b.disabled = true;
        var grupper = utkast.grupper.map(function (g) { return { gruppe: g.gruppe, lag: g.lag.filter(Boolean) }; });
        return api("grupper_lagre", { grupper: grupper })
          .then(function (svar) { data = svar; utkast.grupper = null; teikn(); toast("Gruppene er lagra"); });
      }).catch(feil).then(function () { b.disabled = false; });
      return;
    }

    if (b.hasAttribute("data-lag-kampar")) {
      var harRes = (data.kampar || []).some(T.spelt);
      (harRes ? bekreft("Lage kampoppsettet på nytt?", "Alle resultat som er lagde inn i gruppespelet blir sletta.", "Lag på nytt")
        : Promise.resolve(true))
        .then(function (ok) {
          if (!ok) return;
          b.disabled = true;
          return api("kampar_lag").then(function (svar) { data = svar; teikn(); toast(svar.kampar.length + " kampar er sette opp"); });
        }).catch(feil).then(function () { b.disabled = false; });
      return;
    }

    if (b.hasAttribute("data-fyll-kf")) {
      var seeda = T.seeding(data.grupper || [], data.kampar || []);
      if (seeda.length < 8) { toast("Treng resultat frå gruppespelet fyrst.", "feil"); return; }
      T.kvartfinalar(seeda).forEach(function (par, i) {
        utkast.sluttspel[i] = { lag1: par[0], lag2: par[1], hol1: "", hol2: "" };
      });
      teikn(); visUlagra(); toast("Kvartfinalane er fylte ut. Hugs å lagre.");
      return;
    }

    if (b.hasAttribute("data-fyll-vidare")) {
      utkast.sluttspel = T.fyllVidare(utkast.sluttspel);
      teikn(); visUlagra(); toast("Vinnarane er sende vidare. Hugs å lagre.");
      return;
    }

    if (b.hasAttribute("data-lagre-sluttspel")) {
      b.disabled = true;
      var rader = T.fyllVidare(utkast.sluttspel);
      api("sluttspel_lagre", { rader: rader })
        .then(function (svar) { data = svar; utkast.sluttspel = null; teikn(); toast("Sluttspelet er lagra"); })
        .catch(feil).then(function () { b.disabled = false; });
    }
  });

  innhald.addEventListener("change", function (e) {
    var el = e.target;
    var kort = el.closest("[data-id]");

    if (el.matches('[data-felt="betalt"]') && kort) {
      oppdaterLag(kort.getAttribute("data-id"), { betalt: el.checked });
      return;
    }
    if (el.matches('[data-felt="status"]') && kort) {
      oppdaterLag(kort.getAttribute("data-id"), { status: el.value });
      return;
    }
    if (el.matches("[data-gruppe-plass]")) {
      var p = el.getAttribute("data-gruppe-plass").split("-");
      utkast.grupper[+p[0]].lag[+p[1]] = el.value;
      teiknBehaldFokus();
      return;
    }
    if (el.matches("[data-hol]")) {
      lagreKamp(el.closest("[data-rad]"));
      return;
    }
    if (el.matches("[data-sp-lag], [data-sp-hol]")) {
      var i = +el.closest("[data-sp]").getAttribute("data-sp");
      var r = utkast.sluttspel[i];
      if (el.hasAttribute("data-sp-lag")) r["lag" + el.getAttribute("data-sp-lag")] = el.value;
      else r["hol" + el.getAttribute("data-sp-hol")] = el.value;
      // Så snart ein kamp er ferdig spelt (begge holtal fylt inn), lagrar vi med ein gong
      // og sender vinnaren vidare – same prinsipp som gruppekampane.
      if (el.hasAttribute("data-sp-hol") && T.spelt(r)) lagreSluttspelNo();
      else visUlagra();
    }
  });

  // Notat blir lagra når feltet mistar fokus
  innhald.addEventListener("focusout", function (e) {
    var el = e.target;
    if (!el.matches('[data-felt="notat"]')) return;
    var kort = el.closest("[data-id]");
    var l = kort && finnLag(kort.getAttribute("data-id"));
    if (l && el.value.trim() !== (l.notat || "")) oppdaterLag(l.id, { notat: el.value.trim() });
  });

  innhald.addEventListener("input", function (e) {
    if (e.target.matches("[data-sok]")) {
      sok = e.target.value;
      var pos = e.target.selectionStart;
      teikn();
      var s = $("[data-sok]");
      s.focus();
      try { s.setSelectionRange(pos, pos); } catch (x) { /* ignorer */ }
    }
    if (e.target.matches(".lag-notat")) {
      e.target.style.height = "auto";
      e.target.style.height = e.target.scrollHeight + "px";
    }
  });

  innhald.addEventListener("submit", function (e) {
    var f = e.target;
    e.preventDefault();
    var verdiar = {};
    new FormData(f).forEach(function (v, k) { verdiar[k] = String(v).trim(); });
    var knapp = $("button[type=submit]", f);

    if (f.hasAttribute("data-rediger")) {
      var id = f.closest("[data-id]").getAttribute("data-id");
      if (!verdiar.lagnamn) { toast("Laget må ha eit namn.", "feil"); return; }
      oppdaterLag(id, verdiar);
      return;
    }

    if (f.hasAttribute("data-ny-lag-skjema")) {
      if (!verdiar.lagnamn) { toast("Laget må ha eit namn.", "feil"); return; }
      knapp.disabled = true;
      api("lag_ny", { lag: Object.assign(verdiar, { betalt: !!f.elements.betalt.checked }) })
        .then(function (svar) { data = svar; filter = "alle"; teikn(); toast(verdiar.lagnamn + " er lagt til"); })
        .catch(feil).then(function () { knapp.disabled = false; });
      return;
    }

    if (f.hasAttribute("data-innst")) {
      var nr = (verdiar.vipps_nummer || "").replace(/[^\d]/g, "");
      if (nr.length === 10 && nr.indexOf("47") === 0) nr = nr.slice(2);
      if (nr && nr.length !== 8) { toast("Vipps-nummeret må ha 8 siffer.", "feil"); return; }
      verdiar.vipps_nummer = nr;
      verdiar.opnar = fraLokal(verdiar.opnar);
      verdiar.stengt = f.elements.stengt.checked ? "ja" : "nei";
      knapp.disabled = true;
      api("innstillingar_lagre", { verdiar: verdiar })
        .then(function (svar) { data = svar; teikn(); toast("Innstillingane er lagra"); })
        .catch(feil).then(function () { knapp.disabled = false; });
    }
  });

  function lagreKamp(li) {
    var rad = +li.getAttribute("data-rad");
    var h1 = $('[data-hol="1"]', li).value, h2 = $('[data-hol="2"]', li).value;
    var status = $(".kamp-status", li);
    // Vent til begge er fylte inn (eller begge er tømde)
    if ((h1 === "") !== (h2 === "")) { li.classList.add("halv"); return; }
    li.classList.remove("halv");
    status.className = "kamp-status lagrar";
    var k = (data.kampar || []).filter(function (x) { return x.rad === rad; })[0];
    api("kamp_lagre", { rad: rad, hol1: h1, hol2: h2 })
      .then(function () {
        if (k) { k.hol1 = h1 === "" ? "" : +h1; k.hol2 = h2 === "" ? "" : +h2; }
        teiknBehaldFokus();
        var ny = $('[data-rad="' + rad + '"] .kamp-status');
        if (ny) { ny.className = "kamp-status lagra"; setTimeout(function () { ny.className = "kamp-status"; }, 1600); }
      })
      .catch(function (err) { status.className = "kamp-status"; feil(err); });
  }

  function visUlagra() {
    var u = $("[data-sp-ulagra]");
    if (u) u.hidden = false;
  }

  // Lagrar sluttspelet med ein gong ein kamp er avgjort, og sender vinnar/tapar
  // vidare til neste runde (semifinale/bronsefinale/finale) utan at nokon må
  // hugse å trykkje «Send vinnarar vidare» midt i eit spent sluttspel.
  var spLagrar = false, spVentarMeir = false;
  function lagreSluttspelNo() {
    utkast.sluttspel = T.fyllVidare(utkast.sluttspel);
    teiknBehaldFokus();
    if (spLagrar) { spVentarMeir = true; return; }
    spLagrar = true;
    api("sluttspel_lagre", { rader: utkast.sluttspel })
      .then(function (svar) { data = svar; })
      .catch(feil)
      .then(function () {
        spLagrar = false;
        if (spVentarMeir) { spVentarMeir = false; lagreSluttspelNo(); }
        else { utkast.sluttspel = null; teiknBehaldFokus(); toast("Lagra"); }
      });
  }

  function kopier(tekst) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(tekst);
    var t = document.createElement("textarea");
    t.value = tekst; t.style.position = "fixed"; t.style.opacity = "0";
    document.body.appendChild(t); t.select();
    try { document.execCommand("copy"); } catch (e) { /* ignorer */ }
    t.remove();
    return Promise.resolve();
  }

  // Varsle før ein forlèt sida med ulagra sluttspel
  window.addEventListener("beforeunload", function (e) {
    var u = $("[data-sp-ulagra]");
    if (u && !u.hidden) { e.preventDefault(); e.returnValue = ""; }
  });

  /* ═════════════ Start ═════════════ */

  if (DEMO) token = "demo";
  if (token) {
    visApp();
    last().then(function () { if (!data) visLogin(); else liveTikk(); });
  } else {
    visLogin();
  }

  /* ═════════════ Demo (lokal prøve utan lagring) ═════════════ */

  var demoStore = null;
  function demoApi(b) {
    if (!demoStore) demoStore = lagDemo();
    var s = demoStore;
    var svar = function () {
      var aktive = s.lag.filter(function (l) { return l.status !== "trekt"; });
      var pa = aktive.filter(function (l) { return l.status === "pameldt"; }).length;
      return {
        ok: true, lag: JSON.parse(JSON.stringify(s.lag)), grupper: JSON.parse(JSON.stringify(s.grupper)),
        kampar: JSON.parse(JSON.stringify(s.kampar)), sluttspel: JSON.parse(JSON.stringify(s.sluttspel)),
        innstillingar: Object.assign({}, s.inn), arkUrl: "",
        status: { opnar: s.inn.opnar, stengt: s.inn.stengt === "ja", maks: +s.inn.maks_lag, pameldte: pa, ledige: Math.max(0, s.inn.maks_lag - pa) }
      };
    };
    var r;
    switch (b.handling) {
      case "login": r = { ok: true, token: "demo" }; break;
      case "data": r = svar(); break;
      case "lag_oppdater":
        var l = s.lag.filter(function (x) { return x.id === b.id; })[0];
        Object.assign(l, b.endringar); r = { ok: true, lag: Object.assign({}, l) }; break;
      case "lag_ny":
        s.lag.push(Object.assign({ id: "d" + Date.now(), tidspunkt: new Date().toISOString(), melding: "", notat: "" }, b.lag)); r = svar(); break;
      case "grupper_lagre": s.grupper = b.grupper; r = svar(); break;
      case "grupper_trekk":
        var n = s.lag.filter(function (x) { return x.status === "pameldt"; }).map(function (x) { return x.lagnamn; }).sort(function () { return Math.random() - .5; });
        s.grupper = ["A", "B", "C"].map(function (g, i) { return { gruppe: g, lag: n.slice(i * 5, i * 5 + 5) }; });
        r = svar(); break;
      case "kampar_lag":
        s.kampar = []; var rad = 2;
        s.grupper.forEach(function (g) {
          for (var a = 0; a < g.lag.length; a++) for (var c = a + 1; c < g.lag.length; c++) s.kampar.push({ rad: rad++, gruppe: g.gruppe, lag1: g.lag[a], lag2: g.lag[c], hol1: "", hol2: "" });
        });
        r = svar(); break;
      case "kamp_lagre":
        s.kampar.forEach(function (k) { if (k.rad === b.rad) { k.hol1 = b.hol1 === "" ? "" : +b.hol1; k.hol2 = b.hol2 === "" ? "" : +b.hol2; } });
        r = { ok: true }; break;
      case "sluttspel_lagre": s.sluttspel = b.rader; r = svar(); break;
      case "innstillingar_lagre": Object.assign(s.inn, b.verdiar); r = svar(); break;
      default: r = { ok: true };
    }
    return new Promise(function (res) { setTimeout(function () { res(r); }, 250); });
  }

  function lagDemo() {
    var namn = ["Bogey Boys", "Ingefærøl", "Slice Girls", "Putt Putt", "Fore Play", "Grøne Gutar", "Nissane", "Birdie Brødrene",
      "Sandkassa", "Pinnefjes", "Julebordet", "Rudolf & Co", "Shank You", "Mulligan", "Tee-Rex"];
    var lag = namn.map(function (n, i) {
      return {
        id: "d" + i, tidspunkt: new Date(Date.UTC(2026, 11, 6, 14, 0 + i * 3)).toISOString(), lagnamn: n,
        spelar1: "Spelar " + (i * 2 + 1), spelar2: "Spelar " + (i * 2 + 2), mobil: "9" + String(1000000 + i * 7919).slice(0, 7),
        epost: "lag" + (i + 1) + "@example.com", melding: i === 2 ? "Kan vi starte litt seint? Kjem frå jobb." : "",
        status: "pameldt", betalt: i % 3 !== 1, notat: ""
      };
    });
    lag.push({ id: "dv", tidspunkt: new Date(Date.UTC(2026, 11, 6, 16, 10)).toISOString(), lagnamn: "Ventelaget", spelar1: "Ola", spelar2: "Kari", mobil: "98765432", epost: "vent@example.com", melding: "", status: "venteliste", betalt: false, notat: "" });
    var grupper = [{ gruppe: "A", lag: namn.slice(0, 5) }, { gruppe: "B", lag: namn.slice(5, 10) }, { gruppe: "C", lag: namn.slice(10, 15) }];
    var kampar = [], rad = 2, res = [[2, 1], [0, 2], [1, 1], [3, 0], [1, 0], [2, 0], [0, 1], [1, 2], [2, 2], [1, 0]];
    grupper.forEach(function (g, gi) {
      var n = 0;
      for (var a = 0; a < 5; a++) for (var b = a + 1; b < 5; b++) {
        var r = res[(n + gi * 3) % res.length], ferdig = gi < 2 || n < 6;
        kampar.push({ rad: rad++, gruppe: g.gruppe, lag1: g.lag[a], lag2: g.lag[b], hol1: ferdig ? r[0] : "", hol2: ferdig ? r[1] : "" });
        n++;
      }
    });
    var sluttspel = ["Kvartfinale", "Kvartfinale", "Kvartfinale", "Kvartfinale", "Semifinale", "Semifinale", "Bronsefinale", "Finale"]
      .map(function (rn, i) { return { rad: i + 2, runde: rn, lag1: "", lag2: "", hol1: "", hol2: "" }; });
    return {
      lag: lag, grupper: grupper, kampar: kampar, sluttspel: sluttspel,
      inn: { opnar: "2026-12-06T15:00:00+01:00", maks_lag: 15, pris: 700, vipps_nummer: "", vipps_melding: "Skriv lagnamnet i meldingsfeltet.", kunngjering: "", stengt: "nei", varsle_epost: "" }
    };
  }
})();
