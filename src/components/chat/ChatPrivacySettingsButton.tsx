'use client';

import { useState } from 'react';
import { Settings } from 'lucide-react';
import ChatPrivacySettingsModal from '@/components/chat/ChatPrivacySettingsModal';

/** Gear next to the "Chat panel" button. */
export default function ChatPrivacySettingsButton({ className }: { className: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={className}
        title="Chat settings"
        aria-label="Chat settings"
      >
        <Settings size={16} />
      </button>
      {open ? <ChatPrivacySettingsModal onClose={() => setOpen(false)} /> : null}
    </>
  );
}
