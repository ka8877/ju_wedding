import { afterEach, describe, expect, it, vi } from 'vitest';
import { getShareThumbnailUrl } from '../src/lib/share-thumbnail';
import { normalizeWedding } from '../src/lib/validation';
import { defaultWedding } from '../src/lib/defaults';
import { shareKakaoInvitation } from '../src/lib/kakao-sharing';

afterEach(() => vi.unstubAllGlobals());

describe('optional native Kakao invitation sharing', () => {
  it('shares only the guest page and the correct image base path', async () => {
    const init = vi.fn(), sendDefault = vi.fn();
    vi.stubGlobal('window', { Kakao: { init, isInitialized: () => false, Share: { sendDefault } } });
    await shareKakaoInvitation('a'.repeat(32), '조현범 · 권주영', 'https://hyunbum-juyoung.pages.dev/');
    expect(init).toHaveBeenCalledWith('a'.repeat(32));
    expect(sendDefault).toHaveBeenCalledWith(expect.objectContaining({
      objectType: 'feed', content: expect.objectContaining({
        imageUrl: 'https://hyunbum-juyoung.pages.dev/invitation-share.png',
        link: { mobileWebUrl: 'https://hyunbum-juyoung.pages.dev/', webUrl: 'https://hyunbum-juyoung.pages.dev/' },
      }),
    }));
    await shareKakaoInvitation('a'.repeat(32), '두 사람', 'https://wedding.example/invitation/');
    expect(sendDefault.mock.calls[1][0].content.imageUrl).toBe('https://wedding.example/invitation/invitation-share.png');
  });
  it('uses a separate public photo, the visible photo cover, or the built-in card', async () => {
    const site = 'https://wedding.example/';
    const cover = 'https://images.example/cover.jpg', chosen = 'https://images.example/kakao.jpg';
    const fallback = site + 'invitation-share.png';
    expect(getShareThumbnailUrl(site, chosen, cover, 'garden')).toBe(chosen);
    expect(getShareThumbnailUrl(site, '', cover, 'auto')).toBe(cover);
    expect(getShareThumbnailUrl(site, '', cover, 'garden')).toBe(fallback);
    expect(getShareThumbnailUrl(site, 'data:image/jpeg;base64,/9j/', 'https://user:password@example.com/private.jpg')).toBe(fallback);
    const sendDefault = vi.fn();
    vi.stubGlobal('window', { Kakao: { init: vi.fn(), isInitialized: () => true, Share: { sendDefault } } });
    await shareKakaoInvitation('a'.repeat(32), '두 사람', site, chosen);
    expect(sendDefault.mock.calls[0][0].content.imageUrl).toBe(chosen);
  });

  it('accepts existing settings and restores a separate thumbnail from a backup', () => {
    const legacy = structuredClone(defaultWedding);
    Reflect.deleteProperty(legacy.guestFeatures.sharing, 'thumbnailUrl');
    expect(normalizeWedding(legacy).guestFeatures.sharing.thumbnailUrl).toBe('');
    const local = structuredClone(defaultWedding);
    local.guestFeatures.sharing.thumbnailUrl = 'data:image/jpeg;base64,/9j/';
    expect(normalizeWedding(local).guestFeatures.sharing.thumbnailUrl).toBe(local.guestFeatures.sharing.thumbnailUrl);
    local.guestFeatures.sharing.thumbnailUrl = 'javascript:alert(1)';
    expect(() => normalizeWedding(local)).toThrow();
  });

  it('does not initialize or share malformed keys, editor routes or tracking URLs', async () => {
    const init = vi.fn(), sendDefault = vi.fn();
    vi.stubGlobal('window', { Kakao: { init, isInitialized: () => true, Share: { sendDefault } } });
    await expect(shareKakaoInvitation('not-a-key', '두 사람', 'https://example.com/')).rejects.toThrow(/JavaScript/);
    for (const url of ['https://example.com/#/admin', 'https://example.com/?token=private', 'javascript:alert(1)']) {
      await expect(shareKakaoInvitation('a'.repeat(32), '두 사람', url)).rejects.toThrow(/HTTPS/);
    }
    expect(init).not.toHaveBeenCalled(); expect(sendDefault).not.toHaveBeenCalled();
  });
});
