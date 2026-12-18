import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import type { Me } from '@hub/shared/types.ts';
import { PASSWORD_MIN } from '@hub/shared/constants.ts';
import { ApiError, api } from '../../lib/api.ts';
import { useSetMe, useSignOut } from '../../lib/auth.ts';
import { Field, inputClass } from '../../components/Field.tsx';
import { Button } from '../../components/Button.tsx';
import { Banner } from '../../components/Feedback.tsx';
import { AuthHeading, AuthLayout } from './AuthLayout.tsx';
import { startInField } from '../../lib/hooks.ts';

/** Shown right after signing in with a temporary password. Nothing else works until this is done. */
export function SetPasswordPage({ me }: { me: Me }) {
  const setMe = useSetMe();
  const navigate = useNavigate();
  const signOut = useSignOut();
  const [v, setV] = useState({ password: '', confirm: '' });
  const submit = useMutation({
    mutationFn: () => api<{ me: Me }>('/auth/set-password', { method: 'POST', body: v }),
    onSuccess: ({ me: next }) => {
      setMe(next);
      navigate('/', { replace: true });
    },
  });
  const err = submit.error instanceof ApiError ? submit.error : null;
  return (
    <AuthLayout>
      <form
        noValidate
        className="flex flex-col gap-gutter-lg"
        onSubmit={(e) => {
          e.preventDefault();
          submit.mutate();
        }}
      >
        <AuthHeading
          title="Set your new password"
          subtitle="You signed in with a temporary password. Choose your own to continue."
        />
        {err && !Object.keys(err.fields).length ? <Banner tone="error">{err.message}</Banner> : null}
        <div className="flex flex-col gap-2">
          <span className="text-label-lg text-on-surface">Work email</span>
          <p className={[inputClass, 'bg-surface-low text-on-surface-variant'].join(' ')}>{me.email}</p>
        </div>
        <Field
          label="New password"
          type="password"
          autoComplete="new-password"
          reveal
          autoFocus={startInField()}
          placeholder={`At least ${PASSWORD_MIN} characters`}
          value={v.password}
          onChange={(e) => setV((s) => ({ ...s, password: e.target.value }))}
          error={err?.fields.password}
        />
        <Field
          label="Confirm new password"
          type="password"
          autoComplete="new-password"
          placeholder="Repeat new password"
          value={v.confirm}
          onChange={(e) => setV((s) => ({ ...s, confirm: e.target.value }))}
          error={err?.fields.confirm}
        />
        <Button type="submit" busy={submit.isPending} className="w-full">
          Save password &amp; continue
        </Button>
        <Button variant="text" onClick={() => signOut.mutate()} className="self-start">
          Sign out instead
        </Button>
      </form>
    </AuthLayout>
  );
}
