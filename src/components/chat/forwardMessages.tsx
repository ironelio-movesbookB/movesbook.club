'use client';

import { useCallback, useEffect, useState } from 'react';
import { Check, Forward } from 'lucide-react';
import { isAudioContent, isImageContent } from '@/lib/chat/messageContent';

type ForwardableMessage = { id: string; content: string; senderName?: string | null };

/** The stored message returned by POST /api/chat/conversations/:id/messages. */
export type ForwardedMessage = {
  id: string;
  senderId: string;
  senderName: string;
  content: string;
  createdAt: string;
};

/** Forwarding of one or several messages, including "Select to forward" mode. */
export function useForwardMessages<T extends ForwardableMessage>({
  messages,
  getAuthHeaders,
  fallbackSenderName = '',
  onForwarded,
}: {
  /** Messages currently shown, in chat order. */
  messages: T[];
  getAuthHeaders: () => Record<string, string>;
  fallbackSenderName?: string;
  onForwarded?: (conversationId: string, sent: ForwardedMessage[]) => void;
}) {
  /** Waiting for a target chat; the dialog is open while this is not empty. */
  const [pending, setPending] = useState<T[]>([]);
  const [forwarding, setForwarding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Ticked message ids; null when selection mode is off. */
  const [selectedIds, setSelectedIds] = useState<Set<string> | null>(null);

  const selecting = selectedIds !== null;
  const dialogOpen = pending.length > 0;
  // Filter the list rather than the set, so messages keep their chat order.
  const selected = selectedIds ? messages.filter((m) => selectedIds.has(m.id)) : [];

  useEffect(() => {
    if (!selecting || dialogOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedIds(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selecting, dialogOpen]);

  /** Close the dialog and leave selection mode, e.g. when another chat is opened. */
  const reset = useCallback(() => {
    setPending([]);
    setError(null);
    setSelectedIds(null);
  }, []);

  const toggle = (id: string) =>
    setSelectedIds((prev) => {
      if (!prev) return prev;
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const forwardTo = async (conversationId: string) => {
    if (pending.length === 0 || forwarding) return;
    setForwarding(true);
    setError(null);
    const sent: ForwardedMessage[] = [];
    try {
      // One at a time, so they arrive in the same order.
      for (const msg of pending) {
        const content =
          isImageContent(msg.content) || isAudioContent(msg.content)
            ? msg.content
            : `Forwarded from ${msg.senderName || fallbackSenderName}: ${msg.content}`;
        const res = await fetch(`/api/chat/conversations/${conversationId}/messages`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
          body: JSON.stringify({ content }),
        });
        if (!res.ok) break;
        sent.push(await res.json());
      }
    } catch (e) {
      console.error('Forward message:', e);
    } finally {
      setForwarding(false);
    }

    if (sent.length > 0) onForwarded?.(conversationId, sent);
    // Keep only unsent messages, so trying again does not send duplicates.
    const unsent = pending.slice(sent.length);
    setPending(unsent);
    if (unsent.length === 0) {
      setSelectedIds(null);
      return;
    }
    setSelectedIds((prev) => (prev ? new Set(unsent.map((m) => m.id)) : prev));
    setError(
      sent.length > 0
        ? `Only ${sent.length} of ${pending.length} messages were forwarded. Choose a chat to send the rest.`
        : 'Could not forward. Please try again.'
    );
  };

  return {
    pending,
    forwarding,
    error,
    dialogOpen,
    selecting,
    selected,
    forwardTo,
    reset,
    openDialog: (msgs: T[]) => {
      setError(null);
      setPending(msgs);
    },
    closeDialog: () => {
      if (forwarding) return;
      setPending([]);
      setError(null);
    },
    startSelecting: (id: string) => setSelectedIds(new Set([id])),
    stopSelecting: () => setSelectedIds(null),
    isSelected: (id: string) => selectedIds?.has(id) ?? false,
    /** Classes for a message row. Its content ignores the mouse while selecting. */
    rowClass: (id: string) =>
      selecting
        ? `relative cursor-pointer select-none rounded-lg py-1 pl-10 pr-1 [&>*]:pointer-events-none ${
            selectedIds.has(id) ? 'bg-blue-500/20' : 'hover:bg-black/5'
          }`
        : '',
    /** Props that make a message row act as a checkbox while selecting. */
    rowProps: (id: string): React.HTMLAttributes<HTMLDivElement> =>
      selecting
        ? {
            role: 'checkbox',
            'aria-checked': selectedIds.has(id),
            tabIndex: 0,
            onClick: () => toggle(id),
            onKeyDown: (e) => {
              if (e.key === ' ' || e.key === 'Enter') {
                e.preventDefault();
                e.stopPropagation();
                toggle(id);
              }
            },
          }
        : {},
  };
}

/** Tick at the left edge of a message row in selection mode. */
export function ForwardTick({ checked }: { checked: boolean }) {
  return (
    <span
      className={`absolute left-2 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full border-2 ${
        checked ? 'border-blue-600 bg-blue-600 text-white' : 'border-gray-400 bg-white'
      }`}
      aria-hidden
    >
      {checked && <Check className="h-3 w-3" strokeWidth={3} />}
    </span>
  );
}

/** Replaces the message box while messages are being selected. */
export function ForwardSelectionBar({
  count,
  onCancel,
  onForward,
}: {
  count: number;
  onCancel: () => void;
  onForward: () => void;
}) {
  return (
    <div className="flex shrink-0 items-center gap-3 border-t border-gray-200 bg-gray-50 px-4 py-3">
      <button
        type="button"
        onClick={onCancel}
        className="rounded-lg px-4 py-2 text-gray-700 transition-colors hover:bg-gray-200"
      >
        Cancel
      </button>
      <span className="flex-1 text-sm text-gray-600" aria-live="polite">
        {count} selected
      </span>
      <button
        type="button"
        onClick={onForward}
        disabled={count === 0}
        className="flex items-center gap-2 rounded-lg bg-blue-600 px-6 py-2 font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Forward className="h-4 w-4" />
        Forward
      </button>
    </div>
  );
}
