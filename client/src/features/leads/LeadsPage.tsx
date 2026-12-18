import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { canManageLeads } from '@hub/shared/roles.ts';
import { istDate } from '@hub/shared/updates.ts';
import type { LeadSummary, Me } from '@hub/shared/types.ts';
import { LEAD_STALE_DAYS, LEAD_STATUS_LABEL, LEAD_VIEWS, type LeadStatus, type LeadView } from '@hub/shared/work.ts';
import { AppFrame, HeroChip } from '../../app/AppFrame.tsx';
import { Button } from '../../components/Button.tsx';
import { EmptyState, ErrorState, RowSkeleton } from '../../components/Feedback.tsx';
import { Icon } from '../../components/Icon.tsx';
import { Segmented } from '../../components/Segmented.tsx';
import { useMarkSeenOn } from '../updates/api.ts';
import { formatDay } from '../../lib/format.ts';
import { useLeads } from './api.ts';
import { CloseDeal, QuickAddLead } from './dialogs.tsx';
import { followTone, followUp } from './followup.ts';

export const statusText: Record<LeadStatus, string> = {
  talking: 'text-on-surface',
  closed: 'text-on-online-tint',
  building: 'text-on-developers-tint',
  review: 'text-on-bde-tint',
  delivered: 'text-on-online-tint',
  lost: 'text-on-surface-variant',
};

const isView = (v: string | null): v is LeadView => (LEAD_VIEWS as readonly string[]).includes(v ?? '');

function LeadRow({
  lead,
  today,
  manage,
  onClose,
}: {
  lead: LeadSummary;
  today: string;
  manage: boolean;
  onClose: () => void;
}) {
  const stale = lead.status === 'talking' && (lead.openDays ?? 0) >= LEAD_STALE_DAYS;
  const isClient = lead.deal !== null && lead.status !== 'lost';
  const f = followUp(lead.nextFollowUp, today);
  return (
    <li className="grid grid-cols-[1fr_auto] items-start gap-x-gutter-md gap-y-1 py-gutter-md md:grid-cols-[minmax(0,2.2fr)_1fr_1.2fr_auto] md:items-center">
      <div className="min-w-0">
        <Link
          to={`/leads/${lead.id}`}
          className="block min-h-6 truncate py-0.5 text-label-lg text-on-surface underline-offset-2 hover:underline"
          title={lead.company}
        >
          {lead.company}
        </Link>
        <p className="truncate text-label-md text-on-surface-variant">
          {[lead.contact, lead.deal?.developer && isClient ? `Dev: ${lead.deal.developer.name}` : null]
            .filter(Boolean)
            .join(' · ')}
          {lead.phone ? (
            <>
              {lead.contact || (lead.deal?.developer && isClient) ? ' · ' : ''}
              <a href={`tel:${lead.phone.replace(/[\s()-]/g, '')}`} className="inline-block min-h-6 py-0.5 underline-offset-2 hover:underline">
                {lead.phone}
              </a>
            </>
          ) : null}
        </p>
      </div>
      <p className={['text-label-md md:text-label-lg', statusText[lead.status]].join(' ')}>
        {LEAD_STATUS_LABEL[lead.status]}
        {stale ? (
          <span className="mt-0.5 flex items-center gap-1 text-label-md text-on-blocker-tint">
            <Icon name="flag" size={14} />
            Open {lead.openDays} days
          </span>
        ) : null}
      </p>
      <p
        className={[
          'col-start-1 text-label-md md:col-start-auto',
          isClient ? 'text-on-surface-variant' : followTone[f.tone],
        ].join(' ')}
      >
        {isClient ? (
          <>Delivery {formatDay(lead.deal!.deliveryDate, 'dayMonth')}</>
        ) : (
          <>
            <span className="md:hidden">Follow up: </span>
            {f.label}
          </>
        )}
      </p>
      <div className="col-start-2 row-span-3 row-start-1 flex items-center md:col-start-auto md:row-span-1 md:row-start-auto">
        {manage && lead.status === 'talking' ? (
          <Button variant="secondary" size="sm" onClick={onClose} aria-label={`Close deal: ${lead.company}`}>
            Close deal
          </Button>
        ) : (
          <Link
            to={`/leads/${lead.id}`}
            className="inline-flex min-h-9 min-w-11 items-center justify-center px-1 text-label-lg underline-offset-4 hover:underline"
            aria-label={`Open ${lead.company}`}
          >
            Open
          </Link>
        )}
      </div>
    </li>
  );
}

/** Leads & clients (approved design). BDE and founders: every lead. Developers: "My clients" only. */
export function LeadsPage({ me }: { me: Me }) {
  const manage = canManageLeads(me);
  useMarkSeenOn('/leads');
  const [params, setParams] = useSearchParams();
  const view: LeadView = manage ? (isView(params.get('view')) ? (params.get('view') as LeadView) : 'open') : 'clients';
  const setView = (v: LeadView) => setParams(v === 'open' ? {} : { view: v }, { replace: true });
  const q = useLeads(view);
  const [adding, setAdding] = useState(false);
  const [closing, setClosing] = useState<LeadSummary | null>(null);
  const c = q.data?.counts;
  const today = istDate();
  const rows = q.data?.leads ?? [];

  const empty: Record<LeadView, { title: string; text: string }> = {
    open: { title: 'No open leads', text: 'Add the next company you talk to. It takes a few seconds on a phone.' },
    followup: { title: 'Nothing to follow up today', text: 'Leads with a follow-up due today or earlier show here.' },
    clients: manage
      ? { title: 'No clients yet', text: 'Close a deal and it moves here.' }
      : { title: 'No clients yet', text: 'When a founder or BDE makes you the developer on a deal, it shows here.' },
    lost: { title: 'No lost leads', text: 'Leads marked as lost stay here, in case they come back.' },
  };

  return (
    <AppFrame
      me={me}
      title={manage ? 'Leads & clients' : 'My clients'}
      tone={me.section}
      hero={
        <>
          <div className="flex flex-col gap-3">
            {c && manage ? (
              <div>
                <HeroChip tone={me.section}>
                  {c.open} open{c.stale ? `, ${c.stale} ${c.stale === 1 ? 'needs' : 'need'} a push` : ''}
                </HeroChip>
              </div>
            ) : null}
            <h1 className="text-display-sm lg:text-display-lg">{manage ? 'Leads & clients' : 'My clients'}</h1>
          </div>
          {manage ? (
            <Button variant="on-dark" icon="add" onClick={() => setAdding(true)} className="w-full sm:w-auto">
              Add lead
            </Button>
          ) : null}
        </>
      }
    >
      {manage ? (
        <div className="mb-gutter-md overflow-x-auto">
          <Segmented
            label="Show"
            value={view}
            onChange={setView}
            options={[
              { value: 'open', label: c ? `Open (${c.open})` : 'Open' },
              { value: 'followup', label: c ? `Follow up (${c.followup})` : 'Follow up' },
              { value: 'clients', label: c ? `Clients (${c.clients})` : 'Clients' },
              { value: 'lost', label: c ? `Lost (${c.lost})` : 'Lost' },
            ]}
          />
        </div>
      ) : null}
      {q.isError ? (
        <ErrorState message={q.error.message} onRetry={() => void q.refetch()} />
      ) : !q.data ? (
        <RowSkeleton rows={5} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon="contacts"
          title={empty[view].title}
          action={
            manage && view === 'open' ? (
              <Button icon="add" onClick={() => setAdding(true)}>
                Add lead
              </Button>
            ) : undefined
          }
        >
          {empty[view].text}
        </EmptyState>
      ) : (
        <div aria-busy={q.isFetching}>
          <div className="hidden grid-cols-[minmax(0,2.2fr)_1fr_1.2fr_auto] gap-gutter-md border-b border-outline-variant pb-3 text-label-md text-on-surface-variant md:grid">
            <span>{view === 'clients' ? 'Client' : 'Lead'}</span>
            <span>Status</span>
            <span>{view === 'clients' ? 'Delivery' : 'Next follow-up'}</span>
            <span className="w-24" />
          </div>
          <ul className="divide-y divide-outline-variant border-b border-outline-variant">
            {rows.map((l) => (
              <LeadRow key={l.id} lead={l} today={today} manage={manage} onClose={() => setClosing(l)} />
            ))}
          </ul>
        </div>
      )}
      {manage ? (
        <>
          <QuickAddLead open={adding} onClose={() => setAdding(false)} />
          <CloseDeal lead={closing} onClose={() => setClosing(null)} />
        </>
      ) : null}
    </AppFrame>
  );
}
