import { SECTIONS, type SectionId } from '@hub/shared/roles.ts';
import { initials } from '../lib/format.ts';

// Full class strings so Tailwind can see them.
const ring: Record<SectionId, string> = {
  founders: 'ring-founders bg-founders-tint text-on-founders-tint',
  bde: 'ring-bde bg-bde-tint text-on-bde-tint',
  developers: 'ring-developers bg-developers-tint text-on-developers-tint',
};
const badge: Record<SectionId, string> = {
  founders: 'bg-founders text-on-founders',
  bde: 'bg-bde text-on-bde',
  developers: 'bg-developers text-on-developers',
};
const dot: Record<SectionId, string> = {
  founders: 'bg-founders',
  bde: 'bg-bde',
  developers: 'bg-developers',
};
const sizes = {
  32: 'size-8 text-label-md',
  36: 'size-9 text-label-md',
  40: 'size-10 text-label-lg',
} as const;

interface AvatarProps {
  name: string;
  section: SectionId;
  size?: keyof typeof sizes;
  muted?: boolean;
}

/** Initials in a circle with a 2px ring in the person's section colour. */
export function Avatar({ name, section, size = 36, muted = false }: AvatarProps) {
  return (
    <span
      aria-hidden="true"
      className={[
        'inline-flex shrink-0 items-center justify-center rounded-full ring-2 ring-inset select-none',
        sizes[size],
        muted ? 'bg-surface-low text-on-surface-variant ring-outline' : ring[section],
      ].join(' ')}
    >
      {initials(name)}
    </span>
  );
}

export function SectionBadge({ section, label }: { section: SectionId; label?: string }) {
  return (
    <span
      className={[
        'inline-flex items-center rounded-sm px-2.5 py-0.5 text-label-md whitespace-nowrap',
        badge[section],
      ].join(' ')}
    >
      {label ?? SECTIONS[section].short}
    </span>
  );
}

export function SectionDot({ section }: { section: SectionId }) {
  return <span aria-hidden="true" className={['inline-block size-2 rounded-full', dot[section]].join(' ')} />;
}
