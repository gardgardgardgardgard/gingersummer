/* GingerSummer – felles turneringslogikk (tabellar, seeding, sluttspel) */
(function (global) {
  "use strict";

  function tal(v) {
    if (v === "" || v == null) return null;
    var n = Number(v);
    return isNaN(n) ? null : n;
  }
  function spelt(k) { return tal(k.hol1) !== null && tal(k.hol2) !== null; }

  function samanlikn(a, b) {
    return (b.p - a.p) ||
      ((b.hv - b.ht) - (a.hv - a.ht)) ||
      (b.hv - a.hv) ||
      String(a.namn).localeCompare(String(b.namn), "nn");
  }

  /** Reknar ut tabellen for éi gruppe.
      Tek med alle lag som faktisk har ein kamp i gruppa, ikkje berre dei som
      står i gruppeoppsettet – elles forsvinn heile tabellen viss gruppene og
      kampoppsettet av ein eller annan grunn ikkje stemmer heilt overeins. */
  function tabell(gruppe, kampar) {
    var rad = {};
    var leggTil = function (namn) {
      if (namn && !rad[namn]) rad[namn] = { namn: namn, gruppe: gruppe.gruppe, k: 0, s: 0, u: 0, t: 0, hv: 0, ht: 0, p: 0 };
    };
    (gruppe.lag || []).forEach(leggTil);
    kampar.forEach(function (k) {
      if (String(k.gruppe).toUpperCase() === String(gruppe.gruppe).toUpperCase()) { leggTil(k.lag1); leggTil(k.lag2); }
    });
    kampar.forEach(function (k) {
      if (String(k.gruppe).toUpperCase() !== String(gruppe.gruppe).toUpperCase()) return;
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

  /** Dei åtte laga som går vidare, i seedingrekkjefølgje:
      gruppevinnarar, toarar, dei to beste treararane. */
  function seeding(grupper, kampar) {
    var vinnarar = [], toarar = [], trearar = [];
    grupper.forEach(function (g) {
      var t = tabell(g, kampar);
      if (t[0]) vinnarar.push(t[0]);
      if (t[1]) toarar.push(t[1]);
      if (t[2]) trearar.push(t[2]);
    });
    vinnarar.sort(samanlikn); toarar.sort(samanlikn); trearar.sort(samanlikn);
    return vinnarar.concat(toarar, trearar.slice(0, 2));
  }

  /** Kvartfinaleoppsett frå seeding: 1–8, 4–5 (øvre halvdel) og 2–7, 3–6 (nedre). */
  function kvartfinalar(seeda) {
    var s = function (i) { return seeda[i] ? seeda[i].namn : ""; };
    return [[s(0), s(7)], [s(3), s(4)], [s(1), s(6)], [s(2), s(5)]];
  }

  function vinnar(k) {
    if (!k || !spelt(k)) return "";
    var a = tal(k.hol1), b = tal(k.hol2);
    return a > b ? k.lag1 : b > a ? k.lag2 : "";
  }
  function taper(k) {
    var v = vinnar(k);
    return !v ? "" : v === k.lag1 ? k.lag2 : k.lag1;
  }

  /** Fyller semifinale, bronsefinale og finale ut frå resultata som er lagde inn.
      Rekkjefølgje i lista: KF1, KF2, KF3, KF4, SF1, SF2, Bronse, Finale. */
  function fyllVidare(rader) {
    var r = rader.map(function (x) { return Object.assign({}, x); });
    var set = function (i, a, b) {
      if (!r[i]) return;
      if (a && r[i].lag1 !== a) { r[i].lag1 = a; r[i].hol1 = ""; r[i].hol2 = ""; }
      if (b && r[i].lag2 !== b) { r[i].lag2 = b; r[i].hol1 = ""; r[i].hol2 = ""; }
    };
    set(4, vinnar(r[0]), vinnar(r[1]));
    set(5, vinnar(r[2]), vinnar(r[3]));
    set(6, taper(r[4]), taper(r[5]));
    set(7, vinnar(r[4]), vinnar(r[5]));
    return r;
  }

  global.GSTurnering = {
    tal: tal, spelt: spelt, samanlikn: samanlikn, tabell: tabell,
    seeding: seeding, kvartfinalar: kvartfinalar, vinnar: vinnar, taper: taper, fyllVidare: fyllVidare
  };
})(window);
