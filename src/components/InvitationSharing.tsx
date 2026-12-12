import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ReactNode } from 'react';
import type { FontId, WeddingDesign } from '../lib/types';
import { useInvitationButtonShape, useInvitationFont } from './InvitationFont';
import { Check, Copy, Download, ExternalLink, Heart, LoaderCircle, MessageCircle, QrCode, Share2, X } from 'lucide-react';
import { invitationQr, invitationQrSize, invitationUrl } from '../lib/sharing';
import { copyText } from '../lib/utils';
import { weddingPreviewUrl, weddingShareCopy } from '../lib/wedding-share-copy';
import { getShareThumbnailUrl } from '../lib/share-thumbnail';
import { loadPublic } from '../lib/storage';
import { loadKakaoSdk, shareKakaoInvitation } from '../lib/kakao-sharing';
import { kakaoJavascriptKey as configuredKakaoJavascriptKey } from '../lib/integrations';
import '../styles/sharing.css';

interface SharingProps { names: string; thumbnailUrl?: string; shareRevision?: string; children?: ReactNode; variant?: 'guest' | 'admin'; localPreview?: boolean; kakaoJavascriptKey?: string; font?: FontId; buttonShape?: WeddingDesign['buttonShape'] }

export default function InvitationSharing({ names, thumbnailUrl, shareRevision, children, variant = 'guest', localPreview = false, kakaoJavascriptKey: legacyKakaoKey = '', font, buttonShape }: SharingProps) {
  const invitationFont = useInvitationFont();
  const invitationButtonShape = useInvitationButtonShape();
  const [open, setOpen] = useState(false);
  const [qr, setQr] = useState('');
  const [qrError, setQrError] = useState(false);
  const [message, setMessage] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const titleId = useId();
  const descriptionId = useId();
  const url = invitationUrl(window.location.href, import.meta.env.DEV || localPreview);
  const kakaoJavascriptKey = configuredKakaoJavascriptKey(legacyKakaoKey);
  const publicationNote = localPreview ? 'QR은 실제 공개 사이트로 연결돼요. 이 기기의 미리보기 수정은 전달되지 않아요.' : 'QR은 공개 청첩장으로 연결돼요. 편집한 내용은 공개 반영 후 전달됩니다.';

  useEffect(() => {
    if (/^[a-f\d]{32}$/i.test(kakaoJavascriptKey)) void loadKakaoSdk().catch(() => { /* Keep native sharing available when the SDK is unavailable. */ });
  }, [kakaoJavascriptKey]);

  useEffect(() => () => clearTimeout(noticeTimer.current), []);
  useEffect(() => {
    if (!open) return;
    let active = true;
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.current?.showModal();
    setQr(''); setQrError(false);
    void invitationQr(url).then(image => { if (active) setQr(image); }).catch(() => { if (active) setQrError(true); });
    return () => {
      active = false;
      dialog.current?.close();
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus({ preventScroll: true });
    };
  }, [open, url]);

  function notify(text: string) {
    setMessage(text);
    clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setMessage(''), 3500);
  }
  async function copy() {
    try { await copyText(weddingPreviewUrl(url).href); notify('청첩장 링크를 복사했어요.'); }
    catch { notify('복사하지 못했어요. 아래 주소를 길게 눌러 복사해 주세요.'); setOpen(true); }
  }
  const cardCopy = weddingShareCopy(names);
  async function share() {
    if (!navigator.share) { await copy(); return; }
    try { await navigator.share({ title: cardCopy.title, text: cardCopy.description, url: weddingPreviewUrl(url).href }); }
    catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) await copy();
    }
  }
  async function shareKakao() {
    let revision = localPreview ? undefined : shareRevision;
    if (kakaoJavascriptKey && !localPreview) {
      try {
        let cardNames = names;
        let cardImage = thumbnailUrl;
        if (variant === 'admin') {
          // Ask as a guest so an unpublished edit or paused invitation never becomes a Kakao card.
          revision = 'preparing';
          const published = await loadPublic(true);
          revision = published.updatedAt ?? undefined;
          const { groom, bride, guestFeatures, coverPhoto, design } = published.data;
          cardNames = `${groom.name} · ${bride.name}`;
          cardImage = getShareThumbnailUrl(url, guestFeatures.sharing.thumbnailUrl, coverPhoto, design.coverStyle);
        }
        await shareKakaoInvitation(kakaoJavascriptKey, cardNames, url, cardImage);
        return;
      } catch { /* The public link can still be sent when a card is unavailable. */ }
    }
    const previewLink = revision === 'preparing' ? new URL(url) : weddingPreviewUrl(url);
    if (revision) previewLink.searchParams.set('v', revision);
    if (navigator.share) {
      try {
        notify('공유창에서 카카오톡을 선택해 주세요.');
        await navigator.share(variant === 'admin' ? { title: '모바일 청첩장', url: previewLink.href } : { title: cardCopy.title, text: cardCopy.description, url: previewLink.href });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }
    try { await copyText(previewLink.href); notify('링크를 복사했어요. 카카오톡 대화창에 붙여넣어 전해 주세요.'); }
    catch { notify('아래 청첩장 주소를 복사해 카카오톡으로 전해 주세요.'); setOpen(true); }
  }
  function download() {
    if (!qr) return;
    const link = document.createElement('a');
    link.href = qr; link.download = 'juyoung-hyunbum-invitation-qr.png';
    document.body.appendChild(link); link.click(); link.remove();
    notify('QR 이미지 저장을 시작했어요.');
  }

  return <>
    <div className={`wedding-sharing wedding-sharing--${variant}`}>
      {variant === 'admin' && <div className="wedding-share-card-heading"><span><Heart size={17} strokeWidth={1.3} /></span><div><h2>소중한 분께 전해요</h2><p>링크와 QR로 우리 청첩장을 전할 수 있어요.</p></div></div>}
      <div className="wedding-share-actions">
        {variant === 'guest'
          ? kakaoJavascriptKey
            ? <button type="button" className="wedding-share-button wedding-share-button--kakao" onClick={() => void shareKakao()}><MessageCircle size={16} />카카오톡으로 공유</button>
            : <button type="button" className="wedding-share-button wedding-share-button--primary" onClick={() => void share()}><Share2 size={15} strokeWidth={1.4} />청첩장 공유하기</button>
          : <button type="button" className="wedding-share-button" onClick={() => void copy()}><Copy size={15} />링크 복사</button>}
        <button type="button" className="wedding-share-button wedding-share-button--qr" onClick={() => { setMessage(''); setOpen(true); }}><QrCode size={16} strokeWidth={1.4} />QR 코드 보기</button>
        {variant === 'admin' && <button type="button" className="wedding-share-button wedding-share-button--kakao" onClick={() => void shareKakao()}><MessageCircle size={16} />카카오톡으로 공유</button>}
      </div>
      {variant === 'admin' && <p className="wedding-share-note">{publicationNote}</p>}
      {children}
      {message && !open && <p className="wedding-share-feedback" role="status"><Check size={13} />{message}</p>}
    </div>
    {createPortal(<dialog className="wedding-share-dialog" data-invitation-font={font || invitationFont} data-button-shape={buttonShape || invitationButtonShape} ref={dialog} aria-labelledby={titleId} aria-describedby={descriptionId}
      onCancel={event => { event.preventDefault(); setOpen(false); }} onClose={() => setOpen(false)}
      onClick={event => { if (event.target === event.currentTarget) setOpen(false); }}>
      <div className="wedding-share-dialog-content">
        <button type="button" className="wedding-share-close" aria-label="QR 코드 닫기" onClick={() => setOpen(false)} autoFocus><X size={21} /></button>
        <h2 id={titleId}>마음을 담은 초대</h2>
        <p id={descriptionId}>QR 코드를 휴대폰 카메라로 비추면<br />청첩장을 바로 열 수 있어요.</p>
        <div className="wedding-qr-frame">
          {qr ? <img src={qr} width={invitationQrSize} height={invitationQrSize} alt="공개 청첩장으로 연결되는 QR 코드" />
            : qrError ? <p role="alert">QR을 만들지 못했어요.<br />링크 복사로 전해 주세요.</p>
              : <span role="status"><LoaderCircle className="app-spin" size={24} />QR을 준비하고 있어요</span>}
        </div>
        <p className="wedding-share-names">{names}</p>
        <a className="wedding-share-url" href={url} target="_blank" rel="noreferrer">{url.replace(/^https?:\/\//, '')}<ExternalLink size={12} /></a>
        <div className="wedding-share-dialog-actions">
          <button type="button" className="wedding-share-button wedding-share-button--primary" onClick={download} disabled={!qr}><Download size={16} />QR 이미지 저장</button>
          <button type="button" className="wedding-share-button" onClick={() => void copy()}><Copy size={15} />링크 복사</button>
        </div>
        {variant === 'admin' && <p className="wedding-share-note">{publicationNote}</p>}
        {message && open && <p className="wedding-share-feedback" role="status">{message}</p>}
      </div>
    </dialog>, document.body)}
  </>;
}
