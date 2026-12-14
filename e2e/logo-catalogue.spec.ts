import { expect, test } from '@playwright/test';

test.use({ serviceWorkers: 'block' });
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABQAAAAUCAIAAAAC64paAAAALElEQVR4nGNkCN3NQC5gIlsnw6hmkgET6VoQYFQziYCJVA3IYFQziYCiAAMAccQBOL5InQcAAAAASUVORK5CYII=', 'base64');
const cases = [
  { callsign: 'SWA123', logo: '/airline-logos/WN.png' },
  { callsign: 'CLX123', logo: '/airline-logos/CV.svg' },
  { callsign: 'TVS123', logo: '/airline-logos/QS.svg' },
  { callsign: 'ITY123', logo: 'https://images.kiwi.com/airlines/64x64/AZ.png' },
  { callsign: 'TKJ123', logo: 'https://images.kiwi.com/airlines/64x64/VF.png' },
  { callsign: 'HOP72QH', logo: '/airline-logos/operators/HOP.png' },
  { callsign: 'UPS123', logo: '/airline-logos/operators/UPS.png' },
  { callsign: 'EFW123', logo: '/airline-logos/operators/EFW.png' },
  { callsign: 'JDL123', logo: '/airline-logos/operators/JDL.png' },
  { callsign: 'CSW123', badge: 'CSW' },
  { callsign: 'ZZZ123' },
  { callsign: 'AFR123', registration: 'AF-R123', airline_code: 'AFR' },
];
test('operator marks decode and unidentified aircraft have plain labels', async ({ page }) => {
  test.setTimeout(60_000);
  const now = Math.floor(Date.now()/1000);
  const flights = cases.map(({ callsign, registration, airline_code }, i) => ({
    icao24: `abc12${i}`, callsign, registration, airline_code, aircraft_type: 'B738', latitude: 48.5 + i * .005,
    longitude: 2.2 + i * .005, baro_altitude: 10000, velocity: 200, on_ground: false, time_position: now,
  }));
  await page.route('**/api/**',route => {
    const path = new URL(route.request().url()).pathname;
    const body = path === '/api/live-flights' ? {states:flights,time:now,count:flights.length} : path === '/api/health' ? {live_available:true} : {success:true,configurations:[],track:{path:[]},airframe:{},history:[],sources:[]};
    return route.fulfill({json:body});
  });
  await page.route('https://tile.openstreetmap.org/**', route => route.fulfill({ contentType: 'image/png', body: png }));
  await page.route('**/airline-logos/operators/CSW.png', route => route.abort());
  await page.route('https://api.planespotters.net/**',r=>r.fulfill({json:{photos:[]}}));
  await page.route('https://images.kiwi.com/**', route => route.fulfill({ contentType: 'image/png', body: png }));
  await page.goto('/?at=48.5,2.2,12');
  for (const [i, fixture] of cases.entries()) {
    const marker = page.locator(`[data-icao24="abc12${i}"]`).first();
    await marker.dispatchEvent('mousedown');
    const wrapper=page.locator('.aircraft-marker-wrap').filter({has:page.locator(`[data-icao24="abc12${i}"]`)});
    await expect(wrapper.locator('.aircraft-label b')).toHaveText(fixture.callsign);
    const logo = wrapper.locator('.airline-logo');
    if (fixture.logo) {
      await expect(logo).toHaveAttribute('src', fixture.logo);
      await expect.poll(() => logo.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
    } else {
      await expect(logo).toHaveCount(0);
    }
    const badge = wrapper.locator('.airline-badge');
    if (fixture.badge) await expect(badge).toHaveText(fixture.badge);
    else await expect(badge).toHaveCount(0);
  }
});
