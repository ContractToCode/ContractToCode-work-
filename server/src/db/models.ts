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

export const User = mongoose.model('User', userSchema);
export const Session = mongoose.model('Session', sessionSchema);
export const Settings = mongoose.model('Settings', settingsSchema);
export const AuditLog = mongoose.model('AuditLog', auditSchema);

export type UserDoc = HydratedDocument<InferSchemaType<typeof userSchema>>;
export type SessionDoc = HydratedDocument<InferSchemaType<typeof sessionSchema>>;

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
  await Promise.all([User.syncIndexes(), Session.syncIndexes(), AuditLog.syncIndexes()]);
}
