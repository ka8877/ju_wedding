import { expect, test } from './helpers';
import type { Page } from '@playwright/test';
import { defaultWedding } from '../../src/lib/defaults';
import type { WeddingData } from '../../src/lib/types';

const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4AWP4+vrOfwAJUQO8AaEsBQAAAABJRU5ErkJggg==';

async function publishFixture(page: Page, data: WeddingData) {
  await page.route(/^https:\/\/(?:maps|www)\.google\.com\//, route => route.fulfill({ contentType: 'text/html', body: '<p>지도 테스트</p>' }));
  await page.goto('/');
  await page.evaluate(async wedding => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('jo-and-joo', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('wedding');
      request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('wedding', 'readwrite');
      tx.objectStore('wedding').put({ data: wedding, updatedAt: '2026-11-12T00:00:00Z' }, 'published');
      tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, data);
  await page.reload();
}

test('known wedding facts, family order, transport and shuttle guidance appear in the chosen section order', async ({ page }) => {
  const data = structuredClone(defaultWedding);
  data.photos = [{ id: 'wedding-moment', alt: '함께한 날', url: image }];
  data.venue.lat = null; data.venue.lng = null;
  data.venue.subway = '지하철 안내 테스트'; data.venue.bus = '버스 안내 테스트'; data.venue.car = '자가용 안내 테스트';
  data.venue.parking = '지하 주차장 2시간 무료';
  data.venue.transport = data.venue.bus;
  data.guestFeatures.shuttle.gyeongju = '경주 탑승 안내 테스트';
  data.accounts = [
    { id: 'groom-account', side: 'groom', bank: '테스트은행', number: '111-222', holder: '조현범' },
    { id: 'bride-account', side: 'bride', bank: '테스트은행', number: '333-444', holder: '권주영' },
  ];
  await publishFixture(page, data);
  await expect(page.locator('.invite-hero-date')).toHaveText('2027년 2월 20일 토요일 낮 12시 30분');
  await expect(page.locator('.invite-portrait-heading')).toHaveText(/2027 \/ 02 \/ 20\s*SATURDAY/);
  await expect(page.locator('.invite-portrait-details .invite-korean-names')).toHaveCSS('font-weight', '700');
  await expect(page.locator('.invite-hero-venue')).toContainText('HD현대그룹 글로벌 R&D센터 아산홀');
  await expect(page.locator('.invite-family-row').first()).toContainText('조성진 · 이진용');
  await expect(page.locator('.invite-family-row').first()).toContainText('의 장남');
  await expect(page.locator('.invite-family-row').first().locator('strong')).toHaveText('현범');
  await expect(page.locator('.invite-family-row').nth(1)).toContainText('권용덕 · 이선애');
  await expect(page.locator('.invite-family-row').nth(1)).toContainText('의 차녀');
  await expect(page.locator('.invite-family-row').nth(1).locator('strong')).toHaveText('주영');
  expect(await page.locator('.invite-hero, .invite-content-section').evaluateAll(elements => elements.map(element => element.getAttribute('data-section') || 'cover'))).toEqual(['cover', 'invitation', 'gallery', 'calendar', 'rsvp', 'snap', 'location', 'accounts']);
  const directions = page.locator('#location .invite-directions');
  await expect(directions.getByRole('heading')).toHaveText(['지하철 이용 시', '버스 이용 시', '자가용 이용 시', '주차안내', data.guestFeatures.shuttle.title]);
  const subway = directions.locator(':scope > div').first();
  await expect(subway.locator('h4 + .venue-map-station + p')).toHaveText(data.venue.subway);
  await expect(subway.getByRole('link', { name: '정자역 정보' })).toBeVisible();
  await expect(directions.getByText(data.venue.bus, { exact: true })).toHaveCount(1);
  await expect(directions.getByText(data.venue.parking, { exact: true })).toBeVisible();
  const rows = directions.locator(':scope > div');
  expect(await rows.evaluateAll(items => items.every((item, index) =>
    Number(getComputedStyle(item.querySelector('h4')!).fontWeight) >= 600 &&
    (index === 0 || parseFloat(getComputedStyle(item).borderTopWidth) >= 1)
  ))).toBe(true);
  await expect(page.getByRole('link', { name: '카카오맵', exact: true })).toBeVisible();
  const shuttle = page.locator('#location .invite-directions .invite-shuttle-direction');
  await expect(shuttle).toBeVisible();
  await expect(shuttle.locator('p')).toHaveText('경주 탑승 안내 테스트');
  await expect(shuttle.locator('h4, button, p')).toHaveText([data.guestFeatures.shuttle.title, '경주 대절버스 신청', '경주 탑승 안내 테스트']);
  await expect(page.locator('.invite-gallery-item')).toHaveCount(1);
  await expect(page.locator('[data-section="shuttle"]')).toHaveCount(0);
  await expect(page.locator('#location')).not.toContainText('대전 출발');
  const accounts = page.locator('[data-section="accounts"]');
  await expect(accounts.locator('.invite-subtitle')).toHaveText('참석이 어려우신 분들을 위해 계좌번호를 기재하였습니다. 너그러운 마음으로 양해 부탁드립니다.');
  const summaries = accounts.locator('summary');
  await expect(summaries.locator('span:first-child')).toHaveText(['신랑측', '신부측']);
  expect(await summaries.evaluateAll(items => items.every(item => {
    const bounds = item.getBoundingClientRect();
    const text = document.createRange();
    text.selectNodeContents(item.querySelector('span')!);
    const label = text.getBoundingClientRect();
    const indicator = item.querySelector('[aria-hidden="true"]')!.getBoundingClientRect();
    return Math.abs((label.left + label.right - bounds.left - bounds.right) / 2) < 1.5 && indicator.left > label.right;
  }))).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('empty gallery and shuttle details do not add unfinished sections to the guest invitation', async ({ page }) => {
  const data = structuredClone(defaultWedding);
  Object.assign(data.guestFeatures.shuttle, { daejeon: '이전 청첩장에 남은 대전 안내' });
  await publishFixture(page, data);
  await expect(page.locator('.invitation')).toBeVisible();
  await expect(page.locator('[data-section="gallery"]')).toHaveCount(0);
  await expect(page.locator('[data-section="shuttle"]')).toHaveCount(0);
  await expect(page.locator('.invite-gallery-empty')).toHaveCount(0);
  const location = page.locator('[data-section="location"]');
  await expect(location.locator('.invite-shuttle-direction h4')).toHaveText('대절버스 이용 안내');
  await expect(location.locator('.invite-shuttle-direction p')).toHaveCount(0);
  await expect(location.getByRole('button', { name: '경주 대절버스 신청', exact: true })).toBeVisible();
  await expect(location).not.toContainText('이전 청첩장에 남은 대전 안내');
});

async function albumWithMixedShapes(page: Page, count: number) {
  const urls = await page.evaluate(() => [[60, 140], [160, 70], [80, 80]].map(([width, height]) => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas.toDataURL('image/png');
  }));
  return Array.from({ length: count }, (_, i) => ({ id: `photo-${i}`, alt: `테스트 사진 ${i + 1}`, url: urls[i % urls.length] }));
}

test('the collage shows three square tiles, then two larger squares and preserves album order', async ({ page }) => {
  const data = structuredClone(defaultWedding);
  data.design.galleryLayout = 'mosaic';
  data.guestFeatures.gallery.collapsedRows = 3;
  data.photos = await albumWithMixedShapes(page, 16);
  await publishFixture(page, data);
  const photos = page.locator('.invite-gallery-item');
  await expect(photos).toHaveCount(8);
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const tiles = await photos.evaluateAll(elements => elements.map(element => element.getBoundingClientRect().toJSON()));
    expect(tiles.every(tile => Math.abs(tile.width - tile.height) < 1)).toBe(true);
    for (const row of [tiles.slice(0, 3), tiles.slice(3, 5), tiles.slice(5, 8)]) {
      expect(row.every(tile => Math.abs(tile.y - row[0].y) < 1 && Math.abs(tile.width - row[0].width) < 1)).toBe(true);
    }
    expect(tiles[3].width).toBeGreaterThan(tiles[0].width);
    expect(tiles[3].y).toBeGreaterThan(tiles[0].y);
    expect(tiles[5].y).toBeGreaterThan(tiles[3].y);
  }
  const expand = page.getByRole('button', { name: '사진 더보기 (8장)', exact: true });
  await expand.click();
  await expect(photos).toHaveCount(16);
  const [first, fifthLeft, fifthRight, sixth] = await Promise.all([0, 11, 12, 13].map(index => photos.nth(index).boundingBox()));
  expect(fifthLeft!.x).toBe(first!.x);
  expect(fifthLeft!.y).toBe(fifthRight!.y);
  expect(fifthLeft!.width).toBeGreaterThan(first!.width);
  expect(Math.abs(fifthRight!.width - fifthRight!.height)).toBeLessThan(1);
  expect(sixth!.y).toBeGreaterThan(fifthLeft!.y);
  await photos.nth(9).click();
  const lightbox = page.getByRole('dialog', { name: '웨딩 사진 크게 보기' });
  await expect(lightbox).toContainText('10 / 16');
  await page.keyboard.press('ArrowRight');
  await expect(lightbox).toContainText('11 / 16');
  await expect(lightbox.locator('.invite-lightbox-caption')).toHaveText('테스트 사진 11');
  const nextPhoto = lightbox.getByRole('button', { name: '다음 사진' });
  await expect(nextPhoto).toBeInViewport({ ratio: 1 });
  const navY = (await nextPhoto.boundingBox())!.y;
  await expect(lightbox.getByRole('img', { name: '테스트 사진 11' })).toBeInViewport({ ratio: 1 });
  const touch = await page.context().newCDPSession(page);
  const stage = (await lightbox.locator('.invite-lightbox-stage').boundingBox())!;
  const x = Math.round(stage.x + stage.width * .5), y = Math.round(stage.y + stage.height * .5);
  for (const [dx, dy, expected] of [[0, 75, 11], [-90, 3, 12], [95, 0, 11]]) {
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx, y: y + dy }] });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(lightbox.getByRole('status')).toHaveText(`${expected} / 16`);
    expect((await nextPhoto.boundingBox())!.y).toBe(navY);
  }
  await touch.detach();
  await page.keyboard.press('Escape');
  await expect(photos.nth(9)).toBeFocused();
  await page.getByRole('button', { name: '갤러리 접기', exact: true }).click();
  await expect(photos).toHaveCount(8);
  await expect(expand).toBeVisible();
  await photos.nth(7).click();
  await page.keyboard.press('ArrowRight');
  await expect(lightbox).toContainText('9 / 16');
});

test('the single-row gallery lets guests scroll through every evenly sized photo on mobile', async ({ page }) => {
  const data = structuredClone(defaultWedding);
  data.design.galleryLayout = 'film';
  data.guestFeatures.gallery.collapsedRows = 1;
  data.guestFeatures.opening.enabled = false;
  data.photos = await albumWithMixedShapes(page, 12);
  await publishFixture(page, data);
  const gallery = page.locator('.invite-gallery--film');
  const photos = gallery.getByRole('button');
  await expect(photos).toHaveCount(data.photos.length);
  await expect(page.getByRole('button', { name: /사진 더보기|갤러리 접기/ })).toHaveCount(0);
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const tiles = await photos.evaluateAll(elements => elements.map(photo => photo.getBoundingClientRect().toJSON()));
    const first = tiles[0];
    expect(first.width).toBeGreaterThanOrEqual(44);
    expect(first.width).toBeLessThanOrEqual(150);
    for (const tile of tiles) {
      expect(tile.y).toBe(first.y);
      expect(tile.width).toBeCloseTo(first.width, 0);
      expect(tile.height).toBeCloseTo(first.width, 0);
    }
    expect(await gallery.evaluate(element => element.scrollWidth > element.clientWidth)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await photos.last().scrollIntoViewIfNeeded();
  await expect(photos.last()).toBeInViewport({ ratio: 0.99 });
  expect(await gallery.evaluate(element => element.scrollLeft)).toBeGreaterThan(0);
  await photos.last().click();
  const lightbox = page.getByRole('dialog', { name: '웨딩 사진 크게 보기' });
  await expect(lightbox.getByRole('status')).toHaveText('12 / 12');
  await expect(lightbox.getByRole('img')).toHaveAccessibleName('테스트 사진 12');
});

test('music waits for a tap and stops when paused or the page becomes hidden', async ({ page }) => {
  await page.addInitScript(() => {
    const contexts: AudioContext[] = [];
    (window as Window & { weddingAudioContexts?: AudioContext[] }).weddingAudioContexts = contexts;
    window.AudioContext = new Proxy(window.AudioContext, { construct(Target, args) { const context = Reflect.construct(Target, args) as AudioContext; contexts.push(context); return context; } });
  });
  await page.goto('/');
  const play = page.getByRole('button', { name: '배경음악 재생', exact: true });
  await expect(play).toHaveAttribute('aria-pressed', 'false');
  expect(await page.evaluate(() => (window as Window & { weddingAudioContexts?: AudioContext[] }).weddingAudioContexts?.length)).toBe(0);
  await play.click();
  await expect(page.getByRole('button', { name: '배경음악 일시정지', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => page.evaluate(() => (window as Window & { weddingAudioContexts?: AudioContext[] }).weddingAudioContexts?.[0].state)).toBe('running');
  await page.getByRole('button', { name: '배경음악 일시정지', exact: true }).click();
  await expect(play).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as Window & { weddingAudioContexts?: AudioContext[] }).weddingAudioContexts?.[0].state)).toBe('closed');
  await play.click();
  await expect(page.getByRole('button', { name: '배경음악 일시정지', exact: true })).toBeVisible();
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
  await expect(play).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as Window & { weddingAudioContexts?: AudioContext[] }).weddingAudioContexts?.[1].state)).toBe('closed');
});

test('the calendar shows the Korean wedding day and a legible three-part timer before the ceremony', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.clock.setFixedTime(new Date('2027-02-20T11:00:00+09:00'));
  await page.goto('/#our-invitation');
  const calendar = page.locator('[data-section="calendar"]');
  await expect(calendar.locator('.invite-calendar-title')).toHaveText('2027.02.20');
  await expect(calendar.locator('.invite-calendar-title')).toHaveCSS('font-size', '20px');
  await expect(calendar.locator('.invite-subtitle')).toHaveText('토요일 낮 12시 30분');
  await expect(calendar.locator('.invite-subtitle')).toHaveCSS('font-size', '14px');
  await expect(calendar.locator('.invite-day-badge')).toHaveCount(0);
  await expect(calendar).not.toContainText('D-DAY');
  await expect(calendar.locator('.is-wedding-day')).toHaveAccessibleName('20일, 결혼식');
  const timer = calendar.getByRole('timer');
  await expect(timer).toBeVisible();
  await expect(timer).toHaveAccessibleName('예식까지 0일 1시간 30분');
  await expect(timer.locator('strong')).toHaveText(['00', '01', '30']);
  await expect(timer.locator('strong').first()).toHaveCSS('font-size', '21px');
  const labels = timer.getByText(/^(DAYS|HOURS|MIN)$/);
  await expect(labels).toHaveText(['DAYS', 'HOURS', 'MIN']);
  const numbers = await timer.locator('strong').evaluateAll(elements => elements.map(el => el.getBoundingClientRect().toJSON()));
  const captions = await labels.evaluateAll(elements => elements.map(el => el.getBoundingClientRect().toJSON()));
  for (const [i, number] of numbers.entries()) {
    expect(captions[i].bottom).toBeLessThanOrEqual(number.top + 1);
    expect(number.top).toBe(numbers[0].top);
    if (i) expect(number.left).toBeGreaterThan(numbers[i - 1].right);
  }
  await expect(calendar.locator('.invite-countdown-note')).toHaveText('오늘, 두 사람이 하나 되는 소중한 날입니다.');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
