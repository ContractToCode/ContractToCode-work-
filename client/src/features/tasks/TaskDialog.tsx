import { useState, type FormEvent } from 'react';
import { SECTIONS } from '@hub/shared/roles.ts';
import type { Me, TaskItem } from '@hub/shared/types.ts';
import {
  TASK_PRIORITIES,
  TASK_PRIORITY_LABEL,
  TASK_STATUSES,
  TASK_STATUS_LABEL,
  type TaskPriority,
  type TaskStatus,
} from '@hub/shared/work.ts';
import { Button } from '../../components/Button.tsx';
import { Banner } from '../../components/Feedback.tsx';
import { Field, inputClass } from '../../components/Field.tsx';
import { Icon } from '../../components/Icon.tsx';
import { Modal } from '../../components/Modal.tsx';
import { Segmented } from '../../components/Segmented.tsx';
import { ApiError } from '../../lib/api.ts';
import { useCreateTask, useDeleteTask, useMoveTask, useTaskOptions, useUpdateTask } from './api.ts';

interface Props {
  me: Me;
  mode: 'new' | 'edit' | null;
  task: TaskItem | null;
  defaultAssignee: string;
  onClose: () => void;
}

/** New task and task detail (approved design): client, assignee, priority, due date, status, notes. */
export function TaskDialog({ me, mode, task, defaultAssignee, onClose }: Props) {
  const title = mode === 'new' ? 'New task' : (task?.title ?? '');
  return (
    <Modal open={mode !== null && (mode === 'new' || task !== null)} onClose={onClose} title={title} width="md">
      {mode === 'new' ? (
        <TaskForm key="new" me={me} task={null} defaultAssignee={defaultAssignee} onDone={onClose} />
      ) : task ? (
        <TaskForm key={task.id} me={me} task={task} defaultAssignee={defaultAssignee} onDone={onClose} />
      ) : null}
    </Modal>
  );
}

function TaskForm({
  task,
  defaultAssignee,
  onDone,
}: {
  me: Me;
  task: TaskItem | null;
  defaultAssignee: string;
  onDone: () => void;
}) {
  const options = useTaskOptions();
  const create = useCreateTask();
  const update = useUpdateTask();
  const remove = useDeleteTask();
  const move = useMoveTask();
  const [title, setTitle] = useState(task?.title ?? '');
  const [notes, setNotes] = useState(task?.notes ?? '');
  const [assigneeId, setAssigneeId] = useState(task?.assignee.id ?? defaultAssignee);
  const [clientId, setClientId] = useState(task?.client?.id ?? '');
  const [priority, setPriority] = useState<TaskPriority>(task?.priority ?? 'normal');
  const [dueDate, setDueDate] = useState(task?.dueDate ?? '');
  const [blocked, setBlocked] = useState(task?.blocked ?? false);
  const [status, setStatus] = useState<TaskStatus>(task?.status ?? 'todo');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const saving = task ? update : create;
  const err = saving.error ?? remove.error ?? move.error;
  const errors = saving.error instanceof ApiError ? saving.error.fields : {};

  const assignees = options.data?.assignees ?? [];
  // A task assigned (by a founder) to someone outside your section still shows its assignee.
  const assigneeList =
    task && !assignees.some((p) => p.id === task.assignee.id) ? [task.assignee, ...assignees] : assignees;
  const clients = options.data?.clients ?? [];
  const clientList = task?.client && !clients.some((c) => c.id === task.client!.id) ? [task.client, ...clients] : clients;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (saving.isPending) return;
    const body = {
      title,
      notes,
      assigneeId,
      clientId: clientId || null,
      priority,
      dueDate: dueDate || null,
    };
    if (task) {
      // Only send the client if it was changed here (it may be one this person can't see).
      const { clientId: _c, ...rest } = body;
      const clientChanged = clientId !== (task.client?.id ?? '');
      update.mutate({ id: task.id, ...rest, ...(clientChanged ? { clientId: clientId || null } : {}), blocked }, { onSuccess: onDone });
    }
    else create.mutate({ ...body, status }, { onSuccess: onDone });
  };

  const changeStatus = (s: TaskStatus) => {
    setStatus(s);
    // In an open task, status changes save at once (moves it to the end of that column).
    if (task && s !== task.status) move.mutate({ id: task.id, status: s, beforeId: null, afterId: null, order: Date.now() });
  };

  return (
    <form className="flex flex-col gap-gutter-md" onSubmit={submit} noValidate>
      {task?.blocked ? (
        <p className="flex items-center gap-2 rounded-base bg-blocker-tint p-3 text-label-lg text-on-blocker-tint">
          <Icon name="warning" size={18} />
          Marked as a blocker
        </p>
      ) : null}
      <Field
        label="Title"
        autoFocus={!task}
        required
        maxLength={200}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        error={errors.title}
        placeholder="e.g. Send NammaHealth the revised SOW"
      />
      <div className="grid grid-cols-1 gap-gutter-md sm:grid-cols-2">
        <label className="flex flex-col gap-2 text-label-lg">
          Assignee
          <select
            className={inputClass}
            value={assigneeId}
            onChange={(e) => setAssigneeId(e.target.value)}
            aria-invalid={errors.assigneeId ? true : undefined}
          >
            {assigneeList.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {SECTIONS[p.section].short}
              </option>
            ))}
          </select>
          {errors.assigneeId ? <span role="alert" className="text-label-md text-on-blocker-tint">{errors.assigneeId}</span> : null}
        </label>
        <label className="flex flex-col gap-2 text-label-lg">
          Client
          <select className={inputClass} value={clientId} onChange={(e) => setClientId(e.target.value)}>
            <option value="">No client</option>
            {clientList.map((c) => (
              <option key={c.id} value={c.id}>
                {c.company}
              </option>
            ))}
          </select>
          {errors.clientId ? <span role="alert" className="text-label-md text-on-blocker-tint">{errors.clientId}</span> : null}
        </label>
        <label className="flex flex-col gap-2 text-label-lg">
          Priority
          <select className={inputClass} value={priority} onChange={(e) => setPriority(e.target.value as TaskPriority)}>
            {TASK_PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {TASK_PRIORITY_LABEL[p]}
              </option>
            ))}
          </select>
        </label>
        <Field label="Due date" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} error={errors.dueDate} />
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-label-lg" id="task-status">
          Status
        </span>
        <div className="max-w-full overflow-x-auto">
          <Segmented
            label="Status"
            value={status}
            onChange={changeStatus}
            options={TASK_STATUSES.map((s) => ({ value: s, label: TASK_STATUS_LABEL[s] }))}
          />
        </div>
      </div>
      {task ? (
        <label className="flex min-h-11 items-center gap-3 text-label-lg">
          <input
            type="checkbox"
            checked={blocked}
            onChange={(e) => setBlocked(e.target.checked)}
            className="size-5 accent-blocker"
          />
          Blocked — needs help to move
        </label>
      ) : null}
      <label className="flex flex-col gap-2 text-label-lg">
        Notes
        <textarea
          maxLength={4000}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className={[inputClass, 'min-h-24'].join(' ')}
          placeholder="Anything the assignee should know"
        />
      </label>
      {err && !Object.keys(errors).length ? <Banner tone="error">{err.message}</Banner> : null}
      <Button type="submit" busy={saving.isPending} className="w-full">
        {task ? 'Save task' : 'Add task'}
      </Button>
      {task?.canDelete ? (
        confirmDelete ? (
          <div className="flex flex-wrap items-center gap-3 border-t border-outline-variant pt-gutter-md">
            <span className="flex-1 text-label-lg">Delete this task for everyone?</span>
            <Button variant="secondary" size="sm" onClick={() => setConfirmDelete(false)}>
              Keep it
            </Button>
            <Button
              variant="danger"
              size="sm"
              icon="delete"
              busy={remove.isPending}
              onClick={() => remove.mutate(task.id, { onSuccess: onDone })}
            >
              Delete
            </Button>
          </div>
        ) : (
          <Button variant="text" size="sm" icon="delete" className="self-start text-on-blocker-tint!" onClick={() => setConfirmDelete(true)}>
            Delete task
          </Button>
        )
      ) : null}
    </form>
  );
}
