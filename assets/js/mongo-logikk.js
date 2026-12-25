/* Juleturneringen – oppsett og reknereglar (ingen DOM her).
   Lagnamn og spelarar blir endra i LAG under. */
(function (global) {
  "use strict";

  var LAG = [
    { nr: 1, namn: "9/11 Pilots", spelarar: ["Simon", "Oliver"] },
    { nr: 2, namn: "Orderud-sokken", spelarar: ["Olav", "Ullaland"] },
    { nr: 3, namn: "Titanic Badevakt", spelarar: ["Hilding", "Gard"] },
    { nr: 4, namn: "Tsjernobyl HMS", spelarar: ["Sundbye", "Bauge"] },
    { nr: 5, namn: "Hindenburg Røykelag", spelarar: ["Nilsen", "Fredrik"] },
    { nr: 6, namn: "Pompeii Brannvern", spelarar: ["Ole K", "Betten"] }
  ];
  var HOL = 3;        // hol per kamp i gruppespelet
  var BONUS = 2;      // poeng for longest drive og for closest to pin
  var VIDARE = 4;     // så mange går til semifinalen

  // Spelar 1–12: laget sitt nummer følgjer av rekkjefølgja over
  var SPELARAR = [];
  LAG.forEach(function (l) {
    l.namn = l.namn || "Lag " + l.nr;
    l.medlemer = l.spelarar.join(" og ");
    l.spelarar.forEach(function (n) { SPELARAR.push({ id: SPELARAR.length + 1, namn: n, lag: l.nr }); });
  });

  // Alle mot alle: fem rundar, tre simulatorar, alle lag spelar i kvar runde.
  // Rekkjefølgja gir færrast moglege byte av simulator: 12 totalt, og ingen lag
  // byter meir enn tre gonger. Kolonnene er simulator 1, 2 og 3.
  var OPPSETT = [
    [[1, 2], [3, 4], [5, 6]],
    [[1, 3], [4, 6], [2, 5]],
    [[1, 4], [2, 6], [3, 5]],
    [[1, 5], [2, 4], [3, 6]],
    [[1, 6], [4, 5], [2, 3]]
  ];
  var KAMPAR = [];
  OPPSETT.forEach(function (runde, r) {
    runde.forEach(function (k, sim) {
      KAMPAR.push({ id: "g" + (KAMPAR.length + 1), runde: r + 1, sim: sim + 1, lag1: k[0], lag2: k[1] });
    });
  });

  function tal(v) {
    if (v === "" || v == null) return null;
    var n = Number(v);
    return isFinite(n) ? n : null;
  }

  /** Resultatet i ein kamp, eller null. Gjeld berre dersom det er ført på dei same laga. */
  function resultat(data, id, lag1, lag2) {
    var x = data[id];
    if (!x || !lag1 || !lag2 || Number(x.lag1) !== lag1 || Number(x.lag2) !== lag2) return null;
    var a = tal(x.v1), b = tal(x.v2);
    return a === null || b === null ? null : [a, b];
  }

  /** type: "ld" (lengst vinn) eller "ctp" (nærast vinn) */
  function konkurranse(data, type) {
    var liste = SPELARAR.map(function (s) {
      var x = data[type + s.id];
      return { spelar: s, verdi: x ? tal(x.v1) : null };
    }).filter(function (x) { return x.verdi !== null; });
    liste.sort(function (a, b) { return type === "ld" ? b.verdi - a.verdi : a.verdi - b.verdi; });
    var delt = liste.length > 1 && liste[0].verdi === liste[1].verdi;
    var avgjort = !!data[type + "x"];
    return {
      liste: liste, delt: delt, avgjort: avgjort,
      leiar: liste.length && !delt ? liste[0].spelar : null,
      vinnar: avgjort && liste.length && !delt ? liste[0].spelar : null
    };
  }

  function samanlikn(a, b) {
    return (b.p - a.p) || ((b.hv - b.ht) - (a.hv - a.ht)) || (b.hv - a.hv);
  }

  function tabell(data) {
    var rad = {};
    LAG.forEach(function (l) {
      rad[l.nr] = { lag: l, k: 0, s: 0, u: 0, t: 0, hv: 0, ht: 0, bonus: 0, p: 0, inn: 0, om: 0 };
    });
    function poeng(a, b) { return a > b ? 3 : a === b ? 1 : 0; }
    KAMPAR.forEach(function (k) {
      var r = resultat(data, k.id, k.lag1, k.lag2);
      if (!r) return;
      [[rad[k.lag1], r[0], r[1]], [rad[k.lag2], r[1], r[0]]].forEach(function (x) {
        var l = x[0];
        l.k++; l.hv += x[1]; l.ht += x[2];
        l[x[1] > x[2] ? "s" : x[1] === x[2] ? "u" : "t"]++;
        l.p += poeng(x[1], x[2]);
      });
    });
    // Den som leier gir laget bonusen med ein gong; han flyttar seg om nokon slår målinga
    ["ld", "ctp"].forEach(function (t) {
      var v = konkurranse(data, t).leiar;
      if (v) { rad[v.lag].bonus += BONUS; rad[v.lag].p += BONUS; }
    });

    var rader = LAG.map(function (l) { return rad[l.nr]; }).sort(samanlikn);
    // Heilt like lag: innbyrdes oppgjer, deretter eventuelt omspel ført av konferansieren
    var ut = [], like = [];
    for (var i = 0; i < rader.length;) {
      var j = i + 1;
      while (j < rader.length && samanlikn(rader[i], rader[j]) === 0) j++;
      var g = rader.slice(i, j);
      if (g.length > 1) {
        var nr = g.map(function (x) { return x.lag.nr; });
        KAMPAR.forEach(function (k) {
          if (nr.indexOf(k.lag1) < 0 || nr.indexOf(k.lag2) < 0) return;
          var r = resultat(data, k.id, k.lag1, k.lag2);
          if (!r) return;
          rad[k.lag1].inn += poeng(r[0], r[1]);
          rad[k.lag2].inn += poeng(r[1], r[0]);
        });
        g.forEach(function (x) { x.om = data["tb" + x.lag.nr] ? tal(data["tb" + x.lag.nr].v1) || 0 : 0; });
        g.sort(function (a, b) { return (b.inn - a.inn) || (b.om - a.om) || (a.lag.nr - b.lag.nr); });
        for (var m = 0; m < g.length;) {
          var n = m + 1;
          while (n < g.length && g[n].inn === g[m].inn && g[n].om === g[m].om) n++;
          // Berre likskap som påverkar semifinalane må avgjerast
          if (n - m > 1 && i + m < VIDARE) like.push(g.slice(m, n).map(function (x) { return x.lag.nr; }));
          m = n;
        }
      }
      ut = ut.concat(g);
      i = j;
    }
    return { rader: ut, like: like };
  }

  /** Alt sida treng å vite, rekna ut frå lagra data. */
  function status(data) {
    data = data || {};
    var t = tabell(data);
    var ld = konkurranse(data, "ld"), ctp = konkurranse(data, "ctp");
    var spelte = KAMPAR.filter(function (k) { return resultat(data, k.id, k.lag1, k.lag2); }).length;
    var alleSpelte = spelte === KAMPAR.length;
    var klar = alleSpelte && ld.avgjort && ctp.avgjort && !t.like.length;
    var p = function (i) { return klar ? t.rader[i].lag.nr : null; };

    function kamp(id, namn, lag1, lag2) {
      var r = resultat(data, id, lag1, lag2);
      if (r && r[0] === r[1]) r = null; // finalekampar må ha ein vinnar
      return {
        id: id, namn: namn, lag1: lag1, lag2: lag2, res: r,
        vinnar: r ? (r[0] > r[1] ? lag1 : lag2) : null,
        tapar: r ? (r[0] > r[1] ? lag2 : lag1) : null
      };
    }
    var sf1 = kamp("sf1", "Semifinale 1", p(0), p(3));
    var sf2 = kamp("sf2", "Semifinale 2", p(1), p(2));
    return {
      tabell: t.rader, like: alleSpelte && ld.avgjort && ctp.avgjort ? t.like : [],
      ld: ld, ctp: ctp, spelte: spelte, alleSpelte: alleSpelte, finalar: klar,
      sf1: sf1, sf2: sf2,
      bf: kamp("bf", "Bronsefinale", sf1.tapar, sf2.tapar),
      f: kamp("f", "Finale", sf1.vinnar, sf2.vinnar)
    };
  }

  global.GSMongo = {
    LAG: LAG, SPELARAR: SPELARAR, KAMPAR: KAMPAR, HOL: HOL, BONUS: BONUS, VIDARE: VIDARE,
    tal: tal, resultat: resultat, status: status,
    lag: function (nr) { return LAG.filter(function (l) { return l.nr === nr; })[0] || null; }
  };
})(typeof window !== "undefined" ? window : globalThis);
