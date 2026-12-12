import { expect, test } from '@playwright/test';
import { publicSupabaseConfig } from '../../src/lib/public-config';
import { getShareThumbnailUrl } from '../../src/lib/share-thumbnail';
import { defaultPublicSiteUrl } from '../../src/lib/site-url';
import { weddingPreviewUrl, weddingShareDescription, weddingShareTitle } from '../../src/lib/wedding-share-copy';

test('pasting the deployed link exposes only the public thumbnail without JavaScript', async ({ page, request }) => {
  const published = await request.post(publicSupabaseConfig.url + '/rest/v1/rpc/get_published_wedding', {
    params: { select: 'thumbnail:data->guestFeatures->sharing->>thumbnailUrl,cover:data->>coverPhoto,style:data->design->>coverStyle' },
    headers: { apikey: publicSupabaseConfig.key }, data: {},
  });
  expect([200, 423]).toContain(published.status());
  const row = published.ok() ? (await published.json())[0] : undefined;
  const image = getShareThumbnailUrl(defaultPublicSiteUrl, row?.thumbnail, row?.cover, row?.style);
  const response = await request.get(weddingPreviewUrl(process.env.INVITATION_SHARE_TEST_URL || defaultPublicSiteUrl).href);
  expect(response.status()).toBe(200);
  expect(response.headers()['cache-control']).toContain('no-store');
  const values = await page.evaluate((html: string) => {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    return ['meta[property="og:image"]', 'meta[name="twitter:image"]', 'meta[property="og:title"]', 'meta[property="og:description"]', 'meta[property="og:url"]']
      .map(selector => doc.querySelector(selector)?.getAttribute('content'));
  }, await response.text());
  expect(values).toEqual([image, image, weddingShareTitle, weddingShareDescription, weddingPreviewUrl(defaultPublicSiteUrl).href]);
});
