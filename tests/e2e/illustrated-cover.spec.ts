import { expect, test } from './helpers';

test('a photo focus point survives saving, changing the cover style and opening the guest page', async ({ page }) => {
  await page.goto('/#/admin');
  await page.getByRole('button', { name: '사진', exact: true }).click();
  await page.getByLabel('첫 화면 사진 파일 선택').setInputFiles('public/garden-entrance-poster.jpg');
  const source = page.locator('.cover-photo-source');
  await expect(source.locator('img')).toBeVisible();
  const bounds = (await source.boundingBox())!;
  const imageBounds = (await source.locator('img').boundingBox())!;
  expect(Math.abs(imageBounds.width - bounds.width)).toBeLessThan(1);
  expect(Math.abs(imageBounds.height - bounds.height)).toBeLessThan(1);
  await source.click({ position: { x: bounds.width * .8, y: bounds.height * .25 } });
  const horizontal = page.getByRole('slider', { name: '좌우 위치' });
  const vertical = page.getByRole('slider', { name: '상하 위치' });
  expect(Math.abs(Number(await horizontal.inputValue()) - 80)).toBeLessThanOrEqual(1);
  expect(Math.abs(Number(await vertical.inputValue()) - 25)).toBeLessThanOrEqual(1);
  await horizontal.press('Home');
  await horizontal.press('ArrowRight');
  await vertical.press('End');
  const cover = page.locator('.editor-preview .invite-cover-image');
  await expect(cover).toHaveCSS('object-position', '1% 100%');
  await page.getByRole('button', { name: /초록빛 정원 일러스트/ }).click();
  await expect(cover).toHaveCSS('object-position', '50% 50%');
  await page.getByRole('button', { name: /웨딩 사진 · 테마 표지/ }).click();
  await expect(cover).toHaveCSS('object-position', '1% 100%');
  await page.getByRole('button', { name: '미리보기에 적용', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: '이 기기의 미리보기에 적용했어요' })).toBeVisible();
  await page.goto('/');
  await expect(page.locator('.invite-cover-image')).toHaveCSS('object-position', '1% 100%');
  await page.goto('/#/admin');
  await page.getByRole('button', { name: '사진', exact: true }).click();
  await page.getByRole('button', { name: '가운데로' }).click();
  await expect(horizontal).toHaveValue('50');
  await expect(vertical).toHaveValue('50');
});

test('the illustration can replace a photo cover without deleting the photo and survives reload', async ({ page }) => {
  await page.goto('/#/admin');
  await page.getByRole('button', { name: '사진', exact: true }).click();
  await page.locator('input[type="file"]').first().setInputFiles({
    name: 'our-cover.png', mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4AWP4+vrOfwAJUQO8AaEsBQAAAABJRU5ErkJggg==', 'base64'),
  });
  const cover = page.locator('.editor-preview .invite-cover-image');
  await expect(cover).toHaveAttribute('src', /^data:image\//);
  const photoUrl = await cover.getAttribute('src');
  const illustration = page.getByRole('button', { name: /초록빛 정원 일러스트/ });
  await illustration.click();
  await expect(illustration).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.editor-preview .invite-cover-image')).toHaveAttribute('src', /garden-wedding\.webp$/);
  await expect(page.locator('.editor-preview .invite-korean-names')).toContainText('조현범');
  await expect(cover.locator('..')).not.toContainText('조현범');
  await page.getByRole('button', { name: '초안 저장', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: '초안을 저장했어요' })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: '사진', exact: true }).click();
  await expect(illustration).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: /웨딩 사진 · 테마 표지/ }).click();
  await expect(illustration).toHaveAttribute('aria-pressed', 'false');
  await expect(cover).toHaveAttribute('src', photoUrl!);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
