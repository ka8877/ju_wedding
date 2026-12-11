import { expect, test } from './helpers';

test('three map apps are always in one row and receive the venue pin on mobile', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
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
  const actions = nav.locator('.invite-map-actions > :is(a,button)');
  await expect(actions).toHaveText(['네이버지도', '티맵지도', '카카오내비']);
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
  const box = await location.getByRole('button', { name: '주소 복사' }).boundingBox();
  expect(box?.width).toBeGreaterThanOrEqual(44);
  expect(box?.height).toBeGreaterThanOrEqual(44);
  expect(await page.locator('.invite-hero-date').evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(13);
  const kakao = nav.getByRole('button', { name: '카카오내비', exact: true });
  await expect(kakao).toHaveAttribute('data-kakaonavi-ready', 'false');
  await kakao.click();
  await expect(nav.getByRole('status')).toHaveText('목적지를 복사해 카카오내비 앱에서 검색해 주세요.');
  await expect(nav.getByRole('link', { name: '카카오내비 앱 보기' })).toHaveAttribute('href', /apps\.apple\.com\/kr\/app\/id417698849/);
  await expect(nav.getByRole('link', { name: '카카오맵에서 경로 보기' })).toHaveAttribute('href', /^https:\/\/map\.kakao\.com\/link\/to\/.+,37\.3768838,127\.1043929$/);
  await nav.getByRole('button', { name: '목적지 복사', exact: true }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('경기 성남시 분당구 분당수서로 477');
});
