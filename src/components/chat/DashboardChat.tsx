'use client';

import { useCallback, useState } from 'react';
import { MessageSquare } from 'lucide-react';
import ChatAudienceSelectModal from './ChatAudienceSelectModal';
import ChatPanel from './ChatPanel';
import ChatPrivacySettingsButton from './ChatPrivacySettingsButton';
import ChatUnreadBadge from './ChatUnreadBadge';
import TelegramJoinModal from './TelegramJoinModal';
import { useChatUnreadCount } from '@/hooks/useChatUnreadCount';
import { answerChannelInvites } from '@/lib/chat/channelInvitesClient';
import type { ChatAudience } from '@/lib/chat/chatAudience';

function authHeaders(): Record<string, string> {
  return { Authorization: `Bearer ${localStorage.getItem('token') ?? ''}` };
}

/**
 * Chat of the Coach / Team / Group dashboards: "Chat panel" button -> Telegram account (first time)
 * -> who to chat with -> chat in the central column.
 */
export function useDashboardChat({
  setShowRightSidebar,
}: {
  setShowRightSidebar: (visible: boolean) => void;
}) {
  const [dialog, setDialog] = useState<'telegram' | 'audience' | null>(null);
  const [audience, setAudience] = useState<ChatAudience | null>(null);
  /** Person whose User Info replaces the right sidebar. */
  const [peerId, setPeerId] = useState<string | null>(null);

  const start = useCallback(async () => {
    try {
      const res = await fetch('/api/user/telegram-account', { headers: authHeaders() });
      if (!res.ok) throw new Error(`Status ${res.status}`);
      const data = await res.json();
      setDialog(data.telegramAccount ? 'audience' : 'telegram');
    } catch (error) {
      console.error('Error loading Telegram account:', error);
      alert('Could not open the chat. Please try again.');
    }
  }, []);

  const close = useCallback(() => {
    setAudience(null);
    setPeerId(null);
  }, []);

  const selectPeer = useCallback(
    (userId: string | null) => {
      setPeerId(userId);
      if (userId) setShowRightSidebar(true);
    },
    [setShowRightSidebar],
  );

  return { dialog, setDialog, audience, setAudience, peerId, selectPeer, start, close };
}

type DashboardChatState = ReturnType<typeof useDashboardChat>;

/** Bar at the top of the central column with the "Chat panel" button. */
export function DashboardChatBar({ onOpen }: { onOpen: () => void }) {
  const { unreadCount } = useChatUnreadCount();
  return (
    <div className="mb-2 flex h-[44px] w-full shrink-0 items-center justify-end gap-2 border-b border-gray-400 bg-[#eeeeee] px-3 print:hidden">
      <button
        type="button"
        onClick={onOpen}
        className="flex h-[28px] shrink-0 items-center gap-2 whitespace-nowrap rounded-sm border border-gray-300 bg-white px-3 text-[13px] font-medium text-gray-800 hover:bg-gray-100"
      >
        <MessageSquare size={14} className="shrink-0" />
        Chat panel
        <ChatUnreadBadge count={unreadCount} />
      </button>
      <ChatPrivacySettingsButton className="flex h-[28px] w-[28px] shrink-0 items-center justify-center rounded-sm border border-gray-300 bg-white text-gray-500 hover:bg-gray-100 hover:text-gray-700" />
    </div>
  );
}

/** The open chat. Render it in the central column while `chat.audience` is set. */
export function DashboardChatView({ chat }: { chat: DashboardChatState }) {
  if (!chat.audience) return null;
  return (
    <div className="flex h-[75vh] min-h-0 flex-col">
      <ChatPanel
        key={chat.audience}
        embedded
        chatAudience={chat.audience}
        onPeerInfoSelect={chat.selectPeer}
        onClose={chat.close}
      />
    </div>
  );
}

export function DashboardChatDialogs({
  chat,
  userType,
}: {
  chat: DashboardChatState;
  userType: string;
}) {
  const [telegramAccount, setTelegramAccount] = useState('');
  const [saving, setSaving] = useState(false);

  const saveTelegram = async () => {
    setSaving(true);
    try {
      const res = await fetch('/api/user/telegram-account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ telegramAccount: `@${telegramAccount.trim().replace(/^@+/, '')}` }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        alert(data.error || 'Failed to save Telegram account');
        return;
      }
      void answerChannelInvites();
      setTelegramAccount('');
      chat.setDialog('audience');
    } catch (error) {
      console.error('Error saving Telegram account:', error);
      alert('Error saving Telegram account. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  if (chat.dialog === 'telegram') {
    return (
      <TelegramJoinModal
        telegramAccount={telegramAccount}
        isLoading={saving}
        onTelegramAccountChange={setTelegramAccount}
        onCancel={() => {
          setTelegramAccount('');
          chat.setDialog(null);
        }}
        onConfirm={() => void saveTelegram()}
      />
    );
  }
  if (chat.dialog === 'audience') {
    return (
      <ChatAudienceSelectModal
        userType={userType}
        onSelect={(audience) => {
          chat.setAudience(audience);
          chat.setDialog(null);
        }}
        onCancel={() => chat.setDialog(null)}
      />
    );
  }
  return null;
}
