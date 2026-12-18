import {
  ConnectionQuality,
  DisconnectReason,
  Room,
  RoomEvent,
  Track,
  VideoPresets,
  type LocalTrack,
  type Participant,
  type RemoteTrack,
} from 'livekit-client';
import { CALL_ALONE_MINUTES } from '@hub/shared/calls.ts';
import type { SectionId } from '@hub/shared/roles.ts';
import type { CallTicket } from '@hub/shared/types.ts';
import { api } from '../../lib/api.ts';
import { endCall, getCall, setCall, type CallChannel, type CallPerson } from './store.ts';

let room: Room | null = null;

/** A forgotten tab would use up the month's free minutes: 60 an hour, all weekend. */
const ALONE_MS = CALL_ALONE_MINUTES * 60_000;
let aloneTimer: number | undefined;
function watchAlone(r: Room): void {
  const alone = r.remoteParticipants.size === 0;
  if (!alone) {
    window.clearTimeout(aloneTimer);
    aloneTimer = undefined;
  } else {
    aloneTimer ??= window.setTimeout(() => {
      if (room !== r) return;
      endCall(
        `The call ended because you were alone in it for ${CALL_ALONE_MINUTES} minutes. That saves the free call minutes.`,
      );
      void disconnect();
    }, ALONE_MS);
  }
}

const WHY: Partial<Record<DisconnectReason, string>> = {
  [DisconnectReason.DUPLICATE_IDENTITY]: 'You joined this call from another tab or device, so it ended here.',
  [DisconnectReason.PARTICIPANT_REMOVED]: 'You’re no longer in this call.',
  [DisconnectReason.ROOM_DELETED]: 'This call has ended.',
};

function toPerson(p: Participant, me: Room): CallPerson {
  const shown = (source: Track.Source) => {
    const pub = p.getTrackPublication(source);
    return pub?.track && !pub.isMuted ? pub.track : null;
  };
  return {
    id: p.identity,
    name: p.name || 'Someone',
    section: (p.attributes.section as SectionId | undefined) ?? 'founders',
    isMe: p === me.localParticipant,
    speaking: p.isSpeaking && p.isMicrophoneEnabled,
    mic: p.isMicrophoneEnabled,
    weak: p.connectionQuality === ConnectionQuality.Poor || p.connectionQuality === ConnectionQuality.Lost,
    camera: shown(Track.Source.Camera),
    screen: shown(Track.Source.ScreenShare),
  };
}

/** LiveKit reports many small changes at once: copy them to the screen together. */
let queued = false;
function refresh(): void {
  if (queued) return;
  queued = true;
  queueMicrotask(() => {
    queued = false;
    if (!room || getCall().status === 'idle') return;
    const r = room;
    watchAlone(r);
    // Others in the order they joined, you last.
    const others = [...r.remoteParticipants.values()].sort(
      (a, b) =>
        (a.joinedAt?.getTime() ?? 0) - (b.joinedAt?.getTime() ?? 0) || a.identity.localeCompare(b.identity),
    );
    const people = [...others, r.localParticipant].map((p) => toPerson(p, r));
    const speaking = people.find((p) => p.speaking && !p.isMe) ?? people.find((p) => p.speaking);
    const last = getCall().speakerId;
    const me = people.at(-1)!;
    setCall({
      people,
      speakerId: speaking?.id ?? (people.some((p) => p.id === last) ? last : (people[0]?.id ?? null)),
      mic: me.mic,
      camera: me.camera !== null,
      sharing: me.screen !== null,
      soundBlocked: !r.canPlaybackAudio,
    });
  });
}

/** Other people's sound plays from here, not from a tile, so it goes on while you use other pages. */
function speakers(): HTMLElement {
  let box = document.getElementById('call-sound');
  if (!box) {
    box = document.createElement('div');
    box.id = 'call-sound';
    box.hidden = true;
    document.body.append(box);
  }
  return box;
}

export async function connect(channel: CallChannel): Promise<void> {
  const ticket = await api<CallTicket>(`/calls/${channel.id}/token`, { method: 'POST' });
  if (getCall().channel !== channel) return; // left while we were asking

  const r = new Room({
    // Only fetch video at the size it's shown, and only send what someone is watching: saves the free data allowance.
    adaptiveStream: true,
    dynacast: true,
    videoCaptureDefaults: { resolution: VideoPresets.h540.resolution },
    publishDefaults: { videoSimulcastLayers: [VideoPresets.h180, VideoPresets.h360] },
  });
  room = r;
  const mine = () => room === r;
  for (const e of [
    RoomEvent.ParticipantConnected,
    RoomEvent.ParticipantDisconnected,
    RoomEvent.TrackMuted,
    RoomEvent.TrackUnmuted,
    RoomEvent.LocalTrackPublished,
    RoomEvent.LocalTrackUnpublished,
    RoomEvent.ActiveSpeakersChanged,
    RoomEvent.ConnectionQualityChanged,
    RoomEvent.AudioPlaybackStatusChanged,
  ] as const) {
    r.on(e, () => {
      if (mine()) refresh();
    });
  }
  r.on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
    if (!mine()) return;
    if (track.kind === Track.Kind.Audio) speakers().append(track.attach());
    refresh();
  });
  r.on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => {
    if (track.kind === Track.Kind.Audio) track.detach().forEach((el) => el.remove());
    if (mine()) refresh();
  });
  r.on(RoomEvent.Reconnecting, () => {
    if (mine()) setCall({ status: 'reconnecting' });
  });
  r.on(RoomEvent.Reconnected, () => {
    if (!mine()) return;
    setCall({ status: 'live' });
    refresh();
  });
  r.on(RoomEvent.Disconnected, (reason) => {
    if (!mine()) return;
    speakers().replaceChildren();
    // While still joining, the code below reports the problem instead.
    if (getCall().status === 'joining') return;
    room = null;
    window.clearTimeout(aloneTimer);
    aloneTimer = undefined;
    endCall((reason !== undefined && WHY[reason]) || 'The call was disconnected. You can join again.');
  });

  try {
    await r.connect(ticket.url, ticket.token);
  } catch {
    const current = mine();
    if (current) room = null;
    void r.disconnect();
    if (!current) return; // you'd already left
    throw new Error(
      ticket.outOfMinutes
        ? 'This month’s free call minutes are used up. They start again on the 1st.'
        : 'The call didn’t connect. Check your internet connection and try again.',
    );
  }
  if (!mine() || getCall().channel !== channel) return void r.disconnect(); // left while connecting

  const joined = [r.localParticipant, ...r.remoteParticipants.values()].map(
    (p) => p.joinedAt?.getTime() ?? Date.now(),
  );
  setCall({ status: 'live', startedAt: Math.min(...joined) });
  refresh();
  // Microphone on, camera off: nobody appears on video without choosing to.
  await set('mic', true);
}

export async function disconnect(): Promise<void> {
  const r = room;
  room = null;
  window.clearTimeout(aloneTimer);
  aloneTimer = undefined;
  document.getElementById('call-sound')?.replaceChildren();
  await r?.disconnect();
}

const THING = { mic: 'microphone', camera: 'camera', screen: 'screen' } as const;
type Switch = keyof typeof THING;

async function set(which: Switch, on: boolean): Promise<void> {
  const r = room;
  if (!r || getCall().status !== 'live' || getCall().busy) return;
  setCall({ busy: which, notice: null });
  let notice: string | null = null;
  try {
    const me = r.localParticipant;
    if (which === 'mic') await me.setMicrophoneEnabled(on);
    else if (!on) {
      const from =
        which === 'camera'
          ? [Track.Source.Camera]
          : [Track.Source.ScreenShare, Track.Source.ScreenShareAudio];
      for (const source of from) {
        const track = me.getTrackPublication(source)?.track;
        if (track) await me.unpublishTrack(track as LocalTrack, true); // true: also switches the camera itself off
      }
    } else {
      // Asking and sending are separate steps: if you left while the browser was asking, switch it straight off.
      const tracks =
        which === 'camera'
          ? await me.createTracks({ audio: false, video: true })
          : await me.createScreenTracks({ audio: true });
      if (room !== r) return tracks.forEach((x) => x.stop());
      for (const x of tracks) await me.publishTrack(x);
    }
  } catch (err) {
    notice = problem(which, err);
  }
  if (room !== r) return; // left meanwhile
  setCall({ busy: null, notice });
  refresh();
}

function problem(which: Switch, err: unknown): string | null {
  const name = (err as Error | null)?.name;
  // Closing the "what do you want to share" picker isn't a problem.
  if (which === 'screen')
    return name === 'NotAllowedError' ? null : 'Your screen couldn’t be shared. Try again.';
  if (name === 'NotAllowedError') {
    return `Your browser is blocking the ${THING[which]}. Allow it next to the web address, then turn it on here.`;
  }
  if (name === 'NotFoundError') return `No ${THING[which]} was found on this device.`;
  if (name === 'NotReadableError')
    return `Another app may be using your ${THING[which]}. Close it, then try again.`;
  return `Your ${THING[which]} couldn’t be turned on. Try again.`;
}

export function toggle(which: Switch): Promise<void> {
  const s = getCall();
  return set(which, !{ mic: s.mic, camera: s.camera, screen: s.sharing }[which]);
}

export async function startSound(): Promise<void> {
  await room?.startAudio().catch(() => undefined);
  refresh();
}
