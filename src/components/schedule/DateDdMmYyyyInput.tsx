import { Calendar } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { formatDateDdMmYyyy, parseDateDdMmYyyy } from '../../utils/cpmEngine';

interface DateDdMmYyyyInputProps {
  /** ISO date YYYY-MM-DD (or undefined/empty string) */
  value?: string;
  /** Emits ISO date YYYY-MM-DD (or undefined when cleared and allowClear=true) */
  onChange: (isoDate: string | undefined) => void;
  disabled?: boolean;
  allowClear?: boolean;
  compact?: boolean;
  placeholder?: string;
  title?: string;
  className?: string;
  /** Distinguishes 3 date layers: auto CPM, manual constraint override, conflict, and Actual */
  variant?: 'default' | 'auto' | 'manual' | 'conflict' | 'actual';
}

/**
 * Locale-independent dd/mm/yyyy date input with direct keyboard editing + native calendar picker.
 * Always displays dd/mm/yyyy regardless of OS/browser locale, prevents double-commit on Enter+Blur,
 * and stops HTML5 <tr draggable> from intercepting clicks/text selection.
 */
export function DateDdMmYyyyInput({
  value,
  onChange,
  disabled = false,
  allowClear = false,
  compact = false,
  placeholder = '--/--/----',
  title,
  className = '',
  variant = 'default',
}: DateDdMmYyyyInputProps) {
  const [text, setText] = useState(value ? formatDateDdMmYyyy(value) : '');
  const [invalid, setInvalid] = useState(false);
  const pickerRef = useRef<HTMLInputElement | null>(null);
  const suppressNextBlurRef = useRef(false);

  useEffect(() => {
    setText(value ? formatDateDdMmYyyy(value) : '');
    setInvalid(false);
  }, [value]);

  const commit = () => {
    const trimmed = text.trim();
    if (!trimmed) {
      if (allowClear) {
        setInvalid(false);
        if (value) onChange(undefined);
      } else {
        setText(value ? formatDateDdMmYyyy(value) : '');
        setInvalid(false);
      }
      return;
    }
    const parsed = parseDateDdMmYyyy(trimmed);
    if (!parsed) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    setText(formatDateDdMmYyyy(parsed));
    if (parsed !== value) {
      onChange(parsed);
    }
  };

  const openPicker = () => {
    if (disabled || !pickerRef.current) return;
    try {
      if (typeof pickerRef.current.showPicker === 'function') {
        pickerRef.current.showPicker();
      } else {
        pickerRef.current.click();
      }
    } catch {
      pickerRef.current.focus();
    }
  };

  const toneClass = invalid
    ? 'border-rose-500 bg-rose-50 text-rose-900'
    : variant === 'conflict'
    ? 'border-rose-400 bg-rose-50/90 text-rose-900 font-semibold'
    : variant === 'manual'
    ? 'border-amber-400 bg-amber-50/90 text-amber-950 font-semibold'
    : variant === 'actual'
    ? 'border-teal-300/80 bg-teal-50/40 text-teal-950 hover:border-teal-500 focus-within:border-teal-600 focus-within:bg-white'
    : variant === 'auto'
    ? 'border-slate-300 bg-white text-slate-800 hover:border-teal-600 focus-within:border-teal-600 focus-within:ring-1 focus-within:ring-teal-500/40'
    : 'border-slate-300 bg-white text-slate-800 focus-within:border-teal-600';

  return (
    <div
      draggable={false}
      onDragStart={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className={`relative inline-flex items-center rounded border transition-colors ${
        compact ? 'px-1 py-0.5 gap-0.5' : 'px-1.5 py-1 gap-1'
      } ${disabled ? 'bg-slate-100 text-slate-400 border-slate-200' : toneClass} ${className}`}
      title={invalid ? 'Định dạng hợp lệ: dd/mm/yyyy (VD: 25/01/2027)' : title}
    >
      <input
        type="text"
        inputMode="numeric"
        disabled={disabled}
        value={text}
        placeholder={placeholder}
        onChange={(e) => {
          setText(e.target.value);
          if (invalid) setInvalid(false);
        }}
        onFocus={(e) => {
          // Select whole date for quick replacement typing
          e.currentTarget.select();
        }}
        onBlur={() => {
          if (suppressNextBlurRef.current) {
            suppressNextBlurRef.current = false;
            return;
          }
          commit();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            suppressNextBlurRef.current = true;
            commit();
            (e.target as HTMLInputElement).blur();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            suppressNextBlurRef.current = true;
            setText(value ? formatDateDdMmYyyy(value) : '');
            setInvalid(false);
            (e.target as HTMLInputElement).blur();
          }
        }}
        className={`w-full min-w-0 bg-transparent font-mono tracking-tight cursor-text focus:outline-none disabled:cursor-not-allowed ${
          compact ? 'text-[9.5px] leading-tight' : 'text-[11px]'
        }`}
      />
      {!disabled && (
        <button
          type="button"
          tabIndex={-1}
          onClick={openPicker}
          className={`shrink-0 text-teal-700 hover:text-teal-900 ${compact ? 'p-0' : 'p-0.5'}`}
          title="Chọn ngày từ lịch"
        >
          <Calendar className={compact ? 'w-2.5 h-2.5' : 'w-3 h-3'} />
        </button>
      )}
      <input
        ref={pickerRef}
        type="date"
        tabIndex={-1}
        aria-hidden="true"
        disabled={disabled}
        value={value ? value.slice(0, 10) : ''}
        onChange={(e) => {
          const iso = e.target.value || undefined;
          if (!iso && !allowClear) return;
          setInvalid(false);
          setText(iso ? formatDateDdMmYyyy(iso) : '');
          onChange(iso);
        }}
        className="sr-only"
      />
    </div>
  );
}
