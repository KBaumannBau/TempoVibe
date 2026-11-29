// Krankmeldungen, die der direkte Vorgesetzte nach dem Anruf bestätigt („Gespräch geführt“).
// Polier, Bauleitung und PC bleiben deutsch.

import { useState } from 'react';
import { useDaten } from '../domain/store';
import { KRANK_PRUEFEN_AB, krankAnrufBei, krankAnrufeFuer, krankSpaet, krankUeberfaellig, nameKomma, person, voll } from '../domain/sel';
import type { Antrag, Daten, Person, Rolle } from '../domain/types';
import { tm, uhr } from '../domain/zeit';
import { Pill, Pk } from './Pc';

const telLink = (n: string) => `tel:${n.replace(/[^\d+]/g, '')}`;

function zeile(d: Daten, x: Antrag) {
  const gemeldet = x.gestellt.slice(0, 10) === d.heute ? `heute ${uhr(x.gestellt)}` : `${tm(x.gestellt.slice(0, 10))} ${uhr(x.gestellt)}`;
  return `gemeldet ${gemeldet} · abwesend ${tm(x.von)}–${tm(x.bis)}`;
}

/** Handy (Polier, Bauleitung): Krankmeldungen, die auf „Gespräch geführt“ warten */
export function KrankAnrufe() {
  const { d, ich, a } = useDaten();
  if (!ich) return null;
  const liste = krankAnrufeFuer(d, ich.id);
  if (!liste.length) return null;
  return (
    <section className="karte pad" aria-label="Krankmeldungen bestätigen" style={{ borderColor: 'var(--orange)' }}>
      <span className="fett" style={{ fontSize: 17 }}>{liste.length === 1 ? 'Krankmeldung bestätigen' : `${liste.length} Krankmeldungen bestätigen`}</span>
      <span className="unter">Erst nach eurem Telefonat gilt die Meldung als bestätigt. Keine Diagnose erfragen oder notieren.</span>
      <ul className="liste">
        {liste.map((x) => {
          const p = person(d, x.personId);
          return (
            <li key={x.id} className="zeile" style={{ flexWrap: 'wrap', gap: 8 }}>
              <span className="wachs">
                <span className="name">{voll(p)}{x.wer === 'kind' ? ' (Kind krank)' : ''}</span>
                <span className="klein">{zeile(d, x)}</span>
                {krankSpaet(x) && <span className="warn" style={{ fontSize: 14 }}>spät gemeldet (nach Arbeitsbeginn)</span>}
                {krankUeberfaellig(d, x) && <span className="warn" style={{ fontSize: 14 }}>unbestätigt seit {KRANK_PRUEFEN_AB} Uhr</span>}
              </span>
              <span style={{ display: 'flex', gap: 8 }}>
                {p.handy && <a className="knopf rahmen mittel" href={telLink(p.handy)}>Anrufen</a>}
                <button type="button" className="knopf blau mittel" onClick={() => a.gespraechGefuehrt(x.id)}>Gespräch geführt</button>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Wer „Krankschreibung ab dem 1. Tag“ ändern darf */
export const darfAuTag1 = (rolle?: Rolle) => rolle === 'oberbauleitung' || rolle === 'gl' || rolle === 'admin';

/** Schalter je Person (PC › Mitarbeiter). Andere Rollen sehen ihn nur. */
export function AuTag1Schalter({ p }: { p: Person }) {
  const { d, ich, a } = useDaten();
  const darf = darfAuTag1(ich?.rolle);
  const chef = krankAnrufBei(d, p.id, d.heute);
  return (
    <div className="pc-feld">
      <label className="check"><input type="checkbox" checked={!!p.auAbTag1} disabled={!darf} onChange={(e) => a.personAendern(p.id, { auAbTag1: e.target.checked || undefined })} /> Krankschreibung ab dem 1. Krankheitstag verlangen</label>
      <span className="klein">Gesetzlich erlaubt (§ 5 Abs. 1 Satz 3 EFZG), gedacht für Einzelfälle. Die App sagt dann bei der Krankmeldung „Du brauchst ab heute eine Krankschreibung“, und der Nachweis fehlt schon ab Tag 1. {darf ? '' : 'Ändern dürfen nur Oberbauleitung, Geschäftsleitung und Administrator.'}</span>
      <span className="klein">Krankmeldung an: {chef ? voll(person(d, chef)) : '–'} (direkter Vorgesetzter heute)</span>
    </div>
  );
}

/** Liste für die Oberbauleitung: wer muss ab Tag 1 eine Krankschreibung bringen */
export function AuTag1Liste() {
  const { d, a } = useDaten();
  const [neu, setNeu] = useState('');
  const mit = d.personen.filter((p) => p.auAbTag1);
  const ohne = d.personen.filter((p) => !p.auAbTag1 && !['nu', 'gl', 'admin'].includes(p.rolle)).sort((x, y) => nameKomma(x).localeCompare(nameKomma(y)));
  return (
    <section className="pc-karte">
      <h2>Krankschreibung ab dem 1. Tag</h2>
      <span className="klein">Für einzelne Mitarbeiter (§ 5 Abs. 1 Satz 3 EFZG). Alle anderen brauchen die Krankschreibung wie üblich ab dem 4. Tag.</span>
      <div className="pk-reihe">
        {mit.length ? mit.map((p) => <span key={p.id} className="pill">{voll(p)} <button type="button" className="link" aria-label={`${voll(p)}: Krankschreibung ab Tag 1 aufheben`} onClick={() => a.personAendern(p.id, { auAbTag1: undefined })}>×</button></span>) : <span className="klein">niemand</span>}
      </div>
      <div className="pk-reihe">
        <select className="pc-in" aria-label="Mitarbeiter" value={neu} onChange={(e) => setNeu(e.target.value)}><option value="">– Mitarbeiter wählen –</option>{ohne.map((p) => <option key={p.id} value={p.id}>{nameKomma(p)}</option>)}</select>
        <Pk gesperrt={!neu} onClick={() => { a.personAendern(neu, { auAbTag1: true }); setNeu(''); }}>Ab Tag 1 verlangen</Pk>
      </div>
    </section>
  );
}

/** PC (Leitung, Polier und Bauleiter am PC): dieselbe Liste als Karte */
export function KrankAnrufePc() {
  const { d, ich, a } = useDaten();
  if (!ich) return null;
  const liste = krankAnrufeFuer(d, ich.id);
  if (!liste.length) return null;
  return (
    <section className="pc-karte" aria-label="Krankmeldungen bestätigen" style={{ borderColor: 'var(--orange)' }}>
      <h2>Krankmeldungen bestätigen ({liste.length})</h2>
      <span className="klein">Der Mitarbeiter ruft dich an, du bist sein direkter Vorgesetzter. Erst mit „Gespräch geführt“ ist die Meldung bestätigt. Keine Diagnose erfragen oder notieren.</span>
      <div className="tab-wrap"><table className="tabelle"><tbody>
        {liste.map((x) => {
          const p = person(d, x.personId);
          return (
            <tr key={x.id}>
              <td><strong>{voll(p)}</strong>{x.wer === 'kind' ? ' (Kind krank)' : ''}<br /><span className="klein">{zeile(d, x)}</span></td>
              <td>{krankSpaet(x) && <Pill farbe="orange">spät gemeldet</Pill>} {krankUeberfaellig(d, x) && <Pill farbe="rot">unbestätigt seit {KRANK_PRUEFEN_AB}</Pill>}</td>
              <td>{p.handy ? <a className="link" href={telLink(p.handy)}>{p.handy}</a> : <span className="klein">keine Nummer</span>}</td>
              <td><Pk klein farbe="blau" onClick={() => a.gespraechGefuehrt(x.id)}>Gespräch geführt</Pk></td>
            </tr>
          );
        })}
      </tbody></table></div>
    </section>
  );
}
