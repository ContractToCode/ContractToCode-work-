import { useCallback, useEffect, useRef, useState } from 'react';
import { isFounderLevel, SECTIONS } from '@hub/shared/roles.ts';
import { metricsFor, UPDATE_TEXT_MAX } from '@hub/shared/updates.ts';
import type { Me, MyUpdate } from '@hub/shared/types.ts';
import { AppFrame, HeroChip } from '../../app/AppFrame.tsx';
import { Button } from '../../components/Button.tsx';
import { Counter } from '../../components/Counter.tsx';
import { TextAreaField } from '../../components/Field.tsx';
import { Banner, ErrorState, RowSkeleton } from '../../components/Feedback.tsx';
import { ApiError } from '../../lib/api.ts';
import { formatDay, istTime } from '../../lib/format.ts';
import { playPosted, preloadGsap } from '../../motion/moments.ts';
import { useMyUpdate, usePostUpdate, useSaveUpdate, type Draft, useMarkSeenOn } from '../updates/api.ts';
import { ReplyComposer, ReplyList } from '../updates/Replies.tsx';

const AUTOSAVE_MS = 1200;
const desktopCols: Record<number, string> = { 3: 'lg:grid-cols-3', 4: 'lg:grid-cols-4', 5: 'lg:grid-cols-5' };

export function MyDayPage({ me }: { me: Me }) {
  const q = useMyUpdate();
  // The form stays on the day it was opened for. After midnight IST the server starts a new day; the form
  // switches by itself only when nothing is unsaved, so text typed late at night is never silently dropped.
  const [day, setDay] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<MyUpdate | null>(null);
  if (q.data && day === null) setDay(q.data.date);
  if (q.data && q.data.date === (day ?? q.data.date) && q.data !== snapshot) setSnapshot(q.data);
  if (day && snapshot && snapshot.date === day) {
    const newDay = q.data && q.data.date !== day ? q.data.date : null;
    return (
      <MyDayForm
        key={day}
        me={me}
        initial={snapshot}
        live={snapshot}
        newDay={newDay}
        onStartNewDay={() => newDay && setDay(newDay)}
      />
    );
  }
  return (
    <Frame me={me} date={null} status={null}>
      {q.isError ? <ErrorState message={q.error.message} onRetry={() => void q.refetch()} /> : <RowSkeleton rows={4} />}
    </Frame>
  );
}

const tint: Record<Me['section'], string> = {
  founders: 'bg-founders-tint text-on-founders-tint',
  bde: 'bg-bde-tint text-on-bde-tint',
  developers: 'bg-developers-tint text-on-developers-tint',
};
const dot: Record<Me['section'], string> = { founders: 'bg-founders', bde: 'bg-bde', developers: 'bg-developers' };

const pageTitle = (me: Me) => (isFounderLevel(me.role) ? 'My update' : 'My day');

function Frame({
  me,
  date,
  status,
  action,
  band,
  children,
}: {
  me: Me;
  date: string | null;
  status: React.ReactNode;
  action?: React.ReactNode;
  band?: React.ReactNode;
  children: React.ReactNode;
}) {
  const short = SECTIONS[me.section].short;
  return (
    <AppFrame
      me={me}
      title="My day"
      tone={me.section}
      heroSize="roomy"
      plainOnMobile
      band={band}
      hero={
        <>
          <div className="flex min-w-0 flex-1 flex-col gap-2 lg:gap-3">
            <div className="flex items-center gap-2">
              {/* Phone: tinted chip with a dot on white (screen 9). Desktop: chip on the section colour. */}
              <span className={['inline-flex items-center gap-1.5 rounded-sm px-2.5 py-0.5 text-label-md lg:hidden', tint[me.section]].join(' ')}>
                <span className={['size-2 rounded-full', dot[me.section]].join(' ')} aria-hidden="true" />
                {short}
              </span>
              <span className="hidden lg:inline-flex">
                <HeroChip tone={me.section}>
                  {short} · {me.name}
                </HeroChip>
              </span>
              {date ? <span className="text-label-md text-on-surface-variant lg:hidden">{formatDay(date, 'dayMonth')}</span> : null}
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <h1 className="text-display-sm lg:text-display-lg">
                {pageTitle(me)}
                {date ? <span className="hidden lg:inline"> — {formatDay(date)}</span> : null}
              </h1>
              <p aria-live="polite" className="text-right text-label-md text-on-surface-variant lg:hidden">
                {status}
              </p>
            </div>
          </div>
          <div className="hidden items-center gap-gutter-md lg:flex">
            {/* Same text as the phone status; only one of the two is ever displayed. */}
            <p aria-live="polite" className="text-label-md">
              {status}
            </p>
            {action}
          </div>
        </>
      }
    >
      {children}
    </AppFrame>
  );
}

type SaveState = 'idle' | 'pending' | 'saving' | 'saved' | 'error' | 'day-ended';

function MyDayForm({
  me,
  initial,
  live,
  newDay,
  onStartNewDay,
}: {
  me: Me;
  initial: MyUpdate;
  /** Latest server view of this day: status, savedAt, replies. */
  live: MyUpdate;
  /** Set when the IST day has moved on since this form opened. */
  newDay: string | null;
  onStartNewDay: () => void;
}) {
  const defs = metricsFor(me.role);
  const [draft, setDraft] = useState<Draft>(() => ({
    date: initial.date,
    done: initial.done,
    next: initial.next,
    blockers: initial.blockers,
    metrics: Object.fromEntries(defs.map((d) => [d.key, initial.metrics[d.key] ?? 0])),
  }));
  const [save, setSave] = useState<SaveState>('idle');
  const [doneError, setDoneError] = useState<string | undefined>();
  const [justPosted, setJustPosted] = useState(false);
  const [answering, setAnswering] = useState(false);
  const { mutateAsync: saveDraft } = useSaveUpdate(); // stable function, unlike the mutation object
  const postMut = usePostUpdate();
  const latest = useRef(draft);
  const dirty = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const banner = useRef<HTMLDivElement>(null);
  const inflight = useRef<Promise<boolean> | null>(null);

  // One save at a time, always with the newest text: a slow older save can never land after a newer one,
  // and Post waits for any save still on its way.
  const flush = useCallback(async (): Promise<boolean> => {
    window.clearTimeout(timer.current);
    while (inflight.current) await inflight.current;
    if (!dirty.current) return true;
    dirty.current = false;
    setSave('saving');
    const run = saveDraft(latest.current).then(
      () => {
        setSave(dirty.current ? 'pending' : 'saved');
        return true;
      },
      (err: unknown) => {
        dirty.current = true;
        setSave(err instanceof ApiError && err.code === 'DAY_ENDED' ? 'day-ended' : 'error');
        return false;
      },
    );
    inflight.current = run;
    try {
      return await run;
    } finally {
      if (inflight.current === run) inflight.current = null;
    }
  }, [saveDraft]);

  // New day and nothing unsaved: move on to today's form by itself.
  useEffect(() => {
    if (newDay && !dirty.current && (save === 'idle' || save === 'saved')) onStartNewDay();
  }, [newDay, save, onStartNewDay]);

  const edit = (patch: Partial<Draft>) => {
    if (save === 'day-ended') return;
    const next = { ...latest.current, ...patch };
    latest.current = next;
    setDraft(next);
    dirty.current = true;
    setSave('pending');
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), AUTOSAVE_MS);
  };

  // Save straight away when the tab is hidden or closed, or when leaving the page, so nothing typed is lost.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') void flush();
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onHide);
      void flush(); // unmount: send any pending change now (keepalive request)
    };
  }, [flush]);

  useEffect(() => {
    void preloadGsap();
  }, []);
  useEffect(() => {
    if (justPosted) void playPosted(banner.current);
  }, [justPosted]);

  // Opening this page reads the notifications that point here (replies to you / answers to your replies).
  useMarkSeenOn('/my-day');

  const post = async () => {
    setDoneError(undefined);
    if (!latest.current.done.trim()) {
      setDoneError('Write what you did today before posting.');
      document.getElementById('done-field')?.querySelector('textarea')?.focus();
      return;
    }
    if (!(await flush())) return;
    postMut.mutate(draft.date, {
      onSuccess: () => setJustPosted(true),
      onError: (err) => {
        if (err instanceof ApiError && err.code === 'DAY_ENDED') setSave('day-ended');
        if (err instanceof ApiError && err.fields.done) setDoneError(err.fields.done);
      },
    });
  };

  const posted = live.status === 'posted';
  const statusText =
    save === 'saving'
      ? 'Saving…'
      : save === 'pending'
        ? 'Unsaved changes'
        : save === 'error'
          ? 'Couldn’t save. Will retry when you type again.'
          : save === 'day-ended'
            ? 'This day is over'
            : posted && live.postedAt
              ? `Posted at ${istTime(live.postedAt)} IST${live.savedAt && save === 'saved' ? ` · saved ${istTime(live.savedAt)}` : ''}`
              : live.savedAt
                ? `Draft saved at ${istTime(live.savedAt)} IST`
                : 'Not started';

  const postLabel = posted ? 'Posted' : 'Post update';
  const sectionVariant = me.section === 'founders' ? 'primary' : me.section;

  const numbers = defs.length ? (
    <section aria-labelledby="numbers-title" className="lg:border-b lg:border-outline-variant lg:bg-surface-low">
      <div className="page pt-gutter-lg lg:py-gutter-lg">
        <h2 id="numbers-title" className="mb-3 text-title-md lg:sr-only">
          Today’s numbers
        </h2>
        <div className={['grid grid-cols-2 gap-2 lg:gap-gutter-md', desktopCols[defs.length] ?? 'lg:grid-cols-5'].join(' ')}>
          {defs.map((d) => (
            <Counter
              key={d.key}
              def={d}
              value={draft.metrics[d.key] ?? 0}
              onChange={(v) => edit({ metrics: { ...latest.current.metrics, [d.key]: v } })}
            />
          ))}
        </div>
      </div>
    </section>
  ) : undefined;

  return (
    <Frame
      me={me}
      date={draft.date}
      status={statusText}
      band={numbers}
      action={
        <Button
          variant="on-dark"
          onClick={() => void post()}
          busy={postMut.isPending}
          disabled={posted || save === 'day-ended'}
        >
          {postLabel}
        </Button>
      }
    >
      <div className="flex flex-col gap-gutter-lg">
        {save === 'day-ended' || newDay ? (
          <Banner tone="info">
            {formatDay(draft.date)} is over, so this update can’t change any more. Anything unsaved is still below — copy
            it if you need it.{' '}
            <button
              type="button"
              className="underline underline-offset-4"
              onClick={() => (newDay ? onStartNewDay() : window.location.reload())}
            >
              Start today’s update
            </button>
          </Banner>
        ) : null}
        {posted ? (
          <div ref={banner}>
            <Banner tone="success" onDismiss={justPosted ? () => setJustPosted(false) : undefined}>
              <span className="hidden lg:inline">Daily update posted to Founder Dashboard.</span>
              <span className="lg:hidden">Posted for today!</span>{' '}
              <span className="font-normal">Changes you make today still save automatically.</span>
            </Banner>
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-gutter-xl lg:grid-cols-12">
          <form
            className="flex flex-col gap-gutter-lg lg:col-span-7"
            onSubmit={(e) => {
              e.preventDefault();
              void post();
            }}
          >
            <div id="done-field">
              <TextAreaField
                label="What I did today"
                value={draft.done}
                maxLength={UPDATE_TEXT_MAX}
                rows={3}
                error={doneError}
                onChange={(done) => {
                  if (doneError && done.trim()) setDoneError(undefined);
                  edit({ done });
                }}
              />
            </div>
            <TextAreaField label="What’s next" value={draft.next} maxLength={UPDATE_TEXT_MAX} rows={2} onChange={(next) => edit({ next })} />
            <TextAreaField
              label="Blockers (optional)"
              tone="blocker"
              placeholder="Anything slowing you down?"
              value={draft.blockers}
              maxLength={UPDATE_TEXT_MAX}
              rows={2}
              onChange={(blockers) => edit({ blockers })}
            />
            {posted ? null : (
              <Button
                type="submit"
                variant={sectionVariant}
                busy={postMut.isPending}
                disabled={save === 'day-ended'}
                className="min-h-12 w-full lg:hidden"
              >
                Post today’s update
              </Button>
            )}
            {postMut.error && !(postMut.error instanceof ApiError && (postMut.error.fields.done || postMut.error.code === 'DAY_ENDED')) ? (
              <Banner tone="error">{postMut.error.message}</Banner>
            ) : null}
          </form>

          <section
            aria-labelledby="replies-title"
            className="border-outline-variant max-lg:border-t max-lg:pt-gutter-lg lg:col-span-5 lg:border-l lg:pl-gutter-xl"
          >
            <div className="flex items-baseline justify-between border-b border-outline-variant pb-3">
              <h2 id="replies-title" className="text-title-lg">
                Replies from founders
              </h2>
              {posted && live.id && !answering && live.replies.length > 0 ? (
                <Button variant="text" size="sm" icon="reply" onClick={() => setAnswering(true)}>
                  Answer
                </Button>
              ) : null}
            </div>
            {!posted ? (
              <p className="py-gutter-md text-body-md text-on-surface-variant">
                After you post, founders can reply here. Only you and the founders see these replies.
              </p>
            ) : live.replies.length === 0 ? (
              <p className="py-gutter-md text-body-md text-on-surface-variant">
                No replies yet. Only you and the founders see replies to your update.
              </p>
            ) : (
              <div className="py-gutter-md">
                <ReplyList replies={live.replies} label="Replies to your update" />
              </div>
            )}
            {answering && live.id ? (
              <ReplyComposer updateId={live.id} to="founders" onClose={() => setAnswering(false)} />
            ) : null}
          </section>
        </div>
      </div>
    </Frame>
  );
}
