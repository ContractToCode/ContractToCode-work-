import { useRef, type KeyboardEvent } from 'react';

interface SegmentedProps<T extends string> {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  tone?: 'light' | 'dark';
  className?: string;
}

/** Tabs-style switch from the screens (login, call layout, calendar view). Arrow keys move between options. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  tone = 'light',
  className,
}: SegmentedProps<T>) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: KeyboardEvent, i: number) => {
    const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    const next = (i + dir + options.length) % options.length;
    onChange(options[next]!.value);
    refs.current[next]?.focus();
  };
  return (
    <div
      role="tablist"
      aria-label={label}
      className={[
        'inline-flex gap-1 rounded-base border p-1',
        tone === 'light' ? 'border-outline-variant bg-surface-low' : 'border-white/15 bg-white/5',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {options.map((o, i) => {
        const selected = o.value === value;
        return (
          <button
            key={o.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="tab"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => onKey(e, i)}
            className={[
              'min-h-9 shrink-0 rounded-sm px-3 py-1.5 text-label-lg whitespace-nowrap transition-colors duration-100 sm:px-4',
              selected
                ? 'bg-surface text-on-surface shadow-[0_0_0_1px_var(--color-outline-variant)]'
                : tone === 'light'
                  ? 'text-on-surface-variant hover:text-on-surface'
                  : 'text-outline hover:text-on-founders',
            ].join(' ')}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
