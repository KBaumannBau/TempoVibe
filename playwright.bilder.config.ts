// Bildvergleich (nur bei Umbauten): Bilder liegen außerhalb des Repos in BILDER_DIR.
import { defineConfig } from '@playwright/test';
import basis from './playwright.config';

const ordner = process.env.BILDER_DIR;
if (!ordner) throw new Error('Bitte BILDER_DIR setzen (Ordner außerhalb des Repos für die Vergleichsbilder).');

export default defineConfig({
  ...basis,
  testMatch: 'bilder.spec.ts',
  testIgnore: [],
  snapshotPathTemplate: `${ordner.replace(/\\/g, '/')}/{arg}{ext}`,
  expect: { toHaveScreenshot: { maxDiffPixels: 0 } },
});
