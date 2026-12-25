/**
 * GingerSummer Julecup – påmelding, resultat og admin
 * ------------------------------------------------------------
 * Ligg i Google Apps Script, kopla til eit Google-ark.
 *
 * Faner som blir laga av oppsett():
 *   Påmeldingar  – fyllast frå skjemaet på nettsida (betalt/status/notat styrer du i admin)
 *   Grupper      – Gruppe | Lag
 *   Kampar       – Gruppe | Lag 1 | Lag 2 | Hol lag 1 | Hol lag 2
 *   Sluttspel    – Runde  | Lag 1 | Lag 2 | Hol lag 1 | Hol lag 2
 *   Innstillingar – Vipps-nummer, pris, opningstid, kunngjering osv. (kan endrast i admin)
 *
 * Innlogging til gingersummer.no/admin:
 *   Prosjektinnstillingar → Skripteigenskapar:
 *     ADMIN_BRUKAR  = brukarnamnet ditt
 *     ADMIN_PASSORD = passordet ditt
 */

// ── Standardverdiar (kan overstyrast i fana Innstillingar / admin) ──
var STANDARD = {
  opnar: '2026-12-06T15:00:00+01:00',
  maks_lag: 15,
  pris: 700,
  vipps_nummer: '',
  vipps_melding: 'Skriv lagnamnet i meldingsfeltet.',
  kunngjering: '',
  stengt: 'nei'
};

var ARK = {
  pamelding: 'Påmeldingar',
  grupper: 'Grupper',
  kampar: 'Kampar',
  sluttspel: 'Sluttspel',
  innstillingar: 'Innstillingar',
  mongo: 'Mongo'
};
var KOL = ['ID', 'Tidspunkt', 'Lagnamn', 'Spelar 1', 'Spelar 2', 'Mobil', 'E-post', 'Melding', 'Status', 'Betalt', 'Notat'];
var STATUS = { pameldt: 'Påmeldt', venteliste: 'Venteliste', trekt: 'Trekt' };
var RUNDAR = ['Kvartfinale', 'Kvartfinale', 'Kvartfinale', 'Kvartfinale', 'Semifinale', 'Semifinale', 'Bronsefinale', 'Finale'];
var OKT_SEK = 6 * 60 * 60; // innlogging varer i 6 timar

/* ═════════════════════════ Offentleg: les ═════════════════════════ */

function doGet(e) {
  var type = (e && e.parameter && e.parameter.type) || 'data';
  var cache = CacheService.getScriptCache();
  var nokkel = 'gs_' + type;
  var lagra = cache.get(nokkel);
  if (lagra) return json_(JSON.parse(lagra));

  if (type === 'mongo') {
    var mongo = mongoData_();
    cache.put(nokkel, JSON.stringify(mongo), 4);
    return json_(mongo);
  }

  var inn = innstillingar_();
  var lag = alleLag_().filter(function (l) { return l.status !== 'trekt'; });
  var svar = offentlegStatus_(inn, lag);

  if (type !== 'status') {
    svar.oppdatert = new Date().toISOString();
    svar.lag = lag.map(function (l) {
      return { namn: l.lagnamn, spelarar: [l.spelar1, l.spelar2], status: l.status };
    });
    svar.grupper = hentGrupper_();
    svar.kampar = hentKampar_().map(utanRad_);
    svar.sluttspel = hentSluttspel_().map(utanRad_);
  }
  cache.put(nokkel, JSON.stringify(svar), 4);
  return json_(svar);
}

function offentlegStatus_(inn, lag) {
  var pameldte = lag.filter(function (l) { return l.status === 'pameldt'; }).length;
  var maks = Number(inn.maks_lag) || STANDARD.maks_lag;
  return {
    ok: true,
    opnar: opnar_(inn).toISOString(),
    stengt: ja_(inn.stengt),
    maks: maks,
    pameldte: pameldte,
    ledige: Math.max(0, maks - pameldte),
    venteliste: lag.filter(function (l) { return l.status === 'venteliste'; }).length,
    pris: Number(inn.pris) || STANDARD.pris,
    vipps: betaling_(inn),
    kunngjering: s_(inn.kunngjering)
  };
}

/* ═════════════════════════ POST: påmelding og admin ═════════════════════════ */

function doPost(e) {
  var data;
  try {
    data = JSON.parse(e.postData.contents);
  } catch (err) {
    return json_({ ok: false, feil: 'Ugyldig førespurnad.' });
  }
  try {
    if (data.handling) return json_(admin_(data));
    return json_(pamelding_(data));
  } catch (err) {
    return json_({ ok: false, feil: 'Noko gjekk gale: ' + (err && err.message ? err.message : err) });
  }
}

function pamelding_(data) {
  // Spamfelle: ekte folk ser ikkje dette feltet
  if (data.nettside) return { ok: true, status: 'pameldt', plass: 0 };

  var inn = innstillingar_();
  if (ja_(inn.stengt)) return { ok: false, feil: 'Påmeldinga er stengd.' };
  if (new Date() < opnar_(inn)) {
    return { ok: false, feil: 'Påmeldinga er ikkje open enno.' };
  }

  var f = {
    lagnamn: kutt_(data.lagnamn, 40),
    spelar1: kutt_(data.spelar1, 60),
    spelar2: kutt_(data.spelar2, 60),
    mobil: kutt_(data.telefon, 20),
    epost: kutt_(data.epost, 100),
    melding: kutt_(data.melding, 500)
  };
  if (!f.lagnamn || !f.spelar1 || !f.spelar2 || !f.mobil || !f.epost) {
    return { ok: false, feil: 'Fyll ut alle felta som er påkravde.' };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.epost)) return { ok: false, feil: 'E-postadressa ser ikkje rett ut.' };
  if (f.mobil.replace(/[^\d]/g, '').length < 8) return { ok: false, feil: 'Mobilnummeret ser ikkje rett ut.' };

  var las = LockService.getScriptLock();
  if (!las.tryLock(15000)) return { ok: false, feil: 'Mange melder seg på no. Vent nokre sekund og prøv igjen.' };
  try {
    var lag = alleLag_().filter(function (l) { return l.status !== 'trekt'; });
    if (lag.some(function (l) { return l.lagnamn.toLowerCase() === f.lagnamn.toLowerCase(); })) {
      return { ok: false, feil: 'Det finst alt eit lag som heiter «' + f.lagnamn + '». Vel eit anna namn.' };
    }
    var maks = Number(inn.maks_lag) || STANDARD.maks_lag;
    var pameldte = lag.filter(function (l) { return l.status === 'pameldt'; }).length;
    var vent = lag.filter(function (l) { return l.status === 'venteliste'; }).length;
    var fullt = pameldte >= maks;

    leggTilLag_(f, fullt ? STATUS.venteliste : STATUS.pameldt);
    tomCache_();
    varsle_(inn, f, fullt);

    return {
      ok: true,
      status: fullt ? 'venteliste' : 'pameldt',
      plass: fullt ? vent + 1 : pameldte + 1,
      pameldte: fullt ? pameldte : pameldte + 1,
      maks: maks,
      pris: Number(inn.pris) || STANDARD.pris,
      vipps: fullt ? null : betaling_(inn)
    };
  } finally {
    las.releaseLock();
  }
}

/* ═════════════════════════ Admin ═════════════════════════ */

function admin_(d) {
  if (d.handling === 'login') return login_(d);

  var brukar = sjekkOkt_(d.token);
  if (!brukar) return { ok: false, feil: 'Du er logga ut. Logg inn på nytt.', utlogga: true };

  switch (d.handling) {
    case 'sjekk': return { ok: true, brukar: brukar };
    case 'logg_ut':
      CacheService.getScriptCache().remove('okt_' + d.token);
      return { ok: true };
    case 'data': return adminData_();
    case 'lag_oppdater': return medLas_(function () { return lagOppdater_(d.id, d.endringar || {}); });
    case 'lag_ny': return medLas_(function () { return lagNy_(d.lag || {}); });
    case 'grupper_lagre': return medLas_(function () { return grupperLagre_(d.grupper || []); });
    case 'grupper_trekk': return medLas_(function () { trekkGrupper(); return adminData_(); });
    case 'kampar_lag': return medLas_(function () { lagKampar(); return adminData_(); });
    case 'kamp_lagre': return medLas_(function () { return kampLagre_(ARK.kampar, d.rad, d.hol1, d.hol2); });
    case 'sluttspel_lagre': return medLas_(function () { return sluttspelLagre_(d.rader || []); });
    case 'mongo_lagre': return medLas_(function () { return mongoLagre_(d); });
    case 'mongo_nullstill': return medLas_(mongoNullstill_);
    case 'innstillingar_lagre': return medLas_(function () { return innstillingarLagre_(d.verdiar || {}); });
  }
  return { ok: false, feil: 'Ukjend handling.' };
}

function login_(d) {
  var p = PropertiesService.getScriptProperties();
  var rettBrukar = s_(p.getProperty('ADMIN_BRUKAR'));
  var rettPassord = String(p.getProperty('ADMIN_PASSORD') || '');
  if (!rettBrukar || !rettPassord) {
    return { ok: false, feil: 'Admin er ikkje sett opp. Legg inn ADMIN_BRUKAR og ADMIN_PASSORD under Skripteigenskapar.' };
  }
  var cache = CacheService.getScriptCache();
  var forsok = Number(cache.get('login_feil') || 0);
  if (forsok >= 8) return { ok: false, feil: 'For mange feil forsøk. Vent 15 minutt og prøv igjen.' };

  if (s_(d.brukar).toLowerCase() !== rettBrukar.toLowerCase() || String(d.passord || '') !== rettPassord) {
    cache.put('login_feil', String(forsok + 1), 15 * 60);
    Utilities.sleep(600);
    return { ok: false, feil: 'Feil brukarnamn eller passord.' };
  }
  cache.remove('login_feil');
  var token = Utilities.getUuid() + Utilities.getUuid().replace(/-/g, '');
  cache.put('okt_' + token, rettBrukar, OKT_SEK);
  return { ok: true, token: token, brukar: rettBrukar, gyldigSek: OKT_SEK };
}

function sjekkOkt_(token) {
  if (!token || String(token).length < 30) return null;
  var cache = CacheService.getScriptCache();
  var brukar = cache.get('okt_' + token);
  if (brukar) cache.put('okt_' + token, brukar, OKT_SEK); // forleng ved bruk
  return brukar;
}

function adminData_() {
  var inn = innstillingar_();
  var lag = alleLag_();
  return {
    ok: true,
    lag: lag,
    grupper: hentGrupper_(),
    kampar: hentKampar_(),
    sluttspel: hentSluttspel_(),
    innstillingar: inn,
    status: offentlegStatus_(inn, lag.filter(function (l) { return l.status !== 'trekt'; })),
    arkUrl: SpreadsheetApp.getActive().getUrl()
  };
}

function lagOppdater_(id, endr) {
  var ark = ark_(ARK.pamelding);
  var k = kolonnar_(ark);
  var rad = finnRad_(ark, k, id);
  if (!rad) return { ok: false, feil: 'Fann ikkje laget.' };
  var felt = {
    lagnamn: 'Lagnamn', spelar1: 'Spelar 1', spelar2: 'Spelar 2', mobil: 'Mobil',
    epost: 'E-post', notat: 'Notat', melding: 'Melding'
  };
  Object.keys(endr).forEach(function (n) {
    if (felt[n]) ark.getRange(rad, k[felt[n]] + 1).setValue(vern_(kutt_(endr[n], 500)));
    if (n === 'status' && STATUS[endr[n]]) ark.getRange(rad, k['Status'] + 1).setValue(STATUS[endr[n]]);
    if (n === 'betalt') ark.getRange(rad, k['Betalt'] + 1).setValue(endr[n] === true || endr[n] === 'true');
  });
  tomCache_();
  return { ok: true, lag: alleLag_().filter(function (l) { return l.id === id; })[0] };
}

function lagNy_(l) {
  var f = {
    lagnamn: kutt_(l.lagnamn, 40), spelar1: kutt_(l.spelar1, 60), spelar2: kutt_(l.spelar2, 60),
    mobil: kutt_(l.mobil, 20), epost: kutt_(l.epost, 100), melding: kutt_(l.melding, 500)
  };
  if (!f.lagnamn) return { ok: false, feil: 'Laget må ha eit namn.' };
  var finst = alleLag_().some(function (x) { return x.status !== 'trekt' && x.lagnamn.toLowerCase() === f.lagnamn.toLowerCase(); });
  if (finst) return { ok: false, feil: 'Det finst alt eit lag med det namnet.' };
  leggTilLag_(f, STATUS[l.status] || STATUS.pameldt, l.betalt === true);
  tomCache_();
  return adminData_();
}

function grupperLagre_(grupper) {
  var rader = [];
  grupper.forEach(function (g) {
    (g.lag || []).forEach(function (namn) {
      if (s_(namn)) rader.push([s_(g.gruppe).toUpperCase(), s_(namn)]);
    });
  });
  skrivRader_(ARK.grupper, rader, 2);
  tomCache_();
  return adminData_();
}

function kampLagre_(arkNamn, rad, h1, h2) {
  rad = Number(rad);
  var ark = ark_(arkNamn);
  if (!rad || rad < 2 || rad > ark.getLastRow()) return { ok: false, feil: 'Fann ikkje kampen.' };
  ark.getRange(rad, 4, 1, 2).setValues([[hol_(h1), hol_(h2)]]);
  tomCache_();
  return { ok: true };
}

function sluttspelLagre_(rader) {
  var verdiar = RUNDAR.map(function (runde, i) {
    var r = rader[i] || {};
    return [runde, s_(r.lag1), s_(r.lag2), hol_(r.hol1), hol_(r.hol2)];
  });
  skrivRader_(ARK.sluttspel, verdiar, 5);
  tomCache_();
  return adminData_();
}

function innstillingarLagre_(v) {
  var ark = ark_(ARK.innstillingar);
  var rader = hentRader_(ARK.innstillingar);
  Object.keys(v).forEach(function (n) {
    if (!(n in STANDARD)) return;
    var verdi = n === 'vipps_nummer' ? s_(v[n]).replace(/[^\d]/g, '') : kutt_(v[n], 500);
    var i = -1;
    rader.forEach(function (r, j) { if (s_(r[0]) === n) i = j; });
    if (i >= 0) ark.getRange(i + 2, 2).setValue(verdi);
    else { ark.appendRow([n, verdi, '']); rader.push([n, verdi]); }
  });
  tomCache_();
  return adminData_();
}

/* ═════════════════════════ gingersummer.no/mongo ═════════════════════════
   Eiga fane «Mongo» (blir laga automatisk). Éi rad per resultat:
     g1–g15 gruppekampar, sf1/sf2/bf/f finalar, ld/ctp + spelarnummer målingar,
     ldx/ctpx konkurransen er avgjord, tb + lagnummer omspel ved heilt like lag. */

var MONGO_KOL = ['Nøkkel', 'Verdi 1', 'Verdi 2', 'Lag 1', 'Lag 2'];

function mongoData_() {
  var ut = {};
  hentRader_(ARK.mongo).forEach(function (r) {
    if (s_(r[0])) ut[s_(r[0])] = { v1: r[1], v2: r[2], lag1: r[3], lag2: r[4] };
  });
  return { ok: true, mongo: ut };
}

function mongoLagre_(d) {
  var n = s_(d.nokkel);
  var tom = d.v1 === '' || d.v1 == null;
  var v1 = Number(d.v1), v2 = Number(d.v2), l1 = Number(d.lag1), l2 = Number(d.lag2);
  var heil = function (v, min, maks) { return v === Math.floor(v) && v >= min && v <= maks; };
  var gruppe = /^g([1-9]|1[0-5])$/.test(n), finale = /^(sf[12]|bf|f)$/.test(n);
  var ld = /^ld([1-9]|1[0-2])$/.test(n), ctp = /^ctp([1-9]|1[0-2])$/.test(n);
  if (!gruppe && !finale && !ld && !ctp && !/^((ld|ctp)x|tb[1-6])$/.test(n)) return { ok: false, feil: 'Ukjent resultat.' };

  var rad = [n, v1, '', '', ''];
  if (!tom) {
    if (gruppe || finale) {
      if (d.v2 === '' || d.v2 == null) return { ok: false, feil: 'Begge lagene må ha et resultat.' };
      if (!heil(l1, 1, 6) || !heil(l2, 1, 6) || l1 === l2) return { ok: false, feil: 'Ugyldige lag.' };
      if (gruppe && !(heil(v1, 0, 3) && heil(v2, 0, 3) && v1 + v2 <= 3)) return { ok: false, feil: 'En gruppekamp er på 3 hull.' };
      if (finale && !(heil(v1, 0, 18) && heil(v2, 0, 18))) return { ok: false, feil: 'Skriv vunne hull som hele tall.' };
      if (finale && v1 === v2) return { ok: false, feil: 'Finalekamper må ha en vinner.' };
      rad = [n, v1, v2, l1, l2];
    } else if (ld && !(v1 > 0 && v1 <= 500)) return { ok: false, feil: 'Lengden må være mellom 0 og 500 meter.' };
    else if (ctp && !(v1 >= 0 && v1 <= 200)) return { ok: false, feil: 'Avstanden må være mellom 0 og 200 meter.' };
    else if (!ld && !ctp && !heil(v1, 1, 6)) return { ok: false, feil: 'Ugyldig verdi.' };
  }

  var ark = lagArk_(ARK.mongo, MONGO_KOL);
  var i = -1;
  hentRader_(ARK.mongo).forEach(function (r, j) { if (s_(r[0]) === n) i = j; });
  if (tom) { if (i >= 0) ark.deleteRow(i + 2); }
  else ark.getRange(i >= 0 ? i + 2 : ark.getLastRow() + 1, 1, 1, 5).setValues([rad]);
  SpreadsheetApp.flush();
  tomCache_();
  return mongoData_();
}

function mongoNullstill_() {
  lagArk_(ARK.mongo, MONGO_KOL);
  skrivRader_(ARK.mongo, [], 5);
  SpreadsheetApp.flush();
  tomCache_();
  return mongoData_();
}

/* ═════════════════════════ Verktøy (kan òg køyrast frå editoren) ═════════════════════════ */

/** Lagar faner, overskrifter og standard innstillingar. Trygt å køyre fleire gonger. */
function oppsett() {
  var p = lagArk_(ARK.pamelding, KOL);
  lagArk_(ARK.grupper, ['Gruppe', 'Lag']);
  lagArk_(ARK.kampar, ['Gruppe', 'Lag 1', 'Lag 2', 'Hol lag 1', 'Hol lag 2']);
  var sp = lagArk_(ARK.sluttspel, ['Runde', 'Lag 1', 'Lag 2', 'Hol lag 1', 'Hol lag 2']);
  if (sp.getLastRow() < 2) sp.getRange(2, 1, RUNDAR.length, 1).setValues(RUNDAR.map(function (r) { return [r]; }));

  var inn = lagArk_(ARK.innstillingar, ['Innstilling', 'Verdi', 'Forklaring']);
  var forklaring = {
    opnar: 'Når påmeldinga opnar (ÅÅÅÅ-MM-DDTtt:mm:ss+01:00)',
    maks_lag: 'Kor mange lag som får plass',
    pris: 'Startkontingent i kroner per lag',
    vipps_nummer: 'Mobilnummeret som tek imot Vipps (8 siffer)',
    vipps_melding: 'Tekst som blir vist ved betaling',
    kunngjering: 'Kort melding øvst på nettsida (tom = ingenting)',
    stengt: 'ja = steng påmeldinga manuelt'
  };
  var finst = hentRader_(ARK.innstillingar).map(function (r) { return s_(r[0]); });
  Object.keys(STANDARD).forEach(function (n) {
    if (finst.indexOf(n) < 0) inn.appendRow([n, String(STANDARD[n]), forklaring[n] || '']);
  });
  inn.setColumnWidth(1, 140); inn.setColumnWidth(2, 260); inn.setColumnWidth(3, 380);

  var regel = SpreadsheetApp.newDataValidation()
    .requireValueInList([STATUS.pameldt, STATUS.venteliste, STATUS.trekt], true).build();
  var k = kolonnar_(p);
  p.getRange(2, k['Status'] + 1, 300, 1).setDataValidation(regel);
  p.getRange(2, k['Betalt'] + 1, 300, 1).insertCheckboxes();
  tomCache_();
}

/** Trekkjer dei påmelde laga tilfeldig i gruppe A, B og C (fem i kvar). */
function trekkGrupper() {
  var lag = alleLag_().filter(function (l) { return l.status === 'pameldt'; }).map(function (l) { return l.lagnamn; });
  for (var i = lag.length - 1; i > 0; i--) {
    var j = Math.floor(Math.random() * (i + 1));
    var t = lag[i]; lag[i] = lag[j]; lag[j] = t;
  }
  var tal = Math.max(1, Math.ceil(lag.length / 5));
  var namn = 'ABCDEFGH';
  skrivRader_(ARK.grupper, lag.map(function (l, i) { return [namn[Math.floor(i / 5)] || namn[tal - 1], l]; }), 2);
  tomCache_();
}

/** Lagar alle gruppekampane (alle mot alle) ut frå fana Grupper. Rekkjefølgja er runde for runde. */
function lagKampar() {
  var rader = [];
  hentGrupper_().forEach(function (g) {
    rundeKampar_(g.lag).forEach(function (k) { rader.push([g.gruppe, k[0], k[1], '', '']); });
  });
  skrivRader_(ARK.kampar, rader, 5);
  tomCache_();
}

// Rundbasert oppsett (sirkelmetoden), så same lag ikkje speler fleire kampar på rad
function rundeKampar_(lag) {
  var l = lag.slice();
  if (l.length % 2) l.push(null);
  var n = l.length, ut = [];
  for (var r = 0; r < n - 1; r++) {
    for (var i = 0; i < n / 2; i++) {
      var a = l[i], b = l[n - 1 - i];
      if (a && b) ut.push([a, b]);
    }
    l.splice(1, 0, l.pop());
  }
  return ut;
}

/* ═════════════════════════ Hjelparar ═════════════════════════ */

function alleLag_() {
  var ark = SpreadsheetApp.getActive().getSheetByName(ARK.pamelding);
  if (!ark || ark.getLastRow() < 2) return [];
  var k = kolonnar_(ark);
  var g = function (r, n) { return k[n] == null ? '' : r[k[n]]; };
  return ark.getRange(2, 1, ark.getLastRow() - 1, ark.getLastColumn()).getValues()
    .filter(function (r) { return s_(g(r, 'Lagnamn')); })
    .map(function (r) {
      var st = s_(g(r, 'Status')).toLowerCase();
      var t = g(r, 'Tidspunkt');
      return {
        id: s_(g(r, 'ID')),
        tidspunkt: t instanceof Date ? t.toISOString() : s_(t),
        lagnamn: s_(g(r, 'Lagnamn')),
        spelar1: s_(g(r, 'Spelar 1')),
        spelar2: s_(g(r, 'Spelar 2')),
        mobil: s_(g(r, 'Mobil')).replace(/^'/, ''),
        epost: s_(g(r, 'E-post')),
        melding: s_(g(r, 'Melding')),
        status: st.indexOf('vent') === 0 ? 'venteliste' : st.indexOf('trekt') === 0 ? 'trekt' : 'pameldt',
        betalt: g(r, 'Betalt') === true || s_(g(r, 'Betalt')).toLowerCase() === 'true',
        notat: s_(g(r, 'Notat'))
      };
    });
}

function leggTilLag_(f, status, betalt) {
  var ark = ark_(ARK.pamelding);
  var k = kolonnar_(ark);
  var rad = new Array(ark.getLastColumn()).fill('');
  var set = function (n, v) { if (k[n] != null) rad[k[n]] = v; };
  set('ID', Utilities.getUuid().slice(0, 8));
  set('Tidspunkt', new Date());
  set('Lagnamn', vern_(f.lagnamn));
  set('Spelar 1', vern_(f.spelar1));
  set('Spelar 2', vern_(f.spelar2));
  set('Mobil', vern_(f.mobil));
  set('E-post', vern_(f.epost));
  set('Melding', vern_(f.melding || ''));
  set('Status', status);
  set('Betalt', betalt === true);
  ark.appendRow(rad);
}

function varsle_(inn, f, venteliste) {
  // E-postvarsel er slått av (skriptet ber då ikkje om tilgang til å sende e-post)
}

function betaling_(inn) {
  var nr = s_(inn.vipps_nummer).replace(/[^\d]/g, '');
  if (nr.length === 10 && nr.indexOf('47') === 0) nr = nr.slice(2);
  if (nr.length !== 8) return null;
  return {
    nummer: nr,
    lenke: 'https://qr.vipps.no/28/2/01/031/47' + nr + '?v=1',
    melding: s_(inn.vipps_melding)
  };
}

function innstillingar_() {
  var ut = {};
  Object.keys(STANDARD).forEach(function (n) { ut[n] = STANDARD[n]; });
  hentRader_(ARK.innstillingar).forEach(function (r) {
    var n = s_(r[0]);
    if (n in STANDARD && s_(r[1]) !== '') ut[n] = r[1] instanceof Date ? r[1].toISOString() : s_(r[1]);
  });
  return ut;
}

function opnar_(inn) {
  var d = new Date(inn.opnar);
  return isNaN(d.getTime()) ? new Date(STANDARD.opnar) : d;
}

function hentGrupper_() {
  var map = {}, rekkje = [];
  hentRader_(ARK.grupper).forEach(function (r) {
    var g = s_(r[0]).toUpperCase(), namn = s_(r[1]);
    if (!g || !namn) return;
    if (!map[g]) { map[g] = []; rekkje.push(g); }
    map[g].push(namn);
  });
  rekkje.sort();
  return rekkje.map(function (g) { return { gruppe: g, lag: map[g] }; });
}

function hentKampar_() {
  return hentRader_(ARK.kampar).map(function (r, i) {
    return { rad: i + 2, gruppe: s_(r[0]).toUpperCase(), lag1: s_(r[1]), lag2: s_(r[2]), hol1: r[3], hol2: r[4] };
  }).filter(function (k) { return k.lag1 || k.lag2; });
}

function hentSluttspel_() {
  var rader = hentRader_(ARK.sluttspel);
  return RUNDAR.map(function (runde, i) {
    var r = rader[i] || [];
    return { rad: i + 2, runde: s_(r[0]) || runde, lag1: s_(r[1]), lag2: s_(r[2]), hol1: r[3] == null ? '' : r[3], hol2: r[4] == null ? '' : r[4] };
  });
}

function utanRad_(k) {
  return { gruppe: k.gruppe, runde: k.runde, lag1: k.lag1, lag2: k.lag2, hol1: k.hol1, hol2: k.hol2 };
}

function hentRader_(namn) {
  var ark = SpreadsheetApp.getActive().getSheetByName(namn);
  if (!ark || ark.getLastRow() < 2) return [];
  return ark.getRange(2, 1, ark.getLastRow() - 1, Math.max(ark.getLastColumn(), 1)).getValues();
}

function skrivRader_(namn, rader, breidd) {
  var ark = ark_(namn);
  if (ark.getLastRow() > 1) ark.getRange(2, 1, ark.getLastRow() - 1, breidd).clearContent();
  if (rader.length) ark.getRange(2, 1, rader.length, breidd).setValues(rader);
}

function kolonnar_(ark) {
  var h = ark.getRange(1, 1, 1, Math.max(ark.getLastColumn(), 1)).getValues()[0];
  var k = {};
  h.forEach(function (n, i) { if (s_(n)) k[s_(n)] = i; });
  return k;
}

function finnRad_(ark, k, id) {
  if (!id || k['ID'] == null || ark.getLastRow() < 2) return 0;
  var ider = ark.getRange(2, k['ID'] + 1, ark.getLastRow() - 1, 1).getValues();
  for (var i = 0; i < ider.length; i++) if (s_(ider[i][0]) === s_(id)) return i + 2;
  return 0;
}

function ark_(namn) {
  var ark = SpreadsheetApp.getActive().getSheetByName(namn);
  if (!ark) throw new Error('Fann ikkje fana "' + namn + '". Køyr oppsett() fyrst.');
  return ark;
}

function lagArk_(namn, overskrifter) {
  var ss = SpreadsheetApp.getActive();
  var ark = ss.getSheetByName(namn) || ss.insertSheet(namn);
  var finst = ark.getLastColumn() ? ark.getRange(1, 1, 1, ark.getLastColumn()).getValues()[0].map(s_) : [];
  if (!finst.filter(String).length) {
    ark.getRange(1, 1, 1, overskrifter.length).setValues([overskrifter]);
  } else {
    // Legg til manglande kolonnar på slutten (trygt ved oppdatering)
    overskrifter.forEach(function (o) {
      if (finst.indexOf(o) < 0) { ark.getRange(1, ark.getLastColumn() + 1).setValue(o); finst.push(o); }
    });
  }
  ark.getRange(1, 1, 1, ark.getLastColumn()).setFontWeight('bold');
  ark.setFrozenRows(1);
  return ark;
}

function medLas_(fn) {
  var las = LockService.getScriptLock();
  if (!las.tryLock(15000)) return { ok: false, feil: 'Arket er opptatt. Prøv igjen.' };
  try { return fn(); } finally { las.releaseLock(); }
}

function tomCache_() { CacheService.getScriptCache().removeAll(['gs_data', 'gs_status', 'gs_mongo']); }
function hol_(v) { if (v === '' || v == null) return ''; var n = Number(v); return isNaN(n) ? '' : Math.max(0, Math.min(9, Math.round(n))); }
function ja_(v) { return /^(ja|yes|true|1)$/i.test(s_(v)); }
function s_(v) { return String(v == null ? '' : v).trim(); }
function kutt_(v, n) { return s_(v).replace(/\s+/g, ' ').slice(0, n); }
// Hindrar at tekst som byrjar med = + - @ blir tolka som formel i arket
function vern_(v) { return /^[=+\-@]/.test(v) ? "'" + v : v; }

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
