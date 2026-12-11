import { useLayoutEffect, useRef } from 'react';
import { ceremonyTime, ceremonyWeekday } from '../lib/ceremony-date';
import { isConfirmedVenue } from '../lib/venue-map';
import type { WeddingData } from '../lib/types';

const englishWeekday = new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: 'Asia/Seoul' });

interface PortraitCoverProps {
  data: WeddingData;
  date: Date | null;
  imageUrl: string;
  imageAlt: string;
  objectPosition: string;
}

export default function PortraitCover({ data, date, imageUrl, imageAlt, objectPosition }: PortraitCoverProps) {
  const cover = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    // Mobile toolbars and keyboards can change the viewport height during a scroll.
    // Refit the photograph on rotation or a new window width, not for those transient resizes.
    let lastWidth = 0;
    const fitCover = () => {
      const width = document.documentElement.clientWidth;
      if (width === lastWidth) return;
      lastWidth = width;
      cover.current?.style.setProperty('--portrait-viewport-height', `${document.documentElement.clientHeight}px`);
    };
    fitCover();
    window.addEventListener('resize', fitCover);
    return () => window.removeEventListener('resize', fitCover);
  }, []);

  const [year, month, day] = data.date.split('-');
  const venue = data.venue;
  const confirmedVenue = isConfirmedVenue(venue);
  const building = confirmedVenue ? 'HD현대그룹 글로벌 R&D센터' : venue.name || venue.address;
  const hall = confirmedVenue && venue.hall.trim() === '1층 아산홀' ? '아산홀' : venue.hall;
  const place = [building, hall].filter(Boolean).join(' ');
  const time = ceremonyTime(data.time);

  return <div className="invite-portrait-main" ref={cover}>
    {date && <header className="invite-portrait-heading">
      <time className="invite-cover-date" dateTime={data.date}>{year} / {month} / {day}</time>
      <span className="invite-cover-weekday" lang="en">{englishWeekday.format(date).toUpperCase()}</span>
    </header>}
    <div className="invite-portrait-media">
      <div className="invite-cover">
        <img className="invite-cover-image" src={imageUrl} alt={imageAlt} style={{ objectPosition }} fetchPriority="high" />
      </div>
    </div>
    <div className="invite-portrait-details">
      <h1 id="wedding-title" className="invite-korean-names" tabIndex={-1}>
        <span>{data.groom.name || '신랑'}</span><span className="invite-portrait-dot" aria-hidden="true">·</span><span>{data.bride.name || '신부'}</span>
      </h1>
      <p className="invite-hero-date">{date
        ? <time dateTime={data.date}>{year}년 {month}월 {day}일 {ceremonyWeekday(date)}</time>
        : '예식 날짜는 추후 안내드릴게요.'}</p>
      {date && <p className="invite-hero-time">{time
        ? <time dateTime={`${data.date}T${data.time}:00+09:00`}>{time}</time>
        : '예식 시간은 추후 안내드릴게요.'}</p>}
      {place && <p className="invite-hero-venue">{place}</p>}
    </div>
  </div>;
}
