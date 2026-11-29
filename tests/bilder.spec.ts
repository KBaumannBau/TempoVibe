// Bildvergleich vor und nach einem Umbau: jede wichtige Seite je Rolle als Bildschirmfoto.
// Die Bilder liegen NICHT im Repo, sondern im Ordner aus BILDER_DIR (siehe playwright.bilder.config.ts).
//   Basis anlegen:  npx playwright test -c playwright.bilder.config.ts --update-snapshots
//   Vergleichen:    npx playwright test -c playwright.bilder.config.ts
import { expect, test, type Page } from '@playwright/test';

const TAG = '2026-11-25';
type D = { tage: { id: string; personId: string; status: string; korrekturen: { antwort?: string }[]; datum: string }[] };

const ROLLEN: [string, 'handy' | 'pc', (d: D) => string[]][] = [
  ['stefan', 'handy', (d) => {
    const k = d.tage.find((x) => x.personId === 'stefan' && x.korrekturen.some((y) => !y.antwort))!;
    const t = d.tage.find((x) => x.personId === 'stefan' && x.status === 'beim_polier')!;
    return ['/ma/heute', '/ma/einteilung', '/ma/woche', '/ma/konto', '/ma/antraege', '/ma/urlaub', '/ma/krank', '/ma/mehr', '/ma/vergessen', '/ma/mitteilungen',
      '/ma/betriebsurlaub', '/ma/arbeitsbefreiung', '/ma/baustelle', '/ma/pin', '/ma/geraete', '/ma/ausweis', '/ma/nachweis/a8', `/ma/gesendet/${t.datum}`,
      `/ma/korrektur/${k.id}`, '/hilfe', '/datenschutz', '/intro'];
  }],
  ['nowak', 'handy', (d) => { const t = d.tage.find((x) => x.personId === 'nowak' && x.status === 'offen')!; return ['/ma/heute', `/ma/tag/${t.datum}`, `/ma/tag/${t.datum}/pruefen`]; }],
  ['yilmaz', 'handy', () => ['/ma/antraege', '/ma/krank/a5']],
  ['keller', 'handy', (d) => {
    const t = d.tage.find((x) => x.personId === 'kern' && x.status === 'beim_polier')!;
    return ['/p/heute', '/p/freigabe', `/p/tag/${t.id}`, `/p/tag/${t.id}/korrektur`, '/p/vorschlag', '/p/freigegeben', '/p/ohne-handy', '/p/nachtragen', '/p/helfer',
      '/p/kolonne', '/p/auswertung', '/p/ausfall', '/p/mehr', '/p/stunden', '/p/kosten/b25050'];
  }],
  ['keller', 'pc', () => ['/pc/polier', '/pc/polier/freigabe', '/pc/polier/einteilung', '/pc/polier/helfer']],
  ['buerger', 'handy', (d) => {
    const t = d.tage.find((x) => x.personId === 'demir' && x.status === 'bei_bauleitung')!;
    return ['/b/heute', '/b/freigabe', `/b/tag/${t.id}`, `/b/tag/${t.id}/zurueck`, '/b/gegenzeichnen', '/b/vorschlag', '/b/urlaub', '/b/antrag/a1', '/b/meine-zeit',
      '/b/baustellen', '/b/baustelle/b25050', '/b/mehr'];
  }],
  ['buerger', 'pc', () => ['/pc/bl', '/pc/bl/freigabe', '/pc/bl/gegenzeichnen', '/pc/bl/widersprueche', '/pc/bl/antraege', '/pc/disposition']],
  ['weber', 'pc', () => ['/pc/stunden', '/pc/nachtstunden', '/pc/mitarbeiter', '/pc/mehrstunden', '/pc/abwesenheiten', '/pc/betriebsurlaub', '/pc/auswertung/mitarbeiter', '/pc/auswertung/nu']],
  ['gl', 'pc', () => ['/pc/gl', '/pc/baustellen', '/pc/projektkosten', '/pc/archiv', '/pc/nu', '/pc/auswertung/baustelle']],
  ['sgruber', 'pc', () => ['/pc/obl']],
  ['brunner', 'pc', () => ['/pc/admin']],
  ['horvat', 'handy', () => ['/nu/heute', '/nu/stunden', '/nu/nachweise', '/nu/mehr']],
];

async function als(page: Page, id: string, pfad: string) {
  await Promise.all([
    page.waitForEvent('load'),
    page.evaluate(({ i, p }) => { sessionStorage.setItem('stundenerfassung-sitzung', i); location.hash = p; location.reload(); }, { i: id, p: pfad }),
  ]);
  await page.waitForLoadState('networkidle');
}

for (const [wer, geraet, wege] of ROLLEN) {
  test(`${wer} ${geraet}`, async ({ page }) => {
    test.setTimeout(120_000);
    if (geraet === 'pc') await page.setViewportSize({ width: 1400, height: 900 });
    await page.clock.setFixedTime(new Date(`${TAG}T10:00:00`));
    await page.goto('/');
    await als(page, wer, '/');
    const d = await page.evaluate(() => JSON.parse(localStorage.getItem('stundenerfassung-demo')!));
    for (const w of wege(d)) {
      await page.goto(`/#${w}`);
      await page.waitForTimeout(150);
      await expect.soft(page).toHaveScreenshot(`${wer}-${geraet}${w.replace(/[/:?=]/g, '_')}.png`, { fullPage: true, animations: 'disabled' });
    }
  });
}

test('abgemeldet', async ({ page }) => {
  await page.clock.setFixedTime(new Date(`${TAG}T10:00:00`));
  for (const w of ['/', '/pc', '/registrierung']) {
    await page.goto(`/#${w}`);
    await page.waitForTimeout(150);
    await expect.soft(page).toHaveScreenshot(`abgemeldet${w.replace(/\//g, '_')}.png`, { fullPage: true });
  }
});
