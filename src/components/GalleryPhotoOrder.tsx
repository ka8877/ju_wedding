import { useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { closestCenter, DndContext, DragOverlay, KeyboardSensor, pointerWithin, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { arrayMove, rectSortingStrategy, SortableContext, sortableKeyboardCoordinates, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ArrowDown, ArrowUp, GripVertical, Trash2 } from 'lucide-react';
import type { Photo } from '../lib/types';

interface PhotoCardProps {
  photo: Photo;
  index: number;
  count: number;
  disabled: boolean;
  onMove: (from: number, to: number) => void;
  onRemove: (id: string) => void;
  onCaption: (id: string, caption: string) => void;
}

function PhotoCard({ photo, index, count, disabled, onMove, onRemove, onCaption }: PhotoCardProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging, isOver } = useSortable({
    id: photo.id,
    disabled: disabled || count < 2,
  });
  const number = index + 1;

  return <div
    ref={setNodeRef}
    className={`editor-photo-card${isDragging ? ' editor-photo-card--dragging' : ''}${isOver && !isDragging ? ' editor-photo-card--over' : ''}`}
    style={{ transform: CSS.Transform.toString(transform), transition }}
  >
    <div className="editor-photo-thumbnail">
      <img src={photo.url} alt={photo.alt} draggable={false} />
      <span className="editor-photo-number">{String(number).padStart(2, '0')}</span>
      {count > 1 && <button
        type="button"
        className="editor-photo-drag"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={`${number}번 사진 끌어서 이동`}
        disabled={disabled}
      >
        <GripVertical size={21} aria-hidden="true" />
      </button>}
    </div>
    <div className="editor-photo-controls">
      <button type="button" aria-label={`${number}번 사진 앞으로 이동`} disabled={index === 0} onClick={() => onMove(index, index - 1)}><ArrowUp size={15} /></button>
      <button type="button" aria-label={`${number}번 사진 뒤로 이동`} disabled={number === count} onClick={() => onMove(index, index + 1)}><ArrowDown size={15} /></button>
      <button type="button" aria-label={`${number}번 사진 삭제`} onClick={() => onRemove(photo.id)}><Trash2 size={15} /></button>
    </div>
    <input aria-label={`${number}번 사진 설명`} value={photo.alt} onChange={event => onCaption(photo.id, event.target.value)} maxLength={120} />
  </div>;
}

export default function GalleryPhotoOrder({ photos, disabled, onChange }: { photos: Photo[]; disabled: boolean; onChange: (photos: Photo[]) => void }) {
  const id = useId();
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const dragged = photos.find(photo => photo.id === draggedId);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function move(from: number, to: number) {
    if (disabled || from === to || from < 0 || to < 0 || to >= photos.length) return;
    onChange(arrayMove(photos, from, to));
  }

  return <DndContext
    id={id}
    sensors={sensors}
    collisionDetection={args => args.pointerCoordinates ? pointerWithin(args) : closestCenter(args)}
    onDragStart={({ active }) => setDraggedId(String(active.id))}
    onDragCancel={() => setDraggedId(null)}
    onDragEnd={({ active, over }) => {
      setDraggedId(null);
      if (over) move(photos.findIndex(photo => photo.id === active.id), photos.findIndex(photo => photo.id === over.id));
    }}
    accessibility={{
      screenReaderInstructions: { draggable: '스페이스바로 사진을 들고, 방향키로 옮긴 다음 스페이스바로 놓으세요. 취소하려면 Esc를 누르세요.' },
      announcements: {
        onDragStart: ({ active }) => `${photos.findIndex(photo => photo.id === active.id) + 1}번 사진을 들었어요.`,
        onDragOver: ({ over }) => over ? `${photos.findIndex(photo => photo.id === over.id) + 1}번 위치예요.` : '사진 목록 밖이에요.',
        onDragEnd: ({ over }) => over ? `${photos.findIndex(photo => photo.id === over.id) + 1}번 위치에 놓았어요.` : '사진 순서를 유지했어요.',
        onDragCancel: () => '사진 이동을 취소했어요.',
      },
    }}
  >
    {photos.length > 1 && <p className="editor-photo-order-hint">사진 위 손잡이를 끌어 순서를 바꿀 수 있어요.</p>}
    <SortableContext items={photos.map(photo => photo.id)} strategy={rectSortingStrategy}>
      <div className="editor-photo-grid wedding-mosaic-grid">
        {photos.map((photo, index) => <PhotoCard
          key={photo.id}
          photo={photo}
          index={index}
          count={photos.length}
          disabled={disabled}
          onMove={move}
          onRemove={photoId => onChange(photos.filter(item => item.id !== photoId))}
          onCaption={(photoId, alt) => onChange(photos.map(item => item.id === photoId ? { ...item, alt } : item))}
        />)}
      </div>
    </SortableContext>
    {createPortal(
      <DragOverlay dropAnimation={null} style={{ pointerEvents: 'none' }}>
        {dragged && <img className="editor-photo-drag-preview" src={dragged.url} alt="" aria-hidden="true" draggable={false} />}
      </DragOverlay>,
      document.body,
    )}
  </DndContext>;
}
