import { resolvePublicSiteUrl } from './site-url';
import { getShareThumbnailUrl } from './share-thumbnail';
import { weddingShareCopy } from './wedding-share-copy';
import { initializeKakaoSdk } from './kakao-sdk';
export { kakaoSdkUrl, loadKakaoSdk } from './kakao-sdk';

export async function shareKakaoInvitation(key: string, names: string, href: string, imageUrl?: string): Promise<void> {
  const url = resolvePublicSiteUrl(href);
  const sdk = await initializeKakaoSdk(key);
  const link = { mobileWebUrl: url, webUrl: url };
  await sdk.Share.sendDefault({
    objectType: 'feed',
    content: { ...weddingShareCopy(names), imageUrl: getShareThumbnailUrl(url, imageUrl), link },
    buttons: [{ title: '청첩장 보기', link }],
  });
}
