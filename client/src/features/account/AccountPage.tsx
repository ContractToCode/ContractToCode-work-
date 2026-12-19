import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { SECTIONS, canSeeDashboard } from '@hub/shared/roles.ts';
import type { Me } from '@hub/shared/types.ts';
import { PASSWORD_MIN } from '@hub/shared/constants.ts';
import { AppFrame, HeroChip, roleLabel } from '../../app/AppFrame.tsx';
import { Avatar } from '../../components/Identity.tsx';
import { Field } from '../../components/Field.tsx';
import { Button } from '../../components/Button.tsx';
import { Banner } from '../../components/Feedback.tsx';
import { ApiError, api } from '../../lib/api.ts';
import { useSetMe, useSignOut } from '../../lib/auth.ts';
import { AlertSettings } from '../alerts/AlertSettings.tsx';
import { CallMinutes } from '../calls/Usage.tsx';

const EMPTY = { currentPassword: '', password: '', confirm: '' };

/** Your account. On phones this is the "More" tab for BDEs and Developers. */
export function AccountPage({ me }: { me: Me }) {
  const setMe = useSetMe();
  const signOut = useSignOut();
  const [v, setV] = useState(EMPTY);
  const change = useMutation({
    mutationFn: () => api<{ me: Me }>('/auth/change-password', { method: 'POST', body: v }),
    onSuccess: ({ me: next }) => {
      setMe(next);
      setV(EMPTY);
    },
  });
  const err = change.error instanceof ApiError ? change.error : null;
  const set = (k: keyof typeof EMPTY) => (e: { target: { value: string } }) =>
    setV((s) => ({ ...s, [k]: e.target.value }));
  const tone = me.section;

  return (
    <AppFrame
      me={me}
      title="Your account"
      tone={tone}
      hero={
        <div className="flex flex-col gap-3">
          <div>
            <HeroChip tone={tone}>{SECTIONS[me.section].short}</HeroChip>
          </div>
          <h1 className="text-display-sm lg:text-display-lg">Your account</h1>
        </div>
      }
    >
      <div className="grid grid-cols-1 gap-gutter-xl lg:grid-cols-12">
        <section aria-labelledby="who" className="flex flex-col gap-gutter-md lg:col-span-5">
          <h2 id="who" className="border-b border-outline-variant pb-3 text-title-lg">
            You
          </h2>
          <div className="flex items-center gap-3">
            <Avatar name={me.name} section={me.section} size={40} />
            <div className="flex min-w-0 flex-col">
              <span className="truncate text-label-lg">{me.name}</span>
              <span className="truncate text-label-md text-on-surface-variant">
                {roleLabel(me)} · {me.email}
              </span>
            </div>
          </div>
          <p className="text-body-md text-on-surface-variant">
            To change your name, email or role, ask a founder.
          </p>
          <Button
            variant="secondary"
            icon="logout"
            onClick={() => signOut.mutate()}
            busy={signOut.isPending}
            className="self-start"
          >
            Sign out
          </Button>
          <AlertSettings />
          {canSeeDashboard(me) ? <CallMinutes /> : null}
        </section>

        <section
          aria-labelledby="pw"
          className="flex flex-col gap-gutter-md lg:col-span-7 lg:border-l lg:border-outline-variant lg:pl-gutter-xl"
        >
          <h2 id="pw" className="border-b border-outline-variant pb-3 text-title-lg">
            Change password
          </h2>
          {change.isSuccess ? (
            <Banner tone="success" onDismiss={() => change.reset()}>
              Password changed. Other devices have been signed out.
            </Banner>
          ) : null}
          {err && !Object.keys(err.fields).length ? <Banner tone="error">{err.message}</Banner> : null}
          <form
            noValidate
            className="flex max-w-[448px] flex-col gap-gutter-md"
            onSubmit={(e) => {
              e.preventDefault();
              change.mutate();
            }}
          >
            <input type="email" autoComplete="username" value={me.email} readOnly hidden />
            <Field
              label="Current password"
              type="password"
              autoComplete="current-password"
              reveal
              value={v.currentPassword}
              onChange={set('currentPassword')}
              error={err?.fields.currentPassword}
            />
            <Field
              label="New password"
              type="password"
              autoComplete="new-password"
              reveal
              placeholder={`At least ${PASSWORD_MIN} characters`}
              value={v.password}
              onChange={set('password')}
              error={err?.fields.password}
            />
            <Field
              label="Confirm new password"
              type="password"
              autoComplete="new-password"
              value={v.confirm}
              onChange={set('confirm')}
              error={err?.fields.confirm}
            />
            <Button type="submit" busy={change.isPending} className="self-start">
              Change password
            </Button>
          </form>
        </section>
      </div>
    </AppFrame>
  );
}
