// 15: Disposition – Personal, Nachunternehmer und Geräte auf Baustellen einteilen
// Reiter je Art, Ansichten mit tauschbaren Achsen (Baustelle / Person bzw. Gerät / Tag),
// Zeitraum Tag bis Monat, Filter, Summen, Ziehen und Ablegen, ganze Kolonne einteilen.

import { Fragment, useEffect, useMemo, useState, type DragEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Aufklapper, InfoKnopf, PcSeite, Pk, Reiter, Zaehler, useToast } from '../../components/Pc';
import { useDaten } from '../../domain/store';
import { ART_FARBE, KRANK_PRUEFEN_AB, abwArt, abwesenheitAm, baustelle, krankSpaet, krankUeberfaellig, krankUnbestaetigt, person, termineAm, ueberschneidungen, voll } from '../../domain/sel';
import { Zeitstrahl, type ZsGruppe } from './Zeitstrahl';
import { ausKey, einsatzAnteil, feiertag, kw, monatName, monatPlus, monatVon, montagDerWoche, plusTage, tageImMonat, tm, uhr, wtKurz } from '../../domain/zeit';
import type { Daten, Person } from '../../domain/types';

/** Warnung bei NU-Personen: Unterlagen der Firma, A1, Mindestlohnerklärung */
export function nuWarnung(d: Daten, p: Person): string | undefined {
  if (p.rolle !== 'nu') return undefined;
  const f = d.firmen.find((x) => x.id === p.firmaId);
  const ug = f?.unterlagen.filter((u) => u.status === 'abgelaufen' || u.status === 'fehlt') ?? [];
  if (ug.length) return `${f!.name}: ${ug.length} Unterlage${ug.length > 1 ? 'n' : ''} ungültig`;
  if (p.a1Bis && p.a1Bis < d.heute) return 'A1-Bescheinigung abgelaufen';
  const vm = monatPlus(monatVon(d.heute), -1);
  if (p.mindestlohn && p.mindestlohn[vm] !== 'unterschrieben') return 'Mindestlohnerklärung fehlt';
  return undefined;
}

type Tab = 'p' | 'nu' | 'g';
type Dim = 'b' | 'r' | 't';
type Zr = 'tag' | 'woche' | '2w' | 'monat';
type Ansicht = 'zs' | 'bt' | 'rt' | 'br';
type Art = 'p' | 'g';
type Res = { art: Art; id: string; name: string; kurz: string; ini: string; gruppe: string; warn?: string; nn?: string };
type Zug =
  | { typ: 'res'; art: Art; id: string }
  | { typ: 'kolonne'; polierId: string }
  | { typ: 'bs'; id: string }
  | { typ: 'zelle'; art: Art; id: string; b: string; t: string; h?: 'vm' | 'nm' };
type Bel = { b: string; h?: 'vm' | 'nm'; z?: string; anteil: number };
type Ctx = { b?: string; r?: string; t?: string };

interface Einst { v?: number; zeilen?: 'kompakt' | 'normal'; gruppierung?: 'kolonne' | 'quali'; poolZu?: boolean; tab: Tab; ansicht: Ansicht; tausch: boolean; zr: Zr; nurMeine: boolean; polier: string; gruppe: string; nurFreie: boolean; alleBs: boolean }
const SPEICHER = 'stundenerfassung-dispo-ansicht';
const MIME = 'application/x-dispo';

/** Stand der gespeicherten Ansicht. Ältere Stände (vor dem Zeitstrahl) starten im Zeitstrahl beim Personal. */
const EINST_V = 2;
function laden(istBl: boolean): Einst {
  const std: Einst = { v: EINST_V, tab: 'p', ansicht: 'zs', tausch: false, zr: 'woche', nurMeine: istBl, polier: '', gruppe: '', nurFreie: false, alleBs: false };
  try {
    const s = JSON.parse(localStorage.getItem(SPEICHER) ?? 'null');
    if (!s || typeof s !== 'object') return std;
    if (s.v !== EINST_V) return { ...std, ...s, v: EINST_V, tab: 'p', ansicht: 'zs', tausch: false };
    return { ...std, ...s };
  } catch {
    return std;
  }
}

const istWT = (k: string) => { const g = ausKey(k).getDay(); return g >= 1 && g <= 5; };
const naechsterWT = (k: string, n: 1 | -1) => { let x = plusTage(k, n); while (!istWT(x)) x = plusTage(x, n); return x; };
const zahl = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',');
const GRUPPEN_P = ['Poliere und Vorarbeiter', 'Facharbeiter', 'Helfer', 'Azubis'];
const GRUPPEN_G = ['Bagger', 'Fahrzeuge', 'Geräte'];

/** Urlaub, krank, Berufsschule, Betriebsurlaub … (sel.ts) */
const abwesenheit = (d: Daten, pid: string, t: string) => abwesenheitAm(d, pid, t);
const kurzName = (p: Person) => (p.nachname ? `${p.vorname[0]}. ${p.nachname}` : p.vorname);
const initialen = (p: Person) => (p.nachname ? `${p.vorname[0]}${p.nachname[0]}` : p.vorname.slice(0, 2));
const gruppeP = (p: Person) => (p.gruppe === 'azubi' ? 'Azubis' : p.rolle === 'polier' || p.rolle === 'vorarbeiter' ? 'Poliere und Vorarbeiter' : p.rolle === 'helfer' ? 'Helfer' : 'Facharbeiter');
const gruppeG = (name: string) => (/bagger/i.test(name) ? 'Bagger' : /transporter|lkw/i.test(name) ? 'Fahrzeuge' : 'Geräte');

/** Pille im Pool: span statt button, weil Buttons sich in Browsern nicht zuverlässig ziehen lassen */
function PoolPille({ klasse = '', an, gesperrt, titel, onClick, zieh, children }: { klasse?: string; an: boolean; gesperrt?: boolean; titel?: string; onClick: () => void; zieh: object; children: ReactNode }) {
  return (
    <span role="button" tabIndex={gesperrt ? -1 : 0} className={`pool-pill ${klasse}`} aria-pressed={an} aria-disabled={gesperrt || undefined} title={titel}
      onClick={() => !gesperrt && onClick()} onKeyDown={(ev) => { if (!gesperrt && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); onClick(); } }} {...zieh}>
      {children}
    </span>
  );
}

export function PcDisposition() {
  const { d, a, ich } = useDaten();
  const darf = ich?.rolle === 'oberbauleitung' || ich?.rolle === 'bauleitung' || ich?.rolle === 'gl';
  /** Bauleitung plant nur auf den eigenen Baustellen, Oberbauleitung und Geschäftsleitung überall */
  const darfBs = (bid: string) => darf && (ich?.rolle !== 'bauleitung' || baustelle(d, bid)?.bauleitungId === ich.id);
  const krankOffen = d.antraege.filter((x) => krankUnbestaetigt(x) && x.bis >= d.heute);
  const [e, setE] = useState<Einst>(() => laden(ich?.rolle === 'bauleitung'));
  const setz = (p: Partial<Einst>) => setE((x) => ({ ...x, ...p }));
  // Zeitstrahl gibt es für das eigene Personal; dort ersetzt er „Personen × Tage“
  const ansicht: Ansicht = e.tab === 'p' ? (e.ansicht === 'rt' ? 'zs' : e.ansicht) : e.ansicht === 'zs' ? 'rt' : e.ansicht;
  const zs = ansicht === 'zs';
  const [zoom, setZoom] = useState<string>();
  const standard = (ansicht === 'bt' || ansicht === 'zs') && !e.tausch && e.zr === 'woche';
  useEffect(() => { try { localStorage.setItem(SPEICHER, JSON.stringify(e)); } catch { /* nur Komfort */ } }, [e]);
  const [anker, setAnker] = useState(d.heute);
  const [poolTag, setPoolTag] = useState(d.heute);
  const [wahl, setWahl] = useState<Zug>();
  const [ueber, setUeber] = useState<string>();
  const [toast, zeige] = useToast();
  const [suche, setSuche] = useState('');
  // Seitenleiste „Wer ist frei?“: am Laptop zunächst eingeklappt, danach gilt die eigene Wahl
  const poolZu = e.poolZu ?? window.innerWidth < 1500;
  const [mehrAuf, setMehrAuf] = useState<Set<string>>(new Set());

  // ---------- Zeitraum ----------
  const tageZr = useMemo(() => {
    const mo = montagDerWoche(anker);
    if (e.zr === 'tag' && !zs) return [istWT(anker) ? anker : naechsterWT(anker, 1)];
    if (e.zr === 'woche' || e.zr === 'tag') return [0, 1, 2, 3, 4].map((i) => plusTage(mo, i));
    if (e.zr === '2w') return [0, 1, 2, 3, 4, 7, 8, 9, 10, 11].map((i) => plusTage(mo, i));
    return tageImMonat(monatVon(anker)).filter(istWT);
  }, [anker, e.zr, zs]);
  const stich = tageZr.includes(poolTag) ? poolTag : tageZr.includes(d.heute) ? d.heute : tageZr[0];
  const grund: [Dim, Dim] = ansicht === 'bt' ? ['b', 't'] : ansicht === 'rt' || zs ? ['r', 't'] : ['b', 'r'];
  const [zDim, sDim] = e.tausch && !zs ? [grund[1], grund[0]] : grund;
  const ohne = (['b', 'r', 't'] as Dim[]).find((x) => x !== zDim && x !== sDim)!;
  const tage = ohne === 't' ? [stich] : tageZr;
  const kompakt = sDim === 't' && tage.length > 10;

  const schritt = (n: 1 | -1) => {
    if (zs && zoom) { const t = naechsterWT(zoom, n); setAnker(t); setZoom(t); return; }
    if (ohne === 't' || (e.zr === 'tag' && !zs)) { const t = naechsterWT(stich, n); setAnker(t); setPoolTag(t); return; }
    if (e.zr === 'monat') { const m = `${monatPlus(monatVon(anker), n)}-01`; setAnker(m); return; }
    setAnker(plusTage(montagDerWoche(anker), n * (e.zr === '2w' ? 14 : 7)));
  };
  const zrText = ohne === 't' || (e.zr === 'tag' && !zs) ? `${wtKurz(tage[0])} ${tm(tage[0])}${tage[0].slice(0, 4)}`
    : e.zr === 'monat' ? monatName(monatVon(anker))
    : `KW ${kw(tage[0])}${e.zr === '2w' ? `–${kw(tage[tage.length - 1])}` : ''} · ${tm(tage[0])}–${tm(tage[tage.length - 1])}${tage[0].slice(0, 4)}`;

  // ---------- Ressourcen ----------
  const eigene = d.personen.filter((p) => ['facharbeiter', 'helfer', 'vorarbeiter', 'polier'].includes(p.rolle) && !p.austritt);
  const nuP = d.personen.filter((p) => p.rolle === 'nu');
  const firmaName = (p: Person) => d.firmen.find((f) => f.id === p.firmaId)?.name ?? 'ohne Firma';
  const resVon = (tab: Tab): Res[] => tab === 'g'
    ? d.geraetePool.map((g) => ({ art: 'g', id: g.id, name: g.name, kurz: g.name, ini: g.name.split(' ')[0].slice(0, 6), gruppe: gruppeG(g.name) }))
    : (tab === 'p' ? eigene : nuP).map((p) => ({ art: 'p', id: p.id, name: voll(p), kurz: kurzName(p), ini: initialen(p), nn: p.nachname || p.vorname, gruppe: tab === 'p' ? gruppeP(p) : firmaName(p), warn: nuWarnung(d, p) }));
  const alleRes = resVon(e.tab);
  const gruppenOrdnung = e.tab === 'p' ? GRUPPEN_P : e.tab === 'g' ? GRUPPEN_G : [...new Set(alleRes.map((r) => r.gruppe))].sort();
  const sortiert = (l: Res[]) => [...l].sort((x, y) => gruppenOrdnung.indexOf(x.gruppe) - gruppenOrdnung.indexOf(y.gruppe) || x.name.localeCompare(y.name, 'de'));

  const bel = (r: { art: Art; id: string }, t: string): Bel[] => r.art === 'p'
    ? d.einteilung.filter((x) => x.personId === r.id && x.datum === t).map((x) => ({ b: x.baustelleId, h: x.haelfte, z: x.von ? `${x.von}–${x.bis}` : undefined, anteil: einsatzAnteil(x) }))
    : d.geraeteEinteilung.filter((x) => x.geraetId === r.id && x.datum === t).map((x) => ({ b: x.baustelleId, anteil: 1 }));
  const abw = (r: { art: Art; id: string }, t: string) => (r.art === 'p' ? abwesenheit(d, r.id, t) : undefined);
  const leer = (r: Res, t: string) => !feiertag(t) && !abw(r, t) && bel(r, t).length === 0;
  const cnt = (r: Res, b: string, t: string) => bel(r, t).filter((x) => x.b === b).reduce((s, x) => s + x.anteil, 0);

  // ---------- Baustellen und Filter ----------
  const aktive = d.baustellen.filter((b) => !b.archiviert);
  const hatEigene = aktive.some((b) => b.bauleitungId === ich?.id);
  const meine = e.nurMeine && hatEigene;
  const poliere = d.personen.filter((p) => p.rolle === 'polier' && !p.austritt);
  const bsGefiltert = aktive.filter((b) => (!meine || b.bauleitungId === ich?.id) && (!e.polier || b.polierId === e.polier));
  const polierBs = new Set(aktive.filter((b) => b.polierId === e.polier).map((b) => b.id));
  const q = suche.trim().toLowerCase();
  const zellRes = alleRes.filter((r) => (!e.gruppe || r.gruppe === e.gruppe) && (!q || r.name.toLowerCase().includes(q)));
  // Zeitstrahl mit „nur meine Baustellen“: wer im Zeitraum auf meinen Baustellen ist oder noch frei ist
  const meineBs = new Set(bsGefiltert.map((b) => b.id));
  const resListe = sortiert(zellRes.filter((r) => (!zs || !meine || tage.some((t) => leer(r, t) || bel(r, t).some((x) => meineBs.has(x.b)))) && (!e.polier || tage.some((t) => bel(r, t).some((x) => polierBs.has(x.b)))) && (!e.nurFreie || tage.some((t) => leer(r, t)))));
  const bsZeilen = bsGefiltert.filter((b) => e.alleBs || tage.some((t) => zellRes.some((r) => bel(r, t).some((x) => x.b === b.id))));

  const imZeitraumIds = useMemo(() => new Set([...d.einteilung.filter((x) => tageZr.includes(x.datum)).map((x) => x.baustelleId), ...(d.termine ?? []).filter((x) => tageZr.includes(x.datum) && x.baustelleId).map((x) => x.baustelleId!)]), [d, tageZr]);
  // Farben nach Art: alle Baustellen gleich
  const farbe = (_bid?: string) => ART_FARBE.baustelle;

  /** Kolonne = wer am Tag mit dem Polier auf derselben Baustelle eingeteilt ist (sonst letzter Arbeitstag davor) */
  const kolonne = (polierId: string, ab: string): string[] => {
    let t = ab;
    for (let i = 0; i < 15; i++, t = naechsterWT(t, -1)) {
      const pb = d.einteilung.find((x) => x.personId === polierId && x.datum === t);
      if (pb) return [...new Set(d.einteilung.filter((x) => x.baustelleId === pb.baustelleId && x.datum === t).map((x) => x.personId))];
    }
    return [];
  };

  // ---------- Einteilen ----------
  const zuweisen = (r: { art: Art; id: string }, t: string, bid: string): string | undefined => {
    if (feiertag(t)) return `${tm(t)} ist ein Feiertag`;
    if (!darfBs(bid)) return `${baustelle(d, bid)?.kst} ist nicht Ihre Baustelle`;
    if (r.art === 'g') { a.geraetEinteilen(r.id, t, bid); return; }
    const p = person(d, r.id);
    const ab = abwesenheit(d, p.id, t);
    if (ab) return `${voll(p)} ist am ${tm(t)} abwesend (${ab})`;
    const es = d.einteilung.filter((x) => x.personId === p.id && x.datum === t);
    const halb = es.length === 1 && es[0].haelfte ? (es[0].haelfte === 'vm' ? 'nm' : 'vm') : undefined;
    if (es.length && !halb && es.every((x) => x.baustelleId === bid)) return;
    if (halb && es[0].baustelleId === bid) { a.einteilen(p.id, t, bid); return; }
    a.einteilen(p.id, t, bid, halb);
  };
  /** Einsatz auf einer Baustelle herausnehmen; andere Einsätze des Tages (mit Uhrzeit) bleiben */
  const entfernen = (art: Art, id: string, t: string, h: 'vm' | 'nm' | undefined, b: string) => {
    if (!darfBs(b)) return zeige(`${baustelle(d, b)?.kst} ist nicht Ihre Baustelle.`, 'orange');
    if (art === 'g') return a.geraetEinteilen(id, t, null);
    a.einteilungSetzen(id, t, d.einteilung.filter((x) => x.personId === id && x.datum === t && !(x.baustelleId === b && (h === undefined || x.haelfte === h))));
  };

  const ausfuehren = (z: Zug, ctx: Ctx, kopie: boolean, zielTage: string[]) => {
    const fehler: string[] = [];
    const warn = new Set<string>();
    const merke = (f?: string) => f && fehler.push(f);
    const nuPruef = (pid: string) => { const p = d.personen.find((x) => x.id === pid); const w = p && nuWarnung(d, p); if (w) warn.add(`${voll(p!)} – ${w}`); };
    if ((z.typ === 'res' || z.typ === 'kolonne') && ctx.b) {
      const ids = z.typ === 'res' ? [z.id] : kolonne(z.polierId, stich);
      const art: Art = z.typ === 'res' ? z.art : 'p';
      for (const t of zielTage) for (const id of ids) { merke(zuweisen({ art, id }, t, ctx.b)); if (art === 'p') nuPruef(id); }
    } else if (z.typ === 'bs' && ctx.r) {
      const r = alleRes.find((x) => x.id === ctx.r)!;
      for (const t of zielTage) merke(zuweisen(r, t, z.id));
      if (r.art === 'p') nuPruef(r.id);
    } else if (z.typ === 'zelle') {
      if (ctx.r && ctx.r !== z.id) return zeige('Eine Einteilung lässt sich nur in der Zeile derselben Person oder desselben Geräts verschieben.', 'orange');
      const zielB = ctx.b ?? z.b;
      for (const t of zielTage) {
        if (t === z.t && !kopie) {
          if (zielB === z.b) continue;
          if (feiertag(t)) { merke(`${tm(t)} ist ein Feiertag`); continue; }
          if (z.art === 'g') a.geraetEinteilen(z.id, t, zielB); else a.einteilen(z.id, t, zielB, z.h);
        } else merke(zuweisen({ art: z.art, id: z.id }, t, zielB));
      }
      if (!kopie && !zielTage.includes(z.t) && !fehler.length) entfernen(z.art, z.id, z.t, z.h, z.b);
      if (z.art === 'p') nuPruef(z.id);
    } else return;
    if (fehler.length) zeige(`${fehler.length === 1 ? 'Nicht eingeteilt' : `${fehler.length}× nicht eingeteilt`}: ${[...new Set(fehler)].slice(0, 3).join(' · ')}`, 'orange');
    else if (warn.size) zeige(`Achtung: ${[...warn].join(' · ')}. Bitte mit dem Einkauf klären.`, 'rot');
  };

  const halbUmschalten = (pid: string, t: string, bid: string) => {
    const x = d.einteilung.find((y) => y.personId === pid && y.datum === t && y.baustelleId === bid)!;
    const next = !x.haelfte ? 'vm' : x.haelfte === 'vm' ? 'nm' : undefined;
    a.einteilen(pid, t, null, x.haelfte);
    a.einteilen(pid, t, bid, next);
  };
  const erstenTagUebernehmen = (bid: string) => {
    for (const r of zellRes) for (const x of bel(r, tage[0]).filter((y) => y.b === bid)) for (const t of tage.slice(1)) if (!feiertag(t) && !abw(r, t)) {
      if (r.art === 'g') a.geraetEinteilen(r.id, t, bid); else a.einteilen(r.id, t, bid, x.h);
    }
    zeige(`Besetzung vom ${wtKurz(tage[0])} ${tm(tage[0])} auf alle Tage im Zeitraum übernommen.`);
  };

  // ---------- Ziehen und Ablegen ----------
  const ziehbar = (z: Zug, text: string) => darf ? {
    draggable: true,
    onDragStart: (ev: DragEvent) => { ev.dataTransfer.setData(MIME, JSON.stringify(z)); ev.dataTransfer.setData('text/plain', text); ev.dataTransfer.effectAllowed = 'copyMove'; },
  } : {};
  const ablage = (key: string, ctx: Ctx, zielTage: string[], passt: (z: Zug) => boolean) => darf ? {
    onDragOver: (ev: DragEvent) => { if (ev.dataTransfer.types.includes(MIME)) { ev.preventDefault(); ev.dataTransfer.dropEffect = ev.ctrlKey || ev.altKey ? 'copy' : 'move'; if (ueber !== key) setUeber(key); } },
    onDragLeave: () => setUeber((u) => (u === key ? undefined : u)),
    onDrop: (ev: DragEvent) => {
      ev.preventDefault();
      setUeber(undefined);
      let z: Zug | undefined;
      try { z = JSON.parse(ev.dataTransfer.getData(MIME)); } catch { z = undefined; }
      if (z && passt(z)) ausfuehren(z, ctx, ev.ctrlKey || ev.altKey, zielTage);
    },
  } : {};
  const passtB = (z: Zug) => z.typ === 'res' || z.typ === 'kolonne' || z.typ === 'zelle';
  const passtR = (z: Zug) => z.typ === 'bs' || z.typ === 'zelle';

  // ---------- Hinweise ----------
  const tagNach = (t: string) => naechsterWT(t, 1);
  const umsetzenNach = (r: Res, t: string, b: string) => {
    if (r.art !== 'g') return undefined;
    const n = bel(r, tagNach(t))[0];
    return n && n.b !== b ? n : undefined;
  };
  // Konflikte je Person zusammengefasst: „Ali Y.: krank 01.–02.12., trotzdem auf 26010“
  const konflikte: { name: string; text: string }[] = [];
  if (e.tab !== 'g') {
    const bereich = (l: number[]) => {
      const st: string[] = [];
      for (let i = 0; i < l.length; i++) {
        let j = i;
        while (j + 1 < l.length && l[j + 1] === l[j] + 1) j++;
        st.push(i === j ? tm(tageZr[l[i]]) : `${tageZr[l[i]].slice(5, 7) === tageZr[l[j]].slice(5, 7) ? tm(tageZr[l[i]]).slice(0, 3) : tm(tageZr[l[i]])}–${tm(tageZr[l[j]])}`);
        i = j;
      }
      return st.join(', ');
    };
    for (const r of alleRes) {
      const gruende = new Map<string, number[]>();
      const merke = (g: string, i: number) => { if (!gruende.has(g)) gruende.set(g, []); gruende.get(g)!.push(i); };
      tageZr.forEach((t, i) => {
        const bl = bel(r, t);
        const ab = abw(r, t);
        if (bl.length && ab) merke(`${ab}|trotzdem auf ${[...new Set(bl.map((x) => baustelle(d, x.b)?.kst))].join(' / ')}`, i);
        if (r.art !== 'p') return;
        if (termineAm(d, r.id, t).length && ab) merke(`${ab}|trotzdem Termin`, i);
        if (ueberschneidungen(d, r.id, t).size) merke('Uhrzeiten überschneiden sich|', i);
      });
      for (const [g, l] of gruende) { const [was, folge] = g.split('|'); konflikte.push({ name: r.name, text: `${was} ${bereich(l)}${folge ? `, ${folge}` : ''}` }); }
      if (r.warn && tageZr.some((t) => bel(r, t).length)) konflikte.push({ name: r.name, text: `eingeteilt, aber ${r.warn}` });
    }
  }
  const umsetzen: string[] = [];
  if (e.tab === 'g') for (const r of alleRes) for (const t of tageZr) {
    const x = bel(r, t)[0];
    const n = x && umsetzenNach(r, t, x.b);
    if (x && n) umsetzen.push(`${r.name}: ${wtKurz(t)} ${tm(t)} ${baustelle(d, x.b)?.kst} → ${wtKurz(tagNach(t))} ${tm(tagNach(t))} ${baustelle(d, n.b)?.kst}`);
  }
  const geaendert = d.einteilung.filter((x) => x.geaendert).length + (d.termine ?? []).filter((x) => x.geaendert).length + (d.dispoEntfernt ?? []).length;
  const offeneNachrichten = d.nachrichten.filter((n) => !n.erledigt);
  const wort = e.tab === 'g' ? 'Geräte' : e.tab === 'nu' ? 'Nachunternehmer' : 'Mitarbeiter';
  const einheit = e.tab === 'g' ? 'Gerätetage' : 'Personentage';

  // ---------- Bausteine ----------
  const leitet = (p: Person) => ['polier', 'vorarbeiter'].includes(p.rolle);
  const pillKlasse = (r: Res, t: string, extra = '') => {
    const neu = r.art === 'p' && d.einteilung.some((x) => x.personId === r.id && x.datum === t && x.geaendert);
    return `dispo-pill${e.tab === 'nu' ? ' nu' : ''}${e.tab === 'g' ? ' geraet' : ''}${r.warn ? ' warn' : ''}${abw(r, t) ? ' konflikt' : ''}${neu ? ' neu' : ''}${kompakt ? ' kompakt' : ''}${extra}`;
  };

  /** Pille einer Person / eines Geräts in einer Baustellen-Zelle */
  const resPille = (r: Res, x: Bel, t: string, b: string) => {
    const p = r.art === 'p' ? person(d, r.id) : undefined;
    const um = umsetzenNach(r, t, b);
    const titel = [r.name, r.warn, abw(r, t) ? `abwesend: ${abw(r, t)}` : '', um ? `am ${wtKurz(tagNach(t))} auf ${baustelle(d, um.b)?.kst} umsetzen` : ''].filter(Boolean).join(' · ');
    return (
      <span key={r.id + (x.h ?? '') + (x.z ?? '')} className={pillKlasse(r, t)} title={titel} {...ziehbar({ typ: 'zelle', art: r.art, id: r.id, b, t, h: x.h }, r.name)}>
        {r.warn ? '! ' : ''}{p && leitet(p) ? '★ ' : ''}{kompakt ? r.ini : ohne === 'r' && r.nn ? r.nn : r.kurz}{x.z && !kompakt ? <span className="zeit"> · {x.z}</span> : x.h ? ` · ${x.h.toUpperCase()}` : ''}{um ? ' ↦' : ''}
        {darf && <>
          {p && !kompakt && <button type="button" aria-label={`${r.name} halber Tag`} onClick={() => halbUmschalten(p.id, t, b)}>½</button>}
          <button type="button" aria-label={`${r.name} am ${tm(t)} entfernen`} onClick={() => entfernen(r.art, r.id, t, x.h, x.b)}>×</button>
        </>}
      </span>
    );
  };
  /** Pille einer Baustelle in einer Personen- bzw. Geräte-Zelle */
  const bsPille = (r: Res, x: Bel, t: string) => {
    const b = baustelle(d, x.b);
    const um = umsetzenNach(r, t, x.b);
    return (
      <span key={x.b + (x.h ?? '') + (x.z ?? '')} style={{ boxShadow: `inset 4px 0 0 ${farbe(x.b)}` }} className={pillKlasse(r, t, ' bs')} title={`${b?.kst} ${b?.strasse}${um ? ` · am ${wtKurz(tagNach(t))} auf ${baustelle(d, um.b)?.kst} umsetzen` : ''}`} {...ziehbar({ typ: 'zelle', art: r.art, id: r.id, b: x.b, t, h: x.h }, b?.kst ?? '')}>
        {b?.kst}{x.z && !kompakt ? <span className="zeit"> · {x.z}</span> : x.h ? ` · ${x.h.toUpperCase()}` : ''}{um ? ' ↦' : ''}
        {darf && <>
          {r.art === 'p' && !kompakt && <button type="button" aria-label={`${r.name} halber Tag`} onClick={() => halbUmschalten(r.id, t, x.b)}>½</button>}
          <button type="button" aria-label={`${r.name} am ${tm(t)} entfernen`} onClick={() => entfernen(r.art, r.id, t, x.h, x.b)}>×</button>
        </>}
      </span>
    );
  };

  const zelle = (ctx: Ctx): ReactNode => {
    const t = ctx.t ?? stich;
    const ft = feiertag(t);
    const key = `${ctx.b ?? ''}|${ctx.r ?? ''}|${t}`;
    const heute = t === d.heute && (zDim === 't' || sDim === 't');
    const kl = (x = '') => `dz${heute ? ' heute' : ''}${ueber === key ? ' ziel' : ''}${x}`;
    if (ohne === 'r') {
      const b = ctx.b!;
      const bs = baustelle(d, b);
      return (
        <div key={key} className={kl(ft ? ' feiertag' : '')} aria-label={`${bs?.kst} ${wtKurz(t)} ${tm(t)}`} {...(ft ? {} : ablage(key, { b, t }, [t], passtB))}>
          {ft ? <span className="klein">Feiertag</span> : <>
            {(() => {
              const pillen = zellRes.flatMap((r) => bel(r, t).filter((x) => x.b === b).map((x) => resPille(r, x, t, b)));
              const alle = mehrAuf.has(key) || pillen.length <= 6;
              return <>{alle ? pillen : pillen.slice(0, 5)}{pillen.length > 6 && <button type="button" className="mehr-knopf" aria-expanded={alle} onClick={() => setMehrAuf((m) => { const n = new Set(m); if (n.has(key)) n.delete(key); else n.add(key); return n; })}>{alle ? 'weniger' : `+${pillen.length - 5} weitere`}</button>}</>;
            })()}
            {darf && wahl && wahl.typ !== 'bs' && <button type="button" className="hier" onClick={() => ausfuehren(wahl, { b, t }, true, [t])}>+ hier</button>}
          </>}
        </div>
      );
    }
    const r = alleRes.find((x) => x.id === ctx.r)!;
    if (ohne === 'b') {
      const bl = bel(r, t);
      const ab = abw(r, t);
      return (
        <div key={key} className={kl(ft ? ' feiertag' : ab ? ' abwesend' : '')} aria-label={`${r.name} ${wtKurz(t)} ${tm(t)}`} {...(ft ? {} : ablage(key, { r: r.id, t }, [t], passtR))}>
          {ft ? <span className="klein">Feiertag</span> : <>
            {ab && <span className={`abw-chip a-${abwArt(ab)}`}>{kompakt ? ab.slice(0, 1).toUpperCase() : ab}</span>}
            {bl.map((x) => bsPille(r, x, t))}
            {!ab && !bl.length && !kompakt && <span className="klein frei">frei</span>}
            {darf && wahl?.typ === 'bs' && !ab && <button type="button" className="hier" onClick={() => ausfuehren(wahl, { r: r.id, t }, true, [t])}>+ hier</button>}
          </>}
        </div>
      );
    }
    // ohne Tag: Baustelle × Ressource an einem Tag
    const b = ctx.b!;
    const hier = bel(r, t).filter((x) => x.b === b);
    const sonst = bel(r, t).filter((x) => x.b !== b);
    const ab = abw(r, t);
    const klick = () => {
      if (!darf || ft) return;
      if (hier.length) entfernen(r.art, r.id, t, undefined, b);
      else ausfuehren({ typ: 'res', art: r.art, id: r.id }, { b, t }, true, [t]);
    };
    return (
      <div key={key} className={kl(` matrix${hier.length ? ' an' : ''}${ab ? ' abwesend' : ''}`)} {...(ft ? {} : ablage(key, { b, r: r.id, t }, [t], (z) => z.typ === 'zelle'))} {...(hier.length ? ziehbar({ typ: 'zelle', art: r.art, id: r.id, b, t, h: hier[0].h }, r.name) : {})}>
        <button type="button" className="matrix-knopf" disabled={!darf || !!ft || (!!ab && !hier.length)} aria-pressed={hier.length > 0} aria-label={`${r.name} auf ${baustelle(d, b)?.kst} am ${tm(t)}`} onClick={klick}>
          {hier.length ? `✓${hier[0].h ? ` ${hier[0].h.toUpperCase()}` : ''}` : ab ? ab : sonst.length ? <span className="klein">{sonst.map((x) => baustelle(d, x.b)?.kst).join('/')}</span> : ''}
        </button>
        {darf && hier.length > 0 && r.art === 'p' && <button type="button" className="matrix-halb" aria-label={`${r.name} halber Tag`} onClick={() => halbUmschalten(r.id, t, b)}>½</button>}
      </div>
    );
  };

  const andereTage = sDim === 't' || zDim === 't' ? tage : [];
  const kopf = (dim: Dim, key: string, istZeile: boolean): ReactNode => {
    if (dim === 't') {
      const ft = feiertag(key);
      return <>{kompakt ? <>{wtKurz(key).slice(0, 2)}<br />{key.slice(8, 10)}.</> : <>{wtKurz(key)} {tm(key)}</>}{ft && !kompakt ? <span className="klein"> · {ft}</span> : null}</>;
    }
    if (dim === 'b') {
      const b = baustelle(d, key)!;
      if (!istZeile) return <><strong><span className="zs-farbe" style={{ background: farbe(b.id) }} aria-hidden="true" /> {b.kst}</strong><br /><span className="klein">{b.strasse}</span></>;
      const lead = d.einteilung.find((x) => x.baustelleId === b.id && x.datum === tage[0] && ['polier', 'vorarbeiter'].includes(person(d, x.personId)?.rolle));
      const info = `${b.massnahme ?? ""} · Bauleiter: ${voll(person(d, b.bauleitungId))} · Melden bei: ${lead ? voll(person(d, lead.personId)) : voll(person(d, b.bauleitungId))}`;
      return <>
        <span title={info}><strong><span className="zs-farbe" style={{ background: farbe(b.id) }} aria-hidden="true" /> {b.kst}</strong> {b.strasse}</span>
        {!kompakt && <span className="klein" title={info}>Melden bei {lead ? voll(person(d, lead.personId)) : voll(person(d, b.bauleitungId))}</span>}
        {darf && andereTage.length > 1 && <div className="pk-reihe" style={{ marginTop: 2 }}>
          <button type="button" className="link klein" title="Besetzung des ersten Tags auf alle Tage im Zeitraum übernehmen" onClick={() => erstenTagUebernehmen(b.id)}>{wtKurz(tage[0])} → alle Tage</button>
          {wahl && wahl.typ !== 'bs' && <button type="button" className="link klein" onClick={() => ausfuehren(wahl, { b: b.id }, true, tage)}>+ an allen Tagen</button>}
        </div>}
      </>;
    }
    const r = alleRes.find((x) => x.id === key)!;
    if (!istZeile) return <span title={[r.name, r.warn].filter(Boolean).join(' · ')}>{r.warn ? '! ' : ''}{r.kurz}<br /><span className="klein">{e.tab === 'p' ? r.gruppe.split(' ')[0] : ''}</span></span>;
    return <>
      <strong>{r.warn ? '! ' : ''}{r.name}</strong>{r.warn ? <><br /><span className="klein rot-text">{r.warn}</span></> : null}
      {darf && wahl?.typ === 'bs' && andereTage.length > 1 && <div><button type="button" className="link klein" onClick={() => ausfuehren(wahl, { r: r.id }, true, tage)}>+ an allen Tagen</button></div>}
    </>;
  };
  const kopfAblage = (dim: Dim, key: string) => {
    if (andereTage.length < 2) return {};
    if (dim === 'b') return ablage(`k-${key}`, { b: key }, tage, (z) => z.typ === 'res' || z.typ === 'kolonne');
    if (dim === 'r') return ablage(`k-${key}`, { r: key }, tage, (z) => z.typ === 'bs');
    return {};
  };

  /** Summe einer Zeile oder Spalte */
  const summe = (linie: Dim, key: string, gegen: Dim, keys: string[]): ReactNode => {
    if (linie === 'b') {
      const n = gegen === 't' ? keys.reduce((s, t) => s + zellRes.reduce((u, r) => u + cnt(r, key, t), 0), 0) : keys.reduce((s, rid) => s + cnt(alleRes.find((x) => x.id === rid)!, key, stich), 0);
      return gegen === 't' ? <><strong>{zahl(n)}</strong> <span className="klein">{einheit}</span></> : <><strong>{zahl(n)}</strong> <span className="klein">{wort}</span></>;
    }
    if (linie === 'r') {
      const r = alleRes.find((x) => x.id === key)!;
      if (gegen === 't') {
        const n = keys.reduce((s, t) => s + bel(r, t).reduce((u, x) => u + (x.h ? 0.5 : 1), 0), 0);
        const verf = keys.filter((t) => !feiertag(t) && !abw(r, t)).length;
        const proz = verf ? Math.round((n / verf) * 100) : 0;
        return <span className={proz < 100 && verf ? 'auslastung luecke' : 'auslastung'} title={`${zahl(n)} von ${verf} verfügbaren Arbeitstagen eingeteilt`}><strong>{zahl(n)}/{verf}</strong> <span className="klein">{proz} %</span></span>;
      }
      const n = keys.reduce((s, b) => s + cnt(r, b, stich), 0);
      return n ? <span className="klein">eingeteilt</span> : abw(r, stich) ? <span className="klein">{abw(r, stich)}</span> : bel(r, stich).length ? <span className="klein">woanders</span> : <span className="klein frei">frei</span>;
    }
    // Tag
    if (feiertag(key)) return <span className="klein">Feiertag</span>;
    const liste = gegen === 'r' ? resListe.filter((r) => keys.includes(r.id)) : zellRes;
    const n = gegen === 'b' ? keys.reduce((s, b) => s + zellRes.reduce((u, r) => u + cnt(r, b, key), 0), 0) : liste.reduce((s, r) => s + bel(r, key).reduce((u, x) => u + (x.h ? 0.5 : 1), 0), 0);
    const frei = liste.filter((r) => leer(r, key)).length;
    return kompakt ? <span title={`${zahl(n)} eingeteilt, ${frei} frei`}><strong>{zahl(n)}</strong><br /><span className="klein">{frei} fr.</span></span>
      : <><strong>{zahl(n)}</strong> <span className="klein">eingeteilt · {frei} frei</span></>;
  };

  // ---------- Gruppen für den Zeitstrahl ----------
  const kompaktZs = e.zeilen ? e.zeilen === 'kompakt' : resListe.length >= 15;
  const zsGruppen: ZsGruppe[] = !zs ? [] : (() => {
    const ps = resListe.map((r) => person(d, r.id));
    if ((e.gruppierung ?? 'kolonne') === 'quali') {
      const m = new Map<string, typeof ps>();
      for (const p of ps) { const g = gruppeP(p); if (!m.has(g)) m.set(g, []); m.get(g)!.push(p); }
      return GRUPPEN_P.filter((g) => m.has(g)).map((g) => ({ key: `q:${g}`, titel: g, personen: m.get(g)! }));
    }
    // Kolonne = Polier der Baustelle, auf der die Person im Zeitraum am häufigsten ist; ganz frei = eigene Gruppe oben
    const frei: typeof ps = [];
    const kol = new Map<string, typeof ps>();
    for (const p of ps) {
      const n = new Map<string, number>();
      for (const t of tageZr) for (const x of bel({ art: 'p', id: p.id }, t)) { const pol = baustelle(d, x.b)?.polierId ?? '-'; n.set(pol, (n.get(pol) ?? 0) + x.anteil); }
      if (!n.size) { frei.push(p); continue; }
      const k = ['polier', 'vorarbeiter'].includes(p.rolle) && n.has(p.id) ? p.id : [...n.entries()].sort((x, y) => y[1] - x[1])[0][0];
      if (!kol.has(k)) kol.set(k, []);
      kol.get(k)!.push(p);
    }
    const sortKol = (k: string, l: typeof ps) => [...l].sort((x, y) => Number(y.id === k) - Number(x.id === k) || voll(x).localeCompare(voll(y), 'de'));
    const g: ZsGruppe[] = [];
    if (frei.length) g.push({ key: 'frei', titel: 'Frei im Zeitraum', zusatz: 'noch nicht eingeteilt', personen: frei.sort((x, y) => voll(x).localeCompare(voll(y), 'de')) });
    const keys = [...kol.keys()].sort((x, y) => (x === '-' ? 1 : y === '-' ? -1 : (d.personen.find((p) => p.id === x)?.nachname ?? '').localeCompare(d.personen.find((p) => p.id === y)?.nachname ?? '', 'de')));
    for (const k of keys) {
      const leiter = d.personen.find((p) => p.id === k);
      const bs = aktive.filter((b) => b.polierId === k && imZeitraumIds.has(b.id)).map((b) => b.kst);
      g.push({ key: `k:${k}`, titel: leiter ? `Kolonne ${voll(leiter)}` : 'ohne Polier (Lager, Regie)', zusatz: bs.length ? bs.join(', ') : undefined, personen: sortKol(k, kol.get(k)!) });
    }
    return g;
  })();

  // ---------- Raster ----------
  const keysVon = (dim: Dim) => (dim === 'b' ? bsZeilen.map((b) => b.id) : dim === 'r' ? resListe.map((r) => r.id) : tage);
  const zKeys = keysVon(zDim);
  const sKeys = keysVon(sDim);
  const breite = (dim: Dim, erste: boolean) => (erste ? (dim === 'b' ? 180 : dim === 'r' ? 160 : 100) : dim === 't' ? (kompakt ? 54 : 104) : dim === 'b' ? 120 : 92);
  const spalten = `${breite(zDim, true)}px repeat(${sKeys.length}, minmax(${breite(sDim, false)}px, 1fr)) 84px`;
  const minBreite = breite(zDim, true) + sKeys.length * breite(sDim, false) + 84;
  const ctxVon = (zk: string, sk: string): Ctx => ({ [zDim]: zk, [sDim]: sk }) as Ctx;
  const dimText = (dim: Dim) => (dim === 'b' ? 'Baustelle' : dim === 't' ? 'Tag' : e.tab === 'g' ? 'Gerät' : 'Person');
  const resWort = e.tab === 'g' ? 'Geräte' : 'Personen';

  const zeilenMitGruppen: ReactNode[] = [];
  let letzteGruppe = '';
  for (const zk of zKeys) {
    if (zDim === 'r') {
      const g = alleRes.find((x) => x.id === zk)!.gruppe;
      if (g !== letzteGruppe) {
        letzteGruppe = g;
        const f = e.tab === 'nu' ? d.firmen.find((x) => x.name === g) : undefined;
        const ug = f?.unterlagen.filter((u) => u.status === 'abgelaufen' || u.status === 'fehlt').length ?? 0;
        zeilenMitGruppen.push(<div key={`g-${g}`} className="gruppe-kopf" style={{ gridColumn: '1 / -1' }}>{g} <span className="klein">· {resListe.filter((r) => r.gruppe === g).length}{f ? ` · Unterlagen ${ug ? `${ug} ungültig` : 'in Ordnung'}` : ''}</span></div>);
      }
    }
    zeilenMitGruppen.push(
      <Fragment key={zk}>
        <div className={`zk${zDim === 't' && zk === d.heute ? ' heute' : ''}`} {...kopfAblage(zDim, zk)} data-ziel={ueber === `k-${zk}` ? 'ja' : undefined}>{kopf(zDim, zk, true)}</div>
        {sKeys.map((sk) => zelle(ctxVon(zk, sk)))}
        <div className="summe">{summe(zDim, zk, sDim, sKeys)}</div>
      </Fragment>,
    );
  }

  // ---------- Pool ----------
  const gruppenImPool = gruppenOrdnung.filter((g) => alleRes.some((r) => r.gruppe === g && (!e.gruppe || g === e.gruppe)));
  const poolStatus = (r: Res) => {
    if (feiertag(stich)) return 'Feiertag';
    const ab = abw(r, stich);
    if (ab) return ab;
    const bl = bel(r, stich);
    const tmn = r.art === 'p' ? termineAm(d, r.id, stich) : [];
    if (!bl.length) return tmn.length ? `frei, Termin ${tmn[0].von}` : 'frei';
    if (bl.length === 1 && bl[0].h) return `${bl[0].h === 'vm' ? 'NM' : 'VM'} frei`;
    return bl.map((x) => baustelle(d, x.b)?.kst).join(' / ');
  };
  const istGewaehlt = (z: Zug) => JSON.stringify(z) === JSON.stringify(wahl);
  const waehle = (z: Zug) => setWahl(istGewaehlt(z) ? undefined : z);
  const wahlText = !wahl ? '' : wahl.typ === 'res' ? alleRes.find((r) => r.id === wahl.id)?.name ?? '' : wahl.typ === 'kolonne' ? `Kolonne ${voll(person(d, wahl.polierId))}` : wahl.typ === 'bs' ? `Baustelle ${baustelle(d, wahl.id)?.kst}` : '';
  useEffect(() => { setWahl(undefined); }, [e.tab, e.ansicht, e.tausch]);

  const tagWahl = tageZr.length > 1 && ohne !== 't' && (
    tageZr.length <= 10
      ? <div className="reiter" role="group" aria-label="Tag für die Übersicht">{tageZr.map((t) => <button key={t} type="button" aria-pressed={t === stich} onClick={() => setPoolTag(t)}>{wtKurz(t)} {tm(t)}</button>)}</div>
      : <select className="pc-in" aria-label="Tag für die Übersicht" value={stich} onChange={(ev) => setPoolTag(ev.target.value)}>{tageZr.map((t) => <option key={t} value={t}>{wtKurz(t)} {tm(t)}</option>)}</select>
  );

  const pool = !darf ? null : ohne === 'r' ? (
    poolZu ? <button type="button" className="pool-zu" aria-expanded="false" onClick={() => setz({ poolZu: false })}><span aria-hidden="true">›</span> {e.tab === 'g' ? 'Freie Geräte' : 'Wer ist frei?'}</button> :
    <section className="pc-karte dispo-pool" aria-label="Wer und was ist frei?">
      <div className="pk-reihe zwischen">
        <h2>{e.tab === 'g' ? 'Welche Geräte sind frei?' : e.tab === 'nu' ? 'Welche Nachunternehmer sind frei?' : 'Wer ist frei?'} <span className="klein">· {wtKurz(stich)} {tm(stich)}</span></h2>
        <button type="button" className="pk klein" aria-expanded="true" title="Seitenleiste einklappen" onClick={() => setz({ poolZu: true })}>‹</button>
      </div>
      {tagWahl}
      {e.tab === 'p' && (
        <div><strong className="klein">Ganze Kolonne</strong><br />
          {poliere.map((p) => { const k = kolonne(p.id, stich); const z: Zug = { typ: 'kolonne', polierId: p.id }; return <PoolPille key={p.id} klasse="kolonne" gesperrt={!k.length} an={istGewaehlt(z)} titel={k.map((id) => voll(person(d, id))).join(', ')} onClick={() => waehle(z)} zieh={k.length ? ziehbar(z, `Kolonne ${voll(p)}`) : {}}>Kolonne {p.nachname} <span className="klein">· {k.length} Personen</span></PoolPille>; })}
        </div>
      )}
      {gruppenImPool.map((g) => {
        const f = e.tab === 'nu' ? d.firmen.find((x) => x.name === g) : undefined;
        const ug = f?.unterlagen.filter((u) => u.status === 'abgelaufen' || u.status === 'fehlt').length ?? 0;
        const liste = sortiert(alleRes.filter((r) => r.gruppe === g && (!e.nurFreie || leer(r, stich))));
        if (!liste.length) return null;
        return (
          <div key={g}><strong className="klein">{g} · {liste.length}{f ? <> · <span className={ug ? 'rot-text' : ''}>Unterlagen {ug ? `${ug} ungültig` : 'in Ordnung'}</span></> : null}</strong><br />
            {liste.map((r) => { const z: Zug = { typ: 'res', art: r.art, id: r.id }; const st = poolStatus(r); return <PoolPille key={r.id} klasse={st === 'frei' ? 'ist-frei' : ''} an={istGewaehlt(z)} titel={r.warn} onClick={() => waehle(z)} zieh={ziehbar(z, r.name)}>{r.warn ? '! ' : ''}{r.kurz} <span className="klein">· {st}</span></PoolPille>; })}
          </div>
        );
      })}
      {e.tab === 'nu' && <Link to="/pc/nu" className="link klein">Helfer oder Lohnleister anlegen ›</Link>}
      {wahl && <div className="meldung blau">Ausgewählt: <strong>{wahlText}</strong>. Jetzt in der Tabelle auf „+ hier“ klicken. <button type="button" className="link" onClick={() => setWahl(undefined)}>Auswahl aufheben</button></div>}
    </section>
  ) : ohne === 'b' ? (
    <section className="pc-karte dispo-pool" aria-label="Baustellen">
      <h2>Baustellen</h2>
      <span className="klein">Baustelle ziehen und bei {e.tab === 'g' ? 'Gerät' : 'Person'} und Tag ablegen, oder anklicken und dann auf „+ hier“ klicken. Auf den Namen ablegen = an allen Tagen im Zeitraum.</span>
      <div>{bsGefiltert.map((b) => { const z: Zug = { typ: 'bs', id: b.id }; return <PoolPille key={b.id} an={istGewaehlt(z)} onClick={() => waehle(z)} zieh={ziehbar(z, b.kst)}><strong>{b.kst}</strong> <span className="klein">{b.strasse}</span></PoolPille>; })}</div>
      {wahl && <div className="meldung blau">Ausgewählt: <strong>{wahlText}</strong>. Jetzt in der Tabelle auf „+ hier“ klicken. <button type="button" className="link" onClick={() => setWahl(undefined)}>Auswahl aufheben</button></div>}
    </section>
  ) : (
    <div className="meldung blau">Ein Klick in ein Feld teilt {e.tab === 'g' ? 'das Gerät' : 'die Person'} an diesem Tag dort ein (von einer anderen Baustelle wird umgesetzt). Ein Klick auf ✓ nimmt die Einteilung wieder heraus.</div>
  );

  const ansichtText: Record<Ansicht, string> = { zs: 'Zeitstrahl je Person', bt: 'Baustellen × Tage', rt: `${resWort} × Tage`, br: `Baustellen × ${resWort} (ein Tag)` };
  const zaehl = (tab: Tab) => resVon(tab).length;

  const hilfe = (
    <InfoKnopf titel="Bedienung der Disposition">
      {zs ? <>
        <strong>Zeitstrahl</strong>
        <span>Ziehen in einer leeren Zeile = neuer Einsatz (mit Formular). Balken in der Mitte ziehen = verschieben, auch auf eine andere Person; mit Strg = kopieren. Ränder ziehen = länger oder kürzer. Klick oder Enter auf einen Balken = bearbeiten. Ohne Maus: Tag in der Zeile mit Tab ansteuern und Enter drücken.</span>
        <span>Pinsel: Baustelle wählen, dann reicht ein Klick in die Zeile. Ein Klick auf einen Tag zeigt ihn in Stunden (6–18 Uhr). Im Monat zeigen die Balken nur die Farbe; Kostenstelle, Baustelle und Zeiten stehen beim Darüberfahren oder Ansteuern mit Tab.</span>
      </> : <>
        <strong>Tabelle</strong>
        <span>Ziehen und in der Tabelle ablegen, oder anklicken und dann auf „+ hier“ klicken. Auf den Namen der Baustelle ablegen = an allen Tagen im Zeitraum. Eine eingeteilte Pille lässt sich verschieben; mit gedrückter Strg-Taste wird sie kopiert. ½ und × erscheinen beim Darüberfahren.</span>
        <span>Summen: {einheit} je Baustelle, eingeteilte und freie {wort} je Tag, Auslastung je {e.tab === 'g' ? 'Gerät' : 'Person'} (eingeteilt / verfügbare Arbeitstage).</span>
      </>}
      <strong>Zeichen</strong>
      <span><span className="dispo-pill">★ Name</span> Ansprechpartner · <span className="dispo-pill nu">Name</span> Nachunternehmer · <span className="dispo-pill warn">! Name</span> NU mit ungültigen Unterlagen · <span className="dispo-pill konflikt">Name</span> eingeteilt, aber abwesend · <span className="dispo-pill geraet">Gerät ↦</span> Gerät wird am nächsten Arbeitstag umgesetzt · <span className="dispo-pill neu">Name</span> geändert, noch nicht gesendet · <span className="dispo-pill">Name · VM</span> nur vormittags (7:00–12:00)</span>
      <span className="ruhig">Abwesenheiten kommen aus der App oder aus <Link className="link" to="/pc/abwesenheiten">Abwesenheiten</Link>. Mit „Änderungen senden“ bekommen die Betroffenen mit App eine Mitteilung; wer kein Smartphone hat, wird über den Polier informiert.</span>
    </InfoKnopf>
  );

  return (
    <PcSeite titel="Disposition" fenster pfad={`Baustellen · ${darf ? 'einteilen: Geschäftsleitung, Oberbauleitung, Bauleitung (eigene Baustellen)' : 'nur lesen'}`} rechts={
      <div className="pk-reihe">
        <Pk klein onClick={() => schritt(-1)} titel="zurück">‹</Pk>
        <strong className="zr-text">{zrText}</strong>
        <Pk klein onClick={() => schritt(1)} titel="vor">›</Pk>
        <Pk klein onClick={() => { setAnker(d.heute); setPoolTag(d.heute); if (zoom) setZoom(d.heute); }}>Heute</Pk>
        {darf && <Pk farbe="blau" gesperrt={!geaendert} onClick={() => { a.dispoSenden(); zeige('Änderungen gesendet. Die betroffenen Personen mit App haben eine Mitteilung bekommen, die anderen informiert der Polier.'); }}>Änderungen senden{geaendert ? ` (${geaendert})` : ''}</Pk>}
      </div>}
      leiste={<>
        <Reiter label="Was einteilen" wert={e.tab} setWert={(tab) => { setz({ tab, gruppe: '' }); setZoom(undefined); }} optionen={[
          { wert: 'p', text: <>Personal <span className="klein">{zaehl('p')}</span></> },
          { wert: 'nu', text: <>NU <span className="klein">{zaehl('nu')}</span></> },
          { wert: 'g', text: <>Geräte <span className="klein">{zaehl('g')}</span></> },
        ]} />
        <Reiter label="Darstellung" wert={zs ? 'zs' : 'bt'} setWert={(w) => { setz(w === 'zs' ? { ansicht: 'zs', tab: 'p', gruppe: e.tab === 'p' ? e.gruppe : '', tausch: false } : { ansicht: 'bt', tausch: false }); setZoom(undefined); }} optionen={[
          { wert: 'zs', text: 'Zeitstrahl' }, { wert: 'bt', text: 'Baustellen × Woche' },
        ]} />
        {ohne !== 't' && <Reiter label="Zeitraum" wert={zs && e.zr === 'tag' ? 'woche' : e.zr} setWert={(zr) => { setz({ zr }); setZoom(undefined); }} optionen={[
          ...(zs ? [] : [{ wert: 'tag' as Zr, text: 'Tag' }]), { wert: 'woche', text: 'Woche' }, { wert: '2w', text: '2 Wo.' }, { wert: 'monat', text: 'Monat' },
        ]} />}
        <span className="trenner" aria-hidden="true" />
        <input className="pc-in" type="search" placeholder={e.tab === 'g' ? 'Gerät suchen' : 'Person suchen'} aria-label="Suche" value={suche} onChange={(ev) => setSuche(ev.target.value)} />
        <select className="pc-in" aria-label="Polier" value={e.polier} onChange={(ev) => setz({ polier: ev.target.value })}>
          <option value="">alle Poliere</option>
          {poliere.map((p) => <option key={p.id} value={p.id}>Polier {voll(p)}</option>)}
        </select>
        <select className="pc-in" aria-label={e.tab === 'nu' ? 'Firma' : e.tab === 'g' ? 'Art' : 'Qualifikation'} value={e.gruppe} onChange={(ev) => setz({ gruppe: ev.target.value })}>
          <option value="">{e.tab === 'nu' ? 'alle Firmen' : e.tab === 'g' ? 'alle Arten' : 'alle Qualifikationen'}</option>
          {gruppenOrdnung.filter((g) => alleRes.some((r) => r.gruppe === g)).map((g) => <option key={g} value={g}>{g}</option>)}
        </select>
        <Aufklapper titel="Weitere Einstellungen" knopf={<>Ansicht ▾</>}>
          <label className="klein"><input type="checkbox" checked={e.nurFreie} onChange={(ev) => setz({ nurFreie: ev.target.checked })} /> nur Freie</label>
          {hatEigene && <label className="klein"><input type="checkbox" checked={e.nurMeine} onChange={(ev) => setz({ nurMeine: ev.target.checked })} /> nur meine Baustellen</label>}
          {!zs && <label className="klein"><input type="checkbox" checked={e.alleBs} onChange={(ev) => setz({ alleBs: ev.target.checked })} /> auch Baustellen ohne Einteilung</label>}
          {zs && <>
            <span className="klein"><strong>Zeilen</strong></span>
            <Reiter label="Zeilenhöhe" wert={kompaktZs ? 'kompakt' : 'normal'} setWert={(w) => setz({ zeilen: w })} optionen={[{ wert: 'kompakt', text: 'kompakt' }, { wert: 'normal', text: 'normal' }]} />
            <span className="klein"><strong>Gruppen</strong></span>
            <Reiter label="Gruppen" wert={e.gruppierung ?? 'kolonne'} setWert={(w) => setz({ gruppierung: w })} optionen={[{ wert: 'kolonne', text: 'nach Kolonne' }, { wert: 'quali', text: 'nach Qualifikation' }]} />
          </>}
          <span className="klein"><strong>Weitere Ansichten</strong></span>
          <Reiter label="Ansicht" wert={ansicht} setWert={(w) => { setz({ ansicht: w, tausch: false }); setZoom(undefined); }} optionen={((e.tab === 'p' ? ['zs', 'bt', 'br'] : ['bt', 'rt', 'br']) as Ansicht[]).map((w) => ({ wert: w, text: ansichtText[w] }))} />
          {!zs && <Pk klein titel="Zeilen und Spalten tauschen" onClick={() => setz({ tausch: !e.tausch })}>⇄ Achsen tauschen</Pk>}
          {!standard && <button type="button" className="link klein" onClick={() => { setz({ ansicht: e.tab === 'p' ? 'zs' : 'bt', tausch: false, zr: 'woche' }); setZoom(undefined); }}>Standardansicht</button>}
        </Aufklapper>
        <span className="schieb" />
        <Zaehler zahl={offeneNachrichten.length} text="Nachricht" farbe="blau" rechts>
          {offeneNachrichten.map((n) => (
            <div key={n.id} className="pk-reihe zwischen" style={{ flexWrap: 'nowrap' }}>
              <span><strong>{kurzName(person(d, n.von))}</strong>{n.baustelleId ? ` (${baustelle(d, n.baustelleId)?.kst})` : ''}, {n.zeit.slice(0, 10) === d.heute ? 'heute' : tm(n.zeit.slice(0, 10))} {uhr(n.zeit)}: „{n.text}“</span>
              {darf && <Pk klein onClick={() => a.nachrichtErledigt(n.id)}>✓ Erledigt</Pk>}
            </div>
          ))}
        </Zaehler>
        <Zaehler zahl={krankOffen.length} text="krank, unbestätigt" farbe={krankOffen.some((x) => krankUeberfaellig(d, x)) ? 'rot' : 'orange'} rechts>
          <strong>Vorab-Meldung aus der App, Anruf beim Vorgesetzten fehlt</strong>
          <ul>{krankOffen.map((x) => <li key={x.id}>{voll(person(d, x.personId))} ab {tm(x.von)}, Anruf bei {voll(person(d, x.anrufBei!))}{krankUeberfaellig(d, x) ? `, unbestätigt seit ${KRANK_PRUEFEN_AB}` : ''}{krankSpaet(x) ? ', spät gemeldet' : ''}</li>)}</ul>
        </Zaehler>
        <Zaehler zahl={konflikte.length} text={konflikte.length === 1 ? 'Konflikt' : 'Konflikte'} farbe="rot" rechts>
          <strong>Konflikte im Zeitraum</strong>
          <ul>{konflikte.slice(0, 60).map((k, i) => <li key={i}><strong>{k.name}:</strong> {k.text}</li>)}</ul>
        </Zaehler>
        <Zaehler zahl={umsetzen.length} text="umsetzen" farbe="orange" rechts>
          <strong>Gerät wechselt am nächsten Arbeitstag die Baustelle</strong>
          <ul>{umsetzen.map((k) => <li key={k}>{k}</li>)}</ul>
        </Zaehler>
        {hilfe}
      </>}>
      {toast}
      {zs ? (
        <Zeitstrahl gruppen={zsGruppen} tage={tageZr} baustellen={aktive.filter((b) => darfBs(b.id))}
          schreibt={darf} darfBs={darfBs} zeige={zeige} kompakt={kompaktZs}
          zoom={zoom} setZoom={(t) => { setZoom(t); if (t) setAnker(t); }} />
      ) : (
        <div className={`dispo-flaeche${darf && ohne !== 't' ? ` dispo-arbeit${poolZu ? ' pool-eingeklappt' : ''}` : ''}`}>
          {pool}
          {zKeys.length === 0 || sKeys.length === 0 ? (
            <div className="meldung">Keine Einträge für diese Auswahl. {zDim === 'b' || sDim === 'b' ? 'Unter „Ansicht ▾“ lassen sich auch Baustellen ohne Einteilung zeigen.' : 'Filter oder Suche lockern.'}</div>
          ) : (
            <div className="plan-scroll">
              <div className={`woche-raster dispo-raster knapp${kompakt ? ' kompakt' : ''}`} style={{ gridTemplateColumns: spalten, minWidth: minBreite }}>
                <div className="kz ecke kopfz">{dimText(zDim)} ↓ · {dimText(sDim)} →</div>
                {sKeys.map((sk) => <div key={sk} className={`kz kopfz${sDim === 't' && sk === d.heute ? ' heute' : ''}`} {...kopfAblage(sDim, sk)} data-ziel={ueber === `k-${sk}` ? 'ja' : undefined}>{kopf(sDim, sk, false)}</div>)}
                <div className="kz kopfz">Summe</div>
                {zeilenMitGruppen}
                <div className="kz">Summe</div>
                {sKeys.map((sk) => <div key={sk} className="summe fuss">{summe(sDim, sk, zDim, zKeys)}</div>)}
                <div className="summe fuss" />
              </div>
            </div>
          )}
        </div>
      )}
    </PcSeite>
  );
}

