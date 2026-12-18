import { Link, NavLink, useSearchParams } from 'react-router';
import { ACTIVE_SECTION_IDS, SECTIONS, isFounderLevel, type SectionId } from '@hub/shared/roles.ts';
import type { Me, SectionView } from '@hub/shared/types.ts';
import { istDate, isIsoDate } from '@hub/shared/updates.ts';
import { AppFrame, HeroChip } from '../../app/AppFrame.tsx';
import { Avatar } from '../../components/Identity.tsx';
import { ErrorState, RowSkeleton } from '../../components/Feedback.tsx';
import { formatDay, istTime } from '../../lib/format.ts';
import { useSection } from '../updates/api.ts';
import { useChannels } from '../chat/api.ts';
import { useActiveCalls } from '../calls/api.ts';
import { toCallChannel, useInCall, useOpenCall } from '../calls/parts.tsx';

const title = (s: SectionId) => (s === 'bde' ? 'Business Development (BDE)' : SECTIONS[s].label);

const stateText: Record<SectionView['members'][number]['state'], { text: string; tone: string }> = {
  posted: { text: 'Posted', tone: 'text-on-online-tint' },
  blocker: { text: 'Blocker', tone: 'text-on-blocker-tint' },
  none: { text: 'Not posted yet', tone: 'text-on-surface-variant' },
};

/** Screen 4: the section's chat and call, one tap away. */
function SectionActions({ section }: { section: SectionId }) {
  const channel = useChannels().data?.channels.find((c) => c.kind === 'section' && c.section === section);
  const calls = useActiveCalls().data;
  const open = useOpenCall();
  const inThis = useInCall(channel?.id);
  if (!channel) return null;
  const live = calls?.calls.some((c) => c.channelId === channel.id);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Link
        to={`/chat/${channel.id}`}
        className="inline-flex min-h-11 items-center rounded-base bg-surface px-4 text-label-lg text-on-surface hover:bg-surface-mid"
      >
        Open #{channel.name} chat
      </Link>
      {calls?.enabled ? (
        <button
          type="button"
          onClick={() => open(toCallChannel(channel))}
          className="inline-flex min-h-11 items-center rounded-base border border-current px-4 text-label-lg hover:bg-white/20"
        >
          {inThis ? 'Return to section call' : live ? 'Join section call' : 'Start section call'}
        </button>
      ) : null}
    </div>
  );
}

/** Screen 4: one section's day. Team members see their own section; founders can switch between all of them. */
export function SectionPage({ me, section }: { me: Me; section: SectionId }) {
  // Links from chat ("About Ananya’s update · Fri 18 Dec") open the day they're about.
  const [params] = useSearchParams();
  const asked = params.get('date');
  const past = isIsoDate(asked) && asked !== istDate() ? asked : null;
  const q = useSection(section, past);
  const founder = isFounderLevel(me.role);
  const v = q.data;
  return (
    <AppFrame
      me={me}
      title={SECTIONS[section].label}
      tone={section}
      heroSize="roomy"
      hero={
        <>
          <div className="flex min-w-0 flex-col gap-3">
            {founder ? (
              <nav aria-label="Sections" className="flex flex-wrap gap-2">
                {ACTIVE_SECTION_IDS.map((s) => (
                  <NavLink
                    key={s}
                    to={`/sections/${s}`}
                    className={({ isActive }) =>
                      [
                        'inline-flex min-h-8 items-center rounded-sm px-2.5 text-label-md',
                        isActive
                          ? 'bg-surface text-on-surface'
                          : section === 'bde'
                            ? 'bg-black/10 hover:bg-black/15'
                            : 'bg-white/15 hover:bg-white/25',
                      ].join(' ')
                    }
                  >
                    {SECTIONS[s].short}
                  </NavLink>
                ))}
              </nav>
            ) : (
              <div>
                <HeroChip tone={section}>Your section</HeroChip>
              </div>
            )}
            <h1 className="text-display-sm lg:text-display-lg">{title(section)}</h1>
          </div>
          <SectionActions section={section} />
        </>
      }
    >
      {q.isError ? (
        <ErrorState message={q.error.message} onRetry={() => void q.refetch()} />
      ) : !v ? (
        <RowSkeleton rows={4} />
      ) : (
        <div className="grid grid-cols-1 gap-gutter-xl lg:grid-cols-12">
          <section aria-labelledby="sec-updates" className="lg:col-span-7">
            <h2 id="sec-updates" className="border-b border-outline-variant pb-3 text-title-lg">
              {past ? `Section updates, ${formatDay(past)}` : 'Today’s section updates'}
            </h2>
            {past ? (
              <p className="border-b border-outline-variant py-3 text-body-md">
                <Link
                  to={`/sections/${section}`}
                  className="inline-flex min-h-6 items-center underline underline-offset-4"
                >
                  See today’s updates
                </Link>
              </p>
            ) : null}
            {v.updates.length === 0 ? (
              <p className="border-b border-outline-variant py-gutter-md text-body-md text-on-surface-variant">
                {past ? 'No updates were posted that day.' : 'No updates yet today.'}{' '}
                {me.section === section && !past ? (
                  <Link to="/my-day" className="text-on-surface underline underline-offset-4">
                    Post yours
                  </Link>
                ) : null}
              </p>
            ) : (
              <ul className="divide-y divide-outline-variant border-b border-outline-variant">
                {v.updates.map((u) => (
                  <li key={u.id} className="flex gap-3 py-gutter-md">
                    <Avatar name={u.person.name} section={u.person.section} size={40} />
                    <div className="min-w-0">
                      <p className="text-label-lg">
                        {u.person.name} · <span className="tabular">{istTime(u.postedAt)} IST</span>
                      </p>
                      <p className="text-body-lg break-words whitespace-pre-wrap">{u.done}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section
            aria-labelledby="sec-members"
            className="lg:col-span-5 lg:border-l lg:border-outline-variant lg:pl-gutter-xl"
          >
            <h2 id="sec-members" className="border-b border-outline-variant pb-3 text-title-lg">
              Section members ({v.members.length})
            </h2>
            {v.members.length === 0 ? (
              <p className="py-gutter-md text-body-md text-on-surface-variant">
                Nobody is in this section yet.
              </p>
            ) : (
              <ul className="divide-y divide-outline-variant border-b border-outline-variant">
                {v.members.map((m) => (
                  <li key={m.person.id} className="flex items-center gap-3 py-3">
                    <span className="relative">
                      <Avatar name={m.person.name} section={m.person.section} size={40} />
                      {m.online ? (
                        <span className="absolute -right-0.5 -bottom-0.5 size-3 rounded-full border-2 border-surface bg-online" />
                      ) : null}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-label-lg">
                      {m.person.name}
                      {m.online ? <span className="sr-only"> (online)</span> : null}
                    </span>
                    <span className={['text-label-md', stateText[m.state].tone].join(' ')}>
                      {stateText[m.state].text}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </AppFrame>
  );
}
