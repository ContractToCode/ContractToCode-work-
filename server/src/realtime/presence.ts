import mongoose from 'mongoose';
import { Session, type SessionDoc } from '../db/models.ts';

/** An open Hub reports every 5 s, or every 10 s in a hidden tab: three missed reports mean it's gone. */
const ONLINE_MS = 30_000;
const WRITE_EVERY_MS = 8_000;
const READ_EVERY_MS = 3_000;

/**
 * Who is online where browsers have no live connection (Vercel). Kept per sign-in, so signing out, a password
 * reset or being deactivated (which delete the sign-in) make someone offline at once.
 */
export interface Presence {
  /** This sign-in's Hub is open right now. */
  beat(session: SessionDoc): Promise<void>;
  /** Looks again who is online, at most every few seconds. Never fails a request. */
  refresh(): Promise<void>;
  has(userId: string): boolean;
  /** Someone's access ended: look again at the next request. */
  forget(): void;
}

export function createPresence(): Presence {
  let online = new Set<string>();
  let readAt = 0;
  let reading: Promise<void> | null = null;
  return {
    async beat(session) {
      const now = Date.now();
      if (session.pulseAt && now - session.pulseAt.getTime() < WRITE_EVERY_MS) return;
      await Session.updateOne({ _id: session._id }, { $set: { pulseAt: new Date(now) } });
    },
    refresh() {
      if (Date.now() - readAt < READ_EVERY_MS) return reading ?? Promise.resolve();
      readAt = Date.now();
      reading = Session.distinct('userId', {
        pulseAt: mongoose.trusted({ $gt: new Date(readAt - ONLINE_MS) }),
      })
        .then((ids) => void (online = new Set(ids.map(String))))
        .catch((err: unknown) => console.error('Online status failed:', (err as Error).message))
        .finally(() => (reading = null));
      return reading;
    },
    has: (userId) => online.has(userId),
    forget: () => void (readAt = 0),
  };
}
