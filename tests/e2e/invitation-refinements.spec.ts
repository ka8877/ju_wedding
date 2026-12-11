import { expect, test } from './helpers';
import type { Page } from '@playwright/test';
import { defaultWedding } from '../../src/lib/defaults';
import type { WeddingData } from '../../src/lib/types';

const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4AWP4+vrOfwAJUQO8AaEsBQAAAABJRU5ErkJggg==';

async function publishFixture(page: Page, data: WeddingData) {
  await page.goto('/');
  await page.evaluate(async wedding => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('jo-and-joo', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('wedding');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('wedding', 'readwrite');
      tx.objectStore('wedding').put({ data: wedding, updatedAt: '2026-11-17T00:00:00Z' }, 'published');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, data);
  await page.reload();
}

test('one palette background runs behind every invitation section and the page footer', async ({ page }) => {
  const data = structuredClone(defaultWedding);
  data.showVerse = true;
  data.design.showBlessing = true;
  data.photos = [{ id: 'moment', alt: '웨딩 사진', url: image }];
  data.accounts = [{ id: 'account', side: 'groom', bank: '테스트 은행', holder: '신랑', number: '000-000' }];
  data.guestFeatures.shuttle.gyeongju = '경주 출발';
  data.guestFeatures.opening.enabled = false;

  for (const variant of [
    { width: 390, template: 'letter', theme: 'olive', background: 'plain', color: 'rgb(241, 244, 238)' },
    { width: 1280, template: 'chapel', theme: 'midnight', background: 'paper', color: 'rgb(31, 43, 59)' },
  ] as const) {
    data.design.template = variant.template;
    data.design.background = variant.background;
    data.theme = variant.theme;
    await page.setViewportSize({ width: variant.width, height: 844 });
    await publishFixture(page, data);

    const invitation = page.locator('main.invitation');
    await expect(invitation).toHaveCSS('background-color', variant.color);
    await expect(invitation).toHaveCSS('background-image', variant.background === 'plain' ? 'none' : /gradient/);
    await expect(invitation.locator('[data-section]')).toHaveCount(8);
    await expect(invitation.locator('[data-section="verse"], [data-section="shuttle"]')).toHaveCount(0);
    await expect(invitation.getByRole('link', { name: '우리 청첩장 관리' })).toHaveCount(1);
    const surfaces = invitation.locator('.app-preview-note, .invite-sheet, .invite-hero, .invite-section-wrapper, [data-section], .invite-closing, .app-management');
    const painted = await surfaces.evaluateAll(elements => elements.filter(element => {
      const { backgroundColor, backgroundImage } = getComputedStyle(element);
      return backgroundColor !== 'rgba(0, 0, 0, 0)' || backgroundImage !== 'none';
    }).map(element => element.className));
    expect(painted).toEqual([]);
  }
});

test('the letter invitation presents saved wedding details before its artwork on small phones', async ({ page }) => {
  const data = structuredClone(defaultWedding);
  data.theme = 'peach';
  data.design.template = 'letter';
  data.design.coverLayout = 'theme';
  data.design.font = 'sans';
  data.design.heroTitle = '함께 쓰는\n우리의 다음 장';
  data.design.heroSubtitle = '소중한 분들과 함께할 우리의 시작';
  data.design.coverStyle = 'auto';
  data.invitation = '각자의 계절을 지나\n이제 같은 길을 걸으려 합니다.\n\n저희가 직접 쓴 이 초대의 말을\n오래 간직해 주세요.';
  data.closing = '오늘도 내일도, 소중한 마음을 기억하겠습니다.';
  data.coverPhoto = image;
  data.photos = [{ id: 'saved-moment', alt: '우리가 고른 소중한 순간', url: image }];
  data.guestFeatures.music.trackId = 'sunny-walk';

  await page.setViewportSize({ width: 390, height: 844 });
  await publishFixture(page, data);
  await expect(page.locator('.invitation')).toHaveAttribute('data-template', 'letter');
  await expect(page.locator('.invitation')).toHaveAttribute('data-theme', 'peach');
  await expect(page.locator('.invitation')).toHaveAttribute('data-font', 'sans');
  await expect(page.locator('#wedding-title .invite-title-line')).toHaveText(['함께 쓰는', '우리의 다음 장']);
  await expect(page.locator('.invite-hero-date')).toHaveText('2027년 2월 20일 토요일 오후 12:30');
  await expect(page.locator('.invite-hero-venue')).toHaveText(`${data.venue.name} ${data.venue.hall}`);
  await expect(page.locator('.invite-korean-names')).toContainText(data.groom.name);
  await expect(page.locator('.invite-korean-names')).toContainText(data.bride.name);
  await expect(page.locator('.invite-cover-image')).toHaveAttribute('src', image);
  await page.evaluate(async () => { await document.fonts.ready; });

  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await page.evaluate(() => window.scrollTo(0, 0));
    // A guest can read when and where without first scrolling past a portrait.
    await expect(page.locator('.invite-hero-date')).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.invite-hero-venue')).toBeInViewport({ ratio: 1 });
    const title = await page.locator('#wedding-title').boundingBox();
    const date = await page.locator('.invite-hero-date').boundingBox();
    const venue = await page.locator('.invite-hero-venue').boundingBox();
    const artwork = await page.locator('.invite-cover').boundingBox();
    expect(title!.y + title!.height).toBeLessThanOrEqual(date!.y);
    expect(date!.y + date!.height).toBeLessThanOrEqual(venue!.y);
    expect(venue!.y + venue!.height).toBeLessThanOrEqual(artwork!.y);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await page.locator('#wedding-title').evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
  }

  const invitation = page.locator('.invite-letter-copy');
  await invitation.scrollIntoViewIfNeeded();
  await expect(invitation).toHaveText(data.invitation);
  await expect(page.locator('.invite-family-row').first()).toContainText(`${data.groom.father} · ${data.groom.mother}`);
  await expect(page.locator('.invite-gallery-item img')).toHaveAttribute('src', image);
  await expect(page.locator('.invite-gallery-item img')).toHaveAttribute('alt', data.photos[0].alt);
  await expect(page.locator('.invite-closing > p')).toHaveText(data.closing);

  // Reading the refined layout must leave the complete saved invitation intact,
  // including settings that are not visible in this particular viewport.
  const saved = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('jo-and-joo', 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise<{ data: WeddingData; updatedAt: string }>((resolve, reject) => {
        const request = db.transaction('wedding').objectStore('wedding').get('published');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    } finally { db.close(); }
  });
  expect(saved.data).toEqual(data);
  expect(saved.updatedAt).toBe('2026-11-17T00:00:00Z');
});

test('small-phone shortcuts follow the configured sections and support returning to a shared section', async ({ page }) => {
  const data = structuredClone(defaultWedding);
  data.design.hiddenSections = ['invitation'];
  data.guestFeatures.opening.enabled = false;
  data.guestFeatures.rsvp.enabled = true;
  await page.setViewportSize({ width: 320, height: 740 });
  await publishFixture(page, data);

  const nav = page.getByRole('navigation', { name: '청첩장 바로가기' });
  await expect(nav.getByRole('link')).toHaveText(['오시는 길', '참석 응답']);
  await nav.getByRole('link', { name: '참석 응답' }).click();
  await expect(page).toHaveURL(/#rsvp$/);
  const rsvp = page.locator('#rsvp');
  await expect(rsvp.locator('h2')).toBeInViewport();
  await page.reload();
  await expect(rsvp).toBeFocused();
  await expect(rsvp.locator('h2')).toBeInViewport();
});

test('editor preview shortcuts keep the admin route and return to the current edit', async ({ page }) => {
  await page.goto('/#/admin');
  await page.getByRole('button', { name: '미리보기', exact: true }).click();
  const preview = page.getByRole('dialog', { name: '청첩장 실시간 미리보기' });
  await preview.getByRole('button', { name: '오시는 길', exact: true }).click();
  await expect(preview.locator('#location')).toBeFocused();
  await expect(preview.locator('#location h2')).toBeInViewport();
  await expect(page).toHaveURL(/#\/admin$/);
  await page.keyboard.press('Escape');
  await expect(preview).toHaveCount(0);
  await expect(page.getByRole('button', { name: '미리보기', exact: true })).toBeFocused();
});
