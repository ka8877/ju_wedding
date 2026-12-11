import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { onRequest } from '../functions/index';
import { defaultPublicSiteUrl } from '../src/lib/site-url';

const artwork = new URL('invitation-share.png', defaultPublicSiteUrl).href;
const shell = readFileSync(new URL('../index.html', import.meta.url), 'utf8').replaceAll('__PUBLIC_SHARE_IMAGE_URL__', artwork);
const env = {
  VITE_SUPABASE_URL: 'https://example.supabase.co', VITE_SUPABASE_ANON_KEY: 'sb_publishable_test',
  ASSETS: { fetch: async () => new Response(shell, { headers: { 'Content-Type': 'text/html', ETag: '"static-shell"' } }) },
};
function readPage() {
  return onRequest({ env, request: new Request(defaultPublicSiteUrl, { headers: { Cookie: 'logged-in-admin' } }) });
}
afterEach(() => vi.unstubAllGlobals());

it('serves the published thumbnail in the HTML that link preview crawlers receive', async () => {
  const thumbnail = 'https://example.supabase.co/storage/photo.jpg?a=1&b=2';
  const fetchMock = vi.fn().mockResolvedValue(Response.json([{ thumbnail, cover: 'https://example.org/cover.jpg' }]));
  vi.stubGlobal('fetch', fetchMock);
  const response = await readPage();
  const html = await response.text();
  expect(html).toContain('property="og:image" content="' + thumbnail.replace('&', '&amp;') + '"');
  expect(html).toContain('name="twitter:image" content="' + thumbnail.replace('&', '&amp;') + '"');
  expect(response.headers.get('cache-control')).toContain('no-store');
  expect(response.headers.has('etag')).toBe(false);
  const [url, options] = fetchMock.mock.calls[0];
  expect(new URL(url).pathname).toBe('/rest/v1/rpc/get_published_wedding');
  expect(new URL(url).searchParams.get('select')).toContain('thumbnail:data->guestFeatures->sharing->>thumbnailUrl');
  expect(options.headers).toEqual({ apikey: env.VITE_SUPABASE_ANON_KEY, 'Content-Type': 'application/json' });
});

it.each([423, 503])('returns the standard public card when the invitation cannot be read (%i)', async status => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status })));
  const response = await readPage();
  expect(response.status).toBe(200);
  expect(await response.text()).toContain('property="og:image" content="' + artwork + '"');
});
