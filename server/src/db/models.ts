import mongoose, { Schema, type InferSchemaType, type HydratedDocument } from 'mongoose';
import { ROLE_IDS } from '@hub/shared/roles.ts';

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
    kind: { type: String, enum: ['reply'], required: true },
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

export async function connectDb(uri: string): Promise<void> {
  await mongoose.connect(uri, { autoIndex: true, serverSelectionTimeoutMS: 10_000 });
  await Promise.all(
    [User, Session, AuditLog, DailyUpdate, UpdateReply, Notification].map((model) => model.syncIndexes()),
  );
}
