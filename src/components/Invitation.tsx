import { Fragment, useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { Check, ChevronDown, ChevronUp, Copy, Heart, MapPin, MessageCircle, Phone, X } from 'lucide-react';
import type { SectionId, WeddingData } from '../lib/types';
import { getDesign, getPalette, sectionIds } from '../lib/design';
import { copyText } from '../lib/utils';
import InvitationCalendarSave from './InvitationCalendarSave';
import GalleryLightbox from './GalleryLightbox';
import InvitationSharing from './InvitationSharing';
import { getShareThumbnailUrl } from '../lib/share-thumbnail';
import { publicInvitationUrl } from '../lib/sharing';
import MusicPlayer from './MusicPlayer';
import GuestRsvp from './GuestRsvp';
import GuestSnap from './GuestSnap';
import VenueMap, { VenueStationInfo, VenueStationTransfer } from './VenueMap';
import { getVenueStation } from '../lib/venue-map';
import InvitationOpening from './InvitationOpening';
import { InvitationFontProvider } from './InvitationFont';
import '../styles/cover-style.css';
import VenueDirections from './VenueDirections';
import PortraitCover from './PortraitCover';
import { DirectionText } from './DirectionText';
import { ceremonyDayTime } from '../lib/ceremony-date';
import '../styles/invitation.css';
import '../styles/invitation-refinements.css';
import '../styles/invitation-font.css';
import '../styles/invitation-customization.css';
import '../styles/portrait-cover.css';

interface InvitationProps { data: WeddingData; preview?: boolean; showPreviewNote?: boolean }
const weekdays = ['일', '월', '화', '수', '목', '금', '토'];

const sectionAnchors = ['our-invitation', 'our-moments', 'location', 'rsvp'];

function jumpToSection(invitation: HTMLElement | null, anchor: string) {
  const section = invitation?.querySelector<HTMLElement>(`#${anchor}`);
  if (!section) return;
  section.focus({ preventScroll: true });
  section.scrollIntoView({ block: 'start' });
}

function weddingDate(data: WeddingData) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data.date)) return null;
  const parsed = new Date(`${data.date}T${data.time || '00:00'}:00+09:00`);
  if (Number.isNaN(parsed.getTime()) || parsed.toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' }) !== data.date) return null;
  return parsed;
}

function dateLabel(date: Date, time: string) {
  const label = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' }).format(date);
  if (!time) return label;
  return `${label} ${new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', hour: 'numeric', minute: '2-digit', hour12: true }).format(date)}`;
}

export default function Invitation({ data, preview = false, showPreviewNote = false }: InvitationProps) {
  const [copied, setCopied] = useState('');
  const [lightbox, setLightbox] = useState<number | null>(null);
  const [contactOpen, setContactOpen] = useState(false);
  const [shuttleButtonHost, setShuttleButtonHost] = useState<HTMLDivElement | null>(null);
  const [galleryExpanded, setGalleryExpanded] = useState(false);
  const [now, setNow] = useState(Date.now());
  const contactDialog = useRef<HTMLDialogElement>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const root = useRef<HTMLElement>(null);
  const galleryId = useId();
  const design = getDesign(data);
  const features = data.guestFeatures;
  const date = weddingDate(data);
  const hasTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(data.time);
  // Midnight is only a parsing anchor for the calendar when the time is unknown.
  const eventMillis = date && hasTime ? date.getTime() : undefined;
  const hasContacts = Boolean(data.groom.phone || data.bride.phone);
  const hasVenue = Boolean(data.venue.name || data.venue.address);
  const collapsedRows = features.gallery.collapsedRows;
  const galleryColumns = design.galleryLayout === 'mosaic' ? 3 : 2;
  const galleryLimit = collapsedRows === 0 || design.galleryLayout === 'film'
    ? data.photos.length
    : collapsedRows * galleryColumns - (design.galleryLayout === 'mosaic' ? Number(collapsedRows >= 2) + Number(collapsedRows >= 5) : 0);
  const galleryPhotos = galleryExpanded ? data.photos : data.photos.slice(0, galleryLimit);

  useEffect(() => {
    let tick: ReturnType<typeof setTimeout>;
    // The ceremony starts on a whole minute. Update there, including after a guest returns to the tab.
    function refreshClock() {
      clearTimeout(tick);
      const timestamp = Date.now();
      setNow(timestamp);
      tick = setTimeout(refreshClock, 60_000 - (timestamp % 60_000));
    }
    refreshClock();
    document.addEventListener('visibilitychange', refreshClock);
    return () => {
      clearTimeout(tick);
      clearTimeout(toastTimer.current);
      document.removeEventListener('visibilitychange', refreshClock);
    };
  }, []);

  useEffect(() => {
    if (!root.current || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(entries => entries.forEach(entry => {
      if (entry.isIntersecting) { entry.target.classList.add('is-visible'); observer.unobserve(entry.target); }
    }), { threshold: 0.08 });
    root.current.querySelectorAll('.invite-reveal').forEach(element => observer.observe(element));
    return () => observer.disconnect();
  }, [data]);

  useEffect(() => { setGalleryExpanded(false); }, [collapsedRows, design.galleryLayout]);
  useEffect(() => { if (lightbox !== null && lightbox >= data.photos.length) setLightbox(null); }, [data.photos.length, lightbox]);

  useEffect(() => {
    if (contactOpen) contactDialog.current?.showModal();
    else contactDialog.current?.close();
  }, [contactOpen]);

  const dialogOpen = lightbox !== null || contactOpen;
  useEffect(() => {
    if (!dialogOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, [dialogOpen]);

  async function copy(text: string, label: string) {
    try {
      await copyText(text);
      setCopied(label);
    } catch {
      setCopied('복사할 수 없어요. 길게 눌러 직접 복사해 주세요.');
    }
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setCopied(''), 2800);
  }


  const remainingMinutes = eventMillis === undefined ? 0 : Math.max(0, Math.ceil((eventMillis - now) / 60_000));
  const days = Math.floor(remainingMinutes / 1440);
  const hours = Math.floor(remainingMinutes / 60) % 24;
  const minutes = remainingMinutes % 60;
  const koreanToday = new Date(now).toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
  const calendarDays = date ? Math.round((Date.parse(data.date) - Date.parse(koreanToday)) / 86_400_000) : 0;
  const dateParts = data.date.split('-').map(Number);
  const year = dateParts[0];
  const month = dateParts[1];
  const day = dateParts[2];
  const firstDay = date ? new Date(Date.UTC(year, month - 1, 1)).getUTCDay() : 0;
  const daysInMonth = date ? new Date(Date.UTC(year, month, 0)).getUTCDate() : 0;
  const personRows = [data.groom, data.bride];
  const shuttle = features.shuttle;
  const showShuttle = shuttle.enabled && Boolean(shuttle.gyeongju.trim());
  const { subway, bus, car, transport, parking } = data.venue;
  const station = getVenueStation(data.venue);
  // Some older invitations copied the same directions into the newer individual fields.
  const mainNotes = new Set([subway.trim(), bus.trim(), parking.trim()]);
  const carNote = mainNotes.has(car.trim()) ? '' : car.trim();
  const extraTransit = mainNotes.has(transport.trim()) || transport.trim() === carNote ? '' : transport.trim();
  const directions = hasVenue ? [
    { label: '지하철 이용 시', note: subway, details: station && <VenueStationInfo station={station} /> },
    { label: '버스 이용 시', note: bus, details: station && !bus.trim() && !transport.trim() && <VenueStationTransfer station={station} /> },
    { label: '대중교통 안내', note: extraTransit },
    { label: '자가용 이용 시', note: carNote },
    { label: '주차안내', note: parking },
  ].filter(row => row.note.trim() || row.details) : [];

  const available: Record<SectionId, boolean> = { invitation: true, calendar: Boolean(date), gallery: preview || data.photos.length > 0, rsvp: features.rsvp.enabled, snap: features.snap.enabled, location: true, accounts: data.accounts.length > 0, blessing: Boolean(design.showBlessing && design.blessing) };
  const visibleSections = [...new Set([...design.sectionOrder, ...sectionIds])].filter(id => !design.hiddenSections.includes(id) && available[id]);
  const showShuttleSignup = shuttle.registrationEnabled && visibleSections.includes('rsvp');
  useEffect(() => {
    // The invitation mounts after the public read; the browser may already have tried its fragment scroll.
    if (preview) return;
    const anchor = window.location.hash.slice(1);
    if (sectionAnchors.includes(anchor)) jumpToSection(root.current, anchor);
  }, [preview]);
  const decoration = design.showDecoration ? <img src={`${import.meta.env.BASE_URL}olive-sprig.svg`} className="invite-sprig" alt="" /> : null;
  const initials = `${(data.groom.englishName || data.groom.name).slice(0, 1)} & ${(data.bride.englishName || data.bride.name).slice(0, 1)}`;
  const title = <h1 id="wedding-title">{design.heroTitle.split('\n').map((line, i) => i === 0 ? <span className="invite-title-line" key={i}>{line || '\u00a0'}</span> : <em className="invite-title-line" key={i}>{line || '\u00a0'}</em>)}{design.showDecoration && design.template === 'garden' && <span className="invite-title-star" aria-hidden="true"><svg width="38" height="38" viewBox="0 0 40 40" fill="none"><path d="M20 2V38M2 20H38M7 7L33 33M7 33L33 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg></span>}</h1>;
  const englishNames = <p className="invite-english-names">{data.groom.englishName || data.groom.name} <span>&</span> {data.bride.englishName || data.bride.name}</p>;
  const heading = <div className="invite-hero-heading"><p className="invite-kicker invite-preserve">{design.heroSubtitle}</p>{title}{englishNames}</div>;
  const details = <div className="invite-hero-details"><div className="invite-korean-names"><span>{data.groom.name}</span><span className="invite-name-divider">&</span><span>{data.bride.name}</span></div>{date ? <><p className="invite-hero-date">{dateLabel(date, data.time)}</p>{!hasTime && <p className="invite-pending-info">예식 시간은 추후 안내드릴게요.</p>}</> : <p className="invite-hero-date invite-muted">우리의 소중한 날을 준비하고 있어요</p>}{hasVenue && <p className="invite-hero-venue">{data.venue.name} {data.venue.hall}</p>}</div>;
  const art = { garden: 'garden-wedding.webp', editorial: 'editorial-flower.svg', photo: 'cinematic-garden.svg', classic: 'editorial-flower.svg', chapel: 'chapel-window.svg', letter: 'love-letter.svg' }[design.template];
  const gardenCover = design.coverStyle === 'garden' || (!data.coverPhoto && design.template === 'garden');
  const coverPhoto = design.coverStyle === 'garden' ? '' : data.coverPhoto;
  const coverUrl = coverPhoto || `${import.meta.env.BASE_URL}${gardenCover ? 'garden-wedding.webp' : art}`;
  const coverAlt = coverPhoto ? `${data.groom.name} · ${data.bride.name}의 웨딩 사진` : gardenCover ? '초록빛 정원에서 손을 잡은 신랑과 신부의 웨딩 일러스트' : '테마에 어울리는 웨딩 일러스트';
  const coverPosition = gardenCover ? 'center' : `${coverPhoto ? design.photoPositionX : 50}% ${design.photoPosition}%`;
  const cover = <div className={`invite-cover${coverPhoto ? ' invite-cover--photo' : ' invite-cover--illustration'}${gardenCover ? ' invite-cover--garden' : ''}`}><img src={coverUrl} alt={coverAlt} className="invite-cover-image" fetchPriority="high" style={{ objectPosition: coverPosition }} />{gardenCover && <div className="invite-illustration-names"><span>{data.groom.name}</span><em>그리고</em><span>{data.bride.name}</span></div>}</div>;
  const cross = <svg className="invite-chapel-cross" width="25" height="34" viewBox="0 0 25 34" fill="none" aria-hidden="true"><path d="M12.5 1V33M1 11H24" stroke="currentColor" strokeWidth="1.3" /></svg>;
  const heroLayouts = {
    garden: <>{heading}{cover}{details}</>,
    editorial: <>{heading}<div className="invite-editorial-photo">{cover}</div>{details}</>,
    photo: <div className="invite-cinematic-frame">{cover}<div className="invite-cinematic-shade" /><div className="invite-cinematic-content">{heading}{details}</div></div>,
    classic: <div className="invite-classic-border">{design.showDecoration && <div className="invite-monogram" aria-hidden="true">{initials}</div>}{heading}{cover}{details}</div>,
    chapel: <><div className="invite-chapel-heading">{cross}</div>{heading}<div className="invite-chapel-window">{cover}</div>{details}</>,
    letter: <><div className="invite-letter-heading">{heading}</div>{details}<div className="invite-envelope">{cover}{design.showDecoration && <span className="invite-wax-seal" aria-hidden="true"><Heart size={19} strokeWidth={1} /></span>}</div></>,
  };
  const palette = getPalette(data.theme);
  const style = {
    '--invite-bg': palette.background,
    '--invite-accent': /^#[0-9a-f]{6}$/i.test(design.accentColor) ? design.accentColor : palette.color,
  } as CSSProperties;
  const sections: Record<SectionId, ReactNode> = {
    invitation: (<section data-section="invitation" id="our-invitation" tabIndex={-1} className="invite-section invite-letter invite-reveal invite-content-section">
        {decoration}
        <span className="invite-section-label" lang="en">INVITATION</span>
        <h2>{design.sectionTitles.invitation}</h2>
        <p className="invite-preserve invite-letter-copy">{data.invitation}</p>
        <div className="invite-family">
          {personRows.map((person, index) => <div className="invite-family-row" key={index}>
            {(person.father || person.mother) && <span className="invite-parents">{[person.father, person.mother].filter(Boolean).join(' · ')}<span className="invite-relation">의 {person.birthOrder || (index === 0 ? '아들' : '딸')}</span></span>}
            {!person.father && !person.mother && <span className="invite-relation">{index === 0 ? '신랑' : '신부'}</span>}
            <strong>{person.childName || person.name}</strong>
          </div>)}
        </div>
        {hasContacts && <button className="invite-outline-button" onClick={() => setContactOpen(true)}><Phone size={14} strokeWidth={1.4} />축하의 연락 전하기</button>}
      </section>),
    calendar: (date && <section data-section="calendar" className="invite-section invite-calendar-section invite-reveal invite-content-section">
        <h2 className="invite-calendar-title"><time dateTime={data.date}>{data.date.replaceAll('-', '.')}</time></h2>
        <p className="invite-subtitle">{ceremonyDayTime(date, data.time)}</p>
        <div className="invite-calendar" aria-label={`${year}년 ${month}월 달력`}>
          <div className="invite-calendar-row invite-calendar-weekdays">{weekdays.map((weekday, i) => <span key={weekday} className={i === 0 ? 'is-sunday' : ''}>{weekday}</span>)}</div>
          <div className="invite-calendar-grid">{Array.from({ length: firstDay }, (_, i) => <span key={`blank-${i}`} />)}{Array.from({ length: daysInMonth }, (_, i) => <span key={i + 1} className={`${i + 1 === day ? 'is-wedding-day' : ''} ${(firstDay + i) % 7 === 0 ? 'is-sunday' : ''}`} aria-label={i + 1 === day ? `${i + 1}일, 결혼식` : undefined}><span>{i + 1}</span></span>)}</div>
        </div>
        {!hasTime ? <p className="invite-countdown-note">예식 시간은 추후 안내드릴게요.</p> : remainingMinutes > 0 ? <>
          <div className="invite-countdown" role="timer" aria-label={`예식까지 ${days}일 ${hours}시간 ${minutes}분`}>
            {([['DAYS', days], ['HOURS', hours], ['MIN', minutes]] as const).map(([label, value], index) => (
              <Fragment key={label}>
                {index > 0 && <i aria-hidden="true">:</i>}
                <div aria-hidden="true"><span lang="en">{label}</span><strong>{String(value).padStart(2, '0')}</strong></div>
              </Fragment>
            ))}
          </div>
          <p className="invite-countdown-note">{calendarDays > 0 ? <>두 사람이 하나 되는 날까지 <strong>{calendarDays}일</strong> 남았습니다.</> : '오늘, 두 사람이 하나 되는 소중한 날입니다.'}</p>
        </> : <p className="invite-countdown-note">우리의 시작을 함께 축복해 주셔서 감사합니다.</p>}
        {hasTime && <InvitationCalendarSave data={data} />}
      </section>),
    gallery: (<section data-section="gallery" id="our-moments" className="invite-section invite-gallery-section invite-reveal invite-content-section">
        <span className="invite-section-label" lang="en">GALLERY</span>
        <h2>{design.sectionTitles.gallery}</h2>
        {data.photos.length > 0 ? <>
          <div id={galleryId} className={`invite-gallery invite-gallery--${design.galleryLayout}${design.galleryLayout === 'mosaic' ? ' wedding-mosaic-grid' : ''}`}>
            {galleryPhotos.map((photo, index) => (
              <button className="invite-gallery-item" type="button" key={photo.id}
                onClick={event => { event.currentTarget.focus({ preventScroll: true }); setLightbox(index); }}
                aria-label={`${photo.alt || '웨딩 사진'} ${index + 1} 크게 보기`}>
                <img src={photo.url} alt={photo.alt || `함께한 순간 ${index + 1}`} loading="lazy" />
              </button>
            ))}
          </div>
          {data.photos.length > galleryLimit && (
            <button className="invite-outline-button invite-gallery-toggle" type="button" aria-expanded={galleryExpanded}
              aria-controls={galleryId} onClick={() => setGalleryExpanded(value => !value)}>
              {galleryExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
              {galleryExpanded ? '갤러리 접기' : `사진 더보기 (${data.photos.length - galleryLimit}장)`}
            </button>
          )}
        </> : <div className="invite-gallery-empty"><p>사진을 추가하면 이곳에 표시돼요.</p></div>}
      </section>),
    rsvp: (<section data-section="rsvp" id="rsvp" tabIndex={-1} className="invite-section invite-rsvp-section invite-reveal invite-content-section"><h2>{features.rsvp.title}</h2><GuestRsvp data={data} preview={preview} shuttleButtonHost={shuttleButtonHost} /></section>),
    snap: (<section data-section="snap" className="invite-section invite-snap-section invite-reveal invite-content-section"><h2>{features.snap.title}</h2><GuestSnap data={data} preview={preview} /></section>),
    location: (<section data-section="location" id="location" tabIndex={-1} className="invite-section invite-location-section invite-reveal invite-content-section">
        <h2>{design.sectionTitles.location}</h2>
        {hasVenue ? <>
          <h3 className="invite-venue-name">{data.venue.name}</h3>
          {data.venue.hall && <p className="invite-venue-hall">{data.venue.hall}</p>}
          {data.venue.address && <div className="invite-address">
            <span>{data.venue.address}</span>
            <button type="button" onClick={() => copy(data.venue.address, '주소를 복사했어요')}><Copy size={14} aria-hidden="true" />주소 복사</button>
          </div>}
          {!data.venue.address && <p className="invite-pending-info">정확한 주소는 추후 안내드릴게요.</p>}
          <VenueMap venue={data.venue} className="invite-venue-map" />
          <VenueDirections venue={data.venue} />
        </> : <div className="invite-venue-pending"><MapPin size={25} strokeWidth={1} /><p>소중한 분들을 모실 공간을<br />정성껏 준비하고 있어요.</p><span>장소가 정해지면 이곳에서 안내드릴게요.</span></div>}
        {(directions.length > 0 || showShuttle || showShuttleSignup) && <div className="invite-directions">
          {directions.map(({ label, note, details }) => <div key={label}>
            <h4>{label}</h4>
            {details}
            {Boolean(note.trim()) && <p className="invite-preserve"><DirectionText value={note} /></p>}
          </div>)}
          {(showShuttle || showShuttleSignup) && <div className="invite-shuttle-direction">
            <h4>{shuttle.title.trim() || '대절버스 이용 안내'}</h4>
            {showShuttleSignup && <div ref={setShuttleButtonHost} />}
            {showShuttle && <p className="invite-preserve"><DirectionText value={shuttle.gyeongju} /></p>}
          </div>}
        </div>}
      </section>),
    accounts: (data.accounts.length > 0 && <section data-section="accounts" className="invite-section invite-accounts invite-reveal invite-content-section">
      <h2>{design.sectionTitles.accounts}</h2>
      <p className="invite-subtitle">참석이 어려우신 분들을 위해 계좌번호를 기재하였습니다. 너그러운 마음으로 양해 부탁드립니다.</p>
      {(['groom', 'bride'] as const).map(side => {
        const accounts = data.accounts.filter(account => account.side === side);
        if (!accounts.length) return null;
        return <details className="invite-account-group" key={side}>
          <summary><span>{side === 'groom' ? '신랑측' : '신부측'}</span><span aria-hidden="true">+</span></summary>
          <div>{accounts.map(account => (
            <div className="invite-account" key={account.id}>
              <div><strong>{account.bank} <span>{account.number}</span></strong><span>{account.holder}</span></div>
              <button type="button" onClick={() => copy(account.number, '계좌번호를 복사했어요')} aria-label={`${account.holder} 계좌번호 복사`}><Copy size={13} aria-hidden="true" />복사</button>
            </div>
          ))}</div>
        </details>;
      })}
    </section>),
    blessing: (<section data-section="blessing" className="invite-section invite-blessing invite-reveal invite-content-section">{cross}<h2>{design.blessingTitle}</h2><p className="invite-preserve invite-blessing-copy">{design.blessing}</p></section>),
  };
  return (
    <InvitationFontProvider font={design.font} buttonShape={design.buttonShape}>
    <main className={`invitation invite-template--${design.template}${preview ? ' invitation--preview' : ''}`} data-theme={data.theme} data-template={design.template} data-cover-layout={design.coverLayout} data-font={design.font} data-invitation-font={design.font} data-background={design.background} data-font-size={design.fontSize} data-photo-shape={design.photoShape} data-decoration={design.showDecoration} data-line-spacing={design.lineSpacing} data-letter-spacing={design.letterSpacing} data-section-spacing={design.sectionSpacing} data-body-alignment={design.bodyAlignment} data-button-shape={design.buttonShape} data-gallery-gap={design.galleryGap} style={style} ref={root}>
      {showPreviewNote && <div className="app-preview-note">디자인 미리보기 · 사진과 예식 정보를 채워 주세요.</div>}
      <InvitationOpening enabled={features.opening.enabled} illustrationUrl={features.opening.illustrationUrl} coverRoot={root} groomName={data.groom.name} brideName={data.bride.name} sessionKey={`${data.groom.name}:${data.bride.name}:${data.date}`} backgroundColor={palette.background} preview={preview} />
      <div className="invite-sheet">
        <MusicPlayer settings={features.music} preview={preview} />
        <section className="invite-hero" aria-labelledby="wedding-title">
          {design.coverLayout === 'portrait'
            ? <PortraitCover data={data} date={date} imageUrl={coverUrl} imageAlt={coverAlt} objectPosition={coverPosition} />
            : heroLayouts[design.template]}
        </section>
        {visibleSections.map(id => <div key={id} className="invite-section-wrapper">{sections[id]}</div>)}
        <footer className="invite-closing invite-reveal">{decoration}<p className="invite-preserve">{data.closing}</p>{design.closingTitle && <span className="invite-closing-script invite-preserve">{design.closingTitle}</span>}<div className="invite-closing-names">{data.groom.name}<Heart size={10} strokeWidth={1.2} />{data.bride.name}</div>{!preview && <InvitationSharing names={`${data.groom.name} · ${data.bride.name}`} kakaoJavascriptKey={features.sharing.kakaoJavascriptKey} thumbnailUrl={getShareThumbnailUrl(publicInvitationUrl, features.sharing.thumbnailUrl, data.coverPhoto, design.coverStyle)} />}</footer>
      </div>

      {copied && <div className="invite-toast" role="status"><Check size={15} />{copied}</div>}
      {lightbox !== null && data.photos[lightbox] && <GalleryLightbox photos={data.photos} index={lightbox} onChange={setLightbox} onClose={() => setLightbox(null)} />}
      <dialog className="invite-contact-dialog" ref={contactDialog} onCancel={() => setContactOpen(false)} onClick={event => { if (event.target === event.currentTarget) setContactOpen(false); }} aria-labelledby="contact-title"><button className="invite-contact-close" aria-label="연락처 닫기" onClick={() => setContactOpen(false)}><X size={20} /></button><h2 id="contact-title">축하의 마음 전하기</h2>{personRows.map((person, i) => person.phone && <div className="invite-contact-row" key={i}><span>{i === 0 ? '신랑' : '신부'}<strong>{person.name}</strong></span><div><a href={`tel:${person.phone.replace(/[^\d+]/g, '')}`} aria-label={`${person.name}에게 전화하기`}><Phone size={18} /></a><a href={`sms:${person.phone.replace(/[^\d+]/g, '')}`} aria-label={`${person.name}에게 문자 보내기`}><MessageCircle size={18} /></a></div></div>)}</dialog>
    </main>
    </InvitationFontProvider>
  );
}
