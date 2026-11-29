// Klick-Tests der wichtigsten Abläufe (npm run test:klick).
// Läuft gegen den gebauten Stand (vite preview) im installierten Microsoft Edge,
// es wird kein eigener Browser heruntergeladen. Der Deploy ruft die Tests nicht auf.
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  testIgnore: 'bilder.spec.ts',
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    channel: 'msedge',
    trace: 'off',
    viewport: { width: 420, height: 900 },
  },
  webServer: {
    command: 'npx vite preview --host 127.0.0.1 --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
