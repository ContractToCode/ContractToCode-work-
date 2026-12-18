import { z } from 'zod';
import { MESSAGE_MAX } from './chat.ts';
import { ROLE_IDS } from './roles.ts';
import { REPLY_TEXT_MAX, UPDATE_TEXT_MAX, isIsoDate } from './updates.ts';
import { CALENDAR_IDS } from './roles.ts';
import { LEAD_STATUSES, LEAD_VIEWS, TASK_PRIORITIES, TASK_STATUSES } from './work.ts';

import { PASSWORD_MIN } from './constants.ts';
export { PASSWORD_MIN };

const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email({ message: 'Enter a valid work email.' }));

const newPassword = z
  .string()
  .min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters.`)
  .max(200, 'Use at most 200 characters.');

const personName = z
  .string()
  .trim()
  .min(2, 'Enter the full name.')
  .max(80, 'Keep the name under 80 characters.')
  .regex(/^[^<>{}$]+$/, 'Use letters, spaces and simple punctuation only.');

export const roleSchema = z.enum(ROLE_IDS as [string, ...string[]]);

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Enter your password.').max(200),
});

export const setupSchema = z
  .object({
    setupToken: z.string().min(1, 'Enter the setup code.').max(200),
    name: personName,
    email,
    password: newPassword,
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'The passwords don’t match.' });

export const firstLoginSchema = z
  .object({
    email,
    tempPassword: z.string().min(1, 'Enter the temporary password a founder gave you.').max(200),
    password: newPassword,
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'The passwords don’t match.' })
  .refine((v) => v.password !== v.tempPassword, {
    path: ['password'],
    message: 'Choose a password that is different from the temporary one.',
  });

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password.').max(200),
    password: newPassword,
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'The passwords don’t match.' })
  .refine((v) => v.password !== v.currentPassword, {
    path: ['password'],
    message: 'Choose a password that is different from the current one.',
  });

export const createPersonSchema = z.object({
  name: personName,
  email,
  role: roleSchema,
});

export const updatePersonSchema = z
  .object({ name: personName.optional(), role: roleSchema.optional() })
  .refine((v) => v.name !== undefined || v.role !== undefined, { message: 'Nothing to change.' });

export const objectIdSchema = z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid id.');

const updateText = z.string().max(UPDATE_TEXT_MAX, `Keep it under ${UPDATE_TEXT_MAX} characters.`);

/** Autosave body for My day. Metric keys are checked against the person's role on the server. */
export const saveUpdateSchema = z.object({
  /** The IST day the form was opened for. Saving is refused once that day is over. */
  date: z.string().refine(isIsoDate, 'Invalid date.'),
  done: updateText,
  next: updateText,
  blockers: updateText,
  metrics: z.record(z.string().regex(/^[a-z]{2,20}$/), z.number().min(0).max(1000).multipleOf(0.5)),
});

export const replySchema = z.object({
  text: z.string().trim().min(1, 'Write a reply first.').max(REPLY_TEXT_MAX, `Keep it under ${REPLY_TEXT_MAX} characters.`),
});

export const postUpdateSchema = z.object({ date: z.string().refine(isIsoDate, 'Invalid date.') });

export const dateSchema = z.string().refine(isIsoDate, 'Use a date like 2026-12-17.');

export const markReadSchema = z.object({ ids: z.array(z.string().regex(/^[a-f0-9]{24}$/i)).max(200).optional() });

export type SaveUpdateInput = z.infer<typeof saveUpdateSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type SetupInput = z.infer<typeof setupSchema>;
export type FirstLoginInput = z.infer<typeof firstLoginSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type CreatePersonInput = z.infer<typeof createPersonSchema>;
export type UpdatePersonInput = z.infer<typeof updatePersonSchema>;

/* ---------- Stage D: leads, tasks, calendar ---------- */

const isoDate = z.string().refine(isIsoDate, 'Use a date like 2026-12-17.');
const id = z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid id.');
const text = (max: number) => z.string().trim().max(max, `Use at most ${max} characters.`);
/** Whole rupees, 0 to 100 crore. Accepts "12,00,000" typed with commas. */
const rupeesInput = z.preprocess(
  (v) => {
    if (typeof v !== 'string') return v;
    const digits = v.replace(/[,\s₹]/g, '');
    if (digits === '') return undefined; // empty is "missing", never ₹0
    return /^\d+$/.test(digits) ? Number(digits) : NaN; // no "1e5", "0x10" or decimals
  },
  z.number({ message: 'Enter an amount in rupees.' }).int('Whole rupees only.').min(0).max(1_000_000_000),
);

export const leadViewSchema = z.enum(LEAD_VIEWS).default('open');
const phone = z
  .string()
  .trim()
  .max(30)
  .regex(/^[+\d][\d\s()-]{5,}$|^$/, 'Use digits, spaces and + only.');
export const createLeadSchema = z.object({
  company: text(120).min(1, 'Enter a company or person.'),
  phone: phone.default(''),
  nextFollowUp: isoDate.nullable().default(null),
  note: text(2000).default(''),
});
export const updateLeadSchema = z
  .object({
    company: text(120).min(1, 'Enter a company or person.'),
    contact: text(120),
    phone, // no default here: leaving it out of a PATCH must not clear it
    email: z.union([z.literal(''), z.string().trim().toLowerCase().max(254).pipe(z.email('Enter a valid email.'))]),
    nextFollowUp: isoDate.nullable(),
    note: text(2000),
  })
  .partial();
export const closeDealSchema = z
  .object({
    amount: rupeesInput.refine((n) => n >= 1, 'Enter the deal amount.'),
    advancePaid: rupeesInput,
    deliveryDate: z.string().refine(isIsoDate, 'Pick the delivery date.'),
    developerId: z.string().regex(/^[a-f0-9]{24}$/i, 'Pick a developer.'),
  })
  .refine((v) => v.advancePaid <= v.amount, { path: ['advancePaid'], message: 'Advance can’t be more than the deal.' });
export const leadStatusSchema = z.object({ status: z.enum(LEAD_STATUSES) });
export const leadDeveloperSchema = z.object({ developerId: z.string().regex(/^[a-f0-9]{24}$/i, 'Pick a developer.') });

export const taskFilterSchema = z.object({
  section: z.enum(['founders', 'bde', 'developers']).optional(),
  mine: z.enum(['1']).optional(),
});
export const createTaskSchema = z.object({
  title: text(200).min(1, 'Give the task a title.'),
  notes: text(4000).default(''),
  assigneeId: id,
  clientId: id.nullable().default(null),
  priority: z.enum(TASK_PRIORITIES).default('normal'),
  dueDate: isoDate.nullable().default(null),
  status: z.enum(TASK_STATUSES).default('todo'),
});
export const updateTaskSchema = z
  .object({
    title: createTaskSchema.shape.title,
    notes: text(4000),
    assigneeId: id,
    clientId: id.nullable(),
    priority: z.enum(TASK_PRIORITIES),
    dueDate: isoDate.nullable(),
    blocked: z.boolean(),
  })
  .partial();
/** Drag and drop: new column and the neighbours it was dropped between. */
export const moveTaskSchema = z.object({
  status: z.enum(TASK_STATUSES),
  beforeId: id.nullable().default(null),
  afterId: id.nullable().default(null),
});

export const eventRangeSchema = z.object({ from: isoDate, to: isoDate });
export const eventSchema = z
  .object({
    calendar: z.enum(CALENDAR_IDS as unknown as [string, ...string[]]),
    title: text(160).min(1, 'Give the event a title.'),
    allDay: z.boolean().default(false),
    start: z.iso.datetime({ offset: true, message: 'Pick a date and start time.' }),
    end: z.iso.datetime({ offset: true, message: 'Pick an end time.' }),
    attendeeIds: z.array(id).max(50).default([]),
    note: text(2000).default(''),
  })
  .refine((v) => new Date(v.end) > new Date(v.start), { path: ['end'], message: 'End must be after the start.' })
  .refine((v) => new Date(v.end).getTime() - new Date(v.start).getTime() <= 31 * 86_400_000, {
    path: ['end'],
    message: 'Events can last at most 31 days.',
  });

export type CreateLeadInput = z.infer<typeof createLeadSchema>;
export type CloseDealInput = z.input<typeof closeDealSchema>;
export type CreateTaskInput = z.input<typeof createTaskSchema>;
export type EventInput = z.input<typeof eventSchema>;

// ---- Chat (Stage E) ----
// Lowercased, so one person can't be reached under two spellings of the same id (DM keys are built from ids).
const objectId = z.string().toLowerCase().regex(/^[a-f0-9]{24}$/, 'Invalid id.');
export const messageSchema = z.object({
  text: z.string().trim().min(1, 'Write a message first.').max(MESSAGE_MAX, `Keep it under ${MESSAGE_MAX} characters.`),
  /** Made by the browser per message, so "Retry" after a lost reply never posts the same message twice. */
  clientId: z.uuid().optional(),
});
export const messagesPageSchema = z.object({ before: objectId.optional() });
export const markChannelReadSchema = z.object({ lastId: objectId });
export const dmSchema = z.object({ userId: objectId });
/** Founder posts an update to its section channel; an optional note goes with it. */
export const discussSchema = z.object({ text: z.string().trim().max(MESSAGE_MAX).default('') });
