import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import type { IconName } from '../design/icons.ts';
import { Icon } from './Icon.tsx';

type Variant =
  | 'primary'
  | 'on-dark'
  | 'secondary'
  | 'secondary-dark'
  | 'danger'
  | 'success'
  | 'text'
  | 'bde'
  | 'developers';
type Size = 'md' | 'sm';

const variants: Record<Variant, string> = {
  primary:
    'bg-primary text-on-primary hover:bg-[#2a2b31] disabled:bg-surface-high disabled:text-on-surface-variant',
  'on-dark': 'bg-surface text-on-surface hover:bg-surface-mid disabled:opacity-60',
  secondary:
    'border border-field bg-surface text-on-surface hover:bg-surface-mid disabled:text-on-surface-variant disabled:border-outline',
  'secondary-dark': 'border border-outline text-on-founders hover:bg-white/10 disabled:opacity-60',
  danger: 'bg-blocker text-on-blocker hover:bg-[#b91c1c] disabled:opacity-60',
  success: 'bg-online text-on-online hover:bg-[#166534] disabled:opacity-60',
  text: 'text-on-surface underline-offset-4 hover:underline disabled:text-on-surface-variant px-0!',
  /** Section-coloured primary (mobile "Post today's update"). Dark text on orange, as in the screens. */
  bde: 'bg-bde text-on-bde hover:bg-[#f2702a] disabled:opacity-60', // lighter on hover keeps dark text readable
  developers: 'bg-developers text-on-developers hover:bg-[#1a3fe0] disabled:opacity-60',
};
const sizes: Record<Size, string> = {
  md: 'min-h-11 px-4 py-2.5 rounded-base',
  sm: 'min-h-9 px-3.5 py-2 rounded-sm',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  icon?: IconName;
  /** Shows a spinner, keeps the width, and blocks double submits. */
  busy?: boolean;
  children: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'primary',
    size = 'md',
    icon,
    busy = false,
    className,
    children,
    disabled,
    type = 'button',
    ...rest
  },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={[
        'relative inline-flex items-center justify-center gap-2 text-label-lg whitespace-nowrap transition-colors duration-100 ease-out',
        variants[variant],
        sizes[size],
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...rest}
    >
      <span className={['inline-flex items-center gap-2', busy ? 'invisible' : ''].join(' ')}>
        {icon ? <Icon name={icon} size={18} /> : null}
        {children}
      </span>
      {busy ? (
        <span className="absolute inset-0 flex items-center justify-center" aria-hidden="true">
          <span className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent" />
        </span>
      ) : null}
    </button>
  );
});

export function IconButton({
  icon,
  label,
  className,
  ...rest
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & { icon: IconName; label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={[
        'inline-flex size-10 items-center justify-center rounded-sm text-on-surface-variant transition-colors duration-100 hover:bg-surface-mid hover:text-on-surface disabled:opacity-50',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...rest}
    >
      <Icon name={icon} size={20} />
    </button>
  );
}
