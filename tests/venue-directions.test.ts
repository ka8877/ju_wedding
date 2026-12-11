import { describe, expect, it } from 'vitest';
import { defaultWedding } from '../src/lib/defaults';
import { directionsFallback, directionsHref, getVenueDirections } from '../src/lib/venue-directions';

const origin = 'https://hyunbum-juyoung.pages.dev';
const venue = { ...defaultWedding.venue, lat: 37.5665, lng: 126.978, name: '힐 & 홀 #1', address: '서울 중구 세종대로 110' };

describe('wedding venue directions', () => {
  it('passes the selected pin to each app in that provider’s coordinate order', () => {
    const [naver, tmap, kakao] = getVenueDirections(venue, origin);
    const n = new URL(naver.app).searchParams, t = new URL(tmap.app).searchParams;
    expect([n.get('dlat'), n.get('dlng'), n.get('dname'), n.get('appname')]).toEqual(['37.5665', '126.978', venue.name, origin]);
    expect([t.get('goalx'), t.get('goaly'), t.get('goalname')]).toEqual(['126.978', '37.5665', venue.name]);
    expect(kakao.id).toBe('kakao');
    expect(kakao.web).toBe(`https://map.kakao.com/link/to/${encodeURIComponent(venue.name)},37.5665,126.978`);
    for (const platform of ['ios', 'android', 'web'] as const) {
      expect(directionsHref(kakao, platform)).toBe(kakao.web);
    }
  });

  it('can search a changed address even before geocoding succeeds', () => {
    const addressOnly = { ...venue, lat: null, lng: null };
    const [n, t, kakao] = getVenueDirections(addressOnly, origin);
    const query = venue.name + ' ' + venue.address;
    expect(new URL(n.app).searchParams.get('query')).toBe(query);
    expect(new URL(t.app).searchParams.get('name')).toBe(query);
    expect(decodeURIComponent(n.web)).toContain(query);
    for (const platform of ['ios', 'android', 'web'] as const) {
      expect(directionsHref(kakao, platform)).toBe(`https://map.kakao.com/link/search/${encodeURIComponent(query)}`);
    }
  });

  it('routes older invitations to the verified venue pin near Jeongja Station', () => {
    const oldVenue = { ...defaultWedding.venue, lat: null, lng: null };
    const kakao = getVenueDirections(oldVenue, origin)[2];
    expect(kakao.web).toBe(`https://map.kakao.com/link/to/${encodeURIComponent(oldVenue.name)},37.3768838,127.1043929`);
  });

  it('offers each provider’s HTTPS fallback on desktop and in Android intents', () => {
    const [naver, tmap] = getVenueDirections(defaultWedding.venue, origin);
    expect(directionsFallback(tmap, 'ios')).toBe('https://apps.apple.com/kr/app/id431589174');
    expect(directionsFallback(tmap, 'android')).toBe('https://play.google.com/store/apps/details?id=com.skt.tmap.ku');
    expect(directionsHref(tmap, 'web')).toBe('https://www.tmapmobility.com/service/drive/navigation');
    for (const link of [naver, tmap]) {
      expect(directionsHref(link, 'ios')).toBe(link.app);
      expect(directionsHref(link, 'web')).toBe(link.web);
      expect(link.web).toMatch(/^https:\/\//);
      const android = directionsHref(link, 'android');
      expect(android).toContain(`;package=${link.androidPackage};`);
      expect(decodeURIComponent(android.match(/S\.browser_fallback_url=([^;]+)/)![1])).toBe(directionsFallback(link, 'android'));
    }
  });
});
