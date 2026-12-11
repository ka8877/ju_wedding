import { useEffect, useState } from 'react';
import type { Venue } from '../lib/types';
import { copyText } from '../lib/utils';
import { loadKakaoSdk } from '../lib/kakao-sdk';
import { kakaoJavascriptKey as configuredKakaoKey } from '../lib/integrations';
import { directionsFallback, directionsHref, getVenueDirections, kakaoMapFallbackUrl, kakaoNaviDestination, kakaoNaviInstallUrl, startKakaoNavi } from '../lib/venue-directions';

interface VenueDirectionsProps { venue: Venue; kakaoJavascriptKey?: string }

export default function VenueDirections({ venue, kakaoJavascriptKey }: VenueDirectionsProps) {
  const [lastApp, setLastApp] = useState('');
  const [naviMessage, setNaviMessage] = useState('');
  const [starting, setStarting] = useState(false);
  const links = getVenueDirections(venue, window.location.origin);
  const appleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const platform = /Android/i.test(navigator.userAgent) ? 'android' : appleMobile ? 'ios' : 'web';
  const fallback = links.find(link => link.id === lastApp);
  const destination = venue.address.trim() || venue.name.trim();
  const iconPath = `${import.meta.env.BASE_URL}navigation/`;
  const key = configuredKakaoKey(kakaoJavascriptKey);
  const place = kakaoNaviDestination(venue);
  const naviReady = Boolean(key && place);

  useEffect(() => {
    // Prepare the shared SDK so its mobile handoff can run during the guest's tap.
    if (naviReady && platform !== 'web') void loadKakaoSdk().catch(() => {});
  }, [naviReady, platform]);

  async function openKakaoNavi() {
    setLastApp('kakao');
    if (platform === 'web') {
      setNaviMessage('카카오내비 길안내는 휴대폰에서 이용할 수 있어요.');
      return;
    }
    if (!key || !place) {
      setNaviMessage('목적지를 복사해 카카오내비 앱에서 검색해 주세요.');
      return;
    }
    setStarting(true);
    setNaviMessage('카카오내비를 여는 중이에요.');
    try {
      await startKakaoNavi(key, place);
      setNaviMessage('앱이 열리지 않으면 카카오내비 설치 여부를 확인해 주세요.');
    } catch {
      setNaviMessage('카카오내비에 연결하지 못했어요. 목적지를 복사해 앱에서 검색할 수 있어요.');
    } finally { setStarting(false); }
  }

  async function copyDestination() {
    try { await copyText(destination); setNaviMessage('목적지를 복사했어요. 카카오내비 검색창에 붙여 넣어 주세요.'); }
    catch { setNaviMessage('아래 목적지를 길게 눌러 복사해 주세요.'); }
  }

  return <nav className="invite-navigation" aria-label="예식장 길찾기">
    <h3>내비게이션</h3>
    <p>원하시는 앱을 선택하시면 길안내가 시작됩니다.</p>
    <div className="invite-map-actions">
      {links.map(link => <a key={link.id} href={directionsHref(link, platform)}
        target={platform === 'web' ? '_blank' : '_self'} rel="noreferrer"
        title={link.id === 'tmap' && platform === 'web' ? '티맵 모바일 앱 안내' : undefined}
        onClick={() => setLastApp(platform === 'web' ? '' : link.id)}>
        <img className="invite-map-icon" src={iconPath + link.icon} alt="" width={22} height={22} />
        <span className="invite-map-label">{link.label}</span>
      </a>)}
      <button type="button" onClick={() => void openKakaoNavi()} disabled={starting} data-kakaonavi-ready={naviReady}>
        <img className="invite-map-icon" src={iconPath + 'kakaonavi.png'} alt="" width={22} height={22} />
        <span className="invite-map-label">카카오내비</span>
      </button>
    </div>
    {fallback && <a className="invite-map-fallback" href={directionsFallback(fallback, platform)} target="_blank" rel="noreferrer">
      {fallback.id === 'tmap' ? '티맵이 열리지 않으면 앱 설치하기' : '네이버지도 웹에서 보기'} ↗
    </a>}
    {lastApp === 'kakao' && <div className="invite-navi-help">
      <p role="status">{naviMessage}</p>
      <p>{destination}</p>
      <div>
        <button type="button" onClick={() => void copyDestination()}>목적지 복사</button>
        <a href={kakaoMapFallbackUrl(venue)} target="_blank" rel="noreferrer">카카오맵에서 경로 보기 ↗</a>
        {platform !== 'web' && <a href={kakaoNaviInstallUrl(platform)} target="_blank" rel="noreferrer">카카오내비 앱 보기 ↗</a>}
      </div>
    </div>}
  </nav>;
}
