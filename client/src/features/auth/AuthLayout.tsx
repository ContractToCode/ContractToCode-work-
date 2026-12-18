import { useEffect, useRef, type ReactNode } from 'react';
import { ACTIVE_SECTION_IDS, SECTIONS } from '@hub/shared/roles.ts';
import { Icon } from '../../components/Icon.tsx';
import { SectionDot } from '../../components/Identity.tsx';
import { usePageTitle, usePrefersReducedMotion } from '../../lib/hooks.ts';

const chip = {
  founders: 'bg-surface text-on-surface',
  bde: 'bg-bde-tint text-on-bde-tint',
  developers: 'bg-developers-tint text-on-developers-tint',
} as const;

/**
 * Split layout from screen 1: calm dark panel on the left, form on the right.
 * The panel plays the one GSAP entrance moment; the form is usable immediately.
 */
export function AuthLayout({ children }: { children: ReactNode }) {
  const panel = useRef<HTMLElement>(null);
  const reduced = usePrefersReducedMotion();

  useEffect(() => {
    const el = panel.current;
    if (!el || reduced) return;
    let ctx: { revert(): void } | undefined;
    let cancelled = false;
    import('gsap')
      .then(({ gsap }) => {
        if (cancelled) return;
        ctx = gsap.context(() => {
          // fromTo writes the hidden start state inline, so the CSS pre-hide can go.
          gsap.set('[data-enter]', { autoAlpha: 0 });
          el.removeAttribute('data-enter-pending');
          gsap.fromTo(
            '[data-enter]',
            { autoAlpha: 0, y: 14 },
            {
              autoAlpha: 1,
              y: 0,
              duration: 0.5,
              ease: 'power2.out',
              stagger: 0.07,
              clearProps: 'transform,opacity,visibility',
            },
          );
        }, el);
      })
      .catch(() => el.removeAttribute('data-enter-pending'));
    return () => {
      cancelled = true;
      ctx?.revert();
    };
  }, [reduced]);

  return (
    <div className="grid min-h-dvh grid-cols-1 bg-surface lg:grid-cols-12">
      <aside
        ref={panel}
        data-enter-pending={reduced ? undefined : ''}
        className="on-dark flex flex-col justify-between gap-gutter-lg bg-founders p-gutter-xl text-on-founders lg:col-span-5 lg:p-section"
      >
        <div className="flex items-center gap-3" data-enter>
          <span className="flex size-9 items-center justify-center rounded-sm bg-surface text-on-surface">
            <Icon name="hub" size={20} />
          </span>
          <span className="text-title-md">ContractToCode</span>
        </div>
        <div className="flex max-w-md flex-col gap-gutter-lg lg:py-section">
          <p data-enter className="text-display-lg">
            One quiet place for daily updates, tasks, chat, and calls.
          </p>
          <p data-enter className="text-body-lg text-outline">
            The private workspace for the ContractToCode team. Every section has its own colour, so you always
            know where you are.
          </p>
          <ul data-enter className="flex flex-wrap gap-2" aria-label="Sections">
            {ACTIVE_SECTION_IDS.map((s) => (
              <li
                key={s}
                className={[
                  'inline-flex items-center gap-2 rounded-sm px-3 py-1 text-label-md',
                  chip[s],
                ].join(' ')}
              >
                <SectionDot section={s} />
                {SECTIONS[s].short}
              </li>
            ))}
          </ul>
        </div>
        <p data-enter className="text-label-md text-outline">
          Private internal workspace · ContractToCode
        </p>
      </aside>
      <main className="flex items-start justify-center px-gutter-xl py-gutter-xl sm:items-center lg:col-span-7">
        <div className="w-full max-w-[448px]">{children}</div>
      </main>
    </div>
  );
}

export function AuthHeading({ title, subtitle }: { title: string; subtitle: string }) {
  usePageTitle(title);
  return (
    <div className="flex flex-col gap-1">
      <h1 className="text-headline-lg text-on-surface">{title}</h1>
      <p className="text-body-lg text-on-surface-variant">{subtitle}</p>
    </div>
  );
}
