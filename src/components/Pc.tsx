// Rahmen der PC-Ansichten: Navigation links je Rolle, Inhalt rechts (Entwurf V1)

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useDaten } from '../domain/store';
import { appRolle, krankUnbestaetigt, tageBeiBauleitung, tageBeimPolier, voll } from '../domain/sel';
import type { Daten, Person, Rolle } from '../domain/types';
import { Logo } from './Logo';

/** reiterVon: kein eigener Menüpunkt, sondern Reiter auf der Seite des Hauptpunkts (Rechte gelten weiter je Adresse) */
interface NavPunkt { to: string; text: string; unter?: boolean; rollen: Rolle[]; zahl?: (d: Daten, ich: Person) => number; reiterVon?: string; reiterText?: string; gruppe?: NavGruppe }
/** Überschriften im Menü. Punkte ohne Gruppe (Übersicht, Freigaben der Rolle) stehen oben. */
type NavGruppe = 'Lohn' | 'Personal' | 'Baustellen' | 'Auswertung';
const NAV_GRUPPEN: NavGruppe[] = ['Lohn', 'Personal', 'Baustellen', 'Auswertung'];

const BUERO: Rolle[] = ['buero', 'gl'];
const LEITUNG: Rolle[] = ['buero', 'gl', 'oberbauleitung', 'einkauf'];

export const PC_NAV: NavPunkt[] = [
  { to: '/pc/gl', text: 'Übersicht Geschäftsleitung', rollen: ['gl'], zahl: (d) => d.antraege.filter((a) => a.status === 'bauleitung_ok').length },
  { to: '/pc/admin', text: 'Benutzer und Rollen', rollen: ['admin'] },
  { to: '/pc/polier', text: 'Übersicht', rollen: ['polier'] },
  { to: '/pc/polier/freigabe', text: 'Freigabe', rollen: ['polier'], zahl: (d, i) => tageBeimPolier(d, i.id).reduce((s, g) => s + g.tage.length, 0) },
  { to: '/pc/polier/einteilung', text: 'Einteilung', rollen: ['polier'] },
  { to: '/pc/polier/helfer', text: 'Helfer und NU', rollen: ['polier'] },
  { to: '/pc/bl', text: 'Übersicht', rollen: ['bauleitung'] },
  { to: '/pc/bl/freigabe', text: 'Freigabe', rollen: ['bauleitung'], zahl: (d, i) => tageBeiBauleitung(d, i.id).reduce((s, g) => s + g.tage.length, 0) },
  { to: '/pc/bl/gegenzeichnen', text: 'Gegenzeichnen', rollen: ['bauleitung'], zahl: (d) => d.helfer.filter((h) => !h.gegengezeichnet).length },
  { to: '/pc/bl/widersprueche', text: 'Widersprüche', rollen: ['bauleitung'], zahl: (d) => d.tage.reduce((s, t) => s + t.korrekturen.filter((k) => k.antwort === 'widerspruch' && !k.entscheidung).length, 0) },
  { to: '/pc/bl/antraege', text: 'Urlaub und Anträge', rollen: ['bauleitung'], zahl: (d) => d.antraege.filter((a) => a.status === 'offen' && a.art !== 'krank').length },
  { to: '/pc/obl', text: 'Tage der Bauleiter', rollen: ['oberbauleitung'], zahl: (d) => d.tage.filter((t) => t.anOberbauleitung && t.status === 'bei_bauleitung').length },
  { to: '/pc/stunden', text: 'Stunden und Export', reiterText: 'Stunden und Export', rollen: BUERO, gruppe: 'Lohn',
    zahl: (d) => new Set(d.tage.filter((t) => t.status === 'freigegeben' && !t.uebernommen).map((t) => t.personId)).size },
  { to: '/pc/nachtstunden', text: 'Nachtstunden', reiterVon: '/pc/stunden', rollen: BUERO, gruppe: 'Lohn' },
  { to: '/pc/mehrstunden', text: 'Mehrstunden Angestellte', rollen: BUERO, gruppe: 'Lohn' },
  { to: '/pc/mitarbeiter', text: 'Mitarbeiter', rollen: BUERO, gruppe: 'Personal' },
  { to: '/pc/abwesenheiten', text: 'Abwesenheiten', rollen: BUERO, gruppe: 'Personal' },
  { to: '/pc/betriebsurlaub', text: 'Betriebsurlaub', reiterVon: '/pc/abwesenheiten', rollen: BUERO, gruppe: 'Personal' },
  { to: '/pc/disposition', text: 'Disposition', rollen: [...LEITUNG, 'bauleitung'], gruppe: 'Baustellen',
    zahl: (d) => d.nachrichten.filter((n) => !n.erledigt).length + d.antraege.filter((a) => krankUnbestaetigt(a) && a.bis >= d.heute).length },
  { to: '/pc/baustellen', text: 'Baustellen', reiterText: 'Laufende Baustellen', rollen: [...LEITUNG], gruppe: 'Baustellen' },
  { to: '/pc/archiv', text: 'Archiv', reiterVon: '/pc/baustellen', rollen: [...LEITUNG], gruppe: 'Baustellen' },
  { to: '/pc/projektkosten', text: 'Projektkosten', rollen: [...LEITUNG, 'bauleitung'], gruppe: 'Baustellen' },
  { to: '/pc/nu', text: 'Nachunternehmer', rollen: [...LEITUNG], gruppe: 'Baustellen' },
  { to: '/pc/auswertung/baustelle', text: 'je Baustelle', rollen: [...LEITUNG, 'bauleitung', 'polier'], gruppe: 'Auswertung' },
  { to: '/pc/auswertung/mitarbeiter', text: 'je Mitarbeiter', rollen: BUERO, gruppe: 'Auswertung' },
  { to: '/pc/auswertung/nu', text: 'Helfer / Nachunternehmer', rollen: ['buero', 'gl', 'einkauf'], gruppe: 'Auswertung' },
];

export function pcStart(rolle: Rolle): string {
  return ({ gl: '/pc/gl', admin: '/pc/admin', polier: '/pc/polier', bauleitung: '/pc/bl', oberbauleitung: '/pc/obl', einkauf: '/pc/nu', buero: '/pc/stunden' } as Partial<Record<Rolle, string>>)[rolle] ?? '/pc';
}

export const darfPc = (rolle: Rolle) => ['gl', 'admin', 'polier', 'bauleitung', 'oberbauleitung', 'einkauf', 'buero'].includes(rolle);
/** Stundensätze der NU sehen nur Einkauf und Geschäftsleitung */
export const siehtSaetze = (rolle: Rolle) => rolle === 'einkauf' || rolle === 'gl';

const ROLLEN_TEXT: Partial<Record<Rolle, string>> = {
  buero: 'Personal / HR / Lohn', gl: 'Geschäftsleitung', admin: 'Administrator', polier: 'Polier', bauleitung: 'Bauleiter', oberbauleitung: 'Oberbauleitung', einkauf: 'Einkauf',
};
export const rollenText = (r: Rolle) => ROLLEN_TEXT[r] ?? r;
/** Funktion einer Person, groß geschrieben (Facharbeiter, Helfer, Azubi, Polier …) */
export const funktionText = (p: Person) =>
  ({ facharbeiter: 'Facharbeiter', helfer: p.gruppe === 'azubi' ? 'Azubi' : 'Helfer', vorarbeiter: 'Vorarbeiter', polier: 'Polier', bauleitung: 'Bauleiter', nu: 'Nachunternehmer' } as Partial<Record<Rolle, string>>)[p.rolle] ?? rollenText(p.rolle);

/**
 * Seitenrahmen am PC. Aufbau jeder Seite: Kopf (Titel, rechts EIN Hauptknopf), darunter EINE Leiste
 * (Reiter der Seite, Zeitraum, Filter, Suche, Zähler), dann der Inhalt.
 * fenster: Inhalt füllt das Fenster, die Seite selbst scrollt nicht (Planungsansichten).
 */
export function PcSeite({ titel, pfad, rechts, leiste, fenster, children }: { titel: string; pfad?: string; rechts?: ReactNode; leiste?: ReactNode; fenster?: boolean; children: ReactNode }) {
  const { d, ich, abmelden } = useDaten();
  const nav = useNavigate();
  const loc = useLocation();
  useEffect(() => {
    document.title = `${titel} · Stundenerfassung`;
    window.scrollTo(0, 0);
  }, [titel]);
  if (!ich) return null;
  const rolle = appRolle(d, ich);
  const alle = PC_NAV.filter((p) => p.rollen.includes(rolle));
  const punkte = alle.filter((p) => !p.reiterVon);
  // Reiter: Hauptpunkt und seine Unterseiten, wenn die aktuelle Seite dazugehört
  const hier = alle.find((p) => p.to === loc.pathname);
  const haupt = hier ? alle.find((p) => p.to === (hier.reiterVon ?? hier.to)) : undefined;
  const reiter = haupt ? [haupt, ...alle.filter((p) => p.reiterVon === haupt.to)] : [];
  const zahlen = new Map(punkte.map((p) => [p.to, p.zahl?.(d, ich) ?? 0]));
  const zuTun = punkte.filter((p) => (zahlen.get(p.to) ?? 0) > 0);
  const link = (p: NavPunkt, klasse = '') => {
    const n = zahlen.get(p.to) ?? 0;
    return (
      <NavLink key={klasse + p.to} to={p.to} end className={({ isActive }) => `${klasse}${p.unter ? ' unter-punkt' : ''}${isActive || haupt?.to === p.to ? ' aktiv' : ''}`}>
        <span>{p.text}</span>{n > 0 && <span className="zahl-badge">{n}</span>}
      </NavLink>
    );
  };
  const reiterNav = reiter.length > 1 && (
    <div className="reiter" role="navigation" aria-label="Unterseiten">
      {reiter.map((p) => <NavLink key={p.to} to={p.to} end className={({ isActive }) => (isActive ? 'aktiv' : '')}>{p.reiterText ?? p.text}</NavLink>)}
    </div>
  );
  return (
    <div className={`pc${fenster ? ' pc-fenster' : ''}`}>
      <nav className="pc-nav" aria-label="Bereiche">
        <span className="logo"><Logo /></span>
        {zuTun.length > 0 && (
          <div className="nav-block nav-zutun" role="group" aria-label="Zu erledigen">
            <span className="nav-gruppe">Zu erledigen</span>
            {zuTun.map((p) => link(p, 'zutun'))}
          </div>
        )}
        <div className="nav-block">{punkte.filter((p) => !p.gruppe).map((p) => link(p))}</div>
        {NAV_GRUPPEN.map((g) => {
          const l = punkte.filter((p) => p.gruppe === g);
          return l.length ? <div key={g} className="nav-block" role="group" aria-label={g}><span className="nav-gruppe">{g}</span>{l.map((p) => link(p))}</div> : null;
        })}
        <div className="wer">
          <span><strong style={{ color: '#fff' }}>{voll(ich)}</strong><br />{rollenText(ich.rolle)}{rolle !== ich.rolle ? ' (als Polier)' : ''}</span>
          {(rolle === 'polier' || rolle === 'bauleitung') && <button type="button" onClick={() => nav(rolle === 'polier' ? '/p/heute' : '/b/heute')}>Auf dem Handy ansehen</button>}
          <button type="button" onClick={() => { abmelden(); nav('/pc'); }}>Abmelden</button>
        </div>
      </nav>
      <main className="pc-main">
        <header className="pc-kopf">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {pfad && <span className="pc-pfad">{pfad}</span>}
            <h1>{titel}</h1>
          </div>
          {rechts}
        </header>
        {leiste ? <div className="leiste" role="toolbar" aria-label="Ansicht und Filter">{reiterNav}{leiste}</div> : reiterNav && <div style={{ alignSelf: 'flex-start' }}>{reiterNav}</div>}
        {children}
      </main>
    </div>
  );
}

export function Pill({ farbe, children }: { farbe?: 'gruen' | 'orange' | 'rot' | 'blau' | 'vor'; children: ReactNode }) {
  return <span className={`pill ${farbe ?? ''}`}>{children}</span>;
}

export function Pk({ farbe = '', klein, gesperrt, onClick, children, titel }: { farbe?: string; klein?: boolean; gesperrt?: boolean; onClick: () => void; children: ReactNode; titel?: string }) {
  return (
    <button type="button" title={titel} className={`pk ${farbe}${klein ? ' klein' : ''}`} aria-disabled={gesperrt ? 'true' : undefined} onClick={() => !gesperrt && onClick()}>
      {children}
    </button>
  );
}

/** kurze Rückmeldung oben, verschwindet nach ein paar Sekunden */
export function useToast(): [ReactNode, (t: string, farbe?: 'gruen' | 'orange' | 'rot' | 'blau') => void] {
  const [t, setT] = useState<{ text: string; farbe: string } | null>(null);
  useEffect(() => {
    if (!t) return;
    const x = setTimeout(() => setT(null), 6000);
    return () => clearTimeout(x);
  }, [t]);
  const el = t ? <div role="status" className={`meldung ${t.farbe}`} style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}><span>{t.text}</span><button type="button" className="link" onClick={() => setT(null)} aria-label="Schließen">×</button></div> : null;
  return [el, (text, farbe = 'gruen') => setT({ text, farbe })];
}

export function Reiter<T extends string>({ wert, setWert, optionen, label }: { wert: T; setWert: (w: T) => void; optionen: { wert: T; text: ReactNode }[]; label: string }) {
  return (
    <div className="reiter" role="group" aria-label={label}>
      {optionen.map((o) => <button key={o.wert} type="button" aria-pressed={wert === o.wert} onClick={() => setWert(o.wert)}>{o.text}</button>)}
    </div>
  );
}

/** Datei herunterladen (Export, PDF-Ersatz) */
export function herunterladen(name: string, inhalt: string, typ = 'text/plain;charset=windows-1252') {
  try {
    const url = URL.createObjectURL(new Blob([inhalt], { type: typ }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return true;
  } catch {
    return false;
  }
}

export const zahlDe = (s: string) => Number(s.replace(/\./g, '').replace(',', '.'));
export const h1 = (h: number) => `${(Math.round(h * 10) / 10).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} h`;

/**
 * Knopf mit aufklappendem Feld (Zähler, Info, weitere Einstellungen). Schließt mit Esc oder Klick daneben.
 */
export function Aufklapper({ knopf, titel, klasse = '', breit, rechts, children }: { knopf: ReactNode; titel: string; klasse?: string; breit?: boolean; rechts?: boolean; children: ReactNode }) {
  const [auf, setAuf] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!auf) return;
    const weg = (e: Event) => { if (ref.current && !ref.current.contains(e.target as Node)) setAuf(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setAuf(false); };
    document.addEventListener('pointerdown', weg);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', weg); document.removeEventListener('keydown', esc); };
  }, [auf]);
  return (
    <div className="aufklapper" ref={ref}>
      <button type="button" className={`pk klein ${klasse}`} aria-expanded={auf} aria-label={titel} title={titel} onClick={() => setAuf(!auf)}>{knopf}</button>
      {auf && <div className={`aufklapper-feld${breit ? ' breit' : ''}${rechts ? ' rechts' : ''}`} role="dialog" aria-label={titel}>{children}</div>}
    </div>
  );
}

/** Zähler-Knopf: Anzahl mit kurzem Text, klappt die Einzelheiten auf. Ohne Anzahl erscheint er nicht. */
export function Zaehler({ zahl, text, farbe = 'orange', rechts, children }: { zahl: number; text: string; farbe?: 'rot' | 'orange' | 'blau' | 'grau'; rechts?: boolean; children: ReactNode }) {
  if (!zahl) return null;
  return <Aufklapper titel={`${text}: ${zahl}`} klasse={`zaehler zf-${farbe}`} breit rechts={rechts} knopf={<><span className="zaehler-zahl">{zahl}</span> {text}</>}>{children}</Aufklapper>;
}

/** ⓘ-Knopf für Erklärtexte, die nicht immer sichtbar sein müssen */
export function InfoKnopf({ titel = 'Erklärung', rechts = true, children }: { titel?: string; rechts?: boolean; children: ReactNode }) {
  return <Aufklapper titel={titel} klasse="info-knopf" breit rechts={rechts} knopf={<span aria-hidden="true">ⓘ</span>}>{children}</Aufklapper>;
}
