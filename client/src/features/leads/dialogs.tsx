import { useRef, useState, type FormEvent } from 'react';
import { istDate } from '@hub/shared/updates.ts';
import type { PersonRef } from '@hub/shared/types.ts';
import { Button } from '../../components/Button.tsx';
import { Banner } from '../../components/Feedback.tsx';
import { Field, inputClass } from '../../components/Field.tsx';
import { Avatar } from '../../components/Identity.tsx';
import { Modal } from '../../components/Modal.tsx';
import { ApiError } from '../../lib/api.ts';
import { quickDates } from './followup.ts';
import { useAddLead, useCloseDeal, useDevelopers, useLeadDeveloper } from './api.ts';

const fieldsOf = (e: unknown) => (e instanceof ApiError ? e.fields : {});

/** Chip row: Today · Tomorrow · +2 days · Pick… (one tap, default Tomorrow). */
export function FollowUpPicker({ value, onChange }: { value: string | null; onChange: (d: string | null) => void }) {
  const today = istDate();
  const q = quickDates(today);
  const preset = (Object.keys(q) as (keyof typeof q)[]).find((k) => q[k] === value);
  const [picking, setPicking] = useState(value !== null && !preset);
  const chips: [string, string][] = [
    ['today', 'Today'],
    ['tomorrow', 'Tomorrow'],
    ['2d', '+2 days'],
    ['pick', 'Pick…'],
  ];
  const active = picking ? 'pick' : (preset ?? '');
  return (
    <fieldset>
      <legend className="mb-2 text-label-lg">Next follow-up</legend>
      <div className="grid grid-cols-4 gap-2">
        {chips.map(([v, l]) => (
          <button
            key={v}
            type="button"
            aria-pressed={active === v}
            onClick={() => {
              if (v === 'pick') {
                setPicking(true);
                return;
              }
              setPicking(false);
              onChange(q[v as keyof typeof q]);
            }}
            className={[
              'min-h-11 rounded-sm border text-label-lg',
              active === v ? 'border-primary bg-primary text-on-primary' : 'border-field hover:bg-surface-low',
            ].join(' ')}
          >
            {l}
          </button>
        ))}
      </div>
      {picking ? (
        <input
          type="date"
          aria-label="Follow-up date"
          min={today}
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value || null)}
          className={[inputClass, 'mt-2'].join(' ')}
        />
      ) : null}
    </fieldset>
  );
}

/** Quick add (approved design): company, phone, follow-up chips, optional note. Stays open for "Add another". */
export function QuickAddLead({ open, onClose }: { open: boolean; onClose: () => void }) {
  const add = useAddLead();
  const [company, setCompany] = useState('');
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [when, setWhen] = useState<string | null>(() => quickDates(istDate()).tomorrow);
  const [added, setAdded] = useState<string | null>(null);
  const companyRef = useRef<HTMLInputElement>(null);
  const errors = fieldsOf(add.error);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (add.isPending) return;
    add.mutate(
      { company, phone, note, nextFollowUp: when },
      {
        onSuccess: () => {
          setAdded(company.trim());
          setCompany('');
          setPhone('');
          setNote('');
          setWhen(quickDates(istDate()).tomorrow);
          companyRef.current?.focus();
        },
      },
    );
  };
  const close = () => {
    setAdded(null);
    add.reset();
    onClose();
  };

  return (
    <Modal open={open} onClose={close} title="Add lead">
      <form className="flex flex-col gap-gutter-md" onSubmit={submit} noValidate>
        {added ? (
          <Banner tone="success" onDismiss={() => setAdded(null)}>
            Added {added}. Add another, or close.
          </Banner>
        ) : null}
        <Field
          ref={companyRef}
          label="Company or person"
          autoFocus
          required
          maxLength={120}
          value={company}
          onChange={(e) => setCompany(e.target.value)}
          placeholder="e.g. Zephyr Foods"
          enterKeyHint="next"
          autoComplete="off"
          error={errors.company}
        />
        <Field
          label="Phone"
          type="tel"
          inputMode="tel"
          autoComplete="off"
          maxLength={30}
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="+91 98450 12873"
          enterKeyHint="done"
          error={errors.phone}
        />
        <FollowUpPicker value={when} onChange={setWhen} />
        <details className="group">
          <summary className="cursor-pointer text-label-lg text-on-surface-variant">Add a note (optional)</summary>
          <textarea
            aria-label="Note"
            maxLength={2000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className={[inputClass, 'mt-2 min-h-20'].join(' ')}
            placeholder="What do they need?"
          />
        </details>
        {add.isError && !Object.keys(errors).length ? <Banner tone="error">{add.error.message}</Banner> : null}
        <Button type="submit" icon="add" busy={add.isPending} className="mt-1 w-full">
          {added ? 'Add another' : 'Add lead'}
        </Button>
        <p className="text-center text-label-md text-on-surface-variant">
          Status starts as Talking. You can add email and details later.
        </p>
      </form>
    </Modal>
  );
}

function DeveloperPicker({
  developers,
  value,
  onChange,
  error,
}: {
  developers: PersonRef[];
  value: string;
  onChange: (id: string) => void;
  error?: string | undefined;
}) {
  return (
    <fieldset aria-invalid={error ? true : undefined}>
      <legend className="mb-2 text-label-lg">Developer</legend>
      {developers.length === 0 ? (
        <p className="text-label-md text-on-surface-variant">No active developers yet. Add one in People first.</p>
      ) : (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {developers.map((d) => (
            <label
              key={d.id}
              className="flex min-h-11 cursor-pointer items-center gap-2 rounded-sm border border-field px-2 py-1.5 text-label-lg hover:bg-surface-low has-checked:border-primary has-checked:bg-surface-mid has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary"
            >
              <input
                type="radio"
                name="developer"
                className="sr-only"
                checked={value === d.id}
                onChange={() => onChange(d.id)}
              />
              <Avatar name={d.name} section="developers" size={32} />
              <span className="min-w-0 truncate">{d.name}</span>
            </label>
          ))}
        </div>
      )}
      {error ? (
        <p role="alert" className="mt-2 text-label-md text-on-blocker-tint">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

/** Close deal (approved design): amount, advance, delivery date, developer → status Closed. */
export function CloseDeal({ lead, onClose }: { lead: { id: string; company: string } | null; onClose: () => void }) {
  return (
    <Modal open={lead !== null} onClose={onClose} title={lead ? `Close deal: ${lead.company}` : ''} width="md">
      {lead ? <CloseDealForm id={lead.id} onDone={onClose} /> : null}
    </Modal>
  );
}

function CloseDealForm({ id, onDone }: { id: string; onDone: () => void }) {
  const devs = useDevelopers(true);
  const close = useCloseDeal();
  const [amount, setAmount] = useState('');
  const [advance, setAdvance] = useState('');
  const [delivery, setDelivery] = useState('');
  const [dev, setDev] = useState('');
  const errors = fieldsOf(close.error);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (close.isPending) return;
    close.mutate(
      { id, amount, advancePaid: advance, deliveryDate: delivery, developerId: dev },
      { onSuccess: onDone },
    );
  };
  return (
    <form className="flex flex-col gap-gutter-md" onSubmit={submit} noValidate>
      <div className="grid grid-cols-1 gap-gutter-md sm:grid-cols-2">
        <Field
          label="Deal amount (₹)"
          autoFocus
          inputMode="numeric"
          autoComplete="off"
          placeholder="12,00,000"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          error={errors.amount}
        />
        <Field
          label="Advance paid (₹)"
          inputMode="numeric"
          autoComplete="off"
          placeholder="4,00,000"
          value={advance}
          onChange={(e) => setAdvance(e.target.value)}
          error={errors.advancePaid}
        />
      </div>
      <Field
        label="Delivery date"
        type="date"
        min={istDate()}
        value={delivery}
        onChange={(e) => setDelivery(e.target.value)}
        error={errors.deliveryDate}
      />
      <DeveloperPicker developers={devs.data?.developers ?? []} value={dev} onChange={setDev} error={errors.developerId} />
      {close.isError && !Object.keys(errors).length ? <Banner tone="error">{close.error.message}</Banner> : null}
      <Button
        type="submit"
        variant="success"
        icon="check"
        busy={close.isPending}
        className="w-full"
      >
        Mark as closed
      </Button>
    </form>
  );
}

export function ChangeDeveloper({
  lead,
  current,
  onClose,
}: {
  lead: { id: string; company: string } | null;
  current: string | null;
  onClose: () => void;
}) {
  const devs = useDevelopers(lead !== null);
  const change = useLeadDeveloper();
  const [dev, setDev] = useState(current ?? '');
  return (
    <Modal open={lead !== null} onClose={onClose} title={lead ? `Developer for ${lead.company}` : ''} width="md">
      {lead ? (
        <form
          className="flex flex-col gap-gutter-md"
          onSubmit={(e) => {
            e.preventDefault();
            if (!change.isPending) change.mutate({ id: lead.id, developerId: dev }, { onSuccess: onClose });
          }}
        >
          <DeveloperPicker developers={devs.data?.developers ?? []} value={dev} onChange={setDev} error={fieldsOf(change.error).developerId} />
          <p className="text-label-md text-on-surface-variant">They get a notification and can open this client.</p>
          <Button type="submit" busy={change.isPending} disabled={dev === current} className="w-full">
            Save developer
          </Button>
        </form>
      ) : null}
    </Modal>
  );
}
