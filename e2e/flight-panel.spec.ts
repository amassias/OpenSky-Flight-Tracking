import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
test.use({ reducedMotion: 'reduce' });

async function fixture(page: import('@playwright/test').Page) {
  const now = Math.floor(Date.now() / 1000);
  const day = Math.floor(now / 86400) * 86400;
  const flight = { icao24: 'abc123', callsign: 'AFR123', aircraft_type: 'A359', latitude: 48.5, longitude: 2.2, baro_altitude: 10000, velocity: 210, on_ground: false, time_position: now, arrival_airport: 'LIRF', arrival_latitude: 41.8, arrival_longitude: 12.24 };
  await page.route('https://api.planespotters.net/**', r => r.fulfill({ json: { photos: [] } }));
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    const body = path === '/api/health' ? { live_available: true }
      : path === '/api/live-flights' ? { states: [flight], count: 1, time: now }
      : path === '/api/track' ? { track: { icao24: 'abc123', path: [[day-600,48.5,2.2,9000,90,false],[day,48.5,2.2,null,90,false],[now,48.5,2.2,10000,90,false]] } }
      : path === '/api/airport-conditions' ? { success: true, weather: { station: 'LIRF', clouds: [], cover: 'FEW', temperature_c: 12, wind_dir: 240, wind_kt: 8, observed_at: now - 600 } }
      : path === '/api/flight-info' ? { success: true, ...flight }
      : { success: true, airframe: {}, history: [], sources: [] };
    return route.fulfill({ json: body });
  });
  await page.goto('/?at=48.5,2.2,10');
  await page.locator('[data-icao24="abc123"]').first().click();
}
async function audit(page: import('@playwright/test').Page) {
  await page.waitForFunction(() => document.getAnimations().every(a => a.timeline !== document.timeline || a.playState !== 'running' || a.effect?.getComputedTiming().iterations === Infinity));
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(results.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(', ')}`)).toEqual([]);
}
for (const theme of ['light', 'dark'] as const) {
  for (const width of [375, 768, 1440]) {
    test(`${theme} seat map link and midnight graph at ${width}px`, async ({ page }, info) => {
      test.skip(info.project.name === 'webkit-mobile' && width !== 375, 'Desktop browser covers tablet and wide layout.');
      await page.setViewportSize({ width, height: 1000 });
      await page.emulateMedia({ colorScheme: theme });
      await fixture(page);
      const seatMap = page.getByRole('link', { name: '324-seat configuration' });
      if (width <= 900) await page.getByRole('button', { name: 'Expand details' }).click();
      await page.locator('summary', { hasText: /^Aircraft$/ }).click();
      await expect(seatMap).toHaveAttribute('href', 'https://www.aerolopa.com/af-359-1');
      await seatMap.scrollIntoViewIfNeeded();
      await page.screenshot({ path: info.outputPath('seat-map-link.png') });
      await expect(page.getByRole('region', { name: 'Sun until landing' })).toBeVisible();
      await expect(page.getByRole('region', { name: 'Weather at LIRF now' })).toContainText('12 °C, a few clouds');
      await audit(page);
      const chart = page.locator('.altitude-profile');
      await chart.locator('..').evaluate(el => { if (el instanceof HTMLDetailsElement) el.open = true; });
      await chart.scrollIntoViewIfNeeded();
      await expect(chart.locator('.chart-time-axis')).toContainText(new Date((Math.floor(Date.now()/86400000)*86400-600)*1000).toLocaleDateString('en-GB', {day:'2-digit',month:'short',timeZone:'UTC'}));
      // A pointer left over the chart by scrolling would take over from the keyboard.
      await page.mouse.move(0, 0);
      const slider = page.getByRole('slider', { name: 'Inspect altitude point' });
      await slider.focus(); await slider.press('Home');
      await expect(slider).toHaveValue('0');
      await slider.press('ArrowRight');
      await expect(slider).toHaveAttribute('aria-valuetext', /No altitude/);
      await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
      expect(await page.getByRole('complementary', { name: 'Selected flight details' }).evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      await audit(page);
      await chart.scrollIntoViewIfNeeded();
      await page.screenshot({ path: info.outputPath('large-text-graph.png') });
    });
  }
}
