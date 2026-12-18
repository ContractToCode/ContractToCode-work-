import { forwardRef, useId, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { Icon } from './Icon.tsx';

interface FieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  label: string;
  error?: string | undefined;
  hint?: ReactNode;
  /** Adds a show/hide toggle for password inputs. */
  reveal?: boolean;
}

export const inputClass =
  'w-full rounded-sm border border-field bg-surface px-3 py-2.5 text-body-lg text-on-surface placeholder:text-on-surface-variant transition-colors duration-100 hover:border-on-surface-variant focus:border-primary focus:outline-1 focus:outline-offset-0 focus:outline-primary disabled:bg-surface-low disabled:text-on-surface-variant aria-invalid:border-blocker';

export const Field = forwardRef<HTMLInputElement, FieldProps>(function Field(
  { label, error, hint, reveal = false, type = 'text', className, ...rest },
  ref,
) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const describedBy =
    [error ? `${id}-err` : null, hint ? `${id}-hint` : null].filter(Boolean).join(' ') || undefined;
  return (
    <div className={['flex flex-col gap-2', className].filter(Boolean).join(' ')}>
      <label htmlFor={id} className="text-label-lg text-on-surface">
        {label}
      </label>
      <div className="relative">
        <input
          ref={ref}
          id={id}
          data-autofocus={rest.autoFocus ? '' : undefined}
          spellCheck={type === 'email' || type === 'password' ? false : undefined}
          autoCapitalize={type === 'email' || type === 'password' ? 'none' : undefined}
          type={reveal && shown ? 'text' : type}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={[inputClass, reveal ? 'pr-12' : ''].join(' ')}
          {...rest}
        />
        {reveal ? (
          <button
            type="button"
            onClick={() => setShown((s) => !s)}
            aria-label={shown ? 'Hide password' : 'Show password'}
            aria-pressed={shown}
            className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-on-surface-variant hover:text-on-surface"
          >
            <Icon name={shown ? 'visibility_off' : 'visibility'} size={20} />
          </button>
        ) : null}
      </div>
      {hint && !error ? (
        <p id={`${id}-hint`} className="text-label-md text-on-surface-variant">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p
          id={`${id}-err`}
          className="flex items-start gap-1.5 text-label-md text-on-blocker-tint"
          role="alert"
        >
          <Icon name="error" size={16} className="mt-px" />
          {error}
        </p>
      ) : null}
    </div>
  );
});

interface TextAreaFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  rows?: number;
  error?: string | undefined;
  /** Blocker fields use the red label from the screens. */
  tone?: 'default' | 'blocker';
  maxLength?: number;
}

export function TextAreaField({
  label,
  value,
  onChange,
  placeholder,
  rows = 3,
  error,
  tone = 'default',
  maxLength,
}: TextAreaFieldProps) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <label
        htmlFor={id}
        className={['text-label-lg', tone === 'blocker' ? 'text-on-blocker-tint' : 'text-on-surface'].join(' ')}
      >
        {label}
      </label>
      <textarea
        id={id}
        rows={rows}
        value={value}
        placeholder={placeholder}
        maxLength={maxLength}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-err` : undefined}
        className={[inputClass, 'min-h-20 resize-y'].join(' ')}
      />
      {error ? (
        <p id={`${id}-err`} role="alert" className="flex items-start gap-1.5 text-label-md text-on-blocker-tint">
          <Icon name="error" size={16} className="mt-px" />
          {error}
        </p>
      ) : null}
    </div>
  );
}
