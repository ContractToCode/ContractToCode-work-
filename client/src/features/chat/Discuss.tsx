import { useId, useState } from 'react';
import { useNavigate } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { MESSAGE_MAX } from '@hub/shared/chat.ts';
import type { SectionId } from '@hub/shared/roles.ts';
import { Button } from '../../components/Button.tsx';
import { Modal } from '../../components/Modal.tsx';
import { inputClass } from '../../components/Field.tsx';
import { ApiError, api } from '../../lib/api.ts';
import { chatKey } from './api.ts';

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

/**
 * "Discuss in chat" (owner's rule): a founder chooses to take someone's update to that person's section channel.
 * Shows exactly where it will be posted before anything is sent. The message links to the update, never quotes it.
 */
export function DiscussInChat({
  updateId,
  person,
  section,
}: {
  updateId: string;
  person: string;
  section: SectionId;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const id = useId();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const post = useMutation({
    mutationFn: () =>
      api<{ channelId: string }>(`/updates/${updateId}/discuss`, { method: 'POST', body: { text } }),
    onSuccess: ({ channelId }) => {
      void qc.invalidateQueries({ queryKey: chatKey });
      setOpen(false);
      void navigate(`/chat/${channelId}`);
    },
  });
  const err = post.error instanceof ApiError ? post.error : null;
  const channel = `#${section}`;
  return (
    <>
      <Button
        variant="text"
        size="sm"
        icon="chat_bubble"
        className="mt-1 min-h-9"
        onClick={() => setOpen(true)}
        aria-label={`Discuss in chat: ${firstName(person)}’s update`}
      >
        Discuss in chat
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title={`Discuss in ${channel}`}>
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!post.isPending) post.mutate();
          }}
        >
          <p className="text-body-md text-on-surface-variant">
            Posts a link to {firstName(person)}’s update in {channel}, where everyone in that section can
            reply. The update’s text isn’t copied into chat.
          </p>
          <label htmlFor={id} className="text-label-lg">
            Your message <span className="font-normal text-on-surface-variant">(optional)</span>
          </label>
          <textarea
            id={id}
            data-autofocus
            rows={3}
            value={text}
            maxLength={MESSAGE_MAX}
            onChange={(e) => setText(e.target.value)}
            placeholder={`e.g. Who can help ${firstName(person)} with this?`}
            aria-invalid={err ? true : undefined}
            className={[inputClass, 'resize-y py-2 text-body-md'].join(' ')}
          />
          {err ? (
            <p role="alert" className="text-label-md text-on-blocker-tint">
              {err.fields.text ?? err.message}
            </p>
          ) : null}
          <Button type="submit" busy={post.isPending} className="w-full">
            Post to {channel}
          </Button>
        </form>
      </Modal>
    </>
  );
}
