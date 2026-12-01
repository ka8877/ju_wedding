import { ImagePlus, RotateCcw, Trash2 } from 'lucide-react';
import type { MouseEvent } from 'react';
import type { WeddingDesign } from '../lib/types';

interface CoverPhotoEditorProps {
  photo: string;
  design: WeddingDesign;
  onPosition: (horizontal: number, vertical: number) => void;
  onReplace: () => void;
  onRemove: () => void;
}

export default function CoverPhotoEditor({ photo, design, onPosition, onReplace, onRemove }: CoverPhotoEditorProps) {
  const { photoPositionX: x, photoPosition: y } = design;
  const editable = design.coverStyle === 'auto';

  function pickPosition(event: MouseEvent<HTMLDivElement>) {
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
    const percentage = (fraction: number) => Math.min(100, Math.max(0, Math.round(fraction * 100)));
    onPosition(percentage((event.clientX - left) / width), percentage((event.clientY - top) / height));
  }

  return <div className="cover-photo-editor">
    {editable && <p>표지에 담고 싶은 부분을 사진에서 눌러 주세요.</p>}
    <div className="cover-photo-stage">
      {editable ? <div className="cover-photo-source" onClick={pickPosition} aria-hidden="true">
        <img src={photo} alt="" draggable={false} />
        <span className="cover-photo-point" style={{ left: `${x}%`, top: `${y}%` }} />
      </div> : <img className="cover-photo-original" src={photo} alt="등록한 표지 사진" />}
    </div>
    {editable && <fieldset className="cover-photo-position">
      <legend>표지 사진 구도</legend>
      <label><span>좌우 위치</span><input type="range" min="0" max="100" value={x}
        aria-valuetext={`왼쪽에서 ${x}%`} onChange={event => onPosition(Number(event.target.value), y)} />
        <span aria-hidden="true">{x}%</span></label>
      <label><span>상하 위치</span><input type="range" min="0" max="100" value={y}
        aria-valuetext={`위에서 ${y}%`} onChange={event => onPosition(x, Number(event.target.value))} />
        <span aria-hidden="true">{y}%</span></label>
    </fieldset>}
    <div className="cover-photo-actions">
      <button type="button" className="editor-button editor-button-outline" onClick={onReplace}><ImagePlus size={15} />사진 바꾸기</button>
      {editable && <button type="button" className="editor-text-button" disabled={x === 50 && y === 50}
        onClick={() => onPosition(50, 50)}><RotateCcw size={14} />가운데로</button>}
      <button type="button" className="editor-text-button" onClick={onRemove} aria-label="첫 화면 사진 삭제"><Trash2 size={16} /></button>
    </div>
  </div>;
}
