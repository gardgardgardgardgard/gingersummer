# GingerSummer – oppsett

Nettsiden er ren HTML, CSS og JavaScript uten byggesteg, så den kan ligge rett på GitHub Pages som før. Påmeldinger og resultater lagres i et Google-regneark gjennom et lite Google Apps Script. Det er gratis, og dere kan se og redigere alt direkte i regnearket.

## Struktur

```
index.html            Julecup-forsiden (nedtelling, info, format, påmelding)
resultater/           gingersummer.no/resultater – tabeller, kamper og sluttspill
sommar-2026/          Bildene fra Sommar 2026 med lysboks
assets/css|js|fonts   Stiler, skript og fonten (Archivo, lagret lokalt)
assets/brand          Logoer og maskot (fra den nye profilen)
assets/sponsors       Sponsorlogoer i ensfargede versjoner
assets/js/config.js   ← Innstillinger: URL til lagringen og når påmeldingen åpner
admin/                gingersummer.no/admin – dashboard for arrangøren (innlogging)
backend/Code.gs       Koden som skal limes inn i Google Apps Script
```

## 1. Koble til lagring (ca. 10 minutter)

1. Lag et nytt Google-regneark, for eksempel «GingerSummer Julecup 2026».
2. Gå til **Utvidelser → Apps Script**.
3. Slett det som står der, og lim inn hele innholdet i `backend/Code.gs`. Lagre.
4. Velg funksjonen **oppsett** i menyen øverst og trykk **Kjør**. Godkjenn tilgangen Google ber om. Nå får regnearket fanene *Påmeldingar*, *Grupper*, *Kampar*, *Sluttspel* og *Innstillingar*.
   Legg også inn `ADMIN_BRUKAR` og `ADMIN_PASSORD` under **Prosjektinnstillinger → Skriptegenskaper**.
5. Trykk **Implementer → Ny implementering** og velg typen **Nettapp**.
   - Kjør som: **Meg**
   - Hvem har tilgang: **Alle**
6. Trykk **Implementer** og kopier URL-en. Den slutter på `/exec`.
7. Lim URL-en inn i `assets/js/config.js`:
   ```js
   endpoint: "https://script.google.com/macros/s/....../exec",
   ```

Hvis dere endrer `Code.gs` senere, må dere velge **Implementer → Administrer implementeringer → rediger → Ny versjon**. Ellers fortsetter den gamle koden å kjøre.

Valgfritt i toppen av `Code.gs`:
Alt annet (Vipps-nummer, pris, e-postvarsel, åpningstid) stilles inn i admin eller i fanen *Innstillingar* i regnearket.

## Admin (gingersummer.no/admin)

Innloggingen bruker `ADMIN_BRUKAR` og `ADMIN_PASSORD` fra **Prosjektinnstillinger → Skriptegenskaper** i Apps Script. Passordet ligger aldri i koden på GitHub. Du forblir innlogget i 6 timer. Etter 8 feil forsøk blir innloggingen sperret i 15 minutter.

- **Oversikt:** påmeldte, ledige plasser, betalt/ikke betalt (med beløp) og venteliste.
- **Påmeldingar:** marker betalt, endre status (påmeldt, venteliste, trukket), skriv notater, rediger lag og legg til lag manuelt. Du kan også kopiere mobilnumrene til dem som ikke har betalt.
- **Turnering:** trekk eller sett opp grupper, lag kampoppsettet, legg inn resultater (lagres med en gang), fyll kvartfinalene fra tabellene og send vinnerne videre.
- **Innstillingar:** Vipps-nummer, pris, når påmeldingen åpner, antall lag, stenging, e-postvarsel og kunngjøring øverst på siden.

`admin/?demo` viser dashboardet med prøvedata uten å lagre noe.

## Vipps

Når Vipps-nummeret er lagt inn under Innstillingar, får laget opp en «Betal med Vipps»-knapp, en QR-kode og nummeret med en kopier-knapp rett etter påmelding. Lenken bruker formatet Vipps dokumenterer for personlige QR-koder, så den åpner Vipps med riktig mottaker. Vipps har ikke noe offisielt format for å fylle inn beløpet, så den som betaler skriver inn beløpet selv. Det står tydelig sammen med lagnavnet de skal skrive i meldingsfeltet.

## 2. Påmeldingen

- Skjemaet åpner automatisk **søndag 6. desember kl. 15.00**. Både nettsiden og Google-skriptet sjekker tidspunktet, så ingen kan melde på før.
- Etter 15 lag havner nye lag på **venteliste**.
- For å fjerne et lag: sett *Status* til **Trekt** i regnearket. Da blir plassen ledig igjen.
- Lagnavn og spillernavn vises på resultatsiden. Mobil og e-post vises ikke.

## 3. På turneringsdagen

1. Kjør **trekkGrupper** i Apps Script. Den fordeler de påmeldte lagene tilfeldig i gruppe A, B og C. Dere kan også fylle inn fanen *Grupper* selv.
2. Kjør **lagKampar**. Den lager alle gruppekampene (alle mot alle) i fanen *Kampar*.
3. Skriv inn hvor mange hull hvert lag vant i kolonnene *Hol lag 1* og *Hol lag 2*. Resultatsiden regner ut poeng og tabeller selv: 3 for seier og 1 for uavgjort, deretter hulldifferanse og vunne hull.
4. Fyll inn lagene i fanen *Sluttspel* når de er klare.

Resultatsiden oppdaterer seg selv hvert 4. sekund.

## Test og forhåndsvisning

- `index.html?forhandsvis` viser siden som om påmeldingen var åpen. Dette endrer bare visningen, og innsending blir fortsatt avvist før 6. desember kl. 15.00.
- `resultater/?demo` viser resultatsiden med prøvedata.
- Lokalt kan dere åpne `index.html` direkte, eller kjøre `python -m http.server 8000` i mappen og gå til http://localhost:8000.

## Privat juleturnering (gingersummer.no/mongo)

Privat side med eige design, utan kopling til GingerSummer-profilen: tabell, finaletre, longest drive og closest to pin. Filene er `mongo/index.html`, `assets/js/mongo.js`, `assets/js/mongo-logikk.js` (lag og reglar) og `assets/css/mongo.css`.

**Før sida blir publisert:** lim inn heile `backend/Code.gs` i Apps Script på nytt og velg **Implementer → Administrer implementeringer → rediger → Ny versjon**. Resultata hamnar i ei eiga fane, *Mongo*, som blir laga automatisk.

**Teste lokalt:** køyr `py -m http.server 8123 --bind 127.0.0.1` i prosjektmappa og opne `http://localhost:8123/mongo/`. Lokalt blir alt lagra berre i nettlesaren. Med `?live` bak adressa bruker sida den ekte lagringa.

**Konferansier:** trykk på knappen nedst på sida og logg inn med admin-brukaren. Før vunne hol i kvar kamp og målingane i longest drive og closest to pin. Finalane kjem øvst når alle 15 kampane er førte og begge konkurransane er avslutta.
