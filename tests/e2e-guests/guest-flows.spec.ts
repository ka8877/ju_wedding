import { randomBytes } from 'node:crypto';
import { readFile, unlink, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { expect, test } from '../e2e/helpers';
import { renderedFonts } from '../e2e/rendered-fonts';
import type { Page } from '@playwright/test';
import { defaultWedding } from '../../src/lib/defaults';
import type { WeddingData } from '../../src/lib/types';

const project = 'https://wedding-ui-tests.supabase.co';
const timestamp = '2027-02-20T03:30:00Z';
const adminId = '75d81cde-d8fd-493b-a0ca-4cb3406e5b47';
const data = () => {
  const wedding = structuredClone(defaultWedding);
  wedding.guestFeatures.music.enabled = false;
  wedding.guestFeatures.rsvp.groomMessage = '신랑측 안내입니다. 현범에게 함께할 마음을 전해 주세요.';
  wedding.guestFeatures.rsvp.brideMessage = '신부측 안내입니다. 주영에게 함께할 마음을 전해 주세요.';
  Object.assign(wedding.guestFeatures.shuttle, { daejeon: '이전 청첩장에 남은 대전 안내' });
  wedding.guestFeatures.shuttle.gyeongju = '경주역 오전 8시 출발';
  return wedding;
};

interface ServerOptions { unavailable?: boolean; snapOpen?: boolean; rejectRsvp?: boolean; shuttleClosed?: boolean; failFirstRsvp?: boolean; failSecondPhoto?: boolean; wedding?: WeddingData }
async function mockServer(page: Page, options: ServerOptions = {}) {
  const requests: { path: string; method: string; payload: Record<string, unknown> | null }[] = [];
  let reservation = 0;
  let submission = 0;
  await page.route('https://**', route => route.abort());
  await page.route(`${project}/**`, async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const payload = request.headers()['content-type']?.includes('application/json') ? request.postDataJSON() as Record<string, unknown> : null;
    requests.push({ path, method: request.method(), payload });
    if (path.endsWith('/rpc/get_published_wedding')) return route.fulfill({ json: [{ data: options.wedding ?? data(), updated_at: timestamp }] });
    if (path.endsWith('/rpc/get_wedding_guest_capabilities')) return options.unavailable
      ? route.fulfill({ status: 404, json: { code: 'PGRST202', message: 'function not found' } })
      : route.fulfill({ json: { rsvp_enabled: true, snap_enabled: true, snap_open: Boolean(options.snapOpen), snap_open_date: '2027-02-20' } });
    if (path.endsWith('/rpc/submit_wedding_rsvp')) {
      submission += 1;
      if (options.rejectRsvp) return route.fulfill({ status: 400, json: { code: 'P0001', message: 'responses closed' } });
      if (options.shuttleClosed && (payload?.p_payload as { shuttle?: string })?.shuttle === 'gyeongju') {
        return route.fulfill({ status: 409, json: { code: 'PT409', message: 'shuttle_registration_closed' } });
      }
      if (options.failFirstRsvp && submission === 1) return route.fulfill({ status: 503, json: { message: 'temporary failure' } });
      return route.fulfill({ json: { id: `confirmed-rsvp-${submission}`, created_at: timestamp } });
    }
    if (path.endsWith('/rpc/reserve_wedding_guest_photo')) {
      reservation += 1;
      if (options.failSecondPhoto && reservation === 2) return route.fulfill({ status: 503, json: { message: 'temporary failure' } });
      return route.fulfill({ json: { id: `photo-${reservation}`, storage_path: `main/${reservation}.webp`, created_at: timestamp } });
    }
    if (path.startsWith('/storage/v1/object/wedding-guest-photos/')) return route.fulfill({ json: { Key: path.replace('/storage/v1/object/', ''), Id: `object-${reservation}` } });
    if (path.endsWith('/rpc/is_wedding_admin')) return route.fulfill({ json: true });
    if (path.endsWith('/wedding_content')) return route.fulfill({ json: { draft: data(), updated_at: timestamp } });
    if (path.endsWith('/wedding_rsvps')) return route.fulfill({ json: [{ id: 'rsvp-1', side: 'bride', attending: true, name: '=2+2', phone: '010-1234-5678', guests: 2, meal: 'yes', shuttle: 'daejeon', message: '친구와 함께 갑니다', created_at: timestamp }] });
    if (path.endsWith('/rpc/list_wedding_guest_photos')) return route.fulfill({ json: [] });
    if (path.startsWith('/auth/v1/')) return route.fulfill({ json: { id: adminId, aud: 'authenticated', role: 'authenticated', email: 'admin@example.invalid', app_metadata: {}, user_metadata: {}, created_at: timestamp } });
    return route.fulfill({ status: 500, json: { message: `Unexpected mocked endpoint: ${path}` } });
  });
  return requests;
}

async function openRsvp(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: '참석 여부 전하기', exact: true }).click();
  return page.getByRole('dialog', { name: '참석 여부를 알려주세요', exact: true });
}

function shuttleRegistration(page: Page) {
  return page.locator('#location').getByRole('button', { name: '경주 대절버스 신청', exact: true });
}

test('Kakao Map opens a search for the published venue when no pin is available', async ({ page }) => {
  const wedding = data();
  wedding.guestFeatures.opening.enabled = false;
  Object.assign(wedding.venue, { name: '예식장 A&B #3', address: '서울 용산구 테스트로 3', lat: null, lng: null });
  await mockServer(page, { wedding });
  const sdkRequests: string[] = [];
  page.on('request', request => { if (request.url().includes('kakao_js_sdk/')) sdkRequests.push(request.url()); });
  await page.route('https://map.kakao.com/**', route => route.fulfill({ contentType: 'text/plain', body: '테스트 검색 결과' }));
  await page.goto('/#location');
  const nav = page.getByRole('navigation', { name: '예식장 길찾기' });
  const kakao = nav.getByRole('link', { name: '카카오맵', exact: true });
  const search = 'https://map.kakao.com/link/search/' + encodeURIComponent(wedding.venue.name + ' ' + wedding.venue.address);
  await expect(kakao).toHaveAttribute('href', search);
  await kakao.click();
  await expect(page).toHaveURL(search);
  expect(sdkRequests).toEqual([]);
});

async function fillRsvp(page: Page) {
  const dialog = await openRsvp(page);
  await dialog.getByRole('button', { name: '신랑측', exact: true }).click();
  await expect(dialog.getByText('신랑측 안내입니다.', { exact: false })).toBeVisible();
  await dialog.getByRole('button', { name: '신부측', exact: true }).click();
  await expect(dialog.getByText('신부측 안내입니다.', { exact: false })).toBeVisible();
  await expect(dialog.getByText('신랑측 안내입니다.', { exact: false })).toHaveCount(0);
  await dialog.getByRole('textbox', { name: '성함', exact: true }).fill('김하객');
  await dialog.getByLabel('참석 인원 · 본인 포함').selectOption('2');
  await dialog.getByLabel('식사 여부', { exact: true }).selectOption('yes');
  await dialog.getByLabel('대절버스 이용 의사').selectOption('gyeongju');
  await dialog.getByRole('textbox', { name: /연락처/ }).fill('010-1234-5678');
  await dialog.getByRole('textbox', { name: /함께 오시는 분/ }).fill('친구 한 명과 함께 갑니다.');
  await dialog.getByRole('checkbox', { name: /응답 내용을 전달하는 데 동의/ }).check();
  return dialog;
}

test('the public portrait cover fits the phone and shows the saved names, date and venue in reading order', async ({ page }) => {
  const wedding = data();
  wedding.guestFeatures.opening.enabled = false;
  wedding.coverPhoto = 'https://wedding-photos.example/portrait.jpg';
  wedding.photos = [{ id: 'our-portrait', url: wedding.coverPhoto, alt: '함께 찍은 웨딩 사진' }];
  wedding.design.coverStyle = 'auto';
  wedding.design.photoPositionX = 38;
  wedding.design.photoPosition = 72;
  // Existing invitations were saved before the portrait layout was introduced.
  Reflect.deleteProperty(wedding.design, 'coverLayout');
  wedding.design.font = 'gowun-dodum';
  Object.assign(wedding.design, { sectionOrder: ['invitation', 'verse', 'gallery', 'calendar', 'location', 'shuttle', 'accounts', 'blessing', 'rsvp', 'snap'] });
  wedding.showVerse = true;
  wedding.verse = '예전 청첩장에서만 보이던 말씀';
  wedding.design.sectionTitles.location = '마음이 만나는 곳';
  await mockServer(page, { wedding });
  await page.route(wedding.coverPhoto, route => route.fulfill({ path: 'public/garden-entrance-poster.jpg' }));
  await page.goto('/');
  const cover = page.locator('.invite-portrait-main');
  const names = cover.getByRole('heading', { level: 1 });
  const photo = cover.locator('.invite-cover-image');
  const details = cover.locator('.invite-hero-date');
  const venue = cover.locator('.invite-hero-venue');
  const topDate = cover.locator('.invite-cover-date');
  const weekday = cover.locator('.invite-cover-weekday');
  await expect(topDate).toHaveText('2027 / 02 / 20');
  await expect(weekday).toHaveText('SATURDAY');
  await expect(names).toHaveText(/조현범\s*·\s*권주영/);
  expect((await cover.innerText()).match(/조현범/g)).toHaveLength(1);
  expect((await cover.innerText()).match(/권주영/g)).toHaveLength(1);
  await expect(photo).toHaveAttribute('src', wedding.coverPhoto);
  await expect(photo).toHaveCSS('object-position', '38% 72%');
  await expect(cover.locator('.invite-cover')).toHaveCSS('border-top-left-radius', /50%/);
  await expect(details).toHaveText('2027년 2월 20일 토요일 낮 12시 30분');
  expect(await renderedFonts(page, '.invite-cover-weekday')).toEqual(['Gowun Dodum']);
  expect(await renderedFonts(page, '.invite-hero-date time')).toEqual(['Gowun Dodum']);
  await expect(venue).toContainText('HD현대그룹 글로벌 R&D센터 아산홀');
  const invitation = page.locator('[data-section="invitation"]');
  const gallery = page.locator('[data-section="gallery"]');
  await expect(invitation.getByText('INVITATION', { exact: true })).toBeVisible();
  await expect(invitation.getByRole('heading', { name: '소중한 분들을 초대합니다', exact: true })).toBeVisible();
  await expect(gallery.getByText('GALLERY', { exact: true })).toBeVisible();
  await expect(gallery.getByRole('heading', { name: '우리의 사진', exact: true })).toBeVisible();
  await expect(page.getByRole('navigation', { name: '청첩장 바로가기', exact: true })).toHaveCount(0);
  await expect(page.locator('#location h2')).toHaveText('오시는 길');
  await expect(page.locator('[data-section="verse"], [data-section="shuttle"]')).toHaveCount(0);
  await expect(page.locator('main.invitation')).not.toContainText(wedding.verse);
  await expect(page.locator('#location .invite-shuttle-direction')).toContainText(wedding.guestFeatures.shuttle.gyeongju);
  await expect(page.locator('main.invitation')).not.toContainText(/BE OUR GUEST|WITH LOVE/i);
  await page.evaluate(() => document.fonts.ready);

  for (const [width, height] of [[320, 568], [390, 844], [402, 829]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(venue).toBeInViewport({ ratio: 1 });
    const dateLines = await details.locator('time').evaluate(element =>
      new Set(Array.from(element.getClientRects(), rect => Math.round(rect.top))).size
    );
    expect(dateLines).toBe(1);
    const boxes = await Promise.all([topDate, weekday, photo, names, details, venue].map(element => element.boundingBox()));
    for (let i = 1; i < boxes.length; i++) {
      expect(boxes[i]!.y).toBeGreaterThanOrEqual(boxes[i - 1]!.y + boxes[i - 1]!.height - 1);
    }
    const imageBox = boxes[2]!;
    expect(imageBox.x).toBeGreaterThan(0);
    expect(imageBox.x + imageBox.width).toBeLessThan(width);
    expect(imageBox.height).toBeGreaterThan(height * 0.52);
    expect(imageBox.height).toBeGreaterThan(imageBox.width);
    if (width === 402) {
      expect(imageBox.width / width).toBeGreaterThan(0.85);
      expect(imageBox.height / imageBox.width).toBeCloseTo(1.5, 1);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  const photoGeometry = () => photo.evaluate(image => {
    const box = image.getBoundingClientRect();
    return [box.x + scrollX, box.y + scrollY, box.width, box.height];
  });
  const beforeScroll = await photoGeometry();
  await page.evaluate(() => window.scrollTo({ top: 220, behavior: 'instant' }));
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100);
  // Mobile browser controls can retract during the same scroll without changing the screen width.
  await page.setViewportSize({ width: 402, height: 889 });
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  expect(await photoGeometry()).toEqual(beforeScroll);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  expect(await photoGeometry()).toEqual(beforeScroll);
});

test('the bilingual invitation renders English and numbers in Crimson Pro and Hangul in Gowun Dodum', async ({ page }) => {
  const wedding = data();
  wedding.guestFeatures.opening.enabled = false;
  await page.clock.setFixedTime(new Date('2027-02-15T09:00:00+09:00'));
  await mockServer(page, { wedding });
  await page.goto('/');
  await expect(page.locator('main.invitation')).toHaveAttribute('data-font', 'gowun-crimson');
  for (const selector of ['.invite-cover-date', '.invite-cover-weekday', '#our-invitation .invite-section-label', '.invite-countdown strong']) {
    const faces = await renderedFonts(page, selector);
    expect(faces.length, selector).toBeGreaterThan(0);
    expect(faces.every(family => family.includes('Crimson Pro')), selector).toBe(true);
  }
  for (const selector of ['.invite-korean-names > span:first-child', '#our-invitation h2', '.invite-letter-copy']) {
    expect(await renderedFonts(page, selector), selector).toContain('Gowun Dodum');
  }
  const mixedDate = await renderedFonts(page, '.invite-hero-date time');
  expect(mixedDate).toContain('Gowun Dodum');
  expect(mixedDate.some(family => family.includes('Crimson Pro'))).toBe(true);

  await page.getByRole('button', { name: '참석 여부 전하기', exact: true }).click();
  expect(await renderedFonts(page, '.guest-dialog[open] h2')).toContain('Gowun Dodum');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'QR 코드 보기', exact: true }).click();
  expect(await renderedFonts(page, '.wedding-share-dialog[open] h2')).toContain('Gowun Dodum');
  const urlFonts = await renderedFonts(page, '.wedding-share-dialog[open] .wedding-share-url');
  expect(urlFonts.length).toBeGreaterThan(0);
  expect(urlFonts.every(family => family.includes('Crimson Pro'))).toBe(true);
});

test('real guest API calls deliver side-specific responses and show only a confirmed private receipt', async ({ page }) => {
  const requests = await mockServer(page);
  const dialog = await fillRsvp(page);
  if (process.env.CAPTURE_GUEST_UI) { await dialog.evaluate(element => { element.scrollTop = 0; }); await page.screenshot({ path: '/tmp/ju-wedding-rsvp-form-mobile.png' }); }
  await dialog.getByRole('button', { name: '전달하기', exact: true }).click();
  const receipt = page.getByRole('dialog', { name: '전달되었습니다', exact: true });
  await expect(receipt).toBeVisible();
  await expect(receipt.getByRole('heading', { name: '전달되었습니다', exact: true })).toBeInViewport();
  await expect(receipt).toContainText('김하객');
  await expect(receipt).toContainText('신부측');
  await expect(receipt).toContainText('본인 포함 2명');
  await expect(receipt).toContainText('식사 예정');
  await expect(receipt).toContainText('경주');
  if (process.env.CAPTURE_GUEST_UI) await page.screenshot({ path: '/tmp/ju-wedding-rsvp-receipt-mobile.png' });
  const submission = requests.find(request => request.path.endsWith('/rpc/submit_wedding_rsvp'));
  expect(submission?.method).toBe('POST');
  expect(submission?.payload?.p_payload).toMatchObject({ side: 'bride', attending: true, name: '김하객', phone: '010-1234-5678', guests: 2, meal: 'yes', shuttle: 'gyeongju', consent: true });
  expect(requests.some(request => request.path.endsWith('/wedding_rsvps'))).toBe(false);
  const stored = await page.evaluate(() => JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage } }));
  expect(stored).not.toContain('김하객');
  expect(stored).not.toContain('010-1234-5678');
  await receipt.getByRole('button', { name: '닫기', exact: true }).click();
  await expect(receipt).not.toBeVisible();
  await expect(page.getByRole('button', { name: '참석 여부 전하기', exact: true })).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('missing storage setup never accepts a fake RSVP or photograph', async ({ page }) => {
  const requests = await mockServer(page, { unavailable: true });
  await page.goto('/');
  await expect(page.getByRole('button', { name: '참석 여부 전하기', exact: true })).toBeDisabled();
  await expect(shuttleRegistration(page)).toBeDisabled();
  await expect(page.getByText('참석 응답 접수를 준비하고 있어요.', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '현장 사진 올리기', exact: true })).toBeDisabled();
  expect(requests.some(request => /submit_wedding_rsvp|reserve_wedding_guest_photo/.test(request.path))).toBe(false);
  await expect(page.getByText('전달되었습니다', { exact: true })).toHaveCount(0);
});

test('guests register for the Gyeongju shuttle directly from directions before a timetable is published', async ({ page }) => {
  const wedding = data();
  wedding.guestFeatures.opening.enabled = false;
  wedding.guestFeatures.shuttle.gyeongju = '';
  wedding.guestFeatures.shuttle.registrationEnabled = true;
  const requests = await mockServer(page, { wedding });
  await page.goto('/#location');
  const register = shuttleRegistration(page);
  const location = page.locator('#location');
  await expect(location.getByRole('heading', { name: wedding.guestFeatures.shuttle.title, exact: true })).toBeVisible();
  await expect(location.locator('.invite-shuttle-direction p')).toHaveCount(0);
  await expect(register).toBeEnabled();
  await register.click();
  const dialog = page.getByRole('dialog', { name: '경주 대절버스 신청', exact: true });
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await expect(dialog.getByRole('radio', { name: '참석합니다', exact: true })).toBeChecked();
  await expect(dialog.getByLabel('대절버스 이용 의사')).toHaveValue('gyeongju');
  await dialog.getByRole('button', { name: '신부측', exact: true }).click();
  await dialog.getByLabel('성함', { exact: true }).fill('경주 하객');
  await dialog.getByLabel('참석 인원 · 본인 포함').selectOption('2');
  await dialog.getByRole('textbox', { name: /연락처/ }).fill('010-0000-1234');
  await dialog.getByRole('checkbox', { name: /응답 내용을 전달하는 데 동의/ }).check();
  await dialog.getByRole('button', { name: '전달하기', exact: true }).click();
  const receipt = page.getByRole('dialog', { name: '전달되었습니다', exact: true });
  await expect(receipt).toContainText('경주');
  await expect(receipt).toContainText('010-0000-1234');
  const submissions = requests.filter(request => request.path.endsWith('/rpc/submit_wedding_rsvp'));
  expect(submissions).toHaveLength(1);
  expect(submissions[0].payload?.p_payload).toMatchObject({
    attending: true, name: '경주 하객', side: 'bride', phone: '010-0000-1234', guests: 2, shuttle: 'gyeongju', consent: true,
  });
  await receipt.getByRole('button', { name: '닫기', exact: true }).click();
  await expect(register).toBeFocused();
  await page.getByRole('button', { name: '참석 여부 전하기', exact: true }).click();
  const generalRsvp = page.getByRole('dialog', { name: '참석 여부를 알려주세요', exact: true });
  await expect(generalRsvp.getByLabel('대절버스 이용 의사')).toHaveValue('none');
  await expect(generalRsvp.getByLabel('성함', { exact: true })).toBeEmpty();
});

test('published shuttle directions can remain visible after registration closes', async ({ page }) => {
  const wedding = data();
  wedding.guestFeatures.shuttle.registrationEnabled = false;
  const requests = await mockServer(page, { wedding });
  await page.goto('/#location');
  await expect(page.locator('#location .invite-shuttle-direction')).toContainText(wedding.guestFeatures.shuttle.gyeongju);
  await expect(shuttleRegistration(page)).toHaveCount(0);
  await page.getByRole('button', { name: '참석 여부 전하기', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '참석 여부를 알려주세요', exact: true });
  await expect(dialog.getByLabel('대절버스 이용 의사')).toHaveCount(0);
  await dialog.getByRole('button', { name: '신랑측', exact: true }).click();
  await dialog.getByRole('textbox', { name: '성함', exact: true }).fill('버스 없는 하객');
  await dialog.getByRole('checkbox', { name: /응답 내용을 전달하는 데 동의/ }).check();
  await dialog.getByRole('button', { name: '전달하기', exact: true }).click();
  await expect(page.getByRole('dialog', { name: '전달되었습니다', exact: true })).toBeVisible();
  const submission = requests.find(request => request.path.endsWith('/rpc/submit_wedding_rsvp'));
  expect(submission?.payload?.p_payload).toMatchObject({ shuttle: 'none', attending: true });
});

test('only published shuttle routes are offered and a removed route cannot remain in an open RSVP', async ({ page }) => {
  const wedding = data();
  wedding.guestFeatures.shuttle.enabled = false;
  wedding.guestFeatures.shuttle.registrationEnabled = true;
  wedding.guestFeatures.opening.enabled = false;
  const requests = await mockServer(page, { wedding });
  await page.goto('/');
  await expect(page.locator('#location')).not.toContainText(wedding.guestFeatures.shuttle.gyeongju);
  const register = shuttleRegistration(page);
  await register.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveAccessibleName('경주 대절버스 신청');
  const shuttle = dialog.getByLabel('대절버스 이용 의사');
  await expect(shuttle.getByRole('option')).toHaveText(['이용하지 않아요', '경주 출발']);
  await expect(shuttle).toHaveValue('gyeongju');
  await dialog.getByRole('button', { name: '신랑측', exact: true }).click();
  await dialog.getByRole('textbox', { name: '성함', exact: true }).fill('변경 안내 하객');
  await dialog.getByRole('checkbox', { name: /응답 내용을 전달하는 데 동의/ }).check();
  wedding.guestFeatures.shuttle.registrationEnabled = false;
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(dialog).toHaveAccessibleName('참석 여부를 알려주세요');
  await expect(shuttle).toHaveCount(0);
  await dialog.getByRole('button', { name: '전달하기', exact: true }).click();
  const receipt = page.getByRole('dialog', { name: '전달되었습니다', exact: true });
  await expect(receipt).toBeVisible();
  const submission = requests.find(request => request.path.endsWith('/rpc/submit_wedding_rsvp'));
  expect(submission?.payload?.p_payload).toMatchObject({ shuttle: 'none' });
  await receipt.getByRole('button', { name: '닫기', exact: true }).click();
  await expect(register).toHaveCount(0);
});

test('hiding attendance removes shuttle registration and preserves the published directions', async ({ page }) => {
  const wedding = data();
  wedding.design.hiddenSections = ['rsvp'];
  await mockServer(page, { wedding });
  await page.goto('/#location');
  await expect(page.locator('#location')).toContainText(wedding.guestFeatures.shuttle.gyeongju);
  await expect(shuttleRegistration(page)).toHaveCount(0);
  await expect(page.locator('[data-section="rsvp"]')).toHaveCount(0);
});

test('when shuttle booking closes at submission, the guest can send ordinary attendance using the same form', async ({ page }) => {
  const requests = await mockServer(page, { shuttleClosed: true });
  await page.goto('/#location');
  await shuttleRegistration(page).click();
  const dialog = page.getByRole('dialog', { name: '경주 대절버스 신청', exact: true });
  await dialog.getByRole('button', { name: '신랑측', exact: true }).click();
  const name = dialog.getByLabel('성함', { exact: true });
  await name.fill('노선 마감 하객');
  await dialog.getByRole('checkbox', { name: /응답 내용을 전달하는 데 동의/ }).check();
  const send = dialog.getByRole('button', { name: '전달하기', exact: true });
  await send.click();
  await expect(dialog.getByRole('alert')).toContainText('경주 대절버스 신청이 마감됐어요');
  await expect(name).toHaveValue('노선 마감 하객');
  await expect(page.getByRole('dialog', { name: '전달되었습니다', exact: true })).toHaveCount(0);
  await dialog.getByLabel('대절버스 이용 의사').selectOption('none');
  await send.click();
  const receipt = page.getByRole('dialog', { name: '전달되었습니다', exact: true });
  await expect(receipt).toContainText('이용 안 함');
  const submissions = requests.filter(request => request.path.endsWith('/rpc/submit_wedding_rsvp'));
  expect(submissions).toHaveLength(2);
  expect(submissions[1].payload?.p_payload).toMatchObject({ shuttle: 'none', attending: true, name: '노선 마감 하객' });
});

test('the editor can preview shuttle registration without sending a guest response', async ({ page }) => {
  const requests = await mockServer(page);
  await mockAdminSession(page);
  await page.goto('/#/admin');
  await page.getByRole('button', { name: '미리보기', exact: true }).click();
  await shuttleRegistration(page).click();
  const dialog = page.getByRole('dialog', { name: '경주 대절버스 신청', exact: true });
  await expect(dialog.getByLabel('대절버스 이용 의사')).toHaveValue('gyeongju');
  await dialog.getByRole('button', { name: '신랑측', exact: true }).click();
  await dialog.getByLabel('성함', { exact: true }).fill('미리보기 하객');
  await dialog.getByRole('checkbox', { name: /응답 내용을 전달하는 데 동의/ }).check();
  await expect(dialog.getByRole('button', { name: '전달하기', exact: true })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  expect(requests.some(request => request.path.endsWith('/rpc/submit_wedding_rsvp'))).toBe(false);
});

test('a server-rejected RSVP remains editable and never shows a successful receipt', async ({ page }) => {
  await mockServer(page, { rejectRsvp: true });
  const dialog = await fillRsvp(page);
  await dialog.getByRole('button', { name: '전달하기', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('지금은 참석 응답을 접수할 수 없어요');
  await expect(page.getByRole('dialog', { name: '전달되었습니다', exact: true })).not.toBeVisible();
  await expect(dialog.getByRole('textbox', { name: '성함', exact: true })).toHaveValue('김하객');
});

test('two people using the same phone get distinct RSVP requests and failed delivery retries keep the same request', async ({ page }) => {
  const requests = await mockServer(page, { failFirstRsvp: true });
  const first = await fillRsvp(page);
  await first.getByRole('button', { name: '신랑측', exact: true }).click();
  await first.getByRole('textbox', { name: '성함', exact: true }).fill('첫번째하객');
  await first.getByRole('button', { name: '전달하기', exact: true }).click();
  await expect(first.getByRole('alert')).toContainText('응답을 전달하지 못했어요');
  await first.getByRole('button', { name: '전달하기', exact: true }).click();
  const firstReceipt = page.getByRole('dialog', { name: '전달되었습니다', exact: true });
  await expect(firstReceipt).toContainText('첫번째하객');
  await firstReceipt.getByRole('button', { name: '닫기', exact: true }).click();
  await page.getByRole('button', { name: '참석 여부 전하기', exact: true }).click();
  const second = page.getByRole('dialog', { name: '참석 여부를 알려주세요', exact: true });
  await second.getByRole('button', { name: '신랑측', exact: true }).click();
  await second.getByRole('textbox', { name: '성함', exact: true }).fill('두번째하객');
  await second.getByRole('checkbox', { name: /응답 내용을 전달하는 데 동의/ }).check();
  await second.getByRole('button', { name: '전달하기', exact: true }).click();
  await expect(page.getByRole('dialog', { name: '전달되었습니다', exact: true })).toContainText('두번째하객');
  const submissions = requests.filter(request => request.path.endsWith('/rpc/submit_wedding_rsvp'));
  expect(submissions).toHaveLength(3);
  expect(submissions[0].payload?.p_client_token).toBe(submissions[1].payload?.p_client_token);
  expect(submissions[2].payload?.p_client_token).not.toBe(submissions[1].payload?.p_client_token);
  expect(submissions.map(request => (request.payload?.p_payload as { side: string }).side)).toEqual(['groom', 'groom', 'groom']);
});

test('wedding-day photo submission remains closed before its server-controlled opening date', async ({ page }) => {
  const requests = await mockServer(page);
  await page.goto('/');
  await expect(page.getByRole('button', { name: '현장 사진 올리기', exact: true })).toBeDisabled();
  await expect(page.getByText('2027년 2월 20일부터 사진을 올릴 수 있어요.', { exact: true })).toBeVisible();
  expect(requests.some(request => request.path.includes('reserve_wedding_guest_photo'))).toBe(false);
});

test('photo upload reports a partial failure and retries only the remaining private photo', async ({ page }) => {
  const requests = await mockServer(page, { snapOpen: true, failSecondPhoto: true });
  await page.clock.install({ time: new Date(timestamp) });
  await page.goto('/');
  await page.getByRole('button', { name: '현장 사진 올리기', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '함께 담은 오늘의 순간', exact: true });
  const encoded = await page.evaluate(() => {
    const canvas = document.createElement('canvas'); canvas.width = 40; canvas.height = 40;
    const context = canvas.getContext('2d')!; context.fillStyle = '#adc49b'; context.fillRect(0, 0, 40, 40);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await dialog.getByLabel('현장 사진 파일 선택').setInputFiles([
    { name: '첫번째.png', mimeType: 'image/png', buffer: Buffer.from(encoded, 'base64') },
    { name: '두번째.png', mimeType: 'image/png', buffer: Buffer.from(encoded, 'base64') },
  ]);
  await dialog.getByRole('checkbox', { name: /사진을 전달하는 데 동의/ }).check();
  await dialog.getByRole('button', { name: '사진 전달하기', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('1장은 전달됐어요. 남은 1장은 다시 전달해 주세요.');
  await expect(dialog.getByRole('list', { name: '선택한 사진' })).toContainText('두번째.png');
  await expect(dialog.getByRole('list', { name: '선택한 사진' })).not.toContainText('첫번째.png');
  await dialog.getByRole('button', { name: '사진 전달하기', exact: true }).click();
  const receipt = page.getByRole('dialog', { name: '사진이 전달되었습니다', exact: true });
  await expect(receipt).toBeVisible();
  await expect(receipt).toContainText('소중한 순간 2장을 받았어요');
  if (process.env.CAPTURE_GUEST_UI) await page.screenshot({ path: '/tmp/ju-wedding-guest-snap-mobile.png' });
  expect(requests.filter(request => request.path.includes('/storage/v1/object/wedding-guest-photos/'))).toHaveLength(2);
  expect(requests.some(request => request.path.includes('/object/public/wedding-guest-photos/'))).toBe(false);
  expect(requests.filter(request => request.path.includes('reserve_wedding_guest_photo')).map(request => request.payload?.p_file_name)).toEqual(['첫번째.png', '두번째.png', '두번째.png']);
});

test('anonymous visitors see the admin login rather than private guest responses', async ({ page }) => {
  const requests = await mockServer(page);
  await page.goto('/#/admin');
  await expect(page.getByLabel('이메일', { exact: true })).toBeVisible();
  await expect(page.getByLabel('비밀번호', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '우리 청첩장 꾸미기', exact: true })).toBeVisible();
  await expect(page.locator('a[href="#/setup"]')).toHaveCount(0);
  await expect(page.locator('.login-page')).not.toContainText(/SQL|Supabase|API|Client ID|처음 연결/);
  await expect(page.getByRole('heading', { name: '함께해 주시는 마음', exact: true })).toHaveCount(0);
  expect(requests.some(request => /wedding_rsvps|list_wedding_guest_photos/.test(request.path))).toBe(false);
});

async function mockAdminSession(page: Page) {
  const expires = Math.floor(Date.now() / 1000) + 3600;
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const accessToken = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: adminId, aud: 'authenticated', role: 'authenticated', exp: expires })}.test-signature`;
  await page.addInitScript(({ token, expiration, id }) => {
    localStorage.setItem('sb-wedding-ui-tests-auth-token', JSON.stringify({ access_token: token, refresh_token: 'test-refresh-token', token_type: 'bearer', expires_in: 3600, expires_at: expiration, user: { id, aud: 'authenticated', role: 'authenticated', email: 'admin@example.invalid', app_metadata: {}, user_metadata: {}, identities: [], created_at: '2026-01-01T00:00:00Z' } }));
  }, { token: accessToken, expiration: expires, id: adminId });
  return accessToken;
}

test('large originals fit the cover, gallery and private snap upload limits', async ({ page }, testInfo) => {
  test.slow();
  const { PNG } = createRequire(import.meta.url)('pngjs');
  const side = 4096;
  const png: Buffer = PNG.sync.write({ width: side, height: side, data: randomBytes(side * side * 4) }, { deflateLevel: 0, filterType: 0 });
  expect(png.length).toBeGreaterThan(64 * 1024 * 1024);
  const path = testInfo.outputPath('large-photo.png');
  await writeFile(path, png);

  const requests = await mockServer(page, { snapOpen: true });
  await mockAdminSession(page);
  // Exercise the PNG fallback on devices whose canvas cannot encode WebP.
  await page.addInitScript(() => {
    const encode = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (callback) { encode.call(this, callback, 'image/png'); };
  });
  const uploadSizes: number[] = [];
  await page.route(/\/storage\/v1\/object\/wedding-(?:guest-)?photos\//, async route => {
    const request = route.request();
    const form = await new Response(new Uint8Array(request.postDataBuffer()!), { headers: request.headers() }).formData();
    const file = form.get('') as File;
    uploadSizes.push(file.size);
    const limit = request.url().includes('/wedding-guest-photos/') ? 2 : 8;
    if (file.size > limit * 1024 * 1024) return route.fulfill({ status: 413 });
    return route.fulfill({ json: { Key: new URL(request.url()).pathname } });
  });

  await page.goto('/#/admin');
  await page.getByRole('button', { name: '사진', exact: true }).click();
  await page.getByLabel('첫 화면 사진 파일 선택').setInputFiles(path);
  await expect(page.getByLabel('첫 화면 사진 삭제')).toBeVisible();
  await page.getByLabel('갤러리 사진 파일 선택').setInputFiles(path);
  await expect(page.getByLabel('1번 사진 설명')).toBeVisible();

  await page.goto('/');
  await page.getByRole('button', { name: '현장 사진 올리기', exact: true }).click();
  await page.getByLabel('현장 사진 파일 선택').setInputFiles(path);
  await page.getByRole('checkbox', { name: /사진을 전달하는 데 동의/ }).check();
  await page.getByRole('button', { name: '사진 전달하기', exact: true }).click();
  await expect(page.getByRole('dialog', { name: '사진이 전달되었습니다', exact: true })).toBeVisible();
  expect(uploadSizes).toHaveLength(3);
  expect(uploadSizes.every(size => size > 0)).toBe(true);
  expect(requests.find(request => request.path.endsWith('/reserve_wedding_guest_photo'))?.payload).toMatchObject({
    p_file_name: 'large-photo.png', p_byte_size: uploadSizes[2], p_content_type: 'image/png',
  });
  await unlink(path);
});

test('a failed admin logout keeps the draft editable for saving', async ({ page }) => {
  const requests = await mockServer(page);
  await mockAdminSession(page);
  await page.route(`${project}/auth/v1/logout**`, route => route.fulfill({
    status: 422, json: { message: 'Simulated logout failure' },
  }));
  await page.goto('/#/admin');
  const name = page.getByRole('textbox', { name: '신랑 이름', exact: true });
  await name.fill('편집 중인 이름');
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: '로그아웃', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('로그아웃하지 못했어요');
  await expect(name).toHaveValue('편집 중인 이름');
  await page.getByRole('button', { name: '초안 저장', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('초안을 저장했어요');
  expect(requests.find(request => request.path.endsWith('/wedding_content') && request.method === 'POST')?.payload?.draft)
    .toMatchObject({ groom: { name: '편집 중인 이름' } });
});

test('an admin can pause guest access, edit privately, and reopen the same link with the edited invitation', async ({ page: admin, browser }) => {
  const guestContext = await browser.newContext({ viewport: { width: 320, height: 740 } });
  try {
    const guest = await guestContext.newPage();
    let open = true;
    let draft = data();
    draft.guestFeatures.opening.enabled = false;
    let publication = structuredClone(draft);
    for (const page of [admin, guest]) {
      await mockServer(page);
      await page.route(`${project}/rest/v1/rpc/get_published_wedding`, route => open
        ? route.fulfill({ json: [{ data: publication, updated_at: timestamp }] })
        : route.fulfill({ status: 423, json: { code: 'PT423', message: 'invitation_paused' } }));
      await page.route(`${project}/rest/v1/wedding_content?**`, async route => {
        const body = route.request().postDataJSON();
        if (body?.draft) draft = body.draft;
        if (body?.published) publication = body.published;
        if (typeof body?.guest_access_open === 'boolean') open = body.guest_access_open;
        await route.fulfill({ json: { draft, guest_access_open: open, updated_at: timestamp } });
      });
    }
    await mockAdminSession(admin);
    await admin.goto('/#/admin');
    await guest.goto('/');
    await expect(guest.locator('.invitation')).toBeVisible();
    await admin.getByRole('button', { name: '준비 중으로 전환', exact: true }).click();
    await expect(admin.getByRole('region', { name: '하객 공개 설정' })).toContainText('서비스 준비 중');
    await guest.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(guest.getByRole('heading', { name: '서비스 준비 중', exact: true })).toBeVisible();
    await expect(guest.locator('.invitation, .invite-opening, .venue-map')).toHaveCount(0);
    await guest.goto('/#/setup');
    await expect(guest.getByRole('heading', { name: '서비스 준비 중', exact: true })).toBeVisible();
    await guest.goto('/#/admin');
    await expect(guest.getByLabel('이메일', { exact: true })).toBeVisible();
    const name = admin.getByRole('textbox', { name: '신랑 이름', exact: true });
    await name.fill('준비를 마친 신랑');
    await admin.getByRole('button', { name: '초안 저장', exact: true }).click();
    await expect(admin.getByRole('status')).toContainText('초안을 저장했어요');
    await admin.reload();
    await expect(name).toHaveValue('준비를 마친 신랑');
    await guest.goto('/');
    await expect(guest.getByRole('heading', { name: '서비스 준비 중', exact: true })).toBeVisible();
    expect(await guest.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await guest.screenshot({ path: test.info().outputPath('preparation-mobile.png') });
    const reopen = admin.getByRole('button', { name: '하객에게 공개', exact: true });
    admin.once('dialog', dialog => dialog.dismiss());
    await reopen.click();
    expect(open).toBe(false);
    admin.once('dialog', dialog => dialog.accept());
    await reopen.click();
    await expect(admin.getByRole('region', { name: '하객 공개 설정' })).toContainText('공개 중');
    await guest.reload();
    await expect(guest.locator('.invite-korean-names')).toContainText('준비를 마친 신랑');
  } finally { await guestContext.close(); }
});

test('authenticated managers can view private replies and export a safe Excel-compatible CSV', async ({ page }) => {
  await mockServer(page);
  await mockAdminSession(page);
  await page.goto('/#/admin');
  await page.getByRole('button', { name: '하객 응답', exact: true }).click();
  const manager = page.locator('.guest-management');
  await expect(manager.getByRole('heading', { name: '=2+2', exact: true })).toBeVisible();
  await expect(manager).toContainText('010-1234-5678');
  if (process.env.CAPTURE_GUEST_UI) { await manager.scrollIntoViewIfNeeded(); await page.screenshot({ path: '/tmp/ju-wedding-guest-manager-mobile.png' }); }
  const downloadEvent = page.waitForEvent('download');
  await manager.getByRole('button', { name: '엑셀용 파일 저장', exact: true }).click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toMatch(/\.csv$/);
  const csv = await readFile((await download.path())!, 'utf8');
  expect(csv.startsWith('\uFEFF')).toBe(true);
  expect(csv).toContain('"\'=2+2"');
  expect(csv).toContain('"신부측"');
  expect(csv).toContain('"010-1234-5678"');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('administrators can select a Naver venue name and address inside the editor', async ({ page }) => {
  await mockServer(page);
  const token = await mockAdminSession(page);
  let configured = false;
  await page.route('**/api/venue-search', route => {
    expect(route.request().headers().authorization).toBe(`Bearer ${token}`);
    expect(route.request().postDataJSON()).toEqual({ query: '정원 예식장' });
    return configured ? route.fulfill({ json: { results: [
      { name: '정원이 있는 예식장', address: '경기 성남시 분당구 테스트로 12', lat: 37.37, lng: 127.10 },
    ] } }) : route.fulfill({ status: 502, json: { error: 'naver_unavailable', upstreamStatus: 400 } });
  });
  await page.goto('/#/admin');
  await page.getByRole('button', { name: '예식 장소', exact: true }).click();
  await page.getByLabel('예식 장소 찾기').fill('정원 예식장');
  const search = page.getByRole('button', { name: '장소 검색', exact: true });
  await search.click();
  await expect(page.getByRole('alert')).toContainText('400 · naver_unavailable');
  configured = true;
  await search.click();
  await page.getByRole('list', { name: '네이버 검색 결과' }).getByRole('button', { name: /정원이 있는 예식장/ }).click();
  await expect(page.getByLabel('예식장 이름', { exact: true })).toHaveValue('정원이 있는 예식장');
  await expect(page.getByLabel('주소', { exact: true })).toHaveValue('경기 성남시 분당구 테스트로 12');
  await expect(page.getByLabel('홀 · 층', { exact: true })).toHaveValue('아산홀');
});


test('admin Kakao shares use the current published photo and exclude the draft while paused', async ({ page }) => {
  const draft = data();
  draft.groom.name = '비공개 이름';
  draft.guestFeatures.sharing = { kakaoJavascriptKey: 'a'.repeat(32), thumbnailUrl: 'https://images.example.test/draft.jpg' };
  const published = data();
  published.guestFeatures.sharing.thumbnailUrl = 'https://images.example.test/published.jpg';
  let paused = false;
  await mockServer(page);
  await mockAdminSession(page);
  await page.route(`${project}/rest/v1/wedding_content?**`, route => route.fulfill({ json: { draft, guest_access_open: true, updated_at: timestamp } }));
  await page.route(`${project}/rest/v1/rpc/get_published_wedding`, route => paused
    ? route.fulfill({ status: 423, json: { code: 'PT423', message: 'invitation_paused' } })
    : route.fulfill({ json: [{ data: published, updated_at: timestamp }] }));
  await page.addInitScript(() => {
    Object.defineProperty(window, 'Kakao', { value: { isInitialized: () => true, Share: { sendDefault: (payload: unknown) => sessionStorage.setItem('sdk', JSON.stringify(payload)) } } });
    Object.defineProperty(navigator, 'share', { value: async (payload: unknown) => sessionStorage.setItem('native', JSON.stringify(payload)) });
  });
  await page.goto('/#/admin');
  const send = page.getByRole('button', { name: '카카오톡으로 공유', exact: true });
  await send.click();
  const card = () => page.evaluate(() => JSON.parse(sessionStorage.getItem('sdk') || '{}').content);
  await expect.poll(card).toMatchObject({ imageUrl: published.guestFeatures.sharing.thumbnailUrl, title: `${published.groom.name} ♡ ${published.bride.name} 결혼합니다.` });
  published.guestFeatures.sharing.thumbnailUrl = 'https://images.example.test/replacement.jpg';
  await send.click();
  await expect.poll(card).toMatchObject({ imageUrl: published.guestFeatures.sharing.thumbnailUrl });
  paused = true;
  await page.evaluate(() => sessionStorage.removeItem('sdk'));
  await send.click();
  await expect.poll(() => page.evaluate(() => JSON.parse(sessionStorage.getItem('native') || '{}'))).toEqual({ title: '모바일 청첩장', url: 'https://hyunbum-juyoung.pages.dev/?v=preparing' });
  expect(await card()).toBeUndefined();

  paused = false;
  draft.guestFeatures.sharing.kakaoJavascriptKey = '';
  await page.reload();
  await send.click();
  await expect.poll(() => page.evaluate(() => new URL(JSON.parse(sessionStorage.getItem('native')!).url).searchParams.get('v'))).toBe(timestamp);
});
