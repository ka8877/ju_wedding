import type { Venue } from './types';
import { initializeKakaoSdk, type KakaoNaviDestination } from './kakao-sdk';
import { getNaverVenueUrl, getVenueCoordinates } from './venue-map';

export type MapPlatform = 'android' | 'ios' | 'web';

export function getVenueDirections(venue: Venue, origin: string) {
  const pin = getVenueCoordinates(venue);
  const name = encodeURIComponent(venue.name.trim() || venue.address.trim());
  const query = encodeURIComponent([venue.name.trim(), venue.address.trim()].filter(Boolean).join(' '));
  const source = encodeURIComponent(origin);
  return [
    {
      id: 'naver', label: '네이버지도', icon: 'navermap.png', androidPackage: 'com.nhn.android.nmap',
      app: pin
        ? `nmap://route/car?dlat=${pin.lat}&dlng=${pin.lng}&dname=${name}&appname=${source}`
        : `nmap://search?query=${query}&appname=${source}`,
      web: getNaverVenueUrl(venue),
    },
    {
      id: 'tmap', label: '티맵지도', icon: 'tmap.png', androidPackage: 'com.skt.tmap.ku',
      app: pin ? `tmap://route?goalx=${pin.lng}&goaly=${pin.lat}&goalname=${name}` : `tmap://search?name=${query}`,
      web: 'https://www.tmapmobility.com/service/drive/navigation',
    },
  ];
}

type Direction = ReturnType<typeof getVenueDirections>[number];

export function directionsFallback(direction: Direction, platform: MapPlatform) {
  if (direction.id !== 'tmap' || platform === 'web') return direction.web;
  return platform === 'ios' ? 'https://apps.apple.com/kr/app/id431589174' : 'https://play.google.com/store/apps/details?id=com.skt.tmap.ku';
}

export function directionsHref(direction: Direction, platform: MapPlatform) {
  if (platform === 'web') return direction.web;
  if (platform === 'ios') return direction.app;
  // Android Chrome can offer the provider's HTTPS page when its app is missing.
  const [scheme, path] = direction.app.split('://');
  return `intent://${path}#Intent;scheme=${scheme};package=${direction.androidPackage};S.browser_fallback_url=${encodeURIComponent(directionsFallback(direction, platform))};end`;
}

export function kakaoNaviDestination(venue: Venue): KakaoNaviDestination | null {
  const pin = getVenueCoordinates(venue);
  if (!pin) return null;
  return { name: venue.name.trim() || venue.address.trim(), x: pin.lng, y: pin.lat, coordType: 'wgs84' };
}

// Kakao Navi uses its own SDK and location contract, separate from Kakao Map.
export async function startKakaoNavi(key: string, destination: KakaoNaviDestination) {
  const kakao = await initializeKakaoSdk(key);
  if (!kakao.Navi?.start) throw new Error('카카오내비와 연결하지 못했어요.');
  await kakao.Navi.start(destination);
}

export function kakaoNaviInstallUrl(platform: Exclude<MapPlatform, 'web'>) {
  return platform === 'ios' ? 'https://apps.apple.com/kr/app/id417698849' : 'https://play.google.com/store/apps/details?id=com.locnall.KimGiSa';
}

export function kakaoMapFallbackUrl(venue: Venue) {
  const pin = getVenueCoordinates(venue);
  const name = encodeURIComponent(venue.name.trim() || venue.address.trim());
  return pin
    ? `https://map.kakao.com/link/to/${name},${pin.lat},${pin.lng}`
    : `https://map.kakao.com/link/search/${encodeURIComponent([venue.name.trim(), venue.address.trim()].filter(Boolean).join(' '))}`;
}
