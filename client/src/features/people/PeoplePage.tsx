import { useState } from 'react';
import { ROLES } from '@hub/shared/roles.ts';
import type { Me, Person } from '@hub/shared/types.ts';
import { AppFrame } from '../../app/AppFrame.tsx';
import { Button } from '../../components/Button.tsx';
import { Avatar, SectionBadge } from '../../components/Identity.tsx';
import { EmptyState, ErrorState, RowSkeleton } from '../../components/Feedback.tsx';
import { Menu, type MenuItem } from '../../components/Menu.tsx';
import { relativeIst, timeLeft } from '../../lib/format.ts';
import { useMediaQuery } from '../../lib/hooks.ts';
import { usePeople } from './api.ts';
import { AddPersonDialog, ChangeRoleDialog, ConfirmPersonAction } from './dialogs.tsx';

type Confirm = { person: Person; kind: 'reset-password' | 'deactivate' | 'reactivate' };

export function PeoplePage({ me }: { me: Me }) {
  const people = usePeople();
  const [adding, setAdding] = useState(false);
  const [roleFor, setRoleFor] = useState<Person | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const list = people.data?.people ?? [];
  const active = list.filter((p) => p.status !== 'deactivated').length;
  const roles = people.data?.assignableRoles ?? [];

  return (
    <AppFrame
      me={me}
      title="People & Roles"
      tone="founders"
      hero={
        <>
          <div className="flex flex-col gap-2">
            <p className="text-label-md text-outline tabular">
              {people.data ? `${active} active ${active === 1 ? 'member' : 'members'}` : 'Team members'}
            </p>
            <h1 className="text-display-sm lg:text-display-lg">People &amp; Roles</h1>
          </div>
          <Button variant="on-dark" icon="person_add" onClick={() => setAdding(true)} disabled={!people.data}>
            Add person
          </Button>
        </>
      }
    >
      {people.isPending ? (
        <RowSkeleton rows={6} />
      ) : people.isError ? (
        <ErrorState message={people.error.message} onRetry={() => void people.refetch()} />
      ) : list.length <= 1 ? (
        <>
          <PeopleTable people={list} me={me} onRole={setRoleFor} onConfirm={setConfirm} />
          <EmptyState
            icon="group"
            title="It’s just you so far"
            action={
              <Button icon="person_add" onClick={() => setAdding(true)}>
                Add person
              </Button>
            }
          >
            Add your co-founder, BDEs and developers. Each person gets a temporary password to share with
            them.
          </EmptyState>
        </>
      ) : (
        <PeopleTable people={list} me={me} onRole={setRoleFor} onConfirm={setConfirm} />
      )}

      <AddPersonDialog open={adding} onClose={() => setAdding(false)} roles={roles} />
      <ChangeRoleDialog person={roleFor} roles={roles} onClose={() => setRoleFor(null)} />
      <ConfirmPersonAction target={confirm} onClose={() => setConfirm(null)} />
    </AppFrame>
  );
}

interface TableProps {
  people: Person[];
  me: Me;
  onRole: (p: Person) => void;
  onConfirm: (c: Confirm) => void;
}

function Status({ person }: { person: Person }) {
  if (person.status === 'deactivated')
    return <span className="text-label-md text-on-surface-variant">Deactivated</span>;
  const [main, mainTone, detail] =
    person.status === 'invited'
      ? [
          'Not signed in yet',
          'text-on-bde-tint',
          person.tempPasswordExpiresAt && timeLeft(person.tempPasswordExpiresAt) !== 'expired'
            ? `Password expires ${timeLeft(person.tempPasswordExpiresAt)}`
            : 'Temporary password expired',
        ]
      : [
          'Active',
          'text-on-online-tint',
          person.lastSeenAt
            ? `Seen ${relativeIst(person.lastSeenAt).replace(/^[TY]/, (c) => c.toLowerCase())}`
            : 'Not seen yet',
        ];
  return (
    <span className="flex flex-wrap gap-x-1.5 md:flex-col">
      <span className={['text-label-md', mainTone].join(' ')}>{main}</span>
      <span className="text-label-md text-on-surface-variant">{detail}</span>
    </span>
  );
}

function Actions({ person, me, onRole, onConfirm }: { person: Person } & Omit<TableProps, 'people'>) {
  const wide = useMediaQuery('(min-width: 640px)');
  if (person.id === me.id) return <span className="text-label-md text-on-surface-variant">You</span>;
  if (!person.canManage)
    return <span className="text-label-md text-on-surface-variant">{ROLES[person.role].label}</span>;
  if (person.status === 'deactivated') {
    return (
      <Button variant="secondary" size="sm" onClick={() => onConfirm({ person, kind: 'reactivate' })}>
        Reactivate
      </Button>
    );
  }
  const items: MenuItem[] = [
    { label: 'Change role', icon: 'manage_accounts', onSelect: () => onRole(person) },
    {
      label: 'Deactivate',
      icon: 'block',
      tone: 'danger',
      onSelect: () => onConfirm({ person, kind: 'deactivate' }),
    },
  ];
  return (
    <div className="flex items-center justify-end gap-1">
      {wide ? (
        <Button variant="text" size="sm" onClick={() => onConfirm({ person, kind: 'reset-password' })}>
          Reset password
        </Button>
      ) : null}
      <Menu
        label={`More actions for ${person.name}`}
        items={
          wide
            ? items
            : [
                {
                  label: 'Reset password',
                  icon: 'key',
                  onSelect: () => onConfirm({ person, kind: 'reset-password' }),
                },
                ...items,
              ]
        }
      />
    </div>
  );
}

function PeopleTable({ people, me, onRole, onConfirm }: TableProps) {
  return (
    <table className="block w-full border-collapse text-left md:table md:table-fixed">
      <caption className="sr-only">Everyone with a Team Hub account</caption>
      <thead className="hidden md:table-header-group">
        <tr className="border-b border-outline-variant text-label-md text-on-surface-variant">
          <th scope="col" className="w-[30%] py-3 pr-4 font-medium">
            Person
          </th>
          <th scope="col" className="w-[14%] py-3 pr-4 font-medium">
            Role
          </th>
          <th scope="col" className="w-[26%] py-3 pr-4 font-medium">
            Email
          </th>
          <th scope="col" className="w-[16%] py-3 pr-4 font-medium">
            Status
          </th>
          <th scope="col" className="w-[14%] py-3 text-right font-medium">
            Actions
          </th>
        </tr>
      </thead>
      <tbody className="block md:table-row-group divide-y divide-outline-variant border-b border-outline-variant">
        {people.map((p) => {
          const muted = p.status === 'deactivated';
          return (
            <tr
              key={p.id}
              className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 py-gutter-md md:table-row md:py-0"
            >
              <td className="min-w-0 md:py-gutter-md md:pr-4">
                <span className="flex min-w-0 items-center gap-3">
                  <Avatar name={p.name} section={p.section} muted={muted} />
                  <span className="flex min-w-0 flex-col">
                    <span
                      className={[
                        'truncate text-label-lg',
                        muted ? 'text-on-surface-variant' : 'text-on-surface',
                      ].join(' ')}
                      title={p.name}
                    >
                      {p.name}
                    </span>
                    <span
                      className="truncate text-label-md text-on-surface-variant md:hidden"
                      title={p.email}
                    >
                      {p.email}
                    </span>
                  </span>
                </span>
              </td>
              <td className="col-start-1 row-start-2 pl-12 md:py-gutter-md md:pr-4 md:pl-0">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <SectionBadge section={p.section} label={ROLES[p.role].label} />
                  <span className="md:hidden">
                    <Status person={p} />
                  </span>
                </span>
              </td>
              <td
                className="hidden truncate text-body-lg text-on-surface-variant md:table-cell md:py-gutter-md md:pr-4"
                title={p.email}
              >
                {p.email}
              </td>
              <td className="hidden md:table-cell md:py-gutter-md md:pr-4">
                <Status person={p} />
              </td>
              <td className="col-start-2 row-span-2 row-start-1 text-right md:py-gutter-md">
                <Actions person={p} me={me} onRole={onRole} onConfirm={onConfirm} />
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
