import { resolvePublicSiteUrl } from './site-url';
import { getShareThumbnailUrl } from './share-thumbnail';
import { initializeKakaoSdk } from './kakao-sdk';
export { kakaoSdkUrl, loadKakaoSdk } from './kakao-sdk';

export async function shareKakaoInvitation(key: string, names: string, href: string, imageUrl?: string): Promise<void> {
  const url = resolvePublicSiteUrl(href);
  const sdk = await initializeKakaoSdk(key);
  const link = { mobileWebUrl: url, webUrl: url };
  await sdk.Share.sendDefault({
    objectType: 'feed',
    content: { title: `${names}의 결혼식`, description: '소중한 당신을 초대합니다.', imageUrl: getShareThumbnailUrl(url, imageUrl), link },
    buttons: [{ title: '청첩장 보기', link }],
  });
}
