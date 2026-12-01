// Zeitstrahl der Disposition: je Person eine Zeile, jeder Einsatz ein farbiger Balken.
// Woche / 2 Wochen / Monat in Tagen, ein Klick auf einen Tag zeigt ihn in Stunden (6–18 Uhr, 15-Minuten-Raster).
// Bedienung mit der Maus (ziehen, Ränder ziehen, Strg = kopieren) oder ohne Ziehen über Klick und Formular.

import { Fragment, memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import { useDaten } from '../../domain/store';
import { ART_FARBE, ART_TEXT, TERMIN_ARTEN, abwArt, abwKurz, abwesenheitAm, baustelle, einsaetzeAm, terminFarbArt, terminIstAbwesenheit, type DispoArt, einsatzKey, termineAm, terminArtText, ueberschneidungen, voll } from '../../domain/sel';
import { HALB_ZEIT, arbeitstagZeit, einsatzMin, feiertag, hhmmVon, minVon, tm, wtKurz } from '../../domain/zeit';
import type { Baustelle, Einteilung, Person, Termin, TerminArt } from '../../domain/types';

type Einsatz = Pick<Einteilung, 'baustelleId' | 'haelfte' | 'von' | 'bis'>;
const TAG_VON = 6 * 60;
const TAG_BIS = 18 * 60;
const SPANNE = TAG_BIS - TAG_VON;
const RASTER = 15;
const STUNDEN = Array.from({ length: (TAG_BIS - TAG_VON) / 60 }, (_, i) => TAG_VON / 60 + i);

interface Balken {
  key: string;
  pid: string;
  art: 'einsatz' | 'termin';
  /** Tag-Indizes (Woche) */
  i0: number;
  i1: number;
  /** Lage in Prozent der Spur */
  links: number;
  breite: number;
  bid?: string;
  /** ganzer Tag ohne Uhrzeit (Lauf über mehrere Tage möglich) */
  ganz: boolean;
  einsatz?: Einsatz;
  termin?: Termin;
  m: [number, number];
  text: string;
  titel: string;
  konflikt?: string;
  /** Kostenstelle und Straße für Titel und Vorlesen */
  ort?: string;
  /** Baustellenwechsel gegenüber dem Einsatz davor */
  wechsel?: boolean;
  /** liegt auf einem Tag mit Abwesenheit (nur Rahmen, die Abwesenheit bleibt sichtbar) */
  aufAbw?: boolean;
}
type Modus = 'neu' | 'move' | 'links' | 'rechts';
interface Zug { modus: Modus; pid: string; zielPid: string; start: number; cur: number; rect: DOMRect; balken?: Balken; bewegt: boolean; kopie: boolean; x0: number }
interface Formular {
  art: 'einsatz' | 'termin';
  neu: boolean;
  pid: string;
  bid: string;
  tagVon: string;
  tagBis: string;
  ganz: boolean;
  von: string;
  bis: string;
  terminArt: TerminArt;
  text: string;
  quelle?: Balken;
}

const gleich = (x: Einsatz, y: Einsatz) => x.baustelleId === y.baustelleId && (x.haelfte ?? '') === (y.haelfte ?? '') && (x.von ?? '') === (y.von ?? '') && (x.bis ?? '') === (y.bis ?? '');
const pz = (min: number) => Math.min(100, Math.max(0, ((min - TAG_VON) / SPANNE) * 100));

export interface ZsGruppe { key: string; titel: string; zusatz?: string; personen: Person[] }
export interface ZeitstrahlProps {
  /** Zeilen in Gruppen (Kolonne, Freie, Qualifikation); einklappbar */
  gruppen: ZsGruppe[];
  tage: string[];
  /** wählbare Baustellen (Formular, Pinsel) */
  baustellen: Baustelle[];
  schreibt: boolean;
  darfBs: (bid: string) => boolean;
  zeige: (t: string, farbe?: 'gruen' | 'orange' | 'rot' | 'blau') => void;
  zoom?: string;
  setZoom: (t?: string) => void;
  kompakt: boolean;
}

type AbwBlock = { links: number; breite: number; text: string; i1: number };
const ZU_SPEICHER = 'stundenerfassung-dispo-zu';
const zuLaden = (): string[] => { try { const x = JSON.parse(localStorage.getItem(ZU_SPEICHER) ?? '[]'); return Array.isArray(x) ? x : []; } catch { return []; } };

export function Zeitstrahl({ gruppen, tage, baustellen, schreibt, darfBs, zeige, zoom, setZoom, kompakt }: ZeitstrahlProps) {
  const { d, a } = useDaten();
  const personen = useMemo(() => gruppen.flatMap((g) => g.personen), [gruppen]);
  const [zu, setZu] = useState<string[]>(zuLaden);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [spurPx, setSpurPx] = useState(1200);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSpurPx(Math.max(300, el.clientWidth - 200)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => { try { localStorage.setItem(ZU_SPEICHER, JSON.stringify(zu)); } catch { /* nur Komfort */ } }, [zu]);
  const umklappen = (k: string) => setZu((x) => (x.includes(k) ? x.filter((y) => y !== k) : [...x, k]));
  const tagModus = !!zoom && tage.includes(zoom);
  const N = tage.length;
  const [zug, setZug] = useState<Zug>();
  const zugRef = useRef<Zug | undefined>(undefined);
  const [form, setForm] = useState<Formular>();
  const [pinsel, setPinsel] = useState<string>();

  // ---------- Balken berechnen ----------
  const bName = (bid?: string) => baustelle(d, bid)?.kst ?? '?';
  const tagPx = Math.max(spurPx, N * (N > 10 ? 40 : 110)) / Math.max(1, N);
  const konfliktTag = (p: Person, t: string) => {
    const ab = abwesenheitAm(d, p.id, t) ?? (feiertag(t) ? `Feiertag (${feiertag(t)})` : undefined);
    return ab;
  };
  const balkenVon = (p: Person): Balken[] => {
    const l: Balken[] = [];
    const tl = tagModus ? [zoom!] : tage;
    let lauf: Balken | undefined;
    tl.forEach((t, i) => {
      const es = einsaetzeAm(d, p.id, t);
      const ab = konfliktTag(p, t);
      const ueber = ueberschneidungen(d, p.id, t);
      // An Tagen mit Abwesenheit wird der Lauf getrennt: die Abwesenheit bleibt sichtbar, der Einsatz ist nur umrandet
      const ganz = !tagModus && !ab && es.length === 1 && !es[0].von && !es[0].haelfte;
      if (lauf && !(ganz && lauf.bid === es[0].baustelleId && lauf.i1 === i - 1)) { l.push(lauf); lauf = undefined; }
      if (ganz) {
        const e = es[0];
        if (lauf) { lauf.i1 = i; lauf.breite = ((lauf.i1 - lauf.i0 + 1) / N) * 100; if (ab && !lauf.konflikt) lauf.konflikt = `ab ${tm(t)}: ${ab}`; }
        else lauf = { key: einsatzKey(e), pid: p.id, art: 'einsatz', i0: i, i1: i, links: (i / N) * 100, breite: (1 / N) * 100, bid: e.baustelleId, ganz: true, einsatz: e, m: einsatzMin(e), text: '', titel: '', konflikt: ab ? `${tm(t)}: ${ab}` : undefined };
        return;
      }
      for (const e of es) {
        const m = einsatzMin(e);
        const k = einsatzKey(e);
        const konflikt = ab ? `${tm(t)}: ${ab}` : ueber.has(k) ? 'Uhrzeiten überschneiden sich' : undefined;
        const aufAbw = !!ab;
        const links = tagModus ? pz(m[0]) : ((i + pz(m[0]) / 100) / N) * 100;
        const breite = tagModus ? pz(m[1]) - pz(m[0]) : ((pz(m[1]) - pz(m[0])) / 100 / N) * 100;
        const zeit = e.von ? `${e.von}–${e.bis}` : e.haelfte ? `${e.haelfte.toUpperCase()} ${HALB_ZEIT[e.haelfte].join('–')}` : 'ganzer Tag';
        l.push({ key: k, pid: p.id, art: 'einsatz', i0: i, i1: i, links, breite, bid: e.baustelleId, ganz: false, aufAbw, einsatz: e, m, text: tagModus ? `${bName(e.baustelleId)} · ${zeit}` : N > 10 && (breite / 100) * N * tagPx < 66 ? '' : bName(e.baustelleId), titel: `${tm(t)}, ${zeit}`, konflikt });
      }
    });
    if (lauf) l.push(lauf);
    for (const b of l) if (b.ganz) {
      const bs = baustelle(d, b.bid);
      const tx = b.i0 === b.i1 ? `${wtKurz(tage[b.i0])} ${tm(tage[b.i0])}` : `${wtKurz(tage[b.i0])} ${tm(tage[b.i0])} – ${wtKurz(tage[b.i1])} ${tm(tage[b.i1])}`;
      b.text = b.i1 > b.i0 || N <= 10 ? `${bs?.kst ?? '?'}${b.i1 > b.i0 && N <= 5 ? ` ${bs?.strasse ?? ''}` : ''}` : bs?.kst ?? '?';
      b.titel = `${tx}, ganzer Tag`;
      if (N > 10) b.text = (b.i1 - b.i0 + 1) * tagPx >= 66 ? bs?.kst ?? '' : '';
      if (b.konflikt && b.i1 > b.i0) b.text += ` · ${b.konflikt}`;
    }
    // Termine
    tl.forEach((t, i) => {
      const ab = konfliktTag(p, t);
      const ueber = ueberschneidungen(d, p.id, t);
      for (const x of termineAm(d, p.id, t)) {
        const m: [number, number] = [minVon(x.von), minVon(x.bis)];
        const links = tagModus ? pz(m[0]) : ((i + pz(m[0]) / 100) / N) * 100;
        const breite = Math.max(tagModus ? 1.5 : 0.6, tagModus ? pz(m[1]) - pz(m[0]) : ((pz(m[1]) - pz(m[0])) / 100 / N) * 100);
        l.push({ key: x.id, pid: p.id, art: 'termin', i0: i, i1: i, links, breite, bid: x.baustelleId, ganz: false, termin: x, m, text: terminIstAbwesenheit(x.art) ? (kompakt || N > 10) && !tagModus ? 'Arzt' : `Arzt ${x.von}–${x.bis}${tagModus && x.text ? `: ${x.text}` : ''}` : kompakt && !tagModus ? '◷' : `${terminArtText(x.art)}${tagModus && x.text ? `: ${x.text}` : ''}`, titel: `${tm(t)}, Termin ${x.von}–${x.bis}`, konflikt: ab ?? (ueber.has(x.id) ? 'Uhrzeiten überschneiden sich' : undefined) });
      }
    });
    for (const b of l) { const x = baustelle(d, b.bid); if (x) b.ort = `${x.kst} ${x.strasse}`; }
    // Baustellenwechsel: Einsatz auf einer anderen Baustelle als der Einsatz davor
    const folge = l.filter((b) => b.art === 'einsatz').sort((x, y) => x.i0 - y.i0 || x.m[0] - y.m[0]);
    for (let k = 1; k < folge.length; k++) if (folge[k].bid !== folge[k - 1].bid) { folge[k].wechsel = true; folge[k].titel += `, Wechsel von ${bName(folge[k - 1].bid)}`; }
    return l;
  };
  const abwBloecke = (p: Person): AbwBlock[] => {
    if (tagModus) { const ab = konfliktTag(p, zoom!); return ab ? [{ links: 0, breite: 100, text: ab, i1: 0 }] : []; }
    const r: AbwBlock[] = [];
    tage.forEach((t, i) => {
      const ab = konfliktTag(p, t);
      if (!ab) return;
      const l = r[r.length - 1];
      if (l && l.text === ab && l.i1 === i - 1) { l.i1 = i; l.breite += 100 / N; } else r.push({ links: (i / N) * 100, breite: 100 / N, text: ab, i1: i });
    });
    return r;
  };

  // ---------- Änderungen sammeln (ein Aufruf je Person und Tag) ----------
  const plan = () => {
    const m = new Map<string, Einsatz[]>();
    const fehler: string[] = [];
    const hinweise: string[] = [];
    const get = (pid: string, t: string) => {
      const k = `${pid}|${t}`;
      if (!m.has(k)) m.set(k, einsaetzeAm(d, pid, t).map(({ baustelleId, haelfte, von, bis }) => ({ baustelleId, haelfte, von, bis })));
      return m.get(k)!;
    };
    const pruef = (pid: string, t: string, bid?: string) => {
      const p = personen.find((x) => x.id === pid) ?? d.personen.find((x) => x.id === pid)!;
      if (feiertag(t)) return `${tm(t)} ist ein Feiertag`;
      const ab = abwesenheitAm(d, pid, t);
      if (ab) return `${voll(p)} ist am ${tm(t)} abwesend (${ab})`;
      if (bid && !darfBs(bid)) return `${bName(bid)} ist nicht Ihre Baustelle`;
      return undefined;
    };
    const fremd = (l: Einsatz[]) => l.find((x) => !darfBs(x.baustelleId));
    /** zeitlose Einsätze (ganzer Tag, „½“) um ein Zeitfenster herum kürzen */
    const schneiden = (pid: string, t: string, nv: number, ne: number, ausser?: string) => {
      const l = get(pid, t);
      const neu: Einsatz[] = [];
      for (const x of l) {
        if (x.von || x.baustelleId === ausser) { neu.push(x); continue; }
        const [v, e] = einsatzMin({ ...x, datum: t });
        if (ne <= v || nv >= e) { neu.push(x); continue; }
        if (!darfBs(x.baustelleId)) { fehler.push(`${bName(x.baustelleId)} ist nicht Ihre Baustelle`); neu.push(x); continue; }
        if (nv - v >= 30) neu.push({ baustelleId: x.baustelleId, von: hhmmVon(v), bis: hhmmVon(nv) });
        if (e - ne >= 30) neu.push({ baustelleId: x.baustelleId, von: hhmmVon(ne), bis: hhmmVon(e) });
        hinweise.push(`${bName(x.baustelleId)} am ${tm(t)} gekürzt`);
      }
      m.set(`${pid}|${t}`, neu);
    };
    return {
      fehler,
      ganz(pid: string, t: string, bid: string) {
        const f = pruef(pid, t, bid);
        if (f) return void fehler.push(f);
        const fr = fremd(get(pid, t).filter((x) => x.baustelleId !== bid));
        if (fr) return void fehler.push(`${tm(t)}: ${bName(fr.baustelleId)} ist nicht Ihre Baustelle`);
        m.set(`${pid}|${t}`, [{ baustelleId: bid }]);
      },
      dazu(pid: string, t: string, e: Einsatz) {
        const f = pruef(pid, t, e.baustelleId);
        if (f) return void fehler.push(f);
        if (e.von && e.bis) schneiden(pid, t, minVon(e.von), minVon(e.bis));
        get(pid, t).push(e);
      },
      weg(pid: string, t: string, wo: (x: Einsatz) => boolean) {
        const l = get(pid, t);
        const raus = l.filter(wo);
        const fr = fremd(raus);
        if (fr) return void fehler.push(`${tm(t)}: ${bName(fr.baustelleId)} ist nicht Ihre Baustelle`);
        m.set(`${pid}|${t}`, l.filter((x) => !wo(x)));
      },
      schneiden,
      pruef,
      fertig(ok?: string) {
        for (const [k, l] of m) {
          const [pid, t] = k.split('|');
          const alt = einsaetzeAm(d, pid, t);
          if (alt.length === l.length && alt.every((x) => l.some((y) => gleich(x, y)))) continue;
          a.einteilungSetzen(pid, t, l);
        }
        if (fehler.length) zeige(`${fehler.length === 1 ? 'Nicht übernommen' : `${fehler.length}× nicht übernommen`}: ${[...new Set(fehler)].slice(0, 3).join(' · ')}`, 'orange');
        else if (hinweise.length) zeige(`${ok ? `${ok} ` : ''}${[...new Set(hinweise)].slice(0, 3).join(' · ')}.`, 'blau');
        else if (ok) zeige(ok);
      },
    };
  };

  // ---------- Aktionen ----------
  const tagIdx = (t: string) => tage.indexOf(t);
  const zwischen = (von: string, bis: string) => tage.filter((t) => t >= (von < bis ? von : bis) && t <= (von < bis ? bis : von));
  const quelleEntfernen = (P: ReturnType<typeof plan>, b: Balken) => {
    if (b.art !== 'einsatz') return;
    if (b.ganz) for (let i = b.i0; i <= b.i1; i++) P.weg(b.pid, tage[i], (x) => x.baustelleId === b.bid && !x.von && !x.haelfte);
    else P.weg(b.pid, tagModus ? zoom! : tage[b.i0], (x) => gleich(x, b.einsatz!));
  };
  const terminTag = (x: Termin, pid: string, datum: string, von: number, bis: number, kopie: boolean) => {
    const P = plan();
    const f = P.pruef(pid, datum);
    if (f) return zeige(`Nicht übernommen: ${f}`, 'orange');
    if (!x.baustelleId) P.schneiden(pid, datum, von, bis);
    a.terminSpeichern({ ...x, id: kopie ? undefined : x.id, personId: pid, datum, von: hhmmVon(von), bis: hhmmVon(bis) });
    P.fertig();
  };

  const verschieben = (b: Balken, zielPid: string, delta: number, kopie: boolean) => {
    if (b.art === 'termin') {
      const x = b.termin!;
      if (tagModus) {
        const dauer = b.m[1] - b.m[0];
        const v = Math.min(Math.max(b.m[0] + delta, 0), 24 * 60 - dauer);
        return terminTag(x, zielPid, x.datum, v, v + dauer, kopie);
      }
      const j = b.i0 + delta;
      if (j < 0 || j >= N) return zeige('Ziel liegt außerhalb des Zeitraums.', 'orange');
      return terminTag(x, zielPid, tage[j], b.m[0], b.m[1], kopie);
    }
    const P = plan();
    if (tagModus) {
      const dauer = b.m[1] - b.m[0];
      const v = Math.min(Math.max(b.m[0] + delta, 0), 24 * 60 - dauer);
      if (!kopie) quelleEntfernen(P, b);
      P.dazu(zielPid, zoom!, { baustelleId: b.bid!, von: hhmmVon(v), bis: hhmmVon(v + dauer) });
      return P.fertig();
    }
    if (!kopie) quelleEntfernen(P, b);
    for (let i = b.i0; i <= b.i1; i++) {
      const j = i + delta;
      if (j < 0 || j >= N) { P.fehler.push('Ziel liegt teilweise außerhalb des Zeitraums'); continue; }
      if (b.ganz) P.ganz(zielPid, tage[j], b.bid!);
      else P.dazu(zielPid, tage[j], b.einsatz!);
    }
    P.fertig();
  };

  const groesse = (b: Balken, modus: 'links' | 'rechts', delta: number) => {
    if (b.art === 'termin') {
      const v = modus === 'links' ? Math.min(b.m[0] + delta, b.m[1] - RASTER) : b.m[0];
      const e = modus === 'rechts' ? Math.max(b.m[1] + delta, b.m[0] + RASTER) : b.m[1];
      return terminTag(b.termin!, b.pid, b.termin!.datum, v, e, false);
    }
    const P = plan();
    if (tagModus) {
      const v = modus === 'links' ? Math.min(b.m[0] + delta, b.m[1] - RASTER) : b.m[0];
      const e = modus === 'rechts' ? Math.max(b.m[1] + delta, b.m[0] + RASTER) : b.m[1];
      quelleEntfernen(P, b);
      P.dazu(b.pid, zoom!, { baustelleId: b.bid!, von: hhmmVon(Math.max(0, v)), bis: hhmmVon(Math.min(24 * 60 - 1, e)) });
      return P.fertig();
    }
    const n0 = modus === 'links' ? Math.min(Math.max(0, b.i0 + delta), b.i1) : b.i0;
    const n1 = modus === 'rechts' ? Math.max(Math.min(N - 1, b.i1 + delta), b.i0) : b.i1;
    for (let i = b.i0; i <= b.i1; i++) if (i < n0 || i > n1) P.weg(b.pid, tage[i], (x) => x.baustelleId === b.bid);
    for (let i = n0; i <= n1; i++) if (i < b.i0 || i > b.i1) P.ganz(b.pid, tage[i], b.bid!);
    P.fertig();
  };

  const neuBereich = (pid: string, s0: number, s1: number) => {
    const [a0, a1] = s0 <= s1 ? [s0, s1] : [s1, s0];
    if (tagModus) {
      const v = a0;
      const e = a1 - a0 >= RASTER ? a1 : Math.min(v + 120, 24 * 60 - 1);
      if (pinsel) { const P = plan(); P.dazu(pid, zoom!, { baustelleId: pinsel, von: hhmmVon(v), bis: hhmmVon(e) }); return P.fertig(); }
      return setForm({ art: 'einsatz', neu: true, pid, bid: baustellen[0]?.id ?? '', tagVon: zoom!, tagBis: zoom!, ganz: false, von: hhmmVon(v), bis: hhmmVon(e), terminArt: 'schulung', text: '' });
    }
    if (pinsel) { const P = plan(); for (let i = a0; i <= a1; i++) P.ganz(pid, tage[i], pinsel); return P.fertig(); }
    const [v, e] = arbeitstagZeit(tage[a0]);
    setForm({ art: 'einsatz', neu: true, pid, bid: baustellen[0]?.id ?? '', tagVon: tage[a0], tagBis: tage[a1], ganz: true, von: v, bis: e, terminArt: 'schulung', text: '' });
  };

  const oeffnen = (b: Balken) => {
    if (b.art === 'termin') {
      const x = b.termin!;
      return setForm({ art: 'termin', neu: false, pid: b.pid, bid: x.baustelleId ?? '', tagVon: x.datum, tagBis: x.datum, ganz: false, von: x.von, bis: x.bis, terminArt: x.art, text: x.text ?? '', quelle: b });
    }
    const t0 = tagModus ? zoom! : tage[b.i0];
    const t1 = tagModus ? zoom! : tage[b.i1];
    const [v, e] = b.m.map(hhmmVon);
    setForm({ art: 'einsatz', neu: false, pid: b.pid, bid: b.bid!, tagVon: t0, tagBis: t1, ganz: b.ganz || (!b.einsatz?.von && !b.einsatz?.haelfte), von: v, bis: e, terminArt: 'schulung', text: '', quelle: b });
  };

  const speichern = (f: Formular, kopie: boolean) => {
    if (f.art === 'termin' || !f.ganz) {
      if (!/^\d\d:\d\d$/.test(f.von) || !/^\d\d:\d\d$/.test(f.bis) || f.von >= f.bis) return zeige('Bitte gültige Uhrzeiten eintragen (von vor bis).', 'orange');
    }
    if (f.art === 'termin') {
      const x: Termin = f.quelle?.termin ?? { id: '', personId: f.pid, datum: f.tagVon, art: f.terminArt, von: f.von, bis: f.bis };
      const neu = { ...x, art: f.terminArt, text: f.text.trim() || undefined, baustelleId: f.bid || undefined };
      terminTag({ ...neu, id: f.quelle && !kopie ? x.id : (undefined as unknown as string) }, f.pid, f.tagVon, minVon(f.von), minVon(f.bis), !f.quelle || kopie);
      return setForm(undefined);
    }
    if (!f.bid) return zeige('Bitte eine Baustelle wählen.', 'orange');
    const P = plan();
    if (f.quelle && !kopie) quelleEntfernen(P, f.quelle);
    for (const t of zwischen(f.tagVon, f.tagBis)) {
      if (f.ganz) P.ganz(f.pid, t, f.bid);
      else P.dazu(f.pid, t, { baustelleId: f.bid, von: f.von, bis: f.bis });
    }
    P.fertig(f.quelle ? 'Gespeichert.' : 'Eingeteilt.');
    setForm(undefined);
  };
  const loeschen = (f: Formular) => {
    if (!f.quelle) return;
    if (f.quelle.art === 'termin') { a.terminLoeschen(f.quelle.termin!.id); zeige('Termin gelöscht.'); }
    else { const P = plan(); quelleEntfernen(P, f.quelle); P.fertig('Einsatz herausgenommen.'); }
    setForm(undefined);
  };

  // ---------- Ziehen ----------
  const slotAus = (x: number, rect: DOMRect) => {
    const f = Math.min(0.9999, Math.max(0, (x - rect.left) / rect.width));
    return tagModus ? Math.round((TAG_VON + f * SPANNE) / RASTER) * RASTER : Math.floor(f * N);
  };
  const runter = (ev: RPointerEvent, pid: string, modus: Modus, balken?: Balken) => {
    if (!schreibt || ev.button !== 0) return;
    ev.stopPropagation();
    ev.preventDefault();
    const spur = (ev.currentTarget as HTMLElement).closest('.zs-spur') as HTMLElement;
    const rect = spur.getBoundingClientRect();
    const s = slotAus(ev.clientX, rect);
    if (pinsel && modus === 'move') { modus = 'neu'; balken = undefined; }
    const z: Zug = { modus, pid, zielPid: pid, start: s, cur: s, rect, balken, bewegt: false, kopie: ev.ctrlKey || ev.altKey, x0: ev.clientX };
    zugRef.current = z;
    setZug(z);
    // Listener sofort anhängen (nicht erst im Effect), sonst gehen schnelle Bewegungen verloren
    const move = (e: PointerEvent) => {
      const alt = zugRef.current;
      if (!alt) return;
      const cur = slotAus(e.clientX, alt.rect);
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-zs-pid]');
      const zielPid = alt.modus === 'move' && el ? el.getAttribute('data-zs-pid')! : alt.zielPid;
      const n = { ...alt, cur, zielPid, bewegt: alt.bewegt || Math.abs(e.clientX - alt.x0) > 4 || zielPid !== alt.pid, kopie: e.ctrlKey || e.altKey };
      zugRef.current = n;
      setZug(n);
    };
    const ende = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('keydown', esc);
    };
    const up = () => {
      ende();
      const fertig = zugRef.current;
      zugRef.current = undefined;
      setZug(undefined);
      if (fertig) loslassenRef.current(fertig);
    };
    const esc = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') { ende(); zugRef.current = undefined; setZug(undefined); } };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('keydown', esc);
  };
  const loslassen = (z: Zug) => {
    if (!z.bewegt) {
      if (z.balken) oeffnen(z.balken);
      else neuBereich(z.pid, z.start, z.start);
      return;
    }
    if (z.modus === 'neu') return neuBereich(z.pid, z.start, z.cur);
    if (!z.balken) return;
    if (z.modus === 'move') verschieben(z.balken, z.zielPid, z.cur - z.start, z.kopie);
    else groesse(z.balken, z.modus, z.cur - z.start);
  };
  /** immer die Fassung mit den aktuellen Daten aufrufen */
  const loslassenRef = useRef(loslassen);
  loslassenRef.current = loslassen;

  /** Vorschau beim Ziehen */
  const geist = (pid: string) => {
    if (!zug || !zug.bewegt) return null;
    const pos = (s0: number, s1: number) => (tagModus ? { links: pz(s0), breite: Math.max(0.5, pz(s1) - pz(s0)) } : { links: (s0 / N) * 100, breite: ((s1 - s0 + 1) / N) * 100 });
    let p: { links: number; breite: number } | undefined;
    const delta = zug.cur - zug.start;
    const b = zug.balken;
    if (zug.modus === 'neu' && pid === zug.pid) p = pos(Math.min(zug.start, zug.cur), Math.max(zug.start, zug.cur));
    else if (b && zug.modus === 'move' && pid === zug.zielPid) p = { links: b.links + (tagModus ? (delta / SPANNE) * 100 : (delta / N) * 100), breite: b.breite };
    else if (b && pid === b.pid && (zug.modus === 'links' || zug.modus === 'rechts')) {
      if (tagModus) { const v = zug.modus === 'links' ? Math.min(b.m[0] + delta, b.m[1] - RASTER) : b.m[0]; const e = zug.modus === 'rechts' ? Math.max(b.m[1] + delta, b.m[0] + RASTER) : b.m[1]; p = pos(v, e); }
      else { const n0 = zug.modus === 'links' ? Math.min(Math.max(0, b.i0 + delta), b.i1) : b.i0; const n1 = zug.modus === 'rechts' ? Math.max(Math.min(N - 1, b.i1 + delta), b.i0) : b.i1; p = pos(n0, n1); }
    }
    if (!p) return null;
    const zeit = tagModus && zug.modus === 'neu' ? `${hhmmVon(Math.min(zug.start, zug.cur))}–${hhmmVon(Math.max(zug.start, zug.cur))}` : zug.modus === 'move' && zug.kopie ? 'Kopie' : '';
    return <span className="zs-geist" style={{ left: `${p.links}%`, width: `${p.breite}%` }}>{zeit}</span>;
  };

  // ---------- Darstellung ----------
  // Zeilen nur neu berechnen, wenn sich Daten oder Zeitraum ändern (nicht beim Ziehen)
  const pidKey = personen.map((p) => p.id).join(',');
  const zeilen = useMemo(() => new Map(personen.map((p) => [p.id, { balken: balkenVon(p), abw: abwBloecke(p) }])),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [d, tage, zoom, tagModus, kompakt, pidKey, Math.round(tagPx)]);
  const spurMin = tagModus ? 900 : N * (N > 10 ? 40 : 110);
  // stabile Rückrufe für die gespeicherten Zeilen
  const runterRef = useRef(runter); runterRef.current = runter;
  const oeffnenRef = useRef(oeffnen); oeffnenRef.current = oeffnen;
  const neuRef = useRef(neuBereich); neuRef.current = neuBereich;
  const aufDown = useCallback((ev: RPointerEvent, pid: string, modus: Modus, b?: Balken) => runterRef.current(ev, pid, modus, b), []);
  const aufTasteBalken = useCallback((ev: KeyboardEvent, b: Balken) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); oeffnenRef.current(b); } }, []);
  const aufTasteZelle = useCallback((ev: KeyboardEvent, pid: string, i: number) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); neuRef.current(pid, i, i); } }, []);
  const zKey = zug?.bewegt && zug.balken && !zug.kopie && zug.modus === 'move' ? `${zug.balken.art}${zug.balken.key}${zug.balken.i0}` : undefined;

  return (
    <section className="zs-karte" aria-label="Zeitstrahl">
      <div className="zs-unterleiste">
        {tagModus ? (
          <>
            <button type="button" className="pk klein" onClick={() => setZoom(undefined)}>‹ Übersicht</button>
            <button type="button" className="pk klein" aria-label="Tag zurück" disabled={tagIdx(zoom!) <= 0} onClick={() => setZoom(tage[tagIdx(zoom!) - 1])}>‹</button>
            <strong>{wtKurz(zoom!)} {tm(zoom!)}{zoom!.slice(0, 4)}{feiertag(zoom!) ? ` · ${feiertag(zoom!)}` : ''}</strong>
            <button type="button" className="pk klein" aria-label="Tag vor" disabled={tagIdx(zoom!) >= N - 1} onClick={() => setZoom(tage[tagIdx(zoom!) + 1])}>›</button>
            <span className="ruhig">6–18 Uhr · 15-Minuten-Raster</span>
          </>
        ) : <span className="ruhig">Tag anklicken = Stunden mit Uhrzeiten</span>}
        <span className="schieb" />
        {schreibt && (
          <label className="klein zs-pinsel">Pinsel
            <select className="pc-in" value={pinsel ?? ''} onChange={(ev) => setPinsel(ev.target.value || undefined)} aria-label="Pinsel: Baustelle zum Einteilen per Klick" style={pinsel ? { borderColor: ART_FARBE.baustelle, boxShadow: `inset 4px 0 0 ${ART_FARBE.baustelle}` } : undefined}>
              <option value="">– aus –</option>
              {baustellen.map((b) => <option key={b.id} value={b.id}>{b.kst} {b.strasse}</option>)}
            </select>
          </label>
        )}
        <span className="zs-legende-fest" role="list" aria-label="Farben">
          {(['baustelle', 'krank', 'urlaub', 'schule', 'termin'] as DispoArt[]).map((x) => (
            <span key={x} role="listitem" className={`zs-leg-art a-${x}`}><span className="zs-farbe" aria-hidden="true" />{ART_TEXT[x]}</span>
          ))}
          <span role="listitem" className="zs-leg-art konflikt"><span className="zs-farbe" aria-hidden="true" />! Konflikt</span>
        </span>
      </div>
      {pinsel && <div className="meldung blau zs-pinsel-hinweis">Pinsel <strong>{baustelle(d, pinsel)?.kst}</strong>: in einer Zeile klicken oder über mehrere {tagModus ? 'Stunden' : 'Tage'} ziehen. <button type="button" className="link" onClick={() => setPinsel(undefined)}>Pinsel aus</button></div>}

      <div className="zs-scroll" ref={scrollRef}>
        <div className={`zs${kompakt && !tagModus ? ' kompakt' : ''}`} style={{ minWidth: 200 + spurMin }}>
          <div className="zs-zeile zs-kopf">
            <div className="zs-name klein">{personen.length} Personen</div>
            <div className="zs-achse">
              {tagModus
                ? STUNDEN.map((h) => <span key={h} className="zs-stunde" style={{ left: `${pz(h * 60)}%`, width: `${100 / STUNDEN.length}%` }}>{h}:00</span>)
                : tage.map((t, i) => (
                  <button key={t} type="button" className={`zs-tag${t === d.heute ? ' heute' : ''}${feiertag(t) ? ' feiertag' : ''}`} style={{ left: `${(i / N) * 100}%`, width: `${100 / N}%` }} title={`${wtKurz(t)} ${tm(t)} in Stunden ansehen`} onClick={() => setZoom(t)}>
                    {N > 10 ? <>{wtKurz(t).slice(0, 2)}<br />{t.slice(8, 10)}.</> : <>{wtKurz(t)} {tm(t)}</>}
                  </button>
                ))}
            </div>
          </div>
          {gruppen.map((g) => {
            const istZu = zu.includes(g.key);
            return (
              <Fragment key={g.key}>
                {g.titel && (
                  <div className="zs-gruppe">
                    <button type="button" aria-expanded={!istZu} onClick={() => umklappen(g.key)}>
                      <span aria-hidden="true">{istZu ? '▸' : '▾'}</span> {g.titel} <span className="ruhig">· {g.personen.length}{g.zusatz ? ` · ${g.zusatz}` : ''}</span>
                    </button>
                  </div>
                )}
                {!istZu && g.personen.map((p) => {
                  const z = zeilen.get(p.id);
                  if (!z) return null;
                  const betroffen = zug?.bewegt && (p.id === zug.pid || p.id === zug.zielPid);
                  return (
                    <ZsZeile key={p.id} p={p} balken={z.balken} abw={z.abw} tage={tage} tagModus={tagModus} N={N} heute={d.heute} schreibt={schreibt}
                      aufDown={aufDown} aufTasteBalken={aufTasteBalken} aufTasteZelle={aufTasteZelle}
                      geist={betroffen ? geist(p.id) : null} ziehtKey={betroffen && p.id === zug?.pid ? zKey : undefined} />
                  );
                })}
              </Fragment>
            );
          })}
          {personen.length === 0 && <div className="meldung">Keine Personen für diese Auswahl. Filter oder Suche lockern.</div>}
        </div>
      </div>

      {form && <FormularDialog f={form} setF={setForm} personen={personen} baustellen={baustellen} tage={tage} speichern={speichern} loeschen={loeschen} />}
    </section>
  );
}

/** Eine Zeile des Zeitstrahls. Gespeichert (memo): beim Ziehen wird nur die betroffene Zeile neu gezeichnet. */
const ZsZeile = memo(function ZsZeile({ p, balken, abw, tage, tagModus, N, heute, schreibt, aufDown, aufTasteBalken, aufTasteZelle, geist, ziehtKey }: {
  p: Person; balken: Balken[]; abw: AbwBlock[]; tage: string[]; tagModus: boolean; N: number; heute: string; schreibt: boolean;
  aufDown: (ev: RPointerEvent, pid: string, modus: Modus, b?: Balken) => void;
  aufTasteBalken: (ev: KeyboardEvent, b: Balken) => void;
  aufTasteZelle: (ev: KeyboardEvent, pid: string, i: number) => void;
  geist: ReactNode; ziehtKey?: string;
}) {
  return (
    <div className="zs-zeile">
      <div className="zs-name" title={voll(p)}><span>{['polier', 'vorarbeiter'].includes(p.rolle) ? '★ ' : ''}{voll(p)}</span></div>
      <div className={`zs-spur${tagModus ? ' stunden' : ''}`} data-zs-pid={p.id} style={{ '--n': tagModus ? STUNDEN.length : N } as CSSProperties}
        onPointerDown={(ev) => aufDown(ev, p.id, 'neu')}>
        {tagModus
          ? STUNDEN.map((h) => <span key={h} className="zs-zelle" style={{ left: `${pz(h * 60)}%`, width: `${100 / STUNDEN.length}%` }} />)
          : tage.map((t, i) => (
            <span key={t} className={`zs-zelle${t === heute ? ' heute' : ''}`} style={{ left: `${(i / N) * 100}%`, width: `${100 / N}%` }}
              role={schreibt ? 'button' : undefined} tabIndex={schreibt ? 0 : undefined} aria-label={schreibt ? `${voll(p)} am ${wtKurz(t)} ${tm(t)} einteilen` : undefined}
              onKeyDown={schreibt ? (ev) => aufTasteZelle(ev, p.id, i) : undefined} />
          ))}
        {abw.map((x, i) => <span key={`a${i}`} className={`zs-abw a-${abwArt(x.text)}${x.text === 'krank, unbestätigt' ? ' unbestaetigt' : ''}`} style={{ left: `${x.links}%`, width: `${x.breite}%` }} title={x.text} aria-label={`${voll(p)}: ${x.text}`}>{N > 10 && !tagModus ? abwKurz(x.text) : x.text}</span>)}
        {balken.map((b) => {
          const termin = b.art === 'termin';
          const fa: DispoArt = termin ? terminFarbArt(b.termin!.art) : 'baustelle';
          const griffe = schreibt && (tagModus || b.ganz);
          const k = `${b.art}${b.key}${b.i0}`;
          const titel = `${voll(p)} · ${termin ? `${terminArtText(b.termin!.art)}${b.termin!.text ? `: ${b.termin!.text}` : ''}` : ''}${b.bid ? `${termin ? ' · ' : ''}${b.ort ?? ''}` : ''} · ${b.titel}${b.konflikt ? ` · Konflikt: ${b.konflikt}` : ''}`;
          return (
            <span key={k} className={`zs-balken a-${fa}${termin ? ' termin' : ''}${termin && terminIstAbwesenheit(b.termin!.art) ? ' wie-abw' : ''}${b.wechsel ? ' wechsel' : ''}${b.konflikt ? ' konflikt' : ''}${b.aufAbw ? ' auf-abw' : ''}${ziehtKey === k ? ' zieht' : ''}`}
              style={{ left: `calc(${b.links}% + 1px)`, width: `calc(${b.breite}% - 3px)` }}
              title={titel} aria-label={titel} role={schreibt ? 'button' : undefined} tabIndex={0}
              onPointerDown={(ev) => aufDown(ev, p.id, 'move', b)} onKeyDown={schreibt ? (ev) => aufTasteBalken(ev, b) : undefined}>
              {!termin && <span className="zs-streifen" aria-hidden="true" />}
              {b.konflikt && b.text ? '! ' : ''}{b.wechsel && b.text ? <span className="wechsel-zeichen" aria-hidden="true">⇄</span> : null}{b.text}
              {griffe && <>
                <span className="zs-griff l" aria-hidden="true" onPointerDown={(ev) => aufDown(ev, p.id, 'links', b)} />
                <span className="zs-griff r" aria-hidden="true" onPointerDown={(ev) => aufDown(ev, p.id, 'rechts', b)} />
              </>}
            </span>
          );
        })}
        {geist}
      </div>
    </div>
  );
});

function FormularDialog({ f, setF, personen, baustellen, tage, speichern, loeschen }: {
  f: Formular; setF: (f?: Formular) => void; personen: Person[]; baustellen: Baustelle[]; tage: string[];
  speichern: (f: Formular, kopie: boolean) => void; loeschen: (f: Formular) => void;
}) {
  const s = (p: Partial<Formular>) => setF({ ...f, ...p });
  useEffect(() => {
    const esc = (ev: globalThis.KeyboardEvent) => { if (ev.key === 'Escape') setF(undefined); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [setF]);
  const termin = f.art === 'termin';
  const titel = f.neu ? 'Neuer Eintrag' : termin ? 'Termin bearbeiten' : 'Einsatz bearbeiten';
  const tagWahl = (wert: string, setW: (v: string) => void, label: string) => (
    <label className="pc-feld"><span>{label}</span>
      <select value={wert} onChange={(ev) => setW(ev.target.value)}>{tage.map((t) => <option key={t} value={t}>{wtKurz(t)} {tm(t)}</option>)}</select>
    </label>
  );
  return (
    <div className="zs-dialog-hg" onPointerDown={(ev) => { if (ev.target === ev.currentTarget) setF(undefined); }}>
      <div className="zs-dialog pc-karte" role="dialog" aria-modal="true" aria-label={titel}>
        <h2>{titel}</h2>
        {f.neu && (
          <div className="reiter" role="group" aria-label="Art">
            <button type="button" aria-pressed={!termin} onClick={() => s({ art: 'einsatz' })}>Einsatz auf Baustelle</button>
            <button type="button" aria-pressed={termin} onClick={() => s({ art: 'termin', ganz: false, bid: '', ...(f.ganz ? { von: '13:00', bis: '15:00' } : {}) })}>Termin</button>
          </div>
        )}
        <div className="pc-formular">
          <label className="pc-feld"><span>Person</span>
            <select value={f.pid} onChange={(ev) => s({ pid: ev.target.value })}>{personen.map((p) => <option key={p.id} value={p.id}>{voll(p)}</option>)}</select>
          </label>
          {termin ? (
            <>
              <label className="pc-feld"><span>Art des Termins</span>
                <select value={f.terminArt} onChange={(ev) => s({ terminArt: ev.target.value as TerminArt })}>{TERMIN_ARTEN.map((x) => <option key={x} value={x}>{terminArtText(x)}</option>)}</select>
              </label>
              {tagWahl(f.tagVon, (v) => s({ tagVon: v, tagBis: v }), 'Tag')}
              <label className="pc-feld"><span>von</span><input type="time" step={900} value={f.von} onChange={(ev) => s({ von: ev.target.value })} /></label>
              <label className="pc-feld"><span>bis</span><input type="time" step={900} value={f.bis} onChange={(ev) => s({ bis: ev.target.value })} /></label>
              <label className="pc-feld breit"><span>Text (sieht der Mitarbeiter)</span><input value={f.text} maxLength={120} placeholder="z. B. Ersthelfer-Kurs, BG Bau München" onChange={(ev) => s({ text: ev.target.value })} /></label>
              <label className="pc-feld"><span>auf Baustelle (optional)</span>
                <select value={f.bid} onChange={(ev) => s({ bid: ev.target.value })}><option value="">– keine –</option>{baustellen.map((b) => <option key={b.id} value={b.id}>{b.kst} {b.strasse}</option>)}</select>
              </label>
            </>
          ) : (
            <>
              <label className="pc-feld"><span>Baustelle</span>
                <select value={f.bid} onChange={(ev) => s({ bid: ev.target.value })}>{baustellen.map((b) => <option key={b.id} value={b.id}>{b.kst} {b.strasse}</option>)}</select>
              </label>
              {tagWahl(f.tagVon, (v) => s({ tagVon: v, tagBis: v > f.tagBis ? v : f.tagBis }), 'Tag von')}
              {tagWahl(f.tagBis, (v) => s({ tagBis: v, tagVon: v < f.tagVon ? v : f.tagVon }), 'Tag bis')}
              <label className="pc-feld"><span>Uhrzeit</span>
                <span className="klein"><input type="checkbox" checked={f.ganz} onChange={(ev) => s({ ganz: ev.target.checked })} /> ganzer Tag (ohne Uhrzeit)</span>
              </label>
              {!f.ganz && <>
                <label className="pc-feld"><span>von</span><input type="time" step={900} value={f.von} onChange={(ev) => s({ von: ev.target.value })} /></label>
                <label className="pc-feld"><span>bis</span><input type="time" step={900} value={f.bis} onChange={(ev) => s({ bis: ev.target.value })} /></label>
              </>}
            </>
          )}
        </div>
        {!termin && !f.ganz && <span className="klein">Mit Uhrzeit wird ein Einsatz ohne Uhrzeit am selben Tag um diese Zeit gekürzt (z. B. 7:00–12:00 hier, 12:30–16:00 dort).</span>}
        {termin && !f.bid && <span className="klein">Ein Einsatz ohne Uhrzeit am selben Tag wird um den Termin gekürzt. Die Person ist in der Zeit nicht frei.</span>}
        <div className="pk-reihe">
          <button type="button" className="pk blau" onClick={() => speichern(f, false)}>Speichern</button>
          {!f.neu && <button type="button" className="pk" onClick={() => speichern(f, true)}>Als Kopie speichern</button>}
          {!f.neu && <button type="button" className="pk rot" onClick={() => loeschen(f)}>{termin ? 'Termin löschen' : 'Herausnehmen'}</button>}
          <button type="button" className="pk" onClick={() => setF(undefined)}>Abbrechen</button>
        </div>
      </div>
    </div>
  );
}
