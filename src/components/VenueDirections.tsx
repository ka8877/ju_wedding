import { useState } from 'react';
import type { Venue } from '../lib/types';
import { directionsFallback, directionsHref, getVenueDirections } from '../lib/venue-directions';

export default function VenueDirections({ venue }: { venue: Venue }) {
  const [lastApp, setLastApp] = useState('');
  const links = getVenueDirections(venue, window.location.origin);
  const appleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const platform = /Android/i.test(navigator.userAgent) ? 'android' : appleMobile ? 'ios' : 'web';
  const fallback = links.find(link => link.id === lastApp);
  const iconPath = `${import.meta.env.BASE_URL}navigation/`;

  return <nav className="invite-navigation" aria-label="예식장 길찾기">
    <h3>내비게이션</h3>
    <p>원하시는 앱을 선택하시면 길안내가 시작됩니다.</p>
    <div className="invite-map-actions">
      {links.map(link => <a key={link.id} href={directionsHref(link, platform)}
        target={platform === 'web' ? '_blank' : '_self'} rel="noreferrer"
        title={link.id === 'tmap' && platform === 'web' ? '티맵 모바일 앱 안내' : undefined}
        onClick={() => setLastApp(platform === 'web' || link.id === 'kakao' ? '' : link.id)}>
        <img className="invite-map-icon" src={iconPath + link.icon} alt="" width={22} height={22} />
        <span className="invite-map-label">{link.label}</span>
      </a>)}
    </div>
    {fallback && <a className="invite-map-fallback" href={directionsFallback(fallback, platform)} target="_blank" rel="noreferrer">
      {fallback.id === 'tmap' ? '티맵이 열리지 않으면 앱 설치하기' : '네이버지도 웹에서 보기'} ↗
    </a>}
  </nav>;
}
