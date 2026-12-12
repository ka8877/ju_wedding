import { readFile } from 'node:fs/promises';
import { defaultWedding } from '../../src/lib/defaults';
import { expect, test } from './helpers';
import { naverSdkMock } from './naver-sdk-mock';

test('admins can drag photos on mobile and desktop and save the new order', async ({ page }) => {
  const wedding = structuredClone(defaultWedding);
  await page.goto('/#/admin');
  const images = await page.evaluate(() => ['#6d8265', '#b98068', '#d3ba7b', '#6a7b9a'].map(color => {
    const canvas = document.createElement('canvas');
    canvas.width = 24;
    canvas.height = 30;
    const context = canvas.getContext('2d')!;
    context.fillStyle = color;
    context.fillRect(0, 0, 24, 30);
    return canvas.toDataURL('image/png');
  }));
  wedding.photos = ['정원', '예식장', '산책', '노을'].map((alt, index) => ({
    id: `photo-${index}`, alt, url: images[index],
  }));
  await page.evaluate(async draft => {
    const storageModule = '/src/lib/storage.ts';
    const { saveDraft } = await import(storageModule);
    await saveDraft(draft);
  }, wedding);
  await page.reload();
  await page.getByRole('button', { name: '사진', exact: true }).click();

  const grid = page.locator('.editor-photo-grid');
  await expect(grid).toHaveCSS('grid-template-columns', /^([\d.]+px ){5}[\d.]+px$/);
  const captions = grid.getByRole('textbox');
  const order = () => captions.evaluateAll(inputs => inputs.map(input => (input as HTMLInputElement).value));
  const handle = (number: number) => grid.getByRole('button', { name: `${number}번 사진 끌어서 이동`, exact: true });
  const position = async (number: number) => {
    const { x, y, width, height } = (await handle(number).boundingBox())!;
    return { x: Math.round(x + width / 2), y: Math.round(y + height / 2) };
  };

  await grid.evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
  // Wait for the compositor to apply the scroll before using viewport touch coordinates.
  await handle(1).tap({ trial: true });
  const from = await position(1);
  const to = await position(4);
  const touch = await page.context().newCDPSession(page);
  try {
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from.x + 12, y: from.y + 12 }] });
    await expect(page.locator('.editor-photo-drag-preview')).toBeVisible();
    for (const progress of [.4, .75, 1]) {
      const x = Math.round(from.x + (to.x - from.x) * progress);
      const y = Math.round(from.y + (to.y - from.y) * progress);
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
    }
    await expect(grid.locator('.editor-photo-card--over input')).toHaveValue('노을');
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } finally { await touch.detach(); }
  await expect.poll(order).toEqual(['예식장', '산책', '노을', '정원']);

  await page.setViewportSize({ width: 1366, height: 900 });
  await grid.evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const second = await position(2);
  const first = await position(1);
  await page.mouse.move(second.x, second.y);
  await page.mouse.down();
  await page.mouse.move(first.x, first.y, { steps: 12 });
  await page.mouse.up();
  await expect.poll(order).toEqual(['산책', '예식장', '노을', '정원']);

  await handle(1).focus();
  await page.keyboard.press('Space');
  await expect(page.locator('.editor-photo-drag-preview')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Escape');
  await expect(page.locator('.editor-photo-drag-preview')).toHaveCount(0);
  await expect.poll(order).toEqual(['산책', '예식장', '노을', '정원']);
  await page.getByRole('button', { name: '초안 저장', exact: true }).click();
  await expect(page.locator('.editor-notice')).toContainText('이 기기에 초안을 저장했어요');
  await page.reload();
  await page.getByRole('button', { name: '사진', exact: true }).click();
  await expect.poll(order).toEqual(['산책', '예식장', '노을', '정원']);
});

test('mobile invitation shows the confirmed couple information and has no horizontal overflow', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/조현범\s*·\s*권주영/);
  await expect(page.locator('.invite-hero-date')).toHaveText('2027년 2월 20일 토요일 낮 12시 30분');
  await expect(page.getByText('HD현대그룹 글로벌 R&D센터 아산홀').first()).toBeVisible();
  await expect(page.getByRole('img', { name: /웨딩 일러스트/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(page.locator('main.invitation a[href="#/admin"]')).toHaveCount(0);
  await page.goto('/#/admin');
  await expect(page.getByRole('heading', { name: /우리의 초대장을/ })).toBeVisible();
  await expect(page.getByText('이 기기에만 저장되는 미리보기입니다.', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: '미리보기에 적용' }).click();
  await expect(page.locator('.editor-notice')).toContainText('이 기기의 미리보기에 반영했어요');
  expect(errors).toEqual([]);
});

test('drafts, photo upload, place selection, publication and account copy work end to end', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const address = '서울특별시 중구 테스트로 1';
  const matches = { [address]: [{ roadAddress: address, x: '126.9780', y: '37.5665' }] };
  await page.route('https://oapi.map.naver.com/openapi/v3/maps.js?**', route => route.fulfill({
    contentType: 'application/javascript',
    body: `window.weddingGeocodeResults = ${JSON.stringify(matches)}; ${naverSdkMock}`,
  }));
  await page.route(/^https:\/\/(?:maps|www)\.google\.com\//, async route => { await route.fulfill({ contentType: 'text/html', body: '<p>지도 테스트</p>' }); });
  await page.goto('/#/admin');
  const draft = structuredClone(defaultWedding);
  draft.venue.naverMapClientId = 'test-public-client-id';
  await page.evaluate(async wedding => {
    const storageModule = '/src/lib/storage.ts';
    const { saveDraft } = await import(storageModule);
    await saveDraft(wedding);
  }, draft);
  await page.reload();
  await page.getByLabel('예식 날짜', { exact: true }).fill('2027-05-22');
  await page.getByLabel(/^예식 시간/).fill('14:30');
  await page.getByRole('button', { name: '초안 저장', exact: true }).click();
  await expect(page.locator('.editor-notice')).toContainText('이 기기에 초안을 저장했어요');
  await page.reload();
  await expect(page.getByLabel('예식 날짜', { exact: true })).toHaveValue('2027-05-22');
  await page.getByRole('button', { name: '사진', exact: true }).click();
  await page.getByLabel('첫 화면 사진 파일 선택').setInputFiles({ name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('not-an-image') });
  await expect(page.getByRole('alert')).toContainText('사진을 읽을 수 없습니다');
  const encoded = await page.evaluate(() => {
    const canvas = document.createElement('canvas'); canvas.width = 32; canvas.height = 48;
    const ctx = canvas.getContext('2d')!; ctx.fillStyle = '#839671'; ctx.fillRect(0, 0, 32, 48);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  const png = Buffer.from(encoded, 'base64');
  await page.getByLabel('첫 화면 사진 파일 선택').setInputFiles({ name: 'cover.png', mimeType: 'image/png', buffer: png });
  await expect(page.getByRole('button', { name: '첫 화면 사진 삭제', exact: true })).toBeVisible();
  await page.getByLabel('갤러리 사진 파일 선택').setInputFiles([
    { name: 'moment.png', mimeType: 'image/png', buffer: png },
    { name: '손상된사진.png', mimeType: 'image/png', buffer: Buffer.from('not-an-image') },
    { name: 'last-moment.png', mimeType: 'image/png', buffer: png },
  ]);
  await expect(page.getByRole('alert')).toContainText('사진 2장을 추가했어요');
  await expect(page.getByRole('alert')).toContainText('손상된사진.png');
  await expect(page.getByLabel('2번 사진 설명')).toBeVisible();
  await expect(page.getByLabel('1번 사진 설명')).toBeVisible();
  await page.getByRole('button', { name: '예식 장소', exact: true }).click();
  await page.getByLabel('예식장 이름', { exact: true }).fill('테스트 예식장');
  await page.getByLabel('예식 장소 찾기').fill(address);
  const placeSearch = page.locator('.editor-place-search');
  await expect(placeSearch.getByRole('button')).toHaveCount(1);
  await expect(placeSearch.getByRole('link')).toHaveCount(0);
  await placeSearch.getByRole('button', { name: '장소 검색', exact: true }).click();
  await page.getByRole('list', { name: '네이버 검색 결과' }).getByRole('button', { name: address }).click();
  await expect(page.getByLabel('예식장 이름', { exact: true })).toHaveValue('테스트 예식장');
  await expect(page.getByLabel('홀 · 층', { exact: true })).toHaveValue('아산홀');
  const subway = page.getByLabel('지하철 안내', { exact: true });
  await subway.fill('정자역에서 도보 이동');
  await subway.evaluate((field: HTMLTextAreaElement) => field.setSelectionRange(0, 3));
  const bold = page.getByRole('button', { name: '지하철 안내 굵게', exact: true });
  await bold.click();
  await expect(subway).toHaveValue('**정자역**에서 도보 이동');
  await subway.evaluate((field: HTMLTextAreaElement) => field.setSelectionRange(0, 0));
  await subway.press('Tab');
  await expect(subway).toHaveValue('\t**정자역**에서 도보 이동');
  await subway.press('Escape');
  await subway.press('Tab');
  await expect(subway).not.toBeFocused();

  await expect(page.getByLabel('주소', { exact: true })).toHaveValue(address);
  const venueMap = page.locator('.editor-venue-map');
  await expect(venueMap).toHaveAttribute('data-map-provider', 'naver');
  await expect(venueMap.locator('[data-marker-title="테스트 예식장"]')).toHaveAttribute('data-position', '37.5665,126.978');
  await expect(page.locator('.editor-venue-map iframe')).toHaveCount(0);
  await expect(page.getByRole('link', { name: '네이버 지도에서 위치 확인하기 ↗' })).toHaveAttribute('href', /map\.naver\.com/);
  await page.getByRole('button', { name: '마음 전하실 곳', exact: true }).click();
  await page.getByRole('button', { name: '계좌 추가하기' }).click();
  await page.getByLabel('계좌 1 은행').fill('테스트은행');
  await page.getByLabel('계좌 1 예금주').fill('권주영');
  await page.getByLabel('계좌 1 계좌번호').fill('123-456');
  await page.getByRole('button', { name: '디자인', exact: true }).click();
  await page.locator('summary[aria-label="직접 세부 꾸미기"]').click();
  await page.getByRole('button', { name: /로지 모먼트/ }).click();
  await expect(page.getByLabel('축복의 말씀 표시')).toHaveCount(0);
  await page.getByRole('button', { name: '미리보기에 적용' }).click();
  await expect(page.locator('.editor-notice')).toContainText('이 기기의 미리보기에 반영했어요');
  await page.goto('/');
  await expect(page.locator('.invitation')).toHaveAttribute('data-theme', 'rose');
  await expect(page.locator('#location .invite-directions p strong')).toHaveText('정자역');
  await expect(page.locator('.invite-hero-date')).toHaveText('2027년 5월 22일 토요일 오후 2시 30분');
  await expect(page.getByText('고린도전서 13:13')).toHaveCount(0);
  await page.getByRole('button', { name: '캘린더에 저장', exact: true }).click();
  const calendarDialog = page.getByRole('dialog', { name: '캘린더에 저장' });
  await expect(calendarDialog).toBeVisible();
  const calendarLink = new URL((await calendarDialog.getByRole('link', { name: /구글 캘린더/ }).getAttribute('href'))!);
  expect(calendarLink.searchParams.get('dates')).toBe('20270522T053000Z/20270522T063000Z');
  expect(calendarLink.searchParams.get('location')).toContain('테스트 예식장');
  const calendarDownload = page.waitForEvent('download');
  await calendarDialog.getByRole('button', { name: /Apple 캘린더/ }).click();
  const calendarFile = await calendarDownload;
  const calendarPath = await calendarFile.path();
  const calendar = await readFile(calendarPath!, 'utf8');
  expect(calendar).toContain('DTSTART:20270522T053000Z');
  expect(calendar).toContain('테스트 예식장');
  expect(calendar).toContain('URL:https://hyunbum-juyoung.pages.dev/\r\n');
  await page.getByRole('button', { name: /함께한 순간 1 1 크게 보기/ }).click();
  await expect(page.getByRole('dialog', { name: '웨딩 사진 크게 보기' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: '웨딩 사진 크게 보기' })).not.toBeVisible();
  const brideAccounts = page.locator('.invite-account-group').filter({ has: page.locator('summary', { hasText: '신부측' }) });
  await expect(brideAccounts.locator('summary')).toHaveAccessibleName('신부측');
  await brideAccounts.locator('summary').click();
  await page.getByRole('button', { name: '권주영 계좌번호 복사' }).click();
  await expect(page.locator('.invite-toast')).toContainText('계좌번호를 복사했어요');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('123-456');
  await brideAccounts.locator('summary').click();
  await expect(brideAccounts.getByRole('button', { name: '권주영 계좌번호 복사' })).toBeHidden();
  // A new unsaved / saved-only draft must not replace the locally published invitation.
  await page.goto('/#/admin');
  await page.getByLabel('신부 이름', { exact: true }).fill('다른이름');
  await page.getByRole('button', { name: '초안 저장', exact: true }).click();
  await expect(page.locator('.editor-notice')).toContainText('초안을 저장했어요');
  await page.goto('/');
  await expect(page.locator('.invite-korean-names')).toContainText('권주영');
  await expect(page.locator('.invite-korean-names')).not.toContainText('다른이름');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('publishing from the bottom of the design editor gives visible feedback and allows unknown event details', async ({ page }) => {
  await page.goto('/#/admin');
  await page.getByLabel('예식 날짜', { exact: true }).fill('');
  await page.getByLabel(/^예식 시간/).fill('');
  await page.getByRole('button', { name: '예식 장소', exact: true }).click();
  await page.getByLabel('예식장 이름', { exact: true }).fill('');
  await page.getByLabel('주소', { exact: true }).fill('');
  await page.getByRole('button', { name: '디자인', exact: true }).click();
  await page.locator('summary[aria-label="직접 세부 꾸미기"]').click();
  await page.getByRole('button', { name: '블루 세레니티', exact: true }).click();
  await page.getByRole('button', { name: '백업 내려받기' }).scrollIntoViewIfNeeded();
  const scrollBefore = await page.evaluate(() => scrollY);
  await page.getByRole('button', { name: '미리보기에 적용', exact: true }).click();
  const notice = page.locator('.editor-notice');
  await expect(notice).toBeVisible();
  await expect(notice).toContainText('준비 중으로 표시됩니다');
  const rect = await notice.boundingBox();
  expect(rect).not.toBeNull();
  expect(rect!.y).toBeGreaterThanOrEqual(0);
  expect(rect!.y + rect!.height).toBeLessThanOrEqual(844);
  expect(Math.abs(await page.evaluate(() => scrollY) - scrollBefore)).toBeLessThan(3);
  await page.goto('/');
  await expect(page.locator('.invitation')).toHaveAttribute('data-theme', 'sky');
  await expect(page.locator('.invite-hero-date')).toHaveText('예식 날짜는 추후 안내드릴게요.');
});

test('invalid input errors stay visible beside the publish button instead of hiding above the viewport', async ({ page }) => {
  await page.goto('/#/admin');
  await page.getByLabel('신부 이름', { exact: true }).fill('');
  await page.getByRole('button', { name: '디자인', exact: true }).click();
  await page.locator('summary[aria-label="직접 세부 꾸미기"]').click();
  await page.getByRole('button', { name: '백업 내려받기' }).scrollIntoViewIfNeeded();
  await page.getByRole('button', { name: '미리보기에 적용', exact: true }).click();
  const notice = page.getByRole('alert');
  await expect(notice).toBeVisible();
  await expect(notice).toContainText('신랑과 신부의 이름');
  await expect(notice).toBeFocused();
  const rect = await notice.boundingBox();
  expect(rect!.y).toBeGreaterThanOrEqual(0);
  expect(rect!.y + rect!.height).toBeLessThanOrEqual(844);
});
