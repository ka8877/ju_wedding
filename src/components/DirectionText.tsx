import { useRef } from 'react';
import type { ComponentPropsWithoutRef } from 'react';

interface DirectionEditorProps extends Omit<ComponentPropsWithoutRef<'textarea'>, 'onChange' | 'value'> {
  value: string;
  label: string;
  onChange: (value: string) => void;
}

export function DirectionEditor({ value, label, onChange, ...props }: DirectionEditorProps) {
  const input = useRef<HTMLTextAreaElement>(null);
  const leaveOnTab = useRef(false);

  function insertTab() {
    const field = input.current;
    if (!field) return;
    const { selectionStart: start, selectionEnd: end } = field;
    const next = value.slice(0, start) + '\t' + value.slice(end);
    field.focus();
    if (props.maxLength !== undefined && next.length > props.maxLength) return;
    onChange(next);
    requestAnimationFrame(() => {
      if (document.activeElement === field) field.setSelectionRange(start + 1, start + 1);
    });
  }

  function toggleBold() {
    const field = input.current;
    if (!field) return;
    const { selectionStart: start, selectionEnd: end } = field;
    field.focus();
    if (start === end) return;

    const selected = value.slice(start, end);
    const wrapped = value.slice(start - 2, start) === '**' && value.slice(end, end + 2) === '**';
    const includesMarkers = selected.startsWith('**') && selected.endsWith('**') && selected.length > 4;
    const from = wrapped ? start - 2 : start;
    const to = wrapped ? end + 2 : end;
    const text = includesMarkers && !wrapped ? selected.slice(2, -2) : selected;
    const adding = !wrapped && !includesMarkers;
    const replacement = adding ? `**${text}**` : text;
    const next = value.slice(0, from) + replacement + value.slice(to);
    if (props.maxLength !== undefined && next.length > props.maxLength) return;
    onChange(next);
    const selection = from + (adding ? 2 : 0);
    requestAnimationFrame(() => {
      if (document.activeElement === field) field.setSelectionRange(selection, selection + text.length);
    });
  }

  return <div className="editor-direction-text">
    <div className="editor-direction-tools">
      <button type="button" className="editor-direction-action" aria-label={`${label} 굵게`}
        onMouseDown={event => event.preventDefault()} onClick={toggleBold}><strong>굵게</strong></button>
      <button type="button" className="editor-direction-action" aria-label={`${label} 탭 넣기`}
        onMouseDown={event => event.preventDefault()} onClick={insertTab}>탭 넣기</button>
    </div>
    <textarea {...props} ref={input} value={value}
      onChange={event => onChange(event.target.value)}
      onBlur={() => { leaveOnTab.current = false; }}
      onKeyDown={event => {
        const wasEscaped = leaveOnTab.current;
        leaveOnTab.current = event.key === 'Escape';
        if (event.key === 'Tab' && !event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey && !wasEscaped) {
          event.preventDefault();
          insertTab();
        }
      }} />
  </div>;
}

export function DirectionText({ value }: { value: string }) {
  return <>{value.split(/\*\*([\s\S]+?)\*\*/).map((part, index) =>
    index % 2 ? <strong key={index}>{part}</strong> : part
  )}</>;
}
