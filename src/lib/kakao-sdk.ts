interface KakaoSharePayload {
  objectType: 'feed';
  content: { title: string; description: string; imageUrl: string; link: { mobileWebUrl: string; webUrl: string } };
  buttons: { title: string; link: { mobileWebUrl: string; webUrl: string } }[];
}
export interface KakaoNaviDestination { name: string; x: number; y: number; coordType: 'wgs84'; }

interface KakaoSdk {
  init: (key: string) => void;
  isInitialized: () => boolean;
  Share: { sendDefault: (payload: KakaoSharePayload) => unknown };
  Navi?: { start: (destination: KakaoNaviDestination) => unknown };
}
declare global { interface Window { Kakao?: KakaoSdk } }

// Pinned official SDK; a public JavaScript key and registered web domains are required.
export const kakaoSdkUrl = 'https://t1.kakaocdn.net/kakao_js_sdk/2.8.5/kakao.min.js';
let loading: Promise<KakaoSdk> | undefined;

export function loadKakaoSdk(): Promise<KakaoSdk> {
  if (typeof window.Kakao?.isInitialized === 'function') return Promise.resolve(window.Kakao);
  if (loading) return loading;
  loading = new Promise<KakaoSdk>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = kakaoSdkUrl; script.async = true; script.crossOrigin = 'anonymous';
    const fail = () => { clearTimeout(timer); script.remove(); loading = undefined; reject(new Error('카카오 서비스에 연결하지 못했어요.')); };
    const timer = window.setTimeout(fail, 10_000);
    script.onerror = fail;
    script.onload = () => {
      clearTimeout(timer);
      if (typeof window.Kakao?.isInitialized === 'function') resolve(window.Kakao); else fail();
    };
    document.head.appendChild(script);
  });
  return loading;
}

export async function initializeKakaoSdk(key: string) {
  if (!/^[a-f\d]{32}$/i.test(key)) throw new Error('카카오 JavaScript 키와 웹 도메인 등록을 확인해 주세요.');
  const sdk = await loadKakaoSdk();
  if (!sdk.isInitialized()) sdk.init(key);
  return sdk;
}
