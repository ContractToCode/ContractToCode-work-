import { Link } from 'react-router';
import { ROLES, SECTIONS } from '@hub/shared/roles.ts';
import type { Me } from '@hub/shared/types.ts';
import type { IconName } from '../../design/icons.ts';
import { AppFrame } from '../../app/AppFrame.tsx';
import { Avatar } from '../../components/Identity.tsx';
import { Button } from '../../components/Button.tsx';
import { Icon } from '../../components/Icon.tsx';
import { useSignOut } from '../../lib/auth.ts';

/** Phone "More" tab for BDE and Developers (approved design). Only screens that exist are listed. */
export function MorePage({ me }: { me: Me }) {
  const signOut = useSignOut();
  const items: { to: string; title: string; detail: string; icon: IconName }[] = [
    { to: '/calendar', title: 'Calendar', detail: 'Section events, deadlines and holidays', icon: 'event' },
    me.role === 'bde'
      ? { to: '/tasks', title: 'Tasks', detail: 'Your section’s board', icon: 'task_alt' }
      : { to: '/leads', title: 'My clients', detail: 'Projects you’re building', icon: 'business_center' },
    { to: `/sections/${me.section}`, title: 'My section', detail: `${SECTIONS[me.section].short} today`, icon: 'group' },
    { to: '/account', title: 'Your account', detail: 'Password and sign-in', icon: 'person' },
  ];
  return (
    <AppFrame
      me={me}
      title="More"
      tone={me.section}
      hero={
        <div className="flex items-center gap-3">
          <span className="rounded-full bg-surface p-0.5">
            <Avatar name={me.name} section={me.section} size={40} />
          </span>
          <div className="min-w-0">
            <h1 className="truncate text-title-lg">{me.name}</h1>
            <p className="truncate text-label-md">
              {ROLES[me.role].label} · {me.email}
            </p>
          </div>
        </div>
      }
    >
      <ul className="divide-y divide-outline-variant border-y border-outline-variant">
        {items.map((i) => (
          <li key={i.to}>
            <Link to={i.to} className="flex min-h-16 items-center gap-3 py-3 hover:bg-surface-low">
              <Icon name={i.icon} size={24} className="text-on-surface-variant" />
              <span className="flex-1">
                <span className="block text-label-lg">{i.title}</span>
                <span className="block text-label-md text-on-surface-variant">{i.detail}</span>
              </span>
              <Icon name="chevron_right" className="text-on-surface-variant" />
            </Link>
          </li>
        ))}
      </ul>
      <Button variant="secondary" icon="logout" busy={signOut.isPending} onClick={() => signOut.mutate()} className="mt-gutter-lg w-full sm:w-auto">
        Sign out
      </Button>
    </AppFrame>
  );
}
