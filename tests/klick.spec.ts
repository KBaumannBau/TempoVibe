// Klick-Tests: die wichtigsten Abläufe einmal komplett durch die Oberfläche.
// Die Uhr steht fest auf Mittwoch, 25.11.2026, damit die Demo-Daten immer gleich sind.
import { expect, test, type Page } from '@playwright/test';

const TAG = '2026-11-25';
const um = (hhmm: string) => new Date(`${TAG}T${hhmm}:00`);

async function start(page: Page, hhmm = '06:30') {
  await page.clock.setFixedTime(um(hhmm));
  await page.goto('/');
}
/** Anmelden als Person (Demo: Sitzung setzen) und Seite öffnen */
async function als(page: Page, id: string, pfad: string) {
  // Sitzung setzen und im selben Schritt neu laden, bevor der Router auf die Anmeldung umleitet
  await Promise.all([
    page.waitForEvent('load'),
    page.evaluate(({ i, p }) => { sessionStorage.setItem('stundenerfassung-sitzung', i); location.hash = p; location.reload(); }, { i: id, p: pfad }),
  ]);
  await page.waitForLoadState('networkidle');
}
const daten = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('stundenerfassung-demo')!));
const knopf = (page: Page, name: string | RegExp) => page.getByRole('button', { name });

test('Stempeln mit Tagesabschluss und automatischem Pausenabzug', async ({ page }) => {
  await start(page, '06:58');
  await als(page, 'huber', '/ma/heute');
  await knopf(page, 'Arbeitsbeginn').click();
  await page.clock.setFixedTime(um('12:00'));
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.clock.setFixedTime(um('12:10'));
  await knopf(page, 'Weiter arbeiten').click();
  await page.clock.setFixedTime(um('16:30'));
  await knopf(page, 'Arbeitsende').click();
  // 9:32 h Anwesenheit, nur 10 Min. Pause (zählt nicht, unter 15 Min.): 30 Min. werden abgezogen
  await expect(page.getByText('Davon 30 Min. automatisch abgezogen (gesetzliche Pause)')).toBeVisible();
  await page.getByRole('link', { name: 'Tag prüfen und senden' }).click();
  await page.getByRole('button', { name: /Atemschutz/ }).first().click();
  await knopf(page, 'Weiter mit 1 Zuschlag').click();
  await expect(page.getByText('Zu wenig Pause.')).toBeVisible();
  await knopf(page, /Tag an Polier/).click();
  const d = await daten(page);
  const t = d.tage.find((x: { id: string }) => x.id === `huber_${TAG}`);
  expect(t.status).toBe('beim_polier');
  expect(t.zuschlaege).toHaveLength(1);
});

test('Polier korrigiert, Mitarbeiter bestätigt, Polier und Bauleitung geben frei', async ({ page }) => {
  await start(page);
  let d = await daten(page);
  const tag = d.tage.find((x: { personId: string; status: string }) => x.personId === 'kern' && x.status === 'beim_polier');
  await als(page, 'keller', `/p/tag/${tag.id}/korrektur`);
  await page.locator('#neu').fill('16:15');
  await page.getByRole('button', { name: 'Falsch gestempelt' }).click();
  await knopf(page, 'Korrektur speichern').click();
  await expect(page.getByText(/Wartet auf Markus/)).toBeVisible();

  await als(page, 'kern', '/ma/heute');
  await page.getByText('Dein Polier hat einen Tag korrigiert.').click();
  await knopf(page, 'Stimmt so').click();

  await als(page, 'keller', `/p/tag/${tag.id}`);
  await knopf(page, 'Tag freigeben').click();
  d = await daten(page);
  expect(d.tage.find((x: { id: string }) => x.id === tag.id).status).toBe('bei_bauleitung');

  await als(page, 'buerger', '/b/freigabe');
  await knopf(page, /^Alle \d+ freigeben$/).click();
  d = await daten(page);
  expect(d.tage.find((x: { id: string }) => x.id === tag.id).status).toBe('freigegeben');
});

test('Urlaubsantrag über Oberbauleitung und Geschäftsleitung', async ({ page }) => {
  await start(page);
  await als(page, 'berger', '/ma/urlaub');
  await knopf(page, 'Antrag senden').click();
  let d = await daten(page);
  const antrag = d.antraege.filter((x: { personId: string }) => x.personId === 'berger').pop();
  expect(antrag.status).toBe('offen');

  await page.setViewportSize({ width: 1400, height: 900 });
  await als(page, 'sgruber', '/pc/obl');
  await page.getByRole('row', { name: /Berger/ }).getByRole('button', { name: 'Genehmigen' }).click();
  d = await daten(page);
  expect(d.antraege.find((x: { id: string }) => x.id === antrag.id).status).toBe('bauleitung_ok');

  await als(page, 'gl', '/pc/gl');
  await page.getByRole('row', { name: /Berger/ }).getByRole('button', { name: 'Genehmigen' }).click();
  d = await daten(page);
  expect(d.antraege.find((x: { id: string }) => x.id === antrag.id).status).toBe('genehmigt');
});

test('Krankmeldung bis „Gespräch geführt“', async ({ page }) => {
  await start(page, '06:20');
  await als(page, 'stefan', '/ma/krank');
  await page.getByRole('checkbox').check();
  await knopf(page, 'Krankmeldung senden').click();
  await expect(page.getByText('Ruf bitte bis 07:00 Uhr Martin Keller an.')).toBeVisible();
  await expect(page.getByRole('link', { name: /Martin Keller anrufen/ })).toHaveAttribute('href', 'tel:015155501101');

  await als(page, 'keller', '/p/heute');
  await page.getByRole('region', { name: 'Krankmeldungen bestätigen' }).getByRole('button', { name: 'Gespräch geführt' }).click();
  const d = await daten(page);
  const k = d.antraege.filter((x: { personId: string; art: string }) => x.personId === 'stefan' && x.art === 'krank').pop();
  expect(k.gespraech.von).toBe('keller');
});

test('Stunden für andere: ohne Handy mit PIN, nachtragen, Helfer', async ({ page }) => {
  await start(page, '17:00');
  await als(page, 'keller', '/p/stunden');
  await page.getByRole('link', { name: /Kollege ohne Handy/ }).click();
  await knopf(page, /Weiter: Florin bestätigt/).click();
  for (const z of '2468') await page.getByRole('button', { name: z, exact: true }).click();
  await expect(page.getByText('Florin hat bestätigt')).toBeVisible();
  let d = await daten(page);
  expect(d.tage.find((x: { id: string }) => x.id === `popescu_${TAG}`)?.bestaetigtMitPin).toBe(true);

  await page.goto('/#/p/nachtragen');
  await page.locator('#wer').selectOption('berger');
  await page.getByRole('button', { name: 'Mi 25.11.' }).click();
  await page.getByLabel('Grund (Pflicht)').fill('Handy war leer');
  await knopf(page, 'Nachtragen').click();
  d = await daten(page);
  expect(d.tage.find((x: { id: string }) => x.id === `berger_${TAG}`)?.nachgetragenVon).toBe('keller');

  await page.goto('/#/p/helfer');
  const vorher = d.helfer.length;
  await page.getByRole('button', { name: /Sepp Maier/ }).click();
  await knopf(page, 'Stunden speichern').click();
  d = await daten(page);
  expect(d.helfer.length).toBeGreaterThan(vorher);
});

test('PC: Export ZEITERF.DAT bleibt gleich', async ({ page }) => {
  await start(page);
  await page.setViewportSize({ width: 1400, height: 900 });
  await als(page, 'weber', '/pc/stunden');
  const download = page.waitForEvent('download');
  await knopf(page, 'Export erstellen').click();
  await knopf(page, 'Trotzdem exportieren').click();
  const datei = await download;
  const pfad = await datei.path();
  const inhalt = (await import('node:fs')).readFileSync(pfad!, 'latin1');
  expect(inhalt.length).toBeGreaterThan(1000);
  expect(inhalt).toMatchSnapshot('zeiterf.dat.txt');
});
