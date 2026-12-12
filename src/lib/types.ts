import type { BuiltinMusicTrackId } from './music';

export interface Person {
  name: string;
  englishName: string;
  phone: string;
  father: string;
  mother: string;
  birthOrder: string;
  childName: string;
}
export interface Photo { id: string; url: string; alt: string; }
export interface Account { id: string; side: 'groom' | 'bride'; bank: string; number: string; holder: string; }
export interface Venue {
  name: string;
  hall: string;
  address: string;
  lat: number | null;
  lng: number | null;
  naverMapClientId: string;
  transport: string;
  parking: string;
  subway: string;
  bus: string;
  car: string;
}
export type ThemeId = 'olive' | 'rose' | 'sand' | 'ivory' | 'sage' | 'lavender' | 'midnight' | 'peach' | 'sky';
export type TemplateId = 'garden' | 'editorial' | 'photo' | 'classic' | 'chapel' | 'letter';
export type FontId = 'gowun-dodum' | 'gowun-crimson' | 'serif' | 'sans' | 'romantic' | 'myeongjo' | 'handwriting' | 'clear-handwriting';
export type BackgroundId = 'plain' | 'paper' | 'linen' | 'watercolor' | 'petals' | 'starlight';
export type SectionId = 'invitation' | 'calendar' | 'gallery' | 'rsvp' | 'snap' | 'location' | 'accounts' | 'blessing';
export interface WeddingGuestFeatures {
  music: { enabled: boolean; source: 'builtin' | 'url'; trackId: BuiltinMusicTrackId; url: string; volume: number; };
  opening: { enabled: boolean; illustrationUrl: string; };
  gallery: { collapsedRows: number; };
  rsvp: { enabled: boolean; title: string; groomMessage: string; brideMessage: string; note: string; };
  snap: { enabled: boolean; title: string; openDate: string; message: string; };
  shuttle: { enabled: boolean; registrationEnabled: boolean; title: string; gyeongju: string; };
  sharing: { kakaoJavascriptKey: string; thumbnailUrl: string; };
}
export interface WeddingDesign {
  template: TemplateId;
  font: FontId;
  background: BackgroundId;
  fontSize: 'small' | 'normal' | 'large';
  lineSpacing: 'compact' | 'normal' | 'relaxed';
  letterSpacing: 'tight' | 'normal' | 'wide';
  sectionSpacing: 'compact' | 'normal' | 'relaxed';
  bodyAlignment: 'center' | 'left';
  buttonShape: 'square' | 'soft' | 'pill';
  galleryGap: 'narrow' | 'normal' | 'wide';
  accentColor: string;
  heroTitle: string;
  heroSubtitle: string;
  closingTitle: string;
  photoShape: 'arch' | 'rectangle' | 'oval';
  coverStyle: 'auto' | 'garden';
  coverLayout: 'portrait' | 'theme';
  photoPosition: number;
  photoPositionX: number;
  galleryLayout: 'mosaic' | 'grid' | 'film';
  showDecoration: boolean;
  sectionOrder: SectionId[];
  hiddenSections: SectionId[];
  sectionTitles: { invitation: string; gallery: string; location: string; accounts: string; };
  showBlessing: boolean;
  blessingTitle: string;
  blessing: string;
}
export interface WeddingData {
  version: 1;
  preferencesVersion: 1;
  groom: Person;
  bride: Person;
  date: string;
  time: string;
  invitation: string;
  closing: string;
  /** Older saved invitations can still contain verse text. */
  showVerse: boolean;
  verse: string;
  verseReference: string;
  coverPhoto: string;
  photos: Photo[];
  venue: Venue;
  accounts: Account[];
  theme: ThemeId;
  design: WeddingDesign;
  guestFeatures: WeddingGuestFeatures;
}
export interface StoredWedding { data: WeddingData; updatedAt: string | null; }
