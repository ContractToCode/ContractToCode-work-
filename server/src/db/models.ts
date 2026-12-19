import mongoose, { Schema, type InferSchemaType, type HydratedDocument } from 'mongoose';
import { ACTIVE_SECTION_IDS, CALENDAR_IDS, ROLE_IDS } from '@hub/shared/roles.ts';
import { LEAD_STATUSES, TASK_PRIORITIES, TASK_STATUSES } from '@hub/shared/work.ts';

// Reject query objects that contain $-operators coming from user input (NoSQL injection guard).
mongoose.set('sanitizeFilter', true);
mongoose.set('strictQuery', true);

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
    passwordHash: { type: String, required: true },
    role: { type: String, required: true, enum: ROLE_IDS },
    status: { type: String, required: true, enum: ['active', 'deactivated'], default: 'active' },
    mustChangePassword: { type: Boolean, required: true, default: false },
    tempPasswordExpiresAt: { type: Date, default: null },
    /** Bumped to invalidate every session and socket for this user. */
    sessionVersion: { type: Number, required: true, default: 0 },
    failedLogins: { type: Number, required: true, default: 0 },
    lockedUntil: { type: Date, default: null },
    lastSeenAt: { type: Date, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);
userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ role: 1, status: 1 });

const sessionSchema = new Schema(
  {
    tokenHash: { type: String, required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    sessionVersion: { type: Number, required: true },
    csrfToken: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    absoluteExpiresAt: { type: Date, required: true },
    lastUsedAt: { type: Date, required: true },
    /** Last report from an open Hub (Vercel only, where there are no live connections): who is online. */
    pulseAt: { type: Date, default: null },
    ip: { type: String, default: '' },
    userAgent: { type: String, default: '', maxlength: 300 },
  },
  { timestamps: true },
);
sessionSchema.index({ tokenHash: 1 }, { unique: true });
sessionSchema.index({ userId: 1 });
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const settingsSchema = new Schema({
  _id: { type: String, default: 'app' },
  setupCompletedAt: { type: Date, default: null },
});

const auditSchema = new Schema({
  actorId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  action: { type: String, required: true },
  targetId: { type: Schema.Types.ObjectId, default: null },
  meta: { type: Schema.Types.Mixed, default: {} },
  at: { type: Date, required: true, default: () => new Date() },
});
auditSchema.index({ at: -1 });
auditSchema.index({ targetId: 1, at: -1 });

// ---------- Daily updates ----------

const dailyUpdateSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    section: { type: String, required: true },
    /** IST calendar day, "YYYY-MM-DD". One update per person per day. */
    date: { type: String, required: true },
    done: { type: String, default: '' },
    next: { type: String, default: '' },
    blockers: { type: String, default: '' },
    metrics: { type: Schema.Types.Mixed, default: {} },
    status: { type: String, enum: ['draft', 'posted'], required: true, default: 'draft' },
    postedAt: { type: Date, default: null },
  },
  { timestamps: true, minimize: false },
);
dailyUpdateSchema.index({ userId: 1, date: 1 }, { unique: true });
dailyUpdateSchema.index({ date: 1, section: 1, status: 1 });

const updateReplySchema = new Schema(
  {
    updateId: { type: Schema.Types.ObjectId, ref: 'DailyUpdate', required: true },
    updateOwnerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    authorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    text: { type: String, required: true },
  },
  { timestamps: true },
);
updateReplySchema.index({ updateId: 1, createdAt: 1 });

const notificationSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    kind: { type: String, enum: ['reply', 'task', 'client'], required: true },
    refId: { type: Schema.Types.ObjectId, required: true },
    actorId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    text: { type: String, required: true },
    link: { type: String, required: true },
    readAt: { type: Date, default: null },
  },
  { timestamps: true },
);
notificationSchema.index({ userId: 1, readAt: 1, createdAt: -1 });
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 3600 }); // kept 90 days

/* ---------- Stage D ---------- */

const leadSchema = new Schema(
  {
    /** All BDEs share one lead list today; kept so lead lists can split by section later. */
    section: { type: String, required: true, default: 'bde' },
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    company: { type: String, required: true, trim: true, maxlength: 120 },
    contact: { type: String, default: '', maxlength: 120 },
    phone: { type: String, default: '', maxlength: 30 },
    email: { type: String, default: '', maxlength: 254 },
    note: { type: String, default: '', maxlength: 2000 },
    status: { type: String, enum: LEAD_STATUSES, required: true, default: 'talking' },
    /** IST date "YYYY-MM-DD" or null. */
    nextFollowUp: { type: String, default: null },
    openedAt: { type: Date, required: true, default: () => new Date() },
    closedAt: { type: Date, default: null },
    deal: {
      type: new Schema(
        {
          amount: { type: Number, required: true, min: 0 },
          advancePaid: { type: Number, required: true, min: 0 },
          deliveryDate: { type: String, required: true },
          developerId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
        },
        { _id: false },
      ),
      default: null,
    },
    history: {
      // `amounts` is kept apart from the text so it can be left out for people who may not see deal amounts.
      type: [
        new Schema(
          { at: Date, byId: Schema.Types.ObjectId, text: String, amounts: { type: String, default: '' } },
          { _id: false },
        ),
      ],
      default: [],
    },
  },
  // Two people changing the same lead at once: the second is told, instead of silently replacing the first.
  { timestamps: true, optimisticConcurrency: true },
);
leadSchema.index({ status: 1, nextFollowUp: 1 });
leadSchema.index({ status: 1, openedAt: 1 });
leadSchema.index({ 'deal.developerId': 1 });

const taskSchema = new Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    notes: { type: String, default: '', maxlength: 4000 },
    /** The assignee's section; follows the assignee when reassigned. */
    section: { type: String, required: true },
    assigneeId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    clientId: { type: Schema.Types.ObjectId, ref: 'Lead', default: null },
    priority: { type: String, enum: TASK_PRIORITIES, required: true, default: 'normal' },
    dueDate: { type: String, default: null },
    status: { type: String, enum: TASK_STATUSES, required: true, default: 'todo' },
    blocked: { type: Boolean, required: true, default: false },
    /** Position inside its column (fractional, so a drag changes one document). */
    order: { type: Number, required: true, default: 0 },
    doneAt: { type: Date, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);
taskSchema.index({ section: 1, status: 1, order: 1 });
taskSchema.index({ status: 1, order: 1 });
taskSchema.index({ assigneeId: 1, status: 1 });
taskSchema.index({ clientId: 1 });
taskSchema.index({ dueDate: 1 });

const eventSchema = new Schema(
  {
    calendar: { type: String, enum: CALENDAR_IDS as unknown as string[], required: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    allDay: { type: Boolean, required: true, default: false },
    start: { type: Date, required: true },
    end: { type: Date, required: true },
    note: { type: String, default: '', maxlength: 2000 },
    attendeeIds: { type: [Schema.Types.ObjectId], default: [] },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);
eventSchema.index({ calendar: 1, start: 1 });
eventSchema.index({ attendeeIds: 1, start: 1 });

// ---- Chat (Stage E) ----
const channelSchema = new Schema(
  {
    /** "company", "section:bde", or "dm:<idA>:<idB>" (sorted) — one channel per key. */
    key: { type: String, required: true },
    kind: { type: String, enum: ['company', 'section', 'dm'], required: true },
    section: { type: String, default: null },
    memberIds: { type: [Schema.Types.ObjectId], default: [] },
  },
  { timestamps: true },
);
channelSchema.index({ key: 1 }, { unique: true });
channelSchema.index({ memberIds: 1 });

const messageSchema = new Schema(
  {
    channelId: { type: Schema.Types.ObjectId, ref: 'Channel', required: true },
    authorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    text: { type: String, required: true, maxlength: 4000 },
    about: { type: new Schema({ label: String, link: String }, { _id: false }), default: null },
    /** Set by the sender's browser; makes retries safe (see the unique index). */
    clientId: { type: String },
  },
  { timestamps: true },
);
// History pages and unread counts both walk a channel by _id.
messageSchema.index({ channelId: 1, _id: -1 });
messageSchema.index(
  { authorId: 1, clientId: 1 },
  { unique: true, partialFilterExpression: { clientId: { $type: 'string' } } },
);

const channelReadSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, required: true },
  channelId: { type: Schema.Types.ObjectId, required: true },
  lastReadId: { type: Schema.Types.ObjectId, default: null },
});
channelReadSchema.index({ userId: 1, channelId: 1 }, { unique: true });

// ---- Calls (Stage F) ----
const callSchema = new Schema({
  channelId: { type: Schema.Types.ObjectId, required: true },
  startedAt: { type: Date, required: true },
  endedAt: { type: Date, default: null },
  open: { type: Boolean, required: true },
  /** Pressed Decline while it rang: stop ringing on their other devices, and tell the caller. */
  declinedBy: { type: [Schema.Types.ObjectId], default: [] },
});
// One live call per channel.
callSchema.index({ channelId: 1 }, { unique: true, partialFilterExpression: { open: true } });
callSchema.index({ open: 1 });

/** One person's time in a call (LiveKit's participant id), also used to add up minutes. */
const callVisitSchema = new Schema({
  sid: { type: String, required: true },
  callId: { type: Schema.Types.ObjectId, required: true },
  channelId: { type: Schema.Types.ObjectId, required: true },
  userId: { type: Schema.Types.ObjectId, required: true },
  joinedAt: { type: Date, required: true },
  leftAt: { type: Date, default: null },
});
callVisitSchema.index({ sid: 1 }, { unique: true });
callVisitSchema.index({ channelId: 1, leftAt: 1 });
callVisitSchema.index({ callId: 1, leftAt: 1 });
callVisitSchema.index({ joinedAt: 1 }, { expireAfterSeconds: 400 * 24 * 3600 }); // a bit over a year

/** One pass handed out for a channel's call, and the sign-in it was given to: when that ends, so does the place in the call. */
const callGrantSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, required: true },
  channelId: { type: Schema.Types.ObjectId, required: true },
  sessionId: { type: Schema.Types.ObjectId, required: true },
  sessionVersion: { type: Number, required: true },
  createdAt: { type: Date, required: true, default: Date.now },
});
callGrantSchema.index({ userId: 1 });
callGrantSchema.index({ sessionId: 1 });
callGrantSchema.index({ createdAt: 1 }, { expireAfterSeconds: 31 * 24 * 3600 }); // longer than any sign-in lasts

export const Call = mongoose.model('Call', callSchema);
export const CallVisit = mongoose.model('CallVisit', callVisitSchema);
export const CallGrant = mongoose.model('CallGrant', callGrantSchema);

export const Channel = mongoose.model('Channel', channelSchema);
export const Message = mongoose.model('Message', messageSchema);
export const ChannelRead = mongoose.model('ChannelRead', channelReadSchema);
export type ChannelDoc = HydratedDocument<InferSchemaType<typeof channelSchema>>;
export type MessageDoc = HydratedDocument<InferSchemaType<typeof messageSchema>>;

export const Lead = mongoose.model('Lead', leadSchema);
export const Task = mongoose.model('Task', taskSchema);
export const CalendarEventModel = mongoose.model('Event', eventSchema);
export type LeadDoc = HydratedDocument<InferSchemaType<typeof leadSchema>>;
export type TaskDoc = HydratedDocument<InferSchemaType<typeof taskSchema>>;
export type EventDoc = HydratedDocument<InferSchemaType<typeof eventSchema>>;

export const User = mongoose.model('User', userSchema);
export const DailyUpdate = mongoose.model('DailyUpdate', dailyUpdateSchema);
export const UpdateReply = mongoose.model('UpdateReply', updateReplySchema);
export const Notification = mongoose.model('Notification', notificationSchema);
export const Session = mongoose.model('Session', sessionSchema);
export const Settings = mongoose.model('Settings', settingsSchema);
export const AuditLog = mongoose.model('AuditLog', auditSchema);

export type UserDoc = HydratedDocument<InferSchemaType<typeof userSchema>>;
export type SessionDoc = HydratedDocument<InferSchemaType<typeof sessionSchema>>;
export type DailyUpdateDoc = HydratedDocument<InferSchemaType<typeof dailyUpdateSchema>>;
export type UpdateReplyDoc = HydratedDocument<InferSchemaType<typeof updateReplySchema>>;

type Id = mongoose.Types.ObjectId | string | null;

export async function audit(
  actorId: Id,
  action: string,
  targetId: Id = null,
  meta: Record<string, unknown> = {},
): Promise<void> {
  await AuditLog.create({ actorId, action, targetId, meta });
}

/** Company and section channels always exist (only for sections that have a role). Runs once at startup. */
export async function ensureChannels(): Promise<void> {
  const wanted = [
    { key: 'company', kind: 'company', section: null },
    ...ACTIVE_SECTION_IDS.map((s) => ({ key: `section:${s}`, kind: 'section', section: s })),
  ];
  await Channel.bulkWrite(
    wanted.map((w) => ({ updateOne: { filter: { key: w.key }, update: { $setOnInsert: w }, upsert: true } })),
  );
}

export async function connectDb(uri: string): Promise<void> {
  await mongoose.connect(uri, { autoIndex: true, serverSelectionTimeoutMS: 10_000 });
  await Promise.all(
    [
      User,
      Session,
      AuditLog,
      DailyUpdate,
      UpdateReply,
      Notification,
      Lead,
      Task,
      CalendarEventModel,
      Channel,
      Message,
      ChannelRead,
      Call,
      CallVisit,
      CallGrant,
    ].map((model) => model.syncIndexes()),
  );
  await ensureChannels();
}
