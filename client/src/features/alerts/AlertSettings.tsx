import { useState } from 'react';
import { Button } from '../../components/Button.tsx';
import { Icon } from '../../components/Icon.tsx';
import { play, type SoundName } from '../../lib/sound.ts';
import { setPrefs, usePrefs } from './prefs.ts';

type Permission = NotificationPermission | 'missing';
const now = (): Permission => (typeof Notification === 'undefined' ? 'missing' : Notification.permission);

function useBackgroundAlerts() {
  const [permission, setPermission] = useState(now);
  const turnOn = () => void Notification.requestPermission().then(setPermission);
  return { permission, turnOn };
}

const explain: Record<Permission, string> = {
  granted: 'On. Keep a Hub tab open to get them.',
  denied: 'Blocked by your browser. Allow notifications for this site in its settings.',
  default: 'Shows calls and messages on top of your other windows.',
  missing: '',
};

/** Your account: what you hear, and alerts while the Hub is behind other windows. */
export function AlertSettings() {
  const prefs = usePrefs();
  const { permission, turnOn } = useBackgroundAlerts();
  return (
    <section aria-labelledby="alerts" className="flex flex-col pt-gutter-md">
      <h2 id="alerts" className="border-b border-outline-variant pb-3 text-title-lg">
        Sounds &amp; alerts
      </h2>
      <SoundRow
        name="ringtone"
        label="Ringtone for calls"
        on={prefs.ringtone}
        set={(ringtone) => setPrefs({ ringtone })}
      />
      <SoundRow
        name="message"
        label="Sound for new messages"
        on={prefs.message}
        set={(message) => setPrefs({ message })}
      />
      {permission === 'missing' ? null : (
        <div className="flex min-h-16 items-center justify-between gap-gutter-md border-b border-outline-variant py-3">
          <div>
            <p className="text-label-lg">Alerts when the Hub is in the background</p>
            <p className="text-label-md text-on-surface-variant">{explain[permission]}</p>
          </div>
          {permission === 'default' ? (
            <Button variant="secondary" size="sm" onClick={turnOn}>
              Turn on
            </Button>
          ) : null}
        </div>
      )}
      <p className="pt-3 text-label-md text-on-surface-variant">These choices are for this browser only.</p>
    </section>
  );
}

function SoundRow({
  name,
  label,
  on,
  set,
}: {
  name: SoundName;
  label: string;
  on: boolean;
  set: (on: boolean) => void;
}) {
  const [playing, setPlaying] = useState(false);
  const test = () => {
    setPlaying(true);
    const stop = play(name, `test-${Date.now()}`);
    window.setTimeout(() => {
      stop();
      setPlaying(false);
    }, 3000);
  };
  return (
    <div className="flex min-h-16 items-center justify-between gap-gutter-md border-b border-outline-variant py-2">
      <span className="text-label-lg">{label}</span>
      <span className="flex items-center gap-gutter-md">
        <Button
          variant="text"
          size="sm"
          icon="volume_up"
          onClick={test}
          disabled={playing}
          aria-label={`Play: ${label}`}
        >
          Play
        </Button>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label={label}
          onClick={() => set(!on)}
          className="flex min-h-11 items-center"
        >
          <span
            className={[
              'flex h-7 w-12 items-center rounded-full border p-0.5 transition-colors duration-150',
              on ? 'border-online bg-online' : 'border-field bg-surface-high',
            ].join(' ')}
          >
            <span
              className={[
                'flex size-5.5 items-center justify-center rounded-full bg-surface text-online transition-transform duration-150',
                on ? 'translate-x-5' : '',
              ].join(' ')}
            >
              {on ? <Icon name="check" size={16} /> : null}
            </span>
          </span>
        </button>
      </span>
    </div>
  );
}

/** Asked once, in Chat: browsers only show alerts from a site after you say yes. */
export function BackgroundAlertsOffer() {
  const { asked } = usePrefs();
  const { permission, turnOn } = useBackgroundAlerts();
  if (asked || permission !== 'default') return null;
  return (
    <div className="mb-gutter-md flex flex-col gap-2 rounded-base bg-surface-mid p-3">
      <p className="flex items-start gap-2 text-label-md">
        <Icon name="notifications_active" size={18} className="mt-px shrink-0" />
        See calls and messages even when you’re in another window.
      </p>
      <span className="flex items-center gap-gutter-md">
        <Button size="sm" onClick={turnOn}>
          Turn on alerts
        </Button>
        <Button variant="text" size="sm" onClick={() => setPrefs({ asked: true })}>
          Not now
        </Button>
      </span>
    </div>
  );
}
