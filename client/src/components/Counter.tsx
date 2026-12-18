import { useId, useState } from 'react';
import type { MetricDef } from '@hub/shared/updates.ts';
import { Icon } from './Icon.tsx';

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/**
 * A daily number with − / + buttons (screen 3 strip on desktop, screen 9 tiles on phones).
 * The value is also a text box: tap it and type 16 instead of pressing + sixteen times.
 */
export function Counter({
  def,
  value,
  onChange,
}: {
  def: MetricDef;
  value: number;
  onChange: (value: number) => void;
}) {
  const id = useId();
  // While typing, show what's typed; otherwise always the saved value.
  const [typing, setTyping] = useState<string | null>(null);
  const clamp = (n: number) => Math.min(def.max, Math.max(0, Math.round(n / def.step) * def.step));
  const commit = () => {
    if (typing === null) return;
    const n = Number(typing.replace(',', '.'));
    if (typing.trim() !== '' && Number.isFinite(n)) onChange(clamp(n));
    setTyping(null);
  };
  const step = (dir: 1 | -1) => onChange(clamp(value + dir * def.step));
  const btn =
    'flex size-9 shrink-0 items-center justify-center rounded-sm border border-field bg-surface text-on-surface hover:bg-surface-mid disabled:opacity-40 lg:size-8';
  return (
    <div className="grid grid-cols-[auto_1fr_auto] items-center gap-x-2 gap-y-2 rounded-base border border-outline-variant bg-surface-low p-3 lg:grid-cols-[1fr_auto_auto] lg:gap-y-0 lg:rounded-none lg:border-0 lg:border-l lg:p-0 lg:pl-gutter-md lg:first:border-l-0 lg:first:pl-0">
      <label htmlFor={id} className="col-span-3 text-label-md text-on-surface-variant lg:col-span-1">
        {def.label}
      </label>
      <button
        type="button"
        className={[btn, 'lg:col-start-2 lg:row-span-2 lg:row-start-1'].join(' ')}
        onClick={() => step(-1)}
        disabled={value <= 0}
        aria-label={`One less: ${def.label}`}
      >
        <Icon name="remove" size={18} />
      </button>
      <input
        id={id}
        inputMode={def.step < 1 ? 'decimal' : 'numeric'}
        autoComplete="off"
        name={`metric-${def.key}`}
        value={typing ?? fmt(value)}
        onChange={(e) => setTyping(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            setTyping(null);
            step(e.key === 'ArrowUp' ? 1 : -1);
          }
        }}
        onFocus={(e) => e.target.select()}
        className="w-full min-w-0 rounded-sm border border-transparent bg-transparent text-center text-headline-md tabular hover:border-field focus:border-primary lg:col-start-1 lg:row-start-2 lg:w-24 lg:text-left"
      />
      <button
        type="button"
        className={[btn, 'lg:col-start-3 lg:row-span-2 lg:row-start-1'].join(' ')}
        onClick={() => step(1)}
        disabled={value >= def.max}
        aria-label={`One more: ${def.label}`}
      >
        <Icon name="add" size={18} />
      </button>
    </div>
  );
}
