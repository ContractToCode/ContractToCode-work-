import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import type { Me } from '@hub/shared/types.ts';
import { PASSWORD_MIN } from '@hub/shared/constants.ts';
import { ApiError, api } from '../../lib/api.ts';
import { useSetMe, useSetupStatus } from '../../lib/auth.ts';
import { Field } from '../../components/Field.tsx';
import { Button } from '../../components/Button.tsx';
import { Segmented } from '../../components/Segmented.tsx';
import { Banner, RowSkeleton } from '../../components/Feedback.tsx';
import { AuthHeading, AuthLayout } from './AuthLayout.tsx';
import { startInField } from '../../lib/hooks.ts';

type Mode = 'signin' | 'first';
const MODES = [
  { value: 'signin', label: 'Sign in' },
  { value: 'first', label: 'First-time setup' },
] as const;

function useAuthSubmit(path: string) {
  const setMe = useSetMe();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: (body: Record<string, string>) => api<{ me: Me }>(path, { method: 'POST', body }),
    onSuccess: ({ me }) => {
      setMe(me);
      navigate(me.mustChangePassword ? '/set-password' : '/', { replace: true });
    },
  });
}

function errs(err: unknown): { fields: Record<string, string>; message: string | null } {
  if (err instanceof ApiError)
    return { fields: err.fields, message: Object.keys(err.fields).length ? null : err.message };
  return { fields: {}, message: err ? 'Something went wrong. Try again.' : null };
}

export function LoginPage() {
  const status = useSetupStatus();
  const [mode, setMode] = useState<Mode>('signin');

  if (status.isPending) {
    return (
      <AuthLayout>
        <RowSkeleton rows={3} />
      </AuthLayout>
    );
  }
  if (status.data?.needsSetup) return <SetupForm enabled={status.data.setupEnabled} />;

  return (
    <AuthLayout>
      <Segmented
        label="How are you signing in?"
        value={mode}
        options={MODES}
        onChange={setMode}
        className="mb-gutter-lg"
      />
      <div role="tabpanel">{mode === 'signin' ? <SignInForm /> : <FirstTimeForm />}</div>
    </AuthLayout>
  );
}

function SignInForm() {
  const submit = useAuthSubmit('/auth/login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { fields, message } = errs(submit.error);
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    submit.mutate({ email, password });
  };
  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-gutter-lg">
      <AuthHeading title="Sign in" subtitle="Use your ContractToCode work email and password." />
      {message ? <Banner tone="error">{message}</Banner> : null}
      <Field
        label="Work email"
        type="email"
        autoComplete="username"
        inputMode="email"
        required
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        error={fields.email}
        autoFocus={startInField()}
      />
      <Field
        label="Password"
        type="password"
        autoComplete="current-password"
        required
        reveal
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        error={fields.password}
      />
      <Button type="submit" busy={submit.isPending} className="w-full">
        Sign in to Team Hub
      </Button>
      <p className="text-label-md text-on-surface-variant">
        Forgot your password? Ask a founder to reset it.
      </p>
    </form>
  );
}

function FirstTimeForm() {
  const submit = useAuthSubmit('/auth/first-login');
  const [v, setV] = useState({ email: '', tempPassword: '', password: '', confirm: '' });
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) =>
    setV((s) => ({ ...s, [k]: e.target.value }));
  const { fields, message } = errs(submit.error);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit.mutate(v);
      }}
      noValidate
      className="flex flex-col gap-gutter-lg"
    >
      <AuthHeading
        title="Set your new password"
        subtitle="First time here? Replace the temporary password a founder gave you."
      />
      {message ? <Banner tone="error">{message}</Banner> : null}
      <Field
        label="Work email"
        type="email"
        autoComplete="username"
        inputMode="email"
        value={v.email}
        onChange={set('email')}
        error={fields.email}
        autoFocus={startInField()}
      />
      <Field
        label="Temporary password"
        type="password"
        autoComplete="one-time-code"
        reveal
        value={v.tempPassword}
        onChange={set('tempPassword')}
        error={fields.tempPassword}
      />
      <Field
        label="New password"
        type="password"
        autoComplete="new-password"
        reveal
        placeholder={`At least ${PASSWORD_MIN} characters`}
        value={v.password}
        onChange={set('password')}
        error={fields.password}
      />
      <Field
        label="Confirm new password"
        type="password"
        autoComplete="new-password"
        placeholder="Repeat new password"
        value={v.confirm}
        onChange={set('confirm')}
        error={fields.confirm}
      />
      <Button type="submit" busy={submit.isPending} className="w-full">
        Save password &amp; continue
      </Button>
    </form>
  );
}

function SetupForm({ enabled }: { enabled: boolean }) {
  const submit = useAuthSubmit('/auth/setup');
  const [v, setV] = useState({ setupToken: '', name: '', email: '', password: '', confirm: '' });
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) =>
    setV((s) => ({ ...s, [k]: e.target.value }));
  const { fields, message } = errs(submit.error);
  return (
    <AuthLayout>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit.mutate(v);
        }}
        noValidate
        className="flex flex-col gap-gutter-lg"
      >
        <AuthHeading
          title="Set up Team Hub"
          subtitle="Create the first Founder account. This can only be done once."
        />
        {!enabled ? (
          <Banner tone="info">
            Setup is switched off on this server. Add a SETUP_TOKEN to the server settings to continue.
          </Banner>
        ) : null}
        {message ? <Banner tone="error">{message}</Banner> : null}
        <Field
          label="Setup code"
          type="password"
          autoComplete="off"
          reveal
          value={v.setupToken}
          onChange={set('setupToken')}
          error={fields.setupToken}
          hint="The one-time code from the server settings."
          disabled={!enabled}
          autoFocus={startInField()}
        />
        <Field
          label="Your full name"
          autoComplete="name"
          value={v.name}
          onChange={set('name')}
          error={fields.name}
          disabled={!enabled}
        />
        <Field
          label="Work email"
          type="email"
          autoComplete="username"
          inputMode="email"
          value={v.email}
          onChange={set('email')}
          error={fields.email}
          disabled={!enabled}
        />
        <Field
          label="Password"
          type="password"
          autoComplete="new-password"
          reveal
          placeholder={`At least ${PASSWORD_MIN} characters`}
          value={v.password}
          onChange={set('password')}
          error={fields.password}
          disabled={!enabled}
        />
        <Field
          label="Confirm password"
          type="password"
          autoComplete="new-password"
          value={v.confirm}
          onChange={set('confirm')}
          error={fields.confirm}
          disabled={!enabled}
        />
        <Button type="submit" busy={submit.isPending} disabled={!enabled} className="w-full">
          Create Founder account
        </Button>
      </form>
    </AuthLayout>
  );
}
