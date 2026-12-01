// Mitarbeiter: Einteilung, Woche, Konto, Anträge, Mehr, Passwort, Geräte, Abgemeldet

import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { IHandyWeg } from '../../components/Icons';
import { Fueller, Seite, Zurueck, mehrVon } from '../../components/Rahmen';
import { Auswahl, Erledigt, Hinweis, Knopf, Weiter } from '../../components/Teile';
import { NeuesPasswort, PasswortFeld } from '../Zugang';
import { passwortPasst } from '../../domain/zugang';
import { useDaten, useIch } from '../../domain/store';
import { KRANK_ANRUF_BIS, abwesendBis, appRolle, baustelle, bsLang, bsName, einsaetzeAm, einsatzKey, einteilungAm, termineAm, terminArtText, kontoStand, krankAnrufBei, krankUnbestaetigt, krankschreibungAb, person, rechnung, stundenTag, tagVon, urlaubRest, voll } from '../../domain/sel';
import type { AntragArt, Person, TagStatus } from '../../domain/types';
import { HALB_ZEIT, arbeitstage, ausKey, feiertag, istWerktag, kw, montagDerWoche, plusTage, sollFuer, stunden, tagLang, tm, vorzeichen, werktag, wtKurz } from '../../domain/zeit';
import { anlassText } from './Extra';
import { tx } from '../../i18n';

/** Uhrzeit eines Einsatzes für die App: „07:00–12:00“ (bisheriges „½“ mit festen Zeiten) */
const einsatzZeit = (e: { von?: string; bis?: string; haelfte?: 'vm' | 'nm' }) => (e.von ? `${e.von}–${e.bis}` : e.haelfte ? HALB_ZEIT[e.haelfte].join('–') : tx('ganzer Tag'));

const STATUS: Record<TagStatus, string> = {
  offen: tx("nicht gesendet"), beim_polier: tx("beim Polier"), zurueck_polier: tx("beim Polier"), bei_bauleitung: tx("bei der Bauleitung"), freigegeben: tx('freigegeben'),
};

/** E1: Meine Einteilung – heute und morgen */
export function Einteilung() {
  const { d, ich } = useIch();
  const morgen = werktag(d.heute, 1);
  const karte = (datum: string, titel: string, ohneLeute = false) => {
    const b = einteilungAm(d, ich.id, datum);
    const es = einsaetzeAm(d, ich.id, datum);
    const mitZeit = es.length > 1 || es.some((e) => e.von || e.haelfte);
    const polier = b?.polierId ? person(d, b.polierId) : undefined;
    const bl = b ? person(d, b.bauleitungId) : undefined;
    return (
      <section aria-label={titel} className="karte pad">
        <span className="fett klein" style={{ color: 'var(--blau-dunkel)' }}>{titel} · {tagLang(datum)}</span>
        {mitZeit ? (
          <ul className="ma-einsaetze">
            {es.map((e) => {
              const x = baustelle(d, e.baustelleId);
              const pl = x?.polierId ? person(d, x.polierId) : undefined;
              return (
                <li key={einsatzKey(e)}>
                  <span className="fett tab">{einsatzZeit(e)}</span>
                  <span className="spalte">
                    <span className="titel fett" style={{ fontSize: 17, lineHeight: 1.3 }}>{bsLang(x)}</span>
                    {!ohneLeute && pl && <span className="unter">{tx("Melden bei Polier {0}", voll(pl))}</span>}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : <span className="titel fett" style={{ fontSize: 19, lineHeight: 1.3 }}>{b ? bsLang(b) : tx("Keine Einteilung")}</span>}
        {!mitZeit && !ohneLeute && polier && <span className="unter">{tx("Melden bei Polier {0}", voll(polier))}</span>}
        {!ohneLeute && bl && <span className="unter">{tx("Bauleiter {0}", voll(bl))}</span>}
        {termineAm(d, ich.id, datum).map((t) => (
          <div key={t.id} className="ma-termin">
            <span className="fett">{tx("Termin")} · {t.von}–{t.bis}</span>
            <span>{terminArtText(t.art)}{t.text ? ` · ${t.text}` : ''}{t.baustelleId ? ` · ${bsName(baustelle(d, t.baustelleId))}` : ''}</span>
          </div>
        ))}
      </section>
    );
  };
  const folge = (t: string) => einsaetzeAm(d, ich.id, t).map((e) => e.baustelleId).join('|');
  const aenderung = folge(d.heute) !== folge(morgen);
  return (
    <Seite titel={tx("Meine Einteilung")} menue="einteilung">
      <h1 className="h1 gross">{tx("Meine Einteilung")}</h1>
      {karte(d.heute, tx("Heute"))}
      {aenderung && <Hinweis farbe="orange" titel={tx("Ab morgen andere Baustelle.")}>{tx("Du bekommst bei jeder Änderung eine Nachricht.")}</Hinweis>}
      {karte(morgen, tx("Morgen"), !aenderung)}
      <Link to="/ma/woche" className="link">{tx("Ganze Woche und Kalender")}</Link>
    </Seite>
  );
}

/** E2: Meine Woche */
export function Woche() {
  const { d, ich } = useIch();
  const [versatz, setVersatz] = useState(0);
  const mo = plusTage(montagDerWoche(d.heute), versatz * 7);
  const tage = [0, 1, 2, 3, 4].map((i) => plusTage(mo, i));
  return (
    <Seite titel={tx("Meine Woche")} menue="einteilung">
      <Zurueck to="/ma/einteilung">{tx("Einteilung")}</Zurueck>
      <div className="kopfzeilen">
        <h1 className="h1">{tx("KW {0}", kw(mo))}</h1>
        <span className="unter">{tx("{0} bis {1}", tm(mo), tm(plusTage(mo, 4)))}</span>
      </div>
      <div className="zwei">
        <button type="button" className="wahl klein-w" onClick={() => setVersatz(versatz - 1)}>{tx("← Vorwoche")}</button>
        <button type="button" className="wahl klein-w" onClick={() => setVersatz(versatz + 1)}>{tx("Nächste Woche →")}</button>
      </div>
      <ul className="liste" aria-label={tx("Tage der Woche")}>
        {tage.map((t) => {
          const b = einteilungAm(d, ich.id, t);
          const es = einsaetzeAm(d, ich.id, t);
          const tms = termineAm(d, ich.id, t);
          const tag = tagVon(d, ich.id, t);
          const h = stundenTag(d, ich.id, t);
          const ft = feiertag(t);
          const weg = abwesendBis(d, ich.id, t);
          return (
            <li key={t} className="zeile" style={{ background: t === d.heute ? 'var(--blau-flaeche)' : undefined }}>
              <span className="fett" style={{ width: 44 }}>{wtKurz(t)}<br /><span className="klein" style={{ fontWeight: 400 }}>{tm(t)}</span></span>
              <span className="wachs">
                <span className="fett">{ft ?? (weg ? tx("Abwesend") : es.length > 1 ? es.map((e) => `${einsatzZeit(e).slice(0, 5)} ${baustelle(d, e.baustelleId)?.kst ?? ''}`).join(' → ') : `${bsName(b)}${es[0]?.von || es[0]?.haelfte ? ` · ${einsatzZeit(es[0])}` : ''}`)}</span>
                <span className="klein">{!ft && !weg && tms.length > 0 && <span className="klein fett">{tms.map((x) => `${tx("Termin")} ${x.von} ${terminArtText(x.art)}`).join(' · ')}<br /></span>}{ft ? tx("Feiertag") : rechnung(d, ich.id, t).endeFehlt ? tx("Arbeitsende fehlt") : tag ? tx("{0} · Soll {1} · {2}", stunden(h), stunden(sollFuer(ich, t)), STATUS[tag.status]) : t > d.heute ? tx('geplant') : '–'}</span>
              </span>
              {tag && tag.status !== 'offen' && <span className="fett tab">{vorzeichen(h - sollFuer(ich, t))}</span>}
            </li>
          );
        })}
      </ul>
      <p className="text">{tx("Feiertage gelten für Bayern. Urlaub und Betriebsurlaub stehen hier, sobald sie genehmigt sind.")}</p>
    </Seite>
  );
}

/** E3: Arbeitszeitkonto (SIKOFlex) bzw. Mehrstunden für Angestellte */
export function Konto() {
  const { d, ich } = useIch();
  const stand = kontoStand(d, ich.id);
  const bestaetigt = kontoStand(d, ich.id, true);
  const angestellt = ich.gruppe === 'angestellt';
  return (
    <Seite titel={tx("Mein Konto")} menue="konto">
      <h1 className="h1 gross">{angestellt ? tx("Meine Mehrstunden") : tx("Mein Arbeitszeitkonto")}</h1>
      <section className="karte pad" aria-label={tx("Stand")}>
        <span className="unter">{tx("Stand nach deinen gesendeten Tagen")}</span>
        <span className="zahl" style={{ fontSize: 34 }}>{stunden(stand)}</span>
        <span className="unter">{tx("davon von der Bauleitung freigegeben: {0}", stunden(bestaetigt))}</span>
      </section>
      <Link to="/ma/woche" className="link">{tx("Tage ansehen ›")}</Link>
      {!angestellt && <p className="text">{tx("Über 150 h wird ausbezahlt. Frei vom Konto geht im Sommer erst ab 100 h, im Winter (Dezember bis März) bis 50 h. Verbindlich rechnet die Lohnbuchhaltung.")}</p>}
    </Seite>
  );
}

const ANTRAG_STATUS: Record<string, string> = { offen: tx("wartet auf Oberbauleitung"), bauleitung_ok: tx("Oberbauleitung ok, liegt bei der Geschäftsleitung"), genehmigt: tx('genehmigt'), abgelehnt: tx('abgelehnt'), gemeldet: tx('gemeldet') };

/** A1: Anträge und Meldungen */
export function Antraege() {
  const { d, ich } = useIch();
  const { rest } = urlaubRest(d, ich.id);
  const meine = d.antraege.filter((x) => x.personId === ich.id).sort((x, y) => y.gestellt.localeCompare(x.gestellt));
  // Betriebsurlaub: Hinweis-Karte nur, solange die Auswahl offen ist; danach als Eintrag in der Liste
  const bu = d.betriebsurlaub;
  const buWahl = bu.wahl[ich.id];
  const buOffen = bu.bis >= d.heute && !buWahl?.gespeichert && ich.rolle !== 'nu';
  return (
    <Seite titel={tx("Anträge")} menue="antraege">
      <h1 className="h1 gross">{tx("Anträge")}</h1>
      <section className="karte pad" aria-label={tx("Urlaub")}>
        <span className="unter">{tx("Urlaub {0}", ausKey(d.heute).getFullYear())}</span>
        <span className="zahl" style={{ fontSize: 26 }}>{tx("noch {0} Tage", rest)}</span>
        <span className="unter">{tx("Konto {0}", stunden(kontoStand(d, ich.id)))}</span>
      </section>
      <div className="zwei">
        <Link to="/ma/urlaub" className="knopf blau mittel">{tx("Frei nehmen")}</Link>
        <Link to="/ma/krank" className="knopf rahmen mittel">{tx("Krank melden")}</Link>
      </div>
      {buOffen && (
        <Link to="/ma/betriebsurlaub" className="hinweis orange block-link">
          <strong>{tx("Betriebsurlaub {0}–{1}:", tm(bu.von), tm(bu.bis))}</strong> {' '}{tx("Bitte triff deine Auswahl ›")}</Link>
      )}
      <h2 className="h2">{tx("Meine Anträge")}</h2>
      <ul className="liste">
        {buWahl?.gespeichert && (
          <li className="zeile">
            <span className="wachs">
              <span className="fett">{tx("Betriebsurlaub")} {tm(bu.von)}–{tm(bu.bis)}</span>
              <span className="klein">{tx("Auswahl gespeichert am {0}", tm(buWahl.gespeichert.slice(0, 10)))}</span>
              <Link className="link" to="/ma/betriebsurlaub">{tx("Ansehen oder ändern ›")}</Link>
            </span>
          </li>
        )}
        {meine.map((x) => (
          <li key={x.id} className="zeile">
            <span className="wachs">
              <span className="fett">{x.art === 'urlaub' ? tx("Urlaub") : x.art === 'konto' ? tx("Frei vom Konto") : x.art === 'arbeitsbefreiung' ? tx("Arbeitsbefreiung ({0})", anlassText(x.anlass)) : x.art === 'betriebsurlaub' ? tx("Betriebsurlaub") : x.wer === 'kind' ? tx("Kind krank") : tx("Krank")} {tm(x.von)}{x.bis !== x.von ? `–${tm(x.bis)}` : ''}</span>
              <span className="klein">{x.art === 'konto' ? stunden(x.stunden ?? 0) : tx("{0} Tage", x.tage)} · {ANTRAG_STATUS[x.status]}</span>
              {x.ablehnGrund && <span className="klein">„{x.ablehnGrund}“</span>}
              {x.art === 'arbeitsbefreiung' && x.nachweis === 'fehlt' && <Link className="link" to={`/ma/nachweis/${x.id}`}>{tx("Nachweis fehlt: nachreichen ›")}</Link>}
              {x.art === 'arbeitsbefreiung' && x.nachweis === 'hochgeladen' && <span className="klein">{tx("Nachweis wird geprüft")}</span>}
              {krankUnbestaetigt(x) && x.bis >= d.heute && <>
                <span className="warn" style={{ fontSize: 14 }}>{tx("Noch nicht bestätigt: Ruf bitte {0} an.", voll(person(d, x.anrufBei!)))}</span>
                <AnrufKnopf p={person(d, x.anrufBei!)} />
              </>}
              {x.art === 'krank' && x.gespraech && x.bis >= d.heute && <span className="klein">{tx("Bestätigt nach Gespräch mit {0}", voll(person(d, x.gespraech.von)))}</span>}
              {x.art === 'krank' && x.status === 'gemeldet' && x.bis >= d.heute && !x.rueckmeldung && <Link className="link" to={`/ma/krank/${x.id}`}>{tx("Wie geht es weiter? Bitte antworten ›")}</Link>}
            </span>
          </li>
        ))}
        {meine.length === 0 && <li className="zeile klein">{tx("Noch keine Anträge.")}</li>}
      </ul>
    </Seite>
  );
}

/** Art beim Frei nehmen: Urlaub, vom Konto oder Arbeitsbefreiung (eigener Ablauf) */
export function FreiArt({ wert, setWert }: { wert: 'urlaub' | 'konto' | 'arbeitsbefreiung'; setWert?: (w: 'urlaub' | 'konto') => void }) {
  const nav = useNavigate();
  return <Auswahl label={tx("Art")} spalten={3} klein optionen={[{ wert: 'urlaub' as const, text: tx("Urlaub") }, { wert: 'konto' as const, text: tx("Vom Konto") }, { wert: 'arbeitsbefreiung' as const, text: tx("Arbeitsbefreiung") }]} wert={wert}
    setWert={(w) => { if (w === 'arbeitsbefreiung') nav('/ma/arbeitsbefreiung', { replace: true }); else if (setWert) setWert(w); else nav(`/ma/urlaub?art=${w}`, { replace: true }); }} />;
}

/** A2: Frei nehmen – Urlaub oder Frei vom Konto (Arbeitsbefreiung über die Auswahl) */
export function Urlaub() {
  const { d, ich, a } = useIch();
  const nav = useNavigate();
  const [such] = useSearchParams();
  const [art, setArt] = useState<AntragArt>(such.get('art') === 'konto' ? 'konto' : 'urlaub');
  const [von, setVon] = useState(werktag(d.heute, 10));
  const [bis, setBis] = useState(werktag(d.heute, 14));
  const tage = bis >= von ? arbeitstage(von, bis) : 0;
  const { rest } = urlaubRest(d, ich.id);
  const konto = kontoStand(d, ich.id);
  let h = 0;
  for (let k = von; k <= bis; k = plusTage(k, 1)) h += sollFuer(ich, k);
  const winter = [12, 1, 2, 3].includes(ausKey(von).getMonth() + 1);
  const kontoProblem = art === 'konto' && (winter ? konto - h < -50 : konto < 100);
  const bl = einteilungAm(d, ich.id, von);
  return (
    <Seite titel={tx("Frei nehmen")} menue="antraege">
      <Zurueck to="/ma/antraege">{tx("Anträge")}</Zurueck>
      <h1 className="h1">{tx("Frei nehmen")}</h1>
      <FreiArt wert={art === 'konto' ? 'konto' : 'urlaub'} setWert={setArt} />
      <div className="zwei">
        <div className="feld"><label htmlFor="von">{tx("Von")}</label><input id="von" className="eingabe" type="date" value={von} onChange={(e) => setVon(e.target.value)} /></div>
        <div className="feld"><label htmlFor="bis">{tx("Bis")}</label><input id="bis" className="eingabe" type="date" value={bis} min={von} onChange={(e) => setBis(e.target.value)} /></div>
      </div>
      <section className="karte pad" aria-label={tx("Ergebnis")}>
        <span className="zahl" style={{ fontSize: 22 }}>{art === 'urlaub' ? tx("{0} Urlaubstage", tage) : tx("{0} vom Konto", stunden(h))}</span>
        <span className="unter">{art === 'urlaub' ? tx("Danach noch {0} Tage frei. Wochenenden und Feiertage zählen nicht.", rest - tage) : tx("Konto jetzt {0}, danach {1}.", stunden(konto), stunden(konto - h))}</span>
      </section>
      {art === 'urlaub' && tage > rest && <Hinweis farbe="orange">{tx("Du hast nur noch {0} Urlaubstage.", rest)}</Hinweis>}
      {kontoProblem && <Hinweis farbe="orange">{winter ? tx("Im Winter geht Frei vom Konto nur bis −50 h.") : tx("Im Sommer geht Frei vom Konto erst ab 100 h auf dem Konto.")} {' '}{tx("Die Oberbauleitung entscheidet trotzdem.")}</Hinweis>}
      <p className="text">{art === 'urlaub' ? tx("Geht zuerst an die Oberbauleitung ({0}), danach an die Geschäftsleitung.", voll(person(d, d.oberbauleitungId))) : tx("Entscheidet die Oberbauleitung ({0}).", voll(person(d, d.oberbauleitungId)))} {bl ? tx("Bauleiter {0} sieht den Antrag.", voll(person(d, bl.bauleitungId))) : ''}</p>
      <Fueller />
      <Knopf gesperrt={tage === 0} onClick={() => { a.antragStellen({ art, von, bis, tage, stunden: art === 'konto' ? h : undefined }); nav('/ma/antraege'); }}>{tx("Antrag senden")}</Knopf>
    </Seite>
  );
}

/** Anruf-Knopf zum Vorgesetzten (tel:-Link auf die hinterlegte Nummer) */
export function AnrufKnopf({ p }: { p: Person }) {
  if (!p.handy) return <span className="klein">{tx("Für {0} ist keine Nummer hinterlegt. Bitte ruf trotzdem an.", voll(p))}</span>;
  return <a className="knopf gruen" href={`tel:${p.handy.replace(/[^\d+]/g, '')}`}>{tx("{0} anrufen", voll(p))} · {p.handy}</a>;
}

/** A3: Krank melden – schnelle Vorab-Meldung, bestätigt erst nach dem Anruf beim direkten Vorgesetzten */
export function Krank() {
  const { d, ich, a } = useIch();
  const [wer, setWer] = useState<'ich' | 'kind'>('ich');
  const [seit, setSeit] = useState(d.heute);
  const [bis, setBis] = useState(werktag(d.heute, 2));
  const [ok, setOk] = useState(false);
  const [gesendet, setGesendet] = useState(false);
  const ab = krankschreibungAb(ich, wer);
  const chef = (() => { const id = krankAnrufBei(d, ich.id, seit > d.heute ? seit : d.heute); return id ? person(d, id) : undefined; })();
  const vorSieben = (() => { const j = new Date(); return seit > d.heute || `${String(j.getHours()).padStart(2, '0')}:${String(j.getMinutes()).padStart(2, '0')}` < KRANK_ANRUF_BIS; })();
  if (gesendet) {
    return (
      <Seite titel={tx("Krankmeldung gesendet")} menue="antraege">
        <Erledigt titel={tx("Krankmeldung gesendet")} />
        {chef && <>
          <Hinweis role="alert" farbe="orange" titel={vorSieben ? tx("Ruf bitte bis {0} Uhr {1} an.", KRANK_ANRUF_BIS, voll(chef)) : tx("Ruf bitte sofort {0} an.", voll(chef))}>{tx("Erst nach dem Gespräch ist deine Krankmeldung bestätigt.")}</Hinweis>
          <AnrufKnopf p={chef} />
        </>}
        <Fueller />
        <Link to="/ma/antraege" className="knopf rahmen">{tx("Zu den Anträgen")}</Link>
      </Seite>
    );
  }
  return (
    <Seite titel={tx("Krank melden")} menue="antraege">
      <Zurueck to="/ma/antraege">{tx("Anträge")}</Zurueck>
      <h1 className="h1">{tx("Krank melden")}</h1>
      <Auswahl label={tx("Wer ist krank?")} optionen={[{ wert: 'ich' as const, text: tx("Ich") }, { wert: 'kind' as const, text: tx("Mein Kind") }]} wert={wer} setWert={(w) => { setWer(w); setOk(false); }} />
      <div className="zwei">
        <div className="feld"><label htmlFor="seit">{tx("Seit")}</label><input id="seit" className="eingabe" type="date" value={seit} onChange={(e) => setSeit(e.target.value)} /></div>
        <div className="feld"><label htmlFor="kbis">{tx("Voraussichtlich bis")}</label><input id="kbis" className="eingabe" type="date" value={bis} min={seit} onChange={(e) => setBis(e.target.value)} /></div>
      </div>
      <section className="karte pad" aria-label={tx("Krankschreibung")}>
        <span className="fett" style={{ fontSize: 16 }}>{wer === 'kind' ? tx("Bescheinigung ab dem 1. Tag") : ab === 1 ? tx("Du brauchst ab heute eine Krankschreibung") : tx("Krankschreibung ab dem 4. Tag")}</span>
        <span className="unter">{tx("Wenn du eine hast, trag die Daten später hier ein. Die Lohnbuchhaltung ruft sie dann bei der Krankenkasse ab.")}</span>
      </section>
      {chef && <Hinweis>{tx("Nach dem Senden rufst du bis {0} Uhr {1} an. Erst nach dem Gespräch ist die Krankmeldung bestätigt.", KRANK_ANRUF_BIS, voll(chef))}</Hinweis>}
      <p className="text">{tx("Dein Vorgesetzter erfährt, dass du krank gemeldet bist und bis wann, aber nicht warum. Kollegen sehen nur „abwesend bis {0}“.", tm(bis))}</p>
      <label className="check" style={{ fontSize: 16 }}><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} /> {' '}
        {wer === 'kind' ? tx("Mein Kind ist krank, und ich weiß, dass ich ab dem 1. Tag eine Bescheinigung vom Arzt brauche.") : tx("Ich bin arbeitsunfähig und weiß, dass ich ab dem {0}. Tag eine Krankschreibung brauche.", ab)}
      </label>
      <Fueller />
      <Knopf gesperrt={!ok || bis < seit} onClick={() => { a.antragStellen({ art: 'krank', wer, von: seit, bis, tage: bis >= seit ? arbeitstage(seit, bis) : 1 }); setGesendet(true); }}>{tx("Krankmeldung senden")}</Knopf>
    </Seite>
  );
}

/** S1: Mehr */
export function Mehr() {
  const { abmelden } = useDaten();
  const nav = useNavigate();
  // Nur, was nicht schon auf Heute, Einteilung oder Anträge steht
  const gruppen = [
    { titel: tx("Auf der Baustelle"), punkte: [{ text: tx("Ausweis eines Kollegen eintragen"), to: '/ma/ausweis' }] },
    { titel: tx("Hilfe"), punkte: HILFE_PUNKTE() },
    { titel: tx("Sicherheit"), punkte: [{ text: tx("Passwort ändern"), to: '/ma/pin' }, { text: tx("Meine Geräte"), to: '/ma/geraete' }] },
  ];
  return (
    <Seite titel={tx("Mehr")} menue="mehr">
      <h1 className="h1 gross">{tx("Mehr")}</h1>
      <MehrListe gruppen={gruppen} />
      <Demo abmelden={() => { abmelden(); nav('/'); }} />
    </Seite>
  );
}

/** Hilfe (mit Fragen und Einführung) und Datenschutz – in allen Apps gleich */
export const HILFE_PUNKTE = () => [{ text: tx("Hilfe"), to: '/hilfe' }, { text: tx("Datenschutz"), to: '/datenschutz' }];

export function MehrListe({ gruppen }: { gruppen: { titel: string; punkte: { text: string; to: string; zusatz?: string }[] }[] }) {
  return (
    <>
      {gruppen.map((g) => (
        <section key={g.titel} aria-label={g.titel} className="spalte">
          <h2 className="h2">{g.titel}</h2>
          <ul className="liste">
            {g.punkte.map((p) => (
              <li key={p.text}>
                <Link to={p.to} className="zeile" style={{ minHeight: 52 }}>
                  <span style={{ flexGrow: 1, fontSize: 17 }}>{p.text}</span>
                  {p.zusatz && <span className="klein">{p.zusatz}</span>}
                  <Weiter />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

/** Demo-Bereich unter „Mehr“: Standort simulieren, Person wechseln */
export function Demo({ abmelden }: { abmelden: () => void }) {
  const { d, ich, a, abmelden: ganzAbmelden } = useIch();
  const nav = useNavigate();
  const [frage, setFrage] = useState(false);
  return (<>
    {!frage
      ? <Knopf farbe="rahmen" klasse="mittel" onClick={() => setFrage(true)}>{tx("Auf diesem Handy abmelden")}</Knopf>
      : <div className="hinweis orange" role="alertdialog" aria-label={tx("Abmelden")}>
          <span>{tx("Danach musst du dich mit Benutzername und Passwort neu anmelden.")}</span>
          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            <Knopf farbe="rahmen" klasse="mittel" onClick={() => setFrage(false)}>{tx("Abbrechen")}</Knopf>
            <Knopf klasse="mittel" onClick={() => { nav('/sperre'); ganzAbmelden(); }}>{tx("Abmelden")}</Knopf>
          </div>
        </div>}
    <section aria-label={tx("Demo")} className="karte pad" style={{ borderStyle: 'dashed' }}>
      <span className="fett">{tx("Nur in der Demo")}</span>
      {ich.gruppe === 'gewerblich' && (
        <>
          <span className="unter">{tx("Nächster Standortvergleich beim Stempeln:")}</span>
          <Auswahl label={tx("Standort simulieren")} klein optionen={[{ wert: 'passt' as const, text: tx('passt') }, { wert: 'weicht_ab' as const, text: tx("weicht ab") }]} wert={d.demoStandort === 'ohne' ? 'passt' : d.demoStandort} setWert={a.setDemoStandort} />
        </>
      )}
      <Knopf farbe="rahmen" klasse="mittel" onClick={abmelden}>{tx("Andere Person wählen")}</Knopf>
    </section>
  </>);
}

/** S2: Passwort ändern (bisheriges Passwort, dann neues zweimal) */
export function Pin() {
  const { d, ich, a } = useIch();
  const [alt, setAlt] = useState('');
  const [altOk, setAltOk] = useState(false);
  const [fehler, setFehler] = useState('');
  const [fertig, setFertig] = useState(false);
  if (fertig) {
    return (
      <Seite titel={tx("Passwort geändert")} menue="mehr">
        <Fueller />
        <Erledigt titel={tx("Passwort geändert")}><p className="text" style={{ textAlign: 'center' }}>{tx("Dieses Handy bleibt angemeldet. Das neue Passwort brauchst du auf einem neuen Handy oder nach dem Abmelden.")}</p></Erledigt>
        <Fueller />
        <Link to={mehrVon(appRolle(d, ich))} className="knopf blau">{tx("Fertig")}</Link>
      </Seite>
    );
  }
  return (
    <Seite titel={tx("Passwort ändern")} menue="mehr">
      <Zurueck to={mehrVon(appRolle(d, ich))}>{tx("Mehr")}</Zurueck>
      <h1 className="h1">{tx("Passwort ändern")}</h1>
      {!altOk ? <>
        <PasswortFeld id="alt" label={tx("Dein bisheriges Passwort")} wert={alt} setWert={(x) => { setAlt(x); setFehler(''); }} auto="current-password" />
        {fehler && <Hinweis role="alert" farbe="rot">{fehler}</Hinweis>}
        <Fueller />
        <Knopf gesperrt={!alt} onClick={() => (passwortPasst(ich, alt) ? setAltOk(true) : setFehler(tx("Das Passwort stimmt nicht.")))}>{tx("Weiter")}</Knopf>
        <span className="klein">{tx("Passwort vergessen? Die Lohnbuchhaltung schickt dir einen neuen Brief mit Einmal-Passwort.")}</span>
      </> : (
        <NeuesPasswort verboten={[alt, ich.persNr]} knopf={tx("Passwort speichern")} fertig={(pw) => { a.passwortSetzen(ich.id, pw, 'Passwort geändert'); setFertig(true); }} />
      )}
    </Seite>
  );
}

/** S3: Meine Geräte – altes Handy abmelden */
export function Geraete() {
  const { d, ich, a } = useIch();
  const nav = useNavigate();
  const meine = d.geraete.filter((g) => g.personId === ich.id);
  const dieses = meine.find((g) => g.diesesHandy);
  const andere = meine.filter((g) => !g.diesesHandy);
  return (
    <Seite titel={tx("Meine Geräte")} menue="mehr">
      <Zurueck to={mehrVon(appRolle(d, ich))}>{tx("Mehr")}</Zurueck>
      <h1 className="h1">{tx("Meine Geräte")}</h1>
      {dieses && (
        <section aria-label={tx("Dieses Handy")} className="karte pad aktiv-rand">
          <span className="fett klein" style={{ color: 'var(--blau-dunkel)' }}>{tx("Dieses Handy")}</span>
          <span className="fett" style={{ fontSize: 17 }}>{dieses.name}</span>
          <span className="unter">{tx("Angemeldet seit {0}", tm(dieses.seit))}</span>
        </section>
      )}
      {andere.map((g) => (
        <section key={g.id} aria-label={g.name} className="karte pad">
          <span className="fett" style={{ fontSize: 17 }}>{g.name}</span>
          <span className="unter">{tx("Zuletzt benutzt am {0}", tm(g.zuletzt))}</span>
          {g.aktiv ? (
            <Knopf farbe="rahmen-rot" klasse="mittel" onClick={() => a.geraetAbmelden(g.id)}>{tx("Dieses Gerät abmelden")}</Knopf>
          ) : (
            <Hinweis role="status" style={{ fontSize: 15 }} farbe="gruen" titel={tx("Abgemeldet.")}>{tx("Es kann nichts mehr senden. Was dort noch nicht gesendet war, trägt dein Polier nach.")}</Hinweis>
          )}
        </section>
      ))}
      <p className="text">{tx("Handy verloren, verkauft oder getauscht? Melde das alte Gerät hier ab. Ohne App-Zugang hilft dir die Lohnbuchhaltung.")}</p>
      {dieses && (
        <button type="button" className="link" onClick={() => { a.geraetAbmelden(dieses.id); nav('/abgemeldet'); }}>{tx("Demo: so sieht ein abgemeldetes Handy aus")}</button>
      )}
    </Seite>
  );
}

/** S4: Dieses Handy ist abgemeldet (ohne Menü) */
export function Abgemeldet() {
  const { d, ich, abmelden } = useDaten();
  const nav = useNavigate();
  const b = ich ? einteilungAm(d, ich.id, d.heute) : undefined;
  const polier = b?.polierId ? person(d, b.polierId) : undefined;
  return (
    <Seite titel={tx("Abgemeldet")} ohneMenue>
      <Fueller />
      <span className="gross-kreis" style={{ background: 'var(--linie)', color: 'var(--text-2)' }} aria-hidden="true"><IHandyWeg /></span>
      <h1 className="h1" style={{ textAlign: 'center' }}>{tx("Dieses Handy ist abgemeldet")}</h1>
      <p role="status" className="text mitte" style={{ fontSize: 17, textAlign: 'center' }}>{tx("Es wurde von dir oder von der Lohnbuchhaltung abgemeldet. Von hier kann nichts mehr gesendet werden.")}</p>
      <section aria-label={tx("Was jetzt?")} className="karte pad" style={{ fontSize: 16, lineHeight: 1.4 }}>
        <span><strong>{tx("Nicht gesendete Zeiten")}</strong> {' '}{tx("von diesem Handy trägt {0} nach.", polier ? tx("dein Polier {0}", voll(polier)) : tx("dein Polier"))}</span>
        <span><strong>{tx("Neues Handy?")}</strong> {' '}{tx("Melde dich dort mit Benutzername und Passwort an. Passwort vergessen? Die Lohnbuchhaltung schickt dir einen neuen Brief.")}</span>
      </section>
      <Fueller />
      <Knopf onClick={() => { abmelden(); nav('/sperre'); }}>{tx("Neu anmelden")}</Knopf>
    </Seite>
  );
}

/** Kleine Hilfe, die von anderen Rollen genutzt wird */
export function tageDerWoche(heute: string) {
  const mo = montagDerWoche(heute);
  return [0, 1, 2, 3, 4].map((i) => plusTage(mo, i)).filter(istWerktag);
}
export { rechnung };
