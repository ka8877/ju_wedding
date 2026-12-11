import { expect, test } from './helpers';

test('three map apps are always in one row and receive the venue pin on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  const otherProviderRequests: string[] = [];
  page.on('request', request => { if (/https:\/\/(?:map\.kakao\.com|www\.tmap\.co\.kr|(?:maps|www)\.google\.com\/maps)/.test(request.url())) otherProviderRequests.push(request.url()); });
  await page.goto('/#location');
  const location = page.locator('[data-section="location"]');
  await expect(location.locator('.venue-map')).toHaveAttribute('data-map-provider', 'naver');
  await expect(location.locator('iframe')).toHaveCount(0);
  const nav = location.getByRole('navigation', { name: '예식장 길찾기' });
  const links = nav.getByRole('link');
  await expect(links).toHaveText(['N네이버지도', 'T티맵', '카카오맵']);
  await expect(nav.getByRole('link', { name: '네이버지도' })).toHaveAttribute('href', /^nmap:\/\/route\/car\?dlat=37.3768838&dlng=127.1043929&/);
  await expect(nav.getByRole('link', { name: '티맵' })).toHaveAttribute('href', /^tmap:\/\/route\?goalx=127.1043929&goaly=37.3768838&/);
  await expect(nav.getByRole('link', { name: '카카오맵' })).toHaveAttribute('href', 'kakaomap://route?ep=37.3768838,127.1043929&by=CAR');
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 740 });
    const bounds = await links.evaluateAll(elements => elements.map(el => {
      const { top, left, right, width, height } = el.getBoundingClientRect();
      return { top, left, right, width, height };
    }));
    expect(bounds.every(({ top, width, height }) => top === bounds[0].top && width >= 44 && height >= 44)).toBe(true);
    expect(bounds[0].right).toBeLessThanOrEqual(bounds[1].left);
    expect(bounds[1].right).toBeLessThanOrEqual(bounds[2].left);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  expect(otherProviderRequests).toEqual([]);
  const box = await location.getByRole('button', { name: '주소 복사' }).boundingBox();
  expect(box?.width).toBeGreaterThanOrEqual(44);
  expect(box?.height).toBeGreaterThanOrEqual(44);
  expect(await page.locator('.invite-hero-date').evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(13);
});
