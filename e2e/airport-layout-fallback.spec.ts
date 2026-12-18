import { expect, test } from '@playwright/test';

// When the vector tiles cannot be loaded, the map asks Overpass by itself: nobody has to switch anything.
test('asks Overpass for the airport layout when the tiles fail', async ({ page }) => {
  await page.addInitScript(() => { localStorage.setItem('skytrace-onboarded', '1'); localStorage.setItem('skytrace-surface', 'on'); });
  await page.route('**/api/**', route => route.fulfill({ json: new URL(route.request().url()).pathname === '/api/health' ? { credentials_configured: true } : [] }));
  await page.route('**/tiles.openfreemap.org/**', route => route.abort());
  const asked: string[] = [];
  await page.route('**/*overpass*/**', route => { asked.push(route.request().url()); return route.fulfill({ json: { elements: [] } }); });
  await page.goto('/?at=25.2532,55.3657,14');
  await expect.poll(() => asked.length, { timeout: 15000 }).toBeGreaterThan(0);
});
