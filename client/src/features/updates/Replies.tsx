import { useId, useState } from 'react';
import type { Reply } from '@hub/shared/types.ts';
import { REPLY_TEXT_MAX } from '@hub/shared/updates.ts';
import { Avatar } from '../../components/Identity.tsx';
import { Button } from '../../components/Button.tsx';
import { Icon } from '../../components/Icon.tsx';
import { inputClass } from '../../components/Field.tsx';
import { ApiError } from '../../lib/api.ts';
import { istTime } from '../../lib/format.ts';
import { useReply } from './api.ts';

export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

/** Replies under an update. Only the update's owner and founders ever receive these from the server. */
export function ReplyList({ replies, label }: { replies: Reply[]; label: string }) {
  if (!replies.length) return null;
  return (
    <ul aria-label={label} className="mt-3 flex flex-col gap-3 border-l-2 border-outline-variant pl-gutter-md">
      {replies.map((r) => (
        <li key={r.id} className="flex gap-2.5">
          <Avatar name={r.author.name} section={r.author.section} size={32} />
          <div className="min-w-0">
            <p className="text-label-md text-on-surface-variant">
              <span className="text-label-lg text-on-surface">{r.author.name}</span> · <span className="tabular">{istTime(r.createdAt)} IST</span>
            </p>
            <p className="text-body-md break-words whitespace-pre-wrap text-on-surface">{r.text}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

/**
 * Inline reply box. Founders reply to someone's update; the owner can answer.
 * After sending: "Reply sent to Ananya" (owner's wording).
 */
export function ReplyComposer({
  updateId,
  to,
  onClose,
  autoFocus = true,
}: {
  updateId: string;
  /** Name shown in the confirmation ("Reply sent to Ananya"). */
  to: string;
  onClose?: () => void;
  autoFocus?: boolean;
}) {
  const id = useId();
  const reply = useReply();
  const [text, setText] = useState('');
  const [sent, setSent] = useState<string | null>(null);
  const err = reply.error instanceof ApiError ? reply.error : null;
  return (
    <div className="mt-3 flex flex-col gap-2">
      <form
        className="flex flex-col gap-2 sm:flex-row sm:items-start"
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim() || reply.isPending) return; // a double Enter sends once
          reply.mutate(
            { updateId, text },
            {
              onSuccess: () => {
                setSent(`Reply sent to ${firstName(to)}`);
                setText('');
              },
            },
          );
        }}
      >
        <label htmlFor={id} className="sr-only">
          Reply to {to}
        </label>
        <textarea
          id={id}
          rows={1}
          value={text}
          maxLength={REPLY_TEXT_MAX}
          autoFocus={autoFocus}
          placeholder={`Reply to ${firstName(to)}…`}
          onChange={(e) => {
            setText(e.target.value);
            if (sent) setSent(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
            if (e.key === 'Escape' && onClose) onClose();
          }}
          aria-invalid={err ? true : undefined}
          className={[inputClass, 'min-h-11 flex-1 resize-y py-2 text-body-md'].join(' ')}
        />
        <div className="flex gap-2">
          <Button type="submit" size="sm" icon="send" busy={reply.isPending} className="min-h-11">
            Send
          </Button>
          {onClose ? (
            <Button type="button" size="sm" variant="text" onClick={onClose} className="min-h-11">
              Cancel
            </Button>
          ) : null}
        </div>
      </form>
      <p aria-live="polite" className="min-h-0 text-label-md">
        {sent ? (
          <span className="flex items-center gap-1.5 text-on-online-tint">
            <Icon name="check_circle" size={16} />
            {sent}
          </span>
        ) : err ? (
          <span className="text-on-blocker-tint">{err.fields.text ?? err.message}</span>
        ) : null}
      </p>
    </div>
  );
}
