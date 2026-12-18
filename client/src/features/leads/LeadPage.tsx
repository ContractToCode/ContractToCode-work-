import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { canSeeDealAmounts } from '@hub/shared/roles.ts';
import { istDate } from '@hub/shared/updates.ts';
import type { LeadDetail, Me } from '@hub/shared/types.ts';
import { CLIENT_PATH, LEAD_STATUS_LABEL, rupees, type LeadStatus } from '@hub/shared/work.ts';
import { AppFrame } from '../../app/AppFrame.tsx';
import { Button } from '../../components/Button.tsx';
import { Banner, ErrorState, RowSkeleton } from '../../components/Feedback.tsx';
import { Field, inputClass } from '../../components/Field.tsx';
import { Icon } from '../../components/Icon.tsx';
import { Avatar } from '../../components/Identity.tsx';
import { Modal } from '../../components/Modal.tsx';
import { ApiError } from '../../lib/api.ts';
import { useMarkSeenOn } from '../updates/api.ts';
import { formatDay, relativeIst } from '../../lib/format.ts';
import { useEditLead, useLead, useLeadStatus } from './api.ts';
import { ChangeDeveloper, CloseDeal, FollowUpPicker } from './dialogs.tsx';
import { followTone, followUp } from './followup.ts';

/** When each status was reached, read from the history lines the server writes. */
function reachedOn(lead: LeadDetail): Partial<Record<LeadStatus, string>> {
  const out: Partial<Record<LeadStatus, string>> = {};
  for (const h of [...lead.history].reverse()) {
    let s: LeadStatus | undefined;
    if (h.text === 'added the lead') s = 'talking';
    else if (h.text.startsWith('closed the deal')) s = 'closed';
    else if (h.text === 'marked it as lost') s = 'lost';
    else {
      const label = h.text.replace(/^moved it to /, '');
      s = (Object.keys(LEAD_STATUS_LABEL) as LeadStatus[]).find((k) => LEAD_STATUS_LABEL[k] === label);
    }
    if (s) out[s] = h.at;
  }
  return out;
}

const shortDate = (iso: string) => formatDay(istDate(new Date(iso)), 'dayMonth');

export function LeadPage({ me }: { me: Me }) {
  const { id = '' } = useParams();
  const q = useLead(id);
  useMarkSeenOn('/leads');
  const lead = q.data?.lead;
  const back = (
    <Link to="/leads" className="flex items-center gap-1 text-label-md text-outline hover:text-on-founders">
      <Icon name="arrow_back" size={16} />
      {canSeeDealAmounts(me) ? 'Leads & clients' : 'My clients'}
    </Link>
  );
  return (
    <AppFrame
      me={me}
      title={lead?.company ?? 'Lead'}
      tone="founders"
      hero={
        <div className="flex min-w-0 flex-col gap-3">
          {back}
          <h1 className="truncate text-display-sm lg:text-display-lg">{lead?.company ?? (q.isError ? 'Lead' : '…')}</h1>
          {lead ? (
            <p className="text-label-md text-outline">
              {[lead.contact, lead.phone, lead.owner ? `Added by ${lead.owner.name}` : null].filter(Boolean).join(' · ')}
            </p>
          ) : null}
        </div>
      }
    >
      {q.isError ? (
        <ErrorState message={q.error.message} onRetry={q.error instanceof ApiError && q.error.status === 404 ? undefined : () => void q.refetch()} />
      ) : !lead ? (
        <RowSkeleton rows={6} />
      ) : (
        <LeadBody lead={lead} />
      )}
    </AppFrame>
  );
}

function LeadBody({ lead }: { lead: LeadDetail }) {
  const status = useLeadStatus();
  const [closing, setClosing] = useState(false);
  const [changingDev, setChangingDev] = useState(false);
  const [editing, setEditing] = useState(false);
  const reached = reachedOn(lead);
  const lost = lead.status === 'lost';
  const idx = CLIENT_PATH.indexOf(lead.status);
  const next = idx >= 0 ? CLIENT_PATH[idx + 1] : undefined;
  const move = (s: LeadStatus) => status.mutate({ id: lead.id, status: s });
  const deal = lead.deal;
  const f = followUp(lead.nextFollowUp, istDate());

  return (
    <div className="grid grid-cols-1 gap-gutter-xl lg:grid-cols-12">
      <section className="lg:col-span-5" aria-labelledby="st">
        <h2 id="st" className="border-b border-outline-variant pb-3 text-title-lg">
          Status
        </h2>
        {lost ? (
          <div className="mt-gutter-md">
            <Banner tone="info">Marked as lost{reached.lost ? ` on ${shortDate(reached.lost)}` : ''}.</Banner>
          </div>
        ) : null}
        <ol className="divide-y divide-outline-variant border-b border-outline-variant">
          {CLIENT_PATH.map((s, i) => {
            const done = !lost && i < idx;
            const current = !lost && i === idx;
            return (
              <li key={s} aria-current={current ? 'step' : undefined} className="flex min-h-13 items-center gap-3 py-2.5">
                <Icon
                  name={done ? 'check_circle' : 'radio_button_unchecked'}
                  size={20}
                  className={done ? 'text-online' : current ? 'text-developers' : 'text-outline'}
                />
                <span className={['flex-1 text-label-lg', !done && !current ? 'text-on-surface-variant' : ''].join(' ')}>
                  {LEAD_STATUS_LABEL[s]}
                  {current ? <span className="sr-only"> (current)</span> : null}
                </span>
                <span className="text-label-md text-on-surface-variant">
                  {current ? `Now${reached[s] ? ` · since ${shortDate(reached[s])}` : ''}` : done && reached[s] ? shortDate(reached[s]) : ''}
                </span>
                {lead.canEdit && !lost && s === next ? (
                  s === 'closed' ? (
                    <Button variant="secondary" size="sm" onClick={() => setClosing(true)}>
                      Close deal
                    </Button>
                  ) : (
                    <Button variant="secondary" size="sm" busy={status.isPending} onClick={() => move(s)}>
                      Move here
                    </Button>
                  )
                ) : null}
              </li>
            );
          })}
        </ol>
        {status.isError ? (
          <div className="mt-3">
            <Banner tone="error">{status.error.message}</Banner>
          </div>
        ) : null}
        {lead.canEdit ? (
          lost ? (
            <Button variant="text" size="sm" className="mt-3" onClick={() => move(deal ? 'closed' : 'talking')}>
              Reopen
            </Button>
          ) : lead.status !== 'delivered' ? (
            <Button variant="text" size="sm" className="mt-3 text-on-blocker-tint!" onClick={() => move('lost')}>
              Mark as lost
            </Button>
          ) : null
        ) : null}
      </section>

      <section className="lg:col-span-7 lg:border-l lg:border-outline-variant lg:pl-gutter-xl" aria-labelledby="deal">
        <div className="flex items-baseline justify-between gap-3 border-b border-outline-variant pb-3">
          <h2 id="deal" className="text-title-lg">
            {deal ? 'Deal' : 'Lead'}
          </h2>
          {lead.canEdit ? (
            <Button variant="text" size="sm" icon="edit" onClick={() => setEditing(true)}>
              Edit details
            </Button>
          ) : null}
        </div>
        {deal ? (
          <dl className="grid grid-cols-2 gap-x-gutter-lg gap-y-gutter-md py-gutter-md tabular">
            {(
              [
                deal.amount !== null ? ['Amount', rupees(deal.amount)] : null,
                deal.advancePaid !== null ? ['Advance paid', rupees(deal.advancePaid)] : null,
                deal.amount !== null && deal.advancePaid !== null ? ['Balance', rupees(deal.amount - deal.advancePaid)] : null,
                ['Delivery', formatDay(deal.deliveryDate, 'short')],
              ].filter(Boolean) as [string, string][]
            ).map(([k, v]) => (
              <div key={k}>
                <dt className="text-label-md text-on-surface-variant">{k}</dt>
                <dd className="text-title-md">{v}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <dl className="grid grid-cols-2 gap-x-gutter-lg gap-y-gutter-md py-gutter-md">
            <div>
              <dt className="text-label-md text-on-surface-variant">Next follow-up</dt>
              <dd className={['text-title-md', followTone[f.tone]].join(' ')}>{f.label}</dd>
            </div>
            <div>
              <dt className="text-label-md text-on-surface-variant">Open for</dt>
              <dd className="text-title-md">
                {lead.openDays === null ? '—' : lead.openDays === 1 ? '1 day' : `${lead.openDays} days`}
              </dd>
            </div>
          </dl>
        )}
        {deal ? (
          <div className="flex items-center gap-3 border-y border-outline-variant py-gutter-md">
            {deal.developer ? <Avatar name={deal.developer.name} section="developers" /> : null}
            <div className="min-w-0 flex-1">
              <p className="truncate text-label-lg">{deal.developer?.name ?? 'No developer'}</p>
              <p className="text-label-md text-on-surface-variant">
                Developer on this project · {lead.openTasks} open {lead.openTasks === 1 ? 'task' : 'tasks'}
              </p>
            </div>
            {lead.canEdit ? (
              <Button variant="secondary" size="sm" onClick={() => setChangingDev(true)}>
                Change
              </Button>
            ) : null}
          </div>
        ) : null}
        {lead.email || lead.note ? (
          <div className="flex flex-col gap-2 border-b border-outline-variant py-gutter-md">
            {lead.email ? (
              <a href={`mailto:${lead.email}`} className="text-label-lg underline-offset-4 hover:underline">
                {lead.email}
              </a>
            ) : null}
            {lead.note ? <p className="text-body-md whitespace-pre-wrap text-on-surface">{lead.note}</p> : null}
          </div>
        ) : null}
        <h3 className="mt-gutter-lg mb-2 text-title-md">History</h3>
        <ul className="flex flex-col gap-2 text-label-md text-on-surface-variant">
          {lead.history.map((h, i) => (
            <li key={i}>
              {relativeIst(h.at).replace(/^Today, .*/, 'Today')} · {h.by.split(' ')[0]} {h.text}
            </li>
          ))}
        </ul>
      </section>

      {lead.canEdit ? (
        <>
          <CloseDeal lead={closing ? lead : null} onClose={() => setClosing(false)} />
          <ChangeDeveloper
            lead={changingDev ? lead : null}
            current={deal?.developer?.id ?? null}
            onClose={() => setChangingDev(false)}
          />
          <EditLead lead={editing ? lead : null} onClose={() => setEditing(false)} />
        </>
      ) : null}
    </div>
  );
}

function EditLead({ lead, onClose }: { lead: LeadDetail | null; onClose: () => void }) {
  return (
    <Modal open={lead !== null} onClose={onClose} title="Edit details" width="md">
      {lead ? <EditLeadForm lead={lead} onDone={onClose} /> : null}
    </Modal>
  );
}

function EditLeadForm({ lead, onDone }: { lead: LeadDetail; onDone: () => void }) {
  const edit = useEditLead();
  const [v, setV] = useState({
    company: lead.company,
    contact: lead.contact,
    phone: lead.phone,
    email: lead.email,
    note: lead.note,
  });
  const [next, setNext] = useState<string | null>(lead.nextFollowUp);
  const errors = edit.error instanceof ApiError ? edit.error.fields : {};
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((o) => ({ ...o, [k]: e.target.value }));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!edit.isPending) edit.mutate({ id: lead.id, ...v, ...(lead.deal ? {} : { nextFollowUp: next }) }, { onSuccess: onDone });
  };
  return (
    <form className="flex flex-col gap-gutter-md" onSubmit={submit} noValidate>
      <Field label="Company or person" autoFocus maxLength={120} value={v.company} onChange={set('company')} error={errors.company} />
      <div className="grid grid-cols-1 gap-gutter-md sm:grid-cols-2">
        <Field label="Contact person" maxLength={120} autoComplete="off" value={v.contact} onChange={set('contact')} error={errors.contact} />
        <Field label="Phone" type="tel" inputMode="tel" autoComplete="off" maxLength={30} value={v.phone} onChange={set('phone')} error={errors.phone} />
      </div>
      <Field label="Email" type="email" autoComplete="off" maxLength={254} value={v.email} onChange={set('email')} error={errors.email} />
      {lead.deal ? null : <FollowUpPicker value={next} onChange={setNext} />}
      <label className="flex flex-col gap-2 text-label-lg">
        Note
        <textarea maxLength={2000} value={v.note} onChange={set('note')} className={[inputClass, 'min-h-24'].join(' ')} />
      </label>
      {edit.isError && !Object.keys(errors).length ? <Banner tone="error">{edit.error.message}</Banner> : null}
      <Button type="submit" busy={edit.isPending} className="w-full">
        Save details
      </Button>
    </form>
  );
}
