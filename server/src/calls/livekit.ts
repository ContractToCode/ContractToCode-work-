import { AccessToken, RoomServiceClient, WebhookReceiver } from 'livekit-server-sdk';
import { ParticipantInfo_State, TrackSource } from '@livekit/protocol';
import type { SectionId } from '@hub/shared/roles.ts';
import { CALL_MAX_PEOPLE } from '@hub/shared/calls.ts';
import type { Env } from '../config/env.ts';

/** Someone connected to a room right now. `identity` is our user id. */
export interface InRoom {
  sid: string;
  identity: string;
  /** Which pass (CallGrant) they came in with. */
  grant: string;
  joinedAt: Date;
}

/** What we need from the call server. Tests replace it; everything that decides who may join is in service.ts. */
export interface CallBackend {
  url: string;
  openRoom(room: string): Promise<void>;
  token(
    room: string,
    person: { id: string; name: string; section: SectionId; grant: string },
  ): Promise<string>;
  people(room: string): Promise<InRoom[]>;
  /** Disconnects them and cancels any token they already hold for this room. */
  remove(room: string, identity: string): Promise<void>;
  /** Checks the signature; throws if it isn't from our LiveKit project. */
  readWebhook(
    body: string,
    authHeader: string | undefined,
  ): Promise<{ event: string; room: string; sid: string }>;
}

/** Long enough to connect, too short to be worth keeping. Connected people don't need it again. */
const TOKEN_SECONDS = 120;

export function livekitBackend(env: Env): CallBackend | null {
  const { LIVEKIT_URL: url, LIVEKIT_API_KEY: key, LIVEKIT_API_SECRET: secret } = env;
  if (!url || !key || !secret) return null;
  const rooms = new RoomServiceClient(url.replace(/^ws/, 'http'), key, secret, { requestTimeout: 6 });
  const webhooks = new WebhookReceiver(key, secret);
  return {
    url,
    async openRoom(name) {
      await rooms.createRoom({
        name,
        emptyTimeout: 60,
        departureTimeout: 20,
        maxParticipants: CALL_MAX_PEOPLE,
      });
    },
    token(room, person) {
      const t = new AccessToken(key, secret, {
        identity: person.id,
        name: person.name,
        attributes: { section: person.section, grant: person.grant },
        ttl: TOKEN_SECONDS,
      });
      t.addGrant({
        room,
        roomJoin: true,
        canSubscribe: true,
        canPublish: true,
        canPublishSources: [
          TrackSource.MICROPHONE,
          TrackSource.CAMERA,
          TrackSource.SCREEN_SHARE,
          TrackSource.SCREEN_SHARE_AUDIO,
        ],
        canPublishData: false,
        canUpdateOwnMetadata: false, // names and sections on tiles come from us, never from the browser
      });
      return t.toJwt();
    },
    async people(room) {
      const list = await rooms.listParticipants(room).catch((err: unknown) => {
        if ((err as { status?: number }).status === 404) return []; // the room is gone: everyone has left
        throw err;
      });
      return list
        .filter((p) => p.state !== ParticipantInfo_State.DISCONNECTED)
        .map((p) => ({
          sid: p.sid,
          identity: p.identity,
          grant: p.attributes.grant ?? '',
          joinedAt: new Date(Number(p.joinedAt) * 1000 || Date.now()),
        }));
    },
    async remove(room, identity) {
      try {
        await rooms.removeParticipant(room, identity, {
          revokeTokenTs: BigInt(Math.floor(Date.now() / 1000) + 1),
        });
      } catch (err) {
        if ((err as { status?: number }).status !== 404) throw err; // already gone
      }
    },
    async readWebhook(body, authHeader) {
      const e = await webhooks.receive(body, authHeader);
      return { event: e.event, room: e.room?.name ?? '', sid: e.participant?.sid ?? '' };
    },
  };
}
