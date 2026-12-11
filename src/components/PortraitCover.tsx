import { ceremonyDayTime } from '../lib/ceremony-date';
import type { WeddingData } from '../lib/types';

interface PortraitCoverProps {
  data: WeddingData;
  date: Date | null;
  imageUrl: string;
  imageAlt: string;
  objectPosition: string;
}

export default function PortraitCover({ data, date, imageUrl, imageAlt, objectPosition }: PortraitCoverProps) {
  const [year, month, day] = data.date.split('-');
  const place = [data.venue.name || data.venue.address, data.venue.hall].filter(Boolean).join(' ');
  return <div className="invite-portrait-main">
    <header className="invite-portrait-heading">
      {date && <time className="invite-cover-date" dateTime={data.date}>{year} / {month} / {day}</time>}
      <h1 id="wedding-title" className="invite-korean-names" tabIndex={-1}>
        <span>{data.groom.name || '신랑'}</span><span className="invite-portrait-dot" aria-hidden="true">·</span><span>{data.bride.name || '신부'}</span>
      </h1>
    </header>
    <div className="invite-portrait-media">
      <div className="invite-cover">
        <img className="invite-cover-image" src={imageUrl} alt={imageAlt} style={{ objectPosition }} fetchPriority="high" />
      </div>
    </div>
    <div className="invite-portrait-details">
      <p className="invite-hero-date">{date
        ? <time dateTime={data.time ? `${data.date}T${data.time}:00+09:00` : data.date}>{year}년 {month}월 {day}일 {ceremonyDayTime(date, data.time)}</time>
        : '예식 날짜는 추후 안내드릴게요.'}</p>
      {date && !data.time && <p>예식 시간은 추후 안내드릴게요.</p>}
      {place && <p className="invite-hero-venue">{place}</p>}
    </div>
  </div>;
}
