import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { createRequire } from 'node:module';
import { expect, test } from '@playwright/test';
import jsQR from 'jsqr';
import { publicSupabaseConfig } from '../../src/lib/public-config';
import { ceremonyDayTime } from '../../src/lib/ceremony-date';
import { defaultDesign } from '../../src/lib/design';
import { getVenueCoordinates, getVenueStation } from '../../src/lib/venue-map';
import type { Venue, WeddingDesign } from '../../src/lib/types';
import { renderedFonts } from '../e2e/rendered-fonts';

interface PublishedSettings {
  groom: string;
  bride: string;
  date: string;
  time: string;
  venue: Venue;
  font: WeddingDesign['font'] | null;
  fontSize: WeddingDesign['fontSize'] | null;
  hidden: WeddingDesign['hiddenSections'] | null;
  opening: boolean | null;
}

const { PNG } = createRequire(import.meta.url)('pngjs') as {
  PNG: { sync: { read: (bytes: Buffer) => { width: number; height: number; data: Uint8Array } } };
};

function redact(value: string) {
  return value.replace(/([?&](?:auth|token|clientId|ncpKeyId|key)=)[^&\s"']+/gi, '$1[redacted]');
}

test('the direct admin URL opens the login page for a signed-out visitor', async ({ page }) => {
  await page.goto('/#/admin');
  await expect(page.getByLabel('이메일', { exact: true })).toBeVisible();
  await expect(page.getByLabel('비밀번호', { exact: true })).toBeVisible();
  await expect(page.locator('.admin-app')).toHaveCount(0);
});

test('the deployed site respects guest access and serves the published invitation when open', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  const visibility = await page.request.post(`${publicSupabaseConfig.url}/rest/v1/rpc/get_published_wedding`, {
    params: { select: [
      'groom:data->groom->>name', 'bride:data->bride->>name', 'date:data->>date', 'time:data->>time',
      'venue:data->venue', 'font:data->design->>font', 'fontSize:data->design->>fontSize',
      'hidden:data->design->hiddenSections', 'opening:data->guestFeatures->opening->enabled',
    ].join(',') },
    headers: { apikey: publicSupabaseConfig.key }, data: {},
  });
  expect([200, 423]).toContain(visibility.status());
  const settings: PublishedSettings | undefined = visibility.ok() ? (await visibility.json())[0] : undefined;
  if (!settings) {
    if (visibility.status() === 423) expect(await visibility.json()).toMatchObject({ code: 'PT423', message: 'invitation_paused' });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: '서비스 준비 중', exact: true })).toBeVisible();
    await expect(page.locator('.invitation, .invite-opening, .venue-map, .admin-app')).toHaveCount(0);
    await expect(page.locator('a[href$="#/admin"]')).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath('guest-preparation.png') });
    return;
  }
  const openingEnabled = settings.opening ?? true;
  const events: { kind: string; message: string }[] = [];
  const isMapHost = (value: string) => {
    try { return /(?:^|\.)(?:naver\.com|pstatic\.net)$/.test(new URL(value).hostname); }
    catch { return false; }
  };
  page.on('console', message => {
    if (message.type() === 'error' || message.type() === 'warning') events.push({ kind: message.type(), message: redact(message.text()) });
  });
  page.on('pageerror', error => events.push({ kind: 'pageerror', message: redact(error.message) }));
  page.on('requestfailed', request => {
    if (isMapHost(request.url())) events.push({ kind: 'requestfailed', message: `${redact(request.url())}: ${request.failure()?.errorText}` });
  });
  page.on('response', response => {
    if (isMapHost(response.url()) && (response.status() >= 400 || response.url().includes('/maps.js'))) {
      const url = new URL(response.url());
      events.push({ kind: 'response', message: `${response.status()} ${url.origin}${url.pathname}` });
    }
  });
  const map = page.locator('[data-section="location"] .venue-map');
  try {
    if (openingEnabled) await page.addInitScript(() => {
      const proof = { started: 0, ended: 0, maxVideoTime: 0, duration: 0, decodedFrame: false, filmEnded: false, nameRevealTime: 0, media: '' };
      (window as Window & { invitationOpeningProof?: typeof proof }).invitationOpeningProof = proof;
      const sample = () => {
        const cover = document.querySelector<HTMLDialogElement>('.invite-opening');
        if (cover?.open) {
          if (!proof.started) proof.started = performance.now();
          proof.media = cover.dataset.openingMedia || '';
          const film = cover.querySelector<HTMLVideoElement>('.invite-opening-film');
          if (film) {
            proof.maxVideoTime = Math.max(proof.maxVideoTime, film.currentTime);
            if (Number.isFinite(film.duration)) proof.duration = film.duration;
            proof.decodedFrame ||= film.readyState >= 2 && film.currentTime > 1;
            proof.filmEnded ||= film.ended;
            if (!proof.nameRevealTime && cover.dataset.namesVisible === 'true' && film.currentTime > 0) proof.nameRevealTime = film.currentTime;
          }
        } else if (proof.started && !proof.ended) proof.ended = performance.now();
        // Navigation and public-data loading can precede the film by many
        // seconds. Observe until actual dismissal; the test bounds its lifetime.
        if (!proof.ended) requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });
    // Use the actual shared URL and reload the same tab, including with the
    // browser's reduced-motion preference. A forced replay query would conceal
    // either automatic bypass of the requested full entrance.
    const visits = openingEnabled ? ['initial', 'reload', 'reduced-motion'] : ['initial'];
    for (const visit of visits) {
      if (visit === 'reduced-motion') await page.emulateMedia({ reducedMotion: 'reduce' });
      if (visit === 'initial') await page.goto('/', { waitUntil: 'domcontentloaded' });
      else await page.reload({ waitUntil: 'domcontentloaded' });
      expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(visit === 'reduced-motion');
      await expect(page.locator('#wedding-title')).toBeVisible();
      if (!openingEnabled) {
        await expect(page.locator('.invite-opening')).toHaveCount(0);
        continue;
      }
      await expect(page.locator('.invite-opening')).toBeVisible();
      await expect(page.locator('.invite-opening-door, .invite-opening-seal')).toHaveCount(0);
      const opening = page.locator('.invite-opening');
      await expect(opening).toHaveAttribute('data-portrait-visible', 'true', { timeout: 12_000 });
      await expect(opening.locator('.invite-opening-still')).toHaveCSS('object-fit', 'cover');
      if (await opening.getAttribute('data-opening-media') === 'fallback') {
        await expect.poll(() => opening.locator('.invite-opening-ribbon-fallback').evaluate(element => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
      }
      await expect(opening).toHaveAttribute('data-names-visible', 'true', { timeout: 10_000 });
      await page.screenshot({ path: testInfo.outputPath(visit === 'initial' ? 'entrance-garden.png' : `entrance-garden-${visit}.png`) });
      await expect(page.locator('.invite-opening')).toHaveCount(0, { timeout: 22_000 });
      await expect.poll(() => page.evaluate(() => (window as Window & { invitationOpeningProof?: { ended: number } }).invitationOpeningProof?.ended || 0)).toBeGreaterThan(0);
      const proof = await page.evaluate(() => (window as Window & { invitationOpeningProof?: { started: number; ended: number; maxVideoTime: number; duration: number; decodedFrame: boolean; filmEnded: boolean; nameRevealTime: number; media: string } }).invitationOpeningProof);
      expect(proof).toBeDefined();
      if (proof!.media === 'video') {
        expect(proof!.ended - proof!.started).toBeGreaterThanOrEqual(10_000);
        expect(proof!.duration).toBeGreaterThan(10);
        expect(proof!.maxVideoTime).toBeCloseTo(proof!.duration, 1);
        expect(proof!.decodedFrame).toBe(true);
        expect(proof!.filmEnded).toBe(true);
        expect(proof!.nameRevealTime).toBeGreaterThanOrEqual(7.4);
      } else {
        expect(proof!.media).toBe('fallback');
      }
      console.log(`Production entrance proof (${visit}):`, JSON.stringify(proof));
    }
    const invitation = page.locator('.invitation');
    await expect(page.locator('a[href$="#/admin"]')).toHaveCount(0);
    await expect(invitation.locator('.invite-closing-names')).toContainText(settings.groom);
    await expect(invitation.locator('.invite-closing-names')).toContainText(settings.bride);
    const fontFamilies: Record<string, string> = {
      'gowun-dodum': 'Gowun Dodum', 'gowun-crimson': 'Gowun Dodum', serif: 'Noto Serif KR', sans: 'Noto Sans KR', romantic: 'Gowun Batang',
      myeongjo: 'Nanum Myeongjo', handwriting: 'Nanum Pen Script', 'clear-handwriting': 'Gaegu',
    };
    const selectedFont = settings.font ?? defaultDesign.font;
    await expect(invitation).toHaveAttribute('data-font', selectedFont);
    const expectedFamily = fontFamilies[selectedFont];
    expect(expectedFamily).toBeTruthy();
    const handwritten = selectedFont === 'handwriting' || selectedFont === 'clear-handwriting';
    await expect(invitation.locator('.invite-hero nav')).toHaveCount(0);
    for (const selector of ['.invite-korean-names span', '.invite-hero-date', '.invite-letter-copy', '.invite-calendar-grid > span', '.invite-outline-button', '.invite-closing-names', '.invite-music-toggle']) {
      const text = invitation.locator(selector).first();
      if (await text.count()) expect(await text.evaluate(element => getComputedStyle(element).fontFamily)).toContain(expectedFamily);
    }

    const calendar = invitation.locator('[data-section="calendar"]');
    const showCalendar = Boolean(settings.date) && !settings.hidden?.includes('calendar');
    await expect(calendar).toHaveCount(showCalendar ? 1 : 0);
    if (showCalendar) {
      const size = settings.fontSize ?? defaultDesign.fontSize;
      const scale = { small: .9, normal: 1, large: 1.16 }[size];
      const date = calendar.locator('.invite-calendar-title time');
      const time = calendar.locator('.invite-subtitle');
      await expect(date).toHaveAttribute('datetime', settings.date);
      await expect(date).toHaveText(settings.date.replaceAll('-', '.'));
      await expect(time).toHaveText(ceremonyDayTime(new Date(`${settings.date}T12:00:00+09:00`), settings.time));
      if (!handwritten) {
        expect(await date.evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeCloseTo(20 * scale);
        expect(await time.evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeCloseTo(14 * scale);
      }
      await expect(calendar.locator('.invite-day-badge')).toHaveCount(0);
      if (selectedFont === 'gowun-crimson') {
        expect(await renderedFonts(page, '.invite-calendar-title time')).toContainEqual(expect.stringMatching(/Crimson Pro/));
        expect(await renderedFonts(page, '.invite-calendar-section .invite-subtitle')).toContainEqual(expect.stringMatching(/Gowun Dodum/));
      }
    }
    if (selectedFont === 'gowun-crimson') {
      const mixedLabelFonts = await renderedFonts(page, '.wedding-share-button--qr');
      expect(mixedLabelFonts).toEqual(expect.arrayContaining([expect.stringMatching(/Crimson Pro/), expect.stringMatching(/Gowun Dodum/)]));
    }
    await page.screenshot({ path: testInfo.outputPath('invitation-mobile.png') });
    const location = invitation.locator('[data-section="location"]');
    const showLocation = !settings.hidden?.includes('location');
    await expect(location).toHaveCount(showLocation ? 1 : 0);
    const showMap = showLocation && Boolean(settings.venue.name || settings.venue.address);
    await expect(map).toHaveCount(showMap ? 1 : 0);
    if (showMap) {
      await location.scrollIntoViewIfNeeded();
      const nav = location.getByRole('navigation', { name: '예식장 길찾기' });
      await expect(nav.locator('.invite-map-actions').getByRole('link')).toHaveText(['네이버지도', '티맵지도', '카카오맵']);
      const kakao = nav.getByRole('link', { name: '카카오맵', exact: true });
      const pin = getVenueCoordinates(settings.venue);
      const name = settings.venue.name.trim(), address = settings.venue.address.trim();
      const destination = pin
        ? `to/${encodeURIComponent(name || address)},${pin.lat},${pin.lng}`
        : `search/${encodeURIComponent([name, address].filter(Boolean).join(' '))}`;
      await expect(kakao).toHaveAttribute('href', `https://map.kakao.com/link/${destination}`);
      await expect(map).toHaveAttribute('data-map-provider', 'naver');
      await expect(map).toHaveAttribute('data-map-state', 'ready', { timeout: 25_000 });
      await expect(map.getByRole('region')).toBeVisible();
      await expect.poll(() => map.evaluate(element => [...element.querySelectorAll('img')].some(image => {
        return image.complete && image.naturalWidth >= 128 && image.naturalHeight >= 128
          && /(?:naver\.com|pstatic\.net)/.test(image.src) && !/logo|marker|control/i.test(image.src);
      })), { timeout: 15_000, message: 'At least one real Naver tile must load; an empty ready container is insufficient.' }).toBe(true);
      await expect(location.locator('.invite-venue-name')).toHaveText(settings.venue.name);
      await expect(map.locator('.venue-map-pin--venue')).toBeVisible();
      const canvas = map.getByRole('region');
      await canvas.evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
      const frameBox = (await canvas.boundingBox())!;
      expect(Math.abs(frameBox.height - frameBox.width * 2 / 3)).toBeLessThan(2);
      const pinOffset = () => map.locator('.venue-map-pin--venue .venue-map-pin-dot').evaluate(tip => {
        const frame = tip.closest('[role="region"]')!.getBoundingClientRect();
        const dot = tip.getBoundingClientRect();
        return { x: dot.x + dot.width / 2 - (frame.x + frame.width / 2), y: dot.bottom - (frame.y + frame.height / 2) };
      });
      const initial = await pinOffset();
      expect(Math.abs(initial.x)).toBeLessThan(8);
      expect(Math.abs(initial.y)).toBeLessThan(8);
      const touch = await page.context().newCDPSession(page);
      try {
        const x = Math.round(frameBox.x + frameBox.width * .3);
        const y = Math.round(frameBox.y + frameBox.height * .7);
        await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
        for (const distance of [15, 30, 45, 60, 75]) {
          await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + distance, y }] });
        }
        await expect.poll(async () => (await pinOffset()).x - initial.x, { message: 'Dragging the map right must move the venue pin with the tiles.' }).toBeGreaterThan(24);
      } finally {
        await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await touch.detach();
      }
      const station = getVenueStation(settings.venue);
      await expect(map.locator('.venue-map-station')).toHaveCount(0);
      const directions = location.locator('.invite-directions');
      if (station) {
        const stationLink = directions.getByRole('link', { name: `${station.name} 정보`, exact: true });
        await expect(stationLink).toBeVisible();
        await expect(stationLink).toHaveAttribute('href', station.url);
      } else {
        await expect(directions.locator('.venue-map-station')).toHaveCount(0);
      }
      if (handwritten) {
        const action = page.getByRole('link', { name: '네이버지도', exact: true });
        const label = action.locator('.invite-map-label');
        expect(await label.evaluate(element => Number.parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(selectedFont === 'handwriting' ? 19 : 17);
        expect(await label.evaluate(element => getComputedStyle(element).fontFamily)).toContain(expectedFamily);
        console.log('Production map-label readability proof: selected handwritten family and readable label sizes.');
      }
      await location.screenshot({ path: testInfo.outputPath('naver-map.png') });
    }
    await page.getByRole('button', { name: 'QR 코드 보기', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: '마음을 담은 초대' });
    expect(await dialog.getByRole('heading').evaluate(element => getComputedStyle(element).fontFamily)).toContain(expectedFamily);
    expect(await dialog.getByRole('button', { name: 'QR 이미지 저장', exact: true }).evaluate(element => getComputedStyle(element).fontFamily)).toContain(expectedFamily);
    const image = dialog.getByRole('img', { name: '공개 청첩장으로 연결되는 QR 코드' });
    await expect(image).toBeVisible();
    const pngBytes = Buffer.from((await image.getAttribute('src'))!.split(',')[1], 'base64');
    const png = PNG.sync.read(pngBytes);
    expect(png.width).toBe(1536);
    expect(png.height).toBe(1536);
    const decoded = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
    expect(decoded?.data).toBe('https://hyunbum-juyoung.pages.dev/');
    expect(decoded!.location.topLeftFinderPattern.y).toBeCloseTo(decoded!.location.topRightFinderPattern.y);
    await writeFile(testInfo.outputPath('invitation-qr.png'), pngBytes);
    await dialog.screenshot({ path: testInfo.outputPath('qr.png') });
    console.log('Production square QR proof: 1536px, canonical URL decoded.');
  } finally {
    const state = await page.evaluate(() => {
      const node = document.querySelector('.venue-map');
      const sdk = (window as Window & { naver?: { maps?: { Map?: unknown; Service?: { geocode?: unknown }; jsContentLoaded?: boolean } } }).naver?.maps;
      return {
        openingProof: (window as Window & { invitationOpeningProof?: unknown }).invitationOpeningProof,
        mapState: node?.getAttribute('data-map-state'),
        sdk: { map: typeof sdk?.Map, geocode: typeof sdk?.Service?.geocode, jsContentLoaded: sdk?.jsContentLoaded },
        images: [...(node?.querySelectorAll('img') || [])].map(image => ({
          path: (() => { try { const url = new URL(image.src); return url.origin + url.pathname; } catch { return ''; } })(),
          width: image.naturalWidth, height: image.naturalHeight, complete: image.complete,
        })),
      };
    }).catch(() => ({ unavailable: true }));
    const diagnostics = { state, events };
    const path = testInfo.outputPath('map-diagnostics.json');
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, JSON.stringify(diagnostics, null, 2));
    console.log('Production Naver diagnostics:', JSON.stringify(diagnostics));
    await testInfo.attach('map-diagnostics', { path, contentType: 'application/json' });
    await page.locator('[data-section="location"]').screenshot({ path: testInfo.outputPath('naver-map-final.png'), timeout: 3000 }).catch(() => {});
  }
});
