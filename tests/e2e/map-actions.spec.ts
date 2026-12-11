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
  await expect(nav.getByRole('heading', { name: '내비게이션', exact: true })).toBeVisible();
  await expect(nav.getByText('원하시는 앱을 선택하시면 길안내가 시작됩니다.', { exact: true })).toBeVisible();
  const actions = nav.getByRole('link');
  await expect(actions).toHaveText(['네이버지도', '티맵지도', '카카오맵']);
  const icons = actions.locator('img[alt=""]');
  await expect(icons).toHaveCount(3);
  expect(await icons.evaluateAll(async images => {
    const sources = await Promise.all(images.map(async image => {
      const icon = image as HTMLImageElement;
      await icon.decode();
      return new URL(icon.src).origin === window.location.origin && icon.naturalWidth > 0 ? icon.src : '';
    }));
    return !sources.includes('') && new Set(sources).size === 3;
  })).toBe(true);
  await expect(nav.getByRole('link', { name: '네이버지도' })).toHaveAttribute('href', /^nmap:\/\/route\/car\?dlat=37.3768838&dlng=127.1043929&/);
  await expect(nav.getByRole('link', { name: '티맵지도' })).toHaveAttribute('href', /^tmap:\/\/route\?goalx=127.1043929&goaly=37.3768838&/);
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 740 });
    const bounds = await actions.evaluateAll(elements => elements.map(el => {
      const { top, left, right, width, height } = el.getBoundingClientRect();
      return { top, left, right, width, height };
    }));
    expect(bounds.every(({ top, width, height }) => top === bounds[0].top && width >= 44 && height >= 44)).toBe(true);
    expect(bounds[0].right).toBeLessThanOrEqual(bounds[1].left);
    expect(bounds[1].right).toBeLessThanOrEqual(bounds[2].left);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  expect(otherProviderRequests).toEqual([]);
  const copyButton = location.getByRole('button', { name: '주소 복사' });
  await expect(copyButton).toBeVisible();
  // The animated section can introduce subpixel error in viewport-space bounds.
  const box = (await copyButton.boundingBox())!;
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44 - 0.001);
  expect(await page.locator('.invite-hero-date').evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(13);
  const kakao = nav.getByRole('link', { name: '카카오맵', exact: true });
  const destination = 'https://map.kakao.com/link/to/' + encodeURIComponent('HD현대글로벌R&D센터') + ',37.3768838,127.1043929';
  await expect(kakao).toHaveAttribute('href', destination);
  await page.route('https://map.kakao.com/**', route => route.fulfill({ contentType: 'text/plain', body: '테스트 목적지' }));
  await kakao.click();
  await expect(page).toHaveURL(destination);
});
