import { describe, expect, it } from 'vitest';
import { defaultWedding } from '../src/lib/defaults';
import { applyTemplate, defaultDesign, fonts, getDesign, palettes, templates } from '../src/lib/design';
import { isWeddingData, normalizeWedding } from '../src/lib/validation';

describe('saved invitation compatibility', () => {
  it.each(fonts)('round-trips the $name font without replacing existing invitation content', font => {
    const data = structuredClone(defaultWedding);
    data.design.font = font.id;
    data.invitation = '두 사람이 직접 쓴 초대';
    expect(normalizeWedding(JSON.parse(JSON.stringify(data)))).toEqual(data);
    expect(isWeddingData(data)).toBe(true);
  });
  it('upgrades existing invitations without changing names, photos or accounts', () => {
    const saved = structuredClone(defaultWedding);
    saved.invitation = '주영님이 직접 쓴 문구';
    saved.photos = [{ id: '1', url: 'https://example.com/moment.webp', alt: '함께한 날' }];
    saved.accounts = [{ id: '1', side: 'bride', bank: '은행', holder: '권주영', number: '123' }];
    const { design: _oldDesign, ...legacy } = saved;
    const upgraded = normalizeWedding(legacy);
    expect(upgraded).toEqual({ ...saved, design: defaultDesign });
    expect(upgraded.design.font).toBe('gowun-crimson');
    expect(legacy).not.toHaveProperty('design');
  });
  it('adds new design options to partial saved designs without dropping custom titles', () => {
    const upgraded = normalizeWedding({ ...defaultWedding, design: { template: 'letter', heroTitle: '우리만의 제목', sectionOrder: ['gallery', 'invitation'] } });
    expect(upgraded.design.heroTitle).toBe('우리만의 제목');
    expect(upgraded.design.coverLayout).toBe('portrait');
    expect(upgraded.design.sectionOrder).toEqual(['gallery','rsvp','snap','invitation','calendar','location','accounts','blessing']);
    expect(upgraded.design.sectionOrder.filter(id => ['gallery', 'invitation'].includes(id))).toEqual(['gallery', 'invitation']);
  });
  it.each([true, false])('retires old standalone sections and respects a previously hidden bus (%s)', hidden => {
    const saved = structuredClone(defaultWedding);
    saved.showVerse = true;
    saved.verse = '직접 보관한 말씀';
    saved.guestFeatures.shuttle.gyeongju = '경주 출발 안내';
    const old = {
      ...saved,
      design: {
        ...saved.design,
        sectionOrder: ['shuttle', 'verse', ...saved.design.sectionOrder],
        hiddenSections: hidden ? ['verse', 'shuttle', 'accounts'] : ['accounts'],
      },
    };
    const restored = normalizeWedding(old);
    expect(restored.design.sectionOrder).toEqual(saved.design.sectionOrder);
    expect(restored.design.hiddenSections).toEqual(['accounts']);
    expect(restored.guestFeatures.shuttle).toMatchObject({ enabled: !hidden, gyeongju: '경주 출발 안내' });
    expect(restored.verse).toBe(saved.verse);
    expect(normalizeWedding(restored)).toEqual(restored);
  });
  it.each(['마음이 만나는 곳', '마음이 만나는곳'])('updates the former stock headings in an older invitation with %s', location => {
    const old = structuredClone(defaultWedding);
    Reflect.deleteProperty(old.design, 'coverLayout');
    old.design.sectionTitles.location = location;
    old.design.sectionTitles.gallery = '사랑이 머문 순간들';
    old.design.closingTitle = 'Forever begins with us.';
    const design = normalizeWedding(old).design;
    expect(design.sectionTitles.location).toBe('오시는 길');
    expect(design.sectionTitles.gallery).toBe('우리의 사진');
    expect(design.closingTitle).toBe('');
    old.design.sectionTitles.location = '마음이 만나는 강변 예식장';
    old.design.sectionTitles.gallery = '둘의 산책';
    old.design.closingTitle = '함께해 주셔서 기뻐요';
    const custom = normalizeWedding(old).design;
    expect(custom.sectionTitles).toEqual(old.design.sectionTitles);
    expect(custom.closingTitle).toBe(old.design.closingTitle);
  });
  it.each([
    { accentColor: 'url(javascript:alert(1))' }, { sectionOrder: ['gallery','gallery'] },
    { hiddenSections: ['not-a-section'] }, { photoPosition: 101 }, { template: 'unknown' }, { font: 'unknown' },
  ])('rejects malformed imported customizations: %j', patch => {
    expect(() => normalizeWedding({ ...defaultWedding, design: { ...defaultDesign, ...patch } })).toThrow();
  });
});

describe('safe self-service design changes', () => {
  it.each(templates.map(p => [p.id]))('template %s preserves all wedding details and custom copy', id => {
    const data = structuredClone(defaultWedding);
    data.design.coverLayout = 'theme';
    data.design.heroTitle = '두 사람이 직접 지은 제목';
    data.design.heroSubtitle = '우리의 소중한 한 줄';
    data.verse = '직접 고른 말씀'; data.invitation = '직접 쓴 초대';
    data.coverPhoto = 'https://example.com/cover.webp'; data.date = '2027-05-22';
    data.venue.name = '두 사람의 예식장';
    const next = applyTemplate(data, id);
    for (const field of ['groom','bride','date','venue','accounts','coverPhoto','photos','invitation','verse'] as const) expect(next[field]).toEqual(data[field]);
    expect(next.design.coverLayout).toBe('theme');
    expect(next.design.heroTitle).toBe(data.design.heroTitle);
    expect(next.design.heroSubtitle).toBe(data.design.heroSubtitle);
    expect(isWeddingData(next)).toBe(true);
  });
  it('chapel shows the blessing without restoring the retired verse section', () => {
    const data = structuredClone(defaultWedding);
    data.design.hiddenSections = ['blessing','gallery'];
    data.design.blessing = '두 사람이 직접 쓴 기도';
    const next = applyTemplate(data, 'chapel');
    expect(next.showVerse).toBe(false); expect(next.design.showBlessing).toBe(true);
    expect(next.design.hiddenSections).toEqual(['gallery']);
    expect(next.design.blessing).toBe(data.design.blessing);
  });
  it('changes built-in title recommendations while leaving the original snapshot untouched', () => {
    const data = structuredClone(defaultWedding);
    const next = applyTemplate(data, 'photo');
    expect(next.design.heroTitle).toBe(templates.find(t => t.id === 'photo')!.title);
    expect(data).toEqual(defaultWedding);
    const design = getDesign(data); design.sectionTitles.gallery = '새 제목';
    expect(defaultWedding.design.sectionTitles.gallery).not.toBe('새 제목');
  });
  it.each(palettes.map(p => [p.id]))('accepts curated palette %s', theme => {
    expect(isWeddingData({ ...defaultWedding, theme })).toBe(true);
  });
});
