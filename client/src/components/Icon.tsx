import { ICONS, type IconName } from '../design/icons.ts';

interface IconProps {
  name: IconName;
  size?: number;
  className?: string;
  /** Give a label only when the icon is the sole content of a control. */
  label?: string;
}

export function Icon({ name, size = 20, className, label }: IconProps) {
  return (
    <svg
      viewBox="0 -960 960 960"
      width={size}
      height={size}
      fill="currentColor"
      className={['shrink-0', className].filter(Boolean).join(' ')}
      aria-hidden={label ? undefined : true}
      role={label ? 'img' : undefined}
      aria-label={label}
      focusable="false"
    >
      <path d={ICONS[name]} />
    </svg>
  );
}
