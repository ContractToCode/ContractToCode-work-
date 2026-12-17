import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { AnimatePresence, m } from 'motion/react';
import type { IconName } from '../design/icons.ts';
import { Icon } from './Icon.tsx';

export interface MenuItem {
  label: string;
  icon: IconName;
  onSelect: () => void;
  tone?: 'danger';
}

/** Small action menu (button + list). Arrow keys, Escape and outside click supported. */
export function Menu({
  label,
  items,
  icon = 'more_horiz',
}: {
  label: string;
  items: MenuItem[];
  icon?: IconName;
}) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const first = list.current?.querySelector<HTMLButtonElement>('[role="menuitem"]');
    first?.focus();
    const onDown = (e: PointerEvent) => {
      if (!list.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node))
        setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  const close = (focusButton = true) => {
    setOpen(false);
    if (focusButton) btn.current?.focus();
  };
  const onKey = (e: KeyboardEvent) => {
    const els = [...(list.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])];
    const i = els.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      els[(i + (e.key === 'ArrowDown' ? 1 : -1) + els.length) % els.length]?.focus();
    } else if (e.key === 'Tab') {
      close(false);
    }
  };

  return (
    <div className="relative">
      <button
        ref={btn}
        type="button"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex size-10 items-center justify-center rounded-sm text-on-surface-variant transition-colors duration-100 hover:bg-surface-mid hover:text-on-surface"
      >
        <Icon name={icon} size={20} />
      </button>
      <AnimatePresence>
        {open ? (
          <m.div
            ref={list}
            id={id}
            role="menu"
            aria-label={label}
            onKeyDown={onKey}
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 0.15 } }}
            exit={{ opacity: 0, transition: { duration: 0.1 } }}
            className="absolute right-0 z-30 mt-1 min-w-52 rounded-base border border-outline-variant bg-surface p-1 shadow-[0_8px_24px_rgba(21,22,26,0.12)]"
          >
            {items.map((item) => (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                tabIndex={-1}
                onClick={() => {
                  close();
                  item.onSelect();
                }}
                className={[
                  'flex w-full items-center gap-2.5 rounded-sm px-3 py-2.5 text-left text-label-lg hover:bg-surface-mid focus:bg-surface-mid',
                  item.tone === 'danger' ? 'text-on-blocker-tint' : 'text-on-surface',
                ].join(' ')}
              >
                <Icon name={item.icon} size={18} />
                {item.label}
              </button>
            ))}
          </m.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
