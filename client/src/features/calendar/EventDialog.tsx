import { useState, type FormEvent } from 'react';
import { isFounderLevel, SECTIONS, sectionOf, type CalendarId } from '@hub/shared/roles.ts';
import { addDays, istDate } from '@hub/shared/updates.ts';
import type { CalendarEvent, Me } from '@hub/shared/types.ts';
import { CALENDAR_LABEL } from '@hub/shared/work.ts';
import { Button } from '../../components/Button.tsx';
import { Banner } from '../../components/Feedback.tsx';
import { Field, inputClass } from '../../components/Field.tsx';
import { Modal } from '../../components/Modal.tsx';
import { ApiError } from '../../lib/api.ts';
import { useDeleteEvent, usePeopleToInvite, useSaveEvent } from './api.ts';
import { eventDays, hhmm, istIso, istMinutes } from './time.ts';

export interface EditState {
  event: CalendarEvent | null;
  date: string;
  time?: string;
}

/** "New team event" (screen 9), plus edit and delete for events you may change. */
export function EventDialog({
  me,
  state,
  writable,
  onClose,
}: {
  me: Me;
  state: EditState | null;
  writable: CalendarId[];
  onClose: () => void;
}) {
  return (
    <Modal open={state !== null} onClose={onClose} title={state?.event ? 'Edit event' : 'New team event'} width="md">
      {state ? <EventForm key={state.event?.id ?? `${state.date}${state.time ?? ''}`} me={me} state={state} writable={writable} onDone={onClose} /> : null}
    </Modal>
  );
}

function EventForm({ me, state, writable, onDone }: { me: Me; state: EditState; writable: CalendarId[]; onDone: () => void }) {
  const ev = state.event;
  const save = useSaveEvent();
  const remove = useDeleteEvent();
  const people = usePeopleToInvite(true);
  const days = ev ? eventDays(ev) : [state.date];
  const startMin = ev ? istMinutes(ev.start) : state.time ? Number(state.time.slice(0, 2)) * 60 : 16 * 60;
  const [title, setTitle] = useState(ev?.title ?? '');
  const [date, setDate] = useState(days[0]!);
  const [endDate, setEndDate] = useState(days[days.length - 1]!);
  const [start, setStart] = useState(hhmm(startMin));
  const [end, setEnd] = useState(ev ? hhmm(istMinutes(ev.end)) : hhmm(Math.min(startMin + 60, 23 * 60 + 59)));
  const [allDay, setAllDay] = useState(ev?.allDay ?? false);
  const defaultCal: CalendarId = isFounderLevel(me.role) ? 'company' : sectionOf(me.role);
  const [calendar, setCalendar] = useState<CalendarId>(ev?.calendar ?? (writable.includes(defaultCal) ? defaultCal : writable[0]!));
  const [attendees, setAttendees] = useState<string[]>(ev?.attendees.map((p) => p.id) ?? []);
  const [note, setNote] = useState(ev?.note ?? '');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const errors = save.error instanceof ApiError ? save.error.fields : {};
  // A calendar you can't write to (you were invited) still shows, so editing doesn't silently move the event.
  const calendars = ev && !writable.includes(ev.calendar) ? [ev.calendar, ...writable] : writable;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (save.isPending) return;
    const last = endDate < date ? date : endDate;
    save.mutate(
      {
        ...(ev ? { id: ev.id } : {}),
        calendar,
        title,
        allDay,
        start: istIso(date, allDay ? '00:00' : start),
        // A timed event ends on its start day; "00:00" as the end means midnight that night.
        end: allDay ? istIso(addDays(last, 1), '00:00') : end === '00:00' ? istIso(addDays(date, 1), '00:00') : istIso(date, end),
        attendeeIds: attendees,
        note,
      },
      { onSuccess: onDone },
    );
  };

  return (
    <form className="flex flex-col gap-gutter-md" onSubmit={submit} noValidate>
      <Field
        label="Title"
        autoFocus={!ev}
        maxLength={160}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="e.g. NammaHealth kickoff"
        error={errors.title}
      />
      <label className="flex min-h-11 items-center gap-3 text-label-lg">
        <input type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} className="size-5 accent-primary" />
        All day
      </label>
      {allDay ? (
        <div className="grid grid-cols-2 gap-3">
          <Field label="From" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          <Field label="To" type="date" min={date} value={endDate} onChange={(e) => setEndDate(e.target.value)} error={errors.end} />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} error={errors.start} />
          <Field label="Starts (IST)" type="time" value={start} onChange={(e) => setStart(e.target.value)} />
          <Field label="Ends (IST)" type="time" value={end} onChange={(e) => setEnd(e.target.value)} error={errors.end} />
        </div>
      )}
      <label className="flex flex-col gap-2 text-label-lg">
        Calendar
        <select className={inputClass} value={calendar} onChange={(e) => setCalendar(e.target.value as CalendarId)}>
          {calendars.map((c) => (
            <option key={c} value={c}>
              {CALENDAR_LABEL[c]}
            </option>
          ))}
        </select>
        <span className="text-label-md font-normal text-on-surface-variant">
          {calendar === 'company' || calendar === 'holiday'
            ? 'Everyone sees this calendar.'
            : `Seen by ${SECTIONS[calendar].short === 'Founders' ? 'founders' : `the ${SECTIONS[calendar].short} section and founders`}, plus anyone you invite.`}
        </span>
      </label>
      <details className="group" open={attendees.length > 0}>
        <summary className="cursor-pointer text-label-lg">
          Invite people{attendees.length ? ` (${attendees.length})` : ''}
        </summary>
        <ul className="mt-2 grid max-h-56 grid-cols-1 gap-1 overflow-y-auto sm:grid-cols-2">
          {(people.data?.people ?? []).map((p) => (
            <li key={p.id}>
              <label className="flex min-h-10 cursor-pointer items-center gap-2.5 text-label-lg">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={attendees.includes(p.id)}
                  onChange={(e) =>
                    setAttendees((a) => (e.target.checked ? [...a, p.id] : a.filter((x) => x !== p.id)))
                  }
                />
                <span className="min-w-0 truncate">{p.name}</span>
                <span className="text-label-md text-on-surface-variant">{SECTIONS[p.section].short}</span>
              </label>
            </li>
          ))}
        </ul>
        {errors.attendeeIds ? <p role="alert" className="mt-2 text-label-md text-on-blocker-tint">{errors.attendeeIds}</p> : null}
      </details>
      <label className="flex flex-col gap-2 text-label-lg">
        Note
        <textarea maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} className={[inputClass, 'min-h-20'].join(' ')} />
      </label>
      {(save.error && !Object.keys(errors).length) || remove.error ? (
        <Banner tone="error">{(save.error ?? remove.error)!.message}</Banner>
      ) : null}
      <Button type="submit" busy={save.isPending} className="w-full">
        {ev ? 'Save event' : 'Add to calendar'}
      </Button>
      {ev ? (
        confirmDelete ? (
          <div className="flex flex-wrap items-center gap-3 border-t border-outline-variant pt-gutter-md">
            <span className="flex-1 text-label-lg">Delete this event for everyone?</span>
            <Button variant="secondary" size="sm" onClick={() => setConfirmDelete(false)}>
              Keep it
            </Button>
            <Button variant="danger" size="sm" icon="delete" busy={remove.isPending} onClick={() => remove.mutate(ev.id, { onSuccess: onDone })}>
              Delete
            </Button>
          </div>
        ) : (
          <Button variant="text" size="sm" icon="delete" className="self-start text-on-blocker-tint!" onClick={() => setConfirmDelete(true)}>
            Delete event
          </Button>
        )
      ) : null}
      {date < istDate() && !ev ? <p className="text-label-md text-on-surface-variant">This date is in the past.</p> : null}
    </form>
  );
}
