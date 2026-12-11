import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultWedding } from '../src/lib/defaults';
import { directionsFallback, directionsHref, getVenueDirections, kakaoMapFallbackUrl, kakaoNaviDestination, kakaoNaviInstallUrl, startKakaoNavi } from '../src/lib/venue-directions';

const origin = 'https://hyunbum-juyoung.pages.dev';
const venue = { ...defaultWedding.venue, lat: 37.5665, lng: 126.978, name: '힐 & 홀 #1', address: '서울 중구 세종대로 110' };

afterEach(() => vi.unstubAllGlobals());

describe('wedding venue directions', () => {
  it('passes the selected pin to each app in that provider’s coordinate order', () => {
    const [naver, tmap] = getVenueDirections(venue, origin);
    const n = new URL(naver.app).searchParams, t = new URL(tmap.app).searchParams;
    expect([n.get('dlat'), n.get('dlng'), n.get('dname'), n.get('appname')]).toEqual(['37.5665', '126.978', venue.name, origin]);
    expect([t.get('goalx'), t.get('goaly'), t.get('goalname')]).toEqual(['126.978', '37.5665', venue.name]);
    expect(kakaoNaviDestination(venue)).toEqual({ name: venue.name, x: 126.978, y: 37.5665, coordType: 'wgs84' });
    expect(decodeURIComponent(kakaoMapFallbackUrl(venue))).toBe(`https://map.kakao.com/link/to/${venue.name},37.5665,126.978`);
  });

  it('can search a changed address even before geocoding succeeds', () => {
    const addressOnly = { ...venue, lat: null, lng: null };
    const [n, t] = getVenueDirections(addressOnly, origin);
    const query = venue.name + ' ' + venue.address;
    expect(new URL(n.app).searchParams.get('query')).toBe(query);
    expect(new URL(t.app).searchParams.get('name')).toBe(query);
    expect(kakaoNaviDestination(addressOnly)).toBeNull();
    expect(decodeURIComponent(n.web)).toContain(query);
    expect(decodeURIComponent(kakaoMapFallbackUrl(addressOnly))).toContain(query);
  });

  it('hands the destination to Kakao Navi using the registered app key and links to the Navi app stores', async () => {
    const start = vi.fn(), init = vi.fn();
    vi.stubGlobal('window', { Kakao: { Navi: { start }, init, isInitialized: () => false } });
    const place = kakaoNaviDestination(venue)!;
    await expect(startKakaoNavi('', place)).rejects.toThrow();
    expect(start).not.toHaveBeenCalled();
    const key = 'a'.repeat(32);
    await startKakaoNavi(key, place);
    expect(init).toHaveBeenCalledWith(key);
    expect(start).toHaveBeenCalledWith({ name: venue.name, x: venue.lng, y: venue.lat, coordType: 'wgs84' });
    expect(kakaoNaviInstallUrl('ios')).toBe('https://apps.apple.com/kr/app/id417698849');
    expect(kakaoNaviInstallUrl('android')).toBe('https://play.google.com/store/apps/details?id=com.locnall.KimGiSa');
  });

  it('offers each provider’s HTTPS fallback on desktop and in Android intents', () => {
    const links = getVenueDirections(defaultWedding.venue, origin);
    expect(directionsFallback(links[1], 'ios')).toBe('https://apps.apple.com/kr/app/id431589174');
    expect(directionsFallback(links[1], 'android')).toBe('https://play.google.com/store/apps/details?id=com.skt.tmap.ku');
    expect(directionsHref(links[1], 'web')).toBe('https://www.tmapmobility.com/service/drive/navigation');
    for (const link of links) {
      expect(directionsHref(link, 'ios')).toBe(link.app);
      expect(directionsHref(link, 'web')).toBe(link.web);
      expect(link.web).toMatch(/^https:\/\//);
      const android = directionsHref(link, 'android');
      expect(android).toContain(`;package=${link.androidPackage};`);
      expect(decodeURIComponent(android.match(/S\.browser_fallback_url=([^;]+)/)![1])).toBe(directionsFallback(link, 'android'));
    }
  });
});
