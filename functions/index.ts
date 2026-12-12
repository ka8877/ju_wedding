import { publicSupabaseConfig } from '../src/lib/public-config';
import { getShareThumbnailUrl } from '../src/lib/share-thumbnail';
import { weddingPreviewUrl, weddingShareRevision } from '../src/lib/wedding-share-copy';
import { resolvePublicSiteUrl } from '../src/lib/site-url';

interface Bindings {
  ASSETS: { fetch: (request: Request) => Promise<Response> };
  VITE_PUBLIC_SITE_URL?: string;
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_ANON_KEY?: string;
}

async function publishedThumbnail(env: Bindings, siteUrl: string): Promise<string> {
  const rpc = new URL('/rest/v1/rpc/get_published_wedding', env.VITE_SUPABASE_URL || publicSupabaseConfig.url);
  rpc.searchParams.set('select', 'thumbnail:data->guestFeatures->sharing->>thumbnailUrl,cover:data->>coverPhoto,style:data->design->>coverStyle');
  const fallback = getShareThumbnailUrl(siteUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const result = await fetch(rpc.href, {
      method: 'POST', body: '{}', redirect: 'manual', signal: controller.signal,
      headers: { apikey: env.VITE_SUPABASE_ANON_KEY || publicSupabaseConfig.key, 'Content-Type': 'application/json' },
    });
    if (!result.ok) return fallback;
    const rows = await result.json();
    const row = Array.isArray(rows) ? rows[0] : undefined;
    return getShareThumbnailUrl(siteUrl, row?.thumbnail, row?.cover, row?.style);
  } catch {
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}

// Link preview crawlers read the initial HTML and do not run the invitation's JavaScript.
export async function onRequest({ request, env }: { request: Request; env: Bindings }): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
  const siteUrl = resolvePublicSiteUrl(env.VITE_PUBLIC_SITE_URL);
  // Read the static shell independently of the visitor's cookies or cache validators.
  const [shell, image] = await Promise.all([
    env.ASSETS.fetch(new Request(new URL('/', request.url))),
    publishedThumbnail(env, siteUrl),
  ]);
  if (!shell.ok || !shell.headers.get('Content-Type')?.includes('text/html')) return shell;
  const headers = new Headers(shell.headers);
  for (const name of ['Content-Length', 'Content-Encoding', 'ETag', 'Last-Modified']) headers.delete(name);
  headers.set('Cache-Control', 'private, no-store');
  if (request.method === 'HEAD') return new Response(null, { headers });

  const escaped = image.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  let html = (await shell.text()).replace(/(<meta (?:property="og:image"|name="twitter:image") content=")[^"]*(")/g,
    (_, start, end) => start + escaped + end);
  if (new URL(request.url).searchParams.get('og') === weddingShareRevision) {
    html = html.replace(/(<meta property="og:url" content=")[^"]*(")/,
      (_, start, end) => start + weddingPreviewUrl(siteUrl).href + end);
  }
  return new Response(html, { headers });
}
