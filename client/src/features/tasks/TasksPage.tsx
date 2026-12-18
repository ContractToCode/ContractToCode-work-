import { useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { ACTIVE_SECTION_IDS, SECTIONS, isFounderLevel, type SectionId } from '@hub/shared/roles.ts';
import { daysBetween, istDate } from '@hub/shared/updates.ts';
import type { Me, TaskItem } from '@hub/shared/types.ts';
import { TASK_PRIORITIES, TASK_PRIORITY_LABEL, TASK_STATUSES, TASK_STATUS_LABEL, type TaskStatus } from '@hub/shared/work.ts';
import { AppFrame } from '../../app/AppFrame.tsx';
import { Button } from '../../components/Button.tsx';
import { Banner, EmptyState, ErrorState, RowSkeleton } from '../../components/Feedback.tsx';
import { inputClass } from '../../components/Field.tsx';
import { Icon } from '../../components/Icon.tsx';
import { Segmented } from '../../components/Segmented.tsx';
import { formatDay } from '../../lib/format.ts';
import { useMarkSeenOn } from '../updates/api.ts';
import { useMoveTask, useTaskOptions, useTasks } from './api.ts';
import { TaskDialog } from './TaskDialog.tsx';

const ruleColor: Record<TaskStatus, string> = {
  todo: 'border-outline',
  doing: 'border-developers',
  review: 'border-bde',
  done: 'border-online',
};
const metaColor: Record<SectionId, string> = {
  founders: 'text-on-surface',
  bde: 'text-on-bde-tint',
  developers: 'text-on-developers-tint',
};

export function dueLabel(t: Pick<TaskItem, 'dueDate' | 'status'>, today: string): { label: string; overdue: boolean } | null {
  if (!t.dueDate) return null;
  const d = daysBetween(today, t.dueDate);
  const overdue = d < 0 && t.status !== 'done';
  return { label: d === 0 ? 'today' : d === 1 ? 'tomorrow' : formatDay(t.dueDate, 'dayMonth'), overdue };
}

type Scope = 'all' | SectionId | 'mine';
type DueFilter = 'any' | 'overdue' | 'week' | 'none';

function TaskRow({
  t,
  today,
  onOpen,
  dragging,
  onDragStart,
  onDragEnd,
}: {
  t: TaskItem;
  today: string;
  onOpen: () => void;
  dragging: boolean;
  onDragStart: (e: DragEvent) => void;
  onDragEnd: () => void;
}) {
  const due = dueLabel(t, today);
  return (
    <li
      data-task-id={t.id}
      draggable
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      className={['group relative select-none', dragging ? 'opacity-40' : ''].join(' ')}
    >
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full flex-col items-start gap-1 py-3.5 pr-6 text-left hover:bg-surface-low"
      >
        <span className={['text-label-md', t.blocked ? 'text-on-blocker-tint' : metaColor[t.section]].join(' ')}>
          {t.blocked ? 'Blocker' : SECTIONS[t.section].short} · {t.assignee.name}
        </span>
        <span className="text-body-lg break-words">{t.title}</span>
        {t.client || due || t.priority === 'high' ? (
          <span className="flex flex-wrap gap-x-3 text-label-md text-on-surface-variant">
            {t.client ? <span>{t.client.company}</span> : null}
            {due ? <span className={due.overdue ? 'text-on-blocker-tint' : ''}>{due.overdue ? 'Overdue · ' : 'Due '}{due.label}</span> : null}
            {t.priority === 'high' ? <span className="text-on-surface">High priority</span> : null}
          </span>
        ) : null}
      </button>
      <Icon
        name="drag_indicator"
        size={18}
        className="pointer-events-none absolute top-4 right-0 text-outline opacity-0 group-hover:opacity-100 max-md:hidden"
      />
    </li>
  );
}

/** Screen 5: tasks by status, filters, drag between columns (desktop), status switch per column (phone). */
export function TasksPage({ me }: { me: Me }) {
  useMarkSeenOn('/tasks');
  const founder = isFounderLevel(me.role);
  const q = useTasks();
  const options = useTaskOptions();
  const move = useMoveTask();
  const [params, setParams] = useSearchParams();
  const openId = params.get('task');
  const [creating, setCreating] = useState(false);
  const [scope, setScope] = useState<Scope>('all');
  const [column, setColumn] = useState<TaskStatus>('todo');
  const [showFilters, setShowFilters] = useState(false);
  const [client, setClient] = useState('');
  const [priority, setPriority] = useState('');
  const [due, setDue] = useState<DueFilter>('any');
  const [dragId, setDragId] = useState<string | null>(null);
  const [drop, setDrop] = useState<{ status: TaskStatus; index: number } | null>(null);
  const columnRefs = useRef<Partial<Record<TaskStatus, HTMLUListElement | null>>>({});
  const today = istDate();

  const all = q.data?.tasks;
  const scoped = useMemo(() => {
    return (all ?? []).filter((t) =>
      scope === 'all' ? true : scope === 'mine' ? t.assignee.id === me.id : t.section === scope,
    );
  }, [all, scope, me.id]);
  const list = scoped.filter((t) => {
    if (client && t.client?.id !== client) return false;
    if (priority && t.priority !== priority) return false;
    if (due === 'none') return !t.dueDate;
    if (due === 'overdue') return !!dueLabel(t, today)?.overdue;
    if (due === 'week') return !!t.dueDate && daysBetween(today, t.dueDate) <= 7 && t.status !== 'done';
    return true;
  });
  const filtersOn = Boolean(client || priority || due !== 'any');
  const count = (s: Scope) =>
    (all ?? []).filter((t) => (s === 'all' ? true : s === 'mine' ? t.assignee.id === me.id : t.section === s)).length;

  const scopes: { value: Scope; label: string }[] = founder
    ? [
        { value: 'all', label: `All (${count('all')})` },
        ...ACTIVE_SECTION_IDS.map((s) => ({ value: s as Scope, label: `${SECTIONS[s].short} (${count(s)})` })),
        { value: 'mine', label: `Mine (${count('mine')})` },
      ]
    : [
        { value: 'all', label: `My section (${count('all')})` },
        { value: 'mine', label: `Mine (${count('mine')})` },
      ];

  const open = openId ? (all?.find((t) => t.id === openId) ?? null) : null;
  const setOpen = (id: string | null) => {
    const next = new URLSearchParams(params);
    if (id) next.set('task', id);
    else next.delete('task');
    setParams(next, { replace: !id });
  };

  // ---- drag and drop (pointer users on wider screens; everyone can also change Status in the task) ----
  const indexAt = (status: TaskStatus, y: number) => {
    const rows = [...(columnRefs.current[status]?.querySelectorAll<HTMLElement>('[data-task-id]') ?? [])].filter(
      (el) => el.dataset.taskId !== dragId,
    );
    const i = rows.findIndex((el) => {
      const r = el.getBoundingClientRect();
      return y < r.top + r.height / 2;
    });
    return i === -1 ? rows.length : i;
  };
  const onDrop = (status: TaskStatus) => {
    if (!dragId || !drop) return;
    const items = list.filter((t) => t.status === status && t.id !== dragId);
    const before = items[drop.index - 1] ?? null;
    const after = items[drop.index] ?? null;
    const order =
      before && after
        ? (before.order + after.order) / 2
        : before
          ? before.order + 1024
          : after
            ? after.order - 1024
            : Math.max(0, ...(all ?? []).filter((t) => t.status === status).map((t) => t.order)) + 1024;
    // Dropped back where it was: nothing to save.
    const column = list.filter((t) => t.status === status);
    const at = column.findIndex((t) => t.id === dragId);
    const unchanged = at !== -1 && at === drop.index;
    if (!unchanged) move.mutate({ id: dragId, status, beforeId: before?.id ?? null, afterId: after?.id ?? null, order });
    setDragId(null);
    setDrop(null);
  };

  return (
    <AppFrame
      me={me}
      title="Tasks board"
      tone={founder ? 'founders' : me.section}
      hero={
        <>
          <div className="flex flex-col gap-2">
            <p className="text-label-md opacity-80">{founder ? 'All sections' : SECTIONS[me.section].label}</p>
            <h1 className="text-display-sm lg:text-display-lg">Tasks board</h1>
          </div>
          <Button variant="on-dark" icon="add" onClick={() => setCreating(true)} className="w-full sm:w-auto">
            New task
          </Button>
        </>
      }
    >
      <div className="mb-gutter-md flex flex-wrap items-center gap-2">
        <div className="max-w-full overflow-x-auto">
          <Segmented label="Whose tasks" value={scope} onChange={setScope} options={scopes} />
        </div>
        <Button
          variant="secondary"
          size="sm"
          icon="filter_list"
          aria-expanded={showFilters}
          aria-controls="task-filters"
          onClick={() => setShowFilters((s) => !s)}
        >
          {filtersOn ? 'Filters on' : 'Client, priority, due'}
        </Button>
      </div>
      {showFilters ? (
        <div id="task-filters" className="mb-gutter-md grid grid-cols-1 gap-gutter-md border-y border-outline-variant py-gutter-md sm:grid-cols-3">
          <label className="flex flex-col gap-2 text-label-lg">
            Client
            <select className={inputClass} value={client} onChange={(e) => setClient(e.target.value)}>
              <option value="">Any client</option>
              {options.data?.clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.company}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-2 text-label-lg">
            Priority
            <select className={inputClass} value={priority} onChange={(e) => setPriority(e.target.value)}>
              <option value="">Any priority</option>
              {TASK_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {TASK_PRIORITY_LABEL[p]}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-2 text-label-lg">
            Due
            <select className={inputClass} value={due} onChange={(e) => setDue(e.target.value as DueFilter)}>
              <option value="any">Any time</option>
              <option value="overdue">Overdue</option>
              <option value="week">In the next 7 days</option>
              <option value="none">No due date</option>
            </select>
          </label>
          {filtersOn ? (
            <Button
              variant="text"
              size="sm"
              className="justify-self-start"
              onClick={() => {
                setClient('');
                setPriority('');
                setDue('any');
              }}
            >
              Clear filters
            </Button>
          ) : null}
        </div>
      ) : null}

      {move.isError ? (
        <div className="mb-gutter-md">
          <Banner tone="error" onDismiss={() => move.reset()}>
            {move.error.message}
          </Banner>
        </div>
      ) : null}

      {q.isError ? (
        <ErrorState message={q.error.message} onRetry={() => void q.refetch()} />
      ) : !all ? (
        <RowSkeleton rows={5} />
      ) : all.length === 0 ? (
        <EmptyState
          icon="task_alt"
          title="No tasks yet"
          action={
            <Button icon="add" onClick={() => setCreating(true)}>
              New task
            </Button>
          }
        >
          {founder ? 'Give someone their first task.' : 'Add one for yourself or someone in your section.'}
        </EmptyState>
      ) : (
        <>
          <div className="mb-gutter-md md:hidden">
            <Segmented
              label="Status"
              value={column}
              onChange={setColumn}
              className="flex w-full [&>button]:flex-1 [&>button]:px-1"
              options={TASK_STATUSES.map((s) => ({
                value: s,
                label: `${TASK_STATUS_LABEL[s]} ${list.filter((t) => t.status === s).length}`,
              }))}
            />
          </div>
          <div className="grid grid-cols-1 gap-gutter-lg md:grid-cols-2 lg:grid-cols-4">
            {TASK_STATUSES.map((s) => {
              const items = list.filter((t) => t.status === s);
              const dropping = dragId !== null && drop?.status === s;
              return (
                <section
                  key={s}
                  aria-labelledby={`col-${s}`}
                  className={['min-w-0', s === column ? '' : 'max-md:hidden'].join(' ')}
                  onDragOver={(e) => {
                    if (!dragId) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    const index = indexAt(s, e.clientY);
                    if (drop?.status !== s || drop.index !== index) setDrop({ status: s, index });
                  }}
                  onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrop(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    onDrop(s);
                  }}
                >
                  <h2
                    id={`col-${s}`}
                    className={['flex items-baseline justify-between border-b-2 pb-2 text-title-lg', ruleColor[s]].join(' ')}
                  >
                    {TASK_STATUS_LABEL[s]}
                    <span className="text-label-md text-on-surface-variant tabular">{items.length}</span>
                  </h2>
                  <ul
                    ref={(el) => {
                      columnRefs.current[s] = el;
                    }}
                    className={[
                      'min-h-16 divide-y divide-outline-variant border-b border-outline-variant',
                      dropping ? 'bg-surface-low' : '',
                    ].join(' ')}
                  >
                    {items.length === 0 && !dropping ? (
                      <li className="py-gutter-md text-label-md text-on-surface-variant">
                        {filtersOn ? 'Nothing matches the filters.' : s === 'done' ? 'Finished tasks stay here for 14 days.' : 'Nothing here.'}
                      </li>
                    ) : null}
                    {(() => {
                      // The dragged row stays in place (dimmed) so the browser keeps the drag alive; drop
                      // positions count only the other rows.
                      let slot = 0;
                      return items.map((t) => {
                        const showLine = dropping && t.id !== dragId && drop!.index === slot;
                        if (t.id !== dragId) slot++;
                        return (
                          <DropSlot key={t.id} show={showLine}>
                            <TaskRow
                              t={t}
                              today={today}
                              dragging={t.id === dragId}
                              onOpen={() => setOpen(t.id)}
                              onDragStart={(e) => {
                                e.dataTransfer.setData('text/plain', t.id);
                                e.dataTransfer.effectAllowed = 'move';
                                setDragId(t.id);
                              }}
                              onDragEnd={() => {
                                setDragId(null);
                                setDrop(null);
                              }}
                            />
                          </DropSlot>
                        );
                      });
                    })()}
                    {dropping && drop!.index >= items.filter((t) => t.id !== dragId).length ? (
                      <li aria-hidden="true" className="h-0.5 bg-primary" />
                    ) : null}
                  </ul>
                </section>
              );
            })}
          </div>
          <p className="mt-gutter-lg text-label-md text-on-surface-variant max-md:hidden">
            Drag a task to another column or position. You can also open a task and change its status.
          </p>
        </>
      )}

      <TaskDialog
        me={me}
        mode={creating ? 'new' : open ? 'edit' : null}
        task={open}
        defaultAssignee={me.id}
        onClose={() => {
          setCreating(false);
          setOpen(null);
        }}
      />
      {openId && all && !open ? (
        <div className="mt-gutter-md">
          <Banner tone="info" onDismiss={() => setOpen(null)}>
            That task isn’t on your board any more. It may have been finished over 14 days ago, deleted, or moved to
            someone else.
          </Banner>
        </div>
      ) : null}
    </AppFrame>
  );
}

function DropSlot({ show, children }: { show: boolean; children: ReactNode }) {
  return (
    <>
      {show ? <li aria-hidden="true" className="h-0.5 bg-primary" /> : null}
      {children}
    </>
  );
}
