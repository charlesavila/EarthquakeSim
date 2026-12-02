import { defineConfig } from '@playwright/test';

const previewPort = 47173;
const previewUrl = `http://127.0.0.1:${previewPort}`;

export default defineConfig({
  testDir: 'tests/browser',
  use: { baseURL: previewUrl },
  webServer: {
    command: `npm run preview -- --host 127.0.0.1 --port ${previewPort} --strictPort`,
    url: previewUrl,
  },
});
