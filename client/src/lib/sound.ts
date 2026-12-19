import messageUrl from '../sounds/message.mp3?url';
import ringtoneUrl from '../sounds/ringtone.mp3?url';

/**
 * Short sounds. Browsers keep a page silent until you click or press a key in it once; from then on it may play,
 * also in the background. A ringtone asked for before that starts with the first click.
 */
const URLS = { ringtone: ringtoneUrl, message: messageUrl };
export type SoundName = keyof typeof URLS;

let ctx: AudioContext | null = null;
const loaded = new Map<SoundName, Promise<AudioBuffer>>();
const waiting = new Set<() => void>();

function load(audio: AudioContext, name: SoundName): Promise<AudioBuffer> {
  const ready = loaded.get(name);
  if (ready) return ready;
  const p = fetch(URLS[name])
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`Sound ${name}: ${r.status}`))))
    .then((data) => audio.decodeAudioData(data));
  p.catch(() => loaded.delete(name)); // offline: try again next time
  loaded.set(name, p);
  return p;
}

const canPlay = () => ctx?.state === 'running';

/** Call once when signed in: gets the sounds ready with the first click or key press. */
export function prepareSounds(): () => void {
  const events = ['pointerdown', 'keydown', 'touchend'] as const;
  const wake = () => {
    ctx ??= new AudioContext();
    const audio = ctx;
    void audio.resume().then(() => {
      if (audio.state !== 'running') return;
      stopListening();
      void load(audio, 'ringtone').catch(() => undefined);
      void load(audio, 'message').catch(() => undefined);
      const starts = [...waiting];
      waiting.clear();
      starts.forEach((start) => start());
    });
  };
  const stopListening = () => events.forEach((e) => window.removeEventListener(e, wake, true));
  if (!canPlay()) events.forEach((e) => window.addEventListener(e, wake, true));
  // Signed in with a click a moment ago: no need to wait for the next one.
  if ((navigator.userActivation as UserActivation | undefined)?.hasBeenActive) wake();
  return stopListening;
}

/**
 * Plays a sound; returns how to stop it (with a short fade). Several open tabs: only one is heard (`once` names
 * the event, e.g. the call or message id).
 */
export function play(
  name: SoundName,
  once: string,
  opts: { loop?: boolean; volume?: number } = {},
): () => void {
  let stopped = false;
  let fade = () => {};
  const start = async (): Promise<void> => {
    const audio = ctx;
    if (stopped || !audio) return;
    const buffer = await load(audio, name).catch(() => null);
    // `stopped` may have changed while loading.
    if ((stopped as boolean) || !buffer) return;
    const source = audio.createBufferSource();
    source.buffer = buffer;
    source.loop = Boolean(opts.loop);
    const gain = audio.createGain();
    gain.gain.value = opts.volume ?? 1;
    source.connect(gain).connect(audio.destination);
    const ended = new Promise<void>((r) => source.addEventListener('ended', () => r()));
    source.start();
    fade = () => {
      fade = () => {};
      gain.gain.setTargetAtTime(0, audio.currentTime, 0.04);
      source.stop(audio.currentTime + 0.2);
    };
    await ended;
  };
  const go = () => {
    const locks = navigator.locks as LockManager | undefined;
    if (!locks) return void start();
    void locks.request(`hub-sound-${once}`, { ifAvailable: true }, async (lock) => {
      if (!lock) return;
      await start();
      if (!opts.loop) await new Promise((r) => setTimeout(r, 1500)); // a slower tab shouldn't play it again
    });
  };
  if (canPlay()) go();
  else if (opts.loop) waiting.add(go); // a message sound long after the message would only confuse
  return () => {
    stopped = true;
    waiting.delete(go);
    fade();
  };
}
