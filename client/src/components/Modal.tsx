import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { IconButton } from './Button.tsx';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** Prevent closing by Escape / backdrop (e.g. while showing a one-time password that must be copied). */
  dismissable?: boolean;
  width?: 'sm' | 'md';
}

/**
 * Centered dialog on desktop, bottom sheet on phones. Uses the native <dialog> so focus is trapped,
 * the page behind is inert and Escape works; motion/react handles enter/exit.
 */
export function Modal(props: ModalProps) {
  return <AnimatePresence>{props.open ? <ModalInner key="modal" {...props} /> : null}</AnimatePresence>;
}

function ModalInner({ onClose, title, children, dismissable = true, width = 'sm' }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  // Captured during render, before any autoFocus inside the dialog moves focus.
  const [opener] = useState(() => document.activeElement as HTMLElement | null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    // React's autoFocus fires while the dialog is still closed, so focus the marked field now that it's open.
    dialog?.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    return () => {
      dialog?.close();
      opener?.focus?.();
    };
  }, [opener]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (dismissable) onClose();
      }}
      className="fixed inset-0 m-0 h-full max-h-none w-full max-w-none bg-transparent p-0 backdrop:bg-transparent"
    >
      <m.div
        className="fixed inset-0 bg-founders/60"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1, transition: { duration: 0.2 } }}
        exit={{ opacity: 0, transition: { duration: 0.15 } }}
        onClick={() => dismissable && onClose()}
      />
      <div className="pointer-events-none fixed inset-0 flex items-end justify-center sm:items-center sm:p-gutter-md">
        <m.div
          role="document"
          className={[
            'pointer-events-auto relative w-full overflow-y-auto overscroll-contain bg-surface p-gutter-lg shadow-2xl',
            'max-h-[92dvh] rounded-t-lg pb-[max(var(--spacing-gutter-lg),env(safe-area-inset-bottom))] sm:rounded-lg',
            width === 'sm' ? 'sm:max-w-[448px]' : 'sm:max-w-[560px]',
          ].join(' ')}
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0, transition: { duration: 0.2, ease: [0.2, 0, 0, 1] } }}
          exit={{ opacity: 0, y: 16, transition: { duration: 0.15, ease: [0.3, 0, 1, 1] } }}
        >
          <div className="mb-gutter-md flex items-start justify-between gap-gutter-md">
            <h2 id={titleId} className="pt-1.5 text-title-lg text-on-surface">
              {title}
            </h2>
            {dismissable ? (
              <IconButton icon="close" label="Close" onClick={onClose} className="-mr-2" />
            ) : null}
          </div>
          {children}
        </m.div>
      </div>
    </dialog>
  );
}
