# CLAUDE.md – TempoVibe (Stundenerfassung K. Baumann Bau)

Hinweise für Claude und andere Entwickler, die in diesem Repo arbeiten.

## Worum es geht

TempoVibe ist eine Demo der Stundenerfassung für eine Baufirma. Es gibt drei Bereiche:

- **Mitarbeiter-App (Handy):** stempeln, Tag abschließen, Anträge.
- **Polier / Bauleitung (Handy):** Kolonne, Freigaben, Korrekturen.
- **PC / Büro:** Mitarbeiter, Disposition, Lohnbuchhaltung, Export (ZEITERF.DAT).

Außerdem gibt es eine NU-App für Nachunternehmer.

Die Demo hat **keinen Server**. Alle Daten liegen im Browser (localStorage `stundenerfassung-demo`, Startdaten in `src/domain/seed.ts`). Das echte Datenbankschema steht in `docs/datenbankschema.sql`.

## Technik

- Vite 7, React 19, React Router (HashRouter), TypeScript strict
- `npm run dev` startet den Entwicklungsserver
- `npm run build` führt `tsc -b` und `vite build` aus und muss fehlerfrei durchlaufen
- Tests siehe Abschnitt „Tests“.

## Tests

- `npm run test:klick` baut die App und spielt die wichtigsten Abläufe mit Playwright durch (`tests/klick.spec.ts`). Abgedeckt sind: Stempeln mit Tagesabschluss und Pausenabzug, Korrektur und Freigabe, Urlaub, Krankmeldung, Stunden für andere und der Export ZEITERF.DAT.
- Die Tests laufen im installierten Microsoft Edge (`channel: 'msedge'`), es wird kein Browser heruntergeladen. Der Deploy ruft sie nicht auf.
- Die Uhr steht in den Tests fest auf Mi, 25.11.2026. Die Demo-Daten sind deshalb immer gleich. Der Export wird mit `tests/klick.spec.ts-snapshots/` verglichen.
- Bei Umbauten ohne sichtbare Änderung zusätzlich den Bildvergleich laufen lassen. Die Bilder liegen außerhalb des Repos:
  - `$env:BILDER_DIR='…'; npx playwright test -c playwright.bilder.config.ts --update-snapshots` legt vorher die Basis an.
  - Danach dasselbe ohne `--update-snapshots`.
- Vor jedem Commit: `npm run build` und `npm run test:klick` grün.

## Aufbau

- `src/App.tsx`: alle Routen
- `src/domain/`: Fachlogik ohne UI
  - `store.tsx`: Zustand und Aktionen
  - `types.ts`: Datentypen
  - `zeit.ts`, `lohn.ts`: Zeit- und Lohnberechnung
  - `zuschlaege.ts`: Zuschlagsarten nach BRTV Bau mit Ausschlüssen und Info-Texten
  - `zugang.ts`: Onboarding, Einmal-Passwort und Passwortregeln
- `src/screens/ma`: Mitarbeiter
- `src/screens/polier`: Polier
- `src/screens/bau`: Bauleitung
- `src/screens/pc`: Büro
- `src/screens/nu`: Nachunternehmer

## Sprachen

- Texte laufen über `tx('Deutscher Text')`. Der deutsche Text ist der Schlüssel.
- Übersetzungen liegen in `src/i18n/{en,fr,hr,it,pl,ro}.json`. Jeder neue `tx`-Text in den Mitarbeiter- und NU-Bildschirmen braucht einen Eintrag in allen sechs Dateien.
- Polier, Bauleitung und PC bleiben deutsch.
- Längere Hilfe- und Rechtstexte stehen in `src/domain/texte/*.json`.
- Die **Datenschutztexte** sind Rechtstexte. Sie werden nur nach Freigabe durch die Geschäftsleitung oder den Datenschutzbeauftragten geändert.

## Fachliche Regeln (vom Auftraggeber festgelegt)

**Tagesabschluss im Handy.** Nach „Arbeitsende“ kommen zwei Schritte:

1. Zuschläge wählen
2. Tag prüfen, dann an den Prüfer (Polier) senden

Fahrtkosten, Verpflegung und Wegezeit trägt der Mitarbeiter nicht ein. Die Lohnbuchhaltung ermittelt sie aus den Zeiten und der Baustelle.

**Pausen (§ 4 ArbZG).**

- Bei mehr als 6 h Arbeit sind 30 Min. Pause Pflicht, bei mehr als 9 h 45 Min.
- Als gesetzliche Pause zählen nur Blöcke ab 15 Min.
- Fehlt am Ende des Tages Pause, zieht `rechneTag` in `src/domain/zeit.ts` sie automatisch von der Arbeitszeit ab, höchstens bis auf 6 h bzw. 9 h (`pauseAutoMin`).
- Raucherpausen werden mit eigenem Knopf als Pause gestempelt (`raucher: true`). Sie sind keine Arbeitszeit.

**Freigabe nach dem Vier-Augen-Prinzip.**

- Niemand gibt seinen eigenen Tag frei:
  - Den Tag eines Poliers gibt die Bauleitung frei.
  - Den Tag eines Bauleiters gibt die Oberbauleitung frei.
- Wer Zeiten nachträgt, gibt sie nicht frei. Der Mitarbeiter muss nachgetragene Zeiten bestätigen.
- Bei einem Baustellenwechsel gibt jeder Polier die Stunden seiner eigenen Baustelle frei.

**Vorarbeiter.** Es gibt keine eigene Vorarbeiter-Oberfläche.

- Am PC kann bei einer Baustelle statt eines Poliers ein Vorarbeiter als verantwortlich eingetragen werden (`polierId`), zum Beispiel bei Kleinaufträgen.
- Dann nutzt er die Polier-Oberfläche und prüft die Stunden dieser Baustelle (`appRolle` in `src/domain/sel.ts`).
- Für Lohn und Zuschläge gilt weiter seine echte Rolle `vorarbeiter`.

**Anträge.** Urlaub, Frei vom Konto und Arbeitsbefreiung gehen an die Oberbauleitung. Urlaub geht danach noch an die Geschäftsführung.

**Vergessenes Arbeitsende.** Liegt der Beginn einer offenen Schicht mehr als `SCHICHT_MAX_H` (16 h, `src/domain/zeit.ts`) zurück, zählt `rechneTag` keine Zeit mehr weiter (`endeFehlt`). Der Mitarbeiter sieht dann auf „Heute“ den Hinweis „Arbeitsende fehlt“ und meldet die Zeit als vergessen.

**Stunden für andere (Polier).** Es gibt einen Einstieg `/p/stunden`. Er führt zu den drei bestehenden Abläufen: ohne Handy mit PIN, nachtragen, Helfer und NU. Die Freigaberegeln bleiben gleich.

**PC-Seitenmuster (Vorlage: Seite „Stunden“).** Jede PC-Seite soll so aufgebaut sein, die übrigen Seiten werden nach und nach umgestellt:

- Kopf: Titel und rechts genau EIN Hauptknopf (blau). Darunter EINE Leiste (`leiste` an `PcSeite`): Reiter der Seite, Zeitraum, Filter, Suche, Zähler.
- Hinweise als Zähler-Knopf (`Zaehler`, erscheint nur bei Anzahl > 0), Erklärtexte hinter `InfoKnopf` (ⓘ), weitere Einstellungen in `Aufklapper` (alle in `src/components/Pc.tsx`).
- Tabellen mit `.ktab` (einzeilig, fester Kopf, Zahlen rechtsbündig); Klick oder Enter auf die Zeile öffnet die Einzelheiten.
- Schriftgrößen nur über `--fs-titel`, `--fs-abschnitt`, `--fs-text`, `--fs-klein`. Farbe nur für Status.
- Menü links in Gruppen (`gruppe` in `PC_NAV`), oben „Zu erledigen“ mit den Punkten der Rolle, die eine Zahl haben.
- Planungsseiten (Disposition) mit `fenster`: Die Seite scrollt nicht, nur der Planungsbereich (feste Kopfzeile und Namensspalte).

**PC-Menü.** Unterseiten wie Nachtstunden, Betriebsurlaub und Archiv sind Reiter auf der Hauptseite (`reiterVon` in `PC_NAV`, `src/components/Pc.tsx`). Die Rechte gelten weiter je Adresse.

**Disposition: Zeitstrahl (Prototyp).** Im Reiter Personal ist der Zeitstrahl die erste Ansicht (`src/screens/pc/Zeitstrahl.tsx`), „Baustellen × Tage“ die zweite.

- `Einteilung` hat optional `von`/`bis`. Ohne Uhrzeit gilt der ganze Tag (`arbeitstagZeit`), das alte „½“ steht für feste Zeiten (`HALB_ZEIT` in `zeit.ts`). Mehrere Einsätze je Tag sind erlaubt.
- Ein Einsatz mit Uhrzeit oder ein Termin ohne Baustelle kürzt einen Einsatz ohne Uhrzeit am selben Tag. Überschneidungen mit Uhrzeit zeigt die Dispo als Konflikt (`ueberschneidungen` in `sel.ts`).
- Termine (`d.termine`: Schulung, Unterweisung, Arzt/Vorsorge, Werkstatt/TÜV, Betonage, Sonstiges) sieht der Mitarbeiter in „Einteilung“ und „Woche“.
- Farben nach Art, nicht je Baustelle (Auftraggeber): Baustelle (alle gleich, blau), Krank (rot-orange; unbestätigt mit gestricheltem Rand), Urlaub / frei (grün; auch Betriebsurlaub, frei vom Konto, Arbeitsbefreiung und Termine „Arzt/Vorsorge“, die wie eine Abwesenheit gelten: volle Zeilenhöhe, Text „Arzt“, `terminIstAbwesenheit`), Fortbildung / Schule (violett; Berufsschule, Schulung, Unterweisung), Termin (grau-blau; Werkstatt, Betonage, Sonstiges), Feiertag grau. `ART_FARBE`, `abwArt`, `terminFarbArt` in `sel.ts`, Farben als CSS-Variablen `--art-*`. Jede Art steht auch als Text oder Kürzel da. Konflikte: roter Rahmen mit „!“, keine Fläche. Die Kostenstelle steht im Balken, ein Baustellenwechsel ist mit einem kleinen weißen ⇄ auf Blau am Balkenanfang markiert. Abwesenheiten inkl. Berufsschule und Betriebsurlaub über `abwesenheitAm`.
- Zeilen sind nach Kolonne gruppiert (Polier der Baustelle, auf der die Person im Zeitraum am meisten ist), „Frei im Zeitraum“ oben; Gruppen lassen sich einklappen (localStorage `stundenerfassung-dispo-zu`). Ab 15 Personen kompakte Zeilen.
- Die Zeilen des Zeitstrahls sind gespeichert (`memo`); beim Ziehen wird nur die Vorschau neu gezeichnet. Das bei Änderungen beibehalten.
- Schreiben: Geschäftsleitung, Oberbauleitung, Bauleitung nur auf eigenen Baustellen (`darfBs`). Der Polier sieht den Zeitstrahl seiner Leute nur lesend.
- Lohn, Stempeln und Export bleiben unverändert. Beim Stempeln schlägt die App die Baustelle vor, die laut Einteilung zur Uhrzeit passt.

**Krankmeldung.** Die Meldung in der App ist eine schnelle Vorab-Meldung, bestätigt wird sie erst nach einem Anruf.

- Sie steht sofort in der Disposition, aber als „unbestätigt“. Vor dem Senden setzt der Mitarbeiter einen Pflicht-Haken („Ich bin arbeitsunfähig und weiß, dass ich ab dem 4. Tag (bzw. 1. Tag) eine Krankschreibung brauche“). Eine Diagnose wird nie abgefragt.
- Danach ruft er bis 7:00 Uhr seinen direkten Vorgesetzten an (`krankAnrufBei` in `src/domain/sel.ts`, beim Senden in `anrufBei` gespeichert):
  - Mitarbeiter und Vorarbeiter → Polier der Baustelle laut Einteilung, ohne Polier (z. B. Lager) → Bauleiter
  - Polier → Bauleiter, Bauleiter und Büro → Oberbauleitung, Oberbauleitung → Geschäftsleitung
  - Ist der Vorgesetzte selbst abwesend, geht es eine Stufe höher.
- Der Vorgesetzte tippt „Gespräch geführt“ (`gespraechGefuehrt`). Erst dann ist die Meldung bestätigt (`gespraech`, mit Protokoll-Eintrag).
- Im Büro: Ist die Meldung um 9:00 Uhr des ersten Krankheitstags noch offen, wird sie als „unbestätigt seit 9:00“ markiert. Wird sie nach Arbeitsbeginn (7:00 Uhr) gesendet, steht sie als „spät gemeldet“ da. Die Uhrzeiten stehen als Konstanten in `sel.ts`.
- Meldungen ohne `anrufBei` gelten als bestätigt. Das betrifft alte Meldungen, Einträge von Hand und Folgebescheinigungen.
- „Krankschreibung ab dem 1. Tag“ (`auAbTag1`, § 5 Abs. 1 Satz 3 EFZG) gilt je Person. Ändern dürfen es nur Oberbauleitung, Geschäftsleitung und Admin. Standard ist Tag 4, beim Kind Tag 1.

**Zuschläge.** Die Zuschläge richten sich nach dem BRTV Bau. Jeder Info-Text sagt eindeutig, wann der Zuschlag bezahlt wird und wann nicht.

**Onboarding.**

- Der Mitarbeiter bekommt per Post einen Brief mit Einmal-Passwort (Format XXXX-XXXX, 14 Tage gültig).
- Bei der ersten Anmeldung muss er sofort ein eigenes Passwort festlegen.
- Danach bleibt das Handy angemeldet (in der Demo per localStorage `stundenerfassung-handy`).
- Die PIN gibt es nur noch für Mitarbeiter ohne Handy.
- In der echten App gehören Passwörter nur als Hash auf den Server.

## Wortwahl und Demo-Daten

- Sag „Lohnbuchhaltung“, nicht den Namen des Dienstleisters.
- Sag „IT“ für den IT-Dienstleister.
- Verwende in Demo-Daten keine Namen echter Personen der Firma.

## Deployment und Git

- Jeder Push auf `main` geht über GitHub Actions (`.github/workflows/deploy.yml`) automatisch auf die Testadresse. Ein Push ist also sofort für die Tester sichtbar.
- Commit und Push nur, wenn der Auftraggeber es ausdrücklich möchte.
- Vor dem Push `git pull --rebase`.
- Keine Zugangsdaten ins Repo schreiben. Das Repo ist öffentlich.
