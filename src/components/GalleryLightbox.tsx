import { useLayoutEffect, useRef } from 'react';
import type { TouchEvent } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import type { Photo } from '../lib/types';

interface GalleryLightboxProps {
  photos: Photo[];
  index: number;
  onChange: (index: number) => void;
  onClose: () => void;
}

export default function GalleryLightbox({ photos, index, onChange, onClose }: GalleryLightboxProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const swipe = useRef<{ x: number; y: number; id: number } | null>(null);
  const photo = photos[index];
  const multiple = photos.length > 1;
  // Uploaded photos start with numbered alt text. Only show a written description as a caption.
  const description = photo.alt.trim();
  const caption = /^함께한 순간 \d+$/.test(description) ? '' : description;

  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  function move(direction: number) {
    onChange((index + direction + photos.length) % photos.length);
  }

  function startSwipe(event: TouchEvent) {
    const finger = event.touches[0];
    swipe.current = multiple && event.touches.length === 1 && (window.visualViewport?.scale ?? 1) <= 1
      ? { x: finger.clientX, y: finger.clientY, id: finger.identifier } : null;
  }

  function finishSwipe(event: TouchEvent) {
    const start = swipe.current;
    swipe.current = null;
    if (!start || event.touches.length || event.changedTouches.length !== 1) return;
    const finger = event.changedTouches[0];
    if (finger.identifier !== start.id) return;
    const dx = finger.clientX - start.x;
    const dy = finger.clientY - start.y;
    if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    move(dx < 0 ? 1 : -1);
  }

  return <dialog ref={dialog} className="invite-lightbox" aria-label="웨딩 사진 크게 보기"
    onCancel={onClose}
    onClick={event => { if (event.target === event.currentTarget) onClose(); }}
    onKeyDown={event => {
      if (event.key === 'Escape' || event.key === 'Tab') {
        // The native dialog handles these before the surrounding mobile editor preview.
        event.stopPropagation();
        return;
      }
      if (!multiple || (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft')) return;
      event.preventDefault();
      move(event.key === 'ArrowRight' ? 1 : -1);
    }}>
    <button type="button" className="invite-dialog-close" aria-label="사진 닫기" onClick={onClose}><X aria-hidden="true" size={24} /></button>
    <div className="invite-lightbox-stage" onTouchStart={startSwipe} onTouchEnd={finishSwipe} onTouchCancel={() => { swipe.current = null; }}>
      <img src={photo.url} alt={description || `웨딩 사진 ${index + 1}`} draggable={false} />
    </div>
    <div className="invite-lightbox-footer">
      {caption && <p className="invite-lightbox-caption">{caption}</p>}
      {multiple && <div className="invite-lightbox-controls">
        <button type="button" aria-label="이전 사진" onClick={() => move(-1)}><ChevronLeft aria-hidden="true" size={23} /></button>
        <span role="status" aria-atomic="true">{index + 1} / {photos.length}</span>
        <button type="button" aria-label="다음 사진" onClick={() => move(1)}><ChevronRight aria-hidden="true" size={23} /></button>
      </div>}
    </div>
  </dialog>;
}
