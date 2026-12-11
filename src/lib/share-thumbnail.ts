/** Kakao and link-preview crawlers need a remotely accessible image. */
export function getShareThumbnailUrl(siteUrl: string, thumbnailUrl?: unknown, coverPhoto?: unknown, coverStyle?: unknown): string {
  for (const candidate of [thumbnailUrl, coverStyle === 'garden' ? undefined : coverPhoto]) {
    if (typeof candidate !== 'string' || !candidate.startsWith('https://')) continue;
    try {
      const image = new URL(candidate);
      if (!image.username && !image.password) return image.href;
    } catch { /* Try the next public image. */ }
  }
  return new URL('invitation-share.png', siteUrl).href;
}
