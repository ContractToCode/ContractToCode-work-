import { useId, useState } from 'react';
import { ROLES, sectionOf, type RoleId } from '@hub/shared/roles.ts';
import type { Person, TempPasswordResult } from '@hub/shared/types.ts';
import { ApiError } from '../../lib/api.ts';
import { istDateTime } from '../../lib/format.ts';
import { Modal } from '../../components/Modal.tsx';
import { Field } from '../../components/Field.tsx';
import { Button } from '../../components/Button.tsx';
import { Banner } from '../../components/Feedback.tsx';
import { Icon } from '../../components/Icon.tsx';
import { SectionDot } from '../../components/Identity.tsx';
import { useAddPerson, usePersonAction, useUpdatePerson } from './api.ts';

const firstName = (name: string) => name.split(/\s+/)[0] ?? name;

/** Role picker: one radio per role the signed-in founder may assign. */
function RolePicker({
  roles,
  value,
  onChange,
  error,
}: {
  roles: RoleId[];
  value: RoleId | null;
  onChange: (r: RoleId) => void;
  error?: string | undefined;
}) {
  const name = useId();
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-label-lg text-on-surface">Role</legend>
      <div className="grid grid-cols-2 gap-2">
        {roles.map((r) => (
          <label
            key={r}
            className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-sm border border-field px-3 py-2 text-label-lg hover:bg-surface-low has-checked:border-primary has-checked:bg-surface-mid has-focus-visible:outline-2 has-focus-visible:outline-primary"
          >
            <input
              type="radio"
              name={name}
              value={r}
              checked={value === r}
              onChange={() => onChange(r)}
              className="sr-only"
            />
            <SectionDot section={sectionOf(r)} />
            {ROLES[r].label}
          </label>
        ))}
      </div>
      {error ? <p className="text-label-md text-on-blocker-tint">{error}</p> : null}
    </fieldset>
  );
}

/** The one-time temporary password with a Copy button. */
export function TempPasswordPanel({
  name,
  result,
  onDone,
}: {
  name: string;
  result: Pick<TempPasswordResult, 'tempPassword' | 'expiresAt'>;
  onDone: () => void;
}) {
  const [copied, setCopied] = useState<'idle' | 'done' | 'failed'>('idle');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(result.tempPassword);
      setCopied('done');
    } catch {
      setCopied('failed');
    }
  };
  return (
    <div className="flex flex-col gap-gutter-md">
      <p className="text-body-md text-on-surface-variant">
        Give this to {firstName(name)} in person or on a call. You won’t be able to see it again.
      </p>
      <div className="flex items-stretch gap-2">
        <output
          aria-label="Temporary password"
          className="flex flex-1 items-center rounded-sm border border-field bg-surface-low px-3 py-2.5 font-mono text-title-md tracking-wider text-on-surface select-all"
        >
          {result.tempPassword}
        </output>
        <Button
          variant="secondary"
          icon={copied === 'done' ? 'check' : 'content_copy'}
          onClick={copy}
          aria-live="polite"
        >
          {copied === 'done' ? 'Copied' : 'Copy'}
        </Button>
      </div>
      {copied === 'failed' ? (
        <p className="text-label-md text-on-blocker-tint">
          Couldn’t copy. Select the password and copy it by hand.
        </p>
      ) : null}
      <ul className="flex flex-col gap-1.5 text-label-md text-on-surface-variant">
        <li className="flex gap-2">
          <Icon name="schedule" size={16} />
          Works until {istDateTime(result.expiresAt)} (48 hours).
        </li>
        <li className="flex gap-2">
          <Icon name="key" size={16} />
          {firstName(name)} chooses their own password at first sign-in.
        </li>
      </ul>
      <Button onClick={onDone} className="mt-2 w-full">
        Done
      </Button>
    </div>
  );
}

export function AddPersonDialog({
  open,
  onClose,
  roles,
}: {
  open: boolean;
  onClose: () => void;
  roles: RoleId[];
}) {
  const add = useAddPerson();
  const [v, setV] = useState<{ name: string; email: string; role: RoleId | null }>({
    name: '',
    email: '',
    role: null,
  });
  const [missing, setMissing] = useState<Record<string, string>>({});
  const close = () => {
    onClose();
    add.reset();
    setMissing({});
    setV({ name: '', email: '', role: null });
  };
  const err = add.error instanceof ApiError ? add.error : null;
  const fieldError = (k: 'name' | 'email' | 'role') => missing[k] ?? err?.fields[k];
  // A field's message goes away as soon as the person changes that field.
  const edit = <K extends 'name' | 'email' | 'role'>(k: K, value: (typeof v)[K]) => {
    setV((s) => ({ ...s, [k]: value }));
    if (missing[k]) setMissing(({ [k]: _, ...rest }) => rest);
    if (err?.fields[k]) add.reset();
  };
  const done = add.data;
  return (
    <Modal
      open={open}
      onClose={close}
      title={done ? `${firstName(done.person.name)}’s temporary password` : 'Add person'}
      dismissable={!done}
    >
      {done ? (
        <TempPasswordPanel name={done.person.name} result={done} onDone={close} />
      ) : (
        <form
          noValidate
          className="flex flex-col gap-gutter-md"
          onSubmit={(e) => {
            e.preventDefault();
            const m: Record<string, string> = {};
            if (!v.name.trim()) m.name = 'Enter their full name.';
            if (!/^\S+@\S+\.\S+$/.test(v.email.trim()))
              m.email = 'Enter a work email like name@contracttocode.in.';
            if (!v.role) m.role = 'Choose a role.';
            setMissing(m);
            if (Object.keys(m).length || !v.role) {
              const form = e.currentTarget;
              requestAnimationFrame(() =>
                (
                  form.querySelector<HTMLElement>('input[aria-invalid="true"]') ??
                  form.querySelector<HTMLElement>('input[type="radio"]')
                )?.focus(),
              );
              return;
            }
            add.mutate({ name: v.name, email: v.email, role: v.role });
          }}
        >
          {err && !Object.keys(err.fields).length ? <Banner tone="error">{err.message}</Banner> : null}
          <Field
            label="Full name"
            autoComplete="off"
            autoFocus
            value={v.name}
            onChange={(e) => edit('name', e.target.value)}
            error={fieldError('name')}
          />
          <Field
            label="Work email"
            type="email"
            inputMode="email"
            autoComplete="off"
            value={v.email}
            onChange={(e) => edit('email', e.target.value)}
            error={fieldError('email')}
          />
          <RolePicker
            roles={roles}
            value={v.role}
            onChange={(role) => edit('role', role)}
            error={fieldError('role')}
          />
          <Button type="submit" busy={add.isPending} className="mt-2 w-full" icon="person_add">
            Add person
          </Button>
        </form>
      )}
    </Modal>
  );
}

export function ChangeRoleDialog({
  person,
  roles,
  onClose,
}: {
  person: Person | null;
  roles: RoleId[];
  onClose: () => void;
}) {
  const update = useUpdatePerson();
  const [role, setRole] = useState<RoleId | null>(null);
  const current = role ?? person?.role ?? null;
  const close = () => {
    onClose();
    update.reset();
    setRole(null);
  };
  return (
    <Modal
      open={person !== null}
      onClose={close}
      title={person ? `Change ${firstName(person.name)}’s role` : ''}
    >
      {person ? (
        <form
          className="flex flex-col gap-gutter-md"
          onSubmit={(e) => {
            e.preventDefault();
            if (current && current !== person.role)
              update.mutate({ id: person.id, role: current }, { onSuccess: close });
          }}
        >
          {update.error ? <Banner tone="error">{update.error.message}</Banner> : null}
          <RolePicker roles={roles} value={current} onChange={setRole} />
          <p className="text-label-md text-on-surface-variant">
            The change applies straight away. Their screens update without signing out.
          </p>
          <Button
            type="submit"
            busy={update.isPending}
            disabled={!current || current === person.role}
            className="w-full"
          >
            Save role
          </Button>
        </form>
      ) : null}
    </Modal>
  );
}

type ConfirmKind = 'reset-password' | 'deactivate' | 'reactivate';
const copy: Record<
  ConfirmKind,
  { title: (n: string) => string; body: string; button: string; tone: 'primary' | 'danger' }
> = {
  'reset-password': {
    title: (n) => `Reset ${n}’s password?`,
    body: 'They’re signed out on every device and get a new temporary password, valid for 48 hours.',
    button: 'Reset password',
    tone: 'primary',
  },
  deactivate: {
    title: (n) => `Deactivate ${n}?`,
    body: 'They’re signed out right away and can’t sign in, chat or join calls. Their updates and history stay.',
    button: 'Deactivate',
    tone: 'danger',
  },
  reactivate: {
    title: (n) => `Reactivate ${n}?`,
    body: 'They get a new temporary password, valid for 48 hours, and choose their own at first sign-in.',
    button: 'Reactivate',
    tone: 'primary',
  },
};

export function ConfirmPersonAction({
  target,
  onClose,
}: {
  target: { person: Person; kind: ConfirmKind } | null;
  onClose: () => void;
}) {
  const action = usePersonAction();
  const close = () => {
    onClose();
    action.reset();
  };
  const c = target ? copy[target.kind] : null;
  const temp =
    action.data?.tempPassword && action.data.expiresAt
      ? { tempPassword: action.data.tempPassword, expiresAt: action.data.expiresAt }
      : null;
  return (
    <Modal
      open={target !== null}
      onClose={close}
      dismissable={!temp}
      title={
        target && c
          ? temp
            ? `${firstName(target.person.name)}’s temporary password`
            : c.title(target.person.name)
          : ''
      }
    >
      {target && c ? (
        temp ? (
          <TempPasswordPanel name={target.person.name} result={temp} onDone={close} />
        ) : (
          <div className="flex flex-col gap-gutter-md">
            {action.error ? <Banner tone="error">{action.error.message}</Banner> : null}
            <p className="text-body-md text-on-surface-variant">{c.body}</p>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="secondary" onClick={close}>
                Cancel
              </Button>
              <Button
                variant={c.tone}
                busy={action.isPending}
                onClick={() =>
                  action.mutate(
                    { id: target.person.id, action: target.kind },
                    { onSuccess: (res) => (res.tempPassword ? undefined : close()) },
                  )
                }
              >
                {c.button}
              </Button>
            </div>
          </div>
        )
      ) : null}
    </Modal>
  );
}
